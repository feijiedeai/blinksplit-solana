import {
  CoinGeckoQuoteResponse,
  FIAT_METADATA,
  normalizeFiat,
  SUPPORTED_TOKEN_IDS,
  SupportedFiat,
  SupportedTokenId,
  TOKEN_DISPLAY_META,
  TokenQuote,
  VolatilityShield,
} from "@/lib/blinksplit-types";

export const COINGECKO_CACHE_TTL_MS = 60_000;
const COINGECKO_STALE_MAX_AGE_MS = 10 * 60_000;
const SPARKLINE_TARGET_POINTS = 28;
const COINGECKO_USER_AGENT = "BlinkSplit-Solana/1.0 (+https://github.com/blinksplit-solana)";

export interface CoinGeckoEndpointConfig {
  tier: "pro" | "demo" | "public";
  baseUrl: string;
  headers: Record<string, string>;
}

interface RawCoinGeckoMarketItem {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  current_price: number;
  high_24h?: number | null;
  low_24h?: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  last_updated?: string;
  sparkline_in_7d?: {
    price?: number[];
  };
}

interface CacheEntry {
  data: CoinGeckoQuoteResponse;
  fetchedAtMs: number;
}

const quoteCache = new Map<SupportedFiat, CacheEntry>();
const inFlightRequests = new Map<SupportedFiat, Promise<CoinGeckoQuoteResponse>>();

/**
 * Resolves CoinGecko API tier strictly from server-side environment variables.
 * Never reads or exposes NEXT_PUBLIC_* keys.
 */
export function resolveCoinGeckoConfig(
  env: NodeJS.ProcessEnv = process.env
): CoinGeckoEndpointConfig {
  const proKey = env.COINGECKO_PRO_API_KEY?.trim();
  if (proKey) {
    return {
      tier: "pro",
      baseUrl: "https://pro-api.coingecko.com/api/v3",
      headers: {
        Accept: "application/json",
        "User-Agent": COINGECKO_USER_AGENT,
        "x-cg-pro-api-key": proKey,
      },
    };
  }

  const demoKey = env.COINGECKO_DEMO_API_KEY?.trim();
  if (demoKey) {
    return {
      tier: "demo",
      baseUrl: "https://api.coingecko.com/api/v3",
      headers: {
        Accept: "application/json",
        "User-Agent": COINGECKO_USER_AGENT,
        "x-cg-demo-api-key": demoKey,
      },
    };
  }

  return {
    tier: "public",
    baseUrl: "https://api.coingecko.com/api/v3",
    headers: {
      Accept: "application/json",
      "User-Agent": COINGECKO_USER_AGENT,
    },
  };
}

/**
 * Evenly samples CoinGecko's 7d hourly sparkline (~168 pts) down to 28 crisp SVG points,
 * preserving start and end prices for accurate trend direction.
 */
export function sampleSparkline(
  points: number[] | undefined,
  targetCount = SPARKLINE_TARGET_POINTS
): number[] {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }

  const valid = points.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (valid.length === 0) return [];
  if (valid.length <= targetCount) return valid;

  const sampled: number[] = [];
  const lastIndex = valid.length - 1;
  const step = lastIndex / (targetCount - 1);

  for (let i = 0; i < targetCount; i++) {
    const idx = i === targetCount - 1 ? lastIndex : Math.round(i * step);
    sampled.push(valid[idx]);
  }
  return sampled;
}

/**
 * Computes CoinGecko Volatility Shield rating from 24h High/Low amplitude relative to spot price.
 * - < 3%: LOW RISK · 15m Lock Safe
 * - 3% ~ 8%: MODERATE · 5m Quote Window
 * - > 8%: HIGH VOLATILITY · USDC Recommended
 */
export function computeVolatilityShield(
  currentPrice: number,
  high24h?: number | null,
  low24h?: number | null,
  fallbackChange24h?: number | null
): VolatilityShield {
  let amplitudePct = 0;

  if (
    typeof currentPrice === "number" &&
    currentPrice > 0 &&
    typeof high24h === "number" &&
    typeof low24h === "number" &&
    high24h >= low24h &&
    low24h > 0
  ) {
    amplitudePct = ((high24h - low24h) / currentPrice) * 100;
  } else if (typeof fallbackChange24h === "number" && Number.isFinite(fallbackChange24h)) {
    amplitudePct = Math.abs(fallbackChange24h);
  }

  const roundedAmplitude = Number(amplitudePct.toFixed(2));

  if (roundedAmplitude < 3) {
    return {
      level: "LOW",
      label: "LOW RISK · 15m Lock Safe",
      amplitudePct: roundedAmplitude,
      lockWindowMinutes: 15,
      recommendation: "Tight 24h range — safe for a 15-minute locked fiat checkout.",
    };
  }

  if (roundedAmplitude <= 8) {
    return {
      level: "MODERATE",
      label: "MODERATE · 5m Quote Window",
      amplitudePct: roundedAmplitude,
      lockWindowMinutes: 5,
      recommendation: "Normal crypto swing — lock rate for a 5-minute payment window.",
    };
  }

  return {
    level: "HIGH",
    label: "HIGH VOLATILITY · USDC Recommended",
    amplitudePct: roundedAmplitude,
    lockWindowMinutes: 1,
    recommendation: "Wide 24h swing detected — switch settlement to USDC to prevent slippage.",
  };
}

function normalizeMarketResponse(
  rawItems: RawCoinGeckoMarketItem[],
  fiat: SupportedFiat,
  tier: CoinGeckoEndpointConfig["tier"],
  fetchedAtMs: number
): CoinGeckoQuoteResponse {
  const byId = new Map<string, RawCoinGeckoMarketItem>();
  for (const item of rawItems) {
    if (item && typeof item.id === "string") {
      byId.set(item.id, item);
    }
  }

  const tokens: TokenQuote[] = [];
  for (const id of SUPPORTED_TOKEN_IDS) {
    const raw = byId.get(id);
    if (!raw || typeof raw.current_price !== "number" || !Number.isFinite(raw.current_price)) {
      continue;
    }

    const display = TOKEN_DISPLAY_META[id];
    const priceChange24h =
      typeof raw.price_change_percentage_24h_in_currency === "number"
        ? raw.price_change_percentage_24h_in_currency
        : typeof raw.price_change_percentage_24h === "number"
          ? raw.price_change_percentage_24h
          : 0;

    const high24h =
      typeof raw.high_24h === "number" && Number.isFinite(raw.high_24h)
        ? raw.high_24h
        : raw.current_price;
    const low24h =
      typeof raw.low_24h === "number" && Number.isFinite(raw.low_24h)
        ? raw.low_24h
        : raw.current_price;

    const volatilityShield = computeVolatilityShield(
      raw.current_price,
      high24h,
      low24h,
      priceChange24h
    );

    const sparkline7d = sampleSparkline(raw.sparkline_in_7d?.price, SPARKLINE_TARGET_POINTS);

    tokens.push({
      id,
      symbol: display.symbol,
      name: raw.name || display.name,
      image: raw.image || "",
      currentPrice: raw.current_price,
      high24h,
      low24h,
      priceChange1h:
        typeof raw.price_change_percentage_1h_in_currency === "number"
          ? Number(raw.price_change_percentage_1h_in_currency.toFixed(2))
          : null,
      priceChange24h: Number(priceChange24h.toFixed(2)),
      priceChange7d:
        typeof raw.price_change_percentage_7d_in_currency === "number"
          ? Number(raw.price_change_percentage_7d_in_currency.toFixed(2))
          : null,
      amplitude24hPct: volatilityShield.amplitudePct,
      sparkline7d,
      volatilityShield,
      lastUpdated: raw.last_updated || new Date(fetchedAtMs).toISOString(),
    });
  }

  if (tokens.length === 0) {
    throw new Error(`CoinGecko returned empty market dataset for ${fiat.toUpperCase()}.`);
  }

  return {
    fiat,
    fiatSymbol: FIAT_METADATA[fiat].symbol,
    tier,
    cacheStatus: "MISS",
    ttlSeconds: Math.round(COINGECKO_CACHE_TTL_MS / 1000),
    fetchedAt: new Date(fetchedAtMs).toISOString(),
    fetchedAtMs,
    attribution: "Data by CoinGecko API",
    tokens,
  };
}

async function fetchFromCoinGecko(
  fiat: SupportedFiat,
  fetchImpl: typeof fetch
): Promise<CoinGeckoQuoteResponse> {
  const config = resolveCoinGeckoConfig();
  const params = new URLSearchParams({
    vs_currency: fiat,
    ids: SUPPORTED_TOKEN_IDS.join(","),
    sparkline: "true",
    price_change_percentage: "1h,24h,7d",
  });
  const url = `${config.baseUrl}/coins/markets?${params.toString()}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: config.headers,
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      const snippet = await response.text().catch(() => "");
      throw new Error(
        `CoinGecko API HTTP ${response.status} (${config.tier}): ${snippet.slice(0, 140) || response.statusText}`
      );
    }

    const json = (await response.json()) as RawCoinGeckoMarketItem[];
    if (!Array.isArray(json)) {
      throw new Error("Unexpected CoinGecko /coins/markets payload format.");
    }

    const nowMs = Date.now();
    const normalized = normalizeMarketResponse(json, fiat, config.tier, nowMs);
    quoteCache.set(fiat, { data: normalized, fetchedAtMs: nowMs });
    return normalized;
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface GetQuotesOptions {
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

/**
 * Fetches live CoinGecko multi-token quotes with:
 * 1. 60-second server-side in-memory SWR cache
 * 2. Concurrent in-flight Promise deduplication (prevents 429 storms on rapid clicks)
 * 3. Stale-while-revalidate serving on TTL expiry
 */
export async function getCoinGeckoQuotes(
  rawFiat: string = "usd",
  options: GetQuotesOptions = {}
): Promise<CoinGeckoQuoteResponse> {
  const fiat = normalizeFiat(rawFiat);
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? Date.now();
  const cached = quoteCache.get(fiat);

  if (!options.forceRefresh && cached) {
    const ageMs = nowMs - cached.fetchedAtMs;
    if (ageMs < COINGECKO_CACHE_TTL_MS) {
      return {
        ...cached.data,
        cacheStatus: "HIT",
      };
    }

    // Stale-while-revalidate: serve stale within 10m window and refresh quietly in background
    if (ageMs < COINGECKO_STALE_MAX_AGE_MS) {
      if (!inFlightRequests.has(fiat)) {
        const bgPromise = fetchFromCoinGecko(fiat, fetchImpl)
          .catch(() => cached.data)
          .finally(() => {
            inFlightRequests.delete(fiat);
          });
        inFlightRequests.set(fiat, bgPromise);
      }

      return {
        ...cached.data,
        cacheStatus: "STALE",
      };
    }
  }

  // Deduplicate concurrent cold or forced requests for the same fiat currency
  const existingInFlight = inFlightRequests.get(fiat);
  if (existingInFlight) {
    const sharedResult = await existingInFlight;
    return {
      ...sharedResult,
      cacheStatus: "DEDUPED",
    };
  }

  const requestPromise = fetchFromCoinGecko(fiat, fetchImpl).finally(() => {
    inFlightRequests.delete(fiat);
  });
  inFlightRequests.set(fiat, requestPromise);

  try {
    return await requestPromise;
  } catch (error) {
    // If CoinGecko momentarily throttles (429) while we still hold a previous live snapshot, return it honestly as STALE
    if (cached) {
      return {
        ...cached.data,
        cacheStatus: "STALE",
      };
    }
    throw error;
  }
}

export function findTokenQuote(
  quotes: CoinGeckoQuoteResponse,
  tokenId: SupportedTokenId
): TokenQuote {
  const found = quotes.tokens.find((t) => t.id === tokenId);
  if (!found) {
    throw new Error(`Quote for token "${tokenId}" is unavailable in CoinGecko snapshot.`);
  }
  return found;
}

export function clearCoinGeckoCache(): void {
  quoteCache.clear();
  inFlightRequests.clear();
}
