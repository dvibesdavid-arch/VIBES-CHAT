-- Reapply/profile-backfill migration for existing authenticated users.
-- This migration does not delete accounts or overwrite existing profiles.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text,
  display_name text,
  bio text not null default '',
  avatar_path text,
  cover_path text,
  is_private boolean not null default false,
  message_access text not null default 'everyone',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists avatar_path text,
  add column if not exists cover_path text,
  add column if not exists is_private boolean,
  add column if not exists message_access text,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

alter table public.profiles
  alter column bio set default '',
  alter column bio set not null,
  alter column is_private set default false,
  alter column is_private set not null,
  alter column message_access set default 'everyone',
  alter column message_access set not null,
  alter column created_at set default now(),
  alter column created_at set not null,
  alter column updated_at set default now(),
  alter column updated_at set not null;

alter table public.profiles
  alter column bio set default '',
  alter column is_private set default false,
  alter column message_access set default 'everyone';

update public.profiles
set
  bio = coalesce(bio, ''),
  is_private = coalesce(is_private, false),
  message_access = coalesce(message_access, 'everyone'),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now()),
  display_name = coalesce(nullif(btrim(display_name), ''), 'VIBE member');

insert into public.profiles (id, handle, display_name)
select
  users.id,
  left(regexp_replace(lower(coalesce(users.raw_user_meta_data ->> 'handle', '')), '[^a-z0-9_]', '', 'g'), 24),
  left(btrim(coalesce(users.raw_user_meta_data ->> 'display_name', users.email, 'VIBE member')), 50)
from auth.users users
left join public.profiles profiles on profiles.id = users.id
where profiles.id is null
on conflict (id) do nothing;

-- Replace malformed or missing handles only for backfilled profiles.
update public.profiles
set handle = 'user_' || substr(replace(id::text, '-', ''), 1, 18)
where handle is null
   or handle !~ '^[a-z0-9_]{3,24}$'
   or exists (
     select 1
     from public.profiles as duplicate
     where duplicate.handle = public.profiles.handle
       and duplicate.id <> public.profiles.id
   );

alter table public.profiles
  alter column handle set not null,
  alter column display_name set not null,
  alter column bio set not null,
  alter column is_private set not null,
  alter column message_access set not null;

create unique index if not exists profiles_handle_key on public.profiles (handle);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_handle_check' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_handle_check check (handle ~ '^[a-z0-9_]{3,24}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_display_name_check' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_display_name_check check (char_length(display_name) between 1 and 50);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_check' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_bio_check check (char_length(bio) <= 280);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_message_access_check' and conrelid = 'public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_message_access_check check (message_access in ('everyone', 'followers', 'nobody'));
  end if;
end;
$$;

alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_handle text := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
  requested_name text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  fallback_handle text := 'user_' || substr(replace(new.id::text, '-', ''), 1, 18);
begin
  if requested_handle !~ '^[a-z0-9_]{3,24}$'
     or exists (select 1 from public.profiles where handle = requested_handle)
  then
    requested_handle := fallback_handle;
  end if;
  if char_length(requested_name) not between 1 and 50 then
    requested_name := 'VIBE member';
  end if;

  insert into public.profiles (id, handle, display_name)
  values (new.id, requested_handle, requested_name)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.can_interact_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
  as $$
  select target_user_id <> (select auth.uid())
    and not exists (
      select 1
      from public.user_blocks as blocks
      where (blocks.blocker_id = (select auth.uid()) and blocks.blocked_id = target_user_id)
         or (blocks.blocker_id = target_user_id and blocks.blocked_id = (select auth.uid()))
    );
$$;

revoke all on function public.can_interact_with(uuid) from public, anon;
grant execute on function public.can_interact_with(uuid) to authenticated;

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

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (handle, display_name, bio, avatar_path, cover_path, is_private,
  message_access, updated_at) on public.profiles to authenticated;
