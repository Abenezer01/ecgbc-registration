import { NextFunction, Request, Response } from "express";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import AppError from "../../../shared/errors/app.error";
import { CommonObjectState } from "../../data-lookup/enums/data-lookup.enum";
import { DataLookup } from "@prisma/client";
import { GetStaffsQueryParams } from "../interfaces/query-param.interface";
import {
  DESTINANTIONS,
  FILTERS,
  multerConfig,
  RESOURCES,
} from "../../../config/multer.config";
import bcrypt from "bcryptjs";
import {
  sendSuccessResponse,
  sendPaginatedResponse,
} from "../../../shared/helpers/response.helper";
import { staffHasPermission } from "../../auth/middlewares/auth.middleware";
import { resolveStaffAccess } from "../../auth/services/rbac.service";
import { StaffPermission } from "../../permission/enums/permission.enum";
import { ALL_PERMISSION_CODES } from "../../permission/permission.registry";
import { RoleType } from "../../role/enums/role-type.enum";
import {
  ActivityAction,
  ActivityEntity,
  logActivity,
} from "../../../shared/services/activity.service";

const upload = multerConfig(
  RESOURCES.AVATAR,
  DESTINANTIONS.IMAGE.AVATAR,
  FILTERS.IMAGE
);

function omitPassword<T extends { password?: any }>(staff: T): Omit<T, "password"> {
  if (!staff) return staff;
  const { password: _pw, ...rest } = staff;
  return rest;
}

/**
 * Upload Middleware
 */
export const uploadImage = {
  pre: upload.single("avatar"),
  post: (req: Request, _: Response, next: NextFunction) => {
    if (req.file) {
      req.body.avatar = req.file.filename;
    }
    next();
  },
};

export const getStaffs = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const query = req.query as unknown as GetStaffsQueryParams & { _search?: string };
    const page = Number(query._page) || 1;
    const limit = Number(query._limit) || 20;
    const skip = (page - 1) * limit;
    const search = query._search?.trim();

    const where: any = search
      ? {
          OR: [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { fullName: { contains: search } },
            { email: { contains: search } },
          ],
        }
      : {};

    const [rawStaffs, total] = await Promise.all([
      prisma.staff.findMany({
        where,
        include: {
          role: { include: { type: true } },
          state: true,
          fellowships: {
            include: {
              fellowship: { select: { id: true, name: true } },
            },
          },
          _count: {
            select: { permissionOverrides: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip,
      }),
      prisma.staff.count({ where }),
    ]);

    const staffs = rawStaffs.map(omitPassword);
    sendPaginatedResponse(res, { staffs }, { page, limit, total });
  }
);

export const getStaff = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const staff = await prisma.staff.findUnique({
      where: {
        id: req.params.id,
      },
      include: {
        role: {
          include: {
            type: true,
            permissions: {
              where: { codeName: { in: ALL_PERMISSION_CODES } },
              orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
            },
          },
        },
        state: true,
        fellowships: {
          include: {
            fellowship: true,
          },
        },
        permissionOverrides: {
          include: {
            permission: true,
          },
        },
      },
    });

    if (!staff) {
      return next(
        new AppError(`Staff with ID ${req.params.id} does not exist`, 404)
      );
    }

    sendSuccessResponse(res, { staff: omitPassword(staff) });
  }
);

export const createStaff = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      password,
      avatar,
      roleId,
      stateId,
      allowedMemberTypes,
    } = req.body;

    const targetRole = await prisma.role.findUnique({
      where: { id: roleId },
      include: { type: true },
    });
    if (!targetRole) {
      return next(new AppError("Selected role does not exist", 400));
    }
    if (
      targetRole.type?.value === RoleType.OWNER &&
      !(req as any).isAdminRole
    ) {
      return next(
        new AppError("Only an Owner can create another Owner staff account", 403)
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    let state: DataLookup;

    if (stateId) {
      state = (await prisma.dataLookup.findUnique({
        where: { id: stateId },
      })) as unknown as DataLookup;
    } else {
      state = (await prisma.dataLookup.findUnique({
        where: { value: CommonObjectState.ACTIVE },
      })) as unknown as DataLookup;
    }

    const staff = await prisma.staff.create({
      data: {
        firstName: firstName,
        lastName: lastName,
        fullName: `${firstName} ${lastName}`,
        email: email,
        phoneNumber: phoneNumber ? phoneNumber : "",
        password: hashedPassword,
        avatar: avatar ? avatar : "",
        roleId: roleId,
        stateId: state.id,
        ...(Array.isArray(allowedMemberTypes) ? { allowedMemberTypes } : {}),
      },
      include: { role: { include: { type: true } }, state: true },
    });

    await logActivity(
      {
        action: ActivityAction.CREATE,
        entity: ActivityEntity.STAFF,
        entityId: staff.id,
        description: `Created staff account "${staff.fullName}" (${staff.email}) with role "${targetRole.name}"`,
      },
      req
    );

    sendSuccessResponse(res, { staff: omitPassword(staff) });
  }
);

export const updateStaff = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      password,
      avatar,
      roleId,
      stateId,
      allowedMemberTypes,
    } = req.body;

    const existing = await prisma.staff.findUnique({
      where: { id: req.params.id },
      include: { role: { include: { type: true } } },
    });
    if (!existing) {
      return next(
        new AppError(`Staff with ID ${req.params.id} does not exist`, 404)
      );
    }

    const isSelfProfileUpdate =
      (req as any).staff?.id === req.params.id &&
      !staffHasPermission(req, StaffPermission.STAFF_UPDATE);

    if (roleId && roleId !== existing.roleId) {
      if (isSelfProfileUpdate || !staffHasPermission(req, StaffPermission.STAFF_ASSIGN_ROLE)) {
        return next(
          new AppError(
            "You're not allowed to change a staff member's role (missing: staff.assign_role)",
            403
          )
        );
      }

      const targetRole = await prisma.role.findUnique({
        where: { id: roleId },
        include: { type: true },
      });
      if (!targetRole) {
        return next(new AppError("Selected role does not exist", 400));
      }
      if (
        (targetRole.type?.value === RoleType.OWNER ||
          existing.role?.type?.value === RoleType.OWNER) &&
        !(req as any).isAdminRole
      ) {
        return next(
          new AppError("Only an Owner can assign or modify an Owner role", 403)
        );
      }
    }

    const updatedData: any = {};
    if (firstName) updatedData.firstName = firstName;
    if (lastName) updatedData.lastName = lastName;
    if (firstName || lastName) {
      updatedData.fullName = `${firstName || existing.firstName} ${
        lastName || existing.lastName
      }`.trim();
    }
    if (email) updatedData.email = email;
    if (phoneNumber !== undefined) updatedData.phoneNumber = phoneNumber;
    if (avatar) updatedData.avatar = avatar;
    if (password) updatedData.password = await bcrypt.hash(password, 10);
    if (stateId && !isSelfProfileUpdate) updatedData.stateId = stateId;
    if (roleId && !isSelfProfileUpdate) updatedData.roleId = roleId;
    if (allowedMemberTypes !== undefined && !isSelfProfileUpdate) {
      updatedData.allowedMemberTypes = allowedMemberTypes;
    }

    const staff = await prisma.staff.update({
      where: { id: req.params.id },
      data: updatedData,
      include: {
        role: {
          include: {
            type: true,
            permissions: {
              select: {
                id: true,
                codeName: true,
              },
            },
          },
        },
        state: true,
        fellowships: {
          include: {
            fellowship: true,
          },
        },
      },
    });

    await logActivity(
      {
        action: ActivityAction.UPDATE,
        entity: ActivityEntity.STAFF,
        entityId: staff.id,
        description: `Updated staff account "${staff.fullName || staff.email}"`,
        metadata: {
          roleChanged: Boolean(roleId && roleId !== existing.roleId),
        },
      },
      req
    );

    sendSuccessResponse(res, { staff: omitPassword(staff) });
  }
);

export const deleteStaff = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const targetId = req.params.id;
    const callerId = (req as any).staff?.id;

    if (callerId === targetId) {
      return next(new AppError("You cannot deactivate or delete your own account.", 400));
    }

    const existing = await prisma.staff.findUnique({
      where: { id: targetId },
      include: { role: { include: { type: true } } },
    });
    if (!existing) {
      return next(new AppError(`Staff with ID ${targetId} does not exist`, 404));
    }

    if (existing.role?.type?.value === RoleType.OWNER && !(req as any).isAdminRole) {
      return next(new AppError("Only an Owner can deactivate an Owner account.", 403));
    }

    const inactiveState = await prisma.dataLookup.findUnique({
      where: { value: CommonObjectState.IN_ACTIVE },
    });

    if (!inactiveState) {
      return next(new AppError("IN_ACTIVE state lookup not found", 500));
    }

    const updated = await prisma.staff.update({
      where: { id: targetId },
      data: { stateId: inactiveState.id },
      include: { state: true, role: true },
    });

    await logActivity(
      {
        action: ActivityAction.DELETE,
        entity: ActivityEntity.STAFF,
        entityId: targetId,
        description: `Deactivated staff account "${existing.fullName || existing.email}"`,
      },
      req
    );

    sendSuccessResponse(res, { staff: omitPassword(updated), deactivated: true });
  }
);

export const getStaffPermissions = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const staffId = req.params.id;
    const access = await resolveStaffAccess(staffId);
    if (!access) {
      return next(new AppError(`Staff with ID ${staffId} does not exist`, 404));
    }

    const rawStaff = await prisma.staff.findUnique({
      where: { id: staffId },
      select: {
        id: true,
        allowedMemberTypes: true,
        allowedFileTypes: true,
        permissionOverrides: {
          include: {
            permission: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    sendSuccessResponse(res, {
      staffId,
      role: access.staff.role
        ? {
            id: access.staff.role.id,
            name: access.staff.role.name,
            type: access.staff.role.type,
            allowedFileTypes: access.staff.role.allowedFileTypes ?? null,
          }
        : null,
      basePermissions: access.staff.role?.basePermissions || access.staff.role?.permissions || [],
      permissionOverrides: rawStaff?.permissionOverrides || [],
      effectivePermissions: access.effectivePermissionCodes,
      allowedMemberTypes: rawStaff?.allowedMemberTypes ?? null,
      allowedFileTypes: rawStaff?.allowedFileTypes ?? null,
      effectiveFileTypes: access.rbac?.allowedFileTypeIds ?? null,
    });
  }
);

export const updateStaffPermissions = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const staffId = req.params.id;
    const { overrides, allowedMemberTypes, allowedFileTypes } = req.body as {
      overrides?: Array<{ permissionId: string; effect: "GRANT" | "DENY"; reason?: string }>;
      allowedMemberTypes?: string[] | null;
      allowedFileTypes?: string[] | null;
    };

    const existing = await prisma.staff.findUnique({
      where: { id: staffId },
      include: { role: { include: { type: true } } },
    });
    if (!existing) {
      return next(new AppError(`Staff with ID ${staffId} does not exist`, 404));
    }

    if (existing.role?.type?.value === RoleType.OWNER && !(req as any).isAdminRole) {
      return next(
        new AppError("Only an Owner can modify permissions for an Owner account", 403)
      );
    }

    if (overrides !== undefined && !Array.isArray(overrides)) {
      return next(new AppError("overrides must be an array", 400));
    }

    if (overrides) {
      for (const item of overrides) {
        if (!item.permissionId || !["GRANT", "DENY"].includes(item.effect)) {
          return next(
            new AppError(
              "Each override must include a valid permissionId and effect ('GRANT' or 'DENY')",
              400
            )
          );
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      if (overrides !== undefined) {
        await tx.staffPermissionOverride.deleteMany({
          where: { staffId },
        });
        if (overrides.length > 0) {
          await tx.staffPermissionOverride.createMany({
            data: overrides.map((ov) => ({
              staffId,
              permissionId: ov.permissionId,
              effect: ov.effect,
              reason: ov.reason?.trim() || null,
            })),
          });
        }
      }

      if (allowedMemberTypes !== undefined || allowedFileTypes !== undefined) {
        const staffScopeUpdate: Record<string, any> = {};
        if (allowedMemberTypes !== undefined) {
          staffScopeUpdate.allowedMemberTypes =
            Array.isArray(allowedMemberTypes) && allowedMemberTypes.length > 0
              ? allowedMemberTypes
              : null;
        }
        if (allowedFileTypes !== undefined) {
          staffScopeUpdate.allowedFileTypes =
            allowedFileTypes === null
              ? null
              : Array.isArray(allowedFileTypes)
                ? allowedFileTypes
                : null;
        }
        await tx.staff.update({
          where: { id: staffId },
          data: staffScopeUpdate,
        });
      }
    });

    await logActivity(
      {
        action: ActivityAction.UPDATE,
        entity: ActivityEntity.STAFF,
        entityId: staffId,
        description: `Updated permission overrides (${overrides?.length ?? "unchanged"}) and scopes for "${existing.fullName || existing.email}"`,
        metadata: {
          overrideCount: overrides?.length,
          allowedMemberTypes,
          allowedFileTypes,
        },
      },
      req
    );

    const updatedAccess = await resolveStaffAccess(staffId);
    const updatedRaw = await prisma.staff.findUnique({
      where: { id: staffId },
      select: {
        allowedMemberTypes: true,
        allowedFileTypes: true,
        permissionOverrides: { include: { permission: true } },
      },
    });

    sendSuccessResponse(res, {
      staffId,
      basePermissions:
        updatedAccess?.staff.role?.basePermissions ||
        updatedAccess?.staff.role?.permissions ||
        [],
      permissionOverrides: updatedRaw?.permissionOverrides || [],
      effectivePermissions: updatedAccess?.effectivePermissionCodes || [],
      allowedMemberTypes: updatedRaw?.allowedMemberTypes ?? null,
      allowedFileTypes: updatedRaw?.allowedFileTypes ?? null,
      effectiveFileTypes: updatedAccess?.rbac?.allowedFileTypeIds ?? null,
    });
  }
);

export const getStaffStats = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const staffId = req.params.id;

    const totalMembersRegistered = await prisma.activity.count({
      where: { performedBy: staffId, action: "CREATE", entity: "MEMBER" },
    });

    const totalReportsProcessed = await prisma.activity.count({
      where: {
        performedBy: staffId,
        action: { in: ["CREATE", "UPDATE"] },
        entity: "REPORT",
      },
    });

    const totalNamesRequested = await prisma.nameReservation.count({
      where: { requestedBy: staffId },
    });

    const totalNamesReviewed = await prisma.nameReservation.count({
      where: { reviewedBy: staffId },
    });

    sendSuccessResponse(res, {
      totalMembersRegistered,
      totalReportsProcessed,
      totalNamesRequested,
      totalNamesReviewed,
    });
  }
);

export const getStaffLogs = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const staffId = req.params.id;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const skip = (page - 1) * limit;

    const logs = await prisma.activity.findMany({
      where: { performedBy: staffId },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    });

    const total = await prisma.activity.count({
      where: { performedBy: staffId },
    });

    sendSuccessResponse(res, {
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  }
);

export const getStaffFellowships = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const staff = await prisma.staff.findUnique({
      where: { id: req.params.id },
      include: { role: true, state: true },
    });
    if (!staff) return next(new AppError(`Staff not found`, 404));

    const staffFellowships = await prisma.staffFellowship.findMany({
      where: { staffId: req.params.id },
      include: { fellowship: true },
    });

    sendSuccessResponse(res, {
      staff: omitPassword(staff),
      fellowships: staffFellowships.map((sf) => sf.fellowship),
    });
  }
);

export const assignStaffFellowships = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { fellowshipIds } = req.body as { fellowshipIds: string[] };
    const staffId = req.params.id;

    if (!Array.isArray(fellowshipIds)) {
      return next(new AppError("fellowshipIds must be an array", 400));
    }

    const created = await Promise.all(
      fellowshipIds.map((fellowshipId) =>
        prisma.staffFellowship.upsert({
          where: { staffId_fellowshipId: { staffId, fellowshipId } },
          update: {},
          create: { staffId, fellowshipId },
        })
      )
    );

    await logActivity(
      {
        action: ActivityAction.UPDATE,
        entity: ActivityEntity.STAFF,
        entityId: staffId,
        description: `Assigned ${created.length} fellowship(s) to staff`,
      },
      req
    );

    sendSuccessResponse(res, { assigned: created.length });
  }
);

export const updateStaffFellowships = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { fellowshipIds } = req.body as { fellowshipIds: string[] };
    const staffId = req.params.id;

    if (!Array.isArray(fellowshipIds)) {
      return next(new AppError("fellowshipIds must be an array", 400));
    }

    await prisma.staffFellowship.deleteMany({ where: { staffId } });

    const created = await Promise.all(
      fellowshipIds.map((fellowshipId) =>
        prisma.staffFellowship.create({ data: { staffId, fellowshipId } })
      )
    );

    await logActivity(
      {
        action: ActivityAction.UPDATE,
        entity: ActivityEntity.STAFF,
        entityId: staffId,
        description: `Updated staff fellowship scope (${created.length} fellowships)`,
      },
      req
    );

    sendSuccessResponse(res, { assigned: created.length });
  }
);

export const removeStaffFellowship = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { id: staffId, fellowshipId } = req.params;

    await prisma.staffFellowship.deleteMany({
      where: { staffId, fellowshipId },
    });

    sendSuccessResponse(res, { removed: true });
  }
);
