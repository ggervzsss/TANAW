import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, type TextareaHTMLAttributes, type UIEvent } from "react";
import { cn } from "../lib/cn";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** Marks the field invalid (red edge, one short shake). */
  invalid?: boolean;
};

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A multi-line text field that grows with what is written. It starts at `rows` lines, grows a line
 * at a time as the text wraps and shrinks back as text is removed, up to a cap that keeps it inside
 * the window (Controls.css, .tanaw-textarea); past the cap the text scrolls inside it, with a slim
 * scrollbar and soft fades at the edges that have more text past them. There is no drag handle.
 *
 * The field's look (tint, hairline, focus halo, invalid edge) is on a shell around the text, so the
 * scrollbar sits inside the field and the text area's corners are concentric with the shell's.
 * `className` styles the shell (spacing, text size); everything else goes to the <textarea>.
 */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ invalid = false, className, rows = 4, onChange, onScroll, ...props }, ref) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => textareaRef.current as HTMLTextAreaElement, []);
  const resize = useAutoGrow(textareaRef);
  const isInvalid = invalid || props["aria-invalid"] === true || props["aria-invalid"] === "true";

  // A controlled value can change without typing (a draft restored, a form cleared).
  useIsomorphicLayoutEffect(() => resize(), [props.value, resize]);

  return (
    <span className={cn("tanaw-textarea", className)} data-invalid={isInvalid || undefined} data-disabled={props.disabled || undefined}>
      <textarea
        ref={textareaRef}
        rows={rows}
        aria-invalid={isInvalid || undefined}
        className="tanaw-textarea__input"
        onChange={(event) => {
          onChange?.(event);
          resize();
        }}
        onScroll={(event: UIEvent<HTMLTextAreaElement>) => {
          markEdges(event.currentTarget);
          onScroll?.(event);
        }}
        {...props}
      />
    </span>
  );
});

/**
 * Sizes the textarea to its text: it measures the text at the natural height `rows` gives, then
 * eases from the old height to the new one (Controls.css transition), so adding a line grows the
 * field smoothly instead of jumping. It re-measures when the field's width changes, since that
 * re-wraps the text.
 */
function useAutoGrow(textareaRef: React.RefObject<HTMLTextAreaElement | null>) {
  const resize = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea || typeof window === "undefined") return;
    const previous = textarea.style.height;
    const maxHeight = Number.parseFloat(getComputedStyle(textarea).maxHeight) || Number.POSITIVE_INFINITY;
    // Measure at the natural height without the transition, then put the old height back.
    textarea.style.transition = "none";
    textarea.style.height = "auto";
    const natural = textarea.offsetHeight;
    const target = Math.min(Math.max(natural, textarea.scrollHeight), maxHeight);
    textarea.style.height = previous;
    void textarea.offsetHeight;
    textarea.style.transition = "";
    textarea.style.height = `${target}px`;
    textarea.dataset.scrolls = textarea.scrollHeight > target + 1 ? "true" : "false";
    markEdges(textarea);
  }, [textareaRef]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || typeof ResizeObserver === "undefined") return undefined;
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === width) return;
      width = textarea.clientWidth;
      resize();
    });
    observer.observe(textarea);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [resize, textareaRef]);

  return resize;
}

/** Marks which edges have more text past them, for the soft fades (Controls.css). */
function markEdges(textarea: HTMLTextAreaElement) {
  const scrollable = textarea.scrollHeight - textarea.clientHeight > 1;
  textarea.toggleAttribute("data-fade-start", scrollable && textarea.scrollTop > 1);
  textarea.toggleAttribute("data-fade-end", scrollable && textarea.scrollTop + textarea.clientHeight < textarea.scrollHeight - 1);
}
