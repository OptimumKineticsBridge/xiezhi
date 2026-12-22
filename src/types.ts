export type ProfileKey = "defensive" | "balanced";
export type AssetClass =
  | "equity_swing"
  | "equity_core"
  | "precious_metals"
  | "liquid_reserve";

export interface RegimeSnapshot {
  status: "DEPLOYING" | "CASH_SHIELD";
  strict_throttle: number;
  index_above_ema100: boolean;
  breadth_above_ema50_pct: number;
  fdm: number;
}

export interface BenchmarkStats {
  cagr_pct: number;
  ann_vol_pct: number;
  sharpe: number;
  sortino: number;
  max_dd_pct: number;
  calmar: number;
}

export interface OosSummary {
  period: string;
  cagr_pct: number;
  ann_vol_pct: number;
  sharpe: number;
  sortino: number;
  max_dd_pct: number;
  calmar: number;
  ann_turnover_x: number;
  avg_exposure_pct: number;
  avg_positions: number;
  total_closed_trades: number;
  win_rate_pct: number;
  avg_win_pct: number;
  avg_loss_pct: number;
  avg_hold_days: number;
  exit_reasons: Record<string, number>;
  benchmark_ew: BenchmarkStats;
  excess_net_cagr_pct: number;
}

export interface FullHistorySummary {
  period: string;
  net_cagr_pct: number;
  sharpe: number;
  sortino: number;
  max_dd_pct: number;
  calmar: number;
  ann_turnover_x: number;
  avg_exposure_pct: number;
  win_rate_pct: number;
  benchmark_ew_cagr_pct: number;
  benchmark_ew_max_dd_pct: number;
}

export interface CurrentAllocation {
  equity_pct: number;
  liquid_bond_pct: number;
  open_heat_pct: number;
  active_positions: number;
  max_positions: number;
}

export interface EquityCurvePoint {
  date: string;
  nav: number;
  ew_nav: number;
  dd_pct: number;
  ew_dd_pct: number;
  exposure_pct: number;
}

export interface OpenPosition {
  symbol: string;
  sector: string;
  entry_date: string;
  hold_days: number;
  entry_close: number;
  last_close: number;
  stop_price: number;
  stop_pct: number;
  weight_pct: number;
  pnl_pct: number;
  forecast: number;
}

export interface ClosedTrade {
  symbol: string;
  sector: string;
  entry_date: string;
  exit_date: string;
  entry_close: number;
  exit_close: number;
  hold_days: number;
  net_ret_pct: number;
  reason: string;
}

export interface ProfileBundle {
  name: string;
  description: string;
  cash_bond_yield_pct: number;
  risk_per_trade_pct: number | null;
  max_open_risk_pct: number | null;
  oos_summary: OosSummary;
  full_history_summary: FullHistorySummary | null;
  current: CurrentAllocation;
  equity_curve: EquityCurvePoint[];
  open_positions: OpenPosition[];
  closed_trades: ClosedTrade[];
}

export interface TopSignal {
  symbol: string;
  sector: string;
  close: number;
  confidence: number;
  ann_vol_pct: number;
  turnover_20d_cr: number;
}

export interface UniverseSymbolSnapshot {
  sector: string;
  asset_class?: AssetClass;
  close: number;
  confidence: number;
  ann_vol_pct: number;
  stop_pct: number;
  turnover_20d_cr: number;
}

export interface XiezhiBundle {
  schema_version: number;
  generated_at_utc: string;
  last_market_date: string;
  universe: string;
  cost_assumption_bps: number;
  regime: RegimeSnapshot;
  profiles: Record<ProfileKey, ProfileBundle>;
  top_signals: TopSignal[];
  universe_snapshot: Record<string, UniverseSymbolSnapshot>;
}
