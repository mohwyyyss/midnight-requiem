// Shared test harness (5-judge #34): the log/check/advance/key/aim helpers the
// three in-game suites each re-implemented now live here once. Suites own their
// scenarios; this module owns the mechanics of driving the sim and the log.
import * as M from './model.js';

// Debug-only test chrome (5-judge #86): the log panel styles live here, in the
// debug entry, instead of shipping inside the production stylesheet.
const TEST_CSS = '#autotest-log{position:fixed;left:0;bottom:0;z-index:40;background:#0b0f0cf5;color:var(--text);font:11px monospace;direction:ltr;text-align:left;max-width:100%;max-height:52%;overflow:auto;padding:var(--s3);white-space:pre-wrap;pointer-events:none}';
let styleEl = null;
function ensureTestStyles() {
  if (styleEl) return;
  styleEl = document.createElement('style');
  styleEl.textContent = TEST_CSS;
  document.head.appendChild(styleEl);
}

export function openLog() {
  ensureTestStyles();
  const log = document.getElementById('autotest-log');
  log.hidden = false;
  log.textContent = '';
  return log;
}

export const write = (log, text) => { log.textContent += text + '\n'; };

export function makeChecker(log) {
  const results = [];
  return {
    results,
    check: (name, ok) => { results.push(Boolean(ok)); write(log, `${ok ? '[PASS]' : '[FAIL]'} ${name}`); },
  };
}

export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function makeAdvance({ state: s, tick, sync }) {
  return seconds => { for (let i = 0; i < Math.ceil(seconds * 60); i++) tick(1 / 60); sync(); };
}

export function makeUntil(api) {
  const { state: s, tick, sync } = api;
  return async (predicate, seconds = 15) => {
    for (let frame = 0; !predicate(); frame++) {
      if (frame >= seconds * 60) throw new Error(`Condition not met within ${seconds}s of simulation; phase: ${s.phase}, time: ${s.time.toFixed(2)}`);
      tick(1 / 60);
      if (frame % 30 === 0) { sync(); await wait(0); }
    }
    sync();
  };
}

export function makeKey(sync) {
  return code => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    if (sync) sync();
  };
}

// Aim the player at a target point (entity or {x,z,height}); the six-iteration
// loop converges yaw/pitch against the live camera exactly as before.
export function makeAim(api) {
  const { state: s, camera, sync } = api;
  return (target, height) => {
    const fixed = height !== undefined;
    const aimFrom = () => {
      const dx = target.x - camera.position.x, dz = target.z - camera.position.z;
      s.player.yaw = Math.atan2(-dx, -dz);
      s.player.pitch = Math.atan2((fixed ? height : 1.35) - camera.position.y, Math.hypot(dx, dz));
    };
    // Step 38: iterate until the chase camera has settled on its goal.
    // The old fixed 6 rounds left the pitch computed from a camera that was
    // still lerping toward a goal the new pitch had just moved — at close
    // range the steep pitch tilts the chase offset up, so the camera rose
    // ~0.5 m after the aim was set and the ray passed ~0.4 m over the
    // 1.6 m Tripo imp's head (the 2.15 m procedural demon's height masked
    // it). A human waits for the crosshair to settle; the harness now does
    // the same: stop only once a sync moves the camera <5 mm, then re-aim
    // from that settled position so the pitch matches the firing camera.
    for (let i = 0; i < 40; i++) {
      const px = camera.position.x, py = camera.position.y, pz = camera.position.z;
      sync();
      aimFrom();
      if (Math.hypot(camera.position.x - px, camera.position.y - py, camera.position.z - pz) < 0.005) break;
    }
    sync();
    aimFrom();
  };
}

export const PLAYING = () => (M.PHASE || { PLAYING: 'playing' }).PLAYING;
