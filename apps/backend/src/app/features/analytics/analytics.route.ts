import express from "express";
import * as AnalyticsController from "./controllers/analytics.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { DashboardPermission } from "../permission/enums/permission.enum";

const router = express.Router();

router
  .route("/")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(DashboardPermission.DASHBOARD_VIEW_ANALYTICS),
    AnalyticsController.getAnalytics
  );

export default router;
