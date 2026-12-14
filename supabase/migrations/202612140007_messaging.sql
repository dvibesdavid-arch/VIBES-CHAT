-- Direct/group messaging foundations, read state, and message deletion.

alter table public.conversation_members
  add column if not exists last_read_at timestamptz;

alter table public.messages
  add column if not exists deleted_at timestamptz,
  add column if not exists edited_at timestamptz;

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc);

create or replace function public.start_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  conversation_id uuid;
  target_profile public.profiles%rowtype;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;
  if target_user_id is null or target_user_id = current_user_id then
    raise exception 'Choose another real user';
  end if;

  select * into target_profile from public.profiles where id = target_user_id;
  if target_profile.id is null then
    raise exception 'User not found';
  end if;
  if public.can_interact_with(target_user_id) = false then
    raise exception 'Messaging is blocked';
  end if;

  if target_profile.message_access = 'nobody' then
    raise exception 'This user does not accept messages';
  end if;
  if target_profile.message_access = 'followers' and not exists (
    select 1 from public.follows
    where follower_id = current_user_id and following_id = target_user_id
  ) then
    raise exception 'This user only accepts messages from followers';
  end if;

  select conversations.id into conversation_id
  from public.conversations
  where kind = 'direct'
    and exists (
      select 1 from public.conversation_members
      where conversation_id = conversations.id and user_id = current_user_id
    )
    and exists (
      select 1 from public.conversation_members
      where conversation_id = conversations.id and user_id = target_user_id
    )
    and (select count(*) from public.conversation_members
         where conversation_id = conversations.id) = 2
  order by conversations.created_at desc
  limit 1;

  if conversation_id is not null then
    return conversation_id;
  end if;

  conversation_id := gen_random_uuid();
  insert into public.conversations (id, kind, created_by)
  values (conversation_id, 'direct', current_user_id);

  insert into public.conversation_members (conversation_id, user_id, role)
  values
    (conversation_id, current_user_id, 'member'),
    (conversation_id, target_user_id, 'member');

  return conversation_id;
end;
$$;

revoke all on function public.start_direct_conversation(uuid) from public, anon;
grant execute on function public.start_direct_conversation(uuid) to authenticated;

create or replace function public.delete_my_message(message_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages
  set deleted_at = now()
  where id = message_id
    and sender_id = (select auth.uid())
    and public.can_access_conversation(conversation_id);

  if not found then
    raise exception 'Message not found';
  end if;
end;
$$;

revoke all on function public.delete_my_message(uuid) from public, anon;
grant execute on function public.delete_my_message(uuid) to authenticated;
grant update (last_read_at) on public.conversation_members to authenticated;

alter table public.messages replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
