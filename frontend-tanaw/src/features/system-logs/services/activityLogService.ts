import { apiClient } from "@/shared/lib/apiClient";
import type { SystemLog } from "@/shared/types";

export async function listActivityLogs() {
  const response = await apiClient.get<SystemLog[]>("/activity-logs");
  return response.data;
}

/** The newest `limit` activity records, for short lists such as the Admin Dashboard's. */
export async function listLatestActivityLogs(limit: number) {
  const response = await apiClient.get<SystemLog[]>("/activity-logs", { params: { limit } });
  return response.data;
}
