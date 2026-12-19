-- 0015_prueba.sql
-- Pruebas de la migración 0015 (is_admin exige aal2). NO DEJA NINGÚN CAMBIO:
-- todo corre en un bloque que al final lanza un error A PROPÓSITO con el
-- resumen, entre begin/rollback.
--
-- Cómo correrlo: SOLO en una base local (o en DESARROLLO cuando se apruebe la
-- 0015), en el SQL Editor (rol postgres), DESPUÉS de correr 0015_is_admin_aal2.sql.
-- Requiere: una fila en public.admins.
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0015" y donde las 9 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_otro uuid := gen_random_uuid();  -- usuario con sesión que NO es admin
  v_prod uuid;
  v_si boolean;
  v_n integer;
  v_def boolean;
  v_conf text[];
begin
  select user_id into v_admin from public.admins limit 1;
  if v_admin is null then
    raise exception 'Falta un admin en public.admins';
  end if;

  -- Borrador de prueba (como postgres, sin RLS).
  insert into public.productos (slug, tipo, nombre, edicion, estado, idioma, precio_centavos, cantidad, activa)
  values ('prueba-0015-borrador', 'producto_sellado', 'Prueba 0015', 'Prueba', 'Sellado', 'Español', 100, 1, false)
  returning id into v_prod;

  -- 1. admin con aal2: true.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  v_si := public.is_admin();
  perform set_config('role', 'none', true);
  r := r || case when v_si then 'OK   ' else 'FALLA' end || ' 1. admin con aal2: is_admin = true' || E'\n';

  -- 2. admin con aal1 (solo contraseña): false.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  v_si := public.is_admin();
  perform set_config('role', 'none', true);
  r := r || case when not v_si then 'OK   ' else 'FALLA' end || ' 2. admin con aal1: is_admin = false' || E'\n';

  -- 3. admin sin claim aal: false.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_si := public.is_admin();
  perform set_config('role', 'none', true);
  r := r || case when not v_si then 'OK   ' else 'FALLA' end || ' 3. admin sin aal en el token: is_admin = false' || E'\n';

  -- 4. usuario que no es admin, aun con aal2: false.
  perform set_config('request.jwt.claims', json_build_object('sub', v_otro, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  v_si := public.is_admin();
  perform set_config('role', 'none', true);
  r := r || case when not v_si then 'OK   ' else 'FALLA' end || ' 4. no admin con aal2: is_admin = false' || E'\n';

  -- 5. admin con aal1 no ve borradores (política de productos).
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.productos where id = v_prod;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 then 'OK   ' else 'FALLA' end || ' 5. admin con aal1 no ve borradores' || E'\n';

  -- 6. admin con aal2 sí ve el borrador.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.productos where id = v_prod;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1 then 'OK   ' else 'FALLA' end || ' 6. admin con aal2 ve borradores' || E'\n';

  -- 7. admin con aal1: las funciones del panel responden no_autorizado.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_contadores();
    perform set_config('role', 'none', true);
    r := r || 'FALLA 7. admin con aal1 pudo leer admin_contadores' || E'\n';
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    r := r || 'OK    7. admin con aal1: admin_contadores no autorizado' || E'\n';
  end;

  -- 8. Misma forma de la función: security definer y search_path vacío.
  select p.prosecdef, p.proconfig into v_def, v_conf
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'is_admin';
  r := r || case when v_def and v_conf = array['search_path=""'] then 'OK   ' else 'FALLA' end
         || ' 8. is_admin sigue siendo security definer con search_path vacío' || E'\n';

  -- 9. Permisos: anon no la ejecuta; authenticated sí.
  r := r || case when not has_function_privilege('anon', 'public.is_admin()', 'execute')
                  and has_function_privilege('authenticated', 'public.is_admin()', 'execute')
             then 'OK   ' else 'FALLA' end
         || ' 9. permisos: anon no, authenticated sí' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0015 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
