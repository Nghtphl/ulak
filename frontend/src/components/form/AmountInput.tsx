"use client";

/** USDC amount field: 6 decimals, the unit inside the box, error and hint lines under it. */
export function AmountInput({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  disabled,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: string | null;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <>
      <label className="field" htmlFor={id}>
        <span>{label}</span>
        <span className="input-wrap">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-error ${id}-hint`}
          />
          <span className="unit">USDC</span>
        </span>
      </label>
      <p className="field-error" id={`${id}-error`} aria-live="polite" hidden={!error}>
        {error}
      </p>
      <p className="field-hint" id={`${id}-hint`} aria-live="polite" hidden={!hint}>
        {hint}
      </p>
    </>
  );
}
