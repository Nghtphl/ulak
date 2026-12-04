// Playwright fixtures for the son_rotus suite.
// - Guard: any browser request to the real RPC hosts fails the test (D-04). The app must reach the
//   L1 only through /api/l1 and Fuji only through the URL inlined at build time (the proxy here).
// - Test wallet: an EIP-1193 provider injected into the page (window.ethereum + EIP-6963 announce,
//   shaped like MetaMask). Signing happens on the Node side through exposeBinding, so private keys
//   never enter the page, traces or screenshots. Behaviour switches let a test reject a signature,
//   reject a chain switch, change account or disconnect.
import { test as base, expect, type Page } from "@playwright/test";
import { createWalletClient, http, type Hex, type LocalAccount } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const FORBIDDEN_HOSTS = ["managed-nodes.avax.network", "api.avax-test.network"];

export type WalletOptions = {
  account?: LocalAccount; // signs for real
  address?: Hex; // address only (mock wallet): signatures are rejected or faked by `behavior`
  chainId?: number;
  rpc?: Record<number, string>; // where the wallet sends reads and transactions
  behavior?: {
    rejectSign?: boolean;
    rejectSwitch?: boolean;
    rejectConnect?: boolean;
    unknownChainOnSwitch?: boolean; // 4902 on the first switch to an unknown chain
  };
};

type WalletControl = {
  emit: (event: "accountsChanged" | "chainChanged" | "disconnect", payload: unknown) => Promise<void>;
  setBehavior: (b: WalletOptions["behavior"]) => Promise<void>;
  calls: () => Promise<{ method: string; params: unknown }[]>;
};

export async function installWallet(page: Page, opts: WalletOptions): Promise<WalletControl> {
  const address = (opts.account?.address ?? opts.address)!;
  let chainId = opts.chainId ?? 43113;
  let behavior = { ...(opts.behavior ?? {}) };
  const known = new Set<number>([43113, ...(behavior.unknownChainOnSwitch ? [] : [362699])]);
  const calls: { method: string; params: unknown }[] = [];
  const rpc = opts.rpc ?? { 43113: "http://127.0.0.1:8645/fuji", 362699: "http://127.0.0.1:8645/l1" };
  const err = (code: number, message: string) => ({ __error: { code, message } });

  await page.exposeBinding("__ulakWallet", async (_src, method: string, params: unknown[]) => {
    calls.push({ method, params });
    switch (method) {
      case "eth_requestAccounts":
        if (behavior.rejectConnect) return err(4001, "User rejected the request.");
        return [address];
      case "eth_accounts":
        return [address];
      case "eth_chainId":
        return `0x${chainId.toString(16)}`;
      case "wallet_switchEthereumChain": {
        if (behavior.rejectSwitch) return err(4001, "User rejected the request.");
        const id = Number((params[0] as { chainId: string }).chainId);
        if (!known.has(id)) return err(4902, "Unrecognized chain ID.");
        chainId = id;
        return null;
      }
      case "wallet_addEthereumChain": {
        if (behavior.rejectSwitch) return err(4001, "User rejected the request.");
        const id = Number((params[0] as { chainId: string }).chainId);
        known.add(id);
        chainId = id;
        return null;
      }
      case "eth_signTypedData_v4": {
        if (behavior.rejectSign) return err(4001, "User rejected the request.");
        if (!opts.account) return err(4100, "Mock wallet cannot sign.");
        const data = JSON.parse(params[1] as string);
        delete data.types.EIP712Domain;
        return await opts.account.signTypedData(data);
      }
      case "eth_sendTransaction": {
        if (behavior.rejectSign) return err(4001, "User rejected the request.");
        if (!opts.account) return err(4100, "Mock wallet cannot send.");
        const tx = params[0] as { to: Hex; data?: Hex; value?: Hex; gas?: Hex };
        const wallet = createWalletClient({ account: opts.account, transport: http(rpc[chainId]) });
        return await wallet.sendTransaction({
          to: tx.to,
          data: tx.data,
          value: tx.value ? BigInt(tx.value) : undefined,
          gas: tx.gas ? BigInt(tx.gas) : undefined,
          chain: null,
        });
      }
      default: {
        // Reads: forward to the chain's RPC (the proxy), like a real wallet does.
        const res = await fetch(rpc[chainId], {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
        const j = await res.json();
        return j.error ? { __error: j.error } : j.result;
      }
    }
  });

  await page.addInitScript(() => {
    type Listener = (p: unknown) => void;
    const listeners: Record<string, Listener[]> = {};
    const provider = {
      isMetaMask: true,
      _events: {},
      request: async ({ method, params }: { method: string; params?: unknown[] }) => {
        const r = await (window as unknown as { __ulakWallet: (m: string, p: unknown[]) => Promise<unknown> }).__ulakWallet(method, params ?? []);
        if (r && typeof r === "object" && "__error" in r) {
          const e = (r as { __error: { code: number; message: string } }).__error;
          throw Object.assign(new Error(e.message), { code: e.code });
        }
        if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") {
          const id = await provider.request({ method: "eth_chainId" });
          (listeners.chainChanged ?? []).forEach((l) => l(id));
        }
        return r;
      },
      on: (e: string, l: Listener) => {
        (listeners[e] ??= []).push(l);
        return provider;
      },
      removeListener: (e: string, l: Listener) => {
        listeners[e] = (listeners[e] ?? []).filter((x) => x !== l);
        return provider;
      },
      __emit: (e: string, p: unknown) => (listeners[e] ?? []).forEach((l) => l(p)),
    };
    (window as unknown as { ethereum: unknown }).ethereum = provider;
    const info = { uuid: "5e3c2b7a-0000-4000-8000-0000000000aa", name: "MetaMask", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "io.metamask" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });

  return {
    emit: async (event, payload) => {
      if (event === "chainChanged") chainId = Number(payload);
      await page.evaluate(([e, p]) => (window as unknown as { ethereum: { __emit: (e: string, p: unknown) => void } }).ethereum.__emit(e, p), [event, payload] as const);
    },
    setBehavior: async (b) => {
      behavior = { ...behavior, ...(b ?? {}) };
    },
    calls: async () => calls,
  };
}

export const test = base.extend<{ guard: string[] }>({
  guard: [
    async ({ page }, use) => {
      const hits: string[] = [];
      page.on("request", (r) => {
        const host = new URL(r.url()).hostname;
        if (FORBIDDEN_HOSTS.includes(host)) hits.push(r.url().replace(/\/ext\/.*/, "/ext/…"));
      });
      await use(hits);
      expect(hits, "the browser must not call the real RPC hosts directly").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export function accountFromEnv(name: string): LocalAccount | undefined {
  const k = process.env[name];
  return k ? privateKeyToAccount(k as Hex) : undefined;
}
