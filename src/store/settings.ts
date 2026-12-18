import { useEffect, useState } from 'react';

const KEY = 'spizarnia:settings';

export interface Settings {
  people: number;
}

const defaults: Settings = { people: 2 };

const read = (): Settings => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return defaults;
  }
};

const listeners = new Set<(s: Settings) => void>();

/** Ustawienia tego urządzenia (np. domyślna liczba osób). */
export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, setS] = useState(read);
  useEffect(() => {
    listeners.add(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  const update = (patch: Partial<Settings>) => {
    const next = { ...read(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((l) => l(next));
  };
  return [s, update];
}
