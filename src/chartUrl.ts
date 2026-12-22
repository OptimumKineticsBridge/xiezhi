/** Build a direct Baize stock page URL for an NSE equity ticker. */
export function baizeStockUrl(symbol: string): string {
  const cleanSymbol = symbol.trim().toUpperCase();
  return `https://optimumkineticsbridge.github.io/baize/#/stock/${encodeURIComponent(cleanSymbol)}`;
}

/** Build a direct TradingView NSE chart URL for an equity/ETF ticker. */
export function tradingViewChartUrl(symbol: string): string {
  const tvSymbol = symbol.trim().toUpperCase().replace(/-/g, "_");
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(`NSE:${tvSymbol}`)}`;
}
