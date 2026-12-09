import { Request } from "express";
import prisma from "../../../config/db.config";
import AppError from "../../../shared/errors/app.error";

export interface ReportRbacContext {
  isAdmin: boolean;
  allowedFellowshipIds: string[];
  allowedCategoryIds: string[];
}

/**
 * Resolves the normalized RBAC scope (admin flag + allowed fellowship/category IDs)
 * for the authenticated staff member on the request.
 */
export async function resolveReportRbacContext(req: Request): Promise<ReportRbacContext> {
  const reqAny = req as any;
  const isAdmin = Boolean(reqAny.isAdminRole);
  if (isAdmin) {
    return { isAdmin: true, allowedFellowshipIds: [], allowedCategoryIds: [] };
  }

  const rbac = reqAny.rbac as
    | { allowedFellowshipIds?: string[]; allowedCategoryIds?: string[] }
    | undefined;

  let allowedFellowshipIds: string[];
  if (Array.isArray(rbac?.allowedFellowshipIds)) {
    allowedFellowshipIds = rbac.allowedFellowshipIds;
  } else if (reqAny.user?.email) {
    const staff = await prisma.staff.findUnique({
      where: { email: reqAny.user.email },
      select: { id: true },
    });
    if (!staff) {
      allowedFellowshipIds = [];
    } else {
      const links = await (prisma as any).staffFellowship.findMany({
        where: { staffId: staff.id },
        select: { fellowshipId: true },
      });
      allowedFellowshipIds = (links as Array<{ fellowshipId: string }>).map(
        (l) => l.fellowshipId
      );
    }
  } else {
    allowedFellowshipIds = [];
  }

  return {
    isAdmin: false,
    allowedFellowshipIds,
    allowedCategoryIds: Array.isArray(rbac?.allowedCategoryIds)
      ? rbac.allowedCategoryIds
      : [],
  };
}

/**
 * Builds Prisma `where` clauses scoping `Report` rows to the staff member's allowed fellowships.
 * Non-admin staff with zero assigned fellowships receive an unsatisfiable filter (`id: { in: [] }`).
 */
export function buildReportScopeClauses(
  ctx: ReportRbacContext,
  requestedFellowshipId?: string
): Record<string, any>[] {
  const clauses: Record<string, any>[] = [];

  if (ctx.isAdmin) {
    if (requestedFellowshipId && requestedFellowshipId !== "all") {
      clauses.push({
        OR: [
          { member: { councilFellowshipId: requestedFellowshipId } },
          { memberId: null, councilFellowshipId: requestedFellowshipId },
        ],
      });
    }
    return clauses;
  }

  if (ctx.allowedFellowshipIds.length === 0) {
    clauses.push({ id: { in: [] as string[] } });
    return clauses;
  }

  if (requestedFellowshipId && requestedFellowshipId !== "all") {
    if (!ctx.allowedFellowshipIds.includes(requestedFellowshipId)) {
      clauses.push({ id: { in: [] as string[] } });
      return clauses;
    }
    clauses.push({
      OR: [
        { member: { councilFellowshipId: requestedFellowshipId } },
        { memberId: null, councilFellowshipId: requestedFellowshipId },
      ],
    });
  } else {
    clauses.push({
      OR: [
        { member: { councilFellowshipId: { in: ctx.allowedFellowshipIds } } },
        { memberId: null, councilFellowshipId: { in: ctx.allowedFellowshipIds } },
      ],
    });
  }

  if (ctx.allowedCategoryIds.length > 0) {
    clauses.push({ member: { memberCategoryId: { in: ctx.allowedCategoryIds } } });
  }

  return clauses;
}

/** Builds a Prisma `where` clause scoping `Member` queries to allowed fellowships. */
export function buildMemberFellowshipWhere(
  ctx: ReportRbacContext
): Record<string, any> | undefined {
  if (ctx.isAdmin) return undefined;
  return ctx.allowedFellowshipIds.length > 0
    ? { councilFellowshipId: { in: ctx.allowedFellowshipIds } }
    : { id: { in: [] as string[] } };
}

/** Builds a Prisma `where` clause scoping `CouncilFellowship` queries to allowed fellowships. */
export function buildFellowshipWhere(
  ctx: ReportRbacContext
): Record<string, any> {
  if (ctx.isAdmin) return {};
  return ctx.allowedFellowshipIds.length > 0
    ? { id: { in: ctx.allowedFellowshipIds } }
    : { id: { in: [] as string[] } };
}

/** Builds a Prisma `where` clause scoping `ReportingFee` queries to allowed fellowships. */
export function buildReportingFeeScopeWhere(
  ctx: ReportRbacContext
): Record<string, any> {
  if (ctx.isAdmin) return {};
  if (ctx.allowedFellowshipIds.length === 0) {
    return { id: { in: [] as string[] } };
  }
  return {
    OR: [
      { member: { councilFellowshipId: { in: ctx.allowedFellowshipIds } } },
      { report: { memberId: null, councilFellowshipId: { in: ctx.allowedFellowshipIds } } },
    ],
  };
}

/** Enforces that non-admin staff may only mutate/read resources belonging to their allowed fellowships. */
export function assertFellowshipRbacAccess(
  ctx: ReportRbacContext,
  fellowshipId?: string | null
): void {
  if (ctx.isAdmin) return;
  if (
    !fellowshipId ||
    ctx.allowedFellowshipIds.length === 0 ||
    !ctx.allowedFellowshipIds.includes(fellowshipId)
  ) {
    throw new AppError("Access denied for this fellowship", 403);
  }
}
