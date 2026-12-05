import { describe, expect, it, vi } from "vitest";
import { NetworkSwitchRejectedError, addChainParams, ensureChain, isUnknownChainError, type Eip1193 } from "./chain-switch";

function wallet(opts: { chain: number; known: number[] }) {
  let chain = opts.chain;
  const known = new Set(opts.known);
  const calls: string[] = [];
  const provider: Eip1193 = {
    request: vi.fn(async ({ method, params }: { method: string; params?: unknown }) => {
      calls.push(method);
      const p = (params as { chainId: string }[] | undefined)?.[0];
      if (method === "eth_chainId") return `0x${chain.toString(16)}`;
      if (method === "wallet_switchEthereumChain") {
        const id = Number(p!.chainId);
        if (!known.has(id)) throw { code: -32603, data: { originalError: { code: 4902 } } };
        chain = id;
        return null;
      }
      if (method === "wallet_addEthereumChain") {
        known.add(Number(p!.chainId));
        return null;
      }
      throw new Error(method);
    }),
  };
  return { provider, calls };
}

describe("ensureChain", () => {
  it("does nothing when already on the chain", async () => {
    const w = wallet({ chain: 43113, known: [43113] });
    await ensureChain(w.provider, 43113);
    expect(w.calls).toEqual(["eth_chainId"]);
  });

  it("switches to a known chain", async () => {
    const w = wallet({ chain: 1, known: [1, 43113] });
    await ensureChain(w.provider, 43113);
    expect(w.calls).toEqual(["eth_chainId", "wallet_switchEthereumChain", "eth_chainId"]);
  });

  it("adds an unknown chain (nested 4902) and switches", async () => {
    const w = wallet({ chain: 1, known: [1] });
    await ensureChain(w.provider, 43113);
    expect(w.calls).toEqual([
      "eth_chainId",
      "wallet_switchEthereumChain",
      "wallet_addEthereumChain",
      "wallet_switchEthereumChain",
      "eth_chainId",
    ]);
  });

  it("passes through a user rejection (4001)", async () => {
    const provider: Eip1193 = {
      request: async ({ method }) => {
        if (method === "eth_chainId") return "0x1";
        throw { code: 4001, message: "User rejected" };
      },
    };
    // F-008: its own error, not something the pay page can mistake for a refused signature.
    await expect(ensureChain(provider, 43113)).rejects.toThrow(/did not switch your wallet to Avalanche Fuji, so nothing was signed/);
    await expect(ensureChain(provider, 43113)).rejects.toBeInstanceOf(NetworkSwitchRejectedError);
    await expect(ensureChain(provider, 43113)).rejects.not.toHaveProperty("code");
  });
});

describe("helpers", () => {
  it("isUnknownChainError", () => {
    expect(isUnknownChainError({ code: 4902 })).toBe(true);
    expect(isUnknownChainError({ cause: { code: 4902 } })).toBe(true);
    expect(isUnknownChainError({ code: 4001 })).toBe(false);
    expect(isUnknownChainError(null)).toBe(false);
  });

  it("Fuji add params", () => {
    expect(addChainParams(43113)).toMatchObject({
      chainId: "0xa869",
      nativeCurrency: { symbol: "AVAX", decimals: 18 },
      blockExplorerUrls: ["https://testnet.snowtrace.io"],
    });
  });

  it("Ulak L1 cannot be added without an RPC URL (none in the test env)", () => {
    expect(addChainParams(362699)).toBeNull();
  });
});
