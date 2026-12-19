import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Procedural glove texture: leather creases radiating over knuckle ridges,
// fine grain noise and a double stitch seam — baked once into a canvas so the
// hand holds up at close range without an image asset.
let gloveTex = null;
function getGloveTex() {
  if (gloveTex) return gloveTex;
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, 512, 512); // neutral gray: tint comes from material.color
  // fine leather grain
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, v = 118 + Math.random() * 40;
    g.fillStyle = `rgba(${v},${v * .96},${v * .9},.14)`;
    g.fillRect(x, y, 2.2, 1.4);
  }
  // deep wrinkle creases: fanned arcs radiating from two knuckle hubs
  for (const [hubX, hubY, n, spread] of [[150, 160, 13, 2.1], [370, 190, 11, 1.8]]) {
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 - spread / 2 + (i / (n - 1)) * spread + (Math.random() - .5) * .1;
      const r = 40 + Math.random() * 130;
      g.strokeStyle = `rgba(38,30,22,${.25 + Math.random() * .3})`;
      g.lineWidth = 1 + Math.random() * 2.4;
      g.beginPath();
      g.moveTo(hubX + Math.cos(a0) * 14, hubY + Math.sin(a0) * 14);
      g.quadraticCurveTo(hubX + Math.cos(a0 + .25) * r * .7, hubY + Math.sin(a0 + .25) * r * .7, hubX + Math.cos(a0 + .1) * r, hubY + Math.sin(a0 + .1) * r);
      g.stroke();
      // faint highlight alongside each crease so it reads as a fold
      g.strokeStyle = 'rgba(230,220,205,.12)'; g.lineWidth = 1;
      g.beginPath();
      g.moveTo(hubX + Math.cos(a0) * 14 + 2, hubY + Math.sin(a0) * 14 + 2);
      g.quadraticCurveTo(hubX + Math.cos(a0 + .25) * r * .7 + 2, hubY + Math.sin(a0 + .25) * r * .7 + 2, hubX + Math.cos(a0 + .1) * r + 2, hubY + Math.sin(a0 + .1) * r + 2);
      g.stroke();
    }
  }
  // horizontal palm flex creases
  for (let i = 0; i < 4; i++) {
    const y = 300 + i * 34 + Math.random() * 8;
    g.strokeStyle = `rgba(40,32,24,${.2 + Math.random() * .15})`; g.lineWidth = 2 + Math.random() * 2;
    g.beginPath(); g.moveTo(90 + Math.random() * 30, y);
    g.bezierCurveTo(200, y + 14, 330, y - 12, 440, y + 6); g.stroke();
  }
  // double stitch seam down the side
  for (const off of [0, 5]) {
    g.strokeStyle = 'rgba(235,225,200,.55)'; g.lineWidth = 1.6;
    g.setLineDash([7, 6]);
    g.beginPath(); g.moveTo(462 + off, 20); g.lineTo(462 + off, 492); g.stroke();
    g.setLineDash([]);
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return gloveTex = t;
}

// Matching tangent-space normal map for the glove: the creases radiate from the
// same two knuckle hubs as the color map, painted as V-shaped groove normals
// (dark slope / bright ridge floor), so the wrinkles catch specular light at
// extreme close range instead of only darkening the albedo.
let gloveNormalTex = null;
function getGloveNormalTex() {
  if (gloveNormalTex) return gloveNormalTex;
  const S = 512;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, S, S); // flat normal
  // soft knuckle domes: normals tilt outward from each hub
  for (const [hubX, hubY, r] of [[150, 160, 120], [370, 190, 105]]) {
    const d = g.createRadialGradient(hubX, hubY, r * .2, hubX, hubY, r);
    d.addColorStop(0, 'rgb(128,128,255)');
    d.addColorStop(1, 'rgb(148,138,236)');
    g.fillStyle = d; g.beginPath(); g.arc(hubX, hubY, r, 0, 7); g.fill();
  }
  // each crease: two offset strokes whose R/G offsets face each other, giving
  // the groove a real normal V instead of a painted dark line
  const crease = (x0, y0, cx, cy, x1, y1, width) => {
    for (const side of [-1, 1]) {
      const [nr, ng] = side < 0 ? [88, 128] : [168, 128]; // tilt X toward the groove centre
      g.strokeStyle = `rgb(${nr},${ng},255)`; g.lineWidth = width;
      g.beginPath(); g.moveTo(x0, y0 + side * width * .8);
      g.quadraticCurveTo(cx, cy + side * width * .8, x1, y1 + side * width * .8);
      g.stroke();
    }
  };
  for (const [hubX, hubY, n, spread] of [[150, 160, 13, 2.1], [370, 190, 11, 1.8]]) {
    for (let i = 0; i < n; i++) {
      const a0 = -Math.PI / 2 - spread / 2 + (i / (n - 1)) * spread + (Math.random() - .5) * .1;
      const r = 40 + Math.random() * 130;
      crease(
        hubX + Math.cos(a0) * 14, hubY + Math.sin(a0) * 14,
        hubX + Math.cos(a0 + .25) * r * .7, hubY + Math.sin(a0 + .25) * r * .7,
        hubX + Math.cos(a0 + .1) * r, hubY + Math.sin(a0 + .1) * r,
        1.5 + Math.random() * 2.2);
    }
  }
  // palm flex creases as horizontal grooves
  for (let i = 0; i < 4; i++) {
    const y = 300 + i * 34 + Math.random() * 8;
    crease(90 + Math.random() * 30, y, 265, y, 440, y + 6, 2.4);
  }
  // fine leather grain as gentle normal jitter
  const img = g.getImageData(0, 0, S, S);
  for (let p = 0; p < img.data.length; p += 4) {
    img.data[p] = Math.max(0, Math.min(255, img.data[p] + (Math.random() - .5) * 14));
    img.data[p + 1] = Math.max(0, Math.min(255, img.data[p + 1] + (Math.random() - .5) * 14));
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return gloveNormalTex = t;
}


// Step 43: pistol textures + extruded profiles — the box-slab slide/grip
// read as grey/white blocks at fight range. The slide and grip are now
// EXTRUDED rounded profiles (bevelled edges catch the light), the slide
// sides carry a brushed-metal + engraved-name + serration texture, and the
// grip panels carry a checkered texture. No box forms the silhouette.
let slideTexCache = {}, gripTexCache = null;
function slideSideTexture(white) {
  if (slideTexCache[white]) return slideTexCache[white];
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  if (white) { grad.addColorStop(0, '#c9ced6'); grad.addColorStop(.5, '#aab0b9'); grad.addColorStop(1, '#878d96'); }
  else { grad.addColorStop(0, '#3a3e46'); grad.addColorStop(.5, '#23262e'); grad.addColorStop(1, '#14161b'); }
  g.fillStyle = grad; g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * 128;
    g.strokeStyle = `rgba(${white ? '255,255,255' : '180,190,205'},${.03 + Math.random() * .06})`;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, y); g.lineTo(512, y + (Math.random() - .5) * 4); g.stroke();
  }
  // rear serrations: diagonal dark grooves, rear third of the slide
  g.save(); g.translate(392, 0);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = white ? 'rgba(20,22,28,.55)' : 'rgba(0,0,0,.6)';
    g.beginPath();
    const x0 = i * 22;
    g.moveTo(x0, 10); g.lineTo(x0 + 10, 10); g.lineTo(x0 + 2, 118); g.lineTo(x0 - 8, 118); g.closePath(); g.fill();
  }
  g.restore();
  // engraved name, centred on the slide — step 43 fix: 44 px rendered
  // ~8 px glyphs at play distance (illegible); 64 px + a contrasting
  // shadow so the marking reads as a marking, not noise.
  g.font = 'italic 700 64px Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = white ? 'rgba(230,233,238,.9)' : 'rgba(10,11,14,.9)';
  g.fillText(white ? 'IVORY' : 'EBONY', 202, 62);
  g.fillStyle = white ? 'rgba(26,28,34,.9)' : 'rgba(207,212,218,.95)';
  g.fillText(white ? 'IVORY' : 'EBONY', 200, 60);
  g.fillRect(110, 100, 180, 2);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return slideTexCache[white] = t;
}
function gripCheckerTexture() {
  if (gripTexCache) return gripTexCache;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#241a12'; g.fillRect(0, 0, 256, 256);
  const s = 32;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if ((x + y) % 2) continue;
    g.fillStyle = 'rgba(214,186,138,.55)';
    g.beginPath();
    const cx = x * s + s / 2, cy = y * s + s / 2;
    g.moveTo(cx, cy - s / 2); g.lineTo(cx + s / 2, cy); g.lineTo(cx, cy + s / 2); g.lineTo(cx - s / 2, cy); g.closePath(); g.fill();
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.colorSpace = T.SRGBColorSpace;
  return gripTexCache = t;
}
// Rounded-top rectangle shape (slide cross-section): flat bottom, arched top.
function slideProfile(w, h, r) {
  const s = new T.Shape(), hw = w / 2;
  s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, h - r);
  s.quadraticCurveTo(hw, h, hw - r, h); s.lineTo(-hw + r, h);
  s.quadraticCurveTo(-hw, h, -hw, h - r); s.closePath();
  return s;
}

export function longGun(variant='ar') {
  const shotgun=variant==='shotgun',sniper=variant==='sniper';
  const group=new T.Group(),metal=new T.MeshStandardMaterial({color:0x292d36,metalness:.7,roughness:.32}),grip=new T.MeshStandardMaterial({color:sniper?0x1c2126:shotgun?0x70372e:0x3c4b41,roughness:.7});
  function part(material,x,y,z,w,h,d){const m=new T.Mesh(new T.BoxGeometry(w,h,d),material);m.position.set(x,y,z);group.add(m);return m;}
  part(metal,0,0,-.25,.12,.15,.5);part(grip,0,-.1,.04,.09,.24,.1).rotation.x=-.2;
  part(grip,0,.01,.2,.13,.13,.32);part(grip,0,-.015,-.48,.14,.1,.28);
  part(metal,0,0,-.72,.035,.035,.35);part(metal,0,.1,-.12,.03,.055,.035);part(metal,0,.075,-.75,.025,.05,.025);
  if(sniper){ // Vantage 81: long barrel + scope tube — the silhouette must read apart from the rifle at pickup distance (round 43 T1)
    part(metal,0,.015,-1.02,.03,.03,.62);part(metal,0,.115,-.52,.05,.05,.44);part(metal,0,.115,-.29,.062,.062,.025);
    part(grip,0,-.17,-.19,.075,.24,.13).rotation.x=.15;
  }
  else if(!shotgun)part(metal,0,-.17,-.19,.075,.24,.13).rotation.x=.15;
  else part(metal,0,-.045,-.63,.04,.04,.42);
  group.traverse(o=>{if(o.isMesh)o.castShadow=true;});return group;
}
// Round 79 (T5): low-cost hand for long-gun viewmodels — DISABLED after blind
// review: the capsule palm read as a floating pink blob at frame bottom (two
// repositioning passes didn't fix the silhouette). Pistols keep their sculpted
// hands; long guns ride the pistol hands via `viewHandAttach` below.
let handSkin=null,handCoat=null;
export function viewHand(side=1,grip=.9){
  handSkin??=new T.MeshPhysicalMaterial({color:0xc8917a,roughness:.55,sheen:.5,sheenRoughness:.55,sheenColor:new T.Color(0xffb59a)});
  handCoat??=new T.MeshPhysicalMaterial({color:0x8a1f1f,roughness:.78,sheen:.6,sheenRoughness:.5,sheenColor:new T.Color(0xff6a5a)});
  const parts=[];
  const palm=new T.CapsuleGeometry(.04,.05,4,10);palm.scale(1.3,1.1,1);palm.rotateX(Math.PI/2);parts.push(palm.toNonIndexed());
  for(let i=0;i<4;i++){
    const f=new T.CapsuleGeometry(.0115,.05,3,6);f.rotateX(Math.PI/2);f.translate(0,0,-.03);
    f.rotateX(-grip-i*.06);f.translate(side*(-.027+i*.018),.03,-.04);parts.push(f.toNonIndexed());
  }
  const th=new T.CapsuleGeometry(.014,.045,3,6);th.rotateX(Math.PI/2);th.rotateY(side*.8);th.translate(side*-.045,.01,-.02);parts.push(th.toNonIndexed());
  const geo=mergeGeometries(parts,false);geo.computeVertexNormals();
  const hand=new T.Group();hand.add(new T.Mesh(geo,handSkin));
  return hand;
}
// Round 79 v3: hands as direct view children (not gun children) — one pair in
// front of the camera, offset toward the equipped long gun's grip side; their
// vertical dip on reload/equip is driven from main.js via window-free state.
export function viewHandAttach(gun){
  const grip=viewHand(1,1.1),support=viewHand(-1,.7);
  grip.scale.setScalar(.9);grip.position.set(.02,-.19,.05);grip.rotation.set(-.5,0,.15);
  support.scale.setScalar(.9);support.position.set(-.04,-.12,-.28);support.rotation.set(.35,.1,-.3);
  gun.add(grip,support);
  return {grip,support};
}
// First-person viewmodel: one of Dante's pistols (Ivory is the white one)
// built from slide, barrel, sights, grip and trigger guard, held by a gloved
// hand — palm wrapped around the grip, fingers curling over the front strap
// and a thumb along the frame.
// First-person viewmodel: one of Dante's pistols (Ivory is the white one).
// City 14 REBUILD: the old viewmodel read as two PINK BLOBS in every FPP
// frame — the bare-skin hands (0xc8917a + red rim light) dominated the
// lower frame while the thin dark slides vanished. The fix is threefold:
// (1) the hands are now dark leather GLOVES (same procedural crease
// textures, tinted dark — no more skin in the frame); (2) the guns are
// rebuilt to the chunky hero-pistol proportions (0.105-wide slide, top
// rib, bright sights/barrel ring) with lower metalness so the hemi light
// gives them a diffuse read at night instead of black-on-black; (3) the
// hand sits lower and slimmer, wrapping under the grip so the slide is
// the silhouette, not the fist. Mounting stays inside this group so the
// combat-autotest per-child visibility invariant holds (round-87 lesson).
// The round-87 dual-pistols GLB is still NOT a viewmodel (crossed pair).
export function viewPistol(white=false) {
  const group=new T.Group();
  // P0 #5: FPP framing lives in this inner group — the main.js mount
  // (±.17, -.13, -.78) is untouched; scaling/offsetting here shrinks the
  // pistols into the lower third without moving the mount.
  const inner=new T.Group(); group.add(inner);
  const steel=new T.MeshStandardMaterial({color:white?0xb4b9c0:0x23262e,metalness:.6,roughness:.38});
  const bright=new T.MeshStandardMaterial({color:0xcfd4da,metalness:.7,roughness:.18});
  // city 14b: Ivory needs definition, not a blown-white block — the rib and
  // sights are CONTRAST pieces (dark on Ivory, bright on Ebony) so the
  // slide top reads instead of washing out under the hemi light.
  const rib=new T.MeshStandardMaterial({color:white?0x2a2d33:0xcfd4da,metalness:.6,roughness:.38});
  const sight=new T.MeshStandardMaterial({color:white?0x1a1c22:0xcfd4da,metalness:.6,roughness:.25});
  const dark=new T.MeshStandardMaterial({color:0x0e0d10,metalness:.2,roughness:.55});
  // Glove leather: the same procedural crease maps as the old bare hand,
  // tinted dark brown so the hand recedes under the gun instead of glowing pink.
  const glove=new T.MeshStandardMaterial({color:0x2a1d13,metalness:0,roughness:.85});
  glove.map = getGloveTex();
  glove.normalMap = getGloveNormalTex();
  glove.normalScale = new T.Vector2(.7, .7);
  const gloveDark=new T.MeshStandardMaterial({color:0x1d150e,metalness:0,roughness:.9});
  const coat=new T.MeshPhysicalMaterial({color:0x8a1f1f,roughness:.78,sheen:.6,sheenRoughness:.5,sheenColor:new T.Color(0xff6a5a)}); // red coat cuff
  const part=(mat,geo,x,y,z,rx=0,ry=0,rz=0)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);inner.add(m);return m;};
  const box=(w,h,d)=>new T.BoxGeometry(w,h,d);
  // Step 43: the slide is an EXTRUDED rounded-top profile (bevelled edges),
  // not a box — the old slab silhouette is the defect this step fixes.
  // Slide cross-section lives in X-Y (width .105, height .10, top corners
  // rounded .022); extrude runs along Z (length .40 + bevel).
  const slideGeo = new T.ExtrudeGeometry(slideProfile(.105, .10, .022), { depth: .40, bevelEnabled: true, bevelThickness: .006, bevelSize: .005, bevelSegments: 2, steps: 1 });
  slideGeo.translate(0, 0, -.35); // slide spans z -.35..+.05, base y 0
  const slide = new T.Mesh(slideGeo, steel); slide.position.set(0, .005, 0); inner.add(slide);
  // top rib: same rounded profile, lower and narrower, contrast material
  const ribGeo = new T.ExtrudeGeometry(slideProfile(.07, .024, .01), { depth: .34, bevelEnabled: true, bevelThickness: .003, bevelSize: .003, bevelSegments: 1, steps: 1 });
  ribGeo.translate(0, 0, -.32);
  const ribM = new T.Mesh(ribGeo, rib); ribM.position.set(0, .10, 0); inner.add(ribM);
  // ejection port: a dark inset panel on the slide's right face
  part(dark,box(.004,.03,.09),.054,.055,-.10);
  // slide side plates: brushed metal + engraved name + rear serrations
  // (one canvas texture per gun, both flanks share it — mirrored on the left)
  const sideTex = slideSideTexture(white);
  const sideMat = new T.MeshStandardMaterial({ map: sideTex, metalness: .55, roughness: .4 });
  const plateGeo = new T.PlaneGeometry(.34, .075);
  const plateR = new T.Mesh(plateGeo, sideMat); plateR.position.set(.058, .055, -.15); plateR.rotation.y = Math.PI / 2; inner.add(plateR);
  const plateL = new T.Mesh(plateGeo, sideMat); plateL.position.set(-.058, .055, -.15); plateL.rotation.y = -Math.PI / 2; inner.add(plateL);
  // tritium sights: three glowing dots (front + rear pair) — the aiming
  // reference at night; MeshBasicMaterial so they read in the dark.
  const trit = new T.MeshBasicMaterial({ color: 0x86ff5e });
  part(trit, new T.SphereGeometry(.011, 8, 6), 0, .147, -.32);
  part(trit, new T.SphereGeometry(.009, 8, 6), -.02, .137, .05);
  part(trit, new T.SphereGeometry(.009, 8, 6), .02, .137, .05);
  // sight posts under the dots (slim cylinders, not slabs)
  part(sight, new T.CylinderGeometry(.006, .008, .03, 8), 0, .128, -.32);
  part(sight, new T.CylinderGeometry(.005, .006, .02, 8), -.02, .123, .05);
  part(sight, new T.CylinderGeometry(.005, .006, .02, 8), .02, .123, .05);
  // barrel and muzzle bore + crown ring
  part(bright,new T.CylinderGeometry(.02,.02,.08,10),0,.045,-.37,Math.PI/2);
  part(dark,new T.CylinderGeometry(.013,.013,.012,10),0,.045,-.41,Math.PI/2);
  const crown = new T.Mesh(new T.TorusGeometry(.021, .004, 8, 16), bright);
  crown.position.set(0, .045, -.41); inner.add(crown);
  // frame: extruded rounded cross-section under the slide
  const frameGeo = new T.ExtrudeGeometry(slideProfile(.095, .06, .015), { depth: .28, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 1, steps: 1 });
  frameGeo.translate(0, 0, -.25);
  const frame = new T.Mesh(frameGeo, steel); frame.position.set(0, -.045, 0); inner.add(frame);
  // grip: extruded raked side profile (shape plane = forward/height, extrude
  // across the width) with checkered grip panels on both flanks.
  const gripShape = new T.Shape();
  gripShape.moveTo(.10, 0); gripShape.lineTo(.10, -.06);
  gripShape.quadraticCurveTo(.06, -.19, .02, -.215);
  gripShape.quadraticCurveTo(-.02, -.235, -.045, -.21);
  gripShape.lineTo(-.06, -.02); gripShape.closePath();
  const gripGeo = new T.ExtrudeGeometry(gripShape, { depth: .08, bevelEnabled: true, bevelThickness: .005, bevelSize: .005, bevelSegments: 2, steps: 1 });
  gripGeo.rotateY(Math.PI / 2); // shape +x (forward) → world -z; extrusion → world x
  gripGeo.translate(-.04, 0, 0);
  const gripM = new T.Mesh(gripGeo, dark); gripM.position.set(0, -.03, .03); inner.add(gripM);
  const panelTex = gripCheckerTexture();
  const panelMat = new T.MeshStandardMaterial({ map: panelTex, color: white ? 0xe8e0cc : 0x6b4a2e, metalness: 0, roughness: .8 });
  const panelGeo = new T.PlaneGeometry(.075, .15);
  const panelR = new T.Mesh(panelGeo, panelMat); panelR.position.set(.046, -.135, .03); panelR.rotation.set(-.22, Math.PI / 2, 0); inner.add(panelR);
  const panelL = new T.Mesh(panelGeo, panelMat); panelL.position.set(-.046, -.135, .03); panelL.rotation.set(-.22, -Math.PI / 2, 0); inner.add(panelL);
  // trigger guard: a flattened torus arc under the frame (no box slab)
  const guard = new T.Mesh(new T.TorusGeometry(.05, .007, 8, 16, Math.PI), steel);
  guard.rotation.set(0, Math.PI / 2, Math.PI); // Z-flip to the lower half, then into the Y-Z plane
  guard.position.set(0, -.075, -.05); inner.add(guard);
  // trigger (slim cylinder) and hammer spur
  part(steel, new T.CylinderGeometry(.007, .007, .05, 8), 0, -.055, -.02, .25);
  part(steel, new T.CylinderGeometry(.014, .014, .025, 8), 0, .015, .085, 0, 0, Math.PI / 2);
  // hand: articulated glove — a rounded palm shell (not a bare box) with each
  // finger built from three tapering capsule phalanges (radius shrinks toward
  // the tip, a knuckle bulge merged into each segment) curling over the front
  // strap; the thumb opposes across the grip with a web filling the crotch.
  // City 14: the hand sits lower and slimmer than before (palm scaled .85)
  // so it wraps UNDER the grip instead of ballooning in front of the camera.
  const phalanx = (r, len, mat, base, curlAxis, segs, curls) => {
    let parent = base, tip = base;
    for (let s = 0; s < segs; s++) {
      const rs = r * (1 - .16 * s); // taper toward the fingertip
      // Round 57: the capsule is shortened inside its span so a crease gap
      // opens at every joint — the knuckle bulge bridges the back of the gap
      // while the sides read as separate phalanges, not one blended fist
      const capsule = new T.CapsuleGeometry(rs, len * .84, 3, 8);
      capsule.rotateX(Math.PI / 2); // capsule axis along Z
      capsule.translate(0, 0, len / 2);
      const bulge = new T.SphereGeometry(rs * 1.14, 8, 6); // knuckle bulge at the joint
      const geo = mergeGeometries([capsule, bulge], false);
      const m = new T.Mesh(geo, mat);
      const pivot = new T.Group();
      pivot.position.copy(s === 0 ? new T.Vector3(0, 0, 0) : new T.Vector3(0, 0, len));
      pivot.rotation[curlAxis] = curls[s];
      pivot.add(m);
      (s === 0 ? parent : tip).add(pivot);
      tip = pivot;
    }
    return tip;
  };
  const hand = new T.Group(); hand.position.set(.012, -.15, .075); hand.rotation.x = .32; inner.add(hand);
  // palm: rounded organic shell — a squashed capsule blended over a slim core
  // box, plus heel of hand — all one mesh so it stays a single draw call
  const palmCore = box(.07, .09, .08);
  const palmBack = new T.CapsuleGeometry(.042, .05, 4, 10); palmBack.scale(1.35, 1.15, 1); palmBack.rotateX(Math.PI / 2);
  const heelCap = new T.CapsuleGeometry(.036, .03, 3, 8); heelCap.rotateX(1.4); heelCap.translate(0, -.042, .045);
  const thumbWeb = new T.ConeGeometry(.02, .05, 6); thumbWeb.rotateZ(-1.9); thumbWeb.translate(-.036, .012, -.002);
  const palmGeo = mergeGeometries([palmCore.toNonIndexed(), palmBack.toNonIndexed(), heelCap.toNonIndexed(), thumbWeb.toNonIndexed()], false);
  palmGeo.computeVertexNormals();
  const palm = new T.Mesh(palmGeo, glove); palm.scale.setScalar(.85); hand.add(palm);
  const knuckle = new T.Mesh(box(.076, .026, .048), gloveDark); knuckle.position.set(0, .05, -.02); hand.add(knuckle);
  // Round 56: the palm now carries a visible curve (carpal cup) so the fingers
  // converge on the grip's axis instead of lying on a plane: each base sits on
  // a lateral arc whose radius matches the grip, with a metacarpal knuckle bar
  // per finger — separate meshes with their own joints, no shared fist mass.
  palm.rotation.x = -.14; palm.rotation.z = .1;
  const gripArcR = .085; // radius of the arc the fingers wrap
  for (let i = 0; i < 4; i++) {
    const base = new T.Group();
    const arc = (i - 1.5) * .16;                        // angle along the wrap arc
    base.position.set(Math.sin(arc) * gripArcR * .35, .045 - i * .034, -.028 - i * .006 - (1 - Math.cos(arc)) * .012);
    base.rotation.set(-.5 - i * .1, Math.sin(arc) * .35, (i - 1.5) * .1);
    hand.add(base);
    // metacarpal head: a distinct knuckle joint mesh at each finger root
    const mcHead = new T.Mesh(new T.SphereGeometry(.0135, 8, 6), gloveDark);
    base.add(mcHead);
    // per-finger curl: index lightest, middle deepest, pinky rolls in —
    // smooth along the row so the fingertip line steps like a real grip
    const reach = i * .09;
    const c = [.5 + reach * .5, .78 + reach, .55 + reach * .8 + (i === 3 ? .2 : 0)];
    phalanx(.0115, .026, glove, base, 'x', 3, c);
  }
  // thumb: opposition grip — two knuckle joints (CMC + MCP) so it wraps the
  // grip front rather than lying flat against the frame side
  const thumb = new T.Group(); thumb.position.set(-.04, .018, 0); thumb.rotation.set(-.1, .45, -.9); hand.add(thumb);
  phalanx(.014, .03, glove, thumb, 'y', 2, [.5, .35]);
  // wrist sleeve disappearing into the coat cuff — the cuff is a ring around
  // the wrist (axis along the forearm), seen edge-on in the play camera
  const cuff = new T.Mesh(new T.CylinderGeometry(.048, .054, .07, 12), coat);
  cuff.rotation.set(Math.PI / 2 - .35, 0, .2);
  cuff.position.set(.012, -.05, .045);
  const sleeve = new T.Mesh(new T.CylinderGeometry(.042, .046, .09, 10), gloveDark);
  sleeve.rotation.set(Math.PI / 2 - .5, 0, .2);
  sleeve.rotation.set(Math.PI / 2 - .5, 0, .2);
sleeve.position.set(.014, -.062, .075); inner.add(cuff, sleeve);
  // wt40 (DMC expert round 2 §6): the step-37 0.6 scale still left the pistols
  // dominating the lower third (1280 bbox y 386-652) and buried under the
  // touch grid at 390 px (right gun fully covered, left gun behind the
  // joystick). Shrink another 0.6x (0.36 total) and re-seat per layout:
  // desktop (>800 px, no touch UI) lower-right; narrow touch layouts clear
  // of the button grid — portrait phones above the grid flanking the
  // crosshair (the grid + ammo HUD own the lower-right corner there),
  // narrow landscape below the grid. `white` is the right-hand gun
  // (main.js mounts viewPistol(side > 0) at +x). Seat is read at build
  // time; a later resize keeps the load-time seat. Colours untouched:
  // Ebony stays black steel, Ivory stays silver/white.
  const touchLayout = typeof window !== 'undefined' && window.innerWidth <= 800;
  const portrait = typeof window !== 'undefined' && window.innerWidth < window.innerHeight;
  const side = white ? 1 : -1;
  // Step 43 fix: desktop guns render ~100 px and read as slabs — bump the
  // desktop scale to .42 (touch layouts keep .36: the wt40 framing fix).
  inner.scale.setScalar(touchLayout ? .36 : .42);
  if (!touchLayout) inner.position.set(.10 + side * .04, -.18, 0);        // desktop: lower-right
  else if (portrait) inner.position.set(-side * .118, .14, 0);             // phone: above the touch grid
  else inner.position.set(.10 + side * .04, -.22, 0);                     // narrow landscape: below the grid
  group.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  return group;
}

// Step 54 (Fable Q2): pistol inspect pose — NOT a bigger viewmodel, NOT a
// rebuild. One dedicated pose on the existing viewmodel: the right pistol
// (Ivory) rises to ~35 cm from the camera, yawed ~25 deg so the slide,
// the engraved side plate and the grip are all visible in one frame; the
// left pistol is holstered (hidden) for the duration. The pose holds until
// the player moves, fires or cancels — this module only owns the pose;
// the main loop owns the trigger (see NOTES for the wiring: key/button ->
// startInspect, move/fire input -> cancelInspect, and gate firing on
// !isInspecting() so the player can never shoot from the inspect pose).
// The camera pull (TPP stand-off 6.5 m -> ~1.5 m) is also the main loop's
// job: read `cameraDistTarget` (1.5 while the pose is settled, null
// otherwise) and feed it to camDist. FOV is deliberately untouched —
// Fable: same FOV, framing change is distance only. No new mesh, material
// or texture; the engraving is the existing slide-side canvas texture,
// which reads at 35 cm because the gun is ~2.2x closer than the -0.78 m
// combat mount. update(dt) must be called every frame from the main loop.
const INSPECT_POS = new T.Vector3(0, -0.03, -0.35);   // ~35 cm from camera (Fable: 30-40 cm)
const INSPECT_ROT = new T.Euler(0.12, 0.44, -0.15); // ~25 deg yaw (Fable: 20-30 deg) + slight pitch/roll
export function createPistolInspector(guns) {
  // guns: { right, left } — the two viewPistol groups, camera children
  // (main.js mounts). Only the right (Ivory) gun is inspected.
  const rest = new Map();
  for (const g of [guns.right, guns.left]) {
    if (g) rest.set(g, { pos: g.position.clone(), rot: g.rotation.clone(), visible: g.visible });
  }
  let active = false, t = 0; // t: 0 = combat pose, 1 = inspect pose (smoothstepped)
  const api = {
    // Returns false if already inspecting or the right gun is missing.
    startInspect() { if (active || !guns.right) return false; active = true; return true; },
    // Returns false if already fully back at the combat pose.
    cancelInspect() { if (!active && t === 0) return false; active = false; return true; },
    // True while the pose is held OR still blending back — firing must wait
    // for this to clear (the pose is a pause, never a firing stance).
    isInspecting() { return active || t > 0.001; },
    get inspectActive() { return active; },
    get poseT() { return t; },
    // TPP stand-off for the main loop to apply while the pose is settled;
    // null means "leave camDist alone" (combat / blending).
    get cameraDistTarget() { return (active && t > 0.5) ? 1.5 : null; },
    update(dt) {
      const target = active ? 1 : 0;
      t += Math.sign(target - t) * Math.min(Math.abs(target - t), dt * 6);
      const e = t * t * (3 - 2 * t);
      const g = guns.right;
      if (g) {
        const r = rest.get(g);
        g.position.lerpVectors(r.pos, INSPECT_POS, e);
        g.rotation.set(
          r.rot.x + (INSPECT_ROT.x - r.rot.x) * e,
          r.rot.y + (INSPECT_ROT.y - r.rot.y) * e,
          r.rot.z + (INSPECT_ROT.z - r.rot.z) * e);
      }
      // Left pistol holstered while the pose is up; restored on the way back.
      if (guns.left) guns.left.visible = t < 0.5 ? rest.get(guns.left).visible : false;
    },
  };
  if (typeof window !== 'undefined') {
    window.__step54 = window.__step54 || {};
    window.__step54.inspect = api;
  }
  return api;
}
