-- Jednorazowa poprawka dla bazy założonej 18.12.2026: brakujące uprawnienia do tabel.
grant usage on schema public to authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.fridge_items, public.shopping_items, public.favorites, public.recipes to authenticated;

-- Przez błąd aplikacja mogła założyć kilka pustych gospodarstw. Zostawiamy każdemu najstarsze.
delete from public.households h
where exists (
  select 1 from public.household_members m
  where m.household_id = h.id
    and exists (
      select 1 from public.household_members m2
      where m2.user_id = m.user_id and m2.created_at < m.created_at
    )
);
