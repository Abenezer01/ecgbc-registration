"use client";

import React, { useState } from "react";
import Link from "next/link";
import { UserPlus, Building2, ExternalLink, Search, Users } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Input,
  Modal,
  ModalFooter,
} from "@/components/ui";
import { useStaffList, useUpdateStaff } from "@/hooks/useStaff";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/lib/permissions";
import type { Role } from "@/types";
import toast from "react-hot-toast";

export function RoleStaffTab({
  role,
  onRoleUpdated,
}: {
  role: Role;
  onRoleUpdated: () => void;
}) {
  const { hasPermission } = useAuth();
  const canAssignRole = hasPermission(PERMISSIONS.STAFF_ASSIGN_ROLE);
  const [assignOpen, setAssignOpen] = useState(false);
  const [search, setSearch] = useState("");

  const assignedStaff = role.staffs || [];
  const { data: allStaffData } = useStaffList({ page: 1, limit: 100 });
  const { mutateAsync: updateStaff, isPending } = useUpdateStaff();

  const availableStaff = (allStaffData?.staff || []).filter(
    (s: any) => s.roleId !== role.id && s.role?.id !== role.id
  );

  const filteredCandidates = availableStaff.filter((s: any) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${s.firstName} ${s.lastName} ${s.email}`.toLowerCase().includes(q);
  });

  const handleAssignStaff = async (staffId: string, staffName: string) => {
    try {
      await updateStaff({ id: staffId, roleId: role.id });
      toast.success(`Assigned ${staffName} to "${role.name}"`);
      onRoleUpdated();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to assign role");
    }
  };

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm">
      <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
            Staff Members Assigned to {role.name}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            All listed staff inherit this role&apos;s permissions unless overridden on their individual profile.
          </p>
        </div>

        {canAssignRole && (
          <Button size="sm" onClick={() => setAssignOpen(true)}>
            <UserPlus className="h-4 w-4 mr-1.5" />
            Assign Staff
          </Button>
        )}
      </div>

      {assignedStaff.length === 0 ? (
        <div className="p-12 text-center">
          <Users className="h-10 w-10 mx-auto text-zinc-300 mb-3" />
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
            No staff assigned to this role yet
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            Assign staff members here or from Staff Management.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {assignedStaff.map((s) => (
            <div
              key={s.id}
              className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-zinc-50/60 dark:hover:bg-zinc-800/30 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  src={s.avatar}
                  fallback={`${s.firstName?.[0] ?? ""}${s.lastName?.[0] ?? ""}`}
                  size="sm"
                />
                <div className="min-w-0">
                  <Link
                    href={`/settings/staff/${s.id}`}
                    className="font-medium text-sm text-zinc-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1"
                  >
                    {s.firstName} {s.lastName}
                    <ExternalLink className="h-3 w-3 opacity-50" />
                  </Link>
                  <p className="text-xs text-zinc-500 truncate">{s.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {s.fellowships && s.fellowships.length > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 rounded-full">
                    <Building2 className="h-3.5 w-3.5 text-blue-500" />
                    {s.fellowships.length} fellowship{s.fellowships.length > 1 ? "s" : ""}
                  </span>
                ) : (
                  <span className="text-xs text-zinc-400">No fellowship scope</span>
                )}

                <Badge
                  variant={s.state?.value === "object_state_inactive" ? "secondary" : "success"}
                >
                  {s.state?.description || "Active"}
                </Badge>

                <Link
                  href={`/settings/staff/${s.id}`}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Manage Overrides
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={`Assign Staff to "${role.name}"`}
        description="Reassign existing staff members to inherit this role's permissions."
        size="md"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff by name or email..."
              className="pl-9"
            />
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl">
            {filteredCandidates.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No other staff members match your search.
              </div>
            ) : (
              filteredCandidates.map((s: any) => (
                <div
                  key={s.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">
                      {s.firstName} {s.lastName}
                    </p>
                    <p className="text-xs text-zinc-500 truncate">
                      {s.email} · Current: <span className="font-medium">{s.role?.name || "None"}</span>
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() =>
                      handleAssignStaff(s.id, `${s.firstName} ${s.lastName}`.trim())
                    }
                  >
                    Assign
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>

        <ModalFooter>
          <Button variant="outline" onClick={() => setAssignOpen(false)}>
            Done
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}
