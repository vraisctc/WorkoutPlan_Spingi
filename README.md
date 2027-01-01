# SPINGI — workout builder PWA

A free web app you install on iPhone from Safari. Build workouts from a library of 2,382 exercises (1,323 with animated GIF demos), share them with the people who follow you, and train with them: animated how-to, set logging, rest timer, offline in the gym. Followers can copy any workout you share and make it their own. The app is in English and Italian.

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
   4. `004_follows.sql`
   5. `005_workout_timer.sql`
   6. `006_push.sql`
   7. `007_delete_account.sql`
   8. `008_profile_theme.sql`
   9. `002_grants.sql` again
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

**Upgrading from v2 (friends → follows):**
1. Run `004_follows.sql`, then `002_grants.sql`, **before** deploying the new app.
2. 004 turns every friendship into two follows (one each way), adds profile pictures (`avatar_url` and an `avatars` storage bucket) and drops `friendships`.
3. It runs in one transaction and refuses to run twice.

**Upgrading from v4 (per-workout timer):**
1. Run `005_workout_timer.sql`, then `002_grants.sql`, **before** deploying the new app (the app saves the new `timer` column, so saving fails until it exists).
2. 005 adds `workouts.timer` (`off`, `auto` or `wait`; existing workouts get `off`). It is safe to run more than once.

**Lock-screen timer alerts (Web Push):** a locked iPhone doesn't run the app's timer, so the alert at the end of a rest comes from the server. Live Activities (Dynamic Island) need an App Store app, so SPINGI uses ordinary notifications. One-time setup:
1. Run `006_push.sql`, then `002_grants.sql`.
2. Make a key pair and a secret: `npx web-push generate-vapid-keys` (put the public key in `src/lib/push.ts` and `api/push.ts`), and any random string of 32+ characters as the secret.
3. Vercel → Settings → Environment Variables: `VAPID_PRIVATE_KEY` and `PUSH_SECRET`, then redeploy. `api/push.ts` is the sender (`POST /api/push`).
4. Fill in the URL and secret in a copy of `supabase/push-setup.sql` (name it `*.local.sql`, which git ignores) and run it: it turns on `pg_cron` and `pg_net` and checks for due alerts every 5 seconds.
5. On the iPhone: open SPINGI from the Home Screen, start a workout, timer button → **Alert me when time is up**.

**Delete account (v7):** run `007_delete_account.sql`, then `002_grants.sql`, **before** deploying the app that has the button. Profile → ⚙ Settings → **Delete account** removes the user's files (photo, exercise videos), then calls `delete_my_account()`, which deletes their login; their profile, workouts, history, follows and devices go with it (`on delete cascade`). Copies friends made of their workouts stay. 007 also lets people list their own exercise videos, so the app can remove them. On-device mode has **Erase data on this device** instead.

**Profile themes (v8):** run `008_profile_theme.sql`, then `002_grants.sql`, **before** deploying the app with **Customise profile**. 008 adds `profiles.theme` and `profiles.theme_accent` (checked against the known theme ids; readable wherever the profile is, writable only by its owner), plus two read-only functions for `/u/:id`: `get_public_profile(uid)` (name, photo, theme, follow counts) and `get_recent_workouts(uid, n)` (titles and dates). Someone's recent workouts and workout count are shown only to their followers. Safe to run more than once. Until it runs, the app still loads profiles, without themes.

There is no "forgot password" flow yet. It needs email sending, which on Supabase means setting up your own SMTP first.

## Deploy (Vercel)

1. Push to GitHub.
2. Import the repo in Vercel.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
4. Deploy.
5. In Supabase → Authentication → URL Configuration, set the Site URL to your Vercel URL.

On iPhone: open the URL in Safari → Share → **Add to Home Screen**.

## How sharing works

- **Profile → Share my follow link** sends a `/join/<code>` link, valid 30 days. Whoever opens it and signs in follows you. You can follow them back from Profile → Followers.
- Following is one-way. Profile shows how many people you follow, how many follow you, and how many workouts you've finished.
- **Workout → Share** (after saving) lets you tick any of your followers. They see it under Workouts, "Shared with you", with your saved edits live, read-only. They can tap **Copy** to get their own editable copy.
- **Share copy link**: `/import/<token>` lets anyone signed in save their own copy. Later edits aren't sent.
- **Unfollow** someone and their shares to you stop. **Remove a follower** and your shares to them stop.
- Workout logs are private to each user.

## Circuits and the workout timer

- **Editor:** open an exercise for a list of settings (Target Reps | Time, Sets, Reps or Work time, Weight, the two rests, RPE, Notes). Times are set on a minutes : seconds wheel and read as "45s", "1:30" or "5 min".
- **Timed exercises:** switch **Target** to **Time** to give each set a work time instead of reps.
- **Timed warm-up:** a warm-up can have a time. In the player it shows the dial with **Start 5 min**, logs itself when the countdown ends and moves on.
- **Circuits:** **+ Circuit** lets you pick 3 or more exercises in order. Each one is reps or time. You also set the rounds, a short rest between exercises and a longer rest after each round. In the player the circuit runs exercise by exercise, round by round; its logs use the round as the set number.
- **Rests:** each exercise has a rest **between sets** and a rest **after the exercise**, before the next one (0 skips it; by default it is the same as between sets).
- **Workout timer:** chosen per workout in the editor (Off / Auto / On tap). The timer button in the player changes it for that session only.
  - **Off:** a rest countdown after each set. You move on yourself.
  - **Auto:** timed sets count down and log themselves, rests run, and the next set or exercise starts by itself. A reps set runs a count-up clock.
  - **On tap:** the same, but each rest ends with a Start / Next button.
- **In the player** the timer takes the place of the exercise demo (a dial with the time left; **Demo** flips back to the animation). **How to** opens in a sheet, so the timer keeps running.
- Circuits and timed sets live in the workout's JSON items; the timer choice is the `workouts.timer` column (migration 005).

## Offline

The app shell, exercise list, instructions and icons are precached. Thumbnails and GIFs are cached the first time you see them (GIFs capped at 400). Workout logs are written to the device first and uploaded when back online (Profile → Sync shows anything waiting). Saving workouts needs a connection in cloud mode.

## Exercise data

`npm run data` rebuilds the exercise data from pinned versions of these sources:

- **Outputs:**
  - `public/data/exercises.json` (list)
  - `public/data/details.json` (instructions)
  - `public/thumbs/*.webp` (160 px thumbnails)
- **MoveKit exercise-database** (CC BY 4.0): names, aliases, muscles, equipment, patterns. Its watermarked preview videos are for evaluation only and are **not** used. Clean MP4s are a paid MoveKit pack. To use them later, set `video` on exercises in `scripts/merge.ts`.
- **free-exercise-db** (Unlicense): step-by-step instructions and the two-frame images, loaded from jsDelivr pinned to a commit.
- **ExerciseGymGifsDB** (v1.1.0, via jsDelivr): animated GIFs. This repo has **no license**, and its README says the GIFs were collected from the internet. They belong to their respective authors, and using them is at your own risk. GIFs are matched to library exercises by name; unmatched ones are added as new exercises. To swap in licensed media later, change `gif`/`video` per exercise in `scripts/merge.ts`.

All three are credited in the app (Profile → Credits).

Some MoveKit exercises match nothing in the other two sources, so the build fills the gaps:
- **Twins:** `scripts/data/twins.ts` is a hand-checked list of exercises that are the same movement as a complete one (same equipment). Each borrows only what it lacks: the demo, the steps, or both. Both stay in the library, so saved workouts keep their ids. Check both entries before you add a pair: name matching alone pairs "Jumping Jack" with "Star Jump".
- **Written steps:** `scripts/data/written-steps.json` has steps written for this app (exercise id → steps) for exercises that still have none. Existing steps are never replaced. Their Italian is in `scripts/i18n/steps.it.json` like every other step.
- The build stops if either file names an id that is not in the library, and its last line counts what is still missing.
- Exercises with no demo stay in the library. The list shows exercises with a demo first, and **▶ With demo** (above the results) hides the rest.

## Languages

The app follows the phone's language (Italian or English), and Profile → Language switches it.
- **App text:** `src/i18n/en.ts` is the source. `src/i18n/it.ts` must have every key (the typecheck and `src/lib/i18n.test.ts` enforce this). Muscle and equipment names are in `src/i18n/taxonomy.ts`.
- **Exercise names** stay in English.
- **How-to steps** are machine-translated. `scripts/i18n/steps.it.json` maps each English sentence to Italian.
- `npm run data:it` extracts the English sentences and writes `public/data/details.it.json`. It lists any sentence without a translation, and those steps stay in English.

`npm run mascot` rebuilds the Home mascot clips (`public/mascot/`) from `assets-src/mascot.mp4` with ffmpeg: the run-in-and-wave intro, a looping idle clip and a still frame. The still is precached; the clips are cached the first time Home plays them.

`npm run brand` rebuilds the app icons and the login images from `assets-src/`.

`npm run themes` rebuilds the profile theme textures and copies their fonts into `public/themes/` (see below).

## Profile themes

Each person picks how their own Profile looks (Profile → **Customise profile**): a theme plus one of its accents. Friends who open their profile from Following / Followers (`/u/:id`) see it in that theme. Themes apply **only** to Profile, its Workouts done history and `/u/:id`; the rest of the app, the nav, the top bar, sheets, error notes and Settings (the ⚙ on Profile) always stay in the base design. v1 ships **Clean Minimal** (default, the base look, adds no weight), **Iron Gym** (dark) and **Gym Girl** (light). The choice is saved to the profile (cloud) or this device (`setting:profile-theme`, on-device mode), and kept on the device for a themed first paint.

How it works: `src/profile-themes/themes/<id>.ts` is one typed data file per theme (colours, fonts, shape, style variants, accents), checked by `validate.ts` when it loads; an unknown or broken theme falls back to Clean Minimal. `ProfileThemeProvider` (`src/components/ProfileTheme.tsx`) wraps only those three screens: it writes the theme as `--pt-*` custom properties, draws the background, and shows the screen once the theme's fonts and texture are in. Profile components opt in with the `.pth-*` classes in `src/index.css`. Theme fonts and textures are not precached: the service worker caches them the first time a theme is shown.

### Adding a profile theme

1. Copy `src/profile-themes/themes/iron.ts` to `themes/<id>.ts` (`<id>`: lowercase letters, digits, `-`) and set `id` to the same name. Pick from the existing style variants (`header`, `avatarFrame`, `statTile`, `sectionTitle`); artwork comes from files, not code.
2. Put its files in `public/themes/<id>/`: a WebP texture (≤ 150 KB), an optional banner (SVG/WebP) and woff2 fonts (with their licence) in `fonts/`. To generate them, add the theme to `scripts/build-themes.mjs` and run `npm run themes`.
3. Add `theme.<id>` and every `accent.<accentId>` to `src/i18n/en.ts` and `it.ts`.
4. Make sure the id is allowed by `profiles_theme_check`. 008 already allows `palestra90`, `nightrun`, `notebook` and `arcade`; any other id needs a new migration that replaces the check.
5. `npm test`. It checks the file, its assets and the texture size, and the WCAG AA contrast of every text colour and every accent: on the texture's darkest and lightest tones under the overlay, on cards, and under the nav. Adjust `overlay`, the colours or the accents until it passes.

No screen changes: Customise profile lists every file in `themes/`.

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
  - Italian text: every key is present, placeholders and plurals match
  - Italian steps: every English step has a translation
  - circuits (resume position, rounds) and the timer flow (what comes next, which rest)
  - profile themes: every theme file and its assets are valid, fallbacks work, and WCAG AA contrast holds for every theme and accent
- **`npm run test:rls`** runs 001 → 002 → v1 seed data → 003 → 002 → 004 → 002 → 005 → 002 → 006 → 002 → 007 → 002 → 008 → 002 in an in-memory Postgres. It then checks both conversions and every access rule (followers vs strangers, follow back, sharing only to followers, unfollow and remove, profile pictures, share links, anonymous access, account deletion, profile themes and public profiles).

## Layout

- `src/pages/`:
  - Today, Workouts (overview + details), WorkoutEditor, WorkoutPlayer
  - Library, ExerciseDetail, CustomExerciseForm
  - Profile, Settings, History, People (following / followers), PublicProfile (`/u/:id`), Join/Import, Login
- `src/profile-themes/`: profile theme files, validation, loading and the contrast test
- `src/lib/repo.ts`: the single data API (Supabase in cloud mode, IndexedDB in on-device mode)
- `src/lib/sync.ts`: offline outbox for workout logs
- `src/lib/i18n.tsx`, `src/i18n/`: language switch and the English / Italian text
- `supabase/migrations/`: tables, row-level security, follow/invite/share functions, video and profile-picture storage buckets
