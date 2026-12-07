import express from "express";

import * as StaffController from "./controllers/staff.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { StaffPermission } from "../permission/enums/permission.enum";
import { createStaffValidator } from "./validators/create-staff.validator";
import { getStaffsQueryValidator } from "./validators/get-staffs.validator";
import { editStaffValidator } from "./validators/edit-staff.validator";

const router = express.Router();

router
  .route("/")
  .get(
    StaffAuthMiddleware.verifyStaff,
    getStaffsQueryValidator,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_VIEW),
    StaffController.getStaffs
  )
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_CREATE),
    StaffController.uploadImage.pre,
    StaffController.uploadImage.post,
    createStaffValidator,
    StaffController.createStaff
  );

router
  .route("/:id/stats")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_VIEW_ACTIVITY),
    StaffController.getStaffStats
  );

router
  .route("/:id/logs")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_VIEW_ACTIVITY),
    StaffController.getStaffLogs
  );

router
  .route("/:id/permissions")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictAnyStaff([
      StaffPermission.STAFF_VIEW,
      StaffPermission.STAFF_MANAGE_OVERRIDES,
    ]),
    StaffController.getStaffPermissions
  )
  .put(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_MANAGE_OVERRIDES),
    StaffController.updateStaffPermissions
  );

router
  .route("/:id")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_VIEW),
    StaffController.getStaff
  )
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_UPDATE),
    StaffController.uploadImage.pre,
    StaffController.uploadImage.post,
    editStaffValidator,
    StaffController.updateStaff
  )
  .delete(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_DELETE),
    StaffController.deleteStaff
  );

router
  .route("/update/:id")
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictToOwner,
    StaffController.uploadImage.pre,
    StaffController.uploadImage.post,
    editStaffValidator,
    StaffController.updateStaff
  );

// Fellowship assignment routes
router
  .route("/:id/fellowships")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_VIEW),
    StaffController.getStaffFellowships
  )
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_ASSIGN_FELLOWSHIPS),
    StaffController.assignStaffFellowships
  )
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_ASSIGN_FELLOWSHIPS),
    StaffController.updateStaffFellowships
  );

router
  .route("/:id/fellowships/:fellowshipId")
  .delete(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(StaffPermission.STAFF_ASSIGN_FELLOWSHIPS),
    StaffController.removeStaffFellowship
  );

export default router;
