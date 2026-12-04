import type { ReportSubmitter } from "../../../types/enterprise";

/** The longest name and position TANAW keeps for the person responsible for a report. */
export const SUBMITTER_NAME_MAX_LENGTH = 120;
export const SUBMITTER_POSITION_MAX_LENGTH = 80;
/** A name needs at least this many letters or other non-space characters. */
export const SUBMITTER_NAME_MIN_CHARACTERS = 2;

/** Where this computer remembers the last name typed, offered again as an editable suggestion. */
const LAST_SUBMITTER_STORAGE_KEY = "tanaw-report-last-submitter";

/** Trims the text and folds runs of spaces inside it, as TANAW stores it. */
export function normalizeSubmitterText(value: string) {
  return value.split(/\s+/).filter(Boolean).join(" ");
}

/** Why the "Submitted by" name cannot be sent yet, or null when it can. */
export function submitterNameIssue(name: string) {
  const normalized = normalizeSubmitterText(name);
  if (normalized.replace(/\s/g, "").length < SUBMITTER_NAME_MIN_CHARACTERS) return "Enter the full name of the person responsible for this report.";
  if (normalized.length > SUBMITTER_NAME_MAX_LENGTH) return `Keep the name to ${SUBMITTER_NAME_MAX_LENGTH} characters or fewer.`;
  return null;
}

/** Why the position cannot be sent yet, or null when it can (it is optional). */
export function submitterPositionIssue(position: string) {
  return normalizeSubmitterText(position).length > SUBMITTER_POSITION_MAX_LENGTH ? `Keep the position to ${SUBMITTER_POSITION_MAX_LENGTH} characters or fewer.` : null;
}

/** The submitter as it is sent: trimmed, with a blank position left out. */
export function reportSubmitterFromInput(name: string, position: string): ReportSubmitter {
  const trimmedPosition = normalizeSubmitterText(position);
  return { name: normalizeSubmitterText(name), position: trimmedPosition || null };
}

/** A recorded submitter from any source, or null when none was recorded (never a made-up one). */
export function reportSubmitterFrom(name: unknown, position: unknown): ReportSubmitter | null {
  if (typeof name !== "string" || !normalizeSubmitterText(name)) return null;
  const trimmedPosition = typeof position === "string" ? normalizeSubmitterText(position) : "";
  return { name: normalizeSubmitterText(name), position: trimmedPosition || null };
}

/** The name last typed on this computer, offered only as a suggestion the person can change. */
export function rememberedSubmitter(storage: Pick<Storage, "getItem"> | null = safeStorage()): ReportSubmitter | null {
  try {
    const saved = storage?.getItem(LAST_SUBMITTER_STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as { name?: unknown; position?: unknown };
    return reportSubmitterFrom(parsed.name, parsed.position);
  } catch {
    return null;
  }
}

export function rememberSubmitter(submitter: ReportSubmitter, storage: Pick<Storage, "setItem"> | null = safeStorage()) {
  try {
    storage?.setItem(LAST_SUBMITTER_STORAGE_KEY, JSON.stringify({ name: submitter.name, position: submitter.position ?? null }));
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
