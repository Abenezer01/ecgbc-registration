import axios from 'axios';
import AppError from '../../../shared/errors/app.error';
import prisma from '../../../config/db.config';
import {
  buildCbeDirectReceiptUrl,
  CbeGatewayUnavailableError,
  CbeReceiptNotFoundError,
  doesMaskedAccountMatch,
  verifyCbeDirect,
} from './cbe-direct.verifier';

const VERITAS_API_URL = 'https://verifyapi.leulzenebe.pro/verify';
const LINKS_DEFAULT_API_URL = 'https://links.et/api/verify';
const TELEBIRR_VALUE = 'payment_telebirr';
const CBE_VALUE = 'payment_cbe';

const LINKS_BANK_CODE_MAP: Record<string, string> = {
  payment_cbe: 'cbe',
  payment_telebirr: 'telebirr',
  payment_dashen: 'dashen',
  payment_awash: 'awash',
  payment_berhan: 'berhan',
  payment_abyssinia: 'boa',
  payment_wegagen: 'wegagen',
  payment_nib: 'nib',
  payment_united: 'hibret',
  payment_bunna: 'bunna',
  payment_zemen: 'zemen',
  payment_cbebirr: 'cbebirr',
  payment_mpesa: 'mpesa',
};

export interface VerifyPaymentPayload {
  reference: string;
  suffix?: string;
  paymentMethodId?: string;
  phoneNumber?: string;
}

export interface NormalizedGatewayVerifyInput {
  reference: string;
  rawSuffix?: string;
  methodValue?: string | null;
  cbeAccountNumber?: string | null;
  phoneNumber?: string;
}

export interface NormalizedVerificationResult {
  payerName: string | null;
  receiptNo: string | null;
  paymentDate: string | null;
  transactionStatus: string | null;
  amount: number;
  totalPaid: number;
  serviceFee: number;
  creditedPartyName: string | null;
  creditedPartyAccountNo: string | null;
  bankName: string | null;
  provider?: string;
  raw: any;
}

function parseAmount(val: string | number | undefined): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === 'number') return val;
  return parseFloat(String(val).replace(/,/g, '').replace(/[^\d.]/g, '')) || 0;
}

function normalizeExternalVerificationOutput(
  raw: any,
  provider: string,
  fallbackBankName?: string | null
): NormalizedVerificationResult {
  const normalizedAmount = parseAmount(
    raw?.settledAmount ?? raw?.amount ?? raw?.transferredAmount ?? raw?.transactionAmount
  );
  return {
    payerName: raw?.payerName ?? raw?.senderName ?? raw?.sender ?? raw?.accountName ?? null,
    receiptNo:
      raw?.receiptNo ?? raw?.referenceNumber ?? raw?.reference ?? raw?.transactionRef ?? raw?.id ?? null,
    paymentDate: raw?.paymentDate ?? raw?.transactionDate ?? raw?.date ?? raw?.timestamp ?? null,
    transactionStatus:
      raw?.transactionStatus ?? raw?.status ?? (raw?.verified === true ? 'Completed' : null),
    amount: normalizedAmount,
    totalPaid: parseAmount(raw?.totalPaidAmount ?? raw?.totalAmount) || normalizedAmount,
    serviceFee: parseAmount(raw?.serviceFee ?? raw?.commission),
    creditedPartyName: raw?.creditedPartyName ?? raw?.receiverName ?? raw?.receiver ?? null,
    creditedPartyAccountNo: raw?.creditedPartyAccountNo ?? raw?.receiverAccount ?? null,
    bankName: raw?.bankName ?? raw?.bank ?? fallbackBankName ?? null,
    provider,
    raw,
  };
}

/**
 * Builds the external gateway payload without leaking internal PAYMENT_METHOD lookup codes
 * (`payment_telebirr`, `payment_cbe`) or passing a `suffix` on 10-character transactions.
 */
export function normalizeGatewayVerifyPayload({
  reference,
  rawSuffix,
  methodValue,
  cbeAccountNumber,
  phoneNumber,
}: NormalizedGatewayVerifyInput): { reference: string; suffix?: string; phoneNumber?: string } {
  const rawRef = reference.trim();
  const isUrl = /^https?:\/\//i.test(rawRef);
  // CBE's receipt server rejects lowercase FT references with 404.
  const ref = isUrl ? rawRef : rawRef.toUpperCase();
  const suffixTrimmed = typeof rawSuffix === 'string' ? rawSuffix.trim() : '';
  const isNumericSuffix = /^\d{4,13}$/.test(suffixTrimmed);
  const normalizedMethod = methodValue?.trim() || null;

  let resolvedSuffix: string | undefined;

  if (!isUrl && ref.length !== 10 && normalizedMethod !== TELEBIRR_VALUE) {
    if (isNumericSuffix) {
      resolvedSuffix = suffixTrimmed;
    } else if (
      normalizedMethod === CBE_VALUE ||
      (!normalizedMethod && /^FT[A-Z0-9]{10}$/i.test(ref))
    ) {
      const cbeDigits = (cbeAccountNumber || '').replace(/\D/g, '');
      if (cbeDigits.length >= 8) {
        resolvedSuffix = cbeDigits.slice(-8);
      }
    }
  }

  return {
    reference: ref,
    ...(resolvedSuffix ? { suffix: resolvedSuffix } : {}),
    ...(phoneNumber?.trim() ? { phoneNumber: phoneNumber.trim() } : {}),
  };
}

async function resolveMethodContext(payload: VerifyPaymentPayload) {
  const ref = payload.reference.trim();
  const rawSuffix = typeof payload.suffix === 'string' ? payload.suffix.trim() : '';
  const rawMethodId =
    typeof payload.paymentMethodId === 'string' ? payload.paymentMethodId.trim() : '';
  const isNumericSuffix = /^\d{4,13}$/.test(rawSuffix);
  const methodCandidate = rawMethodId || (!isNumericSuffix ? rawSuffix : '');

  let methodValue: string | null = null;
  let methodBankName: string | null = null;
  let cbeAccountNumber: string | null = null;

  if (methodCandidate) {
    const methodRecord = await prisma.dataLookup.findFirst({
      where: {
        type: 'PAYMENT_METHOD',
        OR: [{ id: methodCandidate }, { value: methodCandidate }],
      },
      include: { paymentMethodConfigs: true },
    });
    if (methodRecord) {
      methodValue = methodRecord.value;
      methodBankName =
        methodRecord.paymentMethodConfigs?.[0]?.bankName ||
        methodRecord.note ||
        methodRecord.description ||
        null;
      if (methodRecord.value === CBE_VALUE) {
        cbeAccountNumber = methodRecord.paymentMethodConfigs?.[0]?.accountNumber ?? null;
      }
    } else if (!rawMethodId && rawSuffix.startsWith('payment_')) {
      methodValue = rawSuffix;
    }
  }

  if (
    !isNumericSuffix &&
    ref.length !== 10 &&
    !/^https?:\/\//i.test(ref) &&
    !cbeAccountNumber &&
    (methodValue === CBE_VALUE || (!methodValue && /^FT[A-Z0-9]{10}$/i.test(ref)))
  ) {
    const cbeMethod = await prisma.dataLookup.findFirst({
      where: { type: 'PAYMENT_METHOD', value: CBE_VALUE },
      include: { paymentMethodConfigs: { where: { isEnabled: true } } },
    });
    cbeAccountNumber = cbeMethod?.paymentMethodConfigs?.[0]?.accountNumber ?? null;
  }

  const gatewayPayload = normalizeGatewayVerifyPayload({
    reference: ref,
    rawSuffix,
    methodValue,
    cbeAccountNumber,
    phoneNumber: payload.phoneNumber,
  });

  return { gatewayPayload, methodValue, methodBankName };
}

function handleExternalGatewayError(error: any, suffix?: string): never {
  const gatewayMsg: string =
    error.response?.data?.message || error.response?.data?.error || '';
  console.error('[Verification API Error]', error.response?.data || error.message);

  if (/no pdf detected via puppeteer/i.test(gatewayMsg)) {
    const suffixHint = suffix ? ` (checked suffix ...${suffix})` : '';
    throw new AppError(
      `No CBE receipt PDF was found on the bank portal for this FT reference${suffixHint}. Verify the reference code for typos, or upload the bank receipt if it was a branch deposit or paid to another account.`,
      error.response?.status || 400
    );
  }

  throw new AppError(
    gatewayMsg || 'Failed to verify payment with the gateway',
    error.response?.status || 400
  );
}

async function verifyWithLinksGateway(
  gatewayPayload: { reference: string; suffix?: string },
  methodValue: string | null,
  methodBankName: string | null,
  apiKey: string
): Promise<NormalizedVerificationResult> {
  const url = process.env.LINKS_VERIFY_API_URL || LINKS_DEFAULT_API_URL;
  const isUrl = /^https?:\/\//i.test(gatewayPayload.reference);
  const bankCode = methodValue ? LINKS_BANK_CODE_MAP[methodValue] : undefined;

  try {
    const response = await axios.post(
      url,
      {
        ...(isUrl ? { url: gatewayPayload.reference } : { reference: gatewayPayload.reference }),
        ...(bankCode ? { bank: bankCode } : {}),
        ...(gatewayPayload.suffix ? { accountSuffix: gatewayPayload.suffix } : {}),
      },
      {
        timeout: 15000,
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
      }
    );

    const raw = response.data?.data ?? response.data;
    if (raw?.success === false || raw?.verified === false) {
      throw new AppError(
        raw?.message || raw?.error || 'Receipt could not be verified by Links.et.',
        400
      );
    }

    return normalizeExternalVerificationOutput(raw, 'links', methodBankName);
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    handleExternalGatewayError(error, gatewayPayload.suffix);
  }
}

async function verifyWithChekiGateway(
  gatewayPayload: { reference: string; suffix?: string },
  methodValue: string | null,
  methodBankName: string | null,
  baseUrl: string
): Promise<NormalizedVerificationResult> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/verify`;
  const bankCode = methodValue ? LINKS_BANK_CODE_MAP[methodValue] : undefined;

  try {
    const response = await axios.post(
      endpoint,
      {
        reference: gatewayPayload.reference,
        ...(bankCode ? { bank: bankCode } : {}),
        ...(gatewayPayload.suffix ? { accountSuffix: gatewayPayload.suffix } : {}),
      },
      {
        timeout: 15000,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const raw = response.data?.data ?? response.data;
    if (raw?.success === false || raw?.verified === false) {
      throw new AppError(
        raw?.message || raw?.error || 'Receipt could not be verified by Cheki.',
        400
      );
    }

    return normalizeExternalVerificationOutput(raw, 'cheki', methodBankName);
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    handleExternalGatewayError(error, gatewayPayload.suffix);
  }
}

async function verifyWithVeritasGateway(
  gatewayPayload: { reference: string; suffix?: string; phoneNumber?: string },
  methodBankName: string | null,
  apiKey: string
): Promise<NormalizedVerificationResult> {
  try {
    const response = await axios.post(VERITAS_API_URL, gatewayPayload, {
      timeout: 15000,
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
    });

    const raw = response.data?.data ?? response.data;
    return normalizeExternalVerificationOutput(raw, 'veritas', methodBankName);
  } catch (error: any) {
    handleExternalGatewayError(error, gatewayPayload.suffix);
  }
}

/**
 * Verifies a payment using direct CBE PDF parsing first when applicable,
 * then routes remaining methods through Links.et (if configured), Cheki (if configured),
 * or Veritas fallback.
 */
export const verifyPaymentWithGateway = async (
  payload: VerifyPaymentPayload
): Promise<NormalizedVerificationResult> => {
  const { gatewayPayload, methodValue, methodBankName } = await resolveMethodContext(payload);
  const providerPref = (process.env.PAYMENT_VERIFY_PROVIDER || 'auto').trim().toLowerCase();
  const linksApiKey = (process.env.LINKS_VERIFY_API_KEY || '').trim();
  const veritasApiKey = (process.env.PAYMENT_VERIFY_API_KEY || '').trim();
  const chekiUrl = (process.env.CHEKI_API_URL || '').trim();

  const hasExternalProvider = Boolean(
    (providerPref !== 'cheki' && linksApiKey) ||
      veritasApiKey ||
      chekiUrl ||
      providerPref === 'cheki'
  );

  // 1. Direct zero-cost CBE PDF verification (no Puppeteer, full recipient/account parsing)
  const shouldTryCbeDirect =
    providerPref === 'auto' || providerPref === 'cbe-direct';
  const cbeUrl = shouldTryCbeDirect
    ? buildCbeDirectReceiptUrl(gatewayPayload.reference, gatewayPayload.suffix)
    : null;

  if (
    cbeUrl &&
    (methodValue === CBE_VALUE ||
      !methodValue ||
      /^https?:\/\/apps\.cbe\.com\.et/i.test(gatewayPayload.reference))
  ) {
    try {
      return await verifyCbeDirect(gatewayPayload.reference, gatewayPayload.suffix);
    } catch (error: any) {
      if (error instanceof CbeReceiptNotFoundError) {
        // Explicit CBE selection or explicit apps.cbe URL failed with 404: fail fast without wasting credits.
        const isExplicitCbe =
          methodValue === CBE_VALUE ||
          /^https?:\/\/apps\.cbe\.com\.et/i.test(gatewayPayload.reference);
        if (isExplicitCbe || !hasExternalProvider) {
          throw error;
        }
      } else if (!(error instanceof CbeGatewayUnavailableError) || !hasExternalProvider) {
        throw error;
      } else {
        console.warn('[CBE Direct] Unavailable, falling back to external gateway:', error.message);
      }
    }
  }

  // 2. External Ethiopian gateway routing
  if (providerPref === 'links') {
    if (!linksApiKey) {
      throw new AppError(
        'LINKS_VERIFY_API_KEY is not configured in the environment',
        500
      );
    }
    return verifyWithLinksGateway(gatewayPayload, methodValue, methodBankName, linksApiKey);
  }

  if (providerPref === 'cheki') {
    return verifyWithChekiGateway(
      gatewayPayload,
      methodValue,
      methodBankName,
      chekiUrl || 'https://cheki.et'
    );
  }

  if (providerPref === 'veritas') {
    if (!veritasApiKey) {
      throw new AppError(
        'Verification API Key (PAYMENT_VERIFY_API_KEY) is not configured in the environment',
        500
      );
    }
    return verifyWithVeritasGateway(gatewayPayload, methodBankName, veritasApiKey);
  }

  if (linksApiKey) {
    return verifyWithLinksGateway(gatewayPayload, methodValue, methodBankName, linksApiKey);
  }

  if (veritasApiKey) {
    return verifyWithVeritasGateway(gatewayPayload, methodBankName, veritasApiKey);
  }

  if (chekiUrl) {
    return verifyWithChekiGateway(gatewayPayload, methodValue, methodBankName, chekiUrl);
  }

  throw new AppError(
    'No payment verification provider key is configured (set LINKS_VERIFY_API_KEY or PAYMENT_VERIFY_API_KEY).',
    500
  );
};

/**
 * Verifies that an extracted receipt's credited account or party name matches one of ECGBC's
 * enabled `PaymentMethodConfig` receiving accounts.
 */
export async function assertRecipientMatchesConfig(
  verificationResult: Pick<
    NormalizedVerificationResult,
    'creditedPartyName' | 'creditedPartyAccountNo'
  >
): Promise<void> {
  const paymentConfigs = await prisma.paymentMethodConfig.findMany({
    where: { isEnabled: true },
  });
  if (paymentConfigs.length === 0) return;

  const hasAccountCandidates = paymentConfigs.some((c: any) =>
    Boolean(c.accountNumber?.trim())
  );
  const validNames = paymentConfigs
    .map((c: any) => c.accountName?.trim().toLowerCase())
    .filter(Boolean) as string[];

  const accountMatched = Boolean(
    verificationResult.creditedPartyAccountNo &&
      paymentConfigs.some((c: any) =>
        doesMaskedAccountMatch(verificationResult.creditedPartyAccountNo, c.accountNumber)
      )
  );
  if (accountMatched) return;

  if (verificationResult.creditedPartyName && validNames.length > 0) {
    const incomingName = verificationResult.creditedPartyName.trim().toLowerCase();
    const nameMatched = validNames.some(
      (name) => incomingName.includes(name) || name.includes(incomingName)
    );
    if (nameMatched) return;
  }

  if (
    (verificationResult.creditedPartyAccountNo && hasAccountCandidates) ||
    (verificationResult.creditedPartyName && validNames.length > 0)
  ) {
    const receiptDesc =
      verificationResult.creditedPartyName ||
      verificationResult.creditedPartyAccountNo ||
      'Unknown recipient';
    throw new AppError(
      `The recipient on the receipt (${receiptDesc}) does not match our configured ECGBC account.`,
      400
    );
  }
}

export const validateBankReference = async (
  reference: string,
  excludeReportId?: string,
  suffix?: string,
  paymentMethodId?: string
) => {
  const trimmedRef = reference.trim();

  // 1. Check uniqueness
  const existingReport = await prisma.report.findFirst({
    where: {
      bankReference: trimmedRef,
      ...(excludeReportId ? { NOT: { id: excludeReportId } } : {}),
    },
  });
  if (existingReport) {
    throw new AppError(
      `The transaction number ${trimmedRef} has already been used for another report.`,
      400
    );
  }

  // 2. Gateway Verification
  const verificationResult = await verifyPaymentWithGateway({
    reference: trimmedRef,
    suffix,
    paymentMethodId,
  });

  // 3. Recipient Match Check
  await assertRecipientMatchesConfig(verificationResult);

  return verificationResult;
};
