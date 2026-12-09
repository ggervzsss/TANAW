import type { components, paths } from "./generated/api";

export type ApiSchemas = components["schemas"];
export type ApiOperations = paths;

export const apiPaths = {
  authLogin: "/auth/login",
  authLogout: "/auth/logout",
  authSession: "/auth/session",
  finalReports: "/operational/reports/final",
  intakeReports: "/operational/reports/intake",
  intakeReportMonths: "/operational/reports/intake/months",
  intakeReportVerification: "/operational/reports/intake/{report_id}/verification",
  notifications: "/operational/notifications",
  requests: "/operational/requests",
  alerts: "/operational/alerts",
  assistantQuestions: "/operational/assistant/questions",
  assistantSuggestions: "/operational/assistant/suggestions",
  telemetrySummary: "/operational/telemetry/summary",
  visitorRanking: "/operational/visitor-insights/ranking",
} as const satisfies Record<string, keyof ApiOperations>;

export type ApiAssistantAction = ApiSchemas["AssistantAction"];
export type ApiAssistantContext = ApiSchemas["AssistantContext"];
export type ApiAssistantQuestion = ApiSchemas["AssistantQuestion"];
export type ApiAssistantReply = ApiSchemas["AssistantReply"];
export type ApiAssistantSuggestions = ApiSchemas["AssistantSuggestions"];
export type ApiAuthUser = ApiSchemas["AuthUser"];
export type ApiLoginResponse = ApiSchemas["LoginResponse"];
export type ApiFinalReport = ApiSchemas["FinalReportSummary"];
export type ApiIntakeReport = ApiSchemas["IntakeReportSummary"];
export type ApiIntakeReportMonth = ApiSchemas["IntakeReportMonth"];
export type ApiReportVerification = ApiSchemas["ReportSubmissionVerification"];
export type ApiReportSignature = ApiSchemas["ReportDrawnSignatureRecord"] | ApiSchemas["ReportImageSignatureRecord"];
export type ApiReportStaffAction = ApiSchemas["ReportStaffAction"];
export type ApiNotification = ApiSchemas["UserNotificationSummary"];
export type ApiRequest = ApiSchemas["RequestSummary"];
export type ApiRequestDetail = ApiSchemas["RequestDetail"];
export type ApiTelemetrySnapshot = ApiSchemas["TelemetrySnapshotSummary"];
export type ApiVisitorRanking = ApiSchemas["VisitorRankingSummary"];
