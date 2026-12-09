"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ShieldCheck,
  Users,
  Copy,
  Pencil,
  Check,
  X,
  Lock,
  FolderLock,
} from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import {
  useRole,
  useRoles,
  usePermissionCatalog,
  useUpdateRole,
} from "@/hooks/useRoles";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { PermissionWorkbench } from "../components/PermissionWorkbench";
import { PermissionDiffBar } from "../components/PermissionDiffBar";
import { RoleStaffTab } from "../components/RoleStaffTab";
import { RoleFileTypesTab } from "../components/RoleFileTypesTab";
import { CloneRoleModal } from "../components/CloneRoleModal";

export default function RoleDetailWorkbenchPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const { hasPermission } = useAuth();

  const { data: role, isLoading: roleLoading, refetch: refetchRole } = useRole(id);
  const { data: allRoles = [] } = useRoles();
  const { data: catalog, isLoading: catalogLoading } = usePermissionCatalog();
  const { mutateAsync: updateRole, isPending: saving } = useUpdateRole();

  const [activeTab, setActiveTab] = useState<"permissions" | "file-types" | "staff">("permissions");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [cloneOpen, setCloneOpen] = useState(false);

  // Inline metadata edit state
  const [editingMeta, setEditingMeta] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");

  const canUpdateRole = hasPermission(PERMISSIONS.ROLE_UPDATE);
  const canCreateRole = hasPermission(PERMISSIONS.ROLE_CREATE);

  const allPermissions = catalog?.permissions || [];
  const modules = catalog?.modules || [];
  const templates = catalog?.templates || [];

  const isOwnerRole = role?.type?.value === "role_type_owner";
  const isReadOnly = !canUpdateRole || isOwnerRole;

  useEffect(() => {
    if (!role) return;
    if (isOwnerRole && allPermissions.length > 0) {
      setSelectedIds(allPermissions.map((p) => p.id));
    } else {
      setSelectedIds((role.permissions || []).map((p) => p.id));
    }
    setDraftName(role.name);
    setDraftDesc(role.description || "");
  }, [role, isOwnerRole, allPermissions]);

  const savedIds = useMemo(() => {
    if (!role) return [];
    if (isOwnerRole) return allPermissions.map((p) => p.id);
    return (role.permissions || []).map((p) => p.id);
  }, [role, isOwnerRole, allPermissions]);

  const { addedPermissions, removedPermissions } = useMemo(() => {
    const savedSet = new Set(savedIds);
    const nextSet = new Set(selectedIds);
    return {
      addedPermissions: allPermissions.filter(
        (p) => nextSet.has(p.id) && !savedSet.has(p.id)
      ),
      removedPermissions: allPermissions.filter(
        (p) => savedSet.has(p.id) && !nextSet.has(p.id)
      ),
    };
  }, [allPermissions, savedIds, selectedIds]);

  const handleSavePermissions = async () => {
    if (!role || isReadOnly) return;
    await updateRole({ id: role.id, permissions: selectedIds });
  };

  const handleSaveMetadata = async () => {
    if (!role || !draftName.trim()) return;
    await updateRole({
      id: role.id,
      name: draftName.trim(),
      description: draftDesc.trim(),
    });
    setEditingMeta(false);
  };

  if (roleLoading || catalogLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 rounded-lg bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
        <div className="h-32 rounded-2xl bg-zinc-100 dark:bg-zinc-900 animate-pulse" />
        <div className="h-96 rounded-2xl bg-zinc-100 dark:bg-zinc-900 animate-pulse" />
      </div>
    );
  }

  if (!role) {
    return (
      <div className="p-12 text-center bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800">
        <p className="text-zinc-500">Role not found.</p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => router.push("/settings/roles")}
        >
          Back to Roles
        </Button>
      </div>
    );
  }

  const staffCount = role._count?.staffs ?? role.staffs?.length ?? 0;

  return (
    <div className="space-y-6 pb-20">
      {/* Top Breadcrumb + Quick Role Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/settings/roles"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Roles Directory
        </Link>

        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-500">Switch role:</span>
          <select
            value={role.id}
            onChange={(e) => router.push(`/settings/roles/${e.target.value}`)}
            className="text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {allRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.permissions?.length ?? 0})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Role Summary Header */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4 flex-1 min-w-0">
            <div
              className={cn(
                "h-12 w-12 rounded-2xl flex items-center justify-center shrink-0",
                isOwnerRole
                  ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                  : "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400"
              )}
            >
              <ShieldCheck className="h-6 w-6" />
            </div>

            {editingMeta ? (
              <div className="flex-1 space-y-2 max-w-xl">
                <Input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Role name"
                />
                <Input
                  value={draftDesc}
                  onChange={(e) => setDraftDesc(e.target.value)}
                  placeholder="Role description"
                />
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={handleSaveMetadata}
                    disabled={saving || !draftName.trim()}
                  >
                    <Check className="h-3.5 w-3.5 mr-1" /> Save Details
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingMeta(false);
                      setDraftName(role.name);
                      setDraftDesc(role.description || "");
                    }}
                  >
                    <X className="h-3.5 w-3.5 mr-1" /> Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl font-bold text-zinc-900 dark:text-white tracking-tight">
                    {role.name}
                  </h1>
                  <Badge variant={isOwnerRole ? "warning" : "secondary"}>
                    {role.type?.description || "Custom Role"}
                  </Badge>
                  {isOwnerRole && (
                    <Badge variant="outline" className="gap-1">
                      <Lock className="h-3 w-3" /> Protected System Role
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {role.description || "No description provided for this role."}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canUpdateRole && !isOwnerRole && !editingMeta && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingMeta(true)}
              >
                <Pencil className="h-3.5 w-3.5 mr-1.5" />
                Edit Info
              </Button>
            )}
            {canCreateRole && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCloneOpen(true)}
              >
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                Clone Role
              </Button>
            )}
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="mt-6 pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("permissions")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all",
              activeTab === "permissions"
                ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            )}
          >
            <ShieldCheck className="h-4 w-4" />
            Permissions Matrix ({selectedIds.length}/{allPermissions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("file-types")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all",
              activeTab === "file-types"
                ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            )}
          >
            <FolderLock className="h-4 w-4" />
            Document Types (
            {Array.isArray(role.allowedFileTypes) && role.allowedFileTypes.length > 0
              ? `${role.allowedFileTypes.length} restricted`
              : "All"}
            )
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("staff")}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all",
              activeTab === "staff"
                ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                : "text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            )}
          >
            <Users className="h-4 w-4" />
            Assigned Staff ({staffCount})
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === "permissions" ? (
        <PermissionWorkbench
          permissions={allPermissions}
          modules={modules}
          templates={templates}
          selectedIds={selectedIds}
          onChange={setSelectedIds}
          readOnly={isReadOnly}
          readOnlyReason={
            isOwnerRole
              ? "The Owner system role automatically retains every permission across the platform and cannot be restricted."
              : "You have read-only access to role permissions (missing role.update)."
          }
        />
      ) : activeTab === "file-types" ? (
        <RoleFileTypesTab
          role={role}
          readOnly={isReadOnly}
          saving={saving}
          onSave={async (allowedFileTypes) => {
            await updateRole({ id: role.id, allowedFileTypes });
          }}
        />
      ) : (
        <RoleStaffTab role={role} onRoleUpdated={() => refetchRole()} />
      )}

      {/* Sticky Unsaved Diff Bar */}
      {activeTab === "permissions" && !isReadOnly && (
        <PermissionDiffBar
          addedPermissions={addedPermissions}
          removedPermissions={removedPermissions}
          isSaving={saving}
          onDiscard={() => setSelectedIds(savedIds)}
          onSave={handleSavePermissions}
        />
      )}

      {/* Clone Modal */}
      <CloneRoleModal
        role={cloneOpen ? role : null}
        onClose={() => setCloneOpen(false)}
      />
    </div>
  );
}
