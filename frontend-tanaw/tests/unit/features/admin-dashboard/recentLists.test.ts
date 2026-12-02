import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prefetchPortalRouteData } from "../../../../src/app/routers/portalDataPrefetch";
import { routes } from "../../../../src/app/routers/routes";
import { RECENT_REQUESTS_READ, RECENT_ROWS, recentActivityQuery, recentActivityQueryKey, recentRequestsQuery, recentRequestsQueryKey } from "../../../../src/features/admin-dashboard/services/recentLists";
import { activityLogsQueryKey } from "../../../../src/features/system-logs/hooks/useActivityLogs";
import { apiClient } from "../../../../src/shared/lib/apiClient";
import { routeRealtimeEvent } from "../../../../src/shared/realtime/eventRouter";
import type { RealtimeEnvelope } from "../../../../src/shared/realtime/types";
import { requestsQueryKey } from "../../../../src/shared/services/requests";

vi.mock("../../../../src/shared/lib/apiClient", () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

function event(eventType: RealtimeEnvelope["event_type"]): RealtimeEnvelope {
  return { schema_version: 1, event_id: `evt-${eventType}`, event_type: eventType, occurred_at: "2026-12-02T08:00:00Z", sequence: 1, scope: {}, payload: {} };
}

function limitsAskedFor(path: string) {
  return vi
    .mocked(apiClient.get)
    .mock.calls.filter(([url]) => url === path)
    .map(([, config]) => (config as { params?: { limit?: number } } | undefined)?.params?.limit);
}

describe("Dashboard recent lists", () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset();
    vi.mocked(apiClient.get).mockResolvedValue({ data: [] });
  });

  it("reads only the newest activity and a small margin of requests", async () => {
    await recentActivityQuery.queryFn();
    await recentRequestsQuery.queryFn();

    expect(limitsAskedFor("/activity-logs")).toEqual([RECENT_ROWS]);
    expect(limitsAskedFor("/operational/requests")).toEqual([RECENT_REQUESTS_READ]);
    expect(RECENT_ROWS).toBe(3);
    expect(RECENT_REQUESTS_READ).toBeGreaterThan(RECENT_ROWS);
    expect(RECENT_REQUESTS_READ).toBeLessThanOrEqual(200);
  });

  it("keeps its own cache entries under the full lists' keys", () => {
    expect(recentActivityQueryKey.slice(0, activityLogsQueryKey.length)).toEqual(activityLogsQueryKey);
    expect(recentRequestsQueryKey.slice(0, requestsQueryKey.length)).toEqual(requestsQueryKey);
    expect(recentActivityQueryKey).not.toEqual(activityLogsQueryKey);
    expect(recentRequestsQueryKey).not.toEqual(requestsQueryKey);
  });

  it("refreshes with the full lists when a request or activity event arrives", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(recentActivityQueryKey, []);
    queryClient.setQueryData(recentRequestsQueryKey, []);

    await routeRealtimeEvent(queryClient, event("request.message.created"));

    expect(queryClient.getQueryState(recentActivityQueryKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(recentRequestsQueryKey)?.isInvalidated).toBe(true);
  });

  it("warms the same bounded lists when the dashboard link is pointed at", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await prefetchPortalRouteData(queryClient, routes.admin.dashboard);

    expect(queryClient.getQueryData(recentActivityQueryKey)).toEqual([]);
    expect(queryClient.getQueryData(recentRequestsQueryKey)).toEqual([]);
    expect(queryClient.getQueryData(activityLogsQueryKey)).toBeUndefined();
    expect(queryClient.getQueryData(requestsQueryKey)).toBeUndefined();
    expect(limitsAskedFor("/activity-logs")).toEqual([RECENT_ROWS]);
    expect(limitsAskedFor("/operational/requests")).toEqual([RECENT_REQUESTS_READ]);
  });
});
