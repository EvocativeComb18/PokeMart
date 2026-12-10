-- 0004_confirmar_pago_reversos.sql
-- Ajustes de pedidos para Checkout Pro vía la API de Orders de Mercado Pago.
-- Requiere 0003_pedidos.sql. Correr en el editor SQL del proyecto de DESARROLLO.
--
-- Qué cambia respecto a 0003:
-- 1. Ids de Mercado Pago con letras: las órdenes tienen ids como
--    "ORD01J49MMW3SSBK5PSV3DFR32959". Se aceptan letras, números, "-" y "_"
--    (hasta 64) en mp_pago_id y en la columna de la orden.
-- 2. La columna mp_preferencia_id pasa a llamarse mp_orden_id (id de la orden
--    creada para el pedido), y registrar_preferencia se reemplaza por
--    registrar_orden (mismos permisos: solo service_role).
-- 3. confirmar_pago (create or replace, misma firma y mismos permisos):
--    a) acepta ids con letras;
--    b) NUEVO "orden_distinta": si el pedido ya tiene una orden registrada y
--       el cobro que llega es otro, no se confirma nada;
--    c) NUEVO "pago_revertido": si el mismo cobro que ya confirmó el pedido
--       llega como refunded, partially_refunded o charged_back, el pedido
--       queda con requiere_revision = true, motivo 'pago_revertido: <estado>'
--       y mp_estado actualizado, SIN cambiar su estado. Idempotente.
--    Todo lo demás se comporta igual que en 0003.

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Formato de ids: quitar los CHECK de solo dígitos de 0003
-- ════════════════════════════════════════════════════════════════════════
-- Se buscan por columna (no por nombre) los CHECK de UNA sola columna sobre
-- mp_pago_id y mp_preferencia_id. Los CHECK de varias columnas (como
-- pedidos_pagado_completo) no se tocan.
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint as c
    join pg_attribute as a
      on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.pedidos'::regclass
      and c.contype = 'c'
      and array_length(c.conkey, 1) = 1
      and a.attname in ('mp_pago_id', 'mp_preferencia_id')
  loop
    execute format('alter table public.pedidos drop constraint %I', r.conname);
  end loop;
end;
$$;

-- 2. Renombrar la columna de la preferencia a la orden (su UNIQUE se conserva).
alter table public.pedidos rename column mp_preferencia_id to mp_orden_id;

-- 3. Nuevos CHECK: letras, números, "-" y "_", hasta 64 caracteres.
alter table public.pedidos
  add constraint pedidos_mp_orden_id_formato
    check (mp_orden_id is null or mp_orden_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  add constraint pedidos_mp_pago_id_formato
    check (mp_pago_id is null or mp_pago_id ~ '^[A-Za-z0-9_-]{1,64}$');

comment on column public.pedidos.mp_orden_id is
  'Id de la orden de Mercado Pago (API de Orders) creada para este pedido.';
comment on column public.pedidos.mp_pago_id is
  'Id del cobro de Mercado Pago (la orden) que confirmó el pedido.';

-- ════════════════════════════════════════════════════════════════════════
-- 4. registrar_preferencia -> registrar_orden
-- ════════════════════════════════════════════════════════════════════════
drop function public.registrar_preferencia(uuid, text);

-- Guarda el id de la orden de Mercado Pago (una sola vez, solo si el pedido
-- sigue pendiente).
create function public.registrar_orden(p_pedido uuid, p_orden_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_orden_id is null or p_orden_id !~ '^[A-Za-z0-9_-]{1,64}$' then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  update public.pedidos
     set mp_orden_id = p_orden_id
   where id = p_pedido
     and estado = 'pendiente_pago'
     and mp_orden_id is null;
  return found;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 5. confirmar_pago
-- ════════════════════════════════════════════════════════════════════════
-- Aplica a un pedido el cobro (orden) que el servidor CONSULTÓ en la API de
-- Mercado Pago. El servidor traduce el estado de la orden así:
--   processed + accredited          -> 'approved'
--   refunded / partially_refunded   -> 'refunded' / 'partially_refunded'
--   charged_back                    -> 'charged_back'
--   cualquier otro                  -> su estado tal cual (no aprobado)
-- Solo marca pagado si es 'approved', en MXN y por el total exacto.
-- Idempotente: el mismo aviso repetido no cambia nada.
-- Respuestas:
--   pedido_no_existe, orden_distinta, ya_pagado, pago_revertido,
--   no_aprobado, monto_distinto, pago_duplicado, pagado,
--   pagado_tras_vencer, pagado_sin_stock
create or replace function public.confirmar_pago(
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
  if p_pago_id is null or p_pago_id !~ '^[A-Za-z0-9_-]{1,64}$'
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

  -- 0. NUEVO: el pedido tiene registrada otra orden. No se toca nada.
  if v.mp_orden_id is not null and v.mp_orden_id <> p_pago_id then
    return 'orden_distinta';
  end if;

  -- 1. Este mismo cobro ya confirmó el pedido.
  if v.mp_pago_id = p_pago_id then
    -- 1a. NUEVO: el cobro se revirtió (reembolso total o parcial, o
    --     contracargo). No cambia el estado del pedido (puede que ya se haya
    --     enviado): queda para que Javi lo revise. Idempotente: el mismo
    --     aviso repetido no vuelve a escribir.
    if p_estado_mp in ('refunded', 'partially_refunded', 'charged_back') then
      if v.mp_estado is distinct from p_estado_mp
         or v.requiere_revision is distinct from true
         or v.motivo_revision is distinct from 'pago_revertido: ' || p_estado_mp then
        update public.pedidos
           set requiere_revision = true,
               mp_estado = p_estado_mp,
               motivo_revision = 'pago_revertido: ' || p_estado_mp
         where id = p_pedido;
      end if;
      return 'pago_revertido';
    end if;
    -- 1b. Cualquier otro aviso del mismo cobro: no hay nada que hacer.
    return 'ya_pagado';
  end if;

  -- 2. Cobro no aprobado (pendiente, en proceso, rechazado...): solo se anota
  --    el último estado visto si el pedido sigue pendiente.
  if p_estado_mp <> 'approved' then
    if v.estado = 'pendiente_pago' and v.mp_estado is distinct from p_estado_mp then
      update public.pedidos set mp_estado = p_estado_mp where id = p_pedido;
    end if;
    return 'no_aprobado';
  end if;

  -- 3. Aprobado, pero sin moneda, con otra moneda u otro monto: NO se marca
  --    pagado; queda para revisión.
  if p_moneda is distinct from 'MXN' or p_monto_centavos is distinct from v.total_centavos then
    update public.pedidos
       set requiere_revision = true,
           motivo_revision = 'monto_distinto: pago ' || p_pago_id
     where id = p_pedido
       and motivo_revision is distinct from 'monto_distinto: pago ' || p_pago_id;
    return 'monto_distinto';
  end if;

  -- 4. El pedido ya estaba pagado con OTRO cobro aprobado (doble cobro).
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
-- 6. Permisos (los mismos de 0003): solo service_role
-- ════════════════════════════════════════════════════════════════════════
revoke execute on function
  public.registrar_orden(uuid, text),
  public.confirmar_pago(uuid, text, text, bigint, text)
  from public, anon, authenticated;

grant execute on function
  public.registrar_orden(uuid, text),
  public.confirmar_pago(uuid, text, text, bigint, text)
  to service_role;

commit;
