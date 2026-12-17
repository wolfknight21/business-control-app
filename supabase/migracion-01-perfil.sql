-- =====================================================================
-- Migración 01 · Foto de perfil por usuario
-- Pega este archivo en Supabase > SQL Editor y presiona "Run".
-- Se puede ejecutar más de una vez sin problema.
-- =====================================================================

alter table profiles add column if not exists avatar_url text not null default '';

-- Cada usuario puede cambiar su propio nombre y foto, pero no su rol ni su estado
create or replace function update_my_profile(p_full_name text, p_avatar_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_active_user() then raise exception 'Usuario sin acceso'; end if;
  update profiles
    set full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
        avatar_url = coalesce(p_avatar_url, avatar_url)
  where id = auth.uid();
end $$;

revoke execute on function update_my_profile(text, text) from public, anon;
grant execute on function update_my_profile(text, text) to authenticated;

-- Cualquier usuario activo puede subir fotos a la carpeta avatars/
drop policy if exists "avatars_write" on storage.objects;
create policy "avatars_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = 'avatars' and public.is_active_user());
