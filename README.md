# Midnight Requiem

3D browser FPS/action game built with Three.js. Twin pistols and Rebellion
sword, Style ranking D to SSS, Devil Trigger, 10 waves plus boss.

## Play — build 40c7f1de (2026-12-20)

The playable single-file build `game.html` is 136,799,995 bytes, over
GitHub's 100 MB per-file limit, so it ships as 28 split parts in `parts/`
(part-aa 4,000,000 B, part-ab..part-ba 5,000,000 B each, part-bb
2,799,995 B; per-part SHA-256 in `parts/SHA256SUMS.txt`):

```bash
cat parts/game.html.part-* > game.html
md5sum game.html
# expected: 40c7f1dec3e28c731a88b3dcd27fb314
sha256sum game.html
# expected: f02c61381becba50d15f6226dfcb57243afbc9542f0275ed818a67260a300fa6
```

Then open `game.html` in a desktop browser. Third-person by default,
press V for first-person.

Note: Release v2026-12-19 holds the older 136,540,304-byte build in
3 parts; `parts/` on main is the current 40c7f1de build.

## Develop

```bash
npm install
npm run dev
```

Source lives in `src/`. Build configuration: `vite.config.js`.

## State (2026-12-20, build 40c7f1de)

- Registry116: 74 PASS / 2 FAIL / 40 BLOCKED
- Licence: 0/69 in-build cleared
- Phone (real Redmi): 0/6 runs
- game.html: 136,799,995 B, md5 40c7f1dec3e28c731a88b3dcd27fb314

Full ledger: `docs/FINAL-LEDGER.md`. Handover notes: `docs/HANDOVER.md`.
File manifest with SHA-256: `docs/MANIFEST.tsv`.

## Note

Original fan-made work with its own voices and artwork. Asset licences are
being cleared/stripped; see docs for status.
Deployment: Maxlayer Cloud (auto-deploy from main).
