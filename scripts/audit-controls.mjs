// A layout box can be in the right place while Phaser listens half a button
// away. Mount the real game controls on a quiet scene and drive browser input
// through their visible faces. Check the selected command AND that the tap did
// not reach the scene's swing/throw listener. Use no real player's save.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { host: '127.0.0.1', port: 5297, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--disable-webgl'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, hasTouch: true });
  const errors = [];
  await page.addInitScript(() => localStorage.setItem('recess_muted', '1'));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0] + 'classic/');
  await page.waitForFunction(() => window.__game?.scene.isActive('Schoolyard'), null, { timeout: 60000 });
  // A first-time player must be able to predict the settings before
  // opening Help. Read the painted labels, then try real taps in both
  // directions. The screenshot review still checks comprehension.
  const playAt = await page.waitForFunction(() => {
    const play = __game.scene.getScene('Schoolyard').children.list.find(o => o.getData('ui')?.label === 'PLAY');
    return play?.scaleX >= 1 && [play.x, play.y];
  });
  await page.mouse.click(...await playAt.jsonValue());
  await page.waitForFunction(() => __game.scene.isActive('GameSetup'));
  await page.evaluate(() => { window.setup = __game.scene.getScene('GameSetup'); });
  const setupText = () => page.evaluate(() => setup.children.list
    .filter(o => o.visible && o.alpha > 0)
    .flatMap(o => o.list ?? [o]).filter(o => o.type === 'Text' && o.visible && o.alpha > 0)
    .map(o => o.text).join('\n'));
  const choose = async (label, touch = true) => {
    const at = await page.evaluate(label => {
      const chip = setup.children.list.find(c => c.input && c.list?.some(o => o.text?.includes(label)));
      if (!chip) throw Error('Missing setup button ' + label);
      return [chip.x, chip.y];
    }, label);
    if (touch) await page.touchscreen.tap(...at);
    else await page.mouse.click(...at);
  };
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('recess_settings')));
  const opening = await setupText();
  assert.match(opening, /READY.*TAP PLAY BALL/);
  assert.match(opening, /FIELDING MISTAKES/);
  assert.match(opening, /Either team can drop a catch or throw wild/);
  assert.match(opening, /AIM SWINGS.*ON/);
  assert.match(opening, /AIM PITCHES.*ON/);
  await choose('?');
  await page.locator('.setup-guide[open]').waitFor();
  assert.ok(await page.locator('.setup-guide-tip').first().evaluate(el => el === document.activeElement));
  await page.locator('.setup-guide-close').tap();
  assert.equal(await setupText(), opening);
  await choose('OFF');
  assert.equal((await saved()).errors, false);
  assert.match(await setupText(), /No dropped catches or wild throws/);
  await choose('AIM PITCHES', false);
  assert.equal((await saved()).pitchLocator, false);
  assert.match(await setupText(), /AIM SWINGS.*OFF/);
  assert.match(await setupText(), /Turn on Aim Pitches/);
  await choose('AIM PITCHES');
  await choose('AIM SWINGS');
  assert.equal((await saved()).swingSpot, false);
  assert.match(await setupText(), /AIM SWINGS.*OFF/);
  await choose('EASY');
  assert.match(await setupText(), /Medium or Hard/);
  await choose('HARD');
  assert.match(await setupText(), /Either team can drop/);
  await choose('RESET ALL');
  assert.equal(await setupText(), opening);
  await choose('HELP');
  await page.locator('.setup-guide[open]').waitFor();
  assert.match(await page.locator('.setup-guide-tip').first().innerText(), /Fielding mistakes.*drop/s);
  await page.locator('.setup-guide-close').tap();
  await choose('⬅');
  await page.waitForFunction(() => __game.scene.isActive('Schoolyard'));
  console.log('Classic setup explains fielding mistakes and shows effective aiming settings.');
  // A shirt in the back row used to open a front-row card. Hit each
  // shirt with a real pointer while all thirty children are still present.
  await page.evaluate(() => {
    window.yard = __game.scene.getScene('Schoolyard');
    yard.scene.restart({ straightToDraft: true });
  });
  await page.waitForFunction(() => yard.phase === 'cutscene' || yard.phase === 'idle');
  const shirts = await page.evaluate(() => {
    yard.finishCutscene();
    return [...yard.kids.values()].map(k => [k.char.id, k.home.x, k.home.y - k.home.h * 0.36]);
  });
  assert.equal(shirts.length, 30);
  // setInteractive queues targets until Phaser's next pre-update. Wait for
  // the first painted frame after mounting each new surface. A press before
  // that frame intermittently missed the first (nostrike) shirt.
  const painted = () => page.evaluate(() => new Promise(resolve =>
    __game.events.once('postrender', () => resolve())));
  await painted();
  for (const [i, [id, x, y]] of shirts.entries()) {
    const press = i % 2 ? (x, y) => page.touchscreen.tap(x, y) : (x, y) => page.mouse.click(x, y);
    await press(x, y);
    assert.equal(await page.evaluate(() => yard.inspectedId), id, `draft shirt at ${x},${y}`);
    await painted();
    await press(480, 155); // tap away from card
    assert.equal(await page.evaluate(() => yard.phase), 'idle');
  }

  // Start with the current action, then select a different single spoken tip.
  await page.evaluate(async () => {
    const { setupHelp } = await import('/src/ui/setupHelp.ts');
    const { classicTips } = await import('/src/scenes/ui/classicTips.ts');
    const { getFeatures } = await import('/src/systems/mode.ts');
    const guide = setupHelp(classicTips('pitch', getFeatures('main'), []),
      line => { window.spoken = line; }, 'How to play', true);
    document.body.append(guide);
    guide.showModal();
  });
  const tip = page.locator('.setup-guide-tip:visible');
  assert.match(await tip.innerText(), /Pitch.*square/s);
  await page.locator('.setup-guide summary').tap();
  const topics = page.locator('.setup-guide-choices button');
  const positions = () => topics.evaluateAll(nodes => nodes.map(node => {
    const { x, y } = node.getBoundingClientRect();
    return [x, y];
  }));
  const before = await positions();
  for (let i = 0; i < 6; i++) {
    const topic = topics.nth(i);
    await topic.tap();
    assert.equal(await topic.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await positions(), before, 'Switching tips must not move or close the topic list');
  }
  await page.locator('.setup-guide-choices button').filter({ hasText: /Tired arm/ }).tap();
  assert.match(await tip.innerText(), /Switch/);
  assert.match(await page.evaluate(() => window.spoken), /Switch/);
  await page.locator('.setup-guide-close').tap();

  // A CPU-turn tap must acknowledge the specific kid even on mute.
  // A finger lifting off the shirt used to dismiss the hover tag early.
  await page.mouse.click(305, 265);
  await painted();
  await page.mouse.click(730, 575);
  await page.waitForFunction(() => yard.phase === 'cpuScan');
  await page.touchscreen.tap(130, 265);
  await painted();
  assert.ok(await page.evaluate(() => {
    const tag = yard.hoverTag.container;
    return tag.visible && Math.abs(tag.x - 130) < 10 && tag.y < 220 &&
      tag.list.some(o => o.text === 'WAIT!');
  }), 'CPU wait cue must point at the tapped shirt');
  await page.waitForFunction(() => yard.phase === 'idle');
  assert.deepEqual(await page.evaluate(() => [
    yard.state.playerTeam.length, yard.state.aiTeam.length, yard.inspectedId ?? null, yard.hoverTag.container.visible
  ]), [1, 1, null, false], 'A CPU-turn tap must never queue another pick');

  // The trial tapped NEXT during the draft celebration and BLUE as the
  // yard faded. NEXT must advance immediately, with Blue ready on arrival.
  await page.mouse.click(800, 92);
  await page.waitForFunction(() => yard.phase === 'done', null, { timeout: 25000 });
  await painted();
  await page.touchscreen.tap(800, 34);
  await painted();
  assert.equal(await page.evaluate(() => __game.scene.isActive('Lineup')), true, 'NEXT must open the lineup');
  await page.mouse.click(440, 236);
  const chosen = await page.evaluate(() => {
    const lineup = window.lineup = __game.scene.getScene('Lineup');
    return [lineup.identity.color, JSON.parse(localStorage.getItem('recess_team'))?.color];
  });
  assert.deepEqual(chosen, [1, 1], 'First blue tap must change the lineup and the saved team');
  await page.touchscreen.tap(494, 396);
  assert.deepEqual(await page.evaluate(() => lineup.identity), { color: 1, logo: 2 }, 'Blue Bolts');
  const order = await page.evaluate(() => [...lineup.plan.order]);
  await page.waitForFunction(() => lineup.chips[0].container.scale === 1);
  await page.mouse.click(76, 160);
  await page.touchscreen.tap(236, 410);
  [order[0], order[8]] = [order[8], order[0]];
  assert.deepEqual(await page.evaluate(() => lineup.plan.order), order, 'Tap two kids to swap them');

  // Freeze between mounting POWER and Phaser's next input registration
  // pass. A click on Roya's release frame used to count as a swing.
  await page.mouse.click(455, 582);
  await page.waitForFunction(() => __game.scene.isActive('Game'));
  const powerCost = await page.evaluate(async () => {
    __game.loop.sleep();
    const s = window.atPlate = __game.scene.getScene('Game');
    s.phase = 'pitching';
    s.checkSwing = () => window.swings++;
    window.boostTrial = state => {
      window.swings = 0;
      s.armedPower = false;
      const juice = s.deviceSeat().juice;
      juice.value = state === 'missing' ? 0 : 100;
      s.showPowerButton();
      if (state === 'hidden') s.powerBtn.setVisible(false);
      if (state === 'disabled') s.powerBtn.disableInteractive();
      if (state === 'spent') juice.value = 0;
    };
    return (await import('/src/config.ts')).JUICE.COSTS.powerSwing;
  });
  for (const state of ['ready', 'spent', 'hidden', 'disabled', 'missing']) {
    await page.evaluate(state => boostTrial(state), state);
    if (state === 'ready') await page.mouse.click(115, 527);
    await page.touchscreen.tap(115, 527); // double-tapping POWER must spend only once
    const press = await page.evaluate(() => ({
      armed: atPlate.armedPower, swings, value: atPlate.deviceSeat().juice.value,
      label: atPlate.powerBtn?.list.find(o => o.type === 'Text').text,
    }));
    assert.equal(press.armed, state === 'ready', state);
    assert.equal(press.swings, ['hidden', 'disabled', 'missing'].includes(state) ? 1 : 0, state);
    assert.equal(press.value, state === 'ready' ? 100 - powerCost : ['spent', 'missing'].includes(state) ? 0 : 100, state);
    if (state === 'ready') assert.match(press.label, /POWER ON/);
    if (state === 'spent') assert.match(press.label, /NEED MORE JUICE/);
  }

  // A tap before the next batter arrives is not a tap on More. Start
  // from the painted menu and follow a real touch through a boost spend.
  const battingMore = await page.evaluate(async () => {
    const { getCharacter } = await import('/src/data/characters.ts');
    const { HUD, JUICE } = await import('/src/config.ts');
    const s = atPlate;
    s.batter = getCharacter('chip');
    s.swingType = 'normal';
    s.deviceSeat().juice.value = 100;
    s.showSwingChips();
    s.showSpendChips();
    s.showPowerButton();
    s.input.preUpdate(); // the clock is still frozen
    window.swings = 0;
    window.batMenu = () => {
      s.updateCoach();
      const labels = o => !o.visible ? [] : o.type === 'Text' ? [o.text] : (o.list ?? []).flatMap(labels);
      return s.children.list.flatMap(labels).join('\n');
    };
    return { x: HUD.CARDS.X, y: HUD.CARDS.TOP_Y - HUD.CARDS.GAP, cost: JUICE.COSTS.turboLegs };
  });
  const menuText = () => page.evaluate(() => batMenu());
  const folded = await menuText();
  assert.match(folded, /MORE.*BOOSTS/);
  assert.match(folded, /POWER.*Hit harder/);
  assert.doesNotMatch(folded, /TURBO|RALLY|BIG SWING/);
  await page.touchscreen.tap(battingMore.x, battingMore.y);
  const opened = await menuText();
  assert.match(opened, /CLOSE/);
  assert.match(opened, /BIG SWING/);
  assert.match(opened, /TURBO.*Run faster/);
  assert.match(opened, /RALLY/);
  const turboAt = await page.evaluate(() => {
    const button = atPlate.spendChips.list[0];
    return [button.x, button.y];
  });
  await page.mouse.click(...turboAt);
  await page.mouse.click(battingMore.x, battingMore.y);
  const closed = await menuText();
  assert.match(closed, /TURBO ON/);
  assert.doesNotMatch(closed, /RALLY|BIG SWING/);
  assert.deepEqual(await page.evaluate(() => [swings, atPlate.deviceSeat().juice.value]),
    [0, 100 - battingMore.cost], 'More and boost taps must never swing or double spend');

  // Frozen at contact, so a delayed fade cannot hide a duplicate batter.
  // Put a runner on each foul line where the fielder's name trails their feet.
  const field = await page.evaluate(async () => {
    const { project, unproject } = await import('/src/art/projection.ts');
    const { MOUND, SECOND } = await import('/src/systems/geometry.ts');
    const { getCharacter } = await import('/src/data/characters.ts');
    const s = atPlate, view = s.liveView;
    s.cpuBatter = getCharacter(s.playerTeam[0]);
    s.showBatter(s.cpuBatter);
    const atBat = s.batterSprite;
    s.beginLivePlay('defense', {
      type: 'grounder', landing: { x: 600, y: 375 }, hangMs: 0, rollSpeed: 180, homer: false,
    });
    const play = s.livePlay;
    const runner = view.liveRunnerSprites.get(s.cpuBatter.id).container;
    const clear = ['1B', '3B'].map((position, i) => {
      const side = i ? -1 : 1;
      play.active = play.fielders.findIndex(f => f.position === position);
      play.fielders[play.active].pos = unproject({ x: 480 + side * 142, y: 284 });
      play.runners[0].pos = unproject({ x: 480 + side * 120, y: 342 });
      play.ball.pos = unproject({ x: 480 + side * 96, y: 323 });
      play.ball.phase = 'rolling';
      play.ball.heldBy = null;
      view.render(play);
      const tag = view.nameBubble;
      const clearOf = b => {
        const a = tag.getBounds();
        return tag.visible && (a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      };
      if (!clearOf(runner.getBounds())) return false;
      play.ball.phase = 'held';
      play.ball.heldBy = play.active;
      view.render(play);
      view.showBaseRings();
      return clearOf(runner.getBounds()) && view.baseRings.every(r => clearOf(r.getBounds()));
    });
    const bag = project(SECOND);
    const rings = view.baseRings.map((r, i) => i === 1
      ? r.x === bag.x && r.y === bag.y && r.height < r.width / 2
      : r.height === r.width);
    view.settlePlay({ outs: 1, baseIds: [] });
    const spot = project(MOUND);
    return { clear, rings, duplicate: atBat.active, mound: s.pitcherSprite.x === spot.x && s.pitcherSprite.y === spot.y };
  });
  assert.deepEqual(field, { clear: [true, true], rings: [true, true, true, true], duplicate: false, mound: true },
    'Keep the fielder name clear, replace the batter immediately and return to the projected mound');

  // Empty bases: no invitation to send the batter to second on an
  // undecided fly, even for the first paint before the sim has stepped.
  for (const manual of [true, false]) {
    const fly = await page.evaluate(async manual => {
      const s = atPlate, view = s.liveView;
      s.features = { ...s.features, manualBaserunning: manual };
      s.batter = s.cpuBatter;
      function read(outs) {
        s.halfState.outs = outs;
        s.beginLivePlay('offense', {
          type: 'fly', landing: { x: 390, y: 220 }, hangMs: 2000, rollSpeed: 0, homer: false,
        });
        const initial = view.pathCue.label.text;
        view.render(s.livePlay);
        const flying = view.pathCue.label.text;
        s.livePlay.ball.phase = 'rolling';
        view.render(s.livePlay);
        const landed = view.pathCue.label.text;
        view.settlePlay({ outs: 0, baseIds: [] });
        return { initial, flying, landed };
      }
      return { fresh: read(0), twoOut: read(2) };
    }, manual);
    for (const cue of [fly.fresh.initial, fly.fresh.flying]) assert.match(cue, /FLY BALL.*WAIT/);
    assert.match(fly.fresh.landed, /TAP/);
    assert.match(fly.twoOut.initial, /TAP/);
    assert.match(fly.twoOut.flying, /TAP/);
  }

  // Race a throw with the live Turbo button, without buying the next play.
  const race = await page.evaluate(async () => {
    const { JUICE } = await import('/src/config.ts');
    const s = atPlate;
    s.features = { ...s.features, manualBaserunning: true };
    s.deviceSeat().juice.value = 100;
    s.armedTurbo = false;
    s.showExtraBoosts = false;
    s.showSpendChips();
    s.beginLivePlay('offense', {
      type: 'liner', landing: { x: 550, y: 201 }, hangMs: 1413, rollSpeed: 145, homer: false,
    });
    s.input.preUpdate();
    const fly = batMenu();
    const r = s.livePlay.runners.find(r => r.isBatter);
    s.livePlay.ball.phase = 'rolling';
    r.progress = 0.4;
    return { fly, landed: batMenu(), speed: r.speed, time: r.legMs, mult: JUICE.TURBO_SPEED_MULT };
  });
  assert.doesNotMatch(race.fly, /TURBO.*Run faster|TURBO ON/);
  assert.match(race.landed, /TURBO.*Run faster/);
  assert.doesNotMatch(race.landed, /RALLY/);
  await page.touchscreen.tap(...turboAt);
  await page.mouse.click(...turboAt);
  const boosted = await page.evaluate(() => {
    const r = atPlate.livePlay.runners.find(r => r.isBatter);
    return [atPlate.deviceSeat().juice.value, atPlate.armedTurbo, r.progress, r.speed, r.legMs];
  });
  assert.deepEqual(boosted, [100 - battingMore.cost, false, 0.4, race.speed * race.mult, race.time / race.mult],
    'One purchase speeds the current leg without jumping ahead or arming another play');

  // Reset the yard before the stationary fixture. This also drops all
  // per-kid timers without relying on the order of the last preview.
  await page.reload();
  await page.waitForFunction(() => window.__game?.scene.isActive('Schoolyard'), null, { timeout: 60000 });
  const moreAt = await page.evaluate(async () => {
    const { showPitchSelect } = await import('/src/scenes/ui/PitchSelectUI.ts');
    const { CARDS } = (await import('/src/config.ts')).HUD;
    const s = __game.scene.getScene('Schoolyard');
    s.children.removeAll(true);
    s.time.removeAllEvents();
    s.tweens.killAll();
    s.input.removeAllListeners();
    window.picks = [];
    window.menu = showPitchSelect(s, {
      pin: o => o, specials: [], onDone: () => picks.push('pitch'), onWalk: () => picks.push('walk'),
      alignment: { current: 'normal', onChange: a => picks.push(a) },
    });
    return [CARDS.X, CARDS.TOP_Y - CARDS.GAP];
  });
  await painted();
  await page.mouse.click(94, 148);
  assert.deepEqual(await page.evaluate(() => picks), [], 'Walk must not receive taps while folded');
  await page.touchscreen.tap(...moreAt);
  await painted();
  await page.touchscreen.tap(94, 196);
  await painted();
  await page.mouse.click(94, 148);
  assert.deepEqual(await page.evaluate(() => picks), ['in', 'walk']);
  await page.evaluate(() => menu.destroy());
  // A caught fly with a live tag-up and a relay reception both grant
  // possession without a pickup event. Check the very first held frame.
  const targets = await page.evaluate(async () => {
    const { LivePlayView } = await import('/src/scenes/ui/LivePlayView.ts');
    const { startLivePlay, stepLivePlay } = await import('/src/systems/liveplay.ts');
    const { FIELD_POSITIONS } = await import('/src/systems/geometry.ts');
    const { resolveLiveParams } = await import('/src/systems/mode.ts');
    const { ROSTER } = await import('/src/data/characters.ts');
    const { pill } = await import('/src/ui/theme.ts');
    const s = __game.scene.getScene('Schoolyard');
    const view = new LivePlayView(s, { pin: o => o, wakeSkyline() {}, look: {} });
    const params = resolveLiveParams('main', { errors: false });
    const actor = Object.assign(Object.create(__game.scene.getScene('Game')), {
      phase: 'fielding', liveView: view, liveParams: params, input: s.input,
      coach: pill(s, 480, 500, ''), demoHand: s.add.container(), localHumanBats: () => false,
      add: s.add, tweens: s.tweens, pinUI: o => o, rig: { visible: true },
    });
    function launch(fly) {
      actor.livePlay = startLivePlay({
        mode: 'defense', params, outs: 0,
        launch: { type: fly ? 'fly' : 'grounder', landing: FIELD_POSITIONS.LF,
          hangMs: fly ? 2000 : 0, rollSpeed: 200, homer: false },
        batter: { charId: ROSTER[0].id, speed: 5 },
        baseRunners: [{ base: 1, charId: ROSTER[1].id, speed: 5 }],
        defense: Object.keys(FIELD_POSITIONS).map((position, i) => ({ position, charId: ROSTER[i + 2].id })),
      });
    }
    function step(inputs = {}) {
      const play = actor.livePlay;
      stepLivePlay(play, inputs, 40, params, () => 0.9);
      for (const e of play.events) view.reactTo(e, play);
      if (play.phase === 'done') throw Error('Expected a live runner');
    }
    function held(event) {
      const play = actor.livePlay;
      while (play.ball.phase !== 'held') step();
      if (event && !play.events.some(e => e.t === event)) throw Error('Expected ' + event);
      actor.updateCoach();
      return [view.baseRings.filter(r => r.visible).length,
        view.baseRings.findIndex(r => r.lineWidth === 9) + 1 === actor.suggestedThrow(play).base];
    }
    launch(true);
    const caught = held('catch');
    step({ throwTo: { base: 3, power: 0.8 } });
    actor.updateCoach();
    const inFlight = view.baseRings.length;
    const received = held();
    view.hideBaseRings();
    launch(false);
    const pickedUp = held('pickup');
    // Watch the selected bag through a charge. It should tell a player
    // when to lift without requiring a glance at the corner meter.
    const { LIVE, COLORS } = await import('/src/config.ts');
    actor.charging = true;
    actor.chargeBase = 1;
    const charge = [0, LIVE.THROW_GREEN + 0.01].map(power => {
      actor.chargeStart = actor.time.now - power * LIVE.THROW_METER_MS;
      actor.updateCoach();
      const ring = view.baseRings[0];
      return [ring.strokeColor === COLORS.white, ring.lineWidth, actor.coach.label.text.includes('LET GO NOW')];
    });
    actor.charging = false;
    actor.showBandFeedback('perfect');
    const timing = s.children.list.find(o => o.text === 'PERFECT TIMING!');
    return { caught, inFlight, received, pickedUp, charge, timingClear: timing.y + timing.height / 2 < 60 };
  });
  assert.deepEqual(targets, {
    caught: [4, true], inFlight: 0, received: [4, true], pickedUp: [4, true], timingClear: true,
    charge: [[true, 9, false], [false, 14, true]],
  }, 'Highlight the suggested base on every possession and keep swing feedback away from the infield');
  console.log('Classic draft, help, lineup and pitch menu checks passed.');
  await page.evaluate(async () => {
    const { makeCardStack } = await import('/src/scenes/ui/EdgeCards.ts');
    const { ROSTER } = await import('/src/data/characters.ts');
    const { HUD, QUIRKS } = await import('/src/config.ts');
    const s = window.yard = __game.scene.getScene('Schoolyard');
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
    // A real pointer event carries stopPropagation. A green-light steal
    // needs no event at all. Force both draws instead of depending on the
    // full-game replay happening to put this runner on an open path.
    const { hasGreenLight } = await import('/src/systems/quirks.ts');
    const green = ROSTER.find(hasGreenLight);
    if (!green) throw Error('Missing automatic steal fixture');
    const random = Math.random;
    const token = s.runners.get(1);
    try {
      token.setData('id', green.id);
      Math.random = () => QUIRKS.GREEN_LIGHT_GO + random() * (1 - QUIRKS.GREEN_LIGHT_GO);
      s.showStealChips();
      if (s.armedSteal !== undefined) throw Error('Unexpected automatic steal');
      Math.random = () => random() * QUIRKS.GREEN_LIGHT_GO;
      s.showStealChips();
      if (s.armedSteal !== 1 || s.stealChips[0].scaleX <= 1) throw Error('Green light failed to arm');
      s.runners.set(2, s.add.container());
      s.showStealChips();
      if (s.armedSteal !== undefined) throw Error('Automatic steal into an occupied base');
      s.runners.get(2).destroy();
      s.runners.delete(2);
    } finally {
      Math.random = random;
      token.setData('id', undefined);
    }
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
        if (key === 'glove' || key === 'power') {
          const label = await page.evaluate(k =>
            (k === 'glove' ? yard.spendChips.list[0] : yard.powerBtn).list.find(o => o.type === 'Text')?.text, key);
          assert.ok(label?.includes(key.toUpperCase() + ' ON'), 'Boost must confirm on the button');
        }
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
