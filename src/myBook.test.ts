import assert from "node:assert/strict";
import test from "node:test";
import { inferAssetClassFromMf } from "./mfApi.ts";
import {
  applyMfQuotesToState,
  bookPositionIntoState,
  closePositionInState,
  computeRiskBudgetSizing,
  createEmptyMyBook,
  evaluateMyBook,
  parseMyBookImportJson,
  syncPositionsWithEod,
} from "./myBook.ts";
import type { ProfileBundle, RegimeSnapshot, UniverseSymbolSnapshot } from "./types.ts";

const SNAPSHOT: Record<string, UniverseSymbolSnapshot> = {
  RELIANCE: {
    sector: "Oil Gas and Consumable Fuels",
    asset_class: "equity_swing",
    close: 1300,
    confidence: 14.5,
    ann_vol_pct: 22.0,
    stop_pct: 6.9,
    turnover_20d_cr: 1250,
  },
  TCS: {
    sector: "Information Technology",
    asset_class: "equity_swing",
    close: 4100,
    confidence: 16.0,
    ann_vol_pct: 19.5,
    stop_pct: 6.1,
    turnover_20d_cr: 820,
  },
  LIQUIDCASE: {
    sector: "ETF · Liquid / Debt",
    asset_class: "liquid_reserve",
    close: 117.5,
    confidence: 0,
    ann_vol_pct: 1.5,
    stop_pct: 0,
    turnover_20d_cr: 65,
  },
  GOLDBEES: {
    sector: "ETF · Gold / Silver",
    asset_class: "precious_metals",
    close: 102.4,
    confidence: 0,
    ann_vol_pct: 16.0,
    stop_pct: 5.1,
    turnover_20d_cr: 85,
  },
};

const DEFENSIVE_PROFILE: ProfileBundle = {
  name: "defensive",
  description: "Defensive",
  cash_bond_yield_pct: 6.5,
  risk_per_trade_pct: 0.6,
  max_open_risk_pct: 6.0,
  oos_summary: {
    period: "2024..2026",
    cagr_pct: 18.28,
    ann_vol_pct: 13.0,
    sharpe: 1.37,
    sortino: 1.5,
    max_dd_pct: -9.4,
    calmar: 1.94,
    ann_turnover_x: 2.8,
    avg_exposure_pct: 58.7,
    avg_positions: 11.2,
    total_closed_trades: 85,
    win_rate_pct: 37.7,
    avg_win_pct: 21.6,
    avg_loss_pct: -8.9,
    avg_hold_days: 38,
    exit_reasons: { stop_loss: 85 },
    benchmark_ew: {
      cagr_pct: 14.77,
      ann_vol_pct: 18.02,
      sharpe: 0.86,
      sortino: 1.05,
      max_dd_pct: -21.6,
      calmar: 0.68,
    },
    excess_net_cagr_pct: 3.51,
  },
  full_history_summary: null,
  current: {
    equity_pct: 56.5,
    liquid_bond_pct: 43.5,
    open_heat_pct: 5.9,
    active_positions: 10,
    max_positions: 20,
  },
  equity_curve: [],
  open_positions: [],
  closed_trades: [],
};

const DEPLOYING_REGIME: RegimeSnapshot = {
  status: "DEPLOYING",
  strict_throttle: 1.0,
  index_above_ema100: true,
  breadth_above_ema50_pct: 55.0,
  fdm: 1.11,
};

test("empty MyBook starts 100% liquid cash and zero open heat", () => {
  const state = createEmptyMyBook(2_500_000);
  const summary = evaluateMyBook(state, SNAPSHOT);
  assert.equal(summary.equityValueInr, 0);
  assert.equal(summary.metalsValueInr, 0);
  assert.equal(summary.liquidCashInr, 2_500_000);
  assert.equal(summary.liquidPct, 100);
  assert.equal(summary.openHeatPct, 0);
});

test("evaluateMyBook splits Equity, Precious Metals, and Liquid ETFs/MFs accurately", () => {
  let state = createEmptyMyBook(500_000);
  state = bookPositionIntoState(
    state,
    {
      symbol: "LIQUIDCASE",
      sector: "ETF · Liquid / Debt",
      assetClass: "liquid_reserve",
      shares: 1000,
      entryPrice: 115,
      entryDate: "2026-12-01",
      stopPct: 0,
      source: "ETF",
    },
    23,
    false,
  );
  state = bookPositionIntoState(
    state,
    {
      symbol: "GOLDBEES",
      sector: "ETF · Gold / Silver",
      assetClass: "precious_metals",
      shares: 1000,
      entryPrice: 100,
      entryDate: "2026-12-01",
      stopPct: 5.1,
      source: "ETF",
    },
    23,
    false,
  );
  state = bookPositionIntoState(
    state,
    {
      symbol: "Parag Parikh Liquid Direct Growth",
      sector: "Liquid Fund",
      assetClass: "liquid_reserve",
      mfSchemeCode: "120503",
      shares: 100,
      entryPrice: 1180,
      entryDate: "2026-12-01",
      stopPct: 0,
      source: "MF",
    },
    0,
    false,
  );
  state = applyMfQuotesToState(state, {
    "120503": { nav: 1190, navDate: "21-12-2026" },
  });

  const summary = evaluateMyBook(state, SNAPSHOT);
  assert.equal(summary.equityValueInr, 0);
  assert.equal(summary.openHeatPct, 0);
  assert.equal(summary.metalsValueInr, 102_400);
  assert.equal(summary.liquidInstrumentsInr, 117_500 + 119_000);
  assert.equal(summary.totalLiquidReserveInr, 500_000 + 117_500 + 119_000);
});

test("inferAssetClassFromMf maps liquid, gold, and equity categories cleanly", () => {
  assert.equal(
    inferAssetClassFromMf("Debt Scheme - Liquid Fund", "Parag Parikh Liquid Fund"),
    "liquid_reserve",
  );
  assert.equal(
    inferAssetClassFromMf("Hybrid Scheme - Arbitrage Fund", "Kotak Equity Arbitrage"),
    "liquid_reserve",
  );
  assert.equal(
    inferAssetClassFromMf("Other Scheme - FoF Domestic", "Nippon India Gold Savings Fund"),
    "precious_metals",
  );
  assert.equal(
    inferAssetClassFromMf("Equity Scheme - Flexi Cap Fund", "Parag Parikh Flexi Cap"),
    "equity_core",
  );
});

test("computeRiskBudgetSizing enforces defensive 0.6% risk/trade and Cash Shield gate", () => {
  const state = createEmptyMyBook(2_500_000);
  const summary = evaluateMyBook(state, SNAPSHOT);

  const ok = computeRiskBudgetSizing({
    symbol: "RELIANCE",
    sector: "Other",
    confidence: 15,
    manualPrice: null,
    manualStopPct: null,
    manualAnnVolPct: null,
    summary,
    profile: DEFENSIVE_PROFILE,
    regime: DEPLOYING_REGIME,
    costAssumptionBps: 23,
    universeSnapshot: SNAPSHOT,
  });
  assert.equal(ok.status, "READY");
  assert.ok(ok.suggestedShares >= 1);
  assert.ok(ok.riskPctOfNav <= 0.61);

  const shield = computeRiskBudgetSizing({
    symbol: "RELIANCE",
    sector: "Other",
    confidence: 15,
    manualPrice: null,
    manualStopPct: null,
    manualAnnVolPct: null,
    summary,
    profile: DEFENSIVE_PROFILE,
    regime: { ...DEPLOYING_REGIME, status: "CASH_SHIELD", strict_throttle: 0 },
    costAssumptionBps: 23,
    universeSnapshot: SNAPSHOT,
  });
  assert.equal(shield.status, "CASH_SHIELD");
  assert.equal(shield.suggestedShares, 0);
  assert.ok(shield.unblockedShares >= 1);
});

test("book, EOD sync trailing high, close position, and backup JSON roundtrip work", () => {
  let state = createEmptyMyBook(1_000_000);
  state = bookPositionIntoState(state, {
    symbol: "TCS",
    sector: "Information Technology",
    shares: 10,
    entryPrice: 4000,
    entryDate: "2026-12-10",
    stopPct: 6.1,
    source: "Baize",
  });
  assert.ok(state.cashInr < 1_000_000 && state.cashInr > 950_000);

  state = syncPositionsWithEod(state, "2026-12-18", SNAPSHOT);
  assert.equal(state.positions[0].highestClose, 4100);

  const posId = state.positions[0].id;
  state = closePositionInState(state, posId, 4200, "2026-12-20", "Manual Exit");
  assert.equal(state.positions.length, 0);
  assert.equal(state.closedTrades.length, 1);
  assert.ok(state.closedTrades[0].realizedPnlInr > 1800);

  const restored = parseMyBookImportJson(JSON.stringify(state));
  assert.equal(restored.closedTrades[0].symbol, "TCS");
  assert.equal(restored.positions.length, 0);
});
