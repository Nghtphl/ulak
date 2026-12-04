"use client";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { contracts } from "@/config/contracts";
import { l1Client } from "@/lib/clients";

/** InvoiceBook.isOperator(connected address). `undefined` while unknown or not deployed. */
export function useIsOperator() {
  const { address } = useConnection();
  const book = contracts.invoiceBook;
  const q = useQuery({
    queryKey: ["operator", address],
    queryFn: () => l1Client!.readContract({ address: book!, abi: invoiceBookAbi, functionName: "isOperator", args: [address!] }),
    enabled: !!address && !!book && !!l1Client,
  });
  return { address, isOperator: q.data, isPending: !!address && !!book && !!l1Client && q.isPending, error: q.error };
}
