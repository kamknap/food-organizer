-- Historia dań (2026-12-28). Uruchom raz w Supabase: SQL Editor > New query > Run.
-- Bez tej tabeli podpowiedzi działają, ale każdy telefon pamięta tylko swoje wybory.

create table if not exists public.meal_history (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  recipe_id text not null,
  title text not null,
  ingredients text[] not null default '{}',
  action text not null check (action in ('taken', 'cooked', 'rejected')),
  day date not null,
  author text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists meal_history_recent on public.meal_history (household_id, created_at desc);

grant select, insert, update, delete on public.meal_history to authenticated;

alter table public.meal_history enable row level security;
drop policy if exists "members all" on public.meal_history;
create policy "members all" on public.meal_history for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));

do $$
begin
  alter publication supabase_realtime add table public.meal_history;
exception when duplicate_object then null;
end $$;
