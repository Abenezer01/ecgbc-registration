import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../../config/error.config";
import prisma from "../../../config/db.config";
import { sendPaginatedResponse } from "../../../shared/helpers/response.helper";
import {
  ALL_PERMISSION_CODES,
  PERMISSION_MODULES,
  ROLE_TEMPLATES,
} from "../permission.registry";

export const getPermissions = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const where: any = {
      ...req.filters,
      codeName: { in: ALL_PERMISSION_CODES },
    };

    const [permissions, total] = await Promise.all([
      prisma.permission.findMany({
        where,
        orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
      }),
      prisma.permission.count({ where }),
    ]);

    sendPaginatedResponse(
      res,
      {
        permissions,
        modules: PERMISSION_MODULES,
        templates: ROLE_TEMPLATES,
      },
      { page: 1, limit: total, total }
    );
  }
);
