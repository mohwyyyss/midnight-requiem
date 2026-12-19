// Procedural tiled PBR texture sets (round 77, T10).
// Four seamless 512px sets — wet cobblestone, cathedral stone, asphalt,
// graveyard earth — each baking albedo + normal + roughness from one height
// field on a canvas, so tiles repeat cleanly and share the game's cold
// palette with warm accents. No image assets: pure canvas math.
import * as T from 'three';

function makeSet(name, heightFn, albedoFn, roughBase, roughVar, accent = null) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const n = document.createElement('canvas'); n.width = n.height = S;
  const r = document.createElement('canvas'); r.width = r.height = S;
  const cd = c.getContext('2d'), nd = n.getContext('2d'), rd = r.getContext('2d');
  const ci = cd.createImageData(S, S), ni = nd.createImageData(S, S), ri = rd.createImageData(S, S);
  // height field (tileable: heightFn wraps in [0,1))
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) H[y * S + x] = heightFn(x / S, y / S);
  const hAt = (x, y) => H[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, u = x / S, v = y / S, h = hAt(x, y);
    // albedo: base material color modulated by height, warm accent pooling low
    const [br, bg, bb] = albedoFn(u, v, h);
    ci.data[i] = br; ci.data[i + 1] = bg; ci.data[i + 2] = bb; ci.data[i + 3] = 255;
    // normal from central differences (strength baked into gradient scale)
    const e = 2, nx = (hAt(x - e, y) - hAt(x + e, y)), ny = (hAt(x, y - e) - hAt(x, y + e));
    const l = Math.hypot(nx, ny, 2);
    ni.data[i] = (nx / l * .5 + .5) * 255; ni.data[i + 1] = (ny / l * .5 + .5) * 255; ni.data[i + 2] = (2 / l * .5 + .5) * 255; ni.data[i + 3] = 255;
    // roughness: base at the water-holding lows, rising with height —
    // gullies hold water → glossier; dry high points stay rougher.
    // h is clamped: cell-corner jitter can push the height field below 0,
    // which must not drag roughness under the set's base.
    // (Same value range as before per set — no global lowering.)
    const rv = Math.max(0, Math.min(1, roughBase + roughVar * Math.max(0, Math.min(1, h))));
    ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv * 255; ri.data[i + 3] = 255;
  }
  cd.putImageData(ci, 0, 0); nd.putImageData(ni, 0, 0); rd.putImageData(ri, 0, 0);
  const mk = (cv, srgb) => { const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
  return { name, map: mk(c, true), normalMap: mk(n), roughnessMap: mk(r) };
}

const frac = (x) => x - Math.floor(x);
const hash2 = (x, y) => frac(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
// tileable value noise
function vnoise(u, v, cells) {
  const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = (t) => t * t * (3 - 2 * t), a = hash2(xi, yi), b = hash2(xi + 1, yi), cc = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * s(xf) + (cc - a) * s(yf) + (a - b - cc + d) * s(xf) * s(yf);
}
// seeded cell pattern for cobble/setts: returns [cellId, distToEdge0..1]
function cells(u, v, cols, rows, seed) {
  const cx = u * cols, cy = v * rows, xi = Math.floor(cx), yi = Math.floor(cy);
  const fx = cx - xi, fy = cy - yi, r1 = hash2(xi * 3.7 + seed, yi * 7.3), r2 = hash2(xi * 9.1 + seed, yi * 5.7);
  const jx = (r1 - .5) * .3, jy = (r2 - .5) * .3;
  const dx = Math.abs(fx - .5 - jx) * 2, dy = Math.abs(fy - .5 - jy) * 2;
  return [xi * 13.3 + yi * 7.7 + seed, 1 - Math.max(dx, dy)];
}

export function pbrSets() {
  const cold = (h, lo, hi) => lo.map((l, i) => Math.round(l + (hi[i] - l) * h));
  // 1 wet cobblestone: rounded setts, cold grey-violet, warm lamp grime in gaps
  const cobble = makeSet('cobblestone',
    (u, v) => { const [, e] = cells(u, v, 16, 16, 2); return Math.min(1, e * 1.6) * (.85 + .15 * vnoise(u, v, 24)); },
    (u, v, h) => { const [, e] = cells(u, v, 16, 16, 2); const g = cold(h, [46, 42, 56], [96, 90, 104]);
      if (e < .22) { g[0] += 26; g[1] += 12; g[2] -= 4; } return g; }, // warm grime in the joints
    .20, .30); // wet night: joints hold water → glossy streaks, sett tops satin
  // 2 cathedral stone: large ashlar blocks, cooler + paler, thin dark joints
  const cathedral = makeSet('cathedral',
    (u, v) => { const row = Math.floor(v * 8), off = row % 2 * .5; const [, e] = cells((u + off) % 1, v, 8, 8, 5);
      return Math.min(1, e * 2.2) * (.9 + .1 * vnoise(u, v, 12)); },
    (u, v, h) => cold(h, [88, 86, 98], [148, 144, 156]), .62, .22);
  // 3 asphalt: fine aggregate, near-flat, cold blue-black, faint warm oil sheen
  const asphalt = makeSet('asphalt',
    (u, v) => .55 * vnoise(u, v, 48) + .3 * vnoise(u, v, 96) + .15 * vnoise(u, v, 24),
    (u, v, h) => { const g = cold(h, [24, 24, 32], [58, 58, 70]);
      if (vnoise(u, v, 6) > .78) { g[0] += 14; g[1] += 6; } return g; }, // warm oil patches
    .46, .30);
  // 4 graveyard earth: churned soil + sparse grass tufts, cold umber→olive
  const earth = makeSet('graveyard',
    (u, v) => .6 * vnoise(u, v, 32) + .4 * vnoise(u, v, 90),
    (u, v, h) => { const g = cold(h, [42, 36, 34], [92, 88, 70]);
      if (vnoise(u, v, 60) > .68) { g[0] -= 12; g[1] += 18; g[2] -= 8; } return g; }, // grass tufts
    .68, .25);
  return { cobblestone: cobble, cathedral, asphalt, graveyard: earth };
}

export function applySet(mat, set, repeat) {
  for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = set[k].clone(); t.needsUpdate = true; t.repeat.set(repeat, repeat); mat[k] = t; }
  mat.needsUpdate = true;
  return mat;
}
