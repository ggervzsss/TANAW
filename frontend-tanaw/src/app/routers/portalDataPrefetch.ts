import type { QueryClient } from "@tanstack/react-query";
import { recentActivityQuery, recentRequestsQuery } from "@/features/admin-dashboard/services/recentLists";
import { listRecentEmailDeliveries } from "@/features/email-deliveries/services/emailDeliveryService";
import { enterpriseAccountsQueryKey, listEnterpriseAccounts } from "@/features/enterprise-accounts/services/enterpriseAccountService";
import { lguAccountsQueryKey, listLguAccounts } from "@/features/lgu-accounts/services/lguAccountService";
import { activityLogsQueryKey } from "@/features/system-logs/hooks/useActivityLogs";
import { listActivityLogs } from "@/features/system-logs/services/activityLogService";
import { alertsQueryKey } from "@/shared/hooks/useAlerts";
import {
  operationalFinalReportsQueryKey,
  operationalMapEnterprisesQueryKey,
  operationalNotificationsQueryKey,
  operationalPeriodReportsQueryKey,
  operationalReportMonthsQueryKey,
} from "@/app/hooks/useOperationalSync";
import { currentReportingMonth } from "@/features/reports/model/reportStatuses";
import { formatReportingMonth } from "@/features/reports/model/reportingMonth";
import { listLiveAlerts } from "@/shared/services/alerts";
import {
  listFinalReports,
  listIntakeReportMonths,
  listIntakeReportsForPeriod,
  listOperationalMapEnterprises,
  listUserNotifications,
} from "@/shared/services/operationalSync";
import { enterpriseHealthQueryKey, listEnterpriseHealth } from "@/shared/services/enterpriseHealth";
import { listReportEnterprises } from "@/shared/services/reporting";
import { listRequests, requestsQueryKey } from "@/shared/services/requests";
import { getSystemSettings, systemSettingsQueryKey } from "@/shared/services/systemSettingsService";
import { routes } from "./routes";

type Prefetch = { queryKey: readonly unknown[]; queryFn: () => Promise<unknown> };
/** A prefetch worked out when it runs, for keys that depend on today's date. */
type PrefetchEntry = Prefetch | (() => Prefetch);

/** Staff Reports and Enterprise Reports open on the current reporting month: warm that month's reports. */
const currentMonthReports = (): Prefetch => {
  const period = formatReportingMonth(currentReportingMonth(new Date()));
  return { queryKey: operationalPeriodReportsQueryKey(period), queryFn: () => listIntakeReportsForPeriod(period) };
};
const reportMonths: Prefetch = { queryKey: operationalReportMonthsQueryKey, queryFn: listIntakeReportMonths };

const alerts: Prefetch = { queryKey: alertsQueryKey, queryFn: listLiveAlerts };
const activityLogs: Prefetch = { queryKey: activityLogsQueryKey, queryFn: listActivityLogs };
const enterpriseAccounts: Prefetch = { queryKey: enterpriseAccountsQueryKey, queryFn: listEnterpriseAccounts };
const lguAccounts: Prefetch = { queryKey: lguAccountsQueryKey, queryFn: listLguAccounts };
const requests: Prefetch = { queryKey: requestsQueryKey, queryFn: listRequests };
const recentEmails: Prefetch = { queryKey: ["email-deliveries", "recent", 7], queryFn: () => listRecentEmailDeliveries(7) };
const enterpriseHealth: Prefetch = { queryKey: enterpriseHealthQueryKey, queryFn: listEnterpriseHealth };
const operationalFinalReports: Prefetch = { queryKey: operationalFinalReportsQueryKey, queryFn: listFinalReports };
const operationalMap: Prefetch = { queryKey: operationalMapEnterprisesQueryKey, queryFn: listOperationalMapEnterprises };
const operationalNotifications: Prefetch = { queryKey: operationalNotificationsQueryKey, queryFn: listUserNotifications };
const reportEnterprises: Prefetch = { queryKey: ["report-enterprises"], queryFn: listReportEnterprises };
const systemSettings: Prefetch = { queryKey: systemSettingsQueryKey, queryFn: getSystemSettings };

const prefetchesByPath: Partial<Record<string, PrefetchEntry[]>> = {
  // The dashboard's short lists read only their newest rows, under their own keys.
  [routes.admin.dashboard]: [operationalMap, recentActivityQuery, alerts, recentRequestsQuery],
  [routes.admin.enterprises]: [operationalMap, enterpriseAccounts],
  // Only what the month's table needs; the page loads history, reviewers and cameras after it.
  [routes.admin.reports]: [currentMonthReports, reportMonths, reportEnterprises, enterpriseAccounts],
  [routes.admin.activity]: [activityLogs],
  [routes.admin.requests]: [requests],
  [routes.it.requests]: [requests],
  [routes.it.enterprises]: [enterpriseAccounts, enterpriseHealth],
  [routes.it.personnel]: [lguAccounts],
  [routes.it.notifications]: [operationalNotifications],
  [routes.it.system]: [activityLogs, recentEmails, systemSettings],
  [routes.staff.reports]: [currentMonthReports, reportMonths, reportEnterprises],
  [routes.staff.consolidatedReports]: [operationalFinalReports],
  [routes.staff.notifications]: [operationalNotifications],
};

export function prefetchPortalRouteData(queryClient: QueryClient, path: string) {
  const prefetches = prefetchesByPath[path] ?? [];
  return Promise.allSettled(prefetches.map((entry) => queryClient.prefetchQuery(typeof entry === "function" ? entry() : entry)));
}
