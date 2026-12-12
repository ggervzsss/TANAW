# Local setup and everyday development

Use this guide after cloning TANAW. Docker runs PostgreSQL, the backend, and
the web portal. The enterprise desktop runs directly on your computer.

Run the commands from the stated directory. Shell commands work on Linux and
PowerShell unless separate examples are shown.

## 1. Install the required tools

| Tool                                                                          | What it is needed for                                                         |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [Git](https://git-scm.com/downloads)                                          | Clone the code and manage changes.                                            |
| [Docker with Docker Compose](https://docs.docker.com/get-started/get-docker/) | Run the local database, backend, and portal.                                  |
| [Node.js and npm](https://nodejs.org/en/download/)                            | Run the desktop and JavaScript development tools. Use Node.js 22.12 or newer. |
| [uv](https://docs.astral.sh/uv/getting-started/installation/)                 | Install Python dependencies and run Python tools.                             |

On Windows, use PowerShell and start Docker Desktop with Linux containers.
Use a short checkout path such as C:\dev\TANAW outside OneDrive.
The supported Windows desktop development target is Windows 10/11 x64.

Check the tools and install the shared local Python version:

```shell
git --version
docker compose version
node --version
npm --version
uv --version
uv python install 3.14
```

The backend uses Python 3.14. The desktop ML service supports Python 3.12 or newer.

## 2. Clone and configure

```shell
git clone https://github.com/ggervzsss/TANAW.git
cd TANAW
```

Create the root .env only if it does not already exist.

Linux:

```shell
test -f .env || cp .env.example .env
```

PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit the private root .env:

| Setting                                         | What to provide                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| POSTGRES_PASSWORD                               | The password for the local database.                             |
| DATABASE_URL                                    | The same database password, using db:5432 as the host and port.  |
| JWT_SECRET_KEY                                  | A long, randomly generated secret for this local environment.    |
| VITE_CARTO_BASEMAP_API_KEY                      | A browser key for the portal's map tiles.                        |
| GEOAPIFY_API_KEY                                | A server-side key for address search.                            |
| BOOTSTRAP_IT_USERNAME and BOOTSTRAP_IT_PASSWORD | Credentials for the first local IT account.                      |
| TANAW_SEED_DEVELOPMENT_ACCOUNTS                 | Keep true to create the template's optional local demo accounts. |
| EMAIL_DELIVERY_MODE                             | Keep log for local email previews without sending real messages. |

Keep the matching DEVELOPMENT\_\* values if you want the optional demo accounts.
With email log mode, leave BREVO_API_KEY blank. To test real email delivery,
configure a Brevo key, a verified EMAIL_FROM_ADDRESS, and brevo delivery mode.

Get the CARTO and Geoapify keys from the project maintainer or your own provider
accounts. Cloning the repository does not supply them. The basic stack can start
without those keys, but map tiles and address search need their configuration
to be fully usable.

Never commit populated environment files. The root .env.example is the local
Compose template; the app-level environment templates serve a different purpose
and should not replace it. URL-encode special characters in the password
inside DATABASE_URL. Keep the Docker hostname db rather than localhost.

Generate a JWT secret on Linux:

```shell
openssl rand -base64 48
```

PowerShell:

```powershell
$bytes = New-Object byte[] 48
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes); [Convert]::ToBase64String($bytes) }
finally { $rng.Dispose() }
```

Copy the generated value into JWT_SECRET_KEY. Use a different value for each
environment.

## 3. Start the database, backend, and portal

From the repository root:

```shell
docker compose up --build -d
docker compose ps
```

| Service                       | Local address                |
| ----------------------------- | ---------------------------- |
| Web portal                    | http://localhost:5173        |
| Backend health                | http://localhost:8000/health |
| Interactive API documentation | http://localhost:8000/docs   |

Follow startup logs when needed:

```shell
docker compose logs -f backend frontend
```

Ctrl+C stops following logs; the containers continue running.

The frontend container polls for saved files when Docker Compose runs from
Windows PowerShell or Command Prompt, because Windows drives do not pass change
events into the container. Elsewhere it uses change events, which cost no CPU
while idle. If saving a frontend file does not reload the portal (for example a
repository on a Windows drive opened from a WSL shell), set
`TANAW_DEV_POLLING=true` in the root `.env` and run `docker compose up -d frontend`.
The frontend log's first line, `File watching: polling=...`, shows the choice.

The first build and dependency installation can take several minutes. A running
container is not necessarily a ready application. Wait until /health responds
and the portal shows its sign-in form before continuing. If either is unavailable,
check the logs before changing account settings.

## 4. Sign in and activate a test enterprise

With the unchanged root template, a fresh database creates:

| Local role           | Username          | Password   |
| -------------------- | ----------------- | ---------- |
| Protected initial IT | default@email.com | default    |
| Additional IT        | it@email.com      | it123456   |
| Admin                | admin@email.com   | admin123   |
| LGU Staff            | staff@email.com   | staffstaff |

Only the initial IT account is protected. Optional demo accounts require
TANAW_SEED_DEVELOPMENT_ACCOUNTS=true. These are local template values; your
environment or an existing account can have different credentials.
Changing startup settings does not reset an existing account.

Sign in as IT Personnel and create an enterprise under **Enterprise Accounts**.
Complete the activation link and choose its password before using desktop login.

In local email log mode, nothing is sent: the backend prints each email to its
log instead. Find the new enterprise's message and copy its activation link:

```shell
docker compose logs backend | grep -A 25 "Email (log mode, not sent)"
```

Confirm the generated Enterprise ID in the account details or desktop Profile.
For example, the seed lolouweng may produce lolouweng_001@tanaw.sanpedro.
The actual sequence may differ.

## 5. Start the enterprise desktop

Open another terminal at the repository root:

```shell
cd desktop-tanaw
npm ci
uv sync --directory ml-service --frozen
npm run models:setup
```

Create .env.local in desktop-tanaw with:

```dotenv
VITE_API_BASE_URL=http://localhost:8000
```

This points the desktop at the local backend. Preserve other values if that
file already exists.

Model setup downloads the detector weights. It needs internet access and can
take several minutes. The appearance-matching (ReID) models and the
male/female heads trained on them come with the repository, so do not
re-export them: `npm run models:setup:reid` keeps existing files and only
exports one that is missing, and replacing them means retraining the heads
(see `desktop-tanaw/README.md`). The first desktop
launch may also download the Electron runtime. Let each command finish successfully
before moving on.

Start the app:

```shell
npm run dev
```

Sign in with the activated enterprise's registered email and chosen password.
Electron starts the local ML service at 127.0.0.1:8765; the development renderer
uses port 5174. You do not need to start the ML service separately.

For live counting, open **Camera Setup** and add a camera with its brand, IP
address, username, and password. TANAW tests the connection and
chooses the video stream itself. Use **Edit Configuration** to place the Entry /
Exit lines (red outside, green inside). The computer
must be able to reach the camera.

## Everyday commands

From the repository root:

| Task                                      | Command                                 |
| ----------------------------------------- | --------------------------------------- |
| Start the existing stack                  | docker compose up -d                    |
| Rebuild and start                         | docker compose up --build -d            |
| Check service status                      | docker compose ps                       |
| Follow backend and portal logs            | docker compose logs -f backend frontend |
| Restart after backend dependency changes  | docker compose restart backend          |
| Restart after frontend dependency changes | docker compose restart frontend         |
| Stop and preserve database records        | docker compose down                     |

From desktop-tanaw:

| Task                            | Command                                                 |
| ------------------------------- | ------------------------------------------------------- |
| Start the desktop               | npm run dev                                             |
| Inspect saved local records     | npm run local-data -- inspect                           |
| Prepare OpenVINO models         | npm run models:setup:openvino                           |
| Verify detector and ReID assets | npm run models:verify -- --profile balanced --reid fast |

Camera recordings and evaluation results belong in the ignored
ml-service/evaluation directories. The replay and evaluation tools expose
their options through --help, for example:

```shell
uv run --directory ml-service python -m scripts.replay_tracking --help
uv run --directory ml-service python -m scripts.evaluate_tracking --help
```

To carry one report through the real ML service, desktop sync, PostgreSQL and
Staff consolidation, run `node scripts/e2e-stack/run.mjs` from the repository
root. Its header lists the prerequisites.

## Load the development dataset

`scripts/mockdata-on` fills the local setup with a realistic history, so the portal and the
desktop app can be reviewed with real-looking data. Every record follows TANAW's own formats
and workflows (Enterprise IDs, `REP-`, `CON-`, `ALT-` and `REQ-` codes, report reviews,
request conversations), and nothing in it is labelled as sample data.

Keep the Docker stack running with the development accounts enabled
(`TANAW_SEED_DEVELOPMENT_ACCOUNTS=true`), quit the desktop app (tray menu, then stop
`npm run dev`), and run from the repository root:

```shell
./scripts/mockdata-on
```

On Windows, use `scripts\mockdata-on.ps1`. The script:

1. replaces any earlier dataset in PostgreSQL in one transaction
   (`docker compose exec -T backend uv run mock-data on`);
2. rebuilds the desktop enterprise's local data from
   `backend-tanaw/.mock-data/desktop-bundle.json` and checks every day against the backend;
3. starts live check-ins (`docker compose exec -d backend uv run mock-data feed`): every
   30 seconds each generated place reports its counts through the real check-in path.

It prints the sign-in details. Enter `desktop@email.com` to sign in to the desktop app with the
generated Lolo Uweng Pilgrim Church account. Every generated account, enterprise or LGU, uses
the password `tanawsanpedro0)` (or `TANAW_MOCK_ACCOUNT_PASSWORD` from the backend's environment, which must
meet TANAW's password rule). The development accounts in `.env` keep their own passwords. Running it again replaces the dataset as of the new time. It stops without
changing anything when one of its names or email addresses belongs to an account you
created, or when Staff already have a consolidated report open for one of its months.

Remove it with `./scripts/mockdata-off` (or `scripts\mockdata-off.ps1`). This deletes
everything the dataset created, including requests, reports and alerts that belong to its
enterprises, deletes the desktop enterprise's local data, and stops the live check-ins
within 30 seconds. It refuses when Staff consolidated a report of an enterprise you created
into one of the generated months; reset the database instead (`docker compose down -v`).
`docker compose exec backend uv run mock-data status` shows whether a dataset is loaded.

**What it contains**

- **Time range:** January 1, 2024 up to the moment of the run (Philippine time). Today has
  visitors only from each place's opening time up to now; after that the feeder, or the real
  desktop app, carries on. Past days come from fixed seeds and are the same on every run.
- **Enterprises:** nine San Pedro places with their own hours, cameras and visitor
  patterns: Balon ni Lolo Uweng, San Pedro Apostol Parish, Lolo Uweng Pilgrim Church (the
  desktop enterprise), Tricia's Bar & Lounge, Hallow Ridge Filipinas Golf Inc., Pacita Complex
  Mall, San Pedro Public Market, Sampaguita Gardens and Riverside Sports Center. Two more
  accounts sit outside reporting: Cuyab River Eco Park (invited) and Estrella Events
  Pavilion (deactivated). Email addresses use the reserved `.example` domain, so nothing can
  be delivered to them, even with Brevo.
- **Reports:** M is the latest month past its due date. Months before M−2 are reported by
  all nine places and Finalized; M−2 and M−1 are Drafts with eight of nine (the desktop
  enterprise is missing); M is a Draft with five, plus two reports accepted after the Draft
  and one late report Pending Review. Until its due date, the month just closed only holds
  the reports sent so far. On the desktop, Lolo Uweng Pilgrim Church shows the three latest
  overdue months as Missing and the months after them as Pending. Annual reports (VAR3M)
  come from the Finalized months.
- **Desktop enterprise:** its last 181 days of per-visitor counting history, its sent
  reports, and report drafts with visitor origins filled in except for today and the three
  days before it. Its one camera, the Front Entrance door, is configured but cannot
  connect, so it shows as stopped until you point it at a real camera.
- **Monitoring:** check-ins for the last 42 days. Every place shows as connected, including
  closed ones (their desktop app stays on). One problem is set up: San Pedro Public
  Market's Wet Section Entrance camera stopped returning frames 50 minutes before the run,
  with an active Camera Not Counting alert, until the dataset is replaced or removed.
  Tricia's Bar & Lounge still runs an older desktop app, so the portal shows that an update
  is available. Hallow Ridge was closed for Severe Tropical Storm Kristine in October 2024,
  and Sampaguita Gardens has a garden renovation closure coming up.
- **IT requests:** every request type in every state. The groups are Desktop app or camera
  problem (with and without a camera), Report problem, Other, Sign-in help (from a linked
  enterprise, an LGU staff member, and people without an account) and Account change
  (business email waiting for verification and verified, contact number, enterprise name,
  approved and declined). The states are not picked up, being handled, resolved, reopened
  and moved, with Admin notes, photos, and New/Updated marks for `it@email.com` and
  `admin@email.com`. The open camera request is the market's fault itself, and the desktop
  enterprise's open request explains its missing months. Two to four resolved requests a
  month go back to 2024.
- **LGU colleagues:** Mark Anthony Reyes and Joanna Villareal (IT), Ma. Cristina Bautista
  (Admin), Angelica Ramos (Staff) are active; Paolo Mendoza's invitation is pending, Jerome
  Castillo's lapsed and Rhea Santiago left. Joanna has an email change only another IT
  account can approve. Their addresses end in `@lgu-sanpedro.example`.
- **Around them:** the activity log (with sign-ins), the email log (finished emails only, so
  the mail worker never sends them), and bell notifications, each written as TANAW writes
  them. Reports are reviewed by the existing development Staff account; no system setting
  value is changed.

**Known limits**

- VAR2M "This Municipality" cells are blank, as for reports sent by the real desktop today.
- A backend restart stops the live check-ins; run `mockdata-on` again or start
  `docker compose exec -d backend uv run mock-data feed`.
- Lolo Uweng Pilgrim Church's figures for today stop at the run time; once its desktop app signs
  in and checks in, the feeder leaves it to the app, and its cameras then show as stopped.
- The desktop keeps which cameras were started, and their saved passwords, outside the
  enterprise folder, so cameras you started before a re-run try to start again.

## Check changes before committing

From frontend-tanaw or desktop-tanaw, install dependencies with npm ci, then:

```shell
npm run lint
npm run type
npm test
```

Frontend tests live in frontend-tanaw/tests, and desktop JavaScript and Electron
tests live in desktop-tanaw/tests. Both use unit and e2e folders to separate
individual checks from browser workflows. Python tests stay in
desktop-tanaw/ml-service/tests. The default npm test command runs unit tests only.

Use npm run test:e2e for browser workflows. From desktop-tanaw, npm run
test:electron checks the real Electron bridge. Browser fixtures do not run
camera inference or replace physical-camera testing.

The frontend's real-backend activation scenario in npm run test:e2e requires
TANAW_E2E_REAL_BACKEND=true, the disposable database and IT account settings
listed in that test, and TANAW_E2E_BACKEND_LOG pointing to the backend's log
file, where log mode prints the activation email.

From backend-tanaw, prepare local Python tools with uv sync --frozen, then:

```shell
uv run ruff check .
uv run ruff format --check .
uv run mypy .
uv run pyright
uv run pytest
```

The same Python commands apply from desktop-tanaw/ml-service after its
dependency setup. PostgreSQL integration tests require TANAW_TEST_DATABASE_URL
pointing to a dedicated disposable test database with the current schema.

After changing backend API schemas, install and run the contract generator
from the repository root:

```shell
npm --prefix backend-tanaw/scripts/contracts ci
npm --prefix backend-tanaw/scripts/contracts run generate
npm --prefix backend-tanaw/scripts/contracts run check
```

Commit the generated types in both clients. Run generation in the monorepo;
each standalone app can build from its committed types without the other
repositories.

## Stop or reset local development data

Quit the desktop through its tray menu and stop npm run dev with Ctrl+C.
Use docker compose down to stop containers while keeping PostgreSQL records.

Close the app before any local-data clear operation:

| Scope                              | Command from desktop-tanaw                                        | What it removes                                                                          |
| ---------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| One enterprise                     | npm run local-data -- clear --enterprise YOUR_ENTERPRISE_ID --yes | That enterprise's complete local database, including camera profiles and reports.        |
| Operational records in all ledgers | npm run local-data -- clear --all-ledgers --yes                   | Operational rows while preserving camera profiles and device preferences.                |
| Full device                        | npm run local-data -- clear --full-device --yes                   | Local databases, saved cameras and credentials, authentication, preferences, and caches. |

Use the Enterprise ID shown in Profile, rather than the login email.
Local resets do not remove central records.

While TANAW remains pre-production, PostgreSQL 0001 and SQLite 001 are the
canonical baselines. Update those directly for schema changes and recreate
disposable local databases. Keep migration infrastructure; do not add later
revisions merely to preserve development data. A restart does not reapply an
edited baseline, and a mismatch is rejected without automatically deleting data.

To recreate the complete disposable Docker database:

```shell
docker compose down -v
docker compose up --build -d
```

This deletes every PostgreSQL account and report in the local Compose volume.
It does not clear desktop data.

## Common setup problems

- **Docker will not start:** start its engine and confirm Windows uses Linux containers.
- **A command is missing:** reopen the terminal after installing tools.
- **PowerShell blocks npm.ps1:** use npm.cmd ci or npm.cmd run dev.
- **Dependency paths are too long:** move the checkout to a shorter path outside synchronized folders.
- **The backend cannot connect:** keep DATABASE_URL on db:5432 and match its password to POSTGRES_PASSWORD.
- **A service port is occupied:** inspect docker compose ps and stop an older instance before starting another.
- **API checks against the local ML service fail:** Electron authenticates that service; use the desktop or local-data inspection rather than unauthenticated requests.
