// Price data source is still an open item from planning — this uses
// CoinGecko's free API as a reasonable default. Kept isolated behind this
// one function so swapping providers (or adding a fallback source, which
// the framework doc flags as worth having) only touches this file.

export async function getCurrentBtcPriceUsd(): Promise<number> {
  const res = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd"
  );
  if (!res.ok) throw new Error(`price API error: ${res.status}`);
  const data: { bitcoin: { usd: number } } = await res.json();
  return data.bitcoin.usd;
}
