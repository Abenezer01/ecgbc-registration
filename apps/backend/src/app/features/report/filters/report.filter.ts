import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../../config/error.config";
import { GetReportsQueryParams } from "../interfaces/query-params.interface";
import { IFilter } from "../../../shared/interfaces/filter.interface";
import {
  buildReportScopeClauses,
  resolveReportRbacContext,
} from "../utils/report-rbac.util";

export const getReports = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const query = req.query as unknown as GetReportsQueryParams;

    // Build structured Prisma where using AND/OR to support RBAC + query params
    const andClauses: any[] = [];

    if (query.memberId) {
      andClauses.push({ memberId: query.memberId });
    }

    // Apply RBAC fellowship/category scope alongside optional query fellowshipId filter
    const rbacCtx = await resolveReportRbacContext(req);
    andClauses.push(...buildReportScopeClauses(rbacCtx, query.fellowshipId));

    const filters: IFilter = andClauses.length > 0 ? { AND: andClauses } : {};

    // Attach to request for controller usage
    req.filters = filters;
    next();
  }
);
