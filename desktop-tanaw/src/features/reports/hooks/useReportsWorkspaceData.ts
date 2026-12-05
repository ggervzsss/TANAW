import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { Metrics, ReportRecord, SystemLogPeriod } from "../../../types/enterprise";
import type { SystemTimeFormat } from "../../../utils/date-time";
import {
  DEFAULT_ML_SERVICE_BASE_URL,
  getEstablishmentReportPeriods,
  getEstablishmentSummary,
  getLocalReportDraft,
  getMlServiceStatus,
  listLocalReportSubmissions,
  type EstablishmentSummary,
} from "../../camera/services/ml-service";
import { useAppWindowShown } from "../../../hooks/useAppWindowShown";
import { useAuthStore } from "../../login/stores/auth-store";
import { usePersistentIssue } from "../../toasts/services/persistent-issue";
import { originsFromPayload } from "../model/daily-origins";
import { useRealtimeEvent } from "../../realtime/realtime-context";
import {
  applyCloudReview,
  countingFromPayload,
  getDemographicDraftKey,
  mergeReportHistory,
  reportFromCloudSubmission,
  reportFromLocalSubmission,
  type PreparedReportCounts,
} from "../model/report-workspace";
import { listEnterpriseReportSubmissions } from "../services/report-history";
import { isSameReportingMonth, reportingMonthKey } from "../utils/reporting-period";

function metricsFromEstablishment(summary: EstablishmentSummary): Metrics {
  return {
    entries: summary.movement_state === "unavailable" ? null : summary.entries,
    exits: summary.movement_state === "unavailable" ? null : summary.exits,
    peak: summary.peak_occupancy,
    unique: summary.unique_count,
    counting: summary,
  };
}

function reportBaselineError(summary: EstablishmentSummary | null): string | null {
  if (!summary || summary.reconciliation_state === "not_collected") return "No observations have been collected for this reporting period.";
  if (summary.identification_state === "unavailable") return "The visitor estimate is unavailable for this reporting period.";
  return null;
}

type Options = {
  currentReportingPeriod: SystemLogPeriod;
  period: SystemLogPeriod;
  setReportsHistory: Dispatch<SetStateAction<ReportRecord[]>>;
  timeFormat: SystemTimeFormat;
};
type Packet = { enterpriseId: string | null | undefined; period: string; selected: EstablishmentSummary; current: EstablishmentSummary; periods: PreparedReportCounts[] };
const EMPTY: Metrics = { entries: null, exits: null, peak: null, unique: 0 };

export function useReportsWorkspaceData({ currentReportingPeriod, period, setReportsHistory, timeFormat }: Options) {
  const enterpriseId = useAuthStore((state) => state.user?.enterpriseId);
  const [packet, setPacket] = useState<Packet | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const metricsSequence = useRef(0);
  const ledgerSequence = useRef(0);
  // The regular refreshes only feed the screen: they pause while the window is away and catch up
  // on return. Report events still refresh the ledger while it is away.
  const windowShown = useAppWindowShown();
  const current = packet && packet.enterpriseId === enterpriseId && isSameReportingMonth(packet.period, period) ? packet : null;

  usePersistentIssue({ id: "reports-local-metrics", message: requestError, title: "Establishment report metrics unavailable", tone: "error" });
  usePersistentIssue({ id: "reports-submissions", message: ledgerError, title: "Report submissions unavailable", tone: "warning" });

  const refreshLocalMetrics = useCallback(async () => {
    const sequence = ++metricsSequence.current;
    try {
      const status = await getMlServiceStatus();
      const base = status.baseUrl || DEFAULT_ML_SERVICE_BASE_URL;
      const [selected, periods, currentSummary] = await Promise.all([
        getEstablishmentSummary(base, { period }),
        getEstablishmentReportPeriods(base),
        isSameReportingMonth(period, currentReportingPeriod) ? Promise.resolve(null) : getEstablishmentSummary(base, { period: currentReportingPeriod }),
      ]);
      if (enterpriseId && [selected, currentSummary, ...periods.map((item) => item.counting)].some((item) => item && item.enterprise_id !== enterpriseId))
        throw new Error("The report data belongs to another establishment. Reconnect the local service.");
      // Pending months show the origins already confirmed in their drafts.
      const drafts = await Promise.all(
        periods.map((item) => (isSameReportingMonth(item.period, currentReportingPeriod) ? null : getLocalReportDraft(base, getDemographicDraftKey(null, item.period)).catch(() => null))),
      );
      if (sequence !== metricsSequence.current || useAuthStore.getState().user?.enterpriseId !== enterpriseId) return;
      setPacket({
        enterpriseId,
        period,
        selected,
        current: currentSummary ?? selected,
        periods: periods.map((item, index) => ({
          period: item.period,
          reportId: `PENDING-${reportingMonthKey(item.period)}`,
          entries: item.metrics.entries,
          exits: item.metrics.exits,
          peakOccupancy: item.metrics.peak_occupancy,
          uniqueCount: item.metrics.unique_count,
          counting: item.counting,
          origins: originsFromPayload(drafts[index]?.payload.origins),
        })),
      });
      setRequestError(null);
    } catch (error) {
      if (sequence === metricsSequence.current && useAuthStore.getState().user?.enterpriseId === enterpriseId) {
        setRequestError(error instanceof Error ? error.message : "Unable to load establishment summaries.");
        setPacket(null);
      }
    }
  }, [enterpriseId, period, currentReportingPeriod]);

  const refreshLocalReports = useCallback(async () => {
    const sequence = ++ledgerSequence.current;
    try {
      const status = await getMlServiceStatus();
      const submissions = await listLocalReportSubmissions(status.baseUrl || DEFAULT_ML_SERVICE_BASE_URL);
      if (
        enterpriseId &&
        submissions.some((item) => {
          const snapshot = countingFromPayload(item.payload.counting);
          return snapshot && snapshot.enterprise_id !== enterpriseId;
        })
      )
        throw new Error("Saved report data belongs to another establishment.");
      let cloud: Awaited<ReturnType<typeof listEnterpriseReportSubmissions>> = [];
      try {
        cloud = await listEnterpriseReportSubmissions();
      } catch {
        /* Local snapshots remain available offline. */
      }
      if (sequence !== ledgerSequence.current || useAuthStore.getState().user?.enterpriseId !== enterpriseId) return;
      setReportsHistory(
        mergeReportHistory(
          submissions.map((item) => reportFromLocalSubmission(item, timeFormat)),
          cloud.filter((item) => !enterpriseId || item.enterpriseId === enterpriseId).map((item) => reportFromCloudSubmission(item, timeFormat)),
        ),
      );
      setLedgerError(null);
    } catch (error) {
      if (sequence === ledgerSequence.current && useAuthStore.getState().user?.enterpriseId === enterpriseId) setLedgerError(error instanceof Error ? error.message : "Unable to load saved reports.");
    }
  }, [enterpriseId, setReportsHistory, timeFormat]);

  /** Reads one month's report and review state from TANAW, for example right after a send. */
  const refreshMonthReview = useCallback(
    async (reportPeriod: string) => {
      try {
        const cloud = await listEnterpriseReportSubmissions(reportPeriod);
        if (useAuthStore.getState().user?.enterpriseId !== enterpriseId) return;
        const reports = cloud.filter((item) => !enterpriseId || item.enterpriseId === enterpriseId).map((item) => reportFromCloudSubmission(item, timeFormat));
        setReportsHistory((current) => applyCloudReview(current, reports));
      } catch {
        /* The regular refresh tries again. */
      }
    },
    [enterpriseId, setReportsHistory, timeFormat],
  );

  // Staff accepting or consolidating a report reaches this computer as a notification
  // or a report event; the review state shown here follows it without waiting for the next poll.
  useRealtimeEvent((event) => {
    if (event.event_type.startsWith("report.") || event.event_type === "notification.created") void refreshLocalReports();
  });

  useEffect(() => {
    if (!windowShown) return;
    void refreshLocalMetrics();
    const timer = window.setInterval(() => void refreshLocalMetrics(), 5000);
    return () => {
      window.clearInterval(timer);
      metricsSequence.current += 1;
    };
  }, [refreshLocalMetrics, windowShown]);
  useEffect(() => {
    if (!windowShown) return;
    void refreshLocalReports();
    const timer = window.setInterval(() => void refreshLocalReports(), 15000);
    return () => {
      window.clearInterval(timer);
      ledgerSequence.current += 1;
    };
  }, [refreshLocalReports, windowShown]);

  return {
    liveMetrics: current ? metricsFromEstablishment(current.selected) : EMPTY,
    currentMetrics: current ? metricsFromEstablishment(current.current) : EMPTY,
    counting: current?.selected ?? null,
    pendingPeriodCounts: current?.periods ?? [],
    metricsError: requestError ?? (current ? reportBaselineError(current.selected) : "Loading this month's counts…"),
    loading: !current && !requestError,
    refreshLocalMetrics,
    refreshLocalReports,
    refreshMonthReview,
  };
}
