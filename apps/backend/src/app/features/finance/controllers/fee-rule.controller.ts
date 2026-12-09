import { Request, Response } from "express";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import { isNonSubmittedReportStatus } from "../../report/enums/report-status.enum";
import {
  buildMemberFellowshipWhere,
  resolveReportRbacContext,
} from "../../report/utils/report-rbac.util";

export const getFeeRules = catchAsync(async (req: Request, res: Response) => {
  const rules = await (prisma as any).feeRule.findMany({
    include: {
      memberType: true,
      memberCategory: true,
      fellowships: true,
      reportRequest: true,
    },
    orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
  });

  res.status(200).json({
    status: "success",
    data: { rules },
  });
});

export const createFeeRule = catchAsync(async (req: Request, res: Response) => {
  const {
    name,
    memberTypeId,
    memberCategoryId,
    fellowshipIds,
    reportRequestId,
    currency,
    amount,
    lateFeeMultiplier,
    priority,
    isActive,
  } = req.body;

  const rule = await (prisma as any).feeRule.create({
    data: {
      name,
      memberTypeId: memberTypeId || null,
      memberCategoryId: memberCategoryId || null,
      fellowships: Array.isArray(fellowshipIds) && fellowshipIds.length > 0
        ? { connect: fellowshipIds.map((id: string) => ({ id })) }
        : undefined,
      reportRequestId: reportRequestId || null,
      currency,
      amount,
      lateFeeMultiplier: lateFeeMultiplier || null,
      priority,
      isActive,
    },
    include: { fellowships: true },
  });

  res.status(201).json({
    status: "success",
    data: { rule },
  });
});

export const updateFeeRule = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { fellowshipIds, ...data } = req.body;

  // Convert empty strings to null for optional relations
  if ("memberTypeId" in data && data.memberTypeId === "") data.memberTypeId = null;
  if ("memberCategoryId" in data && data.memberCategoryId === "") data.memberCategoryId = null;
  if ("reportRequestId" in data && data.reportRequestId === "") data.reportRequestId = null;
  if ("lateFeeMultiplier" in data && data.lateFeeMultiplier === "") data.lateFeeMultiplier = null;

  const rule = await (prisma as any).feeRule.update({
    where: { id },
    data: {
      ...data,
      ...(fellowshipIds !== undefined && {
        fellowships: {
          set: (fellowshipIds as string[]).map((fid) => ({ id: fid })),
        },
      }),
    },
    include: { fellowships: true },
  });

  res.status(200).json({
    status: "success",
    data: { rule },
  });
});

export const deleteFeeRule = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;

  await (prisma as any).feeRule.delete({
    where: { id },
  });

  res.status(204).json({
    status: "success",
    data: null,
  });
});

export const generateMissingFees = catchAsync(async (req: Request, res: Response) => {
  const { reportRequestId } = req.params;

  const request = await prisma.reportRequest.findUnique({
    where: { id: reportRequestId },
  });

  if (!request) {
    return res.status(404).json({ status: "fail", message: "Report request not found" });
  }

  const rbacCtx = await resolveReportRbacContext(req);
  const memberFellowshipWhere = buildMemberFellowshipWhere(rbacCtx);

  // Get all members within staff fellowship scope who haven't submitted a report for this request
  const membersWithoutReport = await prisma.member.findMany({
    where: {
      isActive: true,
      ...(memberFellowshipWhere || {}),
      reports: {
        none: { reportRequestId },
      },
    },
    select: { id: true, councilFellowshipId: true },
  });

  // Resolve the pending/not_reported lookup once outside the loop
  const pendingStatus =
    (await prisma.dataLookup.findFirst({
      where: { value: "PENDING", type: "REPORT_STATUS" },
    })) ||
    (await prisma.dataLookup.findFirst({
      where: { value: "not_reported", type: "report_state" },
    }));

  if (!pendingStatus) {
    return res.status(500).json({
      status: "error",
      message: "Pending/not_reported status lookup not found.",
    });
  }

  let generatedCount = 0;
  
  // To avoid circular dependency, we should import the resolver dynamically or at the top
  const { resolveFeeAndCreate } = await import("../services/fee-resolver.service");

  for (const member of membersWithoutReport) {
    // Handle any pre-existing legacy row for (memberId, year) to avoid @@unique([memberId, year]) collisions
    const existingForYear = await prisma.report.findFirst({
      where: { memberId: member.id, year: request.year },
      include: { status: true, reportingFee: true },
    });

    let targetReportId: string;
    if (existingForYear) {
      if (!isNonSubmittedReportStatus(existingForYear.status?.value)) {
        continue;
      }
      await prisma.report.update({
        where: { id: existingForYear.id },
        data: { reportRequestId: request.id },
      });
      targetReportId = existingForYear.id;
      if (existingForYear.reportingFee) {
        continue;
      }
    } else {
      const report = await prisma.report.create({
        data: {
          year: request.year,
          memberId: member.id,
          councilFellowshipId: member.councilFellowshipId,
          statusId: pendingStatus.id,
          reportRequestId: request.id,
        },
      });
      targetReportId = report.id;
    }

    await resolveFeeAndCreate(targetReportId, member.id, request.id);
    generatedCount++;
  }

  res.status(200).json({
    status: "success",
    message: `Generated ${generatedCount} missing reports and fees.`,
    data: { count: generatedCount },
  });
});
