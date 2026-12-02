import { create } from "zustand";
import type { ApiAssistantContext, ApiAssistantReply } from "@/contracts/api";

export type AssistantLanguage = "auto" | "en" | "tl";

/** One turn of the conversation: the Admin's question and, once it arrives, TANAW's answer. */
export type AssistantTurn = {
  id: number;
  question: string;
  status: "pending" | "answered" | "failed";
  reply?: ApiAssistantReply;
};

type AssistantState = {
  /** Whether the TANAW Insights panel is open. Its launcher is in the topbar on every Admin page. */
  open: boolean;
  /** What the page on screen shows, so questions that name no period or place follow it. */
  context: ApiAssistantContext | null;
  language: AssistantLanguage;
  turns: AssistantTurn[];
  setOpen: (open: boolean) => void;
  toggle: () => void;
  setContext: (context: ApiAssistantContext | null) => void;
  setLanguage: (language: AssistantLanguage) => void;
  ask: (question: string) => number;
  settle: (id: number, result: { reply: ApiAssistantReply } | { failed: true }) => void;
  reset: () => void;
};

let nextTurnId = 1;

const initialState = { open: false, context: null, language: "auto" as AssistantLanguage, turns: [] as AssistantTurn[] };

/** Shared by the topbar launcher, the panel and the pages that tell it what they show. */
export const useAssistantStore = create<AssistantState>()((set) => ({
  ...initialState,
  setOpen: (open) => set({ open }),
  toggle: () => set((state) => ({ open: !state.open })),
  setContext: (context) => set({ context }),
  setLanguage: (language) => set({ language }),
  ask: (question) => {
    const id = nextTurnId++;
    set((state) => ({ turns: [...state.turns, { id, question, status: "pending" }] }));
    return id;
  },
  settle: (id, result) =>
    set((state) => ({
      turns: state.turns.map((turn) => (turn.id !== id ? turn : "reply" in result ? { ...turn, status: "answered", reply: result.reply } : { ...turn, status: "failed" })),
    })),
  reset: () => set(initialState),
}));

/** The topbar launcher; the panel returns focus here when it closes. */
export const ASSISTANT_LAUNCHER_ID = "tanaw-insights-launcher";
export const ASSISTANT_PANEL_ID = "tanaw-insights-panel";
