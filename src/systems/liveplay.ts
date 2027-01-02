// ---------------------------------------------------------------------------
// The live-play sim. PURE — no Phaser. A batted ball becomes a little
// real-time race: the ball flies/rolls, one fielder chases it (steered by the
// player's pointer on defense, by a CPU policy on offense), runners leg it
// around the bases, and throws race runners to bags. Outs EMERGE here instead
// of being pre-rolled.
//
// The scene calls stepLivePlay() every frame with the player's inputs and
// renders whatever the state says — it never decides an outcome. The playground
// rule set is deliberately simple for ages 4-8:
//   - catch a fly before it lands  -> batter's out, runners walk back free
//   - ball reaches a base before a runner running there -> that runner's out
//   - a runner standing safe on a base can never be put out
// ---------------------------------------------------------------------------

import { LIVE, ERRORS, RUN2, JUICE } from '../config';
import type { Launch } from './atbat';
import type { LiveParams } from './mode';
import { electChaser, predictLoosePath, shouldSwitch, type PathSample } from './fielding';
import {
  HOME,
  BASE_COVER,
  BASEPATH_PX,
  DEFAULT_GEOMETRY,
  basePos,
  clampToField,
  dist,
  fenceNormalAt,
  fenceYAtX,
  lerpVec,
  moveToward,
  type FieldGeometry,
  type PositionId,
  type Vec,
} from './geometry';
import { alignedSpot, type Alignment } from './alignment';

/**
 * How far inside the fence a RESTING ball is clamped. Smaller than the
 * fielders' FIELD_MARGIN (14) on purpose — a ball may die a little nearer the
 * wall than a kid can stand — but the gap (10px) must stay well under
 * PICKUP_RADIUS so the ball is always retrievable. See `settleBallAt`.
 */
const BALL_SETTLE_MARGIN = 4;

/** 0 = at the plate (the batter), 1-3 = the bases, 4 = home / scored. */
export type Base = 0 | 1 | 2 | 3 | 4;

export interface FielderState {
  position: PositionId;
  charId: string;
  pos: Vec;
  /** The spot this fielder returns to / stands at. */
  home: Vec;
  hasBall: boolean;
  /** This kid's stats: chase speed, glove (drop resistance), arm (wild resistance). */
  speed: number;
  glove: number;
  arm: number;
  /** Chance one of this kid's throws goes to a base nobody chose
   *  (`quirks.wrongBaseChance` — Roya). Absent or 0 for everyone else. */
  wrongBase?: number;
  /** Never drops or bobbles — no roll at all (`quirks.sureHands`). */
  sure?: boolean;
  /** Catch and pickup reach multiplier (`quirks.reachMultFor` — Sonny). */
  reach?: number;
  /** Throw-speed multiplier (`quirks.cannonFor`). Above 1 is a Cannon: never
   *  wild, and she throws at the bag from any depth instead of relaying. */
  cannon?: number;
  /** After a drop/bobble the kid is flustered until this `elapsed` time. */
  fumbleUntil: number;
  /** Mid-dive until this `elapsed` time (reach bonus active). Human chaser only. */
  diveUntil?: number;
  /** Face-down after an empty dive (render cue; the freeze itself is fumbleUntil). */
  diveDown?: boolean;
}

export interface RunnerState {
  /** A hold lasts until another order or a force, even after touching the bag. */
  hold?: boolean;
  /** Round the next bag once, unless held, retired or forced to tag up. */
  queued?: boolean;
  /** Reason for this optional extra base, only on the current automatic leg. */
  autoAdvance?: 'deep' | 'relay';
  charId: string;
  isBatter: boolean;
  /** Base occupied when the play began (0 for the batter). */
  startBase: Base;
  /** Last base safely touched. Settled when `to === from`. */
  from: Base;
  to: Base;
  /** 0..1 along the from→to leg. */
  progress: number;
  /** ms for the current leg (set when a leg starts). */
  legMs: number;
  /** px/s. */
  speed: number;
  pos: Vec;
  /** Kid mode: walking back to startBase after a caught fly — can't be put out. */
  returning: boolean;
  /** No tag ever lands on this runner (`quirks.neverTagged` — Ollie). A ball
   *  that beats him to a bag still retires him. */
  untaggable?: boolean;
  /**
   * Main mode: retreating to startBase after a caught fly (a real tag-up —
   * CAN be doubled off). Retreat legs run with `to < from`. Cleared on touch.
   */
  tagging?: boolean;
  /** Main mode: take off the moment the tag-up completes (a queued sac-fly send). */
  goAfterTag?: boolean;
  /** When this runner last TOUCHED a bag (ms) — gates the settle dwell. */
  touchedAt?: number;
  /** When this runner was last turned around (ms) — gates the CPU panic rule. */
  reversedAt?: number;
  done: 'safe' | 'out' | 'scored' | null;
}

export interface BallState {
  /** Ground-plane (shadow) position. */
  pos: Vec;
  /** 0..1 arc height cue for the renderer (0 on the ground). */
  height: number;
  phase: 'flight' | 'rolling' | 'held' | 'thrown';
  heldBy: number | null; // fielder index
  /** Flight (off the bat): elapsed/total ms. */
  flightT: number;
  flightMs: number;
  /** Rolling: current speed + fixed deceleration reference. */
  rollV: number;
  rollTotal: number;
  /**
   * Diminishing hops after a fly/liner lands (rolling phase, before the
   * decel roll): remaining hops, ground speed px/s, unit direction, elapsed/
   * total ms of the current hop, and its peak height cue.
   */
  hop?: { n: number; v: number; dir: Vec; t: number; ms: number; h: number };
  /** A live throw. `wild` = it will sail past the target (rolled at launch). */
  throw?: { target: ThrowTarget; from: Vec; t: number; totalMs: number; wild?: boolean };
}

/**
 * What a throw is aimed at: a BAG (an out is possible) or a TEAMMATE (a relay —
 * nobody can be put out on it).
 *
 * A discriminated union on purpose. Every consumer has a genuinely different
 * answer for the two cases, so this turns each one into a compile error instead
 * of a silent wrong answer — and `arriveThrow`'s fielder branch returns BEFORE
 * the runner loop, which is the whole reason a relay can never record an out.
 * `at` freezes the aim point at RELEASE: a throw does not home on a moving
 * cutoff man.
 */
export type ThrowTarget =
  | { kind: 'base'; base: 1 | 2 | 3 | 4 }
  | { kind: 'fielder'; idx: number; at: Vec };

/** The bag a throw is aimed at, or null for a relay. */
function throwBase(t: ThrowTarget): 1 | 2 | 3 | 4 | null {
  return t.kind === 'base' ? t.base : null;
}

export type LivePhase = 'live' | 'done';

export type LiveEvent =
  | { t: 'catch'; fielder: string }
  | { t: 'pickup'; fielder: string }
  | { t: 'land' }
  | { t: 'error'; kind: 'drop' | 'bobble' | 'wild'; fielder: string }
  | { t: 'wrongBase'; fielder: string; toBase: 1 | 2 | 3 | 4 }
  | { t: 'fenceThrow'; fielder: string; toBase: 1 | 2 | 3 | 4 } // a Cannon, from the outfield, straight at a bag
  | { t: 'dive'; fielder: string } // the lunge started
  | { t: 'diveMiss'; fielder: string } // came up empty — kid eats grass
  | { t: 'bonk' } // the ball smacked a venue obstacle (the sandlot oak)
  | { t: 'carom' } // the ball rebounded off the outfield fence — play it!
  | { t: 'throw'; toBase: 1 | 2 | 3 | 4; fielder?: string }
  // A relay leg: outfielder -> cutoff man. Deliberately NOT an overloaded
  // 'throw' with an optional base — `expectLegalRunners` asserts every throw
  // event carries a base 1-4, and a relay has none.
  | { t: 'relay'; fielder?: string; to: string }
  | { t: 'out'; base: 1 | 2 | 3 | 4; runner: string }
  | { t: 'safe'; base: 1 | 2 | 3 | 4; runner: string }
  | { t: 'score'; runner: string }
  | { t: 'run'; runner: string }
  | { t: 'playOver' };

export interface LivePlayState {
  turbo?: boolean;
  /** Which side the HUMAN plays: 'defense' = fielding, 'offense' = running. */
  mode: 'defense' | 'offense';
  phase: LivePhase;
  launch: Launch;
  ball: BallState;
  fielders: FielderState[];
  /** Index of the chasing fielder (player-steered or CPU-driven). */
  active: number;
  /** Where the chaser is headed to meet a loose ball, and when (see fielding.ts). */
  chase?: { point: Vec; ms: number };
  /** Original landing ring while the defender keeps a drag on it through a bounce. */
  heldLanding?: Vec;
  /** A nearby bag's own defender can carry the ball there on a base tap. */
  carryTo?: 1 | 2 | 3 | 4;
  /** Keep explaining an overthrow until somebody recovers the ball. */
  wildLoose?: boolean;
  /**
   * Set by whatever put the ball somewhere new (landing, carom, bonk, fumble,
   * wild throw); consumed once per tick by `stepLivePlay`, which is where
   * `params` is in scope to re-run the election.
   */
  reelect?: boolean;
  /** When the chaser last changed hands (ms) — gates the switch cooldown. */
  electedAt: number;
  /** When the player last actively steered (ms) — gates the magnet idle takeover. */
  lastSteerAt: number;
  runners: RunnerState[];
  outsBefore: number;
  outs: number;
  runs: number;
  pendingRuns?: string[];
  /** A teammate was forced out. Remember it before marking the runner out
   *  removes the force, even if the batter already touched first. */
  forcedRunnerOut?: boolean;
  flyCaught: boolean;
  elapsed: number;
  /** elapsed value when the ball was last secured (for throw-delay timers). */
  heldAt: number;
  /** elapsed value when the ball reached the ground (0 for grounders). */
  landedAt: number;
  /** elapsed value when a fly was caught (0 if none) — opens the sac-fly window. */
  catchAt: number;
  /** The venue's ground/obstacles (default: the park). */
  geo: FieldGeometry;
  /**
   * An in-progress cutoff relay (CPU defense, CLASSIC only). Set once per play
   * when the ball is secured out in the outfield; see `beginRelay`.
   */
  relay?: RelayState;
  /** Events emitted THIS tick — the scene drains them for SFX/juice. */
  events: LiveEvent[];
}

export interface RelayState {
  /** Fielder index of the cutoff man. */
  cutoff: number;
  /** Where the cutoff man sets up (frozen at arm time). */
  spot: Vec;
  /** Legs completed. Capped at LIVE.RELAY.MAX_LEGS. */
  legs: number;
  /** The ball is back in the infield; the defense stops chasing this play. */
  delivered: boolean;
  /**
   * THE LOOK-BACK RULE. charIds of runners who were MID-LEG the moment the ball
   * came home. They finish that leg uncontested — the defense has conceded it,
   * exactly as BB2001's does (a 17.3s play in which OUTS never changes and no
   * throw is ever attempted). Anyone SENT AFTER delivery is fair game: the
   * pitcher has the ball and running on it is a real decision, not a free base.
   *
   * Without this the relay buys nothing. The ball lands back on the mound at
   * ~4470ms, `bestBeatableBase` sees the batter running to second, and
   * MOUND->SECOND is 118px (286ms) against a 4197ms leg — so the pitcher guns
   * him down every single time and a gap ball is still just a single.
   *
   * Stored as (runner, DESTINATION) pairs, not bare ids: the concession covers
   * the ONE leg they were already running, and expires the moment they touch
   * that bag. Keyed on the id alone it never expires, the defense stops playing
   * for the rest of the play, and a gap ball becomes an inside-the-park run.
   */
  committed: { id: string; to: Base }[];
}

export interface LiveInputs {
  /** Defense: where the kid wants the chasing fielder to go. */
  pointer?: Vec;
  /**
   * Defense: is the pointer steering (moving, or held on target)?
   * Omitted = treat a present pointer as active, so callers that
   * don't track staleness behave exactly as before. A stale pointer lets the
   * 'auto' assist take over.
   */
  pointerActive?: boolean;
  /** Defense: a released throw (power 0..1 from the hold meter). */
  throwTo?: { base: 1 | 2 | 3 | 4; power: number };
  /** Offense: "everybody GO!" tap in kid mode, Shift+Space in main. */
  run?: boolean;
  /** Offense (main mode): send this settled/tagging runner to the next base. */
  sendRunner?: string;
  queueRunner?: string;
  /** Offense (main mode): turn this mid-leg runner back to the base behind. */
  holdRunner?: string;
  /** Defense (main mode): tap-to-dive — a one-tick lunge signal. */
  dive?: boolean;
}

export interface LiveOutcome {
  outs: number;
  runs: number;
  bases: [boolean, boolean, boolean];
  baseIds: [string | null, string | null, string | null];
  batterOut: boolean;
  flyCaught: boolean;
  description: string;
}

// --- Setup -----------------------------------------------------------------

export function startLivePlay(opts: {
  mode: 'defense' | 'offense';
  launch: Launch;
  batter: { charId: string; speed: number; untaggable?: boolean };
  baseRunners: Array<{ base: 1 | 2 | 3; charId: string; speed: number; untaggable?: boolean }>;
  /** Stats default to 5 for callers (tests) that don't care. */
  defense: Array<{ position: PositionId; charId: string; speed?: number; glove?: number; arm?: number; wrongBase?: number; sure?: boolean; reach?: number; cannon?: number }>;
  outs: number;
  params: LiveParams;
  geo?: FieldGeometry;
  /** The fielding side's positioning preset (default NORMAL). */
  alignment?: Alignment;
}): LivePlayState {
  const { mode, launch, params } = opts;
  const runSpeedBase = mode === 'offense' ? params.playerRunSpeed : params.cpuRunSpeed;

  const runners: RunnerState[] = [
    ...opts.baseRunners.map((r) => makeRunner(r.charId, r.base, r.speed, runSpeedBase, false, r.untaggable)),
    makeRunner(opts.batter.charId, 0, opts.batter.speed, runSpeedBase, true, opts.batter.untaggable),
  ];

  const fielders: FielderState[] = opts.defense.map((d) => ({
    position: d.position,
    charId: d.charId,
    pos: alignedSpot(d.position, opts.alignment ?? 'normal', opts.geo),
    home: alignedSpot(d.position, opts.alignment ?? 'normal', opts.geo),
    hasBall: false,
    speed: d.speed ?? 5,
    glove: d.glove ?? 5,
    arm: d.arm ?? 5,
    wrongBase: d.wrongBase,
    ...(d.sure ? { sure: true } : {}),
    ...(d.reach && d.reach !== 1 ? { reach: d.reach } : {}),
    ...(d.cannon && d.cannon !== 1 ? { cannon: d.cannon } : {}),
    fumbleUntil: 0,
  }));

  const s: LivePlayState = {
    mode,
    phase: 'live',
    launch,
    ball: {
      pos: { ...HOME },
      height: 0,
      phase: launch.hangMs > 0 ? 'flight' : 'rolling',
      heldBy: null,
      flightT: 0,
      flightMs: launch.hangMs,
      rollV: launch.hangMs > 0 ? 0 : launch.rollSpeed,
      rollTotal: launch.hangMs > 0 ? 1 : Math.max(1, dist(HOME, launch.landing)),
    },
    fielders,
    active: 0,
    runners,
    outsBefore: opts.outs,
    outs: 0,
    runs: 0,
    flyCaught: false,
    elapsed: 0,
    heldAt: 0,
    landedAt: 0,
    catchAt: 0,
    electedAt: 0,
    lastSteerAt: 0,
    geo: opts.geo ?? DEFAULT_GEOMETRY,
    events: [],
  };
  electChaserNow(s, params, true);

  // Clear traffic from the front. A Classic runner waits on a catchable
  // fly unless two are out. A tap can still gamble on the drop.
  const go = launch.type === 'grounder' ||
    (mode === 'offense' && (!params.manualBaserunning || opts.outs === 2));
  for (const r of leadFirst(s.runners)) {
    if (r.isBatter || (go && isForced(s, r))) startLeg(s, r);
  }
  return s;
}

function makeRunner(
  charId: string,
  base: Base,
  speedStat: number,
  baseSpeed: number,
  isBatter: boolean,
  untaggable?: boolean
): RunnerState {
  return {
    charId,
    isBatter,
    // Present only for the kid who has it, so every other runner's state is
    // the same object it always was.
    ...(untaggable ? { untaggable: true } : {}),
    startBase: base,
    from: base,
    to: base,
    progress: 0,
    legMs: 0,
    speed: baseSpeed * (1 + (speedStat - 5) * 0.06),
    pos: { ...basePos(base) },
    returning: false,
    done: null,
  };
}

/** One purchase per play. A mid-leg boost only affects distance still to
 * run. Progress and position stay continuous, including on a queued turn. */
export function boostRunners(s: LivePlayState): boolean {
  if (s.turbo || s.mode !== 'offense' || s.phase !== 'live') return false;
  s.turbo = true;
  for (const r of s.runners) {
    r.speed *= JUICE.TURBO_SPEED_MULT;
    r.legMs /= JUICE.TURBO_SPEED_MULT;
  }
  return true;
}

// --- The tick --------------------------------------------------------------

/**
 * Advance the sim by dtMs. Player inputs come in via `inputs`; the CPU side of
 * the play (fielding on offense, running on defense) is decided internally.
 * Mutates and returns `s` — callers treat the return value as THE state.
 */
export function stepLivePlay(
  s: LivePlayState,
  inputs: LiveInputs,
  dtMs: number,
  params: LiveParams,
  rng: () => number
): LivePlayState {
  s.events = [];
  if (s.phase === 'done' || dtMs <= 0) return s;
  s.elapsed += dtMs;

  moveBall(s, dtMs, params);
  // The ball turned up somewhere new this tick (landed, caromed, bonked) —
  // re-run the election BEFORE anyone moves, so the handover costs no ground.
  if (s.reelect) {
    s.reelect = false;
    electChaserNow(s, params);
  }
  moveFielders(s, inputs, params, dtMs);
  handleDive(s, inputs, params);
  tryGrabBall(s, params, rng);
  // ...and again for anything the grab/fumble phase shook loose.
  if (s.reelect) {
    s.reelect = false;
    electChaserNow(s, params);
  }
  if (halfHasThreeOuts(s)) {
    endPlay(s);
    return s;
  }
  maybeThrow(s, inputs, params, rng);
  // Capture the order before movement. A tap on the last frame of the
  // approach still counts even when the runner touches the base this tick.
  if (s.mode === 'offense' && params.manualBaserunning && inputs.queueRunner && !s.flyCaught) {
    const r = s.runners.find(o => o.charId === inputs.queueRunner);
    if (r && !r.done && !r.tagging && !r.returning && r.from < r.to && r.to < 4 &&
        (r.to === 3 || !s.runners.some(o => !o.done && o.to === r.to + 1))) {
      r.queued = true;
      r.hold = false;
    }
  }
  moveRunners(s, dtMs);
  carrierTouchesBags(s, params);
  for (const r of s.runners) {
    if (r.queued && (r.done || r.tagging || s.flyCaught)) r.queued = false;
  }
  if (!halfHasThreeOuts(s)) decideRunning(s, inputs, params);
  if (s.pendingRuns?.length && !s.runners.some(r => isForced(s, r))) creditRuns(s);
  checkTermination(s, params);
  return s;
}

function moveBall(s: LivePlayState, dtMs: number, params: LiveParams): void {
  const b = s.ball;
  if (b.phase === 'flight') {
    b.flightT += dtMs;
    const t = Math.min(1, b.flightT / b.flightMs);
    b.pos = lerpVec(HOME, s.launch.landing, t);
    b.height = Math.sin(Math.PI * t);
    if (t >= 1) {
      // Dropped in — and it BOUNCES: diminishing hops carry it past the
      // landing spot before it settles into a roll. Deterministic (no rng),
      // so kid-mode sims stay byte-identical.
      // A held landing ring follows the bounce even when a carom rewrites
      // launch.landing. moveFielders keeps this only for a drag on the ring.
      if (s.mode === 'defense') s.heldLanding = s.launch.landing;
      b.phase = 'rolling';
      b.height = 0;
      b.rollV = 0;
      b.rollTotal = 1;
      const len = Math.max(1, dist(HOME, s.launch.landing));
      const keep = s.launch.type === 'grounder' ? 0 : LIVE.BOUNCE.KEEP[s.launch.type];
      const v0 = (len / b.flightMs) * 1000 * keep * s.geo.bounceMult;
      if (v0 > 1) {
        b.hop = {
          n: LIVE.BOUNCE.HOPS,
          v: v0,
          dir: { x: (s.launch.landing.x - HOME.x) / len, y: (s.launch.landing.y - HOME.y) / len },
          t: 0,
          ms: LIVE.BOUNCE.FIRST_HOP_MS,
          h: LIVE.BOUNCE.FIRST_HOP_H,
        };
      }
      s.landedAt = s.elapsed;
      s.events.push({ t: 'land' }); // first touch only — hops don't re-land
      s.reelect = true; // it's down: whoever can cut off the roll takes over
    }
  } else if (b.phase === 'rolling' && b.hop) {
    // Hopping: skip along the landing direction in shrinking arcs.
    const hop = b.hop;
    hop.t += dtMs;
    b.pos = {
      x: b.pos.x + (hop.dir.x * hop.v * dtMs) / 1000,
      y: b.pos.y + (hop.dir.y * hop.v * dtMs) / 1000,
    };
    b.height = hop.h * Math.sin(Math.PI * Math.min(1, hop.t / hop.ms));
    maybeCarom(s);
    if (ballHitObstacle(s)) return;
    if (hop.t >= hop.ms) {
      hop.n -= 1;
      hop.t = 0;
      hop.v *= LIVE.BOUNCE.RESTITUTION;
      hop.ms *= LIVE.BOUNCE.RESTITUTION;
      hop.h *= LIVE.BOUNCE.RESTITUTION;
      if (hop.n <= 0) {
        // Out of hops: convert the leftover speed into the existing decel
        // roll (mutate-the-launch, same pattern as bonk/fumble).
        const settle = clampToField(
          s.geo,
          {
            x: b.pos.x + hop.dir.x * hop.v * LIVE.BOUNCE.ROLLOUT_S,
            y: b.pos.y + hop.dir.y * hop.v * LIVE.BOUNCE.ROLLOUT_S,
          },
          BALL_SETTLE_MARGIN
        );
        s.launch = { ...s.launch, landing: settle, rollSpeed: hop.v };
        b.rollV = hop.v;
        b.rollTotal = Math.max(1, dist(b.pos, settle));
        b.height = 0;
        b.hop = undefined;
      }
    }
  } else if (b.phase === 'rolling' && b.rollV > 0) {
    const remain = dist(b.pos, s.launch.landing);
    if (remain < 3) {
      b.pos = { ...s.launch.landing };
      b.rollV = 0;
    } else {
      // Decelerate toward the settle point (never fully crawls — snaps at 3px).
      // The venue's ground sets the pace: asphalt is fast, shaggy grass slow.
      const v = s.launch.rollSpeed * s.geo.rollMult * Math.max(0.15, remain / b.rollTotal);
      b.rollV = v;
      b.pos = moveToward(b.pos, s.launch.landing, (v * dtMs) / 1000);
      maybeCarom(s);
      ballHitObstacle(s);
    }
  } else if (b.phase === 'thrown' && b.throw) {
    b.throw.t += dtMs;
    const t = Math.min(1, b.throw.t / b.throw.totalMs);
    const target = throwAimPoint(b.throw.target);
    b.pos = lerpVec(b.throw.from, target, t);
    b.height = Math.sin(Math.PI * t) * 0.5;
    if (t >= 1) arriveThrow(s, b.throw.target, params);
  }
}

/**
 * A hopping/rolling ball that reaches the wall rebounds back into play — a
 * real double off the fence. Reflects the travel direction off the fence
 * arc's inward normal; the convex fence guarantees re-entry into the field.
 */
function maybeCarom(s: LivePlayState): void {
  const b = s.ball;
  const wallY = fenceYAtX(s.geo, b.pos.x) + 4;
  if (b.pos.y >= wallY) return;
  const n = fenceNormalAt(s.geo, b.pos.x);
  const rest = LIVE.BOUNCE.WALL_REST * s.geo.bounceMult;
  if (b.hop) {
    const d = b.hop.dir;
    const dot = d.x * n.x + d.y * n.y;
    if (dot >= 0) return; // already heading back in — don't re-reflect
    b.pos = { x: b.pos.x, y: wallY };
    b.hop.dir = { x: d.x - 2 * dot * n.x, y: d.y - 2 * dot * n.y };
    b.hop.v *= rest;
  } else if (b.rollV > 0) {
    // Defensive: the decel roll aims at an in-field settle point, but a
    // caromed target near the wall can still graze it.
    const remain = dist(b.pos, s.launch.landing);
    const len = Math.max(1, remain);
    const d = { x: (s.launch.landing.x - b.pos.x) / len, y: (s.launch.landing.y - b.pos.y) / len };
    const dot = d.x * n.x + d.y * n.y;
    if (dot >= 0) return;
    b.pos = { x: b.pos.x, y: wallY };
    const rd = { x: d.x - 2 * dot * n.x, y: d.y - 2 * dot * n.y };
    const newRemain = Math.max(6, remain * rest);
    const settle = clampToField(
      s.geo,
      { x: b.pos.x + rd.x * newRemain, y: b.pos.y + rd.y * newRemain },
      BALL_SETTLE_MARGIN
    );
    s.launch = { ...s.launch, landing: settle };
    b.rollTotal = Math.max(1, dist(b.pos, settle));
  } else {
    return;
  }
  s.reelect = true; // it's coming back off the wall on a new line
  s.events.push({ t: 'carom' });
}

/** Hopped/rolled into a tree? It stops dead right there (true = it did). */
function ballHitObstacle(s: LivePlayState): boolean {
  const b = s.ball;
  for (const o of s.geo.obstacles) {
    if (dist(b.pos, o) <= o.r) {
      // markLanded false: a bonk keeps the ORIGINAL loose-ball clock, so CPU
      // runners don't get a fresh CPU_RUNNER_PATIENCE_MS wait out of it.
      settleBallAt(s, b.pos, false);
      s.reelect = true; // dead against the tree — nearest kid goes and gets it
      s.events.push({ t: 'bonk' });
      return true;
    }
  }
  return false;
}

/** Compare to the last accepted point, not the last event. Small moves add up. */
export function fieldPointerMoved(anchor: Vec, pointer: Vec): boolean {
  return dist(anchor, pointer) >= LIVE.ASSIST.POINTER_MOVE_PX;
}

/**
 * Moving steers immediately. A stationary finger can camp on the landing
 * ring (even through the bounce) or a loose ball. Elsewhere it yields to
 * the normal idle chase instead of pinning the fielder for the whole play.
 * A stationary carry has to belong to the current holder. Picking the ball
 * up must not turn a forgotten chase gesture back into a steering command.
 */
export function pointerSteers(
  play: LivePlayState, pointer: Vec, down: boolean, idleMs: number, reach: number, holderAtInput: number | null = null
): boolean {
  if (idleMs < LIVE.ASSIST.POINTER_STALE_MS) return true;
  if (!down) return false;
  if (play.ball.phase === 'held') return holderAtInput !== null && holderAtInput === play.ball.heldBy;
  if (play.ball.phase === 'flight') return dist(pointer, play.launch.landing) <= reach;
  return play.ball.phase === 'rolling' &&
    (dist(pointer, play.ball.pos) <= reach || (!!play.heldLanding && dist(pointer, play.heldLanding) <= reach));
}

function moveFielders(
  s: LivePlayState,
  inputs: LiveInputs,
  params: LiveParams,
  dtMs: number
): void {
  const chaser = s.fielders[s.active];
  const ballBusy = s.ball.phase === 'flight' || s.ball.phase === 'rolling';

  if (s.mode === 'defense') {
    // Steerable while chasing AND while holding — a kid can run the ball to a
    // bag. Clamped into the field: the pointer can roam past the fence or the
    // chalk, but the kid stops at the wall.
    const step = (params.fielderSpeed * statSpeedMult(chaser) * dtMs) / 1000;
    const steering = inputs.pointer && (inputs.pointerActive ?? true);
    if (s.heldLanding && (!steering || dist(inputs.pointer!, s.heldLanding) > params.pickupRadius)) {
      s.heldLanding = undefined;
    }
    if (s.carryTo && chaser.hasBall && !inputs.throwTo) {
      const bag = basePos(s.carryTo);
      chaser.pos = moveToward(chaser.pos, bag, step);
      s.ball.pos = { ...chaser.pos };
      if (dist(chaser.pos, bag) <= RUN2.SAFE_RADIUS) s.carryTo = undefined;
    } else if (steering) {
      s.lastSteerAt = s.elapsed;
      const target = s.heldLanding ? chaseTarget(s) : inputs.pointer!;
      let next = moveToward(chaser.pos, target, step);
      if (params.assist === 'magnet' && ballBusy && params.assistBlend > 0) {
        // Magnet assist: bend the step toward the ball. Both candidate points
        // are within `step` of the kid, so the blend never exceeds speed.
        next = lerpVec(next, moveToward(chaser.pos, chaseTarget(s), step), params.assistBlend);
      }
      chaser.pos = clampToField(s.geo, next);
      if (chaser.hasBall) s.ball.pos = { ...chaser.pos };
    } else if (params.assist === 'auto' && ballBusy) {
      // Kid mode, hands off: the fielder plays itself, CPU-style but at full
      // player speed with no reaction lag. Any real steering overrides it.
      chaser.pos = clampToField(s.geo, moveToward(chaser.pos, chaseTarget(s), step));
    } else if (params.assist === 'magnet' && ballBusy && s.elapsed - s.lastSteerAt >= params.assistIdleMs) {
      // CLASSIC, nobody steering: amble after it rather than standing frozen
      // while the play burns down to MAX_PLAY_MS. Slower than steering, so
      // letting go is never the better way to play — which is why the harder
      // tiers, whose magnet barely helps, also start this later and run it
      // slower (see DIFFICULTY_TIERS.fielding).
      chaser.pos = clampToField(
        s.geo,
        moveToward(chaser.pos, chaseTarget(s), step * params.assistIdleSpeedMult)
      );
    }
  } else if (ballBusy && s.elapsed >= params.cpuReactionMs) {
    // CPU runs to the landing spot while the ball is up ("read it off the
    // bat"), then charges the ball itself once it's on the ground.
    const target = chaseTarget(s);
    chaser.pos = clampToField(
      s.geo,
      moveToward(
        chaser.pos,
        target,
        (params.cpuFielderSpeed * statSpeedMult(chaser) * dtMs) / 1000
      )
    );
  }

  // Main mode: a CPU carrier with nobody worth throwing at hunts the nearest
  // off-bag runner for the tag — the defensive half of a rundown. On a caught
  // fly the carrier only chases RETREATING runners (doubling off a strayed
  // kid); an advancing tag-up runner is the throw's problem (paced by the
  // CATCH_GATHER_MS beat) — an outfielder never footraces them to the plate,
  // which is what keeps sac flies from third winnable.
  if (
    s.mode === 'offense' &&
    params.manualBaserunning &&
    s.ball.phase === 'held' &&
    s.ball.heldBy !== null &&
    // A deep pickup commits the ordinary arm to a cutoff. Starting a tag
    // chase during the gather can carry them inside the relay boundary
    // before the throw decision, even on a ball off the center-field wall.
    (cannonOf(s.fielders[s.ball.heldBy]) > 1 || !shouldRelay(s, params))
  ) {
    const carrier = s.fielders[s.ball.heldBy];
    let target: RunnerState | null = null;
    let best = Infinity;
    for (const r of s.runners) {
      if (r.done !== null || onABag(r)) continue;
      if (r.untaggable) continue; // nobody has ever caught him; they stopped trying
      if (s.flyCaught && r.to > r.from) continue; // advancing tag-up: throw, don't chase
      // A relay is in progress, or this runner is one the look-back rule already
      // conceded. Chasing him would take back with the glove exactly what the
      // relay just gave away, which is how the first cut of this mechanic still
      // retired every batter that reached first.
      if ((s.relay && !s.relay.delivered) || concededLeg(s, r)) continue;
      const d = dist(carrier.pos, r.pos);
      if (d < best) {
        best = d;
        target = r;
      }
    }
    if (target) {
      carrier.pos = clampToField(
        s.geo,
        moveToward(
          carrier.pos,
          target.pos,
          (params.cpuFielderSpeed * statSpeedMult(carrier) * dtMs) / 1000
        )
      );
      s.ball.pos = { ...carrier.pos };
    }
  }

  // The cutoff man sets up on the ball's line while a relay is in the air.
  if (s.relay && !s.relay.delivered && s.relay.legs === 0) {
    const c = s.fielders[s.relay.cutoff];
    if (c) {
      c.pos = clampToField(
        s.geo,
        moveToward(
          c.pos,
          s.relay.spot,
          (params.cpuFielderSpeed * statSpeedMult(c) * dtMs) / 1000
        )
      );
    }
  }

  // The covering fielder jogs to the bag while a throw is in the air, so the
  // catch happens ON the base instead of the fielder teleporting there.
  // A RELAY has no bag to cover — only a base throw does.
  const coverBase = s.ball.throw ? throwBase(s.ball.throw.target) : null;
  if (s.ball.phase === 'thrown' && coverBase !== null) {
    const idx = s.fielders.findIndex((f) => f.position === BASE_COVER[coverBase]);
    if (idx >= 0 && idx !== s.active) {
      // Whose defense this is decides the speed — on 'offense' the CPU is
      // fielding, so the cover kid is theirs. Mirrors the runner-side pick in
      // startLivePlay. (Invisible while both sides ran at FIELDER_SPEED; kid
      // mode now differs, 42.8 player vs 55.6 CPU.)
      const coverSpeed = s.mode === 'defense' ? params.fielderSpeed : params.cpuFielderSpeed;
      s.fielders[idx].pos = moveToward(
        s.fielders[idx].pos,
        basePos(coverBase),
        (coverSpeed * statSpeedMult(s.fielders[idx]) * dtMs) / 1000
      );
    }
  }
}

/**
 * Where a ball-chasing kid should head: the known landing spot while it's in
 * the air ("read it off the bat"), and once it's down, the CUT-OFF spot the
 * election picked — falling back to the ball itself once the ball has gone
 * past that spot. Without the fallback a slightly-off prediction would leave
 * the kid standing on an empty patch of grass forever.
 *
 * Aiming at the cut-off rather than at the ball is what makes the election
 * mean anything: pure pursuit trails a rolling ball instead of heading it off.
 */
function chaseTarget(s: LivePlayState): Vec {
  if (s.ball.phase === 'flight') return s.launch.landing;
  const cut = s.chase?.point;
  if (!cut) return s.ball.pos;
  // "Has the ball passed my spot?" — compare remaining distance to the settle
  // point; the ball only ever moves toward it.
  const end = s.launch.landing;
  return dist(s.ball.pos, end) > dist(cut, end) ? cut : s.ball.pos;
}

/** Speed the sim will actually move a given fielder at, for the election. */
function chaseSpeedOf(s: LivePlayState, params: LiveParams, f: FielderState): number {
  const base = s.mode === 'defense' ? params.fielderSpeed : params.cpuFielderSpeed;
  return Math.max(1, base * statSpeedMult(f));
}

/**
 * Re-run the chaser election. Called at play start and whenever the ball turns
 * up somewhere NEW — it lands, caroms off the wall, bonks the oak, is dropped
 * or bobbled, or a wild throw dies loose. Deliberately NOT every tick: that
 * would flicker the kid the player is steering, for no gain.
 */
function electChaserNow(s: LivePlayState, params: LiveParams, initial = false): void {
  if (s.ball.phase === 'held' || s.ball.phase === 'thrown') return;
  const inAir = s.ball.phase === 'flight';
  const settle = inAir ? s.launch.landing : s.launch.landing;
  const reach = s.mode === 'defense' ? params.pickupRadius : params.cpuPickupRadius;
  const path = inAir
    ? []
    : predictLoosePath(
        s.ball.pos,
        settle,
        Math.max(1, s.launch.rollSpeed),
        Math.max(1, s.ball.rollTotal),
        s.geo.rollMult
      );
  const pick = electChaser({
    fielders: s.fielders,
    inAir,
    settle,
    path,
    directGrounder: initial && s.mode === 'defense' && s.launch.type === 'grounder',
    speedOf: (_f, i) => chaseSpeedOf(s, params, s.fielders[i]),
    reach,
  });
  if (initial) {
    s.active = pick.index;
    s.chase = { point: pick.point, ms: pick.ms };
    s.electedAt = s.elapsed;
    return;
  }
  const incumbent = s.fielders[s.active];
  const incumbentHit = inAir
    ? null
    : (() => {
        const solo = electChaser({
          fielders: [incumbent],
          inAir,
          settle,
          path,
          speedOf: () => chaseSpeedOf(s, params, incumbent),
          reach,
        });
        return Number.isFinite(solo.ms) ? solo.ms : null;
      })();
  const switching = shouldSwitch({
    incumbent: s.active,
    incumbentMs: incumbentHit,
    challenger: pick,
    incumbentToBall: dist(incumbent.pos, s.ball.pos),
    sinceElection: s.elapsed - s.electedAt,
  });
  if (switching) {
    s.active = pick.index;
    s.electedAt = s.elapsed;
  }
  // The aim point refreshes either way — the incumbent should still cut it off.
  s.chase = switching
    ? { point: pick.point, ms: pick.ms }
    : { point: chaseAimFor(s, params, s.fielders[s.active], settle, path), ms: 0 };
}

/** Where THIS fielder should meet the ball (their own cut-off, else the settle). */
function chaseAimFor(
  s: LivePlayState,
  params: LiveParams,
  f: FielderState,
  settle: Vec,
  path: PathSample[]
): Vec {
  if (path.length === 0) return settle;
  const solo = electChaser({
    fielders: [f],
    inAir: false,
    settle,
    path,
    speedOf: () => chaseSpeedOf(s, params, f),
    reach: s.mode === 'defense' ? params.pickupRadius : params.cpuPickupRadius,
  });
  return solo.point;
}

/** A fielder's chase speed factor from their speed stat (±5%/point around 5). */
function statSpeedMult(f: FielderState): number {
  return 1 + (f.speed - 5) * 0.05;
}

/** The error scale for the side currently on defense. */
function defErrorMult(s: LivePlayState, params: LiveParams): number {
  return s.mode === 'defense' ? params.playerErrorMult : params.cpuErrorMult;
}

/** Does this kid hang onto the ball? true = clean. Pure, exported for tests. */
export function rollCatch(glove: number, kind: 'fly' | 'grounder', mult: number, rng: () => number): boolean {
  if (mult <= 0) return true; // kid mode: no rng consumed, byte-identical sim
  const base = Math.max(0.01, ERRORS.DROP_BASE - (glove - 5) * ERRORS.PER_GLOVE);
  const chance = (kind === 'fly' ? base : base * ERRORS.BOBBLE_FACTOR) * mult;
  return rng() >= chance;
}

/** Does this throw sail past the bag? Pure, exported for tests. */
export function rollThrowError(arm: number, power: number, mult: number, rng: () => number): boolean {
  if (mult <= 0) return false;
  const overcharge = power >= ERRORS.OVERCHARGE_START ? ERRORS.OVERCHARGE_PENALTY : 0;
  const chance = (Math.max(0.01, ERRORS.WILD_BASE - (arm - 5) * ERRORS.PER_ARM) + overcharge) * mult;
  return rng() < chance;
}

/**
 * Park the ball, dead and live, at `pos` — the ONE contract for "a loose ball
 * that has stopped". Every settle site goes through here so the resting spot
 * is always CLAMPED into the field: a fielder's own moves are clamped at
 * FIELD_MARGIN, so an unclamped ball can come to rest somewhere no kid is
 * allowed to stand, and the chaser then presses against the boundary until
 * MAX_PLAY_MS. Margin 4 matches the hop-rollout and carom settles — the
 * `margin` argument only moves the FENCE limit (the foul cone and floor are
 * identical for balls and fielders), so the ball rests at most 10px in front
 * of a reachable fielder, well inside PICKUP_RADIUS.
 *
 * `markLanded` resets the loose-ball clock that CPU runners read via
 * CPU_RUNNER_PATIENCE_MS — true for a fumble or a wild throw (a fresh loose
 * ball), false for a bonk (which deliberately keeps the original clock).
 */
function settleBallAt(s: LivePlayState, pos: Vec, markLanded: boolean): void {
  const b = s.ball;
  s.reelect = true; // the ball is loose somewhere new — re-run the election
  b.pos = clampToField(s.geo, pos, BALL_SETTLE_MARGIN);
  b.phase = 'rolling';
  b.height = 0;
  b.rollV = 0;
  b.rollTotal = 1;
  b.hop = undefined;
  b.throw = undefined;
  s.launch = { ...s.launch, landing: { ...b.pos } };
  if (markLanded) s.landedAt = s.elapsed;
}

/** A muffed ball drops live at `pos`; the kid is flustered for a beat. */
function fumble(s: LivePlayState, fielder: FielderState, kind: 'drop' | 'bobble'): void {
  settleBallAt(s, s.ball.pos, true); // it dies where it fell
  fielder.fumbleUntil = s.elapsed + ERRORS.FUMBLE_MS;
  s.events.push({ t: 'error', kind, fielder: fielder.charId });
}

/**
 * The dive verb (main-mode defense, human chaser only): a tap starts a short
 * lunge window with a reach bonus; a dive that secures nothing leaves the kid
 * face-down (the fumble freeze) with the ball still live. No rng — kid-mode
 * sims stay byte-identical (diveEnabled is false there and the input ignored).
 */
function handleDive(s: LivePlayState, inputs: LiveInputs, params: LiveParams): void {
  const chaser = s.fielders[s.active];
  // Expire a running dive; empty glove = eat grass for a beat.
  if (chaser.diveUntil !== undefined && s.elapsed >= chaser.diveUntil) {
    chaser.diveUntil = undefined;
    if (!chaser.hasBall) {
      chaser.fumbleUntil = Math.max(chaser.fumbleUntil, s.elapsed + params.diveWhiffMs);
      chaser.diveDown = true;
      s.events.push({ t: 'diveMiss', fielder: chaser.charId });
    }
  }
  // Back on their feet once the whiff freeze ends.
  if (chaser.diveDown && s.elapsed >= chaser.fumbleUntil) chaser.diveDown = false;

  if (!inputs.dive || !params.diveEnabled || s.mode !== 'defense') return;
  if (chaser.diveUntil !== undefined || s.elapsed < chaser.fumbleUntil) return;
  const bp = s.ball.phase;
  if (bp === 'held' || bp === 'thrown') return; // nothing to dive for
  chaser.diveUntil = s.elapsed + params.diveWindowMs;
  s.events.push({ t: 'dive', fielder: chaser.charId });
}

function tryGrabBall(s: LivePlayState, params: LiveParams, rng: () => number): void {
  const b = s.ball;
  const chaser = s.fielders[s.active];
  if (s.elapsed < chaser.fumbleUntil) return; // still flustered from the muff
  const diveReach = chaser.diveUntil !== undefined ? params.diveReachBonus : 0;
  // Sonny smothers anything within reach, and his reach is the longest there is.
  const reach = chaser.reach ?? 1;
  const catchR = (s.mode === 'defense' ? params.catchRadius : params.cpuCatchRadius) * reach + diveReach;
  const pickupR = (s.mode === 'defense' ? params.pickupRadius : params.cpuPickupRadius) * reach + diveReach;

  if (b.phase === 'flight') {
    const t = b.flightT / b.flightMs;
    if (t >= 1 - LIVE.CATCHABLE_TAIL && dist(chaser.pos, b.pos) <= catchR) {
      if (!chaser.sure && !rollCatch(chaser.glove, 'fly', defErrorMult(s, params), rng)) {
        fumble(s, chaser, 'drop'); // clanked it — ball's live on the grass, nobody's out
        return;
      }
      secureBall(s, s.active);
      s.flyCaught = true;
      s.catchAt = s.elapsed;
      s.events.push({ t: 'catch', fielder: chaser.charId });
      const batter = s.runners.find((r) => r.isBatter)!;
      if (batter.done === null) {
        batter.done = 'out';
        s.outs += 1;
        s.events.push({ t: 'out', base: 1, runner: batter.charId });
      }
      for (const r of s.runners) {
        if (r.done !== null || r.isBatter) continue;
        if (params.manualBaserunning) {
          // Real tag-up rules: anyone off their base must get back — and can
          // be doubled off on the way. Touch it and you may be sent again.
          if (r.from !== r.startBase || r.to !== r.from) {
            r.tagging = true;
            if (r.to > r.from) reverseLeg(r, s.elapsed);
            else if (r.to === r.from) startRetreatLeg(r);
          }
        } else if (r.from !== r.startBase || r.to !== r.from) {
          // Kid mode: everyone strolls back for free — no doubling off.
          r.returning = true;
          r.to = r.startBase;
        }
      }
    }
  } else if (b.phase === 'rolling') {
    // A hopping ball is only grabbable low — you scoop the short hop, you
    // don't pluck it off the top of a bounce. Never an out either way.
    if (dist(chaser.pos, b.pos) <= pickupR && b.height <= LIVE.BOUNCE.PICKUP_MAX_H) {
      if (!chaser.sure && !rollCatch(chaser.glove, 'grounder', defErrorMult(s, params), rng)) {
        fumble(s, chaser, 'bobble');
        return;
      }
      secureBall(s, s.active);
      s.events.push({ t: 'pickup', fielder: chaser.charId });
    }
  }
}

function secureBall(s: LivePlayState, fielderIdx: number): void {
  const b = s.ball;
  // A catch mid-dive ends the dive cleanly — no whiff penalty coming.
  s.fielders[fielderIdx].diveUntil = undefined;
  b.phase = 'held';
  b.height = 0;
  b.heldBy = fielderIdx;
  b.throw = undefined;
  b.hop = undefined;
  b.pos = { ...s.fielders[fielderIdx].pos };
  s.fielders.forEach((f, i) => (f.hasBall = i === fielderIdx));
  s.heldAt = s.elapsed;
  s.wildLoose = false;
  s.heldLanding = undefined;
  s.carryTo = undefined;
  // Whoever HAS the ball is who you steer. This is the single choke point for
  // every possession change (fly catch, pickup, and the cover fielder taking a
  // throw), so it also holds the invariant `phase === 'held'` => heldBy ===
  // active — previously a completed throw left the player steering a kid who
  // no longer had the ball and so could not carry it anywhere.
  s.active = fielderIdx;
  s.electedAt = s.elapsed;
  s.chase = undefined;
}

// Picking a nearby bag held by its own defender means racing to touch it.
// Beyond normal cover range the throw goes to a teammate as usual.
export function canCarryTo(s: LivePlayState, base: 1 | 2 | 3 | 4): boolean {
  const i = s.ball.heldBy;
  if (s.mode !== 'defense' || s.ball.phase !== 'held' || i === null) return false;
  const carrier = s.fielders[i];
  return carrier.position === BASE_COVER[base] && dist(carrier.pos, basePos(base)) <= LIVE.CHASE.COVER_MAX_PX;
}

function maybeThrow(
  s: LivePlayState,
  inputs: LiveInputs,
  params: LiveParams,
  rng: () => number
): void {
  if (s.ball.phase !== 'held') return;
  const carrier = s.ball.heldBy !== null ? s.fielders[s.ball.heldBy] : undefined;
  const mult = defErrorMult(s, params);

  if (s.mode === 'defense') {
    if (s.carryTo && !inputs.throwTo) return;
    if (inputs.throwTo) {
      s.carryTo = undefined;
      // Already covering this bag? Keep possession for the tag instead of
      // repeatedly throwing at our own feet, which makes the runner safe.
      if (carrier && dist(carrier.pos, basePos(inputs.throwTo.base)) <= RUN2.SAFE_RADIUS) return;
      if (canCarryTo(s, inputs.throwTo.base)) {
        s.carryTo = inputs.throwTo.base;
        return;
      }
      const base = baseSheThrowsTo(s, carrier, inputs.throwTo.base, mult, rng);
      // The wrong base gets everything she has.
      const power = base === inputs.throwTo.base ? inputs.throwTo.power : 1;
      const cannon = cannonOf(carrier);
      const speed = (params.throwSpeedMin + power * (params.throwSpeedMax - params.throwSpeedMin)) * cannon;
      // A Cannon does not throw wild — and does not roll for it either.
      const wild = cannon > 1 ? false : rollThrowError(carrier?.arm ?? 5, inputs.throwTo.power, mult, rng);
      noteFenceThrow(s, carrier, base);
      launchThrow(s, { kind: 'base', base }, speed, 0, wild, carrier);
    } else if (s.elapsed - s.heldAt >= params.autoThrowMs && anyForwardMover(s)) {
      // Idle-kid rescue: the sim throws a decent (not perfect) ball by itself.
      const speed = params.throwSpeedMin + 0.75 * (params.throwSpeedMax - params.throwSpeedMin);
      const base = chooseThrowTarget(s, speed);
      if (carrier && dist(carrier.pos, basePos(base)) <= RUN2.SAFE_RADIUS) return;
      if (canCarryTo(s, base)) s.carryTo = base;
      else launchThrow(s, { kind: 'base', base }, speed, 0, false, carrier);
    }
  } else {
    // An ARMED, undelivered relay owns the ball: keep relaying it in. This must
    // come BEFORE `shouldRelay`, whose `!s.relay` arms-once guard would
    // otherwise send the next leg to a BAG — the relay gets created, abandoned
    // on the following tick, and the batter is thrown out at first after all.
    if (s.relay && !s.relay.delivered) {
      if (s.elapsed - s.heldAt < params.cpuThrowDelayMs + LIVE.RELAY.GATHER_MS) return;
      throwRelayLeg(s, params, rng, carrier, mult);
      return;
    }

    if (s.elapsed - s.heldAt < params.cpuThrowDelayMs + catchGatherFor(s, params)) return;

    // Out on the grass? Relay it in instead of firing at a bag — unless the
    // kid holding it is a Cannon, who throws runners out from the fence and
    // has never once looked for the cutoff man.
    const cannon = cannonOf(carrier);
    if (cannon === 1 && shouldRelay(s, params)) {
      throwRelayLeg(s, params, rng, carrier, mult);
      return;
    }
    if (!anyForwardMover(s)) return;
    const throwSpeed = params.cpuThrowSpeed * cannon;
    // Main mode: don't fling it when no throw can beat anyone — the carrier
    // keeps the ball and hunts the runner for a tag instead (see moveFielders).
    if (params.manualBaserunning && bestBeatableBase(s, throwSpeed) === null) return;
    const base = baseSheThrowsTo(s, carrier, chooseThrowTarget(s, throwSpeed), mult, rng);
    const wild = cannon > 1 ? false : rollThrowError(carrier?.arm ?? 5, 0.8, mult, rng);
    noteFenceThrow(s, carrier, base);
    launchThrow(
      s,
      { kind: 'base', base },
      throwSpeed,
      rng() * params.cpuThrowErrorMs,
      wild,
      carrier
    );
  }
}

/** This carrier's throw-speed multiplier; 1 for everyone who is not a Cannon. */
function cannonOf(carrier: FielderState | undefined): number {
  return carrier?.cannon ?? 1;
}

/** A Cannon letting go from the outfield grass: the booth wants to know. */
function noteFenceThrow(s: LivePlayState, carrier: FielderState | undefined, base: 1 | 2 | 3 | 4): void {
  if (!carrier || cannonOf(carrier) === 1) return;
  if (dist(s.ball.pos, HOME) < BASEPATH_PX * LIVE.RELAY.DEPTH_LEGS) return;
  s.events.push({ t: 'fenceThrow', fielder: carrier.charId, toBase: base });
}

/**
 * Roya's judgment: the base this throw actually goes to. Everyone else — and
 * Roya most of the time — throws where they meant to, and for them this draws
 * NOTHING, which is what keeps every play without her in it unchanged. Scaled
 * out with the mode's error multiplier like every other fielding mistake, so
 * kid mode (0) never sees it.
 */
function baseSheThrowsTo(
  s: LivePlayState,
  carrier: FielderState | undefined,
  meant: 1 | 2 | 3 | 4,
  mult: number,
  rng: () => number
): 1 | 2 | 3 | 4 {
  const p = carrier?.wrongBase ?? 0;
  if (!carrier || p <= 0 || mult <= 0) return meant;
  if (rng() >= p) return meant;
  const others = ([1, 2, 3, 4] as const).filter((b) => b !== meant);
  const base = others[Math.min(others.length - 1, Math.floor(rng() * others.length))];
  s.events.push({ t: 'wrongBase', fielder: carrier.charId, toBase: base });
  return base;
}

/** Where a throw is headed on the ground plane. */
function throwAimPoint(t: ThrowTarget): Vec {
  return t.kind === 'base' ? basePos(t.base) : t.at;
}

function launchThrow(
  s: LivePlayState,
  target: ThrowTarget,
  speed: number,
  extraMs: number,
  wild = false,
  thrower?: FielderState
): void {
  const b = s.ball;
  const from = { ...b.pos };
  const totalMs = (dist(from, throwAimPoint(target)) / speed) * 1000 + extraMs;
  b.phase = 'thrown';
  b.heldBy = null;
  b.throw = { target, from, t: 0, totalMs: Math.max(60, totalMs), wild };
  s.fielders.forEach((f) => (f.hasBall = false));
  if (target.kind === 'base') {
    s.events.push({ t: 'throw', toBase: target.base, fielder: thrower?.charId });
  } else {
    s.events.push({ t: 'relay', fielder: thrower?.charId, to: s.fielders[target.idx].charId });
  }
  if (wild && thrower) s.events.push({ t: 'error', kind: 'wild', fielder: thrower.charId });
}

/**
 * Flip a mid-leg runner around (same leg, opposite direction). Returns whether
 * it actually turned them.
 *
 * The `from <= 0` guard mirrors `startRetreatLeg`: a BATTER-RUNNER can never
 * go back to the plate. Without it the rundown rule turns the batter toward
 * home, and since `isForced` is true for a batter at base 0, they get re-sent
 * to first the moment they touch it — the flip-flop, plus a batter who can end
 * the play at base 0 and vanish from the inning entirely.
 */
function reverseLeg(r: RunnerState, now: number): boolean {
  if (r.to === r.from || r.from <= 0) return false;
  const { from } = r;
  r.from = r.to;
  r.to = from;
  r.autoAdvance = undefined;
  r.progress = 1 - r.progress;
  r.reversedAt = now;
  return true;
}

/** A settled runner steps back one base (tag-up retreat / manual hold). */
function startRetreatLeg(r: RunnerState): void {
  if (r.to !== r.from || r.from <= 0) return;
  const prev = (r.from - 1) as Base;
  r.to = prev;
  r.progress = 0;
  r.legMs = Math.max(1, (dist(basePos(r.from), basePos(prev)) / r.speed) * 1000);
}

/**
 * Is this runner standing on a bag (untaggable) rather than between them?
 *
 * Asked of the runner's OWN leg rather than "near any base coordinate": home
 * is both base 0 and base 4, so a blanket scan let a runner steaming toward
 * the plate count as sheltered before they'd touched it (and gave a batter
 * turned back to the plate an illegal safe haven). Shelter comes from a bag
 * you have actually touched (`from`, never the plate) or the one you are
 * arriving at (`to`, 1-3 — reaching home ends the leg as a run instead).
 */
function onABag(r: RunnerState): boolean {
  if (r.from > 0 && dist(r.pos, basePos(r.from)) <= RUN2.SAFE_RADIUS) return true;
  if (r.to >= 1 && r.to <= 3 && dist(r.pos, basePos(r.to)) <= RUN2.SAFE_RADIUS) return true;
  return false;
}

/**
 * Whether a ball arriving at `base` retires this runner. Kid mode: any runner
 * racing there. Main mode: only FORCED runners (real force-outs) and runners
 * retreating there (doubled off) — an unforced advance must be tagged.
 */
function outAtBag(s: LivePlayState, r: RunnerState, base: 1 | 2 | 3 | 4, params: LiveParams): boolean {
  if (r.done !== null || r.returning || r.to !== base || r.to === r.from || r.progress >= 1) return false;
  if (concededLeg(s, r)) return false;
  if (!params.manualBaserunning) return true;
  return isForced(s, r) || r.to < r.from;
}

/** Angular resolution of the wild-throw sweep (steps over a half-turn). */
const WILD_SWEEP_STEPS = 24;

/**
 * Where a wild throw from `from` at `bag` comes to rest: OVERSHOOT_PX past the
 * bag, in the direction closest to the throw's line that keeps the ball ON THE
 * FIELD. PURE and exported so the reachability property test can sweep every
 * origin x base x venue.
 *
 * Two things have to hold at once. The ball must be REACHABLE — 1B and 3B sit
 * exactly on the foul lines, so a straight-line overshoot lands ~46-72px
 * outside the region fielders may occupy, and the chaser then presses against
 * the clamp boundary until MAX_PLAY_MS. But it must also still SAIL: plainly
 * clamping the straight-line point shortens the overshoot to ~26px at 1B/3B
 * while leaving it at the full 64px for 2B/home, which would make a wild throw
 * to a corner bag markedly cheaper than one up the middle. Rotating instead of
 * truncating keeps every wild throw equally costly, and puts an overthrow at
 * first down the right-field line — where a real one goes.
 */
export function wildSettlePoint(geo: FieldGeometry, from: Vec, bag: Vec): Vec {
  const len = Math.max(1, dist(from, bag));
  const base = Math.atan2(bag.y - from.y, bag.x - from.x);
  const at = (angle: number): Vec => ({
    x: bag.x + Math.cos(angle) * ERRORS.OVERSHOOT_PX,
    y: bag.y + Math.sin(angle) * ERRORS.OVERSHOOT_PX,
  });
  // Smallest rotation first, +ve before -ve, so the pick is deterministic.
  for (let i = 0; i <= WILD_SWEEP_STEPS; i++) {
    for (const sign of [1, -1] as const) {
      const cand = at(base + (sign * i * Math.PI) / WILD_SWEEP_STEPS);
      const clamped = clampToField(geo, cand, BALL_SETTLE_MARGIN);
      if (dist(clamped, cand) < 0.5) return clamped;
      if (i === 0) break; // +0 and -0 are the same direction
    }
  }
  // No direction keeps the full sail (a bag boxed in by a venue's fence) —
  // fall back to the straight line, clamped. Reachability still holds.
  const dir = { x: (bag.x - from.x) / len, y: (bag.y - from.y) / len };
  return clampToField(
    geo,
    { x: bag.x + dir.x * ERRORS.OVERSHOOT_PX, y: bag.y + dir.y * ERRORS.OVERSHOOT_PX },
    BALL_SETTLE_MARGIN
  );
}

/** The ball beat these runners to the bag — playground rules, they're out. */
function arriveThrow(s: LivePlayState, target: ThrowTarget, params: LiveParams): void {
  // ── A RELAY LEG. Nobody can be put out on a throw to a teammate, so this
  // branch returns BEFORE the runner loop below. That return is the whole
  // safety argument for the mechanic; do not restructure it away.
  if (target.kind === 'fielder') {
    const receiver = s.fielders[target.idx];
    const missed =
      s.ball.throw?.wild ||
      !receiver ||
      dist(receiver.pos, s.ball.pos) > params.cpuPickupRadius + LIVE.RELAY.SET_RADIUS;
    if (missed) {
      // A blown relay leaves the ball LIVE where it died — free bases.
      settleBallAt(s, s.ball.pos, true);
      finishRelay(s);
      return;
    }
    secureBall(s, target.idx);
    if (s.relay) {
      s.relay.legs += 1;
      if (s.relay.legs >= LIVE.RELAY.MAX_LEGS) {
        finishRelay(s);
      }
    }
    return;
  }

  const base = target.base;
  // A wild throw sails past the bag and dies loose — nobody's out, take a base!
  if (s.ball.throw?.wild) {
    settleBallAt(s, wildSettlePoint(s.geo, s.ball.throw.from, basePos(base)), true);
    s.wildLoose = true;
    return;
  }
  for (const r of s.runners) {
    if (halfHasThreeOuts(s)) break; // the third out ends the play — no fourth
    if (outAtBag(s, r, base, params)) {
      retireRunner(s, r);
      r.pos = { ...basePos(base) };
      s.events.push({ t: 'out', base, runner: r.charId });
    }
  }
  // The covering fielder takes it standing on the bag — but only if they were
  // near enough to plausibly get there. Now that a corner infielder can be
  // elected chaser and run into the corner after a ball, blindly using the
  // cover fielder would teleport them back across the field to receive a throw
  // at their own bag; the nearest available kid takes it instead.
  const bag = basePos(base);
  const coverIdx = s.fielders.findIndex((f) => f.position === BASE_COVER[base]);
  let idx = coverIdx >= 0 && dist(s.fielders[coverIdx].pos, bag) <= LIVE.CHASE.COVER_MAX_PX ? coverIdx : -1;
  if (idx < 0) {
    let best = Infinity;
    s.fielders.forEach((f, i) => {
      if (i === s.active && s.fielders.length > 1) return; // not the thrower
      const d = dist(f.pos, bag);
      if (d < best) {
        best = d;
        idx = i;
      }
    });
  }
  if (idx < 0) idx = s.active;
  s.fielders[idx].pos = { ...bag };
  secureBall(s, idx);
}

/** Carrier jogs onto a bag a runner is heading to → same as a throw beating them. */
function carrierTouchesBags(s: LivePlayState, params: LiveParams): void {
  const b = s.ball;
  if (b.phase !== 'held' || b.heldBy === null) return;
  const carrier = s.fielders[b.heldBy];
  const reach = s.mode === 'defense' ? params.pickupRadius : params.cpuPickupRadius;
  for (const base of [1, 2, 3, 4] as const) {
    if (dist(carrier.pos, basePos(base)) > reach) continue;
    for (const r of s.runners) {
      if (halfHasThreeOuts(s)) return; // the third out ends the play — no fourth
      if (outAtBag(s, r, base, params)) {
        retireRunner(s, r);
        r.pos = { ...basePos(base) };
        s.events.push({ t: 'out', base, runner: r.charId });
      }
    }
  }
  // Main mode: carrying the ball to a runner caught between bags = tag out.
  // This one rule is what makes rundowns happen with no special-case state.
  if (params.manualBaserunning) {
    for (const r of s.runners) {
      if (halfHasThreeOuts(s)) return;
      if (r.done !== null || r.returning || onABag(r)) continue;
      if (r.untaggable || concededLeg(s, r)) continue;
      if (dist(carrier.pos, r.pos) <= RUN2.TAG_RADIUS) {
        retireRunner(s, r);
        s.events.push({ t: 'out', base: Math.max(1, Math.min(4, r.to)) as 1 | 2 | 3 | 4, runner: r.charId });
      }
    }
  }
}

// The force to the next bag survives the trailing runner reaching their
// own bag, but ends on a catch, a trailing out or touching the forced bag.
function isForced(s: LivePlayState, r: RunnerState): boolean {
  if (s.flyCaught || r.done || r.returning || r.from !== r.startBase) return false;
  for (let b = 0; b < r.startBase; b++) {
    if (!s.runners.some(o => o.startBase === b && o.done !== 'out')) return false;
  }
  return true;
}

function retireRunner(s: LivePlayState, r: RunnerState): void {
  if (isForced(s, r)) {
    if (!r.isBatter) s.forcedRunnerOut = true;
    if (s.outsBefore + s.outs === 2) s.pendingRuns = undefined;
  }
  r.done = 'out';
  s.outs += 1;
}

function creditRuns(s: LivePlayState): void {
  if (!s.pendingRuns) return;
  for (const runner of s.pendingRuns) {
    s.runs += 1;
    s.events.push({ t: 'score', runner });
  }
  s.pendingRuns = undefined;
}

/** True once the half's third out is on the board — the play is already over. */
function halfHasThreeOuts(s: LivePlayState): boolean {
  return s.outsBefore + s.outs >= 3;
}

function moveRunners(s: LivePlayState, dtMs: number): void {
  for (const r of s.runners) {
    if (r.done !== null) continue;

    if (r.returning) {
      const target = basePos(r.startBase);
      r.pos = moveToward(r.pos, target, (r.speed * dtMs) / 1000);
      if (r.pos.x === target.x && r.pos.y === target.y) {
        r.returning = false;
        r.from = r.startBase;
        r.to = r.startBase;
        r.progress = 0;
      }
      continue;
    }

    if (r.to === r.from) {
      r.pos = { ...basePos(r.from) };
      continue;
    }

    // Run out a fly, but never overtake a teammate reading it at first.
    const waiting = r.isBatter && r.from === 0 &&
      s.runners.some(o => o !== r && o.done === null && o.from === 1 && o.to === 1);
    r.progress = Math.min(waiting ? RUN2.OCCUPIED_FIRST_LIMIT : 1, r.progress + dtMs / r.legMs);
    r.pos = lerpVec(basePos(r.from), basePos(r.to), r.progress);
    if (r.progress >= 1) {
      // Reaching a bag while a fly is up is reversible. At home, keep the
      // leg open so a catch sends the runner back without a score event.
      if (r.to === 4 && s.ball.phase === 'flight') continue;
      if (s.relay?.committed.length) {
        s.relay.committed = s.relay.committed.filter(c => c.id !== r.charId);
      }
      r.from = r.to;
      r.autoAdvance = undefined;
      r.progress = 0;
      r.touchedAt = s.elapsed;
      if (r.tagging) {
        // Retreating after a caught fly: keep backing up until the start base
        // is touched; then the runner is live again (and may have a queued send).
        if (r.from === r.startBase) {
          r.tagging = false;
          s.events.push({ t: 'safe', base: Math.max(1, r.from) as 1 | 2 | 3, runner: r.charId });
          if (r.goAfterTag) {
            r.goAfterTag = false;
            startLeg(s, r);
          }
        } else {
          startRetreatLeg(r);
        }
      } else if (r.to >= 4) {
        r.done = 'scored';
        (s.pendingRuns ??= []).push(r.charId);
      } else if (s.ball.phase !== 'flight') {
        // Clamp like the tagging branch above: `to` is 1-3 here in practice,
        // but the event contract is 1|2|3 and a 0 would leak to the announcer.
        s.events.push({ t: 'safe', base: Math.max(1, Math.min(3, r.to)) as 1 | 2 | 3, runner: r.charId });
      }
    }
  }
}

function decideRunning(s: LivePlayState, inputs: LiveInputs, params: LiveParams): void {
  if (s.mode === 'offense') {
    if (params.manualBaserunning) {
      for (const r of leadFirst(s.runners)) {
        if (r.done !== null || r.returning) continue;
        const forced = !s.flyCaught && isForced(s, r) &&
          (s.launch.type === 'grounder' || s.ball.phase !== 'flight' || s.outsBefore === 2);
        if (inputs.holdRunner === r.charId) {
          r.hold = true;
          r.goAfterTag = false;
          // Cancelling a request to round the bag means stop AT the bag.
          if (r.queued) {
            r.queued = false;
            continue;
          }
          if (!forced && !r.tagging && r.to > r.from && r.from > 0 &&
              !s.runners.some(o => o !== r && o.done === null && o.to === r.from)) {
            reverseLeg(r, s.elapsed);
          }
        }
        if (r.queued && r.from === r.to) {
          r.queued = false;
          startLeg(s, r); // recheck occupancy at the moment of the turn
          continue;
        }
        if (inputs.sendRunner === r.charId || (inputs.run && !s.flyCaught && !r.hold && r.from === r.to)) {
          r.hold = false;
          if (r.tagging) r.goAfterTag = true;
          else if (r.to < r.from && !s.runners.some(o => o !== r && o.done === null && o.to === r.from)) {
            reverseLeg(r, s.elapsed);
          } else startLeg(s, r);
        }
        if (r.tagging || r.from !== r.to || s.flyCaught) continue;
        // A runner waiting on a fly clears first when it lands. If the
        // batter was blocked, start him on that same tick.
        if (forced || r.from === 0) startLeg(s, r);
        else if (!r.hold && !r.isBatter && r.from === r.startBase &&
            s.ball.phase === 'rolling' && dist(s.ball.pos, HOME) >= BASEPATH_PX * LIVE.RELAY.DEPTH_LEGS &&
            dist(s.ball.pos, basePos(r.from + 1)) > LIVE.CPU_RUNNER_GREED_DIST) {
          startLeg(s, r, 'deep');
        } else if (!r.hold && r.isBatter && s.relay && !s.relay.delivered) {
          startLeg(s, r, 'relay');
        }
      }
      return;
    }
    if (s.flyCaught) return; // kid mode: everyone's walking back — no more advancing
    // A deep loose ball gives existing runners one automatic advance.
    if (!inputs.run && s.ball.phase === 'rolling' &&
        dist(s.ball.pos, HOME) >= BASEPATH_PX * LIVE.RELAY.DEPTH_LEGS) {
      for (const r of leadFirst(settledRunners(s))) {
        if (!r.isBatter && r.from === r.startBase && dist(s.ball.pos, basePos(r.from + 1)) > LIVE.CPU_RUNNER_GREED_DIST) startLeg(s, r);
      }
    }
    if (!inputs.run) return;
    // Lead runner first so nobody piles into an occupied base.
    for (const r of leadFirst(settledRunners(s))) startLeg(s, r);
    return;
  }

  // --- CPU baserunning (the player is fielding) ----------------------------
  if (s.flyCaught) {
    if (!params.manualBaserunning) return;
    // Tag-up-and-go: after (or during) the tag, a deep enough ball is worth a
    // dash for the next bag — the sac fly emerges from this rule.
    for (const r of s.runners) {
      if (r.done !== null) continue;
      const next = Math.min(4, (r.tagging ? r.startBase : r.from) + 1) as 1 | 2 | 3 | 4;
      const deep = dist(s.ball.pos, basePos(next)) > LIVE.CPU_RUNNER_GREED_DIST;
      if (!deep) continue;
      if (r.tagging) r.goAfterTag = true;
      else if (r.to === r.from) startLeg(s, r);
    }
    return;
  }

  const ballLoose = s.ball.phase === 'flight' || s.ball.phase === 'rolling';
  const landed = s.ball.phase !== 'flight' && s.ball.phase !== 'thrown';
  // Nobody's picked it up in forever? Kids notice. Everybody goes.
  const unattended = ballLoose && landed && s.elapsed - s.landedAt > LIVE.CPU_RUNNER_PATIENCE_MS;
  for (const r of leadFirst(settledRunners(s))) {
    // A kid who JUST touched a bag holds it for a beat. `moveRunners` completes
    // a leg and this policy runs later in the SAME tick, so without the dwell a
    // runner can be re-launched with zero frames on the base — the other half
    // of the ping-pong. Human sends and tag-up queues deliberately skip this.
    if (r.touchedAt !== undefined && s.elapsed - r.touchedAt < RUN2.BASE_DWELL_MS) continue;
    const next = (r.from + 1) as 1 | 2 | 3 | 4;
    // Forced runners take off once it's clearly not a catchable fly.
    if (isForced(s, r) && (s.launch.type === 'grounder' || landed)) {
      startLeg(s, r);
      continue;
    }
    // Greedy extra base while the ball is loose: it's far from the bag, or
    // it's just lying there unattended.
    if (ballLoose && landed && (unattended || dist(s.ball.pos, basePos(next)) > LIVE.CPU_RUNNER_GREED_DIST)) {
      startLeg(s, r);
    }
  }

  // Main mode: a CPU runner caught with the carrier ahead of them turns back
  // (which is what turns a botched advance into a real rundown).
  if (params.manualBaserunning && s.ball.phase === 'held' && s.ball.heldBy !== null) {
    const carrier = s.fielders[s.ball.heldBy];
    for (const r of s.runners) {
      if (r.done !== null || r.to === r.from || r.to < r.from || r.tagging) continue;
      // A FORCED runner has nowhere to go back to — the bag behind them is
      // taken and they're out there either way. This also excludes the batter
      // (isForced is true for a batter at base 0), which is what stops the
      // turn-back-to-home flip-flop at its source.
      if (isForced(s, r)) continue;
      // ...and don't turn the same kid around again on the very next beat.
      if (r.reversedAt !== undefined && s.elapsed - r.reversedAt < RUN2.REVERSE_COOLDOWN_MS) continue;
      const bag = basePos(r.to);
      const carrierAhead = dist(carrier.pos, bag) + 20 < dist(r.pos, bag);
      if (carrierAhead && dist(carrier.pos, r.pos) < RUN2.CPU_PANIC_DIST && r.progress < 0.8) {
        reverseLeg(r, s.elapsed);
      }
    }
  }
}

export interface ExtraBaseAdvice {
  base: number;
  risky: boolean;
}

/** A conservative read for the lead runner, never an order. Compare the
 *  whole trip (including the rest of the current leg) to a clean pickup
 *  and throw. Only count relay protection once the cutoff actually starts:
 *  a bounce can carry the ball back into direct throwing range. */
export function extraBaseAdvice(s: LivePlayState, params: LiveParams): ExtraBaseAdvice | undefined {
  if (!params.manualBaserunning || s.mode !== 'offense' || s.phase !== 'live' ||
      s.flyCaught || s.ball.phase === 'flight') return;
  const live = leadFirst(s.runners.filter(r => !r.done));
  const r = live[0];
  if (!r || r.returning || r.tagging || r.to < 1 || r.to >= 4 || r.to < r.from ||
      r.autoAdvance || (r.from !== r.to && !isForced(s, r) && !r.queued) ||
      live.some(o => o !== r && (o.queued || o.autoAdvance || o.tagging || o.to >= r.to))) return;

  const base = r.to + 1;
  const turnMs = r.to === r.from ? 0 : (1 - r.progress) * r.legMs;
  const b = s.ball;
  const waitMs = Math.max(0, params.cpuThrowDelayMs - (s.elapsed - s.heldAt));
  if (s.relay && !s.relay.delivered) {
    // The defence concedes a leg already underway when the relay arrives.
    const inAir = b.throw ? b.throw.totalMs - b.throw.t : 0;
    const remaining = LIVE.RELAY.MAX_LEGS - s.relay.legs - 1;
    const earliest = (b.phase === 'thrown' ? inAir : waitMs) + remaining * params.cpuThrowDelayMs;
    return { base, risky: turnMs + RUN2.BASE_DWELL_MS >= earliest };
  }
  const f = s.fielders[s.active];
  const reach = params.cpuPickupRadius * (f.reach ?? 1);
  // A grounder can roll *to* its fielder. Don't recommend running just
  // because the ball is still far from their glove at contact.
  const pickup = b.phase === 'rolling' ? chaseTarget(s) : b.pos;
  const pickupMs = 1000 * Math.max(0, dist(pickup, f.pos) - reach) / chaseSpeedOf(s, params, f);
  const readyMs = b.phase === 'rolling' ? pickupMs + params.cpuThrowDelayMs : waitMs;
  const throwMs = 1000 * dist(pickup, basePos(base)) / (params.cpuThrowSpeed * cannonOf(f));
  const runMs = turnMs + 1000 * BASEPATH_PX / r.speed;
  return { base, risky: b.phase === 'thrown' || runMs + RUN2.BASE_DWELL_MS >= readyMs + throwMs };
}

/** Start a runner's next leg if the base ahead is genuinely open. */
function startLeg(s: LivePlayState, r: RunnerState, autoAdvance?: RunnerState['autoAdvance']): void {
  if (r.done !== null || r.returning || r.to !== r.from) return;
  const next = Math.min(4, r.from + 1) as 1 | 2 | 3 | 4;
  if (next !== 4) {
    // Occupied or already claimed by a teammate → hold.
    const taken = s.runners.some(
      (o) => o !== r && o.done === null && !o.returning && (o.to === next || (o.to === o.from && o.from === next))
    );
    // The batter can leave home while first is occupied on a fly.
    // moveRunners keeps them short of the bag until the runner clears it.
    if (taken && !(s.mode === 'offense' && r.isBatter && next === 1 && s.ball.phase === 'flight')) return;
  }
  r.to = next;
  r.autoAdvance = autoAdvance;
  r.progress = 0;
  r.legMs = Math.max(1, (dist(basePos(r.from), basePos(next)) / r.speed) * 1000);
  s.events.push({ t: 'run', runner: r.charId });
}

function checkTermination(s: LivePlayState, params: LiveParams): void {
  if (s.phase === 'done') return;

  // Nobody can make a play after the last runner scores, even on a loose ball.
  if (halfHasThreeOuts(s) || s.runners.every(r => r.done !== null)) {
    endPlay(s);
    return;
  }

  if (s.elapsed >= params.maxPlayMs) {
    // Never stall: stragglers settle safely on the base behind them.
    for (const r of s.runners) {
      if (r.done !== null) continue;
      if (r.returning) {
        r.from = r.startBase;
        r.to = r.from;
      }
      // "Behind them" is min(from, to), NOT from. `reverseLeg` SWAPS the pair,
      // so a runner turned back from the plate carries from === 4 while running
      // toward third, having never touched home. Settling them on `from` put a
      // live runner on base 4: no run scored, and finishLivePlay writes
      // bases[3] on a 3-element tuple, so the runner silently vanished from the
      // inning. Both clamps are the same rule at the two ends — a batter-runner
      // has nothing behind them (and a whole play went by without the defense
      // retiring them, so they reached), and nobody may settle ON home without
      // the run being scored.
      const behind = Math.max(1, Math.min(3, Math.min(r.from, r.to))) as Base;
      r.from = behind;
      r.to = behind;
      r.progress = 0;
      r.pos = { ...basePos(r.from) };
      r.returning = false;
    }
    endPlay(s);
    return;
  }

  const everyoneSettled = s.runners.every(
    // A batter still standing at the plate is not "settled" — ending here
    // would drop them from the inning (finishLivePlay records no base and no
    // out). They are either running or already retired.
    (r) => r.done !== null || (!r.returning && r.to === r.from && r.from > 0)
  );
  if (everyoneSettled && s.ball.phase === 'held') {
    // Give the offence time to react to an outfield pickup. In Classic
    // let the actual cutoff finish even if everyone is standing on a bag.
    if (s.mode === 'offense' && !s.flyCaught && s.runners.some(r => r.done === null)) {
      if (s.relay && !s.relay.delivered) return;
      const edge = BASEPATH_PX * LIVE.RELAY.DEPTH_LEGS;
      const carrier = s.ball.heldBy === null ? undefined : s.fielders[s.ball.heldBy];
      if (carrier?.position.endsWith('F') && s.elapsed - s.heldAt < RUN2.SHALLOW_DECISION_MS &&
          s.runners.some(r => !r.done && !r.hold && r.from > 0 &&
            (r.from === 3 || !s.runners.some(o => !o.done && o.to === r.from + 1)))) return;
      if (dist(s.ball.pos, HOME) >= edge) {
        if (s.elapsed - s.heldAt < RUN2.OUTFIELD_DECISION_MS) return;
        // Easy mode and strong arms can skip the normal cutoff. With no
        // race left, toss it to the mound before closing the play.
        const idx = s.fielders.findIndex(f => f.position === 'P' && dist(f.pos, HOME) < edge);
        if (idx >= 0 && idx !== s.ball.heldBy) {
          launchThrow(s, { kind: 'fielder', idx, at: { ...s.fielders[idx].pos } },
            params.cpuThrowSpeed, 0, false, s.fielders[s.active]);
          return;
        }
      }
    }
    // The sac-fly decision belongs to a runner on base. With only the
    // retired batter (or after the last tag out), there is no one to send.
    if (
      params.manualBaserunning &&
      s.flyCaught &&
      s.mode === 'offense' &&
      s.runners.some(r => !r.isBatter && r.done === null) &&
      s.elapsed - s.catchAt < RUN2.SAC_WINDOW_MS
    ) {
      return;
    }
    endPlay(s);
  }
}

function endPlay(s: LivePlayState): void {
  creditRuns(s);
  for (const r of s.runners) {
    if (r.queued) r.queued = false;
    r.autoAdvance = undefined;
  }
  s.phase = 'done';
  s.events.push({ t: 'playOver' });
}

// --- The cutoff relay ------------------------------------------------------

/** Infield positions, in cutoff-preference order per side of the field. */
const MIDDLE_INFIELD: PositionId[] = ['SS', '2B'];
const CORNER_INFIELD: PositionId[] = ['1B', '3B'];

/**
 * Should the CPU relay this ball in rather than throw at a bag?
 *
 * DEPTH-based, not position-based, on purpose: it is venue-robust, and it
 * correctly makes an INFIELDER who chased into the gap relay too (he has no
 * play at first either) while denying a relay to a centre fielder who charged
 * a shallow bloop.
 */
function shouldRelay(s: LivePlayState, params: LiveParams): boolean {
  return (
    s.mode === 'offense' && // CPU defense only
    params.manualBaserunning && // CLASSIC only — kid mode already yields hits
    !s.flyCaught && // a caught fly is an OUT, not a hit
    !s.relay && // arm at most once per play
    dist(s.ball.pos, HOME) >= BASEPATH_PX * LIVE.RELAY.DEPTH_LEGS &&
    pickCutoff(s) !== null
  );
}

/** The cutoff man: the middle infielder on the ball's side, never the carrier. */
function pickCutoff(s: LivePlayState): number | null {
  const left = s.ball.pos.x < HOME.x;
  const order = left
    ? [MIDDLE_INFIELD[0], MIDDLE_INFIELD[1], ...CORNER_INFIELD]
    : [MIDDLE_INFIELD[1], MIDDLE_INFIELD[0], ...CORNER_INFIELD];
  for (const pos of order) {
    const idx = s.fielders.findIndex((f) => f.position === pos);
    if (idx >= 0 && idx !== s.active && s.fielders[idx].fumbleUntil <= s.elapsed) return idx;
  }
  return null;
}

/**
 * Where the cutoff sets up: second-base DEPTH, on the ball's own line out from
 * home. Deliberately not ON the bag — a fielder parked on second makes second
 * unreachable forever, which is precisely why BB returns the ball to the
 * pitcher instead of leaving it there.
 */
function relaySpotFor(s: LivePlayState): Vec {
  const d = dist(s.ball.pos, HOME) || 1;
  const reach = BASEPATH_PX * LIVE.RELAY.CUTOFF_DEPTH_LEGS;
  return clampToField(s.geo, {
    x: HOME.x + ((s.ball.pos.x - HOME.x) / d) * reach,
    y: HOME.y + ((s.ball.pos.y - HOME.y) / d) * reach,
  });
}

/**
 * Fire the next leg. Leg 1 waits for the cutoff man to get set (capped by
 * SET_WAIT_MAX_MS so a fumbling cutoff can never hang the play); leg 2 goes to
 * the pitcher, which is what ends the relay.
 */
function throwRelayLeg(
  s: LivePlayState,
  params: LiveParams,
  rng: () => number,
  carrier: FielderState | undefined,
  mult: number
): void {
  if (!s.relay) {
    const cutoff = pickCutoff(s);
    if (cutoff === null) return;
    s.relay = { cutoff, spot: relaySpotFor(s), legs: 0, delivered: false, committed: [] };
  }
  const rel = s.relay;
  // Leg 1 goes to the cutoff man; the LAST leg goes back to the pitcher, which
  // is what actually ends the relay. Without the second target the cutoff threw
  // to himself — a zero-length throw that arrived instantly and delivered the
  // ball without any of the time the relay exists to spend.
  const lastLeg = rel.legs >= LIVE.RELAY.MAX_LEGS - 1;
  const toIdx = lastLeg ? s.fielders.findIndex((f) => f.position === 'P') : rel.cutoff;
  if (toIdx < 0 || toIdx === s.ball.heldBy) {
    // Nobody to relay to (a one-fielder test fixture, or the pitcher IS the
    // carrier). Concede and stop — never spin.
    finishRelay(s);
    return;
  }
  const receiver = s.fielders[toIdx];
  if (!lastLeg) {
    const set = dist(receiver.pos, rel.spot) <= LIVE.RELAY.SET_RADIUS;
    if (!set && s.elapsed - s.heldAt < params.cpuThrowDelayMs + LIVE.RELAY.SET_WAIT_MAX_MS) return;
  }
  const wild = rollThrowError(carrier?.arm ?? 5, 0.8, mult, rng);
  launchThrow(
    s,
    { kind: 'fielder', idx: toIdx, at: { ...receiver.pos } },
    params.cpuThrowSpeed,
    rng() * params.cpuThrowErrorMs,
    wild,
    carrier
  );
}

/** A missed cutoff cannot give the defence a better play than a clean
 *  relay. The ball stays live, but runners already moving get the same leg. */
function finishRelay(s: LivePlayState): void {
  if (!s.relay || s.relay.delivered) return;
  s.relay.delivered = true;
  s.relay.committed = s.runners
    .filter((r) => r.done === null && r.to !== r.from)
    .map((r) => ({ id: r.charId, to: r.to }));
}

/** One runner and one destination. A teammate's extra send doesn't
 *  reopen a play on this runner, but turning toward a new bag does. */
function concededLeg(s: LivePlayState, r: RunnerState): boolean {
  return s.relay?.committed.some(c => c.id === r.charId && c.to === r.to) ?? false;
}

function canTargetRunner(s: LivePlayState, r: RunnerState): boolean {
  return r.done === null && !r.returning && r.to !== r.from && !concededLeg(s, r);
}

// --- Policies & helpers ----------------------------------------------------

/**
 * Where to throw: the highest base where the throw can still beat a runner;
 * if nobody's gettable, fire at the lead runner's target anyway (pressure).
 */
export function chooseThrowTarget(s: LivePlayState, throwSpeed: number): 1 | 2 | 3 | 4 {
  const movers = s.runners.filter(r => canTargetRunner(s, r));
  if (movers.length === 0) return 1;
  const bestBase = bestBeatableBase(s, throwSpeed);
  if (bestBase !== null) return bestBase;
  // A retreating lead runner has `to` behind them; base 0 is not a throwable
  // target (BASE_COVER has no entry) and would leak out of the event contract.
  const lead = leadFirst(movers)[0].to;
  return lead >= 1 && lead <= 4 ? (lead as 1 | 2 | 3 | 4) : 1;
}

/** The highest base where a throw would beat the runner racing to it (or null). */
function bestBeatableBase(s: LivePlayState, throwSpeed: number): 1 | 2 | 3 | 4 | null {
  let bestBase: 1 | 2 | 3 | 4 | null = null;
  for (const r of s.runners) {
    if (!canTargetRunner(s, r)) continue;
    if (r.to < 1 || r.to > 4) continue; // retreating past first: not a bag we throw to
    const base = r.to as 1 | 2 | 3 | 4;
    const throwMs = (dist(s.ball.pos, basePos(base)) / throwSpeed) * 1000;
    const runnerMs = (1 - r.progress) * r.legMs;
    if (throwMs < runnerMs && (bestBase === null || base > bestBase)) bestBase = base;
  }
  return bestBase;
}

function settledRunners(s: LivePlayState): RunnerState[] {
  return s.runners.filter(
    (r) => r.done === null && !r.returning && r.to === r.from && r.from < 4
  );
}

function leadFirst(runners: RunnerState[]): RunnerState[] {
  return [...runners].sort((a, b) => b.from - a.from);
}

function anyForwardMover(s: LivePlayState): boolean {
  return s.runners.some(r => canTargetRunner(s, r));
}

/**
 * How long the CPU sits on a caught fly before it may throw.
 *
 * The gather beat is what makes a sac fly from third a real race — the fielder
 * has to come down and set before the ball can leave. But it is about runners
 * ADVANCING. A runner scrambling BACK to the bag they left is the opposite play
 * (the throw behind), and stacking both beats made doubling off arithmetically
 * impossible: 1192ms of cpuThrowDelay + 1100ms of gather = 2292ms, against a
 * runner who is already most of the way back.
 *
 * That went unnoticed until 2026-07-28 because the carrier never needed to
 * throw — it simply ran the runner down and tagged them, a footrace only
 * winnable while fielders moved at 2.5x runner speed. Once LIVE.FIELDER_RUN_RATIO
 * made them the same kids, the tag stopped landing and the missing throw showed.
 */
function catchGatherFor(s: LivePlayState, params: LiveParams): number {
  if (!params.manualBaserunning || !s.flyCaught) return 0;
  return anyRetreatingTarget(s) ? 0 : RUN2.CATCH_GATHER_MS;
}

/** A live runner heading BACK to the bag they left — a throw-behind target. */
function anyRetreatingTarget(s: LivePlayState): boolean {
  return s.runners.some((r) => r.done === null && !r.returning && r.to < r.from && r.to >= 1);
}

// --- Wrap-up ---------------------------------------------------------------

/** Summarize a finished play so the rules layer can fold it into the inning. */
export function finishLivePlay(s: LivePlayState): LiveOutcome & { hitBases: Base } {
  const bases: [boolean, boolean, boolean] = [false, false, false];
  const baseIds: [string | null, string | null, string | null] = [null, null, null];
  for (const r of s.runners) {
    if (r.done === 'out' || r.done === 'scored') continue;
    // Belt-and-braces: a live runner still at base 0 would be reported on no
    // base and not out, and applyLivePlay would silently DELETE them from the
    // inning. Nothing should reach here at 0 any more; if anything does, the
    // batter reached first rather than evaporating.
    const at = r.from <= 0 ? 1 : r.from;
    if (at >= 1 && at <= 3) {
      bases[at - 1] = true;
      baseIds[at - 1] = r.charId;
    }
  }
  const batter = s.runners.find((r) => r.isBatter)!;
  return {
    outs: s.outs,
    runs: s.runs,
    bases,
    baseIds,
    batterOut: batter.done === 'out',
    // A tag while stretching a hit costs the out, not the bag already
    // earned. Reversing direction swaps the leg ends. A catch cancels
    // even a provisional touch of first, and a force is a choice.
    hitBases: s.flyCaught || s.forcedRunnerOut ? 0
      : batter.done === 'out' ? Math.min(batter.from, batter.to) as Base : batter.from,
    flyCaught: s.flyCaught,
    description: describePlay(s, batter.from),
  };
}

function describePlay(s: LivePlayState, batterBase: Base): string {
  let line: string;
  if (s.outs >= 2) line = 'DOUBLE PLAY!';
  else if (s.flyCaught) line = 'CAUGHT IT!';
  else if (s.outs === 1) line = s.forcedRunnerOut ? 'RUNNER OUT!' : 'OUT!';
  // Name the hit that put the batter on base, including after an auto pitch.
  else line = ['SAFE!', 'HIT! SAFE AT 1ST!', 'HIT! SAFE AT 2ND!', 'HIT! SAFE AT 3RD!', 'INSIDE-THE-PARK HOMER!'][batterBase];
  if (s.runs > 0) line += `\n+${s.runs} RUN${s.runs > 1 ? 'S' : ''}!`;
  return line;
}
