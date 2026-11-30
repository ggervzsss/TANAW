import { describe, expect, it } from "vitest";
import type { MlDetectionTrack } from "../../../../../../src/features/camera/services/ml-service.types";
import { trackLabelLines } from "../../../../../../src/features/camera/model/track-labels";

const off = { detectionLabels: false, sampleDashboard: false };

function track(changes: Partial<MlDetectionTrack> = {}): MlDetectionTrack {
  return {
    track_id: 4,
    source_track_id: 4,
    bbox: [0, 0, 10, 20],
    confidence: 0.874,
    centroid: [5, 10],
    direction: null,
    visitor_id: null,
    is_unique_entry: null,
    reid_score: null,
    reid_decision: null,
    identity_confidence: null,
    inside_roi: true,
    counting_eligible: true,
    identity_state: null,
    identity_score: null,
    identity_source: null,
    counting_debug: null,
    ...changes,
  };
}

describe("person box labels", () => {
  it("shows a plain box unless developer settings are on", () => {
    expect(trackLabelLines(track(), { analysisMode: "open_space", inMonitoredArea: true, developer: off })).toEqual([]);
  });

  it("labels the exact person with tracker number, state and confidence", () => {
    const developer = { ...off, detectionLabels: true };
    expect(trackLabelLines(track(), { analysisMode: "open_space", inMonitoredArea: true, developer })).toEqual(["#4 · In monitored area · 87%"]);
    expect(trackLabelLines(track({ source_track_id: 9 }), { analysisMode: "open_space", inMonitoredArea: false, developer })).toEqual(["#4 (src 9) · Observing · 87%"]);
    expect(trackLabelLines(track({ direction: "entry" }), { analysisMode: "entrance_exit", inMonitoredArea: false, developer })).toEqual(["#4 · Entry · 87%"]);
    expect(trackLabelLines(track({ track_id: -2 }), { analysisMode: "entrance_exit", inMonitoredArea: false, developer })[0]).toMatch(/^Unconfirmed · Tracking/);
  });

  it.each(["entrance_exit", "open_space"] as const)("shows no sex text on %s tracks even with obsolete input", (analysisMode) => {
    const developer = { detectionLabels: true, sampleDashboard: false, demographics: true };
    const obsoleteTrack = {
      ...track(),
      sex_estimate: { female_probability: 0.28, evidence_weight: 2.34, model: "synthetic" },
    };
    const lines = trackLabelLines(obsoleteTrack, { analysisMode, inMonitoredArea: true, developer });
    expect(lines).toHaveLength(1);
    expect(lines.join(" ")).not.toMatch(/male|female|sex|evidence/i);
  });
});
