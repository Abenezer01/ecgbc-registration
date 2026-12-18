import prisma from "../../config/db.config";
import { CommonObjectState } from "../../features/data-lookup/enums/data-lookup.enum";

export const DELETED_STATE_VALUES = [
  CommonObjectState.DELETED,
  "object_state_deleted",
] as const;

const DELETED_VALUE_SET = new Set(
  DELETED_STATE_VALUES.map((v) => v.toLowerCase())
);

/** Returns true for either canonical or typo-variant Deleted `DataLookup.value`. */
export function isDeletedStateValue(value?: string | null): boolean {
  if (!value) return false;
  return DELETED_VALUE_SET.has(value.trim().toLowerCase());
}

/** Prisma relation filter excluding members in `Deleted` state. */
export const excludeDeletedMemberStateWhere = {
  state: {
    value: {
      notIn: [...DELETED_STATE_VALUES],
    },
  },
};

export async function getDeletedStateLookups() {
  return prisma.dataLookup.findMany({
    where: {
      type: "object_state",
      value: { in: [...DELETED_STATE_VALUES] },
    },
  });
}

export async function getDeletedStateIds(): Promise<string[]> {
  const rows = await getDeletedStateLookups();
  return rows.map((r) => r.id);
}

export async function resolveDeletedStateLookup() {
  const rows = await getDeletedStateLookups();
  return (
    rows.find((r) => r.value === CommonObjectState.DELETED) ?? rows[0] ?? null
  );
}

export interface HardDeleteEligibility {
  canHardDelete: boolean;
  blockReasons: string[];
}

/**
 * Computes hard-delete eligibility in a single batched query pass for one or
 * many Trash members, preventing orphan financial CRVs or broken lineage graphs.
 */
export async function getHardDeleteEligibilityMap(
  memberIds: string[]
): Promise<Map<string, HardDeleteEligibility>> {
  const result = new Map<string, HardDeleteEligibility>();
  if (memberIds.length === 0) return result;

  const [financialLocks, lineageLinks, transferLinks] = await Promise.all([
    prisma.reportingFee.findMany({
      where: {
        memberId: { in: memberIds },
        OR: [
          { currentActionState: { in: ["PAID", "RECONCILED"] } },
          { paidAmount: { gt: 0 } },
          { crv: { not: null } },
        ],
      },
      select: { memberId: true },
    }),
    prisma.memberLineage.findMany({
      where: {
        OR: [
          { parentMemberId: { in: memberIds } },
          { childMemberId: { in: memberIds } },
        ],
      },
      select: { parentMemberId: true, childMemberId: true },
    }),
    prisma.memberTransfer.findMany({
      where: { memberId: { in: memberIds } },
      select: { memberId: true },
    }),
  ]);

  const financialSet = new Set(financialLocks.map((f) => f.memberId));
  const lineageSet = new Set<string>();
  for (const link of lineageLinks) {
    lineageSet.add(link.parentMemberId);
    lineageSet.add(link.childMemberId);
  }
  const transferSet = new Set(transferLinks.map((t) => t.memberId));

  for (const id of memberIds) {
    const reasons: string[] = [];
    if (financialSet.has(id)) reasons.push("Paid reporting fees or CRV receipts");
    if (lineageSet.has(id)) reasons.push("Merge/split lineage records");
    if (transferSet.has(id)) reasons.push("Fellowship transfer history");
    result.set(id, {
      canHardDelete: reasons.length === 0,
      blockReasons: reasons,
    });
  }

  return result;
}
