import express from "express";
import * as ApiKeyController from "./controllers/api-key.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { ApiKeyPermission } from "../permission/enums/permission.enum";

const router = express.Router();

router.use(StaffAuthMiddleware.verifyStaff);

router
  .route("/")
  .get(
    StaffAuthMiddleware.restrictStaff(ApiKeyPermission.API_KEY_VIEW),
    ApiKeyController.listApiKeys
  )
  .post(
    StaffAuthMiddleware.restrictStaff(ApiKeyPermission.API_KEY_CREATE),
    ApiKeyController.createApiKey
  );

router
  .route("/:id")
  .patch(
    StaffAuthMiddleware.restrictStaff(ApiKeyPermission.API_KEY_UPDATE),
    ApiKeyController.updateApiKey
  )
  .delete(
    StaffAuthMiddleware.restrictStaff(ApiKeyPermission.API_KEY_DELETE),
    ApiKeyController.deleteApiKey
  );

router.post(
  "/:id/regenerate",
  StaffAuthMiddleware.restrictStaff(ApiKeyPermission.API_KEY_REGENERATE),
  ApiKeyController.regenerateApiKey
);

export default router;
