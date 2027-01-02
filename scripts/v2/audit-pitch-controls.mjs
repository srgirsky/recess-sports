// Exercise real DOM hits and the running game. Reading a rectangle alone
// misses overlays, clicks that leak through to the field and input handlers
// that change the highlight without changing the pitch that will be thrown.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5383, hmr: false, watch: null } });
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
      if (frame?.phase === 'windup' && frame.half === 'bottom' && game.onTheMound && !game.deliveryStarted) {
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
        if (part === 'icon') {
          const preview = await page.evaluate(() => {
            const g = __spike;
            g.devPaint(1);
            return {
              finish: g.spreadGuide.position.x,
              dx: g.spreadGuide.position.x - g.spotMarker.position.x,
              dy: g.spreadGuide.position.y - g.spotMarker.position.y,
              visible: g.spreadGuide.visible && g.spreadGuide.scale.x > 0,
              target: g.breakTarget?.visible,
              hint: g.controlHintEl.textContent,
            };
          });
          const side = kind === 'curve' ? -1 : kind === 'screwball' ? 1 : 0;
          assert.ok(preview.visible && Math.abs(preview.dy) < 0.01, 'Pitch spread must follow aim height');
          if (side) {
            assert.ok(Math.abs(preview.finish) < .01, 'Picking a bending pitch should suggest a center finish');
            assert.ok(preview.dx * side > 0.8, mode + ' ' + kind + ' must show its lateral break');
            assert.match(preview.hint, side < 0 ? /LEFT/ : /RIGHT/);
          } else assert.equal(preview.dx, 0, kind + ' must stay centred');
          assert.equal(!!preview.target, !!side, 'Only breaking pitches need a counter-aim target');
          if (side && mode === 'touch') {
            await page.setViewportSize({ width: 390, height: 844 });
            const open = await page.evaluate(() => {
              const g = __spike;
              g.onResize();
              g.devPaint(1);
              const p = g.breakTarget.getWorldPosition(g.camera.position.clone()).project(g.camera);
              const tap = document.elementFromPoint((1 + p.x) * innerWidth / 2, (1 - p.y) * innerHeight / 2);
              return tap === g.canvas && Math.abs(g.breakTarget.position.x +
                g.spreadGuide.position.x - g.spotMarker.position.x) < 1e-6;
            });
            assert.ok(open, 'The suggested tap must reach the field and compensate for break in portrait');
            await page.setViewportSize({ width: 844, height: 390 });
            await page.evaluate(() => { __spike.onResize(); __spike.devPaint(1); });
          }
        }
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
  // Even a full previous call must leave eight usable seconds to choose.
  const reviewClock = await page.evaluate(() => {
    const g = __spike;
    g.callouts.show({ kind: 'strike', label: 'STRIKE', detail: 'NO SWING' });
    const start = g.windupElapsed;
    g.devStepFixedClock(60);
    g.devPaint(1);
    return [g.callouts.visible, g.windupElapsed - start, g.controlHintEl.textContent];
  });
  assert.deepEqual(reviewClock.slice(0, 2), [true, 0], 'The pitching clock ran under a call');
  assert.doesNotMatch(reviewClock[2], /⏱/);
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
  // Freeze an actual loose ball. The camera and all throw buttons must
  // stay still while the player chooses. Grass alone is never a dive.
  await page.setViewportSize({ width: 880, height: 480 });
  const grounder = async () => {
    await page.goto(server.resolvedUrls.local[0] + 'v2/?play=1&seed=yard-playtest&proxy=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__spike?.frame, null, { polling: 100, timeout: 60000 });
    await page.evaluate(() => {
      const g = __spike;
      g.devPaint(1);
      for (let i = 0; i < 30000; i++) {
        const f = g.devStepFixedClock(1);
        if (f?.phase !== 'live' || !f.play || g.liveControl !== 'field' ||
            f.play.elapsedSec < 0.2 || f.play.heldBy !== null || f.play.throw || f.play.trace.leftPark) continue;
        g.devPaint(1);
        if (document.querySelector('.field-throws:not([hidden])') && document.querySelector('.field-landing:not([hidden])')) return;
      }
      throw new Error('No fieldable ball in the 3D control replay');
    });
  };
  // The old control test stopped at earlyThrow on a frozen loose ball.
  // A person waiting to see possession lost the buttons in 450 ms.
  // Choose second deliberately here. Letting the CPU play gives first.
  const second = page.locator('.field-throws button').nth(1);
  const hint = page.locator('.control-hint');
  for (const when of ['after pickup', 'during chase', 'automatic']) {
    await grounder();
    if (when === 'after pickup') {
      await page.evaluate(() => {
        const g = __spike;
        for (let i = 0; i < 120; i++) {
          const play = g.devStepFixedClock(1)?.play;
          if (play?.heldBy == null) continue;
          const pickup = play.elapsedSec;
          g.devStepFixedClock(42); // 700 ms after possession
          g.devPaint(1);
          if (g.frame.play?.elapsedSec !== pickup) throw Error('The race ran during the throw decision');
          return;
        }
        throw Error('No pickup on the first grounder');
      });
      assert.ok(await second.isEnabled());
      assert.match(await hint.innerText(), /TAP A BASE.*AUTO/);
      const box = await second.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    } else if (when === 'during chase') {
      const box = await second.boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    }
    if (when !== 'automatic') {
      await page.evaluate(() => { __spike.devStepFixedClock(1); __spike.devPaint(1); });
      assert.equal(await second.getAttribute('aria-pressed'), 'true');
      assert.match(await hint.innerText(), /2ND/);
    }
    const flight = await page.evaluate(() => {
      const g = __spike;
      for (let i = 1; i <= 180; i++) {
        const play = g.devStepFixedClock(1)?.play;
        if (!play) break;
        if (play.throw) {
          g.devPaint(1);
          return { base: play.throw.target.base, ticks: i };
        }
      }
      throw Error('Throw never left the glove');
    });
    assert.equal(flight.base, when === 'automatic' ? 1 : 2, when);
    if (when !== 'automatic') assert.ok(flight.ticks < 75, 'Manual choice must skip the remaining wait');
    assert.match(await hint.innerText(), flight.base === 2 ? /2ND/ : /1ST/);
    assert.equal(await page.locator('.field-throws button[aria-pressed="true"]').innerText(), flight.base === 2 ? '2ND' : '1ST');
    const receipt = await page.evaluate(async () => {
      const { basePos } = await import('/src/v2/sim/field.ts');
      const { reachFt } = await import('/src/v2/sim/athletes.ts');
      const g = __spike;
      const { target, from, releasedAtSec, arrivesAtSec } = g.frame.play.throw;
      const bag = basePos(target.base);
      // A correct catch used to pass with the on-screen ball frozen at
      // release. Check the real mesh and its visible marker mid-flight.
      const marker = () => {
        const box = document.querySelector('.field-ball').getBoundingClientRect();
        if (!box.width || !box.height) throw Error('Missing throw marker');
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const start = marker();
      const mid = (releasedAtSec + arrivesAtSec) / 2;
      let seen = false;
      for (let i = 0; i < 120; i++) {
        const play = g.devStepFixedClock(1)?.play;
        if (!play || play.elapsedSec < arrivesAtSec && !play.throw) break;
        if (play.throw) {
          if (!seen && play.elapsedSec >= mid) {
            g.devPaint(1);
            const at = g.refs.ball.position;
            const f = (play.elapsedSec - releasedAtSec) / (arrivesAtSec - releasedAtSec);
            const expectedX = from.x + (bag.x - from.x) * f;
            const expectedZ = from.z + (bag.z - from.z) * f;
            if (Math.hypot(at.x - expectedX, at.z - expectedZ) > 0.01) throw Error('Ball missed its mid-flight position');
            const now = marker();
            if (Math.hypot(start.x - now.x, start.y - now.y) < 2) throw Error('Throw marker stayed at release');
            seen = true;
          }
          continue;
        }
        if (!seen) throw Error('No mid-flight paint');
        // A throw to an uncovered bag lands on the dirt. Check the actual
        // location and recovery as well as a clean catch on a covered bag.
        const at = play.heldBy === null ? play.ball.p : play.fielders[play.heldBy].p;
        const distance = Math.hypot(at.x - bag.x, at.z - bag.z);
        if (play.heldBy !== null) return { caught: true, onTarget: distance <= reachFt() };
        if (play.ballPhase !== 'atRest' || distance > 0.01) break;
        for (let j = 0; j < 120; j++) {
          const next = g.devStepFixedClock(1)?.play;
          if (!next) break;
          if (next.heldBy !== null) return { caught: false, onTarget: true };
        }
        break;
      }
      throw Error('Throw ended without a catch or a pickup at its destination');
    });
    assert.ok(receipt.onTarget, 'Ball reached the bag ' + when);
    if (flight.base === 1) assert.ok(receipt.caught, 'First baseman caught the automatic throw');
  }
  console.log('3D throws on pickup, after a reaction delay and on timeout reached the selected bags.');
  await grounder();
  const positions = () => page.locator('.field-throws button').evaluateAll(nodes => nodes.map(n => {
    const r = n.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }));
  const targets = await positions();
  assert.equal(targets.length, 4);
  assert.ok(await page.locator('.field-player:visible').innerText(), 'Identify the fielder under control');
  // A registered pointer alone is invisible. The ring must follow a drag
  // immediately, including before the fielder's own reaction time elapses.
  await page.mouse.move(440, 245);
  await page.mouse.down();
  for (const [x, y] of [[538, 201], [325, 206]]) {
    await page.mouse.move(x, y);
    const destination = await page.locator('.field-steer').boundingBox();
    assert.ok(destination && Math.abs(destination.x + destination.width / 2 - x) < 1 &&
      Math.abs(destination.y + destination.height / 2 - y) < 1, 'Show the steer destination beneath the pointer');
  }
  assert.ok(await page.locator('.field-steer-path').isVisible(), 'Connect the active kid to the drag target');
  await page.evaluate(() => __spike.devPaint(1));
  assert.match(await page.locator('.control-hint').innerText(), /LIFT FOR AUTO CHASE/);
  assert.ok(await page.locator('.field-landing').isVisible(), 'Keep the ball marker during steering');
  await page.mouse.up();
  assert.ok(await page.locator('.field-steer').isHidden(), 'Release must restore automatic pursuit');
  await page.evaluate(() => __spike.devPaint(1));
  assert.match(await page.locator('.control-hint').innerText(), /DRAG ON FIELD/);
  const camera = () => page.evaluate(() => __spike.camera.matrixWorld.toArray());
  const before = await camera();
  for (const [i, target] of targets.entries()) {
    await page.touchscreen.tap(...target);
    assert.equal(await page.evaluate(() => __spike.earlyThrow), i + 1, 'Touch should select the requested base');
  }
  await page.touchscreen.tap(670, 110);
  assert.ok(!await page.evaluate(() => __spike.inputs.dive), 'An off-target tap must not trigger a dive');
  await page.evaluate(() => __spike.devPaint(3));
  assert.deepEqual(await positions(), targets);
  assert.deepEqual(await camera(), before, 'Fielding camera changed during the decision');
  const dive = await page.locator('.field-dive').boundingBox();
  assert.ok(dive);
  await page.mouse.click(dive.x + dive.width / 2, dive.y + dive.height / 2);
  assert.ok(await page.evaluate(() => __spike.inputs.dive), 'The dedicated dive button should work');
  console.log('3D fielding, landing marker, fixed throw controls and Dive passed.');
  // A wrong-way drag should cost a catch. Once the loose ball stops,
  // the same press must eventually yield to the chase, even with jitter.
  await page.evaluate(() => {
    const g = __spike;
    for (let i = 0; i < 30000; i++) {
      const f = g.devStepFixedClock(1);
      if (f?.phase !== 'live' || g.liveControl !== 'field' || !f.play || f.play.elapsedSec < 0.1 ||
          f.play.heldBy !== null || f.play.throw || f.play.trace.leftPark || f.play.trace.settle.x < 80) continue;
      g.devPaint(1);
      return;
    }
    throw new Error('No ball deep in right for the wrong-way drag');
  });
  await page.mouse.move(440, 245);
  await page.mouse.down();
  await page.mouse.move(225, 126);
  assert.ok(await page.locator('.field-steer').isVisible());
  await page.evaluate(() => {
    const g = __spike;
    for (let i = 0; i < 1200; i++) {
      const f = g.devStepFixedClock(1);
      if (f?.phase !== 'live' || !f.play || f.play.heldBy !== null) break;
      if (f.play.ballPhase === 'atRest' && f.play.drag?.expired) {
        g.devPaint(1);
        return;
      }
    }
    throw new Error('Wrong-way drag never yielded control after the loose ball stopped');
  });
  assert.match(await page.locator('.control-hint').innerText(), /AUTO CHASE.*LIFT/);
  await page.mouse.move(226, 126);
  assert.ok(await page.locator('.field-steer').isHidden(), 'Tremor reactivated the expired press');
  await page.mouse.up();
  await page.evaluate(() => __spike.devStepFixedClock(1));
  await page.mouse.move(440, 245);
  await page.mouse.down();
  await page.mouse.move(510, 155);
  assert.ok(await page.locator('.field-steer').isVisible(), 'A fresh drag should steer again');
  await page.mouse.up();
  console.log('3D wrong-way drag, automatic recovery and fresh steering passed.');
  // Identical pitch, opposing steal results. Before the fix the call and
  // reaction fired at pitch close, with Guri barely a third of the way.
  await page.goto(server.resolvedUrls.local[0] + 'v2/?play=1&seed=steal-21&proxy=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__spike?.frame, null, { polling: 100, timeout: 60000 });
  for (const tap of [false, true]) {
    await page.evaluate(async tap => {
      const g = window.__spike;
      if (tap) await g.newGame('steal-21');
      window.steals = [];
      if (!tap) g.onSimEvent(e => { if (e.t === 'steal') window.steals.push(e.safe); });
      for (let i = 0; i < 70000; i++) {
        const f = g.devStepFixedClock(1);
        if (f?.phase === 'pitch' && f.half === 'bottom' && f.steal && g.pitchElapsed >= 0.4) {
          g.devPaint(1);
          return;
        }
      }
      throw Error('Missing steal attempt');
    }, tap);
    assert.match(await page.locator('.control-hint.steal-alert').innerText(), /STEALING! TAP TO THROW/);
    const target = await page.locator('.throw-chip').boundingBox();
    assert.ok(target && target.width >= 44 && target.height >= 44);
    if (tap) await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    const calls = await page.evaluate(() => {
      const g = window.__spike;
      g.devStepFixedClock(90);
      const early = window.steals.length;
      g.devStepFixedClock(300);
      return { early, results: window.steals };
    });
    assert.deepEqual(calls, { early: 0, results: [!tap] }, 'Call the steal only at the tag or bag');
  }
  console.log('3D steal, throw-down and call timing passed.');
  // In the middle of the transition to the next batter the same tap
  // must still land on Steal when Bunt joins the column.
  const stealSpot = () => page.locator('.steal-chip').evaluate(b => {
    const box = b.getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2].map(Math.round);
  });
  await page.evaluate(async () => {
    const g = window.__spike;
    g.setControlMode('watch');
    await g.newGame('a');
    for (let i = 0; i < 70000; i++) {
      const f = g.devStepFixedClock(1);
      if (f?.phase === 'between' && f.half === 'top' && f.outs < 3 && f.bases[0] && !f.bases[1]) {
        g.setControlMode('both');
        g.devPaint(1);
        return;
      }
    }
    throw Error('No runner on first');
  });
  const beforeBunt = await stealSpot();
  await page.evaluate(() => {
    const g = window.__spike;
    for (let i = 0; i < 900 && g.frame.phase === 'between'; i++) g.devStepFixedClock(1);
    g.devPaint(1);
  });
  assert.ok(await page.locator('.bunt-chip').isVisible());
  assert.deepEqual(await stealSpot(), beforeBunt, 'Keep Steal still when Bunt appears');
  await page.mouse.click(...beforeBunt);
  await page.evaluate(() => __spike.devPaint(1));
  assert.equal(await page.locator('.steal-chip').getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('.control-hint').innerText(), /STEAL 2ND/);
  await page.touchscreen.tap(...beforeBunt);
  await page.evaluate(() => __spike.devPaint(1));
  assert.equal(await page.locator('.steal-chip').getAttribute('aria-pressed'), 'false');
  assert.deepEqual(errors, []);
  console.log(count + ' 3D pitch selections passed, including pause, delivery and timeout checks.');
} finally {
  await browser?.close();
  await server.close();
}
