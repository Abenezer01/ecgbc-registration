import { Request } from "express";
import prisma from "../../config/db.config";
import AppError from "../errors/app.error";

export interface NormalizedMemberFileInput {
  fileName: string;
  file?: string;
  categoryId?: string;
}

/** Ensures non-admin staff may only attach files in their permitted document categories. */
export function assertMemberFileTypesAllowed(
  req: Request,
  memberFiles: NormalizedMemberFileInput[]
): void {
  const reqAny = req as any;
  if (reqAny.isAdminRole || !Array.isArray(reqAny.rbac?.allowedFileTypeIds)) return;

  const allowedFileTypeIds = reqAny.rbac.allowedFileTypeIds as string[];
  for (const file of memberFiles) {
    if (!file?.categoryId || !allowedFileTypeIds.includes(file.categoryId)) {
      throw new AppError(
        "You do not have permission to upload one or more of the selected document types",
        403
      );
    }
  }
}

/** Persists normalized `memberFiles` rows linked to a Member ID. */
export async function persistMemberFileRecords(
  memberId: string,
  memberFiles: NormalizedMemberFileInput[],
  options?: { isFromSelamMinster?: boolean }
) {
  const createdRecords: any[] = [];
  for (const file of memberFiles) {
    const record = await prisma.file.create({
      data: {
        memberId,
        fileName: file.fileName,
        file: file?.file || "",
        ...(file.categoryId ? { categoryId: file.categoryId } : {}),
        ...(options?.isFromSelamMinster !== undefined
          ? { isFromSelamMinster: options.isFromSelamMinster }
          : {}),
      },
      include: { member: true, councilFellowship: true, category: true },
    });
    createdRecords.push(record);
  }
  return createdRecords;
}
