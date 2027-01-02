// ---------------------------------------------------------------------------
// Skill levels (`assist.ts`): identity at NORMAL, inert without a person, and a
// real difference in a live game where a person bats.
// ---------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import { assistBatter, assistPitchPlan, assistSwing, cpuRunsOn, parseSkill, SKILLS, type Skill } from './assist';
import { simulateGame, simulateGameLive, type GameResult, type GameSpec, type LiveFrame } from './game';
import { choosePitch, isStrike, pitchPreview, throwPitch } from './atbat';
import { neverSwings, pitchMenu } from './quirks';
import { makeRng } from './rng';
import { zoneBandFt } from './athletes';
import { ROSTER, getCharacter } from '../../data/characters';

const AWAY = ROSTER.slice(0, 9).map((c) => c.id);
const HOME = ROSTER.slice(9, 18).map((c) => c.id);
const spec = (over: Partial<GameSpec> = {}): GameSpec => ({
  away: { name: 'Rockets', ids: AWAY },
  home: { name: 'Comets', ids: HOME },
  lookup: getCharacter,
  regulationInnings: 2,
  ...over,
});
const fp = (g: GameResult) => JSON.stringify([g.awayScore, g.homeScore, g.tally, g.log.length]);
const pitchSpec = () => ({ pitcher: ROSTER[0], batter: ROSTER[1], count: { balls: 0, strikes: 0 } });

describe('skill levels are pure and bounded', () => {
  it('parses only known levels and defaults to normal', () => {
    expect(parseSkill('tball')).toBe('tball');
    expect(parseSkill('allstar')).toBe('allstar');
    expect(parseSkill('nope')).toBe('normal');
    expect(parseSkill(null)).toBe('normal');
  });

  it('NORMAL is the identity: same swing, no plan, same batter object', () => {
    const inFlight = throwPitch(pitchSpec(), makeRng('n'));
    const swing = { atSec: inFlight.travelSec + 0.1, aimHeightFt: 1 };
    expect(assistSwing('normal', swing, inFlight)).toBe(swing);
    expect(assistPitchPlan('normal', pitchSpec(), makeRng('n'))).toBeUndefined();
    expect(assistBatter('normal', ROSTER[3])).toBe(ROSTER[3]);
  });

  it('T-BALL pulls the swing toward the pitch without reaching it', () => {
    const inFlight = throwPitch(pitchSpec(), makeRng('t'));
    const swing = { atSec: inFlight.travelSec + 0.1, aimHeightFt: inFlight.crossing.y - 1 };
    const a = assistSwing('tball', swing, inFlight)!;
    expect(Math.abs(a.atSec - inFlight.travelSec)).toBeLessThan(0.1);
    expect(Math.abs(a.atSec - inFlight.travelSec)).toBeGreaterThan(0);
    expect(Math.abs(a.aimHeightFt - inFlight.crossing.y)).toBeLessThan(1);
    expect(assistSwing('tball', undefined, inFlight)).toBeUndefined();
  });

  it('T-BALL throws a changeup down the middle; ALL-STAR paints', () => {
    const [lo, hi] = zoneBandFt();
    const meat = assistPitchPlan('tball', pitchSpec(), makeRng('m'))!;
    expect(meat).toEqual({ kind: 'fastball', aimLateralFt: 0, aimHeightFt: (lo + hi) / 2 });
    const edges = Array.from({ length: 40 }, (_, i) => assistPitchPlan('allstar', pitchSpec(), makeRng(`e${i}`))!);
    expect(edges.some((p) => p.aimLateralFt !== 0 || p.aimHeightFt !== (lo + hi) / 2)).toBe(true);
  });

  it('clamps the CPU batter contact stat to 1..10', () => {
    for (const c of ROSTER) {
      const weak = assistBatter('tball', c).stats.contact;
      const sharp = assistBatter('allstar', c).stats.contact;
      expect(weak).toBeGreaterThanOrEqual(1);
      expect(sharp).toBeLessThanOrEqual(10);
      expect(weak).toBeLessThanOrEqual(c.stats.contact);
      expect(sharp).toBeGreaterThanOrEqual(c.stats.contact);
    }
  });
});

describe('a solo batter’s opening pitch', () => {
  it('gives every arm a real in-zone delivery without changing its menu', () => {
    const story = { bases: [false, false, false] as const, lead: 0, heaterReady: true };
    for (const pitcher of ROSTER) {
      const pitch = { ...pitchSpec(), pitcher, story };
      const positions = new Set<number>();
      for (let i = 0; i < 6; ++i) {
        const p = throwPitch(pitch, makeRng('first' + i), undefined, 'first');
        if (p.kind !== 'crazy') expect(pitchMenu(pitcher)).toContain(p.kind);
        expect(isStrike(p.crossing), pitcher.name).toBe(true);
        positions.add(p.crossing.x);
      }
      expect(positions.size).toBeGreaterThan(1);
    }
  });

  it('corrects lateral break without changing the CPU pitch mix or removing misses', () => {
    const spec = { ...pitchSpec(), count: { balls: 1, strikes: 0 } };
    let bends = 0, misses = 0;
    for (let i = 0; i < 36; ++i) {
      const rng = makeRng('behind' + i);
      const plan = choosePitch(spec, rng.fork('choose'));
      const ordinary = throwPitch(spec, rng);
      const corrected = throwPitch(spec, rng, undefined, 'behind');
      expect(corrected.kind).toBe(ordinary.kind);
      const { dx } = pitchPreview(spec.pitcher, plan.kind, false, null);
      if (dx) {
        bends++;
        expect(ordinary.crossing.x - corrected.crossing.x).toBeCloseTo(dx, 0);
      } else expect(corrected).toEqual(ordinary);
      if (!isStrike(corrected.crossing)) misses++;
    }
    expect(bends).toBeGreaterThan(0);
    expect(misses).toBeGreaterThan(0);
  });

  it('never redirects a player’s chosen pitch, even on the opening delivery', () => {
    const plan = { kind: 'curve', aimHeightFt: 2, aimLateralFt: -.4 } as const;
    const actual = throwPitch(pitchSpec(), makeRng('plan'), plan);
    for (const opening of ['first', 'behind'] as const) {
      expect(throwPitch(pitchSpec(), makeRng('plan'), plan, opening)).toEqual(actual);
    }
  });

  it('saves the opening delivery for the first batter who can use it', () => {
    const winnie = ROSTER.find(neverSwings)!;
    const ids = [winnie.id, ...AWAY.filter(id => id !== winnie.id)].slice(0, 9);
    const home = ROSTER.filter(c => !ids.includes(c.id)).slice(0, 9).map(c => c.id);
    const first = (skill: Skill, humanBatting: GameSpec['humanBatting']) => {
      const it = simulateGameLive(spec({
        away: { name: 'A', ids, order: ids }, home: { name: 'B', ids: home },
        stories: true, humanSide: 'away', humanBatting, skill,
      }), makeRng('wait'));
      const seen = [];
      for (let r = it.next(); !r.done; r = it.next({})) {
        if (r.value.phase !== 'pitch' || !r.value.pitch) continue;
        seen.push(r.value.pitch.crossing);
        if (r.value.batterId !== winnie.id) break;
      }
      return seen;
    };
    const solo = first('normal', 'away');
    expect(solo.length).toBeGreaterThan(1);
    expect(solo.slice(0, -1)).toEqual(first('normal', 'none').slice(0, -1));
    expect(isStrike(solo[solo.length - 1])).toBe(true);
    expect(first('allstar', 'away')).toEqual(first('allstar', 'none'));
  });
});

describe('★ a skill level touches only a person’s game', () => {
  it('without a human side every level fingerprints identically', () => {
    const base = fp(simulateGame(spec(), makeRng('a')));
    for (const skill of SKILLS) expect(fp(simulateGame(spec({ skill }), makeRng('a')))).toBe(base);
  }, 60_000);

  /** Drive a game where the person bats the top half with a late, low swing on every pitch. */
  function personBats(skill: 'tball' | 'rookie' | 'normal', seed: string, same = false): { swings: number; inPlay: number; hits: number; ks: number } {
    let swings = 0;
    let inPlay = 0;
    let top = false;
    let hits = 0;
    let ks = 0;
    const it = simulateGameLive(
      spec({
        humanSide: 'away',
        skill,
        onEvent: (e) => {
          if (e.t === 'contact' && !e.foul && top) inPlay++;
          if (e.t === 'pa' && top && e.result === 'hit') hits++;
          if (e.t === 'pa' && top && e.result === 'k') ks++;
        },
      }),
      makeRng(seed)
    );
    let r = it.next();
    for (let n = 0; !r.done && n < 200_000; n++) {
      const f: LiveFrame = r.value;
      top = f.half === 'top';
      if (f.phase === 'pitch' && f.half === 'top' && f.pitch) {
        // A clumsy child: late and low, by an amount that wanders — or, with
        // `same`, the identical tap every time.
        const late = same ? 0.09 : [0.09, 0.05, 0.12, 0.07][swings % 4];
        swings++;
        r = it.next({ swing: { atSec: f.pitch.travelSec + late, aimHeightFt: 1.2 } });
        continue;
      }
      r = it.next({});
    }
    return { swings, inPlay, hits, ks };
  }

  it('T-BALL turns the same clumsy swing into more balls in play than NORMAL', () => {
    const sum = (skill: 'tball' | 'rookie' | 'normal') =>
      ['s1', 's2', 's4', 's5'].map((seed) => personBats(skill, seed)).reduce(
        (a, b) => ({ hits: a.hits + b.hits, ks: a.ks + b.ks }),
        { hits: 0, ks: 0 }
      );
    const tb = sum('tball');
    const nm = sum('normal');
    const rk = sum('rookie');
    // Ordering, not values: each easier level helps the same clumsy child.
    expect(tb.hits).toBeGreaterThan(nm.hits);
    expect(tb.ks).toBeLessThan(nm.ks);
    expect(rk.ks).toBeLessThan(nm.ks);
    expect(tb.ks).toBeLessThanOrEqual(rk.ks);
  }, 240_000);

  it('T-BALL never runs a plate appearance into the pitch cap', () => {
    // The same late tap on every pitch: without the patience ramp this fouls
    // forever and the sim throws.
    expect(() => personBats('tball', 's3', true)).not.toThrow();
  }, 60_000);
});

describe('★ the league rule: the CPU does not run on a child', () => {
  it('T-BALL and ROOKIE hold the CPU’s runners; NORMAL and ALL-STAR let them go', () => {
    expect(cpuRunsOn('tball')).toBe(false);
    expect(cpuRunsOn('rookie')).toBe(false);
    expect(cpuRunsOn('normal')).toBe(true);
    expect(cpuRunsOn('allstar')).toBe(true);
  });

  it('★ with a person fielding at T-BALL no steal is ever attempted against them, and at NORMAL some are', () => {
    const attempts = (skill: Skill): number => {
      let n = 0;
      // The person is HOME: they field the top half, where the CPU's runners are.
      const it = simulateGameLive(spec({ humanSide: 'home', skill, onEvent: (e) => { if (e.t === 'steal') n++; } }), makeRng('league'));
      let r = it.next();
      let guard = 0;
      while (!r.done && guard++ < 2_000_000) r = it.next();
      return n;
    };
    expect(attempts('tball')).toBe(0);
    expect(attempts('rookie')).toBe(0);
    expect(attempts('normal')).toBeGreaterThan(0);
  }, 60_000);
});
