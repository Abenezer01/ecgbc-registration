import { Router } from "express";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { LogPermission } from "../permission/enums/permission.enum";
import { getActivityLogs, getActivityLog } from "./controllers/activity.controller";

const router = Router();

// All activity routes require staff authentication and audit_log.view
router.use(StaffAuthMiddleware.verifyStaff);
router.use(StaffAuthMiddleware.restrictStaff(LogPermission.LOG_VIEW));

// GET /api/v1/logs - Get activity logs with pagination
router.get("/", getActivityLogs);

// GET /api/v1/logs/:id - Get single activity log
router.get("/:id", getActivityLog);

export default router;
