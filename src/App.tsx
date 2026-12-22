import { useEffect, useMemo, useState } from "react";
import { fetchLatestXiezhiBundle } from "./api";
import { baizeStockUrl } from "./chartUrl";
import { ConsentBanner } from "./components/ConsentBanner";
import { EquityCurveChart } from "./components/EquityCurveChart";
import {
  MyPortfolioPanel,
  type PrefillSignalRequest,
} from "./components/MyPortfolioPanel";
import {
  loadMyBookFromStorage,
  saveMyBookToStorage,
  syncPositionsWithEod,
  type MyBookState,
} from "./myBook";
import type { ProfileKey, XiezhiBundle } from "./types";

type ThemeMode = "paper" | "ink";
type LedgerTab = "open" | "closed" | "signals";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const THEME_STORAGE_KEY = "xiezhi:theme:v1";

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "ink" || saved === "paper") return saved;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return "paper";
}

function fmtSignedPct(val: number, digits = 2): string {
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(digits)}%`;
}

function fmtNum(val: number, digits = 2): string {
  return val.toFixed(digits);
}

function fmtPrice(val: number): string {
  return val.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [profileKey, setProfileKey] = useState<ProfileKey>("defensive");
  const [ledgerTab, setLedgerTab] = useState<LedgerTab>("signals");
  const [query, setQuery] = useState("");
  const [bundle, setBundle] = useState<XiezhiBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [myBook, setMyBook] = useState<MyBookState>(loadMyBookFromStorage);
  const [prefillSignal, setPrefillSignal] = useState<PrefillSignalRequest | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(false);
  const [reopenConsent, setReopenConsent] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleBookChange = (next: MyBookState) => {
    setMyBook(next);
    saveMyBookToStorage(next);
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchLatestXiezhiBundle()
      .then((data) => {
        if (!active) return;
        setBundle(data);
        setMyBook((prev) => {
          const synced = syncPositionsWithEod(prev, data.last_market_date, data.universe_snapshot);
          if (synced !== prev) saveMyBookToStorage(synced);
          return synced;
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "Failed to load market bundle";
        setError(msg);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const profile = bundle ? bundle.profiles[profileKey] : null;
  const profileLabel = profileKey === "defensive" ? "Defensive Profile" : "Balanced Profile";
  const universeLabel =
    bundle?.universe === "nifty500" ? "NIFTY 500" : "NSE MAINBOARD";
  const normalizedQuery = query.trim().toLowerCase();

  const filteredOpen = useMemo(() => {
    if (!profile) return [];
    if (!normalizedQuery) return profile.open_positions;
    return profile.open_positions.filter(
      (p) =>
        p.symbol.toLowerCase().includes(normalizedQuery) ||
        p.sector.toLowerCase().includes(normalizedQuery),
    );
  }, [profile, normalizedQuery]);

  const filteredClosed = useMemo(() => {
    if (!profile) return [];
    if (!normalizedQuery) return profile.closed_trades;
    return profile.closed_trades.filter(
      (t) =>
        t.symbol.toLowerCase().includes(normalizedQuery) ||
        t.sector.toLowerCase().includes(normalizedQuery) ||
        t.reason.toLowerCase().includes(normalizedQuery),
    );
  }, [profile, normalizedQuery]);

  const filteredSignals = useMemo(() => {
    if (!bundle) return [];
    if (!normalizedQuery) return bundle.top_signals;
    return bundle.top_signals.filter(
      (s) =>
        s.symbol.toLowerCase().includes(normalizedQuery) ||
        s.sector.toLowerCase().includes(normalizedQuery),
    );
  }, [bundle, normalizedQuery]);

  return (
    <div className="page-shell">
      <header className="masthead">
        <div className="brand-wrap">
          <a
            href="#top"
            className="seal-mark brand-home-link"
            aria-label="xiezhi — back to top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <span>獬</span>
            <span>豸</span>
          </a>
          <div>
            <h1 className="brand-title">
              <a
                href="#top"
                className="wordmark-link"
                onClick={(e) => {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                xiezhi
              </a>
            </h1>
            <p className="brand-sub">
              Systematic Swing &amp; Capital-Preservation Engine · {universeLabel}
            </p>
          </div>
        </div>

        <div className="masthead-actions">
          {bundle ? (
            <span className="meta-pill">
              EOD {bundle.last_market_date} · {bundle.cost_assumption_bps.toFixed(0)} bps RT
            </span>
          ) : null}
          <div className="segmented" role="tablist" aria-label="Risk profile">
            <button
              type="button"
              role="tab"
              aria-selected={profileKey === "defensive"}
              className={profileKey === "defensive" ? "seg-btn active" : "seg-btn"}
              onClick={() => setProfileKey("defensive")}
            >
              Defensive
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={profileKey === "balanced"}
              className={profileKey === "balanced" ? "seg-btn active" : "seg-btn"}
              onClick={() => setProfileKey("balanced")}
            >
              Balanced
            </button>
          </div>
          <button
            type="button"
            className="theme-btn"
            onClick={() => setTheme((prev) => (prev === "paper" ? "ink" : "paper"))}
          >
            {theme === "paper" ? "Ink" : "Paper"}
          </button>
          {installPrompt ? (
            <button
              type="button"
              className="theme-btn"
              onClick={() => {
                const ev = installPrompt;
                setInstallPrompt(null);
                ev.prompt().catch(() => {});
              }}
            >
              Install App
            </button>
          ) : null}
        </div>
      </header>

      {loading ? (
        <div className="panel">
          <div className="status-box">Loading latest verified EOD portfolio telemetry...</div>
        </div>
      ) : error || !bundle || !profile ? (
        <div className="panel">
          <div className="status-box error">{error ?? "No portfolio telemetry available."}</div>
        </div>
      ) : (
        <>
          <section className="panel" aria-label="Market regime and capital allocation">
            <div className="regime-grid">
              <div>
                <div className="regime-head">
                  <span className="eyebrow">Causal Regime Shield</span>
                  <span
                    className={
                      bundle.regime.status === "DEPLOYING"
                        ? "regime-badge deploy"
                        : "regime-badge shield"
                    }
                  >
                    {bundle.regime.status === "DEPLOYING" ? "Deploying" : "Cash Shield"}
                  </span>
                </div>
                <div className="regime-facts">
                  <span>
                    Index &gt; EMA100:{" "}
                    <strong>{bundle.regime.index_above_ema100 ? "YES" : "NO"}</strong>
                  </span>
                  <span>
                    Breadth &gt; EMA50:{" "}
                    <strong>{bundle.regime.breadth_above_ema50_pct.toFixed(1)}%</strong>
                  </span>
                  <span>
                    Throttle: <strong>{bundle.regime.strict_throttle.toFixed(2)}×</strong>
                  </span>
                  <span>
                    FDM: <strong>{bundle.regime.fdm.toFixed(2)}×</strong>
                  </span>
                </div>
              </div>

              <div className="alloc-bar-wrap">
                <div className="alloc-bar-labels">
                  <span>
                    Model Reference Equity:{" "}
                    <strong className="pos">{profile.current.equity_pct.toFixed(1)}%</strong>
                  </span>
                  <span>
                    Model Bond Reserve ({profile.cash_bond_yield_pct.toFixed(1)}% p.a.):{" "}
                    <strong>{profile.current.liquid_bond_pct.toFixed(1)}%</strong>
                  </span>
                </div>
                <div className="alloc-track" aria-hidden="true">
                  <div
                    className="alloc-eq"
                    style={{ width: `${Math.min(100, Math.max(0, profile.current.equity_pct))}%` }}
                  />
                  <div
                    className="alloc-bond"
                    style={{
                      width: `${Math.min(100, Math.max(0, profile.current.liquid_bond_pct))}%`,
                    }}
                  />
                </div>
                <div className="alloc-sub">
                  <span>
                    Open Heat: <strong>{profile.current.open_heat_pct.toFixed(2)}%</strong>
                    {profile.max_open_risk_pct !== null
                      ? ` / ${profile.max_open_risk_pct.toFixed(1)}% cap`
                      : " (uncapped)"}
                  </span>
                  <span>
                    Positions:{" "}
                    <strong>
                      {profile.current.active_positions} / {profile.current.max_positions}
                    </strong>
                  </span>
                  <span>
                    Risk / Trade:{" "}
                    <strong>
                      {profile.risk_per_trade_pct !== null
                        ? `${profile.risk_per_trade_pct.toFixed(2)}%`
                        : "Volatility Parity"}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </section>

          <MyPortfolioPanel
            bundle={bundle}
            profileKey={profileKey}
            profile={profile}
            state={myBook}
            onChangeState={handleBookChange}
            prefillSignal={prefillSignal}
          />

          <section className="kpi-grid" aria-label="Out-of-sample risk metrics">
            <div className="kpi-card">
              <span className="eyebrow">OOS Net CAGR</span>
              <div className={`kpi-value ${profile.oos_summary.cagr_pct >= 0 ? "pos" : "neg"}`}>
                {fmtSignedPct(profile.oos_summary.cagr_pct)}
              </div>
              <div className="kpi-sub">
                vs EW {profile.oos_summary.benchmark_ew.cagr_pct.toFixed(2)}% (
                {fmtSignedPct(profile.oos_summary.excess_net_cagr_pct)})
              </div>
            </div>

            <div className="kpi-card">
              <span className="eyebrow">Sharpe / Sortino</span>
              <div className="kpi-value">
                {fmtNum(profile.oos_summary.sharpe)} / {fmtNum(profile.oos_summary.sortino)}
              </div>
              <div className="kpi-sub">
                Ann. Vol {profile.oos_summary.ann_vol_pct.toFixed(1)}% · EW SR{" "}
                {profile.oos_summary.benchmark_ew.sharpe.toFixed(2)}
              </div>
            </div>

            <div className="kpi-card">
              <span className="eyebrow">Max Drawdown</span>
              <div className="kpi-value neg">{profile.oos_summary.max_dd_pct.toFixed(2)}%</div>
              <div className="kpi-sub">
                vs EW {profile.oos_summary.benchmark_ew.max_dd_pct.toFixed(2)}%
              </div>
            </div>

            <div className="kpi-card">
              <span className="eyebrow">Calmar Ratio</span>
              <div className="kpi-value">{fmtNum(profile.oos_summary.calmar)}</div>
              <div className="kpi-sub">
                vs EW {profile.oos_summary.benchmark_ew.calmar.toFixed(2)}
              </div>
            </div>

            <div className="kpi-card">
              <span className="eyebrow">Win Rate &amp; Payoff</span>
              <div className="kpi-value">{profile.oos_summary.win_rate_pct.toFixed(1)}%</div>
              <div className="kpi-sub">
                Avg {fmtSignedPct(profile.oos_summary.avg_win_pct, 1)} /{" "}
                {profile.oos_summary.avg_loss_pct.toFixed(1)}%
              </div>
            </div>

            <div className="kpi-card">
              <span className="eyebrow">Exposure &amp; Hold</span>
              <div className="kpi-value">{profile.oos_summary.avg_exposure_pct.toFixed(1)}%</div>
              <div className="kpi-sub">
                {profile.oos_summary.ann_turnover_x.toFixed(1)}× TV · Avg{" "}
                {profile.oos_summary.avg_hold_days.toFixed(0)}d
              </div>
            </div>
          </section>

          <EquityCurveChart points={profile.equity_curve} profileLabel={profileLabel} />

          <section className="two-col" aria-label="Full history benchmark and exit distribution">
            <div className="panel">
              <div className="panel-head">
                <div>
                  <span className="eyebrow">Long-Horizon Audit &amp; Benchmark</span>
                  <h2 className="panel-title">
                    {profile.full_history_summary
                      ? `${profile.full_history_summary.period} Multi-Cycle Profile`
                      : `OOS Period (${profile.oos_summary.period})`}
                  </h2>
                </div>
              </div>

              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      <th className="num">{profileLabel}</th>
                      <th className="num">Liquid EW Benchmark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.full_history_summary ? (
                      <>
                        <tr>
                          <td>Full-Sample Net CAGR</td>
                          <td className="num pos">
                            {fmtSignedPct(profile.full_history_summary.net_cagr_pct)}
                          </td>
                          <td className="num">
                            {fmtSignedPct(profile.full_history_summary.benchmark_ew_cagr_pct)}
                          </td>
                        </tr>
                        <tr>
                          <td>Full-Sample Max Drawdown</td>
                          <td className="num neg">
                            {profile.full_history_summary.max_dd_pct.toFixed(2)}%
                          </td>
                          <td className="num neg">
                            {profile.full_history_summary.benchmark_ew_max_dd_pct.toFixed(2)}%
                          </td>
                        </tr>
                        <tr>
                          <td>Full-Sample Sharpe / Sortino</td>
                          <td className="num">
                            {profile.full_history_summary.sharpe.toFixed(2)} /{" "}
                            {profile.full_history_summary.sortino.toFixed(2)}
                          </td>
                          <td className="num muted">—</td>
                        </tr>
                        <tr>
                          <td>Full-Sample Calmar / Turnover</td>
                          <td className="num">
                            {profile.full_history_summary.calmar.toFixed(2)} ·{" "}
                            {profile.full_history_summary.ann_turnover_x.toFixed(1)}×
                          </td>
                          <td className="num muted">—</td>
                        </tr>
                      </>
                    ) : null}
                    <tr>
                      <td>OOS Net CAGR ({profile.oos_summary.period})</td>
                      <td className="num pos">{fmtSignedPct(profile.oos_summary.cagr_pct)}</td>
                      <td className="num">
                        {fmtSignedPct(profile.oos_summary.benchmark_ew.cagr_pct)}
                      </td>
                    </tr>
                    <tr>
                      <td>OOS Max Drawdown</td>
                      <td className="num neg">{profile.oos_summary.max_dd_pct.toFixed(2)}%</td>
                      <td className="num neg">
                        {profile.oos_summary.benchmark_ew.max_dd_pct.toFixed(2)}%
                      </td>
                    </tr>
                    <tr>
                      <td>OOS Sharpe / Calmar</td>
                      <td className="num">
                        {profile.oos_summary.sharpe.toFixed(2)} /{" "}
                        {profile.oos_summary.calmar.toFixed(2)}
                      </td>
                      <td className="num">
                        {profile.oos_summary.benchmark_ew.sharpe.toFixed(2)} /{" "}
                        {profile.oos_summary.benchmark_ew.calmar.toFixed(2)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <div>
                  <span className="eyebrow">OOS Trade Accounting</span>
                  <h2 className="panel-title">
                    {profile.oos_summary.total_closed_trades} Closed Swings
                  </h2>
                </div>
              </div>
              <p className="muted" style={{ marginTop: 0 }}>
                {profile.description}
              </p>
              <div className="exit-list">
                {Object.entries(profile.oos_summary.exit_reasons).map(([reason, count]) => (
                  <div className="exit-item" key={reason}>
                    <span className="eyebrow">{reason.replace(/_/g, " ")}</span>
                    <strong>{count}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="panel" aria-label="Portfolio ledger and signals">
            <div className="panel-head">
              <div>
                <span className="eyebrow">System Reference Portfolio &amp; Xiezhi Leaders</span>
                <h2 className="panel-title">Model Reference Book &amp; Signals</h2>
              </div>

              <div className="ledger-tools">
                <input
                  type="search"
                  className="filter-input"
                  placeholder="Filter symbol, sector, exit..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Filter ledger rows"
                />
                <div className="segmented" role="tablist" aria-label="Ledger sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ledgerTab === "signals"}
                    className={ledgerTab === "signals" ? "seg-btn active" : "seg-btn"}
                    onClick={() => setLedgerTab("signals")}
                  >
                    Xiezhi Signals ({filteredSignals.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ledgerTab === "open"}
                    className={ledgerTab === "open" ? "seg-btn active" : "seg-btn"}
                    onClick={() => setLedgerTab("open")}
                  >
                    Model Open Book ({filteredOpen.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ledgerTab === "closed"}
                    className={ledgerTab === "closed" ? "seg-btn active" : "seg-btn"}
                    onClick={() => setLedgerTab("closed")}
                  >
                    Model Closed ({filteredClosed.length})
                  </button>
                </div>
              </div>
            </div>

            {ledgerTab === "open" ? (
              filteredOpen.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table ledger-table">
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th className="num">Unrealized</th>
                        <th className="num">Forecast</th>
                        <th className="num">Last</th>
                        <th className="num">Stop Price (Dist)</th>
                        <th className="num">Weight</th>
                        <th className="num">Entry</th>
                        <th className="num">Hold</th>
                        <th>Entry Date</th>
                        <th>Sector</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOpen.map((pos) => (
                        <tr key={`${pos.symbol}-${pos.entry_date}`}>
                          <td className="cell-symbol">
                            <a
                              className="ticker-link"
                              href={baizeStockUrl(pos.symbol)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Inspect ${pos.symbol} on Baize (AI forecast & chart)`}
                            >
                              {pos.symbol} ↗
                            </a>
                          </td>
                          <td
                            data-label="Unrealized"
                            className={`num cell-primary ${pos.pnl_pct >= 0 ? "pos" : "neg"}`}
                          >
                            {fmtSignedPct(pos.pnl_pct)}
                          </td>
                          <td data-label="Forecast" className="num">
                            {pos.forecast.toFixed(1)}
                          </td>
                          <td data-label="Last" className="num">
                            {fmtPrice(pos.last_close)}
                          </td>
                          <td data-label="Stop Price" className="num">
                            {fmtPrice(pos.stop_price)}{" "}
                            <span className="muted">(-{pos.stop_pct.toFixed(1)}%)</span>
                          </td>
                          <td data-label="Weight" className="num">
                            {pos.weight_pct.toFixed(2)}%
                          </td>
                          <td data-label="Entry" className="num">
                            {fmtPrice(pos.entry_close)}
                          </td>
                          <td data-label="Hold" className="num">
                            {pos.hold_days}d
                          </td>
                          <td data-label="Entry Date" className="mono">
                            {pos.entry_date}
                          </td>
                          <td data-label="Sector" className="sector-cell cell-wide" title={pos.sector}>
                            {pos.sector}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-box">No open equity swings match the current filter.</div>
              )
            ) : null}

            {ledgerTab === "closed" ? (
              filteredClosed.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table ledger-table">
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th className="num">Net Return</th>
                        <th>Exit Reason</th>
                        <th className="num">Entry Px</th>
                        <th className="num">Exit Px</th>
                        <th className="num">Hold</th>
                        <th>Entry</th>
                        <th>Exit</th>
                        <th>Sector</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredClosed.map((tr) => (
                        <tr key={`${tr.symbol}-${tr.entry_date}-${tr.exit_date}`}>
                          <td className="cell-symbol">
                            <a
                              className="ticker-link"
                              href={baizeStockUrl(tr.symbol)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Inspect ${tr.symbol} on Baize (AI forecast & chart)`}
                            >
                              {tr.symbol} ↗
                            </a>
                          </td>
                          <td
                            data-label="Net Return"
                            className={`num cell-primary ${tr.net_ret_pct >= 0 ? "pos" : "neg"}`}
                          >
                            {fmtSignedPct(tr.net_ret_pct)}
                          </td>
                          <td data-label="Exit Reason">
                            <span className="reason-pill">{tr.reason.replace(/_/g, " ")}</span>
                          </td>
                          <td data-label="Entry Px" className="num">
                            {fmtPrice(tr.entry_close)}
                          </td>
                          <td data-label="Exit Px" className="num">
                            {fmtPrice(tr.exit_close)}
                          </td>
                          <td data-label="Hold" className="num">
                            {tr.hold_days}d
                          </td>
                          <td data-label="Entry Date" className="mono">
                            {tr.entry_date}
                          </td>
                          <td data-label="Exit Date" className="mono">
                            {tr.exit_date}
                          </td>
                          <td data-label="Sector" className="sector-cell cell-wide" title={tr.sector}>
                            {tr.sector}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-box">No closed trades match the current filter.</div>
              )
            ) : null}

            {ledgerTab === "signals" ? (
              filteredSignals.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table ledger-table">
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th className="num">Confidence (-20..+20)</th>
                        <th className="num">Close</th>
                        <th className="num">Ann. Vol</th>
                        <th className="num">20d Turnover</th>
                        <th>Sector</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSignals.map((sig) => {
                        const pct = Math.min(100, Math.max(0, (sig.confidence / 20) * 100));
                        return (
                          <tr key={sig.symbol}>
                            <td className="cell-symbol">
                              <a
                                className="ticker-link"
                                href={baizeStockUrl(sig.symbol)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Inspect ${sig.symbol} on Baize (AI forecast & chart)`}
                              >
                                {sig.symbol} ↗
                              </a>
                            </td>
                            <td data-label="Confidence (-20..+20)" className="num cell-primary">
                              <span className="conf-meter">
                                <span className="conf-bar-bg">
                                  <span
                                    className="conf-bar-fill"
                                    style={{ width: `${pct}%` }}
                                  />
                                </span>
                                <strong>{sig.confidence.toFixed(1)}</strong>
                              </span>
                            </td>
                            <td data-label="Close" className="num">
                              {fmtPrice(sig.close)}
                            </td>
                            <td data-label="Ann. Vol" className="num">
                              {sig.ann_vol_pct.toFixed(1)}%
                            </td>
                            <td data-label="20d Turnover" className="num">
                              ₹{sig.turnover_20d_cr.toFixed(1)} Cr
                            </td>
                            <td data-label="Sector" className="sector-cell cell-wide" title={sig.sector}>
                              {sig.sector}
                            </td>
                            <td className="cell-action">
                              <button
                                type="button"
                                className="fit-btn"
                                onClick={() => {
                                  setPrefillSignal({
                                    symbol: sig.symbol,
                                    confidence: sig.confidence,
                                    source: "Xiezhi",
                                    nonce: Date.now(),
                                  });
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                              >
                                Size in My Book
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-box">No top confidence signals match the current filter.</div>
              )
            ) : null}
          </section>

          <footer className="colophon">
            <div className="colophon-copy">
              <p>
                xiezhi (獬豸) publishes anonymized rule-driven swing telemetry: volatility-parity
                position sizing, causal index &amp; breadth cash-shield regime gating, and idle
                liquid-bond reserve accounting net of 23 bps round-trip delivery friction. For
                research and systematic engineering demonstration only; not investment advice.
                Generated {bundle.generated_at_utc} (schema v{bundle.schema_version}).
              </p>
              <p className="privacy-line">
                <strong>Privacy Notice:</strong> Personal holdings, cash balances, and external
                signals stay strictly in your browser&apos;s <code>localStorage</code> and are never
                sent to any backend. Market EOD data loads read-only from GitHub
                (<code>xiezhi-data</code>) and Mutual Fund NAVs load on-demand from{" "}
                <code>api.mfapi.in</code>. Anonymous Google Tag analytics (<code>GTM-TTFB7GKZ</code>)
                runs only when accepted.
              </p>
              {showPrivacyNotice ? (
                <div className="privacy-drawer">
                  <p>
                    <strong>Local Storage Keys:</strong> <code>xiezhi:mybook:v1</code> (holdings,
                    cash, journal, signals), <code>xiezhi:theme:v1</code> (Paper/Ink theme), and{" "}
                    <code>okb:consent:v1</code> (analytics consent shared across Optimum Kinetics
                    Bridge). Use <em>Export JSON</em> / <em>Clear Book</em> in My Book at any time
                    to back up or wipe your portfolio data.
                  </p>
                </div>
              ) : null}
            </div>
            <div className="colophon-links">
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowPrivacyNotice((v) => !v)}
              >
                {showPrivacyNotice ? "Hide Privacy Details" : "Privacy Details"}
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => setReopenConsent(true)}
              >
                Cookie Settings
              </button>
              <a
                href="https://www.tradingview.com/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Charts by TradingView
              </a>
            </div>
          </footer>
        </>
      )}
      <ConsentBanner
        forceOpen={reopenConsent}
        onSettled={() => setReopenConsent(false)}
      />
    </div>
  );
}

export default App;
