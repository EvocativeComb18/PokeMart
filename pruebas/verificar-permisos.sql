-- pruebas/verificar-permisos.sql
-- Verifica los permisos de la API (anon, authenticated, service_role y
-- PUBLIC) en el esquema public contra una lista EXPLÍCITA de lo permitido.
-- SOLO LEE: no cambia nada. Sin datos de clientes.
--
-- Cuándo correrlo: después de aplicar migraciones en CUALQUIER proyecto
-- (desarrollo, producción o uno nuevo), en el SQL Editor.
-- Resultado esperado: la última fila dice "RESUMEN: 0 FALLA".
--   FALLA = permiso que no está en la lista (o falta uno que sí debe estar).
--   AVISO = no es un riesgo, pero conviene saberlo (por ejemplo, funciones
--           de disparador que PUBLIC puede "ejecutar": Postgres no deja
--           llamarlas fuera de un disparador).
-- Si agregas una tabla, función o secuencia nueva en una migración,
-- agrégala también a la lista de abajo (y a su prueba SQL).

with
roles(r) as (values ('anon'), ('authenticated'), ('service_role')),

-- ── Lo permitido ─────────────────────────────────────────────────────────
tablas_permitidas(tabla, rol, privs) as (values
  ('productos', 'anon', 'select'),
  ('productos', 'authenticated', 'select,insert,update,delete'),
  ('productos', 'service_role', 'select'),
  ('pedidos', 'authenticated', 'select'),
  ('pedidos', 'service_role', 'select'),
  ('pedido_items', 'authenticated', 'select'),
  ('pedido_items', 'service_role', 'select'),
  ('pedidos_eventos', 'authenticated', 'select')
  -- admins, limites_peticiones, ajustes_privacidad y ajustes_tienda: nadie de la API.
),
funciones_permitidas(funcion, roles_ok) as (values
  -- Panel (revisan is_admin() por dentro).
  ('admin_cancelar_pedido_pagado(uuid,text)', 'authenticated'),
  ('admin_contadores()', 'authenticated'),
  ('admin_corregir_guia(uuid,text,text)', 'authenticated'),
  ('admin_marcar_enviado(uuid,text,text)', 'authenticated'),
  ('admin_resolver_revision(uuid,text)', 'authenticated'),
  ('anonimizar_pedido(uuid)', 'authenticated'),
  ('is_admin()', 'authenticated'),
  -- Servidor (llave secreta).
  ('cancelar_pedido_pendiente(uuid)', 'service_role'),
  ('confirmar_pago(uuid,text,text,bigint,text)', 'service_role'),
  ('crear_pedido(jsonb,jsonb,integer,integer)', 'service_role'),
  ('liberar_correo_envio(uuid)', 'service_role'),
  ('liberar_correo_pago(uuid)', 'service_role'),
  ('liberar_correo_proceso(uuid)', 'service_role'),
  ('liberar_pedidos_vencidos()', 'service_role'),
  ('marcar_correo_envio_enviado(uuid)', 'service_role'),
  ('marcar_correo_pago_enviado(uuid)', 'service_role'),
  ('marcar_correo_proceso_enviado(uuid)', 'service_role'),
  ('rate_limit_check(text,text,integer,integer)', 'service_role'),
  ('reclamar_correo_envio(uuid)', 'service_role'),
  ('reclamar_correo_pago(uuid)', 'service_role'),
  ('reclamar_correo_proceso(uuid)', 'service_role'),
  ('registrar_orden(uuid,text,text)', 'service_role'),
  -- Nadie de la API (las usan otras funciones, un CHECK o pg_cron).
  ('es_url_checkout_mp(text)', ''),
  ('pedido_devolver_stock(uuid)', ''),
  ('pedido_reapartar_stock(uuid)', ''),
  ('pedido_anonimizar_datos(uuid,uuid)', ''),
  ('depurar_pedidos_antiguos()', ''),
  -- 0014: el monto de envío gratis (un número que se muestra en la tienda).
  -- Si la 0014 no está aplicada, esta línea simplemente no se usa.
  ('envio_gratis_desde_centavos()', 'anon,authenticated,service_role')
),

-- ── Lo que hay ───────────────────────────────────────────────────────────
tablas as (
  select c.oid, c.relname::text as tabla, c.relrowsecurity as rls, c.relkind
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
),
permisos_tabla as (
  select t.tabla, roles.r as rol,
         concat_ws(',',
           case when has_table_privilege(roles.r, t.oid, 'select') then 'select' end,
           case when has_table_privilege(roles.r, t.oid, 'insert') then 'insert' end,
           case when has_table_privilege(roles.r, t.oid, 'update') then 'update' end,
           case when has_table_privilege(roles.r, t.oid, 'delete') then 'delete' end,
           case when has_table_privilege(roles.r, t.oid, 'truncate') then 'truncate' end,
           case when has_table_privilege(roles.r, t.oid, 'references') then 'references' end,
           case when has_table_privilege(roles.r, t.oid, 'trigger') then 'trigger' end) as privs
  from tablas t cross join roles
),
funciones as (
  select p.oid, p.oid::regprocedure::text as firma, p.prorettype::regtype::text as devuelve,
         p.prosecdef as definer, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
),
permisos_funcion as (
  select f.firma, f.devuelve,
         concat_ws(',',
           case when has_function_privilege('public', f.oid, 'execute') then 'public' end,
           case when has_function_privilege('anon', f.oid, 'execute') then 'anon' end,
           case when has_function_privilege('authenticated', f.oid, 'execute') then 'authenticated' end,
           case when has_function_privilege('service_role', f.oid, 'execute') then 'service_role' end) as roles_tiene
  from funciones f
),

-- ── Revisiones ───────────────────────────────────────────────────────────
revisiones(estado, categoria, objeto, detalle) as (
  -- 1. Toda tabla de public con RLS activado.
  select case when rls then 'OK' else 'FALLA' end, 'rls', tabla,
         case when rls then 'RLS activado' else 'RLS APAGADO' end
  from tablas where relkind <> 'v'

  -- 2. Permisos de tablas: exactamente los de la lista.
  union all
  select case when coalesce(pt.privs, '') = coalesce(tp.privs, '') then 'OK' else 'FALLA' end,
         'tabla', pt.tabla || ' / ' || pt.rol,
         'tiene: ' || coalesce(nullif(pt.privs, ''), 'nada') || ' · permitido: ' || coalesce(tp.privs, 'nada')
  from permisos_tabla pt
  left join tablas_permitidas tp on tp.tabla = pt.tabla and tp.rol = pt.rol

  -- 3. Secuencias: ningún permiso para la API.
  union all
  select case when has_sequence_privilege(roles.r, c.oid, 'usage') or has_sequence_privilege(roles.r, c.oid, 'select')
                   or has_sequence_privilege(roles.r, c.oid, 'update') then 'FALLA' else 'OK' end,
         'secuencia', c.relname::text || ' / ' || roles.r,
         concat_ws(',',
           case when has_sequence_privilege(roles.r, c.oid, 'usage') then 'usage' end,
           case when has_sequence_privilege(roles.r, c.oid, 'select') then 'select' end,
           case when has_sequence_privilege(roles.r, c.oid, 'update') then 'update' end)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join roles
  where n.nspname = 'public' and c.relkind = 'S'

  -- 4. Funciones normales: exactamente los roles de la lista (y nunca PUBLIC).
  union all
  select case
           when fp.funcion is null then 'FALLA'
           when pf.roles_tiene = fp.roles_ok then 'OK'
           else 'FALLA' end,
         'funcion', pf.firma,
         case when fp.funcion is null then 'NO ESTÁ EN LA LISTA (agrégala o revisa sus permisos) · '
              else '' end
         || 'tiene: ' || coalesce(nullif(pf.roles_tiene, ''), 'nadie') || ' · permitido: ' || coalesce(nullif(fp.roles_ok, ''), 'nadie')
  from permisos_funcion pf
  left join funciones_permitidas fp on fp.funcion = pf.firma
  where pf.devuelve not in ('trigger', 'event_trigger')

  -- 5. Funciones de disparador: AVISO si alguien de la API las puede "ejecutar".
  union all
  select case when pf.roles_tiene = '' then 'OK' else 'AVISO' end, 'disparador', pf.firma,
         'tiene: ' || coalesce(nullif(pf.roles_tiene, ''), 'nadie')
         || case when pf.roles_tiene <> '' then ' (sin riesgo: no se pueden llamar fuera de un disparador)' else '' end
  from permisos_funcion pf
  where pf.devuelve in ('trigger', 'event_trigger')

  -- 6. Security definer siempre con search_path fijo.
  union all
  select case when f.proconfig is not null and exists (select 1 from unnest(f.proconfig) c where c like 'search_path=%')
              then 'OK' else 'FALLA' end,
         'search_path', f.firma, coalesce(array_to_string(f.proconfig, ' '), 'SIN search_path')
  from funciones f where f.definer

  -- 7. Bucket de fotos y tareas de pg_cron.
  union all
  select case when exists (select 1 from storage.buckets where id = 'productos' and public and file_size_limit = 5242880
                             and not (allowed_mime_types @> array['image/svg+xml'])) then 'OK' else 'FALLA' end,
         'bucket', 'productos', 'público, 5 MB, sin SVG'
  union all
  select case when exists (select 1 from cron.job where jobname = j and active) then 'OK' else 'FALLA' end,
         'cron', j, 'tarea activa'
  from unnest(array['liberar-pedidos-vencidos', 'limpiar-limites-peticiones', 'depurar-pedidos-antiguos']) as j
  -- 8. Toda función de la lista existe (una que falte es una migración sin
  --    aplicar o con otra firma). La de la 0014 solo se exige si está la tabla.
  union all
  select 'FALLA', 'funcion', fp.funcion, 'está en la lista pero NO existe en la base'
  from funciones_permitidas fp
  where not exists (select 1 from funciones f where f.firma = fp.funcion)
    and not (fp.funcion = 'envio_gratis_desde_centavos()' and to_regclass('public.ajustes_tienda') is null)
),
ordenadas as (
  select estado, categoria, objeto, detalle,
         case estado when 'FALLA' then 0 when 'AVISO' then 1 else 2 end as orden
  from revisiones
)
select estado, categoria, objeto, detalle from (
  select orden, estado, categoria, objeto, detalle from ordenadas
  union all
  select 9, 'RESUMEN: ' || count(*) filter (where estado = 'FALLA') || ' FALLA', '',
         count(*) filter (where estado = 'AVISO') || ' AVISO · ' || count(*) filter (where estado = 'OK') || ' OK', ''
  from ordenadas
) t
order by orden, categoria, objeto;
