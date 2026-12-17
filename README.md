# VIBE CHAT

Lightweight static HTML, CSS, and JavaScript using Supabase Auth and Postgres. No npm install, build step, local database, or Docker is required. Node.js is used only for the local static-file server.

## Architecture

- `index.html`, `styles.css`, and `src/` provide the browser application.
- `src/lib/supabase.js` creates a Supabase client only when runtime configuration is valid.
- `config.js` contains the Supabase project URL and **publishable** key. Both values are public in a browser app; never put a `service_role`, secret, or database password here.
- `supabase/migrations/202612140001_initial_schema.sql` defines profiles, follows, posts, interactions, conversations, messages, notifications, blocks, reports, indexes, constraints, and RLS policies.
- `supabase/migrations/202612140002_friendships.sql` adds participant-only friend requests, acceptance, and removal policies.
- `supabase/migrations/202612140003_harden_post_visibility_policies.sql` aligns likes and comments with the post visibility and block rules.
- `supabase/migrations/202612140004_profile_storage.sql` creates the public profile avatar bucket, owner-only upload/update/delete policies, and profile timestamp trigger.
- `supabase/migrations/202612140005_account_settings.sql` adds private accounts, cover photos, message access, and a secure delete-my-account RPC.
- `supabase/migrations/202612140006_follow_requests_and_posts.sql` adds private-account follow requests and follow-request acceptance RPCs.
- `supabase/migrations/202612140007_messaging.sql` adds direct-conversation RPCs, read timestamps, soft-deleted messages, and Realtime publication.
- `supabase/migrations/202612140008_private_content_visibility.sql` applies private-account rules to posts, likes, and comments.
- `supabase/migrations/202612140009_profile_backfill_and_trigger.sql` backfills existing authenticated users and maintains profiles for future signups.
- `supabase/migrations/202612140010_profile_trigger_repair.sql` is the focused self-profile repair migration. It backfills missing users, recreates the auth trigger, and exposes an authenticated `ensure_my_profile()` RPC without changing existing profiles.
- `server.js` serves the static files locally using Node built-ins.

The Supabase JavaScript client is loaded from jsDelivr at the pinned version in `index.html`. The browser makes requests directly to Supabase; RLS is the security boundary. Do not disable RLS or add a service-role key to this repository.

## Supabase setup

1. Create a Supabase project and save its database password in a password manager. It is not needed in this frontend.
2. In Supabase **SQL Editor**, apply all migrations in filename order from `202612140001_initial_schema.sql` through `202612140009_profile_backfill_and_trigger.sql`. The migrations create profile and relationship policies, harden post visibility, configure Storage/account settings, add private follow requests, and enable direct messaging foundations. None of these migrations has been applied to a live project from this workspace.
3. In **Project Settings → API**, copy the Project URL and the `publishable` key. The legacy `anon` key is also public, but do not use `service_role` or any secret key.
4. Put the URL and publishable key in `config.js`:

	 ```js
	 window.VIBE_CHAT_CONFIG = {
		 supabaseUrl: "https://your-project-id.supabase.co",
		 publishableKey: "sb_publishable_your_public_key",
	 };
	 ```

5. In **Authentication → URL Configuration**, set the local Site URL to `http://127.0.0.1:8000`. Add your eventual Vercel production URL to the allowed redirect URLs.
6. In **Authentication → Email Templates**, update both **Magic link or OTP** and **Confirm sign up** to include `{{ .Token }}` in the message body, for example: `Your VIBE CHAT login code is {{ .Token }}`. Supabase uses a different template for new/unconfirmed users. Keep the OTP length at six digits. The app uses `signInWithOtp` and `verifyOtp`; the default confirmation-link templates will not display a code correctly.

### Email and phone delivery

Codes can be sent to email addresses or phone numbers. Email requires a configured Supabase SMTP provider for reliable production delivery. Supabase's default sender is restricted for production use; configure a verified transactional SMTP provider rather than a personal Gmail sender.

Phone signup and login require Phone Auth to be enabled in Supabase under **Authentication → Providers**, plus a supported SMS provider and production credentials in the Supabase dashboard. Store SMS provider credentials only in Supabase, never in `config.js`, GitHub, or the frontend. Phone numbers must use international format, for example `+1 555 123 4567`. Existing email accounts are preserved.

## Public deployment

Share `https://vibes-chat-three.vercel.app/`, not `http://127.0.0.1:8000` or `http://localhost:8000`. Those addresses only work on the computer running the local server.

## Run locally

1. Open this folder in VS Code and choose **Terminal → New Terminal**.
2. Run `node server.js`. The server binds to `0.0.0.0:8000` for LAN testing.
3. Open http://127.0.0.1:8000.

Without Supabase configuration, auth stays disabled and displays a setup notice. After setup, test a new signup, receive and verify its email code, sign in with a Gmail address, request a resend, verify the profile appears, search real profiles by name or username, follow/unfollow, send and accept a friend request, and sign out. Supabase network requests time out after 15 seconds instead of leaving actions in a loading state. Email delivery and relationship writes still require configured SMTP/templates and applied migrations.

## GitHub and Vercel

1. Create an empty GitHub repository. In this folder, run `git init`, `git add .`, `git commit -m "Initial VIBE CHAT foundation"`, `git branch -M main`, and `git remote add origin https://github.com/YOUR-NAME/YOUR-REPOSITORY.git`, then `git push -u origin main`.
2. Import that repository in Vercel. Use the **Other** framework preset, no build command, and `.` as the output directory. `vercel.json` carries these static deployment settings.
3. Ensure the committed `config.js` has only the Supabase URL and publishable key. These are public client values; database safety comes from RLS, not hiding them.
4. Add the deployed Vercel URL to Supabase Auth’s allowed redirect URLs and test email-code delivery and verification on the production domain.
5. Enable GitHub branch protection and review the Supabase security advisor before inviting public users.

## What this slice implements

The public landing page, Supabase email-code signup/login, code verification and resend, persisted Supabase sessions, sign-out, and reading the signed-in user’s profile are wired. The migration includes RLS policies, but it has not been run against a live Supabase database or independently penetration-tested. Do not launch publicly until you apply and test that migration and verify real email delivery.

The signed-in feed is intentionally empty. Name/username profile search, follow/unfollow, and friend requests are wired to Supabase but have not been tested with a real user session. Realtime messaging, media upload/storage, stories, calls, notifications delivery, moderation workflows, account deletion, and production monitoring are not implemented yet. Database tables are groundwork, not evidence those product features are complete.
