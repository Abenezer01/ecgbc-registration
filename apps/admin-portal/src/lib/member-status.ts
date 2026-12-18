export const DELETED_STATE_VALUES = [
  "objecjt_state_deleted",
  "object_state_deleted",
] as const;

const DELETED_VALUE_SET = new Set(
  DELETED_STATE_VALUES.map((v) => v.toLowerCase())
);

/** Returns true if a DataLookup state object or value represents Deleted (Trash). */
export function isDeletedState(
  stateOrValue?: { value?: string | null; description?: string | null } | string | null
): boolean {
  if (!stateOrValue) return false;
  if (typeof stateOrValue === "string") {
    return DELETED_VALUE_SET.has(stateOrValue.trim().toLowerCase());
  }
  const val = stateOrValue.value?.trim().toLowerCase();
  if (val && DELETED_VALUE_SET.has(val)) return true;
  return stateOrValue.description?.trim().toLowerCase() === "deleted";
}

/**
 * Returns true if an `object_state` lookup should be selectable in generic
 * registration/edit forms (restricted to Draft & Active; Inactive and Deleted
 * transitions must go through audited lifecycle/Trash flows).
 */
export function isSelectableRegistrationState(
  lookup?: { value?: string | null; description?: string | null } | null
): boolean {
  if (!lookup) return false;
  if (isDeletedState(lookup)) return false;
  const val = lookup.value?.trim().toLowerCase();
  return val === "object_state_draft" || val === "object_state_active";
}

/** Filters `object_state` lookups for the active directory status filter dropdown. */
export function isDirectoryFilterState(
  lookup?: { value?: string | null; description?: string | null } | null
): boolean {
  return Boolean(lookup && !isDeletedState(lookup));
}

export interface MemberStatusPresentation {
  label: string;
  variant: "success" | "danger" | "warning" | "secondary";
  isDeleted: boolean;
  isDraft: boolean;
}

/** Computes consistent status badge label and styling across list & detail views. */
export function getMemberStatusPresentation(member: {
  isActive?: boolean;
  state?: { value?: string | null; description?: string | null } | null;
}): MemberStatusPresentation {
  const val = member?.state?.value?.trim().toLowerCase();
  if (isDeletedState(member?.state)) {
    return {
      label: member?.state?.description || "Deleted",
      variant: "danger",
      isDeleted: true,
      isDraft: false,
    };
  }
  if (val === "object_state_draft") {
    return {
      label: member?.state?.description || "Draft",
      variant: "warning",
      isDeleted: false,
      isDraft: true,
    };
  }
  if (member?.isActive || val === "object_state_active") {
    return {
      label: member?.state?.description || "Active",
      variant: "success",
      isDeleted: false,
      isDraft: false,
    };
  }
  return {
    label: member?.state?.description || "Inactive",
    variant: "danger",
    isDeleted: false,
    isDraft: false,
  };
}
