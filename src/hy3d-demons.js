// Step 39 — Hy3D demon-variety mounts (Hunyuan3D, decimated in step 39 part 1).
//
// Same contract as src/tripo-characters.js, which this file mirrors exactly:
// the four decimated GLBs are UNRIGGED static-posed mounts (1 mesh /
// 1 material / 1 draw call each, textures ≤ 2048) — no skeleton, no clips,
// no walk cycles, ever. They mount as static-posed meshes on the existing
// animation roots and animateTripo() (imported from tripo-characters.js via
// main.js) supplies the only motion: walk bob + lean, attack lunge, and the
// same stagger→crumple death fall. Root motion, telegraphs, eyes and death
// timing all still come from the simulation, so combat behaviour is unchanged.
//
// Verifier (verify_roster.py, kind elite/hound/wraith/gargoyle):
//   elite    24,806 tris, bbox [0.59, 1.08, 0.47], textures 2048 — tris OK
//   hound    17,850 tris, bbox [0.60, 0.73, 0.95], textures 2048 — tris OK
//   wraith   15,530 tris, bbox [0.56, 1.19, 0.33], textures 2048 — tris OK
//   gargoyle 24,848 tris, bbox [0.71, 0.97, 0.68], textures 2048 — tris OK
// Facing: the verifier slab test is a near-tie for all four (largest margin
// 0.4 pp), so it cannot settle facing. A geometric probe (/tmp/face_probe.py,
// /tmp/hound_slices.py) shows the gargoyle's thin low tail at -Z (z -0.43..
// -0.17, xspan 0.09-0.15, rising toward the body) — the head is at +Z —
// and the other three are consistent with the same Hy3D convention (elite
// head leans +Z, hound vertex density + ymean peak at +Z, wraith trailing
// hood point at -Z). All four therefore load with faceFlip: true (rotate PI
// so the +Z face lands on -Z, the direction every actor faces). The frame
// check in reports/wt39-variety-after/ is the arbiter: if any kind reads
// backwards there, flip its faceFlip here, not in the GLB.
// Sizes: elite 2.4 m tall, wraith 2.0 m tall (scale by bbox Y); gargoyle
// 2.2 m WINGSPAN (scale by bbox X → 3.0 m tall); hound is a QUADRUPED —
// scale by LENGTH (bbox Z) to ~1.2 m, 0.92 m at the shoulder, eyes at
// 0.68 m from the bbox. Heights below are the scaled bbox Y, derived
// from the verifier bbox sizes (elite 2.4, hound 0.73*1.2/0.95, wraith 2.0,
// gargoyle 0.97*2.2/0.71).
// Eyes: demonEyes() seats are computed from the scaled bbox (face front at
// -depth/2, eye height 0.88H for the bipeds) — same -Z convention as the
// step-36 fix. Gargoyle eyes sit at the head end, not the bbox centre:
// the tail extends the bbox to -1.05, so z -0.70 is the head, not -1.05.
// Draw calls: 1 per Hy3D mesh (+ its eye pair), same as a Tripo demon.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { demonEyes, registerStaticMount } from './world.js';
import eliteGlbUrl from '../assets/models/hy3d-demon-elite-dec.glb';
import houndGlbUrl from '../assets/models/hy3d-demon-hound-dec.glb';
import wraithGlbUrl from '../assets/models/hy3d-demon-wraith-dec.glb';
import gargoyleGlbUrl from '../assets/models/hy3d-demon-gargoyle-dec.glb';

const SPECS = {
  // axis: bbox axis the target size is measured on. eyes: { sep, y, z }
  // eyeTint: per-kind ember colours so the four kinds stay distinct at 15 m.
  elite: { url: eliteGlbUrl, axis: 'y', target: 2.4, height: 2.4, faceFlip: true, eyes: { sep: .08, y: 2.10, z: -.45 }, eyeTint: { ember: 0xb46bff, core: 0xe8d5ff, halo: 0xa55cff, bloom: 0x8a5cff } },
  hound: { url: houndGlbUrl, axis: 'z', target: 1.2, height: .92, faceFlip: true, eyes: { sep: .10, y: .68, z: -.48 }, eyeTint: { ember: 0xffa62b, core: 0xffe1a8, halo: 0xff9a1f, bloom: 0xff7a2a } },
  wraith: { url: wraithGlbUrl, axis: 'y', target: 2.0, height: 2.0, faceFlip: true, eyes: { sep: .06, y: 1.76, z: -.24 }, eyeTint: { ember: 0x7fe8ff, core: 0xe8fbff, halo: 0x6fd8ff, bloom: 0x4fc8ff } },
  // Step 43: gargoyle eyes re-seated from a vertex probe of the GLB
  // (/tmp/garg_probe3.py): the old seat (±.09, 2.55, -.70) floated ~0.6 m
  // above the head and 0.35 m in front of the face — above y 1.95 the
  // model has almost no vertices (wings own the top band) and the face
  // front at head height is z ≈ -.33. New seat y 1.62 (centre of the dense
  // head band y 1.35–1.80), z -.36 (sphere half-proud of the face plane).
  gargoyle: { url: gargoyleGlbUrl, axis: 'x', target: 2.2, height: 3.0, faceFlip: true, eyes: { sep: .09, y: 1.62, z: -.36 } },
};

const templates = {};

// One shared hitbox material for every Hy3D demon (never disposed).
const hitboxMat = new T.MeshBasicMaterial();

function rimFor(kind) {
  // Mild fresnel rim so the textured body keeps a distance read at night —
  // same device the Tripo demons use, weaker (their palettes are flatter).
  // One colour per kind so the four silhouettes stay distinct at range.
  const c = kind === 'elite' ? [0.55, 0.20, 0.85] : kind === 'hound' ? [0.90, 0.40, 0.10]
    : kind === 'wraith' ? [0.50, 0.80, 0.90] : [0.70, 0.25, 0.10];
  return sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 vDir = normalize(vViewPosition);
      float rim = pow(1.0 - clamp(dot(vDir, normal), 0.0, 1.0), 2.2);
      totalEmissiveRadiance += vec3(${c[0]}, ${c[1]}, ${c[2]}) * rim * 0.75;`);
  };
}

export async function loadHy3d() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const [kind, spec] of Object.entries(SPECS)) {
    try {
      const gltf = await loader.loadAsync(spec.url);
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const bb = new T.Box3().setFromObject(scene);
      const size = new T.Vector3(); bb.getSize(size);
      const along = spec.axis === 'x' ? size.x : spec.axis === 'z' ? size.z : size.y;
      const s = spec.target / Math.max(.001, along);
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
      // A missing Hy3D file must degrade to the procedural actor, never kill
      // the game load (same rule as the Tripo fallback).
      console.warn(`Hy3D ${kind} failed to load, using fallback actor: ${err?.message || err}`);
      templates[kind] = null;
    }
  }
}

export function hy3dReady(kind) { return !!templates[kind]; }

// Bare-root Hy3D demon: no rig, no clips — animateTripo() is its only motion.
// isTripo: true is deliberate: the existing animateTripo branch in main.js
// drives these views, exactly as it drives the Tripo mounts.
export function hy3dActor(kind) {
  if (!templates[kind]) throw new Error(`Hy3D ${kind} model has not loaded yet`);
  const inner = templates[kind].clone();
  // Step 54 (Fable Q8): static-mount instancing — capture the template body
  // mesh + shared material before the eyes are added to `inner` (eyes are
  // a Mesh too, and must never be collected as a body mesh).
  const bodyMeshes = [];
  inner.traverse(o => { if (o.isMesh) bodyMeshes.push(o); });
  const bodyMesh = bodyMeshes.length === 1 ? bodyMeshes[0] : null;
  const templateMat = bodyMesh ? bodyMesh.material : null;
  const root = new T.Group();
  root.name = 'horned-demon'; // same gate classification as the rigged demons
  root.add(inner);
  const view = {
    root, inner, isTripo: true, tripoKind: kind, hy3dKind: kind, height: SPECS[kind].height,
    demon: true, // same flag actor() sets — the autotest + pose() read it
    eyes: null, bobPhase: Math.random() * 6.28,
    basePos: inner.position.clone(),
  };
  const e = SPECS[kind].eyes;
  if (e) {
    view.eyes = demonEyes(e.sep, e.y, e.z, 1, -1, false, SPECS[kind].eyeTint || null, kind);
    // Step 51a (Fable Q5): eyes parented to `inner`, not `root` — the mount
    // is unrigged, but animateTripo() bobs/leans `inner` (±8 mm idle,
    // ±50 mm moving) while root-anchored eyes stayed fixed, so the pair
    // floated above the head. `inner` starts at the origin with unit scale,
    // so the root-space eye seat transfers 1:1. No head bone exists on this
    // asset (1 mesh, no skeleton) — sockets are not applicable.
    inner.add(view.eyes);
  }
  // Invisible hit cylinder (same device as the Tripo demons): the Hy3D
  // torsos are narrow slivers, so a steep close-range ray threads the gap
  // beside them where the 0.6 m procedural demon's torso caught the same
  // shot. The cylinder (r 0.35, the demon's height, on the root axis the aim
  // targets) is raycast-only: visible=false costs no draw call and three's
  // raycaster still intersects it. Shared material, never disposed;
  // per-actor geometry, owned so disposeActor frees it.
  const hit = new T.Mesh(new T.CylinderGeometry(.35, .35, SPECS[kind].height, 12), hitboxMat);
  hit.name = 'hy3d-hitbox'; hit.visible = false;
  hit.geometry.userData.owned = true;
  hit.position.y = SPECS[kind].height / 2;
  root.add(hit);
  view.hitbox = hit;
  // Step 54 (Fable Q8): register the static mount for mobile-tier
  // instancing (one InstancedMesh per kind). Sync runs in animateTripo —
  // Hy3D views are isTripo:true, so the same driver covers them.
  if (bodyMesh) registerStaticMount(view, `hy3d:${kind}`, bodyMesh, templateMat);
  return view;
}
