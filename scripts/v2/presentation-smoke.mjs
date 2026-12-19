// ---------------------------------------------------------------------------
// node scripts/v2/presentation-smoke.mjs [outDir]
//
// The presentation smoke: WHAT DOES THE GAME ACTUALLY LOOK LIKE, painted.
//
// ★ WHY THIS EXISTS WHEN 1,857 TESTS ARE GREEN. The 2026-08-24 review drove
// the live game in a browser and found the batter holding nothing, the
// pitcher throwing from a T-pose and the catcher frozen mid-blend — while
// every gate passed, because every gate asserts state, and nobody was
// asserting the PAINTED state. This script reaches each game beat with
// `devStepFixedClock` (the ui-audit's instrument), then paints real `tick()`
// frames through `devPaint` — off the fixed clock's own last instant, one sim
// step per frame, so the mixers advance deterministically with no dependence
// on a headless page's erratic rAF — and captures a screenshot plus a
// machine-readable probe of which clip each principal is actually playing.
//
// ⚠️ HEADLESS PAGES ARE TREATED AS BACKGROUNDED (see ui-audit.mjs's header):
// Disable native rAF before boot: every painted frame is an explicit
// `devPaint`. DOM readiness uses timer polling; the draft CPU still gets its
// real timeout before the pick re-arms. Continuous headless WebGL frames can
// otherwise stall compositor capture and mutate the state after its probe.
//
// ⚠️ NEVER PAINT FROM `performance.now()`. The first wall-clock tick after a
// reach carries the whole reach's wall time, clamped to 0.1s — six unsampled
// sim steps before the paint's own — and how many depended on the machine's
// load, so the same seed pumped a different game run to run and the
// fielded-or-throw beat reached a fly-out's catch and painted the plate
// (2026-09-01, on main, with every gate green). `paintclock.lint.test.js`
// keeps the wall clock out of the instruments.
//
// Exit code: non-zero when a REQUIRED expectation fails (see EXPECT below) —
// so this can gate the presentation the way audit:v2-layout gates the DOM.
//
// Coverage (three pages): the FRONT DOOR (title, draft opens, a pick hands
// the turn back), the seeded GAME (plate, delivery, pitch, between, swing at
// its own tick, live play, a fielder gloving or throwing, a throw in the
// air, a runner mid-leg, a runner waiting, the inning-break board, the half flip, a caught fly
// with its catcher still in the catch clip, and the whole game run out to
// its result), and a dedicated
// HOME-RUN page on a hunted seed. Native compositor captures keep the DOM HUD;
// a canvas-only fallback cannot establish the presentation being reviewed.
// ---------------------------------------------------------------------------

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 5179;
const GAME_URL = `http://localhost:${PORT}/v2/?play=1&seed=smoke`;
const OUT = resolve(process.argv[2] ?? join(here, '../../.smoke'));

let viteProc = null;
async function capturePage(page, path) {
  // Same capture path as capture-art-benchmark: no animation-frame settling
  // and no silent loss of HUD when Playwright's screenshot wait stalls.
  const cdp = await page.context().newCDPSession(page);
  try {
    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: false,
    });
    writeFileSync(path, Buffer.from(shot.data, 'base64'));
  } finally {
    await cdp.detach();
  }
}
function startVite() {
  const p = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: join(here, '../..'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  viteProc = p;
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('vite did not start in 30s')), 30_000);
    p.stdout.on('data', (d) => {
      if (String(d).includes('ready in')) { clearTimeout(t); res(p); }
    });
    p.on('error', rej);
  });
}

/**
 * Pump the fixed clock `step` sim steps at a time until `until(frame, view)`
 * holds, then paint `paintTicks` frames — one sim step each — off that clock.
 * A beat whose state can end within a few steps of arriving samples at
 * `step: 1`; the default six is the ui-audit's grid.
 */
const REACH = (untilSrc, paintTicks, endIsReach = false, step = 6) => `(async () => {
  const s = window.__spike;
  const until = ${untilSrc};
  // Wait for the game to START — but not when it is already OVER: scoreboard()
  // is null in both states, and a backgrounded headless page THROTTLES
  // setTimeout to ~1/minute, so spinning here after game end hangs the beat
  // for 100 throttled minutes (found the hard way; the probe script that
  // found it chunks its pumping instead).
  for (let i = 0; i < 100 && !s.scoreboard() && window.__result == null; i++)
    await new Promise((r) => setTimeout(r, 50));
  let reached = false;
  // An untilEnd beat pumps the whole rest of the game, so it gets more rope.
  for (let i = 0; i < ${Math.ceil((endIsReach ? 30000 : 8000) * (6 / step))}; i++) {
    const f = s.devStepFixedClock(${step});
    if (f && until(f, s)) {
      reached = true;
      // Who gloved a caught fly, read at the reached instant: the play is
      // over one step later and the probe could not ask the frame.
      window.__catchBy = f.play ? (f.play.events.find((e) => e.t === 'catch') || {}).fielder ?? null : null;
      break;
    }
    if (!f) { reached = ${endIsReach ? 'true' : 'reached'}; break; }
  }
  // Paint off the fixed clock: exactly ${paintTicks} more sim steps, drawn.
  s.devPaint(${paintTicks});
  const f = s.scoreboard();
  const dir = (id) => s.refs.directors.get(id);
  const catcherId = f ? Object.entries(f.defence).find(([, p]) => p === 'C')?.[0] ?? null : null;
  const probe = (id) => {
    if (!id) return null;
    const d = dir(id);
    return { id, clip: d?.playing ?? null, bat: d?.bat ? d.bat.visible : null };
  };
  return {
    reached,
    phase: f?.phase ?? 'none',
    batter: probe(f?.batterId),
    pitcher: probe(f?.pitcherId),
    catcher: probe(catcherId),
    // The kid who gloved the fly the beat reached, and what he is PLAYING
    // six frames on — the catch clip is a one-shot the director keeps
    // through the between cut, so it is the one painted proof of a catch.
    caught: probe(window.__catchBy ?? null),
    breakUp: document.body.classList.contains('inning-break'),
    // The play-end hold and the instant replay, both view-side: the hold
    // keeps the finished play painted; the replay plays the tape back and
    // raises its own chrome (body.replay). No backticks in here: this is a
    // template literal.
    hold: !!s.hold,
    replay: s.replaying === true,
    replayUp: document.body.classList.contains('replay'),
    tape: Array.isArray(s.tape) ? s.tape.length : 0,
    pitchMarker: s.refs.pitchMarker?.parent === s.refs.ball && s.refs.pitchMarker.visible,
    ball: { x: +s.refs.ball.position.x.toFixed(2), y: +s.refs.ball.position.y.toFixed(2), z: +s.refs.ball.position.z.toFixed(2), visible: s.refs.ball.visible },
    // Live-play probe: who holds the ball, whether a throw is in the air, and
    // the runner picture — the fields the live beats assert on.
    play: f?.play ? { heldBy: f.play.heldBy, throw: !!f.play.throw, done: f.play.phase === 'done', runners: f.play.runners?.length ?? 0 } : null,
    bases: f?.bases ?? null,
    half: f?.half ?? null,
    inning: f?.inning ?? null,
    // The event tap (installed before the beats run) and the end-of-game tap.
    ev: (window.__ev ?? []).reduce((m, e) => { m[e.t] = (m[e.t] ?? 0) + 1; return m; }, {}),
    hr: (window.__ev ?? []).filter((e) => e.t === 'contact' && e.hit === 'HR' && !e.foul).length,
    gameOver: (window.__result ?? null) !== null,
    callout: document.querySelector('.play-callout.is-open .play-callout__label')?.textContent ?? null,
  };
})()`;

/** name / how to reach it / how long to paint / what MUST be true there. */
const BEATS = [
  {
    name: 'plate-waiting',
    until: '(f, s) => f.phase === "windup" && !s.deliveryStarted',
    paint: 30,
    expect: (r) => [
      [r.batter?.clip === 'bat_stance', `batter waits in bat_stance (got ${r.batter?.clip})`],
      [r.batter?.bat === true, 'the batter holds a visible bat'],
      [r.callout !== 'OUT', 'the last out has cleared before the new batter steps in'],
      [r.catcher?.clip === 'catcher_squat', `catcher squats in catcher_squat (got ${r.catcher?.clip})`],
    ],
  },
  {
    name: 'delivery',
    until: '(f, s) => f.phase === "windup" && s.deliveryStarted',
    paint: 8,
    expect: (r) => [
      [
        ['pitch_windup', 'pitch_stride', 'pitch_release'].includes(r.pitcher?.clip),
        `pitcher is mid-delivery (got ${r.pitcher?.clip})`,
      ],
    ],
  },
  {
    name: 'pitch-flight',
    until: '(f, s) => f.phase === "pitch" && s.pitchElapsed > 0.12',
    paint: 4,
    expect: (r) => [
      [r.ball.visible === true, 'the pitched ball is visible'],
      [r.pitchMarker, 'the occlusion marker follows the pitched ball'],
    ],
  },
  {
    name: 'between',
    until: '(f) => f.phase === "between"',
    paint: 45,
    expect: () => [],
  },
  // --- the live-play beats: the 2026-08-24 review's blind spot, made beats.
  {
    name: 'swing',
    // Catch the batter MID-SWING. Firing on the swung-pitch EVENT is too late
    // — a whiff resolves the pitch and re-arms the next windup inside the same
    // six-tick pump (measured), so the probe lands on bat_stance. And the
    // view's `cpuSwingStarted` flag is TICK-side — it never flips while
    // devStepFixedClock pumps (measured: waiting on it drained the game). The
    // pump-visible condition is the sim's own swing preview: once
    // `pitchElapsed` passes `cpuSwingAtSec` the swing is due, and the paint
    // ticks below are what actually start the clip. CPU-batting halves only,
    // so this beat naturally waits into the bottom of the 1st.
    until:
      '(f, s) => f.phase === "pitch" && f.pitch && f.pitch.cpuSwingAtSec !== null && s.pitchElapsed >= f.pitch.cpuSwingAtSec',
    paint: 4,
    expect: (r) => [
      [
        ['swing_contact', 'swing_follow', 'swing_whiff', 'bunt'].includes(r.batter?.clip),
        `batter is mid-swing (got ${r.batter?.clip})`,
      ],
      [r.ball.visible === true, 'the pitch is still in flight under the swing'],
    ],
  },
  {
    name: 'live-play',
    until: '(f) => f.phase === "live"',
    paint: 12,
    expect: (r) => [
      [r.phase === 'live', `a ball in play goes live (got phase ${r.phase})`],
      [r.ball.visible === true, 'the live ball is visible'],
      [!r.pitchMarker, 'the pitch marker clears on contact'],
    ],
  },
  {
    name: 'fielded-or-throw',
    // A fly-out ends the play in the SAME step as the catch: the sim yields
    // exactly one live frame with the ball gloved and `playOver` already in
    // its events (`play.phase === "done"`), and the next step is `between`.
    // Every paint moves at least one step, so that frame can never be the
    // painted one — the beat asks for a hold or a throw on a play that is
    // still going (measured on the smoke seed: a grounder holds 18-28 steps
    // before the throw, a throw flies 39-47, a single's pickup holds 13).
    // Sampling one step at a time so the first such instant is the sampled
    // one, with the paint's six steps still inside it.
    until:
      '(f) => f.phase === "live" && f.play && f.play.phase === "live" && (f.play.heldBy !== null || f.play.throw)',
    step: 1,
    paint: 6,
    expect: (r) => [
      [
        r.play !== null && (r.play.heldBy !== null || r.play.throw === true),
        'a fielder gloves the ball or a throw is in the air',
      ],
    ],
  },
  {
    name: 'throw',
    // A throw in the air on a play still going — 39-47 steps of flight on
    // the smoke seed, so the paint's six stay inside it.
    until: '(f) => f.phase === "live" && f.play && f.play.phase === "live" && !!f.play.throw',
    step: 1,
    paint: 6,
    expect: (r) => [
      [r.play !== null && (r.play.throw === true || r.play.heldBy !== null), 'the throw is in the air or has arrived in a glove'],
      [r.ball.visible === true, 'the thrown ball is visible'],
    ],
  },
  {
    name: 'baserunning',
    // A kid mid-leg between bags — a runner with `to !== from` at least a
    // quarter of the way along, so the paint shows him running, not the
    // dwell at either end. Runners are the batter's own team, so the batter
    // probe's clip is the run clip when he is the one on the leg.
    until: '(f) => f.phase === "live" && f.play && f.play.phase === "live" && f.play.runners.some((r) => r.to !== r.from && r.alongFt > 0.25 * r.legFt)',
    step: 1,
    paint: 6,
    expect: (r) => [
      [r.play !== null && r.play.runners > 0, 'a runner is on the bases'],
      [
        ['run', 'run_fast', 'trot', 'slide', 'walk_on'].includes(r.batter?.clip),
        `the batter-runner is playing a running clip (got ${r.batter?.clip})`,
      ],
    ],
  },
  {
    name: 'runner-on',
    until: '(f) => f.phase === "windup" && f.bases.some(Boolean)',
    paint: 20,
    expect: (r) => [[r.bases?.some(Boolean) === true, 'a runner waits on base at the next windup']],
  },
  {
    name: 'inning-break',
    // The third out's between frame: the line-score board is DOM over the
    // park (`body.inning-break`) and the one thing re-audit #6 never saw.
    until: '(f) => f.phase === "between" && f.outs >= 3',
    paint: 6,
    expect: (r) => [[r.breakUp === true, 'the inning-break board is up (body.inning-break)']],
  },
  {
    name: 'half-flip',
    until: '(f) => f.half === "bottom"',
    paint: 30,
    expect: (r) => [
      [r.half === 'bottom', 'the inning flips to the YOU-PITCH half'],
      [r.batter?.bat === true, 'the new batter has a bat after changing sides'],
      [r.catcher?.clip === 'catcher_squat', 'the new catcher crouches clear of the plate'],
    ],
  },
  {
    name: 'fly-catch',
    // The catch frame: the sim yields exactly one live frame with the ball
    // gloved and `playOver` already in its events, so this samples one step
    // at a time and reads WHO caught it there; the paint then shows the
    // between cut with that kid still playing his catch one-shot.
    until: '(f) => f.phase === "live" && f.play && f.play.events.some((e) => e.t === "catch")',
    step: 1,
    paint: 6,
    expect: (r) => [
      [r.caught !== null && typeof r.caught.clip === 'string' && r.caught.clip.startsWith('catch'), `the fielder who gloved the fly is playing a catch clip (got ${r.caught?.clip})`],
      // Six frames on, the view is still holding the catch — BB2026 holds on
      // its catches (`actionCues.playEndHoldSec`), so the cut has not happened.
      [r.hold === true, 'the view holds on the catch before the between cut'],
    ],
  },
  // A homer depends on the seeded game containing one, so this beat pumps
  // until an HR flies OR the game ends — `optional` turns its failures into
  // warnings, and `result` below still asserts the game ENDED either way.
  // The whole seeded game must run out through the VIEW pump — the game.test
  // drain proves the sim ends; this proves the page's own driver gets there.
  {
    name: 'result',
    until: '() => window.__result !== null',
    untilEnd: true,
    paint: 30,
    expect: (r) => [
      [r.gameOver === true, 'the seeded game reaches its result without a soft-lock'],
      [(r.ev.pa ?? 0) > 10, `the game produced real plate appearances (got ${r.ev.pa ?? 0})`],
    ],
  },
];

/**
 * The front door: title and draft, on the App surface (`/v2/?seed=smoke`).
 * DOM-driven where the screens are DOM, `devStepFixedClock` for the canvas
 * behind them — the draft bench is the same renderer as the game.
 */
async function frontDoorBeats(browser, failures, report) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
    window.cancelAnimationFrame = () => {};
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const pump = (ticks) =>
    page
      .evaluate(`(() => { const s = window.__spike; s.devStepFixedClock(${ticks}); s.devPaint(10); })()`)
      .catch(() => {});
  const shoot = async (name, ok, msg) => {
    const shot = join(OUT, `${name}.png`);
    await capturePage(page, shot);
    report.push({ beat: name, shot, ok, msg });
    console.log(`  ${ok ? '✓' : '✗'} ${name.padEnd(16)} ${msg}`);
    if (!ok) failures.push(`${name}: ${msg}`);
  };
  try {
    await page.goto(`http://localhost:${PORT}/v2/?seed=smoke`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await page.waitForFunction('!!window.__spike', null, { polling: 100, timeout: 30_000 });
    await page.evaluate(
      'Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 5000))]).then(() => true)'
    );
    // Title: the hero PLAY button is the four-year-old's whole contract.
    const hero = await page.waitForFunction(() => !!document.querySelector('.screen--title .btn--hero:enabled'), null, { polling: 100, timeout: 30_000 }).catch(() => null);
    await pump(30);
    await shoot('title', hero !== null, hero ? 'PLAY offered on the title' : 'no .btn--hero on the title');
    if (!hero) return;
    // Draft: PLAY opens it, a candidate presents, PICK ME! is armed.
    // el.click() in-page, never page.click(): playwright's click waits on an
    // animation frame for its post-action settle, and this page's rAF is
    // throttled to nothing — the click lands and the await never returns.
    await page.$eval('.btn--hero', (el) => el.click());
    const pick = await page.waitForFunction(() => !!document.querySelector('.draft-preview__pick'), null, { polling: 100, timeout: 15_000 }).catch(() => null);
    await page.waitForFunction(() => {
      const portraits = [...document.querySelectorAll('img.portrait')];
      return portraits.length >= 30 && portraits.every(img => img.dataset.portraitSource === 'runtime');
    }, null, { polling: 100, timeout: 60_000 });
    await pump(30);
    await shoot('draft-open', pick !== null, pick ? 'a candidate presents with PICK ME! armed' : 'PICK ME! never armed');
    if (!pick) return;
    // Pick once: the CPU answers and the turn must come BACK (the re-arm fix
    // — the 2026-08-24 review found the draft dead after the first CPU pick).
    await page.$eval('.draft-preview__pick', (el) => el.click());
    const rearmed = await page.waitForFunction(() => !!document.querySelector('.draft-preview__pick'), null, { polling: 100, timeout: 15_000 }).catch(() => null);
    await pump(20);
    await shoot(
      'draft-pick',
      rearmed !== null,
      rearmed ? 'the CPU picked and the turn came back' : 'the draft never handed the turn back'
    );
    if (!rearmed) return;

    // Exercise the modal and field on one real pitch, with no rAF between
    // keys. A shortcut leaking through pause would spend the only swing.
    await page.$eval('.draft-head__fill', (el) => el.click());
    await page.$eval('.draft-preview .btn--hero', (el) => el.click());
    await page.$eval('.screen--team .btn--hero', (el) => el.click());
    await page.waitForFunction(() => !document.body.classList.contains('screen-open'), null, { polling: 100 });
    const pitch = await page.evaluate(() => {
      const app = window.__spike;
      for (let i = 0; i < 600; i++) {
        if (app.devStepFixedClock(1)?.phase === 'pitch') {
          app.devPaint(1);
          window.__swings = 0;
          app.game.onInput((verb) => { if (verb === 'swing') window.__swings++; });
          return true;
        }
      }
      return false;
    });
    if (!pitch) return failures.push('front-door: never reached the first pitch');
    // Rotate at release. A HUD can fit perfectly while the real ball is
    // outside the camera. Inspect the painted scene after each resize.
    for (const [width, height] of [[390, 844], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      const inFrame = await page.evaluate(() => {
        window.dispatchEvent(new Event('resize'));
        const app = window.__spike;
        app.devPaint(1);
        const { camera, refs } = app.game;
        const p = refs.ball.getWorldPosition(refs.ball.position.clone()).project(camera);
        return Math.abs(camera.aspect - innerWidth / innerHeight) < 0.01 &&
          Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && Math.abs(p.z) < 1;
      });
      await shoot(`release-${width}`, inFrame, `pitch release stays in frame at ${width}×${height}`);
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    const frozen = await page.evaluate(() =>
      !!document.querySelector('.screen--pause') && window.__swings === 0
    );
    if (!frozen) failures.push('front-door: Escape did not pause or Space swung through the menu');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    const swung = await page.evaluate(() =>
      !document.querySelector('.screen--pause') && window.__swings === 1
    );
    if (!swung) failures.push('front-door: no swing after resuming');
  } finally {
    for (const e of errors) failures.push(`front-door pageerror: ${e}`);
    await page.close().catch(() => {});
  }
}

/** Drive one ?play=1 page through `beats`. Shared by the main seeded game and
 *  the dedicated home-run page. */
async function runGameBeats(browser, url, beats, failures, report) {
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 0;
      window.cancelAnimationFrame = () => {};
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForFunction('!!window.__spike', null, { polling: 100, timeout: 30_000 });
    await page.evaluate(
      'Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 5000))]).then(() => true)'
    );
    await page.waitForFunction(() => !!window.__spike?.scoreboard(), null, { polling: 100, timeout: 30_000 });
    // Tap the sim's own event stream and the end-of-game callback. On the bare
    // play surface nothing else subscribes to either (Sound and the result
    // screens are the App's), so the taps steal from nobody.
    await page.evaluate(`window.__ev = []; window.__result = null;
      window.__spike.onSimEvent((e) => window.__ev.push(JSON.parse(JSON.stringify(e))));
      window.__spike.onGameEnd((r) => { window.__result = { awayScore: r.awayScore, homeScore: r.homeScore, innings: r.innings }; });
      true`);
    for (const beat of beats) {
      const r = await page.evaluate(REACH(beat.until, beat.paint, !!beat.untilEnd, beat.step ?? 6));
      const shot = join(OUT, `${beat.name}.png`);
      await capturePage(page, shot);
      report.push({ beat: beat.name, shot, ...r });
      const checks = beat.expect(r);
      let bad = r.reached ? checks.filter(([ok]) => !ok) : [[false, `beat unreachable (phase ${r.phase})`]];
      if (beat.optional && bad.length) {
        for (const [, msg] of bad) console.warn(`  (optional beat ${beat.name}: ${msg})`);
        bad = [];
      }
      for (const [, msg] of bad) failures.push(`${beat.name}: ${msg}`);
      const mark = bad.length ? '✗' : '✓';
      console.log(`  ${mark} ${beat.name.padEnd(16)} phase=${r.phase} batter=${r.batter?.clip} pitcher=${r.pitcher?.clip} catcher=${r.catcher?.clip} ball=${JSON.stringify(r.ball)}`);
      for (const [, msg] of bad) console.log(`      ✗ ${msg}`);
    }
    for (const e of errors) failures.push(`pageerror: ${e}`);
    await page.close().catch(() => {});
  } catch (e) {
    failures.push(`game page ${url}: ${String(e).split('\n')[0]}`);
  }
}

/**
 * The instant-replay page's beats (see main). `?replay=1` replays EVERY play
 * that has a tape. The tape is recorded from PAINTED ticks only — a replay is
 * playback of what was drawn — and the reach pumps without painting, so the
 * first beat arms it: reach the live play and paint a stretch of it. The
 * second beat then reaches the between frame after the play-end hold, and
 * the paints do the starting (the tape hands over to playback on the first
 * painted tick), which is why the reach waits on `pendingReplay`.
 */
const REPLAY_BEATS = [
  {
    name: 'replay-arm',
    // A fair ball being fielded: a foul is decided when the ball LANDS, so a
    // play whose ball has landed and is not foul is one that will last long
    // enough to tape (the smoke seed's first ball in play is a quick foul).
    until: '(f) => f.phase === "live" && f.play && f.play.landedAtSec !== null && !f.play.foul',
    paint: 24,
    expect: (r) => [[r.tape >= 12, `the painted stretch of the play is on the tape (got ${r.tape} frames)`]],
  },
  {
    name: 'replay',
    until: '(f, s) => f.phase === "between" && s.pendingReplay === true && !s.hold',
    paint: 12,
    expect: (r) => [
      [r.replay === true, 'the tape is playing back after the play-end hold'],
      [r.replayUp === true, 'the letterbox and badge are up (body.replay)'],
      [!r.pitchMarker, 'the pitch marker stays off during replay'],
      [r.phase === 'between', 'the sim is frozen on its between frame while the tape plays'],
    ],
  },
];

/** The dedicated home-run page's beats (see main). */
const HR_BEATS = [
  {
    name: 'home-run',
    until: '(f) => (window.__ev ?? []).some((e) => e.t === "contact" && e.hit === "HR" && !e.foul)',
    paint: 55,
    expect: (r) => [[r.hr > 0, "the smokeHR2 seed's home run flew out"]],
  },
];

async function main() {
  mkdirSync(OUT, { recursive: true });
  await startVite();
  const browser = await chromium.launch({ args: process.env.CI ? ['--no-sandbox'] : [] });
  const failures = [];
  const report = [];
  try {
    await frontDoorBeats(browser, failures, report);
    await runGameBeats(browser, GAME_URL, BEATS, failures, report);
    // The home run gets its own page: no seed both homers AND leaves the main
    // page's beats reachable in order, and hunting one mid-game drains the
    // game. `smokeHR2` was hunted with the chunked-pump probe — its bottom of
    // the 1st puts one over the fence. REQUIRED: a physics or park change
    // that keeps this ball in the yard should fail loudly, not silently.
    await runGameBeats(
      browser,
      `http://localhost:${PORT}/v2/?play=1&seed=smokeHR2`,
      HR_BEATS,
      failures,
      report
    );
    // The replay gets its own page too: on the main page an instrument owns
    // the clock and no replay starts unbidden (`GameView.devStepFixedClock`);
    // `?replay=1` is the deliberate exception, and it makes every play replay
    // so the beat does not depend on the seed producing a double play.
    await runGameBeats(
      browser,
      `http://localhost:${PORT}/v2/?play=1&seed=smoke&replay=1`,
      REPLAY_BEATS,
      failures,
      report
    );
  } finally {
    await browser.close().catch(() => {});
    viteProc?.kill('SIGTERM');
  }
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\n  shots + report.json in ${OUT}`);
  if (failures.length) {
    console.error(`\n${failures.length} presentation expectation(s) failed:`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  viteProc?.kill('SIGTERM');
  console.error(e);
  process.exit(1);
});
