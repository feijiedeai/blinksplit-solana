export const SUPPORTED_FIATS = ["usd", "eur", "sgd", "gbp"] as const;
export type SupportedFiat = (typeof SUPPORTED_FIATS)[number];

export const SUPPORTED_TOKEN_IDS = [
  "solana",
  "usd-coin",
  "jupiter-exchange-solana",
  "bonk",
] as const;
export type SupportedTokenId = (typeof SUPPORTED_TOKEN_IDS)[number];

export type VolatilityLevel = "LOW" | "MODERATE" | "HIGH";

export interface VolatilityShield {
  level: VolatilityLevel;
  label: string;
  amplitudePct: number;
  lockWindowMinutes: number;
  recommendation: string;
}

export interface TokenQuote {
  id: SupportedTokenId;
  symbol: string;
  name: string;
  image: string;
  currentPrice: number;
  high24h: number;
  low24h: number;
  priceChange1h: number | null;
  priceChange24h: number;
  priceChange7d: number | null;
  amplitude24hPct: number;
  sparkline7d: number[];
  volatilityShield: VolatilityShield;
  lastUpdated: string;
}

export interface CoinGeckoQuoteResponse {
  fiat: SupportedFiat;
  fiatSymbol: string;
  tier: "pro" | "demo" | "public";
  cacheStatus: "MISS" | "HIT" | "STALE" | "DEDUPED";
  ttlSeconds: number;
  fetchedAt: string;
  fetchedAtMs: number;
  attribution: string;
  tokens: TokenQuote[];
}

export interface FiatMetadata {
  code: SupportedFiat;
  label: string;
  symbol: string;
  name: string;
}

export const FIAT_METADATA: Record<SupportedFiat, FiatMetadata> = {
  usd: { code: "usd", label: "USD", symbol: "$", name: "US Dollar" },
  eur: { code: "eur", label: "EUR", symbol: "€", name: "Euro" },
  sgd: { code: "sgd", label: "SGD", symbol: "S$", name: "Singapore Dollar" },
  gbp: { code: "gbp", label: "GBP", symbol: "£", name: "British Pound" },
};

export interface TokenDisplayMeta {
  id: SupportedTokenId;
  symbol: string;
  name: string;
  accent: string;
  decimals: number;
}

export const TOKEN_DISPLAY_META: Record<SupportedTokenId, TokenDisplayMeta> = {
  solana: {
    id: "solana",
    symbol: "SOL",
    name: "Solana",
    accent: "#14F195",
    decimals: 4,
  },
  "usd-coin": {
    id: "usd-coin",
    symbol: "USDC",
    name: "USD Coin",
    accent: "#38BDF8",
    decimals: 2,
  },
  "jupiter-exchange-solana": {
    id: "jupiter-exchange-solana",
    symbol: "JUP",
    name: "Jupiter",
    accent: "#A78BFA",
    decimals: 2,
  },
  bonk: {
    id: "bonk",
    symbol: "BONK",
    name: "Bonk",
    accent: "#FB923C",
    decimals: 0,
  },
};

export interface SplitPreset {
  id: string;
  emoji: string;
  chipLabel: string;
  title: string;
  fiat: SupportedFiat;
  total: number;
  ways: number;
  token: SupportedTokenId;
}

export const SPLIT_PRESETS: readonly SplitPreset[] = [
  {
    id: "team-dinner",
    emoji: "🍕",
    chipLabel: "Team Dinner $90 / 3 ways",
    title: "Team Dinner",
    fiat: "usd",
    total: 90,
    ways: 3,
    token: "solana",
  },
  {
    id: "hackathon-airbnb",
    emoji: "✈️",
    chipLabel: "Hackathon Airbnb €240 / 4 ways",
    title: "Hackathon Airbnb",
    fiat: "eur",
    total: 240,
    ways: 4,
    token: "solana",
  },
  {
    id: "freelance-design",
    emoji: "☕",
    chipLabel: "Freelance Design $150 / 1 way",
    title: "Freelance Design",
    fiat: "usd",
    total: 150,
    ways: 1,
    token: "usd-coin",
  },
];

// Deterministic valid 32-byte Ed25519 Solana Devnet demo vault public key (public address only; no private key stored).
export const DEFAULT_BLINKSPLIT_TREASURY =
  "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

export const DEVNET_MICRO_CAP_MIN_SOL = 0.001;
export const DEVNET_MICRO_CAP_MAX_SOL = 0.01;

export function normalizeFiat(value?: string | null): SupportedFiat {
  const lower = (value ?? "usd").trim().toLowerCase();
  if ((SUPPORTED_FIATS as readonly string[]).includes(lower)) {
    return lower as SupportedFiat;
  }
  return "usd";
}

export function normalizeTokenId(value?: string | null): SupportedTokenId {
  const lower = (value ?? "solana").trim().toLowerCase();
  if ((SUPPORTED_TOKEN_IDS as readonly string[]).includes(lower)) {
    return lower as SupportedTokenId;
  }
  if (lower === "sol") return "solana";
  if (lower === "usdc") return "usd-coin";
  if (lower === "jup" || lower === "jupiter") return "jupiter-exchange-solana";
  if (lower === "bonk") return "bonk";
  return "solana";
}

export function computeDevnetSettlementSol(shareSolEquivalent: number): number {
  if (!Number.isFinite(shareSolEquivalent) || shareSolEquivalent <= 0) {
    return DEVNET_MICRO_CAP_MIN_SOL;
  }
  const clamped = Math.min(
    DEVNET_MICRO_CAP_MAX_SOL,
    Math.max(DEVNET_MICRO_CAP_MIN_SOL, shareSolEquivalent)
  );
  return Number(clamped.toFixed(6));
}

export function formatFiatAmount(amount: number, fiat: SupportedFiat): string {
  const meta = FIAT_METADATA[fiat];
  if (!Number.isFinite(amount)) return `${meta.symbol}0.00`;
  if (amount > 0 && amount < 0.01) {
    return `${meta.symbol}${amount.toFixed(6)}`;
  }
  if (amount > 0 && amount < 1) {
    return `${meta.symbol}${amount.toFixed(4)}`;
  }
  return `${meta.symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatUnitPrice(price: number, fiat: SupportedFiat): string {
  const meta = FIAT_METADATA[fiat];
  if (!Number.isFinite(price)) return `${meta.symbol}—`;
  if (price < 0.0001) {
    return `${meta.symbol}${price.toFixed(8)}`;
  }
  if (price < 0.01) {
    return `${meta.symbol}${price.toFixed(6)}`;
  }
  if (price < 1) {
    return `${meta.symbol}${price.toFixed(4)}`;
  }
  if (price < 10) {
    return `${meta.symbol}${price.toFixed(3)}`;
  }
  return `${meta.symbol}${price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatTokenShare(amount: number, tokenId: SupportedTokenId): string {
  if (!Number.isFinite(amount) || amount <= 0) return "0";
  if (tokenId === "bonk") {
    return Math.round(amount).toLocaleString("en-US");
  }
  if (tokenId === "usd-coin") {
    return amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (tokenId === "jupiter-exchange-solana") {
    return amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    });
  }
  return amount.toFixed(4);
}

export interface ParsedBlinkSplitMemo {
  isBlinkSplit: boolean;
  id?: string;
  title?: string;
  fiat?: string;
  cgRate?: string;
  share?: string;
  shield?: string;
  raw: string;
}

export function parseBlinkSplitMemo(rawMemo?: string | null): ParsedBlinkSplitMemo | null {
  if (!rawMemo) return null;
  // Solana RPC getSignaturesForAddress prefixes memos with "[len] "
  const cleaned = rawMemo.replace(/^\[\d+\]\s*/, "").trim();
  if (!cleaned) return null;

  if (!cleaned.startsWith("blinksplit:v1|")) {
    return {
      isBlinkSplit: false,
      raw: cleaned,
    };
  }

  const fields: Record<string, string> = {};
  for (const part of cleaned.split("|").slice(1)) {
    const eqIdx = part.indexOf("=");
    if (eqIdx > 0) {
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      fields[key] = val;
    }
  }

  return {
    isBlinkSplit: true,
    id: fields.id,
    title: fields.title,
    fiat: fields.fiat,
    cgRate: fields.cg_rate,
    share: fields.share,
    shield: fields.shield,
    raw: cleaned,
  };
}
