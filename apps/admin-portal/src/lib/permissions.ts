import type { Permission, PermissionModuleMeta, RBACScope } from "@/types";

export const PERMISSIONS = {
  // Dashboard & Analytics
  DASHBOARD_VIEW: "dashboard.view",
  DASHBOARD_VIEW_ANALYTICS: "dashboard.view_analytics",
  DASHBOARD_VIEW_EXPIRING_DOCS: "dashboard.view_expiring_docs",

  // Members & Lifecycle
  MEMBER_VIEW: "member.view",
  MEMBER_VIEW_INACTIVE: "member.view_inactive",
  MEMBER_VIEW_DELETED: "member.view_deleted",
  MEMBER_CREATE: "member.create",
  MEMBER_UPDATE_PROFILE: "member.update_profile",
  MEMBER_EXPORT: "member.export",
  MEMBER_CHECK_DUPLICATES: "member.check_duplicates",
  MEMBER_VIEW_BOARD: "member.view_board",
  MEMBER_MANAGE_BOARD: "member.manage_board",
  MEMBER_VIEW_LINEAGE: "member.view_lineage",
  MEMBER_MERGE: "member.merge",
  MEMBER_SPLIT: "member.split",
  MEMBER_VIEW_TRANSFERS: "member.view_transfers",
  MEMBER_TRANSFER: "member.transfer",
  MEMBER_PREVIEW_CERTIFICATE: "member.preview_certificate",
  MEMBER_REGENERATE_CERTIFICATE: "member.regenerate_certificate",
  MEMBER_PREVIEW_LETTER: "member.preview_letter",
  MEMBER_GENERATE_LETTER: "member.generate_letter",
  MEMBER_ADVANCE_APPROVAL: "member.advance_approval",
  MEMBER_DEACTIVATE: "member.deactivate",
  MEMBER_RESTORE: "member.restore",
  MEMBER_SOFT_DELETE: "member.soft_delete",
  MEMBER_HARD_DELETE: "member.hard_delete",

  // Applications, Name Reservations & Closures
  APPLICATION_VIEW: "application.view",
  APPLICATION_APPROVE: "application.approve",
  APPLICATION_REJECT: "application.reject",
  NAME_RESERVATION_VIEW: "name_reservation.view",
  NAME_RESERVATION_CREATE: "name_reservation.create",
  NAME_RESERVATION_REVIEW: "name_reservation.review",
  CLOSURE_REQUEST_VIEW: "closure_request.view",
  CLOSURE_REQUEST_SUBMIT: "closure_request.submit",
  CLOSURE_REQUEST_REVIEW: "closure_request.review",

  // Council Fellowships
  FELLOWSHIP_VIEW: "fellowship.view",
  FELLOWSHIP_CREATE: "fellowship.create",
  FELLOWSHIP_UPDATE: "fellowship.update",
  FELLOWSHIP_ADVANCE_APPROVAL: "fellowship.advance_approval",
  FELLOWSHIP_DEACTIVATE: "fellowship.deactivate",

  // Documents & Files
  FILE_VIEW: "file.view",
  FILE_UPLOAD: "file.upload",
  FILE_BULK_UPLOAD: "file.bulk_upload",
  FILE_UPDATE: "file.update",
  FILE_DELETE: "file.delete",

  // Reports & Reporting Cycles
  REPORT_VIEW: "report.view",
  REPORT_CREATE: "report.create",
  REPORT_UPDATE: "report.update",
  REPORT_DELETE: "report.delete",
  REPORT_REQUEST_VIEW: "report_request.view",
  REPORT_REQUEST_CREATE: "report_request.create",
  REPORT_REQUEST_UPDATE: "report_request.update",
  REPORT_REQUEST_DELETE: "report_request.delete",

  // Finance, Fees & CRVs
  FINANCE_VIEW_SUMMARY: "finance.view_summary",
  FINANCE_EXPORT: "finance.export",
  FINANCE_VIEW_FEES: "finance.view_fees",
  FINANCE_GENERATE_FEES: "finance.generate_fees",
  FINANCE_SEND_INVOICE: "finance.send_invoice",
  FINANCE_RECORD_PAYMENT: "finance.record_payment",
  FINANCE_RECONCILE_PAYMENT: "finance.reconcile_payment",
  FINANCE_VERIFY_RECEIPT: "finance.verify_receipt",
  FINANCE_MANAGE_FEE_RULES: "finance.manage_fee_rules",
  FINANCE_MANAGE_PAYMENT_METHODS: "finance.manage_payment_methods",

  // Church Portal Users
  CHURCH_USER_VIEW: "church_user.view",
  CHURCH_USER_CREATE: "church_user.create",
  CHURCH_USER_UPDATE: "church_user.update",
  CHURCH_USER_TOGGLE_STATUS: "church_user.toggle_status",
  CHURCH_USER_RESET_PASSWORD: "church_user.reset_password",
  CHURCH_USER_DELETE: "church_user.delete",

  // Master Data Lookups
  LOOKUP_VIEW: "lookup.view",
  LOOKUP_CREATE: "lookup.create",
  LOOKUP_UPDATE: "lookup.update",
  LOOKUP_MANAGE_REQUIRED_DOCS: "lookup.manage_required_docs",
  LOOKUP_DELETE: "lookup.delete",

  // Staff, Roles & Access Control
  STAFF_VIEW: "staff.view",
  STAFF_VIEW_ACTIVITY: "staff.view_activity",
  STAFF_CREATE: "staff.create",
  STAFF_UPDATE: "staff.update",
  STAFF_ASSIGN_ROLE: "staff.assign_role",
  STAFF_ASSIGN_FELLOWSHIPS: "staff.assign_fellowships",
  STAFF_MANAGE_OVERRIDES: "staff.manage_overrides",
  STAFF_DELETE: "staff.delete",
  ROLE_VIEW: "role.view",
  ROLE_CREATE: "role.create",
  ROLE_UPDATE: "role.update",
  ROLE_DELETE: "role.delete",

  // External API Keys
  API_KEY_VIEW: "api_key.view",
  API_KEY_CREATE: "api_key.create",
  API_KEY_UPDATE: "api_key.update",
  API_KEY_REGENERATE: "api_key.regenerate",
  API_KEY_DELETE: "api_key.delete",

  // System Audit Logs
  LOG_VIEW: "audit_log.view",

  // Backups & Local Sync
  BACKUP_VIEW: "backup.view",
  BACKUP_CREATE: "backup.create",
  BACKUP_DOWNLOAD: "backup.download",
  BACKUP_DELETE: "backup.delete",
  BACKUP_MANAGE: "backup.manage",
  SYNC_VIEW: "sync.view",
  SYNC_TRIGGER: "sync.trigger",
} as const;

export const RISK_META: Record<
  "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
  { label: string; badgeClass: string; dotClass: string }
> = {
  LOW: {
    label: "Read / Safe",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
    dotClass: "bg-emerald-500",
  },
  MEDIUM: {
    label: "Standard Write",
    badgeClass:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
    dotClass: "bg-sky-500",
  },
  HIGH: {
    label: "Elevated",
    badgeClass:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    dotClass: "bg-amber-500",
  },
  CRITICAL: {
    label: "Critical",
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
    dotClass: "bg-rose-500",
  },
};

export const ACTION_TYPE_META: Record<string, { label: string; order: number }> = {
  read: { label: "View & Read Access", order: 1 },
  export: { label: "Exports & Reports", order: 2 },
  create: { label: "Create Records", order: 3 },
  update: { label: "Edit & Maintain", order: 4 },
  approve: { label: "Approvals & Lifecycle", order: 5 },
  admin: { label: "Security & Configuration", order: 6 },
  delete: { label: "Deletion & Destructive", order: 7 },
};

export function groupPermissionsByModule(
  permissions: Permission[],
  modulesMeta?: PermissionModuleMeta[]
): Array<{
  key: string;
  label: string;
  description: string;
  permissions: Permission[];
}> {
  const byMod = new Map<string, Permission[]>();
  for (const p of permissions) {
    const key = p.module || p.codeName?.split(".")[0] || "general";
    if (!byMod.has(key)) byMod.set(key, []);
    byMod.get(key)!.push(p);
  }

  const metaMap = new Map<string, PermissionModuleMeta>(
    (modulesMeta || []).map((m) => [m.key, m])
  );

  const keys = Array.from(byMod.keys()).sort((a, b) => {
    const ao = metaMap.get(a)?.sortOrder ?? 999;
    const bo = metaMap.get(b)?.sortOrder ?? 999;
    return ao - bo || a.localeCompare(b);
  });

  return keys.map((key) => {
    const perms = (byMod.get(key) || []).sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );
    const meta = metaMap.get(key);
    return {
      key,
      label: meta?.label || perms[0]?.moduleLabel || key,
      description: meta?.description || "",
      permissions: perms,
    };
  });
}

/**
 * Recursively resolves required dependency IDs when enabling a permission.
 */
export function resolveRequiredPermissionIds(
  permissionId: string,
  allPermissions: Permission[]
): string[] {
  const byId = new Map(allPermissions.map((p) => [p.id, p]));
  const byCode = new Map(allPermissions.map((p) => [p.codeName, p]));
  const visited = new Set<string>();
  const stack = [permissionId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    const perm = byId.get(currentId);
    if (!perm?.dependsOn?.length) continue;
    for (const depCode of perm.dependsOn) {
      const dep = byCode.get(depCode);
      if (dep?.id && !visited.has(dep.id)) {
        stack.push(dep.id);
      }
    }
  }

  return Array.from(visited);
}

/**
 * Filters Document Type options by the caller's effective allowedFileTypeIds scope.
 * Returns all items when unrestricted (allowedFileTypeIds is undefined).
 */
export function filterAllowedFileTypes<T extends { id: string }>(
  items: T[],
  rbac?: RBACScope | null
): T[] {
  if (!rbac || rbac.allowedFileTypeIds === undefined) return items;
  const allowed = new Set(rbac.allowedFileTypeIds);
  return items.filter((item) => allowed.has(item.id));
}
