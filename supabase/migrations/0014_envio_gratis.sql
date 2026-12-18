-- 0014_envio_gratis.sql
-- Envío gratis a partir de un subtotal configurable. Requiere 0001 a 0013
-- (no depende de la 0013; si la 0013 no se aplica, corre igual sobre 0012).
-- ESCRITA Y PROBADA SOLO EN LA BASE LOCAL (Supabase CLI, ~/pokemart-local-test).
-- NO APLICADA en desarrollo ni en producción: esperar la revisión de Fernando.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- 1. public.ajustes_tienda: UNA fila. envio_gratis_desde_centavos = subtotal
--    (en centavos) a partir del cual el envío es gratis. null = sin envío
--    gratis. Empieza en NULL: Javi todavía no da la cantidad.
--    Cómo cambiarlo (SQL Editor de Supabase), por ejemplo $1,500.00:
--      update public.ajustes_tienda set envio_gratis_desde_centavos = 150000, actualizado_en = now();
--    Quitar el envío gratis:
--      update public.ajustes_tienda set envio_gratis_desde_centavos = null, actualizado_en = now();
-- 2. crear_pedido: MISMA firma y permisos. Después de calcular el subtotal con
--    los precios de la base (y de bloquear y descontar los productos en orden
--    por id, igual que antes), lee el monto y guarda envio_centavos = 0 si el
--    subtotal llega a él; si no, la tarifa normal que manda el servidor
--    (p_envio_centavos). El total sigue cuadrando (CHECK pedidos_total_cuadra).
-- 3. envio_gratis_desde_centavos(): devuelve el monto (o null), para que el
--    carrito y el checkout muestren lo mismo ("Te faltan $X para envío
--    gratis"). Solo lee un número que de todos modos se muestra en la
--    tienda: la pueden ejecutar anon, authenticated y service_role.
-- Nadie lee ni escribe la tabla directo desde la API (RLS sin políticas y sin
-- permisos); se cambia en el SQL Editor.

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Ajustes de la tienda (una fila)
-- ════════════════════════════════════════════════════════════════════════
create table public.ajustes_tienda (
  id                          boolean primary key default true check (id),
  -- null = sin envío gratis. Si hay monto: de $0.01 a $1,000,000.00.
  envio_gratis_desde_centavos integer check (envio_gratis_desde_centavos is null
                                             or envio_gratis_desde_centavos between 1 and 100000000),
  actualizado_en              timestamptz not null default now()
);

comment on table public.ajustes_tienda is
  'Ajustes de la tienda (0014). Una sola fila. envio_gratis_desde_centavos null = sin envío gratis.';

insert into public.ajustes_tienda (id, envio_gratis_desde_centavos) values (true, null);

alter table public.ajustes_tienda enable row level security;
revoke all on table public.ajustes_tienda from public, anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Lectura del monto (carrito y checkout)
-- ════════════════════════════════════════════════════════════════════════
create function public.envio_gratis_desde_centavos()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select a.envio_gratis_desde_centavos from public.ajustes_tienda as a where a.id;
$$;

revoke execute on function public.envio_gratis_desde_centavos() from public;
grant execute on function public.envio_gratis_desde_centavos() to anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 3. crear_pedido: envío decidido sobre el subtotal real
-- ════════════════════════════════════════════════════════════════════════
-- Igual que la versión de la 0003 salvo lo marcado con "0014". "create or
-- replace" con la misma firma conserva los permisos (solo service_role).
create or replace function public.crear_pedido(
  p_items           jsonb,
  p_contacto        jsonb,
  p_envio_centavos  integer,
  p_minutos_vigencia integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Deben coincidir con src/lib/carrito/reglas.ts y src/lib/pedidos/reglas.ts.
  c_max_lineas        constant integer := 30;
  c_max_por_producto  constant integer := 10;
  c_max_pendientes    constant integer := 2;
  c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

  v_email     text;
  v_telefono  text;
  v_pedido    uuid;
  v_subtotal  integer := 0;
  v_linea     record;
  v_producto  record;
  -- 0014: envío gratis desde este subtotal (null = sin envío gratis).
  v_gratis_desde integer;
  v_envio     integer;
begin
  -- ── Validación de la entrada ──────────────────────────────────────────
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) not between 1 and c_max_lineas then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) as e
    where jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'id') is distinct from 'string'
       or not coalesce((e ->> 'id') ~ c_uuid, false)
       or jsonb_typeof(e -> 'cantidad') is distinct from 'number'
       or not coalesce((e ->> 'cantidad') ~ '^[0-9]{1,2}$', false)
  ) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_items) as e
    where (e ->> 'cantidad')::integer not between 1 and c_max_por_producto
  ) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  -- Sin productos repetidos.
  if (select count(distinct lower(e ->> 'id')) from jsonb_array_elements(p_items) as e)
     <> jsonb_array_length(p_items) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_contacto) is distinct from 'object'
     or (p_contacto -> 'acepta_terminos') is distinct from 'true'::jsonb then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  if p_envio_centavos is null or p_envio_centavos not between 0 and 1000000
     or p_minutos_vigencia is null or p_minutos_vigencia not between 5 and 1440 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  v_email := lower(btrim(p_contacto ->> 'email'));
  v_telefono := btrim(p_contacto ->> 'telefono');
  if v_email is null or v_email = '' or v_telefono is null or v_telefono = '' then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  -- ── Límite: máximo 2 pedidos sin pagar por correo y por teléfono ─────
  -- Los candados (advisory locks) evitan que dos peticiones al mismo tiempo
  -- con el mismo correo o teléfono pasen las dos el conteo. Se liberan
  -- solos al terminar la transacción.
  perform pg_advisory_xact_lock(hashtextextended('pedidos:email:' || v_email, 0));
  perform pg_advisory_xact_lock(hashtextextended('pedidos:telefono:' || v_telefono, 0));

  if (select count(*) from public.pedidos
      where estado = 'pendiente_pago' and email = v_email) >= c_max_pendientes
     or (select count(*) from public.pedidos
         where estado = 'pendiente_pago' and telefono = v_telefono) >= c_max_pendientes then
    raise exception 'limite_pendientes' using errcode = 'P0001';
  end if;

  -- ── Pedido (los montos se completan al final) ────────────────────────
  -- Los CHECK de la tabla validan nombre, correo, teléfono, CP, estado, etc.
  insert into public.pedidos (
    subtotal_centavos, envio_centavos, total_centavos,
    nombre, email, telefono, calle_numero, colonia, codigo_postal,
    ciudad, estado_republica, referencias,
    terminos_aceptados_en, vence_en
  ) values (
    0, p_envio_centavos, p_envio_centavos,
    btrim(p_contacto ->> 'nombre'), v_email, v_telefono,
    btrim(p_contacto ->> 'calle_numero'), btrim(p_contacto ->> 'colonia'),
    btrim(p_contacto ->> 'codigo_postal'), btrim(p_contacto ->> 'ciudad'),
    btrim(p_contacto ->> 'estado_republica'),
    coalesce(btrim(p_contacto ->> 'referencias'), ''),
    now(), now() + make_interval(mins => p_minutos_vigencia)
  )
  returning id into v_pedido;

  -- ── Stock: descontar o fallar ───────────────────────────────────────
  -- Ordenado por id para bloquear las filas siempre en el mismo orden.
  for v_linea in
    select lower(e ->> 'id')::uuid as producto_id,
           (e ->> 'cantidad')::integer as cantidad
    from jsonb_array_elements(p_items) as e
    order by 1
  loop
    update public.productos
       set cantidad = cantidad - v_linea.cantidad
     where id = v_linea.producto_id
       and activa
       and cantidad >= v_linea.cantidad
    returning slug, nombre, tipo, precio_centavos into v_producto;

    if not found then
      -- detail: id del producto (no es dato personal), para avisar cuál fue.
      raise exception 'sin_stock'
        using errcode = 'P0001', detail = v_linea.producto_id::text;
    end if;

    insert into public.pedido_items (
      pedido_id, producto_id, slug, nombre, tipo,
      precio_unitario_centavos, cantidad, subtotal_centavos
    ) values (
      v_pedido, v_linea.producto_id, v_producto.slug, v_producto.nombre, v_producto.tipo,
      v_producto.precio_centavos, v_linea.cantidad,
      v_producto.precio_centavos * v_linea.cantidad
    );

    v_subtotal := v_subtotal + v_producto.precio_centavos * v_linea.cantidad;
  end loop;

  -- ── 0014: envío sobre el subtotal REAL (precios de la base) ──────────
  -- p_envio_centavos es la tarifa normal (la manda el servidor). Si hay un
  -- monto de envío gratis en ajustes_tienda y el subtotal llega a ese monto,
  -- el envío es 0. Única fuente de verdad del monto: ajustes_tienda.
  select a.envio_gratis_desde_centavos into v_gratis_desde
  from public.ajustes_tienda as a
  where a.id;
  v_envio := case
    when v_gratis_desde is not null and v_subtotal >= v_gratis_desde then 0
    else p_envio_centavos
  end;

  update public.pedidos
     set subtotal_centavos = v_subtotal,
         envio_centavos = v_envio,
         total_centavos = v_subtotal + v_envio
   where id = v_pedido;

  return v_pedido;
end;
$$;

commit;
