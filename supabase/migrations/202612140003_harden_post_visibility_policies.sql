-- Keep likes and comments behind the same visibility rules as their posts.
-- This also prevents blocked users and blocked authors from seeing social data.

drop policy if exists likes_read_visible on public.post_likes;
create policy likes_read_visible
  on public.post_likes for select to authenticated
  using (exists (
    select 1
    from public.posts
    where posts.id = post_likes.post_id
      and (
        posts.author_id = (select auth.uid())
        or public.can_interact_with(posts.author_id)
      )
  ));

drop policy if exists comments_read_visible on public.comments;
create policy comments_read_visible
  on public.comments for select to authenticated
  using (exists (
    select 1
    from public.posts
    where posts.id = comments.post_id
      and (
        posts.author_id = (select auth.uid())
        or public.can_interact_with(posts.author_id)
      )
 ));
