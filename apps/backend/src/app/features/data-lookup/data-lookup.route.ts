import express from "express";

import * as DataLookupController from "./controllers/data-lookup.controller";
import * as DataLookupFilter from "./filters/data-lookup.filter";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { LookupPermission } from "../permission/enums/permission.enum";
import { getDataLookupsQueryValidator } from "./validators/get-data-lookups-query.validator";

const router = express.Router();

router
  .route("/")
  .get(
    getDataLookupsQueryValidator,
    DataLookupFilter.getDataLookups,
    DataLookupController.getDataLookups
  )
  .post(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(LookupPermission.LOOKUP_CREATE),
    DataLookupController.createDataLookup
  );

router
  .route("/:id")
  .patch(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictAnyStaff([
      LookupPermission.LOOKUP_UPDATE,
      LookupPermission.LOOKUP_MANAGE_REQUIRED_DOCS,
    ]),
    DataLookupController.updateDataLookup
  )
  .delete(
    StaffAuthMiddleware.verifyStaff,
    StaffAuthMiddleware.restrictStaff(LookupPermission.LOOKUP_DELETE),
    DataLookupController.deleteDataLookup
  );

export default router;
