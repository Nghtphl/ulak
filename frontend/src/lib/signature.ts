import { type Hex, parseCompactSignature, parseSignature, size } from "viem";

/**
 * Wallet signatures in the one form USDC's ECRecover accepts: 65 bytes r ‖ s ‖ v with v = 27 or 28.
 * Some wallets (Core) return v as yParity 0/1, and EIP-2098 compact signatures are 64 bytes
 * (r ‖ yParityAndS); FiatToken reverts on both with "ECRecover: invalid signature 'v' value".
 * Anything else (e.g. an ERC-1271 contract signature) is returned unchanged.
 */
export function normalizeSignature(sig: Hex): Hex {
  const n = size(sig);
  if (n === 64) {
    const { r, yParityAndS } = parseCompactSignature(sig);
    const yParity = BigInt(yParityAndS) >> 255n;
    const s = BigInt(yParityAndS) & ((1n << 255n) - 1n);
    return join(r, s, Number(yParity));
  }
  if (n !== 65) return sig;
  const p = parseSignature(sig);
  const yParity = p.yParity ?? (p.v !== undefined ? Number(p.v >= 27n ? p.v - 27n : p.v) : 0);
  return join(p.r, BigInt(p.s), yParity);
}

function join(r: Hex, s: bigint, yParity: number): Hex {
  return `0x${r.slice(2).padStart(64, "0")}${s.toString(16).padStart(64, "0")}${(27 + yParity).toString(16)}` as Hex;
}
