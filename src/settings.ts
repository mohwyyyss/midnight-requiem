// TypeScript pilot — strict conversion of the game's settings module
// (src/settings.js, Round 82 T8). Same behaviour, typed surface.
// Anything the compiler flags here is a REAL finding about the JS original.
export type SettingName = 'sfx' | 'music' | 'brightness' | 'sensitivity' | 'fov';
export type Settings = Record<SettingName, number>;
export type SettingChangeListener = (name: SettingName, value: number) => void;

const KEY = 'dante-settings';
export const DEFAULTS: Readonly<Settings> = { sfx: 100, music: 100, brightness: 100, sensitivity: 100, fov: 70 }; // Q6: fov default 70 = the previous fixed landscape base, so default framing is unchanged
const MIN: Readonly<Settings> = { sfx: 0, music: 0, brightness: 60, sensitivity: 30, fov: 60 };
const MAX: Readonly<Settings> = { sfx: 100, music: 100, brightness: 160, sensitivity: 220, fov: 90 };
const values: Settings = { ...DEFAULTS };
const listeners: SettingChangeListener[] = [];

function clamp(name: SettingName, raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return DEFAULTS[name];
  return Math.min(MAX[name], Math.max(MIN[name], n));
}
function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(values)); } catch { /* private mode: session only */ }
}

export function loadSettings(): Settings {
  try {
    const raw: Partial<Record<SettingName, unknown>> = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Record<SettingName, unknown>>;
    for (const k of Object.keys(DEFAULTS) as SettingName[]) {
      if (raw[k] !== undefined) values[k] = clamp(k, raw[k]);
    }
  } catch { /* unreadable storage: keep defaults */ }
  return values;
}
export function settings(): Settings { return values; }
export function setSetting(name: SettingName, raw: unknown): void {
  // Runtime guard kept on purpose: callers are still JS, so a bad name can
  // arrive at runtime even though the type forbids it. It becomes dead code
  // only once every caller is typed too.
  if (!(name in DEFAULTS)) return;
  const next = clamp(name, raw);
  if (next === values[name]) return;
  values[name] = next;
  save();
  for (const fn of listeners) fn(name, next);
}
export function onSettingChange(fn: SettingChangeListener): void { listeners.push(fn); }

// Step 54 (Fable Q8): mobile-tier preference — 'auto' (default) follows
// detectMobileTier() in world.js (touch/small screens ON, desktop OFF),
// 'on'/'off' force it. Stored separately from the numeric settings above
// because it is a tri-state, not a 0-100 slider. The coordinator reads it
// once at startup and calls setMobileTier() from world.js.
export type MobileTierPref = 'auto' | 'on' | 'off';
const TIER_KEY = 'dante-mobile-tier';
export function mobileTierPref(): MobileTierPref {
  try {
    const v = localStorage.getItem(TIER_KEY);
    return v === 'on' || v === 'off' || v === 'auto' ? v : 'auto';
  } catch { return 'auto'; }
}
export function setMobileTierPref(v: MobileTierPref): void {
  try { localStorage.setItem(TIER_KEY, v); } catch { /* private mode: session only */ }
}

// Registry KB5 (2026-12-19): persistent hold-toggle for the two hold
// actions (Shift run, hold fire). Off (default) = classic hold behaviour,
// byte-identical input. On = one press toggles run/fire on, next press
// off; focus loss / pause always releases both (releaseInput in main.js).
// Boolean pref, own key, same try/catch session-only pattern as above.
const HOLD_TOGGLE_KEY = 'dante-hold-toggle';
let holdToggleValue: boolean | null = null; // cached after first read/write
export function holdToggle(): boolean {
  if (holdToggleValue !== null) return holdToggleValue;
  try { holdToggleValue = localStorage.getItem(HOLD_TOGGLE_KEY) === 'on'; }
  catch { holdToggleValue = false; }
  return holdToggleValue;
}
export function setHoldToggle(on: boolean): void {
  holdToggleValue = on;
  try { localStorage.setItem(HOLD_TOGGLE_KEY, on ? 'on' : 'off'); } catch { /* private mode: session only */ }
}
