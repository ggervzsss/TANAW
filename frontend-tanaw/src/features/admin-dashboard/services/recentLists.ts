import { activityLogsQueryKey } from "@/features/system-logs/hooks/useActivityLogs";
import { listLatestActivityLogs } from "@/features/system-logs/services/activityLogService";
import { listLatestRequests, requestsQueryKey } from "@/shared/services/requests";

/** Rows in each list at the bottom of the dashboard. */
export const RECENT_ROWS = 3;

/**
 * The API lists requests newest-sent first, but the dashboard ranks them by their last change, so it
 * reads a margin of recent requests to catch an older one that changed lately.
 */
export const RECENT_REQUESTS_READ = 20;

/*
 * The keys start with the full lists' keys, so every refresh of Activity or Requests (realtime events,
 * actions that invalidate by prefix) refreshes the dashboard lists too.
 */
export const recentActivityQueryKey = [...activityLogsQueryKey, "recent", RECENT_ROWS];
export const recentRequestsQueryKey = [...requestsQueryKey, "recent", RECENT_REQUESTS_READ];

export const recentActivityQuery = { queryKey: recentActivityQueryKey, queryFn: () => listLatestActivityLogs(RECENT_ROWS) };
export const recentRequestsQuery = { queryKey: recentRequestsQueryKey, queryFn: () => listLatestRequests(RECENT_REQUESTS_READ) };
