-- 0011_anonimizar_pedidos.sql
-- Anonimizar los datos personales de un pedido (LFPDPPP: no conservar datos
-- personales más tiempo del necesario) y depuración programada con un plazo
-- configurable. Requiere 0001 a 0010 (usa pg_cron de la 0006).
-- ESCRITA, NO APLICADA: esperar la revisión de Fernando. Primero en DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- 1. anonimizar_pedido(pedido): SOLO admin (is_admin() por dentro). Borra los
--    datos personales de UN pedido y deja lo necesario para la contabilidad:
--    número, fechas, montos, productos (pedido_items), estado de Mercado Pago
--    y el estado de la República (sirve para estadísticas y no identifica a
--    nadie). Solo pedidos 'enviado' o 'cancelado' y sin revisión abierta: un
--    pedido pendiente, pagado sin enviar o en revisión todavía necesita la
--    dirección o el correo.
--    Además, no antes de tiempo (revisión independiente, 2026-12-17):
--    · 'enviado': solo 1 día después de enviado y sin el correo de envío en
--      curso (ese correo lleva la guía).
--    · 'cancelado' que tuvo orden de Mercado Pago: solo 30 días después de
--      cancelado. Un pago en proceso puede acreditarse después de cancelar y
--      confirmar_pago volvería a marcar el pedido pagado: necesitaría la
--      dirección. Sin orden de Mercado Pago no puede llegar ningún pago.
--    Respuestas: anonimizado | ya_anonimizado | no_permitido | en_revision |
--                muy_reciente | no_existe
--    Errores: 'no_autorizado' (42501).
-- 2. depurar_pedidos_antiguos(): la corre pg_cron UNA vez al día. Anonimiza
--    los pedidos enviados o cancelados (sin revisión abierta) cuya fecha de
--    cierre (envío, cancelación o creación) sea más vieja que el plazo.
--    El plazo está en public.ajustes_privacidad.plazo_conservacion_dias y
--    empieza VACÍO (null): MIENTRAS SEA NULL LA DEPURACIÓN NO HACE NADA.
--    ⚠️ El plazo lo decide un abogado (PENDIENTE). Cuando lo dé, se pone con:
--      update public.ajustes_privacidad set plazo_conservacion_dias = <días>;
--    y el mismo número en src/config/negocio.ts (plazoConservacionDatos),
--    que es lo que muestra el Aviso de privacidad.
-- 3. Qué se borra (se reemplaza por valores fijos que cumplen los CHECK):
--    nombre, correo, teléfono, calle y número, colonia, código postal,
--    ciudad, referencias, número de guía, y los textos libres que escribió
--    Javi (motivo de cancelación y nota de revisión), por si traen datos.
--    El correo queda como anonimizado@pedido.invalid (".invalid" es un
--    dominio reservado: ningún correo puede llegar ahí).
-- 4. Cada anonimización deja un evento 'datos_anonimizados' en
--    pedidos_eventos con detalle fijo. admin_id es el admin que lo hizo, o
--    vacío (null) si lo hizo la depuración automática.
--
-- Fuera de la base (no lo resuelve esta migración): Mercado Pago y Resend
-- guardan sus propias copias (correo del comprador); los registros de Vercel
-- no llevan datos personales (src/lib/registro.ts).

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Columna, evento nuevo y ajustes
-- ════════════════════════════════════════════════════════════════════════
alter table public.pedidos add column anonimizado_en timestamptz;

comment on column public.pedidos.anonimizado_en is
  'Cuándo se borraron los datos personales del pedido (0011). Null = conserva sus datos.';

alter table public.pedidos_eventos
  alter column admin_id drop not null,
  drop constraint pedidos_eventos_accion_check,
  add constraint pedidos_eventos_accion_check
    check (accion in ('marcado_enviado', 'revision_resuelta', 'guia_corregida', 'pedido_cancelado',
                      'datos_anonimizados'));

-- Solo la depuración automática deja eventos sin admin.
alter table public.pedidos_eventos
  add constraint pedidos_eventos_admin_requerido
    check (admin_id is not null or accion = 'datos_anonimizados');

-- Ajustes de privacidad: UNA sola fila. Nadie la lee ni la escribe por la
-- API (RLS sin políticas y sin permisos); se cambia en el SQL Editor.
create table public.ajustes_privacidad (
  id                        boolean primary key default true check (id),
  -- Días que se conservan los datos personales de un pedido cerrado.
  -- null = PENDIENTE (lo decide un abogado): la depuración no hace nada.
  plazo_conservacion_dias   integer check (plazo_conservacion_dias is null
                                           or plazo_conservacion_dias between 30 and 3650),
  actualizado_en            timestamptz not null default now()
);

comment on table public.ajustes_privacidad is
  'Plazo de conservación de datos personales de pedidos (0011). Una sola fila. null = pendiente del abogado.';

insert into public.ajustes_privacidad (id, plazo_conservacion_dias) values (true, null);

alter table public.ajustes_privacidad enable row level security;
revoke all on table public.ajustes_privacidad from public, anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Núcleo (sin permisos para nadie): borra los datos de UN pedido ya
--    bloqueado por quien lo llama.
-- ════════════════════════════════════════════════════════════════════════
create function public.pedido_anonimizar_datos(p_pedido uuid, p_admin uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set nombre = 'Anonimizado',
         email = 'anonimizado@pedido.invalid',
         telefono = '0000000000',
         calle_numero = 'Anonimizado',
         colonia = 'Anonimizado',
         codigo_postal = '00000',
         ciudad = 'Anonimizado',
         referencias = '',
         guia = null,
         motivo_cancelacion = case when motivo_cancelacion is null then null else 'Anonimizado' end,
         nota_revision = case when nota_revision is null then null else 'Anonimizado' end,
         anonimizado_en = now()
   where id = p_pedido;

  insert into public.pedidos_eventos (pedido_id, admin_id, accion, detalle)
  values (p_pedido, p_admin, 'datos_anonimizados',
          case when p_admin is null then 'depuración automática por plazo' else 'anonimizado por admin' end);
end;
$$;

revoke execute on function public.pedido_anonimizar_datos(uuid, uuid)
  from public, anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 3. anonimizar_pedido(pedido): solo admin
-- ════════════════════════════════════════════════════════════════════════
create function public.anonimizar_pedido(p_pedido uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;

  select * into v from public.pedidos where id = p_pedido for update;
  if not found then return 'no_existe'; end if;
  if v.anonimizado_en is not null then return 'ya_anonimizado'; end if;
  if v.estado not in ('enviado', 'cancelado') then return 'no_permitido'; end if;
  if v.requiere_revision then return 'en_revision'; end if;
  if v.estado = 'enviado'
     and (v.enviado_en > now() - interval '1 day' or v.correo_envio_reclamado_en is not null) then
    return 'muy_reciente';
  end if;
  if v.estado = 'cancelado' and v.mp_orden_id is not null
     and v.cancelado_en > now() - interval '30 days' then
    return 'muy_reciente';
  end if;

  perform public.pedido_anonimizar_datos(p_pedido, (select auth.uid()));
  return 'anonimizado';
end;
$$;

revoke execute on function public.anonimizar_pedido(uuid) from public, anon, service_role;
grant execute on function public.anonimizar_pedido(uuid) to authenticated;

-- ════════════════════════════════════════════════════════════════════════
-- 4. depurar_pedidos_antiguos(): pg_cron, una vez al día
-- ════════════════════════════════════════════════════════════════════════
-- Devuelve cuántos pedidos anonimizó. Con el plazo vacío (null) devuelve 0 y
-- no toca nada. Bloquea cada pedido (skip locked: si otro proceso lo tiene,
-- se queda para el día siguiente) y vuelve a revisar las condiciones.
create function public.depurar_pedidos_antiguos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plazo integer;
  v_id uuid;
  v_n integer := 0;
begin
  select plazo_conservacion_dias into v_plazo from public.ajustes_privacidad where id;
  if v_plazo is null then
    return 0;
  end if;

  for v_id in
    select p.id
    from public.pedidos as p
    where p.anonimizado_en is null
      and p.estado in ('enviado', 'cancelado')
      and not p.requiere_revision
      and coalesce(p.enviado_en, p.cancelado_en, p.creado_en) < now() - make_interval(days => v_plazo)
    order by p.id
    for update skip locked
  loop
    perform public.pedido_anonimizar_datos(v_id, null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.depurar_pedidos_antiguos() from public, anon, authenticated, service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'depurar-pedidos-antiguos';

-- Todos los días a las 09:23 UTC (03:23 en el centro de México).
select cron.schedule(
  'depurar-pedidos-antiguos',
  '23 9 * * *',
  $$select public.depurar_pedidos_antiguos();$$
);

commit;
