-- 0013_permisos_explicitos.sql
-- Permisos EXPLÍCITOS para que el resultado de las migraciones no dependa de
-- las opciones del proyecto de Supabase. Requiere 0001 a 0012.
-- ESCRITA, NO APLICADA EN DESARROLLO: esperar la revisión de Fernando.
-- Probada el 2026-12-17 en una base LOCAL creada desde cero (Supabase CLI):
-- ver supabase/pruebas/0013_prueba.sql.
--
-- ── Por qué ─────────────────────────────────────────────────────────────
-- Al correr 0001 a 0012 en una base nueva (Supabase local) el esquema salió
-- igual al de desarrollo SALVO en permisos que nadie dio a propósito: los
-- pone Supabase según la opción del proyecto de "exponer automáticamente"
-- las tablas y funciones nuevas. Desarrollo tiene esa opción apagada; una
-- base nueva, encendida. Diferencias encontradas:
--   1. Secuencias (pedidos_numero_seq, pedido_items_id_seq,
--      pedidos_eventos_id_seq): en la base nueva anon, authenticated y
--      service_role tenían usage, select y update; en desarrollo, nada.
--      Nadie las necesita: los pedidos, items y eventos los insertan solo
--      funciones security definer (dueño postgres).
--   2. es_url_checkout_mp(text): en la base nueva la podía ejecutar
--      service_role; en desarrollo, nadie (solo la usa el CHECK de la tabla,
--      que se evalúa dentro de las funciones security definer).
--   3. is_admin(): en la base nueva también service_role; en desarrollo solo
--      authenticated (service_role se salta RLS y no la necesita).
--   4. Funciones de disparador (productos_actualizar_updated_at y
--      pedidos_actualizar_actualizado_en): la primera la puede ejecutar
--      cualquiera en los dos ambientes. No es un riesgo (Postgres no deja
--      llamar una función de disparador fuera de un disparador, y el
--      disparador no revisa este permiso al dispararse), pero se cierra para
--      que quede explícito.
-- Además (parte 5) se fijan los permisos POR OMISIÓN para lo que creen
-- migraciones futuras (dueño postgres, esquema public): tablas y secuencias
-- sin permisos para la API, y funciones sin permisos DIRECTOS para anon,
-- authenticated y service_role. Cada migración nueva debe dar sus GRANT
-- explícitos y revocar a PUBLIC en sus funciones (como ya hacen todas).
--
-- No cambia nada que la tienda use hoy: en desarrollo el resultado es igual
-- a lo que ya tiene (y en una base nueva queda igual a desarrollo).

begin;

-- 1. Secuencias: sin permisos para la API.
revoke all on sequence
  public.pedidos_numero_seq,
  public.pedido_items_id_seq,
  public.pedidos_eventos_id_seq
  from public, anon, authenticated, service_role;

-- 2. es_url_checkout_mp: solo la usa el CHECK de pedidos.mp_checkout_url.
revoke execute on function public.es_url_checkout_mp(text) from public, anon, authenticated, service_role;

-- 3. is_admin: solo usuarios con sesión (políticas RLS y funciones del panel).
revoke execute on function public.is_admin() from public, anon, service_role;
grant execute on function public.is_admin() to authenticated;

-- 4. Funciones de disparador: nadie las ejecuta a mano.
revoke execute on function
  public.productos_actualizar_updated_at(),
  public.pedidos_actualizar_actualizado_en()
  from public, anon, authenticated, service_role;

-- 5. Permisos por omisión de lo que cree postgres en public a partir de ahora.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;
-- OJO, a propósito NO se hace aquí: Postgres deja ejecutar a PUBLIC (todos)
-- cualquier función nueva, y eso no se puede quitar solo para un esquema;
-- habría que quitarlo de forma GLOBAL para todo lo que cree postgres (en
-- cualquier esquema, también lo creado desde el SQL Editor o el panel de
-- Supabase), y se decidió no hacerlo (2026-12-18). Por eso cada migración
-- sigue haciendo "revoke execute ... from public" en CADA función nueva, y
-- pruebas/verificar-permisos.sql marca FALLA si alguna quedó abierta.

commit;
