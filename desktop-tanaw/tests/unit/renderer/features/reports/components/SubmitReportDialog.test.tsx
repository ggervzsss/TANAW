import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SubmitReportDialog } from "../../../../../../src/features/reports/components/SubmitReportDialog";
import type { ReportDay } from "../../../../../../src/features/reports/model/daily-origins";
import type { DemoBreakdown } from "../../../../../../src/types/enterprise";

vi.mock("../../../../../../src/ui-kit/components/ModalPortal", () => ({
  ModalPortal: ({ children }: { children: ReactNode }) => children,
}));

const demo: DemoBreakdown = {
  thisCityMale: "500",
  thisCityFemale: "480",
  thisCityUnspecified: "20",
  thisProvMale: "560",
  thisProvFemale: "540",
  thisProvUnspecified: "20",
  otherProvMale: "60",
  otherProvFemale: "40",
  foreignMale: "8",
  foreignFemale: "6",
};
const days = [{ unique: 40 }, { unique: null }, { unique: 30 }] as ReportDay[];
const props = {
  period: "October 2026",
  metrics: { entries: 1300, exits: 1290, peak: 80, unique: 1234 },
  demo,
  days,
  onCancel: () => undefined,
  onConfirm: () => undefined,
};
const render = (extra: Partial<Parameters<typeof SubmitReportDialog>[0]> = {}) => renderToStaticMarkup(<SubmitReportDialog {...props} isSubmitting={false} {...extra} />);

describe("SubmitReportDialog", () => {
  it("asks in plain words, with the report's real figures and what happens next", () => {
    const markup = render();
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain("Send your October 2026 report to the LGU?");
    for (const text of ["Reporting period", "Visitors counted", "1,234", "This city", "1,000", "Other cities in the province", "120", "Other provinces", "100", "Foreign", "14"])
      expect(markup).toContain(text);
    expect(markup).toContain("3 days · 2 with visitors counted");
    expect(markup).toContain("After you send it, you can&#x27;t edit this report. Once TANAW accepts it, it can&#x27;t be replaced, so check the figures first.");
    expect(markup).not.toContain("return it");
    expect(markup).toContain("Staff in the City Tourism Office will review it.");
    // Cancel comes first and takes focus; the one primary action sends.
    expect(markup.indexOf("Cancel")).toBeLessThan(markup.indexOf("Send report"));
    expect(markup).toContain("data-submit-cancel");
    // The old hard-coded colours and thick top border are gone.
    for (const old of ["bg-white", "#111827", "#121c31", "border-t-4"]) expect(markup).not.toContain(old);
  });

  it("names the refused report a fix replaces", () => {
    const markup = render({ correction: { previousId: "REP-OCT-1" } });
    expect(markup).toContain("Send the corrected October 2026 report?");
    expect(markup).toContain("It replaces REP-OCT-1, which TANAW did not accept.");
    expect(markup).not.toContain("Version");
  });

  it("cannot be dismissed while sending, and shows why the last attempt failed", () => {
    const sending = render({ isSubmitting: true });
    expect(sending).toMatch(/<button[^>]*aria-label="Close dialog"[^>]*disabled=""/);
    expect(sending).toContain('aria-busy="true"');

    const failed = render({ issue: { message: "Report not sent. TANAW's counting service on this computer is not responding. Wait a moment, then try again.", canRetry: true } });
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("is not responding");
    expect(failed).toContain("Try again");
    expect(render({ issue: { message: "Report not sent. The figures changed.", canRetry: false } })).toContain("Send report");
  });

  it("names the real stage of a send while it works, and nothing it has not reached", () => {
    expect(render({ isSubmitting: true, submitPhase: "saving" })).toContain("Saving on this computer…");
    const sending = render({ isSubmitting: true, submitPhase: "sending" });
    expect(sending).toContain("Sending to TANAW…");
    expect(sending).not.toContain("Saving on this computer…");
    // Once the send is over, the button reads as before.
    expect(render({ isSubmitting: false, submitPhase: "sending" })).toContain("Send report");
  });

  it("asks for the last and first name of who is responsible, and cannot send until both are typed", () => {
    const markup = render({ suggestedSubmitter: null });
    expect(markup).toContain("Submitted by");
    expect(markup).not.toContain("Full name");
    expect(markup).toMatch(/<label[^>]*>Last name <span aria-hidden="true">\*<\/span>/);
    expect(markup).toMatch(/<label[^>]*>First name <span aria-hidden="true">\*<\/span>/);
    // Last name first, then first name, then the optional position and TANAW's date.
    expect(markup.indexOf("Last name")).toBeLessThan(markup.indexOf("First name"));
    expect(markup.indexOf("First name")).toBeLessThan(markup.indexOf("Position (optional)"));
    expect(markup.indexOf("Position (optional)")).toBeLessThan(markup.indexOf("Date of submission"));
    expect(markup).toContain('placeholder="e.g. Front desk officer"');
    // Both start empty and are required: nobody is filled in on the person's behalf.
    for (const field of ["submitted-by-last-name", "submitted-by-first-name"]) {
      const input = markup.match(new RegExp(`<input[^>]*name="${field}"[^>]*>`))?.[0] ?? "";
      expect(input).toContain('value=""');
      expect(input).toContain('required=""');
      expect(input).toContain('aria-required="true"');
    }
    expect(markup).toMatch(/<input[^>]*name="submitted-by-last-name"[^>]*autocomplete="family-name"/i);
    expect(markup).toMatch(/<input[^>]*name="submitted-by-first-name"[^>]*autocomplete="given-name"/i);
    expect(markup).toContain("Enter the last name and first name of the person responsible for this report.");
    const send = markup.match(/<button[^>]*report-submit-send[^>]*>/)?.[0] ?? "";
    expect(send).toContain('disabled=""');
  });

  it("offers the name sent last time on this computer only as a suggestion, and only when both parts were recorded", () => {
    const markup = render({ suggestedSubmitter: { name: "Ana Liza Dela Cruz", firstName: "Ana Liza", lastName: "Dela Cruz", position: "Front desk officer" } });
    expect(markup).toContain("Sent last time by Ana Liza Dela Cruz.");
    expect(markup).toContain("Use this name");
    expect(markup).toMatch(/<input[^>]*name="submitted-by-last-name"[^>]*value=""/);
    expect(markup).toMatch(/<input[^>]*name="submitted-by-first-name"[^>]*value=""/);
    // A single full name from before is never split into parts by guesswork.
    const legacy = render({ suggestedSubmitter: { name: "Ana Reyes", position: "Front desk officer" } });
    expect(legacy).not.toContain("Use this name");
  });

  it("asks for the declaration of verification and a signature, with today's date read-only", () => {
    const markup = render({ suggestedSubmitter: null });
    expect(markup).toContain("Declaration of Verification");
    expect(markup).toContain(
      "I hereby certify that I am the person responsible for submitting this report on behalf of the enterprise. I confirm that I have thoroughly reviewed and verified the information contained in this report and that, to the best of my knowledge, the submitted information is accurate and complete.",
    );
    // The declaration starts unticked and is required.
    const checkbox = markup.match(/<input[^>]*name="declaration-of-verification"[^>]*>/)?.[0] ?? "";
    expect(checkbox).toContain('type="checkbox"');
    expect(checkbox).toContain('required=""');
    expect(checkbox).not.toContain("checked");
    // The date is TANAW's, in Philippine time, and not a field the person can change.
    expect(markup).toContain("Date of submission");
    expect(markup).toContain("Dated in Philippine Standard Time. TANAW records the exact time when it receives the report.");
    expect(markup).not.toMatch(/<input[^>]*type="date"/);
    expect(markup).toMatch(/data-submission-date="true"[^>]*>[A-Z][a-z]+ \d{1,2}, \d{4}</);
    // Uploading the signature is offered first, with nothing chosen yet.
    expect(markup).toContain("Electronic signature");
    expect(markup).toContain('class="signature-pad signature-upload" data-state="empty"');
    expect(markup).toContain("Upload a photo or scan of your signature");
    expect(markup).toContain("Choose a file or drop it here · PNG, JPG or WebP, up to 5 MB");
    expect(markup).not.toContain("data-signature-pad");
    // Nothing calls it a digital signature.
    expect(markup.toLowerCase()).not.toContain("digital signature");
    const send = markup.match(/<button[^>]*report-submit-send[^>]*>/)?.[0] ?? "";
    expect(send).toContain('disabled=""');
  });

  it("offers uploading or drawing the signature, uploading first and chosen", () => {
    const markup = render({ suggestedSubmitter: null });
    expect(markup).toContain('role="radiogroup" aria-label="How to sign"');
    const draw = markup.match(/<input[^>]*value="draw"[^>]*>/)?.[0] ?? "";
    const upload = markup.match(/<input[^>]*value="upload"[^>]*>/)?.[0] ?? "";
    expect(upload).toContain('type="radio"');
    expect(upload).toContain('checked=""');
    expect(draw).not.toContain("checked");
    expect(markup.indexOf("Upload signature")).toBeLessThan(markup.indexOf("Draw signature"));
    // The names, position and date sit together; the date is TANAW's, not a field.
    expect(markup.indexOf("Last name")).toBeLessThan(markup.indexOf("Date of submission"));
    expect(markup.indexOf("Date of submission")).toBeLessThan(markup.indexOf("Declaration of Verification"));
  });

  it("locks the declaration and the signature while sending", () => {
    const markup = render({ isSubmitting: true });
    expect(markup).toMatch(/<input[^>]*name="declaration-of-verification"[^>]*disabled=""/);
    expect(markup).toContain('class="signature-pad signature-upload" data-state="empty" data-disabled="true"');
    for (const field of ["submitted-by-last-name", "submitted-by-first-name"]) expect(markup).toMatch(new RegExp(`<fieldset[^>]*disabled=""[^>]*>[\\s\\S]*name="${field}"`));
  });
});
