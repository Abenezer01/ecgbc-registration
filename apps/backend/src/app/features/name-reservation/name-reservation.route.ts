import { Router } from "express";
import {
  checkName,
  createReservation,
  getReservations,
  getReservationById,
  updateReservationStatus,
  getReservationByCode,
} from "./controllers/name-reservation.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { NameReservationPermission } from "../permission/enums/permission.enum";

import cors from "cors";

const router = Router();

const publicCors = cors({
  origin: function (origin: any, callback: any) {
    callback(null, true);
  },
  methods: ["GET", "POST", "OPTIONS"],
  credentials: true,
});

router.options("/public/check", publicCors);
router.options("/public/request", publicCors);
router.options("/public/code/:code", publicCors);

router.post("/public/check", publicCors, checkName);
router.post("/public/request", publicCors, createReservation);
router.get("/public/code/:code", publicCors, getReservationByCode);

router.use(StaffAuthMiddleware.verifyStaff);
router.post(
  "/",
  StaffAuthMiddleware.restrictStaff(NameReservationPermission.NAME_RESERVATION_CREATE),
  createReservation
);
router.get(
  "/",
  StaffAuthMiddleware.restrictStaff(NameReservationPermission.NAME_RESERVATION_VIEW),
  getReservations
);
router.get(
  "/:id",
  StaffAuthMiddleware.restrictStaff(NameReservationPermission.NAME_RESERVATION_VIEW),
  getReservationById
);
router.patch(
  "/:id/status",
  StaffAuthMiddleware.restrictStaff(NameReservationPermission.NAME_RESERVATION_REVIEW),
  updateReservationStatus
);

export default router;
