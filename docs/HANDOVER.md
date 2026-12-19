# Midnight Requiem — Complete Handover Package
Prepared 2026-12-19 (Tehran) under owner ultimatum: finish by 24:00 Tehran tonight or hand over everything. English package. No secrets, tokens, passwords, or owner real name are included. Owner handle: sjxjx. Reports to owner in Persian; English to models/tools. Never use owner's real name anywhere; random name on external forms.

## What this is
Three.js browser FPS/action: Dante (Devil May Cry IP — see licence warning), twin pistols/Rebellion, Style D→SSS, Devil Trigger, 10 waves + boss/BR, third-person default, V first-person. All in-game text English. Local scores only (no leaderboard server). Desktop + phone (Redmi Note 14 Pro) targets. Quality bar: AAAA+/world-class, zero waiver, every gate proven with numbers/receipts on the same final hash. No deploy without explicit owner order.

## Verdict at handover
- **NO-GO, waiver 0, public HARD NO-GO, no deploy.**
- REG-A ledger: **13 PASS / 2 PARTIAL / 8 OPEN-FAIL-UNDEFINED** (`receipts/final-ledger-2026-12-19-1310.md`, addendum 14:07).
- Final build: `game/game.html` md5 `ea333d9706cfd18c0427401c8fb0cd57`, 136,531,443 B, sha256 `1b85423bf5ad93447d23a612d2e32e63497b2d29d5bdfb991a99e6ffda4eb02d`; `src/main.js` md5 `e5b32f0bec14e09f4535aff8d3ff9c34`. game.html == dist/game.html at freeze (dist excluded from archive, see below).
- Deadlines 13:30 and 14:30 Tehran 2026-12-19 both passed NO-GO. Summon closed after deadline.

## Closed (receipts in package)
COMBAT 61/61, CITY 8/8, MENU 5/5, tests 15/15, AUTOTEST PASS, errors 0. Aim eligible 3000/3000, air 1/3000, tunneling 0. Item3 99/100 (gate ≥95). Blindspot 69/69, distinct 68/68 (136-list undefined, unauditable). Coverage BFS static 169/169. Summon 50/50 PASS 14:06 Tehran, attempt6 isolated, setupFails 0, errors 0 (`soak/runs/protocol-final-ea333d97-summon-attempt6/`). Banner overlap 0. Two pre-final victories (wave10, kills81/83, HP100, deaths0, scores13000/13200; P2 HP20500, P3 HP1150, pistol falloff floor0.85). C4 voice numbers PASS (97.6/96.5, Wo100), wired.

## Open blockers — exact numbers
1. **Coverage tour (live) 167/169**, missing cells (9,2) and (0,3), tour-stuck×3 each. BFS 169/169 does NOT close this.
2. **Registry116**: canonical definition now 116/116 (`receipts/registry116-canonical-2026-12-19.md/.json`); executed 21/116, PASS10/FAIL11/NOT_RUN95 at 16:01 lane (`receipts/registry116-execution-2026-12-19-1601.md`); FAIL IDs T4,T5,T10,I4,I11,Q6,CP4,CP5,KB3,KB4,KB5 with fix specs in canonical file. Static presence 75/116 ≠ PASS.
3. **Licence 0/69 cleared**, strip NOT applied to shipped tree. Staging verified: strip paths 0/68, leak-check 0, keep24 present but uncleared, Quaternius boot break `characters.js:614 loadCharacters()` unguarded, awaited `main.js:2458`, no fallback rig. Apply sequence: `receipts/licence-apply-sequence-2026-12-19-1601.md`, bootfix patch in receipts. **Public release HARD NO-GO regardless: Dante/Devil May Cry IP + 69 uncleared assets. Private use only until character/assets replaced or cleared.**
4. **Phone 0/6 FAIL_NOT_RUN** (real Redmi, owner-only). Gates: calls≤100, heap≤140MB, FPS≥58, 1%low≥50, p95≤16.6ms, cold≤5s, thermal≤42°C. Pack: `docs/phone-test-pack-redmi-2026-12-19.md`.
5. **Perf Pareto**: baseline calls334, heap201.3MB; accepted cuts 0 on shipped tree. Staged patch `receipts/pareto-measured-2026-12-19.patch` + `receipts/pareto-measured-2026-12-19.md` (static-counted cuts, 2 shipped bugs found: street merge never applied on phone boot, far demons eyeless on mobile). Gemini2 predicted cuts to 89.5 calls/123.32MB — UNPROVEN until measured. Applying any patch changes hash → full gate rerun mandatory.
6. **Evidence v2**: mandatory 24/24 present, pending 4 (licence/perf/phone/reviewer), seal REFUSED (`receipts/evidence-2026-12-19-v2/`). v1 frozen, do not backfill.
7. **Reviewer 0/2** (`receipts/reviewer-pack-2026-12-19-1601.md`).
8. **C4 ear test** owner-only (~5 min). **Final-hash victory** not recorded; sprint leg prep `receipts/victory-sprint-receipt-2026-12-19.md` (driver v5.31 #bossweak, ETA112-120m/attempt).
9. **Score-perf discrepancy**: 33/33 PASS vs 22/23 FAIL same hash; forensic reconcile `receipts/score-perf-reconcile-2026-12-19.md` (23 = aborted run, canonical denominator 33; rerun to close).
10. Recurring 12s summon alive<8 unproven; blindspot-136 undefined.

## How to build / run / test
- Source: `game/src/` (37 files, main.js entry), `game/index.html`, `game/assets/` (117MB models/textures), `game/game-voices/`, `game/vendor/`, `game/public/`, probes in `game/probes/`.
- Install: Node 20, `npm install` (three ^0.187.0, vite ^8.3.8, esbuild, typescript; see game/package.json). node_modules excluded from archive.
- Dev: `npm run dev` (vite, port 3000). Build single-file: `npm run build` (`scripts/build.mjs`) → dist/game.html; copy to game.html only after hash/gate verification.
- Playable now: serve `game/game.html` over HTTP (file:// breaks voice fetch; game-voices/ must sit beside it for voice mp3s, else subtitles).
- Check: `npm run check`. Gates/autotest: in-game autotest hooks + `soak/` scripts (score-perf-evidence.mjs, coverage-proof.py, drivers v5.31 proven winning; v5.28 regression never use; v5.32 rejected; v5.33 staged not live). RAM: main VM 8GB is the bottleneck; sequence heavy Chromium legs, never run competing legs (summon attempts 1-5 failed under RAM competition), SwiftShader FPS is not representative.
- Any code/asset change = new hash = all receipts invalid until rerun on new hash. Freeze rule: rebuild twice, H1===H2===H_FINAL, then read-only verification only.

## Lane / server inventory (no secrets; owner must re-provide access)
- Main VM: 8GB RAM, source tree + receipts (this package origin).
- Prized boxes cloudberry + blueberry: 4 vCPU/16GB each, Node20+Playwright Chromium, game.html copy sha256 prefix 1b85423b verified; cloudberry registry20/20 + 14 parallel PASS repeatedly, blueberry 6-parallel cap (10 parallel OOMs), 30× 6x2 repeats 12/12 PASS. Browser-terminal access only via owner accounts; auto-stop ~30min idle; never VLESS/proxy on prized. Third box peach: dropped, credit withdrawn, count 0.
- Former Hermes servers (Hermes deleted 2026-12-19, sale cancelled): server1 2CPU/909MB voice-scoring lane, server2 2CPU/1906MB registry/static lane; SSH wrappers on main VM only, credentials not in package.
- Gemini 1 + Gemini 2 (owner Google accounts, debug-only, English batches): G2 signed in 16:08, quota current 5% USED reset19:17, weekly39%; G1 sign-in page at last check, owner login needed. Never close Gemini windows (re-login risk); percentages are USED.
- Controlled Muse 2 thread: Batch190 sent, unharvested, device browser unavailable, cloud muse.ai org-blocked; do not resend Batch190.
- Cue bridges/agents: do not count on them (owner order); bridges off.
- Infinall/Fable: dropped by owner, count 0. AccSwitch: deleted, do not recreate.
- Preview URL stale, deploy paused. Noblehost backend expiring ~2026-12-20, local scores supersede it.

## Owner-only items
Redmi phone test (30-60min), C4 ear test, Gemini/Muse logins in browser (he logs in himself; never ask password in chat; never hand him viewer control for typing — keyboard does not appear), deploy order, public-release/IP decision, any payment/card (free/no-card routes only).

## Package contents
- `game/` source + assets + voices + vendor + playable game.html + probes
- `receipts/` all top-level docs/patches/json, evidence v1+v2, licence docs, registry116 canonical+harness, pareto staging/patch, phone packs
- `soak/` soak scripts/docs + key run receipts (protocol-final, summon attempt5/6, blindspot-fix, score-perf)
- `gemini-relay/` prompts/harvest/code (2MB), `docs/` phone pack + memory topic, `GOAL.md`, `MANIFEST.tsv` (path, size, sha256 for every file)

## Excluded from archive (exact, with location on origin VM)
Origin root: `~/workspace/goals/operation-midnight-3d-browser-fps-game/` unless stated.
- `files/game-source/extracted/.git` 6.7G — history, not needed to build
- `files/game-source/extracted/node_modules` 127M — reinstall via npm
- `files/game-source/extracted/dist` 232M — duplicate of game.html + 98 files
- `files/game-source/extracted/reports` 388M — old report bulk
- `files/game-source/wt40-viewmodel` 911M, `wt40-hud` 911M — worktree duplicates
- `files/game-source/midnight-requiem-final.zip` 191M, `midnight-requiem.zip` 148M — old archives
- `hidden_files/soak-24h/runs` 3.1G bulk (only key run receipts included) + soak jsonl baselines ~40-48M each
- `hidden_files/wt*` worktrees ~546-806M each, ~24 dirs, ~15G total — duplicate trees
- `hidden_files/licence-strip-2026-12-19/staging` 97M — staged strip tree (docs/manifests included)
- `hidden_files/victory-evidence-aw` 37M, `leg-ay-evidence` 19M, `pwtest` 16M — evidence bulk (summaries in receipts)
- `~/workspace/game-images` 9.3G — generated key-art/media bulk (27 images in licence ledger, outside build)
- `~/workspace/transfer-cloudberry` 85M — gzip split parts of game.html, duplicate
- Bridge logs / token-adjacent files excluded deliberately. Secret scan of included text files: 0 credential assignments found, 0 files removed.

## First moves for receiving agent
1. Verify MANIFEST.tsv hashes; confirm game.html md5 ea333d97.
2. Serve game.html, smoke menu/wave/boss, errors must be 0.
3. Close in parallel: tour cells, registry FAIL11+NOT_RUN95, score-perf rerun, final-hash victory, Pareto patch apply+measure (then full rerun on new hash), licence bootfix+strip decision with owner.
4. Get owner phone+C4 results; seal evidence only when every gate passes on one hash, waiver 0.
5. Do not deploy, do not publish publicly (IP/licence), do not fabricate numbers.
