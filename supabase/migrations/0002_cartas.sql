-- 0002_cartas.sql
-- Tabla de cartas del catálogo, con RLS y permisos mínimos.
-- Requiere 0001_admins.sql (usa public.is_admin()).
-- Correr en el editor SQL del proyecto de DESARROLLO.

begin;

-- 1. Tabla de cartas.
--    Los precios se guardan en centavos (entero) para evitar errores de
--    redondeo con decimales: $1,250.50 MXN = 125050.
create table public.cartas (
  id              uuid primary key default gen_random_uuid(),

  -- Identificador para la URL (/catalogo/<slug>): solo minúsculas, números
  -- y guiones sueltos entre palabras. Ej.: "charizard-ex-obsidian-flames".
  slug            text not null unique
                  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),

  nombre          text not null check (length(trim(nombre)) between 1 and 120),

  -- Edición y rareza: texto libre por ahora (no hay lista cerrada).
  edicion         text not null check (length(trim(edicion)) between 1 and 120),
  rareza          text not null check (length(trim(rareza)) between 1 and 60),

  -- Estado de conservación: lista cerrada.
  estado          text not null
                  check (estado in ('Mint', 'Near Mint', 'Excelente', 'Jugada')),

  -- Idioma de la carta: lista cerrada.
  idioma          text not null
                  check (idioma in ('Español', 'Inglés', 'Japonés', 'Otro')),

  precio_centavos integer not null check (precio_centavos > 0),
  cantidad        integer not null default 0 check (cantidad >= 0),
  descripcion     text not null default '',

  -- Rutas o URLs de las fotos (Supabase Storage se conecta en otro paso).
  fotos           text[] not null default '{}',

  -- Solo las cartas activas se muestran al público. Por defecto una carta
  -- nueva queda oculta hasta que el admin la active.
  activa          boolean not null default false,

  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Índice para el orden por defecto del catálogo (más recientes, solo activas).
create index cartas_activas_recientes_idx
  on public.cartas (created_at desc)
  where activa;

-- 2. Trigger: actualiza updated_at cada vez que se edita una fila.
--    search_path = '': la función no busca objetos en esquemas implícitos
--    (now() viene de pg_catalog, que siempre está disponible).
create function public.cartas_actualizar_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger cartas_updated_at
  before update on public.cartas
  for each row
  execute function public.cartas_actualizar_updated_at();

-- 3. RLS activo: sin una política que lo permita, nadie puede hacer nada.
alter table public.cartas enable row level security;

-- 3a. Lectura pública: visitantes (anon) y usuarios con sesión ven SOLO las
--     cartas activas. Esta política no llama is_admin(): anon no tiene
--     permiso para ejecutarla (se le quitó en 0001).
create policy cartas_lectura_publica
  on public.cartas
  for select
  to anon, authenticated
  using (activa);

-- 3b. El admin ve también las inactivas. Solo para authenticated.
--     (select ...) hace que Postgres evalúe is_admin() una vez por consulta
--     y no una vez por fila.
create policy cartas_lectura_admin
  on public.cartas
  for select
  to authenticated
  using ((select public.is_admin()));

-- 3c. Insertar: solo admin. WITH CHECK revisa la fila nueva.
create policy cartas_insertar_admin
  on public.cartas
  for insert
  to authenticated
  with check ((select public.is_admin()));

-- 3d. Editar: solo admin. USING decide qué filas puede tocar y WITH CHECK
--     revisa cómo quedan después del cambio.
create policy cartas_editar_admin
  on public.cartas
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- 3e. Borrar: solo admin.
create policy cartas_borrar_admin
  on public.cartas
  for delete
  to authenticated
  using ((select public.is_admin()));

-- 4. Permisos mínimos y explícitos (este proyecto no los da en automático).
--    Primero se quita todo por si acaso, luego se da solo lo necesario.
--    Los permisos dicen QUÉ operación se puede intentar; RLS decide sobre
--    QUÉ filas.
revoke all on table public.cartas from anon, authenticated;

-- Visitantes: entrar al esquema y leer (RLS limita a cartas activas).
grant usage on schema public to anon;
grant select on table public.cartas to anon;

-- Usuarios con sesión: leer y, si son admin (RLS), crear, editar y borrar.
grant select, insert, update, delete on table public.cartas to authenticated;

commit;
