import { describe, expect, it } from "vitest";
import {
  ComputeBudgetProgram,
  Keypair,
  Transaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { FallbackConnection } from "@/lib/solana-rpc";
import {
  buildAuditProofTransaction,
  MEMO_PROGRAM_ID,
  parseSecretKeyInput,
  serializeAndInspectTransaction,
} from "@/lib/solana-tx";

describe("Solana Devnet RPC & Offline Audit Transaction Suite", () => {
  const rpc = new FallbackConnection({
    commitment: "confirmed",
    maxRetries: 3,
    timeoutMs: 12000,
  });

  it("connects to real Solana Devnet RPC and probes live slot & latency", async () => {
    const telemetry = await rpc.probeSlotAndLatency("confirmed");

    expect(telemetry.slot).toBeGreaterThan(300_000_000);
    expect(telemetry.latencyMs).toBeGreaterThan(0);
    expect(telemetry.endpoint).toMatch(/^https:\/\//);
  });

  it("generates a valid ephemeral Judge Burner Keypair and round-trips base58 secret key", () => {
    const burner = Keypair.generate();

    expect(burner.publicKey.toBytes().length).toBe(32);
    expect(burner.secretKey.length).toBe(64);

    const encodedSecret = bs58.encode(burner.secretKey);
    const restored = parseSecretKeyInput(encodedSecret);
    expect(restored.publicKey.toBase58()).toBe(burner.publicKey.toBase58());
  });

  it("fetches a real Devnet blockhash, builds ComputeBudget + SPL Memo tx, signs offline, and validates serialized bytes", async () => {
    const signer = Keypair.generate();
    const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash("confirmed");

    expect(typeof blockhash).toBe("string");
    expect(blockhash.length).toBeGreaterThanOrEqual(32);
    expect(lastValidBlockHeight).toBeGreaterThan(0);

    const memoPayload = `superteam:devnet:proof|signer=${signer.publicKey.toBase58().slice(0, 8)}|ts=${Date.now()}`;
    const built = buildAuditProofTransaction({
      feePayer: signer.publicKey,
      recentBlockhash: blockhash,
      memoText: memoPayload,
      priorityFeeMicroLamports: 25_000,
      includeMicroTransfer: true,
    });

    expect(built.summary.instructionCount).toBe(4);
    expect(built.summary.programIds).toContain(ComputeBudgetProgram.programId.toBase58());
    expect(built.summary.programIds).toContain(MEMO_PROGRAM_ID.toBase58());

    const inspected = serializeAndInspectTransaction(built.transaction, [signer]);

    expect(inspected.isSigned).toBe(true);
    expect(inspected.signatureBase58).toBeTruthy();
    expect(inspected.byteLength).toBeGreaterThan(150);
    expect(inspected.byteLength).toBeLessThanOrEqual(1232);

    // Deserialize and assert wire-level fidelity
    const decoded = Transaction.from(inspected.serialized);
    expect(decoded.verifySignatures()).toBe(true);
    expect(decoded.recentBlockhash).toBe(blockhash);

    const memoIx = decoded.instructions.find((ix) =>
      ix.programId.equals(MEMO_PROGRAM_ID)
    );
    expect(memoIx).toBeDefined();
    expect(new TextDecoder().decode(memoIx!.data)).toBe(memoPayload);
  });

  it("automatically fails over to healthy Devnet RPC when primary endpoint fails", async () => {
    const failoverRpc = new FallbackConnection({
      endpoints: [
        "http://127.0.0.1:1",
        "https://api.devnet.solana.com",
      ],
      maxRetries: 4,
      baseBackoffMs: 100,
      timeoutMs: 12000,
    });

    const slot = await failoverRpc.getSlot("confirmed");
    expect(slot).toBeGreaterThan(300_000_000);
    expect(failoverRpc.failoverCount).toBeGreaterThanOrEqual(1);
    expect(failoverRpc.activeEndpoint).toBe("https://api.devnet.solana.com");
  });
});
