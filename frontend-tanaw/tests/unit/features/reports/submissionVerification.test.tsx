import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ApiReportVerification } from "@/contracts/api";
import { operationalReportsQueryKey } from "@/app/hooks/useOperationalSync";
import { SubmissionVerification } from "@/features/reports/components/SubmissionVerification";
import type { IntakeReport } from "@/shared/types";

const DECLARATION =
  "I hereby certify that I am the person responsible for submitting this report on behalf of the enterprise. I confirm that I have thoroughly reviewed and verified the information contained in this report and that, to the best of my knowledge, the submitted information is accurate and complete.";

const report = (overrides: Partial<IntakeReport> = {}) =>
  ({
    id: "plaza-oct",
    code: "RPT-PLAZA-OCT",
    enterpriseId: "plaza",
    enterprise: "City Plaza",
    barangay: "Poblacion",
    month: "October",
    period: "October 2026",
    status: "Pending Review",
    submitted: "2026-11-05",
    submittedAt: "2026-11-05T01:29:00Z",
    receivedAt: "2026-11-05T01:30:00Z",
    submittedBy: { name: "Maria Santos", position: "Front desk officer" },
    submittedByAccount: { accountId: "account-plaza", email: "plaza@example.test" },
    notes: "Two days closed for repairs.",
    declaration: { version: "2026-12", acknowledgedAt: "2026-11-05T01:30:00Z" },
    hasSignature: true,
    ...overrides,
  }) as IntakeReport;

const verification = (overrides: Partial<ApiReportVerification> = {}): ApiReportVerification => ({
  id: "plaza-oct",
  code: "RPT-PLAZA-OCT",
  enterprise: "City Plaza",
  period: "October 2026",
  status: "Pending Review",
  submittedAt: "2026-11-05T01:29:00Z",
  receivedAt: "2026-11-05T01:30:00Z",
  submittedBy: { name: "Maria Santos", position: "Front desk officer" },
  notes: "Two days closed for repairs.",
  declaration: { version: "2026-12", acknowledgedAt: "2026-11-05T01:30:00Z", text: DECLARATION },
  signature: { kind: "drawn", width: 600, height: 180, strokes: [[[40, 120], [160, 60], [260, 130]]] },
  signatureSha256: "a".repeat(64),
  submissionSha256: "b".repeat(64),
  recordIntact: true,
  ...overrides,
});

function render(item: IntakeReport, preset?: ApiReportVerification | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <SubmissionVerification report={item} verification={preset} />
    </QueryClientProvider>,
  );
}

/** The value beside a row's label. */
function row(markup: string, label: string) {
  return new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>(.*?)</dd>`).exec(markup)?.[1] ?? "";
}

describe("the report's submission verification", () => {
  it("lists who submitted it, when TANAW received it, the declaration, the signature and the notes, in order", () => {
    const markup = render(report(), verification());
    const labels = [...markup.matchAll(/<dt[^>]*>(.*?)<\/dt>/g)].map((match) => match[1]);
    expect(labels).toEqual(["Submitted by", "Position", "Date and time submitted", "Declaration of Verification", "Electronic signature", "Submission notes"]);
    expect(row(markup, "Submitted by")).toContain("Maria Santos");
    expect(row(markup, "Submitted by")).toContain("Sent from the plaza@example.test account");
    expect(row(markup, "Position")).toBe("Front desk officer");
    expect(row(markup, "Date and time submitted")).toContain("Nov 5, 2026, 9:30 AM");
    expect(row(markup, "Date and time submitted")).toContain("Philippine Standard Time");
    expect(row(markup, "Declaration of Verification")).toContain(DECLARATION);
    expect(row(markup, "Declaration of Verification")).toContain("Acknowledged by the submitter");
    expect(row(markup, "Electronic signature")).toContain('viewBox="0 0 600 180"');
    expect(row(markup, "Electronic signature")).toContain('aria-label="Electronic signature of Maria Santos"');
    expect(row(markup, "Electronic signature")).toContain('d="M40 120Q160 60 210 95L260 130"');
    expect(row(markup, "Electronic signature")).toContain("Drawn in TANAW");
    expect(row(markup, "Submission notes")).toContain("Two days closed for repairs.");
    expect(markup).toContain("Unchanged since TANAW received it.");
    // It is read only, and nothing calls it a digital signature.
    expect(markup).not.toMatch(/<(input|textarea|select)\b/);
    expect(markup.toLowerCase()).not.toContain("digital signature");
  });

  it("shows the full name the enterprise typed, first name first, and a full name sent before the parts were asked for", () => {
    const named = { name: "Ana Liza Dela Cruz", firstName: "Ana Liza", lastName: "Dela Cruz", position: null };
    const markup = render(report({ submittedBy: named }), verification({ submittedBy: named }));
    expect(row(markup, "Submitted by")).toContain("Ana Liza Dela Cruz");
    expect(row(markup, "Position")).toContain("Not given");
    expect(row(markup, "Electronic signature")).toContain('aria-label="Electronic signature of Ana Liza Dela Cruz"');
    // A report sent with one full name keeps showing exactly that name.
    const legacy = render(report({ submittedBy: { name: "Maria Santos", firstName: null, lastName: null, position: "Manager" } }), verification());
    expect(row(legacy, "Submitted by")).toContain("Maria Santos");
  });

  it("names the LGU accounts that accepted and consolidated it", () => {
    const markup = render(
      report({ status: "Consolidated", reviewedBy: { name: "Jose Rizal", role: "LGU Staff", at: "2026-11-06T01:00:00Z" }, consolidatedBy: { name: "Ana Cruz", role: "LGU Admin", at: "2026-11-11T07:40:00Z" } }),
      verification(),
    );
    expect(row(markup, "Accepted by")).toContain("Jose Rizal · LGU Staff · Nov 6, 2026, 9:00 AM");
    expect(row(markup, "Consolidated by")).toContain("Ana Cruz · LGU Admin · Nov 11, 2026, 3:40 PM");
    expect(render(report({ status: "Consolidated" }), verification())).toMatch(/Consolidated by<\/dt><dd[^>]*><span[^>]*>Not recorded</);
  });

  it("says Not recorded for a report sent before TANAW asked for a declaration and signature", () => {
    const markup = render(report({ declaration: null, hasSignature: false, submittedBy: null, submittedByAccount: null, notes: null, receivedAt: null }));
    expect(row(markup, "Submitted by")).toContain("Not recorded");
    expect(row(markup, "Declaration of Verification")).toContain("Not recorded");
    expect(row(markup, "Electronic signature")).toContain("Not recorded");
    expect(row(markup, "Submission notes")).toContain("No notes were sent with this report.");
    expect(markup).not.toContain("<svg viewBox");
  });

  it("shows placeholders while the declaration and signature load", () => {
    const markup = render(report());
    expect(row(markup, "Declaration of Verification")).toContain('aria-label="Loading the declaration"');
    expect(row(markup, "Electronic signature")).toContain('aria-label="Loading the signature"');
  });

  it("warns when the record no longer matches what TANAW received", () => {
    const markup = render(report(), verification({ recordIntact: false }));
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("This record no longer matches what TANAW received.");
  });
  it("says the record could not be checked, never that it is unchanged, when part of it is missing", () => {
    const markup = render(report(), verification({ recordIntact: null }));
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("TANAW could not check this record against what it received.");
    expect(markup).not.toContain("Unchanged since TANAW received it.");
  });

  it("keeps a loaded declaration and signature when a later refresh fails", () => {
    const item = report();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client
      .getQueryCache()
      .build(client, { queryKey: [...operationalReportsQueryKey, item.id, "verification"] })
      .setState({ data: verification(), dataUpdatedAt: Date.now(), status: "error", error: new Error("offline"), fetchStatus: "idle" });
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <SubmissionVerification report={item} />
      </QueryClientProvider>,
    );
    expect(row(markup, "Declaration of Verification")).toContain(DECLARATION);
    expect(row(markup, "Electronic signature")).toContain('aria-label="Electronic signature of Maria Santos"');
    expect(markup).not.toContain("Couldn&#x27;t load this part of the record.");
  });

  it("shows an uploaded signature as the image itself, never stretched", () => {
    const signature = { kind: "image" as const, width: 240, height: 80, mediaType: "image/png" as const, data: "iVBORw0KGgoAAAANSUhEUg==" };
    const markup = render(report(), verification({ signature }));
    const value = row(markup, "Electronic signature");
    expect(value).toMatch(/<img[^>]*src="data:image\/png;base64,iVBORw0KGgoAAAANSUhEUg=="[^>]*alt="Electronic signature of Maria Santos"/);
    expect(value).toContain("Front desk officer · Uploaded signature image");
    expect(value).not.toContain("<path");
  });
});
