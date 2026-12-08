-- MyFit Tracker – water intake tracking
-- Users log individual drinks (e.g. a 250 ml glass); the day's total is the sum.

-- ---------------------------------------------------------------------------
-- Daily water goal
-- ---------------------------------------------------------------------------
alter table public.goals
  add column water_ml int not null default 2500 check (water_ml between 0 and 10000);

-- ---------------------------------------------------------------------------
-- Water entries (many per user per day)
-- ---------------------------------------------------------------------------
create table public.water_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  entry_date  date not null,
  amount_ml   int not null check (amount_ml between 1 and 5000),
  created_at  timestamptz not null default now()
);

create index water_entries_user_date_idx on public.water_entries (user_id, entry_date);

alter table public.water_entries enable row level security;

create policy water_entries_all on public.water_entries for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.water_entries to authenticated;
revoke all on public.water_entries from anon;

-- ---------------------------------------------------------------------------
-- daily_summary gains a water_ml column (return type changes → drop & recreate)
-- ---------------------------------------------------------------------------
drop function public.daily_summary(date, date);

create function public.daily_summary(p_start date, p_end date)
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
  energy_level           smallint,
  water_ml               int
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
  ),
  h as (
    select entry_date, sum(amount_ml) ml
    from public.water_entries
    where user_id = auth.uid() and entry_date between p_start and p_end
    group by entry_date
  )
  select
    days.day,
    coalesce(f.cal, 0), coalesce(f.p, 0), coalesce(f.c, 0), coalesce(f.fa, 0), coalesce(f.fi, 0),
    coalesce(f.n, 0)::int,
    coalesce(w.kcal, 0), coalesce(w.mins, 0)::int, coalesce(w.n, 0)::int, coalesce(w.sd, 0)::int,
    coalesce(s.steps, 0),
    sl.sleep_hours, sl.sleep_quality, sl.energy_level,
    coalesce(h.ml, 0)::int
  from days
  left join f on f.entry_date = days.day
  left join w on w.log_date = days.day
  left join h on h.entry_date = days.day
  left join public.step_entries s on s.user_id = auth.uid() and s.entry_date = days.day
  left join public.sleep_checkins sl on sl.user_id = auth.uid() and sl.entry_date = days.day
  where p_end >= p_start and p_end - p_start <= 400
  order by days.day;
$$;

grant execute on function public.daily_summary(date, date) to authenticated;
