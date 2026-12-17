-- 0012_permisos_y_politicas.sql
-- Dos avisos del asesor de Supabase (Advisors). Requiere 0001 a 0011.
-- ESCRITA, NO APLICADA: esperar la revisión de Fernando. Primero en DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- 1. rls_auto_enable(): la CREA SUPABASE (no nuestras migraciones) cuando el
--    proyecto tiene activada la opción de activar RLS solo en tablas nuevas;
--    la usa el disparador de eventos "ensure_rls". Es security definer y
--    cualquiera (anon incluido) la podía ejecutar por /rest/v1/rpc. Se quita
--    el permiso de ejecutar a public, anon y authenticated. El disparador de
--    eventos sigue funcionando: Postgres no revisa ese permiso al disparar.
--    Si el proyecto no tiene la función (por ejemplo, uno creado sin esa
--    opción), no se hace nada.
-- 2. Lectura de productos: antes había DOS políticas de lectura para el rol
--    authenticated (productos_lectura_publica: activa; productos_lectura_admin:
--    is_admin()), y Postgres evalúa las dos en cada consulta. Ahora hay UNA
--    por rol:
--      anon           -> activa
--      authenticated  -> activa or (select public.is_admin())
--    El "(select ...)" hace que is_admin() se calcule una vez por consulta y
--    no una vez por fila.
--    ¿Por qué no UNA sola para los dos roles? anon no tiene permiso de
--    ejecutar is_admin() (0001) y Postgres revisa ese permiso al preparar la
--    consulta, aunque la fila ya sea activa: una política compartida rompería
--    el catálogo público o obligaría a darle a anon permiso sobre is_admin().
--    Resultado igual al de antes: anon y usuarios sin rol admin ven solo
--    productos activos; el admin ve todos (también los borradores).

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. rls_auto_enable: sin permiso de ejecutar para la API
-- ════════════════════════════════════════════════════════════════════════
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Una política de lectura de productos por rol
-- ════════════════════════════════════════════════════════════════════════
drop policy productos_lectura_publica on public.productos;
drop policy productos_lectura_admin on public.productos;

create policy productos_lectura_anon
  on public.productos
  for select
  to anon
  using (activa);

create policy productos_lectura_autenticado
  on public.productos
  for select
  to authenticated
  using (activa or (select public.is_admin()));

commit;
