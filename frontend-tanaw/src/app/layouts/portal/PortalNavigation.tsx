import { BookOpen, ChevronDown, ChevronRight, LogOut, Monitor, Moon, Pencil, Settings, Sun } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useDragControls, useIsPresent, useTransform } from "motion/react";
import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { NavLink } from "react-router-dom";
import { TopbarNavigation } from "@/shared/ui-kit/patterns/TopbarNavigation";
import { AccountAvatar, type AccountIdentity } from "@/shared/ui-kit/patterns/TopbarAccount";
import { ConfirmDialog } from "@/shared/ui-kit/components/ConfirmDialog";
import { GlassSurface } from "@/shared/ui-kit/components/GlassSurface";
import { ModalPortal } from "@/shared/ui-kit/components/ModalPortal";
import { SegmentedControl } from "@/shared/ui-kit/components/SegmentedControl";
import { useDialogFocus } from "@/shared/ui-kit/lib/focus-trap";
import { hasSettingsDraft } from "@/shared/ui-kit/lib/settingsDraft";
import { isFling } from "@/shared/ui-kit/lib/gesture";
import { easeOut } from "@/shared/ui-kit/lib/motion";
import { useOriginMorph } from "@/shared/ui-kit/lib/originMorph";
import type { ThemePreference } from "@/shared/utils/theme";
import { rolePortalLabel } from "@/shared/constants/roleLabels";
import type { UserRole } from "@/shared/types/role.types";
import type { NavigationBadge, NavigationItem } from "./navigation";
import { matchesItem, routeIntentHandlers } from "./navigationRoutes";
import type { TopbarEntry } from "./portalNavigationModel";
import "./portal-nav-sheet.css";

type DesktopProps = {
  entries: TopbarEntry[];
  isDark: boolean;
  openMenuId: string | null;
  pathname: string;
  role: UserRole;
  onMenuChange: (id: string | null) => void;
  /** Counts beside link labels, by navigation item id. */
  badges?: Partial<Record<string, NavigationBadge>>;
};

/** An amber count beside a navigation label; screen readers hear its own label instead of the digits. */
function NavBadge({ badge }: { badge?: NavigationBadge }) {
  if (!badge || badge.count < 1) return null;
  return (
    <>
      <span aria-hidden="true" data-topbar-badge className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-(length:--tanaw-fs-caption) leading-none font-bold text-amber-950 tabular-nums">
        {badge.count > 99 ? "99+" : badge.count}
      </span>
      <span className="sr-only">, {badge.label}</span>
    </>
  );
}

/** Highlight a link on its own page and on the sub-pages it owns, such as Requests under Dashboard. */
function navLinkActive(item: NavigationItem, pathname: string) {
  return ({ isActive }: { isActive: boolean }) => isActive || matchesItem(item, pathname);
}

export function DesktopPortalNavigation({ entries, isDark, openMenuId, pathname, role, onMenuChange, badges = {} }: DesktopProps) {
  const queryClient = useQueryClient();
  const selected = entries.find((entry) => (entry.type === "link" ? matchesItem(entry.item, pathname) : entry.children.some((child) => matchesItem(child, pathname))));
  const activeId = selected?.type === "link" ? selected.item.id : selected?.id ?? null;
  const base =
    "relative z-10 isolate flex items-center gap-2 rounded-full px-3.5 py-2 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors duration-200 max-2xl:px-3";
  const active = "text-white";
  const inactive = isDark ? "text-white/72" : "text-white/84";
  return (
    <TopbarNavigation
      activeId={activeId}
      className="relative isolate hidden flex-none items-center justify-start gap-2 xl:flex 2xl:gap-3"
      aria-label={`${rolePortalLabel[role]} navigation`}
      onDragStart={(event) => event.preventDefault()}
    >
      {entries.map((entry) => {
        if (entry.type === "link") {
          const Icon = entry.item.icon;
          return (
            <NavLink
              key={entry.item.id}
              to={entry.item.path}
              data-topbar-navigation={entry.item.id}
              onClick={() => onMenuChange(null)}
              {...routeIntentHandlers(queryClient, entry.item.path)}
              className={(state) => [base, navLinkActive(entry.item, pathname)(state) ? active : inactive].join(" ")}
            >
              <span className="relative z-10 flex items-center gap-2">
                <Icon size={17} className="shrink-0" />
                <span data-topbar-label>{entry.item.label}</span>
                <NavBadge badge={badges[entry.item.id]} />
              </span>
            </NavLink>
          );
        }
        const isActive = activeId === entry.id;
        const isOpen = openMenuId === entry.id;
        const Icon = entry.icon;
        return (
          <div key={entry.id} className="relative z-10">
            <button
              type="button"
              data-topbar-navigation={entry.id}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              aria-current={isActive ? "true" : undefined}
              onClick={() => onMenuChange(isOpen ? null : entry.id)}
              className={[base, isActive || isOpen ? active : inactive].join(" ")}
            >
              <span className="relative z-10 flex items-center gap-2">
                <Icon size={17} />
                <span data-topbar-label>{entry.label}</span>
                <ChevronDown size={14} className={`ml-1 transition-transform duration-200 ease-tanaw-out ${isOpen ? "rotate-180" : ""}`} />
              </span>
            </button>
            <AnimatePresence>
              {isOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: easeOut }}
                  // Rows are concentric with the menu: its radius less its padding and 1px edge.
                  style={{ "--tanaw-radius-outer": "var(--radius-tanaw-lg)", "--tanaw-inset": "calc(0.5rem + 1px)" } as CSSProperties}
                  className="absolute top-full left-0 z-1001 mt-3.5 w-68 origin-top-left overflow-hidden rounded-tanaw-lg border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) p-2 text-(--tanaw-text) shadow-tanaw-dialog"
                >
                  {entry.children.map((child) => {
                    const ChildIcon = child.icon;
                    return (
                      <NavLink
                        key={child.id}
                        to={child.path}
                        onClick={() => onMenuChange(null)}
                        {...routeIntentHandlers(queryClient, child.path)}
                        className={({ isActive }) =>
                          `flex min-h-11 items-center gap-3 rounded-concentric px-3.5 py-2 text-[0.9375rem] font-semibold transition-colors duration-150 ease-tanaw-out ${isActive ? "bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink)" : "text-(--tanaw-text-secondary) hover:bg-(--tanaw-control-hover) hover:text-(--tanaw-text)"}`
                        }
                      >
                        <ChildIcon size={16} />
                        {child.label}
                      </NavLink>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </TopbarNavigation>
  );
}

export type PortalSheetAccount = {
  identity: AccountIdentity;
  activeAction?: "settings" | "help";
  theme: ThemePreference;
  onTheme: (theme: ThemePreference) => void;
  onEditProfile: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onSignOut: () => void;
};

type SheetProps = Pick<DesktopProps, "entries" | "pathname" | "role" | "badges"> & {
  id: string;
  /**
   * "phone": a bottom sheet over the tab bar with the account, settings, help, theme and sign out
   * (the pages are in the tab bar). "panel": a side panel with the role's pages, for tablets and
   * narrow desktops, where the account menu stays in the topbar.
   */
  variant: "phone" | "panel";
  account: PortalSheetAccount;
  onClose: () => void;
};

const themeChoices = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

/** The side panel drops a few pixels out of the topbar; the phone sheet rises from behind the tab bar. */
const panelMotion = {
  initial: { opacity: 0, y: -10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.24, ease: easeOut } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.14, ease: easeOut } },
} as const;

/** A pulled menu springs back on the spring it opens on (lib/originMorph.ts MORPH_OPEN). */
const MENU_SPRING = { stiffness: 380, damping: 36 } as const;

/** The phone menu's corners when open: its rows' 16px plus the 8px pad around them (portal-nav-sheet.css). */
const MENU_RADIUS_REM = 1.5;

const rootFontSize = () => (typeof document === "undefined" ? 16 : Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);

/**
 * The portal menu below the desktop breakpoint. On phones it is a compact menu of glass that grows
 * out of the Menu tab (its lens seems to swell into the menu) and goes back into it, sized to what it
 * holds: who is signed in, then Edit profile, General Settings and Help Center as flat rows, the theme
 * as three named choices, and Sign Out at its foot, all within a thumb's reach of the tab bar. A flick
 * or a pull down past a third of its height closes it,
 * anything less springs back. On tablets and narrow desktops it is a panel along the right edge
 * with the role's pages (the account menu stays in the topbar there). Focus stays inside while it
 * is open; Escape, the scrim and the button that opened it close it.
 */
export function PortalNavigationSheet({ id, variant, entries, pathname, role, badges = {}, account, onClose }: SheetProps) {
  const queryClient = useQueryClient();
  const sheetRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLElement>(null);
  const dragControls = useDragControls();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  useDialogFocus(sheetRef, onClose, !confirmSignOut);
  const phone = variant === "phone";
  // On phones the menu is a pane of glass that grows out of the Menu tab and goes back into it.
  const [menuRadius] = useState(() => MENU_RADIUS_REM * rootFontSize());
  const morph = useOriginMorph({
    panelRef: sheetRef,
    contentRef: accountRef,
    origin: () => document.querySelector("[data-tabbar-menu-button]"),
    radius: menuRadius,
    enabled: phone,
  });
  const scrimOpacity = useTransform(morph.progress, [0, 1], [0, 1], { clamp: true });
  const present = useIsPresent();
  const items = entries.flatMap((entry) => (entry.type === "link" ? [entry.item] : entry.children));
  const current = items.find((item) => matchesItem(item, pathname));
  const run = (action: () => void) => {
    onClose();
    action();
  };
  const startDrag = (event: ReactPointerEvent) => {
    if (!phone || (event.target as Element).closest("button, a, input, select, textarea, [role='radio']")) return;
    dragControls.start(event);
  };

  return (
    <ModalPortal lockScroll>
      {phone ? (
        // The dim follows the glass: it deepens as the menu opens and lifts as it goes back into the tab.
        <motion.div aria-hidden="true" className="tanaw-nav-sheet-scrim tanaw-nav-sheet-scrim--phone" style={{ opacity: scrimOpacity, pointerEvents: present ? undefined : "none" }} onPointerDown={onClose} />
      ) : (
        <motion.div
          aria-hidden="true"
          className="tanaw-nav-sheet-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: easeOut }}
          onPointerDown={onClose}
        />
      )}
      <motion.div
        ref={sheetRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={`${rolePortalLabel[role]} menu`}
        tabIndex={-1}
        data-portal-nav-sheet={variant}
        className={phone ? "tanaw-nav-sheet tanaw-nav-sheet--phone" : "tanaw-nav-sheet"}
        {...(phone ? {} : panelMotion)}
        drag={phone ? "y" : false}
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.06, bottom: 0.9 }}
        dragSnapToOrigin
        dragTransition={{ bounceStiffness: MENU_SPRING.stiffness, bounceDamping: MENU_SPRING.damping }}
        onDragEnd={(_event, info) => {
          const height = sheetRef.current?.offsetHeight ?? 0;
          if (isFling({ offset: info.offset.y, velocity: info.velocity.y, distance: height / 3 })) onClose();
        }}
        onPointerDown={startDrag}
      >
        {!phone && (
          <nav aria-label={`${rolePortalLabel[role]} pages`}>
            <p className="tanaw-nav-sheet__caption">{rolePortalLabel[role]}</p>
            <ul className="tanaw-nav-sheet__list tanaw-stagger">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <NavLink
                      to={item.path}
                      data-portal-sheet-navigation={item.id}
                      aria-current={item.id === current?.id ? "page" : undefined}
                      onClick={onClose}
                      {...routeIntentHandlers(queryClient, item.path)}
                      className="tanaw-nav-sheet__link"
                    >
                      <span className="tanaw-nav-sheet__seal" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <span className="tanaw-nav-sheet__label">{item.label}</span>
                      <NavBadge badge={badges[item.id]} />
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        {phone && <GlassSurface radius={menuRadius} frame={morph.frame} />}
        {phone && (
          <section ref={accountRef} data-glass-panel="" className="tanaw-nav-menu" aria-label="Your account">
            <div className="tanaw-nav-menu__identity">
              <AccountAvatar account={account.identity} className="size-11 text-(length:--tanaw-fs-sub)" />
              <div className="min-w-0 flex-1">
                <p className="tanaw-nav-menu__name">{account.identity.name}</p>
                <p className="tanaw-nav-menu__detail">{account.identity.role}</p>
                {account.identity.email && (
                  <p className="tanaw-nav-menu__detail tanaw-nav-menu__detail--email" title={account.identity.email}>
                    {account.identity.email}
                  </p>
                )}
              </div>
            </div>
            <div className="tanaw-nav-menu__links">
              <MenuRow icon={Pencil} label="Edit profile" onClick={() => run(account.onEditProfile)} />
              <MenuRow icon={Settings} label="General Settings" current={account.activeAction === "settings"} onClick={() => run(account.onSettings)} />
              <MenuRow icon={BookOpen} label="Help Center" current={account.activeAction === "help"} onClick={() => run(account.onHelp)} />
            </div>
            <div className="tanaw-nav-menu__theme">
              <span className="tanaw-nav-menu__theme-label" aria-hidden="true">
                Appearance
              </span>
              <SegmentedControl
                ariaLabel="Theme"
                size="sm"
                value={account.theme}
                onChange={(value) => account.onTheme(value as ThemePreference)}
                className="tanaw-nav-menu__theme-choices"
                options={themeChoices.map(({ value, label, icon: ChoiceIcon }) => ({
                  value,
                  label: (
                    <>
                      <ChoiceIcon size={16} aria-hidden="true" />
                      {label}
                    </>
                  ),
                }))}
              />
            </div>
            <div className="tanaw-nav-menu__foot">
              <button
                type="button"
                className="tanaw-nav-menu__row tanaw-nav-menu__row--danger"
                onClick={() => {
                  if (hasSettingsDraft()) setConfirmSignOut(true);
                  else run(account.onSignOut);
                }}
              >
                <LogOut size={20} aria-hidden="true" />
                <span className="tanaw-nav-menu__label">Sign Out</span>
              </button>
            </div>
          </section>
        )}
      </motion.div>
      {confirmSignOut && (
        <ConfirmDialog
          title="Sign out and discard changes?"
          cancelLabel="Keep editing"
          confirmLabel="Sign Out"
          tone="danger"
          onCancel={() => setConfirmSignOut(false)}
          onConfirm={() => {
            setConfirmSignOut(false);
            run(account.onSignOut);
          }}
        >
          Signing out will discard your unsaved settings.
        </ConfirmDialog>
      )}
    </ModalPortal>
  );
}

/** An account page in the phone menu: its icon, its name and a chevron in one flat row, the open page in Civic Green. */
function MenuRow({ icon: Icon, label, current, onClick }: { icon: typeof Settings; label: string; current?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-current={current ? "page" : undefined} onClick={onClick} className="tanaw-nav-menu__row">
      <Icon size={20} aria-hidden="true" />
      <span className="tanaw-nav-menu__label">{label}</span>
      <ChevronRight size={18} aria-hidden="true" className="tanaw-nav-menu__chevron" />
    </button>
  );
}
