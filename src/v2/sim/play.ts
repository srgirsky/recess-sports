// ---------------------------------------------------------------------------
// The play reducer. PURE.
//
// A batted ball, nine kids with gloves and up to four runners, stepped to an
// outcome. This is the file that turns PR 5's parts into a defence: until now
// nothing set `FielderState.hasBall`, `DEFENSE.RELEASE_SEC` was consumed only by
// tests, `BASE_COVER` was read by nothing at all, and the only thing that put a
// chase next to a runner was a test-only harness that declared its own bias.
//
// ★ WHAT IS NOT HERE IS NOW ONE LINE. Runner sends, which belong with the plate
// verbs and the offence half. Everything else has landed.
//
// ★ AND THERE IS NO THROW METER, BECAUSE THERE IS NO POWER. This paragraph used
// to promise one. `release` computes flight from `throwFlightSec(from, to,
// carrier.arm)` and the arm is a MEASURED quantity (`sim.throwSpeed`), not a
// dial a player charges — v1 needed a meter because its throws were arbitrary.
// The human verb is choosing the bag, and out of range still means out of range,
// so the relay stays a consequence of an arm rather than a mechanic.
//
// ★ NOR IS THERE A FIELDING ASSIST, and that was measured rather than assumed.
// `sim.fieldingInput` ran v1's own experiment here: a deliberate perpendicular
// mis-steer catches 0 of 27 and finishes a median 72.5ft adrift, where v1's flat
// magnet caught it anyway. Steering is the whole job — and perfect aim fields
// exactly as well as the CPU, 16/27 both. What that record flags is the
// TOLERANCE: three feet of aim error is a miss, because three feet is the reach.
//
// ★ THE OTHER THREE WERE NOT WAITING ON A PLAYER AFTER ALL. This paragraph used
// to name the dive verb, tag-ups, sac flies and steals alongside them, on the
// grounds that "every one of them needs a player". PR 10 shipped the dive with a
// CPU policy and PR 12 shipped the rest: a tag-up is `worthTaking` asked from a
// standing start, a sac fly is that with a runner on third, and a steal is a
// race the sim already had every term for. What they needed was a DECISION, and
// v2 writes CPU decisions everywhere else. Everything below is still CPU-driven
// on both sides, which is what the harness needs.
//
// ★ THE TICK ORDER IS v1's, VERBATIM, and it is load-bearing rather than
// arbitrary. `systems/liveplay.ts` runs
//
//     ball -> (re-elect) -> fielders -> grab -> (re-elect) -> throw
//          -> runners -> carrier-touches-bags -> running policy -> termination
//
// and its own comment for the first re-election is the reason: "The ball turned
// up somewhere new this tick (landed, caromed, bonked) — re-run the election
// BEFORE anyone moves, so the handover costs no ground." The rest follows the
// same logic: you can throw the tick you secure it; runners move before outs are
// adjudicated at bags; the running policy runs after legs complete (which is why
// `RUN.BASE_DWELL_SEC` exists at all); termination is last so a play that ends
// emits `playOver` in the same tick as its final out.
//
// ★ AND THE RNG IS FORKED ONCE, AT `beginPlay`. A play draws for drops and for
// throw errors, and if those came off one stream the ORDER of the draws would be
// part of the contract again — the exact class `Rng.fork` was built to delete.
// Each kind of decision gets its own substream, held on the state, so adding a
// draw to one cannot move another.
// ---------------------------------------------------------------------------

import type { Character } from '../../data/types';
import { DEFENSE, JUICE, PLAY, resolvePlate, type PlateOverrides, type PlateParams } from './params';
import type { Features } from './features';
import { storyFielder, strayBase } from './quirks';
import { shiftedPost, type Shift } from './shifts';
import type { SpendKind } from './juice';
import { reachFt, sprintTimeForFt, throwSpeedFts } from './athletes';
import { launch, type LaunchSpec } from './launch';
import type { BallState } from './flight';
import {
  stepLooseBallFull,
  traceLooseBall,
  settleBallAt,
  type BallPhase,
  type LooseTrace,
} from './bounce';
import {
  canReach,
  couldReachDiving,
  startDive,
  settleDive,
  chaseTarget,
  electChaser,
  fumble,
  isFrozen,
  makeFielder,
  maxThrowFt,
  shouldSwitch,
  stepFielder,
  throwFlightSec,
  tryCatch,
  type ChasePick,
  type FielderState,
} from './fielders';
import {
  isSettled,
  makeRunner,
  mayBeSent,
  mayReverse,
  remainingFt,
  runnerPos,
  settleRunner,
  reverseLeg,
  startLeg,
  stepRunner,
  type Base,
  type RunnerState,
} from './runners';
import {
  HOME,
  SECOND,
  BASE_COVER,
  BASEPATH,
  basePos,
  clampToField,
  dist,
  isFair,
  FIELD_POSITIONS,
  type FieldGeometry,
  type PositionId,
  type Vec2,
} from './field';
import type { HumanSwing, PitchPlan } from './atbat';
import type { Rng } from './rng';

// --- Types ------------------------------------------------------------------

/**
 * What a throw is aimed at: a BAG (an out is possible) or a TEAMMATE (a relay —
 * nobody can be put out on it).
 *
 * ★ A DISCRIMINATED UNION ON PURPOSE, carried over from v1 with its reasoning
 * intact: "Every consumer has a genuinely different answer for the two cases, so
 * this turns each one into a compile error instead of a silent wrong answer."
 * `at` freezes the aim point at RELEASE — a throw does not home on a moving
 * cutoff man.
 */
export type ThrowTarget =
  | { kind: 'base'; base: 1 | 2 | 3 | 4 }
  | { kind: 'fielder'; idx: number; at: Vec2 };

export interface ThrowState {
  target: ThrowTarget;
  from: Vec2;
  releasedAtSec: number;
  arrivesAtSec: number;
  /** On a manual relay, preserve the intended bag through receipt. */
  relayBase?: 1 | 2 | 3 | 4;
  /** A tap to an open bag is deliberate even if no runner ever goes there. */
  relayContested?: boolean;
}

export type PlayEvent =
  | { t: 'land' }
  | { t: 'foul' }
  | { t: 'carom' }
  | { t: 'bonk' }
  | { t: 'catch'; fielder: string }
  | { t: 'pickup'; fielder: string }
  | { t: 'error'; kind: 'drop' | 'bobble'; fielder: string }
  // A dive, and a dive that came up empty. Separate events because the second
  // costs a freeze and the first does not — v1's renderer distinguishes them
  // too (`diveMiss` drives the face-down fumble pose).
  | { t: 'dive'; fielder: string }
  | { t: 'diveMiss'; fielder: string }
  | { t: 'throw'; toBase: 1 | 2 | 3 | 4; fielder: string }
  // A relay leg. Deliberately NOT an overloaded `throw` with an optional base:
  // every `throw` event carries a bag, and a relay has none.
  | { t: 'relay'; fielder: string; to: string }
  // A throw that went to a bag nobody chose (`quirks.ts` `strayBase`), beside
  // the `throw` it also raised. Only ever emitted with the story on.
  | { t: 'stray'; fielder: string; toBase: 1 | 2 | 3 | 4 }
  | { t: 'out'; base: 1 | 2 | 3 | 4; runner: string }
  | { t: 'safe'; base: 1 | 2 | 3; runner: string }
  | { t: 'score'; runner: string }
  | { t: 'run'; runner: string }
  | { t: 'homeRun' }
  | { t: 'playOver' };

/** The seam. Nothing reads it yet — see the header. */
export interface PlayInputs {
  pointer?: Vec2;
  dive?: boolean;
  throwTo?: { base: 1 | 2 | 3 | 4 };
  /**
   * Send this runner, or hold him. Character ids, v1's two verbs.
   *
   * ★ DECLARED IN PR 6 AND READ BY NOTHING UNTIL PR 16 — the fifth instance of
   * the pattern after `isFair`, `startDive`, `bridge.ts` and `PlayInputs`
   * itself. A send overrides `worthTaking`, which is the point: the CPU declines
   * a race it projects to lose, and a person is allowed to gamble.
   */
  sendRunner?: string;
  /** Ask for one more leg while the current one is in progress. */
  queueRunner?: string;
  holdRunner?: string;
  /**
   * A person's swing at the pitch currently in flight.
   *
   * ★ IT LIVES HERE BECAUSE `PlayInputs` IS THE GENERATOR'S INPUT TYPE, not
   * because a swing is part of a ball in play — it is read by `playAtBatLive`
   * before any play exists, and `stepPlay` never sees it. One input channel for
   * the whole live loop is what keeps the view's seam a single type.
   */
  swing?: HumanSwing;
  /**
   * A person's pitch, chosen on the `windup` frame before it is thrown.
   *
   * Here for the reason `swing` is: `PlayInputs` is the generator's input type
   * for the whole live loop, not a description of a ball in play. `stepPlay`
   * never sees either.
   */
  pitch?: PitchPlan;
  /**
   * A person spending the meter (`features.juice`, `sim/juice.ts`), proposed
   * on the `windup` frame beside `pitch`. The view only PROPOSES: the sim
   * checks `canSpend` against its own meter and ignores what it cannot
   * afford, so a stale tray cannot buy anything. Here for the reason `pitch`
   * is: one input type for the whole live loop. `stepPlay` never sees it.
   */
  spend?: SpendKind;
  /**
   * A person's defensive alignment (`features.shifts`), proposed on the
   * `windup` frame while their side fields. Held for the rest of the plate
   * appearance; ignored with the flag off or while they bat.
   */
  shift?: Shift;
  /**
   * STEAL: a person batting sends the lead runner on the coming pitch,
   * proposed on the `windup` frame. The sim keeps the traffic rule (never
   * into an occupied bag) and runs the same race the CPU's runner would; it
   * skips only the CPU's judgement, because a person is allowed to gamble —
   * the `sendRunner` precedent. Ignored while they field.
   */
  steal?: boolean;
  /**
   * THROW!: a person fielding taps as the stolen-base pitch arrives, on the
   * `pitch` frame that carries `LiveFrame.steal`. `atSec` is seconds since
   * release; the tap's lateness past the ball's arrival becomes the catcher's
   * read in place of his own `reactionSec` (`StealSpec.readSec`). No tap is
   * the kid's own read. Ignored while they bat.
   */
  throwDown?: { atSec: number };
  /**
   * PICK OFF: a person pitching throws over to the lead runner's bag instead
   * of pitching, proposed on the `windup` frame. The sim races it
   * (`sim/steal.ts` pickoffRace), folds an out, and re-yields the windup with
   * `LiveFrame.pickoff` saying what happened; `RUN.PICKOFF_MAX_PER_PA` caps
   * the throws. Ignored while they bat.
   */
  pickoff?: boolean;
}

/** The force must be recorded at the instant the runner is retired.
 * A later out on the same play can lift it. */
export interface Retirement {
  base: 1 | 2 | 3 | 4;
  runner: string;
  forced: boolean;
}

export interface PlayState {
  /** True on offense, false on defense, absent for two CPU teams. */
  humanRunning?: boolean;
  /** A drag on the marker may outlive that marker. Stored by value for online play. */
  drag?: Vec2 & { onMarker: boolean; restSinceSec?: number; expired?: boolean };
  phase: 'live' | 'done';
  elapsedSec: number;
  geo: FieldGeometry;

  ball: BallState;
  ballPhase: BallPhase;
  /** Fielder index holding it, or null. */
  heldBy: number | null;
  /** Last reachable bag selected for this possession during the transfer. */
  queuedThrow?: 1 | 2 | 3 | 4;
  throw: ThrowState | null;
  /** Where the ball is predicted to go. Refreshed only on a re-election. */
  trace: LooseTrace;

  fielders: FielderState[];
  runners: RunnerState[];
  /** The elected chaser. */
  active: number;
  chase: ChasePick;
  electedAtSec: number;
  /** Bag index -> fielder index assigned to take a throw there. */
  cover: Map<1 | 2 | 3 | 4, number>;

  outsBefore: number;
  outs: number;
  retirements: Retirement[];
  runs: number;
  /** Crossed home while an inning-ending force was still possible. */
  pendingRuns?: string[];
  flyCaught: boolean;
  homeRun: boolean;
  /** It came down in foul ground. A strike, and nobody moves. */
  foul: boolean;
  landedAtSec: number | null;
  /** When the ball was last secured — the release clock runs off this. */
  heldAtSec: number;
  relayLegs: number;

  /**
   * Something the GRAB phase shook loose (a muff, a blown relay, an overthrow).
   * Consumed once per tick, after the grab — v1 carries the same flag for the
   * same reason: the thing that loosens the ball is not where `geo` and the
   * fielder list are both in scope to re-run an election.
   */
  pendingReelect: boolean;
  /** When the defence last re-read the ball. Not the same as a handover. */
  lastReadSec: number;
  /**
   * Sim time the CURRENT trace was taken, so a re-read can use it without
   * re-computing it. See `reelect`.
   */
  traceAtSec: number;
  events: PlayEvent[];
  rng: { drop: Rng; wild: Rng; stray: Rng };
  /** Resolved retune constants for this play. */
  tune: PlateParams;
  /**
   * The golden glove (`PlaySpec.boost`): the drop roll is STILL DRAWN, so the
   * `drop` substream is exactly where it would have been, and only the
   * verdict is overridden. A spend that skipped the draw would shift every
   * later drop in the play, and a feature that is off must not be able to.
   */
  sureHands: boolean;
  /**
   * Who the batter is.
   *
   * ★ BY IDENTITY, NEVER BY BASE. `retireBatterOnCatch` used to find him with
   * `from === 0`, and a batter-runner who has TOUCHED FIRST is at `from === 1` —
   * so a fly that hung longer than his leg did not retire him. Measured: a 50deg
   * pop-up caught at t=4.17s after he reached first at t=4.08 left the defence
   * with a caught fly and ZERO outs. A caught fly retires the batter however
   * long it hung; that is the rule, and it cannot be expressed positionally.
   */
  batterId: string;
}

/**
 * Structurally identical to v1's `LiveOutcome`, and that is the point: the type
 * is already unit-free, `systems/inning.ts` type-imports it, and `applyLivePlay`
 * reads only `outs`, `runs`, `bases` and `batterOut`. So PR 7 can fold a v2 play
 * into a v1 half-inning with no adapter. This file does NOT import `inning` to
 * do it — the fold-back is PR 7's job, and a value import would put the game
 * layer inside the play.
 */
export interface PlayOutcome {
  outs: number;
  retirements: Retirement[];
  runs: number;
  bases: [boolean, boolean, boolean];
  baseIds: [string | null, string | null, string | null];
  batterOut: boolean;
  flyCaught: boolean;
  /**
   * The ball came down foul. NOT part of v1's `LiveOutcome` — v1 never lets a
   * foul reach the play reducer at all, because `resolveContact` rolls fouls at
   * the swing. Here a foul is a fact about where the ball landed, so it can only
   * be known once it has landed, and the at-bat needs to be told.
   */
  foul: boolean;
  description: string;
}

export interface PlaySpec {
  /** Player's role. An unassisted simulation leaves this unset. */
  control?: 'run' | 'field';
  launch: LaunchSpec;
  batter: Character;
  runners?: Array<{ base: 1 | 2 | 3; char: Character }>;
  /** charId -> position. `systems/lineup.ts` `autoAssign().positions` fits. */
  defence: Record<string, PositionId>;
  lookup: (id: string) => Character;
  outs?: number;
  geo: FieldGeometry;
  /** Retune overrides. Omit for the shipped constants. */
  plate?: PlateOverrides;
  /** The held features (`features.ts`). Nothing reads it yet; omit for all off. */
  features?: Features;
  /**
   * Where the defence started (`features.shifts`, `sim/shifts.ts`). Omitted or
   * `normal` places every fielder on `FIELD_POSITIONS`, exactly as before.
   */
  shift?: Shift;
  /**
   * What the meter bought for this ball in play (`features.juice`): turbo
   * legs scale every batting-side runner's top speed by
   * `JUICE.TURBO_SPEED_MULT`; the golden glove adds
   * `JUICE.GLOVE_REACH_BONUS_FT` to every fielder and sets `sureHands`.
   * Omitted is an ordinary play — the athletes are exactly `makeRunner` and
   * `makeFielder`, which is what the one-kid-speed lint asserts.
   */
  boost?: { turboLegs?: boolean; goldenGlove?: boolean };
  /** `GameSpec.stories`: dress the fielders in their stories (`quirks.ts`). Omitted: nobody's is read. */
  story?: boolean;
}

// --- Setup ------------------------------------------------------------------

export function beginPlay(spec: PlaySpec, rng: Rng): PlayState {
  const ball = launch(spec.launch);
  const tune = resolvePlate(spec.plate);
  const fielders = Object.entries(spec.defence).map(([id, pos]) =>
    makeFielder(spec.lookup(id), pos, { nowSec: 0, firstStepFrac: tune.firstStepFrac })
  );
  const runners: RunnerState[] = [
    ...(spec.runners ?? []).map((r) => makeRunner(r.char, r.base, 0)),
    makeRunner(spec.batter, 0, 0),
  ];
  // The spends, applied AT THE BOOST SITE and nowhere else: `makeRunner` and
  // `makeFielder` stay the one kid speed, and a multiplier on top of it is a
  // fact about this play rather than a second constant for a kid's legs.
  if (spec.boost?.turboLegs) for (const r of runners) r.topFts *= JUICE.TURBO_SPEED_MULT;
  if (spec.boost?.goldenGlove) for (const f of fielders) f.reachBonusFt = JUICE.GLOVE_REACH_BONUS_FT;
  // The story, at the same site and for the same reason (`quirks.ts`).
  if (spec.story) for (const f of fielders) storyFielder(f, spec.lookup(f.charId));
  // A shift moves where each fielder STARTS and returns to; nothing else.
  if (spec.shift && spec.shift !== 'normal') {
    for (const f of fielders) {
      const at = shiftedPost(f.position, spec.shift);
      f.home = { ...at };
      f.p = { ...at };
    }
  }

  const trace = traceLooseBall(ball, spec.geo, {
    horizonSec: DEFENSE.CHASE_HORIZON_SEC,
    samples: Math.round(DEFENSE.CHASE_HORIZON_SEC / DEFENSE.CHASE_STEP_SEC),
  });
  // A nearest-bounce read can start the catcher on a ball already past
  // the plate. For manual steering choose the intercept before showing
  // the first control label, instead of waiting for the next defensive read.
  const manual = spec.control === 'field';
  const inAir = manual ? fieldingFly({ trace, landedAtSec: null }) : trace.landAtSec !== null;
  const chase = electChaser({ fielders, trace, inAir, nowSec: 0, manual });

  const s: PlayState = {
    humanRunning: spec.control && spec.control === 'run',
    phase: 'live',
    elapsedSec: 0,
    geo: spec.geo,
    ball,
    ballPhase: 'flight',
    heldBy: null,
    throw: null,
    trace,
    fielders,
    runners,
    active: chase.index,
    chase,
    electedAtSec: 0,
    cover: new Map(),
    outsBefore: spec.outs ?? 0,
    outs: 0,
    retirements: [],
    runs: 0,
    flyCaught: false,
    homeRun: false,
    foul: false,
    landedAtSec: null,
    heldAtSec: -Infinity,
    relayLegs: 0,
    pendingReelect: false,
    lastReadSec: 0,
    traceAtSec: 0,
    events: [],
    rng: { drop: rng.fork('drop'), wild: rng.fork('wild'), stray: rng.fork('stray') },
    tune,
    sureHands: spec.boost?.goldenGlove ?? false,
    batterId: spec.batter.id,
  };

  // The batter always runs. A runner FORCED by the batter must too — but on a
  // fly they wait to see it, exactly as v1's CPU does ("the CPU's runners wait
  // on flies like real kids and go once it lands").
  startLeg(runners[runners.length - 1], 1);
  assignCover(s);
  return s;
}

// --- The tick ---------------------------------------------------------------

export function stepPlay(s: PlayState, dtSec: number, inputs: PlayInputs = {}): PlayState {
  s.events = [];
  if (s.phase === 'done' || dtSec <= 0) return s;
  s.elapsedSec += dtSec;

  const moved = advanceBall(s, dtSec);
  if (s.foul || s.homeRun || halfHasThreeOuts(s)) {
    checkTermination(s);
    return s;
  }
  // Keep the carrier from jogging out of range after a legal tap.
  if (inputs.throwTo && s.heldBy !== null) queueThrow(s, inputs.throwTo.base);
  // ★ The ball turned up somewhere new — re-elect BEFORE anyone moves, so the
  // handover costs no ground. v1's ordering comment, and its reason.
  //
  // ★ AND ON A TIMER TOO, which v1 does not do and needs. Events alone are not
  // enough: a grounder raises exactly one (`land`), and if that one falls inside
  // `SWITCH_COOLDOWN_SEC` of the election at contact then `shouldSwitch` refuses
  // it and the wrong kid keeps the ball for the whole play. The cooldown exists
  // to stop flicker, not to make the first guess permanent. Handovers are still
  // gated by it; only the re-READ is periodic.
  const stale = s.elapsedSec - s.lastReadSec >= DEFENSE.SWITCH_COOLDOWN_SEC;
  if (moved) reelect(s, true);
  else if (stale && s.heldBy === null && !s.throw) reelect(s, false);

  moveFielders(s, dtSec, inputs);
  tryDive(s, inputs);
  tryGrab(s);
  // Close any dive window that has run out. An empty one freezes him.
  for (const f of s.fielders) {
    if (settleDive(f, s.elapsedSec)) s.events.push({ t: 'diveMiss', fielder: f.charId });
  }
  // ...and again for anything the grab phase shook loose.
  if (s.pendingReelect) reelect(s, true);

  if (halfHasThreeOuts(s)) {
    endPlay(s);
    return s;
  }
  maybeThrow(s, inputs);
  // Cancelling an extra leg means stop on the next bag, even if this
  // leg is forced. Do not turn back toward the bag behind the runner.
  for (const r of s.runners) {
    if (r.done !== null || s.flyCaught) continue;
    if (r.queued && !baseIsOpen(s, r, (r.to + 1) as Base)) r.queued = false;
    if (inputs.holdRunner === r.charId && r.queued) {
      r.queued = false;
      r.hold = true;
      inputs = { ...inputs, holdRunner: undefined };
    }
    if (inputs.holdRunner === r.charId && !isForced(s, r)) r.hold = true;
    if (inputs.sendRunner === r.charId) r.hold = false;
    if (inputs.queueRunner === r.charId && r.to > r.from && r.to < 4 &&
        baseIsOpen(s, r, (r.to + 1) as Base)) {
      r.turnPending = false;
      r.queued = true;
      r.hold = false;
    }
  }
  // A live race can finish while the fielder transfers or carries the ball.
  // An explicit tap to an empty bag has no race to expire.
  const race = s.humanRunning === false && s.queuedThrow && contested(s, s.queuedThrow) ? s.queuedThrow : null;
  moveRunners(s, dtSec);
  carrierTouchesBags(s);
  confirmRuns(s);
  decideRunning(s, inputs);
  if (race && !contested(s, race)) s.queuedThrow = undefined;
  checkTermination(s);
  return s;
}

/** Run a whole play to its outcome. The entry point PR 8's harness wants. */
export function simulatePlay(spec: PlaySpec, rng: Rng, dtSec = 1 / 120): PlayOutcome {
  const s = beginPlay(spec, rng);
  let guard = 0;
  while (s.phase === 'live' && guard++ < Math.ceil(PLAY.MAX_PLAY_SEC / dtSec) + 8) {
    stepPlay(s, dtSec);
  }
  return finishPlay(s);
}

// --- The ball ---------------------------------------------------------------

/** Advance the ball. Returns true if it turned up somewhere new. */
function advanceBall(s: PlayState, dtSec: number): boolean {
  if (s.throw) {
    if (s.elapsedSec >= s.throw.arrivesAtSec) return arriveThrow(s);
    return false;
  }
  if (s.heldBy !== null) {
    // Carried. The ball goes where the kid goes.
    const p = s.fielders[s.heldBy].p;
    s.ball.p.x = p.x;
    s.ball.p.z = p.z;
    s.ball.p.y = DEFENSE.CATCH_CENTRE_FT;
    return false;
  }

  // ★ Through `stepLooseBallFull`, which consumes the whole tick including the
  // remainder an event leaves behind — and which `traceLooseBall` also calls, so
  // the prediction and the play are one implementation rather than two that
  // agree. A test flies the played ball and the traced one and compares them.
  const r = stepLooseBallFull(s.ball, s.ballPhase, s.geo, dtSec);
  s.ball = r.state;
  s.ballPhase = r.phase;
  if (r.leftPark) {
    // ★ OVER THE FENCE IS ONLY A HOME RUN IN FAIR GROUND. A ball hooked over
    // the pole side is a foul, and v2 called every one of them a home run until
    // `isFair` had a caller.
    if (isFair({ x: s.ball.p.x, z: s.ball.p.z })) s.homeRun = true;
    else s.foul = true;
    return false;
  }
  let moved = false;
  for (const e of r.events) moved = noteBallEvent(s, e.event) || moved;
  return moved;
}

/** Record what just happened to the ball. Returns whether to re-elect. */
function noteBallEvent(s: PlayState, event: 'land' | 'carom' | 'bonk' | 'rest'): boolean {
  if (event === 'land') {
    // ★ FIRST TOUCH ONLY. A batted ball hops several times before it rolls, and
    // v1 is explicit that hops do not re-land ("first touch only"). Re-electing
    // on every hop hands the chase to whoever happens to be nearest the NEXT
    // bounce, which for a grounder skipping through the infield is a different
    // kid every quarter-second.
    if (s.landedAtSec !== null) return false;
    s.landedAtSec = s.elapsedSec;
    // ★ FAIR OR FOUL IS DECIDED WHERE IT FIRST TOUCHES DOWN. Real baseball has
    // a longer rule — a ball that lands foul BEFORE first or third and rolls
    // fair is fair — and this is deliberately the short version, recorded in
    // `sim.foulBalls` rather than pretended away. What it cannot be is absent:
    // until PR 7 `isFair` had no caller anywhere, so every batted ball in v2 was
    // fair and the foul ball, which is a third of real plate appearances, did
    // not exist.
    if (!isFair({ x: s.ball.p.x, z: s.ball.p.z })) {
      s.foul = true;
      s.events.push({ t: 'foul' });
      return false;
    }
    s.events.push({ t: 'land' });
    return true;
  }
  if (event === 'carom') {
    s.events.push({ t: 'carom' });
    return true;
  }
  if (event === 'bonk') {
    s.events.push({ t: 'bonk' });
    return true;
  }
  return false;
}

// --- Election ---------------------------------------------------------------

/**
 * Re-predict the ball's path from where it actually is, and hand the chase over
 * if somebody is now decisively better placed.
 *
 * ★ NOT EVERY TICK, which v1 is explicit about: "Deliberately NOT every tick:
 * that would flicker the kid the player is steering, for no gain." Here it costs
 * a full trace, so it is also the expensive thing in the loop.
 */
function reelect(s: PlayState, retrace: boolean): void {
  s.pendingReelect = false;
  if (s.heldBy !== null || s.throw) return;
  s.lastReadSec = s.elapsedSec;

  // ★ A RE-READ IS NOT A RE-TRACE, and conflating them cost 90% of the play's
  // runtime. The ball obeys the same physics from one tick to the next, so a
  // trace taken now predicts the SAME future as the one taken half a second ago
  // — re-computing it produces an identical answer at the price of two thousand
  // RK4 steps. What actually changes between reads is where the FIELDERS are,
  // and `electChaser` reads that from them.
  //
  // So the trace is recomputed only when the trajectory changes
  // DISCONTINUOUSLY: a land, a carom, a bonk, a muff, an overthrow. On a plain
  // timer re-read we keep it and simply say how far along it we are. Measured on
  // a full game: 1.7s to 0.35s.
  if (retrace) {
    s.trace = traceLooseBall(s.ball, s.geo, {
      horizonSec: DEFENSE.CHASE_HORIZON_SEC,
      samples: Math.round(DEFENSE.CHASE_HORIZON_SEC / DEFENSE.CHASE_STEP_SEC),
    });
    s.traceAtSec = s.elapsedSec;
  }
  const onTrace = s.elapsedSec - s.traceAtSec;
  const manual = s.humanRunning === false;
  const inAir = manual ? fieldingFly(s) : isCatchableFly(s);
  // ★ THE TRACE RESTARTS AT ZERO AND THE PLAY CLOCK DOES NOT, and reconciling
  // the two is not optional. `electChaser` adds each kid's REMAINING read to
  // their travel time (PR 5's finding), measuring it as `readyAtSec - nowSec` on
  // the trace's clock. Handing it absolute times charges every fielder their
  // whole reaction again on the second election, half a second after they
  // already reacted — the election then believes in a defence that is still
  // standing still and picks accordingly.
  const onTraceClock = s.fielders.map((f) =>
    f.readyAtSec <= s.traceAtSec ? f : { ...f, readyAtSec: f.readyAtSec - s.traceAtSec }
  );
  const pick = electChaser({ fielders: onTraceClock, trace: s.trace, inAir, manual, nowSec: onTrace });
  const incumbent = s.fielders[s.active];
  // ★ THE INCUMBENT IS SCORED TOO, by a solo election from where they are NOW.
  // `shouldSwitch`'s third guard is "the challenger must beat the incumbent's
  // own score", and passing null for that score means the guard cannot run —
  // every challenger wins and the hysteresis is gone. v1 runs the same solo
  // election for the same reason.
  //
  // Also belt-and-braces as of this PR: with periodic re-reads the chase
  // converges on the right kid either way, so passing null breaks no test. Kept
  // because a defence that changes its mind every half second is a real defect
  // even when the final answer is the same, and because it costs one election.
  const solo = electChaser({
    fielders: [onTraceClock[s.active]],
    manual,
    trace: s.trace,
    inAir,
    nowSec: onTrace,
  });
  const swap = shouldSwitch({
    challenger: pick,
    incumbent: s.active,
    incumbentToBallFt: dist(incumbent.p, { x: s.ball.p.x, z: s.ball.p.z }),
    incumbentSec: Number.isFinite(solo.sec) ? solo.sec : null,
    sinceElectionSec: s.elapsedSec - s.electedAtSec,
  });
  s.chase = pick;
  if (swap) {
    s.active = pick.index;
    s.electedAtSec = s.elapsedSec;
  }
  assignCover(s);
}

/**
 * Is this a ball somebody could get UNDER, or one they have to cut off?
 *
 * ★ THE TWO REGIMES SPLIT ON HEIGHT, NOT ON PHASE, and that took two bugs to
 * find. A ball skipping through the infield is airborne between hops, so
 * "phase === flight" put a grounder in the AIR regime — nearest to the next
 * landing spot — for its whole life. The pitcher fielded one forty feet behind
 * the shortstop because he was nearest to every individual hop, and once hops
 * stopped re-electing, the CATCHER kept a ball he had been handed at contact
 * for a landing spot fifteen feet from the plate.
 *
 * What makes a ball catchable in the air is that it rises above a kid's glove.
 * That is `CATCH_CENTRE_FT + reachFt()` — the same ceiling `canReach` enforces —
 * so the election and the catch agree on what a fly is.
 *
 * ★ AND IT IS NOW BELT-AND-BRACES, which is worth saying rather than implying.
 * Reverting this to `ballPhase === 'flight'` no longer breaks any test: the
 * other two fixes from the same bug (hops do not re-land, and the defence
 * re-reads on a timer instead of only on events) each independently stop the
 * wrong kid keeping the ball. It stays because it is the CORRECT concept and
 * the other two are about frequency, not meaning — but it is redundancy, not a
 * gated invariant, and the verification sweep records it as such.
 */
export function isCatchableFly(s: Pick<PlayState, 'trace' | 'landedAtSec'>): boolean {
  return s.landedAtSec === null && s.trace.apexFt > DEFENSE.CATCH_CENTRE_FT + reachFt();
}

/** The full trace's apex can be the rebound of a hard chop. A fielding
 * marker for a catch belongs only to the initial flight. Remote views
 * without samples still have the host's landing and apex. */
export function fieldingFly(s: Pick<PlayState, 'trace' | 'landedAtSec'>): boolean {
  if (!isCatchableFly(s)) return false;
  const { samples, landAtSec } = s.trace;
  return !samples || landAtSec === null || samples.some(p =>
    p.tSec < landAtSec && p.h > DEFENSE.CATCH_CENTRE_FT + reachFt());
}

/**
 * Who stands on each bag to take a throw.
 *
 * `BASE_COVER` is the preference — it is the conventional assignment and it is
 * what `field.ts` has held, unused, since it was written. But the assignment has
 * to SELF-HEAL: a corner infielder can be elected chaser and run into the
 * corner, and v1 records what happens if you ignore that ("blindly using the
 * cover fielder would teleport them back across the field to receive a throw at
 * their own bag"). So when the conventional coverer is busy, the nearest free
 * kid takes it — which is also what really happens when the pitcher covers first.
 */
function assignCover(s: PlayState): void {
  s.cover.clear();
  const taken = new Set<number>([s.active]);
  if (s.heldBy !== null) taken.add(s.heldBy);
  for (const base of [1, 2, 3, 4] as const) {
    const bag = basePos(base);
    const want = BASE_COVER[base];
    let pick = s.fielders.findIndex((f, i) => f.position === want && !taken.has(i));
    if (pick < 0) {
      let best = Infinity;
      s.fielders.forEach((f, i) => {
        if (taken.has(i)) return;
        const d = dist(f.p, bag);
        if (d < best) {
          best = d;
          pick = i;
        }
      });
    }
    if (pick >= 0) {
      s.cover.set(base, pick);
      taken.add(pick);
    }
  }
}

// --- Fielders ---------------------------------------------------------------

/** The fielder resumes the chase once a held landing marker goes stale.
 * After a long miss on a stationary ball, lift to start another drag. */
export function steeringActive(drag: PlayState['drag'], pointer: Vec2, target: Vec2): boolean {
  if (drag?.expired) return false;
  return !drag?.onMarker || pointer.x !== drag.x || pointer.z !== drag.z || dist(pointer, target) <= reachFt();
}

function moveFielders(s: PlayState, dtSec: number, inputs: PlayInputs = {}): void {
  const ballP = { x: s.ball.p.x, z: s.ball.p.z };
  const useMarker = s.humanRunning === false || inputs.pointer !== undefined;
  const inAir = (useMarker ? fieldingFly(s) : s.ballPhase === 'flight') && s.heldBy === null && !s.throw;
  if (!inputs.pointer && s.drag) s.drag = undefined;
  const route = manualRoute(s);
  for (let i = 0; i < s.fielders.length; i++) {
    const f = s.fielders[i];
    let target: Vec2;
    if (i === s.active && s.heldBy === null && !s.throw) {
      // ★ THE HUMAN STEERS THE ELECTED CHASER, AND ONLY HIM. Everyone else is
      // covering a bag or backing up, and a defence where one tap moves nine
      // kids is not a defence. This is the whole of `PlayInputs.pointer`: a
      // destination, in feet, replacing the one the CPU would have picked.
      //
      // ★ NO ASSIST, DELIBERATELY. `defense.fieldingAssist` records that v1's
      // flat 0.5 magnet "was not a mild helper — it was the whole play": a
      // perpendicular mis-steer over a whole hang time still finished 5.3px
      // from the landing spot, inside a 39px reach. v2's reach is 3ft against
      // v1's 11.36ft, so that constant means something entirely different here
      // and porting it would be the unit confusion v2 exists to delete.
      // `sim.fieldingInput` measures what raw steering actually costs.
      const pointer = inputs.pointer;
      target = chaseTarget(s.trace, ballP, s.chase, inAir);
      if (pointer) {
        // Aiming at the first bounce is useful only until the ball rolls
        // past. Once that marker moves out of reach, resume the chase.
        if (pointer.x !== s.drag?.x || pointer.z !== s.drag.z) {
          s.drag = { ...s.drag, x: pointer.x, z: pointer.z, onMarker: dist(pointer, target) <= reachFt() };
        }
        // Never help with a fly or roll. Once the loose ball stops,
        // jitter within one press must not keep the play open forever.
        if (s.ballPhase === 'atRest' && s.landedAtSec !== null) {
          s.drag.restSinceSec ??= s.elapsedSec;
          if (s.elapsedSec - s.drag.restSinceSec >= PLAY.DRAG_REST_SEC) s.drag.expired = true;
        }
        if (steeringActive(s.drag, pointer, target)) target = clampToField(s.geo, pointer);
      }
    } else if (i === s.heldBy) {
      target = route?.carry ? basePos(route.base) : s.queuedThrow ? f.p : carrierTarget(s, f);
    } else if (s.throw?.relayBase && s.throw.target.kind === 'fielder' && s.throw.target.idx === i) {
      // Stay at the cut until the throw actually arrives.
      target = s.throw.target.at;
    } else {
      const bag = [...s.cover.entries()].find(([, idx]) => idx === i);
      target = bag ? basePos(bag[0]) : FIELD_POSITIONS[f.position];
    }
    stepFielder(f, target, dtSec, s.elapsedSec, s.geo);
  }
}

/**
 * Where the kid holding the ball goes.
 *
 * ★ HE HUNTS A TAGGABLE RUNNER, and only one that is genuinely taggable: off a
 * bag and NOT forced. Chasing a forced runner is pointless (the bag is the
 * cheaper out) and chasing an advancing runner is how v1 ended up with
 * outfielders footracing kids to the plate. If nobody is worth hunting he stands
 * still and throws.
 */
function carrierTarget(s: PlayState, f: FielderState): Vec2 {
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (const r of s.runners) {
    if (r.done !== null || isSettled(r)) continue;
    if (isForced(s, r)) continue;
    const p = runnerPos(r);
    const d = dist(f.p, p);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best ?? f.p;
}

/** The single possession choke point. `heldBy === active` is its invariant. */
function secureBall(s: PlayState, idx: number): void {
  s.fielders.forEach((f, i) => {
    f.hasBall = i === idx;
  });
  s.queuedThrow = undefined;
  s.heldBy = idx;
  s.active = idx;
  s.throw = null;
  s.ballPhase = 'atRest';
  s.heldAtSec = s.elapsedSec;
  s.ball.p.x = s.fielders[idx].p.x;
  s.ball.p.z = s.fielders[idx].p.z;
  s.ball.p.y = DEFENSE.CATCH_CENTRE_FT;
  s.ball.v = { x: 0, y: 0, z: 0 };
  s.ball.w = { x: 0, y: 0, z: 0 };
  assignCover(s);
}

/**
 * The CPU dive.
 *
 * ★ NOTHING EVER CALLED `startDive`. It, `DIVE_REACH_FT`, `DIVE_WINDOW_SEC` and
 * `DIVE_WHIFF_SEC` were authored in PR 5, tested, and reachable from no code
 * path in the game — `isFair` in PR 7 and `BASE_COVER` in PR 6 all over again.
 * The measured cost was 1.6ft of reach on every play where it would have
 * mattered, against an infielder covering 6.5ft of an 18ft half-gap.
 *
 * The policy is the narrowest one that is obviously right: dive when the ball is
 * out of reach standing and INSIDE reach diving. He is not guessing — the ball
 * is already there — so this adds no prediction and no rng. An empty dive still
 * costs the `DIVE_WHIFF_SEC` freeze via `settleDive`, which is what stops it
 * being free; it comes up empty when the ball moves on before the grab.
 *
 * Only the elected chaser dives. The others are covering bags or backing up, and
 * a kid who dives out of position is a kid who is not where the throw is going.
 *
 * ★ AND IT MUST BE A LAST RESORT, WHICH THE FIRST VERSION WAS NOT. Diving as
 * soon as the ball entered the diving envelope meant every routine fly ball was
 * caught mid-dive: a descending fly passes through `reach + DIVE_REACH_FT` on
 * its way into `reach`, so the kid threw himself at a ball he was about to catch
 * standing up. It did not cost an out — he caught it either way — which is
 * exactly why it would have survived: the only visible symptom was a `dive`
 * event on every catch, and nothing asserts what a dive MEANS.
 *
 * The gate is that the gap must be OPENING. If the ball is still closing on him
 * he will have it standing up shortly and a dive buys nothing; if it is moving
 * away — a grounder past his left, a sinking liner — this is the last chance.
 */
function tryDive(s: PlayState, inputs: PlayInputs = {}): void {
  if (s.heldBy !== null || s.throw || s.homeRun) return;
  const f = s.fielders[s.active];
  if (canReach(f, s.ball.p, s.elapsedSec)) return;
  if (!couldReachDiving(f, s.ball.p, s.elapsedSec)) return;
  // ★ A HUMAN DIVE SKIPS THE OPENING-GAP GATE, because that gate is the CPU's
  // JUDGEMENT and a player is allowed a worse one. He still cannot dive at a
  // ball outside the diving envelope, and an empty dive still costs the
  // `DIVE_WHIFF_SEC` freeze — the geometry and the price are not his to skip.
  if (inputs.dive) {
    if (startDive(f, s.elapsedSec)) s.events.push({ t: 'dive', fielder: f.charId });
    return;
  }
  // Radial velocity of the ball about the fielder. Positive is opening.
  const rx = s.ball.p.x - f.p.x;
  const rz = s.ball.p.z - f.p.z;
  const opening = s.ball.v.x * rx + s.ball.v.z * rz;
  if (opening < 0) return;
  if (startDive(f, s.elapsedSec)) s.events.push({ t: 'dive', fielder: f.charId });
}

function tryGrab(s: PlayState): void {
  if (s.heldBy !== null || s.throw || s.homeRun) return;
  const f = s.fielders[s.active];
  if (!canReach(f, s.ball.p, s.elapsedSec)) return;

  // ★ A FLY IS AN OUT ONLY BEFORE IT LANDS, which is a fact about the ball and
  // not a timer. v1 gates it on `CATCHABLE_TAIL` — "an airborne ball is
  // catchable in this last fraction of its flight" — a timing constant standing
  // in for the geometry `canReach` now has.
  const isFly = s.landedAtSec === null && s.ballPhase === 'flight';
  // The roll is drawn whether or not the glove is golden — see `sureHands`.
  const stuck = tryCatch(f, isFly ? 'fly' : 'grounder', s.rng.drop, s.tune.dropBase) || s.sureHands || f.sure === true;
  if (!stuck) {
    fumble(f, s.elapsedSec);
    s.ball = settleBallAt(s.ball, s.geo);
    s.ballPhase = 'atRest';
    s.events.push({ t: 'error', kind: isFly ? 'drop' : 'bobble', fielder: f.charId });
    if (isFly) s.landedAtSec = s.elapsedSec;
    s.pendingReelect = true;
    return;
  }

  secureBall(s, s.active);
  if (isFly) {
    s.flyCaught = true;
    s.events.push({ t: 'catch', fielder: f.charId });
    retireBatterOnCatch(s);
  } else {
    s.events.push({ t: 'pickup', fielder: f.charId });
  }
}

/**
 * A caught fly retires the batter; everyone else tags, holds, or is doubled off.
 *
 * ★ THE FREE RETURN WAS v1's KID RULE AND PR 12 DISCHARGES IT. The old note said
 * real tag-ups "need a send decision, so they belong with the game loop that has
 * a player in it" — the same claim `startDive` made before PR 10, and wrong for
 * the same reason. The send decision is `worthTaking`, which already exists and
 * already asks exactly this question: can this runner beat the ball to the next
 * bag. A tag-up is that question asked from a standing start on a base.
 *
 * Three outcomes, and none of them is new machinery:
 *
 *   - SETTLED ON A BAG. He may tag and go if `worthTaking` says the race is his
 *     and the bag ahead is free. A runner on third almost always goes, and
 *     `sim.tagUp` records why that is the ARM band talking rather than a choice:
 *     nobody on this roster can throw home from the outfield.
 *   - OFF THE BAG. He was mid-leg when the ball was caught, so he has to get
 *     back, and the ball can beat him there. That is the double-off.
 *   - THE BATTER. Out, as before.
 */
function retireBatterOnCatch(s: PlayState): void {
  // A catch retires the batter FIRST. No double-off or tag-up after out three.
  const batter = s.runners.find(r => r.charId === s.batterId)!;
  batter.done = 'out';
  recordOut(s, 1, batter.charId);
  for (const r of s.runners) {
    r.queued = false;
    if (r.done !== null) continue;

    // The runner must retouch the original bag even if they crossed another
    // base while the ball was in flight.
    if (!isSettled(r) || r.from !== r.startBase) {
      const home = r.startBase as 1 | 2 | 3;
      const backFt = dist(runnerPos(r), basePos(home));
      const mine = sprintTimeForFt(backFt, r.topFts, r.accelFtS2, r.speedFts);
      if (!halfHasThreeOuts(s) && mine > ballSecTo(s, home)) {
        r.done = 'out';
        recordOut(s, home, r.charId);
        continue;
      }
      r.to = r.from = home;
      settleRunner(r);
      continue;
    }
    if (halfHasThreeOuts(s)) continue;

    // On a bag: tag and go, or hold.
    const next = (r.from + 1) as Base;
    if (!r.hold && r.from < 4 && worthTaking(s, r, next) && baseIsOpen(s, r, next)) {
      send(s, r, next);
      continue;
    }
    settleRunner(r);
  }
}

function recordOut(s: PlayState, base: 1 | 2 | 3 | 4, runner: string): void {
  s.outs += 1;
  const retired = s.runners.find(r => r.charId === runner)!;
  retired.queued = false;
  const forced = isForced(s, retired);
  s.retirements.push({ base, runner, forced });
  if (halfHasThreeOuts(s) && forced) s.pendingRuns = undefined;
  s.events.push({ t: 'out', base, runner });
}

/** The third out ends the play — no fourth. */
function halfHasThreeOuts(s: PlayState): boolean {
  return s.outsBefore + s.outs >= 3;
}

// --- Throwing ---------------------------------------------------------------

/** How long this runner still needs, seconds, from where they actually are. */
function runnerSecTo(r: RunnerState): number {
  const left = remainingFt(r);
  if (left <= 0) return 0;
  const v = Math.max(r.speedFts, 1);
  return left / v;
}

/**
 * The highest bag where a throw can still beat a runner, or null.
 *
 * v1's `bestBeatableBase`, with its clamp: a retreating runner's `to` can be
 * below 1, and base 0 is not a throwable target.
 *
 * ★ NOR IS THE BAG HE IS STANDING ON. A throw to where the carrier already is
 * has a ~0 s flight, so it always "beats" the runner, and it is the one throw
 * that LOSES the out: for the instant the ball is in the air he holds nothing,
 * an unforced runner cannot be tagged, and `receiverAt` hands the ball straight
 * back for another release. The loop repeated every `RELEASE_SEC` until the
 * runner stepped on safe — 40 of 660 swept plays on the original roster, and the
 * longest play in the World 1 cast's sweep (`sim.playClock`). Within reach of
 * the bag he holds, and `carrierTouchesBags` takes the force or the tag.
 */
function bestBeatableBase(s: PlayState, from: Vec2, arm: number): 1 | 2 | 3 | 4 | null {
  let best: 1 | 2 | 3 | 4 | null = null;
  const releaseLeft = Math.max(0, s.heldAtSec + DEFENSE.RELEASE_SEC - s.elapsedSec);
  for (const r of s.runners) {
    if (r.done !== null || isSettled(r)) continue;
    if (r.to < 1 || r.to > 4) continue;
    const base = r.to as 1 | 2 | 3 | 4;
    if (dist(from, basePos(base)) <= reachFt()) continue;
    const flight = throwFlightSec(from, basePos(base), arm);
    if (flight === null) continue;
    if (releaseLeft + flight + PLAY.THROW_MARGIN_SEC >= runnerSecTo(r)) continue;
    if (best === null || base > best) best = base;
  }
  return best;
}

/**
 * A cutoff man for a bag this arm cannot reach: the teammate who minimises
 * (carrier -> them) + (them -> bag), both legs of which must be real throws.
 *
 * ★ AND THIS IS WHY THE RELAY EXISTS AT ALL. PR 5 measured that centre field to
 * first base is 129.7ft and 27 of 30 kids cannot throw it. v1 had to INVENT
 * `LIVE.RELAY` and gate it on a hand-picked 1.39 basepath legs, because "throw
 * DISTANCE provably cannot do this job: a coin-flip on a routine grounder needs
 * an 806px throw and the longest that exists is 418px". Here the cutoff is a
 * consequence of an arm, and nothing decides to have one.
 */
function pickCutoff(s: PlayState, from: Vec2, base: 1 | 2 | 3 | 4, arm: number): number | null {
  const bag = basePos(base);
  let best: number | null = null;
  let bestSec = Infinity;
  for (let i = 0; i < s.fielders.length; i++) {
    if (i === s.heldBy) continue;
    const f = s.fielders[i];
    const leg1 = throwFlightSec(from, f.p, arm);
    if (leg1 === null) continue;
    const leg2 = throwFlightSec(f.p, bag, f.arm);
    if (leg2 === null) continue;
    const total = leg1 + leg2;
    if (total < bestSec) {
      bestSec = total;
      best = i;
    }
  }
  return best;
}

function release(s: PlayState, target: ThrowTarget, at: Vec2, relayBase?: ThrowState['relayBase']): void {
  const carrier = s.fielders[s.heldBy!];
  const to = target.kind === 'base' ? basePos(target.base) : at;
  const flight = throwFlightSec(carrier.p, to, carrier.arm);
  if (flight === null) return;
  carrier.hasBall = false;
  s.queuedThrow = undefined;
  s.heldBy = null;
  s.throw = {
    target,
    from: { ...carrier.p },
    releasedAtSec: s.elapsedSec,
    ...(relayBase && { relayBase, relayContested: contested(s, relayBase) }),
    arrivesAtSec: s.elapsedSec + flight,
  };
  if (target.kind === 'base') {
    s.events.push({ t: 'throw', toBase: target.base, fielder: carrier.charId });
  } else {
    s.events.push({ t: 'relay', fielder: carrier.charId, to: s.fielders[target.idx].charId });
  }
  assignCover(s);
}

/** An active race, including a retreat. A settled runner is already safe. */
export function contested(s: PlayState, base: 1 | 2 | 3 | 4): boolean {
  return s.runners.some(r => r.done === null && r.to === base && !isSettled(r));
}

function queueThrow(s: PlayState, base: 1 | 2 | 3 | 4): void {
  const carrier = s.fielders[s.heldBy!];
  if (s.humanRunning === false || throwFlightSec(carrier.p, basePos(base), carrier.arm) !== null) s.queuedThrow = base;
}

/** Manual defense keeps a chosen base through a relay. A weak arm in deep
 * right can need two cutoffs. Every leg must be within reach and shorten the
 * remaining distance. If nobody is reachable, run it in until somebody is. */
export function manualRoute(s: PlayState) {
  if (s.humanRunning !== false || s.heldBy === null || s.throw) return null;
  const f = s.fielders[s.heldBy];
  const base = s.queuedThrow ?? bestBeatableBase(s, f.p, f.arm) ?? leadRunnerTarget(s);
  if (!base) return null;
  const bag = basePos(base);
  const gap = dist(f.p, bag);
  const direct = throwFlightSec(f.p, bag, f.arm);
  if (direct !== null) {
    // A first baseman with nobody covering used to throw repeatedly at
    // empty grass and retrieve the ball themselves. Touch the bag instead.
    const carry = gap <= reachFt() || (gap <= BASEPATH / 2 && receiverAt(s, bag) === null);
    return { base, carry, cutoff: null };
  }
  let cutoff: number | null = null;
  if (s.relayLegs < PLAY.RELAY_MAX_LEGS) {
    cutoff = pickCutoff(s, f.p, base, f.arm);
    if (cutoff === null && s.relayLegs + 1 < PLAY.RELAY_MAX_LEGS) {
      let remaining = gap;
      for (const [i, mate] of s.fielders.entries()) {
        const d = dist(mate.p, bag);
        if (d >= remaining || isFrozen(mate, s.elapsedSec) || throwFlightSec(f.p, mate.p, f.arm) === null) continue;
        cutoff = i;
        remaining = d;
      }
    }
  }
  return { base, cutoff, carry: cutoff === null, outOfRange: true };
}

function maybeThrow(s: PlayState, inputs: PlayInputs): void {
  if (s.heldBy === null || s.throw || s.phase === 'done') return;
  // ★ THE HUMAN PICKS A BAG, NOT A POWER — AND v2 HAS NO METER TO GIVE HIM.
  // v1 charges a throw, and `play.ts`'s own scope note used to list "the
  // throw-charge meter" among the deferred features. There is nothing to
  // charge: `release` computes flight from `throwFlightSec(from, to, arm)`,
  // and the arm is a MEASURED quantity (`sim.throwSpeed`), not a dial. v1
  // needed a meter because its throws were arbitrary.
  //
  // Out of range still means out of range — `release` returns without throwing
  // — so a player cannot will a ball across the diamond, and the relay stays a
  // consequence of the arm rather than a mechanic he can override.
  // ★ ROYA THROWS IT SOMEWHERE (`quirks.ts`). Whoever chose the bag — a
  // person's tap or the CPU's plan — a fielder who `strays` may send it to
  // another one her arm reaches. Rolled only when the chosen throw would
  // itself leave her hand, so a throw she cannot make is not re-rolled every
  // tick while she holds the ball.
  const carrier = s.fielders[s.heldBy];
  const aim = (base: 1 | 2 | 3 | 4): 1 | 2 | 3 | 4 => {
    const reaches = (b: 1 | 2 | 3 | 4) => throwFlightSec(carrier.p, basePos(b), carrier.arm) !== null;
    return carrier.strays && reaches(base) ? strayBase(base, s.rng.stray, reaches) : base;
  };
  const strayed = (asked: 1 | 2 | 3 | 4, base: 1 | 2 | 3 | 4): void => {
    if (base !== asked && s.throw) s.events.push({ t: 'stray', fielder: carrier.charId, toBase: base });
  };
  // Include a tap on the very tick of a pickup.
  if (s.heldAtSec === s.elapsedSec && inputs.throwTo) queueThrow(s, inputs.throwTo.base);
  if (s.elapsedSec - s.heldAtSec < DEFENSE.RELEASE_SEC) return;
  const plan = plannedThrow(s);
  if (plan?.target.kind === 'fielder') {
    s.relayLegs += 1;
    release(s, plan.target, plan.at, plan.relayBase);
    return;
  }
  if (!plan) {
    const route = manualRoute(s);
    if (!route?.carry || dist(carrier.p, basePos(route.base)) <= reachFt()) s.queuedThrow = undefined;
    return;
  }
  const base = aim(plan.target.base);
  release(s, { kind: 'base', base }, basePos(base));
  strayed(plan.target.base, base);
}

/** Read-only choice used by release and by the view during the transfer.
 * It is an intention, not a promised event: runners and human input can change
 * it before release. The view must never release a ball from this prediction. */
export function plannedThrow(s: PlayState): { target: ThrowTarget; at: Vec2; relayBase?: ThrowState['relayBase'] } | null {
  if (s.heldBy === null || s.throw || s.phase === 'done') return null;
  const carrier = s.fielders[s.heldBy];

  const route = manualRoute(s);
  if (route?.carry) return null;
  if (route && route.cutoff !== null) {
    const idx = route.cutoff;
    const at = { ...s.fielders[idx].p };
    return { target: { kind: 'fielder', idx, at }, at, relayBase: route.base };
  }

  // A tap on the carrier's own bag means touch it. Throwing to oneself
  // on every release prevents the tag and creates a needless rundown.
  if (s.queuedThrow && dist(carrier.p, basePos(s.queuedThrow)) <= reachFt()) return null;
  const base = s.queuedThrow ?? bestBeatableBase(s, carrier.p, carrier.arm);
  if (base !== null) {
    return { target: { kind: 'base', base }, at: basePos(base) };
  }

  // Nothing is beatable from here. If the ball is still out in the outfield,
  // getting it back in is the play — that is what the relay IS. The leg cap is
  // the infinite-relay guard.
  if (s.relayLegs >= PLAY.RELAY_MAX_LEGS) return null;
  const lead = leadRunnerTarget(s);
  if (lead === null) return null;
  if (throwFlightSec(carrier.p, basePos(lead), carrier.arm) !== null) return null; // in range, just not worth it
  const cutoff = pickCutoff(s, carrier.p, lead, carrier.arm);
  if (cutoff === null || cutoff === s.heldBy) return null;
  return { target: { kind: 'fielder', idx: cutoff, at: { ...s.fielders[cutoff].p } }, at: s.fielders[cutoff].p };
}

/**
 * How long the ball needs to reach `base`, seconds, counting the relay if the
 * carrier's arm cannot make it. `Infinity` when it simply cannot get there.
 *
 * ★ THIS REPLACES A HEURISTIC WITH AN ANSWER, and it is the v2 thesis applied to
 * baserunning. v1 sends a CPU runner when the ball is more than
 * `CPU_RUNNER_GREED_DIST` (180px, one basepath) from the next bag — a distance
 * standing in for a race, which cannot see that the kid holding it is 190ft away
 * with an arm that reaches 97. Here the runner asks the question directly, using
 * the same `throwFlightSec` the defence uses to decide whether to throw at all.
 * That is what makes a gap ball a DOUBLE: the outfielder has the ball and still
 * cannot do anything with it.
 */
function ballSecTo(s: PlayState, base: 1 | 2 | 3 | 4): number {
  if (s.throw) {
    if (s.throw.target.kind === 'base' && s.throw.target.base === base) {
      return Math.max(0, s.throw.arrivesAtSec - s.elapsedSec);
    }
    // In the air to somewhere else: whoever takes it has to throw again.
    const at = s.throw.target.kind === 'base' ? basePos(s.throw.target.base) : s.throw.target.at;
    return (
      Math.max(0, s.throw.arrivesAtSec - s.elapsedSec) +
      DEFENSE.RELEASE_SEC +
      throwOrRelaySec(s, at, base, 5)
    );
  }
  if (s.heldBy !== null) {
    const c = s.fielders[s.heldBy];
    const releaseLeft = Math.max(0, s.heldAtSec + DEFENSE.RELEASE_SEC - s.elapsedSec);
    return deliverySec(s, c, c.p, base, releaseLeft);
  }
  // A new cutoff can be visible a full election before control switches.
  // Use that kid's legs AND arm for the runner's decision and the prompt.
  // A reachable point still has to wait for the ball on the trace clock.
  const cutoff = s.humanRunning && s.ballPhase !== 'atRest' && !isCatchableFly(s);
  const ch = s.fielders[cutoff ? s.chase.index : s.active];
  const at = s.ballPhase === 'atRest' ? s.ball.p
    : cutoff ? chaseTarget(s.trace, s.ball.p, s.chase, false)
    : s.humanRunning && base === 4 && s.chase.index === s.active
      ? chaseTarget(s.trace, s.ball.p, s.chase, true) : s.trace.settle;
  const gap = Math.max(0, dist(ch.p, at) - reachFt());
  const arrival = cutoff && Number.isFinite(s.chase.sec) ? s.traceAtSec + s.chase.sec - s.elapsedSec : 0;
  const get = Math.max(arrival, sprintTimeForFt(gap, ch.topFts, ch.accelFtS2, ch.speedFts));
  if (s.humanRunning) return get + deliverySec(s, ch, at, base, DEFENSE.RELEASE_SEC);
  return get + DEFENSE.RELEASE_SEC + throwOrRelaySec(s, at, base, ch.arm);
}

/** A player’s optional advance starts a tag chase. The carrier can run
 * into range during the transfer, even if no cutoff is reachable now.
 * At maximum range the ball leaves at 45°, so horizontal speed is v/√2. */
function deliverySec(s: PlayState, f: FielderState, from: Vec2, base: 1 | 2 | 3 | 4, release: number): number {
  const throwSec = release + throwOrRelaySec(s, from, base, f.arm);
  if (!s.humanRunning) return throwSec;
  const range = maxThrowFt(f.arm);
  const gap = dist(from, basePos(base)) - range;
  if (gap <= 0) return throwSec;
  const carry = sprintTimeForFt(gap, f.topFts, f.accelFtS2, f.speedFts);
  const flight = Math.SQRT2 * range / throwSpeedFts(f.arm);
  return Math.min(throwSec, Math.max(release, carry) + flight);
}

/** A direct throw if the arm reaches, otherwise one through a cutoff man. */
function throwOrRelaySec(s: PlayState, from: Vec2, base: 1 | 2 | 3 | 4, arm: number): number {
  const bag = basePos(base);
  const direct = throwFlightSec(from, bag, arm);
  if (direct !== null) return direct;
  const cut = pickCutoff(s, from, base, arm);
  if (cut === null) return Infinity;
  const mate = s.fielders[cut];
  const l1 = throwFlightSec(from, mate.p, arm);
  const l2 = throwFlightSec(mate.p, bag, mate.arm);
  if (l1 === null || l2 === null) return Infinity;
  return l1 + DEFENSE.RELEASE_SEC + l2;
}

/** The bag the lead runner is heading for — where the ball wants to go. */
function leadRunnerTarget(s: PlayState): 1 | 2 | 3 | 4 | null {
  let best: 1 | 2 | 3 | 4 | null = null;
  for (const r of s.runners) {
    if (r.done !== null || isSettled(r)) continue;
    if (r.to < 1 || r.to > 4) continue;
    const base = r.to as 1 | 2 | 3 | 4;
    if (best === null || base > best) best = base;
  }
  return best;
}

/**
 * A throw lands.
 *
 * ★ THE `kind: 'fielder'` BRANCH RETURNS BEFORE THE RUNNER LOOP. Nobody can be
 * put out on a throw to a teammate, and v1 is emphatic about this: "That return
 * is the whole safety argument for the mechanic; do not restructure it away."
 */
function arriveThrow(s: PlayState): boolean {
  const th = s.throw!;
  s.throw = null;

  if (th.target.kind === 'fielder') {
    const receiver = s.fielders[th.target.idx];
    if (isFrozen(receiver, s.elapsedSec) || dist(receiver.p, th.target.at) > reachFt()) {
      // The cutoff man moved off the spot the throw was aimed at. Live ball.
      loosenAt(s, th.target.at);
      return true;
    }
    secureBall(s, th.target.idx);
    // Finish the leg to the cutoff even after a run scores. Reassess
    // the next leg on receipt, including a new runner racing to the bag.
    if (th.relayBase && (!th.relayContested || contested(s, th.relayBase))) s.queuedThrow = th.relayBase;
    return false;
  }

  const bag = basePos(th.target.base);
  const idx = receiverAt(s, bag);
  if (idx === null) {
    // Nobody covering: the throw skips past the bag and the ball is live. This
    // is an overthrow, and it is EARNED — v1 instead snaps a fielder onto the
    // bag from up to 46ft away, which is a teleport wearing a radius.
    loosenAt(s, bag);
    return true;
  }
  secureBall(s, idx);

  for (const r of s.runners) {
    if (halfHasThreeOuts(s)) break;
    if (r.done !== null || isSettled(r)) continue;
    if (r.to !== th.target.base) continue;
    if (!isForced(s, r)) continue; // an unforced runner must be TAGGED
    r.done = 'out';
    recordOut(s, th.target.base, r.charId);
  }
  return false;
}

/** Whoever is standing at the bag and able to take it. */
function receiverAt(s: PlayState, bag: Vec2): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (let i = 0; i < s.fielders.length; i++) {
    const f = s.fielders[i];
    if (isFrozen(f, s.elapsedSec)) continue;
    const d = dist(f.p, bag);
    if (d <= reachFt() && d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Put a live ball on the ground at `p`, clamped and re-elected. */
function loosenAt(s: PlayState, p: Vec2): void {
  s.ball.p.x = p.x;
  s.ball.p.z = p.z;
  s.ball.p.y = 0;
  s.ball.v = { x: 0, y: 0, z: 0 };
  s.ball.w = { x: 0, y: 0, z: 0 };
  s.ball = settleBallAt(s.ball, s.geo);
  s.ballPhase = 'atRest';
  s.heldBy = null;
  for (const f of s.fielders) f.hasBall = false;
}

// --- Runners ----------------------------------------------------------------

// When a fast runner beats a slower batter to the plate, there may
// still be a third out at first. Keep identities in crossing order until
// the force clears. A later tag (not a force) preserves runs already in.
function confirmRuns(s: PlayState): void {
  if (!s.pendingRuns) return;
  if (s.phase !== 'done' && s.runners.some(r => r.done === null && isForced(s, r))) return;
  for (const runner of s.pendingRuns) {
    s.runs += 1;
    s.events.push({ t: 'score', runner });
  }
  s.pendingRuns = undefined;
}

function moveRunners(s: PlayState, dtSec: number): void {
  for (const r of s.runners) {
    if (r.done !== null) continue;
    // Home is provisional until the fly lands or is dropped. A caught
    // fly still requires a return to the original bag, even on a long hang.
    const step = stepRunner(r, dtSec, s.elapsedSec, s.landedAtSec !== null || s.flyCaught);
    if (step !== 'arrived') continue;
    r.turnPending = false;
    if (r.done === 'scored') {
      (s.pendingRuns ??= []).push(r.charId);
    } else {
      const at = Math.max(1, Math.min(3, r.from)) as 1 | 2 | 3;
      s.events.push({ t: 'safe', base: at, runner: r.charId });
      if (r.queued) {
        r.queued = false;
        send(s, r, (at + 1) as Base);
      } else {
        maybeRoundBag(s, r);
      }
    }
  }
}

/**
 * Is this runner standing on a bag (untaggable) rather than between them?
 *
 * ★ ASKED OF THE RUNNER'S OWN LEG, never "near any base coordinate" — v1's
 * comment: "home is both base 0 and base 4, so a blanket scan let a runner
 * steaming toward the plate count as sheltered before they'd touched it". In v2
 * this needs no radius at all, because a leg-parameterised runner either has
 * `to === from` or does not.
 */
function onABag(r: RunnerState): boolean {
  return isSettled(r) && r.from >= 1 && r.from <= 3;
}

/** A force only applies to the first leg. A faster teammate touching
 * the bag behind you maintains the force. Retiring that teammate lifts it. */
export function isForced(s: PlayState, r: RunnerState): boolean {
  if (s.flyCaught || r.from !== r.startBase) return false;
  for (let b = 0; b < r.startBase; b++) {
    if (!s.runners.some(o => o.startBase === b && o.done !== 'out')) return false;
  }
  return true;
}

/**
 * The carrier jogging onto a bag is the same as a throw beating a runner there;
 * the carrier reaching an off-bag runner is a tag.
 *
 * ★ THE TAG IS `reachFt()`, NOT A CONSTANT OF ITS OWN. v1's `RUN2.TAG_RADIUS` is
 * 26px = 8.7ft, a tag from nine feet away, and it exists as a separate number
 * only because v1 had no single place for "how far a kid can reach". This one
 * rule is also what makes rundowns happen with no special-case state.
 */
function carrierTouchesBags(s: PlayState): void {
  if (s.heldBy === null) return;
  const carrier = s.fielders[s.heldBy];
  for (const base of [1, 2, 3, 4] as const) {
    if (halfHasThreeOuts(s)) return;
    if (dist(carrier.p, basePos(base)) > reachFt()) continue;
    for (const r of s.runners) {
      if (halfHasThreeOuts(s)) return;
      if (r.done !== null || isSettled(r) || r.to !== base) continue;
      if (!isForced(s, r)) continue;
      r.done = 'out';
      recordOut(s, base, r.charId);
    }
  }
  for (const r of s.runners) {
    if (halfHasThreeOuts(s)) return;
    if (r.done !== null || onABag(r)) continue;
    if (dist(carrier.p, runnerPos(r)) > reachFt()) continue;
    r.done = 'out';
    recordOut(s, Math.max(1, Math.min(4, r.to)) as 1 | 2 | 3 | 4, r.charId);
  }
}

/**
 * CPU baserunning.
 *
 * Lead runner first, so nobody piles into a base a teammate is claiming —
 * `startLeg` refuses an occupied bag, and asking in the wrong order means the
 * trailing runner holds when the lead one was about to vacate.
 */
function decideRunning(s: PlayState, inputs: PlayInputs): void {
  if (s.flyCaught || s.homeRun) return;
  const loose = s.heldBy === null && !s.throw;
  const landed = !isCatchableFly(s);
  // Nobody has picked it up in forever? Kids notice. Everybody goes. (v1's
  // `CPU_RUNNER_PATIENCE_MS`, which exists so a play cannot stall with a live
  // ball on the grass and nine kids politely waiting.)
  const unattended =
    loose && s.landedAtSec !== null && s.elapsedSec - s.landedAtSec > PLAY.RUNNER_PATIENCE_SEC;

  const settled = s.runners
    .filter((r) => r.done === null && isSettled(r) && r.from > 0)
    .sort((a, b) => b.from - a.from);

  for (const r of settled) {
    if (!mayBeSent(r, s.elapsedSec) && inputs.sendRunner !== r.charId) continue;
    const next = Math.min(4, r.from + 1) as Base;
    // ★ A HELD RUNNER STAYS, UNLESS HE IS FORCED. Holding a forced runner is not
    // a decision a player is allowed to make — the batter is coming and the bag
    // is his, which is what `isForced` means. v1 draws the same line.
    if (r.hold && !isForced(s, r)) continue;
    // ★ A SENT RUNNER GOES WITHOUT ASKING `worthTaking`. The CPU declines races
    // it projects to lose; a person is allowed to gamble, and being thrown out
    // is the cost. `send` still refuses an occupied bag, because that guard is
    // about traffic rather than judgement — two runners on one base does not
    // read as a baserunning bug, it reads as a runner VANISHING.
    if (inputs.sendRunner === r.charId) {
      send(s, r, next);
      continue;
    }
    // With two out, a catch ends the half. A forced runner gains nothing
    // by waiting to tag. Scoring still waits for the catch/force decision.
    if (isForced(s, r) && (landed || (s.humanRunning && s.outsBefore === 2))) {
      send(s, r, next);
      continue;
    }
    if (!landed) continue;
    // Patience is a CPU fallback. A player's optional advance must still
    // beat the expected throw after a long chase, including after a drop.
    if ((unattended && !s.humanRunning) || worthTaking(s, r, next)) send(s, r, next);
  }

  // ★ AND A RUNNER ALREADY MOVING CAN BE TURNED BACK. `reverseLeg` owns the two
  // v1 bugs `defense.fielderSpeed.exposed` found — it refuses `from <= 0`, so a
  // batter-runner cannot be turned toward the plate — and it costs the runner
  // his speed, which is what makes the decision a real one.
  // Retain the most recent direction through the cooldown. A second
  // tap toward the current destination cancels the pending turn.
  for (const r of s.runners) {
    if (r.done !== null || isSettled(r)) continue;
    if (inputs.holdRunner === r.charId) r.turnPending = r.to > r.from && !isForced(s, r);
    if (inputs.sendRunner === r.charId) r.turnPending = r.to < r.from;
    if (!r.turnPending || !mayReverse(r, s.elapsedSec)) continue;
    r.turnPending = false;
    if (baseIsOpen(s, r, r.from) && !isForced(s, r)) reverseLeg(r, s.elapsedSec);
  }
}

/**
 * Send them, and say so. Every leg in the sim begins here.
 *
 * ★ THE OCCUPANCY CHECK LIVES AT THIS LEVEL, not in `runners.ts`, and that is
 * the layering rather than an accident: `startLeg` is handed ONE runner and
 * cannot see the traffic. v1 puts the same guard in its own `startLeg` because
 * its runners live in the reducer — "Start a runner's next leg if the base ahead
 * is genuinely open", covering both "someone is running there" and "someone is
 * standing there".
 *
 * Leaving it out does not look like a baserunning bug. It looks like a runner
 * VANISHING: two kids settle on second, `finishPlay` writes one `baseIds` entry,
 * and the fold into the inning is handed a play that started with two runners
 * and returned one. Caught by the accounting sweep, which is the only thing that
 * could have caught it.
 */
function send(s: PlayState, r: RunnerState, to: Base): void {
  if (!baseIsOpen(s, r, to)) return;
  if (startLeg(r, to)) s.events.push({ t: 'run', runner: r.charId });
}

/** Is `to` genuinely free — nobody standing on it, nobody claiming it? */
export function baseIsOpen(s: PlayState, r: RunnerState, to: Base): boolean {
  if (to >= 4) return true; // home takes everybody
  for (const o of s.runners) {
    if (o === r || o.done !== null) continue;
    if (o.to === to) return false; // running there, or settled on it
  }
  return true;
}

/**
 * Preview one optional extra leg. Include the ground still to cover on
 * this leg and the runner’s momentum. A tap can override a risky race.
 */
export function extraBaseRisk(s: PlayState, target?: number): { base: 2 | 3 | 4; risky: boolean } | null {
  if (!s.humanRunning || s.phase !== 'live' || s.homeRun || s.foul || s.trace.leftPark || s.flyCaught) return null;
  const fly = isCatchableFly(s);
  // The headline gives a single suggestion. A button needs the risk of
  // its own leg, even for a runner waiting on a bag or a fly still aloft.
  if (!target && (fly || s.runners.some(r => r.queued))) return null;
  const runner = s.runners.find(r => !r.done && r.to > 0 && r.to < 4 && !r.turnPending &&
    (target ? r.to + 1 === target && r.to >= r.from : r.to > r.from) &&
    baseIsOpen(s, r, (r.to + 1) as Base));
  if (!runner) return null;
  const base = (runner.to + 1) as 2 | 3 | 4;
  if (fly || isSettled(runner)) return { base, risky: fly || !worthTaking(s, runner, base) };
  const distance = remainingFt(runner) + dist(basePos(runner.to), basePos(base));
  const time = sprintTimeForFt(distance, runner.topFts, runner.accelFtS2, runner.speedFts);
  return { base, risky: time + PLAY.THROW_MARGIN_SEC >= ballSecTo(s, base) };
}

/**
 * Would this runner beat the ball to the next bag?
 *
 * Asked from a standing start, with the same margin the defence uses when it
 * decides whether to throw — so the two sides of the race are measured the same
 * way and a runner cannot be sent into an out the defence could see coming.
 */
function worthTaking(s: PlayState, r: RunnerState, next: Base): boolean {
  const legFt = dist(basePos(r.from), basePos(next));
  const mine = sprintTimeForFt(legFt, r.topFts, r.accelFtS2);
  return mine + PLAY.THROW_MARGIN_SEC < ballSecTo(s, next as 1 | 2 | 3 | 4);
}

/**
 * ★ ROUNDING THE BAG. A runner who touches a base with the ball still out of
 * play keeps going, and this is the ONLY place a leg starts without the dwell —
 * because the dwell models a decision made standing on a bag, and this decision
 * is made at full speed several strides before reaching it.
 *
 * Without it every ball in the gap is a single: the batter reaches first at
 * 4.2s, the outfielder has the ball 190ft away by then, and a runner who has to
 * come to a stop and think has already given up the base he was going to take.
 * `runners.ts` keeps momentum through a bag precisely so this can exist.
 */
function maybeRoundBag(s: PlayState, r: RunnerState): void {
  if (r.hold || s.flyCaught || s.homeRun || r.done !== null || r.from < 1 || r.from >= 3) return;
  const next = (r.from + 1) as Base;
  if (worthTaking(s, r, next) && baseIsOpen(s, r, next)) send(s, r, next);
}

// --- Termination ------------------------------------------------------------

function checkTermination(s: PlayState): void {
  if (s.phase === 'done') return;

  if (halfHasThreeOuts(s)) return endPlay(s);

  if (s.foul) {
    // Nobody moves on a foul. Runners go back to where the pitch found them —
    // which is why `RunnerState` carries `startBase` at all.
    for (const r of s.runners) {
      if (r.done !== null) continue;
      r.from = r.startBase;
      r.to = r.startBase;
      r.alongFt = 0;
      r.legFt = 0;
      r.speedFts = 0;
    }
    return endPlay(s);
  }

  if (s.homeRun) {
    // Everybody trots. The ball is not coming back.
    for (const r of s.runners) {
      if (r.done !== null) continue;
      r.done = 'scored';
      s.runs += 1;
      s.events.push({ t: 'score', runner: r.charId });
    }
    s.events.push({ t: 'homeRun' });
    return endPlay(s);
  }

  // A loose ball needs collecting only while someone can still advance
  // or be retired. On human defence, a late relay after the final score
  // has no play left either. A pending force always keeps the play live.
  const lastScore = s.humanRunning === false && s.events.some(e => e.t === 'score');
  if (s.heldBy === null && (!s.throw || lastScore) && s.landedAtSec !== null && s.runners.every(r => r.done !== null)) {
    return endPlay(s);
  }

  if (s.elapsedSec >= PLAY.MAX_PLAY_SEC) {
    // Never stall: stragglers settle safely on the base behind them. The rule
    // lives in `runners.ts` (`settleBase` uses min(from, to), not from) because
    // that is where v1's bug was.
    for (const r of s.runners) if (r.done === null) settleRunner(r);
    return endPlay(s);
  }

  // ★ A batter still standing at the plate is NOT settled: ending here would
  // record no base and no out for them, and they would vanish from the inning.
  //
  // ★ AND THERE IS NO DWELL HERE, which was a real decision rather than an
  // omission. An earlier version required every runner to have stood on their
  // bag for `RUN.BASE_DWELL_SEC` before the play could end, because ending on
  // the tick a runner arrived made every ball in the gap a single. That is a
  // true problem with the wrong fix: the decision to take another base is made
  // at full speed several strides out, not standing on the bag, and
  // `maybeRoundBag` is where it belongs. Once it moved there the dwell guard
  // stopped changing any outcome — verified by deleting it — so it is deleted.
  // A guard that no test can distinguish from its absence is the thing this
  // project keeps finding in v1.
  const everyoneSettled = s.runners.every((r) => r.done !== null || (isSettled(r) && r.from > 0));
  if (everyoneSettled && s.heldBy !== null) {
    // A safe call at a different bag must not cancel an explicit throw
    // during transfer or at a cutoff. Expired races were cleared above.
    // Only wait for a real throw, never a carry or another decision.
    if (s.humanRunning === false && s.queuedThrow && !s.flyCaught &&
        s.runners.some(r => r.done === null) && plannedThrow(s)) return;
    // Keep the human decision open after an outfield pickup, even if the
    // defence has no throw worth making. Never extend a catch or empty play.
    const carrier = s.fielders[s.heldBy];
    const edge = dist(SECOND, HOME);
    const outfielder = carrier.position === 'LF' || carrier.position === 'CF' || carrier.position === 'RF';
    const deep = dist(carrier.p, HOME) > edge;
    if (s.humanRunning && !s.flyCaught && s.runners.some(r => r.done === null) && (deep || outfielder)) {
      if (s.elapsedSec - s.heldAtSec < PLAY.OUTFIELD_DECISION_SEC) return;
      if (!deep) return endPlay(s);
      // A routine return must still be a real throw within this kid's range.
      // Keep the ordinary relay budget even if the receiver moves away.
      const idx = s.fielders.findIndex(f => dist(f.p, HOME) <= edge &&
        !isFrozen(f, s.elapsedSec) && throwFlightSec(carrier.p, f.p, carrier.arm) !== null);
      if (idx >= 0 && s.relayLegs < PLAY.RELAY_MAX_LEGS) {
        const at = { ...s.fielders[idx].p };
        s.relayLegs++;
        release(s, { kind: 'fielder', idx, at }, at);
        return;
      }
    }
    endPlay(s);
  }
}

function endPlay(s: PlayState): void {
  s.phase = 'done';
  confirmRuns(s);
  s.queuedThrow = undefined;
  for (const r of s.runners) r.queued = false;
  s.events.push({ t: 'playOver' });
}

// --- The outcome ------------------------------------------------------------

export function finishPlay(s: PlayState): PlayOutcome {
  const bases: [boolean, boolean, boolean] = [false, false, false];
  const baseIds: [string | null, string | null, string | null] = [null, null, null];
  for (const r of s.runners) {
    if (r.done === 'out' || r.done === 'scored') continue;
    // Belt-and-braces, the same one v1 carries: a live runner still at base 0
    // would be reported on no base and not out, and the fold into the inning
    // would silently DELETE them. Nothing should reach here at 0; if anything
    // does, the batter reached first rather than evaporating.
    const at = r.from <= 0 ? 1 : r.from;
    if (at >= 1 && at <= 3) {
      bases[at - 1] = true;
      baseIds[at - 1] = r.charId;
    }
  }
  const batter = s.runners[s.runners.length - 1];
  return {
    outs: s.outs,
    retirements: s.retirements,
    runs: s.runs,
    bases,
    baseIds,
    batterOut: batter.done === 'out',
    flyCaught: s.flyCaught,
    foul: s.foul,
    description: describePlay(s),
  };
}

function describePlay(s: PlayState): string {
  if (s.foul) return 'FOUL BALL!';
  const head = s.homeRun
    ? 'HOME RUN!'
    : s.outs >= 2
      ? 'DOUBLE PLAY!'
      : s.flyCaught
        ? 'CAUGHT IT!'
        : s.outs === 1
          ? 'OUT!'
          : 'SAFE!';
  return s.runs > 0 ? `${head}\n+${s.runs} RUN${s.runs > 1 ? 'S' : ''}!` : head;
}
