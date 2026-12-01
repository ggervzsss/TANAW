import { useMemo, useState } from "react";
import { MONTH_NAMES, submissionTone } from "@/features/reports/model/reportStatuses";
import { PortalPageHeader, StatusPill, cn } from "@/shared/ui-kit";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import type { FinalReport, SystemLog } from "@/shared/types";
import { buildMonthEntry, historyMonths, historyYears, needsAllMonths, summarizeYear, type EnterpriseReportProfile, type ReportIndex } from "../model/enterpriseReports";
import { monthKeyId, monthOfDate, type MonthKey } from "../model/reportMonths";
import { ReportHistory } from "./ReportHistory";

type EnterpriseReportDetailProps = {
  profile: EnterpriseReportProfile;
  /** The month the page shows (the page's reporting month, or the month in a link). */
  viewedMonth: MonthKey;
  /** The latest month whose report is due, marked in the month dropdown. */
  latestDue: MonthKey;
  reportIndex: ReportIndex;
  reviewers: Map<string, string>;
  logs: readonly SystemLog[];
  finalReports: readonly FinalReport[];
  today: Date;
  /** Where "Enterprise Reports" above the title goes: the list, on the same reporting month. */
  backTo: string;
  onMonthChange: (month: MonthKey) => void;
};

function locationLine(barangay: string) {
  const name = barangay.trim();
  if (!name || name === "Unassigned") return "San Pedro, Laguna";
  return `${/^brgy\.?\s/i.test(name) ? name : `Brgy. ${name}`}, San Pedro, Laguna`;
}

/** "Jan 2025" */
function formatMonthYear(date: Date) {
  return `${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`;
}

/**
 * One enterprise's report details as a page of its own: the viewed month's status, a line of contact
 * and camera facts, then its report submission history for the viewed month's year. The month
 * dropdown in the history chooses the month the whole page shows, so the status line, the year's
 * figures and the opened month always agree.
 */
export function EnterpriseReportDetail({ profile, viewedMonth, latestDue, reportIndex, reviewers, logs, finalReports, today, backTo, onMonthChange }: EnterpriseReportDetailProps) {
  const { reportDueDay } = useSystemDisplayPreferences();

  const years = useMemo(() => historyYears(profile, today), [profile, today]);
  const year = years.includes(viewedMonth.year) ? viewedMonth.year : years[0];
  const months = useMemo(() => historyMonths(profile, year, today), [profile, today, year]);
  const entries = useMemo(() => months.map((month) => buildMonthEntry(profile.id, month, reportIndex, reviewers, today, reportDueDay)), [months, profile.id, reportIndex, reviewers, today, reportDueDay]);
  const summary = useMemo(() => summarizeYear(year, entries), [entries, year]);
  const [expandedKey, setExpandedKey] = useState<string | null>(() => {
    const key = monthKeyId(viewedMonth);
    return months.some((month) => monthKeyId(month) === key) ? key : null;
  });
  const [showAll, setShowAll] = useState(() => needsAllMonths(months, viewedMonth));

  // The viewed month, not the expanded row, sets the status line: expanding other months does not change it.
  const viewed = useMemo(() => buildMonthEntry(profile.id, viewedMonth, reportIndex, reviewers, today, reportDueDay), [profile.id, reportIndex, reviewers, today, viewedMonth, reportDueDay]);
  const showContact = viewed.submission === "Submitted";
  const firstMonth = profile.firstMonth ?? { year: today.getFullYear(), monthIndex: 0 };

  const facts: { label: string; value: string | null; wrap?: boolean }[] = [
    ...(showContact
      ? [
          { label: "Contact person", value: profile.contactPerson },
          { label: "Email", value: profile.email, wrap: true },
          { label: "Phone", value: profile.phone },
        ]
      : []),
    { label: "Cameras monitoring", value: profile.cameras },
    { label: "Registered", value: profile.registeredAt ? formatMonthYear(profile.registeredAt) : null },
  ];

  return (
    <div className="w-full">
      <PortalPageHeader
        back={{ to: backTo, label: "Enterprise Reports", ariaLabel: "Back to Enterprise Reports" }}
        title={profile.name}
        className="mb-6"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{locationLine(profile.barangay)}</span>
            {profile.category && (
              <>
                <span aria-hidden="true" className="text-(--tanaw-text-muted)">
                  ·
                </span>
                <span>{profile.category}</span>
              </>
            )}
          </span>
        }
      />

      <div className="tanaw-er-body tanaw-er-detail">
        <div className="tanaw-er-detail__status">
          <span className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text)">{viewed.period} report</span>
          <StatusPill tone={submissionTone[viewed.submission]}>{viewed.submission}</StatusPill>
          {viewed.submissionNote && <span className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{viewed.submissionNote}</span>}
          {viewed.reportCode && <span className="tanaw-er-detail__code">{viewed.reportCode}</span>}
        </div>

        <dl className="tanaw-er-facts">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt>{fact.label}</dt>
              <dd className={cn("tabular-nums", fact.wrap && "wrap-anywhere", !fact.value && "text-(--tanaw-text-muted)")}>{fact.value ?? <span aria-label="Not available">—</span>}</dd>
            </div>
          ))}
          {!showContact && (
            <div className="tanaw-er-facts__note min-w-0">
              <dt>Contact details</dt>
              <dd>Shown once the {viewed.period} report is sent.</dd>
            </div>
          )}
        </dl>

        <ReportHistory
          year={year}
          month={viewedMonth}
          minMonth={firstMonth}
          maxMonth={monthOfDate(today)}
          latestDue={latestDue}
          summary={summary}
          entries={entries}
          expandedKey={expandedKey}
          showAll={showAll}
          enterpriseName={profile.name}
          logs={logs}
          finalReports={finalReports}
          onMonthChange={onMonthChange}
          onToggleMonth={(key) => setExpandedKey((current) => (current === key ? null : key))}
          onToggleShowAll={() => setShowAll((current) => !current)}
        />
      </div>
    </div>
  );
}
