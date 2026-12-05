import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { queryKeys } from "../constants/queryKeys";
import { currentUserQueryKey } from "../services/accountService";
import type { RealtimeEnvelope } from "./types";

const active = { refetchType: "active" as const };

/**
 * The shortest gap between two telemetry refetches of one query in a visible tab. Every open
 * place checks in about once a second, so with several places open the same queries would
 * otherwise refetch many times a second, each refetch cancelling the one before it.
 */
export const TELEMETRY_REFETCH_INTERVAL_MS = 2_000;

type ThrottledRefetch = { lastRunAt: number; timer: ReturnType<typeof setTimeout> | undefined };

const deferredRefetches = new WeakMap<QueryClient, Map<string, QueryKey>>();
const throttledRefetches = new WeakMap<QueryClient, Map<string, ThrottledRefetch>>();

function isDocumentHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/**
 * Refetch active queries now, then at most once per interval: the first update refetches at
 * once, and the updates that follow within the interval share one refetch at its end, so the
 * screen still shows the newest figures. Queries are marked stale meanwhile, so a screen that
 * opens in between fetches fresh data.
 */
function invalidateThrottled(queryClient: QueryClient, queryKey: QueryKey): Promise<void> {
  let refetches = throttledRefetches.get(queryClient);
  if (!refetches) {
    refetches = new Map();
    throttledRefetches.set(queryClient, refetches);
  }
  const id = JSON.stringify(queryKey);
  let refetch = refetches.get(id);
  if (!refetch) {
    refetch = { lastRunAt: Number.NEGATIVE_INFINITY, timer: undefined };
    refetches.set(id, refetch);
  }
  const wait = refetch.lastRunAt + TELEMETRY_REFETCH_INTERVAL_MS - Date.now();
  if (wait <= 0 && refetch.timer === undefined) {
    refetch.lastRunAt = Date.now();
    return queryClient.invalidateQueries({ queryKey, ...active });
  }
  if (refetch.timer === undefined) {
    const pending = refetch;
    pending.timer = setTimeout(() => {
      pending.timer = undefined;
      if (isDocumentHidden()) {
        void refetchWhenShown(queryClient, queryKey);
        return;
      }
      pending.lastRunAt = Date.now();
      void queryClient.invalidateQueries({ queryKey, ...active });
    }, wait);
  }
  return queryClient.invalidateQueries({ queryKey, refetchType: "none" });
}

/**
 * Refetch active queries (throttled), or, while the tab is hidden, mark them stale and
 * refetch each key once when the tab becomes visible. Desktop telemetry can
 * arrive every second, so this keeps background tabs from refetching on every
 * update while still showing current data as soon as the tab is opened.
 */
function invalidateWhenVisible(queryClient: QueryClient, queryKey: QueryKey) {
  return isDocumentHidden() ? refetchWhenShown(queryClient, queryKey) : invalidateThrottled(queryClient, queryKey);
}

function refetchWhenShown(queryClient: QueryClient, queryKey: QueryKey) {
  let deferred = deferredRefetches.get(queryClient);
  if (!deferred) {
    const pending = new Map<string, QueryKey>();
    deferred = pending;
    deferredRefetches.set(queryClient, pending);
    const flush = () => {
      if (isDocumentHidden()) return;
      document.removeEventListener("visibilitychange", flush);
      deferredRefetches.delete(queryClient);
      // cancelRefetch: false joins a refetch the focus handler already started.
      void Promise.all([...pending.values()].map((key) => queryClient.invalidateQueries({ queryKey: key, ...active }, { cancelRefetch: false })));
    };
    document.addEventListener("visibilitychange", flush);
  }
  deferred.set(JSON.stringify(queryKey), queryKey);
  return queryClient.invalidateQueries({ queryKey, refetchType: "none" });
}

export function routeRealtimeEvent(queryClient: QueryClient, event: RealtimeEnvelope) {
  const eventType = event.event_type;
  if (eventType.startsWith("request.")) {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["operational", "requests"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["activity-logs"], ...active }),
    ]);
  }
  if (eventType.startsWith("notification.")) {
    return queryClient.invalidateQueries({ queryKey: ["operational", "notifications"], ...active });
  }
  if (eventType.startsWith("alert.")) {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["operational-alerts"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["operational", "map-enterprises"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["operational", "summary"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["activity-logs"], ...active }),
    ]);
  }
  if (eventType.startsWith("account_request.") || eventType.startsWith("enterprise.")) {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.enterpriseAccounts, ...active }),
      queryClient.invalidateQueries({ queryKey: ["operational", "summary"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["enterprise-health"], ...active }),
      queryClient.invalidateQueries({ queryKey: currentUserQueryKey, ...active }),
    ]);
  }
  if (eventType.startsWith("user.")) {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.lguAccounts, ...active }),
      queryClient.invalidateQueries({ queryKey: queryKeys.enterpriseAccounts, ...active }),
      queryClient.invalidateQueries({ queryKey: currentUserQueryKey, ...active }),
    ]);
  }
  if (eventType === "activity.created") {
    return queryClient.invalidateQueries({ queryKey: ["activity-logs"], ...active });
  }
  if (eventType.startsWith("report.")) {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["operational", "reports"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["report-enterprises"], ...active }),
      queryClient.invalidateQueries({ queryKey: ["operational", "summary"], ...active }),
    ]);
  }
  if (eventType === "email_delivery.updated") {
    return queryClient.invalidateQueries({ queryKey: ["email-deliveries"], ...active });
  }
  if (eventType === "telemetry.updated") {
    return Promise.all([
      invalidateWhenVisible(queryClient, ["operational", "telemetry"]),
      invalidateWhenVisible(queryClient, ["operational", "summary"]),
      invalidateWhenVisible(queryClient, ["operational", "map-enterprises"]),
      invalidateWhenVisible(queryClient, ["operational", "visitor-insights"]),
      invalidateWhenVisible(queryClient, ["enterprise-health"]),
    ]);
  }
  if (eventType === "system_setting.updated") {
    return queryClient.invalidateQueries({ queryKey: queryKeys.systemSettings, ...active });
  }
  return Promise.resolve();
}

export function resynchronizeActiveRealtimeQueries(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["operational"], ...active }),
    queryClient.invalidateQueries({ queryKey: ["operational-alerts"], ...active }),
    queryClient.invalidateQueries({ queryKey: ["activity-logs"], ...active }),
    queryClient.invalidateQueries({ queryKey: queryKeys.enterpriseAccounts, ...active }),
    queryClient.invalidateQueries({ queryKey: queryKeys.lguAccounts, ...active }),
    queryClient.invalidateQueries({ queryKey: ["email-deliveries"], ...active }),
  ]);
}
