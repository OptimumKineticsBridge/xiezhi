import type {
  AssetClass,
  ProfileBundle,
  RegimeSnapshot,
  UniverseSymbolSnapshot,
  XiezhiBundle,
} from "./types";

export const MY_BOOK_STORAGE_KEY = "xiezhi:mybook:v1";
export const DEFAULT_CASH_INR = 2_500_000;

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  equity_swing: "Equity Swing",
  equity_core: "Equity Core / Index",
  precious_metals: "Metals (Gold/Silver)",
  liquid_reserve: "Liquid Reserve",
};

export interface MyPosition {
  id: string;
  symbol: string;
  sector: string;
  assetClass: AssetClass;
  mfSchemeCode: string | null;
  mfNavDate: string | null;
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
  metalsValueInr: number;
  liquidCashInr: number;
  liquidInstrumentsInr: number;
  totalLiquidReserveInr: number;
  totalNavInr: number;
  equityPct: number;
  metalsPct: number;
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

export function normalizeAssetClass(raw: unknown): AssetClass {
  if (
    raw === "equity_swing" ||
    raw === "equity_core" ||
    raw === "precious_metals" ||
    raw === "liquid_reserve"
  ) {
    return raw;
  }
  return "equity_swing";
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

/** Update stored `highestClose` for exchange-traded holdings once per new EOD date. */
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
    if (pos.mfSchemeCode !== null) return pos;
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

/** Merge freshly fetched AMFI / mfapi.in NAVs into Mutual Fund holdings. */
export function applyMfQuotesToState(
  state: MyBookState,
  quotesByCode: Record<string, { nav: number; navDate: string }>,
): MyBookState {
  let changed = false;
  const nextPositions = state.positions.map((pos) => {
    if (!pos.mfSchemeCode) return pos;
    const q = quotesByCode[pos.mfSchemeCode];
    if (!q || !Number.isFinite(q.nav) || q.nav <= 0) return pos;
    const nextHigh = Math.max(pos.highestClose, pos.entryPrice, q.nav);
    if (
      pos.manualLastPrice !== q.nav ||
      pos.mfNavDate !== q.navDate ||
      nextHigh !== pos.highestClose
    ) {
      changed = true;
      return {
        ...pos,
        manualLastPrice: q.nav,
        mfNavDate: q.navDate,
        highestClose: nextHigh,
      };
    }
    return pos;
  });
  return changed ? { ...state, positions: nextPositions } : state;
}

/** Compute 3-slice allocation (Equity / Metals / Liquid Reserve), open heat, and stops. */
export function evaluateMyBook(
  state: MyBookState,
  universeSnapshot: Record<string, UniverseSymbolSnapshot>,
): MyBookSummary {
  const prelim = state.positions.map((pos) => {
    const snap = pos.mfSchemeCode ? undefined : universeSnapshot[pos.symbol];
    const lastPrice = pos.manualLastPrice ?? snap?.close ?? pos.entryPrice;
    const effectiveHighest = Math.max(pos.highestClose, pos.entryPrice, lastPrice);
    const hasStop = pos.stopPct > 0 || pos.customStopPrice !== null;
    const trailingStop =
      pos.stopPct > 0
        ? effectiveHighest * (1 - Math.min(50, Math.max(0.5, pos.stopPct)) / 100)
        : 0;
    const stopPrice =
      pos.customStopPrice !== null ? Math.max(trailingStop, pos.customStopPrice) : trailingStop;
    const marketValueInr = pos.shares * lastPrice;
    const costBasisInr = pos.shares * pos.entryPrice;
    const unrealizedPnlInr = marketValueInr - costBasisInr;
    const unrealizedPnlPct = costBasisInr > 0 ? (unrealizedPnlInr / costBasisInr) * 100 : 0;
    const distToStopPct =
      hasStop && stopPrice > 0 && lastPrice > 0
        ? Math.max(0, ((lastPrice - stopPrice) / lastPrice) * 100)
        : 0;
    const isEquityRisk =
      pos.assetClass === "equity_swing" || pos.assetClass === "equity_core";
    const openRiskInr =
      isEquityRisk && hasStop && stopPrice > 0
        ? Math.max(0, pos.shares * (lastPrice - stopPrice))
        : 0;
    const stopBreached = hasStop && stopPrice > 0 && lastPrice <= stopPrice;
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

  let equityValueInr = 0;
  let metalsValueInr = 0;
  let liquidInstrumentsInr = 0;
  let totalCostInr = 0;
  let openHeatInr = 0;
  let unrealizedPnlInr = 0;

  for (const item of prelim) {
    totalCostInr += item.costBasisInr;
    openHeatInr += item.openRiskInr;
    unrealizedPnlInr += item.unrealizedPnlInr;
    if (item.pos.assetClass === "precious_metals") {
      metalsValueInr += item.marketValueInr;
    } else if (item.pos.assetClass === "liquid_reserve") {
      liquidInstrumentsInr += item.marketValueInr;
    } else {
      equityValueInr += item.marketValueInr;
    }
  }

  const liquidCashInr = Math.max(0, state.cashInr);
  const totalLiquidReserveInr = liquidCashInr + liquidInstrumentsInr;
  const totalNavInr = equityValueInr + metalsValueInr + totalLiquidReserveInr;
  const realizedPnlInr = state.closedTrades.reduce((acc, t) => acc + t.realizedPnlInr, 0);

  const sectorValues: Record<string, number> = {};
  for (const item of prelim) {
    item.weightPct = totalNavInr > 0 ? (item.marketValueInr / totalNavInr) * 100 : 0;
    if (item.pos.assetClass === "equity_swing" || item.pos.assetClass === "equity_core") {
      sectorValues[item.pos.sector] = (sectorValues[item.pos.sector] ?? 0) + item.marketValueInr;
    }
  }

  return {
    positions: prelim,
    equityValueInr,
    metalsValueInr,
    liquidCashInr,
    liquidInstrumentsInr,
    totalLiquidReserveInr,
    totalNavInr,
    equityPct: totalNavInr > 0 ? (equityValueInr / totalNavInr) * 100 : 0,
    metalsPct: totalNavInr > 0 ? (metalsValueInr / totalNavInr) * 100 : 0,
    liquidPct: totalNavInr > 0 ? (totalLiquidReserveInr / totalNavInr) * 100 : 100,
    openHeatInr,
    openHeatPct: totalNavInr > 0 ? (openHeatInr / totalNavInr) * 100 : 0,
    unrealizedPnlInr,
    unrealizedPnlPct: totalCostInr > 0 ? (unrealizedPnlInr / totalCostInr) * 100 : 0,
    realizedPnlInr,
    sectorValues,
  };
}

/**
 * Size a candidate trade (from Xiezhi or external signal source)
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
  const rawStop =
    manualStopPct ??
    (snap && snap.stop_pct > 0 ? snap.stop_pct : null) ??
    Math.min(18.0, Math.max(4.0, (5.0 * annVolPct) / Math.sqrt(252)));
  const stopPct = rawStop;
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
    assetClass?: AssetClass;
    mfSchemeCode?: string | null;
    mfNavDate?: string | null;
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
  const isMf = Boolean(input.mfSchemeCode);
  const oneWay = isMf ? 0 : costAssumptionBps / 10_000 / 2;
  const shares = isMf
    ? Math.max(0.001, Number(input.shares.toFixed(4)))
    : Math.max(1, Math.floor(input.shares));
  const entryPrice = Math.max(0.001, input.entryPrice);
  const outlayWithFee = shares * entryPrice * (1 + oneWay);
  const nextCash = deductFromCash ? Math.max(0, state.cashInr - outlayWithFee) : state.cashInr;
  const assetClass = normalizeAssetClass(input.assetClass);
  const clampedStop =
    input.stopPct <= 0 ? 0 : Math.min(50, Math.max(1, input.stopPct));

  const newPos: MyPosition = {
    id: makeRecordId("pos"),
    symbol: isMf ? input.symbol.trim() : normalizeSymbol(input.symbol),
    sector: input.sector.trim() || "Other",
    assetClass,
    mfSchemeCode: input.mfSchemeCode ?? null,
    mfNavDate: input.mfNavDate ?? null,
    shares,
    entryPrice,
    entryDate: input.entryDate,
    highestClose: Math.max(entryPrice, input.manualLastPrice ?? entryPrice),
    stopPct: clampedStop,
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

  const isMf = Boolean(target.mfSchemeCode);
  const oneWay = isMf ? 0 : costAssumptionBps / 10_000 / 2;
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
    const mfSchemeCode =
      typeof item.mfSchemeCode === "string" && item.mfSchemeCode.trim()
        ? item.mfSchemeCode.trim()
        : null;
    return {
      id: typeof item.id === "string" ? item.id : makeRecordId("pos"),
      symbol: mfSchemeCode ? item.symbol.trim() : normalizeSymbol(item.symbol),
      sector: typeof item.sector === "string" ? item.sector : "Other",
      assetClass: normalizeAssetClass(item.assetClass),
      mfSchemeCode,
      mfNavDate: typeof item.mfNavDate === "string" ? item.mfNavDate : null,
      shares: mfSchemeCode ? Math.max(0.001, item.shares) : Math.max(1, Math.floor(item.shares)),
      entryPrice: Number(item.entryPrice) || 1,
      entryDate: typeof item.entryDate === "string" ? item.entryDate : "",
      highestClose: Number(item.highestClose) || Number(item.entryPrice) || 1,
      stopPct: typeof item.stopPct === "number" ? Math.max(0, item.stopPct) : 8,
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
      symbol: item.symbol.trim(),
      sector: typeof item.sector === "string" ? item.sector : "Other",
      shares: Math.max(0.001, Number(item.shares) || 1),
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
