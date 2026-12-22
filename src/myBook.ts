import type {
  ProfileBundle,
  RegimeSnapshot,
  UniverseSymbolSnapshot,
  XiezhiBundle,
} from "./types";

export const MY_BOOK_STORAGE_KEY = "xiezhi:mybook:v1";
export const DEFAULT_CASH_INR = 2_500_000;

export interface MyPosition {
  id: string;
  symbol: string;
  sector: string;
  shares: number;
  entryPrice: number;
  entryDate: string;
  highestClose: number;
  stopPct: number;
  customStopPrice: number | null;
  manualLastPrice: number | null;
  source: string;
  notes: string;
}

export interface MyClosedTrade {
  id: string;
  symbol: string;
  sector: string;
  shares: number;
  entryPrice: number;
  exitPrice: number;
  entryDate: string;
  exitDate: string;
  netRetPct: number;
  realizedPnlInr: number;
  source: string;
  reason: string;
}

export interface ExternalSignal {
  id: string;
  symbol: string;
  sector: string;
  source: string;
  confidence: number;
  manualPrice: number | null;
  manualStopPct: number | null;
  manualAnnVolPct: number | null;
  addedDate: string;
  notes: string;
}

export interface MyBookState {
  version: 1;
  cashInr: number;
  lastSyncedEodDate: string | null;
  positions: MyPosition[];
  closedTrades: MyClosedTrade[];
  externalSignals: ExternalSignal[];
}

export interface EvaluatedPosition {
  pos: MyPosition;
  inUniverse: boolean;
  xiezhiConfidence: number | null;
  lastPrice: number;
  effectiveHighest: number;
  stopPrice: number;
  distToStopPct: number;
  marketValueInr: number;
  costBasisInr: number;
  unrealizedPnlInr: number;
  unrealizedPnlPct: number;
  openRiskInr: number;
  weightPct: number;
  stopBreached: boolean;
}

export interface MyBookSummary {
  positions: EvaluatedPosition[];
  equityValueInr: number;
  liquidCashInr: number;
  totalNavInr: number;
  equityPct: number;
  liquidPct: number;
  openHeatInr: number;
  openHeatPct: number;
  unrealizedPnlInr: number;
  unrealizedPnlPct: number;
  realizedPnlInr: number;
  sectorValues: Record<string, number>;
}

export type SizerStatus =
  | "READY"
  | "CASH_SHIELD"
  | "HEAT_CAP_FULL"
  | "SECTOR_CAP_FULL"
  | "NON_POSITIVE_CONFIDENCE"
  | "MISSING_PRICE"
  | "INSUFFICIENT_CASH";

export interface SignalSizingResult {
  status: SizerStatus;
  reason: string;
  price: number | null;
  stopPct: number;
  annVolPct: number;
  stopPrice: number | null;
  suggestedShares: number;
  unblockedShares: number;
  outlayInr: number;
  weightPct: number;
  riskInr: number;
  riskPctOfNav: number;
}

export function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

export function createEmptyMyBook(cashInr = DEFAULT_CASH_INR): MyBookState {
  return {
    version: 1,
    cashInr: Number.isFinite(cashInr) && cashInr >= 0 ? cashInr : DEFAULT_CASH_INR,
    lastSyncedEodDate: null,
    positions: [],
    closedTrades: [],
    externalSignals: [],
  };
}

export function makeRecordId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Update stored `highestClose` for NIFTY-500 positions once per new EOD date. */
export function syncPositionsWithEod(
  state: MyBookState,
  lastMarketDate: string,
  universeSnapshot: Record<string, UniverseSymbolSnapshot>,
): MyBookState {
  if (state.lastSyncedEodDate === lastMarketDate) {
    return state;
  }
  let changed = false;
  const nextPositions = state.positions.map((pos) => {
    const snap = universeSnapshot[pos.symbol];
    if (!snap || pos.manualLastPrice !== null) return pos;
    const nextHigh = Math.max(pos.highestClose, pos.entryPrice, snap.close);
    if (nextHigh > pos.highestClose || pos.sector === "Other") {
      changed = true;
      return {
        ...pos,
        highestClose: nextHigh,
        sector: pos.sector === "Other" ? snap.sector : pos.sector,
      };
    }
    return pos;
  });
  return {
    ...state,
    lastSyncedEodDate: lastMarketDate,
    positions: changed ? nextPositions : state.positions,
  };
}

/** Compute mark-to-market equity, liquid reserve, open stop-heat, and per-holding stops. */
export function evaluateMyBook(
  state: MyBookState,
  universeSnapshot: Record<string, UniverseSymbolSnapshot>,
): MyBookSummary {
  const prelim = state.positions.map((pos) => {
    const snap = universeSnapshot[pos.symbol];
    const lastPrice = pos.manualLastPrice ?? snap?.close ?? pos.entryPrice;
    const effectiveHighest = Math.max(pos.highestClose, pos.entryPrice, lastPrice);
    const trailingStop = effectiveHighest * (1 - Math.min(50, Math.max(0.5, pos.stopPct)) / 100);
    const stopPrice =
      pos.customStopPrice !== null ? Math.max(trailingStop, pos.customStopPrice) : trailingStop;
    const marketValueInr = pos.shares * lastPrice;
    const costBasisInr = pos.shares * pos.entryPrice;
    const unrealizedPnlInr = marketValueInr - costBasisInr;
    const unrealizedPnlPct = costBasisInr > 0 ? (unrealizedPnlInr / costBasisInr) * 100 : 0;
    const distToStopPct = lastPrice > 0 ? Math.max(0, ((lastPrice - stopPrice) / lastPrice) * 100) : 0;
    const openRiskInr = Math.max(0, pos.shares * (lastPrice - stopPrice));
    const stopBreached = lastPrice <= stopPrice;
    return {
      pos: {
        ...pos,
        sector: pos.sector === "Other" && snap ? snap.sector : pos.sector,
      },
      inUniverse: Boolean(snap),
      xiezhiConfidence: snap ? snap.confidence : null,
      lastPrice,
      effectiveHighest,
      stopPrice,
      distToStopPct,
      marketValueInr,
      costBasisInr,
      unrealizedPnlInr,
      unrealizedPnlPct,
      openRiskInr,
      weightPct: 0,
      stopBreached,
    };
  });

  const equityValueInr = prelim.reduce((acc, p) => acc + p.marketValueInr, 0);
  const totalCostInr = prelim.reduce((acc, p) => acc + p.costBasisInr, 0);
  const liquidCashInr = Math.max(0, state.cashInr);
  const totalNavInr = equityValueInr + liquidCashInr;
  const openHeatInr = prelim.reduce((acc, p) => acc + p.openRiskInr, 0);
  const unrealizedPnlInr = prelim.reduce((acc, p) => acc + p.unrealizedPnlInr, 0);
  const realizedPnlInr = state.closedTrades.reduce((acc, t) => acc + t.realizedPnlInr, 0);

  const sectorValues: Record<string, number> = {};
  for (const item of prelim) {
    item.weightPct = totalNavInr > 0 ? (item.marketValueInr / totalNavInr) * 100 : 0;
    sectorValues[item.pos.sector] = (sectorValues[item.pos.sector] ?? 0) + item.marketValueInr;
  }

  return {
    positions: prelim,
    equityValueInr,
    liquidCashInr,
    totalNavInr,
    equityPct: totalNavInr > 0 ? (equityValueInr / totalNavInr) * 100 : 0,
    liquidPct: totalNavInr > 0 ? (liquidCashInr / totalNavInr) * 100 : 100,
    openHeatInr,
    openHeatPct: totalNavInr > 0 ? (openHeatInr / totalNavInr) * 100 : 0,
    unrealizedPnlInr,
    unrealizedPnlPct: totalCostInr > 0 ? (unrealizedPnlInr / totalCostInr) * 100 : 0,
    realizedPnlInr,
    sectorValues,
  };
}

/**
 * Size a candidate trade (either from Xiezhi or an external signal source)
 * using the active profile's volatility-parity and risk/heat/sector guardrails.
 */
export function computeRiskBudgetSizing(params: {
  symbol: string;
  sector: string;
  confidence: number;
  manualPrice: number | null;
  manualStopPct: number | null;
  manualAnnVolPct: number | null;
  summary: MyBookSummary;
  profile: ProfileBundle;
  regime: RegimeSnapshot;
  costAssumptionBps: number;
  universeSnapshot: Record<string, UniverseSymbolSnapshot>;
}): SignalSizingResult {
  const {
    symbol,
    sector,
    confidence,
    manualPrice,
    manualStopPct,
    manualAnnVolPct,
    summary,
    profile,
    regime,
    costAssumptionBps,
    universeSnapshot,
  } = params;

  const snap = universeSnapshot[normalizeSymbol(symbol)];
  const price = manualPrice ?? snap?.close ?? null;
  const annVolPct = manualAnnVolPct ?? snap?.ann_vol_pct ?? 25.0;
  const stopPct =
    manualStopPct ??
    snap?.stop_pct ??
    Math.min(18.0, Math.max(4.0, (5.0 * annVolPct) / Math.sqrt(252)));
  const effSector = sector === "Other" && snap ? snap.sector : sector;

  if (price === null || !Number.isFinite(price) || price <= 0) {
    return {
      status: "MISSING_PRICE",
      reason: "Enter a reference price for symbols outside the EOD universe feed.",
      price: null,
      stopPct,
      annVolPct,
      stopPrice: null,
      suggestedShares: 0,
      unblockedShares: 0,
      outlayInr: 0,
      weightPct: 0,
      riskInr: 0,
      riskPctOfNav: 0,
    };
  }

  const nav = summary.totalNavInr;
  const stopFrac = Math.min(0.5, Math.max(0.01, stopPct / 100));
  const stopPrice = price * (1 - stopFrac);
  const oneWayCost = costAssumptionBps / 10_000 / 2;

  const maxPositions = Math.max(1, profile.current.max_positions);
  const slotRiskBudget = 2.0 / maxPositions;
  const effConf = Math.min(20, Math.max(0, confidence));
  const vpFrac =
    slotRiskBudget * (effConf / 10) * (0.2 / Math.max(0.05, annVolPct / 100));

  const riskCapFrac =
    profile.risk_per_trade_pct !== null
      ? (profile.risk_per_trade_pct / 100) / stopFrac
      : 1.0;

  const desiredFrac = Math.min(0.1, vpFrac, riskCapFrac);
  const secUsed = summary.sectorValues[effSector] ?? 0;
  const secRoomInr = Math.max(0, 0.3 * nav - secUsed);

  const heatRoomInr =
    profile.max_open_risk_pct !== null
      ? Math.max(0, (profile.max_open_risk_pct / 100) * nav - summary.openHeatInr)
      : Number.POSITIVE_INFINITY;
  const maxOutlayByHeat = heatRoomInr / stopFrac;
  const maxCashOutlay = summary.liquidCashInr / (1 + oneWayCost);

  const rawOutlay = Math.min(desiredFrac * nav, secRoomInr, maxCashOutlay, maxOutlayByHeat);
  const unblockedShares = nav > 0 && rawOutlay > 0 ? Math.floor(rawOutlay / price) : 0;

  let status: SizerStatus = "READY";
  let reason = "Passes regime, heat, sector, and liquidity checks.";

  if (confidence <= 0) {
    status = "NON_POSITIVE_CONFIDENCE";
    reason = "Confidence <= 0 — long entry disabled.";
  } else if (regime.status === "CASH_SHIELD") {
    status = "CASH_SHIELD";
    reason = "Cash Shield active — Xiezhi holds cash/bonds until breadth recovers.";
  } else if (profile.max_open_risk_pct !== null && heatRoomInr <= 0.0005 * nav) {
    status = "HEAT_CAP_FULL";
    reason = `Open heat at ${profile.max_open_risk_pct.toFixed(1)}% cap.`;
  } else if (secRoomInr < price) {
    status = "SECTOR_CAP_FULL";
    reason = `${effSector} is at the 30% sector ceiling.`;
  } else if (unblockedShares < 1) {
    status = "INSUFFICIENT_CASH";
    reason = "Free cash or position budget cannot fund 1 share.";
  }

  const suggestedShares = status === "READY" ? unblockedShares : 0;
  const outlayInr = suggestedShares * price;
  const riskInr = outlayInr * stopFrac;

  return {
    status,
    reason,
    price,
    stopPct,
    annVolPct,
    stopPrice,
    suggestedShares,
    unblockedShares,
    outlayInr,
    weightPct: nav > 0 ? (outlayInr / nav) * 100 : 0,
    riskInr,
    riskPctOfNav: nav > 0 ? (riskInr / nav) * 100 : 0,
  };
}

/** Deduct outlay + entry cost and append a booked trade into browser state. */
export function bookPositionIntoState(
  state: MyBookState,
  input: {
    symbol: string;
    sector: string;
    shares: number;
    entryPrice: number;
    entryDate: string;
    stopPct: number;
    customStopPrice?: number | null;
    manualLastPrice?: number | null;
    source: string;
    notes?: string;
  },
  costAssumptionBps = 23,
  deductFromCash = true,
): MyBookState {
  const oneWay = costAssumptionBps / 10_000 / 2;
  const shares = Math.max(1, Math.floor(input.shares));
  const entryPrice = Math.max(0.01, input.entryPrice);
  const outlayWithFee = shares * entryPrice * (1 + oneWay);
  const nextCash = deductFromCash ? Math.max(0, state.cashInr - outlayWithFee) : state.cashInr;

  const newPos: MyPosition = {
    id: makeRecordId("pos"),
    symbol: normalizeSymbol(input.symbol),
    sector: input.sector.trim() || "Other",
    shares,
    entryPrice,
    entryDate: input.entryDate,
    highestClose: Math.max(entryPrice, input.manualLastPrice ?? entryPrice),
    stopPct: Math.min(50, Math.max(1, input.stopPct)),
    customStopPrice: input.customStopPrice ?? null,
    manualLastPrice: input.manualLastPrice ?? null,
    source: input.source.trim() || "Manual",
    notes: input.notes?.trim() ?? "",
  };

  return {
    ...state,
    cashInr: Math.round(nextCash * 100) / 100,
    positions: [newPos, ...state.positions],
  };
}

/** Close an open holding, credit net sale proceeds back to cash, and log to Closed Journal. */
export function closePositionInState(
  state: MyBookState,
  positionId: string,
  exitPrice: number,
  exitDate: string,
  reason: string,
  costAssumptionBps = 23,
): MyBookState {
  const target = state.positions.find((p) => p.id === positionId);
  if (!target) return state;

  const oneWay = costAssumptionBps / 10_000 / 2;
  const grossEntry = target.shares * target.entryPrice;
  const netProceeds = target.shares * exitPrice * (1 - oneWay);
  const realizedPnlInr = netProceeds - grossEntry * (1 + oneWay);
  const netRetPct = grossEntry > 0 ? (realizedPnlInr / (grossEntry * (1 + oneWay))) * 100 : 0;

  const closed: MyClosedTrade = {
    id: makeRecordId("cls"),
    symbol: target.symbol,
    sector: target.sector,
    shares: target.shares,
    entryPrice: target.entryPrice,
    exitPrice,
    entryDate: target.entryDate,
    exitDate,
    netRetPct: Math.round(netRetPct * 100) / 100,
    realizedPnlInr: Math.round(realizedPnlInr * 100) / 100,
    source: target.source,
    reason,
  };

  return {
    ...state,
    cashInr: Math.round((state.cashInr + netProceeds) * 100) / 100,
    positions: state.positions.filter((p) => p.id !== positionId),
    closedTrades: [closed, ...state.closedTrades],
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Validate an imported MyBook JSON payload. */
export function parseMyBookImportJson(rawText: string): MyBookState {
  const parsed: unknown = JSON.parse(rawText);
  if (!isObject(parsed) || parsed.version !== 1) {
    throw new Error("Invalid portfolio backup JSON (expected version: 1).");
  }
  if (typeof parsed.cashInr !== "number" || !Number.isFinite(parsed.cashInr) || parsed.cashInr < 0) {
    throw new Error("Invalid cashInr in backup JSON.");
  }
  if (
    !Array.isArray(parsed.positions) ||
    !Array.isArray(parsed.closedTrades) ||
    !Array.isArray(parsed.externalSignals)
  ) {
    throw new Error("Backup JSON is missing positions, closedTrades, or externalSignals arrays.");
  }
  const positions: MyPosition[] = parsed.positions.map((item, idx) => {
    if (!isObject(item) || typeof item.symbol !== "string" || typeof item.shares !== "number") {
      throw new Error(`Invalid position at index ${idx}.`);
    }
    return {
      id: typeof item.id === "string" ? item.id : makeRecordId("pos"),
      symbol: normalizeSymbol(item.symbol),
      sector: typeof item.sector === "string" ? item.sector : "Other",
      shares: Math.max(1, Math.floor(item.shares)),
      entryPrice: Number(item.entryPrice) || 1,
      entryDate: typeof item.entryDate === "string" ? item.entryDate : "",
      highestClose: Number(item.highestClose) || Number(item.entryPrice) || 1,
      stopPct: Number(item.stopPct) || 8,
      customStopPrice: typeof item.customStopPrice === "number" ? item.customStopPrice : null,
      manualLastPrice: typeof item.manualLastPrice === "number" ? item.manualLastPrice : null,
      source: typeof item.source === "string" ? item.source : "Manual",
      notes: typeof item.notes === "string" ? item.notes : "",
    };
  });

  const closedTrades: MyClosedTrade[] = parsed.closedTrades.map((item, idx) => {
    if (!isObject(item) || typeof item.symbol !== "string") {
      throw new Error(`Invalid closed trade at index ${idx}.`);
    }
    return {
      id: typeof item.id === "string" ? item.id : makeRecordId("cls"),
      symbol: normalizeSymbol(item.symbol),
      sector: typeof item.sector === "string" ? item.sector : "Other",
      shares: Math.max(1, Math.floor(Number(item.shares) || 1)),
      entryPrice: Number(item.entryPrice) || 0,
      exitPrice: Number(item.exitPrice) || 0,
      entryDate: typeof item.entryDate === "string" ? item.entryDate : "",
      exitDate: typeof item.exitDate === "string" ? item.exitDate : "",
      netRetPct: Number(item.netRetPct) || 0,
      realizedPnlInr: Number(item.realizedPnlInr) || 0,
      source: typeof item.source === "string" ? item.source : "Manual",
      reason: typeof item.reason === "string" ? item.reason : "Manual Exit",
    };
  });

  const externalSignals: ExternalSignal[] = parsed.externalSignals.map((item, idx) => {
    if (!isObject(item) || typeof item.symbol !== "string") {
      throw new Error(`Invalid external signal at index ${idx}.`);
    }
    return {
      id: typeof item.id === "string" ? item.id : makeRecordId("sig"),
      symbol: normalizeSymbol(item.symbol),
      sector: typeof item.sector === "string" ? item.sector : "Other",
      source: typeof item.source === "string" ? item.source : "External",
      confidence: Number(item.confidence) || 10,
      manualPrice: typeof item.manualPrice === "number" ? item.manualPrice : null,
      manualStopPct: typeof item.manualStopPct === "number" ? item.manualStopPct : null,
      manualAnnVolPct: typeof item.manualAnnVolPct === "number" ? item.manualAnnVolPct : null,
      addedDate: typeof item.addedDate === "string" ? item.addedDate : "",
      notes: typeof item.notes === "string" ? item.notes : "",
    };
  });

  return {
    version: 1,
    cashInr: parsed.cashInr,
    lastSyncedEodDate:
      typeof parsed.lastSyncedEodDate === "string" ? parsed.lastSyncedEodDate : null,
    positions,
    closedTrades,
    externalSignals,
  };
}

export function loadMyBookFromStorage(): MyBookState {
  try {
    const raw = localStorage.getItem(MY_BOOK_STORAGE_KEY);
    if (!raw) return createEmptyMyBook();
    return parseMyBookImportJson(raw);
  } catch {
    return createEmptyMyBook();
  }
}

export function saveMyBookToStorage(state: MyBookState): void {
  try {
    localStorage.setItem(MY_BOOK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function formatInr(val: number): string {
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export function defaultSnapshotBundleCheck(bundle: XiezhiBundle | null): boolean {
  return bundle !== null && Object.keys(bundle.universe_snapshot).length > 0;
}
