"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, FilePlus2 } from "lucide-react";
import { Button, FormField, Input, Modal, ModalFooter, Textarea } from "@/components/ui";
import { useCreateRole } from "@/hooks/useRoles";
import type { RoleTemplate } from "@/types";
import { cn } from "@/lib/utils";

interface CreateRoleModalProps {
  open: boolean;
  onClose: () => void;
  templates: RoleTemplate[];
}

export function CreateRoleModal({ open, onClose, templates }: CreateRoleModalProps) {
  const router = useRouter();
  const { mutateAsync: createRole, isPending } = useCreateRole();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [templateKey, setTemplateKey] = useState<string>("");
  const [error, setError] = useState<string | undefined>();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Role name is required");
      return;
    }
    setError(undefined);
    try {
      const res = await createRole({
        name: name.trim(),
        description: description.trim(),
        templateKey: templateKey || undefined,
      });
      setName("");
      setDescription("");
      setTemplateKey("");
      onClose();
      if (res?.role?.id) {
        router.push(`/settings/roles/${res.role.id}`);
      }
    } catch {}
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Custom Role"
      description="Create a role from scratch or start from a curated permission preset, then customize individual capabilities."
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormField id="create-role-name" label="Role Name" error={error} required>
          <Input
            id="create-role-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Regional Finance Officer"
          />
        </FormField>

        <FormField id="create-role-desc" label="Description">
          <Textarea
            id="create-role-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe who holds this role and what responsibilities it covers..."
          />
        </FormField>

        <div className="space-y-2">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Starting Permission Template
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => setTemplateKey("")}
              className={cn(
                "text-left p-3 rounded-xl border transition-all",
                templateKey === ""
                  ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30"
                  : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300"
              )}
            >
              <div className="flex items-center gap-2">
                <FilePlus2 className="h-4 w-4 text-zinc-500" />
                <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Blank Role
                </span>
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                Start with zero permissions and pick exact capabilities in the workbench.
              </p>
            </button>

            {templates.map((tpl) => (
              <button
                type="button"
                key={tpl.key}
                onClick={() => {
                  setTemplateKey(tpl.key);
                  if (!description.trim()) setDescription(tpl.description);
                }}
                className={cn(
                  "text-left p-3 rounded-xl border transition-all",
                  templateKey === tpl.key
                    ? "border-blue-500 bg-blue-50/70 dark:bg-blue-950/30"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-white">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                    {tpl.name}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    {tpl.permissions.length}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{tpl.description}</p>
              </button>
            ))}
          </div>
        </div>

        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Creating..." : "Create & Configure Permissions"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
