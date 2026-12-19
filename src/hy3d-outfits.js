// Step 39 — Hy3D Dante outfit mounts (Hy3D, decimated in step 39 part 1).
//
// Four decimated GLBs, same loader pattern as src/tripo-characters.js
// (normalized bbox, scale to 1.8 m, face -Z or PI flip, rim shader,
// graceful fallback to the Tripo Dante on load failure). All four are
// UNRIGGED static-posed mounts — legs posed, not walk-cycled — exactly
// like the Tripo Dante skin: the procedural rig stays hidden underneath
// and keeps driving root motion, the hand-bone pistols, the sword blade
// and the death fall; the outfit mesh rides hero.root as a visible skin.
//
// Verifier (verify_roster.py, dante) — all 1 mesh / 1 material / 1 draw
// call, textures ≤ 2048, tris in budget:
//   deviltrigger 23,138 tris, face ('Z', -1) 22.3% (top) → faceFlip false
//   midnight     23,444 tris, face ('Z', -1) 24.3% (top) → faceFlip false
//   ivory        21,000 tris, face ('Z', -1) 26.4% (top) → faceFlip false
//   armored      23,512 tris, face ('Z',  1) 24.0% vs ('Z', -1) 23.7% —
//     a 0.3 pp tie inside the verifier's noise (the other three are all
//     -Z from the same generator), so faceFlip false here too. If the
//     armored frame in reports/wt39-outfits-after/ reads backwards, flip
//     its faceFlip here, not in the GLB (same rule as tripo-characters.js).
//
// OUTFITS — cosmetic ONLY, no stat hooks:
//   classic       default, the already-wired Tripo Dante (no new code)
//   midnight      unlock: cleared wave 3
//   ivory         unlock: cleared wave 5
//   deviltrigger  unlock: cleared wave 7
//   armored       unlock: victory, cleared wave 10
// Selection persists in localStorage key 'dante-outfit'; max cleared wave
// in 'dante-cleared-wave' (own keys, own load/save here — same pattern as
// src/settings.js). Unlocks are enforced on load AND on click: a locked
// outfit can never be mounted, only selected after its wave is recorded.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mountTripoHero } from './tripo-characters.js';
import { markActorLayer } from './world.js';
import midnightGlbUrl from '../assets/models/hy3d-dante-midnight-dec.glb';
import ivoryGlbUrl from '../assets/models/hy3d-dante-ivory-dec.glb';
import deviltriggerGlbUrl from '../assets/models/hy3d-dante-deviltrigger-dec.glb';
import armoredGlbUrl from '../assets/models/hy3d-dante-armored-dec.glb';

export const OUTFITS = [
  { id: 'classic', name: 'Classic', unlockWave: 0, unlockText: 'Default outfit' },
  { id: 'midnight', name: 'Midnight', unlockWave: 3, unlockText: 'Clear wave 3' },
  { id: 'ivory', name: 'Ivory', unlockWave: 5, unlockText: 'Clear wave 5' },
  { id: 'deviltrigger', name: 'Devil Trigger', unlockWave: 7, unlockText: 'Clear wave 7' },
  { id: 'armored', name: 'Armored', unlockWave: 10, unlockText: 'Clear wave 10 — victory' },
];

const SPECS = {
  // rim: fresnel tint per outfit — same device as tripo-characters.js
  midnight: { url: midnightGlbUrl, height: 1.8, faceFlip: false, rim: [0.25, 0.35, 0.75] },
  ivory: { url: ivoryGlbUrl, height: 1.8, faceFlip: false, rim: [0.85, 0.80, 0.65] },
  deviltrigger: { url: deviltriggerGlbUrl, height: 1.8, faceFlip: false, rim: [0.85, 0.15, 0.10] },
  armored: { url: armoredGlbUrl, height: 1.8, faceFlip: false, rim: [0.55, 0.60, 0.70] },
};

const OUTFIT_KEY = 'dante-outfit';
const WAVE_KEY = 'dante-cleared-wave';

const templates = {};

function rimFor(kind) {
  const c = SPECS[kind].rim;
  return sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 vDir = normalize(vViewPosition);
      float rim = pow(1.0 - clamp(dot(vDir, normal), 0.0, 1.0), 2.2);
      totalEmissiveRadiance += vec3(${c[0]}, ${c[1]}, ${c[2]}) * rim * 0.5;`);
  };
}

const outfitLoads = {};
// pareto: boot loads ONLY the selected outfit (classic = none). The other
// outfit GLBs (16,382,492 B on disk for all four) parse on first picker use
// via loadHy3dOutfit, so their decoded geometry/textures stay out of heap.
export async function loadHy3dOutfits() {
  const id = getOutfit();
  if (id !== 'classic') await loadHy3dOutfit(id);
}
export function loadHy3dOutfit(kind) {
  if (templates[kind] !== undefined) return Promise.resolve(!!templates[kind]);
  if (!outfitLoads[kind]) outfitLoads[kind] = loadOneOutfit(kind);
  return outfitLoads[kind];
}
async function loadOneOutfit(kind) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  { const spec = SPECS[kind];
    try {
      const gltf = await loader.loadAsync(spec.url);
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const bb = new T.Box3().setFromObject(scene);
      const size = new T.Vector3(); bb.getSize(size);
      const s = spec.height / Math.max(.001, size.y);
      const inner = new T.Group();
      inner.add(scene);
      scene.scale.setScalar(s);
      // Centre x/z on the actor axis, feet on y=0 (bbox is already ~centred
      // and based, so these are millimetre corrections, not guesses).
      scene.position.set(-(bb.min.x + bb.max.x) / 2 * s, -bb.min.y * s, -(bb.min.z + bb.max.z) / 2 * s);
      if (spec.faceFlip) scene.rotation.y = Math.PI;
      scene.traverse(o => {
        if (!o.isMesh) return;
        if (o.material) o.material.userData.borrowed = true; // shared template — never disposed
        o.material.onBeforeCompile = rimFor(kind);
        o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      });
      templates[kind] = inner;
      spec.url = null; // pareto: drop base64 data-URL reference after parse
    } catch (err) {
      // A missing outfit file must degrade to the Tripo Dante, never kill
      // the game load (same rule as the Tripo fallback in tripo-characters.js).
      console.warn(`Outfit ${kind} failed to load, keeping Tripo Dante: ${err?.message || err}`);
      templates[kind] = null;
    }
  }
  return !!templates[kind];
}

export function outfitReady(id) { return !!templates[id]; }

// --- Persistence (settings.js pattern: own key, try/catch, session-only on failure) ---
export function getClearedWave() {
  try { const n = Math.round(Number(localStorage.getItem(WAVE_KEY))); return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : 0; }
  catch { return 0; }
}

export function recordClearedWave(wave) {
  const w = Math.max(0, Math.min(10, Math.round(Number(wave)) || 0));
  if (w <= getClearedWave()) return getClearedWave();
  try { localStorage.setItem(WAVE_KEY, String(w)); } catch { /* private mode: session only */ }
  return w;
}

export function isUnlocked(id) {
  const o = OUTFITS.find(x => x.id === id);
  return !!o && getClearedWave() >= o.unlockWave;
}

export function getOutfit() {
  try {
    const id = localStorage.getItem(OUTFIT_KEY);
    if (OUTFITS.some(o => o.id === id) && isUnlocked(id)) return id;
  } catch { /* unreadable storage: default */ }
  return 'classic';
}

// Persist a selection. Returns false (and keeps the old selection) when the
// outfit is locked or unknown — the picker greys locked buttons, this is
// the second line of defence for any other caller.
export function setOutfit(id) {
  if (!OUTFITS.some(o => o.id === id) || !isUnlocked(id)) return false;
  try { localStorage.setItem(OUTFIT_KEY, id); } catch { /* private mode: session only */ }
  return true;
}

// Hero skin: remove whichever skin is currently mounted (Tripo Dante or an
// outfit), then mount the requested outfit on the same mount. 'classic'
// re-mounts the Tripo Dante. Returns false without touching the current
// skin when the outfit file failed to load — the Tripo Dante stays.
// Rollback: add #procedural-hero to the URL and no skin mounts at all.
export function mountHy3dOutfit(hero, id) {
  if (typeof location !== 'undefined' && location.hash.includes('procedural-hero')) return false;
  if (id === 'classic') {
    if (hero.outfitSkin) { hero.root.remove(hero.outfitSkin.root); hero.outfitSkin = null; }
    if (hero.tripoDante) return true; // Tripo Dante already mounted
    const ok = mountTripoHero(hero); if (ok) markActorLayer(hero.root); // step 49: re-mounted hero stays on layer 1
    return ok;
  }
  if (!templates[id]) { // pareto: first use parses on demand, then mounts
    if (templates[id] === undefined) loadHy3dOutfit(id).then(ok => { if (ok && getOutfit() === id) mountHy3dOutfit(hero, id); });
    return false;
  }
  if (hero.tripoDante) { hero.root.remove(hero.tripoDante.root); hero.tripoDante = null; }
  if (hero.outfitSkin) { hero.root.remove(hero.outfitSkin.root); hero.outfitSkin = null; }
  const inner = templates[id].clone();
  const root = new T.Group();
  root.name = `Hy3dOutfit-${id}`;
  root.add(inner);
  hero.root.add(root);
  hero.outfitSkin = { root, inner, outfit: id, height: SPECS[id].height };
  markActorLayer(hero.root); // step 49: newly mounted outfit stays on layer 1
  return true;
}

// Called once at load, right after mountTripoHero(hero): if a non-classic
// outfit is selected AND unlocked AND loaded, swap it in; otherwise keep
// the Tripo Dante. Returns the outfit actually mounted.
export function applySavedOutfit(hero) {
  const id = getOutfit();
  if (id !== 'classic' && mountHy3dOutfit(hero, id)) return id;
  return 'classic';
}
