import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useMemo, useRef, useState } from "react";
import { MONTH_NAMES, submissionTone } from "@/features/reports/model/reportStatuses";
import { ModalPortal, StatusPill, cn, easeOut, useDialogFocus } from "@/shared/ui-kit";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import type { FinalReport, SystemLog } from "@/shared/types";
import { buildMonthEntry, historyMonths, historyYears, needsAllMonths, summarizeYear, type EnterpriseReportProfile, type ReportIndex } from "../model/enterpriseReports";
import { monthKeyId, type MonthKey } from "../model/reportMonths";
import { ReportHistory } from "./ReportHistory";

type EnterpriseReportModalProps = {
  profile: EnterpriseReportProfile;
  /** The month the modal opens on (the page's reporting month, or the month in a link). */
  viewedMonth: MonthKey;
  reportIndex: ReportIndex;
  reviewers: Map<string, string>;
  logs: readonly SystemLog[];
  finalReports: readonly FinalReport[];
  today: Date;
  onClose: () => void;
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
 * One enterprise's report details, in a sheet from the right: the opened month's status, a line of
 * contact and camera facts, then its report submission history by year. The header stays put while
 * months are expanded below; the whole sheet body scrolls as one, so the month list and its report
 * logs are never squeezed into a scroll box of their own.
 */
export function EnterpriseReportModal({ profile, viewedMonth, reportIndex, reviewers, logs, finalReports, today, onClose }: EnterpriseReportModalProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  // The header draws its hairline only once the body has scrolled under it.
  const [scrolled, setScrolled] = useState(false);
  const titleId = useId();
  const subtitleId = useId();
  const reduceMotion = useReducedMotion();
  const { reportDueDay } = useSystemDisplayPreferences();
  useDialogFocus(panelRef, onClose);

  const years = useMemo(() => historyYears(profile, today), [profile, today]);
  const [year, setYear] = useState(() => (years.includes(viewedMonth.year) ? viewedMonth.year : years[0]));
  const months = useMemo(() => historyMonths(profile, year, today), [profile, today, year]);
  const entries = useMemo(() => months.map((month) => buildMonthEntry(profile.id, month, reportIndex, reviewers, today, reportDueDay)), [months, profile.id, reportIndex, reviewers, today, reportDueDay]);
  const [expandedKey, setExpandedKey] = useState<string | null>(() => {
    const key = monthKeyId(viewedMonth);
    return months.some((month) => monthKeyId(month) === key) ? key : null;
  });
  const [showAll, setShowAll] = useState(() => needsAllMonths(months, viewedMonth));

  const yearSummaries = useMemo(
    () =>
      years.map((value) =>
        summarizeYear(
          value,
          historyMonths(profile, value, today).map((month) => buildMonthEntry(profile.id, month, reportIndex, reviewers, today, reportDueDay)),
        ),
      ),
    [profile, reportIndex, reviewers, today, years, reportDueDay],
  );
  const summary = yearSummaries.find((item) => item.year === year) ?? summarizeYear(year, entries);

  // The opened month, not the expanded row, sets the header: expanding other months does not change it.
  const viewed = useMemo(() => buildMonthEntry(profile.id, viewedMonth, reportIndex, reviewers, today, reportDueDay), [profile.id, reportIndex, reviewers, today, viewedMonth, reportDueDay]);
  const showContact = viewed.submission === "Submitted";

  const chooseYear = (value: number) => {
    setYear(value);
    setExpandedKey(null);
    setShowAll(false);
  };

  const facts: { label: string; value: string | null; wrap?: boolean }[] = [
    ...(showContact
      ? [
          { label: "Contact person", value: profile.contactPerson },
          { label: "Email", value: profile.email, wrap: true },
          { label: "Phone", value: profile.phone },
        ]
      : []),
    { label: "Cameras", value: profile.cameras },
    { label: "Registered", value: profile.registeredAt ? formatMonthYear(profile.registeredAt) : null },
  ];

  return (
    <ModalPortal lockScroll>
      <motion.div
        className="tanaw-dialog-backdrop tanaw-er-sheet-backdrop fixed inset-0 z-1300 flex justify-end overscroll-contain"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.24, ease: easeOut }}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <motion.section
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={subtitleId}
          tabIndex={-1}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 48 }}
          animate={{ opacity: 1, x: 0, transition: reduceMotion ? { duration: 0.16 } : { type: "spring", stiffness: 420, damping: 40, mass: 0.9, opacity: { duration: 0.18, ease: easeOut } } }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 32, transition: { duration: 0.16, ease: easeOut } }}
          // A sheet from the right on the page's own green-washed surface: open sections split by
          // hairlines, not a white card. Phones get the whole screen.
          className="tanaw-er-sheet relative flex h-dvh w-full flex-col text-(--tanaw-text) outline-none"
        >
          <header data-scrolled={scrolled || undefined} className="tanaw-er-sheet__header">
            <div className="min-w-0">
              <p className="tanaw-er-sheet__eyebrow">Enterprise report</p>
              <h2 id={titleId} className="font-display text-[1.75rem] leading-tight font-bold tracking-[-0.02em] wrap-break-word max-sm:text-[1.375rem]">
                {profile.name}
              </h2>
              <p id={subtitleId} className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
                <span>{locationLine(profile.barangay)}</span>
                {profile.category && (
                  <>
                    <span aria-hidden="true" className="text-(--tanaw-text-muted)">
                      ·
                    </span>
                    <span>{profile.category}</span>
                  </>
                )}
              </p>
            </div>
            <button type="button" aria-label="Close report details" onClick={onClose} className="tanaw-er-sheet__close">
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          <div onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 2)} className="tanaw-er-body tanaw-er-sheet__body">
            <div className="tanaw-er-sheet__status">
              <span className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text)">{viewed.period} report</span>
              <StatusPill tone={submissionTone[viewed.submission]}>{viewed.submission}</StatusPill>
              {viewed.submissionNote && <span className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{viewed.submissionNote}</span>}
              {viewed.reportCode && <span className="tanaw-er-sheet__code">{viewed.reportCode}</span>}
            </div>

            <dl className="tanaw-er-facts">
              {facts.map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt>{fact.label}</dt>
                  <dd className={cn(fact.wrap && "wrap-anywhere", !fact.value && "text-(--tanaw-text-muted)")}>{fact.value ?? <span aria-label="Not available">—</span>}</dd>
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
              years={years}
              yearSummaries={yearSummaries}
              summary={summary}
              entries={entries}
              expandedKey={expandedKey}
              showAll={showAll}
              today={today}
              enterpriseName={profile.name}
              logs={logs}
              finalReports={finalReports}
              onYearChange={chooseYear}
              onToggleMonth={(key) => setExpandedKey((current) => (current === key ? null : key))}
              onToggleShowAll={() => setShowAll((current) => !current)}
            />
          </div>
        </motion.section>
      </motion.div>
    </ModalPortal>
  );
}
