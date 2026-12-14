-- Follow requests for private accounts and a real text-post feed foundation.

create table if not exists public.follow_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  requested_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (requester_id, requested_id),
  check (requester_id <> requested_id)
);

create index if not exists follow_requests_requested_status_idx
  on public.follow_requests (requested_id, status, created_at desc);

alter table public.follow_requests enable row level security;

drop policy if exists follow_requests_read_participants on public.follow_requests;
create policy follow_requests_read_participants
  on public.follow_requests for select to authenticated
  using (
    requester_id = (select auth.uid())
    or requested_id = (select auth.uid())
  );

drop policy if exists follow_requests_create_own on public.follow_requests;
create policy follow_requests_create_own
  on public.follow_requests for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
  );

drop policy if exists follow_requests_update_requested on public.follow_requests;
create policy follow_requests_update_requested
  on public.follow_requests for update to authenticated
  using (requested_id = (select auth.uid()) and status = 'pending')
  with check (
    requested_id = (select auth.uid())
    and status in ('accepted', 'declined')
  );

drop policy if exists follow_requests_cancel_own on public.follow_requests;
create policy follow_requests_cancel_own
  on public.follow_requests for delete to authenticated
  using (
    requester_id = (select auth.uid())
    or requested_id = (select auth.uid())
  );

revoke all on public.follow_requests from anon, authenticated;
grant select, insert, update, delete on public.follow_requests to authenticated;

create or replace function public.accept_follow_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.follow_requests%rowtype;
begin
  select * into request_row
  from public.follow_requests
  where id = request_id
    and requested_id = (select auth.uid())
    and status = 'pending'
  for update;

  if request_row.id is null then
    raise exception 'Follow request not found';
  end if;

  insert into public.follows (follower_id, following_id)
  values (request_row.requester_id, request_row.requested_id)
  on conflict do nothing;

  update public.follow_requests
  set status = 'accepted', updated_at = now()
  where id = request_id;
end;
$$;

revoke all on function public.accept_follow_request(uuid) from public, anon;
grant execute on function public.accept_follow_request(uuid) to authenticated;
