import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CameraFormValues } from "../../../../../../src/features/camera/types/camera";
import type { CameraFormErrors } from "../../../../../../src/features/camera/utils/camera-form-validation";
import { CameraAddModal } from "../../../../../../src/features/camera/components/CameraAddModal";

vi.mock("../../../../../../src/components/ModalPortal", () => ({
  ModalPortal: ({ children }: { children: React.ReactNode }) => children,
}));

describe("CameraAddModal", () => {
  it.each([
    ["dahua", "rtsp://192.168.1.9:554/cam/realmonitor?channel=1&subtype=1"],
    ["tenda", "rtsp://192.168.1.9:554/ch=1?subtype=1"],
    ["tapo", "rtsp://192.168.1.9/stream2"],
  ] as const)("asks only for the IP address and credentials for %s cameras", (cameraBrand, rtsp) => {
    const markup = render(values({ cameraBrand, rtsp, username: "admin", password: "device-password" }), {});
    expect(markup).toContain("Camera IP Address");
    for (const hidden of ["Video Quality", "Standard quality", "RTSP port", "Stream path and query", "RTSP stream address", "Tenda connection profile", "Advanced connection settings"]) {
      expect(markup).not.toContain(hidden);
    }
  });

  it("explains Entry / Exit counting and camera placement without a mode choice", () => {
    const markup = render(values({}), {});
    expect(markup).toContain("Entry and Exit lines");
    expect(markup).toContain("angle the camera toward people");
    expect(markup).not.toContain("Camera Mode");
    expect(markup).not.toContain("Area Type");
  });

  it("shows the full stream address for Custom RTSP", () => {
    const markup = render(values({ cameraBrand: "custom", rtsp: "rtsp://192.168.1.9:8554/live?channel=2" }), {});
    expect(markup).toContain("RTSP stream address");
    expect(markup).toContain("rtsp://192.168.1.9:8554/live?channel=2");
    expect(markup).not.toContain("Tenda connection profile");
  });
  it("opens with the reference information fields and keeps connection setup in a second step", () => {
    const markup = render(values(), {});
    const labels = ["Camera Name", "Camera Brand", "Camera Location (optional)", "Entry and Exit lines"];
    const positions = labels.map((label) => markup.indexOf(label));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
    expect(markup).toContain("Camera Information");
    expect(markup).toContain('hidden="" class="camera-add-connection"');
    expect(markup).toContain('form="camera-add-form"');
  });

  it("keeps IPv4 validation attached to the connection field", () => {
    const markup = render(values({ cameraHost: "999.168.1.9", rtsp: "" }), {});
    expect(markup).toContain("Enter a valid IPv4 address, such as 192.168.1.9.");
    expect(markup).toContain('aria-invalid="true"');
  });

  it("requires camera credentials in the connection step and masks the password", () => {
    const markup = render(values(), { password: "Enter the camera password.", username: "Enter the camera username." });
    expect(markup).toContain("Enter the camera username.");
    expect(markup).toContain("Enter the camera password.");
    expect(markup).toContain('type="password"');
    expect(markup).toContain('aria-required="true"');
  });

  it("shows an existing camera IP conflict alongside the connection field", () => {
    const markup = render(values(), {}, "A camera with this IP address is already configured for this Enterprise.");
    expect(markup).toContain("A camera with this IP address is already configured");
    expect(markup).toContain('aria-describedby="camera-ip-host-error"');
  });

  it("shows camera connection failures without exposing the generated URL", () => {
    const markup = render(values({ username: "camera-user", password: "device pass" }), {
      rtsp: "Unable to connect to this camera. Check its address and credentials.",
    });

    expect(markup).toContain("Unable to connect to this camera");
    expect(markup).not.toContain("rtsp://");
  });

  it("shows a refused login under the password and marks both credentials invalid, leaving the IP address alone", () => {
    const markup = render(values({ cameraHost: "192.168.1.9", username: "admin", password: "wrong" }), { credentials: "The camera refused this username or password." });
    const passwordError = markup.indexOf('id="camera-password-error"');
    expect(passwordError).toBeGreaterThan(markup.indexOf('id="camera-password"'));
    expect(markup.slice(passwordError)).toContain("The camera refused this username or password.");
    expect(markup).toMatch(/id="camera-username"[^>]*aria-invalid="true"/);
    expect(markup).toMatch(/id="camera-password"[^>]*aria-invalid="true"/);
    expect(markup).toMatch(/id="camera-ip-host"[^>]*aria-invalid="false"/);
    expect(markup).not.toContain("camera-ip-host-error");
  });

  it("shows a failure that is no single field's fault as a form-level alert", () => {
    const markup = render(values({ cameraHost: "192.168.1.9" }), { connection: "The camera could not be reached. Check its IP address, username, and password." });
    expect(markup).toMatch(/class="camera-settings-error camera-add-connection-error" role="alert" tabindex="-1">The camera could not be reached/);
    expect(markup).toMatch(/id="camera-ip-host"[^>]*aria-invalid="false"/);
    expect(markup).not.toContain('aria-invalid="true"');
  });
});

function render(newCam: CameraFormValues, errors: CameraFormErrors, duplicateIpError?: string) {
  return renderToStaticMarkup(
    <CameraAddModal newCam={newCam} errors={errors} duplicateIpError={duplicateIpError} isValidating={false} onChange={() => undefined} onClose={() => undefined} onSubmit={() => undefined} />,
  );
}

function values(overrides: Partial<CameraFormValues> = {}): CameraFormValues {
  return {
    cameraHost: "192.168.1.9",
    name: "Tapo C310",
    password: "",
    rtsp: "rtsp://192.168.1.9/stream2",
    username: "",
    zone: "Main Lobby",
    ...overrides,
  };
}
