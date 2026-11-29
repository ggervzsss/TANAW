import { createContext, useContext } from "react";
import type { SystemTimeFormat } from "../../utils/date-time";

export type TextSizePreference = "small" | "default" | "large" | "extra-large";
export type DisplayPreferences = {
  textSize: TextSizePreference;
};
export type PreferenceSaveStatus = "idle" | "saving" | "saved" | "error";

export const defaultDisplayPreferences: DisplayPreferences = {
  textSize: "default",
};

export const textSizeOptions: ReadonlyArray<{ value: TextSizePreference; label: string; description: string }> = [
  { value: "small", label: "Small", description: "Fits more text on screen." },
  { value: "default", label: "Default", description: "TANAW's standard text size." },
  { value: "large", label: "Large", description: "Makes text easier to read." },
  { value: "extra-large", label: "Extra Large", description: "Maximizes text legibility." },
];

/** The root text size each choice gives at the 16px reference size, for previews of the choice. */
export function textSizeRootValue(textSize: TextSizePreference) {
  return `${textSizeScale(textSize) * 16}px`;
}

/** Each choice as a multiplier of the fluid root size, which follows the window (index.css). */
export function textSizeScale(textSize: TextSizePreference) {
  if (textSize === "small") return 0.875;
  if (textSize === "large") return 1.125;
  if (textSize === "extra-large") return 1.25;
  return 1;
}

export function sameDisplayPreferences(left: DisplayPreferences, right: DisplayPreferences) {
  return left.textSize === right.textSize;
}

/** The display part of the account preferences, without the theme stored beside it. */
export function toDisplayPreferences(preferences: { textSize: TextSizePreference }): DisplayPreferences {
  return { textSize: preferences.textSize };
}

export type SystemDisplayPreferences = {
  timeFormat: SystemTimeFormat;
  /** Every system setting the City's IT saved, for readers such as the maintenance notice. */
  settingsValues: Record<string, string | boolean | number>;
  displayPreferences: DisplayPreferences;
  saveStatus: PreferenceSaveStatus;
  updateDisplayPreferences: (patch: Partial<DisplayPreferences>) => void;
  resetDisplayPreferences: () => void;
  retryDisplayPreferencesSave: () => void;
};

export const SystemDisplayPreferencesContext = createContext<SystemDisplayPreferences>({
  timeFormat: "12-hour",
  settingsValues: {},

  displayPreferences: defaultDisplayPreferences,
  saveStatus: "idle",
  updateDisplayPreferences: () => undefined,
  resetDisplayPreferences: () => undefined,
  retryDisplayPreferencesSave: () => undefined,
});

export function useSystemDisplayPreferences() {
  return useContext(SystemDisplayPreferencesContext);
}
