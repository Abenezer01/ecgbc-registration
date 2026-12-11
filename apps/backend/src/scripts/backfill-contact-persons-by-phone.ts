import "dotenv/config";
import fs from "fs";
import path from "path";
import prisma from "../app/config/db.config";
import {
  BoardMemberCandidate,
  resolveContactPersonCandidate,
} from "../app/shared/services/contact-person-matcher.service";

interface BackfillOptions {
  apply: boolean;
  includeMembers: boolean;
  includeFellowships: boolean;
  exportAmbiguousPath?: string;
}

interface EntityScanRecord {
  entityType: "MEMBER" | "FELLOWSHIP";
  id: string;
  name: string;
  certificateNo: string;
  phoneNumber: string | null;
  hasContactPerson: boolean;
  boardMembers: BoardMemberCandidate[];
}

interface EntityStats {
  total: number;
  alreadyHasContactPerson: number;
  noBoardMembers: number;
  noOrgPhone: number;
  noPhoneMatch: number;
  uniquePhoneMatch: number;
  leaderHintResolved: number;
  ambiguousSkipped: number;
  createdCount: number;
}

function parseArgs(argv: string[]): BackfillOptions {
  const membersOnly = argv.includes("--members-only");
  const fellowshipsOnly = argv.includes("--fellowships-only");
  const exportIdx = argv.indexOf("--export-ambiguous");
  const exportAmbiguousPath =
    exportIdx >= 0 && argv[exportIdx + 1] ? argv[exportIdx + 1] : undefined;

  return {
    apply: argv.includes("--apply"),
    includeMembers: fellowshipsOnly ? false : true,
    includeFellowships: membersOnly ? false : true,
    exportAmbiguousPath,
  };
}

function initStats(total: number): EntityStats {
  return {
    total,
    alreadyHasContactPerson: 0,
    noBoardMembers: 0,
    noOrgPhone: 0,
    noPhoneMatch: 0,
    uniquePhoneMatch: 0,
    leaderHintResolved: 0,
    ambiguousSkipped: 0,
    createdCount: 0,
  };
}

async function processEntities(
  records: EntityScanRecord[],
  apply: boolean
): Promise<{
  stats: EntityStats;
  leaderResolvedRows: Array<{
    entityType: string;
    name: string;
    certificateNo: string;
    chosen: string;
    phone: string;
    candidateCount: number;
  }>;
  ambiguousRows: Array<{
    entityType: string;
    id: string;
    name: string;
    certificateNo: string;
    orgPhone: string | null;
    candidates: Array<{ id: string; fullName: string; phoneNumber: string }>;
  }>;
}> {
  const stats = initStats(records.length);
  const toCreate: Array<{
    entityType: "MEMBER" | "FELLOWSHIP";
    ownerId: string;
    fullName: string;
    phoneNumber: string;
  }> = [];
  const leaderResolvedRows: Array<{
    entityType: string;
    name: string;
    certificateNo: string;
    chosen: string;
    phone: string;
    candidateCount: number;
  }> = [];
  const ambiguousRows: Array<{
    entityType: string;
    id: string;
    name: string;
    certificateNo: string;
    orgPhone: string | null;
    candidates: Array<{ id: string; fullName: string; phoneNumber: string }>;
  }> = [];

  for (const rec of records) {
    if (rec.hasContactPerson) {
      stats.alreadyHasContactPerson++;
      continue;
    }

    const result = resolveContactPersonCandidate(rec.phoneNumber, rec.boardMembers);
    switch (result.status) {
      case "NO_BOARD_MEMBERS":
        stats.noBoardMembers++;
        break;
      case "NO_ORG_PHONE":
        stats.noOrgPhone++;
        break;
      case "NO_MATCH":
        stats.noPhoneMatch++;
        break;
      case "AMBIGUOUS":
        stats.ambiguousSkipped++;
        ambiguousRows.push({
          entityType: rec.entityType,
          id: rec.id,
          name: rec.name,
          certificateNo: rec.certificateNo,
          orgPhone: rec.phoneNumber,
          candidates: result.candidates.map((c) => ({
            id: c.id,
            fullName: c.fullName,
            phoneNumber: c.phoneNumber,
          })),
        });
        break;
      case "MATCHED":
        if (result.reason === "leader_hint_tie_breaker") {
          stats.leaderHintResolved++;
          leaderResolvedRows.push({
            entityType: rec.entityType,
            name: rec.name,
            certificateNo: rec.certificateNo,
            chosen: result.boardMember.fullName.trim(),
            phone: result.boardMember.phoneNumber.trim(),
            candidateCount: result.candidateCount,
          });
        } else {
          stats.uniquePhoneMatch++;
        }

        toCreate.push({
          entityType: rec.entityType,
          ownerId: rec.id,
          fullName: result.boardMember.fullName.trim(),
          phoneNumber: result.boardMember.phoneNumber.trim(),
        });
        break;
    }
  }

  if (apply && toCreate.length > 0) {
    // Re-verify existing ContactPerson ownership immediately before inserting
    const memberOwnerIds = toCreate
      .filter((r) => r.entityType === "MEMBER")
      .map((r) => r.ownerId);
    const fellowshipOwnerIds = toCreate
      .filter((r) => r.entityType === "FELLOWSHIP")
      .map((r) => r.ownerId);

    const [existingMemberCps, existingFellowshipCps] = await Promise.all([
      memberOwnerIds.length > 0
        ? prisma.contactPerson.findMany({
            where: { memberId: { in: memberOwnerIds } },
            select: { memberId: true },
          })
        : [],
      fellowshipOwnerIds.length > 0
        ? prisma.contactPerson.findMany({
            where: { councilFellowshipId: { in: fellowshipOwnerIds } },
            select: { councilFellowshipId: true },
          })
        : [],
    ]);

    const existingMemberSet = new Set(
      existingMemberCps.map((c) => c.memberId).filter(Boolean) as string[]
    );
    const existingFellowshipSet = new Set(
      existingFellowshipCps
        .map((c) => c.councilFellowshipId)
        .filter(Boolean) as string[]
    );

    const safeInserts = toCreate.filter((row) =>
      row.entityType === "MEMBER"
        ? !existingMemberSet.has(row.ownerId)
        : !existingFellowshipSet.has(row.ownerId)
    );

    const BATCH_SIZE = 100;
    for (let i = 0; i < safeInserts.length; i += BATCH_SIZE) {
      const slice = safeInserts.slice(i, i + BATCH_SIZE);
      await prisma.$transaction(
        slice.map((row) =>
          prisma.contactPerson.create({
            data: {
              fullName: row.fullName,
              phoneNumber: row.phoneNumber,
              email: null,
              ...(row.entityType === "MEMBER"
                ? { memberId: row.ownerId }
                : { councilFellowshipId: row.ownerId }),
            },
          })
        )
      );
    }

    stats.createdCount = safeInserts.length;
  }

  return { stats, leaderResolvedRows, ambiguousRows };
}

function printStats(label: string, stats: EntityStats, apply: boolean) {
  console.log(`\n--- ${label} ---`);
  console.log(`Total records               : ${stats.total}`);
  console.log(`Already had ContactPerson   : ${stats.alreadyHasContactPerson}`);
  console.log(`No active board members     : ${stats.noBoardMembers}`);
  console.log(`No valid church phone (<7d) : ${stats.noOrgPhone}`);
  console.log(`No matching board phone     : ${stats.noPhoneMatch}`);
  console.log(`Unique phone match (1:1)    : ${stats.uniquePhoneMatch}`);
  console.log(`Leader hint tie-breaker     : ${stats.leaderHintResolved}`);
  console.log(`Ambiguous ties (skipped)    : ${stats.ambiguousSkipped}`);
  console.log(
    `${apply ? "Created ContactPersons" : "Would create ContactPersons"} : ${
      apply
        ? stats.createdCount
        : stats.uniquePhoneMatch + stats.leaderHintResolved
    }`
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  console.log("=================================================================");
  console.log("   ECGBC Phase 1 Contact Person Backfill (Phone Match)");
  console.log("=================================================================");
  console.log(
    `Mode : ${options.apply ? "APPLY (Database WILL be modified)" : "DRY-RUN (Read-only preview)"}`
  );

  const scanRecords: EntityScanRecord[] = [];

  if (options.includeMembers) {
    const members = await prisma.member.findMany({
      select: {
        id: true,
        name: true,
        certificateNo: true,
        phoneNumber: true,
        contactPerson: { select: { id: true } },
        boardMembers: {
          where: { isActive: true },
          select: {
            id: true,
            fullName: true,
            fullNameEn: true,
            phoneNumber: true,
            isActive: true,
            title: { select: { value: true, description: true } },
          },
        },
      },
    });
    for (const m of members) {
      scanRecords.push({
        entityType: "MEMBER",
        id: m.id,
        name: m.name,
        certificateNo: m.certificateNo,
        phoneNumber: m.phoneNumber,
        hasContactPerson: Boolean(m.contactPerson),
        boardMembers: m.boardMembers,
      });
    }
  }

  if (options.includeFellowships) {
    const fellowships = await prisma.councilFellowship.findMany({
      select: {
        id: true,
        name: true,
        certificateNo: true,
        phoneNumber: true,
        contactPerson: { select: { id: true } },
        boardMembers: {
          where: { isActive: true },
          select: {
            id: true,
            fullName: true,
            fullNameEn: true,
            phoneNumber: true,
            isActive: true,
            title: { select: { value: true, description: true } },
          },
        },
      },
    });
    for (const f of fellowships) {
      scanRecords.push({
        entityType: "FELLOWSHIP",
        id: f.id,
        name: f.name,
        certificateNo: f.certificateNo,
        phoneNumber: f.phoneNumber,
        hasContactPerson: Boolean(f.contactPerson),
        boardMembers: f.boardMembers,
      });
    }
  }

  const memberRecords = scanRecords.filter((r) => r.entityType === "MEMBER");
  const fellowshipRecords = scanRecords.filter((r) => r.entityType === "FELLOWSHIP");

  const memberResult = options.includeMembers
    ? await processEntities(memberRecords, options.apply)
    : null;
  const fellowshipResult = options.includeFellowships
    ? await processEntities(fellowshipRecords, options.apply)
    : null;

  if (memberResult) printStats("Members", memberResult.stats, options.apply);
  if (fellowshipResult) printStats("Council Fellowships", fellowshipResult.stats, options.apply);

  const allLeaderResolved = [
    ...(memberResult?.leaderResolvedRows ?? []),
    ...(fellowshipResult?.leaderResolvedRows ?? []),
  ];
  const allAmbiguous = [
    ...(memberResult?.ambiguousRows ?? []),
    ...(fellowshipResult?.ambiguousRows ?? []),
  ];

  if (allLeaderResolved.length > 0) {
    console.log(`\n--- Leader-Hint Tie-Breaker Picks (${allLeaderResolved.length}) ---`);
    for (const row of allLeaderResolved) {
      console.log(
        `  [${row.entityType}] ${row.name} (${row.certificateNo}) -> ${row.chosen} (${row.phone}) [from ${row.candidateCount} candidates]`
      );
    }
  }

  if (allAmbiguous.length > 0) {
    console.log(`\n--- Ambiguous Ties Left for Manual Review (${allAmbiguous.length}) ---`);
    for (const row of allAmbiguous) {
      const names = row.candidates.map((c) => `${c.fullName} (${c.phoneNumber})`).join(" | ");
      console.log(
        `  [${row.entityType}] ${row.name} (${row.certificateNo}, phone: ${row.orgPhone}): ${names}`
      );
    }
  }

  if (options.exportAmbiguousPath) {
    const absPath = path.resolve(options.exportAmbiguousPath);
    fs.writeFileSync(absPath, JSON.stringify(allAmbiguous, null, 2), "utf8");
    console.log(`\nExported ${allAmbiguous.length} ambiguous records to ${absPath}`);
  }

  if (!options.apply) {
    console.log("\nDry-run complete. Re-run with --apply to write ContactPerson records.");
  }
}

main()
  .catch((err) => {
    console.error("Backfill failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
