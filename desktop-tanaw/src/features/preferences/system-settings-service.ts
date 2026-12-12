import { staffApi } from "../../lib/axios";

export type SystemSettingsResponse = {
  values: Record<string, string | boolean | number>;
};

/** The City's system settings (System > Settings in the LGU portal), as one cached query. */
export const systemSettingsQueryKey = ["system-settings"] as const;

export async function getSystemSettings() {
  const response = await staffApi.get<SystemSettingsResponse>("/auth/system-settings");
  return response.data;
}
