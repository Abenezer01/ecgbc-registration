import express from "express";

import * as MemberController from "./controllers/member.controller";
import * as FileController from "../file/controllers/file.controller";
import * as MembersFilter from "./filters/member.filter";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import * as Permissions from "../permission/enums/permission.enum";
import { createMemberValidator } from "./validators/create-member.validator";
import { editMemberValidator } from "./validators/edit-member.validator";
import { inactiveMemberValidator } from "./validators/inactive-member.validator";
import { seedMembers } from "../../../seeders/members/selam/create.seeder";

const router = express.Router();

router.get("/public/verify/:certificateNo", MemberController.verifyCertificatePublic);

// Soft delete / deactivate (mark as inactive)
router.patch(
  "/:id/inactive",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_DEACTIVATE),
  inactiveMemberValidator,
  MemberController.softDeleteMember
);

router.get(
  "/inactive/all",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_INACTIVE),
  MemberController.getAllInactiveMembers
);

// Restore an inactive member to active
router.patch(
  "/:id/restore",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_RESTORE),
  MemberController.restoreMember
);

// Restore deleted member from Trash back to inactive
router.patch(
  "/:id/restore-inactive",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictAnyStaff([
    Permissions.MemberPermission.MEMBER_SOFT_DELETE,
    Permissions.MemberPermission.MEMBER_RESTORE,
  ]),
  MemberController.restoreDeletedToInactive
);

// Inactive count & list
router.get(
  "/inactive/count",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_INACTIVE),
  MemberController.getInactiveCount
);

router.get(
  "/inactive/list",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_INACTIVE),
  MemberController.getInactiveMembers
);

// Deleted / Trash counts & lists
router.get(
  "/deleted/count",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_DELETED),
  MemberController.getDeletedCount
);

router.get(
  "/deleted/list",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_DELETED),
  MemberController.getDeletedMembers
);

// Move to trash (soft delete)
router.patch(
  "/:id/delete",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_SOFT_DELETE),
  MemberController.permanentlyDeleteMember
);

// Hard delete (remove permanently from DB)
router.delete(
  "/:id/hard",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_HARD_DELETE),
  MemberController.hardDeleteMember
);

// Duplicate check & audit
router.post(
  "/check-duplicates",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictAnyStaff([
    Permissions.MemberPermission.MEMBER_CHECK_DUPLICATES,
    Permissions.MemberPermission.MEMBER_CREATE,
  ]),
  require("./controllers/duplicate-check.controller").checkMemberDuplicates
);

router.get(
  "/duplicates/audit",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_CHECK_DUPLICATES),
  require("./controllers/duplicate-check.controller").auditMemberDuplicates
);

router
  .route("/")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW),
    MembersFilter.getMembers,
    MemberController.getMembers
  )
  .put(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_CREATE),
    async (req, res, next) => {
      const members = await seedMembers();
      res.json({
        status: "success",
        data: members,
      });
    }
  )
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_CREATE),
    FileController.uploadMemberFiles.pre,
    FileController.uploadMemberFiles.post,
    createMemberValidator,
    MemberController.createMember
  );

router
  .route("/:id")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW),
    MemberController.getMember
  )
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictAnyStaff([
      Permissions.MemberPermission.MEMBER_UPDATE_PROFILE,
      Permissions.MemberPermission.MEMBER_MANAGE_BOARD,
    ]),
    editMemberValidator,
    MemberController.updateMember
  )
  .delete(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_HARD_DELETE),
    MemberController.hardDeleteMember
  );

router
  .route("/:id/active")
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_RESTORE),
    MemberController.activeMember
  );

// Lineage (Merger & Split)
router.get(
  "/:id/lineage",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_LINEAGE),
  require("./controllers/member-lineage.controller").getMemberLineage
);

router.post(
  "/:id/merge",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_MERGE),
  require("./controllers/member-lineage.controller").mergeIntoMember
);

router.post(
  "/:id/split",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_SPLIT),
  require("./controllers/member-lineage.controller").splitMember
);

// Fellowship & Regional Transfers
router.get(
  "/:id/transfers",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_VIEW_TRANSFERS),
  require("./controllers/member-transfer.controller").getMemberTransfers
);

router.post(
  "/:id/transfer",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_TRANSFER),
  require("./controllers/member-transfer.controller").transferMember
);

// Voluntary Closure Requests
router.post(
  "/:id/closure-request",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_SUBMIT),
  require("./controllers/member-closure.controller").submitMemberClosure
);

router.get(
  "/:id/closure-requests",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_VIEW),
  require("./controllers/member-closure.controller").getMemberClosures
);

router.get(
  "/closure-requests/all",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_VIEW),
  require("./controllers/member-closure.controller").getAllClosureRequests
);

router.get(
  "/closure-requests/:id",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_VIEW),
  require("./controllers/member-closure.controller").getClosureRequestById
);

router.post(
  "/closure-requests/:id/approve",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_REVIEW),
  require("./controllers/member-closure.controller").approveClosureRequest
);

router.post(
  "/closure-requests/:id/reject",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_REVIEW),
  require("./controllers/member-closure.controller").rejectClosureRequest
);

router.post(
  "/closure-requests/:id/cancel",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.ClosureRequestPermission.CLOSURE_REQUEST_SUBMIT),
  require("./controllers/member-closure.controller").cancelClosureRequest
);

router.get(
  "/check-certificate/:certificateNo",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_CREATE),
  MemberController.checkCertificateNumber
);

// Toggle board member active/inactive status
router.patch(
  "/:memberId/board-members/:boardMemberId/toggle-status",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_MANAGE_BOARD),
  MemberController.toggleBoardMemberStatus
);

// Preview & Regenerate certificate PDF
router.get(
  "/:id/preview-certificate",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_PREVIEW_CERTIFICATE),
  MemberController.previewCertificate
);

router.post(
  "/:id/regenerate-certificate",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_REGENERATE_CERTIFICATE),
  MemberController.regenerateCertificate
);

// Preview & Generate Letter of Certification PDF
router.get(
  "/:id/preview-letter",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_PREVIEW_LETTER),
  MemberController.previewCertificateLetter
);

router.post(
  "/:id/generate-letter",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictStaff(Permissions.MemberPermission.MEMBER_GENERATE_LETTER),
  MemberController.generateCertificateLetter
);

router.post(
  "/:id/files",
  StaffAuthMiddleware.verifyStaff,
  StaffAuthMiddleware.restrictAnyStaff([
    Permissions.MemberPermission.MEMBER_CREATE,
    Permissions.FilePermission.FILE_BULK_UPLOAD,
  ]),
  FileController.uploadMemberFiles.pre,
  FileController.uploadMemberFiles.post,
  MemberController.attachMemberFiles
);

export default router;
