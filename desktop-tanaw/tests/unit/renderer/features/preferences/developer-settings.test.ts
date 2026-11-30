import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEVELOPER_SETTINGS_STORAGE_KEY,
  parseDeveloperSettings,
  readDeveloperSettings,
  updateDeveloperSettings,
} from "../../../../../src/features/preferences/developer-settings";

describe("developer settings", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts off and ignores malformed values", () => {
    expect(parseDeveloperSettings(null)).toEqual({ detectionLabels: false });
    expect(parseDeveloperSettings("{not json")).toEqual({ detectionLabels: false });
    expect(parseDeveloperSettings('{"detectionLabels":"yes","demographics":true}')).toEqual({ detectionLabels: false });
  });

  it("preserves detection details and drops obsolete preferences on write", () => {
    const values = new Map([[DEVELOPER_SETTINGS_STORAGE_KEY, '{"detectionLabels":true,"demographics":true,"sampleDashboard":true}']]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) });
    expect(readDeveloperSettings()).toEqual({ detectionLabels: true });
    updateDeveloperSettings({ detectionLabels: false });
    expect(JSON.parse(values.get(DEVELOPER_SETTINGS_STORAGE_KEY)!)).toEqual({ detectionLabels: false });
    expect(readDeveloperSettings()).toEqual({ detectionLabels: false });
  });
});
