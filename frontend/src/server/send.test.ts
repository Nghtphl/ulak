// The platform key must sign locally and broadcast with eth_sendRawTransaction. Everything runs
// against an in-memory transport; nothing reaches a network.
import { describe, expect, it } from "vitest";
import { createPublicClient, createWalletClient, custom, keccak256, toBytes, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { payRouterAbi } from "@/abi/payRouter";
import { fuji } from "@/config/chains";
import { createPlatformSender } from "./send";

const RAW_TX_HASH = ("0x" + "cd".repeat(32)) as Hex;

function fakeNode() {
  const methods: string[] = [];
  const transport = custom({
    async request({ method }: { method: string }) {
      methods.push(method);
      switch (method) {
        case "eth_chainId": return "0xa869";
        case "eth_call": return "0x";
        case "eth_getTransactionCount": return "0x5";
        case "eth_estimateGas": return "0x55b6b";
        case "eth_maxPriorityFeePerGas": return "0x1";
        case "eth_gasPrice": return "0xa0";
        case "eth_getBlockByNumber": return { baseFeePerGas: "0xa", number: "0x1", timestamp: "0x1", hash: "0x" + "00".repeat(32), transactions: [] };
        case "eth_sendRawTransaction": return RAW_TX_HASH;
        default: throw new Error(`unexpected ${method}`);
      }
    },
  });
  return { methods, transport };
}

describe("platform sender", () => {
  it("signs locally (eth_sendRawTransaction), never eth_sendTransaction, even with a simulated request", async () => {
    const node = fakeNode();
    const account = privateKeyToAccount(keccak256(toBytes("ulak.tests.platform")));
    const pub = createPublicClient({ chain: fuji, transport: node.transport });
    const wallet = createWalletClient({ account, chain: fuji, transport: node.transport });
    // Same shape as /api/pay: simulate with the address only, then send the returned request.
    const { request } = await pub.simulateContract({
      account: account.address,
      address: "0x5555555555555555555555555555555555555555",
      abi: payRouterAbi,
      functionName: "setGasLimits",
      args: [310_000n, 162_000n],
    });
    expect(request.account.type).toBe("json-rpc");
    const hash = await createPlatformSender(wallet, account)(request);
    expect(hash).toBe(RAW_TX_HASH);
    expect(node.methods).toContain("eth_sendRawTransaction");
    expect(node.methods).not.toContain("eth_sendTransaction");
  });

  it("documents the trap: sending the simulated request as-is goes to eth_sendTransaction", async () => {
    const node = fakeNode();
    const account = privateKeyToAccount(keccak256(toBytes("ulak.tests.platform")));
    const pub = createPublicClient({ chain: fuji, transport: node.transport });
    const wallet = createWalletClient({ account, chain: fuji, transport: node.transport });
    const { request } = await pub.simulateContract({
      account: account.address,
      address: "0x5555555555555555555555555555555555555555",
      abi: payRouterAbi,
      functionName: "setGasLimits",
      args: [310_000n, 162_000n],
    });
    await expect(wallet.writeContract(request)).rejects.toThrow();
    expect(node.methods).toContain("eth_sendTransaction");
  });
});
