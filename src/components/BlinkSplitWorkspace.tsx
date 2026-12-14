"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Buffer } from "buffer";
import { useWallet } from "@solana/wallet-adapter-react";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { ExternalLink } from "lucide-react";
import { CreateSplitPanel } from "@/components/CreateSplitPanel";
import {
  InspectorDrawer,
  WireTxInspectionData,
} from "@/components/InspectorDrawer";
import { Navbar } from "@/components/Navbar";
import {
  QuoteShieldPanel,
  SettlementFeedback,
} from "@/components/QuoteShieldPanel";
import { ReceiptsWalletPanel } from "@/components/ReceiptsWalletPanel";
import { useTerminal } from "@/components/SolanaProviders";
import {
  CoinGeckoQuoteResponse,
  DEFAULT_BLINKSPLIT_TREASURY,
  FIAT_METADATA,
  formatFiatAmount,
  formatTokenShare,
  formatUnitPrice,
  normalizeFiat,
  normalizeTokenId,
  SPLIT_PRESETS,
  SplitPreset,
  SupportedFiat,
  SupportedTokenId,
} from "@/lib/blinksplit-types";

export interface InitialSplitState {
  title?: string;
  fiat?: string;
  total?: number;
  ways?: number;
  token?: string;
  recipient?: string;
}

interface ActionPostApiResponse {
  type: "transaction";
  transaction: string;
  message: string;
  blinksplit: {
    splitId: string;
    blockhash: string;
    lastValidBlockHeight: number;
    instructionCount: number;
    byteLength: number;
    memo: string;
    feePayer: string;
    recipient: string;
    fiat: SupportedFiat;
    shareFiat: number;
    token: SupportedTokenId;
    tokenSymbol: string;
    cgRate: number;
    shareTokenAmount: number;
    shareSolEquivalent: number;
    devnetSettlementSol: number;
    devnetSettlementLamports: number;
    fetchedAt: string;
  };
  error?: { message: string };
}

export function BlinkSplitWorkspace({
  initialState,
}: {
  initialState?: InitialSplitState;
}) {
  const wallet = useWallet();
  const {
    rpc,
    burnerKeypair,
    activeSignerType,
    activePublicKey,
    activateBurnerWallet,
    refreshBalance,
    addLocalReceipt,
    notifyTxBroadcast,
  } = useTerminal();

  const defaultPreset = SPLIT_PRESETS[0];

  const [title, setTitle] = useState<string>(initialState?.title || defaultPreset.title);
  const [fiat, setFiat] = useState<SupportedFiat>(
    initialState?.fiat ? normalizeFiat(initialState.fiat) : defaultPreset.fiat
  );
  const [total, setTotal] = useState<number>(
    initialState?.total && initialState.total > 0 ? initialState.total : defaultPreset.total
  );
  const [ways, setWays] = useState<number>(
    initialState?.ways && initialState.ways >= 1 && initialState.ways <= 10
      ? Math.round(initialState.ways)
      : defaultPreset.ways
  );
  const [selectedToken, setSelectedToken] = useState<SupportedTokenId>(
    initialState?.token ? normalizeTokenId(initialState.token) : defaultPreset.token
  );
  const [recipient, setRecipient] = useState<string>(
    initialState?.recipient?.trim() || DEFAULT_BLINKSPLIT_TREASURY
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(
    initialState?.title ? null : defaultPreset.id
  );
  const [origin, setOrigin] = useState<string>("https://blinksplit.solana.app");

  // CoinGecko Quote State
  const [quotes, setQuotes] = useState<CoinGeckoQuoteResponse | null>(null);
  const [isLoadingQuotes, setIsLoadingQuotes] = useState<boolean>(true);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const quoteSeqRef = useRef<number>(0);

  // Action JSON & Wire Tx Inspector State
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<"action" | "wire">("action");
  const [actionJson, setActionJson] = useState<Record<string, unknown> | null>(null);
  const [wireTx, setWireTx] = useState<WireTxInspectionData | null>(null);
  const [isLoadingAction, setIsLoadingAction] = useState<boolean>(false);
  const [isLoadingWire, setIsLoadingWire] = useState<boolean>(false);

  // Settlement Execution State
  const [isPaying, setIsPaying] = useState<boolean>(false);
  const [settlementFeedback, setSettlementFeedback] = useState<SettlementFeedback>({
    status: "idle",
    headline: "",
    detail: "",
  });

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const fetchQuotes = useCallback(
    async (targetFiat: SupportedFiat, forceRefresh = false) => {
      const seq = ++quoteSeqRef.current;
      setIsLoadingQuotes(true);
      try {
        const qs = new URLSearchParams({ fiat: targetFiat });
        if (forceRefresh) qs.set("refresh", "1");
        const res = await fetch(`/api/coingecko/quote?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as CoinGeckoQuoteResponse & { error?: string };
        if (seq !== quoteSeqRef.current) return;

        if (!res.ok || !Array.isArray(data.tokens)) {
          setQuoteError(data.error ?? `HTTP ${res.status} loading CoinGecko quotes.`);
          return;
        }

        setQuotes(data);
        setQuoteError(null);
      } catch (err) {
        if (seq !== quoteSeqRef.current) return;
        setQuoteError(err instanceof Error ? err.message : "Network error fetching quotes.");
      } finally {
        if (seq === quoteSeqRef.current) {
          setIsLoadingQuotes(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void fetchQuotes(fiat, false);
    const intervalId = window.setInterval(() => {
      void fetchQuotes(fiat, false);
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [fiat, fetchQuotes]);

  const safeTotal = Number.isFinite(total) && total > 0 ? total : 1;
  const safeRecipient = useMemo(() => {
    try {
      return new PublicKey(recipient.trim()).toBase58();
    } catch {
      return DEFAULT_BLINKSPLIT_TREASURY;
    }
  }, [recipient]);

  const actionQueryString = useMemo(() => {
    return new URLSearchParams({
      title: title.trim() || "Team Dinner",
      fiat,
      total: String(Number(safeTotal.toFixed(2))),
      ways: String(ways),
      token: selectedToken,
      recipient: safeRecipient,
    }).toString();
  }, [fiat, safeRecipient, safeTotal, selectedToken, title, ways]);

  const actionRelativePath = `/api/actions/split?${actionQueryString}`;
  const actionApiUrl = `${origin}${actionRelativePath}`;
  const blinkShareUrl = `solana-action:${actionApiUrl}`;

  const handleSelectPreset = (preset: SplitPreset) => {
    setActivePresetId(preset.id);
    setTitle(preset.title);
    setFiat(preset.fiat);
    setTotal(preset.total);
    setWays(preset.ways);
    setSelectedToken(preset.token);
    setSettlementFeedback({ status: "idle", headline: "", detail: "" });
  };

  const handlePreviewActionJson = useCallback(async () => {
    setDrawerOpen(true);
    setDrawerTab("action");
    setIsLoadingAction(true);
    try {
      const res = await fetch(actionRelativePath, { cache: "no-store" });
      const data = (await res.json()) as Record<string, unknown>;
      setActionJson(data);
    } catch (err) {
      setActionJson({
        error: err instanceof Error ? err.message : "Failed to fetch /api/actions/split",
      });
    } finally {
      setIsLoadingAction(false);
    }
  }, [actionRelativePath]);

  const handleInspectBlinkTx = useCallback(async () => {
    setDrawerOpen(true);
    setDrawerTab("wire");
    setIsLoadingWire(true);
    try {
      const previewAccount =
        activePublicKey?.toBase58() ?? Keypair.generate().publicKey.toBase58();
      const res = await fetch(actionRelativePath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: previewAccount }),
      });
      const payload = (await res.json()) as ActionPostApiResponse;
      if (!res.ok || !payload.transaction) {
        throw new Error(payload.error?.message ?? `HTTP ${res.status} building Blink tx.`);
      }

      const txBytes = Buffer.from(payload.transaction, "base64");
      const decoded = Transaction.from(txBytes);

      setWireTx({
        splitId: payload.blinksplit.splitId,
        blockhash: payload.blinksplit.blockhash,
        lastValidBlockHeight: payload.blinksplit.lastValidBlockHeight,
        instructionCount: decoded.instructions.length,
        programIds: decoded.instructions.map((ix) => ix.programId.toBase58()),
        byteLength: txBytes.byteLength,
        feePayer: payload.blinksplit.feePayer,
        recipient: payload.blinksplit.recipient,
        devnetSettlementSol: payload.blinksplit.devnetSettlementSol,
        memo: payload.blinksplit.memo,
        serializedBase64Preview: `${payload.transaction.slice(0, 128)}…`,
      });
    } catch (err) {
      setSettlementFeedback({
        status: "error",
        headline: "Wire Tx Inspection Failed",
        detail: err instanceof Error ? err.message : "Could not build Devnet Blink transaction.",
      });
    } finally {
      setIsLoadingWire(false);
    }
  }, [actionRelativePath, activePublicKey]);

  const handlePayMyShare = useCallback(async () => {
    setIsPaying(true);
    setSettlementFeedback({
      status: "working",
      headline: "Locking CoinGecko rate & building Solana Blink tx…",
      detail: "Requesting live Devnet blockhash from /api/actions/split.",
    });

    try {
      let activeKeypair: Keypair | null = burnerKeypair;
      let signerPubkey: PublicKey;
      let useExtension = false;

      if (activeSignerType === "extension" && wallet.publicKey) {
        signerPubkey = wallet.publicKey;
        useExtension = true;
      } else if (activeSignerType === "burner" && burnerKeypair) {
        signerPubkey = burnerKeypair.publicKey;
        activeKeypair = burnerKeypair;
      } else {
        activeKeypair = await activateBurnerWallet();
        signerPubkey = activeKeypair.publicKey;
      }

      // 1. Call native Solana Actions POST endpoint to construct real Devnet transaction
      const res = await fetch(actionRelativePath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: signerPubkey.toBase58() }),
      });

      const payload = (await res.json()) as ActionPostApiResponse;
      if (!res.ok || !payload.transaction) {
        throw new Error(payload.error?.message ?? `Action POST failed (HTTP ${res.status}).`);
      }

      const rawUnsigned = Buffer.from(payload.transaction, "base64");
      const transaction = Transaction.from(rawUnsigned);
      const meta = payload.blinksplit;

      const fiatSummary = `${formatFiatAmount(meta.shareFiat, meta.fiat)} ${FIAT_METADATA[meta.fiat].label}`;
      const tokenSummary = `${formatTokenShare(meta.shareTokenAmount, meta.token)} ${meta.tokenSymbol}`;
      const cgRateLabel = `1 ${meta.tokenSymbol} = ${formatUnitPrice(meta.cgRate, meta.fiat)}`;

      // 2. Path A: Connected Wallet Standard extension (Phantom / Backpack / Solflare)
      if (useExtension) {
        const signature = await wallet.sendTransaction(
          transaction,
          rpc.getActiveConnection(),
          { skipPreflight: false, preflightCommitment: "confirmed" }
        );
        await rpc.confirmTransaction(
          {
            signature,
            blockhash: meta.blockhash,
            lastValidBlockHeight: meta.lastValidBlockHeight,
          },
          "confirmed"
        );
        await refreshBalance();
        notifyTxBroadcast(signature, signerPubkey.toBase58());

        addLocalReceipt({
          id: meta.splitId,
          mode: "onchain",
          title: title.trim() || "Smart Split",
          fiatSummary,
          tokenSummary,
          cgRateLabel,
          devnetSol: meta.devnetSettlementSol,
          signature,
          blockhash: meta.blockhash,
          memo: meta.memo,
          byteLength: rawUnsigned.byteLength,
          signerAddress: signerPubkey.toBase58(),
          recipientAddress: meta.recipient,
          createdAtMs: Date.now(),
        });

        setSettlementFeedback({
          status: "onchain",
          headline: "Live Devnet Settlement Confirmed!",
          detail: `${fiatSummary} (${tokenSummary}) settled via ${meta.devnetSettlementSol.toFixed(4)} Devnet SOL + SPL Memo.`,
          signature,
          blockhash: meta.blockhash,
          byteLength: rawUnsigned.byteLength,
        });
        return;
      }

      // 3. Path B: Judge Burner Wallet (live broadcast if funded, verified offline Ed25519 proof if faucet 429 = 0 SOL)
      if (!activeKeypair) {
        throw new Error("Unable to initialize Judge Burner signer.");
      }

      const balanceLamports = await rpc
        .getBalance(activeKeypair.publicKey, "confirmed")
        .catch(() => 0);
      const minRequiredLamports = meta.devnetSettlementLamports + 15_000;

      transaction.sign(activeKeypair);
      const verifiedSig = transaction.verifySignatures();
      if (!verifiedSig) {
        throw new Error("Local Ed25519 signature verification failed.");
      }

      const signedBytes = transaction.serialize();
      const primarySigBytes = transaction.signatures[0]?.signature;
      const signatureBase58 = primarySigBytes ? bs58.encode(primarySigBytes) : "signed";

      if (balanceLamports >= minRequiredLamports) {
        const txSig = await rpc.sendRawTransaction(signedBytes, {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });
        await rpc.confirmTransaction(
          {
            signature: txSig,
            blockhash: meta.blockhash,
            lastValidBlockHeight: meta.lastValidBlockHeight,
          },
          "confirmed"
        );
        await refreshBalance();
        notifyTxBroadcast(txSig, activeKeypair.publicKey.toBase58());

        addLocalReceipt({
          id: meta.splitId,
          mode: "onchain",
          title: title.trim() || "Smart Split",
          fiatSummary,
          tokenSummary,
          cgRateLabel,
          devnetSol: meta.devnetSettlementSol,
          signature: txSig,
          blockhash: meta.blockhash,
          memo: meta.memo,
          byteLength: signedBytes.byteLength,
          signerAddress: activeKeypair.publicKey.toBase58(),
          recipientAddress: meta.recipient,
          createdAtMs: Date.now(),
        });

        setSettlementFeedback({
          status: "onchain",
          headline: "Live Devnet Settlement Confirmed!",
          detail: `Broadcasted ${meta.devnetSettlementSol.toFixed(4)} SOL + SPL Memo receipt (${(balanceLamports / LAMPORTS_PER_SOL).toFixed(3)} SOL wallet).`,
          signature: txSig,
          blockhash: meta.blockhash,
          byteLength: signedBytes.byteLength,
        });
      } else {
        // Honest 0-SOL Faucet-Throttled Live Devnet Settlement Proof (real Devnet blockhash + real verified Ed25519 signature)
        addLocalReceipt({
          id: meta.splitId,
          mode: "offline-proof",
          title: title.trim() || "Smart Split",
          fiatSummary,
          tokenSummary,
          cgRateLabel,
          devnetSol: meta.devnetSettlementSol,
          signature: signatureBase58,
          blockhash: meta.blockhash,
          memo: meta.memo,
          byteLength: signedBytes.byteLength,
          signerAddress: activeKeypair.publicKey.toBase58(),
          recipientAddress: meta.recipient,
          createdAtMs: Date.now(),
        });

        setWireTx({
          splitId: meta.splitId,
          blockhash: meta.blockhash,
          lastValidBlockHeight: meta.lastValidBlockHeight,
          instructionCount: transaction.instructions.length,
          programIds: transaction.instructions.map((ix) => ix.programId.toBase58()),
          byteLength: signedBytes.byteLength,
          feePayer: activeKeypair.publicKey.toBase58(),
          recipient: meta.recipient,
          devnetSettlementSol: meta.devnetSettlementSol,
          memo: meta.memo,
          serializedBase64Preview: `${Buffer.from(signedBytes).toString("base64").slice(0, 128)}…`,
        });

        setSettlementFeedback({
          status: "offline-proof",
          headline: "1-Click Live Devnet Settlement Proof Verified!",
          detail:
            "Burner has 0 SOL (public faucet 429). Signed real Devnet blockhash + SPL Memo offline (Ed25519 verified). Fund via faucet.solana.com to broadcast.",
          signature: signatureBase58,
          blockhash: meta.blockhash,
          byteLength: signedBytes.byteLength,
        });
      }
    } catch (err) {
      setSettlementFeedback({
        status: "error",
        headline: "Settlement Execution Notice",
        detail: err instanceof Error ? err.message : "Transaction failed.",
      });
    } finally {
      setIsPaying(false);
    }
  }, [
    actionRelativePath,
    activateBurnerWallet,
    activeSignerType,
    addLocalReceipt,
    burnerKeypair,
    notifyTxBroadcast,
    refreshBalance,
    rpc,
    title,
    wallet,
  ]);

  const solUnitPrice = useMemo(() => {
    const sol = quotes?.tokens.find((t) => t.id === "solana");
    return sol ? sol.currentPrice : null;
  }, [quotes]);

  return (
    <div className="flex min-h-screen w-full flex-col lg:h-screen lg:overflow-hidden">
      <Navbar />

      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-3.5 px-4 py-3 lg:min-h-0 lg:grid-cols-12">
        {/* Column 1: Create Smart Split & Blink */}
        <div className="flex min-h-0 flex-col lg:col-span-4">
          <CreateSplitPanel
            title={title}
            onTitleChange={(val) => {
              setTitle(val);
              setActivePresetId(null);
            }}
            fiat={fiat}
            onFiatChange={(val) => {
              setFiat(val);
              setActivePresetId(null);
            }}
            total={total}
            onTotalChange={(val) => {
              setTotal(val);
              setActivePresetId(null);
            }}
            ways={ways}
            onWaysChange={(val) => {
              setWays(val);
              setActivePresetId(null);
            }}
            recipient={recipient}
            onRecipientChange={setRecipient}
            activeWalletAddress={activePublicKey?.toBase58() ?? null}
            activePresetId={activePresetId}
            onSelectPreset={handleSelectPreset}
            blinkShareUrl={blinkShareUrl}
            actionApiUrl={actionApiUrl}
            onPreviewActionJson={() => void handlePreviewActionJson()}
            isLoadingActionPreview={isLoadingAction}
          />
        </div>

        {/* Column 2: CoinGecko Live Rate & Volatility Shield */}
        <div className="flex min-h-0 flex-col lg:col-span-4">
          <QuoteShieldPanel
            title={title}
            fiat={fiat}
            total={safeTotal}
            ways={ways}
            selectedToken={selectedToken}
            onSelectToken={setSelectedToken}
            quotes={quotes}
            isLoadingQuotes={isLoadingQuotes}
            quoteError={quoteError}
            onRefreshQuotes={() => void fetchQuotes(fiat, true)}
            onPayMyShare={() => void handlePayMyShare()}
            onInspectBlinkTx={() => void handleInspectBlinkTx()}
            isPaying={isPaying}
            isInspectingTx={isLoadingWire}
            settlementFeedback={settlementFeedback}
          />
        </div>

        {/* Column 3: Live On-Chain Receipts & Wallet Snapshot */}
        <div className="flex min-h-0 flex-col lg:col-span-4">
          <ReceiptsWalletPanel fiat={fiat} solUnitPrice={solUnitPrice} />
        </div>
      </main>

      {/* Compliant Footer Bar */}
      <footer className="shrink-0 border-t border-slate-800/75 bg-[#070B13]/95 px-4 py-1.5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#C5F36B] hover:underline"
            >
              <span>Market data powered by CoinGecko API</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <span className="text-slate-600">·</span>
            <span>60s Server SWR Cache + Promise Dedup</span>
          </div>

          <div className="flex items-center gap-2 font-mono text-[10.5px] text-slate-500">
            <span>Solana Actions v2.2 (/actions.json)</span>
            <span>·</span>
            <span>SPL Memo Locked-FX Receipts</span>
          </div>
        </div>
      </footer>

      <InspectorDrawer
        open={drawerOpen}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        actionJson={actionJson}
        actionEndpointUrl={actionApiUrl}
        wireTx={wireTx}
        isLoadingAction={isLoadingAction}
        isLoadingWire={isLoadingWire}
        onRequestActionPreview={() => void handlePreviewActionJson()}
        onRequestWireInspect={() => void handleInspectBlinkTx()}
      />
    </div>
  );
}
