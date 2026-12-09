export enum DashboardPermission {
  DASHBOARD_VIEW = "dashboard.view",
  DASHBOARD_VIEW_ANALYTICS = "dashboard.view_analytics",
  DASHBOARD_VIEW_EXPIRING_DOCS = "dashboard.view_expiring_docs",
}

export enum MemberPermission {
  MEMBER_VIEW = "member.view",
  MEMBER_VIEW_INACTIVE = "member.view_inactive",
  MEMBER_VIEW_DELETED = "member.view_deleted",
  MEMBER_CREATE = "member.create",
  MEMBER_UPDATE_PROFILE = "member.update_profile",
  MEMBER_EXPORT = "member.export",
  MEMBER_CHECK_DUPLICATES = "member.check_duplicates",
  MEMBER_VIEW_BOARD = "member.view_board",
  MEMBER_MANAGE_BOARD = "member.manage_board",
  MEMBER_VIEW_LINEAGE = "member.view_lineage",
  MEMBER_MERGE = "member.merge",
  MEMBER_SPLIT = "member.split",
  MEMBER_VIEW_TRANSFERS = "member.view_transfers",
  MEMBER_TRANSFER = "member.transfer",
  MEMBER_PREVIEW_CERTIFICATE = "member.preview_certificate",
  MEMBER_REGENERATE_CERTIFICATE = "member.regenerate_certificate",
  MEMBER_PREVIEW_LETTER = "member.preview_letter",
  MEMBER_GENERATE_LETTER = "member.generate_letter",
  MEMBER_ADVANCE_APPROVAL = "member.advance_approval",
  MEMBER_DEACTIVATE = "member.deactivate",
  MEMBER_RESTORE = "member.restore",
  MEMBER_SOFT_DELETE = "member.soft_delete",
  MEMBER_HARD_DELETE = "member.hard_delete",
}

export enum ApplicationPermission {
  APPLICATION_VIEW = "application.view",
  APPLICATION_APPROVE = "application.approve",
  APPLICATION_REJECT = "application.reject",
}

export enum NameReservationPermission {
  NAME_RESERVATION_VIEW = "name_reservation.view",
  NAME_RESERVATION_CREATE = "name_reservation.create",
  NAME_RESERVATION_REVIEW = "name_reservation.review",
}

export enum ClosureRequestPermission {
  CLOSURE_REQUEST_VIEW = "closure_request.view",
  CLOSURE_REQUEST_SUBMIT = "closure_request.submit",
  CLOSURE_REQUEST_REVIEW = "closure_request.review",
}

export enum CouncilFellowship {
  COUNCIL_FELLOWSHIP_VIEW = "fellowship.view",
  COUNCIL_FELLOWSHIP_CREATE = "fellowship.create",
  COUNCIL_FELLOWSHIP_UPDATE = "fellowship.update",
  COUNCIL_FELLOWSHIP_ADVANCE_APPROVAL = "fellowship.advance_approval",
  COUNCIL_FELLOWSHIP_DEACTIVATE = "fellowship.deactivate",
}

export enum FilePermission {
  FILE_VIEW = "file.view",
  FILE_UPLOAD = "file.upload",
  FILE_BULK_UPLOAD = "file.bulk_upload",
  FILE_UPDATE = "file.update",
  FILE_DELETE = "file.delete",
}

export enum ReportPermission {
  REPORT_VIEW = "report.view",
  REPORT_CREATE = "report.create",
  REPORT_UPDATE = "report.update",
  REPORT_DELETE = "report.delete",
}

export enum ReportRequestPermission {
  REPORT_REQUEST_VIEW = "report_request.view",
  REPORT_REQUEST_CREATE = "report_request.create",
  REPORT_REQUEST_UPDATE = "report_request.update",
  REPORT_REQUEST_DELETE = "report_request.delete",
}

export enum FinancePermission {
  FINANCE_VIEW_SUMMARY = "finance.view_summary",
  FINANCE_EXPORT = "finance.export",
  FINANCE_VIEW_FEES = "finance.view_fees",
  FINANCE_GENERATE_FEES = "finance.generate_fees",
  FINANCE_SEND_INVOICE = "finance.send_invoice",
  FINANCE_RECORD_PAYMENT = "finance.record_payment",
  FINANCE_RECONCILE_PAYMENT = "finance.reconcile_payment",
  FINANCE_VERIFY_RECEIPT = "finance.verify_receipt",
  FINANCE_MANAGE_FEE_RULES = "finance.manage_fee_rules",
  FINANCE_MANAGE_PAYMENT_METHODS = "finance.manage_payment_methods",
}

export enum ChurchUserPermission {
  CHURCH_USER_VIEW = "church_user.view",
  CHURCH_USER_CREATE = "church_user.create",
  CHURCH_USER_UPDATE = "church_user.update",
  CHURCH_USER_TOGGLE_STATUS = "church_user.toggle_status",
  CHURCH_USER_RESET_PASSWORD = "church_user.reset_password",
  CHURCH_USER_DELETE = "church_user.delete",
}

export enum LookupPermission {
  LOOKUP_VIEW = "lookup.view",
  LOOKUP_CREATE = "lookup.create",
  LOOKUP_UPDATE = "lookup.update",
  LOOKUP_MANAGE_REQUIRED_DOCS = "lookup.manage_required_docs",
  LOOKUP_DELETE = "lookup.delete",
}

export enum StaffPermission {
  STAFF_VIEW = "staff.view",
  STAFF_VIEW_ACTIVITY = "staff.view_activity",
  STAFF_CREATE = "staff.create",
  STAFF_UPDATE = "staff.update",
  STAFF_ASSIGN_ROLE = "staff.assign_role",
  STAFF_ASSIGN_FELLOWSHIPS = "staff.assign_fellowships",
  STAFF_MANAGE_OVERRIDES = "staff.manage_overrides",
  STAFF_DELETE = "staff.delete",
}

export enum RolePermission {
  ROLE_VIEW = "role.view",
  ROLE_CREATE = "role.create",
  ROLE_UPDATE = "role.update",
  ROLE_DELETE = "role.delete",
}

export enum ApiKeyPermission {
  API_KEY_VIEW = "api_key.view",
  API_KEY_CREATE = "api_key.create",
  API_KEY_UPDATE = "api_key.update",
  API_KEY_REGENERATE = "api_key.regenerate",
  API_KEY_DELETE = "api_key.delete",
}

export enum LogPermission {
  LOG_VIEW = "audit_log.view",
}

export enum BackupPermission {
  BACKUP_VIEW = "backup.view",
  BACKUP_CREATE = "backup.create",
  BACKUP_DOWNLOAD = "backup.download",
  BACKUP_DELETE = "backup.delete",
  BACKUP_MANAGE = "backup.manage",
  SYNC_VIEW = "sync.view",
  SYNC_TRIGGER = "sync.trigger",
}
