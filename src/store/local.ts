import type { TableName, Tables } from '../lib/types';
import type { Backend } from './backend';

const key = (t: TableName) => `spizarnia:${t}`;

function read<T extends TableName>(t: T): Tables[T][] {
  try {
    return JSON.parse(localStorage.getItem(key(t)) ?? '[]');
  } catch {
    return [];
  }
}

function write<T extends TableName>(t: T, rows: Tables[T][]) {
  localStorage.setItem(key(t), JSON.stringify(rows));
}

/** Tryb lokalny: dane tylko na tym urządzeniu. Inne karty widzą zmiany przez zdarzenie `storage`. */
export const localBackend: Backend = {
  kind: 'local',
  async list(t) {
    return read(t);
  },
  async insert(t, rows) {
    write(t, [...read(t), ...rows]);
  },
  async update(t, id, patch) {
    write(
      t,
      read(t).map((r) => (r.id === id ? { ...r, ...patch } : r)),
    );
  },
  async remove(t, ids) {
    write(
      t,
      read(t).filter((r) => !ids.includes(r.id)),
    );
  },
  subscribe(t, onChange) {
    const h = (e: StorageEvent) => e.key === key(t) && onChange();
    window.addEventListener('storage', h);
    return () => window.removeEventListener('storage', h);
  },
};
