import type { AxiosRequestConfig } from "axios";
import type { ApiSchemas } from "../../../contracts/api";
import { staffApi } from "../../../lib/axios";

export type EnterpriseIntakeReport = {
  id: string;
  enterpriseId: string;
  enterprise: string;
  category: string;
  attraction?: ApiSchemas["AttractionClassification"];
  attractionDescription?: string | null;
  barangay: string;
  month: string;
  period: string;
  submitted: string;
  submittedAt: string;
  status: "Pending Review" | "Ready to Consolidate" | "Returned" | "Consolidated";
  code: string;
  remarks: string | null;
  notes: string | null;
  metrics: {
    entry: number | null;
    exit: number | null;
    unique: number;
    peak: string | number | null;
  };
  payload?: Record<string, unknown> | null;
};

export type EnterpriseFinalReport = {
  id: string;
  period: string;
  status: "Draft" | "Finalized" | "Archived" | "Returned for Revision";
  archivedFromStatus?: "Draft" | "Finalized" | "Returned for Revision" | null;
  sources: {
    id: string;
    code: string;
    enterprise: string;
  }[];
};

export async function listEnterpriseReportHistory() {
  const response = await staffApi.get<EnterpriseIntakeReport[]>("/operational/reports/intake");
  return response.data;
}

export async function listEnterpriseFinalReports(config?: AxiosRequestConfig) {
  const response = await staffApi.get<EnterpriseFinalReport[]>("/operational/reports/final", config);
  return response.data;
}
