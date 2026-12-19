import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { retargetClip } from 'three/addons/utils/SkeletonUtils.js';
import libraryData from '../assets/mocap/library.json';

// Real motion-captured animation, from the Quaternius Universal Animation
// Library (CC0): 46 human mocap clips on the Rigify "DEF-*" rig. Clips are
// retargeted once onto the Quaternius character rig (pelvis / spine_01 /
// upperarm_l ...) and driven through an AnimationMixer per character.

// target bone name -> source DEF-* bone name (SkeletonUtils.getBoneName is
// called with the TARGET bone and looks up options.names[bone.name]).
// Step 33 correction: the RAW glTF JSON has dotted Rigify names
// (DEF-spine.001, DEF-shoulder.L), but GLTFLoader.createUniqueName runs every
// node name through PropertyBinding.sanitizeNodeName, which strips the
// reserved characters [] . : / — so at RUNTIME both the library DEF bones
// and the character bones are DOT-LESS (DEF-spine001, DEF-shoulderL,
// ShoulderL ...). The no-dot map below is the correct runtime map; the
// dotted variant was tried and broke the load (no bone ever matched).
const BONE_MAP = {
  pelvis: 'DEF-hips',
  spine_01: 'DEF-spine001',
  spine_02: 'DEF-spine002',
  spine_03: 'DEF-spine003',
  neck_01: 'DEF-neck',
  Head: 'DEF-head',
  clavicle_l: 'DEF-shoulderL',
  clavicle_r: 'DEF-shoulderR',
  upperarm_l: 'DEF-upper_armL',
  upperarm_r: 'DEF-upper_armR',
  lowerarm_l: 'DEF-forearmL',
  lowerarm_r: 'DEF-forearmR',
  hand_l: 'DEF-handL',
  hand_r: 'DEF-handR',
  thigh_l: 'DEF-thighL',
  thigh_r: 'DEF-thighR',
  calf_l: 'DEF-shinL',
  calf_r: 'DEF-shinR',
  foot_l: 'DEF-footL',
  foot_r: 'DEF-footR',
  ball_l: 'DEF-toeL',
  ball_r: 'DEF-toeR',
  thumb_01_l: 'DEF-thumb01L', thumb_01_r: 'DEF-thumb01R',
  thumb_02_l: 'DEF-thumb02L', thumb_02_r: 'DEF-thumb02R',
  thumb_03_l: 'DEF-thumb03L', thumb_03_r: 'DEF-thumb03R',
  index_01_l: 'DEF-f_index01L', index_01_r: 'DEF-f_index01R',
  index_02_l: 'DEF-f_index02L', index_02_r: 'DEF-f_index02R',
  index_03_l: 'DEF-f_index03L', index_03_r: 'DEF-f_index03R',
  middle_01_l: 'DEF-f_middle01L', middle_01_r: 'DEF-f_middle01R',
  middle_02_l: 'DEF-f_middle02L', middle_02_r: 'DEF-f_middle02R',
  middle_03_l: 'DEF-f_middle03L', middle_03_r: 'DEF-f_middle03R',
  ring_01_l: 'DEF-f_ring01L', ring_01_r: 'DEF-f_ring01R',
  ring_02_l: 'DEF-f_ring02L', ring_02_r: 'DEF-f_ring02R',
  ring_03_l: 'DEF-f_ring03L', ring_03_r: 'DEF-f_ring03R',
  pinky_01_l: 'DEF-f_pinky01L', pinky_01_r: 'DEF-f_pinky01R',
  pinky_02_l: 'DEF-f_pinky02L', pinky_02_r: 'DEF-f_pinky02R',
  pinky_03_l: 'DEF-f_pinky03L', pinky_03_r: 'DEF-f_pinky03R',
};
const HIP = 'DEF-hips';

// Clip roles. `locomotion` clips are crossfaded by speed (idle/walk/jog/
// sprint); `upper` clips loop as an aim overlay; `oneShot`s play once and
// (except death) return control to locomotion when they finish.
export const CLIPS = {
  idle: { name: 'Idle_Loop', locomotion: 0 },
  walk: { name: 'Walk_Formal_Loop', locomotion: .5 },
  jog: { name: 'Jog_Fwd_Loop', locomotion: .75 },
  sprint: { name: 'Sprint_Loop', locomotion: 1 },
  pistolIdle: { name: 'Pistol_Idle_Loop', upper: 1 },
  pistolAim: { name: 'Pistol_Aim_Neutral', upper: 1 },
  shoot: { name: 'Pistol_Shoot', oneShot: 1 },
  reload: { name: 'Pistol_Reload', oneShot: 1 },
  windup: { name: 'Sword_Attack', oneShot: 1 }, // demon claw swipe: overhead slash beats the humanoid punch
  sword: { name: 'Sword_Attack', oneShot: 1 },
  hit: { name: 'Hit_Chest', oneShot: 1 },
  death: { name: 'Death01', oneShot: 1, hold: 1 },
};

let library, libraryPromise;
// Step 45: cache the in-flight promise — loadTripo() pre-warms the rigged
// clips in parallel with loadCharacters(), and two concurrent callers must
// share one parse of the 3.76 MB library instead of parsing it twice.
export async function loadMocapLibrary() {
  if (library) return library;
  if (!libraryPromise) libraryPromise = new GLTFLoader().parseAsync(JSON.stringify(libraryData), '');
  library = await libraryPromise;
  return library;
}

export function retargetClips(targetMesh, { scale = 1 } = {}) {
  if (!library) throw new Error('Mocap library not loaded: call loadMocapLibrary() first');
  // Step 33: the library's animatable rig is the full Rigify DEF skeleton
  // (root + 53 DEF bones under the Rig node). The old code took the skeleton
  // of the first skinned mesh — a 5-joint skin (root, DEF-hips, DEF-spine
  // .001/.002/.003) — so every arm/leg/head track failed to bind and the
  // clips carried only the pelvis. Retarget from the full Rig skeleton.
  let rig = null;
  library.scene.traverse(o => { if (o.name === 'Rig' && !rig) rig = o; });
  if (!rig) throw new Error('Mocap library has no Rig node');
  const fullBones = [];
  rig.traverse(o => { if (o.isBone) fullBones.push(o); });
  rig.skeleton = new T.Skeleton(fullBones);
  const sourceSkeleton = rig.skeleton;
  // Step 33: SkeletonUtils.retarget() calls skeleton.pose(), which restores
  // bone world matrices from the inverse-bind-matrices. The Quaternius GLBs
  // ship IBMs in MESH space (their skinned mesh nodes carry a -90° X / 100x
  // transform), so pose() restores every bone rotated +90° X and the retarget
  // bakes that error into every clip (the hero's ~80° forward pitch). This
  // function only ever runs on a throwaway BAKE clone (see characters.js) —
  // never on a live model, whose IBMs are correct for GPU skinning — so
  // correct the inverses here from the node-graph bind worlds first.
  // CRITICAL: Skeleton.clone() SHARES the boneInverses array (and the
  // Matrix4 objects) with the template — mutating the entries in place
  // corrupts the template and every live clone (the demon's skinning and
  // bounding box collapsed: measured 0.023 m, auto-scale 89x, bones at
  // y=59-150). Replace the array on the BAKE skeleton with fresh matrices
  // instead; the template's array is never touched.
  let top = targetMesh;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  const tsk = targetMesh.skeleton;
  tsk.boneInverses = tsk.bones.map(b => new T.Matrix4().copy(b.matrixWorld).invert());
  const clips = {};
  for (const [key, def] of Object.entries(CLIPS)) {
    const clip = T.AnimationClip.findByName(library.animations, def.name);
    if (!clip) throw new Error(`Mocap clip missing from library: ${def.name}`);
    const retargeted = retargetClip(targetMesh, sourceSkeleton, clip, {
      hip: HIP, scale, fps: 30,
      names: BONE_MAP,
      useFirstFramePosition: false,
    });
    // The library animates a top-level 'root' node that retargets onto our
    // 'root' bone — which carries the armature's -90° X rotation. Drop those
    // tracks (track names look like ".bones[root].quaternion") or every pose
    // tips over.
    // Drop the pelvis position track: hip translation is rig-specific (the
    // source hips rest ~0.9 units up, ours at 0.546 + root rotation), and
    // keeping the source values shoves the pelvis through the ceiling. The
    // quaternion tracks carry the whole walk; each rig keeps its own rest
    // height, so feet stay planted by construction.
    retargeted.tracks = retargeted.tracks.filter(t => !/\.bones\[pelvis\]\.position/.test(t.name));
    // Upper-body overlay clips (pistolIdle/pistolAim) must not animate the
    // pelvis or legs — the mixer sums all playing actions, so full-body
    // overlays would blend the legs of two clips into a squat.
    if (def.upper) {
      retargeted.tracks = retargeted.tracks.filter(t => {
        const b = t.name.match(/\.bones\[(.+?)\]/)?.[1] || '';
        return !/^(pelvis|thigh_|calf_|foot_|ball_)/.test(b);
      });
    }
    retargeted.tracks = retargeted.tracks.filter(t => !/\.bones\[root\]\./.test(t.name) && !/^root\./.test(t.name));
    clips[key] = retargeted;
  }
  // Step 57 (Fable verdict 3): ONE sideways-walk clip — the forward walk
  // with left/right limb tracks swapped, so the opposite leg leads. The
  // walk is left-right symmetric over a full cycle, so the mirror is a
  // half-cycle phase twin of the same gait: no new mocap, no new rig.
  // Only limb bones swap (every bone whose name ends _l/_r — thigh, calf,
  // foot, ball, arms, hands, fingers, clavicles); pelvis/spine/neck/head
  // are midline and stay. The pelvis position track was already dropped
  // above, so the mirror carries no hip translation.
  const mirrorBone = b => b.endsWith('_l') ? b.slice(0, -2) + '_r' : b.endsWith('_r') ? b.slice(0, -2) + '_l' : b;
  if (clips.walk) {
    const mirrored = clips.walk.clone();
    mirrored.name = clips.walk.name + '_Strafe';
    for (const t of mirrored.tracks) {
      const m = t.name.match(/\.bones\[([^\]]+)\]/);
      if (m && /_[lr]$/.test(m[1])) t.name = t.name.replace(/\.bones\[([^\]]+)\]/, (_, b) => `.bones[${mirrorBone(b)}]`);
    }
    clips.walkStrafe = mirrored;
  }
  return clips;
}

// Per-character mocap driver with the same `animate(time, moving, aim,
// shooting, melee, hurt, dead, moveDot)` contract as the procedural
// animator, so world.js `pose()` can drive either backend.
export function makeMocapDriver(model, { demon = false, civilian = false, fade } = {}, clips) {
  const armed = !demon && !civilian;
  // Bind to the SkinnedMesh, not the group: bone tracks ('.bones[x].quaternion')
  // resolve against the mixer root, and only the SkinnedMesh carries a skeleton —
  // a group root logs 'Can not bind to bones' for every track on every actor.
  let bindRoot = model;
  model.traverse(o => { if (o.isSkinnedMesh && bindRoot === model) bindRoot = o; });
  const mixer = new T.AnimationMixer(bindRoot);
  const actions = {};
  for (const [key, clip] of Object.entries(clips)) {
    const a = mixer.clipAction(clip);
    const def = CLIPS[key];
    // walkStrafe is a derived clip (Step 57, retargetClips above), not a
    // library entry — it has no CLIPS row but is a looping locomotion clip.
    if ((def && (def.locomotion !== undefined || def.upper)) || key === 'walkStrafe') a.setLoop(T.LoopRepeat, Infinity);
    actions[key] = a;
  }
  // locomotion: all five play, weights crossfade
  for (const key of ['idle', 'walk', 'walkStrafe', 'jog', 'sprint']) {
    const a = actions[key]; if (!a) continue;
    a.setEffectiveWeight(key === 'idle' ? 1 : 0);
    a.play();
  }
  // upper-body aim overlay only matters for the armed hero
  if (armed) for (const key of ['pistolIdle', 'pistolAim']) {
    actions[key].setEffectiveWeight(key === 'pistolIdle' ? 1 : 0);
    actions[key].play();
  }
  const state = { loco: 'idle', upper: 'pistolIdle', oneShot: null, oneShotLoco: false, strafe: false, dir: 1, rate: 1 };
  // Step 52 (Fable Q3): locomotion crossfade length — 0.22 s shared default;
  // the imp passes 0.15 (Fable's 0.12–0.18 s walk blend). The shared FADE is
  // NOT changed globally: Dante + procedural demons keep 0.22.
  const FADE = fade ?? .22;
  // Step 57 (Fable verdict 3): locomotion targets for the current tier +
  // strafe flag. The walk tier resolves to the forward clip or the mirrored
  // sideways clip; every other tier is unchanged.
  const LOCO_KEYS = ['idle', 'walk', 'walkStrafe', 'jog', 'sprint'];
  function locoTargets() {
    return {
      idle: state.loco === 'idle' ? 1 : 0,
      walk: state.loco === 'walk' && !state.strafe ? 1 : 0,
      walkStrafe: state.loco === 'walk' && state.strafe ? 1 : 0,
      jog: state.loco === 'jog' ? 1 : 0,
      sprint: state.loco === 'sprint' ? 1 : 0,
    };
  }

  function setLoco(name, strafe = false) {
    const s = !!strafe && !!actions.walkStrafe;
    if (state.loco === name && state.strafe === s) return;
    state.loco = name; state.strafe = s;
    const targets = locoTargets();
    for (const key of LOCO_KEYS) {
      const a = actions[key]; if (!a) continue;
      // crossfade weights over FADE seconds
      a.weight = a.getEffectiveWeight();
      a._from = a.weight;
      a._to = targets[key];
      a._fade = FADE;
      a._fadeT = 0;
    }
  }
  // Step 57: the walk tier plays forward or in reverse. Reversal is the
  // 180° turn for backward movement — no backward clip: the feet step
  // backward instead of moonwalking forward while the body retreats. The
  // flip is continuous (the action reverses from its current time), so
  // there is no phase pop at the direction change. Applies to every
  // locomotion tier, so a sprinting retreat steps backward too.
  function applyWalkDir() {
    for (const key of ['walk', 'walkStrafe', 'jog', 'sprint']) {
      const a = actions[key]; if (a) a.timeScale = state.rate * state.dir;
    }
  }
  function stepFades(dt) {
    for (const key of ['idle', 'walk', 'walkStrafe', 'jog', 'sprint', 'pistolIdle', 'pistolAim']) {
      const a = actions[key];
      if (!a || a._fade === undefined) continue;
      a._fadeT += dt;
      const t = Math.min(1, a._fadeT / a._fade);
      const e = t * t * (3 - 2 * t); // smoothstep easing
      a.setEffectiveWeight(a._from + (a._to - a._from) * e);
      if (t >= 1) delete a._fade;
    }
  }
  function setUpper(name) {
    if (state.upper === name || !armed) return;
    for (const key of ['pistolIdle', 'pistolAim']) {
      const a = actions[key];
      a._from = a.getEffectiveWeight();
      a._to = key === name ? 1 : 0;
      a._fade = FADE;
      a._fadeT = 0;
    }
    state.upper = name;
  }
  function playOneShot(key) {
    const a = actions[key];
    if (!a || state.oneShot) return false;
    a.reset(); a.timeScale = 1;    a.setEffectiveWeight(1);
    a.setLoop(T.LoopOnce, 1);
    a.clampWhenFinished = !!CLIPS[key].hold;
    a.play();
    state.oneShot = key;
    // the one-shot owns the whole body: silence locomotion + aim overlay
    for (const k of ['idle', 'walk', 'walkStrafe', 'jog', 'sprint', 'pistolIdle', 'pistolAim']) {
      const o = actions[k];
      if (!o) continue;
      o._from = o.getEffectiveWeight();
      o._to = 0;
      o._fade = .06;
      o._fadeT = 0;
    }
    return true;
  }

  // Force a one-shot from outside the per-frame driver — used for the demon
  // attack telegraph: the windup clip must fit the model's 0.5s windup window
  // exactly, so `fit` rescales timeScale (playOneShot resets it to 1).
  function trigger(key, fit = 0) {
    if (state.oneShot === 'death') return false; // never interrupt a death
    if (state.oneShot === key && actions[key]?.isRunning()) return true;
    state.oneShot = null; // windup outranks a lingering hit/shoot reaction
    const ok = playOneShot(key);
    if (ok && fit > 0) {
      const d = actions[key].getClip().duration;
      if (d > 0) actions[key].timeScale = d / fit;
    }
    return ok;
  }

  return {
    mixer, actions, trigger,
    // mirrors the procedural signature; returns true when a one-shot is active
    // Step 57: moveDot (+1 forward, -1 backward, 0 sideways, default 1) picks
    // the strafe clip and the backward reversal. Demons and callers that do
    // not pass it keep the forward walk — they face their travel direction.
    animate(time, moving, aim, shooting, melee, hurt = 0, dead = 0, moveDot = 1) {
      if (dead > 0) {
        if (state.oneShot !== 'death') {
          state.oneShot = null;
          playOneShot('death');
        }
      } else {
        // one-shots end themselves; release when the action finished
        if (state.oneShot && !actions[state.oneShot].isRunning()) {
          state.oneShot = null;
          // hand the body back: re-fade locomotion + aim in
          const targets = locoTargets();
          for (const k of LOCO_KEYS) {
            const o = actions[k]; if (!o) continue;
            o._from = o.getEffectiveWeight();
            o._to = targets[k];
            o._fade = .2;
            o._fadeT = 0;
          }
          if (armed) for (const k of ['pistolIdle', 'pistolAim']) {
            const o = actions[k];
            o._from = o.getEffectiveWeight();
            o._to = k === state.upper ? 1 : 0;
            o._fade = .2;
            o._fadeT = 0;
          }
        }
        if (!state.oneShot) {
          const s = Math.min(1, Math.max(0, moving));
          // Step 57 (Fable verdict 3): moveDot is the velocity's component
          // along the aim facing (+1 forward, -1 backward, 0 sideways).
          // |moveDot| < .45 is a strafe (mirrored walk clip);
          // moveDot < -.45 is backward (walk tier plays in reverse).
          const strafe = s > .08 && Math.abs(moveDot) < .45;
          const back = s > .08 && moveDot < -.45;
          setLoco(s > .82 ? 'sprint' : s > .45 ? 'jog' : s > .08 ? 'walk' : 'idle', strafe);
          const dir = back ? -1 : 1;
          if (dir !== state.dir) { state.dir = dir; applyWalkDir(); }
          setUpper(aim > 0 ? 'pistolAim' : 'pistolIdle');
          if (melee > 0 && !state.oneShot) playOneShot('sword');
          else if (hurt > 0 && !state.oneShot) playOneShot('hit');
          else if (shooting > 0 && !state.oneShot) playOneShot('shoot');
          else if (shooting > 0 && state.oneShot === 'shoot' && !actions.shoot.isRunning()) playOneShot('shoot');
        }
      }
      stepFades(0); // fades are advanced in update(dt)
    },
    update(dt) {
      mixer.update(dt);
      stepFades(dt);
    },
    // Match locomotion playback rate to ground speed so feet don't slide:
    // k=1 at the clip's natural stride, higher when moving faster.
    // Step 57: the rate rides on top of the walk direction (reversed while
    // moving backward) — setRate never silently un-reverses a retreat.
    setRate(k = 1) {
      const v = Math.max(.4, Math.min(2.2, k));
      state.rate = v;
      applyWalkDir();
    },
    get oneShot() { return state.oneShot; },
    get loco() { return state.loco; },
    get strafe() { return state.strafe; },
    get back() { return state.dir < 0; },
    get busy() { return state.oneShot !== null; },
  };
}
