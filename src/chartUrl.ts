/** Build a direct TradingView NSE chart URL for an equity ticker. */
export function tradingViewChartUrl(symbol: string): string {
  const tvSymbol = symbol.trim().toUpperCase().replace(/-/g, "_");
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(`NSE:${tvSymbol}`)}`;
}
