# Midnight Requiem — Final Ledger 2026-12-19 13:10 Tehran

Receipts only. Zero waiver. No deploy. Light-CPU/static verification only in this lane; no Chromium spawned, no other lane touched.

## Verdict

- **Internal verdict: NO-GO**
- **Waiver count: 0**
- **Public release: HARD NO-GO** (licence 0/69 cleared, Dante IP, strip not applied to shipped tree)
- Conditional GO count: 0

## Build identity (final hash)

| Item | Value | Receipt |
|---|---|---|
| game.html = dist/game.html md5 | `ea333d9706cfd18c0427401c8fb0cd57`, 136,531,443 B, cmp=yes | `hidden_files/soak-24h/runs/protocol-final-ea333d97/hash-verification.txt`; `receipt.md` |
| game.html / dist/game.html sha256 | `1b85423bf5ad93447d23a612d2e32e63497b2d29d5bdfb991a99e6ffda4eb02d` (both) | `hash-verification.txt` |
| src/main.js md5 | `e5b32f0bec14e09f4535aff8d3ff9c34` | `hash-verification.txt`; `registry-execution-2026-12-19.md` |
| dist | 98 files, 242,128,119 B | `receipt.md`; `hash-verification.txt` |

All PASS credit below is on hash `ea333d97` / main `e5b32f0b` unless explicitly marked carried/pre-final. Old-hash receipts = 0 credit.

## Gate table (REG-A 23 rows, updated to 13:10 Tehran)

Updated from `hidden_files/registry-execution-2026-12-19.md` (10:06 Tehran: 10 PASS / 2 PARTIAL / 11 OPEN-FAIL-UNDEFINED) with protocol-final receipts landed since. **Now: 12 PASS / 2 PARTIAL / 9 OPEN-FAIL-UNDEFINED.**

| # | Gate | Status | Exact numbers | Receipt path |
|---|---|---|---|---|
| R01 | COMBAT | PASS | 61/61, exit 0, errors 0 | `soak-24h/runs/protocol-final-ea333d97/gates.log`, `receipt.md` |
| R02 | CITY | PASS | 8/8 | same |
| R03 | MENU | PASS | 5/5 | same |
| R04 | Tests | PASS | 15/15 (registry 10:06) | `registry-execution-2026-12-19.md` |
| R05 | AUTOTEST | PASS | AUTOTEST PASS, errors 0 | `protocol-final-ea333d97/gates.log`, `receipt.md` |
| R06 | Aim 3000 | PASS | eligible 3000/3000, air 1/3000, eligibleAir 1, tunneling 0, capsOk, hit 2314, magnetism 609, blocked 76, setupFails 0, errors 0; trials 3000 lines sha256 `2127ec61…5804e` | `protocol-final-ea333d97/aim.log`, `aim-summary.json`, `aim-trials.jsonl`, `receipt.md` |
| R07 | Summon 50/50 | **FAIL / OPEN** | Gate 50/50 NOT proven. 4 attempts failed: a1 12/15 setupFails 3; a2 13/16 setupFails 3 page-crash trials 14–16; a3 10/10 killed by VM restart 08:14Z; a4 31/34 setupFails 3 (best 31 consecutive successes). Attempt 5 running at 13:10 Tehran (1/50 success on disk at check, `summon-trials.jsonl` 1 line) — not counted, not touched by this lane | `protocol-final-ea333d97/receipt.md`, `summon.log`, `summon-summary.json`, archived `summon-attempt{1,2,3,4}-*`; `protocol-final-ea333d97-summon-attempt5/` |
| R08 | Item3 | PASS | 99/100 (gate ≥95), dist 20/20/20/20/19, setupFails 0, errors 0; trials 100 lines sha256 `8501628e…c72d` | `protocol-final-ea333d97/item3.log`, `item3-summary.json`, `item3-trials.jsonl` |
| R09 | Coverage BFS (static) | PASS | 169/169, unreachable 0, pockets 0, walkable/reached 267,447, edges 267,446, tunnel 0, stuck 0, collideSteps 231,175, spawnsInside 0/1254; crosscheck step 0.25 169/169 and step 0.1 169/169 (walkable 1,656,386), missing [] | `protocol-final-ea333d97/coverage.log`, `coverage/receipt.json`, `coverage/crosscheck.json` |
| R10 | Coverage tour (live play) | **FAIL / OPEN** | **167/169, missing 2: (9,2), (0,3)**, errors 0, unreachable events 2. Recomputed this lane (see reconciliation) | `soak-24h/coverage-proof.py` over `runs/tour169-a..l/events.jsonl`; `runs/monitor-tour169-l.log`; `checkpoint-2026-12-19.md` 11:21 |
| R11 | Blindspot | PASS | 69/69, distinct 68/68, main e5b32f0b match | `registry-execution-2026-12-19.md`; `soak-24h/runs/blindspot-fix-2026-12-19/blindspot.md` |
| R12 | Blindspot 136 | **UNDEFINED** | No 136 list on disk; denominator unauditable | `registry-execution-2026-12-19.md`; `registry-blindspot-audit-2026-12-19.md` |
| R13 | Licence | **FAIL** | Cleared 0/69, applied_to_shipped_tree=false, staging strip not shipped | `licence-strip-2026-12-19/licence_strip_pack.json`; `evidence-2026-12-19-v2/post_snapshot/licence/_PENDING.json` |
| R14 | Phone (Redmi) | **FAIL_NOT_RUN** | 0/6 runs, real_runs 0; no phone result fabricated | `evidence-2026-12-19-v2/post_snapshot/phone/phone_status_fail_not_run.json`, `_PENDING.json`; `phone-pareto-final-pack-2026-12-19.md` |
| R15 | Score-perf | PASS* | 33/33, 0 failed, 0 page errors (other lane, same hash ea333d97, 06:04:12–06:26:32Z). *Caveat: in protocol-final OUT it was 22/23, exit 1, fatal waitForFunction 180s timeout, page-errors 0 (09:17–09:39Z). Both receipts stand; neither is hidden | `soak-24h/runs/score-perf-evidence-20261219060412/report.md`; `protocol-final-ea333d97/score-perf.log`, `score-perf/report.md`, `receipt.md` |
| R16 | Banner overlap | PASS | overlap 0 | `score-perf-evidence-20261219060412/report.md` (banner:deploy-uncovered overlap=0px2) |
| R17 | Dist single-file identity | PASS | game.html == dist/game.html md5 ea333d97, 136,531,443 B | `protocol-final-ea333d97/hash-verification.txt` |
| R18 | C4 voice | PARTIAL | Numbers PASS, owner ear test pending | `registry-execution-2026-12-19.md`; `evidence-2026-12-19-v2/final_update_status.json` |
| R19 | Victories | PARTIAL | 2 victories carried pre-final; final-hash ea333d97 victory not recorded | `registry-execution-2026-12-19.md`; `final_update_status.json` |
| R20 | Evidence v2 | **OPEN** | Mandatory 24/24 present, _PENDING 4 (licence, perf, phone, reviewer), DRAFT_NOT_SEALED, seal REFUSED, waiver 0 | `evidence-2026-12-19-v2/package_completeness_final.json`, `final_update_status.json`, `post_snapshot/{licence,perf,phone,reviewer}/_PENDING.json` |
| R21 | Perf Pareto (phone gates) | **OPEN** | calls 334 vs ≤100, heap 201.3 MB vs ≤140, accepted cuts 0 | `evidence-2026-12-19-v2/post_snapshot/perf/pareto_receipt.json`, `_PENDING.json` |
| R22 | Registry116 | **UNDEFINED** | Execution 0/116 auditable; static 75/116 present, 41 absent/NOT_RUN; canonical definition missing; 32 unnamed placeholders (CP1-19, LE1-6, SK1-4, KB1-5, MG1-4). Static-present ≠ PASS | `registry-execution-2026-12-19.md`; `registry116-static-2026-12-19.md` (md5 `d72a037d…cc08`) |
| R23 | Reviewer verdict | **OPEN** | 0/2; only `_PENDING.json`; reviewer_verdict + final manager report absent at last evidence status | `evidence-2026-12-19-v2/post_snapshot/reviewer/_PENDING.json`; `final_update_status.json` |

Also PASS, not a REG-A row: preflight exit 0, arena (0,18), loadMs 182185, errors 0 (`protocol-final-ea333d97/preflight.log`, `preflight.json`).

## BFS vs tour reconciliation (exact, from disk)

Two different gates share the denominator 169. They must not be conflated.

1. **BFS static = 169/169 PASS.** `protocol-final-ea333d97/coverage.log` is the BFS/crosscheck output: JSON totals cellsVisited 169 / cellsTotal 169, unreachableCells [], then crosscheck array step 0.25 (169/169, missing []) and step 0.1 (169/169, missing []), ending `CROSSCHECK PASS 169/169 at step 0.25 and 0.1`. It contains no tour beacons, no tourVisited/tourDone, and proves static reachability only.
2. **Tour live = 167/169, missing [(9,2), (0,3)].** Independent recompute in this lane, exit 0:
   `python3 hidden_files/soak-24h/coverage-proof.py tour169-a tour169-b tour169-c tour169-d tour169-e tour169-f tour169-g tour169-h tour169-i tour169-j tour169-k tour169-l`
   → `UNION 167/169 missing=2 [(9, 2), (0, 3)]`, `errorsTotal=0`, `unreachEventsTotal=2`.
   tour169-l alone: beacons 3237, proofCells 41 (l-only), tourVisited 18, tourDone 1, tourUnreachable 2, errors 0, wall 2026-12-19T05:58:39Z..07:52:55Z; tour-done event visited 18, unreachable 2. Monitor terminal line agrees: `TERMINAL tourDone proof=41/169 … errs=0` (`runs/monitor-tour169-l.log`, 07:53Z = 11:23 Tehran).
3. **Timeline:** 10:06 Tehran registry recompute tour 149/169 missing 20 (tour169-l still live; missing list in `registry-execution-2026-12-19.md` and `runs/tour169-l-receipt-20261219.md`). Checkpoint 11:21 Tehran: tour169-l tourDone, proof 167/169 missing [(9,2),(0,3)] (+18). Checkpoint 12:21 Tehran then wrote "coverage CLOSED: CROSSCHECK PASS 169/169 missing[] step0.25+0.1 (protocol-final-ea333d97/coverage.log 11:45 Tehran; was 167/169 at 11:21)" — that citation is the BFS log, so it closes R09 only, **not** R10. No tour 169/169 receipt exists on disk: search for tour-169/169 claims found only the BFS crosscheck, the 167/169 tour receipts, and documents quoting them. The 12:21 "CLOSED" wording is therefore corrected here: **BFS closed, tour open at 167/169.**
4. Why the last 2 cells failed in tour but pass BFS: tour169-l events show (9,2) tour-stuck ×3 then tour-unreachable at px 33.52, pz -19, dist 21.29; (0,3) tour-stuck ×3 then tour-unreachable at px 27.25, pz -19.19, dist 87.92. BFS says both cells are statically reachable; the live driver never entered them. Zero waiver: R10 stays FAIL/OPEN until a live tour enters both cells.

## Blockers (all must clear; none waived)

1. Summon 50/50 not proven on ea333d97 (4 attempts failed, best 31 consecutive; attempt 5 running, uncounted).
2. Coverage tour 167/169, missing (9,2) and (0,3).
3. Registry116 execution 0/116 auditable — definition missing, 32 placeholders; static 75/116 ≠ PASS.
4. Blindspot-136 undefined (auditable part 69/69 distinct 68/68 PASS).
5. Licence 0/69 cleared, strip not applied to shipped tree; public HARD NO-GO (incl. Dante IP).
6. Phone 0/6 FAIL_NOT_RUN; perf Pareto calls 334 > 100, heap 201.3 > 140, accepted 0.
7. Reviewer verdict pending (0/2).
8. Evidence v2 _PENDING 4 (licence/perf/phone/reviewer), seal REFUSED, DRAFT_NOT_SEALED.
9. C4 ear test pending; final-hash victory not recorded.
10. Score-perf discrepancy on record: 33/33 PASS other lane vs 22/23 FAIL in protocol-final OUT, same hash.

## Method / scope of this ledger

- Read on disk: `protocol-final-ea333d97/receipt.md`, `coverage.log`, `hash-verification.txt`; `checkpoint-2026-12-19.md`; `registry-execution-2026-12-19.md`; `runs/tour169-l-receipt-20261219.md`; `runs/monitor-tour169-l.log`; `evidence-2026-12-19-v2/final_update_status.json` + `_PENDING.json` files; `score-perf-evidence-20261219060412/report.md`.
- Executed: one light-CPU recompute, `coverage-proof.py tour169-a..l`, exit 0 → UNION 167/169 missing [(9,2),(0,3)] errors 0.
- Not done: no Chromium, no deploy, no touching summon/bossweak/Gemini/Muse2/prized lanes, no secrets/payment/real name. Summon attempt 5 was read-only observed (1 trial line) and not interfered with.
- Nothing fabricated: every number above traces to a named receipt; pending/undefined items are reported as pending/undefined.

**Final: NO-GO, waiver 0, public HARD NO-GO.**

## Addendum 14:07 Tehran — summon CLOSED
- Attempt5 FAIL 15/18 setupFails3 (competing bossweak Chromium), dir runs/protocol-final-ea333d97-summon-attempt5.
- VM restart ~13:30 killed bossweak+vite (not agent). Attempt6 isolated PASS 50/50, cap12PreOk50, setupFails0, errors0, 13:31–14:06 Tehran, trialsSha256 9c7872d036710c50865b1a0f24a365b4862b6ca2682d8b0dbf358e4e1c6c51fc, receipt runs/protocol-final-ea333d97-summon-attempt6/receipt.md. Hash ea333d97 re-verified no drift.
- REG-A now 13 PASS / 2 PARTIAL / 8 OPEN-FAIL-UNDEFINED. Overall verdict unchanged NO-GO waiver0 public HARD NO-GO (tour167/169, registry116 0/116, licence0/69, phone0/6, Pareto, reviewer, evidence seal).
