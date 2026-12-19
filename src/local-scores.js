// Midnight Requiem — local-only high scores (owner decision 2026-12-18:
// private release, no leaderboard Worker, no network, no public deploy).
// Scores live in this browser's localStorage only and never leave the device.
// Adapted from ~/workspace/gemini-relay/code/localScores.js with: a random
// Hunter-XXXX device label (never a real/account name, never editable, so no
// input element and no Enter/Space restart hazard), a 24 h duration ceiling
// (the original 3600 s cap would reject long runs), clamped entry building,
// validated rendering, and an inert mode for soak/dev runs.
// Rendering is textContent-only: no innerHTML anywhere in this module.

export const STORAGE_KEY = 'mr-local-scores-v1';
export const NAME_KEY = 'mr-hunter-name-v1';
// Registry T4/T5/T10 (2026-12-19): explicit schema version + honest
// surfacing. The stored board is a bare entry array = schema v1 (the key
// name already says so); an envelope {version, entries} is also read so a
// future writer can migrate instead of resetting. Anything this build
// cannot read exactly (future version, extra/missing fields, corrupt
// bytes) is REJECTED, never silently reset: the raw payload is preserved
// verbatim under BACKUP_KEY, the original key is left untouched, and a
// user-visible notice is rendered with the board. Blocked/private
// (ephemeral) storage falls back to a session-only in-memory board with
// the same visible notice — no fake persistence claim.
export const SCHEMA_VERSION = 1;
export const BACKUP_KEY = 'mr-local-scores-v1.rejected';
let sessionScores = null; // in-memory board while storage is blocked/private
let storageNotice = '';   // last user-visible storage finding ('' = healthy)
export function scoreStorageNotice() { return storageNotice; }
const MAX_ENTRIES = 10;
const KEYS = ['name', 'score', 'durationSec', 'date', 'wave', 'bossPhase', 'victory'];
const NAME_RE = /^Hunter-[0-9A-F]{4}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const isInt = (n, min, max) => Number.isFinite(n) && Number.isInteger(n) && n >= min && n <= max;
const clampInt = (n, min, max) => Math.min(max, Math.max(min, Math.round(Number(n) || 0)));

export function validateEntry(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
  const k = Object.keys(e);
  if (k.length !== KEYS.length || !KEYS.every((name) => Object.hasOwn(e, name))) return false;
  return typeof e.name === 'string' && NAME_RE.test(e.name)
    && isInt(e.score, 0, 999999) && isInt(e.durationSec, 1, 86400)
    && typeof e.date === 'string' && ISO_RE.test(e.date) && !Number.isNaN(Date.parse(e.date))
    && isInt(e.wave, 1, 10) && isInt(e.bossPhase, 0, 3) && typeof e.victory === 'boolean';
}

const compare = (a, b) => b.score - a.score || Number(b.victory) - Number(a.victory)
  || a.durationSec - b.durationSec || Date.parse(b.date) - Date.parse(a.date);

function save(storage, list) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(list)); return true; }
  catch { return false; } // blocked/private: caller keeps the session board
}

// T5/T10 detection: a write+remove probe. Throws (or a missing storage
// object) = storage absent/blocked, or private/ephemeral mode where
// writes are refused (e.g. Safari private quota). Returns true only when
// a write round-trip actually succeeded.
export function probeStorage(storage) {
  try {
    storage = storage ?? globalThis.localStorage;
    if (!storage) return false;
    const probeKey = STORAGE_KEY + '.probe';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return true;
  } catch { return false; }
}

const SESSION_ONLY_NOTICE = 'Storage is blocked or private/ephemeral in this session — scores are session-only and will not persist after this tab closes.';

// T4 preservation: keep the rejected raw payload verbatim under BACKUP_KEY
// (first rejection wins, so repeated loads never overwrite the evidence)
// and surface what happened instead of silently resetting the board.
function rejectPreserved(storage, raw, why) {
  try { if (storage.getItem(BACKUP_KEY) === null) storage.setItem(BACKUP_KEY, raw); } catch { /* backup itself blocked: original key still untouched */ }
  storageNotice = `Saved scores could not be read (${why}). The original data was preserved untouched and a fresh board was started.`;
  return [];
}

// Random per-device label, generated once and persisted. It is the only
// "name" ever stored or shown — never a real, account, or typed name.
export function defaultHunterName(storage) {
  try { storage = storage ?? globalThis.localStorage; // fixbatch C4 D2: resolve inside try — accessing localStorage itself can throw
    const existing = storage.getItem(NAME_KEY);
    if (existing && NAME_RE.test(existing)) return existing;
  } catch { /* storage unavailable: fall through to a fresh label */ }
  const b = new Uint8Array(2);
  globalThis.crypto.getRandomValues(b);
  const name = 'Hunter-' + [...b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  try { storage.setItem(NAME_KEY, name); } catch { /* storage unavailable */ }
  return name;
}

export function loadScores(storage) {
  let store;
  try { store = storage ?? globalThis.localStorage; } catch { store = null; }
  if (!store || !probeStorage(store)) {
    // T5/T10: blocked/private storage — session-only board, said out loud.
    storageNotice = SESSION_ONLY_NOTICE;
    return sessionScores ? [...sessionScores] : [];
  }
  let raw;
  try { raw = store.getItem(STORAGE_KEY); }
  catch { storageNotice = SESSION_ONLY_NOTICE; return sessionScores ? [...sessionScores] : []; }
  if (raw === null) { storageNotice = ''; return []; }
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { return rejectPreserved(store, raw, 'corrupt data'); }
  // Schema gate (T4): bare array = v1; envelope must carry a known version.
  let entries = parsed;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    if (parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.entries)) {
      return rejectPreserved(store, raw, `unsupported schema version ${String(parsed.version ?? 'none')}`);
    }
    entries = parsed.entries; // v1 envelope: migrate by reading its entries
  }
  // All-or-nothing entry validation stays (T3/T11): any corrupt/foreign
  // entry rejects the payload — but preserved + reported now, not reset.
  if (!Array.isArray(entries) || !entries.every(validateEntry)) {
    return rejectPreserved(store, raw, 'unrecognised entry shape');
  }
  storageNotice = '';
  return [...entries].sort(compare).slice(0, MAX_ENTRIES);
}

export function addScore(entry, storage) {
  if (!validateEntry(entry)) throw new TypeError('Invalid score entry');
  const next = [...loadScores(storage), { ...entry }].sort(compare).slice(0, MAX_ENTRIES);
  let store;
  try { store = storage ?? globalThis.localStorage; } catch { store = null; }
  if (!store || !save(store, next)) {
    sessionScores = next; // T5/T10: keep the run for this session, honestly
    storageNotice = SESSION_ONLY_NOTICE;
  } else {
    sessionScores = null;
  }
  return next;
}

export function bestScore(storage) { return loadScores(storage)[0] ?? null; }
export function clearScores(storage) { sessionScores = null; try { save(storage ?? globalThis.localStorage, []); } catch { /* storage unavailable */ } }

// Build a valid entry from raw run state, clamping every field into range
// (state.wave is 0 before wave 1, state.time is fractional sim seconds).
export function buildEntry(run, storage, now = new Date()) {
  return {
    name: defaultHunterName(storage),
    score: clampInt(run?.score, 0, 999999),
    durationSec: clampInt(run?.durationSec, 1, 86400),
    date: now.toISOString(),
    wave: clampInt(run?.wave, 1, 10),
    bossPhase: clampInt(run?.bossPhase, 0, 3),
    victory: run?.victory === true,
  };
}

export function renderScores(container, scores, doc = globalThis.document) {
  container.textContent = '';
  const title = doc.createElement('h3');
  title.className = 'ls-title';
  title.textContent = 'Local High Scores — this device only';
  container.appendChild(title);
  if (storageNotice) {
    const note = doc.createElement('p');
    note.className = 'ls-notice';
    note.setAttribute('role', 'status');
    note.textContent = storageNotice;
    container.appendChild(note);
  }
  const rows = (Array.isArray(scores) ? scores : []).filter(validateEntry).slice(0, MAX_ENTRIES);
  if (!rows.length) {
    const empty = doc.createElement('p');
    empty.className = 'ls-empty';
    empty.textContent = 'No local runs recorded yet.';
    container.appendChild(empty);
    return;
  }
  const list = doc.createElement('ol');
  list.className = 'ls-list';
  for (const s of rows) {
    const li = doc.createElement('li');
    li.textContent = `${s.name} · ${s.score} pts · ${s.victory ? 'Victory' : 'Defeat'} · Wave ${s.wave} · Boss P${s.bossPhase} · ${s.durationSec}s · ${s.date.slice(0, 10)}`;
    list.appendChild(li);
  }
  container.appendChild(list);
}

// Menu display: render the stored board, record nothing.
export function renderLocalScores(root, { inert = false, storage, doc = globalThis.document } = {}) {
  if (!root) return false;
  if (inert) { root.textContent = ''; return false; } // inert skips before any storage access (D2)
  try {
    let store;
    try { store = storage ?? globalThis.localStorage; } catch { store = null; }
    if (store) defaultHunterName(store); // blindspot 2026-12-19: reset a corrupt hunter label at boot, not only on first score
    renderScores(root, loadScores(store), doc); // T5/T10: blocked/private renders the session-only notice, not silence
    return true;
  } catch { return false; }
}

// End-screen hook: record this run once (caller guards with dataset.drawn),
// then render the updated board. Inert mode touches no storage and renders
// nothing, so soak/dev runs leave no trace. Never throws into the game.
export function mountLocalScores(root, { run, inert = false, storage, doc = globalThis.document } = {}) {
  if (!root) return false;
  if (inert) { root.textContent = ''; return false; } // inert skips before any storage access (D2)
  try {
    try { storage = storage ?? globalThis.localStorage; } catch { storage = null; }
    const scores = addScore(buildEntry(run, storage), storage);
    renderScores(root, scores, doc);
    return true;
  } catch { return false; }
}
