// Procedural WebAudio: everything is synthesized at runtime — no samples, no
// network fetches — so the standalone game.html stays fully self-contained.
// Round 67: real CC0 weapon samples (see AUDIO_SOURCES.md for sources and
// licenses) replace the synths for shots, reload clicks, sword swings and
// impact. Music, ambience, growls and every other cue stay procedural DSP.
// Samples are bundled as data URLs, so the standalone game.html stays fully
// self-contained; if a buffer is missing or fails to decode, the original
// synth for that cue still plays.
import sampleShotPistol from '../assets/samples/shot-pistol.ogg';
import sampleShotRifle from '../assets/samples/shot-rifle.ogg';
import sampleShotShotgun from '../assets/samples/shot-shotgun.ogg';
import sampleShotSniper from '../assets/samples/shot-sniper.ogg';
import sampleReloadClip from '../assets/samples/reload-clip.ogg';
import sampleReloadBullet from '../assets/samples/reload-bullet.ogg';
import sampleSwordSwing1 from '../assets/samples/sword-swing-1.ogg';
import sampleSwordSwing2 from '../assets/samples/sword-swing-2.ogg';
import sampleSwordSwing3 from '../assets/samples/sword-swing-3.ogg';
import sampleImpactFlesh1 from '../assets/samples/impact-flesh-1.ogg';
import sampleImpactFlesh2 from '../assets/samples/impact-flesh-2.ogg';
import { createDialogueBus, buildDialogueGraph, dbToGain, TAUNT_GAIN, HERO_BARK_GAIN, ENEMY_BARK_GAIN, TAUNT_WET, HERO_BARK_WET, HERO_BARK_PAN, PANNER, DUCK_ATTACK_S, DUCK_RELEASE_S, enemyLowpassHz, enemyWet, shouldPlayEnemyBark } from './dialogue-mix.js';
const SAMPLE_URLS = {
  shotPistol: sampleShotPistol, shotRifle: sampleShotRifle, shotShotgun: sampleShotShotgun, shotSniper: sampleShotSniper,
  reloadClip: sampleReloadClip, reloadBullet: sampleReloadBullet,
  swordSwing1: sampleSwordSwing1, swordSwing2: sampleSwordSwing2, swordSwing3: sampleSwordSwing3,
  impactFlesh1: sampleImpactFlesh1, impactFlesh2: sampleImpactFlesh2,
};
const sampleBuffers = {};
let context, master, verbSend, engine, engineGain, ambience, musicGain, growlGain, musicTimer = 0, muted = false;
// Step 54 (Fable Q15): dialogue bus — built once in unlockAudio (see
// dialogue-mix.js for the levels/rules). `dlg` holds the graph handles;
// `dialogueBus` is the priority state machine; `activeVoices` tracks the
// playing BufferSources so a taunt can interrupt them.
let dlg = null;
const dialogueBus = createDialogueBus();
const activeVoices = new Map(); // id -> { source, gain }
function applyDucking() {
  if (!dlg || !context) return;
  const { musicDb, sfxDb } = dialogueBus.ducking();
  const now = context.currentTime;
  // Attack 50 ms when ducking deeper, release 400 ms when coming back —
  // setTargetAtTime's tau is per call, so pick by direction of travel.
  const tau = db => db < -0.01 ? DUCK_ATTACK_S : DUCK_RELEASE_S;
  dlg.musicDuck.gain.setTargetAtTime(dbToGain(musicDb), now, tau(musicDb));
  dlg.sfxBus.gain.setTargetAtTime(dbToGain(sfxDb), now, tau(sfxDb));
}
// Round 82 (T8): user-facing bus levels from the in-game sliders. `MASTER` is
// the tuned mix level; the sliders scale it rather than replacing it, so the
// default settings reproduce the pre-round-82 mix exactly.
const MASTER = .055;
let sfxVolume = 1, musicVolume = 1;
const masterLevel = () => (muted ? 0 : MASTER * sfxVolume);
let step = 0;

// Decode every CC0 sample once the context exists; failures leave the slot
// empty and that cue falls back to its synth.
function loadSamples() {
  for (const [key, url] of Object.entries(SAMPLE_URLS)) {
    if (sampleBuffers[key]) continue;
    fetch(url).then(r => r.arrayBuffer()).then(a => context.decodeAudioData(a)).then(b => { sampleBuffers[key] = b; }).catch(() => {});
  }
}

// Sample playback through the same master bus, with a little reverb send and a
// slight rate jitter so repeated shots don't sound identical. Returns false if
// the buffer is not loaded yet (caller falls back to the synth).
function playSample(key, level, wet = .12) {
  const buf = sampleBuffers[key];
  if (!buf || !context || context.state !== 'running' || muted) return false;
  const src = context.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = .95 + Math.random() * .1;
  const g = context.createGain();
  g.gain.value = level;
  src.connect(g).connect(dlg ? dlg.sfxBus : master); // step 54: samples run through the duckable SFX bus
  if (wet > 0) { const w = context.createGain(); w.gain.value = wet; g.connect(w).connect(verbSend); }
  src.start();
  return true;
}

export function unlockAudio() {
  if (!context) {
    context = new AudioContext();
    master = context.createGain(); master.gain.value = masterLevel(); master.connect(context.destination);
    // Step 54 (Fable Q15): dialogue bus graph (HP 100 Hz, +2 dB @ 3 kHz,
    // -18 dB 3:1 compressor, two verbs, ducking nodes) — dialogue-mix.js.
    dlg = buildDialogueGraph(context, master);
    // Procedural reverb bus: a 1.8s stereo impulse response built from
    // exponentially decaying noise — a big cold "cathedral" space for the
    // gothic night. No samples, no fetches; everything still synthesized.
    const irLen = Math.floor(context.sampleRate * 1.8);
    const ir = context.createBuffer(2, irLen, context.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
    }
    const conv = context.createConvolver(); conv.buffer = ir;
    verbSend = context.createGain();
    const verbOut = context.createGain(); verbOut.gain.value = .55;
    verbSend.connect(conv).connect(verbOut).connect(master);
    engine = context.createOscillator(); engine.type = 'sawtooth'; engineGain = context.createGain(); engineGain.gain.value = 0;
    const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 220;
    engine.connect(filter).connect(engineGain).connect(master); engine.start();
    const noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource(); source.buffer = noise; source.loop = true;
    const low = context.createBiquadFilter(); low.frequency.value = 320; ambience = context.createGain(); ambience.gain.value = .22;
    source.connect(low).connect(ambience).connect(master); source.start();
    const ambVerb = context.createGain(); ambVerb.gain.value = .4; ambience.connect(ambVerb).connect(verbSend);
    // Ambient gothic-night music bus: a slow minor drone + bell motif, driven
    // from updateAudio's scheduler (procedural, zero samples).
    musicGain = context.createGain(); musicGain.gain.value = 0; musicGain.connect(dlg.musicDuck); // step 54: music runs through the ducking node, not straight to master
    const musicVerb = context.createGain(); musicVerb.gain.value = .45; musicGain.connect(musicVerb).connect(verbSend);
    // Proximity-growl bus: one continuously-voiced instrument — a detuned saw
    // pair over a sub sine, tremolo'd by a slow LFO — created once and left
    // running at gain 0; updateAudio moves its gain with demon proximity.
    growlGain = context.createGain(); growlGain.gain.value = 0; growlGain.connect(master);
    const growlVerb = context.createGain(); growlVerb.gain.value = .35; growlGain.connect(growlVerb).connect(verbSend);
    const growlLp = context.createBiquadFilter(); growlLp.type = 'lowpass'; growlLp.frequency.value = 160; growlLp.Q.value = 2.5; growlLp.connect(growlGain);
    for (const [type, f, g] of [['sawtooth', 52, .5], ['sawtooth', 55.5, .4], ['sine', 26, .8]]) {
      const o = context.createOscillator();
      const og = context.createGain();
      o.type = type; o.frequency.value = f; og.gain.value = g;
      o.connect(og).connect(growlLp); o.start();
    }
    const lfo = context.createOscillator();
    const lfoG = context.createGain();
    lfo.type = 'sine'; lfo.frequency.value = 5.2; lfoG.gain.value = .35;
    lfo.connect(lfoG).connect(growlLp.frequency); lfo.start();
  }
  context.resume().catch(() => {});
  loadSamples();
  loadGameVoices(); // step 56: preload the 12 Dante takes (background, never throws)
}
export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(masterLevel(), context.currentTime, .05);
}
export function isMuted() { return muted; }
// Slider hooks: the SFX level scales the master bus (so it also scales the
// reverb sends), the music level scales only the score bus.
export function setSfxVolume(v) {
  sfxVolume = Math.min(1, Math.max(0, Number(v) || 0));
  if (master) master.gain.setTargetAtTime(masterLevel(), context.currentTime, .05);
}
export function setMusicVolume(v) {
  musicVolume = Math.min(1, Math.max(0, Number(v) || 0));
}

// One 8-step phrase of a slow A-minor gothic motif (A2 root, drooping bell
// melody), scheduled a step every 1.2s while playing. Step 0 also re-voices
// the drone. All tones are short envelopes on sine/triangle oscillators.
function musicStep() {
  const n = context.currentTime;
  const melody = [220, 0, 261.6, 0, 220, 0, 196, 164.8];
  const m = melody[step % 8];
  if (step % 8 === 0) { // drone: A1 + E2 fifths, long swell
    for (const [f, g] of [[55, .5], [82.4, .35]]) {
      const o = context.createOscillator();
      const og = context.createGain();
      o.type = 'sine'; o.frequency.value = f;
      og.gain.setValueAtTime(0, n); og.gain.linearRampToValueAtTime(g, n + .8); og.gain.linearRampToValueAtTime(0, n + 4.8);
      o.connect(og).connect(musicGain); o.start(n); o.stop(n + 5); o.onended = () => { o.disconnect(); og.disconnect(); };
    }
  }
  if (m) { // bell: sine + soft attack, long decay
    const o = context.createOscillator();
    const og = context.createGain();
    o.type = 'sine'; o.frequency.value = m * 2;
    og.gain.setValueAtTime(0, n); og.gain.linearRampToValueAtTime(.3, n + .02); og.gain.exponentialRampToValueAtTime(.001, n + 1.6);
    o.connect(og).connect(musicGain); o.start(n); o.stop(n + 1.7); o.onended = () => { o.disconnect(); og.disconnect(); };
  }
  step++;
}
export function updateAudio(s) {
  if (!context) return;
  // Step 54 (Fable Q15): the listener rides the player so enemy-bark
  // PannerNodes attenuate in the world. Position only — orientation stays
  // at the default (facing -Z); distance is the cue that matters here.
  if (context.listener && 'positionX' in context.listener) {
    context.listener.positionX.value = s.player.x;
    context.listener.positionY.value = 1.6;
    context.listener.positionZ.value = s.player.z;
  }
  const playing = s.phase === 'playing' && !muted;
  const driving = s.player.car >= 0 && playing;
  engineGain.gain.setTargetAtTime(driving ? .6 : 0, context.currentTime, .1);
  engine.frequency.setTargetAtTime(35 + (driving ? Math.abs(s.cars[s.player.car].speed) * 5 : 0), context.currentTime, .08);
  ambience.gain.setTargetAtTime(playing ? (s.city.weather === 'Rainy' ? .6 : .18) : 0, context.currentTime, .2);
  musicGain.gain.setTargetAtTime(playing && s.player.car < 0 ? musicVolume : 0, context.currentTime, .3);
  if (playing) { musicTimer -= 1 / 60; if (musicTimer <= 0) { musicTimer = 1.2; musicStep(); } }
  // Proximity growl: one continuously-voiced low growl (detuned saw pair over
  // a sub sine, tremolo via LFO) whose gain follows the nearest live demon's
  // distance with the same falloff law as the one-shot emitters. It sits well
  // below the gunshot/telegraph levels, and mute already gates it via `muted`.
  const near = s.enemies.reduce((m, e) => e.hp > 0 && !e.dead ? Math.min(m, Math.hypot(e.x - s.player.x, e.z - s.player.z)) : m, 1e9);
  const gAtt = near < 1e9 ? Math.max(0, 1 / (1 + near * near / 70)) - .06 : 0;
  growlGain.gain.setTargetAtTime(playing && gAtt > 0 ? Math.min(.05, gAtt * .05) : 0, context.currentTime, .25);
}
// Debug sound-cue log (5-judge #76): every cue call appends here BEFORE the
// context/mute gates, so the autotest can assert which cues fired even on a
// machine with no AudioContext. Capped to keep long sessions bounded.
export const cueLog = [];
export function sound(kind, opts = {}) {
  if (cueLog.length >= 200) cueLog.shift(); // rolling window: log the LATEST cues — a full log must not drop new cues (round 38: later-suite scenarios hit the old freeze-at-200 cap)
  cueLog.push(kind);
  if (!context || context.state !== 'running' || muted) return;
  // Distance attenuation for world-space emitters (demons): volume falls with
  // player distance, deep demons rumble louder. `opts.dist` in world units.
  let att = 1;
  if (opts.dist !== undefined) att = Math.max(.06, 1 / (1 + opts.dist * opts.dist / 90));
  const mk = (type, f0, f1, g0, dur, wet = 0) => {
    const o = context.createOscillator();
    const g = context.createGain();
    const n = context.currentTime;
    o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(f1, n + dur);
    g.gain.setValueAtTime(g0, n); g.gain.exponentialRampToValueAtTime(.001, n + dur);
    o.connect(g).connect(dlg ? dlg.sfxBus : master); // step 54: synths run through the duckable SFX bus
    if (wet > 0) { const w = context.createGain(); w.gain.value = wet; g.connect(w).connect(verbSend); }
    o.start(n); o.stop(n + dur + .02); o.onended = () => { o.disconnect(); g.disconnect(); };
  };
  const burst = (f, g0, dur, wet = 0) => { // filtered-noise transient
    const b = context.createBuffer(1, context.sampleRate * dur, context.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = context.createBufferSource(); src.buffer = b;
    const bp = context.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = .8;
    const g = context.createGain(); g.gain.value = g0;
    src.connect(bp).connect(g).connect(dlg ? dlg.sfxBus : master); // step 54: noise bursts run through the duckable SFX bus
    if (wet > 0) { const w = context.createGain(); w.gain.value = wet; g.connect(w).connect(verbSend); }
    src.start();
  };
  if (kind === 'step') { mk('triangle', 120 + Math.random() * 30, 50, .03, .09); return; }
  if (kind === 'shot') {
    // Per-weapon CC0 samples (round 67, technique 15); synth kept as fallback
    // while buffers load or if a decode failed.
    const sw = { 0: 'shotPistol', 1: 'shotRifle', 2: 'shotShotgun', 3: 'shotSniper' }[opts.weapon] || 'shotPistol';
    if (playSample(sw, .5 * att, .3)) return;
    const w = opts.weapon; // 0 pistols · 1 rifle · 2 shotgun · 3 sniper
    if (w === 1) { // Assault Rifle: tight fast crack, short bright tail
      burst(3400, .1, .035); mk('square', 1300, 300, .07, .06); mk('sine', 160, 70, .06, .14, .25); burst(700, .05, .2, .5);
      return;
    }
    if (w === 2) { // Shotgun: wide boom, heavy low thump, big room tail
      burst(1500, .17, .09); mk('square', 480, 60, .13, .2, .2); mk('sine', 90, 32, .14, .45, .5); burst(300, .12, .7, .95);
      return;
    }
    if (w === 3) { // Vantage 81: sharp sniper crack — long needle decay, deep report
      burst(5200, .14, .03); mk('sawtooth', 2200, 140, .08, .3, .35); mk('sine', 110, 34, .13, .6, .55); burst(240, .08, .9, .9);
      return;
    }
    // Layered gunshot: dry snap (crack), square body, then a low thump and a
    // long noise tail washed in reverb — the street answers the shot.
    burst(2600, .13, .05);                       // crack
    mk('square', 900, 120, .1, .12, .15);        // body
    mk('sine', 130, 48, .1, .28, .4);            // thump
    burst(420, .09, .45, .85);                   // tail in the reverb space
    return;
  }
  if (kind === 'hit') { // CC0 flesh impact (round 67); synth thud as fallback
    // Section/combat: every flesh hit also gets a dry crack + low thump
    // layered on top, so the strike reads instantly even when the sample is
    // still loading or the demon is far away — the user felt hits as
    // "only damage numbers, nothing visible/audible".
    if (playSample(Math.random() < .5 ? 'impactFlesh1' : 'impactFlesh2', .45 * att, .15)) {
      burst(3000, .11 * att, .05); mk('sine', 160, 60, .09 * att, .18, .2); return;
    }
    burst(3000, .13 * att, .05); mk('triangle', 320, 90, .1 * att, .12); mk('sine', 160, 60, .1 * att, .2, .25); return;
  }
  if (kind === 'killConfirm') { // section/combat: unmistakable kill chime + thump — kills were silent except for the boss
    mk('sine', 1318, 1318, .11 * att, .12, .2); mk('sine', 1760, 1760, .09 * att, .18, .25);
    mk('sine', 110, 40, .13 * att, .3, .4); return;
  }
  if (kind === 'incoming') { // section/combat: enemy projectile whizz — the shot that is ABOUT to land, so the player hears the threat coming
    burst(2400, .05 * att, .09, .1); mk('sine', 1400, 700, .04 * att, .12); return;
  }
  if (kind === 'impactStone') { // round 80 T6: dry chipped-stone crack
    burst(2100, .07 * att, .05, .5); mk('triangle', 420, 180, .05 * att, .15); return;
  }
  if (kind === 'impactMetal') { // round 80 T6: bright ring + slap — metal pings
    mk('sine', 2650, 1900, .12 * att, .2); mk('square', 1350, 800, .04 * att, .12); burst(3800, .04 * att, .03, .5); return;
  }
  if (kind === 'impactWood') { // round 80 T6: dull knock, low thud — wood does not ring
    burst(900, .06 * att, .05, .6); mk('triangle', 210, 110, .06 * att, .2); return;
  }

  if (kind === 'swordSwing') { // round 67: CC0 whoosh; synth fallback
    if (playSample('swordSwing' + (1 + (Math.random() * 3 | 0)), .35, .25)) return;
    mk('sawtooth', 700, 160, .05, .2, .3); return;
  }
  if (kind === 'reload' || kind === 'reloadClip') { // round 67: CC0 magazine click; synth fallback
    if (playSample('reloadClip', .35, .1)) return;
    mk('square', 1800, 900, .04, .05); return;
  }
  if (kind === 'reloadBullet') { // round 67: CC0 chamber click; synth fallback
    if (playSample('reloadBullet', .35, .1)) return;
    mk('square', 2400, 1200, .035, .04); return;
  }
  if (kind === 'demonDeath') {
    // Deeper, longer death: sub-bass slump under a detuned two-voice growl,
    // all dissolving into a reverberant noise burst. Attenuated by distance.
    // Section/combat: a mid "collapse" layer so the kill reads at range too.
    mk('sine', 92, 26, .18 * att, .95, .5);
    mk('sawtooth', 155, 34, .11 * att, .85, .6);
    mk('sawtooth', 116, 25, .09 * att, .85, .6);
    mk('sawtooth', 220, 55, .06 * att, .5, .4);
    burst(320, .11 * att, .55, .7);
    return;
  }
  if (kind === 'telegraph') { // section/combat: louder two-tone rising warning + shimmer — the old .06 sine was inaudible under gunfire
    mk('sine', 520, 780, .12 * att, .18, .3); mk('sine', 780, 1170, .09 * att, .2, .35); burst(5200, .03 * att, .15, .3); return;
  }
  if (kind === 'dash') { mk('sawtooth', 500, 140, .06, .18); return; } // round 39 T3: falling whoosh
  if (kind === 'dodge') { mk('sine', 880, 440, .08, .14); return; } // i-frame phase: descending shimmer
  if (kind === 'waveStart') { mk('sine', 110, 220, .1, .8, .5); mk('triangle', 440, 440, .06, .9, .5); return; } // low horn + bell
  if (kind === 'trigger') { mk('sawtooth', 120, 700, .12, .45, .3); burst(900, .1, .3, .4); return; } // rising power surge
  if (kind === 'explosion') { mk('sawtooth', 95, 30, .08, .25, .5); return; }
  if (kind === 'clank') { mk('square', 1400, 800, .05 * att, .07); return; } // round 41 T3: steel shield ping
  if (kind === 'heartbeat') { mk('sine', 55, 38, .09, .3, .25); return; } // step 40: the final Devil Trigger window's pulse — one low thump per second under 15 s
  if (kind === 'bossRoar') {
    // Round 35 T1b: the demon lord's intro roar — a deep sub drop under two
    // detuned saw growls and a long reverberant noise swell.
    mk('sine', 70, 22, .2, 1.6, .6);
    mk('sawtooth', 98, 30, .12, 1.4, .7);
    mk('sawtooth', 74, 26, .1, 1.4, .7);
    burst(180, .14, 1.2, .9);
    return;
  }
  // default: original generic blip
  mk('triangle', 480, 30, .08, .25);
}

// ---- Step 54 (Fable Q15): dialogue bus playback ----
// playDialogue({ type, id, buffer, boss, dist, dx, dz })
//   type: 'taunt' | 'heroBark' | 'enemy' (enemy = bark or grunt).
//   id: stable line id — drives the 30 s no-repeat rule.
//   buffer: decoded AudioBuffer of the voice line (ElevenLabs take). No
//     buffer yet: the line is dropped with reason 'no-buffer' — the bus
//     never synthesises a fake voice, and no line files ship in the tree;
//     the coordinator wires buffers when the 95.0+ takes land.
//   boss: true routes a taunt's reverb to the 2.0 s long verb.
//   dist/dx/dz: enemy distance / listener-relative offset for the PannerNode.
// Returns { decision: 'play' } or { decision: 'drop', reason } — the same
// shape the probe asserts against the state machine in dialogue-mix.js.
export function playDialogue(opts = {}) {
  const { type, id, buffer } = opts;
  if (!context || context.state !== 'running' || muted || !dlg) return { decision: 'drop', reason: 'no-context' };
  if (!buffer) return { decision: 'drop', reason: 'no-buffer' };
  const dist = opts.dist ?? 0;
  if (type === 'enemy' && !shouldPlayEnemyBark(dist)) return { decision: 'drop', reason: 'too-far' };
  const now = context.currentTime;
  const req = dialogueBus.requestLine({ type, id: id || type, now });
  if (req.decision !== 'play') return req;
  // A taunt cancels barks: fade + stop whatever it interrupted.
  for (const oldId of req.interrupted) {
    const v = activeVoices.get(oldId);
    if (v) { v.gain.gain.setTargetAtTime(0, now, 0.02); try { v.source.stop(now + 0.1); } catch { /* already stopped */ } }
    activeVoices.delete(oldId);
  }
  const lineId = id || type;
  const src = context.createBufferSource();
  src.buffer = buffer;
  const lineGain = context.createGain();
  let wet = TAUNT_WET, verbIn = dlg.verbIn;
  if (type === 'taunt') {
    lineGain.gain.value = TAUNT_GAIN;
    if (opts.boss) { verbIn = dlg.verbLongIn; } // boss taunt: 1.8-2.2 s decay
  } else if (type === 'heroBark') {
    lineGain.gain.value = HERO_BARK_GAIN;
    wet = HERO_BARK_WET;
    const pan = context.createStereoPanner(); pan.pan.value = HERO_BARK_PAN;
    src.connect(lineGain); lineGain.connect(pan); pan.connect(dlg.busIn);
  } else { // enemy: 3D, pre-falloff level, distance low-pass + wet
    lineGain.gain.value = ENEMY_BARK_GAIN;
    wet = enemyWet(dist);
    const lp = context.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = enemyLowpassHz(dist);
    const pan3d = context.createPanner();
    pan3d.distanceModel = PANNER.distanceModel; pan3d.refDistance = PANNER.refDistance;
    pan3d.maxDistance = PANNER.maxDistance; pan3d.rolloffFactor = PANNER.rolloffFactor;
    pan3d.positionX.value = opts.dx ?? 0; pan3d.positionY.value = 0; pan3d.positionZ.value = opts.dz ?? -dist;
    src.connect(lineGain); lineGain.connect(lp); lp.connect(pan3d); pan3d.connect(dlg.busIn);
  }
  if (type !== 'heroBark' && type !== 'enemy') src.connect(lineGain); // taunt: straight 2D centred
  if (type === 'taunt') lineGain.connect(dlg.busIn); // heroBark goes via StereoPanner, enemy via low-pass + PannerNode — never double-connect
  if (wet > 0) { const send = context.createGain(); send.gain.value = wet; lineGain.connect(send); send.connect(verbIn); }
  src.onended = () => {
    activeVoices.delete(lineId);
    dialogueBus.lineEnded(lineId);
    applyDucking();
  };
  activeVoices.set(lineId, { source: src, gain: lineGain });
  if (cueLog.length >= 200) cueLog.shift();
  cueLog.push(`dialogue:${type}`);
  cueLog.push(`dialogue-line:${lineId}`); // step 56: per-line evidence for the playback probe (the generic entry above is untouched)
  src.start();
  applyDucking();
  return { decision: 'play', interrupted: req.interrupted };
}
// Boss-intro gate: while true, no barks play (taunts are dropped too —
// the intro owns the bus). The coordinator sets this from the boss-intro
// timer in main.js at merge time.
export function setDialogueBossIntro(active) { dialogueBus.setBossIntro(active); applyDucking(); }
// Step 56 — game voice lines: the 12 Dante takes in game-voices/.
// Same load-once pattern as loadSamples(): fetch + decode once the context
// exists; a missing/undecodable file stays null, so playDialogue drops it
// with 'no-buffer' and the line degrades to subtitles-only — never an
// error, never a synthesised voice. Slugs are the line codes (p1..o3).
export const GAME_VOICE_SLUGS = ['p1', 'p2', 'p3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'o1', 'o2', 'o3'];
const voiceBuffers = new Map(); // slug -> AudioBuffer | null (null = missing/failed)
let voiceLoadStarted = false;
export function loadGameVoices() {
  if (voiceLoadStarted || !context) return;
  voiceLoadStarted = true;
  for (const slug of GAME_VOICE_SLUGS) {
    fetch(`game-voices/${slug}-norm.mp3`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then(ab => context.decodeAudioData(ab))
      .then(buf => voiceBuffers.set(slug, buf))
      .catch(() => voiceBuffers.set(slug, null));
  }
}
export function gameVoicesState() {
  const out = {};
  for (const slug of GAME_VOICE_SLUGS) out[slug] = voiceBuffers.has(slug) ? (voiceBuffers.get(slug) ? 'ready' : 'missing') : 'pending';
  return out;
}
export function playGameVoice(slug, type, opts = {}) {
  const buf = voiceBuffers.get(slug);
  if (!buf) return { decision: 'drop', reason: 'no-buffer' };
  return playDialogue({ type, id: slug, buffer: buf, boss: opts.boss, dist: opts.dist, dx: opts.dx, dz: opts.dz });
}
export function dialogueBusState() {
  return { counts: dialogueBus.activeCounts(), ducking: dialogueBus.ducking(), bossIntro: dialogueBus.isBossIntro() };
}
