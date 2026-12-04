// Test helper: build a raw log for an event, the way a node returns it.
import { encodeAbiParameters, encodeEventTopics, type Abi, type Address, type Hex } from "viem";

export function makeLog(abi: Abi, eventName: string, args: Record<string, unknown>, address: Address) {
  const ev = abi.find((x) => x.type === "event" && x.name === eventName);
  if (!ev || ev.type !== "event") throw new Error(eventName);
  const topics = encodeEventTopics({ abi: [ev], eventName, args } as never) as Hex[];
  const dataInputs = ev.inputs.filter((i) => !i.indexed);
  const data = encodeAbiParameters(dataInputs, dataInputs.map((i) => args[i.name!]) as never);
  return { address, topics: topics as [Hex, ...Hex[]], data };
}
