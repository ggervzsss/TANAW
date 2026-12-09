import type { ReportSubmitter } from "../../../types/enterprise";

/** The longest name and position TANAW keeps for the person responsible for a report. */
export const SUBMITTER_NAME_MAX_LENGTH = 120;
/** Each part of the name: the two with a space between them fit the full name. */
export const SUBMITTER_NAME_PART_MAX_LENGTH = 59;
export const SUBMITTER_POSITION_MAX_LENGTH = 80;

/** Where this computer remembers the last name typed, offered again as an editable suggestion. */
const LAST_SUBMITTER_STORAGE_KEY = "tanaw-report-last-submitter";

/** Trims the text and folds runs of spaces inside it, as TANAW stores it. */
export function normalizeSubmitterText(value: string) {
  return value.split(/\s+/).filter(Boolean).join(" ");
}

/**
 * Why the last and first name cannot be sent yet, or null when they can. Both are required; one
 * message names whichever is still missing, in the order the form asks for them.
 */
export function submitterNameIssue(lastName: string, firstName: string) {
  const last = normalizeSubmitterText(lastName);
  const first = normalizeSubmitterText(firstName);
  if (!last && !first) return "Enter the last name and first name of the person responsible for this report.";
  if (!last) return "Enter the last name of the person responsible for this report.";
  if (!first) return "Enter the first name of the person responsible for this report.";
  if (last.length > SUBMITTER_NAME_PART_MAX_LENGTH) return `Keep the last name to ${SUBMITTER_NAME_PART_MAX_LENGTH} characters or fewer.`;
  if (first.length > SUBMITTER_NAME_PART_MAX_LENGTH) return `Keep the first name to ${SUBMITTER_NAME_PART_MAX_LENGTH} characters or fewer.`;
  return null;
}

/** Whether one part of the name, on its own, is missing or too long. */
export function submitterNamePartIssue(value: string) {
  const part = normalizeSubmitterText(value);
  return !part || part.length > SUBMITTER_NAME_PART_MAX_LENGTH;
}

/** Why the position cannot be sent yet, or null when it can (it is optional). */
export function submitterPositionIssue(position: string) {
  return normalizeSubmitterText(position).length > SUBMITTER_POSITION_MAX_LENGTH ? `Keep the position to ${SUBMITTER_POSITION_MAX_LENGTH} characters or fewer.` : null;
}

/** The full name a report shows, first name first, as TANAW writes it from the two parts. */
export function submitterFullName(firstName: string, lastName: string) {
  return `${normalizeSubmitterText(firstName)} ${normalizeSubmitterText(lastName)}`;
}

/** The submitter as it is sent: trimmed, with the full name written from both parts and a blank position left out. */
export function reportSubmitterFromInput(lastName: string, firstName: string, position: string): ReportSubmitter {
  const trimmedPosition = normalizeSubmitterText(position);
  return {
    name: submitterFullName(firstName, lastName),
    firstName: normalizeSubmitterText(firstName),
    lastName: normalizeSubmitterText(lastName),
    position: trimmedPosition || null,
  };
}

/**
 * A recorded submitter from any source, or null when none was recorded (never a made-up one). The
 * recorded full name is kept as it is; the first and last name come along only when both were
 * recorded, and are never guessed from a single full name.
 */
export function reportSubmitterFrom(name: unknown, position: unknown, firstName?: unknown, lastName?: unknown): ReportSubmitter | null {
  if (typeof name !== "string" || !normalizeSubmitterText(name)) return null;
  const trimmedPosition = typeof position === "string" ? normalizeSubmitterText(position) : "";
  const first = typeof firstName === "string" ? normalizeSubmitterText(firstName) : "";
  const last = typeof lastName === "string" ? normalizeSubmitterText(lastName) : "";
  return { name: normalizeSubmitterText(name), ...(first && last ? { firstName: first, lastName: last } : {}), position: trimmedPosition || null };
}

/** The name last typed on this computer, offered only as a suggestion the person can change. */
export function rememberedSubmitter(storage: Pick<Storage, "getItem"> | null = safeStorage()): ReportSubmitter | null {
  try {
    const saved = storage?.getItem(LAST_SUBMITTER_STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as { name?: unknown; firstName?: unknown; lastName?: unknown; position?: unknown };
    return reportSubmitterFrom(parsed.name, parsed.position, parsed.firstName, parsed.lastName);
  } catch {
    return null;
  }
}

export function rememberSubmitter(submitter: ReportSubmitter, storage: Pick<Storage, "setItem"> | null = safeStorage()) {
  try {
    storage?.setItem(
      LAST_SUBMITTER_STORAGE_KEY,
      JSON.stringify({ name: submitter.name, firstName: submitter.firstName ?? null, lastName: submitter.lastName ?? null, position: submitter.position ?? null }),
    );
  } catch {
    /* Remembering the name is only a convenience. */
  }
}

function safeStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
