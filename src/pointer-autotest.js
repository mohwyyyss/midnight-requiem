import { damage } from './model.js';
import { openLog, write, wait, PLAYING } from './test-harness.js';

export async function testRestartPointer({ state }) {
  const log = openLog();
  const waitFor = predicate => new Promise((resolve, reject) => {
    const deadline = performance.now() + 45000;
    const poll = () => {
      if (predicate()) resolve();
      else if (performance.now() > deadline) reject(new Error('Real pointer interaction timed out'));
      else requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
  let events = [];
  const record = event => {
    const button = event.target.closest?.('#btn-restart');
    if (button) {
      const rect = button.getBoundingClientRect();
      events.push({ type: event.type, trusted: event.isTrusted, inside: event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom });
    }
  };
  for (const type of ['pointerdown', 'pointerup', 'click']) document.addEventListener(type, record, true);
  try {
    write(log, 'POINTER: ready — start with the mouse');
    await waitFor(() => state.phase === PLAYING());
    for (let round = 1; round <= 2; round++) {
      await waitFor(() => state.player.ammo <= 23);
      await wait(500);
      damage(state, 1000);
      await waitFor(() => !document.getElementById('game-over').hidden);
      events = [];
      write(log, `POINTER: death ${round} · pointer lock ${document.pointerLockElement ? 'active' : 'released'}`);
      await waitFor(() => state.phase === PLAYING());
      await waitFor(() => state.time > .05 && document.getElementById('game-over').hidden);
      const sequence = events.map(event => event.type).join(',');
      if (sequence !== 'pointerdown,pointerup,click' || !events.every(event => event.trusted && event.inside)) throw new Error('Real mouse event did not reach the button');
      if (state.player.hp !== 100 || state.player.ammo !== 24 || state.wave !== 1 || state.enemies.length !== 4 || state.kills !== 0 || !document.getElementById('health-text').textContent.includes('100')) throw new Error('New round or HUD was not reset');
      write(log, `POINTER: new round ${round} · pointerdown/pointerup/click · trusted=true`);
    }
    write(log, 'POINTER: 2/2 PASS'); log.dataset.result = 'pass';
  } catch (error) {
    write(log, `POINTER: FAIL · ${error.message}`); log.dataset.result = 'fail'; console.error(error);
  } finally {
    for (const type of ['pointerdown', 'pointerup', 'click']) document.removeEventListener(type, record, true);
  }
}
