import type { Dispatch, ReactNode, SetStateAction } from "react";
import { CircleAlert, LockKeyhole } from "lucide-react";
import { Skeleton, SkeletonLine, Tooltip, useSkeletonReveal } from "../../../ui-kit";
import type { DailyOrigins, DemoBreakdown, Metrics } from "../../../types/enterprise";
import { confirmAllThisCity, formatReportDate, OTHER_ORIGINS, setDayOrigin } from "../model/daily-origins";
import { var1MonthlyCells } from "../model/var1";
import type { SelectedReportDay } from "../hooks/useSelectedReportDay";

type Props = {
  /** The day on screen. Its picker sits under Tourism Period in the report header. */
  selected: SelectedReportDay | null;
  /** False for reports submitted before daily entry; they show monthly totals. */
  hasDailyOrigins: boolean;
  demo: DemoBreakdown;
  metrics: Metrics;
  /** While TANAW's counts load, figures show placeholders in their own shape. */
  isLoading?: boolean;
  isReadOnly: boolean;
  setOrigins: Dispatch<SetStateAction<DailyOrigins>>;
};

type Cell = number | null;
type Row = { label: string; male: Cell; female: Cell; total: Cell };

const ESTIMATED = "Estimated by TANAW from the cameras. Visitors entered for other origins are deducted from it.";
const NOT_RECORDED = "TANAW had no male/female estimate for this day.";

export function VisitorDetails({ selected, hasDailyOrigins, demo, metrics, isLoading = false, isReadOnly, setOrigins }: Props) {
  // Each figure fades in where its placeholder stood, when the placeholders were seen.
  const reveal = useSkeletonReveal(isLoading);
  const figure = (content: ReactNode) => (isLoading ? <Skeleton className="report-cell-skeleton" /> : reveal ? <span className={reveal}>{content}</span> : content);
  if (!hasDailyOrigins || !selected) return <MonthlyVisitorDetails demo={demo} metrics={metrics} figure={figure} />;
  const day = selected.day;
  const editable = !isReadOnly && Boolean(day.unique);
  const origins = day.origins;
  const sexed = day.thisCityMale !== null && day.thisCityFemale !== null;
  const city = { male: day.thisCityMale ?? 0, female: day.thisCityFemale ?? 0 };
  const sum = (sex: "male" | "female") => (sexed ? city[sex] : 0) + OTHER_ORIGINS.reduce((total, { id }) => total + (origins?.[id][sex] ?? 0), 0);

  return (
    <>
      <header className="report-visitor-heading">
        <h3>Visitor Details</h3>
        <p>
          {isLoading ? (
            <SkeletonLine width="26rem" />
          ) : day.unique ? (
            `Enter the male and female for each visitor origin. The total must equal ${day.unique.toLocaleString()}`
          ) : (
            "TANAW recorded no visitors on this day."
          )}
        </p>
        {!isLoading && day.dedupRestartedAfterRestore && (
          <p className="report-restore-note" role="status">
            TANAW restarted same-day visitor matching after restoring this day’s backup. Some returning visitors may be counted again.
          </p>
        )}
      </header>
      <div className="report-origin-table-scroll">
        <table className="report-origin-table" aria-label={`Visitor origins for ${formatReportDate(day.date)}`}>
          <OriginColumns />
          <tbody>
            <tr data-origin="thisCity">
              <th scope="row">
                This City
                <LockKeyhole className="report-origin-lock" aria-label="Counted by TANAW" />
              </th>
              {(["male", "female"] as const).map((sex) => {
                const label = `This City ${sex === "male" ? "Male" : "Female"}`;
                return (
                  <td key={sex}>
                    {/* The hint opens on hover and on keyboard focus; the pointer stays the default arrow. */}
                    <Tooltip className="report-origin-locked" align="left" content={sexed ? ESTIMATED : NOT_RECORDED} ariaLabel={sexed ? label : `${label} not recorded`}>
                      {figure(sexed ? city[sex].toLocaleString() : "—")}
                    </Tooltip>
                  </td>
                );
              })}
              <td className="report-origin-total" aria-label="This City Total">
                {figure(display(day.thisCity))}
              </td>
            </tr>
            {OTHER_ORIGINS.map(({ id, label }) => {
              const counts = origins?.[id];
              return (
                <tr key={id} data-origin={id}>
                  <th scope="row">{label}</th>
                  {(["male", "female"] as const).map((sex) => (
                    <td key={sex}>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        placeholder="0"
                        aria-label={`${label} ${sex === "male" ? "Male" : "Female"}`}
                        disabled={!editable}
                        value={counts?.[sex] ? String(counts[sex]) : ""}
                        onChange={(event) => {
                          const raw = event.target.value;
                          selected.select(day.date);
                          setOrigins((current) => setDayOrigin(current, day, id, sex, raw));
                        }}
                      />
                    </td>
                  ))}
                  <td className="report-origin-total">{counts ? (counts.male + counts.female).toLocaleString() : "0"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Grand Total</th>
              <td>{figure(sum("male").toLocaleString())}</td>
              <td>{figure(sum("female").toLocaleString())}</td>
              <td>{figure(display(day.unique))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {/* Only what the day still needs speaks up here; a day with its visitor details needs no message. */}
      <div className="report-day-actions" role="status">
        {!isLoading && day.status === "over-count" && (
          <p data-tone="missing">
            <CircleAlert aria-hidden="true" />
            These origins add up to more than the {(day.unique ?? 0).toLocaleString()} visitors TANAW counted. Lower them to continue.
          </p>
        )}
        {!isLoading && day.status === "missing" && (
          <div className="report-day-confirm">
            <p data-tone="missing">
              <CircleAlert aria-hidden="true" />
              Enter visitors from other origins, or confirm that all came from This City.
            </p>
            {editable && (
              <button
                type="button"
                className="reports-button"
                onClick={() => {
                  selected.select(day.date);
                  setOrigins((current) => confirmAllThisCity(current, day.date));
                }}
              >
                All from This City
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** Reports submitted before daily entry. */
function MonthlyVisitorDetails({ demo, metrics, figure }: { demo: DemoBreakdown; metrics: Metrics; figure: (content: ReactNode) => ReactNode }) {
  const cells = var1MonthlyCells(demo, metrics);
  const row = (label: string, start: number): Row => ({ label, male: cells[start], female: cells[start + 1], total: cells[start + 2] });
  const rows = [row("This City", 0), row("Other City", 3), row("Other Provinces", 6), row("Foreign", 9)];
  const grand = row("Grand Total", 12);
  return (
    <>
      <header className="report-visitor-heading">
        <h3>Visitor Details</h3>
        <p>Monthly visitor origins as submitted. Daily origins were not recorded for this report.</p>
      </header>
      <div className="report-origin-table-scroll">
        <table className="report-origin-table" aria-label="Monthly visitor origins">
          <OriginColumns />
          <tbody>
            {rows.map((item) => (
              <tr key={item.label}>
                <th scope="row">{item.label}</th>
                <td>{figure(display(item.male))}</td>
                <td>{figure(display(item.female))}</td>
                <td className="report-origin-total">{figure(display(item.total))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{grand.label}</th>
              <td>{figure(display(grand.male))}</td>
              <td>{figure(display(grand.female))}</td>
              <td>{figure(display(grand.total))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

function OriginColumns() {
  return (
    <>
      <colgroup>
        <col style={{ width: "25%" }} />
        <col style={{ width: "25%" }} />
        <col style={{ width: "25%" }} />
        <col style={{ width: "25%" }} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Visitor Origin</th>
          <th scope="col">Male</th>
          <th scope="col">Female</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
    </>
  );
}

function display(value: Cell) {
  return value === null ? "—" : value.toLocaleString();
}
