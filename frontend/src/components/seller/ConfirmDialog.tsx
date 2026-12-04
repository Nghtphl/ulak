"use client";
import { useEffect, useRef } from "react";

/** Native <dialog> for destructive actions. Focus starts on the safe button; Esc closes. */
export function ConfirmDialog({
  open,
  title,
  text,
  keepLabel,
  confirmLabel,
  onKeep,
  onConfirm,
}: {
  open: boolean;
  title: string;
  text: string;
  keepLabel: string;
  confirmLabel: string;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      keep.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="confirm" aria-labelledby="dlg-title" onClose={onKeep}>
      <h3 id="dlg-title">{title}</h3>
      <p>{text}</p>
      <div className="dlg-actions">
        <button ref={keep} type="button" className="btn btn-secondary" onClick={onKeep}>
          {keepLabel}
        </button>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
