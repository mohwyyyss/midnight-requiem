# Midnight Requiem

3D browser FPS/action game built with Three.js. Twin pistols and Rebellion
sword, Style ranking D to SSS, Devil Trigger, 10 waves plus boss.

## Play

The playable single-file build `game.html` (136,540,304 bytes) exceeds
GitHub's 100 MB per-file limit, so it ships as split parts in the release
assets / `parts/` folder:

```bash
cat game.html.part-aa game.html.part-ab game.html.part-ac > game.html
sha256sum game.html
# expected: 58ac8d0c48703d24673ef0ee80a3dc249d11520f1b69b0226a90e212d4e3e2f0
```

Then open `game.html` in a desktop browser. Third-person by default,
press V for first-person.

## Develop

```bash
npm install
npm run dev
```

Source lives in `src/`. Build configuration: `vite.config.js`.

## State (2026-12-19)

- Gates: COMBAT 61/61, CITY 8/8, MENU 5/5, tests 15/15, AUTOTEST PASS, 0 page errors
- Aim: eligible 3000/3000, air 1/3000, tunneling 0
- Item pickup: 99/100
- Blindspot: 69/69
- Summon protocol: 50/50
- Coverage: BFS 169/169, live tour 167/169 (cells (9,2), (0,3) open)
- Registry116 execution and licence clearance in progress
- Phone (Redmi) test pending; desktop draw calls ~307-331

Full ledger: `docs/FINAL-LEDGER.md`. Handover notes: `docs/HANDOVER.md`.
File manifest with SHA-256: `docs/MANIFEST.tsv`.

## Note

Original fan-made work with its own voices and artwork. Asset licences are
being cleared/stripped; see docs for status.
