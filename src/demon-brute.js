import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { demonEyes } from './world.js';
import { attachRig, updateRig } from './shared-rig.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import bruteGlbUrl from '../assets/models/gobkit-orc-chain-brute.glb';

let template = null, clips = null;

// Shared bone-plate material for the brute's detail meshes (one material, two
// meshes per brute: crest + back spikes — within the draw-call budget).
let plateMat = null;
function brutePlateMat() {
  if (!plateMat) plateMat = new T.MeshStandardMaterial({ color: 0x6b5d4f, roughness: .55, metalness: .15, flatShading: true });
  return plateMat;
}
// The brute GLB has hashed bone names and its own clips, so no retargeting:
// pick bones by rest height instead — topmost = skull, mid-band = spine. The
// detail meshes ride these bones through every clip.
function bruteBones(model) {
  model.updateMatrixWorld(true);
  const bones = [];
  model.traverse(o => { if (o.isBone) { const p = new T.Vector3().setFromMatrixPosition(o.matrixWorld); bones.push({ o, y: p.y, p }); } });
  bones.sort((a, b) => b.y - a.y);
  return { skull: bones[0], spine: bones[Math.min(bones.length - 1, 2 + (bones.length >> 2))] };
}
// Round 51: brute silhouette detail — a crest of swept horns + back spikes.
// ONE InstancedMesh (capacity 8) renders every brute's detail as a single
// draw call; each instance is posed from its brute's spine bone (the skull
// rest offset is baked into the shared geometry) and synced per frame.
let detailGeo = null, detailMesh = null;
const liveBrutes = new Set();
const DETAIL_CAP = 8;
const _m4 = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s2 = new T.Vector3();
const _zero = new T.Matrix4().makeScale(0, 0, 0);
// Step 53 (Fable Q1): scratch matrix for the InnerHeadMount transform
// (bruteActor only — computed once per spawn, never per frame).
const _bruteMountM = new T.Matrix4();

function buildDetailGeo(skull, spine) {
  if (detailGeo) return detailGeo;
  const off = new T.Vector3().subVectors(skull.p, spine.p)
    .applyQuaternion(spine.o.getWorldQuaternion(new T.Quaternion()).invert()); // world offset → spine-local
  const parts = [];
  for (const side of [-1, 1]) {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(side * .06, 0, 0),
      new T.Vector3(side * .16, .12, .02),
      new T.Vector3(side * .13, .26, -.04),
    ]);
    parts.push(new T.TubeGeometry(curve, 8, .028, 6, false).toNonIndexed());
    parts.push(new T.ConeGeometry(.02, .14, 5).translate(side * .1, .02, .06).toNonIndexed());
  }
  const crestLen = .34; // crest spans ~.3 above the skull attach point
  for (const p of parts) p.translate(off.x, off.y - crestLen * .55, off.z);
  for (let i = 0; i < 5; i++) {
    const g = new T.ConeGeometry(.035, .2 - i * .02, 5);
    g.translate(0, .1, 0);
    g.rotateX(Math.PI * .62); // swept back over the hump
    g.translate(0, .04 - i * .11, i * .01);
    parts.push(g.toNonIndexed());
  }
  detailGeo = mergeGeometries(parts, false);
  detailGeo.userData.owned = false; // shared across all brutes — never actor-disposed
  return detailGeo;
}
function addBruteDetail(model, actor) {
  const { skull, spine } = bruteBones(model);
  if (!skull || !spine) return;
  buildDetailGeo(skull, spine);
  actor.detailBone = spine.o;
  actor.skullBone = skull.o; // step 53 (Fable Q1): the horn crest rides this bone — the eye mount parents here too
  liveBrutes.add(actor);
}
export function syncBruteDetails(scene) {
  if (!liveBrutes.size) return;
  if (!detailMesh) {
    detailMesh = new T.InstancedMesh(detailGeo, brutePlateMat(), DETAIL_CAP);
    detailMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    detailMesh.frustumCulled = false;
    detailMesh.castShadow = true;
    scene.add(detailMesh);
  }
  let i = 0;
  for (const a of liveBrutes) {
    if (i >= DETAIL_CAP) break;
    if (!a.root.parent) { detailMesh.setMatrixAt(i++, _zero); continue; } // disposed, not yet freed
    a.detailBone.updateWorldMatrix(true, false);
    a.detailBone.matrixWorld.decompose(_p, _q, _s2);
    detailMesh.setMatrixAt(i++, _m4.compose(_p, _q, _s2));
  }
  for (; i < DETAIL_CAP; i++) detailMesh.setMatrixAt(i, _zero);
  detailMesh.instanceMatrix.needsUpdate = true;
}
export function bruteDetailFree(a) { liveBrutes.delete(a); }

export function bruteReady() { return !!template; }

export async function loadBrute() {
  if (template) return;
  const gltf = await new GLTFLoader().loadAsync(bruteGlbUrl);
  template = gltf.scene;
  // Clip names arrive triple-prefixed ("Armature|Armature|Special") — match by
  // the tail segment. The overhead slam is the model's own 'Special' clip; it
  // plays under the name 'Attack' so the state machine is unchanged.
  const clipName = c => (c.name || '').split('|').pop();
  clips = gltf.animations
    .filter(c => ['Idle', 'Walk', 'Attack', 'Special', 'Death'].includes(clipName(c)))
    .map(c => clipName(c) === 'Death' ? Object.assign(c.clone(), { name: 'Dying' }) : c);
  // Joint names are random hashes — NO retargeting, NO named-bone attachments;
  // the model is driven by its own clips only. It ships its own textured
  // material (one baseColor texture), which we keep; only the violet-fresnel
  // rim is layered on so the brute's distance color read survives lamp light.
  template.traverse(o => {
    if (o.isMesh) {
      if (o.material) o.material.userData.borrowed = true; // shared by every clone — never disposed
      o.material.onBeforeCompile = sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 vDir = normalize(vViewPosition);
          float rim = pow(1.0 - clamp(dot(vDir, normal), 0.0, 1.0), 2.2);
          totalEmissiveRadiance += vec3(0.30, 0.13, 0.58) * rim * 0.85;`);
      };
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      // Round 53: reshape the brute/boss torso base shape — pinch the waist,
      // flare the chest band — as a one-time in-plane vertex edit on the
      // template geometry (skinning carries it; no extra draw calls).
      {
        const g = o.geometry, pos = g.attributes.position;
        g.computeBoundingBox();
        const bb = g.boundingBox, h = Math.max(.001, bb.max.y - bb.min.y);
        const cx0 = (bb.min.x + bb.max.x) / 2, cz0 = (bb.min.z + bb.max.z) / 2;
        const bell = (x, c, w) => { const u = (x - c) / w; return Math.exp(-u * u); };
        for (let i = 0; i < pos.count; i++) {
          const t = (pos.getY(i) - bb.min.y) / h;
          // Round 56: front relief for the brute/boss too — paired pec plates
          // with a centre cleft plus ab segmentation on the facing side.
          const taper = 1 - bell(t, .42, .16) * .26 + bell(t, .68, .15) * .18;
          if (taper !== 1) {
            pos.setX(i, cx0 + (pos.getX(i) - cx0) * taper);
            pos.setZ(i, cz0 + (pos.getZ(i) - cz0) * taper);
          }
          const zRel = pos.getZ(i) - cz0;
          // Round 57: lower-body silhouette for the brute/boss — the y band
          // below ~35% is legs/hips: hip flare, thigh mass, knee pinch.
          if (t < .35) {
            const lt = t / .35; // 0 at feet → 1 at hips
            const rad = 1 + bell(lt, .9, .2) * .3 + bell(lt, .65, .25) * .2 - bell(lt, .4, .12) * .2;
            pos.setX(i, cx0 + (pos.getX(i) - cx0) * rad);
            pos.setZ(i, cz0 + zRel * rad);
          }
          if (zRel > 0) { // front face only
            const latN = Math.abs(pos.getX(i) - cx0) / Math.max(.001, (bb.max.x - bb.min.x) * .5);
            let r = 0;
            if (t > .5) {
              const pec = bell(t, .68, .16) * Math.exp(-Math.pow((latN - .3) / .3, 2));
              const cleft = (1 - bell(latN, 0, .08)) * bell(t, .68, .16);
              r = pec * .07 - cleft * .04;
            } else if (t > .2 && t < .5) {
              r = Math.max(0, Math.sin((t - .2) / .3 * Math.PI * 5)) * .025; // abs
            }
            pos.setZ(i, pos.getZ(i) + r);
          }
        }
        g.computeVertexNormals();
      }
    }
  });
  // Raw height is 2.0 m (Box3 from the GLB accessors); normalize the BRUTE to
  // 2.7 m so it towers over the 2.15 m demons — heavy, slow, high HP/damage.
  template.scale.setScalar(2.7 / 2.0);
}

export function bruteActor() {
  if (!template) throw new Error('Brute model has not loaded yet');
  const model = skeletonClone(template), mixer = new T.AnimationMixer(model);
  const view = { root: model, mixer, actions: {}, current: 'Idle', isBrute: true, demon: true, bruteState: 'live', eyes: null };
  addBruteDetail(model, view);
  // Step 54 (Fable Q3): shared 12-bone rig — brute is wider/slower, faces +Z.
  attachRig(view, model, { label: 'brute', speed: 0.8, amp: 1.15, forward: 1 });
  const actions = view.actions;
  for (const clip of clips) actions[(clip.name || '').split('|').pop()] = mixer.clipAction(clip);
  actions.Idle.play();
  // Ember eyes sit on the brute's brow ridge, inside the template scale, so
  // positions are divided by it (2.7/2.0 = 1.35).
  const s = 2.7 / 2.0;
  view.eyes = demonEyes(.16 / s, 1.82 / s, .30 / s, 1.5 / s, 1, false, null, 'brute');
  // Step 53 (Fable Q1): eyes ride the skull bone via a dedicated
  // InnerHeadMount — root-parented eyes floated off the brow during walk/
  // attack (same pattern as the procedural demon, world.js actor()).
  // mountLocal = skullWorld^-1 × modelWorld, decomposed (NOT
  // setFromRotationMatrix — the skull world matrix carries the armature
  // scale, and a pure-rotation read distorts the mount). The mount's world
  // matrix equals the model's at rest, so the rest seat is EXACTLY the old
  // (±.16/s, 1.82/s, .30/s) — no hand-tuned numbers, no per-frame recompute.
  // The counter-scale lives on the mount, NOT on the eyes mesh — eyeFlicker
  // owns eyes.scale. There is no per-frame eye-position update to delete:
  // the old code never repositioned the eyes (only eyeFlicker's scale/
  // opacity ran), so the float came from the root parenting alone.
  // attach() runs at spawn, before the mixer advances (Idle.play() above
  // does not pose until mixer.update), so the rest pose is the bind pose.
  const skull = view.skullBone;
  if (skull) {
    model.updateMatrixWorld(true);
    _bruteMountM.copy(skull.matrixWorld).invert().multiply(model.matrixWorld);
    const mount = new T.Group(); mount.name = 'InnerHeadMount';
    _bruteMountM.decompose(mount.position, mount.quaternion, mount.scale);
    skull.add(mount); mount.add(view.eyes);
  } else model.add(view.eyes);
  return view;
}

// Clip-driven state machine; pose() from world.js does not apply to brutes.
// Step 54 (Fable Q3): `hit` (7th arg, sim e.hit frames, 0 when unwired) feeds
// the rig's hit-reaction clip; the rig update runs after every mixer.update
// so its bone offsets layer on top of the model's own clips.
export function animateBrute(a, dt, moving, flash, dead, special = 0, hit = 0) {
  const next = dead > 0 ? 'Dying' : special > 0 ? 'Special' : flash > 0 ? 'Attack' : moving ? 'Walk' : 'Idle';
  const rigIn = { moving, attacking: flash > 0 || special > 0, dead: dead > 0, hit };
  if (a.bruteState === 'dying') { a.mixer.update(dt); updateRig(a, dt, rigIn); return; }
  if (dead > 0) { a.bruteState = 'dying'; a.actions[next].reset().play(); a.current = next; a.mixer.update(dt); updateRig(a, dt, rigIn); return; }
  if (next !== a.current) {
    const from = a.actions[a.current];
    a.actions[next].reset().fadeIn(.18).play();
    from.fadeOut(.18);
    a.current = next;
  }
  a.mixer.update(dt);
  updateRig(a, dt, rigIn);
}
