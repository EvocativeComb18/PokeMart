-- admin_productos_rls_prueba.sql
-- Panel de admin, etapa A: el panel escribe productos con la SESIÓN del
-- usuario, así que la base (RLS de 0002_productos.sql) debe decidir.
-- Prueba que SOLO un admin puede crear, editar y ver borradores, y que la
-- edición con updated_at viejo no cambia nada. NO DEJA NINGÚN CAMBIO.
--
-- Cómo correrlo: SOLO en DESARROLLO, en el SQL Editor (rol postgres).
-- Requiere al menos una fila en public.admins (el admin de desarrollo).
-- Simula usuarios con request.jwt.claims (lo mismo que hace la API).
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS ADMIN PRODUCTOS" y donde las 8 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_otro uuid := gen_random_uuid();  -- usuario con sesión que NO es admin
  v_prod uuid;
  v_upd timestamptz;
  v_n integer;
  v_ok boolean;
  v_fila jsonb := jsonb_build_object(
    'slug', 'prueba-admin-rls', 'tipo', 'producto_sellado', 'nombre', 'Prueba admin RLS',
    'edicion', 'Prueba', 'estado', 'Sellado', 'idioma', 'Español',
    'precio_centavos', 100, 'cantidad', 1, 'activa', false);
begin
  select user_id into v_admin from public.admins limit 1;
  if v_admin is null then
    raise exception 'Falta un admin en public.admins';
  end if;

  -- Borrador de prueba creado como postgres (sin RLS), con updated_at de
  -- hace una hora: dentro de la transacción now() no cambia, y así cualquier
  -- edición (el trigger pone now()) cambia updated_at.
  insert into public.productos (slug, tipo, nombre, edicion, estado, idioma, precio_centavos, cantidad, activa, updated_at)
  values ('prueba-admin-rls-base', 'producto_sellado', 'Base RLS', 'Prueba', 'Sellado', 'Español', 100, 1, false,
          now() - interval '1 hour')
  returning id, updated_at into v_prod, v_upd;

  -- 1. anon: no inserta.
  begin
    perform set_config('role', 'anon', true);
    insert into public.productos (slug, tipo, nombre, edicion, estado, idioma, precio_centavos)
    values ('x-anon', 'producto_sellado', 'X', 'X', 'Sellado', 'Español', 100);
    perform set_config('role', 'none', true);
    r := r || 'FALLA 1. anon pudo insertar' || E'\n';
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    r := r || 'OK    1. anon no puede insertar productos' || E'\n';
  end;

  -- 2. anon: no ve borradores.
  perform set_config('role', 'anon', true);
  select count(*) into v_n from public.productos where id = v_prod;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 then 'OK   ' else 'FALLA' end || ' 2. anon no ve borradores' || E'\n';

  -- Usuario con sesión que NO es admin.
  perform set_config('request.jwt.claims', json_build_object('sub', v_otro, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- 3. no admin: no inserta (RLS).
  begin
    perform set_config('role', 'authenticated', true);
    insert into public.productos (slug, tipo, nombre, edicion, estado, idioma, precio_centavos)
    values ('x-no-admin', 'producto_sellado', 'X', 'X', 'Sellado', 'Español', 100);
    perform set_config('role', 'none', true);
    r := r || 'FALLA 3. un usuario sin rol admin pudo insertar' || E'\n';
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    r := r || 'OK    3. usuario sin rol admin no puede insertar' || E'\n';
  end;

  -- 4. no admin: editar no cambia ninguna fila y no ve el borrador.
  perform set_config('role', 'authenticated', true);
  update public.productos set precio_centavos = 1 where id = v_prod;
  get diagnostics v_n = row_count;
  select count(*) = 0 into v_ok from public.productos where id = v_prod;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 and v_ok
                  and (select precio_centavos from public.productos where id = v_prod) = 100
             then 'OK   ' else 'FALLA' end
         || ' 4. usuario sin rol admin: no ve el borrador ni lo edita (' || v_n || ' filas)' || E'\n';

  -- Ahora como ADMIN.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- 5. admin: ve el borrador.
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.productos where id = v_prod;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1 then 'OK   ' else 'FALLA' end || ' 5. admin ve borradores' || E'\n';

  -- 6. admin: inserta un borrador.
  begin
    perform set_config('role', 'authenticated', true);
    insert into public.productos (slug, tipo, nombre, edicion, estado, idioma, precio_centavos, cantidad, activa)
    select v_fila->>'slug', v_fila->>'tipo', v_fila->>'nombre', v_fila->>'edicion', v_fila->>'estado',
           v_fila->>'idioma', (v_fila->>'precio_centavos')::int, (v_fila->>'cantidad')::int, false;
    perform set_config('role', 'none', true);
    r := r || case when exists (select 1 from public.productos where slug = 'prueba-admin-rls' and not activa)
               then 'OK   ' else 'FALLA' end || ' 6. admin crea un producto como borrador' || E'\n';
  exception when others then
    perform set_config('role', 'none', true);
    r := r || 'FALLA 6. admin no pudo insertar: ' || sqlstate || E'\n';
  end;

  -- 7. admin: editar con updated_at VIEJO no cambia nada (como el panel).
  -- "Alguien compró" mientras el admin editaba: el trigger cambia updated_at.
  update public.productos set cantidad = cantidad where id = v_prod;
  perform set_config('role', 'authenticated', true);
  update public.productos set cantidad = 99 where id = v_prod and updated_at = v_upd;
  get diagnostics v_n = row_count;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 and (select cantidad from public.productos where id = v_prod) = 1
             then 'OK   ' else 'FALLA' end
         || ' 7. admin con updated_at viejo: no guarda (0 filas)' || E'\n';

  -- 8. admin: edita y publica con el updated_at actual.
  perform set_config('role', 'authenticated', true);
  update public.productos set cantidad = 5, activa = true
   where id = v_prod and updated_at = now();
  get diagnostics v_n = row_count;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1 and (select cantidad = 5 and activa from public.productos where id = v_prod)
             then 'OK   ' else 'FALLA' end
         || ' 8. admin edita y publica con el updated_at actual' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS ADMIN PRODUCTOS (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
