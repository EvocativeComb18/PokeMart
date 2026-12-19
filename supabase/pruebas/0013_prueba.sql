-- 0013_prueba.sql
-- Pruebas de la migración 0013 (permisos explícitos). NO DEJA NINGÚN CAMBIO:
-- todo corre en un bloque que al final lanza un error A PROPÓSITO con el
-- resumen, entre begin/rollback.
--
-- Cómo correrlo: SOLO en DESARROLLO (o en una base local), en el SQL Editor
-- (rol postgres), DESPUÉS de correr 0013_permisos_explicitos.sql.
-- Requiere: una fila en public.admins y pikachu-151 ACTIVO.
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0013" y donde las 7 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_pika uuid;
  v_antes timestamptz;
  v_pedido uuid;
  v_n integer := 0;
  v_rol text;
  v_seq text;
begin
  select user_id into v_admin from public.admins limit 1;
  select id into v_pika from public.productos where slug = 'pikachu-151' and activa;
  if v_admin is null or v_pika is null then
    raise exception 'Falta un admin o pikachu-151 activo';
  end if;

  -- 1. Secuencias: ningún rol de la API tiene usage, select ni update.
  foreach v_seq in array array['public.pedidos_numero_seq', 'public.pedido_items_id_seq', 'public.pedidos_eventos_id_seq'] loop
    foreach v_rol in array array['anon', 'authenticated', 'service_role'] loop
      if has_sequence_privilege(v_rol, v_seq, 'usage') or has_sequence_privilege(v_rol, v_seq, 'select')
         or has_sequence_privilege(v_rol, v_seq, 'update') then
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;
  r := r || case when v_n = 0 then 'OK   ' else 'FALLA' end
         || ' 1. secuencias sin permisos para anon, authenticated ni service_role (' || v_n || ' con permiso)' || E'\n';

  -- 2. es_url_checkout_mp: nadie de la API; is_admin: solo authenticated.
  r := r || case when not has_function_privilege('anon', 'public.es_url_checkout_mp(text)', 'execute')
                  and not has_function_privilege('authenticated', 'public.es_url_checkout_mp(text)', 'execute')
                  and not has_function_privilege('service_role', 'public.es_url_checkout_mp(text)', 'execute')
                  and has_function_privilege('authenticated', 'public.is_admin()', 'execute')
                  and not has_function_privilege('anon', 'public.is_admin()', 'execute')
                  and not has_function_privilege('service_role', 'public.is_admin()', 'execute')
             then 'OK   ' else 'FALLA' end || ' 2. es_url_checkout_mp sin API; is_admin solo authenticated' || E'\n';

  -- 3. Funciones de disparador: nadie de la API las ejecuta.
  r := r || case when not has_function_privilege('anon', 'public.productos_actualizar_updated_at()', 'execute')
                  and not has_function_privilege('authenticated', 'public.productos_actualizar_updated_at()', 'execute')
                  and not has_function_privilege('service_role', 'public.productos_actualizar_updated_at()', 'execute')
                  and not has_function_privilege('authenticated', 'public.pedidos_actualizar_actualizado_en()', 'execute')
             then 'OK   ' else 'FALLA' end || ' 3. funciones de disparador sin permiso de ejecutar para la API' || E'\n';

  -- 4. El disparador de productos sigue funcionando cuando el ADMIN edita
  --    con su sesión (authenticated, RLS): updated_at cambia.
  -- Para "envejecer" updated_at hay que apagar el disparador un momento
  -- (si no, él mismo vuelve a poner now()). Se deshace al final.
  alter table public.productos disable trigger productos_updated_at;
  update public.productos set updated_at = now() - interval '1 day' where id = v_pika;
  alter table public.productos enable trigger productos_updated_at;
  select updated_at into v_antes from public.productos where id = v_pika;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  update public.productos set descripcion = descripcion where id = v_pika;
  perform set_config('role', 'none', true);
  r := r || case when (select updated_at from public.productos where id = v_pika) > v_antes
             then 'OK   ' else 'FALLA' end || ' 4. el admin edita un producto y el disparador actualiza updated_at' || E'\n';

  -- 5. Crear pedido (usa pedidos_numero_seq y pedido_items_id_seq) sigue
  --    funcionando desde service_role, que ya no tiene permisos en las secuencias.
  perform set_config('role', 'service_role', true);
  v_pedido := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    jsonb_build_object('nombre', 'Prueba Trece', 'email', 'p13@example.com', 'telefono', '5500000131',
      'calle_numero', 'Calle 13 #13', 'colonia', 'Centro', 'codigo_postal', '01000', 'ciudad', 'CDMX',
      'estado_republica', 'Ciudad de México', 'referencias', '', 'acepta_terminos', true), 15000, 30);
  perform set_config('role', 'none', true);
  r := r || case when (select numero > 0 and actualizado_en is not null from public.pedidos where id = v_pedido)
                  and (select count(*) from public.pedido_items where pedido_id = v_pedido) = 1
             then 'OK   ' else 'FALLA' end || ' 5. crear_pedido como service_role: número e items con sus secuencias' || E'\n';

  -- 6. Evento del panel (usa pedidos_eventos_id_seq) desde el admin.
  perform public.confirmar_pago(v_pedido, 'ORD13A', 'approved', (select total_centavos from public.pedidos where id = v_pedido), 'MXN');
  perform set_config('role', 'authenticated', true);
  perform public.admin_marcar_enviado(v_pedido, 'DHL', 'TRECE13');
  perform set_config('role', 'none', true);
  r := r || case when (select count(*) from public.pedidos_eventos where pedido_id = v_pedido and accion = 'marcado_enviado') = 1
             then 'OK   ' else 'FALLA' end || ' 6. evento del panel con su secuencia (admin_marcar_enviado)' || E'\n';

  -- 7. Permisos por omisión: tablas y secuencias nuevas de postgres en
  --    public quedan cerradas; las funciones nuevas no reciben permisos
  --    DIRECTOS para la API (PUBLIC sigue pudiendo ejecutarlas hasta que la
  --    migración haga su revoke; eso lo vigila pruebas/verificar-permisos.sql).
  create table public.prueba_0013 (x integer);
  create sequence public.prueba_0013_seq;
  create function public.prueba_0013_f() returns integer language sql as 'select 1';
  r := r || case when not has_table_privilege('anon', 'public.prueba_0013', 'select')
                  and not has_table_privilege('authenticated', 'public.prueba_0013', 'insert')
                  and not has_table_privilege('service_role', 'public.prueba_0013', 'select')
                  and not has_table_privilege('anon', 'public.prueba_0013', 'truncate')
                  and not has_sequence_privilege('anon', 'public.prueba_0013_seq', 'usage')
                  and not has_sequence_privilege('service_role', 'public.prueba_0013_seq', 'update')
                  and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                   where p.oid = 'public.prueba_0013_f()'::regprocedure
                                     and a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))
             then 'OK   ' else 'FALLA' end || ' 7. tablas y secuencias nuevas cerradas; funciones nuevas sin permisos directos para la API' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0013 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
