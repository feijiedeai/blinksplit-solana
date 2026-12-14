import { Buffer } from "buffer";
import {
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  computeDevnetSettlementSol,
  DEFAULT_BLINKSPLIT_TREASURY,
  FIAT_METADATA,
  formatFiatAmount,
  formatTokenShare,
  formatUnitPrice,
  normalizeFiat,
  normalizeTokenId,
  SupportedFiat,
  SupportedTokenId,
  TokenQuote,
} from "@/lib/blinksplit-types";
import {
  DEFAULT_COMPUTE_UNIT_LIMIT,
  DEFAULT_PRIORITY_FEE_MICRO_LAMPORTS,
  MEMO_PROGRAM_ID,
} from "@/lib/solana-tx";

export const SOLANA_DEVNET_CAIP2 = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";

export const ACTIONS_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "X-Action-Version": "2.2",
  "X-Blockchain-Ids": SOLANA_DEVNET_CAIP2,
};

export interface SplitActionParams {
  title: string;
  fiat: SupportedFiat;
  total: number;
  ways: number;
  token: SupportedTokenId;
  recipient: string;
}

export function sanitizeSplitTitle(raw?: string | null): string {
  const cleaned = (raw ?? "Team Dinner")
    .replace(/[|\r\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Team Dinner";
  return cleaned.slice(0, 48);
}

export function parseSplitSearchParams(searchParams: URLSearchParams): SplitActionParams {
  const title = sanitizeSplitTitle(searchParams.get("title"));
  const fiat = normalizeFiat(searchParams.get("fiat"));

  const rawTotal = Number(searchParams.get("total") ?? "90");
  const total =
    Number.isFinite(rawTotal) && rawTotal > 0 ? Math.min(rawTotal, 100_000) : 90;

  const rawWays = Math.round(Number(searchParams.get("ways") ?? "3"));
  const ways =
    Number.isFinite(rawWays) && rawWays >= 1 ? Math.min(rawWays, 10) : 3;

  const token = normalizeTokenId(searchParams.get("token"));

  const candidateRecipient = searchParams.get("recipient")?.trim();
  let recipient = DEFAULT_BLINKSPLIT_TREASURY;
  if (candidateRecipient) {
    try {
      recipient = new PublicKey(candidateRecipient).toBase58();
    } catch {
      recipient = DEFAULT_BLINKSPLIT_TREASURY;
    }
  }

  return { title, fiat, total, ways, token, recipient };
}

export function buildSplitQueryString(params: SplitActionParams): string {
  const qs = new URLSearchParams({
    title: params.title,
    fiat: params.fiat,
    total: String(Number(params.total.toFixed(2))),
    ways: String(params.ways),
    token: params.token,
    recipient: params.recipient,
  });
  return qs.toString();
}

export function generateSplitId(title: string, nowMs = Date.now()): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 6) || "split";
  const timeHex = (nowMs % 16_777_215).toString(36).padStart(5, "0");
  return `${slug}-${timeHex}`;
}

export interface BuildBlinkSplitTxInput {
  splitId: string;
  params: SplitActionParams;
  feePayer: PublicKey;
  recipient: PublicKey;
  recentBlockhash: string;
  selectedQuote: TokenQuote;
  solQuote: TokenQuote;
}

export interface BuiltBlinkSplitTx {
  transaction: Transaction;
  serializedBase64: string;
  byteLength: number;
  instructionCount: number;
  memo: string;
  shareFiat: number;
  shareTokenAmount: number;
  shareSolEquivalent: number;
  devnetSettlementSol: number;
  devnetSettlementLamports: number;
}

export function buildBlinkSplitTransaction(input: BuildBlinkSplitTxInput): BuiltBlinkSplitTx {
  const {
    splitId,
    params,
    feePayer,
    recipient,
    recentBlockhash,
    selectedQuote,
    solQuote,
  } = input;

  const shareFiat = Number((params.total / params.ways).toFixed(2));
  const shareTokenAmount =
    selectedQuote.currentPrice > 0 ? shareFiat / selectedQuote.currentPrice : 0;
  const shareSolEquivalent =
    solQuote.currentPrice > 0 ? shareFiat / solQuote.currentPrice : 0;

  const devnetSettlementSol = computeDevnetSettlementSol(shareSolEquivalent);
  const devnetSettlementLamports = Math.round(devnetSettlementSol * LAMPORTS_PER_SOL);

  const fiatUpper = params.fiat.toUpperCase();
  const formattedRate = formatUnitPrice(selectedQuote.currentPrice, params.fiat).replace(
    /[^0-9.,A-Za-z$€£]/g,
    ""
  );
  const formattedShare = formatTokenShare(shareTokenAmount, params.token).replace(/,/g, "");

  const memo = [
    "blinksplit:v1",
    `id=${splitId}`,
    `title=${params.title}`,
    `fiat=${shareFiat.toFixed(2)}${fiatUpper}`,
    `cg_rate=${formattedRate}/${selectedQuote.symbol}`,
    `share=${formattedShare}${selectedQuote.symbol}`,
    `devnet_sol=${devnetSettlementSol.toFixed(4)}`,
    `shield=${selectedQuote.volatilityShield.level}`,
  ].join("|");

  const memoBuffer = Buffer.from(new TextEncoder().encode(memo));
  if (memoBuffer.length > 566) {
    throw new Error("BlinkSplit memo payload exceeds 566-byte safety ceiling.");
  }

  const instructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: DEFAULT_COMPUTE_UNIT_LIMIT + 20_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: DEFAULT_PRIORITY_FEE_MICRO_LAMPORTS,
    }),
    SystemProgram.transfer({
      fromPubkey: feePayer,
      toPubkey: recipient,
      lamports: devnetSettlementLamports,
    }),
    new TransactionInstruction({
      keys: [{ pubkey: feePayer, isSigner: true, isWritable: true }],
      programId: MEMO_PROGRAM_ID,
      data: memoBuffer,
    }),
  ];

  const transaction = new Transaction({
    feePayer,
    recentBlockhash,
  });
  transaction.add(...instructions);

  const rawBytes = transaction.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  return {
    transaction,
    serializedBase64: Buffer.from(rawBytes).toString("base64"),
    byteLength: rawBytes.byteLength,
    instructionCount: instructions.length,
    memo,
    shareFiat,
    shareTokenAmount,
    shareSolEquivalent,
    devnetSettlementSol,
    devnetSettlementLamports,
  };
}

export function formatActionSummaryMessage(
  params: SplitActionParams,
  selectedQuote: TokenQuote,
  shareFiat: number,
  shareTokenAmount: number,
  devnetSettlementSol: number
): string {
  const fiatStr = formatFiatAmount(shareFiat, params.fiat);
  const tokenStr = `${formatTokenShare(shareTokenAmount, params.token)} ${selectedQuote.symbol}`;
  const fiatCode = FIAT_METADATA[params.fiat].label;
  return `BlinkSplit "${params.title}": locked ${fiatStr} ${fiatCode} = ${tokenStr} via CoinGecko API. Devnet micro-settlement: ${devnetSettlementSol.toFixed(4)} SOL (full fiat rate archived in SPL Memo).`;
}
