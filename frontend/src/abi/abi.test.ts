// Hand-written event ABIs must hash to the same topics as the Solidity sources
// (values from `forge inspect … events` on icm-contracts v1.0.9).
import { describe, expect, it } from "vitest";
import { toEventSelector } from "viem";
import { teleporterAbi, tokenTransferrerCallAbi } from "./external";

const expected: Record<string, string> = {
  MessageExecuted: "0x34795cc6b122b9a0ae684946319f1e14a577b4e8f9b3dda9ac94c21a54d3188c",
  MessageExecutionFailed: "0x4619adc1017b82e02eaefac01a43d50d6d8de4460774bc370c3ff0210d40c985",
  ReceiveCrossChainMessage: "0x292ee90bbaf70b5d4936025e09d56ba08f3e421156b6a568cf3c2840d9343e34",
  SendCrossChainMessage: "0x2a211ad4a59ab9d003852404f9c57c690704ee755f3c79d2c2812ad32da99df8",
  CallFailed: "0xb9eaeae386d339f8115782f297a9e5f0e13fb587cd6b0d502f113cb8dd4d6cb0",
  CallSucceeded: "0x104deb555f67e63782bb817bc26c39050894645f9b9f29c4be8ae68d0e8b7ff4",
};

describe("external event ABIs", () => {
  for (const e of [...teleporterAbi, ...tokenTransferrerCallAbi]) {
    if (e.type !== "event") continue;
    it(e.name, () => expect(toEventSelector(e)).toBe(expected[e.name]));
  }
});
