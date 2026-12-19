-- 0011_prueba.sql
-- Pruebas de la migración 0011 (anonimizar pedidos). NO DEJA NINGÚN CAMBIO:
-- todo corre en un bloque que al final lanza un error A PROPÓSITO con el
-- resumen, entre begin/rollback.
--
-- Cómo correrlo: SOLO en DESARROLLO, en el SQL Editor (rol postgres),
-- DESPUÉS de correr 0011_anonimizar_pedidos.sql.
-- Requiere: una fila en public.admins y pikachu-151 ACTIVO (el script le
-- suma piezas que se deshacen al final).
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0011" y donde las 15 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_otro uuid := gen_random_uuid();
  v_pika uuid;
  v_enviado uuid;
  v_cancelado uuid;
  v_pendiente uuid;
  v_pagado uuid;
  v_revision uuid;
  v_viejo uuid;
  v_nuevo uuid;
  v_res text;
  v_n integer;
  v_items_antes jsonb;
  v_c jsonb := jsonb_build_object(
    'nombre', 'Prueba Once', 'email', 'p11.uno@example.com', 'telefono', '5500000111',
    'calle_numero', 'Calle Once #11', 'colonia', 'Centro', 'codigo_postal', '06000',
    'ciudad', 'Puebla', 'estado_republica', 'Puebla', 'referencias', 'Portón azul',
    'acepta_terminos', true);
begin
  select user_id into v_admin from public.admins limit 1;
  select id into v_pika from public.productos where slug = 'pikachu-151' and activa;
  if v_admin is null or v_pika is null then
    raise exception 'Falta un admin o pikachu-151 activo';
  end if;
  update public.productos set cantidad = cantidad + 10 where id = v_pika; -- se deshace al final

  -- Pedidos de prueba (correo y teléfono distintos para no topar el límite de pendientes).
  v_enviado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.a@example.com', 'telefono', '5500000112'), 15000, 30);
  perform public.confirmar_pago(v_enviado, 'ORD11A', 'approved', (select total_centavos from public.pedidos where id = v_enviado), 'MXN');
  v_cancelado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.b@example.com', 'telefono', '5500000113'), 15000, 30);
  perform public.cancelar_pedido_pendiente(v_cancelado);
  v_pendiente := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.c@example.com', 'telefono', '5500000114'), 15000, 30);
  v_pagado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.d@example.com', 'telefono', '5500000115'), 15000, 30);
  perform public.confirmar_pago(v_pagado, 'ORD11D', 'approved', (select total_centavos from public.pedidos where id = v_pagado), 'MXN');
  v_revision := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.e@example.com', 'telefono', '5500000116'), 15000, 30);
  perform public.cancelar_pedido_pendiente(v_revision);
  update public.pedidos set requiere_revision = true, motivo_revision = 'prueba' where id = v_revision;

  -- ── Permisos ─────────────────────────────────────────────────────────
  -- 1. anonimizar_pedido: solo authenticated (la función revisa is_admin()).
  v_n := 0;
  if not has_function_privilege('anon', 'public.anonimizar_pedido(uuid)', 'execute') then v_n := v_n + 1; end if;
  if not has_function_privilege('service_role', 'public.anonimizar_pedido(uuid)', 'execute') then v_n := v_n + 1; end if;
  if has_function_privilege('authenticated', 'public.anonimizar_pedido(uuid)', 'execute') then v_n := v_n + 1; end if;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end || ' 1. anonimizar_pedido: solo authenticated (' || v_n || '/3)' || E'\n';

  -- 2. depurar_pedidos_antiguos y el núcleo: nadie de la API; ajustes: nadie lee.
  v_n := 0;
  if not has_function_privilege('anon', 'public.depurar_pedidos_antiguos()', 'execute')
     and not has_function_privilege('authenticated', 'public.depurar_pedidos_antiguos()', 'execute')
     and not has_function_privilege('service_role', 'public.depurar_pedidos_antiguos()', 'execute') then v_n := v_n + 1; end if;
  if not has_function_privilege('anon', 'public.pedido_anonimizar_datos(uuid,uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.pedido_anonimizar_datos(uuid,uuid)', 'execute')
     and not has_function_privilege('service_role', 'public.pedido_anonimizar_datos(uuid,uuid)', 'execute') then v_n := v_n + 1; end if;
  if not has_table_privilege('anon', 'public.ajustes_privacidad', 'select')
     and not has_table_privilege('authenticated', 'public.ajustes_privacidad', 'select')
     and not has_table_privilege('service_role', 'public.ajustes_privacidad', 'select')
     and (select relrowsecurity from pg_class where oid = 'public.ajustes_privacidad'::regclass) then v_n := v_n + 1; end if;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end || ' 2. depuración, núcleo y ajustes: sin acceso desde la API (' || v_n || '/3)' || E'\n';

  -- 3. Usuario con sesión que NO es admin: no_autorizado y nada cambia.
  perform set_config('request.jwt.claims', json_build_object('sub', v_otro, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.anonimizar_pedido(v_cancelado);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    if sqlerrm = 'no_autorizado' then v_n := v_n + 1; end if;
  end;
  r := r || case when v_n = 1 and (select anonimizado_en is null and email = 'p11.b@example.com' from public.pedidos where id = v_cancelado)
             then 'OK   ' else 'FALLA' end || ' 3. usuario sin rol admin: no_autorizado y nada cambia' || E'\n';

  -- ── Como admin ───────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- 4. Pendiente de pago y pagado SIN enviar: no_permitido (todavía se necesitan los datos).
  perform set_config('role', 'authenticated', true);
  v_res := public.anonimizar_pedido(v_pendiente) || '/' || public.anonimizar_pedido(v_pagado);
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_permitido/no_permitido'
                  and (select count(*) from public.pedidos where id in (v_pendiente, v_pagado) and anonimizado_en is null
                         and email like 'p11.%@example.com') = 2
             then 'OK   ' else 'FALLA' end || ' 4. pendiente y pagado sin enviar: no_permitido y datos intactos (' || v_res || ')' || E'\n';

  -- 5. En revisión: en_revision.
  perform set_config('role', 'authenticated', true);
  v_res := public.anonimizar_pedido(v_revision);
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'en_revision' then 'OK   ' else 'FALLA' end || ' 5. pedido en revisión: en_revision (' || v_res || ')' || E'\n';

  -- 6. Inexistente: no_existe.
  perform set_config('role', 'authenticated', true);
  v_res := public.anonimizar_pedido(gen_random_uuid());
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_existe' then 'OK   ' else 'FALLA' end || ' 6. pedido inexistente: no_existe' || E'\n';

  -- 6b. Recién enviado (menos de 1 día) o cancelado con orden de Mercado
  --     Pago hace menos de 30 días: muy_reciente y datos intactos.
  perform set_config('role', 'authenticated', true);
  perform public.admin_marcar_enviado(v_enviado, 'Estafeta', 'GUIA 11 PRUEBA');
  v_res := public.anonimizar_pedido(v_enviado);
  perform set_config('role', 'none', true);
  declare
    v_con_orden uuid;
    v_res2 text;
  begin
    v_con_orden := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
      v_c || jsonb_build_object('email', 'p11.h@example.com', 'telefono', '5500000119'), 15000, 30);
    perform public.registrar_orden(v_con_orden, 'ORD11H', 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=p11');
    perform public.cancelar_pedido_pendiente(v_con_orden);
    perform set_config('role', 'authenticated', true);
    v_res2 := public.anonimizar_pedido(v_con_orden);
    perform set_config('role', 'none', true);
    r := r || case when v_res = 'muy_reciente' and v_res2 = 'muy_reciente'
                    and (select count(*) from public.pedidos where id in (v_enviado, v_con_orden) and anonimizado_en is null) = 2
               then 'OK   ' else 'FALLA' end
           || ' 6b. recién enviado o cancelado con orden de MP reciente: muy_reciente (' || v_res || '/' || v_res2 || ')' || E'\n';
  end;

  -- 7. Enviado hace más de 1 día: se borran los datos personales y se
  --    conservan montos, productos y estado.
  update public.pedidos set enviado_en = now() - interval '2 days', correo_envio_reclamado_en = null where id = v_enviado;
  select jsonb_agg(jsonb_build_object('p', producto_id, 'c', cantidad, 's', subtotal_centavos) order by id)
    into v_items_antes from public.pedido_items where pedido_id = v_enviado;
  perform set_config('role', 'authenticated', true);
  v_res := public.anonimizar_pedido(v_enviado);
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'anonimizado'
                  and (select nombre = 'Anonimizado' and email = 'anonimizado@pedido.invalid' and telefono = '0000000000'
                          and calle_numero = 'Anonimizado' and colonia = 'Anonimizado' and codigo_postal = '00000'
                          and ciudad = 'Anonimizado' and referencias = '' and guia is null
                          and paqueteria = 'Estafeta' and estado = 'enviado' and estado_republica = 'Puebla'
                          and total_centavos = subtotal_centavos + envio_centavos and mp_pago_id = 'ORD11A'
                          and anonimizado_en is not null
                       from public.pedidos where id = v_enviado)
                  and (select jsonb_agg(jsonb_build_object('p', producto_id, 'c', cantidad, 's', subtotal_centavos) order by id)
                       from public.pedido_items where pedido_id = v_enviado) = v_items_antes
             then 'OK   ' else 'FALLA' end || ' 7. enviado: datos personales borrados; montos, productos, paquetería y estado intactos' || E'\n';

  -- 8. Otra vez: ya_anonimizado (no deja otro evento).
  perform set_config('role', 'authenticated', true);
  v_res := public.anonimizar_pedido(v_enviado);
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'ya_anonimizado'
                  and (select count(*) from public.pedidos_eventos where pedido_id = v_enviado and accion = 'datos_anonimizados') = 1
             then 'OK   ' else 'FALLA' end || ' 8. anonimizar otra vez: ya_anonimizado y un solo evento' || E'\n';

  -- 9. Evento del admin con detalle fijo, sin datos personales.
  r := r || case when (select count(*) from public.pedidos_eventos
                        where pedido_id = v_enviado and accion = 'datos_anonimizados'
                          and admin_id = v_admin and detalle = 'anonimizado por admin') = 1
                  and not exists (select 1 from public.pedidos_eventos
                                   where pedido_id = v_enviado and (detalle like '%p11.%' or detalle like '%5500000%'
                                         or detalle like '%Calle Once%' or detalle like '%GUIA 11%'))
             then 'OK   ' else 'FALLA' end || ' 9. evento datos_anonimizados del admin, sin datos personales' || E'\n';

  -- 10. Cancelado con motivo escrito por Javi: el motivo también se borra.
  update public.pedidos set motivo_cancelacion = 'Cliente Juan Pérez pidió cancelar' where id = v_cancelado;
  perform set_config('role', 'authenticated', true);
  v_res := public.anonimizar_pedido(v_cancelado);
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'anonimizado'
                  and (select motivo_cancelacion = 'Anonimizado' and estado = 'cancelado' and email = 'anonimizado@pedido.invalid'
                       from public.pedidos where id = v_cancelado)
             then 'OK   ' else 'FALLA' end || ' 10. cancelado: anonimizado, también el motivo escrito' || E'\n';

  -- ── Depuración programada ────────────────────────────────────────────
  -- Dos pedidos enviados: uno "viejo" (enviado hace 400 días) y uno reciente.
  v_viejo := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.f@example.com', 'telefono', '5500000117'), 15000, 30);
  perform public.confirmar_pago(v_viejo, 'ORD11F', 'approved', (select total_centavos from public.pedidos where id = v_viejo), 'MXN');
  v_nuevo := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c || jsonb_build_object('email', 'p11.g@example.com', 'telefono', '5500000118'), 15000, 30);
  perform public.confirmar_pago(v_nuevo, 'ORD11G', 'approved', (select total_centavos from public.pedidos where id = v_nuevo), 'MXN');
  perform set_config('role', 'authenticated', true);
  perform public.admin_marcar_enviado(v_viejo, 'DHL', 'VIEJO123');
  perform public.admin_marcar_enviado(v_nuevo, 'DHL', 'NUEVO123');
  perform set_config('role', 'none', true);
  update public.pedidos set enviado_en = now() - interval '400 days' where id = v_viejo;

  -- 11. Con el plazo VACÍO (pendiente del abogado): no hace nada.
  r := r || case when (select plazo_conservacion_dias is null from public.ajustes_privacidad where id)
                  and public.depurar_pedidos_antiguos() = 0
                  and (select anonimizado_en is null from public.pedidos where id = v_viejo)
             then 'OK   ' else 'FALLA' end || ' 11. plazo vacío (pendiente): la depuración no toca nada' || E'\n';

  -- 12. Con plazo de 365 días: anonimiza el viejo, NO el reciente ni los no cerrados; evento sin admin.
  update public.ajustes_privacidad set plazo_conservacion_dias = 365 where id;
  v_n := public.depurar_pedidos_antiguos();
  r := r || case when v_n >= 1
                  and (select anonimizado_en is not null and email = 'anonimizado@pedido.invalid' from public.pedidos where id = v_viejo)
                  and (select anonimizado_en is null from public.pedidos where id = v_nuevo)
                  and (select count(*) from public.pedidos where id in (v_pendiente, v_pagado, v_revision) and anonimizado_en is null) = 3
                  and (select count(*) from public.pedidos_eventos where pedido_id = v_viejo and accion = 'datos_anonimizados'
                         and admin_id is null and detalle = 'depuración automática por plazo') = 1
             then 'OK   ' else 'FALLA' end || ' 12. plazo 365 días: solo el pedido cerrado y viejo (' || v_n || '), evento sin admin' || E'\n';

  -- 13. Plazo fuera de rango (menos de 30 días) rechazado; eventos de otras
  --     acciones siguen exigiendo admin.
  v_n := 0;
  begin
    update public.ajustes_privacidad set plazo_conservacion_dias = 10 where id;
  exception when check_violation then v_n := v_n + 1;
  end;
  begin
    insert into public.pedidos_eventos (pedido_id, admin_id, accion) values (v_nuevo, null, 'marcado_enviado');
  exception when check_violation then v_n := v_n + 1;
  end;
  r := r || case when v_n = 2 then 'OK   ' else 'FALLA' end || ' 13. plazo < 30 días rechazado; otros eventos siguen exigiendo admin (' || v_n || '/2)' || E'\n';

  -- 14. pg_cron diario y funciones security definer con search_path vacío.
  r := r || case when (select count(*) from cron.job where jobname = 'depurar-pedidos-antiguos'
                         and schedule = '23 9 * * *' and active
                         and command = 'select public.depurar_pedidos_antiguos();') = 1
                  and (select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc
                        where oid in ('public.anonimizar_pedido(uuid)'::regprocedure,
                                      'public.depurar_pedidos_antiguos()'::regprocedure,
                                      'public.pedido_anonimizar_datos(uuid,uuid)'::regprocedure))
             then 'OK   ' else 'FALLA' end || ' 14. pg_cron diario; funciones security definer con search_path vacío' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0011 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
