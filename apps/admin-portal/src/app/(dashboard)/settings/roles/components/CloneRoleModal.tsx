"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, FormField, Input, Modal, ModalFooter, Textarea } from "@/components/ui";
import { useCloneRole } from "@/hooks/useRoles";
import type { Role } from "@/types";

interface CloneRoleModalProps {
  role: Role | null;
  onClose: () => void;
}

export function CloneRoleModal({ role, onClose }: CloneRoleModalProps) {
  const router = useRouter();
  const { mutateAsync: cloneRole, isPending } = useCloneRole();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (role) {
      setName(`${role.name} (Copy)`);
      setDescription(role.description || "");
      setError(undefined);
    }
  }, [role]);

  if (!role) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Role name is required");
      return;
    }
    try {
      const res = await cloneRole({
        sourceId: role.id,
        name: name.trim(),
        description: description.trim(),
      });
      onClose();
      if (res?.role?.id) {
        router.push(`/settings/roles/${res.role.id}`);
      }
    } catch {}
  };

  return (
    <Modal
      open={!!role}
      onClose={onClose}
      title={`Clone Role — ${role.name}`}
      description={`Creates a new custom role inheriting all ${role.permissions?.length ?? 0} permission(s) from "${role.name}".`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField id="clone-role-name" label="New Role Name" error={error} required>
          <Input
            id="clone-role-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Junior Auditor"
          />
        </FormField>

        <FormField id="clone-role-desc" label="Description">
          <Textarea
            id="clone-role-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </FormField>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Cloning..." : "Clone & Open Workbench"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
