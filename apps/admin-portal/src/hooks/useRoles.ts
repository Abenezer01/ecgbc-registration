import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { extractData, extractPaginatedData } from "@/lib/response-parser";
import type { Permission, PermissionModuleMeta, Role, RoleTemplate } from "@/types";

export function useRoles() {
  return useQuery({
    queryKey: ["roles"],
    queryFn: async () => {
      const res = await api.get("/role?_limit=100");
      const { data } = extractPaginatedData(res);
      return ((data as any).roles || []) as Role[];
    },
    placeholderData: (prev) => prev,
  });
}

export function useRole(id: string) {
  return useQuery({
    queryKey: ["roles", id],
    queryFn: async () => {
      const res = await api.get(`/role/${id}`);
      const data = extractData(res);
      return (data as any).role as Role;
    },
    enabled: !!id,
  });
}

export function usePermissionCatalog() {
  return useQuery({
    queryKey: ["permissions"],
    queryFn: async () => {
      const res = await api.get("/permission");
      const { data } = extractPaginatedData(res);
      return {
        permissions: ((data as any).permissions || []) as Permission[],
        modules: ((data as any).modules || []) as PermissionModuleMeta[],
        templates: ((data as any).templates || []) as RoleTemplate[],
      };
    },
  });
}

export function usePermissions() {
  return useQuery({
    queryKey: ["permissions", "flat"],
    queryFn: async () => {
      const res = await api.get("/permission");
      const { data } = extractPaginatedData(res);
      return ((data as any).permissions || []) as Permission[];
    },
  });
}

export function useCreateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      name: string;
      description?: string;
      permissions?: string[];
      templateKey?: string;
    }) => {
      const res = await api.post("/role", payload);
      return extractData(res) as { role: Role };
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["roles"] });
      toast.success(`Role "${data?.role?.name || ""}" created`);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to create role");
    },
  });
}

export function useCloneRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      sourceId,
      name,
      description,
    }: {
      sourceId: string;
      name?: string;
      description?: string;
    }) => {
      const res = await api.post(`/role/${sourceId}/clone`, { name, description });
      return extractData(res) as { role: Role };
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["roles"] });
      toast.success(`Role cloned as "${data?.role?.name || ""}"`);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to clone role");
    },
  });
}

export function useUpdateRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...payload
    }: {
      id: string;
      name?: string;
      description?: string;
      permissions?: string[];
      allowedFileTypes?: string[] | null;
    }) => {
      const res = await api.patch(`/role/${id}`, payload);
      return extractData(res) as { role: Role };
    },
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["roles"] });
      qc.invalidateQueries({ queryKey: ["roles", variables.id] });
      toast.success("Role settings saved");
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to update role");
    },
  });
}

export function useDeleteRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/role/${id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["roles"] });
      toast.success("Role deleted");
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || "Failed to delete role");
    },
  });
}
