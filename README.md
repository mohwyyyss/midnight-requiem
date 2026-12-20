# Midnight Requiem

3D browser FPS/action game built with Three.js. Twin pistols and Rebellion
sword, Style ranking D to SSS, Devil Trigger, 10 waves plus boss.

## Play — build b0ab0747 (2026-12-20)

The playable single-file build `game.html` is 136,798,321 bytes, over
GitHub's 100 MB per-file limit, so it ships as 28 split parts in `parts/`
(part-aa 4,000,000 B, part-ab..part-ba 5,000,000 B each, part-bb
2,798,321 B; per-part SHA-256 in `parts/SHA256SUMS.txt`):

```bash
cat parts/game.html.part-* > game.html
md5sum game.html
# expected: b0ab07472b3d3f0482adffba810dfa5d
sha256sum game.html
# expected: b70a308b0a11d924b0fdd9c28bf10ba1452975e971fa91f81c464ae9d6f92d7b
```

Then open `game.html` in a desktop browser. Third-person by default,
press V for first-person.

Note: Release v2026-12-19 holds the older 136,540,304-byte build in
3 parts; `parts/` on main is the current b0ab0747 build.

## Develop

```bash
npm install
npm run dev
```

Source lives in `src/`. Build configuration: `vite.config.js`.

## State (2026-12-20, build b0ab0747)

- Registry116: 74 PASS / 2 FAIL / 40 BLOCKED
- Licence: 0/69 in-build cleared
- Phone (real Redmi): 0/6 runs
- game.html: 136,798,321 B, md5 b0ab07472b3d3f0482adffba810dfa5d

Full ledger: `docs/FINAL-LEDGER.md`. Handover notes: `docs/HANDOVER.md`.
File manifest with SHA-256: `docs/MANIFEST.tsv`.

## Note

Original fan-made work with its own voices and artwork. Asset licences are
being cleared/stripped; see docs for status.
Deployment: Maxlayer Cloud (auto-deploy from main).
