import type { Unit } from './types';

/** Przeliczenie na jednostkę bazową (g, ml); pozostałe jednostki są nieprzeliczalne. */
const BASE: Partial<Record<Unit, { base: Unit; factor: number }>> = {
  g: { base: 'g', factor: 1 },
  kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
  l: { base: 'ml', factor: 1000 },
};

/** Zamienia ilość na jednostkę docelową, jeśli to możliwe. */
export function convert(amount: number, from: Unit, to: Unit): number | null {
  if (from === to) return amount;
  const a = BASE[from];
  const b = BASE[to];
  if (a && b && a.base === b.base) return (amount * a.factor) / b.factor;
  return null;
}

const FRACTIONS: [number, string][] = [
  [0.25, '¼'],
  [0.5, '½'],
  [0.75, '¾'],
  [1 / 3, '⅓'],
  [2 / 3, '⅔'],
];

/** Zaokrąglenie do wartości sensownych w kuchni. */
export function roundAmount(amount: number, unit?: Unit | null): number {
  if (unit === 'g' || unit === 'ml') {
    if (amount >= 100) return Math.round(amount / 10) * 10;
    if (amount >= 20) return Math.round(amount / 5) * 5;
    return Math.max(1, Math.round(amount));
  }
  if (unit === 'kg' || unit === 'l') return Math.round(amount * 100) / 100;
  if (amount >= 3) return Math.round(amount * 2) / 2;
  return Math.max(0.25, Math.round(amount * 4) / 4);
}

export function formatNumber(n: number): string {
  const whole = Math.floor(n);
  const frac = n - whole;
  if (frac < 0.01) return String(whole);
  const f = FRACTIONS.find(([v]) => Math.abs(v - frac) < 0.02);
  if (f) return (whole ? String(whole) : '') + f[1];
  return n.toLocaleString('pl-PL', { maximumFractionDigits: 2 });
}

/** Polska odmiana jednostek, np. 1 łyżka, 2 łyżki, 5 łyżek. */
const FORMS: Partial<Record<Unit, [string, string, string]>> = {
  łyżka: ['łyżka', 'łyżki', 'łyżek'],
  łyżeczka: ['łyżeczka', 'łyżeczki', 'łyżeczek'],
  szczypta: ['szczypta', 'szczypty', 'szczypt'],
  garść: ['garść', 'garście', 'garści'],
  ząbek: ['ząbek', 'ząbki', 'ząbków'],
  opak: ['opak.', 'opak.', 'opak.'],
  plaster: ['plaster', 'plastry', 'plastrów'],
  szt: ['szt.', 'szt.', 'szt.'],
};

export function unitLabel(unit: Unit, amount: number): string {
  const forms = FORMS[unit];
  if (!forms) return unit;
  if (!Number.isInteger(amount)) return forms[1];
  if (amount === 1) return forms[0];
  const d = amount % 10;
  const t = amount % 100;
  if (d >= 2 && d <= 4 && (t < 12 || t > 14)) return forms[1];
  return forms[2];
}

export function formatQuantity(amount: number | null | undefined, unit: Unit | null | undefined): string {
  if (amount == null) return '';
  const n = roundAmount(amount, unit);
  if (!unit) return formatNumber(n);
  return `${formatNumber(n)} ${unitLabel(unit, n)}`;
}
