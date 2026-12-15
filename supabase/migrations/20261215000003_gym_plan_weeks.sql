-- Store a user's editable plan for each individual Monday-starting week.
create table public.gym_plan_weeks (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  plan_data jsonb not null check (jsonb_typeof(plan_data) = 'object' and pg_column_size(plan_data) <= 1000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

create trigger gym_plan_weeks_updated_at before update on public.gym_plan_weeks
  for each row execute function public.set_updated_at();

alter table public.gym_plan_weeks enable row level security;
create policy gym_plan_weeks_all on public.gym_plan_weeks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.gym_plan_weeks to authenticated;
revoke all on public.gym_plan_weeks from anon;
