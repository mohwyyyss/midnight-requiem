import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import lampGlbUrl from '../assets/models/street-lamp.glb';
import fountainGlbUrl from '../assets/models/fountain.glb';
import { actor, pose, car, syncWorldSkyDome, markActorLayer, registerMobileTierHandler, isMobileTier } from './world.js';
import { skyTint, HORIZON, fogHorizon } from './sky.js';
import { pbrSets, applySet } from './pbr-textures.js';

export const roads = [-58, 0, 58];
const _sealRed = new T.Color(0x8a1a12); // step 54 (Fable Q9): seal-rupture sky tint — a broken seal bruises the sky crimson
export function makeCity(scene, world) {
  const group = new T.Group(); scene.add(group);
  const asphalt = new T.MeshStandardMaterial({ color: 0x20212a, roughness: .52, metalness: .14, envMapIntensity: .6 });
  const pavement = new T.MeshStandardMaterial({ color: 0x4a4650, roughness: .6, metalness: .1, envMapIntensity: .7 }); // wet night: stronger env reflection on the cobble
  // Round 77 (T10): tiled procedural PBR sets on the street surfaces — the
  // detail the old flat colors lacked, still one draw call per material.
  const sets = pbrSets();
  applySet(asphalt, sets.asphalt, 20);
  asphalt.roughnessMap = null; asphalt.roughness = .55; // draw-call budget: keep the 3-map set on cobble only
  applySet(pavement, sets.cobblestone, 14);
  const walls = new T.MeshStandardMaterial({ color: 0x3e4650, roughness: .75 });
  const paint = new T.MeshStandardMaterial({ color: 0xd1c4a1 });
  const light = new T.MeshStandardMaterial({ color: 0xffd4a0, emissive: 0xffb76a, emissiveIntensity: 2 });
  const cube = new T.BoxGeometry(1, 1, 1);
  const batches = new Map();
  function add(material, x, y, z, w, h, d) { const a = batches.get(material) || []; a.push([x,y,z,w,h,d]); batches.set(material,a); }
  for (const x of roads) {
    add(asphalt,x,.015,0,9,.025,148);
    for (const side of [-1,1]) add(pavement,x+side*5.4,.07,0,1.6,.14,148);
    for (let z=-70;z<74;z+=7) add(paint,x,.036,z,.14,.01,3);
  }
  for (const z of [-58,52]) { add(asphalt,0,.025,z,148,.03,9); for (const side of [-1,1]) add(pavement,0,.065,z+side*5.4,148,.13,1.6); }
  for (const x of [-68,68]) for(let z=-62;z<=62;z+=16) {
    const h=10+(Math.abs(z)%5)*3; add(walls,x,h/2,z,8,h,12);
    world.colliders.push({x,z,w:4,d:6});
    const blocker=new T.Mesh(new T.BoxGeometry(8,h,12),walls);blocker.position.set(x,h/2,z);blocker.updateMatrixWorld();world.occluders.push(blocker);
    for(let y=2;y<h-1;y+=3) for(const dz of [-4,0,4]) add(light,x-Math.sign(x)*4.01,y,z+dz,.04,1.2,1.4);
  }
  // Round 86 (street-lamp blind-judge winner: aiimageto3d GLB, stand-in):
  // the 20 procedural lamp posts are replaced by ONE InstancedMesh of the
  // real lamp GLB (1 mesh, 1 material, 1 texture). Arm (+Z in GLB space)
  // faces the nearest road; height normalized to 5.2 m to match the old
  // head height and the glow pools. +1 draw call; glow pools + flicker
  // PointLights untouched. Old post/head boxes deleted (no double geometry).
  const LAMP_SPOTS = [];
  for (const x of [-5.4, 5.4, -49, 49]) for (let z = -35; z < 65; z += 20) LAMP_SPOTS.push([x, z]);
  // Section/world (check 2): lamp anchors for the hero-light follow. The
  // two hero posts are the lamps' HOME — the central street keeps its
  // blind-judge-approved lighting while the player is in the central
  // district; the 24 street-lamp posts are the follow targets for the
  // outer districts. The follow itself runs in sync() below.
  if (world.heroLamps) {
    world.heroLamps.cityAnchors = LAMP_SPOTS.map(([x, z]) => ({ x, y: 5.0, z }));
    world.heroLamps.a.home = { x: -18, y: 3.6, z: 0 };
    world.heroLamps.b.home = { x: 18, y: 3.6, z: 0 };
    world.heroLamps.a.anchor = world.heroLamps.a.home;
    world.heroLamps.b.anchor = world.heroLamps.b.home;
  }
  (async () => {
    try {
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(lampGlbUrl);
      let mesh = null;
      gltf.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
      if (!mesh) { console.warn('[city] street-lamp: no mesh in GLB'); return; }
      const geo = mesh.geometry.clone();
      geo.computeBoundingBox();
      const bb = geo.boundingBox, size = new T.Vector3(); bb.getSize(size);
      const c = new T.Vector3(); bb.getCenter(c);
      geo.translate(-c.x, -bb.min.y, -c.z); // base at y=0, centred on the post
      const k = 5.2 / size.y;
      geo.scale(k, k, k);
      const inst = new T.InstancedMesh(geo, mesh.material, LAMP_SPOTS.length);
      const m = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
      LAMP_SPOTS.forEach(([x, z], i) => {
        // nearest road centre: central road 0 for |x|<10, outer roads ∓58
        const roadX = Math.abs(x) < 10 ? 0 : Math.sign(x) * 58;
        const dir = Math.sign(roadX - x) || 1; // +1 → arm toward +X
        q.setFromAxisAngle(up, dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        p.set(x, 0, z); m.compose(p, q, s); inst.setMatrixAt(i, m);
      });
      inst.castShadow = true; inst.receiveShadow = true;
      inst.name = 'StreetLamps';
      group.add(inst);
    } catch (e) { console.warn('[city] street-lamp failed to load:', e?.message || e); }
  })();
  // Round 87 (fountain: aiimageto3d GLB, stand-in): plaza centerpiece at
  // the cathedral square (0, -32), between the two statues. No procedural
  // fountain existed — this is a new prop, not a replacement. Base at y=0,
  // ~4.2 m wide, ~3.4 m tall. +1 draw call; collider blocks player/car.
  // No occluder: a 20k-tri raycast per frame would cost more than it saves.
  // City 17: the GLB's material was the grey-box cause — aiimageto3d bakes
  // the photo as emissive only (base black, no diffuse map), so at night
  // the whole fountain glowed flat grey from every angle and read as a box
  // at plaza distance. Same fix as facades 1-3/7-9: the atlas becomes the
  // diffuse map too, emissive tamed to .55, so the stone shades with the
  // night light instead of glowing like a poster. The basin interior maps
  // to a black atlas region (a black hole up close) — a moonlit water disc
  // at y=.95 (basin floor .45, rim 1.25-1.36) covers it. +1 draw call.
  (async () => {
    try {
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(fountainGlbUrl);
      let mesh = null;
      gltf.scene.traverse(o => { if (!mesh && o.isMesh) mesh = o; });
      if (!mesh) { console.warn('[city] fountain: no mesh in GLB'); return; }
      const geo = mesh.geometry.clone();
      geo.computeBoundingBox();
      const bb = geo.boundingBox, size = new T.Vector3(); bb.getSize(size);
      const c = new T.Vector3(); bb.getCenter(c);
      geo.translate(-c.x, -bb.min.y, -c.z);
      const k = 4.2 / size.x;
      geo.scale(k, k, k);
      const fMat = mesh.material.clone();
      if (fMat.emissiveMap) { fMat.map = fMat.emissiveMap; }
      fMat.emissiveIntensity = .55; fMat.roughness = .9; fMat.metalness = 0; fMat.needsUpdate = true;
      const m = new T.Mesh(geo, fMat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(0, 0, -32);
      m.name = 'Fountain';
      group.add(m);
      const water = new T.Mesh(new T.CircleGeometry(1.35, 32),
        new T.MeshStandardMaterial({ color: 0x0e2a33, roughness: .08, metalness: .6, envMapIntensity: 1.5, emissive: 0x0a3542, emissiveIntensity: .35 }));
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, .95, -32);
      water.name = 'FountainWater';
      group.add(water);
      // City 17 second pass: at plaza distance the basin is still a grey
      // block — the sculpted detail is sub-pixel at 30-50 m. What reads at
      // that range is a warm accent, and the fountain stands between two
      // street lamps, so a lamplit rim is honest, not neon: a thin warm
      // emissive ring on the basin coping (r 1.85, y 1.28, just under the
      // 1.25-1.36 rim top) catches the eye as "lit fountain" from the plaza
      // approach instead of a grey box. Subtle (.7) so it reads as stone
      // catching lamplight, not a glow stick. +1 draw call.
      const rim = new T.Mesh(new T.TorusGeometry(1.85, .07, 8, 40),
        new T.MeshStandardMaterial({ color: 0x8a7a5a, emissive: 0xff9a3c, emissiveIntensity: .7, roughness: .8 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, 1.28, -32);
      rim.name = 'FountainRim';
      group.add(rim);
      world.colliders.push({ x: 0, z: -32, w: 4, d: 4 });
    } catch (e) { console.warn('[city] fountain failed to load:', e?.message || e); }
  })();
  // Lamp glow pools (round 28 T2): a soft additive disc on the wet asphalt
  // under every street lamp. Cheap: one shared canvas texture, one mesh per
  // lamp, no extra lights. Dimmed by daylight in sync() below.
  const poolCanvas=document.createElement('canvas');poolCanvas.width=poolCanvas.height=128;
  {const ctx=poolCanvas.getContext('2d');const g=ctx.createRadialGradient(64,64,4,64,64,62);
   g.addColorStop(0,'rgba(255,205,140,.85)');g.addColorStop(.45,'rgba(255,180,100,.32)');g.addColorStop(1,'rgba(255,160,80,0)');
   ctx.fillStyle=g;ctx.fillRect(0,0,128,128);}
  const poolTexture=new T.CanvasTexture(poolCanvas);
  const poolMat=new T.MeshBasicMaterial({map:poolTexture,transparent:true,opacity:.8,blending:T.AdditiveBlending,depthWrite:false});
  const poolGeo=new T.PlaneGeometry(7.5,7.5);
  // One InstancedMesh for all pools — a draw call each would cost +40 calls.
  const poolXs=[],poolZs=[];
  for(const x of [-5.4,5.4,-49,49]) for(let z=-35;z<65;z+=20){poolXs.push(x);poolZs.push(z);}
  const lampPoolMesh=new T.InstancedMesh(poolGeo,poolMat,poolXs.length);
  {const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion().setFromEuler(new T.Euler(-Math.PI/2,0,0)),s1=new T.Vector3(1,1,1);
   for(let i=0;i<poolXs.length;i++){p.set(poolXs[i],.045,poolZs[i]);m.compose(p,q,s1);lampPoolMesh.setMatrixAt(i,m);}
   lampPoolMesh.renderOrder=1;}
  group.add(lampPoolMesh);
  // Street props (5-judge round 27 T4): crates, barriers, debris piles and
  // wrecked cars, placed deterministically along the ROAD EDGES only — outside
  // the ±3.5 m driving lanes the gold car uses. Purely visual: no colliders are
  // pushed, nothing spawns on them. All boxes batch through the shared cube
  // geometry + the batches map (a handful of extra draw calls total); the
  // wrecked cars are baked into one merged geometry, one InstancedMesh total.
  const lane = 4.6; // edge offset: pavement inner lip; car lanes stay clear
  let seed = 27;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const crateMat = new T.MeshStandardMaterial({ color: 0x6e5334, roughness: .8 });
  const barrierMat = new T.MeshStandardMaterial({ color: 0xb8552f, roughness: .7 });
  const debrisMat = new T.MeshStandardMaterial({ color: 0x4a4a52, roughness: .95 });
  for (const x of roads) for (let z = -66; z < 70; z += 9) for (const side of [-1, 1]) {
    const r = rand();
    const px = x + side * lane;
    if (r < .3) { add(crateMat, px, .5, z, 1, 1, 1); if (r < .12) add(crateMat, px + .3, 1.4, z + .4, .8, .8, .8); }
    else if (r < .5) { add(barrierMat, px, .55, z, .25, 1.1, 2.2); add(barrierMat, px, .2, z, .9, .35, 2.2); }
    else if (r < .68) { add(debrisMat, px, .3, z, 1.6, .6, 1.9); add(debrisMat, px - .5, .8, z + .4, .7, .5, .8); }
    // else: leave a gap so the edge doesn't look walled
  }
  // City rebuild (roofs+props): the street itself. The edge crates/barriers
  // above sit at the road lip and read as toy boxes from the middle of the
  // street; the road plane between them is bare asphalt. This pass adds
  // lived-in props where the player walks — hand carts, market stalls with
  // awnings, hanging signs on the tenement faces, barrel clusters, debris
  // piles, sacks — as ONE merged vertex-colored geometry: +1 draw call.
  // Step 54 (Fable Q8): streetPropGeo/propMeshOut escape the block below
  // so the mobile-tier merge can fold the props in (consts in a bare block
  // are block-scoped).
  let streetPropGeo = null, propMeshOut = null;
  // Carts and stalls get simple AABB colliders (they are street furniture);
  // barrels / debris / sacks / signs do not (signs hang at ~3.5 m).
  // Never in the ±3.5 m car lanes, the spawn (0,18), the gold-car spawn
  // (-3.5,18), the mission target (0,52), the relic (-40,8), the fountain /
  // statues / brute / hunter, the destructible props, the lamp spots, or
  // the cemetery gate lane.
  {
   const parts = [];
   const col = (g, hex) => {
    const c = new T.Color(hex), n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(arr, 3));
   };
   const bx = (L, x, y, z, sx, sy, sz, rx, ry, rz, hex) => {
    const g = new T.BoxGeometry(1, 1, 1);
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z),
     new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)),
     new T.Vector3(sx, sy, sz)));
    col(g, hex); L.push(g);
   };
   const cy = (L, x, y, z, r, h, rx, ry, rz, hex, seg) => {
    const g = new T.CylinderGeometry(r, r, h, seg || 10);
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z),
     new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)),
     new T.Vector3(1, 1, 1)));
    col(g, hex); L.push(g);
   };
   const stamp = (L, x, z, ry) => {
    const m = new T.Matrix4().compose(new T.Vector3(x, 0, z),
     new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)), new T.Vector3(1, 1, 1));
    for (const g of L) { g.applyMatrix4(m); parts.push(g); }
   };
   const WOOD_D = 0x4a3421, WOOD_M = 0x6e5334, IRON = 0x2a2a30, CANVAS = 0xc9b48a,
    RED = 0x8a3a2a, HAY = 0xb59a55, SACK = 0x8a7a5a, SACK_D = 0x6b5d45,
    BARREL = 0x6b4a2a, STONE = 0x55505c, STONE_D = 0x3f3c46;
   const cart = (x, z, ry) => {
    const L = [];
    bx(L, 0, .55, 0, 1.6, .22, 1.0, 0, 0, 0, WOOD_D); // bed
    bx(L, -.78, .8, 0, .08, .35, 1.0, 0, 0, 0, WOOD_M); bx(L, .78, .8, 0, .08, .35, 1.0, 0, 0, 0, WOOD_M);
    bx(L, 0, .8, -.48, 1.6, .35, .08, 0, 0, 0, WOOD_M); bx(L, 0, .8, .48, 1.6, .35, .08, 0, 0, 0, WOOD_M);
    cy(L, -.85, .45, 0, .45, .12, 0, 0, Math.PI / 2, IRON); cy(L, .85, .45, 0, .45, .12, 0, 0, Math.PI / 2, IRON);
    bx(L, 0, .45, 0, 1.7, .1, .1, 0, 0, 0, IRON); // axle
    bx(L, -.3, .75, -.85, .08, .08, 1.1, -.35, 0, 0, WOOD_D); bx(L, .3, .75, -.85, .08, .08, 1.1, -.35, 0, 0, WOOD_D);
    bx(L, -.3, .85, .1, .6, .35, .5, 0, .3, 0, HAY); bx(L, .35, .82, -.15, .5, .3, .45, 0, -.2, 0, SACK);
    stamp(L, x, z, ry);
    world.colliders.push({ x, z, w: 1.6, d: 1.8 });
   };
   const stall = (x, z, ry) => {
    const L = [];
    for (const px of [-.95, .95]) for (const pz of [-.6, .6]) bx(L, px, 1.2, pz, .12, 2.4, .12, 0, 0, 0, WOOD_D);
    bx(L, 0, .85, .1, 2.0, .18, .9, 0, 0, 0, WOOD_M); // counter
    bx(L, 0, .45, .55, 2.0, .8, .08, 0, 0, 0, WOOD_D); // counter front
    bx(L, 0, 2.55, -.1, 2.5, .08, 1.7, .3, 0, 0, CANVAS); // sloped awning
    bx(L, -.6, 2.58, -.1, .5, .07, 1.7, .3, 0, 0, RED); bx(L, .6, 2.58, -.1, .5, .07, 1.7, .3, 0, 0, RED);
    bx(L, -.6, 1.05, .1, .35, .25, .3, 0, .4, 0, HAY); bx(L, -.1, 1.03, .15, .3, .2, .3, 0, -.3, 0, SACK);
    bx(L, .45, 1.05, 0, .35, .25, .35, 0, .1, 0, BARREL);
    bx(L, 1.15, .3, .4, .6, .6, .6, 0, .2, 0, WOOD_M); // side crate
    stamp(L, x, z, ry);
    world.colliders.push({ x, z, w: 1.6, d: 1.2 });
   };
   const sign = (x, z, ry) => {
    const L = [];
    bx(L, .55, 4.15, 0, 1.1, .08, .08, 0, 0, 0, IRON); // bracket arm
    bx(L, .35, 3.8, 0, .9, .06, .06, 0, 0, -.6, IRON); // diagonal brace
    bx(L, 1.0, 4.0, -.3, .03, .35, .03, 0, 0, 0, IRON); bx(L, 1.0, 4.0, .3, .03, .35, .03, 0, 0, 0, IRON);
    bx(L, 1.0, 3.55, 0, .07, .75, .95, 0, 0, 0, WOOD_D); // hanging board
    bx(L, 1.0, 3.95, 0, .09, .06, 1.0, 0, 0, 0, IRON); // board top bar
    stamp(L, x, z, ry);
   };
   const barrels = (x, z, ry) => {
    const L = [];
    cy(L, 0, .48, 0, .38, .95, 0, 0, 0, BARREL); cy(L, .75, .48, .3, .38, .95, 0, 0, 0, BARREL);
    cy(L, 0, .85, 0, .39, .08, 0, 0, 0, IRON); cy(L, 0, .15, 0, .39, .08, 0, 0, 0, IRON);
    cy(L, .75, .85, .3, .39, .08, 0, 0, 0, IRON); cy(L, .75, .15, .3, .39, .08, 0, 0, 0, IRON);
    cy(L, .35, .34, -.55, .34, .8, Math.PI / 2, 0, 0, BARREL); // lying barrel
    stamp(L, x, z, ry);
   };
   const debris = (x, z, ry) => {
    const L = [];
    bx(L, 0, .25, 0, 1.4, .5, 1.1, 0, .2, 0, STONE);
    bx(L, -.5, .2, .4, .8, .4, .7, 0, -.3, 0, STONE_D);
    bx(L, .45, .3, -.35, .7, .6, .6, 0, .5, 0, STONE);
    bx(L, .1, .55, .1, .6, .3, .5, 0, .1, 0, WOOD_D); // plank on top
    stamp(L, x, z, ry);
   };
   const sacks = (x, z, ry) => {
    const L = [];
    bx(L, 0, .28, 0, .55, .55, .4, 0, .2, 0, SACK);
    bx(L, .5, .25, .2, .45, .45, .35, 0, -.4, 0, SACK_D);
    stamp(L, x, z, ry);
   };
   // Pavement-edge carts (clear of lamps at z=-15/5/25/45 and the car lanes)
   cart(6.4, -8, .3); cart(-6.4, 12, -.4); cart(6.4, 38, .2);
   // Market stalls: two flanking the plaza's south approach, one mid-street
   stall(13.5, -44, .15); stall(-13.5, -44, -.15); stall(13.5, 30, .1);
   // Hanging signs on the inner faces (x=±23) of the x=±29 tenements,
   // 3 m off each doorway. ry=0 extends +x (west row), ry=π extends -x.
   sign(-22, 23, 0); sign(-23, -22, 0); sign(23, 32, Math.PI); sign(26, -22, Math.PI); // city7: (23,-13) sign moved — buried behind the bigglass shopfront
   barrels(6.2, -28, .4); barrels(-6.2, 44, -.3); barrels(12, -18, .9); barrels(-12, 48, .2);
   debris(6.5, -38, .1); debris(-6.5, 2, -.5); debris(6.5, 48, .3); debris(-6.5, -52, .7);
   sacks(5.6, -9.5, 0); sacks(-5.6, 13.5, 0); sacks(12.4, -42.5, 0); sacks(-12.4, -42.5, 0);
   const propGeo = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
   const propMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 });
   const propMesh = new T.Mesh(propGeo, propMat);
   propMesh.castShadow = true; propMesh.receiveShadow = true;
   group.add(propMesh);
   streetPropGeo = propGeo; propMeshOut = propMesh; // step 54: escape the block for the mobile-tier merge
  }
  const matrix = new T.Matrix4(), position = new T.Vector3(), scale = new T.Vector3(), rotation = new T.Quaternion();
  // Round 28 T4: the wrecks used to be a full car() clone each (multi-mesh
  // glTF, one draw call per part, +27 calls at r4). The template is baked ONCE
  // into a single merged geometry — part colors become vertex colors, only
  // position/normal survive — and all three wrecks render as ONE InstancedMesh.
  const bakeWreck = (() => {
    let cached;
    return () => {
      if (cached) return cached;
      const template = car(); template.updateMatrixWorld(true);
      const parts = [], tint = new T.Color(0x3a3128);
      template.traverse(o => {
        if (!o.isMesh || !o.geometry?.attributes?.position) return;
        const src = o.geometry, count = src.attributes.position.count;
        const g = new T.BufferGeometry();
        g.setAttribute('position', src.attributes.position.clone());
        if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone());
        g.applyMatrix4(o.matrixWorld);
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) { colors[i * 3] = tint.r; colors[i * 3 + 1] = tint.g; colors[i * 3 + 2] = tint.b; }
        g.setAttribute('color', new T.BufferAttribute(colors, 3));
        parts.push(g);
      });
      cached = { geo: mergeGeometries(parts, false) };
      return cached;
    };
  })();
  const { geo: wreckGeo } = bakeWreck();
  const wreckMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: .1 });
  const wreckMesh = new T.InstancedMesh(wreckGeo, wreckMat, 3);
  wreckMesh.castShadow = true; wreckMesh.receiveShadow = true;
  [[-58 + lane + 1.2, 18, .35], [58 - lane - 1.2, -30, 2.8], [12, 58 + lane + 1.2, 1.6]].forEach(([wx, wz, yaw], i) => {
    position.set(wx, 0, wz); scale.set(1, 1, 1); rotation.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
    matrix.compose(position, rotation, scale); wreckMesh.setMatrixAt(i, matrix);
  });
  group.add(wreckMesh);
  // Gothic modular prop kit (round 76 T9): ~10 reusable pieces in ONE shared
  // stone material, matching the cathedral/plaza palette. All pieces are baked
  // into a single merged geometry (part colors -> vertex colors) and placed as
  // ONE InstancedMesh — the whole kit costs ~3 draw calls. Purely visual: no
  // colliders, no spawns. Pieces sit on pavement edges / plaza corners, away
  // from the ±3.5 m car lanes and spawn paths.
  const gothicKit = (() => {
    const stone = new T.Color(0x55505c), dark = new T.Color(0x3c3844), ember = new T.Color(0xb03a30);
    const parts = [];
    const piece = (geo, x, y, z, color, ry = 0) => {
      geo.rotateY(ry); geo.translate(x, y, z);
      const n = geo.attributes.position.count, colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b; }
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      parts.push(geo);
    };
    const box = (w, h, d, x, y, z, color, ry = 0) => piece(new T.BoxGeometry(w, h, d), x, y, z, color, ry);
    const cyl = (rt, rb, h, x, y, z, color, seg = 8) => piece(new T.CylinderGeometry(rt, rb, h, seg), x, y, z, color);
    // 1 buttress: sloped pier + pinning block
    box(.5, 3.4, .5, 0, 1.7, 0, stone); box(.7, .8, .7, .5, .4, 0, dark); box(.9, .5, .9, -.35, 3.6, 0, stone);
    // 2 altar plinth: stepped base + slab
    box(1.6, .35, 1.6, 0, .17, 0, dark); box(1.2, .8, 1.2, 0, .75, 0, stone); box(1.5, .18, .9, 0, 1.24, 0, stone);
    // 3 pillar broken: fluted shaft with jagged top (two stacked, offset)
    cyl(.28, .36, 2.6, 0, 1.3, 0, stone); cyl(.24, .28, .7, .12, 3, 0, stone);
    // 4 pillar full: shaft + base + capital
    cyl(.3, .38, 3.6, 0, 1.8, 0, stone); box(.9, .3, .9, 0, .15, 0, dark); box(.95, .35, .95, 0, 3.75, 0, stone);
    // 5 arch fragment: two legs + lintel
    box(.45, 2.6, .45, -1, 1.3, 0, stone); box(.45, 2.6, .45, 1, 1.3, 0, stone); box(2.9, .5, .6, 0, 2.85, 0, stone);
    // 6 tomb slab on plinth
    box(2.2, .3, .9, 0, .15, 0, dark); box(1.9, .22, .7, 0, .42, 0, stone);
    // 7 brazier: stem + bowl + ember coals
    cyl(.09, .16, 1.1, 0, .55, 0, dark); cyl(.42, .22, .3, 0, 1.25, 0, dark); box(.5, .12, .5, 0, 1.42, 0, ember);
    // 8 statue base + hooded figure hint (tapered blocks)
    box(.9, .5, .9, 0, .25, 0, dark); box(.5, 1.1, .4, 0, 1.05, 0, stone); box(.62, .5, .55, 0, 1.85, 0, stone);
    // 9 rubble pile: three chunks
    box(.8, .5, .7, 0, .25, 0, stone); box(.5, .4, .6, .55, .2, .3, dark); box(.4, .3, .4, -.5, .15, -.2, stone);
    // 10 fence finial post: tall post + spike tip
    box(.22, 1.8, .22, 0, .9, 0, dark); cyl(0, .16, .45, 0, 2.05, 0, dark, 4);
    return { geo: mergeGeometries(parts, false) };
  })();
  const gothicMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: .05, envMapIntensity: .45 });
  // Layout: corners & pavement lips; placement table is deterministic.
  const gothicPlacements = [
    [0, 6.2, 0, 'altar'], [0, -6.2, 3.14, 'brazier'],
    [-58 - lane - .6, -20, .5, 'buttress'], [58 + lane + .6, -12, -2.6, 'pillarFull'],
    [-49 + lane, 40, 1.2, 'arch'], [49 - lane, 26, -.9, 'statue'],
    [5.4 - lane, -44, 2.4, 'tomb'], [-5.4 + lane, -52, -.4, 'broken'],
    [49 + lane, 52, 1.9, 'finial'], [-49 - lane, 60, -.7, 'rubble'],
    [58 - lane - .6, 62, .8, 'plinth'], [-58 + lane + .6, 8, -2.2, 'fence'],
  ];
  const gothicMesh = new T.InstancedMesh(gothicKit.geo, gothicMat, gothicPlacements.length);
  gothicMesh.castShadow = true; gothicMesh.receiveShadow = true;
  gothicPlacements.forEach(([gx, gz, yaw], i) => {
    position.set(gx, 0, gz); scale.set(1, 1, 1); rotation.setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
    matrix.compose(position, rotation, scale); gothicMesh.setMatrixAt(i, matrix);
  });
  group.add(gothicMesh);
  const batchMeshes = []; // step 54 (Fable Q8): kept for the mobile-tier merge below
  for(const [material,items]of batches){const mesh=new T.InstancedMesh(cube,material,items.length);items.forEach((a,i)=>{position.set(...a.slice(0,3));scale.set(...a.slice(3));matrix.compose(position,rotation,scale);mesh.setMatrixAt(i,matrix);});mesh.castShadow=true;mesh.receiveShadow=true;batchMeshes.push({mesh,material,items});group.add(mesh);}
  // Step 54 (Fable Q8) — mobile tier: ONE merged vertex-colored street mesh
  // replaces the batch InstancedMeshes + the prop/wreck/gothic meshes
  // (10 draws -> 1). Trade-off, by design: the merge drops the asphalt /
  // cobble PBR maps and per-material roughness, and the `light` batch (the
  // emissive tenement windows) is EXCLUDED so the windows keep glowing.
  // Built once at load (a few thousand verts); hidden until the tier is ON.
  const streetMerged = (() => {
    const prep = (geo, hex = null) => {
      let g = geo.clone();
      if (g.index) g = g.toNonIndexed();
      g.deleteAttribute('uv');
      if (!g.attributes.color) {
        const c = new T.Color(hex ?? 0xffffff), n = g.attributes.position.count;
        const arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
        g.setAttribute('color', new T.BufferAttribute(arr, 3));
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      return g;
    };
    const parts = [];
    for (const { material, items } of batchMeshes) {
      if (material === light) continue;
      for (const a of items) {
        const g = new T.BoxGeometry(1, 1, 1);
        position.set(a[0], a[1], a[2]); scale.set(a[3], a[4], a[5]);
        rotation.identity();
        matrix.compose(position, rotation, scale);
        g.applyMatrix4(matrix);
        parts.push(prep(g, material.color.getHex()));
      }
    }
    parts.push(prep(streetPropGeo));
    const _up = new T.Vector3(0, 1, 0);
    [[-58 + lane + 1.2, 18, .35], [58 - lane - 1.2, -30, 2.8], [12, 58 + lane + 1.2, 1.6]].forEach(([wx, wz, yaw]) => {
      const g = prep(wreckGeo);
      position.set(wx, 0, wz); scale.set(1, 1, 1); rotation.setFromAxisAngle(_up, yaw);
      matrix.compose(position, rotation, scale); g.applyMatrix4(matrix);
      parts.push(g);
    });
    gothicPlacements.forEach(([gx, gz, yaw]) => {
      const g = prep(gothicKit.geo);
      position.set(gx, 0, gz); scale.set(1, 1, 1); rotation.setFromAxisAngle(_up, yaw);
      matrix.compose(position, rotation, scale); g.applyMatrix4(matrix);
      parts.push(g);
    });
    const merged = new T.Mesh(
      mergeGeometries(parts, false),
      new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: .05, envMapIntensity: .45 }));
    merged.castShadow = true; merged.receiveShadow = true;
    merged.visible = false; merged.name = 'StreetMergedMobile';
    group.add(merged);
    return merged;
  })();
  let cityTierOn = false;
  function applyCityTier(on) {
    cityTierOn = on;
    for (const { mesh, material } of batchMeshes) if (material !== light) mesh.visible = !on;
    propMeshOut.visible = !on; wreckMesh.visible = !on; gothicMesh.visible = !on;
    streetMerged.visible = on;
    // pareto: civilians are 11 visible prims each, frustumCulled=false (66 draws
    // for 6, always). Mobile keeps 2, hides 4 (-44). Sim/wanted unchanged.
    civilians.forEach((a, i) => { a.root.visible = !on || i < 2; });
    // pareto: traffic headlight glow+pool (-2/car x6 = -12); lamp glow pools (-1)
    for (const c of traffic) c.traverse(o => { if (o.name === 'carGlow' || o.name === 'carPool') o.visible = !on; });
    lampPoolMesh.visible = !on;
  }
  registerMobileTierHandler(applyCityTier);
  const civilians=Array.from({length:6},()=>{const a=actor(false,true);scene.add(a.root);markActorLayer(a.root);return a;}); // step 49: civilians live on layer 1 (out of the puddle reflection)
  const traffic=Array.from({length:6},()=>{const a=car();scene.add(a);return a;});
  const props=[];
  const drop=new T.Group(),crate=new T.Mesh(new T.BoxGeometry(1.4,1.1,1.4),new T.MeshStandardMaterial({color:0x4c86c2,metalness:.3}));crate.position.y=.6;drop.add(crate);
  const canopy=new T.Mesh(new T.SphereGeometry(2.2,12,8,0,Math.PI*2,0,Math.PI/2),new T.MeshStandardMaterial({color:0xd5c9af,side:T.DoubleSide}));canopy.position.y=3;drop.add(canopy);scene.add(drop);
  const target=new T.Mesh(new T.TorusGeometry(5,.07,5,48),new T.MeshBasicMaterial({color:0xffd392,transparent:true,opacity:.55,blending:T.AdditiveBlending,depthWrite:false}));target.rotation.x=Math.PI/2;target.position.set(0,.05,52);scene.add(target);
  const rainArray=new Float32Array(240*3);for(let i=0;i<rainArray.length;i+=3){rainArray[i]=(Math.random()-.5)*80;rainArray[i+1]=Math.random()*25;rainArray[i+2]=(Math.random()-.5)*80;}
  const rainGeo=new T.BufferGeometry();rainGeo.setAttribute('position',new T.BufferAttribute(rainArray,3));
  const rain=new T.Points(rainGeo,new T.PointsMaterial({color:0xa8c5e4,size:.1,transparent:true,opacity:.65}));scene.add(rain);
  const night=new T.Color(0x130e19),day=new T.Color(0x74899e),fog=new T.Color(0x57606b);
  const _tintTmp=new T.Color(),_horizonTmp=new T.Color(); // shared-horizon scratch (no per-frame alloc)
  function sync(s,hemi,moon) {
    drop.visible=Boolean(s.airdrop);if(s.airdrop){drop.position.set(s.airdrop.x,s.airdrop.y,s.airdrop.z);canopy.visible=s.airdrop.y>0;}
    civilians.forEach((a,i)=>{const n=s.city.civilians[i];a.root.visible=n.hp>0&&(!cityTierOn||i<2);if(!a.root.visible)return;a.root.position.set(n.x,0,n.z);a.root.rotation.y=n.direction>0?Math.PI:0;n.gait=(n.gait||0)+Math.min(.1,s.time-(n.lastT||s.time))*(s.wanted>0&&Math.hypot(n.x-s.player.x,n.z-s.player.z)<25?6.5:1.8)*Math.PI;n.lastT=s.time;pose(a,n.gait,.25,0,0,0);});
    traffic.forEach((a,i)=>{const t=s.city.traffic[i];a.position.set(t.x,0,t.z);a.rotation.y=t.yaw+Math.PI;});
    s.city.props.forEach((p,i)=>{if(!props[i]){const a=new T.Mesh(p.kind==='barrel'?new T.CylinderGeometry(.5,.5,1.25,12):new T.BoxGeometry(1.4,1.4,1.4),new T.MeshStandardMaterial({color:p.kind==='barrel'?0xad3832:0x735846,roughness:.65}));a.position.set(p.x,.7,p.z);a.userData.prop=i;scene.add(a);props[i]=a;}props[i].visible=p.hp>0;});
    target.visible=s.city.mission<2;
    skyTint.copy(night).lerp(day,s.city.daylight);if(s.city.weather==='Foggy')skyTint.lerp(fog,.6);
    if (s.storySealFlash > 0) { skyTint.lerp(_sealRed, Math.min(.55, s.storySealFlash * .5)); const _dt = Math.min(.1, Math.max(0, s.time - (s._sealFlashLt ?? s.time))); s._sealFlashLt = s.time; s.storySealFlash = Math.max(0, s.storySealFlash - _dt / 6); } // step 54 (Fable Q9): main.js sets state.storySealFlash=1 on the wave-3/6/9 beats and the wave-10 final seal; fog follows because fogHorizon is derived from skyTint below. Decays over ~6 s of game time — frozen while the boss interrupt holds the sim, so the red sky holds through the exchange.
    _tintTmp.copy(skyTint).multiplyScalar(3);_tintTmp.setRGB(Math.min(2.2,Math.max(0,_tintTmp.r)),Math.min(2.2,Math.max(0,_tintTmp.g)),Math.min(2.2,Math.max(0,_tintTmp.b)));_horizonTmp.copy(HORIZON).multiplyScalar(1.18).multiply(_tintTmp);fogHorizon.copy(_horizonTmp);scene.fog.color.copy(fogHorizon);scene.fog.far=s.city.weather==='Foggy'?65:145; // fog = shared horizon colour (step 37): HORIZON*1.18*clamp(skyTint*3,0,2.2), same value the sky dome reads as uFogHorizon
    syncWorldSkyDome(); // step 44b: visible world dome horizon band tracks fogHorizon (Candidate A blend, per frame)
    hemi.intensity=2.2+s.city.daylight*1.7;moon.intensity=2.5+s.city.daylight*2;light.emissiveIntensity=2-s.city.daylight*1.8;
    lampPoolMesh.material.opacity=.8*(1-s.city.daylight);lampPoolMesh.visible=s.city.daylight<.95;
    rain.visible=s.city.weather==='Rainy';rain.position.set(s.player.x,0,s.player.z);
    if(rain.visible){for(let i=1;i<rainArray.length;i+=3)rainArray[i]=(25-((s.time*15+i*.017)%25));rainGeo.attributes.position.needsUpdate=true;}
    // Section/world (check 2): hero point lights follow the player in the
    // outer districts — each glides to the nearest street-lamp post, so the
    // lit patch travels with the player instead of staying on the central
    // street. Inside the central district (|x|,|z| < 22) the lamps stay on
    // their hero posts: the approved plaza lighting is never disturbed.
    // Mode hysteresis (engage past 30, release inside 22) stops flapping
    // at the boundary; an 8 m hysteresis stops anchor flapping between
    // posts; a per-frame lerp keeps the glide smooth. Same two
    // PointLights — the light budget does not change.
    const HL = world.heroLamps;
    if (HL && HL.cityAnchors) {
      const px = s.player.x, pz = s.player.z;
      const m = Math.max(Math.abs(px), Math.abs(pz));
      if (m > 30) HL.far = true; else if (m < 22) HL.far = false;
      const nearest = (ex) => { let b = null, bd = 1e9; for (const a of HL.cityAnchors) { if (a === ex) continue; const d = Math.hypot(a.x - px, a.z - pz); if (d < bd) { bd = d; b = a; } } return { a: b, d: bd }; };
      for (const L of [HL.a, HL.b]) {
        const other = L === HL.a ? HL.b : HL.a;
        if (!HL.far) { L.anchor = L.home; }
        else {
          const curD = Math.hypot(L.anchor.x - px, L.anchor.z - pz);
          const n = nearest(other.anchor);
          if (n.a !== L.anchor && n.d < curD - 8) L.anchor = n.a;
        }
        const t = L.anchor;
        const dt = Math.min(.1, Math.max(0, s.time - (L._lt ?? s.time))); L._lt = s.time;
        const k = 1 - Math.exp(-3 * dt); // frame-rate independent glide (~1 s)
        L.light.position.x += (t.x - L.light.position.x) * k;
        L.light.position.y += (t.y - L.light.position.y) * k;
        L.light.position.z += (t.z - L.light.position.z) * k;
        L.glow.position.copy(L.light.position);
        L.sprite.position.copy(L.light.position);
      }
    }
  }
  applyCityTier(isMobileTier()); // pareto BUGFIX: tier is set at boot BEFORE makeCity lazily runs, so the registered handler never saw the initial state — street merge/civilian cuts were dead on phone
  return {sync,props,civilians,setMobileTier: applyCityTier}; // step 54: direct city-tier handle (world.js setMobileTier also calls it)
}
export function drawMap(canvas,s) {
  const ctx=canvas.getContext('2d'),size=canvas.width,unit=size/160,center=size/2;
  ctx.fillStyle='#15141b';ctx.fillRect(0,0,size,size);
  ctx.strokeStyle='#5a5660';ctx.lineWidth=8*unit;
  for(const x of roads){ctx.beginPath();ctx.moveTo(center+x*unit,0);ctx.lineTo(center+x*unit,size);ctx.stroke();}
  for(const z of [-58,52]){ctx.beginPath();ctx.moveTo(0,center+z*unit);ctx.lineTo(size,center+z*unit);ctx.stroke();}
  function dot(x,z,color,r=2){ctx.fillStyle=color;ctx.beginPath();ctx.arc(center+x*unit,center+z*unit,r,0,Math.PI*2);ctx.fill();}
  if(s.mode==='royale'){ctx.strokeStyle='#F2A900';ctx.lineWidth=1;ctx.beginPath();ctx.arc(center,center,s.zone*unit,0,Math.PI*2);ctx.stroke();}
  for(const e of s.enemies)if(e.hp>0)dot(e.x,e.z,'#F2A900');
  for(const c of s.cars)dot(c.x,c.z,'#ffd392',4);
  for(const l of s.loot)dot(l.x,l.z,'#92cfb4',2);
  if(s.airdrop)dot(s.airdrop.x,s.airdrop.z,'#79bdff',5);
  if(s.city.mission<2){ctx.strokeStyle='#ffd392';ctx.strokeRect(center-4,center+52*unit-4,8,8);}
  const p=s.player;ctx.save();ctx.translate(center+p.x*unit,center+p.z*unit);ctx.rotate(-p.yaw);ctx.fillStyle='#ffffff';ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(-4,4);ctx.lineTo(4,4);ctx.closePath();ctx.fill();ctx.restore();
}
