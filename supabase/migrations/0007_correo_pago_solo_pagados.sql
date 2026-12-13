-- 0007_correo_pago_solo_pagados.sql
-- El correo de confirmación de pago solo se manda a pedidos PAGADOS que NO
-- están en revisión. Requiere 0005_checkout_url_y_correo.sql.
-- ESPERANDO EL VISTO BUENO DE FERNANDO: NO CORRER AÚN. Primero en DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- reclamar_correo_pago (0005) dejaba tomar el correo de pedidos 'pagado' o
-- 'enviado', estuvieran o no en revisión. Si el primer envío fallaba y el
-- reintento llegaba tarde, el cliente podía recibir "Recibimos el pago…
-- preparamos tu pedido" cuando:
--   - el pedido ya se había enviado, o
--   - el pago estaba en revisión (pago duplicado, reembolso o contracargo).
-- Ahora solo se puede reclamar si estado = 'pagado' y requiere_revision =
-- false. Todo lo demás (una sola vez, reclamo colgado de 10 minutos,
-- permisos solo para service_role) queda igual.
--
-- Cambia solo el cuerpo de la función: mismo nombre, mismos parámetros y
-- misma respuesta. `create or replace` conserva los permisos; se repiten
-- por claridad.

begin;

create or replace function public.reclamar_correo_pago(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_pago_reclamado_en = now()
   where id = p_pedido
     and estado = 'pagado'
     and not requiere_revision
     and correo_pago_enviado_en is null
     and (correo_pago_reclamado_en is null
          or correo_pago_reclamado_en < now() - interval '10 minutes');
  return found;
end;
$$;

comment on function public.reclamar_correo_pago(uuid) is
  'Toma el envío del correo de pago UNA sola vez: solo pedidos pagados, sin revisión y sin correo enviado.';

revoke execute on function public.reclamar_correo_pago(uuid) from public, anon, authenticated;
grant execute on function public.reclamar_correo_pago(uuid) to service_role;

commit;
