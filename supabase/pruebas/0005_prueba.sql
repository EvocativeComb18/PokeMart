-- 0005_prueba.sql
-- Pruebas de la migración 0005. NO DEJA NINGÚN CAMBIO en la base.
--
-- Igual que 0003_pedidos_prueba.sql: todo corre en un solo bloque que al
-- final lanza un error A PROPÓSITO con el resumen; al fallar, Postgres
-- deshace todo. Además va entre begin/rollback.
--
-- Cómo correrlo: SOLO en el proyecto de DESARROLLO, en el SQL Editor, con el
-- rol postgres, después de correr 0005_checkout_url_y_correo.sql.
-- Requiere los ejemplos pikachu-151 (stock >= 2) y lugia-v-silver-tempest
-- (stock de 1 a 9).
--
-- Resultado esperado: un "ERROR" cuyo texto empieza con
-- "RESULTADO DE LAS PRUEBAS 0005" y donde las 17 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_pika uuid;
  v_lugia uuid;
  v_stock_pika integer;
  v_stock_lugia integer;
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_ok boolean;
  v_ok2 boolean;
  v_res text;
  v_n integer;
  v_url text;
  v_url_buena text := 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=ORD05PRUEBA';
  v_buenas text[] := array[
    'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=123-abc',
    'https://mercadopago.com.mx/x',
    'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=1',
    'https://www.mercadopago.com/x',
    'https://www.mercadopago.com.mx'];
  -- Todas DEBEN FALLAR.
  v_malas text[] := array[
    'https://mercadopago.com@evil.com/',
    'https://evilmercadopago.com/',
    'http://www.mercadopago.com.mx/x',
    'https://www.mercadopago.com.mx.evil.com/',
    'https://www.mercadopago.com.mx:8443/x',
    'https://www.mercadopago.com.mx/x y',
    'https://www.mercadopago.com.mx\@evil.com',
    'javascript:alert(1)',
    'https://evil.com/?r=https://www.mercadopago.com.mx/',
    '//www.mercadopago.com.mx/x',
    'HTTPS://WWW.MERCADOPAGO.COM.MX/',
    'https://www.mercadopago.com.mx/"><script>',
    'https://mercadopago.co/x',
    'https://www.mercadopago.com.ru/x',
    'https://mercadopago.com.xx/x',
    ''];
  v_c1 jsonb := jsonb_build_object(
    'nombre', 'Prueba Cinco', 'email', 'p5.uno@example.com', 'telefono', '5500000051',
    'calle_numero', 'Calle 1 #2', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
  v_c2 jsonb;
  v_c3 jsonb;
begin
  v_c2 := v_c1 || jsonb_build_object('email', 'p5.dos@example.com', 'telefono', '5500000052');
  v_c3 := v_c1 || jsonb_build_object('email', 'p5.tres@example.com', 'telefono', '5500000053');

  select id, cantidad into v_pika, v_stock_pika from public.productos where slug = 'pikachu-151';
  select id, cantidad into v_lugia, v_stock_lugia from public.productos where slug = 'lugia-v-silver-tempest';
  if v_pika is null or v_lugia is null or v_stock_pika < 2 or v_stock_lugia not between 1 and 9 then
    raise exception 'Faltan los ejemplos pikachu-151 (stock >= 2) o lugia-v-silver-tempest (stock 1 a 9)';
  end if;

  v_p1 := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c1, 15000, 30);
  v_p2 := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c2, 15000, 30);
  -- P3 se lleva TODO el stock de Lugia.
  v_p3 := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_lugia, 'cantidad', v_stock_lugia)), v_c3, 15000, 30);

  -- ── Enlace de pago (mp_checkout_url) ─────────────────────────────────
  -- 1. La regla acepta enlaces https de Mercado Pago.
  select count(*) into v_n from unnest(v_buenas) as u where public.es_url_checkout_mp(u);
  r := r || case when v_n = array_length(v_buenas, 1) then 'OK   ' else 'FALLA' end
         || ' 1. enlaces https de Mercado Pago aceptados (' || v_n || '/' || array_length(v_buenas, 1) || ')' || E'\n';

  -- 2. DEBE FALLAR: http, usuario (@), dominio pegado, otro dominio, puerto,
  --    espacios, comillas, mayúsculas, país que no es de Mercado Pago (.ru,
  --    .xx), vacío...
  select count(*) into v_n from unnest(v_malas) as u where not public.es_url_checkout_mp(u);
  v_ok := not coalesce(public.es_url_checkout_mp(null), false);
  r := r || case when v_n = array_length(v_malas, 1) and v_ok then 'OK   ' else 'FALLA' end
         || ' 2. enlaces falsos rechazados, incluidos mercadopago.com@evil.com, evilmercadopago.com, http://, .com.ru y .com.xx ('
         || v_n || '/' || array_length(v_malas, 1) || ' + null)' || E'\n';

  -- 3. DEBE FALLAR: registrar_orden con 5 enlaces falsos; no guarda nada.
  v_n := 0;
  foreach v_url in array array['https://mercadopago.com@evil.com/', 'https://evilmercadopago.com/',
                               'http://www.mercadopago.com.mx/x', 'https://www.mercadopago.com.ru/x',
                               'https://mercadopago.com.xx/x'] loop
    begin
      perform public.registrar_orden(v_p2, 'ORD05P2', v_url);
    exception when raise_exception then
      if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
    end;
  end loop;
  r := r || case when v_n = 5
                  and (select mp_orden_id is null and mp_checkout_url is null from public.pedidos where id = v_p2)
             then 'OK   ' else 'FALLA' end
         || ' 3. registrar_orden rechaza los 5 enlaces falsos y no guarda nada (' || v_n || '/5)' || E'\n';

  -- 4. registrar_orden válido guarda la orden y el enlace.
  v_ok := public.registrar_orden(v_p1, 'ORD05P1', v_url_buena);
  r := r || case when v_ok
                  and (select mp_orden_id from public.pedidos where id = v_p1) = 'ORD05P1'
                  and (select mp_checkout_url from public.pedidos where id = v_p1) = v_url_buena
             then 'OK   ' else 'FALLA' end
         || ' 4. registrar_orden guarda la orden y el enlace de pago' || E'\n';

  -- 5. Una sola vez: la segunda no cambia nada.
  v_ok := public.registrar_orden(v_p1, 'ORD05OTRA', 'https://www.mercadopago.com.mx/otra');
  r := r || case when not v_ok
                  and (select mp_orden_id from public.pedidos where id = v_p1) = 'ORD05P1'
                  and (select mp_checkout_url from public.pedidos where id = v_p1) = v_url_buena
             then 'OK   ' else 'FALLA' end
         || ' 5. registrar_orden no se puede repetir' || E'\n';

  -- 6. DEBE FALLAR: el CHECK de la tabla rechaza un enlace falso aunque se
  --    escriba directo (como postgres, saltándose la función).
  begin
    update public.pedidos set mp_checkout_url = 'https://mercadopago.com@evil.com/' where id = v_p1;
    r := r || 'FALLA 6. el CHECK aceptó un enlace falso escrito directo' || E'\n';
  exception when check_violation then
    r := r || 'OK    6. el CHECK de la tabla rechaza un enlace falso escrito directo' || E'\n';
  end;

  -- 7. La versión vieja de registrar_orden (2 parámetros) ya no existe.
  r := r || case when to_regprocedure('public.registrar_orden(uuid,text)') is null
                  and to_regprocedure('public.registrar_orden(uuid,text,text)') is not null
             then 'OK   ' else 'FALLA' end
         || ' 7. solo existe registrar_orden(pedido, orden, enlace)' || E'\n';

  -- ── Cancelar y aun así pagar en otra pestaña ─────────────────────────
  -- 8. Con stock: el pago reaparta las piezas y el pedido queda pagado.
  perform public.registrar_orden(v_p2, 'ORD05P2', v_url_buena);
  v_ok := public.cancelar_pedido_pendiente(v_p2);
  v_res := public.confirmar_pago(v_p2, 'ORD05P2', 'approved',
    (select total_centavos from public.pedidos where id = v_p2), 'MXN');
  r := r || case when v_ok and v_res = 'pagado_tras_vencer'
                  and (select estado from public.pedidos where id = v_p2) = 'pagado'
                  and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 2
             then 'OK   ' else 'FALLA' end
         || ' 8. cancelado y pagado después, con stock: pagado y piezas apartadas de nuevo (' || v_res || ')' || E'\n';

  -- 9. Sin stock (otra persona compró las piezas): NO se marca pagado; queda
  --    cancelado y a revisión para reembolsar.
  v_ok := public.cancelar_pedido_pendiente(v_p3);
  update public.productos set cantidad = 0 where id = v_lugia; -- "alguien más las compró"
  v_res := public.confirmar_pago(v_p3, 'ORD05P3', 'approved',
    (select total_centavos from public.pedidos where id = v_p3), 'MXN');
  r := r || case when v_ok and v_res = 'pagado_sin_stock'
                  and (select estado from public.pedidos where id = v_p3) = 'cancelado'
                  and (select requiere_revision from public.pedidos where id = v_p3)
                  and (select cantidad from public.productos where id = v_lugia) = 0
             then 'OK   ' else 'FALLA' end
         || ' 9. cancelado y pagado después, sin stock: a revisión, sin marcar pagado (' || v_res || ')' || E'\n';

  -- 10. registrar_orden en un pedido cancelado: no hace nada.
  v_ok := public.registrar_orden(v_p3, 'ORD05P3', v_url_buena);
  r := r || case when not v_ok and (select mp_orden_id is null from public.pedidos where id = v_p3)
             then 'OK   ' else 'FALLA' end
         || ' 10. registrar_orden no toca un pedido cancelado' || E'\n';

  -- ── Correo de pago: reclamo atómico ──────────────────────────────────
  -- 11. Pedido sin pagar: no se puede reclamar el correo.
  v_ok := public.reclamar_correo_pago(v_p1);
  r := r || case when not v_ok then 'OK   ' else 'FALLA' end
         || ' 11. correo de un pedido sin pagar: no se reclama' || E'\n';

  -- 12. Pagado: se reclama UNA sola vez.
  perform public.confirmar_pago(v_p1, 'ORD05P1', 'approved',
    (select total_centavos from public.pedidos where id = v_p1), 'MXN');
  v_ok := public.reclamar_correo_pago(v_p1);
  v_ok2 := public.reclamar_correo_pago(v_p1);
  r := r || case when v_ok and not v_ok2 then 'OK   ' else 'FALLA' end
         || ' 12. pedido pagado: el correo se reclama una sola vez' || E'\n';

  -- 13. Envío fallido: liberar permite volver a reclamar.
  v_ok := public.liberar_correo_pago(v_p1);
  v_ok2 := public.reclamar_correo_pago(v_p1);
  r := r || case when v_ok and v_ok2 then 'OK   ' else 'FALLA' end
         || ' 13. si el envío falla, se libera y se puede reintentar' || E'\n';

  -- 14. Envío correcto: queda marcado y ya no se puede reclamar ni marcar otra vez.
  v_ok := public.marcar_correo_pago_enviado(v_p1);
  v_ok2 := public.reclamar_correo_pago(v_p1);
  r := r || case when v_ok and not v_ok2
                  and not public.marcar_correo_pago_enviado(v_p1)
                  and (select correo_pago_enviado_en is not null and correo_pago_reclamado_en is null
                       from public.pedidos where id = v_p1)
             then 'OK   ' else 'FALLA' end
         || ' 14. correo enviado: marcado y nunca se vuelve a enviar' || E'\n';

  -- 15. Reclamo colgado: a los 5 minutos sigue tomado; a los 11 se puede
  --     volver a reclamar (el servidor se cayó a la mitad del envío).
  v_ok := public.reclamar_correo_pago(v_p2);
  update public.pedidos set correo_pago_reclamado_en = now() - interval '5 minutes' where id = v_p2;
  v_ok2 := public.reclamar_correo_pago(v_p2);
  update public.pedidos set correo_pago_reclamado_en = now() - interval '11 minutes' where id = v_p2;
  r := r || case when v_ok and not v_ok2 and public.reclamar_correo_pago(v_p2)
             then 'OK   ' else 'FALLA' end
         || ' 15. un reclamo colgado más de 10 minutos se puede retomar' || E'\n';

  -- 16. DEBE FALLAR: marcar el correo como enviado en un pedido que no se pagó.
  begin
    update public.pedidos set correo_pago_enviado_en = now() where id = v_p3;
    r := r || 'FALLA 16. se pudo marcar enviado el correo de un pedido sin pagar' || E'\n';
  exception when check_violation then
    r := r || 'OK    16. el CHECK impide marcar enviado el correo de un pedido sin pagar' || E'\n';
  end;

  -- ── Permisos ─────────────────────────────────────────────────────────
  -- 17. anon y authenticated NO pueden usar las funciones nuevas;
  --     service_role sí, pero no puede escribir directo en las columnas.
  v_n := 0;
  begin
    perform set_config('role', 'anon', true);
    if current_user::text <> 'anon' then raise exception 'No se pudo cambiar al rol anon'; end if;
    perform public.registrar_orden(v_p1, 'ORD05X', v_url_buena);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'anon', true);
    if current_user::text <> 'anon' then raise exception 'No se pudo cambiar al rol anon'; end if;
    perform public.reclamar_correo_pago(v_p1);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    if current_user::text <> 'authenticated' then raise exception 'No se pudo cambiar al rol authenticated'; end if;
    perform public.liberar_correo_pago(v_p1);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    if current_user::text <> 'authenticated' then raise exception 'No se pudo cambiar al rol authenticated'; end if;
    perform public.marcar_correo_pago_enviado(v_p1);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then raise exception 'No se pudo cambiar al rol service_role'; end if;
    update public.pedidos set correo_pago_enviado_en = null where id = v_p1;
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then raise exception 'No se pudo cambiar al rol service_role'; end if;
    -- Ya enviado: devuelve false, pero la llamada está permitida.
    if not public.reclamar_correo_pago(v_p1) then v_n := v_n + 1; end if;
    perform set_config('role', 'none', true);
  exception when others then
    perform set_config('role', 'none', true);
  end;
  r := r || case when v_n = 6 then 'OK   ' else 'FALLA' end
         || ' 17. permisos: anon/authenticated sin acceso; service_role solo por funciones (' || v_n || '/6)' || E'\n';

  -- Fin: error a propósito con el resumen. Esto DESHACE todo lo anterior.
  raise exception E'RESULTADO DE LAS PRUEBAS 0005 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
