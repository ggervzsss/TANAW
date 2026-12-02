import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  operationalFinalReportsQueryKey,
  operationalMapEnterprisesQueryOptions,
  operationalPeriodReportsQueryKey,
  operationalReportMonthsQueryKey,
  operationalReportsQueryKey,
} from "@/app/hooks/useOperationalSync";
import { useAuthStore } from "@/app/store/authStore";
import { enterpriseAccountsQueryKey, listEnterpriseAccounts } from "@/features/enterprise-accounts/services/enterpriseAccountService";
import { useActivityLogs } from "@/features/system-logs/hooks/useActivityLogs";
import { listFinalReports, listIntakeReportMonths, listIntakeReports, listIntakeReportsForPeriod } from "@/shared/services/operationalSync";
import { listReportEnterprises } from "@/shared/services/reporting";
import { buildEnterpriseProfiles, earliestReportMonth, indexReports, mergeMonthReports, reviewersByReport } from "../model/enterpriseReports";
import { minMonth, periodLabel, type MonthKey } from "../model/reportMonths";

/** The shared key for the enterprises that send monthly reports (also used by the route prefetch). */
export const reportEnterprisesQueryKey = ["report-enterprises"];

/**
 * Everything the Enterprise Reports page reads, in two steps. First what the month's table needs:
 * the enterprises, their accounts (registration dates decide which enterprises a month lists) and
 * every report of the viewed month. Once those are in, the supporting lists load: every report (for
 * other months' history and first months), city summaries and the activity log (who reviewed each
 * report, and its report log), and the map (cameras). Each has its own loading flag, so the page
 * shows the table first and a small placeholder where supporting details are still on the way.
 */
export function useEnterpriseReportsData(month: MonthKey) {
  const token = useAuthStore((state) => state.token);
  const period = periodLabel(month);
  const enterprisesQuery = useQuery({ queryKey: reportEnterprisesQueryKey, queryFn: listReportEnterprises, enabled: Boolean(token) });
  const accountsQuery = useQuery({ queryKey: enterpriseAccountsQueryKey, queryFn: listEnterpriseAccounts, enabled: Boolean(token) });
  const monthReportsQuery = useQuery({ queryKey: operationalPeriodReportsQueryKey(period), queryFn: () => listIntakeReportsForPeriod(period), enabled: Boolean(token) });
  // The months that have reports set how far back the month picker goes.
  const reportMonthsQuery = useQuery({ queryKey: operationalReportMonthsQueryKey, queryFn: listIntakeReportMonths, enabled: Boolean(token) });

  const isLoading = enterprisesQuery.isPending || monthReportsQuery.isPending || accountsQuery.isPending;
  // Supporting lists wait for the first table, so they do not hold it up; once started they stay
  // on while another month loads.
  const [supportStarted, setSupportStarted] = useState(false);
  if (!supportStarted && Boolean(token) && !isLoading) setSupportStarted(true);
  const supporting = Boolean(token) && supportStarted;
  const allReportsQuery = useQuery({ queryKey: operationalReportsQueryKey, queryFn: listIntakeReports, enabled: supporting });
  const finalReportsQuery = useQuery({ queryKey: operationalFinalReportsQueryKey, queryFn: listFinalReports, enabled: supporting });
  const mapQuery = useQuery({ ...operationalMapEnterprisesQueryOptions, enabled: supporting });
  const logsQuery = useActivityLogs(supporting);
  const { logs } = logsQuery;

  const monthReports = monthReportsQuery.data;
  const allReports = allReportsQuery.data;
  const finalReports = finalReportsQuery.data;
  const reports = useMemo(() => mergeMonthReports(allReports, monthReports ?? [], month), [allReports, month, monthReports]);
  const profiles = useMemo(
    () => buildEnterpriseProfiles(enterprisesQuery.data ?? [], accountsQuery.data ?? [], mapQuery.data ?? [], reports),
    [accountsQuery.data, enterprisesQuery.data, mapQuery.data, reports],
  );
  const reportIndex = useMemo(() => indexReports(reports), [reports]);
  const reviewers = useMemo(() => reviewersByReport(logs, finalReports ?? []), [finalReports, logs]);
  // Months can be chosen from the first month any enterprise reports for or registered in.
  const firstMonth = useMemo(
    () => profiles.reduce<MonthKey | null>((first, profile) => minMonth(first, profile.firstMonth), earliestReportMonth(reportMonthsQuery.data ?? [])),
    [profiles, reportMonthsQuery.data],
  );

  return {
    profiles,
    reportIndex,
    reviewers,
    logs,
    finalReports: finalReports ?? [],
    firstMonth,
    isLoading,
    isError: enterprisesQuery.isError || monthReportsQuery.isError,
    retry: () => Promise.all([enterprisesQuery.refetch(), monthReportsQuery.refetch()]),
    // Each supporting list is loading until the table is in and then while it is fetched.
    historyLoading: !supporting || allReportsQuery.isLoading,
    reviewersLoading: !supporting || finalReportsQuery.isLoading || logsQuery.isLoading,
    camerasLoading: !supporting || mapQuery.isLoading,
  };
}
