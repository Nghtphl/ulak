"use client";
import { ProofGrid } from "./ProofGrid";
import { ReserveStrip } from "./ReserveStrip";
import { useProofValues } from "./useProofValues";

export function LiveProofGrid({ className }: { className?: string }) {
  return <ProofGrid values={useProofValues()} className={className} />;
}

export function LiveReserveStrip() {
  return <ReserveStrip values={useProofValues()} />;
}
