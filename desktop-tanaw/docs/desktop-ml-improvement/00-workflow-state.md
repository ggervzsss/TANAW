# Workflow State

Updated: 2026-11-26

## Configuration

| Item | Value |
| --- | --- |
| Repository | `https://github.com/ggervzsss/TANAW` (remote `origin`) |
| Base branch | `new-ui` |
| Development branch | `ml-service-improvements` (no upstream set, so a bare `git push` cannot reach `new-ui`) |
| Baseline commit | `ff2ef017c1e8235fb2dc54e5b326935706d5c3a2` (`origin/new-ui` = local `new-ui`) |
| Worktree | `/home/ggervzsss/Projects/TANAW-ml-service-improvements` |
| User checkout (untouched) | `/home/ggervzsss/Projects/TANAW` on `new-ui`, clean |

Git observations at start:

- Local `new-ui` and `origin/new-ui` are identical (0 ahead, 0 behind).
- `origin/main` is strictly behind `origin/new-ui` (7 commits).
- Local `main` (`f16621bd`) holds one commit not on `origin/main` or `new-ui`
  ("feat(branding): use the TANAW eagle across both apps"). Not touched; reported only.
- An unrelated Codex worktree exists at `~/.codex/worktrees/review-pr-43/TANAW`. Not touched.

Workspace preparation (non-destructive): git-ignored model weights
(`ml-service/models/*`) and evaluation clips, ground truth, cache and prior
results (`ml-service/evaluation/*`) were copied from the user checkout with
no-overwrite copies. `uv sync --all-groups` and `npm ci` were run in the worktree.
npm 11 blocked install scripts (esbuild, possibly electron); revisit before Electron E2E.

## Agents

| Agent | Provider / model | Effort | Verified |
| --- | --- | --- | --- |
| A, orchestrator | Anthropic `claude-opus-5-5` (this session) | high | Session config |
| B, peer | Codex `gpt-6.2-sol` via T3 `delegate_task` | high | Smoke test returned `executedModel: gpt-6.2-sol`, effort high, correct worktree, branch and SHA |

Skills discoverable: agent-review, sol-loop, council, impeccable, ui-ux-pro-max, frontend-design.
Council not used (would add no value over direct delegation; no third provider authorized).

## Host

Intel Core i7-7600U (2 cores / 4 threads), 15 GiB RAM, Intel HD Graphics 620,
no NVIDIA GPU, Linux Mint 22.3, ML venv Python 3.14.5 (system python3 3.12.3), Node 24.22.3, npm 11.19.1, uv 0.11.17.
CUDA, TensorRT and NVIDIA-GPU metrics cannot be measured on this host.

## Phase

**Phase 6: complete; ready for human review.** Nothing is committed. The history below is kept
for the record.

Phase 5/6 history: final validation was **interrupted when Codex (GPT-6.2 Sol) hit its usage
limit during the final independent cross-model review** (task "GPT-6.2 final independent review", failed
2026-11-26 ~00:50; limit resets 02:24 local time). No partial result from that task is used.

Round status: Round 1 closed (07). Round 2 closed (08); its follow-up fixes R2F-CX-001..005,
the raw-viewer cadence fix and the API contract bump (2 → 3) were made AFTER Codex's last
completed verification and are **not yet independently verified**.

Completed since Round 2:
- Final idle benchmark: `10-final-benchmarks.md` (scratch baseline worktree, now removed).
- Full gates before the contract bump: ML 5/5 (pytest 570), desktop type/lint/499 tests,
  browser E2E 68 passed, Electron E2E 7 passed, replays unchanged.
- ML API contract bumped to 3 (desktop `electron/ml-service-contract.ts`, ML `app/main.py`,
  test fixtures) because 1B added `/backup/local/pending` and ledger-scoped acks. Gates and
  both E2E suites re-running.

**Resumed 2026-11-26** (user: Codex usage restored). The final review was re-delegated fresh to
Codex `gpt-6.2-sol` (high), now also verifying FIN-1. The full gates and both E2E suites are being
re-run (the earlier re-run was cancelled by a T3 server restart before finishing; no partial result
is used). The scratch baseline worktree directory had already been cleared; its stale Git entry was
pruned.

Resumed outcome: Codex's final review found FIN-CX-001..005, and its re-checks found FIN-CX-006..008.
Claude fixed all of them (FIN-CX-004 is disclosed rather than re-measured), and Codex verified
the fixes. Final gates on 2026-11-26: ML 571 passed; desktop 502 passed; `npm run test:e2e` 68
passed; `npm run test:electron` 7 passed. See `12-final-report.md` section 22.

**Previous resume point (done):** after 02:24, delegate to Codex `gpt-6.2-sol` (high) the same final-review
brief (see 11-final-cross-model-review.md, "Pending"), verifying R2F-CX-001..005, the
viewer cadence fix and the contract bump, then reconcile with Claude's assessment.

## Decisions

- User (2026-11-25): D1 = **do not implement yet**; the user will review the documents first.
  D2 = keep local data, do not merge an unverifiable self-upload (record revision, log warning).
  D3 = implement doorway frame-time dating in Round 1 (batch 1E). D4 = no optional scope.

- ML replay benchmarks run only when no other agent is running.
- CX-ML-002 rejected as a defect by both agents (documented counting model); README note only.
- Accepted Codex corrections: CX-ML-003 stays High; CX-ML-006 stays Medium.

## Next actions

1. Human review of the uncommitted changes on `ml-service-improvements`, using the commit message
   and PR description in the final hand-off.
2. Packaged-build verification, labelled ground truth, and target-hardware benchmarks
   (`12-final-report.md`, sections 19 and 21).
