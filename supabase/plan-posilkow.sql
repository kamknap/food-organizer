-- Plan posiłków (2026-12-18). Uruchom raz w Supabase: SQL Editor > New query > Run.
-- Bez tej tabeli plan działa, ale zapisuje się tylko na jednym telefonie.

create table if not exists public.meal_plan (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  day date not null,
  meal text not null,
  recipe_id text not null,
  servings int not null default 2,
  leftover_of uuid,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.meal_plan to authenticated;

alter table public.meal_plan enable row level security;
drop policy if exists "members all" on public.meal_plan;
create policy "members all" on public.meal_plan for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));

do $$
begin
  alter publication supabase_realtime add table public.meal_plan;
exception when duplicate_object then null;
end $$;
