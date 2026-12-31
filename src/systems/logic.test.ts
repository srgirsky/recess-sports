// ---------------------------------------------------------------------------
// Headless tests for the pure game logic. These run without a browser, so they
// prove the draft / at-bat / inning rules independently of Phaser's render loop.
// Run with: npm test
// ---------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { ROSTER, getCharacter } from '../data/characters';
import type { Character } from '../data/types';
import {
  createDraft,
  applyPick,
  chooseAiPick,
  chooseBestPick,
  draftValue,
  isDraftComplete,
} from './draft';
import { bandFromError, resolveContact, resolveContactAimed, swingInput, timingForSwing, type SwingBand } from './atbat';
import { SWING_TYPES } from '../config';
import type { PitchPlan } from './pitchkind';
import { CURSOR } from '../config';
import { HOME } from './geometry';
import { newHalfInning, applyAtBat, applyLivePlay, applySteal } from './inning';
import { rollSteal, stealReactBonus, stealReactionMs, canStealFrom } from './steal';
import {
  newJuice,
  addJuice,
  juiceGain,
  canSpend,
  spend,
  spendCost,
  cpuWantsSpend,
  cpuPickSpecialPitch,
  spendKindForPitch,
} from './juice';
import { JUICE } from '../config';
import {
  startLivePlay,
  stepLivePlay,
  finishLivePlay,
  type LivePlayState,
} from './liveplay';
import { resolveLiveParams, getMode, setMode } from './mode';
import {
  LIVE,
  MODES,
  TIMING,
  FLOW,
  PLATE_VIEW,
  PITCH_METER_MS,
  PITCH_AUTO_THROW_MS,
  NET,
  STEAL_REACT,
} from '../config';
import type { PositionId } from './geometry';
import {
  pitchBandFromError,
  pitchRelease,
  resolveCpuPitch,
  rollAiWildPitch,
  wildSwingBand,
} from './pitch';
import { shouldSkipBottom, isWalkOff, decideAfterHalf } from './gameflow';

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

describe('game mode', () => {
  /** Minimal in-memory localStorage for the node test env. */
  const fakeStorage = (initial: Record<string, string> = {}) => {
    const store = new Map(Object.entries(initial));
    return {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      dump: () => Object.fromEntries(store),
    };
  };
  const withStorage = (initial: Record<string, string>, fn: () => void) => {
    const g = globalThis as { localStorage?: unknown };
    const prev = g.localStorage;
    g.localStorage = fakeStorage(initial);
    try {
      fn();
    } finally {
      g.localStorage = prev;
    }
  };

  it('kid mode keeps the original forgiving live params', () => {
    const p = resolveLiveParams('kid');
    expect(p.cpuFielderSpeed).toBeCloseTo(
      LIVE.FIELDER_SPEED * MODES.kid.live.cpuFielderSpeedMult
    );
    // Derived, not restated: every other line here reads through MODES/LIVE,
    // and this one hardcoded 550 until the pace retune changed it. A test that
    // repeats a constant just asserts someone typed the same number twice.
    expect(p.cpuReactionMs).toBe(MODES.kid.live.cpuReactionMs);
    expect(p.cpuThrowErrorMs).toBe(MODES.kid.live.cpuThrowErrorMs);
    expect(p.catchRadius).toBeCloseTo(LIVE.CATCH_RADIUS * 1.6);
    expect(p.playerRunSpeed).toBeCloseTo(LIVE.RUNNER_SPEED * 1.3);
    // CPU reach is never inflated by kid mode.
    expect(p.cpuCatchRadius).toBe(LIVE.CATCH_RADIUS);
  });

  it('main mode is stricter than kid mode across the board', () => {
    const kid = resolveLiveParams('kid');
    const main = resolveLiveParams('main');
    // NOT cpuFielderSpeed — that stopped being a difficulty lever on 2026-07-28.
    // Both modes now chase at exactly the speed of the runner they're chasing
    // (LIVE.FIELDER_RUN_RATIO), so kid's ABSOLUTE cpuFielderSpeed is HIGHER than
    // main's purely because kid runners are faster (playerRunSpeedMult 1.3).
    // Comparing the raw px/s would read that as "kid mode is harder". The ratio
    // is the only meaningful comparison, and it is deliberately equal — kid
    // mode's forgiveness lives in the lines below plus reach and error rates.
    expect(main.cpuReactionMs).toBeLessThan(kid.cpuReactionMs);
    expect(main.cpuThrowErrorMs).toBeLessThan(kid.cpuThrowErrorMs);
    expect(main.catchRadius).toBeLessThan(kid.catchRadius);
  });

  it('kid mode has every extra mechanic switched off', () => {
    expect(Object.values(MODES.kid.features).every((f) => f === false)).toBe(true);
  });

  it('the between-pitch ceremony fits inside the beat it fills', () => {
    // The ceremony is animation for dead time we ALREADY wait -- pace.betweenPitch
    // measured BB at 2550ms and FLOW.BETWEEN_PITCH_MS matches it. GameScene
    // subtracts the ceremony budget from that beat, so if the budget ever grew
    // past it the subtraction would floor at 0 and the ceremony would silently
    // start ADDING time to every pitch. That is the regression this catches.
    const c = PLATE_VIEW.CEREMONY;
    expect(c.HOLD_MS + c.RETURN_MS + c.SET_MS).toBeLessThanOrEqual(FLOW.BETWEEN_PITCH_MS);
  });

  it('the mound idle clock leaves the remote peer room to wait', () => {
    // launchPitchMain's netWaitFor('pitchPlan') has no timeout of its own -- it
    // relies on the pitching device's auto-pick to guarantee liveness. The whole
    // worst-case mound turn must therefore land before the remote gives up, or
    // the guest declares a disconnect on a peer who was merely thinking.
    const worstCase = FLOW.PITCH_CLOCK_MS + PITCH_METER_MS + PITCH_AUTO_THROW_MS;
    expect(worstCase).toBeLessThan(NET.ACTION_TIMEOUT_MS);
  });

  it('defaults to main for brand-new players', () => {
    withStorage({}, () => expect(getMode()).toBe('main'));
  });

  it('migrates the legacy difficulty choice (easy→kid, hard→main)', () => {
    withStorage({ recess_difficulty: 'easy' }, () => expect(getMode()).toBe('kid'));
    withStorage({ recess_difficulty: 'hard' }, () => expect(getMode()).toBe('main'));
  });

  it('setMode persists and wins over the legacy key', () => {
    withStorage({ recess_difficulty: 'easy' }, () => {
      setMode('main');
      expect(getMode()).toBe('main');
    });
  });

  it('falls back to main when storage is unavailable', () => {
    const g = globalThis as { localStorage?: unknown };
    const prev = g.localStorage;
    g.localStorage = undefined;
    try {
      expect(getMode()).toBe('main');
    } finally {
      g.localStorage = prev;
    }
  });
});

describe('main-mode batting cursor (resolveContactAimed)', () => {
  const planAt = (x: number, y: number): PitchPlan => ({
    kind: 'fastball',
    target: { x, y },
    actual: { x, y },
    inZone: true,
    travelMs: 800,
  });
  const aimed = (over: Partial<Parameters<typeof resolveContactAimed>[0]>) =>
    resolveContactAimed({
      band: 'perfect',
      errorMs: 0,
      cursor: { x: 0, y: 0 },
      plan: planAt(0, 0),
      batter: plain({}),
      pitcher: plain({}),
      rng: () => 0.5,
      ...over,
    });

  it('swinging where the ball is keeps the timing band', () => {
    expect(aimed({}).band).toBe('perfect');
  });

  it('the sweet-spot fringe costs one band; missing entirely whiffs', () => {
    expect(aimed({ cursor: { x: CURSOR.SWEET_R + 5, y: 0 } }).band).toBe('good');
    const whiff = aimed({ cursor: { x: CURSOR.CONTACT_R + 10, y: 0 } });
    expect(whiff.band).toBe('miss');
    expect(whiff.swing.kind).toBe('strike');
  });

  it('never_strikes_out turns a cursor whiff into weak contact', () => {
    const r = aimed({
      cursor: { x: CURSOR.CONTACT_R + 10, y: 0 },
      batter: plain({ ability: 'never_strikes_out' }),
      rng: () => 0.9, // dodge the weak-contact foul roll
    });
    expect(r.band).toBe('weak');
    expect(r.swing.kind).toBe('inPlay');
  });

  it('early swings pull left, late swings go opposite field', () => {
    const early = aimed({ errorMs: -200, band: 'good' });
    const late = aimed({ errorMs: 200, band: 'good' });
    if (early.swing.kind !== 'inPlay' || late.swing.kind !== 'inPlay') throw new Error('expected contact');
    expect(early.swing.launch.landing.x).toBeLessThan(HOME.x);
    expect(late.swing.launch.landing.x).toBeGreaterThan(HOME.x);
  });

  it('cursor under the ball lifts it; over the top chops it down', () => {
    const under = aimed({ band: 'good', cursor: { x: 0, y: 40 }, plan: planAt(0, 0), rng: () => 0.65 });
    const over = aimed({ band: 'good', cursor: { x: 0, y: -40 }, plan: planAt(0, 0), rng: () => 0.65 });
    if (under.swing.kind !== 'inPlay' || over.swing.kind !== 'inPlay') throw new Error('expected contact');
    expect(under.swing.launch.type).toBe('fly');
    expect(over.swing.launch.type).toBe('grounder');
  });

  it('main mode widens the timing windows via the override', () => {
    // An error inside main's PERFECT band but outside kid's -- derived, so it
    // survives both windows moving with the pitch corridor.
    const e = (TIMING.PERFECT + MODES.main.swingTiming!.PERFECT) / 2;
    expect(bandFromError(e)).not.toBe('perfect'); // kid: too early
    expect(bandFromError(e, MODES.main.swingTiming)).toBe('perfect');
  });

  it('swing types reshape the timing windows (safe wider, big narrower)', () => {
    const base = { PERFECT: 80, GOOD: 170, CONTACT: 300 };
    const safe = timingForSwing(base, 'safe');
    const big = timingForSwing(base, 'big');
    const bunt = timingForSwing(base, 'bunt');
    expect(safe.CONTACT).toBeGreaterThan(base.CONTACT);
    expect(safe.GOOD).toBeGreaterThan(base.GOOD);
    expect(big.CONTACT).toBeLessThan(base.CONTACT);
    expect(bunt.CONTACT).toBeGreaterThan(base.CONTACT);
    expect(timingForSwing(base, 'normal')).toEqual(base);
  });

  it('the BIG swing turns weak contact into a whiff', () => {
    const r = aimed({ band: 'weak', swingType: 'big' });
    expect(r.band).toBe('miss');
    expect(r.swing.kind).toBe('strike');
  });

  it('a bunt dies as a short grounder in front of the plate, never a homer', () => {
    for (const roll of [0.2, 0.5, 0.99]) {
      const r = aimed({ band: 'perfect', swingType: 'bunt', rng: () => roll, batter: plain({ stats: { contact: 5, power: 10, speed: 5, pitching: 5, fielding: 5 } }) });
      if (r.swing.kind !== 'inPlay') continue; // weak-foul roll — fine
      expect(r.swing.launch.type).toBe('grounder');
      expect(r.swing.launch.homer).toBe(false);
      const d = Math.hypot(r.swing.launch.landing.x - HOME.x, r.swing.launch.landing.y - HOME.y);
      expect(d).toBeLessThanOrEqual(SWING_TYPES.BUNT.DIST_CAP + 10);
    }
  });

  it('the CRAZY BUNT widens contact even past the plain bunt', () => {
    const base = { PERFECT: 80, GOOD: 170, CONTACT: 300 };
    expect(timingForSwing(base, 'crazyBunt').CONTACT).toBeGreaterThan(
      timingForSwing(base, 'bunt').CONTACT
    );
  });

  it('a CRAZY BUNT squirts a capped grounder down a line, never up the middle', () => {
    const C = SWING_TYPES.CRAZY_BUNT;
    for (const [errorMs, roll] of [
      [-180, 0.5],
      [180, 0.5],
      [-120, 0.99],
      [120, 0.3],
    ] as const) {
      const r = aimed({ band: 'perfect', swingType: 'crazyBunt', errorMs, rng: () => roll });
      if (r.swing.kind !== 'inPlay') continue; // weak-foul roll — fine
      expect(r.swing.launch.type).toBe('grounder');
      expect(r.swing.launch.homer).toBe(false);
      const d = Math.hypot(r.swing.launch.landing.x - HOME.x, r.swing.launch.landing.y - HOME.y);
      expect(d).toBeLessThanOrEqual(C.DIST_CAP + 10);
      // Spray snaps to a LINE: the landing sits clearly off the center axis,
      // pulled the way the timing leaned (early = pull side, late = oppo).
      const dx = r.swing.launch.landing.x - HOME.x;
      expect(Math.abs(dx)).toBeGreaterThan(20);
      if (errorMs < 0) expect(dx).toBeLessThan(0);
      else expect(dx).toBeGreaterThan(0);
    }
  });

  it('a GROUNDER is always on the ground, never capped like a bunt', () => {
    let longest = 0;
    for (const roll of [0.1, 0.5, 0.9, 0.99]) {
      const r = aimed({ band: 'perfect', swingType: 'grounder', rng: () => roll });
      if (r.swing.kind !== 'inPlay') continue; // weak-foul roll — fine
      expect(r.swing.launch.type).toBe('grounder');
      longest = Math.max(longest, Math.hypot(r.swing.launch.landing.x - HOME.x, r.swing.launch.landing.y - HOME.y));
    }
    // Hit hard, it gets through the infield — that is what it is for.
    expect(longest).toBeGreaterThan(SWING_TYPES.BUNT.DIST_CAP * 1.5);
  });

  it('the GROUNDER is easier to time than NORMAL, harder than SAFE', () => {
    const base = { PERFECT: 80, GOOD: 170, CONTACT: 300 };
    const g = timingForSwing(base, 'grounder');
    expect(g.PERFECT).toBe(base.PERFECT);
    expect(g.CONTACT).toBeGreaterThan(base.CONTACT);
    expect(g.CONTACT).toBeLessThan(timingForSwing(base, 'safe').CONTACT);
  });

  it('a SAFE swing lands shorter than a NORMAL one on the same contact', () => {
    const norm = aimed({ band: 'good', rng: () => 0.6 });
    const safe = aimed({ band: 'good', swingType: 'safe', rng: () => 0.6 });
    if (norm.swing.kind !== 'inPlay' || safe.swing.kind !== 'inPlay') throw new Error('expected contact');
    const dist = (l: { landing: { x: number; y: number } }) =>
      Math.hypot(l.landing.x - HOME.x, l.landing.y - HOME.y);
    expect(dist(safe.swing.launch)).toBeLessThan(dist(norm.swing.launch));
  });
});

describe('juice meter (main mode)', () => {
  it('charges by the gain table, capped at max', () => {
    let j = newJuice();
    j = addJuice(j, juiceGain('strikeoutThrown'));
    expect(j.value).toBe(JUICE.GAINS.strikeoutThrown);
    j = addJuice(j, 999);
    expect(j.value).toBe(JUICE.MAX);
  });

  it('ability hooks: contact queen charges faster, the ace throws cheap crazy', () => {
    expect(juiceGain('hit', 'never_strikes_out')).toBeGreaterThan(juiceGain('hit'));
    expect(spendCost('crazyPitch', 'unhittable_pitch')).toBe(Math.round(JUICE.COSTS.crazyPitch / 2));
    expect(spendCost('powerSwing', 'unhittable_pitch')).toBe(JUICE.COSTS.powerSwing);
  });

  it('spending gates on cost and deducts', () => {
    let j = addJuice(newJuice(), JUICE.COSTS.powerSwing - 1);
    expect(canSpend(j, 'powerSwing')).toBe(false);
    expect(spend(j, 'powerSwing').value).toBe(j.value); // no-op
    j = addJuice(j, 1);
    expect(canSpend(j, 'powerSwing')).toBe(true);
    expect(spend(j, 'powerSwing').value).toBe(0);
  });

  it('the CPU spends most eagerly when trailing', () => {
    const full = addJuice(newJuice(), 999);
    expect(cpuWantsSpend(full, 'powerSwing', -2, () => 0.5)).toBe(true); // trailing: 60%
    expect(cpuWantsSpend(full, 'powerSwing', 2, () => 0.5)).toBe(false); // leading: 12%
    expect(cpuWantsSpend(newJuice(), 'powerSwing', -2, () => 0.01)).toBe(false); // broke
  });

  it('special pitches map to their spends; base kinds map to none', () => {
    expect(spendKindForPitch('crazy')).toBe('crazyPitch');
    expect(spendKindForPitch('fireball')).toBe('fireball');
    expect(spendKindForPitch('freezeball')).toBe('freezeball');
    expect(spendKindForPitch('fastball')).toBeUndefined();
    expect(spendKindForPitch('curve')).toBeUndefined();
  });

  it('cpuPickSpecialPitch only ever picks what it can afford', () => {
    const seq = (nums: number[]) => {
      let i = 0;
      return () => nums[i++ % nums.length];
    };
    // Broke: no draw, no pick.
    expect(cpuPickSpecialPitch(newJuice(), -2, () => 0)).toBeUndefined();
    // Full meter, trailing, want-roll passes → deterministic pick among all 3.
    const full = addJuice(newJuice(), 999);
    expect(cpuPickSpecialPitch(full, -2, seq([0.1, 0]))).toBe('crazy');
    expect(cpuPickSpecialPitch(full, -2, seq([0.1, 0.99]))).toBe('freezeball');
    // Want-roll fails (leading, roll above 12%) → no pick.
    expect(cpuPickSpecialPitch(full, 2, seq([0.5, 0]))).toBeUndefined();
    // Only crazy affordable (55 ≤ v < 60) → the pick can't be a 60-cost special.
    const crazyOnly = addJuice(newJuice(), JUICE.COSTS.crazyPitch);
    expect(cpuPickSpecialPitch(crazyOnly, -2, seq([0.1, 0.99]))).toBe('crazy');
  });

  it('a power swing lifts the band and quality; calls_shot guarantees the moonshot', () => {
    const plan: PitchPlan = { kind: 'fastball', target: { x: 0, y: 0 }, actual: { x: 0, y: 0 }, inZone: true, travelMs: 800 };
    const base = {
      band: 'good' as const,
      errorMs: 0,
      cursor: { x: 0, y: 0 },
      plan,
      batter: plain({}),
      pitcher: plain({}),
      rng: () => 0.5,
    };
    const plainSwing = resolveContactAimed(base);
    const powered = resolveContactAimed({ ...base, boost: { power: true } });
    expect(plainSwing.band).toBe('good');
    expect(powered.band).toBe('perfect');

    const theo = resolveContactAimed({
      ...base,
      batter: plain({ ability: 'calls_shot' }),
      rng: () => 0.1, // terrible roll — the floor saves it
      boost: { power: true },
    });
    if (theo.swing.kind !== 'inPlay') throw new Error('expected contact');
    expect(theo.swing.launch.type).toBe('fly');
    expect(theo.swing.launch.homer).toBe(true); // q floor 1.05 clears HR_Q... via deep fly
  });
});

describe('steals (main mode)', () => {
  it('applySteal moves the runner up (or writes the out) and preserves the count', () => {
    const st = newHalfInning();
    st.bases = [true, false, false];
    st.count = { balls: 2, strikes: 1 };

    const safe = applySteal(st, 1, true);
    expect(safe.state.bases).toEqual([false, true, false]);
    expect(safe.state.outs).toBe(0);
    expect(safe.state.count).toEqual({ balls: 2, strikes: 1 });
    expect(safe.movements).toEqual([{ fromBase: 1, toBase: 2 }]);

    const out = applySteal(st, 1, false);
    expect(out.state.bases).toEqual([false, false, false]);
    expect(out.state.outs).toBe(1);
  });

  it('applySteal is a no-op on an empty base or a blocked target', () => {
    const st = newHalfInning();
    st.bases = [true, true, false];
    expect(applySteal(st, 1, true).state.bases).toEqual([true, true, false]); // 2nd occupied
    st.bases = [false, false, true];
    expect(applySteal(st, 2, true).state.bases).toEqual([false, false, true]); // nobody on 2nd
  });

  it('credits taps from the pitch through reading time, then scores the original window', () => {
    const { READ_MS, WINDOW_MS, MAX_BONUS } = STEAL_REACT;
    for (const ms of [-500, 0, READ_MS]) {
      expect(stealReactBonus(stealReactionMs(ms))).toBe(MAX_BONUS);
    }
    expect(stealReactBonus(stealReactionMs(READ_MS + WINDOW_MS / 2))).toBeCloseTo(MAX_BONUS / 2);
    for (const ms of [READ_MS + WINDOW_MS, 3000, NaN]) {
      expect(stealReactBonus(stealReactionMs(ms))).toBe(0);
    }
  });

  it('budgets a full remote prompt and lets both throw outcomes finish before play resumes', () => {
    const { READ_MS, WINDOW_MS, THROW_MS, DASH_MS, TAG_MARGIN_MS } = STEAL_REACT;
    expect(NET.STEAL_TAP_WAIT_MS).toBeGreaterThan(READ_MS + WINDOW_MS);
    expect(DASH_MS - TAG_MARGIN_MS).toBeGreaterThan(THROW_MS);
    expect(TAG_MARGIN_MS).toBeLessThan(FLOW.RUN_SETTLE_PAD_MS);
    expect(DASH_MS + FLOW.RUN_SETTLE_PAD_MS).toBeLessThan(FLOW.BETWEEN_PITCH_MS);
  });

  it('stealReactBonus: instant is the full bonus, the window end is none, junk is none', () => {
    expect(stealReactBonus(0)).toBe(3);
    expect(stealReactBonus(450)).toBeCloseTo(1.5);
    expect(stealReactBonus(900)).toBe(0);
    expect(stealReactBonus(5000)).toBe(0); // a late wire tap is no reaction
    expect(stealReactBonus(-50)).toBe(3); // clamped, never above the cap
    expect(stealReactBonus(NaN)).toBe(0);
  });

  it('canStealFrom: needs a runner there and the next bag open', () => {
    expect(canStealFrom([true, false, false], 1)).toBe(true);
    expect(canStealFrom([true, true, false], 1)).toBe(false);
    expect(canStealFrom([false, true, false], 2)).toBe(true);
    expect(canStealFrom([false, true, true], 2)).toBe(false);
    expect(canStealFrom([false, false, false], 1)).toBe(false);
  });

  it('rollSteal: speed helps, arm and a sharp reaction hurt, slow stuff helps', () => {
    const base = { runnerSpeed: 5, catcherArm: 5, pitchKind: null } as const;
    // p = 0.5 at baseline: rng 0.49 steals, 0.51 doesn't.
    expect(rollSteal({ ...base }, () => 0.49)).toBe(true);
    expect(rollSteal({ ...base }, () => 0.51)).toBe(false);
    expect(rollSteal({ ...base, runnerSpeed: 10 }, () => 0.7)).toBe(true); // 0.75
    expect(rollSteal({ ...base, catcherArm: 10 }, () => 0.3)).toBe(false); // 0.25
    expect(rollSteal({ ...base, reactBonus: 3 }, () => 0.35)).toBe(false); // 0.32
    expect(rollSteal({ ...base, pitchKind: 'changeup' }, () => 0.6)).toBe(true); // 0.62
  });
});

describe('roster', () => {
  it('has 30 unique characters', () => {
    expect(ROSTER).toHaveLength(30);
    expect(new Set(ROSTER.map((c) => c.id)).size).toBe(30);
  });

  it('includes the three signature ability kids', () => {
    const abilities = ROSTER.map((c) => c.ability);
    expect(abilities).toContain('never_strikes_out');
    expect(abilities).toContain('calls_shot');
    expect(abilities).toContain('unhittable_pitch');
  });
});

describe('draft', () => {
  it('alternates turns and fills both teams to 9', () => {
    let state = createDraft(ROSTER.map((c) => c.id));
    let guard = 0;
    while (!isDraftComplete(state) && guard++ < 100) {
      if (state.turn === 'player') {
        state = applyPick(state, state.pool[0]); // player grabs whatever
      } else {
        state = applyPick(state, chooseAiPick(state, () => 0.5));
      }
    }
    expect(state.playerTeam).toHaveLength(9);
    expect(state.aiTeam).toHaveLength(9);
    expect(state.pool).toHaveLength(30 - 18);
    // No kid drafted twice, no overlap between teams.
    const all = [...state.playerTeam, ...state.aiTeam];
    expect(new Set(all).size).toBe(18);
  });

  it('AI grabs a strong kid left on the board (drafting tension)', () => {
    // Player passes on the kid the AI values most; AI should take it next
    // turn. Ranked by the AI's own greed (it still needs an arm on pick one)
    // rather than by bat alone: in the World 1 cast the best bat and the most
    // valuable kid are different people, and the test is about the AI not
    // leaving value on the board, not about who the best hitter is.
    const byValue = [...ROSTER].sort((a, b) => draftValue(b, true) - draftValue(a, true));
    const stud = byValue[0];
    let state = createDraft(ROSTER.map((c) => c.id));
    // Player picks a deliberately weak kid instead of the stud.
    const weak = [...ROSTER].sort(
      (a, b) =>
        a.stats.contact + a.stats.power + a.stats.speed -
        (b.stats.contact + b.stats.power + b.stats.speed)
    )[0];
    state = applyPick(state, weak.id);
    const aiPick = chooseAiPick(state, () => 0); // no jitter
    expect(aiPick).toBe(stud.id);
  });

  it('auto-draft completes from any midpoint (AUTO PICK)', () => {
    // A few manual picks first, then chooseBestPick drives both sides home.
    let state = createDraft(ROSTER.map((c) => c.id));
    state = applyPick(state, state.pool[0]); // player
    state = applyPick(state, chooseAiPick(state, () => 0.5)); // ai
    state = applyPick(state, state.pool[0]); // player
    let guard = 0;
    while (!isDraftComplete(state) && guard++ < 100) {
      state = applyPick(state, chooseBestPick(state, () => 0.5));
    }
    expect(state.playerTeam).toHaveLength(9);
    expect(state.aiTeam).toHaveLength(9);
    expect(state.pool).toHaveLength(30 - 18);
    expect(new Set([...state.playerTeam, ...state.aiTeam]).size).toBe(18);
  });

  it('chooseBestPick checks the CURRENT turn team for the pitcher bonus', () => {
    const value = (c: Character, needsPitcher: boolean) =>
      c.stats.contact +
      c.stats.power +
      c.stats.speed +
      c.stats.fielding * 0.6 +
      c.stats.pitching * (needsPitcher ? 1.4 : 0.2);

    // Find two kids whose ranking flips with the pitcher weighting, so the
    // choice below actually depends on which team gets the pitcher check.
    let batFirst: Character | undefined;
    let armFirst: Character | undefined;
    outer: for (const a of ROSTER) {
      for (const b of ROSTER) {
        if (value(a, false) > value(b, false) && value(a, true) < value(b, true)) {
          batFirst = a;
          armFirst = b;
          break outer;
        }
      }
    }
    expect(batFirst).toBeDefined();
    const pool = [batFirst!.id, armFirst!.id];
    const ace = ROSTER.find(
      (c) => c.stats.pitching >= 7 && !pool.includes(c.id)
    )!;

    // Player already has an arm → no pitcher bonus on the player's turn.
    expect(
      chooseBestPick({ pool, playerTeam: [ace.id], aiTeam: [], turn: 'player' }, () => 0)
    ).toBe(batFirst!.id);

    // Player still needs an arm (the ace is on the AI side) → arm-weighted pick.
    expect(
      chooseBestPick({ pool, playerTeam: [], aiTeam: [ace.id], turn: 'player' }, () => 0)
    ).toBe(armFirst!.id);
  });
});

describe('at-bat timing bands', () => {
  it('accepts taps through both sides of the window, then takes untouched pitches', () => {
    const main = MODES.main.swingTiming!;
    const windows = [TIMING, ...(['normal', 'safe', 'big', 'bunt', 'grounder', 'crazyBunt'] as const)
      .flatMap(type => [timingForSwing(main, type), timingForSwing(main, type, true)])];
    for (const timing of windows) {
      expect(swingInput(18, timing, false)).toBe('wait');
      expect(swingInput(timing.CONTACT, timing, false)).toBe('wait');
      expect(swingInput(timing.CONTACT + 1, timing, false)).toBe('take');
      expect(swingInput(18, timing, true)).toBe('perfect');
      for (const sign of [-1, 1]) {
        expect(swingInput(sign * timing.PERFECT, timing, true)).toBe('perfect');
        expect(swingInput(sign * timing.GOOD, timing, true)).toBe('good');
        expect(swingInput(sign * timing.CONTACT, timing, true)).toBe('weak');
      }
      expect(swingInput(-timing.CONTACT - 1, timing, true)).toBe('miss');
      expect(swingInput(timing.CONTACT + 1, timing, true)).toBe('take');
    }
    expect(timingForSwing(main, 'safe', true).CONTACT).toBe(main.CONTACT + SWING_TYPES.SAFE.FORGIVE_MS + JUICE.RALLY_FORGIVE_MS);
  });

  it('maps swing error to the right band', () => {
    // DERIVED from TIMING, not restated. These are absolute-ms windows and they
    // move with the pitch corridor -- they were scaled 0.371 when the flight was
    // matched to BB's 270ms fastball. A test that hardcodes 100/200/400 only
    // pins yesterday's tuning and goes red for the wrong reason.
    const mid = (a: number, b: number) => (a + b) / 2;
    expect(bandFromError(0)).toBe('perfect');
    expect(bandFromError(-TIMING.PERFECT)).toBe('perfect'); // early but dead-on
    expect(bandFromError(mid(TIMING.PERFECT, TIMING.GOOD))).toBe('good');
    expect(bandFromError(mid(TIMING.GOOD, TIMING.CONTACT))).toBe('weak');
    expect(bandFromError(TIMING.CONTACT + 1)).toBe('miss');
  });
});

describe('at-bat abilities', () => {
  it('never_strikes_out turns a miss into contact (never a strikeout swing)', () => {
    const batter = plain({ ability: 'never_strikes_out' });
    const pitcher = plain({});
    const r = resolveContact('miss', batter, pitcher, seq([0.9, 0.5, 0.5, 0.5]));
    expect(r.kind).not.toBe('strike'); // upgraded away from a whiff
  });

  it('unhittable_pitch drags the batter down a band (a miss stays a strikeout)', () => {
    // vs a normal pitcher a weak swing is contact; vs the ace it drops to a miss.
    const rWeakVsAce = resolveContact('weak', plain({}), plain({ ability: 'unhittable_pitch' }), seq([0.9]));
    expect(rWeakVsAce.kind).toBe('strike');
    const rWeakVsNormal = resolveContact('weak', plain({}), plain({}), seq([0.9, 0.5, 0.5, 0.5]));
    expect(rWeakVsNormal.kind).toBe('inPlay');
  });
});

describe('inning: auto-baserunning', () => {
  it('a home run with the bases loaded scores 4 and clears the bases', () => {
    let s = newHalfInning();
    s.bases = [true, true, true];
    const res = applyAtBat(s, { kind: 'hit', bases: 4, description: 'HR' });
    expect(res.runsScored).toBe(4);
    expect(res.state.bases).toEqual([false, false, false]);
    expect(res.state.runs).toBe(4);
    // Four runners (three on base + batter) all cross home (toBase 4).
    expect(res.movements).toHaveLength(4);
    expect(res.movements.every((m) => m.toBase === 4)).toBe(true);
  });

  it('a single advances runners by one and puts the batter on first', () => {
    let s = newHalfInning();
    s.bases = [true, false, true]; // runners on 1st and 3rd
    const res = applyAtBat(s, { kind: 'hit', bases: 1, description: '1B' });
    // 3rd scores, 1st -> 2nd, batter -> 1st
    expect(res.runsScored).toBe(1);
    expect(res.state.bases).toEqual([true, true, false]);
    // Movements mirror the state change exactly.
    expect(res.movements).toEqual([
      { fromBase: 1, toBase: 2 }, // runner on first -> second
      { fromBase: 3, toBase: 4 }, // runner on third scores
      { fromBase: 0, toBase: 1 }, // batter -> first
    ]);
  });

  it('non-hit outcomes report no movements', () => {
    let s = newHalfInning();
    expect(applyAtBat(s, { kind: 'strike', bases: 0, description: 'K' }).movements).toEqual([]);
    expect(applyAtBat(s, { kind: 'out', bases: 0, description: 'out' }).movements).toEqual([]);
  });

  it('three strikeouts end the half-inning', () => {
    let s = newHalfInning();
    for (let i = 0; i < 3; i++) {
      // three swinging strikes on the same batter = one out; do it for 3 batters
      let r = applyAtBat(s, { kind: 'strike', bases: 0, description: 'K' });
      s = r.state;
      r = applyAtBat(s, { kind: 'strike', bases: 0, description: 'K' });
      s = r.state;
      r = applyAtBat(s, { kind: 'strike', bases: 0, description: 'K' });
      s = r.state;
    }
    expect(s.outs).toBe(3);
  });

  it('a foul does not become the third strike', () => {
    let s = newHalfInning();
    s.count.strikes = 2;
    const res = applyAtBat(s, { kind: 'foul', bases: 0, description: 'foul' });
    expect(res.state.count.strikes).toBe(2);
    expect(res.batterOut).toBe(false);
  });
});

describe('pitch timing bands', () => {
  it('auto-pitches with ordinary timing while real taps keep their signed error', () => {
    const idle = pitchRelease();
    expect(idle.automatic).toBe(true);
    expect(idle.band).toBe('good');
    expect(pitchBandFromError(idle.error)).toBe('good');
    expect(pitchRelease(PITCH_METER_MS)).toEqual({ band: 'perfect', automatic: false, error: 0 });
    expect(pitchRelease(PITCH_METER_MS - 120).error).toBe(-120);
    expect(pitchRelease(PITCH_METER_MS + PITCH_AUTO_THROW_MS)).toMatchObject({ band: 'wild', automatic: false });
  });

  it('maps throw error to the right band', () => {
    expect(pitchBandFromError(0)).toBe('perfect');
    expect(pitchBandFromError(-60)).toBe('perfect'); // early but dead-on
    expect(pitchBandFromError(140)).toBe('good');
    expect(pitchBandFromError(250)).toBe('weak');
    expect(pitchBandFromError(400)).toBe('wild');
  });
});

describe('CPU at-bat vs the player pitch', () => {
  it('a perfect pitch is never a ball', () => {
    const plan = resolveCpuPitch('perfect', plain({}), plain({}), seq([0, 0.5]));
    expect(plan.isBall).toBe(false);
    expect(plan.cpuSwings).toBe(true);
  });

  it('a wild pitch is usually taken for a ball', () => {
    // isBall roll 0.5 < 0.85 -> ball; chase roll 0.9 > 0.2 -> takes it.
    const plan = resolveCpuPitch('wild', plain({}), plain({}), seq([0.5, 0.9]));
    expect(plan.isBall).toBe(true);
    expect(plan.cpuSwings).toBe(false);
  });

  it('a chased bad ball can only be a weak swing or a whiff', () => {
    // ball -> chase (0.1 < 0.2) -> band roll.
    const plan = resolveCpuPitch('wild', plain({}), plain({}), seq([0.5, 0.1, 0.9]));
    expect(plan.isBall).toBe(true);
    expect(plan.cpuSwings).toBe(true);
    expect(['weak', 'miss']).toContain(plan.cpuBand);
  });

  it('a perfect pitch drags the CPU swing down a band vs a good pitch', () => {
    // Same rng both times: swing roll 0.9 -> 'perfect' before the shift.
    const vsGood = resolveCpuPitch('good', plain({}), plain({}), seq([0.5, 0.9]));
    const vsPerfect = resolveCpuPitch('perfect', plain({}), plain({}), seq([0.5, 0.9]));
    expect(vsGood.cpuBand).toBe('perfect');
    expect(vsPerfect.cpuBand).toBe('good');
  });

  it('a big arm (8+) can rescue a wild throw into the zone', () => {
    const ace = plain({ stats: { contact: 5, power: 5, speed: 5, pitching: 10, fielding: 5 } });
    // Ace: nudge roll 0.1 < 0.35 -> wild becomes weak; isBall 0.5 > 0.45 -> strike.
    const rescued = resolveCpuPitch('wild', ace, plain({}), seq([0.1, 0.5, 0.5]));
    expect(rescued.isBall).toBe(false);
    // Average arm, same rolls: stays wild -> 0.5 < 0.85 -> ball. (First roll goes
    // to the isBall check since there's no nudge roll.)
    const notRescued = resolveCpuPitch('wild', plain({}), plain({}), seq([0.1, 0.5, 0.5]));
    expect(notRescued.isBall).toBe(true);
  });

  it('AI wild pitches get rarer with a better pitching stat', () => {
    const wildKid = plain({ stats: { contact: 5, power: 5, speed: 5, pitching: 1, fielding: 5 } });
    const ace = plain({ stats: { contact: 5, power: 5, speed: 5, pitching: 10, fielding: 5 } });
    expect(rollAiWildPitch(wildKid, () => 0.1)).toBe(true);
    expect(rollAiWildPitch(ace, () => 0.1)).toBe(false);
  });

  it('swinging at a wild pitch caps the band', () => {
    expect(wildSwingBand('perfect')).toBe('weak');
    expect(wildSwingBand('good')).toBe('weak');
    expect(wildSwingBand('weak')).toBe('miss');
    expect(wildSwingBand('miss')).toBe('miss');
  });
});

describe('inning: balls & walks', () => {
  const ball = { kind: 'ball' as const, bases: 0, description: 'Ball!' };

  it('balls 1-3 do not end the at-bat', () => {
    let s = newHalfInning();
    for (let i = 1; i <= 3; i++) {
      const res = applyAtBat(s, ball);
      s = res.state;
      expect(s.count.balls).toBe(i);
      expect(res.batterDone).toBe(false);
      expect(res.movements).toEqual([]);
    }
  });

  it('ball four with the bases empty walks the batter to first', () => {
    const s = newHalfInning();
    s.count.balls = 3;
    const res = applyAtBat(s, ball);
    expect(res.batterDone).toBe(true);
    expect(res.batterOut).toBe(false);
    expect(res.runsScored).toBe(0);
    expect(res.state.bases).toEqual([true, false, false]);
    expect(res.state.count).toEqual({ balls: 0, strikes: 0 });
    expect(res.movements).toEqual([{ fromBase: 0, toBase: 1 }]);
  });

  it('a walk moves only forced runners (runner on 2nd stays put)', () => {
    const s = newHalfInning();
    s.bases = [false, true, false];
    s.count.balls = 3;
    const res = applyAtBat(s, ball);
    expect(res.runsScored).toBe(0);
    expect(res.state.bases).toEqual([true, true, false]);
    expect(res.movements).toEqual([{ fromBase: 0, toBase: 1 }]);
  });

  it('a bases-loaded walk forces in a run and keeps the bases loaded', () => {
    const s = newHalfInning();
    s.bases = [true, true, true];
    s.count.balls = 3;
    const res = applyAtBat(s, ball);
    expect(res.runsScored).toBe(1);
    expect(res.state.bases).toEqual([true, true, true]);
    expect(res.movements).toContainEqual({ fromBase: 3, toBase: 4 });
    expect(res.movements).toContainEqual({ fromBase: 0, toBase: 1 });
  });
});

describe('gameflow: walk-offs, skipped bottoms, bonus innings', () => {
  it('skips the bottom of the final inning when the home CPU already leads', () => {
    expect(shouldSkipBottom(2, 2, 3, 1)).toBe(true);
    expect(shouldSkipBottom(2, 2, 1, 1)).toBe(false); // tied: they still bat
    expect(shouldSkipBottom(2, 2, 1, 3)).toBe(false); // trailing: they still bat
    expect(shouldSkipBottom(1, 2, 5, 0)).toBe(false); // mid-game: always play
    expect(shouldSkipBottom(3, 2, 2, 1)).toBe(true); // extra innings too
  });

  it('walk-off only triggers in the bottom of a final/extra inning', () => {
    expect(isWalkOff(2, 2, 'bottom', 3, 2)).toBe(true);
    expect(isWalkOff(3, 2, 'bottom', 3, 2)).toBe(true); // extra inning
    expect(isWalkOff(1, 2, 'bottom', 3, 2)).toBe(false); // too early
    expect(isWalkOff(2, 2, 'top', 3, 2)).toBe(false); // wrong half
    expect(isWalkOff(2, 2, 'bottom', 2, 2)).toBe(false); // not ahead yet
  });

  it('a tie after regulation earns exactly one bonus inning, then stands', () => {
    // Tied after the bottom of the 2nd -> bonus inning 3.
    expect(decideAfterHalf(2, 'bottom', 2, 2, 2, 1)).toEqual({
      done: false,
      inning: 3,
      half: 'top',
      extra: true,
    });
    // Still tied after the bonus inning -> the tie stands.
    expect(decideAfterHalf(3, 'bottom', 2, 2, 2, 1)).toEqual({ done: true, tie: true });
    // Decided after the bottom -> game over.
    expect(decideAfterHalf(2, 'bottom', 2, 1, 3, 1)).toEqual({ done: true, tie: false });
    // Normal mid-game transitions.
    expect(decideAfterHalf(1, 'top', 2, 0, 0, 1)).toEqual({
      done: false,
      inning: 1,
      half: 'bottom',
      extra: false,
    });
    expect(decideAfterHalf(1, 'bottom', 2, 0, 0, 1)).toEqual({
      done: false,
      inning: 2,
      half: 'top',
      extra: false,
    });
  });
});

describe('sanity: a full simulated game always terminates with a score', () => {
  it('plays 2 innings without hanging (live plays included)', () => {
    // Draft two teams greedily.
    let d = createDraft(ROSTER.map((c) => c.id));
    let guard = 0;
    while (!isDraftComplete(d) && guard++ < 100) {
      d = applyPick(d, chooseAiPick(d, () => Math.random()));
    }

    const POSITIONS: PositionId[] = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
    const params = resolveLiveParams('kid');
    const defenseFor = (team: string[]) =>
      POSITIONS.map((p, i) => ({ position: p, charId: team[i % team.length] }));

    // Drive one live play to completion with plausible scripted inputs: the
    // headless equivalent of the GameScene update() loop.
    const runLive = (s: LivePlayState) => {
      let threw = false;
      let g = 0;
      while (s.phase !== 'done' && g++ < 2000) {
        const inputs =
          s.mode === 'offense'
            ? { run: Math.random() < 0.15 }
            : s.ball.phase === 'held' && !threw
              ? ((threw = true),
                { throwTo: { base: (1 + Math.floor(Math.random() * 4)) as 1 | 2 | 3 | 4, power: Math.random() } })
              : { pointer: s.ball.pos };
        s = stepLivePlay(s, inputs, 50, params, () => Math.random());
      }
      return finishLivePlay(s);
    };

    // Both halves fold contact through the live sim, like GameScene does.
    const contactOrCount = (
      band: SwingBand,
      batter: Character,
      pitcher: Character,
      mode: 'offense' | 'defense',
      state: ReturnType<typeof newHalfInning>,
      defense: Array<{ position: PositionId; charId: string }>
    ) => {
      const r = resolveContact(band, batter, pitcher, () => Math.random());
      if (r.kind !== 'inPlay') return applyAtBat(state, { kind: r.kind, bases: 0, description: '' });
      if (r.launch.homer) return applyAtBat(state, { kind: 'hit', bases: 4, description: 'HR' });
      const baseRunners = ([1, 2, 3] as const)
        .filter((b) => state.bases[b - 1])
        .map((b) => ({ base: b, charId: `r${b}`, speed: 5 }));
      const live = startLivePlay({
        mode,
        launch: r.launch,
        batter: { charId: batter.id, speed: batter.stats.speed },
        baseRunners,
        defense,
        outs: state.outs,
        params,
      });
      return applyLivePlay(state, runLive(live));
    };

    // Player-style half: random swing bands; the AI defense fields the sim.
    const bat = (team: string[], pitcher: Character, defense: ReturnType<typeof defenseFor>) => {
      let s = newHalfInning();
      let i = 0;
      let g = 0;
      while (s.outs < 3 && g++ < 200) {
        const batter = getCharacter(team[i % team.length]);
        const bands = ['perfect', 'good', 'weak', 'miss'] as const;
        const band = bands[Math.floor(Math.random() * 4)];
        const applied = contactOrCount(band, batter, pitcher, 'offense', s, defense);
        s = applied.state;
        if (applied.batterDone) i++;
      }
      return s.runs;
    };
    // CPU-style half: random pitch bands through resolveCpuPitch (balls, walks,
    // takes, and chases included) — the same path GameScene's defense half uses.
    const pitchTo = (team: string[], pitcher: Character, defense: ReturnType<typeof defenseFor>) => {
      let s = newHalfInning();
      let i = 0;
      let g = 0;
      while (s.outs < 3 && g++ < 400) {
        const batter = getCharacter(team[i % team.length]);
        const bands = ['perfect', 'good', 'weak', 'wild'] as const;
        const band = bands[Math.floor(Math.random() * 4)];
        const plan = resolveCpuPitch(band, pitcher, batter, () => Math.random());
        const applied = plan.cpuSwings
          ? contactOrCount(plan.cpuBand, batter, pitcher, 'defense', s, defense)
          : applyAtBat(
              s,
              plan.isBall
                ? { kind: 'ball' as const, bases: 0, description: 'Ball!' }
                : { kind: 'strike' as const, bases: 0, description: 'Strike looking!' }
            );
        s = applied.state;
        if (applied.batterDone) i++;
      }
      return s.runs;
    };

    const aiPitcher = getCharacter(d.aiTeam[0]);
    const playerPitcher = getCharacter(d.playerTeam[0]);
    const aiDefense = defenseFor(d.aiTeam);
    const playerDefense = defenseFor(d.playerTeam);
    let playerScore = 0;
    let aiScore = 0;
    for (let inn = 0; inn < 2; inn++) {
      playerScore += bat(d.playerTeam, aiPitcher, aiDefense);
      aiScore += pitchTo(d.aiTeam, playerPitcher, playerDefense);
    }
    expect(Number.isFinite(playerScore)).toBe(true);
    expect(Number.isFinite(aiScore)).toBe(true);
    expect(playerScore).toBeGreaterThanOrEqual(0);
    expect(aiScore).toBeGreaterThanOrEqual(0);
  });
});
