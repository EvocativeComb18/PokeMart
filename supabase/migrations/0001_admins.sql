-- 0001_admins.sql
-- Tabla de administradores y función is_admin().
-- Correr en el editor SQL del proyecto de DESARROLLO.

begin;

-- 1. Tabla: quién es admin. Solo guarda el id del usuario de Supabase Auth.
create table public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 2. RLS activo y SIN políticas: nadie con la clave anon o con sesión
--    normal puede leer, insertar, editar ni borrar filas.
alter table public.admins enable row level security;

-- 3. Sin permisos para los roles de la API (por si acaso quedara alguno).
revoke all on table public.admins from anon, authenticated;

-- 4. Función que responde "¿el usuario conectado es admin?".
--    security definer: corre con los permisos del dueño (postgres), así puede
--    leer admins aunque el usuario no tenga permiso sobre la tabla.
--    search_path = '': no busca objetos en ningún esquema implícito; todo va
--    con nombre completo (public.admins, auth.uid()).
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admins
    where user_id = (select auth.uid())
  );
$$;

-- 5. Permisos de la función: Postgres deja que CUALQUIERA ejecute funciones
--    nuevas (rol public). Se quita y solo se da a usuarios con sesión.
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 6. Los usuarios con sesión necesitan "entrar" al esquema public para
--    llamar la función. No da acceso a ninguna tabla.
grant usage on schema public to authenticated;

commit;
