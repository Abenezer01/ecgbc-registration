import prisma from "../../config/db.config";

export interface BoardMemberCandidate {
  id: string;
  fullName: string;
  fullNameEn?: string | null;
  phoneNumber: string;
  isActive?: boolean;
  title?: {
    value?: string | null;
    description?: string | null;
  } | null;
}

export type ContactPersonMatchResult =
  | { status: "NO_ORG_PHONE" }
  | { status: "NO_BOARD_MEMBERS" }
  | { status: "NO_MATCH" }
  | {
      status: "AMBIGUOUS";
      reason: "multiple_equal_tier_candidates";
      candidates: BoardMemberCandidate[];
    }
  | {
      status: "MATCHED";
      reason: "unique_phone_match" | "leader_hint_tie_breaker";
      boardMember: BoardMemberCandidate;
      candidateCount: number;
    };

const DEPUTY_TITLE_REGEX =
  /(?:ም\/?\s*(?:ሰብሳቢ|ስብሳቢ|መሪ|ፕሬዝዳንት|ፕሬዚዳንት)|ምክትል\s+(?:ሰብሳቢ|ስብሳቢ|መሪ|ፕሬዝዳንት|ፕሬዚዳንት)|vice\s*(?:chair(?:person|man)?|president)|deputy\b)/gi;

const REPRESENTATIVE_HINT_REGEX =
  /(?:^|[\s(])(ዋና\s*ተወካይ|ተወካይ|contact(?:\s+person)?|representative)(?:$|[\s)])/i;

const SENIOR_LEADER_HINT_REGEX =
  /(ዋና\s*መሪ|ዋና\s*(?:ሰብሳቢ|ስብሳቢ)|ባለራዕይ|መስራች|ሰብሳቢ|ስብሳቢ|ፕሬዝዳንት|ፕሬዚዳንት|ፓ\/ር|ፓስተር|መጋቢ|senior\s*pastor|chair(?:person|man)?|president|founder|general\s*secretary)/i;

/**
 * Extracts normalized phone tokens from free-form phone strings (handles Ethiopian
 * local/international prefixes, `+251 09...` typos, spaces, dashes, and multi-number lists).
 */
export function extractNormalizedPhones(raw?: string | null): string[] {
  if (!raw || typeof raw !== "string") return [];

  const parts = raw
    .split(/[\/,;|&\n]+|\bor\b/i)
    .map((segment) => segment.trim())
    .filter(Boolean);

  const normalized = new Set<string>();
  for (const part of parts) {
    let digits = part.replace(/[^\d]/g, "");
    if (!digits) continue;

    if (digits.startsWith("00")) {
      digits = digits.slice(2);
    }

    if (digits.startsWith("251")) {
      let local = digits.slice(3);
      if (local.startsWith("0")) local = local.slice(1);
      if (local.length === 9 && /^[97]/.test(local)) {
        digits = `0${local}`;
      }
    } else if (!digits.startsWith("0") && digits.length === 9 && /^[97]/.test(digits)) {
      digits = `0${digits}`;
    }

    if (digits.length >= 7) {
      normalized.add(digits);
    }
  }

  return Array.from(normalized);
}

/**
 * Scores a board member's likelihood of being the primary Contact Person when
 * multiple board members share the organization's phone number:
 * - Tier 2: explicit representative / contact marker (`ተወካይ`, `representative`, etc.)
 * - Tier 1: non-deputy senior leadership title/prefix (`ዋና መሪ`, `ሰብሳቢ`, `ፓ/ር`, etc.)
 * - Tier 0: no leadership/contact hint (or explicitly deputy, e.g. `ም/ሰብሳቢ`)
 */
export function getLeaderHintTier(boardMember: BoardMemberCandidate): 0 | 1 | 2 {
  const combined = [
    boardMember.fullName,
    boardMember.fullNameEn,
    boardMember.title?.description,
    boardMember.title?.value,
  ]
    .filter(Boolean)
    .join(" ");

  if (!combined) return 0;

  if (REPRESENTATIVE_HINT_REGEX.test(combined)) {
    return 2;
  }

  const withoutDeputy = combined.replace(DEPUTY_TITLE_REGEX, " ");
  if (SENIOR_LEADER_HINT_REGEX.test(withoutDeputy)) {
    return 1;
  }

  return 0;
}

/**
 * Matches an organization's phone number against its active board members to determine
 * whether one board member clearly qualifies as the Contact Person.
 */
export function resolveContactPersonCandidate(
  orgPhone: string | null | undefined,
  boardMembers: BoardMemberCandidate[]
): ContactPersonMatchResult {
  const activeBoard = boardMembers.filter((bm) => bm.isActive !== false);
  if (activeBoard.length === 0) {
    return { status: "NO_BOARD_MEMBERS" };
  }

  const orgPhones = new Set(extractNormalizedPhones(orgPhone));
  if (orgPhones.size === 0) {
    return { status: "NO_ORG_PHONE" };
  }

  const phoneMatches = activeBoard.filter((bm) =>
    extractNormalizedPhones(bm.phoneNumber).some((p) => orgPhones.has(p))
  );

  if (phoneMatches.length === 0) {
    return { status: "NO_MATCH" };
  }

  if (phoneMatches.length === 1) {
    return {
      status: "MATCHED",
      reason: "unique_phone_match",
      boardMember: phoneMatches[0],
      candidateCount: 1,
    };
  }

  // Tie-break shared-phone board members only when a unique highest-tier leader/contact hint wins
  const scored = phoneMatches.map((bm) => ({
    bm,
    tier: getLeaderHintTier(bm),
  }));
  const maxTier = Math.max(...scored.map((item) => item.tier));

  if (maxTier > 0) {
    const topCandidates = scored
      .filter((item) => item.tier === maxTier)
      .map((item) => item.bm);

    if (topCandidates.length === 1) {
      return {
        status: "MATCHED",
        reason: "leader_hint_tie_breaker",
        boardMember: topCandidates[0],
        candidateCount: phoneMatches.length,
      };
    }
  }

  return {
    status: "AMBIGUOUS",
    reason: "multiple_equal_tier_candidates",
    candidates: phoneMatches,
  };
}

const BOARD_MEMBER_MATCH_SELECT = {
  where: { isActive: true },
  select: {
    id: true,
    fullName: true,
    fullNameEn: true,
    phoneNumber: true,
    isActive: true,
    title: { select: { value: true, description: true } },
  },
} as const;

async function applyMatchedContactPerson(params: {
  orgPhone?: string | null;
  hasExistingContactPerson: boolean;
  boardMembers: BoardMemberCandidate[];
  owner: { memberId: string } | { councilFellowshipId: string };
}) {
  if (params.hasExistingContactPerson) {
    return { status: "ALREADY_EXISTS" as const, contactPerson: null };
  }

  const resolution = resolveContactPersonCandidate(
    params.orgPhone,
    params.boardMembers
  );
  if (resolution.status !== "MATCHED") {
    return { status: resolution.status, contactPerson: null };
  }

  const created = await prisma.contactPerson.create({
    data: {
      fullName: resolution.boardMember.fullName.trim(),
      phoneNumber: resolution.boardMember.phoneNumber.trim(),
      email: null,
      ...params.owner,
    },
  });

  return {
    status: resolution.status,
    reason: resolution.reason,
    contactPerson: created,
  };
}

/**
 * Automatically populates `ContactPerson` for a member if none exists yet and
 * the member's phone uniquely resolves to an active board member.
 */
export async function autoPopulateMissingContactPersonForMember(memberId: string) {
  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      phoneNumber: true,
      contactPerson: { select: { id: true } },
      boardMembers: BOARD_MEMBER_MATCH_SELECT,
    },
  });

  if (!member) {
    return { status: "NOT_FOUND" as const, contactPerson: null };
  }

  return applyMatchedContactPerson({
    orgPhone: member.phoneNumber,
    hasExistingContactPerson: Boolean(member.contactPerson),
    boardMembers: member.boardMembers,
    owner: { memberId: member.id },
  });
}

/**
 * Automatically populates `ContactPerson` for a council fellowship if none exists yet and
 * the fellowship's phone uniquely resolves to an active board member.
 */
export async function autoPopulateMissingContactPersonForFellowship(
  fellowshipId: string
) {
  const fellowship = await prisma.councilFellowship.findUnique({
    where: { id: fellowshipId },
    select: {
      id: true,
      phoneNumber: true,
      contactPerson: { select: { id: true } },
      boardMembers: BOARD_MEMBER_MATCH_SELECT,
    },
  });

  if (!fellowship) {
    return { status: "NOT_FOUND" as const, contactPerson: null };
  }

  return applyMatchedContactPerson({
    orgPhone: fellowship.phoneNumber,
    hasExistingContactPerson: Boolean(fellowship.contactPerson),
    boardMembers: fellowship.boardMembers,
    owner: { councilFellowshipId: fellowship.id },
  });
}
