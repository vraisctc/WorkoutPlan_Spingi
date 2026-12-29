-- Gym coach PWA schema. Run in Supabase: SQL Editor -> paste -> Run.
-- Programs store their days/items as one JSON document (days jsonb): simple to copy, share and cache offline.


-- ───────── Profiles ─────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  role text not null default 'client' check (role in ('coach', 'client')),
  coach_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(split_part(new.email, '@', 1), ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────── Programs ─────────
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  title text not null default 'New program',
  description text not null default '',
  days jsonb not null default '[]',
  source_program_id uuid references public.programs(id) on delete set null,
  share_token uuid unique,
  updated_at timestamptz not null default now()
);
create index on public.programs (owner_id);

create table public.program_assignments (
  program_id uuid references public.programs(id) on delete cascade,
  client_id uuid references public.profiles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (program_id, client_id)
);
create index on public.program_assignments (client_id);

create table public.invites (
  code text primary key default left(replace(gen_random_uuid()::text, '-', ''), 12),
  coach_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

-- ───────── Custom exercises ─────────
create table public.custom_exercises (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  name text not null,
  primary_muscles text[] not null default '{}',
  equipment text[] not null default '{}',
  instructions text[] not null default '{}',
  video_path text,
  created_at timestamptz not null default now()
);

-- ───────── Workout logs (ids generated on the device so offline sync is idempotent) ─────────
create table public.workout_sessions (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  program_id uuid references public.programs(id) on delete set null,
  day_id text not null,
  day_name text not null default '',
  started_at timestamptz not null,
  finished_at timestamptz
);

create table public.set_logs (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  item_id text not null,
  exercise_ref text not null,
  set_no int not null,
  reps int not null,
  weight numeric not null default 0,
  unit text not null default 'kg' check (unit in ('kg', 'lb')),
  done_at timestamptz not null
);
create index on public.set_logs (user_id, exercise_ref, done_at desc);

-- ───────── Helpers (security definer: avoid RLS recursion) ─────────
create function public.my_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coach_id from profiles where id = auth.uid()
$$;

create function public.is_assigned(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from program_assignments where program_id = p and client_id = auth.uid())
$$;

create function public.owns_program(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from programs where id = p and owner_id = auth.uid())
$$;

-- Client joins a coach with an invite code.
create function public.accept_invite(invite_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select coach_id into c from invites where code = invite_code and expires_at > now();
  if c is null then raise exception 'Invite is invalid or expired'; end if;
  if c = auth.uid() then raise exception 'You cannot join your own invite'; end if;
  update profiles set coach_id = c where id = auth.uid();
  return c;
end $$;

-- Coach removes a client: clears the link and their assignments from this coach.
create function public.remove_client(client uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set coach_id = null where id = client and coach_id = auth.uid();
  delete from program_assignments a using programs p
   where a.program_id = p.id and p.owner_id = auth.uid() and a.client_id = client;
end $$;

-- Anyone signed in with a share link can read that program (to import a copy).
create function public.get_shared_program(token uuid)
returns setof public.programs
language sql stable security definer set search_path = public as $$
  select * from programs where share_token = token
$$;

-- ───────── Row level security ─────────
alter table public.profiles enable row level security;
alter table public.programs enable row level security;
alter table public.program_assignments enable row level security;
alter table public.invites enable row level security;
alter table public.custom_exercises enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.set_logs enable row level security;

-- Profiles: me, my coach, my clients. Only name and role are user-editable (coach_id goes through accept_invite).
create policy "read related profiles" on public.profiles for select
  using (id = auth.uid() or coach_id = auth.uid() or id = public.my_coach_id());
create policy "update own profile" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (display_name, role) on public.profiles to authenticated;

-- Programs: owner has full access; assigned clients can read.
create policy "owner manages programs" on public.programs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "assigned clients read programs" on public.programs for select
  using (public.is_assigned(id));

-- Assignments: coach assigns own programs to own clients; the client can see theirs.
create policy "read assignments" on public.program_assignments for select
  using (client_id = auth.uid() or public.owns_program(program_id));
create policy "coach assigns" on public.program_assignments for insert
  with check (
    public.owns_program(program_id)
    and exists (select 1 from public.profiles c where c.id = client_id and c.coach_id = auth.uid())
  );
create policy "coach unassigns" on public.program_assignments for delete
  using (public.owns_program(program_id));

-- Invites: coach only (accept_invite reads them as definer).
create policy "coach manages invites" on public.invites for all
  using (coach_id = auth.uid()) with check (coach_id = auth.uid());

-- Custom exercises: owner full; the owner's clients can read.
create policy "owner manages custom exercises" on public.custom_exercises for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "clients read coach exercises" on public.custom_exercises for select
  using (owner_id = public.my_coach_id());

-- Logs: private to the user.
create policy "own sessions" on public.workout_sessions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own set logs" on public.set_logs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────── Storage: exercise videos (public read, write to own folder) ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exercise-videos', 'exercise-videos', true, 52428800, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;

create policy "upload own videos" on storage.objects for insert to authenticated
  with check (bucket_id = 'exercise-videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own videos" on storage.objects for delete to authenticated
  using (bucket_id = 'exercise-videos' and (storage.foldername(name))[1] = auth.uid()::text);
