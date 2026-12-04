"use client";
import { useEffect, useRef, useState } from "react";
import { statusName } from "@/lib/invoice";

const LABEL: Record<string, string> = { Open: "Open", Partial: "Partially paid", Paid: "Paid", Cancelled: "Cancelled" };

/** Invoice status stamp. It is pressed (350 ms) only when the status changes while on screen. */
export function Stamp({ status, size = "md" }: { status: number; size?: "sm" | "md" }) {
  const name = statusName(status);
  const first = useRef(name);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    if (name !== first.current) setAnimate(true);
  }, [name]);
  return (
    <span className="stamp" data-s={name} data-size={size} data-animate={animate} role="status" key={animate ? name : undefined}>
      {LABEL[name] ?? name}
    </span>
  );
}

/** Static stamp for the labelled example receipt on the landing page. */
export function ExampleStamp({ label }: { label: "Paid" }) {
  return (
    <span className="stamp" data-s={label} data-size="sm" aria-hidden="true">
      {label}
    </span>
  );
}
