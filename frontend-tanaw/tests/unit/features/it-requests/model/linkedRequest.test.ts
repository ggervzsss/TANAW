import { describe, expect, it } from "vitest";
import { linkedRequestToFetch, resolveSelectedRequest } from "../../../../../src/features/it-requests/model";
import type { Request } from "../../../../../src/shared/services/requests";

function request(overrides: Partial<Request> = {}): Request {
  return {
    id: "r1",
    code: "REQ-000001",
    group: "Desktop app or camera problem",
    title: "Entrance camera keeps disconnecting",
    description: "The entrance camera drops off every few minutes.",
    status: "In Progress",
    enterpriseId: "ENT-1",
    enterpriseName: "Balon ni Lolo Uweng",
    requesterName: "Jose Ramos",
    requesterEmail: null,
    affectedArea: null,
    camera: null,
    attachments: [],
    accountChange: null,
    handledBy: null,
    handledAt: null,
    closedAt: null,
    unread: false,
    updated: false,
    seenByIt: false,
    createdAt: "2026-11-23T05:40:00Z",
    updatedAt: "2026-11-23T05:40:00Z",
    ...overrides,
  };
}

const params = (query: string) => new URLSearchParams(query);
// The list holds only the newest requests; "old" is one past them.
const list = [request({ id: "newest", code: "REQ-000300" }), request({ id: "second", code: "REQ-000299" })];
const old = request({ id: "old", code: "REQ-000012", unread: true });

describe("linked request outside the newest 200", () => {
  it("fetches the linked request by its ID while the list loads", () => {
    expect(linkedRequestToFetch([], params("request=old"), false)).toBe("old");
    expect(linkedRequestToFetch([], params("request=newest"), false)).toBe("newest");
  });

  it("stops fetching it on its own once the loaded list holds it", () => {
    expect(linkedRequestToFetch(list, params("request=newest"), true)).toBeNull();
    expect(linkedRequestToFetch(list, params("request=REQ-000299"), true)).toBeNull();
  });

  it("keeps fetching a request the loaded list does not hold", () => {
    expect(linkedRequestToFetch(list, params("request=old"), true)).toBe("old");
  });

  it("fetches nothing with no request open", () => {
    expect(linkedRequestToFetch(list, params("status=all"), true)).toBeNull();
    expect(linkedRequestToFetch(list, params("request="), false)).toBeNull();
  });

  it("opens the list's copy first, then the linked request", () => {
    const listCopy = list[0];
    expect(resolveSelectedRequest(list, params("request=newest"), request({ id: "newest", unread: true }))).toBe(listCopy);
    expect(resolveSelectedRequest(list, params("request=old"), old)).toBe(old);
    expect(resolveSelectedRequest(list, params("request=REQ-000012"), old)).toBe(old);
    // Before the list arrives, the linked request opens on its own.
    expect(resolveSelectedRequest([], params("request=old"), old)).toBe(old);
  });

  it("never opens a linked request the address no longer names", () => {
    expect(resolveSelectedRequest(list, params("request=other"), old)).toBeNull();
    expect(resolveSelectedRequest(list, params(""), old)).toBeNull();
    expect(resolveSelectedRequest(list, params("request=old"), null)).toBeNull();
    expect(resolveSelectedRequest(list, params("request=old"), undefined)).toBeNull();
  });
});
