export const STAFF = {
  ADDRESS: (staffId: string, recordId: string) => `/staff/${staffId}/addresses/${recordId}`,
  ADDRESSES: (staffId: string) => `/staff/${staffId}/addresses`,
  ACTIVATE: (staffId: string) => `/staff/${staffId}/activate`,
  BY_ID: (staffId: string) => `/staff/${staffId}`,
  CREATE: "/staff",
  DEACTIVATE: (staffId: string) => `/staff/${staffId}/deactivate`,
  UPLOAD_AVATAR: "/staff/upload-avatar",
  EMERGENCY_CONTACT: (staffId: string, recordId: string) =>
    `/staff/${staffId}/emergency-contacts/${recordId}`,
  EMERGENCY_CONTACTS: (staffId: string) => `/staff/${staffId}/emergency-contacts`,
  LIST: "/staff",
  WAGES: (staffId: string) => `/staff/${staffId}/wages`,

  PAY_RUNS: (staffId: string) => `/staff/${staffId}/pay-runs`,

  SCHEDULED: (staffId: string) => `/staff/${staffId}/scheduled`,

  LEAVE: (staffId: string, recordId: string) => `/staff/${staffId}/leaves/${recordId}`,
  LEAVES: (staffId: string) => `/staff/${staffId}/leaves`,
  // Every leave of the salon's staff, read by Leave Management and the Staff
  // Leave Report. A literal segment, so the backend matches it ahead of the
  // /:staffId routes.
  LEAVES_REPORT: "/staff/leaves/report",

  BLOCKED_TIME: (staffId: string, recordId: string) =>
    `/staff/${staffId}/blocked-times/${recordId}`,
  BLOCKED_TIMES: (staffId: string) => `/staff/${staffId}/blocked-times`,

  COMMISSIONS_HISTORY: (staffId: string) => `/staff/${staffId}/commissions/history`,

  COMMISSIONS_EARNED: "/staff/commissions/earned",
  COMMISSIONS_EXPORT: "/staff/commissions/export",
  COMMISSIONS_MARK_PAID: (staffId: string) => `/staff/commissions/${staffId}/mark-paid`,
  COMMISSIONS_SUMMARY: "/staff/commissions/summary",

  TIPS_EARNED: "/staff/tips/earned",
  TIPS_SETTLE: (staffId: string) => `/staff/tips/${staffId}/settle`,
  TIPS_SETTLEMENTS: (staffId: string) => `/staff/tips/${staffId}/settlements`,
  TIPS_SUMMARY: "/staff/tips/summary",

  CANCEL_INVITE: (staffId: string) => `/staff/${staffId}/cancel-invite`,
  INVITATION_STATUS: (staffId: string) => `/staff/${staffId}/invitation-status`,
  INVITE_ACCEPT: "/staff/invite/accept",
  INVITE_VERIFY: (token: string) => `/staff/invite/${token}/verify`,
  RESEND_INVITE: (staffId: string) => `/staff/${staffId}/resend-invite`,
} as const;
