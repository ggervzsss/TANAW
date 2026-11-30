# Development Dataset

`scripts/mockdata-on` fills a local TANAW setup with a realistic history of
nine San Pedro, Laguna enterprises, so the portal and the desktop app can be
reviewed with real-looking data. `scripts/mockdata-off` removes it again.
Both have PowerShell versions (`scripts/mockdata-on.ps1`,
`scripts/mockdata-off.ps1`).

The data follows TANAW's real formats and workflows: real Enterprise IDs,
`REP-` report IDs, `CON-` final report codes, `ALT-` alert codes, opening
hours, camera setups and report reviews. Nothing in it is labelled as sample
data.

## Before you run it

- Start the Docker stack (`docker compose up -d`) with the development
  accounts enabled (`TANAW_SEED_DEVELOPMENT_ACCOUNTS=true`). Reports are
  reviewed and consolidated by the existing Staff account, so the command
  stops if there is none.
- Quit the TANAW desktop app (tray menu, then stop `npm run dev`). The script
  refuses to run while the desktop or its ML service is running.
- Install the desktop's Python tools once (`desktop-tanaw/ml-service`, see
  SETUP.md), because the desktop data is written by that service's tool.

## Commands

From the repository root:

```shell
./scripts/mockdata-on
./scripts/mockdata-off
```

`mockdata-on` does three things:

1. `docker compose exec -T backend uv run mock-data on` replaces any earlier
   dataset in PostgreSQL in one transaction and writes the desktop bundle to
   `backend-tanaw/.mock-data/desktop-bundle.json` (ignored by Git).
2. `npm --prefix desktop-tanaw run mock-data -- seed --bundle ...` rebuilds the
   desktop enterprise's local database from that bundle and checks every
   day's totals against the backend's figures.
3. `docker compose exec -d backend uv run mock-data feed` starts live
   check-ins: every 30 seconds each open enterprise reports its counts through
   the real telemetry path, so the portal keeps moving.

It prints the sign-in details at the end. Every enterprise account uses the
password `Tanaw enterprise desk 2026`, or the value of
`TANAW_MOCK_ACCOUNT_PASSWORD` in the backend's environment.

Running `mockdata-on` again replaces the dataset with a fresh one as of the
new time. It stops without changing anything if one of its email addresses,
names or Enterprise IDs already belongs to an account you created yourself, or
if Staff already have a consolidated report open for one of its months.

`mockdata-off` removes everything the dataset created, including requests,
reports and alerts that belong to its enterprises, then deletes the desktop
enterprise's local data on this computer. Live check-ins stop by themselves
within 30 seconds. Accounts and data you created yourself are not touched.

Other backend commands, run with `docker compose exec backend uv run
mock-data ...`:

| Command | Purpose |
| --- | --- |
| `status` | Show whether a dataset is loaded and its latest check-in |
| `on --now 2026-11-30T18:00:00+08:00` | Generate as of a fixed time, for repeatable checks |

## What it contains

### Time range

History starts on January 1, 2024 and runs up to the moment the command is
run (Philippine time). Today only has visitors from each place's opening time
up to now. After that the feeder, or the real desktop app, carries on.

Every past day is generated from fixed seeds, so the history is the same each
time; only today depends on the time of the run.

### Enterprises

| Enterprise | Barangay | Hours | Cameras |
| --- | --- | --- | --- |
| Balon ni Lolo Uweng (desktop) | Landayan | Daily 07:00–20:00 | Main Gate, Side Gate |
| San Pedro Apostol Parish | Nueva | Mon–Sat 05:30–20:00, Sun 05:00–21:00 | Church Main Door, Side Door |
| Lolo Uweng Pilgrim Church | Landayan | Daily 05:00–20:00 | Front Entrance, Garden Shrine |
| Tricia's Bar & Lounge | Nueva | Tue–Sun 16:00–24:00 | Entrance |
| Hallow Ridge Filipinas Golf Inc. | San Antonio | Tue–Sun 06:00–18:00 | Clubhouse Entrance, Driving Range |
| Pacita Complex Mall | Pacita I | Daily 10:00–21:00 | Main, North Wing and Parking Entrances |
| San Pedro Public Market | Poblacion | Open 24 hours | Main Entrance, Wet Section Entrance, Dry Goods Hall |
| Sampaguita Gardens | Sampaguita | Daily 06:00–19:00 | Park Gate, Picnic Grove |
| Riverside Sports Center | Riverside | Daily 06:00–22:00 | Lobby Entrance, Court Area |

Their email addresses use the reserved `.example` domain, so no email can
ever be delivered to them, even with Brevo configured, while TANAW's email
check still accepts them when the accounts are edited. Visitor numbers follow each
kind of place: church mass peaks, mall evenings, market mornings, weekends,
December and summer seasons, and slow yearly growth.

The LGU side uses the existing development accounts (`it@email.com`,
`admin@email.com`, `staff@email.com`); no LGU account is created.

### Reports

TANAW shows a month as Missing only once its due date (the report due day
setting, 10 by default) has passed. M below is the latest such month: the
month just closed after its due day, or the one before it until then. C is
the current month.

| Months | Enterprise reports | Final report (VAR2M) |
| --- | --- | --- |
| Before M−2 | All nine submitted and consolidated | Finalized |
| M−2 and M−1 | Eight submitted and consolidated; Balon ni Lolo Uweng missing | Draft, 8 of 9 |
| M | Five consolidated, two accepted after the Draft and Ready to Consolidate, one late report Pending Review (with an unread Staff notification); Balon ni Lolo Uweng missing | Draft, 5 of 9 |
| C−1 before its due day | The places that have sent theirs so far, Pending Review or Ready to Consolidate | None yet |
| C | In progress | None |

So on the desktop, Balon ni Lolo Uweng shows the three latest overdue months
as Missing and the months after them as Pending. For example, a run on
November 30 shows August, September and October as Missing and November as
Pending. A run on December 1 shows the same Missing months, with November and
December Pending, because November is not due until December 10.

Submissions, reviews and report generation all happen during office hours
(08:30 to 17:00), so a run early in the morning of the 1st has nothing yet for
the month that just closed. Annual reports (VAR3M) come from the Finalized
months: 2024 and 2025 are complete and the current year is partial.

### Desktop enterprise

The desktop holds Balon ni Lolo Uweng's own counting history for the last 181
days, which is what the app keeps, along with its sent reports. Every visit is
recorded per visitor, so its daily totals and its sent reports match what the
portal shows.

Visitor origins are filled in for every open day of the unsent months, except
today and the three days before it. For example, a run on November 30 leaves
November 27, 28 and 29 to be filled in. Its two cameras are configured but
cannot connect, so they show as stopped until you point them at real
cameras.

The desktop data is built in a staging folder and swapped in only after every
day has been checked, so a failed run leaves the previous data as it was. The
tool only replaces a local folder that it created itself. If the enterprise's
folder holds data from somewhere else, it stops and prints the
`npm run local-data -- clear` command that deletes it.

### Monitoring

All nine places have check-ins for the last 42 days, every 15 minutes while
open, and every 5 minutes today. A desktop app stays on outside opening hours,
so places that are closed at the run time also checked in during the last
hour, and the feeder keeps every place checking in. Every place shows as
connected.

One problem is set up: at San Pedro Public Market, the Wet Section Entrance
camera stopped returning frames 50 minutes before the run (it is open around
the clock). It shows as not counting, with an active Camera Not Counting
alert, until the dataset is replaced or removed. Every other camera works.

## Known limits

- VAR2M "This Municipality" cells are blank, exactly as for reports sent by
  the real desktop today, because the desktop does not send that split.
- A backend restart stops the live check-ins. Run `mockdata-on` again, or
  start them with `docker compose exec -d backend uv run mock-data feed`.
- Balon ni Lolo Uweng's figures for today stop at the run time, because from
  then on its own desktop app counts. Once that app signs in and checks in,
  the feeder leaves the enterprise to it. Its two cameras cannot stream, so the
  portal then shows them as stopped. That is a second camera problem, until
  you point them at real cameras.
- The desktop keeps which cameras were started, and their saved passwords,
  outside the enterprise folder. If you started Balon ni Lolo Uweng's cameras
  before a re-run, TANAW tries to start them again with those settings.
- `mockdata-off` refuses to run when Staff have consolidated a report from an
  enterprise you created into one of the generated months. Removing it would
  leave that report without its final report. Reset the database instead
  (`docker compose down -v`).
- The generated history is dated from 2024, so it is older than the
  development Staff account that reviewed it.
