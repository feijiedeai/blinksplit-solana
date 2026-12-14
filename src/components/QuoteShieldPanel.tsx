"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Binary,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  CoinGeckoQuoteResponse,
  computeDevnetSettlementSol,
  FIAT_METADATA,
  formatFiatAmount,
  formatTokenShare,
  formatUnitPrice,
  SUPPORTED_TOKEN_IDS,
  SupportedFiat,
  SupportedTokenId,
  TOKEN_DISPLAY_META,
  TokenQuote,
} from "@/lib/blinksplit-types";
import { SparklineSvg } from "@/components/SparklineSvg";
import { getSolscanTxUrl, shortenBase58 } from "@/lib/solana-tx";

export interface SettlementFeedback {
  status: "idle" | "working" | "onchain" | "offline-proof" | "error";
  headline: string;
  detail: string;
  signature?: string;
  blockhash?: string;
  byteLength?: number;
}

interface QuoteShieldPanelProps {
  title: string;
  fiat: SupportedFiat;
  total: number;
  ways: number;
  selectedToken: SupportedTokenId;
  onSelectToken: (token: SupportedTokenId) => void;
  quotes: CoinGeckoQuoteResponse | null;
  isLoadingQuotes: boolean;
  quoteError: string | null;
  onRefreshQuotes: () => void;
  onPayMyShare: () => void;
  onInspectBlinkTx: () => void;
  isPaying: boolean;
  isInspectingTx: boolean;
  settlementFeedback: SettlementFeedback;
}

export function QuoteShieldPanel({
  title,
  fiat,
  total,
  ways,
  selectedToken,
  onSelectToken,
  quotes,
  isLoadingQuotes,
  quoteError,
  onRefreshQuotes,
  onPayMyShare,
  onInspectBlinkTx,
  isPaying,
  isInspectingTx,
  settlementFeedback,
}: QuoteShieldPanelProps) {
  const fiatMeta = FIAT_METADATA[fiat];
  const shareFiat = ways > 0 ? total / ways : total;

  const tokenMap = new Map<SupportedTokenId, TokenQuote>();
  if (quotes) {
    for (const item of quotes.tokens) {
      tokenMap.set(item.id, item);
    }
  }

  const activeQuote = tokenMap.get(selectedToken) ?? quotes?.tokens[0] ?? null;
  const solQuote = tokenMap.get("solana") ?? null;

  const shareTokenAmount =
    activeQuote && activeQuote.currentPrice > 0
      ? shareFiat / activeQuote.currentPrice
      : 0;
  const shareSolEquivalent =
    solQuote && solQuote.currentPrice > 0 ? shareFiat / solQuote.currentPrice : 0;
  const devnetSettlementSol = computeDevnetSettlementSol(shareSolEquivalent);

  const shield = activeQuote?.volatilityShield;
  const shieldStyle =
    shield?.level === "LOW"
      ? {
          container: "border-[#14F195]/35 bg-[#14F195]/10",
          badge: "bg-[#14F195]/20 text-[#14F195]",
          text: "text-emerald-200",
          icon: <ShieldCheck className="h-4 w-4 shrink-0 text-[#14F195]" />,
        }
      : shield?.level === "HIGH"
        ? {
            container: "border-rose-500/40 bg-rose-500/10",
            badge: "bg-rose-500/20 text-rose-300",
            text: "text-rose-200",
            icon: <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />,
          }
        : {
            container: "border-amber-400/35 bg-amber-400/10",
            badge: "bg-amber-400/20 text-amber-300",
            text: "text-amber-100",
            icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />,
          };

  const fetchedTimeLabel = quotes
    ? new Date(quotes.fetchedAtMs).toLocaleTimeString("en-US", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "Syncing…";

  return (
    <section
      aria-label="CoinGecko Live Rate and Volatility Shield"
      className="glass-panel flex min-h-0 flex-1 flex-col rounded-2xl p-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#00D1FF]/15 font-mono text-[12px] font-bold text-[#00D1FF]">
            2
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-[13.5px] font-semibold tracking-tight text-white">
              CoinGecko Rate &amp; Volatility Shield
            </h2>
            <p className="truncate text-[11px] text-slate-400">
              Live 7d sparklines &amp; 24h FX slippage guard
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            data-testid="quote-cache-pill"
            className="whitespace-nowrap rounded-full border border-[#8DC63F]/35 bg-[#8DC63F]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#C5F36B]"
          >
            {quotes ? `${quotes.cacheStatus} · ${fetchedTimeLabel}` : "Live Sync"}
          </span>
          <button
            type="button"
            onClick={onRefreshQuotes}
            title="Refresh live CoinGecko prices"
            aria-label="Refresh live CoinGecko prices"
            className="rounded-lg border border-slate-700/80 bg-slate-900 p-1.5 text-slate-400 transition-colors hover:border-[#14F195]/50 hover:text-[#14F195]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingQuotes ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Error State (Honest, Zero Fake Prices) */}
      {quoteError && !quotes && (
        <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-[11.5px] text-rose-200">
          CoinGecko quote feed temporarily unavailable: {quoteError}
        </div>
      )}

      {/* 4 Real-Time Settlement Token Cards */}
      <div
        data-testid="token-cards-grid"
        className="mt-3 grid grid-cols-2 gap-2"
      >
        {SUPPORTED_TOKEN_IDS.map((tokenId) => {
          const meta = TOKEN_DISPLAY_META[tokenId];
          const quote = tokenMap.get(tokenId);
          const isSelected = selectedToken === tokenId;
          const change24h = quote?.priceChange24h ?? 0;
          const isPositive = change24h >= 0;
          const sparkColor =
            tokenId === "usd-coin"
              ? "#38BDF8"
              : isPositive
                ? "#14F195"
                : "#FB7185";

          return (
            <button
              key={tokenId}
              type="button"
              data-testid={`token-card-${tokenId}`}
              onClick={() => onSelectToken(tokenId)}
              className={`group flex flex-col rounded-xl border p-2.5 text-left transition-all ${
                isSelected
                  ? "border-[#14F195]/70 bg-gradient-to-br from-[#14F195]/14 via-[#00D1FF]/8 to-[#0B1323] shadow-[0_0_22px_-8px_rgba(20,241,149,0.45)]"
                  : "border-slate-800/90 bg-[#0A111F]/90 hover:border-slate-700 hover:bg-[#0E1729]"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: meta.accent }}
                  />
                  <span className="text-[12.5px] font-bold text-white">
                    {meta.symbol}
                  </span>
                  <span className="text-[10.5px] text-slate-400">
                    {meta.name}
                  </span>
                </div>

                {quote ? (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      isPositive
                        ? "bg-[#14F195]/15 text-[#14F195]"
                        : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {isPositive ? (
                      <TrendingUp className="h-2.5 w-2.5" />
                    ) : (
                      <TrendingDown className="h-2.5 w-2.5" />
                    )}
                    {isPositive ? "+" : ""}
                    {change24h.toFixed(2)}%
                  </span>
                ) : (
                  <span className="h-4 w-12 animate-pulse rounded bg-slate-800" />
                )}
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono text-[14px] font-bold tabular-nums text-slate-50">
                  {quote ? formatUnitPrice(quote.currentPrice, fiat) : "Loading…"}
                </span>
                <span className="font-mono text-[9.5px] text-slate-500">
                  7d trend
                </span>
              </div>

              <div className="mt-1.5 w-full">
                {quote ? (
                  <SparklineSvg
                    points={quote.sparkline7d}
                    strokeColor={sparkColor}
                  />
                ) : (
                  <div className="h-[30px] w-full animate-pulse rounded bg-slate-800/60" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Hero "Your Share" Quote Card */}
      <div className="consumer-hero-card mt-3 rounded-2xl p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#14F195]">
            Your Share · Locked FX Quote
          </span>
          <span className="truncate font-mono text-[10.5px] text-slate-300">
            {title || "Smart Split"} · 1 of {ways}
          </span>
        </div>

        <div
          data-testid="your-share-hero"
          className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
        >
          <span className="text-[22px] font-extrabold tracking-tight tabular-nums text-white">
            {formatFiatAmount(shareFiat, fiat)} {fiatMeta.label}
          </span>
          <span className="text-[16px] font-semibold text-slate-400">=</span>
          <span className="font-mono text-[21px] font-extrabold tracking-tight tabular-nums text-[#14F195]">
            {activeQuote
              ? `${formatTokenShare(shareTokenAmount, activeQuote.id)} ${activeQuote.symbol}`
              : "…"}
          </span>
        </div>

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-300">
          <span className="font-mono">
            {activeQuote
              ? `1 ${activeQuote.symbol} = ${formatUnitPrice(activeQuote.currentPrice, fiat)} ${fiatMeta.label}`
              : "Fetching live CoinGecko spot…"}
          </span>
          <span className="rounded-md bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] text-[#7dd3fc]">
            Devnet cap: {devnetSettlementSol.toFixed(4)} SOL
          </span>
        </div>
      </div>

      {/* CoinGecko Volatility Shield Bar */}
      <div
        data-testid="volatility-shield-bar"
        className={`mt-2.5 rounded-xl border p-2.5 transition-colors ${shieldStyle.container}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {shieldStyle.icon}
            <span
              className={`truncate rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-bold tracking-tight ${shieldStyle.badge}`}
            >
              {shield ? shield.label : "Analyzing 24h Volatility…"}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[10.5px] font-semibold tabular-nums text-slate-200">
            {shield ? `24h Swing ${shield.amplitudePct.toFixed(2)}%` : "—"}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between gap-2">
          <p className={`text-[11px] leading-snug ${shieldStyle.text}`}>
            {shield
              ? shield.recommendation
              : "Evaluating CoinGecko 24h high/low range for safe checkout lock."}
          </p>
          {shield?.level === "HIGH" && selectedToken !== "usd-coin" && (
            <button
              type="button"
              onClick={() => onSelectToken("usd-coin")}
              className="shrink-0 rounded-lg border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/30"
            >
              Use USDC
            </button>
          )}
        </div>
      </div>

      {/* Dual Core Action Buttons */}
      <div className="mt-auto pt-3">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-testid="pay-share-btn"
            onClick={onPayMyShare}
            disabled={isPaying || !activeQuote}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#14F195] via-[#00E5B8] to-[#00D1FF] px-4 text-[13px] font-bold text-[#05120D] shadow-[0_10px_28px_-10px_rgba(20,241,149,0.7)] transition-all hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPaying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Building &amp; Settling Blink Transaction…</span>
              </>
            ) : (
              <>
                <Zap className="h-4 w-4 fill-current" />
                <span>Pay My Share on Solana (Devnet)</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="inspect-tx-btn"
            onClick={onInspectBlinkTx}
            disabled={isInspectingTx || !activeQuote}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-slate-700/90 bg-[#0A111F] px-3 text-[12px] font-semibold text-slate-200 transition-all hover:border-[#00D1FF]/60 hover:bg-[#0E192E] hover:text-white disabled:opacity-50"
          >
            {isInspectingTx ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00D1FF]" />
                <span>Inspecting Live Devnet Blockhash &amp; Wire Bytes…</span>
              </>
            ) : (
              <>
                <Binary className="h-3.5 w-3.5 text-[#00D1FF]" />
                <span>Inspect Blink Tx Bytes</span>
              </>
            )}
          </button>
        </div>

        {/* Compact Live Settlement Proof Feedback Strip */}
        {settlementFeedback.status !== "idle" && (
          <div
            data-testid="settlement-feedback-banner"
            className={`mt-2.5 rounded-xl border p-2.5 text-[11px] ${
              settlementFeedback.status === "onchain"
                ? "border-[#14F195]/45 bg-[#14F195]/10 text-emerald-100"
                : settlementFeedback.status === "offline-proof"
                  ? "border-[#00D1FF]/45 bg-[#00D1FF]/10 text-sky-100"
                  : settlementFeedback.status === "error"
                    ? "border-rose-500/45 bg-rose-500/10 text-rose-200"
                    : "border-slate-700 bg-slate-900/80 text-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#14F195]" />
                <span className="truncate">{settlementFeedback.headline}</span>
              </div>
              {settlementFeedback.status === "onchain" && settlementFeedback.signature && (
                <a
                  href={getSolscanTxUrl(settlementFeedback.signature)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10.5px] font-semibold text-[#14F195] hover:underline"
                >
                  Solscan
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              )}
            </div>
            <p className="mt-0.5 text-[10.5px] leading-snug opacity-90">
              {settlementFeedback.detail}
            </p>
            {settlementFeedback.signature && (
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] opacity-80">
                <span>Sig: {shortenBase58(settlementFeedback.signature, 8, 8)}</span>
                {settlementFeedback.byteLength ? (
                  <span>{settlementFeedback.byteLength} / 1232 B</span>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
