"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ConnectionProvider, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import {
  FallbackConnection,
  getSharedDevnetRpc,
  RpcNodeStatus,
  SlotTelemetry,
} from "@/lib/solana-rpc";
import { MEMO_PROGRAM_ID, parseSecretKeyInput } from "@/lib/solana-tx";

const BURNER_STORAGE_KEY = "blinksplit-solana:judge-burner-secret";
export const DEFAULT_EXPLORER_ADDRESS = MEMO_PROGRAM_ID.toBase58();

export interface AirdropState {
  status: "idle" | "requesting" | "funded" | "rate_limited" | "error";
  message: string | null;
  signature: string | null;
}

export interface LocalSplitReceipt {
  id: string;
  mode: "onchain" | "offline-proof";
  title: string;
  fiatSummary: string;
  tokenSummary: string;
  cgRateLabel: string;
  devnetSol: number;
  signature: string;
  blockhash: string;
  slot?: number;
  memo: string;
  byteLength: number;
  signerAddress: string;
  recipientAddress: string;
  createdAtMs: number;
}

interface TerminalContextValue {
  rpc: FallbackConnection;
  telemetry: SlotTelemetry | null;
  nodeStatuses: RpcNodeStatus[];
  telemetryError: string | null;
  isProbingTelemetry: boolean;
  refreshTelemetry: () => Promise<void>;

  // Burner wallet state
  burnerKeypair: Keypair | null;
  burnerMode: boolean;
  airdropState: AirdropState;
  hasPresetDemoKey: boolean;
  activateBurnerWallet: () => Promise<Keypair>;
  rotateBurnerWallet: () => Promise<Keypair>;
  loadPresetDemoKey: () => Promise<void>;
  importBurnerSecret: (secretInput: string) => Promise<void>;
  requestBurnerAirdrop: (targetKeypair?: Keypair) => Promise<void>;
  exitBurnerMode: () => void;

  // Unified active signer
  activeSignerType: "extension" | "burner" | "none";
  activePublicKey: PublicKey | null;
  activeBalanceSol: number | null;
  isLoadingBalance: boolean;
  refreshBalance: () => Promise<number | null>;

  // Receipts & Explorer synchronization
  localReceipts: LocalSplitReceipt[];
  addLocalReceipt: (receipt: LocalSplitReceipt) => void;
  lastBroadcastSignature: string | null;
  explorerAddress: string;
  setExplorerAddress: (address: string) => void;
  explorerRefreshNonce: number;
  notifyTxBroadcast: (signature: string, signerAddress: string) => void;
}

const TerminalContext = createContext<TerminalContextValue | null>(null);

function TerminalStateProvider({ children }: { children: React.ReactNode }) {
  const wallet = useWallet();
  const rpc = useMemo(() => getSharedDevnetRpc(), []);

  const [telemetry, setTelemetry] = useState<SlotTelemetry | null>(null);
  const [nodeStatuses, setNodeStatuses] = useState<RpcNodeStatus[]>(() => rpc.getNodeStatuses());
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isProbingTelemetry, setIsProbingTelemetry] = useState<boolean>(true);

  const [burnerKeypair, setBurnerKeypair] = useState<Keypair | null>(null);
  const [burnerMode, setBurnerMode] = useState<boolean>(false);
  const [airdropState, setAirdropState] = useState<AirdropState>({
    status: "idle",
    message: null,
    signature: null,
  });

  const [activeBalanceSol, setActiveBalanceSol] = useState<number | null>(null);
  const [isLoadingBalance, setIsLoadingBalance] = useState<boolean>(false);

  const [localReceipts, setLocalReceipts] = useState<LocalSplitReceipt[]>([]);
  const [lastBroadcastSignature, setLastBroadcastSignature] = useState<string | null>(null);
  const [explorerAddress, setExplorerAddress] = useState<string>(DEFAULT_EXPLORER_ADDRESS);
  const [explorerRefreshNonce, setExplorerRefreshNonce] = useState<number>(0);

  const probeInFlightRef = useRef<boolean>(false);
  const hasPresetDemoKey = Boolean(process.env.NEXT_PUBLIC_DEVNET_DEMO_SECRET_KEY?.trim());

  const activeSignerType: "extension" | "burner" | "none" = useMemo(() => {
    if (burnerMode && burnerKeypair) return "burner";
    if (wallet.connected && wallet.publicKey) return "extension";
    return "none";
  }, [burnerMode, burnerKeypair, wallet.connected, wallet.publicKey]);

  const activePublicKey: PublicKey | null = useMemo(() => {
    if (activeSignerType === "burner" && burnerKeypair) return burnerKeypair.publicKey;
    if (activeSignerType === "extension" && wallet.publicKey) return wallet.publicKey;
    return null;
  }, [activeSignerType, burnerKeypair, wallet.publicKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.sessionStorage.getItem(BURNER_STORAGE_KEY);
      if (saved) {
        const restored = parseSecretKeyInput(saved);
        setBurnerKeypair(restored);
      }
    } catch {
      window.sessionStorage.removeItem(BURNER_STORAGE_KEY);
    }
  }, []);

  const refreshTelemetry = useCallback(async () => {
    if (probeInFlightRef.current) return;
    probeInFlightRef.current = true;
    try {
      const sample = await rpc.probeSlotAndLatency("confirmed");
      setTelemetry(sample);
      setNodeStatuses(rpc.getNodeStatuses());
      setTelemetryError(null);
    } catch (error) {
      setNodeStatuses(rpc.getNodeStatuses());
      setTelemetryError(error instanceof Error ? error.message : "RPC telemetry probe failed");
    } finally {
      setIsProbingTelemetry(false);
      probeInFlightRef.current = false;
    }
  }, [rpc]);

  useEffect(() => {
    void refreshTelemetry();
    const intervalId = window.setInterval(() => {
      void refreshTelemetry();
    }, 6000);
    return () => window.clearInterval(intervalId);
  }, [refreshTelemetry]);

  const refreshBalance = useCallback(async (): Promise<number | null> => {
    if (!activePublicKey) {
      setActiveBalanceSol(null);
      return null;
    }
    setIsLoadingBalance(true);
    try {
      const lamports = await rpc.getBalance(activePublicKey, "confirmed");
      const sol = lamports / LAMPORTS_PER_SOL;
      setActiveBalanceSol(sol);
      setNodeStatuses(rpc.getNodeStatuses());
      return sol;
    } catch {
      return activeBalanceSol;
    } finally {
      setIsLoadingBalance(false);
    }
  }, [activeBalanceSol, activePublicKey, rpc]);

  useEffect(() => {
    void refreshBalance();
  }, [activePublicKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const requestBurnerAirdrop = useCallback(
    async (targetKeypair?: Keypair) => {
      const kp = targetKeypair ?? burnerKeypair;
      if (!kp) return;

      setAirdropState({
        status: "requesting",
        message: "Requesting 1.0 Devnet SOL from Solana faucet…",
        signature: null,
      });

      try {
        const res = await fetch("/api/devnet-airdrop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: kp.publicKey.toBase58(), sol: 1 }),
        });

        const payload = (await res.json()) as {
          ok: boolean;
          rateLimited?: boolean;
          signature?: string;
          balanceSol?: number;
          error?: string;
        };

        if (payload.ok && payload.signature) {
          setAirdropState({
            status: "funded",
            message: "Devnet airdrop confirmed (+1.0 SOL).",
            signature: payload.signature,
          });
          if (typeof payload.balanceSol === "number") {
            setActiveBalanceSol(payload.balanceSol);
          } else {
            const lamports = await rpc.getBalance(kp.publicKey, "confirmed").catch(() => 0);
            setActiveBalanceSol(lamports / LAMPORTS_PER_SOL);
          }
          setExplorerRefreshNonce((n) => n + 1);
          return;
        }

        if (payload.rateLimited) {
          setAirdropState({
            status: "rate_limited",
            message:
              "Public Devnet RPC faucet unavailable (410/429). Offline Ed25519 settlement proofs remain instant, or fund via faucet.solana.com.",
            signature: null,
          });
          return;
        }

        setAirdropState({
          status: "error",
          message: payload.error ?? "Devnet airdrop request did not succeed.",
          signature: null,
        });
      } catch (error) {
        setAirdropState({
          status: "error",
          message: error instanceof Error ? error.message : "Network error while requesting airdrop.",
          signature: null,
        });
      }
    },
    [burnerKeypair, rpc]
  );

  const persistKeypair = useCallback((kp: Keypair) => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(BURNER_STORAGE_KEY, bs58.encode(kp.secretKey));
    }
    setBurnerKeypair(kp);
    setBurnerMode(true);
  }, []);

  const activateBurnerWallet = useCallback(async (): Promise<Keypair> => {
    if (burnerKeypair) {
      setBurnerMode(true);
      const lamports = await rpc.getBalance(burnerKeypair.publicKey, "confirmed").catch(() => 0);
      setActiveBalanceSol(lamports / LAMPORTS_PER_SOL);
      if (lamports === 0 && airdropState.status === "idle") {
        void requestBurnerAirdrop(burnerKeypair);
      }
      return burnerKeypair;
    }

    const fresh = Keypair.generate();
    persistKeypair(fresh);
    setActiveBalanceSol(0);
    void requestBurnerAirdrop(fresh);
    return fresh;
  }, [airdropState.status, burnerKeypair, persistKeypair, requestBurnerAirdrop, rpc]);

  const rotateBurnerWallet = useCallback(async (): Promise<Keypair> => {
    const fresh = Keypair.generate();
    persistKeypair(fresh);
    setActiveBalanceSol(0);
    void requestBurnerAirdrop(fresh);
    return fresh;
  }, [persistKeypair, requestBurnerAirdrop]);

  const importBurnerSecret = useCallback(
    async (secretInput: string) => {
      const imported = parseSecretKeyInput(secretInput);
      persistKeypair(imported);
      setAirdropState({
        status: "idle",
        message: "Loaded Devnet test keypair into sessionStorage.",
        signature: null,
      });
      const lamports = await rpc.getBalance(imported.publicKey, "confirmed").catch(() => 0);
      setActiveBalanceSol(lamports / LAMPORTS_PER_SOL);
    },
    [persistKeypair, rpc]
  );

  const loadPresetDemoKey = useCallback(async () => {
    const preset = process.env.NEXT_PUBLIC_DEVNET_DEMO_SECRET_KEY?.trim();
    if (!preset) {
      throw new Error("NEXT_PUBLIC_DEVNET_DEMO_SECRET_KEY is not configured in .env.local.");
    }
    await importBurnerSecret(preset);
  }, [importBurnerSecret]);

  const exitBurnerMode = useCallback(() => {
    setBurnerMode(false);
  }, []);

  const addLocalReceipt = useCallback((receipt: LocalSplitReceipt) => {
    setLocalReceipts((prev) => [receipt, ...prev.filter((r) => r.id !== receipt.id)].slice(0, 6));
  }, []);

  const notifyTxBroadcast = useCallback((signature: string, signerAddress: string) => {
    setLastBroadcastSignature(signature);
    setExplorerAddress(signerAddress);
    setExplorerRefreshNonce((n) => n + 1);
  }, []);

  const value = useMemo<TerminalContextValue>(
    () => ({
      rpc,
      telemetry,
      nodeStatuses,
      telemetryError,
      isProbingTelemetry,
      refreshTelemetry,
      burnerKeypair,
      burnerMode,
      airdropState,
      hasPresetDemoKey,
      activateBurnerWallet,
      rotateBurnerWallet,
      loadPresetDemoKey,
      importBurnerSecret,
      requestBurnerAirdrop,
      exitBurnerMode,
      activeSignerType,
      activePublicKey,
      activeBalanceSol,
      isLoadingBalance,
      refreshBalance,
      localReceipts,
      addLocalReceipt,
      lastBroadcastSignature,
      explorerAddress,
      setExplorerAddress,
      explorerRefreshNonce,
      notifyTxBroadcast,
    }),
    [
      rpc,
      telemetry,
      nodeStatuses,
      telemetryError,
      isProbingTelemetry,
      refreshTelemetry,
      burnerKeypair,
      burnerMode,
      airdropState,
      hasPresetDemoKey,
      activateBurnerWallet,
      rotateBurnerWallet,
      loadPresetDemoKey,
      importBurnerSecret,
      requestBurnerAirdrop,
      exitBurnerMode,
      activeSignerType,
      activePublicKey,
      activeBalanceSol,
      isLoadingBalance,
      refreshBalance,
      localReceipts,
      addLocalReceipt,
      lastBroadcastSignature,
      explorerAddress,
      explorerRefreshNonce,
      notifyTxBroadcast,
    ]
  );

  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

export function useTerminal(): TerminalContextValue {
  const ctx = useContext(TerminalContext);
  if (!ctx) {
    throw new Error("useTerminal must be used inside SolanaProviders");
  }
  return ctx;
}

export function SolanaProviders({ children }: { children: React.ReactNode }) {
  const rpc = useMemo(() => getSharedDevnetRpc(), []);
  const endpoint = rpc.activeEndpoint;

  // Wallet Standard auto-discovers Phantom, Backpack, Solflare without legacy bloat.
  const wallets = useMemo(() => [], []);

  return (
    <ConnectionProvider
      endpoint={endpoint}
      config={{ commitment: "confirmed", disableRetryOnRateLimit: true }}
    >
      <WalletProvider wallets={wallets} autoConnect={false}>
        <WalletModalProvider>
          <TerminalStateProvider>{children}</TerminalStateProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
