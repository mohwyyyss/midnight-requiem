import * as T from 'three';

// Step 54 (Fable Q3): shared 12-bone body rig for brute + pyro.
//
// HONEST STATUS — read before assuming what this is:
// * Both GLBs DO have skeletons and their own clips (brute: Idle/Walk/
//   Attack/Special/Death; pyro: Idle/Walk/Run/Attack/Special/Dying).
//   The task brief's "GLBs are unrigged (no skeleton)" is WRONG for this
//   tree — bruteBones() in demon-brute.js and pyroHeadBone() /
//   pyroHandBone() in gobkit-demons.js already drive bones by rest height
//   and by the chest-children heuristic. So there is NO re-skinning, NO
//   retargeting and NO new skeleton here: a shared skeleton cannot be
//   retargeted onto hashed bone names with different hierarchies in one
//   slice, and claiming otherwise would be false.
// * What this file IS: a shared LOGICAL rig — the same 12 canonical bones
//   (spine, chest, head, 2 upper arms, 2 forearms, 2 thighs, 2 shins)
//   mapped onto each model's real skeleton by rest-pose heuristics, plus
//   FOUR PROCEDURAL clips (heavy walk, attack windup+strike, hit reaction,
//   death fall) layered as small bone-rotation offsets AFTER the model's
//   own mixer.update() each frame. The mixer owns the pose; this layer
//   only adds to it, so it can never accumulate (the mixer rewrites the
//   rotations every frame) and the existing head mounts (eyes/horns) keep
//   working — the head bone is part of the rig, so the mounts ride the
//   motion. Whole-body motion (bob/lean/lunge/recoil/fall) runs through
//   the 12 pivots, exactly the fallback the brief allows for a merged
//   mesh. Brute and pyro share the bones and the clips; they differ only
//   in params (brute: speed 0.8, amp 1.15, forward +Z; pyro: speed 1.35,
//   amp 0.85, forward -Z) passed at attach time.
// * Bone mapping is heuristic (rest heights + child counts + the chest
//   heuristic from pyroHeadBone). It was derived from code, NOT from the
//   live GLBs — the slice carries no assets/ dir, so the mapping is
//   UNVERIFIED against the real skeletons. Every lookup falls back to
//   null, updateRig skips unmapped bones, and window.__step54.rig reports
//   exactly which of the 12 mapped per demon — the probe MUST confirm the
//   mapping (mapped 12/12, legs alternate in walk, arms swing) before
//   this is called done. If a bone maps wrong, the symptom is a sideways
//   swing, not a crash.
// * Axis handling: each mapped bone records which LOCAL axis is closest
//   to world +X (pitch), +Y (yaw) and +Z (roll) at bind pose, with sign.
//   Clip targets are written in world-axis radians and converted through
//   those axes, so the same clip works on skeletons authored in different
//   orientations. `forward` (+1 brute, -1 pyro) flips the pitch signs so
//   "lean forward" means toward the face, not toward +Z.

export const RIG_BONES = ['spine', 'chest', 'head', 'upperArmL', 'upperArmR', 'forearmL', 'forearmR', 'thighL', 'thighR', 'shinL', 'shinR'];
export const RIG_CLIPS = ['idle', 'walk', 'attack', 'hit', 'death'];

const _v = new T.Vector3();
const _q = new T.Quaternion();
const _X = new T.Vector3(1, 0, 0), _Y = new T.Vector3(0, 1, 0), _Z = new T.Vector3(0, 0, 1);

function collectBones(model) {
  model.updateMatrixWorld(true);
  const bones = [];
  model.traverse(o => {
    if (o.isBone) bones.push({ o, p: new T.Vector3().setFromMatrixPosition(o.matrixWorld) });
  });
  return bones;
}

// Local axis most aligned with a world reference axis, with sign.
function axesFor(bone) {
  bone.getWorldQuaternion(_q);
  const names = ['x', 'y', 'z'];
  const world = [_X, _Y, _Z].map(a => a.clone().applyQuaternion(_q));
  const pick = ref => {
    let best = 0, bestDot = -1;
    for (let i = 0; i < 3; i++) {
      const d = Math.abs(world[i].dot(ref));
      if (d > bestDot) { bestDot = d; best = i; }
    }
    return { axis: names[best], sign: Math.sign(world[best].dot(ref)) || 1 };
  };
  return { pitch: pick(_X), yaw: pick(_Y), roll: pick(_Z) };
}

function mapRig(model) {
  const bones = collectBones(model);
  const out = {};
  if (!bones.length) return out;
  const maxY = Math.max(...bones.map(b => b.p.y));
  const byHeight = (frac, tol, xMin = 0, xMax = 1e9) =>
    bones.filter(b => Math.abs(b.p.y - frac * maxY) < tol * maxY && Math.abs(b.p.x) >= xMin && Math.abs(b.p.x) <= xMax);
  const nearest = (list, tx, ty) => {
    let best = null, bd = 1e9;
    for (const b of list) {
      const d = Math.hypot(b.p.x - tx, b.p.y - ty);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const wrap = b => (b ? { bone: b.o, ...axesFor(b.o) } : null);
  // head: topmost bone (same rule as bruteBones' skull pick).
  const head = bones.reduce((a, b) => (b.p.y > a.p.y ? b : a), bones[0]);
  out.head = wrap(head);
  // chest: bone with >= 3 children whose central child juts forward
  // (pyroHeadBone's heuristic); fall back to the bone nearest 70% height.
  const chestCands = bones.filter(b => b.o.children.length >= 3 && b.o.children.some(c => c.position.z > 0.15));
  let chest = chestCands.length ? nearest(chestCands, 0, 0.7 * maxY) : null;
  if (!chest) chest = nearest(byHeight(0.7, 0.25), 0, 0.7 * maxY);
  out.chest = wrap(chest);
  // spine: the chest's parent bone if it is one, else nearest 50% height.
  let spine = chest && chest.o.parent && chest.o.parent.isBone ? { o: chest.o.parent } : null;
  if (!spine) spine = nearest(byHeight(0.5, 0.2), 0, 0.5 * maxY);
  out.spine = wrap(spine);
  // upper arms: the chest's children splayed in x (pyroHandBone's
  // shoulder rule: child with |x| > 0.3); R = +x side, L = -x side.
  let armKids = chest ? chest.o.children.filter(c => c.isBone && Math.abs(c.position.x) > 0.15) : [];
  if (armKids.length < 2) {
    const band = byHeight(0.68, 0.18, 0.15, 0.6);
    armKids = band.map(b => b.o);
  }
  if (armKids.length >= 2) {
    armKids.sort((a, b) => a.position.x - b.position.x);
    out.upperArmL = wrap({ o: armKids[0] });
    out.upperArmR = wrap({ o: armKids[armKids.length - 1] });
  }
  // forearms: each upper arm's lowest-resting child (first child fallback).
  for (const [arm, fore] of [['upperArmL', 'forearmL'], ['upperArmR', 'forearmR']]) {
    const a = out[arm];
    if (!a) continue;
    const kids = a.bone.children.filter(c => c.isBone);
    if (!kids.length) continue;
    let best = kids[0], by = 1e9;
    for (const k of kids) {
      k.getWorldPosition(_v);
      if (_v.y < by) { by = _v.y; best = k; }
    }
    out[fore] = wrap({ o: best });
  }
  // thighs: two bones sharing a parent, at 40-55% height, splayed in x.
  let thighPair = null;
  const byParent = new Map();
  for (const b of bones) {
    const p = b.o.parent;
    if (!p || !p.isBone) continue;
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p).push(b);
  }
  for (const sibs of byParent.values()) {
    const band = sibs.filter(b => b.p.y > 0.38 * maxY && b.p.y < 0.58 * maxY && Math.abs(b.p.x) > 0.04 && Math.abs(b.p.x) < 0.5);
    if (band.length >= 2) {
      band.sort((a, b) => a.p.x - b.p.x);
      thighPair = [band[0], band[band.length - 1]];
      break;
    }
  }
  if (!thighPair) {
    const band = byHeight(0.46, 0.12, 0.04, 0.5);
    if (band.length >= 2) {
      band.sort((a, b) => a.p.x - b.p.x);
      thighPair = [band[0], band[band.length - 1]];
    }
  }
  if (thighPair) {
    out.thighL = wrap(thighPair[0]);
    out.thighR = wrap(thighPair[1]);
  }
  // shins: each thigh's lowest-resting child (first child fallback).
  for (const [thigh, shin] of [['thighL', 'shinL'], ['thighR', 'shinR']]) {
    const t = out[thigh];
    if (!t) continue;
    const kids = t.bone.children.filter(c => c.isBone);
    if (!kids.length) continue;
    let best = kids[0], by = 1e9;
    for (const k of kids) {
      k.getWorldPosition(_v);
      if (_v.y < by) { by = _v.y; best = k; }
    }
    out[shin] = wrap({ o: best });
  }
  return out;
}

const rigRegistry = new Set();

export function attachRig(actor, model, opts = {}) {
  const bones = mapRig(model);
  actor.rig = {
    label: opts.label || 'demon',
    bones,
    mappedCount: RIG_BONES.filter(n => bones[n]).length,
    phase: Math.random() * 6.28,
    time: 0,
    clip: 'idle',
    clipT: 0,
    attackT: 1e9,
    hitT: 0,
    prevAttacking: false,
    speed: opts.speed ?? 1,   // brute 0.8 (wider/slower), pyro 1.35 (taller/faster)
    amp: opts.amp ?? 1,       // brute 1.15, pyro 0.85
    forward: opts.forward ?? 1, // brute +1 (+Z face), pyro -1 (-Z face)
    cur: {}, // per-bone current offsets {p,y,r}, damped toward targets
  };
  for (const n of RIG_BONES) actor.rig.cur[n] = { p: 0, y: 0, r: 0 };
  rigRegistry.add(actor);
  return actor.rig;
}

export function detachRig(actor) {
  if (actor.rig) { rigRegistry.delete(actor); actor.rig = null; }
}

// Hit reaction trigger — the coordinator wires this to the damage event
// (or passes `hit` into animateBrute/animateGobkit, same effect).
export function triggerRigHit(actor) {
  if (actor.rig) actor.rig.hitT = 0.35;
}

const _s = x => x * x * (3 - 2 * x);
const _clamp01 = x => Math.min(1, Math.max(0, x));

// Clip targets in world-axis radians: p = pitch about world X (lean /
// limb swing), y = yaw about world Y (twist), r = roll about world Z.
function clipTargets(rig, input) {
  const f = rig.forward, a = rig.amp;
  const t = { spine: { p: 0, y: 0, r: 0 }, chest: { p: 0, y: 0, r: 0 }, head: { p: 0, y: 0, r: 0 },
    upperArmL: { p: 0, y: 0, r: 0 }, upperArmR: { p: 0, y: 0, r: 0 },
    forearmL: { p: 0, y: 0, r: 0 }, forearmR: { p: 0, y: 0, r: 0 },
    thighL: { p: 0, y: 0, r: 0 }, thighR: { p: 0, y: 0, r: 0 },
    shinL: { p: 0, y: 0, r: 0 }, shinR: { p: 0, y: 0, r: 0 } };
  if (rig.clip === 'walk') {
    const s = Math.sin(rig.phase);
    t.thighL.p = -f * 0.5 * a * s;
    t.thighR.p = f * 0.5 * a * s;
    t.shinL.p = f * 0.35 * a * Math.max(0, s);
    t.shinR.p = f * 0.35 * a * Math.max(0, -s);
    t.upperArmL.p = f * 0.3 * a * s;   // arms counter-swing the same-side leg
    t.upperArmR.p = -f * 0.3 * a * s;
    t.forearmL.p = -f * 0.25 * a;
    t.forearmR.p = -f * 0.25 * a;
    t.spine.y = 0.06 * a * s;
    t.spine.p = f * 0.04 * a;
    t.chest.p = f * 0.03 * a;
    t.head.p = -f * 0.03 * a; // gaze stays level while the torso bobs
  } else if (rig.clip === 'attack') {
    const at = rig.attackT;
    const W = at < 0.35 ? _s(at / 0.35) : at < 0.55 ? 1 - (at - 0.35) / 0.2 * 0.8 : Math.max(0, 1 - (at - 0.55) / 0.25);
    const S = at < 0.35 ? 0 : at < 0.55 ? _s((at - 0.35) / 0.2) : Math.max(0, 1 - (at - 0.55) / 0.25);
    t.spine.p = f * (-0.18 * W + 0.28 * S); // windup lean-back, strike lunge
    t.chest.p = f * (-0.1 * W + 0.15 * S);
    t.chest.y = 0.35 * W - 0.1 * S;         // windup twist, strike unwind
    t.head.p = f * (-0.08 * W + 0.1 * S);
    t.upperArmR.p = f * (1.1 * W - 1.0 * S); // right arm raises back, then chops down
    t.forearmR.p = f * (0.4 * W - 0.2 * S);
    t.upperArmL.p = f * 0.3 * W;
    t.thighL.p = f * 0.15 * S;
    t.thighR.p = f * 0.12 * S;
  } else if (rig.clip === 'hit') {
    const h = _clamp01(rig.hitT / 0.35);
    t.spine.p = -f * 0.3 * h;  // recoil away from the blow
    t.chest.p = -f * 0.2 * h;
    t.head.p = -f * 0.25 * h;
    t.upperArmL.p = -f * 0.4 * h;
    t.upperArmR.p = -f * 0.4 * h;
  } else if (rig.clip === 'death') {
    const d = _s(_clamp01(rig.clipT / 1.0)); // 1 s fall, then hold the pose
    t.spine.p = f * 0.85 * d;
    t.chest.p = f * 0.5 * d;
    t.head.p = f * 0.45 * d;
    t.upperArmL.r = 0.9 * d;  // arms splay out as the body goes down
    t.upperArmR.r = -0.9 * d;
    t.thighL.p = f * 0.3 * d;
    t.thighR.p = f * 0.2 * d;
    t.shinL.p = f * 0.5 * d;  // knees buckle
    t.shinR.p = f * 0.4 * d;
  } else { // idle: breathing only
    const b = Math.sin(rig.time * 1.4);
    t.chest.p = f * 0.02 * b;
    t.spine.p = f * 0.01 * Math.sin(rig.time * 1.4 + 0.5);
    t.upperArmL.p = f * 0.03 * b;
    t.upperArmR.p = f * 0.03 * b;
  }
  return t;
}

// Call AFTER the model's mixer.update() each frame (animateBrute /
// animateGobkit do this). input: { moving, attacking, dead, hit } — hit is
// the sim's e.hit frames (same 0..1 shape pose() takes), or 0.
export function updateRig(actor, dt, input = {}) {
  const rig = actor.rig;
  if (!rig) return;
  rig.time += dt;
  if (input.hit > 0) rig.hitT = 0.35;
  const target = input.dead > 0 ? 'death' : rig.hitT > 0 ? 'hit' : input.attacking ? 'attack' : input.moving ? 'walk' : 'idle';
  if (target !== rig.clip) { rig.clip = target; rig.clipT = 0; }
  rig.clipT += dt;
  rig.hitT = Math.max(0, rig.hitT - dt);
  if (input.attacking && !rig.prevAttacking) rig.attackT = 0;
  rig.prevAttacking = !!input.attacking;
  rig.attackT += dt;
  if (rig.clip === 'walk') rig.phase += dt * 5.2 * rig.speed;
  const targets = clipTargets(rig, input);
  // Damp current offsets toward targets (k ~10/s; death falls slower so
  // the collapse reads as weight, not a snap), then apply through each
  // bone's mapped axes. The mixer rewrites bone rotations every frame,
  // so these additions never accumulate.
  const k = rig.clip === 'death' ? 6 : 10;
  const blend = Math.min(1, dt * k);
  for (const n of RIG_BONES) {
    const b = rig.bones[n];
    if (!b) continue;
    const c = rig.cur[n], tg = targets[n];
    c.p += (tg.p - c.p) * blend;
    c.y += (tg.y - c.y) * blend;
    c.r += (tg.r - c.r) * blend;
    b.bone.rotation[b.pitch.axis] += c.p * b.pitch.sign;
    b.bone.rotation[b.yaw.axis] += c.y * b.yaw.sign;
    b.bone.rotation[b.roll.axis] += c.r * b.roll.sign;
  }
}

export function rigStates() {
  const out = [];
  for (const a of rigRegistry) {
    const r = a.rig;
    if (!r || !a.root || !a.root.parent) continue; // disposed / not yet spawned
    const bones = {};
    for (const n of RIG_BONES) {
      const b = r.bones[n];
      bones[n] = b
        ? { mapped: true, pitch: b.pitch.axis + (b.pitch.sign < 0 ? '-' : '+'), yaw: b.yaw.axis + (b.yaw.sign < 0 ? '-' : '+'),
            rot: [+b.bone.rotation.x.toFixed(3), +b.bone.rotation.y.toFixed(3), +b.bone.rotation.z.toFixed(3)] }
        : { mapped: false };
    }
    out.push({ label: r.label, clip: r.clip, clipT: +r.clipT.toFixed(2), phase: +r.phase.toFixed(2), mapped: r.mappedCount + '/' + RIG_BONES.length, bones });
  }
  return out;
}

if (typeof window !== 'undefined') {
  window.__step54 = window.__step54 || {};
  Object.defineProperty(window.__step54, 'rig', { get: rigStates, configurable: true });
}
