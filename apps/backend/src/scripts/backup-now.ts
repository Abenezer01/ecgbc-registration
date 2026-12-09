import "dotenv/config";
import consola from "consola";
import prisma from "../app/config/db.config";
import { executeBackup } from "../app/features/backup/services/backup.service";

async function main() {
  consola.info("Starting manual CLI database backup...");
  const run = await executeBackup({
    type: "MANUAL",
    triggerSource: "CLI",
  });
  consola.success(`Backup completed: ${run.filename} (${run.sizeBytes} bytes, sha256=${run.sha256})`);
}

main()
  .catch((err) => {
    consola.error("CLI backup failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
