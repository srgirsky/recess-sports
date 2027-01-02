// ---------------------------------------------------------------------------
// A whole game, headless. PURE.
//
// ★ THIS IS WHERE THE FIVE SHARED `systems/` MODULES GET THEIR FIRST REAL USE,
// which `purity.lint.test.js` has been guarding for three PRs while nothing
// leaned on it: `inning`, `gameflow`, `stats`, `lineup` and `draft` were
// whitelisted as "verified shareable", and the whitelist's own test admits the
// fence "had never been leaned on". It is now. The count, the walk, the
// between-halves decision and the stat fold are v1's code, unmodified, running
// under v2's physics.
//
// ★ WHAT IS NOT RESTATED. v2 does not own a count — `inning.applyAtBat` does,
// including the rule that a foul is a strike but never the third and that the
// count resets on every batter-done branch. v2 does not own the extra-innings
// decision — `gameflow.decideAfterHalf` does. Re-implementing either would be
// two sources of truth for a rule nobody has any reason to change.
//
// ★ THREE SEAMS THAT BITE, each of which has a test:
//
//   1. `applyLivePlay` DROPS `baseIds` and resets the count. It reads only
//      `outs`, `runs`, `bases` and `batterOut`. So per-kid run attribution has
//      to be taken off the play's own events BEFORE folding, or every run in the
//      game becomes anonymous at the seam.
//   2. `decideAfterHalf(inning, half, regulation, awayScore, homeScore, …)`
//      takes AWAY THEN HOME, while `shouldSkipBottom` and `isWalkOff` in the
//      same file take HOME THEN AWAY. Reversed, three functions apart.
//   3. `lineupIdx` is advanced by the CALLER, not the reducer, and only when
//      `batterDone`. v1 does it at four separate sites.
// ---------------------------------------------------------------------------

import type { Character } from '../../data/types';
import { ATBAT, GAME, PLAY, RUN } from './params';
import {
  choosePitch,
  cpuSwingAtSec,
  zoneMiss,
  resolvePitch,
  throwPitch,
  type PitchPlan,
  type PitchResult,
  type PitchSpec,
} from './atbat';
import { isSpecialPitch } from './pitch';
import {
  catcherOf,
  cpuWantsSteal,
  jumpSecOf,
  pickoffRace,
  pickoffThrowSec,
  runnerSecTo,
  stealRace,
  type StealResult,
  type StealSpec,
  type StealTarget,
} from './steal';
import type { BallState } from './flight';
import type { PitchKind } from './pitch';
import { flyToPlate, releasePitch } from './pitch';
import { resolvePlate, type PlateOverrides, type PlateParams } from './params';
import type { Features } from './features';
import {
  clutchFiring,
  familyLookup,
  hasGreenLight,
  hitByPitch,
  jumpCapSec,
  neverSwings,
  siblingsTogether,
  slipsTheTag,
  storyDefence,
  throwsHeater,
  throwsWobbler,
  wasMoonshot,
  zoneScale,
  type StoryBeat,
} from './quirks';
import { drainPitch, effectivePitching, newStamina } from './stamina';
import type { StaminaState } from './stamina';
import { addJuice, cpuPickSpecialPitch, cpuWantsSpend, isSpecialSpend, newJuice, spend, spendSide } from './juice';
import type { JuiceGain, JuiceState, PowerKind, SpendKind } from './juice';
import {
  beginPlay,
  finishPlay,
  stepPlay,
  type PlayInputs,
  type PlayOutcome,
  type PlayState,
  type Retirement,
} from './play';
import type { LaunchSpec } from './launch';
import { planDefence, type DefencePlan } from './lineup';
import { DEFAULT_GEOMETRY, type FieldGeometry, type PositionId } from './field';
import type { Rng } from './rng';
import { cpuShift, type Shift } from './shifts';
import { assistBatter, assistPitchPlan, assistSwing, cpuRunsOn, type Skill } from './assist';

import { applyAtBat, applyLivePlay, applySteal, isHalfOver, newHalfInning } from '../../systems/inning';
import { decideAfterHalf, isWalkOff, shouldSkipBottom } from '../../systems/gameflow';
import { foldStats, type KidStats, type StatEvent } from '../../systems/stats';
import type { AtBatResult } from '../../systems/atbat';

export interface TeamSpec {
  name: string;
  /** Nine ids. `planDefence` decides where they stand. */
  ids: string[];
  /** Optional player-chosen batting order; omitted teams use the stat planner. */
  order?: string[];
}

/**
 * What a batted ball turned into, from the batter's point of view.
 *
 * `'out'` covers batter outs and force plays on teammates. Extra-base cases are
 * DERIVED from where he ended up rather than decided anywhere, which is the
 * same discipline `PlayOutcome` follows for everything else.
 */
export type HitType = 'out' | '1B' | '2B' | '3B' | 'HR';

/**
 * Everything the sim knows and then throws away.
 *
 * ★ WHY AN OBSERVER RATHER THAN A RETURN VALUE. `GameTally` is nine integers,
 * and every batted ball's launch angle, exit velocity, spray and spin is
 * computed, handed to the play, and dropped two lines later. The harness needs
 * all of it — but a `GameResult` carrying 32,000 batted balls would make every
 * caller pay for a measurement only one of them wants, and 50,000 plate
 * appearances of retained objects is a memory bill for nothing. A callback
 * streams them: the aggregator buckets each event and keeps none.
 *
 * It is also the shape `play.ts` already uses for `PlayEvent`, so there is one
 * idiom for "the sim is telling you what happened" rather than two.
 */
export type SimEvent =
  | {
      t: 'pitch';
      kind: PitchResult['kind'];
      /** Where it ACTUALLY crossed, per the umpire — not where it was aimed. */
      inZone: boolean;
      miss?: ReturnType<typeof zoneMiss>;
      swung: boolean;
      /** Signed swing timing. Null when the batter took the pitch. */
      timingErrorSec: number | null;
      balls: number;
      strikes: number;
    }
  | {
      t: 'contact';
      launch: LaunchSpec;
      hit: HitType;
      /** The batter circled the bases with the ball still in play. */
      insidePark?: true;
      /** Fair contact can retire a teammate even when the batter reaches. */
      play?: { outs: Retirement[]; batterId: string; runs: number; sideOut: boolean };
      flyCaught: boolean;
      foul: boolean;
      /** The same signed timing error that produced this contact. */
      timingErrorSec: number;
    }
  | {
      /**
       * The plate appearance is DONE. Mirrors the `stats` pushes at the same
       * two sites — an observer restatement, never a second source of truth:
       * `result: 'hit'` iff a `{t:'hit'}` stat was pushed, `'choice'` for a fielder's
       * choice (reached on a teammate's force), `'k'|'out'` when the
       * batter was retired without a hit, `'walk'` for a free pass
       * (a walk is not an official at-bat). The HUD's today-lines read this;
       * `GameResult` does not carry events, so the golden fingerprints hold.
       */
      t: 'pa';
      batterId: string;
      pitcherId: string;
      result: 'k' | 'walk' | 'hit' | 'choice' | 'out';
      /** Keep the hit in the box and react to the out on the next leg. */
      outAdvancing?: true;
    }
  | {
      /**
       * A side spent its juice (`features.juice`, `sim/juice.ts`) — a person's
       * proposal the sim could afford, or the CPU's roll. Fired on the windup
       * it was bought in; a power lasts the plate appearance, a special pitch
       * (`features.specialPitches`, a `SpecialPitchKind` here) lasts the one
       * pitch it was bought for.
       */
      t: 'spend';
      side: 'away' | 'home';
      kind: SpendKind;
    }
  | {
      /**
       * A stolen-base race resolved (`sim/steal.ts`), the instant the pitch
       * arrives. `from` and `to` are bags; `relayed` says the throw went
       * catcher -> pitcher -> bag; `human` says a person ordered it. Until
       * this existed a steal was invisible: nothing was emitted and the
       * runner simply stood on the next bag a frame later, ten times a game.
       */
      t: 'steal';
      runnerId: string;
      from: 1 | 2;
      to: 2 | 3;
      safe: boolean;
      marginSec: number;
      relayed: boolean;
      human: boolean;
    }
  | {
      /**
       * A kid's story happening, the instant it does (`GameSpec.stories`,
       * `quirks.ts` `StoryBeat`). Never emitted with the flag off. It restates
       * nothing the other events carry: it is the NAME of the moment, for a
       * view that wants to say it.
       */
      t: 'story';
      kidId: string;
      beat: StoryBeat;
      /** Actual destination when a fielder mixes up the bases. */
      toBase?: 1 | 2 | 3 | 4;
    }
  | {
      /**
       * A throw over to a bag (`sim/steal.ts` pickoffRace), the instant it
       * resolved; the view animates the throw after the fact off the windup
       * frame's `pickoff`. `leaning` says he had decided to go on this pitch;
       * `leadFt` is the lead he was returning from. A person's verb only — the
       * CPU never throws over, as in v1.
       */
      t: 'pickoff';
      runnerId: string;
      base: 1 | 2;
      out: boolean;
      marginSec: number;
      leaning: boolean;
      leadFt: number;
    };

/**
 * One resumable instant of a game.
 *
 * ★ WHY THE FLOW IS A GENERATOR. `simulateGame` is four nested synchronous
 * loops, and rendering live means the INNERMOST one is driven by the frame loop
 * — so the outer three have to become resumable. Writing a separate live driver
 * would be a SECOND IMPLEMENTATION of the game flow, which is exactly what
 * `bounce.ts`'s `stepLooseBall` note exists to prevent ("where is it going" and
 * "where did it go" are one implementation) and what would drift silently from
 * the 50,000-plate-appearance harness every record now rests on.
 *
 * So the flow yields and `simulateGame` drains it: one implementation, two
 * drivers, the way `layout.browser.js` serves both the dev overlay and the CI
 * audit. Measured before committing to it — a per-tick `yield` costs 9ns,
 * about 0.7% of the harness's real per-tick work.
 *
 * ★ THE FRAME IS A VIEW, NOT A COPY. `play` is the live `PlayState` itself, not
 * a clone: the render layer reads it within the tick and keeps nothing, and
 * cloning nine fielders and four runners sixty times a second to protect
 * against a caller that does not exist is a cost with no buyer. `bridge.ts` is
 * the only consumer and a lint holds it read-only.
 */
/**
 * One tick, as the view sees it.
 *
 * ⚠️ ★ THE SAME OBJECT IS YIELDED EVERY TICK, MUTATED IN PLACE. Read it and be
 * done with it; **never retain it**. Push frames into an array and you get N
 * references to one object holding whatever the LAST tick left behind — every
 * historical reading silently becomes the present one. There is no error and no
 * test failure, because every field is a plausible value; a sweep collecting
 * 5,000 frames and then asking for the peak ball count answers 0.
 *
 * That is not hypothetical: it is what `scoreboardModel.test.ts` hit while
 * trying to establish the pip capacities, and the trap survived because
 * `runPlayLive` already said "the `frame` object is REUSED across ticks — see
 * `LiveFrame`" and this interface, the thing it pointed at, did not say so.
 *
 * The reuse is DELIBERATE and stays: this yields once per sim tick through a
 * 50,000-plate-appearance harness, and the allocation is the one cost the
 * generator refactor was measured against (see `simulateGameLive`). Fold as you
 * iterate, or copy the fields you need.
 */
export interface LiveFrame {
  /**
   * ★ `windup` IS THE BEAT IN WHICH THE PITCHER DECIDES, and it exists for the
   * same reason the pitch is now yielded before it resolves: a choice a person
   * makes must be collected BEFORE the thing it decides happens. Without it the
   * only yield preceding a throw is the PREVIOUS pitch's, so a player would be
   * choosing pitch N during pitch N-1's flight.
   */
  phase: 'windup' | 'pitch' | 'live' | 'between';
  inning: number;
  half: 'top' | 'bottom';
  outs: number;
  balls: number;
  strikes: number;
  awayScore: number;
  homeScore: number;
  /**
   * Runs per inning so far, `[[awayTop, homeBottomOrNull], …]` — the SAME
   * accumulating array `GameResult.lineScore` publishes at the end, shared by
   * reference. The frame is already mutated in place every tick and views
   * read-and-drop, so a snapshot copy per tick would spend allocation on a
   * guarantee nobody uses.
   */
  lineScore: ReadonlyArray<readonly [number, number | null]>;
  bases: [boolean, boolean, boolean];
  /**
   * WHO is on each base, between plays.
   *
   * ★ THE FRAME CARRIES THIS FOR THE SAME REASON IT CARRIES `defence`: a runner
   * exists between pitches too. `bases` is three booleans for the scoreboard's
   * diamond, and until this field existed the view could only draw a runner
   * inside a live `PlayState` — so a kid who singled stood on first for one
   * frame, vanished at the between cut, and reappeared at the next contact.
   * Nine fielders on their posts and an empty bag with a lit pip is not a
   * runner on first. The identities are the half's own `occupants`, copied.
   */
  baseIds: [string | null, string | null, string | null];
  /**
   * The three batters due up for the team that bats NEXT half, in order: the
   * inning-break board's AT BAT / ON DECK / IN THE HOLE. Set once per half
   * (the fielding team's place in its order does not move while it fields),
   * and read-only data: no draw, so no fingerprint depends on it.
   */
  nextUp: [string, string, string];
  /** The batter and the pitcher, for the view to pose. */
  batterId: string;
  pitcherId: string;
  /**
   * Who is fielding where.
   *
   * ★ THE FRAME CARRIES THIS BECAUSE THE DEFENCE EXISTS BETWEEN PITCHES TOO.
   * Without it the view can only draw whoever is in a live `PlayState`, so the
   * nine fielders vanish the moment a play ends and reappear on contact — which
   * is exactly what the first watch of `/v2/?play=1` showed: an empty park with
   * one enormous batter in it.
   */
  defence: Record<string, PositionId>;
  /** Live only: the play in progress. Null between pitches. */
  play: PlayState | null;
  /** On a `pitch` frame: the released ball and how long it flies. */
  pitch: {
    release: BallState;
    /** Actual plate crossing, in feet. For feedback once the pitch has passed. */
    crossing: { x: number; y: number };
    travelSec: number;
    kind: PitchKind;
    /** CPU-only preview for render timing. Null means the CPU takes. */
    cpuSwingAtSec: number | null;
  } | null;
  /**
   * On a `pitch` frame: the runner going on this pitch, if one is. Decided
   * before the throw with no draw (`decideSteal`), so the view can show him
   * break at release and arrive about `runnerSec` later; the race resolves
   * when the pitch does and `{t:'steal'}` says how. Null on every other frame.
   */
  steal: { runnerId: string; from: 1 | 2; to: 2 | 3; runnerSec: number } | null;
  /**
   * On the `windup` frame yielded right after a throw over: what it did, so
   * the view can play it — the ball reaches the bag `throwSec` after the first
   * motion, and the runner was returning from `leadFt`. Null otherwise.
   */
  pickoff: {
    runnerId: string;
    base: 1 | 2;
    out: boolean;
    leaning: boolean;
    leadFt: number;
    throwSec: number;
  } | null;
  /**
   * On `windup` and `between` frames: how many throws over the pitcher has
   * left this plate appearance, 0 when there is nobody to throw at (no runner
   * on first or second, or a league whose CPU runners never go). The view
   * shows PICK OFF off this.
   */
  pickoffsLeft: number;
  /**
   * The fielding pitcher's tank, 1 down to 0 — or null when `features.stamina`
   * is off, so a view cannot mistake a full tank for a feature that is not
   * running. The HUD's sweat pip reads `isTired({ stamina })` off this; the
   * threshold is `stamina.ts`'s, not the view's.
   */
  stamina: number | null;
  /**
   * Both meters, 0..`JUICE.MAX` — or null when `features.juice` is off, for
   * the reason `stamina` is null: a view must not mistake an empty meter for
   * a feature that is not running. The HUD's bar and the spend tray read
   * these; what a spend costs is `juice.ts`'s, never restated in the view.
   */
  juice: { away: number; home: number } | null;
  /**
   * The fielding side's alignment (`features.shifts`) — or null with the flag
   * off, so the view places every fielder on `FIELD_POSITIONS` as before.
   */
  shift: Shift | null;
}

export interface GameSpec {
  away: TeamSpec;
  home: TeamSpec;
  lookup: (id: string) => Character;
  geo?: FieldGeometry;
  regulationInnings?: number;
  /**
   * Optional observer. Called synchronously as the game unfolds; nothing is
   * retained. `harness.ts` is its only consumer.
   */
  onEvent?: (e: SimEvent) => void;
  /**
   * Override the four coupled plate constants for this game.
   *
   * ★ FOR THE SWEEP, AND IT IS A SEAM RATHER THAN A FILE REWRITE. See
   * `params.ts`'s `PlateOverrides`: the alternative is a script that patches
   * `params.ts` per candidate, and PR 7's gate sweep did that and left two
   * injected values in the tree across two interrupted runs. Omitting the field
   * resolves to the shipped constants, so the default path is unchanged.
   */
  plate?: PlateOverrides;
  /**
   * The held features, if a playtest switched any on. Omitted means
   * `DEFAULT_FEATURES` — every one of them off. See `features.ts`. `stamina`
   * is consumed (`playAtBatLive` sags the pitcher's stat from `Side.stamina`)
   * and so is `juice` (`Side.juice`, charged and spent in the same function)
   * and `specialPitches` (the three extra kinds, bought off that meter — so
   * without `juice` the flag is inert by construction) and `shifts` (where
   * the fielders start, `sim/shifts.ts`). `game.test.ts` proves each case:
   * absent and the defaults fingerprint identically, and each flag changes
   * the game.
   */
  features?: Features;
  /**
   * The cast's story behaviours (`sim/quirks.ts`): each kid plays the way the
   * cast sheet says. ON unless a caller passes `false` — they are who the
   * kids are, not an optional system, and were switched on for everyone on
   * 2026-11-14 by the maintainer's decision rather than a playtest hold
   * (`docs/world1/cast-scope.md`). `false` exists for a measurement that
   * wants the game with and without them.
   */
  stories?: boolean;
  /**
   * Which side a PERSON is playing, if any, for assists, input routing and
   * the juice meter. A human proposes through
   * `PlayInputs.spend` on the windup, and the CPU's roll runs for every OTHER
   * side. Omitted (every headless run) means both sides are the CPU's.
   */
  humanSide?: 'away' | 'home';
  /** Whose missing swing means a take. Defaults to humanSide for solo games.
   * Pitching practice lets the CPU bat. Versus and online have two human bats. */
  humanBatting?: 'away' | 'home' | 'both' | 'none';
  /**
   * The person's skill level (`assist.ts`). Read only where `humanSide` names
   * a side — a headless run has no person to assist, so it is NORMAL there by
   * construction and every fingerprint holds. Omitted means NORMAL.
   */
  skill?: Skill;
}

export interface GameResult {
  awayScore: number;
  homeScore: number;
  /** Runs per half, `[[awayTop, homeBottom], …]`. A line score. */
  lineScore: Array<[number, number | null]>;
  innings: number;
  tie: boolean;
  walkOff: boolean;
  /** Per-kid, folded through v1's `stats.foldStats`. */
  lines: Record<string, KidStats>;
  /** What happened, in order. The demo prints it; nothing else reads it. */
  log: string[];
  tally: GameTally;
}

/** Counting stats for the whole game — what PR 8's harness will aggregate. */
export interface GameTally {
  plateAppearances: number;
  pitches: number;
  strikeouts: number;
  walks: number;
  fouls: number;
  stealAttempts: number;
  stealsSafe: number;
  ballsInPlay: number;
  hits: number;
  homeRuns: number;
  runs: number;
}

const EMPTY_TALLY = (): GameTally => ({
  plateAppearances: 0,
  pitches: 0,
  strikeouts: 0,
  walks: 0,
  fouls: 0,
  stealAttempts: 0,
  stealsSafe: 0,
  ballsInPlay: 0,
  hits: 0,
  homeRuns: 0,
  runs: 0,
});

interface Side {
  spec: TeamSpec;
  plan: DefencePlan;
  lineupIdx: number;
  score: number;
  /**
   * This side's pitcher's tank. One object for the whole game because there is
   * no relief (`stamina.ts`); drained only when `features.stamina` is on, so
   * with the flag off it stays at 1 and nothing reads it.
   */
  stamina: StaminaState;
  /**
   * This side's juice meter. Charged by its own plays and spent on its own
   * windups, only when `features.juice` is on; otherwise it stays at 0 and
   * nothing reads it.
   */
  juice: JuiceState;
}

/**
 * Everything one plate appearance needs to charge and spend the meters —
 * null when `features.juice` is off, so the flag is asked once per PA and
 * every site below is a one-line guard.
 */
interface JuiceArgs {
  batting: 'away' | 'home';
  meters: { away: JuiceState; home: JuiceState };
  /** The person's side, whose meter the CPU never spends. Null: both CPU. */
  human: 'away' | 'home' | null;
  /** The score as this PA begins — the CPU's eagerness is keyed on it. */
  scores: { away: number; home: number };
}

/** Copy both meters onto the frame, if the feature is on. */
function syncJuice(frame: LiveFrame, meters: JuiceArgs['meters']): void {
  if (!frame.juice) return;
  frame.juice.away = meters.away.value;
  frame.juice.home = meters.home.value;
}

/**
 * Turn one pitch into the `AtBatResult` v1's count machine understands.
 *
 * ★ THE TYPE IS IMPORTED, THE MODULE IS NOT. `systems/atbat.ts` is px/s
 * throughout and is not on the pure whitelist, so a value import is a lint
 * failure; the type erases at build and carries nothing. This is the type-only
 * lane doing exactly what it was built for.
 */
function asAtBatResult(r: PitchResult): AtBatResult | null {
  switch (r.kind) {
    case 'ball':
      return { kind: 'ball', bases: 0, description: 'Ball!' };
    case 'calledStrike':
      return { kind: 'strike', bases: 0, description: 'Strike! Looking!' };
    case 'swingingStrike':
      return { kind: 'strike', bases: 0, description: 'Swing and a miss!' };
    case 'foulTip':
      return { kind: 'foul', bases: 0, description: 'Ticked it foul.' };
    case 'inPlay':
      return null; // the play decides
  }
}

/**
 * One plate appearance, pitch by pitch.
 *
 * Returns when `inning.applyAtBat` (or the play) says the batter is done. The
 * count lives in `HalfInningState` and nothing here duplicates it.
 */
function* playAtBatLive(
  args: {
    batter: Character;
    pitcher: Character;
    defence: Record<string, PositionId>;
    lookup: (id: string) => Character;
    geo: FieldGeometry;
    half: HalfState;
    tally: GameTally;
    stats: StatEvent[];
    log: string[];
    onEvent?: (e: SimEvent) => void;
    plate?: PlateParams;
    frame: LiveFrame;
    /** The fielding side's tank, or null when `features.stamina` is off. */
    stamina: StaminaState | null;
    /** Both meters and who owns them, or null when `features.juice` is off. */
    juice: JuiceArgs | null;
    /** `features.specialPitches`: may the fielding side buy a special kind? */
    specials: boolean;
    /** `features.shifts`: does the fielding side choose where it stands? */
    shifts: boolean;
    /**
     * `GameSpec.stories`: the batting side's runs minus the fielding side's
     * as this HALF began (this half's runs are added per pitch) — or null with
     * the flag off, when no kid's quirk is read (`quirks.ts`).
     */
    story: { lead: number; siblings: Set<string>; called: Set<string> } | null;
    /** The person's level and which of the two roles they hold this PA. Null: nobody. */
    assist: { skill: Skill; bats: boolean; pitches: boolean } | null;
    humanBatting: boolean;
  },
  rng: Rng
): Generator<LiveFrame, void, PlayInputs> {
  const { half, tally, stats, log, onEvent, frame, stamina, juice, specials } = args;
  let pitches = 0;
  frame.batterId = args.batter.id;
  frame.pitcherId = args.pitcher.id;
  frame.defence = args.defence;
  frame.stamina = stamina ? stamina.stamina : null;

  // ★ THE JUICE PORT, ALL OF IT IN ONE PLACE. `juice` is null with the flag
  // off, so every site is a guard and a call; with it on, the fielding side
  // is whoever is not batting, the spends bought on a windup stay ARMED for
  // the rest of this plate appearance, and the CPU rolls off a fork nothing
  // else reads — never drawn from when the flag is off, so the goldens hold.
  const fielding: 'away' | 'home' = juice?.batting === 'away' ? 'home' : 'away';
  // The three POWERS arm for the plate appearance; a special pitch is not in
  // this record because it is bought per PITCH (`decidePitch` below).
  const armed: Record<PowerKind, boolean> = {
    powerSwing: false,
    turboLegs: false,
    goldenGlove: false,
  };
  const juiceRng = juice ? rng.fork('juice') : null;
  const charge = (side: 'away' | 'home', kind: JuiceGain): void => {
    if (!juice) return;
    addJuice(juice.meters[side], kind);
    syncJuice(frame, juice.meters);
  };
  /** Pay for a spend the meter covers. Returns whether it happened. */
  const pay = (side: 'away' | 'home', kind: SpendKind): boolean => {
    if (!juice || !spend(juice.meters[side], kind)) return false;
    syncJuice(frame, juice.meters);
    log.push(`  ${side} spends ${kind}`);
    onEvent?.({ t: 'spend', side, kind });
    return true;
  };
  const buy = (side: 'away' | 'home', kind: PowerKind): void => {
    if (armed[kind] || !pay(side, kind)) return;
    armed[kind] = true;
  };
  /** The windup's spending: the person's proposal, then the CPU's rolls. */
  const decideSpends = (proposed: SpendKind | undefined): void => {
    if (!juice || !juiceRng) return;
    if (proposed && !isSpecialSpend(proposed)) {
      // The view only PROPOSES, and only for its own side: the sim checks the
      // meter, and a proposal for the other side is not a person's to make.
      // A special pitch is not proposed here at all — it rides on
      // `PlayInputs.pitch` and `decidePitch` below pays for it.
      const side = spendSide(proposed) === 'batting' ? juice.batting : fielding;
      if (juice.human === null || side === juice.human) buy(side, proposed);
    }
    for (const side of ['away', 'home'] as const) {
      if (side === juice.human) continue;
      const other = side === 'away' ? 'home' : 'away';
      const diff = juice.scores[side] - juice.scores[other];
      const kinds: PowerKind[] = side === juice.batting ? ['powerSwing', 'turboLegs'] : ['goldenGlove'];
      for (const kind of kinds) {
        if (!armed[kind] && cpuWantsSpend(juice.meters[side], kind, diff, juiceRng)) buy(side, kind);
      }
    }
  };
  /**
   * The windup's pitch, with a SPECIAL kind paid for or taken away.
   *
   * ★ THE SIM GUARDS THE SPEND; THE VIEW ONLY PROPOSES. A person's plan may
   * carry a special kind whatever the picker showed; it is thrown as one
   * only when `features.specialPitches` is on, the meter is the fielding
   * side's own (or nobody's, in a headless run), and `spend` covers it —
   * otherwise it is a FASTBALL, silently, with no `spend` event, so a stale
   * card or a hand-typed flag cannot buy a pitch. With the flag off this
   * function is the one branch and `throwPitch` never sees a special.
   *
   * The CPU rolls off the same `fork('juice')` its powers roll on — nothing
   * with the flag off, nothing when broke (`cpuPickSpecialPitch`) — and its
   * SPOT is the plan `throwPitch` would have drawn: `fork('choose')` keys on
   * the label, so drawing it here and handing it in as the plan is the same
   * plan, and `throwPitch` then does not draw it. Only the kind changes.
   */
  const decidePitch = (proposed: PitchPlan | undefined, spec: PitchSpec, pitchRng: Rng): PitchPlan | undefined => {
    if (proposed) {
      if (!isSpecialPitch(proposed.kind)) return proposed;
      const allowed = specials && juice !== null && (juice.human === null || fielding === juice.human);
      if (allowed && pay(fielding, proposed.kind)) return proposed;
      return { ...proposed, kind: 'fastball' };
    }
    if (!specials || !juice || !juiceRng || fielding === juice.human) return undefined;
    const other = fielding === 'away' ? 'home' : 'away';
    const kind = cpuPickSpecialPitch(juice.meters[fielding], juice.scores[fielding] - juice.scores[other], juiceRng);
    if (!kind || !pay(fielding, kind)) return undefined;
    return { ...choosePitch(spec, pitchRng.fork('choose')), kind };
  };
  if (juice) syncJuice(frame, juice.meters);
  let shift: Shift = 'normal';
  frame.shift = args.shifts ? shift : null;
  // Whose runners run on their own judgement: every runner in a headless or
  // hands-free game; against a person, only where the league allows it
  // (`cpuRunsOn`); never the person's own, who go on order.
  const cpuRunners = args.assist === null ? true : args.assist.pitches ? cpuRunsOn(args.assist.skill) : false;
  // Throws over this plate appearance, and whether the coming pitch follows
  // one — a runner just thrown at holds for it.
  let pickoffs = 0;
  // Whether this plate appearance's Clutch moment has been called (`story` events).
  let clutchCalled = false;
  let thrownOver = false;
  const leadBase = () => pickoffBase(half.state.bases);
  // Nobody to throw at when nobody is on, or when the batting side is a CPU
  // whose league never runs on this person — a chip that can never pay off
  // is a trap for a kid, so it is not offered.
  const pickoffsLeft = (): number =>
    leadBase() === null || (args.assist?.pitches && !cpuRunners)
      ? 0
      : Math.max(0, RUN.PICKOFF_MAX_PER_PA - pickoffs);

  for (;;) {
    if (pitches++ >= GAME.MAX_PITCHES_PER_PA) {
      // ★ A CAP THAT FIRES IS A BUG THAT WAS CAUGHT, not a rule — same
      // discipline as `PLAY.MAX_PLAY_SEC`. No real plate appearance runs this
      // long; if one does, the count is not advancing and a test says so.
      throw new Error(`plate appearance exceeded ${GAME.MAX_PITCHES_PER_PA} pitches`);
    }
    tally.pitches += 1;
    syncFrame(frame, half, 'windup');
    frame.play = null;
    frame.pitch = null;
    // The mound's decision, if a person is making it. A CPU pitcher passes
    // nothing and `choosePitch` runs exactly as before. The same frame carries
    // a person's spend, which is decided here — BEFORE the throw, because a
    // power swing changes how this pitch is graded and turbo legs change who
    // runs on it.
    frame.pickoffsLeft = pickoffsLeft();
    let windupInput: PlayInputs = (yield frame) ?? {};
    // ★ THE THROW OVER IS NOT A PITCH. A person pitching may answer the
    // windup with `pickoff` instead of a plan: the lead runner is raced back
    // to his bag (`pickoffRace`), an out is folded, and the SAME windup is
    // yielded again carrying `pickoff` so the view can play the throw — then
    // this loop reads what they do next. Same batter, same count; capped per
    // plate appearance; a throw at the wrong side's runner is dropped. The
    // runner's intent is judged exactly as the pitch would judge it, so a
    // runner who was going is caught leaning, and a runner thrown at holds
    // for the pitch that follows (v1's rule). The CPU never throws over.
    while (
      windupInput.pickoff === true &&
      frame.pickoffsLeft > 0 &&
      (args.assist === null || args.assist.pitches)
    ) {
      pickoffs += 1;
      const base = leadBase()!;
      const runner = args.lookup(half.occupants[base - 1]!);
      const going = decideSteal(
        half,
        { defence: args.defence, lookup: args.lookup, pitcher: args.pitcher },
        windupInput.steal === true && !args.assist?.pitches,
        cpuRunners && !thrownOver,
        rng.fork(`steal${pitches}`),
        args.story !== null && !thrownOver
      );
      const leaning = going !== null && going.from === base;
      const raced = pickoffRace(
        { runner, pitcher: args.pitcher, base, leaning },
        rng.fork(`pick${pitches}.${pickoffs}`)
      );
      // The throw beat Ollie back and the tag did not (`quirks.ts`).
      const race = args.story && raced.out && slipsTheTag(runner) ? { ...raced, out: false } : raced;
      thrownOver = true;
      if (race.out) {
        // v1's `applyPickoff`: the runner leaves his bag and an out is made;
        // count and batter untouched. Not `applySteal`, which refuses a runner
        // with the bag ahead occupied — a pickoff does not care.
        const bases = [...half.state.bases] as [boolean, boolean, boolean];
        bases[base - 1] = false;
        half.state = { ...half.state, bases, outs: half.state.outs + 1 };
        half.occupants[base - 1] = null;
      }
      onEvent?.({
        t: 'pickoff',
        runnerId: runner.id,
        base,
        out: race.out,
        marginSec: race.marginSec,
        leaning,
        leadFt: race.leadFt,
      });
      log.push(
        `${runner.name} ${race.out ? 'is PICKED OFF' : 'gets back'} at ${base === 1 ? 'first' : 'second'}` +
          (leaning ? ' (leaning)' : '')
      );
      syncFrame(frame, half, 'windup');
      frame.play = null;
      frame.pitch = null;
      frame.pickoffsLeft = pickoffsLeft();
      frame.pickoff = {
        runnerId: runner.id,
        base,
        out: race.out,
        leaning,
        leadFt: race.leadFt,
        throwSec: pickoffThrowSec(args.pitcher, base) ?? 0,
      };
      windupInput = (yield frame) ?? {};
      frame.pickoff = null;
      if (isHalfOver(half.state)) {
        half.cut = true;
        return;
      }
    }
    decideSpends(windupInput.spend);
    // The alignment: a person fielding proposes it (and keeps it until they
    // change it); the CPU sets it from the batter. No draw either way.
    if (args.shifts) {
      shift = args.assist?.pitches ? (windupInput.shift ?? shift) : cpuShift(args.batter);
      frame.shift = shift;
    }
    syncFrame(frame, half, 'pitch');
    // ★ THE PITCH IS THROWN, YIELDED, AND ONLY THEN JUDGED — and that ordering
    // is the whole architectural change. `pitchAndSwing` did all three in one
    // call, so the frame the view animated described a ball whose fate was
    // already settled: a human could watch it and could not bat at it. Throwing
    // and judging are separate acts in the world, so they are separate here.
    //
    // ★ SPLITTING THE CALL CANNOT MOVE A DRAW, and that is a property of
    // `rng.ts` rather than a hope. Substreams derive from `(root seed, label)`
    // and never from position in the parent stream — "forking in a different
    // order gives the same streams", and "a substream that is never drawn from
    // costs nothing and shifts nothing". Two functions forking the same labels
    // off the same parent are indistinguishable from one that forked both.
    // PR 13's golden fingerprints and 30-game checksum are what prove it.
    const pitchRng = rng.fork(`p${pitches}`);
    // ★ THE TIRED ARM IS A SPREAD COPY, AND THE FRESH ONE IS THE SAME OBJECT.
    // With `features.stamina` off `pitcher` IS `args.pitcher` — no copy, no
    // rounding, nothing for a fingerprint to see, which is how the golden
    // values stay byte-identical while the port sits in the same function.
    // With it on, the sagged stat is an integer in 1..10 (`stamina.ts`), so the
    // release memo and `fastballFlightSec` keep hitting. The steal race below
    // reads the same tired arm: the runner projects against the fastball the
    // kid can throw NOW. His arm in the field (`fielders.ts`, by id) is not
    // sagged — that is a separate question the hold does not ask.
    const pitcher = stamina
      ? {
          ...args.pitcher,
          stats: { ...args.pitcher.stats, pitching: effectivePitching(args.pitcher.stats.pitching, stamina) },
        }
      : args.pitcher;
    const spec: PitchSpec = {
      pitcher,
      // A CPU batter facing a person reads the level's contact stat; the same
      // object at NORMAL, so nothing moves there.
      batter: args.assist?.pitches ? assistBatter(args.assist.skill, args.batter) : args.batter,
      count: half.state.count,
      plate: args.plate,
      // The moment, built only with the flag on: its presence IS the flag as
      // far as the plate is concerned. Runs this half count toward the lead.
      story: args.story
        ? {
            bases: [half.occupants[0] !== null, half.occupants[1] !== null, half.occupants[2] !== null],
            lead: args.story.lead + half.score,
            heaterReady: !half.heaterThrown,
          }
        : undefined,
    };
    // A special kind is paid for or downgraded HERE, before the throw, so
    // `throwPitch` only ever throws what the meter covered.
    const requested = decidePitch(windupInput.pitch, spec, pitchRng);
    // A solo batter gets one opening look. Winnie waits for a walk, so
    // save it for the first kid who can use it. Keep paid and player plans.
    const teach = !requested && args.humanBatting && args.assist?.bats && args.assist.skill !== 'allstar'
      && frame.inning === 1 && !(spec.story && neverSwings(args.batter));
    const opening = !teach ? undefined : !half.opened ? 'first'
      : args.assist?.skill !== 'tball' && spec.count.strikes === 0 && spec.count.balls > 0 ? 'behind' : undefined;
    if (opening === 'first') half.opened = true;
    const chosen = requested ?? (args.assist?.bats && !opening
      ? assistPitchPlan(args.assist.skill, spec, pitchRng) : undefined);
    const inFlight = throwPitch(spec, pitchRng, chosen, opening);
    // Jay's Heater is one a half inning: his first fastball of it (`quirks.ts`).
    const heater = args.story !== null && !half.heaterThrown && inFlight.kind === 'fastball' && throwsHeater(pitcher);
    if (heater) half.heaterThrown = true;
    if (args.story !== null) {
      // The story's beats, named as they happen. A Clutch kid's moment is
      // called once, on the first pitch she sees in it.
      // A kid batting beside a brother or sister is named once a game.
      if (args.story.siblings.has(args.batter.id) && !args.story.called.has(args.batter.id)) {
        args.story.called.add(args.batter.id);
        onEvent?.({ t: 'story', kidId: args.batter.id, beat: 'family' });
      }
      if (!clutchCalled && spec.story && clutchFiring(args.batter, spec.story)) {
        clutchCalled = true;
        onEvent?.({ t: 'story', kidId: args.batter.id, beat: 'clutch' });
      }
      if (heater) onEvent?.({ t: 'story', kidId: pitcher.id, beat: 'heater' });
      if (inFlight.kind === 'crazy' && throwsWobbler(pitcher)) onEvent?.({ t: 'story', kidId: pitcher.id, beat: 'wobbler' });
    }
    if (stamina) {
      // Drained on the throw, before the swing: the pitch just thrown was the
      // tired arm's, the NEXT one is a little more so — and a special costs
      // the arm triple (`STAMINA.DRAIN_SPECIAL`), as in v1.
      drainPitch(stamina, isSpecialPitch(inFlight.kind) || heater);
      frame.stamina = stamina.stamina;
    }
    // ★ THE RUNNER DECIDES BEFORE THE THROW, AND THE FRAME SAYS SO. A steal
    // used to be decided and raced after the pitch resolved, and never shown:
    // no event, no frame field, the runner simply on the next bag a frame
    // later. Decided here with NO draw (the race's one draw stays in
    // `resolveSteal`, off the same `steal${pitches}` fork, so nothing moves
    // for a CPU runner), the pitch frame carries who is going and the view
    // can show him break at release. A person batting orders it through
    // `PlayInputs.steal`; the CPU batter's runner judges for himself.
    // ★ WHOSE RUNNER IS IT. An order is a batting verb, so one arriving while
    // the person FIELDS is not theirs and is dropped (the side rule that keeps
    // the tap verbs apart). The CPU's own judgement runs for its own runners:
    // every runner in a headless or hands-free game; against a person, only at
    // a level whose league allows stealing (`cpuRunsOn`); and never for the
    // person's runners, who go when the person says and otherwise hold —
    // which is what makes STEAL a verb rather than a suggestion. Pass and play
    // names no side, so both benches run on their own judgement there.
    const going = decideSteal(
      half,
      { defence: args.defence, lookup: args.lookup, pitcher },
      windupInput.steal === true && !args.assist?.pitches,
      cpuRunners && !thrownOver,
      rng.fork(`steal${pitches}`),
      args.story !== null && !thrownOver
    );
    thrownOver = false;
    // Zaya went on her own, on a bench that otherwise waits for the order.
    if (going && args.story !== null && !going.human && !cpuRunners && hasGreenLight(going.spec.runner)) {
      onEvent?.({ t: 'story', kidId: going.spec.runner.id, beat: 'greenLight' });
    }
    frame.steal = going
      ? { runnerId: going.spec.runner.id, from: going.from, to: going.spec.to, runnerSec: runnerSecTo(going.spec) }
      : null;
    frame.pitch = {
      release: inFlight.release,
      crossing: { ...inFlight.crossing },
      travelSec: inFlight.travelSec,
      kind: inFlight.kind,
      cpuSwingAtSec: args.humanBatting ? null : cpuSwingAtSec(inFlight, spec, pitchRng),
    };
    // ★ AND THE SWING ARRIVES THROUGH THE YIELD. The view holds this frame for
    // the ball's whole flight — it already did, to animate it — so the tap has
    // somewhere to land. A CPU batter passes nothing and draws `judge` and
    // `swing` exactly as before; a human draws neither, which again shifts
    // nothing for anybody else.
    // Two inputs ride the pitch frame now: the batter's swing and, with a
    // runner going, the fielder's THROW! (`resolveSteal` reads it).
    const pitchInput: PlayInputs = (yield frame) ?? {};
    const raw = args.assist?.pitches ? undefined : pitchInput.swing;
    const offered = args.assist?.bats ? assistSwing(args.assist.skill, raw, inFlight, pitches) : raw;
    const swing = offered ?? (args.humanBatting ? null : undefined);
    // Undefined unless a power swing is armed — `resolveSwing` then reads
    // `power: false`, and the ordinary arithmetic is untouched.
    const boost = armed.powerSwing ? { power: true } : undefined;
    const result = resolvePitch(inFlight, spec, pitchRng, swing, boost);

    // ★ THE COUNT IS READ BEFORE THE FOLD. `applyAtBat` resets it to 0-0 on
    // every batter-done branch, so an observer told afterwards would see every
    // strikeout arrive on an 0-0 count.
    frame.steal = null;
    const before = { balls: half.state.count.balls, strikes: half.state.count.strikes };
    const swung =
      result.kind === 'swingingStrike' || result.kind === 'foulTip' || result.kind === 'inPlay';
    const miss = zoneMiss(result.crossing, undefined, spec.story ? zoneScale(spec.batter) : 1);
    onEvent?.({
      t: 'pitch',
      kind: result.kind,
      inZone: miss === null,
      miss,
      swung,
      timingErrorSec: 'timingErrorSec' in result ? result.timingErrorSec : null,
      balls: before.balls,
      strikes: before.strikes,
    });
    if (result.kind !== 'inPlay') {
      // ★ SAM WEARS ONE (`quirks.ts` `hitByPitch`). A hit batter takes first and
      // moves only the runners he forces, which is exactly a walk — so the
      // count is set one ball short of one and the ball just taken is folded
      // as it would have been. The rules layer both games share grows no new
      // case, and v1 does the same (`systems/quirks.ts` `countWhenHit`).
      if (args.story !== null && result.kind === 'ball' && hitByPitch(args.batter, result.crossing)) {
        half.state = { ...half.state, count: { ...half.state.count, balls: ATBAT.BALLS_PER_WALK - 1 } };
        log.push(`${args.batter.name} is hit by the pitch`);
        onEvent?.({ t: 'story', kidId: args.batter.id, beat: 'hitByPitch' });
      }
      const folded = applyAtBat(half.state, asAtBatResult(result)!);
      half.state = folded.state;
      half.score += folded.runsScored;
      if (folded.batterDone && !folded.batterOut) {
        // A walk. Move the occupants exactly as `advanceOnWalk` moved the
        // booleans — forced runners only, and a runner forced off third scores.
        applyWalk(half, args.batter.id, folded.movements, stats);
      }
      if (folded.runsScored > 0) {
        tally.runs += folded.runsScored;
        log.push(`  ${args.batter.name} walks, ${folded.runsScored} in`);
      }
      if (result.kind === 'foulTip') tally.fouls += 1;
      // The break was visible before release. Only a live ball in the
      // catcher's hands becomes a steal race. Contact belongs to the play
      // below with its original occupants. Fouls, free passes and a third
      // strike ending the inning cannot also move or retire a runner.
      if (going && result.kind !== 'foulTip' && (!folded.batterDone || folded.batterOut) && !isHalfOver(half.state)) {
        const steal = resolveSteal(
          half,
          going,
          result.travelSec,
          args.assist?.bats ? undefined : pitchInput.throwDown,
          rng.fork(`steal${pitches}`),
          args.story !== null
        );
        tally.stealAttempts += 1;
        if (steal.safe) {
          tally.stealsSafe += 1;
          if (juice) charge(juice.batting, 'steal');
        }
        log.push(steal.line);
        onEvent?.({
          t: 'steal',
          runnerId: going.spec.runner.id,
          from: going.from,
          to: going.spec.to,
          safe: steal.safe,
          marginSec: steal.race.marginSec,
          relayed: steal.race.relayed,
          human: going.human,
        });
        if (steal.slipped) onEvent?.({ t: 'story', kidId: going.spec.runner.id, beat: 'slippedTag' });
      }
      if (!folded.batterDone) {
        if (!isHalfOver(half.state)) continue;
        half.cut = true; // Caught stealing for out three. Same batter leads off next time.
        return;
      }

      if (folded.batterOut) {
        tally.strikeouts += 1;
        tally.plateAppearances += 1;
        stats.push({ t: 'atBat', kid: args.batter.id });
        stats.push({ t: 'kThrown', kid: args.pitcher.id });
        charge(fielding, 'kThrown');
        log.push(`  ${args.batter.name} strikes out`);
        onEvent?.({ t: 'pa', batterId: args.batter.id, pitcherId: args.pitcher.id, result: 'k' });
      } else {
        tally.walks += 1;
        tally.plateAppearances += 1;
        // No `atBat` event: a walk is not an official at-bat.
        log.push(`  ${args.batter.name} walks`);
        onEvent?.({ t: 'pa', batterId: args.batter.id, pitcherId: args.pitcher.id, result: 'walk' });
      }
      return;
    }

    // Contact. The play decides fair, foul, and everything after.
    const runners: Array<{ base: 1 | 2 | 3; char: Character }> = [];
    half.occupants.forEach((id, i) => {
      if (id) runners.push({ base: (i + 1) as 1 | 2 | 3, char: args.lookup(id) });
    });
    // Mars's perfect swing is named as the ball leaves the bat, not when it lands.
    if (args.story !== null && wasMoonshot(args.batter, result.launch)) {
      onEvent?.({ t: 'story', kidId: args.batter.id, beat: 'moonshot' });
    }
    const out: PlayReport = { outcome: null, scored: [] };
    yield* runPlayLive(
      {
        launch: result.launch,
        batter: args.batter,
        runners,
        defence: args.defence,
        lookup: args.lookup,
        outs: half.state.outs,
        geo: args.geo,
        // The same resolved tune the plate used — one seam, both sides.
        plate: args.plate,
        // Undefined with the flag off, so `beginPlay` builds the athletes
        // exactly as the one-kid-speed lint asserts.
        boost: juice ? { turboLegs: armed.turboLegs, goldenGlove: armed.goldenGlove } : undefined,
        // Undefined with the flag off: every fielder on his table post.
        shift: args.shifts ? shift : undefined,
        story: args.story !== null ? true : undefined,
      },
      rng.fork(`play${pitches}`),
      frame,
      out,
      args.assist,
      onEvent
    );
    const outcome = out.outcome!;
    const scored = out.scored;

    if (outcome.foul) {
      onEvent?.({
        t: 'contact',
        launch: result.launch,
        hit: 'out',
        flyCaught: false,
        foul: true,
        timingErrorSec: result.timingErrorSec,
      });
      // ★ A FOUL IS A STRIKE, AND `applyAtBat` OWNS THE "never the third" RULE.
      // Restating it here would be a second source of truth for a rule v1
      // already has a test for.
      tally.fouls += 1;
      half.state = applyAtBat(half.state, { kind: 'foul', bases: 0, description: 'Foul ball!' }).state;
      continue;
    }

    tally.ballsInPlay += 1;
    const hit = hitTypeOf(outcome, scored, args.batter.id, out.lastSafe);
    onEvent?.({
      t: 'contact',
      launch: result.launch,
      hit,
      ...(hit === 'HR' && !out.overFence ? { insidePark: true as const } : {}),
      play: {
        outs: outcome.retirements, batterId: args.batter.id,
        runs: outcome.runs, sideOut: half.state.outs + outcome.outs >= 3,
      },
      flyCaught: outcome.flyCaught,
      foul: false,
      timingErrorSec: result.timingErrorSec,
    });
    if (outcome.flyCaught) charge(fielding, 'flyCaught');
    // ★ TAKE THE IDENTITIES BEFORE FOLDING. `applyLivePlay` reads four fields
    // and `baseIds` is not one of them.
    half.occupants = [...outcome.baseIds] as [string | null, string | null, string | null];
    const folded = applyLivePlay(half.state, outcome);
    half.state = folded.state;
    half.score += folded.runsScored;
    tally.runs += folded.runsScored;
    tally.plateAppearances += 1;
    stats.push({ t: 'atBat', kid: args.batter.id });
    if (hit !== 'out') {
      tally.hits += 1;
      const homer = scored.includes(args.batter.id);
      stats.push({ t: 'hit', kid: args.batter.id, homer });
      if (homer) tally.homeRuns += 1;
    }
    // Like Classic, the meter rewards reaching safely on contact. A
    // fielder's choice keeps that gain even though it earns no hit stat.
    if (juice && !outcome.batterOut) charge(juice.batting, hit === 'HR' ? 'homer' : 'hit');
    onEvent?.({
      t: 'pa',
      batterId: args.batter.id,
      pitcherId: args.pitcher.id,
      result: hit !== 'out' ? 'hit' : outcome.batterOut ? 'out' : 'choice',
      ...(hit !== 'out' && outcome.batterOut ? { outAdvancing: true as const } : {}),
    });
    // ★ RUN ATTRIBUTION COMES OFF THE PLAY, NOT THE FOLD. `applyLivePlay`
    // returns a count of runs and drops `baseIds` entirely, so a run folded
    // through it has no owner. The play's own `score` events do.
    for (const id of scored) {
      stats.push({ t: 'run', kid: id });
      if (juice) charge(juice.batting, 'run');
    }
    log.push(
      `  ${args.batter.name}: ${outcome.description.replace('\n', ' ')}` +
        (folded.runsScored ? ` (${folded.runsScored} in)` : '')
    );
    return;
  }
}

/**
 * Move the base occupants on a walk, mirroring `advanceOnWalk`'s `movements`.
 *
 * The reducer already decided WHICH bases move; this only carries the names
 * along. Applied in the same reverse order for the same reason — a forward pass
 * would overwrite an occupied destination before its runner had left.
 */
function applyWalk(
  half: HalfState,
  batterId: string,
  movements: Array<{ fromBase: number; toBase: number }>,
  stats: StatEvent[]
): void {
  for (const m of [...movements].reverse()) {
    if (m.fromBase === 0) continue; // the batter, handled below
    const who = half.occupants[m.fromBase - 1];
    half.occupants[m.fromBase - 1] = null;
    if (m.toBase >= 4) {
      if (who) stats.push({ t: 'run', kid: who });
    } else {
      half.occupants[m.toBase - 1] = who;
    }
  }
  half.occupants[0] = batterId;
}

/**
 * What the batter got out of it — DERIVED, not decided.
 *
 * `PlayOutcome.baseIds` says which base he ended on, and the play's own `score`
 * events say whether he came all the way round. Nothing in the sim ever labels a
 * hit a double; it is a double because he is standing on second.
 *
 * ★ A HOME RUN AND AN INSIDE-THE-PARKER ARE THE SAME THING HERE, deliberately.
 * Both count toward `tally.homeRuns`. The contact event separately tells the
 * display whether the ball stayed in the park.
 */
function hitTypeOf(outcome: PlayOutcome, scored: string[], batterId: string, lastSafe?: 1 | 2 | 3): HitType {
  if (scored.includes(batterId)) return 'HR';
  // A fielder's choice is an at-bat without a hit even if the batter
  // reaches first. A teammate tagged stretching an extra base is different.
  if (outcome.flyCaught || outcome.retirements.some(out => out.forced)) return 'out';
  // A tag on the extra leg removes the batter from baseIds. Use the last
  // safe touch then, even on a third out. The tag still ends the play.
  const base = outcome.batterOut ? lastSafe : outcome.baseIds.indexOf(batterId) + 1;
  return base === 1 ? '1B' : base === 2 ? '2B' : base === 3 ? '3B' : 'out';
}

/**
 * How long this pitcher's FASTBALL takes to reach the plate.
 *
 * Memoised per arm, the way `releaseAtSpot` memoises the release solve, because
 * every plate appearance with a runner on asks for it and the answer depends on
 * nothing else.
 */
const fastballCache = new Map<number, number>();
function fastballFlightSec(pitchingStat: number): number {
  const hit = fastballCache.get(pitchingStat);
  if (hit !== undefined) return hit;
  const rel = releasePitch({ kind: 'fastball', pitchingStat, aimHeightFt: 2.5, aimLateralFt: 0 });
  const { travelSec } = flyToPlate(rel);
  fastballCache.set(pitchingStat, travelSec);
  return travelSec;
}

/** A runner going on the coming pitch: who, from where, and the race he faces. */
interface StealDecision {
  spec: StealSpec;
  from: 1 | 2;
  /** True when a person ordered it (`PlayInputs.steal`), not the CPU's judgement. */
  human: boolean;
}

/**
 * Does a runner go on this pitch? Decided BEFORE the throw, so the pitch
 * frame can carry it (`LiveFrame.steal`) and the view can show him break at
 * release. The only draw is the race's own jump (`jumpSecOf`), read here to
 * pick the pitch and again by `stealRace` to run it — the same number twice,
 * so the decision cannot shift the race or any other stream.
 *
 * The CPU's runner goes when `cpuWantsSteal` says so, projecting against the
 * pitcher's FASTBALL — his own worst case, since he commits without knowing
 * what is coming — on a pitch he reads well. A person batting orders the lead runner with
 * `PlayInputs.steal`, and the only rule kept is traffic (never into an
 * occupied bag): a person is allowed to gamble, `sendRunner`'s precedent.
 * Nearest bag first — a runner on second stealing third, else first to second.
 */
function decideSteal(
  half: HalfState,
  args: {
    defence: Record<string, PositionId>;
    lookup: (id: string) => Character;
    pitcher: Character;
  },
  ordered: boolean,
  cpuMay: boolean,
  stealRng: Rng,
  /**
   * `GameSpec.stories`, and nobody was just thrown at: Zaya may go on her
   * own judgement where `cpuMay` says a person's runners wait for the order.
   */
  story = false
): StealDecision | null {
  const catcher = catcherOf(args.defence, args.lookup);
  if (!catcher) return null;
  if (!ordered && !cpuMay && !story) return null;
  for (const from of [2, 1] as const) {
    const who = half.occupants[from - 1];
    if (!who || half.occupants[from]) continue;
    const runner = args.lookup(who);
    if (!ordered && !cpuMay && !hasGreenLight(runner)) continue;
    const to = (from + 1) as StealTarget;
    const expected = fastballFlightSec(args.pitcher.stats.pitching);
    const spec: StealSpec = { runner, catcher, pitcher: args.pitcher, to, pitchTravelSec: expected };
    if (story) {
      const cap = jumpCapSec(runner);
      if (cap !== undefined) spec.jumpCapSec = cap;
    }
    const sit = {
      outs: half.state.outs,
      nextBagOccupied: half.occupants[from] !== null,
      jumpSec: ordered ? undefined : jumpSecOf(runner, stealRng, spec.jumpCapSec),
    };
    if (!ordered && !cpuWantsSteal(spec, sit)) continue;
    return { spec, from, human: ordered };
  }
  return null;
}

/**
 * Run the race on what was ACTUALLY thrown and fold it through v1's
 * `inning.applySteal`, which already knows the rule (the bag ahead must be
 * free, an out is an out) and is on the pure whitelist, so v2 does not
 * restate it. A person fielding supplies the catcher's read: the THROW! tap's
 * lateness past the ball's arrival, clamped at zero (`StealSpec.readSec`).
 *
 * A ball put in play never enters this path. Its runners move in the live play.
 */
function resolveSteal(
  half: HalfState,
  going: StealDecision,
  pitchTravelSec: number,
  throwDown: { atSec: number } | undefined,
  rng: Rng,
  story = false
): { safe: boolean; slipped: boolean; line: string; race: StealResult } {
  const readSec = throwDown ? Math.max(0, throwDown.atSec - pitchTravelSec) : undefined;
  const race = stealRace({ ...going.spec, pitchTravelSec, readSec }, rng);
  const { from } = going;
  const { runner, to } = going.spec;
  // Ollie has never been tagged: the throw beat him and the tag did not.
  const slipped = story && !race.safe && slipsTheTag(runner);
  const safe = race.safe || slipped;
  const who = half.occupants[from - 1];
  const folded = applySteal(half.state, from, safe);
  half.state = folded.state;
  half.occupants[from - 1] = null;
  if (safe) half.occupants[from] = who;
  const bag = to === 2 ? 'second' : 'third';
  return {
    safe,
    slipped,
    race,
    line: slipped
      ? `${runner.name} slips the tag at ${bag}`
      : `${runner.name} ${safe ? 'STEALS' : 'is caught stealing at'} ${bag}`,
  };
}

/** Step a play to its end, keeping the identities of whoever scored. */
/**
 * Step a play to its end, yielding every tick.
 *
 * The `frame` object is REUSED across ticks — see `LiveFrame`. `out` collects
 * the result because a generator's `return` value is awkward to reach through
 * `yield*`, and the caller needs both.
 */
/**
 * Copy the scoreboard onto the frame. The play and the pitch are set by whoever
 * owns them; everything else is read straight off the half-inning.
 */
function syncFrame(frame: LiveFrame, half: HalfState, phase: LiveFrame['phase']): void {
  frame.phase = phase;
  frame.outs = half.state.outs;
  frame.balls = half.state.count.balls;
  frame.strikes = half.state.count.strikes;
  frame.bases = [...half.state.bases] as [boolean, boolean, boolean];
  frame.baseIds = [...half.occupants] as LiveFrame['baseIds'];
  frame.steal = null;
  frame.pickoff = null;
  frame.pickoffsLeft = 0;
}

/**
 * The live verbs the person holds in this half, and no others.
 *
 * ★ `stepPlay` CANNOT TELL WHOSE POINTER IT IS, so the side rule is applied
 * here, where the half is known — the same place STEAL, THROW! and PICK OFF
 * are guarded. Steering, the dive and the throw are FIELDING verbs; the send
 * and the hold are RUNNING verbs. Unguarded, a person batting who tapped a
 * base to send a runner also handed `moveFielders` a pointer, and the CPU's
 * chaser left the ball to go and stand on that base: with a pointer on second
 * through the top-half plays, one seeded game went from 0-2 to 27-5. A view
 * may decline to send a verb, but the sim is what drops it — the view only
 * proposes.
 *
 * Nobody named (a headless run, a watched game, pass and play) means nobody to
 * guard against, so the inputs pass through untouched — the SAME object, which
 * is what keeps every fingerprint where it was.
 */
function liveVerbs(inputs: PlayInputs, assist: { bats: boolean; pitches: boolean } | null): PlayInputs {
  if (assist === null) return inputs;
  return assist.pitches
    ? { pointer: inputs.pointer, dive: inputs.dive, throwTo: inputs.throwTo }
    : { sendRunner: inputs.sendRunner, queueRunner: inputs.queueRunner, holdRunner: inputs.holdRunner };
}

interface PlayReport {
  outcome: PlayOutcome | null;
  scored: string[];
  overFence?: boolean;
  lastSafe?: 1 | 2 | 3;
}

function* runPlayLive(
  spec: Parameters<typeof beginPlay>[0],
  rng: Rng,
  frame: LiveFrame,
  out: PlayReport,
  /** The person's role this half, or null when no side is a person's. */
  assist: { bats: boolean; pitches: boolean } | null,
  onEvent?: (e: SimEvent) => void
): Generator<LiveFrame, void, PlayInputs> {
  const s = beginPlay({ ...spec, control: !assist ? undefined : assist.bats ? 'run' : 'field' }, rng);
  const dt = 1 / 60;
  let guard = 0;
  frame.phase = 'live';
  frame.play = s;
  frame.pitch = null;
  let inputs: PlayInputs = {};
  while (s.phase === 'live' && guard++ < Math.ceil(PLAY.MAX_PLAY_SEC / dt) + 8) {
    stepPlay(s, dt, inputs);
    for (const e of s.events) {
      if (e.t === 'score') out.scored.push(e.runner);
      else if (e.t === 'safe' && e.runner === s.batterId) out.lastSafe = e.base;
      // Roya's throw went somewhere: named the tick it leaves her hand.
      else if (e.t === 'stray') onEvent?.({ t: 'story', kidId: e.fielder, beat: 'wrongBase', toBase: e.toBase });
    }
    // ★ WHAT THE CALLER PASSED TO `.next()`. The generator's third type
    // parameter has been `void` since PR 13 and is what makes a live driver
    // able to steer without a second implementation of the flow existing.
    // `simulateGame` drains with a bare `.next()`, which yields `undefined` and
    // falls back to `{}` — so the headless path is unchanged BY CONSTRUCTION,
    // and PR 13's golden fingerprints are what prove it.
    inputs = liveVerbs((yield frame) ?? {}, assist);
  }
  out.overFence = s.homeRun;
  out.outcome = finishPlay(s);
  frame.play = null;
}

interface HalfState {
  state: ReturnType<typeof newHalfInning>;
  score: number;
  /**
   * WHO is on each base.
   *
   * ★ THE GAME HAS TO KEEP THIS ITSELF, and that is seam 1 in the header made
   * concrete. `HalfInningState.bases` is three BOOLEANS — v1 never needs to know
   * which kid is on second, because its runners are sprites the scene owns. But
   * `PlaySpec.runners` needs `Character`s, and `applyLivePlay` drops the
   * `baseIds` the play just computed. So the identities live here, updated from
   * the play's own outcome and from a walk's `movements`.
   */
  occupants: [string | null, string | null, string | null];
  /**
   * The half ended on a pickoff or caught stealing, mid plate appearance. The batter did not
   * complete his turn, so the order must NOT advance past him — he leads off
   * the next inning, as the rule has it.
   */
  cut?: boolean;
  /** Jay has thrown this half inning's Heater (`GameSpec.stories`). */
  heaterThrown?: boolean;
  /** The first CPU delivery to a solo batter who can swing. */
  opened?: boolean;
}

/**
 * Play a whole game.
 *
 * The loop is `gameflow.ts`'s, not ours: it decides what follows a half, when a
 * bottom is pointless, and when a tie has run out of bonus innings.
 */
/**
 * A whole game, yielding every tick — the ONE implementation of the flow.
 *
 * `simulateGame` drains this; the render layer pumps it against a real clock.
 * A separate live driver would be a second implementation of the game flow, and
 * the harness would have no way to know when the two drifted.
 */
export function* simulateGameLive(spec: GameSpec, rng: Rng): Generator<LiveFrame, GameResult, PlayInputs> {
  const geo = spec.geo ?? DEFAULT_GEOMETRY;
  const regulation = spec.regulationInnings ?? GAME.REGULATION_INNINGS;
  // ★ THE STORIES, ASKED ONCE (`quirks.ts`, `GameSpec.stories`). On unless
  // the caller says otherwise. With them off `lookup` IS `spec.lookup`, the
  // plan is `planDefence`'s, and every site below hands the plate and the
  // play `null`/`undefined` — no kid's quirk is read at all, which is what a
  // with-and-without measurement needs. With them on, siblings sharing a nine
  // are each a little better and three kids stand where their story says.
  const story = spec.stories !== false;
  const lookup = story ? familyLookup(spec.lookup, [spec.away.ids, spec.home.ids]) : spec.lookup;
  const siblings = story ? siblingsTogether([spec.away.ids, spec.home.ids]) : new Set<string>();
  const familyCalled = new Set<string>();
  const mk = (t: TeamSpec): Side => ({
    spec: t,
    plan: story ? storyDefence(planDefence(t.ids, lookup, t.order), lookup) : planDefence(t.ids, lookup, t.order),
    lineupIdx: 0,
    score: 0,
    stamina: newStamina(),
    juice: newJuice(),
  });
  const away = mk(spec.away);
  const home = mk(spec.home);

  const log: string[] = [];
  const stats: StatEvent[] = [];
  const tally = EMPTY_TALLY();
  const lineScore: Array<[number, number | null]> = [];

  let inning = 1;
  let half: 'top' | 'bottom' = 'top';
  let walkOff = false;
  let tie = false;
  /** Innings actually PLAYED, which is not the same as the inning reached. */
  let played = 1;

  const frame: LiveFrame = {
    phase: 'between',
    inning: 1,
    half: 'top',
    outs: 0,
    balls: 0,
    strikes: 0,
    awayScore: 0,
    homeScore: 0,
    lineScore,
    bases: [false, false, false],
    baseIds: [null, null, null],
    nextUp: ['', '', ''],
    batterId: '',
    pitcherId: '',
    defence: {},
    play: null,
    pitch: null,
    steal: null,
    pickoff: null,
    pickoffsLeft: 0,
    stamina: null,
    juice: spec.features?.juice ? { away: 0, home: 0 } : null,
    shift: spec.features?.shifts ? 'normal' : null,
  };

  for (;;) {
    frame.inning = inning;
    frame.half = half;
    const bat = half === 'top' ? away : home;
    const field = half === 'top' ? home : away;
    const due = (k: number) => field.plan.order[(field.lineupIdx + k) % field.plan.order.length];
    frame.nextUp = [due(0), due(1), due(2)];
    const hs: HalfState = { state: newHalfInning(), score: 0, occupants: [null, null, null] };
    log.push(`${half === 'top' ? 'Top' : 'Bot'} ${inning} — ${bat.spec.name}`);

    const batting = spec.humanBatting ?? spec.humanSide ?? 'none';
    const humanBatting = batting === 'both' || batting === (half === 'top' ? 'away' : 'home');
    while (!isHalfOver(hs.state)) {
      const batter = lookup(bat.plan.order[bat.lineupIdx % bat.plan.order.length]);
      yield* playAtBatLive(
        {
          batter,
          pitcher: lookup(field.plan.pitcherId),
          defence: field.plan.positions,
          lookup,
          geo,
          half: hs,
          tally,
          stats,
          log,
          onEvent: spec.onEvent,
          plate: resolvePlate(spec.plate),
          frame,
          // CPU pitchers tire too: the flag is per game, not per side.
          stamina: spec.features?.stamina ? field.stamina : null,
          // Both meters, and whose is a person's; the score as of now, for
          // the CPU's eagerness.
          juice: spec.features?.juice
            ? {
                batting: half === 'top' ? 'away' : 'home',
                meters: { away: away.juice, home: home.juice },
                human: spec.humanSide ?? null,
                scores: {
                  away: away.score + (half === 'top' ? hs.score : 0),
                  home: home.score + (half === 'bottom' ? hs.score : 0),
                },
              }
            : null,
          // The specials are bought off the meter, so this is asked only
          // where `juice` is non-null; alone the flag changes nothing.
          specials: spec.features?.specialPitches ?? false,
          shifts: spec.features?.shifts ?? false,
          story: story ? { lead: bat.score - field.score, siblings, called: familyCalled } : null,
          humanBatting,
          assist: spec.humanSide
            ? {
                skill: spec.skill ?? 'normal',
                bats: spec.humanSide === (half === 'top' ? 'away' : 'home'),
                pitches: spec.humanSide !== (half === 'top' ? 'away' : 'home'),
              }
            : null,
        },
        rng.fork(`${inning}${half}${bat.lineupIdx}`)
      );
      syncFrame(frame, hs, 'between');
      frame.awayScore = away.score + (half === 'top' ? hs.score : 0);
      frame.homeScore = home.score + (half === 'bottom' ? hs.score : 0);
      yield frame;
      // ★ The caller advances the order, and only on a completed batter. Every
      // path out of `playAtBat` is a completed batter, which is what makes that
      // safe here and is why v1 has to repeat the check at four call sites.
      //
      // ★ AND LEAVING IT OUT DOES NOT MISCOUNT — IT HANGS. The per-PA fork is
      // keyed on `lineupIdx`, so a frozen index means the identical plate
      // appearance forever; if that one happens to be a walk or a hit, outs
      // never accrue and `while (!isHalfOver(...))` never exits. Found by
      // deleting the line: the suite stopped finishing rather than failing.
      if (hs.cut) hs.cut = false;
      else bat.lineupIdx += 1;

      if (half === 'bottom' && isWalkOff(inning, regulation, half, home.score + hs.score, away.score)) {
        home.score += hs.score;
        // ★ REPLACE, never push: the top half already opened this inning's
        // row. Pushing gave every walk-off a phantom extra inning — a one-inning
        // game ended on a two-column board with the winning run under "2".
        lineScore[inning - 1] = [lineScore[inning - 1][0], hs.score];
        log.push(`WALK-OFF! ${home.spec.name} win it`);
        walkOff = true;
        played = inning;
        break;
      }
    }

    if (walkOff) break;

    if (half === 'top') {
      away.score += hs.score;
      lineScore.push([hs.score, null]);
    } else {
      home.score += hs.score;
      lineScore[inning - 1] = [lineScore[inning - 1][0], hs.score];
    }

    // ★ AFTER THE TOP HALF, NOT BEFORE IT. `shouldSkipBottom` means "do not play
    // the BOTTOM" — the home team already leads, so their at-bats cannot change
    // anything. Asking it at the top of the loop skips the wrong half: the game
    // ended before the visitors had batted, and the line score showed five
    // innings while the result claimed six. v1 asks it inside `endHalf`, with
    // `this.half === 'top'` already true, which is the same placement.
    //
    // ★ AND THE ARGUMENTS ARE HOME THEN AWAY here, while `decideAfterHalf`
    // below takes AWAY THEN HOME. Same file, three functions apart, reversed.
    if (half === 'top' && shouldSkipBottom(inning, regulation, home.score, away.score)) {
      log.push(`— no bottom of ${inning}, ${home.spec.name} lead —`);
      played = inning;
      break;
    }

    const next = decideAfterHalf(inning, half, regulation, away.score, home.score, GAME.MAX_EXTRA_INNINGS);
    played = inning;
    if (next.done) {
      tie = next.tie;
      break;
    }
    inning = next.inning;
    half = next.half;
    if (next.extra) log.push(`— tie game, bonus inning —`);
  }

  return {
    awayScore: away.score,
    homeScore: home.score,
    lineScore,
    innings: played,
    tie,
    walkOff,
    lines: foldStats({}, stats),
    log,
    tally,
  };
}

/**
 * The headless game: drain the generator.
 *
 * ★ THE GATE ON THIS REFACTOR IS OUTPUT IDENTITY. `sim.gameShape` and every
 * harness pin rest on what this function returns, so `game.test.ts` asserts the
 * same seed yields byte-identical results across seeds and venues. If one
 * differs, the refactor is wrong — there is nothing to interpret.
 */
export function simulateGame(spec: GameSpec, rng: Rng): GameResult {
  const it = simulateGameLive(spec, rng);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/** The pitcher can throw back to the lead runner at second or first. */
export function pickoffBase(bases: readonly boolean[]): 1 | 2 | null {
  return bases[1] ? 2 : bases[0] ? 1 : null;
}
