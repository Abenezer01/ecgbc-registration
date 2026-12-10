import fs from "fs";
import path from "path";
import prisma from "../../../config/db.config";
import { DESTINANTIONS } from "../../../config/multer.config";
import AppError from "../../../shared/errors/app.error";

export const REPORT_PAYMENT_METHOD_SELECT = {
  select: {
    id: true,
    value: true,
    description: true,
    note: true,
  },
} as const;

/**
 * Resolves a PAYMENT_METHOD DataLookup ID from either an explicit lookup UUID
 * (`paymentMethodId`) or a lookup `value` code (`bankSuffix`, e.g. `payment_cbe`).
 */
export async function resolvePaymentMethodId(
  paymentMethodId?: unknown,
  bankSuffix?: unknown
): Promise<string | null> {
  const idCandidate =
    typeof paymentMethodId === "string" ? paymentMethodId.trim() : "";
  const suffixCandidate =
    typeof bankSuffix === "string" ? bankSuffix.trim() : "";
  const candidate = idCandidate || suffixCandidate;

  if (!candidate) return null;

  const lookup = await prisma.dataLookup.findFirst({
    where: {
      type: "PAYMENT_METHOD",
      OR: [{ id: candidate }, { value: candidate }],
    },
    select: { id: true },
  });

  if (!lookup) {
    throw new AppError("Selected payment method / bank is invalid.", 400);
  }

  return lookup.id;
}

/**
 * Deletes an uploaded report document or bank receipt from the protected report directory.
 */
export function deleteStoredReportFile(filename?: string | null): void {
  if (!filename || typeof filename !== "string") return;
  const safeName = path.basename(filename.trim());
  if (!safeName) return;

  const targetPath = path.resolve(
    path.join(__dirname, "../../../config", DESTINANTIONS.FILE.REPORT),
    safeName
  );

  if (fs.existsSync(targetPath)) {
    try {
      fs.unlinkSync(targetPath);
    } catch (err) {
      console.error(`Error deleting report file ${targetPath}:`, err);
    }
  }
}
