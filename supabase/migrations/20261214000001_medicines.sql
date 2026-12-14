-- Personal medicine schedules and daily taken/skipped records.
create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  dose text check (char_length(dose) <= 80),
  frequency text check (char_length(frequency) <= 80),
  instructions text check (char_length(instructions) <= 240),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.medicine_intakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  medicine_id uuid not null,
  entry_date date not null,
  status text not null check (status in ('taken', 'skipped')),
  created_at timestamptz not null default now(),
  foreign key (medicine_id, user_id) references public.medicines (id, user_id) on delete cascade,
  unique (medicine_id, entry_date)
);

create index medicines_user_idx on public.medicines (user_id, is_active);
create index medicine_intakes_user_date_idx on public.medicine_intakes (user_id, entry_date);

alter table public.medicines enable row level security;
alter table public.medicine_intakes enable row level security;

create policy medicines_owner_all on public.medicines for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy medicine_intakes_owner_all on public.medicine_intakes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.medicines, public.medicine_intakes to authenticated;
revoke all on public.medicines, public.medicine_intakes from anon;
