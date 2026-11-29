import { createContext, useContext } from "react";
import type { SystemDateFormat, SystemTimeFormat } from "../utils/dateTime";

export type TextSizePreference = "small" | "default" | "large" | "extra-large";
export type DisplayPreferences = {
  textSize: TextSizePreference;
};
export type PreferenceSaveStatus = "idle" | "saving" | "saved" | "error";

export const textSizePreferences: readonly TextSizePreference[] = ["small", "default", "large", "extra-large"];

export const defaultDisplayPreferences: DisplayPreferences = {
  textSize: "default",
};

/** Keeps only the display preferences TANAW applies; an unknown text size falls back to the default. */
export function normalizeDisplayPreferences(preferences: { textSize?: string | null }): DisplayPreferences {
  const textSize = textSizePreferences.find((value) => value === preferences.textSize);
  return { textSize: textSize ?? defaultDisplayPreferences.textSize };
}

export function sameDisplayPreferences(left: DisplayPreferences, right: DisplayPreferences) {
  return left.textSize === right.textSize;
}

export function isDefaultDisplayPreferences(preferences: DisplayPreferences) {
  return sameDisplayPreferences(preferences, defaultDisplayPreferences);
}

/** The root size each text size gives on an ordinary screen (the sample beside each choice). */
export function textSizeRootValue(textSize: TextSizePreference) {
  return `${16 * textSizeScale(textSize)}px`;
}

/**
 * The factor each text size applies to the root size (`--tanaw-text-scale`). The root size itself
 * also grows gently on wide screens (styles/foundation.css), so a choice keeps its proportion there.
 */
export function textSizeScale(textSize: TextSizePreference) {
  if (textSize === "small") return 0.875;
  if (textSize === "large") return 1.125;
  if (textSize === "extra-large") return 1.25;
  return 1;
}

export type SystemDisplayPreferences = {
  timeFormat: SystemTimeFormat;
  dateFormat: SystemDateFormat;
  displayPreferences: DisplayPreferences;
  saveStatus: PreferenceSaveStatus;
  updateDisplayPreferences: (patch: Partial<DisplayPreferences>) => void;
  resetDisplayPreferences: () => void;
  retryDisplayPreferencesSave: () => void;
};

export { systemSettingsQueryKey } from "../services/systemSettingsService";

export const SystemDisplayPreferencesContext = createContext<SystemDisplayPreferences>({
  timeFormat: "12-hour",
  dateFormat: "MMM d, yyyy",
  displayPreferences: defaultDisplayPreferences,
  saveStatus: "idle",
  updateDisplayPreferences: () => undefined,
  resetDisplayPreferences: () => undefined,
  retryDisplayPreferencesSave: () => undefined,
});

export function useSystemDisplayPreferences() {
  return useContext(SystemDisplayPreferencesContext);
}
