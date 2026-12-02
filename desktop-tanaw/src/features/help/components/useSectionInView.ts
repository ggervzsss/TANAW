import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { activeOutlineIndex, type OutlineView } from "../model/help-outline";

/** The app's page area when it scrolls, otherwise the window. */
function scrollView(scroller: HTMLElement | null): OutlineView {
  if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) {
    const top = scroller.getBoundingClientRect().top;
    return { top, bottom: top + scroller.clientHeight, scrolled: scroller.scrollTop, remaining: scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop };
  }
  const root = document.documentElement;
  return { top: 0, bottom: window.innerHeight, scrolled: window.scrollY, remaining: root.scrollHeight - window.innerHeight - window.scrollY };
}

/** A heading's top in viewport pixels, or null while it has no layout. */
function headingTop(id: string) {
  const element = document.getElementById(id);
  if (!element || element.getClientRects().length === 0) return null;
  return element.getBoundingClientRect().top;
}

/**
 * The section being read, for "On this page" (the rule is in help-outline.ts). A section chosen in
 * the list is current at once and stays current until the reader scrolls by hand again, so the
 * sections passed on the way never flash and a short section near the end is not overruled.
 */
export function useSectionInView(headingIds: readonly string[], key: string, scrollerRef: RefObject<HTMLElement | null>) {
  const [current, setCurrent] = useState(0);
  const held = useRef(false);

  const choose = useCallback((index: number) => {
    held.current = true;
    setCurrent(index);
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (held.current) return;
      const index = activeOutlineIndex(headingIds.map(headingTop), scrollView(scroller));
      if (index >= 0) setCurrent(index);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    // A wheel turn, a swipe or a scrolling key hands the list back to the scroll position.
    const release = () => {
      held.current = false;
      schedule();
    };
    const onKey = (event: KeyboardEvent) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) release();
    };
    const targets: (Window | HTMLElement)[] = scroller ? [window, scroller] : [window];
    for (const target of targets) target.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", schedule);
    held.current = false;
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      for (const target of targets) target.removeEventListener("scroll", schedule);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", schedule);
    };
    // The headings only change with the article, which `key` names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return [current, choose] as const;
}
