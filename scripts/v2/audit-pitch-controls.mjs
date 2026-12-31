// Exercise real DOM hits and the running game. Reading a rectangle alone
// misses overlays, clicks that leak through to the field and input handlers
// that change the highlight without changing the pitch that will be thrown.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5383 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Real pointer events, fixed game clock. Slow machines must never run out
  // of mound time just because we tested many different spots on a card.
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  const path = 'v2/?play=1&seed=audit&break=1&log=1&features=all&proxy=1&stories=0';
  await page.goto(server.resolvedUrls.local[0] + path, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: '* { transition: none !important; animation: none !important }' });
  await page.waitForFunction(() => window.__spike?.scoreboard?.() && document.querySelector('.pitch-picker'),
    null, { polling: 100, timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  const reachMound = () => page.evaluate(() => {
    const game = window.__spike;
    for (let i = 0; i < 30000; i++) {
      const frame = game.devStepFixedClock(1);
      if (frame?.phase === 'windup' && frame.half === 'bottom' && !game.deliveryStarted) {
        game.devPaint(1);
        return;
      }
    }
    throw Error('Never got to choose a pitch');
  });
  await reachMound();
  const normal = '.pitch-picker.is-open .pitch-card:not([hidden]):not(.pitch-card--special):not(.pitch-card--pickoff)';
  const kinds = await page.locator(normal).evaluateAll(cards => cards.map(c => c.dataset.kind));
  assert.equal(kinds.length, 4);
  const card = kind => '.pitch-card[data-kind="' + kind + '"]';
  let count = 0;
  for (const mode of ['mouse', 'touch']) {
    const press = async (selector, part = 'middle') => {
      const [x, y] = await page.evaluate(([selector, part]) => {
        const button = document.querySelector(selector);
        const face = ['icon', 'name'].includes(part) ? button.querySelector('.pitch-card__' + part) : button;
        const box = face.getBoundingClientRect();
        const x = Math.round(part === 'left' ? box.left + 5 : part === 'right' ? box.right - 5 : box.x + box.width / 2);
        const y = Math.round(part === 'top' ? box.top + 5 : part === 'bottom' ? box.bottom - 5 : box.y + box.height / 2);
        if (!button.contains(document.elementFromPoint(x, y))) throw Error(selector + ' is covered at ' + part);
        return [x, y];
      }, [selector, part]);
      if (mode === 'mouse') await page.mouse.click(x, y);
      else await page.touchscreen.tap(x, y);
    };
    for (const paused of [true, false]) {
      await press('.btn--pause');
      assert.equal(await page.evaluate(() => __spike.paused), paused);
    }
    const start = kinds.indexOf(await page.evaluate(() => __spike.pitchKind));
    assert.ok(start >= 0);
    for (const part of ['icon', 'name', 'left', 'right', 'top', 'bottom']) {
      for (let i = 1; i <= kinds.length; i++) {
        const kind = kinds[(start + i) % kinds.length];
        await press(card(kind), part);
        const state = await page.evaluate(() => [__spike.pitchKind, __spike.deliveryStarted]);
        assert.deepEqual(state, [kind, false], [mode, kind, part].join(' '));
        count++;
      }
    }
    const locked = '.pitch-card--special.is-broke:not([hidden])';
    if (await page.locator(locked).count()) {
      await press(locked);
      assert.deepEqual(await page.evaluate(() => [__spike.pitchKind, __spike.deliveryStarted]), [kinds[start], false]);
    }
    const next = kinds[(start + 1) % kinds.length];
    await press(card(next), 'left');
    const picked = await page.evaluate(() => {
      __spike.devPaint(1);
      return document.querySelector('.pitch-card.is-picked').dataset.kind;
    });
    assert.equal(picked, next);
    await press('#stage');
    assert.deepEqual(await page.evaluate(() => [__spike.deliveryStarted, __spike.inputs.pitch?.kind]), [true, next]);
    const delivered = await page.evaluate(() => {
      for (let i = 0; i < 180; i++) {
        if (__spike.devStepFixedClock(1).phase === 'pitch') {
          __spike.devPaint(1);
          return !document.querySelector('.pitch-picker.is-open');
        }
      }
      return false;
    });
    assert.ok(delivered, 'The pitch should launch and close the picker');
    await reachMound();
  }
  const idle = await page.evaluate(() => {
    for (let i = 0; i < 600; i++) {
      __spike.devStepFixedClock(1);
      if (__spike.deliveryStarted) return __spike.windupElapsed;
    }
  });
  assert.ok(idle >= 8 && idle < 8.02, 'The idle pitcher should throw at eight seconds');
  // Exercise both states of the real menu on short and tall screens. In the
  // old grid the very same pointer coordinate switched from Fast to Pick Off.
  for (const [width, height] of [[880, 480], [740, 320], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const tray = document.querySelector('.pitch-picker');
      tray.classList.add('is-open');
      tray.classList.remove('has-specials');
      for (const b of tray.querySelectorAll('.pitch-card--pickoff,.pitch-card--special')) b.hidden = true;
    });
    const hit = await page.evaluate(() => {
      const tray = document.querySelector('.pitch-picker');
      const fast = tray.querySelector('[data-kind="fastball"]');
      const { x, y, width, height } = fast.getBoundingClientRect();
      const pickoff = tray.querySelector('.pitch-card--pickoff');
      pickoff.hidden = false;
      const r = pickoff.getBoundingClientRect();
      return [fast.contains(document.elementFromPoint(x + width/2, y + height/2)),
        pickoff.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2))];
    });
    assert.deepEqual(hit, [true, true], 'Fast should stay put when Pick Off appears at ' + width + '×' + height);
  }
  assert.deepEqual(errors, []);
  console.log(count + ' 3D pitch selections passed, including pause, delivery and timeout checks.');
} finally {
  await browser?.close();
  await server.close();
}
