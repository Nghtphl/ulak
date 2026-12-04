import type { ReactNode } from "react";

/** One way to show empty / loading / error / disabled states, so every page looks the same. */
export function Loading({ what }: { what: string }) {
  return (
    <p data-state="loading" role="status">
      Loading {what}…
    </p>
  );
}
export function ErrorBox({ message, raw, children }: { message: string; raw?: string; children?: ReactNode }) {
  return (
    <div className="note error" data-state="error" role="alert">
      <strong>{message}</strong>
      {raw && raw !== message && (
        <details>
          <summary>Details</summary>
          <pre className="mono" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", fontSize: ".85rem" }}>
            {raw}
          </pre>
        </details>
      )}
      {children}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <p data-state="empty">{children}</p>;
}
export function Disabled({ reason }: { reason: string }) {
  return (
    <div className="note" data-state="disabled">
      <strong>Unavailable</strong>
      <p>{reason}</p>
    </div>
  );
}
export function Success({ children }: { children: ReactNode }) {
  return <div data-state="success">{children}</div>;
}
