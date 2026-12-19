-- 0009_prueba.sql
-- Pruebas de la migración 0009. NO DEJA NINGÚN CAMBIO en la base: todo corre
-- en un bloque que al final lanza un error A PROPÓSITO con el resumen, entre
-- begin/rollback.
--
-- Cómo correrlo: SOLO en DESARROLLO, en el SQL Editor (rol postgres),
-- DESPUÉS de correr 0009_cancelar_pagado_y_contador.sql.
-- Requiere: una fila en public.admins, pikachu-151 y lugia-v-silver-tempest
-- ACTIVOS (el script les suma piezas que se deshacen al final).
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0009" y donde las 15 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_otro uuid := gen_random_uuid();
  v_pika uuid;
  v_lugia uuid;
  v_pagado uuid;
  v_pendiente uuid;
  v_enviado uuid;
  v_reemb uuid;
  v_antes_pika integer;
  v_antes_lugia integer;
  v_res text;
  v_n integer;
  v_j jsonb;
  v_src text;
  v_c1 jsonb := jsonb_build_object(
    'nombre', 'Prueba Nueve', 'email', 'p9.uno@example.com', 'telefono', '5500000091',
    'calle_numero', 'Calle 9 #9', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
begin
  select user_id into v_admin from public.admins limit 1;
  select id into v_pika from public.productos where slug = 'pikachu-151' and activa;
  select id into v_lugia from public.productos where slug = 'lugia-v-silver-tempest' and activa;
  if v_admin is null or v_pika is null or v_lugia is null then
    raise exception 'Falta un admin, pikachu-151 activo o lugia-v-silver-tempest activo';
  end if;
  update public.productos set cantidad = cantidad + 5 where id = v_pika;  -- se deshace al final
  update public.productos set cantidad = cantidad + 3 where id = v_lugia; -- se deshace al final

  -- Pagado con DOS productos (2 Pikachu + 3 Lugia) para probar el stock exacto.
  v_pagado := public.crear_pedido(jsonb_build_array(
    jsonb_build_object('id', v_lugia, 'cantidad', 3), jsonb_build_object('id', v_pika, 'cantidad', 2)), v_c1, 15000, 30);
  perform public.confirmar_pago(v_pagado, 'ORD09A', 'approved',
    (select total_centavos from public.pedidos where id = v_pagado), 'MXN');
  v_pendiente := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p9.dos@example.com', 'telefono', '5500000092'), 15000, 30);
  v_enviado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p9.tres@example.com', 'telefono', '5500000093'), 15000, 30);
  perform public.confirmar_pago(v_enviado, 'ORD09C', 'approved',
    (select total_centavos from public.pedidos where id = v_enviado), 'MXN');
  -- Reembolsado y resuelto (para el contador).
  v_reemb := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p9.cuatro@example.com', 'telefono', '5500000094'), 15000, 30);
  perform public.confirmar_pago(v_reemb, 'ORD09D', 'approved',
    (select total_centavos from public.pedidos where id = v_reemb), 'MXN');
  perform public.confirmar_pago(v_reemb, 'ORD09D', 'refunded',
    (select total_centavos from public.pedidos where id = v_reemb), 'MXN');
  update public.pedidos set requiere_revision = false where id = v_reemb;

  -- ── Sin permisos ─────────────────────────────────────────────────────
  -- 1. anon (sin sesión) y service_role no pueden ejecutarla.
  v_n := 0;
  begin
    perform set_config('role', 'anon', true);
    perform public.admin_cancelar_pedido_pagado(v_pagado, 'prueba anon');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  begin
    perform set_config('role', 'service_role', true);
    perform public.admin_cancelar_pedido_pagado(v_pagado, 'prueba service');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  -- Además, que de verdad NO tengan el permiso (no solo que la función diga
  -- no_autorizado, que usa el mismo código 42501).
  if not has_function_privilege('anon', 'public.admin_cancelar_pedido_pagado(uuid,text)', 'execute')
     and not has_function_privilege('service_role', 'public.admin_cancelar_pedido_pagado(uuid,text)', 'execute')
     and has_function_privilege('authenticated', 'public.admin_cancelar_pedido_pagado(uuid,text)', 'execute') then
    v_n := v_n + 10;
  end if;
  r := r || case when v_n = 12 and (select estado from public.pedidos where id = v_pagado) = 'pagado'
             then 'OK   ' else 'FALLA' end || ' 1. sin sesión y service_role: sin permiso de ejecutar y nada cambia (' || v_n || '/12)' || E'\n';

  -- 2. Usuario con sesión que NO es admin: no_autorizado y nada cambia.
  perform set_config('request.jwt.claims', json_build_object('sub', v_otro, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_cancelar_pedido_pagado(v_pagado, 'prueba no admin');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    if sqlerrm = 'no_autorizado' then v_n := v_n + 1; end if;
  end;
  r := r || case when v_n = 1 and (select estado from public.pedidos where id = v_pagado) = 'pagado'
             then 'OK   ' else 'FALLA' end || ' 2. usuario sin rol admin: no_autorizado y nada cambia' || E'\n';

  -- ── Como admin ───────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- 3. Motivo inválido: datos_invalidos.
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_cancelar_pedido_pagado(v_pagado, 'no');
    perform set_config('role', 'none', true);
  exception when raise_exception then
    perform set_config('role', 'none', true);
    if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  r := r || case when v_n = 1 then 'OK   ' else 'FALLA' end || ' 3. motivo de menos de 3 caracteres: datos_invalidos' || E'\n';

  -- 4. Sin pagar: no_pagado.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_cancelar_pedido_pagado(v_pendiente, 'Cliente se arrepintió');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_pagado' and (select estado from public.pedidos where id = v_pendiente) = 'pendiente_pago'
             then 'OK   ' else 'FALLA' end || ' 4. pedido sin pagar: no_pagado (' || v_res || ')' || E'\n';

  -- 5. Enviado: ya_enviado.
  perform set_config('role', 'authenticated', true);
  perform public.admin_marcar_enviado(v_enviado, 'DHL', 'ABC123');
  v_res := public.admin_cancelar_pedido_pagado(v_enviado, 'Cliente se arrepintió');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'ya_enviado' and (select estado from public.pedidos where id = v_enviado) = 'enviado'
             then 'OK   ' else 'FALLA' end || ' 5. pedido enviado: ya_enviado (' || v_res || ')' || E'\n';

  -- 6. Inexistente: no_existe.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_cancelar_pedido_pagado(gen_random_uuid(), 'Cliente se arrepintió');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_existe' then 'OK   ' else 'FALLA' end || ' 6. pedido inexistente: no_existe' || E'\n';

  -- 7. Pagado: se cancela y el stock vuelve EXACTO (2 Pikachu y 3 Lugia).
  select cantidad into v_antes_pika from public.productos where id = v_pika;
  select cantidad into v_antes_lugia from public.productos where id = v_lugia;
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_cancelar_pedido_pagado(v_pagado, '  Cliente pidió cancelar; reembolsado en MP  ');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'cancelado'
                  and (select cantidad from public.productos where id = v_pika) = v_antes_pika + 2
                  and (select cantidad from public.productos where id = v_lugia) = v_antes_lugia + 3
                  and (select estado = 'cancelado' and cancelado_en is not null
                       and motivo_cancelacion = 'Cliente pidió cancelar; reembolsado en MP'
                       from public.pedidos where id = v_pagado)
             then 'OK   ' else 'FALLA' end || ' 7. pagado: cancelado, motivo guardado y stock exacto (+2 Pikachu, +3 Lugia)' || E'\n';

  -- 8. Otra vez: ya_cancelado y el stock NO vuelve a subir.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_cancelar_pedido_pagado(v_pagado, 'otra vez');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'ya_cancelado'
                  and (select cantidad from public.productos where id = v_pika) = v_antes_pika + 2
                  and (select cantidad from public.productos where id = v_lugia) = v_antes_lugia + 3
             then 'OK   ' else 'FALLA' end || ' 8. cancelar otra vez: ya_cancelado y el stock no sube de nuevo' || E'\n';

  -- 9. Evento pedido_cancelado con detalle fijo, visible para el admin, sin datos personales.
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.pedidos_eventos
   where pedido_id = v_pagado and accion = 'pedido_cancelado' and admin_id = v_admin
     and detalle = 'cancelado por admin; stock devuelto';
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1
                  and not exists (select 1 from public.pedidos_eventos e join public.pedidos p on p.id = e.pedido_id
                                   where e.pedido_id = v_pagado
                                     and (position(p.email in e.detalle) > 0 or position(p.telefono in e.detalle) > 0
                                          or position(p.nombre in e.detalle) > 0 or position('reembolsado' in e.detalle) > 0))
             then 'OK   ' else 'FALLA' end || ' 9. evento pedido_cancelado con detalle fijo y sin datos personales (' || v_n || ')' || E'\n';

  -- 10. Correo de pago: ya no se puede reclamar para un pedido cancelado.
  r := r || case when not public.reclamar_correo_pago(v_pagado)
             then 'OK   ' else 'FALLA' end || ' 10. pedido cancelado: no se reclama el correo de pago' || E'\n';

  -- 11. Orden de bloqueo: primero el pedido, después los productos en orden
  --     por id en una sola pasada; security definer y search_path vacío.
  select p.prosrc into v_src from pg_proc p
   where p.oid = 'public.admin_cancelar_pedido_pagado(uuid,text)'::regprocedure;
  r := r || case when position('from public.pedidos where id = p_pedido for update' in v_src) > 0
                  and position('from public.pedidos where id = p_pedido for update' in v_src)
                      < position('order by id' in v_src)
                  and v_src ~ 'order by id\s+for update;'
                  and v_src !~ 'pedido_devolver_stock'
                  and (select prosecdef and proconfig @> array['search_path=""']
                       from pg_proc where oid = 'public.admin_cancelar_pedido_pagado(uuid,text)'::regprocedure)
             then 'OK   ' else 'FALLA' end || ' 11. bloqueo: pedido primero, productos en orden por id; security definer' || E'\n';

  -- 12. Contador: "por_enviar" no cuenta el reembolsado y resuelto.
  perform set_config('role', 'authenticated', true);
  v_j := public.admin_contadores();
  perform set_config('role', 'none', true);
  r := r || case when (v_j ->> 'por_enviar')::int = (select count(*) from public.pedidos
                         where estado = 'pagado' and not requiere_revision and mp_estado = 'approved')
                  and (select estado = 'pagado' and not requiere_revision and mp_estado = 'refunded'
                       from public.pedidos where id = v_reemb)
             then 'OK   ' else 'FALLA' end
         || ' 12. contador por_enviar exige mp_estado approved (' || (v_j ->> 'por_enviar') || ')' || E'\n';

  -- 13. Correo "pago en proceso": solo con processing, una sola vez.
  declare
    v_proc uuid;
    v_ok1 boolean; v_ok2 boolean; v_ok3 boolean;
  begin
    v_proc := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
      v_c1 || jsonb_build_object('email', 'p9.cinco@example.com', 'telefono', '5500000095'), 15000, 30);
    perform public.registrar_orden(v_proc, 'ORD09P', 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=p9');
    v_ok1 := public.reclamar_correo_proceso(v_proc);                 -- sin mp_estado: no
    perform public.confirmar_pago(v_proc, 'ORD09P', 'processing',
      (select total_centavos from public.pedidos where id = v_proc), 'MXN');
    v_ok2 := public.reclamar_correo_proceso(v_proc);                 -- processing: sí
    v_ok3 := public.reclamar_correo_proceso(v_proc);                 -- otra vez: no
    perform public.marcar_correo_proceso_enviado(v_proc);
    r := r || case when not v_ok1 and v_ok2 and not v_ok3
                    and (select mp_estado = 'processing' and correo_proceso_enviado_en is not null
                         from public.pedidos where id = v_proc)
                    and not public.reclamar_correo_proceso(v_proc)
               then 'OK   ' else 'FALLA' end
           || ' 13. correo en proceso: solo con processing guardado, una sola vez' || E'\n';
  end;

  -- 14. Un pago aprobado normal NO genera el correo en proceso.
  r := r || case when not public.reclamar_correo_proceso(v_enviado)
                  and not public.reclamar_correo_proceso(v_pagado)
             then 'OK   ' else 'FALLA' end || ' 14. pago aprobado: no se reclama el correo en proceso' || E'\n';

  -- 15. Solo service_role: anon y authenticated no.
  v_n := 0;
  if not has_function_privilege('anon', 'public.reclamar_correo_proceso(uuid)', 'execute') then v_n := v_n + 1; end if;
  if not has_function_privilege('authenticated', 'public.reclamar_correo_proceso(uuid)', 'execute') then v_n := v_n + 1; end if;
  if has_function_privilege('service_role', 'public.reclamar_correo_proceso(uuid)', 'execute') then v_n := v_n + 1; end if;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end || ' 15. correo en proceso: solo service_role (' || v_n || '/3)' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0009 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
