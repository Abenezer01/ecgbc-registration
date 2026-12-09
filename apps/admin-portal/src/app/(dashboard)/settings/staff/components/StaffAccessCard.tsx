"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Search,
  Check,
  RotateCcw,
  Plus,
  Ban,
  Minus,
  Layers,
  ExternalLink,
  FolderLock,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent, Button, Badge, Input } from "@/components/ui";
import { useStaffPermissions, useUpdateStaffPermissions } from "@/hooks/useStaff";
import { usePermissionCatalog } from "@/hooks/useRoles";
import { useDataLookups } from "@/hooks/useDataLookups";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS, RISK_META, groupPermissionsByModule } from "@/lib/permissions";
import type { Permission } from "@/types";
import { cn } from "@/lib/utils";

const MEMBER_TYPE_CHOICES = [
  { value: "member_type_church", label: "Churches" },
  { value: "member_type_ministry", label: "Ministries" },
  { value: "member_type_other", label: "Other Institutions" },
];

export function StaffAccessCard({ staffId }: { staffId: string }) {
  const { hasPermission } = useAuth();
  const canManageOverrides = hasPermission(PERMISSIONS.STAFF_MANAGE_OVERRIDES);

  const { data: permData, isLoading } = useStaffPermissions(staffId);
  const { data: catalog } = usePermissionCatalog();
  const { data: lookups = [] } = useDataLookups();
  const { mutateAsync: updateStaffPermissions, isPending: saving } =
    useUpdateStaffPermissions();

  const documentTypes = useMemo(
    () =>
      lookups
        .filter((l) => l.type === "Document Type")
        .sort((a, b) => a.description.localeCompare(b.description)),
    [lookups]
  );

  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "overrides" | "effective">("all");
  const [overrideMap, setOverrideMap] = useState<
    Record<string, { effect: "GRANT" | "DENY"; reason?: string }>
  >({});
  const [allowedTypes, setAllowedTypes] = useState<string[]>([]);
  const [fileTypeMode, setFileTypeMode] = useState<"inherit" | "all" | "custom">("inherit");
  const [allowedFileTypeIds, setAllowedFileTypeIds] = useState<string[]>([]);

  useEffect(() => {
    if (!permData) return;
    const nextMap: Record<string, { effect: "GRANT" | "DENY"; reason?: string }> = {};
    for (const ov of permData.permissionOverrides || []) {
      nextMap[ov.permissionId] = {
        effect: ov.effect,
        reason: ov.reason || undefined,
      };
    }
    setOverrideMap(nextMap);
    setAllowedTypes(permData.allowedMemberTypes || []);
    const rawFileTypes = permData.allowedFileTypes;
    if (!Array.isArray(rawFileTypes)) {
      setFileTypeMode("inherit");
      setAllowedFileTypeIds([]);
    } else if (rawFileTypes.includes("*")) {
      setFileTypeMode("all");
      setAllowedFileTypeIds([]);
    } else {
      setFileTypeMode("custom");
      setAllowedFileTypeIds(rawFileTypes);
    }
  }, [permData]);

  const allPermissions = catalog?.permissions || [];
  const modulesMeta = catalog?.modules || [];
  const isOwner = permData?.role?.type?.value === "role_type_owner";

  const basePermIds = useMemo(
    () => new Set((permData?.basePermissions || []).map((p) => p.id)),
    [permData]
  );

  const groupedModules = useMemo(
    () => groupPermissionsByModule(allPermissions, modulesMeta),
    [allPermissions, modulesMeta]
  );

  const isDirty = useMemo(() => {
    if (!permData) return false;
    const initialMap = new Map(
      (permData.permissionOverrides || []).map((ov) => [ov.permissionId, ov.effect])
    );
    const nextEntries = Object.entries(overrideMap);
    if (initialMap.size !== nextEntries.length) return true;
    for (const [pid, val] of nextEntries) {
      if (initialMap.get(pid) !== val.effect) return true;
    }
    const initTypes = (permData.allowedMemberTypes || []).slice().sort().join(",");
    const nextTypes = allowedTypes.slice().sort().join(",");
    if (initTypes !== nextTypes) return true;

    const serializedNextFileTypes =
      fileTypeMode === "inherit"
        ? null
        : fileTypeMode === "all"
          ? ["*"]
          : allowedFileTypeIds.slice().sort();
    const initRawFileTypes = Array.isArray(permData.allowedFileTypes)
      ? permData.allowedFileTypes.slice().sort()
      : null;
    return JSON.stringify(initRawFileTypes) !== JSON.stringify(serializedNextFileTypes);
  }, [permData, overrideMap, allowedTypes, fileTypeMode, allowedFileTypeIds]);

  const setPermissionState = (perm: Permission, mode: "INHERIT" | "GRANT" | "DENY") => {
    if (!canManageOverrides || isOwner) return;
    setOverrideMap((prev) => {
      const next = { ...prev };
      if (mode === "INHERIT") {
        delete next[perm.id];
      } else {
        next[perm.id] = { effect: mode, reason: prev[perm.id]?.reason };
      }
      return next;
    });
  };

  const toggleMemberType = (value: string) => {
    if (!canManageOverrides || isOwner) return;
    setAllowedTypes((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]
    );
  };

  const toggleFileType = (id: string) => {
    if (!canManageOverrides || isOwner) return;
    setAllowedFileTypeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    const overrides = Object.entries(overrideMap).map(([permissionId, val]) => ({
      permissionId,
      effect: val.effect,
      reason: val.reason,
    }));
    const serializedFileTypes =
      fileTypeMode === "inherit"
        ? null
        : fileTypeMode === "all"
          ? ["*"]
          : allowedFileTypeIds;
    await updateStaffPermissions({
      staffId,
      overrides,
      allowedMemberTypes: allowedTypes.length > 0 ? allowedTypes : null,
      allowedFileTypes: serializedFileTypes,
    });
  };

  const handleDiscard = () => {
    if (!permData) return;
    const nextMap: Record<string, { effect: "GRANT" | "DENY"; reason?: string }> = {};
    for (const ov of permData.permissionOverrides || []) {
      nextMap[ov.permissionId] = { effect: ov.effect, reason: ov.reason || undefined };
    }
    setOverrideMap(nextMap);
    setAllowedTypes(permData.allowedMemberTypes || []);
    const rawFileTypes = permData.allowedFileTypes;
    if (!Array.isArray(rawFileTypes)) {
      setFileTypeMode("inherit");
      setAllowedFileTypeIds([]);
    } else if (rawFileTypes.includes("*")) {
      setFileTypeMode("all");
      setAllowedFileTypeIds([]);
    } else {
      setFileTypeMode("custom");
      setAllowedFileTypeIds(rawFileTypes);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-zinc-500 animate-pulse">
          Loading access profile...
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="border-b border-zinc-100 dark:border-zinc-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-indigo-500" />
              Effective Permissions &amp; Scopes
            </CardTitle>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Base Role:{" "}
              {permData?.role ? (
                <Link
                  href={`/settings/roles/${permData.role.id}`}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  {permData.role.name}
                  <ExternalLink className="h-3 w-3" />
                </Link>
              ) : (
                "None"
              )}{" "}
              ·{" "}
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {permData?.effectivePermissions.length ?? 0} effective permissions
              </span>{" "}
              ·{" "}
              <span>
                {Object.keys(overrideMap).length} individual override
                {Object.keys(overrideMap).length === 1 ? "" : "s"}
              </span>
            </p>
          </div>

          {isDirty && canManageOverrides && !isOwner && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleDiscard} disabled={saving}>
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saving}>
                <Check className="h-3.5 w-3.5 mr-1" />
                {saving ? "Saving..." : "Save Overrides"}
              </Button>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-5">
        {/* Member Type Scope */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50/50 dark:bg-zinc-950/30 space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-blue-500" />
                Allowed Member Institution Types
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">
                Restrict which institution types this staff member can see (leave all unchecked for unrestricted types).
              </p>
            </div>
            {allowedTypes.length === 0 ? (
              <Badge variant="secondary">All Types Allowed</Badge>
            ) : (
              <Badge variant="info">{allowedTypes.length} Type(s) Scoped</Badge>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {MEMBER_TYPE_CHOICES.map((opt) => {
              const active = allowedTypes.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!canManageOverrides || isOwner}
                  onClick={() => toggleMemberType(opt.value)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                    active
                      ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-300"
                      : "bg-white border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400",
                    (!canManageOverrides || isOwner) && "opacity-60 cursor-not-allowed"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Member Document Type Access Scope */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 bg-zinc-50/50 dark:bg-zinc-950/30 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <FolderLock className="h-3.5 w-3.5 text-indigo-500" />
                Allowed Member Document Types
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">
                Override which member document categories this staff member can view, upload, edit, or delete.
              </p>
            </div>
            {fileTypeMode === "inherit" ? (
              <Badge variant="secondary">
                Inherit from Role (
                {Array.isArray(permData?.role?.allowedFileTypes) &&
                permData.role.allowedFileTypes.length > 0
                  ? `${permData.role.allowedFileTypes.length} restricted`
                  : "All"}
                )
              </Badge>
            ) : fileTypeMode === "all" ? (
              <Badge variant="success">Override: All Types</Badge>
            ) : (
              <Badge variant="info">
                Override: {allowedFileTypeIds.length} Type(s)
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "inherit", label: "Inherit from Role" },
                { id: "all", label: "Allow All Document Types" },
                { id: "custom", label: "Custom Document Types" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={!canManageOverrides || isOwner}
                onClick={() => setFileTypeMode(opt.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                  fileTypeMode === opt.id
                    ? "bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300"
                    : "bg-white border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400",
                  (!canManageOverrides || isOwner) && "opacity-60 cursor-not-allowed"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {fileTypeMode === "custom" && (
            <div className="flex flex-wrap gap-2 pt-1">
              {documentTypes.map((dt) => {
                const active = allowedFileTypeIds.includes(dt.id);
                return (
                  <button
                    key={dt.id}
                    type="button"
                    disabled={!canManageOverrides || isOwner}
                    onClick={() => toggleFileType(dt.id)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                      active
                        ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-300"
                        : "bg-white border-zinc-200 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400",
                      (!canManageOverrides || isOwner) && "opacity-60 cursor-not-allowed"
                    )}
                  >
                    {dt.description}
                  </button>
                );
              })}
              {documentTypes.length === 0 && (
                <span className="text-xs text-zinc-400">No document types configured.</span>
              )}
            </div>
          )}
        </div>

        {isOwner ? (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 p-4 text-xs text-amber-800 dark:text-amber-300">
            Owner accounts automatically receive all system permissions and full scope across all fellowships and member types.
          </div>
        ) : (
          <>
            {/* Search & Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search permissions to grant or deny..."
                  className="pl-9"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl">
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "overrides", label: `Overrides (${Object.keys(overrideMap).length})` },
                    { key: "effective", label: "Effective Only" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setFilterMode(t.key)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium transition-all",
                      filterMode === t.key
                        ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs"
                        : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Permission Override List */}
            <div className="space-y-4 max-h-[520px] overflow-y-auto pr-1">
              {groupedModules.map((mod) => {
                const perms = mod.permissions.filter((p) => {
                  const ov = overrideMap[p.id];
                  const inherited = basePermIds.has(p.id);
                  const effective = ov ? ov.effect === "GRANT" : inherited;

                  if (filterMode === "overrides" && !ov) return false;
                  if (filterMode === "effective" && !effective) return false;

                  const q = search.trim().toLowerCase();
                  if (!q) return true;
                  return `${p.label || ""} ${p.description || ""} ${p.codeName}`
                    .toLowerCase()
                    .includes(q);
                });

                if (perms.length === 0) return null;

                return (
                  <div
                    key={mod.key}
                    className="border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-zinc-50 dark:bg-zinc-900/70 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                        {mod.label}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-400">
                        {perms.length} shown
                      </span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {perms.map((p) => {
                        const inherited = basePermIds.has(p.id);
                        const ov = overrideMap[p.id];
                        const effective = ov ? ov.effect === "GRANT" : inherited;
                        const risk = RISK_META[p.riskLevel || "LOW"];
                        const currentMode: "INHERIT" | "GRANT" | "DENY" = ov
                          ? ov.effect
                          : "INHERIT";

                        return (
                          <div
                            key={p.id}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center flex-wrap gap-2">
                                <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                                  {p.label || p.codeName}
                                </span>
                                <code className="text-[10px] font-mono text-zinc-500">
                                  {p.codeName}
                                </code>
                                <span
                                  className={cn(
                                    "px-1.5 py-0.5 rounded-full text-[10px] border",
                                    risk.badgeClass
                                  )}
                                >
                                  {risk.label}
                                </span>
                                {inherited && !ov && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                                    From Role
                                  </span>
                                )}
                                {ov?.effect === "GRANT" && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                                    Explicit Grant
                                  </span>
                                )}
                                {ov?.effect === "DENY" && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-medium">
                                    Explicit Deny
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {p.description}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={cn(
                                  "text-[11px] font-semibold px-2 py-0.5 rounded-full",
                                  effective
                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                )}
                              >
                                {effective ? "Allowed" : "Blocked"}
                              </span>

                              {canManageOverrides && (
                                <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 p-0.5 bg-zinc-50 dark:bg-zinc-800/50">
                                  <button
                                    type="button"
                                    title="Inherit from Role"
                                    onClick={() => setPermissionState(p, "INHERIT")}
                                    className={cn(
                                      "px-2 py-1 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1",
                                      currentMode === "INHERIT"
                                        ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs"
                                        : "text-zinc-500 hover:text-zinc-800"
                                    )}
                                  >
                                    <Minus className="h-3 w-3" /> Role
                                  </button>
                                  <button
                                    type="button"
                                    title="Explicitly Grant"
                                    onClick={() => setPermissionState(p, "GRANT")}
                                    className={cn(
                                      "px-2 py-1 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1",
                                      currentMode === "GRANT"
                                        ? "bg-emerald-600 text-white shadow-xs"
                                        : "text-zinc-500 hover:text-emerald-600"
                                    )}
                                  >
                                    <Plus className="h-3 w-3" /> Grant
                                  </button>
                                  <button
                                    type="button"
                                    title="Explicitly Deny"
                                    onClick={() => setPermissionState(p, "DENY")}
                                    className={cn(
                                      "px-2 py-1 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1",
                                      currentMode === "DENY"
                                        ? "bg-rose-600 text-white shadow-xs"
                                        : "text-zinc-500 hover:text-rose-600"
                                    )}
                                  >
                                    <Ban className="h-3 w-3" /> Deny
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
