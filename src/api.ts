import { parseXiezhiBundle } from "./schema";
import type { XiezhiBundle } from "./types";

export const XIEZHI_DATA_URL =
  "https://raw.githubusercontent.com/OptimumKineticsBridge/xiezhi-data/main/data/latest.json";

export async function fetchLatestXiezhiBundle(): Promise<XiezhiBundle> {
  const res = await fetch(XIEZHI_DATA_URL, { cache: "no-cache" });
  if (!res.ok) {
    throw new Error(`Failed to fetch xiezhi data (${res.status} ${res.statusText})`);
  }
  const raw: unknown = await res.json();
  return parseXiezhiBundle(raw);
}
