"use client";
import { useId, type ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "warn" | "danger" | "ghost" | "link";

/**
 * One button for every action. `loading` locks it (no double submit) and shows a spinner and text;
 * a disabled button says why underneath (`disabledReason`).
 */
export function Button({
  variant = "secondary",
  loading = false,
  loadingText,
  disabledReason,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  loading?: boolean;
  loadingText?: string;
  disabledReason?: string | null;
}) {
  const id = useId();
  const reason = !loading && disabled && disabledReason ? disabledReason : null;
  return (
    <>
      <button
        type="button"
        {...rest}
        className={`btn btn-${variant} ${className}`}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        aria-describedby={reason ? id : rest["aria-describedby"]}
      >
        <span className="spinner" aria-hidden="true" />
        <span>{loading && loadingText ? loadingText : children}</span>
      </button>
      {reason && (
        <p className="disabled-reason" id={id}>
          {reason}
        </p>
      )}
    </>
  );
}
