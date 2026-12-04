// Invoice reference: free text up to 31 UTF-8 bytes, stored as bytes32 (zero-padded).
import { hexToBytes, stringToHex, type Hex } from "viem";

export const MAX_REF_BYTES = 31;

export function encodeRef(text: string): Hex {
  const t = text.trim();
  const bytes = new TextEncoder().encode(t);
  if (bytes.length > MAX_REF_BYTES) throw new Error(`The reference is longer than ${MAX_REF_BYTES} bytes.`);
  return stringToHex(t, { size: 32 });
}

/** Text if the bytes32 is printable UTF-8 followed by zeros; otherwise the hex. */
export function decodeRef(ref: Hex): string {
  const bytes = hexToBytes(ref);
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  if (end === 0) return "";
  const body = bytes.slice(0, end);
  if (body.includes(0)) return ref;
  try {
    const s = new TextDecoder("utf-8", { fatal: true }).decode(body);
    return /^[^\u0000-\u001f\u007f]*$/.test(s) ? s : ref;
  } catch {
    return ref;
  }
}
