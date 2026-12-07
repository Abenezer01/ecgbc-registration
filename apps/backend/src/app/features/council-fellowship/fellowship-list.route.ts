import express from "express";

import * as FellowshipListController from "./controllers/fellowship-list.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import * as Permissions from "../permission/enums/permission.enum";

const router = express.Router();

router.get(
  "/",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictAnyStaff([
    Permissions.CouncilFellowship.COUNCIL_FELLOWSHIP_VIEW,
    Permissions.MemberPermission.MEMBER_VIEW,
    Permissions.MemberPermission.MEMBER_CREATE,
    Permissions.MemberPermission.MEMBER_TRANSFER,
    Permissions.StaffPermission.STAFF_ASSIGN_FELLOWSHIPS,
    Permissions.FinancePermission.FINANCE_VIEW_FEES,
    Permissions.FinancePermission.FINANCE_VIEW_SUMMARY,
  ]),
  FellowshipListController.getFellowshipList
);

export default router;
