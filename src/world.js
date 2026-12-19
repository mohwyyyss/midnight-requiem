import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import cobbleColorUrl from '../assets/textures/cobblestone_01_diff_1k.jpg';
import cobbleNormalUrl from '../assets/textures/cobblestone_01_nor_gl_1k.jpg';
import cobbleRoughUrl from '../assets/textures/cobblestone_01_rough_1k.jpg';
import { bakeSkyEnv, HORIZON, fogHorizon, timeU } from './sky.js';
import brickColorUrl from '../assets/textures/brick_wall_001_diffuse_1k.jpg';
import brickNormalUrl from '../assets/textures/brick_wall_001_nor_gl_1k.jpg';
import brickRoughUrl from '../assets/textures/brick_wall_001_rough_1k.jpg';
import sandColorUrl from '../assets/textures/large_sandstone_blocks_diff_1k.jpg';
import sandNormalUrl from '../assets/textures/large_sandstone_blocks_nor_gl_1k.jpg';
import sandRoughUrl from '../assets/textures/large_sandstone_blocks_rough_1k.jpg';
import stainedGlassUrl from '../assets/stained-glass-window.webp';
import demonSkinUrl from '../assets/demon-skin.webp';
import hdrCobbleUrl from '../assets/hdris/cobblestone_street_night_1k.hdr';
import hdrVignaioliUrl from '../assets/hdris/vignaioli_night_1k.hdr';
import statueData from '../assets/gothic-statue.json';
import angelGlbUrl from '../assets/models/guardian-angel.glb';
import fenceGlbUrl from '../assets/models/iron-fence.glb';
import hunterGlbUrl from '../assets/models/hunter-figure.glb';
import trellisBruteGlbUrl from '../assets/models/trellis-demon-brute-dec.glb';
import trellisGargoyleGlbUrl from '../assets/models/trellis-gargoyle-dec.glb';
import trellisTombstoneGlbUrl from '../assets/models/trellis-tombstone-dec.glb';
import trellisFacadeGlbUrl from '../assets/models/trellis-cathedral-facade-dec.glb';
import facade1GlbUrl from '../assets/models/building-facade-1.glb';
import facade2GlbUrl from '../assets/models/building-facade-2.glb';
import facade3GlbUrl from '../assets/models/building-facade-3.glb';
import facadeNear1BigglassGlbUrl from '../assets/models/building-facade-near-1-bigglass.glb';
import facadeNear3BigglassGlbUrl from '../assets/models/building-facade-near-3-bigglass.glb';
import facadeNear2AtlasGlbUrl from '../assets/models/building-facade-near-2-atlas.glb';
import facadeUpper1GlbUrl from '../assets/models/building-facade-upper-1.glb';
import facadeUpper2GlbUrl from '../assets/models/krea-building-facade-upper-2.glb';
import facadeUpper3GlbUrl from '../assets/models/hy3d-building-facade-upper-3-v4.glb';
import columnGlbUrl from '../assets/models/broken-column.glb';
import coffinGlbUrl from '../assets/models/coffin.glb';
import { characterMesh, coatTexture } from './characters.js';
import { buildAmbient } from './ambient.js';
const boxGeo = new T.BoxGeometry(1,1,1);
const sphereGeo = new T.SphereGeometry(1,12,8);
// Shared procedural grain bump: speckled stone/steel micro-relief so props
// built from the flat-color mat() helper stop reading as untextured boxes.
let grainBump = null;
function grainBumpTex() {
  if (grainBump) return grainBump;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 3200; i++) {
    const v = 96 + (Math.random() * 64 | 0);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, .6 + Math.random() * 1.6, 0, 7); g.fill();
  }
  grainBump = new T.CanvasTexture(c);
  grainBump.wrapS = grainBump.wrapT = T.RepeatWrapping; grainBump.repeat.set(2, 2);
  return grainBump;
}
// Step 49 perf: mat() results are cached by (color, metalness, roughness) —
// identical params used to mint a fresh material per call, which blocked the
// end-of-build batch merge (it keys on material identity) and cost one draw
// call per box. Same uniforms, same bump map/scale — zero visual change.
const matCache = new Map(), matSet = new Set();
export const mat = (c, metalness = 0, roughness = .65) => {
  const key = c + '|' + metalness + '|' + roughness;
  let m = matCache.get(key);
  if (!m) {
    m = new T.MeshStandardMaterial({ color:c, metalness, roughness });
    m.bumpMap = grainBumpTex(); m.bumpScale = metalness > .3 ? .012 : .03;
    matCache.set(key, m); matSet.add(m);
  }
  return m;
};
// Step 49 perf: actors (Dante, demons, civilians, boss) live on layer 1 so
// the puddle Reflector's virtual camera (layer 0 only, set in main.js) skips
// them — the reflection pass drops ~118 calls. The main camera, the shoot
// raycaster and the moon shadow camera all enable layer 1, so gameplay,
// shooting and shadows are unchanged. Call after the root is fully built
// (all mounts/additions done); idempotent, safe to re-call after form swaps.
export function markActorLayer(root) {
  root.traverse(o => { if (o.isMesh || o.isSprite || o.isPoints) o.layers.set(1); });
}
export function box(g,m,x,y,z,w,h,d) { const o=new T.Mesh(boxGeo,m); o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=true;o.receiveShadow=true;g.add(o);return o; }
function orb(g,m,x,y,z,w,h,d){const o=new T.Mesh(sphereGeo,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=true;g.add(o);return o;}
function cone(g,m,x,y,z,r,h,tilt=0){const o=new T.Mesh(new T.ConeGeometry(r,h,6),m);o.position.set(x,y,z);o.rotation.z=tilt;o.castShadow=true;g.add(o);return o;}
// Step 51a (Fable Q2): the TPP pistols read as flat boards at gameplay
// distance (~12 px wide at 6.7 m) — 5 flat unit boxes, no bevel, no sights,
// one value. Fixes, all at zero net draw calls (5 meshes/gun, as before):
// slide widened 1.33x with a step over the grip/barrel; real 6-8 mm chamfers
// (RoundedBoxGeometry); object-space vertical value gradient baked as
// vertex colours (top ~1.35x, bottom 0.6x); roughness zones (slide .3,
// grip .75); a cool fresnel rim on the steel; a 12.6 deg hold cant; and
// emissive night sights (2 rear + 1 front) as ONE merged 3-dot mesh per gun
// — paid for by merging the muzzle cap into the barrel (same steel).
// The FPP viewmodel (weapon-view.js) already has bevels, gradient texture
// and tritium dots — untouched. No inspect/cutscene close-up exists, so the
// chunky version is the only version (2.1 m sword close-up is the closest
// TPP ever gets; the chunk holds up there too).
// Step 53 (Fable Q9): the gradient is NORMAL-based now, not Y-based —
// the slide's value gap comes from which face the light sees, not how high
// the vertex sits. Top-facing (ny > 0.5) → top (1.35 slide, 1.5 rib);
// sides (|ny| ≤ 0.5) → 0.8; bottom (ny < -0.5) → 0.6. The Y-based version
// lit the whole upper half of the slide, so the slide read flat against the
// coat at distance; the normal version keeps the top plane bright and the
// sides dark, so the gun separates from the dark coat/trousers at 3.2+ m.
// RoundedBoxGeometry is non-indexed, so the rounded corners interpolate
// the gradient smoothly across the edge (a soft falloff, not a hard step).
function pistolGradient(geo, top = 1.35, bottom = 0.6, side = 0.8) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const ny = nor.getY(i);
    const v = ny > 0.5 ? top : ny < -0.5 ? bottom : side;
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new T.BufferAttribute(col, 3));
  return geo;
}
// Cool, narrow fresnel rim on the pistol steel — separates the gun from dark
// backgrounds and from the body. One shared function so Ivory/Ebony share a
// program (same onBeforeCompile source).
function pistolRim(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
    float pRim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);
    totalEmissiveRadiance += vec3(0.55, 0.65, 0.85) * pRim * 0.3;`);
}
const _pistolGeos = {};
function pistolGeos() {
  if (_pistolGeos.slide) return _pistolGeos;
  _pistolGeos.slide = pistolGradient(new RoundedBoxGeometry(.14, .12, .42, 2, .008));
  _pistolGeos.rib = pistolGradient(new RoundedBoxGeometry(.07, .025, .36, 2, .004), 1.5); // step 53 (Fable Q9): rib top 1.5× (was the 1.35 default)
  _pistolGeos.grip = new RoundedBoxGeometry(.08, .22, .11, 2, .006);
  // barrel + muzzle cap merged (one mesh, one material) — the dark muzzle
  // tip is a 1 px read at gameplay distance; merging it frees the mesh the
  // night sights need, keeping the gun at 5 meshes. Gradient applied AFTER
  // the merge (mergeGeometries needs consistent attributes).
  const muzzle = new T.BoxGeometry(.035, .035, .006);
  muzzle.translate(0, 0, -.053);
  // RoundedBoxGeometry is non-indexed, BoxGeometry is indexed — mergeGeometries
  // returns null on a mixed list, so de-index the muzzle first.
  _pistolGeos.barrel = pistolGradient(mergeGeometries([new RoundedBoxGeometry(.065, .065, .1, 2, .005), muzzle.toNonIndexed()]));
  // night sights: 2 rear dots + 1 front dot, one merged mesh per gun.
  // NOTE: RoundedBoxGeometry UVs are a continuous rounded wrap, NOT a clean
  // per-face map — a canvas sight texture would smear, so the sights are real
  // geometry, not a texture.
  // Dots are authored in the sights mesh's local space; the mesh sits at
  // z=-.18 (rib centre), so local z +.14/-.14 lands on the rib's rear/front
  // ends, y .08 just above the rib top (.0775).
  const dots = [];
  for (const [dx, dz] of [[-.02, .14], [.02, .14], [0, -.14]]) {
    const s = new T.SphereGeometry(.008, 6, 5);
    s.translate(dx, .08, dz);
    dots.push(s);
  }
  _pistolGeos.sights = mergeGeometries(dots);
  return _pistolGeos;
}
const _pistolMats = {};
function pistolMats(white) {
  const k = white ? 'ivory' : 'ebony';
  if (_pistolMats[k]) return _pistolMats[k];
  const steel = new T.MeshStandardMaterial({ color: white ? 0xd5d9db : 0x20232b, metalness: .8, roughness: .3, vertexColors: true });
  steel.bumpMap = grainBumpTex(); steel.bumpScale = .012;
  steel.onBeforeCompile = pistolRim;
  // top rib: the bright top plane (1.5-2x the side value, via a lighter
  // base colour + the same vertical gradient).
  const rib = new T.MeshStandardMaterial({ color: white ? 0xe9edf1 : 0x51565f, metalness: .8, roughness: .3, vertexColors: true });
  rib.bumpMap = grainBumpTex(); rib.bumpScale = .012;
  rib.onBeforeCompile = pistolRim;
  // tritium green, pushed past the 1.08 bloom threshold so the dots glow.
  const sights = new T.MeshBasicMaterial({});
  sights.color.setRGB(.73, 1.4, .52);
  _pistolMats[k] = { steel, rib, sights };
  return _pistolMats[k];
}
export function pistol(white=false){
  const g=new T.Group(), geos = pistolGeos(), mats = pistolMats(white);
  const grip=mat(0x171215, 0, .75); // step 51a: grip/frame matte (0.75) vs slide gloss (0.3)
  const add = (geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  add(geos.slide, mats.steel, 0, 0, -.18);
  add(geos.rib, mats.rib, 0, .065, -.18);
  add(geos.grip, grip, 0, -.14, -.015).rotation.x = -.22;
  add(geos.barrel, mats.steel, 0, -.05, -.4);
  add(geos.sights, mats.sights, 0, 0, -.18);
  return g;
}
export function sword(){const g=new T.Group(),steel=mat(0xbec8d2,.85,.25),dark=mat(0x28222a,.55),red=mat(0x581b25);box(g,steel,0,.7,0,.14,1.5,.045);cone(g,steel,0,1.5,0,.10,.3);box(g,dark,0,-.12,0,.09,.35,.09);box(g,steel,0,.06,0,.53,.075,.1);orb(g,red,0,.02,.06,.1,.13,.04);orb(g,steel,0,-.34,0,.08,.08,.08);return g;}
// Coat tail panel: a segmented cloth sheet that flares and curves away from
// the body toward the hem — geometry, not just a flat shell. Shares Dante's
// procedural weave texture so the panels read as the same dyed wool.
function coatPanel(x,y,z,w=.36){
 const geo=new T.PlaneGeometry(w,1.12,4,9),pos=geo.attributes.position;
 for(let i=0;i<pos.count;i++){
  const ny=1-(pos.getY(i)+.56)/1.12; // 0 at the waist, 1 at the hem
  pos.setX(i,pos.getX(i)*(1+.42*ny)); // hem flare
  pos.setZ(i,pos.getZ(i)-.16*ny*ny);  // cloth curves away from the legs
 }
 geo.computeVertexNormals();
 const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x9f1730,map:coatTexture(),side:T.DoubleSide,roughness:.82,metalness:0}));
 m.position.set(x,y,z);m.castShadow=true;return m;
}
// Demon eye glow: two ember-bright spheres merged into ONE geometry (one draw
// call per demon), additive so they read as glow not paint, fog-independent so
// they stay visible far away where the fogged body is just a shape. Raycast is
// disabled — a glow at aim height must never swallow a bullet (round-6 lesson).
let eyeProto = null, haloProto = null;
// Step 47b (Fable demon-eye verdict) — shared uniforms for the eye shader.
// ONE object shared by every demon's eye material (each material's
// onBeforeCompile links the same uniform objects), so a single per-frame
// update in main.js tick covers all demons. uViewportH is the DRAWING-BUFFER
// height (incl. pixelRatio): Fable's 3.5 px is at 1080p device px.
export const eyeUniforms = {
  uMinEyePx: { value: 3.5 },
  uViewportH: { value: 1080 },
  uTanHalfFov: { value: Math.tan(35 * Math.PI / 180) },
};
export function updateEyeUniforms(viewportH, tanHalfFov) {
  eyeUniforms.uViewportH.value = viewportH;
  eyeUniforms.uTanHalfFov.value = tanHalfFov;
  // Step 53 (Fable Q11): floor the minimum eye radius at ~1.3 px so the hot
  // core never drops below ~1 px radius in the drawing buffer at low render
  // heights (the un-floored 3.5 × vpH/1080 is 0.97 px at SwiftShader's
  // vpH 300 — the core rasterises to sub-pixel and the bloom pass eats it).
  // At 1080p the floor is inert (3.5 > 1.3).
  eyeUniforms.uMinEyePx.value = Math.max(1.3, 3.5 * viewportH / 1080);
}

// ---- Step 54 (Fable Q8): mobile tier ----
// One switch, default OFF on desktop. The coordinator wires it at merge
// (main.js cannot be edited in this slice): `setMobileTier(true)` on
// touch/small screens (see detectMobileTier), `getTierStats(renderer)` for
// the live draw-call count. What the tier does:
//   - eyes: every demonEyes pair registers here; tier ON hides the 2 halo +
//     2 bloom sprites per demon (4 draw calls each) and eyeFlicker skips
//     their per-frame updates. The single merged eye-core mesh stays.
//   - static bodies: unrigged Tripo/Hy3D mounts (1 mesh / 1 material) are
//     instanced per kind via registerStaticMount/syncStaticMount (same
//     live-Set + per-frame bone/world-matrix pattern as demon-brute.js
//     syncBruteDetails). Rigged/skinned bodies (rigged imp, Gobkit,
//     chain-brute, procedural actor) CANNOT be instanced — a SkinnedMesh
//     carries its bone matrices per mesh, so per-instance animation is
//     impossible without a rewrite — and are deliberately NOT registered.
//   - street: city.js registers its own handler (merged street mesh).
//   - telegraph rings: impact.js makeTelegraphPool (one InstancedMesh).
// Desktop path is untouched while the tier is OFF: no mesh is hidden, no
// pool is created, no per-frame sync runs.
let mobileTierOn = false;
const tierHandlers = new Set();
// NOTE step 54 merge: eyeRegistry is declared once below (eyes slice, Q1
// probe registry) and shared by setMobileTier's halo/bloom hide loop.
export function registerMobileTierHandler(fn) { tierHandlers.add(fn); }
export function isMobileTier() { return mobileTierOn; }
// Same touch heuristic main.js already uses (pointer:coarse or <=800 px).
export function detectMobileTier() {
  try {
    return (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches)
      || (typeof innerWidth !== 'undefined' && innerWidth <= 800);
  } catch { return false; }
}
export function getTierStats(renderer) {
  return {
    mobileTier: mobileTierOn,
    drawCalls: renderer?.info?.render?.calls ?? null,
    geometries: renderer?.info?.memory?.geometries ?? null,
    textures: renderer?.info?.memory?.textures ?? null,
  };
}
export function setMobileTier(on) {
  mobileTierOn = !!on;
  if (typeof window !== 'undefined') window.__mobileTier = mobileTierOn; // perf.ts reads it for the PERF rows
  for (const eyes of eyeRegistry) {
    // Stale entries (view disposed, root no longer under a Scene) are
    // skipped, not pruned: a view is briefly parentless between creation
    // and scene.add, and pruning there would drop a live demon's eyes.
    let top = eyes; while (top.parent) top = top.parent;
    if (!top.isScene) continue;
    const show = !mobileTierOn;
    for (const h of eyes.userData.halos || []) h.visible = show;
    for (const b of eyes.userData.blooms || []) b.visible = show;
  }
  for (const fn of tierHandlers) fn(mobileTierOn);
  applyStaticMountTier(mobileTierOn);
}

// ---- Static-mount instancing (Tripo/Hy3D unrigged mounts only) ----
const STATIC_CAP = 32; // per kind — waves never field 32 of one kind
const staticPools = new Map(); // key -> { mesh, slots: Map<view, idx>, free: [], next }
const staticMounts = new Set(); // { view, kind, key, mesh, mat, local, tint }
const _sm1 = new T.Matrix4(), _smZero = new T.Matrix4().makeScale(0, 0, 0);
const _smWhite = new T.Color(0xffffff);
function staticPoolFor(entry, scene) {
  let pool = staticPools.get(entry.key);
  if (pool) return pool;
  const mesh = new T.InstancedMesh(entry.mesh.geometry, entry.mat, STATIC_CAP);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false; // template meshes are frustumCulled=false too
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.visible = false; // shown once the first slot is assigned
  for (let i = 0; i < STATIC_CAP; i++) { mesh.setMatrixAt(i, _smZero); mesh.setColorAt(i, _smWhite); }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  pool = { mesh, slots: new Map(), free: [], next: 0 };
  staticPools.set(entry.key, pool);
  return pool;
}
// entry.mesh is the view's OWN body mesh (hidden while instanced); entry.mat
// is the SHARED template material (never the per-actor tint clone — the tint
// rides instanceColor instead, so one material serves every instance).
// entry.local is the mesh's matrix relative to `inner`, baked once at spawn
// (the template chain below `inner` never animates on a static mount).
export function registerStaticMount(view, kind, bodyMesh, templateMat, tintHex = null) {
  if (kind === 'dante' || !bodyMesh || !templateMat) return false; // hero is never instanced
  view.root.updateMatrixWorld(true); // root is at the origin, unrotated, at spawn
  const local = new T.Matrix4().copy(view.inner.matrixWorld).invert().multiply(bodyMesh.matrixWorld);
  const entry = {
    view, kind, key: `${kind}`, mesh: bodyMesh, mat: templateMat, local,
    tint: tintHex === null || tintHex === undefined ? null : new T.Color(tintHex),
    slot: -1,
  };
  view._staticEntry = entry;
  staticMounts.add(entry);
  if (mobileTierOn) bodyMesh.visible = false; // slot is assigned on the next animateTripo sync
  return true;
}
function assignStaticSlot(entry) {
  const scene = entry.view.root.parent;
  if (!scene || !scene.isScene) return false;
  const pool = staticPoolFor(entry, scene);
  if (entry.slot >= 0) return true;
  // Monotonic `next` (not slots.size): freed slots come back via `free`,
  // so a freed index can never collide with a live one.
  const slot = pool.free.length ? pool.free.pop() : (pool.next < STATIC_CAP ? pool.next++ : -1);
  if (slot < 0) return false;
  pool.slots.set(entry.view, slot);
  entry.slot = slot;
  pool.mesh.setColorAt(slot, entry.tint || _smWhite);
  if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
  pool.mesh.visible = true;
  return true;
}
function writeStaticInstance(entry) {
  const pool = staticPools.get(entry.key);
  if (!pool || entry.slot < 0) return;
  entry.view.root.updateWorldMatrix(true, false);
  entry.view.inner.updateMatrix();
  _sm1.multiplyMatrices(entry.view.root.matrixWorld, entry.view.inner.matrix).multiply(entry.local);
  pool.mesh.setMatrixAt(entry.slot, _sm1);
  pool.mesh.instanceMatrix.needsUpdate = true;
}
// Per-frame sync — called from animateTripo (the only driver of static
// mounts), so no main.js edit is needed. No-op unless the tier is ON.
export function syncStaticMount(view) {
  const entry = view._staticEntry;
  if (!entry || !mobileTierOn) return;
  if (!view.root.parent) { // disposed but not yet freed: blank the instance
    const pool = staticPools.get(entry.key);
    if (pool && entry.slot >= 0) { pool.mesh.setMatrixAt(entry.slot, _smZero); pool.mesh.instanceMatrix.needsUpdate = true; }
    return;
  }
  if (entry.slot < 0 && !assignStaticSlot(entry)) return;
  writeStaticInstance(entry);
}
function applyStaticMountTier(on) {
  for (const entry of staticMounts) {
    entry.mesh.visible = !on;
    if (!on && entry.slot >= 0) {
      const pool = staticPools.get(entry.key);
      if (pool) {
        pool.mesh.setMatrixAt(entry.slot, _smZero);
        pool.mesh.instanceMatrix.needsUpdate = true;
        pool.slots.delete(entry.view);
        pool.free.push(entry.slot);
        if (!pool.slots.size) pool.mesh.visible = false;
      }
      entry.slot = -1;
    }
    if (on && entry.view.root.parent) { assignStaticSlot(entry); writeStaticInstance(entry); }
  }
}
// Coordinator wiring (merge time): call next to bruteDetailFree(a) in
// disposeActor. Without it a disposed view's slot is blanked by the
// root.parent guard in syncStaticMount, but the slot itself leaks.
export function freeStaticMount(view) {
  const entry = view._staticEntry;
  if (!entry) return;
  staticMounts.delete(entry);
  if (entry.slot >= 0) {
    const pool = staticPools.get(entry.key);
    if (pool) {
      pool.mesh.setMatrixAt(entry.slot, _smZero);
      pool.mesh.instanceMatrix.needsUpdate = true;
      pool.slots.delete(view);
      pool.free.push(entry.slot);
      if (!pool.slots.size) pool.mesh.visible = false;
    }
  }
  entry.mesh.visible = true;
  view._staticEntry = null;
}
// Step 47b — Fable fix 2 (hot core) + fix 3 (min-size clamp) live in the eye
// material's own shader: core verts brighten with distance (2x near, 5x far)
// so the eye pushes past the 1.08 bloom threshold at range; each eye scales
// about its own centre so its projected radius never drops below uMinEyePx
// (3.5 px at 1080p, scaled by render height), max 2.5x. Zero extra draw
// calls — same mesh, same material, same program.
// Step 51a (Fable Q1 debug round): (a) uGapPush — a per-demon uniform (set
// by eyeFlicker) that pushes the two eye centres apart in object space,
// past the projected-gap crossover only, so the clamped discs can never
// fuse; diameters are untouched (world spacing is NOT widened). (b) vLod —
// the hot-core boost fades with distance past 12 m (5x -> ~2.25x at 30 m+)
// instead of growing, so the bloom footprint stays small at range.
function eyeShader(sh) {
  sh.uniforms.uMinEyePx = eyeUniforms.uMinEyePx;
  sh.uniforms.uViewportH = eyeUniforms.uViewportH;
  sh.uniforms.uTanHalfFov = eyeUniforms.uTanHalfFov;
  sh.vertexShader = `attribute float aCore;attribute vec3 aEyeOffset;uniform float uMinEyePx;uniform float uViewportH;uniform float uTanHalfFov;uniform float uGapPush;varying float vCore;varying float vFar;varying float vLod;\n` + sh.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    vCore = aCore;
    // Step 47b (Fable fix 3): minimum on-screen eye size — scale each eye
    // about its own centre so its projected radius never drops below
    // uMinEyePx (3.5 px at 1080p, scaled by render height), max 2.5x.
    // The scale is derived from the real model-view matrices, so the
    // flicker swell + actor scale are already included; it is applied in
    // object space before skinning, so eyes follow head animation.
    vec3 eyeCenter = position - aEyeOffset;
    vec4 mvC = modelViewMatrix * vec4(eyeCenter, 1.0);
    vec4 mvV = modelViewMatrix * vec4(position, 1.0);
    float eyeDist = max(-mvC.z, 0.001);
    float modelScale = length(mvV.xyz - mvC.xyz) / max(length(aEyeOffset), 1e-5);
    float pxR = 0.066 * modelScale * uViewportH * 0.5 / (uTanHalfFov * eyeDist);
    float eyeScale = clamp(uMinEyePx / max(pxR, 0.001), 1.0, 2.5);
    // Step 51a (Fable Q1 fix 1): screen-space minimum-gap clamp — the
    // centres are pushed apart in object space by the per-demon uGapPush
    // (computed in eyeFlicker from the projected gap); the eye diameters
    // do not grow with it, so the gap opens while the discs stay clamped.
    // Step 51a (Fable Q1 fix 2): distance intensity LOD — the core boost
    // fades past 12 m instead of growing to 5x (vLod 1.0 -> 0.45).
    transformed = eyeCenter + vec3(sign(eyeCenter.x) * uGapPush, 0.0, 0.0) + aEyeOffset * eyeScale;
    vLod = 1.0 - 0.55 * smoothstep(12.0, 30.0, eyeDist);
    vFar = smoothstep(4.0, 48.0, eyeDist);`);
  sh.fragmentShader = `varying float vCore;varying float vFar;varying float vLod;\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    // Step 47b (Fable fix 2): hot core — core verts brighten with distance
    // (2x near, 5x far); ember-sphere verts are untouched.
    // Step 51a: the far boost is scaled by vLod (distance intensity LOD).
    diffuseColor.rgb *= 1.0 + vCore * (mix(2.0, 5.0, vFar) * vLod - 1.0);`);
}
// radial ember halo shared by every demon (one CanvasTexture, one sprite per demon)
export function eyeHaloTexture() {
  if (haloProto) return haloProto;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,128,48,.9)');
  // Step 51a (Fable Q1 fix 3): steeper falloff than the old .35-stop — the
  // halo's spill into the gap between the eyes is what bridged the pair
  // into one band; a surviving dark pixel column between the sprites is
  // what sells "two". (A literal notch in this shared per-eye texture
  // would darken each eye's own centre, not the bridge — the enforced gap
  // in eyeFlicker IS the dark bridge.)
  grad.addColorStop(.25, 'rgba(255,90,42,.35)');
  grad.addColorStop(.55, 'rgba(255,60,20,.06)');
  grad.addColorStop(1, 'rgba(255,60,20,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  haloProto = new T.CanvasTexture(c); return haloProto;
}
// Step 54 (Fable Q1): range impostor — ONE pre-made billboard per demon
// TYPE (one CanvasTexture per tint, cached below), drawn as pixels instead
// of two glows bloom can fuse. 128x64: two hot cores (white-hot centre,
// kind's core/ember colour) at x 34 / 94, radius 21 — the cores' gradients
// die out at x 55 and x 73, so a baked 18-tex-px dark notch survives
// between them. At the 9 px minimum screen width that notch is ~1.3 px and
// the cores sit ~4.2 px apart (Fable: cores >= 2 px apart, notch >= 1 px).
// The texture is the shared per-type billboard; each demon owns one Sprite
// instance of it (a sprite cannot sit on two faces at once). The sprite is
// a child of the eyes mesh, so it rides the head mount exactly like the
// real eyes, and eyeFlicker cross-fades real <-> impostor over 10-12 m.
const _impostorTexCache = new Map();
function _hexRgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }
export function eyeImpostorTexture(tint = null) {
  const emberHex = tint?.ember ?? 0xff5a2a, coreHex = tint?.core ?? 0xffd9a8;
  const key = emberHex + '/' + coreHex;
  if (_impostorTexCache.has(key)) return _impostorTexCache.get(key);
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  const [er, eg, eb] = _hexRgb(emberHex), [cr, cg, cb] = _hexRgb(coreHex);
  for (const cx of [34, 94]) {
    const grad = g.createRadialGradient(cx, 32, 0, cx, 32, 21);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); // hot core stays in the impostor
    grad.addColorStop(.2, `rgba(${cr},${cg},${cb},1)`);
    grad.addColorStop(.45, `rgba(${er},${eg},${eb},.9)`);
    grad.addColorStop(.7, `rgba(${er},${eg},${eb},.22)`);
    grad.addColorStop(1, `rgba(${er},${eg},${eb},0)`);
    g.fillStyle = grad; g.beginPath(); g.arc(cx, 32, 21, 0, 7); g.fill();
  }
  const t = new T.CanvasTexture(c);
  _impostorTexCache.set(key, t); return t;
}
// Step 54 (Fable Q1): every demonEyes mesh registers here so the probe hook
// below can report per-demon distance / mode / on-screen width.
const eyeRegistry = new Set();
export function eyeImpostorStates() {
  const out = [];
  for (const e of eyeRegistry) {
    // Skip disposed actors: disposeActor() (main.js) scene.removes the
    // root, so a stale eyes mesh's top ancestor is the bare model group,
    // not a Scene. (The Scene itself has no parent either, so the test
    // must be isScene, not parent — the original !top.parent skipped
    // every live demon too.)
    let top = e;
    while (top.parent) top = top.parent;
    if (top === e || !top.isScene) continue;
    const s = e.userData.impostorState || { dist: 0, mode: 'real', fade: 0, pxWidth: 0, coresPx: 0, notchPx: 0 };
    out.push({ label: e.userData.eyeLabel || 'demon', ...s });
  }
  return out;
}
// A form swap disposes the old eyes mesh (hy3d-boss.js) — drop it from the
// probe registry so dead entries never report stale distances.
export function forgetEyes(eyes) { eyeRegistry.delete(eyes); }
if (typeof window !== 'undefined') {
  window.__step54 = window.__step54 || {};
  Object.defineProperty(window.__step54, 'eyes', { get: eyeImpostorStates, configurable: true });
}
// dir = forward axis of the face the eyes sit on: +1 (brute, +Z forward)
// or -1 (Gobkit pyro, -Z forward — its inner frame is rotated 90 deg about
// X vs the mesh, step 19). Cores/halos/blooms sit `dir`-ward of the centres.
// noDepth: the pyro's eyes sit just behind its sloped grey face plate
// (plate2 probe: plate bottom y 1.41 juts to 0.375 m forward, top y 1.59
// recedes to 0.219) — with depthTest on they fail the depth test and never
// render (proven by the red-dot isolation test: the mesh renders fine with
// depthTest off). Depth-test off lets the embers draw through the plate;
// the cost is the two small cores also showing through the cowl from
// behind — a minor artifact on an 11 cm feature. Halos/blooms keep their
// depth test (they sit forward of the plate already).
export function demonEyes(x, y, z, scale = 1, dir = 1, noDepth = false, tint = null, label = 'demon') {
  eyeProto = eyeProto || new T.SphereGeometry(.066, 8, 6);
  // hot core inside each eye sphere: a smaller white-hot point that lifts the
  // per-eye read at 8-12 m without turning the pair into a UI marker.
  // Step 36: core .024→.04 (step 35) — the .024 core was 3 px at 13 m and
  // never resolved against the face.
  // Step 43: eye .052→.066, core .04→.05 — at 15 m the old pair was a 4 px
  // smudge; the bigger spheres + hotter cores read as two distinct embers.
  // tint (optional {ember, core, halo, bloom} hex) re-colours a kind's eyes
  // so fast/spitter/bat and the Hy3D kinds stay distinct at range.
  const coreProto = new T.SphereGeometry(.05, 6, 5);
  const parts = [];
  for (const ex of [x, -x]) {
    parts.push(eyeProto.clone().translate(ex, y, z));
    parts.push(coreProto.clone().translate(ex, y, z + .035 * dir));
  }
  const geo = mergeGeometries(parts);
  const cEmber = new T.Color(tint?.ember ?? 0xff5a2a);
  // Step 47b (Fable fix 2): hot core — full saturation at mid lightness, in
  // the kind's own hue. The default orange ember lands at ~(1.0, 0.42, 0.10)
  // (Fable's hot-core vector); the old pale core (0xffd9a8) never pushed past
  // the bloom threshold at range. Brightness comes from the shader (2x near,
  // 5x far), not the vertex colour.
  const cCore = (() => { const b = new T.Color(tint?.core ?? 0xffd9a8); const hsl = {}; b.getHSL(hsl); return new T.Color().setHSL(hsl.h, 1.0, 0.55); })();
  const counts = geo.attributes.position.count;
  const colors = new Float32Array(counts * 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < counts; i++) {
    // core spheres sit .035 dir-ward of the eye centres: tag by z proximity
    const c = (pos.getZ(i) - z) * dir > .02 ? cCore : cEmber;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  // Step 47b: per-vertex eye attributes, baked at load. aCore marks the
  // hot-core verts (1) vs the ember-sphere verts (0); aEyeOffset is the
  // offset from the vertex to its own sphere centre, so the vertex shader
  // can scale each eye about its own centre (fix 3). mergeGeometries
  // preserves part order: [eye+x, core+x, eye-x, core-x].
  const partCenters = [[x, y, z], [x, y, z + .035 * dir], [-x, y, z], [-x, y, z + .035 * dir]];
  const aCore = new Float32Array(counts);
  const aEyeOffset = new Float32Array(counts * 3);
  let vi = 0;
  for (let pi = 0; pi < parts.length; pi++) {
    const pc = partCenters[pi], n = parts[pi].attributes.position.count;
    for (let j = 0; j < n; j++, vi++) {
      aCore[vi] = (pi % 2 === 1) ? 1 : 0;
      aEyeOffset[vi * 3] = pos.getX(vi) - pc[0];
      aEyeOffset[vi * 3 + 1] = pos.getY(vi) - pc[1];
      aEyeOffset[vi * 3 + 2] = pos.getZ(vi) - pc[2];
    }
  }
  geo.setAttribute('aCore', new T.BufferAttribute(aCore, 1));
  geo.setAttribute('aEyeOffset', new T.BufferAttribute(aEyeOffset, 3));
  geo.userData.owned = true; // per-actor merged eye geometry — disposable with the actor
  // Step 47b: the eye material carries Fable's shader (hot core + min-size
  // clamp) via onBeforeCompile — same mesh, same draw call. Fog exemption
  // (Fable fix 1) was already in place: fog:false below.
  // Step 51a: per-demon uGapPush uniform (eyeFlicker sets it every frame) —
  // the shader's shared eyeUniforms cannot carry a per-demon value.
  const eyeMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .92, blending: T.AdditiveBlending, depthWrite: false, fog: false, depthTest: !noDepth });
  const gapPushU = { value: 0 };
  eyeMat.onBeforeCompile = sh => { eyeShader(sh); sh.uniforms.uGapPush = gapPushU; };
  const eyes = new T.Mesh(geo, eyeMat);
  eyes.material.userData.owned = true;
  eyes.scale.setScalar(scale); eyes.raycast = () => {}; eyes.castShadow = false; eyes.receiveShadow = false;
  eyes.userData.baseScale = scale; eyes.userData.seed = Math.random() * 6.28;
  eyes.userData.eyeX = x; eyes.userData.gapPushU = gapPushU; // step 51a: half-separation + gap-clamp uniform, read by eyeFlicker
  // Step 34: the eye geometry is built at ABSOLUTE actor-space positions
  // (±x, y, z) around the actor origin (feet), so eyeFlicker's scale (below)
  // must be compensated or the pair lifts off the face at range.
  eyes.userData.eyeY = y; eyes.userData.eyeZ = z;
  // bloom halos: one billboarded sprite PER EYE so the two embers stay
  // distinct even from directly behind at close range, additive so they bloom
  // in stills and at range. Raycast disabled (round-6 lesson).
  const halos = [];
  for (const ex of [x, -x]) {
    const halo = new T.Sprite(new T.SpriteMaterial({ map: eyeHaloTexture(), color: tint?.halo ?? 0xff5a2a, transparent: true, opacity: .65, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    halo.material.userData.owned = true; // shared halo texture is NOT disposed
    halo.position.set(ex, y, z + .06 * dir); halo.scale.setScalar(Math.max(x * 1.2, .075));
    halo.raycast = () => {}; halo.castShadow = false;
    eyes.add(halo); halos.push(halo);
  }
  eyes.userData.halos = halos; eyes.userData.haloBase = Math.max(x * 1.2, .075); // step 43 fix: 2.0x merged the pair into one blob at 15 m (frame evidence) — back to 1.2x; the bigger eye spheres (.066) carry the range read, the halo only glows
  // T3 (pass 21): far bloom stage — a wider, softer second sprite per eye that
  // only fades in past ~20 m, so the pair reads as two blooming embers at 48 m+
  // even against a bright background instead of relying on separation alone.
  const blooms = [];
  for (const ex of [x, -x]) {
    const bloom = new T.Sprite(new T.SpriteMaterial({ map: eyeHaloTexture(), color: tint?.bloom ?? 0xff8448, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    bloom.position.set(ex, y, z + .055 * dir); bloom.scale.setScalar(0.001);
    bloom.raycast = () => {}; bloom.castShadow = false;
    eyes.add(bloom); blooms.push(bloom);
  }
  eyes.userData.blooms = blooms;
  // Step 54 (Fable Q1): the range impostor — one sprite per demon sharing
  // the per-type texture above. Child of the eyes mesh at the pair centre
  // (same seat math as the halos: eyes-local (0, y, z + .06*dir) lands on
  // the face once eyeFlicker's position compensation is applied). Hidden
  // until the 10-12 m cross-fade starts, so it costs no draw call up close.
  const impostor = new T.Sprite(new T.SpriteMaterial({ map: eyeImpostorTexture(tint), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false, depthTest: !noDepth }));
  impostor.material.userData.owned = true; // shared impostor texture is NOT disposed
  impostor.position.set(0, y, z + .06 * dir);
  impostor.scale.setScalar(0.001);
  impostor.raycast = () => {}; impostor.castShadow = false; impostor.visible = false;
  eyes.add(impostor);
  eyes.userData.impostor = impostor;
  eyes.userData.eyeLabel = label;
  eyes.userData.impostorState = { dist: 0, mode: 'real', fade: 0, pxWidth: 0, coresPx: 0, notchPx: 0 };
  eyeRegistry.add(eyes);
  return eyes;
}
// Ember life: a slow breathing pulse plus a fast nervous jitter (each demon
// owns its material and seed, so the pair never flickers in lockstep), and a
// gentle swell with range so both embers stay separately readable at 10-20m.
// Still inside the head silhouette — never a floating UI marker.
// Step 51a (Fable Q1): screen-space minimum-gap clamp + distance intensity
// LOD. The 47b size clamp held each eye's diameter but never the GAP, so
// past ~15 m the two clamped discs + their halo/bloom sprites fused into
// one band. Now eyeFlicker measures the projected gap every frame and,
// past the crossover, pushes the centres apart (shader uGapPush, object
// space, diameters untouched) until gap_px >= 1.75 x clampedEyeDiameter_px;
// the halo/bloom sprites follow the pushed centres. Brightness FADES with
// distance past 12 m (was: rose with distance, which widened the bloom
// footprint and bridged the eyes). windup (0..1, from setTelegraphCues)
// flares the eyes during the attack windup — the face carries the telegraph.
export function eyeFlicker(eyes, time, dist = 0, windup = 0) {
  const s = eyes.userData.seed || 0;
  const far = Math.min(Math.max(0, dist - 4) / 44, 1);
  const smooth = far * far * (3 - 2 * far);
  // Step 51a: distance intensity LOD — 1.0 inside 12 m, fading to 0.45 by
  // 30 m (same curve the eye shader's vLod uses for the hot-core boost).
  const lod = 1 - .55 * smoothstep2(Math.min(Math.max(0, dist - 12) / 18, 1));
  // Step 53 (Fable Q11): below ~900 px drawing-buffer height, cut the halo
  // + far-bloom sprite opacity by 35% (mid-band 25–40%). The merging at
  // SwiftShader scale (pixelRatio 0.375, drawing buffer 480×300) is driven
  // by the additive halo/bloom sprites + the bloom pass, not the gap clamp —
  // the clamp already holds the centres 12.25 px apart at 1080p (stricter
  // than Fable's 5 px centre / 2 px clear-gap minimums). The cut keeps the
  // hot core (1–1.5 px in the bloom buffer) while the wide glow stops
  // bridging the pair. The core mesh opacity above is untouched.
  // Step 54 (Fable Q1): range-impostor cross-fade — 0 inside 10 m, 1 past
  // 12 m, smooth in between (no hard pop). The real eyes + their halo/
  // bloom sprites fade out by (1 - fade) as the impostor fades in.
  const fade = smoothstep2(Math.min(Math.max(0, dist - 10) / 2, 1));
  const bloomCut = eyeUniforms.uViewportH.value < 900 ? 0.65 : 1;
  eyes.material.opacity = Math.min(1, (.92 + .12 * Math.sin(time * 6.3 + s) + .07 * Math.sin(time * 21.7 + s * 2.3) + smooth * .45 + windup * .3) * lod) * (mobileTierOn ? 1 : (1 - fade)); // pareto fix: tier skips impostor drive below, so fading the core left far demons eyeless on mobile
  // the group swell grows the PAIR SEPARATION at range (the halo must not
  // outgrow it or the two embers merge back into one blob past 15 m)
  const swell = eyes.userData.baseScale * (1 + smooth * 1.8);
  eyes.scale.setScalar(swell);
  // Step 51a: minimum-gap clamp. Projected centre gap (px, device px, from
  // the shared eye uniforms) minus the clamped eye diameter; if it falls
  // below 1.75x the diameter, push the centres apart in object space.
  // The push is per-side, in object units (mesh scale = swell, root = 1).
  const ex = eyes.userData.eyeX ?? 0;
  let pushObj = 0;
  if (ex > 0 && dist > 0.5) {
    const vpH = eyeUniforms.uViewportH.value, tanH = eyeUniforms.uTanHalfFov.value;
    const centreGapPx = 2 * ex * swell * vpH * 0.5 / (tanH * dist);
    const diaPx = 2 * eyeUniforms.uMinEyePx.value;
    const deficit = Math.max(0, 1.75 * diaPx - (centreGapPx - diaPx));
    pushObj = deficit * tanH * dist / (vpH * swell);
  }
  if (eyes.userData.gapPushU) eyes.userData.gapPushU.value = pushObj;
  // Step 34: the eye geometry sits at absolute actor-space (±x, y, z), so
  // scaling the mesh scales the eye HEIGHT and DEPTH too — at spawn range
  // (scale ~2.4) the pair floated ~2 m above the horn tips and no frame ever
  // showed ember eyes on a demon face. Compensate with the mesh position so
  // the pair stays on the face (y, z fixed) while only the separation grows.
  const ey = eyes.userData.eyeY ?? 0, ez = eyes.userData.eyeZ ?? 0;
  eyes.position.set(0, ey * (1 - swell), ez * (1 - swell));
  // Step 54 (Fable Q8): on the mobile tier the halo + far-bloom sprites are
  // hidden (4 draw calls per demon) — skip their per-frame updates too.
  if (mobileTierOn) return;
  const halos = eyes.userData.halos;
  if (halos) {
    const op = (.5 + .18 * Math.sin(time * 6.3 + s) + .1 * Math.sin(time * 21.7 + s * 2.3) + smooth * .45 + windup * .25) * lod * bloomCut * (1 - fade);
    const sc = Math.max(eyes.userData.haloBase, .075) * (1 + smooth * .5);
    for (let i = 0; i < halos.length; i++) { halos[i].material.opacity = op; halos[i].scale.setScalar(sc); halos[i].visible = fade < 0.999; }
    // Step 51a: halos follow the gap-pushed centres (halos[0] is +x).
    if (halos.length >= 2) { halos[0].position.x = ex + pushObj; halos[1].position.x = -(ex + pushObj); }
  }
  // far bloom: invisible near (opacity 0), ramps in over 12-30 m (step 43:
  // was 20-48 m — at the 15 m fight range the bloom had not started yet)
  // so the two embers each carry their own wide glow at range
  const blooms = eyes.userData.blooms;
  if (blooms) {
    const ramp = smoothstep2(Math.min(Math.max(0, dist - 12) / 18, 1));
    const op = ramp * (.5 + .12 * Math.sin(time * 5.1 + s)) * lod * bloomCut * (1 - fade);
    // Step 51a: cap the far-bloom growth (was 2.4 + smooth*2.2) — the wide
    // sprite is what bridged the pair at 20 m; the gap clamp + LOD carry
    // the range read now.
    const sc = Math.max(eyes.userData.haloBase, .075) * (2.4 + smooth * .8);
    for (let i = 0; i < blooms.length; i++) { blooms[i].material.opacity = op; blooms[i].scale.setScalar(sc); blooms[i].visible = fade < 0.999; }
    if (blooms.length >= 2) { blooms[0].position.x = ex + pushObj; blooms[1].position.x = -(ex + pushObj); }
  }
  // Step 54 (Fable Q1): impostor drive. Width = the pair's natural width,
  // floored so it never projects below 9 px at 1080p (Fable: 8-10 px) —
  // the floor is computed from the same projection the gap clamp uses, in
  // eyes-local units (sprite inherits the eyes mesh's swell scale, so
  // divide it back out; ancestor scale ~1 in actor space, as the clamp
  // already assumes — any overshoot only widens the floor, never breaks
  // it). Texture is 128x64, so height is half the width. The sprite is
  // hidden below 10 m (zero draw calls up close) and the halo/bloom
  // sprites hide at full impostor, so a far demon costs 1 eye draw call
  // instead of 5.
  const imp = eyes.userData.impostor;
  if (imp) {
    const vpH = eyeUniforms.uViewportH.value, tanH = eyeUniforms.uTanHalfFov.value;
    const naturalW = (2 * ex + 0.132) * swell; // pair width incl. eye diameter, actor units
    const minW = dist > 0.5 ? 9 * tanH * dist / (vpH * 0.5) : 0;
    const W = Math.max(naturalW, minW);
    imp.scale.set(W / Math.max(swell, 1e-3), W * 0.5 / Math.max(swell, 1e-3), 1);
    imp.material.opacity = fade * 0.95;
    imp.visible = fade > 0.001;
    const pxW = dist > 0.5 ? W * vpH * 0.5 / (tanH * dist) : 0;
    eyes.userData.impostorState = {
      dist, mode: fade <= 0 ? 'real' : fade >= 1 ? 'impostor' : 'blend',
      fade, pxWidth: pxW, coresPx: pxW * 60 / 128, notchPx: pxW * 18 / 128,
    };
  }
}
function smoothstep2(x) { return x * x * (3 - 2 * x); }
// Step 52 (Fable Q2): scratch matrix for the InnerHeadMount transform
// (actor() only — computed once per spawn, never per frame).
const _headMountM = new T.Matrix4();
export function actor(demon=false,civilian=false,skinTint=1,kind='base'){
 const root=new T.Group();
 const loaded=characterMesh(demon,civilian,skinTint,kind);root.name=demon?'horned-demon':civilian?'civilian':'Dante';root.add(loaded.model);
 const guns=[],tails=[],holsters=[];
 if(!demon&&!civilian){
  // Step 31c — hero fill light REMOVED: even at 0.5 it blows the desktop
  // composer bloom out across the whole frame (fill 0 = clear, fill 0.5 =
  // full white haze). The scale fix + brighter materials below already make
  // Dante read; the scene's own rim light (main.js) covers the rim. Do not
  // re-add a hero PointLight without re-testing the bloom.
  // Step 32 — pistols are children of bones under CharacterArmature (scale
  // 100x): 1/model.scale only cancels the 1.122 model scale, so the guns
  // rendered ~100x (giant light-grey slabs = the white wash; hiding them
  // clears the frame, raycast + chain dump proved it). Counteract each
  // bone's full world scale, and divide the holster offsets by the same
  // factor (bone-local positions are scaled by the bone's world matrix too).
  root.updateMatrixWorld(true);
  const boneInv = b => { const v = new T.Vector3(); b.getWorldScale(v); return 1 / Math.max(v.x, v.y, v.z); };
  for(const side of ['l','r']){const gun=pistol(side==='r');
  // Step 51a (Fable Q2): cant the hold 12.6 deg about the barrel axis
  // (rotation.z is applied before rotation.x in XYZ order, so it rolls
  // the gun about its own barrel). A third-person camera looks at the
  // rear of the pistols, their smallest profile — the cant shows the top
  // (bright rib) and side planes together. Mirrored: tops tilt inward.
  gun.rotation.set(-Math.PI/2, 0, side==='r' ? -0.22 : 0.22);
  const hand=loaded.bones.get('hand_'+side);gun.scale.setScalar(boneInv(hand));hand.add(gun);guns.push(gun);}
  const pelvis=loaded.bones.get('pelvis');
  if(pelvis){const inv=boneInv(pelvis);for(const side of [-1,1]){const h=pistol(side<0);h.scale.setScalar(.95*inv);h.position.set(side*.185*inv,.0,-.05*inv);h.rotation.set(-Math.PI/2.1,0,side*Math.PI/2);
  // Step 53 (Fable Q9): the holster LOD (main.js) needs the base transform
  // — store it on the object so the per-frame LOD never drifts.
  h.userData.baseScale=.95*inv;h.userData.basePos=h.position.clone();h.userData.baseSide=side;h.userData.baseInv=inv;
  pelvis.add(h);holsters.push(h);}}
  for(const side of [-1,1]){const tail=coatPanel(side*.18,.65,.18);root.add(tail);tails.push(tail);}
  tails.push(coatPanel(0,.62,.22,.3));
 }
 let eyes=null; if(demon){const bone=mat(0xac8c87);
  // Round 50: three horns per side (swept pair kept, plus a lower ram horn
  // and a short brow spike) for a bulkier horned silhouette — all six tubes
  // merged into ONE draw call per demon (was 2, one per side).
  const hornCurve=pts=>new T.TubeGeometry(new T.CatmullRomCurve3(pts),14,null,7,false);
  const hornGeos=[];
  for(const side of [-1,1])for(const [pts,r0,r1] of [
    // [control points, base radius, tip radius] — taper makes each horn sweep
    // to a sharp point so the crown reads as blade-like from wave-1 distance
    [[new T.Vector3(side*.14,1.99,0),new T.Vector3(side*.3,2.23,.02),new T.Vector3(side*.24,2.52,-.08)],.082,.008],
    [[new T.Vector3(side*.18,1.93,.04),new T.Vector3(side*.42,2.02,.1),new T.Vector3(side*.5,1.86,.22)],.075,.01],
    [[new T.Vector3(side*.12,2.06,.1),new T.Vector3(side*.2,2.16,.2),new T.Vector3(side*.17,2.26,.3)],.06,.006],
  ]){
    const curve=new T.CatmullRomCurve3(pts);
    const g=new T.TubeGeometry(curve,14,r0,7,false).toNonIndexed();
    { // linear taper along the curve: pull each ring toward its centerline
      const p=g.attributes.position,samples=curve.getSpacedPoints(15),v=new T.Vector3(),cp=new T.Vector3();
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i);
        let best=Infinity,t=0;
        for(let s=0;s<samples.length;s++){const d=v.distanceToSquared(samples[s]);if(d<best){best=d;t=s/(samples.length-1);}}
        cp.copy(samples[Math.round(t*(samples.length-1))]);
        v.sub(cp).multiplyScalar(1-(1-r1/r0)*t).add(cp);
        p.setXYZ(i,v.x,v.y,v.z);
      }
      g.computeVertexNormals();
    }
    hornGeos.push(g);
  }
  root.add(new T.Mesh(mergeGeometries(hornGeos,false),bone));
  // Step 36: eyes were on the WRONG SIDE of the head. The Quaternius demon
  // faces -Z in actor space (main.js:418 orients root -Z at the player; the
  // head bone sits at local z -0.53 and the face surface at y 1.72 is 0.32 m
  // ahead of it, local z -0.85 — measured by raycast, diag36-face). The old
  // +0.17 put the whole eye assembly 0.72 m behind the skull, on the far side
  // from the camera: camera rays hit demon flesh 1.16 m before the eye point,
  // and no frame ever showed an eye. Now: z -0.86 (0.012 proud of the face),
  // eyeY 1.72 (step 35), dir -1 so cores/halos sit forward of the face.
  // Do NOT flip this back to +Z: the gobkit demons already use dir -1 for
  // the same -Z face ("player-ward (-Z)").
  eyes=demonEyes(.085,1.72,-0.86,1,-1);
  // Step 52 (Fable Q2): eyes ride the animated head bone via a dedicated
  // InnerHeadMount — root-parented eyes floated off the brow during walk/
  // attack. Mount-local transform is computed ONCE at build, in the rest
  // pose, so the mount's world matrix equals the root's: the rest seat is
  // EXACTLY the old (±.085, 1.72, -.86) — no hand-tuned numbers, no per-frame
  // recompute. mountLocal = headWorld^-1 × rootWorld. The counter-scale
  // lives on the mount (head world scale = model scale × bone scales),
  // NOT on the eyes mesh — eyeFlicker owns eyes.scale. Fit corrections go
  // on the mount, not the eyes. Seat check vs Fable's bands: separation
  // 0.17 m matches the sculpted demons (brute 0.18, imp 0.11); forward
  // 1.2 cm proud of the face surface (z -0.86 vs -0.85) is inside the
  // 1–2 cm band; the fractional bands read literally against skull width
  // would force the two r=.066 spheres to overlap, so the seat stands.
  // NOTE: the bone is 'Head' (capital) — DEMON_BONES maps 'Head'→'Head'
  // and walk-demo.js:118 reads bones.get('Head'); characters.js:814's
  // lowercase bones.get('head') is a latent no-op (guarded by `if (head)`),
  // so the hero's .92 head scale never applies either. The 'head' fallback
  // below is only insurance against a future rename. (Task text said
  // 'head' — the tree says 'Head'; verified, not assumed.)
  const headBone=loaded.bones.get('Head') || loaded.bones.get('head');
  if(headBone){
    root.updateMatrixWorld(true);
    _headMountM.copy(headBone.matrixWorld).invert().multiply(root.matrixWorld);
    const mount=new T.Group(); mount.name='InnerHeadMount';
    // Decompose (NOT setFromRotationMatrix on the scaled matrix): the head
    // bone's world matrix carries the armature's ~95x scale, and
    // Quaternion.setFromRotationMatrix assumes a PURE rotation — on the
    // scaled matrix it returned a distorted quaternion (probe: mount world
    // scale 0.484/1/0.484, eyes squashed to 3 px apart). decompose() divides
    // the scale out first, so the recomposed local matrix equals M exactly.
    _headMountM.decompose(mount.position, mount.quaternion, mount.scale);
    headBone.add(mount); mount.add(eyes);
  } else root.add(eyes);}
 const blade=sword();blade.scale.setScalar(.5);blade.visible=!demon&&!civilian;root.add(blade);
 const aura=new T.Mesh(new T.TorusGeometry(.7,.045,6,32),new T.MeshBasicMaterial({color:0xff2344,transparent:true,opacity:.65}));aura.rotation.x=Math.PI/2;aura.position.y=.12;root.add(aura);aura.visible=false;
 return {root,...loaded,guns,holsters,blade,aura,tails,demon,civilian,eyes};
}
export function pose(a,time,moving,aim,shooting,melee,trigger,dead=0,hurt=0,finalDT=false,moveDot=1){
 a.animate(time,moving,aim,shooting,melee,hurt,dead,moveDot);
 a.tails.forEach((tail,i)=>{tail.rotation.x=moving*.35+Math.sin(time*8+i*2.1)*.09;tail.rotation.z=Math.sin(time*6+i)*.05*(1+moving);});
 if(melee>0&&!a.demon){a.blade.visible=true;a.blade.position.set(.5,1.2,-.4);a.blade.rotation.set(.9,0,-2.1+(1-melee/.65)*4.4);}else if(!a.demon&&!a.civilian){a.blade.visible=true;a.blade.position.set(-.14,1.28,-.34);a.blade.rotation.set(.1,0,2.55);}else a.blade.visible=false;
 a.aura.visible=trigger>0;if(trigger){a.aura.scale.setScalar((finalDT?1.35:1)+Math.sin(time*(finalDT?20:12))*(finalDT?.2:.12));a.aura.material.opacity=finalDT?.85:.65;a.aura.material.color.setHex(finalDT?0xff3a00:0xff2344);} // step 40: the final Devil Trigger's ring is bigger, faster and hotter — the transformation reads at a glance
 if(dead>0){
  // Stagger → crumple → stay down. Two phases instead of one hard roll:
  // 0-0.45 stagger backward on the feet, 0.45-1.3 crumple to the ground,
  // anything after holds the fallen pose (dead is clamped at 2.5 upstream).
  const t1=Math.min(1,dead/.45), t2=Math.max(0,Math.min(1,(dead-.45)/.85));
  const e1=t1*t1*(3-2*t1), e2=t2*t2*(3-2*t2);
  a.root.rotation.z=e1*.5*(1-e2);            // brief stagger lean, straightens out as the knees give
  a.root.rotation.x=e2*1.5;                  // fall onto the back, flat on the ground
  a.root.position.y=-e2*.88;                 // drop from hip height to the ground plane
 } else { a.root.rotation.z=0;a.root.rotation.x=0; }
}
// Step 44b: visible world dome (r=240) fog blend. The dome's horizon row is
// static vertex colour; city sync() recomputes fogHorizon per frame, so this
// re-blends the bottom band toward it (Candidate A, same as sky.js):
// final = mix(fogHorizon, baseGradient, smoothstep(0.0, 0.10, h)), h = y/240.
// Base gradient is kept separately so the blend never accumulates; rows with
// h >= 0.10 are left untouched (byte-identical to the pre-44b gradient).
// Moon disc (h≈0.29), halo sprite and star Points are separate objects.
let _worldSkyGeo = null, _worldSkyBase = null, _worldSkyH = null;
export function syncWorldSkyDome() {
  if (!_worldSkyGeo) return; // ?nosky, or makeWorld not yet run
  const cols = _worldSkyGeo.attributes.color.array, base = _worldSkyBase, hs = _worldSkyH;
  const fr = fogHorizon.r, fg = fogHorizon.g, fb = fogHorizon.b;
  for (let i = 0; i < hs.length; i++) {
    const t = T.MathUtils.smoothstep(hs[i], 0, 0.10);
    if (t >= 1) continue;
    const k = 1 - t, j = i * 3;
    cols[j] = fr * k + base[j] * t;
    cols[j + 1] = fg * k + base[j + 1] * t;
    cols[j + 2] = fb * k + base[j + 2] * t;
  }
  _worldSkyGeo.attributes.color.needsUpdate = true;
}
// Step 53 (Fable Q10): gold-car shine uniforms — the drivable gold car's
// position + facing (world XZ), updated per frame from state.cars[0] in
// main.js. The gold car IS drivable, so the uniforms must move with it;
// the parked car (cars[1]) gets no highlight. Shared uniform objects —
// the ground shader reads the same {value} objects, so the per-frame
// update in main.js reaches the GPU without a recompile. Initial values
// match cars[0] at spawn (x -3.5, z 18, yaw 0: forward (0,-1), right (1,0)).
export const carShineU = {
  uCarPos: { value: new T.Vector2(-3.5, 18) },
  uCarFwd: { value: new T.Vector2(0, -1) },
  uCarRight: { value: new T.Vector2(1, 0) },
};
export async function makeWorld(scene, progress = () => {}, renderer = null){
 const colliders=[],occluders=[],textureLoader=new T.TextureLoader();
 const [map,normalMap,roughnessMap]=await Promise.all([cobbleColorUrl,cobbleNormalUrl,cobbleRoughUrl].map(u=>textureLoader.loadAsync(u)));map.colorSpace=T.SRGBColorSpace;for(const t of [map,normalMap,roughnessMap]){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(36,36);t.anisotropy=4;}
 progress('Cobblestone textures ready; loading the gothic statue…');
 // Night-time IBL baked from the SAME sky dome shader that paints the visible
 // sky (src/sky.js): one gloom model, so specular light matches the sky you
 // see. The warm panel below fakes street-level lamp bounce.
 bakeSkyEnv(renderer, scene);
 // Round 95 (HDRI): Poly Haven CC0 night HDRIs as the REAL environment map
 // — cobblestone street night primary, vignaioli night as fallback. LOW
 // intensity (0.22) so the night stays dark/moody; the procedural sky bake
 // above stays live until the HDR resolves and is the fallback if both
 // HDRs fail to load. Fire-and-forget: never blocks world build.
 (async () => {
  const pmrem = new T.PMREMGenerator(renderer);
  for (const url of [hdrCobbleUrl, hdrVignaioliUrl]) {
   try {
    const tex = await new HDRLoader().loadAsync(url);
    tex.mapping = T.EquirectangularReflectionMapping;
    scene.environment = pmrem.fromEquirectangular(tex).texture;
    scene.environmentIntensity = 0.22;
    tex.dispose();
    break;
   } catch (e) { console.warn('[world] HDRI env failed, trying next:', e?.message || e); }
  }
  pmrem.dispose();
 })();
 // Wet street: rain-slick cobblestone — low roughness with the normal map
 // breaking up the reflection so lamp light smears across the surface.
 const ground=new T.Mesh(new T.PlaneGeometry(160,160),new T.MeshStandardMaterial({map,normalMap,roughnessMap,normalScale:new T.Vector2(.82,.82),color:0x30363f,roughness:.42,metalness:.08,envMapIntensity:.72}));
 // Round 77 (T10): the base 160x160 plane reads as graveyard earth away from
 // the street — swap its repeat for the churned-earth PBR set (same maps
 // pattern; the cobble hero maps stay for the street overlay above it).
 try {
  const { pbrSets, applySet } = await import('./pbr-textures.js');
  const gset = pbrSets().graveyard;
  for (const t of [gset.map, gset.normalMap, gset.roughnessMap]) t.repeat.set(40, 40);
  ground.material.map = gset.map; ground.material.normalMap = gset.normalMap;
  ground.material.roughnessMap = gset.roughnessMap; ground.material.needsUpdate = true;
 } catch { /* texture set optional — flat ground is the fallback */ }
 // Rain ripples: two crossing animated wave trains perturb the normal and
 // locally pull roughness down (water films between the setts). Shader-only —
 // patched into the existing ground program, no extra draw call or texture.
 ground.material.onBeforeCompile=s=>{
  s.uniforms.uTime=timeU;
  s.uniforms.uCarPos=carShineU.uCarPos; s.uniforms.uCarFwd=carShineU.uCarFwd; s.uniforms.uCarRight=carShineU.uCarRight;
  s.vertexShader=s.vertexShader
   .replace('#include <common>','#include <common>\nvarying vec3 vWPos;')
   .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWPos=(modelMatrix*vec4(position,1.0)).xyz;');
  s.fragmentShader=s.fragmentShader
   .replace('#include <common>','#include <common>\nuniform float uTime;\nuniform vec2 uCarPos;\nuniform vec2 uCarFwd;\nuniform vec2 uCarRight;\nvarying vec3 vWPos;\nfloat ripleH(vec2 p){\n float h=0.0;\n for(int i=0;i<3;i++){\n  float fi=float(i);\n  vec2 c=vec2(sin(fi*17.7+floor(uTime*.9+fi)*3.1),cos(fi*23.3+floor(uTime*.9+fi)*1.7))*8.0;\n  float d=distance(mod(p+c,16.0),vec2(8.0));\n  float ph=fract(uTime*.9+fi*.33);\n  float ring=sin(clamp((ph*8.0-d)*3.14159,0.0,3.14159));\n  h+=ring*exp(-d*1.2)*.5;\n }\n return h;\n}')
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nfloat carMask=0.0;\n{vec2 wp=vWPos.xz*1.4;float e=.06;float h0=ripleH(wp);\n float hx=ripleH(wp+vec2(e,0.0)),hz=ripleH(wp+vec2(0.0,e));\n vec3 n0=normalize(vec3(-(hx-h0)/e*.06,1.0,-(hz-h0)/e*.06));\n normal=normalize(mix(normal,normal+n0*.55,.5));\n float wet=clamp(h0*1.4,0.0,1.0);\n roughnessFactor=mix(roughnessFactor,.055,wet*.8);\n /* Step 53 (Fable Q10): gold-car shine — elongated soft amber-gold highlight in world space around the gold car (length 3.0 m, width 0.8 m, softness 0.45 m), broken up by a cheap sine-noise term so it reads as a wet sheen, not a painted ellipse. Specular-boost form: roughnessFactor mixes to 0.18 at mask x 0.65, so the warm lamp light reflects more strongly near the car (wet, not glowing); the core glint rides emissivemap_fragment below. Same ground draw call. */\n vec2 crel=vWPos.xz-uCarPos;float calong=dot(crel,uCarFwd);float cacross=dot(crel,uCarRight);float cmask=(1.0-smoothstep(1.05,1.95,abs(calong)))*(1.0-smoothstep(-0.05,0.85,abs(cacross)));float cnse=sin(vWPos.x*2.1+vWPos.z*1.7)*sin(vWPos.x*0.7-vWPos.z*1.3);carMask=cmask*(0.75+0.25*cnse);roughnessFactor=mix(roughnessFactor,0.18,carMask*0.65);}')
   .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.65, 0.19) * carMask * 0.10; // step 53 (Fable Q10): core glint #FFD37A (linear 1.0, 0.65, 0.19) x 0.10 — blue 0.19 < 0.25x red, no pink regression');
 };
 ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
 // Tiling breaker: a large-scale noise overlay multiplied over the repeated
 // cobble tile, so the uniform 36x36 repeat stops reading as a pattern at
 // grazing angles. One extra draw call, no extra shader programs.
 {const dc=document.createElement('canvas');dc.width=dc.height=256;const dg=dc.getContext('2d');
  dg.fillStyle='#bfbfbf';dg.fillRect(0,0,256,256);
  for(let i=0;i<90;i++){const x=Math.random()*256,y=Math.random()*256,r=18+Math.random()*70;
   const v=(Math.random()*.5+.75)*255|0,gr=dg.createRadialGradient(x,y,0,x,y,r);
   gr.addColorStop(0,`rgba(${v},${v},${v},.55)`);gr.addColorStop(1,`rgba(${v},${v},${v},0)`);
   dg.fillStyle=gr;dg.beginPath();dg.arc(x,y,r,0,7);dg.fill();}
  const dt=new T.CanvasTexture(dc);dt.wrapS=dt.wrapT=T.RepeatWrapping;dt.repeat.set(2,2);
  const detail=new T.Mesh(new T.PlaneGeometry(160,160),new T.MeshBasicMaterial({map:dt,blending:T.MultiplyBlending,premultipliedAlpha:true,transparent:true,depthWrite:false,fog:true}));
  detail.rotation.x=-Math.PI/2;detail.position.y=.04;detail.receiveShadow=false;detail.name='paretoDetail';scene.add(detail);}
 // Planar wet-street reflection: a Reflector under the translucent cobble
 // plane really mirrors the buildings, lamps and characters (blendOverlay
 // with a dark tint keeps it a faint sheen, not a mirror). textureSize 512
 // keeps the extra scene render affordable on software GL.
 const reflector = location.search.includes('noreflect2') ? null : new Reflector(new T.PlaneGeometry(160,160),{textureWidth:128,textureHeight:128,color:0x20262e,clipBias:.003});
 if (reflector) {
  reflector.rotation.x=-Math.PI/2;reflector.position.y=.001;
  // The reflection pass renders the whole scene a second time every frame —
  // measurable on SwiftShader (the #perf sweep keeps it so its cost is
  // reported). The automated suites (#autotest, #pointer-test) run with it
  // disabled so their timed assert windows measure game logic, not the
  // reflection; normal play and the shipped build always have it on.
  reflector.visible = !/autotest|pointer-test/.test(location.hash);
  // Step 55: the reflection pass costs ~115 draw calls/frame (measured
  // 2026-12-07: hiding the reflector drops the wave-1 spawn view 367->252
  // in a forced render). The mobile tier trades it away — on a phone the
  // 256x256 mirror is the most expensive single visual, and the tier exists
  // to trade visuals for calls. Desktop is untouched (tier off = mirror on,
  // and the autotest/pointer-test hash rule still wins when the tier is off).
  registerMobileTierHandler(on => { reflector.visible = !on && !/autotest|pointer-test/.test(location.hash); });
  scene.add(reflector);
 }
 ground.material.transparent=true;ground.material.opacity=.91;ground.material.needsUpdate=true;ground.position.y=.02;
 // Puddles: shallow glossy discs pooled along the main road and gutters —
 // near-mirror roughness so the moon and lamps draw bright streaks in the
 // foreground (one merged geometry = one extra draw call).
 {const geos=[];const spots=[[2.2,14,.9],[-2.8,10,1.3],[1.4,6,1.6],[-1.8,2,1.1],[2.6,-2,1.8],[-3.2,-7,1.2],[1.2,-13,1.4],[-2.2,-18,1.0],[3.0,-26,1.7],[-1.4,-32,1.2]];
  for(const [x,z,r] of spots){const g=new T.CircleGeometry(r,20);for(let i=0;i<g.attributes.position.count;i++){const px=g.attributes.position.getX(i),py=g.attributes.position.getY(i);const wob=1+Math.sin(px*3.1+z)*.18+Math.cos(py*2.7-x)*.14;g.attributes.position.setXY(i,px*wob,py*wob);}g.rotateX(-Math.PI/2);g.translate(x,.055,z);geos.push(g);}
  const puddle=new T.Mesh(mergeGeometries(geos,false),new T.MeshStandardMaterial({color:0x111821,roughness:.09,metalness:.05,envMapIntensity:1.25}));
  puddle.receiveShadow=false;puddle.name='paretoPuddle';scene.add(puddle);}
 // Drifting embers and dust motes catch the red lamp light — the air itself
 // should feel alive, not sterile.
 const EMBERS=420,emberPos=new Float32Array(EMBERS*3),emberSeed=new Float32Array(EMBERS);
 for(let i=0;i<EMBERS;i++){emberPos[i*3]=(Math.random()-.5)*120;emberPos[i*3+1]=Math.random()*9+.3;emberPos[i*3+2]=(Math.random()-.5)*120;emberSeed[i]=Math.random()*100;}
 const emberGeo=new T.BufferGeometry();emberGeo.setAttribute('position',new T.BufferAttribute(emberPos,3));
 const emberTex=(()=>{const c=document.createElement('canvas');c.width=c.height=32;const g=c.getContext('2d'),gr=g.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,'rgba(255,190,120,1)');gr.addColorStop(.4,'rgba(255,90,40,.55)');gr.addColorStop(1,'rgba(255,60,20,0)');g.fillStyle=gr;g.fillRect(0,0,32,32);const t=new T.CanvasTexture(c);return t;})();
 const embers=new T.Points(emberGeo,new T.PointsMaterial({map:emberTex,size:.34,transparent:true,opacity:.8,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:true}));
 embers.userData.tick=(t,dt)=>{const p=embers.geometry.attributes.position;for(let i=0;i<EMBERS;i++){const s=emberSeed[i];p.array[i*3+1]+=dt*(.35+(s%1)*.5);p.array[i*3]+=Math.sin(t*.6+s)*dt*.3;p.array[i*3+2]+=Math.cos(t*.5+s*1.7)*dt*.3;if(p.array[i*3+1]>9.5)p.array[i*3+1]=.2;}p.needsUpdate=true;};
 embers.name='paretoEmbers';scene.add(embers);
 scene.userData.embers=embers;
 // Round 95: stained-glass webp on the cathedral windows — arch panes and
 // rose spokes share this one material, so map + emissiveMap here colors
 // and glows them all instead of the flat pink.
 const sgTex=await textureLoader.loadAsync(stainedGlassUrl);
 sgTex.colorSpace=T.SRGBColorSpace;sgTex.anisotropy=4;
 const stone=mat(0x303943),trim=mat(0x666b72),roof=mat(0x1a202b),windows=new T.MeshStandardMaterial({map:sgTex,emissiveMap:sgTex,color:0x9aa6b2,emissive:0xffc98f,emissiveIntensity:.58,roughness:.62,metalness:0,envMapIntensity:.35});
 // Poly Haven brick_wall_005 (CC0): real PBR brick on every facade. The photo
 // is run through a one-time canvas pass — saturation pulled down, grime and
 // weathering blotches added — so facades read as aged plaster-and-brick, not
 // saturated toy red (same treatment the road palette got last round).
 const [bImg,bNor,bRough]=await Promise.all([brickColorUrl,brickNormalUrl,brickRoughUrl].map(u=>textureLoader.loadAsync(u)));
 {const bc=document.createElement('canvas');const bi=bImg.image;bc.width=bi.width;bc.height=bi.height;
  const bg=bc.getContext('2d');bg.filter='saturate(.34) brightness(1.04) contrast(1.05)';bg.drawImage(bi,0,0);bg.filter='none';
  for(let i=0;i<70;i++){const x=Math.random()*bc.width,y=Math.random()*bc.height,r=8+Math.random()*46;
   const dark=Math.random()<.6,v=dark?24:210,a=.05+Math.random()*.09;
   const gr=bg.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,`rgba(${v},${v-4},${v-8},${a})`);gr.addColorStop(1,`rgba(${v},${v-4},${v-8},0)`);
   bg.fillStyle=gr;bg.beginPath();bg.arc(x,y,r,0,7);bg.fill();}
  bImg.image=bc;bImg.needsUpdate=true;}
 bImg.colorSpace=T.SRGBColorSpace;
 for(const t of [bImg,bNor,bRough]){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,3);t.anisotropy=4;}
// Round 95: stone trim/blocks get the real Poly Haven large_sandstone_blocks
// PBR set (was the brick-webp photo) — same desaturated treatment as the
// brick, so blocks read as aged ashlar, not toy red.
const [sImg,sNor,sRough]=await Promise.all([sandColorUrl,sandNormalUrl,sandRoughUrl].map(u=>textureLoader.loadAsync(u)));
sImg.colorSpace=T.SRGBColorSpace;
for(const t of [sImg,sNor,sRough]){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(2,2);t.anisotropy=4;}
 stone.map=sImg; stone.normalMap=sNor; stone.roughnessMap=sRough; stone.roughness=.85; stone.needsUpdate=true;
 roof.map=bImg; roof.color.set(0x35283a); roof.roughness=.9; roof.needsUpdate=true;
 // Facade variety: three brick material sets sharing the same CC0 photo
 // texture but differing in tint, repeat scale and (for the third) a 90°
 // texture rotation — so adjacent buildings stop reading as one repeated
 // tile. The batching pass below merges per material, so this costs 2 extra
 // draw calls for the whole city, not per building.
 const facadeSets = [
  { color: 0x667079, repeat: 3, rot: 0, roughness: .88 },
  { color: 0x73777a, repeat: 2, rot: 0, roughness: .82 },
  { color: 0x535d67, repeat: 3, rot: Math.PI / 2, roughness: .91 },
 ];
 const facades = facadeSets.map(({ color, repeat, rot, roughness }) => {
  const m = mat(color);
  m.map = rot ? bImg.clone() : bImg;
  m.normalMap = rot ? bNor.clone() : bNor;
  m.roughnessMap = rot ? bRough.clone() : bRough;
  for (const t of [m.map, m.normalMap, m.roughnessMap]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4; if (rot) { t.center.set(.5, .5); t.rotation = rot; t.needsUpdate = true; } }
  m.roughness = roughness; m.metalness = 0; m.envMapIntensity = .48; m.needsUpdate = true;
  return m;
 });
 function block(x,z,w,h,d,m=stone){const o=box(scene,m,x,h/2,z,w,h,d);occluders.push(o);colliders.push({x,z,w:w/2,d:d/2});return o;}
 function arch(x,y,z,w,h){const g=new T.Group();g.position.set(x,y,z);scene.add(g);box(g,trim,-w/2,h*.38,0,.3,h*.76,.4);box(g,trim,w/2,h*.38,0,.3,h*.76,.4);const l=box(g,trim,-w*.25,h*.83,0,.3,h*.55,.4);l.rotation.z=-.55;const r=box(g,trim,w*.25,h*.83,0,.3,h*.55,.4);r.rotation.z=.55;box(g,windows,0,h*.4,.04,w*.76,h*.65,.06);return g;}
 block(0,-47,23,15,10);
 // Step 57 (Fable verdict 4b): the flank masses overlap the main block by
 // 2 m (x ±[9.5,11.5], z -50..-42) — an entity in the overlap is pushed
 // east by main and west by the flank every frame (seam ping-pong, soak
 // cycle 4). The VISUAL boxes stay overlapped (adjacent masses); the
 // colliders are split so their union covers each flank footprint exactly
 // with no overlap: a south strip (the part south of the main block) plus
 // the north block east/west of it. The union is unchanged.
 for (const sgn of [-1, 1]) {
   const o = box(scene, stone, sgn * 13, 23 / 2, -45, 7, 23, 10); occluders.push(o);
   colliders.push({ x: sgn * 13, z: -41, w: 3.5, d: 1 }, { x: sgn * 14, z: -46, w: 2.5, d: 4 });
 }
 for(const x of [-13,13]){cone(scene,roof,x,27,-45,5,10);for(let i=-1;i<=1;i++)arch(x+i*1.7,13,-39.93,1.1,4);box(scene,trim,x,33,-45,.2,3,.2);box(scene,trim,x,33.5,-45,1.3,.2,.2);}
 for(const x of [-7,7])arch(x,4,-41.9,2.3,6);
 // City rebuild 13: cathedral front depth. Findings: (1) the TRELLIS GLB
 // (5.35 m wide, front face z=-40.26) fully occludes the central procedural
 // arch at z=-41.9 and the old rose ring at y=12 — both were invisible; the
 // central arch is deleted, the rose is rebuilt as a glowing gable rose
 // above the GLB. (2) The GLB's baked metallic 1.0 is de-metalized at load
 // below (same r95 brute fix). New depth is merged per material (+3 calls):
 // a portal frame + rose window proud of the GLB face, buttresses flanking
 // it, a cornice + stepped gable, and a stained-glass gable rose.
 // The photo stained-glass webp is mostly dark (centre pixel ~21/255), so
 // it reads as dark stone on a disc — the roses use a bright procedural
 // radial rose texture instead (canvas, like the ember/halo textures).
 const roseTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0510'; g.fillRect(0, 0, 256, 256);
  const cols = ['#d8232a', '#2456d8', '#f5a623', '#d8232a', '#2456d8', '#f5a623', '#c2185b', '#1e88e5'];
  for (let i = 0; i < 8; i++) { g.fillStyle = cols[i]; g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 126, i * Math.PI / 4, (i + 1) * Math.PI / 4); g.closePath(); g.fill(); }
  g.strokeStyle = '#120a18'; g.lineWidth = 7;
  for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + 126 * Math.cos(i * Math.PI / 4), 128 + 126 * Math.sin(i * Math.PI / 4)); g.stroke(); }
  g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 62, 0, 7); g.stroke();
  g.beginPath(); g.arc(128, 128, 122, 0, 7); g.stroke();
  g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(128, 128, 26, 0, 7); g.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
 })();
 const cathGlass = new T.MeshStandardMaterial({ map: roseTex, emissiveMap: roseTex, color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: .4 });
 const c13Trim = [], c13Glass = [];
 const c13Box = (arr, x, y, z, w, h, d, rz = 0) => { const g = new T.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); g.translate(x, y, z); arr.push(g); };
 // portal: engaged columns + pointed arch framing door + hunter statue
 c13Box(c13Trim, -2.0, 2.4, -39.95, .35, 4.8, .35); c13Box(c13Trim, 2.0, 2.4, -39.95, .35, 4.8, .35);
 c13Box(c13Trim, -1.0, 5.5, -39.95, .3, 2.5, .35, -.96); c13Box(c13Trim, 1.0, 5.5, -39.95, .3, 2.5, .35, .96);
 c13Box(c13Trim, 0, 6.35, -39.95, .4, .5, .35);
 // rose window above the portal, proud of the GLB face (-40.26)
 { const g = new T.CircleGeometry(1.15, 32); g.translate(0, 8.5, -40.12); c13Glass.push(g); }
 { const g = new T.TorusGeometry(1.3, .1, 8, 32); g.translate(0, 8.5, -40.08); c13Trim.push(g); }
 for (let i = 0; i < 8; i++) c13Box(c13Glass, 0, 8.5, -40.08, .06, 2.1, .04, i * Math.PI / 4);
 // buttresses flanking the GLB + cornice + stepped gable on the block face
 c13Box(c13Trim, -3.4, 6, -41.8, .6, 12, .5); c13Box(c13Trim, 3.4, 6, -41.8, .6, 12, .5);
 c13Box(c13Trim, 0, 14.9, -41.8, 23, .4, .5);
 c13Box(c13Trim, 0, 15.35, -41.8, 8, .7, .5); c13Box(c13Trim, 0, 16.05, -41.8, 5, .7, .5); c13Box(c13Trim, 0, 16.75, -41.8, 2.5, .7, .5);
 // gable rose (replaces the occluded y=12 ring): glass + spokes + ring
 { const g = new T.CircleGeometry(1.05, 32); g.translate(0, 13.6, -41.85); c13Glass.push(g); }
 { const g = new T.TorusGeometry(1.2, .12, 8, 32); g.translate(0, 13.6, -41.8); c13Trim.push(g); }
 for (let i = 0; i < 8; i++) c13Box(c13Glass, 0, 13.6, -41.8, .06, 2.0, .04, i * Math.PI / 4);
 const c13TrimMesh = new T.Mesh(mergeGeometries(c13Trim, false), trim);
 c13TrimMesh.castShadow = true; c13TrimMesh.receiveShadow = true; c13TrimMesh.name = 'CathedralFrontTrim'; scene.add(c13TrimMesh);
 const c13GlassMesh = new T.Mesh(mergeGeometries(c13Glass, false), cathGlass);
 c13GlassMesh.name = 'CathedralFrontGlass'; scene.add(c13GlassMesh);
 // portal columns are solid (the GLB/block collider stops at z=-42)
 colliders.push({ x: -2.0, z: -39.95, w: .25, d: .25 }, { x: 2.0, z: -39.95, w: .25, d: .25 });
 // Gothic tenements: real facade geometry — recessed leaded windows with lit
 // interiors, pointed-arch ground-floor arcade, corner buttresses, string
 // courses, a corbelled cornice, and pitched roofs with chimney stacks — so
 // the street reads as an old city, not a stack of grey blocks.
 const warmWin = new T.MeshStandardMaterial({ color: 0x1c1208, emissive: 0xff9a3c, emissiveIntensity: 1.25, roughness: .4 });
 // Window glow variation: a cool pale-blue interior joins the warm amber and
 // the dark recess, so facades mix three window states instead of one pink.
 // Section/world: warm emissive above 1.0 so windows survive ACES tone
 // mapping; a third dim-amber variant spreads the glow across the row.
 const coolWin = new T.MeshStandardMaterial({ color: 0x1a2030, emissive: 0x7fa8d0, emissiveIntensity: 1.1, roughness: .4 });
 const warmDim = new T.MeshStandardMaterial({ color: 0x241608, emissive: 0xff8c30, emissiveIntensity: 1.0, roughness: .4 });
 const recess = mat(0x141018, 0, .9);
 // City 15: warm lit wooden door leaf — dark brown base + warm emissive so
 // the street doorway reads as a lit door at night, not a glass pane.
 const warmDoor = new T.MeshStandardMaterial({ color: 0x3a2110, emissive: 0xff8c2e, emissiveIntensity: .8, roughness: .7 });
 // Round 53: one shared translucent material for chimney smoke puffs — the
 // batching pass folds every building's smoke into a single draw call.
 const smokeMat = new T.MeshStandardMaterial({ color: 0x9a94a4, transparent: true, opacity: .22, roughness: 1, depthWrite: false });
 function gothicBuilding(x, z, w, h, d, seed, facade) {
  const R = n => { const s = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453; return s - Math.floor(s); };
  const skin = facades[(facade ?? 0) % 3];
  const main = box(scene, skin, x, h / 2, z, w, h, d); occluders.push(main); colliders.push({ x, z, w: w / 2, d: d / 2 });
  const g = new T.Group(); g.position.set(x, 0, z); scene.add(g);
  // City rebuild 12: the far rows (z=20 / z=-25) get a guaranteed balcony
  // + dormer — the seed lottery left them bare (i=2, i=3, i=8 have none).
  const farRow = z === 20 || z === -25;
  // Round 53: real mass variation — a setback upper story on roughly half the
  // buildings so rooflines step instead of ending in one continuous parapet.
  if (R(17) > .45) {
   const sw = w * .68, sd = d * .68, sh = 2.6 + R(3) * 1.6;
   box(g, skin, 0, h + sh / 2, 0, sw, sh, sd);
   box(g, trim, 0, h + sh - .45, sd / 2 + .1, sw + .5, .34, .5);  // cornice, front
   box(g, trim, 0, h + sh - .45, -sd / 2 - .1, sw + .5, .34, .5); // cornice, back
   for (let i = 0; i < 2; i++) { // lit attic windows in the setback face
    const ax = -sw / 4 + i * sw / 2;
    box(g, recess, ax, h + sh / 2, sd / 2 + .04, .9, 1.1, .2);
    box(g, [warmWin, coolWin, warmDim][i % 3], ax, h + sh / 2, sd / 2 + .18, .7, .9, .05); // City 12: glass was occluded by the recess face (.08+.025 < .04+.10) — moved proud so attic windows actually glow
   }
  }
  const bays = Math.max(2, Math.round(w / 3.2));
  const front = d / 2, back = -d / 2;
  for (const [fz, face] of [[front, 1], [back, -1]]) {
   // ground-floor arcade: recessed bay with lit interior, mullions, pointed head
   for (let i = 0; i < bays; i++) {
    const bx = -w / 2 + (i + .5) * (w / bays);
    box(g, recess, bx, 1.7, fz + face * .02, 1.7, 3.4, .3);
    box(g, warmWin, bx, 1.6, fz + face * .2, 1.25, 2.8, .06); // City 12: arcade glass was occluded by the recess face (.09+.03 < .02+.15) — moved proud
    box(g, trim, bx, 1.6, fz + face * .22, .07, 2.8, .04); // City 12: mullion was occluded too (.12+.02 < .17)
    box(g, trim, bx, 2.95, fz + face * .22, 1.25, .07, .04);
    box(g, trim, bx - .8, 3.7, fz + face * .2, .17, 1.3, .14).rotation.z = .5 * face;
    box(g, trim, bx + .8, 3.7, fz + face * .2, .17, 1.3, .14).rotation.z = -.5 * face;
    box(g, trim, bx, .15, fz + face * .13, 2.1, .3, .3);
   }
   // upper floors: two rows of BIG recessed sash windows — 1.5 m glass (was
   // 1.0 m pinpricks, mostly dark) with a warm-lit majority, a wide stone
   // string course per floor, alternating stone quoins at the corners, and
   // pointed-arch heads on the top row, so the upper mass reads as gothic
   // rooms, not a flat brick slab. (City rebuild 11.)
   const rows = Math.max(1, Math.floor((h - 6) / 3.4));
   for (let r = 0; r < rows; r++) {
    const wy = 5.4 + r * 3.4;
    box(g, stone, 0, wy - 1.3, fz + face * .14, w + .4, .42, .34);
    for (const s of [-1, 1]) box(g, r % 2 ? stone : trim, s * (w / 2 - .4), wy - .6, fz + face * .18, .8, 1.0, .5);
    for (let i = 0; i < bays; i++) {
     const bx = -w / 2 + (i + .5) * (w / bays);
     if (R(i * 7 + r * 13 + 3) > .88) continue;
     box(g, recess, bx, wy, fz + face * .02, 1.9, 2.7, .24);
     const lp = R(i * 5 + r * 11);
     // City 12: upper-window glass + mullions were occluded by the recess
     // face (glass outer .095 < recess outer .14; trim outer .12 < .14), so
     // every procedural upper window rendered as a flat dark panel — the
     // city11 close "win" was the step-7 GLB's own windows, not these. Glass
     // and trim now sit proud of the recess face (glass outer .195, trim .22).
     box(g, lp < .45 ? warmWin : lp < .7 ? coolWin : lp < .85 ? warmDim : recess, bx, wy, fz + face * .17, 1.5, 2.3, .05);
     box(g, trim, bx, wy, fz + face * .2, .07, 2.3, .04);
     box(g, trim, bx, wy + .7, fz + face * .2, 1.5, .07, .04);
     box(g, trim, bx, wy + 1.5, fz + face * .2, 2.1, .22, .5); // City 16: header deepened (.25 -> .45 proud) — a real reveal at grazing angles
     box(g, trim, bx, wy - 1.45, fz + face * .2, 2.0, .26, .5); // City 16: sill deepened the same
     box(g, trim, bx - .84, wy, fz + face * .18, .18, 2.3, .45); // City 16: jamb L — the window surround now frames the glass 0.4 proud
     box(g, trim, bx + .84, wy, fz + face * .18, .18, 2.3, .45); // City 16: jamb R
     if (r === rows - 1) { // pointed-arch head on the top row
      box(g, trim, bx - .62, wy + 1.85, fz + face * .2, .18, 1.1, .16).rotation.z = .5 * face;
      box(g, trim, bx + .62, wy + 1.85, fz + face * .2, .18, 1.1, .16).rotation.z = -.5 * face;
      box(g, trim, bx, wy + 2.3, fz + face * .2, .22, .34, .18);
     }
     // Round 53: protruding oriel bay window on the street face — real mass
     // off the plane, with a little ogee cap.
     if (face > 0 && R(i * 3 + r * 19 + 6) > .55) {
      box(g, skin, bx, wy, fz + .55, 1.5, 2.3, .9);
      box(g, [warmWin, coolWin][i % 2], bx - .42, wy, fz + .99, .5, 1.7, .05);
      box(g, [warmWin, coolWin][r % 2], bx + .42, wy, fz + .99, .5, 1.7, .05);
      box(g, [warmWin, coolWin][(i + r) % 2], bx, wy, fz + 1.0, .5, 1.7, .05);
      box(g, roof, bx, wy + 1.28, fz + .62, 1.8, .22, 1.1);
     }
    }
   }
   // City 16: full-height pilaster ribs between bays — the long ±z faces had
   // no vertical relief at all, so at grazing angles they read as flat cards.
   // Trim, 0.5 wide, 0.55 deep (outer .475 proud) at the bay boundaries.
   for (let i = 1; i < bays; i++) {
    const px = -w / 2 + i * (w / bays);
    box(g, trim, px, h / 2, fz + face * .2, .5, h, .55);
   }
  }
  // corner buttresses with sloped weathered bases
  for (const s of [-1, 1]) {
   box(g, skin, s * (w / 2 - .55), h * .52, front + .35, 1.15, h * .96, 1.0);
   box(g, stone, s * (w / 2 - .55), h * .3, front + .85, 1.15, h * .58, 1.5).rotation.x = .16;
  }
  // corbelled cornice + parapet
  box(g, trim, 0, h - .55, front + .2, w + .7, .42, .6);
  box(g, trim, 0, h - .55, back - .2, w + .7, .42, .6);
  for (let i = 0; i < bays * 2; i++) box(g, trim, -w / 2 + (i + .5) * (w / (bays * 2)), h - 1.05, front + .28, .26, .5, .28);
  // Round 50: gargoyles — crouching demon heads on the cornice with open
  // mouths and projecting water spouts, plus corner pinnacles. All in `trim`,
  // so the batching pass folds them into the city-wide trim draw call.
  const gargoyles = Math.max(2, Math.min(4, Math.round(w / 5)));
  for (let i = 0; i < gargoyles; i++) {
    const gx = -w / 2 + (i + .5) * (w / gargoyles);
    for (const [pz, pf] of [[front + .55, 1], [back - .55, -1]]) {
      if (pf < 0 && R(60 + i) > .5) continue; // back row sparser
      const gy = h - .78;
      box(g, trim, gx, gy, pz + pf * .12, .42, .5, .5);          // head block
      box(g, trim, gx, gy + .3, pz + pf * .1, .5, .14, .42);     // brow
      box(g, trim, gx, gy - .12, pz + pf * .38, .2, .16, .55);   // water spout
      box(g, trim, gx, gy - .3, pz + pf * .18, .34, .3, .3);     // shoulders
      box(g, trim, gx - .12, gy + .05, pz + pf * .42, .07, .07, .12); // fang L
      box(g, trim, gx + .12, gy + .05, pz + pf * .42, .07, .07, .12); // fang R
    }
  }
  for (const s of [-1, 1]) { // corner pinnacles with gableted caps
    for (const [pz, pf] of [[front, 1], [back, -1]]) {
      box(g, trim, s * (w / 2 - .55), h + .45, pz + pf * .35, .3, 1.1, .3);
      box(g, trim, s * (w / 2 - .55), h + 1.1, pz + pf * .35, .42, .3, .42);
    }
  }
  // Street-facing ±x faces: the tenements edge the central street with their
  // narrow sides, and those faces had no detail at all — flat from spawn.
  // Same language as the z faces (arcade, sash windows, string course,
  // cornice return, pilasters) merged into the same batched materials.
  for (const [fx, fc] of [[w / 2, 1], [-w / 2, -1]]) {
   const dz = d / 2;
   for (let i = 0; i < bays; i++) { // pilasters between bays: full-height vertical relief
    const bz = -dz + (i / bays) * d;
    if (Math.abs(bz) < .6) continue; // City 16: the bz=0 rib sits inside the doorway recess — deepening it would poke through the door
    box(g, trim, fx + fc * .2, h * .5, bz, .5, h, .55); // City 16: skin -> trim, .42 -> .55 deep (outer .475 proud) — the street faces need the same rib language as the ±z faces
   }
   box(g, trim, fx + fc * .12, 3.7, 0, .26, .22, d + .2); // ground string course
   // Round 53: arched street doorway — pointed recess with door planks and a
   // keystone, on the face that looks down the central street.
   // City 15: same recess occlusion as the windows (leaf outer .16 <
   // recess outer .26) — leaf + planks + arch moved proud, and the leaf
   // is warmDoor so it reads as a lit wooden door.
   {
    const dxz = fx + fc * .06;
    box(g, recess, dxz, 1.6, 0, .4, 3.2, 1.9);
    box(g, trim, dxz + fc * .22, 1.5, -0.75, .1, 3.0, .12);   // door plank L
    box(g, trim, dxz + fc * .22, 1.5, 0.75, .1, 3.0, .12);    // door plank R
    box(g, warmDoor, dxz + fc * .19, 1.5, 0, .12, 3.0, 1.5);  // door leaf
    box(g, trim, dxz + fc * .20, 3.15, -0.62, .14, 1.0, .16).rotation.x = .5;  // arch L
    box(g, trim, dxz + fc * .20, 3.15, 0.62, .14, 1.0, .16).rotation.x = -.5;  // arch R
    box(g, trim, dxz + fc * .20, 3.55, 0, .16, .3, .5);       // keystone
   }
   for (let r = 0; r < Math.max(1, Math.floor((h - 6) / 3.4)); r++) {
    const wy = 5.4 + r * 3.4;
    box(g, stone, fx + fc * .14, wy - 1.3, 0, .34, .42, d + .4);
    for (const s of [-1, 1]) box(g, r % 2 ? stone : trim, fx + fc * .18, wy - .6, s * (d / 2 - .4), .5, 1.0, .8);
    for (let i = 0; i < bays; i++) {
     const bz = -dz + (i + .5) * (d / bays);
     if (R(i * 7 + r * 13 + 9) > .88) continue;
     box(g, recess, fx + fc * .02, wy, bz, .24, 2.7, 1.9);
     const lp = R(i * 5 + r * 11 + 2);
     // City 12: same recess occlusion as the ±z faces (glass outer .095 <
     // recess outer .14) — glass and trim moved proud here too.
     box(g, lp < .55 ? warmWin : lp < .85 ? coolWin : recess, fx + fc * .17, wy, bz, .05, 2.3, 1.5);
     box(g, trim, fx + fc * .2, wy, bz, .04, 2.3, .07);
     box(g, trim, fx + fc * .2, wy + .7, bz, .04, .07, 1.5);
     box(g, trim, fx + fc * .2, wy + 1.5, bz, .5, .22, 2.1); // City 16: header deepened (.25 -> .45 proud)
     box(g, trim, fx + fc * .2, wy - 1.45, bz, .5, .26, 2.0); // City 16: sill deepened the same
     box(g, trim, fx + fc * .18, wy, bz - .84, .45, 2.3, .18); // City 16: jamb L
     box(g, trim, fx + fc * .18, wy, bz + .84, .45, 2.3, .18); // City 16: jamb R
     if (r === Math.max(1, Math.floor((h - 6) / 3.4)) - 1) { // pointed-arch head, top row
      box(g, trim, fx + fc * .2, wy + 1.85, bz - .62, .16, 1.1, .18).rotation.x = -.5 * fc;
      box(g, trim, fx + fc * .2, wy + 1.85, bz + .62, .16, 1.1, .18).rotation.x = .5 * fc;
      box(g, trim, fx + fc * .2, wy + 2.3, bz, .18, .34, .22);
     }
    }
    // Iron balcony on the street-facing (±x inner) face, first upper row —
    // a real 3D projection at eye level from the street, not a flat plane.
    if (fc === -Math.sign(x) && r === 0 && (R(71) > .4 || farRow)) {
     const bi = Math.floor(R(72) * bays), bz0 = -dz + (bi + .5) * (d / bays);
     box(g, trim, fx + fc * .55, wy - 1.35, bz0, .9, .16, 2.6); // slab
     for (const bs of [-1, 1]) box(g, trim, fx + fc * .4, wy - 1.7, bz0 + bs * .9, .12, .5, .12); // brackets
     box(g, trim, fx + fc * .95, wy - .5, bz0, .08, .08, 2.6); // top rail
     for (let v = 0; v < 5; v++) box(g, trim, fx + fc * .95, wy - .85, bz0 - 1.2 + v * .6, .06, .7, .06);
    }
   }
   // cornice return + gargoyles on this face
   box(g, trim, fx + fc * .2, h - .55, 0, .6, .42, d + .7);
   if (z > 0) for (let i = 0; i < 2; i++) { // near-spawn buildings only: these are the ones the player reads
    const gz = -dz / 2 + i * dz / 2 + (i ? .2 : -.2);
    box(g, trim, fx + fc * .55, h - .78, gz, .5, .5, .42);
    box(g, trim, fx + fc * .5, h - .48, gz, .42, .14, .5);
    box(g, trim, fx + fc * .78, h - .9, gz, .55, .16, .2);
    box(g, trim, fx + fc * .58, h - 1.08, gz, .3, .3, .34);
   }
  }
  // City rebuild (roofs+props): every tenement gets a real pitched roof.
  // Before, 7 of 12 were flat parapet caps (R(41)>.6) — flat slabs from any
  // elevated angle — and even the pitched ones had OPEN gable ends (two
  // slabs, no infill: a dark hollow at each end). Now all roofs are gables
  // (low pitch on the old flats, so the skyline still steps), every gable
  // end gets a solid infill triangle, and the setback upper story gets its
  // own mini gable cap instead of ending in a flat slab. All new geometry
  // uses the existing batched materials (roof / trim / recess / smokeMat),
  // so the batching pass folds it into the city-wide draw calls: +0 calls.
  const gableGeo = (run, rise, thick) => {
   const sh = new T.Shape();
   sh.moveTo(-run, 0); sh.lineTo(run, 0); sh.lineTo(0, rise); sh.closePath();
   const geo = new T.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
   geo.translate(0, 0, -thick / 2);
   return geo;
  };
  const gableEnds = (run, rise, y, halfDepth, thick) => {
   for (const gz of [1, -1]) {
    const tri = new T.Mesh(gableGeo(run, rise, thick), roof);
    tri.position.set(0, y, gz * (halfDepth - thick / 2));
    tri.castShadow = true; tri.receiveShadow = true;
    g.add(tri);
   }
  };
  const flat = R(41) > .6;
  // Low pitch on the old flats keeps the stepped skyline (rise 1.3–2.1 vs
  // 2.4–3.6 on the true pitches) while ending the flat-cap read.
  const rise = flat ? 1.3 + R(5) * .8 : 2.4 + R(5) * 1.2;
  const ridge = h + rise;
  const run = w / 2 + .45, sl = Math.hypot(run, rise), ang = Math.atan2(rise, run);
  const sL = box(g, roof, -run / 2, h + rise / 2, 0, sl, .32, d + 1.6); sL.rotation.z = ang;
  const sR = box(g, roof, run / 2, h + rise / 2, 0, sl, .32, d + 1.6); sR.rotation.z = -ang;
  box(g, trim, 0, ridge + .05, 0, .5, .3, d + 1.2);
  gableEnds(run, rise, h, d / 2 + .8, .34);
  if (!flat) {
   for (const s of [-1, 1]) if (R(s + 9) > .25) {
    box(g, trim, s * w * .26, ridge + .7, -d * .18, .8, 2.6, .8);
    box(g, recess, s * w * .26, ridge + 2.2, -d * .18, .44, .7, .44);
    // Round 53: smoke rising from the stack — three translucent puffs
    // (shared batched smokeMat) drifting back over the roof.
    for (let p = 0; p < 3; p++) {
     const sp = box(g, smokeMat, s * w * .26 + p * .22, ridge + 2.9 + p * .75, -d * .18 - p * .3, .5 + p * .28, .45 + p * .2, .5 + p * .28);
     sp.renderOrder = 2;
    }
   }
  } else {
   // Converted flat: one chimney on the slope, clear of the setback block
   // (which spans |x|<.34w) — side alternates by seed.
   const cs = R(9) > .5 ? 1 : -1;
   const cy = h + rise * .22 + 1.0;
   box(g, trim, cs * w * .42, cy, d * .30, .8, 2.6, .8);
   box(g, recess, cs * w * .42, cy + 1.5, d * .30, .44, .7, .44);
   for (let p = 0; p < 3; p++) {
    const sp = box(g, smokeMat, cs * w * .42 + p * .22, cy + 2.2 + p * .75, d * .30 - p * .3, .5 + p * .28, .45 + p * .2, .5 + p * .28);
    sp.renderOrder = 2;
   }
  }
  // Mini gable cap on the setback upper story (R(17)>.45, same test as the
  // setback block above — R is a pure hash, so the value matches).
  if (R(17) > .45) {
   const sw = w * .68, sd = d * .68, sh = 2.6 + R(3) * 1.6;
   const run2 = sw / 2 + .3, rise2 = .9 + R(11) * .5, ridge2 = h + sh + rise2;
   const sl2 = Math.hypot(run2, rise2), ang2 = Math.atan2(rise2, run2);
   const a = box(g, roof, -run2 / 2, h + sh + rise2 / 2, 0, sl2, .25, sd + .6); a.rotation.z = ang2;
   const b = box(g, roof, run2 / 2, h + sh + rise2 / 2, 0, sl2, .25, sd + .6); b.rotation.z = -ang2;
   box(g, trim, 0, ridge2 + .05, 0, .4, .25, sd + .4);
   gableEnds(run2, rise2, h + sh, sd / 2 + .3, .28);
  }
  // City rebuild 11: dormers on the street-facing roof slope — the slopes
  // are big empty dark triangles from any elevated angle, and a lit dormer
  // breaks them into real roof architecture. Seeded: ~70% of buildings get
  // one or two; placed at 0.72*run so they clear the setback block (0.34w)
  // and the chimneys, with the base sunk into the slope so nothing floats.
  if (R(73) > .3 || farRow) {
   const inS = -Math.sign(x);
   const dx = inS * run * .72, dy = h + rise * .28 + .55;
   const dzs = R(74) > .5 ? [-d * .22, d * .22] : [0];
   for (const dz of dzs) {
    box(g, skin, dx, dy, dz, 1.1, 1.8, 1.7);
    box(g, R(75) > .5 ? warmWin : coolWin, dx + inS * .58, dy + .1, dz, .06, 1.1, 1.0);
    const cA = box(g, roof, dx, dy + 1.15, dz - .55, 1.2, .16, 1.0); cA.rotation.x = -.5;
    const cB = box(g, roof, dx, dy + 1.15, dz + .55, 1.2, .16, 1.0); cB.rotation.x = .5;
    box(g, trim, dx, dy + 1.42, dz, 1.3, .14, .2);
   }
  }
 }
 for (let i = 0; i < 12; i++) {
  const side = i % 2 ? -1 : 1, z = 35 - Math.floor(i / 2) * 15, x = i === 3 ? -28 : i === 6 ? 28 : side * (29 + (i % 3) * 3), h = 8 + (i % 4) * 3; // fixbatch C1 coverage: i3 (-29,20)->x-28, i6 (29,-10)->x28 (1 m toward street, frees last 2 coverage cells)
  gothicBuilding(x, z, 12, h, 11, i * .618, i % 3);
 }
 // City rebuild 1 (facade 1: aiimageto3d townhouse GLB, STAND-IN): the tall
 // narrow gothic townhouse (5,126 verts, real sculpted relief) becomes the
 // plaza-facing front of the (32,-40) tenement — a real front instead of the
 // procedural boxes on that face. Scaled to 13 m (just under the 14 m
 // roofline), proud of the west wall as an attached tower; the procedural
 // mass stays behind it, and the tower gets its own collider for the part
 // that protrudes past the old wall. +1 draw call.
 try {
  const b1 = await new GLTFLoader().loadAsync(facade1GlbUrl);
  let b1m = null;
  b1.scene.traverse(o => { if (!b1m && o.isMesh) b1m = o; });
  if (!b1m) throw new Error('no mesh in facade-1 GLB');
  const b1geo = b1m.geometry.clone();
  b1geo.computeBoundingBox();
  const b1bb = b1geo.boundingBox, b1size = new T.Vector3(); b1bb.getSize(b1size);
  const b1c = new T.Vector3(); b1bb.getCenter(b1c);
  b1geo.translate(-b1c.x, -b1bb.min.y, -b1c.z);
  const b1s = 13 / b1size.y;
  b1geo.scale(b1s, b1s, b1s);
  // aiimageto3d bakes the photo as emissive only (base black) — at night it
  // would glow like a poster. Give it the same texture as its diffuse map
  // and tame the emissive so it reads as lit stone, not a billboard.
  const b1Mat = b1m.material.clone();
  if (b1Mat.emissiveMap) { b1Mat.map = b1Mat.emissiveMap; }
  b1Mat.emissiveIntensity = .55; b1Mat.roughness = .9; b1Mat.metalness = 0; b1Mat.needsUpdate = true;
  const facade1 = new T.Mesh(b1geo, b1Mat);
  facade1.castShadow = true; facade1.receiveShadow = true;
  facade1.rotation.y = -Math.PI / 2; // GLB front is +z; face it west (-x), toward the plaza
  facade1.position.set(25, 0, -40);
  facade1.name = 'BuildingFacade1';
  scene.add(facade1);
  // Step 57 (Fable verdict 4b): collider matches the measured GLB
  // footprint — the townhouse scales to 13 m tall over a 2.83 x 2.83 m
  // base (asset building-facade-1.glb, 0.41 x 1.88 x 0.41 raw), so the
  // old 3 x 3 m box overhung the visual by ~8 cm a side.
  colliders.push({ x: 25, z: -40, w: 1.42, d: 1.42 });
 } catch (e) { console.warn('[world] Facade1 failed, procedural front kept:', e?.message || e); }
 // City rebuild 2 (facade 2: aiimageto3d colonnade GLB, STAND-IN): the wide
 // gothic colonnade (9 arches, statue niches, 7 red windows) becomes the
 // FULL east face of the (-35,-40) tenement — the widest plaza-facing shell
 // whose centre is on-screen from the standard plaza camera (probe:
 // side-wall centre ndcX -0.87; the south fronts are all off-frame, and
 // the (32,-40) west wall is already taken by facade 1). Scaled to the
 // wall's full 11 m length (7.3 m tall — ground + first floor; the
 // procedural upper floors stay above it), centred on the wall at z=-40,
 // back embedded ~0.4 m so the colonnade reads as a projecting arcade
 // block, ~2 m proud. Same emissive taming as facade 1. Own collider for
 // the protruding strip. +1 draw call.
 try {
  const b2 = await new GLTFLoader().loadAsync(facade2GlbUrl);
  let b2m = null;
  b2.scene.traverse(o => { if (!b2m && o.isMesh) b2m = o; });
  if (!b2m) throw new Error('no mesh in facade-2 GLB');
  const b2geo = b2m.geometry.clone();
  b2geo.computeBoundingBox();
  const b2bb = b2geo.boundingBox, b2size = new T.Vector3(); b2bb.getSize(b2size);
  const b2c = new T.Vector3(); b2bb.getCenter(b2c);
  b2geo.translate(-b2c.x, -b2bb.min.y, -b2c.z);
  const b2s = 11 / b2size.x;
  b2geo.scale(b2s, b2s, b2s);
  const b2Mat = b2m.material.clone();
  if (b2Mat.emissiveMap) { b2Mat.map = b2Mat.emissiveMap; }
  b2Mat.emissiveIntensity = .55; b2Mat.roughness = .9; b2Mat.metalness = 0; b2Mat.needsUpdate = true;
  const facade2 = new T.Mesh(b2geo, b2Mat);
  facade2.castShadow = true; facade2.receiveShadow = true;
  facade2.rotation.y = Math.PI / 2; // GLB front is +z; face it east (+x), toward the plaza
  facade2.position.set(-28.2, 0, -40);
  facade2.name = 'BuildingFacade2';
  scene.add(facade2);
  // Step 57 (Fable verdict 4b): collider matches the measured GLB
  // footprint — the colonnade scales to 11 m wide over a 2.49 m deep base
  // (asset building-facade-2.glb, 1.90 x 1.26 x 0.43 raw), centred on the
  // mesh at x=-28.2; the old box was 0.5 m short in depth and 0.2 m off
  // centre, so the visible front overhung it.
  colliders.push({ x: -28.2, z: -40, w: 1.25, d: 5.5 });
 } catch (e) { console.warn('[world] Facade2 failed, procedural front kept:', e?.message || e); }
 // City rebuild 3 (facade 3: aiimageto3d corner-tower GLB, STAND-IN): the
 // gothic tower (lit arched windows on all four faces, mansard roof with
 // pinnacles) becomes the NE corner tower of the (32,-40) tenement — the
 // one corner in the plaza district where BOTH faces front real streets:
 // west face on the central street / plaza edge (same on-screen wall line
 // as facade 1, ndcX ~0.8-0.96 from the standard plaza camera) and north
 // face on the z≈-32 cross street. Scaled to 10 m (5.1 x 5.5 m footprint),
 // centre (27.5,-35.5): west face ~1.1 m proud of the wall, north face
 // ~1.75 m proud of the north face, south edge 0.3 m clear of facade 1,
 // 2.25 m of cross street left open. Mostly embedded in the building
 // corner, so it reads as a corner turret, not a freestanding block.
 // Same emissive taming as facades 1-2 (.55). Two colliders for the two
 // protruding strips. +1 draw call.
 try {
  const b3 = await new GLTFLoader().loadAsync(facade3GlbUrl);
  let b3m = null;
  b3.scene.traverse(o => { if (!b3m && o.isMesh) b3m = o; });
  if (!b3m) throw new Error('no mesh in facade-3 GLB');
  const b3geo = b3m.geometry.clone();
  b3geo.computeBoundingBox();
  const b3bb = b3geo.boundingBox, b3size = new T.Vector3(); b3bb.getSize(b3size);
  const b3c = new T.Vector3(); b3bb.getCenter(b3c);
  b3geo.translate(-b3c.x, -b3bb.min.y, -b3c.z);
  const b3s = 10 / b3size.y;
  b3geo.scale(b3s, b3s, b3s);
  const b3Mat = b3m.material.clone();
  if (b3Mat.emissiveMap) { b3Mat.map = b3Mat.emissiveMap; }
  b3Mat.emissiveIntensity = .55; b3Mat.roughness = .9; b3Mat.metalness = 0; b3Mat.needsUpdate = true;
  const facade3 = new T.Mesh(b3geo, b3Mat);
  facade3.castShadow = true; facade3.receiveShadow = true;
  facade3.position.set(27.5, 0, -35.5); // GLB is 4-sided; no rotation needed
  facade3.name = 'BuildingFacade3';
  scene.add(facade3);
  colliders.push({ x: 25.47, z: -35.5, w: 0.53, d: 2.75 }); // west strip
  colliders.push({ x: 28.03, z: -33.63, w: 2.03, d: 0.88 }); // north strip
 } catch (e) { console.warn('[world] Facade3 failed, procedural corner kept:', e?.message || e); }
 // City rebuild 7 (near-1 BIGGLASS: aiimageto3d shopfront GLB, STAND-IN):
 // the shopfront with two ENORMOUS glowing arched windows becomes the
 // west face of the (29,-10) tenement — the near-row wall the player
 // spawns beside and walks constantly. Same slot as steps 4/6, third
 // attempt: this generation passed BOTH gates (atlas warm 2.84% > the
 // 1.74% facade-1 bar; geometry even on all axes, no missing-wall
 // signature). Scaled to the wall's 10.4 m width (~10.0 m tall), front
 // plane at x=21.5 (~1.5 m proud of the x=23 wall), back embedded in
 // the tenement mass. Same emissive taming as facades 1-3 (.55). Own
 // collider for the protruding strip. +1 draw call.
 try {
  const b7 = await new GLTFLoader().loadAsync(facadeNear1BigglassGlbUrl);
  let b7m = null;
  b7.scene.traverse(o => { if (!b7m && o.isMesh) b7m = o; });
  if (!b7m) throw new Error('no mesh in facade-near-1-bigglass GLB');
  const b7geo = b7m.geometry.clone();
  b7geo.computeBoundingBox();
  const b7bb = b7geo.boundingBox, b7size = new T.Vector3(); b7bb.getSize(b7size);
  const b7c = new T.Vector3(); b7bb.getCenter(b7c);
  b7geo.translate(-b7c.x, -b7bb.min.y, -b7c.z);
  const b7s = 10.4 / b7size.x;
  b7geo.scale(b7s, b7s, b7s);
  const b7Mat = b7m.material.clone();
  if (b7Mat.emissiveMap) { b7Mat.map = b7Mat.emissiveMap; }
  b7Mat.emissiveIntensity = .55; b7Mat.roughness = .9; b7Mat.metalness = 0; b7Mat.needsUpdate = true;
  const facade7 = new T.Mesh(b7geo, b7Mat);
  facade7.castShadow = true; facade7.receiveShadow = true;
  facade7.rotation.y = -Math.PI / 2; // GLB front is +z; face it west (-x), toward the street
  facade7.position.set(20.5 + (b7size.z / 2) * b7s, 0, -10);
  facade7.name = 'BuildingFacadeNear1Bigglass';
  scene.add(facade7);
  colliders.push({ x: 21.25, z: -10, w: 0.75, d: 5.2 });
 } catch (e) { console.warn('[world] FacadeNear1Bigglass failed, procedural front kept:', e?.message || e); }
 // City rebuild 8 (near-3 BIGGLASS: aiimageto3d half-timbered GLB,
 // STAND-IN): the half-timbered front with six ENORMOUS glowing arched
 // windows becomes the east face of the (-32,-10) tenement — the mirror
 // of step 7's (29,-10) west face, the other near-row wall dominating
 // the plaza frame. This generation passed BOTH gates (atlas warm 4.87%
 // — best near-row atlas yet, big CONTIGUOUS blazing window patches, not
 // fragmented; geometry even on all axes, front wall exists). The GLB is
 // portrait (1.06 wide x 1.87 tall), so it scales by HEIGHT to 10 m
 // like step 7 (~5.6 m wide, centred on the 11 m face), front plane at
 // x=-24.5 (~1.5 m proud of the x=-26 wall), back embedded in the
 // tenement mass. Same emissive taming as facades 1-3 (.55). Own
 // collider for the protruding strip. +1 draw call. No sign moves: the
 // (-23,-22) hanging sign sits outside the facade's z span.
 try {
  const b8 = await new GLTFLoader().loadAsync(facadeNear3BigglassGlbUrl);
  let b8m = null;
  b8.scene.traverse(o => { if (!b8m && o.isMesh) b8m = o; });
  if (!b8m) throw new Error('no mesh in facade-near-3-bigglass GLB');
  const b8geo = b8m.geometry.clone();
  b8geo.computeBoundingBox();
  const b8bb = b8geo.boundingBox, b8size = new T.Vector3(); b8bb.getSize(b8size);
  const b8c = new T.Vector3(); b8bb.getCenter(b8c);
  b8geo.translate(-b8c.x, -b8bb.min.y, -b8c.z);
  const b8s = 10 / b8size.y;
  b8geo.scale(b8s, b8s, b8s);
  const b8Mat = b8m.material.clone();
  if (b8Mat.emissiveMap) { b8Mat.map = b8Mat.emissiveMap; }
  b8Mat.emissiveIntensity = .55; b8Mat.roughness = .9; b8Mat.metalness = 0; b8Mat.needsUpdate = true;
  const facade8 = new T.Mesh(b8geo, b8Mat);
  facade8.castShadow = true; facade8.receiveShadow = true;
  facade8.rotation.y = Math.PI / 2; // GLB front is +z; face it east (+x), toward the street
  facade8.position.set(-24.5 - (b8size.z / 2) * b8s, 0, -10);
  facade8.name = 'BuildingFacadeNear3Bigglass';
  scene.add(facade8);
  colliders.push({ x: -25.25, z: -10, w: 0.75, d: 2.82 });
 } catch (e) { console.warn('[world] FacadeNear3Bigglass failed, procedural front kept:', e?.message || e); }
 // City rebuild 9 (near-2 ATLAS: aiimageto3d atlas-engineered GLB,
 // STAND-IN): the frame-filling shopfront with TWO enormous glowing
 // arched windows becomes the west face of the (32,5) tenement — the
 // next near-row wall south of step 7's (29,-10) face, same street,
 // same orientation. This generation was designed from the 5-failure
 // pattern: the model fragments small/scattered warm regions, so the
 // concept is two huge CONTIGUOUS warm windows (~70% of the facade,
 // no sky/ground in frame). It passed BOTH gates (atlas warm 1.88% >
 // the 1.74% facade-1 bar, two BIG contiguous orange patches at the
 // atlas top, not fragmented; geometry even on all axes, front wall
 // exists, bbox 1.88 x 1.23 x 1.83). The GLB is landscape, so it scales
 // by WIDTH to 10.4 m like step 7 (~6.8 m tall — ground + first floor;
 // procedural upper floors stay above, same limitation as facade 2),
 // front plane at x=24.5 (~1.5 m proud of the x=26 wall), back
 // embedded in the tenement mass. Same emissive taming (.55). Own
 // collider for the protruding strip. +1 draw call. No sign moves: no
 // hanging sign sits on this face's z span.
 try {
  const b9 = await new GLTFLoader().loadAsync(facadeNear2AtlasGlbUrl);
  let b9m = null;
  b9.scene.traverse(o => { if (!b9m && o.isMesh) b9m = o; });
  if (!b9m) throw new Error('no mesh in facade-near-2-atlas GLB');
  const b9geo = b9m.geometry.clone();
  b9geo.computeBoundingBox();
  const b9bb = b9geo.boundingBox, b9size = new T.Vector3(); b9bb.getSize(b9size);
  const b9c = new T.Vector3(); b9bb.getCenter(b9c);
  b9geo.translate(-b9c.x, -b9bb.min.y, -b9c.z);
  const b9s = 10.4 / b9size.x;
  b9geo.scale(b9s, b9s, b9s);
  const b9Mat = b9m.material.clone();
  if (b9Mat.emissiveMap) { b9Mat.map = b9Mat.emissiveMap; }
  b9Mat.emissiveIntensity = .55; b9Mat.roughness = .9; b9Mat.metalness = 0; b9Mat.needsUpdate = true;
  const facade9 = new T.Mesh(b9geo, b9Mat);
  facade9.castShadow = true; facade9.receiveShadow = true;
  facade9.rotation.y = -Math.PI / 2; // GLB front is +z; face it west (-x), toward the street
  facade9.position.set(24.5 + (b9size.z / 2) * b9s, 0, 5);
  facade9.name = 'BuildingFacadeNear2Atlas';
  scene.add(facade9);
  colliders.push({ x: 25.25, z: 5, w: 0.75, d: 5.2 });
 } catch (e) { console.warn('[world] FacadeNear2Atlas failed, procedural front kept:', e?.message || e); }
 // City rebuild 24 (upper-1: aiimageto3d upper-floor GLB, STAND-IN) —
 // the 29 m grazing-angle lever (step 16 left the street axis PARTIAL):
 // the frame-filling upper facade with TWO enormous glowing arched
 // windows becomes the upper band of the (29,-10) tenement west face,
 // directly above step 7's bigglass shopfront. Pre-wire gates passed:
 // atlas warm 2.43% (above the 1.74% facade-1 bar), dark 41.81%, big
 // CONTIGUOUS warm window patches with tracery; geometry even on all
 // axes (+z front wall 14.7% of 16.37 m2 — no missing-wall signature,
 // contrast step 6's 11.2%). Live pre-wire probe confirmed the y=10-14
 // band free: no setback story (R17=.311), balcony at y~4-5, cornice at
 // 13.45 sits behind the mount plane, gargoyles only on z>0 faces,
 // chimneys above the roof. The GLB is landscape (1.88 x 1.22 x 1.89),
 // so it scales by HEIGHT to 3.9 m (y 10 -> 13.9, just under the roof
 // eave at y~14), ~6.0 m wide centred on the 10.4 m face, front plane
 // at x=21.5 — the same plane as the shopfront below, 1.5 m proud of
 // the x=23 wall, back embedded in the tenement mass. Same emissive
 // taming (.55). Own collider for the protruding strip (overlaps step
 // 7's strip). +1 draw call.
 try {
  const b10 = await new GLTFLoader().loadAsync(facadeUpper1GlbUrl);
  let b10m = null;
  b10.scene.traverse(o => { if (!b10m && o.isMesh) b10m = o; });
  if (!b10m) throw new Error('no mesh in facade-upper-1 GLB');
  const b10geo = b10m.geometry.clone();
  b10geo.computeBoundingBox();
  const b10bb = b10geo.boundingBox, b10size = new T.Vector3(); b10bb.getSize(b10size);
  const b10c = new T.Vector3(); b10bb.getCenter(b10c);
  b10geo.translate(-b10c.x, -b10bb.min.y, -b10c.z);
  const b10s = 3.9 / b10size.y;
  b10geo.scale(b10s, b10s, b10s);
  const b10Mat = b10m.material.clone();
  if (b10Mat.emissiveMap) { b10Mat.map = b10Mat.emissiveMap; }
  b10Mat.emissiveIntensity = .55; b10Mat.roughness = .9; b10Mat.metalness = 0; b10Mat.needsUpdate = true;
  const facade10 = new T.Mesh(b10geo, b10Mat);
  facade10.castShadow = true; facade10.receiveShadow = true;
  facade10.rotation.y = -Math.PI / 2; // GLB front is +z; face it west (-x), toward the street
  facade10.position.set(20.5 + (b10size.z / 2) * b10s, 10, -10);
  facade10.name = 'BuildingFacadeUpper1';
  scene.add(facade10);
  colliders.push({ x: 21.25, z: -10, w: 0.75, d: 3.0 });
 } catch (e) { console.warn('[world] FacadeUpper1 failed, procedural upper band kept:', e?.message || e); }
 // City rebuild 26 (upper-2: Krea/Hunyuan3D-2.1 upper-floor GLB, STAND-IN)
 // — the setback-face mount above near-2, the user-chosen alternative to
 // step 25's STOP (the (32,5) tenement is only h=8, so no wall exists in
 // the y 10-14 band; the nearest real wall is the setback face x=27.92).
 // Live pre-wire probe (probe-city26-pre.mjs, 0 page errors) confirmed:
 // the mount volume x 27.4-27.93 is CLEAR at every probed point (rays to
 // y=10 z=2 and y=11.5 all z hit the wall at 27.92 with nothing between;
 // y=10 z=5/8 hit the wall as 2nd hit behind a dormer face at x=26.81 —
 // roof furniture WEST of the mount plane, never intersecting it); the
 // wall is backed across the band and tops at y=12.01 (aboveWall y=13:
 // no hits); the face spans z 1.26-8.74 (7.48 m) and the edge rays at
 // z=1/9 slip just past its corners. The GLB is a FLAT SLAB
 // (1.96 x 0.14 x 1.03) — it stands up with geo.rotateX(-PI/2) (Y+ face
 // -> local -z, west after rot.y=+PI/2) and scales by HEIGHT to 3.8 m
 // (y 8 -> 11.8, 0.21 m of wall showing above), 7.23 m wide centred on
 // the 7.48 m face (0.12 m margins), front plane x=27.4, back 4 mm off
 // the wall. The bottom ~0.6 m may clip the main roof slope — hidden
 // from street level behind the h=8 main mass (sightline over the (26,8)
 // eave reaches the facade at y~8.6). Krea bakes NO emissive (diffuse
 // map only, metallic 1.0), so unlike step 24 the glow is applied here:
 // emissiveMap = map, emissive white, .55 — same taming as upper-1 —
 // and metalness 0 / roughness .9 so it reads as lit stone, not dark
 // metal. Atlas warm 47.31% / dark 3.93%, big CONTIGUOUS warm window
 // patches with tracery. Own collider for the protruding strip. +1 draw
 // call. Reads as a recessed upper story 3 m behind the shopfront plane.
 try {
  const b11 = await new GLTFLoader().loadAsync(facadeUpper2GlbUrl);
  let b11m = null;
  b11.scene.traverse(o => { if (!b11m && o.isMesh) b11m = o; });
  if (!b11m) throw new Error('no mesh in facade-upper-2 GLB');
  const b11geo = b11m.geometry.clone();
  b11geo.rotateX(-Math.PI / 2); // flat slab stands up; Y+ face -> local -z
  b11geo.computeBoundingBox();
  const b11bb = b11geo.boundingBox, b11size = new T.Vector3(); b11bb.getSize(b11size);
  const b11c = new T.Vector3(); b11bb.getCenter(b11c);
  b11geo.translate(-b11c.x, -b11bb.min.y, -b11c.z);
  const b11s = 3.8 / b11size.y;
  b11geo.scale(b11s, b11s, b11s);
  const b11Mat = b11m.material.clone();
  if (b11Mat.emissiveMap) { b11Mat.map = b11Mat.emissiveMap; }
  if (!b11Mat.emissiveMap && b11Mat.map) { b11Mat.emissiveMap = b11Mat.map; } // Krea: no baked emissive
  b11Mat.emissive.set(0xffffff);
  b11Mat.emissiveIntensity = .55; b11Mat.roughness = .9; b11Mat.metalness = 0; b11Mat.needsUpdate = true;
  const facade11 = new T.Mesh(b11geo, b11Mat);
  facade11.castShadow = true; facade11.receiveShadow = true;
  facade11.rotation.y = Math.PI / 2; // Y+ face -> west (-x), toward the street
  facade11.position.set(27.4 + (b11size.z / 2) * b11s, 8, 5);
  facade11.name = 'BuildingFacadeUpper2';
  scene.add(facade11);
  colliders.push({ x: 27.66, z: 5, w: 0.53, d: 3.62 });
 } catch (e) { console.warn('[world] FacadeUpper2 failed, procedural upper band kept:', e?.message || e); }
 // City rebuild 28 (upper-3: Tencent Hy3D 3.6 FLAT v4 GLB, STAND-IN) —
 // the upper band above near-3 (-32,-10), the last open item: the two
 // extruded amber boxes become two lit upper windows on the east face,
 // directly above step 8's bigglass shopfront. Pre-wire gates passed:
 // atlas warm 99.15% (the whole model IS warm amber — solid amber field,
 // no wall/brick in the model), dark 0.08%, one contiguous warm patch.
 // Live pre-wire probe (probe-city28-pre.mjs, 0 page errors) confirmed:
 // the h=17 wall backs the whole y 10-13.1 band (rays hit x=-26 at
 // y 11.4/13.1/14.2; ribs protrude only to x=-25.53, swallowed by the
 // GLB); the shopfront below tops at y=10; wall continues to y=17.
 // The GLB is two boxes side by side along local X (each ~0.43 x 0.45
 // x 0.70), so rot.y=+PI/2 faces the +z fronts east (+x) with the boxes
 // side by side along z. Scale by WIDTH to 6.0 m (y 10 -> 13.10, back
 // 4.83 m deep, embedded in the tenement mass x -38..-26), front plane
 // x=-24.5 — the same plane as the shopfront below. Hy3D bakes NO
 // emissive (diffuse map only, metallic 1.0), so the glow is applied
 // here: emissiveMap = map, emissive white, .55 — same taming as
 // upper-1/2 — metalness 0 / roughness .9. Own collider for the
 // protruding strip. +1 draw call. Licence: STAND-IN (Hy3D output).
 try {
  const b12 = await new GLTFLoader().loadAsync(facadeUpper3GlbUrl);
  let b12m = null;
  b12.scene.traverse(o => { if (!b12m && o.isMesh) b12m = o; });
  if (!b12m) throw new Error('no mesh in facade-upper-3-v4 GLB');
  const b12geo = b12m.geometry.clone();
  b12geo.computeBoundingBox();
  const b12bb = b12geo.boundingBox, b12size = new T.Vector3(); b12bb.getSize(b12size);
  const b12c = new T.Vector3(); b12bb.getCenter(b12c);
  b12geo.translate(-b12c.x, -b12bb.min.y, -b12c.z);
  const b12s = 6.0 / b12size.x;
  b12geo.scale(b12s, b12s, b12s);
  const b12Mat = b12m.material.clone();
  if (b12Mat.emissiveMap) { b12Mat.map = b12Mat.emissiveMap; }
  if (!b12Mat.emissiveMap && b12Mat.map) { b12Mat.emissiveMap = b12Mat.map; } // Hy3D: no baked emissive
  b12Mat.emissive.set(0xffffff);
  b12Mat.emissiveIntensity = .55; b12Mat.roughness = .9; b12Mat.metalness = 0; b12Mat.needsUpdate = true;
  const facade12 = new T.Mesh(b12geo, b12Mat);
  facade12.castShadow = true; facade12.receiveShadow = true;
  facade12.rotation.y = Math.PI / 2; // GLB front is +z; face it east (+x), toward the street
  facade12.position.set(-24.5 - (b12size.z / 2) * b12s, 10, -10);
  facade12.name = 'BuildingFacadeUpper3';
  scene.add(facade12);
  colliders.push({ x: -25.25, z: -10, w: 0.75, d: 3.0 });
 } catch (e) { console.warn('[world] FacadeUpper3 failed, procedural upper band kept:', e?.message || e); }
 for(const x of [-18,18]){const z=0;block(x,z,.5,4,.5,trim);}
 // Central-street lamps keep real PointLights; the second lamp is sodium-amber
 // instead of red so the street isn't monochromatically red.
 // Post is dark iron (barely lit); only the small head box glows — a pale
 // cream post standing full height read as a stray light beam in play (pass 19).
 const postMat=new T.MeshStandardMaterial({color:0x11161d,roughness:.72,metalness:.55,envMapIntensity:.55});
 const lampGlow=new T.MeshStandardMaterial({color:0xc9b7a4,emissive:0xffb66f,emissiveIntensity:.82,roughness:.5,metalness:0,envMapIntensity:.25});
 const lampA=new T.PointLight(0xff8a62,5.8,24,2);lampA.position.set(-18,3.6,0);scene.add(lampA);box(scene,postMat,-18,1.8,0,.14,3.6,.14);const glowA=box(scene,lampGlow,-18,3.6,0,.45,.45,.45);
 const lampB=new T.PointLight(0xffc18d,6.2,26,2);lampB.position.set(18,3.6,0);lampB.layers.enable(1);scene.add(lampB);box(scene,postMat,18,1.8,0,.14,3.6,.14);const glowB=box(scene,lampGlow,18,3.6,0,.45,.45,.45);
 // Section/world (fake bloom, check 4): additive glow sprites — one shared
 // radial texture, no shader programs, no extra lights. The two hero-lamp
 // halos travel with their lights (city.js sync moves light + glow box +
 // sprite together); the two rose halos are fixed on the cathedral glass.
 const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(.35, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
 const mkGlow = (color, opacity, scale) => { const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.scale.set(scale, scale, 1); scene.add(s); return s; };
 const spriteA = mkGlow(0xff9a6a, .2, 3.8); spriteA.position.copy(lampA.position);
 const spriteB = mkGlow(0xffc690, .22, 3.8); spriteB.position.copy(lampB.position);
 const roseHalo1 = mkGlow(0xffbd78, .14, 3.6); roseHalo1.name='paretoRoseHalo'; roseHalo1.position.set(0, 13.6, -41.6);
 const roseHalo2 = mkGlow(0xffbd78, .13, 3.2); roseHalo2.name='paretoRoseHalo'; roseHalo2.position.set(0, 8.5, -39.9);
 // The right facade only catches lampB; the lamp is now a pale warm white and
 // dimmed 9→7 with a shorter falloff (30→28), and the facade carries its own
 // neutral bounce, so the wall reads as gray-brown brick with a warm accent
 // near the lamp instead of an orange-lit wall.
 // gray bounce card (a dim wide PointLight colored like the brick albedo, not
 // the lamp) so the lamp's red reads as accent, not as the wall's base color.
 // Step 30 (perf): on touch devices the wide bounce/side lights are skipped —
 // the two hero street lamps stay; the emissive lamp heads still glow.
 const touch30 = matchMedia('(pointer:coarse)').matches || innerWidth <= 800;
 if (!touch30) { const bounceB=new T.PointLight(0x8f9aaa,2.1,13,2);bounceB.position.set(20,4.5,4);scene.add(bounceB); }
 // Light beyond the central street: two wide warm lights (side street west,
 // cathedral square east) instead of per-lamp lights — 4 PointLights blew the
 // SwiftShader compile budget last round; warmup precompiles them at load now,
 // but we stay at 4 total, wide radius, cheap decay.
 if (!touch30) { const sideA=new T.PointLight(0xb99878,4.4,30,1.8);sideA.position.set(-14,5,-32);scene.add(sideA); }
 if (!touch30) { const sideB=new T.PointLight(0xb99878,4.4,30,1.8);sideB.position.set(12,5,22);scene.add(sideB); }
 for(const [x,z] of [[-10,-28],[11,-22],[-13,3],[14,22],[-45,15]]){block(x,z,2.2,1.2,1.8,mat(0x3b3030));box(scene,trim,x,1.22,z,2.3,.1,1.9);}
 // Round 88 (guardian-angel: aiimageto3d GLB, stand-in): the two procedural
 // square statues are replaced by the real angel GLB — one angel per plinth
 // at (±8, 1, -32), 4 m tall like the old statues, base on the plinth top.
 // (City 22: the groups used to sit at y=3, which floated the GLB angels
 // 2 m above their plinths — the old procedural statues were centred, so
 // y=3 put their base at 1; the GLB geometry is base-at-0, so the groups
 // now sit at y=1. The World-dress autotest counts the groups at y=1.)
 // Load is awaited here (world build), so no race with the autotest; on
 // failure the procedural statues are used instead.
 let statue;
 try {
  const ag = await new GLTFLoader().loadAsync(angelGlbUrl);
  let am = null;
  ag.scene.traverse(o => { if (!am && o.isMesh) am = o; });
  if (!am) throw new Error('no mesh in angel GLB');
  const ageo = am.geometry.clone();
  ageo.computeBoundingBox();
  const abb = ageo.boundingBox, asize = new T.Vector3(); abb.getSize(asize);
  const ac = new T.Vector3(); abb.getCenter(ac);
  ageo.translate(-ac.x, -abb.min.y, -ac.z);
  ageo.scale(4 / asize.y, 4 / asize.y, 4 / asize.y);
  const angelMesh = new T.Mesh(ageo, am.material);
  angelMesh.castShadow = true; angelMesh.receiveShadow = true;
  statue = new T.Group(); statue.add(angelMesh);
 } catch (e) {
  console.warn('[world] guardian-angel failed, procedural statues kept:', e?.message || e);
  const gltf = await new GLTFLoader().parseAsync(JSON.stringify(statueData), '');
  const bounds = new T.Box3().setFromObject(gltf.scene), size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
  gltf.scene.position.sub(center);
  // City 22: base at local y=0 like the GLB path (was -size.y/2, which the
  // old y=3 group position accidentally compensated for) — with the group
  // now at y=1 (plinth top) the fallback statue stands on the plinth too.
  gltf.scene.position.y += size.y / 2;
  statue = new T.Group(); statue.add(gltf.scene); statue.scale.setScalar(4 / size.y);
 }
 for(const x of [-8,8]){const g=statue.clone(true);g.position.set(x,1,-32);g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});scene.add(g);block(x,-32,2,1,2,trim);}
 // Round 90 (hunter-figure: aiimageto3d GLB, stand-in): the LAST of the 8
 // aiimageto3d GLBs — a hero statue on the plaza's north axis at (0, -40),
 // on a 2.4x1.2x2.4 stone plinth, facing +z toward the player's approach
 // from spawn. Figure is 1.88 m in GLB space, scaled to 3.6 m tall (heroic
 // next to the 4 m angels, not a giant). STATIC — never the rigged hero.
 // +1 draw call; plinth collider blocks player/car (road already blocked
 // by the fountain at (0, -32); car passes around both at |x|>2). On load
 // failure the plaza stays as it was (warn only, no fallback existed).
 block(0,-40,2.4,1.2,2.4,trim);
 try {
  const hg = await new GLTFLoader().loadAsync(hunterGlbUrl);
  let hm = null;
  hg.scene.traverse(o => { if (!hm && o.isMesh) hm = o; });
  if (!hm) throw new Error('no mesh in hunter-figure GLB');
  const hgeo = hm.geometry.clone();
  hgeo.computeBoundingBox();
  const hbb = hgeo.boundingBox, hsize = new T.Vector3(); hbb.getSize(hsize);
  const hc = new T.Vector3(); hbb.getCenter(hc);
  hgeo.translate(-hc.x, -hbb.min.y, -hc.z);
  hgeo.scale(3.6 / hsize.y, 3.6 / hsize.y, 3.6 / hsize.y);
  const hunter = new T.Mesh(hgeo, hm.material);
  hunter.castShadow = true; hunter.receiveShadow = true;
  hunter.position.set(0, 1.2, -40);
  hunter.name = 'HunterStatue';
  scene.add(hunter);
 } catch (e) { console.warn('[world] hunter-figure failed, no hero statue:', e?.message || e); }
 // Round 92 (TRELLIS demons, decimated ~28-31k verts, -noq): blind-judge
 // verdict — BRUTE WINS, base + boss dropped. The brute's curved horns and
 // bulk read clearly as a demon at 5 m in night light; base was a black
 // blob, boss thin and weak. All three are STATIC (no skeleton/clips), so
 // none can be a clip-driven enemy — the brute stays as a plaza effigy on
 // a low plinth (collider), facing +z toward the player's approach, with
 // ember eyes like every demon. +1 draw call. Loser GLBs kept on disk in
 // free-glb-tests/ only, NOT in assets/.
 block(0, -20, 1.4, 0.3, 1.4, trim);
 try {
  const dg = await new GLTFLoader().loadAsync(trellisBruteGlbUrl);
  let dm = null;
  dg.scene.traverse(o => { if (!dm && o.isMesh) dm = o; });
  if (!dm) throw new Error('no mesh in trellis brute');
  const dgeo = dm.geometry.clone();
  dgeo.computeBoundingBox();
  const dbb = dgeo.boundingBox, dsize = new T.Vector3(); dbb.getSize(dsize);
  const dc = new T.Vector3(); dbb.getCenter(dc);
  dgeo.translate(-dc.x, -dbb.min.y, -dc.z);
  dgeo.scale(2.2 / dsize.y, 2.2 / dsize.y, 2.2 / dsize.y);
  // Round 95: demon-skin webp on the effigy + de-metalize (TRELLIS bakes
  // metallic 1.0, which is why r94's TRELLIS items read near-black at
  // night — scalar metalness .05 multiplies the baked map down).
  const dSkin = await textureLoader.loadAsync(demonSkinUrl);
  dSkin.colorSpace = T.SRGBColorSpace; dSkin.anisotropy = 4;
  const dMat = dm.material.clone();
  dMat.map = dSkin; dMat.metalness = .05; dMat.roughness = .8; dMat.needsUpdate = true;
  const demon = new T.Mesh(dgeo, dMat);
  demon.castShadow = true; demon.receiveShadow = true;
  demon.position.set(0, 0.3, -20);
  demon.name = 'TrellisDemonBrute';
  demon.add(demonEyes(.09, 1.85, .16));
  scene.add(demon);
 } catch (e) { console.warn('[world] TrellisDemonBrute failed, effigy skipped:', e?.message || e); }
 // Round 93 (TRELLIS props, decimated ~7-28k verts, -noq): blind-judge
 // verdict at 5 m — FACADE WINS BIG (twin spires + rose window + door read
 // as a real gothic front), GARGOYLE WINS (crouched stone beast reads
 // clearly), TOMBSTONE WINS (carved arched slab reads as a real grave
 // marker). CHANDELIER DROPPED (reads dark/small, no interior to hang it
 // in); WEEPING ANGEL DROPPED (reads as a blank grey monolith, not an
 // angel). Loser GLBs kept on disk in free-glb-tests/ only, NOT in assets/.
 // Facade: hero cathedral front at z=-41.5, 0.5 m proud of the procedural
 // face (z=-42, block(0,-47,23,15,10)), 12 m tall, hunter statue in front.
 // Gargoyles flank it on low plinths (colliders). Tombstones: InstancedMesh
 // x6 scattered in the cemetery like the gravestones. +4 draw calls.
 try {
  const fg = await new GLTFLoader().loadAsync(trellisFacadeGlbUrl);
  let fm = null;
  fg.scene.traverse(o => { if (!fm && o.isMesh) fm = o; });
  if (!fm) throw new Error('no mesh in trellis facade');
  const fgeo = fm.geometry.clone();
  fgeo.computeBoundingBox();
  const fbb = fgeo.boundingBox, fsize = new T.Vector3(); fbb.getSize(fsize);
  const fc = new T.Vector3(); fbb.getCenter(fc);
  fgeo.translate(-fc.x, -fbb.min.y, -fc.z);
  fgeo.scale(12 / fsize.y, 12 / fsize.y, 12 / fsize.y);
  // City rebuild 13: de-metalize (TRELLIS bakes metallic 1.0 — the r95
  // brute got the same fix; the facade read near-black at night).
  const fMat = fm.material.clone();
  fMat.metalness = .05; fMat.roughness = .85; fMat.needsUpdate = true;
  const facade = new T.Mesh(fgeo, fMat);
  facade.castShadow = true; facade.receiveShadow = true;
  facade.position.set(0, 0, -41.5);
  facade.name = 'TrellisCathedralFacade';
  scene.add(facade);
  // Step 57 (Fable verdict 4b): the cathedral front had NO collider of its
  // own — the GLB (trellis-cathedral-facade-dec.glb, 0.45 x 1.00 x 0.21
  // raw, scaled to 12 m tall) spans 5.4 m wide and 2.52 m deep, centred at
  // z=-41.5, so its face stood 1.76 m proud of the block face (z=-42)
  // with nothing solid behind it: enemies stopped 0.8 m visually inside
  // the facade. This collider covers ONLY the proud part (z -42..-40.24)
  // and abuts the main block face exactly — the embedded part is already
  // covered by block(0,-47,23,15,10), and overlapping the two would
  // rebuild the seam trap the flank fix just removed.
  colliders.push({ x: 0, z: -41.12, w: 2.7, d: 0.88 });
 } catch (e) { console.warn('[world] TrellisFacade failed, front skipped:', e?.message || e); }
 try {
  const gg = await new GLTFLoader().loadAsync(trellisGargoyleGlbUrl);
  let gm = null;
  gg.scene.traverse(o => { if (!gm && o.isMesh) gm = o; });
  if (!gm) throw new Error('no mesh in trellis gargoyle');
  const ggeo = gm.geometry.clone();
  ggeo.computeBoundingBox();
  const gbb = ggeo.boundingBox, gsize = new T.Vector3(); gbb.getSize(gsize);
  const gc = new T.Vector3(); gbb.getCenter(gc);
  ggeo.translate(-gc.x, -gbb.min.y, -gc.z);
  ggeo.scale(1.6 / gsize.y, 1.6 / gsize.y, 1.6 / gsize.y);
  for (const gx of [-5.5, 5.5]) {
   block(gx, -41, 1.2, 0.5, 1.2, trim);
   const garg = new T.Mesh(ggeo, gm.material);
   garg.castShadow = true; garg.receiveShadow = true;
   garg.position.set(gx, 0.5, -41);
   garg.name = 'TrellisGargoyle';
   scene.add(garg);
  }
 } catch (e) { console.warn('[world] TrellisGargoyle failed, gargoyles skipped:', e?.message || e); }
 try {
  const tg = await new GLTFLoader().loadAsync(trellisTombstoneGlbUrl);
  let tm = null;
  tg.scene.traverse(o => { if (!tm && o.isMesh) tm = o; });
  if (!tm) throw new Error('no mesh in trellis tombstone');
  const tgeo = tm.geometry.clone();
  tgeo.computeBoundingBox();
  const tbb = tgeo.boundingBox, tsize = new T.Vector3(); tbb.getSize(tsize);
  const tc = new T.Vector3(); tbb.getCenter(tc);
  tgeo.translate(-tc.x, -tbb.min.y, -tc.z);
  tgeo.scale(1.2 / tsize.y, 1.2 / tsize.y, 1.2 / tsize.y);
  const tombs = new T.InstancedMesh(tgeo, tm.material, 6);
  tombs.castShadow = true; tombs.receiveShadow = true;
  let tseed = 93;
  const trand = () => (tseed = (tseed * 16807) % 2147483647) / 2147483647;
  const tm4 = new T.Matrix4(), tp = new T.Vector3(), tq = new T.Quaternion(), te = new T.Euler(), ts = new T.Vector3();
  for (let i = 0; i < 6; i++) {
   te.set((trand() - .5) * .12, (trand() - .5) * .6, (trand() - .5) * .12);
   tq.setFromEuler(te);
   tp.set(-48 - trand() * 18, 0, (trand() * 2 - 1) * 28);
   ts.setScalar(.9 + trand() * .3);
   tm4.compose(tp, tq, ts);
   tombs.setMatrixAt(i, tm4);
  }
  tombs.name = 'TrellisTombstones';
  scene.add(tombs);
 } catch (e) { console.warn('[world] TrellisTombstone failed, no tombstones:', e?.message || e); }
 // Cathedral square floor (round 77 T10): DISABLED for draw-call budget — the
 // pad cost 4 calls over the ≤612 gate (perf r48 616). The cathedral stone set
 // stays in src/pbr-textures.js for when budget frees up; the plaza keeps the
 // graveyard earth + statues as before.
 // The statues stand at the cathedral square — one of the new wide lights sits
 // there (sideA covers the -32 z plaza), so the square is no longer emissive-only.
 // Night sky: gradient dome, moon disc with halo and a star field replace
 // the pure black backdrop (embers stay). Vertex-color gradient + basic
 // materials — no custom shader programs, so SwiftShader compile stays cheap.
 // Gated behind ?nosky for the load-cost bisect.
 if (!location.search.includes('nosky')) {
  {const skyGeo=new T.SphereGeometry(240,24,12),pos=skyGeo.attributes.position,cols=new Float32Array(pos.count*3),top=new T.Color(.012,.014,.05),hor=new T.Color(.10,.06,.10),c=new T.Color();
   for(let i=0;i<pos.count;i++){const h=pos.getY(i)/240;// wide smoothstep blend: no hard band where horizon meets zenith
    c.copy(hor).lerp(top,T.MathUtils.smoothstep(h,-.12,.85));cols[i*3]=c.r;cols[i*3+1]=c.g;cols[i*3+2]=c.b;}
   skyGeo.setAttribute('color',new T.BufferAttribute(cols,3));
   // Step 44b: keep the base gradient + per-vertex h so syncWorldSkyDome()
   // (called per frame from city sync) can blend the horizon band toward
   // the shared fogHorizon; above h=0.10 the base stays byte-identical.
   _worldSkyGeo=skyGeo;_worldSkyBase=cols.slice();_worldSkyH=new Float32Array(pos.count);
   for(let i=0;i<pos.count;i++)_worldSkyH[i]=pos.getY(i)/240;
   syncWorldSkyDome();
   scene.add(new T.Mesh(skyGeo,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide,fog:false,depthWrite:false})));}
  // Moon sits high in the frame so the disc and halo clear the top edge at the
  // default play pitch (it was slightly clipped); halo scale kept proportional.
  // Held near the horizon line rather than overhead: the camera's default pitch
  // barely rises above the cathedral roofline, so a moon at y=142 is only in
  // view while the player deliberately looks up. At y~70 it sits in the visible
  // band between the rooftops and the top of frame.
  const moonPos=new T.Vector3(-90,70,-160);
  const moon=new T.Mesh(new T.CircleGeometry(9,32),new T.MeshBasicMaterial({color:0xdfe6ef,fog:false}));
  moon.position.copy(moonPos);moon.lookAt(0,0,0);scene.add(moon);
  // Soft halo: a radial-gradient sprite (canvas texture, no extra shader
  // programs) instead of a flat translucent disk — glow fades out gradually.
  const hc=document.createElement('canvas');hc.width=hc.height=128;const hctx=hc.getContext('2d');
  const gr=hctx.createRadialGradient(64,64,6,64,64,64);
  gr.addColorStop(0,'rgba(215,226,245,.9)');gr.addColorStop(.22,'rgba(165,180,215,.42)');gr.addColorStop(.55,'rgba(125,140,180,.14)');gr.addColorStop(1,'rgba(105,120,165,0)');
  hctx.fillStyle=gr;hctx.fillRect(0,0,128,128);
  const halo=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(hc),fog:false,transparent:true,depthWrite:false}));
  halo.scale.set(50,50,1);halo.position.copy(moonPos);scene.add(halo);
  {const n=420,pos=new Float32Array(n*3);for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,e=Math.acos(1-Math.random()*.85),r=225;pos[i*3]=r*Math.sin(e)*Math.cos(a);pos[i*3+1]=r*Math.cos(e);pos[i*3+2]=r*Math.sin(e)*Math.sin(a);}
   const sg=new T.BufferGeometry();sg.setAttribute('position',new T.BufferAttribute(pos,3));
   const stars=new T.Points(sg,new T.PointsMaterial({color:0xcdd6e4,size:.9,fog:false,transparent:true,opacity:.85}));stars.name='paretoStars';scene.add(stars);}
 }
 // ===== Round 44 T2: the West Cemetery district =====
 // A second playable district west of the gothic row (x < -40): an iron gate
 // on the central lane, gravestones, two mausoleums, dead trees and a field of
 // cold teal wisps. Static pieces merge per material (one draw call each) and
 // no new lights are added — the light budget stays full; the gate lanterns
 // are emissive boxes only. Fence colliders are two short returns flanking the
 // gate, never a long wall: demons have no pathfinding and would pile against
 // a full fence instead of pouring through the gate lane.
 {
  const cryptStone=mat(0x2b2933,.05,.82),cryptIron=mat(0x181a21,.7,.38),bark=mat(0x241d19,0,.9);
  const cryptGeos=[],ironGeos=[],barkGeos=[];
  // dead-grass ground over the west band, just above the detail-multiply plane
  const lawn=new T.Mesh(new T.PlaneGeometry(36,148),new T.MeshStandardMaterial({color:0x1c211a,roughness:.95,metalness:0}));
  lawn.rotation.x=-Math.PI/2;lawn.position.set(-56,.045,0);lawn.receiveShadow=true;scene.add(lawn);
  // gate: two pillars + lintel on the central lane at x=-40, opening |z|<7
  for(const gz of [-7.8,7.8]){
   cryptGeos.push(new T.BoxGeometry(1.7,5.4,1.7).translate(-40,2.7,gz));
   colliders.push({x:-40,z:gz,w:.85,d:.85});
  }
  cryptGeos.push(new T.BoxGeometry(1.9,1.1,17.5).translate(-40,5.9,0));
  // teal lantern boxes on the pillar faces (emissive only — no new lights)
  const lanternMat=new T.MeshStandardMaterial({color:0x0d1a1c,emissive:0x7fe8d8,emissiveIntensity:1.6});
  for(const gz of [-6.9,6.9]) box(scene,lanternMat,-40,4.5,gz,.5,.5,.3);
  // Round 88 (iron-fence: aiimageto3d GLB, stand-in): the two procedural
  // returns are replaced by real fence panels — one InstancedMesh, 2 panels
  // per span (panel 1.9 m wide, scaled to 3.0 m, 1.74 m tall), rotated so
  // the length runs along Z. Same spans as before (z 8.6→14, both sides),
  // same colliders; the gate lane |z|<7 stays open — demons still pour
  // through, no long wall. On load failure the procedural bars return.
  let fenceDone = false;
  try {
   const fg = await new GLTFLoader().loadAsync(fenceGlbUrl);
   let fm = null;
   fg.scene.traverse(o => { if (!fm && o.isMesh) fm = o; });
   if (!fm) throw new Error('no mesh in fence GLB');
   const fgeo = fm.geometry.clone();
   fgeo.computeBoundingBox();
   const fbb = fgeo.boundingBox, fsize = new T.Vector3(); fbb.getSize(fsize);
   const fc = new T.Vector3(); fbb.getCenter(fc);
   fgeo.translate(-fc.x, -fbb.min.y, -fc.z);
   const fk = 3.0 / fsize.x;
   fgeo.scale(fk, fk, fk);
   fgeo.rotateY(Math.PI / 2); // length along Z
   const fence = new T.InstancedMesh(fgeo, fm.material, 4);
   fence.castShadow = true; fence.receiveShadow = true;
   const fm4 = new T.Matrix4(), fp = new T.Vector3(), fq = new T.Quaternion(), fs = new T.Vector3(1, 1, 1);
   [[-40, 10], [-40, 13], [-40, -10], [-40, -13]].forEach(([fx, fz], i) => {
    fp.set(fx, 0, fz); fm4.compose(fp, fq, fs); fence.setMatrixAt(i, fm4);
   });
   scene.add(fence);
   fenceDone = true;
  } catch (e) { console.warn('[world] iron-fence failed, procedural bars kept:', e?.message || e); }
  for(const side of [1,-1]){
   if (!fenceDone) {
    for(let z=8.6;z<=14;z+=.55) ironGeos.push(new T.BoxGeometry(.09,3.1,.09).translate(-40,1.55,side*z));
    for(const y of [1,2.4]) ironGeos.push(new T.BoxGeometry(.12,.12,5.8).translate(-40,y,side*11.3));
   }
   colliders.push({x:-40,z:side*11.3,w:.35,d:2.7});
  }
  // deterministic scatter so every boot of the city builds the same graveyard
  let seeded=7;const rand=()=>(seeded=(seeded*16807)%2147483647)/2147483647;
  for(let i=0;i<40;i++){
   const gx=-46-rand()*24,gz=(rand()*2-1)*34;
   if(Math.abs(gz)<9) continue; // keep the gate lane clear
   const slab=new T.BoxGeometry(.95,1.15+rand()*.4,.16);
   slab.rotateY((rand()-.5)*.8);slab.rotateZ((rand()-.5)*.16);slab.translate(gx,.62,gz);
   const cap=new T.CylinderGeometry(.42,.42,.16,10);cap.rotateX(Math.PI/2);
   cap.rotateY((rand()-.5)*.8);cap.translate(gx,1.22+rand()*.4,gz);
   cryptGeos.push(slab,cap);
  }
  // two mausoleums with real colliders (the only blockers off the gate lane)
  for(const [mx,mz,ry] of [[-57,-19,.3],[-63,17,-.2]]){
   const body=new T.BoxGeometry(6,3.6,5);body.rotateY(ry);body.translate(mx,1.8,mz);
   const roof=new T.ConeGeometry(4.4,2.1,4);roof.rotateY(Math.PI/4+ry);roof.translate(mx,4.65,mz);
   const door=new T.BoxGeometry(1.6,2.2,.3);door.rotateY(ry);door.translate(mx+Math.sin(ry)*2.6,1.1,mz+Math.cos(ry)*2.6);
   cryptGeos.push(body,roof);ironGeos.push(door);
   colliders.push({x:mx,z:mz,w:3,d:2.5});
  }
  // dead trees: leaning trunks with bare limbs
  for(let i=0;i<8;i++){
   const tx=-44-rand()*26,tz=(rand()*2-1)*36;
   if(Math.abs(tz)<10) continue;
   const h=3.2+rand()*2.4;
   const trunk=new T.CylinderGeometry(.14,.3,h,6);trunk.rotateZ((rand()-.5)*.3);trunk.translate(tx,h/2,tz);
   barkGeos.push(trunk);
   for(let b=0;b<3;b++){
    const limb=new T.CylinderGeometry(.05,.11,1.1+rand()*1.2,5);
    limb.rotateZ(.7+rand()*.9);limb.rotateY(rand()*Math.PI*2);
    limb.translate(tx+(rand()-.5)*.5,h*(.55+rand()*.3),tz+(rand()-.5)*.5);
    barkGeos.push(limb);
   }
  }
  // Round 89 (broken-column + coffin: aiimageto3d GLBs, stand-ins): the
  // cemetery gets real ruins and coffins — a ruined colonnade (4 standing
  // columns at varied break heights + 1 fallen) and 5 coffins at varied
  // rotations, one tilted ajar. Two InstancedMeshes (+2 draw calls); no
  // colliders, like the gravestones. On load failure the cemetery stays
  // as it was (no procedural fallback — none existed).
  try {
   const cg = await new GLTFLoader().loadAsync(columnGlbUrl);
   let cm = null;
   cg.scene.traverse(o => { if (!cm && o.isMesh) cm = o; });
   if (!cm) throw new Error('no mesh in broken-column GLB');
   const cgeo = cm.geometry.clone();
   cgeo.computeBoundingBox();
   const cbb = cgeo.boundingBox, csize = new T.Vector3(); cbb.getSize(csize);
   const cc = new T.Vector3(); cbb.getCenter(cc);
   cgeo.translate(-cc.x, -cbb.min.y, -cc.z);
   const cols = new T.InstancedMesh(cgeo, cm.material, 5);
   cols.castShadow = true; cols.receiveShadow = true;
   const cm4 = new T.Matrix4(), cp = new T.Vector3(), cq = new T.Quaternion(), cs = new T.Vector3(), ce = new T.Euler();
   // standing: [x, z, height, tiltZ, rotY] — varied break heights, slight lean
   [[-48, 24, 2.6, .05, .4], [-52, -14, 1.8, -.04, 1.9], [-60, 28, 3.1, .07, 2.6], [-66, -6, 2.2, -.03, .9]].forEach(([cx, cz, ch, tilt, ry], i) => {
    const k = ch / csize.y;
    ce.set(0, ry, tilt); cq.setFromEuler(ce);
    cp.set(cx, 0, cz); cs.set(k, k, k); cm4.compose(cp, cq, cs); cols.setMatrixAt(i, cm4);
   });
   // fallen: lying along X, slight angle, resting on its side
   const fk = 2.4 / csize.y;
   ce.set(0, .35, Math.PI / 2 - .06); cq.setFromEuler(ce);
   cp.set(-56, .26 * fk, 2); cs.set(fk, fk, fk); cm4.compose(cp, cq, cs); cols.setMatrixAt(4, cm4);
   scene.add(cols);
  } catch (e) { console.warn('[world] broken-column failed, no ruins:', e?.message || e); }
  try {
   const kg = await new GLTFLoader().loadAsync(coffinGlbUrl);
   let km = null;
   kg.scene.traverse(o => { if (!km && o.isMesh) km = o; });
   if (!km) throw new Error('no mesh in coffin GLB');
   const kgeo = km.geometry.clone();
   kgeo.computeBoundingBox();
   const kbb = kgeo.boundingBox;
   const kc = new T.Vector3(); kbb.getCenter(kc);
   kgeo.translate(-kc.x, -kbb.min.y, -kc.z);
   const coffins = new T.InstancedMesh(kgeo, km.material, 5);
   coffins.castShadow = true; coffins.receiveShadow = true;
   const km4 = new T.Matrix4(), kp = new T.Vector3(), kq = new T.Quaternion(), ks = new T.Vector3(1, 1, 1), ke = new T.Euler();
   // [x, z, rotY, tiltX, y] — one tilted ajar (index 3)
   [[-47, -24, .3, 0, 0], [-53, 12, 1.4, 0, 0], [-58, -28, 2.5, 0, 0], [-64, 4, .8, .12, .06], [-68, -20, 2.0, 0, 0]].forEach(([kx, kz, ry, tx, ky], i) => {
    ke.set(tx, ry, 0); kq.setFromEuler(ke);
    kp.set(kx, ky, kz); km4.compose(kp, kq, ks); coffins.setMatrixAt(i, km4);
   });
   scene.add(coffins);
  } catch (e) { console.warn('[world] coffin failed, no coffins:', e?.message || e); }
  const merge=(list,material)=>{if(!list.length)return null;const m=new T.Mesh(mergeGeometries(list.map(g=>g.index?g.toNonIndexed():g)),material);m.castShadow=m.receiveShadow=true;return m;};
  for (const m of [merge(cryptGeos,cryptStone),merge(ironGeos,cryptIron),merge(barkGeos,bark)]) if (m) scene.add(m);
  // cold teal wisps drifting over the graves — the cemetery's answer to the
  // warm embers downtown; confined to the west band
  const WISPS=140,wispPos=new Float32Array(WISPS*3),wispSeed=new Float32Array(WISPS);
  for(let i=0;i<WISPS;i++){wispPos[i*3]=-41-Math.random()*32;wispPos[i*3+1]=Math.random()*5+.2;wispPos[i*3+2]=(Math.random()-.5)*76;wispSeed[i]=Math.random()*100;}
  const wispGeo=new T.BufferGeometry();wispGeo.setAttribute('position',new T.BufferAttribute(wispPos,3));
  const wispTex=(()=>{const c=document.createElement('canvas');c.width=c.height=32;const g=c.getContext('2d'),gr=g.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,'rgba(170,255,240,1)');gr.addColorStop(.4,'rgba(90,220,205,.5)');gr.addColorStop(1,'rgba(60,190,180,0)');g.fillStyle=gr;g.fillRect(0,0,32,32);return new T.CanvasTexture(c);})();
  const wisps=new T.Points(wispGeo,new T.PointsMaterial({map:wispTex,size:.3,transparent:true,opacity:.75,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:true}));
  wisps.userData.tick=(t,dt)=>{const q=wisps.geometry.attributes.position;for(let i=0;i<WISPS;i++){const sd=wispSeed[i];q.array[i*3+1]+=dt*(.12+(sd%1)*.22);q.array[i*3]+=Math.sin(t*.35+sd)*dt*.18;q.array[i*3+2]+=Math.cos(t*.28+sd*1.3)*dt*.18;if(q.array[i*3+1]>5.4)q.array[i*3+1]=.2;if(q.array[i*3]>-40)q.array[i*3]=-73;}q.needsUpdate=true;};
  wisps.name='paretoWisps';scene.add(wisps);scene.userData.wisps=wisps;
 }
 scene.updateMatrixWorld(true);
 const batches=new Map();
 scene.traverse(o=>{if(o.isMesh&&[...facades,stone,trim,roof,windows,warmWin,coolWin,warmDoor,recess,smokeMat].includes(o.material)){const list=batches.get(o.material)||[];list.push(o);batches.set(o.material,list);}});
 for(const [material,meshes] of batches){const geometries=meshes.map(o=>{const g=o.geometry.clone().applyMatrix4(o.matrixWorld);return g.index?g.toNonIndexed():g;});const merged=new T.Mesh(mergeGeometries(geometries),material);merged.castShadow=material!==smokeMat;merged.receiveShadow=true;for(const mesh of meshes)mesh.removeFromParent();scene.add(merged);geometries.forEach(g=>g.dispose());}
 // Step 49 perf: merge the remaining mat()-built primitive boxes/spheres/
 // cones per cached material (same proven pattern as the batch pass above).
 // Guards: primitive geometry only (GLB characters/props are BufferGeometry
 // and untouched), visible only, never under a character root — actor()
 // uses mat() for demon bones + pistol/sword, and the hero is built BEFORE
 // makeWorld, so those meshes must stay separate animated meshes. Removed
 // meshes stay raycastable ghosts in world.occluders (matrixWorld frozen at
 // build), exactly as the existing pass already relies on. Boxes are 12 tris
 // each, so losing per-box frustum culling costs ~nothing in triangles.
 const actorRoots=new Set(['Dante','civilian','horned-demon']);
 const underActor=o=>{let t=o;while(t.parent&&!t.parent.isScene)t=t.parent;return actorRoots.has(t.name);};
 const matBatches=new Map();
 scene.traverse(o=>{if(!o.isMesh||!o.visible||underActor(o))return;if(!matSet.has(o.material)||o.geometry.type==='BufferGeometry')return;const list=matBatches.get(o.material)||[];list.push(o);matBatches.set(o.material,list);});
 for(const [material,meshes] of matBatches){const geometries=meshes.map(o=>{const g=o.geometry.clone().applyMatrix4(o.matrixWorld);return g.index?g.toNonIndexed():g;});const merged=new T.Mesh(mergeGeometries(geometries),material);merged.castShadow=true;merged.receiveShadow=true;for(const mesh of meshes)mesh.removeFromParent();scene.add(merged);geometries.forEach(g=>g.dispose());}
 // Safe-circle boundary: a continuous energy wall — the glow is a small
 // shader (horizontal energy bands + ground-edge rim, no vertical streaks, so
 // from inside it reads as a wall all around you, not columns) plus a bright
 // ground rim so the shrinking edge reads in the world. Two draw calls total.
 const makeZoneMat=(seed,density,alpha)=>new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,fog:false,
  uniforms:{uTime:{value:0},uColor:{value:new T.Color(0xe72b58)},uSeed:{value:seed},uDensity:{value:density},uAlpha:{value:alpha}},
  vertexShader:`varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying float vNdcX;
   void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=-mv.xyz;gl_Position=projectionMatrix*mv;vNdcX=gl_Position.x/gl_Position.w;}`,
  fragmentShader:`uniform float uTime;uniform vec3 uColor;uniform float uSeed;uniform float uDensity;uniform float uAlpha;
   varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying float vNdcX;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
   float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<3;i++){v+=a*noise(p);p*=2.1;a*=0.5;}return v;}
   void main(){
    // T1: grazing-angle fade — where the wall passes edge-on to the camera the
    // surface compresses into a bright vertical stripe (the "cream column");
    // fading alpha by |cos| between view and normal removes it while the
    // face-on wall keeps its full glow.
    float facing=abs(dot(normalize(vN),normalize(vV)));
    // T1 (pass 21): gradual recession into the silhouette — a two-stage curve
    // (soft rise, then a gentle secondary dim) instead of one narrow
    // smoothstep, so the wall fades out over a wide band instead of vanishing
    // right at the tangent. facing→0 still reaches 0, so the near-section
    // (edge-on column) behavior is unchanged.
    float ef=smoothstep(0.0,0.50,facing);
    float edgeFade=ef*(0.35+0.65*ef);
    // T2: layered fog — two fbm banks drifting at different speeds act as a
    // cheap volume; per-shell seed/density decorrelate the concentric layers.
    float rise=vUv.y*2.2-uTime*0.35;
    float fog1=fbm(vec2(vUv.x*7.0+uSeed,rise));
    float fog2=fbm(vec2(vUv.x*15.0+40.0+uSeed,vUv.y*3.5-uTime*0.9));
    float volume=fog1*0.72+fog2*0.28;
    volume=pow(smoothstep(0.28,0.95,volume),1.4)*uDensity;
    float h=1.0-vUv.y;
    float base=smoothstep(0.0,0.42,h);
    float rim=smoothstep(0.12,0.0,h)*0.85;
    float glow=base*(0.35+0.75*volume);
    // Muse (pass 21, direct takeover): screen-edge fade — the wall segments at
// the left/right edges of the frame compress into tall bright vertical
// stripes (the "cream column") because the oblique view foreshortens their
// horizontal extent but not their vertical extent. Fade alpha toward the
// screen edges (NDC x) so the wall reads as a band ahead, not columns at
// the sides. The wall ahead keeps its full glow; the ground rim mesh is
// unaffected, so the boundary stays marked.
float screenFade=1.0-smoothstep(0.30,0.65,abs(vNdcX));
float a=(glow*0.5+rim)*uAlpha*edgeFade*screenFade;
    // keep the color in range: the old term overflowed to clipped pale pink
    vec3 col=uColor*(0.55+volume*0.55+rim*0.6);
    gl_FragColor=vec4(col,a);
   }`});
 const zoneMat=makeZoneMat(0,1,0.62);
 const zoneMatInner=makeZoneMat(37.3,0.75,0.4);
 const zoneMatThird=makeZoneMat(71.7,0.6,0.3);
 const zone=new T.Mesh(new T.CylinderGeometry(1,1,5,96,1,true),zoneMat);
 zone.position.y=2.5;zone.userData.zoneMat=zoneMat;scene.add(zone);
 // T2: inner concentric shell — its parallax against the outer surface is what
 // makes the wall read as energy with depth instead of flat surface noise.
 const zoneInner=new T.Mesh(new T.CylinderGeometry(.93,.93,5,96,1,true),zoneMatInner);
 zoneInner.position.y=2.5;zone.userData.zoneInner=zoneInner;scene.add(zoneInner);
 // T2 (pass 21): third concentric shell — three drifting fog surfaces give
 // real parallax when the camera rotates, not just when the player translates.
 const zoneThird=new T.Mesh(new T.CylinderGeometry(.86,.86,5,96,1,true),zoneMatThird);
 zoneThird.position.y=2.5;zone.userData.zoneThird=zoneThird;scene.add(zoneThird);
 const zoneRim=new T.Mesh(new T.CylinderGeometry(1.004,1.004,.5,96,1,true),new T.MeshBasicMaterial({color:0xff5a7a,transparent:true,opacity:.5,side:T.DoubleSide,depthWrite:false}));
 zoneRim.position.y=.25;scene.add(zoneRim);
 // pareto mobile tier: hide decorative layers (zone outer shell+rim, lamp glow
 // sprites, moon+halo, sky dome stay). Counted: detail 1 + puddle 1 + embers 1
 // + wisps 1 + stars 1 + rose halos 2 + zone inner/third shells 2 = 9 draws.
 registerMobileTierHandler(on => { scene.traverse(o => { if (o.name && o.name.startsWith('pareto')) o.visible = !on; }); zoneInner.visible = !on; zoneThird.visible = !on; });
 zone.userData.rim=zoneRim;
 // Step 57 (Fable verdict 4): walkability + capped depenetration.
 // isWalkable answers "can a circle of radius r stand at (x,z)" — the
 // spawn validator and the deep-relocate below both read it. A point is
 // walkable when it is inside the map bounds and outside every collider
 // (with its own radius as margin).
 function isWalkable(x,z,r){if(Math.abs(x)>73-r||Math.abs(z)>73-r)return false;for(const b of colliders){if(Math.abs(x-b.x)<b.w+r&&Math.abs(z-b.z)<b.d+r)return false;}return true;}
 // Nearest walkable point to (x,z): expanding rings (0.5 m steps, 12
 // angles), first hit wins. null when nothing walkable is within maxR.
 function findValidSpot(x,z,r,maxR=15){for(let rad=.5;rad<=maxR;rad+=.5){for(let k=0;k<12;k++){const a=k/12*2*Math.PI,tx=x+Math.cos(a)*rad,tz=z+Math.sin(a)*rad;if(isWalkable(tx,tz,r))return{x:tx,z:tz};}}return null;}
 // Step 58 (Fable verdict 4a, strengthened): line-of-sight test — does the
 // 2D segment from (x1,z1) to (x2,z2) cross any solid? The view's blocked()
 // (main.js) raycasts the same geometry in 3D; this is its headless twin
 // over the collider AABBs (the solids that stop movement and shots) — a
 // slab test per box, an endpoint inside a box counts as blocked. It reads
 // the same colliders array as isWalkable, so anything Deploy adds (the
 // fountain, city.js:142) is seen here too. Conservative by design: a low
 // prop reads as blocking even if a 1.4 m ray would clear it — the spawn
 // retry has a walkable fallback, and the watchdog's 30 s no-damage
 // condition guards the false positive. Used by the LOS-preferring spawn
 // retry and the Fable watchdog.
 function hasLineOfSight(x1,z1,x2,z2){const dx=x2-x1,dz=z2-z1;for(const b of colliders){let tmin=0,tmax=1;if(Math.abs(dx)<1e-9){if(x1<b.x-b.w||x1>b.x+b.w)continue;}else{let t1=(b.x-b.w-x1)/dx,t2=(b.x+b.w-x1)/dx;if(t1>t2){const t=t1;t1=t2;t2=t;}tmin=Math.max(tmin,t1);tmax=Math.min(tmax,t2);if(tmin>tmax)continue;}if(Math.abs(dz)<1e-9){if(z1<b.z-b.d||z1>b.z+b.d)continue;}else{let t1=(b.z-b.d-z1)/dz,t2=(b.z+b.d-z1)/dz;if(t1>t2){const t=t1;t1=t2;t2=t;}tmin=Math.max(tmin,t1);tmax=Math.min(tmax,t2);if(tmin>tmax)continue;}return false;}return true;}
 // Capped gradual depenetration, union-aware. The old collide() ejected
 // the full penetration in one call — a demon spawned at the centre of the
 // cathedral (11.5 m deep) popped 11.5 m in a single frame, which is the
 // "teleport" the soak photographed. The cap is dt-scaled (0.5 m + one
 // frame of the fastest mover, the 12 m/s car): legitimate wall contact
 // is never capped — the push always covers one frame of travel — while
 // a deep ejection becomes a slide over several frames.
 // The ejection is UNION-aware, not per-box minimum-translation. Two
 // abutting boxes (the cathedral facade collider shares the main block's
 // z=-42 face) push in OPPOSITE directions at their shared face, so a
 // per-box resolver oscillates there forever and any "opposing pushes"
 // trap check fires on a normal slide-out and teleports the entity —
 // both defects were caught by the step-57 probe. For each containing
 // box the resolver tries all four exits, shortest first, and takes the
 // first whose landing point is walkable (outside every collider); only
 // when all four exits are blocked (a true enclosure) does it fall back
 // to the shortest exit. An entity therefore always slides out through
 // a real boundary, never through a face that is interior to the union.
 // Step 60: the exit test uses r-1e-6, not r. Every exit landing sits
 // EXACTLY on its containing box's expanded boundary (distance w+r /
 // d+r), and IEEE-754 rounding makes isWalkable's strict < classify the
 // landing as inside (e.g. |-22.55+29| = 6.449999999999999 < 6+0.45 =
 // 6.45). The resolver therefore rejected the near exits and took the far
 // one — straight through the building (cycle 17: a hound pressed against
 // tenement(-29,-25)'s east face popped 7.1 m west through it). The 1e-6
 // epsilon (1 micron) admits only exact-boundary landings; a landing
 // genuinely inside another box by more than 1e-6 is still rejected, so
 // the seam behaviour (exits landing inside an abutting box) is unchanged.
 // isWalkable itself is untouched.
 // The relocate safety net fires only when the entity is still inside
 // AND barely moved this call — a genuine wedge, not a slide-out.
 // Step 61 (cycle-29 cathedral pop): a shallowly-penetrating entity must
 // never traverse its containing box. When the shortest exit is shorter
 // than the per-call cap, take it unconditionally — it lands on the
 // containing box's own boundary (walkable w.r.t. that box; the r-1e-6
 // test covers the ULP case), and any neighbouring collider blocking the
 // landing is resolved by the next loop iteration, bounded by the same cap.
 // Only a deeply-penetrating entity (shortest exit >= cap) searches for a
 // walkable exit. Without this, near exits blocked by neighbours (gargoyle
 // plinth, flanks) leave the far exit straight through the building as the
 // only walkable one, and the resolver slides the entity through the
 // building at 0.7 m per call.
 // Step 61 (2): a sub-micron boundary graze is not a stuck entity — do not
 // relocate it. (Without this, part 1 strands the entity exactly on the
 // plinth's expanded corner and the sweep call teleports it 0.5 m; see §7.)
 function collide(p,r,dt=1/60){p.x=T.MathUtils.clamp(p.x,-73+r,73-r);p.z=T.MathUtils.clamp(p.z,-73+r,73-r);const cap=.5+12*Math.max(0,dt);let tx=0,tz=0;for(let iter=0;iter<8;iter++){const b=colliders.find(b=>Math.abs(p.x-b.x)<b.w+r&&Math.abs(p.z-b.z)<b.d+r);if(!b)break;const exits=[{dx:(b.x-b.w-r)-p.x,dz:0},{dx:(b.x+b.w+r)-p.x,dz:0},{dx:0,dz:(b.z-b.d-r)-p.z},{dx:0,dz:(b.z+b.d+r)-p.z}].sort((a,c)=>Math.hypot(a.dx,a.dz)-Math.hypot(c.dx,c.dz));let e=Math.hypot(exits[0].dx,exits[0].dz)<cap?exits[0]:exits.find(e=>isWalkable(p.x+e.dx,p.z+e.dz,r-1e-6))||exits[0];const len=Math.hypot(e.dx,e.dz),rem=cap-Math.hypot(tx,tz);if(rem<=0)break;const k=Math.min(1,rem/len);p.x+=e.dx*k;p.z+=e.dz*k;tx+=e.dx*k;tz+=e.dz*k;if(k<1)break;}if(!isWalkable(p.x,p.z,r-1e-6)&&Math.hypot(tx,tz)<.02){const spot=findValidSpot(p.x,p.z,r,15);if(spot){p.x=spot.x;p.z=spot.z;}}}
 // Round 71 (T16 ambient life): stray demon + crows + relic, driven by one tick
 // in main.js's per-frame block; merged one-draw props keep the perf budget.
 const ambient = buildAmbient(scene, [lampA, lampB]);
 // Section/world: hero lamps exposed so city.js sync() can glide them to
 // the nearest lamp anchors (check 2) — light + glow box + halo sprite.
 const heroLamps = { a: { light: lampA, glow: glowA, sprite: spriteA }, b: { light: lampB, glow: glowB, sprite: spriteB } };
 return {colliders,occluders,collide,isWalkable,findValidSpot,hasLineOfSight,zone,embers,ambient,heroLamps};
}
export { vehicleMesh as car } from './vehicles.js';
