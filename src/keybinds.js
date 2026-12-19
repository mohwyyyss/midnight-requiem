// Midnight Requiem — remappable key bindings (registry I11/KB3/KB4,
// 2026-12-19). Pure logic only: defaults, validated load/save, and
// rebind-with-swap. main.js owns the DOM capture UI and dispatch.
// Every gameplay action is remappable; Escape (pause/cancel), Tab
// (focus traversal) and Enter (menu confirm) stay reserved so no
// rebind can brick pause or keyboard navigation. A duplicate key is
// never silently accepted and never bricks an action: the two actions
// SWAP keys and the caller surfaces that to the player (KB4).
// Stored shape: { version: 1, bindings: { actionId: KeyboardEvent.code } }
// under its own localStorage key; blocked/private storage = session-only
// defaults/customisation with no throw (same pattern as settings.ts).

export const KEYBINDS_KEY = 'dante-keybinds-v1';
export const KEYBINDS_VERSION = 1;

export const KEYBIND_ACTIONS = [
  { id: 'forward', label: 'Move forward', code: 'KeyW' },
  { id: 'back', label: 'Move back', code: 'KeyS' },
  { id: 'left', label: 'Move left', code: 'KeyA' },
  { id: 'right', label: 'Move right', code: 'KeyD' },
  { id: 'run', label: 'Run', code: 'ShiftLeft' },
  { id: 'jump', label: 'Jump', code: 'Space' },
  { id: 'reload', label: 'Reload', code: 'KeyR' },
  { id: 'dash', label: 'Dash', code: 'KeyB' },
  { id: 'melee', label: 'Sword', code: 'KeyF' },
  { id: 'trigger', label: 'Devil Trigger', code: 'KeyQ' },
  { id: 'mute', label: 'Mute', code: 'KeyM' },
  { id: 'view', label: 'Camera view', code: 'KeyV' },
  { id: 'weather', label: 'Weather', code: 'KeyT' },
  { id: 'interact', label: 'Car / interact', code: 'KeyE' },
  { id: 'crouch', label: 'Crouch', code: 'KeyC' },
  { id: 'slide', label: 'Slide', code: 'KeyX' },
  { id: 'inspect', label: 'Inspect pistols', code: 'KeyI' },
  { id: 'ads', label: 'Aim', code: 'KeyZ' },
  { id: 'weapon1', label: 'Weapon 1', code: 'Digit1' },
  { id: 'weapon2', label: 'Weapon 2', code: 'Digit2' },
  { id: 'weapon3', label: 'Weapon 3', code: 'Digit3' },
  { id: 'weapon4', label: 'Weapon 4', code: 'Digit4' },
];

export const DEFAULT_BINDINGS = Object.freeze(
  Object.fromEntries(KEYBIND_ACTIONS.map((a) => [a.id, a.code])),
);
export const RESERVED_CODES = new Set(['Escape', 'Tab', 'Enter', 'MetaLeft', 'MetaRight']);
const ACTION_IDS = new Set(KEYBIND_ACTIONS.map((a) => a.id));
const CODE_RE = /^[A-Z][A-Za-z0-9]{1,19}$/; // KeyboardEvent.code shape
export const isBindableCode = (code) =>
  typeof code === 'string' && CODE_RE.test(code) && !RESERVED_CODES.has(code);

// Human label for a code: KeyW -> W, Digit1 -> 1, ShiftLeft -> Left Shift.
export function codeLabel(code) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code.replace(/Left$/, ' (left)').replace(/Right$/, ' (right)');
}

// Apply one binding onto a map, swapping on conflict. Returns the action
// that was swapped with, or null. Map stays a bijection at all times, so
// no action can end up unbound or double-bound (KB4 nothing-bricked).
function applyBinding(map, action, code) {
  const holder = Object.keys(map).find((id) => id !== action && map[id] === code);
  if (holder) map[holder] = map[action];
  map[action] = code;
  return holder ?? null;
}

// Validate untrusted stored data into a complete binding map. Unknown
// actions and unbindable codes are ignored (default kept); duplicates
// resolve by swap in action order. Always returns all 22 actions bound.
export function sanitizeBindings(raw) {
  const map = { ...DEFAULT_BINDINGS };
  const src = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw.bindings && typeof raw.bindings === 'object' ? raw.bindings : raw)
    : {};
  if (raw && typeof raw === 'object' && 'version' in raw && raw.version !== KEYBINDS_VERSION) {
    return map; // future/foreign schema: defaults, never a crash or half-map
  }
  for (const { id } of KEYBIND_ACTIONS) {
    if (isBindableCode(src[id])) applyBinding(map, id, src[id]);
  }
  return map;
}

export function loadBindings(storage) {
  try {
    storage = storage ?? globalThis.localStorage;
    const raw = storage.getItem(KEYBINDS_KEY);
    if (raw === null) return { ...DEFAULT_BINDINGS };
    return sanitizeBindings(JSON.parse(raw));
  } catch { return { ...DEFAULT_BINDINGS }; } // blocked/corrupt: defaults
}

export function saveBindings(bindings, storage) {
  try {
    storage = storage ?? globalThis.localStorage;
    storage.setItem(KEYBINDS_KEY, JSON.stringify({ version: KEYBINDS_VERSION, bindings }));
    return true;
  } catch { return false; } // blocked/private: session-only, caller surfaces it
}

// Rebind one action. Returns { bindings, swappedWith } on success, or
// { error } for an unknown action / reserved or malformed code. The
// input map is not mutated.
export function rebind(bindings, action, code) {
  if (!ACTION_IDS.has(action)) return { error: `Unknown action: ${action}` };
  if (!isBindableCode(code)) return { error: `${codeLabel(String(code))} cannot be bound (reserved or invalid key).` };
  const next = { ...sanitizeBindings(bindings) };
  const swappedWith = applyBinding(next, action, code);
  return { bindings: next, swappedWith };
}
