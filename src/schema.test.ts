import assert from "node:assert/strict";
import test from "node:test";
import { baizeStockUrl, tradingViewChartUrl } from "./chartUrl.ts";
import { parseXiezhiBundle } from "./schema.ts";

function makeValidBundle() {
  return {
    schema_version: 1,
    generated_at_utc: "2026-12-18T14:30:00Z",
    last_market_date: "2026-12-18",
    universe: "nifty500",
    cost_assumption_bps: 23.0,
    regime: {
      status: "DEPLOYING",
      strict_throttle: 1.0,
      index_above_ema100: true,
      breadth_above_ema50_pct: 50.2,
      fdm: 1.11,
    },
    profiles: {
      defensive: {
        name: "defensive",
        description: "0.6% risk/trade, 6% max open heat, 6.5% liquid bond cash",
        cash_bond_yield_pct: 6.5,
        risk_per_trade_pct: 0.6,
        max_open_risk_pct: 6.0,
        oos_summary: {
          period: "2024-01-01 .. 2026-12-18",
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
          avg_hold_days: 38.0,
          exit_reasons: { stop_loss: 80, target_hit: 0, slowdown: 4, trend_break: 1 },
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
        full_history_summary: {
          period: "2018-2026",
          net_cagr_pct: 22.8,
          sharpe: 1.82,
          sortino: 2.13,
          max_dd_pct: -14.62,
          calmar: 1.56,
          ann_turnover_x: 2.4,
          avg_exposure_pct: 56.4,
          win_rate_pct: 40.2,
          benchmark_ew_cagr_pct: 18.59,
          benchmark_ew_max_dd_pct: -45.45,
        },
        current: {
          equity_pct: 56.5,
          liquid_bond_pct: 43.5,
          open_heat_pct: 5.91,
          active_positions: 10,
          max_positions: 20,
        },
        equity_curve: [
          {
            date: "2024-01-01",
            nav: 100.0,
            ew_nav: 100.0,
            dd_pct: 0.0,
            ew_dd_pct: 0.0,
            exposure_pct: 55.0,
          },
        ],
        open_positions: [
          {
            symbol: "ANANDRATHI",
            sector: "Financial Services",
            entry_date: "2026-12-10",
            hold_days: 6,
            entry_close: 2500.0,
            last_close: 2540.0,
            stop_price: 2365.61,
            stop_pct: 6.9,
            weight_pct: 8.74,
            pnl_pct: 1.6,
            forecast: 20.0,
          },
        ],
        closed_trades: [
          {
            symbol: "BAJAJ-AUTO",
            sector: "Automobile and Auto Components",
            entry_date: "2026-09-01",
            exit_date: "2026-10-15",
            entry_close: 9800.0,
            exit_close: 10650.0,
            hold_days: 31,
            net_ret_pct: 8.44,
            reason: "stop_loss",
          },
        ],
      },
      balanced: {
        name: "balanced",
        description: "Uncapped heat with strict breadth shield",
        cash_bond_yield_pct: 6.5,
        risk_per_trade_pct: null,
        max_open_risk_pct: null,
        oos_summary: {
          period: "2024-01-01 .. 2026-12-18",
          cagr_pct: 28.24,
          ann_vol_pct: 19.2,
          sharpe: 1.41,
          sortino: 1.62,
          max_dd_pct: -15.52,
          calmar: 1.82,
          ann_turnover_x: 3.4,
          avg_exposure_pct: 72.1,
          avg_positions: 14.0,
          total_closed_trades: 98,
          win_rate_pct: 41.8,
          avg_win_pct: 26.2,
          avg_loss_pct: -9.4,
          avg_hold_days: 35.0,
          exit_reasons: { stop_loss: 90, target_hit: 2, slowdown: 4, trend_break: 2 },
          benchmark_ew: {
            cagr_pct: 14.77,
            ann_vol_pct: 18.02,
            sharpe: 0.86,
            sortino: 1.05,
            max_dd_pct: -21.6,
            calmar: 0.68,
          },
          excess_net_cagr_pct: 13.47,
        },
        full_history_summary: null,
        current: {
          equity_pct: 78.0,
          liquid_bond_pct: 22.0,
          open_heat_pct: 9.4,
          active_positions: 14,
          max_positions: 20,
        },
        equity_curve: [
          {
            date: "2024-01-01",
            nav: 100.0,
            ew_nav: 100.0,
            dd_pct: 0.0,
            ew_dd_pct: 0.0,
            exposure_pct: 72.0,
          },
        ],
        open_positions: [],
        closed_trades: [],
      },
    },
    top_signals: [
      {
        symbol: "M&M",
        sector: "Automobile and Auto Components",
        close: 3025.5,
        confidence: 18.4,
        ann_vol_pct: 24.1,
        turnover_20d_cr: 412.6,
      },
    ],
  };
}

test("parseXiezhiBundle validates a well-formed payload including nullable fields", () => {
  const bundle = parseXiezhiBundle(makeValidBundle());
  assert.equal(bundle.schema_version, 1);
  assert.equal(bundle.regime.status, "DEPLOYING");
  assert.equal(bundle.profiles.defensive.open_positions[0].symbol, "ANANDRATHI");
  assert.equal(bundle.profiles.balanced.risk_per_trade_pct, null);
  assert.equal(bundle.profiles.balanced.full_history_summary, null);
  assert.equal(bundle.top_signals[0].symbol, "M&M");
  assert.deepEqual(bundle.universe_snapshot, {});
  const sigTestBundle = makeValidBundle();
  (sigTestBundle as Record<string, unknown>).universe_snapshot = {
    RELIANCE: {
      sector: "Oil Gas and Consumable Fuels",
      asset_class: "equity_swing",
      close: 1300,
      confidence: 14.2,
      ann_vol_pct: 22.1,
      stop_pct: 6.95,
      turnover_20d_cr: 1200,
    },
    LIQUIDCASE: {
      sector: "ETF · Liquid / Debt",
      asset_class: "liquid_reserve",
      close: 117.5,
      confidence: 0,
      ann_vol_pct: 1.5,
      stop_pct: 0,
      turnover_20d_cr: 60,
    },
  };
  const withSnap = parseXiezhiBundle(sigTestBundle);
  assert.equal(withSnap.universe_snapshot.RELIANCE.stop_pct, 6.95);
  assert.equal(withSnap.universe_snapshot.LIQUIDCASE.asset_class, "liquid_reserve");
});

test("parseXiezhiBundle rejects malformed payloads", () => {
  const badSchema = makeValidBundle();
  badSchema.schema_version = 2;
  assert.throws(() => parseXiezhiBundle(badSchema), /Unsupported schema_version/);

  const badRegime = makeValidBundle();
  (badRegime.regime as Record<string, unknown>).status = "BULL";
  assert.throws(() => parseXiezhiBundle(badRegime), /Invalid regime\.status/);

  const missingProfile = makeValidBundle();
  delete (missingProfile.profiles as Record<string, unknown>).balanced;
  assert.throws(() => parseXiezhiBundle(missingProfile), /profiles\.balanced/);

  const nonFiniteNav = makeValidBundle();
  nonFiniteNav.profiles.defensive.equity_curve[0].nav = Number.NaN;
  assert.throws(() => parseXiezhiBundle(nonFiniteNav), /Expected finite number/);
});

test("tradingViewChartUrl formats NSE hyphens and special characters safely", () => {
  assert.equal(
    tradingViewChartUrl("RELIANCE"),
    "https://www.tradingview.com/chart/?symbol=NSE%3ARELIANCE",
  );
  assert.equal(
    tradingViewChartUrl("BAJAJ-AUTO"),
    "https://www.tradingview.com/chart/?symbol=NSE%3ABAJAJ_AUTO",
  );
  assert.equal(
    tradingViewChartUrl("M&M"),
    "https://www.tradingview.com/chart/?symbol=NSE%3AM%26M",
  );
  assert.equal(
    tradingViewChartUrl("  hdfcbank "),
    "https://www.tradingview.com/chart/?symbol=NSE%3AHDFCBANK",
  );
});

test("baizeStockUrl links to Baize stock dossier cleanly", () => {
  assert.equal(
    baizeStockUrl("LAURUSLABS"),
    "https://optimumkineticsbridge.github.io/baize/#/stock/LAURUSLABS",
  );
  assert.equal(
    baizeStockUrl(" m&m "),
    "https://optimumkineticsbridge.github.io/baize/#/stock/M%26M",
  );
});
