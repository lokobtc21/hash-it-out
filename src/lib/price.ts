// Price data source is still an open item from planning — this uses
// CoinGecko's free API as a reasonable default. Kept isolated behind this
// one function so swapping providers (or adding a fallback source, which
// the framework doc flags as worth having) only touches this file.

export async function getCurrentBtcPriceUsd(): Promise<number> {
  const res = await fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot");
  if (!res.ok) throw new Error(`price API error: ${res.status}`);
  const data: { data: { amount: string } } = await res.json();
  return parseFloat(data.data.amount);
}
