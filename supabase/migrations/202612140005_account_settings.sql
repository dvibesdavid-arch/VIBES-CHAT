-- Account privacy, cover photos, reports, and secure account deletion.

alter table public.profiles
  add column if not exists is_private boolean not null default false,
  add column if not exists cover_path text;

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-covers',
  'profile-covers',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists profile_covers_public_read on storage.objects;
create policy profile_covers_public_read
  on storage.objects for select
  using (bucket_id = 'profile-covers');

drop policy if exists profile_covers_insert_own on storage.objects;
create policy profile_covers_insert_own
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists profile_covers_update_own on storage.objects;
create policy profile_covers_update_own
  on storage.objects for update to authenticated
  using (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists profile_covers_delete_own on storage.objects;
create policy profile_covers_delete_own
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  delete from auth.users where id = current_user_id;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

drop policy if exists profiles_read_visible on public.profiles;
create policy profiles_read_visible
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (
      public.can_interact_with(id)
      and (
        is_private = false
        or (
          exists (
            select 1 from public.follows
            where follower_id = (select auth.uid()) and following_id = id
          )
          and exists (
            select 1 from public.follows
            where follower_id = id and following_id = (select auth.uid())
          )
        )
      )
    )
  );

alter table public.profiles
  add column if not exists message_access text not null default 'everyone'
  constraint profiles_message_access_check
  check (message_access in ('everyone', 'followers', 'nobody'));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (handle, display_name, bio, avatar_path, cover_path, is_private,
  message_access, updated_at) on public.profiles to authenticated;
