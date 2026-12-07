import { Router } from "express";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { ReportRequestPermission } from "../permission/enums/permission.enum";
import {
  getReportRequests,
  getReportRequest,
  createReportRequest,
  updateReportRequest,
  deleteReportRequest,
} from "./controllers/report-request.controller";

const router = Router();

router.use(StaffAuthMiddleware.verifyStaff);

router.get(
  "/",
  StaffAuthMiddleware.restrictStaff(ReportRequestPermission.REPORT_REQUEST_VIEW),
  getReportRequests
);
router.get(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ReportRequestPermission.REPORT_REQUEST_VIEW),
  getReportRequest
);
router.post(
  "/",
  StaffAuthMiddleware.restrictStaff(ReportRequestPermission.REPORT_REQUEST_CREATE),
  createReportRequest
);
router.patch(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ReportRequestPermission.REPORT_REQUEST_UPDATE),
  updateReportRequest
);
router.delete(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ReportRequestPermission.REPORT_REQUEST_DELETE),
  deleteReportRequest
);

export default router;
