const BASE = "https://mempool.space/api";

export type BlockInfo = {
  height: number;
  id: string; // block hash
  timestamp: number;
  pool_name: string;
};

/** Current chain tip height. */
export async function getCurrentBlockHeight(): Promise<number> {
  const res = await fetch(`${BASE}/blocks/tip/height`);
  if (!res.ok) throw new Error(`mempool.space error: ${res.status}`);
  return parseInt(await res.text(), 10);
}

/** Mining pool that found a given block. */
export async function getBlockMiningPool(heightOrHash: number | string): Promise<string> {
  const res = await fetch(`${BASE}/v1/blocks/${heightOrHash}`);
  if (!res.ok) throw new Error(`mempool.space error: ${res.status}`);
  const data: { extras?: { pool?: { name?: string } } }[] = await res.json();
  return data[0]?.extras?.pool?.name ?? "Unknown";
}

/**
 * Mining pool distribution over the most recent N blocks — feeds the
 * mining-pool market's dynamic odds (payout ≈ 1 / recent hit rate).
 * mempool.space's own /v1/mining/pools/:timePeriod endpoint already
 * aggregates this; wrapping it here so the rest of the app doesn't need
 * to know the upstream shape.
 */
export async function getPoolHitRates(windowBlocks: number): Promise<Record<string, number>> {
  // mempool.space's period buckets are time-based (24h/3d/1w/...), not
  // block-count based. ~1000 blocks ≈ 1 week, so '1w' is the closest fit
  // for the agreed default; swap this mapping if the window changes.
  const period = windowBlocks <= 150 ? "24h" : windowBlocks <= 500 ? "3d" : "1w";
  const res = await fetch(`${BASE}/v1/mining/pools/${period}`);
  if (!res.ok) throw new Error(`mempool.space error: ${res.status}`);
  const data: { pools: { name: string; blockCount: number }[]; blockCount: number } =
    await res.json();

  const rates: Record<string, number> = {};
  for (const pool of data.pools) {
    rates[pool.name] = pool.blockCount / data.blockCount;
  }
  return rates;
}
