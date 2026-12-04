// Sends a simulated PayRouter.pay request with the platform's LOCAL account. simulateContract
// returns `request.account` as a json-rpc account (address only); passing that to writeContract
// would make viem call eth_sendTransaction, which public RPCs refuse. The local account forces
// signing here and eth_sendRawTransaction.
import type { Hex, LocalAccount, WalletClient } from "viem";
import { createMutex } from "./mutex";

export function createPlatformSender(wallet: WalletClient, account: LocalAccount) {
  if (account.type !== "local") throw new Error("platform account must be local");
  const serialize = createMutex();
  return (request: unknown): Promise<Hex> =>
    serialize(() => wallet.writeContract({ ...(request as object), account, chain: wallet.chain } as never));
}
