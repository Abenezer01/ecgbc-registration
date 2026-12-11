import axios from "axios";
import AppError from "../../../shared/errors/app.error";

// Import the internal parser entry to avoid pdf-parse's debug self-test file read on package root import.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require("pdf-parse/lib/pdf-parse") as (
  dataBuffer: Buffer
) => Promise<{ text: string }>;

const CBE_RECEIPT_BASE_URL = "https://apps.cbe.com.et:100/";

export interface ParsedCbeReceipt {
  payerName: string | null;
  payerAccountNo: string | null;
  creditedPartyName: string | null;
  creditedPartyAccountNo: string | null;
  paymentDate: string | null;
  receiptNo: string | null;
  amount: number;
  totalPaid: number;
  serviceFee: number;
  transactionStatus: string;
  bankName: string;
  rawText: string;
}

export class CbeReceiptNotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404);
    this.name = "CbeReceiptNotFoundError";
  }
}

export class CbeGatewayUnavailableError extends AppError {
  constructor(message: string, statusCode = 502) {
    super(message, statusCode);
    this.name = "CbeGatewayUnavailableError";
  }
}

function parseCbeAmount(val: string | undefined): number {
  if (!val) return 0;
  return parseFloat(val.replace(/,/g, "").replace(/[^\d.]/g, "")) || 0;
}

/**
 * Matches a masked bank account (e.g. `1****1312` or `****1312`) against a configured full account number.
 */
export function doesMaskedAccountMatch(
  maskedOrFullAccount?: string | null,
  configuredAccount?: string | null
): boolean {
  const incoming = (maskedOrFullAccount || "").replace(/\s+/g, "");
  const configured = (configuredAccount || "").replace(/\D/g, "");
  if (!incoming || !configured) return false;

  const digitsOnly = incoming.replace(/\D/g, "");
  if (!incoming.includes("*") && digitsOnly.length >= 6) {
    return digitsOnly === configured || configured.endsWith(digitsOnly);
  }

  const maskMatch = incoming.match(/^(\d*)\*+(\d+)$/);
  if (!maskMatch) return false;

  const prefix = maskMatch[1] || "";
  const tail = maskMatch[2] || "";
  if (tail.length < 4) return false;

  return (
    configured.length >= prefix.length + tail.length &&
    configured.endsWith(tail) &&
    (!prefix || configured.startsWith(prefix))
  );
}

/**
 * Extracts structured receipt fields from text decoded from an official CBE PDF receipt.
 * Handles both inline (`LabelValue`) and newline-separated label/value layouts.
 */
export function parseCbeReceiptText(text: string): ParsedCbeReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const txSectionIdx = lines.findIndex((line) =>
    /Payment\s*\/\s*Transaction\s*Information/i.test(line)
  );
  const txLines = txSectionIdx >= 0 ? lines.slice(txSectionIdx + 1) : lines;

  const readField = (
    section: string[],
    labelPattern: RegExp
  ): { value: string | null; index: number } => {
    for (let i = 0; i < section.length; i++) {
      const match = section[i].match(labelPattern);
      if (match) {
        const inline = (match[1] || "").trim();
        if (inline) return { value: inline, index: i };
        const nextLine = (section[i + 1] || "").trim();
        if (nextLine) return { value: nextLine, index: i + 1 };
        return { value: null, index: i };
      }
    }
    return { value: null, index: -1 };
  };

  const readFollowingAccount = (
    section: string[],
    startIdx: number
  ): string | null => {
    if (startIdx < 0) return null;
    for (let i = startIdx + 1; i <= Math.min(startIdx + 2, section.length - 1); i++) {
      const m = section[i].match(/^Account\s*:?\s*([0-9*]+)$/i);
      if (m) return m[1].trim();
    }
    return null;
  };

  const payer = readField(txLines, /^Payer\s*:?\s*(.*)$/i);
  const payerAccountNo = readFollowingAccount(txLines, payer.index);

  const receiver = readField(txLines, /^Receiver\s*:?\s*(.*)$/i);
  const creditedPartyAccountNo = readFollowingAccount(txLines, receiver.index);

  const paymentDate = readField(
    txLines,
    /^Payment Date\s*&\s*Time\s*:?\s*(.*)$/i
  ).value;

  const referenceFromTx = readField(
    txLines,
    /^Reference No\.\s*(?:\(VAT Invoice No\))?\s*:?\s*([A-Z0-9]+)$/i
  ).value;
  const vatReceiptNo = lines.find((line) => /^FT[A-Z0-9]{8,}$/i.test(line)) || null;
  const receiptNo = (referenceFromTx || vatReceiptNo)?.toUpperCase() || null;

  const transferredRaw = readField(
    txLines,
    /^(?:Transferred|Transfered)\s+Amount\s*:?\s*(.*)$/i
  ).value;
  const serviceFeeRaw = readField(
    txLines,
    /^(?:Commission or Service Charge|Service Charge)\s*:?\s*(.*)$/i
  ).value;
  const totalDebitedRaw = readField(
    txLines,
    /^Total amount debited\D*(.*)$/i
  ).value;

  const amount = parseCbeAmount(transferredRaw || undefined);
  const serviceFee = parseCbeAmount(serviceFeeRaw || undefined);
  const totalPaid = parseCbeAmount(totalDebitedRaw || undefined) || amount;

  return {
    payerName: payer.value,
    payerAccountNo,
    creditedPartyName: receiver.value,
    creditedPartyAccountNo,
    paymentDate,
    receiptNo,
    amount,
    totalPaid,
    serviceFee,
    transactionStatus: amount > 0 ? "Completed" : "Unknown",
    bankName: "Commercial Bank of Ethiopia",
    rawText: text,
  };
}

/**
 * Resolves the direct CBE PDF receipt URL from either an FT reference + 8-digit account suffix
 * or an existing `apps.cbe.com.et` link.
 */
export function buildCbeDirectReceiptUrl(
  reference: string,
  suffix?: string
): string | null {
  const trimmed = reference.trim();
  if (/^https?:\/\/apps\.cbe\.com\.et(?::\d+)?\/\?id=/i.test(trimmed)) {
    return trimmed;
  }

  const cleanRef = trimmed.toUpperCase();
  const suffixDigits = (suffix || "").replace(/\D/g, "").slice(-8);
  if (/^FT[A-Z0-9]{10,}$/i.test(cleanRef) && suffixDigits.length === 8) {
    return `${CBE_RECEIPT_BASE_URL}?id=${encodeURIComponent(cleanRef + suffixDigits)}`;
  }

  return null;
}

/**
 * Directly fetches and parses a CBE PDF receipt without external scraping credits or Puppeteer.
 */
export async function verifyCbeDirect(
  reference: string,
  suffix?: string
) {
  const cleanSuffix = (suffix || "").replace(/\D/g, "").slice(-8);
  const url = buildCbeDirectReceiptUrl(reference, cleanSuffix);
  if (!url) {
    throw new CbeReceiptNotFoundError(
      "A valid CBE FT reference and 8-digit receiving account suffix are required."
    );
  }

  let response: { status: number; headers: Record<string, any>; data: ArrayBuffer };
  try {
    response = await axios.get<ArrayBuffer>(url, {
      responseType: "arraybuffer",
      timeout: 10000,
      validateStatus: () => true,
      headers: {
        "User-Agent": "ECGBC-PaymentVerifier/1.0",
        Accept: "application/pdf,text/html;q=0.9,*/*;q=0.8",
      },
    });
  } catch (err: any) {
    throw new CbeGatewayUnavailableError(
      `Could not connect to CBE receipt portal: ${err?.message || "Network error"}`
    );
  }

  const buf = Buffer.from(response.data);
  const contentType = String(response.headers?.["content-type"] || "").toLowerCase();
  const isPdf = contentType.includes("pdf") || buf.subarray(0, 5).toString("latin1") === "%PDF-";

  if (response.status === 404 || (response.status < 500 && !isPdf)) {
    const suffixHint = cleanSuffix ? ` (checked suffix ...${cleanSuffix})` : "";
    throw new CbeReceiptNotFoundError(
      `No CBE receipt PDF was found on the bank portal for this FT reference${suffixHint}. Verify the reference code for typos, or upload the bank receipt if it was a branch deposit or paid to another account.`
    );
  }

  if (response.status >= 500 || !isPdf) {
    throw new CbeGatewayUnavailableError(
      `CBE receipt portal returned HTTP ${response.status}`,
      502
    );
  }

  let parsed: ParsedCbeReceipt;
  try {
    const pdfData = await pdfParse(buf);
    parsed = parseCbeReceiptText(pdfData.text || "");
  } catch (err: any) {
    throw new CbeGatewayUnavailableError(
      `Failed to parse CBE receipt PDF: ${err?.message || "Invalid PDF"}`
    );
  }

  if (!parsed.amount || !parsed.receiptNo) {
    throw new CbeGatewayUnavailableError(
      "CBE receipt PDF did not contain an extractable amount or reference number."
    );
  }

  return {
    payerName: parsed.payerName,
    receiptNo: parsed.receiptNo,
    paymentDate: parsed.paymentDate,
    transactionStatus: parsed.transactionStatus,
    amount: parsed.amount,
    totalPaid: parsed.totalPaid,
    serviceFee: parsed.serviceFee,
    creditedPartyName: parsed.creditedPartyName,
    creditedPartyAccountNo: parsed.creditedPartyAccountNo,
    bankName: parsed.bankName,
    provider: "cbe-direct",
    raw: {
      payerName: parsed.payerName,
      payerAccountNo: parsed.payerAccountNo,
      receiverName: parsed.creditedPartyName,
      receiverAccount: parsed.creditedPartyAccountNo,
      paymentDate: parsed.paymentDate,
      referenceNumber: parsed.receiptNo,
      amount: parsed.amount,
      totalAmount: parsed.totalPaid,
      serviceFee: parsed.serviceFee,
    },
  };
}
