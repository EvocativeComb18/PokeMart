-- 0002_productos.sql
-- Tabla de productos del catálogo, con RLS y permisos mínimos.
-- Requiere 0001_admins.sql (usa public.is_admin()).
-- Correr en el editor SQL del proyecto de DESARROLLO.

begin;

-- 1. Tabla de productos.
--    Los precios se guardan en centavos (entero) para evitar errores de
--    redondeo con decimales: $1,250.50 MXN = 125050.
create table public.productos (
  id              uuid primary key default gen_random_uuid(),

  -- Identificador para la URL (/catalogo/<slug>): solo minúsculas, números
  -- y guiones sueltos entre palabras. Ej.: "charizard-ex-obsidian-flames".
  slug            text not null unique
                  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),

  -- Tipo de producto: carta suelta o producto sellado (ETB, tin, bundle...).
  tipo            text not null
                  check (tipo in ('carta_suelta', 'producto_sellado')),

  nombre          text not null check (length(trim(nombre)) between 1 and 120),

  -- Nombre para buscar sin acentos ni mayúsculas ("Pokémon" -> "pokemon").
  -- Columna generada: Postgres la calcula solo al insertar o editar; nadie la
  -- escribe a mano. Sin extensiones (translate y lower vienen con Postgres).
  -- ⚠️ Debe coincidir con normalizarBusqueda() en src/lib/catalogo/busqueda.ts.
  nombre_busqueda text generated always as (
                    translate(
                      lower(nombre),
                      'áàâäãåéèêëíìîïóòôöõúùûüñçýÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇÝ',
                      'aaaaaaeeeeiiiiooooouuuuncyaaaaaaeeeeiiiiooooouuuuncy'
                    )
                  ) stored,

  -- Edición y rareza: texto libre por ahora (no hay lista cerrada).
  -- La rareza solo aplica a cartas sueltas (ver el CHECK de coherencia).
  edicion         text not null check (length(trim(edicion)) between 1 and 120),
  rareza          text check (rareza is null or length(trim(rareza)) between 1 and 60),

  -- Estado: de conservación para cartas sueltas, o 'Sellado' para productos
  -- sellados. Qué valor va con qué tipo lo decide el CHECK de coherencia.
  estado          text not null
                  check (estado in ('Mint', 'Near Mint', 'Excelente', 'Jugada', 'Sellado')),

  -- Idioma del producto: lista cerrada.
  idioma          text not null
                  check (idioma in ('Español', 'Inglés', 'Japonés', 'Otro')),

  precio_centavos integer not null check (precio_centavos > 0),
  cantidad        integer not null default 0 check (cantidad >= 0),
  descripcion     text not null default '',

  -- Rutas de las fotos. Por ahora, rutas locales dentro de public/productos/
  -- (ej. "/productos/etb-gardevoir.jpg"). Supabase Storage, en otro paso.
  fotos           text[] not null default '{}',

  -- Solo los productos activos se muestran al público. Por defecto uno
  -- nuevo queda oculto hasta que el admin lo active.
  activa          boolean not null default false,

  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Coherencia entre columnas:
  -- - producto sellado: estado 'Sellado' y sin rareza.
  -- - carta suelta: uno de los cuatro estados de conservación y con rareza.
  constraint productos_tipo_coherente check (
    (tipo = 'producto_sellado' and estado = 'Sellado' and rareza is null)
    or
    (tipo = 'carta_suelta'
      and estado in ('Mint', 'Near Mint', 'Excelente', 'Jugada')
      and rareza is not null)
  )
);

-- Índice para el orden por defecto del catálogo (más recientes, solo activas).
create index productos_activas_recientes_idx
  on public.productos (created_at desc)
  where activa;

-- 2. Trigger: actualiza updated_at cada vez que se edita una fila.
--    search_path = '': la función no busca objetos en esquemas implícitos
--    (now() viene de pg_catalog, que siempre está disponible).
create function public.productos_actualizar_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger productos_updated_at
  before update on public.productos
  for each row
  execute function public.productos_actualizar_updated_at();

-- 3. RLS activo: sin una política que lo permita, nadie puede hacer nada.
alter table public.productos enable row level security;

-- 3a. Lectura pública: visitantes (anon) y usuarios con sesión ven SOLO las
--     productos activos. Esta política no llama is_admin(): anon no tiene
--     permiso para ejecutarla (se le quitó en 0001).
create policy productos_lectura_publica
  on public.productos
  for select
  to anon, authenticated
  using (activa);

-- 3b. El admin ve también las inactivas. Solo para authenticated.
--     (select ...) hace que Postgres evalúe is_admin() una vez por consulta
--     y no una vez por fila.
create policy productos_lectura_admin
  on public.productos
  for select
  to authenticated
  using ((select public.is_admin()));

-- 3c. Insertar: solo admin. WITH CHECK revisa la fila nueva.
create policy productos_insertar_admin
  on public.productos
  for insert
  to authenticated
  with check ((select public.is_admin()));

-- 3d. Editar: solo admin. USING decide qué filas puede tocar y WITH CHECK
--     revisa cómo quedan después del cambio.
create policy productos_editar_admin
  on public.productos
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- 3e. Borrar: solo admin.
create policy productos_borrar_admin
  on public.productos
  for delete
  to authenticated
  using ((select public.is_admin()));

-- 4. Permisos mínimos y explícitos (este proyecto no los da en automático).
--    Primero se quita todo por si acaso, luego se da solo lo necesario.
--    Los permisos dicen QUÉ operación se puede intentar; RLS decide sobre
--    QUÉ filas.
revoke all on table public.productos from anon, authenticated;

-- Visitantes: entrar al esquema y leer (RLS limita a productos activos).
grant usage on schema public to anon;
grant select on table public.productos to anon;

-- Usuarios con sesión: leer y, si son admin (RLS), crear, editar y borrar.
grant select, insert, update, delete on table public.productos to authenticated;

commit;
