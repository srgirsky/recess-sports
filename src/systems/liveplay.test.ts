// ---------------------------------------------------------------------------
// Headless tests for the live-play sim — scripted plays with fake inputs prove
// catches, force races, tap-to-run, CPU policies, and termination without a
// browser. Run with: npm test
// ---------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { LIVE, ERRORS, RUN2 } from '../config';
import type { Character } from '../data/types';
import { buildLaunch, resolveContact, type Launch } from './atbat';
import { resolveLiveParams, type LiveParams } from './mode';
import {
  HOME,
  FENCE_Y,
  FIRST,
  SECOND,
  THIRD,
  FOUL_SLOPE,
  FIELD_POSITIONS,
  basePos,
  FIELD_MARGIN,
  FOUL_ALLOWANCE,
  FIELD_BOTTOM_Y,
  fencePointAt,
  fenceYAtX,
  clampToField,
  dist,
  DEFAULT_GEOMETRY,
  type PositionId,
} from './geometry';
import { VENUES } from '../data/venues';
import { getFieldGeometry } from './venue';
import {
  startLivePlay,
  stepLivePlay,
  finishLivePlay,
  extraBaseAdvice,
  fieldPointerMoved,
  pointerSteers,
  rollCatch,
  rollThrowError,
  canCarryTo,
  wildSettlePoint,
  type LivePlayState,
  type LiveInputs,
  type LiveEvent,
} from './liveplay';
import { applyLivePlay, newHalfInning } from './inning';

const seq = (nums: number[]) => {
  let i = 0;
  return () => nums[i++ % nums.length];
};

const plain = (over: Partial<Character>): Character => ({
  id: 'x',
  name: 'X',
  tagline: '',
  voiceGender: 'boy',
  stats: { contact: 5, power: 5, speed: 5, pitching: 5, fielding: 5 },
  visual: { skin: 0, hair: 'short', hairColor: 0, uniform: 0, accessory: 'none' },
  ability: 'none',
  ...over,
});

const POSITIONS: PositionId[] = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
const DEFENSE = POSITIONS.map((p, i) => ({ position: p, charId: `f${i}` }));

/** Drive a play to completion with per-tick scripted inputs. */
function runPlay(
  s: LivePlayState,
  params: LiveParams,
  perTick: (s: LivePlayState) => LiveInputs,
  rng: () => number = () => 0.5,
  dt = 50
): { s: LivePlayState; events: LiveEvent[] } {
  const events: LiveEvent[] = [];
  let guard = 0;
  while (s.phase !== 'done' && guard++ < 4000) {
    s = stepLivePlay(s, perTick(s), dt, params, rng);
    events.push(...s.events);
  }
  expect(s.phase).toBe('done');
  return { s, events };
}

/**
 * Baseball's direction rules, checked every tick. A runner is only ever headed
 * at a real bag, and a batter-runner can never be aimed back at the plate.
 */
function expectLegalRunners(s: LivePlayState): void {
  for (const r of s.runners) {
    if (r.done !== null) continue;
    expect(r.to).toBeLessThanOrEqual(4);
    // Base 0 is the batter's BOX, not a destination. A batter may idle there
    // (to === from === 0) while first is still occupied, but nobody may ever
    // be RUNNING at it — that's the illegal retreat, and it's also how the
    // batter used to end a play at base 0 and vanish from the inning.
    if (r.to === 0) expect(r.from).toBe(0);
    expect(r.from >= 1 || r.isBatter).toBe(true);
  }
  for (const e of s.events) {
    if (e.t === 'out' || e.t === 'safe' || e.t === 'throw') {
      const base = e.t === 'throw' ? e.toBase : e.base;
      expect(base).toBeGreaterThanOrEqual(1);
      expect(base).toBeLessThanOrEqual(4);
    }
  }
}

/**
 * Nobody evaporates: every live runner ends standing on 1-3, so applyLivePlay
 * can place them. Exempt when the third out ended the half — the inning is
 * over and where the remaining runners stood no longer matters.
 */
function expectEveryRunnerAccountedFor(s: LivePlayState): void {
  if (s.outsBefore + s.outs >= 3) return;
  for (const r of s.runners) {
    if (r.done !== null) continue;
    expect(r.from).toBeGreaterThanOrEqual(1);
    expect(r.from).toBeLessThanOrEqual(3);
  }
}

const grounderToShort: Launch = {
  type: 'grounder',
  landing: { x: 395, y: 300 },
  hangMs: 0,
  rollSpeed: 176,
  homer: false,
};

const flyToCenter: Launch = {
  type: 'fly',
  landing: { x: 480, y: 240 },
  hangMs: 2384,
  rollSpeed: 176,
  homer: false,
};

describe('resolveContact: swing -> launch', () => {
  it('a miss is still a strike; never_strikes_out still prevents it', () => {
    expect(resolveContact('miss', plain({}), plain({}), seq([0.5])).kind).toBe('strike');
    const r = resolveContact('miss', plain({ ability: 'never_strikes_out' }), plain({}), seq([0.9, 0.5, 0.5, 0.5]));
    expect(r.kind).not.toBe('strike');
  });

  it('weak contact can still be fouled off', () => {
    expect(resolveContact('weak', plain({}), plain({}), seq([0.1])).kind).toBe('foul');
  });

  it('a crushed perfect fly clears the fence', () => {
    const slugger = plain({ stats: { contact: 5, power: 10, speed: 5, pitching: 5, fielding: 5 } });
    // q roll 0.99 (+0.35 band +0.2 power) = 1.54 > HR_Q; type roll 0.7 -> fly.
    const r = resolveContact('perfect', slugger, plain({}), seq([0.99, 0.7, 0.5]));
    expect(r.kind).toBe('inPlay');
    if (r.kind === 'inPlay') expect(r.launch.homer).toBe(true);
  });

  it('non-homer landings always stay on the field, inside the foul cone', () => {
    for (let i = 0; i < 400; i++) {
      const r = resolveContact('good', plain({}), plain({}), () => Math.random());
      if (r.kind !== 'inPlay' || r.launch.homer) continue;
      const { landing } = r.launch;
      expect(landing.y).toBeGreaterThan(fenceYAtX(DEFAULT_GEOMETRY, landing.x) - 1);
      expect(landing.y).toBeLessThan(HOME.y);
      // Inside the foul lines: |dx| grows at most ~1.2 px per px of rise.
      const rise = HOME.y - landing.y;
      expect(Math.abs(landing.x - HOME.x)).toBeLessThanOrEqual(rise * 1.21);
    }
  });
});

describe('live play: defense (the player fields)', () => {
  const kid = resolveLiveParams('kid');

  it('steering onto a grounder picks it up, and a strong throw beats the batter', () => {
    let s = startLivePlay({
      mode: 'defense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    expect(s.fielders[s.active].position).toBe('SS'); // nearest the settle point

    let threw = false;
    const { s: end, events } = runPlay(s, kid, (st) => {
      if (st.ball.phase === 'held' && !threw) {
        threw = true;
        return { throwTo: { base: 1, power: 1 } };
      }
      return { pointer: st.ball.pos };
    });

    expect(events.some((e) => e.t === 'pickup')).toBe(true);
    expect(events.some((e) => e.t === 'out' && e.base === 1)).toBe(true);
    const outcome = finishLivePlay(end);
    expect(outcome.outs).toBe(1);
    expect(outcome.batterOut).toBe(true);
    expect(outcome.bases).toEqual([false, false, false]);
  });

  it('camping under a fly catches it; runners walk back free', () => {
    let s = startLivePlay({
      mode: 'defense',
      launch: flyToCenter,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 2, charId: 'r2', speed: 5 }],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    const { s: end, events } = runPlay(s, kid, () => ({ pointer: flyToCenter.landing }));
    expect(events.some((e) => e.t === 'catch')).toBe(true);
    const outcome = finishLivePlay(end);
    expect(outcome.batterOut).toBe(true);
    expect(outcome.outs).toBe(1);
    expect(outcome.runs).toBe(0);
    expect(outcome.bases).toEqual([false, true, false]); // runner back on 2nd
  });

  it('ignoring the ball entirely still terminates (cap) and the CPU runs wild', () => {
    // Nobody fields it — magnet assist (not kid's auto) AND nobody can move,
    // so neither steering nor the idle takeover gets anyone to the ball. This
    // test is about the no-soft-lock termination cap, not about fielding.
    const noAuto: LiveParams = { ...kid, assist: 'magnet', fielderSpeed: 0 };
    let s = startLivePlay({
      mode: 'defense',
      // Lands in the SS/LF/3B gap — no fielder close enough to auto-grab it.
      launch: { ...flyToCenter, landing: { x: 335, y: 300 }, hangMs: 2186 },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 2, charId: 'r2', speed: 5 }],
      defense: DEFENSE,
      outs: 0,
      params: noAuto,
    });
    const { s: end } = runPlay(s, noAuto, () => ({}));
    expect(end.elapsed).toBeLessThanOrEqual(kid.maxPlayMs + 100);
    const outcome = finishLivePlay(end);
    // Nobody fielded it — the runner from 2nd (at least) comes around to score.
    expect(outcome.runs).toBeGreaterThanOrEqual(1);
    expect(outcome.outs).toBe(0);
  });

  it('CLASSIC: letting go of the pointer no longer freezes the fielder', () => {
    // Kid mode's 'auto' assist always self-fielded; CLASSIC's 'magnet' had no
    // fallback, so lifting the pointer left the chaser standing still and the
    // play ran out the clock with the ball lying on the grass.
    const classic = resolveLiveParams('main');
    let s = startLivePlay({
      mode: 'defense',
      launch: { ...grounderToShort, landing: { x: 335, y: 300 } },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: classic,
    });
    const startPos = { ...s.fielders[s.active].pos };
    const { s: end, events } = runPlay(s, classic, () => ({}), () => 0.9);
    expect(dist(end.fielders[end.active].pos, startPos)).toBeGreaterThan(20);
    expect(events.some((e) => e.t === 'pickup')).toBe(true);
    expect(end.elapsed).toBeLessThan(classic.maxPlayMs * 0.75);
  });

  it('a slow CPU batter is thrown out; a jackrabbit beats the same throw', () => {
    const race = (speed: number) => {
      let s = startLivePlay({
        mode: 'defense',
        launch: grounderToShort,
        batter: { charId: 'bat', speed },
        baseRunners: [],
        defense: DEFENSE,
        outs: 0,
        params: kid,
      });
      // Field it, then dawdle until 3576ms before lobbing a soft throw — slow
      // enough that only the slow runner loses the race to first. (The dawdle
      // is sized to RUNNER_SPEED: the jackrabbit reaches first at ~4.0s. Scaled
      // 1.987x with the Backyard-measured retune; see scripts/measures.json.)
      let threw = false;
      const { s: end } = runPlay(s, kid, (st) => {
        if (st.ball.phase === 'held' && !threw && st.elapsed >= 3576) {
          threw = true;
          return { throwTo: { base: 1, power: 0 } };
        }
        return st.ball.phase === 'held' ? {} : { pointer: st.ball.pos };
      });
      return finishLivePlay(end);
    };
    expect(race(1).batterOut).toBe(true);
    expect(race(10).batterOut).toBe(false);
  });
});

describe('live play: fielding assist', () => {
  const kid = resolveLiveParams('kid'); // assist: 'auto'
  const main = resolveLiveParams('main'); // assist: 'magnet'

  const start = (params: LiveParams, launch: Launch) =>
    startLivePlay({
      mode: 'defense',
      launch,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params,
    });

  it('kid mode fields a fly completely hands-free (auto assist)', () => {
    const { events } = runPlay(start(kid, flyToCenter), kid, () => ({}));
    expect(events.some((e) => e.t === 'catch')).toBe(true);
  });

  it('kid mode picks up a grounder hands-free too', () => {
    const { events } = runPlay(start(kid, grounderToShort), kid, () => ({}));
    expect(events.some((e) => e.t === 'pickup')).toBe(true);
  });

  it('an active pointer fully overrides auto — steer away and the fly drops', () => {
    const corner = { x: 60, y: 560 };
    const { s: end, events } = runPlay(start(kid, flyToCenter), kid, () => ({
      pointer: corner,
      pointerActive: true,
    }));
    expect(events.some((e) => e.t === 'catch')).toBe(false);
    // The chaser obeyed the pointer, not the ball.
    expect(dist(end.fielders[end.active].pos, clampToField(end.geo, corner))).toBeLessThan(30);
  });

  it.each([
    { params: main, q: 0.3, spray: 0.18 },
    { params: kid, q: 0.1, spray: 0.49 },
  ])('follows a bounce when a drag stays on the landing marker ($params.assist)', ({ params, q, spray }) => {
    const launch = buildLaunch({
      band: 'good', forceType: 'liner', q, typeBias: 0, rng: () => 0.5, sprayT: () => spray,
    });
    // Read the liner for a second, then drag from the fielder to the ring
    // and keep holding. The hop carries the ball far past the old ring.
    const { s, events } = runPlay(start(params, launch), params, state => ({
      pointer: state.elapsed < 1000 ? state.fielders[state.active].home : launch.landing,
      pointerActive: true,
    }));
    expect(events.some(e => e.t === 'pickup')).toBe(true);
    expect(s.elapsed).toBeLessThan(params.maxPlayMs);
    expect(s.runs).toBe(0);
  });

  it('lets a fresh drag leave the old landing ring, then ends when the last run scores', () => {
    const launch = buildLaunch({ band: 'good', forceType: 'liner', q: 0.3, typeBias: 0,
      rng: () => 0.5, sprayT: () => 0.18 });
    const { s, events } = runPlay(start(main, launch), main, state => ({
      pointer: state.elapsed < 1000 ? state.fielders[state.active].home
        : state.elapsed < 1700 ? launch.landing : FIRST,
      pointerActive: true,
    }));
    expect(events.some(e => e.t === 'pickup')).toBe(false);
    expect(s.runs).toBe(1);
    expect(s.events.map(e => e.t)).toContain('score');
    expect(finishLivePlay(s).description).toContain('INSIDE-THE-PARK HOMER!');
    expect(s.elapsed).toBeLessThan(main.maxPlayMs);
  });

  it.each([kid, main])('resumes chasing under a planted finger ($assist)', params => {
    const launch = buildLaunch({ band: 'good', forceType: 'liner', q: 0.3, typeBias: 0,
      rng: () => 0.5, sprayT: () => 0.18 });
    const startState = start(params, launch);
    const finger = { ...startState.fielders[startState.active].pos };
    const { events, s } = runPlay(startState, params, st => ({
      pointer: finger, pointerActive: pointerSteers(st, finger, true, st.elapsed, params.pickupRadius),
    }));
    expect(events.some(e => e.t === 'pickup' || e.t === 'catch')).toBe(true);
    expect(s.elapsed).toBeLessThan(params.maxPlayMs);
    expect(s.runs).toBe(0);
  });

  it('a fresh steer wins immediately, a stationary press keeps its marked landing through a bounce', () => {
    const s = start(main, flyToCenter);
    const marker = s.launch.landing;
    const idle = LIVE.ASSIST.POINTER_STALE_MS;
    const steer = (p: typeof marker, down = true, ms = idle) => pointerSteers(s, p, down, ms, main.pickupRadius);
    expect(steer(FIRST, true, 0)).toBe(true);
    expect(steer(FIRST)).toBe(false);
    expect(steer(marker)).toBe(true);
    expect(steer(marker, false)).toBe(false);
    s.ball.phase = 'rolling';
    s.heldLanding = marker;
    s.ball.pos = THIRD;
    expect(steer(marker)).toBe(true);
    expect(steer(THIRD)).toBe(true);
    expect(steer(FIRST)).toBe(false);
  });

  it('lets auto chase recover from 1px jitter, but accepts small deliberate moves', () => {
    const launch = buildLaunch({ band: 'good', forceType: 'fly', q: 0.5, typeBias: 0,
      rng: () => 0.65, sprayT: () => 0.26 });
    const anchor = { x: 140, y: 190 };
    const target = { x: 180, y: 265 };
    let lastMove = 0;
    const { s, events } = runPlay(start(main, launch), main, play => {
      const x = anchor.x + Math.floor(play.elapsed / 160) % 2;
      if (fieldPointerMoved(anchor, { ...anchor, x })) lastMove = play.elapsed;
      return { pointer: target, pointerActive: pointerSteers(play, target, true,
        play.elapsed - lastMove, main.pickupRadius) };
    }, () => 0.9, 40);
    expect(lastMove).toBe(0);
    expect(events.some(e => e.t === 'catch' || e.t === 'pickup')).toBe(true);
    expect(s.elapsed).toBeLessThan(main.maxPlayMs);
    expect(fieldPointerMoved(anchor, { ...anchor, x: 143 })).toBe(true);
  });

  it('does not revive an old chase target when the ball is picked up or relayed', () => {
    const s = start(main, grounderToShort);
    const target = { x: 710, y: 500 };
    const steer = (holder?: number, idle = 2000) =>
      pointerSteers(s, target, true, idle, main.pickupRadius, holder);
    expect(steer()).toBe(false);
    s.ball.phase = 'held';
    s.ball.heldBy = s.active;
    expect(steer()).toBe(false);
    expect(steer(s.active)).toBe(true); // deliberate carry on this possession
    const previous = s.active;
    s.ball.heldBy = (s.active + 1) % s.fielders.length;
    expect(steer(previous)).toBe(false);
    expect(steer(s.ball.heldBy, 0)).toBe(true);
  });

  it('a stale pointer yields to auto: pointerActive false behaves like no input', () => {
    const corner = { x: 60, y: 560 };
    const { events } = runPlay(start(kid, flyToCenter), kid, () => ({
      pointer: corner,
      pointerActive: false,
    }));
    expect(events.some((e) => e.t === 'catch')).toBe(true);
  });

  it('magnet bends a bad steer toward the ball, and never exceeds fielder speed', () => {
    // Steer perpendicular to the ball the whole play; compare where the
    // chaser ends up with the magnet on vs a hand-built params with blend 0.
    const off = { x: 900, y: 500 };
    const noMagnet: LiveParams = { ...main, assistBlend: 0 };
    const drive = (params: LiveParams) => {
      let s = start(params, { ...flyToCenter, hangMs: 2782 });
      let maxStep = 0;
      for (let i = 0; i < 48; i++) {
        const before = { ...s.fielders[s.active].pos };
        s = stepLivePlay(s, { pointer: off, pointerActive: true }, 50, params, () => 0.5);
        maxStep = Math.max(maxStep, dist(before, s.fielders[s.active].pos));
      }
      return { pos: s.fielders[s.active].pos, maxStep, target: s.launch.landing };
    };
    const bent = drive(main);
    const straight = drive(noMagnet);
    expect(dist(bent.pos, bent.target)).toBeLessThan(dist(straight.pos, straight.target));
    // One tick at dt=50ms can cover at most fielderSpeed * statMult * 0.05 px.
    expect(bent.maxStep).toBeLessThanOrEqual((main.fielderSpeed * 1.0 * 50) / 1000 + 0.001);
  });

  describe('the magnet weakens as the difficulty climbs', () => {
    const medium = resolveLiveParams('main', undefined, 'medium');
    const hard = resolveLiveParams('main', undefined, 'hard');

    /** Steer perpendicular to the ball for a fixed spell; how far off is the kid? */
    const missBy = (params: LiveParams) => {
      const off = { x: 900, y: 500 };
      let s = start(params, { ...flyToCenter, hangMs: 2782 });
      let maxStep = 0;
      for (let i = 0; i < 48; i++) {
        const before = { ...s.fielders[s.active].pos };
        s = stepLivePlay(s, { pointer: off, pointerActive: true }, 50, params, () => 0.5);
        maxStep = Math.max(maxStep, dist(before, s.fielders[s.active].pos));
      }
      return { miss: dist(s.fielders[s.active].pos, s.launch.landing), maxStep };
    };

    it('the same bad steer is punished more at every rung up the ladder', () => {
      // The whole point of the change: at the old flat 0.5 blend, half of every
      // step went at the landing spot no matter where you pointed, so camping
      // under a fly was automatic. Ignoring the ball must now cost you, and
      // cost you more on HARD.
      const base = missBy({ ...medium, assistBlend: LIVE.ASSIST.MAGNET_BLEND });
      // Measured at the time of writing: 5.3px off at the old flat 0.5 blend
      // (inside the 39px catch reach — the game caught it FOR you), 102px on
      // MEDIUM, 189px on HARD.
      expect(missBy(medium).miss).toBeGreaterThan(base.miss);
      expect(missBy(hard).miss).toBeGreaterThan(missBy(medium).miss);
    });

    it('a weaker magnet still cannot exceed fielder speed', () => {
      // The magnet stays a lerp of two points each within one step, so it can
      // only ever redirect — never add distance. Pinned at the new blends too.
      const cap = (hard.fielderSpeed * 1.0 * 50) / 1000 + 0.001;
      expect(missBy(hard).maxStep).toBeLessThanOrEqual(cap);
      expect(missBy(medium).maxStep).toBeLessThanOrEqual(cap);
    });

    it('HARD still ambles rather than freezing when nobody steers', () => {
      // The idle takeover starts later and runs slower on HARD, but it must
      // still exist — a frozen kid burns the play down to MAX_PLAY_MS.
      let s = start(hard, { ...grounderToShort, landing: { x: 335, y: 300 } });
      const startPos = { ...s.fielders[s.active].pos };
      const { s: end, events } = runPlay(s, hard, () => ({}), () => 0.9);
      expect(dist(end.fielders[end.active].pos, startPos)).toBeGreaterThan(20);
      expect(events.some((e) => e.t === 'pickup')).toBe(true);
      expect(end.elapsed).toBeLessThan(hard.maxPlayMs * 0.75);
    });

    it('on HARD, steering yourself still beats letting go', () => {
      // The invariant that made the idle knobs scale with the magnet: once the
      // magnet barely helps, a full-speed straight-line amble at the landing
      // spot must not out-perform actually playing.
      const chase = (steer: boolean) => {
        let s = start(hard, flyToCenter);
        const landing = { ...s.launch.landing };
        for (let i = 0; i < 40; i++) {
          s = stepLivePlay(
            s,
            steer ? { pointer: landing, pointerActive: true } : {},
            50,
            hard,
            () => 0.5
          );
        }
        return dist(s.fielders[s.active].pos, landing);
      };
      expect(chase(true)).toBeLessThan(chase(false));
    });
  });

  it('magnet never steers the kid while the ball is held (carrying is manual)', () => {
    // Get the ball into the chaser's hands, then steer to a bag — the path
    // must head exactly where the pointer points.
    let s = start(main, grounderToShort);
    let guard = 0;
    while (s.ball.phase !== 'held' && guard++ < 800) {
      s = stepLivePlay(s, { pointer: s.ball.pos, pointerActive: true }, 50, main, () => 0.5);
    }
    expect(s.ball.phase).toBe('held');
    const bag = { x: 618, y: 385 };
    const from = { ...s.fielders[s.active].pos };
    s = stepLivePlay(s, { pointer: bag, pointerActive: true }, 50, main, () => 0.5);
    const to = s.fielders[s.active].pos;
    // The step vector points at the bag (cross product ~ 0).
    const cross =
      (bag.x - from.x) * (to.y - from.y) - (bag.y - from.y) * (to.x - from.x);
    expect(Math.abs(cross)).toBeLessThan(1e-6 * dist(from, bag) * dist(from, to) + 1e-6);
  });
});

describe('live play: offense (the player runs)', () => {
  const kid = resolveLiveParams('kid');
  const main = resolveLiveParams('main');

  it('the batter auto-runs to first with zero input (no soft-lock)', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: { ...grounderToShort, landing: { x: 300, y: 240 } }, // through the infield
      batter: { charId: 'bat', speed: 8 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    const { s: end } = runPlay(s, kid, () => ({}));
    const outcome = finishLivePlay(end);
    expect(outcome.batterOut).toBe(false);
    expect(outcome.bases[0]).toBe(true); // safe at first
  });

  it('in main mode, a slow batter is forced out at first by the CPU defense', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 1 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    const { s: end, events } = runPlay(s, main, () => ({}), seq([0.5]));
    expect(events.some((e) => e.t === 'out' && e.base === 1)).toBe(true);
    expect(finishLivePlay(end).batterOut).toBe(true);
  });

  it('a tap mid-leg is a no-op; a tap while settled takes the extra base', () => {
    let s = startLivePlay({
      mode: 'offense',
      // A deep fly with a long hang: the catchable window (last 40% of flight)
      // hasn't opened when the batter settles at first, so the play is
      // guaranteed open for the second tap. (Hang sized to RUNNER_SPEED: the
      // batter's leg takes ~1.3s, the window opens at 1440ms.)
      launch: { type: 'fly', landing: { x: 790, y: 220 }, hangMs: 4769, rollSpeed: 30, homer: false },
      batter: { charId: 'bat', speed: 10 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    // Tap immediately: the batter is mid-leg to first, so nothing changes.
    s = stepLivePlay(s, { run: true }, 50, kid, () => 0.5);
    const batter = s.runners.find((r) => r.isBatter)!;
    expect(batter.to).toBe(1);

    // Walk him to first, then tap — he should take off for second.
    let guard = 0;
    while (!(batter.to === 1 && batter.from === 1) && guard++ < 1000 && s.phase !== 'done') {
      s = stepLivePlay(s, {}, 50, kid, () => 0.5);
    }
    expect(batter.from).toBe(1);
    s = stepLivePlay(s, { run: true }, 50, kid, () => 0.5);
    expect(batter.to).toBe(2);
  });

  it('forced runners go automatically; an unforced runner waits for the tap', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: { ...grounderToShort, landing: { x: 700, y: 260 } },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [
        { base: 1, charId: 'r1', speed: 5 }, // forced by the batter
        { base: 3, charId: 'r3', speed: 5 }, // NOT forced (2nd is empty)
      ],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    const r1 = s.runners.find((r) => r.charId === 'r1')!;
    const r3 = s.runners.find((r) => r.charId === 'r3')!;
    expect(r1.to).toBe(2); // already running
    expect(r3.to).toBe(3); // holding
  });
});

describe('live play: stat-driven fielders & errors', () => {
  const main = resolveLiveParams('main');

  it('rollCatch: better gloves drop less; error mult 0 never rolls the rng', () => {
    expect(rollCatch(1, 'fly', 1, () => 0.2)).toBe(false); // glove 1: 22% drop
    expect(rollCatch(10, 'fly', 1, () => 0.2)).toBe(true); // glove 10: 4%
    const boom = () => {
      throw new Error('rng must not be consumed at mult 0');
    };
    expect(rollCatch(1, 'fly', 0, boom)).toBe(true); // kid-mode byte-identity
  });

  it('rollThrowError: weak arms sail more; a maxed meter adds risk', () => {
    expect(rollThrowError(1, 0.5, 1, () => 0.12)).toBe(true); // arm 1: 16%
    expect(rollThrowError(10, 0.5, 1, () => 0.12)).toBe(false); // arm 10: 2.5%
    expect(rollThrowError(5, 1, 1, () => 0.15)).toBe(true); // overcharged: 18%
    expect(rollThrowError(5, 0.5, 1, () => 0.15)).toBe(false); // normal: 10%
  });

  it('a dropped fly leaves the batter safe and the ball live on the grass', () => {
    let s = startLivePlay({
      mode: 'defense',
      launch: flyToCenter,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    // First grab attempt muffs it (0.01 < drop chance), later rolls are clean.
    const rng = seq([0.01, 0.9]);
    const { s: end, events } = runPlay(s, main, (st) => ({ pointer: st.ball.pos }), rng);
    expect(events.some((e) => e.t === 'error' && e.kind === 'drop')).toBe(true);
    expect(events.some((e) => e.t === 'catch')).toBe(false);
    const out = finishLivePlay(end);
    expect(out.batterOut).toBe(false);
    expect(out.bases[0]).toBe(true); // reached on the error
  });

  it('a wild throw sails past the bag: no out, runners live', () => {
    let s = startLivePlay({
      mode: 'defense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 3 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    // rng: clean pickup (0.9), then the overcharged throw sails (0.05 < 18%),
    // then clean rolls for the recovery.
    const rng = seq([0.9, 0.05, 0.9]);
    let sawWild = false;
    let threw = false;
    const { s: end, events } = runPlay(
      s,
      main,
      (st) => {
        if (st.wildLoose && st.ball.phase === 'rolling') sawWild = true;
        if (st.ball.phase === 'held' && !threw) {
          threw = true;
          return { throwTo: { base: 1 as const, power: 1 } };
        }
        return { pointer: st.ball.pos };
      },
      rng
    );
    expect(events.some((e) => e.t === 'error' && e.kind === 'wild')).toBe(true);
    expect(sawWild).toBe(true);
    expect(end.wildLoose).toBeFalsy();
    expect(events.some((e) => e.t === 'out')).toBe(false);
    expect(finishLivePlay(end).batterOut).toBe(false);
  });

  it('fast fielders reach the ball sooner than slow ones', () => {
    const ticksToPickup = (speed: number) => {
      const defense = POSITIONS.map((p, i) => ({ position: p, charId: `f${i}`, speed }));
      let s = startLivePlay({
        mode: 'offense', // CPU fields
        launch: { ...grounderToShort, landing: { x: 300, y: 250 } },
        batter: { charId: 'bat', speed: 5 },
        baseRunners: [],
        defense,
        outs: 0,
        params: main,
      });
      let ticks = 0;
      while (s.phase !== 'done' && ticks++ < 1000) {
        s = stepLivePlay(s, {}, 50, main, () => 0.9);
        if (s.events.some((e) => e.t === 'pickup')) return ticks;
      }
      return Infinity;
    };
    expect(ticksToPickup(10)).toBeLessThan(ticksToPickup(1));
  });
});

describe('live play: manual baserunning (main mode)', () => {
  const main = resolveLiveParams('main');
  const kid = resolveLiveParams('kid');

  it('ends on the catch with empty bases or when the catch is the third out', () => {
    for (const outs of [0, 1, 2]) {
      const play = startLivePlay({
        mode: 'offense',
        launch: { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 2583, rollSpeed: 0, homer: false },
        batter: { charId: 'bat', speed: 5 },
        baseRunners: outs === 2 ? [{ base: 3, charId: 'r3', speed: 7 }] : [],
        outs, defense: DEFENSE, params: main,
      });
      const { s } = runPlay(play, main, () => ({}), () => 0.9);
      expect(s.flyCaught).toBe(true);
      expect(s.elapsed).toBe(s.catchAt);
      expect(s.events.map(e => e.t)).toContain('catch');
      expect(finishLivePlay(s).outs).toBe(1);
    }
  });

  it('keeps the whole decision window when someone on third could still tag up', () => {
    const play = startLivePlay({
      mode: 'offense',
      launch: { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 2583, rollSpeed: 0, homer: false },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 3, charId: 'r3', speed: 7 }],
      outs: 1, defense: DEFENSE, params: main,
    });
    const { s } = runPlay(play, main, () => ({}), () => 0.9);
    expect(s.flyCaught).toBe(true);
    expect(s.elapsed - s.catchAt).toBeGreaterThanOrEqual(RUN2.SAC_WINDOW_MS);
    expect(finishLivePlay(s).baseIds[2]).toBe('r3');
  });

  it('tag-up and score: a deep caught fly becomes a sac fly', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 2583, rollSpeed: 0, homer: false },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 3, charId: 'r3', speed: 10 }],
      outs: 0,
      defense: DEFENSE,
      params: main,
    });
    let sent = false;
    const { s: end, events } = runPlay(s, main, (st) => {
      // The moment the fly is caught, send the runner from third.
      if (st.flyCaught && !sent) {
        sent = true;
        return { sendRunner: 'r3' };
      }
      return {};
    }, () => 0.9);
    expect(events.some((e) => e.t === 'catch')).toBe(true);
    const out = finishLivePlay(end);
    expect(out.batterOut).toBe(true); // the fly out
    expect(out.runs).toBe(1); // ...but the run scores: sac fly
  });

  it('kid mode still gives the free walk-back (no doubling off, no sac flies)', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 2583, rollSpeed: 0, homer: false },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 3, charId: 'r3', speed: 8 }],
      outs: 0,
      defense: DEFENSE,
      params: kid,
    });
    const { s: end } = runPlay(s, kid, (st) => (st.flyCaught ? { sendRunner: 'r3', run: true } : {}), () => 0.9);
    const out = finishLivePlay(end);
    expect(out.runs).toBe(0); // nobody advances after a kid-mode catch
    expect(out.bases[2]).toBe(true); // runner walked back to third
  });

  it('a runner who strayed far gets doubled off on a caught fly', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 2583, rollSpeed: 0, homer: false },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 1, charId: 'r1', speed: 3 }], // slow — a bad tag-up bet
      outs: 0,
      defense: DEFENSE,
      params: main,
    });
    // Greedily send the runner from first immediately (kid gambles on the drop).
    let sent = false;
    const { s: end, events } = runPlay(s, main, (st) => {
      if (!st.flyCaught && !sent) {
        sent = true;
        return { sendRunner: 'r1' };
      }
      return {};
    }, () => 0.9);
    expect(events.filter((e) => e.t === 'out').length).toBe(2); // fly + doubled off
    expect(finishLivePlay(end).outs).toBe(2);
  });

  it('holding a runner mid-leg turns them back, and a tag can still get them', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: { ...grounderToShort, landing: { x: 700, y: 260 } },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 2, charId: 'r2', speed: 5 }], // unforced
      outs: 0,
      defense: DEFENSE,
      params: main,
    });
    // Send the runner from second, then panic and turn back — the CPU carrier
    // should hunt them down for a tag (a rundown) or they retreat safely.
    let step = 0;
    const { s: end } = runPlay(s, main, () => {
      step++;
      if (step === 3) return { sendRunner: 'r2' };
      if (step === 16) return { holdRunner: 'r2' };
      return {};
    }, () => 0.9);
    const r2 = end.runners.find((r) => r.charId === 'r2')!;
    // Either they made it back (safe at 2nd) or the tag got them — never stuck.
    expect(r2.done === 'out' || (r2.done === null && r2.from === 2) || r2.done === 'safe').toBe(true);
  });

  it('a runner turned back from the PLATE never settles standing on home', () => {
    // The play-length cap settles stragglers on "the base behind them", and
    // that used to read `r.from`. But `reverseLeg` SWAPS from/to, so a runner
    // sent home and then turned back carries from === 4 while running toward
    // third, having never touched the plate. Settling on `from` parked a live
    // runner on base 4: no run scored, and finishLivePlay writes bases[3] on a
    // 3-element tuple, so they silently vanished from the inning.
    //
    // Found via the random-spam property test below, which caught it only
    // stochastically once slower fielders (LIVE.FIELDER_RUN_RATIO) started
    // pushing plays out to maxPlayMs. Pinned deterministically here.
    // Driven at the seam, like the force-out rule below: reaching the cap with a
    // runner mid-retreat off the plate needs a play nobody ever fields, which no
    // scripted launch reliably produces. The STATE is what matters.
    const s = startLivePlay({
      mode: 'offense',
      launch: { ...grounderToShort, landing: { x: 700, y: 260 } },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 3, charId: 'r3', speed: 5 }],
      outs: 0,
      defense: DEFENSE,
      params: main,
    });
    const r3 = s.runners.find((r) => r.charId === 'r3')!;
    // Exactly what reverseLeg leaves behind: sent home (3->4), then turned back.
    // legMs matters — leave it at the settled default and the runner "arrives"
    // at third on the very next tick, settling the state before the cap can see
    // it (which is how the first draft of this test passed against the bug).
    r3.from = 4;
    r3.to = 3;
    r3.progress = 0.4;
    r3.legMs = 4000;
    s.elapsed = main.maxPlayMs - 50;
    const end = stepLivePlay(s, {}, 50, main, () => 0.9);
    expect(end.phase).toBe('done'); // the cap fired
    for (const r of end.runners) {
      if (r.done !== null) continue;
      expect(r.from).toBeGreaterThanOrEqual(1);
      expect(r.from).toBeLessThanOrEqual(3); // never parked on home
      expect(r.to).toBe(r.from); // and genuinely settled
    }
    // Nobody is dropped: every runner is out, scored, or on a real bag.
    const out = finishLivePlay(end);
    const onBase = out.bases.filter(Boolean).length;
    const retired = end.runners.filter((r) => r.done === 'out').length;
    const scored = end.runners.filter((r) => r.done === 'scored').length;
    expect(onBase + retired + scored).toBe(end.runners.length);
  });

  it('an unforced runner is NOT out just because the ball beat them to the bag', () => {
    // Tested at the seam rather than through a live race: whether a throw beats
    // a runner by a hair depends on how fast the defense happens to be, so a
    // scenario version silently turns into a different test whenever fielding
    // is tuned. The RULE is what matters — a force retires you, a mere arrival
    // does not, and the difference is exactly `isForced`.
    const arrive = (forced: boolean) => {
      const s = startLivePlay({
        mode: 'offense',
        launch: { ...grounderToShort, landing: { x: 700, y: 260 } },
        batter: { charId: 'bat', speed: 5 },
        // A runner on 1st behind them makes the runner on 2nd forced; alone,
        // they are not.
        baseRunners: forced
          ? [
              { base: 1 as const, charId: 'r1', speed: 5 },
              { base: 2 as const, charId: 'r2', speed: 5 },
            ]
          : [{ base: 2 as const, charId: 'r2', speed: 5 }],
        outs: 0,
        defense: DEFENSE,
        params: main,
      });
      const r2 = s.runners.find((r) => r.charId === 'r2')!;
      // Halfway to third, then put the ball on the bag ahead of them.
      r2.from = 2;
      r2.to = 3;
      r2.progress = 0.5;
      r2.pos = { x: 400, y: 330 };
      s.ball.phase = 'thrown';
      s.ball.throw = {
        target: { kind: 'base', base: 3 },
        from: { x: 700, y: 260 },
        t: 0,
        totalMs: 10,
      };
      stepLivePlay(s, {}, 50, main, () => 0.9);
      return r2;
    };
    expect(arrive(false).done).toBeNull(); // unforced: needs a tag, not a bag
    expect(arrive(true).done).toBe('out'); // forced: the bag is enough
  });

  it('termination property holds under random send/hold spam', () => {
    for (let i = 0; i < 240; i++) {
      const r = resolveContact(
        (['perfect', 'good', 'weak'] as const)[i % 3],
        plain({ stats: { contact: 5, power: (i % 10) + 1, speed: ((i * 3) % 10) + 1, pitching: 5, fielding: 5 } }),
        plain({}),
        () => Math.random()
      );
      if (r.kind !== 'inPlay' || r.launch.homer) continue;
      const nRunners = i % 4;
      const baseRunners = ([1, 2, 3] as const)
        .slice(0, nRunners)
        .map((b) => ({ base: b, charId: `r${b}`, speed: ((i * 7) % 10) + 1 }));
      const ids = ['bat', ...baseRunners.map((b) => b.charId)];
      let s = startLivePlay({
        mode: i % 2 === 0 ? 'offense' : 'defense',
        launch: r.launch,
        batter: { charId: 'bat', speed: ((i * 5) % 10) + 1 },
        baseRunners,
        defense: DEFENSE,
        outs: i % 3,
        params: main,
      });
      let guard = 0;
      while (s.phase !== 'done' && guard++ < 4000) {
        const inputs: LiveInputs = {};
        if (Math.random() < 0.8) inputs.pointer = { x: Math.random() * 960, y: Math.random() * 640 };
        if (Math.random() < 0.1)
          inputs.throwTo = { base: ((Math.floor(Math.random() * 4) + 1) as 1 | 2 | 3 | 4), power: Math.random() };
        if (Math.random() < 0.25) inputs.sendRunner = ids[Math.floor(Math.random() * ids.length)];
        if (Math.random() < 0.25) inputs.holdRunner = ids[Math.floor(Math.random() * ids.length)];
        s = stepLivePlay(s, inputs, 50, main, () => Math.random());
        expectLegalRunners(s);
      }
      expect(s.phase).toBe('done');
      expectEveryRunnerAccountedFor(s);
      const outcome = finishLivePlay(s);
      expect(outcome.outs).toBeGreaterThanOrEqual(0);
      expect(outcome.outs + (s.outsBefore ?? 0)).toBeLessThanOrEqual(4);
      expect(outcome.runs).toBeLessThanOrEqual(4);
    }
  });

  it('a hold aimed at the batter is a no-op — nobody runs back to the plate', () => {
    let s = startLivePlay({
      mode: 'offense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    // Let them get well up the line, then spam HOLD at the batter.
    for (let i = 0; i < 10; i++) s = stepLivePlay(s, {}, 50, main, () => 0.5);
    const bat = s.runners.find((r) => r.isBatter)!;
    expect(bat.to).toBe(1);
    const midProgress = bat.progress;
    for (let i = 0; i < 10; i++) s = stepLivePlay(s, { holdRunner: 'bat' }, 50, main, () => 0.5);
    expect(bat.from).toBe(0);
    expect(bat.to).toBe(1);
    expect(bat.progress).toBeGreaterThan(midProgress); // still going forward
  });

  it('the CPU rundown rule never turns the batter back toward home', () => {
    // The reported bug: an infielder holding the ball near the baseline used to
    // satisfy the panic test against the batter-runner, who then sprinted at the
    // plate, touched it, and was force-sent to first again — over and over.
    let s = startLivePlay({
      mode: 'defense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 4 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    let maxTo = 0;
    let guard = 0;
    while (s.phase !== 'done' && guard++ < 4000) {
      // Field it, then just stand there holding the ball in the batter's face.
      const bat = s.runners.find((r) => r.isBatter)!;
      s = stepLivePlay(s, { pointer: s.ball.phase === 'held' ? { ...bat.pos } : { ...s.ball.pos } }, 50, main, () => 0.9);
      expect(bat.to).toBeGreaterThanOrEqual(bat.from === 0 ? 0 : 1);
      expect(bat.to).not.toBe(0); // never aimed at the plate
      maxTo = Math.max(maxTo, bat.to);
    }
    const bat = s.runners.find((r) => r.isBatter)!;
    expect(bat.done === 'out' || bat.from >= 1).toBe(true);
    expect(maxTo).toBeGreaterThanOrEqual(1);
  });

  it('finishLivePlay never loses a batter stranded at the plate', () => {
    // Hand-built pathological state: if this ever happens, the batter must be
    // credited with first, not deleted from the inning with no out recorded.
    let s = startLivePlay({
      mode: 'offense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    const bat = s.runners.find((r) => r.isBatter)!;
    bat.from = 0;
    bat.to = 0;
    bat.progress = 0;
    bat.done = null;
    const outcome = finishLivePlay(s);
    expect(outcome.batterOut).toBe(false);
    expect(outcome.bases[0]).toBe(true);
    expect(outcome.baseIds[0]).toBe('bat');
  });

  it('the max-play backstop settles the batter on first, never at the plate', () => {
    // "Stragglers settle on the base behind them" has no meaning for a batter —
    // behind them is the box. Drive the clock to the cap with the batter still
    // on the leg out of it and check they're credited with first.
    const frozen: LiveParams = { ...main, assist: 'magnet', assistBlend: 0 };
    let s = startLivePlay({
      mode: 'defense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 1 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: frozen,
    });
    s.elapsed = frozen.maxPlayMs - 50;
    const bat = s.runners.find((r) => r.isBatter)!;
    bat.from = 0;
    bat.to = 1;
    bat.progress = 0.3;
    s = stepLivePlay(s, {}, 50, frozen, () => 0.9);
    expect(s.phase).toBe('done');
    expect(bat.done).toBeNull();
    expect(bat.from).toBe(1);
    expectEveryRunnerAccountedFor(s);
    expect(finishLivePlay(s).bases[0]).toBe(true);
  });
});

describe('live play: the cutoff relay (CPU defense)', () => {
  const main = resolveLiveParams('main');
  const kid = resolveLiveParams('kid');

  /**
   * A liner that LANDS deep in the left-centre gap — the ball the relay exists
   * for. The landing spot matters: it sits ~93px from LF and ~104px from CF,
   * and a CPU outfielder covers only ~60px in this hang, so neither can reach
   * it and the ball actually falls in. Put it 10px from a post instead and the
   * fielder catches it, the relay never arms, and the test silently checks
   * nothing.
   */
  const gapLanded: Launch = {
    type: 'liner',
    landing: { x: 380, y: 201 },
    hangMs: 1413,
    rollSpeed: 145,
    homer: false,
  };

  const drive = (launch: Launch, params: LiveParams, inputs: LiveInputs = {}) => {
    const s = startLivePlay({
      mode: 'offense',
      launch,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      outs: 0,
      defense: DEFENSE,
      params,
    });
    return runPlay(s, params, () => inputs, () => 0.5);
  };

  it('relays a ball that reached the outfield instead of throwing to first', () => {
    const { s, events } = drive(gapLanded, main);
    expect(events.some((e) => e.t === 'relay')).toBe(true);
    // The whole point: no play is ever made on the batter at first.
    expect(events.some((e) => e.t === 'out' && e.base === 1)).toBe(false);
    const bat = s.runners.find((r) => r.charId === 'bat')!;
    expect(bat.done).not.toBe('out');
    expect(bat.from).toBeGreaterThanOrEqual(2); // at least a double
  });

  it('keeps the cutoff on a wall hit even when the center fielder could run into direct range during the gather', () => {
    const initial = startLivePlay({
      mode: 'offense', launch: { ...gapLanded, landing: { x: 550, y: 201 } },
      batter: { charId: 'bat', speed: 5 }, baseRunners: [], outs: 0,
      defense: DEFENSE.map(f => ({ ...f, speed: 7 })), params: main,
    });
    const { events } = runPlay(initial, main, () => ({}), () => 0.5, 20);
    expect(events).toContainEqual({ t: 'carom' });
    expect(events.some(e => e.t === 'relay')).toBe(true);
    expect(events).toContainEqual({ t: 'safe', base: 1, runner: 'bat' });
  });

  it('marks only a genuine automatic relay turn and clears the reason on a return tap', () => {
    const s = startLivePlay({
      mode: 'offense', launch: gapLanded, batter: { charId: 'bat', speed: 5 },
      baseRunners: [], outs: 0, defense: DEFENSE, params: main,
    });
    const bat = s.runners[0];
    for (let i = 0; i < 200 && !bat.autoAdvance; i++) stepLivePlay(s, {}, 50, main, () => 0.5);
    expect([bat.from, bat.to, bat.autoAdvance]).toEqual([1, 2, 'relay']);
    for (let i = 0; i < 4; ++i) stepLivePlay(s, {}, 50, main, () => 0.5);
    stepLivePlay(s, { holdRunner: 'bat' }, 50, main, () => 0.5);
    expect([bat.from, bat.to, bat.autoAdvance]).toEqual([2, 1, undefined]);
    runPlay(s, main, () => ({}));
    expect(bat.from).toBe(1);
    expect(finishLivePlay(s)).toMatchObject({ hitBases: 1, description: 'HIT! SAFE AT 1ST!' });
  });

  it.each([false, true])('protects an automatic double, then contests a third-base send (wild relay: %s)', wild => {
    const s = startLivePlay({
      mode: 'offense', launch: gapLanded, batter: { charId: 'bat', speed: 4 },
      baseRunners: [], outs: 1, defense: DEFENSE, params: main,
    });
    const bat = s.runners.find(r => r.isBatter)!;
    // Miss only the final throw back to the mound. A quick recovery used
    // to let the CPU tag the auto-runner it would concede on a clean throw.
    const rng = () => wild && s.relay?.legs === 1 && !s.relay.delivered ? 0 : 0.5;
    let missed = false;
    for (let i = 0; i < 200 && !s.relay?.delivered; ++i) {
      stepLivePlay(s, {}, 40, main, rng);
      missed ||= s.events.some(e => e.t === 'error' && e.kind === 'wild');
    }
    expect(missed).toBe(wild);
    expect(s.relay?.committed).toEqual([{ id: 'bat', to: 2 }]);
    expect([bat.from, bat.to, bat.autoAdvance]).toEqual([1, 2, 'relay']);
    stepLivePlay(s, { queueRunner: 'bat' }, 40, main, rng);
    const { events } = runPlay(s, main, () => ({}), rng, 40);
    expect(events).toContainEqual({ t: 'safe', runner: 'bat', base: 2 });
    expect(events).toContainEqual({ t: 'out', runner: 'bat', base: 3 });
    expect(finishLivePlay(s)).toMatchObject({ batterOut: true, hitBases: 2, outs: 1 });
    expect(s.relay?.committed).toEqual([]);
  });

  it('lets both automatic runners finish when the final relay goes wild', () => {
    const s = startLivePlay({
      mode: 'offense', launch: gapLanded, batter: { charId: 'bat', speed: 4 },
      baseRunners: [{ base: 2, charId: 'lead', speed: 6 }], outs: 1, defense: DEFENSE, params: main,
    });
    const { events } = runPlay(s, main, () => ({}),
      () => s.relay?.legs === 1 && !s.relay.delivered ? 0 : 0.5, 40);
    expect(events).toContainEqual(expect.objectContaining({ t: 'error', kind: 'wild' }));
    expect(events.some(e => e.t === 'throw')).toBe(false);
    expect(finishLivePlay(s)).toMatchObject({ outs: 0, baseIds: [null, 'bat', 'lead'] });
  });

  it('resumes the tag chase if a runner reverses away from the conceded bag', () => {
    const s = startLivePlay({
      mode: 'offense', launch: gapLanded, batter: { charId: 'bat', speed: 4 },
      baseRunners: [], outs: 0, defense: DEFENSE, params: main,
    });
    const step = (inputs: LiveInputs = {}) => stepLivePlay(s, inputs, 40, main, () => 0.5);
    for (let i = 0; i < 200 && !s.relay?.delivered; ++i) step();
    expect(s.relay?.committed).toEqual([{ id: 'bat', to: 2 }]);
    const carrier = s.fielders[s.ball.heldBy!];
    const before = { ...carrier.pos };
    step({ holdRunner: 'bat' });
    expect(s.runners[0].to).toBe(1);
    expect(carrier.pos).toEqual(before);
    step();
    expect(carrier.pos).not.toEqual(before);
    runPlay(s, main, () => ({}));
    expect(s.relay?.committed).toEqual([]);
  });

  it('never records an out on a relay leg', () => {
    // The safety argument, asserted rather than described: arriveThrow's
    // fielder branch returns before the runner loop, so outs cannot happen
    // while a throw is aimed at a teammate.
    const s0 = startLivePlay({
      mode: 'offense',
      launch: gapLanded,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 1, charId: 'r1', speed: 5 }],
      outs: 0,
      defense: DEFENSE,
      params: main,
    });
    let s = s0;
    let guard = 0;
    while (s.phase !== 'done' && guard++ < 4000) {
      const before = s.outs;
      const relayInFlight =
        s.ball.phase === 'thrown' && s.ball.throw?.target.kind === 'fielder';
      s = stepLivePlay(s, {}, 50, main, () => 0.5);
      if (relayInFlight) expect(s.outs).toBe(before);
    }
  });

  it('ends the relay at the pitcher — MAX_LEGS, and leg 2 is not a self-throw', () => {
    // Leg 2 used to target the cutoff man again: a zero-length throw that
    // arrived instantly and spent none of the time the relay exists to spend.
    const { s, events } = drive(gapLanded, main);
    expect(s.relay?.legs).toBeLessThanOrEqual(LIVE.RELAY.MAX_LEGS);
    expect(events.filter((e) => e.t === 'relay').length).toBeLessThanOrEqual(LIVE.RELAY.MAX_LEGS);
    expect(s.relay?.delivered).toBe(true);
    // The last leg goes home, so the pitcher finishes with it.
    expect(s.fielders[s.ball.heldBy ?? -1]?.position).toBe('P');
  });

  it('concedes only the leg a runner was already on, not the whole play', () => {
    // Keyed on the runner id ALONE the concession never expired: the defense
    // stopped playing for the rest of the play and a gap ball became an
    // inside-the-park home run. It only shows against a runner who keeps
    // pushing, so this drives a relentless send — the concession must cover the
    // ONE conceded leg and then re-arm the defense.
    const { s } = drive(gapLanded, main, { sendRunner: 'bat' });
    for (const c of s.relay?.committed ?? []) {
      expect(typeof c.id).toBe('string');
      expect(c.to).toBeGreaterThanOrEqual(1);
    }
    const bat = s.runners.find((r) => r.charId === 'bat')!;
    expect(bat.done, 'a runner who never stops must eventually be retired').toBe('out');
  });

  it('a caught fly never relays — the sac-fly and doubling-off work is untouched', () => {
    const caught: Launch = {
      type: 'fly',
      landing: { x: 480, y: 235 },
      hangMs: 2875,
      rollSpeed: 0,
      homer: false,
    };
    const { s, events } = drive(caught, main);
    expect(s.flyCaught).toBe(true);
    expect(events.some((e) => e.t === 'relay')).toBe(false);
    expect(s.relay).toBeUndefined();
  });

  it('kid mode never relays', () => {
    const { s, events } = drive(gapLanded, kid, { run: true });
    expect(events.some((e) => e.t === 'relay')).toBe(false);
    expect(s.relay).toBeUndefined();
  });

  it('a routine infield grounder is still thrown out at first', () => {
    // The guard for "the infield path is byte-identical": grounderToShort
    // settles at 1.18 legs, comfortably inside RELAY.DEPTH_LEGS.
    const { s, events } = drive(grounderToShort, main);
    expect(events.some((e) => e.t === 'relay')).toBe(false);
    expect(s.runners.find((r) => r.charId === 'bat')!.done).toBe('out');
  });
});

describe('live play: bounces & fence caroms', () => {
  // Assist fully off: the ball is left alone to do physics.
  const params: LiveParams = { ...resolveLiveParams('kid'), assist: 'magnet', assistBlend: 0 };

  const start = (launch: Launch, geo = DEFAULT_GEOMETRY) => {
    const s = startLivePlay({
      mode: 'defense',
      launch,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params,
      geo,
    });
    // Physically stand the defense behind the plate, far from any ball these
    // tests hit. Steering them away with `parked` alone is NOT enough: it only
    // moves them at fielderSpeed, so how far they clear depends on a tuning
    // constant. The wall liner lands 3px from CF's post, and once
    // LIVE.FIELDER_RUN_RATIO dropped fielders to runner speed, CF no longer got
    // out of its own way and caught the ball instead of letting it carom. These
    // tests watch the BALL's physics; the defense must be irrelevant to them.
    for (const f of s.fielders) f.pos = { x: 480, y: 560 };
    return s;
  };

  // ...and keep steering them at that same corner, so nobody wanders back.
  // (Only the active chaser can field it.)
  const parked = { pointer: { x: 480, y: 560 }, pointerActive: true };

  /** Step until the ball is settled (or the play ends); returns the trace. */
  const settle = (s: LivePlayState) => {
    const trace: { pos: { x: number; y: number }; height: number; events: LiveEvent[] }[] = [];
    let guard = 0;
    while (guard++ < 800 && s.phase !== 'done') {
      s = stepLivePlay(s, parked, 25, params, () => 0.5);
      trace.push({ pos: { ...s.ball.pos }, height: s.ball.height, events: [...s.events] });
      if (s.ball.phase === 'rolling' && s.ball.rollV === 0 && !s.ball.hop && s.landedAt > 0) break;
    }
    return { s, trace };
  };

  const gapLiner: Launch = {
    type: 'liner',
    landing: { x: 480, y: 300 },
    hangMs: 1788,
    rollSpeed: 151,
    homer: false,
  };

  it('a landed liner hops past its landing spot, hops diminish, and it settles', () => {
    const { s, trace } = settle(start(gapLiner));
    const landIdx = trace.findIndex((t) => t.events.some((e) => e.t === 'land'));
    expect(landIdx).toBeGreaterThanOrEqual(0);
    const afterLand = trace.slice(landIdx + 1);
    // It traveled beyond the landing point...
    expect(dist(s.ball.pos, gapLiner.landing)).toBeGreaterThan(20);
    // ...with bounded, diminishing hop height...
    const peak = Math.max(...afterLand.map((t) => t.height));
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(LIVE.BOUNCE.FIRST_HOP_H + 1e-9);
    // ...and it came to rest (settled, flat, done hopping).
    expect(s.ball.rollV).toBe(0);
    expect(s.ball.height).toBe(0);
    expect(s.ball.hop).toBeUndefined();
  });

  it('identical kid-mode sims are byte-identical, bounces included', () => {
    let a = start(gapLiner);
    let b = start(gapLiner);
    for (let i = 0; i < 400; i++) {
      a = stepLivePlay(a, parked, 25, params, () => 0.5);
      b = stepLivePlay(b, parked, 25, params, () => 0.5);
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      if (a.phase === 'done') break;
    }
  });

  it('livelier ground = longer bounce-out: blacktop > park > sandlot', () => {
    const travel = (geo = DEFAULT_GEOMETRY) =>
      dist(settle(start(gapLiner, geo)).s.ball.pos, gapLiner.landing);
    const park = travel();
    const blacktop = travel(getFieldGeometry(VENUES.blacktop));
    const sandlot = travel(getFieldGeometry(VENUES.sandlot));
    expect(blacktop).toBeGreaterThan(park);
    expect(park).toBeGreaterThan(sandlot);
  });

  it('a hot liner at the wall caroms back into play — a live double off the fence', () => {
    // Lands 20px in front of the center-field wall, still moving fast.
    const wall = fenceYAtX(DEFAULT_GEOMETRY, 480);
    const hot: Launch = {
      type: 'liner',
      landing: { x: 480, y: wall + 20 },
      hangMs: 1192,
      rollSpeed: 151,
      homer: false,
    };
    const { s, trace } = settle(start(hot));
    expect(trace.some((t) => t.events.some((e) => e.t === 'carom'))).toBe(true);
    // Never past the wall from the carom on, and it settles heading home-ward.
    for (const t of trace) {
      expect(t.pos.y).toBeGreaterThanOrEqual(fenceYAtX(DEFAULT_GEOMETRY, t.pos.x) + 4 - 0.001);
    }
    expect(s.ball.pos.y).toBeGreaterThan(wall + 4);
  });

  it('caroms keep the ball in-bounds across every venue and spray direction', () => {
    for (const v of Object.values(VENUES)) {
      const geo = getFieldGeometry(v);
      for (const t of [0.15, 0.35, 0.5, 0.65, 0.85]) {
        const at = fencePointAt(geo, t);
        const hot: Launch = {
          type: 'liner',
          landing: { x: at.x, y: at.y + 18 },
          hangMs: 1093,
          rollSpeed: 151,
          homer: false,
        };
        const { trace } = settle(start(hot, geo));
        for (const step of trace) {
          expect(step.pos.y).toBeGreaterThanOrEqual(fenceYAtX(geo, step.pos.x) + 4 - 0.001);
        }
      }
    }
  });

  it('grounders never hop — they roll exactly like before', () => {
    const { trace } = settle(start(grounderToShort));
    for (const t of trace) expect(t.height).toBe(0);
  });
});

describe('live play: who chases it', () => {
  const kid = resolveLiveParams('kid');
  const main = resolveLiveParams('main');
  const grounder = (settle: { x: number; y: number }, q = 0.8): Launch => ({
    type: 'grounder',
    landing: settle,
    hangMs: 0,
    rollSpeed: 81 + q * 40,
    homer: false,
  });
  const chaserFor = (launch: Launch, params: LiveParams) =>
    startLivePlay({
      mode: 'defense',
      launch,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params,
    });

  it('sends an infielder — not the right fielder — after a grounder up the right side', () => {
    // The reported bug. A hard grounder through the 1B-2B hole SETTLES in
    // shallow right, so "nearest the settle point" elected RF while the ball
    // rolled through the second baseman's feet a second and a half earlier.
    for (const params of [kid, main]) {
      const s = chaserFor(grounder({ x: 613, y: 203 }, 0.9), params);
      const pos = s.fielders[s.active].position;
      expect(pos, `mode ${params.manualBaserunning ? 'main' : 'kid'}`).not.toBe('RF');
      expect(pos).not.toBe('P'); // ...and not the pitcher-vacuum either
      expect(['2B', '1B', 'SS']).toContain(pos);
    }
  });

  it('lets the pitcher field a direct grounder headed for CF, without taking the gaps', () => {
    for (const params of [kid, main]) {
      const s = chaserFor(grounder({ x: 483, y: 224 }), params);
      expect(s.fielders[s.active].position).toBe('P');
      for (let n = 0; n < 60 && s.ball.phase === 'rolling'; n++) {
        stepLivePlay(s, {}, 40, params, () => 0.9);
      }
      expect(s.ball.phase).toBe('held');
      expect(s.fielders[s.active].position).toBe('P');
      const gap = chaserFor(grounder({ x: 556, y: 224 }), params);
      expect(gap.fielders[gap.active].position).not.toBe('P');
    }
  });

  it('still gives the pitcher a real comebacker', () => {
    for (const params of [kid, main]) {
      const s = chaserFor(grounder({ x: 480, y: 380 }, 0), params);
      expect(s.fielders[s.active].position).toBe('P');
    }
  });

  it('leaves a ball rolling straight at a fielder to that fielder', () => {
    // Nobody charges across in front of the kid it's hit at.
    for (const params of [kid, main]) {
      const s = chaserFor(grounder({ x: 405, y: 300 }, 0.5), params);
      expect(s.fielders[s.active].position).toBe('SS');
    }
  });

  it('camps the nearest outfielder under a deep fly', () => {
    for (const params of [kid, main]) {
      const s = chaserFor(
        { type: 'fly', landing: { x: 700, y: 235 }, hangMs: 4000, rollSpeed: 100, homer: false },
        params
      );
      expect(s.fielders[s.active].position).toBe('RF');
    }
  });

  it('hands the ball to whoever actually has it', () => {
    // phase 'held' => heldBy === active. Before, a completed throw left the
    // player steering a kid with empty hands who could not carry it anywhere.
    let s = startLivePlay({
      mode: 'defense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    let threw = false;
    let guard = 0;
    while (s.phase !== 'done' && guard++ < 4000) {
      const inputs: LiveInputs =
        s.ball.phase === 'held' && !threw
          ? ((threw = true), { throwTo: { base: 1 as const, power: 1 } })
          : { pointer: s.ball.pos };
      s = stepLivePlay(s, inputs, 50, kid, () => 0.9);
      if (s.ball.phase === 'held') expect(s.ball.heldBy).toBe(s.active);
    }
    expect(threw).toBe(true);
  });

  it('hands over when a wild throw dies next to a different kid', () => {
    let s = startLivePlay({
      mode: 'defense',
      launch: grounderToShort,
      batter: { charId: 'bat', speed: 3 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    let threw = false;
    let guard = 0;
    const seen = new Set<number>();
    while (s.phase !== 'done' && guard++ < 4000) {
      const inputs: LiveInputs =
        s.ball.phase === 'held' && !threw
          ? ((threw = true), { throwTo: { base: 1 as const, power: 1 } })
          : {};
      // rng: clean pickup, then a wild throw, then clean.
      s = stepLivePlay(s, inputs, 50, main, seq([0.9, 0.05, 0.9]));
      seen.add(s.active);
    }
    // Somebody other than the original chaser got involved, and the play
    // resolved rather than burning down the clock with an orphaned ball.
    expect(seen.size).toBeGreaterThan(1);
    expect(s.elapsed).toBeLessThan(main.maxPlayMs * 0.75);
  });

  it('does not flicker: handovers are rare and never mid-reach', () => {
    for (let i = 0; i < 60; i++) {
      const r = resolveContact('good', plain({}), plain({}), () => Math.random());
      if (r.kind !== 'inPlay' || r.launch.homer) continue;
      let s = startLivePlay({
        mode: 'defense',
        launch: r.launch,
        batter: { charId: 'bat', speed: 5 },
        baseRunners: [],
        defense: DEFENSE,
        outs: 0,
        params: main,
      });
      let switches = 0;
      let lastAt = -Infinity;
      let guard = 0;
      while (s.phase !== 'done' && guard++ < 4000) {
        const before = s.active;
        const wasClose = dist(s.fielders[before].pos, s.ball.pos) <= LIVE.CHASE.KEEP_RADIUS;
        s = stepLivePlay(s, { pointer: s.ball.pos }, 50, main, () => 0.9);
        if (s.active !== before && s.ball.phase !== 'held') {
          switches++;
          // A kid already on the ball never has it taken away mid-reach.
          expect(wasClose).toBe(false);
          expect(s.elapsed - lastAt).toBeGreaterThanOrEqual(LIVE.CHASE.SWITCH_COOLDOWN_MS);
          lastAt = s.elapsed;
        }
      }
      expect(switches).toBeLessThanOrEqual(6);
    }
  });

  it('consumes no rng — two identical sims stay byte-identical', () => {
    const run = (launch: Launch) => {
      let s = startLivePlay({
        mode: 'defense',
        launch,
        batter: { charId: 'bat', speed: 5 },
        baseRunners: [{ base: 1, charId: 'r1', speed: 5 }],
        defense: DEFENSE,
        outs: 0,
        params: kid,
      });
      const frames: string[] = [];
      let guard = 0;
      while (s.phase !== 'done' && guard++ < 4000) {
        s = stepLivePlay(s, {}, 50, kid, () => 0.5);
        frames.push(JSON.stringify({ a: s.active, b: s.ball.pos, c: s.chase?.point }));
      }
      return frames.join('|');
    };
    expect(run(grounder({ x: 613, y: 203 }, 0.9))).toBe(run(grounder({ x: 613, y: 203 }, 0.9)));
    expect(run(flyToCenter)).toBe(run(flyToCenter));
  });
});

describe('live play: a wild throw always leaves the ball retrievable', () => {
  // The bug: 1B and 3B sit exactly ON the foul lines, so a straight-line
  // OVERSHOOT_PX sail landed up to ~72px outside the region clampToField lets
  // fielders occupy. The chaser then pressed against the boundary for the rest
  // of the play — 20+ seconds of dead air, every ~10th throw.
  const ORIGINS = Object.entries(FIELD_POSITIONS) as Array<[PositionId, { x: number; y: number }]>;
  const BASES = [1, 2, 3, 4] as const;

  it('rests inside the field for every origin x base x venue', () => {
    for (const v of Object.values(VENUES)) {
      const geo = getFieldGeometry(v);
      for (const [, from] of ORIGINS) {
        for (const b of BASES) {
          const p = wildSettlePoint(geo, from, basePos(b));
          const where = `${v.id} ${from.x},${from.y} -> base ${b}`;
          expect(p.y, where).toBeGreaterThanOrEqual(fenceYAtX(geo, p.x) + 4 - 0.001);
          expect(p.y, where).toBeLessThanOrEqual(FIELD_BOTTOM_Y + 0.001);
          expect(Math.abs(p.x - HOME.x), where).toBeLessThanOrEqual(
            FOUL_SLOPE * Math.max(0, HOME.y - p.y) + FOUL_ALLOWANCE + 0.001
          );
        }
      }
    }
  });

  it('rests within a fielder’s pickup reach of somewhere they may stand', () => {
    for (const v of Object.values(VENUES)) {
      const geo = getFieldGeometry(v);
      for (const [, from] of ORIGINS) {
        for (const b of BASES) {
          const p = wildSettlePoint(geo, from, basePos(b));
          // clampToField at FIELD_MARGIN is the nearest LEGAL fielder spot.
          expect(dist(p, clampToField(geo, p)), `${v.id} base ${b}`).toBeLessThan(LIVE.PICKUP_RADIUS);
        }
      }
    }
  });

  it('the worst case (CF -> 3B) is recovered, not orphaned for 20 seconds', () => {
    // Measured as the furthest out of bounds before the clamp: the ball came to
    // rest ~72px outside anywhere a fielder may stand, so the chaser pressed
    // against the boundary until MAX_PLAY_MS with runners circling.
    const main = resolveLiveParams('main');
    let s = startLivePlay({
      mode: 'defense',
      launch: { type: 'grounder', landing: { x: 480, y: 250 }, hangMs: 0, rollSpeed: 110, homer: false },
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [{ base: 2, charId: 'r2', speed: 5 }],
      defense: DEFENSE,
      outs: 0,
      params: main,
    });
    // Field it, then heave it wildly across the diamond to third — and after
    // that give NO input at all, so the recovery has to come from the idle
    // takeover finding a ball that used to be unreachable.
    let threw = false;
    let guard = 0;
    let last = s;
    while (s.phase !== 'done' && guard++ < 4000) {
      const inputs: LiveInputs =
        s.ball.phase === 'held' && !threw
          ? ((threw = true), { throwTo: { base: 3 as const, power: 1 } })
          : threw
            ? {}
            : { pointer: { ...s.ball.pos } };
      // rng: clean pickup, then the throw sails, then clean.
      s = stepLivePlay(s, inputs, 50, main, seq([0.9, 0.02, 0.9]));
      last = s;
    }
    expect(threw).toBe(true);
    expect(last.phase).toBe('done');
    // Recovered rather than timed out, and it ended in someone's glove.
    expect(last.elapsed).toBeLessThan(main.maxPlayMs * 0.75);
    expect(last.ball.phase).toBe('held');
  });

  it('still sails — a corner bag is as costly as one up the middle', () => {
    // Plain clamping would truncate the sail to ~26px at 1B/3B while leaving
    // the full 64px at 2B/home, making wild throws to the corners cheap.
    const geo = getFieldGeometry(VENUES.park);
    for (const [, from] of ORIGINS) {
      for (const b of BASES) {
        const sail = dist(wildSettlePoint(geo, from, basePos(b)), basePos(b));
        expect(sail).toBeGreaterThan(ERRORS.OVERSHOOT_PX * 0.9);
      }
    }
  });
});

describe('live play: folding into the inning', () => {
  it('applyLivePlay lands outs/runs/bases and resets the count', () => {
    const prev = newHalfInning();
    prev.outs = 1;
    prev.count = { balls: 2, strikes: 1 };
    const applied = applyLivePlay(prev, {
      outs: 1,
      runs: 2,
      bases: [true, false, false],
      baseIds: ['bat', null, null],
      batterOut: false,
      flyCaught: false,
      description: 'x',
    });
    expect(applied.state.outs).toBe(2);
    expect(applied.state.runs).toBe(2);
    expect(applied.runsScored).toBe(2);
    expect(applied.state.bases).toEqual([true, false, false]);
    expect(applied.state.count).toEqual({ balls: 0, strikes: 0 });
    expect(applied.batterDone).toBe(true);
  });
});

describe('live play: termination property', () => {
  it('random launches + random inputs always finish, with sane outs/runs', () => {
    const kid = resolveLiveParams('kid');
    const main = resolveLiveParams('main');
    for (let i = 0; i < 400; i++) {
      const params = i % 2 === 0 ? kid : main;
      const mode = i % 3 === 0 ? 'offense' : ('defense' as const);
      const r = resolveContact(
        (['perfect', 'good', 'weak'] as const)[i % 3],
        plain({ stats: { contact: 5, power: (i % 10) + 1, speed: ((i * 3) % 10) + 1, pitching: 5, fielding: 5 } }),
        plain({}),
        () => Math.random()
      );
      if (r.kind !== 'inPlay' || r.launch.homer) continue;
      const nRunners = i % 4; // 0-3 runners aboard
      const baseRunners = ([1, 2, 3] as const)
        .slice(0, nRunners)
        .map((b) => ({ base: b, charId: `r${b}`, speed: ((i * 7) % 10) + 1 }));
      let s = startLivePlay({
        mode: mode as 'offense' | 'defense',
        launch: r.launch,
        batter: { charId: 'bat', speed: ((i * 5) % 10) + 1 },
        baseRunners,
        defense: DEFENSE,
        outs: i % 3,
        params,
      });
      let guard = 0;
      while (s.phase !== 'done' && guard++ < 4000) {
        const inputs: LiveInputs = {};
        if (Math.random() < 0.8) inputs.pointer = { x: Math.random() * 960, y: Math.random() * 640 };
        if (Math.random() < 0.1)
          inputs.throwTo = { base: ((Math.floor(Math.random() * 4) + 1) as 1 | 2 | 3 | 4), power: Math.random() };
        if (Math.random() < 0.2) inputs.run = true;
        s = stepLivePlay(s, inputs, 50, params, () => Math.random());
      }
      expect(s.phase).toBe('done');
      const outcome = finishLivePlay(s);
      expect(s.outsBefore + outcome.outs).toBeLessThanOrEqual(3);
      expect(outcome.runs).toBeLessThanOrEqual(nRunners + 1);
      expect(outcome.runs).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('live play: geometry sanity', () => {
  it('first base screen position is where runners race to', () => {
    // A tripwire for anyone moving the diamond: the sim and the scene share
    // these coordinates, so a change here changes gameplay, not just pixels.
    expect(FIRST).toEqual({ x: 618, y: 385 });
  });

  it('the bases sit exactly on the foul lines', () => {
    expect(FIRST.x - HOME.x).toBeCloseTo(FOUL_SLOPE * (HOME.y - FIRST.y), 6);
    expect(HOME.x - THIRD.x).toBeCloseTo(FOUL_SLOPE * (HOME.y - THIRD.y), 6);
  });

  it('a real outfield exists beyond second base', () => {
    expect(SECOND.y).toBeGreaterThanOrEqual(FENCE_Y + 50);
  });

  it('clampToField pins points behind the fence, inside the cone, above the floor', () => {
    for (const venue of Object.values(VENUES)) {
      const geo = getFieldGeometry(venue);
      // Straight over the wall in center -> lands FIELD_MARGIN in front of it.
      const overWall = clampToField(geo, { x: 480, y: 0 });
      expect(overWall.x).toBe(480);
      expect(overWall.y).toBeCloseTo(fenceYAtX(geo, 480) + FIELD_MARGIN, 6);
      // Way foul left/right at mid-depth -> pulled inside the cone allowance.
      for (const p of [clampToField(geo, { x: 0, y: 300 }), clampToField(geo, { x: 960, y: 300 })]) {
        const half = FOUL_SLOPE * (HOME.y - p.y) + FOUL_ALLOWANCE;
        expect(Math.abs(p.x - HOME.x)).toBeLessThanOrEqual(half + 0.001);
        expect(p.y).toBeGreaterThanOrEqual(fenceYAtX(geo, p.x) + FIELD_MARGIN - 0.001);
      }
      // Off the bottom of the screen -> the sanity floor.
      expect(clampToField(geo, { x: 480, y: 700 }).y).toBe(FIELD_BOTTOM_Y);
      // A plainly interior point is untouched.
      expect(clampToField(geo, { x: 480, y: 320 })).toEqual({ x: 480, y: 320 });
    }
    // The sandlot's short right porch: a deep right-field target respects the
    // shallower fence there, not the deep left-field number.
    const sandlot = getFieldGeometry(VENUES.sandlot);
    const deepRight = clampToField(sandlot, { x: 760, y: 0 });
    expect(deepRight.y).toBeGreaterThanOrEqual(fenceYAtX(sandlot, deepRight.x) + FIELD_MARGIN - 0.001);
    expect(deepRight.y).toBeGreaterThan(sandlot.fenceLeftY + FIELD_MARGIN);
  });

  it('the steered fielder can never be driven past the fence or off the field', () => {
    const kid = resolveLiveParams('kid');
    const corners = [
      { x: 480, y: 0 },
      { x: 0, y: 0 },
      { x: 960, y: 0 },
      { x: 0, y: 640 },
      { x: 960, y: 640 },
    ];
    for (const venue of Object.values(VENUES)) {
      const geo = getFieldGeometry(venue);
      for (const target of corners) {
        let s = startLivePlay({
          mode: 'defense',
          launch: flyToCenter,
          batter: { charId: 'bat', speed: 5 },
          baseRunners: [],
          defense: DEFENSE,
          outs: 0,
          params: kid,
          geo,
        });
        for (let tick = 0; tick < 200 && s.phase !== 'done'; tick++) {
          s = stepLivePlay(s, { pointer: target }, 50, kid, () => 0.5);
          const f = s.fielders[s.active];
          const tag = `${venue.id} -> (${target.x},${target.y}) tick ${tick}`;
          expect(f.pos.y, `${tag}: past the fence`).toBeGreaterThanOrEqual(
            fenceYAtX(geo, f.pos.x) + FIELD_MARGIN - 0.5
          );
          expect(Math.abs(f.pos.x - HOME.x), `${tag}: outside the foul cone`).toBeLessThanOrEqual(
            FOUL_SLOPE * Math.max(0, HOME.y - f.pos.y) + FOUL_ALLOWANCE + 0.5
          );
          expect(f.pos.y, `${tag}: below the screen`).toBeLessThanOrEqual(FIELD_BOTTOM_Y + 0.5);
          if (f.hasBall) expect(s.ball.pos, `${tag}: ball detached`).toEqual(f.pos);
        }
      }
    }
  });

  it('a held ball follows the CLAMPED carrier at the wall', () => {
    const kid = resolveLiveParams('kid');
    const geo = getFieldGeometry(VENUES.park);
    let s = startLivePlay({
      mode: 'defense',
      launch: flyToCenter,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: kid,
      geo,
    });
    // Camp under the fly until the catch, then try to carry it over the wall.
    let guard = 0;
    while (!s.fielders[s.active].hasBall && s.phase !== 'done' && guard++ < 400) {
      s = stepLivePlay(s, { pointer: flyToCenter.landing }, 50, kid, () => 0.5);
    }
    expect(s.fielders[s.active].hasBall).toBe(true);
    for (let tick = 0; tick < 60 && s.phase !== 'done'; tick++) {
      s = stepLivePlay(s, { pointer: { x: 480, y: 0 } }, 50, kid, () => 0.5);
      const f = s.fielders[s.active];
      if (!f.hasBall) break; // no-soft-lock guard may resolve the play
      expect(f.pos.y).toBeGreaterThanOrEqual(fenceYAtX(geo, f.pos.x) + FIELD_MARGIN - 0.5);
      expect(s.ball.pos).toEqual(f.pos);
    }
  });

  it('every fielder starts in fair territory and clear of obstacles, in every venue', () => {
    for (const venue of Object.values(VENUES)) {
      const geo = getFieldGeometry(venue);
      // Steepest possible line per side: through this venue's actual pole.
      const left = fencePointAt(geo, 0);
      const right = fencePointAt(geo, 1);
      for (const [id, p] of Object.entries(FIELD_POSITIONS)) {
        if (id === 'C') continue; // catcher squats behind the plate, off-diamond
        const leftLineX = HOME.x + ((left.x - HOME.x) * (HOME.y - p.y)) / (HOME.y - left.y);
        const rightLineX = HOME.x + ((right.x - HOME.x) * (HOME.y - p.y)) / (HOME.y - right.y);
        expect(p.x, `${venue.id}: ${id} is past the left line`).toBeGreaterThan(leftLineX);
        expect(p.x, `${venue.id}: ${id} is past the right line`).toBeLessThan(rightLineX);
        for (const o of geo.obstacles) {
          expect(dist(p, o), `${venue.id}: ${id} starts inside an obstacle`).toBeGreaterThan(o.r);
        }
      }
    }
  });
});

describe('live play: the dive verb (main mode)', () => {
  const main = resolveLiveParams('main');
  // Pure steering for exact distances: kill the magnet blend.
  const noAssist: LiveParams = { ...main, assistBlend: 0 };

  /** A fly the chaser parks NEAR but not ON: reachable only with the dive bonus. */
  const setup = () =>
    startLivePlay({
      mode: 'defense',
      launch: flyToCenter,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: noAssist,
    });
  // Park just outside plain catch reach, inside dive reach.
  const camp = {
    x: flyToCenter.landing.x + noAssist.catchRadius + LIVE.DIVE.REACH_BONUS / 2,
    y: flyToCenter.landing.y,
  };

  it('a well-timed dive turns an out-of-reach fly into a catch', () => {
    let dove = false;
    const { events } = runPlay(setup(), noAssist, (st) => {
      const t = st.ball.phase === 'flight' ? st.ball.flightT / st.ball.flightMs : 1;
      if (!dove && t >= 0.8) {
        dove = true;
        return { pointer: camp, pointerActive: true, dive: true };
      }
      return { pointer: camp, pointerActive: true };
    });
    expect(events.some((e) => e.t === 'dive')).toBe(true);
    expect(events.some((e) => e.t === 'catch')).toBe(true);
  });

  it('without the dive, the same camp spot is out of reach', () => {
    const { events } = runPlay(setup(), noAssist, () => ({ pointer: camp, pointerActive: true }));
    expect(events.some((e) => e.t === 'catch')).toBe(false);
    expect(events.some((e) => e.t === 'land')).toBe(true);
  });

  it('an empty dive leaves the kid face-down and the ball live', () => {
    let dove = false;
    let sawFrozen = false;
    const far = { x: flyToCenter.landing.x + 200, y: flyToCenter.landing.y };
    const { events } = runPlay(setup(), noAssist, (st) => {
      const chaser = st.fielders[st.active];
      if (chaser.diveDown && st.elapsed < chaser.fumbleUntil) sawFrozen = true;
      if (!dove && st.elapsed >= 200) {
        dove = true;
        return { pointer: far, pointerActive: true, dive: true };
      }
      return { pointer: far, pointerActive: true };
    });
    expect(events.some((e) => e.t === 'dive')).toBe(true);
    expect(events.some((e) => e.t === 'diveMiss')).toBe(true);
    expect(sawFrozen).toBe(true);
    expect(events.some((e) => e.t === 'catch')).toBe(false);
  });

  it('kid mode ignores the dive input entirely (no event, no rng change)', () => {
    const kid = resolveLiveParams('kid');
    let s = startLivePlay({
      mode: 'defense',
      launch: flyToCenter,
      batter: { charId: 'bat', speed: 5 },
      baseRunners: [],
      defense: DEFENSE,
      outs: 0,
      params: kid,
    });
    const { events } = runPlay(s, kid, () => ({ pointer: camp, pointerActive: true, dive: true }));
    expect(events.some((e) => e.t === 'dive')).toBe(false);
    expect(events.some((e) => e.t === 'diveMiss')).toBe(false);
  });
});

describe('offensive runner decisions', () => {
  const params = resolveLiveParams('main');
  const fly: Launch = { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 2583, rollSpeed: 0, homer: false };
  const play = (base: 1 | 2 | 3, outs = 0, launch = fly) => startLivePlay({
    mode: 'offense', launch, batter: { charId: 'bat', speed: 5 },
    baseRunners: [{ base, charId: 'lead', speed: 5 }], defense: DEFENSE, outs, params,
  });
  it('reads the fly with one out and goes on contact with two', () => {
    const wait = play(1, 1);
    expect(wait.runners[0].to).toBe(1);
    expect(play(1, 2).runners[0].to).toBe(2);
    expect(finishLivePlay(runPlay(wait, params, () => ({}), () => 0.9).s).outs).toBe(1);
  });
  it('the batter runs on a high fly and waits short of an occupied first', () => {
    const s = play(1, 0, { ...fly, hangMs: 6000 });
    for (let i = 0; i < 100; i++) stepLivePlay(s, {}, 50, params, () => 0.9);
    expect(s.runners[0].to).toBe(1);
    expect(s.runners[1].progress).toBeGreaterThan(0);
    expect(s.runners[1].from).toBe(0);
    expect(s.runners[1].to).toBe(1);
  });
  it('an explicit team order overrides a fly read but respects an individual hold', () => {
    const s = play(1);
    stepLivePlay(s, { run: true }, 50, params, () => 0.9);
    expect(s.runners[0].to).toBe(2);
    const held = play(1);
    stepLivePlay(held, { holdRunner: 'lead' }, 50, params, () => 0.9);
    stepLivePlay(held, { run: true }, 50, params, () => 0.9);
    expect(held.runners[0].to).toBe(1);
  });
  it('keeps an outfield pickup live so a runner can go on a later tap', () => {
    const s = play(2);
    s.runners[1].done = 'out';
    s.ball.phase = 'held';
    s.ball.heldBy = s.active;
    s.fielders[s.active].pos = { x: 480, y: 230 };
    s.ball.pos = { ...s.fielders[s.active].pos };
    stepLivePlay(s, {}, 50, params, () => 0.9);
    expect(s.phase).toBe('live');
    stepLivePlay(s, { sendRunner: 'lead' }, 50, params, () => 0.9);
    expect(s.runners[0].to).toBe(3);
  });
  it('distinguishes a deep loose ball from a manual send, a hold and a force', () => {
    for (const input of [{}, { sendRunner: 'lead' }, { holdRunner: 'lead' }]) {
      const s = play(2);
      s.ball.phase = 'rolling';
      s.ball.pos = { x: 380, y: 201 };
      stepLivePlay(s, input, 50, params, () => 0.9);
      expect(s.runners[0].to).toBe(input.holdRunner ? 2 : 3);
      expect(s.runners[0].autoAdvance).toBe(input.sendRunner || input.holdRunner ? undefined : 'deep');
      runPlay(s, params, () => ({}));
      expect(s.runners[0].autoAdvance).toBeUndefined();
    }
    expect(play(1, 0, grounderToShort).runners[0].autoAdvance).toBeUndefined();
  });
  it('a hold cannot undo a force on the ground', () => {
    const s = play(1, 0, grounderToShort);
    stepLivePlay(s, { holdRunner: 'lead' }, 50, params, () => 0.9);
    expect(s.runners[0].to).toBe(2);
  });
});

describe('orders while approaching a bag', () => {
  const params = resolveLiveParams('main');
  const setup = (outs = 0, base?: 1 | 2 | 3) => startLivePlay({
    mode: 'offense', launch: { type: 'fly', landing: { x: 480, y: 235 }, hangMs: 6000, rollSpeed: 0, homer: false },
    batter: { charId: 'bat', speed: 5 },
    baseRunners: base ? [{ base, charId: 'lead', speed: 9 }] : [], defense: DEFENSE, outs, params,
  });
  const tick = (s: LivePlayState, input: LiveInputs = {}) => stepLivePlay(s, input, 50, params, () => 0.95);
  it('warns about a risky stretch without taking away send or cancel', () => {
    const s = setup();
    const r = s.runners[0];
    expect(extraBaseAdvice(s, params)).toBeUndefined(); // airborne
    s.ball.phase = 'rolling';
    s.ball.pos = { x: 380, y: 201 };
    r.progress = 0.45;
    const before = structuredClone(s);
    expect(extraBaseAdvice(s, params)).toEqual({ base: 2, risky: true });
    expect(s).toEqual(before);
    tick(s, { queueRunner: 'bat' });
    expect(r.queued).toBe(true);
    expect(extraBaseAdvice(s, params)?.risky).toBe(true);
    tick(s, { holdRunner: 'bat' });
    expect(r.queued).toBe(false);
    expect(r.hold).toBe(true);
  });
  it('reads the remaining leg against a relay and skips automatic or unavailable turns', () => {
    const s = setup();
    const r = s.runners[0];
    s.ball.phase = 'held';
    s.relay = { cutoff: 3, spot: SECOND, legs: 0, delivered: false, committed: [] };
    expect(extraBaseAdvice(s, params)).toEqual({ base: 2, risky: true });
    r.progress = 0.95;
    expect(extraBaseAdvice(s, params)).toEqual({ base: 2, risky: false });
    r.from = 1;
    r.to = 2;
    r.autoAdvance = 'relay';
    expect(extraBaseAdvice(s, params)).toBeUndefined();
    const occupied = setup(0, 2);
    occupied.ball.phase = 'rolling';
    expect(extraBaseAdvice(occupied, params)?.base).toBe(3);
    occupied.flyCaught = true;
    expect(extraBaseAdvice(occupied, params)).toBeUndefined();
  });
  it('rounds first once without another tap, even on a last-frame order', () => {
    for (const fraction of [0, .999]) {
      const s = setup();
      const r = s.runners[0];
      r.progress = fraction;
      tick(s, { queueRunner: 'bat' });
      if (!fraction) expect(r.queued).toBe(true);
      for (let i = 0; i < 110 && r.from === 0; i++) tick(s);
      expect([r.from, r.to, r.queued]).toEqual([1, 2, false]);
    }
  });
  it('cancels a turn, and a blocked destination does not open a delayed order', () => {
    for (const blocked of [false, true]) {
      const s = setup(0, blocked ? 2 : undefined);
      const r = s.runners.find(o => o.isBatter)!;
      tick(s, { queueRunner: 'bat' });
      if (!blocked) tick(s, { holdRunner: 'bat' });
      for (let i = 0; i < 110 && r.from === 0; ++i) tick(s);
      expect(r.queued).toBeFalsy();
      expect([r.from, r.to]).toEqual([1, 1]);
    }
  });
  it('waits for the catch before announcing any runs, but still scores on a drop', () => {
    for (const caught of [true, false]) {
      const s = setup(2, 3);
      let firstGrab = true;
      const { events } = runPlay(s, params, p => p.elapsed === 0 ? { sendRunner: 'lead' } : {}, () => {
        const drop = firstGrab && !caught;
        firstGrab = false;
        return drop ? 0.01 : 0.95;
      });
      expect(s.elapsed).toBeLessThan(params.maxPlayMs);
      expect(s.flyCaught).toBe(caught);
      expect(events.filter(e => e.t === 'score')).toHaveLength(caught ? 0 : 1);
      expect(s.runs).toBe(caught ? 0 : 1);
    }
  });
  it('does not credit a runner who crosses before a third-out force at first', () => {
    const s = setup(2, 3);
    const [lead, bat] = s.runners;
    s.ball.phase = 'rolling';
    s.ball.pos = { ...SECOND };
    lead.to = 4;
    lead.legMs = 1;
    tick(s);
    expect(lead.done).toBe('scored');
    expect(s.events.some(e => e.t === 'score')).toBe(false);
    s.ball.phase = 'held';
    s.ball.heldBy = s.active;
    s.fielders[s.active].pos = { ...FIRST };
    s.ball.pos = { ...FIRST };
    tick(s);
    expect(bat.done).toBe('out');
    expect(s.phase).toBe('done');
    expect(s.runs).toBe(0);
  });
  it('keeps the force at second after a faster batter reaches first', () => {
    const s = setup(2, 1);
    const [lead, bat] = s.runners;
    bat.from = bat.to = 1;
    lead.to = 2;
    lead.legMs = 3000;
    s.ball.phase = 'held';
    s.ball.heldBy = s.active;
    s.fielders[s.active].pos = { ...SECOND };
    s.ball.pos = { ...SECOND };
    tick(s);
    expect(lead.done).toBe('out');
    expect(s.phase).toBe('done');
    expect(finishLivePlay(s)).toMatchObject({
      hitBases: 0, batterOut: false, bases: [true, false, false], description: 'RUNNER OUT!',
    });
  });

  it('credits a real hit when a teammate is tagged on an optional advance', () => {
    const s = setup(2, 2);
    const [lead, bat] = s.runners;
    bat.from = bat.to = 1;
    lead.to = 3;
    lead.legMs = 3000;
    lead.progress = 0.5;
    s.ball.phase = 'held';
    s.ball.heldBy = s.active;
    s.fielders[s.active].pos = { x: (SECOND.x + THIRD.x) / 2, y: (SECOND.y + THIRD.y) / 2 };
    s.ball.pos = { ...s.fielders[s.active].pos };
    tick(s);
    expect(lead.done).toBe('out');
    expect(finishLivePlay(s)).toMatchObject({ hitBases: 1, batterOut: false, outs: 1 });
  });

  it('races to a nearby own bag at normal speed instead of throwing to an empty base', () => {
    for (const late of [false, true]) {
      const s = setup();
      s.mode = 'defense';
      s.active = s.fielders.findIndex(f => f.position === '1B');
      const f = s.fielders[s.active];
      f.pos = { x: FIRST.x - 65, y: FIRST.y };
      f.hasBall = true;
      s.ball.phase = 'held';
      s.ball.heldBy = s.active;
      s.ball.pos = { ...f.pos };
      s.runners[0].progress = late ? 0.98 : 0.1;
      expect(canCarryTo(s, 1)).toBe(true);
      expect(canCarryTo(s, 2)).toBe(false);
      tick(s, { throwTo: { base: 1, power: 0.51 } });
      expect(s.carryTo).toBe(1);
      expect(s.events.some(e => e.t === 'throw')).toBe(false);
      const before = { ...f.pos };
      tick(s);
      expect(dist(f.pos, before)).toBeGreaterThan(0);
      expect(dist(f.pos, before)).toBeLessThanOrEqual(params.fielderSpeed * 0.05 + 0.001);
      expect(s.ball.pos).toEqual(f.pos);
      const { events } = runPlay(s, params, () => ({}));
      expect(events.some(e => e.t === 'throw')).toBe(false);
      expect(finishLivePlay(s).batterOut).toBe(!late);
    }
  });

  it('takes the force without throwing at the carrier’s own feet', () => {
    for (const manual of [true, false]) {
      const s = setup(2);
      s.mode = 'defense';
      s.elapsed = params.autoThrowMs + 100;
      s.ball.phase = 'held';
      s.ball.heldBy = s.active;
      s.fielders[s.active].pos = { ...FIRST };
      s.ball.pos = { ...FIRST };
      tick(s, manual ? { throwTo: { base: 1, power: 1 } } : {});
      expect(s.events.some(e => e.t === 'throw')).toBe(false);
      expect(s.runners[0].done).toBe('out');
    }
  });

  it('gives a shallow outfielder pickup a decision window without slowing routine infield plays', () => {
    for (const pos of ['CF', 'SS']) {
      const s = setup(0, 1);
      s.runners[1].done = 'out';
      s.active = s.fielders.findIndex(f => f.position === pos);
      s.ball.phase = 'held';
      s.ball.heldBy = s.active;
      s.fielders[s.active].pos = { x: 480, y: 350 };
      s.ball.pos = { ...s.fielders[s.active].pos };
      for (let i = 0; i < 8; i++) tick(s);
      expect(s.phase).toBe(pos === 'CF' ? 'live' : 'done');
      if (pos === 'CF') {
        tick(s, { sendRunner: 'lead' });
        expect(s.runners[0].to).toBe(2);
      }
    }
  });
});
