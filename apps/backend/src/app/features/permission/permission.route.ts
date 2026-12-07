import express from "express";

import * as PermissionController from "./controllers/permission.controller";
import * as AuthMiddleware from "../auth/middlewares/auth.middleware";
import * as PermissionFilter from "./filters/permission.filter";
import { RolePermission, StaffPermission } from "./enums/permission.enum";

const router = express.Router();

router
  .route("/")
  .get(
    AuthMiddleware.verifyStaff,
    AuthMiddleware.restrictAnyStaff([
      RolePermission.ROLE_VIEW,
      RolePermission.ROLE_CREATE,
      RolePermission.ROLE_UPDATE,
      StaffPermission.STAFF_MANAGE_OVERRIDES,
    ]),
    PermissionFilter.getPermissions,
    PermissionController.getPermissions
  );

export default router;
