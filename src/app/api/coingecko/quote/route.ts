import { NextRequest, NextResponse } from "next/server";
import { normalizeFiat } from "@/lib/blinksplit-types";
import { getCoinGeckoQuotes } from "@/lib/coingecko";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const fiatParam = request.nextUrl.searchParams.get("fiat") ?? "usd";
  const forceParam = request.nextUrl.searchParams.get("refresh") === "1";
  const fiat = normalizeFiat(fiatParam);

  try {
    const payload = await getCoinGeckoQuotes(fiat, {
      forceRefresh: forceParam,
    });

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        "X-BlinkSplit-Cache": payload.cacheStatus,
        "X-CoinGecko-Tier": payload.tier,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch CoinGecko market data.";
    const isRateLimited = message.includes("429");
    return NextResponse.json(
      {
        error: message,
        rateLimited: isRateLimited,
        fiat,
        attribution: "Data by CoinGecko API",
      },
      { status: isRateLimited ? 429 : 503 }
    );
  }
}
