import { Buffer } from "buffer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ComputeBudgetProgram,
  Keypair,
  LAMPORTS_PER_SOL,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { NextRequest } from "next/server";
import { GET as getActionsJson, OPTIONS as optionsActionsJson } from "@/app/actions.json/route";
import {
  GET as getSplitAction,
  OPTIONS as optionsSplitAction,
  POST as postSplitAction,
} from "@/app/api/actions/split/route";
import {
  clearCoinGeckoCache,
  computeVolatilityShield,
  getCoinGeckoQuotes,
  resolveCoinGeckoConfig,
  sampleSparkline,
} from "@/lib/coingecko";
import {
  DEFAULT_BLINKSPLIT_TREASURY,
  DEVNET_MICRO_CAP_MAX_SOL,
  DEVNET_MICRO_CAP_MIN_SOL,
  parseBlinkSplitMemo,
} from "@/lib/blinksplit-types";
import { MEMO_PROGRAM_ID } from "@/lib/solana-tx";

const SAMPLE_MOCK_MARKETS = [
  {
    id: "solana",
    symbol: "sol",
    name: "Solana",
    image: "https://assets.coingecko.com/coins/images/4128/large/solana.png",
    current_price: 150.25,
    high_24h: 154.0,
    low_24h: 147.2,
    price_change_percentage_1h_in_currency: 0.42,
    price_change_percentage_24h_in_currency: 2.15,
    price_change_percentage_7d_in_currency: 5.8,
    sparkline_in_7d: {
      price: Array.from({ length: 168 }, (_, i) => 145 + Math.sin(i / 10) * 5 + i * 0.03),
    },
  },
  {
    id: "usd-coin",
    symbol: "usdc",
    name: "USDC",
    image: "https://assets.coingecko.com/coins/images/6319/large/usdc.png",
    current_price: 1.0,
    high_24h: 1.001,
    low_24h: 0.999,
    price_change_percentage_1h_in_currency: 0.0,
    price_change_percentage_24h_in_currency: 0.01,
    price_change_percentage_7d_in_currency: 0.0,
    sparkline_in_7d: {
      price: Array.from({ length: 168 }, () => 1.0),
    },
  },
  {
    id: "jupiter-exchange-solana",
    symbol: "jup",
    name: "Jupiter",
    image: "https://assets.coingecko.com/coins/images/34188/large/jup.png",
    current_price: 0.85,
    high_24h: 0.91,
    low_24h: 0.81,
    price_change_percentage_1h_in_currency: -0.35,
    price_change_percentage_24h_in_currency: 3.1,
    price_change_percentage_7d_in_currency: 1.4,
    sparkline_in_7d: {
      price: Array.from({ length: 168 }, (_, i) => 0.82 + Math.cos(i / 8) * 0.04),
    },
  },
  {
    id: "bonk",
    symbol: "bonk",
    name: "Bonk",
    image: "https://assets.coingecko.com/coins/images/28600/large/bonk.jpg",
    current_price: 0.000022,
    high_24h: 0.000025,
    low_24h: 0.00002,
    price_change_percentage_1h_in_currency: 1.2,
    price_change_percentage_24h_in_currency: 9.4,
    price_change_percentage_7d_in_currency: -4.1,
    sparkline_in_7d: {
      price: Array.from({ length: 168 }, (_, i) => 0.000021 + Math.sin(i / 5) * 0.000002),
    },
  },
];

describe("BlinkSplit CoinGecko Pricing, Volatility Shield & SWR Cache Engine", () => {
  afterEach(() => {
    clearCoinGeckoCache();
  });

  it("selects multi-tier CoinGecko endpoints strictly from server env vars", () => {
    const proCfg = resolveCoinGeckoConfig({
      NODE_ENV: "test",
      COINGECKO_PRO_API_KEY: "pro-secret-test",
      COINGECKO_DEMO_API_KEY: "demo-secret-test",
    });
    expect(proCfg.tier).toBe("pro");
    expect(proCfg.baseUrl).toBe("https://pro-api.coingecko.com/api/v3");
    expect(proCfg.headers["x-cg-pro-api-key"]).toBe("pro-secret-test");

    const demoCfg = resolveCoinGeckoConfig({
      NODE_ENV: "test",
      COINGECKO_DEMO_API_KEY: "demo-secret-test",
    });
    expect(demoCfg.tier).toBe("demo");
    expect(demoCfg.baseUrl).toBe("https://api.coingecko.com/api/v3");
    expect(demoCfg.headers["x-cg-demo-api-key"]).toBe("demo-secret-test");

    const pubCfg = resolveCoinGeckoConfig({ NODE_ENV: "test" });
    expect(pubCfg.tier).toBe("public");
    expect(pubCfg.baseUrl).toBe("https://api.coingecko.com/api/v3");
    expect(pubCfg.headers["x-cg-pro-api-key"]).toBeUndefined();
    expect(pubCfg.headers["x-cg-demo-api-key"]).toBeUndefined();
    expect(pubCfg.headers.Accept).toBe("application/json");
    expect(pubCfg.headers["User-Agent"]).toContain("BlinkSplit");
  });

  it("computes Volatility Shield thresholds (<3% LOW, 3-8% MODERATE, >8% HIGH) and 28-pt sparklines", () => {
    const low = computeVolatilityShield(1.0, 1.005, 0.995);
    expect(low.level).toBe("LOW");
    expect(low.label).toBe("LOW RISK · 15m Lock Safe");
    expect(low.amplitudePct).toBeLessThan(3);

    const moderate = computeVolatilityShield(150, 154, 147);
    expect(moderate.level).toBe("MODERATE");
    expect(moderate.label).toBe("MODERATE · 5m Quote Window");
    expect(moderate.amplitudePct).toBeGreaterThanOrEqual(3);
    expect(moderate.amplitudePct).toBeLessThanOrEqual(8);

    const high = computeVolatilityShield(0.000022, 0.000025, 0.00002);
    expect(high.level).toBe("HIGH");
    expect(high.label).toBe("HIGH VOLATILITY · USDC Recommended");
    expect(high.amplitudePct).toBeGreaterThan(8);

    const sampled = sampleSparkline(
      Array.from({ length: 168 }, (_, idx) => 100 + idx),
      28
    );
    expect(sampled).toHaveLength(28);
    expect(sampled[0]).toBe(100);
    expect(sampled[27]).toBe(267);
  });

  it("deduplicates concurrent CoinGecko calls and serves 60s SWR cache hits", async () => {
    const mockFetch = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 25));
      return new Response(JSON.stringify(SAMPLE_MOCK_MARKETS), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    // Fire 5 concurrent requests simultaneously — should trigger only 1 upstream fetch
    const [r1, r2, r3, r4, r5] = await Promise.all([
      getCoinGeckoQuotes("usd", { fetchImpl: mockFetch as unknown as typeof fetch }),
      getCoinGeckoQuotes("usd", { fetchImpl: mockFetch as unknown as typeof fetch }),
      getCoinGeckoQuotes("usd", { fetchImpl: mockFetch as unknown as typeof fetch }),
      getCoinGeckoQuotes("usd", { fetchImpl: mockFetch as unknown as typeof fetch }),
      getCoinGeckoQuotes("usd", { fetchImpl: mockFetch as unknown as typeof fetch }),
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(r1.tokens).toHaveLength(4);
    expect(r1.tokens[0].sparkline7d).toHaveLength(28);
    expect([r2.cacheStatus, r3.cacheStatus, r4.cacheStatus, r5.cacheStatus]).toContain("DEDUPED");

    // Subsequent call within 60s TTL must return HIT with zero additional upstream requests
    const cachedHit = await getCoinGeckoQuotes("usd", {
      fetchImpl: mockFetch as unknown as typeof fetch,
      nowMs: r1.fetchedAtMs + 15_000,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(cachedHit.cacheStatus).toBe("HIT");
    expect(cachedHit.tokens.find((t) => t.id === "bonk")?.volatilityShield.level).toBe("HIGH");
    expect(cachedHit.tokens.find((t) => t.id === "usd-coin")?.volatilityShield.level).toBe("LOW");
  });
});

describe("BlinkSplit Live Solana Actions & Devnet Transaction Integration", () => {
  it("serves compliant actions.json mapping with CORS & Solana Actions headers", async () => {
    const res = await getActionsJson();
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("x-action-version")).toBe("2.2");

    const json = (await res.json()) as { rules: Array<{ pathPattern: string; apiPath: string }> };
    expect(json.rules.some((r) => r.pathPattern === "/split/*" && r.apiPath === "/api/actions/split/*")).toBe(true);

    const optRes = await optionsActionsJson();
    expect(optRes.status).toBe(204);

    const splitOpt = await optionsSplitAction();
    expect(splitOpt.status).toBe(204);
  });

  it("fetches live CoinGecko pricing via GET /api/actions/split and builds a verifiable Devnet tx via POST", async () => {
    clearCoinGeckoCache();

    // 1. Live GET /api/actions/split
    const getReq = new NextRequest(
      "http://localhost:3000/api/actions/split?title=Team+Dinner&fiat=usd&total=120&ways=3&token=solana"
    );
    const getRes = await getSplitAction(getReq);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("access-control-allow-origin")).toBe("*");
    expect(getRes.headers.get("x-action-version")).toBe("2.2");

    const getBody = (await getRes.json()) as {
      type: string;
      title: string;
      description: string;
      label: string;
      links: { actions: Array<{ label: string; href: string; parameters?: unknown[] }> };
      blinksplit: {
        shareFiat: number;
        cgUnitPrice: number;
        shareSolEquivalent: number;
        devnetSettlementSol: number;
      };
    };

    expect(getBody.type).toBe("action");
    expect(getBody.title).toContain("Team Dinner");
    expect(getBody.title).toContain("$40.00");
    expect(getBody.description).toContain("CoinGecko");
    expect(getBody.links.actions.length).toBeGreaterThanOrEqual(2);
    expect(getBody.links.actions[1].parameters).toBeDefined();
    expect(getBody.blinksplit.shareFiat).toBe(40);
    expect(getBody.blinksplit.cgUnitPrice).toBeGreaterThan(1);
    expect(getBody.blinksplit.shareSolEquivalent).toBeGreaterThan(0);

    // 2. Live POST /api/actions/split -> real Solana Devnet Blockhash + serialized Base64 Transaction
    const signer = Keypair.generate();
    const postReq = new NextRequest(
      `http://localhost:3000/api/actions/split?title=Team+Dinner&fiat=usd&total=120&ways=3&token=solana&recipient=${DEFAULT_BLINKSPLIT_TREASURY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: signer.publicKey.toBase58() }),
      }
    );

    const postRes = await postSplitAction(postReq);
    expect(postRes.status).toBe(200);
    expect(postRes.headers.get("access-control-allow-origin")).toBe("*");

    const postBody = (await postRes.json()) as {
      type: string;
      transaction: string;
      message: string;
      blinksplit: {
        blockhash: string;
        memo: string;
        devnetSettlementSol: number;
        devnetSettlementLamports: number;
        instructionCount: number;
      };
    };

    expect(postBody.type).toBe("transaction");
    expect(typeof postBody.transaction).toBe("string");
    expect(postBody.blinksplit.devnetSettlementSol).toBeGreaterThanOrEqual(DEVNET_MICRO_CAP_MIN_SOL);
    expect(postBody.blinksplit.devnetSettlementSol).toBeLessThanOrEqual(DEVNET_MICRO_CAP_MAX_SOL);

    // 3. Deserialize Base64 transaction and verify wire-level instructions, feePayer, blockhash & signature
    const rawBytes = Buffer.from(postBody.transaction, "base64");
    expect(rawBytes.byteLength).toBeGreaterThan(180);
    expect(rawBytes.byteLength).toBeLessThanOrEqual(1232);

    const decoded = Transaction.from(rawBytes);
    expect(decoded.feePayer?.toBase58()).toBe(signer.publicKey.toBase58());
    expect(decoded.recentBlockhash).toBe(postBody.blinksplit.blockhash);
    expect(decoded.recentBlockhash?.length).toBeGreaterThanOrEqual(32);

    const programIds = decoded.instructions.map((ix) => ix.programId.toBase58());
    expect(programIds).toContain(ComputeBudgetProgram.programId.toBase58());
    expect(programIds).toContain(SystemProgram.programId.toBase58());
    expect(programIds).toContain(MEMO_PROGRAM_ID.toBase58());
    expect(decoded.instructions.length).toBe(4);

    // Verify transfer instruction targets recipient and transfers capped Devnet lamports
    const transferIx = decoded.instructions.find((ix) => ix.programId.equals(SystemProgram.programId));
    expect(transferIx).toBeDefined();
    expect(transferIx!.keys[0].pubkey.toBase58()).toBe(signer.publicKey.toBase58());
    expect(transferIx!.keys[1].pubkey.toBase58()).toBe(DEFAULT_BLINKSPLIT_TREASURY);
    const lamportsTransferred = Number(transferIx!.data.readBigUInt64LE(4));
    expect(lamportsTransferred).toBe(Math.round(postBody.blinksplit.devnetSettlementSol * LAMPORTS_PER_SOL));

    // Verify SPL Memo payload schema
    const memoIx = decoded.instructions.find((ix) => ix.programId.equals(MEMO_PROGRAM_ID));
    expect(memoIx).toBeDefined();
    const memoStr = new TextDecoder().decode(memoIx!.data);
    expect(memoStr).toContain("blinksplit:v1|id=");
    expect(memoStr).toContain("|fiat=40.00USD|");
    expect(memoStr).toContain("|cg_rate=");
    expect(memoStr).toContain("|share=");

    const parsed = parseBlinkSplitMemo(memoStr);
    expect(parsed?.isBlinkSplit).toBe(true);
    expect(parsed?.title).toBe("Team Dinner");
    expect(parsed?.fiat).toBe("40.00USD");

    // Sign with ephemeral keypair and verify Ed25519 signature integrity
    decoded.sign(signer);
    expect(decoded.verifySignatures()).toBe(true);
  }, 25_000);
});
