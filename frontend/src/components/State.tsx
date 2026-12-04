import type { ReactNode } from "react";

/** One way to show empty / loading / error / disabled states, so the design can style them all. */
export function Loading({ what }: { what: string }) {
  return <p data-state="loading">Loading {what}...</p>;
}
export function ErrorBox({ message, raw }: { message: string; raw?: string }) {
  return (
    <div data-state="error" role="alert">
      <p>{message}</p>
      {raw && raw !== message && (
        <details>
          <summary>Details</summary>
          <pre>{raw}</pre>
        </details>
      )}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p data-state="empty">{children}</p>;
}
export function Disabled({ reason }: { reason: string }) {
  return <p data-state="disabled">Unavailable: {reason}</p>;
}
export function Success({ children }: { children: ReactNode }) {
  return <div data-state="success">{children}</div>;
}
