import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hasCompatibleCameraRuntime, hasCompatibleMlHealth, ML_API_CONTRACT_VERSION } from "../../../electron/ml-service-contract";

const desktopRoot = path.resolve(__dirname, "../../..");

function readDesktopFile(relativePath: string) {
  return readFileSync(path.join(desktopRoot, relativePath), "utf8");
}

describe("ML service compatibility contract", () => {
  it("rejects an incomplete health payload", () => {
    expect(hasCompatibleMlHealth({ status: "ok", running: true })).toBe(false);
  });

  it("rejects a legacy runtime that can emit placeholder video", () => {
    expect(
      hasCompatibleMlHealth({ api_contract_version: 3, tripwire_hot_update: true, max_configured_cameras: 6, max_concurrent_cameras: 2 }),
    ).toBe(false);
  });

  it("rejects a contract 2 service, which lacks the backup pending-upload markers", () => {
    expect(
      hasCompatibleMlHealth({
        api_contract_version: 2,
        live_stream_frames_only: true,
        max_configured_cameras: 6,
        max_concurrent_cameras: 6,
        tripwire_hot_update: true,
      }),
    ).toBe(false);
  });

  it("requires both the contract version and collection runtime shape", () => {
    expect(
      hasCompatibleMlHealth({
        api_contract_version: 3,
        live_stream_frames_only: true,
        max_configured_cameras: 6,
        max_concurrent_cameras: 6,
        tripwire_hot_update: true,
      }),
    ).toBe(true);
    expect(
      hasCompatibleMlHealth({
        api_contract_version: 4,
        live_stream_frames_only: true,
        max_configured_cameras: 6,
        max_concurrent_cameras: 6,
        tripwire_hot_update: true,
      }),
    ).toBe(false);
    expect(
      hasCompatibleMlHealth({
        api_contract_version: 3,
        live_stream_frames_only: true,
        max_concurrent_cameras: 6,
        tripwire_hot_update: true,
      }),
    ).toBe(false);
    expect(hasCompatibleCameraRuntime({ cameras: [], enterprise_occupancy: 0, pending_camera_ids: [] })).toBe(true);
    expect(hasCompatibleCameraRuntime({ cameras: [], enterprise_occupancy: 0 })).toBe(false);
    expect(hasCompatibleCameraRuntime({ cameras: [] })).toBe(false);
  });

  it("matches the ML service and both release verifiers", () => {
    expect(readDesktopFile("ml-service/app/config/api_contract.py")).toMatch(new RegExp(`^API_CONTRACT_VERSION = ${ML_API_CONTRACT_VERSION}$`, "m"));
    expect(readDesktopFile("scripts/verify-ml-runtime.mjs")).toContain(`payload.api_contract_version !== ${ML_API_CONTRACT_VERSION} `);
    expect(readDesktopFile("scripts/verify-installed-application.mjs")).toContain(`assert.equal(health.api_contract_version, ${ML_API_CONTRACT_VERSION});`);
  });
});
