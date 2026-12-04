// Turn wallet / RPC / revert errors into one readable sentence. The raw message stays available
// for the "Send anyway" path and for debugging.
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";

const REVERTS: Record<string, string> = {
  // PayRouter
  BelowMinimumPayment: "The minimum payment is 0.01 USDC.",
  InvoiceNonceMismatch: "The signed nonce does not match this invoice, seller, amount and salt.",
  // InvoiceBook
  NotVerified: "This address is not KYC-verified.",
  BelowMinimumInvoice: "The minimum invoice is 0.01 USDC.",
  ZeroAmount: "The amount must be greater than zero.",
  NotSeller: "Only the seller of this invoice can do that.",
  NotOpen: "The invoice is not open.",
  NothingToWithdraw: "There is nothing to withdraw.",
  NotOperator: "Only an operator can send refunds.",
  RefundDone: "This refund was already sent.",
  // FiatToken v2.2 (EIP-3009)
  "FiatTokenV2: invalid signature": "The signature is not valid for this payment.",
  "FiatTokenV2: authorization is expired": "The signature has expired. Sign again.",
  "FiatTokenV2: authorization is not yet valid": "The signature is not valid yet.",
  "FiatTokenV2: authorization is used or canceled": "This signature was already used.",
  "FiatTokenV2: caller must be the payee": "The signature names a different receiver.",
  "ERC20: transfer amount exceeds balance": "The buyer's USDC balance on Fuji is too low.",
  "Pausable: paused": "USDC transfers are paused.",
  // ICTT
  "TokenHome: collateral needed for remote": "The bridge is not ready yet (collateral missing).",
};

export function explainRevert(nameOrReason: string): string {
  return REVERTS[nameOrReason] ?? `The transaction would revert: ${nameOrReason}`;
}

/** Revert name (custom error) or reason string, if the error is a decoded revert. */
export function revertReason(err: unknown): string | undefined {
  if (!(err instanceof BaseError)) return undefined;
  const r = err.walk((e) => e instanceof ContractFunctionRevertedError);
  if (!(r instanceof ContractFunctionRevertedError)) return undefined;
  return r.data?.errorName && r.data.errorName !== "Error" ? r.data.errorName : r.reason;
}

export function isUserRejection(err: unknown): boolean {
  if (err instanceof BaseError && err.walk((e) => e instanceof UserRejectedRequestError)) return true;
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 4001;
}

export function readableError(err: unknown): string {
  if (isUserRejection(err)) return "You rejected the request in the wallet.";
  const reason = revertReason(err);
  if (reason) return explainRevert(reason);
  if (err instanceof BaseError) return err.shortMessage;
  if (err instanceof Error) return err.message;
  return String(err);
}

/** Full text for the "Send anyway" / details view. */
export function rawError(err: unknown): string {
  if (err instanceof BaseError) return err.message;
  if (err instanceof Error) return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}
