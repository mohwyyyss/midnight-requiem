import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { demonEyes, eyeHaloTexture } from './world.js';
import { attachRig, updateRig } from './shared-rig.js';
import ghostGlbUrl from '../assets/models/gobkit-sheet-ghost.glb';
import pyroGlbUrl from '../assets/models/gobkit-orc-pyromancer.glb';

// Round 91: two Gobkit enemy variants (CC0, shippable) — the sheet ghost
// and the orc pyromancer — following the demon-brute.js pattern exactly:
// hashed bone names, own clips, no retargeting, no named-bone attachments.
// The ghost GLB is authored ~15x smaller than its siblings (Box3 height
// 0.132 m; the pyro is 2.23 m), so it is normalized up to 1.9 m; the pyro
// ships at scale 1. Both keep their own textured material; only a
// fresnel rim is layered on (violet for the pyro, pale cyan for the
// ghost) so the distance color read survives lamp light. The ghost's
// face is built in code (step 18): its one texture is a Gobkit palette
// atlas with NO face in it, so the "painted face" r91 assumed never
// existed — the ghost read as a blank white sheet.
const GHOST_SCALE = 14.4; // 0.132 m raw -> 1.9 m
const PYRO_SCALE = 1.0;   // 2.23 m raw

const templates = {}, clips = {};

function rimFor(kind) {
  // Step 19: pyro rim was violet — under lamp light the whole body read
  // pink. Ember orange matches the fire theme and kills the pink blob.
  const c = kind === 'ghost' ? [0.45, 0.72, 0.78] : [0.85, 0.32, 0.06];
  return sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 vDir = normalize(vViewPosition);
      float rim = pow(1.0 - clamp(dot(vDir, normal), 0.0, 1.0), 2.2);
      totalEmissiveRadiance += vec3(${c[0]}, ${c[1]}, ${c[2]}) * rim * 0.85;`);
  };
}

// Step 18 — ghost face: dark hollow eye sockets + a screaming mouth,
// built as geometry on the player-facing (-Z) side of the sheet, in
// inner/raw space (ghost scale 14.4). Front is -Z, proven by live probe:
// root.rotation.y = atan2(e-p) puts local +Z exactly AWAY from the player
// (dot -1.0). Face placement follows the sheet's own folds
// (vertex-measured): at eye height the player-facing valleys are at
// x ±0.024, z -0.010, so the sockets sit 4 mm proud of them; the mouth
// sits 4 mm proud of the central fold (z -0.046). The +0.030 ridge at
// eye height is the FAR surface — a first placement put the eyes there
// and they hid behind the sheet (mouth read, eyes didn't). Head sway vs
// the root is <=6 mm over a full walk cycle (probe), and the sockets are 7 cm deep, so the face can neither sink
// into nor detach from the sheet. Tattered hem: 5 pale wisps hanging
// 17 cm below the front hem, overlapping it so walk sway can't detach them.
function ghostFace() {
  const dark = new T.MeshBasicMaterial({ color: 0x05050a });
  dark.userData.owned = true;
  const g = new T.Group();
  const eyeGeo = new T.SphereGeometry(0.011, 12, 8);
  eyeGeo.scale(1, 1.35, 0.55);
  for (const sx of [-1, 1]) {
    const eye = new T.Mesh(eyeGeo, dark);
    // (v3 — v2's z -0.014 still hid: the cloth surface at the eye spot
    // sits further forward than the vertex-only read (triangle
    // interpolation and/or walk sway), so the sockets go 1.6 cm further
    // out and slightly larger; the mouth at -0.050 read on the first try,
    // so the eye plane is now near the mouth plane.)
    eye.position.set(sx * 0.024, 0.107, -0.030);
    eye.castShadow = eye.receiveShadow = false; eye.raycast = () => {};
    g.add(eye);
  }
  const mouthGeo = new T.SphereGeometry(0.010, 12, 8);
  mouthGeo.scale(0.85, 1.6, 0.55);
  const mouth = new T.Mesh(mouthGeo, dark);
  mouth.position.set(0, 0.095, -0.050);
  mouth.castShadow = mouth.receiveShadow = false; mouth.raycast = () => {};
  g.add(mouth);
  const wispMat = new T.MeshStandardMaterial({ color: 0xdfe9ec, roughness: 0.9, metalness: 0, side: T.DoubleSide });
  wispMat.userData.owned = true;
  const wispGeo = new T.ConeGeometry(0.006, 0.012, 3);
  wispGeo.rotateX(Math.PI); // point down
  for (const wx of [-0.04, -0.02, 0, 0.02, 0.04]) {
    const w = new T.Mesh(wispGeo, wispMat);
    w.position.set(wx, -0.005, -0.057);
    w.castShadow = w.receiveShadow = false; w.raycast = () => {};
    g.add(w);
  }
  return g;
}

export function gobkitReady(kind) { return !!templates[kind]; }

export async function loadGobkit() {
  if (templates.ghost) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [ghost, pyro] = await Promise.all([loader.loadAsync(ghostGlbUrl), loader.loadAsync(pyroGlbUrl)]);
  const clipName = c => (c.name || '').split('|').pop();
  for (const [kind, gltf] of [['ghost', ghost], ['pyro', pyro]]) {
    templates[kind] = gltf.scene;
    clips[kind] = gltf.animations
      .filter(c => ['Idle', 'Walk', 'Run', 'Attack', 'Special', 'Death'].includes(clipName(c)))
      .map(c => clipName(c) === 'Death' ? Object.assign(c.clone(), { name: 'Dying' }) : c);
    templates[kind].traverse(o => {
      if (!o.isMesh) return;
      if (o.material) o.material.userData.borrowed = true; // shared by every clone — never disposed
      o.material.onBeforeCompile = rimFor(kind);
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    });
    // Step 19: the pyro's grey palette atlas + violet rim read pink at
    // night. Darken the shared robe material so the ember eyes + flame
    // pop instead of drowning in pink. (Ghost untouched.)
    if (kind === 'pyro') {
      templates[kind].traverse(o => {
        if (o.isMesh && o.material && o.material.color) o.material.color.setScalar(0.75);
      });
    }
  }
}

// Step 19 — pyro flame: a fireball cupped in one hand. Attached to the
// hand BONE so it follows Walk/Attack swings; the flame is a billboard
// sprite + additive core spheres, so bone orientation doesn't matter.
// No PointLight: the scene already runs 5+ real lights (world.js: per-lamp
// lights blew the budget once) — the sprite + core sell the fire with
// zero light cost. Flicker runs in animateGobkit; the flame hides on death.
function pyroHandBone(inner) {
  let sk = null;
  inner.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o; });
  if (!sk) return null;
  // Chest = the bone with 3 children whose central child juts forward
  // (head, z +0.295); the hips also have 3 children but none past z 0.1.
  const chest = sk.skeleton.bones.find(b =>
    b.children.length === 3 && b.children.some(c => c.position.z > 0.2));
  if (!chest) return null;
  const shoulder = chest.children.find(c => c.position.x > 0.3);
  return shoulder ? shoulder.children[0] || null : null;
}

// Step 53 (Fable Q2): the bone that carries head yaw — the lowest bone in
// the head chain that follows the head turn. Same chest heuristic as
// pyroHandBone: the chest's central forward child (z +0.295) is the head/
// neck chain. If that child has children, the head is its topmost child
// (the skull, not a jaw/ear bone); if it has none, the child IS the head
// bone and it carries the yaw itself. Verified at runtime by the step-53
// probe (chosen bone's rest position vs the eye seat).
function pyroHeadBone(inner) {
  let sk = null;
  inner.traverse(o => { if (o.isSkinnedMesh && !sk) sk = o; });
  if (!sk) return null;
  const chest = sk.skeleton.bones.find(b =>
    b.children.length === 3 && b.children.some(c => c.position.z > 0.2));
  if (!chest) return null;
  const neck = chest.children.find(c => c.position.z > 0.2);
  if (!neck) return null;
  if (!neck.children.length) return neck;
  let head = neck.children[0];
  for (const c of neck.children) if (c.position.y > head.position.y) head = c;
  return head;
}

// Step 53 (Fable Q2): scratch matrix for the InnerHeadMount transform
// (gobkitActor only — computed once per spawn, never per frame).
const _pyroMountM = new T.Matrix4();

function pyroFlame() {
  const g = new T.Group();
  const coreMat = new T.MeshBasicMaterial({ color: 0xffd9a8, fog: false });
  coreMat.userData.owned = true;
  const core = new T.Mesh(new T.SphereGeometry(0.07, 10, 8), coreMat);
  core.castShadow = core.receiveShadow = false; core.raycast = () => {};
  const midMat = new T.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  midMat.userData.owned = true;
  const mid = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), midMat);
  mid.castShadow = mid.receiveShadow = false; mid.raycast = () => {};
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: eyeHaloTexture(), color: 0xff7a2a, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  sprite.material.userData.owned = true;
  sprite.scale.setScalar(0.7);
  sprite.raycast = () => {}; sprite.castShadow = false;
  g.add(core, mid, sprite);
  return { group: g, core, sprite, phase: Math.random() * 6.28 };
}

export function gobkitActor(kind) {
  if (!templates[kind]) throw new Error(`Gobkit ${kind} model has not loaded yet`);
  // Step 54 (Fable Q8): deliberately NOT registered for static-mount
  // instancing — ghost/pyro are SkinnedMeshes driven by their own clips
  // (animateGobkit), so per-instance animation is impossible; their eyes
  // still join the mobile-tier eye registry via demonEyes() in world.js.
  // Wrapper root (scale 1) around the scaled inner model: the game's
  // telegraph glow / rim hull / marker are added to view.root, so the
  // root itself must stay unscaled — the ghost's 14.4x normalize lives
  // on the inner model only (the brute tolerates its 1.35x on the root;
  // 14.4x would blow the glow shells up to 13 m).
  const inner = skeletonClone(templates[kind]);
  inner.scale.setScalar(kind === 'ghost' ? GHOST_SCALE : PYRO_SCALE);
  const root = new T.Group();
  root.name = kind === 'ghost' ? 'GobkitGhost' : 'GobkitPyro';
  root.add(inner);
  const mixer = new T.AnimationMixer(inner);
  const view = { root, mixer, actions: {}, current: 'Idle', isGobkit: true, demon: true, gobkitKind: kind, eyes: null };
  for (const clip of clips[kind]) view.actions[(clip.name || '').split('|').pop()] = mixer.clipAction(clip);
  if (view.actions.Idle) view.actions.Idle.play();
  // Step 19 — pyro ember eyes, MEASURED in the right frame (probe-pyro19f:
  // world-space face -> inner.worldToLocal -> /1.1, the demon-brute
  // divide-by-scale pattern). FIRST seat (y 1.415, the anatomical face)
  // FAILED the pixel test: the face sits in a cavity 0.85 m behind the
  // belly front (profile probe-pyro19k: belly 0.95 m forward at y 0.9-1.05,
  // face -0.33 m at y 1.35) — the eyes were occluded from every front
  // angle (0 orange pixels at their projected screen position). SECOND
  // seat (y 1.5, hood front, 0.24 m forward) ALSO failed — the red-dot
  // isolation test proved the mesh renders fine, so the failure is the
  // DEPTH TEST: the grey face plate is a SLOPED quad (bottom edge y 1.41
  // juts to 0.375 m forward, top y 1.59 recedes to 0.219 — plate2 probe),
  // so at eye height y 1.5 the plate sits at ~0.30 m forward and the eyes
  // at 0.24 were 6 cm BEHIND it. THIRD seat: same y 1.5, forward 0.33 m,
  // PLUS noDepth=true so the embers draw through the plate (see demonEyes)
  // — the single-variable depthTest=false test proved the eyes then read
  // as two white-hot dots on the face. dir=-1 so the hot cores
  // + halos sit player-ward (-Z) of the centres. NOTE: eyeFlicker swells
  // the eyes mesh up to 2.8x baseScale with distance — at 5 m the drift
  // is ~4%; that is the shared demonEyes far-read behaviour (brute does
  // the same), not a placement error.
  if (kind === 'pyro') {
    // Step 54 (Fable Q3): shared 12-bone rig — pyro is taller/faster, faces -Z.
    attachRig(view, inner, { label: 'pyro', speed: 1.35, amp: 0.85, forward: -1 });
    view.eyes = demonEyes(.109, 1.364, .246, 1.1, -1, true, null, 'pyro');
    // Step 53 (Fable Q2): eyes ride the head bone via a dedicated
    // InnerHeadMount — inner-parented eyes translated with the orc but never
    // yawed/pitched with the skull (same pattern as the procedural demon +
    // the brute, step 53 Q1). mountLocal = headWorld^-1 × innerWorld,
    // decomposed; the mount's world matrix equals inner's at rest, so the
    // rest seat is EXACTLY the old (±.109, 1.364, .246). Eyes stay
    // emissive-only (demonEyes is a MeshBasicMaterial, no light) — the hand
    // flame is a sprite + additive cores, not a real light either, so
    // nothing washes the face out. The mount is computed at spawn, before
    // the mixer advances (Idle.play() above does not pose until
    // mixer.update), so the rest pose is the bind pose.
    const head = pyroHeadBone(inner);
    if (head) {
      inner.updateMatrixWorld(true);
      _pyroMountM.copy(head.matrixWorld).invert().multiply(inner.matrixWorld);
      const mount = new T.Group(); mount.name = 'InnerHeadMount';
      _pyroMountM.decompose(mount.position, mount.quaternion, mount.scale);
      head.add(mount); mount.add(view.eyes);
    } else inner.add(view.eyes);
    const hand = pyroHandBone(inner);
    if (hand) {
      view.flame = pyroFlame();
      hand.add(view.flame.group);
      // Step 19b: the hand hangs 0.64 m behind the belly front (hand 0.30 m
      // forward of the head bone, belly 0.95 m) — a flame AT the hand is
      // invisible from the front (0 orange pixels at its screen position).
      // Offset it 0.75 m forward + 0.15 m up in the hand bone's frame so it
      // clears the belly and reads as a conjured fireball at the pyro's
      // side-front. Target is inner-local (0.75, 1.19, -0.449): hand side,
      // chest-front. Computed once at spawn (bind pose); the rigid offset
      // then rides the arm swing.
      root.updateMatrixWorld(true);
      const target = new T.Vector3(0.75, 1.19, -0.449);
      const wp = target.clone().applyMatrix4(inner.matrixWorld);
      hand.worldToLocal(wp);
      view.flame.group.position.copy(wp);
    }
  }
  // Step 18: the ghost's face (dark sockets + screaming mouth + tattered hem).
  if (kind === 'ghost') {
    view.face = ghostFace();
    inner.add(view.face);
  }
  return view;
}

// Clip-driven state machine; pose() from world.js does not apply to Gobkit
// actors. Mirrors animateBrute: the model's own Special is its heavy attack.
// Step 54 (Fable Q3): `hit` (7th arg, sim e.hit frames) feeds the rig's
// hit-reaction clip; the rig update runs after every mixer.update.
export function animateGobkit(a, dt, moving, flash, dead, special = 0, hit = 0) {
  // Step 19: flame life — flicker while alive, extinguish on death.
  if (a.flame) {
    const alive = dead <= 0 && a.gobkitState !== 'dying';
    a.flame.group.visible = alive;
    if (alive) {
      a.flame.phase += dt;
      const t = a.flame.phase;
      a.flame.sprite.scale.setScalar(0.7 * (1 + 0.14 * Math.sin(t * 13) + 0.07 * Math.sin(t * 29 + 1.7)));
      a.flame.sprite.material.opacity = 0.7 + 0.18 * Math.sin(t * 17 + 0.6);
      a.flame.core.scale.setScalar(1 + 0.15 * Math.sin(t * 11));
    }
  }
  const next = dead > 0 ? 'Dying' : special > 0 ? 'Special' : flash > 0 ? 'Attack' : moving ? 'Walk' : 'Idle';
  const rigIn = { moving, attacking: flash > 0 || special > 0, dead: dead > 0, hit };
  if (a.gobkitState === 'dying') { a.mixer.update(dt); updateRig(a, dt, rigIn); return; }
  if (dead > 0) { a.gobkitState = 'dying'; a.actions[next]?.reset().play(); a.current = next; a.mixer.update(dt); updateRig(a, dt, rigIn); return; }
  if (next !== a.current) {
    const from = a.actions[a.current];
    a.actions[next]?.reset().fadeIn(.18).play();
    from?.fadeOut(.18);
    a.current = next;
  }
  a.mixer.update(dt);
  updateRig(a, dt, rigIn);
}
