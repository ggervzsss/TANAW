/** The System page's tabs, kept in `?tab=`. Activity is the default. */
export type SystemTab = "activity" | "email" | "settings";

export const SYSTEM_TAB_PARAM = "tab";
/** The expanded Activity row: `?activity=<log id>`. */
export const SYSTEM_ACTIVITY_PARAM = "activity";

export const SYSTEM_TABS: readonly { value: SystemTab; label: string }[] = [
  { value: "activity", label: "Activity" },
  { value: "email", label: "Email log" },
  { value: "settings", label: "Settings" },
];

export function parseSystemTab(value: string | null): SystemTab {
  return SYSTEM_TABS.some((tab) => tab.value === value) ? (value as SystemTab) : "activity";
}

/** Which of the System page's lists load, by the tab that is open. */
export type SystemTabQueries = { activity: boolean; emailLog: boolean; cleanup: boolean };

/**
 * Activity loads with its tab, and the last cleanup line with Settings. The Email log loads on every
 * tab: the tab bar counts the emails that were not delivered. Settings come from the app-wide
 * settings query, which every page already shares.
 */
export function systemTabQueries(tab: SystemTab): SystemTabQueries {
  return { activity: tab === "activity", emailLog: true, cleanup: tab === "settings" };
}
