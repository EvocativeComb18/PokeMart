-- 0008_admin_pedidos_fotos.sql
-- Panel de admin, ETAPA B: fotos en Storage, marcar enviado, resolver
-- revisión, historial de acciones, contadores y reclamo del correo de envío.
-- Requiere 0001 a 0007. ESCRITA, NO APLICADA: esperar el visto bueno de
-- Fernando. Correr primero en el proyecto de DESARROLLO.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- 1. Fotos: un "bucket" de Supabase Storage llamado productos. Cualquiera
--    puede VER una foto si tiene su URL (el catálogo es público), pero solo
--    un admin puede subir, cambiar o borrar, y solo un admin puede LISTAR
--    los archivos. Máximo 5 MB; solo JPG, PNG, WebP o AVIF (nunca SVG).
-- 2. Pedidos: nadie puede escribir directo en pedidos (igual que hoy). Las
--    acciones del panel son funciones que:
--      - revisan is_admin() POR DENTRO (aunque alguien las llame a mano),
--      - bloquean el pedido (for update) para no chocar con confirmar_pago,
--      - no tocan productos (no cambian el orden de bloqueo de la 0006),
--      - dejan un registro en pedidos_eventos (quién, qué y cuándo).
--    · admin_marcar_enviado(pedido, paqueteria, guia): solo de 'pagado'
--      (sin revisión pendiente y con el pago aprobado: mp_estado =
--      'approved') a 'enviado'. Un pago reembolsado o con contracargo NO se
--      envía aunque se haya resuelto su revisión. La guía se escribe a mano.
--    · admin_resolver_revision(pedido, nota): quita requiere_revision y
--      guarda la nota, quién y cuándo. El motivo original queda en el evento.
--    · admin_corregir_guia(pedido, paqueteria, guia): corrige paquetería y
--      guía de un pedido YA enviado (por si Javi se equivocó al escribirla).
--    · admin_contadores(): números para el inicio del panel.
-- 3. Correo "tu pedido va en camino": columnas y funciones para reclamarlo
--    una sola vez (igual que el correo de pago, 0005/0007). Solo service_role.
-- 4. Ajustes a funciones existentes para que "resolver revisión" no abra
--    huecos:
--    · reclamar_correo_pago (0007) exige además mp_estado = 'approved': un
--      pago revertido nunca recibe "recibimos tu pago".
--    · confirmar_pago (0004): el MISMO aviso de reembolso o contracargo
--      repetido ya no vuelve a abrir una revisión que Javi resolvió.
--
-- Qué NO hace: no envía correos ni sube fotos (eso es código, después).

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Fotos en Supabase Storage
-- ════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Lectura pública: por la URL pública del bucket (no necesita política).
-- Listar, subir, cambiar y borrar: solo admin. Sin política para anon.
create policy productos_fotos_admin_ver
  on storage.objects for select to authenticated
  using (bucket_id = 'productos' and (select public.is_admin()));

create policy productos_fotos_admin_subir
  on storage.objects for insert to authenticated
  with check (bucket_id = 'productos' and (select public.is_admin()));

create policy productos_fotos_admin_cambiar
  on storage.objects for update to authenticated
  using (bucket_id = 'productos' and (select public.is_admin()))
  with check (bucket_id = 'productos' and (select public.is_admin()));

create policy productos_fotos_admin_borrar
  on storage.objects for delete to authenticated
  using (bucket_id = 'productos' and (select public.is_admin()));

-- ════════════════════════════════════════════════════════════════════════
-- 2. Columnas nuevas en pedidos
-- ════════════════════════════════════════════════════════════════════════
alter table public.pedidos
  add column paqueteria text
    check (paqueteria is null or paqueteria ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 .&-]{1,59}$'),
  add column guia text
    check (guia is null or guia ~ '^[A-Za-z0-9][A-Za-z0-9 -]{2,59}$'),
  add column revision_resuelta_en timestamptz,
  add column revision_resuelta_por uuid,
  add column nota_revision text
    check (nota_revision is null or char_length(nota_revision) between 3 and 300),
  add column correo_envio_reclamado_en timestamptz,
  add column correo_envio_enviado_en timestamptz;

alter table public.pedidos
  -- Paquetería y guía solo en pedidos enviados.
  add constraint pedidos_guia_solo_enviado
    check ((paqueteria is null and guia is null) or estado = 'enviado'),
  -- El correo de envío solo puede constar como enviado si el pedido se envió.
  add constraint pedidos_correo_envio_tras_enviar
    check (correo_envio_enviado_en is null or enviado_en is not null);

comment on column public.pedidos.paqueteria is 'Paquetería del envío (escrita a mano por el admin).';
comment on column public.pedidos.guia is 'Número de guía del envío (escrito a mano por el admin).';
comment on column public.pedidos.nota_revision is 'Nota del admin al resolver la revisión.';

-- ════════════════════════════════════════════════════════════════════════
-- 3. Historial de acciones de admin
-- ════════════════════════════════════════════════════════════════════════
create table public.pedidos_eventos (
  id         bigint generated always as identity primary key,
  pedido_id  uuid not null references public.pedidos (id) on delete restrict,
  admin_id   uuid not null,
  accion     text not null check (accion in ('marcado_enviado', 'revision_resuelta', 'guia_corregida')),
  -- Texto corto SIN datos personales (motivo de revisión, paquetería...).
  detalle    text not null default '' check (char_length(detalle) <= 300),
  creado_en  timestamptz not null default now()
);

create index pedidos_eventos_pedido_idx on public.pedidos_eventos (pedido_id, creado_en);

alter table public.pedidos_eventos enable row level security;

-- Solo admins leen. Nadie escribe directo: solo las funciones de abajo.
create policy pedidos_eventos_lectura_admin
  on public.pedidos_eventos for select to authenticated
  using ((select public.is_admin()));

revoke all on table public.pedidos_eventos from anon, authenticated, service_role;
grant select on table public.pedidos_eventos to authenticated;

-- ════════════════════════════════════════════════════════════════════════
-- 4. Funciones del panel (security definer + is_admin() por dentro)
-- ════════════════════════════════════════════════════════════════════════
-- Respuestas de admin_marcar_enviado:
--   enviado | ya_enviado | no_pagado | en_revision | pago_no_aprobado | no_existe
-- Errores: 'no_autorizado' (42501) y 'datos_invalidos' (P0001).
create function public.admin_marcar_enviado(p_pedido uuid, p_paqueteria text, p_guia text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
  v_paq text := btrim(p_paqueteria);
  v_guia text := btrim(p_guia);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_pedido is null
     or v_paq is null or v_paq !~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 .&-]{1,59}$'
     or v_guia is null or v_guia !~ '^[A-Za-z0-9][A-Za-z0-9 -]{2,59}$' then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  select * into v from public.pedidos where id = p_pedido for update;
  if not found then return 'no_existe'; end if;
  if v.estado = 'enviado' then return 'ya_enviado'; end if;
  if v.estado <> 'pagado' then return 'no_pagado'; end if;
  if v.requiere_revision then return 'en_revision'; end if;
  -- Reembolsado o con contracargo (aunque se haya resuelto la revisión).
  if v.mp_estado is distinct from 'approved' then return 'pago_no_aprobado'; end if;

  update public.pedidos
     set estado = 'enviado', enviado_en = now(), paqueteria = v_paq, guia = v_guia
   where id = p_pedido;

  insert into public.pedidos_eventos (pedido_id, admin_id, accion, detalle)
  values (p_pedido, (select auth.uid()), 'marcado_enviado', left(v_paq, 60));

  return 'enviado';
end;
$$;

-- Respuestas de admin_resolver_revision: resuelto | sin_revision | no_existe
-- Errores: 'no_autorizado' (42501) y 'datos_invalidos' (P0001).
create function public.admin_resolver_revision(p_pedido uuid, p_nota text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
  v_nota text := btrim(p_nota);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_pedido is null or v_nota is null or char_length(v_nota) not between 3 and 300 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  select * into v from public.pedidos where id = p_pedido for update;
  if not found then return 'no_existe'; end if;
  if not v.requiere_revision then return 'sin_revision'; end if;

  update public.pedidos
     set requiere_revision = false,
         revision_resuelta_en = now(),
         revision_resuelta_por = (select auth.uid()),
         nota_revision = v_nota
   where id = p_pedido;

  -- El motivo original (sin datos personales: códigos e ids de Mercado Pago).
  insert into public.pedidos_eventos (pedido_id, admin_id, accion, detalle)
  values (p_pedido, (select auth.uid()), 'revision_resuelta', left(coalesce(v.motivo_revision, ''), 300));

  return 'resuelto';
end;
$$;

-- Corrige paquetería y guía de un pedido YA enviado. Mismos formatos que
-- admin_marcar_enviado. Respuestas: corregida | sin_cambios | no_enviado | no_existe
-- Errores: 'no_autorizado' (42501) y 'datos_invalidos' (P0001).
create function public.admin_corregir_guia(p_pedido uuid, p_paqueteria text, p_guia text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
  v_paq text := btrim(p_paqueteria);
  v_guia text := btrim(p_guia);
begin
  if not coalesce(public.is_admin(), false) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_pedido is null
     or v_paq is null or v_paq !~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 .&-]{1,59}$'
     or v_guia is null or v_guia !~ '^[A-Za-z0-9][A-Za-z0-9 -]{2,59}$' then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  select * into v from public.pedidos where id = p_pedido for update;
  if not found then return 'no_existe'; end if;
  if v.estado <> 'enviado' then return 'no_enviado'; end if;
  if v.paqueteria is not distinct from v_paq and v.guia is not distinct from v_guia then
    return 'sin_cambios';
  end if;

  update public.pedidos set paqueteria = v_paq, guia = v_guia where id = p_pedido;

  insert into public.pedidos_eventos (pedido_id, admin_id, accion, detalle)
  values (p_pedido, (select auth.uid()), 'guia_corregida', left(v_paq, 60));

  return 'corregida';
end;
$$;

-- Números para el inicio del panel. Solo admin.
create function public.admin_contadores()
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
    'por_enviar', (select count(*) from public.pedidos where estado = 'pagado' and not requiere_revision),
    'en_revision', (select count(*) from public.pedidos where requiere_revision),
    'enviados', (select count(*) from public.pedidos where estado = 'enviado'),
    'productos_publicados', (select count(*) from public.productos where activa),
    'productos_borrador', (select count(*) from public.productos where not activa)
  );
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 5. Correo "tu pedido va en camino" (igual que el de pago; solo service_role)
-- ════════════════════════════════════════════════════════════════════════
create function public.reclamar_correo_envio(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_envio_reclamado_en = now()
   where id = p_pedido
     and estado = 'enviado'
     and not requiere_revision
     and correo_envio_enviado_en is null
     and (correo_envio_reclamado_en is null
          or correo_envio_reclamado_en < now() - interval '10 minutes');
  return found;
end;
$$;

create function public.marcar_correo_envio_enviado(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_envio_enviado_en = now(), correo_envio_reclamado_en = null
   where id = p_pedido
     and correo_envio_enviado_en is null
     and correo_envio_reclamado_en is not null;
  return found;
end;
$$;

create function public.liberar_correo_envio(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_envio_reclamado_en = null
   where id = p_pedido
     and correo_envio_enviado_en is null
     and correo_envio_reclamado_en is not null;
  return found;
end;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 6. Ajustes a funciones existentes (mismas firmas y permisos)
-- ════════════════════════════════════════════════════════════════════════
-- 6a. reclamar_correo_pago (0007) + mp_estado = 'approved'.
create or replace function public.reclamar_correo_pago(p_pedido uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pedidos
     set correo_pago_reclamado_en = now()
   where id = p_pedido
     and estado = 'pagado'
     and not requiere_revision
     and mp_estado = 'approved'
     and correo_pago_enviado_en is null
     and (correo_pago_reclamado_en is null
          or correo_pago_reclamado_en < now() - interval '10 minutes');
  return found;
end;
$$;

-- 6b. confirmar_pago: copia EXACTA de 0004 salvo la condición marcada "0008"
--     en la rama de reversos.
create or replace function public.confirmar_pago(
  p_pedido          uuid,
  p_pago_id         text,
  p_estado_mp       text,
  p_monto_centavos  bigint,
  p_moneda          text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.pedidos%rowtype;
begin
  if p_pago_id is null or p_pago_id !~ '^[A-Za-z0-9_-]{1,64}$'
     or p_estado_mp is null or char_length(p_estado_mp) not between 1 and 40 then
    raise exception 'datos_invalidos' using errcode = 'P0001';
  end if;

  -- Bloquea el pedido: dos avisos al mismo tiempo se atienden uno por uno.
  select * into v
  from public.pedidos
  where id = p_pedido
  for update;

  if not found then
    return 'pedido_no_existe';
  end if;

  -- 0. NUEVO: el pedido tiene registrada otra orden. No se toca nada.
  if v.mp_orden_id is not null and v.mp_orden_id <> p_pago_id then
    return 'orden_distinta';
  end if;

  -- 1. Este mismo cobro ya confirmó el pedido.
  if v.mp_pago_id = p_pago_id then
    -- 1a. NUEVO: el cobro se revirtió (reembolso total o parcial, o
    --     contracargo). No cambia el estado del pedido (puede que ya se haya
    --     enviado): queda para que Javi lo revise. Idempotente: el mismo
    --     aviso repetido no vuelve a escribir.
    if p_estado_mp in ('refunded', 'partially_refunded', 'charged_back') then
      -- 0008: ya no se compara requiere_revision. Así, si Javi resolvió la
      -- revisión, el MISMO aviso repetido no la vuelve a abrir; un reverso
      -- distinto (otro estado) sí.
      if v.mp_estado is distinct from p_estado_mp
         or v.motivo_revision is distinct from 'pago_revertido: ' || p_estado_mp then
        update public.pedidos
           set requiere_revision = true,
               mp_estado = p_estado_mp,
               motivo_revision = 'pago_revertido: ' || p_estado_mp
         where id = p_pedido;
      end if;
      return 'pago_revertido';
    end if;
    -- 1b. Cualquier otro aviso del mismo cobro: no hay nada que hacer.
    return 'ya_pagado';
  end if;

  -- 2. Cobro no aprobado (pendiente, en proceso, rechazado...): solo se anota
  --    el último estado visto si el pedido sigue pendiente.
  if p_estado_mp <> 'approved' then
    if v.estado = 'pendiente_pago' and v.mp_estado is distinct from p_estado_mp then
      update public.pedidos set mp_estado = p_estado_mp where id = p_pedido;
    end if;
    return 'no_aprobado';
  end if;

  -- 3. Aprobado, pero sin moneda, con otra moneda u otro monto: NO se marca
  --    pagado; queda para revisión.
  if p_moneda is distinct from 'MXN' or p_monto_centavos is distinct from v.total_centavos then
    update public.pedidos
       set requiere_revision = true,
           motivo_revision = 'monto_distinto: pago ' || p_pago_id
     where id = p_pedido
       and motivo_revision is distinct from 'monto_distinto: pago ' || p_pago_id;
    return 'monto_distinto';
  end if;

  -- 4. El pedido ya estaba pagado con OTRO cobro aprobado (doble cobro).
  if v.estado in ('pagado', 'enviado') then
    update public.pedidos
       set requiere_revision = true,
           motivo_revision = 'pago_duplicado: pago ' || p_pago_id
     where id = p_pedido
       and motivo_revision is distinct from 'pago_duplicado: pago ' || p_pago_id;
    return 'pago_duplicado';
  end if;

  -- 5. Caso normal: pendiente -> pagado (aunque haya pasado la hora de
  --    vencimiento, mientras no se haya liberado, el stock sigue apartado).
  if v.estado = 'pendiente_pago' then
    update public.pedidos
       set estado = 'pagado', pagado_en = now(),
           mp_pago_id = p_pago_id, mp_estado = 'approved'
     where id = p_pedido;
    return 'pagado';
  end if;

  -- 6. El pedido ya se había cancelado por vencimiento: se intenta volver a
  --    apartar el stock. Si no alcanza, queda para revisión (reembolso).
  if public.pedido_reapartar_stock(p_pedido) then
    update public.pedidos
       set estado = 'pagado', pagado_en = now(),
           mp_pago_id = p_pago_id, mp_estado = 'approved'
     where id = p_pedido;
    return 'pagado_tras_vencer';
  end if;

  update public.pedidos
     set requiere_revision = true,
         mp_estado = 'approved',
         motivo_revision = 'pagado_sin_stock: pago ' || p_pago_id
   where id = p_pedido
     and motivo_revision is distinct from 'pagado_sin_stock: pago ' || p_pago_id;
  return 'pagado_sin_stock';
end;
$$;



-- ════════════════════════════════════════════════════════════════════════
-- 7. Permisos
-- ════════════════════════════════════════════════════════════════════════
-- Funciones del panel: usuarios con sesión (la función revisa is_admin()).
revoke execute on function
  public.admin_marcar_enviado(uuid, text, text),
  public.admin_resolver_revision(uuid, text),
  public.admin_corregir_guia(uuid, text, text),
  public.admin_contadores()
  from public, anon, service_role;
grant execute on function
  public.admin_marcar_enviado(uuid, text, text),
  public.admin_resolver_revision(uuid, text),
  public.admin_corregir_guia(uuid, text, text),
  public.admin_contadores()
  to authenticated;

-- create or replace conserva los permisos de reclamar_correo_pago y
-- confirmar_pago; se repiten por claridad (solo service_role).
revoke execute on function
  public.reclamar_correo_pago(uuid),
  public.confirmar_pago(uuid, text, text, bigint, text)
  from public, anon, authenticated;
grant execute on function
  public.reclamar_correo_pago(uuid),
  public.confirmar_pago(uuid, text, text, bigint, text)
  to service_role;

-- Correo de envío: solo el servidor (service_role).
revoke execute on function
  public.reclamar_correo_envio(uuid),
  public.marcar_correo_envio_enviado(uuid),
  public.liberar_correo_envio(uuid)
  from public, anon, authenticated;
grant execute on function
  public.reclamar_correo_envio(uuid),
  public.marcar_correo_envio_enviado(uuid),
  public.liberar_correo_envio(uuid)
  to service_role;

commit;
