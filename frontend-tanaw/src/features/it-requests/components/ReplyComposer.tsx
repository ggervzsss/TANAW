import { Check, Send } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Request } from "@/shared/services/requests";
import { Button, Textarea, cn } from "@/shared/ui-kit";
import { useMediaQuery } from "@/shared/ui-kit/lib/media";
import { useScrollFade } from "@/shared/ui-kit/lib/scroll-fade";
import { quickReplies, replyHint, requestActions, senderName } from "../model";

const MAX_REPLY_LENGTH = 2000;

type ReplyComposerProps = {
  request: Request;
  draft: string;
  onDraftChange: (value: string) => void;
  /** Which action is running, if any. */
  pending: string | null;
  onSend: (resolve: boolean) => void;
};

/**
 * "Reply to Nora": quick replies, the reply field, Send reply and Send and mark resolved.
 *
 * Where the reply box docks over the request (980px and narrower), it rests as one field that says
 * who the reply goes to, so the request keeps the screen. Tapping it focuses the real field (the
 * keyboard opens on the same tap) and the box opens out: the quick replies, a taller field and the
 * send buttons. It folds back once a tap lands outside it, Tab leaves it or Escape is pressed, as
 * long as nothing is written; a draft keeps it open.
 */
export function ReplyComposer({ request, draft, onDraftChange, pending, onSend }: ReplyComposerProps) {
  const headingId = useId();
  const quickLabelId = useId();
  const fieldId = useId();
  const hintId = useId();
  const actions = requestActions(request);
  const dockRef = useRef<HTMLElement | null>(null);
  // On phones the quick replies scroll sideways; the edge with more of them past it fades out.
  const quickRef = useRef<HTMLDivElement | null>(null);
  useScrollFade(quickRef, draft, '[aria-pressed="true"]');
  const dockHeight = useDockedHeight(dockRef, actions.canReply);
  const empty = draft.trim() === "";
  const busy = pending !== null;
  const docked = useMediaQuery("(max-width: 980px)");
  const [engaged, setEngaged] = useState(false);
  const open = !docked || engaged || !empty;

  // A tap outside folds the box back (iOS moves no focus on a tap, so blur alone cannot tell).
  useEffect(() => {
    if (!docked || !engaged) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setEngaged(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [docked, engaged]);

  if (!actions.canReply) {
    return (
      <section aria-labelledby={headingId} className="mt-4 border-t border-(--tanaw-border-soft) pt-5">
        <h3 id={headingId} className="text-(length:--tanaw-fs-lead,1.0625rem) font-[650]">
          Reply to {senderName(request)}
        </h3>
        <p className="mt-1 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
          {actions.canReopen ? "This request is resolved. Reopen it to reply." : "This change is decided, so the conversation is closed."}
        </p>
      </section>
    );
  }

  const send = (resolve: boolean) => {
    if (empty || busy) return;
    onSend(resolve);
  };

  return (
    // On narrow screens the reply stays docked at the bottom while the request scrolls under it.
    <>
      <section
        ref={dockRef}
        aria-labelledby={headingId}
        data-open={open || undefined}
        className="it-requests__composer mt-4 border-t border-(--tanaw-border-soft) pt-5"
        onFocus={() => setEngaged(true)}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && !event.currentTarget.contains(next)) setEngaged(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !docked || !empty) return;
          (event.target as HTMLElement).blur();
          setEngaged(false);
        }}
      >
        <h3 id={headingId} className="it-requests__composer-title text-(length:--tanaw-fs-lead,1.0625rem) font-[650] max-[980px]:text-(length:--tanaw-fs-meta,0.875rem)">
          Reply to {senderName(request)}
        </h3>
        <p id={hintId} className="mt-1 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary) max-[980px]:sr-only">
          {replyHint(request)}
        </p>

        <p id={quickLabelId} className="mt-3 text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-secondary) max-[980px]:sr-only">
          Quick replies
        </p>
        <div ref={quickRef} role="group" aria-labelledby={quickLabelId} className="it-requests__quick tanaw-scroll-x mt-1.5 flex flex-wrap gap-2">
          {quickReplies(request).map((reply) => {
            const pressed = draft === reply.text;
            return (
              <button
                key={reply.label}
                type="button"
                aria-pressed={pressed}
                onClick={() => onDraftChange(reply.text)}
                className={cn(
                  "group rounded-tanaw-md ease-tanaw-out inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-(length:--tanaw-fs-body,1rem) font-medium whitespace-nowrap transition-[background-color,color,translate,scale] duration-200 hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) active:translate-y-0 active:scale-[0.97] motion-reduce:transition-colors motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 pointer-coarse:min-h-11",
                  pressed ? "bg-(--tanaw-selected-bg) font-semibold text-(--tanaw-accent-ink)" : "bg-(--tanaw-control-bg) text-(--tanaw-text) hover:bg-(--tanaw-control-bg-hover)",
                )}
              >
                {pressed && <Check size={14} strokeWidth={2.6} aria-hidden="true" className="tanaw-pop-in -ml-0.5" />}
                {reply.label}
              </button>
            );
          })}
        </div>

        <label htmlFor={fieldId} className="mt-4 block text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-secondary) max-[980px]:sr-only">
          Your reply
        </label>
        <Textarea
          id={fieldId}
          value={draft}
          rows={3}
          maxLength={MAX_REPLY_LENGTH}
          placeholder={open ? "Write what you found or what they should do next." : `Reply to ${senderName(request)}`}
          aria-describedby={hintId}
          onChange={(event) => onDraftChange(event.target.value)}
          className="mt-1.5 max-[980px]:mt-2.5 max-[980px]:text-(length:--tanaw-fs-body,1rem)"
        />
        <div className="it-requests__send mt-2.5 flex flex-wrap items-center gap-3 max-sm:gap-2 max-sm:*:flex-auto">
          <Button
            variant="primary"
            size="lg"
            leadingIcon={<Send size={16} aria-hidden="true" />}
            aria-disabled={empty || busy || undefined}
            loading={pending === "reply"}
            onClick={() => send(false)}
            className={cn("h-11 max-sm:px-3.5", (empty || busy) && "cursor-default opacity-50 hover:bg-(--tanaw-action) active:translate-y-0")}
          >
            Send reply
          </Button>
          {actions.canResolve && (
            <Button
              variant="secondary"
              size="lg"
              aria-disabled={empty || busy || undefined}
              onClick={() => send(true)}
              className={cn("h-11 max-sm:px-3.5", (empty || busy) && "cursor-default opacity-50 hover:bg-(--tanaw-control-bg) active:translate-y-0")}
            >
              {/* Phones say it shorter, so both send buttons fit on one row of the docked box. */}
              <span className="max-sm:hidden">Send and mark resolved</span>
              <span className="sm:hidden">Send and resolve</span>
            </Button>
          )}
        </div>
      </section>
      {/* Keeps the end of the request clear of the docked reply box. */}
      <div aria-hidden="true" className="min-[981px]:hidden" style={{ height: dockHeight }} />
    </>
  );
}

/** The height of the reply box while it is docked over the page (narrow screens), else 0. */
function useDockedHeight(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!active || !element || typeof ResizeObserver === "undefined") return undefined;
    const measure = () => setHeight(getComputedStyle(element).position === "fixed" ? element.offsetHeight : 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active, ref]);
  return height;
}
