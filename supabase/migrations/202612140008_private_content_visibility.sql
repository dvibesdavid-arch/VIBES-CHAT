-- Enforce private-account visibility for posts, likes, and comments.

create or replace function public.can_view_profile(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_user_id = (select auth.uid())
    or (
      public.can_interact_with(target_user_id)
      and exists (
        select 1
        from public.profiles
        where id = target_user_id
          and (
            is_private = false
            or (
              exists (
                select 1 from public.follows
                where follower_id = (select auth.uid()) and following_id = target_user_id
              )
              and exists (
                select 1 from public.follows
                where follower_id = target_user_id and following_id = (select auth.uid())
              )
            )
          )
      )
    );
$$;

revoke all on function public.can_view_profile(uuid) from public, anon;
grant execute on function public.can_view_profile(uuid) to authenticated;

drop policy if exists posts_read_visible on public.posts;
create policy posts_read_visible
  on public.posts for select to authenticated
  using (public.can_view_profile(author_id));

drop policy if exists likes_read_visible on public.post_likes;
create policy likes_read_visible
  on public.post_likes for select to authenticated
  using (exists (
    select 1 from public.posts
    where posts.id = post_likes.post_id
      and public.can_view_profile(posts.author_id)
 ));

drop policy if exists likes_create_self on public.post_likes;
create policy likes_create_self
  on public.post_likes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.posts
      where posts.id = post_likes.post_id
        and public.can_view_profile(posts.author_id)
    )
  );

drop policy if exists comments_read_visible on public.comments;
create policy comments_read_visible
  on public.comments for select to authenticated
  using (exists (
    select 1 from public.posts
    where posts.id = comments.post_id
      and public.can_view_profile(posts.author_id)
 ));

drop policy if exists comments_create_self on public.comments;
create policy comments_create_self
  on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.posts
      where posts.id = comments.post_id
        and public.can_view_profile(posts.author_id)
    )
  );
