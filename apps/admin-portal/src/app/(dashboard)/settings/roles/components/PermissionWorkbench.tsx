"use client";

import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  Search,
  LayoutGrid,
  List,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
  Link2,
  X,
  Lock,
  ChevronRight,
} from "lucide-react";
import { Button, Input, Switch } from "@/components/ui";
import {
  ACTION_TYPE_META,
  RISK_META,
  groupPermissionsByModule,
  resolveRequiredPermissionIds,
} from "@/lib/permissions";
import type { Permission, PermissionModuleMeta, RoleTemplate } from "@/types";
import { cn } from "@/lib/utils";
import { PermissionModuleIcon } from "./PermissionModuleIcon";

interface PermissionWorkbenchProps {
  permissions: Permission[];
  modules: PermissionModuleMeta[];
  templates: RoleTemplate[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  readOnly?: boolean;
  readOnlyReason?: string;
}

type StatusFilter = "all" | "enabled" | "disabled" | "read" | "elevated";
type ViewMode = "detailed" | "matrix";

export function PermissionWorkbench({
  permissions,
  modules,
  templates,
  selectedIds,
  onChange,
  readOnly = false,
  readOnlyReason,
}: PermissionWorkbenchProps) {
  const [activeModule, setActiveModule] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("detailed");
  const [presetOpen, setPresetOpen] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const permByCode = useMemo(
    () => new Map(permissions.map((p) => [p.codeName, p])),
    [permissions]
  );

  const groupedModules = useMemo(
    () => groupPermissionsByModule(permissions, modules),
    [permissions, modules]
  );

  // Filter permissions per search & filter chips
  const matchesFilters = (p: Permission) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = `${p.label || ""} ${p.description || ""} ${p.codeName} ${p.moduleLabel || ""} ${(
        p.endpoints || []
      ).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    const isSelected = selectedSet.has(p.id);
    if (statusFilter === "enabled" && !isSelected) return false;
    if (statusFilter === "disabled" && isSelected) return false;
    if (statusFilter === "read" && p.actionType !== "read") return false;
    if (
      statusFilter === "elevated" &&
      p.riskLevel !== "HIGH" &&
      p.riskLevel !== "CRITICAL"
    ) {
      return false;
    }

    return true;
  };

  const visibleModules = useMemo(() => {
    const target =
      activeModule === "all"
        ? groupedModules
        : groupedModules.filter((m) => m.key === activeModule);

    return target
      .map((m) => ({
        ...m,
        permissions: m.permissions.filter(matchesFilters),
      }))
      .filter((m) => m.permissions.length > 0);
  }, [groupedModules, activeModule, search, statusFilter, selectedSet]);

  const handleTogglePermission = (perm: Permission) => {
    if (readOnly) return;

    if (selectedSet.has(perm.id)) {
      // Check if any currently enabled permissions depend on this one
      const dependents = permissions.filter(
        (other) =>
          other.id !== perm.id &&
          selectedSet.has(other.id) &&
          (other.dependsOn || []).includes(perm.codeName)
      );

      if (dependents.length > 0) {
        const names = dependents.map((d) => d.label || d.codeName).slice(0, 3).join(", ");
        toast(
          `Note: ${dependents.length} enabled permission(s) (${names}${
            dependents.length > 3 ? "..." : ""
          }) rely on "${perm.label || perm.codeName}".`,
          { icon: "⚠️" }
        );
      }

      onChange(selectedIds.filter((id) => id !== perm.id));
    } else {
      const withDeps = resolveRequiredPermissionIds(perm.id, permissions);
      const newlyAddedDeps = withDeps.filter(
        (id) => id !== perm.id && !selectedSet.has(id)
      );

      if (newlyAddedDeps.length > 0) {
        const depLabels = newlyAddedDeps
          .map((id) => permissions.find((p) => p.id === id))
          .filter(Boolean)
          .map((p) => p!.label || p!.codeName);
        toast.success(`Auto-enabled dependency: ${depLabels.join(", ")}`, {
          duration: 2500,
        });
      }

      const merged = Array.from(new Set([...selectedIds, ...withDeps]));
      onChange(merged);
    }
  };

  const toggleModuleAll = (modulePerms: Permission[]) => {
    if (readOnly) return;
    const modIds = modulePerms.map((p) => p.id);
    const allEnabled = modIds.every((id) => selectedSet.has(id));

    if (allEnabled) {
      const modSet = new Set(modIds);
      onChange(selectedIds.filter((id) => !modSet.has(id)));
    } else {
      const withDeps = new Set(selectedIds);
      for (const id of modIds) {
        for (const depId of resolveRequiredPermissionIds(id, permissions)) {
          withDeps.add(depId);
        }
      }
      onChange(Array.from(withDeps));
    }
  };

  const applyTemplate = (template: RoleTemplate) => {
    if (readOnly) return;
    const ids = template.permissions
      .map((code) => permByCode.get(code)?.id)
      .filter((id): id is string => Boolean(id));
    onChange(ids);
    setPresetOpen(false);
    toast.success(`Applied "${template.name}" template (${ids.length} permissions)`);
  };

  const selectAll = () => {
    if (readOnly) return;
    onChange(permissions.map((p) => p.id));
  };

  const clearAll = () => {
    if (readOnly) return;
    onChange([]);
  };

  const selectReadOnly = () => {
    if (readOnly) return;
    onChange(permissions.filter((p) => p.actionType === "read").map((p) => p.id));
    toast.success("Selected all read-only permissions");
  };

  const totalEnabled = selectedIds.length;
  const totalCatalog = permissions.length;
  const coveragePct = totalCatalog > 0 ? Math.round((totalEnabled / totalCatalog) * 100) : 0;

  return (
    <div className="space-y-4">
      {readOnly && readOnlyReason && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-sm">
          <Lock className="h-4 w-4 shrink-0" />
          <span>{readOnlyReason}</span>
        </div>
      )}

      {/* Top Workbench Toolbar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
          {/* Search */}
          <div className="relative flex-1 max-w-xl">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search capabilities, descriptions, codes, or endpoints (e.g. CRV, merge, bank)..."
              className="pl-9 pr-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Right Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("detailed")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all",
                  viewMode === "detailed"
                    ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Detailed
              </button>
              <button
                type="button"
                onClick={() => setViewMode("matrix")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all",
                  viewMode === "matrix"
                    ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm"
                    : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                )}
              >
                <List className="h-3.5 w-3.5" />
                Matrix
              </button>
            </div>

            {!readOnly && (
              <>
                <div className="relative">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPresetOpen((v) => !v)}
                    className="gap-1.5"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    Apply Preset
                  </Button>

                  {presetOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setPresetOpen(false)}
                      />
                      <div className="absolute right-0 mt-2 w-80 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl z-30 p-2 space-y-1">
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Role Presets
                        </p>
                        {templates.map((tpl) => (
                          <button
                            key={tpl.key}
                            type="button"
                            onClick={() => applyTemplate(tpl)}
                            className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                                {tpl.name}
                              </span>
                              <span className="text-[11px] font-mono text-zinc-400">
                                {tpl.permissions.length} perms
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5">
                              {tpl.description}
                            </p>
                          </button>
                        ))}
                        <div className="border-t border-zinc-100 dark:border-zinc-800 pt-1 mt-1 grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              selectReadOnly();
                              setPresetOpen(false);
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sky-600 dark:text-sky-400"
                          >
                            Read-Only
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              selectAll();
                              setPresetOpen(false);
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-emerald-600 dark:text-emerald-400"
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearAll();
                              setPresetOpen(false);
                            }}
                            className="px-2 py-1.5 text-[11px] font-medium rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-rose-600 dark:text-rose-400"
                          >
                            Clear All
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Filter Chips & Coverage Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: "All Capabilities" },
                { key: "enabled", label: `Enabled (${totalEnabled})` },
                { key: "disabled", label: `Unassigned (${totalCatalog - totalEnabled})` },
                { key: "read", label: "Read-Only" },
                { key: "elevated", label: "High & Critical Risk" },
              ] as Array<{ key: StatusFilter; label: string }>
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setStatusFilter(chip.key)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-xs font-medium transition-all border",
                  statusFilter === chip.key
                    ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-300"
                    : "bg-zinc-50 border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:bg-zinc-800/40 dark:border-zinc-800 dark:text-zinc-400"
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>
              Coverage:{" "}
              <strong className="text-zinc-900 dark:text-white">
                {totalEnabled}/{totalCatalog}
              </strong>{" "}
              ({coveragePct}%)
            </span>
            <div className="w-24 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-300"
                style={{ width: `${coveragePct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Split-Pane Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Rail: Module Navigator */}
        <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-2 shadow-sm">
          <div className="px-3 py-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Domain Modules ({groupedModules.length})
            </span>
          </div>

          <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => setActiveModule("all")}
              className={cn(
                "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium transition-all shrink-0 lg:w-full text-left",
                activeModule === "all"
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60"
              )}
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>All Modules</span>
              </div>
              <span className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-zinc-800 text-[11px] font-mono">
                {totalEnabled}/{totalCatalog}
              </span>
            </button>

            {groupedModules.map((mod) => {
              const enabledInMod = mod.permissions.filter((p) =>
                selectedSet.has(p.id)
              ).length;
              const hasCriticalEnabled = mod.permissions.some(
                (p) => selectedSet.has(p.id) && p.riskLevel === "CRITICAL"
              );
              const isSelected = activeModule === mod.key;

              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => setActiveModule(mod.key)}
                  className={cn(
                    "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium transition-all shrink-0 lg:w-full text-left",
                    isSelected
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PermissionModuleIcon moduleKey={mod.key} className="h-4 w-4 shrink-0" />
                    <span className="truncate">{mod.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hasCriticalEnabled && (
                      <span
                        title="Contains active Critical permissions"
                        className="h-1.5 w-1.5 rounded-full bg-rose-500"
                      />
                    )}
                    <span
                      className={cn(
                        "px-1.5 py-0.5 rounded-md text-[11px] font-mono",
                        enabledInMod === mod.permissions.length && mod.permissions.length > 0
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : enabledInMod > 0
                          ? "bg-blue-100/80 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                      )}
                    >
                      {enabledInMod}/{mod.permissions.length}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Canvas: Detailed Permission Cards / Compact Matrix */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-5">
          {visibleModules.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-12 text-center">
              <Search className="h-10 w-10 mx-auto text-zinc-300 mb-3" />
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
                No matching permissions found
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Try clearing your search query or adjusting the active filter chips.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setActiveModule("all");
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            visibleModules.map((mod) => {
              const allModPerms =
                groupedModules.find((g) => g.key === mod.key)?.permissions || mod.permissions;
              const enabledCount = allModPerms.filter((p) => selectedSet.has(p.id)).length;
              const allModSelected =
                allModPerms.length > 0 && enabledCount === allModPerms.length;

              return (
                <section
                  key={mod.key}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm"
                >
                  {/* Module Header */}
                  <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-50/60 dark:bg-zinc-950/40">
                    <div className="flex items-start gap-3">
                      <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                        <PermissionModuleIcon moduleKey={mod.key} className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                            {mod.label}
                          </h3>
                          <span className="text-xs font-mono text-zinc-400">
                            {enabledCount}/{allModPerms.length}
                          </span>
                        </div>
                        {mod.description && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {mod.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {!readOnly && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => toggleModuleAll(mod.permissions)}
                        className="h-8 text-xs"
                      >
                        {allModSelected ? "Clear Module" : "Enable All in View"}
                      </Button>
                    )}
                  </div>

                  {viewMode === "detailed" ? (
                    <DetailedPermissionGrid
                      permissions={mod.permissions}
                      selectedSet={selectedSet}
                      permByCode={permByCode}
                      readOnly={readOnly}
                      onToggle={handleTogglePermission}
                    />
                  ) : (
                    <CompactMatrixTable
                      permissions={mod.permissions}
                      selectedSet={selectedSet}
                      readOnly={readOnly}
                      onToggle={handleTogglePermission}
                    />
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function DetailedPermissionGrid({
  permissions,
  selectedSet,
  permByCode,
  readOnly,
  onToggle,
}: {
  permissions: Permission[];
  selectedSet: Set<string>;
  permByCode: Map<string, Permission>;
  readOnly: boolean;
  onToggle: (p: Permission) => void;
}) {
  // Group nicely by actionType inside the module
  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) {
      const key = p.actionType || "read";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      const ao = ACTION_TYPE_META[a]?.order ?? 99;
      const bo = ACTION_TYPE_META[b]?.order ?? 99;
      return ao - bo;
    });
  }, [permissions]);

  return (
    <div className="p-5 space-y-5">
      {groups.map(([actionType, groupPerms]) => (
        <div key={actionType} className="space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400">
              {ACTION_TYPE_META[actionType]?.label || actionType}
            </span>
            <div className="h-px flex-1 bg-zinc-100 dark:bg-zinc-800" />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {groupPerms.map((p) => {
              const checked = selectedSet.has(p.id);
              const risk = RISK_META[p.riskLevel || "LOW"];
              const missingDeps = (p.dependsOn || [])
                .map((code) => permByCode.get(code))
                .filter((dep): dep is Permission => Boolean(dep && !selectedSet.has(dep.id)));

              return (
                <div
                  key={p.id}
                  onClick={() => !readOnly && onToggle(p)}
                  className={cn(
                    "group relative rounded-xl border p-3.5 transition-all",
                    !readOnly && "cursor-pointer",
                    checked
                      ? "border-blue-300 bg-blue-50/40 dark:border-blue-800/80 dark:bg-blue-950/20 shadow-xs"
                      : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:border-zinc-300 dark:hover:border-zinc-700"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                          {p.label || p.codeName}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border",
                            risk.badgeClass
                          )}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", risk.dotClass)} />
                          {risk.label}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {p.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <code className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          {p.codeName}
                        </code>
                        {(p.endpoints || []).slice(0, 2).map((ep) => (
                          <span
                            key={ep}
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-700/60 text-zinc-500 dark:text-zinc-400"
                          >
                            {ep}
                          </span>
                        ))}
                      </div>

                      {p.dependsOn && p.dependsOn.length > 0 && (
                        <div className="flex items-center flex-wrap gap-1.5 pt-1 text-[11px]">
                          <Link2 className="h-3 w-3 text-zinc-400 shrink-0" />
                          <span className="text-zinc-400">Requires:</span>
                          {p.dependsOn.map((depCode) => {
                            const dep = permByCode.get(depCode);
                            const depEnabled = dep ? selectedSet.has(dep.id) : true;
                            return (
                              <span
                                key={depCode}
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[10px] font-medium",
                                  depEnabled
                                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    : checked
                                    ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                                    : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                                )}
                              >
                                {dep?.label || depCode}
                              </span>
                            );
                          })}
                          {checked && missingDeps.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 text-[10px] font-medium">
                              <ShieldAlert className="h-3 w-3" /> Dependency missing
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div onClick={(e) => e.stopPropagation()} className="pt-0.5 shrink-0">
                      <Switch
                        checked={checked}
                        disabled={readOnly}
                        onCheckedChange={() => onToggle(p)}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function CompactMatrixTable({
  permissions,
  selectedSet,
  readOnly,
  onToggle,
}: {
  permissions: Permission[];
  selectedSet: Set<string>;
  readOnly: boolean;
  onToggle: (p: Permission) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="bg-zinc-50 dark:bg-zinc-800/40 border-b border-zinc-100 dark:border-zinc-800 text-zinc-500 uppercase tracking-wider text-[10px]">
          <tr>
            <th className="px-4 py-2.5">Capability</th>
            <th className="px-4 py-2.5">Permission Code</th>
            <th className="px-4 py-2.5">Risk</th>
            <th className="px-4 py-2.5 text-right">Granted</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {permissions.map((p) => {
            const checked = selectedSet.has(p.id);
            const risk = RISK_META[p.riskLevel || "LOW"];
            return (
              <tr
                key={p.id}
                onClick={() => !readOnly && onToggle(p)}
                className={cn(
                  "transition-colors",
                  !readOnly && "cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40",
                  checked && "bg-blue-50/30 dark:bg-blue-950/10"
                )}
              >
                <td className="px-4 py-3">
                  <p className="font-semibold text-zinc-900 dark:text-white text-xs">
                    {p.label || p.codeName}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">
                    {p.description}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                    {p.codeName}
                  </code>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap",
                      risk.badgeClass
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", risk.dotClass)} />
                    {risk.label}
                  </span>
                </td>
                <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                  <Switch
                    checked={checked}
                    disabled={readOnly}
                    onCheckedChange={() => onToggle(p)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
