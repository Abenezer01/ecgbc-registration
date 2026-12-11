import axios from 'axios';
import AppError from '../../../shared/errors/app.error';
import prisma from '../../../config/db.config';

const VERIFY_API_URL = 'https://verifyapi.leulzenebe.pro/verify';
const TELEBIRR_VALUE = 'payment_telebirr';
const CBE_VALUE = 'payment_cbe';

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

/**
 * Builds the external Veritas payload without ever leaking internal PAYMENT_METHOD
 * lookup codes (e.g. `payment_telebirr`, `payment_cbe`) or passing a `suffix` on
 * 10-character transactions (which Veritas rejects as unexpected).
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
  // CBE's receipt server rejects lowercase FT references with 404, causing Veritas to report "No PDF detected via Puppeteer."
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

async function resolveGatewayVerifyPayload(payload: VerifyPaymentPayload) {
  const ref = payload.reference.trim();
  const rawSuffix = typeof payload.suffix === 'string' ? payload.suffix.trim() : '';
  const rawMethodId = typeof payload.paymentMethodId === 'string' ? payload.paymentMethodId.trim() : '';
  const isNumericSuffix = /^\d{4,13}$/.test(rawSuffix);
  const methodCandidate = rawMethodId || (!isNumericSuffix ? rawSuffix : '');

  let methodValue: string | null = null;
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

  return normalizeGatewayVerifyPayload({
    reference: ref,
    rawSuffix,
    methodValue,
    cbeAccountNumber,
    phoneNumber: payload.phoneNumber,
  });
}

export const verifyPaymentWithGateway = async (payload: VerifyPaymentPayload) => {
  const apiKey = process.env.PAYMENT_VERIFY_API_KEY;
  if (!apiKey) {
    throw new AppError("Verification API Key (PAYMENT_VERIFY_API_KEY) is not configured in the environment", 500);
  }

  const gatewayPayload = await resolveGatewayVerifyPayload(payload);

  try {
    const response = await axios.post(
      VERIFY_API_URL,
      gatewayPayload,
      {
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json'
        }
      }
    );

    // The API wraps responses as { success: true, data: { ... } }
    const raw = response.data?.data ?? response.data;

    // Normalize: extract numeric value from strings like "40 Birr"
    const parseAmount = (val: string | number | undefined): number => {
      if (val === undefined || val === null) return 0;
      if (typeof val === 'number') return val;
      return parseFloat(String(val).replace(/[^\d.]/g, '')) || 0;
    };

    // Telebirr uses: settledAmount, payerName, payerTelebirrNo, receiptNo, paymentDate, transactionStatus
    // CBE uses:      amount, senderName, referenceNumber, transactionDate, status (field names differ)
    const normalizedAmount = parseAmount(raw.settledAmount ?? raw.amount ?? raw.transactionAmount);
    const payerName = raw.payerName ?? raw.senderName ?? raw.accountName ?? null;
    const receiptNo = raw.receiptNo ?? raw.referenceNumber ?? raw.transactionRef ?? null;
    const paymentDate = raw.paymentDate ?? raw.transactionDate ?? raw.date ?? null;
    const transactionStatus = raw.transactionStatus ?? raw.status ?? null;

    return {
      payerName,
      receiptNo,
      paymentDate,
      transactionStatus,
      amount: normalizedAmount,
      totalPaid: parseAmount(raw.totalPaidAmount ?? raw.totalAmount),
      serviceFee: parseAmount(raw.serviceFee),
      creditedPartyName: raw.creditedPartyName ?? raw.receiverName ?? null,
      creditedPartyAccountNo: raw.creditedPartyAccountNo ?? raw.receiverAccount ?? null,
      bankName: raw.bankName ?? null,
      raw,
    };
  } catch (error: any) {
    const gatewayMsg: string =
      error.response?.data?.message || error.response?.data?.error || "";
    console.error("[Verification API Error]", error.response?.data || error.message);

    if (/no pdf detected via puppeteer/i.test(gatewayMsg)) {
      const suffixHint = gatewayPayload.suffix ? ` (checked suffix ...${gatewayPayload.suffix})` : "";
      throw new AppError(
        `No CBE receipt PDF was found on the bank portal for this FT reference${suffixHint}. Verify the reference code for typos, or upload the bank receipt if it was a branch deposit or paid to another account.`,
        error.response?.status || 400
      );
    }

    throw new AppError(
      gatewayMsg || "Failed to verify payment with the gateway",
      error.response?.status || 400
    );
  }
};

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
    throw new AppError(`The transaction number ${trimmedRef} has already been used for another report.`, 400);
  }

  // 2. Gateway Verification
  const verificationResult = await verifyPaymentWithGateway({
    reference: trimmedRef,
    suffix,
    paymentMethodId,
  });
  
  // 3. Name Match Check
  if (verificationResult.creditedPartyName) {
    const paymentConfigs = await prisma.paymentMethodConfig.findMany({
      where: { isEnabled: true },
    });
    const validNames = paymentConfigs
      .map((c: any) => c.accountName?.trim().toLowerCase())
      .filter(Boolean) as string[];
      
    if (validNames.length > 0) {
      const incomingName = verificationResult.creditedPartyName.trim().toLowerCase();
      const isMatch = validNames.some(name => incomingName.includes(name) || name.includes(incomingName));
      
      if (!isMatch) {
        throw new AppError(`The recipient name on the receipt (${verificationResult.creditedPartyName}) does not match our configured account name.`, 400);
      }
    }
  }

  return verificationResult;
};
