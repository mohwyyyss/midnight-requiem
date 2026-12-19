import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import bodyGlbUrl from '../assets/models/quaternius-adventurer.glb';
import demonGlbUrl from '../assets/models/quaternius-demon.glb';
import { loadMocapLibrary, retargetClips, makeMocapDriver } from './mocap.js';

let template, demonTemplate;
// Quaternius rigs use Blender-style bone names; the game pipeline (mocap
// retarget map, weapon attachment, foot planting) keys on the canonical
// mannequin names — rename at load so every downstream system is untouched.
// Step 33 correction: the RAW glTF JSON has dotted names (Shoulder.L ...),
// but GLTFLoader sanitizes node names (PropertyBinding.sanitizeNodeName
// strips [] . : /), so at RUNTIME the bones are DOT-LESS (ShoulderL,
// UpperArmL, PTL, Index1L). The dot-less keys below are the correct runtime
// keys; dotted keys never match and broke the load (hand_l missing).
const HERO_BONES = {
  'Hips': 'pelvis', 'Abdomen': 'spine_01', 'Torso': 'spine_02', 'Chest': 'spine_03', 'Neck': 'neck_01', 'Head': 'Head',
  'ShoulderL': 'clavicle_l', 'ShoulderR': 'clavicle_r',
  'UpperArmL': 'upperarm_l', 'UpperArmR': 'upperarm_r',
  'LowerArmL': 'lowerarm_l', 'LowerArmR': 'lowerarm_r',
  'WristL': 'hand_l', 'WristR': 'hand_r',
  'UpperLegL': 'thigh_l', 'UpperLegR': 'thigh_r',
  'LowerLegL': 'calf_l', 'LowerLegR': 'calf_r',
  'FootL': 'foot_l', 'FootR': 'foot_r', 'PTL': 'ball_l', 'PTR': 'ball_r',
};
for (const dig of [['Thumb', 'thumb'], ['Index', 'index'], ['Middle', 'middle'], ['Ring', 'ring'], ['Pinky', 'pinky']])
  for (let seg = 1; seg <= 3; seg++) for (const side of ['L', 'R'])
    HERO_BONES[`${dig[0]}${seg}${side}`] = `${dig[1]}_0${seg}_${side.toLowerCase()}`;
// Step 33: same sanitization on the demon (Arm.L -> ArmL, Leg.L -> LegL at
// runtime) — the dot-less keys below are the runtime names.
const DEMON_BONES = { 'Root': 'pelvis', 'Body': 'spine_03', 'Head': 'Head', 'ArmL': 'upperarm_l', 'ArmR': 'upperarm_r', 'LegL': 'thigh_l', 'LegR': 'thigh_r' };
function renameBones(scene, map) {
  scene.traverse(o => { if (o.isBone && map[o.name]) o.name = map[o.name]; });
}
// One shared matte material for every merged demon body: the per-part colors
// are baked into vertex colors at merge time, so N demons cost N draw calls
// (plus their eye glints) instead of ~10N. This flattens the draw-call curve
// that was near-linear at ~9 calls per demon.
let demonMat = {};
// Procedural fabric weave for Dante's coat: white-gray speckle + thread grid,
// multiplied by the red base color, so the coat reads as dyed wool instead of
// flat plastic. Shared across actors; repeat breaks up any tiling look.
let coatTex = null;
function getCoatTex() {
  if (coatTex) return coatTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f2f0ee'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 7000; i++) {
    const v = 178 + (Math.random() * 70 | 0);
    g.fillStyle = `rgb(${v},${v - 8},${v - 14})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1);
  }
  for (let y = 0; y < 128; y += 3) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(0, y, 128, 1); }
  for (let x = 0; x < 128; x += 3) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x, 0, 1, 128); }
  // broad shading blotches so light breaks across the fabric
  for (let i = 0; i < 24; i++) {
    const r = 8 + Math.random() * 18;
    const gr = g.createRadialGradient(Math.random() * 128, Math.random() * 128, 0, 0, 0, r);
    gr.addColorStop(0, 'rgba(255,255,255,.06)'); gr.addColorStop(1, 'rgba(0,0,0,.08)');
    g.fillStyle = gr; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, r, 0, 7); g.fill();
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(4, 4); t.colorSpace = T.SRGBColorSpace;
  return coatTex = t;
}
// Hair strand streaks: vertical light/dark lines give the cap real direction.
let hairTex = null;
function getHairTex() {
  if (hairTex) return hairTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  // Layer 1: broad soft tone bands so neighbours never read as identical tubes
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 128;
    const w = 6 + Math.random() * 14;
    const v = 105 + Math.random() * 90 | 0;
    g.strokeStyle = `rgba(${v},${v},${v + 8},${.12 + Math.random() * .18})`;
    g.lineWidth = w; g.beginPath();
    g.moveTo(x, -8); g.bezierCurveTo(x + (Math.random() - .5) * 18, 42, x + (Math.random() - .5) * 12, 86, x + (Math.random() - .5) * 8, 136);
    g.stroke();
  }
  // Layer 2: the original streaks — fine bright/dark strands
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 128;
    const w = .6 + Math.random() * 1.6;
    const v = 120 + Math.random() * 120 | 0;
    g.strokeStyle = `rgba(${v},${v},${v + 8},${.25 + Math.random() * .5})`;
    g.lineWidth = w; g.beginPath();
    g.moveTo(x, -6); g.bezierCurveTo(x + (Math.random() - .5) * 14, 42, x + (Math.random() - .5) * 10, 86, x + (Math.random() - .5) * 6, 134);
    g.stroke();
  }
  // Layer 3: hairline flyaways crossing the streaks — breaks the parallel-line
  // look that made close-ups read as a comb pattern
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 128, v = 140 + Math.random() * 100 | 0;
    g.strokeStyle = `rgba(${v},${v},${v + 8},${.1 + Math.random() * .25})`;
    g.lineWidth = .5; g.beginPath();
    g.moveTo(x, Math.random() * 128);
    g.quadraticCurveTo(x + (Math.random() - .5) * 24, Math.random() * 128, x + (Math.random() - .5) * 30, Math.random() * 128);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(2, 2); t.colorSpace = T.SRGBColorSpace;
  return hairTex = t;
}
// Shared strand-clump geometry: ~90 thin tubes in 8 clumps fanning from the
// scalp (denser toward the back and sides, like hair actually grows). Each
// strand tapers to a fine tip and droops; merged into one mesh per actor.
let strandGeo = null;
function getStrandGeo() {
  if (strandGeo) return strandGeo;
  const parts = [];
  // Under-layer: short fine strands spread over the whole scalp disk so the
  // cap mesh never shows through between the long clumps at close range.
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * .16;
    const sx = Math.cos(a) * r, sz = Math.sin(a) * r;
    const L = .14 + Math.random() * .22;
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(sx * .7, .08, sz * .7),
      new T.Vector3(sx * 1.5, .12 + L * .5, sz * 1.5),
      new T.Vector3(sx * 1.9, .16 + L, sz * 1.9),
    ]);
    parts.push(new T.TubeGeometry(curve, 4, .009 + Math.random() * .004, 4, false).toNonIndexed());
  }
  for (let c = 0; c < 8; c++) {
    const ca = (c / 8) * Math.PI * 2 + Math.random() * .45;
    const cr = .045 + Math.random() * .095;
    const clumpLen = .75 + Math.random() * .55;
    const n = 9 + (Math.random() * 5 | 0);
    for (let i = 0; i < n; i++) {
      const a = ca + (Math.random() - .5) * .55, r = cr + (Math.random() - .5) * .055;
      const sx = Math.cos(a) * r, sz = Math.sin(a) * r;
      const L = clumpLen * (.72 + Math.random() * .5);
      const droop = (0.05 + Math.random() * .08) * L;
      const curve = new T.CatmullRomCurve3([
        new T.Vector3(sx * .8, .1, sz * .8),
        new T.Vector3(sx * (1.3 + L * .5), .1 + L * .16, sz * (1.3 + L * .5)),
        new T.Vector3(sx * (1.6 + L), .19 + L * .1 - droop, sz * (1.6 + L) + Math.sin(a) * .05),
        new T.Vector3(sx * (1.7 + L * 1.3), .22 - Math.abs(Math.cos(a)) * .08 - droop * 2.1, sz * (1.7 + L * 1.3)),
      ]);
      const tube = new T.TubeGeometry(curve, 7, .011 + Math.random() * .005, 4, false).toNonIndexed();
      // taper: pull each ring of the tube toward the curve so the tip is a
      // fraction of the root width (TubeGeometry alone is constant-width)
      const samples = curve.getSpacedPoints(8);
      const p = tube.attributes.position;
      const v = new T.Vector3();
      const cp = new T.Vector3();
      for (let vi = 0; vi < p.count; vi++) {
        v.fromBufferAttribute(p, vi);
        let t = 1, best = Infinity;
        for (let s = 0; s < samples.length; s++) {
          const d = v.distanceToSquared(samples[s]);
          if (d < best) { best = d; t = s / (samples.length - 1); }
        }
        cp.copy(samples[Math.round(t * (samples.length - 1))]);
        v.sub(cp).multiplyScalar(1 - .72 * t).add(cp);
        p.setXYZ(vi, v.x, v.y, v.z);
      }
      parts.push(tube);
    }
  }
  return strandGeo = mergeGeometries(parts, false);
}
// For world.js: the coat tail panels share Dante's weave texture.
function coatTexture() { return getCoatTex(); }
export { coatTexture };

// Per-variant demon materials: one cached material per kind (never per enemy,
// so draw calls stay flat). The fresnel rim doubles as the distance color read
// — base demons stay pale red, FAST runners carry a bright amber rim, BRUTEs
// get their violet read on their own hide material in demon-brute.js. These
// rim colors are the BODY read; the telegraph glow colors are separate.
function getDemonMat(kind = 'base') {
  demonMat[kind] = demonMat[kind] || null;
  if (!demonMat[kind]) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: .95, envMapIntensity: .25 });
    m.normalMap = getSkinNormalTex();
    m.normalScale = new T.Vector2(1.6, 1.6);
    m.emissive = new T.Color(0x330000); m.emissiveIntensity = .15;
    // Fresnel rim: edge glow that only lights grazing angles, so the spike
    // crown silhouettes separately AND the variant reads from far away.
    const [r, g, b, k] = kind === 'fast' ? [1.0, .68, .2, 1.25] : [.42, .1, .07, .55];
    m.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.4);
        totalEmissiveRadiance += vec3(${r}, ${g}, ${b}) * rim * ${k};`);
    };
    demonMat[kind] = m;
  }
  // FAST demons each get their own material clone so the motion pulse can be
  // driven per-actor from the render loop (base/brute share the cached one).
  if (kind === 'fast') {
    const clone = demonMat[kind].clone();
    clone.emissive = new T.Color(0xffb03a);
    clone.emissiveIntensity = 0;
    clone.userData.pulsed = true;
    return clone;
  }
  return demonMat[kind];
}
// Procedural skin normal map: two octaves of value noise turned into tangent-
// space normals on a canvas — pores and creases so demon skin keeps volume in
// deep shadow instead of reading as flat clay. CC0-free (generated at runtime).
let skinNormalTex = null;
function getSkinNormalTex() {
  if (skinNormalTex) return skinNormalTex;
  const S = 256, hgt = new Float32Array(S * S);
  const val = (x, y, s) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const h = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return h(xi, yi) * (1 - u) * (1 - v) + h(xi + 1, yi) * u * (1 - v) + h(xi, yi + 1) * (1 - u) * v + h(xi + 1, yi + 1) * u * v;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    // Anatomical, given the box unwrap: V is the part's height fraction
    // (0 = feet/root end, 1 = top), U is around the part. Joint bands at
    // shoulder/hip (~.72), elbow/knee (~.45), wrist/ankle (~.18) get deep
    // crease clusters; between joints the relief is fine muscle pores, and
    // the belly band (~.6) gets horizontal strain creases.
    const pores = val(u * 14, v * 10, 1) * .5 + val(u * 30, v * 22, 2) * .22;
    let relief = pores;
    const joint = (c, w, depth) => { const d = Math.abs(v - c); if (d < w) relief -= (1 - d / w) * (1 - d / w) * depth * (.7 + val(u * 6, v * 6, 9) * .6); };
    joint(.72, .07, 1.0); joint(.45, .06, .85); joint(.18, .05, .7);
    const belly = Math.abs(v - .6); if (belly < .05) relief -= (1 - belly / .05) * .35 * Math.sin(u * 20 + val(u, v, 4) * 3) * .5;
    hgt[y * S + x] = relief;
  }
  // Contrast-boost the height field before normal extraction so folds read
  // from gameplay distance, not just macro shots.
  const mn = Math.min(...hgt);
  const mx = Math.max(...hgt);
  const span = mx - mn || 1;
  for (let i = 0; i < hgt.length; i++) hgt[i] = (hgt[i] - mn) / span * 2 - 1;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), str = 3.2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = hgt[y * S + (x + 1) % S] - hgt[y * S + (x + S - 1) % S];
    const dy = hgt[((y + 1) % S) * S + x] - hgt[((y + S - 1) % S) * S + x];
    let nx = -dx * str, ny = -dy * str, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = (y * S + x) * 4;
    img.data[o] = (nx * .5 + .5) * 255; img.data[o + 1] = (ny * .5 + .5) * 255; img.data[o + 2] = (nz * .5 + .5) * 255; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 1); // unwrap is per-part; no tiling
  return skinNormalTex = t;
}
function mergeDemonParts(model, skinTint = 1, kind = 'base') {
  const parts = [];
  model.updateMatrixWorld(true);
  model.traverse(o => { if (o.isSkinnedMesh && o.visible) parts.push(o); });
  if (parts.length < 2) return;
  const eyes = parts.find(p => /Eyes/.test(p.name));
  const body = parts.filter(p => p !== eyes);
  const tint = (.85 + ((model.id * 2654435761 >>> 0) % 1000) / 1000 * .3) * skinTint;
  const rel = new T.Matrix4();
  const keep = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'color'];
  // Part classification for the silhouette pass: compute each part's bbox in
  // model space, then tag the topmost (head), the largest remaining (torso)
  // and the rest (limbs) — the asset's parts have generic node names.
  const fwd = new T.Vector3();
  if (eyes) { eyes.getWorldPosition(fwd); model.worldToLocal(fwd); }
  const fwdZ = fwd.z >= 0 ? 1 : -1;
  const pBoxes = body.map(p => {
    const b = new T.Box3().setFromBufferAttribute(p.geometry.attributes.position);
    b.applyMatrix4(p.matrixWorld); return b;
  });
  const gLo = Math.min(...pBoxes.map(b => b.min.y)), gHi = Math.max(...pBoxes.map(b => b.max.y));
  const gH = Math.max(.001, gHi - gLo);
  const sizes = new T.Vector3(); const pVol = pBoxes.map(b => { b.getSize(sizes); return sizes.x * sizes.y * sizes.z; });
  let torsoIdx = -1, headIdx = -1, headF = -1, bestVol = -1;
  pBoxes.forEach((b, i) => { const f = ((b.min.y + b.max.y) / 2 - gLo) / gH; if (f > headF) { headF = f; headIdx = i; } });
  pVol.forEach((v, i) => { if (i !== headIdx && v > bestVol) { bestVol = v; torsoIdx = i; } });
  let merged = null;
  try {
    const geoms = body.map(p => {
      // bake the part's transform into model space so the merged geometry
      // lines up with the shared skeleton's bind pose
      rel.copy(p.matrixWorld);
      const g = p.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(rel);
      // Anatomical unwrap: box-project each part's UVs by its dominant world
      // axis (torso → front projection, limbs → length-wise), then tag the
      // V coordinate with the part's height fraction, so the normal map's fold
      // bands land on torso/limb anatomy instead of tiling uniformly.
      {const pos=g.attributes.position,nrm=g.attributes.normal,uv=g.attributes.uv;
       g.computeBoundingBox();const bb=g.boundingBox,size=new T.Vector3();bb.getSize(size);
       const axis=size.x>size.y*1.2&&size.x>size.z*1.2?0:size.z>size.y*1.2&&size.z>size.x*1.2?2:1;
       for(let i=0;i<pos.count;i++){
        const px=pos.getX(i),py=pos.getY(i),pz=pos.getZ(i);
        const f=axis===0?(py-bb.min.y)/Math.max(.001,size.y):axis===1?(pz-bb.min.z)/Math.max(.001,size.z):(px-bb.min.x)/Math.max(.001,size.x);
        uv.setXY(i,f,(py-bb.min.y)/Math.max(.001,size.y));
       }}
      const col = p.material.color;
      // Geometric silhouette displacement — the outline itself changes, not
      // just the shading: beast hump + chest bulge on the torso, a spiked
      // spine crest along the back midline, brow ridge on the head, and
      // tendon ridges on the limbs. Applied to the bind pose so skinning
      // carries the relief through every animation.
      {
        const gi = body.indexOf(p);
        const isHead = gi === headIdx, isTorso = gi === torsoIdx;
        const pos = g.attributes.position, nrm = g.attributes.normal;
        g.computeBoundingBox();
        const bb = g.boundingBox, size = new T.Vector3(); bb.getSize(size);
        const axis = size.x > size.y * 1.2 && size.x > size.z * 1.2 ? 0 : size.z > size.y * 1.2 && size.z > size.x * 1.2 ? 2 : 1;
        const bbX = (bb.min.x + bb.max.x) / 2, bbZ = (bb.min.z + bb.max.z) / 2;
        const span = Math.max(.02, Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z));
        const bell = (x, c, w) => { const u = (x - c) / w; return Math.exp(-u * u); };
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const pz = pos.getZ(i);
          const nx = nrm.getX(i);
          const ny = nrm.getY(i);
          const nz = nrm.getZ(i);
          const t = (py - bb.min.y) / Math.max(.001, size.y);
          const facing = axis === 1 ? nz * fwdZ : (axis === 0 ? -nz * fwdZ : -nx * fwdZ);
          let d = 0;
          if (isTorso) {
            // Round 53: reshape the torso BASE SHAPE in-plane (x/z, bind pose —
            // skinning carries it through every clip), not just add relief:
            // pinched waist, flared chest, V-taper to the shoulders so the
            // silhouette reads humanoid-muscular instead of a box. Only for a
            // y-dominant part (the torso's long axis is its spine).
            if (axis === 1) {
              const cx = px - bbX, cz = pz - bbZ;
              const waist = bell(t, .30, .17);   // narrowest at the lower abdomen
              const chest = bell(t, .66, .17);   // broadest at the pec line
              const taper = 1 - waist * .34 + chest * .22;
              const lats = bell(Math.abs(cx) / (span * .5), .55, .4); // deltoid cap flare
              // Round 56: front-facing definition — the head-on view only sees
              // the z push, so the chest gets a deep paired-pec relief with a
              // centre cleft, the belly horizontal ab ribs, and the flank a
              // lat ridge. All still vertices-only on the merged mesh.
              let frontRelief = 0;
              const latN = Math.abs(cx) / Math.max(.001, span * .5);
              if (facing > .1) {
                const pec = chest * Math.exp(-Math.pow((latN - .3) / .3, 2));
                const cleft = (1 - bell(latN, 0, .07)) * chest; // centre groove dips
                frontRelief = pec * .09 - cleft * .05;
                if (t > .18 && t < .5) frontRelief += Math.max(0, Math.sin((t - .18) / .32 * Math.PI * 5)) * .03; // ab ribs
                if (t > .5 && t < .78) frontRelief += Math.exp(-Math.pow((latN - .62) / .2, 2)) * chest * .04; // collar plate bones
              } else {
                // back: paired shoulder-blade plates
                frontRelief = bell(latN, .4, .25) * bell(t, .62, .15) * .05;
              }
              pos.setX(i, bbX + cx * taper * (1 + lats * .06));
              pos.setZ(i, bbZ + cz * taper + frontRelief * fwdZ);
              pos.setY(i, py + ny * d);
            }
            d += facing > 0 ? bell(t, .5, .3) * .07 : bell(t, .66, .22) * .11; // chest / back hump
            if (facing < -.2) { // low ridge under the spike crown (spikes are real geometry now)
              const mid = Math.abs((axis === 1 ? px - bbX : pz - bbZ)) / (span * .18);
              if (mid < 1) d += (1 - mid) * .04 * bell(t, .6, .32);
            }
            // belly segmentation: horizontal bands push out in a stack so the
            // gut reads as plated segments in silhouette from the side
            if (t > .18 && t < .48 && facing > -.15) {
              d += Math.max(0, Math.sin((t - .18) / .3 * Math.PI * 4)) * .028;
            }
          } else if (isHead) {
            d += facing > 0 ? bell(t, .7, .14) * .05 : bell(t, .4, .32) * .035; // brow / rear skull
          } else {
            const latC = (axis === 1 ? px - bbX : pz - bbZ) / span;
            d += Math.exp(-Math.pow((Math.abs(latC) - .35) / .16, 2)) * bell(t, .5, .45) * .028;
          }
          if (d > 0) pos.setXYZ(i, px + nx * d, py + ny * d, pz + nz * d);
        }
        // Round 57: lower-body reshape — leg parts (below the torso, long-axis
        // y) get a thigh taper, knee pinch and hip flare so the legs read as
        // anatomy instead of box columns. Vertex edit on the merged part;
        // skinning carries it through every clip.
        if (!isHead && !isTorso && axis === 1 && size.y > size.x) {
          const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
          for (let i = 0; i < pos.count; i++) {
            const t = (pos.getY(i) - bb.min.y) / Math.max(.001, size.y); // 0 foot → 1 hip
            const cxp = pos.getX(i) - cx, czp = pos.getZ(i) - cz;
            const hip = bell(t, .88, .18);        // flare where leg meets pelvis
            const thigh = bell(t, .68, .2);       // muscle mass upper leg
            const knee = bell(t, .38, .09);       // pinch at the knee joint
            const calf = bell(t, .25, .13);       // calf bulge
            const ankle = bell(t, .06, .08);      // ankle pinch
            const rad = 1 + hip * .3 + thigh * .22 - knee * .22 + calf * .14 - ankle * .18;
            pos.setX(i, cx + cxp * rad);
            pos.setZ(i, cz + czp * rad);
            // knee cap: small forward bump on the front face
            if (t > .3 && t < .48 && czp > 0) pos.setZ(i, pos.getZ(i) + bell(t, .39, .06) * .02);
          }
        }
      }
      const colors = new Float32Array(g.attributes.position.count * 3);
      // Round 59 final polish: per-vertex skin variation on the SAME color
      // attribute (no new geometry, no new draw calls). A triplanar hash
      // noise darkens creases and pits the big flat faces, an underside
      // ambient-occlusion gradient grounds the belly/legs, and a grime ramp
      // toward hooves/claws keeps the base from reading as one flat box.
      {
        const posArr = g.attributes.position, nrmArr = g.attributes.normal;
        const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
        const noise = (x, y, z) => {
          const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
          const xf = x - xi, yf = y - yi, zf = z - zi;
          const sm = t => t * t * (3 - 2 * t);
          const u = sm(xf), v = sm(yf), w = sm(zf);
          const lerp = (a, b, k) => a + (b - a) * k;
          const c000 = hash(xi, yi, zi), c100 = hash(xi + 1, yi, zi), c010 = hash(xi, yi + 1, zi), c110 = hash(xi + 1, yi + 1, zi);
          const c001 = hash(xi, yi, zi + 1), c101 = hash(xi + 1, yi, zi + 1), c011 = hash(xi, yi + 1, zi + 1), c111 = hash(xi + 1, yi + 1, zi + 1);
          return lerp(lerp(lerp(c000, c100, u), lerp(c010, c110, u), v), lerp(lerp(c001, c101, u), lerp(c011, c111, u), v), w);
        };
        g.computeBoundingBox();
        const bbd = g.boundingBox, sz = new T.Vector3(); bbd.getSize(sz);
        for (let i = 0; i < posArr.count; i++) {
          const px = posArr.getX(i), py = posArr.getY(i), pz = posArr.getZ(i);
          const vy = (py - bbd.min.y) / Math.max(.001, sz.y);
          const scale = Math.max(sz.x, sz.y, sz.z);
          const n1 = noise(px / scale * 7, py / scale * 7, pz / scale * 7);
          const n2 = noise(px / scale * 18 + 5, py / scale * 18, pz / scale * 18 + 5);
          // crease mottling + fine pits
          let k = .88 + n1 * .2 + (n2 - .5) * .1;
          // underside AO: belly and inner legs sit darker
          const nyv = nrmArr.getY(i);
          if (nyv < .1) k *= .82 + nyv * 1.2;
          // grime ramp toward the extremities (hooves/claws)
          if (vy < .3) k *= .8 + vy * .66;
          colors[i * 3] = col.r * tint * k;
          colors[i * 3 + 1] = col.g * tint * k;
          colors[i * 3 + 2] = col.b * tint * k;
        }
      }
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
      return g.index ? g.toNonIndexed() : g;
    });
    // Spike crown: 7 discrete low-poly cone spikes along the back midline,
    // appended to the merged geometry and weighted fully to the spine bones so
    // skinning carries them through every animation. Separated bases + varied
    // lengths give each spike its own silhouette; pale bone vertex color and
    // the material's fresnel rim make them read individually at gameplay
    // distance instead of blurring into one ridge.
    if (torsoIdx >= 0 && geoms[torsoIdx]?.boundingBox) {
      const skel = body[0].skeleton;
      const boneIdx = name => skel.bones.findIndex(b => b.name === name);
      const iSp3 = boneIdx('spine_03'), iSp2 = boneIdx('spine_02');
      if (iSp3 >= 0 && iSp2 >= 0) {
        const tb = geoms[torsoIdx].boundingBox, ts = new T.Vector3(); tb.getSize(ts);
        const backZ = fwdZ > 0 ? tb.min.z : tb.max.z;
        const midX = (tb.min.x + tb.max.x) / 2;
        const jit = ((model.id * 2654435761 >>> 0) % 1000) / 1000;
        for (let s = 0; s < 7; s++) {
          const f = s / 6;                                     // 0 = shoulders, 1 = mid back
          const y = tb.min.y + ts.y * (.78 - .34 * f);         // upper back band
          const len = (.11 + .05 * Math.sin(s * 2.3 + jit * 6.3)) * (1 - .3 * f);
          const rad = .028 + .012 * (((s * 37 + jit * 91) % 1));
          const g = new T.ConeGeometry(rad, len, 5, 4);        // 4 height segments so the tip can bend
          { // slight recurve: only the outer tip bows along +Z (the spike's
            // outward normal before rotation), quadratic falloff from the base
            const pos = g.attributes.position;
            for (let vi = 0; vi < pos.count; vi++) {
              const py = pos.getY(vi), t = Math.max(0, (py - len * .35) / (len * .65));
              pos.setZ(vi, pos.getZ(vi) + t * t * len * .3);
            }
          }
          g.translate(0, len / 2, 0);                          // base at origin, tip +Y
          g.rotateX(-fwdZ * (Math.PI / 2 - .35));              // tip out of the back, tilted up
          g.translate(midX + (s % 2 ? .012 : -.012), y, backZ + fwdZ * .02); // base embedded just inside the back
          const n = g.attributes.position.count;
          const si = new Uint16Array(n * 4); for (let i = 0; i < n; i++) si[i * 4] = f < .4 ? iSp3 : iSp2;
          g.setAttribute('skinIndex', new T.BufferAttribute(si, 4));
          const sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[i * 4] = 1;
          g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
          const col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { col[i * 3] = .62; col[i * 3 + 1] = .54; col[i * 3 + 2] = .48; }
          g.setAttribute('color', new T.BufferAttribute(col, 3));
          const ng = g.toNonIndexed(); ng.computeVertexNormals(); // flat facets per spike
          geoms.push(ng);
        }
      }
    }
    // Armor plates: bone-colored chest plate, paired shoulder pauldrons and
    // belly bands, appended to the merged geometry and weighted to spine /
    // shoulder bones so skinning carries them through every animation. These
    // are what make the torso silhouette read as armored at wave-1 distance —
    // displacement alone is too soft an outline.
    if (torsoIdx >= 0 && geoms[torsoIdx]?.boundingBox) {
      const skel = body[0].skeleton;
      const boneIdx = name => skel.bones.findIndex(b => b.name === name);
      const iSp3 = boneIdx('spine_03'), iSp2 = boneIdx('spine_02'), iSp1 = boneIdx('spine_01');
      const iSL = boneIdx('upperarm_l') >= 0 ? boneIdx('upperarm_l') : boneIdx('arm_l');
      const iSR = boneIdx('upperarm_r') >= 0 ? boneIdx('upperarm_r') : boneIdx('arm_r');
      const tb = geoms[torsoIdx].boundingBox, ts = new T.Vector3(); tb.getSize(ts);
      const midX = (tb.min.x + tb.max.x) / 2;
      const frontZ = fwdZ > 0 ? tb.max.z : tb.min.z;
      const backZ2 = fwdZ > 0 ? tb.min.z : tb.max.z;
      const armorCol = new T.Color(.58, .5, .44); // weathered bone-plate
      const plate = (geo, boneI, col = armorCol) => {
        const n = geo.attributes.position.count;
        const si = new Uint16Array(n * 4); for (let i = 0; i < n; i++) si[i * 4] = boneI;
        geo.setAttribute('skinIndex', new T.BufferAttribute(si, 4));
        const sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[i * 4] = 1;
        geo.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
        const cc = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cc[i * 3] = col.r; cc[i * 3 + 1] = col.g; cc[i * 3 + 2] = col.b; }
        geo.setAttribute('color', new T.BufferAttribute(cc, 3));
        const ng = geo.toNonIndexed(); ng.computeVertexNormals(); // flat facets read as hammered plate
        geoms.push(ng);
      };
      const sk = skel.bones;
      const shoulderL = iSL >= 0 ? new T.Vector3().setFromMatrixPosition(sk[iSL].matrixWorld) : null;
      const shoulderR = iSR >= 0 ? new T.Vector3().setFromMatrixPosition(sk[iSR].matrixWorld) : null;
      const toModel = v => v.clone().applyMatrix4(new T.Matrix4().copy(body[0].matrixWorld).invert());
      const chestY = tb.min.y + ts.y * .72;
      // chest plate: two stacked tapered boxes on the chest front, beveled by
      // scaling the lower edge vertices inward (silhouette V)
      if (iSp2 >= 0) {
        for (const [yy, w, h] of [[chestY + ts.y * .1, ts.x * .62, ts.y * .17], [chestY - ts.y * .06, ts.x * .5, ts.y * .15]]) {
          const g = new T.BoxGeometry(w, h, .045, 2, 1, 1);
          { const p = g.attributes.position; // taper: bottom edge narrower + pushed out
            for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * .72); p.setZ(i, p.getZ(i) + .012); }
          }
          g.translate(midX, yy, frontZ + fwdZ * .01);
          plate(g, iSp2);
        }
      }
      // shoulder pauldrons: half-dome caps over each shoulder joint
      for (const [sh, bi, sd] of [[shoulderL, iSL, -1], [shoulderR, iSR, 1]]) {
        if (!sh || bi < 0) continue;
        const mp = toModel(sh);
        const g = new T.SphereGeometry(ts.x * .19, 8, 5, 0, Math.PI * 2, 0, Math.PI * .55);
        g.scale(1.15, .8, 1);
        g.rotateZ(sd * -.25); // tilt out over the deltoid
        g.translate(mp.x, mp.y + ts.y * .04, mp.z);
        plate(g, bi);
        // pauldron spike: one cone per shoulder, outward
        const s = new T.ConeGeometry(.03, ts.y * .16, 5);
        s.translate(0, ts.y * .08, 0); s.rotateZ(sd * .8);
        s.translate(mp.x + sd * ts.x * .16, mp.y + ts.y * .1, mp.z);
        plate(s, bi);
      }
      // belly bands: three horizontal half-cylinder hoops over the gut
      if (iSp1 >= 0 || iSp2 >= 0) {
        const bi = iSp1 >= 0 ? iSp1 : iSp2;
        for (let b = 0; b < 3; b++) {
          const yy = tb.min.y + ts.y * (.36 + b * .1);
          const g = new T.CylinderGeometry(ts.x * (.34 - b * .015), ts.x * (.34 - b * .015), .035, 10, 1, true);
          g.translate(midX, yy, (frontZ + backZ2) / 2);
          plate(g, bi);
        }
      }
    }
    // Round 50: claw set — three curved talons per hand, appended to the merged
    // geometry and weighted to the hand bones so the fists grow hooked black
    // claws that ride the swing animations.
    {
      const skel = body[0].skeleton;
      const boneIdx = name => skel.bones.findIndex(b => b.name === name);
      for (const handName of ['hand_l', 'hand_r']) {
        const hi = boneIdx(handName);
        if (hi < 0) continue;
        const hb = skel.bones[hi];
        hb.updateMatrixWorld(true);
        const wp = new T.Vector3(); hb.getWorldPosition(wp);
        if (!body[0].geometry.boundingBox) body[0].geometry.computeBoundingBox();
        const rel = wp.clone().applyMatrix4(new T.Matrix4().copy(body[0].matrixWorld).invert()); // hand pos in merged model space
        for (let c = 0; c < 3; c++) {
          const side = handName.endsWith('_l') ? -1 : 1;
          const g = new T.ConeGeometry(.022, .12 + .02 * c, 5, 3);
          { // hook the talon: tip bends toward the palm side
            const pos = g.attributes.position;
            for (let vi = 0; vi < pos.count; vi++) {
              const t = Math.max(0, pos.getY(vi)) / .14;
              pos.setX(vi, pos.getX(vi) + t * t * .045 * side);
            }
          }
          g.translate(0, .055, 0); // base at origin, tip +Y
          g.rotateZ(side * 1.35);  // point fingers-forward/down off the fist
          g.translate(rel.x + side * .01, rel.y - .04 + c * .045, rel.z + .02 - c * .01);
          const n = g.attributes.position.count;
          const si = new Uint16Array(n * 4); for (let i = 0; i < n; i++) si[i * 4] = hi;
          g.setAttribute('skinIndex', new T.BufferAttribute(si, 4));
          const sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[i * 4] = 1;
          g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
          const col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { col[i * 3] = .16; col[i * 3 + 1] = .14; col[i * 3 + 2] = .13; }
          g.setAttribute('color', new T.BufferAttribute(col, 3));
          const ng = g.toNonIndexed(); ng.computeVertexNormals();
          geoms.push(ng);
        }
      }
    }
    merged = mergeGeometries(geoms, false);
    if (merged) merged.userData.owned = true; // per-actor merged geometry — disposable with the actor
  } catch { merged = null; }
  if (!merged) return;
  const mesh = new T.SkinnedMesh(merged, getDemonMat(kind));
  mesh.name = 'DemonMerged';
  mesh.skeleton = body[0].skeleton;
  mesh.bind(body[0].skeleton, new T.Matrix4());
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.userData.asset = 'Quaternius · glTF · CC0';
  for (const p of parts) if (p !== eyes) p.parent?.remove(p);
  if (eyes) eyes.parent?.remove(eyes), model.add(eyes); // reparent to root so the eyes survive part removal
  model.add(mesh);
}
// Licence boot-fix (2026-12-19): procedural fallback templates so stripping
// or failing either Quaternius GLB can never break boot. Contract with the
// rest of characterMesh()/world.js actor(): canonical bone names (pelvis,
// spine_01..03, neck_01, Head, clavicle/upperarm/lowerarm/hand_l|r,
// thigh/calf/foot/ball_l|r), A-pose arms along +/-X (the procedural
// animator pulls them down), front facing +Z (characterMesh rotates the
// model PI, so the face ends at -Z like the GLB templates), height ~1.85 m
// (characterMesh auto-scales every template to 2.05 m). Meshes are plain
// (non-skinned) and parented to bones: mergeDemonParts() early-returns
// (<2 skinned meshes), the mocap retarget is skipped (no skeleton), and
// animate() drives the bones directly. Material names Body/Hair/Skin/Legs
// route through the same styling branches as the GLB template.
export const characterFallbackState = { hero: 'unloaded', demon: 'unloaded' };
function proceduralTemplate(demon) {
  const root = new T.Group();
  root.name = demon ? 'ProceduralDemon' : 'ProceduralHero';
  root.userData.assetLabel = 'Procedural fallback (project code)';
  const bulk = demon ? 1.55 : 1;
  const bone = (name, parent, x, y, z = 0) => {
    const b = new T.Bone(); b.name = name; b.position.set(x, y, z);
    parent.add(b); return b;
  };
  const part = (parent, geo, matName, name, x, y, z = 0, rz = 0) => {
    const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .8 });
    mat.name = matName;
    const m = new T.Mesh(geo, mat); m.name = name;
    m.position.set(x, y, z); m.rotation.z = rz;
    parent.add(m); return m;
  };
  const capsule = (r, len) => new T.CapsuleGeometry(r, len, 4, 10);
  const pelvis = bone('pelvis', root, 0, .98);
  const spine1 = bone('spine_01', pelvis, 0, .14);
  const spine2 = bone('spine_02', spine1, 0, .14);
  const spine3 = bone('spine_03', spine2, 0, .14);
  const neck = bone('neck_01', spine3, 0, .16);
  const head = bone('Head', neck, 0, .12);
  // Torso + pelvis block (Body styling: red coat / civilian colour / demon hide)
  part(pelvis, new T.BoxGeometry(.40 * bulk, .66, .24 * bulk), 'Body', 'Body', 0, .30);
  part(pelvis, new T.BoxGeometry(.36 * bulk, .20, .22 * bulk), 'Legs', 'Legs', 0, -.02);
  // Head, hair cap, face marker on +Z
  part(head, new T.SphereGeometry(.135 * (demon ? 1.25 : 1), 18, 14), 'Skin', 'Head', 0, .08);
  const hair = part(head, new T.SphereGeometry(.145 * (demon ? 1.25 : 1), 18, 12), 'Hair', 'Hair', 0, .115, -.025);
  hair.scale.set(1, .82, 1);
  if (demon) { // back spikes + brow ridge carry the demon silhouette
    for (let i = 0; i < 5; i++)
      part(spine3, new T.ConeGeometry(.045, .30 - i * .035, 6), 'Body', 'Spike', 0, .10 - i * .13, -.20 * bulk, 0)
        .rotation.x = -.7;
    part(head, new T.BoxGeometry(.30, .07, .10), 'Body', 'Brow', 0, .13, .13);
  }
  for (const [side, s] of [['l', 1], ['r', -1]]) {
    const clav = bone('clavicle_' + side, spine3, s * .10 * bulk, .10);
    const upper = bone('upperarm_' + side, clav, s * .14 * bulk, 0);
    part(upper, capsule(.075 * bulk, .20), demon ? 'Body' : 'Body', 'Arm', s * .15, 0, 0, Math.PI / 2);
    const lower = bone('lowerarm_' + side, upper, s * .30, 0);
    part(lower, capsule(.06 * bulk, .18), demon ? 'Body' : 'Skin', 'Forearm', s * .14, 0, 0, Math.PI / 2);
    const hand = bone('hand_' + side, lower, s * .29, 0);
    part(hand, new T.BoxGeometry(.09, .16, .05), 'Skin', 'Hand', s * .04, -.03);
    if (demon) for (let c = 0; c < 3; c++)
      part(hand, new T.ConeGeometry(.018, .14, 5), 'Body', 'Claw', s * .10, -.05 + c * .05, 0, s * -1.9);
    const thigh = bone('thigh_' + side, pelvis, s * .11 * bulk, -.06);
    part(thigh, capsule(.095 * bulk, .28), 'Legs', 'Leg', 0, -.22);
    const calf = bone('calf_' + side, thigh, 0, -.44);
    part(calf, capsule(.07 * bulk, .28), 'Legs', 'Calf', 0, -.22);
    const foot = bone('foot_' + side, calf, 0, -.44);
    part(foot, new T.BoxGeometry(.11, .07, .26), 'Legs', 'Feet', 0, -.005, .06);
    bone('ball_' + side, foot, 0, -.02, .16);
  }
  root.updateMatrixWorld(true);
  return root;
}
export async function loadCharacters() {
  // Licence boot-fix: each GLB loads independently and NEVER rejects boot.
  // A stripped import (empty/invalid stub URL), a 404 or a parse failure
  // substitutes the procedural template for that actor only; the other
  // actor keeps its GLB. main.js:2458 may keep awaiting this in Promise.all.
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tryLoad = async (url, label) => {
    if (!url) { console.warn(`[characters] ${label} GLB stripped, procedural fallback`); return null; }
    try { return (await loader.loadAsync(url)).scene; }
    catch (err) {
      console.warn(`[characters] ${label} GLB failed (${err?.message || err}), procedural fallback`);
      return null;
    }
  };
  const [heroScene, demonScene] = await Promise.all([
    tryLoad(bodyGlbUrl, 'hero'), tryLoad(demonGlbUrl, 'demon')]);
  if (heroScene) { renameBones(heroScene, HERO_BONES); template = heroScene; characterFallbackState.hero = 'glb'; }
  else { template = proceduralTemplate(false); characterFallbackState.hero = 'procedural'; }
  if (demonScene) {
    renameBones(demonScene, DEMON_BONES); demonTemplate = demonScene;
    // Demon GLB is 2.69 m raw — normalize to 2.15 m (hero GLB is 1.83 m).
    demonTemplate.scale.setScalar(2.15 / 2.69);
    characterFallbackState.demon = 'glb';
  } else { demonTemplate = proceduralTemplate(true); characterFallbackState.demon = 'procedural'; }
  template.updateMatrixWorld(true);
  demonTemplate.updateMatrixWorld(true);
  try {
    await loadMocapLibrary();
  } catch (err) {
    // The procedural animator covers every clip role if the mocap library
    // fails to load or parse — the game must still boot (see retarget catch).
    console.warn(`Mocap library failed to load, using procedural fallback: ${err?.message || err}`);
  }
}
export function characterMesh(demon = false, civilian = false, skinTint = 1, kind = 'base') {
  // Boot-fix: never throw — build the procedural template on demand if
  // characterMesh() is reached before/without a successful GLB load.
  if (!template) { template = proceduralTemplate(false); characterFallbackState.hero = 'procedural'; }
  if (demon && !demonTemplate) { demonTemplate = proceduralTemplate(true); characterFallbackState.demon = 'procedural'; }
  const model = clone(demon ? demonTemplate : template), bones = new Map();
  // Step 31 — red-square / invisible-enemy root cause: SkeletonUtils.clone()
  // re-derives every skinned mesh's bindMatrixInverse as inverse(bindMatrix).
  // The Quaternius GLBs ship bindMatrix = identity but bindMatrixInverse =
  // inverse(mesh matrixWorld) — the ~100x armature scale lives in the bone
  // transforms, and only that inverse cancels it. The clone's identity
  // inverse leaves the ~99x bone transform uncancelled, so setFromObject
  // measured ~64 m, the auto-scale collapsed to 0.032 and the skinned body
  // rendered as a ~6 cm speck inside the full-size coat panels (the red
  // square); demons were distorted the same way. Restore the template's
  // inverses on the clone before anything measures or renders it.
  {
    const src = demon ? demonTemplate : template;
    const srcMeshes = new Map();
    src.traverse(o => { if (o.isSkinnedMesh) srcMeshes.set(o.name, o); });
    model.traverse(o => {
      if (o.isSkinnedMesh && srcMeshes.has(o.name)) {
        o.bindMatrixInverse.copy(srcMeshes.get(o.name).bindMatrixInverse);
        o.boundingBox = null;
      }
    });
  }
  model.traverse(o => {
    if (o.isBone) bones.set(o.name, o);
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    o.userData.asset = model.userData.assetLabel || 'Quaternius · glTF · CC0';
    // T1 (round 23): the new Adventurer meshes carry material ARRAYS (skin,
    // hair, eyes on one head mesh) — style per MATERIAL NAME across all of
    // them instead of collapsing to material[0]. Dante look: red coat,
    // white hair, hidden backpack; demons keep the atlas hide with tint.
    const apply = (m, meshName) => {
      m = m.clone(); m.metalness = 0; m.roughness = .72;
      m.userData.owned = true; // per-instance clone — disposable with the actor
      const mn = m.name || '';
      if (demon) { // matte, dry organic hide — kills the toy-plastic sheen
        // Step 33 ROOT CAUSE (live-verified): the GLB Atlas material clone
        // never produces a pixel — its 32x32 map + degenerate UVs (U .86-.95,
        // V ~.01) sample a near-black strip, and the material object itself
        // renders nothing even with the map removed (a fresh hero-material
        // clone on the same mesh renders 1220 px in the same rect). Replace
        // it with a fresh solid hide material so the demon is visible at all.
        // Dark charcoal-red hide; the crimson emissive, the world.js horns +
        // ember eyes and the (now animated) limbs carry the demon read.
        // NOTE: mergeDemonParts' own darken is dead code for the base demon
        // — the Quaternius demon GLB has ONE skinned mesh, so the merge
        // returns early (parts < 2) and its spikes/armor/claws/rim never
        // run; this branch is the only material that reaches the live mesh.
        // Step 34: the charcoal hide (#3a2320, emissive .35) rendered but
        // never READ — a dark mass on a dark street at night (probe1: the
        // 6 m demon is a dark red blob, no silhouette). Lift the hide to a
        // warm dark red-brown and raise the crimson emissive so the body
        // separates from the street; still dark, not the pink-box wash of
        // step 31 (that was a near-white hide + uniform glow).
        const spread = 1 + (((o.id * 2654435761) >>> 0) % 1000) / 1000 * .3 - .15;
        const hide = new T.MeshStandardMaterial({
          color: new T.Color(0x5a3226).multiplyScalar(spread * skinTint),
          roughness: .82, metalness: 0, envMapIntensity: .45,
        });
        hide.normalMap = getSkinNormalTex(); hide.normalScale = new T.Vector2(1.6, 1.6);
        hide.userData.owned = true;
        if (kind === 'fast') {
          hide.emissive = new T.Color(0xffb03a); hide.emissiveIntensity = 0;
          hide.userData.pulsed = true; // main.js drives the motion pulse
        } else {
          hide.emissive = new T.Color(0x70160a); hide.emissiveIntensity = .6;
        }
        return hide;
      }
      else if (/Backpack/i.test(mn) || /Backpack/i.test(meshName)) m.visible = false;
      else if (/Hair/i.test(mn)) { m.map = null; m.color.set(civilian ? 0x49352b : 0xd9d9de); m.roughness = .55; }
      else if (/Body|Arms/i.test(mn) || /Body/i.test(meshName)) {
        if (!civilian) {
          // Cloth sheen on the coat: anisotropic-looking highlight along the
          // fabric weave, matching the bump texture. Step 33: the coat texture
          // itself is near-white (#f2f0ee weave) and this material never set
          // a color, so Dante's torso rendered WHITE — tint it the same red
          // (0xca243c) the flat Body branch uses, so the coat reads red.
          const c = new T.MeshPhysicalMaterial({
            color: 0xca243c, map: getCoatTex(), bumpMap: getCoatTex(), bumpScale: .02, roughness: .82,
            sheen: .6, sheenRoughness: .5, sheenColor: new T.Color(0xff6a5a),
          });
          c.userData.owned = true; c.envMapIntensity = .7;
          return c;
        }
        m.color.set(civilian ? 0x556e79 : 0xca243c);
      }
      else if (/Legs|Feet/i.test(mn) || /Legs|Feet/i.test(meshName)) { m.color.set(0x716b7d); }
      else if (/Skin/i.test(mn)) {
        // Physical material with warm sheen: fakes the soft back-scatter of
        // skin under moonlight far cheaper than a subsurface pass.
        const p = new T.MeshPhysicalMaterial({
          color: 0xc8917a, roughness: .58, sheen: .5, sheenRoughness: .55, sheenColor: new T.Color(0xffb59a),
        });
        p.userData.owned = true;
        p.normalMap = getSkinNormalTex(); p.normalScale = new T.Vector2(.45, .45); p.envMapIntensity = .5;
        return p;
      }
      else if (/Eyebrow/i.test(mn)) { m.color.set(0xd9d9de); }
      else if (/Eye/i.test(mn)) { m.color.set(0x181818); m.roughness = .3; }
      else if (/Gold/i.test(mn)) { m.color.set(0x6b5a2e); m.metalness = .5; m.roughness = .45; m.envMapIntensity = 1.2; }
      return m;
    };
    if (Array.isArray(o.material)) o.material = o.material.map(m => apply(m, o.name));
    else o.material = apply(o.material, o.name);
  });
  const rest = new Map([...bones].map(([name, b]) => [name, b.quaternion.clone()]));
  // Step 31d: retargetClip's pose() also rewrites bone POSITIONS and SCALES
  // (the Root bone's scale collapses to 0.01 — the armature's 100x leaks into
  // its decompose), and the quaternion-only restore below leaves that behind,
  // so the auto-scale measures a shrunken body (~0.56 m -> 3.7x) and the
  // skinning stays distorted. Capture the full bind transform and restore it.
  const bindXform = new Map([...bones].map(([name, b]) => [name, { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }]));
  if (demon) mergeDemonParts(model, skinTint, kind);
  // Retarget the mocap clips while the clone is still at identity — the
  // SkeletonUtils conversion reads the target's current world matrices, so
  // running it after scaling/rotating the model corrupts every pose. All
  // actors share the template skeleton, so retarget ONCE and reuse the
  // clips for every hero, demon and civilian (spawn cost must stay low).
  // Round 23: two templates with different skeletons — cache one clip set each
  const clipStore = () => demon ? 'demonClips' : 'clips';
  if (characterMesh[clipStore()] === undefined) {
    // Step 33: bake from a THROWAWAY clone, never the live model — retargetClips
    // corrects the clone's skeleton boneInverses (wrong for pose() because the
    // GLB IBMs live in mesh space) and retargetClip's probing rewrites bone
    // transforms; the live model's IBMs must stay untouched (correct for GPU
    // skinning) and its bones at bind. The throwaway is discarded after baking.
    const bake = clone(demon ? demonTemplate : template);
    const bakeSkinned = [];
    bake.traverse(o => { if (o.isSkinnedMesh) bakeSkinned.push(o); });
    const skinnedMesh = bakeSkinned[0];
    let retargeted = null;
    if (skinnedMesh?.skeleton) {
      try {
        retargeted = retargetClips(skinnedMesh, { scale: 1 });
      } catch (err) {
        // A missing/broken mocap library must degrade to the procedural
        // animator, never kill the game load (round 23 lesson: a character
        // pipeline error took the whole scene down with it).
        console.warn(`Mocap retarget failed, using procedural fallback: ${err?.message || err}`);
      }
    } else {
      console.warn('Mocap retarget skipped: model has no skinned mesh skeleton, using procedural fallback');
    }
    characterMesh[clipStore()] = retargeted;
  }
  const clips = characterMesh[clipStore()];
  const mocap = clips ? makeMocapDriver(model, { demon, civilian }, clips) : null;
  // De-phase every actor's locomotion: each driver's mixer starts at clip
  // time 0, so a pack walks in eerie lockstep. Advance each mixer by its own
  // offset once — loops stay looped, but every demon is at a different beat.
  if (mocap) mocap.mixer.update(Math.random() * 4);
  // Hair strands: thin tube clumps parented to the head bone, offset so they
  // sit where the scalp mesh is at rest (heroes and civilians only).
  // Round 23: the Adventurer GLB has a real hair mesh — the procedural strand
  // clumps are gone. Dante's white hair comes from the Hair material override.
  // restore the rest pose the retarget probing left behind, then apply the
  // in-game transform (full bind transform, not just quaternions — see 31d)
  for (const [name, b] of [...bones]) if (bindXform.has(name)) { const t = bindXform.get(name); b.position.copy(t.p); b.quaternion.copy(t.q); b.scale.copy(t.s); }
  // Step 31b: the retarget probing + mixer offset leave the bones'
  // matrixWorlds holding the last probed pose (death clip, lying down) —
  // the restore above fixes quaternions only, and setFromObject reads
  // matrixWorlds. Without a refresh it measures the lying-down body
  // (~0.56 m tall) and the auto-scale blows up to ~3.7x, which also
  // corrupts the GPU skinning (the group scale no longer cancels). Refresh
  // the whole subtree from the restored rest pose before measuring.
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model);
  const height = bounds.max.y - bounds.min.y;
  const scale = 2.05 / height;
  model.scale.setScalar(scale); model.position.y = -bounds.min.y * scale; model.rotation.y = Math.PI;
  // Heroic proportions (safe: applied AFTER the retarget, whose conversion
  // reads current world matrices — scaling bones before it corrupts poses).
  // Slightly smaller head + broader clavicles reads as a taller, wider fighter
  // without touching animation quaternions.
  // Step 53 (Fable Q3): head 0.92–0.94 uniform, shoulders 1.08–1.12×.
  // The head bone is 'Head' (capital H — HERO_BONES maps 'Head'→'Head');
  // the old lowercase bones.get('head') never matched, so the .92 scale was
  // a latent no-op. Shoulders move OUTWARD by translating the clavicle/
  // upper-arm bones, NOT by scaling them (a scale on a shoulder bone
  // propagates down the arm and pushes the hands out). The outward offsets
  // are 10% of each bone's rest position (shoulder half-width ×1.10), stored
  // for the per-frame reapply in animate() below.
  let heroProps = null;
  if (!demon && !civilian) {
    const head = bones.get('Head') || bones.get('head');
    if (head) head.scale.setScalar(.92);
    heroProps = { head: head || null, shoulderOut: [] };
    for (const s of ['clavicle_l', 'clavicle_r']) {
      const c = bones.get(s);
      if (!c) continue;
      // Outward = +10% of the rest X (lateral, in the spine's frame);
      // the sign carries, so each side moves away from the spine.
      const offX = c.position.x * .10;
      c.position.x += offX;
      heroProps.shoulderOut.push({ bone: c, off: new T.Vector3(offX, 0, 0) });
    }
    for (const s of ['upperarm_l', 'upperarm_r']) {
      const u = bones.get(s);
      if (!u) continue;
      // The upper-arm origin rides the clavicle: +10% of its rest offset
      // from the clavicle origin (mostly lateral) widens the shoulders by
      // the same factor without touching any bone scale.
      const off = u.position.clone().multiplyScalar(.10);
      u.position.add(off);
      heroProps.shoulderOut.push({ bone: u, off });
    }
  }
  const axisX = new T.Vector3(1, 0, 0);
  const axisY = new T.Vector3(0, 1, 0);
  const axisZ = new T.Vector3(0, 0, 1);
  const q = new T.Quaternion();
  function rotate(name, angle, axis = axisX) { const b = bones.get(name); if (b) b.quaternion.copy(rest.get(name)).multiply(q.setFromAxisAngle(axis, angle)); }
  const baseY = model.position.y;
  let phase = 0, last = null, aimBlend = 0;
  const TEMP_V = new T.Vector3();
  const plantBase = {};
  // Real motion-captured animation (Quaternius Universal Animation Library,
  // CC0): the driver plays the retargeted clips through an AnimationMixer —
  // locomotion crossfaded by speed, aim overlay, one-shots for
  // shoot/reload/sword/hit/death. Step 57: moveDot (+1 forward, -1
  // backward, 0 sideways) rides through to the mocap driver, which picks
  // the mirrored strafe clip and the backward reversal.
  function animate(time, moving, aim, shooting, melee, hurt = 0, dead = 0, moveDot = 1) {
    const dt = last === null ? 1 / 60 : Math.min(.12, Math.max(0, time - last));
    last = time;
    if (mocap) {
      // ground alignment BEFORE the mixer step: measure with last frame's
      // pose (stable, no feedback loop), then advance the mixer
      let lowest = Infinity;
      for (const name of ['foot_l', 'foot_r']) {
        const b = bones.get(name);
        if (b) lowest = Math.min(lowest, b.getWorldPosition(TEMP_V).y);
      }
      if (isFinite(lowest)) model.position.y = model.position.y - lowest * .92 - .04;
      mocap.animate(time, moving, aim, shooting, melee, hurt, dead, moveDot);
      mocap.update(dt);
      // Step 53 (Fable Q3): reapply the heroic proportions AFTER the mixer
      // step. PROBE-VERIFIED 2026-12-07: the mixer does NOT rewrite the
      // Head scale or the clavicle/upper-arm positions every frame in the
      // Idle/Walk actions (the step-53 tip measured headScale 0.097 and
      // upperarmSpan 1.322 — the multiplicative/additive reapply COMPOUNDED
      // ~27 frames instead of holding). So the reapply must be IDEMPOTENT:
      // the head is set ABSOLUTELY to .92 each frame (never multiply), and
      // the shoulder offsets are applied ONCE at load above (they persist
      // because the mixer leaves those positions alone); adding them again
      // per frame would widen the shoulders ~0.035 m/frame. A death-clip
      // head squash, if any, is overridden by the absolute .92 — the Q3
      // spec (head 0.92) takes priority over it.
      if (heroProps) {
        if (heroProps.head) heroProps.head.scale.setScalar(.92);
      }
      // Per-foot ground contact: the model-level alignment above plants only
      // the lowest foot; the other can hang a few centimetres above the street
      // (worse on uneven ground). A foot in the near-contact band is pulled
      // down through its ankle bone so both feet read planted; a mid-swing
      // foot (well above the ground) is left alone. Base offsets restore each
      // frame before re-applying, so the correction never accumulates.
      model.updateMatrixWorld(true);
      for (const name of ['foot_l', 'foot_r']) {
        const b = bones.get(name);
        if (!b) continue;
        if (plantBase[name] === undefined) plantBase[name] = b.position.y;
        b.position.y = plantBase[name];
        const wp = b.getWorldPosition(TEMP_V);
        if (wp.y > 0 && wp.y < .16) b.position.y = plantBase[name] - wp.y * .8;
      }
      // footstep phase from the active walk clip; the death fall of the
      // root stays in world.js pose()
      const walk = mocap.actions.walk?.getClip().duration || 1;
      phase = ((mocap.actions.idle.time || 0) % walk) * (2 * Math.PI / walk);
      return;
    }
    aimBlend += ((aim > 0 ? 1 : 0) - aimBlend) * Math.min(1, dt * 10);
    const strideAmt = Math.min(1, moving * 3);
    // Step 57 (Fable verdict 3), procedural fallback — the same direction
    // rules as the mocap driver, for actors without mocap: backward runs
    // the step cycle in reverse (the 180° turn), and a strafe shrinks the
    // forward/back swing while the legs step sideways (lateral thigh swing
    // below, synced to the same phase).
    const back = moveDot < -.45, strafe = Math.abs(moveDot) < .45;
    phase += dt * (3.2 + moving * 4.4) * Math.min(1, moving * 5) * Math.PI * (back ? -1 : 1);
    const stride = Math.sin(phase) * strideAmt * (strafe ? .35 : 1);
    const latSwing = strafe ? Math.sin(phase) * .3 * strideAmt : 0;
    const breathe = Math.sin(time * 1.8) * .028 * (1 - strideAmt);
    const flinch = hurt > 0 ? Math.sin(Math.min(1, hurt) * Math.PI) * .3 : 0;
    const kick = shooting > 0 ? Math.sin(Math.min(1, shooting) * Math.PI) : 0;
    const sword = melee > 0 ? 1 - melee / .65 : -1;
    // torso: lean into movement, breathe when idle, flinch on hits
    rotate('spine_01', moving * .13 + breathe * .6 + kick * .07 - flinch * .12);
    rotate('spine_03', moving * .09 + kick * .09 + flinch * .22);
    rotate('neck_01', -moving * .07 - breathe + kick * .1 + (dead ? Math.min(1, dead * 2) * .5 : 0));
    if (sword >= 0) rotate('spine_02', Math.sin(sword * Math.PI) * .55, axisY);
    // Relaxed hunter stance: the bind pose holds the arms spread (A/T-pose),
    // so every idle frame pulls the arms down against the torso. idleAmt fades
    // out while aiming; a slow sway shifts the weight between the legs.
    const idleAmt = 1 - aimBlend;
    const shift = Math.sin(time * .9) * .022 * (1 - strideAmt);
    for (const [side, sign] of [['l', 1], ['r', -1]]) {
      const armed = !demon && !civilian;
      rotate('thigh_' + side, stride * sign * .62);
      const leg = bones.get('thigh_' + side);
      if (leg) leg.quaternion.multiply(q.setFromAxisAngle(axisZ, sign * (.075 + shift * sign) * (1 - strideAmt) + latSwing * sign));
      rotate('calf_' + side, Math.max(0, -stride * sign) * .95 + .07 * (1 - strideAmt));
      rotate('foot_' + side, Math.max(0, stride * sign) * .35);
      const armSwing = -sign * stride * .5 * (1 - aimBlend * .85);
      const arm = bones.get('upperarm_' + side);
      if (armed) {
        const gunArm = side === 'r';
        const aimX = gunArm ? -1.42 : -1.12;
        rotate('upperarm_' + side, -.08 * idleAmt + armSwing * (gunArm ? .8 : 1) + aimX * aimBlend + (gunArm ? kick * .3 : kick * .08));
        // pull the arm from the bind pose down to the side of the body
        if (arm) arm.quaternion.multiply(q.setFromAxisAngle(axisZ, -sign * 1.32 * idleAmt));
        rotate('lowerarm_' + side, gunArm ? -.18 - .1 * aimBlend : -.25 - .45 * aimBlend);
        if (sword >= 0 && gunArm) rotate('upperarm_r', -1.9 + Math.sin(Math.min(1, sword) * Math.PI) * 2.6);
      } else {
        rotate('upperarm_' + side, armSwing * .9 - aimBlend * (side === 'r' ? 1.9 : 1.5) + flinch * sign * .2 + (dead ? sign * .5 : 0));
        if (arm) arm.quaternion.multiply(q.setFromAxisAngle(axisZ, -sign * 1.38 * idleAmt));
        rotate('lowerarm_' + side, -.3 - Math.max(0, armSwing * -sign) * .5 - aimBlend * .2 + (dead ? -.6 : 0));
      }
    }
    // body bob synced to the step cycle
    model.position.y = baseY - Math.abs(Math.cos(phase)) * .055 * strideAmt + Math.sin(time * 1.8) * .008 * (1 - strideAmt);
  }
  return { model, bones, animate, mocap, get phase() { return phase; } };
}
