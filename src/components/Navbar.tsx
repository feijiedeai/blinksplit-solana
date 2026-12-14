"use client";

import React, { useEffect, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import {
  Activity,
  ExternalLink,
  Flame,
  Radio,
  RefreshCw,
  Zap,
} from "lucide-react";
import { useTerminal } from "@/components/SolanaProviders";
import { shortenBase58 } from "@/lib/solana-tx";

export function Navbar() {
  const {
    telemetry,
    isProbingTelemetry,
    refreshTelemetry,
    burnerMode,
    burnerKeypair,
    activateBurnerWallet,
    exitBurnerMode,
  } = useTerminal();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const latencyColor =
    !telemetry
      ? "text-slate-400"
      : telemetry.latencyMs < 350
        ? "text-[#14F195]"
        : telemetry.latencyMs < 750
          ? "text-amber-400"
          : "text-rose-400";

  return (
    <header className="relative z-20 shrink-0 border-b border-slate-800/75 bg-[#090D16]/90 backdrop-blur-md">
      <div className="solana-accent-bar h-[2px] w-full opacity-95" />

      <div className="mx-auto flex h-[56px] max-w-[1440px] items-center justify-between gap-3 px-4">
        {/* Brand Identity */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#14F195]/35 bg-gradient-to-br from-[#14F195]/25 via-[#00D1FF]/15 to-slate-900 shadow-solana-glow">
            <Zap className="h-4.5 w-4.5 text-[#14F195]" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-white">
                BlinkSplit
              </span>
              <span className="rounded-full border border-[#00D1FF]/35 bg-[#00D1FF]/12 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#7dd3fc]">
                SOLANA BLINKS
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Locked-FX Social Bill Splitting &amp; Instant Receipts
            </p>
          </div>
        </div>

        {/* Center Telemetry + Official CoinGecko Attribution Badge */}
        <div className="hidden items-center gap-2 lg:flex">
          <div className="flex items-center gap-2 rounded-xl border border-slate-800/90 bg-[#0F1624]/90 px-2.5 py-1.5">
            <div
              data-testid="network-badge"
              className="flex items-center gap-1.5 rounded-md border border-[#14F195]/30 bg-[#14F195]/10 px-2 py-0.5"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#14F195] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#14F195]" />
              </span>
              <span className="font-mono text-[10.5px] font-semibold text-[#14F195]">
                Devnet
              </span>
            </div>

            <div className="h-3.5 w-px bg-slate-800" />

            <div className="flex items-center gap-1 px-1">
              <Radio className="h-3 w-3 text-slate-400" />
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Slot
              </span>
              <span
                data-testid="live-slot-value"
                className="font-mono text-[11.5px] font-semibold tabular-nums text-slate-100"
              >
                {telemetry ? telemetry.slot.toLocaleString("en-US") : "Syncing…"}
              </span>
            </div>

            <div className="h-3.5 w-px bg-slate-800" />

            <div className="flex items-center gap-1 px-1">
              <Activity className={`h-3 w-3 ${latencyColor}`} />
              <span
                data-testid="rpc-latency-value"
                className={`font-mono text-[11.5px] font-semibold tabular-nums ${latencyColor}`}
              >
                {telemetry ? `${telemetry.latencyMs} ms` : "—"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void refreshTelemetry()}
              title="Refresh Devnet slot and latency"
              aria-label="Refresh RPC telemetry"
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-[#14F195]"
            >
              <RefreshCw className={`h-3 w-3 ${isProbingTelemetry ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Compliant CoinGecko API Attribution Badge */}
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            data-testid="coingecko-attribution-badge"
            className="flex items-center gap-1.5 rounded-xl border border-[#8DC63F]/40 bg-[#8DC63F]/12 px-3 py-1.5 text-[11.5px] font-semibold text-[#C5F36B] transition-all hover:border-[#8DC63F]/75 hover:bg-[#8DC63F]/20"
          >
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#8DC63F] text-[10px] font-black text-[#090D16]">
              G
            </span>
            <span>Data by CoinGecko API</span>
            <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
        </div>

        {/* Right Controls: Instant Judge Burner + Select Wallet */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid="judge-burner-btn"
            onClick={() => {
              if (burnerMode) {
                exitBurnerMode();
              } else {
                void activateBurnerWallet();
              }
            }}
            className={`flex h-[34px] items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-semibold transition-all ${
              burnerMode && burnerKeypair
                ? "border-[#14F195]/60 bg-[#14F195]/15 text-[#14F195] shadow-solana-glow"
                : "border-amber-400/40 bg-amber-400/12 text-amber-200 hover:border-amber-400/70 hover:bg-amber-400/20"
            }`}
          >
            <Flame className="h-3.5 w-3.5 shrink-0" />
            <span>
              {burnerMode && burnerKeypair
                ? `Burner · ${shortenBase58(burnerKeypair.publicKey.toBase58(), 4, 4)}`
                : "Instant Judge Burner"}
            </span>
          </button>

          <div className="flex items-center">
            {mounted ? (
              <WalletMultiButton />
            ) : (
              <div className="flex h-[34px] items-center rounded-[10px] border border-[#14F195]/30 bg-slate-900/80 px-3 text-[12px] font-semibold text-slate-300">
                Select Wallet
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
