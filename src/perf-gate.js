'use strict';
/*
 * Midnight Requiem — desktop performance gate (STAGED, not yet wired in).
 *
 * Owner decision 2026-12-18: desktop gate, NON-BLOCKING bilingual (FA/EN)
 * banner, "continue anyway", remember the choice, private release only.
 *
 * Implemented from the summary spec in
 *   ~/workspace/gemini-relay/harvest/20261217T2336Z_gemini-1_perf-gate-code.txt
 * (evaluateEnvironment, analyzeFrameTimes, WebGL detect, FPS sampler,
 * bilingual banner — that harvest is summary-only, no code was copied).
 *
 * Design rules:
 *  - Pure verdict functions first (unit-tested in Node, no DOM needed).
 *  - Browser glue never blocks boot, never throws into the game, and is
 *    inert in soak / dev / autotest contexts.
 *  - Banner text is set with textContent only (no HTML string injection).
 *  - "Continue anyway" is remembered in localStorage under a namespaced
 *    key; a remembered choice suppresses the banner on later visits.
 *  - No dependencies. Plain ESM (named + default export) so it drops into
 *    extracted/src/ unchanged (that tree is `"type": "module"`; Vite dev
 *    and the esbuild standalone bundle both consume it as-is), plus a
 *    `globalThis.MRPerfGate` handle for console probing.
 */

var STORAGE_KEY = 'mr-perf-gate:choice:v1';

/* ------------------------------------------------------------------ *
 * Banner copy (FA + EN shown together; private release, owner text). *
 * ------------------------------------------------------------------ */
var TEXTS = {
  titleEn: 'Best played on a desktop',
  titleFa: 'بهترین تجربه روی دسکتاپ است',
  bodyEn:
    'Midnight Requiem is designed for a desktop computer with a keyboard, ' +
    'mouse and a capable GPU. On this device it may run slowly or look ' +
    'different. You can keep playing anyway — nothing is blocked.',
  bodyFa:
    '«نیمه‌شب مرثیه» برای کامپیوتر دسکتاپ با کیبورد، موس و کارت گرافیک ' +
    'مناسب طراحی شده است. روی این دستگاه ممکن است بازی کند اجرا شود یا ' +
    'ظاهرش متفاوت باشد. با این حال می‌توانید ادامه دهید؛ هیچ چیزی مسدود نیست.',
  reasonEn: {
    'no-webgl': 'WebGL is not available in this browser, so the 3D scene cannot render.',
    'mobile-ua': 'A mobile device was detected.',
    'touch-small-screen': 'A touch screen with a small display was detected.',
    'small-screen': 'A small display was detected.',
    'software-renderer': 'Software rendering (no GPU acceleration) was detected.',
    'low-fps': 'The measured frame rate on this device is low.',
    'poor-fps': 'The measured frame rate on this device is very low.',
  },
  reasonFa: {
    'no-webgl': 'WebGL در این مرورگر در دسترس نیست و صحنهٔ سه‌بعدی نمایش داده نمی‌شود.',
    'mobile-ua': 'یک دستگاه موبایل شناسایی شد.',
    'touch-small-screen': 'صفحهٔ لمسی کوچک شناسایی شد.',
    'small-screen': 'نمایشگر کوچک شناسایی شد.',
    'software-renderer': 'رندر نرم‌افزاری (بدون شتاب کارت گرافیک) شناسایی شد.',
    'low-fps': 'نرخ فریم اندازه‌گیری‌شده روی این دستگاه پایین است.',
    'poor-fps': 'نرخ فریم اندازه‌گیری‌شده روی این دستگاه بسیار پایین است.',
  },
  continueLabel: 'Continue anyway · ادامه می‌دهم',
  dismissLabel: 'Dismiss for now · فعلاً ببند',
};

/* ------------------------------------------------------------ *
 * Pure: environment verdict.                                   *
 * env = { userAgent, maxTouchPoints, touch, screenWidth,      *
 *         screenHeight, innerWidth, innerHeight, webgl,        *
 *         renderer }  (all optional; missing = unknown)        *
 * Returns { verdict: 'ok'|'warn'|'unsupported', ok, reasons[], *
 *           isMobile, isTouch, smallScreen, webgl }            *
 * ------------------------------------------------------------ */
var MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile|Windows Phone|webOS|BlackBerry|Opera Mini|IEMobile/i;

function evaluateEnvironment(env) {
  env = env || {};
  var ua = typeof env.userAgent === 'string' ? env.userAgent : '';
  var isMobile = MOBILE_UA.test(ua);
  var maxTouch = Number(env.maxTouchPoints) || 0;
  var isTouch = env.touch === true || maxTouch > 0;
  var width = Number(env.innerWidth || env.screenWidth) || 0;
  var height = Number(env.innerHeight || env.screenHeight) || 0;
  var minSide = width && height ? Math.min(width, height) : width;
  // Small = phone-sized in either orientation, or a narrow window.
  // A touch laptop (large screen, desktop UA) is NOT flagged for touch alone.
  var smallScreen = (width > 0 && width < 820) || (minSide > 0 && minSide < 600);
  var webgl = env.webgl !== false; // unknown counts as present; explicit false = absent
  var reasons = [];

  if (!webgl) reasons.push('no-webgl');
  if (isMobile) reasons.push('mobile-ua');
  else if (isTouch && smallScreen) reasons.push('touch-small-screen');
  else if (smallScreen) reasons.push('small-screen');
  if (typeof env.renderer === 'string' &&
      /swiftshader|llvmpipe|software/i.test(env.renderer)) {
    reasons.push('software-renderer');
  }

  var verdict = !webgl ? 'unsupported' : reasons.length ? 'warn' : 'ok';
  return {
    verdict: verdict,
    ok: verdict === 'ok',
    reasons: reasons,
    isMobile: isMobile,
    isTouch: isTouch,
    smallScreen: smallScreen,
    webgl: webgl,
  };
}

/* ------------------------------------------------------------ *
 * Pure: frame-time verdict.                                    *
 * samples = array of frame durations in milliseconds.          *
 * Returns { verdict: 'ok'|'warn'|'poor'|'insufficient',        *
 *           fps, meanMs, medianMs, p95Ms, sampleCount,         *
 *           reasons[] }                                        *
 * Thresholds: ok >= 45 fps and p95 <= 28 ms;                   *
 *             poor < 24 fps or p95 > 50 ms; else warn.         *
 * ------------------------------------------------------------ */
function analyzeFrameTimes(samples) {
  var clean = (Array.isArray(samples) ? samples : [])
    .filter(function (v) { return typeof v === 'number' && isFinite(v) && v > 0 && v < 1000; })
    .sort(function (a, b) { return a - b; });
  if (clean.length < 10) {
    return {
      verdict: 'insufficient', fps: null, meanMs: null, medianMs: null,
      p95Ms: null, sampleCount: clean.length, reasons: [],
    };
  }
  var sum = clean.reduce(function (a, b) { return a + b; }, 0);
  var meanMs = sum / clean.length;
  var medianMs = clean[Math.floor(clean.length / 2)];
  var p95Ms = clean[Math.min(clean.length - 1, Math.ceil(clean.length * 0.95) - 1)];
  var fps = 1000 / meanMs;
  var verdict, reasons = [];
  if (fps >= 45 && p95Ms <= 28) verdict = 'ok';
  else if (fps < 24 || p95Ms > 50) { verdict = 'poor'; reasons.push('poor-fps'); }
  else { verdict = 'warn'; reasons.push('low-fps'); }
  return {
    verdict: verdict,
    fps: Math.round(fps * 10) / 10,
    meanMs: Math.round(meanMs * 100) / 100,
    medianMs: Math.round(medianMs * 100) / 100,
    p95Ms: Math.round(p95Ms * 100) / 100,
    sampleCount: clean.length,
    reasons: reasons,
  };
}

/* ------------------------------------------------------------ *
 * Pure: inert contexts (soak / dev / autotest never see it).   *
 * ctx = { search, hash, dev, force }                           *
 *  - ?soak=1 (query or hash) and autotest/perf hashes: inert,  *
 *    even under force — a soak leg must never be disturbed.    *
 *  - Any other dev hash (#wavetest, #bosslive, … — in this     *
 *    game location.hash is only ever a dev hook) or            *
 *    dev === true: inert, unless the explicit verification     *
 *    override ?perf-gate=force is set.                         *
 *  - NOTE: do NOT wire dev:__DEV__ — scripts/build.mjs defines  *
 *    __DEV__:'true' even for the standalone bundle, so that    *
 *    would silence the gate for real players too.               *
 * ------------------------------------------------------------ */
function isInertContext(ctx) {
  ctx = ctx || {};
  var search = String(ctx.search || '');
  var hash = String(ctx.hash || '');
  var params = new URLSearchParams(search.charAt(0) === '?' ? search.slice(1) : search);
  var forced = ctx.force === true || params.get('perf-gate') === 'force';
  if (params.get('soak') === '1' || /(^|[#?&])soak=1(&|$)/.test(hash)) return true;
  if (/autotest|pointer-test|render-test/.test(hash)) return true;
  if (hash === '#perf') return true;
  if (hash.length > 1 && !forced) return true; // any dev hash hook
  if (ctx.dev === true && !forced) return true;
  return false;
}

/* ------------------------------------------------------------ *
 * Pure-ish: remembered choice over an injected storage.        *
 * ------------------------------------------------------------ */
function readRemembered(storage) {
  try {
    if (!storage) return null;
    var raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    return parsed && parsed.choice === 'continue' ? parsed : null;
  } catch (e) { return null; }
}

function rememberChoice(storage, detail) {
  try {
    if (!storage) return false;
    var record = { choice: 'continue', at: new Date().toISOString() };
    if (detail) record.detail = detail;
    storage.setItem(STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch (e) { return false; }
}

/* Pure: final show/hide decision from the pieces above. */
function shouldShowBanner(input) {
  input = input || {};
  if (input.inert) return { show: false, why: 'inert-context' };
  if (input.remembered) return { show: false, why: 'remembered-choice' };
  var envVerdict = input.env && input.env.verdict;
  var frameVerdict = input.frames && input.frames.verdict;
  if (envVerdict === 'unsupported' || envVerdict === 'warn') {
    return { show: true, why: 'environment-' + envVerdict };
  }
  if (frameVerdict === 'warn' || frameVerdict === 'poor') {
    return { show: true, why: 'frame-rate-' + frameVerdict };
  }
  return { show: false, why: 'all-ok' };
}

/* ------------------------------------------------------------ *
 * Browser glue (not exercised by the Node unit tests).         *
 * ------------------------------------------------------------ */
function detectWebGL(doc) {
  try {
    var canvas = (doc || document).createElement('canvas');
    var gl = canvas.getContext('webgl2') || canvas.getContext('webgl') ||
             canvas.getContext('experimental-webgl');
    if (!gl) return { webgl: false, renderer: null };
    var renderer = null;
    var ext = gl.getExtension && gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    var lose = gl.getExtension && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext(); // release the probe context immediately
    return { webgl: true, renderer: renderer };
  } catch (e) { return { webgl: false, renderer: null }; }
}

function collectEnvironment(win) {
  win = win || window;
  var nav = win.navigator || {};
  var probe = detectWebGL(win.document);
  return {
    userAgent: nav.userAgent || '',
    maxTouchPoints: nav.maxTouchPoints || 0,
    touch: 'ontouchstart' in win,
    screenWidth: win.screen ? win.screen.width : 0,
    screenHeight: win.screen ? win.screen.height : 0,
    innerWidth: win.innerWidth || 0,
    innerHeight: win.innerHeight || 0,
    webgl: probe.webgl,
    renderer: probe.renderer,
  };
}

/* Bounded rAF sampler: ~2 s by default, hard sample cap, always resolves. */
function sampleFrameTimes(options) {
  options = options || {};
  var durationMs = Math.min(options.durationMs || 2000, 5000);
  var maxSamples = options.maxSamples || 240;
  var raf = options.requestAnimationFrame ||
    (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null);
  var now = options.now || function () { return performance.now(); };
  return new Promise(function (resolve) {
    if (!raf) { resolve([]); return; }
    var samples = [], last = null, start = null, done = false;
    function finish() { if (!done) { done = true; resolve(samples); } }
    function tick(t) {
      if (done) return;
      var ts = typeof t === 'number' ? t : now();
      if (start === null) start = ts;
      if (last !== null) samples.push(ts - last);
      last = ts;
      if (ts - start >= durationMs || samples.length >= maxSamples) { finish(); return; }
      raf(tick);
    }
    raf(tick);
    // Safety net: a hidden tab starves rAF — never hang the gate on it.
    setTimeout(finish, durationMs + 1500);
  });
}

/* Non-blocking banner: fixed bottom card, game keeps running behind it. */
function showBanner(input, options) {
  options = options || {};
  var doc = options.document || document;
  var storage = options.storage ||
    (typeof localStorage !== 'undefined' ? localStorage : null);
  if (doc.getElementById('mr-perf-gate')) return null; // never stack two
  if (doc.body && doc.body.classList && doc.body.classList.contains('playing')) return null; // fixbatch C4 D3: menu-only, never cover gameplay/Deploy

  var reasons = []
    .concat((input.env && input.env.reasons) || [])
    .concat((input.frames && input.frames.reasons) || []);

  var root = doc.createElement('div');
  root.id = 'mr-perf-gate';
  root.setAttribute('role', 'status');
  var narrow = (typeof window !== 'undefined' && window.innerWidth <= 800);
  root.style.cssText =
    (narrow
      ? 'position:fixed;top:72px;left:12px;right:12px;bottom:auto;max-height:42vh;overflow-y:auto;'
      : 'position:fixed;right:16px;bottom:16px;') +
    'z-index:9999;max-width:min(420px,calc(100vw - 24px));' + // fixbatch C4 D3 + banner fix 2026-12-18: narrow screens top-anchored, Deploy bottom band stays clickable
    'background:rgba(11,15,12,.94);color:#f2ead9;border:1px solid #ed4c57;' +
    'border-radius:12px;padding:16px 18px;font-family:system-ui,sans-serif;' +
    'box-shadow:0 12px 40px rgba(0,0,0,.55);pointer-events:auto;';

  function line(text, css, dir) {
    var p = doc.createElement('p');
    p.textContent = text; // textContent only — no markup injection surface
    p.style.cssText = css;
    if (dir) p.setAttribute('dir', dir);
    root.appendChild(p);
    return p;
  }
  line(TEXTS.titleEn + ' · ' + TEXTS.titleFa,
       'margin:0 0 8px;font-size:17px;font-weight:700;');
  line(TEXTS.bodyEn, 'margin:0 0 6px;font-size:14px;line-height:1.5;', 'ltr');
  line(TEXTS.bodyFa, 'margin:0 0 6px;font-size:14px;line-height:1.9;', 'rtl');
  reasons.forEach(function (r) {
    if (TEXTS.reasonEn[r]) {
      line(TEXTS.reasonEn[r] + ' ' + TEXTS.reasonFa[r],
           'margin:0 0 6px;font-size:13px;color:#ffd392;');
    }
  });
  if (input.frames && input.frames.fps !== null && input.frames.fps !== undefined) {
    line('Measured: ~' + input.frames.fps + ' fps (p95 ' + input.frames.p95Ms +
         ' ms) · نرخ فریم اندازه‌گیری‌شده: حدود ' + input.frames.fps + ' فریم بر ثانیه',
         'margin:0 0 10px;font-size:13px;color:#c9d4c5;');
  }

  var row = doc.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;';
  var continueBtn = doc.createElement('button');
  continueBtn.type = 'button';
  continueBtn.textContent = TEXTS.continueLabel;
  continueBtn.style.cssText =
    'background:#ed4c57;color:#fff;border:0;border-radius:8px;' +
    'padding:10px 16px;font-size:14px;font-weight:700;cursor:pointer;';
  continueBtn.addEventListener('click', function () {
    rememberChoice(storage, { reasons: reasons });
    root.remove();
    if (options.onContinue) options.onContinue();
  });
  var dismissBtn = doc.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.textContent = TEXTS.dismissLabel;
  dismissBtn.style.cssText =
    'background:transparent;color:#f2ead9;border:1px solid #5a665c;' +
    'border-radius:8px;padding:10px 16px;font-size:14px;cursor:pointer;';
  dismissBtn.addEventListener('click', function () {
    root.remove(); // session-only dismissal; banner returns next visit
    if (options.onDismiss) options.onDismiss();
  });
  row.appendChild(continueBtn);
  row.appendChild(dismissBtn);
  root.appendChild(row);
  doc.body.appendChild(root);
  return root;
}

/*
 * Entry point for the game wiring. Fire-and-forget: `void initPerfGate(...)`.
 * opts = { dev, search, hash, storage, durationMs, document, window }
 * Resolves { shown, why, env, frames } and never rejects.
 */
function initPerfGate(opts) {
  opts = opts || {};
  return Promise.resolve().then(function () {
    var win = opts.window || (typeof window !== 'undefined' ? window : null);
    var loc = (win && win.location) || {};
    var inert = isInertContext({
      search: opts.search !== undefined ? opts.search : loc.search,
      hash: opts.hash !== undefined ? opts.hash : loc.hash,
      dev: opts.dev === true,
      force: opts.force === true,
    });
    if (inert) return { shown: false, why: 'inert-context', env: null, frames: null };

    var storage = opts.storage ||
      (typeof localStorage !== 'undefined' ? localStorage : null);
    if (readRemembered(storage)) {
      return { shown: false, why: 'remembered-choice', env: null, frames: null };
    }

    var env = evaluateEnvironment(collectEnvironment(win));
    var finish = function (frames) {
      var decision = shouldShowBanner({ env: env, frames: frames });
      if (decision.show) {
        showBanner({ env: env, frames: frames },
                   { document: opts.document, storage: storage });
      }
      return { shown: decision.show, why: decision.why, env: env, frames: frames };
    };
    // Environment already warns (mobile / no WebGL / …): show at once,
    // no need to spend 2 s sampling. Otherwise sample, then decide.
    if (env.verdict !== 'ok') return finish(null);
    return sampleFrameTimes({ durationMs: opts.durationMs }).then(function (samples) {
      return finish(analyzeFrameTimes(samples));
    });
  }).catch(function (err) {
    // The gate must never break the game.
    return { shown: false, why: 'error', error: String(err && err.message || err),
             env: null, frames: null };
  });
}

var api = {
  STORAGE_KEY: STORAGE_KEY,
  TEXTS: TEXTS,
  evaluateEnvironment: evaluateEnvironment,
  analyzeFrameTimes: analyzeFrameTimes,
  isInertContext: isInertContext,
  readRemembered: readRemembered,
  rememberChoice: rememberChoice,
  shouldShowBanner: shouldShowBanner,
  detectWebGL: detectWebGL,
  collectEnvironment: collectEnvironment,
  sampleFrameTimes: sampleFrameTimes,
  showBanner: showBanner,
  initPerfGate: initPerfGate,
};

if (typeof globalThis !== 'undefined') globalThis.MRPerfGate = api;

export {
  STORAGE_KEY, TEXTS, evaluateEnvironment, analyzeFrameTimes, isInertContext,
  readRemembered, rememberChoice, shouldShowBanner, detectWebGL,
  collectEnvironment, sampleFrameTimes, showBanner, initPerfGate,
};
export default api;
