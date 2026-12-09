import { apiClient } from "../lib/apiClient";
import { apiPaths, type ApiIntakeReportMonth, type ApiNotification, type ApiReportVerification, type ApiSchemas, type ApiVisitorRanking } from "@/contracts/api";
import type { FinalReport, FinalReportStatus, IntakeReport, MapEnterprise, ReportStatus, VisitorInsightRange, VisitorInsights } from "../types";

export type BackendNotificationSeverity = ApiNotification["severity"];
export type BackendNotification = ApiNotification;

type MapEnterpriseResponse = Omit<MapEnterprise, "lat" | "lng" | "lastSync" | "gatewayStatus"> & {
  lat: number | null;
  lng: number | null;
  lastSync?: string | null;
  gatewayStatus?: MapEnterprise["gatewayStatus"] | null;
};

export type UpdateReportStatusPayload = Omit<ApiSchemas["ReportStatusUpdate"], "status"> & {
  status: Extract<ReportStatus, ApiSchemas["ReportStatusUpdate"]["status"]>;
  remarks?: string;
};

export type FinalReportCreatePayload = ApiSchemas["FinalReportCreate"];

export type FinalReportStatusPayload = Omit<ApiSchemas["FinalReportStatusUpdate"], "status"> & { status: FinalReportStatus };

export async function listIntakeReports() {
  const response = await apiClient.get<IntakeReport[]>(apiPaths.intakeReports);
  return response.data;
}

/** Every report sent for one reporting month, such as "October 2026", however many there are. */
export async function listIntakeReportsForPeriod(period: string) {
  const response = await apiClient.get<IntakeReport[]>(apiPaths.intakeReports, { params: { period } });
  return response.data;
}

/** The reporting months that have reports, newest first. */
export async function listIntakeReportMonths() {
  const response = await apiClient.get<ApiIntakeReportMonth[]>(apiPaths.intakeReportMonths);
  return response.data;
}

/**
 * What the establishment provided to vouch for one report: the declaration it acknowledged, the
 * signature, and TANAW's integrity check. LGU Staff and Admin only.
 */
export async function getIntakeReportVerification(reportId: string, { signal }: { signal?: AbortSignal } = {}) {
  const path = apiPaths.intakeReportVerification.replace("{report_id}", encodeURIComponent(reportId));
  const response = await apiClient.get<ApiReportVerification>(path, { signal });
  return response.data;
}

export async function updateIntakeReportStatus(reportId: string, payload: UpdateReportStatusPayload) {
  const response = await apiClient.patch<IntakeReport>(`/operational/reports/intake/${reportId}/status`, payload);
  return response.data;
}

export async function listFinalReports({ signal }: { signal?: AbortSignal } = {}) {
  const pageSize = 500;
  const reports = new Map<string, FinalReport>();
  let offset = 0;

  while (true) {
    const { data } = await apiClient.get<FinalReport[]>(apiPaths.finalReports, { signal, params: offset > 0 ? { offset } : undefined });
    for (const report of data) reports.set(report.id, report);
    if (data.length < pageSize) return [...reports.values()];
    offset += data.length;
  }
}

export async function createFinalReport(payload: FinalReportCreatePayload) {
  const response = await apiClient.post<FinalReport>(apiPaths.finalReports, payload);
  return response.data;
}

export async function updateFinalReportStatus(reportId: string, payload: FinalReportStatusPayload) {
  const response = await apiClient.patch<FinalReport>(`/operational/reports/final/${reportId}/status`, payload);
  return response.data;
}

export async function listOperationalMapEnterprises() {
  const response = await apiClient.get<MapEnterpriseResponse[]>("/operational/map-enterprises");
  return response.data.filter(hasCoordinates).map((enterprise) => ({
    ...enterprise,
    lat: enterprise.lat,
    lng: enterprise.lng,
    lastSync: enterprise.lastSync ?? undefined,
    gatewayStatus: enterprise.gatewayStatus ?? "Not Linked",
  }));
}

/**
 * A preset `range`, or `start` and `end` (ISO days, Philippine time) for chosen days: one day gives a
 * point per hour, more days a point per day, within the server's 30 days of camera history.
 */
export type VisitorInsightParams = ({ range: VisitorInsightRange; start?: never; end?: never } | { range?: never; start: string; end: string }) & {
  enterpriseId?: string;
  barangay?: string;
};

export async function getVisitorInsights(params: VisitorInsightParams) {
  const response = await apiClient.get<VisitorInsights>("/operational/visitor-insights", { params });
  return response.data;
}

/** Visitors per enterprise for a date range (ISO days, Philippine time), from monthly reports and camera counts. */
export async function getVisitorRanking(params: { start: string; end: string }) {
  const response = await apiClient.get<ApiVisitorRanking>(apiPaths.visitorRanking, { params });
  return response.data;
}

export async function listUserNotifications() {
  const response = await apiClient.get<BackendNotification[]>(apiPaths.notifications);
  return response.data;
}

export async function updateUserNotificationRead(notificationId: string, read: boolean) {
  const response = await apiClient.patch<BackendNotification>(`/operational/notifications/${notificationId}`, { read });
  return response.data;
}

function hasCoordinates(enterprise: MapEnterpriseResponse): enterprise is MapEnterpriseResponse & { lat: number; lng: number } {
  return typeof enterprise.lat === "number" && Number.isFinite(enterprise.lat) && typeof enterprise.lng === "number" && Number.isFinite(enterprise.lng);
}
