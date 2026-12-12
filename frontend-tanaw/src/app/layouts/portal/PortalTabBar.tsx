import { Menu } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { animate, motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { LensGlassFilter, LiquidGlassFilter } from "@/shared/ui-kit/components/LiquidGlass";
import { TABBAR_GLASS_FILTER_ID, TABBAR_LENS_FILTER_ID, lensSlices, useLiquidGlass, usePlainGlass } from "@/shared/ui-kit/lib/liquidGlassMap";
import { prefersReducedMotion } from "@/shared/ui-kit/lib/motion";
import { hasSettingsDraft } from "@/shared/ui-kit/lib/settingsDraft";
import { rolePortalLabel } from "@/shared/constants/roleLabels";
import type { UserRole } from "@/shared/types/role.types";
import type { NavigationBadge, NavigationItem } from "./navigation";
import { matchesItem, routeIntentHandlers } from "./navigationRoutes";
import "./portal-tab-bar.css";

type PortalTabBarProps = {
  role: UserRole;
  items: NavigationItem[];
  pathname: string;
  badges?: Partial<Record<string, NavigationBadge>>;
  menuOpen: boolean;
  /** The id of the menu the Menu tab opens. */
  menuId: string;
  onMenu: () => void;
};

/** A count over a tab's icon; screen readers hear its own label instead of the digits. */
function TabBadge({ badge }: { badge?: NavigationBadge }) {
  if (!badge || badge.count < 1) return null;
  return (
    <>
      <span aria-hidden="true" className="tanaw-tabbar__badge">
        {badge.count > 99 ? "99+" : badge.count}
      </span>
      <span className="sr-only">, {badge.label}</span>
    </>
  );
}

/**
 * Whether every tab's label fits on one row. When five tabs share a narrow phone (or a larger text
 * size), only the current tab keeps its label and the rest show their icons, as native tab bars
 * do; every tab keeps its name for screen readers. Labels stay laid out while hidden, so their
 * natural widths can be read without the bar flickering between the two layouts.
 */
function useLabelsFit(listRef: RefObject<HTMLUListElement | null>, count: number) {
  const [fit, setFit] = useState(true);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    const measure = () => {
      const tabs = Array.from(list.querySelectorAll<HTMLElement>("[data-tabbar-tab]"));
      const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
      const needed = tabs.reduce((sum, tab) => {
        const label = tab.querySelector<HTMLElement>("[data-tabbar-label]");
        const icon = tab.querySelector<HTMLElement>("[data-tabbar-icon]");
        return sum + Math.max(label?.scrollWidth ?? 0, icon?.offsetWidth ?? 0) + 12;
      }, gap * Math.max(0, tabs.length - 1));
      setFit(needed <= list.clientWidth);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(list);
    void document.fonts?.ready.then(measure);
    return () => observer?.disconnect();
  }, [listRef, count]);
  return fit;
}

/*
 * The lens's motion. Its two ends ride separate springs: the end facing the way it travels is quick
 * and the other a beat slower, so the droplet stretches as it sets off and gathers itself as it
 * lands, one continuous shape rather than a box sliding over. Every spring is critically damped or
 * a touch over, so nothing bounces, and each new target starts from the lens's current position and
 * speed, so a second tap mid-glide simply bends its path.
 */
const LEAD = { type: "spring", stiffness: 620, damping: 48, mass: 0.7 } as const;
const TRAIL = { type: "spring", stiffness: 340, damping: 36, mass: 0.8 } as const;
/** Under a finger: stiff enough to keep up with it, damped enough not to shiver. */
const FOLLOW = { type: "spring", stiffness: 900, damping: 60, mass: 0.6 } as const;
/** The lens swells while a finger is on the bar and settles back when it lifts. */
const LIFT = { stiffness: 520, damping: 38, mass: 0.7 };
/** How much the lens swells under a finger. */
const LIFT_SCALE = 0.1;

/**
 * The capsule's optics (lib/liquidGlassMap.ts, components/LiquidGlass.tsx GlassOptics): what passes
 * its rim is bent up to 18px and split into colour, sharp, while its middle is only softened enough
 * for the labels to read, and the thick edge catches a little light.
 */
const BAR_REFRACTION = 36;
const BAR_DISPERSION = 4;
const BAR_OPTICS = { frost: 3.5, rimReach: 2.6, rimLight: 0.16 } as const;
/** The lens bends only its outer 12px. */
/** Room either side of a label the lens is widened to carry. */
const LABEL_ROOM = 16;
const LENS_RIM = 12;
const LENS_REFRACTION = 24;
const LENS_DISPERSION = 3;

type Rest = { width: number; height: number };

/**
 * Where the lens sits: over the tab `target` names (data-tabbar-key), measured from the pane. A new
 * target sends it gliding (see LEAD and TRAIL); `follow` keeps it under a finger dragged along the
 * bar. With reduced motion it moves at once. With no target (a page that is not in the tab bar) it
 * fades out where it is. A resize of the bar re-places it at once; a change of target never does.
 */
function useLens(paneRef: RefObject<HTMLElement | null>, target: string | undefined, layoutKey: string, release: number) {
  const left = useMotionValue(0);
  const right = useMotionValue(0);
  const width = useTransform(() => right.get() - left.get());
  const [rest, setRest] = useState<Rest | null>(null);
  const restWidth = useRef(0);
  const [shown, setShown] = useState(false);
  const placed = useRef(false);

  const moveTo = useCallback(
    (nextLeft: number, nextWidth: number, how: "glide" | "follow" | "jump") => {
      const nextRight = nextLeft + nextWidth;
      if (how === "jump" || prefersReducedMotion()) {
        left.jump(nextLeft);
        right.jump(nextRight);
        return;
      }
      if (how === "follow") {
        void animate(left, nextLeft, FOLLOW);
        void animate(right, nextRight, FOLLOW);
        return;
      }
      const forward = nextLeft >= left.get();
      void animate(left, nextLeft, forward ? TRAIL : LEAD);
      void animate(right, nextRight, forward ? LEAD : TRAIL);
    },
    [left, right],
  );

  const settle = useCallback(
    (box: { left: number; width: number; height: number }, how: "glide" | "jump") => {
      moveTo(box.left, box.width, placed.current ? how : "jump");
      placed.current = true;
      restWidth.current = box.width;
      setRest((current) => (current && current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height }));
      setShown(true);
    },
    [moveTo],
  );

  /*
   * The lens's box over `tab`, from the pane's edge: the tab's own width, or its label's and a little
   * room if that is wider (on a narrow bar the tabs share the row equally and the current tab's name
   * may reach past its share), centred on the tab and kept inside the pane.
   */
  const measure = useCallback(
    (tab: HTMLElement) => {
      const pane = paneRef.current;
      if (!pane) return null;
      const paneBox = pane.getBoundingClientRect();
      const tabBox = tab.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(pane).paddingLeft) || 0;
      const label = tab.querySelector<HTMLElement>("[data-tabbar-label]");
      const width = Math.min(Math.max(tab.offsetWidth, (label?.scrollWidth ?? 0) + LABEL_ROOM), paneBox.width - inset * 2);
      const middle = tabBox.left - paneBox.left + tabBox.width / 2;
      const left = Math.min(Math.max(middle - width / 2, inset), paneBox.width - inset - width);
      return { left, width, height: tab.offsetHeight };
    },
    [paneRef],
  );

  const tabFor = useCallback((key: string | undefined) => (key ? (paneRef.current?.querySelector<HTMLElement>(`[data-tabbar-key="${key}"]`) ?? null) : null), [paneRef]);

  const targetRef = useRef(target);
  // True while a finger drags the lens: it follows the finger alone until it lifts.
  const following = useRef(false);

  // A new target, or a finger lifted after dragging the lens (`release`): glide there.
  useLayoutEffect(() => {
    targetRef.current = target;
    const place = () => {
      if (following.current) return;
      const tab = tabFor(target);
      const box = tab ? measure(tab) : null;
      if (box) settle(box, "glide");
      else setShown(false);
    };
    place();
  }, [target, layoutKey, release, tabFor, measure, settle]);

  // A resize. When the bar itself changes size (rotation, text size) the lens is re-placed at once;
  // when only a tab does (the fonts arriving), it glides the few pixels, picking up wherever it is.
  // Tabs never change size as the highlight moves (portal-tab-bar.css reserves each label's bold
  // width), so this never fights a glide. The observer's first report only describes the bar as it
  // already is, so it is skipped.
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane || typeof ResizeObserver === "undefined") return undefined;
    let first = true;
    let paneSize = `${pane.offsetWidth}x${pane.offsetHeight}`;
    const observer = new ResizeObserver(() => {
      const size = `${pane.offsetWidth}x${pane.offsetHeight}`;
      const resized = size !== paneSize;
      paneSize = size;
      if (first) {
        first = false;
        return;
      }
      const tab = tabFor(targetRef.current);
      const box = tab ? measure(tab) : null;
      if (box) settle(box, resized ? "jump" : "glide");
    });
    observer.observe(pane);
    pane.querySelectorAll("[data-tabbar-tab]").forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [paneRef, layoutKey, tabFor, measure, settle]);

  /** Keeps the lens under a finger at `clientX`; returns the key of the tab it is over. */
  const follow = useCallback(
    (clientX: number) => {
      const pane = paneRef.current;
      if (!pane) return undefined;
      const tabs = Array.from(pane.querySelectorAll<HTMLElement>("[data-tabbar-tab]"));
      const tab = nearestTab(tabs, clientX);
      const over = tab ? measure(tab) : null;
      if (!tab || !over) return undefined;
      const box = pane.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(pane).paddingLeft) || 0;
      const nextLeft = Math.min(Math.max(clientX - box.left - over.width / 2, inset), box.width - inset - over.width);
      following.current = true;
      moveTo(nextLeft, over.width, "follow");
      return tab.dataset.tabbarKey;
    },
    [paneRef, measure, moveTo],
  );

  /** The finger lifted: the lens may head for its tab again (the caller bumps `release`). */
  const letGo = useCallback(() => {
    following.current = false;
  }, []);

  return { left, width, restWidth, rest, shown, follow, letGo };
}

/** The tab whose middle is closest to `clientX`. */
function nearestTab(tabs: HTMLElement[], clientX: number) {
  let best: HTMLElement | undefined;
  let distance = Infinity;
  for (const tab of tabs) {
    const box = tab.getBoundingClientRect();
    const gap = Math.abs(box.left + box.width / 2 - clientX);
    if (gap < distance) {
      distance = gap;
      best = tab;
    }
  }
  return best;
}

/** Scrolls the page back to its top, as tapping the current tab does in native apps. */
function scrollPageToTop() {
  const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
  window.scrollTo({ top: 0, behavior });
  document.querySelector<HTMLElement>("[data-page-scroller]")?.scrollTo({ top: 0, behavior });
}

/**
 * The lens's shape from its springs: it swells under a finger (`lift`) and, while stretched past its
 * resting width on a glide, thins a little, as a drop of liquid does.
 */
function useLensShape(width: MotionValue<number>, restWidth: RefObject<number>, lift: MotionValue<number>) {
  const scaleX = useTransform(() => 1 + LIFT_SCALE * lift.get());
  const scaleY = useTransform(() => {
    const rest = restWidth.current || 1;
    const stretch = Math.min(Math.max(width.get() / rest - 1, 0), 0.3);
    return (1 + LIFT_SCALE * lift.get()) * (1 - stretch * 0.3);
  });
  return { scaleX, scaleY };
}

/**
 * The phone tab bar (below 40rem): the role's pages in a capsule of liquid glass that floats near
 * the foot of the screen, where a thumb reaches them, with a Menu tab at the end for the account,
 * settings, help, theme and sign out. One tap reaches any page.
 *
 * Glass (portal-tab-bar.css, lib/liquidGlassMap.ts): in Blink browsers the capsule bends what
 * scrolls beneath it along its rim, with a faint colour split where it bends, and the current tab
 * sits under a smaller droplet of glass that bends the capsule and the page around its own rim while
 * the icon and label in its middle stay true. WebKit (Safari, every iOS browser) and Firefox cannot
 * filter a backdrop, and low-memory or GPU-less phones and reduced transparency skip it: there the
 * capsule and lens are frosted glass with the same rims and highlights, without the bending.
 *
 * Motion: the lens heads for a tab as a finger lands on it and swells a little under the finger;
 * sliding along the bar drags it from tab to tab, and lifting there opens that page. It stays on the
 * chosen tab while the page loads, moves to Menu while the menu is open, and is never re-placed by a
 * change of target, only by a real resize. Tapping the current tab again scrolls its page to the top.
 * The bar keeps clear of the home indicator and steps aside while the on-screen keyboard is up.
 */
export const PortalTabBar = forwardRef<HTMLButtonElement, PortalTabBarProps>(function PortalTabBar({ role, items, pathname, badges = {}, menuOpen, menuId, onMenu }, menuRef) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const listRef = useRef<HTMLUListElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  const labelsFit = useLabelsFit(listRef, items.length + 1);
  const current = items.find((item) => matchesItem(item, pathname));
  const highlighted = menuOpen ? "menu" : current?.id;
  // The tab under a finger, and the tab just chosen whose page has not arrived yet.
  const [pressed, setPressed] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const shownKey = pressed ?? pending ?? highlighted;
  // Bumped when a drag ends, so the lens leaves the finger's last position for its tab's.
  const [released, setReleased] = useState(0);
  const lens = useLens(paneRef, shownKey, `${labelsFit}:${items.map((item) => item.id).join()}`, released);
  const lift = useSpring(0, LIFT);
  const shape = useLensShape(lens.width, lens.restWidth, lift);
  const plain = usePlainGlass();
  const glass = useLiquidGlass(pane, { mirror: false, enabled: !plain });
  const slices = glass && lens.rest ? lensSlices(lens.rest.height, LENS_RIM) : null;
  const gesture = useRef<{ id: number; x: number; key: string; dragging: boolean } | null>(null);
  const swallowClick = useRef(false);

  // The page frame leaves room at its foot for the bar while it is shown (tokens.css).
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-portal-tabbar", "");
    return () => root.removeAttribute("data-portal-tabbar");
  }, []);

  // A chosen tab holds the lens until its page arrives, or for a moment if navigation stalls. It
  // holds it only when the page will open: with unsaved settings the move waits on the discard
  // dialog (App.tsx), so the lens stays on the page still shown and moves only if the person leaves.
  const hold = (key: string) => {
    if (!hasSettingsDraft()) setPending(key);
  };
  if (pending && pending === highlighted) setPending(null);
  useEffect(() => {
    if (!pending) return undefined;
    const timer = window.setTimeout(() => setPending(null), 1500);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const choose = (key: string) => {
    if (key === "menu") {
      if (!menuOpen) onMenu();
      return;
    }
    const item = items.find((entry) => entry.id === key);
    if (!item) return;
    if (pathname === item.path) {
      if (menuOpen) onMenu();
      scrollPageToTop();
      return;
    }
    hold(key);
    void navigate(item.path);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const key = (event.target as HTMLElement).closest<HTMLElement>("[data-tabbar-tab]")?.dataset.tabbarKey;
    if (!key) return;
    gesture.current = { id: event.pointerId, x: event.clientX, key, dragging: false };
    setPressed(key);
    if (!prefersReducedMotion()) lift.set(1);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    if (!active.dragging) {
      if (Math.abs(event.clientX - active.x) < 8) return;
      active.dragging = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const key = lens.follow(event.clientX);
    if (key) setPressed(key);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    gesture.current = null;
    lift.set(0);
    setPressed(null);
    if (!active || active.id !== event.pointerId) return;
    if (active.dragging) {
      lens.letGo();
      setReleased((count) => count + 1);
      // A drag chooses the tab it ends on, if the finger is still over the bar; the click that may
      // follow on the bar itself is not a second choice.
      swallowClick.current = true;
      window.setTimeout(() => (swallowClick.current = false), 400);
      const box = event.currentTarget.getBoundingClientRect();
      const over = event.clientY >= box.top - 24 && event.clientY <= box.bottom + 24;
      const key = over ? nearestTab(Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-tabbar-tab]")), event.clientX)?.dataset.tabbarKey : undefined;
      if (key) choose(key);
      return;
    }
    // A tap: its click opens the page; the lens waits on the tab until the page arrives.
    if (active.key !== "menu" && active.key !== current?.id) hold(active.key);
  };

  const onPointerCancel = () => {
    if (gesture.current?.dragging) {
      lens.letGo();
      setReleased((count) => count + 1);
    }
    gesture.current = null;
    lift.set(0);
    setPressed(null);
  };

  return (
    <nav className="tanaw-tabbar" aria-label={`${rolePortalLabel[role]} pages`} data-portal-tabbar data-labels={labelsFit ? "all" : "current"}>
      <div
        ref={(node) => {
          paneRef.current = node;
          setPane(node);
        }}
        className="tanaw-tabbar__pane"
        data-refraction={glass?.mode}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        // A link pressed and moved would otherwise be picked up and dragged off by the browser.
        onDragStart={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          if (!swallowClick.current) return;
          swallowClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <motion.span
          aria-hidden="true"
          className="tanaw-tabbar__lens"
          data-shown={lens.shown || undefined}
          data-glass={slices ? "" : undefined}
          data-lifted={pressed ? "" : undefined}
          style={{ x: lens.left, width: lens.width, scaleX: shape.scaleX, scaleY: shape.scaleY }}
        />
        <ul ref={listRef} className="tanaw-tabbar__list">
          {items.map((item) => {
            const Icon = item.icon;
            const isCurrent = item.id === current?.id;
            const badge = badges[item.id];
            // A short tab label still answers to the page's full name ("LGU Personnel"), count included.
            const fullName = item.shortLabel && item.shortLabel !== item.label ? [item.label, badge && badge.count > 0 ? badge.label : null].filter(Boolean).join(", ") : undefined;
            const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
              // Already on this page: back to its top instead of reloading it.
              if (pathname === item.path) {
                event.preventDefault();
                scrollPageToTop();
                return;
              }
              hold(item.id);
            };
            return (
              <li key={item.id} className="tanaw-tabbar__item">
                <NavLink
                  to={item.path}
                  data-tabbar-tab
                  data-tabbar-key={item.id}
                  data-portal-tab={item.id}
                  data-highlighted={shownKey === item.id || undefined}
                  aria-current={isCurrent ? "page" : undefined}
                  aria-label={fullName}
                  className="tanaw-tabbar__tab"
                  draggable={false}
                  onClick={onClick}
                  {...routeIntentHandlers(queryClient, item.path)}
                >
                  <span data-tabbar-icon className="tanaw-tabbar__icon">
                    <Icon size={24} aria-hidden="true" />
                    <TabBadge badge={badge} />
                  </span>
                  <span data-tabbar-label data-text={item.shortLabel ?? item.label} className="tanaw-tabbar__label">
                    {item.shortLabel ?? item.label}
                  </span>
                </NavLink>
              </li>
            );
          })}
          <li className="tanaw-tabbar__item">
            <button
              ref={menuRef}
              type="button"
              data-tabbar-tab
              data-tabbar-key="menu"
              data-tabbar-menu-button
              data-highlighted={shownKey === "menu" || undefined}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              aria-controls={menuOpen ? menuId : undefined}
              className="tanaw-tabbar__tab"
              onClick={onMenu}
            >
              <span data-tabbar-icon className="tanaw-tabbar__icon">
                <Menu size={24} aria-hidden="true" />
              </span>
              <span data-tabbar-label data-text="Menu" className="tanaw-tabbar__label">
                Menu
              </span>
            </button>
          </li>
        </ul>
      </div>
      {glass && <LiquidGlassFilter glass={glass} id={TABBAR_GLASS_FILTER_ID} refraction={BAR_REFRACTION} dispersion={BAR_DISPERSION} optics={BAR_OPTICS} />}
      {slices && <LensGlassFilter id={TABBAR_LENS_FILTER_ID} slices={slices} width={lens.width} refraction={LENS_REFRACTION} dispersion={LENS_DISPERSION} />}
    </nav>
  );
});
