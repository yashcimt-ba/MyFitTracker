-- MyFit Tracker – core schema
-- All user data is protected by Row Level Security; every table is scoped to auth.uid().

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('user', 'admin');
create type public.meal_type as enum ('breakfast', 'lunch', 'snacks', 'dinner');

-- India-friendly serving units, shared by foods and diary snapshots.
create domain public.serving_unit as text
  check (value in ('g', 'ml', 'piece', 'bowl', 'cup', 'katori', 'glass', 'plate', 'slice', 'tbsp', 'tsp', 'scoop'));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Profiles & goals
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text check (char_length(full_name) <= 100),
  avatar_path   text,
  role          public.app_role not null default 'user',
  sex           text check (sex in ('male', 'female', 'other')),
  birth_year    int check (birth_year between 1900 and 2100),
  height_cm     numeric(5,1) check (height_cm between 50 and 260),
  weight_kg     numeric(5,1) check (weight_kg between 20 and 400),
  bmr_override  int check (bmr_override between 800 and 5000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.goals (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  calories     int not null default 2000 check (calories between 800 and 6000),
  protein_g    int not null default 90   check (protein_g between 0 and 500),
  carbs_g      int not null default 250  check (carbs_g between 0 and 1000),
  fat_g        int not null default 65   check (fat_g between 0 and 400),
  fibre_g      int not null default 30   check (fibre_g between 0 and 150),
  steps        int not null default 8000 check (steps between 0 and 100000),
  sleep_hours  numeric(3,1) not null default 8 check (sleep_hours between 3 and 14),
  updated_at   timestamptz not null default now()
);

create trigger goals_updated_at before update on public.goals
  for each row execute function public.set_updated_at();

-- Is the current user an admin? SECURITY DEFINER so it can be used inside RLS
-- policies on profiles without recursion.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Create profile + default goals for every new auth user.
-- The very first user of a fresh installation becomes admin.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    case when exists (select 1 from public.profiles where role = 'admin') then 'user'::public.app_role else 'admin'::public.app_role end
  );
  insert into public.goals (user_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only admins may change roles, and the last admin cannot be demoted.
-- (Direct SQL by the postgres/service role, where auth.uid() is null, is allowed.)
create or replace function public.guard_profile_role()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'Only admins can change roles' using errcode = '42501';
    end if;
    if old.role = 'admin' and new.role <> 'admin'
       and (select count(*) from public.profiles where role = 'admin') <= 1 then
      raise exception 'At least one admin is required' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_guard_role before update on public.profiles
  for each row execute function public.guard_profile_role();

-- ---------------------------------------------------------------------------
-- Food library
-- ---------------------------------------------------------------------------
create table public.food_categories (
  id    smallserial primary key,
  name  text not null unique check (char_length(name) between 1 and 60),
  sort  smallint not null default 0
);

create table public.foods (
  id            uuid primary key default gen_random_uuid(),
  -- NULL owner = shared library (managed by admins); otherwise a user's custom food
  owner_id      uuid references public.profiles (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 120),
  category_id   smallint not null references public.food_categories (id),
  serving_size  numeric(10,2) not null check (serving_size > 0 and serving_size <= 100000),
  serving_unit  public.serving_unit not null,
  calories      numeric(8,2) not null check (calories between 0 and 10000),
  protein_g     numeric(7,2) not null default 0 check (protein_g between 0 and 1000),
  carbs_g       numeric(7,2) not null default 0 check (carbs_g between 0 and 1000),
  fat_g         numeric(7,2) not null default 0 check (fat_g between 0 and 1000),
  fibre_g       numeric(7,2) not null default 0 check (fibre_g between 0 and 1000),
  is_seed       boolean not null default false,
  is_active     boolean not null default true,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- One food name per library scope (shared library, or each user's custom foods).
create unique index foods_unique_name_per_scope
  on public.foods (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name)));
create index foods_category_idx on public.foods (category_id);
create index foods_owner_idx on public.foods (owner_id);

create trigger foods_updated_at before update on public.foods
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Food diary – every entry snapshots the food's per-serving nutrition so that
-- history is unaffected by later edits/deletion of the food.
-- Totals are computed in the database from servings × per-serving values.
-- ---------------------------------------------------------------------------
create table public.food_entries (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  entry_date        date not null,
  meal              public.meal_type not null,
  food_id           uuid references public.foods (id) on delete set null,
  food_name         text not null,
  serving_size      numeric(10,2) not null check (serving_size > 0),
  serving_unit      public.serving_unit not null,
  kcal_per_serving    numeric(8,2) not null check (kcal_per_serving >= 0),
  protein_per_serving numeric(7,2) not null check (protein_per_serving >= 0),
  carbs_per_serving   numeric(7,2) not null check (carbs_per_serving >= 0),
  fat_per_serving     numeric(7,2) not null check (fat_per_serving >= 0),
  fibre_per_serving   numeric(7,2) not null check (fibre_per_serving >= 0),
  servings          numeric(8,3) not null check (servings > 0 and servings <= 100),
  calories          numeric(10,2) generated always as (round(kcal_per_serving * servings, 2)) stored,
  protein_g         numeric(9,2)  generated always as (round(protein_per_serving * servings, 2)) stored,
  carbs_g           numeric(9,2)  generated always as (round(carbs_per_serving * servings, 2)) stored,
  fat_g             numeric(9,2)  generated always as (round(fat_per_serving * servings, 2)) stored,
  fibre_g           numeric(9,2)  generated always as (round(fibre_per_serving * servings, 2)) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index food_entries_user_date_idx on public.food_entries (user_id, entry_date);

-- Fill the nutrition snapshot from the referenced food (on insert, or when the food changes).
create or replace function public.food_entry_snapshot()
returns trigger
language plpgsql security invoker set search_path = public
as $$
declare
  f public.foods%rowtype;
begin
  -- On update, food_id becoming NULL means the source food was deleted
  -- (ON DELETE SET NULL); keep the snapshot untouched in that case.
  if tg_op = 'INSERT' or (new.food_id is not null and new.food_id is distinct from old.food_id) then
    if new.food_id is null then
      raise exception 'A food must be selected' using errcode = '23502';
    end if;
    -- RLS applies: only shared foods or the user's own foods are visible.
    select * into f from public.foods where id = new.food_id;
    if not found then
      raise exception 'Food not found' using errcode = '23503';
    end if;
    new.food_name           := f.name;
    new.serving_size        := f.serving_size;
    new.serving_unit        := f.serving_unit;
    new.kcal_per_serving    := f.calories;
    new.protein_per_serving := f.protein_g;
    new.carbs_per_serving   := f.carbs_g;
    new.fat_per_serving     := f.fat_g;
    new.fibre_per_serving   := f.fibre_g;
  elsif tg_op = 'UPDATE' then
    -- Snapshot columns are immutable once written.
    new.food_name           := old.food_name;
    new.serving_size        := old.serving_size;
    new.serving_unit        := old.serving_unit;
    new.kcal_per_serving    := old.kcal_per_serving;
    new.protein_per_serving := old.protein_per_serving;
    new.carbs_per_serving   := old.carbs_per_serving;
    new.fat_per_serving     := old.fat_per_serving;
    new.fibre_per_serving   := old.fibre_per_serving;
  end if;
  return new;
end $$;

create trigger food_entries_snapshot before insert or update on public.food_entries
  for each row execute function public.food_entry_snapshot();
create trigger food_entries_updated_at before update on public.food_entries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Workout master
-- ---------------------------------------------------------------------------
create table public.exercise_categories (
  id    smallserial primary key,
  name  text not null unique,
  sort  smallint not null default 0
);

create table public.exercises (
  id            uuid primary key default gen_random_uuid(),
  category_id   smallint not null references public.exercise_categories (id),
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  kcal_per_min  numeric(5,2) check (kcal_per_min between 0 and 30), -- suggestion for a 70 kg adult
  is_step_based boolean not null default false,                      -- walking/running: steps may also be tracked
  is_active     boolean not null default true,
  is_seed       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index exercises_unique_name on public.exercises (category_id, lower(btrim(name)));
create trigger exercises_updated_at before update on public.exercises
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Workout logs – snapshot exercise & category names so history survives
-- deactivation or removal of the master exercise.
-- ---------------------------------------------------------------------------
create table public.workout_logs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  log_date         date not null,
  category_id      smallint not null references public.exercise_categories (id),
  exercise_id      uuid references public.exercises (id) on delete set null,
  category_name    text not null default '',
  exercise_name    text not null default '',
  duration_min     int not null check (duration_min between 1 and 1440),
  calories_burned  numeric(7,1) not null check (calories_burned between 0 and 5000),
  steps_during     int not null default 0 check (steps_during between 0 and 200000),
  notes            text check (char_length(notes) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index workout_logs_user_date_idx on public.workout_logs (user_id, log_date);

create or replace function public.workout_log_validate()
returns trigger
language plpgsql security invoker set search_path = public
as $$
declare
  ex public.exercises%rowtype;
begin
  -- exercise_id becoming NULL on update means the master exercise was removed
  -- (ON DELETE SET NULL); history keeps its snapshot names.
  if tg_op = 'UPDATE' and new.exercise_id is null and new.category_id is distinct from old.category_id then
    raise exception 'Cannot change category of a log whose exercise was removed' using errcode = '23514';
  end if;
  if tg_op = 'INSERT'
     or (new.exercise_id is not null and (new.exercise_id is distinct from old.exercise_id
                                          or new.category_id is distinct from old.category_id)) then
    if new.exercise_id is null then
      raise exception 'An exercise must be selected' using errcode = '23502';
    end if;
    select * into ex from public.exercises where id = new.exercise_id;
    if not found then
      raise exception 'Exercise not found' using errcode = '23503';
    end if;
    if ex.category_id <> new.category_id then
      raise exception 'Exercise does not belong to the selected category' using errcode = '23514';
    end if;
    if not ex.is_active then
      raise exception 'Exercise "%" is inactive and cannot be used for new logs', ex.name using errcode = '23514';
    end if;
    new.exercise_name := ex.name;
    new.category_name := (select name from public.exercise_categories where id = new.category_id);
  else
    new.exercise_name := old.exercise_name;
    new.category_name := old.category_name;
  end if;
  return new;
end $$;

create trigger workout_logs_validate before insert or update on public.workout_logs
  for each row execute function public.workout_log_validate();
create trigger workout_logs_updated_at before update on public.workout_logs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Steps & sleep/energy check-ins (one row per user per day)
-- ---------------------------------------------------------------------------
create table public.step_entries (
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  entry_date  date not null,
  steps       int not null check (steps between 0 and 200000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, entry_date)
);
create trigger step_entries_updated_at before update on public.step_entries
  for each row execute function public.set_updated_at();

create table public.sleep_checkins (
  user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  entry_date     date not null,
  sleep_hours    numeric(4,2) not null check (sleep_hours between 0 and 24),
  sleep_quality  smallint not null check (sleep_quality between 1 and 5),
  energy_level   smallint not null check (energy_level between 1 and 5),
  notes          text check (char_length(notes) <= 500),
  updated_at     timestamptz not null default now(),
  primary key (user_id, entry_date)
);
create trigger sleep_checkins_updated_at before update on public.sleep_checkins
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Excel import audit trail
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  file_name     text not null,
  storage_path  text,
  target        text not null check (target in ('personal', 'shared')),
  total_rows    int not null default 0,
  inserted      int not null default 0,
  updated       int not null default 0,
  skipped       int not null default 0,
  invalid       int not null default 0,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Daily summary (security invoker → RLS applies; only the caller's rows)
-- ---------------------------------------------------------------------------
create or replace function public.daily_summary(p_start date, p_end date)
returns table (
  day                    date,
  calories               numeric,
  protein_g              numeric,
  carbs_g                numeric,
  fat_g                  numeric,
  fibre_g                numeric,
  food_entries           int,
  exercise_kcal          numeric,
  exercise_min           int,
  workouts               int,
  steps_during_exercise  int,
  steps                  int,
  sleep_hours            numeric,
  sleep_quality          smallint,
  energy_level           smallint
)
language sql stable security invoker set search_path = public
as $$
  with days as (
    select d::date as day from generate_series(p_start, p_end, interval '1 day') d
  ),
  f as (
    select entry_date, sum(calories) cal, sum(protein_g) p, sum(carbs_g) c, sum(fat_g) fa, sum(fibre_g) fi, count(*) n
    from public.food_entries
    where user_id = auth.uid() and entry_date between p_start and p_end
    group by entry_date
  ),
  w as (
    select log_date, sum(calories_burned) kcal, sum(duration_min) mins, count(*) n, sum(steps_during) sd
    from public.workout_logs
    where user_id = auth.uid() and log_date between p_start and p_end
    group by log_date
  )
  select
    days.day,
    coalesce(f.cal, 0), coalesce(f.p, 0), coalesce(f.c, 0), coalesce(f.fa, 0), coalesce(f.fi, 0),
    coalesce(f.n, 0)::int,
    coalesce(w.kcal, 0), coalesce(w.mins, 0)::int, coalesce(w.n, 0)::int, coalesce(w.sd, 0)::int,
    coalesce(s.steps, 0),
    sl.sleep_hours, sl.sleep_quality, sl.energy_level
  from days
  left join f on f.entry_date = days.day
  left join w on w.log_date = days.day
  left join public.step_entries s on s.user_id = auth.uid() and s.entry_date = days.day
  left join public.sleep_checkins sl on sl.user_id = auth.uid() and sl.entry_date = days.day
  where p_end >= p_start and p_end - p_start <= 400
  order by days.day;
$$;
