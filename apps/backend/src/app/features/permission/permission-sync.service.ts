import consola from "consola";
import prisma from "../../config/db.config";
import { RoleType } from "../role/enums/role-type.enum";
import { MemberType } from "../data-lookup/enums/data-lookup.enum";
import {
  ALL_PERMISSION_CODES,
  LEGACY_PERMISSION_MIGRATION_MAP,
  PERMISSION_REGISTRY,
} from "./permission.registry";
import { MemberPermission } from "./enums/permission.enum";

let syncPromise: Promise<void> | null = null;

/**
 * Syncs the canonical PERMISSION_REGISTRY into the database and performs a one-time
 * non-destructive migration of legacy general permissions on existing roles and
 * legacy email-based restrictions into StaffPermissionOverride records.
 */
export async function syncPermissionsFromRegistry(): Promise<void> {
  if (syncPromise) return syncPromise;

  syncPromise = (async () => {
    try {
      // 1. Upsert all canonical permissions with rich metadata
      const codeToId = new Map<string, string>();
      for (const def of PERMISSION_REGISTRY) {
        const perm = await prisma.permission.upsert({
          where: { codeName: def.codeName },
          update: {
            module: def.module,
            moduleLabel: def.moduleLabel,
            label: def.label,
            description: def.description,
            actionType: def.actionType,
            riskLevel: def.riskLevel,
            dependsOn: def.dependsOn ?? [],
            endpoints: def.endpoints ?? [],
            sortOrder: def.sortOrder,
          },
          create: {
            codeName: def.codeName,
            module: def.module,
            moduleLabel: def.moduleLabel,
            label: def.label,
            description: def.description,
            actionType: def.actionType,
            riskLevel: def.riskLevel,
            dependsOn: def.dependsOn ?? [],
            endpoints: def.endpoints ?? [],
            sortOrder: def.sortOrder,
          },
        });
        codeToId.set(def.codeName, perm.id);
      }

      const legacyCodes = new Set(Object.keys(LEGACY_PERMISSION_MIGRATION_MAP));
      let migratedAnyLegacyRole = false;

      // 2. Migrate any roles still holding legacy permission codes (one-time per role)
      const allRoles = await prisma.role.findMany({
        include: {
          type: true,
          permissions: true,
        },
      });

      for (const role of allRoles) {
        const currentCodes = new Set(role.permissions.map((p) => p.codeName));
        const roleLegacyPerms = role.permissions.filter((p) => legacyCodes.has(p.codeName));

        if (roleLegacyPerms.length > 0) {
          migratedAnyLegacyRole = true;
          const expandedIds = new Set<string>();
          for (const lp of roleLegacyPerms) {
            const targets = LEGACY_PERMISSION_MIGRATION_MAP[lp.codeName] || [];
            for (const targetCode of targets) {
              const targetId = codeToId.get(targetCode);
              if (targetId && !currentCodes.has(targetCode)) {
                expandedIds.add(targetId);
              }
            }
          }

          await prisma.role.update({
            where: { id: role.id },
            data: {
              permissions: {
                ...(expandedIds.size > 0
                  ? { connect: Array.from(expandedIds).map((id) => ({ id })) }
                  : {}),
                disconnect: roleLegacyPerms.map((lp) => ({ id: lp.id })),
              },
            },
          });
        }
      }

      // 3. Ensure OWNER always has all active permissions, and fresh/legacy-migrated ADMIN has full baseline
      const refreshedRoles = await prisma.role.findMany({
        include: {
          type: true,
          permissions: { select: { id: true, codeName: true } },
        },
      });

      const allPermIds = Array.from(codeToId.values());
      for (const role of refreshedRoles) {
        const typeVal = role.type?.value;
        const isOwner = typeVal === RoleType.OWNER;
        const isFreshAdmin = typeVal === RoleType.ADMIN && role.permissions.length === 0;
        const isLegacyUpgradedAdmin = typeVal === RoleType.ADMIN && migratedAnyLegacyRole;

        if (isOwner || isFreshAdmin || isLegacyUpgradedAdmin) {
          const existingIds = new Set(role.permissions.map((p) => p.id));
          const toConnect = allPermIds
            .filter((id) => !existingIds.has(id))
            .map((id) => ({ id }));
          if (toConnect.length > 0) {
            await prisma.role.update({
              where: { id: role.id },
              data: { permissions: { connect: toConnect } },
            });
          }
        }
      }

      // 4. One-time migration of legacy hardcoded email rules into DB overrides & scopes
      if (migratedAnyLegacyRole) {
        await migrateLegacyEmailRestrictions(codeToId);
      }

      // 5. Remove orphaned legacy permission records not in the active registry
      const activeSet = new Set(ALL_PERMISSION_CODES);
      const stalePerms = await prisma.permission.findMany({
        where: { codeName: { notIn: Array.from(activeSet) } },
        include: {
          _count: { select: { roles: true, staffOverrides: true } },
        },
      });

      const deletableIds = stalePerms
        .filter((p) => p._count.roles === 0 && p._count.staffOverrides === 0)
        .map((p) => p.id);

      if (deletableIds.length > 0) {
        await prisma.permission.deleteMany({
          where: { id: { in: deletableIds } },
        });
      }

      consola.success(
        `[RBAC] Synced ${PERMISSION_REGISTRY.length} granular permissions${
          migratedAnyLegacyRole ? " and migrated legacy role permissions" : ""
        }.`
      );
    } catch (error) {
      consola.error("[RBAC] Permission sync error:", error);
      throw error;
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}

async function migrateLegacyEmailRestrictions(codeToId: Map<string, string>) {
  const defaultScopedTypes = [MemberType.MINISTRY, MemberType.CHURCH];

  const scopedEmails = [
    "ephibillioner@gmail.com",
    "abateabinet94@gmail.com",
    "kiyagudina07@gmail.com",
    "mehirit2067@gmail.com",
    "gezuabiy@gmail.com",
  ];

  for (const email of scopedEmails) {
    const staff = await prisma.staff.findFirst({
      where: { email },
      include: {
        role: { include: { permissions: true } },
        permissionOverrides: true,
      },
    });
    if (!staff) continue;

    // Set allowedMemberTypes if not already set
    if (!staff.allowedMemberTypes) {
      await prisma.staff.update({
        where: { id: staff.id },
        data: { allowedMemberTypes: defaultScopedTypes },
      });
    }

    // Ephrem: previously stripped of deactivate_member
    if (email === "ephibillioner@gmail.com" && staff.permissionOverrides.length === 0) {
      const denyCodes = [
        MemberPermission.MEMBER_VIEW_INACTIVE,
        MemberPermission.MEMBER_VIEW_DELETED,
        MemberPermission.MEMBER_DEACTIVATE,
        MemberPermission.MEMBER_RESTORE,
        MemberPermission.MEMBER_SOFT_DELETE,
        MemberPermission.MEMBER_HARD_DELETE,
      ];
      for (const code of denyCodes) {
        const permId = codeToId.get(code);
        if (!permId) continue;
        await prisma.staffPermissionOverride.upsert({
          where: { staffId_permissionId: { staffId: staff.id, permissionId: permId } },
          update: {},
          create: {
            staffId: staff.id,
            permissionId: permId,
            effect: "DENY",
            reason: "Migrated from legacy deactivation restriction",
          },
        });
      }
    }

    // Gezu: previously strictly read-only across the system
    if (email === "gezuabiy@gmail.com" && staff.permissionOverrides.length === 0) {
      const nonReadDefs = PERMISSION_REGISTRY.filter((p) => p.actionType !== "read");
      for (const def of nonReadDefs) {
        const permId = codeToId.get(def.codeName);
        if (!permId) continue;
        await prisma.staffPermissionOverride.upsert({
          where: { staffId_permissionId: { staffId: staff.id, permissionId: permId } },
          update: {},
          create: {
            staffId: staff.id,
            permissionId: permId,
            effect: "DENY",
            reason: "Migrated from legacy read-only auditor restriction",
          },
        });
      }
    }
  }
}
