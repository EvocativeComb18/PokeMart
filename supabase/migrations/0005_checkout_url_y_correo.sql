-- 0005_checkout_url_y_correo.sql
-- Pedido pendiente recuperable y correo de confirmación de pago.
-- Requiere 0003_pedidos.sql y 0004_confirmar_pago_reversos.sql.
-- Correr en el editor SQL del proyecto de DESARROLLO.
--
-- Qué cambia:
-- 1. es_url_checkout_mp(texto): regla ESTRICTA para el enlace de pago de
--    Mercado Pago. Solo https, solo dominios mercadopago.com o
--    mercadopago.com.(ar|br|cl|co|mx|pe|uy|ve) (con o sin subdominio), sin
--    usuario (@), sin puerto
--    y solo caracteres válidos de URL. La usan el CHECK y registrar_orden.
-- 2. Columna mp_checkout_url (enlace para "Completar pago").
-- 3. registrar_orden(pedido, orden_id, checkout_url): guarda las dos cosas
--    a la vez, una sola vez y solo si el pedido sigue pendiente. Se elimina
--    la versión anterior de 2 parámetros. Solo service_role.
-- 4. Correo de pago: columnas correo_pago_reclamado_en y
--    correo_pago_enviado_en, y tres funciones (solo service_role):
--    - reclamar_correo_pago: devuelve true UNA sola vez (atómico) si el
--      pedido está pagado y su correo no se ha enviado. Un reclamo de más
--      de 10 minutos (el servidor se cayó a la mitad) se puede volver a
--      reclamar.
--    - marcar_correo_pago_enviado: el envío salió bien.
--    - liberar_correo_pago: el envío falló; se podrá intentar otra vez.
--
-- ⚠️ Al correr esta migración, el código actual (que llama a registrar_orden
-- con 2 parámetros) deja de poder crear pedidos hasta que se suba el código
-- nuevo: el checkout mostrará "No pudimos conectar con Mercado Pago" y
-- devolverá el stock. Correrla junto con el código del paso 6.

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Regla del enlace de pago de Mercado Pago
-- ════════════════════════════════════════════════════════════════════════
-- Acepta:   https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=...
-- Rechaza:  http://..., https://mercadopago.com@evil.com/,
--           https://evilmercadopago.com/, https://www.mercadopago.com.mx.evil.com/,
--           https://www.mercadopago.com.mx:8443/, https://www.mercadopago.com.ru/,
--           https://mercadopago.com.xx/, espacios, comillas, "\", etc.
-- Cómo: después de "https://" viene el nombre del sitio, que debe terminar
-- EXACTAMENTE en mercadopago.com o mercadopago.com.<país de Mercado Pago>
-- (ar, br, cl, co, mx, pe, uy, ve); justo después solo
-- puede venir "/" (o nada). Así "@", ":" (puerto) u otro dominio pegado no
-- caben. El resto solo admite caracteres de URL (RFC 3986), sin "@",
-- comillas, corchetes, espacios ni "\".
create function public.es_url_checkout_mp(p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_url is not null
     and char_length(p_url) <= 2048
     and p_url ~ '^https://([a-z0-9-]{1,63}\.)*mercadopago\.com(\.(ar|br|cl|co|mx|pe|uy|ve))?(/[A-Za-z0-9._~:/?#!$&()*+,;=%-]*)?$';
$$;

comment on function public.es_url_checkout_mp(text) is
  'true si el texto es un enlace https de Mercado Pago (mercadopago.com o mercadopago.com.ar/br/cl/co/mx/pe/uy/ve), sin usuario ni puerto.';

-- ════════════════════════════════════════════════════════════════════════
-- 2. Columnas nuevas
-- ════════════════════════════════════════════════════════════════════════
alter table public.pedidos
  add column mp_checkout_url text,
  add column correo_pago_reclamado_en timestamptz,
  add column correo_pago_enviado_en timestamptz;

alter table public.pedidos
  add constraint pedidos_mp_checkout_url_formato
    check (mp_checkout_url is null or public.es_url_checkout_mp(mp_checkout_url)),
  -- El enlace solo existe junto con su orden.
  add constraint pedidos_mp_checkout_url_con_orden
    check (mp_checkout_url is null or mp_orden_id is not null),
  -- El correo de pago solo puede constar como enviado si el pedido se pagó.
  add constraint pedidos_correo_pago_tras_pagar
    check (correo_pago_enviado_en is null or pagado_en is not null);

comment on column public.pedidos.mp_checkout_url is
  'Enlace de pago (checkout_url) de la orden de Mercado Pago, para "Completar pago".';
comment on column public.pedidos.correo_pago_reclamado_en is
  'Cuándo un servidor tomó el envío del correo de pago (evita enviarlo dos veces).';
comment on column public.pedidos.correo_pago_enviado_en is
  'Cuándo se envió el correo de confirmación de pago.';

-- ════════════════════════════════════════════════════════════════════════
-- 3. registrar_orden con el enlace de pago
-- ════════════════════════════════════════════════════════════════════════
drop function public.registrar_orden(uuid, text);

create function public.registrar_orden(p_pedido uuid, p_orden_id text, p_checkout_url text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_orden_id is null or p_orden_id !~ '^[A-Za-z0-9_-]{1,64}$'
     or not public.es_url_checkout_mp(p_checkout_url) then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;
  update public.pedidos
     set mp_orden_id = p_orden_id,
         mp_checkout_url = p_checkout_url
   where id = p_pedido
     and estado = 'pendiente_pago'
     and mp_orden_id is null;
  return found;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 4. Correo de confirmación de pago: reclamar, marcar, liberar
-- ════════════════════════════════════════════════════════════════════════
-- Un UPDATE con todas las condiciones en el WHERE es atómico: si dos
-- servidores reclaman a la vez, el segundo espera al primero, vuelve a
-- revisar las condiciones y ya no cumple (devuelve false).
create function public.reclamar_correo_pago(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_pago_reclamado_en = now()
   where id = p_pedido
     and estado in ('pagado', 'enviado')
     and correo_pago_enviado_en is null
     and (correo_pago_reclamado_en is null
          or correo_pago_reclamado_en < now() - interval '10 minutes');
  return found;
end;
$$;

create function public.marcar_correo_pago_enviado(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_pago_enviado_en = now(),
         correo_pago_reclamado_en = null
   where id = p_pedido
     and correo_pago_enviado_en is null
     and correo_pago_reclamado_en is not null;
  return found;
end;
$$;

create function public.liberar_correo_pago(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_pago_reclamado_en = null
   where id = p_pedido
     and correo_pago_enviado_en is null
     and correo_pago_reclamado_en is not null;
  return found;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 5. Permisos: solo service_role (igual que las demás funciones de pedidos)
-- ════════════════════════════════════════════════════════════════════════
revoke execute on function
  public.es_url_checkout_mp(text),
  public.registrar_orden(uuid, text, text),
  public.reclamar_correo_pago(uuid),
  public.marcar_correo_pago_enviado(uuid),
  public.liberar_correo_pago(uuid)
  from public, anon, authenticated;

grant execute on function
  public.registrar_orden(uuid, text, text),
  public.reclamar_correo_pago(uuid),
  public.marcar_correo_pago_enviado(uuid),
  public.liberar_correo_pago(uuid)
  to service_role;

commit;
