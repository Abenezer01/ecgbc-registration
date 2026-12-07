"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  Plus,
  Trash2,
  ShieldCheck,
  Search,
  Copy,
  Users,
  ArrowRight,
  Lock,
  Layers,
  AlertTriangle,
} from "lucide-react";
import {
  PageHeader,
  Button,
  Badge,
  Modal,
  ModalFooter,
  Input,
  Avatar,
  StatCard,
} from "@/components/ui";
import {
  useRoles,
  usePermissionCatalog,
  useDeleteRole,
} from "@/hooks/useRoles";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import type { Role } from "@/types";
import { cn } from "@/lib/utils";
import { CreateRoleModal } from "./components/CreateRoleModal";
import { CloneRoleModal } from "./components/CloneRoleModal";

const SYSTEM_ROLE_TYPES = new Set([
  "role_type_owner",
  "role_type_admin",
  "role_type_look_admin",
]);

export default function RolesDirectoryPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "system" | "custom">("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [cloneTarget, setCloneTarget] = useState<Role | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);

  const canCreate = hasPermission(PERMISSIONS.ROLE_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.ROLE_UPDATE);
  const canDelete = hasPermission(PERMISSIONS.ROLE_DELETE);

  const { data: roles = [], isLoading, refetch, isFetching } = useRoles();
  const { data: catalog } = usePermissionCatalog();
  const { mutateAsync: deleteRole, isPending: deleting } = useDeleteRole();

  const totalCatalogPermissions = catalog?.permissions.length ?? 0;
  const templates = catalog?.templates ?? [];

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((role) => {
      const isSystem = Boolean(role.type?.value && SYSTEM_ROLE_TYPES.has(role.type.value));
      if (typeFilter === "system" && !isSystem) return false;
      if (typeFilter === "custom" && isSystem) return false;

      if (!q) return true;
      const matchesMeta = `${role.name} ${role.description || ""}`.toLowerCase().includes(q);
      const matchesPerm = (role.permissions || []).some((p) =>
        `${p.codeName} ${p.label || ""}`.toLowerCase().includes(q)
      );
      return matchesMeta || matchesPerm;
    });
  }, [roles, search, typeFilter]);

  const stats = useMemo(() => {
    const customCount = roles.filter(
      (r) => !r.type?.value || !SYSTEM_ROLE_TYPES.has(r.type.value)
    ).length;
    const assignedStaff = roles.reduce(
      (sum, r) => sum + (r._count?.staffs ?? r.staffs?.length ?? 0),
      0
    );
    return {
      totalRoles: roles.length,
      customRoles: customCount,
      assignedStaff,
    };
  }, [roles]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Granular Permissions"
        description="Configure specific capability-based roles and manage fine-grained access across all ECGBC modules."
        actions={
          <>
            <Button
              variant="outline"
              size="icon"
              onClick={() => refetch()}
              disabled={isFetching}
              aria-label="Refresh roles"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
            {canCreate && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Create Role
              </Button>
            )}
          </>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Configured Roles"
          value={stats.totalRoles}
          icon={<ShieldCheck className="h-5 w-5 text-indigo-500" />}
          description={`${stats.customRoles} custom · ${stats.totalRoles - stats.customRoles} system`}
        />
        <StatCard
          title="Permission Catalog"
          value={totalCatalogPermissions}
          icon={<Layers className="h-5 w-5 text-blue-500" />}
          description={`${catalog?.modules.length ?? 12} business modules`}
        />
        <StatCard
          title="Staff Covered"
          value={stats.assignedStaff}
          icon={<Users className="h-5 w-5 text-emerald-500" />}
          description="Active staff role assignments"
        />
        <StatCard
          title="Curated Presets"
          value={templates.length}
          icon={<Lock className="h-5 w-5 text-amber-500" />}
          description="Ready-to-use role templates"
        />
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by role name, description, or permission..."
            className="pl-9"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl w-fit">
          {(
            [
              { key: "all", label: "All Roles" },
              { key: "system", label: "System" },
              { key: "custom", label: "Custom" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTypeFilter(tab.key)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-medium transition-all",
                typeFilter === tab.key
                  ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs"
                  : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Roles Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-52 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse p-6"
            />
          ))}
        </div>
      ) : filteredRoles.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-12 text-center text-zinc-500">
          <ShieldCheck className="h-10 w-10 mx-auto text-zinc-300 mb-3" />
          <p className="font-medium text-zinc-700 dark:text-zinc-200">No matching roles found</p>
          <p className="text-xs mt-1">Adjust your filter or create a new custom role.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRoles.map((role) => {
            const perms = role.permissions || [];
            const isOwner = role.type?.value === "role_type_owner";
            const isSystem = Boolean(role.type?.value && SYSTEM_ROLE_TYPES.has(role.type.value));
            const staffCount = role._count?.staffs ?? role.staffs?.length ?? 0;
            const permCount = isOwner ? totalCatalogPermissions || perms.length : perms.length;
            const coveragePct =
              totalCatalogPermissions > 0
                ? Math.min(100, Math.round((permCount / totalCatalogPermissions) * 100))
                : 0;

            const riskCounts = perms.reduce(
              (acc, p) => {
                const r = p.riskLevel || "LOW";
                acc[r] = (acc[r] || 0) + 1;
                return acc;
              },
              {} as Record<string, number>
            );

            const moduleCount = new Set(perms.map((p) => p.module || "general")).size;
            const cannotDeleteReason = isSystem
              ? "System roles cannot be deleted"
              : staffCount > 0
              ? `Reassign ${staffCount} staff member(s) before deleting`
              : "";

            return (
              <div
                key={role.id}
                onClick={() => router.push(`/settings/roles/${role.id}`)}
                className="group cursor-pointer bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-blue-300 dark:hover:border-blue-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                {/* Header */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={cn(
                          "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
                          isOwner
                            ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                            : isSystem
                            ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400"
                            : "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400"
                        )}
                      >
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-semibold text-zinc-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {role.name}
                          </h3>
                          <Badge variant={isOwner ? "warning" : isSystem ? "info" : "secondary"}>
                            {role.type?.description || (isSystem ? "System" : "Custom")}
                          </Badge>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-1">
                          {role.description || "No description provided."}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Coverage Progress */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500 dark:text-zinc-400">
                        <strong className="text-zinc-900 dark:text-white">{permCount}</strong> of{" "}
                        {totalCatalogPermissions} permissions ({moduleCount} modules)
                      </span>
                      <span className="font-mono text-zinc-500">{coveragePct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          isOwner
                            ? "bg-amber-500"
                            : coveragePct > 70
                            ? "bg-indigo-500"
                            : "bg-blue-500"
                        )}
                        style={{ width: `${coveragePct}%` }}
                      />
                    </div>
                  </div>

                  {/* Risk Breakdown Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {riskCounts.LOW > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {riskCounts.LOW} Read
                      </span>
                    )}
                    {riskCounts.MEDIUM > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                        {riskCounts.MEDIUM} Write
                      </span>
                    )}
                    {riskCounts.HIGH > 0 && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                        {riskCounts.HIGH} Elevated
                      </span>
                    )}
                    {riskCounts.CRITICAL > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                        <AlertTriangle className="h-3 w-3" />
                        {riskCounts.CRITICAL} Critical
                      </span>
                    )}
                    {perms.length === 0 && !isOwner && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800">
                        No permissions assigned
                      </span>
                    )}
                  </div>
                </div>

                {/* Footer: Staff Stack & Actions */}
                <div
                  className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-2">
                    {role.staffs && role.staffs.length > 0 ? (
                      <div className="flex -space-x-2">
                        {role.staffs.slice(0, 4).map((s) => (
                          <Avatar
                            key={s.id}
                            src={s.avatar}
                            fallback={`${s.firstName?.[0] ?? ""}${s.lastName?.[0] ?? ""}`}
                            size="sm"
                            className="ring-2 ring-white dark:ring-zinc-900"
                          />
                        ))}
                      </div>
                    ) : null}
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {staffCount} {staffCount === 1 ? "staff member" : "staff members"}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canCreate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Clone Role"
                        onClick={() => setCloneTarget(role)}
                        className="h-8 px-2 text-zinc-500 hover:text-indigo-600"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        title={cannotDeleteReason || "Delete Role"}
                        disabled={Boolean(cannotDeleteReason)}
                        onClick={() => setDeleteTarget(role)}
                        className="h-8 px-2 text-zinc-400 hover:text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Link
                      href={`/settings/roles/${role.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors"
                    >
                      {canUpdate && !isOwner ? "Configure" : "Inspect"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Role Modal */}
      <CreateRoleModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        templates={templates}
      />

      {/* Clone Role Modal */}
      <CloneRoleModal role={cloneTarget} onClose={() => setCloneTarget(null)} />

      {/* Delete Confirm Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Custom Role"
        description={`Are you sure you want to permanently delete "${deleteTarget?.name}"? This cannot be undone.`}
        size="sm"
      >
        <ModalFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={deleting}
            onClick={async () => {
              if (!deleteTarget) return;
              await deleteRole(deleteTarget.id);
              setDeleteTarget(null);
            }}
          >
            {deleting ? "Deleting..." : "Delete Role"}
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
