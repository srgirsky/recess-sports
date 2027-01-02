// ---------------------------------------------------------------------------
// The game. BOTH halves are interactive with the same one-button timing input:
// the player bats the top of each inning (swing when the ring closes) and
// PITCHES the bottom (throw when the mound ring closes — a good throw drags the
// CPU batter's swing down). Walks, walk-offs, and one bonus inning on a tie.
//
// This scene owns all the "juice": ball tracking, a timing ring, contact pops,
// screen shake, ball flight, animated baserunning, and sound. The RULES still
// live in the pure systems/ reducers — this scene just plays back what they say.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { paintBallpark } from '../art/ballpark';
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  COLORS,
  PITCH_TRAVEL_MS,
  TIMING,
  PITCH_METER_MS,
  PITCH_AUTO_THROW_MS,
  PITCH_NOMINAL_ERROR_MS,
  PITCH_SCATTER,
  FLOW,
  INNINGS,
  MAX_EXTRA_INNINGS,
  TEAM_SIZE,
  SHAKE,
  PLATE_VIEW,
  RUNNER_TWEEN_MS,
  SHOW_TIMING_RING,
  ANIM,
  FX,
  HUD,
  PICKOFF,
  STEAL_REACT,
  QUIRKS,
} from '../config';
import type { Character } from '../data/types';
import { getCharacter } from '../data/characters';
import {
  bandFromError,
  resolveContact,
  resolveContactAimed,
  timingForSwing,
  swingInput,
  type SwingType,
  type Launch,
  type SwingBand,
  type AtBatResult,
} from '../systems/atbat';
import {
  pitchRelease,
  resolveCpuPitch,
  resolveCpuPitchLocated,
  rollAiWildPitch,
  swingLate,
  againstWobbler,
  wildSwingBand,
  type PitchBand,
  type CpuPitchPlan,
} from '../systems/pitch';
import {
  chooseCpuPitch,
  resolvePitchLocation,
  ballCurveAt,
  flightProgress,
  lobHeightPx,
  specialPitches,
  type PitchPlan,
  type PlateLoc,
} from '../systems/pitchkind';
import { showPitchSelect, zoneOutline, type PitchSelect } from './ui/PitchSelectUI';
import { makeCardStack, type CardDef, type CardStack } from './ui/EdgeCards';
import { createPitchFx, type PitchFx } from './ui/PitchFx';
import { plateToScreen, screenToPlate, clampToCursorRange } from '../art/plateView';
import { BattingView } from './ui/BattingView';
import { homerSpectacle, powerSwingFx, crazyPitchFx, fireballFx, freezeballFx } from './ui/Spectacle';
import type { GameInitData } from './LineupScene';
import { openingOrder, swapPositions, type LineupPlan } from '../systems/lineup';
import { newFatigue, drainPitch, effectivePitching, isTired, cpuWantsRelief, type FatigueState } from '../systems/fatigue';
import { rampLevel, rampedArm, rampedCpuBatter } from '../systems/difficulty';
import { teamName, TEAM_LOGOS, type TeamIdentity } from '../systems/team';
import { UNIFORM_COLORS } from '../art/palette';
import { showHandoffSplash } from './ui/HandoffSplash';
import { classicTips, chasePrompt } from './ui/classicTips';
import { type SwingRead, bagName, batPrompt, missedPitch, moundCue, pitchDriftTip, stealCall, swingCue, throwBand, throwPrompt } from './ui/classicCues';
import { LivePlayView } from './ui/LivePlayView';
import { activeSession, dropSession } from '../net/peer';
import { canRelieve, type NetMsg, type HudSnap } from '../net/protocol';
import { getSettings } from '../systems/settings';
import type { StatEvent } from '../systems/stats';
import { foldBox, todayLine, moundLine, type BoxEvent, type BoxLine, type PaResult } from '../systems/boxscore';
import { getSeason, saveSeason, recordSeasonGame, recordFinal } from '../systems/season';
import { finalOpponent } from '../systems/league';
import {
  snapshotLive,
  applyFrame,
  lerpFrames,
  autoReplayLabel,
  replayWindow,
  newHighlights,
  type ReplayFrame,
} from '../systems/replay';
import { setTeamVariant, clearTeamVariant, teamSuffix, queueTeamTextures } from '../art/textureFactory';
import { createScoreboard, type Scoreboard } from './ui/Scoreboard';
import { shouldSkipBottom, isWalkOff, decideAfterHalf } from '../systems/gameflow';
import {
  newHalfInning,
  applyAtBat,
  applyLivePlay,
  applySteal,
  isHalfOver,
  type ApplyResult,
  type HalfInningState,
  type RunnerMove,
} from '../systems/inning';
import { liveStealPitch, rollSteal, cpuWantsSteal, rollPickoff, applyPickoff, stealReactBonus, stealReactionMs, canStealFrom } from '../systems/steal';
import {
  alwaysBunts,
  batterInMoment,
  batterMustChase,
  clutchFiring,
  countWhenHit,
  hitByPitchChance,
  pitchMenuFor,
  pitchOnMenu,
  planForPitcher,
  travelMultFor,
  hasGreenLight,
  neverSwings,
  planForBatter,
  scatterMultFor,
  stealEdgeFor,
  wrongBaseChance,
  pitchLabelFor,
  playsWithSibling,
  withFamily,
  ballVisibleUntil,
  blindSwingBand,
  cannonFor,
  chaseSpeedFor,
  heaterPlan,
  heaterTravelMult,
  lateSwingChance,
  neverTagged,
  reachMultFor,
  refusesRelief,
  rollWobbler,
  sureHands,
  throwsHeater,
  wobblerKind,
  wobblerTravelMult,
  zoneScaleFor,
  type Moment,
  storyPosts,
} from '../systems/quirks';
import { type Alignment } from '../systems/alignment';
import {
  newJuice,
  juiceGain,
  addJuice,
  canSpend,
  spend,
  spendCost,
  spendKindForPitch,
  cpuWantsSpend,
  cpuPickSpecialPitch,
  type JuiceState,
  type JuiceEventKind,
} from '../systems/juice';
import {
  HOME,
  FIRST,
  SECOND,
  THIRD,
  MOUND,
  basePos,
  dist,
  fencePointAt,
  fenceYAtX,
  FENCE_Y,
  type FieldGeometry,
  type PositionId,
  type Vec,
} from '../systems/geometry';
import { getVenue, getFieldGeometry } from '../systems/venue';
import type { VenueDef } from '../data/venues';
import {
  startLivePlay,
  boostRunners,
  stepLivePlay,
  finishLivePlay,
  chooseThrowTarget,
  canCarryTo,
  fieldPointerMoved,
  pointerSteers,
  type LivePlayState,
  type LiveInputs,
} from '../systems/liveplay';
import {
  getMode,
  getFeatures,
  getPitchBaseMs,
  getSwingTiming,
  resolveLiveParams,
  isTee,
  getDifficulty,
  difficultyBaseRamp,
  type FeatureOverrides,
  type LiveParams,
} from '../systems/mode';
import {
  LIVE,
  RUN2,
  JUICE,
  NET,
  PLATE_ZONE,
  KID_SIZE,
  type GameMode,
  type ModeFeatures,
  type PitchKind,
} from '../config';
import { recordGamePlayed, getGamesPlayed } from '../systems/picklog';
import * as audio from '../systems/audio';
import { runnerOrder } from '../ui/basepaths';
import { releasePower, throwDecision } from './ui/fieldDecision';
import { screenShake, burst, floatingText } from '../ui/effects';
import { makeMuteButton } from '../ui/MuteButton';
import { FONT, pill } from '../ui/theme';
import { hitFromBox, row } from '../ui/layout';
import { idleBob, squashHop, groundShadow, runCycle, poseSequence } from '../ui/anim';
import { poseKey } from '../art/textureFactory';
import { SWING_HINT } from './ui/actionHints';
import { boostButton, newBoostAt } from './ui/BoostButton';
import { project, unproject, depthScale, groundScale } from '../art/projection';
import {
  shadeInt,
  lightenInt,
  hash01,
  speckleEllipse,
  speckleQuad,
  speckleStrip,
  chalkLine,
  chalkRect,
} from '../art/fieldTexture';
import { Announcer, type AnnounceKind } from '../systems/announcer';
import { commentatorProfile } from '../systems/voices';
import { Chatter, type ChatterMoment } from '../systems/chatter';

/**
 * 'pitching' = ball is inbound, swing now. 'aiming' = you're on the mound,
 * throw now. 'fielding' = live play, you steer the glowing fielder.
 * 'running' = live play, tap to send your runners.
 */
type Phase = 'pitching' | 'resolving' | 'aiming' | 'fielding' | 'running' | 'ended';

const POSITION_ORDER: PositionId[] = ['C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];

const BALL_GREEN = 0x57d977; // "good eye" green for called balls

const RUNNER_H = KID_SIZE.RUNNER_H; // runner sprite height

/**
 * One team's seat at the ballpark — everything that used to live in the
 * paired "player"/"ai" scene fields. seats[0] = away (the original player
 * side), seats[1] = home (the original CPU side); battingSeat()/fieldingSeat()
 * resolve by half. `humanBats`/`humanPitches` say which flow family serves the
 * seat (solo: seat 0 both, seat 1 neither — the CPU); `recordsStats` gates the
 * season stat feed (seat 0 only in solo).
 */
interface SeatState {
  team: string[];
  score: number;
  lineupIdx: number;
  pitcher?: Character;
  plan?: LineupPlan;
  fatigue: FatigueState;
  /** Jay's Heater has gone this half inning (`quirks.throwsHeater`). */
  heaterThrown: boolean;
  juice: JuiceState;
  identity?: TeamIdentity;
  humanBats: boolean;
  humanPitches: boolean;
  recordsStats: boolean;
  stats: StatEvent[];
}

function newSeatState(human: boolean): SeatState {
  return {
    team: [],
    score: 0,
    lineupIdx: 0,
    fatigue: newFatigue(),
    heaterThrown: false,
    juice: newJuice(),
    humanBats: human,
    humanPitches: human,
    recordsStats: human,
    stats: [],
  };
}

export class GameScene extends Phaser.Scene {
  /** The two seats. Declaration-initialized ONCE (like the old field
   *  initializers) — init() resets the per-game parts through the accessors,
   *  preserving the exact pre-seat reset semantics. */
  private seats: [SeatState, SeatState] = [newSeatState(true), newSeatState(false)];

  /** The seat whose team is at bat this half. */
  private battingSeat(): SeatState {
    return this.seats[this.half === 'top' ? 0 : 1];
  }

  /** The seat whose team is in the field this half. */
  private fieldingSeat(): SeatState {
    return this.seats[this.half === 'top' ? 1 : 0];
  }

  // --- Legacy seat accessors -------------------------------------------------
  // Mechanical bridge from the old paired fields to the seat model: call sites
  // migrate to battingSeat()/fieldingSeat()/seats[i] group-by-group, then these
  // disappear. Behavior-identical by construction.
  private get playerTeam(): string[] { return this.seats[0].team; }
  private set playerTeam(v: string[]) { this.seats[0].team = v; }
  private get aiTeam(): string[] { return this.seats[1].team; }
  private set aiTeam(v: string[]) { this.seats[1].team = v; }
  private get playerScore(): number { return this.seats[0].score; }
  private set playerScore(v: number) { this.seats[0].score = v; }
  private get aiScore(): number { return this.seats[1].score; }
  private set aiScore(v: number) { this.seats[1].score = v; }
  private get playerLineup(): number { return this.seats[0].lineupIdx; }
  private set playerLineup(v: number) { this.seats[0].lineupIdx = v; }
  private get aiLineup(): number { return this.seats[1].lineupIdx; }
  private set aiLineup(v: number) { this.seats[1].lineupIdx = v; }
  private get playerPitcher(): Character { return this.seats[0].pitcher!; }
  private set playerPitcher(v: Character) { this.seats[0].pitcher = v; }
  private get aiPitcher(): Character { return this.seats[1].pitcher!; }
  private set aiPitcher(v: Character) { this.seats[1].pitcher = v; }
  private get playerPlan(): LineupPlan | undefined { return this.seats[0].plan; }
  private set playerPlan(v: LineupPlan | undefined) { this.seats[0].plan = v; }
  private get aiPlan(): LineupPlan | undefined { return this.seats[1].plan; }
  private set aiPlan(v: LineupPlan | undefined) { this.seats[1].plan = v; }
  private get playerJuice(): JuiceState { return this.seats[0].juice; }
  private set playerJuice(v: JuiceState) { this.seats[0].juice = v; }
  private get cpuJuice(): JuiceState { return this.seats[1].juice; }
  private set cpuJuice(v: JuiceState) { this.seats[1].juice = v; }
  private get identity(): TeamIdentity | undefined { return this.seats[0].identity; }
  private set identity(v: TeamIdentity | undefined) { this.seats[0].identity = v; }
  private get rival(): TeamIdentity | undefined { return this.seats[1].identity; }
  private set rival(v: TeamIdentity | undefined) { this.seats[1].identity = v; }
  private get statEvents(): StatEvent[] { return this.seats[0].stats; }
  private set statEvents(v: StatEvent[]) { this.seats[0].stats = v; }
  // ---------------------------------------------------------------------------

  private reliefBtn?: Phaser.GameObjects.Container;
  private reliefOverlay?: Phaser.GameObjects.Container;
  private pitchAutoPick?: Phaser.Time.TimerEvent;
  // The newer juice spends: armed until their live play happens (turbo/glove)
  // or the batting half ends (rally cap).
  private armedTurbo = false;
  private armedGlove = false;
  private rallyCapOn = false;
  private spendChips?: Phaser.GameObjects.Container;
  private showExtraBoosts = false;
  private activeLiveParams?: LiveParams; // per-play override (goldenGlove)
  private ramp = 0; // CPU difficulty ramp level (CLASSIC, from games played)
  private regulation = INNINGS; // game length from setup or settings
  private practice = false; // batting practice: endless pitches, no outs, no innings
  private spectator = false; // WATCH: both teams CPU-driven, no human input
  private tee = false; // tee-ball difficulty: the pitch is a slow soft lob
  private seasonGame = false; // this game counts toward Recess Week
  private seasonFinal = false; // …and it is Saturday's championship
  private matchType: 'solo' | 'passplay' | 'net' = 'solo';
  /** Two-device play: which end of the wire this device is (unset = local). */
  private netRole?: 'host' | 'guest';

  /** Net: this device permanently owns one seat (host = 0/away, guest = 1/home). */
  private netSeatIdx(): 0 | 1 {
    return this.netRole === 'guest' ? 1 : 0;
  }

  /** Whose juice meter/chips are on screen: the device holder — the batting
   *  player in pass-and-play, this device's fixed seat in net, seat 0 in solo. */
  private deviceSeat(): SeatState {
    if (this.matchType === 'net') return this.seats[this.netSeatIdx()];
    return this.matchType === 'passplay' ? this.battingSeat() : this.seats[0];
  }

  /** Net: is the seat that acts in the CURRENT phase the REMOTE device's?
   *  Guards the local input handlers so a spectator's taps do nothing. */
  private remoteActs(): boolean {
    if (this.matchType !== 'net') return false;
    const actingSeat =
      this.phase === 'pitching' || this.phase === 'running' ? this.battingSeat() : this.fieldingSeat();
    return actingSeat !== this.seats[this.netSeatIdx()];
  }

  /** Net: does the OTHER device own this seat? */
  private seatIsRemote(seat: SeatState): boolean {
    return this.matchType === 'net' && seat !== this.seats[this.netSeatIdx()];
  }

  // --- Two-device play (host side) -----------------------------------------
  /** Buffered remote intents (they may arrive before the sim reaches the seam). */
  private netPitchPlan?: NetMsg & { t: 'pitchPlan' };
  private netSwing?: NetMsg & { t: 'swing' };
  /** The host's aimed mound plan for the in-flight pitch (remote batter). */
  private netMoundPlan?: PitchPlan;

  // --- Two-device play (guest side) ----------------------------------------
  /** Frame interpolation buffer: render between the last two host frames. */
  private netFramePrev?: ReplayFrame;
  private netFrameNext?: ReplayFrame;
  private netFrameAt = 0;
  private lastGuestSendAt = 0;
  private netShownBatterId?: string;
  /** Channel lost — pause at the next play boundary; reconnect resumes. */
  private netLost = false;
  private netPausedBy?: 'me' | 'them';

  /** Does THIS device's human hold the bat right now? (Net overrides the
   *  flow-family flags — the guest bats the bottom on solo-flagged seats.) */
  private localHumanBats(): boolean {
    if (this.matchType === 'net') return !this.seatIsRemote(this.battingSeat());
    return this.battingSeat().humanBats;
  }

  private guestSend(msg: NetMsg): void {
    if (this.matchType === 'net' && this.netRole === 'guest') activeSession()?.send(msg);
  }
  /** What the host flow is currently blocked on, + its continuation/fallback. */
  private netAwait?: 'pitchPlan' | 'swing' | 'stealTap';
  private netResume?: () => void;
  private netTimeout?: () => void;
  private netWaitMs: number = NET.ACTION_TIMEOUT_MS;
  private netWaitTimer?: Phaser.Time.TimerEvent;
  /** Host: the remote defender's steal reaction (ms), once their tap lands. */
  private netStealTap?: number;
  /** Host: the reaction the parked steal race resumed with (consumed once). */
  private netStealReactMs?: number;
  /** Host: a guest pitching change that arrived mid-pitch — lands at the next one. */
  private netReliefReq?: string;
  /** Guest: the open bullpen's idle clock (it returns to the pitch menu). */
  private reliefIdle?: Phaser.Time.TimerEvent;
  /**
   * A stolen base in flight: the runner has left `to - 1` and is not on `to`
   * until the dash tween lands, so the runner map alone reads him as GONE.
   * hudSnap (host) and netSyncRunners (guest) both consult this instead.
   */
  private stealDash?: { to: number; id: string };
  /** Between-pitch ceremony: every in-flight tween/timer, killed together. */
  private ceremonyJobs: Array<Phaser.Tweens.Tween | Phaser.Time.TimerEvent> = [];
  private ceremonyResume?: () => void;
  private ceremonyBall?: Phaser.GameObjects.Container;
  private lastNetFrameAt = 0;

  /** Host-authoritative broadcast — no-op unless we're the net host. */
  private hostCast(msg: NetMsg): void {
    if (this.matchType === 'net' && this.netRole === 'host') activeSession()?.send(msg);
  }

  /** Everything the guest needs to mirror the HUD after a beat. */
  private hudSnap(): HudSnap {
    const baseId = (b: number) =>
      (this.runners.get(b)?.getData('id') as string | undefined) ??
      (this.stealDash?.to === b ? this.stealDash.id : null);
    return {
      scores: [this.seats[0].score, this.seats[1].score],
      outs: this.halfState?.outs ?? 0,
      balls: this.halfState?.count.balls ?? 0,
      strikes: this.halfState?.count.strikes ?? 0,
      bases: [baseId(1), baseId(2), baseId(3)],
      lineupIdx: [this.seats[0].lineupIdx, this.seats[1].lineupIdx],
      batterId: this.battingSeat().humanBats ? this.batter?.id : this.cpuBatter?.id,
      pitcherId: this.fieldingSeat().pitcher?.id,
      juice: [this.seats[0].juice.value, this.seats[1].juice.value],
      stamina: [this.seats[0].fatigue.stamina, this.seats[1].fatigue.stamina],
    };
  }

  /** Park the flow on a remote intent; the timeout runs the local fallback. */
  private netWaitFor(
    what: 'pitchPlan' | 'swing' | 'stealTap',
    resume: () => void,
    onTimeout: () => void,
    waitMs: number = NET.ACTION_TIMEOUT_MS
  ): void {
    this.netAwait = what;
    this.netResume = resume;
    this.netTimeout = onTimeout;
    this.netWaitMs = waitMs;
    this.netArmWaitTimer();
  }

  private netArmWaitTimer(): void {
    this.netWaitTimer?.remove(false);
    this.netWaitTimer = this.time.delayedCall(this.netWaitMs, () => {
      const onTimeout = this.netTimeout;
      this.netAwait = undefined;
      this.netResume = undefined;
      this.netTimeout = undefined;
      this.netWaitTimer = undefined;
      onTimeout?.();
    });
  }

  /** The remote kid is visibly busy (bullpen open): restart the same wait. */
  private netRearmWait(): void {
    if (this.netAwait) this.netArmWaitTimer();
  }

  private netResumeWait(): void {
    this.netWaitTimer?.remove(false);
    this.netWaitTimer = undefined;
    this.netAwait = undefined;
    this.netTimeout = undefined;
    const r = this.netResume;
    this.netResume = undefined;
    r?.();
  }

  /**
   * THE BETWEEN-PITCH CEREMONY: the catcher throws the ball back and the pitcher
   * gets set, then the pitch goes. BB plays this every pitch and lets you skip
   * it -- skipping it is what made our pace feel wrong by comparison, because we
   * had the dead time without the animation that belongs in it.
   *
   * It does NOT slow anything down. pace.betweenPitch measured BB's "ball
   * arrives -> pitcher has it back" at 2550ms and FLOW.BETWEEN_PITCH_MS already
   * waits exactly that long; this fills that window instead of leaving it empty.
   * The CEREMONY budget is asserted to fit inside it.
   *
   * Same parked-transition shape as netWaitFor: stash the continuation, keep the
   * jobs in a NAMED registry, and make the finish idempotent so a skip tap and
   * the natural end cannot both fire it.
   */
  private ceremonyThen(resume: () => void): void {
    this.clearCeremony();
    // No rig on screen (wide view, live play, kid handoff) -> nothing to show.
    if (!this.rig.visible) {
      resume();
      return;
    }
    this.ceremonyResume = resume;
    const { HOLD_MS, RETURN_MS, SET_MS } = PLATE_VIEW.CEREMONY;

    // Any tap or SPACE skips straight to the pitch. Safe to arm here: the
    // ceremony runs while phase === 'resolving', and the scene-level input
    // router has no branch for that phase, so this collides with nothing.
    this.input.once('pointerdown', this.skipCeremony, this);
    this.input.keyboard?.once('keydown-SPACE', this.skipCeremony, this);

    this.ceremonyJobs.push(
      this.time.delayedCall(HOLD_MS, () => {
        this.rig.catcherThrow();
        // On a miss leave the marks and the tip up through the return.
        // The next pitch clears them even when a tap skips the ceremony.
        if (!this.pitchReviewTip) this.clearPitchReview();
        this.ceremonyBall = this.restingBall;
        this.restingBall = undefined; // the ceremony owns it now
        const to = this.rig.releasePoint;
        const ball = this.ceremonyBall;
        if (ball) {
          this.ceremonyJobs.push(
            this.tweens.add({
              targets: ball,
              x: to.x,
              y: to.y,
              scale: 0.6, // shrinking away toward the distant mound
              duration: RETURN_MS,
              ease: 'Quad.inOut',
              onComplete: () => {
                ball.destroy();
                this.ceremonyBall = undefined;
                this.rig.tossIdle(); // he has it back — the idle toss resumes
              },
            })
          );
        } else {
          this.rig.tossIdle();
        }
        this.ceremonyJobs.push(this.time.delayedCall(RETURN_MS + SET_MS, () => this.finishCeremony()));
      })
    );
  }

  /**
   * How long the ceremony occupies the screen. Callers subtract this from the
   * beat they were already going to wait, so the animation fills that window
   * instead of being appended to it — the whole point is that pace is unchanged.
   */
  private get ceremonyMs(): number {
    const c = PLATE_VIEW.CEREMONY;
    return c.HOLD_MS + c.RETURN_MS + c.SET_MS;
  }

  /** Tap/SPACE handler — separate method so `once` can be removed by reference. */
  private skipCeremony(): void {
    this.finishCeremony();
  }

  /**
   * End the ceremony and pitch. Idempotent: the skip tap and the natural end
   * both land here. Resumes on the NEXT TICK because finishing flips phase to
   * 'pitching', and the very pointerdown that skipped is still being dispatched
   * -- letting it through would register a phantom swing (same trap as the
   * pitch-select confirm at startPitchMeter).
   */
  private finishCeremony(): void {
    const r = this.ceremonyResume;
    if (!r) return;
    this.clearCeremony();
    this.time.delayedCall(0, r);
  }

  /** Kill every ceremony job without pitching (half boundaries, teardown). */
  private clearCeremony(): void {
    this.input.off('pointerdown', this.skipCeremony, this);
    this.input.keyboard?.off('keydown-SPACE', this.skipCeremony, this);
    for (const j of this.ceremonyJobs) {
      if (j instanceof Phaser.Time.TimerEvent) j.remove(false);
      else j.stop();
    }
    this.ceremonyJobs = [];
    this.ceremonyResume = undefined;
    this.ceremonyBall?.destroy();
    this.ceremonyBall = undefined;
  }
  // 📼 instant replay: per-tick position snapshots of the current live play.
  private replayFrames: ReplayFrame[] = [];
  private playHighlights = newHighlights();
  private replaying = false;
  private replayed = false; // one replay per play, max
  private replayT = 0;
  private replayEnd = 0;
  private highlightAt = 0;
  private replayThrow?: { at: number; label: string };
  private replayIdx = 0;
  private replayChrome?: Phaser.GameObjects.Container;

  private inning = 1;
  private half: 'top' | 'bottom' = 'top';
  private firstPitchOfGame = true;
  private firstDefenseOfGame = true;

  private halfState!: HalfInningState;
  private phase: Phase = 'resolving';
  private pauseRequested = false;

  // per-pitch visuals
  private ball?: Phaser.GameObjects.Arc;
  /** The taken pitch resting at its crossing spot (cleared by the next windup). */
  private restingBall?: Phaser.GameObjects.Container;
  private pitchReview?: Phaser.GameObjects.Graphics;
  private pitchReviewTip = '';
  /** Where the last CPU-half pitch crossed — the resting ball's spot on a take. */
  private lastPlateBall?: { x: number; y: number };
  /** Per-kind flight dressing for the current pitch (scenes/ui/PitchFx.ts). */
  private pitchFx?: PitchFx;
  private ballShadow?: Phaser.GameObjects.Ellipse;
  private ringShrink?: Phaser.GameObjects.Arc;
  private ringOutline?: Phaser.GameObjects.Arc;
  private ringTarget?: Phaser.GameObjects.Arc;
  private trailTimer?: Phaser.Time.TimerEvent;
  private pitchStart = 0;
  private swung = false;
  private batter!: Character;
  private pitchIsWild = false;
  /** Winnie already said no to this pitch (one bubble per pitch, not per tap). */
  private declinedSwing = false;
  /** Flight time of the pitch currently inbound (varies by kind in main mode). */
  private pitchTravelMs = PITCH_TRAVEL_MS;
  /** The located pitch coming at the player (main mode; public for dev/tests). */
  pitchPlan?: PitchPlan;
  private zoneGfx?: Phaser.GameObjects.Graphics;
  /** Main-mode batting cursor reticle (follows the pointer over the plate). */
  private swingCursor?: Phaser.GameObjects.Container;

  // defense half (the player pitches)
  private cpuBatter!: Character;
  // The timer pauses with the scene. Keep the headless clock probe aligned
  // with the visible ring, including after opening Help mid-meter.
  get meterStart(): number { return this.time.now - (this.autoThrowTimer?.getElapsed() ?? 0); }
  private threw = false;
  private autoThrowTimer?: Phaser.Time.TimerEvent;
  /** Main mode: the pitch kind + aim chosen before the meter starts. */
  private selectedPitch?: { kind: PitchKind; target: PlateLoc; autoAim: boolean };
  private pitchSelect?: PitchSelect;
  /** Main mode: the base a player steal was armed from this pitch. */
  private armedSteal?: 1 | 2;
  private stealOffUntil = 0;
  private stealChips: Phaser.GameObjects.Container[] = [];
  /** Main mode: a CPU runner is stealing on the current pitch. */
  private cpuStealFrom?: 1 | 2;
  private stealCue?: ReturnType<typeof pill>;
  private stealTap?: () => void;
  private stealQueued = false;
  private stealTimeout?: Phaser.Time.TimerEvent;
  /** The CPU runner's steal decision for the pitch being picked, made when
   *  the pitch menu opens so a pickoff can catch them leaning. undefined =
   *  not decided yet (resolvePlayerPitchPlan rolls it then). */
  private stealIntent?: { from?: 1 | 2 };
  /** Throws over this at-bat, capped at PICKOFF.MAX_PER_BATTER. */
  private pickoffs = { batter: '', n: 0 };
  // Juice meters (main mode): charge on great plays, spend on power moves.
  private armedPower = false;
  private powerBtn?: Phaser.GameObjects.Container;
  private juiceGfx?: Phaser.GameObjects.Graphics;
  private announcer = new Announcer();
  private chatter = new Chatter();

  /** The moment a Clutch kid reads: who is on, and whether her team trails. */
  private moment(): Moment {
    return { bases: this.halfState.bases, lead: this.battingSeat().score - this.fieldingSeat().score };
  }

  /** The kid as she bats right now (`quirks.batterInMoment`). */
  private inMoment(batter: Character): Character {
    return batterInMoment(withFamily(batter, this.battingSeat().team), this.moment());
  }

  /** A kid stepping in beside a brother or sister on the same team says so. */
  private flagFamily(batter: Character): void {
    if (!playsWithSibling(batter, this.battingSeat().team)) return;
    floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 150, '👫 FAMILY!', COLORS.gold, 22);
  }

  /**
   * Sam took a ball: did it hit him? If so the count jumps to one short of a
   * walk, so the ball the caller is about to record sends him to first by the
   * walk's own forced-runner rule. Draws nothing for any other batter.
   */
  private hitByPitch(batter: Character): boolean {
    const p = hitByPitchChance(batter);
    if (p <= 0 || Math.random() >= p) return false;
    this.halfState = countWhenHit(this.halfState);
    this.scoreboard.umpCall('OW!', COLORS.red);
    floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 120, '🛡️ FREE BASE!', COLORS.gold, 26);
    return true;
  }

  /**
   * Is the pitch about to leave the mound Jay's Heater? One a half inning; it
   * costs him a second pitch's worth of stamina and the park hears about it.
   * `kind` is null where pitches have no kind (kid mode).
   */
  private takeHeater(kind: PitchKind | null): boolean {
    const seat = this.fieldingSeat();
    if (!throwsHeater(seat.pitcher!, kind, seat.heaterThrown)) return false;
    seat.heaterThrown = true;
    if (this.features.fatigue) seat.fatigue = drainPitch(seat.fatigue, kind);
    floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 150, '🔥 THE HEATER!', COLORS.red, 28);
    return true;
  }

  /** Musa's wobbler has left his hand, and this is how it came out. */
  private flagWobbler(w: 'works' | 'flat' | null): void {
    if (w === null) return;
    floatingText(
      this,
      PLATE_VIEW.ZONE.CX,
      PLATE_VIEW.ZONE.CY - 150,
      w === 'works' ? '🌀 IT WORKED!' : '🎈 FLOATER…',
      w === 'works' ? COLORS.gold : COLORS.white,
      24
    );
  }

  /**
   * Yaz swings with her eyes closed: partway in, the ball, its ring and its
   * trail are gone, and the swing is from memory. A no-op for everyone else.
   */
  private blindfold(travelMs: number): void {
    const until = ballVisibleUntil(this.swinger());
    const ball = this.ball;
    if (until >= 1 || !ball) return;
    this.time.delayedCall(travelMs * until, () => {
      if (this.ball !== ball || this.phase !== 'pitching') return;
      ball.setVisible(false);
      this.ringShrink?.setVisible(false);
      floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 120, '🙈', COLORS.white, 34);
    });
  }

  /** A fielder as the live-play sim sees her: her own legs, glove, arm and habits. */
  private fielderFor<T extends { charId: string }>(a: T) {
    const c = withFamily(getCharacter(a.charId), this.fieldingSeat().team);
    return {
      ...a,
      speed: chaseSpeedFor(c),
      glove: c.stats.fielding,
      arm: c.stats.pitching,
      wrongBase: wrongBaseChance(c),
      sure: sureHands(c),
      reach: reachMultFor(c),
      cannon: cannonFor(c),
    };
  }

  /** A Cannon just let go from the outfield grass. */
  private flagFenceThrow(id: string, to: number): void {
    const name = getCharacter(id).name.split(' ')[0].toUpperCase();
    const label = `💪 ${name} FIRES TO ${bagName(to)}!`;
    if (this.livePlay) this.replayThrow = { at: this.livePlay.elapsed, label };
    this.pinUI(this.liveView.liveCall(GAME_WIDTH / 2, HUD.STRIP.TOP - 72, label, COLORS.gold, 28));
  }

  /** The tag came down and Ollie was not under it: back on his bag, safe. */
  private slipTheTag(from: 1 | 2, token: Phaser.GameObjects.Container, runner: Character): void {
    const p = project(basePos(from));
    this.tweens.add({ targets: token, x: p.x, y: p.y - 6, duration: 220 });
    audio.whiff();
    this.flashAnnounce(`CAN'T TAG ${runner.name.split(' ')[0].toUpperCase()}!\nBack safe!`, COLORS.gold, FLOW.BANNER_HOLD_MS);
  }

  /** Roya just threw it somewhere nobody asked for. */
  private flagWrongBase(id: string, to: number): void {
    const thrower = this.livePlay?.fielders.find(f => f.charId === id);
    const pos = thrower ? project(thrower.pos) : { x: GAME_WIDTH / 2, y: HUD.STRIP.TOP };
    const name = getCharacter(id).name.split(' ')[0];
    this.liveView.liveCall(Phaser.Math.Clamp(pos.x, 220, GAME_WIDTH - 220), Math.max(136, pos.y - 58),
      `${name} mixed up the bases! → ${bagName(to)}`, COLORS.gold, 23);
  }

  /** A Clutch kid stepping in for her moment says so, once, above the plate. */
  private flagClutch(batter: Character): void {
    if (!clutchFiring(batter, this.moment())) return;
    floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 120, '🕰️ CLUTCH TIME!', COLORS.gold, 24);
  }

  /** Field chatter: maybe let a kid pipe up (droppable — never talks over the booth). */
  private kidChat(moment: ChatterMoment, kid: Character): void {
    const c = this.chatter.pick(moment, this.time.now, kid);
    if (c) audio.say(c.text, c.profile, 'chatter');
  }

  /** Play-by-play: the booth kids call the moment (rate-limited, sometimes a 2-line exchange). */
  private callIt(kind: AnnounceKind, ctx: { name?: string } = {}, priority: 1 | 2 = 1): void {
    const lines = this.announcer.line(kind, this.time.now, ctx, priority);
    lines?.forEach((l, i) =>
      audio.say(l.text, commentatorProfile(l.speaker), priority === 2 && i === 0 ? 'flush' : 'queue')
    );
  }

  // baserunners currently on the diamond, keyed by base (1-3) — each is the kid
  private runners = new Map<number, Phaser.GameObjects.Container>();

  // --- live play (interactive fielding / running) ---
  private liveParams!: LiveParams;
  private venue!: VenueDef;
  private geo!: FieldGeometry;
  private mode!: GameMode;
  /** Which main-mode mechanics are on (public: read by controls & dev drivers). */
  features!: ModeFeatures;
  private livePlay?: LivePlayState;
  /** Defensive assignment for the current half, sim order (index 0 = P). */
  private fieldAssignment: Array<{ position: PositionId; charId: string }> = [];
  /** The live-play sprite layer (scenes/ui/LivePlayView.ts) — the sim's
   *  fielders/runners/ball/chrome. Rebuilt fresh every create(). */
  private liveView!: LivePlayView;
  private lastPointer: Vec = { ...MOUND };
  /** When the pointer last actually moved/tapped — stale pointers stop steering. */
  private lastPointerAt = -Infinity;
  private holderAtInput: number | null = null;
  private charging = false;
  private throwDecisionMs = 0;
  private chargeStart = 0;
  private chargeBase: 1 | 2 | 3 | 4 = 1;
  private pendingThrow?: { base: 1 | 2 | 3 | 4; power: number };
  private pendingDive = false;
  private pressAt = -Infinity; // pointerdown time — a short press+release is a dive tap
  private swingType: SwingType = 'normal'; // choice until the swing, reset per batter
  private swingChips?: CardStack;
  private pendingRun = false;
  /** Main-mode per-runner taps, consumed by the next sim tick. */
  private pendingSend?: string;
  private pendingHold?: string;
  private pendingQueue?: string;
  private rematch?: GameInitData;
  private coach!: ReturnType<typeof pill>;
  private coachY?: number;
  private demoHand!: Phaser.GameObjects.Text;
  private demonstratedBat = false;
  private releasedManually = false;
  private demoPitch?: number;
  private batterIntro = false;
  private firstFieldPlay = true;
  private firstRunPlay = true;

  // display objects
  private batterSprite?: Phaser.GameObjects.Image;
  private batterScale = 1;
  private worldBatterId = ''; // the kid the wide-view batter sprite wears (for swing-frame keys)
  private batterSwingSeq?: { cancel(restore?: boolean): void };
  private pitcherWindupSeq?: { cancel(restore?: boolean): void };
  private batterIdle?: Phaser.Tweens.Tween;
  private walkInCycle?: ReturnType<typeof runCycle>;
  private pitcherSprite?: Phaser.GameObjects.Image;
  private scoreboard!: Scoreboard;
  private announce!: Phaser.GameObjects.Text;
  private announceBg!: Phaser.GameObjects.Rectangle;
  private baseMarks: Phaser.GameObjects.Polygon[] = [];
  private baseSideMarks: Phaser.GameObjects.Polygon[] = [];
  /** THIS game's box score (both seats, always tallied — unlike the season
   *  feed in seat.stats) — feeds the strip's AT BAT line and the Result
   *  screen's Player of the Game. */
  private box: Record<string, BoxLine> = {};
  /** The positioning pad's preset for the human's defence (solo CLASSIC);
   *  back to NORMAL every half. Read through fieldAlignment(). */
  private defAlign: Alignment = 'normal';

  // --- Two views (Backyard-style hard cut) ---
  /** HUD camera: world objects are hidden from it via pinUI's inverse — see
   *  the addedtoscene hook in create(). Neither camera ever pans or zooms:
   *  'close' just shows the behind-plate rig over the field. */
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private viewMode: 'close' | 'wide' = 'wide';
  /** The behind-home-plate pitch view (scenes/ui/BattingView.ts). */
  private rig!: BattingView;
  /** Raw screen pointer coords — the rig's cursor input (never unprojected). */
  private lastScreenPointer: Vec = { x: PLATE_VIEW.ZONE.CX, y: PLATE_VIEW.ZONE.CY };

  constructor() {
    super('Game');
  }

  init(data: GameInitData): void {
    this.rematch = data.seasonGame || data.practice || data.spectator || data.matchType === 'net'
      ? undefined : { ...data };
    // Without a lineup screen, draft order doubles as the batting order.
    // Keep deliberate lineups exactly as submitted.
    const waits = (id: string) => neverSwings(getCharacter(id));
    this.playerTeam = data.playerPlan || data.spectator
      ? data.playerTeam : openingOrder(data.playerTeam, waits);
    this.aiTeam = !data.aiPlan && (data.matchType === 'passplay' || data.matchType === 'net')
      ? openingOrder(data.aiTeam, waits) : data.aiTeam;
    this.demonstratedBat = false;
    this.releasedManually = false;
    this.demoPitch = undefined;
    this.batterIntro = false;
    this.activeLiveParams = undefined;
    this.playerPlan = data.playerPlan;
    this.aiPlan = data.aiPlan;
    // Team jerseys: arm the texture-variant resolver so EVERY sprite in this
    // scene (and Result) wears team colors. Schoolyard clears it again.
    clearTeamVariant();
    if (data.identity) setTeamVariant(data.playerTeam, teamSuffix(data.identity.color, data.identity.logo));
    if (data.rival) setTeamVariant(data.aiTeam, teamSuffix(data.rival.color, data.rival.logo));
    this.identity = data.identity;
    this.rival = data.rival;
    this.regulation = getSettings().innings;
    this.practice = data.practice ?? false;
    this.spectator = data.spectator ?? false;
    this.seasonGame = data.seasonGame ?? false;
    this.seasonFinal = this.seasonGame && (data.seasonFinal ?? false);
    this.matchType = data.matchType ?? 'solo';
    this.netRole = data.netRole;
    // Seat flags EVERY game (the seat objects persist across scene restarts):
    // pass-and-play makes the home seat a human batter too — both halves run
    // the human-batting family; the human-pitching family is never entered.
    // Net keeps SOLO routing on both devices (the host's remote human enters
    // at the CPU decision seams; the guest never routes flow at all) — the
    // guest's UI gates key off deviceSeat()/remoteActs(), not these flags.
    // Spectator (WATCH): seat 0 keeps the human-batting/pitching seam flags so
    // the normal flow families run, but the auto-driver (scheduleSpectatorSwing
    // + a standing run input, the kid-mode auto-throw on the mound) feeds those
    // seams the CPU's decisions — the human never touches the controls.
    const passplay = this.matchType === 'passplay';
    this.seats[0].humanBats = true;
    this.seats[0].humanPitches = !passplay;
    this.seats[0].recordsStats = true;
    this.seats[1].humanBats = passplay;
    this.seats[1].humanPitches = false;
    this.seats[1].recordsStats = passplay;
    this.seats[1].stats = [];
    this.statEvents = [];
    this.inning = 1;
    this.half = 'top';
    this.playerScore = 0;
    this.aiScore = 0;
    this.playerLineup = 0;
    this.aiLineup = 0;
    this.phase = 'resolving';
    this.pauseRequested = false;
    this.firstPitchOfGame = true;
    this.firstDefenseOfGame = true;
    this.baseMarks = [];
    this.baseSideMarks = [];
    this.runners = new Map();
    this.pitchIsWild = false;
    this.threw = false;
    this.autoThrowTimer = undefined;
    this.livePlay = undefined;
    this.pitchPlan = undefined;
    this.pitchTravelMs = PITCH_TRAVEL_MS;
    this.selectedPitch = undefined;
    this.pitchSelect = undefined;
    this.zoneGfx = undefined;
    this.pitchReview = undefined;
    this.armedSteal = undefined;
    this.cpuStealFrom = undefined;
    this.stealChips = [];
    this.fieldAssignment = [];
    this.charging = false;
    this.pendingThrow = undefined;
    this.pendingDive = false;
    this.pendingRun = false;
    this.pendingSend = undefined;
    this.pendingHold = undefined;
    this.pendingQueue = undefined;
    this.firstFieldPlay = true;
    this.firstRunPlay = true;
    this.viewMode = 'wide';
    this.box = {};
  }

  /**
   * The armed jersey variants must EXIST before create() draws a kid: poseKey
   * resolves to the team-suffixed key whether or not anyone baked it, and a
   * key nobody baked renders as Phaser's missing-texture box. Lineup bakes them
   * in the background, but a kid-mode net game never visits Lineup. Existing
   * keys are skipped, so this costs nothing wherever Lineup already ran (every
   * solo game — the loader queue stays empty and create() runs as before).
   */
  preload(): void {
    const bake = (ids: string[], identity?: TeamIdentity) => {
      if (!identity) return;
      queueTeamTextures(
        this,
        ids.map(getCharacter),
        { color: identity.color, logo: TEAM_LOGOS[identity.logo].icon },
        teamSuffix(identity.color, identity.logo)
      );
    };
    bake(this.playerTeam, this.identity);
    bake(this.aiTeam, this.rival);
  }

  create(): void {
    // Lineup plans (CLASSIC, from LineupScene) name the starters; without a
    // plan (kid mode / legacy) the best arm just takes the mound.
    this.aiPitcher = this.aiPlan ? getCharacter(this.aiPlan.pitcherId) : bestPitcher(this.aiTeam);
    this.playerPitcher = this.playerPlan
      ? getCharacter(this.playerPlan.pitcherId)
      : bestPitcher(this.playerTeam);
    // Spectator forces the forgiving KID feature set (auto-fielding self-plays
    // the defense) so the auto-driver only has to supply pitch/swing decisions.
    const settings = getSettings();
    this.mode = this.spectator ? 'kid' : getMode();
    // GAME SETUP helper toggles trim the classic feature set; they can only
    // disable (a no-op at the defaults), so the seeded goldlog stream is safe.
    const overrides: FeatureOverrides | undefined = this.spectator
      ? undefined
      : { errors: settings.errors, swingSpot: settings.swingSpot, pitchLocator: settings.pitchLocator };
    // ONE difficulty read for the whole scene — tee, fielding assist and the CPU
    // ramp all key off it. `getDifficulty()` rather than `settings.difficulty`
    // because only it reconciles the stored label against the authoritative
    // `recess_mode`; the raw read let a stale 'teeball' lob a tee-ball pitch
    // into a CLASSIC game while GAME SETUP showed MEDIUM. Spectator forces a kid
    // tier to match the kid feature set it forces above.
    const difficulty = this.spectator ? 'easy' : getDifficulty();
    this.tee = !this.spectator && isTee(difficulty);
    this.features = getFeatures(this.mode, overrides);
    // Net: frames already stream to the guest at 1× — a replay would
    // double-consume them, so the 📼 stays off on both devices.
    if (this.matchType === 'net') this.features = { ...this.features, replay: false };
    this.liveParams = resolveLiveParams(this.mode, overrides, difficulty);
    this.venue = getVenue();
    this.geo = getFieldGeometry(this.venue);
    // Ramp is read BEFORE this game is tallied (game 1 plays at level 0),
    // and only in CLASSIC — kid mode never sharpens. HARD difficulty seeds a
    // couple ramp levels up front. Pass-and-play is PvP: symmetric CPU
    // defenses, no ramp, and it doesn't feed the solo games-played tally.
    this.ramp =
      this.mode === 'main' && this.matchType === 'solo'
        ? difficultyBaseRamp(difficulty) + rampLevel(getGamesPlayed())
        : 0;
    if (this.matchType === 'solo' && !this.spectator) recordGamePlayed();
    // The booth introduces the matchup.
    if (this.identity && this.rival) {
      audio.say(`${teamName(this.identity)} versus ${teamName(this.rival)}!`, commentatorProfile('B'), 'queue');
    }
    // Batting practice / spectator: a big button up top is the way back to the
    // title (practice has no innings; WATCH lets you bail before the last out).
    // Deferred a tick — pinUI needs the UI camera, which is built later in
    // create().
    if (this.practice || this.spectator) {
      const label = this.spectator ? '👀 STOP' : '✅ DONE';
      this.time.delayedCall(0, () => {
        // HUD.EXIT, not a literal. It sat at (480, 92) on top of the announcer
        // band (41-103) at a higher depth, so it drew over every half-start
        // banner — see the lane's docstring in config.ts for how it got there.
        const done = pill(this, HUD.EXIT.X, HUD.EXIT.Y, label, {
          fill: COLORS.gold,
          fontSize: 20,
          minW: HUD.EXIT.W,
        });
        done.container.setDepth(95);
        this.pinUI(done.container);
        // hitFromBox, not a hand-written rect: `pill` sizes itself to MEASURED
        // text (`max(minW, label.width + 32)`), so the old fixed 130-wide
        // rectangle silently mismatched the art whenever the label ran wider —
        // '👀 STOP' against '✅ DONE', or either one on the font-blocked path.
        hitFromBox(done.container);
        done.container.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          this.scene.start('Schoolyard', { straightToDraft: false });
        });
      });
    }

    // The UI camera renders HUD chrome only and never zooms. Every object is
    // world by default: this hook hides it from the UI cam the moment it's
    // added (so bursts/floating text/trails spawned mid-play stay world-side);
    // pinUI() flips an object the other way. Registered BEFORE any add() call.
    this.uiCam = this.cameras.add(0, 0, GAME_WIDTH, GAME_HEIGHT);
    const routeToWorld = (go: Phaser.GameObjects.GameObject) => this.uiCam.ignore(go);
    this.events.on('addedtoscene', routeToWorld);
    this.events.once('shutdown', () => this.events.off('addedtoscene', routeToWorld));

    this.cameras.main.fadeIn(250, 0x5b, 0xbf, 0x5a);
    this.uiCam.fadeIn(250, 0x5b, 0xbf, 0x5a);

    this.playerJuice = newJuice();
    this.cpuJuice = newJuice();
    this.armedPower = false;

    this.drawField();
    this.rig = new BattingView(this, this.venue.look);
    this.liveView = new LivePlayView(this, {
      pitcherSprite: () => this.pitcherSprite,
      pin: (o) => this.pinUI(o),
      look: this.venue.look,
      wakeSkyline: this.wakeSkyline,
    });
    this.drawHud();
    // Keep one measured chip throughout play. Changing phase or aim must
    // never allocate new Text objects in the middle of a simulation tick.
    this.coachY = undefined;
    this.coach = pill(this, GAME_WIDTH / 2, 146, '', { minW: 240, maxW: 510, fontSize: 22, fill: COLORS.cream });
    this.pinUI(this.coach.container.setDepth(94).setVisible(false));
    this.demoHand = this.pinUI(this.add.text(0, 0, '👆', { fontSize: '32px' })
      .setOrigin(0.5, 0).setDepth(94).setVisible(false));
    // Read the same post-step state LivePlayView just painted.
    this.events.on('postupdate', this.updateCoach, this);
    this.events.once('shutdown', () => this.events.off('postupdate', this.updateCoach, this));
    if (this.features.juice) this.drawJuiceMeter();
    this.bindSwingInput();
    // Top-right corner rail (config.HUD.CORNER), clear of the card stacks.
    this.pinUI(makeMuteButton(this, HUD.CORNER.MUTE_X, HUD.CORNER.Y));
    this.addPauseButton();
    // The overlay's PLAY button resumes us; re-arm the pause guard.
    const onResume = () => {
      this.pauseRequested = false;
      // Clock.now still holds the last active frame. Exclude time spent
      // reading Help from the pitch, just as Phaser pauses its tweens.
      if (this.phase === 'pitching') {
        const pausedMs = this.game.loop.now - this.time.now;
        if (this.demoPitch === this.pitchStart) this.demoPitch += pausedMs;
        this.pitchStart += pausedMs;
      }
      // Net: WE paused, WE resumed — mirror it (with a snapshot from the host).
      if (this.matchType === 'net' && this.netPausedBy === 'me') {
        this.netPausedBy = undefined;
        activeSession()?.send({ t: 'resume', hud: this.hudSnap() });
      }
    };
    this.events.on(Phaser.Scenes.Events.RESUME, onResume);
    this.events.once('shutdown', () => this.events.off(Phaser.Scenes.Events.RESUME, onResume));

    const mq0 = project(MOUND);
    this.pitcherSprite = this.add.image(mq0.x, mq0.y, poseKey(this.aiPitcher.id, 'stand')).setOrigin(0.5, 1);
    this.pitcherSprite.setScale((KID_SIZE.PITCHER_H * depthScale(MOUND)) / this.pitcherSprite.height);
    idleBob(this, this.pitcherSprite, { amp: 4, dur: 1100 }); // gentle breathing (y); wind-up uses angle
    this.setMoundPitcher(this.aiPitcher);

    // Two-device play: remote messages route into the flow; unsubscribe on
    // shutdown or the dead scene's handler fires on the next game's traffic.
    if (this.matchType === 'net') {
      const un = activeSession()?.onMessage((m) => this.handleNetMsg(m));
      // Status runs on wall-clock session events — it fires even while the
      // scene is frozen under the Pause overlay (that's the point).
      const unStatus = activeSession()?.onStatus((s) => this.onNetStatus(s));
      this.events.once('shutdown', () => {
        un?.();
        unStatus?.();
      });
      this.netLost = false;
      this.netPausedBy = undefined;
      if (!activeSession()) this.netLost = true; // friend gone before the anthem
    }

    this.startHalf();
  }

  // --- Camera choreography -------------------------------------------------

  /**
   * Move a display object (and any container children) onto the UI camera:
   * the main camera stops rendering it, so the gameplay zoom never touches
   * it. Children are routed too — the hit-tester checks them individually.
   */
  private pinUI<T extends Phaser.GameObjects.GameObject>(go: T): T {
    const route = (o: Phaser.GameObjects.GameObject) => {
      o.cameraFilter &= ~this.uiCam.id;
      this.cameras.main.ignore(o);
      const kids = (o as Phaser.GameObjects.Container).list;
      if (kids) kids.forEach(route);
    };
    route(go);
    return go;
  }

  /**
   * 'close' = the behind-home-plate pitch view (the rig: your batter seen
   * from behind, pitcher facing you, ball flying at the camera). 'wide' =
   * the 3/4 field for live plays and baserunning. A hard Backyard-style cut
   * with a white-flash punch — the camera itself never pans or zooms.
   *
   * NOTE: rig actors must refresh on EVERY 'close' call, not just on view
   * changes — the view stays close across batters (strikeout -> next kid).
   */
  private setView(view: 'close' | 'wide'): void {
    if (view === 'close') {
      // The rig's batter is whoever the batting seat's flow family put in the
      // box: the human-batting family owns `batter`, the CPU family `cpuBatter`.
      const humanBatting = this.battingSeat().humanBats;
      const catcher = this.fieldAssignment.find((a) => a.position === 'C');
      this.rig.show({
        batterId: (humanBatting ? this.batter : this.cpuBatter).id,
        pitcherId: this.moundCharId,
        catcherId: catcher?.charId ?? this.moundCharId,
        fielders: this.fieldAssignment.filter((a) => a.position !== 'P' && a.position !== 'C'),
        alignment: this.fieldAlignment(),
      });
    } else {
      this.rig.hide();
      this.clearRestingBall(); // a rig-space prop must never float over the field
    }
    this.scoreboard?.setCompact(view === 'wide');
    if (this.viewMode !== view) {
      this.viewMode = view;
      this.cameras.main.flash(PLATE_VIEW.CUT_FLASH_MS, 255, 255, 255);
    }
  }

  // --- Field & HUD ---------------------------------------------------------
  private wakeSkyline!: (hitX: number) => void;

  private drawField(): void {
    const W = GAME_WIDTH;
    const look = this.venue.look;

    // --- Where the fence sits ON SCREEN ------------------------------------
    // The camera has a zoom now, so `wallY` has to answer in screen space and
    // the sky/skyline have to FOLLOW it. They used to be pinned to a literal
    // HORIZON = 210 that duplicated FENCE_Y, which would have detached the
    // moment the fence moved.
    //
    // The x round-trip matters: a screen column is a different LOGICAL column
    // (the field pinches toward the fence), and the arc is sampled by logical
    // x. Depth is read at the fence plane, where it barely varies.
    const fencePlaneY = project({ x: 0, y: FENCE_Y }).y;
    const wallY = (sx: number) => {
      const lx = unproject({ x: sx, y: fencePlaneY }).x;
      return project({ x: lx, y: fenceYAtX(this.geo, lx) }).y;
    };
    /** The fence's highest point on screen — the bottom of the clear sky band. */
    const skyBase = Math.min(wallY(0), wallY(W / 2), wallY(W));
    /** Skyline anchor: offsets are relative to the fence line, as they read. */
    const skyY = (off: number) => skyBase + off;

    // Base ground fill (prevents any gaps behind everything else).
    this.add.rectangle(W / 2, GAME_HEIGHT / 2, W, GAME_HEIGHT, look.grass);

    // --- Sky: a band that follows the fence ARC down to just inside the
    // fence structure, so no grass shows above the wall where the arc dips. ---
    const sky = this.add.graphics();
    sky.fillGradientStyle(0x8fd0ff, 0x8fd0ff, 0xd4efff, 0xd4efff, 1);
    // Gradients on triangulated polygons repeat at every triangle. Finish
    // the gradient above the highest fence point and extend a flat band.
    const band = skyBase - 32;
    sky.fillRect(0, 0, W, band);
    sky.fillStyle(0xd4efff);
    const skyPts: Phaser.Geom.Point[] = [new Phaser.Geom.Point(0, band), new Phaser.Geom.Point(W, band)];
    for (let x = W; x >= 0; x -= 32) skyPts.push(new Phaser.Geom.Point(x, wallY(x) - 30));
    sky.fillPoints(skyPts, true);
    // Sun + soft glow, top-LEFT — the whole game is lit from the upper-left
    // (character cel-shade sits on the right side), so the sun must agree.
    const sunY = Math.round(skyBase * 0.42);
    this.add.circle(96, sunY, 46, 0xfff2b0, 0.5);
    this.add.circle(96, sunY, 30, 0xffe066, 1);
    // A couple of clouds.
    this.cloud(320, Math.round(skyBase * 0.48));
    this.cloud(660, Math.round(skyBase * 0.34));

    // --- Outfield fence: a band that follows the venue's fence ARC (rounded,
    // deepest toward center — plus the sandlot's slant), sampled across the
    // screen so a short porch still reads at a glance ---
    // A band between wallY+topOff and wallY+botOff as one closed sampled strip.
    const wallStrip = (g: Phaser.GameObjects.Graphics, topOff: number, botOff: number) => {
      const pts: Phaser.Geom.Point[] = [];
      const STEP = 32;
      for (let x = 0; x <= W; x += STEP) pts.push(new Phaser.Geom.Point(x, wallY(x) + topOff));
      for (let x = W; x >= 0; x -= STEP) pts.push(new Phaser.Geom.Point(x, wallY(x) + botOff));
      g.fillPoints(pts, true);
    };
    // Haze-tinted treetops peeking over the cap: two size tiers for a cheap
    // parallax read. Drawn BEFORE the fence so the wall overlaps their trunks.
    if (look.treeline && look.stands) {
      const trees = this.add.graphics();
      for (let x = 12; x < W; x += 68) {
        const big = ((x / 68) | 0) % 2 === 0;
        const y = wallY(x) - 34 - (big ? 10 : 2) - ((x * 7) % 9);
        trees.fillStyle(big ? 0x4f9d5e : 0x6fb589, big ? 0.75 : 0.6);
        trees.fillCircle(x, y, big ? 20 : 13);
        trees.fillCircle(x + (big ? 14 : 9), y + 5, big ? 14 : 9);
      }
    }
    // Separate ink layer: only the scenery redraws when a ball lands.
    const skyline = this.add.graphics();
    const cap = (x: number) => wallY(x) - (look.fenceStyle === 'planks' ? 38 : 26);
    const paint = (hitX = 0, beat = 0) => {
      paintBallpark(skyline.clear(), look, 0, W, cap, skyBase - 40, hitX, beat);
    };
    paint();
    let response: Phaser.Tweens.Tween | undefined;
    this.wakeSkyline = (hitX) => {
      response?.stop();
      response = this.tweens.addCounter({
        from: 0, to: 1, yoyo: true, duration: 320, ease: 'Sine.easeOut',
        onUpdate: (t) => paint(hitX, t.getValue() ?? 0),
        onComplete: () => paint(),
      });
    };

    const fence = this.add.graphics();
    // A short arc-following quad column between two wall offsets — the unit
    // both plank boards and wall panels are built from.
    const wallCol = (x0: number, x1: number, topOff: number, botOff: number) => {
      fence.fillPoints(
        [
          new Phaser.Geom.Point(x0, wallY(x0) + topOff),
          new Phaser.Geom.Point(x1, wallY(x1) + topOff),
          new Phaser.Geom.Point(x1, wallY(x1) + botOff),
          new Phaser.Geom.Point(x0, wallY(x0) + botOff),
        ],
        true
      );
    };
    // A rail/pipe stroked along the arc at a fixed offset above the wall base.
    const wallRail = (off: number) => {
      for (let x = 0; x < W; x += 32) fence.lineBetween(x, wallY(x) + off, x + 32, wallY(Math.min(x + 32, W)) + off);
    };
    if (look.fenceStyle === 'planks') {
      // Neighbor's wood fence: per-board tint variation, carpentry rails,
      // and posts poking above the cap — taller than the old flat band.
      const PLANK = 20;
      for (let x0 = 0; x0 < W; x0 += PLANK) {
        const t = hash01(x0 / PLANK, 7);
        fence.fillStyle(t > 0.62 ? lightenInt(look.fence, 0.09) : t < 0.3 ? shadeInt(look.fence, 0.12) : look.fence, 1);
        wallCol(x0, Math.min(x0 + PLANK, W), -36, 0);
      }
      fence.fillStyle(look.fenceTrim, 1);
      wallStrip(fence, -41, -36);
      fence.lineStyle(2, shadeInt(look.fence, 0.35), 0.5);
      for (let x = PLANK; x < W; x += PLANK) fence.lineBetween(x, wallY(x) - 36, x, wallY(x));
      fence.lineStyle(3, shadeInt(look.fence, 0.3), 0.8);
      wallRail(-27);
      wallRail(-11);
      fence.fillStyle(shadeInt(look.fence, 0.35), 1);
      for (let x = 50; x < W; x += 100) fence.fillRect(x - 4, wallY(x) - 47, 8, 47);
    } else if (look.fenceStyle === 'chainlink') {
      // Playground chain-link: a low windscreen base, see-through diamonds
      // rising to a top-rail pipe, and full-height posts.
      fence.fillStyle(look.fence, 1);
      wallStrip(fence, -26, 0);
      fence.lineStyle(1.5, 0xcfd6db, 0.5);
      for (let x = 0; x < W; x += 16) {
        const yl = wallY(x);
        const yr = wallY(x + 13);
        fence.lineBetween(x, yl - 52, x + 13, yr);
        fence.lineBetween(x + 13, yr - 52, x, yl);
      }
      fence.lineStyle(3, lightenInt(look.fence, 0.35), 0.9);
      wallRail(-52);
      fence.fillStyle(shadeInt(look.fence, 0.25), 1);
      for (let x = 40; x < W; x += 120) fence.fillRect(x - 3, wallY(x) - 54, 6, 54);
    } else {
      // Park wall: painted panels with per-section tint variation, the trim
      // cap, and a chain-link screen rising above it so the crowd reads as
      // sitting safely behind the outfield wall.
      fence.fillStyle(look.fence, 1);
      wallStrip(fence, -26, 0);
      for (let col = 0; col * 120 < W; col++) {
        const t = hash01(col, 11);
        if (t > 0.4 && t < 0.7) continue;
        fence.fillStyle(t >= 0.7 ? lightenInt(look.fence, 0.12) : shadeInt(look.fence, 0.14), 0.35);
        wallCol(col * 120, Math.min(col * 120 + 120, W), -26, 0);
      }
      fence.fillStyle(look.fenceTrim, 1);
      wallStrip(fence, -32, -26);
      fence.lineStyle(1.5, 0xcfd6db, 0.45);
      for (let x = 0; x < W; x += 14) {
        fence.lineBetween(x, wallY(x) - 54, x + 12, wallY(x + 12) - 32);
        fence.lineBetween(x + 12, wallY(x + 12) - 54, x, wallY(x) - 32);
      }
      fence.lineStyle(3, 0xdfe6ea, 0.7);
      wallRail(-54);
      fence.fillStyle(shadeInt(look.fence, 0.25), 1);
      for (let x = 40; x < W; x += 120) {
        fence.fillRect(x - 3, wallY(x) - 56, 6, 56);
        fence.fillRect(x - 5, wallY(x) - 58, 10, 4); // post cap
      }
    }
    // A dirt warning track hugging the arc, big-league style — drawn UNDER
    // the contact shadow so the wall still reads as standing on it.
    if (look.warningTrack) {
      fence.fillStyle(shadeInt(look.dirt, 0.08), 0.85);
      wallStrip(fence, 0, 18);
      speckleStrip(fence, wallY, 0, W, 3, 16, [shadeInt(look.dirt, 0.25), lightenInt(look.dirt, 0.3)], 90, 0.4, 3);
      fence.lineStyle(2, shadeInt(look.dirt, 0.35), 0.7);
      wallRail(18);
    }
    // The fence casts a soft shadow onto the ground in front of it — the
    // contact shadow is what makes it read as a standing wall, not a stripe.
    fence.fillStyle(0x1b2833, 0.18);
    wallStrip(fence, 0, 9);
    if (look.fenceStyle === 'wall' && look.skyline === 'stands') {
      // Park bunting triangles hanging off the cap.
      const bunt = [0xeb5a52, 0xffffff, 0x3f86e0];
      for (let x = 20; x < W; x += 60) {
        const pennant = this.add.graphics({ x, y: skyY(-17) }).setAlpha(0.9);
        pennant.fillStyle(bunt[Math.floor(x / 60) % bunt.length], 1);
        pennant.fillTriangle(-20, 0, 20, 0, 0, 22);
      }
    }

    // --- Ground texture (look.mowPattern) ---
    if (look.mowPattern === 'stripes' || look.mowPattern === 'checker') {
      // Mow stripes as PROJECTED trapezoids — they converge toward the fence
      // with the 3/4 camera, which is what makes the ground read as a plane
      // receding in depth instead of a painted backdrop.
      const stripes = this.add.graphics();
      stripes.fillStyle(look.grassDark, 0.35);
      for (let x = 0; x < W; x += 96) {
        if (((x / 96) & 1) !== 0) continue;
        const tl = project({ x, y: FENCE_Y });
        const tr = project({ x: x + 96, y: FENCE_Y });
        stripes.fillPoints(
          [
            new Phaser.Geom.Point(tl.x, tl.y),
            new Phaser.Geom.Point(tr.x, tr.y),
            new Phaser.Geom.Point(x + 96, GAME_HEIGHT),
            new Phaser.Geom.Point(x, GAME_HEIGHT),
          ],
          true
        );
      }
      if (look.mowPattern === 'checker') {
        // Cross bands: horizontal rows widening toward the camera, so the
        // cross-hatch with the verticals reads as a checkerboard mow.
        stripes.fillStyle(look.grassDark, 0.14);
        for (let y = skyBase + 22, h = 18; y < GAME_HEIGHT; y += h * 2.4, h *= 1.35) {
          stripes.fillRect(0, y, W, h);
        }
      }
    } else if (look.mowPattern === 'court') {
      // Faded expansion seams + painted playground markings.
      const seams = this.add.graphics();
      seams.lineStyle(2, look.grassDark, 0.7);
      for (let x = 120; x < W; x += 240) seams.lineBetween(x, skyBase, x, GAME_HEIGHT);
      seams.lineBetween(0, project({ x: 0, y: 470 }).y, W, project({ x: W, y: 470 }).y);
      const sq = project(SECOND);
      this.add.circle(sq.x, sq.y, 45 * groundScale(SECOND)).setStrokeStyle(4, 0xf2e6c9, 0.5);
      // A basketball three-point arc sweeping through deep foul ground...
      const cq = project({ x: HOME.x, y: HOME.y + 40 });
      const cz = groundScale({ x: HOME.x, y: HOME.y + 40 });
      const court = this.add.graphics();
      court.lineStyle(4, 0xf2e6c9, 0.35);
      court.beginPath();
      court.arc(cq.x, cq.y, 190 * cz, Math.PI * 1.15, Math.PI * 1.85);
      court.strokePath();
      // ...and a hopscotch grid chalked in the left foul corner.
      court.lineStyle(3, 0xf2e6c9, 0.4);
      const hop = (lx: number, ly: number, w: number, h: number) => {
        const q = project({ x: lx, y: ly });
        const z = groundScale({ x: lx, y: ly });
        court.strokeRect(q.x, q.y, w * z, h * z);
      };
      for (let i = 0; i < 4; i++) hop(56, 480 + i * 30, 34, 30);
      hop(22, 510, 34, 30);
      hop(90, 510, 34, 30);
    } else {
      // Backyard grass: scruffy tufts.
      const tufts = this.add.graphics();
      tufts.lineStyle(2, look.grassDark, 0.8);
      for (let i = 0; i < 70; i++) {
        const x = (i * 137) % W;
        const y = skyBase + 20 + ((i * 89) % (GAME_HEIGHT - skyBase - 40));
        tufts.lineBetween(x, y, x - 4, y - 7);
        tufts.lineBetween(x, y, x + 4, y - 7);
      }
    }

    // --- Atmospheric haze: distant things are lighter and cooler. A soft
    // sky-tinted band over the fence + deep outfield pushes the far edge of
    // the world back in space. ---
    const hazeTop = Math.min(wallY(0), wallY(W / 2), wallY(W)) - 32;
    const hazeBot = Math.max(wallY(0), wallY(W / 2), wallY(W)) + 110;
    const haze = this.add.graphics();
    haze.fillGradientStyle(0xdfefff, 0xdfefff, 0xdfefff, 0xdfefff, 0.22, 0.22, 0, 0);
    haze.fillRect(0, hazeTop, W, hazeBot - hazeTop);

    // --- Infield dirt diamond ---
    // NOTE: Phaser polygon points must be 0-based (no negatives) — negative
    // coords get double-shifted by the display origin and land off-field.
    const cx = (FIRST.x + THIRD.x) / 2;
    const cy = (SECOND.y + HOME.y) / 2;
    const toPts = (pts: Vec[]) => pts.map((p) => { const q = project(p); return new Phaser.Geom.Point(q.x, q.y); });
    const dirt = this.add.graphics();
    dirt.fillStyle(look.dirt, 1);
    dirt.lineStyle(3, look.asphalt ? look.grassDark : 0xb87a3f, 1);
    const outerDiamond: Vec[] = [
      { x: cx, y: SECOND.y - 24 },
      { x: FIRST.x + 24, y: cy },
      { x: cx, y: HOME.y + 24 },
      { x: THIRD.x - 24, y: cy },
    ];
    const diamondPts = toPts(outerDiamond);
    dirt.fillPoints(diamondPts, true);
    dirt.strokePoints(diamondPts, true, true);
    // Ground tilt: far half of the diamond darker, near half catching light.
    dirt.fillStyle(shadeInt(look.dirt, 0.35), 0.16);
    dirt.fillPoints([diamondPts[0], diamondPts[1], diamondPts[3]], true);
    dirt.fillStyle(lightenInt(look.dirt, 0.5), 0.14);
    dirt.fillPoints([diamondPts[3], diamondPts[2], diamondPts[1]], true);
    // Mottled dirt: flat fills read as plastic, speckle reads as ground.
    // (Asphalt keeps its flat paint — just sparse wear scuffs.)
    if (look.asphalt) {
      speckleQuad(dirt, [diamondPts[0], diamondPts[1], diamondPts[2], diamondPts[3]], [0x000000], 40, 0.06, 2);
    } else {
      const mottle = [shadeInt(look.dirt, 0.25), lightenInt(look.dirt, 0.3)];
      speckleQuad(dirt, [diamondPts[0], diamondPts[1], diamondPts[2], diamondPts[3]], mottle, 140, 0.3, 1);
    }
    // Ground "cutout" in the middle of the infield — enlarged so the dirt
    // reads as a BB-style basepath RING around a grass infield, not a slab.
    // Inner corners are lerped toward the diamond center in LOGICAL space
    // before projecting, so the band width stays true near AND far.
    const RING = 0.27; // fraction of each corner's reach left as dirt (~28px band)
    const innerPts = toPts(
      outerDiamond.map((p) => ({ x: p.x + (cx - p.x) * RING, y: p.y + (cy - p.y) * RING }))
    );
    const cut = this.add.graphics();
    cut.fillStyle(look.grass, 1);
    cut.fillPoints(innerPts, true);
    cut.lineStyle(2, shadeInt(look.grass, 0.15), 0.8); // mow edge
    cut.strokePoints(innerPts, true, true);

    // --- Worn dirt circles biting into the grass at each bag + around home ---
    if (!look.asphalt) {
      const mottle = [shadeInt(look.dirt, 0.25), lightenInt(look.dirt, 0.3)];
      const circles = this.add.graphics();
      [FIRST, SECOND, THIRD].forEach((p, i) => {
        const q = project(p);
        // Ground, so it shrinks with the field; 0.78 keeps the size these
        // circles had against the diamond under the flat camera.
        const ds = groundScale(p) * 0.78;
        circles.fillStyle(look.dirt, 1);
        circles.fillEllipse(q.x, q.y + 2, 64 * ds, 30 * ds);
        circles.lineStyle(2, shadeInt(look.dirt, 0.2), 0.7);
        circles.strokeEllipse(q.x, q.y + 2, 64 * ds, 30 * ds);
        speckleEllipse(circles, q.x, q.y + 2, 28 * ds, 12 * ds, mottle, 14, 0.35, i * 17);
      });
      const hq = project(HOME);
      const hds = groundScale(HOME);
      circles.fillStyle(look.dirt, 1);
      circles.fillEllipse(hq.x, hq.y + 4 * hds, 116 * hds, 54 * hds);
      circles.lineStyle(2, shadeInt(look.dirt, 0.2), 0.7);
      circles.strokeEllipse(hq.x, hq.y + 4 * hds, 116 * hds, 54 * hds);
      speckleEllipse(circles, hq.x, hq.y + 4 * hds, 50 * hds, 22 * hds, mottle, 26, 0.35, 9);
    }

    // --- Base paths ---
    const paths = this.add.graphics();
    if (look.asphalt) {
      // On the blacktop the paths are court PAINT, not worn dirt.
      paths.lineStyle(5, 0xe9d9bf, 0.6);
      paths.strokePoints(
        [HOME, FIRST, SECOND, THIRD, HOME].map((p) => { const q = project(p); return new Phaser.Math.Vector2(q.x, q.y); }),
        true
      );
    } else {
      // Worn dirt bands down each leg: quads built ±11px around the leg in
      // logical space, then projected — cleats wear the middle light.
      const legs: Array<[Vec, Vec]> = [[HOME, FIRST], [FIRST, SECOND], [SECOND, THIRD], [THIRD, HOME]];
      legs.forEach(([p, q], li) => {
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        const nx = (-(q.y - p.y) / len) * 11;
        const ny = ((q.x - p.x) / len) * 11;
        const quad = [
          { x: p.x + nx, y: p.y + ny },
          { x: q.x + nx, y: q.y + ny },
          { x: q.x - nx, y: q.y - ny },
          { x: p.x - nx, y: p.y - ny },
        ].map((v) => project(v));
        paths.fillStyle(lightenInt(look.dirt, 0.18), 0.5);
        paths.fillPoints(quad.map((v) => new Phaser.Geom.Point(v.x, v.y)), true);
        speckleQuad(paths, [quad[0], quad[1], quad[2], quad[3]], [shadeInt(look.dirt, 0.25), lightenInt(look.dirt, 0.35)], 20, 0.4, li * 13);
      });
    }

    // --- Foul lines (home out to where they meet THIS venue's fence) ---
    // Chalk, not vector: dashed with hand-limed width/alpha variation. Drawn
    // AFTER the paths so the first/third-base chalk rides ON the worn dirt.
    const leftPole = project(fencePointAt(this.geo, 0));
    const rightPole = project(fencePointAt(this.geo, 1));
    const lines = this.add.graphics();
    const homeQ = project(HOME);
    chalkLine(lines, homeQ.x, homeQ.y, rightPole.x, rightPole.y, 4, 0.9, 1);
    chalkLine(lines, homeQ.x, homeQ.y, leftPole.x, leftPole.y, 4, 0.9, 2);

    // --- Pitcher's mound + rubber (a lit dome, not a flat disc) ---
    // PROJECTED. This block drew at raw MOUND coords for months and got away
    // with it only because MOUND.x === the vanishing axis, so the x-pinch was
    // a no-op there; the moment the camera gained a y term it would have left
    // the mound behind on the old ground plane.
    const mq = project(MOUND);
    const mds = groundScale(MOUND);
    const my = (dy: number) => mq.y + dy * mds;
    this.add.ellipse(mq.x + 6 * mds, my(8), 96 * mds, 54 * mds, 0x1b2833, 0.14); // cast shadow, down-right
    this.add.ellipse(mq.x, my(4), 92 * mds, 60 * mds, look.dirt).setStrokeStyle(3, look.asphalt ? look.grassDark : 0xb87a3f);
    this.add.ellipse(mq.x, my(12), 78 * mds, 34 * mds, shadeInt(look.dirt, 0.3), 0.3); // shaded near slope
    this.add.ellipse(mq.x - 8 * mds, my(-4), 54 * mds, 24 * mds, lightenInt(look.dirt, 0.4), 0.45); // lit crown, upper-left
    if (!look.asphalt) {
      const moundTex = this.add.graphics();
      speckleEllipse(moundTex, mq.x, my(2), 38 * mds, 20 * mds, [shadeInt(look.dirt, 0.25), lightenInt(look.dirt, 0.35)], 24, 0.4, 5);
    }
    this.add.rectangle(mq.x, mq.y, 26 * mds, 8 * mds, COLORS.white).setStrokeStyle(2, 0x9a9a9a);

    // --- Home plate (pentagon) ---
    const hz = groundScale(HOME);
    this.add
      .polygon(homeQ.x, homeQ.y + 6 * hz, [0, 0, 26, 0, 26, 12, 13, 22, 0, 12], COLORS.white)
      .setStrokeStyle(3, COLORS.ink)
      .setScale(hz)
      .setOrigin(0.5);
    // Batter's boxes: worn chalk instead of crisp vector strokes.
    const box = this.add.graphics();
    chalkRect(box, homeQ.x - 58 * hz, homeQ.y - 20 * hz, 26 * hz, 52 * hz, 3, 0.75, 4);
    chalkRect(box, homeQ.x + 32 * hz, homeQ.y - 20 * hz, 26 * hz, 52 * hz, 3, 0.75, 8);

    // --- Base plates: 3D pillows (cast shadow + side face + top), the top
    // AND side lit gold when occupied ---
    [FIRST, SECOND, THIRD].forEach((p, i) => {
      const q = project(p);
      this.add.ellipse(q.x + 3, q.y + 7, 34, 11, 0x1b2833, 0.18); // cast shadow, down-right
      // The side face: the same flattened diamond dropped 4px, shaded — it
      // gives the bag thickness. (Points 0-based — see the polygon gotcha.)
      const side = this.add
        .polygon(q.x, q.y + 4, [14, 0, 28, 9, 14, 18, 0, 9], 0xd8dde6)
        .setStrokeStyle(3, COLORS.ink)
        .setOrigin(0.5);
      this.baseSideMarks[i] = side;
      // The top: a flattened diamond, so the bag lies ON the ground plane
      // instead of standing up like a sign.
      const plate = this.add
        .polygon(q.x, q.y, [14, 0, 28, 9, 14, 18, 0, 9], COLORS.white)
        .setStrokeStyle(3, COLORS.ink)
        .setOrigin(0.5);
      this.baseMarks[i] = plate;
    });

    // --- Venue obstacles (the sandlot oak) — the sim knows they're there ---
    for (const o of this.venue.obstacles) {
      if (o.kind !== 'tree') continue;
      const q = project({ x: o.x, y: o.y });
      // The tree's footprint IS the sim's collision circle, so it is sized as
      // ground — a ball bonks where the canopy is drawn.
      const r = o.r * groundScale({ x: o.x, y: o.y });
      this.add.rectangle(q.x, q.y + r - 6, 14, 26, 0x6d4426).setStrokeStyle(3, 0x4e3019).setDepth(23);
      this.add.circle(q.x - r * 0.45, q.y - r * 0.2, r * 0.62, 0x3f7d3a).setDepth(23);
      this.add.circle(q.x + r * 0.45, q.y - r * 0.2, r * 0.62, 0x478940).setDepth(23);
      this.add.circle(q.x, q.y - r * 0.55, r * 0.7, 0x529a49).setDepth(23);
      if (o.fruit) {
        // A few apples in the canopy — the orchard reads at a glance.
        for (const [fx, fy] of [[-0.5, -0.1], [0.35, -0.45], [0.55, 0.05], [-0.1, -0.75]]) {
          this.add.circle(q.x + r * fx, q.y + r * fy, Math.max(2.5, r * 0.13), 0xd8352a).setDepth(23);
        }
      }
      groundShadow(this, 0, 0, r * 1.4).setPosition(q.x, q.y + r).setDepth(22);
    }
  }

  /** A simple two-lobe cloud. */
  private cloud(x: number, y: number): void {
    this.add.circle(x, y, 20, 0xffffff);
    this.add.circle(x + 24, y + 4, 26, 0xffffff);
    this.add.circle(x + 52, y, 18, 0xffffff);
    this.add.ellipse(x + 26, y + 14, 80, 24, 0xffffff);
  }

  private drawHud(): void {
    // The bottom scoreboard strip: team rows / at-bat block / inning / mini-
    // diamond, all pinned. Team logos + names + colors label the rows when
    // identities exist (solo CLASSIC has both; kid mode falls back to YOU/CPU).
    const idA = this.seats[0].identity;
    const idB = this.seats[1].identity;
    const seatLabel = (id: TeamIdentity) => ({
      label: TEAM_LOGOS[id.logo].icon,
      name: teamName(id).replace(/^THE /, ''),
      color: UNIFORM_COLORS[id.color].jersey,
    });
    this.scoreboard = createScoreboard(
      this,
      (o) => this.pinUI(o),
      idA && idB ? { away: seatLabel(idA), home: seatLabel(idB) } : undefined,
      { mound: this.features.pitchSelection }
    );

    // Announcer lives in its own band along the top so it never sits on a sprite.
    this.announceBg = this.pinUI(
      this.add
        .rectangle(GAME_WIDTH / 2, HUD.ANNOUNCER.CY, HUD.ANNOUNCER.W, HUD.ANNOUNCER.H, COLORS.ink, 0.55)
        .setOrigin(0.5)
        .setDepth(90)
        .setAlpha(0)
    );
    this.announce = this.pinUI(
      this.add
        .text(GAME_WIDTH / 2, HUD.ANNOUNCER.CY, '', {
          fontFamily: FONT,
          fontSize: '38px',
          color: '#ffffff',
          fontStyle: 'bold',
          align: 'center',
        })
        .setOrigin(0.5)
        .setStroke('#14202e', 7)
        .setDepth(91)
    );

    this.refreshHud();
  }

  private refreshHud(): void {
    this.scoreboard.refresh({
      playerScore: this.playerScore,
      aiScore: this.aiScore,
      inning: this.inning,
      innings: this.regulation,
      half: this.half,
      bonus: this.inning > this.regulation,
      balls: this.halfState ? this.halfState.count.balls : 0,
      strikes: this.halfState ? this.halfState.count.strikes : 0,
      outs: this.halfState ? this.halfState.outs : 0,
      bases: [
        !!this.halfState?.bases[0],
        !!this.halfState?.bases[1],
        !!this.halfState?.bases[2],
      ],
      mound: moundLine(this.box[this.fieldingSeat().pitcher?.id ?? '']),
    });
    for (let i = 0; i < 3; i++) {
      const lit = this.halfState?.bases[i];
      this.baseMarks[i]?.setFillStyle(lit ? COLORS.gold : COLORS.white);
      this.baseSideMarks[i]?.setFillStyle(lit ? shadeInt(COLORS.gold, 0.25) : 0xd8dde6);
    }
  }

  /** Fold box-score events into THIS game's box (both seats, every mode —
   *  unlike the gated season feed). Pure bookkeeping: no rng, no objects. */
  private tallyBox(...ev: BoxEvent[]): void {
    this.box = foldBox(this.box, ev);
  }

  /**
   * One pitch that settled at the plate (no live play): count it for the
   * pitcher and, when it ended the plate appearance, record how — with its
   * RBI and every run it pushed home. Call BEFORE the runner map is rebuilt:
   * `movements` index the pre-pitch bases.
   */
  private boxPitch(batterId: string, result: AtBatResult, applied: ApplyResult): void {
    const pitcher = this.fieldingSeat().pitcher?.id;
    const ev: BoxEvent[] = [];
    if (pitcher) ev.push({ t: 'pitch', pitcher });
    if (applied.batterDone) {
      const pa: PaResult =
        result.kind === 'ball'
          ? { kind: 'walk' }
          : result.kind === 'hit'
            ? { kind: 'hit', bases: Math.max(1, Math.min(4, result.bases)) as 1 | 2 | 3 | 4 }
            : result.kind === 'strike'
              ? { kind: 'k' }
              : { kind: 'out' };
      ev.push({ t: 'pa', kid: batterId, pitcher, result: pa, rbi: applied.runsScored });
      for (const m of applied.movements) {
        if (m.toBase < 4) continue;
        const id = m.fromBase === 0 ? batterId : (this.runners.get(m.fromBase)?.getData('id') as string | undefined);
        if (id) ev.push({ t: 'run', kid: id });
      }
    }
    this.tallyBox(...ev);
  }

  /** The strip's stat line for a kid: '' until they've batted. */
  private gameLineFor(id: string): string {
    return todayLine(this.box[id]);
  }

  // --- Juice meter (main mode) ---------------------------------------------

  /** ⚡ bar in the top-left corner — the player's juice at a glance. */
  private drawJuiceMeter(): void {
    const { ICON_X, ICON_Y } = HUD.JUICE;
    this.pinUI(
      this.add
        .text(ICON_X, ICON_Y, '⚡ JUICE', {
          fontFamily: FONT, fontSize: '16px', fontStyle: '700', color: '#ffffff',
        })
        .setStroke('#14202e', 4)
        .setOrigin(0, 0.5)
        .setDepth(90)
    );
    this.juiceGfx = this.pinUI(this.add.graphics().setDepth(90));
    this.refreshJuiceMeter();
  }

  private refreshJuiceMeter(): void {
    const g = this.juiceGfx;
    if (!g) return;
    const p = Phaser.Math.Clamp(this.deviceSeat().juice.value / this.deviceSeat().juice.max, 0, 1);
    const full = canSpend(this.deviceSeat().juice, 'powerSwing');
    const { BAR_X, BAR_Y, BAR_W, BAR_H } = HUD.JUICE;
    g.clear();
    g.fillStyle(COLORS.ink, 0.45);
    g.fillRoundedRect(BAR_X, BAR_Y, BAR_W, BAR_H, 8);
    if (p > 0.05) {
      g.fillStyle(full ? COLORS.gold : COLORS.white, 1);
      g.fillRoundedRect(BAR_X + 3, BAR_Y + 3, (BAR_W - 6) * p, BAR_H - 6, 5);
    }
  }

  /** Charge a side's meter for a great play. */
  /** Legacy shim: 'player' = seat 0, 'cpu' = seat 1 (bottom family still uses it). */
  private gainJuice(side: 'player' | 'cpu', kind: JuiceEventKind, ability?: Character['ability']): void {
    this.gainJuiceSeat(this.seats[side === 'player' ? 0 : 1], kind, ability);
  }

  private gainJuiceSeat(seat: SeatState, kind: JuiceEventKind, ability?: Character['ability']): void {
    if (!this.features.juice) return;
    const amount = juiceGain(kind, ability ?? 'none');
    // The on-screen meter (and its READY pop) belongs to the device holder.
    if (seat === this.deviceSeat()) {
      const was = canSpend(seat.juice, 'powerSwing');
      seat.juice = addJuice(seat.juice, amount);
      this.refreshJuiceMeter();
      if (!was && canSpend(seat.juice, 'powerSwing')) {
        this.pinUI(floatingText(this, HUD.JUICE.READY_X, HUD.JUICE.READY_Y, 'BOOST READY! ⚡', COLORS.gold, 22));
      }
    } else {
      seat.juice = addJuice(seat.juice, amount);
    }
  }

  // --- Half-inning orchestration ------------------------------------------
  /**
   * Stale-state hygiene at every half boundary: any timer or one-shot input
   * left over from the previous half must die here, BEFORE the new half
   * schedules anything. In solo these were already cancelled along the normal
   * flow — centralizing them protects the 2P modes, where a half flips which
   * human the timers serve. Pure hardening; no solo behavior change.
   */
  private enterHalf(): void {
    this.removeBatter();
    this.clearStealCue();
    this.clearRestingBall();
    this.defAlign = 'normal'; // the positioning pad resets every half
    this.stealIntent = undefined;
    this.armedSteal = undefined;
    this.stealOffUntil = 0;
    this.liveView.setAlignment('normal', this.geo, false); // buildDefense follows
    this.clearCeremony();
    this.pitcherWindupSeq?.cancel(false); // stale windup2 must not land on next half's mound
    this.pitcherWindupSeq = undefined;
    this.pitchAutoPick?.remove(false);
    this.pitchAutoPick = undefined;
    this.autoThrowTimer?.remove(false);
    this.autoThrowTimer = undefined;
    this.charging = false;
    this.liveView.cancelCharge();
    this.throwDecisionMs = 0;
    this.pendingThrow = undefined;
    this.pendingDive = false;
    this.pendingQueue = this.pendingHold = this.pendingSend = undefined;
    this.batterIntro = false;
    // Net: a half boundary invalidates any parked remote wait or stale intent.
    this.netWaitTimer?.remove(false);
    this.netWaitTimer = undefined;
    this.netAwait = undefined;
    this.netResume = undefined;
    this.netTimeout = undefined;
    this.netPitchPlan = undefined;
    this.netSwing = undefined;
    this.netStealTap = undefined;
    this.netStealReactMs = undefined;
    this.netReliefReq = undefined; // a change asked for last half is moot
    this.reliefIdle?.remove(false);
    this.reliefIdle = undefined;
  }

  private startHalf(): void {
    this.enterHalf(); // stale-timer hygiene BEFORE anything schedules anew
    this.setView('wide'); // between-halves beat: see the whole yard
    this.halfState = newHalfInning();
    this.seats.forEach((seat) => (seat.heaterThrown = false)); // one Heater a half
    this.clearRunners();
    this.buildDefense();
    this.refreshHud();
    this.hostCast({ t: 'half', inning: this.inning, half: this.half, hud: this.hudSnap() });
    // Route by which flow family serves the batting seat: a human batter runs
    // the batting engine; otherwise the human pitches to the CPU order.
    const begin = () => {
      if (this.battingSeat().humanBats) {
        this.setMoundPitcher(this.fieldingSeat().pitcher!);
        const final = this.seasonFinal && this.firstPitchOfGame;
        this.flashAnnounce(final ? '🏆 CHAMPIONSHIP!\nYOU\'RE UP!' : `Inning ${this.inning}\nYOU'RE UP!`, COLORS.gold);
        if (final) audio.say('It is the championship game! Play ball!', commentatorProfile('A'));
        else if (this.firstPitchOfGame) audio.say('Play ball!', commentatorProfile('A'));
        this.time.delayedCall(FLOW.HALF_START_MS, () => this.nextPlayerBatter());
      } else {
        this.setMoundPitcher(this.fieldingSeat().pitcher!);
        this.flashAnnounce('YOU PITCH!\nGET 3 OUTS', COLORS.gold);
        if (this.firstDefenseOfGame) {
          audio.say('You pitch! Throw when the ring closes!', commentatorProfile('B'), 'flush');
          this.firstDefenseOfGame = false;
        }
        this.time.delayedCall(FLOW.HALF_START_MS, () => this.nextCpuBatter());
      }
    };
    if (this.matchType === 'net' && this.netRole === 'guest') {
      return; // presentation only — every beat arrives by wire
    }
    if (this.matchType === 'passplay') {
      // Nothing schedules until the right kid holds the device.
      const seat = this.battingSeat();
      showHandoffSplash(this, seat.identity, seat.team[0], begin, (o) => this.pinUI(o));
    } else {
      begin();
    }
  }

  private moundCharId = '';

  /** Put a kid on the mound (the AI's ace in the top, YOUR ace in the bottom). */
  private setMoundPitcher(char: Character): void {
    this.moundCharId = char.id;
    this.pitcherWindupSeq?.cancel(false); // relief swap: the old arm's windup2 dies with him
    this.pitcherWindupSeq = undefined;
    const p = this.pitcherSprite;
    if (!p || p.texture.key === char.id) return;
    p.setTexture(poseKey(char.id, 'stand'));
    p.setScale(KID_SIZE.PITCHER_H / p.height);
  }

  private endHalf(): void {
    this.clearCeremony();
    this.swingChips?.destroy();
    this.swingChips = undefined;
    this.reliefBtn?.destroy();
    this.reliefBtn = undefined;
    this.reliefOverlay?.destroy();
    this.reliefOverlay = undefined;
    this.reliefIdle?.remove(false);
    this.reliefIdle = undefined;
    this.spendChips?.destroy();
    this.spendChips = undefined;
    this.rallyCapOn = false; // the rally cap comes off between halves
    this.armedTurbo = false;
    this.armedGlove = false;
    // Home (CPU) already leads after the top of the final inning: their
    // at-bats can't change anything, so the game just ends.
    if (
      this.half === 'top' &&
      shouldSkipBottom(this.inning, this.regulation, this.aiScore, this.playerScore)
    ) {
      this.flashAnnounce('GAME OVER!', COLORS.red, 900);
      this.time.delayedCall(1000, () => this.gameOver());
      return;
    }

    const next = decideAfterHalf(
      this.inning,
      this.half,
      this.regulation,
      this.playerScore,
      this.aiScore,
      MAX_EXTRA_INNINGS
    );
    if (next.done) {
      this.gameOver();
      return;
    }
    this.inning = next.inning;
    this.half = next.half;
    if (next.extra) {
      this.flashAnnounce('TIE GAME!\nBONUS INNING!', COLORS.gold, 1100);
      audio.say('Bonus inning!', commentatorProfile('A'));
      this.time.delayedCall(1300, () => this.startHalf());
    } else {
      this.startHalf();
    }
  }

  private gameOver(): void {
    this.removeBatter();
    this.phase = 'ended';
    this.hostCast({ t: 'gameOver', hud: this.hudSnap() });
    this.setView('wide'); // the final beat plays out over the whole yard
    if (this.playerScore !== this.aiScore) {
      this.callIt(this.playerScore > this.aiScore ? 'winning' : 'losing', {}, 2);
    }
    // A season game folds into the week before the Result screen shows.
    if (this.seasonGame) {
      const season = getSeason();
      if (season) {
        const result =
          this.playerScore > this.aiScore ? 'W' : this.playerScore < this.aiScore ? 'L' : 'T';
        const opp = this.seasonFinal ? finalOpponent(season) : null;
        saveSeason(
          opp !== null
            ? recordFinal(season, opp, result, this.statEvents)
            : recordSeasonGame(season, result, this.statEvents)
        );
      }
    }
    this.time.delayedCall(400, () => {
      this.scene.start('Result', {
        playerScore: this.playerScore,
        aiScore: this.aiScore,
        playerTeam: this.playerTeam,
        aiTeam: this.aiTeam,
        seasonGame: this.seasonGame,
        matchType: this.matchType,
        netRole: this.netRole,
        awayIdentity: this.seats[0].identity,
        homeIdentity: this.seats[1].identity,
        box: this.box,
        rematch: this.rematch,
      });
    });
  }

  // --- Pause ---------------------------------------------------------------

  /** The ⏸ corner button, on the top rail beside the mute toggle. */
  private addPauseButton(): void {
    const btn = this.add
      .text(HUD.CORNER.PAUSE_X, HUD.CORNER.Y, '⏸', { fontSize: '30px' })
      .setOrigin(0.5)
      .setDepth(500)
      .setInteractive({ useHandCursor: true });
    // stopPropagation: without it the tap falls through to the scene-level
    // pointerdown below and swings/throws mid-pitch.
    btn.on(
      'pointerdown',
      (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => e.stopPropagation()
    );
    btn.on(
      'pointerup',
      (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        this.pauseGame();
      }
    );
    this.pinUI(btn);
    if (this.spectator) return;
    const { container } = pill(this, HUD.CORNER.HELP_X, HUD.CORNER.Y, '?', {
      fontSize: 22, minW: 48, fill: COLORS.cream,
    });
    this.pinUI(container.setDepth(500));
    hitFromBox(container);
    container.on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
    });
    container.on('pointerup', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      this.pauseGame(true);
    });
  }

  /**
   * Freeze everything via scene.pause (update loop, Clock timers, tweens,
   * camera effects, input) and put the Pause overlay on top. The overlay owns
   * resume input while we're frozen — never add a manual-freeze pause path.
   */
  private pauseGame(help = false): void {
    if (this.phase === 'ended') return; // game-over handoff owns the scene
    if (this.pauseRequested) return; // double-tap guard (scene ops are queued)
    this.pauseRequested = true;
    // A held throw-charge would orphan its pointerup while input is paused,
    // making the next unrelated pointerup fire the throw. Cancel it.
    this.cancelFieldPress();
    audio.cancelSpeech(); // the announcer must not talk over the menu
    // Net: mirror the pause on the friend's device; only we resume it.
    if (this.matchType === 'net') {
      this.netPausedBy = 'me';
      activeSession()?.send({ t: 'pause' });
    }
    const role = this.phase === 'fielding' ? 'field' : this.phase === 'running' ? 'run' :
      this.localHumanBats() ? 'bat' : 'pitch';
    const kids = [...this.deviceSeat().team].map(getCharacter);
    const batter = role === 'bat' ? this.swinger() : undefined;
    this.scene.launch('Pause', { tips: help ? classicTips(role, this.features, kids, batter) : undefined });
    this.scene.pause();
  }

  // --- Net disconnect / pause mirroring ------------------------------------

  private onNetStatus(s: 'connected' | 'reconnecting' | 'gone'): void {
    if (this.phase === 'ended') return;
    if (s === 'reconnecting') {
      this.netLost = true;
      // Mid-live-play on the host: the CPU policies finish the remote seat's
      // play (liveInput silence does that for free) — pause at the settle.
      if (this.netRole === 'guest' || !this.livePlay) this.netWaitPause();
    } else if (s === 'connected') {
      const wasLost = this.netLost;
      this.netLost = false;
      if (!wasLost) return;
      if (this.netRole === 'host') {
        // Full snapshot resync; both sides resume at the at-bat boundary.
        activeSession()?.send({ t: 'resume', hud: this.hudSnap() });
        this.netResumeFromPause();
      } else {
        // Guest: the resume message carries the snapshot — ask for it, because
        // a drop only WE noticed is one the host does not know to answer.
        activeSession()?.send({ t: 'resync' });
      }
    } else {
      this.netGoodGame();
    }
  }

  /** The 🔍 overlay: no PLAY button — reconnection (wall-clock) resumes us. */
  private netWaitPause(): void {
    if (this.pauseRequested || this.phase === 'ended') return;
    this.pauseRequested = true;
    audio.cancelSpeech();
    this.scene.launch('Pause', { net: 'waiting' });
    this.scene.pause();
  }

  private netResumeFromPause(): void {
    this.netPausedBy = undefined;
    if (this.scene.isPaused()) {
      this.scene.resume(); // fires RESUME → pauseRequested re-arms
    }
    this.scene.stop('Pause');
  }

  /** The channel is gone for good: no blame, both back to the title. */
  private netGoodGame(): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    dropSession();
    audio.say('Good game!', commentatorProfile('A'), 'flush');
    if (this.scene.isPaused()) this.scene.resume();
    this.scene.stop('Pause');
    this.scene.start('Schoolyard', { straightToDraft: false });
  }

  // --- Player at-bats (interactive) ---------------------------------------
  private nextPlayerBatter(): void {
    if (isHalfOver(this.halfState)) {
      this.endHalf();
      return;
    }
    // The CPU-run defense manages its own bullpen between batters.
    const fielding = this.fieldingSeat();
    // (Net: the friend's seat has its own 🥵 chip — the CPU keeps its hands off.)
    if (
      this.features.fatigue &&
      fielding.plan &&
      !this.seatIsRemote(fielding) &&
      cpuWantsRelief(fielding.fatigue) &&
      !refusesRelief(fielding.pitcher!) // Jay will not come out
    ) {
      const tiredArm = fielding.pitcher!;
      const best = fielding.team
        .filter((id) => id !== tiredArm.id)
        .sort((a, b) => getCharacter(b).stats.pitching - getCharacter(a).stats.pitching)[0];
      fielding.plan = swapPositions(fielding.plan, tiredArm.id, best);
      fielding.pitcher = getCharacter(best);
      fielding.fatigue = newFatigue();
      this.buildDefense();
      this.setMoundPitcher(fielding.pitcher);
      this.flashAnnounce(`CPU brings in\n${fielding.pitcher.name}!`, COLORS.white, FLOW.BANNER_HOLD_MS);
    }
    const seat = this.battingSeat();
    this.batter = getCharacter(seat.team[seat.lineupIdx % TEAM_SIZE]);
    this.showBatter(this.batter);
    this.scoreboard.setBatter(this.batter.name, this.gameLineFor(this.batter.id), neverSwings(this.batter));
    this.kidChat('batterUp', this.batter);
    this.flagClutch(this.batter);
    this.flagFamily(this.batter);
    this.swingType = alwaysBunts(this.batter) ? 'bunt' : 'normal'; // the chip choice is per-at-bat
    this.showSwingChips();
    this.showSpendChips();
    // Net: the batter is now known — the guest shows the intro and (fielding)
    // arms its own mound ceremony off this beat.
    this.hostCast({ t: 'settle', hud: this.hudSnap(), next: 'pitch' });

    if (this.batter.ability === 'calls_shot') {
      this.flashAnnounce('"HOME RUN,\nCALLED IT!"', COLORS.white, 900);
      this.time.delayedCall(950, () => this.throwPitch());
    } else {
      // A beat for the new batter to step in before the wind-up starts.
      this.time.delayedCall(FLOW.NEW_BATTER_MS, () => this.throwPitch());
    }
  }

  private throwPitch(): void {
    // Wind up first, then release. Input is ignored until the ball is live.
    this.phase = 'resolving';
    // A tap aimed at a disappearing card used to become a swing. Keep
    // choices active through the flight, until the swing or take settles.
    this.batterIntro = true;
    this.setView('close'); // the batting view: batter + mound fill the screen
    this.pitcherWindup();
    this.time.delayedCall(ANIM.WINDUP_MS, () => this.launchPitch());
  }

  /**
   * BB2001: an inside pitch sends the rig batter into a lean-away dodge while
   * the ball is still in flight. Deterministic off the plan's crossing point
   * (no rng); the batter side is screen-left (3B side), so "inside" = x well
   * past the zone's negative edge. swingBatter/show cancel a stale dodge.
   */
  private scheduleDodge(plan: PitchPlan, stillWants: () => boolean = () => !this.swung): void {
    const { X_BEYOND, AT_FRAC, HOLD_MS } = PLATE_VIEW.DODGE;
    if (plan.actual.x > -(PLATE_ZONE.W / 2 + X_BEYOND)) return;
    this.time.delayedCall(plan.travelMs * AT_FRAC, () => {
      if (this.rig.visible && stillWants()) this.rig.reactBatter('dodge', HOLD_MS);
    });
  }

  /**
   * BB2001's lingering pitch-location feedback: a TAKEN pitch's ball rests
   * where it crossed (grey aura) until the next windup sweeps it. Circles
   * only — a Text here would draw Math.random (canvas-texture UUID) and
   * shift the seeded goldlog stream.
   */
  private showRestingBall(x: number, y: number): void {
    this.restingBall?.destroy();
    const { R, AURA_R, AURA_ALPHA } = PLATE_VIEW.REST_BALL;
    const c = this.add.container(x, y).setDepth(PLATE_VIEW.DEPTH + 3);
    c.add(this.add.circle(0, 0, AURA_R, 0x8a939e, AURA_ALPHA));
    c.add(this.add.circle(0, 0, R, COLORS.white).setStrokeStyle(2, COLORS.ink));
    this.restingBall = c;
  }

  private clearPitchReview(): void {
    this.pitchReview?.destroy();
    this.pitchReview = undefined;
    this.pitchReviewTip = '';
  }

  private clearRestingBall(): void {
    this.clearPitchReview();
    this.restingBall?.destroy();
    this.restingBall = undefined;
  }

  private pitcherWindup(): void {
    this.clearRestingBall(); // the pitcher has the ball back now
    if (this.rig.visible) this.rig.windup(); // the distant rig pitcher coils too
    // Tired-arm tell: sweat flies off the mound as the wind-up starts.
    if (this.features.fatigue) {
      const f = this.fieldingSeat().fatigue;
      if (isTired(f)) {
        const at = this.rig.visible ? this.rig.pitcherAnchor : project(MOUND);
        floatingText(this, at.x + 24, at.y - 60, '💦', COLORS.white, 26);
      }
    }
    const p = this.pitcherSprite;
    if (!p) return;
    // Real wind-up frames (leg lift → stride/plant, the second swap timed to
    // the moment the lean tween reverses) + the lean tween on top. Cancel any
    // previous sequence first — wind-ups fire repeatedly, and a stale windup2
    // timer must never re-pose a pitcher who already threw or was relieved.
    this.pitcherWindupSeq?.cancel(false);
    if (this.moundCharId) {
      p.setTexture(poseKey(this.moundCharId, 'windup'));
      this.pitcherWindupSeq = poseSequence(this, p, [
        { key: poseKey(this.moundCharId, 'windup2'), atMs: ANIM.WINDUP_MS * 0.55 },
      ]);
    }
    this.tweens.chain({
      targets: p,
      tweens: [
        { angle: -13, scaleY: p.scaleX * 1.05, duration: ANIM.WINDUP_MS * 0.55, ease: 'Quad.out' },
        { angle: 11, scaleY: p.scaleX * 0.97, duration: ANIM.WINDUP_MS * 0.45, ease: 'Quad.in' },
        { angle: 0, scaleY: p.scaleX, duration: 220, ease: 'Sine.out' },
      ],
      onComplete: () => {
        if (p.active && this.moundCharId) p.setTexture(poseKey(this.moundCharId, 'stand'));
      },
    });
  }

  private launchPitch(): void {
    if (this.features.pitchSelection) {
      this.launchPitchMain();
      return;
    }
    // Net (kid mode): the remote defender's meter band replaces the AI roll —
    // a 'wild' band throws the telegraphed wild one.
    const remoteMoundKid = this.seatIsRemote(this.fieldingSeat());
    if (remoteMoundKid && !this.netPitchPlan) {
      this.phase = 'resolving';
      this.netWaitFor('pitchPlan', () => this.launchPitch(), () => this.launchPitch());
      return;
    }
    this.phase = 'pitching';
    this.swung = false;
    this.declinedSwing = false;
    this.pitchStart = this.time.now;
    this.firstPitchOfGame = false;
    this.pitchPlan = undefined;
    // Tee-ball sits the ball on a tee: a slow, high soft lob so any timing
    // makes contact. Everything downstream (ring + ball tweens) reads `travel`.
    // Through the one resolver, never the raw constants — the defensive half
    // read them directly and silently missed the tee case for months.
    const kidArm = this.fieldingSeat().pitcher!;
    const kidWobbler = rollWobbler(kidArm, null, () => Math.random());
    this.flagWobbler(kidWobbler);
    const travel =
      getPitchBaseMs(this.mode, 'batting', this.tee) *
      travelMultFor(kidArm) *
      (this.takeHeater(null) ? heaterTravelMult() : 1) *
      wobblerTravelMult(kidWobbler);
    this.pitchTravelMs = travel;
    // Sometimes the AI throws a WILD one — telegraphed in red, visibly off the
    // plate. Don't swing at those! Taking it earns a ball (4 = walk).
    if (remoteMoundKid && this.netPitchPlan) {
      this.pitchIsWild = this.netPitchPlan.band === 'wild';
      this.netPitchPlan = undefined;
    } else {
      this.pitchIsWild = rollAiWildPitch(this.fieldingSeat().pitcher!, () => Math.random(), this.batter);
    }
    const wild = this.pitchIsWild;
    this.hostCast({ t: 'pitchLaunch', wild, travelMs: travel });
    // Wild pitches sail visibly off the plate (plate-coord px, past the edge).
    const end = plateToScreen({ x: wild ? (Math.random() < 0.5 ? -60 : 60) : 0, y: 0 });
    const start = this.rig.releasePoint;
    audio.pitchWoosh();

    // Timing ring: a white ring shrinks to meet the gold target ring exactly
    // when the ball reaches the plate — swing when they line up. On a wild
    // pitch the shrink ring turns red: the "let it go" cue.
    if (SHOW_TIMING_RING && !neverSwings(this.swinger())) {
      const rc = plateToScreen({ x: 0, y: 0 });
      this.showSwingTarget(rc);
      this.ringShrink = this.add
        .circle(rc.x, rc.y, PLATE_VIEW.RING_R)
        .setStrokeStyle(5, wild ? COLORS.red : COLORS.white)
        .setDepth(PLATE_VIEW.DEPTH + 5);
      this.ringShrink.setScale(3.6);
      this.tweens.add({
        targets: this.ringShrink,
        scale: 1,
        duration: travel,
        ease: 'Sine.in',
      });
    }

    // The ball flies AT the camera and grows — no shadow in the head-on view.
    const ball = this.add
      .circle(start.x, start.y, 10, wild ? 0xffd6d0 : COLORS.white)
      .setDepth(PLATE_VIEW.DEPTH + 8);
    this.ball = ball.setStrokeStyle(2, wild ? COLORS.red : COLORS.ink);

    this.tweens.add({
      targets: this.ball,
      x: end.x,
      y: end.y,
      scale: { from: PLATE_VIEW.BALL.SCALE_FROM, to: PLATE_VIEW.BALL.SCALE_TO },
      duration: travel,
      ease: wild ? 'Sine.inOut' : 'Sine.in',
      onComplete: () => this.ballAtPlate(ball),
    });

    // Spectator (WATCH): the batting team is CPU-driven — schedule an auto-swing
    // partway into the flight so the ball actually gets put in play. The
    // pitching half needs no help (kid mode auto-throws + resolves the CPU
    // batter on its own).
    if (this.spectator) this.scheduleSpectatorSwing(travel, wild);

    this.startBallTrail();
    this.blindfold(travel);
  }

  /** A faint fading trail behind the inbound ball. */
  private startBallTrail(): void {
    this.trailTimer = this.time.addEvent({
      delay: 45,
      loop: true,
      callback: () => {
        if (!this.ball || !this.ball.visible) return; // no trail off a ball Yaz cannot see
        const dot = this.add
          .circle(this.ball.x, this.ball.y, 6 * this.ball.scale, COLORS.white, 0.4)
          .setDepth(PLATE_VIEW.DEPTH + 7);
        this.tweens.add({ targets: dot, alpha: 0, duration: 220, onComplete: () => dot.destroy() });
      },
    });
  }

  /**
   * Spectator auto-batter: partway into the flight, mostly swing (with a rolled
   * quality band) and sometimes take, so a WATCH game puts the ball in play,
   * draws the odd walk, and strikes out — a game that plays itself. Not on any
   * seeded path (WATCH uses random teams), so Math.random here is fine. A wild
   * pitch is always taken (good eye → ball), mirroring how a human should play.
   */
  private scheduleSpectatorSwing(travel: number, wild: boolean): void {
    const delay = travel * (0.45 + Math.random() * 0.4);
    this.time.delayedCall(delay, () => {
      if (this.phase !== 'pitching' || this.swung) return;
      if (wild || Math.random() < 0.2) {
        this.resolvePlayerSwing('miss', true); // take it
        return;
      }
      const r = Math.random();
      const band: SwingBand = r < 0.26 ? 'perfect' : r < 0.6 ? 'good' : r < 0.85 ? 'weak' : 'miss';
      this.resolvePlayerSwing(band, false);
    });
  }

  /**
   * Main-mode inbound pitch: the CPU picks a kind + spot (pitchkind.ts) and
   * the ball flies a curved path to its ACTUAL crossing point over the drawn
   * strike zone. No red telegraph — reading the zone is the skill. Taking a
   * pitch outside the zone is a ball; chasing one caps the swing.
   */
  private launchPitchMain(): void {
    // Net: the REMOTE defender's own mound ceremony supplies the plan. Park
    // here until it arrives (their 9s auto-pick guarantees liveness on a
    // healthy channel); the timeout falls back to a CPU plan.
    const remoteMound = this.seatIsRemote(this.fieldingSeat());
    if (remoteMound) this.netFlushRelief(); // a change asked for mid-pitch lands here
    if (remoteMound && !this.netPitchPlan) {
      this.phase = 'resolving';
      this.netWaitFor(
        'pitchPlan',
        () => this.launchPitchMain(),
        () => this.launchPitchMain() // no plan buffered → CPU path below
      );
      return;
    }
    this.phase = 'pitching';
    this.swung = false;
    this.declinedSwing = false;
    this.firstPitchOfGame = false;
    // The CPU arm tires too — same drain, same sag. The ramp sharpens it.
    const moundSeat = this.fieldingSeat();
    if (this.features.fatigue) moundSeat.fatigue = drainPitch(moundSeat.fatigue, null);
    let cpuArm = this.features.fatigue
      ? effectivePitching(withFamily(moundSeat.pitcher!, moundSeat.team).stats.pitching, moundSeat.fatigue)
      : withFamily(moundSeat.pitcher!, moundSeat.team).stats.pitching;
    cpuArm = rampedArm(cpuArm, this.ramp);
    let plan;
    const rp = this.netPitchPlan;
    this.netPitchPlan = undefined;
    if (remoteMound && rp) {
      // The guest already resolved its meter (band/errorMs) locally; the host
      // authoritatively rolls the location scatter and validates the spend.
      let kind = rp.kind;
      const sk = spendKindForPitch(kind);
      if (sk) {
        if (this.features.juice && canSpend(moundSeat.juice, sk, moundSeat.pitcher!.ability)) {
          moundSeat.juice = spend(moundSeat.juice, sk, moundSeat.pitcher!.ability);
          if (this.features.fatigue) moundSeat.fatigue = drainPitch(moundSeat.fatigue, kind);
          this.announceSpecialPitch(kind as 'crazy' | 'fireball' | 'freezeball', COLORS.red);
        } else {
          kind = 'fastball'; // stale guest meter — never a free special
        }
      }
      plan = resolvePitchLocation(
        kind,
        rp.target,
        cpuArm,
        rp.errorMs,
        getPitchBaseMs(this.mode, 'batting', this.tee),
        () => Math.random(),
        scatterMultFor(moundSeat.pitcher!)
      );
    } else {
      plan = chooseCpuPitch(
        cpuArm,
        this.halfState.count,
        getPitchBaseMs(this.mode, 'batting', this.tee),
        () => Math.random(),
        scatterMultFor(moundSeat.pitcher!),
        pitchMenuFor(moundSeat.pitcher!)
      );
      // A trailing CPU digs into its own juice for a special pitch. Never in
      // pass-and-play/net: the CPU must not burn a HUMAN seat's meter.
      const special =
        this.features.juice && this.matchType === 'solo'
          ? cpuPickSpecialPitch(
              moundSeat.juice,
              moundSeat.score - this.battingSeat().score,
              () => Math.random(),
              moundSeat.pitcher!.ability
            )
          : undefined;
      if (special) {
        moundSeat.juice = spend(moundSeat.juice, spendKindForPitch(special)!, moundSeat.pitcher!.ability);
        if (this.features.fatigue) moundSeat.fatigue = drainPitch(moundSeat.fatigue, special);
        plan = resolvePitchLocation(
          special,
          plan.target,
          cpuArm,
          60,
          getPitchBaseMs(this.mode, 'batting', this.tee),
          () => Math.random(),
          scatterMultFor(moundSeat.pitcher!)
        );
        this.announceSpecialPitch(special, COLORS.red);
      }
    }
    // Thrown by THIS arm and called against THIS batter's zone, before
    // anything reads `travelMs` or `inZone`.
    // Musa's wobbler: the one that works flies as the CRAZY pitch, free; the
    // one that does not floats in. (Null, and no draw, for every other arm.)
    const wobbler = rollWobbler(moundSeat.pitcher!, plan.kind, () => Math.random());
    if (wobbler === 'works') {
      plan = resolvePitchLocation(
        wobblerKind(wobbler, plan.kind),
        plan.target,
        cpuArm,
        60,
        getPitchBaseMs(this.mode, 'batting', this.tee),
        () => Math.random(),
        scatterMultFor(moundSeat.pitcher!)
      );
    } else if (wobbler === 'flat') {
      plan = { ...plan, travelMs: plan.travelMs * wobblerTravelMult(wobbler) };
    }
    this.flagWobbler(wobbler);
    plan = planForBatter(planForPitcher(plan, moundSeat.pitcher!), this.batter);
    if (this.takeHeater(plan.kind)) plan = heaterPlan(plan);
    this.pitchPlan = plan;
    this.hostCast({ t: 'pitchLaunch', wild: !plan.inZone, travelMs: plan.travelMs, plan });
    this.pitchIsWild = !plan.inZone; // reuses the take-a-ball / capped-chase rules
    this.pitchTravelMs = plan.travelMs;
    this.pitchStart = this.time.now;
    audio.pitchWoosh();

    this.zoneGfx = zoneOutline(this, undefined, zoneScaleFor(this.batter));
    this.scheduleDodge(plan);
    const start = this.rig.releasePoint;
    const end = plateToScreen(plan.actual);
    const bendScale = PLATE_VIEW.ZONE.SCALE; // flight bend is plate-coord px

    if (SHOW_TIMING_RING && !neverSwings(this.swinger())) {
      this.showSwingTarget(end);
      this.ringShrink = this.add
        .circle(end.x, end.y, PLATE_VIEW.RING_R)
        .setStrokeStyle(5, COLORS.white)
        .setDepth(PLATE_VIEW.DEPTH + 5);
      this.ringShrink.setScale(3.6);
      this.tweens.add({ targets: this.ringShrink, scale: 1, duration: plan.travelMs, ease: 'Sine.in' });
    }

    const ball = this.add.circle(start.x, start.y, 10, COLORS.white).setDepth(PLATE_VIEW.DEPTH + 8);
    ball.setStrokeStyle(2, COLORS.ink);
    this.ball = ball;
    this.pitchFx = createPitchFx(this, plan.kind);
    // Linear counter; the classic Sine.in ease is applied MANUALLY on the
    // freeze-remapped progress (flightProgress) so the freezeball's hold spans
    // real flight TIME — identical output to the old eased counter for every
    // other kind. Arrival still lands exactly at travelMs.
    const lob = lobHeightPx(plan.travelMs); // slow pitches rainbow (render-only)
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: plan.travelMs,
      onUpdate: (tw) => {
        if (this.ball !== ball) return;
        const tLin = tw.getValue() ?? 0;
        const u = flightProgress(plan.kind, tLin);
        const t = 1 - Math.cos((u * Math.PI) / 2); // Sine.in on remapped progress
        const bend = ballCurveAt(plan, t);
        ball.setPosition(
          start.x + (end.x - start.x) * t + bend.x * bendScale,
          start.y + (end.y - start.y) * t + bend.y * bendScale - lob * Math.sin(Math.PI * t)
        );
        ball.setScale(
          PLATE_VIEW.BALL.SCALE_FROM + t * (PLATE_VIEW.BALL.SCALE_TO - PLATE_VIEW.BALL.SCALE_FROM)
        );
        this.pitchFx?.onUpdate(ball, tLin, t);
      },
      onComplete: () => this.ballAtPlate(ball),
    });
    // The generic white trail reads wrong under the flame/frost dressings.
    if (plan.kind !== 'fireball' && plan.kind !== 'freezeball') this.startBallTrail();
    this.blindfold(plan.travelMs);
    if (this.features.battingCursor) this.showSwingCursor();
    if (this.features.steals) this.showStealChips();
    if (this.features.juice && !neverSwings(this.swinger())) this.showPowerButton();
  }

  /**
   * Swing-type cards (CLASSIC batting): the Backyard-style labeled stack on
   * the right edge (config.HUD.CARDS). Sticky for the at-bat, reset to normal
   * for each batter. Cards stopPropagation — a tap must never double as a swing.
   */
  private showSwingChips(): void {
    this.swingChips?.destroy();
    this.swingChips = undefined;
    // A batter who cannot swing has no menu. Leave their running boosts accessible.
    this.showExtraBoosts = true;
    if (!this.localHumanBats()) return;
    const batter = this.swinger();
    this.batterIntro = true;
    if (neverSwings(batter)) {
      audio.say('Winnie waits for four balls to walk to first!', commentatorProfile('A'), 'flush');
      return;
    }
    if (!this.features.swingChoice) return;
    // The base five for everyone + this batter's signature card, BB2001-style
    // (signature abilities gate extra cards the way juice gates pitch cards).
    const cards: Array<CardDef & { id: SwingType }> = [
      { id: 'safe', icon: '🛡', label: 'SAFE' },
      { id: 'normal', icon: '🏏', label: 'NORMAL' },
      { id: 'big', icon: '💪', label: 'BIG SWING' },
      { id: 'grounder', icon: '⬇️', label: 'GROUNDER' },
      { id: 'bunt', icon: '🤏', label: 'BUNT' },
    ];
    // Rafi bunts every single pitch: the bunt is the only base card he holds.
    if (alwaysBunts(batter)) cards.splice(0, cards.length, cards[cards.length - 1]);
    if (batter.ability === 'crazy_bunt') {
      cards.push({ id: 'crazyBunt', icon: '🤪', label: 'CRAZY BUNT', gapBefore: true });
    }
    // Lead with one earned boost. Turbo unlocks first. When Power
    // becomes available the other choices live behind the labelled menu.
    const extras = this.features.juice && this.features.pitchSelection &&
      canSpend(this.deviceSeat().juice, 'powerSwing');
    this.swingChips = makeCardStack(this, {
      cards: cards.map(card => ({ ...card, tip: SWING_HINT[card.id] })),
      selectedId: this.swingType,
      moreFrom: 2,
      moreLabel: extras ? 'MORE + ⚡BOOSTS' : 'MORE SWINGS',
      onExpand: extras ? open => { this.showExtraBoosts = open; } : undefined,
      onSelect: (id) => {
        if (this.swingType === id) return;
        this.swingType = id as SwingType;
        audio.pop();
      },
      pin: (o) => this.pinUI(o),
    });
  }

  /**
   * 🥵 relief chip: appears with the pitch-select UI once your arm is gassed.
   * Tapping it opens a portrait picker; the new kid takes the mound fresh and
   * trades positions with the old pitcher (the lineup plan stays valid).
   */
  private showReliefButton(): void {
    this.reliefBtn?.destroy();
    this.reliefBtn = undefined;
    // Net guest: its stamina arrives in every HudSnap, and the change itself
    // travels as a `relief` request the host validates.
    if (!this.features.fatigue || !this.fieldingSeat().plan || !isTired(this.fieldingSeat().fatigue)) return;
    // Jay will not come out. There is no button to press.
    if (refusesRelief(this.fieldingSeat().pitcher!)) return;
    const { container } = pill(this, HUD.SPEND_COL.X, HUD.SPEND_COL.ROW1_Y, '🥵 TIRED · SWITCH?', {
      fill: COLORS.red,
      fontSize: 17,
      minW: 170,
      maxW: 206,
    });
    container.setDepth(94);
    this.pinUI(container);
    hitFromBox(container);
    container.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      this.showReliefPicker();
    });
    this.tweens.add({ targets: container, scale: 1.06, duration: 380, yoyo: true, repeat: -1 });
    this.reliefBtn = container;
  }

  /** The bullpen: eight portraits; tap one and they jog to the mound fresh. */
  private showReliefPicker(): void {
    if (this.reliefOverlay) return;
    this.pitchAutoPick?.remove(false);
    this.pitchAutoPick = undefined;
    this.pitchSelect?.destroy();
    this.pitchSelect = undefined;
    // Net guest: the host is parked on our pitch with a timeout that throws a
    // CPU one. Tell it the bullpen is open (it restarts that clock), and never
    // sit here longer than the pitch menu itself would have.
    if (this.matchType === 'net' && this.netRole === 'guest') {
      this.guestSend({ t: 'relief', seat: 1 });
      this.reliefIdle?.remove(false);
      this.reliefIdle = this.time.delayedCall(FLOW.PITCH_CLOCK_MS, () => {
        this.reliefIdle = undefined;
        if (!this.reliefOverlay) return;
        this.reliefOverlay.destroy();
        this.reliefOverlay = undefined;
        this.guestSend({ t: 'relief', seat: 1 });
        this.beginPitchTurn();
      });
    }
    const root = this.add.container(0, 0).setDepth(96);
    const dim = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, COLORS.ink, 0.55)
      .setInteractive(); // swallow taps behind the picker
    root.add(dim);
    const title = pill(this, GAME_WIDTH / 2, 132, 'TIRED ARM · PICK A FRESH PITCHER', {
      fill: COLORS.cream, fontSize: 22, maxW: 520,
    });
    root.add(title.container);
    audio.say('Your pitcher is tired. Pick a fresh arm!', commentatorProfile('A'), 'flush');
    const candidates = this.fieldingSeat().team.filter((id) => id !== this.fieldingSeat().pitcher!.id);
    candidates.forEach((id, i) => {
      const x = GAME_WIDTH / 2 + (i % 4) * 130 - 195;
      const y = GAME_HEIGHT / 2 + Math.floor(i / 4) * 150 - 70;
      const chip = this.add.container(x, y);
      const bg = this.add.circle(0, 0, 44, COLORS.cream).setStrokeStyle(4, COLORS.ink, 0.9);
      const img = this.add.image(0, 4, poseKey(id, 'stand')).setOrigin(0.5, 0.55);
      img.setScale(74 / img.height);
      const arm = getCharacter(id).stats.pitching;
      const tag = this.add
        .text(0, 52, '⚾'.repeat(Math.max(1, Math.round(arm / 3))), { fontSize: '14px' })
        .setOrigin(0.5);
      chip.add([bg, img, tag]);
      chip.setInteractive(new Phaser.Geom.Rectangle(-48, -48, 96, 112), Phaser.Geom.Rectangle.Contains);
      chip.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        this.doRelief(id);
      });
      root.add(chip);
    });
    this.pinUI(root);
    this.reliefOverlay = root;
  }

  private doRelief(id: string): void {
    this.reliefOverlay?.destroy();
    this.reliefOverlay = undefined;
    this.reliefBtn?.destroy();
    this.reliefBtn = undefined;
    this.reliefIdle?.remove(false);
    this.reliefIdle = undefined;
    this.applyRelief(this.fieldingSeat(), id);
    // Net: the other device swaps the same two kids (a guest's is a request the
    // host validates; the host's is an announcement).
    if (this.matchType === 'net') activeSession()?.send({ t: 'relief', seat: this.netSeatIdx(), charId: id });
    this.time.delayedCall(FLOW.BANNER_HOLD_MS, () => this.beginPitchTurn());
  }

  /** The swap itself: the new kid takes the mound fresh, trading positions with
   *  the old pitcher. `seat` must be the fielding seat (buildDefense reads it). */
  private applyRelief(seat: SeatState, id: string): void {
    const newPitcher = getCharacter(id);
    if (seat.plan) seat.plan = swapPositions(seat.plan, seat.pitcher!.id, id);
    seat.pitcher = newPitcher;
    seat.fatigue = newFatigue();
    this.buildDefense();
    this.setMoundPitcher(newPitcher);
    audio.cheer();
    this.flashAnnounce(`${newPitcher.name}\nTAKES THE MOUND!`, COLORS.gold, FLOW.BANNER_HOLD_MS);
  }

  /** Net: the OTHER device changed (or is changing) its pitcher. */
  private netOnRelief(m: NetMsg & { t: 'relief' }): void {
    const seat = this.seats[m.seat];
    if (!this.seatIsRemote(seat) || seat !== this.fieldingSeat() || !this.features.fatigue) return;
    if (this.netRole === 'guest') {
      // The host's own change, already made over there — mirror it.
      if (m.charId && seat.plan && canRelieve(seat.team, seat.pitcher?.id, m.charId)) {
        this.applyRelief(seat, m.charId);
      }
      return;
    }
    if (m.charId === undefined) {
      this.netRearmWait(); // bullpen open: hold the pitch clock, throw nothing
      return;
    }
    if (!seat.plan || !isTired(seat.fatigue) || !canRelieve(seat.team, seat.pitcher?.id, m.charId)) return;
    if (this.netAwait === 'pitchPlan') {
      this.applyRelief(seat, m.charId);
      this.netRearmWait(); // the new arm gets a full pitch clock
    } else {
      this.netReliefReq = m.charId; // mid-pitch: it lands before the next one
    }
  }

  /** Host: apply a guest pitching change that was queued behind a pitch. */
  private netFlushRelief(): void {
    const id = this.netReliefReq;
    this.netReliefReq = undefined;
    const seat = this.fieldingSeat();
    if (!id || !seat.plan || !canRelieve(seat.team, seat.pitcher?.id, id)) return;
    this.applyRelief(seat, id);
  }

  /**
   * The newer juice spends, one chip each above the power button: batting
   * shows 💨 TURBO (next play's runners) + 🧢 RALLY (this half's swings);
   * defense shows 🧤 GLOVE (next play error-proof). Armed = gold with a check mark.
   */
  private showSpendChips(): void {
    this.spendChips?.destroy();
    this.spendChips = undefined;
    if (!this.features.juice) return;
    // Batting chips vs pitching chips follow the human's ROLE this half (and
    // so does the y-offset — the pitching stack sits above the relief chip).
    const humanBatting = this.localHumanBats();
    const defs: Array<{ kind: 'turboLegs' | 'goldenGlove' | 'rallyCap'; armed: boolean; arm: () => void }> =
      humanBatting
        ? [
            { kind: 'turboLegs', armed: this.armedTurbo, arm: () => (this.armedTurbo = true) },
            { kind: 'rallyCap', armed: this.rallyCapOn, arm: () => (this.rallyCapOn = true) },
          ]
        : [{ kind: 'goldenGlove', armed: this.armedGlove, arm: () => (this.armedGlove = true) }];
    const root = this.add.container(0, 0).setDepth(94);
    let row = 0;
    for (const d of defs) {
      if (!d.armed && !canSpend(this.deviceSeat().juice, d.kind)) continue;
      // One rung above the column's bottom row (power when batting, relief
      // when pitching), stacking upward.
      const y = HUD.SPEND_COL.ROW1_Y - (row + 1) * HUD.SPEND_COL.ROW_GAP;
      row += 1;
      const container = boostButton(this, y, d.kind, d.armed, () => {
        if (!canSpend(this.deviceSeat().juice, d.kind)) return false;
        if (this.livePlay) {
          if (d.kind !== 'turboLegs' || !this.runningBoostAvailable() || !boostRunners(this.livePlay)) return false;
        } else d.arm();
        this.deviceSeat().juice = spend(this.deviceSeat().juice, d.kind);
        container.setData('armed', true);
        this.refreshJuiceMeter();
        audio.pop();
        if (d.kind === 'goldenGlove') audio.say('Glove on! Reach farther on the next play.', commentatorProfile('A'), 'flush');
        return true;
      });
      container.setData('armed', d.armed).setData('boost', d.kind);
      root.add(container);
    }
    this.pinUI(root);
    this.spendChips = root;
  }

  /** 💥 POWER SWING button, shown while the meter can afford it. */
  private showPowerButton(): void {
    this.powerBtn?.destroy();
    this.powerBtn = undefined;
    if (!this.armedPower && !canSpend(this.deviceSeat().juice, 'powerSwing')) return;
    const button = boostButton(this, HUD.SPEND_COL.ROW1_Y, 'powerSwing', this.armedPower, () => {
      if (this.armedPower || !canSpend(this.deviceSeat().juice, 'powerSwing')) return false;
      this.deviceSeat().juice = spend(this.deviceSeat().juice, 'powerSwing');
      this.armedPower = true;
      this.refreshJuiceMeter();
      audio.pop();
      return true;
    });
    this.powerBtn = this.pinUI(button.setDepth(94));
  }

  /**
   * 💨 STEAL! chips for runners with an open base ahead. They anchor above the
   * strip's mini-diamond (NOT the world bases — the behind-plate rig hides
   * the whole field), Backyard-style: the diamond IS the steal UI.
   */
  private showStealChips(): void {
    this.stealChips.forEach((c) => c.destroy());
    this.stealChips = [];
    this.armedSteal = undefined;
    for (const fromBase of [1, 2] as const) {
      if (!this.runners.has(fromBase) || this.runners.has(fromBase + 1)) continue;
      const { container, setText } = pill(
        this,
        HUD.STEAL.X,
        fromBase === 1 ? HUD.STEAL.STEAL2_Y : HUD.STEAL.STEAL3_Y,
        fromBase === 1 ? '💨 STEAL 2ND!' : '💨 STEAL 3RD!',
        {
          fill: COLORS.cream,
          fontSize: 16,
          minW: 136,
        }
      );
      container.setDepth(93).setAlpha(0.92);
      this.pinUI(container);
      hitFromBox(container);
      // A green light is a game action without a Phaser pointer event.
      const arm = () => {
        if (this.armedSteal === fromBase) return;
        this.armedSteal = fromBase;
        audio.pop();
        setText(`✓ STEAL ${bagName(fromBase + 1)}`, COLORS.gold);
        hitFromBox(container);
        for (const c of this.stealChips) c.setAlpha(0.4);
        container.setAlpha(1).setScale(1.12);
        // A little lead-off toward the next bag sells the intent.
        const token = this.runners.get(fromBase);
        if (token) {
          const next = project(basePos(fromBase + 1));
          const len = Math.max(1, dist({ x: token.x, y: token.y }, next));
          this.tweens.add({
            targets: token,
            x: token.x + ((next.x - token.x) / len) * 18,
            y: token.y + ((next.y - token.y) / len) * 18,
            duration: 180,
          });
        }
      };
      container.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        arm();
      });
      this.stealChips.push(container);
      // Zaya has the green light: she arms her own steal. Nobody calls it —
      // but a tap on the other chip still overrides her, like any armed steal.
      const runnerId = this.runners.get(fromBase)?.getData('id') as string | undefined;
      if (
        runnerId !== undefined &&
        this.armedSteal === undefined &&
        hasGreenLight(getCharacter(runnerId)) &&
        Math.random() < QUIRKS.GREEN_LIGHT_GO
      ) {
        arm();
      }
    }
  }

  /** Gold belongs to the pitch and white to timing. The blue dot is the
   * player's only aiming mark, even during a power swing. */
  private showSwingCursor(): void {
    if (neverSwings(this.swinger())) return;
    this.swingCursor?.destroy();
    const dot = this.add.circle(0, 0, 7, 0x52e7ff).setStrokeStyle(3, COLORS.ink);
    this.swingCursor = this.add.container(0, 0, [dot]).setDepth(PLATE_VIEW.DEPTH + 6);
    this.positionSwingCursor();
  }

  /** Pointer -> plate coords on the frontal zone, clamped to the roam window.
   *  RAW screen coords on purpose: the rig ignores the 3/4 projection. */
  private cursorPlate(): PlateLoc {
    return clampToCursorRange(screenToPlate(this.lastScreenPointer));
  }

  /** Where mound-side callouts (pitch bands, ⚡ CRAZY) float: over the rig's
   *  distant pitcher while the plate view is up, over the world mound after. */
  private pitchCalloutPos(): Vec {
    if (this.rig.visible) {
      const a = this.rig.pitcherAnchor;
      return { x: a.x, y: a.y - PLATE_VIEW.PITCHER.H - 16 };
    }
    const mq = project(MOUND);
    return { x: mq.x, y: mq.y - 90 };
  }

  /** The mound-side theater for any juice special: callout + Spectacle fx +
   *  booth hype (all three specials share the crazyPitch announce moment). */
  private announceSpecialPitch(kind: 'crazy' | 'fireball' | 'freezeball', color: number): void {
    const p = this.pitchCalloutPos();
    const label =
      kind === 'crazy' ? '⚡ CRAZY PITCH!' : kind === 'fireball' ? '🔥 FIREBALL!' : '🧊 FREEZEBALL!';
    floatingText(this, p.x, p.y, label, color, 26);
    if (kind === 'crazy') crazyPitchFx(this, p.x, p.y);
    else if (kind === 'fireball') {
      fireballFx(this, p.x, p.y);
      audio.fireWhoosh();
    } else freezeballFx(this, p.x, p.y);
    this.callIt('crazyPitch', {}, 2);
  }

  private showSwingTarget(at: Vec): void {
    // On inside pitches, the tan bat and chalk can blend into the gold stroke.
    // Contrast on both edges keeps the target legible over every stance.
    this.ringOutline = this.add.circle(at.x, at.y, PLATE_VIEW.RING_R)
      .setStrokeStyle(9, COLORS.ink).setDepth(PLATE_VIEW.DEPTH + 3);
    this.ringTarget = this.add.circle(at.x, at.y, PLATE_VIEW.RING_R)
      .setStrokeStyle(4, COLORS.gold).setDepth(PLATE_VIEW.DEPTH + 4);
  }

  private positionSwingCursor(): void {
    if (!this.swingCursor) return;
    const p = plateToScreen(this.cursorPlate());
    this.swingCursor.setPosition(p.x, p.y);
  }

  private clearPitchVisuals(): void {
    this.batterIntro = false;
    this.swingChips?.setVisible(false);
    // The pitch is settled — the rig pitcher goes back to his ball-toss idle
    // (no-op when the rig is hidden or the toss already runs).
    this.rig.tossIdle();
    this.trailTimer?.remove();
    this.trailTimer = undefined;
    this.pitchFx?.destroy();
    this.pitchFx = undefined;
    this.ball?.destroy();
    this.ball = undefined;
    this.ballShadow?.destroy();
    this.ballShadow = undefined;
    this.ringShrink?.destroy();
    this.ringShrink = undefined;
    this.ringTarget?.destroy();
    this.ringTarget = undefined;
    this.ringOutline?.destroy();
    this.ringOutline = undefined;
    this.zoneGfx?.destroy();
    this.zoneGfx = undefined;
    this.swingCursor?.destroy();
    this.swingCursor = undefined;
    this.stealChips.forEach((c) => c.destroy());
    this.stealChips = [];
    this.powerBtn?.destroy();
    this.powerBtn = undefined;
  }

  /**
   * The kid whose swing THIS device is making.
   *
   * ★ NOT `this.batter` ON A NET GUEST. The guest bats the bottom half on a
   * seat whose `humanBats` flag is false (the flow flags are the host's), so
   * `netApplyHud` files the guest's own batter under `cpuBatter` and
   * `this.batter` is still whoever the host sent up last. Every per-kid rule
   * a local swing reads (Winnie's refusal, Yaz's blindfold and bump) asked
   * the wrong child there until two headless browsers were connected as host
   * and guest and the guest's Yaz was seen to bat with her eyes open.
   */
  private swinger(): Character {
    return this.battingSeat().humanBats ? this.batter : this.cpuBatter;
  }

  /** The flight ends at the sweet spot. Keep the ball and target at the
   * crossing while the local batter can still react. An earlier pitch's
   * tween must never take a new pitch on the batter's behalf. */
  private ballAtPlate(ball: Phaser.GameObjects.Arc): void {
    if (this.ball !== ball || this.swung || this.phase !== 'pitching') return;
    this.trailTimer?.remove();
    this.trailTimer = undefined;
    if (this.spectator || neverSwings(this.swinger())) this.resolvePlayerSwing('miss', true);
  }

  private aimedTiming() {
    // A network guest sends swing type and signed timing, without a rally bonus.
    const rally = this.rallyCapOn && !(this.matchType === 'net' && this.netRole === 'guest');
    return timingForSwing(getSwingTiming(this.mode), this.swingType, rally);
  }

  /** Check the same decision on a press and on a frame with no input. */
  private checkSwing(tapped: boolean): void {
    if (this.phase !== 'pitching' || this.swung || this.spectator || !this.localHumanBats()) return;
    const error = this.time.now - this.pitchStart - this.pitchTravelMs;
    if (!tapped && error <= 0) return;
    // Winnie has never swung the bat. The tap is heard, and declined.
    if (neverSwings(this.swinger())) {
      if (tapped && !this.declinedSwing) {
        this.declinedSwing = true;
        floatingText(this, PLATE_VIEW.BATTER.X, PLATE_VIEW.BATTER.Y - PLATE_VIEW.BATTER.H, 'I WAIT FOR A WALK!', COLORS.white, 23);
      }
      return;
    }
    // Re-read the live selection, including changes made during flight.
    const aimed = this.features.battingCursor && this.pitchPlan;
    const timing = aimed ? this.aimedTiming() : TIMING;
    const input = swingInput(error, timing, tapped);
    if (input === 'take') return this.resolvePlayerSwing('miss', true);
    if (input === 'wait') {
      this.ringShrink?.setAlpha(1 - error / timing.CONTACT);
      return;
    }
    this.swung = true;
    if (aimed) this.resolvePlayerSwingAimed(error, this.cursorPlate(), input);
    else this.resolvePlayerSwing(blindSwingBand(this.swinger(), input), false, input);
  }

  /** Public headless hook (main mode): swing with the cursor at `cursor`. */
  resolvePlayerSwingAimed(errorMs: number, cursor: PlateLoc, timed = bandFromError(errorMs, this.aimedTiming())): void {
    // Net guest: the timing resolved HERE, on this device — ship the numbers,
    // show local feedback, and let the host resolve the contact.
    if (this.matchType === 'net' && this.netRole === 'guest') {
      this.phase = 'resolving';
      this.swung = true;
      this.clearPitchVisuals();
      const powered = this.armedPower;
      this.armedPower = false;
      this.animateSwing(timed === 'miss');
      this.showBandFeedback(timed);
      this.guestSend({
        t: 'swing',
        errorMs,
        cursor,
        swingType: this.swingType,
        spend: powered ? 'powerSwing' : undefined,
        steal: this.armedSteal,
      });
      return;
    }
    const plan = this.pitchPlan!;
    this.phase = 'resolving';
    this.swung = true;
    this.clearPitchVisuals();

    const powered = this.armedPower;
    this.armedPower = false;
    const { swing, band } = resolveContactAimed({
      band: blindSwingBand(this.batter, timed),
      errorMs,
      cursor,
      plan,
      batter: this.inMoment(this.batter),
      pitcher: this.fieldingSeat().pitcher!,
      rng: () => Math.random(),
      boost: { power: powered },
      swingType: this.swingType,
      geo: this.geo,
    });
    this.animateSwing(swing.kind === 'strike'); // same tick as the tap — no felt latency
    this.showBandFeedback(band, timed, { error: errorMs, cursor, ball: plan.actual, inZone: plan.inZone });
    if (band === 'perfect') this.gainJuiceSeat(this.battingSeat(), 'perfectSwing', this.batter.ability);

    if (swing.kind !== 'inPlay') {
      if (swing.kind === 'strike') audio.whiff();
      else audio.crack();
      this.applyAndContinue({ kind: swing.kind, bases: 0, description: swing.description });
      return;
    }
    audio.crack();
    if (swing.launch.homer) {
      this.hitPause(() => {
        this.flyHitBall();
        screenShake(this, SHAKE.homer);
        this.gainJuiceSeat(this.battingSeat(), 'homer', this.batter.ability);
        if (powered && this.batter.ability === 'calls_shot') this.callIt('calledShot', {}, 2);
        else this.callIt('homer', { name: this.batter.name }, 2);
        this.applyAndContinue({ kind: 'hit', bases: 4, description: 'HOME RUN! 💥' });
      });
      return;
    }
    this.hitPause(() => {
      screenShake(this, SHAKE.single);
      this.beginLivePlay('offense', swing.launch);
    });
  }

  private resolvePlayerSwing(band: SwingBand, took: boolean, timed = band): void {
    // On a take the ball is AT the plate right now — remember where, so the
    // resting-ball feedback can sit exactly there after the visuals clear.
    const takenAt = took && this.ball ? { x: this.ball.x, y: this.ball.y } : undefined;
    // Net guest (kid mode): ship the band (or the take) — host resolves.
    if (this.matchType === 'net' && this.netRole === 'guest') {
      this.phase = 'resolving';
      this.clearPitchVisuals();
      if (took) {
        if (takenAt) this.showRestingBall(takenAt.x, takenAt.y);
        this.guestSend({ t: 'swing', swingType: this.swingType, steal: this.armedSteal }); // no data = take
        return;
      }
      const shown = this.pitchIsWild ? wildSwingBand(band) : band;
      this.animateSwing(shown === 'miss');
      this.showBandFeedback(shown, timed);
      this.guestSend({ t: 'swing', band, swingType: this.swingType, steal: this.armedSteal });
      return;
    }
    this.phase = 'resolving';
    this.clearPitchVisuals();

    if (took) {
      if (takenAt) this.showRestingBall(takenAt.x, takenAt.y);
      if (this.pitchIsWild) {
        if (this.hitByPitch(this.batter)) {
          this.applyAndContinue({ kind: 'ball', bases: 0, description: 'Hit by the pitch! Free base!' });
          return;
        }
        // Good eye! Letting a wild one go is a ball.
        this.scoreboard.umpCall('BALL!', BALL_GREEN);
        this.applyAndContinue({ kind: 'ball', bases: 0, description: 'Ball! Good eye!' });
      } else {
        this.scoreboard.umpCall('STRIKE!', COLORS.red);
        this.applyAndContinue({ kind: 'strike', bases: 0, description: 'Strike! (took it)' });
      }
      return;
    }

    // Chasing a wild pitch caps the swing — the telegraph is the lesson.
    if (this.pitchIsWild) band = wildSwingBand(band);

    // GOLDLOG: keep this exact statement order. showBandFeedback creates a
    // Phaser Text whose canvas texture key draws Math.random (UUID) — moving
    // it across resolveContact shifts the seeded rng stream and breaks the
    // byte-identical fingerprint. The whiff animation keys off the contact band.
    this.animateSwing(band === 'miss');
    this.showBandFeedback(band, timed);

    const outcome = resolveContact(band, this.inMoment(this.batter), this.fieldingSeat().pitcher!, () => Math.random(), this.geo);
    if (outcome.kind !== 'inPlay') {
      if (outcome.kind === 'strike') audio.whiff();
      else audio.crack();
      this.applyAndContinue({ kind: outcome.kind, bases: 0, description: outcome.description });
      return;
    }
    // Contact! Homers keep the classic celebration; everything else goes live.
    audio.crack();
    if (outcome.launch.homer) {
      this.hitPause(() => {
        this.flyHitBall();
        screenShake(this, SHAKE.homer);
        this.applyAndContinue({ kind: 'hit', bases: 4, description: 'HOME RUN! 💥' });
      });
      return;
    }
    this.hitPause(() => {
      screenShake(this, SHAKE.single);
      this.beginLivePlay('offense', outcome.launch);
    });
  }

  /** A fair ball replaces the steal with live running. The guest keeps
   *  its choice until the host confirms contact or settles the pitch. */
  private onLiveContact(): void {
    this.stealOffUntil = this.armedSteal === undefined ? 0 : this.time.now + FLOW.NEW_BATTER_MS;
    this.armedSteal = undefined;
  }

  /**
   * Net host, OUR runner going against the friend's defence: the race waits for
   * their 🚨 tap, which is timed on THEIR device. Parks the settle exactly like
   * netWaitFor's other two seams and re-enters applyAndContinue with the
   * reaction in hand; silence past the window is simply no reaction.
   */
  private netParkStealRace(result: AtBatResult): boolean {
    if (this.netStealReactMs !== undefined) return false; // resumed — carry on
    if (this.matchType !== 'net' || this.netRole !== 'host') return false;
    const from = this.armedSteal;
    if (from === undefined || !this.features.steals) return false;
    if (!this.seatIsRemote(this.fieldingSeat()) || !this.runners.has(from)) return false;
    const applied = applyAtBat(this.halfState, result);
    if (!liveStealPitch(result.kind, applied)) return false;
    this.netStealTap = undefined;
    this.hostCast({ t: 'stealRace', from });
    this.setView('wide'); // the race is at the bases
    const go = (reactMs: number) => {
      this.netStealReactMs = reactMs;
      this.applyAndContinue(result);
    };
    this.netWaitFor(
      'stealTap',
      () => go(this.netStealTap ?? STEAL_REACT.WINDOW_MS),
      () => go(STEAL_REACT.WINDOW_MS),
      NET.STEAL_TAP_WAIT_MS
    );
    return true;
  }

  private applyAndContinue(result: AtBatResult): void {
    if (this.netParkStealRace(result)) return;
    const stealReactMs = this.netStealReactMs;
    this.netStealReactMs = undefined;
    const prevBatter = this.batter;
    const seat = this.battingSeat();
    const applied = applyAtBat(this.halfState, result);
    this.halfState = applied.state;
    // Same batter, next pitch: the swing cards come back for the next pick.
    if (!applied.batterDone) this.swingChips?.setVisible(true);
    // Batting practice: outs never stick, so the half never ends.
    if (this.practice) this.halfState = { ...this.halfState, outs: 0 };
    if (applied.runsScored > 0) seat.score += applied.runsScored;

    const walked = result.kind === 'ball' && applied.batterDone;
    // The defending pitcher charges off striking this batter out.
    if (result.kind === 'strike' && applied.batterOut) {
      this.gainJuiceSeat(this.fieldingSeat(), 'strikeoutThrown');
      this.callIt('strikeoutSwinging', { name: prevBatter.name });
    }
    this.boxPitch(prevBatter.id, result, applied);
    // Stat feed: a completed non-walk AB, and homers. (Runs on live plays
    // arrive via the 'score' event; a homer's runs are known right here —
    // batter + everyone who was aboard.) The game-line tally always runs;
    // the season feed stays gated on the recording seat.
    if (applied.batterDone && !walked) {
      const events: StatEvent[] = [{ t: 'atBat', kid: prevBatter.id }];
      if (result.kind === 'hit') {
        events.push({ t: 'hit', kid: prevBatter.id, homer: result.bases >= 4 });
        if (result.bases >= 4) {
          events.push({ t: 'run', kid: prevBatter.id });
          for (const token of this.runners.values()) {
            events.push({ t: 'run', kid: token.getData('id') as string });
          }
        }
      }
      if (this.seasonGame && seat.recordsStats) seat.stats.push(...events);
    }

    // An armed steal races the catcher on a strike or a (non-walk) ball;
    // fouls and balls-four are dead — the runner scampers back.
    if (this.armedSteal !== undefined && this.features.steals) {
      const from = this.armedSteal;
      this.armedSteal = undefined;
      const token = this.runners.get(from);
      if (token && liveStealPitch(result.kind, applied)) {
        this.setView('wide'); // the race is at the bases
        const runner = getCharacter(token.getData('id') as string);
        const catcher = getCharacter(this.fieldAssignment.find((a) => a.position === 'C')!.charId);
        const safe = rollSteal(
          {
            runnerSpeed: runner.stats.speed,
            edge: stealEdgeFor(runner),
            catcherArm: catcher.stats.pitching,
            pitchKind: this.pitchPlan?.kind ?? null,
            // Net: the remote defender's own reaction (undefined vs the CPU).
            reactBonus: stealReactMs !== undefined ? stealReactBonus(stealReactMs) : undefined,
          },
          () => Math.random()
        );
        if (!safe && neverTagged(runner)) {
          this.slipTheTag(from, token, runner);
        } else {
          this.halfState = applySteal(this.halfState, from, safe).state;
          this.animateSteal(from, token, safe);
        }
      } else if (token && result.kind !== 'hit') {
        // Dead ball — sneak back to the bag. On a homer the runner heads home.
        const p = project(basePos(from));
        this.tweens.add({ targets: token, x: p.x, y: p.y - 6, duration: 220 });
      }
    }

    // Baserunning animation, driven by the reducer's movement list (hit or walk).
    let runDelay = 0;
    if (applied.movements.length > 0) {
      this.setView('wide'); // runners moving — show the bases
      runDelay = this.animateBaserunning(applied.movements, prevBatter);
      this.removeBatter();
    }

    if (applied.runsScored > 0) {
      audio.cheer();
      if (result.bases >= 4 && this.mode === 'kid') this.callIt('homer', { name: prevBatter.name }, 2);
    }
    if (walked) this.callIt('walk', {}, 2);

    const color =
      result.kind === 'hit'
        ? COLORS.gold
        : result.kind === 'ball'
          ? BALL_GREEN
          : result.kind === 'foul'
            ? COLORS.white
            : COLORS.red;
    if (result.kind === 'foul') this.scoreboard.umpCall('FOUL!', COLORS.white);
    const struckOut = result.kind === 'strike' && applied.batterOut;
    // The K'd kid turns to the camera and slumps.
    if (struckOut) this.rig.reactBatter('upset', ANIM.REACT_HOLD_MS);
    const plunked = result.description.startsWith('Hit by the pitch');
    let msg = walked ? (plunked ? 'HIT BY THE PITCH!' : 'WALK!') : struckOut ? 'STRIKEOUT!' : result.description;
    if (applied.runsScored > 0)
      msg += `\n+${applied.runsScored} RUN${applied.runsScored > 1 ? 'S' : ''}!`;
    const big = walked || struckOut || applied.runsScored > 0;
    this.flashAnnounce(msg, color, big ? FLOW.BIG_BANNER_HOLD_MS : FLOW.BANNER_HOLD_MS);
    this.refreshHud();
    this.hostCast({ t: 'atBat', result, movements: applied.movements, hud: this.hudSnap() });
    this.hostCast({
      t: 'settle',
      hud: this.hudSnap(),
      next: isHalfOver(this.halfState) ? 'half' : applied.batterDone ? 'batter' : 'pitch',
    });

    // The invariant: whatever banner is up must finish before the next beat.
    const floor = big ? FLOW.BIG_BANNER_HOLD_MS : FLOW.BETWEEN_PITCH_MS;
    const baseDelay =
      applied.movements.length > 0
        ? Math.max(FLOW.AFTER_PLAY_MS, floor, runDelay + FLOW.RUN_SETTLE_PAD_MS)
        : floor;
    // Only a pitch-to-the-same-batter gets the ceremony, and it eats the TAIL of
    // baseDelay rather than following it (see ceremonyMs). A hidden rig (wide
    // view after a ball in play) has nothing to animate, so that beat is unchanged.
    const ceremony =
      !isHalfOver(this.halfState) && !applied.batterDone && this.rig.visible ? this.ceremonyMs : 0;
    this.time.delayedCall(Math.max(0, baseDelay - ceremony), () => {
      if (ceremony) {
        this.ceremonyThen(() => this.throwPitch());
        return;
      }
      if (applied.batterDone) seat.lineupIdx += 1;
      if (isHalfOver(this.halfState)) {
        this.endHalf();
      } else if (applied.batterDone) {
        this.nextPlayerBatter();
      } else {
        this.ceremonyThen(() => this.throwPitch());
      }
    });
  }

  /** Sprint the stealing runner to the next bag (or fade them on the out). */
  private animateSteal(
    from: 1 | 2,
    token: Phaser.GameObjects.Container,
    safe: boolean,
    cpuRunner = false,
    onTag?: () => void
  ): void {
    // Net: the guest plays the same dash off this (it never rolls a race), and
    // as a mirror it must not bank juice or box lines — the next HudSnap does.
    this.hostCast({ t: 'steal', from, safe });
    const mirror = this.matchType === 'net' && this.netRole === 'guest';
    const runnerId = token.getData('id') as string;
    this.stealDash = safe ? { to: from + 1, id: runnerId } : undefined;
    this.runners.delete(from);
    const to = project(basePos(from + 1));
    const img = token.getAt(1) as Phaser.GameObjects.Image;
    const cycle = runCycle(this, img, token.getData('id') as string);
    img.setFlipX(to.x < token.x);
    // Replay the catcher's throw on the same clock as the runner. A close
    // play reads correctly whether the throw wins or arrives just late.
    const { DASH_MS, THROW_MS, TAG_MARGIN_MS } = STEAL_REACT;
    const home = project(basePos(4));
    const ball = this.add.circle(home.x, home.y - 8, 6, COLORS.white)
      .setStrokeStyle(2, COLORS.ink).setDepth(token.depth + 1);
    this.tweens.add({
      targets: ball,
      x: to.x,
      y: to.y - 6,
      delay: DASH_MS - THROW_MS + (safe ? TAG_MARGIN_MS : -TAG_MARGIN_MS),
      duration: THROW_MS,
      onComplete: () => ball.destroy(),
    });
    // BB2001-style motion streak: fading dots along the whole dash path make
    // the race readable at a glance (rng-free — circles + tweens only).
    const T = FX.STEAL_TRAIL;
    const trail = this.time.addEvent({
      delay: T.EVERY_MS,
      loop: true,
      callback: () => {
        const dot = this.add.circle(token.x, token.y - 4, T.R, COLORS.gold, 0.45).setDepth(token.depth - 1);
        this.tweens.add({
          targets: dot,
          alpha: 0,
          scale: 0.4,
          duration: T.LIFE_MS,
          onComplete: () => dot.destroy(),
        });
      },
    });
    this.tweens.add({
      targets: token,
      x: to.x,
      y: to.y - 6,
      duration: DASH_MS,
      ease: 'Sine.inOut',
      onComplete: () => {
        trail.remove();
        cycle.stop(true);
        img.setFlipX(false);
        onTag?.();
        // Color/SFX read from the PLAYER's point of view.
        if (safe) {
          floatingText(this, GAME_WIDTH / 2, HUD.STRIP.TOP - 48, stealCall(from, true), cpuRunner ? COLORS.red : COLORS.gold, 28);
          this.tweens.add({ targets: img, scaleY: img.scaleY * 0.85, yoyo: true, duration: 90 });
          this.runners.set(from + 1, token);
          if (this.stealDash?.id === runnerId) this.stealDash = undefined;
          if (!mirror) {
            this.tallyBox({ t: 'sb', kid: runnerId });
            this.gainJuice(cpuRunner ? 'cpu' : 'player', 'steal');
          }
          this.callIt('stealSafe', { name: getCharacter(token.getData('id') as string).name });
          if (cpuRunner) audio.whiff();
          else audio.cheer();
        } else {
          floatingText(this, GAME_WIDTH / 2, HUD.STRIP.TOP - 48, stealCall(from, false), cpuRunner ? COLORS.gold : COLORS.red, 24);
          this.callIt('stealCaught', {});
          screenShake(this, 3);
          if (cpuRunner) audio.cheer();
          else audio.whiff();
          this.tweens.add({
            targets: token,
            alpha: 0,
            y: token.y - 10,
            duration: 320,
            delay: 150,
            onComplete: () => token.destroy(),
          });
        }
        this.refreshHud();
      },
    });
  }

  // --- Animated baserunning -----------------------------------------------
  /** Move the kids around the bases per the reducer's movements. Returns the duration. */
  private animateBaserunning(movements: RunnerMove[], batter: Character): number {
    const next = new Map<number, Phaser.GameObjects.Container>();
    let maxBases = 0;

    for (const m of movements) {
      maxBases = Math.max(maxBases, m.toBase - m.fromBase);
      // The batter (fromBase 0) gets a fresh runner at home; others already exist.
      let token = m.fromBase === 0 ? this.makeRunner(batter) : this.runners.get(m.fromBase);
      if (!token) token = this.makeRunner(batter); // safety
      this.runners.delete(m.fromBase);
      const img = token.getAt(1) as Phaser.GameObjects.Image; // [0]=shadow, [1]=kid
      const runnerId = token.getData('id') as string;

      // Each leg flips the sprite to face its direction of travel.
      const legs: Array<{
        x: number;
        y: number;
        duration: number;
        ease: string;
        onStart?: () => void;
      }> = [];
      let fromP = project(basePos(m.fromBase));
      for (let b = m.fromBase + 1; b <= m.toBase; b++) {
        const p = project(basePos(b));
        const facesLeft = p.x < fromP.x;
        legs.push({
          x: p.x,
          y: p.y,
          duration: RUNNER_TWEEN_MS,
          ease: 'Sine.inOut',
          onStart: () => img.setFlipX(facesLeft),
        });
        fromP = p;
      }

      const scored = m.toBase >= 4;
      if (legs.length > 0) {
        // Real run frames + a small bob while the container travels.
        const cycle = runCycle(this, img, runnerId);
        const bounce = this.tweens.add({
          targets: img,
          y: -3,
          duration: RUNNER_TWEEN_MS / 2,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.inOut',
        });
        this.tweens.chain({
          targets: token,
          tweens: legs,
          onComplete: () => {
            cycle.stop(true);
            bounce.stop();
            img.y = 0;
            img.setFlipX(false);
            if (scored) {
              squashHop(this, img, { height: 20 });
              burst(this, project(HOME).x, project(HOME).y - 20, COLORS.gold, 14);
              this.time.delayedCall(520, () => token!.destroy());
            } else {
              this.tweens.add({ targets: img, scaleY: img.scaleY * 0.85, yoyo: true, duration: 90 });
            }
          },
        });
      }
      if (!scored) next.set(m.toBase, token);
    }

    this.runners = next;
    return maxBases * RUNNER_TWEEN_MS;
  }

  /** A baserunner = the actual kid (over a ground shadow), in a container. */
  private makeRunner(char: Character): Phaser.GameObjects.Container {
    const hq = project(HOME);
    const c = this.add.container(hq.x, hq.y - 6).setDepth(40);
    const shadow = groundShadow(this, 0, 4, 42);
    // A solid team oval distinguishes runners from defenders even during
    // slides, when the shirt is barely visible. Keep the image at index 1.
    const team = this.battingSeat().identity;
    if (team) {
      const color = Phaser.Display.Color.HexStringToColor(UNIFORM_COLORS[team.color].jersey);
      shadow.setFillStyle(color.color, 0.95).setStrokeStyle(2, COLORS.white);
    }
    const img = this.add.image(0, 0, poseKey(char.id, 'stand')).setOrigin(0.5, 0.92);
    img.setScale((RUNNER_H * depthScale(HOME)) / img.height);
    c.add([shadow, img]);
    c.setData('id', char.id);
    return c;
  }

  private clearRunners(): void {
    this.runners.forEach((t) => t.destroy());
    this.runners.clear();
  }

  /** Arc the hit ball out toward the outfield; distance scales with the hit. */
  /**
   * The contact frame: hold the rig for a beat at bat-meets-ball with a white
   * pop, THEN run the cut/celebration. Never pauses the sim clock — the live
   * play (or homer flight) simply starts a beat later.
   */
  private hitPause(then: () => void): void {
    const ms = PLATE_VIEW.HIT_PAUSE_MS;
    if (ms <= 0 || this.viewMode !== 'close') {
      then();
      return;
    }
    this.cameras.main.flash(ms + 50, 255, 255, 255);
    this.time.delayedCall(ms, then);
  }

  /** The classic homer celebration: cut wide, run the full Spectacle show. */
  private flyHitBall(): void {
    this.setView('wide'); // watch it go
    homerSpectacle(
      this,
      { x: project(HOME).x, y: project(HOME).y - 26 },
      { x: 360 + Math.random() * 240, y: -70 }
    );
  }

  // --- Live plays: interactive fielding & baserunning ----------------------

  /**
   * Decide who stands where for this half (index 0 = the pitcher), then hand
   * the assignment to the view to stand the nine kids up.
   */
  private buildDefense(): void {
    const defendingIds = this.fieldingSeat().team;
    const pitcher = this.fieldingSeat().pitcher!;
    const plan = this.fieldingSeat().plan;
    if (plan) {
      // The lineup plan says exactly who stands where.
      const byPos = new Map<PositionId, string>();
      for (const [id, pos] of Object.entries(plan.positions)) byPos.set(pos, id);
      this.fieldAssignment = [
        { position: 'P' as PositionId, charId: byPos.get('P') ?? pitcher.id },
        ...POSITION_ORDER.map((position) => ({
          position,
          charId: byPos.get(position) ?? defendingIds[0],
        })),
      ];
    } else {
      // Draft order, with the kids whose story names a position standing in it
      // (Sonny catches; `quirks.storyPosts`). The same order for any other nine.
      const others = storyPosts(POSITION_ORDER, defendingIds.filter((id) => id !== pitcher.id));
      this.fieldAssignment = [
        { position: 'P' as PositionId, charId: pitcher.id },
        ...POSITION_ORDER.map((position, i) => ({ position, charId: others[i % others.length] })),
      ];
    }

    this.liveView.buildDefense(this.fieldAssignment);
  }

  /** Contact! Hand the play to the sim and switch input modes. */
  private beginLivePlay(mode: 'defense' | 'offense', launch: Launch): void {
    this.onLiveContact();
    const batterChar = mode === 'offense' ? this.batter : this.cpuBatter;
    const baseRunners: Array<{ base: 1 | 2 | 3; charId: string; speed: number; untaggable?: boolean }> = [];
    for (const [base, token] of this.runners) {
      const id = token.getData('id') as string;
      const kid = getCharacter(id);
      baseRunners.push({
        base: base as 1 | 2 | 3,
        charId: id,
        speed: kid.stats.speed,
        ...(neverTagged(kid) ? { untaggable: true } : {}),
      });
    }

    // Armed juice spends modify THIS play's params only.
    let params = this.liveParams;
    const turbo = mode === 'offense' && this.armedTurbo;
    if (turbo) {
      this.armedTurbo = false;
      floatingText(this, project(HOME).x, project(HOME).y - 80, '💨 TURBO LEGS!', COLORS.gold, 30);
    }
    if (mode === 'defense' && this.armedGlove) {
      this.armedGlove = false;
      params = {
        ...params,
        playerErrorMult: 0,
        assistBlend: JUICE.GLOVE_BLEND,
        catchRadius: params.catchRadius + JUICE.GLOVE_REACH_BONUS,
        pickupRadius: params.pickupRadius + JUICE.GLOVE_REACH_BONUS,
      };
      floatingText(this, project(HOME).x, project(HOME).y - 80, '🧤 GOLDEN GLOVE!', COLORS.gold, 30);
    }
    this.activeLiveParams = params;

    this.livePlay = startLivePlay({
      mode,
      launch,
      batter: {
        charId: batterChar.id,
        speed: batterChar.stats.speed,
        ...(neverTagged(batterChar) ? { untaggable: true } : {}),
      },
      baseRunners,
      // Each kid fields with their own legs, glove, arm and habits.
      defense: this.fieldAssignment.map((a) => this.fielderFor(a)),
      outs: this.halfState.outs,
      params,
      geo: this.geo,
      alignment: this.fieldAlignment(),
    });
    if (turbo) boostRunners(this.livePlay);
    this.hostCast({
      t: 'liveStart',
      mode,
      launch,
      assignment: this.fieldAssignment,
      batter: { charId: batterChar.id, speed: batterChar.stats.speed },
      baseRunners,
      outs: this.halfState.outs,
      frame: snapshotLive(this.livePlay),
    });
    this.lastNetFrameAt = this.time.now;
    this.setView('wide'); // ball's in play — whole field, fast
    this.phase = mode === 'defense' ? 'fielding' : 'running';
    this.pressAt = this.lastPointerAt = -Infinity;
    this.pendingThrow = undefined;
    this.pendingDive = false;
    this.pendingRun = false;
    this.pendingSend = undefined;
    this.pendingHold = undefined;
    this.pendingQueue = undefined;
    this.charging = false;
    this.throwDecisionMs = 0;
    // Fresh replay recording for this play.
    this.replayFrames = [];
    this.playHighlights = newHighlights();
    this.highlightAt = 0;
    this.replayThrow = undefined;
    this.replaying = false;
    this.replayed = false;

    // Sprite setup is the view's job: it wraps the settled runner tokens, adds
    // the batter's fresh token, and raises the ball/marker/rings/GO chrome.
    this.removeBatter();
    const batterToken = this.makeRunner(batterChar);
    const firstPlay = mode === 'defense' ? this.firstFieldPlay : this.firstRunPlay;
    if (mode === 'defense') this.firstFieldPlay = false;
    else this.firstRunPlay = false;
    this.liveView.beginPlay(this.livePlay, {
      runnerTokens: this.runners,
      batterToken,
      batterId: batterChar.id,
      manualBaserunning: this.features.manualBaserunning,
      firstPlay,
    });
    this.runners = new Map(); // rebuilt from the outcome at settle
  }

  /** The cue and the keyboard shortcut must agree on the same base. */
  private suggestedThrow(play: LivePlayState) {
    const power = LIVE.QUICK_THROW_POWER;
    const speed = this.liveParams.throwSpeedMin +
      power * (this.liveParams.throwSpeedMax - this.liveParams.throwSpeedMin);
    return { base: chooseThrowTarget(play, speed), power };
  }

  /** Golden Glove and the Cannon's arm both protect against wild throws. */
  private throwErrorRisk(): boolean {
    const holder = this.livePlay?.ball.heldBy;
    const cannon = holder == null ? 1 : this.livePlay?.fielders[holder]?.cannon ?? 1;
    return cannon <= 1 && (this.activeLiveParams ?? this.liveParams).playerErrorMult > 0;
  }

  /** The same fresh-input condition gates both steering and its feedback. */
  private steeringNow(): boolean {
    if (!this.livePlay) return false;
    const down = !this.remoteActs() && this.input.activePointer.isDown && Number.isFinite(this.pressAt);
    return pointerSteers(this.livePlay, this.lastPointer, down, this.time.now - this.lastPointerAt,
      (this.activeLiveParams ?? this.liveParams).pickupRadius, this.holderAtInput);
  }

  /** Wait until the ball is on the ground before inviting a spend. */
  private runningBoostAvailable(): boolean {
    const play = this.livePlay;
    return this.matchType === 'solo' && !this.spectator && this.features.manualBaserunning &&
      this.phase === 'running' && play?.phase === 'live' && play.mode === 'offense' &&
      !play.flyCaught && play.ball.phase !== 'flight' &&
      play.runners.some(r => r.done === null && !r.returning && r.to > r.from);
  }

  /** Give one cue for the action the local player can take right now. */
  private updateCoach(): void {
    // These choices affect the next pitch or contact. Once play starts
    // they must not steal a drag or open the bullpen during a live throw.
    this.reliefBtn?.setVisible(!!this.pitchSelect);
    if (this.spendChips) {
      const racing = this.runningBoostAvailable();
      this.spendChips.setVisible((!this.livePlay || racing) && !this.reliefOverlay && !this.replaying);
      // Keep confirmations in place even when the menu closes. The glove
      // is the only defensive boost and always gets a direct tap.
      const open = this.showExtraBoosts || !this.localHumanBats();
      for (const chip of this.spendChips.list as Phaser.GameObjects.Container[]) {
        chip.setVisible(racing
          ? chip.getData('boost') === 'turboLegs' &&
            (this.livePlay?.turbo || canSpend(this.deviceSeat().juice, 'turboLegs'))
          : open || chip.getData('armed'));
      }
    }
    let text = '';
    let y = 146;
    let throwPower: number | undefined;
    this.demoHand.setVisible(false);
    if (!this.spectator && !this.replaying && !this.stealTap) {
      if (this.localHumanBats() && (this.batterIntro || this.phase === 'pitching')) {
        const batter = this.swinger();
        const waits = neverSwings(batter);
        const cursor = this.features.battingCursor && this.features.pitchSelection;
        const wild = this.phase === 'pitching' && !this.pitchPlan && this.pitchIsWild;
        text = batPrompt(batter, cursor, wild);
        if (this.phase === 'pitching' && !waits && !wild && this.ringTarget) {
          if (!this.demonstratedBat) {
            this.demoPitch = this.pitchStart;
            this.demonstratedBat = true;
          }
          if (this.demoPitch === this.pitchStart) {
            // Approach the edge, never cover the ball or the sweet spot.
            const t = Phaser.Math.Clamp((this.time.now - this.pitchStart) / this.pitchTravelMs, 0, 1);
            this.demoHand.setVisible(true).setPosition(
              this.ringTarget.x + 48 * (1 - t), this.ringTarget.y + PLATE_VIEW.RING_R + 35 * (1 - t)
            );
          }
        }
      } else if (this.phase === 'aiming' && !this.remoteActs()) {
        const cue = moundCue(this.autoThrowTimer?.getElapsed() ?? 0, this.features.pitchSelection, this.selectedPitch?.autoAim);
        this.ringShrink?.setScale(cue.scale).setStrokeStyle(5, cue.ready ? BALL_GREEN : COLORS.white);
        this.ringTarget?.setAlpha(cue.late ? 0.35 : 1)
          .setFillStyle(cue.ready ? BALL_GREEN : COLORS.ink, cue.ready ? 1 : this.selectedPitch ? 0.6 : 0);
        this.ringOutline?.setVisible(!cue.late);
        if (!this.releasedManually && !cue.late && this.ringTarget) {
          // Let the hand approach the ring and tap its edge on green.
          // A timeout leaves this demonstration available next pitch.
          const r = PLATE_VIEW.METER_RING.R;
          const offset = cue.ready ? r : r * cue.scale;
          this.demoHand.setVisible(true).setPosition(this.ringTarget.x, this.ringTarget.y + offset);
        }
        text = cue.prompt;
      } else if (this.pitchReview && this.viewMode === 'close') {
        text = this.pitchReviewTip;
      } else if (this.phase === 'running' && this.localHumanBats() && this.time.now < this.stealOffUntil) {
        text = 'BALL IN PLAY · STEAL OFF';
        y = HUD.ANNOUNCER.CY;
      } else if (this.phase === 'fielding' && !this.remoteActs() && this.livePlay) {
        const play = this.livePlay;
        y = HUD.STRIP.TOP - 38;
        // Catches and relay receptions grant possession without a pickup event.
        // Keep the rings in sync with the local prompt, including network frames.
        if (play.ball.phase !== 'held') this.liveView.hideBaseRings();
        if (play.ball.phase === 'held') {
          const target = this.charging ? this.chargeBase : play.carryTo ?? this.suggestedThrow(play).base;
          this.liveView.showBaseRings();
          const carrier = play.ball.heldBy === null ? undefined : play.fielders[play.ball.heldBy];
          if (carrier && dist(carrier.pos, basePos(target)) <= RUN2.SAFE_RADIUS) {
            text = `COVERING ${bagName(target)} · WAIT FOR THE TAG`;
          } else if (canCarryTo(play, target)) {
            text = this.charging ? `LET GO TO RUN TO ${bagName(target)}` : play.carryTo
              ? `RUNNING TO ${bagName(target)}!` : `TAP ${bagName(target)} TO RUN THERE`;
          } else if (this.charging) {
            throwPower = (this.time.now - this.chargeStart) / LIVE.THROW_METER_MS;
            text = `${bagName(this.chargeBase)} · ${throwPrompt(throwPower, this.throwErrorRisk())}`;
          } else {
            throwPower = 0;
            text = this.input.activePointer.isDown
              ? `LIFT FIRST · THEN TAP ${bagName(target)} TO THROW`
              : `TAP ${bagName(target)} TO THROW · HOLD FOR POWER`;
          }
          this.liveView.aimCharge(target, this.charging && throwPower !== undefined
            ? throwBand(throwPower, this.throwErrorRisk()) : undefined);
        } else if (play.ball.phase === 'flight' || play.ball.phase === 'rolling') {
          const fielder = getCharacter(play.fielders[play.active].charId);
          text = play.wildLoose ? 'OOPS! WILD THROW · DRAG TO GET IT'
            : chasePrompt(fielder.name, this.steeringNow(), this.liveParams.assist, play.ball.phase === 'flight');
        }
      }
    }
    if (throwPower === undefined) this.liveView.releaseCharge();
    else this.liveView.showThrowMeter(throwPower, this.throwErrorRisk(), y,
      this.charging ? 0 : this.throwDecisionMs / LIVE.THROW_DECISION_MS);
    const chip = this.coach;
    chip.container.setVisible(!!text);
    if (text && (text !== chip.label.text || this.coachY !== y)) {
      this.coachY = y;
      chip.setText(text);
      row([chip.container], { centerX: GAME_WIDTH / 2, y });
    }
  }

  /** The per-frame heartbeat of a live play. Everything sim-owned is placed here. */
  update(_time: number, delta: number): void {
    if (this.matchType === 'net') {
      activeSession()?.tick(this.time.now);
      // A channel lost mid-live-play pauses once the CPU finishes the play.
      if (this.netLost && !this.livePlay && !this.pauseRequested && this.phase !== 'ended') {
        this.netWaitPause();
      }
    }
    this.pitchSelect?.countdown(this.pitchAutoPick?.getRemainingSeconds() ?? 0);
    this.checkSwing(false); // both seats own the timing on their own device
    if (this.swingCursor && this.phase === 'pitching') this.positionSwingCursor();
    if (this.matchType === 'net' && this.netRole === 'guest') {
      this.netGuestUpdate();
      return; // guests NEVER step the sim — frames arrive by wire
    }
    if (this.replaying) {
      this.stepReplay(delta);
      return;
    }
    if (!this.livePlay || this.livePlay.phase === 'done') return;

    // A solo pickup gets one short decision beat before the race resumes.
    // Keep the charge meter live. A release or a deliberate carry resumes
    // immediately, without advancing the ball or runners by the waiting time.
    if (this.throwDecisionMs > 0) {
      const carrying = !this.charging && this.input.activePointer.isDown &&
        this.holderAtInput === this.livePlay.ball.heldBy && this.steeringNow();
      if (!this.pendingThrow && !carrying) {
        this.throwDecisionMs = Math.max(0, this.throwDecisionMs - delta);
        return;
      }
      this.throwDecisionMs = 0;
    }

    const inputs: LiveInputs = {};
    if (this.phase === 'fielding') {
      inputs.pointer = this.lastPointer;
      // Only fresh steering from the acting seat overrides the idle chase.
      inputs.pointerActive = this.steeringNow();
      if (this.pendingThrow) {
        inputs.throwTo = this.pendingThrow;
        this.pendingThrow = undefined;
        this.charging = false;
      }
      if (this.pendingDive) {
        inputs.dive = true;
        this.pendingDive = false;
      }
    } else if (this.phase === 'running') {
      // Spectator: nobody's tapping GO — keep the batting team advancing.
      if (this.spectator) this.pendingRun = true;
      if (this.pendingRun) {
        inputs.run = true;
        this.pendingRun = false;
      }
      if (this.pendingSend) {
        inputs.sendRunner = this.pendingSend;
        this.pendingSend = undefined;
      }
      if (this.pendingQueue) {
        inputs.queueRunner = this.pendingQueue;
        this.pendingQueue = undefined;
      }
      if (this.pendingHold) {
        inputs.holdRunner = this.pendingHold;
        this.pendingHold = undefined;
      }
    }

    this.livePlay = stepLivePlay(
      this.livePlay,
      inputs,
      delta,
      this.activeLiveParams ?? this.liveParams,
      () => Math.random()
    );
    if (this.matchType === 'solo' && !this.spectator && throwDecision(this.livePlay)) {
      this.throwDecisionMs = LIVE.THROW_DECISION_MS;
    }
    // Record the frame for a possible 📼 (positions only — never inputs).
    if (this.features.replay && this.replayFrames.length < FX.REPLAY.MAX_FRAMES) {
      this.replayFrames.push(snapshotLive(this.livePlay));
    }
    this.drainLiveEvents();
    this.liveView.render(this.livePlay, this.activeLiveParams ?? this.liveParams);
    // Net host: stream this tick's events + a positions frame at NET.FRAME_HZ.
    if (this.matchType === 'net' && this.netRole === 'host') {
      if (this.livePlay.events.length > 0) {
        this.hostCast({ t: 'liveEvents', events: [...this.livePlay.events] });
      }
      if (this.time.now - this.lastNetFrameAt >= 1000 / NET.FRAME_HZ) {
        this.lastNetFrameAt = this.time.now;
        this.hostCast({ t: 'liveFrame', frame: snapshotLive(this.livePlay) });
      }
    }
    if (this.livePlay.phase === 'done') {
      const label = autoReplayLabel(this.playHighlights, this.livePlay.runs);
      if (this.features.replay && !this.replayed && this.replayFrames.length > 12 && label) {
        this.startReplay(label);
      } else {
        this.settleLivePlay();
      }
    }
  }

  // --- 📼 Instant replay ----------------------------------------------------

  /** Roll the tape: slow-motion playback of the recorded play, then settle. */
  private startReplay(label: string): void {
    this.replaying = true;
    this.replayed = true;
    const clip = replayWindow(this.replayFrames[0].t, this.replayFrames[this.replayFrames.length - 1].t, this.highlightAt);
    this.replayT = clip.start;
    this.replayEnd = clip.end;
    this.replayIdx = 0;
    this.phase = 'resolving'; // input router ignores everything until settle
    audio.pop();
    // Out/scored runners faded during the live play — bring everyone back.
    this.coach.container.setVisible(false);
    this.liveView.restoreRunnersForReplay();
    // Explain the highlight above the field. Leave the score strip uncovered.
    const chrome = this.add.container(0, 0).setDepth(96);
    chrome.add(this.add.rectangle(GAME_WIDTH / 2, 24, GAME_WIDTH, 48, COLORS.ink, 0.9));
    const call = this.replayThrow;
    const title = call && call.at >= clip.start && call.at <= clip.end ? `REPLAY · ${call.label}` : `REPLAY · ${label}`;
    const tag = this.add
      .text(GAME_WIDTH / 2, 24, `📼 ${title} · TAP TO SKIP`, {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '22px',
        color: '#ffce3a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const room = HUD.CORNER.HELP_X - 40 - GAME_WIDTH / 2;
    tag.setScale(Math.min(1, (2 * room) / tag.width));
    chrome.add(tag);
    this.tweens.add({ targets: tag, alpha: 0.5, duration: 420, yoyo: true, repeat: -1 });
    this.pinUI(chrome);
    this.replayChrome = chrome;
    // Any tap skips straight to the end.
    this.input.once('pointerdown', this.endReplay, this);
    this.stepReplay(0);
  }

  private stepReplay(delta: number): void {
    const s = this.livePlay;
    if (!s || this.replayFrames.length === 0) {
      this.endReplay();
      return;
    }
    this.replayT += delta * FX.REPLAY.SPEED;
    while (
      this.replayIdx < this.replayFrames.length - 1 &&
      this.replayFrames[this.replayIdx + 1].t <= this.replayT
    ) {
      this.replayIdx += 1;
    }
    applyFrame(s, this.replayFrames[this.replayIdx]);
    this.liveView.render(s);
    if (this.replayT >= this.replayEnd) this.endReplay();
  }

  /** Restore the true final state and rejoin the normal settle flow. */
  private endReplay(): void {
    if (!this.replaying) return;
    this.replaying = false;
    this.input.off('pointerdown', this.endReplay, this);
    this.replayChrome?.destroy();
    this.replayChrome = undefined;
    const s = this.livePlay;
    if (s && this.replayFrames.length > 0) {
      applyFrame(s, this.replayFrames[this.replayFrames.length - 1]);
      this.liveView.render(s);
    }
    this.settleLivePlay();
  }

  /**
   * Drain this tick's sim events. The view plays the visual verbs FIRST
   * (preserving the burst→booth rng draw order of the pre-split handlers);
   * the controller then does its bookkeeping: replay highlights, season
   * stats, and the booth calls.
   */
  private drainLiveEvents(): void {
    const s = this.livePlay!;
    for (const e of s.events) {
      this.liveView.reactTo(e, s);
      switch (e.t) {
        case 'catch':
          if (this.playHighlights.sawDive) {
            this.playHighlights.diveCatch = true;
            this.highlightAt = s.elapsed;
          }
          this.tallyBox({ t: 'catch', kid: e.fielder });
          break;
        case 'bonk':
          this.callIt('bonk', {});
          break;
        case 'carom':
          this.playHighlights.carom = true;
          this.highlightAt = s.elapsed;
          break;
        case 'error':
          this.callIt(e.kind === 'wild' ? 'errorWild' : 'errorDrop', {});
          break;
        case 'wrongBase':
          this.flagWrongBase(e.fielder, e.toBase);
          break;
        case 'fenceThrow':
          this.flagFenceThrow(e.fielder, e.toBase);
          break;
        case 'out':
          this.playHighlights.outs += 1;
          // A wall carom may happen seconds before the deciding play at a bag.
          // When the throw beats a runner, include the race in the short clip.
          if (this.playHighlights.outs >= 2 || this.playHighlights.carom) this.highlightAt = s.elapsed;
          break;
        case 'score':
          this.tallyBox({ t: 'run', kid: e.runner });
          if (this.seasonGame && s.mode === 'offense') {
            this.statEvents.push({ t: 'run', kid: e.runner });
          }
          break;
        case 'diveMiss':
          this.playHighlights.sawDive = false;
          break;
        case 'dive':
          this.playHighlights.sawDive = true;
          break;
        default:
          break;
      }
    }
  }

  /** The play is over — fold it into the inning and rejoin the normal flow. */
  private settleLivePlay(): void {
    const s = this.livePlay!;
    const outcome = finishLivePlay(s);
    // Do not flash this batter's spent boosts back up between plays.
    if (s.mode === 'offense') {
      this.spendChips?.destroy();
      this.spendChips = undefined;
    }
    this.livePlay = undefined;
    this.phase = 'resolving';

    // Chrome down + fielders trot home + runner-map rebuild — the view's job.
    this.charging = false;
    this.runners = this.liveView.settlePlay(outcome);

    // Rules layer: fold in outs/runs/bases.
    const applied = applyLivePlay(this.halfState, outcome);
    this.halfState = applied.state;
    if (this.practice) this.halfState = { ...this.halfState, outs: 0 }; // BP: outs never stick
    const isOffense = s.mode === 'offense';
    const batSeat = this.battingSeat();
    // Use the same hit credit for the box and the season. A teammate's
    // force-out leaves the batter on base without a hit.
    // The batter char came from whichever flow family ran this half.
    const playBatter = isOffense ? this.batter : this.cpuBatter;
    {
      // The box: one pitch, and a plate appearance that ended in play. A hit's
      // length is where the batter ended up (scored = an inside-the-park HR);
      // a double play drives in nobody.
      const pitcher = this.fieldingSeat().pitcher?.id;
      const pa: PaResult = outcome.hitBases
        ? { kind: 'hit', bases: outcome.hitBases }
        : { kind: 'out' };
      const rbi = outcome.outs >= 2 ? 0 : applied.runsScored;
      if (pitcher) this.tallyBox({ t: 'pitch', pitcher });
      this.tallyBox({ t: 'pa', kid: playBatter.id, pitcher, result: pa, rbi });
    }
    if (this.seasonGame && batSeat.recordsStats) {
      batSeat.stats.push({ t: 'atBat', kid: playBatter.id });
      if (outcome.hitBases) batSeat.stats.push({ t: 'hit', kid: playBatter.id });
    }
    if (applied.runsScored > 0) batSeat.score += applied.runsScored;

    // Juice still rewards a safe reach even on a fielder’s choice.
    if (!outcome.batterOut && !outcome.flyCaught) this.gainJuiceSeat(batSeat, 'hit');
    for (let i = 0; i < applied.runsScored; i++) this.gainJuiceSeat(batSeat, 'runScored');
    if (outcome.outs >= 2) this.gainJuiceSeat(this.fieldingSeat(), 'doublePlay');
    else if (outcome.flyCaught) this.gainJuiceSeat(this.fieldingSeat(), 'cleanCatch');

    // Play-by-play for how the play ended.
    const batterName = (isOffense ? this.batter : this.cpuBatter)?.name;
    if (outcome.outs >= 2) this.callIt('doublePlay', {}, 2);
    else if (outcome.flyCaught && applied.runsScored > 0) this.callIt('sacFly', {}, 2);
    else if (outcome.flyCaught) this.callIt('catch', {});
    else if (outcome.outs === 1) this.callIt('outRace', {});
    else this.callIt('hitSafe', { name: batterName });

    const color = isOffense
      ? outcome.outs > 0
        ? COLORS.red
        : COLORS.gold
      : outcome.outs > 0
        ? COLORS.gold
        : COLORS.white;
    const bigPlay = outcome.outs > 0 || applied.runsScored > 0;
    // A simple fly out has one call at the catch point. A double play
    // or scoring tag-up still needs its own result.
    const plainCatch = outcome.flyCaught && outcome.outs === 1 && applied.runsScored === 0;
    if (!plainCatch) {
      this.flashAnnounce(
        outcome.description,
        color,
        bigPlay ? FLOW.BIG_BANNER_HOLD_MS : FLOW.BANNER_HOLD_MS
      );
    }
    this.refreshHud();

    // Walk-off: the HOME seat just took the lead in the bottom of the final
    // inning. (Home/away are seat POSITIONS — seats[1]/seats[0] — not roles.)
    if (
      !isOffense &&
      isWalkOff(this.inning, this.regulation, this.half, this.seats[1].score, this.seats[0].score)
    ) {
      this.phase = 'ended';
      this.flashAnnounce(`WALK-OFF!\n${this.seats[1].identity ? teamName(this.seats[1].identity) : 'CPU'} WINS!`, COLORS.red, FLOW.BIG_BANNER_HOLD_MS);
      this.time.delayedCall(FLOW.BIG_BANNER_HOLD_MS + 200, () => this.gameOver());
      return;
    }

    this.hostCast({
      t: 'settle',
      hud: this.hudSnap(),
      next: isHalfOver(this.halfState) ? 'half' : 'batter',
    });
    this.time.delayedCall(plainCatch ? FLOW.AFTER_CATCH_MS : FLOW.AFTER_LIVE_PLAY_MS, () => {
      batSeat.lineupIdx += 1;
      if (isHalfOver(this.halfState)) {
        this.endHalf();
      } else if (batSeat.humanBats) {
        this.nextPlayerBatter();
      } else {
        this.nextCpuBatter();
      }
    });
  }

  // --- Headless / dev hooks for live plays ---------------------------------
  /** Public for headless driving (see AGENTS.md): steer the fielder. */
  setLivePointer(x: number, y: number): void {
    this.lastPointer = { x, y };
    this.lastPointerAt = this.time.now; // headless steering counts as steering
  }

  /** Public for headless driving: release a throw at a base. */
  commandThrow(base: 1 | 2 | 3 | 4, power: number): void {
    this.pendingThrow = { base, power };
  }

  /** Public for headless/net driving: the quick-tap dive lunge. */
  commandDive(): void {
    this.pendingDive = true;
  }

  /** Public for headless driving: the "everybody GO!" tap. */
  commandRun(): void {
    this.pendingRun = true;
  }

  /** Public for headless driving (main mode): send / turn back one runner. */
  commandSend(charId: string): void {
    this.pendingSend = charId;
  }

  commandHold(charId: string): void {
    this.pendingHold = charId;
  }

  /**
   * Main-mode running tap → a base: send the settled runner whose NEXT base
   * was tapped, or turn back the mid-leg runner who LEFT the tapped base.
   */
  private handleRunTap(p: Vec): void {
    const s = this.livePlay;
    if (!s) return;
    const order = runnerOrder(s.runners, p, basePos, RUN2.PATH_TAP_PX);
    if (!order) return;
    this.pendingSend = 'sendRunner' in order ? order.sendRunner : undefined;
    this.pendingQueue = 'queueRunner' in order ? order.queueRunner : undefined;
    this.pendingHold = 'holdRunner' in order ? order.holdRunner : undefined;
    audio.pop();
  }

  getLivePlay(): LivePlayState | undefined {
    return this.livePlay;
  }

  // --- Opponent half (YOU pitch — same one-button timing, on the mound) ----
  private nextCpuBatter(): void {
    if (isHalfOver(this.halfState)) {
      this.endHalf();
      return;
    }
    const batSeat = this.battingSeat();
    this.cpuBatter = getCharacter(batSeat.team[batSeat.lineupIdx % TEAM_SIZE]);
    this.showBatter(this.cpuBatter, true); // jogs in from the dugout
    this.scoreboard.setBatter(this.cpuBatter.name, this.gameLineFor(this.cpuBatter.id));
    this.flagClutch(this.cpuBatter);
    this.flagFamily(this.cpuBatter);
    this.hostCast({ t: 'settle', hud: this.hudSnap(), next: 'pitch' });
    // Your defense heckles the incoming batter, Backyard style.
    const fieldTeam = this.fieldingSeat().team;
    const heckler = getCharacter(fieldTeam[Math.floor(Math.random() * fieldTeam.length)]);
    this.kidChat('fielding', heckler);
    this.time.delayedCall(FLOW.CPU_NEW_BATTER_MS, () => this.beginPitchTurn());
  }

  /** Does a CPU runner take off on this pitch? The lead runner with an open
   *  base ahead gets the first look. */
  private rollStealIntent(): 1 | 2 | undefined {
    for (const from of [2, 1] as const) {
      if (!this.runners.has(from) || this.runners.has(from + 1)) continue;
      const runner = getCharacter(this.runners.get(from)!.getData('id') as string);
      if (cpuWantsSteal(runner.stats.speed, () => Math.random(), hasGreenLight(runner))) return from;
    }
    return undefined;
  }

  /** The base a pickoff throws to: the lead runner on first or second. */
  private pickoffBase(): 1 | 2 | undefined {
    if (!this.canAlign() || !this.features.steals) return undefined;
    if (this.pickoffs.batter === this.cpuBatter.id && this.pickoffs.n >= PICKOFF.MAX_PER_BATTER) return undefined;
    return this.runners.has(2) ? 2 : this.runners.has(1) ? 1 : undefined;
  }

  /**
   * BB2001's pickoff: throw over instead of pitching. A runner who was about
   * to go is usually caught; one on the bag almost never is. Either way the
   * pitch menu comes back for the same batter, same count.
   */
  private throwPickoff(base: 1 | 2): void {
    this.pitchAutoPick?.remove(false);
    this.pitchAutoPick = undefined;
    this.pitchSelect?.destroy();
    this.pitchSelect = undefined;
    this.phase = 'resolving';
    if (this.pickoffs.batter !== this.cpuBatter.id) this.pickoffs = { batter: this.cpuBatter.id, n: 0 };
    this.pickoffs.n += 1;
    const token = this.runners.get(base);
    if (!token) {
      this.beginPitchTurn(true);
      return;
    }
    const runner = getCharacter(token.getData('id') as string);
    // Ollie has never been tagged out, and a pickoff is a tag: no roll for him.
    const out =
      !neverTagged(runner) &&
      rollPickoff(
        {
          runnerSpeed: runner.stats.speed,
          pitcherArm: this.fieldingSeat().pitcher!.stats.pitching,
          leaning: this.stealIntent?.from === base,
        },
        () => Math.random()
      );
    this.halfState = applyPickoff(this.halfState, base, out);
    screenShake(this, 3);
    if (out) {
      this.runners.delete(base);
      this.tweens.add({ targets: token, alpha: 0, duration: 320, onComplete: () => token.destroy() });
      this.tallyBox({ t: 'catch', kid: this.fieldAssignment.find((a) => a.position === (base === 1 ? '1B' : '2B'))!.charId });
      this.callIt('stealCaught', {});
      audio.cheer();
      this.flashAnnounce(`PICKED OFF! 🎯\n${runner.name} is OUT!`, COLORS.gold, FLOW.BIG_BANNER_HOLD_MS);
    } else {
      audio.whiff();
      this.flashAnnounce(`SAFE! ${runner.name}\ndove back in time!`, COLORS.white, FLOW.BANNER_HOLD_MS);
    }
    // Either way the runner is back on the bag and stays put this pitch.
    this.stealIntent = { from: undefined };
    this.refreshHud();
    if (isHalfOver(this.halfState)) {
      this.time.delayedCall(FLOW.BIG_BANNER_HOLD_MS, () => this.endHalf());
      return;
    }
    this.time.delayedCall(out ? FLOW.BIG_BANNER_HOLD_MS : FLOW.BANNER_HOLD_MS, () => this.beginPitchTurn(true));
  }

  /** Main mode picks a pitch + aim first; kid mode goes straight to the meter. */
  private beginPitchTurn(keepIntent = false): void {
    this.clearRestingBall();
    this.setView('close'); // the pitching view mirrors the batting one
    // Two strikes on the CPU kid: they turn around and sweat while you pick.
    if (this.halfState.count.strikes === 2) this.rig.reactBatter('nervous', ANIM.REACT_HOLD_MS);
    this.showReliefButton();
    this.showSpendChips();
    if (!this.features.pitchSelection) {
      this.startPitchMeter();
      return;
    }
    this.phase = 'resolving'; // the select UI owns input until the aim is tapped
    // The CPU runner makes up their mind NOW, while you pick — that is what
    // a pickoff reads. (A throw over keeps the spooked runner's decision.)
    // (Net: a remote batter arms his own steals — the swing message says so.)
    if (!keepIntent) {
      this.stealIntent =
        this.features.steals && !this.seatIsRemote(this.battingSeat())
          ? { from: this.rollStealIntent() }
          : undefined;
    }
    const pickBase = this.pickoffBase();
    const confirm = (kind: PitchKind, target: PlateLoc, autoAim = false) => {
      autoPick.remove();
      this.pitchSelect?.destroy();
      this.pitchSelect = undefined;
      const sk = spendKindForPitch(kind);
      if (sk) {
        const fseat = this.fieldingSeat();
        fseat.juice = spend(fseat.juice, sk, fseat.pitcher!.ability);
        this.refreshJuiceMeter();
        this.announceSpecialPitch(kind as 'crazy' | 'fireball' | 'freezeball', COLORS.gold);
      }
      this.selectedPitch = { kind, target, autoAim };
      // Next tick, not now: the confirming tap's pointerdown is still being
      // dispatched, and starting the meter synchronously would let that same
      // tap fall through to the scene handler and instantly "throw" wild.
      this.time.delayedCall(60, () => this.startPitchMeter());
    };
    // Idle-kid rescue: nobody stalls the game on the pitch menu. Tracked as a
    // field so the relief picker can cancel it (its stale closure would
    // otherwise auto-throw over the NEXT pitch turn's fresh menu).
    this.pitchAutoPick?.remove(false);
    const autoPick = this.time.delayedCall(FLOW.PITCH_CLOCK_MS, () => {
      if (this.pitchSelect) confirm(this.pitchSelect.selected, { x: 0, y: 0 }, true);
    });
    this.pitchAutoPick = autoPick;
    this.pitchSelect?.destroy();
    const fseat = this.fieldingSeat();
    const ability = fseat.pitcher!.ability;
    this.pitchSelect = showPitchSelect(this, {
      zoneScale: zoneScaleFor(this.cpuBatter),
      kinds: pitchMenuFor(fseat.pitcher!),
      labelFor: (kind) => pitchLabelFor(fseat.pitcher!, kind),
      specials: this.features.juice
        ? specialPitches().map((kind) => {
            const sk = spendKindForPitch(kind)!;
            return {
              kind,
              affordable: canSpend(fseat.juice, sk, ability),
              cost: spendCost(sk, ability),
            };
          })
        : [],
      onDone: confirm,
      alignment: this.canAlign()
        ? { current: this.defAlign, onChange: (a) => this.setDefAlign(a) }
        : undefined,
      pickoff:
        pickBase !== undefined
          ? {
              label: `👀 PICK OFF ${pickBase === 1 ? '1B' : '2B'}`,
              hot: this.stealIntent?.from === pickBase,
              onThrow: () => this.throwPickoff(pickBase),
            }
          : undefined,
      onWalk: () => {
        autoPick.remove();
        this.pitchSelect?.destroy();
        this.pitchSelect = undefined;
        this.intentionalWalk();
      },
      pin: (o) => this.pinUI(o),
    });
  }

  /** The positioning pad is solo-only: a net guest mirrors the host's sim
   *  from the plain spots, so a shifted host would play a different field. */
  private canAlign(): boolean {
    return this.matchType === 'solo' && !this.spectator && this.fieldingSeat().humanPitches;
  }

  /** Where the defence stands for the next play. */
  private fieldAlignment(): Alignment {
    return this.canAlign() ? this.defAlign : 'normal';
  }

  /** The pad moved: re-place the close view's fielders and the wide field's. */
  private setDefAlign(a: Alignment): void {
    this.defAlign = a;
    if (this.viewMode === 'close') this.setView('close');
    this.liveView.setAlignment(a, this.geo);
  }

  /**
   * BB2001's INTENTIONAL WALK: the batter goes straight to first. It is ball
   * four with nothing thrown, so it runs through the same walk path as any
   * other — forced runners only, a bases-loaded walk still scores.
   */
  private intentionalWalk(): void {
    this.phase = 'resolving';
    this.clearPitchVisuals();
    this.scoreboard.umpCall('WALK!', BALL_GREEN);
    this.halfState = { ...this.halfState, count: { ...this.halfState.count, balls: 3 } };
    this.time.delayedCall(60, () =>
      this.applyCpuResult({ kind: 'ball', bases: 0, description: 'Intentional walk!' })
    );
  }

  /**
   * The mound ring: shrinks onto the target over PITCH_METER_MS — press right
   * when it closes for a perfect pitch. An idle kid never stalls the game: a
   * fallback throws the chosen pitch for them with ordinary timing.
   */
  private startPitchMeter(): void {
    this.phase = 'aiming';
    this.threw = false;
    // Keep both taps in one place. Timing-only play has no chosen square.
    const rp = this.selectedPitch ? plateToScreen(this.selectedPitch.target) : this.rig.releasePoint;
    if (this.selectedPitch) {
      this.zoneGfx?.destroy();
      this.zoneGfx = zoneOutline(this, 1, zoneScaleFor(this.cpuBatter));
    }
    this.ringOutline = this.add.circle(rp.x, rp.y, PLATE_VIEW.METER_RING.R)
      .setStrokeStyle(9, COLORS.ink).setDepth(PLATE_VIEW.DEPTH + 3);
    this.ringTarget = this.add
      .circle(rp.x, rp.y, PLATE_VIEW.METER_RING.R)
      .setStrokeStyle(4, COLORS.gold)
      .setDepth(PLATE_VIEW.DEPTH + 4);
    this.ringShrink = this.add
      .circle(rp.x, rp.y, PLATE_VIEW.METER_RING.R)
      .setStrokeStyle(5, COLORS.white)
      .setDepth(PLATE_VIEW.DEPTH + 5);
    this.ringShrink.setScale(PLATE_VIEW.METER_RING.START_SCALE);
    this.autoThrowTimer = this.time.delayedCall(PITCH_METER_MS + PITCH_AUTO_THROW_MS, () =>
      this.onThrow(true)
    );
  }

  private onThrow(idle = false): void {
    if (this.phase !== 'aiming' || this.threw) return;
    this.threw = true;
    if (!idle) this.releasedManually = true;
    const { band, error, automatic } = pitchRelease(idle ? undefined : this.autoThrowTimer?.getElapsed() ?? 0);
    if (this.features.pitchSelection && this.selectedPitch) {
      this.resolvePlayerPitchPlan(this.selectedPitch.kind, this.selectedPitch.target, band, error, automatic);
    } else {
      this.resolvePlayerPitch(band, automatic, error);
    }
  }

  /** Public for the same headless/dev driving as resolvePlayerSwing. */
  resolvePlayerPitch(band: PitchBand, automatic = false, errorMs?: number): void {
    this.phase = 'resolving';
    this.autoThrowTimer?.remove();
    this.autoThrowTimer = undefined;
    this.clearPitchVisuals();
    this.showPitchFeedback(band, automatic, errorMs);
    this.pitcherWindup();
    // Net guest: the meter resolved HERE — ship it; the host launches.
    if (this.matchType === 'net' && this.netRole === 'guest') {
      this.guestSend({ t: 'pitchPlan', kind: 'fastball', target: { x: 0, y: 0 }, band, errorMs: 0 });
      return;
    }

    // The CPU batter's plan is pure logic; the scene just acts it out.
    // Net: placeholder — the remote batter's swing decides at the settle.
    const plan = this.seatIsRemote(this.battingSeat())
      ? { isBall: band === 'wild', cpuSwings: false, cpuBand: 'miss' as SwingBand, description: '' }
      : resolveCpuPitch(band, this.fieldingSeat().pitcher!, this.cpuBatter, () => Math.random());
    this.netSwing = undefined; // a fresh pitch invalidates any stale swing
    // Resolve ONCE and pass it down: the cast and the local flight must be the
    // same number or the net guest's ball lands on a different frame. This used
    // to be CPU_PITCH_TRAVEL_MS hardcoded in both places, which ignored `tee` —
    // so a tee-ball game lobbed at 1500ms when you batted and fired a 278ms
    // laser when you pitched, in the tier that is meant to be the easiest.
    const arm = this.fieldingSeat().pitcher!;
    const heater = this.takeHeater(null);
    const wobbler = rollWobbler(arm, null, () => Math.random());
    this.flagWobbler(wobbler);
    const faced = againstWobbler(swingLate(plan, lateSwingChance(arm, heater), () => Math.random()), wobbler);
    const travel =
      getPitchBaseMs(this.mode, 'pitching', this.tee) *
      travelMultFor(arm) *
      (heater ? heaterTravelMult() : 1) *
      wobblerTravelMult(wobbler);
    this.hostCast({ t: 'pitchLaunch', wild: band === 'wild', travelMs: travel });
    this.time.delayedCall(ANIM.WINDUP_MS, () => this.launchCpuPitch(band, faced, travel));
  }

  private lastPitchKind?: PitchKind;

  /** Public headless hook (main mode): resolve an aimed, typed pitch. */
  resolvePlayerPitchPlan(kind: PitchKind, target: PlateLoc, band: PitchBand, errorMs?: number, automatic = false): void {
    const err = errorMs ?? PITCH_NOMINAL_ERROR_MS[band];
    // Net guest: the meter + aim resolved HERE — ship them; the host rolls
    // the location scatter and launches.
    if (this.matchType === 'net' && this.netRole === 'guest') {
      this.phase = 'resolving';
      this.autoThrowTimer?.remove();
      this.autoThrowTimer = undefined;
      this.selectedPitch = undefined;
      this.pitchSelect?.destroy();
      this.pitchSelect = undefined;
      this.clearPitchVisuals();
      this.showPitchFeedback(band, automatic, errorMs);
      this.pitcherWindup();
      this.guestSend({ t: 'pitchPlan', kind, target, band, errorMs: err });
      return;
    }
    // A kid throws only what is on her own menu: an auto-throw, a headless
    // caller or a net guest asking Lu for a fastball gets her curve. Juice
    // specials are not base pitches and pass through.
    kind = pitchOnMenu(this.fieldingSeat().pitcher!, kind);
    this.lastPitchKind = kind;
    // Speedy CPU runners sometimes take off on the pitch — decided when the
    // menu opened (so a pickoff could read it), or right now if it never did.
    this.cpuStealFrom = undefined;
    if (this.features.steals && !this.seatIsRemote(this.battingSeat())) {
      this.cpuStealFrom = this.stealIntent ? this.stealIntent.from : this.rollStealIntent();
    }
    this.stealIntent = undefined;
    this.phase = 'resolving';
    this.autoThrowTimer?.remove();
    this.autoThrowTimer = undefined;
    this.selectedPitch = undefined;
    this.pitchSelect?.destroy(); // headless callers can skip the menu
    this.pitchSelect = undefined;
    this.clearPitchVisuals();
    this.showPitchFeedback(band, automatic, errorMs);
    this.pitcherWindup();

    // A tired arm throws with a sagged effective stat — more scatter.
    const fseat = this.fieldingSeat();
    if (this.features.fatigue) fseat.fatigue = drainPitch(fseat.fatigue, kind);
    const freshArm = withFamily(fseat.pitcher!, fseat.team).stats.pitching;
    const armStat = this.features.fatigue ? effectivePitching(freshArm, fseat.fatigue) : freshArm;
    const scatter = scatterMultFor(fseat.pitcher!);
    // Musa's wobbler works or it does not; Jay's first fastball of the half
    // is the Heater. Both are null/false, with no draw, for every other arm.
    const wobbler = rollWobbler(fseat.pitcher!, kind, () => Math.random());
    this.flagWobbler(wobbler);
    const heater = this.takeHeater(kind);
    // Scattered by this arm, then called against THIS batter's zone.
    const thrown = planForBatter(
      planForPitcher(
        resolvePitchLocation(
          wobblerKind(wobbler, kind),
          target,
          armStat,
          err,
          getPitchBaseMs(this.mode, 'pitching', this.tee),
          () => Math.random(),
          scatter
        ),
        fseat.pitcher!
      ),
      this.cpuBatter
    );
    const flown = heater ? heaterPlan(thrown) : thrown;
    const plan = { ...flown, travelMs: flown.travelMs * wobblerTravelMult(wobbler) };
    // Net: the REMOTE batter decides — the CPU-batter plan is a placeholder
    // and settleCpuPitch routes to the remote swing instead of consuming it.
    const cpuPlan = this.seatIsRemote(this.battingSeat())
      ? { isBall: !plan.inZone, cpuSwings: false, cpuBand: 'miss' as SwingBand, description: '' }
      : againstWobbler(
          swingLate(
            resolveCpuPitchLocated(
              plan,
              band,
              rampedCpuBatter(this.cpuBatter, this.ramp),
              () => Math.random(),
              batterMustChase(fseat.pitcher!, plan.kind),
              { pitcher: fseat.pitcher!, strikes: this.halfState.count.strikes }
            ),
            lateSwingChance(fseat.pitcher!, heater),
            () => Math.random()
          ),
          wobbler
        );
    this.netMoundPlan = plan;
    this.netSwing = undefined; // a fresh pitch invalidates any stale swing
    this.hostCast({ t: 'pitchLaunch', wild: false, travelMs: plan.travelMs, plan, stealFrom: this.cpuStealFrom });
    // A tired arm affects accuracy only below the scatter threshold.
    const weakened = armStat < freshArm && armStat < PITCH_SCATTER.CONTROL_STAT;
    const review = cpuPlan.isBall ? pitchDriftTip(err, automatic, scatter, weakened) : '';
    this.time.delayedCall(ANIM.WINDUP_MS, () => this.launchCpuPitchMain(plan, cpuPlan, review));
  }

  /** A gold ring marks the requested spot. A taken pitch leaves the actual
   *  ball beside it until the catcher returns the ball or the view changes. */
  private showPitchAim(target: PlateLoc): void {
    const p = plateToScreen(target);
    this.zoneGfx?.destroy();
    this.zoneGfx = zoneOutline(this, 1, zoneScaleFor(this.cpuBatter))
      .lineStyle(6, COLORS.ink).strokeCircle(p.x, p.y, PLATE_VIEW.REST_BALL.AURA_R)
      .lineStyle(3, COLORS.gold).strokeCircle(p.x, p.y, PLATE_VIEW.REST_BALL.AURA_R);
  }

  /** The aimed pitch flies its curved path over the drawn zone, then settles. */
  private launchCpuPitchMain(plan: PitchPlan, cpuPlan: CpuPitchPlan, review: string): void {
    audio.pitchWoosh();
    this.showPitchAim(plan.target);
    // The CPU batter flinches off inside pitches too (`swung` is a batting-
    // half flag — stale here, so this site supplies its own always-true guard;
    // a CPU swing right after simply cancels the dodge via swingBatter).
    this.scheduleDodge(plan, () => true);
    if (this.cpuStealFrom !== undefined) {
      // A tap after release stays armed if this pitch allows a steal.
      const cue = this.showStealCue(this.cpuStealFrom);
      this.stealTap = () => {
        this.stealQueued = true;
        this.stealTap = undefined;
        cue.setText('✓ THROW READY!', BALL_GREEN);
      };
    }
    const start = this.rig.releasePoint;
    const end = plateToScreen(plan.actual);
    this.lastPlateBall = end; // a take rests the ball exactly here
    const bendScale = PLATE_VIEW.ZONE.SCALE;
    const ball = this.add
      .circle(start.x, start.y, 9, COLORS.white)
      .setStrokeStyle(2, COLORS.ink)
      .setDepth(PLATE_VIEW.DEPTH + 8);
    this.pitchFx = createPitchFx(this, plan.kind);
    const fx = this.pitchFx;
    // Linear counter + manual Sine.in on the freeze-remapped progress — see
    // launchPitchMain for why.
    const lob = lobHeightPx(plan.travelMs); // slow pitches rainbow (render-only)
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: plan.travelMs,
      onUpdate: (tw) => {
        const tLin = tw.getValue() ?? 0;
        const u = flightProgress(plan.kind, tLin);
        const t = 1 - Math.cos((u * Math.PI) / 2);
        const bend = ballCurveAt(plan, t);
        ball.setPosition(
          start.x + (end.x - start.x) * t + bend.x * bendScale,
          start.y + (end.y - start.y) * t + bend.y * bendScale - lob * Math.sin(Math.PI * t)
        );
        ball.setScale(
          PLATE_VIEW.BALL.SCALE_FROM + t * (PLATE_VIEW.BALL.SCALE_TO - PLATE_VIEW.BALL.SCALE_FROM)
        );
        fx.onUpdate(ball, tLin, t);
      },
      onComplete: () => {
        fx.destroy();
        if (this.pitchFx === fx) this.pitchFx = undefined;
        ball.destroy();
        // Only a local take gets a review. Live balls and remote batting
        // must cut directly to their own view.
        if (cpuPlan.cpuSwings || this.seatIsRemote(this.battingSeat())) {
          this.zoneGfx?.destroy();
          this.zoneGfx = undefined;
        } else {
          this.pitchReview = this.zoneGfx;
          this.pitchReviewTip = review;
          this.zoneGfx = undefined;
          if (review && this.pitchReview) {
            // Trace the actual miss back to gold, even after the catcher
            // tosses the ball away. No second ball and no extra text.
            const aim = plateToScreen(plan.target);
            const r = PLATE_VIEW.REST_BALL.R;
            this.pitchReview
              .lineStyle(6, COLORS.ink).lineBetween(aim.x, aim.y, end.x, end.y)
              .lineStyle(3, COLORS.gold).lineBetween(aim.x, aim.y, end.x, end.y)
              .lineStyle(7, COLORS.ink).strokeCircle(end.x, end.y, r + 4)
              .lineStyle(4, COLORS.red).strokeCircle(end.x, end.y, r + 4);
          }
        }
        this.settleCpuPitch(cpuPlan, plan.actual);
      },
    });
  }

  /**
   * Ball flight mound -> plate; wild pitches fly red and off-target.
   * `travelMs` comes from the caller (getPitchBaseMs) rather than a constant, so
   * tee-ball's soft lob applies on BOTH halves — see resolvePlayerPitch.
   */
  private launchCpuPitch(band: PitchBand, plan: CpuPitchPlan, travelMs: number): void {
    audio.pitchWoosh();
    const wild = band === 'wild';
    const start = this.rig.releasePoint;
    const end = plateToScreen({ x: plan.isBall ? (Math.random() < 0.5 ? -60 : 60) : 0, y: 0 });
    this.lastPlateBall = end; // a take rests the ball exactly here
    const ball = this.add
      .circle(start.x, start.y, 9, wild ? 0xffd6d0 : COLORS.white)
      .setStrokeStyle(2, wild ? COLORS.red : COLORS.ink)
      .setDepth(PLATE_VIEW.DEPTH + 8);
    this.tweens.add({
      targets: ball,
      x: end.x,
      y: end.y,
      scale: { from: PLATE_VIEW.BALL.SCALE_FROM, to: PLATE_VIEW.BALL.SCALE_TO },
      duration: travelMs,
      ease: 'Sine.in',
      onComplete: () => {
        ball.destroy();
        this.settleCpuPitch(plan);
      },
    });
  }

  private settleCpuPitch(plan: CpuPitchPlan, crossing?: PlateLoc): void {
    const queued = this.stealQueued;
    this.clearStealCue();
    // Net: the REMOTE human batter decides, not the CPU-plan placeholder.
    if (this.seatIsRemote(this.battingSeat())) {
      this.settleNetSwing(plan);
      return;
    }
    if (!plan.cpuSwings) {
      if (this.lastPlateBall) this.showRestingBall(this.lastPlateBall.x, this.lastPlateBall.y);
      if (plan.isBall) {
        if (this.hitByPitch(this.cpuBatter)) {
          this.resolveCpuStealThen({ kind: 'ball', bases: 0, description: 'Hit by the pitch! Free base!' }, queued);
          return;
        }
        this.scoreboard.umpCall('BALL!', BALL_GREEN);
        const description = crossing ? missedPitch(crossing, zoneScaleFor(this.cpuBatter)) : 'Ball!';
        this.resolveCpuStealThen({ kind: 'ball', bases: 0, description }, queued);
      } else {
        this.scoreboard.umpCall('STRIKE!', COLORS.gold);
        audio.whiff();
        this.resolveCpuStealThen({ kind: 'strike', bases: 0, description: 'Strike! Looking!' }, queued);
      }
      return;
    }

    // A trailing CPU muscles up with its own juice.
    let cpuBand = plan.cpuBand;
    const batSeat = this.battingSeat();
    if (
      this.features.juice &&
      cpuBand !== 'miss' &&
      cpuWantsSpend(batSeat.juice, 'powerSwing', batSeat.score - this.fieldingSeat().score, () => Math.random())
    ) {
      batSeat.juice = spend(batSeat.juice, 'powerSwing');
      const up: Record<SwingBand, SwingBand> = { miss: 'weak', weak: 'good', good: 'perfect', perfect: 'perfect' };
      cpuBand = up[cpuBand];
      floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 120, '⚡ POWER SWING!', COLORS.red, 24);
      powerSwingFx(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY, COLORS.red);
    }
    const outcome = resolveContact(cpuBand, this.inMoment(this.cpuBatter), this.fieldingSeat().pitcher!, () => Math.random(), this.geo);
    this.animateSwing(outcome.kind === 'strike');
    if (outcome.kind !== 'inPlay') {
      if (outcome.kind === 'strike') audio.whiff();
      else audio.crack();
      this.resolveCpuStealThen({ kind: outcome.kind, bases: 0, description: outcome.description }, queued);
      return;
    }
    this.cpuStealFrom = undefined; // contact: the live play owns the runners now
    audio.crack();
    if (outcome.launch.homer) {
      this.hitPause(() => {
        this.flyHitBall();
        screenShake(this, SHAKE.homer);
        this.callIt('homer', { name: this.cpuBatter.name }, 2);
        this.applyCpuResult({ kind: 'hit', bases: 4, description: 'HOME RUN! 💥' });
      });
      return;
    }
    this.hitPause(() => {
      screenShake(this, SHAKE.single);
      this.beginLivePlay('defense', outcome.launch);
    });
  }

  /**
   * Net: the pitch crossed the plate — resolve the REMOTE batter's swing.
   * Their timing windows already resolved on their device (the wire carries
   * band/errorMs/cursor, never raw taps); a swing message with NO swing data
   * is an explicit take. Parks briefly if the message is still in flight.
   */
  private settleNetSwing(plan: CpuPitchPlan): void {
    const sw = this.netSwing;
    if (!sw) {
      this.phase = 'resolving';
      this.netWaitFor(
        'swing',
        () => this.settleNetSwing(plan),
        () => this.resolveNetTake(plan) // silence = a take; the game never stalls
      );
      return;
    }
    this.netSwing = undefined;
    // The remote batter's device armed a steal on this pitch: race it exactly
    // as a CPU runner's (our own 🚨 tap is the defence), once the host agrees
    // the bag is his to leave.
    this.cpuStealFrom =
      sw.steal !== undefined &&
      this.features.steals &&
      canStealFrom(this.halfState.bases, sw.steal) &&
      this.runners.has(sw.steal)
        ? sw.steal
        : undefined;
    if (sw.errorMs === undefined && sw.band === undefined) {
      this.resolveNetTake(plan);
      return;
    }

    const batSeat = this.battingSeat();
    // Spends validate authoritatively — a stale guest meter can't double-spend.
    let powered = false;
    if (sw.spend === 'powerSwing' && this.features.juice && canSpend(batSeat.juice, 'powerSwing')) {
      batSeat.juice = spend(batSeat.juice, 'powerSwing');
      powered = true;
      floatingText(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY - 120, '⚡ POWER SWING!', COLORS.red, 24);
      powerSwingFx(this, PLATE_VIEW.ZONE.CX, PLATE_VIEW.ZONE.CY, COLORS.red);
    }

    let outcome: ReturnType<typeof resolveContact>;
    if (this.netMoundPlan && sw.errorMs !== undefined && sw.cursor) {
      // Main mode: the aimed path, exactly as a local batter would resolve.
      const timing = timingForSwing(getSwingTiming(this.mode), sw.swingType);
      const { swing, band } = resolveContactAimed({
        // The remote batter's kid swings as she swings: Yaz's band bump is
        // applied here exactly as the local path applies it. (Kid mode's wire
        // carries a band the guest's device already bumped.)
        band: blindSwingBand(this.cpuBatter, bandFromError(sw.errorMs, timing)),
        errorMs: sw.errorMs,
        cursor: sw.cursor,
        plan: this.netMoundPlan,
        batter: this.inMoment(this.cpuBatter),
        pitcher: this.fieldingSeat().pitcher!,
        rng: () => Math.random(),
        boost: { power: powered },
        swingType: sw.swingType,
        geo: this.geo,
      });
      if (band === 'perfect') this.gainJuiceSeat(batSeat, 'perfectSwing', this.cpuBatter.ability);
      outcome = swing;
    } else {
      // Kid mode: the meter band drives plain contact.
      outcome = resolveContact(sw.band ?? 'miss', this.inMoment(this.cpuBatter), this.fieldingSeat().pitcher!, () => Math.random(), this.geo);
    }
    this.animateSwing(outcome.kind === 'strike');

    if (outcome.kind !== 'inPlay') {
      if (outcome.kind === 'strike') audio.whiff();
      else audio.crack();
      this.resolveCpuStealThen({ kind: outcome.kind, bases: 0, description: outcome.description });
      return;
    }
    this.cpuStealFrom = undefined; // contact: the live play owns the runners now
    audio.crack();
    const launch = outcome.launch;
    if (launch.homer) {
      this.hitPause(() => {
        this.flyHitBall();
        screenShake(this, SHAKE.homer);
        this.gainJuiceSeat(batSeat, 'homer', this.cpuBatter.ability);
        this.callIt('homer', { name: this.cpuBatter.name }, 2);
        this.applyCpuResult({ kind: 'hit', bases: 4, description: 'HOME RUN! 💥' });
      });
      return;
    }
    this.hitPause(() => {
      screenShake(this, SHAKE.single);
      this.beginLivePlay('defense', launch);
    });
  }

  /** Net: the remote batter let it go — the placeholder plan calls it. */
  private resolveNetTake(plan: CpuPitchPlan): void {
    if (plan.isBall) {
      this.scoreboard.umpCall('BALL!', BALL_GREEN);
      this.resolveCpuStealThen({ kind: 'ball', bases: 0, description: 'Ball!' });
    } else {
      this.scoreboard.umpCall('STRIKE!', COLORS.gold);
      audio.whiff();
      this.resolveCpuStealThen({ kind: 'strike', bases: 0, description: 'Strike! Looking!' });
    }
  }

  /** Net: everything the other device sends routes through here. */
  private handleNetMsg(m: NetMsg): void {
    // Role-agnostic control traffic first.
    if (m.t === 'draftPick') {
      // Backstop: our ack to the friend's FINAL draft pick was lost and they
      // are still retransmitting (kid-mode net skips Lineup) — re-ack.
      activeSession()?.send({ t: 'draftAck', pickNo: m.pickNo });
      return;
    }
    if (m.t === 'pause') {
      if (!this.pauseRequested && this.phase !== 'ended') {
        this.netPausedBy = 'them';
        this.pauseRequested = true;
        audio.cancelSpeech();
        this.scene.launch('Pause', { net: 'peer' });
        this.scene.pause();
      }
      return;
    }
    if (m.t === 'resume') {
      if (this.netRole === 'guest') {
        // The snapshot resyncs us — a play that settled during the gap folds.
        if (this.livePlay) {
          this.livePlay = undefined;
          this.runners = this.liveView.settlePlay({ baseIds: [...m.hud.bases], outs: 0 });
          this.netFramePrev = undefined;
          this.netFrameNext = undefined;
        }
        this.netApplyHud(m.hud);
        this.netSyncRunners(m.hud);
      }
      this.netResumeFromPause();
      return;
    }
    if (m.t === 'bye') {
      this.netGoodGame();
      return;
    }
    if (m.t === 'relief') {
      this.netOnRelief(m);
      return;
    }
    if (this.netRole === 'host') {
      switch (m.t) {
        case 'resync':
          activeSession()?.send({ t: 'resume', hud: this.hudSnap() });
          break;
        case 'pitchPlan':
          this.netPitchPlan = m;
          if (this.netAwait === 'pitchPlan') this.netResumeWait();
          break;
        case 'swing':
          this.netSwing = m;
          if (this.netAwait === 'swing') this.netResumeWait();
          break;
        case 'liveInput':
          // Remote live-play intents inject through the verify-hook seams.
          if (m.pointerActive === false) this.lastPointerAt = -Infinity;
          else if (m.pointer) this.setLivePointer(m.pointer.x, m.pointer.y);
          if (m.dive) this.commandDive();
          if (m.throwTo) this.commandThrow(m.throwTo.base, m.throwTo.power);
          if (m.run) this.commandRun();
          if (m.send) this.commandSend(m.send);
          if (m.queue) this.pendingQueue = m.queue;
          if (m.hold) this.commandHold(m.hold);
          if (m.stealTap !== undefined && this.netAwait === 'stealTap') {
            this.netStealTap = m.stealTap;
            this.netResumeWait();
          }
          break;
        default:
          break; // pause/resume/bye land with the disconnect pass
      }
      return;
    }

    // Guest: mirror the host's beats — never simulate, never schedule flow.
    switch (m.t) {
      case 'half':
        this.inning = m.inning;
        this.half = m.half;
        this.netShownBatterId = undefined;
        this.startHalf(); // presentation only (guest-guarded scheduling)
        this.netApplyHud(m.hud);
        this.netSyncRunners(m.hud);
        break;
      case 'settle':
        this.netGuestSettle(m);
        break;
      case 'atBat':
        this.netGuestAtBat(m);
        break;
      case 'pitchLaunch':
        this.netGuestPitchLaunch(m);
        break;
      case 'liveStart':
        this.netGuestLiveStart(m);
        break;
      case 'liveFrame':
        if (this.livePlay) {
          this.netFramePrev = this.netFrameNext ?? m.frame;
          this.netFrameNext = m.frame;
          this.netFrameAt = this.time.now;
        }
        break;
      case 'liveEvents':
        if (this.livePlay) {
          for (const e of m.events) {
            this.liveView.reactTo(e, this.livePlay);
            if (e.t === 'bonk') this.callIt('bonk', {});
            else if (e.t === 'error') this.callIt(e.kind === 'wild' ? 'errorWild' : 'errorDrop', {});
            else if (e.t === 'wrongBase') this.flagWrongBase(e.fielder, e.toBase);
            else if (e.t === 'fenceThrow') this.flagFenceThrow(e.fielder, e.toBase);
          }
        }
        break;
      case 'stealRace':
        // We defend: the reaction is timed HERE and only the number travels.
        if (this.phase === 'ended') break;
        this.promptStealTap(m.from, (reactMs) => this.guestSend({ t: 'liveInput', stealTap: reactMs }));
        break;
      case 'steal': {
        this.clearStealCue(); // the host may have timed out on a slow connection
        const token = this.runners.get(m.from);
        if (!token || this.phase === 'ended') break;
        this.setView('wide');
        // POV: our own runner going reads gold; the friend's reads red.
        this.animateSteal(m.from, token, m.safe, !this.localHumanBats());
        break;
      }
      case 'gameOver':
        this.netGuestGameOver(m);
        break;
      default:
        break;
    }
  }

  // --- Guest ceremony (driven entirely by host messages) --------------------

  /** Mirror seat/half state from a HudSnap; the wire is the truth. */
  private netApplyHud(hud: HudSnap): void {
    this.seats[0].score = hud.scores[0];
    this.seats[1].score = hud.scores[1];
    this.seats[0].lineupIdx = hud.lineupIdx[0];
    this.seats[1].lineupIdx = hud.lineupIdx[1];
    this.seats[0].juice = { ...this.seats[0].juice, value: hud.juice[0] };
    this.seats[1].juice = { ...this.seats[1].juice, value: hud.juice[1] };
    this.seats[0].fatigue = { stamina: hud.stamina[0] };
    this.seats[1].fatigue = { stamina: hud.stamina[1] };
    this.halfState = {
      ...this.halfState,
      outs: hud.outs,
      bases: [hud.bases[0] !== null, hud.bases[1] !== null, hud.bases[2] !== null],
      count: { balls: hud.balls, strikes: hud.strikes },
    };
    if (hud.batterId) {
      const char = getCharacter(hud.batterId);
      if (this.battingSeat().humanBats) this.batter = char;
      else this.cpuBatter = char;
    }
    if (hud.pitcherId) this.fieldingSeat().pitcher = getCharacter(hud.pitcherId);
    if (this.features.juice) this.refreshJuiceMeter();
    this.refreshHud();
  }

  /** Reconcile the settled runner tokens to the wire's base state. */
  private netSyncRunners(hud: HudSnap): void {
    if (this.livePlay) return; // a live play owns the tokens
    const want = new Map<number, string>();
    hud.bases.forEach((id, i) => {
      if (id) want.set(i + 1, id);
    });
    for (const [base, token] of [...this.runners]) {
      if (want.get(base) !== (token.getData('id') as string)) {
        token.destroy();
        this.runners.delete(base);
      }
    }
    for (const [base, id] of want) {
      // A stolen base still being run: the dash lands that token itself.
      if (this.stealDash?.to === base && this.stealDash.id === id) continue;
      if (!this.runners.has(base)) {
        const token = this.makeRunner(getCharacter(id));
        const p = project(basePos(base));
        token.setPosition(p.x, p.y - 6);
        this.runners.set(base, token);
      }
    }
  }

  private netGuestSettle(m: NetMsg & { t: 'settle' }): void {
    // A live play in progress settles first (chrome down, runner-map rebuild).
    if (this.livePlay) {
      const outsThisPlay = Math.max(0, m.hud.outs - this.livePlay.outsBefore);
      this.livePlay = undefined;
      this.phase = 'resolving';
      this.charging = false;
      this.runners = this.liveView.settlePlay({ baseIds: [...m.hud.bases], outs: outsThisPlay });
      this.netFramePrev = undefined;
      this.netFrameNext = undefined;
    }
    this.netApplyHud(m.hud);
    this.netSyncRunners(m.hud);
    // Fresh batter → the intro beat.
    if (m.hud.batterId && m.hud.batterId !== this.netShownBatterId) {
      this.netShownBatterId = m.hud.batterId;
      const char = getCharacter(m.hud.batterId);
      this.showBatter(char, !this.localHumanBats());
      this.scoreboard.setBatter(char.name, this.gameLineFor(char.id), this.localHumanBats() && neverSwings(char));
      if (this.localHumanBats()) {
        this.swingType = alwaysBunts(char) ? 'bunt' : 'normal';
        this.showSwingChips();
      }
      this.showSpendChips();
    }
    // We field: arm our own mound ceremony for the coming pitch.
    if (m.next === 'pitch' && !this.localHumanBats() && !this.pitchSelect && this.phase !== 'aiming') {
      this.time.delayedCall(FLOW.BETWEEN_PITCH_MS, () => {
        if (this.pitchSelect || this.phase === 'aiming' || this.phase === 'ended' || this.livePlay) return;
        this.beginPitchTurn();
      });
    }
  }

  private netGuestAtBat(m: NetMsg & { t: 'atBat' }): void {
    this.armedSteal = undefined;
    this.clearPitchVisuals();
    this.phase = 'resolving';
    const r = m.result;
    const prevBatter = this.battingSeat().humanBats ? this.batter : this.cpuBatter;
    if (r.kind === 'ball') this.scoreboard.umpCall('BALL!', BALL_GREEN);
    else if (r.kind === 'foul') this.scoreboard.umpCall('FOUL!', COLORS.white);
    else if (r.kind === 'strike') this.scoreboard.umpCall('STRIKE!', COLORS.gold);
    if (m.movements.length > 0 && prevBatter) {
      this.setView('wide');
      this.animateBaserunning(m.movements, prevBatter);
      this.removeBatter();
    }
    this.netApplyHud(m.hud);
    this.flashAnnounce(
      r.description,
      r.kind === 'hit' ? COLORS.gold : r.kind === 'ball' ? BALL_GREEN : COLORS.white,
      FLOW.BANNER_HOLD_MS
    );
  }

  private netGuestPitchLaunch(m: NetMsg & { t: 'pitchLaunch' }): void {
    if (this.phase === 'ended') return;
    if (!this.localHumanBats()) this.netGuestAbortMound();
    this.setView('close');
    if (!this.localHumanBats()) return; // our pitch — the windup already played
    this.swingChips?.setVisible(true);
    // We bat: run the local flight and arm the swing. The timing window is
    // OURS — the host only learns the resolved band/cursor.
    this.phase = 'pitching';
    this.swung = false;
    this.declinedSwing = false;
    this.pitchStart = this.time.now;
    this.pitchTravelMs = m.travelMs;
    this.pitchPlan = m.plan;
    this.pitchIsWild = m.wild;
    audio.pitchWoosh();
    const start = this.rig.releasePoint;
    const endPt = m.plan ? plateToScreen(m.plan.actual) : plateToScreen({ x: m.wild ? 60 : 0, y: 0 });
    if (SHOW_TIMING_RING && !neverSwings(this.swinger())) {
      const rc = m.plan ? endPt : plateToScreen({ x: 0, y: 0 });
      this.showSwingTarget(rc);
      this.ringShrink = this.add
        .circle(rc.x, rc.y, PLATE_VIEW.RING_R)
        .setStrokeStyle(5, m.wild && !m.plan ? COLORS.red : COLORS.white)
        .setDepth(PLATE_VIEW.DEPTH + 5);
      this.ringShrink.setScale(3.6);
      this.tweens.add({ targets: this.ringShrink, scale: 1, duration: m.travelMs, ease: 'Sine.in' });
    }
    const ball = this.add.circle(start.x, start.y, 10, COLORS.white).setDepth(PLATE_VIEW.DEPTH + 8);
    ball.setStrokeStyle(2, COLORS.ink);
    this.ball = ball;
    if (m.plan) {
      const plan = m.plan;
      const bendScale = PLATE_VIEW.ZONE.SCALE;
      this.zoneGfx = zoneOutline(this);
      this.scheduleDodge(plan); // mirrors the host's inside-pitch flinch
      this.pitchFx = createPitchFx(this, plan.kind);
      // Linear counter + manual Sine.in on the freeze-remapped progress — the
      // guest mirrors the host's freezeball hold exactly (plan rides the wire).
      const lob = lobHeightPx(m.travelMs); // pure fn of wire travelMs — devices match
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: m.travelMs,
        onUpdate: (tw) => {
          if (this.ball !== ball) return;
          const tLin = tw.getValue() ?? 0;
          const u = flightProgress(plan.kind, tLin);
          const t = 1 - Math.cos((u * Math.PI) / 2);
          const bend = ballCurveAt(plan, t);
          ball.setPosition(
            start.x + (endPt.x - start.x) * t + bend.x * bendScale,
            start.y + (endPt.y - start.y) * t + bend.y * bendScale - lob * Math.sin(Math.PI * t)
          );
          ball.setScale(
            PLATE_VIEW.BALL.SCALE_FROM + t * (PLATE_VIEW.BALL.SCALE_TO - PLATE_VIEW.BALL.SCALE_FROM)
          );
          this.pitchFx?.onUpdate(ball, tLin, t);
        },
        onComplete: () => this.ballAtPlate(ball),
      });
    } else {
      this.tweens.add({
        targets: ball,
        x: endPt.x,
        y: endPt.y,
        scale: { from: PLATE_VIEW.BALL.SCALE_FROM, to: PLATE_VIEW.BALL.SCALE_TO },
        duration: m.travelMs,
        ease: m.wild ? 'Sine.inOut' : 'Sine.in',
        onComplete: () => this.ballAtPlate(ball),
      });
    }
    if (m.plan?.kind !== 'fireball' && m.plan?.kind !== 'freezeball') this.startBallTrail();
    // Yaz's eyes are shut on this device too: the guest is the one swinging.
    this.blindfold(m.travelMs);
    if (this.features.battingCursor && m.plan) this.showSwingCursor();
    if (this.features.steals && m.plan) this.showStealChips(); // armed → rides the swing msg
    if (this.features.juice && !neverSwings(this.swinger())) this.showPowerButton();
  }

  /**
   * Guest, fielding: a pitch launched that we did not throw — the host's clock
   * ran out and the CPU threw for us. Whatever mound UI is still up (the pitch
   * menu, an open bullpen) belongs to a pitch that is already gone.
   */
  private netGuestAbortMound(): void {
    if (!this.pitchSelect && !this.reliefOverlay) return;
    this.pitchAutoPick?.remove(false);
    this.pitchAutoPick = undefined;
    this.pitchSelect?.destroy();
    this.pitchSelect = undefined;
    this.reliefIdle?.remove(false);
    this.reliefIdle = undefined;
    this.reliefOverlay?.destroy();
    this.reliefOverlay = undefined;
    this.reliefBtn?.destroy();
    this.reliefBtn = undefined;
    this.phase = 'resolving';
  }

  private netGuestLiveStart(m: NetMsg & { t: 'liveStart' }): void {
    this.onLiveContact();
    this.clearPitchVisuals();
    this.fieldAssignment = m.assignment;
    this.liveView.buildDefense(this.fieldAssignment);
    // Structurally-valid puppet state — NEVER stepped; the frames drive it.
    this.livePlay = startLivePlay({
      mode: m.mode,
      launch: m.launch,
      batter: m.batter,
      baseRunners: m.baseRunners,
      defense: m.assignment.map((a) => this.fielderFor(a)),
      outs: m.outs,
      params: this.liveParams,
      geo: this.geo,
    });
    applyFrame(this.livePlay, m.frame);
    this.netFramePrev = m.frame;
    this.netFrameNext = m.frame;
    this.netFrameAt = this.time.now;
    this.setView('wide');
    this.phase = m.mode === 'defense' ? 'fielding' : 'running';
    this.pressAt = this.lastPointerAt = -Infinity;
    this.pendingThrow = undefined;
    this.pendingDive = false;
    this.pendingRun = false;
    this.pendingSend = undefined;
    this.pendingHold = undefined;
    this.pendingQueue = undefined;
    this.charging = false;
    const guestActs = !this.remoteActs();
    this.removeBatter();
    const batterToken = this.makeRunner(getCharacter(m.batter.charId));
    const firstPlay = m.mode === 'defense' ? this.firstFieldPlay : this.firstRunPlay;
    if (m.mode === 'defense') this.firstFieldPlay = false;
    else this.firstRunPlay = false;
    this.liveView.beginPlay(this.livePlay, {
      runnerTokens: this.runners,
      batterToken,
      batterId: m.batter.charId,
      manualBaserunning: this.features.manualBaserunning,
      firstPlay,
      prompts: guestActs,
    });
    this.runners = new Map();
  }

  /** Stream local intents to the host + render between its frames. */
  private netGuestUpdate(): void {
    const lp = this.livePlay;
    if (!lp) return;
    const acting = !this.remoteActs();
    if (acting && this.phase === 'fielding') {
      const msg: NetMsg & { t: 'liveInput' } = { t: 'liveInput' };
      let send = false;
      if (this.time.now - this.lastGuestSendAt >= 1000 / NET.FRAME_HZ) {
        msg.pointer = this.lastPointer;
        msg.pointerActive = this.steeringNow();
        send = true;
        this.lastGuestSendAt = this.time.now;
      }
      if (this.pendingThrow) {
        msg.throwTo = this.pendingThrow;
        this.pendingThrow = undefined;
        this.charging = false;
        this.liveView.releaseCharge();
        send = true;
      }
      if (this.pendingDive) {
        msg.dive = true;
        this.pendingDive = false;
        send = true;
      }
      if (send) this.guestSend(msg);
    } else if (acting && this.phase === 'running') {
      const msg: NetMsg & { t: 'liveInput' } = { t: 'liveInput' };
      let send = false;
      if (this.pendingRun) {
        msg.run = true;
        this.pendingRun = false;
        send = true;
      }
      if (this.pendingSend) {
        msg.send = this.pendingSend;
        this.pendingSend = undefined;
        send = true;
      }
      if (this.pendingQueue) {
        msg.queue = this.pendingQueue;
        this.pendingQueue = undefined;
        send = true;
      }
      if (this.pendingHold) {
        msg.hold = this.pendingHold;
        this.pendingHold = undefined;
        send = true;
      }
      if (send) this.guestSend(msg);
    }
    // Interpolated render: 20 Hz wire → per-frame draw.
    if (this.netFramePrev && this.netFrameNext) {
      const span = 1000 / NET.FRAME_HZ;
      const alpha = Math.min(1, (this.time.now - this.netFrameAt) / span);
      applyFrame(lp, lerpFrames(this.netFramePrev, this.netFrameNext, alpha));
      this.liveView.render(lp);
    }
  }

  private netGuestGameOver(m: NetMsg & { t: 'gameOver' }): void {
    this.netApplyHud(m.hud);
    this.removeBatter();
    this.phase = 'ended';
    this.setView('wide');
    this.time.delayedCall(400, () => {
      this.scene.start('Result', {
        playerScore: this.seats[0].score,
        aiScore: this.seats[1].score,
        playerTeam: this.playerTeam,
        aiTeam: this.aiTeam,
        matchType: this.matchType,
        netRole: this.netRole,
        awayIdentity: this.seats[0].identity,
        homeIdentity: this.seats[1].identity,
      });
    });
  }

  /**
   * If a CPU runner took off on this pitch, race them first (a quick tap on
   * the throw-down prompt sharpens the catcher's arm), then fold in the
   * at-bat result. Fouls and ball-four are dead balls — the runner goes back.
   */
  private resolveCpuStealThen(result: AtBatResult, queued = false): void {
    const from = this.cpuStealFrom;
    this.cpuStealFrom = undefined;
    const token = from !== undefined ? this.runners.get(from) : undefined;
    if (from === undefined || !token || !liveStealPitch(result.kind, applyAtBat(this.halfState, result))) {
      this.applyCpuResult(result);
      return;
    }

    this.promptStealTap(from, (reactMs) => {
      const runner = getCharacter(token.getData('id') as string);
      const catcher = getCharacter(this.fieldAssignment.find((a) => a.position === 'C')!.charId);
      const reactBonus = stealReactBonus(reactMs);
      const safe = rollSteal(
        {
          runnerSpeed: runner.stats.speed,
          edge: stealEdgeFor(runner),
          catcherArm: catcher.stats.pitching,
          pitchKind: this.lastPitchKind ?? null,
          reactBonus,
        },
        () => Math.random()
      );
      if (!safe && neverTagged(runner)) {
        this.slipTheTag(from, token, runner);
        this.time.delayedCall(STEAL_REACT.DASH_MS + FLOW.RUN_SETTLE_PAD_MS, () => this.applyCpuResult(result));
        return;
      }
      // Resolve the roll once. Post the out at the tag, then carry the
      // steal call into the pitch result so a ball call can't erase it.
      this.animateSteal(from, token, safe, true, () => {
        this.halfState = applySteal(this.halfState, from, safe).state;
        this.time.delayedCall(FLOW.RUN_SETTLE_PAD_MS, () => {
          if (isHalfOver(this.halfState)) this.endHalf();
          else this.applyCpuResult(result, { from, safe });
        });
      });
    }, queued);
  }

  private showStealCue(from: 1 | 2): ReturnType<typeof pill> {
    const cue = pill(this, GAME_WIDTH / 2, HUD.STRIP.TOP - 28, `🚨 STEAL! TAP TO THROW TO ${bagName(from + 1)}!`, {
      fill: COLORS.red,
      textColor: '#ffffff',
      fontSize: 26,
    });
    this.pinUI(cue.container.setDepth(95));
    this.stealCue = cue;
    return cue;
  }

  private clearStealCue(): void {
    this.stealTimeout?.remove(false);
    this.stealTimeout = undefined;
    this.stealTap = undefined;
    this.stealQueued = false;
    this.stealCue?.container.destroy();
    this.stealCue = undefined;
  }

  /** Time the local defender and net guest on their own scene clocks.
   * GOLDLOG: even an armed throw creates the prompt Text before rollSteal
   * because its canvas-texture UUID draws Math.random. */
  private promptStealTap(from: 1 | 2, done: (reactMs: number) => void, queued = false): void {
    this.setView('wide');
    this.showStealCue(from);
    const start = this.time.now;
    const finish = (reactMs: number) => {
      this.clearStealCue();
      done(reactMs);
    };
    if (queued) return finish(0);
    const { READ_MS, WINDOW_MS } = STEAL_REACT;
    this.stealTap = () => finish(stealReactionMs(this.time.now - start));
    this.stealTimeout = this.time.delayedCall(READ_MS + WINDOW_MS, () => finish(WINDOW_MS));
  }

  private applyCpuResult(result: AtBatResult, steal?: { from: 1 | 2; safe: boolean }): void {
    const prevBatter = this.cpuBatter;
    const applied = applyAtBat(this.halfState, result);
    this.halfState = applied.state;
    if (applied.runsScored > 0) this.battingSeat().score += applied.runsScored;
    // The fielding seat threw the K — charge its meter (and its pitcher's line).
    if (result.kind === 'strike' && applied.batterOut) {
      const fseat = this.fieldingSeat();
      this.gainJuiceSeat(fseat, 'strikeoutThrown', fseat.pitcher!.ability);
      this.callIt('strikeoutPitched', { name: prevBatter.name });
      if (this.seasonGame && fseat.recordsStats) fseat.stats.push({ t: 'kThrown', kid: fseat.pitcher!.id });
    }
    // The box records the CPU/remote batter too (the season feed never
    // records this side in solo — the strip's AT BAT line still should).
    this.boxPitch(prevBatter.id, result, applied);
    const walked = result.kind === 'ball' && applied.batterDone;

    let runDelay = 0;
    if (applied.movements.length > 0) {
      this.setView('wide'); // runners moving — show the bases
      runDelay = this.animateBaserunning(applied.movements, prevBatter);
      this.removeBatter();
    }

    if (applied.runsScored > 0) audio.cheer();

    const color =
      result.kind === 'hit'
        ? COLORS.gold
        : result.kind === 'ball'
          ? BALL_GREEN
          : result.kind === 'out' || result.kind === 'strike'
            ? COLORS.gold // an out for THEM is good news for you
            : COLORS.white;
    if (result.kind === 'foul') this.scoreboard.umpCall('FOUL!', COLORS.white);
    const struckOut = result.kind === 'strike' && applied.batterOut;
    // YOUR strikeout victim slumps too.
    if (struckOut) this.rig.reactBatter('upset', ANIM.REACT_HOLD_MS);
    let msg = walked
      ? result.description.startsWith('Hit by the pitch')
        ? `${prevBatter.name} got hit! Free base!`
        : `${prevBatter.name} walks!`
      : struckOut
        ? `STRIKEOUT!\nYou got ${prevBatter.name}!`
        : result.kind === 'ball'
          ? result.description
          : `${prevBatter.name}: ${result.description}`;
    if (applied.runsScored > 0)
      msg += `\n+${applied.runsScored} FOR CPU`;
    const big = walked || struckOut || applied.runsScored > 0;
    if (steal) {
      const pitch = struckOut ? 'STRIKEOUT!' : result.kind === 'strike' ? 'STRIKE!'
        : result.description.startsWith('Ball!') ? result.description : `BALL! ${result.description}`;
      msg = `${stealCall(steal.from, steal.safe)}\n${pitch}`;
    }
    this.flashAnnounce(msg, steal ? (steal.safe ? COLORS.red : COLORS.gold) : color, big ? FLOW.BIG_BANNER_HOLD_MS : FLOW.BANNER_HOLD_MS);
    this.refreshHud();
    this.hostCast({ t: 'atBat', result, movements: applied.movements, hud: this.hudSnap() });

    // Walk-off: the HOME seat just took the lead in the bottom of the final
    // inning (home/away are seat POSITIONS — seats[1]/seats[0] — not roles).
    if (isWalkOff(this.inning, this.regulation, this.half, this.seats[1].score, this.seats[0].score)) {
      this.phase = 'ended';
      this.flashAnnounce(`WALK-OFF!\n${this.seats[1].identity ? teamName(this.seats[1].identity) : 'CPU'} WINS!`, COLORS.red, FLOW.BIG_BANNER_HOLD_MS);
      this.time.delayedCall(
        Math.max(FLOW.BIG_BANNER_HOLD_MS + 200, runDelay + FLOW.RUN_SETTLE_PAD_MS),
        () => this.gameOver()
      );
      return;
    }

    this.hostCast({
      t: 'settle',
      hud: this.hudSnap(),
      next: isHalfOver(this.halfState) ? 'half' : applied.batterDone ? 'batter' : 'pitch',
    });

    const delay = Math.max(
      FLOW.CPU_STEP_MS,
      big ? FLOW.BIG_BANNER_HOLD_MS : 0,
      runDelay + FLOW.RUN_SETTLE_PAD_MS
    );
    // Same deal on the mound: the ceremony plays inside this dead beat, before
    // the pitch menu opens, so the pitching half stops being 2.2s of empty ump call.
    const ceremony =
      !isHalfOver(this.halfState) && !applied.batterDone && this.rig.visible ? this.ceremonyMs : 0;
    this.time.delayedCall(Math.max(0, delay - ceremony), () => {
      if (ceremony) {
        this.ceremonyThen(() => this.beginPitchTurn());
        return;
      }
      if (applied.batterDone) this.battingSeat().lineupIdx += 1;
      if (isHalfOver(this.halfState)) {
        this.endHalf();
      } else if (applied.batterDone) {
        this.nextCpuBatter();
      } else {
        this.beginPitchTurn();
      }
    });
  }

  private showPitchFeedback(band: PitchBand, automatic: boolean, errorMs?: number): void {
    // Only an actual tap gives us a direction. Band-only callers have none.
    const good = !errorMs ? 'GOOD TIMING!' : errorMs < 0 ? 'GOOD · A BIT EARLY' : 'GOOD · A BIT LATE';
    const map: Record<PitchBand, { label: string; color: number }> = {
      perfect: { label: 'GREAT TIMING!', color: COLORS.gold },
      good: { label: good, color: 0x3fae6b },
      weak: { label: 'ok', color: 0xff8c42 },
      wild: { label: 'WILD!', color: COLORS.red },
    };
    const f = map[band];
    const p = this.pitchCalloutPos();
    floatingText(this, p.x, p.y, automatic ? 'AUTO PITCH!' : f.label, f.color, band === 'perfect' ? 36 : 30);
  }

  // --- Little visual helpers ----------------------------------------------
  /** Replace the stance immediately when the same kid appears as a runner. */
  private removeBatter(): void {
    this.walkInCycle?.stop(false);
    this.walkInCycle = undefined;
    this.batterIdle?.stop();
    this.batterSwingSeq?.cancel(false); // stale swing timers must not re-pose the new sprite
    this.batterSwingSeq = undefined;
    if (this.batterSprite) {
      this.tweens.killTweensOf(this.batterSprite);
      this.batterSprite.destroy();
      this.batterSprite = undefined;
    }
    this.worldBatterId = '';
  }

  private showBatter(char: Character, walkIn = false): void {
    this.removeBatter();
    this.worldBatterId = char.id;

    // The batting-stance pose has the bat baked in, drawn facing the pitch.
    const hq2 = project(HOME);
    const targetX = hq2.x - 70;
    const spr = this.add
      .image(walkIn ? GAME_WIDTH + 50 : targetX, hq2.y + 6, poseKey(char.id, 'bat'))
      .setOrigin(0.5, 1)
      .setDepth(28);
    const s = (KID_SIZE.BATTER_H * depthScale(HOME)) / spr.height;
    spr.setScale(s);
    this.batterSprite = spr;
    this.batterScale = s;

    if (walkIn) {
      // Jog to the plate with real run frames (facing left = flipX on).
      spr.setFlipX(true);
      this.walkInCycle = runCycle(this, spr, char.id);
      this.tweens.add({
        targets: spr,
        x: targetX,
        duration: 460,
        ease: 'Sine.out',
        onComplete: () => {
          if (this.batterSprite !== spr) return;
          this.walkInCycle?.stop(false);
          this.walkInCycle = undefined;
          spr.setFlipX(false);
          spr.setTexture(poseKey(char.id, 'bat'));
          this.startBatterIdle(spr, s);
        },
      });
      return;
    }

    // Entrance, then a gentle "breathing" idle (scaleY only, so a swing can
    // still tilt/step the body without fighting it).
    this.tweens.add({
      targets: spr,
      scaleX: { from: s * 1.15, to: s },
      scaleY: { from: s * 1.15, to: s },
      duration: 200,
      ease: 'Back.out',
      onComplete: () => this.startBatterIdle(spr, s),
    });
  }

  private startBatterIdle(spr: Phaser.GameObjects.Image, s: number): void {
    if (this.batterSprite !== spr) return;
    this.batterIdle = this.tweens.add({
      targets: spr,
      scaleY: s * 1.04,
      duration: 850,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    });
  }

  /**
   * The swing, both views: a real frame sequence (load stance → swingMid at
   * the contact moment → swingFollow held, then back to the stance) with a
   * small body whip on top. `whiff` holds the follow-through longer and
   * over-rotates — the kid swung himself around. Presentation only: no game
   * state ever waits on these timers.
   */
  private animateSwing(whiff = false): void {
    if (this.rig.visible) this.rig.swingBatter(whiff); // the rear-view kid swings through frames
    this.batterIdle?.stop();
    const spr = this.batterSprite;
    const id = this.worldBatterId;
    if (spr && id) {
      this.batterSwingSeq?.cancel(false);
      spr.setScale(this.batterScale); // clear any mid-breath scale
      // The load frame lands synchronously (a delayedCall(0) would leave the
      // resting stance visible for one tick); contact/follow-through stay at
      // their exact times so the hit-pause still catches the contact frame.
      spr.setTexture(poseKey(id, 'swingLoad'));
      this.batterSwingSeq = poseSequence(
        this,
        spr,
        [
          { key: poseKey(id, 'swingMid'), atMs: ANIM.SWING_MS * ANIM.SWING_CONTACT_FRAC },
          { key: poseKey(id, 'swingFollow'), atMs: ANIM.SWING_MS },
        ],
        {
          restoreTo: poseKey(id, 'bat'),
          restoreAtMs: ANIM.SWING_MS + ANIM.SWING_FOLLOW_MS + (whiff ? ANIM.SWING_WHIFF_EXTRA_MS : 0),
          onRestore: () => this.startBatterIdle(spr, this.batterScale),
        }
      );
      this.tweens.add({ targets: spr, angle: 10, duration: ANIM.SWING_MS, yoyo: true, ease: 'Quad.out' });
      this.tweens.add({ targets: spr, x: spr.x + 8, duration: ANIM.SWING_MS, yoyo: true, ease: 'Quad.out' });
    }
  }

  private showBandFeedback(band: SwingBand, timed = band, read?: SwingRead): void {
    const { label, grade } = swingCue(timed, band, read);
    const colors = { perfect: COLORS.gold, good: 0x3fae6b, weak: 0xff8c42, miss: COLORS.red };
    // Contact cuts to the wide field immediately. Keep the timing grade
    // above both the strike zone and the first/third-base controls.
    this.pinUI(floatingText(this, GAME_WIDTH / 2, 22, label, colors[grade], 24, 0));
  }

  private flashAnnounce(text: string, color: number, hold = FLOW.BANNER_HOLD_MS): void {
    // Reserve the row above for the swing grade. Fit the entire call to
    // the banner even for a second line of runs or a long player name.
    this.announce.setLineSpacing(-10).setText(text);
    const { W, H } = HUD.ANNOUNCER;
    const scale = Math.min(1, (W - 24) / this.announce.width, H / this.announce.height);
    this.announce.setColor('#' + color.toString(16).padStart(6, '0'));
    this.announce.setScale(scale * 0.6);
    this.announce.setAlpha(1);
    this.announceBg.setAlpha(0.55);
    this.tweens.add({ targets: this.announce, scale, duration: 180, ease: 'Back.out' });
    this.tweens.add({ targets: [this.announce, this.announceBg], alpha: 0, delay: hold, duration: 250 });
  }

  /**
   * ONE pointer, routed by phase: batting -> swing, mound -> throw,
   * fielding -> steer / hold-to-charge a throw, running -> "everybody GO!".
   */
  private bindSwingInput(): void {
    const shift = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT, false);
    // Wide-view (field) input goes through the 3/4 projection. Rig input
    // (the swing cursor) uses lastScreenPointer instead — RAW screen coords,
    // never unprojected, because the rig isn't drawn in field space.
    const toLogical = (p: Phaser.Input.Pointer): Vec => {
      const w = this.cameras.main.getWorldPoint(p.x, p.y);
      return unproject({ x: w.x, y: w.y });
    };

    this.input.on('pointermove', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.spectator || this.remoteActs()) return; // net: don't fight the injected remote stream
      if (this.swingCursor && (over?.length || newBoostAt(this, p, this.uiCam))) return; // keep aim on a boost
      this.lastPointer = toLogical(p);
      // Read the exact ball/landing target above, but tiny tremors must not
      // keep a distant finger steering forever. Never filter throw aim.
      if (this.phase === 'fielding' && !this.charging && !fieldPointerMoved(this.lastScreenPointer, p)) return;
      this.lastScreenPointer = { x: p.x, y: p.y };
      this.lastPointerAt = this.time.now;
      this.holderAtInput = this.livePlay?.ball.heldBy ?? null;
      if (this.charging) {
        this.chargeBase = this.nearestBaseTo(this.lastPointer);
        this.liveView.aimCharge(this.chargeBase, throwBand((this.time.now - this.chargeStart) / LIVE.THROW_METER_MS, this.throwErrorRisk()));
      }
    });

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      // A guest can defend a steal while the host owns the rest of the play.
      if (this.stealTap && !this.spectator) return this.stealTap();
      if (this.spectator || this.remoteActs()) return;
      const boost = newBoostAt(this, p, this.uiCam);
      if (boost) return boost();
      this.lastScreenPointer = { x: p.x, y: p.y };
      this.lastPointer = toLogical(p);
      this.lastPointerAt = this.time.now;
      this.holderAtInput = this.livePlay?.ball.heldBy ?? null;
      if (this.phase === 'pitching') this.checkSwing(true);
      else if (this.phase === 'aiming') this.onThrow();
      else if (this.phase === 'running') {
        if (this.features.manualBaserunning) this.handleRunTap(this.lastPointer);
        else this.pendingRun = true;
      } else if (this.phase === 'fielding') {
        this.pressAt = this.time.now;
        // Grabbing the highlighted kid starts a gesture. Movement gives
        // a direction; a quick release without a drag still dives.
        const play = this.livePlay;
        if (play && (play.ball.phase === 'flight' || play.ball.phase === 'rolling')) {
          const reach = (this.activeLiveParams ?? this.liveParams).pickupRadius;
          const target = play.ball.phase === 'flight' ? play.launch.landing : play.ball.pos;
          if (dist(this.lastPointer, play.fielders[play.active].pos) <= reach &&
              dist(this.lastPointer, target) > reach) this.lastPointerAt = -Infinity;
        }
        this.beginThrowCharge();
      }
    });

    this.input.on('pointerupoutside', () => this.cancelFieldPress());
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.spectator || this.remoteActs()) return;
      if (p.wasCanceled) return this.cancelFieldPress();
      if (this.phase === 'fielding' && this.charging) {
        this.lastPointer = toLogical(p);
        this.releaseThrow();
      } else if (
        this.phase === 'fielding' &&
        this.features.dive &&
        p.getDistance() <= LIVE.DIVE.TAP_SLOP_PX &&
        this.time.now - this.pressAt < LIVE.DIVE.TAP_MAX_MS
      ) {
        // A quick tap while chasing (not charging a throw) = DIVE. Press-and-
        // hold keeps meaning "steer" — only the fast tap lunges.
        this.pendingDive = true;
      } else if (this.phase === 'fielding') {
        this.lastPointerAt = -Infinity;
      }
      this.pressAt = -Infinity;
    });

    const act = () => {
      if (this.spectator || this.pauseRequested || this.replaying) return;
      if (this.stealTap) return this.stealTap();
      if (this.remoteActs()) return;
      if (this.phase === 'pitching') this.checkSwing(true);
      else if (this.phase === 'aiming') this.onThrow();
      else if (this.phase === 'running') {
        if (this.features.manualBaserunning && !shift?.isDown) {
          // Keyboard shortcut: send the lead settled runner.
          const s = this.livePlay;
          const lead = s?.runners
            .filter((r) => r.done === null && !r.tagging && r.to === r.from && r.from < 4)
            .sort((a, b) => b.from - a.from)[0];
          if (lead) this.pendingSend = lead.charId;
        } else {
          this.pendingRun = true;
        }
      }
      else if (this.phase === 'fielding' && this.livePlay?.ball.phase === 'held') {
        // Keyboard shortcut: a solid throw to the sim's best target.
        this.pendingThrow = this.suggestedThrow(this.livePlay);
        this.liveView.markThrowAim(this.pendingThrow.base);
      }
    };
    this.input.keyboard?.on('keydown-SPACE', (e: KeyboardEvent) => {
      if (!e.repeat) act();
    });
    this.bindTimingButton(act);

    // Pause keys. Guard key-repeat so a held key doesn't bounce pause/resume.
    const pauseKey = (e: KeyboardEvent) => {
      if (!e.repeat) this.pauseGame();
    };
    this.input.keyboard?.on('keydown-ESC', pauseKey);
    this.input.keyboard?.on('keydown-P', pauseKey);
  }

  /** The phone's letterbox has room for a thumb. Mirror SPACE at the
   * plate without moving the aiming cursor to the bottom of the screen. */
  private bindTimingButton(act: () => void): void {
    const button = document.getElementById('timing');
    if (!button || this.spectator) return;
    const hide = () => { if (!button.hidden) button.hidden = true; };
    const refresh = () => {
      if (this.remoteActs() || this.pauseRequested || this.replaying) return hide();
      const label = this.phase === 'pitching' && !neverSwings(this.swinger()) ? '🏏 SWING' : this.phase === 'aiming' ? '⚾ PITCH' : '';
      if (!label) return hide();
      if (button.textContent !== label) button.textContent = label;
      if (button.hidden) button.hidden = false;
    };
    const activate = () => {
      if (this.scene.isActive() && (this.phase === 'pitching' || this.phase === 'aiming')) act();
    };
    const press = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      activate();
    };
    const click = (e: MouseEvent) => {
      if (e.detail === 0) activate(); // keyboard or assistive click
    };
    button.addEventListener('pointerdown', press);
    button.addEventListener('click', click);
    this.events.on('postupdate', refresh);
    this.events.on('pause', hide);
    this.events.once('shutdown', () => {
      hide();
      button.removeEventListener('pointerdown', press);
      button.removeEventListener('click', click);
      this.events.off('postupdate', refresh);
      this.events.off('pause', hide);
    });
  }

  private cancelFieldPress(): void {
    this.pressAt = -Infinity;
    if (!this.charging) return;
    this.charging = false;
    this.liveView.cancelCharge();
  }

  /** A fresh press while holding the ball = start charging a throw at a base. */
  private beginThrowCharge(): void {
    const s = this.livePlay;
    if (!s || s.ball.phase !== 'held') return; // still chasing — press just steers
    this.charging = true;
    this.chargeStart = this.time.now;
    this.chargeBase = this.nearestBaseTo(this.lastPointer);
    this.liveView.aimCharge(this.chargeBase, 'hold');
  }

  private releaseThrow(): void {
    // Re-snap to wherever the pointer ended up — dragging onto a base aims there.
    this.chargeBase = this.nearestBaseTo(this.lastPointer);
    this.liveView.aimCharge(this.chargeBase);
    const held = this.time.now - this.chargeStart;
    const power = this.matchType === 'solo' ? releasePower(held)
      : Math.min(1, Math.max(0.2, held / LIVE.THROW_METER_MS));
    this.pendingThrow = { base: this.chargeBase, power };
    this.liveView.markThrowAim(this.chargeBase);
    this.charging = false;
    this.liveView.releaseCharge();
  }

  private nearestBaseTo(p: Vec): 1 | 2 | 3 | 4 {
    let best: 1 | 2 | 3 | 4 = 1;
    let bestD = Infinity;
    for (const base of [1, 2, 3, 4] as const) {
      const d = dist(p, basePos(base));
      if (d < bestD) {
        bestD = d;
        best = base;
      }
    }
    return best;
  }
}

// --- helpers ---------------------------------------------------------------

function bestPitcher(teamIds: string[]): Character {
  return teamIds
    .map(getCharacter)
    .reduce((best, c) => (c.stats.pitching > best.stats.pitching ? c : best));
}
