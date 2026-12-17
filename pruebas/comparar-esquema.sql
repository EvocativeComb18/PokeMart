-- pruebas/comparar-esquema.sql
-- Compara el ESQUEMA de dos proyectos de Supabase (por ejemplo, un proyecto
-- temporal donde corriste 0001 a 0012 en orden, contra el de desarrollo).
-- SOLO LEE: no cambia nada. No muestra datos de pedidos ni de clientes.
--
-- Cómo usarlo:
--   1. Córrelo en el SQL Editor del proyecto A. Copia el resultado (las dos
--      columnas) a un archivo de texto, por ejemplo a.txt.
--   2. Córrelo en el proyecto B y guarda b.txt.
--   3. Compara: en la Terminal, `diff a.txt b.txt`. Si no imprime nada, los
--      esquemas son iguales en todo lo que revisa este script.
--   Atajo: la ÚLTIMA fila ("TOTAL") es un md5 de todo. Si el TOTAL es igual en
--   los dos proyectos, no hace falta el diff. Las filas "RESUMEN <categoría>"
--   dicen en qué categoría está la diferencia.
--
-- Qué revisa: tablas y columnas, restricciones, índices, RLS activado,
-- políticas, permisos de tablas y de funciones (por rol), código de las
-- funciones (md5), disparadores, extensiones, disparadores de eventos, el
-- bucket "productos" y las tareas de pg_cron.
-- Qué NO revisa: los datos (productos, pedidos, admins), los valores de las
-- secuencias ni la configuración de Auth (MFA, contraseñas filtradas).

with
roles(r) as (values ('anon'), ('authenticated'), ('service_role')),
lineas(cat, obj, detalle) as (
  -- Columnas de las tablas de public.
  select 'columna', c.table_name || '.' || c.column_name,
         c.data_type || ' null=' || c.is_nullable || ' def=' || coalesce(c.column_default, '-')
  from information_schema.columns c
  where c.table_schema = 'public'

  -- Restricciones (CHECK, llaves, únicas).
  union all
  select 'restriccion', con.conrelid::regclass::text || '.' || con.conname, pg_get_constraintdef(con.oid)
  from pg_constraint con join pg_namespace n on n.oid = con.connamespace
  where n.nspname = 'public'

  -- Índices.
  union all
  select 'indice', schemaname || '.' || indexname, indexdef
  from pg_indexes where schemaname = 'public'

  -- RLS activado por tabla.
  union all
  select 'rls', c.relname::text, 'activo=' || c.relrowsecurity || ' forzado=' || c.relforcerowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'

  -- Políticas (public y storage).
  union all
  select 'politica', schemaname || '.' || tablename || '.' || policyname,
         cmd || ' ' || permissive || ' roles=' || roles::text
         || ' using=' || coalesce(qual, '-') || ' check=' || coalesce(with_check, '-')
  from pg_policies where schemaname in ('public', 'storage')

  -- Permisos de tablas y secuencias por rol.
  union all
  select 'permiso_tabla', c.relname::text || ' ' || roles.r,
         concat_ws(',',
           case when has_table_privilege(roles.r, c.oid, 'select') then 'select' end,
           case when has_table_privilege(roles.r, c.oid, 'insert') then 'insert' end,
           case when has_table_privilege(roles.r, c.oid, 'update') then 'update' end,
           case when has_table_privilege(roles.r, c.oid, 'delete') then 'delete' end,
           case when has_table_privilege(roles.r, c.oid, 'truncate') then 'truncate' end)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join roles
  where n.nspname = 'public' and c.relkind in ('r', 'v')

  -- Permisos de secuencias por rol (dependen de los permisos por omisión
  -- del proyecto, que no están en las migraciones).
  union all
  select 'permiso_secuencia', c.relname::text || ' ' || roles.r,
         concat_ws(',',
           case when has_sequence_privilege(roles.r, c.oid, 'usage') then 'usage' end,
           case when has_sequence_privilege(roles.r, c.oid, 'select') then 'select' end,
           case when has_sequence_privilege(roles.r, c.oid, 'update') then 'update' end)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join roles
  where n.nspname = 'public' and c.relkind = 'S'

  -- Funciones de public: firma, tipo, seguridad, search_path y md5 del código.
  union all
  select 'funcion', p.oid::regprocedure::text,
         'devuelve=' || pg_get_function_result(p.oid)
         || ' definer=' || p.prosecdef || ' vol=' || p.provolatile::text
         || ' config=' || coalesce(p.proconfig::text, '-')
         || ' md5=' || md5(p.prosrc)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'

  -- Quién puede ejecutar cada función de public.
  union all
  select 'permiso_funcion', p.oid::regprocedure::text,
         concat_ws(',',
           case when has_function_privilege('public', p.oid, 'execute') then 'public' end,
           case when has_function_privilege('anon', p.oid, 'execute') then 'anon' end,
           case when has_function_privilege('authenticated', p.oid, 'execute') then 'authenticated' end,
           case when has_function_privilege('service_role', p.oid, 'execute') then 'service_role' end)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'

  -- Disparadores de tablas de public.
  union all
  select 'disparador', t.tgrelid::regclass::text || '.' || t.tgname, pg_get_triggerdef(t.oid)
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not t.tgisinternal

  -- Extensiones (nombre y esquema; la versión puede variar entre proyectos).
  union all
  select 'extension', e.extname::text, 'esquema=' || n.nspname
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace

  -- Disparadores de eventos (por ejemplo ensure_rls / rls_auto_enable).
  union all
  select 'evento', e.evtname::text, e.evtevent::text || ' funcion=' || e.evtfoid::regproc::text
  from pg_event_trigger e

  -- Bucket de fotos.
  union all
  select 'bucket', b.id,
         'publico=' || b.public || ' limite=' || coalesce(b.file_size_limit::text, '-')
         || ' tipos=' || coalesce(b.allowed_mime_types::text, '-')
  from storage.buckets b

  -- Tareas de pg_cron.
  union all
  select 'cron', j.jobname, j.schedule || ' activo=' || j.active || ' ' || j.command
  from cron.job j
),
ordenadas as (
  select cat, obj, detalle, cat || ' | ' || obj || ' | ' || coalesce(detalle, '') as linea
  from lineas
)
select resultado, huella from (
  select 1 as grupo, linea as resultado, md5(linea) as huella from ordenadas
  union all
  select 2, 'RESUMEN ' || cat || ' (' || count(*) || ')', md5(string_agg(linea, E'\n' order by linea collate "C"))
  from ordenadas group by cat
  union all
  select 3, 'TOTAL (' || count(*) || ' líneas)', md5(string_agg(linea, E'\n' order by linea collate "C"))
  from ordenadas
) as t
order by grupo, resultado collate "C";
