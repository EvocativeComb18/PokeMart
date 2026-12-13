-- 0006_prueba.sql
-- Pruebas de la migración 0006. NO DEJA NINGÚN CAMBIO en la base.
--
-- Igual que las demás: todo corre en un solo bloque que al final lanza un
-- error A PROPÓSITO con el resumen; al fallar, Postgres deshace todo.
-- Además va entre begin/rollback.
--
-- Cómo correrlo: SOLO en el proyecto de DESARROLLO, en el SQL Editor, con el
-- rol postgres, después de correr 0006_liberar_vencidos_orden_y_cron.sql.
-- Requiere los ejemplos pikachu-151 (stock >= 5) y lugia-v-silver-tempest
-- (stock de 1 a 9; el script le suma 1 pieza que se deshace al final).
--
-- Resultado esperado: un "ERROR" cuyo texto empieza con
-- "RESULTADO DE LAS PRUEBAS 0006" y donde las 9 líneas dicen OK.
--
-- Qué NO prueba este script: el bloqueo cruzado necesita DOS conexiones al
-- mismo tiempo, y el editor SQL usa una sola. La prueba 6 revisa que la
-- función bloquee los productos en una sola pasada ordenada (leyendo su
-- código), que es la regla que evita el bloqueo cruzado.

begin;

do $$
declare
  r text := '';
  v_pika uuid;
  v_lugia uuid;
  v_stock_pika integer;
  v_stock_lugia integer;
  v_a uuid;
  v_b uuid;
  v_c uuid;
  v_d uuid;
  v_n integer;
  v_src text;
  v_ok boolean;
  v_e uuid;
  v_f uuid;
  v_antes integer;
  v_fila_e jsonb;
  v_fila_f jsonb;
  v_c1 jsonb := jsonb_build_object(
    'nombre', 'Prueba Seis', 'email', 'p6.uno@example.com', 'telefono', '5500000061',
    'calle_numero', 'Calle 1 #2', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
  v_c2 jsonb;
  v_c3 jsonb;
  v_c4 jsonb;
begin
  v_c2 := v_c1 || jsonb_build_object('email', 'p6.dos@example.com', 'telefono', '5500000062');
  v_c3 := v_c1 || jsonb_build_object('email', 'p6.tres@example.com', 'telefono', '5500000063');
  v_c4 := v_c1 || jsonb_build_object('email', 'p6.cuatro@example.com', 'telefono', '5500000064');

  select id, cantidad into v_pika, v_stock_pika from public.productos where slug = 'pikachu-151';
  select id, cantidad into v_lugia, v_stock_lugia from public.productos where slug = 'lugia-v-silver-tempest';
  if v_pika is null or v_lugia is null or v_stock_pika < 5 or v_stock_lugia not between 1 and 9 then
    raise exception 'Faltan los ejemplos pikachu-151 (stock >= 5) o lugia-v-silver-tempest (stock 1 a 9)';
  end if;
  -- A y B llevan una Lugia cada uno: 1 pieza extra (se deshace al final).
  update public.productos set cantidad = cantidad + 1 where id = v_lugia;

  -- Primero se liberan los vencidos que ya hubiera en la base (se deshace al final).
  perform public.liberar_pedidos_vencidos();
  select cantidad into v_stock_pika from public.productos where id = v_pika;
  select cantidad into v_stock_lugia from public.productos where id = v_lugia;

  -- A: Pikachu 1 + Lugia 1 (vencerá). B: Lugia 1 + Pikachu 1 en otro orden (vencerá).
  -- C: Pikachu 1 (vencerá y luego se paga antes de liberar: no se toca).
  -- D: sin vencer.
  v_a := public.crear_pedido(jsonb_build_array(
    jsonb_build_object('id', v_pika, 'cantidad', 1), jsonb_build_object('id', v_lugia, 'cantidad', 1)), v_c1, 15000, 30);
  v_b := public.crear_pedido(jsonb_build_array(
    jsonb_build_object('id', v_lugia, 'cantidad', 1), jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c2, 15000, 30);
  v_c := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c3, 15000, 30);
  update public.productos set cantidad = cantidad + 1 where id = v_pika; -- para D
  v_d := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c4, 15000, 30);

  update public.pedidos
     set creado_en = now() - interval '2 hours', vence_en = now() - interval '1 hour'
   where id in (v_a, v_b, v_c);
  perform public.confirmar_pago(v_c, 'ORD06C', 'approved',
    (select total_centavos from public.pedidos where id = v_c), 'MXN');

  -- 1. Libera exactamente los 2 vencidos pendientes (A y B).
  v_n := public.liberar_pedidos_vencidos();
  r := r || case when v_n = 2 then 'OK   ' else 'FALLA' end
         || ' 1. libera los 2 pedidos vencidos pendientes (' || v_n || ')' || E'\n';

  -- 2. Los marca cancelados con fecha.
  r := r || case when (select count(*) from public.pedidos
                       where id in (v_a, v_b) and estado = 'cancelado' and cancelado_en is not null) = 2
             then 'OK   ' else 'FALLA' end
         || ' 2. A y B quedan cancelados' || E'\n';

  -- 3. Devuelve el stock SUMADO: Pikachu +2 (A y B), Lugia +2 (A y B).
  --    Pikachu: inicial -1(A) -1(B) -1(C) +1(extra) -1(D) +2(liberar) = inicial - 1 (C pagado).
  r := r || case when (select cantidad from public.productos where id = v_pika) = v_stock_pika - 1
                  and (select cantidad from public.productos where id = v_lugia) = v_stock_lugia
             then 'OK   ' else 'FALLA' end
         || ' 3. stock devuelto y sumado por producto (Pikachu y Lugia)' || E'\n';

  -- 4. No toca el pagado (C) ni el que no ha vencido (D).
  r := r || case when (select estado from public.pedidos where id = v_c) = 'pagado'
                  and (select estado from public.pedidos where id = v_d) = 'pendiente_pago'
             then 'OK   ' else 'FALLA' end
         || ' 4. no toca pedidos pagados ni sin vencer' || E'\n';

  -- 5. Sin vencidos: devuelve 0 y no cambia el stock.
  v_n := public.liberar_pedidos_vencidos();
  r := r || case when v_n = 0
                  and (select cantidad from public.productos where id = v_pika) = v_stock_pika - 1
             then 'OK   ' else 'FALLA' end
         || ' 5. sin vencidos: 0 y nada cambia (' || v_n || ')' || E'\n';

  -- 6. La función bloquea los productos en UNA pasada ordenada por id, sigue
  --    siendo security definer con search_path vacío.
  select p.prosrc into v_src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'liberar_pedidos_vencidos';
  r := r || case when v_src ~ 'order by id\s+for update;'
                  and v_src !~ 'pedido_devolver_stock'
                  and (select prosecdef and proconfig @> array['search_path=""']
                       from pg_proc where oid = 'public.liberar_pedidos_vencidos()'::regprocedure)
             then 'OK   ' else 'FALLA' end
         || ' 6. productos bloqueados juntos en orden por id; security definer y search_path vacío' || E'\n';

  -- 7. Tarea de pg_cron: una sola, cada 5 minutos, activa, con la llamada correcta.
  r := r || case when (select count(*) from cron.job
                       where jobname = 'liberar-pedidos-vencidos'
                         and schedule = '*/5 * * * *'
                         and command = 'select public.liberar_pedidos_vencidos();'
                         and active) = 1
                  and (select count(*) from cron.job where jobname = 'liberar-pedidos-vencidos') = 1
             then 'OK   ' else 'FALLA' end
         || ' 7. pg_cron: una tarea activa cada 5 minutos' || E'\n';

  -- 8. Permisos: anon y authenticated no pueden; service_role sí.
  v_n := 0;
  begin
    perform set_config('role', 'anon', true);
    if current_user::text <> 'anon' then raise exception 'No se pudo cambiar al rol anon'; end if;
    perform public.liberar_pedidos_vencidos();
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    if current_user::text <> 'authenticated' then raise exception 'No se pudo cambiar al rol authenticated'; end if;
    perform public.liberar_pedidos_vencidos();
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then raise exception 'No se pudo cambiar al rol service_role'; end if;
    perform public.liberar_pedidos_vencidos();
    perform set_config('role', 'none', true);
    v_n := v_n + 1;
  exception when others then
    perform set_config('role', 'none', true);
  end;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end
         || ' 8. permisos: anon/authenticated no; service_role sí (' || v_n || '/3)' || E'\n';

  -- 9. Un pedido liberado por vencimiento queda IGUAL que uno cancelado a
  --    mano (cancelar_pedido_pendiente): estado, cancelado_en, sin revisión
  --    ni otros cambios, y el stock devuelto igual. Solo compara la BASE: la
  --    cancelación desde la tienda además cancela la orden en Mercado Pago
  --    (código, src/lib/pedidos/cancelar.ts); la liberación por vencimiento
  --    no, porque la orden ya venció antes que el pedido.
  select cantidad into v_antes from public.productos where id = v_pika;
  v_e := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p6.e@example.com', 'telefono', '5500000065'), 15000, 30);
  v_f := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p6.f@example.com', 'telefono', '5500000066'), 15000, 30);
  perform public.cancelar_pedido_pendiente(v_f);
  -- Tras cancelar F a mano, el stock solo tiene descontada la pieza de E.
  v_ok := (select cantidad from public.productos where id = v_pika) = v_antes - 1;
  update public.pedidos
     set creado_en = now() - interval '2 hours', vence_en = now() - interval '1 hour'
   where id = v_e;
  perform public.liberar_pedidos_vencidos();
  -- Columnas que una cancelación podría tocar (sin ids, fechas de creación ni contacto).
  select jsonb_build_object('estado', estado, 'cancelado_en_lleno', cancelado_en is not null,
           'requiere_revision', requiere_revision, 'motivo_revision', motivo_revision,
           'mp_estado', mp_estado, 'mp_orden_id', mp_orden_id, 'mp_pago_id', mp_pago_id,
           'pagado_en', pagado_en, 'enviado_en', enviado_en, 'mp_checkout_url', mp_checkout_url,
           'correo_pago_reclamado_en', correo_pago_reclamado_en,
           'correo_pago_enviado_en', correo_pago_enviado_en)
    into v_fila_e from public.pedidos where id = v_e;
  select jsonb_build_object('estado', estado, 'cancelado_en_lleno', cancelado_en is not null,
           'requiere_revision', requiere_revision, 'motivo_revision', motivo_revision,
           'mp_estado', mp_estado, 'mp_orden_id', mp_orden_id, 'mp_pago_id', mp_pago_id,
           'pagado_en', pagado_en, 'enviado_en', enviado_en, 'mp_checkout_url', mp_checkout_url,
           'correo_pago_reclamado_en', correo_pago_reclamado_en,
           'correo_pago_enviado_en', correo_pago_enviado_en)
    into v_fila_f from public.pedidos where id = v_f;
  r := r || case when v_ok
                  and v_fila_e = v_fila_f
                  and v_fila_e ->> 'estado' = 'cancelado'
                  and (v_fila_e ->> 'cancelado_en_lleno')::boolean
                  and (select cantidad from public.productos where id = v_pika) = v_antes
             then 'OK   ' else 'FALLA' end
         || ' 9. liberado por vencimiento = cancelado a mano (estado, cancelado_en, stock)' || E'\n';

  -- Fin: error a propósito con el resumen. Esto DESHACE todo lo anterior.
  raise exception E'RESULTADO DE LAS PRUEBAS 0006 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
