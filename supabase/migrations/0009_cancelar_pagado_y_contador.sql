-- 0009_cancelar_pagado_y_contador.sql
-- Cancelar desde el panel un pedido YA PAGADO (devolviendo su stock) y
-- arreglar el contador "por enviar". Requiere 0001 a 0008.
-- ESCRITA, NO APLICADA: esperar la revisión de Fernando. Primero en DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- 1. admin_cancelar_pedido_pagado(pedido, motivo): para cuando Javi NO va a
--    enviar un pedido pagado (por ejemplo, el cliente se arrepintió o hubo
--    un problema) y lo reembolsa en el panel de Mercado Pago.
--    · Esta función NO devuelve dinero: el reembolso se hace en Mercado Pago.
--    · Solo pedidos 'pagado' (no enviados, no sin pagar, no ya cancelados).
--    · is_admin() por dentro (aunque alguien la llame a mano).
--    · Orden de bloqueo (igual que el resto de la base, ver 0006): PRIMERO el
--      pedido (for update) y DESPUÉS todos sus productos juntos, en orden por
--      id, en una sola pasada. Así no hay bloqueos cruzados con crear_pedido,
--      confirmar_pago, cancelar_pedido_pendiente ni liberar_pedidos_vencidos.
--    · Devuelve el stock exacto, deja el pedido 'cancelado' con fecha y el
--      motivo, y registra el evento 'pedido_cancelado' en pedidos_eventos
--      con un detalle FIJO (el motivo escrito por Javi no va al evento, para
--      que el historial nunca tenga datos personales).
--    Respuestas: cancelado | ya_cancelado | ya_enviado | no_pagado | no_existe
--    Errores: 'no_autorizado' (42501) y 'datos_invalidos' (P0001).
-- 2. admin_contadores: "por_enviar" ahora exige además mp_estado = 'approved'
--    (un pedido reembolsado y resuelto ya no cuenta como "por enviar").
-- 3. Correo "tu pago está en proceso": se manda UNA sola vez por pedido
--    cuando Mercado Pago dice que el pago se está procesando (processing /
--    in_process). Mismo mecanismo que los otros correos: reclamar (atómico)
--    -> enviar -> marcar o liberar. Solo service_role. Solo para pedidos sin
--    un cobro confirmado (sin mp_pago_id), pendientes o ya liberados.
--
-- Después de un reembolso, si Mercado Pago manda el aviso 'refunded' del
-- mismo cobro, confirmar_pago pone el pedido cancelado en revisión
-- (pago_revertido): es un aviso de que se reembolsó, Javi lo resuelve con
-- una nota.

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Columna y acción nuevas
-- ════════════════════════════════════════════════════════════════════════
alter table public.pedidos
  add column motivo_cancelacion text
    check (motivo_cancelacion is null or char_length(motivo_cancelacion) between 3 and 300);

comment on column public.pedidos.motivo_cancelacion is
  'Por qué el admin canceló un pedido pagado (texto de Javi; no va a los eventos ni a los registros).';

alter table public.pedidos_eventos
  drop constraint pedidos_eventos_accion_check,
  add constraint pedidos_eventos_accion_check
    check (accion in ('marcado_enviado', 'revision_resuelta', 'guia_corregida', 'pedido_cancelado'));

-- ════════════════════════════════════════════════════════════════════════
-- 2. admin_cancelar_pedido_pagado
-- ════════════════════════════════════════════════════════════════════════
create function public.admin_cancelar_pedido_pagado(p_pedido uuid, p_motivo text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
  v_motivo text := btrim(p_motivo);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_pedido is null or v_motivo is null or char_length(v_motivo) not between 3 and 300 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  -- 1. Primero el pedido.
  select * into v from public.pedidos where id = p_pedido for update;
  if not found then return 'no_existe'; end if;
  if v.estado = 'cancelado' then return 'ya_cancelado'; end if;
  if v.estado = 'enviado' then return 'ya_enviado'; end if;
  if v.estado <> 'pagado' then return 'no_pagado'; end if;

  -- 2. Después TODOS sus productos juntos, en orden por id (una sola pasada).
  perform 1
  from public.productos
  where id in (select i.producto_id from public.pedido_items as i where i.pedido_id = p_pedido)
  order by id
  for update;

  -- 3. Devolver el stock exacto (sumado por producto).
  update public.productos as p
     set cantidad = p.cantidad + s.total
    from (
      select i.producto_id, sum(i.cantidad)::integer as total
      from public.pedido_items as i
      where i.pedido_id = p_pedido
      group by i.producto_id
    ) as s
   where p.id = s.producto_id;

  -- 4. Pedido cancelado.
  update public.pedidos
     set estado = 'cancelado', cancelado_en = now(), motivo_cancelacion = v_motivo
   where id = p_pedido;

  -- 5. Evento con detalle FIJO (sin el motivo escrito, sin datos personales).
  insert into public.pedidos_eventos (pedido_id, admin_id, accion, detalle)
  values (p_pedido, (select auth.uid()), 'pedido_cancelado', 'cancelado por admin; stock devuelto');

  return 'cancelado';
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 3. admin_contadores: "por_enviar" exige pago aprobado
-- ════════════════════════════════════════════════════════════════════════
create or replace function public.admin_contadores()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pendientes_pago', (select count(*) from public.pedidos where estado = 'pendiente_pago'),
    'por_enviar', (select count(*) from public.pedidos
                    where estado = 'pagado' and not requiere_revision and mp_estado = 'approved'),
    'en_revision', (select count(*) from public.pedidos where requiere_revision),
    'enviados', (select count(*) from public.pedidos where estado = 'enviado'),
    'productos_publicados', (select count(*) from public.productos where activa),
    'productos_borrador', (select count(*) from public.productos where not activa)
  );
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 4. Correo "tu pago está en proceso" (solo service_role)
-- ════════════════════════════════════════════════════════════════════════
alter table public.pedidos
  add column correo_proceso_reclamado_en timestamptz,
  add column correo_proceso_enviado_en timestamptz;

comment on column public.pedidos.correo_proceso_enviado_en is
  'Cuándo se envió el correo "tu pago está en proceso" (una sola vez por pedido).';

create function public.reclamar_correo_proceso(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_proceso_reclamado_en = now()
   where id = p_pedido
     and estado in ('pendiente_pago', 'cancelado')
     and mp_pago_id is null
     and mp_estado in ('processing', 'in_process')
     and correo_proceso_enviado_en is null
     and (correo_proceso_reclamado_en is null
          or correo_proceso_reclamado_en < now() - interval '10 minutes');
  return found;
end;
$$;

create function public.marcar_correo_proceso_enviado(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_proceso_enviado_en = now(), correo_proceso_reclamado_en = null
   where id = p_pedido
     and correo_proceso_enviado_en is null
     and correo_proceso_reclamado_en is not null;
  return found;
end;
$$;

create function public.liberar_correo_proceso(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_proceso_reclamado_en = null
   where id = p_pedido
     and correo_proceso_enviado_en is null
     and correo_proceso_reclamado_en is not null;
  return found;
end;
$$;

revoke execute on function
  public.reclamar_correo_proceso(uuid),
  public.marcar_correo_proceso_enviado(uuid),
  public.liberar_correo_proceso(uuid)
  from public, anon, authenticated;
grant execute on function
  public.reclamar_correo_proceso(uuid),
  public.marcar_correo_proceso_enviado(uuid),
  public.liberar_correo_proceso(uuid)
  to service_role;

-- ════════════════════════════════════════════════════════════════════════
-- 5. Permisos: solo usuarios con sesión (la función revisa is_admin()).
-- ════════════════════════════════════════════════════════════════════════
revoke execute on function
  public.admin_cancelar_pedido_pagado(uuid, text),
  public.admin_contadores()
  from public, anon, service_role;
grant execute on function
  public.admin_cancelar_pedido_pagado(uuid, text),
  public.admin_contadores()
  to authenticated;

commit;
