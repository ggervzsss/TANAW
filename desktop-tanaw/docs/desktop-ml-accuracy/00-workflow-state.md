# Workflow State: Desktop ML Accuracy Cycle

Updated: 2026-11-28

## Configuration

| Item | Value |
| --- | --- |
| Checkout | `/home/ggervzsss/Projects/TANAW` (main checkout, no worktree) |
| Branch | `desktop-ml-improvements` |
| `START` | `1962487c206a8a94e0c34ad6d2a2302f6c15b132` ("feat(desktop): harden camera lifecycle, backup integrity and ML throughput") |
| Working tree at start | Clean apart from untracked `desktop-tanaw/docs/desktop-ml-accuracy/` (this cycle's docs) |
| Review diffs | `git diff 1962487c` (nothing is committed during the cycle) |
| Ground truth | Templates only; every `source_people` value is `null` in both clips. **E3 unavailable.** |
| Ignored evaluation dirs | `clips/`, `cache/`, `ground-truth/`, `results/` confirmed ignored by `ml-service/evaluation/.gitignore` |

## Agents

| Agent | Provider / model | Effort |
| --- | --- | --- |
| Orchestrator, architectural reviewer | Anthropic `claude-opus-5-5` (this session) | high |
| Validator, implementer | Codex `gpt-6.2-sol` via T3 `delegate_task`, shared checkout | high |

## Phase

**CYCLE COMPLETE (2026-11-29).** Final tree `7b1731449c75de63ca8f88ada5445e2c74187965` (temporary index; uncommitted).
- FR-1, FR-2 and FR-4 are fixed by Codex, reviewed by Claude. Claude's ML gates after the last source edit: 803 passed, 5 xfailed; `ml:bundle` passed (contract 7).
- FR-3 is kept and disclosed; flagged for the owner. FR-5..FR-9 are fixed in the docs.
- `09-validation.md` and `11-final-report.md` are final. The PR text and commit message were given to the user. Nothing is committed.
**Phase 6: final review triage (2026-11-29, Claude under the owner delegation).** Codex's verdict in `10-final-review-codex.md` was "not ready" (FR-1..FR-9).
- **Fix-round task.** FR-1, FR-2 and FR-4 (code defects) are delegated to Codex: `node:delegated-task:command%3Amcp%3A399c0478-337d-4cb2-b2df-e5523d30f181%3Adelegate-task%3A13c0a91d-8c5c-413c-b247-59db09770af9`.
- **FR-3:** keep and disclose. Local observation rows already held per-observation sex evidence at START (`establishment_schema.py` `sex_logit_sum`). Batch H adds per-view granularity in the same row and retention. It is never exposed in any API, UI, report, backup or log, and is needed to compute the daily totals. The report wording is corrected and the item is flagged for the owner to revisit.
- **FR-7:** fixed by Claude. The Phase 5 exports moved to `phase-5/.trees`, and the plain `uv run mypy .` passes on 197 files.
- **FR-5, FR-6, FR-8 and FR-9:** Claude corrects the docs after the fix round.
**Phase 6 step 1 delegated (2026-11-29):** Codex final independent review of `git diff 1962487c` → `10-final-review-codex.md` (review only, no source edits), task `node:delegated-task:command%3Amcp%3A273d848e-9f4f-4ab0-b22e-e086a0b0d4f9%3Adelegate-task%3A434a1904-8f15-448e-8f60-bccc83a373ac`. Next: fix or disclose its findings, re-run affected gates, finish `11-final-report.md`, then the PR text and commit message.
**Phase 5 DONE (2026-11-29, Claude)**, snapshot `post-phase-5` `e195363b48a223c857ab51f1f5c7a95c025e4b72` (docs only since post-I). See `09-validation.md`.
- Replays post-A1 → post-I; browser e2e 70 passed; Electron 7 passed on re-run (one intermittent pre-existing race recorded).
- `ml:bundle` passed (contract 7); the installer was not built (no production `VITE_API_BASE_URL`).
- START → final benchmark: 1 camera +5.6%; 4 cameras −2.1% (or −9.5% without START's first window).
- `11-final-report.md` is drafted.
- Next: Phase 6. Delegate the Codex final review after its reset (≈ 6:04 PM); if it is unavailable, Claude writes a disclosed review. Then the PR text and commit message.
**Batch I ACCEPTED at round 0 (2026-11-29; Claude self-review after takeover)** on tree `post-I`, with source equal to `I-interrupted` `268b0cc2`. Contract is 7.
- Claude gates: ML 796 passed, 5 xfailed; desktop 516 tests; targeted browser Playwright 23 passed.
- Soak, lock probe, replays (no count change) and G5 (4-camera pass) were all run by Claude.
- See `08-batch-I-review.md`. **All implementation batches are done. Next: Phase 5.**
**Batch I: Codex hit its usage limit (2026-11-29; "try again at 6:04 PM"). CLAUDE TAKES OVER under the owner override.** Codex's last message: "The WAL probe measured raw publication at 300 ms on post-H and under 1 ms on the candidate. Model status took 298 ms and 17 ms, respectively. The four-camera tests still show similar progress across cameras, so I've kept the detector scheduler and moved the doorway writes out of the capture/status lock." Claude stopped the orphaned targeted Playwright run (vite preview :5175, headless Chromium), the replay script `batch-i/.replay-run.sh` and a wait-then-benchmark script. Their outputs are void. Claude snapshotted `I-interrupted` `268b0cc2` (+613/−113 across 28 files; contract bumped to 7). From here Batch I is finished by Claude, labelled as Claude's work. The review is a self-review, and that is disclosed.
**Batch I round 0 delegated (2026-11-29)** to Codex `gpt-6.2-sol` high (F-24, F-25, F-26; soak first; G4 pre-approved for counters, contract 6 → 7 if the shape changes), task `node:delegated-task:command%3Amcp%3Aa5d5f323-e34b-4412-8f67-eae2c3699f41%3Adelegate-task%3A53b9a382-e5d0-4f06-b1d8-c9ff3e45cbe6`. Base tree `post-H` `bc3d6007` plus the H review docs. Next: snapshot `post-I`, re-run the gates and review it in `08-batch-I-review.md`. Then Phase 5.
**Batch H ACCEPTED at round 0 (2026-11-29)** on tree `post-H` `bc3d6007`. Claude gates: ML 792 passed, 5 xfailed; desktop 516 tests. No defect. G5 is not exercised (synthetic stream), so its cost joins the Phase 5 real-clip run. See `08-batch-H-review.md`. Next: Batch I.
**Batch H round 0 delegated (2026-11-29)** to Codex `gpt-6.2-sol` high (F-17 provenance dedup; F-16 recorded only, per owner), task `node:delegated-task:command%3Amcp%3A814d3b27-d675-4c29-a7d9-a2dc621466a9%3Adelegate-task%3A19697b46-970d-4eab-8381-9af91ae01a99`. Base tree `post-G-c` `f311d2bf` plus the G-c review docs. Next: snapshot `post-H`, re-run the gates and review it in `08-batch-H-review.md`.
**Batch G-c ACCEPTED at round 0 (2026-11-29)** on tree `post-G-c` `f311d2bf`. Backup format is 2 and the contract is 6.
- Claude gates: ML 786 passed, 5 xfailed; desktop 516 tests; backend 471 passed, 90 PostgreSQL tests skipped locally (Codex ran all 89 PostgreSQL cases); portal 328 tests.
- Portal `lint:tailwind` fails on the unchanged `dashboard.css:260`. Decision under the delegation: leave it unfixed and report it as pre-existing.
- See `08-batch-G-c-review.md`. Next: Batch H.
**Batch G-c round 0 (resumed) delegated (2026-11-29)** to Codex `gpt-6.2-sol` high, task `node:delegated-task:command%3Amcp%3Ad4deb858-3a47-4c55-9225-11dc0694427d%3Adelegate-task%3Aa0d2bb88-188f-4523-93c0-1472eda39908`. Before delegating, Claude confirmed the tree equals `G-c-interrupted` `02a33516` apart from this file and that nothing ran.
**STOPPED: Codex usage limit during Batch G-c round 0 (2026-11-29). Resume after the reset (Codex said 4:17 PM).** Task `node:delegated-task:command%3Amcp%3Ab1fae200-f4f0-44ff-8a32-841136a0546e%3Adelegate-task%3Addd54dbb-5c63-4778-8400-69249fc2e5c6` failed. Its last message: "The browser run caught a fixture mismatch in the new Reports test. It opened November while the mock marked an October day. I corrected the fixture to exercise a same-day November restore. The portal lint failure points to an unchanged Dashboard stylesheet, and I'm checking it against the post-G-b export." Claude stopped the orphaned base-tree Playwright run (`trees/.post-g-b-browser`: playwright, `vite build`, preview on :5195); nothing is left running. Claude snapshotted `G-c-interrupted` `02a33516` (+1003/−131 across 38 files: ML service, renderer, backend schema/backups and tests, both generated `api.ts`, contract bumped to 6). None of it is reviewed or gated. No other model was substituted. **Resume:** check that the tree equals `02a33516` apart from this file and that nothing runs. Then delegate a NEW Codex task, "Batch G-c round 0 (resumed)": the same G-c brief, plus a note that partial work exists (`git diff 127238a8 02a33516`, base `pre-G-c` `127238a8`), the last message above, and that every interrupted gate or Playwright result is void and must be re-run. Then snapshot `post-G-c`, re-run the gates and review it. Then H, I, Phases 5 and 6.
**Batch G-c round 0 delegated (2026-11-29)** to Codex `gpt-6.2-sol` high (F-18, F-19: backup v2 checkpoint, desktop and backend; contract 5 → 6 if the local shape changes), task `node:delegated-task:command%3Amcp%3Ab1fae200-f4f0-44ff-8a32-841136a0546e%3Adelegate-task%3Addd54dbb-5c63-4778-8400-69249fc2e5c6`. Base tree `post-G-b` `03817959` plus the G-b review docs. Next: snapshot `post-G-c`, re-run the ML, desktop, backend and (if touched) portal gates, and review it in `08-batch-G-c-review.md`.
**Batch G-b ACCEPTED at round 0 (2026-11-29)** on tree `post-G-b` `03817959`. Contract is now 5. Claude gates: ML 777 passed, 6 xfailed; desktop type and lint pass, 512 tests. No defect. See `08-batch-G-b-review.md`. Next: Batch G-c.
**Batch G-b round 0 delegated (2026-11-29)** to Codex `gpt-6.2-sol` high (F-22, F-23; G4 pre-approved, contract 4 → 5 if the shape changes), task `node:delegated-task:command%3Amcp%3Af83a02a9-e841-4485-b58a-7bc6fe0e05b4%3Adelegate-task%3A138a1a60-2690-4f51-a61e-b77c5e25a104`. Base tree `post-G-a` `31cf4d03` plus the G-a review docs. Next: snapshot `post-G-b`, re-run the ML and desktop gates and review it in `08-batch-G-b-review.md`.
**Batch G-a ACCEPTED at round 0 (2026-11-29)** on tree `post-G-a` `31cf4d03`. Claude gates: 773 passed, 6 xfailed. No defect found. G5 is unmeasurable on this host, and the 4-camera doorway joins E and F in the Phase 5 quiet-host run. See `08-batch-G-a-review.md`. Next: Batch G-b.
**Batch G-a round 0 delegated (2026-11-28)** to Codex `gpt-6.2-sol` high (F-20, F-21 in full), task `node:delegated-task:command%3Amcp%3A2d90a54d-3646-4c7a-aec1-3000d67c22dd%3Adelegate-task%3A08a0d6e3-6704-4e54-b6a4-44a79ab841a4`. Base tree `post-F-r2` `cabd0b25` plus the Batch F closing docs. Next: snapshot `post-G-a`, re-run the gates and review it in `08-batch-G-a-review.md`.
**Batch F ACCEPTED (2026-11-28)** on tree `post-F-r2` `cabd0b25`. The owner answered G6 with "Accept with disclosure (Recommended)". Limitations are carried in `08-batch-F-review.md` (Closing). Next: Batch G-a.
**OWNER GATE G6: Batch F (2026-11-28).** Round 2 (resumed) completed (task `node:delegated-task:command%3Amcp%3A0b987824-c00f-4876-896e-81449add714f%3Adelegate-task%3Ae74963f1-9c0a-434e-b37a-e26e0058d927`). Claude snapshotted `post-F-r2` `cabd0b25` and re-ran the gates (759 passed, 6 xfailed), and found no code defect. Unidentified entries (0) and fast admissions (620 vs 1,138) meet the acceptance criteria. Doorway consensus share (45/100 vs 68/100) and the doorway-clip Open Space Fast sync/bounded gap (22/24) do not. Both trace to the per-camera fast budget. See `08-batch-F-review.md`, Round 2 closing. Waiting on the owner.
**Batch F round 2 (resumed) delegated (2026-11-28)** to Codex `gpt-6.2-sol` high, task `node:delegated-task:command%3Amcp%3A0b987824-c00f-4876-896e-81449add714f%3Adelegate-task%3Ae74963f1-9c0a-434e-b37a-e26e0058d927`. Before delegating, Claude confirmed the tree equals `F-r2-interrupted` `74218c4a` apart from this file and that no replay, trace, pytest or benchmark ran. The host rebooted before resume, which cleared the session scratchpad (Phase 0 scratch evidence and `trees/boundaries.txt`); Claude rebuilt the boundary list from the table below, and Phase 0 numbers survive in `01-environment-and-baseline.md`. Earlier stop: Codex usage limit during round 2 (2026-11-27), task `node:delegated-task:command%3Amcp%3A744f4672-ea62-4344-ade5-e24b72a5847e%3Adelegate-task%3A43c38012-c9a1-48c3-b127-7a65f4491c76`; its partial bank in `camera_manager.py`, `models.py`, `tripwire_counter.py`, `async_worker.py` is unreviewed and its `batch-f/round-2/` outputs are void. Round 1 (`a6d21278`) passed Claude's gates (752 passed, 6 xfailed). Next: snapshot `post-F-r2`, re-run the gates, review (last round before G6), then G-a → G-b → G-c → H → I, Phases 5 and 6.
**Batch E ACCEPTED (2026-11-27)** on tree `post-E-guarded` `00c99e28`. The guarded variant was re-applied (task `node:delegated-task:command%3Amcp%3A86b8f506-184c-4aef-8f77-9b50762f1b61%3Adelegate-task%3Acadd6e29-8bf6-474f-acb9-8d56108d6d0d`) and byte-matches the export. Claude gates: 727 passed, 8 xfailed. Limitations are carried in `08-batch-E-review.md` (Closing). Pending for Phase 5: the 4-camera benchmark on a quiet host.
**OWNER GATE G6: Batch E continuity policy (2026-11-27).** The paired-line measurement (task `node:delegated-task:command%3Amcp%3Abcbdf992-07db-4840-ad03-c7932e566170%3Adelegate-task%3Aba2472d5-3036-4f0b-a5b7-943f1580b503`) completed. Claude re-ran the gates on `1acccc62` (741 passed, 5 xfailed) and confirmed no `app/` runtime change. On the desktop default paired lines, E-r2 has 0 P, 4 L and 0 recoveries against post-D, with 5 fps entries/exits 27/14 → 21/10 and live-shaped 12/7 → 10/2. Owner answered "One narrow round (Recommended)": round 3 = post-D stitching + tie rejection + no counted-history inheritance; if losses > recoveries, fall back to reverting the continuity with no further round. Round 3 delegated to Codex (task `node:delegated-task:command%3Amcp%3Afc572997-758d-4864-b616-adb733365d21%3Adelegate-task%3A73f6384d-0732-45fa-9339-732f3558e239`). Continuity policy decision (`08-batch-E-review.md`, Paired-line closing).

| Step | Owner | Status | Task id |
| --- | --- | --- | --- |
| Phase 0 precondition, START recorded | Claude | done | - |
| Phase 0 gates at START (ML 5/5, pytest 571; desktop type/lint/502 tests) | Claude | done | - |
| Phase 0 replays at START (scratchpad `baseline/replays/`) | Claude | done | - |
| Phase 0 benchmark at START (1 and 4 cameras) | Claude | done: 4.95 fps (1 cam), 0.92–0.94 fps (4 cams), see `01-` | - |
| Phase 2 Codex validation `04-codex-validation.md` and strict-xfail reproductions | Codex `gpt-6.2-sol` high | done. 5 Confirmed, 8 Revised, 0 Refuted. Confirmed CXA-004, CXA-021 and CXV-001. ML gates 5/5. | `node:delegated-task:command%3Amcp%3A33d3c732-22ee-427f-9047-d8c3671aeaab%3Adelegate-task%3A5bc9d3c1-ff92-40a9-a594-a6c14b758816` |
| Phase 1 Claude review `02-claude-architecture-review.md` | Claude | done (CL-ACC-001..013) | - |
| Phase 1 Codex blind audit `03-codex-blind-audit.md` | Codex `gpt-6.2-sol` high | done (CXA-001..024: 10 High, 12 Medium, 2 Low) | `node:delegated-task:command%3Amcp%3Ac20d7c75-ab4a-4c6a-91fb-4280aa28c044%3Adelegate-task%3Ad5d8aa5c-855e-43aa-bfcb-46b69feb6860` |

Scratch evidence (outside the repo, session scratchpad
`/tmp/claude-1000/-home-ggervzsss-Projects-TANAW/f45039d2-d7fb-4840-9cfe-9c25334e2e51/scratchpad/`):
`baseline/ml-gates.txt`, `baseline/desktop-gates.txt`, `baseline/replays/`, `scripts/run_replays.sh`,
`scripts/iou_gap.py`, `scripts/tracker_cadence.py`. A reboot can clear it; the numbers that matter are
copied into `01-environment-and-baseline.md`.

## Pending decisions (gates)

**Owner override, Codex fallback (2026-11-29):** "would you be able to take over codex's work once it did run out of usage? so that we can really finish the implementation now even if codex runs out usage later." This replaces the prompt's "save the state and stop" rule. If Codex hits its usage limit, Claude does the following:
- stops the orphaned processes, snapshots the tree, and then implements and validates the remaining work itself;
- labels that work as Claude's in every doc, and never presents it as Codex's;
- discloses the loss of independent implementation/review separation in `11-final-report.md`;
- requests the Codex final review (`10-final-review-codex.md`) if Codex is available again by Phase 6.

**Owner delegation (2026-11-29):** "If you have some questions to me regarding options or implementation, please do analyze what is the better to choose so that you wouldn't needed to ask me." From now on Claude decides option and gate choices (G1, G5, G6 and similar) itself. Each decision, its alternatives and its reasoning are recorded in the relevant `08-*` review and here, and disclosed in `11-final-report.md`. This does not cover the following: commits, resets, deploys, deletions, the privacy and footage rules, and the owner-fixed counting model.

Owner answers (2026-11-26, AskUserQuestion):

| Gate | Item | Decision |
| --- | --- | --- |
| G1 | F-05 Open Space presence | **Hold briefly**: a confirmed visit missing for under ~2 analysed intervals (capped) stays in live presence |
| G1 | F-16 sex split display | **No change**: keep the current display (evidence share not shown, no threshold) |
| G1/G2 | F-16 fast sex head | **Keep fast**: both heads keep feeding reported figures |
| G4 | F-15 per-track sex | **Remove and bump** the local ML API contract version |
| G1+G4 | F-18/F-19 restore | **Carry forward and disclose**: the backup stores the doorway balance (desktop and backend format change); reports disclose that dedup restarted after a same-day restore |
| G1 | F-07 midnight | **Every day present**: a qualified Open Space visit counts on each business day it was inside the zone |

| G4 | F-22/F-23 sync API and new health/ReID counters | **Approve all**, contract bump in each batch that changes shape |

Claude re-ran the ML gates after Phase 2: all pass, pytest 579 passed, 18 xfailed.

## Changed files per batch

Batch boundary trees (temporary-index snapshots, real index untouched; list in scratch `trees/boundaries.txt`):

| Boundary | Tree | Contents |
| --- | --- | --- |
| START | commit `1962487c` | previous cycle |
| pre-A1 | `41f5395ebbb4ace7e82183009b591c5eb468df69` | START + this cycle's docs + `tests/test_accuracy_reproductions.py` |
| post-A1 | `ff09100425911eaf08e7fa4a71a80d5e61b0041d` | Batch A1 (reviewed, accepted; `08-batch-A1-review.md`) |
| post-B | `9f68227b62a6d9512ca89438d28694d6a6bd1c22` | Batch B (accepted; `08-batch-B-review.md`; contract 4) |
| post-A2 | `cba32c3eed12bd8ad96057a2986c5ae777f37d78` | Batch A2 (accepted; `08-batch-A2-review.md`) |
| post-C-r1 | `7eaa38e33dacf511f19a6370058bdde479c274c6` | Batch C accepted after round 1 (`08-batch-C-review.md`) |
| final | `7b1731449c75de63ca8f88ada5445e2c74187965` | Final tree: post-I + final-review fixes FR-1, FR-2, FR-4 + final docs |
| post-final-fixes | `1a8f60d25d3a6e7bf9e11fbde5088bdaa57d2358` | Codex fix round for FR-1, FR-2, FR-4 (before the Claude doc corrections) |
| post-I | `b0cbbd41169a230f7be5d92b9761cc79fa0a7aa8` | **Batch I ACCEPTED** (source = I-interrupted; Claude completion and self-review; contract 7) |
| I-interrupted | `268b0cc270985f1a12bfd7010ad3eb11f5eebbf8` | pre-I + Codex's UNREVIEWED partial Batch I (soak, lock probe, persistence moved out of the capture lock, ReID outcome labels, alias/binding retirement, contract 7) |
| pre-I | `6409176bd30b5ad32a9e289f1e73ec423fe64be3` | post-H + H review and state docs |
| post-H | `bc3d60073043fbc69bb6e2829f605a1935831a9b` | **Batch H ACCEPTED** (round 0; `08-batch-H-review.md`) |
| post-G-c | `f311d2bfdcbc66579cddb1e2ae3694fee0e1a7b6` | **Batch G-c ACCEPTED** (round 0; backup v2, contract 6; `08-batch-G-c-review.md`) |
| G-c-interrupted | `02a335165ea4695255a4a4544b8e895143ca6eab` | pre-G-c + an UNREVIEWED partial G-c (backup v2, contract 6, backend schema, regenerated clients, tests); gates not run |
| pre-G-c | `127238a83a29872d69b2fd944fd1469adaa6efb6` | post-G-b + G-b review and state docs |
| post-G-b | `0381795973fca96b5165a8750909b4099668577e` | **Batch G-b ACCEPTED** (round 0; contract 5; `08-batch-G-b-review.md`) |
| post-G-a | `31cf4d038b92903d303f27efdc733900706edcfd` | **Batch G-a ACCEPTED** (round 0; `08-batch-G-a-review.md`) |
| pre-G-a | `99de1ea16a73894ba2809822253aff5fa069463c` | post-F-r2 + Batch F closing and owner G6 decision + state; taken just after G-a was delegated |
| post-F-r2 | `cabd0b25fb034c26c892b29789a1e858d7b38c78` | **Batch F ACCEPTED** (round 2; owner G6: accept with disclosure) |
| F-r2-interrupted | `74218c4acb28f3a786ea2223eb0e407131d245f2` | post-F-r1 + Claude's round-1 closing + an UNREVIEWED partial round 2 (pre-crossing bank) |
| post-F-r1 | `a6d212780825c059a8264bd252b479544673a3ae` | Batch F round 1: changes requested (round 2) |
| post-F (r0) | `d2be177e73e017399cfa1f030a3d553badb960d4` | Batch F round 0: changes requested (`08-batch-F-review.md`); G5 failed on 4 cameras |
| F-r0-interrupted | `eabce35cb6bfd2c198a1abf0c8355ce6d88a9fde` | post-E-guarded + Claude's E closing + an UNREVIEWED partial Batch F (pacing, admission, staleness, quality-only, tests); benchmark not finished |
| post-E-guarded | `00c99e28c35d9209c2d69213ad098f7dd61b69ef` | Batch E ACCEPTED (guarded variant: G-tie + G-history, F-09, F-10) |
| post-E-r3 | `2f0a8faed843303c79a81fca33ac39f5e1ac3570` | Batch E round 3: fallback shipped (post-D continuity + F-09 + F-10); gates re-run by Claude |
| E-r3-interrupted | `1bece5b3baf439f222168ec8c783bc57e71bb2e1` | post-E-paired + owner decision + an UNREVIEWED partial round 3 (resolver, counter, camera manager, tests); replays not finished |
| post-E-paired | `1acccc62b0b17133d3a0d41bb5bbdf0795acac9f` | E-r2 + evaluation-only paired-line replay option (no runtime change); waiting on owner gate G6 |
| post-E-r2 | `4af1a109353d05759d24170c9813b75419f20334` | Batch E round 2 (provisional handoff); decision pending the paired-line measurement |
| post-E-r1 | `aefb1467f64f6259d14d69c12b389ac8d6d9afad` | Batch E round 1 (includes the audited partial round); changes requested (round 2) |
| E-r1-interrupted | `56387e000fd097d66c4fd84fcd8224db799f2ef3` | post-E + Claude's E review + an UNREVIEWED partial round 1 (`identity_resolver.py`, `live_replay.py`, `replay_cadence.py`, `replay_tracking.py`, `test_scenarios.py`) |
| post-E (r0) | `d51869d45d486e0293eef43a13c7505ee679d45b` | Batch E round 0: changes requested (`08-batch-E-review.md`) |
| post-D-r2 | `2932e8553c6d25410cb3d7a3a9615d460647f78a` | **Batch D accepted** after round 2 (`08-batch-D-review.md`) |
| post-D-r1 | `5dcca6640f32a9683004c516f25c1174fb522e70` | Batch D round 1: D-R1-1 and D-R1-3 closed, D-R2-1 open |
| post-D (r0) | `03874a15ae1038662973344f7b98b9bd7bea3e34` | Batch D round 0, reviewed: changes requested (`08-batch-D-review.md`) |
| D-interrupted | `e4fec13f339f77d0d35632a1d805a897c83bf7e0` | post-C-r1 + an UNREVIEWED partial Batch D (19 files, +953/−185) |
| C-interrupted | `92e94e9d7d1fff1fd72a03548d20ebcf666281f3` | post-A2 + review/state docs + an UNREVIEWED partial Codex edit to `ml-service/scripts/benchmark_live_pipeline.py` (+80/−18: `--workloads doorway open-space queue-pressure`) |

Batch diff = `git diff <prev-tree> <tree>`. Snapshot command: `GIT_INDEX_FILE=<scratch>/trees/index git read-tree HEAD && GIT_INDEX_FILE=... git add -A && GIT_INDEX_FILE=... git write-tree`.

Phase 2 added `04-codex-validation.md` and
`desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py`. No application fixes.
Ruff lint and format, mypy and Pyright passed. Pytest recorded 579 passed, 18 xfailed
and 37 subtests passed. The focused run with expected-failure markers disabled
produced the 18 intended assertion failures and 8 passing controls.

## Resume point

**Stopped on 2026-11-27: Codex (`gpt-6.2-sol`) hit its usage limit during Batch D** (task
`node:delegated-task:command%3Amcp%3Ae5430169-81b5-469c-a832-2380b7c1249e%3Adelegate-task%3Af08afb9b-f02f-4bfe-945e-02be503a3948`, failed).
Its last message: "The live-manager tests cover midnight attribution, rollback and retry, same-day deduplication, and
finalized reports. In the cadence sweep, two intervals recovered about as many 0.5 fps visits as 2.5 intervals ... I'm
using two intervals with a five-second cap." No result from that task is accepted, and no other model was substituted.

State at the stop:

- Accepted batches: A1, B, A2, C (round 1). The last reviewed tree is `post-C-r1` `7eaa38e3`.
- Tree `D-interrupted` `e4fec13f` holds an **unreviewed partial Batch D**:
  - code: `app/analytics/open_space.py`, `app/camera/camera_manager.py`, `pipeline_manager.py`,
    `app/identity/establishment_registry.py`, `app/storage/repositories/establishment_repository.py`,
    `app/tracking/analysed_interval.py`, `identity_resolver.py`, `scripts/replay_open_space.py`;
  - tests: new `tests/test_open_space_timing.py` plus edits to six test files;
  - docs: three Batch D change-log entries and a started "Batch D results" section in `01-`.
- A check by Claude at the stop (a record, not an acceptance): ruff check and mypy pass, and pytest has 686 passed,
  10 xfailed. Ruff format, pyright, the zone acceptance matrix, the START Open Space replays and the open-space
  benchmark have **not** been verified.
- Carried into Batch E: 2 residual direction-guard losses from C-R1-1.
- Pending for Phase 5: packaged builds (contract 4).
- No commits. Nothing pushed.

**Current resume point (supersedes the list below):** on resume, check that the tree equals `74218c4a` apart from this file and that no replay, trace, pytest or benchmark process runs. Then delegate a NEW Codex task, "Batch F round 2 (resumed)": the same round-2 brief, plus a note that a partial round 2 exists (`git diff a6d21278 74218c4a`; the round-1 closing in `08-batch-F-review.md` is Claude's) and that the outputs under `batch-f/round-2/` are void. It is still round 2, the last before G6. Then snapshot `post-F-r2`, re-run the gates and review it. Then G-a → G-b → G-c → H → I, then Phases 5 and 6.

**Next command on resume (earlier stop, done):**

1. Re-read this file and run `git status`.
2. Check that the tree equals `e4fec13f` (temporary index), and that no stray process is running.
3. Delegate a NEW Codex task, "Batch D (resumed)". Give it the same Batch D brief plus a note that a partial
   implementation exists in the tree. It must audit the partial work against the brief, finish the missing items
   (acceptance matrix, START Open Space replays sync and bounded, open-space benchmark at 1 and 4 cameras, the
   "Batch D results" doc, all five gates) and report.
4. Then snapshot `post-D`, review the diff `post-C-r1..post-D`, re-run the gates. Then E → F → G-a → G-b → G-c → H → I,
   then Phases 5 and 6.
