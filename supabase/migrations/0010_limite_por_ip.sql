-- 0010_limite_por_ip.sql
-- Límite de peticiones por IP (requisito de lanzamiento), en Postgres, sin
-- servicios nuevos. Requiere 0001 a 0009 (usa pg_cron de la 0006).
-- ESCRITA, NO APLICADA: esperar la revisión de Fernando. Primero en DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- Cada petición protegida (crear pedido, cotizar carrito, página de
-- resultado, espera automática) suma 1 a un contador por (clave, cubeta,
-- ventana de tiempo). Si el contador pasa el máximo de esa cubeta, se
-- rechaza hasta que empiece la siguiente ventana.
-- - "clave" NO es la IP: es un HMAC-SHA256 de la IP con un secreto del
--   servidor (LIMITE_IP_SECRETO), en hexadecimal (64 caracteres). Sin el
--   secreto no se puede saber qué IP era.
-- - "cubeta": qué se limita (crear_pedido, cotizar, resultado, espera).
-- - Ventana fija: por ejemplo, 5 pedidos por cada bloque de 10 minutos.
-- - Las filas viejas (más de 1 día) se borran cada hora con pg_cron.
-- - Solo service_role puede usar la función; nadie lee ni escribe la tabla
--   directo (RLS sin políticas y sin permisos).

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Tabla de contadores
-- ════════════════════════════════════════════════════════════════════════
create table public.limites_peticiones (
  clave          text not null check (clave ~ '^[0-9a-f]{64}$'),
  cubeta         text not null check (cubeta ~ '^[a-z_]{1,40}$'),
  ventana_inicio timestamptz not null,
  conteo         integer not null default 0 check (conteo >= 0),
  primary key (clave, cubeta, ventana_inicio)
);

comment on table public.limites_peticiones is
  'Contadores del límite por IP. clave = HMAC-SHA256 de la IP (nunca la IP en claro). Se borran a las 24 h.';

create index limites_peticiones_ventana_idx on public.limites_peticiones (ventana_inicio);

alter table public.limites_peticiones enable row level security;
revoke all on table public.limites_peticiones from public, anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 2. rate_limit_check(clave, cubeta, máximo, ventana en segundos)
-- ════════════════════════════════════════════════════════════════════════
-- Devuelve: permitido (boolean) y reintentar_en (segundos hasta la siguiente
-- ventana; 0 si está permitido). Suma 1 de forma atómica (insert ... on
-- conflict ... returning): dos peticiones al mismo tiempo no se "saltan" el
-- límite.
create function public.rate_limit_check(
  p_clave text,
  p_cubeta text,
  p_maximo integer,
  p_ventana_segundos integer
)
returns table (permitido boolean, reintentar_en integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inicio timestamptz;
  v_conteo integer;
begin
  if p_clave is null or p_clave !~ '^[0-9a-f]{64}$'
     or p_cubeta is null or p_cubeta !~ '^[a-z_]{1,40}$'
     or p_maximo is null or p_maximo not between 1 and 10000
     or p_ventana_segundos is null or p_ventana_segundos not between 1 and 86400 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  v_inicio := to_timestamp(floor(extract(epoch from now()) / p_ventana_segundos) * p_ventana_segundos);

  insert into public.limites_peticiones as l (clave, cubeta, ventana_inicio, conteo)
  values (p_clave, p_cubeta, v_inicio, 1)
  on conflict (clave, cubeta, ventana_inicio)
  do update set conteo = l.conteo + 1
  returning l.conteo into v_conteo;

  permitido := v_conteo <= p_maximo;
  reintentar_en := case
    when permitido then 0
    else greatest(1, ceil(extract(epoch from (v_inicio + make_interval(secs => p_ventana_segundos) - now())))::integer)
  end;
  return next;
end;
$$;

revoke execute on function public.rate_limit_check(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_check(text, text, integer, integer) to service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 3. Auditoría (2026-12-15): service_role no debe tocar public.admins
-- ════════════════════════════════════════════════════════════════════════
-- 0001 solo quitó permisos a anon y authenticated. En Supabase, service_role
-- recibe por defecto todos los permisos de las tablas nuevas y se salta RLS:
-- con la llave secreta se podría insertar una fila en admins. El servidor
-- nunca lee ni escribe admins (is_admin() es security definer).
revoke all on table public.admins from service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 4. Limpieza con pg_cron: cada hora, filas de más de 1 día
-- ════════════════════════════════════════════════════════════════════════
-- 1 día = la ventana más larga posible; así nunca se borra una ventana que
-- sigue activa.
select cron.unschedule(jobid) from cron.job where jobname = 'limpiar-limites-peticiones';

select cron.schedule(
  'limpiar-limites-peticiones',
  '17 * * * *',
  $$delete from public.limites_peticiones where ventana_inicio < now() - interval '1 day'$$
);

commit;
