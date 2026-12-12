# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

TANAW ships two apps that share one backend: the **web portal** (`frontend-tanaw`, React and
Vite) that LGU personnel open in a browser on desktops, laptops, tablets and phones, and the
**desktop app** (`desktop-tanaw`, Electron and React) that enterprises run on a computer at their
establishment. Both are web technology; neither is a native mobile app.

## Users

**LGU personnel of the City of San Pedro, Laguna** use the web portal. Each account has one role:

| Role | Job |
| --- | --- |
| Admin | Watch the city's enterprises on the map, follow operational issues and visitor activity, add notes to requests, and read the enterprise reports. |
| LGU Staff | Review each enterprise's monthly report, accept it or send it back, remind enterprises that have not sent one, and generate the consolidated monthly (VAR 2M) and annual (VAR 3M) reports for the Department of Tourism (DOT). |
| IT Personnel | Register enterprises and LGU personnel, send sign-in invitations, resolve help and change requests (including approving business email changes), keep cameras and desktop apps sending data, and maintain system settings. |

Personnel work mainly at desktops and laptops in city hall. They also use phones when they are
away from their desks, both to check on things (alerts, a request, a late report, a place on the
map) and to do real work. Every portal function must work fully on desktops, laptops and phones;
the phone is a convenience, never a reduced version.

**Enterprise operators** (resorts, museums, parks, malls, food parks, sports centers and other
attractions registered with the city) use the desktop app. They connect the establishment's
cameras, watch live visitor counts and occupancy, prepare and send the monthly report, and ask
the LGU for help. Their computer may be modest and their connection unreliable.

## Product Purpose

TANAW connects visitor monitoring at each establishment with the city's tourism reporting.
Cameras at an enterprise's entrances count arrivals and departures on site; the enterprise sends
its monthly report; LGU Staff review and consolidate the reports into the DOT forms; Admin and IT
keep the network of enterprises, accounts and cameras healthy.

Success means the city's monthly and annual DOT reports are complete, on time and traceable to
the enterprise submissions behind them, and that personnel can see and act on what needs
attention without hunting for it.

## Positioning

TANAW is the City of San Pedro's own record of tourism activity: counts come from cameras at the
enterprises themselves, processed on the enterprise's computer, and flow into the same DOT report
formats (VAR 2M and VAR 3M) the city already files. It is a civic record, not a marketing or
booking product.

## Operating Context

- City hall offices on desktop and laptop browsers; phones (iOS Safari and Android Chrome) when
  personnel are in the field or away from their desks.
- Enterprise computers running the desktop app all day, with cameras on the local network.
- Monthly reporting cycle: reports are due on a set day each month; Staff accept or return each
  one, remind late enterprises, then generate the consolidated report. Annual reports roll up the
  year.
- Requests (help, camera problems, account and business email changes) move between enterprises,
  IT and Admin as threaded conversations with statuses.
- Philippine context: San Pedro barangays, +63 phone numbers, Philippine time, English-language UI.

## Capabilities and Constraints

- Role-based portals for Admin, Staff and IT; each role sees only its own pages and actions.
- Camera video is processed on the enterprise computer and never uploaded; unique visitors are
  estimated by appearance matching without facial recognition. Visitor figures are estimates that
  depend on lighting, placement and configuration.
- Pending report submissions survive connection drops and retry while the desktop app is open
  and signed in.
- Lists show five records a page with Previous and Next; keep this wherever it exists.
- The consolidated report documents follow the DOT form layouts and must be preserved exactly.
- Terminology: "enterprise" (a registered establishment), "place", "barangay", "submission",
  "consolidated report", "request", "personnel".
- Pre-production: development databases are disposable (see AGENTS.md); there is no live user
  data yet.

## Brand Commitments

These are binding. Exact values live in [DESIGN.md](DESIGN.md); change them there, in step across
both apps.

- **Identity:** the TANAW eagle logo; the voice of an official, exact and calm civic record where
  the counts are the content. Plain sentence-case English that names things the way LGU
  personnel do.
- **Color:** Civic Green is the only fill for primary actions, selected states and "on"; green
  text and outlines carry the rest of the green. Seal Gold appears only as thin accents, once or
  twice a screen, never as a fill. Light and dark themes are both first-class.
- **Type:** Bai Jamjuree for the wordmark and page titles, Inter for everything else, both
  bundled locally. Tabular figures for counts.
- **Layout:** flat, open pages on the green-washed page background, divided by hairlines and
  spacing. No decorative cards or boxes around content that does not need them.
- **Phones:** a real mobile layout built from shared phone tokens (type scale, gutter, 44px
  touch targets, spacing), never a scaled-down desktop page and never a global scale transform.
  Browser zoom and text scaling stay enabled.
- **Liquid Glass:** reserved for the navigation layer on phones: the floating tab bar and its
  moving lens, the menu that grows from the Menu tab, and the unsaved-changes bar (the approved
  reference implementation). Glass refracts what is beneath it where the browser allows and falls
  back to frosted glass elsewhere; it never covers text that is being read or typed.
- **Geometry:** concentric corners everywhere one shape sits inside another: outer radius equals
  inner radius plus the padding between them.
- **Motion:** quick, purposeful and interruptible; it follows the finger or the triggering
  control, uses restrained springs without showy bounce, and honours reduced motion and reduced
  transparency.
- **Desktop stays as approved:** work on the phone layout must not change the desktop website or
  the desktop app; verify by comparing screenshots pixel for pixel.

### Approved decisions to keep

- The floating Liquid Glass tab bar on phones for all three portals, with a glass lens on the
  current tab, and a Menu tab that opens the account menu.
- The sign-in page as a compact floating panel over the San Pedro arch photograph.
- Foot bars (unsaved changes, request reply, Generate consolidated report) float above the tab
  bar inside the page gutter and rise above the on-screen keyboard.
- The IT request reply box rests as one field until tapped.
- Five records per page with Previous and Next.

### Avoid

- Cards wrapped around list rows, stats or sections; oversized controls, badges or type on phones.
- Bottom sheets for simple choices and dropdowns; footers glued to the bottom of a dialog.
- Glass used as decoration, glass behind body text, and blur passed off as refraction.
- Bounce and elastic easing, animations that jump, restart or appear from an unrelated place.
- Side stripes, gradient text, generic SaaS hero patterns and other template defaults.
- Truncating names, emails or option labels to fit; hiding overflow instead of fixing layout.
- Hick's Law is deliberately excluded from TANAW's UX laws; do not apply or cite it.

## Evidence on Hand

- Logo: `frontend-tanaw/assets/tanaw-logo.png` and `desktop-tanaw/assets/tanaw-logo.png`.
- Fonts: bundled in each app's `public/fonts` (SIL Open Font License).
- Sign-in photograph of the San Pedro welcome arch under `frontend-tanaw/public/images/`.
- Mock data for tests in `frontend-tanaw/tests/e2e/support/`. There are no real visitor figures,
  testimonials or usage statistics yet; do not invent any.

## Product Principles

1. **The record comes first.** Counts, statuses and dates are the content; chrome stays quiet so
   they read at a glance.
2. **Every device does the whole job.** A phone may arrange things differently, but no task is
   missing or harder in substance than on a desktop.
3. **Show what needs attention.** Late reports, cameras not counting and requests waiting on
   someone surface where the person already looks, with the next action beside them.
4. **Trust through traceability.** Every consolidated figure can be followed back to the
   enterprise submission it came from.
5. **Preserve what works.** Refinement keeps approved behavior, workflows and the desktop look;
   change is earned, not churn.

## Accessibility & Inclusion

- Conformance target: **WCAG 2.2 AA** for the web portal.
- Touch targets at least 44px on phones (beyond the 24px AA minimum); visible 2px focus rings on
  every control.
- Text contrast meets AA in light and dark themes, including text over glass.
- Inputs are at least 16px on touch devices so iOS does not zoom; pinch zoom and text scaling are
  never disabled.
- Reduced motion, reduced transparency, increased contrast and forced colors are honoured.
- Performance is part of access: glass and motion must stay smooth on modest phones and fall back
  gracefully when the device has no GPU acceleration.
