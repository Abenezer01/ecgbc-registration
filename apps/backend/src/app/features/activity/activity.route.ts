import { Router } from "express";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { LogPermission } from "../permission/enums/permission.enum";
import { clientErrorRateLimiter } from "../../shared/middlewares/rate-limit.middleware";
import {
  getActivityLogs,
  getActivityLog,
  recordClientError,
} from "./controllers/activity.controller";

const router = Router();

// Public/semi-public client-side form error beacon (supports public /apply & authenticated portals)
router.post("/client-error", clientErrorRateLimiter, recordClientError);

// Staff-authenticated audit log queries
router.use(StaffAuthMiddleware.verifyStaff);
router.use(StaffAuthMiddleware.restrictStaff(LogPermission.LOG_VIEW));

// GET /api/v1/logs - Get activity logs with pagination
router.get("/", getActivityLogs);

// GET /api/v1/logs/:id - Get single activity log
router.get("/:id", getActivityLog);

export default router;
