import { changedSettingsPayload, SETTING_KEYS, settingsFormErrors, type SystemSettingsForm } from "./systemSettingsForm";

/*
 * The sections of the Settings page, in page order. The list on the left jumps between them, and
 * `?section=` lets a link open the page at one. Every setting belongs to exactly one section.
 */

export const SETTINGS_SECTION_PARAM = "section";

export const SETTINGS_CATEGORIES = [
  {
    id: "security",
    label: "Security",
    description: "Sign-in lockout and automatic sign-out.",
    fields: ["loginAttemptLimit", "loginLockMinutes", "idleSignOutMinutes"],
  },
  {
    id: "monitoring",
    label: "Monitoring and alerts",
    description: "When cameras and busy places are flagged, and who is told.",
    fields: ["cameraWaitMinutes", "busyAlertPercent", "cameraAlertRecipients"],
  },
  {
    id: "reports",
    label: "Reports",
    description: "When each month's report is due.",
    fields: ["reportDueDay"],
  },
  {
    id: "data",
    label: "Activity and data",
    description: "How long activity is kept.",
    fields: ["retentionDays"],
  },
  {
    id: "display",
    label: "Date and time",
    description: "Formats and the time zone everyone reads.",
    fields: ["dateFormat", "timeFormat"],
  },
  {
    id: "maintenance",
    label: "Maintenance",
    description: "A notice about planned work for everyone.",
    fields: ["maintenanceEnabled", "maintenanceMessage", "maintenanceStartsAt", "maintenanceEndsAt"],
  },
] as const satisfies readonly { id: string; label: string; description: string; fields: readonly (keyof SystemSettingsForm)[] }[];

export type SettingsCategoryId = (typeof SETTINGS_CATEGORIES)[number]["id"];

export function parseSettingsSection(value: string | null): SettingsCategoryId {
  return SETTINGS_CATEGORIES.find((category) => category.id === value)?.id ?? "security";
}

export function categoryOf(field: keyof SystemSettingsForm): SettingsCategoryId {
  return SETTINGS_CATEGORIES.find((category) => (category.fields as readonly string[]).includes(field))?.id ?? "security";
}

/** The categories with unsaved changes, in list order. */
export function changedCategories(saved: SystemSettingsForm, draft: SystemSettingsForm): SettingsCategoryId[] {
  const changedKeys = new Set(Object.keys(changedSettingsPayload(saved, draft)));
  return SETTINGS_CATEGORIES.filter((category) => category.fields.some((field) => changedKeys.has(SETTING_KEYS[field]))).map((category) => category.id);
}

/** The categories holding something that must be fixed before saving. */
export function categoriesWithErrors(draft: SystemSettingsForm): SettingsCategoryId[] {
  const fields = Object.keys(settingsFormErrors(draft)) as (keyof SystemSettingsForm)[];
  return [...new Set(fields.map(categoryOf))];
}

/** "Unsaved changes in Security", "… in Security and Reports", "… in Security, Reports and Maintenance". */
export function unsavedChangesText(categories: readonly SettingsCategoryId[]) {
  const labels = categories.map((id) => SETTINGS_CATEGORIES.find((category) => category.id === id)?.label ?? id);
  if (labels.length === 0) return null;
  const named = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  return `Unsaved changes in ${named}`;
}
