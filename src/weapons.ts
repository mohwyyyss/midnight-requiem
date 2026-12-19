// TS pilot 2 — strict conversion of the REAL src/weapons.js (wt39-qa2, 30 lines).
// Minimal structural state interfaces: only the fields this module touches.
// The real migration would import the shared GameState/Player types from
// model.js once model.js itself is typed; the interfaces below are the
// exact touch-surface, nothing more.
// ONE DELIBERATE FIX (found by strict mode, see pilot2-report.md):
// equip() indexed weapons[index] with no bounds check — equip(s, 99)
// throws TypeError at runtime in the original. The typed version returns
// false instead; all valid-index behaviour is identical (verified by
// behav-test.mjs).
export interface WeaponDef {
  name: string; kind: string; magazine: number; damage: number;
  interval: number; reload: number; spread: number; pellets: number;
}
export interface WeaponPlayer {
  car: number; grounded: boolean; slideCooldown: number; slide: number;
  crouch: boolean; dashCd: number; dash: number; dashX: number; dashZ: number;
  weapon: number; ammo: number; maxAmmo: number; magazines: number[];
  reload: number; cooldown: number; unlocked: number[];
}
export interface WeaponState {
  phase: string; player: WeaponPlayer;
  notice: string; noticeTime: number; effects: { kind: string }[];
}

export const weapons: WeaponDef[] = [
  { name: 'Ebony & Ivory', kind: 'pistols', magazine: 24, damage: 32, interval: .18, reload: 1.5, spread: .002, pellets: 1 },
  { name: 'Assault Rifle', kind: 'rifle', magazine: 30, damage: 24, interval: .095, reload: 1.9, spread: .018, pellets: 1 },
  { name: 'Shotgun', kind: 'shotgun', magazine: 8, damage: 17, interval: .75, reload: 2.3, spread: .065, pellets: 7 },
  { name: 'Vantage 81', kind: 'sniper', magazine: 5, damage: 95, interval: .85, reload: 2.6, spread: .001, pellets: 1 }
];
export function equip(s: WeaponState, index: number): boolean {
  const p = s.player;
  if (s.phase !== 'playing' || p.car >= 0) return false;
  const w = weapons[index];
  if (!w) return false; // strict-mode find: out-of-range index threw TypeError before
  if (!p.unlocked.includes(index)) { s.notice = `${w.name} not picked up yet — find it in the city`; s.noticeTime = 3; return false; }
  p.magazines[p.weapon] = p.ammo; p.weapon = index; p.ammo = p.magazines[index]!; p.maxAmmo = w.magazine; p.reload = 0; p.cooldown = .2;
  s.notice = w.name; s.noticeTime = 2; return true;
}
export function slide(s: WeaponState): void {
  const p = s.player;
  if (s.phase !== 'playing' || p.car >= 0 || p.slideCooldown > 0 || !p.grounded) return;
  p.slide = .7; p.slideCooldown = 2; p.crouch = false; s.notice = 'Slide'; s.noticeTime = 1;
}
// Dash/dodge (round 39 T3): a short burst in the input direction with
// invulnerability frames while it lasts — a real dodge, not a speed boost.
// B or the Dash button; 2.5s cooldown shown in the stance HUD line.
export function dash(s: WeaponState, input: { x: number; z: number } = { x: 0, z: 1 }): boolean {
  const p = s.player;
  if (s.phase !== 'playing' || p.car >= 0 || p.dashCd > 0) return false;
  const n = Math.max(.001, Math.hypot(input.x, input.z));
  p.dash = .25; p.dashCd = 2.5; p.dashX = input.x / n; p.dashZ = input.z / n;
  s.notice = 'Dash'; s.noticeTime = 1;
  s.effects.push({ kind: 'dash' });
  return true;
}
