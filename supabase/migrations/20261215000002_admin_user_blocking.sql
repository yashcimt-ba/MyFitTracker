alter table public.profiles
  add column is_blocked boolean not null default false;

create or replace function public.guard_profile_block_state()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.is_blocked is distinct from old.is_blocked
     and auth.uid() is not null
     and (new.id = auth.uid() or not public.is_admin()) then
    raise exception 'Only an admin can change another user''s blocked status' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger profiles_guard_block_state before update on public.profiles
  for each row execute function public.guard_profile_block_state();
