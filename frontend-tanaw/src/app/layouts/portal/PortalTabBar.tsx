import { Menu } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { animate, motion, useMotionValue, useSpring, useTransform, useVelocity, type MotionValue } from "motion/react";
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

/** A count over a tab's icon, drawn only: the tab's own name carries it for screen readers. */
function TabBadge({ badge }: { badge?: NavigationBadge }) {
  if (!badge || badge.count < 1) return null;
  return (
    <span aria-hidden="true" data-tabbar-badge className="tanaw-tabbar__badge">
      {badge.count > 99 ? "99+" : badge.count}
    </span>
  );
}

/** A tab's accessible name: the page's full name, and its count when it has one ("Requests, 3 open"). */
function tabName(item: Pick<NavigationItem, "label">, badge?: NavigationBadge) {
  return badge && badge.count > 0 ? `${item.label}, ${badge.label}` : item.label;
}

/*
 * The lens's motion. Its two ends ride separate springs: the end facing the way it travels is quick
 * and the other a beat slower, so the droplet stretches as it sets off and gathers itself as it
 * lands, one continuous shape rather than a box sliding over. Every spring is critically damped or
 * a touch over, so nothing bounces, and each new target starts from the lens's current position and
 * speed, so a second tap mid-glide simply bends its path.
 */
const LEAD = { type: "spring", stiffness: 620, damping: 48, mass: 0.7 } as const;
const TRAIL = { type: "spring", stiffness: 420, damping: 40, mass: 0.8 } as const;
/** Under a finger: stiff enough to keep up with it, damped enough not to shiver. */
const FOLLOW = { type: "spring", stiffness: 900, damping: 60, mass: 0.6 } as const;
/** The lens swells while a finger is on the bar and settles back when it lifts. */
const LIFT = { stiffness: 520, damping: 38, mass: 0.7 };
/** How much the lens swells under a finger. */
const LIFT_SCALE = 0.08;
/**
 * The droplet's strain and gathering, each carried on a critically damped spring so they ease in and
 * out without ever swinging: strain is how fast it travels (fully strained at STRAIN_SPEED px/s), and
 * gathering how fast its trailing end is catching up as it lands (fully gathering at GATHER_SPEED px/s
 * of shrinking width). It thins with strain, and as it gathers it draws in a little and rises a little,
 * as a drop collects itself, then rests.
 */
const STRAIN = { stiffness: 520, damping: 32, mass: 0.5 };
const STRAIN_SPEED = 2400;
const GATHER_SPEED = 320;
/** How much it thins at full strain; how much it draws in and rises while fully gathering. */
const STRAIN_THIN = 0.1;
const GATHER_IN = 0.04;
const GATHER_UP = 0.07;

/**
 * The capsule's optics (lib/liquidGlassMap.ts, components/LiquidGlass.tsx GlassOptics): what passes
 * its rim is bent up to 13px with only a trace of colour, its middle is softened enough for the icons
 * to read over any page, and the picture is softened a touch before it bends, so text passing under
 * the rim reads as a soft blur rather than breaking into coloured pixels.
 */
const BAR_REFRACTION = 26;
const BAR_DISPERSION = 1.25;
const BAR_OPTICS = { frost: 4, rimReach: 1.6, rimLight: 0.07, sharpen: 0.9 } as const;
/** The lens: no wider than this however wide the tabs are, so it stays a droplet around its icon. */
const LENS_MAX_REM = 5.25;
/** The lens bends only its outer 10px, gently, with the faintest colour split. */
const LENS_RIM = 10;
const LENS_REFRACTION = 18;
const LENS_DISPERSION = 1;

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
   * The lens's box over `tab`, from the pane's edge: the tab's own width, up to LENS_MAX_REM, centred
   * on the tab and kept inside the pane.
   */
  const measure = useCallback(
    (tab: HTMLElement) => {
      const pane = paneRef.current;
      if (!pane) return null;
      const paneBox = pane.getBoundingClientRect();
      const tabBox = tab.getBoundingClientRect();
      const inset = parseFloat(getComputedStyle(pane).paddingLeft) || 0;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const width = Math.min(tab.offsetWidth, LENS_MAX_REM * rem, paneBox.width - inset * 2);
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
 * The lens's shape from its springs, as a drop of liquid moves. Its two ends already stretch it along
 * the way it travels (LEAD and TRAIL); on top of that it thins while it is stretched and while it is
 * moving fast, keeping roughly its volume, and as it stops its strain swings once just past rest, so
 * it gathers in (a little narrower, a little taller) for a moment before it settles. It swells under
 * a finger (`lift`). Everything is read from the springs' current values, so a second tap mid-glide
 * bends the shape as smoothly as it bends the path.
 */
function useLensShape(left: MotionValue<number>, width: MotionValue<number>, restWidth: RefObject<number>, lift: MotionValue<number>) {
  const centre = useTransform(() => left.get() + width.get() / 2);
  const speed = useTransform(useVelocity(centre), (value) => Math.min(Math.abs(value) / STRAIN_SPEED, 1));
  const shrink = useTransform(useVelocity(width), (value) => Math.min(Math.max(-value / GATHER_SPEED, 0), 1));
  const strain = useSpring(speed, STRAIN);
  const gather = useSpring(shrink, STRAIN);
  const scaleX = useTransform(() => (1 + LIFT_SCALE * lift.get()) * (1 - GATHER_IN * gather.get()));
  const scaleY = useTransform(() => {
    const rest = restWidth.current || 1;
    const stretch = Math.min(Math.max(width.get() / rest - 1, 0), 0.3);
    return (1 + LIFT_SCALE * lift.get()) * (1 - stretch * 0.25 - STRAIN_THIN * strain.get() + GATHER_UP * gather.get());
  });
  return { scaleX, scaleY };
}

/**
 * The phone tab bar (below 40rem), the same for every role: the role's pages in a capsule of liquid
 * glass that floats near the foot of the screen, where a thumb reaches them, with a Menu tab at the
 * end for the account, settings, help, theme and sign out. One tap reaches any page. The tabs are
 * icons only, sharing the row equally, each a full-height press target named for screen readers by
 * its page's full name and count (tabName).
 *
 * Glass (portal-tab-bar.css, lib/liquidGlassMap.ts): in Blink browsers the capsule bends what
 * scrolls beneath it along its rim, with only a trace of colour where it bends, and the current tab
 * sits under a smaller droplet of glass that bends the capsule and the page around its own rim while
 * the icon in its middle stays true. WebKit (Safari, every iOS browser) and Firefox cannot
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
  const paneRef = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  const current = items.find((item) => matchesItem(item, pathname));
  const highlighted = menuOpen ? "menu" : current?.id;
  // The tab under a finger, and the tab just chosen whose page has not arrived yet.
  const [pressed, setPressed] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const shownKey = pressed ?? pending ?? highlighted;
  // Bumped when a drag ends, so the lens leaves the finger's last position for its tab's.
  const [released, setReleased] = useState(0);
  const lens = useLens(paneRef, shownKey, items.map((item) => item.id).join(), released);
  const lift = useSpring(0, LIFT);
  const shape = useLensShape(lens.left, lens.width, lens.restWidth, lift);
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
    <nav className="tanaw-tabbar" aria-label={`${rolePortalLabel[role]} pages`} data-portal-tabbar>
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
        <ul className="tanaw-tabbar__list">
          {items.map((item) => {
            const Icon = item.icon;
            const isCurrent = item.id === current?.id;
            const badge = badges[item.id];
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
                  aria-label={tabName(item, badge)}
                  className="tanaw-tabbar__tab"
                  draggable={false}
                  onClick={onClick}
                  {...routeIntentHandlers(queryClient, item.path)}
                >
                  <span data-tabbar-icon className="tanaw-tabbar__icon">
                    <Icon size={24} aria-hidden="true" />
                    <TabBadge badge={badge} />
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
            </button>
          </li>
        </ul>
      </div>
      {glass && <LiquidGlassFilter glass={glass} id={TABBAR_GLASS_FILTER_ID} refraction={BAR_REFRACTION} dispersion={BAR_DISPERSION} optics={BAR_OPTICS} />}
      {slices && <LensGlassFilter id={TABBAR_LENS_FILTER_ID} slices={slices} width={lens.width} refraction={LENS_REFRACTION} dispersion={LENS_DISPERSION} />}
    </nav>
  );
});
