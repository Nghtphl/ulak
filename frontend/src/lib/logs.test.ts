import { describe, expect, it } from "vitest";
import { parseAbiItem } from "viem";
import { chunkRanges, chunkRangesBackward, findLatestLog, scanLogs } from "./logs";

const event = parseAbiItem("event Withdrawn(address indexed seller, uint256 amountUsdc6)");

function fakeClient(head: bigint, hits: bigint[] = []) {
  const ranges: [bigint, bigint][] = [];
  return {
    ranges,
    getBlockNumber: async () => head,
    getLogs: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      if (toBlock > head) throw new Error("requested to block after last accepted block");
      ranges.push([fromBlock, toBlock]);
      return hits.filter((b) => b >= fromBlock && b <= toBlock).map((blockNumber) => ({ blockNumber }));
    },
  };
}

describe("chunkRanges", () => {
  it("covers the range in chunks", () => {
    expect(chunkRanges(0n, 250n, 100n)).toEqual([[0n, 99n], [100n, 199n], [200n, 250n]]);
    expect(chunkRanges(5n, 5n, 100n)).toEqual([[5n, 5n]]);
    expect(chunkRanges(6n, 5n, 100n)).toEqual([]);
  });
});

describe("chunkRangesBackward", () => {
  it("aligned to the head, newest first", () => {
    expect(chunkRangesBackward(0n, 250n, 100n)).toEqual([[151n, 250n], [51n, 150n], [0n, 50n]]);
  });
});

describe("scanLogs", () => {
  it("never exceeds the chunk size or the head", async () => {
    const c = fakeClient(1_234n, [3n, 1_200n]);
    const logs = await scanLogs(c as never, { address: "0x0000000000000000000000000000000000000001", event, fromBlock: 0n, toBlock: 99_999n, chunk: 500n });
    expect(logs).toHaveLength(2);
    expect(c.ranges.every(([a, b]) => b - a + 1n <= 500n && b <= 1_234n)).toBe(true);
    expect(c.ranges.at(-1)).toEqual([1_000n, 1_234n]);
  });
});

describe("findLatestLog", () => {
  it("searches newest first and stops at the first hit", async () => {
    const c = fakeClient(1_000n, [10n, 950n]);
    const log = await findLatestLog(c as never, { address: "0x0000000000000000000000000000000000000001", event, fromBlock: 0n, chunk: 100n });
    expect(log?.blockNumber).toBe(950n);
    expect(c.ranges).toEqual([[901n, 1_000n]]);
  });
});
