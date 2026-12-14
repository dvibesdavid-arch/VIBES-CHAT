create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  bio text not null default '' check (char_length(bio) <= 280),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('follow', 'like', 'comment', 'repost', 'message')),
  post_id uuid references public.posts (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_user_id uuid references auth.users (id) on delete set null,
  post_id uuid references public.posts (id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 1000),
  created_at timestamptz not null default now(),
  check (target_user_id is not null or post_id is not null),
  check (target_user_id is null or target_user_id <> reporter_id)
);

create index follows_following_idx on public.follows (following_id, follower_id);
create index posts_feed_idx on public.posts (created_at desc, id desc);
create index posts_author_idx on public.posts (author_id, created_at desc);
create index comments_post_idx on public.comments (post_id, created_at asc);
create index messages_conversation_idx on public.messages (conversation_id, created_at asc);
create index notifications_inbox_idx on public.notifications (user_id, created_at desc);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_handle text := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
  requested_name text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
begin
  if requested_handle !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'A valid profile handle is required';
  end if;
  if char_length(requested_name) not between 1 and 50 then
    raise exception 'A valid display name is required';
  end if;

  insert into public.profiles (id, handle, display_name)
  values (new.id, requested_handle, requested_name);
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.can_interact_with(target_user_id uuid)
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

create function public.can_access_conversation(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members as own_membership
    where own_membership.conversation_id = target_conversation_id
      and own_membership.user_id = (select auth.uid())
  )
  and not exists (
    select 1
    from public.conversation_members as other_membership
    where other_membership.conversation_id = target_conversation_id
      and other_membership.user_id <> (select auth.uid())
      and not public.can_interact_with(other_membership.user_id)
  );
$$;

revoke all on function public.can_interact_with(uuid) from public, anon;
revoke all on function public.can_access_conversation(uuid) from public, anon;
grant execute on function public.can_interact_with(uuid) to authenticated;
grant execute on function public.can_access_conversation(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.user_blocks enable row level security;
alter table public.follows enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.comments enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.user_reports enable row level security;

create policy profiles_read_visible
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.can_interact_with(id));
create policy profiles_update_self
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy blocks_read_own
  on public.user_blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy blocks_create_own
  on public.user_blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
create policy blocks_remove_own
  on public.user_blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

create policy follows_read_visible
  on public.follows for select to authenticated
  using (
    (follower_id = (select auth.uid()) or public.can_interact_with(follower_id))
    and (following_id = (select auth.uid()) or public.can_interact_with(following_id))
  );
create policy follows_create_self
  on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and public.can_interact_with(following_id));
create policy follows_remove_self
  on public.follows for delete to authenticated
  using (follower_id = (select auth.uid()));

create policy posts_read_visible
  on public.posts for select to authenticated
  using (author_id = (select auth.uid()) or public.can_interact_with(author_id));
create policy posts_create_self
  on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy posts_update_self
  on public.posts for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy posts_remove_self
  on public.posts for delete to authenticated
  using (author_id = (select auth.uid()));

create policy likes_read_visible
  on public.post_likes for select to authenticated
  using (exists (
    select 1 from public.posts
    where posts.id = post_likes.post_id
  ));
create policy likes_create_self
  on public.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.posts
    where posts.id = post_likes.post_id
      and public.can_interact_with(posts.author_id)
  ));
create policy likes_remove_self
  on public.post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

create policy comments_read_visible
  on public.comments for select to authenticated
  using (exists (
    select 1 from public.posts
    where posts.id = comments.post_id
  ));
create policy comments_create_self
  on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (
    select 1 from public.posts
    where posts.id = comments.post_id
      and public.can_interact_with(posts.author_id)
  ));
create policy comments_update_self
  on public.comments for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy comments_remove_self
  on public.comments for delete to authenticated
  using (author_id = (select auth.uid()));

create policy conversations_read_members
  on public.conversations for select to authenticated
  using (public.can_access_conversation(id));
create policy conversation_members_read_members
  on public.conversation_members for select to authenticated
  using (public.can_access_conversation(conversation_id));
create policy messages_read_members
  on public.messages for select to authenticated
  using (public.can_access_conversation(conversation_id));
create policy messages_create_members
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_access_conversation(conversation_id)
  );

create policy notifications_read_own
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update_own
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy reports_read_own
  on public.user_reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy reports_create_own
  on public.user_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));

revoke all on public.profiles, public.user_blocks, public.follows, public.posts,
  public.post_likes, public.comments, public.conversations, public.conversation_members,
  public.messages, public.notifications, public.user_reports from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (handle, display_name, bio, avatar_path, updated_at) on public.profiles to authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
grant select, insert, delete on public.follows to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert, delete on public.post_likes to authenticated;
grant select, insert, update, delete on public.comments to authenticated;
grant select on public.conversations, public.conversation_members to authenticated;
grant select, insert on public.messages to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant select, insert on public.user_reports to authenticated;
