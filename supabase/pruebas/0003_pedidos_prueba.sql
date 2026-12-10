-- 0003_pedidos_prueba.sql
-- Pruebas de la migración 0003. NO DEJA NINGÚN CAMBIO en la base.
--
-- Cómo funciona: todo corre dentro de un solo bloque. Al final, el bloque
-- lanza un error A PROPÓSITO cuyo mensaje es el resumen de resultados; al
-- fallar, Postgres deshace todo (pedidos, stock, etc.). Además va entre
-- begin/rollback por si acaso.
--
-- Cómo correrlo: SOLO en el proyecto de DESARROLLO, en el SQL Editor, con el
-- rol postgres (el de siempre), después de correr 0003_pedidos.sql.
-- Requiere los ejemplos pikachu-151 (stock >= 4) y lugia-v-silver-tempest.
--
-- Resultado esperado: un "ERROR" cuyo texto empieza con
-- "RESULTADO DE LAS PRUEBAS" y donde todas las líneas dicen OK.
-- Las pruebas 14 (marcadas [0004]) requieren 0004_confirmar_pago_reversos.sql:
-- antes de correr esa migración salen FALLA, y es lo esperado.

begin;

do $$
declare
  r text := '';
  v_pika uuid;
  v_lugia uuid;
  v_precio_pika integer;
  v_stock_pika integer;
  v_stock_lugia integer;
  v_p1 uuid;
  v_p3 uuid;
  v_p4a uuid;
  v_p4b uuid;
  v_total integer;
  v_res text;
  v_n integer;
  v_pagado_en timestamptz;
  v_ctid text;
  v_c1 jsonb := jsonb_build_object(
    'nombre', 'Prueba Uno', 'email', 'Prueba.Uno@Example.com', 'telefono', '5500000001',
    'calle_numero', 'Calle 1 #2', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
  v_c2 jsonb;
  v_c3 jsonb;
  v_c4 jsonb;
  v_c5 jsonb;
begin
  v_c2 := v_c1 || jsonb_build_object('email', 'prueba.dos@example.com', 'telefono', '5500000002');
  v_c3 := v_c1 || jsonb_build_object('email', 'prueba.tres@example.com', 'telefono', '5500000003');
  v_c4 := v_c1 || jsonb_build_object('email', 'prueba.cuatro@example.com', 'telefono', '5500000004');
  -- Mismo teléfono que c4, otro correo (para el límite por teléfono).
  v_c5 := v_c1 || jsonb_build_object('email', 'prueba.cinco@example.com', 'telefono', '5500000004');

  select id, cantidad, precio_centavos into v_pika, v_stock_pika, v_precio_pika
  from public.productos where slug = 'pikachu-151';
  select id, cantidad into v_lugia, v_stock_lugia
  from public.productos where slug = 'lugia-v-silver-tempest';
  if v_pika is null or v_lugia is null or v_stock_pika < 4 or v_stock_lugia > 9 then
    raise exception 'Faltan los ejemplos pikachu-151 (stock >= 4) o lugia-v-silver-tempest';
  end if;

  -- 1. Crear pedido: descuenta stock, total = precio de la base x 2 + envío,
  --    correo guardado en minúsculas.
  v_p1 := public.crear_pedido(
    jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 2)), v_c1, 15000, 30);
  select total_centavos into v_total from public.pedidos where id = v_p1;
  r := r || case when v_total = v_precio_pika * 2 + 15000
                  and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 2
                  and (select email from public.pedidos where id = v_p1) = 'prueba.uno@example.com'
                  and (select count(*) from public.pedido_items where pedido_id = v_p1) = 1
             then 'OK   ' else 'FALLA' end
         || ' 1. crear_pedido descuenta stock y calcula el total con el precio de la base' || E'\n';

  -- 2. Sin stock suficiente: falla completo (Pikachu tampoco se descuenta).
  begin
    perform public.crear_pedido(jsonb_build_array(
      jsonb_build_object('id', v_pika, 'cantidad', 1),
      jsonb_build_object('id', v_lugia, 'cantidad', v_stock_lugia + 1)), v_c2, 15000, 30);
    r := r || 'FALLA 2. pedir más que el stock debió fallar' || E'\n';
  exception when raise_exception then
    r := r || case when sqlerrm = 'sin_stock'
                    and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 2
                    and (select cantidad from public.productos where id = v_lugia) = v_stock_lugia
                    and not exists (select 1 from public.pedidos where email = 'prueba.dos@example.com')
               then 'OK   ' else 'FALLA' end
           || ' 2. sin stock: error sin_stock y no cambia nada (todo o nada)' || E'\n';
  end;

  -- 3. Entrada manipulada.
  -- 3a. Precio inventado en el item: se ignora.
  v_p3 := public.crear_pedido(jsonb_build_array(
    jsonb_build_object('id', v_pika, 'cantidad', 1, 'precio_centavos', 1, 'precio', 1)), v_c3, 15000, 30);
  r := r || case when (select total_centavos from public.pedidos where id = v_p3) = v_precio_pika + 15000
             then 'OK   ' else 'FALLA' end
         || ' 3a. un precio inventado en la entrada se ignora' || E'\n';
  -- 3b. Cantidad 11, cantidad 1.5, id que no es uuid, producto repetido, sin aceptar términos.
  v_n := 0;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 11)), v_c2, 15000, 30);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1.5)), v_c2, 15000, 30);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', 'pikachu-151', 'cantidad', 1)), v_c2, 15000, 30);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform public.crear_pedido(jsonb_build_array(
      jsonb_build_object('id', v_pika, 'cantidad', 1),
      jsonb_build_object('id', upper(v_pika::text), 'cantidad', 1)), v_c2, 15000, 30);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
      v_c2 || jsonb_build_object('acepta_terminos', false), 15000, 30);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
      v_c2 || jsonb_build_object('codigo_postal', '123'), 15000, 30);
  exception when check_violation then v_n := v_n + 1;
  end;
  r := r || case when v_n = 6 then 'OK   ' else 'FALLA' end
         || ' 3b. cantidad 11, cantidad 1.5, id falso, repetido, sin términos y CP inválido se rechazan ('
         || v_n || '/6)' || E'\n';

  -- 3c. Cancelar un pedido pendiente devuelve el stock.
  -- La cancelación va en su propia instrucción: si se llama dentro de la
  -- misma comparación, las otras consultas de esa comparación todavía ven
  -- los datos de antes de cancelar.
  v_res := case when public.cancelar_pedido_pendiente(v_p3) then 'cancelado' else 'no' end;
  r := r || case when v_res = 'cancelado'
                  and (select estado from public.pedidos where id = v_p3) = 'cancelado'
                  and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 2
             then 'OK   ' else 'FALLA' end
         || ' 3c. cancelar_pedido_pendiente devuelve el stock' || E'\n';

  -- 4. Pago aprobado con monto distinto: NO marca pagado.
  v_res := public.confirmar_pago(v_p1, '900000001', 'approved', v_total - 1, 'MXN');
  r := r || case when v_res = 'monto_distinto'
                  and (select estado from public.pedidos where id = v_p1) = 'pendiente_pago'
                  and (select requiere_revision from public.pedidos where id = v_p1)
             then 'OK   ' else 'FALLA' end
         || ' 4. monto distinto: no marca pagado (' || v_res || ')' || E'\n';

  -- 5. Pago aprobado en otra moneda: NO marca pagado.
  v_res := public.confirmar_pago(v_p1, '900000002', 'approved', v_total, 'USD');
  r := r || case when v_res = 'monto_distinto'
                  and (select estado from public.pedidos where id = v_p1) = 'pendiente_pago'
             then 'OK   ' else 'FALLA' end
         || ' 5. otra moneda: no marca pagado (' || v_res || ')' || E'\n';

  -- 6. Pago rechazado: NO marca pagado.
  v_res := public.confirmar_pago(v_p1, '900000003', 'rejected', v_total, 'MXN');
  r := r || case when v_res = 'no_aprobado'
                  and (select estado from public.pedidos where id = v_p1) = 'pendiente_pago'
             then 'OK   ' else 'FALLA' end
         || ' 6. pago rechazado: no marca pagado (' || v_res || ')' || E'\n';

  -- 7. Pago correcto: pagado.
  v_res := public.confirmar_pago(v_p1, '900000004', 'approved', v_total, 'MXN');
  select pagado_en into v_pagado_en from public.pedidos where id = v_p1;
  r := r || case when v_res = 'pagado'
                  and (select estado from public.pedidos where id = v_p1) = 'pagado'
                  and v_pagado_en is not null
             then 'OK   ' else 'FALLA' end
         || ' 7. pago aprobado, MXN y monto exacto: pagado (' || v_res || ')' || E'\n';

  -- 8. El mismo aviso otra vez: no cambia nada.
  v_res := public.confirmar_pago(v_p1, '900000004', 'approved', v_total, 'MXN');
  r := r || case when v_res = 'ya_pagado'
                  and (select pagado_en from public.pedidos where id = v_p1) = v_pagado_en
             then 'OK   ' else 'FALLA' end
         || ' 8. aviso repetido: idempotente (' || v_res || ')' || E'\n';

  -- 9. Otro pago aprobado para un pedido ya pagado: revisión, sin cambiar estado.
  v_res := public.confirmar_pago(v_p1, '900000005', 'approved', v_total, 'MXN');
  r := r || case when v_res = 'pago_duplicado'
                  and (select mp_pago_id from public.pedidos where id = v_p1) = '900000004'
             then 'OK   ' else 'FALLA' end
         || ' 9. segundo pago del mismo pedido: a revisión (' || v_res || ')' || E'\n';

  -- 10. Límite de 2 pedidos sin pagar por correo y por teléfono.
  v_p4a := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c4, 15000, 30);
  v_p4b := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c4, 15000, 30);
  v_n := 0;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_lugia, 'cantidad', 1)), v_c4, 15000, 30);
  exception when raise_exception then if sqlerrm = 'limite_pendientes' then v_n := v_n + 1; end if;
  end;
  begin
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_lugia, 'cantidad', 1)), v_c5, 15000, 30);
  exception when raise_exception then if sqlerrm = 'limite_pendientes' then v_n := v_n + 1; end if;
  end;
  r := r || case when v_n = 2 then 'OK   ' else 'FALLA' end
         || ' 10. tercer pedido sin pagar con el mismo correo o teléfono: limite_pendientes' || E'\n';

  -- 11. Pedidos vencidos: se liberan y vuelve el stock.
  update public.pedidos
     set creado_en = now() - interval '2 hours', vence_en = now() - interval '1 hour'
   where id = v_p4a;
  v_n := public.liberar_pedidos_vencidos();
  r := r || case when v_n >= 1
                  and (select estado from public.pedidos where id = v_p4a) = 'cancelado'
                  and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 3
             then 'OK   ' else 'FALLA' end
         || ' 11. liberar_pedidos_vencidos cancela y devuelve stock (' || v_n || ' liberado/s)' || E'\n';

  -- 12. Pago aprobado de un pedido que ya venció: se vuelve a apartar el stock.
  v_res := public.confirmar_pago(v_p4a, '900000006', 'approved',
    (select total_centavos from public.pedidos where id = v_p4a), 'MXN');
  r := r || case when v_res = 'pagado_tras_vencer'
                  and (select estado from public.pedidos where id = v_p4a) = 'pagado'
                  and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 4
             then 'OK   ' else 'FALLA' end
         || ' 12. pago después de vencer: reaparta stock y marca pagado (' || v_res || ')' || E'\n';

  -- 14. Pagos revertidos (REQUIEREN 0004_confirmar_pago_reversos.sql; antes
  --     de correr la 0004 estas líneas salen FALLA, y es lo esperado).
  -- 14a. El mismo pago que confirmó el pedido llega como reembolsado.
  v_res := public.confirmar_pago(v_p1, '900000004', 'refunded', v_total, 'MXN');
  r := r || case when v_res = 'pago_revertido'
                  and (select estado from public.pedidos where id = v_p1) = 'pagado'
                  and (select mp_estado from public.pedidos where id = v_p1) = 'refunded'
                  and (select requiere_revision from public.pedidos where id = v_p1)
                  and (select motivo_revision from public.pedidos where id = v_p1)
                      = 'pago_revertido: refunded pago 900000004'
             then 'OK   ' else 'FALLA' end
         || ' 14a. [0004] pago reembolsado: a revisión sin cambiar el estado (' || v_res || ')' || E'\n';
  -- 14b. El mismo aviso otra vez: no vuelve a escribir la fila (ctid no cambia).
  select ctid::text into v_ctid from public.pedidos where id = v_p1;
  v_res := public.confirmar_pago(v_p1, '900000004', 'refunded', v_total, 'MXN');
  r := r || case when v_res = 'pago_revertido'
                  and (select ctid::text from public.pedidos where id = v_p1) = v_ctid
             then 'OK   ' else 'FALLA' end
         || ' 14b. [0004] reembolso repetido: idempotente (' || v_res || ')' || E'\n';
  -- 14c. Después llega un contracargo del mismo pago: se actualiza el motivo.
  v_res := public.confirmar_pago(v_p1, '900000004', 'charged_back', v_total, 'MXN');
  r := r || case when v_res = 'pago_revertido'
                  and (select estado from public.pedidos where id = v_p1) = 'pagado'
                  and (select mp_estado from public.pedidos where id = v_p1) = 'charged_back'
                  and (select motivo_revision from public.pedidos where id = v_p1)
                      = 'pago_revertido: charged_back pago 900000004'
             then 'OK   ' else 'FALLA' end
         || ' 14c. [0004] contracargo: a revisión con el estado nuevo (' || v_res || ')' || E'\n';
  -- 14d. Un reembolso de un pago que NO confirmó el pedido no lo marca.
  v_res := public.confirmar_pago(v_p4b, '900000007', 'refunded',
    (select total_centavos from public.pedidos where id = v_p4b), 'MXN');
  r := r || case when v_res = 'no_aprobado'
                  and (select estado from public.pedidos where id = v_p4b) = 'pendiente_pago'
                  and not (select requiere_revision from public.pedidos where id = v_p4b)
             then 'OK   ' else 'FALLA' end
         || ' 14d. [0004] reembolso de otro pago: no marca revisión (' || v_res || ')' || E'\n';

  -- 13. Permisos.
  -- 13a. anon no puede crear pedidos.
  begin
    perform set_config('role', 'anon', true);
    if current_user::text <> 'anon' then
      raise exception 'No se pudo cambiar al rol anon para probar permisos';
    end if;
    perform public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c2, 15000, 30);
    perform set_config('role', 'none', true);
    r := r || 'FALLA 13a. anon pudo ejecutar crear_pedido' || E'\n';
  exception when insufficient_privilege then
    r := r || 'OK    13a. anon no puede ejecutar crear_pedido' || E'\n';
  end;
  -- 13b. anon no puede leer pedidos.
  begin
    perform set_config('role', 'anon', true);
    if current_user::text <> 'anon' then
      raise exception 'No se pudo cambiar al rol anon para probar permisos';
    end if;
    perform count(*) from public.pedidos;
    perform set_config('role', 'none', true);
    r := r || 'FALLA 13b. anon pudo leer pedidos' || E'\n';
  exception when insufficient_privilege then
    r := r || 'OK    13b. anon no puede leer pedidos' || E'\n';
  end;
  -- 13c. Usuario con sesión que NO es admin: ve 0 pedidos (RLS).
  begin
    perform set_config('role', 'authenticated', true);
    if current_user::text <> 'authenticated' then
      raise exception 'No se pudo cambiar al rol authenticated para probar permisos';
    end if;
    select count(*) into v_n from public.pedidos;
    perform set_config('role', 'none', true);
    r := r || case when v_n = 0 then 'OK   ' else 'FALLA' end
           || ' 13c. usuario sin ser admin ve ' || v_n || ' pedidos' || E'\n';
  exception when others then
    r := r || 'FALLA 13c. error inesperado: ' || sqlerrm || E'\n';
  end;
  -- 13d. service_role no puede insertar directo en pedidos.
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then
      raise exception 'No se pudo cambiar al rol service_role para probar permisos';
    end if;
    insert into public.pedidos (subtotal_centavos, envio_centavos, total_centavos, nombre, email,
      telefono, calle_numero, colonia, codigo_postal, ciudad, estado_republica,
      terminos_aceptados_en, vence_en)
    values (0, 0, 0, 'X X', 'x@x.mx', '5500000009', 'Calle 1', 'Centro', '01000', 'CDMX',
      'Ciudad de México', now(), now() + interval '1 hour');
    perform set_config('role', 'none', true);
    r := r || 'FALLA 13d. service_role pudo insertar directo' || E'\n';
  exception when insufficient_privilege then
    r := r || 'OK    13d. service_role no puede insertar directo en pedidos' || E'\n';
  end;
  -- 13e. service_role no puede cambiar el stock directo.
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then
      raise exception 'No se pudo cambiar al rol service_role para probar permisos';
    end if;
    update public.productos set cantidad = 999 where id = v_pika;
    perform set_config('role', 'none', true);
    r := r || 'FALLA 13e. service_role pudo cambiar el stock directo' || E'\n';
  exception when insufficient_privilege then
    r := r || 'OK    13e. service_role no puede cambiar el stock directo' || E'\n';
  end;
  -- 13f. service_role sí puede usar las funciones y leer.
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then
      raise exception 'No se pudo cambiar al rol service_role para probar permisos';
    end if;
    perform public.liberar_pedidos_vencidos();
    select count(*) into v_n from public.pedidos where id = v_p1;
    perform set_config('role', 'none', true);
    r := r || case when v_n = 1 then 'OK   ' else 'FALLA' end
           || ' 13f. service_role puede ejecutar funciones y leer pedidos' || E'\n';
  exception when others then
    r := r || 'FALLA 13f. error: ' || sqlerrm || E'\n';
  end;

  -- Fin: error a propósito con el resumen. Esto DESHACE todo lo anterior.
  raise exception E'RESULTADO DE LAS PRUEBAS (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
