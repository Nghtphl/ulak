import { describe, expect, it } from "vitest";
import { pad } from "viem";
import { decodeRef, encodeRef } from "./ref";

describe("invoice ref", () => {
  it("round-trips text, including Turkish characters", () => {
    for (const s of ["INV-2026-001", "Fatura ğüşiöç", ""]) expect(decodeRef(encodeRef(s))).toBe(s);
  });
  it("rejects more than 31 bytes", () => {
    expect(() => encodeRef("x".repeat(32))).toThrow(/31/);
    expect(() => encodeRef("ş".repeat(16))).toThrow(/31/);
  });
  it("shows non-text refs as hex", () => {
    const h = pad("0xff01", { size: 32, dir: "right" });
    expect(decodeRef(h)).toBe(h);
  });
});
