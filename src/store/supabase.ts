import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { TableName } from '../lib/types';
import type { Backend } from './backend';

// Akceptujemy też adres skopiowany z końcówką /rest/v1/.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;

export function supabaseBackend(client: SupabaseClient, householdId: string): Backend {
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };
  return {
    kind: 'supabase',
    async list(t) {
      const rows = client.from(t).select('*').eq('household_id', householdId);
      // Historia rośnie bez końca, a liczą się ostatnie miesiące.
      const { data, error } = await (t === 'meal_history'
        ? rows.order('created_at', { ascending: false }).limit(600)
        : rows.order('created_at', { ascending: true }));
      check(error);
      return (data ?? []) as never;
    },
    async insert(t, rows) {
      const { error } = await client.from(t).insert(rows.map((r) => ({ ...r, household_id: householdId })));
      check(error);
    },
    async update(t, id, patch) {
      const { error } = await client.from(t).update(patch as never).eq('id', id);
      check(error);
    },
    async remove(t, ids) {
      const { error } = await client.from(t).delete().in('id', ids);
      check(error);
    },
    subscribe(t: TableName, onChange) {
      const channel = client
        .channel(`${t}:${householdId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: t, filter: `household_id=eq.${householdId}` }, () =>
          onChange(),
        )
        // Usunięcia nie niosą household_id, więc nasłuchujemy ich osobno.
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: t }, () => onChange())
        .subscribe();
      return () => {
        client.removeChannel(channel);
      };
    },
  };
}
