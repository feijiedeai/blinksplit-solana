import { PublicKey } from "@solana/web3.js";
import { NextRequest, NextResponse } from "next/server";
import {
  computeDevnetSettlementSol,
  FIAT_METADATA,
  formatFiatAmount,
  formatTokenShare,
  formatUnitPrice,
} from "@/lib/blinksplit-types";
import { findTokenQuote, getCoinGeckoQuotes } from "@/lib/coingecko";
import {
  ACTIONS_CORS_HEADERS,
  buildBlinkSplitTransaction,
  buildSplitQueryString,
  formatActionSummaryMessage,
  generateSplitId,
  parseSplitSearchParams,
} from "@/lib/solana-actions";
import { FallbackConnection } from "@/lib/solana-rpc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: ACTIONS_CORS_HEADERS,
  });
}

export async function GET(request: NextRequest) {
  try {
    const params = parseSplitSearchParams(request.nextUrl.searchParams);
    const quotes = await getCoinGeckoQuotes(params.fiat);
    const selectedQuote = findTokenQuote(quotes, params.token);
    const solQuote = findTokenQuote(quotes, "solana");

    const shareFiat = Number((params.total / params.ways).toFixed(2));
    const shareTokenAmount =
      selectedQuote.currentPrice > 0 ? shareFiat / selectedQuote.currentPrice : 0;
    const shareSolEquivalent =
      solQuote.currentPrice > 0 ? shareFiat / solQuote.currentPrice : 0;
    const devnetSettlementSol = computeDevnetSettlementSol(shareSolEquivalent);

    const fiatMeta = FIAT_METADATA[params.fiat];
    const origin = request.nextUrl.origin;
    const canonicalQs = buildSplitQueryString(params);
    const customAmountQs = new URLSearchParams({
      title: params.title,
      fiat: params.fiat,
      ways: "1",
      token: params.token,
      recipient: params.recipient,
    }).toString();

    const formattedShareFiat = formatFiatAmount(shareFiat, params.fiat);
    const formattedTotalFiat = formatFiatAmount(params.total, params.fiat);
    const formattedShareToken = `${formatTokenShare(shareTokenAmount, params.token)} ${selectedQuote.symbol}`;
    const formattedSolEq = `${shareSolEquivalent.toFixed(4)} SOL`;
    const formattedRate = `1 ${selectedQuote.symbol} = ${formatUnitPrice(selectedQuote.currentPrice, params.fiat)} ${fiatMeta.label}`;

    const payload = {
      type: "action",
      icon: `${origin}/icon.svg`,
      title: `BlinkSplit · ${params.title} (${formattedShareFiat} / person)`,
      description: [
        `Split ${formattedTotalFiat} ${fiatMeta.label} across ${params.ways} ${params.ways === 1 ? "person" : "people"} (${formattedShareFiat} each).`,
        `Live CoinGecko rate: ${formattedRate} → Your share: ${formattedShareToken} (≈ ${formattedSolEq}).`,
        `Volatility Shield: ${selectedQuote.volatilityShield.label} (24h swing ${selectedQuote.amplitude24hPct.toFixed(2)}%).`,
        `Devnet mode caps on-chain transfer at ${devnetSettlementSol.toFixed(4)} SOL while storing the complete locked fiat rate in SPL Memo.`,
      ].join(" "),
      label: `Pay ${formattedShareFiat} (${formattedSolEq})`,
      links: {
        actions: [
          {
            type: "transaction",
            label: `Pay ${formattedShareFiat} (${devnetSettlementSol.toFixed(4)} Devnet SOL)`,
            href: `/api/actions/split?${canonicalQs}`,
          },
          {
            type: "transaction",
            label: `Custom ${fiatMeta.label} Share`,
            href: `/api/actions/split?${customAmountQs}&total={amount}`,
            parameters: [
              {
                name: "amount",
                label: `Enter custom share in ${fiatMeta.label} (e.g. 25)`,
                required: true,
              },
            ],
          },
        ],
      },
      blinksplit: {
        protocol: "solana-actions-v2.2",
        title: params.title,
        fiat: params.fiat,
        totalFiat: params.total,
        ways: params.ways,
        shareFiat,
        token: params.token,
        tokenSymbol: selectedQuote.symbol,
        cgUnitPrice: selectedQuote.currentPrice,
        shareTokenAmount: Number(shareTokenAmount.toFixed(6)),
        shareSolEquivalent: Number(shareSolEquivalent.toFixed(6)),
        devnetSettlementSol,
        recipient: params.recipient,
        volatilityShield: selectedQuote.volatilityShield,
        fetchedAt: quotes.fetchedAt,
        cacheStatus: quotes.cacheStatus,
        attribution: "Data by CoinGecko API",
      },
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: ACTIONS_CORS_HEADERS,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to construct BlinkSplit Action metadata.";
    return NextResponse.json(
      { error: { message } },
      { status: 500, headers: ACTIONS_CORS_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as { account?: string } | null;
    const accountStr = body?.account?.trim();
    if (!accountStr) {
      return NextResponse.json(
        { error: { message: 'Missing required "account" Solana public key in POST body.' } },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    let feePayer: PublicKey;
    try {
      feePayer = new PublicKey(accountStr);
    } catch {
      return NextResponse.json(
        { error: { message: 'Invalid Base58 Solana public key in "account".' } },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    const params = parseSplitSearchParams(request.nextUrl.searchParams);
    const recipient = new PublicKey(params.recipient);

    const [quotes, latestBlockhash] = await Promise.all([
      getCoinGeckoQuotes(params.fiat),
      new FallbackConnection({ commitment: "confirmed", maxRetries: 3, timeoutMs: 12_000 })
        .getLatestBlockhash("confirmed"),
    ]);

    const selectedQuote = findTokenQuote(quotes, params.token);
    const solQuote = findTokenQuote(quotes, "solana");
    const splitId = generateSplitId(params.title);

    const built = buildBlinkSplitTransaction({
      splitId,
      params,
      feePayer,
      recipient,
      recentBlockhash: latestBlockhash.blockhash,
      selectedQuote,
      solQuote,
    });

    const message = formatActionSummaryMessage(
      params,
      selectedQuote,
      built.shareFiat,
      built.shareTokenAmount,
      built.devnetSettlementSol
    );

    return NextResponse.json(
      {
        type: "transaction",
        transaction: built.serializedBase64,
        message,
        blinksplit: {
          splitId,
          blockhash: latestBlockhash.blockhash,
          lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
          instructionCount: built.instructionCount,
          byteLength: built.byteLength,
          memo: built.memo,
          feePayer: feePayer.toBase58(),
          recipient: recipient.toBase58(),
          fiat: params.fiat,
          shareFiat: built.shareFiat,
          token: params.token,
          tokenSymbol: selectedQuote.symbol,
          cgRate: selectedQuote.currentPrice,
          shareTokenAmount: Number(built.shareTokenAmount.toFixed(6)),
          shareSolEquivalent: Number(built.shareSolEquivalent.toFixed(6)),
          devnetSettlementSol: built.devnetSettlementSol,
          devnetSettlementLamports: built.devnetSettlementLamports,
          volatilityShield: selectedQuote.volatilityShield,
          fetchedAt: quotes.fetchedAt,
        },
      },
      {
        status: 200,
        headers: ACTIONS_CORS_HEADERS,
      }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build Solana Blink transaction.";
    return NextResponse.json(
      { error: { message } },
      { status: 500, headers: ACTIONS_CORS_HEADERS }
    );
  }
}
