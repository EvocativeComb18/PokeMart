-- 0010_prueba.sql
-- Pruebas de la migración 0010 (límite por IP). NO DEJA NINGÚN CAMBIO: todo
-- corre en un bloque que al final lanza un error A PROPÓSITO con el resumen,
-- entre begin/rollback.
--
-- Cómo correrlo: SOLO en DESARROLLO, en el SQL Editor (rol postgres),
-- DESPUÉS de correr 0010_limite_por_ip.sql.
--
-- Resultado esperado: un "ERROR" que empieza con
-- "RESULTADO DE LAS PRUEBAS 0010" y donde las 9 líneas dicen OK.

begin;

do $$
declare
  r text := '';
  v_a text := repeat('a', 64);   -- "HMAC" de una IP de prueba
  v_b text := repeat('b', 64);   -- otra IP
  v_n integer := 0;
  v_ok boolean;
  v_seg integer;
  i integer;
begin
  -- 1. Permite hasta el máximo y rechaza el siguiente (máximo 3).
  for i in 1..3 loop
    select permitido into v_ok from public.rate_limit_check(v_a, 'prueba_diez', 3, 600);
    if v_ok then v_n := v_n + 1; end if;
  end loop;
  select permitido, reintentar_en into v_ok, v_seg from public.rate_limit_check(v_a, 'prueba_diez', 3, 600);
  r := r || case when v_n = 3 and not v_ok and v_seg between 1 and 600 then 'OK   ' else 'FALLA' end
         || ' 1. 3 permitidas, la 4a rechazada con segundos para reintentar (' || coalesce(v_seg, -1) || ' s)' || E'\n';

  -- 2. Otra IP no se ve afectada.
  select permitido into v_ok from public.rate_limit_check(v_b, 'prueba_diez', 3, 600);
  r := r || case when v_ok then 'OK   ' else 'FALLA' end || ' 2. otra clave (otra IP) sigue permitida' || E'\n';

  -- 3. Otra cubeta de la misma IP no se ve afectada.
  select permitido into v_ok from public.rate_limit_check(v_a, 'otra_cubeta', 3, 600);
  r := r || case when v_ok then 'OK   ' else 'FALLA' end || ' 3. otra cubeta de la misma IP sigue permitida' || E'\n';

  -- 4. Una ventana nueva vuelve a empezar (se simula moviendo la fila atrás).
  update public.limites_peticiones set ventana_inicio = ventana_inicio - interval '1 hour'
   where clave = v_a and cubeta = 'prueba_diez';
  select permitido into v_ok from public.rate_limit_check(v_a, 'prueba_diez', 3, 600);
  r := r || case when v_ok then 'OK   ' else 'FALLA' end || ' 4. en la ventana siguiente vuelve a permitir' || E'\n';

  -- 5. Datos inválidos: clave que no es HMAC (por ejemplo una IP en claro), cubeta rara, ventana enorme.
  v_n := 0;
  begin perform public.rate_limit_check('192.168.0.1', 'x', 3, 60);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if; end;
  begin perform public.rate_limit_check(v_a, 'Cubeta Rara!', 3, 60);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if; end;
  begin perform public.rate_limit_check(v_a, 'x', 3, 999999);
  exception when raise_exception then if sqlerrm = 'datos_invalidos' then v_n := v_n + 1; end if; end;
  r := r || case when v_n = 3 then 'OK   ' else 'FALLA' end || ' 5. clave que no es HMAC, cubeta rara o ventana enorme: datos_invalidos (' || v_n || '/3)' || E'\n';

  -- 6. Permisos: solo service_role ejecuta; nadie lee la tabla.
  v_n := 0;
  if not has_function_privilege('anon', 'public.rate_limit_check(text,text,integer,integer)', 'execute') then v_n := v_n + 1; end if;
  if not has_function_privilege('authenticated', 'public.rate_limit_check(text,text,integer,integer)', 'execute') then v_n := v_n + 1; end if;
  if has_function_privilege('service_role', 'public.rate_limit_check(text,text,integer,integer)', 'execute') then v_n := v_n + 1; end if;
  if not has_table_privilege('anon', 'public.limites_peticiones', 'select')
     and not has_table_privilege('authenticated', 'public.limites_peticiones', 'select')
     and not has_table_privilege('service_role', 'public.limites_peticiones', 'select') then v_n := v_n + 1; end if;
  r := r || case when v_n = 4 then 'OK   ' else 'FALLA' end || ' 6. permisos: solo service_role ejecuta; nadie lee la tabla (' || v_n || '/4)' || E'\n';

  -- 7. La tabla no guarda IPs en claro (el CHECK lo impide).
  begin
    insert into public.limites_peticiones (clave, cubeta, ventana_inicio, conteo) values ('10.0.0.1', 'x', now(), 1);
    r := r || 'FALLA 7. la tabla aceptó una IP en claro' || E'\n';
  exception when check_violation then
    r := r || 'OK    7. la tabla rechaza una IP en claro (solo HMAC de 64 hex)' || E'\n';
  end;

  -- 8. Tarea de limpieza programada (cada hora, borra lo de más de 1 día).
  r := r || case when (select count(*) from cron.job where jobname = 'limpiar-limites-peticiones'
                         and schedule = '17 * * * *' and active
                         and command like '%limites_peticiones where ventana_inicio < now() - interval ''1 day''%') = 1
             then 'OK   ' else 'FALLA' end || ' 8. pg_cron: limpieza cada hora de filas de más de 1 día' || E'\n';

  -- 9. service_role ya no tiene permisos sobre public.admins.
  r := r || case when not has_table_privilege('service_role', 'public.admins', 'select')
                  and not has_table_privilege('service_role', 'public.admins', 'insert')
                  and not has_table_privilege('service_role', 'public.admins', 'delete')
             then 'OK   ' else 'FALLA' end || ' 9. service_role sin permisos sobre public.admins' || E'\n';

  raise exception E'RESULTADO DE LAS PRUEBAS 0010 (todo se deshizo, no quedó ningún cambio):\n%', r;
end;
$$;

rollback;
