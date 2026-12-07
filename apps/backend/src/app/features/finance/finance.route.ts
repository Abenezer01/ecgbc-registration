import express from "express";
import * as FinanceController from "./controllers/finance.controller";
import * as FeeRuleController from "./controllers/fee-rule.controller";
import * as PaymentMethodController from "./controllers/payment-method.controller";
import * as StaffAuthMiddleware from "../auth/middlewares/auth.middleware";
import { FinancePermission } from "./enums/finance-permission.enum";
import { ReportPermission } from "../permission/enums/permission.enum";
import { restrictStaff, restrictAnyStaff } from "../auth/middlewares/auth.middleware";

const router = express.Router();

router.get("/public/verify/:feeId", FinanceController.verifyFeePublic);

router.use(StaffAuthMiddleware.verifyStaff);

// Dashboard summary
router.get(
  "/summary",
  restrictStaff(FinancePermission.FINANCE_VIEW_SUMMARY),
  FinanceController.getFinanceSummary
);

// Fee rates (deprecated, will be removed)
router.get(
  "/fee-rates",
  restrictStaff(FinancePermission.FINANCE_VIEW_FEES),
  FinanceController.getCategoryFeeRates
);
router.put(
  "/fee-rates/:categoryId",
  restrictStaff(FinancePermission.FINANCE_MANAGE_FEE_RULES),
  FinanceController.upsertCategoryFeeRate
);

// Fee Rules (Settings)
router.get(
  "/fee-rules",
  restrictStaff(FinancePermission.FINANCE_VIEW_FEES),
  FeeRuleController.getFeeRules
);
router.post(
  "/fee-rules",
  restrictStaff(FinancePermission.FINANCE_MANAGE_FEE_RULES),
  FeeRuleController.createFeeRule
);
router.patch(
  "/fee-rules/:id",
  restrictStaff(FinancePermission.FINANCE_MANAGE_FEE_RULES),
  FeeRuleController.updateFeeRule
);
router.delete(
  "/fee-rules/:id",
  restrictStaff(FinancePermission.FINANCE_MANAGE_FEE_RULES),
  FeeRuleController.deleteFeeRule
);
router.post(
  "/fee-rules/generate-missing/:reportRequestId",
  restrictStaff(FinancePermission.FINANCE_GENERATE_FEES),
  FeeRuleController.generateMissingFees
);

// Reporting fees
router.get(
  "/fees",
  restrictStaff(FinancePermission.FINANCE_VIEW_FEES),
  FinanceController.getReportingFees
);
router.get(
  "/fees/preview",
  restrictAnyStaff([
    FinancePermission.FINANCE_VIEW_FEES,
    ReportPermission.REPORT_CREATE,
    ReportPermission.REPORT_UPDATE,
  ]),
  FinanceController.getFeePreview
);
router.post(
  "/fees/generate",
  restrictStaff(FinancePermission.FINANCE_GENERATE_FEES),
  FinanceController.generateFee
);
router.patch(
  "/fees/:id/send",
  restrictStaff(FinancePermission.FINANCE_SEND_INVOICE),
  FinanceController.sendFee
);
router.patch(
  "/fees/:id/pay",
  restrictStaff(FinancePermission.FINANCE_RECORD_PAYMENT),
  FinanceController.markFeePaid
);

// Payment Verification
router.post(
  "/verify",
  restrictAnyStaff([
    FinancePermission.FINANCE_VERIFY_RECEIPT,
    FinancePermission.FINANCE_RECORD_PAYMENT,
    ReportPermission.REPORT_CREATE,
    ReportPermission.REPORT_UPDATE,
  ]),
  FinanceController.verifyPayment
);

// Payment Methods Settings
router.get(
  "/payment-methods",
  restrictAnyStaff([
    FinancePermission.FINANCE_VIEW_FEES,
    FinancePermission.FINANCE_MANAGE_PAYMENT_METHODS,
    ReportPermission.REPORT_CREATE,
    ReportPermission.REPORT_UPDATE,
  ]),
  PaymentMethodController.getPaymentMethods
);
router.put(
  "/payment-methods/:methodId",
  restrictStaff(FinancePermission.FINANCE_MANAGE_PAYMENT_METHODS),
  PaymentMethodController.upsertPaymentMethodConfig
);

export default router;
