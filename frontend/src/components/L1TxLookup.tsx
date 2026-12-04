"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

/** Accepts a bare hash or any link that ends in one (e.g. a Builder Hub or /l1/tx/ link). */
export function parseTxHash(v: string): string | null {
  const m = v.trim().match(/(0x[0-9a-fA-F]{64})(?:[/?#]|$)/);
  return m ? m[1].toLowerCase() : null;
}

/** /l1/tx without a hash: paste one and open its page. */
export function L1TxLookup() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="payform"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const hash = parseTxHash(value);
        if (!hash) {
          setError("Enter a transaction hash: 0x followed by 64 hex characters.");
          input.current?.focus();
          return;
        }
        router.push(`/l1/tx/${hash}`);
      }}
    >
      <label htmlFor="tx-input">Transaction hash on Ulak L1</label>
      <div className="row">
        <input
          ref={input}
          id="tx-input"
          autoComplete="off"
          spellCheck={false}
          placeholder="0x…"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby="tx-error"
        />
        <button type="submit" className="btn btn-secondary">
          Open transaction
        </button>
      </div>
      <p className="field-error" id="tx-error" aria-live="polite">
        {error}
      </p>
    </form>
  );
}
