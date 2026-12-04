-- MyFit Tracker – Row Level Security

alter table public.profiles            enable row level security;
alter table public.goals               enable row level security;
alter table public.food_categories     enable row level security;
alter table public.foods               enable row level security;
alter table public.food_entries        enable row level security;
alter table public.exercise_categories enable row level security;
alter table public.exercises           enable row level security;
alter table public.workout_logs        enable row level security;
alter table public.step_entries        enable row level security;
alter table public.sleep_checkins      enable row level security;
alter table public.import_batches      enable row level security;

-- Profiles: users see/update themselves; admins can see and update everyone (role management).
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Goals: owner only.
create policy goals_all on public.goals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Reference data: readable by all signed-in users, writable by admins.
create policy food_categories_read on public.food_categories for select to authenticated using (true);
create policy food_categories_admin on public.food_categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy exercise_categories_read on public.exercise_categories for select to authenticated using (true);
create policy exercise_categories_admin on public.exercise_categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy exercises_read on public.exercises for select to authenticated using (true);
create policy exercises_insert on public.exercises for insert to authenticated with check (public.is_admin());
create policy exercises_update on public.exercises for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy exercises_delete on public.exercises for delete to authenticated using (public.is_admin());

-- Foods: shared library (owner_id is null) is visible to all and managed by admins;
-- custom foods are private to their owner.
create policy foods_select on public.foods for select to authenticated
  using (owner_id is null or owner_id = auth.uid());
create policy foods_insert on public.foods for insert to authenticated
  with check (owner_id = auth.uid() or (owner_id is null and public.is_admin()));
create policy foods_update on public.foods for update to authenticated
  using (owner_id = auth.uid() or (owner_id is null and public.is_admin()))
  with check (owner_id = auth.uid() or (owner_id is null and public.is_admin()));
create policy foods_delete on public.foods for delete to authenticated
  using (owner_id = auth.uid() or (owner_id is null and public.is_admin()));

-- Personal logs: owner only.
create policy food_entries_all on public.food_entries for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy workout_logs_all on public.workout_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy step_entries_all on public.step_entries for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy sleep_checkins_all on public.sleep_checkins for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy import_batches_all on public.import_batches for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Explicit grants (Supabase also grants these by default on the public schema).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.daily_summary(date, date) to authenticated;
grant execute on function public.is_admin() to authenticated;
revoke all on all tables in schema public from anon;
