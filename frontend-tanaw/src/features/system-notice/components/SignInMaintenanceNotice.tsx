import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { apiClient } from "@/shared/lib/apiClient";
import { noticeFromPublicPayload } from "@/shared/utils/systemSettings";
import { MaintenanceBanner } from "./MaintenanceBanner";

type PublicNotice = { message?: string | null; startsAt?: string | null; endsAt?: string | null };

async function getSystemNotice() {
  const response = await apiClient.get<PublicNotice>("/auth/system-notice");
  return response.data;
}

/**
 * The maintenance notice on the sign-in page, read before anyone signs in. It shows the system's
 * default date and time formats, since the saved ones are only readable after sign-in.
 */
export function SignInMaintenanceNotice() {
  const [now] = useState(() => new Date());
  const query = useQuery({ queryKey: ["system-notice", "public"], queryFn: getSystemNotice, staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false });
  const notice = noticeFromPublicPayload(query.data, now);
  if (!notice) return null;
  return <MaintenanceBanner notice={notice} now={now} dateFormat="MMM d, yyyy" timeFormat="12-hour" variant="inline" className="mb-5" />;
}
