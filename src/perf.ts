// TS pilot 2 — strict conversion of the REAL src/perf.js (72 lines).
// Same strictness as pilot 1 (strict + noUncheckedIndexedAccess +
// exactOptionalPropertyTypes). Only import is variantStats from model.js;
// in the tree that import resolves through src/model.d.ts (this package),
// which declares variantStats/EnemyKind against the REAL src/model.js —
// the pilot's model.ts stub is NOT copied into the tree.
// Renderer is typed as a minimal structural interface: the real migration
// would use THREE.WebGLRenderer from @types/three — that swap changes no
// behaviour and no line below except the interface name.
import { variantStats } from './model.js';
import type { EnemyKind } from './model.js';

declare global {
  interface Window { __readyMs?: number; __mobileTier?: boolean }
}

export interface PerfEnemy {
  id: number; x: number; z: number;
  hp: number; speed: number; dmg: number; cdMul: number;
  cd: number; dead: number; gait: number; flash: number; hit: number;
  kind: EnemyKind; brute: boolean;
}
export interface PerfState {
  enemies: PerfEnemy[];
  player: { x: number; z: number; hp: number };
}
export interface PerfRenderer {
  info: {
    render: { calls: number };
    memory: { geometries: number; textures: number };
  };
  shadowMap: { enabled: boolean };
  getPixelRatio(): number;
}

export async function runPerf({ state: s, start, renderer }: {
  state: PerfState; start: () => void; renderer: PerfRenderer;
}): Promise<void> {
  const log = document.getElementById('autotest-log');
  if (!log) throw new Error('perf: #autotest-log missing');
  log.hidden = false;
  log.textContent = '';
  // one immutable element per row: asserts can attach to a stable node
  // instead of racing the growing text of the log
  const write = (text: string, id?: string): void => {
    const row = document.createElement('div');
    if (id) row.id = id;
    row.textContent = text;
    log.appendChild(row);
  };
  const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
  const sampleFps = (ms: number): Promise<{ fps: number; p50: string; p95: string }> => new Promise(resolve => {
    // Count real rAF renders, but bound the window by wall-clock setTimeout:
    // under software rendering rAF runs at ~4fps, so an rAF-chained sample
    // stretches to ~8x the wall time and starves the sweep.
    let frames = 0, alive = true;
    const frameMs: number[] = [];
    let last: number | null = null;
    const count = (t: number): void => { if (!alive) return; if (last !== null) frameMs.push(t - last); last = t; frames++; requestAnimationFrame(count); };
    requestAnimationFrame(count);
    const t0 = performance.now();
    const step = (): void => {
      const dt = performance.now() - t0;
      if (dt < ms) setTimeout(step, 4);
      else {
        alive = false;
        frameMs.sort((a, b) => a - b);
        const q = (p: number): string => frameMs.length ? frameMs[Math.min(frameMs.length - 1, Math.floor(p * frameMs.length))]!.toFixed(1) + 'ms' : 'n/a';
        resolve({ fps: frames / (dt / 1000), p50: q(0.5), p95: q(0.95) });
      }
    };
    step();
  });
  const spawn = (count: number): void => {
    s.enemies.length = 0;
    for (let i = 0; i < count; i++) {
      // same variant mix as the wave spawner (brutes lead every 8th slot,
      // every 3rd slot is a FAST runner) so the ceiling table measures the
      // real variant blend and their shared geometry/materials
      const kind: EnemyKind = count >= 8 && i % 8 === 7 ? 'brute' : i % 3 === 2 ? 'fast' : 'base';
      const st = variantStats(kind, 5);
      const a = (i / Math.max(1, count)) * Math.PI * 2, d = 34 + (i % 4) * 6;
      s.enemies.push({ id: 9000 + i, x: Math.max(-62, Math.min(62, s.player.x - Math.sin(a) * d)), z: Math.max(-62, Math.min(62, s.player.z - Math.cos(a) * d)), hp: st.hp, speed: st.speed, dmg: st.dmg, cdMul: st.cdMul, cd: 99, dead: 0, gait: i, flash: 0, hit: 0, kind, brute: kind === 'brute' });
    }
  };
  try {
    write('PERF: begin', 'perf-begin');
    start();
    await wait(100);
    write(`PERF: asset load ${window.__readyMs ?? '?'} ms`, 'perf-asset');
    for (const count of [0, 4, 8, 16, 24, 32, 48]) {
      spawn(count);
      s.player.hp = 100;
      await wait(30);
      const fps = await sampleFps(1500);
      const info = renderer.info;
      // Step 54 (Fable Q8): the tier is set by world.js setMobileTier() and
      // mirrored on window.__mobileTier, so each PERF row records which
      // tier the draw-call count was measured under.
      const quality = `tier ${window.__mobileTier ? 'mobile' : 'desktop'} · shadows ${renderer.shadowMap.enabled ? 'on' : 'off'} · dpr ${renderer.getPixelRatio()}`;
      write(`PERF r${count}: ${count} demons · ${fps.fps.toFixed(1)} fps · frame p50 ${fps.p50} / p95 ${fps.p95} · ${info.render.calls} draw calls · ${info.memory.geometries} geometries · ${info.memory.textures} textures · ${quality}`, `perf-row-${count}`);
    }
    write('PERF: done', 'perf-done');
    log.dataset.result = 'pass';
  } catch (error) {
    write(`[FAIL] ${error instanceof Error ? error.message : String(error)}`);
    write('PERF: FAIL');
    log.dataset.result = 'fail';
    console.error(error);
  }
}
