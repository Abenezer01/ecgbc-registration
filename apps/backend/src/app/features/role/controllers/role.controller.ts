import { NextFunction, Request, Response } from "express";
import { RoleType } from "../enums/role-type.enum";
import { GetRolesQueryParams } from "../interfaces/query-params.interface";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import AppError from "../../../shared/errors/app.error";
import { CommonObjectState } from "../../data-lookup/enums/data-lookup.enum";
import { DataLookup } from "@prisma/client";
import {
  sendSuccessResponse,
  sendPaginatedResponse,
} from "../../../shared/helpers/response.helper";
import {
  ALL_PERMISSION_CODES,
  ROLE_TEMPLATES,
} from "../../permission/permission.registry";
import {
  ActivityAction,
  ActivityEntity,
  logActivity,
} from "../../../shared/services/activity.service";

const PROTECTED_SYSTEM_ROLE_TYPES = new Set<string>([
  RoleType.OWNER,
  RoleType.ADMIN,
  RoleType.LOOK_ADMIN,
]);

export const getRoles = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const query = req.query as unknown as GetRolesQueryParams;
    const page = Number(query._page) || 1;
    const limit = Number(query._limit) || 50;
    const skip = (page - 1) * limit;

    const [roles, total] = await Promise.all([
      prisma.role.findMany({
        where: {},
        include: {
          type: true,
          state: true,
          permissions: {
            where: { codeName: { in: ALL_PERMISSION_CODES } },
            orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
          },
          _count: {
            select: { staffs: true },
          },
          staffs: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatar: true,
            },
            take: 6,
            orderBy: { firstName: "asc" },
          },
        },
        orderBy: [{ createdAt: "asc" }],
        take: limit,
        skip,
      }),
      prisma.role.count({ where: {} }),
    ]);

    sendPaginatedResponse(res, { roles }, { page, limit, total });
  }
);

export const getRole = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const role = await prisma.role.findUnique({
      where: {
        id: req.params.id,
      },
      include: {
        type: true,
        state: true,
        permissions: {
          where: { codeName: { in: ALL_PERMISSION_CODES } },
          orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
        },
        _count: {
          select: { staffs: true },
        },
        staffs: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phoneNumber: true,
            avatar: true,
            state: {
              select: { value: true, description: true },
            },
            fellowships: {
              include: {
                fellowship: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: { firstName: "asc" },
        },
      },
    });

    if (!role) {
      return next(
        new AppError(`Role with ID ${req.params.id} does not exist`, 404)
      );
    }

    sendSuccessResponse(res, { role });
  }
);

export const createRole = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { name, description = "", permissions = [], templateKey } = req.body;

    const existing = await prisma.role.findUnique({
      where: { name: name.trim() },
    });
    if (existing) {
      return next(new AppError(`A role named "${name.trim()}" already exists`, 400));
    }

    const state = (await prisma.dataLookup.findUnique({
      where: { value: CommonObjectState.ACTIVE },
    })) as unknown as DataLookup;
    const type = (await prisma.dataLookup.findUnique({
      where: { value: RoleType.CUSTOM },
    })) as unknown as DataLookup;

    let permissionIds: string[] = Array.isArray(permissions) ? [...permissions] : [];

    if (permissionIds.length === 0 && templateKey) {
      const template = ROLE_TEMPLATES.find((t) => t.key === templateKey);
      if (!template) {
        return next(new AppError(`Unknown role template "${templateKey}"`, 400));
      }
      const templatePerms = await prisma.permission.findMany({
        where: { codeName: { in: template.permissions } },
        select: { id: true },
      });
      permissionIds = templatePerms.map((p) => p.id);
    }

    const role = await prisma.role.create({
      data: {
        name: name.trim(),
        description: description || "",
        stateId: state.id,
        typeId: type.id,
        ...(permissionIds.length > 0
          ? {
              permissions: {
                connect: permissionIds.map((id) => ({ id })),
              },
            }
          : {}),
      },
      include: {
        type: true,
        state: true,
        permissions: {
          orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
        },
        _count: { select: { staffs: true } },
      },
    });

    await logActivity(
      {
        action: ActivityAction.CREATE,
        entity: ActivityEntity.ROLE,
        entityId: role.id,
        description: `Created role "${role.name}" with ${role.permissions.length} permission(s)`,
        metadata: { templateKey, permissionCount: role.permissions.length },
      },
      req
    );

    sendSuccessResponse(res, { role });
  }
);

export const cloneRole = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const source = await prisma.role.findUnique({
      where: { id: req.params.id },
      include: { permissions: { select: { id: true } } },
    });

    if (!source) {
      return next(new AppError(`Role with ID ${req.params.id} does not exist`, 404));
    }

    const baseName = (req.body.name || `${source.name} (Copy)`).trim();
    const existing = await prisma.role.findUnique({ where: { name: baseName } });
    if (existing) {
      return next(new AppError(`A role named "${baseName}" already exists`, 400));
    }

    const state = (await prisma.dataLookup.findUnique({
      where: { value: CommonObjectState.ACTIVE },
    })) as unknown as DataLookup;
    const type = (await prisma.dataLookup.findUnique({
      where: { value: RoleType.CUSTOM },
    })) as unknown as DataLookup;

    const cloned = await prisma.role.create({
      data: {
        name: baseName,
        description:
          typeof req.body.description === "string"
            ? req.body.description
            : source.description,
        stateId: state.id,
        typeId: type.id,
        ...(source.allowedFileTypes ? { allowedFileTypes: source.allowedFileTypes } : {}),
        permissions: {
          connect: source.permissions.map((p) => ({ id: p.id })),
        },
      },
      include: {
        type: true,
        state: true,
        permissions: {
          orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
        },
        _count: { select: { staffs: true } },
      },
    });

    await logActivity(
      {
        action: ActivityAction.CREATE,
        entity: ActivityEntity.ROLE,
        entityId: cloned.id,
        description: `Cloned role "${source.name}" as "${cloned.name}"`,
        metadata: { sourceRoleId: source.id, permissionCount: cloned.permissions.length },
      },
      req
    );

    sendSuccessResponse(res, { role: cloned });
  }
);

export const updateRole = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { name, description, permissions, allowedFileTypes } = req.body;
    let role = await prisma.role.findUnique({
      where: { id: req.params.id },
      include: { type: true, permissions: true },
    });

    if (!role) {
      return next(
        new AppError(`Role with ID ${req.params.id} does not exist`, 404)
      );
    }

    const isOwnerRole = role.type?.value === RoleType.OWNER;

    const updatedData: any = {};
    if (typeof name === "string" && name.trim()) {
      const trimmed = name.trim();
      if (trimmed !== role.name) {
        const dup = await prisma.role.findUnique({ where: { name: trimmed } });
        if (dup) {
          return next(new AppError(`A role named "${trimmed}" already exists`, 400));
        }
        updatedData.name = trimmed;
      }
    }
    if (typeof description === "string") {
      updatedData.description = description;
    }

    if (allowedFileTypes !== undefined) {
      if (isOwnerRole && Array.isArray(allowedFileTypes) && allowedFileTypes.length > 0) {
        return next(
          new AppError(
            "The Owner system role retains access to all document types automatically.",
            400
          )
        );
      }
      updatedData.allowedFileTypes =
        Array.isArray(allowedFileTypes) && allowedFileTypes.length > 0
          ? allowedFileTypes
          : null;
    }

    let permissionsToAdd: string[] = [];
    let permissionsToRemove: string[] = [];

    if (Array.isArray(permissions)) {
      if (isOwnerRole) {
        return next(
          new AppError(
            "The Owner system role retains all system permissions automatically and cannot be restricted.",
            400
          )
        );
      }

      const existingIds = role.permissions.map((p) => p.id);
      const nextSet = new Set(permissions);
      const existingSet = new Set(existingIds);

      permissionsToAdd = permissions.filter((id: string) => !existingSet.has(id));
      permissionsToRemove = existingIds.filter((id) => !nextSet.has(id));

      updatedData.permissions = {
        ...(permissionsToAdd.length > 0
          ? { connect: permissionsToAdd.map((id) => ({ id })) }
          : {}),
        ...(permissionsToRemove.length > 0
          ? { disconnect: permissionsToRemove.map((id) => ({ id })) }
          : {}),
      };
    }

    role = await prisma.role.update({
      where: { id: req.params.id },
      data: updatedData,
      include: {
        type: true,
        state: true,
        permissions: {
          where: { codeName: { in: ALL_PERMISSION_CODES } },
          orderBy: [{ sortOrder: "asc" }, { codeName: "asc" }],
        },
        _count: { select: { staffs: true } },
      },
    });

    await logActivity(
      {
        action: ActivityAction.UPDATE,
        entity: ActivityEntity.ROLE,
        entityId: role.id,
        description: `Updated role "${role.name}" (+${permissionsToAdd.length} / -${permissionsToRemove.length} permissions)`,
        metadata: {
          addedCount: permissionsToAdd.length,
          removedCount: permissionsToRemove.length,
          nameUpdated: Boolean(name),
        },
      },
      req
    );

    sendSuccessResponse(res, { role });
  }
);

export const deleteRole = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const role = await prisma.role.findUnique({
      where: { id: req.params.id },
      include: {
        type: true,
        _count: { select: { staffs: true } },
      },
    });

    if (!role) {
      return next(
        new AppError(`Role with ID ${req.params.id} does not exist`, 404)
      );
    }

    if (role.type?.value && PROTECTED_SYSTEM_ROLE_TYPES.has(role.type.value)) {
      return next(
        new AppError(`System role "${role.name}" cannot be deleted.`, 400)
      );
    }

    if (role._count.staffs > 0) {
      return next(
        new AppError(
          `Cannot delete "${role.name}" because ${role._count.staffs} staff member(s) are currently assigned to it. Reassign those staff members first.`,
          400
        )
      );
    }

    await prisma.role.delete({ where: { id: role.id } });

    await logActivity(
      {
        action: ActivityAction.DELETE,
        entity: ActivityEntity.ROLE,
        entityId: role.id,
        description: `Deleted role "${role.name}"`,
      },
      req
    );

    sendSuccessResponse(res, { deleted: true, id: role.id });
  }
);
