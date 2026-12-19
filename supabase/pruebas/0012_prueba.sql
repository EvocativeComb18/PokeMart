-- 0012_prueba.sql
-- Pruebas de la migración 0012 (permiso de rls_auto_enable y una política de
-- lectura de productos por rol). NO DEJA NINGÚN CAMBIO: todo corre en un
-- bloque que al final lanza un error A PROPÓSITO con el resumen, entre
-- begin/rollback.
--
-- Cómo correrlo: SOLO en DESARROLLO, en el SQL Editor (rol postgres),
-- DESPUÉS de correr 0012_permisos_y_politicas.sql. Después corre también
-- admin_productos_rls_prueba.sql (8): el panel debe seguir igual.
-- Requiere: una fila en public.admins y al menos un producto ACTIVO.
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0012" y donde las 8 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_otro uuid := gen_random_uuid();
  v_borrador uuid;
  v_activos integer;
  v_n integer;
  v_m integer;
begin
  select user_id into v_admin from public.admins limit 1;
  select count(*) into v_activos from public.productos where activa;
  if v_admin is null or v_activos = 0 then
    raise exception 'Falta un admin o un producto activo';
  end if;

  -- Un borrador de prueba (como postgres, sin RLS; se deshace al final).
  insert into public.productos (slug, tipo, nombre, edicion, estado, idioma, precio_centavos, cantidad, activa)
  values ('prueba-0012-borrador', 'producto_sellado', 'Borrador 0012', 'Prueba', 'Sellado', 'Español', 100, 1, false)
  returning id into v_borrador;

  -- 1. rls_auto_enable: ni public, ni anon, ni authenticated la ejecutan (si existe).
  if to_regprocedure('public.rls_auto_enable()') is null then
    r := r || 'OK    1. rls_auto_enable no existe en este proyecto (nada que quitar)' || E'\n';
  else
    r := r || case when not has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
                    and not has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute')
                    and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                     where p.oid = 'public.rls_auto_enable()'::regprocedure
                                       and a.grantee = 0 and a.privilege_type = 'EXECUTE')
               then 'OK   ' else 'FALLA' end || ' 1. rls_auto_enable: sin permiso para public, anon ni authenticated' || E'\n';
  end if;

  -- 2. El disparador de eventos sigue activando RLS en tablas nuevas (si existe).
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    r := r || 'OK    2. sin disparador ensure_rls en este proyecto (nada que revisar)' || E'\n';
  else
    create table public.prueba_0012_rls (x integer);
    r := r || case when (select relrowsecurity from pg_class where oid = 'public.prueba_0012_rls'::regclass)
               then 'OK   ' else 'FALLA' end || ' 2. tabla nueva: ensure_rls le sigue activando RLS' || E'\n';
  end if;

  -- 3. Una sola política de LECTURA por rol en productos.
  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename = 'productos' and cmd in ('SELECT', 'ALL') and 'anon' = any (roles);
  select count(*) into v_m from pg_policies
   where schemaname = 'public' and tablename = 'productos' and cmd in ('SELECT', 'ALL') and 'authenticated' = any (roles);
  r := r || case when v_n = 1 and v_m = 1
                  and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'productos'
                                   and policyname in ('productos_lectura_publica', 'productos_lectura_admin'))
             then 'OK   ' else 'FALLA' end || ' 3. una política de lectura para anon y una para authenticated (' || v_n || '/' || v_m || ')' || E'\n';

  -- 4. La de authenticated usa (select is_admin()) (una vez por consulta).
  r := r || case when (select qual from pg_policies where schemaname = 'public' and tablename = 'productos'
                        and policyname = 'productos_lectura_autenticado') ~* 'activa OR \(\s*SELECT\s+is_admin\(\)'
                  and (select qual from pg_policies where schemaname = 'public' and tablename = 'productos'
                        and policyname = 'productos_lectura_anon') = 'activa'
             then 'OK   ' else 'FALLA' end || ' 4. authenticated: activa o (select is_admin()); anon: activa' || E'\n';

  -- 5. anon NO ve productos inactivos (ni el borrador) y SÍ ve los activos.
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.productos where not activa;
  select count(*) into v_m from public.productos;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 and v_m = v_activos
             then 'OK   ' else 'FALLA' end || ' 5. anon: 0 inactivos y ve los ' || v_m || ' activos' || E'\n';

  -- 6. anon busca el borrador por id: no lo ve.
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.productos where id = v_borrador;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 then 'OK   ' else 'FALLA' end || ' 6. anon no ve el borrador ni buscándolo por id' || E'\n';

  -- 7. Usuario con sesión que NO es admin: solo activos.
  perform set_config('request.jwt.claims', json_build_object('sub', v_otro, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.productos where not activa;
  select count(*) into v_m from public.productos;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 and v_m = v_activos
             then 'OK   ' else 'FALLA' end || ' 7. usuario sin rol admin: 0 inactivos, ' || v_m || ' activos' || E'\n';

  -- 8. Admin: ve también los borradores.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.productos where id = v_borrador;
  select count(*) into v_m from public.productos;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1 and v_m = (select count(*) from public.productos)
             then 'OK   ' else 'FALLA' end || ' 8. admin: ve todos, también el borrador (' || v_m || ')' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0012 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
