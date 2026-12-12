# TANAW Frontend

This repository contains the browser-based LGU portal for TANAW, a tourism
monitoring and reporting system for the City of San Pedro, Laguna.

## Purpose

The portal gives LGU personnel role-specific workspaces for managing participating
enterprises, following operational issues, and reviewing tourism reports.
It connects to the TANAW backend for shared records and account access.

## Main Features

| Workspace    | What users can do                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| IT Personnel | Manage LGU and enterprise accounts, investigate technical issues, review support requests and email delivery, and adjust system settings. |
| Admin        | Locate enterprises on the city map, inspect monitoring status, and follow operational issues and activity.                                |
| LGU Staff    | Review enterprise submissions, analyze visitor activity, consolidate reports, and audit final-report sources.                             |

All workspaces include account and security settings, notifications, display
preferences, and a Help Center.

## How It Works

Users sign in with an activated TANAW account. Their role determines the
available pages and actions. The portal loads records from the backend and
refreshes affected information when live change notifications arrive.

A new account activates through an email link and chooses its own password.
Password recovery also uses email. Account activation, deactivation, and
reactivation use dedicated actions; ordinary profile editing does not change
account status.

The portal presents supported updates received from enterprise desktops.
It does not process camera video. Delayed or unavailable monitoring data
should not be interpreted as an establishment having no visitors.

## Phones and Tablets

The portal adapts its own layout below 40rem (640px) instead of shrinking the
desktop screens:

- **Navigation.** A floating Liquid Glass tab bar holds the role's pages and a
  Menu tab. A glass lens glides between tabs on a spring, follows a finger
  dragged along the bar and can be turned mid-glide
  (`src/app/layouts/portal/PortalTabBar.tsx`). Chromium-based browsers refract
  the backdrop through SVG displacement maps
  (`src/shared/ui-kit/lib/liquidGlassMap.ts`); Safari, iOS and Firefox show
  frosted glass instead, as do slow devices and reduced transparency;
  increased contrast gets solid surfaces. Every phone panel uses the same glass
  (`src/shared/ui-kit/components/GlassSurface.tsx`). Menu grows a glass panel
  out of the tab with the account, Edit profile, General Settings, Help Center,
  appearance and Sign Out. The topbar is 56px and keeps the brand, alerts and notifications.
  Tablets keep the topbar menu button and its pages panel.
- **Popovers and dialogs.** Selects, date, month and time pickers, the Filters
  panel and the dashboard place picker open beside their control, clear of the
  screen's edges, the topbar, the tab bar and the on-screen keyboard
  (`src/shared/ui-kit/lib/anchoredPosition.ts`); one too tall for either side
  opens as a compact dialog in the middle of the screen. Each grows out of its
  control and goes back into it (`src/shared/ui-kit/lib/originMorph.ts`,
  `GlassMorph`), as do the Alerts and Notifications panels from their topbar
  buttons (`FloatingPanel`). Form dialogs are sheets that grow out of the
  button that opened them, with their actions in a floating glass capsule
  (`Dialog`'s `floatingActions`), and can be flicked away.
- **Keyboard.** `src/shared/ui-kit/lib/viewport.ts` publishes
  `--tanaw-keyboard-inset`, `--tanaw-visual-height` and `data-keyboard-open`.
  While typing, the tab bar steps aside and docked bars return to the screen's
  foot. `--tanaw-dock-bottom` and `--tanaw-dock-safe` in `src/styles/tokens.css`
  place anything docked above the tab bar. Docked bars (the unsaved-changes
  bar, the request reply box, Generate consolidated report) float above it;
  the unsaved-changes bar is a single 48px row.
- **Touch.** Interactive targets are at least 44px. Charts scrub with a finger
  without blocking page scroll. The dashboard map moves with two fingers, so
  one finger keeps scrolling the page.
- **Lists.** Tables stack into compact flat rows with hairlines: the name with
  its chevron or a compact row action, small status tags, and muted secondary
  lines. Pagination stays at five records, with Previous and Next at the edges
  and the page centred between them.

`tests/e2e/mobile-layout.spec.ts` covers these rules. For a before-and-after
set of phone screenshots, run `tests/e2e/mobile-screens.spec.ts` with
`TANAW_DESIGN_CAPTURE` set to an output folder.

## Tech Stack

| Technology                 | Purpose                                                         |
| -------------------------- | --------------------------------------------------------------- |
| React 19 and TypeScript 6  | Build the pages and keep application data types consistent.     |
| Vite 8                     | Run the local development server and build the web application. |
| Tailwind CSS 4             | Style layouts and components.                                   |
| React Router               | Navigate between role-specific pages.                           |
| TanStack Query and Zustand | Manage backend records and local interface state.               |
| Axios                      | Communicate with the backend API.                               |
| Leaflet and CARTO tiles    | Display enterprise locations and barangay boundaries.           |
| Recharts                   | Present visitor analytics and reporting figures.                |
| Motion and Lucide          | Provide interface animation and icons.                          |

## Code Organization

- **src/app:** navigation, layouts, providers, and application state.
- **src/features:** account, monitoring, reporting, support, and other workflows.
- **src/shared:** reusable interface elements, API helpers, and shared types.
- **src/contracts:** generated types that describe the backend's API.
- **tests/unit:** checks for individual features, helpers, and configuration.
- **tests/e2e:** browser workflow tests.

The portal needs a reachable TANAW API and a CARTO browser key for map tiles.
The API address comes from VITE_API_BASE_URL, and the map key comes from
VITE_CARTO_BASEMAP_API_KEY. Browser configuration must contain public values only.
