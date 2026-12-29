# Coach — training builder PWA

A free web app you install on iPhone from Safari. Coaches build training programs from a library of 1,403 exercises (830 with animated demos, including 133 machine and 124 cable exercises), assign them to clients, and clients train with them: animated how-to, set logging, rest timer, offline in the gym. Clients can copy any program and build their own.

## Run it

```powershell
npm install
npm run dev
```

With no Supabase keys, the app runs in **on-device mode**: everything works (library, programs, workouts, custom exercises), saved on that device only, with no accounts or sharing. Good for trying it out.

## Turn on accounts and sharing (Supabase, free tier)

1. Create a project at supabase.com.
2. SQL Editor (called **Explorer** in newer dashboards) → paste `supabase/migrations/001_init.sql` → Run. Then do the same with `002_grants.sql`.
3. Authentication → Sign In / Providers → **Email**: keep it enabled and turn **Confirm email** off, then save.
   The app signs in with email + password and sends no emails, because on iPhone an email link opens Safari, and a Safari login doesn't carry over to the Home Screen app.
4. Copy `.env.example` to `.env.local` and fill in Project URL and anon key (Project Settings → API).
5. Sign in, open **You**, set **I am a coach**. The Clients tab appears.

There is no "forgot password" flow yet: that needs email sending, which on Supabase means setting up your own SMTP first.

## Deploy (Vercel)

Push to GitHub → import the repo in Vercel → add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables → deploy. In Supabase → Authentication → URL Configuration, set the Site URL to your Vercel URL.

On iPhone: open the URL in Safari → Share → **Add to Home Screen**.

## How sharing works

- **Clients tab → Invite**: sends a `/join/<code>` link (valid 30 days). The client signs in and is linked to you.
- **Program → Share**: tick clients to assign it. They see it under Programs and get your edits live (read-only for them). They can tap *Make my own editable copy*.
- **Share copy link**: `/import/<token>` lets anyone signed in save their own copy (later edits aren't sent).
- Workout logs are private to each user (coaches seeing client logs isn't built yet).

## Offline

The app shell and exercise library are precached. Animation frames are cached the first time you see them. Workout logs are written to the device first and uploaded when back online (Settings → Sync shows anything waiting). Editing programs needs a connection in cloud mode.

## Exercise data

`npm run data` rebuilds `public/data/exercises.json` from pinned versions of:

- **MoveKit exercise-database** (CC BY 4.0): names, aliases, muscles, equipment, patterns. Its watermarked preview videos are for evaluation only and are **not** used. Clean MP4s are a paid MoveKit pack. To use them later, set `video` on exercises in `scripts/merge.ts`.
- **free-exercise-db** (Unlicense): step-by-step instructions and the two-frame images, loaded from jsDelivr pinned to a commit.

Both are credited in the app (You → Credits).

## Tests

```powershell
npm test
```

```powershell
npm run test:rls
```

`npm test` covers the exercise merge, rest timer math and offline outbox. `npm run test:rls` runs the SQL migration in an in-memory Postgres and checks 27 access rules (who can read and edit programs, logs, invites and custom exercises).

## Layout

- `src/pages/`: Today, Programs, ProgramBuilder, WorkoutPlayer, Library, ExerciseDetail, CustomExerciseForm, Clients, Join/Import, Settings, Login
- `src/lib/repo.ts`: the single data API (Supabase in cloud mode, IndexedDB in on-device mode)
- `src/lib/sync.ts`: offline outbox for workout logs
- `supabase/migrations/001_init.sql`: tables, row-level security, invite/share functions, video storage bucket
