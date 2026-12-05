"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { FOCUS_PAY_KEY, OPEN_PAY_EVENT } from "./site/SiteHeader";

/** Accepts `12`, `#12` or a pay link (`…/pay/12`, with or without ?tx=…). */
export function parseInvoiceInput(v: string): string | null {
  const t = v.trim();
  const m = t.match(/^#?(\d{1,20})$/) ?? t.match(/\/pay\/(\d{1,20})(?:[/?#]|$)/);
  return m ? m[1] : null;
}

/**
 * Landing hero actions: "Create an invoice" (primary) and "Pay an invoice", which opens the
 * invoice field in place. The header's "Pay an invoice" and a /#pay link open it too.
 */
export function PayLookup() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const openAndFocus = useCallback(() => {
    setOpen(true);
    // Focus after the field is rendered.
    requestAnimationFrame(() => {
      input.current?.focus();
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      form.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    });
  }, []);

  useEffect(() => {
    // /#pay: start open. Focus the field only when a link on another page asked for it (UM-4); a
    // typed URL or a reload keeps the page's own focus.
    let asked = false;
    try {
      asked = sessionStorage.getItem(FOCUS_PAY_KEY) === "1";
      sessionStorage.removeItem(FOCUS_PAY_KEY);
    } catch {}
    if (window.location.hash === "#pay") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the URL hash once after mount
      if (asked) openAndFocus();
      else setOpen(true);
    }
    const onHash = () => window.location.hash === "#pay" && openAndFocus();
    window.addEventListener("hashchange", onHash);
    window.addEventListener(OPEN_PAY_EVENT, openAndFocus);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener(OPEN_PAY_EVENT, openAndFocus);
    };
  }, [openAndFocus]);

  return (
    <>
      <div className="ctas">
        <Link className="btn btn-primary" href="/seller" id="cta-seller">
          Create an invoice
        </Link>
        {/* A disclosure, so a button (UM-5): Space works and it is announced as one. */}
        <button type="button" className="btn btn-secondary" id="cta-pay" aria-controls="pay" aria-expanded={open} onClick={openAndFocus}>
          Pay an invoice
        </button>
      </div>
      <p className="sub" style={{ margin: ".75rem 0 0" }}>
        No AVAX for your buyer · one signature · Ulak pays the buyer’s network fees
      </p>
      <form
        ref={form}
        className="payform"
        id="pay"
        noValidate
        hidden={!open}
        aria-labelledby="pay-label"
        onSubmit={(e) => {
          e.preventDefault();
          const id = parseInvoiceInput(value);
          if (!id) {
            setError("Enter an invoice number like 12, or paste the pay link your seller sent.");
            input.current?.focus();
            return;
          }
          router.push(`/pay/${id}`);
        }}
      >
        <label id="pay-label" htmlFor="inv-input">
          Got an invoice? Paste its link or number
        </label>
        <div className="row">
          <input
            ref={input}
            id="inv-input"
            autoComplete="off"
            placeholder="Pay link or invoice number, e.g. 12"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby="inv-error"
          />
          <button type="submit" className="btn btn-secondary" id="btn-open">
            Open invoice
          </button>
        </div>
        <p className="field-error" id="inv-error" aria-live="polite">
          {error}
        </p>
      </form>
    </>
  );
}
