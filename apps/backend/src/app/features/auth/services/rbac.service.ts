import prisma from "../../../config/db.config";
import { RoleType } from "../../role/enums/role-type.enum";
import { MemberPermission } from "../../permission/enums/permission.enum";
import { PERMISSION_REGISTRY } from "../../permission/permission.registry";

export interface EffectiveStaffAccess {
  staff: any;
  isAdminRole: boolean;
  effectivePermissionCodes: string[];
  rbac: {
    allowedFellowshipIds: string[];
    activeOnly: boolean;
    allowedTypeValues?: string[];
    allowedFileTypeIds?: string[];
  } | null;
}

function resolveEffectiveFileTypeIds(staff: any): string[] | undefined {
  if (Array.isArray(staff.allowedFileTypes)) {
    const raw = staff.allowedFileTypes as string[];
    if (raw.includes("*")) return undefined;
    return raw;
  }
  if (Array.isArray(staff.role?.allowedFileTypes) && staff.role.allowedFileTypes.length > 0) {
    return staff.role.allowedFileTypes as string[];
  }
  return undefined;
}

/**
 * Loads a staff member's role permissions, per-staff GRANT/DENY overrides,
 * and fellowship/member-type scopes into one unified access context.
 */
export async function resolveStaffAccess(staffId: string): Promise<EffectiveStaffAccess | null> {
  const staff = await prisma.staff.findUnique({
    where: { id: staffId },
    include: {
      state: true,
      role: {
        include: {
          type: true,
          permissions: {
            orderBy: { sortOrder: "asc" },
          },
        },
      },
      permissionOverrides: {
        include: {
          permission: true,
        },
      },
      fellowships: {
        select: { fellowshipId: true },
      },
    },
  });

  if (!staff) return null;

  const isOwner = staff.role?.type?.value === RoleType.OWNER;

  let effectivePermissionsList: any[];

  if (isOwner) {
    // Owner always holds every canonical permission
    const rolePermMap = new Map<string, any>(
      (staff.role?.permissions || []).map((p) => [p.codeName, p])
    );
    effectivePermissionsList = PERMISSION_REGISTRY.map((def) => {
      const existing = rolePermMap.get(def.codeName);
      return (
        existing || {
          id: def.codeName,
          codeName: def.codeName,
          module: def.module,
          moduleLabel: def.moduleLabel,
          label: def.label,
          description: def.description,
          actionType: def.actionType,
          riskLevel: def.riskLevel,
        }
      );
    });
  } else {
    const permMap = new Map<string, any>();
    for (const p of staff.role?.permissions || []) {
      permMap.set(p.codeName, p);
    }

    // Apply GRANT overrides first, then DENY overrides take precedence
    for (const ov of staff.permissionOverrides || []) {
      if (ov.effect === "GRANT" && ov.permission) {
        permMap.set(ov.permission.codeName, ov.permission);
      }
    }
    for (const ov of staff.permissionOverrides || []) {
      if (ov.effect === "DENY" && ov.permission) {
        permMap.delete(ov.permission.codeName);
      }
    }

    effectivePermissionsList = Array.from(permMap.values());
  }

  const effectivePermissionCodes = effectivePermissionsList.map((p) => p.codeName);
  const codeSet = new Set(effectivePermissionCodes);

  // Build normalized staff object for controllers and frontend auth state
  const normalizedStaff: any = {
    ...staff,
    effectivePermissions: effectivePermissionCodes,
    role: staff.role
      ? {
          ...staff.role,
          permissions: effectivePermissionsList,
          basePermissions: staff.role.permissions,
        }
      : staff.role,
  };

  let rbac: EffectiveStaffAccess["rbac"] = null;
  if (!isOwner) {
    const allowedFellowshipIds = (staff.fellowships || []).map((l) => l.fellowshipId);
    const activeOnly = !codeSet.has(MemberPermission.MEMBER_VIEW_INACTIVE);
    const allowedTypeValues =
      Array.isArray(staff.allowedMemberTypes) && (staff.allowedMemberTypes as any[]).length > 0
        ? (staff.allowedMemberTypes as string[])
        : undefined;
    const allowedFileTypeIds = resolveEffectiveFileTypeIds(staff);

    rbac = {
      allowedFellowshipIds,
      activeOnly,
      ...(allowedTypeValues ? { allowedTypeValues } : {}),
      ...(allowedFileTypeIds !== undefined ? { allowedFileTypeIds } : {}),
    };
  }

  return {
    staff: normalizedStaff,
    isAdminRole: isOwner,
    effectivePermissionCodes,
    rbac,
  };
}
