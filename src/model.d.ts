// Declaration-only bridge for the step-45 TS migration (no runtime code).
// The real src/model.js stays the runtime source of truth; this file only
// tells tsc the types of the names the .ts modules import from it.
// It declares ONLY what perf.ts imports today: variantStats + EnemyKind.
// When model.js itself is converted to .ts, DELETE this file.
export type EnemyKind = 'brute' | 'fast' | 'spitter' | 'bat' | 'ghost' | 'pyro' | 'warden' | 'elite' | 'hound' | 'wraith' | 'gargoyle' | 'base';
export interface VariantStats { hp: number; speed: number; dmg: number; cdMul: number }
export declare const variantStats: (kind: EnemyKind, wave: number) => VariantStats;
