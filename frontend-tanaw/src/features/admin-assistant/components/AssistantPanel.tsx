import { useQuery } from "@tanstack/react-query";
import { MessagesSquare, RotateCcw, SendHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SegmentedControl } from "@/shared/ui-kit";
import { useMediaQuery } from "@/shared/ui-kit/lib/media";
import { questionContext } from "../model/assistantLinks";
import { ASSISTANT_LAUNCHER_ID, ASSISTANT_PANEL_ID, useAssistantStore, type AssistantLanguage } from "../model/assistantStore";
import { askAssistant, assistantSuggestionsQueryKey, fetchAssistantSuggestions } from "../services/assistantService";
import { AssistantReplyView } from "./AssistantReplyView";
import "../admin-assistant.css";

const LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "en", label: "English" },
  { value: "tl", label: "Tagalog" },
];

const FALLBACK_SUGGESTIONS = { en: ["How many people are inside right now?", "Are there any active alerts?"], tl: ["Ilan ang tao sa loob ngayon?", "May babala ba ngayon?"] };

/**
 * TANAW Insights for the Admin: a panel docked at the right edge, opened from the topbar on every
 * Admin page. It answers questions about San Pedro's establishments from TANAW's own records; on the
 * Dashboard, Enterprise Reports and an establishment's page, questions follow what that page shows.
 */
export function AssistantPanel() {
  const open = useAssistantStore((state) => state.open);
  const reset = useAssistantStore((state) => state.reset);
  // Leaving the Admin portal (signing out) ends the conversation.
  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);
  return <AnimatePresence>{open && <AssistantSheet key="panel" />}</AnimatePresence>;
}

function AssistantSheet() {
  const setOpen = useAssistantStore((state) => state.setOpen);
  const language = useAssistantStore((state) => state.language);
  const setLanguage = useAssistantStore((state) => state.setLanguage);
  const turns = useAssistantStore((state) => state.turns);
  const ask = useAssistantStore((state) => state.ask);
  const settle = useAssistantStore((state) => state.settle);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery("(width < 40rem)");
  const suggestionsQuery = useQuery({ queryKey: assistantSuggestionsQueryKey, queryFn: fetchAssistantSuggestions, staleTime: Infinity });
  const suggestions = (suggestionsQuery.data ?? FALLBACK_SUGGESTIONS)[language === "tl" ? "tl" : "en"];
  const pending = turns.some((turn) => turn.status === "pending");
  const lastTurn = turns.at(-1);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Each new question and answer scrolls into view.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns]);

  const close = () => {
    setOpen(false);
    document.getElementById(ASSISTANT_LAUNCHER_ID)?.focus();
  };

  const send = async (question: string) => {
    const text = question.trim();
    if (!text || pending) return;
    setDraft("");
    const id = ask(text);
    const { context } = useAssistantStore.getState();
    try {
      const reply = await askAssistant({ question: text, language, context: questionContext(context) });
      settle(id, { reply });
    } catch {
      settle(id, { failed: true });
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  };

  // On a phone the panel covers the page, so it steps aside when an answer opens a page.
  const onNavigate = () => {
    if (phone) setOpen(false);
  };

  const showSuggestions = !pending && (turns.length === 0 || lastTurn?.status === "failed" || (lastTurn?.reply?.suggestions?.length ?? 0) > 0);

  return (
    <motion.aside
      id={ASSISTANT_PANEL_ID}
      aria-label="TANAW Insights"
      className="tanaw-insights"
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
      onKeyDown={onKeyDown}
    >
      <header className="tanaw-insights__header">
        <span className="tanaw-insights__mark" aria-hidden="true">
          <MessagesSquare size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="tanaw-insights__title">TANAW Insights</h2>
          <p className="tanaw-insights__subtitle">Answers from TANAW's records across San Pedro</p>
        </div>
        <button type="button" className="tanaw-insights__icon-button" aria-label="Close TANAW Insights" onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="tanaw-insights__language">
        <span aria-hidden="true">Reply in</span>
        <SegmentedControl options={LANGUAGE_OPTIONS} value={language} onChange={(value) => setLanguage(value as AssistantLanguage)} ariaLabel="Reply in" size="sm" />
      </div>

      <div ref={logRef} role="log" aria-live="polite" aria-busy={pending} aria-label="Conversation" className="tanaw-insights__log">
        {turns.length === 0 && (
          <div className="tanaw-insights__welcome">
            <p className="tanaw-insights__text">Ask about visitors, live occupancy, alerts, cameras, monthly reports or requests, in English or Tagalog.</p>
            <p className="tanaw-insights__basis">On the Dashboard, Enterprise Reports and an establishment's page, questions follow what the page shows.</p>
          </div>
        )}
        {turns.map((turn) => (
          <div key={turn.id} className="tanaw-insights__turn">
            <p className="tanaw-insights__question">{turn.question}</p>
            {turn.status === "pending" && <p className="tanaw-insights__pending">Checking TANAW's records…</p>}
            {turn.status === "failed" && (
              <div className="tanaw-insights__answer tanaw-insights__answer--failed">
                <p className="tanaw-insights__text">TANAW Insights could not answer just now.</p>
                <button type="button" className="tanaw-insights__retry" onClick={() => void send(turn.question)} disabled={pending}>
                  <RotateCcw size={15} aria-hidden="true" />
                  Ask again
                </button>
              </div>
            )}
            {turn.reply && <AssistantReplyView reply={turn.reply} onNavigate={onNavigate} />}
          </div>
        ))}
        {showSuggestions && (
          <div className="tanaw-insights__suggestions">
            <p className="tanaw-insights__try">Try asking</p>
            {suggestions.map((suggestion) => (
              <button key={suggestion} type="button" className="tanaw-insights__suggestion" onClick={() => void send(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>

      <form className="tanaw-insights__composer" onSubmit={onSubmit}>
        <label htmlFor="tanaw-insights-question" className="sr-only">
          Ask TANAW Insights
        </label>
        <input
          ref={inputRef}
          id="tanaw-insights-question"
          className="tanaw-insights__input"
          value={draft}
          maxLength={500}
          autoComplete="off"
          placeholder="Ask about San Pedro's establishments…"
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="tanaw-insights__send" aria-label="Send question" disabled={pending || draft.trim() === ""}>
          <SendHorizontal size={18} aria-hidden="true" />
        </button>
      </form>
    </motion.aside>
  );
}
