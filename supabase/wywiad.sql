-- Wywiad jedzeniowy (2026-12-18). Uruchom raz w Supabase: SQL Editor > New query > Run.
-- Bez tej tabeli wywiad działa, ale profil zapisuje się tylko na jednym telefonie.

create table if not exists public.food_profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  author text not null,
  answers jsonb not null default '{}',
  summary text not null default '',
  avoid text[] not null default '{}',
  prefer text[] not null default '{}',
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.food_profiles to authenticated;

alter table public.food_profiles enable row level security;
drop policy if exists "members all" on public.food_profiles;
create policy "members all" on public.food_profiles for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));

do $$
begin
  alter publication supabase_realtime add table public.food_profiles;
exception when duplicate_object then null;
end $$;
