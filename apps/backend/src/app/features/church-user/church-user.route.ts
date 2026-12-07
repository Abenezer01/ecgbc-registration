import express from "express";
import * as ChurchUserController from "./controllers/church-user.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { ChurchUserPermission } from "../permission/enums/permission.enum";
import {
  createChurchUserValidator,
  updateChurchUserValidator,
  adminResetPasswordValidator,
  handleValidationErrors,
} from "./validators/church-user.validator";

const router = express.Router();

router.use(StaffAuthMiddleware.verifyStaff);

// Get all church users (with pagination and filtering)
router.get(
  "/",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_VIEW),
  ChurchUserController.getChurchUsers
);

// Get church users by member ID
router.get(
  "/member/:memberId",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_VIEW),
  ChurchUserController.getChurchUsersByMember
);

// Get single church user by ID
router.get(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_VIEW),
  ChurchUserController.getChurchUser
);

// Create new church user
router.post(
  "/",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_CREATE),
  createChurchUserValidator,
  handleValidationErrors,
  ChurchUserController.createChurchUser
);

// Update church user
router.patch(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_UPDATE),
  updateChurchUserValidator,
  handleValidationErrors,
  ChurchUserController.updateChurchUser
);

// Delete church user (soft delete)
router.delete(
  "/:id",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_DELETE),
  ChurchUserController.deleteChurchUser
);

// Reset user password (admin function)
router.post(
  "/:id/reset-password",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_RESET_PASSWORD),
  adminResetPasswordValidator,
  handleValidationErrors,
  ChurchUserController.resetUserPassword
);

// Toggle user status (activate/deactivate)
router.patch(
  "/:id/status",
  StaffAuthMiddleware.restrictStaff(ChurchUserPermission.CHURCH_USER_TOGGLE_STATUS),
  ChurchUserController.toggleUserStatus
);

export default router;
