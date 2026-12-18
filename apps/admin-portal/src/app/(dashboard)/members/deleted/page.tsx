"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Input,
  PageHeader,
  Pagination,
} from "@/components/ui";
import type { Column } from "@/components/ui";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { type DeletedMember, useDeletedMembers } from "@/hooks/useMembers";
import { useRestoreDeletedMember } from "@/hooks/useDeleteMember";
import { PermanentDeleteModal } from "../components/PermanentDeleteModal";

const PAGE_SIZE = 20;

export default function DeletedMembersPage() {
  const router = useRouter();
  const { hasPermission, hasAnyPermission } = useAuth();

  const canViewDeleted = hasPermission(PERMISSIONS.MEMBER_VIEW_DELETED);
  const canRestore = hasAnyPermission([
    PERMISSIONS.MEMBER_SOFT_DELETE,
    PERMISSIONS.MEMBER_RESTORE,
  ]);
  const canHardDelete = hasPermission(PERMISSIONS.MEMBER_HARD_DELETE);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [hardDeleteTarget, setHardDeleteTarget] =
    useState<DeletedMember | null>(null);

  const { data, isLoading, isFetching, refetch } = useDeletedMembers({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch,
    enabled: canViewDeleted,
  });

  const { mutateAsync: restoreMember, isPending: restoring } =
    useRestoreDeletedMember();

  const members = data?.members ?? [];
  const total = data?.total ?? 0;

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    clearTimeout((window as any).__deletedSearchTimer);
    (window as any).__deletedSearchTimer = setTimeout(() => {
      setDebouncedSearch(value);
      setPage(1);
    }, 350);
  };

  const handleRestore = async (member: DeletedMember) => {
    if (
      !window.confirm(
        `Restore "${member.name}" from Trash to Inactive status so it can be reviewed?`
      )
    ) {
      return;
    }
    await restoreMember({ id: member.id });
  };

  if (!canViewDeleted) {
    return (
      <div className="flex flex-col items-center justify-center h-96 text-center space-y-3">
        <ShieldAlert className="h-12 w-12 text-zinc-400" />
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
          Access Denied
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          You don&apos;t have permission to view Deleted (Trash) member records.
        </p>
        <Button variant="outline" onClick={() => router.push("/members")}>
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back to Members
        </Button>
      </div>
    );
  }

  const columns: Column<DeletedMember>[] = [
    {
      key: "member",
      header: "Member",
      cell: (row) => (
        <div>
          <p className="font-medium text-zinc-900 dark:text-white">
            {row.name}
          </p>
          {row.nameEn && (
            <p className="text-xs text-zinc-400 dark:text-zinc-500">
              {row.nameEn}
            </p>
          )}
          {row.certificateNo && (
            <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
              Cert: {row.certificateNo}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "fellowship",
      header: "Council Fellowship",
      cell: (row) =>
        (row as any).councilFellowship?.name || (
          <span className="text-zinc-400">—</span>
        ),
    },
    {
      key: "type",
      header: "Type",
      cell: (row) =>
        (row as any).type?.description || (
          <span className="text-zinc-400">—</span>
        ),
    },
    {
      key: "reason",
      header: "Trash Reason",
      cell: (row) => (
        <span className="text-xs text-zinc-700 dark:text-zinc-300 line-clamp-2 max-w-xs">
          {row.reasonForInactive || "Moved to trash"}
        </span>
      ),
    },
    {
      key: "deletedAt",
      header: "Updated",
      cell: (row) => (
        <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
          {row.updatedAt
            ? new Date(row.updatedAt).toLocaleDateString()
            : "—"}
        </span>
      ),
    },
    {
      key: "eligibility",
      header: "History Lock",
      cell: (row) =>
        row.canHardDelete === false ? (
          <span title={(row.hardDeleteBlockReasons || []).join(", ")}>
            <Badge variant="warning">Protected History</Badge>
          </span>
        ) : (
          <Badge variant="secondary">Standard</Badge>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      cell: (row) => (
        <div
          className="flex items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/members/${row.id}/overview`)}
            title="Inspect record"
          >
            <Eye className="h-4 w-4" />
          </Button>
          {canRestore && (
            <Button
              variant="outline"
              size="sm"
              disabled={restoring}
              onClick={() => handleRestore(row)}
              className="text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Restore
            </Button>
          )}
          {canHardDelete && (
            <Button
              variant="danger"
              size="sm"
              disabled={row.canHardDelete === false}
              title={
                row.canHardDelete === false
                  ? `Blocked: ${(row.hardDeleteBlockReasons || []).join(", ")}`
                  : "Permanently delete from database"
              }
              onClick={() => setHardDeleteTarget(row)}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" />
              Purge
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trash — Deleted Members"
        description={`${total.toLocaleString()} deleted member record${total === 1 ? "" : "s"}`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => router.push("/members")}
            >
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Back to Members
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => refetch()}
              disabled={isFetching}
              aria-label="Refresh Trash"
            >
              <RefreshCw
                className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`}
              />
            </Button>
          </div>
        }
      />

      <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          Records in Trash are hidden from the active directory, reporting cycles,
          duplicate checks, public certificate verification, and Church Portal
          sign-in. Restoring a record sets it to <strong>Inactive</strong> for
          review before reinstatement. Records with paid financial receipts or
          merge/split/transfer lineage are locked from permanent purge to preserve
          audit integrity.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 shadow-sm">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
          <Input
            placeholder="Search Trash by name, English name, certificate #, or city..."
            className="pl-9 bg-zinc-50 dark:bg-zinc-950"
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
          />
        </div>
      </div>

      <DataTable<DeletedMember>
        columns={columns}
        data={members}
        isLoading={isLoading}
        skeletonRows={8}
        rowKey={(row) => row.id}
        onRowClick={(row) => router.push(`/members/${row.id}/overview`)}
        emptyTitle="Trash is empty"
        emptyDescription="No member records currently have Deleted status."
      />

      {total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPageChange={(next) => {
            setPage(next);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      <PermanentDeleteModal
        isOpen={Boolean(hardDeleteTarget)}
        onClose={() => setHardDeleteTarget(null)}
        member={hardDeleteTarget}
      />
    </div>
  );
}
