# Midnight Requiem

3D browser FPS/action game built with Three.js. Twin pistols and Rebellion
sword, Style ranking D to SSS, Devil Trigger, 10 waves plus boss.

## Play — build 30366f12 (2026-12-20)

The playable single-file build `game.html` is 136,795,784 bytes, over
GitHub's 100 MB per-file limit, so it ships as 28 split parts in `parts/`
(part-aa 4,000,000 B, part-ab..part-ba 5,000,000 B each, part-bb
2,795,784 B; per-part SHA-256 in `parts/SHA256SUMS.txt`):

```bash
cat parts/game.html.part-* > game.html
md5sum game.html
# expected: 30366f12e11b8f61ce58c202fe31aa38
sha256sum game.html
# expected: 08a0c3d098a7d369929831effa8351e6781af0c0ae2ec21ad0042a11d7eff58a
```

Then open `game.html` in a desktop browser. Third-person by default,
press V for first-person.

Note: Release v2026-12-19 holds the older 136,540,304-byte build in
3 parts; `parts/` on main is the current 30366f12 build.

## Develop

```bash
npm install
npm run dev
```

Source lives in `src/`. Build configuration: `vite.config.js`.

## State (2026-12-20, build 30366f12)

- Registry116: 74 PASS / 2 FAIL / 40 BLOCKED
- Licence: 0/69 in-build cleared
- Phone (real Redmi): 0/6 runs
- game.html: 136,795,784 B, md5 30366f12e11b8f61ce58c202fe31aa38

Full ledger: `docs/FINAL-LEDGER.md`. Handover notes: `docs/HANDOVER.md`.
File manifest with SHA-256: `docs/MANIFEST.tsv`.

## Note

Original fan-made work with its own voices and artwork. Asset licences are
being cleared/stripped; see docs for status.
Deployment: Maxlayer Cloud (auto-deploy from main).
