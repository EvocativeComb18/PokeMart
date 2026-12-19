-- 0015_is_admin_aal2.sql
-- Defensa en la base para la verificación en dos pasos (MFA) del panel.
-- Requiere 0001 (no depende de 0013 ni 0014).
-- ESCRITA Y PROBADA SOLO EN LA BASE LOCAL (Supabase CLI, ~/pokemart-local-test).
-- NO APLICADA en desarrollo ni en producción: esperar el visto bueno de Fernando.
--
-- ── Explicación sencilla ────────────────────────────────────────────────
-- is_admin() responde true SOLO si el usuario está en public.admins Y su
-- sesión escribió el código de 6 dígitos (el token dice aal = 'aal2').
-- Así, aunque el código de la tienda fallara, la base no deja actuar en el
-- panel a una sesión que solo puso la contraseña: las políticas de
-- productos, Storage y todas las funciones admin_* usan is_admin().
-- Misma firma, mismo security definer, mismo search_path vacío y los mismos
-- permisos (create or replace no los cambia).
--
-- ── ANTES DE APLICARLA (en cada ambiente) ──────────────────────────────
-- Cada admin debe tener YA un dispositivo registrado en /cuenta/seguridad.
-- Si no: is_admin() responde false a su sesión y el panel le da 404 hasta que
-- registre uno. Revisar con (solo lee):
--   select a.user_id,
--          exists (select 1 from auth.mfa_factors f
--                   where f.user_id = a.user_id and f.factor_type = 'totp'
--                     and f.status = 'verified') as tiene_dispositivo
--     from public.admins a;
-- La migración NO falla si falta (así se puede probar en una base local sin
-- dispositivos); solo avisa con WARNING.
--
-- ── Cómo deshacerla ─────────────────────────────────────────────────────
-- Volver a la versión de la 0001 (sin la condición del aal) con el mismo
-- create or replace.

begin;

create or replace function public.is_admin()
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
  )
  and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2';
$$;

comment on function public.is_admin() is
  'true solo si el usuario está en public.admins y su sesión es aal2 (verificación en dos pasos). 0015.';

-- Aviso (no detiene la migración) si algún admin todavía no tiene dispositivo.
do $$
declare
  v_sin integer;
begin
  select count(*) into v_sin
    from public.admins a
   where not exists (select 1 from auth.mfa_factors f
                      where f.user_id = a.user_id and f.factor_type = 'totp'
                        and f.status = 'verified');
  if v_sin > 0 then
    raise warning '0015: % admin(s) sin dispositivo de verificación: no podrán usar el panel hasta registrar uno en /cuenta/seguridad', v_sin;
  end if;
end;
$$;

commit;
