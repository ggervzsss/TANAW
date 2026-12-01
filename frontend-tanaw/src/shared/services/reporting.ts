import { apiClient } from "../lib/apiClient";
import type { ReportEnterprise } from "../types";
import {
  createFinalReport,
  listFinalReports,
  updateFinalReportStatus,
  updateIntakeReportStatus,
  type FinalReportCreatePayload,
  type FinalReportStatusPayload,
  type UpdateReportStatusPayload,
} from "./operationalSync";

export async function listReportEnterprises() {
  const response = await apiClient.get<ReportEnterprise[]>("/operational/reports/enterprises");
  return response.data;
}

export type EnterpriseNotificationPayload = {
  enterpriseId: string;
  title: string;
  message: string;
  type?: string;
  severity?: "Info" | "Warning" | "Critical" | "Success";
  sourceType?: string;
  sourceId?: string;
  /** The item the notification opens, such as a report ID. */
  targetId?: string;
  /** The reporting month it is about, such as "October 2026". */
  targetPeriod?: string;
};

export async function notifyEnterprise(payload: EnterpriseNotificationPayload) {
  const response = await apiClient.post("/operational/notifications/enterprise", payload);
  return response.data;
}

export {
  createFinalReport,
  listFinalReports,
  updateFinalReportStatus,
  updateIntakeReportStatus,
  type FinalReportCreatePayload,
  type FinalReportStatusPayload,
  type UpdateReportStatusPayload,
};
