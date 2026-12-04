import { describe, expect, it } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, encodeErrorResult, UserRejectedRequestError } from "viem";
import { payRouterAbi } from "@/abi/payRouter";
import { explainRevert, readableError } from "./errors";

function revert(data: `0x${string}`) {
  const cause = new ContractFunctionRevertedError({ abi: payRouterAbi, data, functionName: "pay" });
  return new ContractFunctionExecutionError(cause, { abi: payRouterAbi, functionName: "pay", args: [] });
}

describe("readableError", () => {
  it("custom error", () => {
    const data = encodeErrorResult({ abi: payRouterAbi, errorName: "InvoiceNonceMismatch" });
    expect(readableError(revert(data))).toMatch(/nonce does not match/);
  });

  it("reason string", () => {
    const data = encodeErrorResult({
      abi: [{ type: "error", name: "Error", inputs: [{ type: "string", name: "message" }] }],
      errorName: "Error",
      args: ["FiatTokenV2: authorization is expired"],
    });
    expect(readableError(revert(data))).toMatch(/expired/);
  });

  it("user rejection", () => {
    expect(readableError(new UserRejectedRequestError(new Error("x")))).toMatch(/rejected/);
    expect(readableError({ code: 4001 })).toMatch(/rejected/);
  });

  it("unknown reason keeps the raw text", () => {
    expect(explainRevert("Something")).toMatch(/Something/);
  });
});
