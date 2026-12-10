-- 0003_pedidos.sql
-- Pedidos y sus productos, con stock atómico y confirmación de pago.
-- Requiere 0001_admins.sql (is_admin) y 0002_productos.sql (productos).
-- Correr en el editor SQL del proyecto de DESARROLLO.
--
-- Idea general:
-- - Nadie escribe directo en estas tablas. Todo cambio pasa por funciones
--   (crear_pedido, confirmar_pago, ...) que validan y hacen el trabajo
--   completo en una sola transacción.
-- - Esas funciones solo las puede ejecutar service_role (la llave secreta,
--   usada únicamente en el servidor de Next.js).
-- - El público (anon) no puede leer ni escribir nada. Un usuario con sesión
--   solo puede leer si es admin.

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Tabla pedidos
-- ════════════════════════════════════════════════════════════════════════
-- Montos en centavos (enteros). Precios, envío y total quedan CONGELADOS al
-- crear el pedido: si después cambia el precio de un producto, el pedido
-- conserva el que se cobró.
create table public.pedidos (
  id                    uuid primary key default gen_random_uuid(),
  -- Número legible para el cliente y para Javi: "Pedido #1001".
  numero                bigint generated always as identity (start with 1001) unique,

  estado                text not null default 'pendiente_pago'
                        check (estado in ('pendiente_pago', 'pagado', 'cancelado', 'enviado')),

  subtotal_centavos     integer not null check (subtotal_centavos >= 0),
  envio_centavos        integer not null check (envio_centavos between 0 and 1000000),
  total_centavos        integer not null,
  moneda                text not null default 'MXN' check (moneda = 'MXN'),

  -- Contacto y envío: solo lo necesario para entregar el pedido.
  nombre                text not null check (char_length(nombre) between 2 and 120),
  email                 text not null
                        check (char_length(email) <= 254
                               and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
                               and email = lower(email)),
  telefono              text not null check (telefono ~ '^[0-9]{10}$'),
  calle_numero          text not null check (char_length(calle_numero) between 3 and 150),
  colonia               text not null check (char_length(colonia) between 2 and 120),
  codigo_postal         text not null check (codigo_postal ~ '^[0-9]{5}$'),
  ciudad                text not null check (char_length(ciudad) between 2 and 120),
  estado_republica      text not null check (estado_republica in (
                          'Aguascalientes', 'Baja California', 'Baja California Sur',
                          'Campeche', 'Chiapas', 'Chihuahua', 'Ciudad de México',
                          'Coahuila', 'Colima', 'Durango', 'Estado de México',
                          'Guanajuato', 'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán',
                          'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca', 'Puebla',
                          'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa',
                          'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz',
                          'Yucatán', 'Zacatecas')),
  referencias           text not null default '' check (char_length(referencias) <= 300),

  -- Cuándo aceptó Términos y condiciones y Aviso de privacidad.
  terminos_aceptados_en timestamptz not null,

  -- Mercado Pago. mp_pago_id solo se llena con el pago que CONFIRMÓ el pedido.
  mp_preferencia_id     text unique
                        check (mp_preferencia_id is null or char_length(mp_preferencia_id) between 1 and 100),
  mp_pago_id            text unique check (mp_pago_id is null or mp_pago_id ~ '^[0-9]{1,20}$'),
  mp_estado             text check (mp_estado is null or char_length(mp_estado) <= 40),

  -- Casos que Javi debe revisar a mano (por ejemplo, pagó pero ya no había stock).
  requiere_revision     boolean not null default false,
  motivo_revision       text check (motivo_revision is null or char_length(motivo_revision) <= 300),

  creado_en             timestamptz not null default now(),
  vence_en              timestamptz not null,
  pagado_en             timestamptz,
  cancelado_en          timestamptz,
  enviado_en            timestamptz,
  actualizado_en        timestamptz not null default now(),

  constraint pedidos_total_cuadra check (total_centavos = subtotal_centavos + envio_centavos),
  constraint pedidos_vence_despues check (vence_en > creado_en),
  constraint pedidos_pagado_completo check (
    estado not in ('pagado', 'enviado') or (pagado_en is not null and mp_pago_id is not null)
  ),
  constraint pedidos_cancelado_completo check (estado <> 'cancelado' or cancelado_en is not null),
  constraint pedidos_enviado_completo check (estado <> 'enviado' or enviado_en is not null)
);

-- Índices para buscar rápido los pedidos pendientes (vencidos y límites).
create index pedidos_pendientes_vence_idx
  on public.pedidos (vence_en) where estado = 'pendiente_pago';
create index pedidos_pendientes_email_idx
  on public.pedidos (email) where estado = 'pendiente_pago';
create index pedidos_pendientes_telefono_idx
  on public.pedidos (telefono) where estado = 'pendiente_pago';

-- ════════════════════════════════════════════════════════════════════════
-- 2. Tabla pedido_items (productos de cada pedido, congelados)
-- ════════════════════════════════════════════════════════════════════════
-- on delete restrict: un producto que aparece en un pedido NO se puede
-- borrar (solo ocultar con activa = false), para no romper el historial.
create table public.pedido_items (
  id                        bigint generated always as identity primary key,
  pedido_id                 uuid not null references public.pedidos (id) on delete restrict,
  producto_id               uuid not null references public.productos (id) on delete restrict,
  slug                      text not null,
  nombre                    text not null,
  tipo                      text not null check (tipo in ('carta_suelta', 'producto_sellado')),
  precio_unitario_centavos  integer not null check (precio_unitario_centavos > 0),
  cantidad                  integer not null check (cantidad > 0),
  subtotal_centavos         integer not null,

  constraint pedido_items_subtotal_cuadra
    check (subtotal_centavos = precio_unitario_centavos * cantidad),
  constraint pedido_items_producto_unico unique (pedido_id, producto_id)
);

create index pedido_items_producto_idx on public.pedido_items (producto_id);

-- ════════════════════════════════════════════════════════════════════════
-- 3. Trigger: actualizado_en
-- ════════════════════════════════════════════════════════════════════════
create function public.pedidos_actualizar_actualizado_en()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en = now();
  return new;
end;
$$;

create trigger pedidos_actualizado_en
  before update on public.pedidos
  for each row
  execute function public.pedidos_actualizar_actualizado_en();

-- ════════════════════════════════════════════════════════════════════════
-- 4. Funciones internas (nadie las puede llamar desde la API)
-- ════════════════════════════════════════════════════════════════════════
-- Sin security definer: solo las llaman las funciones de abajo, que ya
-- corren con los permisos del dueño.

-- Devuelve al inventario las piezas de un pedido.
-- Recorre los productos ordenados por id, igual que crear_pedido, para que
-- dos operaciones al mismo tiempo bloqueen las filas en el mismo orden.
create function public.pedido_devolver_stock(p_pedido uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_item record;
begin
  for v_item in
    select producto_id, cantidad
    from public.pedido_items
    where pedido_id = p_pedido
    order by producto_id
  loop
    update public.productos
       set cantidad = cantidad + v_item.cantidad
     where id = v_item.producto_id;
  end loop;
end;
$$;

-- Vuelve a apartar las piezas de un pedido (para un pago que llegó después
-- de que el pedido venció). Todo o nada: si una pieza no alcanza, se
-- deshacen las demás y devuelve false.
create function public.pedido_reapartar_stock(p_pedido uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_item record;
begin
  begin
    for v_item in
      select producto_id, cantidad
      from public.pedido_items
      where pedido_id = p_pedido
      order by producto_id
    loop
      update public.productos
         set cantidad = cantidad - v_item.cantidad
       where id = v_item.producto_id
         and cantidad >= v_item.cantidad;
      if not found then
        raise exception 'sin_stock';
      end if;
    end loop;
  exception
    -- Este bloque interno se deshace completo (incluidas las piezas ya apartadas).
    when raise_exception then
      return false;
  end;
  return true;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 5. Funciones que usa el servidor (solo service_role)
-- ════════════════════════════════════════════════════════════════════════
-- security definer: corren con los permisos del dueño (postgres), así pueden
-- descontar stock y crear pedidos aunque service_role NO tenga permiso de
-- escribir directo en esas tablas.
-- search_path = '': todo va con nombre completo (public.tabla).
--
-- Errores que el servidor sabe traducir (mensaje del error):
--   datos_invalidos   : la entrada no tiene el formato esperado
--   sin_stock         : algún producto no tiene piezas suficientes o está inactivo
--   limite_pendientes : ese correo o teléfono ya tiene 2 pedidos sin pagar

-- 5a. Libera los pedidos vencidos: devuelve su stock y los marca cancelados.
--     El servidor la llama justo antes de crear un pedido, en el webhook y en
--     la página de resultado ("liberación perezosa", sin servicios extra).
--     skip locked: si otra llamada ya está liberando un pedido, se lo salta.
create function public.liberar_pedidos_vencidos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_liberados integer := 0;
begin
  for v_id in
    select id
    from public.pedidos
    where estado = 'pendiente_pago'
      and vence_en < now()
    order by vence_en
    limit 100
    for update skip locked
  loop
    perform public.pedido_devolver_stock(v_id);
    update public.pedidos
       set estado = 'cancelado', cancelado_en = now()
     where id = v_id;
    v_liberados := v_liberados + 1;
  end loop;
  return v_liberados;
end;
$$;

-- 5b. Crea un pedido descontando el stock en UNA transacción.
--     p_items: [{"id": "<uuid>", "cantidad": 2}, ...] (cualquier otro campo,
--              como un precio, se ignora: el precio sale de public.productos).
--     p_contacto: nombre, email, telefono, calle_numero, colonia,
--                 codigo_postal, ciudad, estado_republica, referencias,
--                 acepta_terminos (debe ser true).
--     Si cualquier producto no alcanza, falla completo y no cambia nada.
create function public.crear_pedido(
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

  update public.pedidos
     set subtotal_centavos = v_subtotal,
         total_centavos = v_subtotal + p_envio_centavos
   where id = v_pedido;

  return v_pedido;
end;
$$;

-- 5c. Guarda el id de la preferencia de Mercado Pago (una sola vez).
create function public.registrar_preferencia(p_pedido uuid, p_preferencia_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_preferencia_id is null or char_length(p_preferencia_id) not between 1 and 100 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  update public.pedidos
     set mp_preferencia_id = p_preferencia_id
   where id = p_pedido
     and estado = 'pendiente_pago'
     and mp_preferencia_id is null;
  return found;
end;
$$;

-- 5d. Cancela un pedido que sigue sin pagar y devuelve su stock
--     (por ejemplo, si Mercado Pago no pudo crear la preferencia).
create function public.cancelar_pedido_pendiente(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado text;
begin
  select estado into v_estado
  from public.pedidos
  where id = p_pedido
  for update;

  if v_estado is distinct from 'pendiente_pago' then
    return false;
  end if;

  perform public.pedido_devolver_stock(p_pedido);
  update public.pedidos
     set estado = 'cancelado', cancelado_en = now()
   where id = p_pedido;
  return true;
end;
$$;

-- 5e. Aplica a un pedido el pago que el servidor CONSULTÓ en la API de
--     Mercado Pago. Idempotente: el mismo aviso repetido no cambia nada.
--     Solo marca pagado si el pago está aprobado, en MXN y por el total exacto.
--     Respuestas:
--       pedido_no_existe, ya_pagado, no_aprobado, monto_distinto,
--       pago_duplicado, pagado, pagado_tras_vencer, pagado_sin_stock
create function public.confirmar_pago(
  p_pedido          uuid,
  p_pago_id         text,
  p_estado_mp       text,
  p_monto_centavos  bigint,
  p_moneda          text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
begin
  if p_pago_id is null or p_pago_id !~ '^[0-9]{1,20}$'
     or p_estado_mp is null or char_length(p_estado_mp) not between 1 and 40 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  -- Bloquea el pedido: dos avisos al mismo tiempo se atienden uno por uno.
  select * into v
  from public.pedidos
  where id = p_pedido
  for update;

  if not found then
    return 'pedido_no_existe';
  end if;

  -- 1. Este mismo pago ya confirmó el pedido: no hay nada que hacer.
  if v.mp_pago_id = p_pago_id then
    return 'ya_pagado';
  end if;

  -- 2. Pago no aprobado (pendiente, en proceso, rechazado...): solo se anota
  --    el último estado visto si el pedido sigue pendiente.
  if p_estado_mp <> 'approved' then
    if v.estado = 'pendiente_pago' and v.mp_estado is distinct from p_estado_mp then
      update public.pedidos set mp_estado = p_estado_mp where id = p_pedido;
    end if;
    return 'no_aprobado';
  end if;

  -- 3. Aprobado, pero con otra moneda u otro monto: NO se marca pagado.
  if p_moneda is distinct from 'MXN' or p_monto_centavos is distinct from v.total_centavos then
    update public.pedidos
       set requiere_revision = true,
           motivo_revision = 'monto_distinto: pago ' || p_pago_id
     where id = p_pedido
       and motivo_revision is distinct from 'monto_distinto: pago ' || p_pago_id;
    return 'monto_distinto';
  end if;

  -- 4. El pedido ya estaba pagado con OTRO pago aprobado (doble cobro).
  if v.estado in ('pagado', 'enviado') then
    update public.pedidos
       set requiere_revision = true,
           motivo_revision = 'pago_duplicado: pago ' || p_pago_id
     where id = p_pedido
       and motivo_revision is distinct from 'pago_duplicado: pago ' || p_pago_id;
    return 'pago_duplicado';
  end if;

  -- 5. Caso normal: pendiente -> pagado (aunque haya pasado la hora de
  --    vencimiento, mientras no se haya liberado, el stock sigue apartado).
  if v.estado = 'pendiente_pago' then
    update public.pedidos
       set estado = 'pagado', pagado_en = now(),
           mp_pago_id = p_pago_id, mp_estado = 'approved'
     where id = p_pedido;
    return 'pagado';
  end if;

  -- 6. El pedido ya se había cancelado por vencimiento: se intenta volver a
  --    apartar el stock. Si no alcanza, queda para revisión (reembolso).
  if public.pedido_reapartar_stock(p_pedido) then
    update public.pedidos
       set estado = 'pagado', pagado_en = now(),
           mp_pago_id = p_pago_id, mp_estado = 'approved'
     where id = p_pedido;
    return 'pagado_tras_vencer';
  end if;

  update public.pedidos
     set requiere_revision = true,
         mp_estado = 'approved',
         motivo_revision = 'pagado_sin_stock: pago ' || p_pago_id
   where id = p_pedido
     and motivo_revision is distinct from 'pagado_sin_stock: pago ' || p_pago_id;
  return 'pagado_sin_stock';
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 6. RLS: el público no ve nada; un usuario con sesión solo si es admin
-- ════════════════════════════════════════════════════════════════════════
alter table public.pedidos enable row level security;
alter table public.pedido_items enable row level security;

create policy pedidos_lectura_admin
  on public.pedidos
  for select
  to authenticated
  using ((select public.is_admin()));

create policy pedido_items_lectura_admin
  on public.pedido_items
  for select
  to authenticated
  using ((select public.is_admin()));

-- ════════════════════════════════════════════════════════════════════════
-- 7. Permisos mínimos y explícitos
-- ════════════════════════════════════════════════════════════════════════
-- Tablas: nadie puede insertar, editar ni borrar directo.
revoke all on table public.pedidos, public.pedido_items
  from anon, authenticated, service_role;

-- anon: nada.
-- authenticated: leer (RLS deja ver solo a admins).
grant select on table public.pedidos, public.pedido_items to authenticated;
-- service_role (servidor): leer, para las páginas de resultado.
grant select on table public.pedidos, public.pedido_items to service_role;

-- productos: service_role solo puede LEER. El stock cambia únicamente
-- dentro de las funciones de arriba. (No afecta a anon ni a authenticated:
-- sus permisos de 0002 siguen igual.)
revoke all on table public.productos from service_role;
grant select on table public.productos to service_role;

grant usage on schema public to service_role;

-- Funciones del servidor: solo service_role.
revoke execute on function
  public.liberar_pedidos_vencidos(),
  public.crear_pedido(jsonb, jsonb, integer, integer),
  public.registrar_preferencia(uuid, text),
  public.cancelar_pedido_pendiente(uuid),
  public.confirmar_pago(uuid, text, text, bigint, text)
  from public, anon, authenticated;

grant execute on function
  public.liberar_pedidos_vencidos(),
  public.crear_pedido(jsonb, jsonb, integer, integer),
  public.registrar_preferencia(uuid, text),
  public.cancelar_pedido_pendiente(uuid),
  public.confirmar_pago(uuid, text, text, bigint, text)
  to service_role;

-- Funciones internas y del trigger: nadie desde la API.
revoke execute on function
  public.pedido_devolver_stock(uuid),
  public.pedido_reapartar_stock(uuid),
  public.pedidos_actualizar_actualizado_en()
  from public, anon, authenticated, service_role;

commit;
