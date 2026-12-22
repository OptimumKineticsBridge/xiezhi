import type { AssetClass } from "./types";

export interface MfSearchHit {
  schemeCode: string;
  schemeName: string;
}

export interface MfNavQuote {
  schemeCode: string;
  schemeName: string;
  schemeCategory: string;
  nav: number;
  navDate: string;
  inferredAssetClass: AssetClass;
}

/** Classify Indian Mutual Funds from AMFI category & scheme name into our 4 risk buckets. */
export function inferAssetClassFromMf(
  schemeCategory: string,
  schemeName: string,
): AssetClass {
  const text = `${schemeCategory} ${schemeName}`.toUpperCase();
  if (text.includes("GOLD") || text.includes("SILVER")) {
    return "precious_metals";
  }
  const liquidKeywords = [
    "LIQUID",
    "OVERNIGHT",
    "MONEY MARKET",
    "ARBITRAGE",
    "GILT",
    "DEBT SCHEME",
    "CORPORATE BOND",
    "ULTRA SHORT",
    "LOW DURATION",
    "FLOATER",
    "SDL",
    "BANKING AND PSU",
    "DYNAMIC BOND",
    "SHORT DURATION",
  ];
  if (liquidKeywords.some((kw) => text.includes(kw))) {
    return "liquid_reserve";
  }
  return "equity_core";
}

export async function searchMutualFunds(query: string): Promise<MfSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const res = await fetch(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(q)}`, {
    cache: "no-cache",
  });
  if (!res.ok) {
    throw new Error(`MF search failed (${res.status})`);
  }
  const raw: unknown = await res.json();
  if (!Array.isArray(raw)) return [];
  const out: MfSearchHit[] = [];
  for (const item of raw) {
    if (
      typeof item === "object" &&
      item !== null &&
      "schemeCode" in item &&
      "schemeName" in item
    ) {
      out.push({
        schemeCode: String((item as { schemeCode: unknown }).schemeCode),
        schemeName: String((item as { schemeName: unknown }).schemeName),
      });
    }
    if (out.length >= 15) break;
  }
  return out;
}

export async function fetchMutualFundNav(schemeCode: string): Promise<MfNavQuote | null> {
  const code = schemeCode.trim();
  if (!code) return null;
  const res = await fetch(`https://api.mfapi.in/mf/${encodeURIComponent(code)}`, {
    cache: "no-cache",
  });
  if (!res.ok) return null;
  const raw = (await res.json()) as {
    meta?: { scheme_name?: string; scheme_category?: string; scheme_code?: number | string };
    data?: Array<{ date?: string; nav?: string }>;
  };
  const latest = Array.isArray(raw.data) ? raw.data[0] : undefined;
  const nav = latest?.nav ? Number(latest.nav) : Number.NaN;
  if (!Number.isFinite(nav) || nav <= 0) return null;

  const schemeName = raw.meta?.scheme_name ?? `Scheme ${code}`;
  const schemeCategory = raw.meta?.scheme_category ?? "";
  return {
    schemeCode: String(raw.meta?.scheme_code ?? code),
    schemeName,
    schemeCategory,
    nav,
    navDate: latest?.date ?? "",
    inferredAssetClass: inferAssetClassFromMf(schemeCategory, schemeName),
  };
}
