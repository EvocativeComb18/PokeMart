-- 0006_liberar_vencidos_orden_y_cron.sql
-- Liberación de pedidos vencidos: sin bloqueos cruzados y cada 5 minutos.
-- Requiere 0003, 0004 y 0005. ESPERANDO REVISIÓN DE FERNANDO: NO CORRER AÚN.
-- Correr primero en el proyecto de DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- Problema 1 (bloqueo cruzado, "deadlock"):
--   Cuando dos operaciones quieren cambiar el stock de los mismos productos,
--   cada una "toma" (bloquea) las filas de productos que va a cambiar. Si una
--   toma A y luego quiere B, y la otra tomó B y luego quiere A, se esperan
--   para siempre; Postgres lo detecta y cancela una ("intenta de nuevo").
--   Para que no pase, TODAS deben tomar los productos en el MISMO orden
--   (por id, de menor a mayor). crear_pedido, cancelar_pedido_pendiente y
--   confirmar_pago ya lo hacen. liberar_pedidos_vencidos no: recorría los
--   pedidos vencidos uno por uno y, dentro de cada uno, ordenaba sus
--   productos; pero con dos pedidos vencidos podía tomar el producto B (del
--   primer pedido) antes que el A (del segundo).
--   Ejemplo: pedido 1 vencido con Lugia (id "b..."), pedido 2 vencido con
--   Pikachu (id "a..."). liberar toma b y luego a; al mismo tiempo alguien
--   compra Pikachu y Lugia y crear_pedido toma a y luego b. Bloqueo cruzado.
--
-- Arreglo: liberar_pedidos_vencidos ahora trabaja en tres pasos:
--   1. Toma TODOS los pedidos vencidos de una vez (hasta 100; si otra
--      llamada ya tomó alguno, se lo salta, igual que antes).
--   2. Toma TODOS los productos de esos pedidos juntos, en orden por id.
--   3. Devuelve el stock (sumado por producto) y marca los pedidos como
--      cancelados.
--   Así toda la base sigue una sola regla: primero el pedido, después los
--   productos en orden por id, todos en una sola pasada.
--   La función mantiene su nombre, sus parámetros (ninguno), su respuesta
--   (cuántos pedidos liberó) y sus permisos (solo service_role).
--
-- Problema 2 (liberación perezosa):
--   Hoy los pedidos vencidos solo se liberan cuando alguien crea un pedido,
--   llega un aviso de Mercado Pago o se abre la página de resultado. Si nadie
--   compra, el catálogo puede mostrar "Agotado" un rato de más.
-- Arreglo: pg_cron (extensión incluida en Supabase) corre
--   liberar_pedidos_vencidos() cada 5 minutos, dentro de la base. La
--   liberación perezosa del código se queda como respaldo.
--
-- Si se quiere quitar la tarea programada:
--   select cron.unschedule('liberar-pedidos-vencidos');

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. liberar_pedidos_vencidos con un solo orden de bloqueo
-- ════════════════════════════════════════════════════════════════════════
create or replace function public.liberar_pedidos_vencidos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  -- 1. Tomar los pedidos vencidos (los que otra llamada ya tomó se saltan).
  select coalesce(array_agg(t.id), '{}')
    into v_ids
  from (
    select id
    from public.pedidos
    where estado = 'pendiente_pago'
      and vence_en < now()
    order by vence_en
    limit 100
    for update skip locked
  ) as t;

  if cardinality(v_ids) = 0 then
    return 0;
  end if;

  -- 2. Tomar TODOS sus productos juntos, en orden por id (el mismo orden que
  --    crear_pedido, cancelar_pedido_pendiente y confirmar_pago).
  perform 1
  from public.productos
  where id in (select i.producto_id from public.pedido_items as i where i.pedido_id = any (v_ids))
  order by id
  for update;

  -- 3. Devolver el stock (ya bloqueado), sumado por producto.
  update public.productos as p
     set cantidad = p.cantidad + s.total
    from (
      select i.producto_id, sum(i.cantidad)::integer as total
      from public.pedido_items as i
      where i.pedido_id = any (v_ids)
      group by i.producto_id
    ) as s
   where p.id = s.producto_id;

  -- 4. Marcar los pedidos como cancelados.
  update public.pedidos
     set estado = 'cancelado', cancelado_en = now()
   where id = any (v_ids);

  return cardinality(v_ids);
end;
$$;

comment on function public.liberar_pedidos_vencidos() is
  'Cancela hasta 100 pedidos vencidos y devuelve su stock. Bloquea primero los pedidos y luego todos sus productos en orden por id.';

-- `create or replace` conserva los permisos; se repiten por claridad.
revoke execute on function public.liberar_pedidos_vencidos() from public, anon, authenticated;
grant execute on function public.liberar_pedidos_vencidos() to service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 2. pg_cron: liberar cada 5 minutos
-- ════════════════════════════════════════════════════════════════════════
-- Forma que indica la documentación de Supabase para activar pg_cron.
create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- Si ya existía una tarea con este nombre, se reemplaza (no se duplica).
select cron.unschedule(jobid)
from cron.job
where jobname = 'liberar-pedidos-vencidos';

select cron.schedule(
  'liberar-pedidos-vencidos',
  '*/5 * * * *',
  'select public.liberar_pedidos_vencidos();'
);

commit;
