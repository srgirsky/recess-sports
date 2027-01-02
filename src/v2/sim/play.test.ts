// ---------------------------------------------------------------------------
// The reducer is checked against four things that are true independently of it:
//
//   - `traceLooseBall`, which predicts where a ball goes and must agree with the
//     tick-by-tick ball the play actually steps — they are the same function, so
//     a disagreement is a bug in the extraction rather than a tolerance;
//   - the closed-form runner leg from `athletes.ts`, which decides every race;
//   - `defense.fielderSpeed.notSufficient`, which measured six plays in v1 and
//     found every one of them an out;
//   - real baseball's SHAPE — a soft grounder is an out, a hard one finds a
//     hole, a ball in the gap is extra bases.
//
// ★ AND ONE CLASS OF TEST THAT IS NOT ABOUT BASEBALL AT ALL. v1 carries eight
// separate anti-hang guards, every one added after a play wedged in someone's
// browser. The sweep in "no play can hang" is the structural version: over every
// venue, spray, contact quality and base state, a play must terminate and every
// runner must be accounted for. v1 found two of those bugs stochastically.
// ---------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  beginPlay,
  manualRoute,
  plannedThrow,
  extraBaseRisk,
  finishPlay,
  simulatePlay,
  stepPlay,
  type PlayInputs,
  type PlaySpec,
  type PlayState,
} from './play';
import { startLeg } from './runners';
import { traceLooseBall } from './bounce';
import { launch, type LaunchSpec } from './launch';
import { DEFENSE, PLAY } from './params';
import { reachFt, sprintTimeSec } from './athletes';
import { BASEPATH, basePos, FIELD_POSITIONS, VENUE_GEOMETRY, dist, type VenueId } from './field';
import { makeRng } from './rng';
import { mphToFts } from './units';
import { autoAssign } from '../../systems/lineup';
import { ROSTER, getCharacter } from '../../data/characters';

const PARK = VENUE_GEOMETRY.park;
const VENUES = Object.keys(VENUE_GEOMETRY) as VenueId[];
const TICK = 1 / 120;

/** The shipped planner, on a real nine. `fielders.test.ts` uses the same one. */
const PLAN = autoAssign(ROSTER.slice(0, 9).map((c) => c.id));
const BATTER = ROSTER.find((c) => c.stats.speed === 5) ?? ROSTER[0];

function spec(l: LaunchSpec, over: Partial<PlaySpec> = {}): PlaySpec {
  return {
    launch: l,
    batter: BATTER,
    runners: [],
    defence: PLAN.positions,
    lookup: getCharacter,
    outs: 0,
    geo: PARK,
    ...over,
  };
}

const GROUNDER = (sprayDeg: number, exitVelocityFts = 45): LaunchSpec => ({
  exitVelocityFts,
  launchAngleDeg: -2,
  sprayDeg,
  spinRpm: -400,
  heightFt: 2.5,
});
const GAP: LaunchSpec = {
  exitVelocityFts: 95,
  launchAngleDeg: 22,
  sprayDeg: -13,
  spinRpm: 1800,
  heightFt: 2.5,
};

/** Run a play, keeping every event and a per-tick trail. */
function play(sp: PlaySpec, seed = 'play-tests', dt = TICK) {
  const s = beginPlay(sp, makeRng(seed));
  const events: PlayState['events'] = [];
  const trail: Array<{ t: number; outs: number; heldBy: number | null; relayInFlight: boolean }> = [];
  let n = 0;
  while (s.phase === 'live' && n++ < Math.ceil(PLAY.MAX_PLAY_SEC / dt) + 8) {
    const relayInFlight = s.throw?.target.kind === 'fielder';
    stepPlay(s, dt);
    events.push(...s.events);
    trail.push({ t: s.elapsedSec, outs: s.outs, heldBy: s.heldBy, relayInFlight });
  }
  return { s, events, trail, outcome: finishPlay(s) };
}

describe('advice on stretching a hit', () => {
  it('compares the next leg with the throw without changing a runner’s orders', () => {
    const s = beginPlay(spec(GROUNDER(20), { control: 'run' }), makeRng('stretch'));
    stepPlay(s, TICK);
    const runner = s.runners[0];
    expect(runner.to).toBe(1);
    s.heldBy = 0;
    const before = { ...runner };
    expect(extraBaseRisk(s)).toEqual({ base: 2, risky: true });
    expect(runner).toEqual(before);
    s.heldBy = null;
    s.ballPhase = 'atRest';
    s.ball.p.z = 190;
    s.fielders[s.active].p = basePos(1);
    expect(extraBaseRisk(s)).toEqual({ base: 2, risky: false });
    runner.queued = true;
    expect(extraBaseRisk(s)).toBeNull();
    runner.queued = false;
    s.runners.push({ ...runner, charId: 'other', from: 2, to: 2 });
    expect(extraBaseRisk(s)).toBeNull();
  });

  it('warns about an early pickup before a liner could roll to the fence', () => {
    const s = beginPlay(spec(GROUNDER(0), { control: 'run' }), makeRng('cutoff'));
    stepPlay(s, TICK);
    s.trace.settle = { x: 0, z: 190 };
    s.fielders[s.active].p = { x: 0, z: 95 };
    s.chase = { index: s.active, point: { x: 0, z: 100 }, sec: 2 };
    expect(extraBaseRisk(s)).toEqual({ base: 2, risky: true });
    // The election can see a cutoff before the control handoff is allowed.
    s.active = (s.active + 1) % s.fielders.length;
    s.fielders[s.active].p = basePos(1);
    expect(extraBaseRisk(s)).toEqual({ base: 2, risky: true });
    s.chase.point = s.trace.settle;
    expect(extraBaseRisk(s)).toEqual({ base: 2, risky: false });
  });

  it.each([false, true])('requires a tap to risk second when the carrier can run into range (tap %s)', tap => {
    // Replayed from a no-input out. Peaches is just outside throwing
    // range until a tag chase starts. Rocket can take third, Moose must wait.
    const s = beginPlay(spec({
      exitVelocityFts: 79.7075, launchAngleDeg: 21.2047, sprayDeg: -7.7521,
      spinRpm: 1414.8487, heightFt: 2.5,
    }, {
      control: 'run', batter: getCharacter('moose'), outs: 1,
      runners: [{ base: 1, char: getCharacter('rocket') }],
      defence: {
        ace_kid: 'P', turbo: 'LF', zippy: 'RF', dex: 'C', peaches: 'CF',
        nostrike: '3B', sniffles: 'SS', chip: '2B', mimi_mash: '1B',
      },
    }), makeRng('carry into range'));
    const dt = 1 / 60;
    while (s.phase === 'live' && s.runners[0].to !== 3) stepPlay(s, dt);
    expect(s.fielders[s.heldBy!].charId).toBe('peaches');
    expect(s.runners[1].to).toBe(1);
    expect(extraBaseRisk(s, 2)).toEqual({ base: 2, risky: true });
    if (tap) {
      stepPlay(s, dt, { sendRunner: 'moose' });
      expect(s.runners[1].to).toBe(2);
    }
    while (s.phase === 'live') stepPlay(s, dt);
    if (tap) expect(s.retirements).toEqual([{ base: 2, runner: 'moose', forced: false }]);
    else expect(finishPlay(s).baseIds).toEqual(['moose', null, 'rocket']);
  });

  it('leaves the catch and tag-up decision alone', () => {
    const s = beginPlay(spec(GAP, { control: 'run' }), makeRng('air'));
    expect(extraBaseRisk(s)).toBeNull();
    stepPlay(s, TICK);
    expect(extraBaseRisk(s, 2)).toEqual({ base: 2, risky: true });
    s.flyCaught = true;
    expect(extraBaseRisk(s)).toBeNull();
  });
});

const kinds = (events: PlayState['events']) => events.map((e) => e.t);

describe('★ one ball implementation, not two', () => {
  it('flies the REDUCER s ball exactly where the trace said it would', () => {
    // ★ THE COMPARISON HAS TO CROSS A BOUNDARY OR IT PROVES NOTHING. The first
    // version of this test stepped `stepLooseBall` in a loop and compared it
    // against `traceLooseBall` — which is a loop over `stepLooseBall`. It was
    // asserting that a function equals itself, and it stayed green when the
    // physics was deliberately perturbed. This one steps the PLAY and reads the
    // ball off `PlayState`, so it fails if the reducer ever grows a ball of its
    // own — the divergence v1's `fielding.ts` has to hedge about and cannot fix.
    for (const id of VENUES) {
      const geo = VENUE_GEOMETRY[id];
      for (const sprayDeg of [-40, -20, 0, 20, 40]) {
        const l: LaunchSpec = {
          exitVelocityFts: 85,
          launchAngleDeg: 12,
          sprayDeg,
          spinRpm: 900,
          heightFt: 2.5,
        };
        const tr = traceLooseBall(launch(l), geo, { horizonSec: 12, samples: 240 });
        if (tr.leftPark) continue;

        // Nine kids who never move and never reach, so the ball's whole life is
        // the ball's. (`readyAtSec` past the horizon is the cleanest way to ask
        // "what would this ball do if nobody touched it".)
        const s = beginPlay(spec(l, { geo }), makeRng(`trace${id}${sprayDeg}`));
        for (const f of s.fielders) f.readyAtSec = 1e6;
        let n = 0;
        while (s.ballPhase !== 'atRest' && n++ < 240 * 12) stepPlay(s, 1 / 240);

        const where = `${id} @${sprayDeg}`;
        expect(s.ball.p.x, `${where} x`).toBeCloseTo(tr.settle.x, 4);
        expect(s.ball.p.z, `${where} z`).toBeCloseTo(tr.settle.z, 4);
        expect(s.elapsedSec, `${where} rest time`).toBeCloseTo(tr.restAtSec, 2);
      }
    }
  });

  it('reports an apex, which is how a fly is told from a grounder', () => {
    // Not the phase: a ball skipping through the infield is airborne between
    // hops. What makes it catchable is that it rises above a kid's glove.
    const ceiling = DEFENSE.CATCH_CENTRE_FT + 3;
    const grounder = traceLooseBall(launch(GROUNDER(-20)), PARK, { horizonSec: 10, samples: 64 });
    const fly = traceLooseBall(launch(GAP), PARK, { horizonSec: 10, samples: 64 });
    expect(grounder.apexFt, 'a grounder never gets above a glove').toBeLessThan(ceiling);
    expect(fly.apexFt, 'a fly does, by a lot').toBeGreaterThan(ceiling * 3);
  });
});

describe('a play, end to end', () => {
  it('retires a routine grounder at first', () => {
    // Hit to the second-base side, where the throw across is 40ft rather than
    // 70. ★ THE SIDE MATTERS, and that is a finding rather than a fixture
    // choice: `systems/lineup.ts` `autoAssign` scores shortstop on
    // `fielding*2 + speed` and never looks at the arm, so this nine puts a
    // 34mph arm at short. He fields a routine grounder at 72ft and cannot
    // quite beat the runner across. See `sim.gapBallOutcome.theArmAtShort`.
    const r = play(spec(GROUNDER(14)));
    expect(kinds(r.events), 'somebody fields it and throws it').toContain('pickup');
    expect(kinds(r.events)).toContain('throw');
    expect(r.outcome.batterOut, `${r.outcome.description} at ${r.s.elapsedSec.toFixed(2)}s`).toBe(true);
    expect(r.outcome.outs).toBe(1);
    expect(r.outcome.bases).toEqual([false, false, false]);
  });

  it('★ makes a ball into the gap EXTRA BASES, which v1 could not', () => {
    // `defense.fielderSpeed.notSufficient` measured v1's true LF-CF gap as "out
    // by 897ms". Here the outfielder gets to it and still cannot do anything
    // with it — 27 of 30 kids cannot throw centre field to first — so the batter
    // takes second while the ball is being relayed in.
    const r = play(spec(GAP));
    expect(r.outcome.batterOut).toBe(false);
    expect(r.outcome.outs).toBe(0);
    expect(r.outcome.bases, 'standing on SECOND, not first').toEqual([false, true, false]);
    expect(kinds(r.events)).toContain('run');
  });

  it('catches a lazy fly for an out', () => {
    const r = play(spec({ exitVelocityFts: 70, launchAngleDeg: 38, sprayDeg: 0, spinRpm: 1500, heightFt: 2.5 }));
    expect(r.outcome.flyCaught).toBe(true);
    expect(r.outcome.batterOut).toBe(true);
    expect(kinds(r.events)).toContain('catch');
    expect(r.s.elapsedSec, 'caught in the air, not chased down').toBeLessThan(5);
  });

  it('★ calls a ball hooked over the POLE a foul, not a home run', () => {
    // ★ THE GATE SWEEP FOUND THIS TEST MISSING. `play.ts` asks `isFair` at the
    // fence as well as at the first touchdown, and deleting that check broke
    // NOTHING — none of the six named plays in `sim.gapBallOutcome` leaves the
    // park outside the lines, so a foul home run was unguarded. Before PR 7 it
    // was worse than unguarded: `isFair` had no caller at all, and every ball
    // that cleared the wall anywhere was a home run.
    const over = (sprayDeg: number) =>
      play(
        spec({ exitVelocityFts: 115, launchAngleDeg: 28, sprayDeg, spinRpm: 2200, heightFt: 2.5 }),
        `pole${sprayDeg}`
      ).outcome;

    for (const sprayDeg of [-60, -52, 52, 60]) {
      const o = over(sprayDeg);
      expect(o.foul, `spray ${sprayDeg} is outside the lines`).toBe(true);
      expect(o.runs, `spray ${sprayDeg} must not score`).toBe(0);
      expect(o.description).toBe('FOUL BALL!');
    }
    for (const sprayDeg of [-40, 0, 40]) {
      const o = over(sprayDeg);
      expect(o.foul, `spray ${sprayDeg} is fair`).toBe(false);
      expect(o.runs, `spray ${sprayDeg} is a home run`).toBeGreaterThan(0);
    }
  });

  it('scores a home run and everybody on', () => {
    const r = play(
      spec({ exitVelocityFts: 115, launchAngleDeg: 28, sprayDeg: 0, spinRpm: 2200, heightFt: 2.5 }, {
        runners: [{ base: 1, char: ROSTER[3] }, { base: 3, char: ROSTER[4] }],
      })
    );
    expect(kinds(r.events)).toContain('homeRun');
    expect(r.outcome.runs, 'batter plus the two aboard').toBe(3);
    expect(r.outcome.outs).toBe(0);
    expect(r.outcome.bases).toEqual([false, false, false]);
  });

  it('★ grades outs into hits as contact gets harder, which is what BABIP IS', () => {
    // The property v1 could not have at any speed: it measured every ball a
    // fielder reached as an out, at every angle.
    const sweep = (ev: number) => {
      let hits = 0;
      for (let sprayDeg = -42; sprayDeg <= 42; sprayDeg += 6) {
        const o = simulatePlay(spec(GROUNDER(sprayDeg, ev)), makeRng(`g${ev}:${sprayDeg}`), 1 / 60);
        if (!o.batterOut && o.outs === 0) hits++;
      }
      return hits;
    };
    const soft = sweep(45);
    const medium = sweep(62);
    const hard = sweep(80);
    expect(soft, 'a 31mph grounder is an out almost anywhere').toBeLessThanOrEqual(4);
    expect(medium, 'a 42mph grounder finds the holes').toBeGreaterThan(soft);
    expect(hard, 'a 55mph grounder gets through').toBeGreaterThanOrEqual(medium);
    expect(hard, 'and it is not simply everything').toBeLessThanOrEqual(15);
  });

  it('★ never turns a ball that LANDS in the outfield into an out at FIRST', () => {
    // v1's claim, restated in the only form that survives a real defence.
    //
    // ★ AND THE DISTINCTION MATTERS: a ball can be a clean hit AND end with the
    // batter out, because he rounded first and was gunned down going for two.
    // That is not the defence converting the ball into an out — it is the
    // offence making a decision and losing. `outs === 0` cannot tell them apart,
    // so this asks the events, which can.
    let landed = 0;
    for (const sprayDeg of [-38, -25, -13, 0, 13, 25, 38]) {
      const r = play(
        spec({ exitVelocityFts: 92, launchAngleDeg: 12, sprayDeg, spinRpm: 1200, heightFt: 2.5 }),
        `of${sprayDeg}`,
        1 / 60
      );
      if (r.outcome.flyCaught) continue; // caught in the air is an honest out
      landed++;
      const outAtFirst = r.events.some((e) => e.t === 'out' && e.base === 1);
      expect(outAtFirst, `spray ${sprayDeg}: ${r.outcome.description}`).toBe(false);
    }
    expect(landed, 'most of these have to actually land or the test is empty').toBeGreaterThanOrEqual(5);
  });

  it('rewards a faster batter on the same ball', () => {
    const l = GROUNDER(-22);
    const slow = simulatePlay(spec(l, { batter: ROSTER.find((c) => c.stats.speed <= 2) ?? BATTER }), makeRng('a'), 1 / 60);
    const fast = simulatePlay(spec(l, { batter: ROSTER.find((c) => c.stats.speed === 10) ?? BATTER }), makeRng('a'), 1 / 60);
    expect(sprintTimeSec(BASEPATH, 10)).toBeLessThan(sprintTimeSec(BASEPATH, 2));
    expect(fast.batterOut ? 1 : 0, 'the fast kid is never MORE out').toBeLessThanOrEqual(slow.batterOut ? 1 : 0);
  });
});

describe('★ the invariants v1 paid for', () => {
  it('never records an out on a throw to a TEAMMATE', () => {
    // v1: "Nobody can be put out on a throw to a teammate, so this branch
    // returns BEFORE the runner loop below. That return is the whole safety
    // argument for the mechanic; do not restructure it away."
    let relayLegs = 0;
    for (const sprayDeg of [-38, -30, -13, 0, 13, 30, 38]) {
      for (const ev of [88, 95, 105]) {
        const st = beginPlay(
          spec({ exitVelocityFts: ev, launchAngleDeg: 20, sprayDeg, spinRpm: 1600, heightFt: 2.5 }),
          makeRng(`relay${sprayDeg}:${ev}`)
        );
        let n = 0;
        while (st.phase === 'live' && n++ < 60 * PLAY.MAX_PLAY_SEC + 8) {
          const wasRelay = st.throw?.target.kind === 'fielder';
          const outsBefore = st.outs;
          stepPlay(st, 1 / 60);
          const landed = wasRelay && st.throw?.target.kind !== 'fielder';
          if (!landed) continue;
          relayLegs++;
          expect(
            st.outs,
            `spray ${sprayDeg} at ${ev}fts: a relay leg landed at ${st.elapsedSec.toFixed(2)}s and retired somebody`
          ).toBe(outsBefore);
        }
      }
    }
    expect(relayLegs, 'the sweep has to actually relay or it proves nothing').toBeGreaterThan(0);
  });

  it('keeps possession in exactly one pair of hands, relays included', () => {
    // `secureBall` is the single choke point, and its invariant is that the kid
    // holding the ball is the kid being steered. A relay is where it is easiest
    // to lose: two kids are involved in one possession change.
    let sawRelay = false;
    for (const sprayDeg of [-30, -13, 13, 30]) {
      const s = beginPlay(spec({ ...GAP, sprayDeg }), makeRng(`hands${sprayDeg}`));
      let n = 0;
      while (s.phase === 'live' && n++ < 60 * PLAY.MAX_PLAY_SEC + 8) {
        stepPlay(s, 1 / 60);
        if (s.events.some((e) => e.t === 'relay')) sawRelay = true;
        const holders = s.fielders.filter((f) => f.hasBall);
        expect(holders.length, `spray ${sprayDeg} at ${s.elapsedSec.toFixed(2)}s`).toBeLessThanOrEqual(1);
        if (s.heldBy !== null) {
          expect(s.fielders[s.heldBy].hasBall, 'heldBy must be the kid with the ball').toBe(true);
          expect(s.active, 'and he is the one being steered').toBe(s.heldBy);
        } else {
          expect(holders.length, 'nobody holds it when nobody holds it').toBe(0);
        }
      }
    }
    expect(sawRelay, 'the sweep must actually relay or it proves nothing').toBe(true);
  });

  it('never lets a half-inning pass three outs', () => {
    // v1 checks `halfHasThreeOuts` INSIDE every out loop for exactly this: "the
    // third out ends the play — no fourth".
    //
    // ★ HONESTLY: this is DEFENCE IN DEPTH, not a gate, and deleting the guard
    // does not make it fire. Bases loaded gives four retirable runners, but the
    // CPU-only rule set in this PR does not turn enough of them into outs on one
    // play to reach four — no tag-ups to double anyone off, no rundowns, and a
    // throw retires at most one forced runner. The guard stays because PR 7 adds
    // exactly the mechanics that would reach it; the test asserts the property
    // rather than pretending to prove it.
    for (const sprayDeg of [-30, -10, 10, 30]) {
      for (const before of [0, 2]) {
        const o = simulatePlay(
          spec(GROUNDER(sprayDeg, 55), {
            outs: before,
            runners: [
              { base: 1, char: ROSTER[3] },
              { base: 2, char: ROSTER[4] },
              { base: 3, char: ROSTER[5] },
            ],
          }),
          makeRng(`o${sprayDeg}:${before}`),
          1 / 60
        );
        expect(before + o.outs, `spray ${sprayDeg} with ${before} away`).toBeLessThanOrEqual(3);
      }
    }
  });

  it('★ never leaves a runner at the plate, or on base 4, or nowhere', () => {
    // Three of v1's bugs are the same bug seen from three sides: a live runner
    // reported on no base is DELETED by the fold into the inning. The straggler
    // settle (`min(from, to)`, in runners.ts), the "a batter at the plate is not
    // settled" termination guard, and the base-occupancy check in `send` are the
    // three places it has to be caught — and the third was missing until this
    // sweep found two runners stacked on second.
    for (const id of VENUES) {
      for (let sprayDeg = -40; sprayDeg <= 40; sprayDeg += 10) {
        for (const ev of [40, 70, 100]) {
          const sp = spec(
            { exitVelocityFts: ev, launchAngleDeg: ev > 80 ? 20 : -2, sprayDeg, spinRpm: 600, heightFt: 2.5 },
            {
              geo: VENUE_GEOMETRY[id],
              runners: [
                { base: 1, char: ROSTER[5] },
                { base: 2, char: ROSTER[8] },
              ],
            }
          );
          const st = beginPlay(sp, makeRng(`acct${id}${sprayDeg}${ev}`));
          let n = 0;
          while (st.phase === 'live' && n++ < 60 * PLAY.MAX_PLAY_SEC + 8) stepPlay(st, 1 / 60);
          const where = `${id} @${sprayDeg} ${ev}fts`;
          for (const r of st.runners) {
            const ok = r.done !== null || (r.from >= 1 && r.from <= 3 && r.to === r.from);
            expect(ok, `${where}: ${r.charId} ended from=${r.from} to=${r.to} done=${r.done}`).toBe(true);
          }
          const out = finishPlay(st);
          const placed = out.bases.filter(Boolean).length;
          const gone = st.runners.filter((r) => r.done !== null).length;
          expect(placed + gone, `${where}: ${st.runners.length} runners in, ${placed + gone} out`).toBe(
            st.runners.length
          );
        }
      }
    }
  });

  it('★ places a runner somewhere even if one reaches finishPlay at the plate', () => {
    // The belt-and-braces v1 carries, and the only one here that is UNREACHABLE
    // through the reducer by design — the termination guard refuses to end a
    // play with a batter still at base 0. So it is asked directly, which is the
    // honest way to test a guard whose whole job is to catch a state that should
    // not occur. v1: "applyLivePlay would silently DELETE them."
    const st = beginPlay(spec(GROUNDER(-22)), makeRng('base0'));
    const batter = st.runners[st.runners.length - 1];
    batter.from = 0;
    batter.to = 0;
    batter.done = null;
    const out = finishPlay(st);
    expect(out.bases[0], 'a runner at the plate is placed on FIRST, not dropped').toBe(true);
    expect(out.baseIds[0]).toBe(batter.charId);
  });
});

describe('★ who gets sent, which took three bugs to get right', () => {
  it('★ only sends a kid after a ball his LEASH covers', () => {
    // Three separate defects showed up here, and each alone was enough to put
    // the wrong kid on the ball for a whole play:
    //   - the two regimes split on PHASE, so a ball skipping through the infield
    //     was "in the air" and the election chased each individual hop;
    //   - every hop re-landed, so the chase changed hands at every bounce;
    //   - `shouldSwitch` got a null incumbent score, so its third guard could
    //     not run and every challenger won.
    // The catcher fielded a ball 88ft from home. The pitcher fielded one forty
    // feet behind the shortstop. Both are leash violations, which is what the
    // leash is FOR: "the pitcher fields balls hit AT him and lets the rest go
    // through."
    let checked = 0;
    for (let sprayDeg = -40; sprayDeg <= 40; sprayDeg += 8) {
      // ★ THE LOW ANGLES BITE HARDEST. A ball at 4-9 degrees hangs for a second
      // and never rises above a glove: reading the PHASE calls that a fly for
      // its whole flight and sends whoever is nearest where it first touches
      // down, which for a liner is an infielder's feet.
      for (const [ev, ang] of [[45, -2], [62, -2], [80, -2], [70, 6], [85, 9], [95, 4]] as const) {
        const st = beginPlay(
          spec({ exitVelocityFts: ev, launchAngleDeg: ang, sprayDeg, spinRpm: -300, heightFt: 2.5 }),
          makeRng(`who${sprayDeg}:${ev}:${ang}`)
        );
        let n = 0;
        let caught: { pos: string; at: { x: number; z: number } } | null = null;
        while (st.phase === 'live' && n++ < 60 * PLAY.MAX_PLAY_SEC + 8) {
          stepPlay(st, 1 / 60);
          if (caught === null && st.heldBy !== null) {
            caught = { pos: st.fielders[st.heldBy].position, at: { ...st.fielders[st.heldBy].p } };
          }
        }
        if (!caught) continue;
        checked++;
        const leash = DEFENSE.LEASH_FT[caught.pos as keyof typeof DEFENSE.LEASH_FT];
        const home = FIELD_POSITIONS[caught.pos as keyof typeof FIELD_POSITIONS];
        const strayed = Math.hypot(caught.at.x - home.x, caught.at.z - home.z);
        expect(
          strayed,
          `spray ${sprayDeg} at ${ev}fts/${ang}deg: the ${caught.pos} fielded it ${strayed.toFixed(0)}ft from his post (leash ${leash})`
        ).toBeLessThanOrEqual(leash);
      }
    }
    expect(checked, 'the sweep has to actually field some of these').toBeGreaterThan(20);
  });
});

describe('★ no play can hang', () => {
  it.each([undefined, 'field', 'run'] as const)('always terminates, and never on the clock (control %s)', control => {
    // ★ THE CAP FIRING IS A BUG THAT WAS CAUGHT, NOT A RULE. v1's `MAX_PLAY_MS`
    // is 21862 and "NOT measured -- scaled with RUNNER_SPEED"; nothing there
    // asserts a legitimate play stays under it, so the cap silently became the
    // way some plays ended. This is the assertion that makes it a backstop.
    let longest = 0;
    let capped = 0;
    let n = 0;
    for (const id of VENUES) {
      for (let sprayDeg = -44; sprayDeg <= 44; sprayDeg += 8) {
        for (const [ev, ang] of [[35, 2], [55, -3], [80, 10], [100, 25], [120, 30]] as const) {
          const sp = spec(
            { exitVelocityFts: ev, launchAngleDeg: ang, sprayDeg, spinRpm: 800, heightFt: 2.5 },
            {
              geo: VENUE_GEOMETRY[id],
              runners: [
                { base: 1, char: ROSTER[6] },
                { base: 2, char: ROSTER[7] },
              ],
            }
          );
          const s = beginPlay({ ...sp, control }, makeRng(`hang${id}${sprayDeg}${ev}`));
          let ticks = 0;
          while (s.phase === 'live' && ticks++ < 60 * PLAY.MAX_PLAY_SEC + 60) stepPlay(s, 1 / 60);
          expect(s.phase, `${id} @${sprayDeg} ${ev}fts never ended`).toBe('done');
          if (s.elapsedSec >= PLAY.MAX_PLAY_SEC) capped++;
          if (s.elapsedSec > longest) longest = s.elapsedSec;
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(150);
    expect(capped, `${capped} of ${n} plays ran to the ${PLAY.MAX_PLAY_SEC}s cap`).toBe(0);
    expect(longest, 'and the longest legitimate play leaves real headroom').toBeLessThan(
      PLAY.MAX_PLAY_SEC * 0.75
    );
  });

  it('is independent of the tick rate', () => {
    for (const l of [GROUNDER(-22), GAP]) {
      const at = (hz: number) => {
        const o = simulatePlay(spec(l), makeRng('rate'), 1 / hz);
        return `${o.outs}/${o.runs}/${o.bases.map((b) => (b ? 1 : 0)).join('')}`;
      };
      expect(at(120), 'the outcome cannot depend on the step size').toBe(at(240));
      expect(at(60)).toBe(at(120));
    }
  });
});

describe('the outcome', () => {
  it('is shaped exactly like v1s LiveOutcome, so PR 7 needs no adapter', () => {
    // `systems/inning.ts` type-imports `LiveOutcome` and `applyLivePlay` reads
    // only `outs`, `runs`, `bases` and `batterOut`. This file does not import
    // `inning` — the fold-back is PR 7's — but the shape has to fit today or
    // that is a rewrite rather than a wiring job.
    //
    // ★ A SUPERSET, NOT AN EQUAL SET, and the difference is the point. PR 7 added
    // `foul`, which v1's `LiveOutcome` does not have and cannot need: v1 rolls
    // fouls at the SWING (`resolveContact` has a flat 25% on weak contact), so a
    // foul never reaches its play reducer at all. Here a foul is a fact about
    // where the ball landed, so it can only be known once it has. What has to
    // hold is that every field `applyLivePlay` reads is still there — an
    // equal-set assertion would have failed for the wrong reason.
    const o = simulatePlay(spec(GROUNDER(-22)), makeRng('shape'), 1 / 60);
    const v1Keys = ['baseIds', 'bases', 'batterOut', 'description', 'flyCaught', 'outs', 'runs'];
    for (const k of v1Keys) expect(Object.keys(o), `LiveOutcome.${k}`).toContain(k);
    expect(o).toHaveProperty('foul');
    expect(o.bases).toHaveLength(3);
    expect(o.baseIds).toHaveLength(3);
    o.bases.forEach((b, i) => {
      expect(typeof b, `bases[${i}]`).toBe('boolean');
      expect(Boolean(o.baseIds[i]), `baseIds[${i}] agrees with bases[${i}]`).toBe(b);
    });
  });

  it('describes the play in words a six-year-old gets', () => {
    expect(simulatePlay(spec(GROUNDER(-22)), makeRng('d1'), 1 / 60).description).toMatch(/OUT|SAFE/);
    expect(
      simulatePlay(
        spec({ exitVelocityFts: 115, launchAngleDeg: 28, sprayDeg: 0, spinRpm: 2200, heightFt: 2.5 }),
        makeRng('d2'),
        1 / 60
      ).description
    ).toMatch(/HOME RUN!/);
  });
});

describe('determinism', () => {
  it('gives bit-identical results across runs', () => {
    const run = () => {
      const out: number[] = [];
      for (const sprayDeg of [-30, -10, 10, 30]) {
        const s = beginPlay(spec(GROUNDER(sprayDeg, 70)), makeRng('det'));
        let n = 0;
        while (s.phase === 'live' && n++ < 1200) {
          stepPlay(s, TICK);
          out.push(s.ball.p.x, s.ball.p.z, s.outs, s.runs, s.active, s.heldBy ?? -1);
        }
        const o = finishPlay(s);
        out.push(o.outs, o.runs, ...o.bases.map((b) => (b ? 1 : 0)));
      }
      return out;
    };
    expect(run()).toEqual(run());
  });

  it('keeps a fork independent of its siblings', () => {
    // The play forks its own substreams for drops and wild throws, so adding a
    // draw anywhere else cannot move them.
    const a = makeRng('seed');
    const b = makeRng('seed');
    b.fork('somethingElse')();
    const one = simulatePlay(spec(GROUNDER(-22)), a, 1 / 60);
    const two = simulatePlay(spec(GROUNDER(-22)), b, 1 / 60);
    expect(one).toEqual(two);
  });

  it('★ keeps the drop roll off the throw roll', () => {
    // Two substreams, not one stream and an order. `resolveSwing` proved the
    // point for contact; a play has two kinds of luck in it and the same rule
    // applies: draw order must not be part of the contract.
    const s = beginPlay(spec(GROUNDER(-22)), makeRng('substreams'));
    expect(s.rng.drop.key).not.toBe(s.rng.wild.key);
    const drops = s.rng.drop;
    const before = drops();
    s.rng.wild();
    s.rng.wild();
    const after = makeRng('substreams').fork('drop');
    expect(after(), 'the wild stream cannot move the drop stream').toBe(before);
  });
});

describe('★ the dive is a last resort', () => {
  // ★ `startDive` had no caller at all until PR 10 — `isFair` in PR 7 and
  // `BASE_COVER` in PR 6, again. Wiring it naively then made EVERY routine fly
  // ball a diving catch, because a descending fly passes through the diving
  // envelope on its way into the standing one. It cost no outs, which is exactly
  // why it would have survived: the only symptom was a `dive` event on every
  // catch, and nothing asserted what a dive means.
  const routineFlies = () => {
    const plan = PLAN;
    let dived = 0;
    let caught = 0;
    for (const launchAngleDeg of [35, 45, 55, 65]) {
      for (const sprayDeg of [-30, -10, 10, 30]) {
        const s = beginPlay(
          {
            launch: { exitVelocityFts: 66, launchAngleDeg, sprayDeg, spinRpm: 1500, heightFt: 2.5 },
            defence: plan.positions,
            batter: BATTER,
            lookup: getCharacter,
            geo: VENUE_GEOMETRY.park,
            outs: 0,
          },
          makeRng(`routine${launchAngleDeg}${sprayDeg}`)
        );
        let dive = false;
        let n = 0;
        while (s.phase !== 'done' && n++ < 2000) {
          stepPlay(s, 1 / 60, {});
          for (const e of s.events) {
            if (e.t === 'dive') dive = true;
            if (e.t === 'catch') caught++;
          }
        }
        if (dive) dived++;
      }
    }
    return { dived, caught, total: 16 };
  };

  it('★ does not dive for a ball it is about to catch standing up', () => {
    const { dived, caught, total } = routineFlies();
    expect(caught, 'these are routine fly balls and should be caught').toBeGreaterThan(6);
    // Before the "gap must be opening" gate this was every single one.
    expect(dived, `dived on ${dived} of ${total} routine flies`).toBeLessThan(total / 2);
  });
});

describe('★ the caught fly — tag-ups, sac flies, and the batter', () => {
  const runnerAt = (base: 1 | 2 | 3, idx = 12) => ({
    base,
    char: getCharacter(ROSTER[idx].id),
  });
  const fly = (launchAngleDeg: number, ev: number, runners: ReturnType<typeof runnerAt>[] = []) =>
    simulatePlay(
      {
        launch: { exitVelocityFts: mphToFts(ev), launchAngleDeg, sprayDeg: -5, spinRpm: 1600, heightFt: 2.5 },
        defence: PLAN.positions,
        batter: BATTER,
        runners,
        lookup: getCharacter,
        geo: VENUE_GEOMETRY.park,
        outs: 0,
      },
      makeRng(`fly${launchAngleDeg}${ev}${runners.length}`),
      1 / 60
    );

  it('★ ALWAYS retires the batter, however long it hung', () => {
    // ★ THE RULES BUG PR 12 FOUND. `retireBatterOnCatch` identified the batter
    // by `from === 0`, and a batter-runner who has TOUCHED FIRST is at
    // `from === 1`. Measured: a 50-degree pop-up caught at t=4.17s, after he
    // reached first at t=4.08, produced a caught fly and ZERO outs. A caught fly
    // retires the batter however long it hung — that cannot be said positionally.
    // ★ THE SWEEP MUST REACH THE HANG TIMES THAT TRIGGER IT. The batter's leg
    // is 4.2s, so only a fly that stays up LONGER exposes the bug — measured, it
    // needs 55-65 degrees. A sweep that stopped at 50 passed against the broken
    // code, which the gate sweep caught.
    let caught = 0;
    let hungPastFirst = 0;
    for (const la of [30, 40, 50, 55, 60, 65]) {
      for (const ev of [50, 54, 58]) {
        const o = fly(la, ev);
        if (!o.flyCaught) continue;
        caught++;
        expect(o.batterOut, `${la}deg ${ev}mph: caught but batter safe`).toBe(true);
        expect(o.outs, `${la}deg ${ev}mph: caught but no out recorded`).toBeGreaterThanOrEqual(1);
        if (la >= 55) hungPastFirst++;
      }
    }
    expect(caught, 'the sweep has to actually catch some').toBeGreaterThan(4);
    expect(hungPastFirst, 'and some must hang past the 4.2s leg — that is the case').toBeGreaterThan(2);
  });

  it('★ doubles off a runner caught off his bag', () => {
    // ★ READ OFF THE EVENT'S BASE, because the outcome alone cannot tell this
    // apart from its opposite. A runner who TAGS and is thrown out also makes
    // two outs and also leaves the bases empty — the gate sweep caught two
    // versions that counted him. A double-off is an out recorded at the base he
    // came FROM; a thrown-out tagger is out at the base ahead.
    let doubled = 0;
    let catches = 0;
    for (const la of [25, 30, 35, 40, 45, 50]) {
      for (const ev of [48, 54, 60, 66]) {
        for (const from of [1, 2, 3] as const) {
          const runner = getCharacter(ROSTER[12].id);
          const st = beginPlay(
            {
              launch: { exitVelocityFts: mphToFts(ev), launchAngleDeg: la, sprayDeg: -20, spinRpm: 1500, heightFt: 2.5 },
              defence: PLAN.positions,
              batter: BATTER,
              runners: [{ base: from, char: runner }],
              lookup: getCharacter,
              geo: VENUE_GEOMETRY.park,
              outs: 0,
            },
            makeRng(`dbl${la}${ev}${from}`)
          );
          let caught = false;
          let n = 0;
          while (st.phase !== 'done' && n++ < 2000) {
            stepPlay(st, 1 / 60, {});
            for (const e of st.events) {
              if (e.t === 'catch') caught = true;
              // Retired at his own bag, after the catch: he never got back.
              if (caught && e.t === 'out' && e.runner === runner.id && e.base === from) doubled++;
            }
          }
          if (caught) catches++;
        }
      }
    }
    expect(catches).toBeGreaterThan(20);
    // ★ AND IT IS ZERO TODAY, WHICH IS THE FINDING. The branch is the correct
    // rule and it is currently UNREACHABLE: the CPU running policy never commits
    // a runner off his bag on a catchable fly, so nobody is ever caught out
    // there. An earlier version of this test counted `outs >= 2` and read 2 of
    // 50 as double-offs — those were runners who TAGGED and were thrown out at
    // the next base, the opposite play.
    //
    // Pinned at zero rather than deleted, and pinned rather than left silent:
    // `isFair`, `startDive` and `BASE_COVER` were all authored and reachable by
    // nothing, and each cost a PR to find. This one is named. It becomes
    // reachable the moment `PlayInputs` lets a human send a runner, and this
    // assertion will start failing then — which is the point.
    expect(doubled, 'unreachable today — see the note; PlayInputs makes it live').toBe(0);
  });

  it('★ scores the runner from third — and that is the ARM band, not a mechanic', () => {
    // 0 of 30 kids can throw 180ft and 1 of 30 can reach 150ft, so a tag from
    // third is not a contest. Asserted AS the finding: anyone who makes this
    // fail has changed `sim.throwSpeed`, and `sim.tagUp` says what that means.
    let scored = 0;
    let caught = 0;
    for (const la of [35, 40, 45, 50]) {
      const o = fly(la, 58, [runnerAt(3)]);
      if (!o.flyCaught) continue;
      caught++;
      if (o.runs >= 1) scored++;
    }
    expect(caught).toBeGreaterThan(2);
    expect(scored, 'a deep fly with a runner on third should score him').toBe(caught);
  });

  it('holds a runner on a fly too shallow to tag', () => {
    // The other half: the tag-up is a RACE, so a short fly must not score him.
    const o = fly(28, 44, [runnerAt(3)]);
    if (!o.flyCaught) return;
    expect(o.runs).toBe(0);
  });
});

describe('★ PlayInputs is finally read', () => {
  // ★ IT EXISTED FROM PR 6 AND `stepPlay` NEVER READ IT — the parameter was
  // literally `_inputs`, defaulted and referenced nowhere in 1,300 lines. Its
  // own header called it "a typed seam so the signature does not change when
  // they land". These assert BEHAVIOUR rather than that a field is read,
  // because "wired but inert" is the exact failure this closes.
  const fly = (inputs: PlayInputs, seed = 'in') => {
    const s = beginPlay(
      {
        launch: { exitVelocityFts: 66, launchAngleDeg: 35, sprayDeg: -20, spinRpm: 1500, heightFt: 2.5 },
        defence: PLAN.positions,
        batter: BATTER,
        lookup: getCharacter,
        geo: VENUE_GEOMETRY.park,
        outs: 0,
      },
      makeRng(seed)
    );
    let n = 0;
    while (s.phase !== 'done' && n++ < 1500) stepPlay(s, 1 / 60, inputs);
    return s;
  };

  it('★ steering moves the fielder somewhere the CPU would not have gone', () => {
    const cpu = fly({});
    const cpuAt = { ...cpu.fielders[cpu.active].p };
    // Held hard away from the ball for the whole play.
    const away = fly({ pointer: { x: -120, z: 60 } });
    const awayAt = away.fielders[away.active].p;
    expect(dist(cpuAt, awayAt), 'the pointer has to actually move him').toBeGreaterThan(30);

    // ★ AND IT COSTS CATCHES, which is the point: steering is load-bearing.
    // Asserted over a sweep rather than one launch — a single fly the CPU
    // happens not to catch says nothing, and that is what the first version of
    // this assertion tripped over. `sim.fieldingInput` has the full table:
    // 16/27 for the CPU and for perfect aim, 0/27 steering perpendicular.
    let cpuCaught = 0;
    let misSteered = 0;
    for (const la of [25, 35, 45]) {
      for (const ev of [55, 62, 70]) {
        const one = (mis: boolean) => {
          const st = beginPlay(
            {
              launch: { exitVelocityFts: ev, launchAngleDeg: la, sprayDeg: -20, spinRpm: 1500, heightFt: 2.5 },
              defence: PLAN.positions,
              batter: BATTER,
              lookup: getCharacter,
              geo: VENUE_GEOMETRY.park,
              outs: 0,
            },
            makeRng(`sweep${la}${ev}`)
          );
          // ★ PERPENDICULAR TO THIS BALL, not at a fixed corner. A corner is a
          // mis-steer for most launches and an accident for one of them — the
          // first version caught 1 of 9 that way, which is a broken test rather
          // than a finding. `defense.fieldingAssist`'s own experiment is
          // perpendicular, and so is `sim.fieldingInput`'s.
          const at = { ...st.fielders[st.active].p };
          const m = Math.hypot(st.ball.v.x, st.ball.v.z) || 1;
          const perp = { x: at.x + (-st.ball.v.z / m) * 60, z: at.z + (st.ball.v.x / m) * 60 };
          const inputs: PlayInputs = mis ? { pointer: perp } : {};
          let n = 0;
          while (st.phase !== 'done' && n++ < 1500) stepPlay(st, 1 / 60, inputs);
          return st.flyCaught;
        };
        if (one(false)) cpuCaught++;
        if (one(true)) misSteered++;
      }
    }
    expect(cpuCaught, 'the CPU catches a fair share').toBeGreaterThan(3);
    // ★ NOT "catches nothing", AND THE EXCEPTION IS INSTRUCTIVE. One of these
    // nine is a shallow bloop (apex 11.6ft) that a RE-ELECTION hands to a
    // fielder already standing under it — steering the previous chaser away
    // cannot save a ball somebody else was always going to reach. That is the
    // election working, not the input failing, so the claim is that mis-steering
    // costs most of the catches rather than all of them.
    expect(misSteered, 'a deliberate mis-steer must cost most catches').toBeLessThan(
      cpuCaught / 2
    );
  });

  it.each([
    [89.21, -43.71, 37.58, -5180, 'RF'],
    [66.63, -45.69, -40.19, -4368, '3B'],
  ] as const)('chooses a reachable intercept from contact on a %s ft/s high hopper',
    (exitVelocityFts, launchAngleDeg, sprayDeg, spinRpm, position) => {
      const s = beginPlay(spec({ exitVelocityFts, launchAngleDeg, sprayDeg, spinRpm, heightFt: 2.5 }, {
        control: 'field', story: true, batter: getCharacter(position === 'RF' ? 'big_lou' : 'turbo'),
        runners: position === 'RF' ? [{ base: 1, char: getCharacter('chip') }, { base: 2, char: getCharacter('turbo') }] : [],
        defence: { moose: 'P', flash: 'LF', rocket: 'RF', dex: '3B', sprout: 'CF',
          tank: 'C', grizz: 'SS', nostrike: '2B', mimi_mash: '1B' },
      }), makeRng('high hop'));
      // These chops bounce near the catcher and only THEN rise over a glove.
      const ceiling = DEFENSE.CATCH_CENTRE_FT + reachFt();
      expect(s.trace.landAtSec).toBeLessThan(0.06);
      expect(s.trace.apexFt).toBeGreaterThan(ceiling);
      expect(s.trace.samples.find(x => x.h > ceiling)!.tSec).toBeGreaterThan(s.trace.landAtSec!);
      expect(s.fielders[s.active].position).toBe(position);
      expect(s.trace.samples.find(p => p.tSec === s.chase.sec)!.h).toBeLessThanOrEqual(ceiling);
      const wait = position === 'RF' ? 4 : 27;
      for (let i = 0; i < wait; i++) stepPlay(s, 1 / 60);
      expect(s.fielders[s.active].position).toBe(position);
      expect(s.chase.index).toBe(s.active);
      // A finger just right of the old first-base marker kept the
      // outfielder at first until all three runners were racing home.
      const pointer = { ...s.chase.point };
      if (position === 'RF') pointer.x += 4;
      for (let i = 0; i < 300 && s.heldBy === null; i++) stepPlay(s, 1 / 60, { pointer });
      expect(s.heldBy).not.toBeNull();
      expect(s.runs).toBe(0);
    });

  describe('holding a drag through the first bounce', () => {
    const start = () => beginPlay(spec({
      exitVelocityFts: 65, launchAngleDeg: 35, sprayDeg: -20, spinRpm: 1500, heightFt: 2.5,
    }, { control: 'field', batter: getCharacter('turbo') }), makeRng('drag'));
    const tick = 1 / 60;

    it.each([0, 1])('follows the rolling ball from a landing-marker drag %i ft off centre', dx => {
      const s = start();
      const { x, z } = s.trace.landing!;
      let pickup = 0;
      for (let i = 0; i < 1501 && s.phase === 'live'; i++) {
        // A network update can deliver fresh coordinates for the same hold.
        stepPlay(s, tick, i < 6 ? {} : { pointer: { x: x + dx, z } });
        if (!pickup && s.heldBy !== null) pickup = s.elapsedSec;
      }
      expect(pickup).toBeGreaterThan(s.landedAtSec!);
      expect(pickup).toBeLessThan(9);
      expect(s.runs).toBe(0);
      expect(s.phase).toBe('done');
      expect(s.elapsedSec).toBeLessThan(PLAY.MAX_PLAY_SEC);
    });

    it('respects a new direction and restores the chase on release', () => {
      const s = start();
      const marker = { ...s.trace.landing! };
      for (let i = 0; i < 185; i++) stepPlay(s, tick, { pointer: marker });
      const away = { x: 80, z: 100 };
      const f = s.fielders[s.active];
      const gap = dist(f.p, away);
      for (let i = 0; i < 30; i++) stepPlay(s, tick, { pointer: away });
      expect(dist(f.p, away)).toBeLessThan(gap);
      for (let i = 0; i < 600 && s.heldBy === null; i++) stepPlay(s, tick);
      expect(s.heldBy).not.toBeNull();
    });

    it.each([[80, -40], [65, 0]])('recovers a missed %i° pop-up without running to the play clock', (launchAngleDeg, sprayDeg) => {
      const s = beginPlay(spec({
        exitVelocityFts: 120, launchAngleDeg, sprayDeg, spinRpm: 1800, heightFt: 2.5,
      }, {
        control: 'field', outs: 1, batter: getCharacter('tank'),
        runners: [
          { base: 1, char: getCharacter('moose') },
          { base: 2, char: getCharacter('grizz') },
          { base: 3, char: getCharacter('dex') },
        ],
      }), makeRng('hold'));
      let stopped: number | undefined;
      let resumed: number | undefined;
      let pickup: number | undefined;
      const bag = basePos(3);
      for (let i = 0; i < 1501 && s.phase === 'live'; i++) {
        // A held finger can jitter at every tick. Lift on possession.
        stepPlay(s, tick, pickup ? {} : { pointer: { x: bag.x + i % 3, z: bag.z } });
        if (s.ballPhase === 'atRest') stopped ??= s.elapsedSec;
        if (s.drag?.expired) resumed ??= s.elapsedSec;
        if (s.heldBy !== null) pickup ??= s.elapsedSec;
      }
      expect(s.flyCaught).toBe(false);
      expect(s.runs).toBeGreaterThan(0);
      expect(resumed! - stopped!).toBeCloseTo(PLAY.DRAG_REST_SEC, 1);
      expect(pickup).toBeGreaterThan(resumed!);
      expect(s.phase).toBe('done');
      expect(s.elapsedSec).toBeLessThan(PLAY.MAX_PLAY_SEC);
      if (launchAngleDeg === 65) {
        expect(s.throw).not.toBeNull();
        expect(s.runs).toBe(4);
        expect(s.events.map(e => e.t)).toContain('score');
      }
    });

    it('a lift and new drag can steer again after a stationary ball restarts the chase', () => {
      const s = start();
      const pointer = { x: 80, z: 100 };
      for (let i = 0; i < 900 && !s.drag?.expired; i++) stepPlay(s, tick, { pointer });
      expect(s.drag?.expired).toBe(true);
      stepPlay(s, tick);
      expect(s.drag).toBeUndefined();
      stepPlay(s, tick, { pointer });
      expect(s.drag).toMatchObject(pointer);
      expect(s.drag?.expired).toBeFalsy();
    });

    it('ends at the last score even if a deliberate wrong-way drag leaves the ball loose', () => {
      const s = start();
      for (let i = 0; i < 1501 && !s.runs; i++) stepPlay(s, tick, { pointer: { x: 80, z: 100 } });
      expect(s.runs).toBe(1);
      expect(s.heldBy).toBeNull();
      expect(s.homeRun).toBe(false);
      expect(s.events.map(e => e.t)).toContain('score');
      expect(s.phase).toBe('done');
      expect(s.elapsedSec).toBeLessThan(PLAY.MAX_PLAY_SEC);
    });
  });

  it('★ a human dive fires where the CPU declines', () => {
    // The CPU dives only when the gap is OPENING; a player may dive whenever
    // the ball is inside the diving envelope, because that gate is its
    // judgement and a player is allowed a worse one.
    let cpuDives = 0;
    let humanDives = 0;
    for (const seed of ['d1', 'd2', 'd3', 'd4']) {
      for (const ev of [58, 66]) {
        const mk = (inputs: PlayInputs) => {
          const s = beginPlay(
            {
              launch: { exitVelocityFts: ev, launchAngleDeg: 12, sprayDeg: -18, spinRpm: 900, heightFt: 2.5 },
              defence: PLAN.positions,
              batter: BATTER,
              lookup: getCharacter,
              geo: VENUE_GEOMETRY.park,
              outs: 0,
            },
            makeRng(seed + ev)
          );
          let n = 0;
          let dives = 0;
          while (s.phase !== 'done' && n++ < 1500) {
            stepPlay(s, 1 / 60, inputs);
            for (const e of s.events) if (e.t === 'dive') dives++;
          }
          return dives;
        };
        cpuDives += mk({});
        humanDives += mk({ dive: true });
      }
    }
    expect(humanDives, 'a held dive input must dive more than the CPU chooses to').toBeGreaterThan(
      cpuDives
    );
  });

  it('★ a thrown-to base is the one the ball goes to', () => {
    // And out of range still means out of range — a player cannot will a ball
    // across the diamond, so the relay stays a consequence of the arm.
    const s = beginPlay(
      {
        launch: { exitVelocityFts: 52, launchAngleDeg: 6, sprayDeg: -15, spinRpm: 800, heightFt: 2.5 },
        defence: PLAN.positions,
        batter: BATTER,
        lookup: getCharacter,
        geo: VENUE_GEOMETRY.park,
        outs: 0,
      },
      makeRng('throw')
    );
    let n = 0;
    const thrown: number[] = [];
    while (s.phase !== 'done' && n++ < 1500) {
      // Ask for third on every tick; only the carrier can act on it.
      stepPlay(s, 1 / 60, { throwTo: { base: 3 } });
      for (const e of s.events) if (e.t === 'throw') thrown.push(e.toBase);
    }
    expect(thrown.length, 'somebody threw').toBeGreaterThan(0);
    expect(thrown.every((b) => b === 3), `threw to ${thrown.join(',')} — not the asked-for bag`).toBe(
      true
    );
  });

  it('the CPU still plays a whole game when nothing is asked of it', () => {
    // The compatibility claim, in one line: `{}` is the old behaviour.
    const a = fly({}, 'compat');
    const b = fly({}, 'compat');
    expect(a.outs).toBe(b.outs);
    expect(a.flyCaught).toBe(b.flyCaught);
  });
});

describe('★ the runner verbs: a person may send, and may hold', () => {
  // ★ `sendRunner`/`holdRunner` WERE DECLARED IN PR 6 AND READ BY NOTHING until
  // PR 16 — the fifth instance of the pattern after `isFair`, `startDive`,
  // `bridge.ts` and `PlayInputs` itself. So these gates assert BEHAVIOUR (a
  // runner who moves when the CPU would not have moved him), never that a field
  // is referenced: "wired but inert" is the failure mode this shape exists for.

  // ★ A CATCHABLE FLY IS THE ONLY PLACE THE CPU RELIABLY HOLDS, and finding that
  // took a sweep. On a grounder it sends EVERY runner from every base at every
  // speed — forced or `worthTaking` — so a send changes nothing and the first
  // version of this test asserted `3 > 3`. The verb only has teeth where the CPU
  // would have declined, which is a fly still in the air: he must tag.
  const SHALLOW_FLY: LaunchSpec = {
    exitVelocityFts: 62,
    launchAngleDeg: 35,
    sprayDeg: -15,
    spinRpm: 1500,
    heightFt: 2.5,
  };

  /** One play with a runner aboard, and whatever the player asked for. */
  function withRunner(
    inputs: PlayInputs,
    base: 1 | 2 | 3 = 2,
    l: LaunchSpec = SHALLOW_FLY,
    seed = 'send'
  ) {
    const runner = ROSTER.find((c) => c.stats.speed === 5) ?? ROSTER[0];
    const sp = spec(l, { runners: [{ base, char: runner }] });
    const s = beginPlay(sp, makeRng(seed));
    const me = s.runners.find((r) => r.charId === runner.id)!;
    let n = 0;
    const reached: number[] = [];
    const startedAt = me.from;
    let everLeftBag = false;
    while (s.phase === 'live' && n++ < Math.ceil(PLAY.MAX_PLAY_SEC / TICK) + 8) {
      stepPlay(s, TICK, inputs);
      reached.push(me.to);
      if (me.from !== startedAt || me.alongFt > 0) everLeftBag = true;
    }
    return { s, me, outcome: finishPlay(s), maxTo: Math.max(...reached), everLeftBag };
  }

  it('★ sends a runner the CPU would have held', () => {
    // The whole point of the verb: `worthTaking` declines a race it projects to
    // lose, and a person is allowed to gamble. If the send were inert these two
    // would be identical.
    const held = withRunner({});
    const sent = withRunner({ sendRunner: held.me.charId });
    expect(sent.maxTo).toBeGreaterThan(held.maxTo);
  });

  it('★ holds a runner the CPU would have sent, and he never leaves the bag', () => {
    // The mirror, so it needs the mirror situation: a grounder, where the CPU
    // sends him off second on `worthTaking`. A hold must override that.
    //
    // ★ AND IT HAS TO ASSERT HE NEVER LEFT, not just where he ended up. The
    // first version compared the furthest base reached, and the gate sweep
    // showed it passing with the hold DELETED: without it he is sent and then
    // turned back by `reverseLeg` in the same tick, so the sampled `to` never
    // sees the base he was sent to. Two different behaviours, one number. A
    // held runner should not move at all — being turned back costs him his
    // speed and his position, which is a strictly worse outcome.
    const free = withRunner({}, 2, GROUNDER(-22));
    const held = withRunner({ holdRunner: free.me.charId }, 2, GROUNDER(-22));
    expect(held.maxTo).toBeLessThan(free.maxTo);
    expect(held.everLeftBag, 'a held runner must never start a leg at all').toBe(false);
    expect(held.me.done, 'and holding him keeps him alive').not.toBe('out');
  });

  it('★ cannot hold a FORCED runner, because the bag is not his to keep', () => {
    // The batter is coming. `isForced` is the rule, and a player does not get to
    // suspend it — v1 draws the same line.
    const runner = ROSTER.find((c) => c.stats.speed === 5) ?? ROSTER[0];
    const sp = spec(GROUNDER(-22), { runners: [{ base: 1, char: runner }] });
    const s = beginPlay(sp, makeRng('forced'));
    const me = s.runners.find((r) => r.charId === runner.id)!;
    let n = 0;
    while (s.phase === 'live' && n++ < Math.ceil(PLAY.MAX_PLAY_SEC / TICK) + 8) {
      stepPlay(s, TICK, { holdRunner: runner.id });
    }
    expect(me.to, 'a forced runner leaves first regardless').toBeGreaterThan(1);
  });

  it('never lets a send put two runners on one bag', () => {
    // `send` keeps the occupancy guard, because that guard is about TRAFFIC
    // rather than judgement — and two runners on one base does not read as a
    // baserunning bug, it reads as a runner VANISHING out of `baseIds`.
    //
    // ★ NOT THE GUARD, AND THE SWEEP SAID SO. Deleting `baseIsOpen` from `send`
    // is caught by the ACCOUNTING sweep ("never leaves a runner at the plate, or
    // on base 4, or nowhere"), which is the test built for this invariant and
    // sweeps every venue and spray to find it. This one only covers the case a
    // human send can reach, and it did not fire on that mutation. Kept because
    // it is the cheap direct check, labelled so nobody mistakes it for the line
    // being held.
    const a = ROSTER[3];
    const b = ROSTER[4];
    const sp = spec(GROUNDER(-22), {
      runners: [
        { base: 1, char: a },
        { base: 2, char: b },
      ],
    });
    const s = beginPlay(sp, makeRng('traffic'));
    let n = 0;
    while (s.phase === 'live' && n++ < Math.ceil(PLAY.MAX_PLAY_SEC / TICK) + 8) {
      // Ask for BOTH to be sent every tick — the worst case for the guard.
      stepPlay(s, TICK, { sendRunner: n % 2 ? a.id : b.id });
      // ★ THE INVARIANT IS "TWO KIDS STANDING ON ONE BAG", NOT "two kids aiming
      // at one bag", and getting that wrong made this test fail on the most
      // ordinary state in baseball: at tick 1 the batter is running to first
      // while the forced runner is still standing on it. That is legal and
      // transient — he is leaving. Two runners SETTLED on the same base is the
      // thing that cannot happen, because `finishPlay` writes one `baseIds`
      // entry and the fold is handed back fewer runners than it sent.
      //
      // Home is excluded for `baseIsOpen`'s own stated reason: it takes everybody.
      const parked = s.runners
        .filter((r) => r.done === null && r.to === r.from && r.from < 4)
        .map((r) => r.from);
      expect(new Set(parked).size, 'two runners standing on one bag').toBe(parked.length);
    }
    const out = finishPlay(s);
    const onBase = out.baseIds.filter(Boolean);
    expect(new Set(onBase).size).toBe(onBase.length);
  });

  it('★ turns a moving runner back, and it costs him his speed', () => {
    // `reverseLeg` owns v1's two `defense.fielderSpeed.exposed` bugs: it refuses
    // `from <= 0`, so a batter-runner can never be turned toward the plate.
    const runner = ROSTER.find((c) => c.stats.speed === 5) ?? ROSTER[0];
    const sp = spec(GAP, { runners: [{ base: 1, char: runner }] });
    const s = beginPlay(sp, makeRng('turn'));
    const me = s.runners.find((r) => r.charId === runner.id)!;
    let turned = false;
    let n = 0;
    while (s.phase === 'live' && n++ < Math.ceil(PLAY.MAX_PLAY_SEC / TICK) + 8) {
      const moving = !turned && me.to > me.from && me.from >= 1;
      stepPlay(s, TICK, moving ? { holdRunner: runner.id } : {});
      if (moving && me.to < me.from) turned = true;
      expect(me.from, 'never turned toward the plate').toBeGreaterThanOrEqual(0);
    }
    // He must never end up at base 4 having not scored, or at a negative bag.
    expect(me.from).toBeGreaterThanOrEqual(0);
    expect(me.from).toBeLessThanOrEqual(4);
  });

  it('the batter-runner is never turned back by a hold', () => {
    // `from === 0` is refused inside `reverseLeg`, and the CPU rundown rule
    // skips forced runners. A hold aimed at the batter must be a no-op.
    const { s, outcome } = (() => {
      const sp = spec(GROUNDER(-22));
      const st = beginPlay(sp, makeRng('batter'));
      let n = 0;
      while (st.phase === 'live' && n++ < Math.ceil(PLAY.MAX_PLAY_SEC / TICK) + 8) {
        stepPlay(st, TICK, { holdRunner: BATTER.id });
      }
      return { s: st, outcome: finishPlay(st) };
    })();
    const batter = s.runners.find((r) => r.charId === s.batterId)!;
    expect(batter.from).toBeGreaterThanOrEqual(0);
    expect(outcome.baseIds.filter(Boolean).length + (outcome.batterOut ? 1 : 0)).toBeGreaterThan(0);
  });
});

it('leaves a bounded chance to run after a deep pickup on the human side', () => {
  const s = beginPlay(spec(GAP), makeRng('deep pickup'));
  s.humanRunning = true;
  const r = s.runners[0];
  r.from = r.to = 1;
  r.hold = true;
  s.heldBy = s.active;
  s.heldAtSec = s.elapsedSec;
  s.fielders[s.active].p = { x: 0, z: 155 };
  stepPlay(s, TICK);
  expect(s.phase).toBe('live');
  stepPlay(s, TICK, { sendRunner: r.charId });
  expect(r.to).toBe(2);
});

describe('playtest replays on the diamond', () => {
  const sprout = getCharacter('sprout');
  const high: LaunchSpec = { exitVelocityFts: 75, launchAngleDeg: 75, sprayDeg: -5, spinRpm: 1600, heightFt: 2.5 };

  it.each([false, true])('relays a home tap from deep right on the normal release beat (runner settles mid-relay: %s)', settles => {
    const s = beginPlay(spec(GROUNDER(20), { control: 'field' }), makeRng('right to home'));
    const rf = s.fielders.findIndex(f => f.position === 'RF');
    const cut = s.fielders.findIndex(f => f.position === '2B');
    s.heldBy = s.active = rf;
    s.heldAtSec = 0;
    s.ballPhase = 'atRest';
    s.landedAtSec = 0;
    s.fielders[rf].hasBall = true;
    s.fielders[rf].p = { x: 49, z: 132 };
    s.fielders[rf].arm = 3;
    s.fielders[cut].p = { x: 18, z: 82 };
    s.fielders[cut].arm = 10;
    const batter = s.runners[0];
    if (settles) {
      // The tap targets an empty bag. Nobody is racing home, so a safe
      // call at first cannot cancel the final leg of the chosen relay.
      batter.speedFts = batter.topFts;
      batter.alongFt = batter.legFt - 0.7 * batter.topFts;
      batter.hold = true;
    }
    for (let i = 0; i < 60 && !s.throw; i++) stepPlay(s, TICK, i === 2 ? { throwTo: { base: 4 } } : {});
    expect(s.throw?.target.kind).toBe('fielder');
    expect(s.throw?.relayBase).toBe(4);
    expect(s.throw!.releasedAtSec).toBeLessThanOrEqual(DEFENSE.RELEASE_SEC + TICK);
    for (let i = 0; i < 400 && s.throw?.target.kind !== 'base'; i++) stepPlay(s, TICK);
    if (settles) expect(batter).toMatchObject({ from: 1, to: 1, done: null });
    expect(s.throw?.target).toEqual({ kind: 'base', base: 4 });
    for (let i = 0; i < 600 && s.phase === 'live'; i++) stepPlay(s, TICK);
    expect(s.phase).toBe('done');
    expect(s.elapsedSec).toBeLessThan(PLAY.MAX_PLAY_SEC);
  });

  it.each([0.2, 0.9])('drops HOME when the runner scores %s seconds into the relay', seconds => {
    const s = beginPlay(spec(GROUNDER(20), {
      control: 'field', outs: 2, runners: [{ base: 3, char: sprout }],
    }), makeRng('late relay'));
    const rf = s.fielders.findIndex(f => f.position === 'RF');
    const cut = s.fielders.findIndex(f => f.position === '2B');
    s.heldBy = s.active = rf;
    s.heldAtSec = 0;
    s.ballPhase = 'atRest';
    s.landedAtSec = 0;
    s.fielders[rf].hasBall = true;
    s.fielders[rf].p = { x: 49, z: 132 };
    s.fielders[rf].arm = 3;
    s.fielders[cut].p = { x: 18, z: 82 };
    s.fielders[cut].arm = 10;
    const lead = s.runners[0];
    startLeg(lead, 4);
    lead.speedFts = lead.topFts;
    lead.alongFt = lead.legFt - seconds * lead.topFts;
    stepPlay(s, TICK, { throwTo: { base: 4 } });
    expect(manualRoute(s)?.base).toBe(4);
    for (let i = 0; i < 300 && lead.done === null; i++) stepPlay(s, TICK);
    expect(lead.done).toBe('scored');
    // The run is provisional. The batter can still make a third force out.
    expect(s.runs).toBe(0);
    if (seconds > DEFENSE.RELEASE_SEC) {
      expect(s.throw?.target.kind).toBe('fielder');
      for (let i = 0; i < 300 && s.throw; i++) stepPlay(s, TICK);
      expect(s.heldBy).toBe(cut);
      expect(s.active).toBe(cut);
      expect(s.outs).toBe(0);
    }
    expect(s.queuedThrow).toBeUndefined();
    expect(manualRoute(s)?.base).toBe(1);
    for (let i = 0; i < 600 && s.phase === 'live'; i++) stepPlay(s, TICK);
    expect(finishPlay(s)).toMatchObject({ outs: 1, batterOut: true, runs: 0 });
  });

  it('starts the relay to second on time even when the first cutoff also lacks range', () => {
    const s = beginPlay(spec(GROUNDER(20), { control: 'field' }), makeRng('deep right'));
    const rf = s.fielders.findIndex(f => f.position === 'RF');
    const cf = s.fielders.findIndex(f => f.position === 'CF');
    s.heldBy = s.active = rf;
    s.heldAtSec = 0;
    s.ballPhase = 'atRest';
    s.landedAtSec = 0;
    s.fielders[rf].hasBall = true;
    s.fielders[rf].p = { x: 71, z: 163 };
    s.fielders[rf].arm = s.fielders[cf].arm = 3;
    for (let i = 0; i < 60 && !s.throw; i++) stepPlay(s, TICK, i === 2 ? { throwTo: { base: 2 } } : {});
    expect(s.throw?.target).toMatchObject({ kind: 'fielder', idx: cf });
    expect(s.throw?.relayBase).toBe(2);
    expect(s.throw!.releasedAtSec).toBeLessThanOrEqual(DEFENSE.RELEASE_SEC + TICK);
  });

  it('throws to first on a tap when the bag is covered and reachable', () => {
    const s = beginPlay(spec(GROUNDER(-10, 52), { control: 'field' }), makeRng('direct first'));
    for (let n = 0; n < 600 && s.heldBy === null; n++) stepPlay(s, TICK);
    stepPlay(s, TICK, { throwTo: { base: 1 } });
    expect(s.queuedThrow).toBe(1);
    for (let n = 0; n < 120 && !s.throw; n++) stepPlay(s, TICK);
    expect(s.throw?.target).toEqual({ kind: 'base', base: 1 });
  });

  it('honors first until the runner reaches it while the left fielder is out of range', () => {
    const s = beginPlay(spec(GROUNDER(-30), {
      control: 'field', runners: [{ base: 2, char: sprout }],
    }), makeRng('deep left'));
    const lf = s.fielders.findIndex(f => f.position === 'LF');
    s.heldBy = s.active = lf;
    s.heldAtSec = 0;
    s.ballPhase = 'atRest';
    s.landedAtSec = 0;
    s.fielders[lf].hasBall = true;
    s.fielders[lf].p = { x: -102, z: 137 };
    s.fielders[lf].arm = 1;
    startLeg(s.runners[0], 3);
    const batter = s.runners[1];
    batter.speedFts = batter.topFts;
    batter.alongFt = batter.legFt - 0.2 * batter.topFts;
    batter.hold = true;
    stepPlay(s, TICK, { throwTo: { base: 1 } });
    expect(s.queuedThrow).toBe(1);
    expect(manualRoute(s)).toMatchObject({ base: 1, carry: true, outOfRange: true });
    for (let i = 0; i < 60 && s.queuedThrow; i++) stepPlay(s, TICK);
    expect(s.events).toContainEqual({ t: 'safe', runner: batter.charId, base: 1 });
    expect(s.queuedThrow).toBeUndefined();
    expect(manualRoute(s)?.base).toBe(3);
  });

  it('carries a short pickup to an uncovered first instead of throwing it away and recovering it', () => {
    const s = beginPlay(spec(GROUNDER(40), { control: 'field' }), makeRng('take it yourself'));
    const idx = s.fielders.findIndex(f => f.position === '1B');
    s.heldBy = s.active = idx;
    s.heldAtSec = 0;
    s.ballPhase = 'atRest';
    s.landedAtSec = 0;
    s.fielders[idx].hasBall = true;
    s.fielders[idx].p = { x: basePos(1).x - 9, z: basePos(1).z };
    for (let i = 0; i < 400 && s.phase === 'live'; i++) {
      stepPlay(s, TICK, i === 2 ? { throwTo: { base: 1 } } : {});
      expect(s.throw).toBeNull();
    }
    expect(s.outs).toBe(1);
    expect(s.queuedThrow).toBeUndefined();
  });

  it('gives the player an infielder who can reach a hard grounder up the third-base line', () => {
    const s = beginPlay(spec(GROUNDER(-40, 74), { control: 'field' }), makeRng('hot corner'));
    expect(s.fielders[s.active].position).toBe('3B');
    expect(s.chase.index).toBe(s.active);
    expect(s.chase.point.z).toBeGreaterThan(s.trace.landing!.z);
  });

  it('keeps a runner at second after a long chase when a cutoff beats them to third', () => {
    const s = beginPlay(spec(GROUNDER(0), { control: 'run', runners: [{ base: 2, char: sprout }] }), makeRng('stay at second'));
    s.elapsedSec = PLAY.RUNNER_PATIENCE_SEC + 1;
    s.landedAtSec = 0;
    s.lastReadSec = s.elapsedSec;
    s.ballPhase = 'rolling';
    s.chase.point = { x: 0, z: 42 };
    s.fielders[s.active].p = { x: 0, z: 45 };
    s.trace.settle = { x: 0, z: 190 };
    stepPlay(s, TICK);
    expect(s.runners[0].to).toBe(2);
    expect(extraBaseRisk(s, 3)).toEqual({ base: 3, risky: true });
    stepPlay(s, TICK, { sendRunner: sprout.id });
    expect(s.runners[0].to).toBe(3);
  });

  it('does not send a player home on patience alone when a nearby pickup wins the race', () => {
    const s = beginPlay(spec(GROUNDER(0), { control: 'run', runners: [{ base: 3, char: sprout }] }), makeRng('no gamble'));
    s.elapsedSec = PLAY.RUNNER_PATIENCE_SEC + 1;
    s.landedAtSec = 0;
    s.lastReadSec = s.elapsedSec;
    s.ballPhase = 'rolling';
    s.chase.point = { x: 0, z: 42 };
    s.fielders[s.active].p = { x: 0, z: 45 };
    s.trace.settle = { x: 0, z: 190 };
    stepPlay(s, TICK);
    expect(s.runners[0].to).toBe(3);
    stepPlay(s, TICK, { sendRunner: sprout.id });
    expect(s.runners[0].to).toBe(4);
  });

  it.each([0, 1, 2])('gets forced runners moving on a fly with two away (%i out)', outs => {
    const s = beginPlay(spec(high, { control: 'run', outs, runners: [{ base: 1, char: sprout }] }), makeRng('two away'));
    for (let i = 0; i < 90; i++) stepPlay(s, TICK);
    expect(s.landedAtSec).toBeNull();
    expect(s.runners[0].to).toBe(outs === 2 ? 2 : 1);
    expect(s.runners[1].alongFt).toBeGreaterThan(0);
  });

  it.each(['air', 'drop2'])('waits for a catch or drop before confirming a run (%s)', seed => {
    const s = beginPlay(spec(high, { batter: getCharacter('chip'), runners: [{ base: 3, char: sprout }], outs: 2 }), makeRng(seed));
    const events: PlayState['events'] = [];
    let beatCatch = false;
    for (let n = 0; n < 2200 && s.phase === 'live'; n++) {
      stepPlay(s, TICK, n === 36 ? { sendRunner: sprout.id } : {});
      events.push(...s.events);
      const r = s.runners[0];
      if (r.to === 4 && r.alongFt === r.legFt && s.landedAtSec === null) {
        beatCatch = true;
        expect(s.runs).toBe(0);
      }
    }
    expect(beatCatch).toBe(true);
    expect(s.phase).toBe('done');
    const o = finishPlay(s);
    if (seed === 'air') {
      expect(o).toMatchObject({ batterOut: true, flyCaught: true, runs: 0, outs: 1 });
      expect(kinds(events)).not.toContain('score');
    } else {
      expect(kinds(events)).toContain('error');
      expect(o).toMatchObject({ flyCaught: false, runs: 1 });
      expect(events.filter(e => e.t === 'score')).toEqual([{ t: 'score', runner: sprout.id }]);
      expect(kinds(events).indexOf('score')).toBeGreaterThan(kinds(events).indexOf('error'));
    }
  });

  it.each([1, 2])('checks for a force at first before scoring on a grounder with %i outs', outs => {
    const s = beginPlay(spec({ ...GROUNDER(-42, 48), spinRpm: 800 }, {
      batter: getCharacter('tank'), runners: [{ base: 3, char: sprout }], outs,
    }), makeRng('force'));
    const events: PlayState['events'] = [];
    let pending = false;
    for (let n = 0; n < 1500 && s.phase === 'live'; n++) {
      stepPlay(s, 1 / 60, n === 2 ? { sendRunner: sprout.id } : {});
      events.push(...s.events);
      if (s.pendingRuns?.includes(sprout.id)) {
        pending = true;
        expect(s.runs).toBe(0);
      }
    }
    expect(pending).toBe(true);
    expect(events).toContainEqual({ t: 'out', runner: 'tank', base: 1 });
    expect(events.filter(e => e.t === 'score')).toHaveLength(outs === 2 ? 0 : 1);
    expect(finishPlay(s).runs).toBe(outs === 2 ? 0 : 1);
  });

  it('keeps the force at second after a faster batter reaches first', () => {
    const s = beginPlay(spec({ ...GROUNDER(-35, 40), spinRpm: 800 }, {
      batter: sprout, outs: 2,
      runners: [{ base: 1, char: getCharacter('tank') }, { base: 3, char: getCharacter('chip') }],
    }), makeRng('force2'));
    const events: PlayState['events'] = [];
    let pendingAfterFirst = false;
    for (let i = 0; i < 600 && s.phase === 'live'; i++) {
      stepPlay(s, 1 / 60, i === 1 ? { sendRunner: 'chip' } : {});
      events.push(...s.events);
      if (s.pendingRuns?.includes('chip') && s.runners.some(r => r.charId === sprout.id && r.from === 1)) {
        pendingAfterFirst = true;
      }
    }
    expect(pendingAfterFirst).toBe(true);
    expect(events).toContainEqual({ t: 'out', runner: 'tank', base: 2 });
    expect(kinds(events)).not.toContain('score');
    expect(finishPlay(s)).toMatchObject({
      runs: 0, outs: 1, batterOut: false,
      retirements: [{ runner: 'tank', base: 2, forced: true }],
    });
  });

  it.each([-15, -10, 0, 10, 15])('remembers a single early base tap through the transfer at spray %i', sprayDeg => {
    for (const tick of [1, 26, 27]) {
      const s = beginPlay(spec({ ...GROUNDER(sprayDeg, 52), launchAngleDeg: 6, spinRpm: 800 }), makeRng('throw'));
      for (let n = 0; n < 600 && s.heldBy === null; n++) stepPlay(s, 1 / 60);
      expect(plannedThrow(s)?.target).toMatchObject({ kind: 'base', base: 1 });
      for (let i = 1; i <= 40 && !s.throw; i++) {
        stepPlay(s, 1 / 60, i === tick ? { throwTo: { base: 3 } } : {});
        if (i >= tick && !s.throw) {
          expect(s.queuedThrow).toBe(3);
          expect(plannedThrow(s)?.target).toMatchObject({ kind: 'base', base: 3 });
        }
      }
      expect(s.throw?.target).toMatchObject({ kind: 'base', base: 3 });
      expect(s.queuedThrow).toBeUndefined();
    }
  });

  it('shows the requested target, then attributes only the deliberate wrong-base throw to Roya', () => {
    const { rocket, ...others } = PLAN.positions;
    for (const story of [false, true]) {
      const s = beginPlay(spec({ ...GROUNDER(-10, 52), launchAngleDeg: 6, spinRpm: 800 }, {
        story, batter: sprout, defence: { ...others, moose: rocket },
      }), makeRng('aim6'));
      for (let n = 0; s.heldBy === null && n < 600; n++) stepPlay(s, 1 / 60);
      stepPlay(s, 1 / 60, { throwTo: { base: 3 } });
      expect(plannedThrow(s)?.target).toEqual({ kind: 'base', base: 3 });
      const events: PlayState['events'] = [];
      for (let n = 0; n < 600 && s.phase === 'live'; n++) {
        stepPlay(s, 1 / 60);
        events.push(...s.events);
      }
      expect(events.filter(e => e.t === 'throw')).toEqual([{ t: 'throw', fielder: 'moose', toBase: story ? 4 : 3 }]);
      expect(events.filter(e => e.t === 'stray')).toEqual(story ? [{ t: 'stray', fielder: 'moose', toBase: 4 }] : []);
      expect(s.phase).toBe('done');
      expect(s.elapsedSec).toBeLessThan(PLAY.MAX_PLAY_SEC);
    }
  });

  it('remembers one quick change of mind without stuttering back and forth', () => {
    const s = beginPlay(spec(high, { batter: getCharacter('chip'), runners: [{ base: 2, char: sprout }] }), makeRng('air'));
    const r = s.runners[0];
    stepPlay(s, TICK, { sendRunner: sprout.id });
    for (let i = 0; i < 120; i++) stepPlay(s, TICK);
    expect(r.to).toBe(3);
    stepPlay(s, TICK, { holdRunner: sprout.id });
    expect(r.to).toBe(2);
    stepPlay(s, TICK, { sendRunner: sprout.id });
    expect(r.to).toBe(2);
    for (let i = 0; i < 90; i++) stepPlay(s, TICK);
    expect(r.to).toBe(3);
    for (let i = 0; i < 1500 && s.phase === 'live'; i++) stepPlay(s, TICK);
    expect(s.phase).toBe('done');
    expect(s.elapsedSec).toBeLessThan(PLAY.MAX_PLAY_SEC);
  });

  it('takes the force instead of throwing back to the bag already underfoot', () => {
    const s = beginPlay(spec(GROUNDER(-10)), makeRng('touch'));
    s.heldBy = s.active;
    s.heldAtSec = -DEFENSE.RELEASE_SEC;
    s.fielders[s.active].p = { ...basePos(1) };
    stepPlay(s, TICK, { throwTo: { base: 1 } });
    expect(kinds(s.events)).not.toContain('throw');
    expect(s.phase).toBe('done');
    expect(finishPlay(s).batterOut).toBe(true);
  });

  it.each([-20, -25, 0])('queues second while en route to first and lets the runner stop on first at spray %i', spray => {
    for (const cancel of [false, true]) {
      const ground = spray === -20 ? GROUNDER(-20, 40) : spray === -25 ? GROUNDER(-25, 75) : GROUNDER(0, 80);
      const s = beginPlay(spec(ground), makeRng('queue'));
      let rounded = false;
      for (let n = 0; n < 1500 && s.phase === 'live'; n++) {
        stepPlay(s, 1 / 60, n === 36 ? { queueRunner: BATTER.id } : cancel && n === 75 ? { holdRunner: BATTER.id } : {});
        if (n === 36) expect(s.runners[0].queued).toBe(true);
        if (s.runners[0].to === 2) rounded = true;
      }
      expect(rounded).toBe(!cancel);
      expect(s.runners[0].queued).toBeFalsy();
      if (cancel) expect(finishPlay(s).baseIds[0]).toBe(BATTER.id);
    }
  });

  it('refuses an occupied route and clears queued instructions on a catch', () => {
    const traffic = beginPlay(spec(GROUNDER(-20), { runners: [{ base: 2, char: sprout }] }), makeRng('traffic'));
    stepPlay(traffic, TICK, { queueRunner: BATTER.id });
    expect(traffic.runners.find(r => r.charId === BATTER.id)!.queued).toBeFalsy();

    const s = beginPlay(spec(high, { batter: getCharacter('chip'), outs: 2 }), makeRng('air'));
    stepPlay(s, TICK, { queueRunner: s.batterId });
    expect(s.runners[0].queued).toBe(true);
    for (let n = 0; n < 2200 && s.phase === 'live'; n++) stepPlay(s, TICK);
    expect(s.flyCaught).toBe(true);
    expect(s.runners[0].queued).toBeFalsy();
    expect(s.runners[0].done).toBe('out');
  });

  it('allows time after a shallow outfield pickup without delaying an infielder', () => {
    for (const position of ['CF', 'SS'] as const) {
      const s = beginPlay(spec(GAP), makeRng('shallow'));
      s.humanRunning = true;
      const r = s.runners[0];
      r.from = r.to = 1;
      r.hold = true;
      s.heldBy = s.active = s.fielders.findIndex(f => f.position === position);
      s.heldAtSec = s.elapsedSec;
      s.fielders[s.active].p = { x: 0, z: 78 };
      stepPlay(s, TICK);
      expect(s.phase).toBe(position === 'CF' ? 'live' : 'done');
      while (s.phase === 'live' && s.elapsedSec < PLAY.OUTFIELD_DECISION_SEC + TICK) stepPlay(s, TICK);
      expect(s.phase).toBe('done');
    }
  });
});
