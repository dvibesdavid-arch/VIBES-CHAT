-- Repair missing profiles without changing existing authenticated accounts or profile rows.
-- Existing profiles are never updated or duplicated.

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
  add column if not exists handle text,
  add column if not exists display_name text,
  add column if not exists bio text,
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

update public.profiles
set
  bio = coalesce(bio, ''),
  is_private = coalesce(is_private, false),
  message_access = coalesce(message_access, 'everyone'),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now()),
  display_name = coalesce(nullif(btrim(display_name), ''), 'VIBE member');

-- Create missing profiles for all real existing auth users. Existing profile rows are untouched.
do $$
declare
  auth_user record;
  candidate_handle text;
  fallback_handle text;
  display_name text;
begin
  for auth_user in
    select id, email, raw_user_meta_data
    from auth.users
  loop
    if not exists (select 1 from public.profiles where id = auth_user.id) then
      candidate_handle := lower(coalesce(auth_user.raw_user_meta_data ->> 'handle', ''));
      if candidate_handle !~ '^[a-z0-9_]{3,24}$'
         or exists (select 1 from public.profiles where handle = candidate_handle)
      then
        candidate_handle := null;
      end if;

      if candidate_handle is null then
        fallback_handle := 'u_' || substr(replace(auth_user.id::text, '-', ''), 1, 20);
        candidate_handle := fallback_handle;
        if exists (select 1 from public.profiles where handle = candidate_handle) then
          candidate_handle := 'u_' || substr(replace(auth_user.id::text, '-', ''), 1, 18) || '_v';
        end if;
      end if;

      display_name := btrim(coalesce(auth_user.raw_user_meta_data ->> 'display_name', ''));
      if char_length(display_name) not between 1 and 50 then
        display_name := 'VIBE member';
      end if;

      insert into public.profiles (id, handle, display_name)
      values (auth_user.id, candidate_handle, display_name)
      on conflict (id) do nothing;
    end if;
  end loop;
end;
$$;

-- Repair malformed handles only for profiles that have no valid unique handle.
update public.profiles
set handle = 'u_' || substr(replace(id::text, '-', ''), 1, 20)
where handle is null
   or handle !~ '^[a-z0-9_]{3,24}$';

alter table public.profiles
  alter column handle set not null,
  alter column display_name set not null;

create unique index if not exists profiles_handle_key on public.profiles (handle);

alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate_handle text := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
  display_name text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
begin
  if candidate_handle !~ '^[a-z0-9_]{3,24}$'
     or exists (select 1 from public.profiles where handle = candidate_handle)
  then
    candidate_handle := 'u_' || substr(replace(new.id::text, '-', ''), 1, 20);
  end if;
  if char_length(display_name) not between 1 and 50 then
    display_name := 'VIBE member';
  end if;

  insert into public.profiles (id, handle, display_name)
  values (new.id, candidate_handle, display_name)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  profile_row public.profiles%rowtype;
  candidate_handle text;
  display_name text;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into profile_row
  from public.profiles
  where id = current_user_id;

  if profile_row.id is not null then
    return profile_row;
  end if;

  select lower(coalesce(raw_user_meta_data ->> 'handle', '')),
         btrim(coalesce(raw_user_meta_data ->> 'display_name', ''))
  into candidate_handle, display_name
  from auth.users
  where id = current_user_id;

  if candidate_handle !~ '^[a-z0-9_]{3,24}$'
     or exists (select 1 from public.profiles where handle = candidate_handle)
  then
    candidate_handle := 'u_' || substr(replace(current_user_id::text, '-', ''), 1, 20);
  end if;
  if char_length(display_name) not between 1 and 50 then
    display_name := 'VIBE member';
  end if;

  insert into public.profiles (id, handle, display_name)
  values (current_user_id, candidate_handle, display_name)
  on conflict (id) do nothing;

  select * into profile_row
  from public.profiles
  where id = current_user_id;
  return profile_row;
end;
$$;

revoke all on function public.ensure_my_profile() from public, anon;
grant execute on function public.ensure_my_profile() to authenticated;

drop policy if exists profiles_read_visible on public.profiles;
create policy profiles_read_visible
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select, insert on public.profiles to authenticated;
grant update (handle, display_name, bio, avatar_path, cover_path, is_private,
  message_access, updated_at) on public.profiles to authenticated;
