-- Per-user weekly gym schedule and dated set completion.
create table public.gym_plan_schedule (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- Monday = 0
  session_name text not null check (char_length(btrim(session_name)) between 1 and 80),
  updated_at timestamptz not null default now(),
  primary key (user_id, weekday)
);

create table public.gym_plan_progress (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  workout_date date not null,
  exercise_key text not null check (char_length(exercise_key) between 1 and 180),
  set_number smallint not null check (set_number between 0 and 30),
  completed boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, workout_date, exercise_key, set_number)
);

create index gym_plan_progress_date_idx on public.gym_plan_progress (user_id, workout_date);

create trigger gym_plan_schedule_updated_at before update on public.gym_plan_schedule
  for each row execute function public.set_updated_at();
create trigger gym_plan_progress_updated_at before update on public.gym_plan_progress
  for each row execute function public.set_updated_at();

alter table public.gym_plan_schedule enable row level security;
alter table public.gym_plan_progress enable row level security;

create policy gym_plan_schedule_all on public.gym_plan_schedule for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy gym_plan_progress_all on public.gym_plan_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.gym_plan_schedule, public.gym_plan_progress to authenticated;
revoke all on public.gym_plan_schedule, public.gym_plan_progress from anon;
