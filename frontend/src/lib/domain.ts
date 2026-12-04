// Reads the USDC EIP-712 domain from the token itself and checks it before anything is signed.
import { hashDomain, type Address, type Hex, type PublicClient } from "viem";
import { usdcAbi } from "@/abi/external";
import { usdcDomain, type UsdcDomain } from "./pay";

const EIP712_DOMAIN_TYPES = {
  EIP712Domain: [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
  ],
} as const;

export function domainSeparatorOf(domain: UsdcDomain): Hex {
  return hashDomain({ domain: { ...domain, chainId: BigInt(domain.chainId) }, types: EIP712_DOMAIN_TYPES });
}

type Reader = Pick<PublicClient, "readContract">;

/** name/version from the token; throws if they do not rebuild the token's DOMAIN_SEPARATOR. */
export async function readUsdcDomain(client: Reader, usdc: Address): Promise<UsdcDomain> {
  const [name, version, separator] = await Promise.all([
    client.readContract({ address: usdc, abi: usdcAbi, functionName: "name" }),
    client.readContract({ address: usdc, abi: usdcAbi, functionName: "version" }),
    client.readContract({ address: usdc, abi: usdcAbi, functionName: "DOMAIN_SEPARATOR" }),
  ]);
  const domain = usdcDomain(name, version, usdc);
  if (domainSeparatorOf(domain) !== separator)
    throw new Error("USDC domain mismatch: the token's DOMAIN_SEPARATOR does not match Fuji (43113).");
  return domain;
}
