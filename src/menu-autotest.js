// 5-judge #77 menu chrome: mode switching, End Round confirm (#53), dialogs
// and resume, driven through the game's own DOM handlers.
import * as M from './model.js';
import { makeKey } from './test-harness.js';

export function testMenu(api, report) {
  const { state: s, start, sync, tick } = api;
  const $ = id => document.getElementById(id);
  const key = makeKey(sync);
  const realConfirm = window.confirm;
  try {
    start(); sync();
    key('Escape'); sync();
    // #53: dismissing the End Round confirm must keep the paused round alive.
    window.confirm = () => false;
    $('btn-home').click(); sync();
    const cancelKeeps = s.phase === M.PHASE.PAUSED && !$('paused').hidden;
    // #53: confirming it returns to the main menu through toMenu().
    window.confirm = () => true;
    $('btn-home').click(); sync();
    report(`End Round & Main Menu: cancel keeps the round=${cancelKeeps} confirm goes menu=${s.phase === M.PHASE.MENU && !$('start').hidden}`, cancelKeeps && s.phase === M.PHASE.MENU && !$('start').hidden);
    // #77 mode picker: both buttons flip state.mode and aria-pressed.
    $('mode-waves').click(); sync();
    const wavesOn = s.mode === 'waves' && $('mode-waves').getAttribute('aria-pressed') === 'true' && $('mode-royale').getAttribute('aria-pressed') === 'false';
    $('mode-royale').click(); sync();
    report(`Mode picker: waves=${wavesOn} royale restored=${s.mode === 'royale' && $('mode-royale').getAttribute('aria-pressed') === 'true'}`, wavesOn && s.mode === 'royale' && $('mode-royale').getAttribute('aria-pressed') === 'true');
    // #77 dialog chrome: credits open/close from the menu.
    $('credits-open').click(); sync();
    const creditsOpen = $('credits').open;
    document.querySelector('#credits [data-close]').click(); sync();
    report(`Credits dialog opens and closes=${creditsOpen && !$('credits').open}`, creditsOpen && !$('credits').open);
    // #77 resume: a fresh round pauses with Esc and resumes from the button.
    start(); sync(); key('Escape'); sync();
    const paused2 = s.phase === M.PHASE.PAUSED && !$('paused').hidden;
    $('btn-resume').click(); sync();
    report(`Pause then Resume Hunt returns to play=${paused2 && s.phase === M.PHASE.PLAYING}`, paused2 && s.phase === M.PHASE.PLAYING);
    // 5-judge #40: the PRODUCTION pause path (window blur with the autotest
    // flag off, not the testing exemption) must freeze the world — no sim
    // time, no zone shrink, no HP/armor drift while paused.
    api.setTesting(false);
    window.dispatchEvent(new Event('blur')); sync();
    const pz = s.zone, ph = s.player.hp, par = s.player.armor, pt = s.time;
    for (let i = 0; i < 120; i++) tick(1 / 60);
    sync();
    const frozen = s.phase === M.PHASE.PAUSED && !$('paused').hidden && s.time === pt && s.zone === pz && s.player.hp === ph && s.player.armor === par;
    api.setTesting(true);
    $('btn-resume').click(); sync();
    report(`Production pause-on-blur freezes the world over 120 ticks (time/zone/hp/armor unchanged, resume=${s.phase === M.PHASE.PLAYING})`, frozen && s.phase === M.PHASE.PLAYING);
  } finally {
    window.confirm = realConfirm;
    start(); sync();
  }
}
