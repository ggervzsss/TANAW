# TANAW design guide

TANAW has two apps: the **desktop app** establishments use on site, and the **web portal** LGU
Admin, IT and Staff use at city hall. Both should feel like one civic record: official, exact
and calm, with the counts as the content. This page sets the shared identity. Everything else,
including layout, navigation, spacing, density and workflows, belongs to each app.

Each app owns its own components and styles: `frontend-tanaw/src/shared/ui-kit/` and
`desktop-tanaw/src/ui-kit/`, with tokens in `frontend-tanaw/src/styles/tokens.css` and
`desktop-tanaw/src/styles/tokens.css`. Change one app without touching the other. Keep the brand
values below in step across both.

## Shared identity

**Logo.** The standalone TANAW eagle logo is a 2048 × 2048 PNG with dark green artwork on a white
background. Use it in topbars and sign-in or account verification headers. In a topbar it sits
whole in a white circle with a faint white ring: 48 px on the desktop app, 40 px in the web
portal's slimmer bar, 36 px on phones. Each app keeps a local copy in its assets directory
([web portal](frontend-tanaw/assets/tanaw-logo.png) and
[desktop app](desktop-tanaw/assets/tanaw-logo.png)).

## Typography

**Type.** Bai Jamjuree (400–700) for the TANAW wordmark and page titles. Inter for everything
else: section headings (weight 650), body, labels, tables, forms and figures. Both are bundled in each app's
`public/fonts` under the SIL Open Font License; never load them from a CDN. Counts use tabular
figures, and numbers in tables are right-aligned.

## Colors

**Brand colors.**

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Civic Green (action) | `#055b25`, hover `#044a1e` | `#055b25`, hover `#0a6e33` | The only fill for primary actions, selected states and "on" |
| Ledger Green (green text) | `#065f46` | `#6ee7b7` | Links, active items, green text and outlines |
| Seal Gold (line) | `#d7b35a` | `#fcd34d` | Thin accents only, once or twice per screen; never a fill |
| Gold Ink (readable gold) | `#8a6a12` | `#f3c96b` | Gold that must be read, such as an eyebrow |
| Focus ring | `#0f766e` | `#5eead4` | 2px keyboard focus on every control |

**Light palette.** Page `#f4f8f5` (pale green wash), surface `#ffffff`, inset `#f0f5f1`, ink
`#10241b`, secondary `#475569`, muted `#5f6f84`, borders `#d6e2d9` and `#c6d6cb`.

**Dark palette.** Page `#0b141d`, surface `#151f2b`, raised `#192531`, inset `#101923`, ink
`#f1f5f4`, secondary `#b8c2cb`, muted `#8f9daa`, borders at 14% and 22% of `#aebcc9`. Dark mode
follows the `.dark` class on `<html>`; deepen shadows rather than lightening surfaces.

**Status.** Live `#45a549` for the running-camera dot only, destructive `#a40e0e`, errors
`#dc2626`; badges are tinted pills (success emerald, warning amber, danger red, info blue,
neutral slate). The Canopy gradient (`#043817` → `#075526` → `#0c6a32`) stays in the topbar.
The city seal's navy `#2a3063` stays in official artwork.

## Rules both apps keep

- Only Civic Green fills an action; other greens are text, outlines or atmosphere.
- Text is never pure black, and gold is never body text on white.
- Buttons, badges and labels use sentence case; uppercase tracked labels are kept for table
  column headers only.
- Every count has a label saying what it counts and, where it matters, when.
- Text meets WCAG AA contrast in both themes; every control has a visible focus state and
  works from the keyboard. Dialogs keep focus inside, close on Escape and return focus.
- Official report forms and their print and PDF output follow the DOT layouts, whatever the
  app's own style.

## Components and default UI style

The desktop app's redesign (Dashboard, General Settings, Camera Setup, Reports, Help Center) is
the default look for every new or reworked screen in both apps. Reach for it unless a screen
has a stated reason not to (an official DOT form, for example).

- **Open, not boxed.** No cards: no tile that is a border, a fill and a shadow at once. Sections
  are separated by a hairline (`--tanaw-border-soft`) and air; lists are rows split by hairlines.
  Dialogs, popovers and toasts are the only raised surfaces.
- **Green accent at the top.** Every page sits on a Civic Green wash under the topbar
  (`--tanaw-top-wash`: deepest at the edge, gone by about 22rem, scrolls away with the page).
  A page title carries the civic line under it: a short green, Seal Gold, green bar that draws
  in once.
- **60-30-10.** About 60% neutral surface, 30% ink and hairlines for structure, 10% Civic Green
  for what is current, chosen or the one action to take. Seal Gold stays a thin mark.
- **Type scale.** Page title in Bai Jamjuree 700 (28–38px, tight tracking); section headings in
  Inter 650 (15–24px); body 14–16px; labels and captions 13px; nothing below 12px (13px in the
  web portal). Figures use tabular numbers. Each app sets its exact sizes; the web portal's are
  below.
- **Spacing.** A 4px base, used in steps of 4 and 8 (8, 12, 16, 24, 32, 48). Rows keep at least
  12px clear of a scrollbar, and the scrollbar lane is reserved so content never shifts.
- **Soft edges.** Radii 8 (chips), 12 (controls, rows, hover tints), 16 (dialogs, previews),
  20–24 (hero surfaces). Shadows are soft and rare. Nested corners are concentric: a rounded
  element inside a padded rounded container takes the container's radius minus the padding (and
  edge) between them, never below 0 (`rounded-concentric` in each app's tokens).
- **Quiet interaction.** Rows and options tint on hover (`--tanaw-control-hover`) and take the
  green tint (`--tanaw-selected-bg`) when chosen, never a bar down their side. Hover lifts and
  nudges are for pointers only (`@media (hover: hover)`); touch screens get no stuck hover. A selection highlight glides between options
  rather than jumping. Radio choices are rows with a dot, not tiles.
- **Tinted controls.** Fields, dropdown triggers and quiet buttons are a soft translucent tint
  (`--tanaw-control-bg`), never white boxes on the page. On focus a field lifts to the surface
  colour with an accent edge and a soft halo. Only the one primary action is solid Civic Green;
  it lifts a pixel and catches a sweep of light on hover, and every button settles when pressed.
- **Toasts.** One look in both apps: a small pane of frosted glass under the topbar with a tinted
  round icon in its tone, the message, a quiet dismiss button and a hairline along the foot that
  runs down the time left (paused while the pointer rests on it). It springs in from just above,
  the others slide to make room, and it leaves by lifting and fading, faster than it came.
- **Sign-in.** The San Pedro photo fills the stage; the form sits on one compact floating panel of
  frosted glass, as tall as its content. The primary action is flat Civic Green with a hairline of
  light, and lifts onto a soft green glow with one sweep of light on hover.
- **Loading.** Content that loads shows a skeleton in its own shape, with the shared calm
  shimmer; fast loads show no placeholder at all. Never a bare spinner for page content.
- **Motion.** 150–260ms on `cubic-bezier(0.2, 0.8, 0.2, 1)`; a section fades up a few pixels when
  it changes; live values glide to new readings. Pressed controls settle to 97% in 100ms; menus,
  popovers and tooltips grow from 97% (never from nothing) out of the edge facing their trigger;
  highlights that move between options ride a spring; once one tooltip is open the next shows at
  once. Typing, arrow-key moves and other frequent actions are not animated, and a theme change
  switches at once or in one whole-page crossfade. `prefers-reduced-motion` turns movement off
  and keeps state changes.
- **Motion in detail.** Things that leave ease in (`cubic-bezier(0.4, 0, 1, 1)`) and go faster
  than they came; things that travel and land ease long (`cubic-bezier(0.2, 0, 0, 1)`). Every
  animation can be interrupted and picks up from where it is, never queued. Live figures roll
  only the digits that change (420ms). Related items that appear together come in 30ms apart,
  the whole group within 150ms. A dialog fades in where it rests, growing from 97% about its own
  centre; nothing flies across the screen from the control that opened it, and a page that leads
  to a record's own page simply fades the new page in, with no element travelling between the two
  (a copy crossing the page draws its text twice). A meaningful change in a
  quiet corner glows once (a camera going offline, a record just added) and a rising unread
  count gives its badge one small bump. A task of several steps shows its completed, current and
  remaining steps, filled only by steps the server accepted; its end gets one completion mark,
  shown only after the server confirms. A wait names its real stages and adds no delay. A
  sheet or toast may follow a finger and be flicked away (a quick flick counts, pulled the wrong
  way it stretches and springs back), never on the page itself, a confirmation, a signature or a
  camera counting area. Small icon buttons keep their look but take presses across at least
  36–40px. Without a GPU, skeletons hold a still tint.
- **Usability.** Nielsen's heuristics guide each screen: the system says what it is doing (live
  tags, saving status), uses the user's words, keeps actions reversible (Cancel, Back), stays
  consistent across pages, prevents errors before they happen, and keeps help one step away.
- **Charts.** Bars for counts, a line for a level over time, a soft band for the usual range;
  every series is named in a legend in plain words, and pointing at a period names its figures
  as keyed text beside it, not in a box.

### Type scale (web portal)

The portal's sizes are rem tokens in `frontend-tanaw/src/styles/tokens.css`. The desktop app
keeps its own scale.

| Token | Size | Use |
| --- | --- | --- |
| `--tanaw-fs-caption` | 13px | Uppercase table headers and tiny captions; the floor |
| `--tanaw-fs-meta` | 14px | Secondary lines, status pills, filter and field labels, helper text, small buttons |
| `--tanaw-fs-body` | 16px | Body, table text, inputs and selects (buttons and links in bars 15px) |
| `--tanaw-fs-lead` | 17px | Page ledes, group titles, emphasised body |
| `--tanaw-fs-heading` | 20px | Section headings, Inter 650 |
| `--tanaw-fs-heading-lg` | 24px | Dialog titles, large section heads |
| `--tanaw-fs-page-title` | 28–38px | Page titles, Bai Jamjuree 700 |

The root size grows gently with the window (16px up to 1536px wide, about 17px at 1920, 18px from
2560) and follows the reader's text size, so every rem (type, controls, gutters, the 105rem
content width) fits the screen without zooming. Controls are 44px tall (small ones 40px), and the
topbar is 68px (56px on phones, where a tab bar along the foot carries the pages; see
`frontend-tanaw/README.md`).

The desktop app uses the same token names in `desktop-tanaw/src/styles/tokens.css` (13, 14, 15
for buttons and table cells, 16, 17, 20 and 24px); its root is 15px in compact windows up to
1200px wide (1280 × 720 at 125% included), 16px near 1600px and 18px at 2560 × 1440.

#### Phones (below 640px)

A phone is held closer than a laptop, so each role reads a step smaller, as native apps set it.
The same tokens take these values below 40rem; they are still rem, so the reader's text size
scales every one.

| Token | Phone size | Use |
| --- | --- | --- |
| `--tanaw-fs-meta` | 13px | Secondary lines, labels, helper text |
| `--tanaw-fs-sub` | 14px | Page ledes, record details |
| `--tanaw-fs-body` | 15px | Body and list text |
| `--tanaw-fs-lead` | 16px | Record names, emphasised body |
| `--tanaw-fs-heading` | 18px | Section headings |
| `--tanaw-fs-heading-lg` | 20px | Large section heads, request titles |
| `--tanaw-fs-page-title` | 24px | Page titles, Bai Jamjuree 700 |
| `--tanaw-fs-stat` | 24px | Figures in a stats strip |
| `--tanaw-fs-tab` | 12px | Tab bar badge counts only |

Fields keep 16px text on every touch screen, so iOS never zooms into them. The tab bar's badge
counts are the one exception to the 13px floor: 12px over a 24px icon.

Pages keep a side gutter of 14–20px (`--tanaw-gutter`) and every touch target is at least 44px
(`--tanaw-target`). The pages sit in a floating tab bar of liquid glass near the foot, the same
bar for every role: a 56px capsule inside the gutter whose radius is half its height, with a glass
lens 4px inside it marking the current page (the lens's radius is the capsule's less those 4px, so
the two stay concentric). The tabs are icons only, evenly spaced, each 24px on a 1.75px line (the
current one Civic Green on a 2.25px line) in a press target the full height of the row, and each
named for screen readers by its page's full name and count. The lens is a droplet of glass no wider
than 84px: it travels between tabs on springs, its leading end quicker than its trailing one, so it
stretches toward where it is going and thins as it speeds up, then draws itself together as it
lands, all critically damped so it never bounces; it follows a finger dragged along the bar and can
be turned mid-glide. A bar that waits at the foot of a page (a reply box, Generate
consolidated report, the unsaved-changes bar) floats above the tab bar inside the same gutter; its
corners are its controls' radius plus the room around them. The unsaved-changes bar is one 48px
pill: "Unsaved changes" and Discard and Save as 40px pills. Glass stays on the layer that floats
over the page: the tab bar, the unsaved-changes bar, the account menu, the Alerts and Notifications
panels, and the pickers, menus and filters that grow out of a control. All of them are one material
(the frontend's GlassSurface): the rim bends what is behind it with only a trace of colour (the
picture is softened a touch first, so text passing under it never breaks into coloured pixels), the
middle stays clear under a light frost toned toward the surface colour so text keeps its contrast
over any page, and on phones the edge is drawn by light rather than by a line: a soft glow along
the top that fades away down the sides, a little reflected light along the foot and a soft shadow
beneath, with no bright outline and no coloured rim, and the page behind barely saturated, so a bright
button passing under a menu reads only as a tint.
Muted text on glass reads as secondary text. Each panel's radius is its rows' radius plus the room
around them (the account menu: 16px rows inside 8px, so 24px, the Menu tab's lens it grows from). The other foot bars (the request
reply box, Generate consolidated report) are solid surfaces, so text being read or typed never sits
over content passing underneath. While the keyboard is up the tab bar steps aside and a foot bar
rides 8px above the keyboard.

Where the glass bends what is behind it: Chromium-based browsers (Chrome, Edge, Samsung Internet,
Android WebView) refract the backdrop through an SVG displacement map, with the faintest colour
split at the rims. Safari, iOS and Firefox cannot apply an SVG filter to a backdrop, so the same surfaces
show frosted glass there (a blur with the same rims and highlights); slow devices, software
rendering and reduced transparency get that frosted glass too, and increased contrast or no
backdrop filters at all get solid surfaces. A refracting surface never sits inside anything faded,
clipped or filtered (that would cut it off from the page behind): a panel's glass is its own layer
that changes shape, and only the content on it is clipped and faded.

Anchored phone surfaces open from what was touched, and go back into it. The glass starts as the control
(its rectangle and its radius) and grows into the panel on one spring that settles in about a
third of a second without overshoot; the content fades in on the glass once it is nearly open and
leaves first on the way back, on a quicker spring that never bounces off the control. Closing or
reopening midway turns the same motion around; nothing slides up from the foot or pops in. The
account menu grows out of the Menu tab, and Alerts and Notifications out of their topbar buttons.
Form dialogs are not anchored to anything, so they rise as a sheet from the foot of the screen they
rest on and drop back into it, whatever opened them.
Pickers and menus (Select, the date, month and time pickers, the Filters panel, the dashboard's
place picker) are popovers beside their control, 12px clear of the screen's edges, the topbar and
the tab bar, growing out of the control; one too tall for either side of its control opens as a
compact dialog in the middle of the screen over a light dim, never as a sheet. Form dialogs are
sheets whose actions float in a detached glass capsule 12px inside the sheet, concentric with its
pill buttons; the body keeps room under its last field for the capsule. With reduced motion every
surface simply appears and goes.

Phone lists are flat rows split by hairlines, as dense as native lists: the name leads with its
chevron or a compact row action (36px, with a 44px target) at the right; statuses are small 22px
tags, not buttons; secondary facts share muted lines joined by " · ". Pagination puts Previous and
Next, one width each, at the edges with "Page 1 of 2" centred between them, and they only fade
when they cannot turn.

## What each app decides

Layout, navigation, page structure, density and workflows are each app's choice, as long as the
identity, the rules and the default UI style above hold. Record an app-specific convention in
that app's README or beside the code that uses it, not here.
