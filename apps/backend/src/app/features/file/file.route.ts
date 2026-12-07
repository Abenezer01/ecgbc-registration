import express from "express";

import * as FileController from "./controllers/file.controller";
import * as FilesFilter from "./filters/file.filter";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import * as Permissions from "../permission/enums/permission.enum";
import {
  createMemberFileValidator,
  createMemberFilesValidator,
} from "./validators/create-file.validator";

const router = express.Router();

router
  .route("/")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_VIEW),
    FilesFilter.getFiles,
    FileController.getFiles
  );

router
  .route("/expiring")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictAnyStaff([
      Permissions.FilePermission.FILE_VIEW,
      Permissions.DashboardPermission.DASHBOARD_VIEW_EXPIRING_DOCS,
    ]),
    FileController.getExpiringFiles
  );

router
  .route("/member")
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_UPLOAD),
    FileController.uploadFile.pre,
    FileController.uploadFile.post,
    createMemberFileValidator,
    FileController.createMemberFile
  );

router
  .route("/member/bulk-upload")
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_BULK_UPLOAD),
    FileController.uploadMemberFiles.pre,
    FileController.uploadMemberFiles.post,
    createMemberFilesValidator,
    FileController.bulkUploadMemberFiles
  );

router
  .route("/fellowship/bulk-upload")
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_BULK_UPLOAD),
    FileController.uploadFellowshipFiles.pre,
    FileController.uploadFellowshipFiles.post,
    FileController.bulkUploadFellowshipFiles
  );

router
  .route("/fellowship")
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_UPLOAD),
    FileController.uploadFile.pre,
    FileController.uploadFile.post,
    FileController.createFellowshipFile
  );

router
  .route("/:id")
  .get(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_VIEW),
    FileController.getFile
  )
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_UPDATE),
    FileController.uploadFile.pre,
    FileController.uploadFile.post,
    FileController.updateFile
  )
  .delete(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(Permissions.FilePermission.FILE_DELETE),
    FileController.deleteFile
  );

export default router;
