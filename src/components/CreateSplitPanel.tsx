"use client";

import React, { useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Link2,
  Minus,
  Plus,
  Receipt,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import {
  DEFAULT_BLINKSPLIT_TREASURY,
  FIAT_METADATA,
  formatFiatAmount,
  SPLIT_PRESETS,
  SplitPreset,
  SUPPORTED_FIATS,
  SupportedFiat,
} from "@/lib/blinksplit-types";
import { shortenBase58 } from "@/lib/solana-tx";

interface CreateSplitPanelProps {
  title: string;
  onTitleChange: (value: string) => void;
  fiat: SupportedFiat;
  onFiatChange: (value: SupportedFiat) => void;
  total: number;
  onTotalChange: (value: number) => void;
  ways: number;
  onWaysChange: (value: number) => void;
  recipient: string;
  onRecipientChange: (value: string) => void;
  activeWalletAddress: string | null;
  activePresetId: string | null;
  onSelectPreset: (preset: SplitPreset) => void;
  blinkShareUrl: string;
  actionApiUrl: string;
  onPreviewActionJson: () => void;
  isLoadingActionPreview: boolean;
}

export function CreateSplitPanel({
  title,
  onTitleChange,
  fiat,
  onFiatChange,
  total,
  onTotalChange,
  ways,
  onWaysChange,
  recipient,
  onRecipientChange,
  activeWalletAddress,
  activePresetId,
  onSelectPreset,
  blinkShareUrl,
  actionApiUrl,
  onPreviewActionJson,
  isLoadingActionPreview,
}: CreateSplitPanelProps) {
  const [copiedBlink, setCopiedBlink] = useState(false);

  const shareFiat = ways > 0 ? total / ways : total;
  const fiatMeta = FIAT_METADATA[fiat];

  const handleCopyBlink = async () => {
    try {
      await navigator.clipboard.writeText(blinkShareUrl);
      setCopiedBlink(true);
      window.setTimeout(() => setCopiedBlink(false), 1800);
    } catch {
      // Clipboard may be blocked in headless context
    }
  };

  return (
    <section
      aria-label="Create Smart Split and Blink"
      className="glass-panel flex min-h-0 flex-1 flex-col rounded-2xl p-4"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#14F195]/15 font-mono text-[12px] font-bold text-[#14F195]">
            1
          </div>
          <div>
            <h2 className="text-[14px] font-semibold tracking-tight text-white">
              Create Smart Split &amp; Blink
            </h2>
            <p className="text-[11px] text-slate-400">
              3-second consumer split with shareable Solana Action link
            </p>
          </div>
        </div>
        <span className="rounded-full border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-slate-300">
          v2.2 Spec
        </span>
      </div>

      {/* 3 One-Click Consumer Preset Chips */}
      <div className="mt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            <Sparkles className="h-3 w-3 text-[#14F195]" />
            Quick Scenarios
          </span>
          <span className="text-[10.5px] text-slate-500">1-click fill</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SPLIT_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`preset-${preset.id}`}
                onClick={() => onSelectPreset(preset)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                  isActive
                    ? "border-[#14F195]/60 bg-[#14F195]/14 text-[#e2fff2] shadow-[0_0_16px_-6px_rgba(20,241,149,0.45)]"
                    : "border-slate-800 bg-[#0A111F]/90 text-slate-300 hover:border-slate-700 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <span aria-hidden="true">{preset.emoji}</span>
                <span>{preset.chipLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Form Body */}
      <div className="mt-3.5 flex flex-1 flex-col gap-3">
        {/* Bill Title */}
        <div>
          <label
            htmlFor="split-title-input"
            className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
          >
            <Receipt className="h-3.5 w-3.5 text-[#00D1FF]" />
            Bill Title
          </label>
          <input
            id="split-title-input"
            data-testid="split-title-input"
            type="text"
            value={title}
            maxLength={48}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="e.g. Team Dinner, Hackathon Airbnb"
            className="w-full rounded-xl border border-slate-700/80 bg-[#090D16]/90 px-3 py-2 text-[13px] font-medium text-white placeholder:text-slate-500 focus:border-[#14F195]/70 focus:outline-none"
          />
        </div>

        {/* Fiat Currency + Total Amount */}
        <div className="grid grid-cols-12 gap-2.5">
          <div className="col-span-6">
            <span className="mb-1 block text-[11px] font-medium text-slate-300">
              Bill Currency
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-[#090D16]/90 p-1">
              {SUPPORTED_FIATS.map((code) => {
                const selected = fiat === code;
                return (
                  <button
                    key={code}
                    type="button"
                    data-testid={`fiat-${code}`}
                    onClick={() => onFiatChange(code)}
                    className={`rounded-lg py-1.5 font-mono text-[11px] font-semibold transition-all ${
                      selected
                        ? "bg-[#14F195] text-[#06120D] shadow-sm"
                        : "text-slate-400 hover:bg-slate-800/80 hover:text-slate-100"
                    }`}
                  >
                    {FIAT_METADATA[code].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="col-span-6">
            <label
              htmlFor="split-total-input"
              className="mb-1 block text-[11px] font-medium text-slate-300"
            >
              Total Bill ({fiatMeta.label})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[13px] font-semibold text-[#14F195]">
                {fiatMeta.symbol}
              </span>
              <input
                id="split-total-input"
                data-testid="split-total-input"
                type="number"
                min={1}
                max={100000}
                step="any"
                value={Number.isFinite(total) ? total : ""}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  onTotalChange(Number.isFinite(parsed) && parsed >= 0 ? parsed : 0);
                }}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090D16]/90 py-2 pl-8 pr-3 font-mono text-[13px] font-semibold tabular-nums text-white focus:border-[#14F195]/70 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Split Ways Stepper */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0A111F]/80 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#00D1FF]" />
              <div>
                <div className="text-[11.5px] font-semibold text-slate-200">
                  Split Evenly
                </div>
                <div className="text-[10.5px] text-slate-400">
                  Each pays{" "}
                  <span className="font-mono font-semibold text-[#14F195]">
                    {formatFiatAmount(shareFiat, fiat)} {fiatMeta.label}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Decrease split people"
                data-testid="ways-decrement"
                disabled={ways <= 1}
                onClick={() => onWaysChange(Math.max(1, ways - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-200 transition-colors hover:border-[#14F195]/50 hover:text-[#14F195] disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <div
                data-testid="ways-value"
                className="flex h-8 min-w-[74px] items-center justify-center rounded-lg border border-slate-800 bg-[#090D16] px-2 font-mono text-[12px] font-bold text-white"
              >
                {ways} {ways === 1 ? "way" : "ways"}
              </div>
              <button
                type="button"
                aria-label="Increase split people"
                data-testid="ways-increment"
                disabled={ways >= 10}
                onClick={() => onWaysChange(Math.min(10, ways + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-200 transition-colors hover:border-[#14F195]/50 hover:text-[#14F195] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Recipient Address */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="recipient-address-input"
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
            >
              <Wallet className="h-3.5 w-3.5 text-[#14F195]" />
              Recipient Wallet (Solana Devnet)
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onRecipientChange(DEFAULT_BLINKSPLIT_TREASURY)}
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] transition-colors ${
                  recipient === DEFAULT_BLINKSPLIT_TREASURY
                    ? "border-[#00D1FF]/50 bg-[#00D1FF]/15 text-[#7dd3fc]"
                    : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                }`}
              >
                Demo Vault
              </button>
              {activeWalletAddress && (
                <button
                  type="button"
                  onClick={() => onRecipientChange(activeWalletAddress)}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] transition-colors ${
                    recipient === activeWalletAddress
                      ? "border-[#14F195]/50 bg-[#14F195]/15 text-[#14F195]"
                      : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  My Wallet
                </button>
              )}
            </div>
          </div>
          <input
            id="recipient-address-input"
            type="text"
            value={recipient}
            onChange={(e) => onRecipientChange(e.target.value)}
            placeholder="Solana Base58 recipient address"
            className="w-full rounded-xl border border-slate-700/80 bg-[#090D16]/90 px-3 py-1.5 font-mono text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-[#00D1FF]/70 focus:outline-none"
          />
          <p className="mt-1 font-mono text-[10px] text-slate-500">
            Active receiver: {shortenBase58(recipient, 8, 8)}
          </p>
        </div>

        {/* Shareable Solana Blink Preview Card */}
        <div className="mt-auto rounded-xl border border-[#00D1FF]/25 bg-[#081322]/90 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#7dd3fc]">
              <Link2 className="h-3.5 w-3.5" />
              Shareable Solana Blink Endpoint
            </span>
            <span className="rounded bg-[#14F195]/12 px-1.5 py-0.5 font-mono text-[9.5px] text-[#14F195]">
              actions.json Ready
            </span>
          </div>
          <p
            data-testid="blink-url-preview"
            className="mt-1.5 truncate rounded-lg bg-[#050A14] px-2.5 py-1.5 font-mono text-[10.5px] text-slate-300"
            title={actionApiUrl}
          >
            {blinkShareUrl}
          </p>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="copy-blink-url-btn"
              onClick={() => void handleCopyBlink()}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#14F195]/45 bg-[#14F195]/14 px-3 py-2 text-[11.5px] font-semibold text-[#14F195] transition-all hover:bg-[#14F195]/22"
            >
              {copiedBlink ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Blink Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Solana Blink URL</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="preview-action-json-btn"
              onClick={onPreviewActionJson}
              disabled={isLoadingActionPreview}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#00D1FF]/40 bg-[#00D1FF]/12 px-3 py-2 text-[11.5px] font-semibold text-[#7dd3fc] transition-all hover:bg-[#00D1FF]/20 disabled:opacity-60"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{isLoadingActionPreview ? "Loading…" : "Preview Action JSON"}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
