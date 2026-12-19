// Step 38 — Tripo character mounts (Tripo AI, decimated in step 38 part 1).
//
// The four decimated GLBs are UNRIGGED: one mesh, one material, no skeleton,
// no clips. They cannot take the Quaternius mocap retarget (characters.js)
// or the Gobkit own-clip path (demon-brute.js / gobkit-demons.js), so they
// mount as STATIC-POSED meshes on the existing animation roots instead:
//   - HERO: the procedural rig (characterMesh) stays underneath, hidden, and
//     keeps driving root motion, the hand-bone pistols, the sword blade and
//     the death fall; the Tripo Dante mesh rides hero.root as a visible skin.
//     Legs are POSED, not walk-cycled — say so honestly, see reports/city38.md.
//   - DEMONS: tripoActor() builds a bare root (no rig at all); animateTripo()
//     supplies the only motion — a walk bob + lean while advancing, a lunge
//     on the attack flash, and the same stagger→crumple death fall pose()
//     gives the rigged actors. Root motion, telegraphs, eyes and death timing
//     all still come from the simulation, so combat behaviour is unchanged.
//
// Scale: every decimated GLB ships normalized (bbox height 1.0, base y≈0,
// centred x/z), so height is just the target metres. Targets: Dante 1.8 m,
// brute 2.4 m, imp 1.6 m, pyro 1.7 m.
// Facing: the verifier reports face ('Y', −1) for dante/brute/imp — already
// -Z, the direction every actor faces (main.js orients local -Z at the
// player) — and ('Y', 1) for pyro, so the pyro inner is rotated PI at load.
// Frames in reports/city38-after/ are the check; if any model reads
// backwards there, flip its faceFlip here, not in the GLB.
// Eyes: demonEyes() seats are computed from the scaled bbox (face front at
// -depth/2, eye height 0.88H) — same -Z convention as the step-36 fix.
// Draw calls: 1 per Tripo mesh (+ its eye pair), same as a merged demon.
//
// Step 45 — RIGGED Tripo mounts. The Dante + imp dec GLBs were re-rigged in
// Blender (~/workspace/game-images/rig-step45/): a 23-bone armature with the
// EXACT canonical bone names the Quaternius characters use, so the existing
// mocap.js retarget + driver work unchanged. riggedTripoActor() builds a
// mocap-driven view (same animate() contract as characterMesh); when the
// rigged file or its clips are missing the caller falls back to the static
// tripoActor() above — a rig failure must never kill the game load.
//   - HERO: mountTripoHero() prefers the rigged Dante; the hidden Quaternius
//     rig keeps driving the guns/blade, and the visible driver is phase-synced
//     to it at mount (same clips, same durations) so hands and pistols stay
//     in step. driveTripoDante() advances it with the same per-frame inputs.
//   - DEMONS: the rigged imp (fast + base) gets its mocap driver; the windup
//     trigger in main.js fires on a.mocap, so the Sword_Attack clip plays as
//     the real 0.5 s attack anticipation. animateTripoRigged() drives it.
//     Brute + pyro stay static (not rigged in step 45).
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadMocapLibrary, retargetClips, makeMocapDriver } from './mocap.js';
import { demonEyes, registerStaticMount, syncStaticMount } from './world.js';
import danteGlbUrl from '../assets/models/tripo-dante-dec.glb';
import bruteGlbUrl from '../assets/models/tripo-demon-brute-dec.glb';
import impGlbUrl from '../assets/models/tripo-demon-imp-dec.glb';
import pyroGlbUrl from '../assets/models/tripo-demon-pyro-dec.glb';
import danteRiggedGlbUrl from '../assets/models/tripo-dante-rigged.glb';
import impRiggedGlbUrl from '../assets/models/tripo-demon-imp-rigged.glb';

const SPECS = {
  // eyes: { sep (half-separation), y (eye height), z (face front, -Z) }
  dante: { url: danteGlbUrl, height: 1.8, faceFlip: false, eyes: null },
  // wt40 (DMC expert round 2 §8): brute eyes re-seated from a node probe of
  // tripo-demon-brute-dec.glb (scaled 2.4 m; face is -Z, front surface at
  // x=±.09 is z=-.301 @y1.8, -.252 @y1.9, +.11 @y2.1 — the face slopes back
  // steeply above y~1.95). Old seat (±.075, 2.10, -.37) floated 0.48 m in
  // front of the skull at a height where the head is a thin sliver, so the
  // pair read as stray glows, not eyes. New seat y=1.85 (broad forward
  // face, surface ≈-.277 at x=±.09), z=-.33 (0.053 proud — the r=.052 eye
  // sphere sits half-proud, core/halo forward of it, same recipe as the
  // imp, whose eyes read at 8 m), sep .09 (0.18 m apart: ~11 px at 10 m).
  brute: { url: bruteGlbUrl, height: 2.4, faceFlip: false, eyes: { sep: .09, y: 1.85, z: -.33 } },
  imp: { url: impGlbUrl, height: 1.6, faceFlip: false, eyes: { sep: .055, y: 1.40, z: -.39 } },
  pyro: { url: pyroGlbUrl, height: 1.7, faceFlip: true, eyes: { sep: .055, y: 1.48, z: -.23 } },
};

const templates = {};
// Step 45: rigged templates (raw GLB scenes at scale 1 — the height scale
// goes on each actor clone, like characters.js) + their retargeted clip sets
// (built once from a throwaway clone; null when the retarget failed).
const riggedTemplates = {};
const riggedClips = {};

// One shared hitbox material for every Tripo demon (never disposed).
const hitboxMat = new T.MeshBasicMaterial();

function rimFor(kind, override) {
  // Mild fresnel rim so the textured body keeps a distance read at night —
  // same device the Gobkit demons use, weaker (their palettes are flatter).
  const c = override || (kind === 'dante' ? [0.55, 0.32, 0.28] : [0.75, 0.22, 0.08]);
  // Step 52 (Fable Q1): ground bounce + ember rim drawn in the IMP material
  // instead of by scene lights — the magenta hemisphere groundColor + the
  // pink-red rim light painted a pink slab on the ground under moving imps.
  // Table values verbatim: bounce #7A2A0C × 0.35, mask pow(saturate(-N.y), 1.5)
  // (underside only); rim #FF7A2E × 1.4, mask Fresnel pow(1-NdotV, 3.0) ×
  // saturate(N.y*0.5+0.5) (upper/outer edges). World-space normals via
  // vWorldNormal / vViewDirW, assigned after skinnormal/begin_vertex so
  // skinned meshes are correct. Imp-only: other kinds keep their existing
  // fresnel rim above, unchanged. Zero extra draw calls.
  // PALETTE-RULE TENSION (reported, not silently "fixed"): #FF7A2E has
  // B=46 > 0.1×255=25.5, marginally over the B ≤ 0.1×R guideline — used
  // verbatim anyway: a material term cannot paint the ground (that is the
  // whole point of the move), and the rule IS applied strictly to every
  // ground-reaching light (hemi groundColor, rim-light deletion, envOrb).
  const impTerms = kind === 'imp' ? `
      vec3 nW52 = normalize(vWorldNormal);
      vec3 vW52 = normalize(vViewDirW);
      float nDv52 = clamp(dot(nW52, vW52), 0.0, 1.0);
      float bounce52 = pow(clamp(-nW52.y, 0.0, 1.0), 1.5);
      float rim52 = pow(1.0 - nDv52, 3.0) * clamp(nW52.y * 0.5 + 0.5, 0.0, 1.0);
      totalEmissiveRadiance += vec3(0.478, 0.165, 0.047) * bounce52 * 0.35;
      totalEmissiveRadiance += vec3(1.0, 0.478, 0.180) * rim52 * 1.4;` : '';
  return sh => {
    sh.vertexShader = 'varying vec3 vWorldNormal;\nvarying vec3 vViewDirW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
      vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      vViewDirW = normalize(cameraPosition - (modelMatrix * vec4(transformed, 1.0)).xyz);`);
    sh.fragmentShader = 'varying vec3 vWorldNormal;\nvarying vec3 vViewDirW;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 vDir = normalize(vViewPosition);
      float rim = pow(1.0 - clamp(dot(vDir, normal), 0.0, 1.0), 2.2);
      totalEmissiveRadiance += vec3(${c[0]}, ${c[1]}, ${c[2]}) * rim * 0.75;${impTerms}`);
  };
}

export async function loadTripo() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const [kind, spec] of Object.entries(SPECS)) {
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
    } catch (err) {
      // A missing Tripo file must degrade to the procedural / Gobkit actor,
      // never kill the game load (same rule as the mocap fallback).
      console.warn(`Tripo ${kind} failed to load, using fallback actor: ${err?.message || err}`);
      templates[kind] = null;
    }
  }
  // Step 45: rigged Dante + imp (Blender re-rig). A failure here only costs
  // the animation — every caller falls back to the static mount above.
  for (const [kind, url] of [['dante', danteRiggedGlbUrl], ['imp', impRiggedGlbUrl]]) {
    try {
      const gltf = await loader.loadAsync(url);
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        if (o.material) o.material.userData.borrowed = true; // shared template — never disposed
        o.material.onBeforeCompile = rimFor(kind);
        o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      });
      riggedTemplates[kind] = gltf.scene;
    } catch (err) {
      console.warn(`Rigged Tripo ${kind} failed to load, using static mount: ${err?.message || err}`);
      riggedTemplates[kind] = null;
    }
  }
  // Pre-warm the retargeted clips while the mocap library is already being
  // loaded by loadCharacters() — by first spawn they are cached (or null).
  try { await loadMocapLibrary(); } catch { /* library failure degrades below */ }
  for (const kind of ['dante', 'imp']) {
    if (!riggedTemplates[kind]) { riggedClips[kind] = null; continue; }
    try {
      const bake = clone(riggedTemplates[kind]);
      let skinned = null;
      bake.traverse(o => { if (o.isSkinnedMesh && !skinned) skinned = o; });
      riggedClips[kind] = skinned?.skeleton ? retargetClips(skinned, { scale: 1 }) : null;
    } catch (err) {
      console.warn(`Rigged Tripo ${kind} mocap retarget failed, using static mount: ${err?.message || err}`);
      riggedClips[kind] = null;
    }
  }
}

export function tripoRiggedReady(kind) { return !!riggedTemplates[kind] && !!riggedClips[kind]; }

export function tripoReady(kind) { return !!templates[kind]; }

// Bare-root Tripo demon: no rig, no clips — animateTripo() is its only motion.
// Step 42: opts.tint (hex) re-skins a SHARED template mount per actor — the
// mesh is cloned from the template but the material is cloned per actor and
// multiplied by the tint, so the base/pyro mounts keep their own colours.
// The per-actor material is tagged owned so disposeActor frees it (the
// template material stays borrowed/shared); the rim is re-applied because
// Material.clone() does not carry onBeforeCompile. opts.rim overrides the
// rim colour to match the tint (pale ash / acid green / blood crimson).
export function tripoActor(kind, opts = {}) {
  if (!templates[kind]) throw new Error(`Tripo ${kind} model has not loaded yet`);
  const inner = templates[kind].clone();
  // Step 54 (Fable Q8): static-mount instancing — capture the template body
  // mesh + its SHARED template material BEFORE the tint block below clones
  // the material per actor. Exactly one mesh (the header guarantee) or the
  // view is not registered; the tint rides instanceColor instead.
  const bodyMeshes = [];
  inner.traverse(o => { if (o.isMesh) bodyMeshes.push(o); });
  const bodyMesh = bodyMeshes.length === 1 ? bodyMeshes[0] : null;
  const templateMat = bodyMesh ? bodyMesh.material : null;
  if (opts.tint !== undefined) {
    inner.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const m = o.material.clone();
      m.color.setHex(opts.tint);
      m.onBeforeCompile = rimFor(kind, opts.rim);
      m.userData.owned = true; m.userData.borrowed = false;
      o.material = m;
    });
  }
  const root = new T.Group();
  root.name = 'horned-demon'; // same gate classification as the rigged demons
  root.add(inner);
  const view = {
    root, inner, isTripo: true, tripoKind: kind, height: SPECS[kind].height,
    demon: true, // same flag actor() sets — the autotest + pose() read it
    eyes: null, bobPhase: Math.random() * 6.28,
    basePos: inner.position.clone(),
  };
  const e = SPECS[kind].eyes;
  if (e) {
    view.eyes = demonEyes(e.sep, e.y, e.z, 1, -1, false, opts.eyeTint || null);
    // Step 51a (Fable Q5): eyes on `inner`, not `root` — animateTripo()
    // bobs/leans `inner` while root-anchored eyes stayed fixed (see
    // hy3d-demons.js). `inner` starts at the origin with unit scale, so
    // the root-space seat transfers 1:1.
    inner.add(view.eyes);
  }
  if (kind !== 'dante') {
    // Step 38: invisible hit cylinder. The Tripo torso is a narrow sliver
    // (~0.15 m wide at chest height, mapped by ray fan: only x -0.55 of
    // -0.85..-0.25 hits at y 1.35), so a steep close-range ray threads the
    // gap beside it where the 0.6 m procedural demon's torso caught the
    // same shot. The cylinder (r 0.35, the demon's height, on the root axis
    // the aim targets) is raycast-only: visible=false costs no draw call
    // and three's raycaster still intersects it. Shared material, never
    // disposed; per-actor geometry, owned so disposeActor frees it.
    const hit = new T.Mesh(new T.CylinderGeometry(.35, .35, SPECS[kind].height, 12), hitboxMat);
    hit.name = 'tripo-hitbox'; hit.visible = false;
    hit.geometry.userData.owned = true;
    hit.position.y = SPECS[kind].height / 2;
    root.add(hit);
    view.hitbox = hit;
  }
  // Step 54 (Fable Q8): register the static mount for mobile-tier
  // instancing (one InstancedMesh per kind). Rigged imps are NOT registered
  // — see riggedTripoActor below. Hero ('dante') is excluded in world.js.
  if (bodyMesh) registerStaticMount(view, `tripo:${kind}`, bodyMesh, templateMat, opts.tint ?? null);
  return view;
}

// Step 45: mocap-driven Tripo actor (Dante + imp only). The clone MUST be a
// SkeletonUtils.clone — a plain .clone() shares one skeleton across every
// actor, so animating one would animate all. Clips are the cached retarget
// from loadTripo(); the caller checks tripoRiggedReady() first, so a missing
// rig can only throw on a genuinely broken template.
export function riggedTripoActor(kind, opts = {}) {
  if (!riggedTemplates[kind] || !riggedClips[kind]) throw new Error(`Rigged Tripo ${kind} is not ready`);
  const model = clone(riggedTemplates[kind]);
  // Step 31 rule (characters.js): SkeletonUtils.clone() re-derives every
  // skinned mesh's bindMatrixInverse as inverse(bindMatrix) — restore the
  // template's inverses on the clone before anything measures or renders it.
  const srcMeshes = new Map();
  riggedTemplates[kind].traverse(o => { if (o.isSkinnedMesh) srcMeshes.set(o.name, o); });
  const bones = new Map();
  model.traverse(o => {
    if (o.isBone) bones.set(o.name, o);
    if (!o.isMesh) return;
    if (o.isSkinnedMesh && srcMeshes.has(o.name)) {
      o.bindMatrixInverse.copy(srcMeshes.get(o.name).bindMatrixInverse);
      o.boundingBox = null;
    }
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
  });
  // Same per-actor tint rule as tripoActor (step 42): clone the material,
  // multiply the tint, re-apply the rim (clone() drops onBeforeCompile).
  if (opts.tint !== undefined) {
    model.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const m = o.material.clone();
      m.color.setHex(opts.tint);
      m.onBeforeCompile = rimFor(kind, opts.rim);
      m.userData.owned = true; m.userData.borrowed = false;
      o.material = m;
    });
  }
  // Height scale on the model itself (characters.js pattern): bones + mesh
  // scale together, mixer rotations stay scale-invariant, foot planting
  // measures in root units. The rigged GLB ships normalized (height 1.0,
  // base y≈0, centred x/z) like the static one.
  model.scale.setScalar(SPECS[kind].height);
  // Step 51a (Fable Q6): rest-pose leg quaternions for the stride amplifier
  // — captured at bind, BEFORE the mixer de-phase update below poses the
  // bones (after that, "rest" would be a random locomotion pose).
  const legRest = {};
  for (const n of ['thigh_l', 'thigh_r', 'calf_l', 'calf_r']) { const b = bones.get(n); if (b) legRest[n] = b.quaternion.clone(); }
  const inner = new T.Group();
  inner.add(model);
  const root = new T.Group();
  root.name = kind === 'dante' ? 'TripoDante' : 'horned-demon';
  root.add(inner);
  const mocap = makeMocapDriver(model, { demon: kind !== 'dante', fade: kind === 'imp' ? 0.15 : undefined }, riggedClips[kind]);
  // De-phase locomotion like characters.js — a pack must not walk in lockstep.
  mocap.mixer.update(Math.random() * 4);
  const view = {
    root, inner, model, bones, mocap, isTripo: true, tripoKind: kind,
    height: SPECS[kind].height, demon: kind !== 'dante', rigged: true,
    eyes: null, bobPhase: Math.random() * 6.28,
    basePos: inner.position.clone(), _footCorr: 0, _last: null, _legRest: legRest,
  };
  // Step 54 (Fable Q8): deliberately NOT registered for static-mount
  // instancing — this is a SkinnedMesh; its bone matrices are per-mesh, so
  // per-instance animation is impossible without a rewrite.
  // Step 52: dev probe handle — the gates agent reads mocap loco / action
  // weights / timeScale off the root (no other read path exists: the mixer
  // is not in the scene graph). Zero gameplay effect, zero draw calls.
  root.userData.tripoView = view;
  const e = SPECS[kind].eyes;
  if (e) {
    view.eyes = demonEyes(e.sep, e.y, e.z, 1, -1, false, opts.eyeTint || null);
    // Step 51a (Fable Q5): eyes on `inner`, not `root` — see tripoActor
    // above; the rigged imp's inner is driven by animateTripoRigged().
    inner.add(view.eyes);
  }
  if (kind !== 'dante') {
    const hit = new T.Mesh(new T.CylinderGeometry(.35, .35, SPECS[kind].height, 12), hitboxMat);
    hit.name = 'tripo-hitbox'; hit.visible = false;
    hit.geometry.userData.owned = true;
    hit.position.y = SPECS[kind].height / 2;
    root.add(hit);
    view.hitbox = hit;
  }
  return view;
}

// Hero skin: hide the procedural rig's visible meshes (bones, guns, blade
// stay live underneath) and ride the Tripo Dante mesh on hero.root.
// Rollback: add #procedural-hero to the URL and the Quaternius hero shows.
// Step 45: prefers the rigged Dante (same skin, mocap-driven body); falls
// back to the static mount when the rig or its clips failed to load.
export function mountTripoHero(hero) {
  if (tripoRiggedReady('dante')) return mountRiggedTripoHero(hero);
  if (!templates.dante) return false;
  if (typeof location !== 'undefined' && location.hash.includes('procedural-hero')) return false;
  hero.model.traverse(o => { if (o.isMesh || o.isSkinnedMesh) o.visible = false; });
  (hero.tails || []).forEach(t => { t.visible = false; });
  const v = tripoActor('dante');
  v.root.name = 'TripoDante';
  hero.root.add(v.root);
  hero.tripoDante = v;
  return true;
}

// Step 45: rigged hero mount. The hidden Quaternius rig keeps driving the
// guns/blade; the visible driver is phase-synced to it at mount (same clips,
// same durations, same action times) so the visible hands and the pistols
// stay in step instead of drifting apart on independent random offsets.
export function mountRiggedTripoHero(hero) {
  if (typeof location !== 'undefined' && location.hash.includes('procedural-hero')) return false;
  hero.model.traverse(o => { if (o.isMesh || o.isSkinnedMesh) o.visible = false; });
  (hero.tails || []).forEach(t => { t.visible = false; });
  const v = riggedTripoActor('dante');
  v.root.name = 'TripoDante';
  hero.root.add(v.root);
  hero.tripoDante = v;
  if (hero.mocap && v.mocap) {
    for (const k of ['idle', 'walk', 'walkStrafe', 'jog', 'sprint', 'pistolIdle', 'pistolAim']) {
      const h = hero.mocap.actions[k], t = v.mocap.actions[k];
      if (h && t) t.time = h.time;
    }
  }
  return true;
}

// Step 45: advance the rigged hero driver with the same per-frame inputs
// pose() feeds the hidden rig. Called from main.js right after pose(hero).
export function driveTripoDante(v, time, moving, aim, shooting, melee, hurt, dead, moveDot = 1) {
  const dt = v._last === null ? 1 / 60 : Math.min(.12, Math.max(0, time - v._last));
  v._last = time;
  v.mocap.animate(time, moving, aim, shooting, melee, hurt, dead, moveDot);
  v.mocap.update(dt);
}

// The only motion a Tripo demon gets: walk bob + forward lean, attack lunge,
// and the same stagger→crumple death fall pose() gives rigged actors (the
// drop is scaled by height against the procedural rig's 2.05 m).
export function animateTripo(a, dt, moving, flash, dead, time, threat = 0) {
  if (dead > 0) {
    const t1 = Math.min(1, dead / .45), t2 = Math.max(0, Math.min(1, (dead - .45) / .85));
    const e1 = t1 * t1 * (3 - 2 * t1), e2 = t2 * t2 * (3 - 2 * t2);
    a.root.rotation.z = e1 * .5 * (1 - e2);
    a.root.rotation.x = e2 * 1.5;
    // Step 42: a winged bat's root Y is owned by the hover block in main.js
    // (dead bats drop at 6 m/s there) — do not overwrite it with the sink.
    if (!a.wings) a.root.position.y = -e2 * .88 * (a.height / 2.05);
    a.inner.position.y = a.basePos.y;
    a.inner.rotation.x = 0; a.inner.rotation.z = 0;
    syncStaticMount(a); // step 54 (Fable Q8): the death fall is a root transform — the instance must follow it until disposal
    return;
  }
  a.root.rotation.z = 0;
  // Step 42: the wings block sets root.rotation.x = .5 mid-dive (before this
  // call) — keep it for winged bats; non-winged mounts keep the old reset.
  if (!a.wings) a.root.rotation.x = 0;
  // Step 42: same ownership — the bat hovers at 2.2-3 m via the wings block
  // (main.js), which runs before this call; zeroing Y here grounded every
  // Tripo bat below the frame. Non-winged mounts keep the old reset.
  if (!a.wings) a.root.position.y = 0;
  a.bobPhase += dt * (moving ? 9 : 2);
  const bob = moving ? Math.abs(Math.sin(a.bobPhase)) * .05 : Math.sin(a.bobPhase) * .008;
  a.inner.position.y = a.basePos.y + bob;
  a.inner.position.z = a.basePos.z + (flash > 0 ? -.12 : 0);
  a.inner.rotation.z = moving ? Math.sin(a.bobPhase) * .02 : 0;
  // Step 53 (Fable Q6): threat display — a rear lean. The gargoyle's wings
  // are baked into its static GLB, so the display is a lean + eye flare,
  // not a wing pose. The lean is a fixed -.12 (rear), opposite the walk
  // .06 (forward); the eye flare rides the windup param in main.js.
  a.inner.rotation.x = moving ? .06 : (threat ? -.12 : 0);
  syncStaticMount(a); // step 54 (Fable Q8): per-frame instance-matrix sync, no-op unless the mobile tier is ON
}

// Step 45: rigged Tripo demon driver — same inputs as animateTripo, but the
// body is driven by the retargeted mocap clips (locomotion crossfade +
// windup/hit/death one-shots via the driver; the windup trigger in main.js
// fires on a.mocap). The root death fall mirrors pose()'s two-phase fall
// for rigged actors; the lowest-foot alignment is the same feedback
// characters.js animate() uses (measure with last frame's pose, nudge the
// inner group). The attack lunge and walk bob/lean ride on top, unchanged.
const _TV = new T.Vector3();
const _dq = new T.Quaternion(), _dqAmp = new T.Quaternion(), _IDENT_Q = new T.Quaternion();
export function animateTripoRigged(a, dt, moving, flash, dead, time, hurt = 0, planarSpeed = 0) {
  if (dead > 0) {
    // Death clip on the bones + the same stagger→crumple root fall.
    a.mocap.animate(time, 0, 0, 0, 0, 0, dead);
    a.mocap.update(dt);
    const t1 = Math.min(1, dead / .45), t2 = Math.max(0, Math.min(1, (dead - .45) / .85));
    const e1 = t1 * t1 * (3 - 2 * t1), e2 = t2 * t2 * (3 - 2 * t2);
    a.root.rotation.z = e1 * .5 * (1 - e2);
    a.root.rotation.x = e2 * 1.5;
    if (!a.wings) a.root.position.y = -e2 * .88 * (a.height / 2.05);
    a.inner.position.y = a.basePos.y;
    a.inner.rotation.x = 0; a.inner.rotation.z = 0;
    return;
  }
  a.root.rotation.z = 0;
  if (!a.wings) a.root.rotation.x = 0;
  if (!a.wings) a.root.position.y = 0;
  // Step 52 (Fable Q3): the walk clip now drives — `moving` arrives as a
  // walk-band value (0.3/0, from planarSpeed in main.js), so setLoco
  // selects Walk_Formal_Loop instead of Sprint_Loop. The cycle is driven by
  // DISTANCE: one full cycle covers strideDistance 0.85 m, so timeScale =
  // walkClipDuration × planarSpeed / 0.85 (Fable). Clip duration is read
  // at runtime — never hardcoded. This REPLACES the 51a fixed setRate(0.8)
  // stopgap (a sprint retime); setRate is called here with the distance-
  // derived rate and nowhere else for the imp, so nothing overwrites it
  // each frame. The leg-swing amplifier below still applies (×1.25), as do
  // lean .10 / sway .035.
  // Step 53 (Fable Q7): the 1.20 s cycle is ACCEPTED — lock it. The clamp
  // caps the playback rate at 1.11×, so the cycle never drops below
  // 1.333/1.11 = 1.20 s (Fable's 1.16–1.25 s band, target 1.20 s, foot
  // contacts 0.60 s apart); the 0.85 floor keeps a slow walk from
  // stretching past ~1.57 s. NO retime of the clip itself.
  let impRate = 1, impCycleT = 0;
  if (a.tripoKind === 'imp') {
    const walkDur = a.mocap.actions.walk?.getClip().duration || 1;
    impRate = T.MathUtils.clamp(walkDur * (planarSpeed || 0) / 0.85, 0.85, 1.11);
    a.mocap.setRate(impRate);
    impCycleT = walkDur / impRate; // actual played cycle period (s)
  }
  a.mocap.animate(time, moving, 0, flash ? 1 : 0, flash ? 1 : 0, hurt, 0);
  a.mocap.update(dt);
  // Step 51a: amplify the leg swing ~25% — scale the rotation delta from
  // the bind pose (post-mixer, per-actor). The mixer re-sets the bones
  // every frame, so the amplification never accumulates; at rest the delta
  // is ~identity, so idle is untouched. Runs before the lowest-foot
  // feedback below, so the foot correction measures the amplified pose.
  // (No IK exists — the "locked planted feet" are the existing _footCorr
  // feedback, not a true plant.)
  if (a.tripoKind === 'imp' && a._legRest) {
    for (const n of ['thigh_l', 'thigh_r', 'calf_l', 'calf_r']) {
      const b = a.bones.get(n), rest = a._legRest[n];
      if (!b || !rest) continue;
      _dq.copy(rest).invert().multiply(b.quaternion);
      _dqAmp.slerpQuaternions(_IDENT_Q, _dq, 1.25);
      b.quaternion.copy(rest).multiply(_dqAmp);
    }
  }
  // Lowest-foot ground alignment (feedback — converges, never accumulates:
  // lowest is re-measured every frame after the previous correction).
  a.inner.updateMatrixWorld(true);
  let lowest = Infinity;
  for (const name of ['foot_l', 'foot_r']) {
    const b = a.bones.get(name);
    if (b) lowest = Math.min(lowest, b.getWorldPosition(_TV).y);
  }
  if (isFinite(lowest)) a._footCorr = (a._footCorr || 0) - lowest * .92 - .04;
  // Step 52: bob in phase with the distance-driven walk cycle — |sin| gives
  // two bobs per 2π of phase, so bobPhase rate = 2π / cycleT puts one bob
  // per foot contact. Non-imps keep the old 9/s rate. (Exact contact-phase
  // alignment vs the clip is not forced — frequency match only; the gates
  // agent checks the feet visually.)
  const bobRate = moving ? (a.tripoKind === 'imp' && impCycleT > 0 ? 2 * Math.PI / impCycleT : 9 * impRate) : 2;
  a.bobPhase += dt * bobRate;
  const bob = moving ? Math.abs(Math.sin(a.bobPhase)) * .05 : Math.sin(a.bobPhase) * .008;
  a.inner.position.y = a.basePos.y + bob + (a._footCorr || 0);
  a.inner.position.z = a.basePos.z + (flash ? -.12 : 0);
  // Step 51a: deeper forward lean (.06 -> .10) + wider sway (.02 -> .035)
  // for the imp — torso counter-rotation and a stalking chest pitch.
  a.inner.rotation.z = moving ? Math.sin(a.bobPhase) * (a.tripoKind === 'imp' ? .035 : .02) : 0;
  a.inner.rotation.x = moving ? (a.tripoKind === 'imp' ? .10 : .06) : 0;
}
