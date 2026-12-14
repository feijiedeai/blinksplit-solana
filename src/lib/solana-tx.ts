import { Buffer } from "buffer";
import {
  ComputeBudgetProgram,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import bs58 from "bs58";

export const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

export const DEFAULT_PRIORITY_FEE_MICRO_LAMPORTS = 25_000;
export const DEFAULT_COMPUTE_UNIT_LIMIT = 100_000;
export const MICRO_TRANSFER_SOL = 0.0001;
export const MICRO_TRANSFER_LAMPORTS = Math.round(MICRO_TRANSFER_SOL * LAMPORTS_PER_SOL);

export interface AuditProofTxParams {
  feePayer: PublicKey;
  recentBlockhash: string;
  memoText: string;
  priorityFeeMicroLamports?: number;
  computeUnitLimit?: number;
  includeMicroTransfer?: boolean;
  microTransferLamports?: number;
  microTransferRecipient?: PublicKey;
}

export interface BuiltAuditProofTx {
  transaction: Transaction;
  summary: {
    instructionCount: number;
    programIds: string[];
    memoBytes: number;
    priorityFeeMicroLamports: number;
    computeUnitLimit: number;
    microTransferLamports: number;
  };
}

export interface SerializedTxInspection {
  serialized: Uint8Array;
  byteLength: number;
  signatureBase58: string | null;
  isSigned: boolean;
  hexPreview: string;
}

export function getSolscanTxUrl(signature: string): string {
  return `https://solscan.io/tx/${signature}?cluster=devnet`;
}

export function getSolscanAccountUrl(address: string): string {
  return `https://solscan.io/account/${address}?cluster=devnet`;
}

export function shortenBase58(value: string, head = 6, tail = 6): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function buildAuditProofTransaction(params: AuditProofTxParams): BuiltAuditProofTx {
  const {
    feePayer,
    recentBlockhash,
    memoText,
    priorityFeeMicroLamports = DEFAULT_PRIORITY_FEE_MICRO_LAMPORTS,
    computeUnitLimit = DEFAULT_COMPUTE_UNIT_LIMIT,
    includeMicroTransfer = false,
    microTransferLamports = MICRO_TRANSFER_LAMPORTS,
    microTransferRecipient,
  } = params;

  const trimmedMemo = memoText.trim();
  if (!trimmedMemo) {
    throw new Error("Audit memo payload cannot be empty.");
  }

  const memoBuffer = Buffer.from(new TextEncoder().encode(trimmedMemo));
  if (memoBuffer.length > 566) {
    throw new Error("Audit memo payload exceeds safe single-transaction byte limit (566 bytes).");
  }

  const instructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnitLimit }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports }),
  ];

  const effectiveMicroLamports = includeMicroTransfer ? microTransferLamports : 0;
  if (includeMicroTransfer && effectiveMicroLamports > 0) {
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: feePayer,
        toPubkey: microTransferRecipient ?? feePayer,
        lamports: effectiveMicroLamports,
      })
    );
  }

  instructions.push(
    new TransactionInstruction({
      keys: [{ pubkey: feePayer, isSigner: true, isWritable: true }],
      programId: MEMO_PROGRAM_ID,
      data: memoBuffer,
    })
  );

  const transaction = new Transaction({
    feePayer,
    recentBlockhash,
  });
  transaction.add(...instructions);

  return {
    transaction,
    summary: {
      instructionCount: instructions.length,
      programIds: instructions.map((ix) => ix.programId.toBase58()),
      memoBytes: memoBuffer.length,
      priorityFeeMicroLamports,
      computeUnitLimit,
      microTransferLamports: effectiveMicroLamports,
    },
  };
}

export function serializeAndInspectTransaction(
  transaction: Transaction,
  signers?: Keypair[]
): SerializedTxInspection {
  let isSigned = false;
  let signatureBase58: string | null = null;

  if (signers && signers.length > 0) {
    transaction.sign(...signers);
    isSigned = true;
    const primarySig = transaction.signatures[0]?.signature;
    if (primarySig) {
      signatureBase58 = bs58.encode(primarySig);
    }
  }

  const raw = isSigned
    ? transaction.serialize()
    : transaction.serialize({ requireAllSignatures: false, verifySignatures: false });

  const bytes = new Uint8Array(raw);
  const hexPreview = Array.from(bytes.slice(0, 24))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return {
    serialized: bytes,
    byteLength: bytes.byteLength,
    signatureBase58,
    isSigned,
    hexPreview,
  };
}

export function parseSecretKeyInput(secretInput: string): Keypair {
  const trimmed = secretInput.trim();
  if (!trimmed) {
    throw new Error("Secret key input is empty.");
  }

  if (trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed) as number[];
    if (!Array.isArray(parsed) || parsed.length !== 64) {
      throw new Error("JSON secret key must be a 64-byte integer array.");
    }
    return Keypair.fromSecretKey(Uint8Array.from(parsed));
  }

  const decoded = bs58.decode(trimmed);
  if (decoded.length !== 64) {
    throw new Error("Base58 secret key must decode to 64 bytes.");
  }
  return Keypair.fromSecretKey(decoded);
}
