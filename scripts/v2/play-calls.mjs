// ---------------------------------------------------------------------------
// The desktop playtest. A completed game used to pass while a throw stayed
// frozen at release, a pickoff went to an empty bag and a held mouse button
// shifted a swing. Exercise the real input handlers and painted scene on
// either side of the decision. No changed game state or predicted verdicts.
// Reproduce a failure with npm run smoke:plays and inspect the named frames.
// ---------------------------------------------------------------------------
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = resolve(process.argv[2] ?? '.smoke/plays');
mkdirSync(out, { recursive: true });
const report = [];
const errors = [];
const server = await createServer({ server: { host: '127.0.0.1', port: 5187, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
    window.cancelAnimationFrame = () => {};
  });
  await page.goto('http://127.0.0.1:5187/v2/?play=1&seed=smoke', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__spike?.scoreboard(), null, { polling: 100, timeout: 60000 });
  const shot = async (name, data) => {
    report.push({ name, ...data });
    console.log(name, data);
    await page.screenshot({ path: join(out, name + '.png') });
  };

  // One mouse press, six ticks held, then release. Neither the release
  // nor the next game phase gets a second action.
  const at = await page.evaluate(() => {
    const g = window.__spike;
    for (let n = 0; n < 10000; n++) {
      if (g.devStepFixedClock(1)?.phase !== 'pitch') continue;
      g.devPaint(10);
      return g.pitchElapsed;
    }
    throw Error('No pitch to hit');
  });
  await page.mouse.move(660, 400);
  await page.mouse.down();
  const swing = await page.evaluate(() => {
    const g = window.__spike;
    const pressed = g.inputs.swing?.atSec;
    g.devPaint(6);
    return { pressed, held: g.inputs.swing?.atSec };
  });
  await page.mouse.up();
  assert.deepEqual(swing, { pressed: at, held: at });
  assert.equal(await page.evaluate(() => window.__spike.inputs.swing?.atSec), at);
  await shot('mouse-down', swing);

  // Press just before the crossing and hold through it. The game should
  // resolve immediately on crossing, with no extra wait for another swing.
  const near = await page.evaluate(async () => {
    const g = window.__spike;
    await g.newGame('smoke');
    for (let n = 0; n < 10000; n++) {
      const f = g.devStepFixedClock(1);
      if (f?.phase !== 'pitch') continue;
      g.devStepFixedClock(Math.ceil(f.pitch.travelSec * 60) - 2);
      g.devPaint(1);
      const ball = g.refs.ball;
      const aim = ball.getWorldPosition(ball.position.clone()).project(g.camera);
      return { x: (1 + aim.x) * innerWidth / 2, y: (1 - aim.y) * innerHeight / 2,
        error: g.pitchElapsed - f.pitch.travelSec };
    }
    throw Error('No pitch at the plate');
  });
  assert(near.error < 0 && near.error >= -1 / 60);
  await page.mouse.move(near.x, near.y);
  await page.mouse.down();
  const phase = await page.evaluate(() => {
    const g = window.__spike;
    g.devPaint(1);
    return g.scoreboard().phase;
  });
  await page.mouse.up();
  await shot('contact', { ...near, phase });
  assert.equal(phase, 'live');

  // A take crosses the plate before the late window closes. Space must
  // still swing at that point, even though the ball has passed the zone.
  const late = await page.evaluate(async () => {
    const g = window.__spike;
    await g.newGame('smoke');
    for (let n = 0; n < 10000; n++) {
      const f = g.devStepFixedClock(1);
      if (f?.phase !== 'pitch') continue;
      g.devStepFixedClock(Math.ceil(f.pitch.travelSec * 60) + 1);
      g.devPaint(1);
      return { z: g.refs.ball.position.z, elapsed: g.pitchElapsed, travel: f.pitch.travelSec };
    }
    throw Error('No pitch for late swing');
  });
  await shot('past-plate', late);
  assert(late.z < 0 && late.elapsed > late.travel);
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => window.__spike.inputs.swing?.atSec), late.elapsed);

  const flight = await page.evaluate(async () => {
    const g = window.__spike;
    const { basePos } = await import('/src/v2/sim/field.ts');
    const { cameraInputFor } = await import('/src/v2/render/bridge.ts');
    await g.newGame('smoke');
    for (let n = 0; n < 80000; n++) {
      const play = g.devStepFixedClock(1)?.play;
      const th = play?.throw;
      if (th?.target.kind !== 'base' || th.arrivesAtSec - play.elapsedSec < 0.4) continue;
      const bag = basePos(th.target.base);
      const length = Math.hypot(bag.x - th.from.x, bag.z - th.from.z);
      const samples = [];
      for (const frac of [0.3, 0.55, 0.85]) {
        const target = th.releasedAtSec + frac * (th.arrivesAtSec - th.releasedAtSec);
        g.devStepFixedClock(Math.max(0, Math.floor((target - play.elapsedSec) * 60) - 1));
        g.devPaint(1);
        const { x, y, z } = g.refs.ball.position;
        samples.push({
          distance: Math.hypot(bag.x - x, bag.z - z), y,
          cameraGap: g.refs.ball.position.distanceTo(g.refs.ball.position.clone().fromArray(cameraInputFor(g.scoreboard()).ball)),
          expected: length * (th.arrivesAtSec - play.elapsedSec) / (th.arrivesAtSec - th.releasedAtSec),
        });
      }
      return { samples, length };
    }
    throw Error('No live throw reached');
  });
  await shot('live-throw', flight);
  assert(flight.length > 0);
  for (const sample of flight.samples) {
    assert(Math.abs(sample.distance - sample.expected) < 0.01);
    assert(sample.cameraGap < 0.01, 'camera is following a different ball');
  }
  assert(flight.samples[1].y > flight.samples[0].y && flight.samples[1].y > flight.samples[2].y);

  // First and second, safe and out, reached through actual windups. Keep
  // earlier throws in each game so runner intent and throw limits are real.
  for (const [seed, cases] of [
    ['pick0', { 0: [1, false], 2: [1, true], 5: [2, false] }],
    ['pick12', { 3: [2, true] }],
  ]) {
    await page.evaluate(seed => window.__spike.newGame(seed), seed);
    for (let i = 0; i <= Math.max(...Object.keys(cases)); i++) {
      const before = await page.evaluate(() => {
        const g = window.__spike;
        for (let n = 0; n < 80000; n++) {
          const f = g.devStepFixedClock(1);
          if (!f) break;
          if (f.phase === 'windup' && f.half === 'bottom' && !g.pickoffRun && f.pickoffsLeft && !g.deliveryStarted) {
            g.devPaint(1);
            return f.outs;
          }
        }
        throw Error('Pickoff opportunity missing');
      });
      await page.keyboard.press('p');
      if (!cases[i]) continue;
      const [base, outCall] = cases[i];
      const name = 'pickoff-' + base + (outCall ? '-out' : '-safe');
      const early = await page.evaluate(() => {
        const g = window.__spike;
        const run = g.pickoffRun;
        if (!run) throw Error('P did not start a pickoff');
        g.devStepFixedClock(Math.ceil(run.throwSec * 60) - 23);
        g.devPaint(1);
        return {
          outs: document.querySelectorAll('.sb-pips--outs .is-lit').length,
          bag: document.querySelectorAll('.sb-bag')[run.base - 1].classList.contains('is-on'),
          called: run.delivered,
        };
      });
      await shot(name + '-flight', early);
      assert.deepEqual(early, { outs: before, bag: true, called: false });
      const caught = await page.evaluate(async () => {
        const { BASE_COVER, basePos, dist } = await import('/src/v2/sim/field.ts');
        const { reachFt } = await import('/src/v2/sim/athletes.ts');
        const { GLOVE_ANCHOR_BONE } = await import('/src/v2/render/props.ts');
        const g = window.__spike;
        g.devPaint(22);
        const run = g.pickoffRun;
        const f = g.scoreboard();
        const id = Object.keys(f.defence).find(k => f.defence[k] === BASE_COVER[run.base]);
        const kid = g.refs.kids.get(id);
        const glove = kid.bones.find(b => b.name === GLOVE_ANCHOR_BONE);
        const ball = g.refs.ball;
        const world = ball.getWorldPosition(ball.position.clone());
        const projected = world.clone().project(g.camera);
        const runner = g.refs.kids.get(run.runnerId).root;
        return {
          base: run.base, receiver: id, visible: kid.root.visible && runner.visible && ball.visible,
          inFrame: Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) < 1,
          onBag: dist(kid.root.position, basePos(run.base)) <= reachFt(),
          tagDistance: dist(ball.position, runner.position),
          runnerGap: dist(runner.position, basePos(run.base)),
          gloveGap: world.distanceTo(glove.getWorldPosition(world.clone())),
          clip: g.refs.directors.get(id).playing,
          called: run.delivered, call: document.querySelector('.play-callout.is-open .play-callout__label')?.textContent,
          outs: document.querySelectorAll('.sb-pips--outs .is-lit').length,
          occupied: document.querySelectorAll('.sb-bag')[run.base - 1].classList.contains('is-on'),
        };
      });
      await shot(name, caught);
      assert(outCall ? caught.runnerGap > 1 : caught.runnerGap < 0.01, 'runner position contradicts call');
      assert.equal(caught.base, base);
      assert(caught.visible && caught.onBag && caught.inFrame && caught.called, name);
      assert.equal(caught.clip, 'catch_low');
      assert(caught.gloveGap < 0.01, 'throw missed glove');
      if (outCall) assert(caught.tagDistance < 1.5, 'glove too far from runner to tag');
      assert.equal(caught.call, outCall ? 'OUT' : 'SAFE');
      assert.equal(caught.outs, before + Number(outCall));
      assert.equal(caught.occupied, !outCall);
      await page.evaluate(() => window.__spike.devPaint(10));
      await page.screenshot({ path: join(out, name + '-call.png') });
    }
  }
  assert.deepEqual(errors, []);
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify({ report, errors }, null, 2));
  await browser?.close();
  await server.close();
}
