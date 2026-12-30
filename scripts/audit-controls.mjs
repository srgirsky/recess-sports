// A layout box can be in the right place while Phaser listens half a button
// away. Mount the real game controls on a quiet scene and drive browser input
// through their visible faces. Check the selected command AND that the tap did
// not reach the scene's swing/throw listener. Use no real player's save.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { host: '127.0.0.1', port: 5297 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--disable-webgl'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + 'classic/');
  await page.waitForFunction(() => window.__game?.scene.isActive('Schoolyard'), null, { timeout: 60000 });
  await page.evaluate(async () => {
    const { makeCardStack } = await import('/src/scenes/ui/EdgeCards.ts');
    const { ROSTER } = await import('/src/data/characters.ts');
    const { HUD } = await import('/src/config.ts');
    const s = __game.scene.getScene('Schoolyard');
    const game = __game.scene.getScene('Game');
    // A stationary fixture uses the live Phaser input plugin. Only replace
    // dependencies unrelated to picking a control, e.g. opening the bullpen.
    s.children.removeAll(true);
    s.time.removeAllEvents();
    s.tweens.killAll();
    s.input.removeAllListeners();
    s.input.on('pointerdown', () => window.stray++);
    const seat = { plan: {}, pitcher: ROSTER[0], fatigue: { stamina: 0 }, juice: { value: 100 } };
    Object.assign(s, {
      features: { fatigue: true, juice: true }, pinUI: o => o, localHumanBats: () => true,
      fieldingSeat: () => seat, deviceSeat: () => seat, refreshJuiceMeter: () => {},
      showReliefPicker: () => { s.relief = true; }, stealChips: [], runners: new Map([[1, s.add.container()]]),
    });
    for (const fn of ['showSpendChips', 'showPowerButton', 'showStealChips', 'showReliefButton']) {
      s[fn] = game[fn].bind(s);
    }
    const names = ['FAST', 'SLOW', 'CURVE', 'SCREW'];
    const stack = makeCardStack(s, {
      cards: names.map(id => ({ id, label: id, icon: '⚾' })),
      onSelect: id => { s.selected = id; }, pin: o => o,
    });
    window.prepare = key => {
      window.stray = 0;
      s.armedPower = s.armedTurbo = s.rallyCapOn = s.armedGlove = s.relief = false;
      s.selected = undefined;
      seat.juice.value = 100;
      s.localHumanBats = () => !['glove', 'relief'].includes(key);
      s.showStealChips();
      s.showSpendChips();
      s.powerBtn?.destroy();
      s.reliefBtn?.destroy();
      if (s.localHumanBats()) s.showPowerButton();
      else s.showReliefButton();
      stack.setSelected('');
      const { X, TOP_Y, W, H, GAP } = HUD.CARDS;
      const i = names.indexOf(key);
      if (i !== -1) return [X, TOP_Y + i * GAP, W, H];
      const button = {
        power: s.powerBtn, steal: s.stealChips[0], relief: s.reliefBtn,
        turbo: s.spendChips.list[0], glove: s.spendChips.list[0], rally: s.spendChips.list[1],
      }[key];
      return [button.x, button.y, button.width, button.height];
    };
    window.picked = () => [
      s.selected, s.armedPower && 'power', s.armedTurbo && 'turbo', s.rallyCapOn && 'rally',
      s.armedGlove && 'glove', s.relief && 'relief', s.armedSteal && 'steal', window.stray && 'stray',
    ].filter(Boolean);
  });

  let count = 0;
  for (const touch of [false, true]) {
    if (touch) await page.setViewportSize({ width: 740, height: 390 });
    for (const key of ['FAST', 'SLOW', 'CURVE', 'SCREW', 'steal', 'power', 'turbo', 'rally', 'glove', 'relief']) {
      for (const [dx, dy] of [[0, 0], [-0.41, -0.29], [0.41, -0.29], [-0.41, 0.29], [0.41, 0.29]]) {
        const [x, y, w, h] = await page.evaluate(k => window.prepare(k), key);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const box = await page.locator('#game canvas').boundingBox();
        const px = box.x + (x + w * dx) * box.width / 960;
        const py = box.y + (y + h * dy) * box.height / 640;
        if (touch) await page.touchscreen.tap(px, py);
        else await page.mouse.click(px, py);
        const actual = await page.evaluate(() => window.picked());
        assert.deepEqual(actual, [key], `${touch ? 'touch' : 'mouse'} ${key} (${dx}, ${dy}) received ${JSON.stringify(actual)}`);
        count++;
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(`${count} Classic mouse and touch probes passed.`);
} finally {
  await browser?.close();
  await server.close();
}
