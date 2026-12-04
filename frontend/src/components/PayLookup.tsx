"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function PayLookup() {
  const router = useRouter();
  const [id, setId] = useState("");
  const valid = /^\d{1,20}$/.test(id.trim());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`/pay/${id.trim()}`);
      }}
    >
      <label>
        Invoice number <input inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} />
      </label>
      <button type="submit" disabled={!valid}>
        Pay an invoice
      </button>
    </form>
  );
}
