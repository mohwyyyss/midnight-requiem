import * as M from './model.js';
import { openLog, write, makeChecker, wait, makeAdvance, makeUntil, makeKey, makeAim, PLAYING } from './test-harness.js';

export async function runAutotest(api) {
  const { state: s, start, sync, shoot, camera, hero, enemyViews, tick } = api;
  const log = openLog();
  const checker = makeChecker(log); const { check } = checker;
  const advance = makeAdvance(api);
  const until = makeUntil(api);
  const key = makeKey(sync);
  const aim = makeAim(api);
  write(log, 'DANTE · integration-fixed-step-4');
  try {
    start();
    // #39 mocap fallback coverage rides on the round-start check (core count
    // stays 15): every actor must run the mocap driver — a retarget failure
    // now degrades to procedural with a console warning (src/characters.js),
    // and this keeps that from being silent.
    // Step 38: Tripo actors are unrigged — they animate via animateTripo
    // (bob/lean/death), not the mocap driver — so they satisfy the
    // "every actor animates" half of this check by kind, not by mocap.
    const mocapLive = !!hero.mocap && [...enemyViews.values()].every(a => !!a.mocap || a.isTripo);
    check('Round start: Dante, demons and third-person view', s.phase === PLAYING() && s.wave === 1 && s.camera === 'TPP' && hero.root.visible && hero.guns.length === 2 && hero.blade.visible && enemyViews.size === 4 && [...enemyViews.values()].every(a => a.demon) && mocapLive);
    check('Wave 1 real and displayed count: 4', s.enemies.length === M.waveEnemyCount(1) && document.getElementById('wave').textContent.includes('4 demons'));
    const hp = s.player.hp, armor = s.player.armor;
    const first = s.enemies[0], before = { x: first.x, z: first.z }, t0 = s.time;
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
    await until(() => s.time - t0 >= .4);
    const slowDistance = M.distance(first, before), expectedSlow = first.speed * .3 * (s.time - t0);
    check('Reaction grace, slow motion and test continues without window focus', s.grace > 0 && s.player.hp === hp && s.player.armor === armor && Math.abs(slowDistance - expectedSlow) < .001);
    check('Enemies spawn in view and at a safe distance', s.enemies.every(e => M.distance(e, s.player) > 25 && e.z < s.player.z));
    await until(() => s.grace === 0);
    const pos = { x: first.x, z: first.z }, time = s.time;
    await until(() => s.time - time >= .2);
    check('Grace ends and normal speed returns', s.wave === 1 && s.grace === 0 && Math.abs(M.distance(first, pos) - first.speed * (s.time - time)) < .001 && !document.getElementById('wave').textContent.includes('grace'));
    aim(first); const health = first.hp, ammo = s.player.ammo; const shot = shoot();
    check('Shooting damages the enemy and consumes ammo', first.hp < health && s.player.ammo === ammo - 1);
    const target = s.enemies.find(e => e.hp > 0);
    target.x = s.player.x - Math.sin(s.player.yaw) * 2;
    target.z = s.player.z - Math.cos(s.player.yaw) * 2;
    sync(); key('KeyF');
    const swordOK = target.hp <= 0 && s.player.melee > 0 && s.style > 0;
    for (let frame = 0; s.wave < 2 && frame < 3600; frame++) {
      const e = s.enemies.find(e => e.hp > 0);
      if (e && !s.player.cooldown) { aim(e); shoot(); if (!s.player.ammo) key('KeyR'); }
      tick(1 / 60);
      if (frame % 30 === 0) { sync(); await wait(0); }
    }
    check('Sword kill, style rank and entry into wave 2', swordOK && s.wave === 2 && s.kills === 4 && M.rank(s.style) !== 'D');
    shoot(); key('KeyR'); await until(() => s.player.reload === 0);
    check('Reload with R', s.player.ammo === s.player.maxAmmo);
    key('Escape'); const pausedTime = s.time; advance(.2);
    check('Esc pauses the game clock', s.phase === M.PHASE.PAUSED && s.time === pausedTime && !document.getElementById('paused').hidden);
    document.getElementById('paused-guide').click(); sync();
    const guideOpen = document.getElementById('guide').open;
    document.querySelector('#guide [data-close]').click(); sync();
    check("Pause-screen Guide button opens Hunter's Guide", guideOpen && !document.getElementById('guide').open && s.phase === M.PHASE.PAUSED && !document.getElementById('paused').hidden);
    key('Escape'); key('KeyV'); sync(); const fpp = s.camera === 'FPP' && !hero.root.visible; key('KeyV');
    const earned = s.player.energy; key('KeyQ');
    api.keys.add('KeyW'); const old = { x: s.player.x, z: s.player.z }; advance(.15); api.keys.delete('KeyW');
    api.joy.x = 1; const touchStart = { x: s.player.x, z: s.player.z }; advance(.15); api.joy.x = 0;
    check('Resume, camera, Devil Trigger and movement input', s.phase === PLAYING() && fpp && s.camera === 'TPP' && earned === 100 && s.player.trigger > 0 && M.distance(s.player, old) > 0 && M.distance(s.player, touchStart) > 0);
    M.damage(s, 1000); sync();
    check('Defeat screen shows', s.phase === M.PHASE.LOST && !document.getElementById('game-over').hidden);
    document.getElementById('btn-menu').click(); sync();
    check('Game-over Main Menu button returns to the menu', s.phase === M.PHASE.MENU && document.getElementById('game-over').hidden && !document.getElementById('start').hidden);
    document.getElementById('btn-restart').click(); sync();
    let restarted = true;
    for (let round = 0; round < 5; round++) {
      if (round) {
        s.player.ads = s.player.crouch = true; s.player.energy = 100;
        s.camera = 'FPP'; s.wanted = 5; s.zone = 20; s.score = 900;
        s.city.props[0].hp = 0; s.city.civilians[0].hp = 0;
        s.cars[0].x = 40; s.player.unlocked = [0, 1, 2];
        key('KeyF'); shoot(); advance(.02);
        M.damage(s, 1000); advance(.02);
      }
      await wait(600);
      document.getElementById('btn-restart').click(); sync();
      const diag = { fov: camera.fov, phase: s.phase, hp: s.player.hp, armor: s.player.armor, enemies: s.enemies.length, cam: s.camera, kills: s.kills, score: s.score, energy: s.player.energy, ads: s.player.ads, crouch: s.player.crouch, wanted: s.wanted, zone: s.zone, prop0: s.city.props[0].hp, civ0: s.city.civilians[0].hp, carX: s.cars[0].x, unlocked: s.player.unlocked.length, over: document.getElementById('game-over').hidden, particles: api.particles.every(p => p.life === 0 && !p.mesh.visible), propsVis: api.city.props.every((mesh, i) => mesh.visible === (s.city.props[i].hp > 0)), civVis: api.city.civilians.every(a => a.root.visible) };
      restarted &&= api.particles.every(p => p.life === 0 && !p.mesh.visible) && camera.fov === 70 && api.city.props.every((mesh, i) => mesh.visible === (s.city.props[i].hp > 0)) && api.city.civilians.every(a => a.root.visible);
      advance(.1);
      restarted &&= s.phase === PLAYING() && s.wave === 1 && s.player.hp === 100 && s.player.armor === 40 && s.enemies.length === 4 && s.camera === 'TPP' && s.kills === 0 && s.score === 0 && s.player.energy === 0 && !s.player.ads && !s.player.crouch && s.wanted === 0 && s.zone > 71 && s.city.props[0].hp === 40 && s.city.civilians[0].hp === 60 && s.cars[0].x === -3.5 && s.player.unlocked.length === 1 && document.getElementById('game-over').hidden;
      write(log, `Death and retry cycle: ${round + 1}/5 ${restarted ? 'PASS' : 'FAIL'}`);
    }
    check('Retry fully resets across five deaths in a row', restarted);
    document.dispatchEvent(new Event('pointerlockchange')); sync();
    const lockPaused = s.phase === M.PHASE.PAUSED && !document.getElementById('paused').hidden && document.getElementById('paused').textContent.includes('Click to resume');
    document.getElementById('btn-resume').click(); sync();
    check('Pointer-lock loss auto-pauses with click-to-resume', lockPaused && s.phase === PLAYING());
    const extras = [];
    const { testCity } = await import('./city-autotest.js');
    testCity(api, (name, ok) => { extras.push(Boolean(ok)); write(log, `${ok ? '[CITY PASS]' : '[CITY FAIL]'} ${name}`); });
    const menu = [];
    const { testMenu } = await import('./menu-autotest.js');
    testMenu(api, (name, ok) => { menu.push(Boolean(ok)); write(log, `${ok ? '[MENU PASS]' : '[MENU FAIL]'} ${name}`); });
    write(log, `MENU: ${menu.filter(Boolean).length}/${menu.length} PASS`);
    const combat = [];
    const { testCombat } = await import('./combat-autotest.js');
    testCombat(api, (name, ok) => { combat.push(Boolean(ok)); write(log, `${ok ? '[COMBAT PASS]' : '[COMBAT FAIL]'} ${name}`); });
    if(!combat.every(Boolean))throw new Error('Combat test failed');
    write(log, `COMBAT: ${combat.filter(Boolean).length}/${combat.length} PASS`);
    key('Escape');
    write(log, 'Watching for late output…');
    let completedLog = log.textContent, stable = true;
    for (let second = 1; second <= 6; second++) {
      await wait(1000);
      stable = stable && log.textContent === completedLog;
      write(log, `Output watch: ${second}/6`);
      completedLog = log.textContent;
    }
    const passed = checker.results.filter(Boolean).length;
    const ok = checker.results.length === 15 && passed === 15 && extras.every(Boolean) && menu.every(Boolean) && combat.every(Boolean) && stable;
    write(log, `CITY: ${extras.filter(Boolean).length}/${extras.length} PASS`);
    write(log, `${passed}/15 PASS`); write(log, ok ? 'AUTOTEST: PASS' : 'AUTOTEST: FAIL');
    log.dataset.result = ok ? 'pass' : 'fail';
  } catch (error) { write(log, `[FAIL] ${error.message}`); write(log, 'AUTOTEST: FAIL'); log.dataset.result = 'fail'; console.error(error); }
}
