import { NextFunction, Request, Response } from "express";
import { GetMembersQueryParams } from "../interfaces/query-params.interface";
import prisma from "../../../config/db.config";
import { catchAsync } from "../../../config/error.config";
import AppError from "../../../shared/errors/app.error";
import { DataLookup } from "@prisma/client";
import { CommonObjectState, MemberType } from "../../data-lookup/enums/data-lookup.enum";
import { sendSuccessResponse, sendPaginatedResponse } from "../../../shared/helpers/response.helper";
import {
  assertMemberFileTypesAllowed,
  persistMemberFileRecords,
} from "../../../shared/helpers/member-file-upload.helper";
import { logActivity, ActivityAction, ActivityEntity } from "../../../shared/services/activity.service";
import { CertificateService } from "../../../shared/services/certificate.service";
import { autoPopulateMissingContactPersonForMember } from "../../../shared/services/contact-person-matcher.service";
import { CertificateLetterService } from "../../../shared/services/certificate-letter.service";
import { staffHasPermission } from "../../auth/middlewares/auth.middleware";
import { MemberPermission } from "../../permission/enums/permission.enum";
import {
  getDeletedStateIds,
  getHardDeleteEligibilityMap,
  isDeletedStateValue,
  resolveDeletedStateLookup,
} from "../../../shared/helpers/member-state.helper";

// Helper to get allowed ministry fellowship IDs for current staff by email
async function getAllowedMinistryIdsByEmail(email: string): Promise<string[]> {
  const staff = await prisma.staff.findUnique({
    where: { email },
    select: { id: true },
  });
  if (!staff) return [];

  // Use junction table to read linked fellowships; cast prisma to any to bypass outdated types
  const links = await (prisma as any).staffFellowship.findMany({
    where: { staffId: staff.id },
    select: { fellowshipId: true },
  });

  return (links as Array<{ fellowshipId: string }>).map((l) => l.fellowshipId);
}

// Utility: read allowed fellowships from request or junction table
async function getAllowedFellowshipIdsFromReq(req: Request): Promise<string[]> {
  const reqAny = req as any;
  const pre = reqAny.rbac?.allowedFellowshipIds as string[] | undefined;
  if (pre && pre.length > 0) return pre;
  const email = reqAny.staff?.email as string | undefined;
  if (!email) return [];
  return getAllowedMinistryIdsByEmail(email);
}

async function assertAccessToMember(req: Request, memberId: string) {
  const reqAny = (req as any);
  if (reqAny.isAdminRole) return; // full access

  // Fetch member to check fellowship scope and active flag
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: { councilFellowshipId: true, isActive: true },
  });
  if (!member) throw new AppError(`Member with ID ${memberId} does not exist`, 400);

  // All non-admins: must be within assigned council fellowships
  const allowedFellowshipIds = await getAllowedFellowshipIdsFromReq(req);
  if (
    Array.isArray(allowedFellowshipIds) &&
    allowedFellowshipIds.length > 0 &&
    !allowedFellowshipIds.includes((member as any).councilFellowshipId)
  ) {
    throw new AppError("Access denied: You do not have access to this council fellowship", 403);
  }

  // Active-only users cannot view/act on inactive members
  if (reqAny?.rbac?.activeOnly && member.isActive === false) {
    throw new AppError("Access denied: Inactive records are not visible", 403);
  }
}

export const getAllInactiveMembers = catchAsync(async (req: Request, res: Response) => {
  // Admins see all; scoped users see none unless they have deactivate permission, which is handled by route guard
  const reqAny = req as any;
  const isAdmin = !!reqAny.isAdminRole;

  console.log(`getAllInactiveMembers: isAdmin=${isAdmin}, user email=${reqAny.staff?.email}`);

  const [inactiveState, deletedStateIds] = await Promise.all([
    prisma.dataLookup.findFirst({ where: { value: CommonObjectState.IN_ACTIVE } }) as unknown as Promise<DataLookup>,
    getDeletedStateIds(),
  ]);

  let where: any = {
    AND: [
      {
        OR: [
          { isActive: false },
          { stateId: inactiveState?.id }
        ]
      },
      deletedStateIds.length > 0 ? { stateId: { notIn: deletedStateIds } } : {}
    ]
  };
  console.log(`getAllInactiveMembers: where clause:`, JSON.stringify(where, null, 2));
  if (!isAdmin) {
    const allowedFellowshipIds: string[] = reqAny.rbac?.allowedFellowshipIds ?? [];
    where = {
      ...where,
      ...(allowedFellowshipIds.length > 0 ? { councilFellowshipId: { in: allowedFellowshipIds } } : { id: { in: [] } }),
    };
  }

  const members = await prisma.member.findMany({
    where,
    include: {
      type: true,
      boardMembers: { include: { title: true } },
      previousType: true,
      state: true,
      region: true,
      reports: true,
    }
  });

  console.log(`getAllInactiveMembers: found ${members.length} inactive members`);
  console.log(`getAllInactiveMembers: first few members:`, members.slice(0, 3).map(m => ({ id: m.id, name: m.name, isActive: m.isActive, stateId: m.stateId })));

  // Also check total count of inactive members
  const totalInactive = await prisma.member.count({ where: { isActive: false } });
  console.log(`getAllInactiveMembers: total inactive members in DB: ${totalInactive}`);

  const responseData = {
    status: "success",
    data: { members },
  };
  console.log(`getAllInactiveMembers: sending response with ${members.length} members`);

  sendSuccessResponse(res, { members });
});

export const getInactiveCount = catchAsync(async (req: Request, res: Response) => {
  const reqAny = req as any;
  const isAdmin = !!reqAny.isAdminRole;

  const [inactiveState, deletedStateIds] = await Promise.all([
    prisma.dataLookup.findFirst({ where: { value: CommonObjectState.IN_ACTIVE } }) as unknown as Promise<DataLookup>,
    getDeletedStateIds(),
  ]);

  let where: any = {
    AND: [
      {
        OR: [
          { isActive: false },
          { stateId: inactiveState?.id }
        ]
      },
      deletedStateIds.length > 0 ? { stateId: { notIn: deletedStateIds } } : {}
    ]
  };
  if (!isAdmin) {
    const allowedFellowshipIds: string[] = reqAny.rbac?.allowedFellowshipIds ?? [];
    where = {
      AND: [
        where,
        ...(allowedFellowshipIds.length > 0 ? [{ councilFellowshipId: { in: allowedFellowshipIds } }] : [{ id: { in: [] } }]),
      ]
    };
  }

  const count = await prisma.member.count({ where });
  console.log(`getInactiveCount: ${count} (Admin: ${isAdmin})`);
  sendSuccessResponse(res, { count });
});

// Soft delete a member (mark as inactive)
export const softDeleteMember = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  await assertAccessToMember(req, req.params.id);
  const { id } = req.params;
  const inactiveState = await prisma.dataLookup.findFirst({
    where: { value: CommonObjectState.IN_ACTIVE },
  }) as unknown as DataLookup;

  const member = await prisma.member.update({
    where: { id },
    data: {
      isActive: false,
      stateId: inactiveState.id,
      reasonForInactive: req.body.reason || "Marked inactive by admin",
    },
    include: {
      boardMembers: { include: { title: true } },
      type: true,
      previousType: true,
      state: true,
      region: true,
      reports: true,
      councilFellowship: true,
    },
  });

  // Log activity
  await logActivity({
    action: ActivityAction.UPDATE,
    entity: ActivityEntity.MEMBER,
    entityId: member.id,
    description: `Soft deleted member ${member.name}`,
    metadata: { memberId: member.id, name: member.name, reason: req.body.reason },
  }, req);

  sendSuccessResponse(res, { member });
});

// Restore a member (mark as active)
export const restoreMember = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  await assertAccessToMember(req, req.params.id);
  const { id } = req.params;
  const activeState = await prisma.dataLookup.findFirst({
    where: { value: CommonObjectState.ACTIVE },
  }) as unknown as DataLookup;

  const member = await prisma.member.update({
    where: { id },
    data: {
      isActive: true,
      stateId: activeState.id,
      reasonForInactive: null,
    },
    include: {
      boardMembers: { include: { title: true } },
      type: true,
      previousType: true,
      state: true,
      region: true,
      reports: true,
      councilFellowship: true,
    },
  });

  // Log activity
  await logActivity({
    action: ActivityAction.UPDATE,
    entity: ActivityEntity.MEMBER,
    entityId: member.id,
    description: `Restored member ${member.name}`,
    metadata: { memberId: member.id, name: member.name },
  }, req);

  sendSuccessResponse(res, { member });
});

// Get inactive members (paginated)
export const getInactiveMembers = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  const { page = 1, limit = 10 } = req.query as any;
  const reqAny = req as any;
  const isAdmin = !!reqAny.isAdminRole;

  let where: any = {
    AND: [
      {
        OR: [
          { isActive: false },
          { state: { value: CommonObjectState.IN_ACTIVE } }
        ]
      },
      {
        state: {
          value: { not: CommonObjectState.DELETED }
        }
      }
    ]
  };
  if (!isAdmin) {
    const allowedFellowshipIds: string[] = reqAny.rbac?.allowedFellowshipIds ?? [];
    where = {
      AND: [
        where,
        ...(allowedFellowshipIds.length > 0 ? [{ councilFellowshipId: { in: allowedFellowshipIds } }] : [{ id: { in: [] } }]),
      ]
    };
  }

  const members = await prisma.member.findMany({
    where,
    skip: (Number(page) - 1) * Number(limit),
    take: Number(limit),
    include: {
      type: true,
      boardMembers: { include: { title: true } },
      previousType: true,
      state: true,
      region: true,
      reports: true,
    }
  });

  const total = await prisma.member.count({
    where,
  });

  sendPaginatedResponse(res, { members }, { page: Number(page), limit: Number(limit), total, totalPages: Math.ceil(total / Number(limit)) });
});

// Main getMembers
export const getMembers = catchAsync(
  async (
    req: Request, 
    res: Response,
    next: NextFunction
  ) => {
    const query = req.query as unknown as GetMembersQueryParams;
    const page = Number(query._page) || 1;
    const limit = Number(query._limit) || 5;
    const skip = (page - 1) * limit;

    const reqAny = req as any;
    const userEmail = (reqAny.staff?.email ?? reqAny.user?.email) as string | undefined;
    if (!userEmail) {
      return next(new AppError("User email not found in request", 401));
    }

    // Prefer RBAC precomputed fellowship scope if present
    const allowedFellowshipIds = reqAny.rbac?.allowedFellowshipIds?.length
      ? reqAny.rbac.allowedFellowshipIds
      : [] // await getAllowedMinistryIdsByEmail(userEmail);

    const filters = {
      ...(req as any).filters,
    } as any;

    const [members, total] = await Promise.all([
      prisma.member.findMany({
        where: filters,
        include: {
          boardMembers: { include: { title: true } },
          type: true,
          previousType: true,
          state: true,
          region: true,
          reports: {
            include: {
              status: true
            }
          },
          councilFellowship: true,
        },
        take: limit,
        skip,
      }),
      prisma.member.count({
        where: filters,
      }),
    ]);

    sendPaginatedResponse(res, { members }, { page, limit, total });
  }
);

// Get single member
export const getMember = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    await assertAccessToMember(req, req.params.id);
    const member = await prisma.member.findUnique({
      where: { id: req.params.id },
      include: {
        boardMembers: { include: { title: true } },
        type: true,
        previousType: true,
        state: true,
        region: true,
        reports: true,
        councilFellowship: true,
        contactPerson: true,
      },
    });

    if (!member) {
      return next(
        new AppError(`Member with ID ${req.params.id} does not exist`, 400)
      );
    }

    sendSuccessResponse(res, { member });
  }
);

// Create member
export const createMember = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const reqAny = req as any;
    let {
      name,
      nameEn,
      country,
      regionId,
      city,
      subcity,
      zone,
      district,
      houseNumber,
      poBoxNumber,
      email,
      phoneNumber,
      certificateNo,
      certificateIssuedDate,
      isInEthiopia,
      councilFellowshipId,
      typeId,
      stateId,
      boardMembers,
      memberFiles,
      memberCategoryId,
      contactPersonFullName,
      contactPersonPhoneNumber,
      contactPersonEmail,
    } = req.body;

    // Non-admins can only create inside their assigned fellowships
    if (!reqAny.isAdminRole) {
      const allowedFellowshipIds = await getAllowedFellowshipIdsFromReq(req);
      if (
        Array.isArray(allowedFellowshipIds) &&
        allowedFellowshipIds.length > 0 &&
        (!councilFellowshipId || !allowedFellowshipIds.includes(councilFellowshipId))
      ) {
        return next(new AppError("Access denied: You cannot create outside your council fellowships", 403));
      }
    }

    boardMembers = JSON.parse(boardMembers);

    if (Array.isArray(memberFiles) && memberFiles.length > 0) {
      assertMemberFileTypesAllowed(req, memberFiles);
    }

    if (!stateId) {
      const state = (await prisma.dataLookup.findFirst({
        where: { value: CommonObjectState.ACTIVE },
      })) as unknown as DataLookup;
      stateId = state.id;
    }

    const member = await prisma.member.create({
      data: {
        name,
        ...(nameEn ? { nameEn } : {}),
        councilFellowshipId,
        certificateNo,
        certificateIssuedDate: new Date(certificateIssuedDate),
        isInEthiopia: isInEthiopia == 'true',
        country,
        ...(regionId && { regionId }),
        city,
        subcity: subcity || "",
        zone: zone || "",
        district: district || "",
        houseNumber: houseNumber || "",
        poBoxNumber: poBoxNumber || "",
        email: email || "",
        phoneNumber: phoneNumber || "",
        typeId,
        stateId,
        ...(memberCategoryId ? { memberCategoryId } : {}),
        boardMembers: {
          create: boardMembers,
        },
        ...(contactPersonFullName && contactPersonPhoneNumber ? {
          contactPerson: {
            create: {
              fullName: contactPersonFullName,
              phoneNumber: contactPersonPhoneNumber,
              email: contactPersonEmail || null,
            }
          }
        } : {}),
      },
      include: {
        boardMembers: { include: { title: true } },
        contactPerson: true,
        type: true,
        previousType: true,
        state: true,
        region: true,
        reports: true,
      },
    });

    if (!(contactPersonFullName && contactPersonPhoneNumber)) {
      const matchResult = await autoPopulateMissingContactPersonForMember(member.id);
      if (matchResult.contactPerson) {
        (member as any).contactPerson = matchResult.contactPerson;
      }
    }

    if (Array.isArray(memberFiles) && memberFiles.length > 0) {
      await persistMemberFileRecords(member.id, memberFiles);
    }

    // Log activity
    await logActivity({
      action: ActivityAction.CREATE,
      entity: ActivityEntity.MEMBER,
      entityId: member.id,
      description: `Created member ${name} with certificate ${certificateNo}`,
      metadata: { name, certificateNo, councilFellowshipId, typeId },
    }, req);

    // Auto-create initial REGISTERED action state
    const staffId = (req as any).staff?.id as string | undefined;
    if (staffId) {
      await (prisma as any).actionState.create({
        data: {
          entityType: "MEMBER",
          entityId: member.id,
          state: "REGISTERED",
          note: "Member registered",
          performedBy: staffId,
        },
      });
    }

    sendSuccessResponse(res, { member });
  }
);

// Update member
export const updateMember = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    await assertAccessToMember(req, req.params.id);
    const {
      name,
      nameEn,
      certificateNo,
      certificateIssuedDate,
      isInEthiopia,
      councilFellowshipId,
      memberCategoryId,
      regionId,
      stateId,
      phoneNumber,
      email,
      typeId,
      boardMembers,
      city,
      subcity,
      zone,
      district,
      houseNumber,
      poBoxNumber,
      contactPersonFullName,
      contactPersonPhoneNumber,
      contactPersonEmail,
    } = req.body;
    const memberId = req.params.id;
    const bodyKeys = Object.keys(req.body || {});
    const isBoardOnlyUpdate =
      bodyKeys.length > 0 && bodyKeys.every((k) => k === "boardMembers");

    if (!isBoardOnlyUpdate && !staffHasPermission(req, MemberPermission.MEMBER_UPDATE_PROFILE)) {
      return next(
        new AppError("You're not allowed to edit member profile fields (missing: member.update_profile)", 403)
      );
    }
    if (boardMembers !== undefined && !staffHasPermission(req, MemberPermission.MEMBER_MANAGE_BOARD)) {
      return next(
        new AppError("You're not allowed to manage member board members (missing: member.manage_board)", 403)
      );
    }

    let currentMember = await prisma.member.findUnique({
      where: { id: memberId },
      include: { contactPerson: true, state: true },
    });
    if (!currentMember) {
      return next(
        new AppError(`Member with ID ${memberId} does not exist`, 400)
      );
    }

    // RBAC: prevent moving to out-of-scope fellowship for non-admins
    const reqAny = req as any;
    if (!reqAny.isAdminRole && councilFellowshipId) {
      const allowedFellowshipIds = await getAllowedFellowshipIdsFromReq(req);
      if (
        Array.isArray(allowedFellowshipIds) &&
        allowedFellowshipIds.length > 0 &&
        !allowedFellowshipIds.includes(councilFellowshipId)
      ) {
        return next(new AppError("Access denied: You cannot move member to an out-of-scope fellowship", 403));
      }
    }

    let updatedData: any = { isInEthiopia: Boolean(isInEthiopia) };
    if (typeId && typeId !== currentMember.typeId) {
      updatedData.previousTypeId = currentMember.typeId;
      updatedData.typeChangedAt = new Date();
      updatedData.typeId = typeId;
    } else if (typeId) {
      updatedData.typeId = typeId;
    }
    if (regionId) updatedData.regionId = regionId;
    if (stateId) {
      const targetState = await prisma.dataLookup.findUnique({
        where: { id: stateId },
      });
      if (!targetState) {
        return next(new AppError("Invalid member state", 400));
      }
      if (
        isDeletedStateValue(targetState.value) &&
        !isDeletedStateValue(currentMember.state?.value)
      ) {
        return next(
          new AppError(
            "Use the Move to Trash action to mark a member as Deleted.",
            400
          )
        );
      }
      updatedData.stateId = stateId;
      if (targetState.value === CommonObjectState.ACTIVE) {
        updatedData.isActive = true;
        updatedData.reasonForInactive = null;
      } else if (
        targetState.value === CommonObjectState.DRAFT ||
        targetState.value === CommonObjectState.IN_ACTIVE ||
        isDeletedStateValue(targetState.value)
      ) {
        updatedData.isActive = false;
      }
    }
    if (name) updatedData.name = name;
    if (nameEn !== undefined) updatedData.nameEn = nameEn;
    updatedData.email = email;
    updatedData.phoneNumber = phoneNumber;
    updatedData.city = city;
    updatedData.subcity = subcity;
    updatedData.zone = zone;
    updatedData.district = district;
    updatedData.houseNumber = houseNumber;
    updatedData.poBoxNumber = poBoxNumber;
    if (certificateNo) updatedData.certificateNo = certificateNo;
    if (certificateIssuedDate)
      updatedData.certificateIssuedDate = new Date(certificateIssuedDate);
    if (councilFellowshipId)
      updatedData.councilFellowshipId = councilFellowshipId;
    if (memberCategoryId) updatedData.memberCategoryId = memberCategoryId;

    const hasContactPersonFields =
      Object.prototype.hasOwnProperty.call(req.body, "contactPersonFullName") ||
      Object.prototype.hasOwnProperty.call(req.body, "contactPersonPhoneNumber") ||
      Object.prototype.hasOwnProperty.call(req.body, "contactPersonEmail");

    if (contactPersonFullName && contactPersonPhoneNumber) {
      updatedData.contactPerson = {
        upsert: {
          create: {
            fullName: contactPersonFullName,
            phoneNumber: contactPersonPhoneNumber,
            email: contactPersonEmail || null,
          },
          update: {
            fullName: contactPersonFullName,
            phoneNumber: contactPersonPhoneNumber,
            email: contactPersonEmail || null,
          },
        },
      };
    } else if (hasContactPersonFields && currentMember.contactPerson) {
      // Cleared explicitly in request payload
      updatedData.contactPerson = {
        delete: true,
      };
    }

    if (boardMembers) {
      // 1. Get existing board member IDs for the member
      const existingIds = await prisma.boardMember.findMany({
        where: { memberId: req.params.id },
        select: { id: true },
      });
      const incomingIds = boardMembers.map((bm: { id: string }) => bm.id);

      // 2. Identify and delete board members not present in the new list
      const toDelete = existingIds
        .filter((existing) => !incomingIds.includes(existing.id))
        .map((e) => e.id);

      if (toDelete.length > 0) {
        await prisma.boardMember.deleteMany({
          where: { id: { in: toDelete } },
        });
      }

      // 3. Upsert (update or create) the remaining ones
      console.log('boardMembers update debug', { 
        incomingCount: boardMembers.length, 
        existingCount: existingIds.length,
        toDeleteCount: toDelete.length,
        toDeleteIds: toDelete 
      });

      await Promise.all(
        boardMembers.map(
          async (boardMember: {
            id: string;
            fullName: string;
            fullNameEn?: string;
            phoneNumber: string;
            titleId?: string;
          }) => {
            await prisma.boardMember.upsert({
              where: { id: boardMember.id },
              update: {
                fullName: boardMember.fullName,
                ...(boardMember.fullNameEn ? { fullNameEn: boardMember.fullNameEn } : {}),
                phoneNumber: boardMember.phoneNumber,
                ...(boardMember.titleId ? { titleId: boardMember.titleId } : {}),
              },
              create: {
                councilFellowshipId: currentMember.councilFellowshipId,
                memberId: currentMember?.id,
                fullName: boardMember.fullName,
                ...(boardMember.fullNameEn ? { fullNameEn: boardMember.fullNameEn } : {}),
                phoneNumber: boardMember.phoneNumber,
                ...(boardMember.titleId ? { titleId: boardMember.titleId } : {}),
              },
            });
          }
        )
      );
    }
    const member = await prisma.member.update({
      where: { id: req.params.id },
      data: { ...updatedData },
      include: {
        boardMembers: { include: { title: true } },
        contactPerson: true,
        type: true,
        previousType: true,
        state: true,
        region: true,
        reports: true,
      },
    });

    // Auto-match missing ContactPerson from updated phone/board members unless user explicitly cleared it
    if (!member.contactPerson && !updatedData.contactPerson?.delete) {
      const matchResult = await autoPopulateMissingContactPersonForMember(member.id);
      if (matchResult.contactPerson) {
        (member as any).contactPerson = matchResult.contactPerson;
      }
    }

    const changes: Record<string, { old: any, new: any }> = {};

    const trackChange = (field: string, oldVal: any, newVal: any) => {
      if (newVal !== undefined && oldVal !== newVal) {
        changes[field] = { old: oldVal || null, new: newVal || null };
      }
    };
    
    // Core fields
    trackChange("phoneNumber", currentMember.phoneNumber, phoneNumber);
    trackChange("regionId", currentMember.regionId, regionId);
    trackChange("stateId", currentMember.stateId, stateId);
    trackChange("city", currentMember.city, city);
    trackChange("subcity", currentMember.subcity, subcity);
    trackChange("zone", currentMember.zone, zone);
    trackChange("district", currentMember.district, district);
    trackChange("houseNumber", currentMember.houseNumber, houseNumber);
    trackChange("poBoxNumber", currentMember.poBoxNumber, poBoxNumber);
    trackChange("typeId", currentMember.typeId, typeId);
    trackChange("memberCategoryId", currentMember.memberCategoryId, memberCategoryId);
    
    if (contactPersonFullName && contactPersonPhoneNumber) {
       const cpOldName = currentMember.contactPerson?.fullName;
       const cpOldPhone = currentMember.contactPerson?.phoneNumber;
       if (cpOldName !== contactPersonFullName || cpOldPhone !== contactPersonPhoneNumber) {
           changes["contactPerson"] = {
               old: currentMember.contactPerson ? `${cpOldName} (${cpOldPhone})` : null,
               new: `${contactPersonFullName} (${contactPersonPhoneNumber})`
           };
       }
    } else if (updatedData.contactPerson?.delete) {
       changes["contactPerson"] = {
           old: currentMember.contactPerson ? `${currentMember.contactPerson.fullName} (${currentMember.contactPerson.phoneNumber})` : null,
           new: null
       };
    }

    // Log activity
    await logActivity({
      action: ActivityAction.UPDATE,
      entity: ActivityEntity.MEMBER,
      entityId: member.id,
      description: `Updated member ${member.name}`,
      metadata: { 
        memberId: member.id, 
        name: member.name, 
        certificateNo: member.certificateNo, 
        changes: Object.keys(changes).length > 0 ? changes : undefined 
      },
    }, req);

    sendSuccessResponse(res, { member });
  }
);

// Activate member
export const activeMember = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    await assertAccessToMember(req, req.params.id);
    let member = await prisma.member.findUnique({
      where: { id: req.params.id },
      include: {},
    });
    if (!member) {
      return next(
        new AppError(`Member with ID ${req.params.id} does not exist`, 400)
      );
    }
    const activeState = (await prisma.dataLookup.findFirst({
      where: { value: CommonObjectState.ACTIVE },
    })) as unknown as DataLookup;

    member = await prisma.member.update({
      where: { id: req.params.id },
      data: {
        stateId: activeState.id,
        isActive: true,
        reasonForInactive: null,
      },
      include: {
        boardMembers: { include: { title: true } },
        type: true,
        previousType: true,
        state: true,
        region: true,
        reports: true,
      },
    });

    // Log activity
    await logActivity({
      action: ActivityAction.UPDATE,
      entity: ActivityEntity.MEMBER,
      entityId: member.id,
      description: `Activated member ${member.name}`,
      metadata: { memberId: member.id, name: member.name },
    }, req);

    sendSuccessResponse(res, { member });
  }
);

// Inactivate member
export const inactiveMember = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    await assertAccessToMember(req, req.params.id);
    const { reason } = req.body;
    let member = await prisma.member.findUnique({
      where: { id: req.params.id },
      include: {},
    });
    if (!member) {
      return next(
        new AppError(`Member with ID ${req.params.id} does not exist`, 400)
      );
    }
    const inactiveState = (await prisma.dataLookup.findFirst({
      where: { value: CommonObjectState.IN_ACTIVE },
    })) as unknown as DataLookup;

    member = await prisma.member.update({
      where: { id: req.params.id },
      data: {
        stateId: inactiveState.id,
        isActive: false,
        reasonForInactive: reason,
      },
      include: {
        boardMembers: { include: { title: true } },
        type: true,
        previousType: true,
        state: true,
        region: true,
        reports: true,
      },
    });

    // Log activity
    await logActivity({
      action: ActivityAction.UPDATE,
      entity: ActivityEntity.MEMBER,
      entityId: member.id,
      description: `Inactivated member ${member.name}`,
      metadata: { memberId: member.id, name: member.name, reason },
    }, req);

    sendSuccessResponse(res, { member });
  }
);


export const verifyCertificatePublic = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { certificateNo } = req.params;

    if (!certificateNo) {
      return next(new AppError("Certificate number is required", 400));
    }

    const member = await prisma.member.findUnique({
      where: { certificateNo },
      include: { councilFellowship: true, state: true },
    });

    if (!member || !member.isActive || isDeletedStateValue(member.state?.value)) {
      return sendSuccessResponse(res, { isValid: false, message: "Certificate not found or revoked" });
    }

    sendSuccessResponse(res, {
      isValid: true,
      member: {
        name: member.name,
        nameEn: member.nameEn,
        certificateNo: member.certificateNo,
        certificateIssuedDate: member.certificateIssuedDate,
        councilFellowshipName: member.councilFellowship?.name,
      }
    });
  }
);

export const checkCertificateNumber = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { certificateNo } = req.params;

    if (!certificateNo) {
      return next(new AppError("Certificate number is required", 400));
    }

    const existingMember = await prisma.member.findUnique({
      where: { certificateNo },
      select: { id: true, name: true },
    });

    sendSuccessResponse(res, { exists: !!existingMember, member: existingMember ? { id: existingMember.id, name: existingMember.name } : null });
  }
);

export const getDeletedCount = catchAsync(async (req: Request, res: Response) => {
  const reqAny = req as any;
  const isAdmin = !!reqAny.isAdminRole;
  const deletedStateIds = await getDeletedStateIds();

  if (deletedStateIds.length === 0) {
    return sendSuccessResponse(res, { count: 0 });
  }

  const where: any = {
    stateId: { in: deletedStateIds },
  };
  if (!isAdmin) {
    const allowedFellowshipIds: string[] = reqAny.rbac?.allowedFellowshipIds ?? [];
    if (allowedFellowshipIds.length > 0) {
      where.councilFellowshipId = { in: allowedFellowshipIds };
    } else {
      where.id = { in: [] };
    }
  }

  const count = await prisma.member.count({ where });
  sendSuccessResponse(res, { count });
});

export const permanentlyDeleteMember = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  await assertAccessToMember(req, req.params.id);

  const { id } = req.params;
  const deletedState = await resolveDeletedStateLookup();

  if (!deletedState) {
    return next(new AppError("Deleted state not configured in system", 500));
  }

  const currentMember = await prisma.member.findUnique({
    where: { id },
    include: { state: true },
  });
  if (!currentMember) {
    return next(new AppError(`Member with ID ${id} not found`, 404));
  }
  if (isDeletedStateValue(currentMember.state?.value)) {
    return next(new AppError("Member is already in Trash (Deleted).", 400));
  }

  const reasonForInactive =
    typeof req.body?.reason === "string" && req.body.reason.trim()
      ? req.body.reason.trim()
      : currentMember.reasonForInactive || "Moved to trash";

  const staffId = (req as any).staff?.id as string | undefined;

  const member = await prisma.$transaction(async (tx) => {
    const updated = await tx.member.update({
      where: { id },
      data: {
        isActive: false,
        stateId: deletedState.id,
        reasonForInactive,
      },
      include: {
        boardMembers: { include: { title: true } },
        type: true,
        previousType: true,
        state: true,
        region: true,
        reports: true,
        councilFellowship: true,
      },
    });

    await tx.churchUser.updateMany({
      where: { memberId: id, isActive: true },
      data: { isActive: false },
    });

    if (staffId) {
      await tx.actionState.create({
        data: {
          entityType: "MEMBER",
          entityId: id,
          state: "DELETED",
          note: reasonForInactive,
          performedBy: staffId,
        },
      });
    }

    return updated;
  });

  await logActivity({
    action: ActivityAction.DELETE,
    entity: ActivityEntity.MEMBER,
    entityId: member.id,
    description: `Moved member ${member.name} to Trash (${reasonForInactive})`,
    metadata: { memberId: member.id, reasonForInactive, softDelete: true },
  }, req);

  res.status(200).json({
    status: "success",
    data: { member },
  });
});

// Get Deleted members (paginated)
export const getDeletedMembers = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  const reqAny = req as any;
  const isAdmin = !!reqAny.isAdminRole;
  const { page = 1, limit = 10, _search, search } = req.query as any;
  const searchTerm = typeof (_search ?? search) === "string" ? (_search ?? search).trim() : "";

  const deletedStateIds = await getDeletedStateIds();
  if (deletedStateIds.length === 0) {
    return sendPaginatedResponse(res, { members: [] }, { page: 1, limit: Number(limit), total: 0, totalPages: 0 });
  }

  const where: any = {
    stateId: { in: deletedStateIds },
  };
  if (!isAdmin) {
    const allowedFellowshipIds: string[] = reqAny.rbac?.allowedFellowshipIds ?? [];
    if (allowedFellowshipIds.length > 0) {
      where.councilFellowshipId = { in: allowedFellowshipIds };
    } else {
      where.id = { in: [] };
    }
  }
  if (searchTerm) {
    where.OR = [
      { name: { contains: searchTerm } },
      { nameEn: { contains: searchTerm } },
      { certificateNo: { contains: searchTerm } },
      { city: { contains: searchTerm } },
    ];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 10));

  const [members, total] = await Promise.all([
    prisma.member.findMany({
      where,
      skip: (pageNum - 1) * limitNum,
      take: limitNum,
      orderBy: { updatedAt: "desc" },
      include: {
        type: true,
        boardMembers: { include: { title: true } },
        previousType: true,
        state: true,
        region: true,
        reports: true,
        councilFellowship: true,
      },
    }),
    prisma.member.count({ where }),
  ]);

  const eligibilityMap = await getHardDeleteEligibilityMap(members.map((m) => m.id));
  const enriched = members.map((m) => {
    const elig = eligibilityMap.get(m.id) ?? { canHardDelete: true, blockReasons: [] };
    return {
      ...m,
      canHardDelete: elig.canHardDelete,
      hardDeleteBlockReasons: elig.blockReasons,
    };
  });

  sendPaginatedResponse(
    res,
    { members: enriched },
    { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) }
  );
});

export const restoreDeletedToInactive = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  await assertAccessToMember(req, req.params.id);
  const { id } = req.params;

  const existing = await prisma.member.findUnique({
    where: { id },
    include: { state: true },
  });
  if (!existing) {
    return next(new AppError(`Member with ID ${id} not found`, 404));
  }
  if (!isDeletedStateValue(existing.state?.value)) {
    return next(new AppError("Member is not in Trash (Deleted).", 400));
  }

  const inactiveState = await prisma.dataLookup.findFirst({
    where: { value: CommonObjectState.IN_ACTIVE },
  }) as unknown as DataLookup;

  if (!inactiveState) {
    return next(new AppError("Inactive state configuration missing", 500));
  }

  const staffId = (req as any).staff?.id as string | undefined;
  const restoreNote =
    typeof req.body?.reason === "string" && req.body.reason.trim()
      ? req.body.reason.trim()
      : "Restored from Trash to Inactive";

  const member = await prisma.$transaction(async (tx) => {
    const updated = await tx.member.update({
      where: { id },
      data: {
        isActive: false,
        stateId: inactiveState.id,
        reasonForInactive: restoreNote,
      },
      include: {
        type: true,
        state: true,
        councilFellowship: true,
      },
    });

    if (staffId) {
      await tx.actionState.create({
        data: {
          entityType: "MEMBER",
          entityId: id,
          state: "RESTORED_FROM_TRASH",
          note: restoreNote,
          performedBy: staffId,
        },
      });
    }

    return updated;
  });

  await logActivity({
    action: ActivityAction.UPDATE,
    entity: ActivityEntity.MEMBER,
    entityId: member.id,
    description: `Restored deleted member ${member.name} from Trash to Inactive`,
    metadata: { memberId: member.id, name: member.name },
  }, req);

  sendSuccessResponse(res, { member });
});

// Hard delete member (two-stage: only permitted for records already in Trash without financial/lineage locks)
export const hardDeleteMember = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  await assertAccessToMember(req, req.params.id);
  const { id } = req.params;

  const member = await prisma.member.findUnique({
    where: { id },
    include: { state: true },
  });
  if (!member) {
    return next(new AppError("Member not found", 404));
  }

  if (!isDeletedStateValue(member.state?.value)) {
    return next(
      new AppError(
        "Move this member to Trash (Deleted) before permanently deleting it.",
        400
      )
    );
  }

  const eligibilityMap = await getHardDeleteEligibilityMap([id]);
  const elig = eligibilityMap.get(id);
  if (elig && !elig.canHardDelete) {
    return next(
      new AppError(
        `Cannot permanently delete member with protected history (${elig.blockReasons.join(", ")}). Keep it in Trash instead.`,
        409
      )
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.reportingFee.deleteMany({ where: { memberId: id } });
    await tx.contactPerson.deleteMany({ where: { memberId: id } });
    await tx.churchUser.deleteMany({ where: { memberId: id } });
    await tx.memberClosureRequest.deleteMany({ where: { memberId: id } });
    await tx.boardMember.deleteMany({ where: { memberId: id } });
    await tx.report.deleteMany({ where: { memberId: id } });
    await tx.file.deleteMany({ where: { memberId: id } });
    await tx.actionState.deleteMany({ where: { entityType: "MEMBER", entityId: id } });
    await tx.member.delete({ where: { id } });
  });

  await logActivity({
    action: ActivityAction.DELETE,
    entity: ActivityEntity.MEMBER,
    entityId: id,
    description: `Hard deleted member ${member.name}`,
    metadata: { memberId: id, name: member.name, hardDelete: true },
  }, req);

  sendSuccessResponse(res, null, 204);
});

export const toggleBoardMemberStatus = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { memberId, boardMemberId } = req.params;

    const boardMember = await prisma.boardMember.findFirst({
      where: { id: boardMemberId, memberId },
    });

    if (!boardMember) {
      return next(new AppError(`Board member not found`, 404));
    }

    const updated = await prisma.boardMember.update({
      where: { id: boardMemberId },
      data: { isActive: !(boardMember as any).isActive },
      include: { title: true },
    });

    if ((updated as any).isActive) {
      await autoPopulateMissingContactPersonForMember(memberId);
    }

    sendSuccessResponse(res, { boardMember: updated });
  }
);

export const regenerateCertificate = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const memberId = req.params.id;
    
    // RBAC: Check if current staff can access this member
    await assertAccessToMember(req, memberId);

    try {
      const layout = req.query.layout === 'preprinted' ? 'preprinted' : 'standard';
    const file = await CertificateService.generateMemberCertificate(memberId, false, layout);
      sendSuccessResponse(res, { 
        message: 'Certificate regenerated successfully',
        file 
      });
    } catch (err: any) {
      return next(new AppError(err.message || 'Failed to generate certificate', 500));
    }
  }
);

export const previewCertificate = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const memberId = req.params.id;
    
    // RBAC: Check if current staff can access this member
    await assertAccessToMember(req, memberId);

    try {
      const layout = req.query.layout === 'preprinted' ? 'preprinted' : 'standard';
    const pdfBuffer = await CertificateService.generateMemberCertificate(memberId, true, layout);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
      res.end(Buffer.from(pdfBuffer));
    } catch (err: any) {
      return next(new AppError(err.message || 'Failed to generate certificate preview', 500));
    }
  }
);

export const previewCertificateLetter = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const memberId = req.params.id;
    await assertAccessToMember(req, memberId);

    try {
      const options = {
        churchType: req.query.churchType as any,
        refNo: req.query.refNo as string,
        applicationDate: req.query.applicationDate as string,
        issuedDate: req.query.issuedDate as string,
        subject: req.query.subject as string,
        recipientName: req.query.recipientName as string,
        recipientAddress: req.query.recipientAddress as string,
        bylawPageCount: req.query.bylawPageCount ? Number(req.query.bylawPageCount) : undefined,
        ccPeaceSecurity: req.query.ccPeaceSecurity as string,
        dateAmh: req.query.dateAmh as string,
        dateEng: req.query.dateEng as string,
      };

      const pdfBuffer = await CertificateLetterService.generateLetter(memberId, options, true);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="letter-preview.pdf"');
      res.end(Buffer.from(pdfBuffer));
    } catch (err: any) {
      return next(new AppError(err.message || 'Failed to generate letter preview', 500));
    }
  }
);

export const generateCertificateLetter = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const memberId = req.params.id;
    await assertAccessToMember(req, memberId);

    try {
      const options = req.body || {};
      const file = await CertificateLetterService.generateLetter(memberId, options, false);
      sendSuccessResponse(res, {
        message: 'Letter of Certification generated successfully',
        file,
      });
    } catch (err: any) {
      return next(new AppError(err.message || 'Failed to generate letter of certification', 500));
    }
  }
);

/**
 * Attaches an additional batch of uploaded files to an existing member.
 * Used during multi-batch member registration uploads so large payloads stay
 * under proxy body limits.
 */
export const attachMemberFiles = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const memberId = req.params.id;
    await assertAccessToMember(req, memberId);

    const memberFiles = Array.isArray(req.body.memberFiles) ? req.body.memberFiles : [];
    if (memberFiles.length === 0) {
      return next(new AppError("Please provide at least one file to upload.", 400));
    }

    assertMemberFileTypesAllowed(req, memberFiles);
    const createdFiles = await persistMemberFileRecords(memberId, memberFiles);

    sendSuccessResponse(res, { files: createdFiles }, 201);
  }
);
