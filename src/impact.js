// Combat FEEL layer (section/combat) — hit feedback that reads instantly.
// Round 80 T6 base: material-aware impacts + persistent decals (one
// InstancedMesh ring, 64 slots, one draw call). Section/combat additions:
// flesh hits finally get a real burst (crimson ichor + gold core), kills get
// a fountain burst, and a pooled shockwave-ring + hit-flash layer makes every
// impact visible even when the enemy model itself is dark — the user's
// verdict was "enemies only take damage, nothing visible". All pools are
// pre-allocated and hidden when idle: zero extra draw calls at rest, at most
// 12 while impacts are live. No new assets, no lights, no post-processing.
//
// Wiring (main.js patch notes live in the section report — this file alone
// only changes what main.js ALREADY calls: surfaceImpact gets stronger
// sparks; fleshImpact / killBurst / the ring+flash pools need 3 hook lines).
import * as T from 'three';

const HOLE = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(8,8,10,.95)'); g.addColorStop(.45, 'rgba(14,12,14,.75)'); g.addColorStop(1, 'rgba(20,18,20,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new T.CanvasTexture(c);
})();

export function surfaceOf(obj) {
  let o = obj;
  while (o) {
    if (o.userData?.enemy !== undefined || o.userData?.civilianRoot) return 'flesh';
    if (o.userData?.prop !== undefined) return o.kind === 'barrel' || o.material?.metalness > .4 ? 'metal' : 'wood';
    o = o.parent;
  }
  const m = obj.material;
  if (!m) return 'stone';
  if (m.metalness !== undefined && m.metalness > .45) return 'metal';
  if (m.color) {
    const { r, g, b } = m.color;
    if (r > .3 && r > g * 1.4 && r > b * 1.6) return 'wood'; // warm brown crate/barrier tones
  }
  return 'stone';
}

const SPARK = { stone: 0xbfb6a8, metal: 0xffd27a, wood: 0x9a6a3a };
const CUE = { stone: 'impactStone', metal: 'impactMetal', wood: 'impactWood' };
// Flesh-hit palette: a hot gold-white core (the strike landing) + dark
// crimson ichor spray (the demon bleeding). Crits go full gold.
const CORE = new T.Color(0xffe9a8), ICHOR = new T.Color(0xc22030), ICHOR_DARK = new T.Color(0x6e0d18), GOLD = new T.Color(0xffc94d);

const CAP = 64;
let decals = null, head = 0;
const _m = new T.Matrix4(), _q = new T.Quaternion(), _up = new T.Vector3(0, 1, 0), _s = new T.Vector3();

export function makeDecalRing(scene) {
  decals = new T.InstancedMesh(new T.PlaneGeometry(.14, .14),
    new T.MeshBasicMaterial({ map: HOLE, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    CAP);
  decals.instanceMatrix.setUsage(T.DynamicDrawUsage);
  decals.frustumCulled = false;
  _s.set(1, 1, 1);
  for (let i = 0; i < CAP; i++) { _m.makeScale(0, 0, 0); decals.setMatrixAt(i, _m); } // hidden until used
  scene.add(decals);
  if (typeof window !== 'undefined') window.__decals = () => { let n = 0; for (let i = 0; i < CAP; i++) { decals.getMatrixAt(i, _m); if (_m.elements[0] !== 0) n++; } return n; }; // dev probe: live decal count
}

export function spawnDecal(point, normal) {
  if (!decals) return;
  _q.setFromUnitVectors(_up, normal);
  const j = .9 + Math.random() * .5;
  _s.set(j, j, 1);
  _m.compose(point.clone().addScaledVector(normal, .012), _q, _s);
  decals.setMatrixAt(head, _m);
  head = (head + 1) % CAP;
  decals.instanceMatrix.needsUpdate = true;
}

// Bullet hits a static surface: bigger, longer-lived coloured spark burst
// (was 5 sparks / .28s — too faint to read at 10 m), a dust puff, and a
// persistent bullet-hole decal. Same signature as before — live on merge.
export function surfaceImpact(point, normal, obj, particle, sound, dist) {
  const surf = surfaceOf(obj);
  if (surf !== 'flesh') {
    const col = new T.Color(SPARK[surf]);
    for (let i = 0; i < 10; i++) particle(point.clone().addScaledVector(normal, .04),
      normal.clone().multiplyScalar(2.5 + Math.random() * 3).add(new T.Vector3(Math.random() - .5, Math.random() * .8, Math.random() - .5).multiplyScalar(3.2)), .45, col);
    for (let i = 0; i < 3; i++) particle(point.clone().addScaledVector(normal, .06),
      new T.Vector3(Math.random() - .5, .3 + Math.random() * .5, Math.random() - .5).multiplyScalar(1.2), .7, new T.Color(0x8a8378));
    spawnDecal(point, normal);
    sound(CUE[surf], { dist });
  }
  return surf;
}

// Flesh hit — the gap the user felt: previously a flesh hit got only the
// 7 generic particles in main.js and a 0.15s hitmarker. Now: a bright core
// flash, a crimson ichor spray with a downward bias, and (crit) a gold
// burst. Visual only — main.js already plays sound('hit') in this branch.
export function fleshImpact(point, particle, opts = {}) {
  const crit = !!opts.crit;
  const coreN = crit ? 8 : 6, ichorN = crit ? 12 : 8;
  for (let i = 0; i < coreN; i++) particle(point.clone(),
    new T.Vector3(Math.random() - .5, Math.random() * .7, Math.random() - .5).multiplyScalar(6), .18, crit ? GOLD : CORE);
  for (let i = 0; i < ichorN; i++) particle(point.clone(),
    new T.Vector3(Math.random() - .5, Math.random() * .4 - .25, Math.random() - .5).multiplyScalar(4.5), .5, Math.random() < .5 ? ICHOR : ICHOR_DARK);
}

// Kill burst — a radial fountain of embers + ichor, bigger for the boss.
// Visual only; call it in the 'kill' effect branch next to the DEMON DOWN
// float so the kill reads in the world, not just in the HUD.
export function killBurst(point, particle, opts = {}) {
  const n = opts.boss ? 40 : 22;
  for (let i = 0; i < n; i++) particle(point.clone(),
    new T.Vector3(Math.random() - .5, .7 + Math.random() * 1.5, Math.random() - .5).multiplyScalar(opts.boss ? 10 : 7), .8,
    Math.random() < .6 ? GOLD : (Math.random() < .5 ? ICHOR : CORE));
}

// ---- Step 54 (Fable Q8): instanced telegraph-ring pool (mobile tier) ----
// main.js builds one telegraphGlow ring + one telegraphCore pad PER demon
// (2 draw calls each while winding up, 0 while hidden). The pool replaces
// every ring with ONE InstancedMesh: per-slot colour × opacity rides
// instanceColor (additive blending, so black = invisible), per-slot
// transform rides the instance matrix. The dark pad is NOT pooled — its
// look is an opacity-animated black disc, which instancing cannot express
// per instance; in the mobile tier the coordinator hides a.telegraphCore
// and the ring alone carries the windup (same geometry + radial falloff as
// main.js teleRingGeo, so the read is unchanged).
// Coordinator wiring (merge time, main.js): create once after the scene
// exists — `const telePool = makeTelegraphPool(scene)` — then in the enemy
// loop, when the mobile tier is ON, call telePool.show(slotFor(e.id),
// e.x, e.z, glowScale, teleColor, opacity) instead of driving
// a.telegraphGlow, and hide a.telegraphCore; when OFF, telePool.hideAll()
// and the per-demon rings drive as today. Slot assignment (enemy id -> a
// stable 0..capacity-1 slot) lives in main.js, next to enemyViews.
const TELE_CAP_DEFAULT = 48;
const _teleQ = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0));
const _teleP = new T.Vector3(), _teleS = new T.Vector3(), _teleM = new T.Matrix4();
const _teleZero = new T.Matrix4().makeScale(0, 0, 0);
const _teleC = new T.Color();
function teleRingGeometry() {
  const g = new T.RingGeometry(0.65, 0.9, 48, 8);
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    const t = Math.min(1, Math.max(0, (r - 0.65) / 0.25));
    const v = t < 0.85 ? 0.3 + 0.25 * t : 1.3; // same radial falloff as main.js teleRingGeo
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  return g;
}
export function makeTelegraphPool(scene, capacity = TELE_CAP_DEFAULT) {
  const mesh = new T.InstancedMesh(teleRingGeometry(),
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false }),
    capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  for (let i = 0; i < capacity; i++) { mesh.setMatrixAt(i, _teleZero); mesh.setColorAt(i, _teleC.setHex(0xffffff)); }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return {
    mesh, capacity,
    // Show one ring: slot 0..capacity-1, ground position, glow scale
    // (boss forms 2.07 / 0.55 / 1, as in setTelegraphCues), kind colour,
    // opacity 0..1 (folded into the instance colour — additive).
    show(slot, x, z, scale = 1, colorHex = 0xff3b30, opacity = 1) {
      if (slot < 0 || slot >= capacity) return;
      _teleP.set(x, 0.03, z); _teleS.setScalar(Math.max(0.001, scale));
      _teleM.compose(_teleP, _teleQ, _teleS);
      mesh.setMatrixAt(slot, _teleM);
      _teleC.setHex(colorHex).multiplyScalar(Math.min(1, Math.max(0, opacity)));
      mesh.setColorAt(slot, _teleC);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    hide(slot) {
      if (slot < 0 || slot >= capacity) return;
      mesh.setMatrixAt(slot, _teleZero);
      mesh.instanceMatrix.needsUpdate = true;
    },
    hideAll() {
      for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, _teleZero);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- Pooled shockwave rings + hit flashes (needs makeFxPools wiring) ----
// Rings billboard to the camera (they must read from any angle); flashes are
// additive sprites that pop at the hit point and die in ~0.12s. Both pools
// are created once, hidden until used, and recycled FIFO.
const RING_N = 6, FLASH_N = 6;
let rings = [], flashes = [], fxCamera = null, ringHead = 0, flashHead = 0;

function makeRingTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 20, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.55, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
let RING_TEX = null;

export function makeFxPools(scene, camera) {
  fxCamera = camera || null;
  RING_TEX = RING_TEX || makeRingTexture();
  for (let i = 0; i < RING_N; i++) {
    const m = new T.Mesh(new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: RING_TEX, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, depthTest: true }));
    m.visible = false; m.frustumCulled = false; scene.add(m);
    rings.push({ mesh: m, life: 0, max: .28, maxScale: 2.2 });
  }
  for (let i = 0; i < FLASH_N; i++) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: RING_TEX, color: 0xffffff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
    s.visible = false; s.scale.setScalar(.9); scene.add(s);
    flashes.push({ sprite: s, life: 0, max: .12 });
  }
  if (typeof window !== 'undefined') window.__fxPools = () => ({ rings: rings.filter(r => r.life > 0).length, flashes: flashes.filter(f => f.life > 0).length });
}

// Expanding shockwave ring at a hit/kill point. Colour: gold-white for hits,
// crimson for kills, violet for the boss.
export function spawnRing(point, color = 0xffe9a8, maxScale = 2.2) {
  if (!rings.length) return;
  const r = rings[ringHead++ % rings.length];
  r.mesh.position.copy(point);
  r.mesh.material.color.setHex(color);
  r.life = r.max; r.maxScale = maxScale;
  r.mesh.visible = true;
}

// Bright pop at the exact hit point — the "strike landed" instant read.
export function spawnHitFlash(point, color = 0xffe9a8, scale = .9) {
  if (!flashes.length) return;
  const f = flashes[flashHead++ % flashes.length];
  f.sprite.position.copy(point);
  f.sprite.material.color.setHex(color);
  f.sprite.scale.setScalar(scale);
  f.life = f.max;
  f.sprite.visible = true;
}

// Advance the pools; call once per frame from the main tick (next to the
// particle update). No allocation, no work when nothing is live.
export function updateFxPools(dt) {
  for (const r of rings) {
    if (r.life <= 0) continue;
    r.life -= dt;
    if (r.life <= 0) { r.mesh.visible = false; r.mesh.material.opacity = 0; continue; }
    const t = 1 - r.life / r.max;
    if (fxCamera) r.mesh.quaternion.copy(fxCamera.quaternion);
    r.mesh.scale.setScalar(.5 + t * r.maxScale);
    r.mesh.material.opacity = .9 * (1 - t);
  }
  for (const f of flashes) {
    if (f.life <= 0) continue;
    f.life -= dt;
    if (f.life <= 0) { f.sprite.visible = false; f.sprite.material.opacity = 0; continue; }
    f.sprite.material.opacity = .95 * (f.life / f.max);
  }
}
