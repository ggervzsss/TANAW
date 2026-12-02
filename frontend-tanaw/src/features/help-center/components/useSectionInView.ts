import { useCallback, useEffect, useRef, useState } from "react";
import { activeOutlineIndex, type OutlineView } from "../model/helpOutline";

const pixels = (value: string) => {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : 0;
};

/** The page area when it scrolls (wide windows), otherwise the window under the sticky topbar. */
function scrollView(pageScroller: HTMLElement | null): OutlineView {
  if (pageScroller) {
    const style = getComputedStyle(pageScroller);
    if ((style.overflowY === "auto" || style.overflowY === "scroll") && pageScroller.scrollHeight > pageScroller.clientHeight + 1) {
      const top = pageScroller.getBoundingClientRect().top;
      return {
        top,
        bottom: top + pageScroller.clientHeight,
        scrolled: pageScroller.scrollTop,
        remaining: pageScroller.scrollHeight - pageScroller.clientHeight - pageScroller.scrollTop,
      };
    }
  }
  const root = document.documentElement;
  const rootStyle = getComputedStyle(root);
  const topbar = (pixels(rootStyle.getPropertyValue("--tanaw-topbar-height")) || 4.25) * (pixels(rootStyle.fontSize) || 16);
  return { top: topbar, bottom: window.innerHeight, scrolled: window.scrollY, remaining: root.scrollHeight - window.innerHeight - window.scrollY };
}

/** A heading's top in viewport pixels, or null while it has no layout. */
function headingTop(id: string) {
  const element = document.getElementById(id);
  if (!element || element.getClientRects().length === 0) return null;
  return element.getBoundingClientRect().top;
}

/**
 * The section being read, for "On this page" (the rule is in helpOutline.ts). A section chosen in
 * the list is current at once and stays current until the reader scrolls by hand again, so the
 * sections passed on the way never flash and a short section near the end is not overruled.
 */
export function useSectionInView(headingIds: readonly string[], key: string) {
  const [current, setCurrent] = useState(0);
  const held = useRef(false);

  const choose = useCallback((index: number) => {
    held.current = true;
    setCurrent(index);
  }, []);

  useEffect(() => {
    const pageScroller = document.querySelector<HTMLElement>("[data-page-scroller]");
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (held.current) return;
      const index = activeOutlineIndex(headingIds.map(headingTop), scrollView(pageScroller));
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
    const targets: (Window | HTMLElement)[] = pageScroller ? [window, pageScroller] : [window];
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
