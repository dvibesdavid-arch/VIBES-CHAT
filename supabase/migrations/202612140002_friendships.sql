create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  pair_low uuid generated always as (least(requester_id, addressee_id)) stored,
  pair_high uuid generated always as (greatest(requester_id, addressee_id)) stored,
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique (pair_low, pair_high)
);

create index friendships_addressee_status_idx
  on public.friendships (addressee_id, status, created_at desc);
create index friendships_requester_status_idx
  on public.friendships (requester_id, status, created_at desc);

alter table public.friendships enable row level security;

create policy friendships_read_participants
  on public.friendships for select to authenticated
  using (
    (requester_id = (select auth.uid()) and public.can_interact_with(addressee_id))
    or (addressee_id = (select auth.uid()) and public.can_interact_with(requester_id))
  );

create policy friendships_request_self
  on public.friendships for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and public.can_interact_with(addressee_id)
  );

create policy friendships_accept_request
  on public.friendships for update to authenticated
  using (
    addressee_id = (select auth.uid())
    and status = 'pending'
    and public.can_interact_with(requester_id)
  )
  with check (
    addressee_id = (select auth.uid())
    and status = 'accepted'
    and public.can_interact_with(requester_id)
  );

create policy friendships_remove_participant
  on public.friendships for delete to authenticated
  using (requester_id = (select auth.uid()) or addressee_id = (select auth.uid()));

revoke all on public.friendships from anon, authenticated;
grant select (id, requester_id, addressee_id, status, created_at)
  on public.friendships to authenticated;
grant insert (requester_id, addressee_id, status)
  on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;
grant delete on public.friendships to authenticated;
