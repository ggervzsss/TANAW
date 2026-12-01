import { describe, expect, it } from "vitest";
import { getUserFacingIssueMessage } from "../../../../../../src/features/toasts/services/persistent-issue";

describe("getUserFacingIssueMessage", () => {
  it("drops Electron's remote-method wrapper and keeps the message itself", () => {
    expect(getUserFacingIssueMessage("Error invoking remote method 'camera-credentials:request': Error: Camera credentials are required.")).toBe(
      "Camera credentials are required.",
    );
    expect(getUserFacingIssueMessage("Error invoking remote method 'ml:start': TypeError: Port is busy")).toBe("Port is busy");
  });

  it("still maps the known service problems after unwrapping them", () => {
    expect(getUserFacingIssueMessage("Error invoking remote method 'ml:health': Error: Request timed out")).toBe(
      "The local camera service is taking longer than expected. TANAW will keep checking automatically.",
    );
  });

  it("leaves ordinary messages as they are", () => {
    expect(getUserFacingIssueMessage("  The camera did not answer.  ")).toBe("The camera did not answer.");
  });
});
