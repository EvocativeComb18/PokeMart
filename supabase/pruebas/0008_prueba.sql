-- 0008_prueba.sql
-- Pruebas de la migración 0008 (panel de admin, etapa B). NO DEJA NINGÚN
-- CAMBIO en la base: todo corre en un bloque que al final lanza un error A
-- PROPÓSITO con el resumen, entre begin/rollback.
--
-- Cómo correrlo: SOLO en DESARROLLO, en el SQL Editor (rol postgres),
-- DESPUÉS de correr 0008_admin_pedidos_fotos.sql.
-- Requiere: una fila en public.admins y el ejemplo pikachu-151 ACTIVO con stock >= 4.
-- Simula usuarios con request.jwt.claims (igual que la API).
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0008" y donde las 26 líneas dicen OK.
--
-- Ojo: el rechazo de SVG y de archivos de más de 5 MB lo hace el servicio
-- de Storage al subir por su API, no la base. Aquí se revisa la configuración
-- del bucket (prueba 16); el rechazo real se prueba subiendo desde el panel.

begin;

do $$
declare
  r text := '';
  v_admin uuid;
  v_otro uuid := gen_random_uuid();
  v_pika uuid;
  v_pagado uuid;
  v_pendiente uuid;
  v_revision uuid;
  v_res text;
  v_n integer;
  v_j jsonb;
  v_obj text := 'prueba-0008-' || gen_random_uuid() || '.jpg';
  v_c1 jsonb := jsonb_build_object(
    'nombre', 'Prueba Ocho', 'email', 'p8.uno@example.com', 'telefono', '5500000081',
    'calle_numero', 'Calle 1 #2', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
begin
  select user_id into v_admin from public.admins limit 1;
  select id into v_pika from public.productos where slug = 'pikachu-151' and cantidad >= 4;
  if v_admin is null or v_pika is null then
    raise exception 'Falta un admin en public.admins o pikachu-151 con stock >= 4';
  end if;

  v_pagado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)), v_c1, 15000, 30);
  v_pendiente := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p8.dos@example.com', 'telefono', '5500000082'), 15000, 30);
  v_revision := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p8.tres@example.com', 'telefono', '5500000083'), 15000, 30);
  perform public.confirmar_pago(v_pagado, 'ORD08A', 'approved',
    (select total_centavos from public.pedidos where id = v_pagado), 'MXN');
  perform public.confirmar_pago(v_revision, 'ORD08C', 'approved',
    (select total_centavos from public.pedidos where id = v_revision), 'MXN');
  perform public.confirmar_pago(v_revision, 'ORD08C', 'refunded',
    (select total_centavos from public.pedidos where id = v_revision), 'MXN');

  -- ── Sin permisos ─────────────────────────────────────────────────────
  -- 1. anon no puede ejecutar las funciones del panel.
  v_n := 0;
  begin
    perform set_config('role', 'anon', true);
    perform public.admin_marcar_enviado(v_pagado, 'DHL', 'ABC123');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  begin
    perform set_config('role', 'anon', true);
    perform public.admin_contadores();
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  begin
    perform set_config('role', 'service_role', true);
    perform public.admin_marcar_enviado(v_pagado, 'DHL', 'ABC123');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  begin
    perform set_config('role', 'service_role', true);
    perform public.admin_corregir_guia(v_pagado, 'DHL', 'ABC123');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  r := r || case when v_n = 4 then 'OK   ' else 'FALLA' end || ' 1. anon (sin sesión) y service_role no ejecutan funciones del panel (' || v_n || '/4)' || E'\n';

  -- 2. Usuario con sesión que NO es admin: 'no_autorizado' y nada cambia.
  perform set_config('request.jwt.claims', json_build_object('sub', v_otro, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_marcar_enviado(v_pagado, 'DHL', 'ABC123');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    if sqlerrm = 'no_autorizado' then v_n := v_n + 1; end if;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_resolver_revision(v_revision, 'nota de prueba');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    if sqlerrm = 'no_autorizado' then v_n := v_n + 1; end if;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_contadores();
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    if sqlerrm = 'no_autorizado' then v_n := v_n + 1; end if;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_corregir_guia(v_pagado, 'DHL', 'ABC123');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then
    perform set_config('role', 'none', true);
    if sqlerrm = 'no_autorizado' then v_n := v_n + 1; end if;
  end;
  r := r || case when v_n = 4
                  and (select estado from public.pedidos where id = v_pagado) = 'pagado'
                  and (select requiere_revision from public.pedidos where id = v_revision)
             then 'OK   ' else 'FALLA' end
         || ' 2. usuario sin rol admin: no_autorizado en las 4 funciones y nada cambia (' || v_n || '/4)' || E'\n';

  -- 3. Usuario sin rol admin no ve eventos.
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.pedidos_eventos;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 0 then 'OK   ' else 'FALLA' end || ' 3. usuario sin rol admin no ve eventos' || E'\n';

  -- 20. Storage: un usuario sin rol admin NO puede subir ni listar.
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    insert into storage.objects (bucket_id, name) values ('productos', v_obj);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  -- Un archivo subido por el sistema (como postgres) para probar la lectura.
  insert into storage.objects (bucket_id, name) values ('productos', 'otro-' || v_obj);
  perform set_config('role', 'authenticated', true);
  if (select count(*) from storage.objects where bucket_id = 'productos') = 0 then v_n := v_n + 1; end if;
  perform set_config('role', 'none', true);
  begin
    perform set_config('role', 'anon', true);
    insert into storage.objects (bucket_id, name) values ('productos', 'anon-' || v_obj);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  perform set_config('role', 'anon', true);
  if (select count(*) from storage.objects where bucket_id = 'productos') = 0 then v_n := v_n + 1; end if;
  perform set_config('role', 'none', true);
  r := r || case when v_n = 4 then 'OK   ' else 'FALLA' end
         || ' 20. Storage: sin rol admin y sin sesión no suben ni listan (' || v_n || '/4)' || E'\n';

  -- ── Como admin ───────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2')::text, true);

  -- 4. DEBE FALLAR: guía o paquetería inválidas.
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_marcar_enviado(v_pagado, 'DHL', 'x');
    perform set_config('role', 'none', true);
  exception when raise_exception then
    perform set_config('role', 'none', true);
    if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_marcar_enviado(v_pagado, 'DHL', '<script>');
    perform set_config('role', 'none', true);
  exception when raise_exception then
    perform set_config('role', 'none', true);
    if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_marcar_enviado(v_pagado, ' ', 'ABC123');
    perform set_config('role', 'none', true);
  exception when raise_exception then
    perform set_config('role', 'none', true);
    if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  r := r || case when v_n = 3 and (select estado from public.pedidos where id = v_pagado) = 'pagado'
             then 'OK   ' else 'FALLA' end
         || ' 4. guía o paquetería inválidas: datos_invalidos y nada cambia (' || v_n || '/3)' || E'\n';

  -- 5. Pedido sin pagar: no se marca enviado.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_marcar_enviado(v_pendiente, 'DHL', 'ABC123');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_pagado' and (select estado from public.pedidos where id = v_pendiente) = 'pendiente_pago'
             then 'OK   ' else 'FALLA' end || ' 5. pedido sin pagar: no_pagado (' || v_res || ')' || E'\n';

  -- 6. Pedido pagado en revisión: no se marca enviado.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_marcar_enviado(v_revision, 'DHL', 'ABC123');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'en_revision' and (select estado from public.pedidos where id = v_revision) = 'pagado'
             then 'OK   ' else 'FALLA' end || ' 6. pedido en revisión: en_revision (' || v_res || ')' || E'\n';

  -- 7. Pedido inexistente.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_marcar_enviado(gen_random_uuid(), 'DHL', 'ABC123');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_existe' then 'OK   ' else 'FALLA' end || ' 7. pedido inexistente: no_existe' || E'\n';

  -- 8. Pagado sin revisión: se marca enviado con paquetería, guía y fecha.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_marcar_enviado(v_pagado, '  Estafeta ', 'GUIA-123 456');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'enviado'
                  and (select estado = 'enviado' and enviado_en is not null and paqueteria = 'Estafeta'
                       and guia = 'GUIA-123 456' from public.pedidos where id = v_pagado)
             then 'OK   ' else 'FALLA' end || ' 8. pagado: enviado con paquetería, guía y fecha (' || v_res || ')' || E'\n';

  -- 9. Repetir: ya_enviado (no cambia nada).
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_marcar_enviado(v_pagado, 'DHL', 'OTRA999');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'ya_enviado' and (select guia from public.pedidos where id = v_pagado) = 'GUIA-123 456'
             then 'OK   ' else 'FALLA' end || ' 9. repetir: ya_enviado y la guía no cambia' || E'\n';

  -- 10. Resolver revisión: requiere nota; luego queda resuelta con quién y cuándo.
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_resolver_revision(v_revision, 'no');
    perform set_config('role', 'none', true);
  exception when raise_exception then
    perform set_config('role', 'none', true);
    if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_resolver_revision(v_revision, 'Reembolsado en Mercado Pago');
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1 and v_res = 'resuelto'
                  and (select not requiere_revision and revision_resuelta_por = v_admin
                       and revision_resuelta_en is not null and nota_revision = 'Reembolsado en Mercado Pago'
                       and motivo_revision = 'pago_revertido: refunded'
                       from public.pedidos where id = v_revision)
             then 'OK   ' else 'FALLA' end
         || ' 10. resolver revisión: exige nota; guarda quién, cuándo y nota (' || v_res || ')' || E'\n';

  -- 11. Resolver otra vez: sin_revision.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_resolver_revision(v_revision, 'otra vez');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'sin_revision' then 'OK   ' else 'FALLA' end || ' 11. resolver otra vez: sin_revision' || E'\n';

  -- 12. Eventos: uno por acción, del admin, y el admin los ve.
  perform set_config('role', 'authenticated', true);
  select count(*) into v_n from public.pedidos_eventos
   where (pedido_id = v_pagado and accion = 'marcado_enviado' and admin_id = v_admin)
      or (pedido_id = v_revision and accion = 'revision_resuelta' and detalle = 'pago_revertido: refunded');
  perform set_config('role', 'none', true);
  r := r || case when v_n = 2 then 'OK   ' else 'FALLA' end || ' 12. eventos registrados y visibles para el admin (' || v_n || '/2)' || E'\n';

  -- 13. Nadie escribe directo: ni el admin en pedidos ni en eventos.
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    update public.pedidos set estado = 'enviado' where id = v_pendiente;
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  begin
    perform set_config('role', 'authenticated', true);
    insert into public.pedidos_eventos (pedido_id, admin_id, accion) values (v_pendiente, v_admin, 'marcado_enviado');
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  r := r || case when v_n = 2 then 'OK   ' else 'FALLA' end || ' 13. admin no escribe directo en pedidos ni en eventos (' || v_n || '/2)' || E'\n';

  -- 14. Contadores (solo admin) con las llaves esperadas.
  perform set_config('role', 'authenticated', true);
  v_j := public.admin_contadores();
  perform set_config('role', 'none', true);
  r := r || case when v_j ?& array['pendientes_pago', 'por_enviar', 'en_revision', 'enviados',
                                   'productos_publicados', 'productos_borrador']
                  and (v_j ->> 'enviados')::int >= 1
             then 'OK   ' else 'FALLA' end || ' 14. admin_contadores para el admin' || E'\n';

  -- 15. Correo de envío: solo pedidos enviados, una sola vez; authenticated no puede.
  v_n := 0;
  if not public.reclamar_correo_envio(v_pendiente) then v_n := v_n + 1; end if;
  if public.reclamar_correo_envio(v_pagado) then v_n := v_n + 1; end if;
  if not public.reclamar_correo_envio(v_pagado) then v_n := v_n + 1; end if;
  if public.marcar_correo_envio_enviado(v_pagado) then v_n := v_n + 1; end if;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.reclamar_correo_envio(v_pagado);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1; perform set_config('role', 'none', true);
  end;
  r := r || case when v_n = 5 then 'OK   ' else 'FALLA' end || ' 15. correo de envío: solo enviados, una vez, solo service_role (' || v_n || '/5)' || E'\n';

  -- 16. Storage: bucket público con límite y tipos; políticas solo admin.
  r := r || case when (select public and file_size_limit = 5242880
                         and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
                         and not (allowed_mime_types @> array['image/svg+xml'])
                       from storage.buckets where id = 'productos')
                  and (select count(*) from pg_policies
                        where schemaname = 'storage' and tablename = 'objects'
                          and policyname like 'productos_fotos_admin_%'
                          and roles = '{authenticated}'
                          and coalesce(qual, '') || coalesce(with_check, '') like '%is_admin%') = 4
                  and not exists (select 1 from pg_policies
                                   where schemaname = 'storage' and tablename = 'objects'
                                     and policyname like 'productos_fotos%' and 'anon' = any (roles))
             then 'OK   ' else 'FALLA' end
         || ' 16. Storage: bucket productos (5 MB, sin SVG) y 4 políticas solo admin' || E'\n';

  -- 17. Pago reembolsado con la revisión ya resuelta: NO se puede enviar.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_marcar_enviado(v_revision, 'DHL', 'ABC123');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'pago_no_aprobado' and (select estado from public.pedidos where id = v_revision) = 'pagado'
             then 'OK   ' else 'FALLA' end
         || ' 17. reembolsado y resuelto: no se envía (' || v_res || ')' || E'\n';

  -- 18. El MISMO aviso de reembolso repetido no reabre la revisión resuelta;
  --     un reverso distinto (contracargo) sí.
  v_res := public.confirmar_pago(v_revision, 'ORD08C', 'refunded',
    (select total_centavos from public.pedidos where id = v_revision), 'MXN');
  v_n := case when (select requiere_revision from public.pedidos where id = v_revision) then 0 else 1 end;
  perform public.confirmar_pago(v_revision, 'ORD08C', 'charged_back',
    (select total_centavos from public.pedidos where id = v_revision), 'MXN');
  r := r || case when v_res = 'pago_revertido' and v_n = 1
                  and (select requiere_revision and motivo_revision = 'pago_revertido: charged_back'
                       from public.pedidos where id = v_revision)
             then 'OK   ' else 'FALLA' end
         || ' 18. reembolso repetido no reabre la revisión; un contracargo nuevo sí' || E'\n';

  -- 19. Correo de pago: nunca para un pago revertido, aunque se resuelva.
  perform set_config('role', 'authenticated', true);
  perform public.admin_resolver_revision(v_revision, 'Contracargo atendido');
  perform set_config('role', 'none', true);
  r := r || case when not public.reclamar_correo_pago(v_revision)
                  and (select not requiere_revision from public.pedidos where id = v_revision)
             then 'OK   ' else 'FALLA' end
         || ' 19. correo de pago: no se reclama con pago revertido aunque esté resuelto' || E'\n';

  -- 21. Storage: el admin sí sube y lista.
  begin
    perform set_config('role', 'authenticated', true);
    insert into storage.objects (bucket_id, name) values ('productos', v_obj);
    select count(*) into v_n from storage.objects where bucket_id = 'productos' and name in (v_obj, 'otro-' || v_obj);
    perform set_config('role', 'none', true);
  exception when others then
    perform set_config('role', 'none', true);
    v_n := -1;
  end;
  r := r || case when v_n = 2 then 'OK   ' else 'FALLA' end || ' 21. Storage: el admin sube y lista (' || v_n || '/2)' || E'\n';

  -- 22. admin_corregir_guia: datos inválidos y pedido no enviado.
  v_n := 0;
  begin
    perform set_config('role', 'authenticated', true);
    perform public.admin_corregir_guia(v_pagado, 'DHL', '<b>x</b>');
    perform set_config('role', 'none', true);
  exception when raise_exception then
    perform set_config('role', 'none', true);
    if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if;
  end;
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_corregir_guia(v_pendiente, 'DHL', 'ABC123');
  perform set_config('role', 'none', true);
  r := r || case when v_n = 1 and v_res = 'no_enviado' then 'OK   ' else 'FALLA' end
         || ' 22. corregir guía: datos_invalidos y no_enviado (' || v_res || ')' || E'\n';

  -- 23. admin_corregir_guia en un pedido enviado: corregida, con evento.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_corregir_guia(v_pagado, 'DHL Express', 'NUEVA-777');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'corregida'
                  and (select paqueteria = 'DHL Express' and guia = 'NUEVA-777' and estado = 'enviado'
                       from public.pedidos where id = v_pagado)
                  and exists (select 1 from public.pedidos_eventos
                               where pedido_id = v_pagado and accion = 'guia_corregida' and admin_id = v_admin)
             then 'OK   ' else 'FALLA' end || ' 23. corregir guía de un enviado: corregida y con evento (' || v_res || ')' || E'\n';

  -- 24. Mismos datos otra vez: sin_cambios (sin evento nuevo).
  select count(*) into v_n from public.pedidos_eventos where pedido_id = v_pagado and accion = 'guia_corregida';
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_corregir_guia(v_pagado, 'DHL Express', 'NUEVA-777');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'sin_cambios'
                  and (select count(*) from public.pedidos_eventos where pedido_id = v_pagado and accion = 'guia_corregida') = v_n
             then 'OK   ' else 'FALLA' end || ' 24. corregir con los mismos datos: sin_cambios y sin evento' || E'\n';

  -- 25. Corregir pedido inexistente: no_existe.
  perform set_config('role', 'authenticated', true);
  v_res := public.admin_corregir_guia(gen_random_uuid(), 'DHL', 'ABC123');
  perform set_config('role', 'none', true);
  r := r || case when v_res = 'no_existe' then 'OK   ' else 'FALLA' end || ' 25. corregir guía: no_existe' || E'\n';

  -- 26. Los eventos no tienen datos personales: ni correo, ni teléfono, ni nombre.
  r := r || case when not exists (
                   select 1 from public.pedidos_eventos e join public.pedidos p on p.id = e.pedido_id
                    where e.pedido_id in (v_pagado, v_revision)
                      and (position(p.email in e.detalle) > 0 or position(p.telefono in e.detalle) > 0
                           or position(p.nombre in e.detalle) > 0 or position(p.calle_numero in e.detalle) > 0))
             then 'OK   ' else 'FALLA' end || ' 26. eventos sin datos personales' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0008 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
