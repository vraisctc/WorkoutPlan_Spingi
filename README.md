# SPINGI — workout builder PWA

A free web app you install on iPhone from Safari. Build workouts from a library of 2,382 exercises (1,323 with animated GIF demos), share them with friends, and train with them: animated how-to, set logging, rest timer, offline in the gym. Friends can copy any workout you share and make it their own.

## Run it

```powershell
npm install
npm run dev
```

With no Supabase keys, the app runs in **on-device mode**: the library, workouts, training and custom exercises all work, saved on that device only, with no accounts or sharing. Good for trying it out.

## Turn on accounts and sharing (Supabase, free tier)

1. Create a project at supabase.com.
2. SQL Editor (called **Explorer** in newer dashboards): paste and run, in order:
   1. `supabase/migrations/001_init.sql`
   2. `002_grants.sql`
   3. `003_workouts_friends.sql`
   4. `002_grants.sql` again
3. Authentication → Sign In / Providers → **Email**: keep it enabled and turn **Confirm email** off, then save.
   The app signs in with email + password and sends no emails. On iPhone an email link opens Safari, and a Safari login doesn't carry over to the Home Screen app.
4. Copy `.env.example` to `.env.local` and fill in the Project URL and anon key (Project Settings → API).

**Upgrading from v1 (programs, coach/client):**
1. Run `003_workouts_friends.sql`, then `002_grants.sql`, **before** deploying the new app.
2. 003 does the conversion:
   - each program day becomes its own workout;
   - assignments become shares;
   - every coach/client link becomes a friendship.
3. It runs in one transaction and refuses to run twice.

There is no "forgot password" flow yet. It needs email sending, which on Supabase means setting up your own SMTP first.

## Deploy (Vercel)

1. Push to GitHub.
2. Import the repo in Vercel.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
4. Deploy.
5. In Supabase → Authentication → URL Configuration, set the Site URL to your Vercel URL.

On iPhone: open the URL in Safari → Share → **Add to Home Screen**.

## How sharing works

- **Friends → Invite** sends a `/join/<code>` link, valid 30 days. Whoever opens it and signs in becomes your friend (both ways).
- **Workout → Share** (after saving) lets you tick friends. They see it under Workouts, "From friends", with your saved edits live, read-only. They can tap **Copy** to get their own editable copy.
- **Share copy link**: `/import/<token>` lets anyone signed in save their own copy. Later edits aren't sent.
- **Remove a friend** to end every share between you, both ways.
- Workout logs are private to each user.

## Offline

The app shell, exercise list, instructions and icons are precached. Thumbnails and GIFs are cached the first time you see them (GIFs capped at 400). Workout logs are written to the device first and uploaded when back online (You → Sync shows anything waiting). Saving workouts needs a connection in cloud mode.

## Exercise data

`npm run data` rebuilds the exercise data from pinned versions of these sources:

- **Outputs:**
  - `public/data/exercises.json` (list)
  - `public/data/details.json` (instructions)
  - `public/thumbs/*.webp` (160 px thumbnails)
- **MoveKit exercise-database** (CC BY 4.0): names, aliases, muscles, equipment, patterns. Its watermarked preview videos are for evaluation only and are **not** used. Clean MP4s are a paid MoveKit pack. To use them later, set `video` on exercises in `scripts/merge.ts`.
- **free-exercise-db** (Unlicense): step-by-step instructions and the two-frame images, loaded from jsDelivr pinned to a commit.
- **ExerciseGymGifsDB** (v1.1.0, via jsDelivr): animated GIFs. This repo has **no license**, and its README says the GIFs were collected from the internet. They belong to their respective authors, and using them is at your own risk. GIFs are matched to library exercises by name; unmatched ones are added as new exercises. To swap in licensed media later, change `gif`/`video` per exercise in `scripts/merge.ts`.

All three are credited in the app (You → Credits).

`npm run brand` rebuilds the app icons and the login images from `assets-src/`.

## Tests

```powershell
npm test
```

```powershell
npm run test:rls
```

- **`npm test`** covers:
  - the exercise merge and GIF matching
  - workout time estimates
  - the v1→v2 on-device data upgrade
  - rest timer math
  - the offline outbox
- **`npm run test:rls`** runs 001 → 002 → v1 seed data → 003 → 002 in an in-memory Postgres. It then checks the conversion and every access rule (friends vs strangers, sharing, unfriending, share links, anonymous access).

## Layout

- `src/pages/`:
  - Today, Workouts (overview + details), WorkoutEditor, WorkoutPlayer
  - Library, ExerciseDetail, CustomExerciseForm
  - Friends, Join/Import, Settings, Login
- `src/lib/repo.ts`: the single data API (Supabase in cloud mode, IndexedDB in on-device mode)
- `src/lib/sync.ts`: offline outbox for workout logs
- `supabase/migrations/`: tables, row-level security, invite/share functions, video storage bucket
