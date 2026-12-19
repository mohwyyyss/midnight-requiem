import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RELIC } from './model.js';
import { demonEyes } from './world.js';
import demonGlbUrl from '../assets/models/quaternius-demon.glb';
import demonSkinUrl from '../assets/demon-skin.webp';

// Round 71 (T16 ambient life): three merged, one-draw-call props so the city
// breathes between waves without touching the perf budget (gate ≤612, was 609).
// Round 85 (T20 real assets): the stray demon is now the real Quaternius
// demon GLB (CC0, own Walk clip, no shadow) instead of the merged-primitive
// silhouette — a ghost: same patrol loop, spectral material, non-combat.
//  1. a stray demon ghost pacing a loop in the cemetery band
//  2. a crow flock circling the cathedral square
//  3. a small relic at the cemetery gate — the E interaction (lore only,
//     announce() in model.js; no stats, no balance change)
export function buildAmbient(scene, lamps) {
  const group = new T.Group();

  // --- stray demon ghost (round 85, T20): real Quaternius demon GLB, own
  //     Walk clip, no shadow. The loaded scene is used DIRECTLY (one ghost,
  //     no clone): SkeletonUtils.clone re-binds the skinned mesh and the
  //     ghost collapsed to an invisible point (probe: correct pos/scale/
  //     bones, nothing rendered). The site round-85 bug was the same class:
  //     bones not attached, figure floating at (-6.3, 5.9, 81).
  const PATROL = { x: -52, z: 0, r: 12, speed: .14 };
  let ang = 0, ghost = null, ghostMixer = null;
  (async () => {
    try {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(demonGlbUrl);
      // Round 95: demon-skin webp on the ghost (same skin as the r92 effigy)
      // so the specter reads as flayed demon flesh, not a flat slate blob.
      const skinTex = await new T.TextureLoader().loadAsync(demonSkinUrl);
      skinTex.colorSpace = T.SRGBColorSpace;
      const walk = gltf.animations.find(c => (c.name || '').split('|').pop() === 'Walk');
      if (!walk) { console.warn('[ambient] ghost: no Walk clip in demon GLB'); return; }
      ghost = gltf.scene;
      ghost.name = 'AmbientGhost'; // findable from the dev console / frame scripts
      ghost.scale.setScalar(2.15 / 2.69); // same normalize as combat demons
      ghost.traverse(o => {
        if (o.isMesh) {
          o.castShadow = o.receiveShadow = false; // ghost: no shadow
          o.frustumCulled = false;
          // Blind-judge verdict (round 85): the white translucent material
          // read as a pink blob camouflaged against the red brick — no face,
          // no silhouette. Fix: dark slate silhouette + strong violet glow
          // so it separates from the brick (eyes added below).
          o.material = o.material.clone();
          o.material.map = skinTex;
          o.material.color.set(0x748494);
          o.material.transparent = true;
          o.material.opacity = .58;
          o.material.depthWrite = false;
          o.material.alphaTest = .02;
          if ('emissive' in o.material) {
            o.material.emissive = new T.Color(0x243d68);
            o.material.emissiveIntensity = .72;
          }
          o.material.needsUpdate = true;
        }
      });
      // Ember eyes on the face (local +z is the face side — the raw GLB
      // faces +z; combat demons get rotation.y = PI to face -z). Head sits
      // ~1.81 m up in template space (hunched demon, head low).
      ghost.add(demonEyes(.16, 1.81, .30, 1.0));
      ghostMixer = new T.AnimationMixer(ghost);
      ghostMixer.clipAction(walk).play();
      ghost.updateMatrixWorld(true);
      group.add(ghost);
    } catch (e) { console.warn('[ambient] ghost failed to load:', e?.message || e); }
  })();

  // --- crows: one merged flock, the whole group orbits + bobs ---
  const crowMat = new T.MeshBasicMaterial({ color: 0x0b0b10 });
  const birdParts = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, r = 5 + (i % 3) * 2.2;
    const body = new T.ConeGeometry(.14, .55, 4);
    body.rotateX(Math.PI / 2); body.translate(Math.sin(a) * r, (i % 4) * .7, Math.cos(a) * r);
    birdParts.push(body);
    for (const s of [-1, 1]) {
      const wing = new T.ConeGeometry(.05, .5, 3);
      wing.rotateZ(s * Math.PI / 2.2); wing.rotateY(a);
      wing.translate(Math.sin(a) * r + Math.cos(a) * s * .3, (i % 4) * .7 + .05, Math.cos(a) * r - Math.sin(a) * s * .3);
      birdParts.push(wing);
    }
  }
  const crowGeometry = mergeParts(birdParts);
  for (const g of birdParts) g.dispose();
  const crows = new T.Mesh(crowGeometry, crowMat);
  const CROWS = { x: 8, z: -32, y: 10 }; // cathedral square, above the statues
  crows.position.set(CROWS.x, CROWS.y, CROWS.z);
  group.add(crows);

  // --- relic: small emissive octahedron at the cemetery gate ---
  const relic = new T.Mesh(
    new T.OctahedronGeometry(.22),
    new T.MeshStandardMaterial({
      color: 0x8faeb8,
      emissive: 0x397f96,
      emissiveIntensity: 1.65,
      roughness: .34,
      metalness: .08,
    })
  );
  relic.position.set(RELIC.x, .9, RELIC.z);
  relic.castShadow = false;
  relic.receiveShadow = false;
  group.add(relic);

  // --- flicker: budgeted lamp flicker on the two central-street PointLights
  //     (no new lights; short dropouts so the street reads as failing sodium) ---
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    l.userData.base = l.intensity;
    l.userData.flickerPhase = i * 2.37;
  }
  let flickerNext = 4;
  let flickerLeft = 0;
  let flickerDuration = 0;

  const tick = (t, dt) => {
    // ghost: walk the loop, face the direction of travel; the Walk clip
    // supplies the gait, so no procedural bob/hunch. Position is set
    // absolutely every frame (overrides any root motion in the clip).
    ang += dt * PATROL.speed;
    if (ghost) {
      ghost.position.set(PATROL.x + Math.sin(ang) * PATROL.r, 0, PATROL.z + Math.cos(ang) * PATROL.r);
      // raw GLB faces +z; combat demons get rotation.y = PI to face -z, so
      // the ghost needs the same PI or it moonwalks around the loop
      ghost.rotation.y = -ang + Math.PI; // tangent facing (three's -z forward)
      ghostMixer?.update(dt);
    }
    // crows: slow orbit + whole-flock bob
    crows.rotation.y += dt * .22;
    crows.position.y = CROWS.y + Math.sin(t * .7) * .8;
    // relic: idle spin and hover
    relic.rotation.y += dt * 1.2;
    relic.position.y = .9 + Math.sin(t * 1.8) * .08;
    // lamp flicker: schedule a short dropout burst, jitter inside it
    flickerNext -= dt;
    if (flickerNext <= 0) {
      flickerDuration = .16 + Math.random() * .16;
      flickerLeft = flickerDuration;
      flickerNext = 5 + Math.random() * 7;
    }

    const burst = flickerLeft > 0;
    if (burst) flickerLeft = Math.max(0, flickerLeft - dt);

    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      const phase = l.userData.flickerPhase;
      const idle = 1 + Math.sin(t * 9.0 + phase) * .008;

      if (burst) {
        const life = 1 - flickerLeft / Math.max(flickerDuration, .001);
        const envelope = Math.sin(life * Math.PI);
        const pulse = .5 + .5 * Math.sin(t * 38 + phase * 3.1);
        l.intensity = l.userData.base * idle * (1 - envelope * pulse * .42);
      } else {
        l.intensity = l.userData.base * idle;
      }
    }
  };
  group.userData.tick = tick;
  scene.add(group);
  return group;
}

// minimal position merge for same-material parts (avoids importing
// BufferGeometryUtils here; world.js already pays for it)
function mergeParts(geos) {
  const nonIndexed = geos.map(g => g.index ? g.toNonIndexed() : g);
  const total = nonIndexed.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let o = 0;
  for (const g of nonIndexed) {
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    o += g.attributes.position.array.length;
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.BufferAttribute(nor, 3));
  return out;
}
