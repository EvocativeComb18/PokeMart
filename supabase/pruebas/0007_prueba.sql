-- 0007_prueba.sql
-- Pruebas de la migración 0007. NO DEJA NINGÚN CAMBIO en la base.
--
-- Igual que las demás: todo corre en un solo bloque que al final lanza un
-- error A PROPÓSITO con el resumen; al fallar, Postgres deshace todo.
-- Además va entre begin/rollback.
--
-- Cómo correrlo: SOLO en el proyecto de DESARROLLO, en el SQL Editor, con el
-- rol postgres, después de correr 0007_correo_pago_solo_pagados.sql.
-- Requiere el ejemplo pikachu-151 con stock >= 4.
--
-- Resultado esperado: un "ERROR" cuyo texto empieza con
-- "RESULTADO DE LAS PRUEBAS 0007" y donde las 6 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_pika uuid;
  v_stock integer;
  v_pagado uuid;
  v_enviado uuid;
  v_revision uuid;
  v_pendiente uuid;
  v_ok boolean;
  v_ok2 boolean;
  v_n integer;
  v_c1 jsonb := jsonb_build_object(
    'nombre', 'Prueba Siete', 'email', 'p7.uno@example.com', 'telefono', '5500000071',
    'calle_numero', 'Calle 1 #2', 'colonia', 'Centro', 'codigo_postal', '01000',
    'ciudad', 'CDMX', 'estado_republica', 'Ciudad de México', 'referencias', '',
    'acepta_terminos', true);
begin
  select id, cantidad into v_pika, v_stock from public.productos where slug = 'pikachu-151';
  if v_pika is null or v_stock < 4 then
    raise exception 'Falta el ejemplo pikachu-151 (stock >= 4)';
  end if;

  v_pagado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1, 15000, 30);
  v_enviado := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p7.dos@example.com', 'telefono', '5500000072'), 15000, 30);
  v_revision := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p7.tres@example.com', 'telefono', '5500000073'), 15000, 30);
  v_pendiente := public.crear_pedido(jsonb_build_array(jsonb_build_object('id', v_pika, 'cantidad', 1)),
    v_c1 || jsonb_build_object('email', 'p7.cuatro@example.com', 'telefono', '5500000074'), 15000, 30);

  -- Los tres primeros se pagan.
  perform public.confirmar_pago(v_pagado, 'ORD07A', 'approved',
    (select total_centavos from public.pedidos where id = v_pagado), 'MXN');
  perform public.confirmar_pago(v_enviado, 'ORD07B', 'approved',
    (select total_centavos from public.pedidos where id = v_enviado), 'MXN');
  perform public.confirmar_pago(v_revision, 'ORD07C', 'approved',
    (select total_centavos from public.pedidos where id = v_revision), 'MXN');
  -- B: Javi ya lo envió (como lo hará el panel admin).
  update public.pedidos set estado = 'enviado', enviado_en = now() where id = v_enviado;
  -- C: llega un SEGUNDO cobro aprobado -> pagado, en revisión (pago
  --    duplicado) y con mp_estado = 'approved'. Así la prueba 3 revisa solo
  --    la regla de revisión (la 0008 además exige mp_estado = 'approved').
  perform public.confirmar_pago(v_revision, 'ORD07D', 'approved',
    (select total_centavos from public.pedidos where id = v_revision), 'MXN');

  -- 1. Pedido pagado y sin revisión: se reclama UNA sola vez (igual que antes).
  v_ok := public.reclamar_correo_pago(v_pagado);
  v_ok2 := public.reclamar_correo_pago(v_pagado);
  r := r || case when v_ok and not v_ok2 then 'OK   ' else 'FALLA' end
         || ' 1. pedido pagado sin revisión: se reclama una sola vez' || E'\n';

  -- 2. DEBE FALLAR: pedido ENVIADO no se puede reclamar.
  v_ok := public.reclamar_correo_pago(v_enviado);
  r := r || case when not v_ok
                  and (select correo_pago_reclamado_en is null from public.pedidos where id = v_enviado)
             then 'OK   ' else 'FALLA' end
         || ' 2. pedido enviado: no se puede reclamar el correo' || E'\n';

  -- 3. DEBE FALLAR: pedido pagado EN REVISIÓN no se puede reclamar.
  v_ok := public.reclamar_correo_pago(v_revision);
  r := r || case when not v_ok
                  and (select estado = 'pagado' and requiere_revision and mp_estado = 'approved'
                       from public.pedidos where id = v_revision)
                  and (select correo_pago_reclamado_en is null from public.pedidos where id = v_revision)
             then 'OK   ' else 'FALLA' end
         || ' 3. pedido pagado en revisión: no se puede reclamar el correo' || E'\n';

  -- 4. DEBE FALLAR: pedido sin pagar no se puede reclamar (igual que antes).
  v_ok := public.reclamar_correo_pago(v_pendiente);
  r := r || case when not v_ok then 'OK   ' else 'FALLA' end
         || ' 4. pedido sin pagar: no se puede reclamar el correo' || E'\n';

  -- 5. Reclamo colgado más de 10 minutos se retoma; enviado ya no (igual que antes).
  update public.pedidos set correo_pago_reclamado_en = now() - interval '11 minutes' where id = v_pagado;
  v_ok := public.reclamar_correo_pago(v_pagado);
  perform public.marcar_correo_pago_enviado(v_pagado);
  v_ok2 := public.reclamar_correo_pago(v_pagado);
  r := r || case when v_ok and not v_ok2 then 'OK   ' else 'FALLA' end
         || ' 5. reclamo colgado se retoma; ya enviado no se vuelve a reclamar' || E'\n';

  -- 6. Permisos: anon y authenticated no; service_role sí.
  v_n := 0;
  begin
    perform set_config('role', 'anon', true);
    if current_user::text <> 'anon' then raise exception 'No se pudo cambiar al rol anon'; end if;
    perform public.reclamar_correo_pago(v_pagado);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'authenticated', true);
    if current_user::text <> 'authenticated' then raise exception 'No se pudo cambiar al rol authenticated'; end if;
    perform public.reclamar_correo_pago(v_pagado);
    perform set_config('role', 'none', true);
  exception when insufficient_privilege then v_n := v_n + 1;
  end;
  begin
    perform set_config('role', 'service_role', true);
    if current_user::text <> 'service_role' then raise exception 'No se pudo cambiar al rol service_role'; end if;
    perform public.reclamar_correo_pago(v_pagado);
    perform set_config('role', 'none', true);
    v_n := v_n + 1;
  exception when others then
    perform set_config('role', 'none', true);
  end;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end
         || ' 6. permisos: anon/authenticated no; service_role sí (' || v_n || '/3)' || E'\n';

  -- Fin: error a propósito con el resumen. Esto DESHACE todo lo anterior.
  raise exception E'RESULTADO DE LAS PRUEBAS 0007 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
