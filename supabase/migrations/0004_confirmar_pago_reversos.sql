-- 0004_confirmar_pago_reversos.sql
-- Reemplaza confirmar_pago (de 0003) para manejar pagos revertidos.
-- Requiere 0003_pedidos.sql. Correr en el editor SQL del proyecto de DESARROLLO.
--
-- Qué cambia: si llega un aviso del MISMO pago que ya confirmó el pedido y su
-- estado ahora es refunded (reembolsado), charged_back (contracargo) o
-- cancelled (cancelado), el pedido queda con requiere_revision = true,
-- motivo_revision = 'pago_revertido: <estado> pago <id>' y mp_estado
-- actualizado. El estado del pedido NO cambia (Javi decide qué hacer).
-- Todo lo demás se comporta igual que en 0003.
--
-- create or replace con la misma firma conserva los permisos de la función;
-- aun así se vuelven a declarar al final para que quede explícito.

begin;

-- 5e. Aplica a un pedido el pago que el servidor CONSULTÓ en la API de
--     Mercado Pago. Idempotente: el mismo aviso repetido no cambia nada.
--     Solo marca pagado si el pago está aprobado, en MXN y por el total exacto.
--     Respuestas:
--       pedido_no_existe, ya_pagado, pago_revertido, no_aprobado,
--       monto_distinto, pago_duplicado, pagado, pagado_tras_vencer,
--       pagado_sin_stock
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

  -- 1. Este mismo pago ya confirmó el pedido.
  if v.mp_pago_id = p_pago_id then
    -- 1a. NUEVO en 0004: el pago se revirtió después (reembolso, contracargo
    --     o cancelación). No se cambia el estado del pedido (puede que ya se
    --     haya enviado): se marca para que Javi lo revise y se anota el estado.
    --     Idempotente: el mismo aviso repetido no vuelve a escribir.
    if p_estado_mp in ('refunded', 'charged_back', 'cancelled') then
      if v.mp_estado is distinct from p_estado_mp
         or v.requiere_revision is distinct from true
         or v.motivo_revision is distinct from
            'pago_revertido: ' || p_estado_mp || ' pago ' || p_pago_id then
        update public.pedidos
           set requiere_revision = true,
               mp_estado = p_estado_mp,
               motivo_revision = 'pago_revertido: ' || p_estado_mp || ' pago ' || p_pago_id
         where id = p_pedido;
      end if;
      return 'pago_revertido';
    end if;
    -- 1b. Cualquier otro aviso del mismo pago: no hay nada que hacer.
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

-- Permisos (los mismos de 0003): solo service_role.
revoke execute on function public.confirmar_pago(uuid, text, text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.confirmar_pago(uuid, text, text, bigint, text)
  to service_role;

commit;
