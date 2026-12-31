// ---------------------------------------------------------------------------
// The CI slice of the statistical harness.
//
// ★ WHAT A SLICE CAN AND CANNOT DO. It runs a fraction of `npm run sim:harness`
// through the SAME aggregator, so it cannot measure something subtly different
// from the full run — but it is small enough that a rate wobbles. Every band
// here is therefore sized against the difference between the slice and the full
// run, both of which are on the record in `sim.harnessMethod`, and not drawn
// tight around the slice's own number.
//
// ★ AND WHAT IT IS FOR, which is not "checking the numbers are right". Most of
// them are not known to be right — `sim.plateDiscipline` and `sim.babip` are
// pinned, not conformed, because there is no published band for
// four-to-eight-year-olds to hold them to. What this file asserts is the part
// that IS falsifiable without a band:
//
//   1. INTERNAL CONSISTENCY — a split that sums to one, a BABIP that is hits
//      over balls in play, rates inside [0, 1]. Cheap, and they caught nothing;
//      they are here so that a future refactor of `rates()` cannot quietly
//      change what a number means.
//   2. ORDERING — better contact strikes out less, more power hits it harder.
//      These are the assertions with teeth, because they are true of baseball
//      and of any model worth shipping, and no band is needed to state them.
//   3. SHAPE — no launch-angle bin may hold an implausible share. That one is
//      written from experience: PR 8's first histogram had 22% of fair balls in
//      the single 5-degree bin at the top of the scale, because `resolveSwing`
//      clamped a bat that had missed into a graze at exactly 90 degrees. The
//      totals all looked reasonable. See `sim.contactGeometry`.
//   4. THE PIN — today's rates, in bands wide enough to survive noise and tight
//      enough that a retune has to come here and say so.
// ---------------------------------------------------------------------------

// ★ EVERY GAME IN THIS FILE IS PLAYED WITH `stories: false`. These are the
// base physical model's assertions and pins — orderings in an injected stat,
// the batted-ball shape `sim.gameShape` records — and a kid's story is a
// second variable in exactly the place they control for one: Hattie's ball
// lands where it lands whatever her power, Winnie never swings whatever her
// contact. The stories are held to the game's shape by their own gate
// (`quirks.test.ts` § the story does not break the game it is told in).

import { beforeAll, describe, it, expect } from 'vitest';
import { simulateGame, type GameSpec } from './game';
import {
  newTotals,
  observe,
  observeGame,
  rates,
  classifyLaunch,
  percentileFromBins,
  LAUNCH_CUTS,
  type HarnessTotals,
} from './harness';
import { makeRng } from './rng';
import { VENUE_GEOMETRY, type VenueId } from './field';
import { simulatePlay } from './play';
import { planDefence } from './lineup';
import { ATBAT, BAT, resolvePlate } from './params';
import { ROSTER, getCharacter } from '../../data/characters';

const VENUES = Object.keys(VENUE_GEOMETRY) as VenueId[];

/**
 * ★ THE SLICE'S BUDGET, in `game.test.ts`'s idiom and for its reason.
 *
 * A game costs ~84ms once the release memo is warm; twenty of them is under two
 * seconds on the machine that measured it and comfortably past vitest's 5s
 * default on a contended CI runner. #45's lesson is that the answer to a slow
 * suite is to remove the waste and only then state a budget — the waste was
 * removed in PR 7 (1.7s per game to 0.14s, then 84ms) and what is left is games
 * being played, which is the thing under test.
 *
 * `npm run sim:harness` is 874 games. This is 20. Cut THIS if it gets slow,
 * never the full run — the 50k figure is a promise `rng.ts` made when it chose
 * sfc32 over mulberry32.
 */
const SLICE_MS = 60_000;
const SLICE_GAMES = 20;

/** The rotation the full run uses, so the slice sees the same roster spread. */
function teamsFor(n: number) {
  const off = (n * 7) % ROSTER.length;
  const at = (i: number) => ROSTER[(off + i) % ROSTER.length].id;
  return {
    away: { name: 'AWAY', ids: Array.from({ length: 9 }, (_, i) => at(i)) },
    home: { name: 'HOME', ids: Array.from({ length: 9 }, (_, i) => at(i + 9)) },
  };
}

/**
 * Run games into a fresh set of totals.
 *
 * ★ EACH GAME GETS ITS OWN ROOT SEED. The per-plate-appearance fork key is
 * `${inning}${half}${lineupIdx}`, which is NOT unique across games — two
 * `simulateGame` calls sharing a root produce byte-identical games, and a
 * harness would happily measure one game twenty times.
 */
function run(games: number, tag: string, over: Partial<GameSpec> = {}): HarnessTotals {
  const t = newTotals();
  for (let i = 0; i < games; i++) {
    const { away, home } = teamsFor(i);
    const g = simulateGame(
      {
        away,
        home,
        lookup: getCharacter,
        stories: false,
        geo: VENUE_GEOMETRY[VENUES[i % VENUES.length]],
        onEvent: (e) => observe(t, e),
        ...over,
      },
      makeRng(`pr8:${tag}:${i}`)
    );
    observeGame(t, g);
  }
  return t;
}

let slice: HarnessTotals;
let r: ReturnType<typeof rates>;

beforeAll(() => {
  slice = run(SLICE_GAMES, 'slice');
  r = rates(slice);
}, SLICE_MS);

describe('the aggregator says what it means', () => {
  it('sums the batted-ball split to one', () => {
    const total = r.split.ground + r.split.line + r.split.fly + r.split.popup;
    expect(total).toBeCloseTo(1, 9);
  });

  it('classifies on the stated cuts, boundaries included', () => {
    expect(classifyLaunch(LAUNCH_CUTS.ground - 0.001)).toBe('ground');
    expect(classifyLaunch(LAUNCH_CUTS.ground)).toBe('line');
    expect(classifyLaunch(LAUNCH_CUTS.line)).toBe('fly');
    expect(classifyLaunch(LAUNCH_CUTS.fly)).toBe('popup');
    expect(classifyLaunch(-45)).toBe('ground');
  });

  it('computes BABIP as hits over balls in play, both excluding home runs', () => {
    const hits = slice.byHit['1B'] + slice.byHit['2B'] + slice.byHit['3B'] + slice.byHit.HR;
    expect(r.babip).toBeCloseTo(
      (hits - slice.byHit.HR) / (slice.battedFair - slice.byHit.HR),
      9
    );
    // And a foul is not a ball in play — the denominator must exclude them.
    expect(slice.battedFoul).toBeGreaterThan(0);
    expect(slice.battedFair + slice.byHit.out).not.toBe(NaN);
  });

  it('keeps every rate inside [0, 1]', () => {
    for (const [k, v] of Object.entries(r)) {
      if (typeof v !== 'number') continue;
      // Per-GAME counts are not rates. `stealAttemptsPerGame` joined them in
      // PR 12; `stealSuccessPct` is a rate and stays in the check.
      if (
        ['games', 'plateAppearances', 'pitchesPerPlateAppearance', 'runsPerGame', 'stealAttemptsPerGame'].includes(k)
      )
        continue;
      if (k.endsWith('Mph') || k.endsWith('Deg')) continue;
      expect(v, k).toBeGreaterThanOrEqual(0);
      expect(v, k).toBeLessThanOrEqual(1);
    }
  });

  it('reads a percentile off the histogram at bin resolution', () => {
    // Ten in one bin: every percentile is that bin's midpoint.
    const bins = [0, 0, 10, 0];
    expect(percentileFromBins(bins, 5, 0, 0.5)).toBe(12.5);
    expect(percentileFromBins(bins, 5, 0, 0.9)).toBe(12.5);
    expect(percentileFromBins([1, 1], 2, 0, 0.5)).toBe(1);
    expect(percentileFromBins([0, 0], 2, 0, 0.5)).toBeNaN();
  });

  it('counts every pitch exactly once', () => {
    // Swings and takes partition the pitches; so do in-zone and out-of-zone.
    expect(slice.pitchesInZone + slice.pitchesOutOfZone).toBe(slice.pitches);
    expect(slice.swingsInZone + slice.swingsOutOfZone).toBe(slice.swings);
    expect(slice.swings).toBeLessThanOrEqual(slice.pitches);
  });
});

describe('★ the override seam actually overrides', () => {
  // ★ A SEAM NOTHING TESTS IS A SEAM THAT CAN SILENTLY STOP WORKING, and this
  // one fails in the worst possible direction: if `resolvePlate` ignored its
  // argument, `sim:plate-sweep` would run 300 candidates against the SHIPPED
  // constants and print 300 rows of seed noise as if they were 300 different
  // tunings. Nothing would fail; the sweep would just be wrong, and a retune
  // would be chosen from it. The gate sweep found this missing.
  //
  // Same lesson as PR 8's unread `SimEvent` fields, one level up: a field nobody
  // reads is a field nobody can trust, and a parameter nobody honours is worse,
  // because it looks honoured.
  it('★ resolvePlate takes the override, and falls back when there is none', () => {
    expect(resolvePlate().attackAngleDeg).toBe(BAT.ATTACK_ANGLE_DEG);
    expect(resolvePlate().undercutFromJudge).toBe(ATBAT.UNDERCUT_FROM_JUDGE);
    expect(resolvePlate({ attackAngleDeg: 21 }).attackAngleDeg).toBe(21);
    expect(resolvePlate({ undercutFromJudge: 0.07 }).undercutFromJudge).toBe(0.07);
    expect(resolvePlate({ pullDegPerFt: 3 }).pullDegPerFt).toBe(3);
    expect(resolvePlate({ twoStrikeProtectFt: 1.4 }).twoStrikeProtectFt).toBe(1.4);
    // A partial override leaves the rest shipped — the sweep varies one axis.
    expect(resolvePlate({ attackAngleDeg: 21 }).pullDegPerFt).toBe(BAT.PULL_DEG_PER_FT);
  });

  it('★ reaches all the way through a GAME, which is what the sweep drives', () => {
    // Not a unit test of the resolver — the whole thread, `GameSpec.plate` ->
    // `playAtBat` -> `pitchAndSwing` -> `resolveSwing`. Each override must move
    // the statistic it owns, or the sweep's axes are decorative.
    const base = rates(run(4, 'seam-base'));
    const steep = rates(run(4, 'seam-base', { plate: { attackAngleDeg: 30 } }));
    expect(steep.launchAngleMeanDeg, 'attack angle moves the launch mean').toBeGreaterThan(
      base.launchAngleMeanDeg + 8
    );

    const narrow = rates(run(4, 'seam-base', { plate: { undercutFromJudge: 0.05 } }));
    expect(narrow.split.popup, 'a narrow undercut kills pop-ups').toBeLessThan(base.split.popup);

    // ★ ASSERTED ON THE SWING RATE, NOT THE STRIKEOUT RATE, and the difference
    // is a finding. `TWO_STRIKE_PROTECT_FT` widens what a batter offers at with
    // two strikes, so the two-strike SWING rate is what it directly controls and
    // that is monotonic. Its effect on STRIKEOUTS is not: measured over 80 games
    // per point, K% runs 44.4 / 40.4 / 42.5 / 45.1 / 47.4 for protection
    // 0 / 0.25 / 0.55 / 0.9 / 1.5 — a minimum near 0.25, with our shipped 0.55
    // past it. See `sim.plateDiscipline.theProtectionCurveIsNotMonotonic`.
    const noProtect = rates(run(4, 'seam-base', { plate: { twoStrikeProtectFt: 0 } }));
    expect(noProtect.twoStrikeSwingPct, 'no protection is fewer two-strike swings').toBeLessThan(
      base.twoStrikeSwingPct
    );

    const pull = rates(run(4, 'seam-base', { plate: { pullDegPerFt: 2 } }));
    expect(pull.foulPct, 'almost no pull is almost no foul').toBeLessThan(base.foulPct);
  }, SLICE_MS);
});

describe('★ the assertions that need no band', () => {
  it('★ strikes out a bad-contact lineup more than a good-contact one', () => {
    // The single most falsifiable thing the harness can say, and it does not
    // need to know what the right strikeout rate IS.
    const byContact = [...ROSTER].sort((a, b) => b.stats.contact - a.stats.contact);
    const best = byContact.slice(0, 9).map((c) => c.id);
    const worst = byContact.slice(-9).map((c) => c.id);
    const one = (ids: string[], tag: string) => {
      const t = newTotals();
      for (let i = 0; i < 6; i++) {
        const g = simulateGame(
          {
            away: { name: 'A', ids },
            home: { name: 'B', ids },
            lookup: getCharacter,
        stories: false,
            onEvent: (e) => observe(t, e),
          },
          makeRng(`pr8:${tag}:${i}`)
        );
        observeGame(t, g);
      }
      return rates(t);
    };
    const good = one(best, 'good');
    const bad = one(worst, 'bad');
    expect(bad.strikeoutPct).toBeGreaterThan(good.strikeoutPct);
    expect(bad.whiffPct).toBeGreaterThan(good.whiffPct);
    // And the good eye chases less, which is the other half of the same stat.
    expect(good.chasePct).toBeLessThan(bad.chasePct);
  }, SLICE_MS);

  it('★ converts more balls in play with a better-fielding defence', () => {
    // ★ THE DEFENSIVE TWIN, ADDED IN PR 10, AND IT TOOK THREE TRIES TO MAKE IT
    // MEAN ANYTHING. The offensive orderings have been the real gate since PR 8
    // because they need no band; a defence retune needs the same thing pointing
    // at it. Both earlier versions passed for the wrong reason:
    //
    //   1. Top nine gloves vs bottom nine ALSO sorts speed and arm, and on this
    //      roster they correlate the wrong way — the best-glove nine conceded a
    //      HIGHER BABIP (.721 vs .699) and the assertion failed for a reason
    //      unrelated to fielding.
    //   2. Injecting a uniform `fielding` through `lookup` fixed that, and was
    //      still confounded: `planDefence` scores positions on `fielding`, so
    //      changing everyone's stat changes WHO PLAYS WHERE. The gate sweep
    //      proved it — hardcoding `glove` AND the reaction inside `makeFielder`,
    //      so the stat could not reach the defence at all, and the test STILL
    //      passed.
    //
    // So it is asserted at the PLAY level, where the position map is an explicit
    // input and cannot move. Same nine kids, same posts, same seeds, same balls;
    // the only thing that varies is the stat.
    const ids = ROSTER.slice(0, 9).map((c) => c.id);
    const positions = planDefence(ids, getCharacter).positions;
    const hitRate = (fielding: number) => {
      const look = (id: string) => {
        const c = getCharacter(id);
        return { ...c, stats: { ...c.stats, fielding } };
      };
      let hits = 0;
      let n = 0;
      for (let sprayDeg = -40; sprayDeg <= 40; sprayDeg += 8) {
        for (const ev of [50, 62, 74]) {
          for (const launchAngleDeg of [-2, 8, 22]) {
            const o = simulatePlay(
              {
                launch: { exitVelocityFts: ev, launchAngleDeg, sprayDeg, spinRpm: 600, heightFt: 2.5 },
                defence: positions,
                batter: getCharacter(ids[0]),
                lookup: look,
                geo: VENUE_GEOMETRY.park,
                outs: 0,
              },
              // ★ THE SEED MUST NOT MENTION `fielding`. The first version keyed
              // it on the stat, so the two arms ran different random streams and
              // the "difference" was noise — the gate sweep caught it by
              // hardcoding the stat out of `makeFielder` entirely and watching
              // the test still pass. Same seed, same balls, one variable.
              makeRng(`glove:${sprayDeg}:${ev}:${launchAngleDeg}`),
              1 / 60
            );
            n++;
            if (!o.batterOut && o.outs === 0) hits++;
          }
        }
      }
      return hits / n;
    };
    const clumsy = hitRate(1);
    const sure = hitRate(10);
    expect(sure, `sure-handed ${sure.toFixed(3)} vs clumsy ${clumsy.toFixed(3)}`).toBeLessThan(clumsy);
  }, SLICE_MS);

  it('★ hits the ball harder with more power', () => {
    // ★ CONTROLLED FOR THE ROSTER, as the brief requires of every ordering
    // test and as the fielding twin below already is. Until 2026-11-03 this
    // compared the nine highest-power kids with the nine lowest, and the World
    // 1 re-cast showed what that confounds: the bottom nine BY POWER are the
    // table-setters and pests — contact 10/10/9/8/8/7/7/5/4, speed 6-10, two
    // of them never_strikes_out — and over thirty games they out-score the
    // sluggers' nine 11.9 to 7.0 runs a game while hitting the ball 13 mph
    // softer (K% 8 vs 21, BABIP .675 vs .587). That is the cast as designed,
    // not a sim fault, and selecting BY the stat cannot see it. Same nine kids,
    // same seeds, one variable: power injected through `lookup` at the
    // roster's realised extremes (`sim.batSpeed.rosterNote`).
    //
    // Twelve games, not six: power 2 -> 10 moves exit velocity 43 -> 61 mph
    // every time, but runs only by about two a game, and at six games one
    // seed set of four read it backwards (4.83 -> 4.67). At twelve all four
    // agree (4.3 -> 6.3, 5.5 -> 7.0, 4.3 -> 5.9, 4.3 -> 7.3).
    const ids = ROSTER.slice(0, 9).map((c) => c.id);
    const withPower = (power: number) => (id: string) => {
      const c = getCharacter(id);
      return { ...c, stats: { ...c.stats, power } };
    };
    const one = (power: number) => {
      const t = newTotals();
      for (let i = 0; i < 12; i++) {
        const g = simulateGame(
          {
            away: { name: 'A', ids },
            home: { name: 'B', ids },
            lookup: withPower(power),
        stories: false,
            onEvent: (e) => observe(t, e),
          },
          makeRng(`pr8:power:${i}`)
        );
        observeGame(t, g);
      }
      return rates(t);
    };
    const weak = one(2);
    const strong = one(10);
    expect(strong.exitVelocityMeanMph, `power 10 ${strong.exitVelocityMeanMph.toFixed(1)} vs power 2 ${weak.exitVelocityMeanMph.toFixed(1)} mph`)
      .toBeGreaterThan(weak.exitVelocityMeanMph);
    expect(strong.runsPerGame, `power 10 ${strong.runsPerGame.toFixed(2)} vs power 2 ${weak.runsPerGame.toFixed(2)} runs a game`)
      .toBeGreaterThan(weak.runsPerGame);
  }, SLICE_MS);
});

describe('★ the shape, which is what a total cannot show', () => {
  // ★ THIS IS THE GATE PR 8 WISHES IT HAD HAD. Before the geometry fix, 22% of
  // fair balls sat in the single 5-degree bin at the top of the launch-angle
  // scale and 8% more at the bottom, because `resolveSwing` clamped a bat that
  // had missed the ball into a graze at exactly asin(1). Every total was
  // plausible; only the distribution was absurd.
  it('★ stacks no launch-angle bin against the vertical', () => {
    const total = slice.laBins.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(200);
    const top = slice.laBins[slice.laBins.length - 1] / total;
    const bottom = slice.laBins[0] / total;
    // A continuous distribution cannot pile up at its own boundary. Before the
    // fix these read 0.22 and 0.08.
    expect(top, 'share in the topmost 5-degree bin').toBeLessThan(0.04);
    expect(bottom, 'share in the bottommost bin').toBeLessThan(0.04);
  });

  // ★ THERE IS DELIBERATELY NO "no angle reaches exactly 90" ASSERTION HERE,
  // and the reason is worth more than the test would have been: at 5-degree bin
  // resolution a saturated 90.0 and a perfectly ordinary 89.1 fall in the same
  // bucket, so a histogram CANNOT tell them apart. Written anyway, it would have
  // compared the top bin's midpoint against itself and failed for a reason that
  // has nothing to do with the sim.
  //
  // The exact boundary is asserted where the exact value exists — `contact.test`
  // sweeps undercuts past the barrel and requires `max(|launchAngle|) < 90`.
  // Here the measurable claim is the one above: no PILE-UP at the boundary.


  it('★ swings on a PLANE — the mean launch angle is positive', () => {
    // ★ THE ASSERTION NO TEST IN THIS REPO COULD MAKE UNTIL PR 9. `contact.ts`
    // derived the launch angle from an undercut that is exactly zero-mean
    // (`-bell() * judgeFt * k`), so the mean batted ball left at 0 degrees and
    // every kid swung dead level. The median read 2.5, which looks merely low;
    // the 60% ground share looked like a tuning problem. Only the MEAN says
    // "there is no swing plane here", and only because it has a value to be
    // wrong against.
    expect(r.launchAngleMeanDeg, 'a level swing reads 0 here').toBeGreaterThan(4);
    // It tracks the constant rather than floating free: the undercut is
    // symmetric, so the mean of the sum is the attack angle plus zero — give or
    // take the asin's curvature and the fouls that never reach the histogram.
    expect(Math.abs(r.launchAngleMeanDeg - BAT.ATTACK_ANGLE_DEG)).toBeLessThan(8);
  });

  it('puts the bulk of contact on the ground, as a kid with a heavy bat does', () => {
    // Not a borrowed band — a consequence of a 4ft child swinging under a
    // 46ft pitch. It is here so a change that inverts the split has to argue.
    expect(r.split.ground).toBeGreaterThan(r.split.line);
    expect(r.split.ground).toBeGreaterThan(r.split.fly);
    expect(r.split.ground).toBeGreaterThan(r.split.popup);
  });
});

describe('★ the pin — today, in bands a retune has to come and move', () => {
  // ★ THESE ARE PINNED, NOT CONFORMED, and the distinction is the whole reason
  // `measures.json` has a `status` field. Nothing published measures BABIP or
  // strikeout rate for four-to-eight-year-olds, and `sim.note` says plainly that
  // borrowing MLB's numbers is the failure the `reference` field exists to
  // prevent. So these bands say "this is what the sim does today", and
  // `sim.babip` / `sim.plateDiscipline` say what would close them.
  //
  // The width is the slice-vs-full-run difference, which is on the record in
  // `sim.harnessMethod`: over the quantities below the slice ran within 0.5pp to
  // 2.5pp of the 50,045-PA run, so the bands are +-6pp of an absolute rate.
  const near = (got: number, want: number, tol: number, what: string) => {
    expect(Math.abs(got - want), `${what}: ${got.toFixed(3)} vs pinned ${want}`).toBeLessThan(tol);
  };

  it('pins the plate', () => {
    // ★ PR 10 MOVED THIS, AND IT IS THE HEADLINE: 42.4% -> 17.3%, inside the
    // 15-20% design band in `sim.retuneTargets`. It could only be moved together
    // with the defence — PR 9 measured that doing it alone takes runs per game
    // from 4.90 to 15.35 — and the dial was `ATBAT.UNDERCUT_FROM_JUDGE`.
    near(r.strikeoutPct, 0.173, 0.06, 'strikeout rate');
    near(r.walkPct, 0.104, 0.05, 'walk rate');
    near(r.zonePct, 0.500, 0.06, 'share of pitches in the zone');
    near(r.whiffPct, 0.135, 0.06, 'whiff rate');
    near(r.pitchesPerPlateAppearance, 3.99, 0.6, 'pitches per PA');
  });

  it('★ pins the count-aware and hit-type numbers the gate sweep found unread', () => {
    // Both of these were emitted and aggregated by nothing. Replacing the count
    // with a constant 0-0, and crediting every baserunner a single, each moved
    // no assertion at all — so each got one.
    expect(slice.twoStrikePitches, 'two-strike pitches happen').toBeGreaterThan(50);
    // `TWO_STRIKE_PROTECT_FT` is what makes a batter offer at a pitch he reads
    // as a ball once he has two strikes. If the count were not reaching the
    // observer, this would sit at the ordinary swing rate.
    expect(r.twoStrikeSwingPct, 'protection widens the swing').toBeGreaterThan(
      slice.swings / slice.pitches
    );
    near(r.twoStrikeSwingPct, 0.561, 0.12, 'two-strike swing rate');
    // Hit type is DERIVED from where the batter ended up; if it collapsed to
    // "everyone gets a single", this is the number that would notice.
    near(r.extraBasePct, 0.149, 0.09, 'extra-base share of hits');
    expect(slice.byHit['2B'] + slice.byHit['3B'], 'extra-base hits occur').toBeGreaterThan(5);
  });

  it('★ pins the steal, which is a level this PR reports rather than defends', () => {
    // ★ 10.29 ATTEMPTS A GAME AT 95.8% IS TOO MANY, and it is pinned exactly so
    // that stays visible. The cause is `sim.throwSpeed`'s band reaching a third
    // consequence — only 14 of 30 kids can throw the 90ft to second — and no
    // confidence threshold can decline a steal whose margin is infinite. The
    // situational rules already cut it from 15.4. See `sim.stealRace`.
    expect(slice.stealAttempts, 'steals happen at all').toBeGreaterThan(20);
    near(r.stealSuccessPct, 0.958, 0.1, 'steal success rate');
    expect(r.stealAttemptsPerGame, 'still too many — sim.stealRace records why').toBeGreaterThan(4);
  });

  it('pins the batted ball', () => {
    // ★ REPINNED BY PR 9's SWING PLANE, and moving these is the whole point of
    // having pinned them. Before: 60.2 / 14.7 / 15.1 / 10.0 with a launch median
    // of 2.5 degrees. The ground share fell 10 points because the distribution
    // is no longer centred on zero, which is `sim.swingPlane`.
    near(r.split.ground, 0.523, 0.06, 'ground-ball share');
    near(r.split.line, 0.209, 0.05, 'line-drive share');
    near(r.split.fly, 0.186, 0.05, 'fly-ball share');
    // ★ THE ONE NUMBER THAT GOT WORSE, and it is attributable rather than
    // mysterious: 10.0 -> 16.0. Centring a distribution whose SPREAD is still
    // too wide pushes its upper tail past 50 degrees. The spread is
    // `ATBAT.UNDERCUT_FROM_JUDGE`, which PR 10 owns; measured at attack 8, it
    // takes pop-ups from 15.9% to 3.7% as the undercut narrows 0.45 -> 0.22.
    near(r.split.popup, 0.083, 0.06, 'pop-up share');
    near(r.exitVelocityMeanMph, 50.3, 3, 'mean exit velocity, mph');
    near(r.launchAngleMedianDeg, 7.5, 5, 'launch angle median, deg');
  });

  it('★ pins batter survival and the corrected hit rate separately', () => {
    // .713 against real baseball's ~.300. The causes are already on the record
    // — `sim.throwSpeed` is unmeasured, the reach is 3ft, tag-ups are deferred —
    // and PR 9 is the retune. Pinning it is what makes that PR's "before"
    // exist; leaving it unpinned is what would let it drift instead of move.
    // ★ .660 -> .624 in PR 12: a caught fly now ALWAYS retires the batter, which
    // it did not when he had already touched first. The target was .40-.45. PR 10 tried every approved
    // lever and reports the shortfall: `sim.chaserLeash` was worth .678 -> .589
    // on its own, and the plate retune put some back by turning strikeouts into
    // balls in play. The drop rate, positioning and the dive all move it within
    // noise. What is left is a time budget, and the two bands that would move it
    // — the arm and the reach — are `awaiting-measurement` and were ruled out of
    // scope. See `sim.retuneTargets.whyBABIPDIDNOTREACHITSTARGET`.
    // The old measure included fielder's choices. Preserve its exact band
    // to detect changes in the defense, then pin the narrower scoring rule.
    const balls = slice.battedFair - slice.byHit.HR;
    const hitsKept = r.babip - slice.outsAdvancing / balls;
    const survival = hitsKept + slice.fieldersChoices / balls;
    near(survival, 0.624, 0.08, 'batter survival on balls in play');
    expect(survival).toBeGreaterThan(0.5);
    expect(slice.fieldersChoices).toBeGreaterThan(0);
    near(hitsKept, 0.475, 0.04, 'hits with batter still safe, excluding choices');
    expect(slice.outsAdvancing).toBeGreaterThan(0);
    near(r.babip, 0.549, 0.04, 'BABIP including hits followed by a tag');
  });
});
