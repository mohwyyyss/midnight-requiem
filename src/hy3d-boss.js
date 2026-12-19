// Step 39 — Sid boss mounts (Hy3D, decimated in step 39 part 1).
//
// The three decimated GLBs are UNRIGGED: one mesh, one material, no
// skeleton, no clips. They cannot take the Quaternius mocap retarget
// (characters.js) or the Gobkit own-clip path (demon-brute.js /
// gobkit-demons.js), so they mount as STATIC-POSED meshes on the existing
// animation roots, exactly like src/tripo-characters.js (step 38):
//   - bossActor() builds a bare root (no rig at all); the existing
//     animateTripo() branch in main.js supplies the only motion — a walk
//     bob + lean while advancing, a lunge on the attack flash, and the same
//     stagger→crumple death fall pose() gives the rigged actors.
//   - Root motion, telegraphs, eyes and death timing all still come from
//     the simulation, so combat behaviour is unchanged.
//
// Forms (source spec: reports/dmc-lore-bible.md §1):
//   1 — SID, ~1.9 m trickster (P1, the wave-10 spawn form).
//   2 — SID-ABIGAIL, ~8 m (P2, the phase-2 transformation: cracked obsidian
//       hide, molten seams, broken-horn crown, Abigail's seal on the chest).
//   3 — STRIPPED SID, ~1.9 m crawling (P3, exists only after the step-40
//       P2 defeat — no fight trigger yet; direct-spawn only for now).
// Scale: every decimated GLB ships normalized (bbox base y≈0, centred x/z),
// so height is just the target metres — except P3, whose longest axis is Z
// (crawling): it is scaled by LENGTH (bbox Z 0.99 → 1.9 m), giving a
// ~1.3 m-tall crawling figure.
// Facing: the verifier's face-area spread is near-tied on all three, but the
// head-band probe (nose protrusion at head height) reads +Z on every form
// (P1 +0.204 vs −0.122, P2 +0.165 vs −0.155, P3 +0.391 vs −0.002), so all
// three are faceFlip: true — the face lands on local −Z, the direction
// every actor faces. Frames in reports/wt39-boss-after/ are the check; if
// any model reads backwards there, flip its faceFlip here, not in the GLB.
// Eyes: demonEyes() seats are computed from the scaled bbox (face front at
// −depth/2, eye height 0.88H) — same −Z convention as the step-36 fix.
// P2's eyes use scale 2.5 so the .052 eye spheres stay proportionate at
// 8 m — but ONLY the separation is divided by 2.5 (sep .112 = .28 / 2.5,
// so the eyeFlicker swell does not splay the pair 3.9 m apart at range).
// y/z are FINAL face coords (7.04 / -1.15): eyeFlicker re-anchors the pair
// at exactly (eyeY, eyeZ) every frame, so divided y/z would park the eyes
// at knee height (2.82 m) — found by the mulberry dump, fixed here.
// Draw calls: 1 per boss mesh (+ its eye pair), same as a merged demon.
// BOSS STATS ARE UNTOUCHED: the lore bible's 27,500 HP, P2-only-in-DT
// damage rule, 180 s DT, heals and 3rd-expiry mission-failed are STEP-40
// fight mechanics, NOT this step. This step is the visual mount only.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { demonEyes, forgetEyes, markActorLayer } from './world.js';
import sidP1GlbUrl from '../assets/models/hy3d-boss-sid-p1-dec.glb';
import sidP2GlbUrl from '../assets/models/hy3d-boss-sid-p2-dec.glb';
import sidP3GlbUrl from '../assets/models/hy3d-boss-sid-p3-dec.glb';

const SPECS = {
  // eyes: { sep, y, z } in root space, face at −Z. hit: { r, h } invisible cylinder.
  // height: the vertical metres animateTripo scales the death fall against.
  1: { url: sidP1GlbUrl, height: 1.9, scaleBy: 'height', target: 1.9, faceFlip: true,
       eyes: { sep: .055, y: 1.67, z: -.38, scale: 1 }, hit: { r: .35, h: 1.9 },
       rim: [0.45, 0.18, 0.70] }, // violet trickster rim
  2: { url: sidP2GlbUrl, height: 8, scaleBy: 'height', target: 8, faceFlip: true,
       eyes: { sep: .112, y: 7.04, z: -1.15, scale: 2.5 }, hit: { r: 1.2, h: 8 },
       rim: [0.90, 0.28, 0.05] }, // molten seams rim
  3: { url: sidP3GlbUrl, height: 1.29, scaleBy: 'length', target: 1.9, faceFlip: true,
       eyes: { sep: .05, y: 1.13, z: -.77, scale: 1 }, hit: { r: .7, h: 1.3 },
       rim: [0.45, 0.18, 0.70] }, // violet trickster rim, stripped
};

const templates = {};

// One shared hitbox material for every boss form (never disposed).
const hitboxMat = new T.MeshBasicMaterial();

function rimFor(form) {
  const c = SPECS[form].rim;
  return sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 vDir = normalize(vViewPosition);
      float rim = pow(1.0 - clamp(dot(vDir, normal), 0.0, 1.0), 2.2);
      totalEmissiveRadiance += vec3(${c[0]}, ${c[1]}, ${c[2]}) * rim * 0.5;`);
  };
}

let bossLoad = null;
// pareto: boot no longer parses the 3 boss forms (11,897,880 B on disk);
// main.js preloads at wave-9 start. Dev boss/wavejump hashes load at boot
// so jump-to-wave-10 probes still see the real forms. If a boss spawns
// before preload finishes, the existing brute fallback covers it.
export async function loadHy3dBoss() {
  if (typeof location !== 'undefined' && /boss|victorytest|wavejump|autotest/.test(location.hash)) await preloadHy3dBoss();
}
export function preloadHy3dBoss() {
  if (!bossLoad) bossLoad = loadBossForms();
  return bossLoad;
}
async function loadBossForms() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const [form, spec] of Object.entries(SPECS)) {
    try {
      const gltf = await loader.loadAsync(spec.url);
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const bb = new T.Box3().setFromObject(scene);
      const size = new T.Vector3(); bb.getSize(size);
      const axis = spec.scaleBy === 'length' ? size.z : size.y;
      const s = spec.target / Math.max(.001, axis);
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
        o.material.onBeforeCompile = rimFor(form);
        o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      });
      templates[form] = inner;
      spec.url = null; // pareto: drop base64 data-URL reference after parse
    } catch (err) {
      // A missing boss file must degrade to the old brute actor, never kill
      // the game load (same rule as the Tripo fallback in step 38).
      console.warn(`Hy3d boss form ${form} failed to load, using fallback actor: ${err?.message || err}`);
      templates[form] = null;
    }
  }
}

export function bossReady(form) { return !!templates[form]; }

// Bare-root boss view: no rig, no clips — animateTripo() is its only motion.
// Views set isTripo: true (+ bossForm) so the existing animateTripo branch
// in main.js drives them.
export function bossActor(form) {
  if (!templates[form]) throw new Error(`Hy3d boss form ${form} model has not loaded yet`);
  const view = mountForm(null, form);
  view.root.name = 'horned-demon'; // same gate classification as the Tripo demons
  return view;
}

// (Re)mount one form's mesh + eyes + hitbox onto a view's root. view may be
// null (fresh actor) or an existing view being swapped to another form — the
// bossAura lives on the root, not the inner, so a phase-2 swap keeps it.
function mountForm(view, form) {
  const spec = SPECS[form];
  const inner = templates[form].clone();
  const root = view ? view.root : new T.Group();
  if (view) {
    // Swap: drop the old form's per-actor parts. The old inner shares the
    // template's geometry/material — remove only, never dispose. The eyes
    // and hitbox geometries are per-actor (userData.owned) — dispose them.
    if (view.inner) root.remove(view.inner);
    // Step 51a (Fable Q5): eyes live on the (old) inner now — remove them
    // from there, not from root (root.remove would be a silent no-op).
    if (view.eyes) { view.inner.remove(view.eyes); forgetEyes(view.eyes); view.eyes.traverse(o => { if (o.geometry?.userData?.owned) o.geometry.dispose(); if (o.material?.userData?.owned) o.material.dispose(); }); }
    if (view.hitbox) { root.remove(view.hitbox); view.hitbox.geometry?.dispose?.(); }
  }
  root.add(inner);
  const v = view || {
    root, isTripo: true, bossForm: form, tripoKind: 'boss',
    demon: true, // same flag actor() sets — the autotest + pose() read it
    eyes: null, bobPhase: Math.random() * 6.28,
  };
  v.inner = inner;
  v.bossForm = form;
  v.height = spec.height;
  v.basePos = inner.position.clone();
  const e = spec.eyes;
  v.eyes = demonEyes(e.sep, e.y, e.z, e.scale, -1, false, null, 'boss');
  // Step 51a (Fable Q5): eyes on `inner`, not `root` — see hy3d-demons.js.
  inner.add(v.eyes);
  // Invisible hit cylinder, sized to the form. The Sid torso is a narrow
  // sliver like the Tripo demons (step 38), so a steep close-range ray
  // threads the gap beside it without this. visible=false costs no draw
  // call and three's raycaster still intersects it. Shared material, never
  // disposed; per-actor geometry, owned so disposeActor frees it.
  const hit = new T.Mesh(new T.CylinderGeometry(spec.hit.r, spec.hit.r, spec.hit.h, 12), hitboxMat);
  hit.name = 'boss-hitbox'; hit.visible = false;
  hit.geometry.userData.owned = true;
  hit.position.y = spec.hit.h / 2;
  root.add(hit);
  v.hitbox = hit;
  // Step 40 fix (QA re-run): a form swap replaces the inner/eyes/hitbox
  // with brand-new meshes — the enemy record stamped at mount (main.js)
  // does not follow them, so shoot()'s firstHit.userData.enemy resolved
  // undefined and no gunfire could ever damage P2/P3 (merge-39 reproduced).
  // Re-stamp from the root's own record (set at mount; absent on a fresh
  // view, where the mount traverse stamps everything afterwards).
  if (root.userData.enemy) root.traverse(o => { o.userData.enemy = root.userData.enemy; });
  markActorLayer(root); // step 49: boss form (re-)mount stays on layer 1 (out of the puddle reflection)
  return v;
}

// Phase-2 transformation: P1 Sid → P2 Sid-Abigail, in place on the same
// root (same enemy id, same bossAura, same simulation state).
export function swapBossForm(view, form) {
  if (!templates[form]) throw new Error(`Hy3d boss form ${form} model has not loaded yet`);
  if (view.bossForm === form) return view;
  return mountForm(view, form);
}
