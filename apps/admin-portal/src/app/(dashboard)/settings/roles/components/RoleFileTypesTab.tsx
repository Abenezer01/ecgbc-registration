"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  FolderLock,
  Globe,
  RotateCcw,
  Search,
  FileText,
  Lock,
} from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";
import { useDataLookups } from "@/hooks/useDataLookups";
import type { Role } from "@/types";
import { cn } from "@/lib/utils";

interface RoleFileTypesTabProps {
  role: Role;
  readOnly: boolean;
  saving: boolean;
  onSave: (allowedFileTypes: string[] | null) => Promise<unknown>;
}

export function RoleFileTypesTab({
  role,
  readOnly,
  saving,
  onSave,
}: RoleFileTypesTabProps) {
  const { data: lookups = [], isLoading } = useDataLookups();

  const documentTypes = useMemo(
    () =>
      lookups
        .filter((l) => l.type === "Document Type")
        .sort((a, b) => a.description.localeCompare(b.description)),
    [lookups]
  );

  const initialRestricted =
    Array.isArray(role.allowedFileTypes) && role.allowedFileTypes.length > 0;

  const [mode, setMode] = useState<"all" | "restricted">(
    initialRestricted ? "restricted" : "all"
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialRestricted ? (role.allowedFileTypes as string[]) : []
  );
  const [search, setSearch] = useState("");

  useEffect(() => {
    const hasRestriction =
      Array.isArray(role.allowedFileTypes) && role.allowedFileTypes.length > 0;
    setMode(hasRestriction ? "restricted" : "all");
    setSelectedIds(hasRestriction ? (role.allowedFileTypes as string[]) : []);
  }, [role]);

  const filteredTypes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documentTypes;
    return documentTypes.filter(
      (dt) =>
        dt.description.toLowerCase().includes(q) ||
        (dt.note || "").toLowerCase().includes(q) ||
        (dt.value || "").toLowerCase().includes(q)
    );
  }, [documentTypes, search]);

  const isDirty = useMemo(() => {
    const initialList = initialRestricted ? (role.allowedFileTypes as string[]) : [];
    if (mode === "all") return initialRestricted;
    if (!initialRestricted) return true;
    return (
      initialList.slice().sort().join(",") !==
      selectedIds.slice().sort().join(",")
    );
  }, [initialRestricted, role.allowedFileTypes, mode, selectedIds]);

  const toggleDocType = (id: string) => {
    if (readOnly) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleReset = () => {
    setMode(initialRestricted ? "restricted" : "all");
    setSelectedIds(initialRestricted ? (role.allowedFileTypes as string[]) : []);
  };

  const handleSave = async () => {
    if (readOnly) return;
    await onSave(mode === "all" ? null : selectedIds);
  };

  return (
    <Card>
      <CardHeader className="border-b border-zinc-100 dark:border-zinc-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <FolderLock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Member Document Type Access
            </CardTitle>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Control which member uploaded document categories staff with this role can view, upload, edit, or delete.
            </p>
          </div>

          {!readOnly && isDirty && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleReset} disabled={saving}>
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Discard
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={saving || (mode === "restricted" && selectedIds.length === 0)}
              >
                <Check className="h-3.5 w-3.5 mr-1" />
                {saving ? "Saving..." : "Save Document Types"}
              </Button>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-5">
        {readOnly && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {role.type?.value === "role_type_owner"
                ? "The Owner system role retains access to all document types automatically."
                : "You have read-only access to role document type settings."}
            </span>
          </div>
        )}

        {/* Access Mode Switch */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={readOnly}
            onClick={() => setMode("all")}
            className={cn(
              "text-left p-4 rounded-xl border transition-all flex items-start gap-3",
              mode === "all"
                ? "border-blue-500 bg-blue-50/60 dark:bg-blue-950/30 dark:border-blue-700"
                : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/60",
              readOnly && "opacity-70 cursor-not-allowed"
            )}
          >
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 shrink-0">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                All Document Types (Unrestricted)
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Staff can access every member document category, including newly added ones.
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={readOnly}
            onClick={() => setMode("restricted")}
            className={cn(
              "text-left p-4 rounded-xl border transition-all flex items-start gap-3",
              mode === "restricted"
                ? "border-blue-500 bg-blue-50/60 dark:bg-blue-950/30 dark:border-blue-700"
                : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/60",
              readOnly && "opacity-70 cursor-not-allowed"
            )}
          >
            <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 shrink-0">
              <FolderLock className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                Restrict to Selected Document Types
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Only checked document categories are visible and modifiable for members.
              </p>
            </div>
          </button>
        </div>

        {mode === "restricted" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter document types..."
                  className="pl-9 h-9 text-sm"
                />
              </div>

              <div className="flex items-center gap-2">
                <Badge variant={selectedIds.length > 0 ? "info" : "warning"}>
                  {selectedIds.length} of {documentTypes.length} selected
                </Badge>
                {!readOnly && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedIds(documentTypes.map((d) => d.id))}
                    >
                      Select All
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedIds([])}
                    >
                      Clear
                    </Button>
                  </>
                )}
              </div>
            </div>

            {selectedIds.length === 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Select at least one document type to save a restricted scope (or switch to All Document Types).
              </p>
            )}

            {isLoading ? (
              <div className="py-8 text-center text-sm text-zinc-500">
                Loading document types...
              </div>
            ) : filteredTypes.length === 0 ? (
              <div className="py-8 text-center text-sm text-zinc-500 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
                No document types found.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredTypes.map((dt) => {
                  const checked = selectedIds.includes(dt.id);
                  return (
                    <button
                      key={dt.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleDocType(dt.id)}
                      className={cn(
                        "p-3.5 rounded-xl border text-left transition-all flex items-start gap-3",
                        checked
                          ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-700"
                          : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700",
                        readOnly && "opacity-75 cursor-not-allowed"
                      )}
                    >
                      <div
                        className={cn(
                          "mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0",
                          checked
                            ? "bg-blue-600 border-blue-600 text-white"
                            : "border-zinc-300 dark:border-zinc-600"
                        )}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <FileText className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {dt.description}
                          </span>
                        </div>
                        {dt.note && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                            {dt.note}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
