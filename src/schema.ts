import type {
  AssetClass,
  BenchmarkStats,
  ClosedTrade,
  CurrentAllocation,
  EquityCurvePoint,
  FullHistorySummary,
  OosSummary,
  OpenPosition,
  ProfileBundle,
  RegimeSnapshot,
  TopSignal,
  UniverseSymbolSnapshot,
  XiezhiBundle,
} from "./types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown, path: string): JsonRecord {
  if (!isRecord(value)) {
    throw new Error(`Expected object at ${path}`);
  }
  return value;
}

function asArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected array at ${path}`);
  }
  return value;
}

function asString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new Error(`Expected string at ${path}`);
  }
  return value;
}

function asNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Expected finite number at ${path}`);
  }
  return value;
}

function asNullableNumber(value: unknown, path: string): number | null {
  if (value === null) return null;
  return asNumber(value, path);
}

function asBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Expected boolean at ${path}`);
  }
  return value;
}

function parseRegime(raw: unknown): RegimeSnapshot {
  const obj = asRecord(raw, "regime");
  const status = asString(obj.status, "regime.status");
  if (status !== "DEPLOYING" && status !== "CASH_SHIELD") {
    throw new Error(`Invalid regime.status: ${status}`);
  }
  return {
    status,
    strict_throttle: asNumber(obj.strict_throttle, "regime.strict_throttle"),
    index_above_ema100: asBoolean(obj.index_above_ema100, "regime.index_above_ema100"),
    breadth_above_ema50_pct: asNumber(
      obj.breadth_above_ema50_pct,
      "regime.breadth_above_ema50_pct",
    ),
    fdm: asNumber(obj.fdm, "regime.fdm"),
  };
}

function parseBenchmarkStats(raw: unknown, path: string): BenchmarkStats {
  const obj = asRecord(raw, path);
  return {
    cagr_pct: asNumber(obj.cagr_pct, `${path}.cagr_pct`),
    ann_vol_pct: asNumber(obj.ann_vol_pct, `${path}.ann_vol_pct`),
    sharpe: asNumber(obj.sharpe, `${path}.sharpe`),
    sortino: asNumber(obj.sortino, `${path}.sortino`),
    max_dd_pct: asNumber(obj.max_dd_pct, `${path}.max_dd_pct`),
    calmar: asNumber(obj.calmar, `${path}.calmar`),
  };
}

function parseOosSummary(raw: unknown, path: string): OosSummary {
  const obj = asRecord(raw, path);
  const reasonsRaw = asRecord(obj.exit_reasons, `${path}.exit_reasons`);
  const exit_reasons: Record<string, number> = {};
  for (const [k, v] of Object.entries(reasonsRaw)) {
    exit_reasons[k] = asNumber(v, `${path}.exit_reasons.${k}`);
  }
  return {
    period: asString(obj.period, `${path}.period`),
    cagr_pct: asNumber(obj.cagr_pct, `${path}.cagr_pct`),
    ann_vol_pct: asNumber(obj.ann_vol_pct, `${path}.ann_vol_pct`),
    sharpe: asNumber(obj.sharpe, `${path}.sharpe`),
    sortino: asNumber(obj.sortino, `${path}.sortino`),
    max_dd_pct: asNumber(obj.max_dd_pct, `${path}.max_dd_pct`),
    calmar: asNumber(obj.calmar, `${path}.calmar`),
    ann_turnover_x: asNumber(obj.ann_turnover_x, `${path}.ann_turnover_x`),
    avg_exposure_pct: asNumber(obj.avg_exposure_pct, `${path}.avg_exposure_pct`),
    avg_positions: asNumber(obj.avg_positions, `${path}.avg_positions`),
    total_closed_trades: asNumber(obj.total_closed_trades, `${path}.total_closed_trades`),
    win_rate_pct: asNumber(obj.win_rate_pct, `${path}.win_rate_pct`),
    avg_win_pct: asNumber(obj.avg_win_pct, `${path}.avg_win_pct`),
    avg_loss_pct: asNumber(obj.avg_loss_pct, `${path}.avg_loss_pct`),
    avg_hold_days: asNumber(obj.avg_hold_days, `${path}.avg_hold_days`),
    exit_reasons,
    benchmark_ew: parseBenchmarkStats(obj.benchmark_ew, `${path}.benchmark_ew`),
    excess_net_cagr_pct: asNumber(obj.excess_net_cagr_pct, `${path}.excess_net_cagr_pct`),
  };
}

function parseFullHistorySummary(raw: unknown, path: string): FullHistorySummary | null {
  if (raw === null || raw === undefined) return null;
  const obj = asRecord(raw, path);
  return {
    period: asString(obj.period, `${path}.period`),
    net_cagr_pct: asNumber(obj.net_cagr_pct, `${path}.net_cagr_pct`),
    sharpe: asNumber(obj.sharpe, `${path}.sharpe`),
    sortino: asNumber(obj.sortino, `${path}.sortino`),
    max_dd_pct: asNumber(obj.max_dd_pct, `${path}.max_dd_pct`),
    calmar: asNumber(obj.calmar, `${path}.calmar`),
    ann_turnover_x: asNumber(obj.ann_turnover_x, `${path}.ann_turnover_x`),
    avg_exposure_pct: asNumber(obj.avg_exposure_pct, `${path}.avg_exposure_pct`),
    win_rate_pct: asNumber(obj.win_rate_pct, `${path}.win_rate_pct`),
    benchmark_ew_cagr_pct: asNumber(obj.benchmark_ew_cagr_pct, `${path}.benchmark_ew_cagr_pct`),
    benchmark_ew_max_dd_pct: asNumber(
      obj.benchmark_ew_max_dd_pct,
      `${path}.benchmark_ew_max_dd_pct`,
    ),
  };
}

function parseCurrent(raw: unknown, path: string): CurrentAllocation {
  const obj = asRecord(raw, path);
  return {
    equity_pct: asNumber(obj.equity_pct, `${path}.equity_pct`),
    liquid_bond_pct: asNumber(obj.liquid_bond_pct, `${path}.liquid_bond_pct`),
    open_heat_pct: asNumber(obj.open_heat_pct, `${path}.open_heat_pct`),
    active_positions: asNumber(obj.active_positions, `${path}.active_positions`),
    max_positions: asNumber(obj.max_positions, `${path}.max_positions`),
  };
}

function parseEquityCurvePoint(raw: unknown, path: string): EquityCurvePoint {
  const obj = asRecord(raw, path);
  return {
    date: asString(obj.date, `${path}.date`),
    nav: asNumber(obj.nav, `${path}.nav`),
    ew_nav: asNumber(obj.ew_nav, `${path}.ew_nav`),
    dd_pct: asNumber(obj.dd_pct, `${path}.dd_pct`),
    ew_dd_pct: asNumber(obj.ew_dd_pct, `${path}.ew_dd_pct`),
    exposure_pct: asNumber(obj.exposure_pct, `${path}.exposure_pct`),
  };
}

function parseOpenPosition(raw: unknown, path: string): OpenPosition {
  const obj = asRecord(raw, path);
  return {
    symbol: asString(obj.symbol, `${path}.symbol`),
    sector: asString(obj.sector, `${path}.sector`),
    entry_date: asString(obj.entry_date, `${path}.entry_date`),
    hold_days: asNumber(obj.hold_days, `${path}.hold_days`),
    entry_close: asNumber(obj.entry_close, `${path}.entry_close`),
    last_close: asNumber(obj.last_close, `${path}.last_close`),
    stop_price: asNumber(obj.stop_price, `${path}.stop_price`),
    stop_pct: asNumber(obj.stop_pct, `${path}.stop_pct`),
    weight_pct: asNumber(obj.weight_pct, `${path}.weight_pct`),
    pnl_pct: asNumber(obj.pnl_pct, `${path}.pnl_pct`),
    forecast: asNumber(obj.forecast, `${path}.forecast`),
  };
}

function parseClosedTrade(raw: unknown, path: string): ClosedTrade {
  const obj = asRecord(raw, path);
  return {
    symbol: asString(obj.symbol, `${path}.symbol`),
    sector: asString(obj.sector, `${path}.sector`),
    entry_date: asString(obj.entry_date, `${path}.entry_date`),
    exit_date: asString(obj.exit_date, `${path}.exit_date`),
    entry_close: asNumber(obj.entry_close, `${path}.entry_close`),
    exit_close: asNumber(obj.exit_close, `${path}.exit_close`),
    hold_days: asNumber(obj.hold_days, `${path}.hold_days`),
    net_ret_pct: asNumber(obj.net_ret_pct, `${path}.net_ret_pct`),
    reason: asString(obj.reason, `${path}.reason`),
  };
}

function parseProfile(raw: unknown, path: string): ProfileBundle {
  const obj = asRecord(raw, path);
  return {
    name: asString(obj.name, `${path}.name`),
    description: asString(obj.description, `${path}.description`),
    cash_bond_yield_pct: asNumber(obj.cash_bond_yield_pct, `${path}.cash_bond_yield_pct`),
    risk_per_trade_pct: asNullableNumber(obj.risk_per_trade_pct, `${path}.risk_per_trade_pct`),
    max_open_risk_pct: asNullableNumber(obj.max_open_risk_pct, `${path}.max_open_risk_pct`),
    oos_summary: parseOosSummary(obj.oos_summary, `${path}.oos_summary`),
    full_history_summary: parseFullHistorySummary(
      obj.full_history_summary,
      `${path}.full_history_summary`,
    ),
    current: parseCurrent(obj.current, `${path}.current`),
    equity_curve: asArray(obj.equity_curve, `${path}.equity_curve`).map((pt, idx) =>
      parseEquityCurvePoint(pt, `${path}.equity_curve[${idx}]`),
    ),
    open_positions: asArray(obj.open_positions, `${path}.open_positions`).map((pos, idx) =>
      parseOpenPosition(pos, `${path}.open_positions[${idx}]`),
    ),
    closed_trades: asArray(obj.closed_trades, `${path}.closed_trades`).map((tr, idx) =>
      parseClosedTrade(tr, `${path}.closed_trades[${idx}]`),
    ),
  };
}

function parseTopSignal(raw: unknown, path: string): TopSignal {
  const obj = asRecord(raw, path);
  return {
    symbol: asString(obj.symbol, `${path}.symbol`),
    sector: asString(obj.sector, `${path}.sector`),
    close: asNumber(obj.close, `${path}.close`),
    confidence: asNumber(obj.confidence, `${path}.confidence`),
    ann_vol_pct: asNumber(obj.ann_vol_pct, `${path}.ann_vol_pct`),
    turnover_20d_cr: asNumber(obj.turnover_20d_cr, `${path}.turnover_20d_cr`),
  };
}

function parseAssetClass(raw: unknown): AssetClass | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (
    raw === "equity_swing" ||
    raw === "equity_core" ||
    raw === "precious_metals" ||
    raw === "liquid_reserve"
  ) {
    return raw;
  }
  return undefined;
}

function parseUniverseSnapshot(raw: unknown): Record<string, UniverseSymbolSnapshot> {
  if (raw === undefined || raw === null) return {};
  const obj = asRecord(raw, "universe_snapshot");
  const out: Record<string, UniverseSymbolSnapshot> = {};
  for (const [sym, val] of Object.entries(obj)) {
    const rec = asRecord(val, `universe_snapshot.${sym}`);
    const assetClass = parseAssetClass(rec.asset_class);
    out[sym] = {
      sector: asString(rec.sector, `universe_snapshot.${sym}.sector`),
      ...(assetClass ? { asset_class: assetClass } : {}),
      close: asNumber(rec.close, `universe_snapshot.${sym}.close`),
      confidence: asNumber(rec.confidence, `universe_snapshot.${sym}.confidence`),
      ann_vol_pct: asNumber(rec.ann_vol_pct, `universe_snapshot.${sym}.ann_vol_pct`),
      stop_pct: asNumber(rec.stop_pct, `universe_snapshot.${sym}.stop_pct`),
      turnover_20d_cr: asNumber(
        rec.turnover_20d_cr,
        `universe_snapshot.${sym}.turnover_20d_cr`,
      ),
    };
  }
  return out;
}

/** Validate and normalize an anonymized xiezhi-data JSON bundle. */
export function parseXiezhiBundle(raw: unknown): XiezhiBundle {
  const obj = asRecord(raw, "root");
  const schemaVersion = asNumber(obj.schema_version, "schema_version");
  if (schemaVersion !== 1) {
    throw new Error(`Unsupported schema_version: ${schemaVersion}`);
  }
  const profilesObj = asRecord(obj.profiles, "profiles");
  return {
    schema_version: schemaVersion,
    generated_at_utc: asString(obj.generated_at_utc, "generated_at_utc"),
    last_market_date: asString(obj.last_market_date, "last_market_date"),
    universe: asString(obj.universe, "universe"),
    cost_assumption_bps: asNumber(obj.cost_assumption_bps, "cost_assumption_bps"),
    regime: parseRegime(obj.regime),
    profiles: {
      defensive: parseProfile(profilesObj.defensive, "profiles.defensive"),
      balanced: parseProfile(profilesObj.balanced, "profiles.balanced"),
    },
    top_signals: asArray(obj.top_signals, "top_signals").map((sig, idx) =>
      parseTopSignal(sig, `top_signals[${idx}]`),
    ),
    universe_snapshot: parseUniverseSnapshot(obj.universe_snapshot),
  };
}
