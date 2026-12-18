-- 0014_prueba.sql
-- Pruebas de la migración 0014 (envío gratis). NO DEJA NINGÚN CAMBIO: todo
-- corre en un bloque que al final lanza un error A PROPÓSITO con el resumen,
-- entre begin/rollback.
--
-- Cómo correrlo: en la base LOCAL (o, cuando se apruebe, en DESARROLLO), en
-- el SQL Editor (rol postgres), DESPUÉS de correr 0014_envio_gratis.sql.
-- Requiere: pikachu-151 ACTIVO (el script le suma piezas y cambia su precio;
-- todo se deshace al final).
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0014" y donde las 10 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_pika uuid;
  v_precio integer;
  v_p uuid;
  v_n integer;
  v_ok boolean;
  v_src text;
  v_c jsonb := jsonb_build_object(
    'nombre', 'Prueba Catorce', 'email', 'p14.a@example.com', 'telefono', '5500000141',
    'calle_numero', 'Calle 14 #14', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
begin
  select id into v_pika from public.productos where slug = 'pikachu-151' and activa;
  if v_pika is null then
    raise exception 'Falta pikachu-151 activo';
  end if;
  -- Precio fijo de prueba: $45.00 (2 piezas = $90.00 = 9000 centavos) y stock de sobra.
  update public.productos set precio_centavos = 4500, cantidad = cantidad + 20 where id = v_pika;
  update public.ajustes_tienda set envio_gratis_desde_centavos = null where id;

  -- 1. Tabla de una fila, NULL por omisión, RLS activado y sin permisos de la API.
  r := r || case when (select count(*) from public.ajustes_tienda) = 1
                  and (select relrowsecurity from pg_class where oid = 'public.ajustes_tienda'::regclass)
                  and not exists (select 1
                                  from unnest(array['anon', 'authenticated', 'service_role']) as rol,
                                       unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) as priv
                                  where has_table_privilege(rol, 'public.ajustes_tienda', priv))
             then 'OK   ' else 'FALLA' end || ' 1. ajustes_tienda: una fila, RLS, ningún permiso para anon/authenticated/service_role' || E'\n';

  -- 2. Solo una fila (el id es siempre true) y montos fuera de rango rechazados.
  v_n := 0;
  begin
    insert into public.ajustes_tienda (id) values (false);
  exception when check_violation then v_n := v_n + 1;
  end;
  begin
    update public.ajustes_tienda set envio_gratis_desde_centavos = 0 where id;
  exception when check_violation then v_n := v_n + 1;
  end;
  begin
    update public.ajustes_tienda set envio_gratis_desde_centavos = -100 where id;
  exception when check_violation then v_n := v_n + 1;
  end;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end || ' 2. una sola fila; monto 0 o negativo rechazado (' || v_n || '/3)' || E'\n';

  -- 3. Función de lectura: la ejecutan anon, authenticated y service_role (no PUBLIC); devuelve null.
  r := r || case when has_function_privilege('anon', 'public.envio_gratis_desde_centavos()', 'execute')
                  and has_function_privilege('authenticated', 'public.envio_gratis_desde_centavos()', 'execute')
                  and has_function_privilege('service_role', 'public.envio_gratis_desde_centavos()', 'execute')
                  and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                                   where p.oid = 'public.envio_gratis_desde_centavos()'::regprocedure and a.grantee = 0)
                  and public.envio_gratis_desde_centavos() is null
             then 'OK   ' else 'FALLA' end || ' 3. envio_gratis_desde_centavos(): anon/authenticated/service_role, sin PUBLIC; null' || E'\n';

  -- 4. Sin monto (null): se cobra la tarifa normal.
  v_p := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 2)), v_c, 15000, 30);
  r := r || case when (select subtotal_centavos = 9000 and envio_centavos = 15000 and total_centavos = 24000
                       from public.pedidos where id = v_p)
             then 'OK   ' else 'FALLA' end || ' 4. sin monto de envío gratis: envío = tarifa (150.00)' || E'\n';

  -- 5. Subtotal EXACTAMENTE en el monto: envío gratis.
  update public.ajustes_tienda set envio_gratis_desde_centavos = 9000 where id;
  v_p := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 2)),
    v_c || jsonb_build_object('email', 'p14.b@example.com', 'telefono', '5500000142'), 15000, 30);
  r := r || case when (select subtotal_centavos = 9000 and envio_centavos = 0 and total_centavos = 9000
                       from public.pedidos where id = v_p)
                  and public.envio_gratis_desde_centavos() = 9000
             then 'OK   ' else 'FALLA' end || ' 5. subtotal igual al monto: envío gratis y total = subtotal' || E'\n';

  -- 6. Un centavo abajo: se cobra la tarifa.
  update public.ajustes_tienda set envio_gratis_desde_centavos = 9001 where id;
  v_p := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 2)),
    v_c || jsonb_build_object('email', 'p14.c@example.com', 'telefono', '5500000143'), 15000, 30);
  r := r || case when (select envio_centavos = 15000 and total_centavos = 24000 from public.pedidos where id = v_p)
             then 'OK   ' else 'FALLA' end || ' 6. un centavo abajo del monto: envío = tarifa' || E'\n';

  -- 7. Decide con el precio REAL de la base: si el precio sube entre la
  --    cotización y el pedido, el subtotal real alcanza el monto (gratis);
  --    si baja, ya no alcanza (tarifa), aunque la cotización dijera otra cosa.
  update public.ajustes_tienda set envio_gratis_desde_centavos = 9500 where id;
  update public.productos set precio_centavos = 5000 where id = v_pika;  -- 2 x 50 = 100.00
  v_p := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 2)),
    v_c || jsonb_build_object('email', 'p14.d@example.com', 'telefono', '5500000144'), 15000, 30);
  v_ok := (select subtotal_centavos = 10000 and envio_centavos = 0 from public.pedidos where id = v_p);
  update public.productos set precio_centavos = 4000 where id = v_pika;  -- 2 x 40 = 80.00
  v_p := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 2)),
    v_c || jsonb_build_object('email', 'p14.e@example.com', 'telefono', '5500000145'), 15000, 30);
  r := r || case when v_ok and (select subtotal_centavos = 8000 and envio_centavos = 15000 from public.pedidos where id = v_p)
             then 'OK   ' else 'FALLA' end || ' 7. decide con el precio real de la base (sube: gratis; baja: tarifa)' || E'\n';

  -- 8. Los montos cuadran: items = subtotal y total = subtotal + envío en todos.
  r := r || case when not exists (
                   select 1 from public.pedidos p
                    where p.email like 'p14.%@example.com'
                      and (p.total_centavos <> p.subtotal_centavos + p.envio_centavos
                           or p.subtotal_centavos <> (select sum(i.subtotal_centavos) from public.pedido_items i where i.pedido_id = p.id)))
                  and (select count(*) from public.pedidos where email like 'p14.%@example.com') = 5
             then 'OK   ' else 'FALLA' end || ' 8. items = subtotal y total = subtotal + envío en los 5 pedidos' || E'\n';

  -- 9. crear_pedido: misma firma, security definer, search_path vacío, solo
  --    service_role, y sigue bloqueando productos en orden por id.
  select p.prosrc into v_src from pg_proc p where p.oid = 'public.crear_pedido(jsonb,jsonb,integer,integer)'::regprocedure;
  r := r || case when v_src like '%order by 1%' and v_src like '%for%v_linea in%'
                  and v_src like '%ajustes_tienda%'
                  and (select prosecdef and proconfig @> array['search_path=""'] from pg_proc
                        where oid = 'public.crear_pedido(jsonb,jsonb,integer,integer)'::regprocedure)
                  and has_function_privilege('service_role', 'public.crear_pedido(jsonb,jsonb,integer,integer)', 'execute')
                  and not has_function_privilege('anon', 'public.crear_pedido(jsonb,jsonb,integer,integer)', 'execute')
                  and not has_function_privilege('authenticated', 'public.crear_pedido(jsonb,jsonb,integer,integer)', 'execute')
                  and (select count(*) from pg_proc where proname = 'crear_pedido') = 1
             then 'OK   ' else 'FALLA' end || ' 9. crear_pedido: misma firma y permisos; productos en orden por id' || E'\n';

  -- 10. Sin stock sigue fallando completo, también con envío gratis: con
  --     piezas, el pedido sí se crea (gratis); sin piezas, sin_stock y el
  --     pedido NO queda creado ni el stock cambia.
  update public.ajustes_tienda set envio_gratis_desde_centavos = 1 where id;
  v_p := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p14.f@example.com', 'telefono', '5500000146'), 15000, 30);
  v_ok := (select envio_centavos = 0 from public.pedidos where id = v_p);
  update public.productos set cantidad = 0 where id = v_pika;
  v_n := 0;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
      v_c || jsonb_build_object('email', 'p14.g@example.com', 'telefono', '5500000147'), 15000, 30);
  exception when raise_exception then
    if sqlerrm = 'sin_stock' then v_n := 1; end if;
  end;
  r := r || case when v_ok and v_n = 1
                  and not exists (select 1 from public.pedidos where email = 'p14.g@example.com')
                  and (select cantidad from public.productos where id = v_pika) = 0
             then 'OK   ' else 'FALLA' end || ' 10. con piezas se crea (gratis); sin piezas: sin_stock y no se crea nada' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0014 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
