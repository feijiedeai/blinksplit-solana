"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ConfirmedSignatureInfo, PublicKey } from "@solana/web3.js";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Droplets,
  ExternalLink,
  Flame,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_EXPLORER_ADDRESS,
  useTerminal,
} from "@/components/SolanaProviders";
import {
  FIAT_METADATA,
  formatFiatAmount,
  parseBlinkSplitMemo,
  SupportedFiat,
} from "@/lib/blinksplit-types";
import {
  getSolscanAccountUrl,
  getSolscanTxUrl,
  shortenBase58,
} from "@/lib/solana-tx";

interface ReceiptsWalletPanelProps {
  fiat: SupportedFiat;
  solUnitPrice: number | null;
}

function formatBlockTime(blockTime?: number | null): string {
  if (!blockTime) return "Just now";
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - blockTime);
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(blockTime * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export function ReceiptsWalletPanel({
  fiat,
  solUnitPrice,
}: ReceiptsWalletPanelProps) {
  const {
    rpc,
    activeSignerType,
    activePublicKey,
    activeBalanceSol,
    isLoadingBalance,
    burnerMode,
    burnerKeypair,
    airdropState,
    activateBurnerWallet,
    rotateBurnerWallet,
    requestBurnerAirdrop,
    localReceipts,
    lastBroadcastSignature,
    explorerAddress,
    setExplorerAddress,
    explorerRefreshNonce,
  } = useTerminal();

  const [signatures, setSignatures] = useState<ConfirmedSignatureInfo[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false);

  const fetchReceipts = useCallback(
    async (address: string) => {
      let pubkey: PublicKey;
      try {
        pubkey = new PublicKey(address);
      } catch {
        setFeedError("Invalid Solana address.");
        setSignatures([]);
        setIsLoadingFeed(false);
        return;
      }

      setIsLoadingFeed(true);
      setFeedError(null);
      try {
        const list = await rpc.getSignaturesForAddress(pubkey, 6);
        setSignatures(list);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : "Failed to load Devnet receipts.");
      } finally {
        setIsLoadingFeed(false);
      }
    },
    [rpc]
  );

  useEffect(() => {
    void fetchReceipts(explorerAddress);
  }, [explorerAddress, explorerRefreshNonce, fetchReceipts]);

  const activeAddressStr = activePublicKey?.toBase58() ?? null;
  const fiatNetWorth =
    activeBalanceSol !== null && solUnitPrice !== null
      ? activeBalanceSol * solUnitPrice
      : null;

  const handleCopyAddress = async () => {
    if (!activeAddressStr) return;
    try {
      await navigator.clipboard.writeText(activeAddressStr);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1600);
    } catch {
      // Ignore headless clipboard restriction
    }
  };

  return (
    <section
      aria-label="Live On-Chain Receipts and Wallet Snapshot"
      className="glass-panel flex min-h-0 flex-1 flex-col rounded-2xl p-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#14F195]/15 font-mono text-[12px] font-bold text-[#14F195]">
            3
          </div>
          <div>
            <h2 className="text-[14px] font-semibold tracking-tight text-white">
              Live On-Chain Receipts &amp; Wallet
            </h2>
            <p className="text-[11px] text-slate-400">
              Portfolio net worth &amp; Solscan-verified split invoices
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchReceipts(explorerAddress)}
          title="Refresh verified Devnet receipts"
          aria-label="Refresh verified Devnet receipts"
          className="rounded-lg border border-slate-700/80 bg-slate-900 p-1.5 text-slate-400 transition-colors hover:border-[#14F195]/50 hover:text-[#14F195]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingFeed ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Wallet Portfolio Quick-Check Mini Card */}
      <div
        data-testid={burnerMode && burnerKeypair ? "burner-active-panel" : "wallet-portfolio-card"}
        className="mt-3 rounded-xl border border-slate-800/95 bg-[#0A111F]/95 p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {activeSignerType === "burner" ? (
              <Flame className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Wallet className="h-3.5 w-3.5 text-[#00D1FF]" />
            )}
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Wallet Portfolio Quick-Check
            </span>
          </div>

          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
              activeSignerType === "burner"
                ? "bg-[#14F195]/15 text-[#14F195]"
                : activeSignerType === "extension"
                  ? "bg-[#00D1FF]/15 text-[#7dd3fc]"
                  : "bg-slate-800 text-slate-400"
            }`}
          >
            {activeSignerType === "burner"
              ? "Judge Burner Active"
              : activeSignerType === "extension"
                ? "Wallet Standard"
                : "Zero-Friction Ready"}
          </span>
        </div>

        {activeAddressStr ? (
          <>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <div>
                <div className="font-mono text-[18px] font-extrabold tabular-nums text-white">
                  {isLoadingBalance && activeBalanceSol === null
                    ? "Syncing…"
                    : `${(activeBalanceSol ?? 0).toFixed(4)} SOL`}
                </div>
                <div className="font-mono text-[11px] text-[#14F195]">
                  ≈{" "}
                  {fiatNetWorth !== null
                    ? `${formatFiatAmount(fiatNetWorth, fiat)} ${FIAT_METADATA[fiat].label}`
                    : "Pricing via CoinGecko…"}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#070B13] px-2 py-0.5">
                  <span
                    data-testid="burner-pubkey"
                    className="font-mono text-[10.5px] text-slate-200"
                    title={activeAddressStr}
                  >
                    {shortenBase58(activeAddressStr, 6, 6)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyAddress()}
                    aria-label="Copy wallet address"
                    className="text-slate-400 hover:text-[#14F195]"
                  >
                    {copiedAddr ? (
                      <Check className="h-3 w-3 text-[#14F195]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </div>
                <a
                  href={getSolscanAccountUrl(activeAddressStr)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[10px] text-[#7dd3fc] hover:text-white"
                >
                  Solscan Account
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            </div>

            {burnerMode && burnerKeypair && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
                <button
                  type="button"
                  onClick={() => void requestBurnerAirdrop()}
                  disabled={airdropState.status === "requesting"}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#14F195]/35 bg-[#14F195]/10 px-2 py-1 text-[10.5px] font-semibold text-[#14F195] hover:bg-[#14F195]/20 disabled:opacity-50"
                >
                  <Droplets className="h-3 w-3" />
                  {airdropState.status === "requesting" ? "Requesting…" : "Airdrop 1 SOL"}
                </button>
                <button
                  type="button"
                  onClick={() => void rotateBurnerWallet()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1 text-[10.5px] font-medium text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Rotate
                </button>
                <a
                  href="https://faucet.solana.com"
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto inline-flex items-center gap-1 text-[10.5px] font-medium text-amber-300 hover:text-amber-200"
                >
                  faucet.solana.com
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            )}

            {airdropState.message && (
              <p
                className={`mt-1.5 text-[10px] leading-snug ${
                  airdropState.status === "funded"
                    ? "text-[#14F195]"
                    : airdropState.status === "rate_limited"
                      ? "text-amber-300"
                      : "text-slate-400"
                }`}
              >
                {airdropState.message}
              </p>
            )}
          </>
        ) : (
          <div className="mt-2 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11.5px] font-medium text-slate-200">
                No wallet needed to judge
              </p>
              <p className="text-[10.5px] text-slate-400">
                Activate an ephemeral Devnet Burner or connect Phantom.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void activateBurnerWallet()}
              className="shrink-0 rounded-lg border border-amber-400/45 bg-amber-400/12 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/20"
            >
              Start Burner
            </button>
          </div>
        )}
      </div>

      {/* Feed Filter Tabs */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExplorerAddress(DEFAULT_EXPLORER_ADDRESS)}
            className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
              explorerAddress === DEFAULT_EXPLORER_ADDRESS
                ? "border-[#00D1FF]/55 bg-[#00D1FF]/15 text-[#7dd3fc]"
                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            Live Devnet Memo Feed
          </button>
          {activeAddressStr && (
            <button
              type="button"
              onClick={() => setExplorerAddress(activeAddressStr)}
              className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                explorerAddress === activeAddressStr
                  ? "border-[#14F195]/55 bg-[#14F195]/15 text-[#14F195]"
                  : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200"
              }`}
            >
              My Wallet
            </button>
          )}
        </div>

        <span className="font-mono text-[10px] text-slate-400">
          Verified Receipts
        </span>
      </div>

      {/* Verified On-Chain Split Receipts Feed */}
      <div
        data-testid="live-tx-list"
        className="terminal-scroll mt-2.5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5"
      >
        {/* Locally Created BlinkSplit Verified Invoices (On-Chain Confirmed OR Offline Ed25519 Verified) */}
        {localReceipts.map((receipt) => (
          <div
            key={receipt.id}
            data-testid="local-split-receipt"
            className={`rounded-xl border p-2.5 ${
              receipt.mode === "onchain"
                ? "border-[#14F195]/55 bg-[#14F195]/[0.09]"
                : "border-[#00D1FF]/55 bg-[#00D1FF]/[0.09]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <ShieldCheck
                  className={`h-3.5 w-3.5 shrink-0 ${
                    receipt.mode === "onchain" ? "text-[#14F195]" : "text-[#00D1FF]"
                  }`}
                />
                <span className="truncate text-[11.5px] font-bold text-white">
                  BlinkSplit Verified Invoice · {receipt.title}
                </span>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                  receipt.mode === "onchain"
                    ? "bg-[#14F195]/20 text-[#14F195]"
                    : "bg-[#00D1FF]/20 text-[#7dd3fc]"
                }`}
              >
                {receipt.mode === "onchain" ? "ON-CHAIN SETTLED" : "ED25519 PROOF"}
              </span>
            </div>

            <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#14F195]">
                {receipt.fiatSummary} → {receipt.tokenSummary}
              </span>
              <span className="font-mono text-[10px] text-slate-300">
                {receipt.cgRateLabel}
              </span>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
              <span>
                {receipt.slot
                  ? `Slot ${receipt.slot.toLocaleString("en-US")}`
                  : `Blockhash ${shortenBase58(receipt.blockhash, 5, 5)} · ${receipt.byteLength}B`}
              </span>
              {receipt.mode === "onchain" ? (
                <a
                  href={getSolscanTxUrl(receipt.signature)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#14F195] hover:text-white"
                >
                  Solscan
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="text-[#7dd3fc]">
                  Sig {shortenBase58(receipt.signature, 5, 5)}
                </span>
              )}
            </div>
          </div>
        ))}

        {/* Live Solana Devnet Finalized Signatures */}
        {feedError ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-[11px] text-rose-200">
            {feedError}
          </div>
        ) : isLoadingFeed && signatures.length === 0 ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-[74px] animate-pulse rounded-xl border border-slate-800/80 bg-slate-900/50"
            />
          ))
        ) : signatures.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#090D16]/60 p-4 text-center">
            <ReceiptText className="h-5 w-5 text-slate-500" />
            <p className="mt-1.5 text-[12px] font-medium text-slate-300">
              No Devnet receipts yet for this wallet.
            </p>
            <button
              type="button"
              onClick={() => setExplorerAddress(DEFAULT_EXPLORER_ADDRESS)}
              className="mt-1 text-[11px] font-semibold text-[#00D1FF] hover:underline"
            >
              View Live Devnet Memo Feed
            </button>
          </div>
        ) : (
          signatures.map((item) => {
            const isFailed = Boolean(item.err);
            const isFinalized = item.confirmationStatus === "finalized";
            const isHighlighted = item.signature === lastBroadcastSignature;
            const parsedMemo = parseBlinkSplitMemo(item.memo);

            return (
              <div
                key={item.signature}
                className={`rounded-xl border p-2.5 transition-colors ${
                  isHighlighted
                    ? "border-[#14F195]/60 bg-[#14F195]/[0.08]"
                    : "border-slate-800/90 bg-[#090D16]/85 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isFailed ? (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    ) : (
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isFinalized ? "text-[#14F195]" : "text-[#00D1FF]"
                        }`}
                      />
                    )}
                    <span className="truncate text-[11.5px] font-semibold text-slate-100">
                      {parsedMemo?.isBlinkSplit && parsedMemo.title
                        ? `BlinkSplit Invoice · ${parsedMemo.title}`
                        : `Raw SPL Memo Activity · ${shortenBase58(item.signature, 6, 6)}`}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {!parsedMemo?.isBlinkSplit && (
                      <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase text-slate-400">
                        Devnet Memo
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase ${
                        isFailed
                          ? "bg-rose-500/15 text-rose-300"
                          : isFinalized
                            ? "bg-[#14F195]/15 text-[#14F195]"
                            : "bg-[#00D1FF]/15 text-[#7dd3fc]"
                      }`}
                    >
                      {isFailed ? "Failed" : isFinalized ? "Finalized" : "Confirmed"}
                    </span>
                  </div>
                </div>

                {parsedMemo?.isBlinkSplit ? (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    {parsedMemo.fiat && (
                      <span className="rounded bg-[#14F195]/12 px-1.5 py-0.5 text-[#14F195]">
                        {parsedMemo.fiat}
                      </span>
                    )}
                    {parsedMemo.share && (
                      <span className="rounded bg-[#00D1FF]/12 px-1.5 py-0.5 text-[#7dd3fc]">
                        {parsedMemo.share}
                      </span>
                    )}
                    {parsedMemo.cgRate && (
                      <span className="text-slate-400">Rate {parsedMemo.cgRate}</span>
                    )}
                  </div>
                ) : parsedMemo?.raw ? (
                  <div className="mt-1 truncate rounded bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {parsedMemo.raw}
                  </div>
                ) : null}

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                  <div className="flex items-center gap-1.5 font-mono tabular-nums">
                    <span>Slot {item.slot.toLocaleString("en-US")}</span>
                    <span className="text-slate-600">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-2.5 w-2.5" />
                      {formatBlockTime(item.blockTime)}
                    </span>
                  </div>

                  <a
                    href={getSolscanTxUrl(item.signature)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-[#14F195] transition-colors hover:text-white"
                  >
                    Solscan
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
