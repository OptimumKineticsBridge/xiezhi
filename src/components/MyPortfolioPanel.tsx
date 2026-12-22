import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { tradingViewChartUrl } from "../chartUrl";
import {
  bookPositionIntoState,
  closePositionInState,
  computeRiskBudgetSizing,
  createEmptyMyBook,
  evaluateMyBook,
  formatInr,
  makeRecordId,
  normalizeSymbol,
  parseMyBookImportJson,
  type ExternalSignal,
  type MyBookState,
} from "../myBook";
import type { ProfileBundle, ProfileKey, XiezhiBundle } from "../types";

export interface PrefillSignalRequest {
  symbol: string;
  confidence: number;
  source: string;
  nonce: number;
}

interface MyPortfolioPanelProps {
  bundle: XiezhiBundle;
  profileKey: ProfileKey;
  profile: ProfileBundle;
  state: MyBookState;
  onChangeState: (next: MyBookState) => void;
  prefillSignal: PrefillSignalRequest | null;
}

type BookTab = "holdings" | "signals" | "journal";

function fmtSignedPct(val: number, digits = 2): string {
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(digits)}%`;
}

function fmtPrice(val: number): string {
  return val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function MyPortfolioPanel({
  bundle,
  profileKey,
  profile,
  state,
  onChangeState,
  prefillSignal,
}: MyPortfolioPanelProps) {
  const [tab, setTab] = useState<BookTab>("holdings");
  const [showAddPos, setShowAddPos] = useState(false);
  const [showAddSig, setShowAddSig] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [cashDraft, setCashDraft] = useState(() => String(Math.round(state.cashInr)));
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Add Holding form state
  const [posSymbol, setPosSymbol] = useState("");
  const [posShares, setPosShares] = useState("10");
  const [posEntryPrice, setPosEntryPrice] = useState("");
  const [posEntryDate, setPosEntryDate] = useState(bundle.last_market_date);
  const [posStopPct, setPosStopPct] = useState("");
  const [posManualLast, setPosManualLast] = useState("");
  const [posSource, setPosSource] = useState("External");
  const [posDeductCash, setPosDeductCash] = useState(false);

  // Inline Close Position state
  const [closingId, setClosingId] = useState<string | null>(null);
  const [closePriceDraft, setClosePriceDraft] = useState("");
  const [closeReasonDraft, setCloseReasonDraft] = useState("Manual Exit");

  // Add External Signal form state
  const [sigSymbol, setSigSymbol] = useState("");
  const [sigSource, setSigSource] = useState("Baize");
  const [sigConfidence, setSigConfidence] = useState("12");
  const [sigManualPrice, setSigManualPrice] = useState("");
  const [sigManualStopPct, setSigManualStopPct] = useState("");

  useEffect(() => {
    setCashDraft(String(Math.round(state.cashInr)));
  }, [state.cashInr]);

  useEffect(() => {
    if (!prefillSignal) return;
    setTab("signals");
    setShowAddSig(true);
    setSigSymbol(prefillSignal.symbol);
    setSigSource(prefillSignal.source);
    setSigConfidence(String(Math.round(prefillSignal.confidence * 10) / 10));
    setSigManualPrice("");
    setSigManualStopPct("");
  }, [prefillSignal]);

  const summary = useMemo(
    () => evaluateMyBook(state, bundle.universe_snapshot),
    [state, bundle.universe_snapshot],
  );

  const posSnap = bundle.universe_snapshot[normalizeSymbol(posSymbol)];
  const sigSnap = bundle.universe_snapshot[normalizeSymbol(sigSymbol)];
  const universeLabel =
    bundle.universe === "nifty500" ? "NIFTY 500" : "NSE Mainboard";

  const handleApplyCash = (e: FormEvent) => {
    e.preventDefault();
    const val = Number(cashDraft);
    if (!Number.isFinite(val) || val < 0) return;
    onChangeState({ ...state, cashInr: Math.round(val * 100) / 100 });
  };

  const handleAddPosition = (e: FormEvent) => {
    e.preventDefault();
    const sym = normalizeSymbol(posSymbol);
    if (!sym) return;
    const shares = Math.floor(Number(posShares));
    const entryPrice = Number(posEntryPrice || posSnap?.close || 0);
    if (!Number.isFinite(shares) || shares < 1 || !Number.isFinite(entryPrice) || entryPrice <= 0) {
      return;
    }
    const stopPct = Number(posStopPct || posSnap?.stop_pct || 8);
    const manualLast = posManualLast.trim() ? Number(posManualLast) : null;
    onChangeState(
      bookPositionIntoState(
        state,
        {
          symbol: sym,
          sector: posSnap?.sector ?? "Other",
          shares,
          entryPrice,
          entryDate: posEntryDate || bundle.last_market_date,
          stopPct: Number.isFinite(stopPct) && stopPct > 0 ? stopPct : 8,
          manualLastPrice:
            manualLast !== null && Number.isFinite(manualLast) && manualLast > 0 ? manualLast : null,
          source: posSource,
        },
        bundle.cost_assumption_bps,
        posDeductCash,
      ),
    );
    setPosSymbol("");
    setPosEntryPrice("");
    setPosStopPct("");
    setPosManualLast("");
    setShowAddPos(false);
  };

  const handleAddSignal = (e: FormEvent) => {
    e.preventDefault();
    const sym = normalizeSymbol(sigSymbol);
    if (!sym) return;
    const conf = Math.min(20, Math.max(-20, Number(sigConfidence) || 0));
    const mPrice = sigManualPrice.trim() ? Number(sigManualPrice) : null;
    const mStop = sigManualStopPct.trim() ? Number(sigManualStopPct) : null;
    const nextSig: ExternalSignal = {
      id: makeRecordId("sig"),
      symbol: sym,
      sector: sigSnap?.sector ?? "Other",
      source: sigSource.trim() || "External",
      confidence: conf,
      manualPrice: mPrice !== null && Number.isFinite(mPrice) && mPrice > 0 ? mPrice : null,
      manualStopPct: mStop !== null && Number.isFinite(mStop) && mStop > 0 ? mStop : null,
      manualAnnVolPct: null,
      addedDate: bundle.last_market_date,
      notes: "",
    };
    onChangeState({
      ...state,
      externalSignals: [nextSig, ...state.externalSignals],
    });
    setSigSymbol("");
    setSigManualPrice("");
    setSigManualStopPct("");
    setShowAddSig(false);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `xiezhi-mybook-${bundle.last_market_date}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseMyBookImportJson(text);
      onChangeState(restored);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : "Failed to import backup JSON.");
    }
  };

  return (
    <section className="panel mybook-panel" aria-label="Browser-local portfolio and external signals">
      <div className="panel-head">
        <div>
          <span className="eyebrow">
            Browser-Local Workspace · Stays Private In This Browser ·{" "}
            {profileKey.toUpperCase()} Guardrails
          </span>
          <h2 className="panel-title">My Book &amp; External Signal Sizer</h2>
        </div>

        <div className="mybook-actions">
          <form className="cash-form" onSubmit={handleApplyCash}>
            <label className="cash-label">
              Cash / Liquid Reserve (₹)
              <input
                type="number"
                min="0"
                step="1000"
                className="filter-input cash-input"
                value={cashDraft}
                onChange={(e) => setCashDraft(e.target.value)}
              />
            </label>
            <button type="submit" className="fit-btn">
              Set Cash
            </button>
          </form>

          <button type="button" className="fit-btn" onClick={handleExportJson}>
            Export JSON
          </button>
          <button
            type="button"
            className="fit-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={handleImportJson}
          />
          {confirmReset ? (
            <button
              type="button"
              className="fit-btn danger-btn"
              onClick={() => {
                onChangeState(createEmptyMyBook(state.cashInr));
                setConfirmReset(false);
              }}
            >
              Confirm Clear Book
            </button>
          ) : (
            <button
              type="button"
              className="fit-btn"
              onClick={() => setConfirmReset(true)}
            >
              Clear Book
            </button>
          )}
        </div>
      </div>

      {importError ? <div className="status-box error">{importError}</div> : null}

      <div className="mybook-summary-grid">
        <div className="alloc-bar-wrap">
          <div className="alloc-bar-labels">
            <span>
              Total NAV: <strong>{formatInr(summary.totalNavInr)}</strong>
            </span>
            <span>
              Equity: <strong className="pos">{formatInr(summary.equityValueInr)}</strong> (
              {summary.equityPct.toFixed(1)}%) · Liquid Reserve:{" "}
              <strong>{formatInr(summary.liquidCashInr)}</strong> ({summary.liquidPct.toFixed(1)}%)
            </span>
          </div>
          <div className="alloc-track" aria-hidden="true">
            <div
              className="alloc-eq"
              style={{ width: `${Math.min(100, Math.max(0, summary.equityPct))}%` }}
            />
            <div
              className="alloc-bond"
              style={{ width: `${Math.min(100, Math.max(0, summary.liquidPct))}%` }}
            />
          </div>
          <div className="alloc-sub">
            <span>
              Open Heat:{" "}
              <strong
                className={
                  profile.max_open_risk_pct !== null &&
                  summary.openHeatPct > profile.max_open_risk_pct
                    ? "neg"
                    : ""
                }
              >
                {summary.openHeatPct.toFixed(2)}%
              </strong>
              {profile.max_open_risk_pct !== null
                ? ` / ${profile.max_open_risk_pct.toFixed(1)}% cap`
                : " (uncapped)"}
            </span>
            <span>
              Unrealized PnL:{" "}
              <strong className={summary.unrealizedPnlInr >= 0 ? "pos" : "neg"}>
                {summary.unrealizedPnlInr >= 0 ? "+" : ""}
                {formatInr(summary.unrealizedPnlInr)} ({fmtSignedPct(summary.unrealizedPnlPct)})
              </strong>
            </span>
            <span>
              Realized PnL:{" "}
              <strong className={summary.realizedPnlInr >= 0 ? "pos" : "neg"}>
                {summary.realizedPnlInr >= 0 ? "+" : ""}
                {formatInr(summary.realizedPnlInr)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      <div className="panel-head" style={{ marginTop: 16 }}>
        <div className="segmented" role="tablist" aria-label="My portfolio sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "holdings"}
            className={tab === "holdings" ? "seg-btn active" : "seg-btn"}
            onClick={() => setTab("holdings")}
          >
            My Holdings ({summary.positions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "signals"}
            className={tab === "signals" ? "seg-btn active" : "seg-btn"}
            onClick={() => setTab("signals")}
          >
            External Signals &amp; Sizer ({state.externalSignals.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "journal"}
            className={tab === "journal" ? "seg-btn active" : "seg-btn"}
            onClick={() => setTab("journal")}
          >
            My Closed Journal ({state.closedTrades.length})
          </button>
        </div>

        <div className="ledger-tools">
          <button
            type="button"
            className="fit-btn"
            onClick={() => {
              setTab("holdings");
              setShowAddPos((v) => !v);
            }}
          >
            {showAddPos ? "Close Holding Form" : "+ Add Holding"}
          </button>
          <button
            type="button"
            className="fit-btn"
            onClick={() => {
              setTab("signals");
              setShowAddSig((v) => !v);
            }}
          >
            {showAddSig ? "Close Signal Form" : "+ Add External Signal"}
          </button>
        </div>
      </div>

      {tab === "holdings" && showAddPos ? (
        <form className="inline-form" onSubmit={handleAddPosition}>
          <div className="form-grid">
            <label>
              Ticker (NSE)
              <input
                required
                className="filter-input"
                placeholder="e.g. RELIANCE"
                value={posSymbol}
                onChange={(e) => setPosSymbol(e.target.value)}
              />
            </label>
            <label>
              Shares
              <input
                required
                type="number"
                min="1"
                step="1"
                className="filter-input"
                value={posShares}
                onChange={(e) => setPosShares(e.target.value)}
              />
            </label>
            <label>
              Entry Price (₹)
              <input
                type="number"
                min="0.05"
                step="0.05"
                className="filter-input"
                placeholder={posSnap ? String(posSnap.close) : "Required"}
                value={posEntryPrice}
                onChange={(e) => setPosEntryPrice(e.target.value)}
              />
            </label>
            <label>
              Entry Date
              <input
                type="date"
                className="filter-input"
                value={posEntryDate}
                onChange={(e) => setPosEntryDate(e.target.value)}
              />
            </label>
            <label>
              Stop % (5σ auto)
              <input
                type="number"
                min="1"
                max="50"
                step="0.1"
                className="filter-input"
                placeholder={posSnap ? `${posSnap.stop_pct}%` : "8.0%"}
                value={posStopPct}
                onChange={(e) => setPosStopPct(e.target.value)}
              />
            </label>
            <label>
              Source
              <input
                className="filter-input"
                value={posSource}
                onChange={(e) => setPosSource(e.target.value)}
              />
            </label>
            <label>
              Manual Last Price (outside feed)
              <input
                type="number"
                min="0.05"
                step="0.05"
                className="filter-input"
                placeholder={posSnap ? "Auto from EOD" : "Optional"}
                value={posManualLast}
                onChange={(e) => setPosManualLast(e.target.value)}
              />
            </label>
          </div>
          <div className="form-foot">
            <span className="mono muted">
              {posSnap
                ? `Matched ${universeLabel}: ${posSnap.sector} · EOD ₹${posSnap.close.toFixed(2)} · 5σ Stop ${posSnap.stop_pct}% · Xiezhi Conf ${posSnap.confidence.toFixed(1)}`
                : posSymbol.trim()
                  ? `Symbol outside ${universeLabel} feed — enter Entry Price / Manual Last Price manually.`
                  : `Enter an NSE ticker to auto-resolve ${universeLabel} EOD price and 5σ stop.`}
            </span>
            <div className="form-foot-right">
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={posDeductCash}
                  onChange={(e) => setPosDeductCash(e.target.checked)}
                />
                Deduct outlay from Cash Balance
              </label>
              <button type="submit" className="seg-btn active">
                Save Holding
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {tab === "signals" && showAddSig ? (
        <form className="inline-form" onSubmit={handleAddSignal}>
          <div className="form-grid">
            <label>
              Ticker (NSE)
              <input
                required
                className="filter-input"
                placeholder="e.g. BAJAJ-AUTO"
                value={sigSymbol}
                onChange={(e) => setSigSymbol(e.target.value)}
              />
            </label>
            <label>
              Signal Source
              <input
                className="filter-input"
                placeholder="Baize / Screener / TV"
                value={sigSource}
                onChange={(e) => setSigSource(e.target.value)}
              />
            </label>
            <label>
              Confidence (-20..+20)
              <input
                required
                type="number"
                min="-20"
                max="20"
                step="0.5"
                className="filter-input"
                value={sigConfidence}
                onChange={(e) => setSigConfidence(e.target.value)}
              />
            </label>
            <label>
              Ref Price (if outside feed)
              <input
                type="number"
                min="0.05"
                step="0.05"
                className="filter-input"
                placeholder={sigSnap ? `EOD ₹${sigSnap.close}` : "Required if outside"}
                value={sigManualPrice}
                onChange={(e) => setSigManualPrice(e.target.value)}
              />
            </label>
            <label>
              Custom Stop % (optional)
              <input
                type="number"
                min="1"
                max="50"
                step="0.1"
                className="filter-input"
                placeholder={sigSnap ? `${sigSnap.stop_pct}% (5σ)` : "8.0%"}
                value={sigManualStopPct}
                onChange={(e) => setSigManualStopPct(e.target.value)}
              />
            </label>
          </div>
          <div className="form-foot">
            <span className="mono muted">
              {sigSnap
                ? `Matched ${universeLabel}: EOD ₹${sigSnap.close.toFixed(2)} · 5σ Stop ${sigSnap.stop_pct}% · Xiezhi Conf ${sigSnap.confidence.toFixed(1)}`
                : "Signals stay in your browser and are sized against your live NAV, open heat, and regime gate."}
            </span>
            <button type="submit" className="seg-btn active">
              Add Signal To Sizer
            </button>
          </div>
        </form>
      ) : null}

      {tab === "holdings" ? (
        summary.positions.length > 0 ? (
          <div className="table-scroll">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th className="num">Unrealized PnL</th>
                  <th className="num">Xiezhi Conf</th>
                  <th className="num">Shares</th>
                  <th className="num">Entry → Last</th>
                  <th className="num">Trail Stop (Dist)</th>
                  <th className="num">Value (Wt)</th>
                  <th>Source</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {summary.positions.map((item) => {
                  const p = item.pos;
                  const isClosing = closingId === p.id;
                  return (
                    <tr key={p.id}>
                      <td className="cell-symbol">
                        <a
                          className="ticker-link"
                          href={tradingViewChartUrl(p.symbol)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {p.symbol} ↗
                        </a>
                        {item.stopBreached ? (
                          <span className="warn-pill">STOP HIT</span>
                        ) : null}
                      </td>
                      <td
                        data-label="Unrealized PnL"
                        className={`num cell-primary ${item.unrealizedPnlInr >= 0 ? "pos" : "neg"}`}
                      >
                        {item.unrealizedPnlInr >= 0 ? "+" : ""}
                        {formatInr(item.unrealizedPnlInr)} ({fmtSignedPct(item.unrealizedPnlPct)})
                      </td>
                      <td data-label="Xiezhi Conf" className="num">
                        {item.xiezhiConfidence !== null
                          ? item.xiezhiConfidence.toFixed(1)
                          : "—"}
                      </td>
                      <td data-label="Shares" className="num">
                        {p.shares}
                      </td>
                      <td data-label="Entry → Last" className="num">
                        {fmtPrice(p.entryPrice)} → {fmtPrice(item.lastPrice)}
                      </td>
                      <td data-label="Trail Stop" className="num">
                        {fmtPrice(item.stopPrice)}{" "}
                        <span className="muted">(-{item.distToStopPct.toFixed(1)}%)</span>
                      </td>
                      <td data-label="Value (Weight)" className="num">
                        {formatInr(item.marketValueInr)}{" "}
                        <span className="muted">({item.weightPct.toFixed(1)}%)</span>
                      </td>
                      <td data-label="Source">
                        <span className="reason-pill">{p.source}</span>
                      </td>
                      <td className="cell-action">
                        {isClosing ? (
                          <span className="inline-close">
                            <input
                              type="number"
                              step="0.05"
                              className="filter-input mini-input"
                              value={closePriceDraft}
                              onChange={(e) => setClosePriceDraft(e.target.value)}
                            />
                            <input
                              className="filter-input mini-input"
                              value={closeReasonDraft}
                              onChange={(e) => setCloseReasonDraft(e.target.value)}
                            />
                            <button
                              type="button"
                              className="fit-btn"
                              onClick={() => {
                                const px = Number(closePriceDraft) || item.lastPrice;
                                onChangeState(
                                  closePositionInState(
                                    state,
                                    p.id,
                                    px,
                                    bundle.last_market_date,
                                    closeReasonDraft || "Manual Exit",
                                    bundle.cost_assumption_bps,
                                  ),
                                );
                                setClosingId(null);
                              }}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="fit-btn"
                              onClick={() => setClosingId(null)}
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <span className="inline-close">
                            <button
                              type="button"
                              className="fit-btn"
                              onClick={() => {
                                setClosingId(p.id);
                                setClosePriceDraft(String(item.lastPrice));
                                setCloseReasonDraft(
                                  item.stopBreached ? "Stop Hit" : "Manual Exit",
                                );
                              }}
                            >
                              Close
                            </button>
                            <button
                              type="button"
                              className="fit-btn"
                              onClick={() =>
                                onChangeState({
                                  ...state,
                                  positions: state.positions.filter((x) => x.id !== p.id),
                                })
                              }
                            >
                              Remove
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-box">
            Currently 100% in Cash / Liquid Reserve ({formatInr(summary.liquidCashInr)}). Add an
            existing holding or size an external / Xiezhi signal to deploy capital.
          </div>
        )
      ) : null}

      {tab === "signals" ? (
        state.externalSignals.length > 0 ? (
          <div className="table-scroll">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th className="num">Ext Conf</th>
                  <th className="num">Xiezhi Conf</th>
                  <th className="num">Sized Qty / Outlay</th>
                  <th>Guardrail Check</th>
                  <th className="num">Ref Price</th>
                  <th className="num">Stop Price</th>
                  <th>Source</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {state.externalSignals.map((sig) => {
                  const snap = bundle.universe_snapshot[sig.symbol];
                  const sizing = computeRiskBudgetSizing({
                    symbol: sig.symbol,
                    sector: sig.sector,
                    confidence: sig.confidence,
                    manualPrice: sig.manualPrice,
                    manualStopPct: sig.manualStopPct,
                    manualAnnVolPct: sig.manualAnnVolPct,
                    summary,
                    profile,
                    regime: bundle.regime,
                    costAssumptionBps: bundle.cost_assumption_bps,
                    universeSnapshot: bundle.universe_snapshot,
                  });
                  const qtyToBook =
                    sizing.suggestedShares > 0 ? sizing.suggestedShares : sizing.unblockedShares;
                  return (
                    <tr key={sig.id}>
                      <td className="cell-symbol">
                        <a
                          className="ticker-link"
                          href={tradingViewChartUrl(sig.symbol)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {sig.symbol} ↗
                        </a>
                      </td>
                      <td data-label="Ext Conf" className="num cell-primary">
                        <strong>{sig.confidence.toFixed(1)}</strong>
                      </td>
                      <td data-label="Xiezhi Conf" className="num">
                        {snap ? snap.confidence.toFixed(1) : <span className="muted">—</span>}
                      </td>
                      <td data-label="Sized Qty / Outlay" className="num">
                        {sizing.suggestedShares > 0 ? (
                          <>
                            <strong>{sizing.suggestedShares} sh</strong> ·{" "}
                            {formatInr(sizing.outlayInr)}
                          </>
                        ) : sizing.unblockedShares > 0 && sizing.price !== null ? (
                          <span className="muted">
                            0 sh (unblocked: {sizing.unblockedShares} sh)
                          </span>
                        ) : (
                          "0 sh"
                        )}
                      </td>
                      <td data-label="Guardrail">
                        <span
                          className={
                            sizing.status === "READY" ? "guard-pill ok" : "guard-pill warn"
                          }
                          title={sizing.reason}
                        >
                          {sizing.status === "READY" ? "READY" : sizing.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td data-label="Ref Price" className="num">
                        {sizing.price !== null ? fmtPrice(sizing.price) : "Missing"}
                      </td>
                      <td data-label="Stop Price" className="num">
                        {sizing.stopPrice !== null ? (
                          <>
                            {fmtPrice(sizing.stopPrice)}{" "}
                            <span className="muted">(-{sizing.stopPct.toFixed(1)}%)</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td data-label="Source">
                        <span className="reason-pill">{sig.source}</span>
                      </td>
                      <td className="cell-action">
                        <span className="inline-close">
                          <button
                            type="button"
                            className="fit-btn"
                            disabled={sizing.price === null || qtyToBook < 1}
                            onClick={() => {
                              if (sizing.price === null || qtyToBook < 1) return;
                              onChangeState(
                                bookPositionIntoState(
                                  state,
                                  {
                                    symbol: sig.symbol,
                                    sector: snap?.sector ?? sig.sector,
                                    shares: qtyToBook,
                                    entryPrice: sizing.price,
                                    entryDate: bundle.last_market_date,
                                    stopPct: sizing.stopPct,
                                    manualLastPrice: sig.manualPrice,
                                    source: sig.source,
                                  },
                                  bundle.cost_assumption_bps,
                                  true,
                                ),
                              );
                              setTab("holdings");
                            }}
                          >
                            Book ({qtyToBook})
                          </button>
                          <button
                            type="button"
                            className="fit-btn"
                            onClick={() =>
                              onChangeState({
                                ...state,
                                externalSignals: state.externalSignals.filter(
                                  (x) => x.id !== sig.id,
                                ),
                              })
                            }
                          >
                            Drop
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-box">
            No external signals queued yet. Add your own trade ideas or click &ldquo;Size in My
            Book&rdquo; on any Xiezhi confidence leader below.
          </div>
        )
      ) : null}

      {tab === "journal" ? (
        state.closedTrades.length > 0 ? (
          <div className="table-scroll">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th className="num">Net Return</th>
                  <th className="num">Realized PnL</th>
                  <th className="num">Shares</th>
                  <th className="num">Entry → Exit Px</th>
                  <th>Entry → Exit</th>
                  <th>Reason</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {state.closedTrades.map((tr) => (
                  <tr key={tr.id}>
                    <td className="cell-symbol">
                      <a
                        className="ticker-link"
                        href={tradingViewChartUrl(tr.symbol)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {tr.symbol} ↗
                      </a>
                    </td>
                    <td
                      data-label="Net Return"
                      className={`num cell-primary ${tr.netRetPct >= 0 ? "pos" : "neg"}`}
                    >
                      {fmtSignedPct(tr.netRetPct)}
                    </td>
                    <td
                      data-label="Realized PnL"
                      className={`num ${tr.realizedPnlInr >= 0 ? "pos" : "neg"}`}
                    >
                      {tr.realizedPnlInr >= 0 ? "+" : ""}
                      {formatInr(tr.realizedPnlInr)}
                    </td>
                    <td data-label="Shares" className="num">
                      {tr.shares}
                    </td>
                    <td data-label="Entry → Exit Px" className="num">
                      {fmtPrice(tr.entryPrice)} → {fmtPrice(tr.exitPrice)}
                    </td>
                    <td data-label="Dates" className="mono">
                      {tr.entryDate} → {tr.exitDate}
                    </td>
                    <td data-label="Reason">
                      <span className="reason-pill">{tr.reason}</span>
                    </td>
                    <td data-label="Source">
                      <span className="reason-pill">{tr.source}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-box">No closed browser-local trades logged yet.</div>
        )
      ) : null}
    </section>
  );
}
