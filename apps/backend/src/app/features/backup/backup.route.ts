import express from "express";
import * as BackupController from "./controllers/backup.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { BackupPermission } from "../permission/enums/permission.enum";
import { requireScope, verifyApiKey } from "../external-api/middlewares/api-key.middleware";

const router = express.Router();

// Machine-to-machine endpoints for the local standby sync runner (API key auth)
router.post(
  "/sync/heartbeat",
  verifyApiKey,
  requireScope("backup:sync"),
  BackupController.syncAgentHeartbeat
);
router.post(
  "/sync/report",
  verifyApiKey,
  requireScope("backup:sync"),
  BackupController.syncAgentReport
);

// Staff Admin Portal endpoints (JWT + RBAC)
router.use(StaffAuthMiddleware.verifyStaff);

router.get(
  "/overview",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_VIEW),
  BackupController.getBackupOverview
);

router.get(
  "/runs",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_VIEW),
  BackupController.listBackupRuns
);

router.post(
  "/trigger",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_CREATE),
  BackupController.triggerBackup
);

router.post(
  "/runs/:id/verify",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_CREATE),
  BackupController.verifyBackupRun
);

router.get(
  "/runs/:id/download",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_DOWNLOAD),
  BackupController.downloadBackupRun
);

router.delete(
  "/runs/:id",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_DELETE),
  BackupController.deleteBackupRun
);

router.put(
  "/config",
  StaffAuthMiddleware.restrictStaff(BackupPermission.BACKUP_MANAGE),
  BackupController.updateConfig
);

router.get(
  "/sync/nodes",
  StaffAuthMiddleware.restrictStaff(BackupPermission.SYNC_VIEW),
  BackupController.listSyncNodes
);

router.get(
  "/sync/runs",
  StaffAuthMiddleware.restrictStaff(BackupPermission.SYNC_VIEW),
  BackupController.listSyncRuns
);

router.post(
  "/sync/request",
  StaffAuthMiddleware.restrictStaff(BackupPermission.SYNC_TRIGGER),
  BackupController.triggerRemoteSync
);

export default router;
