import { afterEach, describe, expect, it } from "vitest";
import type { ApiAssistantReply } from "@/contracts/api";
import { assistantActionPath, questionContext, sameContext } from "@/features/admin-assistant/model/assistantLinks";
import { useAssistantStore } from "@/features/admin-assistant/model/assistantStore";

const reply: ApiAssistantReply = { intent: "greeting", language: "en", text: "Hello!" };

describe("TANAW Insights links", () => {
  it("opens the Admin page each answer points to", () => {
    expect(assistantActionPath({ label: "Open", target: "dashboard" })).toBe("/admin/dashboard");
    expect(assistantActionPath({ label: "Open", target: "requests" })).toBe("/admin/requests");
    expect(assistantActionPath({ label: "Open", target: "enterprise", enterpriseId: "ENT 001" })).toBe("/admin/enterprises/ENT%20001");
    expect(assistantActionPath({ label: "Open", target: "reports", month: "2026-11" })).toBe("/admin/reports?month=November&year=2026");
    expect(assistantActionPath({ label: "Open", target: "reports" })).toBe("/admin/reports");
  });

  it("sends the page's context, or says the page is another one", () => {
    expect(questionContext(null)).toEqual({ page: "other" });
    expect(questionContext({ page: "reports", month: "2026-11" })).toEqual({ page: "reports", month: "2026-11" });
  });

  it("compares contexts by what they describe", () => {
    expect(sameContext({ page: "dashboard", start: "2026-11-01", end: "2026-11-30" }, { page: "dashboard", start: "2026-11-01", end: "2026-11-30" })).toBe(true);
    expect(sameContext({ page: "dashboard", start: "2026-11-01", end: "2026-11-30" }, { page: "dashboard", start: "2026-11-02", end: "2026-11-30" })).toBe(false);
    expect(sameContext(null, { page: "other" })).toBe(false);
  });
});

describe("TANAW Insights conversation", () => {
  afterEach(() => useAssistantStore.getState().reset());

  it("keeps each question with its answer or failure, in order", () => {
    const { ask, settle } = useAssistantStore.getState();
    const first = ask("hello");
    const second = ask("alerts?");
    expect(useAssistantStore.getState().turns.map((turn) => turn.status)).toEqual(["pending", "pending"]);
    settle(second, { failed: true });
    settle(first, { reply });
    const turns = useAssistantStore.getState().turns;
    expect(turns.map((turn) => [turn.question, turn.status])).toEqual([
      ["hello", "answered"],
      ["alerts?", "failed"],
    ]);
    expect(turns[0].reply).toEqual(reply);
  });

  it("opens, closes and forgets everything on reset", () => {
    const store = useAssistantStore.getState();
    store.toggle();
    store.setLanguage("tl");
    store.setContext({ page: "dashboard", start: "2026-12-02", end: "2026-12-02" });
    store.ask("Ilan ang tao?");
    expect(useAssistantStore.getState().open).toBe(true);
    store.reset();
    const state = useAssistantStore.getState();
    expect([state.open, state.language, state.context, state.turns]).toEqual([false, "auto", null, []]);
  });
});
