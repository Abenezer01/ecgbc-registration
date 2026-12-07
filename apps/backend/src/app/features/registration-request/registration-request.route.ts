import { Router } from "express";
import {
  submitRegistration,
  getRegistrations,
  getRegistrationById,
  approveRegistration,
  rejectRegistration,
} from "./controllers/registration-request.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import * as FileController from "../file/controllers/file.controller";
import { ApplicationPermission } from "../permission/enums/permission.enum";

import cors from "cors";

const router = Router();

const publicCors = cors({
  origin: function (origin: any, callback: any) {
    callback(null, true);
  },
  methods: ["GET", "POST", "OPTIONS"],
  credentials: true,
});

router.options("/public/apply", publicCors);

router.post(
  "/public/apply",
  publicCors,
  FileController.uploadMemberFiles.pre,
  FileController.uploadMemberFiles.post,
  submitRegistration
);

router.use(StaffAuthMiddleware.verifyStaff);
router.get(
  "/",
  StaffAuthMiddleware.restrictStaff(ApplicationPermission.APPLICATION_VIEW),
  getRegistrations
);
router.get(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ApplicationPermission.APPLICATION_VIEW),
  getRegistrationById
);
router.get(
  "/:id/duplicates",
  StaffAuthMiddleware.restrictStaff(ApplicationPermission.APPLICATION_VIEW),
  require("./controllers/duplicate-check.controller").checkRegistrationDuplicates
);
router.post(
  "/:id/approve",
  StaffAuthMiddleware.restrictStaff(ApplicationPermission.APPLICATION_APPROVE),
  approveRegistration
);
router.post(
  "/:id/reject",
  StaffAuthMiddleware.restrictStaff(ApplicationPermission.APPLICATION_REJECT),
  rejectRegistration
);

export default router;
