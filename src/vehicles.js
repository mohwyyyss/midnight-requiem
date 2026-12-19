import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import tevyGlbUrl from '../assets/models/tevy-muscle-car.glb';

// Round 49: the glTF "ToyCar" read as a low-poly wedge on screen, so the
// vehicle is now fully procedural: a side-profile shape (hood → windshield →
// roof → trunk) extruded with a bevel for the body shell, real wheel wells
// with detailed wheels (tire + chrome hub + spokes), chrome bumpers/trim,
// emissive head- and taillights and clearcoat gold paint. Same API as before:
// loadVehicles() prepares the LOD levels, vehicleMesh() returns one car.
// The rig (headlights, beam, mission target) expects the nose along +z, so
// the finished car group is yawed -90° from its build space (nose along +x).
let template, distantTemplate;

const gold = () => new T.MeshPhysicalMaterial({
  color: 0xd9a13c, metalness: .85, roughness: .28, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 2
});
const chrome = () => new T.MeshStandardMaterial({ color: 0xf2f4f8, metalness: 1, roughness: .1, envMapIntensity: 1.8 });
const blackTrim = () => new T.MeshStandardMaterial({ color: 0x0e0f12, metalness: .3, roughness: .6 });
const glassMat = () => new T.MeshStandardMaterial({ color: 0x1a2833, metalness: .6, roughness: .08, transparent: true, opacity: .55, envMapIntensity: 1.6 });
const tireMat = () => new T.MeshStandardMaterial({ color: 0x141416, roughness: .9 });

function buildCar(detail = true) {
  const g = new T.Group();
  const bodyMeshes = [];                // body meshes (carBody group when detail)
  const wheelPivots = {};               // key -> { steer, spin } (detail only)
  const W = 1.84;                       // body width (build space: x = length)
  // side profile (x = length, y = height), nose at +x — shaped hood, raked
  // windshield, flat roof, deck and trunk lid; rocker line low at y=.2
  const prof = new T.Shape();
  prof.moveTo(-2.15, .32);              // rear bumper lower lip
  prof.lineTo(-2.18, .68);              // rear face
  prof.lineTo(-1.95, .82);              // trunk lip
  prof.lineTo(-1.28, .86);              // trunk lid
  prof.lineTo(-.72, 1.32);              // C-pillar / rear glass
  prof.lineTo(.28, 1.34);               // roof
  prof.lineTo(1.02, .84);               // A-pillar / windshield rake
  // Round 56: hood with a crown — quadratic apex over the fender line instead
  // of one flat slope, plus a nose dip where it meets the grille
  prof.quadraticCurveTo(1.55, .87, 1.85, .74);
  prof.quadraticCurveTo(2.0, .68, 2.14, .6); // nose dip
  prof.lineTo(2.18, .3);                // front bumper lower lip
  prof.lineTo(1.6, .2);                 // rocker
  prof.lineTo(-1.6, .2);
  prof.closePath();
  const bodyGeo = new T.ExtrudeGeometry(prof, { depth: W - .12, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: detail ? 3 : 1, curveSegments: detail ? 8 : 2, steps: 1 });
  bodyGeo.translate(0, 0, -(W - .12) / 2); bodyGeo.computeVertexNormals();
  bodyMeshes.push(new T.Mesh(bodyGeo, gold()));
  // glass: raked windshield and rear panes plus side windows, inset so the
  // body frame reads around them — round 50: all panes merged into ONE mesh
  // (4 draws → 1 per car)
  const glassParts = [];
  const wsGeo = new T.BoxGeometry(1.0, .035, W - .34);
  const ws = wsGeo.clone().toNonIndexed(); ws.rotateZ(.62); ws.translate(.62, 1.1, 0); glassParts.push(ws);
  const rr = wsGeo.clone().toNonIndexed(); rr.rotateZ(-.72); rr.translate(-.98, 1.1, 0); glassParts.push(rr);
  for (const s of [1, -1]) {
    const side = new T.BoxGeometry(1.7, .34, .03).toNonIndexed();
    side.rotateZ(.045); side.translate(-.2, 1.06, s * (W / 2 - .12)); glassParts.push(side);
  }
  bodyMeshes.push(new T.Mesh(mergeGeometries(glassParts, false), glassMat()));
  // wheels: dark half-cylinder wheel wells so the arches read as cut-outs,
  // then tire + chrome hub + four spokes, all merged per material. Round 50:
  // wells + grille merge into one black-trim mesh; spokes 5 → 4 per wheel
  // (the perf round-49 overage came from here).
  const wellGeo = new T.CylinderGeometry(.44, .44, W - .06, 16, 1, true);
  const tireParts = [], hubParts = [], spokeParts = [], blackParts = [wellGeo.clone().toNonIndexed().translate(0, 0, 0)];
  // Wheel corners: build-space nose is +x, so front wheels sit at x=+1.32.
  // (Build-space right is +z, so FR/RR are the +z pair.)
  const wheelDefs = [[1.32, W / 2 - .06, 'FR'], [1.32, -(W / 2 - .06), 'FL'], [-1.32, W / 2 - .06, 'RR'], [-1.32, -(W / 2 - .06), 'RL']];
  for (const [wx, wz, key] of wheelDefs) {
    const well = wellGeo.clone().toNonIndexed(); well.rotateX(Math.PI / 2); well.translate(wx, .36, wz);
    blackParts.push(well);
    const tire = new T.CylinderGeometry(.36, .36, .24, detail ? 22 : 10);
    tire.rotateX(Math.PI / 2); tire.translate(wx, .36, wz);
    const hub = new T.CylinderGeometry(.15, .15, .26, detail ? 14 : 8);
    hub.rotateX(Math.PI / 2); hub.translate(wx, .36, wz);
    const spokes = [];
    if (detail) for (let s = 0; s < 4; s++) {
      const ang = s * Math.PI * 2 / 4 + Math.PI / 4;
      const spoke = new T.BoxGeometry(.07, .21, .27);
      spoke.rotateX(-ang); spoke.translate(wx, .36 + Math.cos(ang) * .17, wz + Math.sin(ang) * .17);
      spokes.push(spoke.toNonIndexed());
    }
    if (detail) {
      // Separated wheel: steer pivot at the axle, spin pivot inside it.
      // Axle is build-space Z, so the wheel spins about local Z.
      const steer = new T.Group(); steer.name = `wheel${key}-steer`; steer.position.set(wx, .36, wz);
      const spin = new T.Group(); spin.name = `wheel${key}-spin`; steer.add(spin);
      const tireGeo = tire.toNonIndexed(); tireGeo.translate(-wx, -.36, -wz);
      spin.add(new T.Mesh(tireGeo, tireMat()));
      const hubGeo = mergeGeometries([hub.toNonIndexed(), ...spokes], false); hubGeo.translate(-wx, -.36, -wz);
      spin.add(new T.Mesh(hubGeo, chrome()));
      wheelPivots[key] = { steer, spin };
    } else {
      tireParts.push(tire.toNonIndexed());
      hubParts.push(hub.toNonIndexed());
      spokeParts.push(...spokes);
    }
  }
  { // nose grille joins the same black-trim mesh (one more draw saved)
    const grille = new T.BoxGeometry(.06, .2, W - .5).toNonIndexed(); grille.translate(2.2, .48, 0);
    blackParts.push(grille);
  }
  bodyMeshes.push(new T.Mesh(mergeGeometries(blackParts, false), blackTrim()));
  if (!detail) {
    bodyMeshes.push(new T.Mesh(mergeGeometries(tireParts, false), tireMat()));
    bodyMeshes.push(new T.Mesh(mergeGeometries(hubParts, false), chrome()));
    if (spokeParts.length) bodyMeshes.push(new T.Mesh(mergeGeometries(spokeParts, false), chrome()));
  }
  // chrome: bumpers front/rear plus side trim strips and exhaust tips,
  // merged to one mesh (round 50: exhausts folded in, 2 draws saved)
  const chromeParts = [
    new T.BoxGeometry(.1, .14, W - .1).translate(2.22, .42, 0),
    new T.BoxGeometry(.1, .16, W - .1).translate(-2.24, .44, 0),
    new T.BoxGeometry(3.4, .07, .05).translate(0, .3, W / 2 - .02),
    new T.BoxGeometry(3.4, .07, .05).translate(0, .3, -(W / 2 - .02)),
    new T.CylinderGeometry(.05, .05, .12, 10).rotateZ(Math.PI / 2).translate(-2.2, .3, .5),
    new T.CylinderGeometry(.05, .05, .12, 10).rotateZ(Math.PI / 2).translate(-2.2, .3, -.5),
  ].map(geo => geo.toNonIndexed());
  bodyMeshes.push(new T.Mesh(mergeGeometries(chromeParts, false), chrome()));
  // Round 56: hood bodywork detail — raised fender rails running the hood's
  // length (gold, merged into the crown geometry pass) and a power bulge over
  // the engine, so the top face reads as shaped panels from any angle.
  const hoodParts = [];
  for (const s of [1, -1]) {
    const rail = new T.CapsuleGeometry(.035, 1.0, 3, 6).rotateZ(Math.PI / 2);
    rail.translate(1.35, .8, s * (W / 2 - .28));
    hoodParts.push(rail.toNonIndexed());
  }
  const bulge = new T.SphereGeometry(.3, 12, 6).scale(.85, .3, 1.1);
  bulge.translate(1.32, .8, 0);
  hoodParts.push(bulge.toNonIndexed());
  const hoodDetail = new T.Mesh(mergeGeometries(hoodParts, false), gold());
  bodyMeshes.push(hoodDetail);
  // headlight buckets + emissive lenses, taillights — Round 56: each lens sits
  // in a raised chrome ring housing so the front reads as real lamp assemblies
  const headParts = [], tailParts = [];
  for (const s of [1, -1]) {
    headParts.push(new T.CylinderGeometry(.09, .09, .06, 12).rotateZ(Math.PI / 2).translate(2.16, .62, s * (W / 2 - .38)).toNonIndexed());
    headParts.push(new T.TorusGeometry(.105, .028, 6, 14).rotateY(Math.PI / 2).translate(2.19, .62, s * (W / 2 - .38)).toNonIndexed());
    tailParts.push(new T.BoxGeometry(.05, .1, .34).translate(-2.21, .74, s * (W / 2 - .38)).toNonIndexed());
  }
  bodyMeshes.push(new T.Mesh(mergeGeometries(headParts, false), chrome()));
  const headLens = new T.Mesh(mergeGeometries(headParts, false), new T.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffe9b0, emissiveIntensity: 1.6 }));
  headLens.position.x = .045; headLens.scale.set(.4, .7, .7); bodyMeshes.push(headLens);
  const tailMesh = new T.Mesh(mergeGeometries(tailParts, false), new T.MeshStandardMaterial({ color: 0x5a0d0d, emissive: 0xff2a1a, emissiveIntensity: 1.4 }));
  tailMesh.name = 'role-redlamp'; bodyMeshes.push(tailMesh);
  if (detail) {
    // Drivable build: body in its own group (roll/pitch/bob) + separated wheels.
    const body = new T.Group(); body.name = 'carBody';
    for (const m of bodyMeshes) body.add(m);
    g.add(body);
    for (const k of ['FL', 'FR', 'RL', 'RR']) g.add(wheelPivots[k].steer);
    g.userData.driveSpec = { spinAxis: 'z', spinSign: -1, wheelR: 0.36 };
  } else {
    for (const m of bodyMeshes) g.add(m);
  }
  g.rotation.y = -Math.PI / 2; // nose from +x to +z for the headlight rig
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// Round 91: the drivable car is the real tevy.dev muscle-car GLB (CC0),
// merged per visual role so the 77 multi-primitive meshes cost 12 draw
// calls instead of 77 (near the procedural car's 11). The GLB ships
// meshopt-compressed (decoded like every other GLB) and its two KTX2
// textures (body AO, tire normal) were stripped offline — the file in
// assets/models/ carries no KTX2, so no transcoder ships with the game.
// Paint is recolored GOLD (mission car); the rest keeps the GLB's own
// colors, collapsed into roles by (color, metal, rough). Uniform scale
// 0.89 matches the procedural footprint (4.9 m → 4.36 m long) so the
// headlight rig (nose +z) and the 1.5 m car collider are unchanged.
// On load/merge failure the procedural car is used instead (warn only).
const TEVY_SCALE = 0.89;
const TEVY_ROLES = {
  paint: ['paint_body', 'paint'],
  black: ['trim_matte', 'trim_matte_body', 'trim_gloss_body', 'panel_gap', 'panel_gap_body', 'interior', 'backlight_body', 'screen', 'leather'],
  chrome: ['chrome', 'chrome_body', 'reflector', 'reflector_body'],
  bright: ['rim_machined', 'mirror_glass', 'brake_disc'],
  glass: ['glass'],
  rubber: ['rubber', 'tire'],
  rimdark: ['rim_paint', 'rim_paint_body', 'caliper'],
  amber: ['lamp_amber_body'],
  redlamp: ['lamp_red_body'],
  frontlight: ['light_front_body'],
  rearlight: ['light_rear_body'],
  stripe: ['stripe_body'],
};
function tevyRoleMat(role) {
  switch (role) {
    case 'paint': return new T.MeshPhysicalMaterial({ color: 0xd9a13c, metalness: .85, roughness: .28, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 2 });
    case 'black': return new T.MeshStandardMaterial({ color: 0x111114, metalness: .3, roughness: .6 });
    case 'chrome': return new T.MeshStandardMaterial({ color: 0xf2f4f8, metalness: 1, roughness: .1, envMapIntensity: 1.8 });
    case 'bright': return new T.MeshStandardMaterial({ color: 0xdcdfe4, metalness: 1, roughness: .14, envMapIntensity: 1.8 });
    case 'glass': return new T.MeshStandardMaterial({ color: 0x1a2833, metalness: .6, roughness: .08, transparent: true, opacity: .55, envMapIntensity: 1.6 });
    case 'rubber': return new T.MeshStandardMaterial({ color: 0x141416, roughness: .9 });
    case 'rimdark': return new T.MeshStandardMaterial({ color: 0x1a1a1d, metalness: .8, roughness: .4 });
    case 'amber': return new T.MeshStandardMaterial({ color: 0xcc4400, emissive: 0xff7a00, emissiveIntensity: 1.2, roughness: .08 });
    case 'redlamp': return new T.MeshStandardMaterial({ color: 0x5a0d0d, emissive: 0xff2a1a, emissiveIntensity: 1.4, roughness: .08 });
    case 'frontlight': return new T.MeshStandardMaterial({ color: 0xe8e8e8, emissive: 0xfff2cf, emissiveIntensity: 1, roughness: .1 });
    case 'rearlight': return new T.MeshStandardMaterial({ color: 0x5a0d0d, emissive: 0xff2a1a, emissiveIntensity: 1.2, roughness: .1 });
    case 'stripe': return new T.MeshStandardMaterial({ color: 0xcccccc, metalness: 0, roughness: .3 });
    default: return new T.MeshStandardMaterial({ color: 0x888888, roughness: .7 });
  }
}
function tevyRoleOf(materialName) {
  for (const [role, names] of Object.entries(TEVY_ROLES)) if (names.includes(materialName)) return role;
  return null;
}
function buildTevyCar(gltf) {
  gltf.scene.updateMatrixWorld(true);
  // Dequantize to true floats BEFORE any matrix math: some tevy parts store
  // positions/normals as normalized ints (KHR_mesh_quantization) and others
  // as floats — mergeGeometries fails on mixed array types. three's
  // BufferAttribute.getX/Y/Z/W ALREADY denormalizes normalized ints
  // (int * 1/maxInt), so copy the getters as-is. The old code multiplied by
  // 1/maxInt a SECOND time — double-scaling every quantized part, which
  // squashed the car to 0.71 m tall, 3.23 m long, floating 0.23 m off the
  // ground (step 20 probe: raw GLB is 2.16 x 1.31 x 4.9 m, wheels at y=0).
  const floatAttr = (attr) => {
    const itemSize = attr.itemSize, count = attr.count;
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) {
      out[i * itemSize] = attr.getX(i);
      if (itemSize > 1) out[i * itemSize + 1] = attr.getY(i);
      if (itemSize > 2) out[i * itemSize + 2] = attr.getZ(i);
      if (itemSize > 3) out[i * itemSize + 3] = attr.getW(i);
    }
    return new T.BufferAttribute(out, itemSize);
  };
  // Wheels are separated by NODE name (wheel_FL/FR/RL/RR_mesh) so the
  // drivable car gets spinning + steering wheels; everything else merges
  // per role into the body. The tire part's bbox center is the axle.
  const buckets = new Map();            // role -> geos (body)
  const wheelBuckets = { FL: new Map(), FR: new Map(), RL: new Map(), RR: new Map() };
  const tireCenter = {};
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    // One mesh per primitive is already how the loader built it; bucket each
    // mesh under its first material's role (multi-material meshes do not
    // occur in this GLB — every mesh carries one material).
    const role = tevyRoleOf(mats[0]?.name || '');
    if (!role) return;
    let geo = o.geometry.clone();
    geo.setAttribute('position', floatAttr(geo.attributes.position));
    if (geo.attributes.normal) geo.setAttribute('normal', floatAttr(geo.attributes.normal));
    geo.applyMatrix4(o.matrixWorld);
    if (geo.index) geo = geo.toNonIndexed();
    for (const a of ['uv', 'uv1', 'tangent', 'color']) geo.deleteAttribute(a);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    // Wheel corner from the NODE group name: a multi-primitive node loads as
    // a Group named e.g. wheel_FL_mesh whose child meshes carry the SHUFFLED
    // mesh name wheel_RL_mesh_1..4, so the mesh's own name lies — the parent
    // chain is authoritative. Fall back to o.name for single-primitive nodes.
    let w = null;
    for (let a = o.parent; a && !w; a = a.parent) w = /^wheel_(FL|FR|RL|RR)/.exec(a.name || '')?.[1] || null;
    if (!w) w = /^wheel_(FL|FR|RL|RR)/.exec(o.name || '')?.[1] || null;
    if (w) {
      if (role === 'rubber') { geo.computeBoundingBox(); tireCenter[w] = geo.boundingBox.getCenter(new T.Vector3()); }
      if (!wheelBuckets[w].has(role)) wheelBuckets[w].set(role, []);
      wheelBuckets[w].get(role).push(geo);
    } else {
      if (!buckets.has(role)) buckets.set(role, []);
      buckets.get(role).push(geo);
    }
  });
  const g = new T.Group();
  g.name = 'TevyCar';
  const body = new T.Group(); body.name = 'carBody'; g.add(body);
  for (const [role, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    if (!merged) { console.warn('[vehicles] tevy merge failed for role', role); continue; }
    const mesh = new T.Mesh(merged, tevyRoleMat(role));
    mesh.name = 'role-' + role;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.asset = 'tevy.dev · glTF · CC0';
    body.add(mesh);
  }
  for (const w of ['FL', 'FR', 'RL', 'RR']) {
    const c = tireCenter[w];
    if (!c || !wheelBuckets[w].size) { console.warn('[vehicles] tevy wheel missing:', w); continue; }
    const steer = new T.Group(); steer.name = `wheel${w}-steer`; steer.position.copy(c);
    const spin = new T.Group(); spin.name = `wheel${w}-spin`; steer.add(spin);
    for (const [role, geos] of wheelBuckets[w]) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.translate(-c.x, -c.y, -c.z);
      const mesh = new T.Mesh(merged, tevyRoleMat(role));
      mesh.name = `wheel${w}-${role}`;
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.asset = 'tevy.dev · glTF · CC0';
      spin.add(mesh);
    }
    g.add(steer);
  }
  if (!g.children.length) throw new Error('tevy GLB produced no merged meshes');
  g.scale.setScalar(TEVY_SCALE);
  g.userData.driveSpec = { spinAxis: 'x', spinSign: 1, wheelR: 0.33 * TEVY_SCALE };
  return g;
}

// Kept async and awaited by the boot sequence (main.js loads characters and
// vehicles together); the tevy GLB replaces the procedural near template,
// the procedural low-detail car stays as the distant LOD level.
export async function loadVehicles() {
  distantTemplate = buildCar(false); // fewer segments, no spokes
  try {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(tevyGlbUrl);
    template = buildTevyCar(gltf);
  } catch (e) {
    console.warn('[vehicles] tevy GLB failed, procedural car kept:', e?.message || e);
    template = buildCar(true);
  }
}
export function vehicleMesh() {
  if (!template) throw new Error('Vehicle model has not loaded yet');
  const group = new T.Group();
  const lod = new T.LOD();
  const near = template.clone(true);
  lod.addLevel(near, 0);
  lod.addLevel(distantTemplate.clone(true), 12);
  group.add(lod);
  // Drive parts live in the near LOD clone (names survive clone(); the
  // template's driveSpec primitives survive the JSON userData copy).
  let drive = null;
  const spec = near.userData.driveSpec || null;
  if (spec) {
    const body = near.getObjectByName('carBody');
    const wheels = {};
    for (const w of ['FL', 'FR', 'RL', 'RR']) {
      const steer = near.getObjectByName(`wheel${w}-steer`);
      const spin = near.getObjectByName(`wheel${w}-spin`);
      if (steer && spin) wheels[w] = { steer, spin };
    }
    const tailMats = [];
    for (const n of ['role-redlamp', 'role-rearlight']) { const m = near.getObjectByName(n); if (m?.material) tailMats.push(m.material); }
    if (body && Object.keys(wheels).length === 4) drive = { body, wheels, tailMats, ...spec };
    else console.warn('[vehicles] drive parts incomplete in clone, dynamics off');
  }
  // Headlights: night scene, the gold car needs to read as a running car.
  // One shadowless SpotLight for the beam, one merged additive lens-glow pair
  // and one radial-gradient pool of light on the road — +2 draw calls total,
  // all decorative meshes raycast-disabled. The lamp carries life: a slow
  // mains hum plus a fast ballast jitter, driving beam intensity, lens glow
  // and pool together (each car gets its own random phase).
  // Step 20: re-seated to the true lamp height — the fixed tevy lamps sit at
  // y 0.47–0.52 (probe-car20b); the old .72/.68 heights were tuned to the
  // squashed car and floated above the lamps.
  // Step 30 (perf): the headlight SpotLight is skipped on touch devices —
  // the emissive lens glow + road pool meshes stay, so the car still reads
  // as running; 8 cars x 1 SpotLight was over half the scene's lights.
  // (beam.intensity is still animated below; a detached light is harmless.)
  const touch30 = matchMedia('(pointer:coarse)').matches || innerWidth <= 800;
  const beam = new T.SpotLight(0xffe3b0, 26, 34, .46, .55, 1.4);
  beam.position.set(0, .52, 1.95); beam.castShadow = false;
  beam.target.position.set(0, -.4, 14); if (!touch30) group.add(beam, beam.target);
  const lensGeo = new T.PlaneGeometry(.3, .16);
  const glow = new T.Mesh(
    mergeGeometries([lensGeo.clone().translate(.56, .5, 2.01), lensGeo.clone().translate(-.56, .5, 2.01)]),
    new T.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  glow.raycast = () => {}; glow.castShadow = false; glow.name = 'carGlow'; group.add(glow); // pareto: named for mobile-tier hide
  // Pool with depth: the hotspot sits right under the lamps (canvas top maps
  // to the near edge of the plane) and smears down-road with a long falloff,
  // instead of a centered flat disc. A faint wide under-glow fills the sides.
  const poolCanvas = document.createElement('canvas'); poolCanvas.width = poolCanvas.height = 128;
  const pctx = poolCanvas.getContext('2d');
  const grad = pctx.createRadialGradient(64, 14, 2, 64, 22, 112);
  grad.addColorStop(0, 'rgba(255,232,180,.95)'); grad.addColorStop(.3, 'rgba(255,220,150,.38)'); grad.addColorStop(1, 'rgba(255,214,140,0)');
  pctx.fillStyle = grad; pctx.fillRect(0, 0, 128, 128);
  const wide = pctx.createRadialGradient(64, 24, 2, 64, 24, 60);
  wide.addColorStop(0, 'rgba(255,226,170,.35)'); wide.addColorStop(1, 'rgba(255,226,170,0)');
  pctx.fillStyle = wide; pctx.fillRect(0, 0, 128, 128);
  const pool = new T.Mesh(new T.PlaneGeometry(4.6, 8.5), new T.MeshBasicMaterial({ map: new T.CanvasTexture(poolCanvas), color: 0xffffff, transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, .03, 6.2); pool.name = 'carPool'; // pareto: named for mobile-tier hide
  pool.raycast = () => {}; pool.receiveShadow = false; group.add(pool);
  const flick = Math.random() * 6.28;
  // Drive dynamics, derived with NO main.js changes: main.js sets the mesh
  // position/yaw from state.cars BEFORE calling tick, so speed, steering
  // angle and acceleration come from frame-to-frame deltas of the group.
  // (Signed speed uses the model's forward: -sin(yaw), -cos(yaw).)
  let prevT = null, prevYaw = 0, prevSpeed = 0;
  const prevPos = new T.Vector3();
  let speedSm = 0, accelSm = 0, steerSm = 0, spinAngle = 0, brakeSm = 1.4;
  group.userData.tick = t => {
    const f = .94 + .045 * Math.sin(t * 9.3 + flick) + .025 * Math.sin(t * 33.7 + flick * 2.7);
    beam.intensity = 26 * f;
    glow.material.opacity = .8 * f;
    pool.material.opacity = .5 * (.82 + .18 * f);
    if (!drive) return;
    if (prevT === null) { prevT = t; prevPos.copy(group.position); prevYaw = group.rotation.y; return; }
    const dt = t - prevT;
    if (dt <= 0 || dt > 0.25) { prevT = t; prevPos.copy(group.position); prevYaw = group.rotation.y; return; }
    const yaw = group.rotation.y;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const speed = ((group.position.x - prevPos.x) * fx + (group.position.z - prevPos.z) * fz) / dt;
    let dyaw = yaw - prevYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const yawRate = dyaw / dt;
    const accel = (speed - prevSpeed) / dt;
    prevT = t; prevPos.copy(group.position); prevYaw = yaw; prevSpeed = speed;
    speedSm += (speed - speedSm) * Math.min(1, dt * 8);
    accelSm += (accel - accelSm) * Math.min(1, dt * 6);
    // Steering angle from the bicycle model (wheelbase 2.75 m), eased so the
    // wheels don't snap; straightens at standstill (yawRate is 0 there).
    const steerT = Math.max(-0.55, Math.min(0.55, Math.atan2(2.75 * yawRate, Math.max(0.6, Math.abs(speedSm))) * Math.sign(speedSm || 1)));
    steerSm += (steerT - steerSm) * Math.min(1, dt * 10);
    spinAngle += speedSm * dt / drive.wheelR;
    for (const w of ['FL', 'FR']) drive.wheels[w].steer.rotation.y = steerSm;
    for (const w of ['FL', 'FR', 'RL', 'RR']) drive.wheels[w].spin.rotation[drive.spinAxis] = spinAngle * drive.spinSign;
    // Body: roll out of the turn, pitch on accel/brake, suspension bob.
    const rollT = Math.max(-0.05, Math.min(0.05, speedSm * yawRate * 0.004));
    const pitchT = Math.max(-0.035, Math.min(0.035, -accelSm * 0.0035));
    drive.body.rotation.z += (rollT - drive.body.rotation.z) * Math.min(1, dt * 8);
    drive.body.rotation.x += (pitchT - drive.body.rotation.x) * Math.min(1, dt * 8);
    const sf = Math.min(1, Math.abs(speedSm) / 12);
    drive.body.position.y = (Math.sin(t * 11) * 0.006 + Math.sin(t * 23.7) * 0.003) * sf;
    // Brake lights: hard deceleration, or reverse.
    const brakeT = accelSm < -1.2 ? 3.4 : speedSm < -0.2 ? 2.4 : 1.4;
    brakeSm += (brakeT - brakeSm) * Math.min(1, dt * 10);
    for (const m of drive.tailMats) m.emissiveIntensity = brakeSm;
  };
  return group;
}
