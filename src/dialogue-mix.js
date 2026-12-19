// Step 54 (Fable Q15) — dialogue bus: pure mix logic + Web Audio graph.
// PURE module: no DOM, no three.js, no asset imports, so the headless probe
// (probe-dialogue-mix.mjs, slice root) can import it in plain node and verify
// every level, filter, ducking and priority rule numerically. audio.js owns
// the AudioContext and calls buildDialogueGraph() inside unlockAudio(); the
// state machine (createDialogueBus) is the single authority on who may speak.
//
// Levels are relative to the taunt reference (0 dB, normalised ~-16 LUFS per
// line at mastering time — the bus cannot LUFS-normalise, it only holds the
// relative gains). All dB figures are Fable Q15 verbatim; ranges are pinned
// to their midpoints and named, so a re-tune changes one constant.
export const TAUNT_DB = 0;          // taunt reference
export const HERO_BARK_DB = -5;     // hero barks: -4..-6 dB
export const ENEMY_BARK_DB = -7;    // enemy barks: -6..-8 dB, pre-falloff
export const TAUNT_WET = 0.125;     // taunt reverb: 10-15% wet
export const BOSS_VERB_DECAY_S = 2.0; // boss reverb: 1.8-2.2 s
export const TAUNT_VERB_DECAY_S = 1.2; // street reverb: 1.0-1.4 s
export const VERB_PREDELAY_S = 0.02;   // 20 ms pre-delay
export const HERO_BARK_WET = 0.025;    // hero barks: 0-5% wet
export const HERO_BARK_PAN = 0.15;     // hero barks: 2D, slightly off-centre
export const ENEMY_WET_NEAR = 0.15;    // enemy barks: 15% wet near ...
export const ENEMY_WET_FAR = 0.25;     // ... 25% wet at 20 m
export const ENEMY_MAX_DIST_M = 20;    // no enemy barks beyond ~20 m
export const DUCK_TAUNT_MUSIC_DB = -9; // taunt ducking: music -8..-10 dB
export const DUCK_TAUNT_SFX_DB = -3.5; // taunt ducking: SFX -3..-4 dB
export const DUCK_BARK_MUSIC_DB = -4;  // hero bark ducking: music -4 dB only
export const DUCK_ATTACK_S = 0.05;     // ducking attack: 50 ms
export const DUCK_RELEASE_S = 0.4;     // ducking release: 400 ms
export const BUS_HP_HZ = 100;          // dialogue bus high-pass
export const BUS_PRESENCE_HZ = 3000;   // +2 dB presence boost
export const BUS_PRESENCE_DB = 2;
export const BUS_COMP_THRESHOLD_DB = -18; // bus compressor
export const BUS_COMP_RATIO = 3;
export const BUS_COMP_ATTACK_S = 0.01;
export const BUS_COMP_RELEASE_S = 0.15;
// PannerNode distance law (Fable Q15 verbatim).
export const PANNER = { distanceModel: 'inverse', refDistance: 3, maxDistance: 25, rolloffFactor: 1 };
// Priority rules (Fable Q15 verbatim).
export const HERO_BARK_COOLDOWN_S = 6; // hero bark cooldown: 5-8 s
export const NO_REPEAT_S = 30;         // same line cannot repeat within 30 s
export const MAX_ENEMY_VOICES = 2;     // enemy grunts capped at 2 at once

export const dbToGain = db => Math.pow(10, db / 20);
export const TAUNT_GAIN = 1; // dbToGain(0), written out so the reference is visible
export const HERO_BARK_GAIN = dbToGain(HERO_BARK_DB);
export const ENEMY_BARK_GAIN = dbToGain(ENEMY_BARK_DB);

// Enemy low-pass with distance: no filtering inside 5 m, falling to ~4 kHz
// at 20 m (linear in between). Returns Hz; 20000 Hz is effectively open.
export function enemyLowpassHz(dist) {
  const d = Math.max(0, dist || 0);
  if (d <= 5) return 20000;
  if (d >= 20) return 4000;
  return 20000 + (4000 - 20000) * (d - 5) / 15;
}
// Enemy reverb wetness grows with distance: 15% near, 25% at 20 m.
export function enemyWet(dist) {
  return ENEMY_WET_NEAR + (ENEMY_WET_FAR - ENEMY_WET_NEAR) * Math.min(1, Math.max(0, (dist || 0) / ENEMY_MAX_DIST_M));
}
export function shouldPlayEnemyBark(dist) { return (dist || 0) <= ENEMY_MAX_DIST_M; }

// ---- Priority state machine (pure: `now` is caller-supplied seconds) ----
// Types: 'taunt' | 'heroBark' | 'enemy'. requestLine returns
// { decision: 'play', interrupted: [...] } or { decision: 'drop', reason }.
// A taunt interrupts every playing bark/grunt; one hero line at a time;
// no barks during a taunt or the boss intro; hero bark cooldown 5-8 s;
// no repeat within 30 s; max 2 enemy voices; enemy is lowest priority and
// is dropped whenever the bus is busy with a hero line.
export function createDialogueBus() {
  const active = new Map(); // id -> { type, startedAt }
  const lastPlayed = new Map(); // id -> last start time (s)
  let lastHeroBarkAt = -Infinity;
  let bossIntro = false;
  const hasActive = type => { for (const v of active.values()) if (v.type === type) return true; return false; };
  const enemyCount = () => { let n = 0; for (const v of active.values()) if (v.type === 'enemy') n++; return n; };
  return {
    setBossIntro(activeFlag) { bossIntro = !!activeFlag; },
    isBossIntro() { return bossIntro; },
    requestLine({ type, id, now }) {
      if (bossIntro) return { decision: 'drop', reason: 'boss-intro' };
      if (type === 'taunt') {
        if (hasActive('taunt')) return { decision: 'drop', reason: 'taunt-busy' };
        // A taunt cancels any bark that is playing (hero barks + enemy).
        const interrupted = [...active.keys()];
        for (const k of interrupted) active.delete(k);
        active.set(id, { type, startedAt: now });
        lastPlayed.set(id, now);
        return { decision: 'play', interrupted };
      }
      if (type === 'heroBark') {
        if (hasActive('taunt')) return { decision: 'drop', reason: 'taunt-playing' };
        if (hasActive('heroBark')) return { decision: 'drop', reason: 'hero-busy' };
        if (now - lastHeroBarkAt < HERO_BARK_COOLDOWN_S) return { decision: 'drop', reason: 'cooldown' };
        if (now - (lastPlayed.get(id) ?? -Infinity) < NO_REPEAT_S) return { decision: 'drop', reason: 'repeat' };
        active.set(id, { type, startedAt: now });
        lastPlayed.set(id, now);
        lastHeroBarkAt = now;
        return { decision: 'play', interrupted: [] };
      }
      // 'enemy': lowest priority — dropped when the voice bus is busy with
      // a hero line, capped at 2 concurrent grunts.
      if (hasActive('taunt') || hasActive('heroBark')) return { decision: 'drop', reason: 'bus-busy' };
      if (enemyCount() >= MAX_ENEMY_VOICES) return { decision: 'drop', reason: 'enemy-cap' };
      if (now - (lastPlayed.get(id) ?? -Infinity) < NO_REPEAT_S) return { decision: 'drop', reason: 'repeat' };
      active.set(id, { type, startedAt: now });
      lastPlayed.set(id, now);
      return { decision: 'play', interrupted: [] };
    },
    lineEnded(id) { active.delete(id); },
    activeCounts() {
      const c = { taunt: 0, heroBark: 0, enemy: 0 };
      for (const v of active.values()) c[v.type]++;
      return c;
    },
    // Current ducking targets from what is playing: taunt ducks music
    // -8..-10 dB and SFX -3..-4 dB; a hero bark ducks music -4 dB only;
    // enemy lines duck nothing.
    ducking() {
      if (hasActive('taunt')) return { musicDb: DUCK_TAUNT_MUSIC_DB, sfxDb: DUCK_TAUNT_SFX_DB };
      if (hasActive('heroBark')) return { musicDb: DUCK_BARK_MUSIC_DB, sfxDb: 0 };
      return { musicDb: 0, sfxDb: 0 };
    },
  };
}

// ---- Web Audio graph (ctx is a real AudioContext, or a mock in the probe) ----
// Topology: line gain -> busIn -> HP 100 Hz -> presence +2 dB @ 3 kHz ->
// compressor (-18 dB, 3:1, 10 ms / 150 ms) -> master. Reverb sends tap the
// line gain: short street verb (1.2 s, 20 ms pre-delay) for taunts/enemy,
// long verb (2.0 s, same pre-delay) for boss taunts. Ducking nodes are
// built here too so audio.js only has to re-route two connections:
// musicGain -> musicDuck -> master, and SFX (mk/burst/playSample) -> sfxBus.
function makeIR(ctx, seconds, decayPow) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decayPow);
  }
  return buf;
}
export function buildDialogueGraph(ctx, master) {
  const busIn = ctx.createGain(); busIn.gain.value = 1;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = BUS_HP_HZ;
  const presence = ctx.createBiquadFilter(); presence.type = 'peaking';
  presence.frequency.value = BUS_PRESENCE_HZ; presence.gain.value = BUS_PRESENCE_DB; presence.Q.value = 1;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = BUS_COMP_THRESHOLD_DB; comp.ratio.value = BUS_COMP_RATIO;
  comp.attack.value = BUS_COMP_ATTACK_S; comp.release.value = BUS_COMP_RELEASE_S;
  busIn.connect(hp); hp.connect(presence); presence.connect(comp); comp.connect(master);
  // Two verbs sharing one pre-delay shape: short (street, 1.2 s) and long
  // (boss, 2.0 s). Each has its own 20 ms pre-delay node so a send picks
  // its decay by which input it connects to.
  const mkVerb = decayS => {
    const pre = ctx.createDelay(0.1); pre.delayTime.value = VERB_PREDELAY_S;
    const conv = ctx.createConvolver(); conv.buffer = makeIR(ctx, decayS, 2.6);
    const out = ctx.createGain(); out.gain.value = 1;
    pre.connect(conv); conv.connect(out); out.connect(master);
    return { in: pre, convolver: conv };
  };
  const verb = mkVerb(TAUNT_VERB_DECAY_S);
  const verbLong = mkVerb(BOSS_VERB_DECAY_S);
  const musicDuck = ctx.createGain(); musicDuck.gain.value = 1; musicDuck.connect(master);
  const sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
  return { busIn, hp, presence, comp, verbIn: verb.in, verbLongIn: verbLong.in, musicDuck, sfxBus };
}
