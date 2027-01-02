// ---------------------------------------------------------------------------
// The game loop is checked against v1's own rules, running unmodified.
//
// That is the whole point of the file: `inning.ts`, `gameflow.ts` and `stats.ts`
// are the pure `systems/` modules the purity lint has been whitelisting for
// three PRs while — by its own admission — "the fence had never been leaned on".
// So the standards here are not v2's:
//
//   - `inning.applyAtBat` owns the count, the walk, and the rule that a foul is
//     a strike but never the third. `logic.test.ts` already asserts all of it.
//   - `gameflow.decideAfterHalf` owns extras and when a tie stands.
//   - `stats.foldStats` owns what an at-bat, a hit and a strikeout are.
//
// ★ AND THE PROPERTY THAT MATTERS MOST IS v1's, INHERITED: "a full simulated
// game always terminates with a score". v1's version drafts two teams and plays
// two innings; this one sweeps seeds, venues and rosters, and additionally
// requires that nobody bats out of order and no plate appearance runs away.
// ---------------------------------------------------------------------------

import { beforeAll, describe, it, expect } from 'vitest';
import { pickoffBase, simulateGame, simulateGameLive, type GameResult, type GameSpec, type LiveFrame, type SimEvent } from './game';
import type { PlayInputs } from './play';
import { battingOrder, planDefence, throwDemandFt } from './lineup';
import { GAME, RUN } from './params';
import { maxThrowFt } from './fielders';
import { VENUE_GEOMETRY, FIELD_POSITIONS, FIRST, dist, type VenueId } from './field';
import { makeRng } from './rng';
import { DEFAULT_FEATURES } from './features';
import { JUICE } from './params';
import { autoAssign } from '../../systems/lineup';
import { ROSTER, getCharacter } from '../../data/characters';

const VENUES = Object.keys(VENUE_GEOMETRY) as VenueId[];
const AWAY = ROSTER.slice(0, 9).map((c) => c.id);
const HOME = ROSTER.slice(9, 18).map((c) => c.id);

function spec(over: Partial<GameSpec> = {}): GameSpec {
  return {
    away: { name: 'Rockets', ids: AWAY },
    home: { name: 'Comets', ids: HOME },
    lookup: getCharacter,
    ...over,
  };
}

const game = (seed: string, over: Partial<GameSpec> = {}): GameResult =>
  simulateGame(spec(over), makeRng(seed));

/**
 * ★ AN EXPLICIT TIMEOUT, AND WHY THIS IS NOT #45's MISTAKE.
 *
 * #45 raised nothing and fixed the waste: a test asked for the same nine values
 * sixty times and re-solved each one, and the answer was to memoise. The same
 * discipline was applied here twice and is recorded in `sim.gameShape`: the
 * pitch's release solve went from 13.6ms to a cache hit by having the pitcher
 * aim at a SPOT, and the play reducer stopped RE-TRACING a ball whose trajectory
 * had not changed. Together, 1.7s per game to 0.14s.
 *
 * What is left is not waste — it is a game being played. These tests exist to
 * assert that a game TERMINATES, at every venue and every length, which cannot
 * be done without playing several; and a CI runner is three to five times slower
 * than the machine that measured 140ms. Shaving the sweep further would leave a
 * guard too small to guard anything.
 *
 * So: a stated budget, on the tests that play games, with the cost on the record.
 */
const PLAYS_GAMES = 30_000;

// ★ WARM THE RELEASE MEMO ONCE, HERE, because it is FIXTURE and not the thing
// under test. `releaseAtSpot` solves (kind x arm x spot) the first time each is
// asked for, at 8.6ms a solve — about 860ms for two pitchers. Left inside the
// first `it`, that cost lands on whichever test happens to run first and pushes
// it past vitest's default under CI contention, which is exactly how #45 got a
// timeout raised instead of its waste fixed. Setup belongs in setup.
beforeAll(() => {
  game('warm', { regulationInnings: 1 });
}, PLAYS_GAMES);

describe('★ a full game always terminates with a score', () => {
  // ★ THE SWEEPS ARE BOUNDED AND SPLIT ON PURPOSE. A game costs ~140ms once the
  // release memo is warm, and warming it across two pitchers is ~2s on its own.
  // #45's lesson is that a suite drifting past vitest's default gets the TIMEOUT
  // raised rather than the waste fixed, so each guard gets its own budget and
  // PR 8's harness is where volume belongs.
  const shouldFinish = (g: GameResult, where: string, innings: number) => {
    expect(Number.isFinite(g.awayScore + g.homeScore), where).toBe(true);
    expect(g.awayScore, where).toBeGreaterThanOrEqual(0);
    expect(g.innings, where).toBeGreaterThanOrEqual(innings);
    // ★ THE STRUCTURAL FLOOR, NOT A ROUND NUMBER. A half-inning cannot end in
    // fewer than three batters, and `shouldSkipBottom` can delete the last
    // bottom half entirely — so the least a legal N-inning game can produce is
    // 3N for the visitors plus 3(N-1) for the home side. The old guard asked for
    // more than 5N, which is tighter than that for N=1, and PR 10's defence
    // retune duly produced a legitimate 1-inning, 5-plate-appearance game where
    // the home team led and never batted. The guard is meant to catch "nobody
    // played", so it is set to what nobody-played actually means.
    expect(g.tally.plateAppearances, `${where} played nobody`).toBeGreaterThanOrEqual(
      3 * innings + 3 * Math.max(0, innings - 1)
    );
    // `playAtBat` THROWS rather than looping, so a runaway count is a failure
    // and not a hang — but a plate appearance creeping toward the cap is the
    // warning sign, so it is asserted rather than left to the throw.
    expect(
      g.tally.pitches / g.tally.plateAppearances,
      `${where}: ${(g.tally.pitches / g.tally.plateAppearances).toFixed(1)} pitches per PA`
    ).toBeLessThan(GAME.MAX_PITCHES_PER_PA / 2);
  };

  it('at every venue', () => {
    // ★ ONE INNING EACH, because the claim is "a game at this venue TERMINATES"
    // and the venue is what varies — game LENGTH is the next test's job. Under
    // the full suite's CPU contention a 2-inning sweep here drifted past
    // vitest's default, and #45's lesson is that the alternative to trimming the
    // work is raising the timeout and hiding it.
    for (const id of VENUES) {
      shouldFinish(game(`term:${id}`, { geo: VENUE_GEOMETRY[id], regulationInnings: 1 }), id, 1);
    }
  }, PLAYS_GAMES);

  it('at every game length', () => {
    for (const innings of [1, 3, 6]) {
      for (let seed = 0; seed < 2; seed++) {
        shouldFinish(game(`len:${innings}:${seed}`, { regulationInnings: innings }), `x${innings} #${seed}`, innings);
      }
    }
  }, PLAYS_GAMES);

  it('★ never bats out of order', () => {
    // `lineupIdx` is advanced by the CALLER, not by `applyAtBat` — v1 does it at
    // four separate sites and gets it right at all four. One missed increment
    // and the same kid bats twice; one extra and a kid never bats.
    const g = game('order');
    const batted = g.log.filter((l) => l.startsWith('  ')).map((l) => l.trim().split(':')[0]);
    expect(batted.length).toBeGreaterThan(20);
    // Every logged plate appearance names somebody on one of the two rosters.
    const names = new Set([...AWAY, ...HOME].map((id) => getCharacter(id).name));
    for (const line of batted) {
      const who = line.replace(/ (walks|strikes out).*$/, '');
      expect(names.has(who), `"${who}" is not on either team`).toBe(true);
    }
  }, PLAYS_GAMES);

  it('honours the regulation length and can go to extras', () => {
    let sawExtras = false;
    let sawTie = false;
    for (let seed = 0; seed < 20; seed++) {
      const g = game(`ext:${seed}`, { regulationInnings: 1 });
      expect(g.innings).toBeGreaterThanOrEqual(1);
      expect(g.innings, 'gameflow allows exactly one bonus inning').toBeLessThanOrEqual(
        1 + GAME.MAX_EXTRA_INNINGS
      );
      if (g.innings > 1) sawExtras = true;
      if (g.tie) sawTie = true;
      if (!g.tie && !g.walkOff) expect(g.awayScore).not.toBe(g.homeScore);
    }
    expect(sawExtras, 'a one-inning game should tie sometimes').toBe(true);
    expect(sawTie, 'and some of those should still be tied after the bonus').toBe(true);
  }, PLAYS_GAMES);
});

describe('★ the three seams that bite', () => {
  it('★ attributes every run to a kid, which applyLivePlay cannot', () => {
    // Seam 1. `applyLivePlay` reads `outs`, `runs`, `bases` and `batterOut` —
    // `baseIds` is dropped. A game that folded through it and asked afterwards
    // who scored would have no answer, and every run would be anonymous.
    for (let seed = 0; seed < 6; seed++) {
      const g = game(`attr:${seed}`);
      const credited = Object.values(g.lines).reduce((a, s) => a + s.r, 0);
      expect(credited, `seed ${seed}: ${g.tally.runs} runs scored, ${credited} credited`).toBe(
        g.awayScore + g.homeScore
      );
      expect(g.awayScore + g.homeScore).toBe(g.tally.runs);
    }
  }, PLAYS_GAMES);

  it('★ keeps home and away the right way round through gameflow', () => {
    // Seam 2. `decideAfterHalf(…, awayScore, homeScore, …)` takes away first;
    // `shouldSkipBottom` and `isWalkOff` in the SAME FILE take home first.
    // Reversed arguments would show up as the wrong team walking off, or a
    // bottom half played when the home team was already ahead.
    let sawWalkOff = false;
    let sawSkip = false;
    for (let seed = 0; seed < 24; seed++) {
      const g = game(`ha:${seed}`, { regulationInnings: 2 });
      if (g.walkOff) {
        sawWalkOff = true;
        expect(g.homeScore, `seed ${seed}: a walk-off must be the HOME team ahead`).toBeGreaterThan(
          g.awayScore
        );
      }
      if (g.log.some((l) => l.includes('no bottom'))) {
        sawSkip = true;
        expect(g.homeScore, `seed ${seed}: a skipped bottom means HOME already led`).toBeGreaterThan(
          g.awayScore
        );
      }
    }
    expect(sawWalkOff || sawSkip, 'the sweep has to exercise at least one of them').toBe(true);
  }, PLAYS_GAMES);

  it('★ a walk-off closes the inning it happened in — one line-score row per inning', () => {
    // The top half opens an inning's row and the bottom fills it. The walk-off
    // branch PUSHED a second row instead, so every walk-off drew a phantom
    // extra inning: a one-inning game ended on a two-column board with the
    // winning run under "2" and a dash under "1". Nothing saw it — no golden
    // game happens to be a walk-off — until a played game did (2026-11-09).
    let checked = 0;
    for (let seed = 0; seed < 40; seed++) {
      const g = game(`wo:${seed}`, { regulationInnings: 1 + (seed % 3) });
      const where = `seed ${seed}`;
      expect(g.lineScore.length, `${where}: one row per inning played`).toBe(g.innings);
      expect(g.lineScore.reduce((a, r) => a + r[0], 0), `${where}: away cells sum to the score`).toBe(g.awayScore);
      expect(g.lineScore.reduce((a, r) => a + (r[1] ?? 0), 0), `${where}: home cells sum to the score`).toBe(g.homeScore);
      if (!g.walkOff) continue;
      checked++;
      expect(g.lineScore[g.innings - 1][1], `${where}: the winning half is on the board`).not.toBeNull();
    }
    expect(checked, 'the sweep has to produce a walk-off').toBeGreaterThan(0);
  }, PLAYS_GAMES);

  it('★ skips the BOTTOM of the last inning, never the top', () => {
    // `shouldSkipBottom` means "the home team already leads, so their at-bats
    // cannot change anything". Asked at the TOP of the loop instead of after the
    // top HALF, it skips the wrong one: the game ends before the visitors have
    // batted in the final inning. The symptom was a five-column line score under
    // a result claiming six innings — visible only because the demo prints one.
    let checked = 0;
    for (let seed = 0; seed < 24; seed++) {
      const g = game(`skip:${seed}`, { regulationInnings: 3 });
      const skipped = g.log.some((l) => l.includes('no bottom'));
      if (!skipped) continue;
      checked++;
      const where = `seed ${seed}`;
      // The top of the final inning WAS played...
      expect(g.lineScore.length, `${where}: line score is short`).toBe(g.innings);
      expect(g.lineScore[g.innings - 1][0], `${where}: away never batted`).not.toBeNull();
      // ...and the bottom was not.
      expect(g.lineScore[g.innings - 1][1], `${where}: bottom was played anyway`).toBeNull();
      expect(g.homeScore).toBeGreaterThan(g.awayScore);
    }
    expect(checked, 'the sweep has to produce a skipped bottom').toBeGreaterThan(0);
  }, PLAYS_GAMES);

  it('counts a walk as a plate appearance but never an at-bat', () => {
    // `stats.ts`: "Official at-bats (walks don't count)". So AB + walks + the
    // batter-reached-on-error cases must reconcile against plate appearances.
    const g = game('walks');
    const abs = Object.values(g.lines).reduce((a, s) => a + s.ab, 0);
    expect(g.tally.walks).toBeGreaterThan(0);
    expect(abs, 'every PA is an AB except the walks').toBe(
      g.tally.plateAppearances - g.tally.walks
    );
  }, PLAYS_GAMES);
});

describe('the shape of a game', () => {
  it('★ produces strikeouts, walks, fouls, hits and runs — all of them', () => {
    // Every one of these was structurally impossible in v2 before this PR: there
    // was no count, no zone, and `play.ts` never called `isFair`, so a foul ball
    // could not exist at all.
    const t = game('shape').tally;
    expect(t.strikeouts, 'strikeouts').toBeGreaterThan(0);
    expect(t.walks, 'walks').toBeGreaterThan(0);
    expect(t.fouls, 'foul balls').toBeGreaterThan(0);
    expect(t.ballsInPlay, 'balls in play').toBeGreaterThan(0);
    expect(t.hits, 'hits').toBeGreaterThan(0);
    expect(t.runs, 'runs').toBeGreaterThan(0);
  }, PLAYS_GAMES);

  it('spends a plausible number of pitches on a plate appearance', () => {
    // ★ NOT A CONFORMANCE CLAIM. Nothing measures this and `sim.plateDiscipline`
    // says so; PR 8 is the harness that gets an opinion. What a test can say is
    // that the count ADVANCES — a plate appearance averaging two pitches or
    // twelve would mean the umpire or the batter is broken.
    let pitches = 0;
    let pas = 0;
    for (let seed = 0; seed < 5; seed++) {
      const t = game(`pace:${seed}`).tally;
      pitches += t.pitches;
      pas += t.plateAppearances;
    }
    const perPa = pitches / pas;
    expect(perPa, `${perPa.toFixed(2)} pitches per plate appearance`).toBeGreaterThan(3);
    expect(perPa).toBeLessThan(8);
  }, PLAYS_GAMES);

  it('gives a better-contact lineup more contact', () => {
    const best = [...ROSTER].sort((a, b) => b.stats.contact - a.stats.contact).slice(0, 9);
    const worst = [...ROSTER].sort((a, b) => a.stats.contact - b.stats.contact).slice(0, 9);
    const kRate = (ids: string[]) => {
      let k = 0;
      let pa = 0;
      for (let seed = 0; seed < 3; seed++) {
        const g = simulateGame(
          spec({ away: { name: 'A', ids }, home: { name: 'B', ids: HOME } }),
          makeRng(`k:${ids[0]}:${seed}`)
        );
        k += g.tally.strikeouts;
        pa += g.tally.plateAppearances;
      }
      return k / pa;
    };
    expect(kRate(worst.map((c) => c.id))).toBeGreaterThan(kRate(best.map((c) => c.id)));
  }, PLAYS_GAMES);
});

describe('★ the v2 lineup planner, closing PR 6s own finding', () => {
  it('derives each position s arm demand from the FIELD', () => {
    // Nothing states that left field needs an arm; the geometry does. If
    // `FIELD_POSITIONS` moves, the lineup follows.
    expect(throwDemandFt('2B'), 'second base is a short throw').toBeLessThan(throwDemandFt('SS'));
    expect(throwDemandFt('SS')).toBeLessThan(throwDemandFt('3B'));
    expect(throwDemandFt('LF'), 'the outfield throws furthest').toBeGreaterThan(throwDemandFt('3B'));
    expect(throwDemandFt('SS')).toBeCloseTo(dist(FIELD_POSITIONS.SS, FIRST), 10);
  });

  it('★ puts a real arm at short, which autoAssign does not', () => {
    // `sim.gapBallOutcome.theArmAtShort`: v1's planner scores shortstop on
    // `fielding*2 + speed` and never looks at `pitching`, so it put a 34mph arm
    // (77ft of range) at the position with the longest routine infield throw. He
    // fields at 72ft and cannot beat the runner across.
    //
    // ★ ON A NINE WHERE THE DIFFERENCE CAN BE SEEN, and that is a World 1 fact
    // worth knowing (2026-11-03, `sim.lineupArm.measured.nine`): the cast's
    // arms are bimodal (seventeen kids at 2-3, eleven at 7-10) and short is
    // seventh in `planDefence`'s demand order, so on AWAY — three real arms,
    // all taken by the mound and the corners — both planners put Zaya's 77ft
    // arm at short and the test tied itself. Seven arms and two glove-and-legs
    // kids: autoAssign still picks Zaya for short; planDefence does not.
    // `sim.lineupArm.worldOneCensus` records how often each planner wins.
    const ARMS = ['smokey', 'wheelchair_ace', 'diva', 'bend_it', 'boomer', 'lefty', 'moose', 'rocket', 'turbo'];
    const v1 = autoAssign(ARMS);
    const v2 = planDefence(ARMS, getCharacter);
    const armAt = (positions: Record<string, string>, pos: string) => {
      const id = Object.entries(positions).find(([, p]) => p === pos)![0];
      return maxThrowFt(getCharacter(id).stats.pitching);
    };
    const need = dist(FIELD_POSITIONS.SS, FIRST);
    expect(armAt(v1.positions, 'SS'), `v1 shortstop reaches ${armAt(v1.positions, 'SS').toFixed(0)}ft`)
      .toBeLessThan(80);
    expect(
      armAt(v2.positions, 'SS'),
      `v2 shortstop must comfortably clear the ${need.toFixed(0)}ft throw`
    ).toBeGreaterThan(armAt(v1.positions, 'SS'));
  });

  it('still puts the best arm on the mound', () => {
    const plan = planDefence(AWAY, getCharacter);
    const best = AWAY.map(getCharacter).reduce((a, b) => (b.stats.pitching > a.stats.pitching ? b : a));
    expect(plan.pitcherId).toBe(best.id);
    expect(plan.positions[best.id]).toBe('P');
  });

  it('fills every position exactly once, on any nine', () => {
    for (let i = 0; i + 9 <= ROSTER.length; i += 3) {
      const ids = ROSTER.slice(i, i + 9).map((c) => c.id);
      const plan = planDefence(ids, getCharacter);
      const filled = Object.values(plan.positions).sort();
      expect(filled, `roster slice ${i}`).toEqual(
        ['1B', '2B', '3B', 'C', 'CF', 'LF', 'P', 'RF', 'SS'].sort()
      );
      expect(new Set(Object.keys(plan.positions)).size).toBe(9);
      expect(new Set(plan.order).size, 'and everybody bats').toBe(9);
    }
    expect(() => planDefence(AWAY.slice(0, 8), getCharacter)).toThrow();
  });

  it('bats the table-setters first', () => {
    const order = battingOrder(AWAY, getCharacter).map(getCharacter);
    const topTwo = (order[0].stats.contact + order[1].stats.contact) / 2;
    const rest = order.slice(2).reduce((a, c) => a + c.stats.contact, 0) / 7;
    expect(topTwo, 'the top of the order gets on base').toBeGreaterThan(rest);
  });

  it('uses a player batting order exactly, and rejects a fake one', () => {
    const chosen = [...AWAY].reverse();
    expect(planDefence(AWAY, getCharacter, chosen).order).toEqual(chosen);
    expect(() => planDefence(AWAY, getCharacter, [...AWAY.slice(0, 8), AWAY[0]])).toThrow(/exactly once/);
    expect(() => planDefence(AWAY, getCharacter, [...AWAY.slice(0, 8), 'not-a-kid'])).toThrow(/exactly once/);
  });
});

describe('determinism', () => {
  it('gives bit-identical results across runs', () => {
    const run = () => {
      const g = game('det');
      return [g.awayScore, g.homeScore, g.innings, ...Object.values(g.tally), g.log.length];
    };
    expect(run()).toEqual(run());
  }, PLAYS_GAMES);

  it('keeps a fork independent of its siblings', () => {
    const a = makeRng('seed');
    const b = makeRng('seed');
    b.fork('somethingElse')();
    expect(simulateGame(spec(), a).tally).toEqual(simulateGame(spec(), b).tally);
  }, PLAYS_GAMES);
});

describe('★ the flow is a generator, and draining it changes nothing', () => {
  // ★ THE GATE ON PR 13's REFACTOR. `simulateGame` became a drain of
  // `simulateGameLive` so the render layer could pump the same flow against a
  // real clock instead of a second implementation of it existing. Every record
  // in `measures.json` from `sim.gameShape` down rests on what `simulateGame`
  // returns, so the requirement is not "close" — it is IDENTICAL.
  const fingerprint = (g: GameResult) =>
    [
      g.awayScore,
      g.homeScore,
      g.innings,
      g.tie,
      g.walkOff,
      JSON.stringify(g.lineScore),
      JSON.stringify(g.tally),
      g.log.length,
    ].join('|');

  /**
   * ★ THE VALUES `main` PRODUCED BEFORE THE REFACTOR, captured by running the
   * fingerprint on both sides of the change.
   *
   * ★ AND WITHOUT THESE THE IDENTITY GATE IS VACUOUS, which the gate sweep
   * caught. Comparing `simulateGame` against a hand-pump of `simulateGameLive`
   * proves only that the drain and the pump agree — they are ONE generator, so
   * they agree by construction, and a change to the sim moves both together.
   * The only thing that can detect a behaviour change is a golden value.
   */
  /**
   * ★ RECAPTURED 2026-10-29 FOR THE STEAL RELAY (`steal.ts` `throwLegsSec`):
   * a catcher whose arm cannot reach the bag now throws through the pitcher,
   * so a CPU runner's projected margin is finite against every catcher and
   * the race he runs is a different race. Eleven of the thirty-three games
   * moved, all in `h` and `s`; the plate (`pa`, `k`) is untouched, which is
   * the check that the change stayed on the bases. Attempts per game did not
   * fall (10.8 before and after — `sim.stealRace` has why), so this is not a
   * tuning; it is the end of an infinite margin.
   *
   * ★ RECAPTURED AGAIN 2026-10-30, WHEN THE RUNNER BEGAN PICKING HIS PITCH.
   * `cpuWantsSteal` now holds on a pitch he reads late (`RUN.GO_ON_JUMP_SEC`,
   * the race's own jump read before the throw), because a runner who went on
   * the first pitch he projected to win was a free out for a pitcher who
   * threw over on the first pitch — the PICK OFF verb made that visible.
   * Nearly every game moved: a runner who goes a pitch later changes which
   * ball is in play with him on. Measured: 10.74 attempts a game at 95.0% ->
   * 9.69 at 99.6% (`sim.stealRace`); he goes less and is caught less, which
   * is what "he picks his pitch" ought to mean.
   *
   * ★ RECAPTURED 2026-11-03 FOR THE WORLD 1 RE-CAST. Not a sim change: the
   * thirty ids kept their slots but every kid's stats, and so every leg,
   * arm, swing and read in these games, changed by design
   * (`src/data/characters.ts`'s header). AWAY and HOME are still
   * ROSTER[0..8] and ROSTER[9..17], so every one of the thirty-three moved.
   * The previous fingerprints are in git at the commit before this one; the
   * ratchet restarts here. `sim.gameShape`'s harness figures were NOT re-run
   * with this recapture and describe the old cast until they are.
   *
   * ★ AND ONCE MORE THE SAME DAY, for one sim rule the re-cast exposed: a
   * carrier standing on a bag no longer throws to his own bag
   * (`bestBeatableBase`, `sim.playClock`). The self-throw was a ~0s flight that
   * dropped the ball exactly when the tag was due, so games with an unforced
   * runner beaten to a bag now end those plays differently.
   */
  /**
   * ★ RECAPTURED 2026-11-13 FOR THE RELEASE SOLVE (`pitch.ts` `releasePitch`).
   * The outer solve was a six-step secant that read "this speed cannot reach
   * the plate" as a five-second flight and extrapolated through it; it is
   * now solved inside a bracket. Every pitch a pitching-1-to-5 arm throws is
   * therefore a different pitch — a stat-5 fastball was arriving in 1.01 s
   * against the 1.28 s it was asked for, quicker than a stat-7's — so all
   * thirty-three games moved, in `pa`, `h` and `k` alike. This IS a change
   * at the plate, unlike the two before it. What it did to the game's shape
   * over 873 harness games: strikeouts 18.2% -> 19.0%, walks 9.4% -> 10.0%,
   * pitches per plate appearance 3.95 -> 4.03, fair-ball mix unchanged.
   */
  /**
   * ★ RECAPTURED 2026-11-14, WHEN THE CAST'S STORIES WENT ON FOR EVERYONE
   * (`GameSpec.stories`, `quirks.ts`). Not a change to the model: these are
   * the same seeds played by kids who now pitch, bat, run and field the way
   * their sheet says, so every game with a story kid in it is a different
   * game — all thirty-three, since these two nines hold eleven of them. The
   * base model's own pins are untouched and still measured with the stories
   * off (`harness.test.ts`); the stories are held to the game's shape in
   * `quirks.test.ts`.
   */
  // Replayed all 33 games after correcting steal races and third-out
  // scoring. A steal break on a foul or a fair hit used to commit a second
  // play. Removing those attempts also changes later traffic and batting order.
  // Round two: the only difference over all 63 games was one fewer hit
  // per fielder's choice. The force retired a teammate before the batter
  // could be credited with a single. Scores and plate appearances held.
  // A matched 63-game replay found 230 tags after a hit. Restore the
  // last safe base on those plays. Every other call, out and score held.
  const GOLDEN: Record<string, string> = {
    'park:a': '7-0 i6 pa57 h22 k14 r7 s7',
    'park:b': '4-2 i6 pa51 h25 k11 r6 s7',
    'park:c': '3-1 i6 pa53 h23 k18 r4 s6',
    'sandlot:a': '1-4 i6 pa51 h19 k16 r5 s3',
    'sandlot:b': '8-1 i6 pa55 h23 k13 r9 s2',
    'sandlot:c': '3-2 i6 pa55 h24 k17 r5 s6',
    'blacktop:a': '4-3 i6 pa52 h23 k13 r7 s3',
    'blacktop:b': '3-4 i6 pa45 h24 k10 r7 s5',
    'blacktop:c': '3-2 i7 pa63 h30 k19 r5 s7',
    'tin_can:a': '3-3 i7 pa62 h25 k19 r6 s5',
    'tin_can:b': '3-2 i6 pa48 h20 k10 r5 s5',
    'tin_can:c': '2-1 i7 pa61 h29 k20 r3 s6',
    'cement:a': '5-3 i6 pa54 h22 k11 r8 s5',
    'cement:b': '3-5 i6 pa55 h26 k12 r8 s8',
    'cement:c': '4-5 i6 pa57 h27 k15 r9 s8',
    'steele:a': '1-2 i6 pa49 h20 k13 r3 s4',
    'steele:b': '4-0 i6 pa49 h20 k11 r4 s3',
    'steele:c': '2-1 i6 pa52 h20 k19 r3 s6',
    'playground:a': '6-2 i6 pa60 h27 k14 r8 s7',
    'playground:b': '2-6 i6 pa52 h22 k13 r8 s6',
    'playground:c': '4-1 i6 pa51 h20 k21 r5 s7',
    'eckman:a': '3-0 i6 pa55 h21 k14 r3 s6',
    'eckman:b': '8-1 i6 pa55 h23 k13 r9 s2',
    'eckman:c': '3-1 i6 pa55 h24 k18 r4 s5',
    'dirt_yards:a': '3-0 i6 pa55 h21 k14 r3 s6',
    'dirt_yards:b': '4-3 i6 pa57 h26 k13 r7 s8',
    'dirt_yards:c': '3-2 i6 pa58 h26 k18 r5 s7',
    'big_city:a': '7-2 i6 pa60 h28 k14 r9 s9',
    'big_city:b': '4-5 i6 pa53 h22 k13 r9 s3',
    'big_city:c': '2-1 i6 pa54 h23 k19 r3 s9',
    'dome:a': '5-3 i6 pa51 h24 k15 r8 s3',
    'dome:b': '5-6 i6 pa55 h25 k14 r11 s4',
    'dome:c': '2-4 i6 pa53 h24 k16 r6 s8',
  };

  it('credits real hits through tags but never awards a hit for a force on a teammate', () => {
    const calls: SimEvent[] = [];
    const g = game('a', { geo: VENUE_GEOMETRY.park, onEvent: e => calls.push(e) });
    let forced = 0;
    let tagged = 0;
    let stretched = 0;
    for (const [i, e] of calls.entries()) {
      if (e.t !== 'contact' || e.foul) continue;
      expect(e.play).toBeDefined();
      const { outs, batterId } = e.play!;
      const retired = outs.find(o => o.runner === batterId);
      if (retired && !e.flyCaught && !outs.some(o => o.forced) && retired.base === 2) {
        // In this seed Peaches touched first and was tagged trying for second.
        expect(e.hit).toBe('1B');
        expect(calls[i + 1]).toMatchObject({ t: 'pa', batterId, result: 'hit', outAdvancing: true });
        stretched++;
      } else if (e.flyCaught || retired?.forced) expect(e.hit).toBe('out');
      if (!outs.length || retired) continue;
      const choice = outs.some(o => o.forced);
      if (choice) forced++;
      else tagged++;
      expect(e.hit === 'out').toBe(choice);
      expect(calls[i + 1]).toMatchObject({ t: 'pa', batterId, result: choice ? 'choice' : 'hit' });
    }
    expect(forced).toBeGreaterThan(0);
    expect(tagged).toBeGreaterThan(0);
    expect(stretched).toBeGreaterThan(0);
    expect(g.tally.hits).toBe(calls.filter(e => e.t === 'pa' && e.result === 'hit').length);
  }, PLAYS_GAMES);

  it('★ still produces what it produced before the generator refactor', () => {
    for (const venue of VENUES) {
      for (const seed of ['a', 'b', 'c']) {
        const g = game(seed, { geo: VENUE_GEOMETRY[venue] });
        const got = `${g.awayScore}-${g.homeScore} i${g.innings} pa${g.tally.plateAppearances} h${g.tally.hits} k${g.tally.strikeouts} r${g.tally.runs} s${g.tally.stealAttempts}`;
        expect(got, `${venue}:${seed}`).toBe(GOLDEN[`${venue}:${seed}`]);
      }
    }
  }, PLAYS_GAMES);

  /**
   * ★ A CHECKSUM OVER THIRTY GAMES, because nine is not sensitive enough.
   *
   * The gate sweep injected one extra `stepPlay` per play — a real behaviour
   * change — and the nine-game golden above did not notice: a single 16ms tick
   * early in a play rarely flips a discrete outcome, and nine games is not
   * enough samples for "rarely" to show up. The harness (861 games) does notice,
   * but it is a script rather than a test.
   *
   * So this folds thirty seeded games into one number. It cannot say WHAT
   * changed — that is what the nine explicit fingerprints are for — but it is
   * far harder to slip past.
   *
   * ★ AND THE ORIGINAL PERTURBATION TURNED OUT TO BE THE WEAK THING, NOT THE
   * GATE. An extra `stepPlay` 50ms into every play changes NOTHING measurable
   * across thirty games: the ball moves 0.9ft further on a 50mph grounder while
   * the races it feeds have margins ten times that, so no discrete outcome
   * flips. The play reducer is genuinely robust to a single tick early in a
   * play, which is worth knowing. Both gates fire immediately on a real change
   * — dt 1/60 to 1/50 — which is what verified them.
   */
  // Moved 1745365359 -> 1283789542 with the steal relay (2026-10-29),
  // 1283789542 -> 116246726 when the runner began picking his pitch
  // (2026-10-30), and 116246726 -> 1691509118 with the World 1 re-cast
  // (2026-11-03) — a roster change, not a sim change; see GOLDEN.
  // 2025622013 -> 1761971867 with the release solve (2026-11-13); see GOLDEN.
  // 1761971867 -> 168496956 when the stories went on for everyone (2026-11-14).
  // 168496956 -> 872394308 for the live-ball and third-out rules above.
  // 872394308 -> 1789261170 removes fielder's choices from the hits column.
  // 1789261170 -> 989947835 includes hits followed by an out advancing.
  const CHECKSUM_30 = 989947835;
  // Keep the original thirty-game ratchet on the venues it was born with.
  // New venues get explicit birth fingerprints above; adding content must not
  // silently rewrite the baseline that catches drift in the existing game.
  const CHECKSUM_VENUES: VenueId[] = ['park', 'sandlot', 'blacktop'];

  // ★ ONE `it` PER GAME, AND THE FOLD IN A LAST ONE — the drain sweep's
  // shape below, for the same reason. The thirty games were one test against
  // the shared PLAYS_GAMES budget: ~15s of unbroken synchronous work that
  // starved the worker's event loop (the reporter RPC timed out with every
  // assertion green, "1081 passed, 1 error", intermittently since PR 13), then
  // yielding between games fixed that but left thirty games in one 30s budget.
  // main's last green run spent 22s of it; the World 1 re-cast's first run went
  // over with every game fine (2026-11-04). A game is ~0.3s here and three to
  // five times that on CI, so each gets the whole budget to itself and a slow
  // runner cannot fail a sim that did not change. The terms live in module
  // state because vitest runs a file's tests in order; a game that throws
  // leaves the fold short, and the fold says so before it compares.
  const checksumTerms: number[] = [];
  it.each(Array.from({ length: 30 }, (_, i) => i))(
    '★ plays checksum game %i',
    async (i) => {
      await new Promise((r) => setTimeout(r, 0));
      const off = (i * 7) % ROSTER.length;
      const at = (j: number) => ROSTER[(off + j) % ROSTER.length].id;
      const g = simulateGame(
        {
          away: { name: 'A', ids: Array.from({ length: 9 }, (_, j) => at(j)) },
          home: { name: 'B', ids: Array.from({ length: 9 }, (_, j) => at(j + 9)) },
          lookup: getCharacter,
          geo: VENUE_GEOMETRY[CHECKSUM_VENUES[i % CHECKSUM_VENUES.length]],
        },
        makeRng(`golden${i}`)
      );
      const t = g.tally;
      checksumTerms[i] =
        g.awayScore * 7 +
        g.homeScore * 13 +
        t.plateAppearances * 17 +
        t.hits * 19 +
        t.strikeouts * 23 +
        t.runs * 29 +
        t.stealAttempts * 37 +
        g.innings * 41;
    },
    PLAYS_GAMES
  );
  it('★ checksums thirty games, which is what catches a subtle drift', () => {
    expect(checksumTerms.filter((x) => x !== undefined).length, 'every game played').toBe(30);
    let acc = 0;
    for (const term of checksumTerms) acc = (acc * 31 + term) % 2147483647;
    expect(acc, 'the sim changed behaviour — if deliberate, re-run and move this').toBe(CHECKSUM_30);
  });

  // Keep every venue/seed pair, but report them separately and yield between
  // pairs. One synchronous sweep blocked the worker's reporting RPC for ~26s
  // on CI (all assertions passed), and sometimes exceeded the test budget.
  // Neither the simulation nor the timeout needs to change.
  it.each(VENUES.flatMap((venue) => ['a', 'b', 'c'].map((seed) => ({ venue, seed }))))(
    '★ drains to the same result the live pump produces: $venue:$seed',
    async ({ venue, seed }) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const drained = game(seed, { geo: VENUE_GEOMETRY[venue] });
      // Pump it by hand, exactly as the render driver does.
      const it = simulateGameLive(spec({ geo: VENUE_GEOMETRY[venue] }), makeRng(seed));
      let r = it.next();
      let frames = 0;
      while (!r.done) {
        frames++;
        r = it.next();
      }
      expect(fingerprint(r.value), `${venue}:${seed}`).toBe(fingerprint(drained));
      expect(frames, 'and it actually yielded').toBeGreaterThan(100);
    },
    PLAYS_GAMES
  );

  it('★ survives being pumped at a fixed step, as the view does', () => {
    // ★ THE VIEW'S OWN LOOP, HEADLESS. `GameView` accumulates real time and
    // pulls one frame per sim tick; a `pitch` frame is held for its flight and a
    // `between` frame for the beat. That means the generator is advanced on a
    // SCHEDULE rather than drained, and this asserts the schedule terminates
    // and lands on the same score — the failure mode being a phase the pump
    // never leaves.
    const it = simulateGameLive(spec(), makeRng('pumped'));
    const STEP = 1 / 60;
    let r = it.next();
    let clock = 0;
    let held = 0;
    let ticks = 0;
    while (!r.done && ticks++ < 4_000_000) {
      const f = r.value;
      if (f.phase === 'pitch') {
        held += STEP;
        if (held < f.pitch!.travelSec) continue;
      } else if (f.phase === 'between') {
        held += STEP;
        if (held < 2.55) continue;
      }
      held = 0;
      clock += STEP;
      r = it.next();
    }
    expect(r.done, 'the pump has to finish the game').toBe(true);
    const drained = game('pumped');
    expect((r.value as GameResult).awayScore).toBe(drained.awayScore);
    expect((r.value as GameResult).homeScore).toBe(drained.homeScore);
    // And a game is a plausible length of real time, not seconds or an hour.
    expect(clock, 'sim-seconds of a whole game').toBeGreaterThan(120);
    expect(clock).toBeLessThan(3600);
  }, PLAYS_GAMES);

  it('★ yields a frame the render layer can read', () => {
    // The bridge's contract, asserted here rather than in the render layer, so
    // a change to the sim that breaks it fails on the sim's own tests.
    const it = simulateGameLive(spec(), makeRng('frames'));
    let sawPitch = false;
    let sawLive = false;
    let sawBetween = false;
    for (let r = it.next(), n = 0; !r.done && n < 40_000; r = it.next(), n++) {
      const f = r.value;
      expect(f.inning).toBeGreaterThanOrEqual(1);
      expect(f.outs).toBeGreaterThanOrEqual(0);
      // 3 is legal on a `between` frame: the half has just ended.
      expect(f.outs).toBeLessThanOrEqual(3);
      if (f.phase === 'pitch') {
        sawPitch = true;
        expect(f.pitch, 'a pitch frame carries the release').toBeTruthy();
        expect(f.pitch!.travelSec).toBeGreaterThan(0);
        expect(f.play, 'and no play yet').toBeNull();
      }
      if (f.phase === 'live') {
        sawLive = true;
        expect(f.play, 'a live frame carries the play').toBeTruthy();
        expect(f.play!.fielders.length).toBe(9);
      }
      // ★ THE DEFENCE IS ON EVERY FRAME, because the fielders are on the field
      // between pitches too. Without it the view can only draw a live play, and
      // the park empties the moment one ends — the first thing watching found.
      expect(Object.keys(f.defence).length, 'nine fielders, always').toBe(9);
      if (f.phase === 'between') sawBetween = true;
      expect(f.batterId).toBeTruthy();
      expect(f.pitcherId).toBeTruthy();
    }
    expect(sawPitch && sawLive && sawBetween, 'all three phases occur').toBe(true);
  }, PLAYS_GAMES);

  it('★ names who is on each base on every frame, so a runner exists between pitches', () => {
    // `bases` is three booleans for the scoreboard's diamond; the scene needs
    // the kid. Without `baseIds` a runner was drawable only inside a live play:
    // on first for the one frame the play had left, gone at the between cut,
    // back at the next contact, while the lit pip said he was there throughout.
    const it = simulateGameLive(spec(), makeRng('frames'));
    let sawRunnerBetween = false;
    for (let r = it.next(), n = 0; !r.done && n < 40_000; r = it.next(), n++) {
      const f = r.value;
      for (let i = 0; i < 3; i++) {
        expect(f.baseIds[i] !== null, `base ${i + 1}: a kid iff the pip is lit`).toBe(f.bases[i]);
      }
      const ids = f.baseIds.filter((id): id is string => id !== null);
      expect(new Set(ids).size, 'one kid per bag').toBe(ids.length);
      for (const id of ids) expect(f.defence[id], 'a runner is never also a fielder').toBeUndefined();
      if (f.phase !== 'live' && ids.length > 0) sawRunnerBetween = true;
    }
    expect(sawRunnerBetween, 'somebody reached base and stood there between pitches').toBe(true);
  }, PLAYS_GAMES);

  it('★ nextUp names the first three batters of the next half, in order', () => {
    // The inning-break board shows AT BAT / ON DECK / IN THE HOLE from the
    // half-ending frame; the next half's first three plate appearances are the
    // truth it must match.
    const it = simulateGameLive(spec(), makeRng('next-up'));
    // The promise made at a half's last out, carried into the half after it.
    let promised: string[] | null = null;
    let pending: string[] | null = null;
    let seen: string[] = [];
    let checked = 0;
    let key = '';
    for (let r = it.next(), n = 0; !r.done && n < 400_000; r = it.next(), n++) {
      const f = r.value;
      const half = `${f.inning}${f.half}`;
      if (half !== key) {
        key = half;
        seen = [];
        pending = promised;
        promised = null;
      }
      if (f.batterId && seen[seen.length - 1] !== f.batterId) {
        seen.push(f.batterId);
        if (pending && seen.length === 3) {
          expect(seen).toEqual(pending);
          checked++;
          pending = null;
        }
      }
      if (f.phase === 'between' && f.outs >= 3) promised = [...f.nextUp];
    }
    expect(checked, 'at least one half-to-half handover was checked').toBeGreaterThan(0);
  }, PLAYS_GAMES);
});

describe('★ the held features are threaded, and only the ported one bites', () => {
  // `docs/playtests/holds.json` says shifts, stamina and juice are held until
  // a playtest with children says otherwise, and `features.ts` gives the
  // ports a seam. Three cases, and each is its own gate: the field absent and
  // at the defaults must fingerprint identically (the ship path is unchanged);
  // the UNPORTED flags must still be inert (a port landing without its own
  // test is exactly the "wired but inert" failure); and each ported flag must
  // DIFFER on its own, because a port that changes nothing is the same
  // failure from the other side.
  const fp = (g: GameResult) =>
    `${g.awayScore}-${g.homeScore} i${g.innings} pa${g.tally.plateAppearances} h${g.tally.hits} k${g.tally.strikeouts} r${g.tally.runs} s${g.tally.stealAttempts} log${g.log.length}`;

  it('★ produces the same game with features absent and at DEFAULT_FEATURES', () => {
    for (const seed of ['a', 'b', 'c']) {
      const absent = fp(game(seed));
      const defaults = fp(game(seed, { features: { ...DEFAULT_FEATURES } }));
      expect(defaults, `${seed}: DEFAULT_FEATURES changed the game`).toBe(absent);
    }
  }, PLAYS_GAMES);

  it('★ specialPitches without juice is still inert', () => {
    // `specialPitches` is ported but bought off the juice meter, so with the
    // meter off it changes nothing by construction; `specialPitches.test.ts`
    // proves it differs WITH juice.
    const alone = { ...DEFAULT_FEATURES, specialPitches: true };
    for (const seed of ['a', 'b', 'c']) {
      expect(
        fp(game(seed, { features: alone })),
        `${seed}: specialPitches alone changed the game`
      ).toBe(fp(game(seed)));
    }
  }, PLAYS_GAMES);

  it('★ shifts: true changes the game — the port is not inert', () => {
    // Over several seeds at least one game must differ: a CPU pull shift only
    // bites when a slugger puts a ball where the shift moved somebody from.
    const differs = ['a', 'b', 'c', 'd', 'e'].some(
      (seed) => fp(game(seed, { features: { ...DEFAULT_FEATURES, shifts: true } })) !== fp(game(seed))
    );
    expect(differs, 'shifts on played the identical game on every seed').toBe(true);
  }, PLAYS_GAMES);

  it('★ stamina: true changes the game — the port is not inert', () => {
    for (const seed of ['a', 'b', 'c']) {
      expect(
        fp(game(seed, { features: { ...DEFAULT_FEATURES, stamina: true } })),
        `${seed}: stamina on played the identical game`
      ).not.toBe(fp(game(seed)));
    }
  }, PLAYS_GAMES);

  it('★ juice: true changes the game — the port is not inert', () => {
    for (const seed of ['a', 'b', 'c']) {
      expect(
        fp(game(seed, { features: { ...DEFAULT_FEATURES, juice: true } })),
        `${seed}: juice on played the identical game`
      ).not.toBe(fp(game(seed)));
    }
  }, PLAYS_GAMES);
});

describe('★ juice: the meters charge, the CPU spends, and a person proposes', () => {
  const juiced = (over: Partial<GameSpec> = {}) => spec({ features: { ...DEFAULT_FEATURES, juice: true }, ...over });

  it('★ the frame carries both meters only when the flag is on, inside 0..MAX', () => {
    let sawCharge = false;
    for (const juice of [false, true]) {
      const it = simulateGameLive(spec({ features: { ...DEFAULT_FEATURES, juice } }), makeRng('meters'));
      for (let r = it.next(), n = 0; !r.done && n < 40_000; r = it.next(), n++) {
        const f = r.value;
        if (!juice) {
          expect(f.juice, 'flag off: null on every frame').toBeNull();
          continue;
        }
        expect(f.juice).not.toBeNull();
        for (const side of ['away', 'home'] as const) {
          expect(f.juice![side]).toBeGreaterThanOrEqual(0);
          expect(f.juice![side]).toBeLessThanOrEqual(JUICE.MAX);
          if (f.juice![side] > 0) sawCharge = true;
        }
      }
    }
    expect(sawCharge, 'a whole game charged nothing').toBe(true);
  }, PLAYS_GAMES);

  it('★ the CPU spends, and never for the person\'s side', () => {
    // Over several seeds with `humanSide: 'away'`, the home CPU spends at
    // least once (it trails or leads somewhere in eight games) and the away
    // meter is never spent by anyone — a person proposes, nobody else.
    const spends: Array<{ side: string; kind: string }> = [];
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      simulateGame(
        juiced({
          humanSide: 'away',
          onEvent: (e) => {
            if (e.t === 'spend') spends.push({ side: e.side, kind: e.kind });
          },
        }),
        makeRng(seed)
      );
    }
    expect(spends.some((s) => s.side === 'home'), 'the CPU never spent in eight games').toBe(true);
    expect(spends.filter((s) => s.side === 'away'), 'the CPU spent the person\'s meter').toEqual([]);
    // Every POWER is reachable by the CPU: it bats and it fields. The special
    // pitches are spends too, but only with their own flag on (they are not).
    const kinds = new Set(spends.map((s) => s.kind));
    expect([...kinds].sort()).toEqual(['goldenGlove', 'powerSwing', 'turboLegs']);
  }, PLAYS_GAMES);

  it('★ a proposal on the windup is bought at the sim\'s own cost, and armed once per plate appearance', () => {
    const spends: Array<{ side: string; kind: string }> = [];
    const it = simulateGameLive(
      juiced({
        humanSide: 'away',
        onEvent: (e) => {
          if (e.t === 'spend') spends.push({ side: e.side, kind: e.kind });
        },
      }),
      makeRng('propose')
    );
    let proposals = 0;
    let bought = 0;
    let r = it.next();
    for (let n = 0; !r.done && n < 60_000; n++) {
      const f = r.value;
      // On every top-half windup the person could afford it, propose turbo
      // legs — including again in the same PA, which must NOT buy twice.
      const affordable = f.phase === 'windup' && f.half === 'top' && f.juice !== null && f.juice.away >= JUICE.COSTS.turboLegs;
      if (affordable) {
        proposals++;
        const before = f.juice!.away;
        const spentBefore = spends.length;
        r = it.next({ spend: 'turboLegs' });
        if (spends.length > spentBefore) {
          bought++;
          expect(spends[spends.length - 1]).toEqual({ side: 'away', kind: 'turboLegs' });
          expect((r.value as LiveFrame).juice!.away, 'the meter dropped by the cost').toBe(
            before - JUICE.COSTS.turboLegs
          );
        }
        continue;
      }
      r = it.next();
    }
    expect(proposals, 'the person could never afford a spend').toBeGreaterThan(0);
    expect(bought, 'a proposal was never honoured').toBeGreaterThan(0);
    expect(bought, 'a second proposal in the same plate appearance bought again').toBeLessThanOrEqual(proposals);
  }, PLAYS_GAMES);

  it('★ a proposal for the other side is ignored, and so is one the meter cannot cover', () => {
    const spends: string[] = [];
    const it = simulateGameLive(
      juiced({ humanSide: 'away', onEvent: (e) => { if (e.t === 'spend') spends.push(`${e.side}:${e.kind}`); } }),
      makeRng('ignore')
    );
    let r = it.next();
    for (let n = 0; !r.done && n < 40_000; n++) {
      const f = r.value;
      // A batting spend proposed on the BOTTOM half belongs to home — not the
      // person's to make; a fielding spend on the top half likewise.
      if (f.phase === 'windup') {
        r = it.next({ spend: f.half === 'bottom' ? 'powerSwing' : 'goldenGlove' });
        continue;
      }
      r = it.next();
    }
    expect(spends.filter((s) => s.startsWith('away:'))).toEqual([]);
  }, PLAYS_GAMES);
});

describe('★ stamina: a tiring arm misses the zone more as the game goes on', () => {
  /**
   * Zone share by inning band, over the same seeds, with the flag on or off.
   *
   * The `pitch` event carries no inning, and adding one would widen an event
   * every consumer reads. The frame does: `simulateGameLive` yields ONE frame
   * object mutated in place, and `onEvent` fires synchronously inside the
   * generator, so the inning the last yield carried is the inning the pitch
   * was thrown in.
   */
  function zoneShares(stamina: boolean, seeds: string[]): { early: number; late: number } {
    const n = { early: 0, late: 0 };
    const inZone = { early: 0, late: 0 };
    for (const seed of seeds) {
      let frame: LiveFrame | null = null;
      const it = simulateGameLive(
        spec({
          features: { ...DEFAULT_FEATURES, stamina },
          onEvent: (e) => {
            if (e.t !== 'pitch' || !frame) return;
            const band = frame.inning <= 2 ? 'early' : frame.inning >= 5 ? 'late' : null;
            if (!band) return;
            n[band] += 1;
            if (e.inZone) inZone[band] += 1;
          },
        }),
        makeRng(seed)
      );
      for (let r = it.next(); !r.done; r = it.next()) frame = r.value;
    }
    return { early: inZone.early / n.early, late: inZone.late / n.late };
  }

  it('★ the late-inning zone share is below the early one with stamina on, and the drop is the flag', () => {
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const on = zoneShares(true, seeds);
    const off = zoneShares(false, seeds);
    expect(on.late, `stamina on: early ${on.early.toFixed(3)} late ${on.late.toFixed(3)}`).toBeLessThan(on.early);
    // Controlled: the same seeds with the flag off. A drop that is there
    // anyway — a lineup's third time through, say — is not stamina.
    expect(on.early - on.late, `off: early ${off.early.toFixed(3)} late ${off.late.toFixed(3)}`).toBeGreaterThan(
      off.early - off.late
    );
  }, PLAYS_GAMES);

  it('★ the frame carries the tank only when the flag is on', () => {
    let sawNumber = false;
    for (const stamina of [false, true]) {
      const it = simulateGameLive(spec({ features: { ...DEFAULT_FEATURES, stamina } }), makeRng('tank'));
      let prevHalf = '';
      let prev = 1;
      for (let r = it.next(), n = 0; !r.done && n < 40_000; r = it.next(), n++) {
        const f = r.value;
        if (!stamina) {
          expect(f.stamina, 'flag off: null on every frame').toBeNull();
          continue;
        }
        expect(f.stamina).not.toBeNull();
        sawNumber = true;
        const key = `${f.inning}${f.half}`;
        if (key !== prevHalf) {
          prevHalf = key;
          prev = f.stamina!;
        }
        // Within a half one arm is pitching, so the tank only goes down.
        expect(f.stamina!, `${key}: the tank rose`).toBeLessThanOrEqual(prev + 1e-12);
        expect(f.stamina!).toBeGreaterThanOrEqual(0);
        prev = f.stamina!;
      }
    }
    expect(sawNumber).toBe(true);
  }, PLAYS_GAMES);
});

describe('★ the stolen base is a play: seen, heard, and a person’s to make', () => {
  type StealEvent = Extract<SimEvent, { t: 'steal' }>;
  interface BreakFrame {
    half: 'top' | 'bottom';
    steal: LiveFrame['steal'];
    outs: number;
    eligible?: boolean;
  }
  /** Pump a live game with a policy per frame; keep every steal event and every pitch frame's steal field. */
  function pumpWith(
    seed: string,
    over: Partial<GameSpec>,
    policy: (f: LiveFrame) => PlayInputs | undefined
  ): { events: StealEvent[]; pitches: BreakFrame[]; result: GameResult } {
    const events: StealEvent[] = [];
    const pitches: BreakFrame[] = [];
    const it = simulateGameLive(
      spec({
        ...over,
        onEvent: (e) => {
          const pitch = pitches[pitches.length - 1];
          if (e.t === 'pitch') {
            // Judge the break independently from the race event. Contact owns
            // its runners. Fouls, free passes and out three end the attempt.
            pitch.eligible = e.kind === 'ball'
              ? e.balls < 3
              : (e.kind === 'calledStrike' || e.kind === 'swingingStrike') && !(e.strikes === 2 && pitch.outs === 2);
          }
          if (e.t === 'story' && e.beat === 'hitByPitch') pitch.eligible = false;
          if (e.t === 'steal') {
            expect(pitch.eligible).toBe(true);
            expect(pitch.steal?.runnerId).toBe(e.runnerId);
            events.push(e);
          }
        },
      }),
      makeRng(seed)
    );
    let r = it.next();
    let guard = 0;
    while (!r.done && guard++ < 2_000_000) {
      const f = r.value;
      if (f.phase === 'pitch') pitches.push({ half: f.half, outs: f.outs, steal: f.steal ? { ...f.steal } : null });
      else expect(f.steal, 'the field is a pitch-frame field').toBeNull();
      const inputs = policy(f);
      r = inputs ? it.next(inputs) : it.next();
    }
    expect(r.done).toBe(true);
    return { events, pitches, result: r.value as GameResult };
  }

  it('★ emits one steal event per attempt, agreeing with the tally', () => {
    const { events, result } = pumpWith('a', {}, () => undefined);
    expect(events.length, 'steals happen in this game').toBeGreaterThan(0);
    expect(events.length).toBe(result.tally.stealAttempts);
    expect(events.filter((e) => e.safe).length).toBe(result.tally.stealsSafe);
    for (const e of events) {
      expect(e.human, 'nobody is playing').toBe(false);
      expect(e.to).toBe(e.from + 1);
      expect(Number.isFinite(e.marginSec), 'the relay leaves no infinite margin').toBe(true);
    }
  }, PLAYS_GAMES);

  it('★ the pitch frame names the runner going, before the race is run', () => {
    const { events, pitches } = pumpWith('a', {}, () => undefined);
    const going = pitches.filter((p) => p.steal !== null && p.eligible);
    expect(pitches.some(p => p.steal && !p.eligible), 'the fixture includes cancelled breaks').toBe(true);
    expect(going.length).toBe(events.length);
    going.forEach((p, i) => {
      expect(p.steal!.runnerId).toBe(events[i].runnerId);
      expect(p.steal!.from).toBe(events[i].from);
      expect(p.steal!.to).toBe(events[i].to);
      // A kid needs a few seconds for a basepath less a lead — the view paces his run on it.
      expect(p.steal!.runnerSec).toBeGreaterThan(1);
      expect(p.steal!.runnerSec).toBeLessThan(8);
    });
  }, PLAYS_GAMES);

  it('★ a person batting: their runners go on the STEAL order and otherwise hold', () => {
    // The person is AWAY and bats the top half. With no order, none of their
    // runners goes (the CPU's judgement runs only for the CPU's runners).
    // (`stories: false`: Zaya is on this bench, and her whole story is that
    // she does not wait for the order — `quirks.test.ts` holds that.)
    const held = pumpWith('h', { humanSide: 'away', stories: false }, () => undefined);
    expect(held.pitches.filter((p) => p.half === 'top' && p.steal).length).toBe(0);
    expect(held.events.filter((e) => e.human).length).toBe(0);
    // Ordered on every windup, the lead runner goes whenever the bag ahead is open.
    const ordered = pumpWith('h', { humanSide: 'away', stories: false }, (f) => (f.phase === 'windup' ? { steal: true } : undefined));
    const human = ordered.events.filter((e) => e.human);
    expect(human.length, 'ordered steals happen').toBeGreaterThan(0);
    expect(ordered.pitches.filter((p) => p.half === 'top' && p.steal && p.eligible).length).toBe(human.length);
    // ★ AND AN ORDER WHILE THE PERSON FIELDS IS NOT THEIRS: the bottom half
    // carries CPU runners only, and every one of them went on his own judgement.
    expect(ordered.events.filter((e) => !e.human).length).toBe(
      ordered.pitches.filter((p) => p.half === 'bottom' && p.steal && p.eligible).length
    );
  }, PLAYS_GAMES);

  it('★ a person fielding: the THROW! tap on arrival tightens the first race by the catcher’s own read', () => {
    // The person is HOME and fields the top half. Up to the first top-half
    // steal the two games are identical (a tap in the bottom half is not the
    // person's and is dropped), so that one event is comparable race to race.
    let compared = 0;
    for (const seed of ['t1', 't2', 't3', 't4']) {
      const own = pumpWith(seed, { humanSide: 'home' }, () => undefined);
      const read = pumpWith(seed, { humanSide: 'home' }, (f) =>
        f.phase === 'pitch' && f.steal ? { throwDown: { atSec: f.pitch!.travelSec } } : undefined
      );
      const k = own.pitches.filter((p) => p.steal && p.eligible).findIndex((p) => p.half === 'top');
      if (k < 0) continue;
      expect(read.events[k].runnerId).toBe(own.events[k].runnerId);
      expect(read.events[k].marginSec).toBeLessThan(own.events[k].marginSec);
      compared++;
    }
    expect(compared, 'at least one seed has the CPU stealing on the person').toBeGreaterThan(0);
  }, PLAYS_GAMES * 2);

  it('★ an order from the wrong side is dropped, so a person cannot run or throw for the CPU', () => {
    // The person is HOME: they field the top half and bat the bottom. A STEAL
    // sent on top-half windups is the CPU's runner being ordered by the
    // wrong bench, and a THROW! sent on bottom-half pitches is a catcher the
    // person does not play. Both must leave the game byte-identical.
    const plain = pumpWith('a', { humanSide: 'home' }, () => undefined);
    const wrong = pumpWith('a', { humanSide: 'home' }, (f) =>
      f.phase === 'windup' && f.half === 'top'
        ? { steal: true }
        : f.phase === 'pitch' && f.half === 'bottom'
          ? { throwDown: { atSec: 0.5 } }
          : undefined
    );
    expect(wrong.result.tally).toEqual(plain.result.tally);
    expect(wrong.events).toEqual(plain.events);
  }, PLAYS_GAMES);
});

describe('★ a ball in play is side-guarded: a person fields it or runs it, never both', () => {
  /** Pump a live game with a policy per frame; keep every event the sim raised. */
  function pumpLive(
    seed: string,
    over: Partial<GameSpec>,
    policy: (f: LiveFrame) => PlayInputs | undefined
  ): { events: SimEvent[]; result: GameResult } {
    const events: SimEvent[] = [];
    // Deliberately delegate batting so the replay includes live balls
    // on both sides. Otherwise every human pitch with no input is taken.
    const it = simulateGameLive(spec({ humanBatting: 'none', ...over, onEvent: (e) => events.push({ ...e }) }), makeRng(seed));
    let r = it.next();
    let guard = 0;
    while (!r.done && guard++ < 2_000_000) {
      const inputs = policy(r.value);
      r = inputs ? it.next(inputs) : it.next();
    }
    expect(r.done).toBe(true);
    return { events, result: r.value as GameResult };
  }
  // The three FIELDING verbs, as a view holding a pointer down on second base
  // sends them: a destination every tick, a dive and a throw.
  const fieldOn = (half: 'top' | 'bottom') => (f: LiveFrame): PlayInputs | undefined =>
    f.phase === 'live' && f.half === half
      ? { pointer: { x: 0, z: 85 }, dive: true, throwTo: { base: 2 } }
      : undefined;
  // The two RUNNING verbs: send the lead runner still on the bases, or hold him.
  const runOn = (half: 'top' | 'bottom', verb: 'sendRunner' | 'holdRunner' | 'queueRunner') => (f: LiveFrame): PlayInputs | undefined => {
    if (f.phase !== 'live' || f.half !== half || !f.play) return undefined;
    const lead = f.play.runners.find((r) => r.done === null);
    return lead ? { [verb]: lead.charId } : undefined;
  };
  const same = (a: { events: SimEvent[]; result: GameResult }, b: { events: SimEvent[]; result: GameResult }): void => {
    expect(a.result.tally).toEqual(b.result.tally);
    expect([a.result.awayScore, a.result.homeScore]).toEqual([b.result.awayScore, b.result.homeScore]);
    expect(a.events).toEqual(b.events);
  };

  it('distinguishes circling the bases on a loose ball from clearing the fence without changing the HR total', () => {
    const scoredInside: string[] = [];
    let overFence = 0;
    const { events, result } = pumpLive('a', { humanSide: 'home', regulationInnings: 2 }, frame => {
      const s = frame.play;
      if (!s) return;
      for (const e of s.events) {
        if (e.t === 'homeRun') overFence++;
        if (e.t === 'score' && !s.homeRun && e.runner === s.batterId) scoredInside.push(e.runner);
      }
      return { pointer: { x: 80, z: 100 } };
    });
    const homers = events.filter((e): e is Extract<SimEvent, { t: 'contact' }> => e.t === 'contact' && e.hit === 'HR');
    expect(overFence).toBeGreaterThan(0);
    expect(scoredInside.length).toBeGreaterThan(0);
    expect(homers.filter(e => !e.insidePark)).toHaveLength(overFence);
    expect(homers.filter(e => e.insidePark).map(e => e.play?.batterId)).toEqual(scoredInside);
    expect(result.tally.homeRuns).toBe(homers.length);
  }, PLAYS_GAMES);

  it('★ a fielding verb from the person BATTING is dropped, so a tap to send a runner cannot steer the CPU chaser', () => {
    // The person is AWAY: they bat and run the top half. `stepPlay` steers the
    // elected chaser to `pointer` whoever sent it, so before the guard this
    // one input pulled the CPU's fielder off the ball on every top-half play.
    const plain = pumpLive('a', { humanSide: 'away' }, () => undefined);
    same(pumpLive('a', { humanSide: 'away' }, fieldOn('top')), plain);
    // And the person is HOME: they bat the bottom.
    const home = pumpLive('a', { humanSide: 'home' }, () => undefined);
    same(pumpLive('a', { humanSide: 'home' }, fieldOn('bottom')), home);
  }, PLAYS_GAMES);

  it('★ a running verb from the person FIELDING is dropped, so they cannot send or hold the CPU runners', () => {
    const plain = pumpLive('a', { humanSide: 'away' }, () => undefined);
    same(pumpLive('a', { humanSide: 'away' }, runOn('bottom', 'sendRunner')), plain);
    same(pumpLive('a', { humanSide: 'away' }, runOn('bottom', 'holdRunner')), plain);
    same(pumpLive('a', { humanSide: 'away' }, runOn('bottom', 'queueRunner')), plain);
  }, PLAYS_GAMES);

  it('★ and the guard is not a mute: the same verbs from the right side, or with no side named, still change the game', () => {
    const plain = pumpLive('a', { humanSide: 'away' }, () => undefined);
    // The person fields the bottom and runs the top — both are theirs.
    expect(pumpLive('a', { humanSide: 'away' }, fieldOn('bottom')).events).not.toEqual(plain.events);
    expect(pumpLive('a', { humanSide: 'away' }, runOn('top', 'holdRunner')).events).not.toEqual(plain.events);
    // Pass and play and a headless driver name no side: every verb is read.
    const nobody = pumpLive('a', {}, () => undefined);
    expect(pumpLive('a', {}, fieldOn('top')).events).not.toEqual(nobody.events);
    expect(pumpLive('a', {}, runOn('top', 'holdRunner')).events).not.toEqual(nobody.events);
  }, PLAYS_GAMES);
});

describe('★ the pickoff: a throw over is a play — capped, side-guarded, and not a pitch', () => {
  type PickEvent = Extract<SimEvent, { t: 'pickoff' }>;
  interface Windup {
    inning: number;
    half: 'top' | 'bottom';
    batterId: string;
    balls: number;
    strikes: number;
    outs: number;
    pickoffsLeft: number;
    pickoff: LiveFrame['pickoff'];
  }
  function pumpPick(
    seed: string,
    over: Partial<GameSpec>,
    policy: (f: LiveFrame) => PlayInputs | undefined
  ): { events: PickEvent[]; windups: Windup[]; result: GameResult } {
    const events: PickEvent[] = [];
    const windups: Windup[] = [];
    const it = simulateGameLive(
      spec({
        ...over,
        onEvent: (e) => {
          if (e.t === 'pickoff') events.push(e);
        },
      }),
      makeRng(seed)
    );
    let r = it.next();
    let guard = 0;
    while (!r.done && guard++ < 2_000_000) {
      const f = r.value;
      if (f.phase === 'windup') {
        windups.push({
          inning: f.inning,
          half: f.half,
          batterId: f.batterId,
          balls: f.balls,
          strikes: f.strikes,
          outs: f.outs,
          pickoffsLeft: f.pickoffsLeft,
          pickoff: f.pickoff ? { ...f.pickoff } : null,
        });
      } else {
        expect(f.pickoff, 'a windup-frame field').toBeNull();
      }
      const inputs = policy(f);
      r = inputs ? it.next(inputs) : it.next();
    }
    expect(r.done).toBe(true);
    return { events, windups, result: r.value as GameResult };
  }
  // The person is HOME: they pitch the top half and bat the bottom.
  const throwOverEveryTop = (f: LiveFrame) =>
    f.phase === 'windup' && f.half === 'top' && f.pickoffsLeft > 0 ? { pickoff: true } : undefined;

  it('★ every throw over is answered by the same windup carrying it, with the count and the batter untouched', () => {
    const { events, windups } = pumpPick('a', { humanSide: 'home', skill: 'normal' }, throwOverEveryTop);
    expect(events.length).toBeGreaterThan(0);
    const carried = windups.map((w, i) => [w, i] as const).filter(([w]) => w.pickoff);
    expect(carried.length).toBe(events.length);
    carried.forEach(([w, i], k) => {
      expect(w.pickoff!.runnerId).toBe(events[k].runnerId);
      expect(w.pickoff!.out).toBe(events[k].out);
      expect(w.pickoff!.throwSec).toBeGreaterThan(0);
      const before = windups[i - 1];
      expect(before.batterId).toBe(w.batterId);
      expect([before.balls, before.strikes]).toEqual([w.balls, w.strikes]);
      expect(w.outs - before.outs).toBe(events[k].out ? 1 : 0);
    });
  });

  it('★ the cap holds: never more than RUN.PICKOFF_MAX_PER_PA throws at one plate appearance', () => {
    const { windups } = pumpPick('b', { humanSide: 'home', skill: 'normal' }, throwOverEveryTop);
    let key = '';
    let n = 0;
    let most = 0;
    for (const w of windups) {
      const k = `${w.inning}${w.half}${w.batterId}`;
      if (k !== key) {
        key = k;
        n = 0;
      }
      if (w.pickoff) n += 1;
      most = Math.max(most, n);
      expect(n).toBeLessThanOrEqual(RUN.PICKOFF_MAX_PER_PA);
      if (n >= RUN.PICKOFF_MAX_PER_PA) expect(w.pickoffsLeft).toBe(0);
    }
    expect(most, 'the cap was reached at least once').toBe(RUN.PICKOFF_MAX_PER_PA);
  });

  it('★ pickoffsLeft is 0 with nobody on first or second, and always 0 at a level whose runners never go', () => {
    const normal = pumpPick('c', { humanSide: 'home', skill: 'normal' }, () => undefined);
    for (const w of normal.windups) if (w.half === 'top' && w.pickoffsLeft > 0) expect(w.outs).toBeLessThan(3);
    const tball = pumpPick('c', { humanSide: 'home', skill: 'tball' }, throwOverEveryTop);
    expect(tball.events).toEqual([]);
    for (const w of tball.windups) if (w.half === 'top') expect(w.pickoffsLeft).toBe(0);
  });

  it('★ a throw over from the wrong side is dropped, so a person batting cannot throw at their own runner', () => {
    const plain = pumpPick('a', { humanSide: 'home', skill: 'normal' }, () => undefined);
    const wrong = pumpPick('a', { humanSide: 'home', skill: 'normal' }, (f) =>
      f.phase === 'windup' && f.half === 'bottom' ? { pickoff: true } : undefined
    );
    expect(wrong.events).toEqual([]);
    expect(wrong.result.tally).toEqual(plain.result.tally);
    expect(wrong.result.awayScore).toBe(plain.result.awayScore);
    expect(wrong.result.homeScore).toBe(plain.result.homeScore);
  });

  it('★ a runner who was going is caught far more often than one who was on his lead', () => {
    let leaning = { out: 0, n: 0 };
    let set = { out: 0, n: 0 };
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const { events } = pumpPick(seed, { humanSide: 'home', skill: 'normal' }, throwOverEveryTop);
      for (const e of events) {
        const b = e.leaning ? leaning : set;
        b.n += 1;
        if (e.out) b.out += 1;
      }
    }
    expect(leaning.n, 'some runners were caught leaning').toBeGreaterThan(0);
    expect(set.n).toBeGreaterThan(leaning.n);
    expect(leaning.out / leaning.n).toBeGreaterThan(0.5);
    expect(set.out / set.n).toBeLessThan(0.1);
  }, PLAYS_GAMES * 6);

  it('★ a half that ends on a pickoff leaves that batter due up when his side bats again', () => {
    let checked = 0;
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      const { windups } = pumpPick(seed, { humanSide: 'home', skill: 'normal' }, throwOverEveryTop);
      for (let i = 0; i < windups.length; i++) {
        const w = windups[i];
        if (!w.pickoff?.out || w.outs < 3) continue;
        // The next windup of the same side's batting is the next inning's top.
        const next = windups.slice(i + 1).find((x) => x.half === 'top');
        if (!next) continue;
        expect(next.inning).toBe(w.inning + 1);
        expect(next.batterId).toBe(w.batterId);
        checked += 1;
      }
    }
    expect(checked, 'at least one half ended on a throw over').toBeGreaterThan(0);
  }, PLAYS_GAMES * 8);
});

describe('playtest replays at the plate', () => {
  it.each([undefined, 'both', 'none'] as const)('only the CPU may swing without a press (%s)', (humanBatting) => {
    const swings = { top: 0, bottom: 0 };
    const seen = { top: 0, bottom: 0 };
    let half: LiveFrame['half'] = 'top';
    const it = simulateGameLive(spec({
      humanSide: humanBatting === 'both' ? undefined : 'away',
      humanBatting,
      regulationInnings: 2,
      onEvent: e => {
        if (e.t !== 'pitch') return;
        seen[half]++;
        if (e.swung) swings[half]++;
      },
    }), makeRng('blind-0'));
    let r = it.next();
    while (!r.done) {
      half = r.value.half;
      r = it.next({});
    }
    expect(seen.top).toBeGreaterThan(0);
    expect(seen.bottom).toBeGreaterThan(0);
    if (humanBatting === 'none') expect(swings.top).toBeGreaterThan(0);
    else expect(swings.top).toBe(0);
    if (humanBatting === 'both') expect(swings.bottom).toBe(0);
    else expect(swings.bottom).toBeGreaterThan(0);
  }, PLAYS_GAMES);

  it('restores foul runners, starts fair plays on the original bags and stops on a caught stealing for out three', () => {
    // Pitching practice provides a mixed set of swings/takes. The live
    // runner commands challenge every pitch, including the last strike.
    let fairs = 0, fouls = 0, resumed = 0;
    let due: { inning: number; batter: string } | undefined;
    const events: SimEvent[] = [];
    const it = simulateGameLive(spec({
      humanSide: 'away', humanBatting: 'none', regulationInnings: 2,
      onEvent: e => events.push(e),
    }), makeRng('blind-7'));
    let r = it.next();
    while (!r.done) {
      const f = r.value;
      if (f.half === 'top' && f.phase === 'windup') {
        expect(f.outs).toBeLessThan(3);
        if (due) {
          expect(f.inning).toBe(due.inning + 1);
          expect(f.batterId).toBe(due.batter);
          expect([f.balls, f.strikes]).toEqual([0, 0]);
          due = undefined;
          resumed++;
        }
      }
      if (f.half !== 'top' || f.phase !== 'pitch' || !f.steal) {
        r = it.next(f.half === 'top' && f.phase === 'windup' ? { steal: true } : {});
        continue;
      }
      const before = { ids: [...f.baseIds], outs: f.outs, batter: f.batterId, inning: f.inning };
      events.length = 0;
      r = it.next({});
      while (!r.done && r.value.phase === 'live') {
        const play = r.value.play!;
        for (const [i, id] of before.ids.entries()) {
          if (id) expect(play.runners.find(x => x.charId === id)?.startBase).toBe(i + 1);
        }
        r = it.next({});
      }
      if (r.done) throw new Error('the half must still report its result');
      const contact = events.find(e => e.t === 'contact');
      const steal = events.find(e => e.t === 'steal');
      if (contact) {
        expect(steal).toBeUndefined();
        if (contact.foul) {
          fouls++;
          expect(r.value.baseIds).toEqual(before.ids);
          expect(r.value.outs).toBe(before.outs);
        } else fairs++;
      }
      if (steal && !steal.safe && before.outs === 2) {
        expect(r.value.phase).toBe('between');
        expect(r.value.outs).toBe(3);
        due = before;
      }
    }
    expect(fouls).toBeGreaterThan(0);
    expect(fairs).toBeGreaterThan(0);
    expect(resumed).toBeGreaterThan(0);
  }, PLAYS_GAMES);
});

it('shows the same throw as the pitcher makes even with several bases occupied', () => {
  expect(pickoffBase([true, true, true])).toBe(2);
  expect(pickoffBase([true, false, true])).toBe(1);
  expect(pickoffBase([false, false, true])).toBeNull();
});
