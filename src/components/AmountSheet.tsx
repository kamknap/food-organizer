import { useState } from 'react';
import { UNITS, type Unit } from '../lib/types';

interface Props {
  title: string;
  initialAmount?: number | null;
  initialUnit?: Unit | null;
  withExpiry?: boolean;
  initialExpiry?: string | null;
  confirmLabel: string;
  onConfirm: (v: { amount: number | null; unit: Unit | null; expires_on: string | null }) => void;
  onCancel: () => void;
}

/** Panel do podania ilości (i opcjonalnie daty ważności) produktu. */
export function AmountSheet({ title, initialAmount, initialUnit, withExpiry, initialExpiry, confirmLabel, onConfirm, onCancel }: Props) {
  const [amount, setAmount] = useState(initialAmount != null ? String(initialAmount) : '');
  const [unit, setUnit] = useState<Unit>(initialUnit ?? 'szt');
  const [expiry, setExpiry] = useState(initialExpiry ?? '');

  const submit = () => {
    const n = Number(amount.replace(',', '.'));
    onConfirm({
      amount: amount.trim() && Number.isFinite(n) ? n : null,
      unit: amount.trim() ? unit : null,
      expires_on: expiry || null,
    });
  };

  return (
    <form
      className="sheet"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="title">{title}</div>
      <div className="row">
        <input
          className="field grow"
          inputMode="decimal"
          placeholder="Ilość (opcjonalnie)"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          autoFocus
          aria-label="Ilość"
        />
        <select className="field" style={{ width: 120 }} value={unit} onChange={(e) => setUnit(e.target.value as Unit)} aria-label="Jednostka">
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>
      {withExpiry && (
        <>
          <label className="lbl" htmlFor="expiry">
            Ważne do (opcjonalnie)
          </label>
          <input id="expiry" className="field" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </>
      )}
      <div className="actions">
        <button className="btn" type="submit">
          {confirmLabel}
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Anuluj
        </button>
      </div>
    </form>
  );
}
