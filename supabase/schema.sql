-- Schemat bazy dla Spiżarni. Wklej całość w Supabase: SQL Editor → New query → Run.
-- Wszystkie dane należą do "gospodarstwa" (household); widzą je tylko jego członkowie.

create extension if not exists pgcrypto;

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Dom',
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.fridge_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  ingredient_id text,
  name text not null,
  amount numeric,
  unit text,
  expires_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  ingredient_id text,
  name text not null,
  amount numeric,
  unit text,
  checked boolean not null default false,
  added_by text,
  created_at timestamptz not null default now()
);

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  recipe_id text not null,
  created_at timestamptz not null default now(),
  unique (household_id, recipe_id)
);

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null,
  meal_types text[] not null default '{}',
  tags text[] not null default '{}',
  servings int not null default 2,
  time_min int,
  ingredients jsonb not null default '[]',
  steps jsonb not null default '[]',
  source text not null default 'user',
  created_at timestamptz not null default now()
);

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

-- Nowe projekty Supabase nie nadają już automatycznie uprawnień do tabel;
-- dostęp do wierszy i tak ograniczają zasady RLS poniżej.
grant usage on schema public to authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.fridge_items, public.shopping_items, public.favorites, public.recipes, public.meal_plan, public.food_profiles, public.meal_history to authenticated;

-- Czy zalogowany użytkownik należy do gospodarstwa.
create or replace function public.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from household_members where household_id = hid and user_id = auth.uid());
$$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.fridge_items enable row level security;
alter table public.shopping_items enable row level security;
alter table public.favorites enable row level security;
alter table public.recipes enable row level security;
alter table public.meal_plan enable row level security;
alter table public.food_profiles enable row level security;
alter table public.meal_history enable row level security;

drop policy if exists "members read household" on public.households;
create policy "members read household" on public.households
  for select using (public.is_member(id));

drop policy if exists "members read members" on public.household_members;
create policy "members read members" on public.household_members
  for select using (public.is_member(household_id));

do $$
declare t text;
begin
  foreach t in array array['fridge_items', 'shopping_items', 'favorites', 'recipes', 'meal_plan', 'food_profiles', 'meal_history'] loop
    execute format('drop policy if exists "members all" on public.%I', t);
    execute format(
      'create policy "members all" on public.%I for all using (public.is_member(household_id)) with check (public.is_member(household_id))',
      t
    );
  end loop;
end $$;

-- Utworzenie gospodarstwa: twórca od razu zostaje członkiem.
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Musisz być zalogowany'; end if;
  insert into households(name) values (coalesce(nullif(p_name, ''), 'Dom')) returning id into hid;
  insert into household_members(household_id, user_id, display_name) values (hid, auth.uid(), p_display_name);
  return hid;
end $$;

-- Dołączenie do gospodarstwa kodem zaproszenia.
create or replace function public.join_household(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Musisz być zalogowany'; end if;
  select id into hid from households where invite_code = upper(trim(p_code));
  if hid is null then raise exception 'Nie ma gospodarstwa z takim kodem'; end if;
  insert into household_members(household_id, user_id, display_name)
    values (hid, auth.uid(), p_display_name)
    on conflict do nothing;
  return hid;
end $$;

grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;

-- Synchronizacja na żywo między telefonami.
do $$
declare t text;
begin
  foreach t in array array['fridge_items', 'shopping_items', 'favorites', 'recipes', 'meal_plan', 'food_profiles', 'meal_history'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
