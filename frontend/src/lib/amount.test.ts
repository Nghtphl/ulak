import { describe, expect, it } from "vitest";
import { formatUsdc, parseUsdc, unpayableRest } from "./amount";

const ok = (s: string) => {
  const r = parseUsdc(s);
  if (!r.ok) throw new Error(`${s}: ${r.error}`);
  return r.value;
};
const err = (s: string, opts?: Parameters<typeof parseUsdc>[1]) => {
  const r = parseUsdc(s, opts);
  if (r.ok) throw new Error(`${s} parsed to ${r.value}`);
  return r.error;
};

describe("parseUsdc", () => {
  it("dot and comma decimals", () => {
    expect(ok("12.5")).toBe(12_500_000n);
    expect(ok("12,5")).toBe(12_500_000n);
    expect(ok("0.01")).toBe(10_000n);
    expect(ok("0,010000")).toBe(10_000n);
    expect(ok(".5")).toBe(500_000n);
    expect(ok("7.")).toBe(7_000_000n);
    expect(ok(" 3 ")).toBe(3_000_000n);
    expect(ok("10000")).toBe(10_000_000_000n);
  });

  it("minimum 0.01 USDC", () => {
    expect(err("0.009999")).toMatch(/minimum is 0.01/);
    expect(err("0")).toMatch(/minimum/);
  });

  it("maximum (10,000 USDC by default)", () => {
    expect(err("10000.000001")).toMatch(/maximum is 10000/);
    expect(parseUsdc("50000", { max: 2n ** 128n - 1n }).ok).toBe(true);
  });

  it("uint128 overflow", () => {
    expect(err("340282366920938463463374607431768.211456", { max: 2n ** 200n })).toMatch(/too large/);
    expect(err("9".repeat(60), { max: 2n ** 200n })).toMatch(/too large/);
  });

  it("rejects bad input", () => {
    expect(err("")).toMatch(/Enter/);
    expect(err("-1")).toMatch(/negative/);
    expect(err("+1")).toMatch(/digits/);
    expect(err("1e5")).toMatch(/digits/);
    expect(err("1.000.000")).toMatch(/digits/);
    expect(err("1,000.5")).toMatch(/digits/);
    expect(err("1 000")).toMatch(/digits/);
    expect(err("0x10")).toMatch(/digits/);
    expect(err(".")).toMatch(/digits/);
    expect(err("1.0000001")).toMatch(/6 decimals/);
  });
});

describe("formatUsdc", () => {
  it("formats", () => {
    expect(formatUsdc(12_500_000n)).toBe("12.5");
    expect(formatUsdc(10_000n)).toBe("0.01");
    expect(formatUsdc(1n)).toBe("0.000001");
    expect(formatUsdc(3_000_000n)).toBe("3");
    expect(formatUsdc(0n)).toBe("0");
  });
  it("round-trips", () => {
    for (const v of [10_000n, 123_456_789n, 10_000_000_000n]) expect(ok(formatUsdc(v))).toBe(v);
  });
});

describe("unpayableRest (F-007)", () => {
  it("allows paying everything, or leaving at least the minimum", () => {
    expect(unpayableRest(10_000_000n, 10_000_000n)).toBeNull();
    expect(unpayableRest(9_990_000n, 10_000_000n)).toBeNull();
  });
  it("refuses a rest below the minimum and says what works", () => {
    expect(unpayableRest(9_995_000n, 10_000_000n)).toMatch(/leave 0\.005 USDC due.*at most 9\.99 USDC/);
    expect(unpayableRest(10_000n, 15_000n)).toMatch(/Pay the full 0\.015 USDC/);
  });
});
