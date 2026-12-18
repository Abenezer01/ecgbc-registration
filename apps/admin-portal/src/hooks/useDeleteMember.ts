import { useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../lib/api";
import { useToast } from "@/components/ui/Toast";

/** Soft-deletes a member by moving it to Trash (`Deleted` state). */
export function useSoftDeleteMember() {
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const res = await api.patch(`/members/${id}/delete`, { reason });
      return res.data?.data?.member;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["member", variables.id] });
      queryClient.invalidateQueries({ queryKey: ["member-stats"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-members"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-members-count"] });
      addToast({
        variant: "success",
        title: "Moved to Trash",
        description: "Member moved to Deleted records.",
      });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message ?? "Failed to move member to Trash";
      addToast({ variant: "error", title: "Error", description: msg });
    },
  });
}

/** Restores a `Deleted` (Trash) member back to `Inactive` state for review. */
export function useRestoreDeletedMember() {
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) => {
      const res = await api.patch(`/members/${id}/restore-inactive`, { reason });
      return res.data?.data?.member;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["member", variables.id] });
      queryClient.invalidateQueries({ queryKey: ["member-stats"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-members"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-members-count"] });
      addToast({
        variant: "success",
        title: "Restored to Inactive",
        description: "Member restored from Trash to Inactive status.",
      });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message ?? "Failed to restore member from Trash";
      addToast({ variant: "error", title: "Error", description: msg });
    },
  });
}

/** Permanently purges a member that is already in Trash (`Deleted`). */
export function useHardDeleteMember() {
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/members/${id}/hard`);
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["member", id] });
      queryClient.invalidateQueries({ queryKey: ["member-stats"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-members"] });
      queryClient.invalidateQueries({ queryKey: ["deleted-members-count"] });
      addToast({
        variant: "success",
        title: "Permanently Deleted",
        description: "Member permanently removed from the system.",
      });
    },
    onError: (error: any) => {
      const msg = error.response?.data?.message ?? "Failed to permanently delete member";
      addToast({ variant: "error", title: "Error", description: msg });
    },
  });
}

/** @deprecated Prefer `useSoftDeleteMember` or `useHardDeleteMember`. */
export const useDeleteMember = useHardDeleteMember;
