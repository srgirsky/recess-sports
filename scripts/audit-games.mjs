// Browser regression loop. A game reaching Result alone used to hide lost
// commands. Use real pointer/keyboard events, observe the selected action,
// check what was delivered, and keep a replay trail for failures. Only the
// clock is stepped. No private game action is invoked by the driver.
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const dir = '.art-review/game-replays';
const server = await createServer({ server: { host: '127.0.0.1', port: 5391, hmr: false, watch: null } });
await mkdir(dir, { recursive: true });
try {
  await server.listen();
  // Keep resource use predictable on laptops and software WebGL runners.
  for (const [game, drive, width, height] of [['classic', classic, 960, 640], ['v2', three, 880, 480]]) {
    // Leave no stale evidence from a previous run, even on an early exit.
    for (const label of ['failure', 'setup', 'park', 'auto', 'lineup', 'batter', 'pitch', 'crossing', 'risk', 'queued', 'throw', 'live', 'final', 'result']) {
      await rm(`${dir}/${game}-${label}.jpg`, { force: true });
    }
    const browser = await chromium.launch({ args: ['--mute-audio', game === 'classic' ? '--disable-webgl' : '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
    const errors = [], trace = [{ game, width, height, seed: game === 'classic' ? 42 : 'yard-playtest' }];
    page.on('pageerror', e => errors.push(e.message));
    const shot = label => page.screenshot({ path: `${dir}/${game}-${label}.jpg`, quality: 88 });
    try {
      await page.addInitScript(() => localStorage.setItem('recess_muted', '1'));
      const result = await drive(page, server.resolvedUrls.local[0], shot, trace);
      assert.deepEqual(errors, []);
      assert.ok(result.bats && result.pitches && result.inning >= 2, 'Both roles and the second inning must be reached');
      trace.push(result);
      console.log(game, result);
    } catch (err) {
      await shot('failure').catch(() => { });
      console.error(game, trace.slice(-3), errors);
      throw err;
    } finally {
      await writeFile(`${dir}/${game}.json`, JSON.stringify({ trace, errors }, null, 2));
      await browser.close();
    }
  }
} finally {
  await server.close();
}

async function classic(page, url, shot, trace) {
  await page.goto(url + 'classic/');
  await page.waitForFunction(() => window.__game?.scene.isActive('Schoolyard'), null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__game;
    g.loop.sleep();
    g.loop.smoothStep = false;
    // Phaser also samples the wall clock. Fractional remainders can put
    // the last frame of a shake on different ticks, changing the draws
    // available to the next at-bat. Keep both clocks on whole milliseconds.
    let now = Date.now(), clock = Math.ceil(Math.max(performance.now(), g.loop.lastTime));
    Date.now = () => now;
    const draw = g.scene.render;
    window.pump = ms => {
      ms = Math.ceil(ms);
      while (ms > 0) {
        const step = Math.min(40, ms);
        now += step;
        clock += step;
        ms -= step;
        g.scene.render = ms ? () => { } : draw;
        g.loop.step(clock);
      }
    };
    window.game = g.scene.getScene('Game');
    window.current = () => g.scene.getScenes(true).at(-1).scene.key;
    // Seed the draft and game together so a failure can be replayed locally.
    let seed = 42;
    Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    pump(1250);
  });
  const pump = ms => page.evaluate(ms => pump(ms), ms);
  const click = async (x, y, ms) => { await page.mouse.click(x, y); await pump(ms); };
  const expectScene = async name => assert.equal(await page.evaluate(() => current()), name);
  await click(480, 535, 700);
  await expectScene('GameSetup');
  await shot('setup');
  await click(715, 573, 9200);
  await expectScene('Schoolyard');
  await click(800, 92, 13500);
  await expectScene('Lineup');
  await shot('lineup');
  await click(455, 585, 800);
  await expectScene('Game');
  // Sprite poses used to restore street clothes after a catch. A single
  // resolved catch also used to draw three competing verdicts.
  await page.evaluate(() => {
    window.quality = { inspected: 0, wrongJersey: 0, staleBatter: 0, stacked: 0 };
    let half = game.half;
    game.events.on('postupdate', () => {
      if (half !== game.half && game.batterSprite?.active) quality.staleBatter++;
      half = game.half;
      for (const f of game.liveView.fielderSprites) {
        quality.inspected++;
        if (!f.img.texture.key.includes(':t')) quality.wrongJersey++;
      }
      const calls = game.children.list.filter(o => o.type === 'Text' && o.visible && o.alpha > 0.01 &&
        /^(CAUGHT(?: IT)?!|CAUGHT BY .+!|OUT!|OUT AT .+!)$/.test(o.text));
      if (calls.some(o => o.text.startsWith('CAUGHT')) && calls.length > 1) quality.stacked++;
    });
  });
  const team = await page.evaluate(() => game.playerTeam);
  assert.equal(team.length, 9);
  assert.ok(await page.evaluate(async () => {
    const { neverSwings } = await import('/src/systems/quirks.ts');
    const { getCharacter } = await import('/src/data/characters.ts');
    return !game.playerTeam.some(id => neverSwings(getCharacter(id)));
  }), 'Auto assigned a batter who cannot swing');
  trace.push({ team });
  let bats = 0, pitches = 0, plays = 0, inning = 0, queued = false, inPlay = false;
  let tappedThrow = false;
  for (let i = 0; i < 2200; i++) {
    const state = await page.evaluate(() => {
      const s = game, p = s.livePlay;
      return {
        scene: current(), phase: s.phase, inning: s.inning, half: s.half, score: [s.playerScore, s.aiScore],
        decision: s.throwDecisionMs, elapsed: p?.elapsed,
        canQueue: s.phase === 'running' && !s.replaying && p?.runners.length === 1 &&
          p.runners[0].from === 0 && p.runners[0].to === 1 && p.runners[0].progress < .6,
        menu: Boolean(s.pitchSelect), steal: Boolean(s.stealTap), play: p && p.ball.phase,
        left: s.pitchTravelMs - (s.time.now - s.pitchStart),
        aim: s.pitchPlan && [480 + 1.8 * s.pitchPlan.actual.x, 390 + 1.8 * s.pitchPlan.actual.y],
        meter: s.time.now - s.meterStart
      };
    });
    if (state.scene === 'Result') {
      await pump(1000);
      await shot('result');
      const scores = await page.evaluate(async () => {
        const result = __game.scene.getScene('Result');
        const data = result.sys.settings.data;
        const { poseKey } = await import('/src/art/textureFactory.ts');
        const { teamName } = await import('/src/systems/team.ts');
        const visibleText = o => !o.visible ? [] : o.type === 'Text' ? [o.text] : (o.list ?? []).flatMap(visibleText);
        const labels = result.children.list.flatMap(visibleText);
        const line = labels.find(s => s.includes(teamName(data.awayIdentity)) && s.includes(teamName(data.homeIdentity)));
        if (!line || !labels.includes('Hits') || !labels.includes('Batters\nstruck out')) {
          throw Error('Classic result must name both teams and explain the stats');
        }
        const jerseys = data.playerTeam.map(id => poseKey(id, 'stand'));
        if (!result.children.list.some(o => o.type === 'Image' && jerseys.includes(o.texture.key))) {
          throw Error('Classic MVP portrait must use the playing team’s jersey');
        }
        return [data.playerScore, data.aiScore];
      });
      const quality = await page.evaluate(() => window.quality);
      assert.ok(quality.inspected > 0, 'No Classic fielding poses inspected');
      assert.equal(quality.wrongJersey, 0, 'A fielder lost the team jersey during play');
      assert.equal(quality.staleBatter, 0, 'A batter stayed on screen across a half change');
      assert.equal(quality.stacked, 0, 'Multiple calls for one catch');
      assert.deepEqual(scores, state.score, 'Classic result changed the score');
      assert.ok(queued, 'Classic needs one early extra-base opportunity');
      assert.ok(tappedThrow, 'Classic needs one manual throw at pickup');
      await click(190, 582, 800);
      await expectScene('Game');
      assert.deepEqual(await page.evaluate(() => game.playerTeam), team);
      assert.deepEqual(await page.evaluate(() => [game.playerScore, game.aiScore]), [0, 0]);
      // A tap just AFTER the rings meet used to register as taking a pitch.
      // Probe the rematch so an intentionally late input cannot change the
      // scored game's trace, and assert acceptance, not the luck of a hit.
      const point = await page.evaluate(() => {
        for (let k = 0; k < 100 && game.phase !== 'pitching'; k++) pump(100);
        if (game.phase !== 'pitching') throw Error('Classic rematch never pitched');
        pump(game.pitchTravelMs - (game.time.now - game.pitchStart) + 35);
        return game.pitchPlan && [480 + 1.8 * game.pitchPlan.actual.x, 390 + 1.8 * game.pitchPlan.actual.y];
      });
      assert.equal(await page.evaluate(() => game.phase), 'pitching', 'Classic closed the swing window at arrival');
      assert.equal(await page.evaluate(() => game.swung), false);
      await click(...point, 40);
      assert.equal(await page.evaluate(() => game.swung), true, 'Classic ignored a just-late tap');
      return { bats, pitches, plays, inning, score: state.score, queued, tappedThrow, rematch: true };
    }
    inning = state.inning;
    if (state.play && !inPlay) {
      plays++;
      if (plays === 1) await shot('live');
    }
    inPlay = !!state.play;
    if (state.canQueue && !queued && state.play === 'rolling') {
      const advice = await page.evaluate(() => game.liveView.pathCue?.label.text);
      assert.match(advice, /2ND IS RISKY|ROOM FOR 2ND/);
      await shot('risk');
      // Coordinates from the blind playtest. The visible path should pick
      // the runner before touching first and immediately show the choice.
      await click(572, 222, 100);
      const cue = await page.evaluate(() => game.liveView.pathCue?.label.text);
      assert.match(cue, /2ND.*1ST/);
      await shot('queued');
      await click(664, 276, 100);
      assert.ok(await page.evaluate(() => {
        const r = game.livePlay?.runners[0];
        return r?.hold && !r.queued && r.to === 1;
      }), 'Cancel should stop at first, never send the batter back to home');
      queued = true;
      trace.push({ inning, cue, cancelled: true });
      continue;
    }
    if (state.steal) { await click(480, 450, 350); continue; }
    if (state.menu) {
      await pump(450);
      await click(855, 268, 120);
      const chosen = await page.evaluate(() => game.pitchSelect.selected);
      if (!pitches) {
        await shot('pitch');
        // Let the menu expire. A different default used to be substituted.
        await page.evaluate(() => { for (let k = 0; game.pitchSelect && k < 115; k++) pump(100); });
        await pump(100);
      } else await click(480, 390, 160);
      assert.equal(await page.evaluate(() => game.selectedPitch?.kind), chosen, 'Classic pitch selection changed');
      trace.push({ inning, pitch: chosen, timeout: !pitches });
      pitches++;
    } else if (state.phase === 'aiming') {
      const selected = await page.evaluate(() => game.selectedPitch?.kind);
      if (pitches === 1) {
        // The first assist picks a pitch and the second releases it. A
        // missing meter tap used to count as a deliberately wild throw.
        await pump(Math.max(0, 1650 - state.meter));
        assert.match(await page.evaluate(() => game.coach.label.text), /AUTO PITCH COMING/);
        await pump(350);
        assert.ok(await page.evaluate(() => game.children.list.some(c => c.text === 'AUTO PITCH!')),
          'An automatic throw must announce itself');
        await shot('auto');
      } else {
        if (pitches === 2) {
          assert.ok(await page.evaluate(() => game.demoHand?.visible), 'Demonstrate the first manual release');
          assert.deepEqual(await page.evaluate(() => [game.ringTarget, game.ringShrink].map(r => [r.x, r.y])),
            [[480, 390], [480, 390]], 'Release rings should meet where the player just aimed');
        }
        await pump(Math.max(0, 1150 - state.meter));
        await page.keyboard.press('Space');
        await pump(300);
      }
      assert.ok(selected, 'Must have a pitch before release');
      assert.equal(await page.evaluate(() => game.netMoundPlan?.kind), selected, 'Classic launch must match the selection');
    } else if (state.phase === 'pitching') {
      const [x, y] = state.aim;
      await page.mouse.move(x, y);
      await pump(Math.max(1, state.left - 70));
      if (!bats) await shot('batter');
      await click(x, y, 480);
      trace.push({ inning, aim: [x, y] });
      bats++;
    } else if (state.phase === 'fielding' && state.play === 'held') {
      // A late pickup used to leave no time to see the suggested bag.
      // Read it, tap its actual ring, then insist the ball leaves the hand.
      if (!tappedThrow && state.decision > 0) {
        const cue = await page.evaluate(() => game.coach.label.text);
        const match = /^TAP (1ST|2ND|3RD|HOME) TO THROW/.exec(cue);
        if (match) {
          await pump(500);
          const base = ['1ST', '2ND', '3RD', 'HOME'].indexOf(match[1]) + 1;
          const target = await page.evaluate(base => {
            const ring = game.liveView.baseRings[base - 1];
            return { elapsed: game.livePlay.elapsed, cue: game.coach.label.text, x: ring.x, y: ring.y };
          }, base);
          assert.equal(target.elapsed, state.elapsed, 'Runners kept moving during the throw choice');
          assert.equal(target.cue, cue);
          await shot('throw');
          await page.mouse.click(target.x, target.y);
          assert.equal(await page.evaluate(() => game.pendingThrow?.base), base, 'Tap missed the suggested base');
          await pump(40);
          assert.equal(await page.evaluate(() => game.livePlay?.ball.phase), 'thrown', 'Tap never launched a throw');
          tappedThrow = true;
          trace.push({ inning, cue, base });
          continue;
        }
      }
      await page.mouse.move(666, 282);
      await page.mouse.down();
      await pump(430);
      await page.mouse.up();
      await pump(300);
    } else {
      await pump(250);
    }
  }
  throw Error('Classic never reached the result');
}

async function three(page, url, shot, trace) {
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(url + 'v2/?seed=yard-playtest&proxy=1', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: '*{transition:none!important;animation:none!important;scroll-behavior:auto!important}' });
  const ready = selector => page.waitForFunction(s => document.querySelector(s)?.getBoundingClientRect().width,
    selector, { polling: 100, timeout: 60000 });
  const click = async selector => {
    await ready(selector);
    const xy = await page.evaluate(s => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (!el.contains(document.elementFromPoint(x, y))) throw Error('Covered control ' + s);
      return [x, y];
    }, selector);
    await page.mouse.click(...xy);
  };
  await click('.screen--title .btn--hero:enabled');
  await click('.draft-head__fill');
  await click('.screen--draft .btn--hero');
  await ready('.screen--team .btn--hero');
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => __spike.game.devPaint(1));
  await shot('setup');
  const team = page.locator('.screen--team');
  const checkHeadings = async (...names) => {
    const headings = await team.locator('.team-row__label:visible').allInnerTexts();
    for (const name of names) {
      assert.ok(headings.some(h => h.toLowerCase().includes(name.toLowerCase())), 'Explain ' + name + ' on setup');
    }
  };
  await checkHeadings('How hard?', 'How long?');
  assert.equal(await team.locator('.swatch:visible, .logo:visible').count(), 0, 'Keep the 15 kit choices behind one clear control');
  assert.match(await team.locator('.setup-kit').innerText(), /color & logo/i);
  const hints = await team.locator('[data-skill] .skillchip__hint:visible').allInnerTexts();
  assert.equal(new Set(hints.filter(Boolean)).size, 4, 'Explain each difficulty before selection');
  assert.match(await team.locator('.setup-switch').innerText(), /park & batting order/i);
  assert.ok(await team.locator('.setup-switch__venue:visible').innerText(), 'Show current park');
  const normal = await page.locator('.screen--team [data-skill="normal"]').boundingBox();
  assert.ok(normal && normal.y >= 0 && normal.y + normal.height <= 480, 'Difficulty must be visible before scrolling');
  const covered = () => page.locator('.setup-page:not([hidden]) button').evaluateAll(buttons =>
    buttons.filter(b => {
      const r = b.getBoundingClientRect();
      return [r.top + 2, r.bottom - 2].some(y => !b.contains(document.elementFromPoint(r.x + r.width / 2, y)));
    }).map(b => b.getAttribute('aria-label') || b.textContent));
  assert.deepEqual(await covered(), [], 'A setup row is clipped behind the action bar');
  await click('.team-actions button:first-child');
  const tip = team.locator('.setup-guide-tip:visible');
  assert.match(await tip.innerText(), /First game.*T-Ball.*Rookie/s);
  await click('.screen--team .setup-guide summary');
  await click('.screen--team .setup-guide-choices button:nth-child(3)');
  assert.match(await tip.innerText(), /Rookie.*help aiming and timing/s);
  await click('.screen--team .setup-guide-close');
  await click('.setup-kit');
  await checkHeadings('Jersey color', 'Team logo');
  assert.equal(await team.locator('.swatch:visible, .logo:visible').count(), 15);
  assert.deepEqual(await covered(), [], 'A kit choice is clipped');
  const green = '.swatch[data-color="2"]';
  await click(green);
  await click('.logo[data-logo="6"]');
  const selectedColor = await team.locator(green).evaluate(o => o.style.background);
  await click('.setup-switch');
  assert.match(await team.locator('.team-name').innerText(), /GREEN FROGS/);
  assert.equal(await team.locator('.setup-badge').innerText(), '🐸');
  assert.equal(await team.locator('.setup-badge').evaluate(o => o.style.background), selectedColor);

  await click('.setup-switch');
  await ready('.team-row--venue button');
  assert.deepEqual(await covered(), [], 'A park or order choice is clipped');
  await shot('park');
  await click('.setup-switch');
  await ready('.screen--team [data-skill="normal"][aria-pressed="true"]');
  await click('.screen--team .btn--hero');
  await page.waitForFunction(() => !document.querySelector('.screen') && __spike.game.frame, null, { polling: 100 });
  await page.evaluate(() => {
    window.game = __spike.game;
    game.devPaint(1);
    if (!game.callouts.root.textContent.includes('PLAY BALL') || game.frame.phase !== 'windup')
      throw Error('The first delivery needs a visible introduction');
    window.verbs = [];
    game.onInput(verb => verbs.push(verb));
    window.seek = stop => {
      for (let i = 0; i < 30000; i++) {
        if (document.querySelector('.screen--result')) return;
        if (stop(game.frame)) return;
        game.devStepFixedClock(1);
      }
      throw Error('3D stuck at ' + game.frame.phase);
    };
  });
  await page.evaluate(async () => {
    const { FIRST, SECOND } = await import('/src/v2/sim/field.ts');
    const { ballPresenceCue } = await import('/src/v2/render/readabilityCues.ts');
    window.checkPitchSize = () => {
      const ball = game.refs.ball;
      const correct = ballPresenceCue(ball.position, game.camera.position, 'pitch', true,
        { verticalFovDeg: game.camera.fov, viewportHeightPx: game.canvas.clientHeight });
      if (Math.abs(ball.scale.x - correct.scale) > 1e-6) throw Error('Pitch drawn at the previous camera distance');
    };
    window.pathTaps = () => {
      const project = (x, z) => {
        const v = game.camera.position.clone().set(-x, 0, z).project(game.camera);
        return [innerWidth * (1 + v.x) / 2, innerHeight * (1 - v.y) / 2];
      };
      return [project((FIRST.x + SECOND.x) / 2, (FIRST.z + SECOND.z) / 2), project(FIRST.x, FIRST.z)];
    };
  });
  let bats = 0, pitches = 0, plays = 0, inning = 0, dragged = false, queued = false, reviewed = 0;
  for (let i = 0; i < 300; i++) {
    const state = await page.evaluate(() => {
      seek(f => game.batting || (game.onTheMound && !game.deliveryStarted) || f.phase === 'live');
      if (document.querySelector('.screen--result')) return { end: true };
      const f = game.frame;
      return {
        inning: f.inning, half: f.half, score: [f.awayScore, f.homeScore],
        mode: game.liveControl ?? (game.batting ? 'bat' : 'pitch')
      };
    });
    if (state.end) {
      await shot('result');
      assert.equal(await page.locator('.result-board .is-your-star').count(), 1, 'The player needs a highlight even after a loss');
      assert.ok(await page.locator('.screen--result .screen-scroll').evaluate(el => {
        const edge = el.getBoundingClientRect().bottom;
        return [...el.querySelectorAll('.season-award')].every(card => card.getBoundingClientRect().bottom <= edge);
      }), 'Final award cards are clipped above Play Again at 880×480');
      const rows = await page.locator('.result-board__row:not(.result-board__row--head)').evaluateAll(rows =>
        rows.map(row => [...row.children].slice(1).map(cell => cell.textContent === '–' ? 0 : Number(cell.textContent))));
      assert.equal(rows.length, 2);
      for (const row of rows) assert.equal(row.slice(0, -1).reduce((a, b) => a + b, 0), row.at(-1), 'Innings must sum to the final score');
      assert.ok(dragged && queued, 'Need a fielding drag and an extra-base opportunity');
      assert.ok(reviewed > 0, 'No pitched ball was reviewed at the plate');
      await click('.screen--result .btn--hero');
      await page.waitForFunction(() => !document.querySelector('.screen') && game.frame?.inning === 1,
        null, { polling: 100 });
      assert.deepEqual(await page.evaluate(() => [game.frame.half, game.frame.awayScore, game.frame.homeScore]),
        ['top', 0, 0], '3D Play Again must restart from a clean first inning');
      await page.evaluate(() => {
        seek(f => f.phase === 'pitch' && game.pitchElapsed >= f.pitch.travelSec + .035);
        game.devPaint(1);
        verbs.length = 0;
      });
      await page.mouse.click(454, 251);
      assert.equal(await page.evaluate(() => verbs.filter(v => v === 'swing').length), 1, '3D ignored a just-late tap');
      const voting = () => page.evaluate(() => ['recess_pickcounts', 'recess_games_played'].map(k => localStorage.getItem(k)));
      const votes = await voting();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await click('.screen--title .btn--tball');
      await ready('.screen--team [data-skill="tball"][aria-pressed="true"]');
      await click('.screen--team .btn--hero');
      await page.waitForFunction(() => !document.querySelector('.screen') && __spike.game.frame, null, { polling: 100 });
      assert.equal(await page.evaluate(() => __spike.game.skill), 'tball');
      assert.deepEqual(await voting(), votes, 'Automatic T-Ball teams must not change draft statistics');
      return { bats, pitches, plays, inning, dragged, queued, reviewed, tball: true, score: rows.map(row => row.at(-1)), rematch: true };
    }
    trace.push(state);
    inning = state.inning;
    if (state.mode === 'bat') {
      const waits = await page.evaluate(() => {
        seek(f => f.phase !== 'pitch' || game.pitchElapsed >= f.pitch.travelSec - 0.05);
        game.devPaint(1);
        verbs.length = 0;
        if (game.frame.phase === 'pitch') checkPitchSize();
        return game.waitsForWalk;
      });
      if (!bats) {
        assert.ok(!waits, 'Auto lineup opened with a walk-only batter');
        assert.ok(await page.evaluate(() => game.heightGuide.visible &&
          Math.abs(game.heightGuide.position.y - game.frame.pitch.crossing.y) < 1e-6),
          'The batting cue must match the actual crossing height');
        await shot('batter');
      }
      const guided = await page.evaluate(() => game.guideBat && !game.buntArmed);
      await page.mouse.click(454, [251, 265, 272, 258, 278][bats % 5], { delay: bats ? 0 : 330 });
      assert.equal(await page.evaluate(() => verbs.filter(v => v === 'swing').length), waits ? 0 : 1, 'One swing per press');
      if (guided) {
        const offset = await page.evaluate(async () => {
          const { SWEET_UNDERCUT_FT } = await import('/src/v2/sim/assist.ts');
          return game.cursorHeightFt - game.inputs.swing.aimHeightFt - SWEET_UNDERCUT_FT;
        });
        assert.ok(Math.abs(offset) < 1e-6, 'Guided tap must place the line-drive sweet spot on the pointer');
      }
      await page.evaluate(() => seek(f => f.phase !== 'pitch'));
      bats++;
    } else if (state.mode === 'pitch') {
      await page.evaluate(() => { game.devPaint(1); verbs.length = 0; });
      const cards = '.pitch-picker.is-open .pitch-card:not([hidden]):not(.pitch-card--special):not(.pitch-card--pickoff)';
      const kinds = await page.locator(cards).evaluateAll(c => c.map(el => el.dataset.kind));
      assert.ok(kinds.length >= 2);
      const choice = kinds[(pitches + 2) % kinds.length];
      await click(cards + '[data-kind="' + choice + '"]');
      await page.evaluate(() => game.devPaint(1));
      assert.equal(await page.locator('.pitch-card.is-picked').first().getAttribute('data-kind'), choice);
      if (!pitches) {
        await shot('pitch');
        assert.ok(await page.evaluate(async () => {
          const { pitchPreview } = await import('/src/v2/sim/atbat.ts');
          const arm = game.character(game.frame.pitcherId);
          const { dx, spread } = pitchPreview(arm, game.pitchKind, game.storiesOn, game.frame.stamina);
          const expected = game.spotMarker.position.clone();
          expected.x += dx;
          return game.spreadGuide.visible && spread > 0 && game.spreadGuide.scale.x === spread &&
            game.spreadGuide.position.equals(expected) && game.breakTarget.visible === (dx !== 0) &&
            game.breakTarget.position.x === -dx;
        }), 'Pitch spread must be centred on the expected crossing');
        await page.evaluate(() => {
          seek(() => game.windupElapsed >= 6);
          game.devPaint(1);
        });
        assert.match(await page.locator('body').innerText(), /AUTO PITCH IN/);
        await page.evaluate(() => { seek(() => game.deliveryStarted); game.devPaint(1); });
        assert.match(await page.locator('body').innerText(), /TIME’S UP · AUTO PITCH/);
        await shot('auto');
      } else {
        await page.mouse.click(456, 268, { delay: pitches === 1 ? 330 : 0 });
        assert.equal(await page.evaluate(() => verbs.filter(v => v === 'pitch').length), 1);
      }
      assert.equal(await page.evaluate(() => game.inputs.pitch?.kind), choice, '3D pitch changed on delivery');
      state.choice = choice;
      const delivered = await page.evaluate(() => {
        seek(f => f.phase !== 'windup');
        const { kind, crossing } = game.frame.pitch;
        seek(f => f.phase !== 'pitch');
        if (game.frame.phase === 'windup' && game.stealRun) {
          const clock = game.windupElapsed;
          game.devPaint(1);
          if (game.onTheMound || game.pickerEl.classList.contains('is-open') || game.windupElapsed !== clock)
            throw Error('The next pitch started on the steal camera');
          seek(() => !game.stealRun);
          game.devPaint(1);
          if (!game.onTheMound || !game.pickerEl.classList.contains('is-open'))
            throw Error('Pitcher did not get control back after the steal');
        }
        // A taken ball or strike leaves a visible review at the plate.
        // Balls put in play and steals cut to the field instead.
        if (game.frame?.phase !== 'live' && game.crossingSec > 0 && !game.stealRun && !game.screenCue) {
          game.devPaint(1);
          const mark = game.crossingTrail.children.at(-1).position;
          return { kind, visible: game.crossingTrail.visible, dx: mark.x - crossing.x, dy: mark.y - crossing.y };
        }
        return { kind };
      });
      assert.equal(delivered.kind, choice, '3D launch must match the selection');
      if ('visible' in delivered) {
        assert.ok(delivered.visible, 'Actual crossing marker is hidden during the call');
        assert.ok(Math.hypot(delivered.dx, delivered.dy) < 1e-6, 'Call marked at the wrong location');
        state.review = delivered;
        if (!reviewed++) await shot('crossing');
      }
      pitches++;
    } else {
      await page.evaluate(() => {
        seek(f => f.phase !== 'live' || f.play.elapsedSec >= 1.2);
        if (game.frame.phase === 'live') game.devPaint(1);
      });
      if (!plays++) {
        await shot('live');
        assert.ok(await page.evaluate(() => game.teamMarkers.visible &&
          game.teamMarkers.children.every(batch => batch.count >= 9 && batch.count <= 13)),
          'Live players need team colors without putting discs under the spectators');
      }
      if (state.mode === 'run' && !queued) {
        const taps = await page.evaluate(async () => {
          const play = game.frame.play;
          if (!play || play.homeRun || play.foul || play.runners.length !== 1 ||
            play.runners[0].from !== 0 || play.runners[0].to !== 1 || play.runners[0].done) return;
          return pathTaps();
        });
        if (taps && taps.every(([x, y]) => x > 0 && x < 880 && y > 0 && y < 480)) {
          await page.mouse.click(...taps[0]);
          const selected = await page.evaluate(() => {
            game.devPaint(2);
            return !!game.frame.play?.runners[0].queued;
          });
          assert.ok(selected, '3D ignored the next path');
          assert.match(await page.locator('body').innerText(), /GO TO 2ND.*TAP 1ST TO STOP/i);
          await shot('queued');
          // Reproject after the camera has tracked the runner.
          const first = await page.evaluate(() => pathTaps()[1]);
          trace.push({ taps, first });
          await page.mouse.click(...first);
          assert.ok(await page.evaluate(() => {
            game.devPaint(2);
            const r = game.frame.play?.runners[0];
            return r && !r.queued && r.to === 1 && verbs.includes('holdRunner');
          }), '3D failed to cancel an advance');
          // The fixed diamond submits the same orders without chasing a moving base.
          const bag = n => '.field-throws.is-running button:nth-child(' + n + '):enabled';
          await click(bag(2));
          assert.ok(await page.evaluate(() => {
            game.devPaint(2);
            return game.frame.play?.runners[0].queued;
          }), '3D GO did not queue second');
          assert.match(await page.locator(bag(1)).textContent(), /STOP\s+1ST/);
          await click(bag(1));
          assert.ok(await page.evaluate(() => {
            game.devPaint(2);
            return game.frame.play?.runners[0].queued === false;
          }), '3D STOP did not cancel the extra leg');
          queued = true;
        }
      }
      if (state.mode === 'field' && !dragged && await page.evaluate(() => game.liveControl === 'field')) {
        await page.mouse.move(440, 148);
        await page.mouse.down();
        await page.mouse.move(460, 166, { steps: 3 });
        assert.ok(await page.evaluate(() => !!game.inputs.pointer), 'Drag never reached the fielder');
        await page.mouse.up();
        assert.ok(await page.evaluate(() => !game.inputs.pointer), 'Steering persisted after release');
        dragged = true;
      }
      const lastCall = await page.evaluate(() => {
        seek(f => f.phase !== 'live');
        if (!game.hold || game.frame.phase !== 'between') return null;
        const f = game.frame;
        if (f.inning < game.regulation || f.half !== 'bottom' ||
            !(f.homeScore > f.awayScore || (f.outs === 3 && f.homeScore < f.awayScore))) return null;
        game.devPaint(1);
        return { call: game.controlHintEl.innerText, hud: document.querySelector('#hud').innerText };
      });
      if (lastCall) {
        await shot('final');
        assert.match(lastCall.call, /GAME OVER/, 'Missing end-of-game call on a decisive play');
        assert.doesNotMatch(lastCall.hud, /YOU (PITCH|BAT)/, 'Another turn was advertised after the game ended');
      }
    }
  }
  throw Error('3D never reached the result');
}
