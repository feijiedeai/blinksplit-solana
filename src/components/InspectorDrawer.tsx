"use client";

import React from "react";
import { Binary, Code2, ShieldCheck, X } from "lucide-react";

export interface WireTxInspectionData {
  splitId: string;
  blockhash: string;
  lastValidBlockHeight: number;
  instructionCount: number;
  programIds: string[];
  byteLength: number;
  feePayer: string;
  recipient: string;
  devnetSettlementSol: number;
  memo: string;
  serializedBase64Preview: string;
}

interface InspectorDrawerProps {
  open: boolean;
  activeTab: "action" | "wire";
  onTabChange: (tab: "action" | "wire") => void;
  onClose: () => void;
  actionJson: Record<string, unknown> | null;
  actionEndpointUrl: string;
  wireTx: WireTxInspectionData | null;
  isLoadingAction: boolean;
  isLoadingWire: boolean;
  onRequestWireInspect: () => void;
  onRequestActionPreview: () => void;
}

export function InspectorDrawer({
  open,
  activeTab,
  onTabChange,
  onClose,
  actionJson,
  actionEndpointUrl,
  wireTx,
  isLoadingAction,
  isLoadingWire,
  onRequestWireInspect,
  onRequestActionPreview,
}: InspectorDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Solana Blink Protocol and Wire Transaction Inspector"
      data-testid="blink-inspector-drawer"
      className="fixed bottom-9 right-4 top-[68px] z-30 flex w-[476px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl border border-[#00D1FF]/40 bg-[#0B1220]/98 p-4 shadow-[0_24px_70px_rgba(0,0,0,0.88)] backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#00D1FF]/15 text-[#00D1FF]">
            {activeTab === "action" ? (
              <Code2 className="h-4 w-4" />
            ) : (
              <Binary className="h-4 w-4" />
            )}
          </div>
          <div>
            <h3 className="text-[13.5px] font-bold text-white">
              Solana Actions &amp; Wire Tx Inspector
            </h3>
            <p className="text-[10.5px] text-slate-400">
              Live server response from /api/actions/split (Spec v2.2)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector drawer"
          className="rounded-lg border border-slate-700/80 bg-slate-900 p-1.5 text-slate-400 hover:border-slate-500 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#070B14] p-1">
        <button
          type="button"
          data-testid="inspector-tab-action"
          onClick={() => {
            onTabChange("action");
            if (!actionJson) onRequestActionPreview();
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11.5px] font-semibold transition-all ${
            activeTab === "action"
              ? "bg-[#00D1FF]/20 text-[#7dd3fc]"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          Action GET JSON
        </button>
        <button
          type="button"
          data-testid="inspector-tab-wire"
          onClick={() => {
            onTabChange("wire");
            if (!wireTx) onRequestWireInspect();
          }}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11.5px] font-semibold transition-all ${
            activeTab === "wire"
              ? "bg-[#14F195]/20 text-[#14F195]"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Binary className="h-3.5 w-3.5" />
          Blink Wire Tx Bytes
        </button>
      </div>

      {/* Content */}
      <div className="terminal-scroll mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        {activeTab === "action" ? (
          <>
            <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <span>GET Endpoint</span>
                <span className="text-[#14F195]">CORS · Actions v2.2</span>
              </div>
              <p className="mt-1 break-all font-mono text-[10.5px] text-[#7dd3fc]">
                {actionEndpointUrl}
              </p>
            </div>

            {isLoadingAction ? (
              <div className="flex flex-1 items-center justify-center text-[12px] text-slate-400">
                Fetching live Solana Action JSON…
              </div>
            ) : actionJson ? (
              <pre
                data-testid="action-json-output"
                className="terminal-scroll flex-1 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-slate-800 bg-[#060911] p-3 font-mono text-[10.5px] leading-relaxed text-emerald-200"
              >
                {JSON.stringify(actionJson, null, 2)}
              </pre>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-[#060911] p-4 text-center text-[12px] text-slate-400">
                Click Preview Action JSON to load live response.
              </div>
            )}
          </>
        ) : (
          <>
            {isLoadingWire ? (
              <div className="flex flex-1 items-center justify-center text-[12px] text-slate-400">
                Fetching live Devnet Blockhash &amp; building transaction…
              </div>
            ) : wireTx ? (
              <div data-testid="wire-tx-output" className="flex flex-col gap-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Wire Size</div>
                    <div className="mt-0.5 font-mono text-[13px] font-bold text-[#14F195]">
                      {wireTx.byteLength} / 1232 B
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Instructions</div>
                    <div className="mt-0.5 font-mono text-[13px] font-bold text-[#7dd3fc]">
                      {wireTx.instructionCount} Compiled
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
                    <div className="text-[10px] uppercase text-slate-400">Devnet Cap</div>
                    <div className="mt-0.5 font-mono text-[13px] font-bold text-white">
                      {wireTx.devnetSettlementSol.toFixed(4)} SOL
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Real Solana Devnet Blockhash
                  </div>
                  <div className="mt-1 break-all font-mono text-[11px] font-semibold text-white">
                    {wireTx.blockhash}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    Last Valid Block Height: {wireTx.lastValidBlockHeight.toLocaleString("en-US")}
                  </div>
                </div>

                <div className="rounded-xl border border-[#14F195]/30 bg-[#14F195]/[0.06] p-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#14F195]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    SPL Memo Locked-FX Snapshot
                  </div>
                  <div className="mt-1 break-all font-mono text-[10.5px] text-emerald-100">
                    {wireTx.memo}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#070B14] p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Instruction Program Pipeline
                  </div>
                  <ol className="mt-1.5 space-y-1 font-mono text-[10px] text-slate-300">
                    {wireTx.programIds.map((pid, idx) => (
                      <li key={`${pid}-${idx}`} className="flex items-center gap-2">
                        <span className="text-slate-500">#{idx + 1}</span>
                        <span className="truncate">{pid}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#060911] p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Serialized Base64 Wire Payload (Preview)
                  </div>
                  <div className="mt-1 break-all font-mono text-[10px] text-slate-400">
                    {wireTx.serializedBase64Preview}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-[#060911] p-4 text-center text-[12px] text-slate-400">
                Click Inspect Blink Tx Bytes to build and deserialize a live Solana Devnet transaction.
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
