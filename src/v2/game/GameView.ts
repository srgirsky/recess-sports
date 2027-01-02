// ---------------------------------------------------------------------------
// The game. v2's field, its nine fielders, its batter and every verb you have.
//
// ★ IT LIVED IN `spike/` UNTIL IT STOPPED BEING ONE. Twelve PRs built a complete
// headless sim and a render layer that had never met, and this was the page that
// introduced them: the Look Spike answers "does this look right?", the Anim
// Spike "does this move right?", and this one answered the question neither can
// — DOES IT PLAY RIGHT. It still answers it, at `/v2/?play=1`, but it is now
// also what `App.ts` mounts when a player presses PLAY, and a file the product
// runs on should not be filed under `spike/`. The two review pages stay where
// they are, because they really are spikes.
//
// ★ IT PUMPS THE SIM'S OWN GENERATOR. `simulateGameLive` is the ONE
// implementation of the game flow; `simulateGame` drains it and this pumps it
// against a real clock. A separate live driver would be a second implementation
// and would drift from the 50,000-plate-appearance harness silently.
//
// ★ AND IT STEPS AT A FIXED RATE, NEVER ON THE RENDER DELTA. Every `pace.*`
// record is a real-millisecond claim, and `scripts/simclock.lint.test.js` exists
// because a tempo scalar once put home-to-first at 6995ms while the record went
// on asserting 4197 — with every test green. Real time accumulates, the sim
// steps at its own rate, and there is no tempo dial to add.
//
// ★ THE INSTANT REPLAY IS NOT A TEMPO DIAL. It scales a PLAYBACK clock over
// snapshots the scene recorded of what it drew (`render/replayCues.ts`), and
// while it plays the pump is skipped the way pause skips it — the accumulator
// is zeroed, no sim step is taken, and the game resumes on the same sim
// instant it left. That is the carve-out `simclock.lint.test.js` names for
// v1's replay, kept in the same shape here.
//
// The scene is built by the SAME functions the Look Spike uses. Duplicating
// them would be a second park that drifts from the reviewed one.
// ---------------------------------------------------------------------------

import {
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  DoubleSide,
  EdgesGeometry,
  Fog,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  type AnimationClip,
  type Euler,
  type Object3D,
} from 'three';
import { Renderer } from '../render/Renderer';
import { Lighting } from '../render/Lighting';
import { OutlineRegistry } from '../render/materials/outline';
import { VENUE_LOOKS, buildField, type FieldBuild } from '../render/Field';
import { buildFence, type FenceBuild } from '../render/Fence';
import { buildScenery, type SceneryBuild } from '../render/Scenery';
import { NIGHT_HORIZON, NIGHT_TOP, SKY_HORIZON, SKY_TOP, buildSky } from '../render/Sky';
import { createCharacter, proxyForced } from '../render/CharacterFactory';
import {
  configureModelLoader,
  loadAnimationLibrary,
  loadCharacterAnimationLibrary,
} from '../render/modelLoader';
import { hasDeliveredPerformance } from '../render/assets';
import { AnimationDirector } from '../render/AnimationDirector';
import { attachBatProp, attachGloveProp, attachSignatureProp, attachTeamBandProp, paintTeamBand, paintTeamGear } from '../render/props';
import { buildProceduralClips } from '../render/proceduralClips';
import { heroClipFor, performanceFor } from '../render/performance';
import { impactStrength, surfaceImpact } from '../render/impactCues';
import {
  PITCH_DELIVERY_RELEASE_SEC,
  cpuSwingCue,
  diveClip,
  playEndHoldSec,
  playEventCue,
  slideCue,
  throwPreparationCue,
} from '../render/actionCues';
import type { AnimName } from '../render/clips';
import {
  CAMERA_FAR_FT,
  RIGS,
  chooseCamera,
  controlCamera,
  crowdTaper,
  damp,
  presenceScale,
  type CameraCue,
  type CameraInput,
  type CameraPreset,
} from '../render/cameraCues';
import {
  applyFrame,
  applySnapshot,
  cameraInputFor,
  clearGroundPoses,
  snapshotScene,
  type FrameViewOptions,
  type SceneRefs,
} from '../render/bridge';
import {
  REPLAY,
  foldHighlights,
  isReplayWorthy,
  lerpSnapshot,
  newHighlights,
  replayCamera,
  type PlayHighlights,
  type ReplaySnapshot,
} from '../render/replayCues';
import { pickoffBase, simulateGameLive, type GameResult, type LiveFrame, type SimEvent } from '../sim/game';
import { parseFeatures, type Features } from '../sim/features';
import { alwaysBunts, ballSeenFrac, neverSwings, pitchCardFor, pitchMenu, zoneScale } from '../sim/quirks';
import { DEFAULT_SKILL, SWEET_UNDERCUT_FT, type Skill } from '../sim/assist';
import { FieldGuidance, fieldFocus, flightHint, needsThrowChoice, runnerButton, steeringTarget, throwDestination, type Bag } from '../ui/FieldGuidance';
import { wrongBaseHint, stealHint, stealTarget, extraBaseHint, fieldRouteHint, finalHalf, flyRunHint, gameDecided, queuedRunHint, showRunningTargets, throwHint } from '../ui/playGuidance';
import { timingRing } from '../ui/coachModel';
import { pitchPreview } from '../sim/atbat';
import { pitchAimHint, pitchBreakTarget, pitchMarker, pitchSpreadGuide, pointAtPitch } from '../render/plateGuide';
import type { Shift } from '../sim/shifts';
import { isTired } from '../sim/stamina';
import { SPEND_KINDS, canSpend, isSpecialSpend, spendSide, type PowerKind } from '../sim/juice';
import type { InputVerb } from '../ui/sessionModel';
import { contested, extraBaseRisk, manualRoute, plannedThrow, type PlayInputs, type PlayState } from '../sim/play';
import { SPECIAL_PITCH_KINDS, isSpecialPitch, type PitchKind, type SpecialPitchKind } from '../sim/pitch';
import { runnerOrder } from '../../ui/basepaths';
import { BASEPATH, FIRST, SECOND, THIRD, HOME, basePos, dist, fenceDistAt, pointAt, type FieldGeometry, type Vec2 } from '../sim/field';
import { hash01 } from '../../art/fieldTexture';
import { makeRng } from '../sim/rng';
import { VENUE_GEOMETRY, type VenueId } from '../sim/field';
import { planDefence } from '../sim/lineup';
import { CUSTOM_PLAYER_ID, ROSTER, getCharacter } from '../../data/characters';
import type { Character } from '../../data/types';
import { clampBarrelFt, zoneBandFt, zoneHalfWidthFt } from '../sim/athletes';
import { BALL_RADIUS_FT } from '../sim/ball';
import { BAT, DEFENSE, JUICE, RUN } from '../sim/params';
import { CHARACTER_SCALE, kidHeightFt, kidRootScale } from '../render/ProxyCharacter';
import { UNIFORM_COLORS } from '../../art/palette';
import { jerseyHex } from '../render/materials/registry';
import type { KidView } from '../render/CharacterModel';
import {
  DRAFT_BENCH_X_FT,
  DRAFT_CAST_POSITIONS,
  DRAFT_CPU_POSITIONS,
  DRAFT_PLAYER_POSITIONS,
  draftHeroPose,
  draftHeroFacing,
  draftStageCast,
  type DraftStageCast,
  type DraftSpotlightMode,
} from '../render/draftPresentation';
import { Scoreboard } from '../ui/Scoreboard';
import { Fireworks } from '../render/Fireworks';
import { InningBreak } from '../ui/InningBreak';
import { Matchup } from '../ui/Matchup';
import { MatchupTally } from '../ui/matchupModel';
import { OUT_LEAD_MS, PlayCallouts } from '../ui/PlayCallouts';
import { CALLOUT_TOTAL_MS } from '../ui/playCalloutModel';
import { scoreboardModel, type ScoreboardTeams } from '../ui/scoreboardModel';
import { controlHint, controlsAt, humanSideOf, openingBeat, type PlayerControlMode } from './controlMode';
import type { Cue, OnlineSeat } from '../net/OnlineSeat';
import { NET_GRACE_SEC, otherSide, roleOf } from '../net/inputWire';
import { configureCharacterPortraits } from '../render/characterPortrait';
import { TeamMarkers } from '../render/TeamMarkers';
import { bagTargetFeet, BALL_DRAW_RADIUS_FT } from '../render/readabilityCues';

/**
 * How long the pitch frame is held PAST the crossing, seconds.
 *
 * ★ WITHOUT IT YOU CAN ONLY EVER BE EARLY. The view used to advance the instant
 * the ball reached the plate, so the latest reachable swing was exactly on time
 * and half the timing window — every late swing — was unreachable by
 * construction. Sized above the window's own edge (contact survives to about
 * ±0.22s, measured) so the whole of it is playable.
 */
const SWING_TAIL_SEC = 0.35;

/**
 * How long the pitcher may take before the ball is thrown for him, seconds.
 *
 * Like Classic's FLOW.PITCH_CLOCK_MS, this keeps the windup from hanging.
 * At expiry the selected pitch goes to the marked spot, even if the player
 * took the whole clock to read the options.
 */
const PITCH_CLOCK_SEC = 8;

// Solo fielders get a short choice at pickup. The whole race waits so
// choosing a bag costs neither side ground. Early taps skip the wait.
const THROW_CHOICE_SEC = 1.5;

/** The four kinds every pitcher has, in the order the picker shows them. Keys 1-4. */
const KINDS: PitchKind[] = ['fastball', 'changeup', 'curve', 'screwball'];
/**
 * The three specials (`features.specialPitches`), appended below the four
 * and shown only with the flag on. Keys 5-7. A special is a SPEND off the
 * juice meter: a card reads as broke (`aria-disabled`, `.is-broke`) when
 * `canSpend` says the person's side cannot cover it, and the sim re-checks
 * every proposal regardless (`game.ts` downgrades one it cannot pay for).
 */
const SPECIAL_KINDS: ReadonlyArray<SpecialPitchKind> = SPECIAL_PITCH_KINDS;
/** Where a special card sits in the picker, 1-based — the base four are 1-4. */
const specialKey = (kind: SpecialPitchKind): number => KINDS.length + SPECIAL_KINDS.indexOf(kind) + 1;

/**
 * What each pitch card shows. Icon first, one short word — the design pillar
 * is minimal reading, and BB2001/BB2026 both sell the pitch with the card art
 * (HEAT's flame, the hooks' curved path) rather than the label. The specials
 * do not reuse the fastball's flame or the turbo chip's gust: a kid who
 * cannot read tells the seven cards apart by icon alone.
 */
const PITCH_CARDS: Record<PitchKind, { icon: string; label: string }> = {
  fastball: { icon: '🔥', label: 'FAST' },
  changeup: { icon: '🐢', label: 'SLOW' },
  curve: { icon: '🌈', label: 'CURVE' },
  screwball: { icon: '🌀', label: 'TWISTY' },
  crazy: { icon: '🤪', label: 'CRAZY' },
  fireball: { icon: '☄️', label: 'BLAZE' },
  freezeball: { icon: '🧊', label: 'FLOATER' },
};

/**
 * What each spend chip shows (`features.juice`). Icon first, one short word,
 * for the reason the pitch cards are; the key is for keyboards and hides on
 * touch. The COST is not printed: a chip only appears when the sim's own
 * `canSpend` says the side can afford it, so a kid never reads a number.
 */
const SPEND_CARDS: Record<PowerKind, { icon: string; label: string; key: string }> = {
  powerSwing: { icon: '💥', label: 'POWER', key: 'Q' },
  turboLegs: { icon: '💨', label: 'TURBO', key: 'W' },
  goldenGlove: { icon: '🧤', label: 'GLOVE', key: 'E' },
};

/** How long a between-pitch beat lasts, seconds. v1's `FLOW.BETWEEN_PITCH_MS`. */
const BETWEEN_SEC = 2.55;
/** The half-end beat, where the inning board shows. Longer than a pitch beat
 *  on purpose: a line score is READ, not glanced — BB2026 holds its park
 *  scoreboard about this long, and 2.55s was the audit-era blink. */
const HALF_BREAK_SEC = 4.5;
/** The sim's own tick. Never the render delta — see the header. */
const SIM_HZ = 60;
/** Hold on a pickoff tag before the runner leaves the field. */
const STEAL_OUT_LINGER_SEC = 1.6;
/** How far along the basepath the tag gets him: short of the bag, not on it. */
const STEAL_TAG_FRAC = 0.82;
/** A runner picked off is tagged this far off his bag, diving. */
const PICKOFF_TAG_FRAC = 0.06;
/** A runner who got back holds his bag this long before the pitcher may go on. */
const PICKOFF_SAFE_HOLD_SEC = 0.5;
/** How far a leaning runner's false break carries him, basepaths, before he turns. */
const PICKOFF_LEAN_FRAC = 0.04;
/** A runner's feet while he is diving back, ft/s — presentation, the race is the sim's. */
const PICKOFF_RETURN_FTS = 12;
/** How close a tap must land to a bag to mean "throw there", ft. */
const BAG_TAP_FT = 14;

/**
 * How long a game is, in innings, and what that costs in minutes.
 *
 * ★ THE SIM'S DEFAULT IS SIX AND THE PRODUCT'S IS TWO, DELIBERATELY.
 * `GAME.REGULATION_INNINGS` is 6 and every harness record — `sim.gameShape`'s
 * 861 games, the 50,000-plate-appearance sweep — was measured at it; changing it
 * would silently restate all of them. So the SIM keeps its measurement default
 * and the PRODUCT chooses its own, which is what `GameSpec.regulationInnings`
 * is for.
 *
 * ★ AND THE PRODUCT'S ANSWER IS SHORT, BECAUSE THE BRIEF SAYS SO. "Short games"
 * is one of three design pillars for a four-to-eight-year-old audience, and v1
 * ships `INNINGS = 2`. v2 had been defaulting to the sim's 6 — measured at 217
 * pitches and about 17 minutes, against v1's 60 pitches and 5. Three and a half
 * times the sitting, from a constant nobody chose.
 */
const INNINGS_CHOICES = [
  { innings: 2, label: 'SHORT', minutes: 5 },
  { innings: 3, label: 'NORMAL', minutes: 9 },
  { innings: 6, label: 'LONG', minutes: 17 },
] as const;
export const GAME_LENGTHS = INNINGS_CHOICES;
export const DEFAULT_INNINGS = 2;

/** Which bag a tap meant, or null for "somewhere on the field". */
function nearestBase(at: Vec2, radius: number): 1 | 2 | 3 | 4 | null {
  const bags: Array<[1 | 2 | 3 | 4, Vec2]> = [
    [1, FIRST],
    [2, SECOND],
    [3, THIRD],
    [4, HOME],
  ];
  let best: 1 | 2 | 3 | 4 | null = null;
  let bestD = radius;
  for (const [n, p] of bags) {
    const d = dist(at, p);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** Hair and caps rise above `HeadTop_End`; frame the candidate with room. */
const DRAFT_HAIR_ALLOWANCE = 1.1;
/** The draft camera's downward look, kept as it backs off (was eye (0,3.6,-12.2) at (0,2.55,1.6)). */
const DRAFT_LOOK = new Vector3(0, 2.55 - 3.6, 1.6 + 12.2).normalize();
/** The draft eye's distance from the candidate: the old rig's, clear of the backstop. */
const DRAFT_EYE_FT = 12.4;
/** Two staged kids may share at most this much of the smaller silhouette box. */
export const DRAFT_MAX_OVERLAP = 0.2;
/** Silhouette margin beyond the skeleton, as a share of the kid's box height. */
const DRAFT_BODY_PAD = 0.12;

/** Intersection over the SMALLER box's area. */
function overlapShare(a: readonly [number, number, number, number], b: readonly [number, number, number, number]): number {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const area = (r: readonly [number, number, number, number]) => Math.max(1e-6, (r[2] - r[0]) * (r[3] - r[1]));
  return (w * h) / Math.min(area(a), area(b));
}

export class GameView {
  /**
   * ★ THE PARK IS MIRRORED AT THE ROOT, and this is the only flip.
   *
   * The sim puts FIRST at +x (`sim/field.ts`) and calls +x "right field", but
   * a y-up right-handed camera behind home on −z maps world +x to SCREEN
   * LEFT — so the shipped park drew first base up the left edge, a mirror
   * image of v1, BB2001, BB2026 and every broadcast. The field is symmetric
   * enough that no gate could see it; only a runner legging out a grounder
   * told the truth. `scene.scale.x = -1` mirrors gameplay objects AND venue
   * geometry together, so an asymmetric fence ("short left line") can never
   * disagree with the runner on it. three.js flips the cull face when a world
   * matrix determinant goes negative, so winding, normals and the outline
   * hulls all survive.
   *
   * The corollary: WORLD space is now the mirror of SIM space. Everything
   * inside `this.scene` keeps speaking sim coordinates and displays mirrored
   * for free — but every seam that crosses between world and sim OUTSIDE the
   * graph must negate x. There are exactly three: the pointer raycasts
   * (`toField`/`toPlate`), the camera focus in `driveCamera`, and the draft
   * presentation pass, which is authored in visual coordinates and renders
   * with the mirror suspended.
   */
  private readonly scene = new Scene();
  private readonly teamMarkers = new TeamMarkers();
  private readonly playingColors = new Map<string, number>();
  private bagRadius = BAG_TAP_FT;
  private readonly camera: PerspectiveCamera;
  /** The same scene through the draft schoolyard's full-width clipped camera. */
  private readonly draftCamera = new PerspectiveCamera(32, 1, 0.25, 160);
  private readonly renderer: Renderer;
  private lighting: Lighting;
  private readonly outlines = new OutlineRegistry();
  private readonly clipLibrary = buildProceduralClips();
  /** Delivered shared motion. The procedural library remains a per-clip fallback. */
  private deliveredClips: AnimationClip[] = [];
  /** Optional authored takes, loaded only for ids named by the asset manifest. */
  private readonly performanceClips = new Map<string, AnimationClip[]>();
  private readonly performanceWarnings = new Set<string>();
  /** Last applied and currently requested kit, kept separate for async swaps. */
  private readonly dressed = new Map<string, number>();
  private readonly dressTargets = new Map<string, number>();
  private readonly dressPending = new Map<string, Promise<void>>();
  private readonly dressVersions = new Map<string, number>();
  private readonly teamUniforms = new Map<string, number>();
  private readonly draftPersonal = new Set<string>();

  private field!: FieldBuild;
  private fence!: FenceBuild;
  private scenery!: SceneryBuild;
  /** Day or night. `?night=1` seeds it; the team screen's chip flips it live. */
  private night: boolean;
  private sky!: Mesh;
  /** Built lazily on the first night homer — a day game never pays for it. */
  private fireworks: Fireworks | null = null;
  /** Plate-scale spark pool: same system as the sky shells, sized for 18ft away. */
  private impactBurst: Fireworks | null = null;
  /** The wide camera needs a larger fleck than the plate camera. */
  private surfaceBurst: Fireworks | null = null;
  private burstQueue: Array<{ delay: number; x: number; z: number; h: number; color: number }> = [];
  private impactPunch = 0;
  private uniformIdx = { away: 0, home: 1 };
  private refs: SceneRefs = { kids: new Map(), directors: new Map(), ball: new Mesh() };

  /**
   * What is pumped: the sim's own generator — or, on an online guest, the
   * host's game arriving over the wire (`net/frameWire.ts` `RemoteGame`), which
   * answers the same `next()`.
   */
  private game: { next(inputs: PlayInputs): IteratorResult<LiveFrame, unknown> } | null = null;
  /**
   * This device's end of an online game, or null for every other kind.
   *
   * ★ ONLINE IS TWO PEOPLE AND NO CPU, AND ONLY THE HOST HAS A SIM. The host
   * (the visitors) pumps the generator exactly as a solo game does, with the
   * guest's verbs joined to its own and every frame it yields sent on. The
   * guest (home) pumps those frames. Everything below that reads `this.net` is
   * one of three things: the join, a wait for the other kid's answer, or a
   * cue to draw something the other kid did.
   */
  private net: OnlineSeat | null = null;
  /**
   * What the player is asking for this tick.
   *
   * ★ `PlayInputs` HAS EXISTED SINCE PR 6 AND `stepPlay` NEVER READ IT — the
   * parameter was literally `_inputs`. Its own header called it "a typed seam
   * so the signature does not change when they land". This is them landing, and
   * the signature did not change.
   */
  private inputs: PlayInputs = {};
  private readonly ray = new Raycaster();
  private readonly ground = new Plane(new Vector3(0, 1, 0), 0);
  /**
   * The plate's own vertical plane — `HOME` is the origin, so z = 0.
   *
   * ★ THE SECOND AND LAST PLACE PIXELS BECOME FEET. Fielding asks the GROUND
   * where a tap landed; batting asks this one how HIGH it was. Two planes, two
   * verbs, and the sim still never sees a pixel.
   */
  private readonly platePlane = new Plane(new Vector3(0, 0, 1), 0);
  /** Cursor height in feet. On a guided swing the cursor holds the sweet
   * spot, slightly above the middle of the barrel. The ball does not enter
   * this conversion. Drawing, green feedback and contact share one height. */
  private cursorHeightFt = 2;
  private get aimHeightFt(): number {
    if (this.inputs.swing) return this.inputs.swing.aimHeightFt;
    if (this.buntArmed || !this.guideBat) return this.cursorHeightFt;
    return clampBarrelFt(this.cursorHeightFt - SWEET_UNDERCUT_FT, this.batterHeightFt());
  }
  /** Where the player is aiming the PITCH, in plate coordinates, ft. */
  private spot = { x: 0, y: 2 };
  private pitchKind: PitchKind = 'fastball';
  /** The spend tray (`features.juice`), mounted beside the picker. */
  private trayEl: HTMLElement | null = null;
  /** The BUNT toggle (`BAT.BUNT_*`): shown while the person bats, before the tap. */
  private buntEl: HTMLButtonElement | null = null;
  /** Squared around for the next pitch. Persists across pitches until toggled off. */
  private buntArmed = false;
  private buntForced = false;
  /** The column the three right-edge stickers stack in (STEAL, BUNT, THROW!). */
  private edgeChipsEl: HTMLElement | null = null;
  /** STEAL: a person batting sends the lead runner on the next pitch (`PlayInputs.steal`). */
  private stealEl: HTMLButtonElement | null = null;
  /** THROW!: a person fielding reads the runner going (`PlayInputs.throwDown`). */
  private throwEl: HTMLButtonElement | null = null;
  /** PICK OFF: a person pitching throws over to the lead runner's bag (`PlayInputs.pickoff`). */
  private pickoffEl: HTMLButtonElement | null = null;
  /**
   * A throw over being PLAYED (`LiveFrame.pickoff` on the windup frame that
   * follows it). The sim resolved it the instant it was ordered; the view
   * holds the windup, flies the ball at the race's pace, brings the runner
   * back to his bag — or short of it — and only then hands the chrome the
   * event it held (`heldPickoff`), so the callout lands when the ball does.
   */
  private pickoffRun: {
    runnerId: string;
    base: 1 | 2;
    out: boolean;
    leaning: boolean;
    leadFt: number;
    throwSec: number;
    elapsedSec: number;
    delivered: boolean;
  } | null = null;
  private heldPickoff: Extract<SimEvent, { t: 'pickoff' }> | null = null;
  /**
   * The stolen base being RUN on screen (`LiveFrame.steal`), carried past the
   * pitch frame into the between beat so the runner reaches the bag — or is
   * tagged short of it — instead of snapping there when `baseIds` moves. The
   * bridge draws it (`FrameViewOptions.stealRun`); `showOnly` keeps him visible.
   */
  private stealRun: {
    runnerId: string;
    from: 1 | 2;
    to: 2 | 3;
    runnerSec: number;
    elapsedSec: number;
    result: 'safe' | 'out' | null;
    pending?: Extract<SimEvent, { t: 'steal' }>;
  } | null = null;
  /** The SHIFT chip (`features.shifts`): cycles the person's alignment while they field. */
  private shiftEl: HTMLButtonElement | null = null;
  private shiftChoice: Shift = 'normal';
  private readonly trayChips = new Map<PowerKind, HTMLButtonElement>();
  /** The special pitch cards, so `paintHud` can mark each affordable or broke. */
  private readonly specialCards = new Map<SpecialPitchKind, HTMLButtonElement>();
  /** The four base cards, kept so the story can take one off an arm's menu (`quirks.ts`). */
  private readonly baseCards = new Map<PitchKind, HTMLButtonElement>();
  /** The ball is hidden because the person is batting with their eyes shut (Yaz). */
  private blindHidden = false;
  /**
   * What the sim ARMED for the person's side this plate appearance — set off
   * the sim's own `spend` event, never off the tap, so a proposal the meter
   * could not cover never reads as bought. Cleared when the batter changes.
   * A special pitch is a per-pitch spend and never arms.
   */
  private readonly armedSpends = new Set<PowerKind>();
  private armedFor = '';
  /** Real seconds spent on the current windup, so it can never hang. */
  private windupElapsed = 0;
  /** The visible delivery runs before the sim releases the ball. */
  private deliveryElapsed = 0;
  private deliveryStarted = false;
  private cpuSwingStarted = false;
  private zoneBox: LineSegments | null = null;
  private aimBar: Mesh | null = null;
  private readonly heightGuide = new Group();
  private outsidePitch = false;
  private readonly spreadGuide = pitchSpreadGuide();
  private readonly breakTarget = pitchBreakTarget();
  private autoPitch = false;
  private spotMarker: Mesh | null = null;
  private readonly crossingTrail = new Group();
  private readonly aimArrows = new Group();
  private pitchTravelSec = 0;
  private swingWindowMult = 1;
  private pitchCrossing: { x: number; y: number } | null = null;
  private crossingSec = 0;
  private foulStreak = 0;
  private regulation = DEFAULT_INNINGS;
  private lockedPitch: SpecialPitchKind | null = null;
  private readonly ndc = new Vector2();
  private fieldGuidance?: FieldGuidance;
  private wrongBaseCall = '';
  private earlyThrow?: Bag;
  private safeAt?: Bag;
  private throwChoiceTicks = 0;
  private contactTrace?: Pick<PlayState['trace'], 'landing' | 'settle' | 'apexFt' | 'samples'>;
  private press: { id: number; at: Vec2 | null; phase: LiveFrame['phase']; x: number; y: number; dragged: boolean } | null = null;
  /** Frozen by the pause screen. The renderer keeps painting; time stops. */
  private paused = false;
  private pauseBtn: HTMLButtonElement | null = null;
  private pauseRequest: (() => void) | null = null;
  private frame: LiveFrame | null = null;
  private cue: CameraCue | null = null;

  private eye = new Vector3();
  private eyeVel = new Vector3();
  private target = new Vector3();
  private targetVel = new Vector3();

  private acc = 0;
  private last = 0;
  /** Real seconds spent on the current pitch, so the ball can be drawn flying. */
  private pitchElapsed = 0;
  /** Seconds left on the opening or between-batter beat. */
  private wait = 0;
  /**
   * A play that just ended, still being painted.
   *
   * The sim yields ONE live frame with the final out in it and the next frame
   * is `between` (`actionCues.playEndHoldSec` has the story), so the view keeps
   * the finished `PlayState` and paints it — camera, fielders, ball in the
   * glove — for the hold before the between beat starts. The sim never touches
   * a finished play again, so retaining it is not the `LiveFrame` trap: what is
   * held is a play that is over, not the frame that is reused.
   */
  private hold: { play: PlayState; sec: number; total: number } | null = null;
  /** The plate appearance that just ended, waiting for `advance` to stage its reactions. */
  private paEvent: Extract<SimEvent, { t: 'pa' }> | null = null;
  /** The pitcher finishing a catch or the batter rounding the bases. */
  private pendingReaction: { id: string; won: boolean } | null = null;
  /**
   * The instant replay's tape: one snapshot per DRAWN live tick of the play in
   * progress, values only (`render/replayCues.ts` on why never the frame).
   * Reset at every windup; a play that earns a replay hands it to `replay`.
   */
  private tape: ReplaySnapshot[] = [];
  private highlights: PlayHighlights = newHighlights();
  /** The tape being played back, its playback clock and the frame it is on. */
  private replay: { frames: ReplaySnapshot[]; t: number; idx: number } | null = null;
  /** Decided when the play ends; started once the play-end hold is over. */
  private pendingReplay = false;
  /** `?replay=1` replays every play (the smoke's page), `?replay=0` none. */
  private readonly replayMode: 'auto' | 'force' | 'off' = (() => {
    const v = new URLSearchParams(location.search).get('replay');
    return v === '1' ? 'force' : v === '0' ? 'off' : 'auto';
  })();
  /**
   * Set by `devStepFixedClock`: an instrument is driving the clock, and a
   * replay it never asked for would sit between it and the state it probed.
   * The forced mode is the one way an instrument gets a replay on purpose.
   */
  private instrumented = false;
  private replayChrome: HTMLElement[] = [];
  private onReplayCb: ((kind: 'start' | 'end') => void) | null = null;
  private venue: VenueId;
  private readonly board = new Scoreboard();
  private readonly matchup = new Matchup((id) => this.character(id));
  private readonly inningBreak = new InningBreak({
    forceEvery: new URLSearchParams(location.search).get('break') === '1',
    lookup: (id) => this.character(id),
  });
  private readonly matchupTally = new MatchupTally();
  private readonly callouts: PlayCallouts;
  /** Pauses stop this clock. Fixed steps without a paint still advance it. */
  private calloutMs = 0;
  private pickerEl: HTMLElement | null = null;
  private controlHintEl: HTMLElement | null = null;
  private teamNames: ScoreboardTeams = { away: 'ROCKETS', home: 'COMETS' };
  private customPlayer: Character | null = null;
  private controlMode: PlayerControlMode = 'both';

  /** Name the two sides. Set before `newGame`, or the scoreboard lies. */
  /** Hear every control hint as it changes (`controlMode.controlHint`). */
  onHint(fn: (hint: string) => void): void {
    this.hintTap.push(fn);
  }

  /** Show the timing ring while the person bats (T-BALL, ROOKIE and the lesson). */
  setTimingRing(on: boolean): void {
    this.timingRingOn = on;
  }

  /** Choose the person's skill level. Set before `newGame`; read at the next one. */
  setSkill(skill: Skill): void {
    this.skill = skill;
  }

  setTeamNames(t: ScoreboardTeams): void {
    this.teamNames = t;
  }

  /**
   * Called once, when the game ends.
   *
   * ★ THE RESULT WAS BEING THROWN AWAY. `simulateGameLive` RETURNS a
   * `GameResult` — the line score, every kid's line, the tally — and `advance`
   * read `r.done` to decide whether to keep the frame and dropped `r.value` on
   * the floor. The page simply froze on the last pitch, which looked like a
   * hang and was in fact a completed game with nobody listening.
   */
  /**
   * Listener LISTS, not single slots. The App consumes all three for sound and
   * the result screen; the playtest session log (`ui/sessionLog.ts`) is a
   * second, read-only consumer of the same streams. A setter that overwrote
   * would silence whichever registered first with no error.
   */
  private readonly onEnd: Array<(result: GameResult) => void> = [];
  private readonly simEvent: Array<(e: SimEvent) => void> = [];
  private readonly frameTap: Array<(f: LiveFrame) => void> = [];
  private readonly inputTap: Array<(verb: InputVerb) => void> = [];
  /** Hint listeners — the coach speaks what the pill shows. Fired on a change only. */
  private readonly hintTap: Array<(hint: string) => void> = [];
  private lastHint = '';
  /** The batting lesson's picture: a ring closing on the plate as the ball arrives. */
  private timingRingMesh: Mesh | null = null;
  private timingRingOn = false;
  /**
   * The four base targets: a ground ring per bag at the REAL tap tolerance
   * (`BAG_TAP_FT`), shown only while a tap on a bag means something — so what
   * the child is shown to hit is what `nearestBase` actually accepts.
   */
  private baseTargets: Mesh[] = [];
  private ended = false;
  /** The held features this game was started with. Read off `?features=`. */
  private featureFlags: Features = parseFeatures(null);
  /** The cast's story behaviours (`GameSpec.stories`): on, unless a review URL says `?stories=0`. */
  private storiesOn = true;
  /** The person's skill level (`sim/assist.ts`). The sim reads it only where a person plays. */
  private skill: Skill = DEFAULT_SKILL;
  private currentSeed = '';
  private actionPlay: LiveFrame['play'] = null;
  private readonly slidLegs = new Set<string>();
  private readonly diveClips = new Map<string, AnimName>();
  private draftSpotlight: {
    id: string;
    pool: readonly string[];
    host: HTMLElement;
    mode: DraftSpotlightMode;
    ageSec: number;
    walkIn: boolean;
    cast: DraftStageCast;
    /** Both nines are full: the last pick stays on the mark. */
    final: boolean;
  } | null = null;
  private readonly draftProtected = new Set<string>();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const params = new URLSearchParams(location.search);
    const toasts = document.getElementById('toasts');
    if (!toasts) throw new Error('GameView: missing #toasts host');
    this.callouts = new PlayCallouts(toasts);
    this.venue = (params.get('venue') as VenueId) ?? 'park';
    this.night = params.get('night') === '1';
    this.renderer = new Renderer(canvas);
    this.renderer.bindOutlines(this.outlines);
    configureModelLoader(this.renderer.gl);
    configureCharacterPortraits(this.renderer.gl);
    this.camera = new PerspectiveCamera(RIGS.PITCH.fov, 1, 0.5, CAMERA_FAR_FT);
    // The one flip — see the field's header comment on the scene.
    this.scene.scale.x = -1;
    this.lighting = new Lighting({ shadowMapSize: this.renderer.tier.shadowMapSize, night: this.night });
    this.scene.add(this.lighting.root);
    const skyc = this.skyColours();
    this.sky = buildSky(skyc.top, skyc.horizon);
    this.scene.add(this.sky);
    // Aerial haze is most of what sells DISTANCE in a flat-shaded scene —
    // and it must match the horizon it thickens toward, day or night, and
    // per venue (the city's night horizon is a sodium wash, not navy).
    this.scene.fog = new Fog(skyc.horizon, 260, 900);
    window.addEventListener('resize', this.onResize);
    // ★ ON THE CANVAS, which already receives every non-HUD tap by
    // construction: `#hud` is `pointer-events: none` and nothing on the
    // scoreboard is `.interactive`. v1's gotcha — "a scene-level pointerdown
    // swings on ANY tap, so corner buttons must stopPropagation" — cannot
    // happen here, and that is the one CSS rule doing it.
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    const cancel = (e: PointerEvent) => {
      if (this.press?.id === e.pointerId) this.releasePress();
    };
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
    window.addEventListener('blur', () => this.releasePress());
    window.addEventListener('keydown', this.onKeyDown);
  }

  /**
   * Screen to field, by raycasting the ground plane.
   *
   * v2's answer to v1's `unproject`, and render-side for the same reason
   * `art/projection.ts` is: the sim stays in feet and only this membrane knows
   * about pixels.
   */
  private toField(e: PointerEvent): Vec2 | null {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = new Vector3();
    if (!this.ray.ray.intersectPlane(this.ground, hit)) return null;
    // World → sim: the scene is mirrored at the root, so x negates here.
    return { x: -hit.x, z: hit.z };
  }

  /**
   * Screen to a HEIGHT at the plate, by raycasting the plate's vertical plane.
   *
   * ★ AND THE HEIGHT IS ALL THE MODEL WANTS. `resolveSwing` reads how far under
   * the ball's centre the barrel passed; where the ball goes laterally is
   * already decided by `timingErrorSec`, because pulling it is what being early
   * MEANS. So the cursor is a bar, not a dot — a two-axis cursor would have put
   * a lateral intent on the wire that nothing downstream reads. `sim.humanSwing`.
   */
  private toPlate(e: PointerEvent): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = new Vector3();
    if (!this.ray.ray.intersectPlane(this.platePlane, hit)) return null;
    // World → sim: `x` becomes `aimLateralFt`, so the mirror negates it too.
    return { x: -hit.x, y: hit.y };
  }

  /**
   * Where the player is holding the barrel, ft above the plate.
   *
   * ★ CLAMPED TO WHERE A KID CAN ACTUALLY HOLD A BAT, and that is a physical
   * fact rather than a tolerance. The raw raycast is unbounded: the plate plane
   * is infinite, so a pointer on the outfield fence set the barrel SIX FEET up —
   * above the batter's own head — and drew the aim bar floating in the sky while
   * every swing missed for a reason nothing on screen explained. Found by
   * looking at the new PITCH framing, which is exactly what a camera pass is for.
   *
   * ★ AND IT IS CLAMPED HERE, IN THE VIEW, NOT IN THE SIM. `sim.humanSwing`'s
   * rule is that a human's pointer IS the placement and the model must not
   * reinterpret it — so the sim keeps receiving an honest number, and the
   * membrane that already turns pixels into feet is the thing that knows a bat
   * cannot be held above its owner. The band is the batter's OWN height, so a
   * tall kid really can reach higher; it is deliberately not tightened toward
   * the zone, because narrowing it would be a batting assist and there is none.
   */
  private toPlateHeight(e: PointerEvent): number | null {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = new Vector3();
    if (!this.ray.ray.intersectPlane(this.platePlane, hit)) return null;
    return clampBarrelFt(hit.y, this.batterHeightFt());
  }

  /** The batter's own height in feet, or the reference kid's if he is unknown. */
  private batterHeightFt(): number {
    const id = this.frame?.batterId;
    return id ? kidHeightFt(this.character(id).visual) : DEFENSE.REFERENCE_HEIGHT_FT;
  }

  /**
   * ★ THE HUMAN BATS IN THE TOP HALF AND TAKES THE MOUND IN THE BOTTOM.
   *
   * A spike decision, and it has to be made somewhere: the same tap on a base
   * means THROW THERE when you are fielding and SEND HIM THERE when you are
   * batting, so without a side the two verbs collide. v1 answers this with
   * seats (`humanBats`/`humanPitches` on `SeatState`); v2's sim has no seat
   * concept yet, so the view picks the half. Both verbs stay reachable in one
   * game, which is what this page exists to test.
   */
  private get humanBats(): boolean {
    return this.frame ? controlsAt(this.controlMode, this.frame.half).bat : false;
  }

  /** Is the player swinging right now? Only during a pitch he is batting at. */
  private get batting(): boolean {
    return this.frame?.phase === 'pitch' && this.humanBats;
  }

  /** Is the player choosing a pitch right now? */
  private get onTheMound(): boolean {
    return this.frame?.phase === 'windup' && !this.stealRun && controlsAt(this.controlMode, this.frame.half).pitch;
  }

  private get reviewingCall(): boolean {
    return this.onTheMound && !this.deliveryStarted && !this.net &&
      this.controlMode !== 'versus' && this.callouts.visible;
  }

  /** Live-ball steering/taps exist only in the halves this mode promises. */
  private get liveControl(): 'run' | 'field' | null {
    if (!this.frame || this.frame.phase !== 'live') return null;
    const controls = controlsAt(this.controlMode, this.frame.half);
    return controls.run ? 'run' : controls.field ? 'field' : null;
  }

  private releasePress(): void {
    if (this.press?.dragged) this.fieldGuidance?.steer(null);
    this.press = null;
    delete this.inputs.pointer;
  }

  private get waitsForWalk(): boolean {
    const id = this.frame?.batterId;
    return !!id && this.storiesOn && this.humanBats && neverSwings(this.character(id));
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!e.isPrimary || e.button !== 0 || this.paused) return;
    this.releasePress();
    // Any tap skips a replay — the canvas already receives every non-HUD tap
    // by construction, so no new target exists to size or audit.
    if (this.replay) {
      this.endReplay();
      return;
    }
    if (!this.frame) return;
    // Mouse, touch and pen use the same clock as Space. Resolve the aim and
    // commit on contact. A long press can never turn into a second field tap.
    if (this.batting) {
      if (this.inputs.swing || this.waitsForWalk) return;
      const h = this.toPlateHeight(e);
      if (h !== null) this.cursorHeightFt = h;
      this.act();
      return;
    }
    if (this.onTheMound) {
      const at = this.toPlate(e);
      if (at && !this.deliveryStarted) this.spot = at;
      this.act();
      return;
    }
    if (this.frame.phase === 'pitch' && this.frame.steal) return this.act();
    if (!this.liveControl) return;
    // A bag tapped during the transfer has to reach the very next tick.
    // A press on the grass is still free to turn into a drag.
    const at = this.toField(e);
    if (this.liveControl === 'field' && this.frame.play?.heldBy != null && at) {
      const base = nearestBase(at, this.bagRadius);
      if (base) return this.fieldAction(base);
    }
    this.press = { id: e.pointerId, at, phase: this.frame.phase,
      x: e.clientX, y: e.clientY, dragged: false };
    if (e.isTrusted && !this.canvas.hasPointerCapture(e.pointerId)) this.canvas.setPointerCapture(e.pointerId);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!e.isPrimary || this.paused || this.replay) return;
    // ★ AIM TRACKS WITHOUT A BUTTON HELD; steering needs one. A batter is
    // watching the ball for its whole flight and has nothing to press until he
    // decides to swing, so requiring a drag would make the aim unreachable
    // exactly when it matters.
    if (this.batting || (this.humanBats && !this.onTheMound && this.frame?.phase === 'windup')) {
      const h = this.toPlateHeight(e);
      if (h !== null && !this.inputs.swing) this.cursorHeightFt = h;
      return;
    }
    if (this.onTheMound) {
      const at = this.toPlate(e);
      if (at && !this.deliveryStarted) {
        // The old trail belongs to the previous aim, not the next target.
        this.crossingSec = 0;
        this.spot = at;
      }
      return;
    }
    if (this.liveControl !== 'field') return;
    if (this.press?.id !== e.pointerId || this.press.phase !== 'live') return;
    if (e.buttons === 0) return this.releasePress();
    // The immediate pointer preview must agree with the next painted frame.
    if (this.press.dragged && this.frame?.play?.drag?.expired) return;
    if (!this.press.dragged && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) < 6) return;
    const at = this.toField(e);
    if (at) {
      this.inputs.pointer = at;
      this.fieldGuidance?.steer({ x: e.offsetX, y: e.offsetY });
      this.tapped(this.press.dragged ? 'steer' : 'pointer');
      this.press.dragged = true;
    }
  };

  /** Read the ground under the initial press. A missed bag never costs a dive. */
  private readonly onPointerUp = (e: PointerEvent): void => {
    // A skip, cancelled touch, or release from a different phase cannot
    // become a swing, a pitch, or a dive in the play that follows it.
    const press = this.press;
    if (!press || press.id !== e.pointerId) return;
    this.releasePress();
    if (this.paused || this.replay || press.dragged || press.phase !== this.frame?.phase) return;
    if (!press.at) return;
    if (this.liveControl === 'run' && this.humanBats) return this.tapBaseAsRunner(press.at);
    const base = nearestBase(press.at, this.bagRadius);
    if (base) this.fieldAction(base);
  };

  /** Space uses the same plate timing and current aim as a quick field tap. */
  private act(): void {
    if (this.batting) {
      // ★ THE TAP IS THE WHOLE SWING, and it carries the time it happened
      // rather than firing immediately: the pitch resolves when the frame ends,
      // so `atSec` is what preserves WHEN he went. Swinging twice at one pitch
      // keeps the first — a bat cannot be un-swung.
      if (!this.inputs.swing && !this.waitsForWalk) {
        this.inputs.swing = { atSec: this.pitchElapsed, aimHeightFt: this.aimHeightFt };
        if (this.buntArmed) this.inputs.swing.bunt = true;
        this.tapped('swing');
        this.net?.sendCue({ c: 'swing', bunt: this.buntArmed || undefined });
        // The human's tap IS the simulated swing instant. We learn it now, so
        // the director seeks the CONTACT marker onto this rendered tick and
        // plays the follow-through rather than drawing contact late. A bunt
        // is already held out (`bunt`, started with the pitch), so it stays.
        if (!this.buntArmed) this.refs.directors.get(this.frame!.batterId)?.playToMarker('swing_contact', 0);
      }
      return;
    }
    if (this.onTheMound) {
      // A throw over is still in the air: the pitcher has no ball to pitch.
      if (this.pickoffRun || this.deliveryStarted) return;
      // ★ THE TAP RELEASES IT. There is no meter to fill — `sim.humanPitch`:
      // how hard it leaves the hand is the kid's arm and how far it misses the
      // spot is his `pitching` stat, so a meter would be a second source for
      // something the roster already decides.
      this.tapped('pitch');
      this.deliverChoice();
      return;
    }
    // A runner is going and the person fields: the tap IS the throw down.
    if (this.frame?.phase === 'pitch' && this.frame.steal && !this.humanBats) {
      this.throwDown();
      return;
    }
  }

  private fieldAction(choice: Bag | 'dive'): void {
    const play = this.frame?.play;
    if (this.paused || this.replay || !play || !showRunningTargets(play) || play.trace.leftPark) return;
    if (this.liveControl === 'run') {
      if (choice !== 'dive' && runnerButton(play, choice)) this.tapBaseAsRunner(basePos(choice));
      return;
    }
    if (this.liveControl !== 'field' || play.throw) return;
    if (choice === 'dive') {
      if (play.heldBy !== null) return;
      this.inputs.dive = true;
      this.tapped('dive');
      return;
    }
    // Keep only the latest choice until pickup. Submit it once through
    // the ordinary sim input so reach, release time and relays still apply.
    this.safeAt = undefined;
    if (play.heldBy === null) this.earlyThrow = choice;
    else this.inputs.throwTo = { base: choice };
    this.tapped('throwTo');
  }

  /**
   * v1's baserunning verb, unchanged: tap a base AHEAD of a runner to send him,
   * tap one BEHIND him to turn him back.
   *
   * The runner is chosen by the base rather than by tapping the kid, because a
   * kid at 40px is a smaller target than a bag and there may be three of them
   * converging on the same spot.
   */
  private tapBaseAsRunner(at: Vec2): void {
    const play = this.frame?.play;
    if (!play) return;
    const point = (v: Vec2) => ({ x: v.x, y: v.z });
    const order = runnerOrder(play.runners, point(at), n => point(basePos(n)), this.bagRadius);
    if (!order) return;
    this.inputs.queueRunner = 'queueRunner' in order ? order.queueRunner : undefined;
    this.inputs.sendRunner = 'sendRunner' in order ? order.sendRunner : undefined;
    this.inputs.holdRunner = 'holdRunner' in order ? order.holdRunner : undefined;
    this.tapped('holdRunner' in order ? 'holdRunner' : 'sendRunner');
  }

  /** Number keys pick the pitch (5-7 the specials); Q/W/E propose a spend. Both labelled in the HUD. */
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (document.body.classList.contains('screen-open')) return;
    if (e.key === 'Escape') {
      this.pauseRequest?.();
      return;
    }
    if (this.paused) return;
    if (e.key === ' ') {
      // A focused button owns Space, including mute and pause.
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      if (this.replay) this.endReplay();
      else this.act();
      return;
    }
    if (this.replay) return;
    if (this.onTheMound && !this.deliveryStarted) {
      const kind = KINDS[Number(e.key) - 1];
      if (kind && !this.baseCards.get(kind)?.hidden) {
        this.selectBasePitch(kind);
      }
      const special = SPECIAL_KINDS.find((k) => specialKey(k) === Number(e.key));
      if (special) this.pickSpecial(special);
    }
    const spend = SPEND_KINDS.find((k) => SPEND_CARDS[k].key === e.key.toUpperCase());
    if (spend) this.proposeSpend(spend);
    if (e.key.toUpperCase() === 'B') this.toggleBunt();
    if (e.key.toUpperCase() === 'S') this.toggleSteal();
    if (e.key.toUpperCase() === 'T') this.throwDown();
    if (e.key.toUpperCase() === 'P') this.throwOver();
  };

  /** Order the lead runner to go on the next pitch, or call it off. Read by the sim on the windup. */
  private toggleSteal(): void {
    const f = this.frame;
    if (!f || !controlsAt(this.controlMode, f.half).bat) return;
    if (f.phase !== 'windup' && f.phase !== 'between') return;
    if (!stealTarget(f.bases)) return;
    this.inputs.steal = this.inputs.steal ? undefined : true;
    this.tapped('steal');
  }

  /**
   * THROW!: the one tap a person fielding has while a runner is going. Its
   * lateness past the ball's arrival becomes the catcher's read in the sim
   * (`StealSpec.readSec`); no tap is the kid's own read. Once per pitch.
   */
  private throwDown(): void {
    const f = this.frame;
    if (!f || f.phase !== 'pitch' || !f.steal || this.inputs.throwDown) return;
    if (!controlsAt(this.controlMode, f.half).field) return;
    this.inputs.throwDown = { atSec: this.pitchElapsed };
    this.tapped('throwDown');
  }

  /**
   * PICK OFF: throw over to the lead runner's bag instead of pitching. The
   * windup is advanced with `pickoff` and comes straight back carrying what
   * happened (`LiveFrame.pickoff`), which `advance` turns into a run to play.
   * Only on the windup, only while the person pitches, only while the sim
   * says there is somebody to throw at and a throw left (`pickoffsLeft`).
   */
  private throwOver(): void {
    const f = this.frame;
    if (!f || f.phase !== 'windup' || this.deliveryStarted || this.pickoffRun) return;
    if (f.pickoffsLeft <= 0 || !controlsAt(this.controlMode, f.half).pitch) return;
    this.inputs.pickoff = true;
    this.tapped('pickoff');
    this.advance();
  }

  /** The windup came back with a throw over on it: play it from the first motion. */
  private beginPickoffRun(p: NonNullable<LiveFrame['pickoff']>): void {
    this.pickoffRun = { ...p, elapsedSec: 0, delivered: false };
    // A throw over resets the pitch clock — the person gets their full beat
    // back once the ball is.
    this.windupElapsed = 0;
    this.refs.directors
      .get(this.frame!.pitcherId)
      ?.playToMarker('throw_overhand', RUN.PICKOFF_MOVE_SEC, { restart: true });
  }

  /**
   * Carry the throw over on the view's clock. The held event is delivered
   * when the ball reaches the bag — callout, sound, booth and tally all at
   * once, the way a steal's event lands at the bag — and the run is
   * dropped once he is back on his bag or has sulked long enough. A third
   * out made this way ends the half without a pitch, so the sim is advanced
   * for the person rather than waiting on a tap for a pitch nobody throws.
   */
  private advancePickoffRun(step: number): void {
    const run = this.pickoffRun!;
    run.elapsedSec += step;
    if (!run.delivered && run.elapsedSec >= run.throwSec) {
      run.delivered = true;
      const e = this.heldPickoff;
      this.heldPickoff = null;
      if (e) this.fanOutSimEvent(e);
      if (run.out) this.refs.directors.get(run.runnerId)?.playReaction(false, { restart: true });
    }
    const over = run.elapsedSec >= run.throwSec + (run.out ? STEAL_OUT_LINGER_SEC : PICKOFF_SAFE_HOLD_SEC);
    if (!over) return;
    this.pickoffRun = null;
    this.windupElapsed = 0;
    if (!this.frame) return;
    // A runner picked off is off every list the sim keeps; now that his sulk
    // is over he leaves the field, rather than standing by the bag until the
    // next pitch moves the frame.
    this.showOnly(this.frame);
    if (this.frame.outs >= 3) this.advance();
  }

  /**
   * Where the runner thrown at is drawn, in the steal run's shape so the
   * bridge, the cam and the visibility sets need no second path. A set runner
   * is off his bag by his lead and dives back on the first motion; a leaning
   * runner breaks the wrong way for the move's length, turns, and is usually
   * tagged short. Presentation; the race is the sim's.
   */
  private pickoffRunView(): FrameViewOptions['stealRun'] {
    const run = this.pickoffRun;
    if (!run) return undefined;
    const t = run.elapsedSec;
    const lead = run.leadFt / BASEPATH;
    const end = run.out ? PICKOFF_TAG_FRAC : 0;
    // When he reaches his bag: a safe runner beats the ball by the margin the
    // lead was sized to; a tagged one gets there just after it.
    const arriveSec = run.out ? run.throwSec + 0.15 : run.throwSec - RUN.LEAD_RETURN_MARGIN_SEC;
    let frac: number;
    let moving: boolean;
    if (run.leaning) {
      const turnSec = RUN.PICKOFF_MOVE_SEC + RUN.PICKOFF_READ_LEANING_SEC;
      if (t < turnSec) {
        frac = lead + PICKOFF_LEAN_FRAC * Math.min(1, t / RUN.PICKOFF_MOVE_SEC);
        moving = t < RUN.PICKOFF_MOVE_SEC;
      } else {
        const u = Math.min(1, (t - turnSec) / Math.max(0.05, arriveSec - turnSec));
        frac = lead + PICKOFF_LEAN_FRAC + (end - lead - PICKOFF_LEAN_FRAC) * u;
        moving = u < 1;
      }
    } else if (t < RUN.PICKOFF_READ_SEC) {
      frac = lead;
      moving = false;
    } else {
      const u = Math.min(1, (t - RUN.PICKOFF_READ_SEC) / Math.max(0.05, arriveSec - RUN.PICKOFF_READ_SEC));
      frac = lead + (end - lead) * u;
      moving = u < 1;
    }
    return {
      runnerId: run.runnerId,
      from: run.base,
      to: (run.base + 1) as 2 | 3,
      frac: Math.max(0, frac),
      speedFts: moving ? PICKOFF_RETURN_FTS : 0,
      back: true,
    };
  }

  /** The thrown-over ball, for the bridge: in the hand before the move ends, then on its way. */
  private pickoffThrowView(): FrameViewOptions['pickoffThrow'] {
    const run = this.pickoffRun;
    if (!run) return undefined;
    const fly = Math.max(0.05, run.throwSec - RUN.PICKOFF_MOVE_SEC);
    return { base: run.base, frac: (run.elapsedSec - RUN.PICKOFF_MOVE_SEC) / fly };
  }

  /** As with a pickoff, call the play when the runner reaches the tag
   * or the bag. The sim already knows the result when the pitch ends. */
  private advanceStealRun(step: number): void {
    const run = this.stealRun!;
    run.elapsedSec += step;
    if (!run.result) return;
    const safe = run.result === 'safe';
    const arrival = run.runnerSec * (safe ? 1 : STEAL_TAG_FRAC);
    if (run.elapsedSec < arrival) return;
    if (run.pending) {
      const event = run.pending;
      run.pending = undefined;
      this.fanOutSimEvent(event);
      this.refs.directors.get(run.runnerId)?.playReaction(safe, { restart: true });
    }
    // Keep the full call off the next pitcher's target.
    if (run.elapsedSec >= arrival + CALLOUT_TOTAL_MS / 1000) {
      this.stealRun = null;
      if (this.frame) this.showOnly(this.frame);
    }
  }

  /** Where the stealing runner is drawn this frame, for the bridge. */
  private stealRunView(): FrameViewOptions['stealRun'] {
    if (this.pickoffRun) return this.pickoffRunView();
    const run = this.stealRun;
    if (!run) return undefined;
    const raw = Math.min(1, run.elapsedSec / Math.max(0.05, run.runnerSec));
    // Tagged: he never reaches the bag.
    const frac = run.result === 'out' ? Math.min(raw, STEAL_TAG_FRAC) : raw;
    const running = frac < 1 && !(run.result === 'out' && raw >= STEAL_TAG_FRAC);
    return {
      runnerId: run.runnerId,
      from: run.from,
      to: run.to,
      frac,
      speedFts: running ? BASEPATH / run.runnerSec : 0,
    };
  }

  /** Cycle the person's alignment. Proposed on the windup; the sim holds it for the PA. */
  private cycleShift(): void {
    const f = this.frame;
    if (!f || !this.featureFlags.shifts || !controlsAt(this.controlMode, f.half).field) return;
    const order: Shift[] = ['normal', 'pull', 'oppo'];
    this.shiftChoice = this.inputs.shift ?? f.shift ?? 'normal';
    this.shiftChoice = order[(order.indexOf(this.shiftChoice) + 1) % order.length];
    this.inputs.shift = this.shiftChoice;
    this.tapped('shift');
  }

  /** Square around, or back to a full swing. Only while the person bats. */
  private toggleBunt(): void {
    const f = this.frame;
    if (!f || this.waitsForWalk || this.buntForced || !controlsAt(this.controlMode, f.half).bat) return;
    if (f.phase !== 'windup' && f.phase !== 'pitch') return;
    if (f.phase === 'pitch' && this.inputs.swing) return;
    this.buntArmed = !this.buntArmed;
    this.tapped('bunt');
    if (f.phase === 'pitch') {
      const d = this.refs.directors.get(f.batterId);
      if (this.buntArmed) d?.play('bunt');
      else d?.play('bat_stance');
    }
  }

  /**
   * Which specials the person could throw next, or none: the flag on, the
   * meter on (`frame.juice` is null otherwise), and `canSpend` for each — the
   * sim's own question, never a cost restated here. Like `affordableSpends`
   * this only proposes; `game.ts` downgrades what it cannot pay for.
   */
  private affordableSpecials(): SpecialPitchKind[] {
    const f = this.frame;
    if (!f || !f.juice || !this.featureFlags.specialPitches) return [];
    const meter = { value: f.juice[this.humanSide] };
    return SPECIAL_KINDS.filter((k) => canSpend(meter, k));
  }

  /** Pick a special for the next pitch, if the meter can cover it. */
  private pickSpecial(kind: SpecialPitchKind): void {
    if (!this.affordableSpecials().includes(kind)) {
      this.lockedPitch = kind;
      return;
    }
    this.lockedPitch = null;
    this.crossingSec = 0;
    this.pitchKind = kind;
  }

  /**
   * Which spends the person could buy for the coming pitch, or none.
   *
   * The tray's whole policy, and it only asks the sim's own questions: is the
   * feature on (`frame.juice` is null otherwise), is this a beat before a
   * windup (`windup`, or the `between` beat of the same half — never the
   * third-out one, whose next windup is the other half's), does the kind
   * belong to the role the person has this half, is it not already armed,
   * and can the person's meter afford it by `canSpend`. Nothing here knows a
   * cost; the sim re-checks every proposal regardless.
   */
  private affordableSpends(): PowerKind[] {
    const f = this.frame;
    if (!f || !f.juice) return [];
    if (this.controlMode === 'watch') return [];
    const before = f.phase === 'windup' || (f.phase === 'between' && f.outs < 3);
    if (!before) return [];
    const controls = controlsAt(this.controlMode, f.half);
    const meter = { value: f.juice[this.humanSide] };
    return SPEND_KINDS.filter((k) => {
      const role = spendSide(k) === 'batting' ? controls.bat : controls.field;
      return role && !this.armedSpends.has(k) && canSpend(meter, k);
    });
  }

  /** Propose a spend for the next windup. The sim decides; the view only asks. */
  private proposeSpend(kind: PowerKind): void {
    if (!this.affordableSpends().includes(kind)) return;
    this.inputs.spend = kind;
    this.tapped('spend');
  }

  async start(): Promise<void> {
    // One library for the entire roster. A missing/corrupt delivery is a
    // cosmetic downgrade, exactly like a missing character model.
    try {
      this.deliveredClips = await loadAnimationLibrary();
    } catch (error) {
      console.warn(
        `[GameView] shared animation library unavailable; using procedural fallbacks: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    const geo = VENUE_GEOMETRY[this.venue];
    const look = VENUE_LOOKS[this.venue];
    this.field = buildField(geo, look, this.outlines, { anisotropy: this.renderer.tier.anisotropy });
    this.field.setNight(this.night);
    this.fence = buildFence(geo, look, this.outlines);
    this.scenery = buildScenery(geo, this.venue, { night: this.night });
    this.scene.add(this.field.root, this.fence.root, this.scenery.root);

    const ball = new Mesh(
      new SphereGeometry(BALL_DRAW_RADIUS_FT, 12, 8),
      new MeshStandardMaterial({ color: 0xf8f6ef })
    );
    this.scene.add(ball, this.teamMarkers);
    this.refs.ball = ball;

    const marker = pitchMarker(ball.geometry);
    ball.add(marker);
    this.refs.pitchMarker = marker;

    // BB2026's two load-bearing live-play cues: a ground shadow that makes
    // height readable and a ring around the one fielder receiving steering.
    // Both are depth-write-free chrome, never collision or fielding assists.
    const shadowGeometry = new CircleGeometry(1.05, 24);
    shadowGeometry.rotateX(-Math.PI / 2);
    const ballShadow = new Mesh(
      shadowGeometry,
      new MeshBasicMaterial({
        color: 0x14202e,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: DoubleSide,
      })
    );
    ballShadow.name = 'ball-shadow-cue';
    ballShadow.visible = false;
    ballShadow.renderOrder = 12;

    const ringGeometry = new RingGeometry(3.15, 3.75, 32);
    ringGeometry.rotateX(-Math.PI / 2);
    const activeFielderRing = new Mesh(
      ringGeometry,
      new MeshBasicMaterial({
        color: 0xffce3a,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: DoubleSide,
      })
    );
    activeFielderRing.name = 'active-fielder-cue';
    activeFielderRing.visible = false;
    activeFielderRing.renderOrder = 13;
    this.scene.add(ballShadow, activeFielderRing);
    this.refs.ballShadow = ballShadow;
    this.refs.activeFielderRing = activeFielderRing;

    // ★ EVERY KID ON THE ROSTER, built once — all THIRTY, not the first
    // eighteen. A substitution mid-game would otherwise stall the frame on a
    // model load, and `CharacterFactory` already falls back to a proxy silently
    // for anyone undelivered.
    //
    // ⚠️ IT USED TO BUILD ROSTER[0..17], AND THE DRAFT MADE THAT A BUG. Before
    // there was a draft the two teams WERE the first eighteen in roster order,
    // so the slice was the whole cast. The moment a player picks their own nine,
    // the teams are scattered across all thirty — and a kid the scene never
    // built simply does not appear. He bats, he fields, he is announced, and
    // there is nobody there. No error, no warning: `showOnly` asks
    // `refs.kids.get(id)` and skips a miss. Drafting from the back of the board
    // put two invisible players on the field. `game.test.ts` pins the whole
    // roster now, because the failure is silent and the slice looked harmless.
    //
    // Cost: they are hidden until the frame names them, and a hidden object
    // draws nothing — so twelve more kids cost build time and memory, not draw
    // calls. `render.characterDrawCost` is about what is VISIBLE.
    await Promise.all(
      ROSTER.map(async (c, i) => {
        const made = await createCharacter(c, {
          forceProxy: proxyForced(),
          outlines: this.outlines,
          uniform: i < 9 ? 0 : 1,
        });
        await this.prepareCharacterPerformance(c.id);
        const view: KidView = made.view;
        this.scene.add(view.root);
        view.root.visible = false;
        this.refs.kids.set(c.id, view);
        this.refs.directors.set(
          c.id,
          this.directorFor(c, view)
        );
      })
    );

    await this.newGame(new URLSearchParams(location.search).get('seed') ?? 'play');

    this.buildPlateCues();
    this.mountHud();
    this.onResize();
    // ★ COMING BACK FROM A HIDDEN TAB MUST NOT REPLAY THE AWAY TIME. Browsers
    // stop rAF entirely while the page is hidden (the root brief's first
    // gotcha), so `this.last` goes stale by however long the kid was on
    // another tab. The dt clamp already caps the damage at 0.1s, but stamping
    // the clock on the visibility edge makes the resume exact: the first
    // visible frame advances from NOW, with nothing accumulated and nothing
    // lost but the time the game was genuinely not on screen — the same
    // contract the pause screen keeps.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.last = performance.now();
        this.acc = 0;
      }
    });
    this.last = performance.now();
    requestAnimationFrame(this.tick);
  }

  /** Resolve the dynamic captain through the same membrane as authored kids. */
  /**
   * Draw each kid at his own scale, times `presenceScale` for his distance
   * from the camera when a live gameplay shot is up. Runs before the frame
   * is applied, so every hand, glove and ball anchor the bridge reads is
   * already at the drawn size, including the first frame after a camera cut.
   * Everything else (the plate, the draft, the boards) draws base scale.
   */
  private applyPresence(live: boolean, frame: LiveFrame): void {
    const preset = this.cue?.preset;
    const wide = live && this.screenCue === null && (preset === 'PLAY' || preset === 'FIELD' || preset === 'DEEP');
    // Only the kids in the game grow: the yard kids behind the fence would
    // otherwise rise over it as a row of heads.
    const inPlay = new Set<string>([...Object.keys(frame.defence), frame.batterId, frame.pitcherId]);
    for (const id of frame.baseIds) if (id) inPlay.add(id);
    if (this.stealRun) inPlay.add(this.stealRun.runnerId);
    if (this.pickoffRun) inPlay.add(this.pickoffRun.runnerId);
    for (const f of frame.play?.fielders ?? []) inPlay.add(f.charId);
    for (const r of frame.play?.runners ?? []) inPlay.add(r.charId);
    const spots: Array<[string, number, number]> = [];
    if (wide) {
      for (const id of inPlay) {
        const kid = this.refs.kids.get(id);
        if (kid) spots.push([id, kid.root.position.x, kid.root.position.z]);
      }
    }
    for (const [id, kid] of this.refs.kids) {
      const visual = this.character(id).visual;
      let m = 1;
      if (wide && inPlay.has(id)) {
        kid.root.getWorldPosition(this.presenceAt);
        m = presenceScale(this.presenceAt.distanceTo(this.camera.position), this.camera.fov, kidHeightFt(visual) * CHARACTER_SCALE);
        let nearest = Infinity;
        for (const [other, x, z] of spots) {
          if (other !== id) nearest = Math.min(nearest, Math.hypot(x - kid.root.position.x, z - kid.root.position.z));
        }
        m = crowdTaper(m, nearest);
      }
      kid.root.scale.setScalar(kidRootScale(visual) * m);
    }
  }
  private readonly presenceAt = new Vector3();

  private character(id: string): Character {
    if (id === CUSTOM_PLAYER_ID && this.customPlayer) return this.customPlayer;
    return getCharacter(id);
  }

  /** charId -> the armband prop riding that kid's current view. */
  private readonly teamBands = new Map<string, Object3D>();
  /** The kids currently dressed in TEAM kit (not draft-personal colours). */
  private readonly teamDressed = new Set<string>();

  /** Show the band in the kid's team colour, or hide it off-team. */
  private paintTeamBandFor(id: string): void {
    const band = this.teamBands.get(id);
    if (!band) return;
    const uniform = this.teamUniforms.get(id);
    const color = this.teamDressed.has(id) && uniform !== undefined ? jerseyHex(uniform) : null;
    paintTeamBand(band, color);
    const kid = this.refs.kids.get(id);
    if (kid) paintTeamGear(kid.root, color);
  }

  /** Bind procedural → shared → character motion to authored face direction. */
  private directorFor(character: Character, view: KidView): AnimationDirector {
    const band = attachTeamBandProp(view);
    if (band) this.teamBands.set(character.id, band);
    else this.teamBands.delete(character.id);
    // The looks a kid wears rather than is (June's helmet, Ezra's tassels).
    attachSignatureProp(view, character.visual.signature);
    return new AnimationDirector(view.mesh, {
      clips: this.deliveredClips,
      performanceClips: this.performanceClips.get(character.id),
      fallback: this.clipLibrary,
      bat: attachBatProp(view, character.visual.signature) ?? undefined,
      glove: attachGloveProp(view) ?? undefined,
      actor: {
        id: character.id,
        profile: performanceFor(character.id),
        authoredRest: character.visual.expression,
        setExpression: (cell) => view.setExpression(cell),
      },
    });
  }

  /**
   * Load a character take only when the generated manifest advertises it.
   * Failure is cosmetic: the shared library remains complete and playable.
   */
  private async prepareCharacterPerformance(id: string): Promise<void> {
    if (!hasDeliveredPerformance(id) || this.performanceClips.has(id)) return;
    try {
      this.performanceClips.set(id, await loadCharacterAnimationLibrary(id));
    } catch (error) {
      if (!this.performanceWarnings.has(id)) {
        this.performanceWarnings.add(id);
        console.warn(
          `[GameView] ${id} performance unavailable; using shared motion: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
  }

  /** Public name/portrait lookup for app-shell screens and sound. */
  getCharacter(id: string): Character {
    return this.character(id);
  }

  /**
   * Install or replace the one dynamic captain. They deliberately use the
   * factory's undelivered-proxy path: no second loader and no pretend GLB.
   */
  async setCustomPlayer(character: Character | null): Promise<void> {
    const old = this.refs.kids.get(CUSTOM_PLAYER_ID);
    if (old) {
      this.refs.directors.get(CUSTOM_PLAYER_ID)?.dispose();
      this.scene.remove(old.root);
      old.dispose();
      this.refs.kids.delete(CUSTOM_PLAYER_ID);
      this.refs.directors.delete(CUSTOM_PLAYER_ID);
      this.dressed.delete(CUSTOM_PLAYER_ID);
    }
    this.customPlayer = character;
    if (!character) return;
    const made = await createCharacter(character, {
      forceProxy: proxyForced(),
      outlines: this.outlines,
      uniform: character.visual.uniform,
    });
    made.view.root.visible = false;
    this.scene.add(made.view.root);
    this.refs.kids.set(character.id, made.view);
    this.refs.directors.set(
      character.id,
      this.directorFor(character, made.view)
    );
  }

  setControlMode(mode: PlayerControlMode): void {
    this.controlMode = mode;
  }

  /**
   * The strike zone and the aim bar, drawn at the plate.
   *
   * ★ DRAWN FROM THE UMPIRE'S OWN GEOMETRY, never from numbers typed twice.
   * `isStrike` asks `zoneBandFt`/`zoneHalfWidthFt` and so does this, so a zone
   * the player is shown is the zone he is judged against by construction. A
   * second copy would be a drawing that could disagree with the call.
   */
  private buildPlateCues(): void {
    const [lo, hi] = zoneBandFt();
    const hw = zoneHalfWidthFt();
    // ★ CUES DRAW THROUGH THE SCENE, on purpose. The pitch camera's offset eye
    // puts the catcher over the plate's right half, so a depth-tested zone box
    // and aim bar lost their right sides behind him — and a half-hidden bar
    // reads as a whole bar sitting LEFT of the plate (re-audit #5). These are
    // input UI, not scenery: no depth test, a late render order, and enough
    // transparency that the ball still reads through the bar.
    const overlay = { transparent: true, depthTest: false, depthWrite: false } as const;
    const box = new EdgesGeometry(new BoxGeometry(hw * 2, hi - lo, 0.02));
    this.zoneBox = new LineSegments(box, new LineBasicMaterial({ color: 0xffffff, ...overlay, opacity: 0.9 }));
    this.zoneBox.position.set(HOME.x, (lo + hi) / 2, HOME.z);
    this.zoneBox.renderOrder = 40;
    this.scene.add(this.zoneBox);
    this.cursorHeightFt = (lo + hi) / 2;

    // The barrel, at the height he is holding it. Its THICKNESS is the real
    // tolerance — `BALL_RADIUS_FT + BAT.BARREL_RADIUS_FT`, 2.70in — so what he
    // is asked to do is what the model actually measures, drawn at true size.
    const reach = (BALL_RADIUS_FT + BAT.BARREL_RADIUS_FT) * 2;
    this.aimBar = new Mesh(
      new BoxGeometry(hw * 2.4, reach, 0.02),
      new MeshStandardMaterial({ color: 0xffd23f, emissive: 0x6b5300, ...overlay, opacity: 0.55 })
    );
    this.aimBar.position.set(HOME.x, this.aimHeightFt, HOME.z);
    this.aimBar.renderOrder = 39;
    this.scene.add(this.aimBar);
    // After two fouls the bat itself teaches the up/down aim. Only the
    // arrowheads move, so the bar always shows the player's real input.
    for (const sign of [-1, 1]) {
      const tip = new Mesh(new ConeGeometry(0.2, 0.32, 8),
        new MeshBasicMaterial({ color: 0xffd23f, ...overlay }));
      tip.rotation.z = sign === 1 ? 0 : Math.PI;
      tip.position.set(-hw * 1.45, sign * 0.34, 0);
      tip.renderOrder = 42;
      this.aimArrows.add(tip);
    }
    this.aimArrows.visible = false;
    this.aimBar.add(this.aimArrows);

    // Two arrowheads bracket the *height* the player needs. The centre
    // stays clear for the real ball and the moving barrel.
    for (const side of [-1, 1]) {
      for (const outline of [true, false]) {
        const arrow = new Mesh(
          new ConeGeometry(outline ? 0.17 : 0.12, outline ? 0.35 : 0.25, 8),
          new MeshBasicMaterial({ color: outline ? 0x202337 : 0xffd23f, ...overlay, toneMapped: false })
        );
        arrow.position.x = side * (hw + 0.18);
        arrow.renderOrder = outline ? 40 : 41;
        this.heightGuide.add(arrow);
      }
    }
    this.heightGuide.visible = false;
    this.scene.add(this.heightGuide);

    // The pitcher's spot. A point, not a bar — he aims in two axes, and unlike
    // the batter his lateral intent IS read (`aimLateralFt` reaches the release).
    this.spotMarker = new Mesh(
      new BoxGeometry(0.22, 0.22, 0.02),
      new MeshBasicMaterial({ color: 0xff2879, ...overlay, toneMapped: false })
    );
    this.spotMarker.renderOrder = 45;
    this.spot = { x: 0, y: (lo + hi) / 2 };
    this.spotMarker.position.set(this.spot.x, this.spot.y, HOME.z);
    this.scene.add(this.spotMarker);
    this.breakTarget.position.set(HOME.x, (lo + hi) / 2, HOME.z);
    this.scene.add(this.spreadGuide, this.breakTarget);

    // The pink square remains the intent. The white circle and the dots
    // leading to it are the actual crossing, revealed only after the call.
    for (let i = 1; i <= 4; i++) {
      const mark = new Mesh(
        i === 4 ? new RingGeometry(0.12, 0.2, 32) : new SphereGeometry(0.055, 8, 6),
        new MeshBasicMaterial({ color: 0xffffff, ...overlay, side: DoubleSide })
      );
      mark.renderOrder = 43;
      this.crossingTrail.add(mark);
    }
    this.crossingTrail.visible = false;
    this.scene.add(this.crossingTrail);

    // The timing ring. Its CLOSED size frames the zone, so "swing when it
    // closes" and "the ball is here" are one picture; `timingRing` scales it
    // from the pitch's own flight time, never a wall clock.
    this.timingRingMesh = new Mesh(
      new RingGeometry(hw * 1.35, hw * 1.6, 48),
      new MeshBasicMaterial({ color: 0xffffff, ...overlay, opacity: 0.85, side: DoubleSide })
    );
    this.timingRingMesh.position.set(HOME.x, (lo + hi) / 2, HOME.z);
    this.timingRingMesh.renderOrder = 42;
    this.timingRingMesh.visible = false;
    this.scene.add(this.timingRingMesh);

    for (const bag of [FIRST, SECOND, THIRD, HOME]) {
      const ring = new Mesh(
        new RingGeometry(BAG_TAP_FT * 0.72, BAG_TAP_FT, 40),
        new MeshBasicMaterial({ color: 0xffd23f, ...overlay, opacity: 0.5, side: DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(bag.x, 0.06, bag.z);
      ring.renderOrder = 38;
      ring.visible = false;
      this.scene.add(ring);
      this.baseTargets.push(ring);
    }
  }

  /**
   * Yaz bats with her eyes shut (`GameSpec.stories`, `quirks.ts`): a person
   * swinging for her loses the ball — and its shadow, and the timing ring —
   * partway in, and has to finish the swing from memory. Presentation only;
   * the sim grades the tap it gets.
   */
  private get blind(): boolean {
    const f = this.frame;
    if (!this.storiesOn || !this.batting || !f?.pitch || !f.batterId) return false;
    const seen = ballSeenFrac(this.character(f.batterId));
    return seen < 1 && this.pitchElapsed > f.pitch.travelSec * seen;
  }

  private paintBlindBall(): void {
    const blind = this.blind;
    if (blind) {
      this.refs.ball.visible = false;
      if (this.refs.ballShadow) this.refs.ballShadow.visible = false;
    } else if (this.blindHidden) {
      this.refs.ball.visible = true;
    }
    this.blindHidden = blind;
  }

  /** Show the plate cues only while a pitch is in the air. */
  private get guideBat(): boolean {
    if (this.skill === 'allstar' || this.net || this.controlMode === 'versus' ||
        !this.batting || !this.frame?.pitch || this.inputs.swing || this.screenCue || this.waitsForWalk) return false;
    // Don't give the hidden pitch away before Yaz closes her eyes.
    return !this.storiesOn || ballSeenFrac(this.character(this.frame.batterId)) === 1;
  }

  private paintPlateCues(): void {
    // The zone is shown to whoever is being asked to aim at it — the batter
    // while the ball is in the air, the pitcher while he is choosing.
    const review = this.crossingSec > 0 && this.frame?.phase !== 'live' && !this.pickoffRun
      && !this.stealRun && !this.screenCue;
    this.crossingTrail.visible = review;
    if (this.zoneBox) {
      this.zoneBox.visible = this.batting || this.onTheMound || review;
      // Winnie's zone is smaller and the umpire calls it that way, so the box
      // is too: the same scale, about the same centre (`quirks.ts` `zoneScale`,
      // `atbat.ts` `isStrike`). Exactly 1 for everyone else and with the flag off.
      const batter = this.storiesOn && this.frame?.batterId ? this.character(this.frame.batterId) : null;
      const k = batter ? zoneScale(batter) : 1;
      if (this.zoneBox.scale.x !== k) this.zoneBox.scale.set(k, k, 1);
    }
    if (this.aimBar) {
      this.aimBar.visible = !this.waitsForWalk && (this.batting ||
        (this.humanBats && !this.onTheMound && (review || this.frame?.phase === 'windup')));
      this.aimBar.position.y = this.aimHeightFt;
      this.heightGuide.visible = this.guideBat;
      const crossing = this.frame?.pitch?.crossing;
      this.outsidePitch = this.heightGuide.visible && !!crossing &&
        pointAtPitch(this.heightGuide, crossing, zoneHalfWidthFt() * (this.zoneBox?.scale.x ?? 1));
      const linedUp = this.heightGuide.visible && !this.outsidePitch && crossing &&
        Math.abs(this.aimHeightFt - crossing.y) <= BALL_RADIUS_FT + BAT.BARREL_RADIUS_FT;
      const bar = this.aimBar.material as MeshStandardMaterial;
      bar.color.setHex(linedUp ? 0x49ff95 : 0xffd23f);
      bar.emissive.setHex(linedUp ? 0x096d35 : 0x6b5300);
      bar.opacity = this.heightGuide.visible ? 0.8 : 0.55;
      this.aimArrows.visible = !this.heightGuide.visible && this.foulStreak >= 2 && !this.inputs.swing;
      if (this.aimArrows.visible) this.aimArrows.scale.y = 1 + 0.25 * Math.sin(this.calloutMs / 160);
    }
    if (this.spotMarker) {
      this.spotMarker.visible = this.onTheMound || (review && !this.humanBats);
      this.spotMarker.position.set(this.spot.x, this.spot.y, HOME.z);
      this.spreadGuide.visible = this.onTheMound && !this.deliveryStarted && !this.screenCue && !this.pickoffRun && !review;
      this.breakTarget.visible = false;
      if (this.spreadGuide.visible) {
        const arm = this.character(this.frame!.pitcherId);
        const { dx, spread } = pitchPreview(arm, this.pitchKind, this.storiesOn, this.frame!.stamina);
        this.spreadGuide.position.set(this.spot.x + dx, this.spot.y, HOME.z);
        this.spreadGuide.scale.setScalar(spread);
        this.breakTarget.visible = dx !== 0;
        this.breakTarget.position.x = -dx;
        if (dx) this.breakTarget.scale.setScalar(1.25 + 0.2 * Math.sin(this.calloutMs / 160));
      }
    }
    // Base targets: while the person fields a live ball (any bag is a throw)
    // or runs (a bag is a send). A soft pulse off the sim's own play clock.
    const control = this.liveControl;
    const pulse = 0.30 + 0.25 * Math.abs(Math.sin((this.frame?.play?.elapsedSec ?? 0) * 4));
    // On the easy levels the bag the throw is ABOUT to go to glows green — the
    // sim's own read (`plannedThrow`), which fires on its own after the
    // release beat unless the child taps another bag. A hint, never a throw.
    const play = this.frame?.play;
    const easy = this.skill === 'tball' || this.skill === 'rookie';
    const plan = control === 'field' && easy && play ? plannedThrow(play) : null;
    const selectedBag = play && throwDestination(play, this.earlyThrow ?? this.inputs.throwTo?.base);
    const planned = selectedBag ?? (plan?.target.kind === 'base' ? plan.target.base : null);
    const extra = control === 'run' && play ? extraBaseRisk(play) : null;
    this.baseTargets.forEach((ring, i) => {
      ring.visible = control !== null && !!play && showRunningTargets(play);
      const mat = ring.material as MeshBasicMaterial;
      const selected = control === 'run' ? play?.runners.some(r => r.queued && !r.done && r.to === i)
        : planned === i + 1;
      mat.opacity = selected ? 0.95 : pulse + (this.bagRadius > BAG_TAP_FT ? 0.28 : 0.12);
      mat.color.setHex(selected ? 0x5dff7a : extra?.base === i + 1
        ? extra.risky ? 0xff724d : 0x5ce8ff
        : 0xffd23f);
    });
    if (this.timingRingMesh) {
      const pitch = this.frame?.pitch;
      const show = this.timingRingOn && this.batting && !this.waitsForWalk && !!pitch && !this.inputs.swing && !this.blind;
      this.timingRingMesh.visible = show;
      if (show && pitch) {
        const ring = timingRing(this.pitchElapsed, pitch.travelSec);
        this.timingRingMesh.scale.setScalar(ring.scale);
        (this.timingRingMesh.material as MeshBasicMaterial).color.setHex(ring.now ? 0x5dff7a : 0xffffff);
      }
    }
  }

  /**
   * Start a game. Called by `start`, and again by PLAY AGAIN.
   *
   * ★ IT REBUILDS THE GENERATOR AND NOTHING ELSE. The park, the fence, the
   * thirty characters and their mixers are all still here and still correct, so
   * a rematch costs one object instead of a scene rebuild and a model reload —
   * which is the difference between an instant PLAY AGAIN and a visible stall
   * on the one button a kid presses most.
   */
  /**
   * Anyone this game can field that the scene never built.
   *
   * ★ THE FAILURE IS SILENT, WHICH IS WHY IT IS A THROW AND NOT A WARNING.
   * `showOnly` and `applyIdleDefence` both do `refs.kids.get(id)` and skip a
   * miss, so a kid with no scene object bats, fields, gets announced and is
   * simply not there. Nothing errors and the game plays on. Exported so a test
   * can drive the rule without a GPU.
   */
  static missingFromScene(rosterIds: readonly string[], built: ReadonlySet<string>): string[] {
    return rosterIds.filter((id) => !built.has(id));
  }

  async newGame(
    seed: string,
    rosters?: { away: string[]; home: string[] },
    uniforms: { away: number; home: number } = { away: 0, home: 1 },
    innings = DEFAULT_INNINGS,
    /** An online game: the seat this device holds in it. */
    net: OnlineSeat | null = null
  ): Promise<void> {
    const geo = VENUE_GEOMETRY[this.venue];
    // The held features, off unless `?features=` names them — the same idiom
    // as `?break=1` above. Re-read per game so a review URL is the whole
    // configuration; nothing else may switch one on.
    this.featureFlags = parseFeatures(new URLSearchParams(location.search).get('features'));
    this.storiesOn = new URLSearchParams(location.search).get('stories') !== '0';
    // ★ THE DRAFTED TEAM, WHEN THERE IS ONE. `/v2/?play=1` has no draft in front
    // of it and must still play, so the first eighteen of the roster stay the
    // fallback — which is also what every measurement sweep and the layout audit
    // drive, and what keeps a seeded game reproducible without a draft.
    const away = {
      name: this.teamNames.away,
      ids: rosters?.away ?? ROSTER.slice(0, 9).map((c) => c.id),
      // The drafted human side arrives in the order the strategy screen owns.
      // Bare-game and measurement routes omit it and keep the stat planner.
      order: rosters?.away,
    };
    const home = {
      name: this.teamNames.home,
      ids: rosters?.home ?? ROSTER.slice(9, 18).map((c) => c.id),
    };
    // ★ THE UNIFORMS ARE REBUILT, NOT RECOLOURED, because a rebuild is free and
    // a recolour is not. `ProxyCharacter` bakes its palette into geometry at
    // construction, so changing a shirt colour means re-running the builder —
    // measured at 2.2ms a kid, 39ms for a whole game's eighteen, which is
    // imperceptible behind the button that starts the game. A `setUniform` that
    // rewrote vertex colours would be more code for a saving nobody can see.
    //
    // ⚠️ AND IT HAS TO HAPPEN AT ALL, or you cannot tell the teams apart. Before
    // the draft the two sides WERE roster halves, so a uniform keyed on roster
    // index happened to match the team; once a player picks their own nine that
    // coincidence is gone and each team wears a mixture of both colours.
    this.uniformIdx = { ...uniforms };
    this.board.setColors(UNIFORM_COLORS[uniforms.away].jersey, UNIFORM_COLORS[uniforms.home].jersey);
    this.playingColors.clear();
    for (const id of away.ids) this.playingColors.set(id, uniforms.away);
    for (const id of home.ids) this.playingColors.set(id, uniforms.home);
    await this.dressTeams(away.ids, home.ids, uniforms);
    const missing = GameView.missingFromScene(
      [...away.ids, ...home.ids],
      new Set(this.refs.kids.keys())
    );
    if (missing.length > 0) {
      throw new Error(
        `GameView: ${missing.join(', ')} would play with no scene object. ` +
          'Every id a roster can name must be built in start() — see the note there.'
      );
    }
    this.regulation = innings;
    this.inningBreak.setTeams(this.teamNames, innings);
    this.crossingSec = this.pitchTravelSec = this.foulStreak = 0;
    this.pitchCrossing = null;
    this.lockedPitch = null;
    this.matchupTally.reset();
    this.placeSpectators(geo, [...away.ids, ...home.ids]);
    void planDefence(away.ids, (id) => this.character(id));
    // Installed HERE, with the game it belongs to, and not above the `await`:
    // the tick keeps pumping the previous game while the teams dress, and a
    // host seat set early would stream that game's frames to the guest.
    this.net = net;
    if (net) net.onCue = (cue) => this.onNetCue(cue);
    // The guest never simulates: it is handed the host's frames, and the
    // host's sim events are fanned out here exactly as its own would be.
    const remote = net?.role === 'guest' ? net.attach(geo, (e) => this.fanOutSimEvent(e)) : null;
    this.game = remote ?? simulateGameLive(
      {
        away,
        home,
        lookup: (id) => this.character(id),
        geo,
        regulationInnings: innings,
        onEvent: (e) => {
          // Sent from the sim's own callback, never from `fanOutSimEvent`: that
          // is re-entered when a held pickoff is delivered, and the guest holds
          // and delivers its own copy.
          this.net?.sendEvent(e);
          this.fanOutSimEvent(e);
        },
        // The flags ride the spec. `stamina` (a tiring pitcher, `sim/stamina.ts`),
        // `juice` (the meter and its spends, `sim/juice.ts`) and
        // `specialPitches` (three more cards on the picker, bought off that
        // meter) and `shifts` (where the fielders start, `sim/shifts.ts`) are
        // all consumed by the sim, each proved not inert by its tests. Headless
        // runs never set this.
        features: this.featureFlags,
        stories: this.storiesOn,
        // The juice port must not spend the PERSON's meter for them; a watcher
        // has no side, so both are the CPU's.
        // Pass and play has two people and no CPU side to protect, so no single
        // human side either: the sim runs it like a headless game's meters.
        // Online is two people too, on two devices: `net/inputWire.ts` is the
        // side guard the sim then is not.
        humanSide: net ? undefined : humanSideOf(this.controlMode),
        humanBatting: net || this.controlMode === 'versus' ? 'both'
          : controlsAt(this.controlMode, 'top').bat ? 'away'
          : controlsAt(this.controlMode, 'bottom').bat ? 'home' : 'none',
        // T-BALL..ALL-STAR. Inert without a person, like the juice port above.
        skill: this.skill,
      },
      makeRng(seed)
    );
    this.armedSpends.clear();
    this.armedFor = '';
    this.currentSeed = seed;
    this.ended = false;
    this.callouts.reset();
    this.actionPlay = null;
    this.slidLegs.clear();
    this.diveClips.clear();
    this.inputs = {};
    this.earlyThrow = undefined;
    this.safeAt = undefined;
    this.throwChoiceTicks = 0;
    this.wrongBaseCall = '';
    this.contactTrace = undefined;
    this.press = null;
    this.stealRun = null;
    this.pickoffRun = null;
    this.heldPickoff = null;
    this.buntArmed = false;
    // One game-clock beat before the CPU starts the first delivery.
    // The other modes either wait for a pitcher already or play hands-free.
    this.wait = 0;
    if (!this.screenCue && openingBeat(this.controlMode, !!net)) {
      this.wait = CALLOUT_TOTAL_MS / 1000;
      this.callouts.show({ kind: 'story', label: 'PLAY BALL!', detail: 'YOU BAT FIRST' });
    }
    this.hold = null;
    this.paEvent = null;
    this.pendingReaction = null;
    if (this.replay) this.endReplay();
    this.tape = [];
    this.highlights = newHighlights();
    this.pendingReplay = false;
    this.pitchElapsed = 0;
    this.windupElapsed = 0;
    this.cue = null;
    // A guest has no frame until the host's first one lands; `pump` waits for
    // it rather than painting the last game's.
    if (remote) this.frame = null;
    this.advance();
  }

  /** The other device's kid did something this one has to draw. */
  private onNetCue(cue: Cue): void {
    if (!this.frame) return;
    if (cue.c === 'delivery') {
      if (this.frame.phase === 'windup') this.beginPitchDelivery();
    } else if (this.frame.phase === 'pitch' && !this.humanBats) {
      const director = this.refs.directors.get(this.frame.batterId);
      if (cue.bunt) director?.play('bunt', { restart: true });
      else director?.playToMarker('swing_contact', 0);
    }
  }

  /** Online: is the kid on the OTHER device the one in this role this half? */
  private remoteIs(role: 'bat' | 'field'): boolean {
    return !!this.net && !!this.frame && roleOf(otherSide(this.net.side), this.frame.half) === role;
  }

  /**
   * Every sim event, fanned out to the chrome — the tally, the callouts, the
   * sound facade's listeners and the view's own reactions. A throw over is
   * the one event HELD: the sim resolves it on the windup it was ordered on,
   * and the view delivers it when the ball reaches the bag (`advancePickoffRun`).
   */
  private fanOutSimEvent(e: SimEvent): void {
    if (e.t === 'pickoff' && !this.pickoffRun?.delivered) {
      this.heldPickoff = e;
      return;
    }
    if (e.t === 'steal' && this.stealRun?.runnerId === e.runnerId && !this.stealRun.result) {
      this.stealRun.result = e.safe ? 'safe' : 'out';
      this.stealRun.pending = e;
      return;
    }
    this.matchupTally.onEvent(e);
    const fielder = e.t === 'story' && e.beat === 'wrongBase' ? this.character(e.kidId).name.split(' ')[0] : undefined;
    if (fielder && e.t === 'story' && e.toBase) this.wrongBaseCall = wrongBaseHint(fielder, e.toBase);
    if (e.t === 'pitch') {
      // Contact can be called much later, when the live play is over.
      this.swingWindowMult = this.inputs.swing?.bunt ? BAT.BUNT_WINDOW_MULT
        : this.armedSpends.has('powerSwing') ? JUICE.POWER_WINDOW_MULT : 1;
    }
    // Read the committed barrel height before advance() clears this pitch.
    const gap = this.inputs.swing && this.pitchCrossing ? this.pitchCrossing.y - this.inputs.swing.aimHeightFt : 0;
    this.callouts.onEvent(e, this.pitchTravelSec, this.swingWindowMult, fielder, gap);
    if (e.t === 'pitch') {
      if (e.kind !== 'inPlay') this.revealCrossing();
      if (e.kind === 'foulTip') this.foulStreak++;
    }
    if (e.t === 'contact' && e.foul) this.foulStreak++;
    if (e.t === 'pa') this.foulStreak = 0;
    if (e.t === 'pa') this.reactToPlateAppearance(e);
    // ★ THE SKY AGREES WITH A NIGHT HOMER. Render-side chrome reacting
    // to the same event the booth calls; the sim never knows.
    if (e.t === 'contact' && e.hit === 'HR' && !e.foul && this.night) this.queueFireworks();
    if (e.t === 'contact') {
      const strength = impactStrength(e.launch.exitVelocityFts, e.hit, e.foul);
      // The PLATE burst gets its own pool, sized and paced for a camera
      // 18ft away — re-audit #2: firing the 2.6ft sky shells here drew
      // untextured squares across the frame and additively washed the
      // batter and catcher yellow. Home-run sky shells stay in burstQueue.
      this.spawnImpactBurst(e.launch.heightFt, strength);
      this.impactPunch = strength;
    }
    // The tray reads what the sim actually BOUGHT for the person's side,
    // not what was tapped — a proposal the meter could not cover is
    // silently ignored by the sim and must not read as armed here.
    if (e.t === 'spend' && e.side === this.humanSide && !isSpecialSpend(e.kind)) this.armedSpends.add(e.kind);
    for (const fn of this.simEvent) fn(e);
  }

  /** The `pa` event arrives inside the pump, before `advance` knows whether a
   * hold follows it — so it is kept, and `stageReactions` decides. */
  private reactToPlateAppearance(e: Extract<SimEvent, { t: 'pa' }>): void {
    this.paEvent = e;
  }

  /** Let both principals react to the plate appearance they just finished.
   * The bridge protects these one-shots from its idle loops until they settle.
   * Wait for the hold to finish before replacing a pitcher's catch or
   * a batter's home-run trot with a celebration. */
  private stageReactions(): void {
    const e = this.paEvent;
    if (!e) return;
    this.paEvent = null;
    const batterWon = (e.result === 'hit' && !e.outAdvancing) || e.result === 'walk';
    const pitcherCaught = this.hold?.play.events.some((event) =>
      event.t === 'catch' && event.fielder === e.pitcherId
    );
    if (pitcherCaught) this.pendingReaction = { id: e.pitcherId, won: !batterWon };
    else this.refs.directors.get(e.pitcherId)?.playReaction(!batterWon, { restart: true });
    if (this.hold?.play.homeRun) this.pendingReaction = { id: e.batterId, won: batterWon };
    else this.refs.directors.get(e.batterId)?.playReaction(batterWon, { restart: true });
  }

  /**
   * Put each team in its own colour.
   *
   * Only the eighteen in this game are rebuilt; the rest of the roster keeps
   * whatever it was built with and is never shown. The old view is disposed
   * before the new one is added, or every rematch leaks a scene graph.
   */
  private async dressTeams(
    away: string[],
    home: string[],
    uniforms: { away: number; home: number }
  ): Promise<void> {
    const wanted = [
      ...away.map((id) => [id, uniforms.away] as const),
      ...home.map((id) => [id, uniforms.home] as const),
    ];
    for (const [id, uniform] of wanted) {
      this.teamUniforms.set(id, uniform);
      // Identity outfits stay; the armband is what says which side a kid is
      // on (see props.attachTeamBandProp).
      this.teamDressed.add(id);
    }
    await Promise.all(wanted.map(([id, uniform]) => this.dressCharacter(id, uniform)));
    for (const [id] of wanted) this.paintTeamBandFor(id);
  }

  /**
   * Swap one cached character clone without letting a slower, older request
   * overwrite a later screen's kit. Draft browsing and game setup can overlap.
   */
  private dressCharacter(id: string, uniform: number): Promise<void> {
    if (this.dressed.get(id) === uniform) return Promise.resolve();
    if (this.dressTargets.get(id) === uniform) return this.dressPending.get(id) ?? Promise.resolve();
    this.dressTargets.set(id, uniform);
    const serial = (this.dressVersions.get(id) ?? 0) + 1;
    this.dressVersions.set(id, serial);
    const task = (async () => {
      const character = this.character(id);
      const made = await createCharacter(character, {
        forceProxy: proxyForced(),
        outlines: this.outlines,
        uniform,
      });
      if (this.dressTargets.get(id) !== uniform || this.dressVersions.get(id) !== serial) {
        made.view.dispose();
        return;
      }
      const old = this.refs.kids.get(id);
      this.refs.directors.get(id)?.dispose();
      if (old) {
        this.scene.remove(old.root);
        old.dispose();
      }
      const view = made.view;
      this.scene.add(view.root);
      view.root.visible = false;
      this.refs.kids.set(id, view);
      this.refs.directors.set(id, this.directorFor(character, view));
      this.dressed.set(id, uniform);
      this.paintTeamBandFor(id);
    })().finally(() => {
      if (this.dressPending.get(id) === task) this.dressPending.delete(id);
    });
    this.dressPending.set(id, task);
    return task;
  }

  /** The lineup’s actual colors, including the online host and guest. */
  uniformFor(id: string): number | undefined {
    return this.playingColors.get(id);
  }

  /** The two team names, for the scoreboard and the Result screen. */
  get teams(): ScoreboardTeams {
    return this.teamNames;
  }

  /** Who the human is playing as, for the Result screen's verdict. */
  get humanSide(): 'away' | 'home' {
    return humanSideOf(this.controlMode) ?? 'away';
  }

  /** Register the end-of-game callback. */
  onGameEnd(fn: (result: GameResult) => void): void {
    this.onEnd.push(fn);
  }

  /**
   * Listen to the sim's own event stream.
   *
   * ★ THE OBSERVER `GameSpec` HAS CARRIED SINCE PR 8, WITH ONE CONSUMER. Its
   * comment says "`harness.ts` is its only consumer"; sound is the second, and
   * it wants exactly what the harness wants — what HAPPENED, synchronously,
   * rather than what the frame looks like afterwards. By the time a frame is
   * yielded a swing and a take are indistinguishable.
   */
  onSimEvent(fn: (e: SimEvent) => void): void {
    this.simEvent.push(fn);
  }

  /** Read every rendered frame. Read-only, like everything on this side. */
  onFrame(fn: (f: LiveFrame) => void): void {
    this.frameTap.push(fn);
  }

  /**
   * Hear every verb the person uses, as it is written into `PlayInputs`.
   *
   * Fired at the sites that set `this.inputs.*` and nowhere else, so the
   * count is of inputs the sim could have read — never of raw pointer events.
   * Read-only: a listener cannot reach the inputs object, and the sim never
   * learns a listener exists.
   */
  onInput(fn: (verb: InputVerb) => void): void {
    this.inputTap.push(fn);
  }

  private tapped(verb: InputVerb): void {
    for (const fn of this.inputTap) fn(verb);
  }

  /** The held features this game runs with (`?features=`; all off by default). */
  get features(): Readonly<Features> {
    return this.featureFlags;
  }

  /** The seed the current game was started from. */
  get seed(): string {
    return this.currentSeed;
  }

  /** Which verbs are the person's this game — the session log folds by it. */
  get playerControlMode(): PlayerControlMode {
    return this.controlMode;
  }

  /**
   * Show the ⏸ control and route its tap. The button appears only once a host
   * wired an answer: the App answers with a pause screen, and `main.ts` gives
   * the bare `?play=1` surface a freeze/resume toggle — partly so the layout
   * audit, which drives `?play=1`, measures the button it once could not see.
   */
  onPauseRequest(fn: () => void): void {
    this.pauseRequest = fn;
    if (this.pauseBtn) this.pauseBtn.hidden = false;
  }

  /** Freeze or resume the whole view. See the tick's pause branch. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.releasePress();
    // On the App path a pause screen covers the HUD, so the glyph swap is
    // invisible there; on the bare play surface the button IS the resume.
    if (this.pauseBtn) {
      this.pauseBtn.textContent = paused ? '▶' : '⏸';
      this.pauseBtn.setAttribute('aria-label', paused ? 'resume the game' : 'pause the game');
    }
  }

  /**
   * Put the candidate, waiting group and two benches into the draft's live 3D yard.
   * The screen reports identity and bounds; this view keeps all model and clip
   * work on the render side and uses the characters loaded during `start()`.
   */
  setDraftSpotlight(
    id: string | null,
    pool: readonly string[],
    playerTeam: readonly string[],
    aiTeam: readonly string[],
    host: HTMLElement | null,
    mode: DraftSpotlightMode
  ): void {
    if (!id || !host) {
      this.draftSpotlight = null;
      this.draftProtected.clear();
      const restore = [...this.draftPersonal]
        .map((castId) => [castId, this.teamUniforms.get(castId)] as const)
        .filter((entry): entry is readonly [string, number] => entry[1] !== undefined);
      this.draftPersonal.clear();
      for (const [castId] of restore) this.teamDressed.add(castId);
      void Promise.all(restore.map(([castId, uniform]) => this.dressCharacter(castId, uniform)));
      return;
    }
    const previous = this.draftSpotlight;
    const sameKid = previous?.id === id;
    const sameBeat = sameKid && previous?.mode === mode;
    const cast = draftStageCast(id, pool, playerTeam, aiTeam);
    this.draftSpotlight = {
      id,
      pool: [...pool],
      host,
      mode,
      ageSec: sameBeat ? previous.ageSec : 0,
      // Inspecting a second card should show its face immediately. Save
      // the entrance for opening the yard, before a child starts browsing.
      walkIn: sameBeat ? previous.walkIn : !previous,
      cast,
      final: playerTeam.length >= 9 && aiTeam.length >= 9,
    };
    this.draftProtected.clear();
    for (const castId of cast.all) {
      this.draftProtected.add(castId);
      this.draftPersonal.add(castId);
    }
    // The draft is about individuals, not two teams that do not exist yet.
    // Reuse the kid's authored personal colour; newGame restores team kits.
    for (const castId of cast.all) {
      this.teamDressed.delete(castId);
      this.paintTeamBandFor(castId);
      this.poseDraftKid(castId, !previous?.cast.all.includes(castId));
      // A personal kit can replace the model and its director after the
      // selection changes. Recheck the current cast when it arrives.
      void this.dressCharacter(castId, this.character(castId).visual.uniform)
        .then(() => this.poseDraftKid(castId));
    }
  }

  /** Pull the next frame out of the sim. Null once the game is over. */
  private advance(): void {
    if (!this.game) return;
    const net = this.net;
    // A guest can only draw what has arrived. Every caller is on a clock that
    // asks again next step, so "not yet" is simply returning.
    if (net?.role === 'guest' && !net.game?.hasNext()) return;
    // The play this frame carried, read BEFORE the pump mutates the frame in
    // place: if the next frame is `between`, this play has just ended.
    const ending = this.frame?.phase === 'live' ? this.frame.play : null;
    const requested = this.inputs.throwTo?.base ?? ending?.queuedThrow ?? this.earlyThrow;
    const race = ending && this.earlyThrow && contested(ending, this.earlyThrow) ? this.earlyThrow : null;
    // A spend proposed on the between beat must survive to the windup that
    // reads it, and is consumed there — the windup is the ONE frame the sim
    // reads `spend` on, so it is cleared exactly when that frame is advanced.
    const wasWindup = this.frame?.phase === 'windup';
    // Clear the last verdict before the next pitch crosses its screen
    // position. A new story or power announced by next() still plays.
    if (wasWindup && this.callouts.visible) this.callouts.reset();
    // Online host: the guest's verbs join ours, each cut down to the role its
    // kid holds this half (`net/inputWire.ts`).
    const r = this.game.next(net?.role === 'host' ? net.join(this.frame?.half, this.inputs) : this.inputs);
    if (this.press && (r.done || this.press.phase !== 'live' || r.value.phase !== 'live')) this.releasePress();
    // ★ THE ONE-SHOTS ARE CONSUMED, the pointer is not — WITHIN ONE PLAY. A
    // dive or a throw is an instant; steering is a state that persists until
    // the player moves it. But a pointer that outlived the play pinned the
    // chaser to a stale spot on every LATER ball: one early tap (even a
    // tap-to-throw sets it) and the defence never recorded another out —
    // re-audit #4's "11 batters, 9 runs, 0 outs". The moment the frame leaves
    // `live`, steering is over; an un-steered chaser falls back to the sim's
    // own chase, so a passive defence fields at CPU strength and the half
    // ends itself.
    const stillLive = !r.done && (r.value as LiveFrame).phase === 'live';
    if (net?.role === 'host') {
      net.consumed(wasWindup, stillLive);
      if (r.done) net.sendEnd(r.value as GameResult);
      else net.sendFrame(r.value);
    }
    this.inputs = {
      pointer: stillLive ? this.inputs.pointer : undefined,
      spend: wasWindup ? undefined : this.inputs.spend,
      shift: wasWindup ? undefined : this.inputs.shift,
      // A steal is ordered on the between beat or the windup and read on the
      // windup, exactly as a spend is; the throw down is a one-shot the pitch
      // frame consumed.
      steal: wasWindup ? undefined : this.inputs.steal,
    };
    // The runner may have beaten a preselected throw before pickup.
    if (!stillLive || (race && !r.done && r.value.play && !contested(r.value.play, race))) this.earlyThrow = undefined;
    else if (this.earlyThrow && !r.done && r.value.play?.heldBy != null) {
      this.inputs.throwTo = { base: this.earlyThrow };
      this.earlyThrow = undefined;
    }
    if (r.done) {
      this.frame = null;
      // ★ ONCE. The tick loop keeps running after the game ends (the park is
      // still on screen behind the Result screen), and `advance` is reachable
      // from `pump`, so an unguarded call would re-fire the callback every
      // frame — which reads as a Result screen that will not go away.
      if (!this.ended) {
        this.ended = true;
        for (const fn of this.onEnd) fn(r.value as GameResult);
      }
      return;
    }
    this.frame = r.value;
    const play = this.frame.play;
    // Capture the actual safe call on the tick the requested race expires.
    // A later automatic route to a different base must not look like a lost tap.
    if (!play || play.throw) this.safeAt = undefined;
    else if (!net && requested && !play.queuedThrow && play.events.some(e => e.t === 'safe' && e.base === requested)) {
      this.safeAt = requested;
    }
    this.throwChoiceTicks = !net && this.liveControl === 'field' && play?.humanRunning === false &&
      needsThrowChoice(play, this.inputs.throwTo?.base) ? Math.round(THROW_CHOICE_SEC * SIM_HZ) : 0;
    // A spend is armed for ONE plate appearance (`sim/juice.ts`); a new
    // batter means the tray may offer it again.
    if (this.frame.batterId !== this.armedFor) {
      this.armedFor = this.frame.batterId;
      this.armedSpends.clear();
    }
    // The tape is one play long: it starts empty at the windup and folds the
    // play's events tick by tick, because the reducer clears `play.events`
    // every tick and the `between` frame that follows carries none of them.
    if (this.frame.phase === 'windup') {
      // Even when a whole play is stepped without a paint, the previous
      // hit's lens effect must never carry into the next delivery.
      this.impactPunch = 0;
      this.wrongBaseCall = '';
      this.contactTrace = undefined;
      clearGroundPoses(this.refs, this.draftProtected);
      this.tape = [];
      this.highlights = newHighlights();
      this.pendingReplay = false;
    }
    if (this.frame.phase === 'live' && this.frame.play) {
      // A bounce replaces the sim's trace. The camera stays on the
      // original shot so even a bad hop cannot move the throw targets.
      if (!this.contactTrace) {
        const { landing, settle, apexFt, samples } = this.frame.play.trace;
        this.contactTrace = { landing, settle, apexFt, samples };
      }
      foldHighlights(this.highlights, this.frame.play, cameraInputFor(this.frame));
    }
    if (this.frame.phase === 'pitch') {
      this.pitchElapsed = 0;
      this.pitchTravelSec = this.frame.pitch!.travelSec;
      this.pitchCrossing = { ...this.frame.pitch!.crossing };
      this.cpuSwingStarted = false;
      this.crossingSec = 0;
    }
    if (this.frame.phase === 'pitch' || this.frame.phase === 'windup') net?.windowOpened();
    if (net?.role === 'guest' && net.game?.needsKey) net.askForKey();
    // The runner breaks at release and keeps running past the pitch frame;
    // on a ball in play the play owns him and the run is dropped.
    if (this.frame.phase === 'pitch') {
      this.stealRun = this.frame.steal ? { ...this.frame.steal, elapsedSec: 0, result: null } : null;
    }
    // A cancelled steal (e.g. a foul) has no race result to wait for.
    if (this.frame.phase === 'live' || (this.frame.phase !== 'pitch' && !this.stealRun?.result)) this.stealRun = null;
    // The windup came back with a throw over on it.
    if (this.frame.phase === 'windup' && this.frame.pickoff) this.beginPickoffRun(this.frame.pickoff);
    // Squared around before the ball leaves the hand, so the bunt reads early.
    if (this.frame.phase === 'pitch' && this.buntArmed && this.humanBats) {
      // Timed so the held receiving pose (frames 20-24 of `bunt`) is on the
      // ball as it crosses — the clip otherwise recovers before a slow pitch
      // arrives. Presentation only; the sim reads the flag, not the pose.
      const travel = this.frame.pitch?.travelSec ?? 1;
      this.refs.directors.get(this.frame.batterId)?.play('bunt', { rate: 22 / 30 / travel, restart: true });
    }
    if (this.frame.phase === 'windup') {
      // The always-bunts story has already made this choice in the sim.
      this.buntForced = this.storiesOn && this.humanBats && alwaysBunts(this.character(this.frame.batterId));
      if (this.buntForced) this.buntArmed = true;
      // A special is bought per pitch, so it is picked per pitch: the card
      // falls back to the fastball on every fresh windup rather than
      // re-spending the meter until it is empty.
      if (isSpecialPitch(this.pitchKind)) this.pitchKind = 'fastball';
      this.lockedPitch = null;
      this.windupElapsed = 0;
      this.deliveryElapsed = 0;
      this.deliveryStarted = false;
      this.autoPitch = false;
      // The CPU has no picker to wait for; its visible delivery is the wait.
      // Online there is no CPU: whoever is not pitching here is watching the
      // other kid choose, and `pump` starts the delivery when they have.
      if (!this.onTheMound && !net && !this.stealRun && this.wait <= 0) this.beginPitchDelivery();
    }
    if (this.frame.phase === 'between') {
      // Between is the end of a plate appearance, including a walk.
      this.buntArmed = false;
      this.wait = this.frame.outs >= 3 && !finalHalf(this.frame, this.regulation)
        ? HALF_BREAK_SEC : BETWEEN_SEC;
      // A catch or a throw-in holds on screen before the between beat; a foul
      // or a homer cuts straight to its own staging. The reactions the `pa`
      // event just started play where the kids stand in the held picture.
      let sec = ending ? playEndHoldSec(ending) : 0;
      // The final out skips the between beat. Keep the verdict readable
      // before the scorecard takes over, including the look at the glove.
      if (ending?.outs && sec && gameDecided(this.frame, this.regulation)) {
        sec = Math.max(sec, (OUT_LEAD_MS + CALLOUT_TOTAL_MS) / 1000);
      }
      this.hold = sec > 0 && ending ? { play: ending, sec, total: sec } : null;
      // Decided here, on the play's own highlights; started by `tick` once the
      // hold has shown the catch, so the replay follows the moment, not
      // interrupts it.
      this.pendingReplay = ending !== null && this.replayWanted() && !gameDecided(this.frame, this.regulation);
    }
    this.stageReactions();
    this.showOnly(this.painted());
    if (this.frame.phase === 'live' && this.frame.play) this.animatePlayActions(this.frame.play);
  }

  /**
   * The frame the scene draws: the real one, or — during a play-end hold —
   * the same scoreboard with the finished play back in it. A shallow copy per
   * render frame, never the sim's own object with a field poked.
   */
  private painted(): LiveFrame {
    const frame = this.frame!;
    return this.hold ? { ...frame, phase: 'live', play: this.hold.play } : frame;
  }

  /** Snapshot the miss while the old batter and aim still belong to this pitch. */
  private revealCrossing(): void {
    const at = this.pitchCrossing;
    if (!at || !this.frame) return;
    const controls = controlsAt(this.controlMode, this.frame.half);
    if (!controls.pitch && !controls.bat) return;
    const from = controls.pitch ? this.spot : { x: at.x, y: this.aimHeightFt };
    const marks = this.crossingTrail.children;
    marks.forEach((dot, i) => {
      const t = (i + 1) / marks.length;
      dot.position.set(from.x + t * (at.x - from.x), from.y + t * (at.y - from.y), HOME.z);
    });
    this.crossingSec = CALLOUT_TOTAL_MS / 1000;
  }

  /** Show what a bend does before the first tap. Selecting the card
   * suggests the blue target. Moving or tapping the field still chooses
   * the actual aim, with the pitcher's usual accuracy. */
  private selectBasePitch(kind: PitchKind): void {
    this.lockedPitch = null;
    this.crossingSec = 0;
    this.pitchKind = kind;
    if (!this.frame || this.net || this.controlMode === 'versus' || this.skill === 'allstar') return;
    const { dx } = pitchPreview(this.character(this.frame.pitcherId), kind, this.storiesOn, this.frame.stamina);
    this.spot = { x: -dx, y: this.breakTarget.position.y };
  }

  /** The clock and the button commit exactly the same aim and pitch kind. */
  private deliverChoice(): void {
    this.inputs.pitch = {
      kind: this.pitchKind,
      aimLateralFt: this.spot.x,
      aimHeightFt: this.spot.y,
    };
    this.beginPitchDelivery();
  }

  /** Start the complete windup -> stride -> release chain once. */
  private beginPitchDelivery(): void {
    if (this.deliveryStarted || !this.frame) return;
    this.deliveryStarted = true;
    this.deliveryElapsed = 0;
    this.crossingSec = 0;
    this.refs.directors.get(this.frame.pitcherId)?.play('pitch_windup', { restart: true });
    this.net?.sendCue({ c: 'delivery' });
  }

  /** Schedule the CPU bat only when the authored pre-roll can land on its read. */
  private animateCpuSwing(): void {
    if (!this.frame || this.frame.phase !== 'pitch' || this.humanBats) return;
    // Online the batter on the other device is a person: his swing is drawn
    // when HE taps (`onNetCue`), not when the CPU would have.
    if (this.net) return;
    const cue = cpuSwingCue(
      this.frame.batterId,
      this.pitchElapsed,
      this.frame.pitch!.cpuSwingAtSec,
      this.cpuSwingStarted
    );
    if (!cue) return;
    this.refs.directors
      .get(cue.characterId)
      ?.playToMarker(cue.clip, cue.secUntilEvent);
    this.cpuSwingStarted = true;
  }

  /** Consume each sim event once, and fit runner slides to their current leg. */
  private animatePlayActions(play: NonNullable<LiveFrame['play']>): void {
    if (this.actionPlay !== play) {
      this.actionPlay = play;
      this.slidLegs.clear();
      this.diveClips.clear();
    }

    for (const event of play.events) {
      if (event.t === 'land' || event.t === 'carom' || event.t === 'bonk') {
        const cue = surfaceImpact(event.t, VENUE_GEOMETRY[this.venue], VENUE_LOOKS[this.venue]);
        const { x, y, z } = play.ball.p;
        if (!this.surfaceBurst) {
          this.surfaceBurst = new Fireworks({ sizeFt: 1.5 });
          this.scene.add(this.surfaceBurst.points);
        }
        this.surfaceBurst.spawn(x, z, Math.max(0.4, y), cue.color, cue);
        continue;
      }
      if (event.t === 'dive') {
        const clip = diveClip(play, event.fielder);
        this.diveClips.set(event.fielder, clip);
        this.refs.directors.get(event.fielder)?.play(clip, { restart: true });
        continue;
      }
      if (event.t === 'diveMiss') {
        this.diveClips.delete(event.fielder);
        continue;
      }
      const cue = playEventCue(event, play);
      if (!cue) continue;
      const clip = event.t === 'catch' ? (this.diveClips.get(event.fielder) ?? cue.clip) : cue.clip;
      this.refs.directors.get(cue.characterId)?.playToMarker(clip, cue.secUntilEvent);
      if (event.t === 'catch') this.diveClips.delete(event.fielder);
    }

    const preparation = throwPreparationCue(play);
    if (preparation) this.refs.directors.get(preparation.characterId)?.prepareThrow(preparation.timeSec);

    for (const runner of play.runners) {
      const cue = slideCue(runner);
      if (!cue || this.slidLegs.has(cue.key)) continue;
      this.slidLegs.add(cue.key);
      this.refs.directors.get(cue.characterId)?.play(cue.clip, {
        rate: cue.rate,
        restart: true,
      });
    }
  }

  /** Only the kids actually on the field are visible — plus the yard kids. */
  private showOnly(frame: LiveFrame): void {
    const live = new Set<string>(Object.keys(frame.defence));
    for (const id of frame.baseIds) if (id) live.add(id);
    if (frame.play) {
      for (const f of frame.play.fielders) live.add(f.charId);
      // On a homer everyone has already scored and is trotting — still on the field.
      for (const r of frame.play.runners) if (r.done === null || frame.play.homeRun) live.add(r.charId);
    }
    live.add(frame.batterId);
    live.add(frame.pitcherId);
    // A runner cut down stealing is off every list the sim keeps; he stays in
    // view until his sulk is over (`advanceStealRun`).
    if (this.stealRun) live.add(this.stealRun.runnerId);
    // ...and a runner picked off, until the tag has read.
    if (this.pickoffRun) live.add(this.pickoffRun.runnerId);
    for (const [id, view] of this.refs.kids) {
      view.root.visible = live.has(id) || this.spectators.has(id);
    }
  }

  /**
   * The kids the draft left behind, watching from beyond the fence.
   *
   * BB's parks read as a neighborhood partly because somebody is always
   * WATCHING (`docs/research/backyard-2026-reference.md` item 5). We already
   * build all thirty kids — the twelve nobody drafted were sitting invisible
   * in the scene. They now stand in the fence-to-privacy-ring band, facing
   * home, idling on the shared directors (`applyFrame` updates every director
   * and repositions only live ids, so this costs nothing per frame).
   *
   * Placement is hash-jittered off the roster INDEX, never random — the same
   * game shows the same crowd. Render-side set dressing only: the sim never
   * knows they are there, and the fence keeps them out of every play. Cost:
   * twelve proxies at 2 draws each against the measured 46-draw scene — and
   * they are wall-occluded in the plate cameras, visible from the aerial ones.
   */
  private readonly spectators = new Set<string>();

  private placeSpectators(geo: FieldGeometry, playing: string[]): void {
    const inGame = new Set(playing);
    this.spectators.clear();
    const bench = ROSTER.map((c) => c.id).filter((id) => !inGame.has(id));
    bench.forEach((id, i) => {
      const view = this.refs.kids.get(id);
      if (!view) return;
      const spray = -44 + (88 * i) / Math.max(1, bench.length - 1) + (hash01(i, 131) - 0.5) * 6;
      const distFt = fenceDistAt(geo, spray) + 5 + hash01(i, 137) * 9;
      const p = pointAt(spray, distFt);
      view.setPosition(p.x, p.z);
      view.setFacing(Math.atan2(HOME.x - p.x, HOME.z - p.z));
      this.spectators.add(id);
      const dir = this.refs.directors.get(id);
      dir?.play(i % 3 === 0 ? 'field_ready' : 'idle');
      // Staggered phase, so the crowd does not breathe in unison.
      dir?.update(hash01(i, 139) * 1.7);
    });
  }

  /** Keep the front-end clips authoritative while the live sim remains scenery. */
  private updateDraftPresentation(dt: number): void {
    const draft = this.draftSpotlight;
    if (!draft) return;
    draft.ageSec += dt;
    for (const id of draft.cast.all) this.poseDraftKid(id);
  }

  private poseDraftKid(id: string, entering = false): void {
    const draft = this.draftSpotlight;
    const director = this.refs.directors.get(id);
    if (!draft || !director || !this.draftProtected.has(id)) return;
    const clip = id === draft.id
      ? draftHeroPose(draft.ageSec, draft.mode, draft.walkIn, id, draft.final).clip
      : draft.cast.waiting.includes(id) ? 'idle' : heroClipFor(performanceFor(id));
    // The bridge has already advanced the mixers by the time the stage
    // selects clips. Sample a new arrival now or it draws at bind for a frame.
    if (entering || !director.playing) {
      director.play(clip, { fadeMs: 0, restart: true });
      director.update(0);
    } else {
      director.play(clip);
    }
  }

  /**
   * Draw the selected kid, waiting group and benches through the transparent DOM yard.
   *
   * No character is cloned and no second loader exists. Their transforms and
   * visibility are borrowed for one clipped render pass after the world has
   * already drawn, then restored before the next simulation frame.
   */
  private renderDraftPresentation(): void {
    this.withDraftStage((rect) => this.renderer.renderInset(this.scene, this.draftCamera, rect));
  }

  /**
   * Pose the draft stage, run `fn` against it, and restore the scene.
   *
   * No character is cloned and no second loader exists. Their transforms and
   * visibility are borrowed for one clipped pass after the world has already
   * drawn, then restored before the next simulation frame. The render pass and
   * the stage probe (`devDraftStage`) share this, so what the audit measures is
   * what the player sees.
   */
  private withDraftStage<T>(fn: (rect: DOMRect) => T): T | undefined {
    const draft = this.draftSpotlight;
    if (!draft || !draft.host.isConnected) return undefined;
    const rect = draft.host.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return undefined;

    const saved = new Map<
      string,
      { visible: boolean; position: Vector3; rotation: Euler }
    >();
    for (const [id, view] of this.refs.kids) {
      saved.set(id, {
        visible: view.root.visible,
        position: view.root.position.clone(),
        rotation: view.root.rotation.clone(),
      });
      view.root.visible = false;
    }
    const ballVisible = this.refs.ball.visible;
    this.refs.ball.visible = false;
    // The plate cues draw depth-free through the scene (#146) — through the
    // draft's candidate too, where the attract game's strike zone read as
    // ghost boxes across a kid's chest. The stage borrows the scene; the
    // cues stay the game's.
    const zoneVisible = this.zoneBox?.visible ?? false;
    const aimVisible = this.aimBar?.visible ?? false;
    if (this.zoneBox) this.zoneBox.visible = false;
    if (this.aimBar) this.aimBar.visible = false;

    try {
      const hero = draftHeroPose(draft.ageSec, draft.mode, draft.walkIn, draft.id, draft.final);
      const selected = this.refs.kids.get(draft.id);
      if (!selected) return undefined;
      selected.root.visible = true;
      selected.setPosition(hero.xFt, 0);
      selected.setFacing(draftHeroFacing(hero.clip, draft.mode));

      // A narrow stage (a phone held upright) draws the yard's width in a
      // sliver: the crowd steps in toward the mark so someone still fits
      // whole beside the candidate. 1 on every landscape stage.
      const squeeze = Math.min(1, Math.max(0.6, rect.width / rect.height / 2.2));
      draft.cast.waiting.forEach((id, i) => {
        const view = this.refs.kids.get(id);
        const at = DRAFT_CAST_POSITIONS[i];
        if (!view || !at) return;
        view.root.visible = true;
        // ...and deeper, so on a tall narrow stage their feet rise above the
        // plates that span its width.
        view.setPosition(at[0] * squeeze, at[1] * (1 + (1 - squeeze) * 1.5));
        view.setFacing(Math.PI);
      });

      const placeBench = (
        ids: readonly string[],
        positions: ReadonlyArray<readonly [number, number]>,
        face: number
      ) => ids.forEach((id, i) => {
        const view = this.refs.kids.get(id);
        const at = positions[i];
        if (!view || !at) return;
        view.root.visible = true;
        view.setPosition(at[0] * squeeze, at[1]);
        view.setFacing(face);
      });
      placeBench(draft.cast.player, DRAFT_PLAYER_POSITIONS, Math.PI * 0.78);
      placeBench(draft.cast.cpu, DRAFT_CPU_POSITIONS, Math.PI * 1.22);

      this.draftCamera.aspect = rect.width / rect.height;
      this.frameDraftCandidate(draft.host, rect, draft.id);
      // The stage is authored in VISUAL coordinates — bench sides are paired
      // to the DOM's YOUR/THEIR labels and the walk-ons carry signed
      // directions — so the park mirror is suspended for this one pass.
      this.scene.scale.x = 1;
      // A pick that has walked off to a bench is a bench kid now, and yields
      // to the plates like one.
      const atBench = Math.abs(hero.xFt) >= DRAFT_BENCH_X_FT - 1e-6;
      this.clearDraftCovers(draft.host, rect, atBench ? null : draft.id);
      return fn(rect);
    } finally {
      this.scene.scale.x = -1;
      this.refs.ball.visible = ballVisible;
      if (this.zoneBox) this.zoneBox.visible = zoneVisible;
      if (this.aimBar) this.aimBar.visible = aimVisible;
      for (const [id, state] of saved) {
        const view = this.refs.kids.get(id);
        if (!view) continue;
        view.root.visible = state.visible;
        view.root.position.copy(state.position);
        // Preserve the full yaw for the field and replay snapshots. A
        // quaternion round trip can put a half-turn on the other two axes.
        view.root.rotation.copy(state.rotation);
      }
    }
  }

  /**
   * ★ THE CANDIDATE IS FRAMED INTO THE LAYOUT, NOT UNDER IT. A fixed camera
   * put the kid's crown above the stage and his feet under PICK ME at
   * 1280x720 (2026-09-29 playthrough), because the DOM plates move with the
   * viewport and the camera did not. The DraftScreen marks the empty centre
   * cell (`data-stage-slot`); the camera keeps its downward look and distance,
   * the lens is solved so the kid (hair allowance included) spans 86% of that (room left for a cheer's jump)
   * cell, and a view offset slides the picture so he stands in its middle.
   */
  private frameDraftCandidate(host: HTMLElement, rect: DOMRect, id: string): void {
    const slotEl = host.parentElement?.querySelector<HTMLElement>('[data-stage-slot]');
    const slotRect = slotEl?.getBoundingClientRect();
    const slot = slotRect && slotRect.height > 20 && slotRect.width > 20 ? slotRect : rect;
    const drawnFt = kidHeightFt(this.character(id).visual) * CHARACTER_SCALE * DRAFT_HAIR_ALLOWANCE;
    // ★ ZOOM, NEVER DOLLY. The stage is the game's own park, and the
    // backstop stands a few feet behind the old 12ft eye: a camera that backed
    // off to fit a short stage filmed the backstop wall and drew an empty
    // stage while every projected point said the kid was framed. Distance is
    // fixed in front of it; the lens widens or tightens instead.
    const fovDeg = (2 * Math.atan((drawnFt * rect.height) / (2 * DRAFT_EYE_FT * slot.height * 0.86)) * 180) / Math.PI;
    this.draftCamera.fov = Math.min(70, Math.max(18, fovDeg));
    const target = new Vector3(0, drawnFt * 0.5, 0);
    this.draftCamera.position.copy(target).addScaledVector(DRAFT_LOOK, -DRAFT_EYE_FT);
    this.draftCamera.lookAt(target);
    // Sized on standing height, never on the live pose: refitting per frame
    // would zoom with every crouch and hold a walking kid still while the
    // yard slid behind him. The mark, not the kid, is what stays centred.
    const dx = slot.left + slot.width / 2 - (rect.left + rect.width / 2);
    const dy = slot.top + slot.height / 2 - (rect.top + rect.height / 2);
    this.draftCamera.setViewOffset(rect.width, rect.height, -dx, -dy, rect.width, rect.height);
    this.draftCamera.updateProjectionMatrix();
    this.draftCamera.updateMatrixWorld(true);
  }

  /**
   * ★ NO FACE OR FOOT UNDER A PLATE, AND NO KID INSIDE ANOTHER. Every
   * waiting or benched kid whose face, crown or feet would land under a DOM
   * plate (`data-stage-cover`) or off the stage is not drawn this frame, and
   * of two that overlap heavily only the nearer is. Measured, not placed: the
   * plates move with every viewport, and after Pick the Rest the benches
   * stacked into one clump of interpenetrating kids.
   */
  private clearDraftCovers(host: HTMLElement, rect: DOMRect, id: string | null): void {
    const covers = [...(host.parentElement?.querySelectorAll<HTMLElement>('[data-stage-cover]') ?? [])]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    this.scene.updateMatrixWorld(true);
    const shots: Array<{ id: string; depth: number; box: [number, number, number, number] }> = [];
    const candidate = id ? this.refs.kids.get(id) : undefined;
    const candidateBox = candidate ? this.draftShot(candidate, rect).box : null;
    this.draftHidden = [];
    for (const [kidId, view] of this.refs.kids) {
      if (kidId === id || !view.root.visible) continue;
      const shot = this.draftShot(view, rect);
      const under = (p: [number, number]) =>
        p[0] < rect.left || p[0] > rect.right || p[1] < rect.top || p[1] > rect.bottom ||
        covers.some((c) => p[0] >= c.left && p[0] <= c.right && p[1] >= c.top && p[1] <= c.bottom);
      const offStage = shot.box[0] < rect.left || shot.box[2] > rect.right;
      if (offStage || [shot.crown, shot.face, ...shot.faceSides, ...shot.feet].some(under)) {
        view.root.visible = false;
        this.draftHidden.push({ id: kidId, why: 'cover' });
        continue;
      }
      if (candidateBox && overlapShare(shot.box, candidateBox) > 0.5) {
        view.root.visible = false;
        this.draftHidden.push({ id: kidId, why: 'behind candidate' });
        continue;
      }
      shots.push({ id: kidId, depth: view.root.getWorldPosition(new Vector3()).distanceTo(this.draftCamera.position), box: shot.box });
    }
    shots.sort((a, b) => a.depth - b.depth);
    const kept: Array<[number, number, number, number]> = [];
    const wasHidden = new Set(this.draftHiddenBefore);
    for (const shot of shots) {
      // Hysteresis: a kid hidden last frame needs clear air to come back, or
      // an idle breath at the threshold would blink him in and out.
      const limit = wasHidden.has(shot.id) ? DRAFT_MAX_OVERLAP * 0.7 : DRAFT_MAX_OVERLAP;
      if (kept.some((box) => overlapShare(shot.box, box) > limit)) {
        const view = this.refs.kids.get(shot.id);
        if (view) view.root.visible = false;
        this.draftHidden.push({ id: shot.id, why: 'overlap' });
      } else kept.push(shot.box);
    }
    this.draftHiddenBefore = this.draftHidden.filter((h) => h.why === 'overlap').map((h) => h.id);
  }

  /** Why each staged kid was not drawn on the last stage pass (dev probe). */
  private draftHidden: Array<{ id: string; why: string }> = [];
  /** Who was hidden for overlap on the previous pass (hysteresis). */
  private draftHiddenBefore: string[] = [];

  /** One staged kid through the draft camera, CSS px. */
  private draftShot(view: KidView, rect: DOMRect): { crown: [number, number]; face: [number, number]; faceSides: Array<[number, number]>; feet: Array<[number, number]>; box: [number, number, number, number] } {
    const toPx = (v: Vector3): [number, number] => {
      const p = v.clone().project(this.draftCamera);
      return [rect.left + ((p.x + 1) / 2) * rect.width, rect.top + ((1 - p.y) / 2) * rect.height];
    };
    const at = (name: string) => view.bones.find((b) => b.name === name)?.getWorldPosition(new Vector3());
    const head = at('Head') ?? view.root.getWorldPosition(new Vector3());
    const top = at('HeadTop_End') ?? head;
    const feet = ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot']
      .map(at).filter((v): v is Vector3 => !!v).map(toPx);
    const pts = view.bones.map((b) => toPx(b.getWorldPosition(new Vector3())));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    // Bones sit inside the drawn body; hair, sleeves and belly stand outside
    // them. Widen the box so "overlap" means silhouettes, not skeletons.
    const pad = (Math.max(...ys) - Math.min(...ys)) * DRAFT_BODY_PAD;
    const face = toPx(head.clone().lerp(top, 0.4));
    const crown = toPx(top);
    // A face is a width, not a point: half under a card is under a card.
    const halfFace = Math.hypot(crown[0] - face[0], crown[1] - face[1]) * 0.75;
    return {
      crown,
      face,
      faceSides: [[face[0] - halfFace, face[1]], [face[0] + halfFace, face[1]]],
      feet,
      box: [Math.min(...xs) - pad, Math.min(...ys), Math.max(...xs) + pad, Math.max(...ys)],
    };
  }

  /**
   * The draft stage as the player sees it, in CSS pixels: each staged kid's
   * crown, face and feet projected through the stage camera into the host
   * rect. Dev-only; `audit:draft-stage` holds DOM panels off these points.
   */
  devDraftStage(verbose = false): {
    host: { left: number; top: number; width: number; height: number };
    kids: Array<{ id: string; role: 'candidate' | 'waiting' | 'mine' | 'cpu'; crown: [number, number]; face: [number, number]; faceSides: Array<[number, number]>; feet: Array<[number, number]>; box: [number, number, number, number] }>;
    hidden: Array<{ id: string; why: string }>;
    all?: Array<{ id: string; face: [number, number]; feet: Array<[number, number]>; crown: [number, number] }>;
  } | null {
    if (!import.meta.env.DEV) return null;
    const draft = this.draftSpotlight;
    if (!draft) return null;
    return this.withDraftStage((rect) => {
      this.scene.updateMatrixWorld(true);
      const atBench = Math.abs(draftHeroPose(draft.ageSec, draft.mode, draft.walkIn, draft.id, draft.final).xFt) >= DRAFT_BENCH_X_FT - 1e-6;
      const roleOf = (id: string) =>
        id === draft.id ? (atBench ? (draft.mode === 'cpu' ? 'cpu' as const : 'mine' as const) : 'candidate' as const)
          : draft.cast.player.includes(id) ? 'mine' as const
            : draft.cast.cpu.includes(id) ? 'cpu' as const : 'waiting' as const;
      const kids = [];
      for (const id of draft.cast.all) {
        const view = this.refs.kids.get(id);
        if (!view || !view.root.visible) continue;
        kids.push({ id, role: roleOf(id), ...this.draftShot(view, rect) });
      }
      let all;
      if (verbose) {
        all = draft.cast.all.map((id) => {
          const view = this.refs.kids.get(id);
          if (!view) return null;
          const was = view.root.visible;
          view.root.visible = true;
          const shot = this.draftShot(view, rect);
          view.root.visible = was;
          return { id, face: shot.face, feet: shot.feet, crown: shot.crown };
        }).filter((x): x is NonNullable<typeof x> => x !== null);
      }
      return { host: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, kids, hidden: [...this.draftHidden], all };
    }) ?? null;
  }

  private readonly tick = (frameMs: number): void => {
    const dt = Math.min((frameMs - this.last) / 1000, 0.1);
    this.last = frameMs;

    // Paused is FROZEN, not torn down: the park stays visible behind the
    // pause screen, but no sim time, no animation and no chrome advances —
    // and nothing accumulates, so resuming does not fast-forward.
    if (this.paused) {
      this.acc = 0;
      this.renderer.render(this.scene, this.camera, frameMs);
      requestAnimationFrame(this.tick);
      return;
    }

    this.calloutMs += dt * 1000;
    const now = this.calloutMs;
    this.callouts.tick(now);
    // A replay is playback, not time: the pump is skipped exactly as pause
    // skips it, and the game resumes on the same sim instant it left.
    if (this.replay) {
      this.acc = 0;
      this.teamMarkers.visible = false;
      this.stepReplay(dt);
      this.renderer.render(this.scene, this.camera, frameMs);
      requestAnimationFrame(this.tick);
      return;
    }

    // ★ FIXED-STEP ACCUMULATOR. The sim never sees the render delta.
    this.acc += dt;
    const step = 1 / SIM_HZ;
    while (this.acc >= step) {
      this.acc -= step;
      this.pump(step);
    }
    if (this.pendingReplay && !this.hold) {
      this.pendingReplay = false;
      if (this.startReplay()) {
        this.teamMarkers.visible = false;
        this.stepReplay(0);
        this.renderer.render(this.scene, this.camera, frameMs);
        requestAnimationFrame(this.tick);
        return;
      }
    }

    // Fireworks are chrome: stepped here, never tweened, built on demand.
    if (this.burstQueue.length > 0) {
      for (const b of this.burstQueue) b.delay -= dt;
      const due = this.burstQueue.filter((b) => b.delay <= 0);
      if (due.length > 0) {
        if (!this.fireworks) {
          this.fireworks = new Fireworks();
          this.scene.add(this.fireworks.points);
        }
        for (const b of due) this.fireworks.spawn(b.x, b.z, b.h, b.color);
        this.burstQueue = this.burstQueue.filter((b) => b.delay > 0);
      }
    }
    this.fireworks?.update(dt);
    this.impactBurst?.update(dt);
    this.surfaceBurst?.update(dt);

    if (this.frame) {
      for (const fn of this.frameTap) fn(this.frame);
      const painted = this.painted();
      const holdElapsedSec = this.hold ? this.hold.total - this.hold.sec : undefined;
      // A cut can move hundreds of feet between paints. Size the ball and
      // characters through the same lens that will draw this frame.
      this.driveCamera(painted, dt, holdElapsedSec);
      if (this.impactPunch > 0) {
        const punch = this.impactPunch;
        this.impactPunch = Math.max(0, punch - dt * 3.4);
        // A brief lens punch, never a sim slowdown. The contact frame remains
        // the physical instant and the following camera still tracks the real ball.
        if (!this.liveControl) this.camera.fov *= 1 - punch * 0.035;
        this.camera.updateProjectionMatrix();
      }
      this.applyPresence(painted.phase === 'live', painted);
      applyFrame(this.refs, painted, this.throwChoiceTicks > 0 ? 0 : dt, this.pitchElapsed, this.draftProtected, {
        readability: this.screenCue === null,
        fieldingFocus: this.liveControl === 'field',
        battingView: this.cue?.preset === 'BATTING',
        batAimHeightFt: this.humanBats ? this.inputs.swing?.aimHeightFt ?? this.aimHeightFt : undefined,
        holdElapsedSec,
        stealRun: this.stealRunView(),
        pickoffThrow: this.pickoffThrowView(),
        cameraAt: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
        ballProjection: { verticalFovDeg: this.camera.fov, viewportHeightPx: this.canvas.clientHeight },
      });
      this.paintBlindBall();
      this.updateDraftPresentation(dt);
      this.animateCpuSwing();
      this.paintPlateCues();
      // Carry the same team shapes from the plate into the wide shot.
      const wideMarkers = painted.phase === 'live' || !!this.pickoffRun || !!this.stealRun;
      this.teamMarkers.visible = !this.screenCue && (wideMarkers || painted.phase === 'pitch' || painted.phase === 'windup');
      if (this.teamMarkers.visible) this.teamMarkers.paint(this.refs.kids, this.playingColors, painted, wideMarkers);
      // Use the far bag as the common projection so all four rings have
      // the same field-space radius as throw and runner input this frame.
      if (this.liveControl) {
        const eye = this.camera.position;
        this.bagRadius = bagTargetFeet(Math.hypot(eye.x, eye.y, eye.z - SECOND.z), eye.y, {
          verticalFovDeg: this.camera.fov, viewportHeightPx: this.canvas.clientHeight,
        });
        for (const ring of this.baseTargets) ring.scale.setScalar(this.bagRadius / BAG_TAP_FT);
      }
      // The tape records what was just DRAWN — after the frame, the directors
      // and the camera input — one snapshot per distinct sim tick.
      if (painted.phase === 'live' && painted.play) {
        const snap = snapshotScene(this.refs, painted, holdElapsedSec);
        const last = this.tape[this.tape.length - 1];
        if (snap && (!last || snap.t > last.t)) {
          this.tape.push(snap);
          if (this.tape.length > REPLAY.MAX_FRAMES) this.tape.shift();
        }
      }
      this.paintHud(this.frame);
    }
    this.renderer.render(this.scene, this.camera, frameMs);
    this.renderDraftPresentation();
    requestAnimationFrame(this.tick);
  };

  /** One sim step of real time. */
  private pump(step: number): void {
    const net = this.net;
    const guest = net?.role === 'guest' ? net : null;
    // The guest's verbs leave as they are made, not when the next frame is
    // pulled: the host may be waiting on exactly this tap to send that frame.
    guest?.flush(this.inputs, performance.now());
    if (!this.frame) {
      // A guest's game begins when the host's first frame lands.
      if (guest) this.advance();
      return;
    }
    // Belt to `tick`'s braces: no sim step is ever taken under a replay.
    if (this.replay) return;
    if (this.crossingSec > 0) this.crossingSec -= step;
    if (this.stealRun) this.advanceStealRun(step);
    // The next windup can immediately follow a stolen base mid-count.
    // The field camera cannot aim a pitch. Give both players the full clock.
    if (this.stealRun && (this.frame.phase === 'windup' || this.frame.phase === 'between')) return;
    if (this.hold) {
      // The finished play stays on screen; the between beat has not started.
      this.hold.sec -= step;
      if (this.hold.sec <= 0) {
        this.hold = null;
        // On the final out keep the field through the call, then go straight
        // to the scorecard. A fresh plate shot implies another at-bat.
        if (gameDecided(this.frame, this.regulation) && !guest) {
          this.advance();
          return;
        }
        this.showOnly(this.frame);
        if (this.pendingReaction) {
          const { id, won } = this.pendingReaction;
          this.pendingReaction = null;
          this.refs.directors.get(id)?.playReaction(won, { restart: true });
        }
      }
      return;
    }
    if (this.frame.phase === 'between') {
      this.wait -= step;
      // A guest that has fallen a whole beat behind stops waiting out its own:
      // the host is already past it.
      if (guest && (guest.game?.pending ?? 0) > 1) this.wait = 0;
      if (this.wait <= 0) this.advance();
      return;
    }
    if (this.frame.phase === 'windup') {
      if (this.wait > 0) {
        this.wait -= step;
        return;
      }
      // A throw over in the air: play it out before the clock or a pitch.
      if (this.pickoffRun) {
        this.advancePickoffRun(step);
        return;
      }
      // Give the solo pitcher the full clock after the previous call.
      // A player can still pitch immediately. Online clocks stay in sync.
      if (this.reviewingCall && !this.inputs.pitch) return;
      this.windupElapsed += step;
      // A person gets until the pitch clock to choose. Once chosen (or timed
      // out), the complete visible delivery reaches RELEASE before the sim is
      // advanced, so the ball cannot leave a stationary pitcher's hand.
      if (!this.deliveryStarted) {
        const remoteMound = this.remoteIs('field');
        if (guest) {
          // A frame waiting before any delivery is a throw over's windup.
          if (guest.game?.hasNext()) return this.advance();
          // The host's kid is choosing: his delivery cue starts ours.
          if (remoteMound) return;
        } else if (net && remoteMound && net.remote.pickoff && !this.pickoffRun && this.frame.pickoffsLeft > 0) {
          // The guest threw over instead of pitching. Checked against the
          // frame here as the guest's own `throwOver` checks it there: with no
          // throw left the sim would read this advance as "pitch", and throw
          // one nobody chose.
          return this.advance();
        }
        const waiting = net?.role === 'host' && remoteMound
          ? !net.remote.pitch && net.remoteDone !== 'windup'
          : this.onTheMound && !this.inputs.pitch;
        // The guest's own clock runs out first and says so; the grace is for
        // a message that never comes.
        const grace = net?.role === 'host' && remoteMound ? NET_GRACE_SEC : 0;
        const timedOut = this.windupElapsed >= PITCH_CLOCK_SEC + grace;
        if (waiting && !timedOut) return;
        if (waiting && this.onTheMound) {
          // Commit the last visible selection through the normal delivery
          // path. In particular the guest must send this plan before 'wd'.
          this.autoPitch = true;
          this.deliverChoice();
          guest?.flush(this.inputs, performance.now());
          guest?.windowDone('windup');
        } else this.beginPitchDelivery();
      }
      this.deliveryElapsed += step;
      if (this.deliveryElapsed >= PITCH_DELIVERY_RELEASE_SEC) this.advance();
      return;
    }
    if (this.frame.phase === 'pitch') {
      this.pitchElapsed += step;
      // Once the local batter has committed there is no late input left.
      // Keep the full window for takes, steals and online play.
      const committed = !net && !this.frame.steal && this.batting && !!this.inputs.swing;
      const closed = committed
        ? this.pitchElapsed >= this.frame.pitch!.travelSec
        : this.pitchElapsed >= this.frame.pitch!.travelSec + SWING_TAIL_SEC;
      if (!closed) return;
      // Our window has closed. The guest says so (its swing, if any, already
      // went); the host, if the other kid had a verb on this pitch — the bat,
      // or the throw down on a steal — waits for that word before judging it.
      guest?.windowDone('pitch');
      if (net?.role === 'host' && (this.remoteIs('bat') || (this.remoteIs('field') && this.frame.steal))) {
        const answered = net.remoteDone === 'pitch' || (this.remoteIs('bat') && !!net.remote.swing);
        const graceEnds = this.frame.pitch!.travelSec + SWING_TAIL_SEC + NET_GRACE_SEC;
        if (!answered && this.pitchElapsed < graceEnds) return;
      }
      this.advance();
      return;
    }
    // Keep the ball in the glove until a tap or timeout. Consume each
    // waiting tick here so there is no catch-up burst when play resumes.
    if (this.throwChoiceTicks > 0 && !this.inputs.throwTo) {
      this.throwChoiceTicks--;
      return;
    }
    // Live: one frame of the generator IS one sim tick, so pulling advances it.
    // A guest pulls what has arrived — twice a step when it has fallen behind,
    // so a burst after a hiccup is caught up rather than carried.
    this.advance();
    if (guest && this.frame?.phase === 'live' && (guest.game?.pending ?? 0) > 6) this.advance();
  }

  /** The online game is over or abandoned: this view is nobody's seat again. */
  leaveOnline(): void {
    // A guest's game was the host's, and the host is gone: there is nothing
    // left to pump. The last frame stays painted until the app starts a game.
    if (this.net?.role === 'guest') this.game = null;
    this.net = null;
  }

  /** Told when a replay starts and ends — the sound facade plays its pop. */
  onReplay(fn: (kind: 'start' | 'end') => void): void {
    this.onReplayCb = fn;
  }

  /** Read by the presentation smoke: is a replay on, is one pending. */
  get replaying(): boolean {
    return this.replay !== null;
  }

  private replayWanted(): boolean {
    if (this.replayMode === 'off' || this.tape.length < REPLAY.MIN_FRAMES) return false;
    // A replay stops the pump, and online the two pumps must stay in step: one
    // kid skipping it would leave the other watching a game that has moved on.
    // v1 switches its replay off in net play for the same reason.
    if (this.net) return false;
    if (this.replayMode === 'force') return true;
    return !this.instrumented && isReplayWorthy(this.highlights);
  }

  /**
   * Hand the tape to playback and raise the chrome. The letterbox bars and
   * the badge are plain DOM under `#hud`, inert to the pointer like every
   * other non-`.interactive` child, so the skip tap falls to the canvas.
   */
  private startReplay(): boolean {
    if (this.replay || this.tape.length < REPLAY.MIN_FRAMES) return false;
    this.replay = { frames: this.tape, t: 0, idx: 0 };
    this.tape = [];
    this.cue = null;
    document.body.classList.add('replay');
    const hud = document.getElementById('hud');
    if (hud) {
      for (const side of ['top', 'bottom'] as const) {
        const bar = document.createElement('div');
        bar.className = `replay-bar replay-bar--${side}`;
        hud.appendChild(bar);
        this.replayChrome.push(bar);
      }
      const badge = document.createElement('div');
      badge.className = 'replay-badge';
      badge.setAttribute('role', 'status');
      const label = document.createElement('span');
      label.className = 'replay-badge__label';
      label.textContent = '📼 INSTANT REPLAY';
      const hint = document.createElement('span');
      hint.className = 'replay-badge__hint';
      hint.textContent = 'TAP TO SKIP';
      badge.append(label, hint);
      hud.appendChild(badge);
      this.replayChrome.push(badge);
    }
    this.onReplayCb?.('start');
    return true;
  }

  /**
   * One drawn frame of playback. The playback clock runs at `REPLAY.SPEED`
   * of real time; the frame is the interpolation of the two recorded ticks
   * around it, re-applied through the bridge with each kid's clip seeked to
   * its recorded time; the camera is the same policy over the recorded input,
   * cut on the first frame and blended after.
   */
  private stepReplay(dt: number): void {
    const rp = this.replay;
    if (!rp) return;
    rp.t += dt * REPLAY.SPEED;
    const t0 = rp.frames[0].t;
    while (rp.idx + 1 < rp.frames.length && rp.frames[rp.idx + 1].t - t0 <= rp.t) rp.idx++;
    const a = rp.frames[rp.idx];
    const b = rp.frames[Math.min(rp.idx + 1, rp.frames.length - 1)];
    const span = b.t - a.t;
    const k = span > 0 ? (rp.t - (a.t - t0)) / span : 1;
    const snap = lerpSnapshot(a, b, k);
    if (this.frame) this.applyPresence(true, this.frame);
    applySnapshot(this.refs, snap, {
      seekClips: true,
      cameraAt: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      ballProjection: { verticalFovDeg: this.camera.fov, viewportHeightPx: this.canvas.clientHeight },
    });
    this.applyCue(replayCamera(snap, this.cue ?? undefined), dt);
    if (this.frame) this.paintHud(this.frame);
    if (rp.idx >= rp.frames.length - 1) this.endReplay();
  }

  /** Drop the chrome and hand the scene back to the sim's frame; the cleared
   * cue makes the next between frame a clean cut to the plate. */
  private endReplay(): void {
    if (!this.replay) return;
    this.replay = null;
    document.body.classList.remove('replay');
    for (const el of this.replayChrome) el.remove();
    this.replayChrome = [];
    this.cue = null;
    if (this.frame) this.showOnly(this.painted());
    this.onReplayCb?.('end');
  }

  /**
   * ★ THE CAMERA POLICY'S FIRST CALLER. `chooseCamera` has been complete,
   * tested and invoked by nothing since it was written. The hard cut is
   * honoured as it specifies — instant, no blend across contact.
   */
  /**
   * A SCREEN's camera, overriding the play policy while one is up.
   *
   * BB2026's menus are 3D scenes; ours are DOM over the live park, and this
   * is the "camera cue per screen" half of that equivalence — the draft looks
   * down the whole diamond, the team picker frames the defence whose jerseys
   * the swatches recolour, the result settles low behind the plate. Null
   * hands the camera back to `chooseCamera`. Eased through the same damp as
   * every other move, so showing a screen PANS rather than teleports.
   */
  private screenCue: CameraPreset | null = null;

  setScreenCue(preset: CameraPreset | null): void {
    this.screenCue = preset;
  }

  private driveCamera(frame: LiveFrame, dt: number, holdElapsedSec?: number): void {
    if (this.screenCue) {
      const rig = RIGS[this.screenCue];
      const wantEye = new Vector3(rig.eye[0], rig.eye[1], rig.eye[2]);
      const wantTgt = new Vector3(rig.target[0], rig.target[1], rig.target[2]);
      for (const ax of ['x', 'y', 'z'] as const) {
        [this.eye[ax], this.eyeVel[ax]] = damp(this.eye[ax], wantEye[ax], this.eyeVel[ax], dt);
        [this.target[ax], this.targetVel[ax]] = damp(this.target[ax], wantTgt[ax], this.targetVel[ax], dt);
      }
      this.camera.fov = rig.fov;
      this.camera.position.copy(this.eye);
      this.camera.lookAt(this.target);
      this.camera.updateProjectionMatrix();
      // The play cue is dropped so leaving the screen re-cuts cleanly.
      this.cue = null;
      return;
    }
    if (frame.phase === 'live' && frame.play && !frame.play.homeRun &&
        (this.liveControl || this.hold && this.controlMode !== 'watch')) {
      this.applyCue(controlCamera(this.contactTrace ?? frame.play.trace, SECOND.z, this.camera.aspect, frame.play.fielders), dt);
      return;
    }
    const input = cameraInputFor(frame, holdElapsedSec, this.stealCam(frame));
    input.humanBats = this.humanBats;
    this.applyCue(chooseCamera(input, this.cue ?? undefined, this.camera.aspect), dt);
  }

  /** The steal cam's subject when the view wants it: the runner's spot and his bag. */
  private stealCam(frame: LiveFrame): CameraInput['steal'] {
    const run = this.stealRunView();
    if (!run || frame.phase === 'live') return undefined;
    // The pitch itself stays on the plate while the person bats: his tap needs the ball.
    if (frame.phase === 'pitch' && this.humanBats) return undefined;
    const a = basePos(run.from);
    const b = basePos(run.to);
    return { runner: [a.x + (b.x - a.x) * run.frac, a.z + (b.z - a.z) * run.frac], bag: [b.x, b.z] };
  }

  /** Move the camera toward a cue: a cut lands it, a blend damps it. */
  private applyCue(next: CameraCue, dt: number): void {
    const cut = next.transition === 'cut' || !this.cue;
    this.cue = next;
    const rig = RIGS[next.preset];
    const wantEye = new Vector3(rig.eye[0], rig.eye[1], rig.eye[2]);
    // Sim → world: the policy's focus is sim-space (it tracks ball and
    // runners), and the scene mirror means the drawn ball sits at −x. The
    // rig eyes stay as authored — they are already visual-space.
    const wantTgt = new Vector3(-next.focus[0], next.focus[1], next.focus[2]);
    if (cut) {
      this.eye.copy(wantEye);
      this.target.copy(wantTgt);
      this.eyeVel.set(0, 0, 0);
      this.targetVel.set(0, 0, 0);
    } else {
      for (const ax of ['x', 'y', 'z'] as const) {
        [this.eye[ax], this.eyeVel[ax]] = damp(this.eye[ax], wantEye[ax], this.eyeVel[ax], dt);
        [this.target[ax], this.targetVel[ax]] = damp(
          this.target[ax],
          wantTgt[ax],
          this.targetVel[ax],
          dt
        );
      }
    }
    this.camera.fov = next.fov ?? rig.fov;
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
  }

  private readonly onResize = (): void => {
    this.renderer.resize();
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  };

  /**
   * The scoreboard and the pitch picker, as DOM under `#hud`.
   *
   * ★ THEY INHERIT THE ONE CSS RULE. `#hud` is `pointer-events: none` and only
   * `.interactive` children opt back in, which is what makes every non-HUD tap
   * fall through to the canvas BY CONSTRUCTION. v1's equivalent gotcha ("a
   * scene-level pointerdown swings on ANY tap, so corner buttons must
   * stopPropagation") simply cannot happen here.
   *
   * ★ THE PITCH CARDS ARE TAPPABLE, which reverses an earlier deliberate call
   * ("the picker is a READOUT of the number keys, not a menu"). What changed:
   * a touch player had NO way to choose a pitch at all — the number keys were
   * the only input, so every phone game was all fastballs. The old rationale
   * (four live targets over the field during a steer beat) is answered by
   * placement and timing rather than by keeping the cards dead: they sit at
   * the right EDGE, and only during `windup`, the one beat with nothing to
   * steer. The verb is still CHOOSING — `sim.humanPitch` is unchanged.
   */
  private mountHud(): void {
    const hud = document.getElementById('hud');
    if (!hud) return;
    // Pointer presses are immediate. Keyboard and assistive clicks have
    // zero detail and no pointerdown, so route only those through click.
    const bind = (button: HTMLButtonElement, action: () => void) => {
      const run = () => {
        if (!this.paused && !this.replay && !document.body.classList.contains('screen-open')) action();
      };
      button.addEventListener('pointerdown', (e) => {
        if (e.isPrimary && e.button === 0) run();
      });
      button.addEventListener('click', (e) => {
        if (e.detail === 0) run();
      });
    };
    // The pause, top-left — the mute's mirror, and the one exit a five-year-old
    // has from a game going badly (re-audit #4: no in-game pause/quit existed).
    const pause = document.createElement('button');
    pause.type = 'button';
    pause.className = 'btn interactive btn--pause';
    pause.textContent = '⏸';
    pause.setAttribute('aria-label', 'pause the game');
    pause.hidden = !this.pauseRequest;
    pause.addEventListener('click', () => this.pauseRequest?.());
    this.pauseBtn = pause;
    hud.appendChild(pause);
    hud.appendChild(this.board.root);
    hud.appendChild(this.matchup.root);
    hud.appendChild(this.inningBreak.root);
    this.controlHintEl = document.createElement('div');
    this.controlHintEl.className = 'control-hint';
    this.controlHintEl.hidden = true;
    hud.appendChild(this.controlHintEl);
    this.fieldGuidance = new FieldGuidance(hud, choice => this.fieldAction(choice));
    this.pickerEl = document.createElement('div');
    this.pickerEl.className = 'pitch-picker';
    // Keep the pitch grid independent of the throw-over action, even on
    // arms with a one- or three-pitch menu and on short landscape screens.
    const choices = document.createElement('div');
    choices.className = 'pitch-picker__choices';
    this.pickerEl.appendChild(choices);
    const pitchCard = (kind: PitchKind, key: number): HTMLButtonElement => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'pitch-card interactive';
      card.dataset.kind = kind;
      const art = PITCH_CARDS[kind];
      card.innerHTML =
        `<span class="pitch-card__icon">${art.icon}</span>` +
        `<span class="pitch-card__name">${art.label}</span>` +
        `<kbd class="pitch-card__key">${key}</kbd>`;
      return card;
    };
    KINDS.forEach((kind, i) => {
      const card = pitchCard(kind, i + 1);
      bind(card, () => {
        this.selectBasePitch(kind);
      });
      this.baseCards.set(kind, card);
      choices.appendChild(card);
    });
    // The special cards (`features.specialPitches`): the same card, built
    // once and kept hidden until the flag is read off the URL at `newGame`;
    // `paintHud` shows them with the flag on and marks each affordable or
    // broke off the sim's own `canSpend`. Same `.interactive` floor as the
    // four above, so `hitrect.lint` sees one card construction.
    for (const kind of SPECIAL_KINDS) {
      const card = pitchCard(kind, specialKey(kind));
      card.classList.add('pitch-card--special');
      card.hidden = true;
      bind(card, () => this.pickSpecial(kind));
      this.specialCards.set(kind, card);
      choices.appendChild(card);
    }
    // PICK OFF is a card ON THE PICKER, as v1's pad is on its pitch menu: the
    // picker and the edge chips share the right column, so a chip there would
    // sit under an open picker (the layout audit caught exactly that). The
    // card is the fifth (or eighth) choice the mound has, shown only while the
    // sim says there is somebody to throw at (`pickoffsLeft`).
    this.pickoffEl = document.createElement('button');
    this.pickoffEl.type = 'button';
    this.pickoffEl.className = 'pitch-card pitch-card--pickoff interactive';
    this.pickoffEl.innerHTML =
      '<span class="pitch-card__icon">👀</span>' +
      '<span class="pitch-card__name">THROW</span>' +
      '<kbd class="pitch-card__key">P</kbd>';
    this.pickoffEl.title = 'Throw to the base before the runner gets back';
    this.pickoffEl.setAttribute('aria-label', 'Pick off · ' + this.pickoffEl.title);
    this.pickoffEl.hidden = true;
    bind(this.pickoffEl, () => this.throwOver());
    this.pickerEl.appendChild(this.pickoffEl);
    hud.appendChild(this.pickerEl);
    // The spend tray (`features.juice`): the picker's mirror on the left
    // edge, built once like everything here and shown by `paintHud` only on
    // the beats before a windup when the person's meter can buy something.
    this.trayEl = document.createElement('div');
    this.trayEl.className = 'spend-tray';
    for (const kind of SPEND_KINDS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'spend-chip interactive';
      chip.dataset.spend = kind;
      const art = SPEND_CARDS[kind];
      chip.innerHTML =
        `<span class="spend-chip__icon">${art.icon}</span>` +
        `<span class="spend-chip__name">${art.label}</span>` +
        `<kbd class="spend-chip__key">${art.key}</kbd>`;
      chip.hidden = true;
      bind(chip, () => this.proposeSpend(kind));
      this.trayChips.set(kind, chip);
      this.trayEl.appendChild(chip);
    }
    hud.appendChild(this.trayEl);
    // BUNT: a sticker chip on the right edge, the side the pitch picker uses
    // when the person pitches — the two never show at once.
    this.buntEl = document.createElement('button');
    this.buntEl.type = 'button';
    this.buntEl.className = 'spend-chip bunt-chip interactive';
    this.buntEl.innerHTML =
      '<span class="spend-chip__icon">🤏</span>' +
      '<span class="spend-chip__name">BUNT</span>' +
      '<kbd class="spend-chip__key">B</kbd>';
    this.buntEl.setAttribute('aria-label', 'Bunt');
    this.buntEl.hidden = true;
    bind(this.buntEl, () => this.toggleBunt());
    // STEAL above BUNT, THROW! below: one column on the right edge, so the
    // stickers that can show together (pass and play shows a batter's and a
    // fielder's at once) stack rather than share a box.
    this.edgeChipsEl = document.createElement('div');
    this.edgeChipsEl.className = 'edge-chips';
    this.stealEl = document.createElement('button');
    this.stealEl.type = 'button';
    this.stealEl.className = 'spend-chip steal-chip interactive';
    this.stealEl.innerHTML =
      '<span class="spend-chip__icon">💨</span>' +
      '<span class="spend-chip__name">STEAL</span>' +
      '<kbd class="spend-chip__key">S</kbd>';
    this.stealEl.setAttribute('aria-label', 'Steal a base');
    this.stealEl.hidden = true;
    bind(this.stealEl, () => this.toggleSteal());
    this.throwEl = document.createElement('button');
    this.throwEl.type = 'button';
    this.throwEl.className = 'spend-chip throw-chip interactive';
    this.throwEl.innerHTML =
      '<span class="spend-chip__icon">🚨</span>' +
      '<span class="spend-chip__name">THROW!</span>' +
      '<kbd class="spend-chip__key">T</kbd>';
    this.throwEl.setAttribute('aria-label', 'Throw to the base');
    this.throwEl.hidden = true;
    bind(this.throwEl, () => this.throwDown());
    this.edgeChipsEl.append(this.stealEl, this.buntEl, this.throwEl);
    hud.appendChild(this.edgeChipsEl);
    // SHIFT (`features.shifts`): one chip that cycles NORMAL → PULL → OPPO,
    // riding in the spend tray's column so the left edge stays one stack.
    this.shiftEl = document.createElement('button');
    this.shiftEl.type = 'button';
    this.shiftEl.className = 'spend-chip shift-chip interactive';
    this.shiftEl.hidden = true;
    bind(this.shiftEl, () => this.cycleShift());
    this.trayEl.appendChild(this.shiftEl);
  }

  private paintHud(frame: LiveFrame): void {
    const final = gameDecided(frame, this.regulation);
    const controls = controlsAt(this.controlMode, frame.half);
    const choiceSeconds = Math.ceil(this.throwChoiceTicks / SIM_HZ);
    const steering = controls.field && frame.play ? steeringTarget(frame.play, this.inputs.pointer) : null;
    const pitch = frame.phase === 'pitch' && this.refs.ball.visible && this.refs.pitchMarker?.visible && !this.blind;
    if ((pitch || (this.liveControl && frame.play)) && !this.screenCue && !this.replay) {
      const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
      this.camera.updateMatrixWorld();
      const project = (p: Vec2, y = 0) => {
        const v = new Vector3(-p.x, y, p.z).project(this.camera);
        return { x: (1 + v.x) * width / 2, y: (1 - v.y) * height / 2 };
      };
      const ball = project(this.refs.ball.position, this.refs.ball.position.y);
      if (pitch) this.fieldGuidance?.paintPitch(ball, width, height);
      else if (frame.play) {
        const active = fieldFocus(frame.play);
        const name = active && controls.field ? this.character(active.charId).name.split(' ')[0] : null;
        this.fieldGuidance?.paint(frame.play, project, ball, width, height, name,
          throwDestination(frame.play, this.earlyThrow ?? this.inputs.throwTo?.base), steering, choiceSeconds);
      }
    } else this.fieldGuidance?.hide();
    if (this.controlHintEl) {
      let hint = controlHint(
        this.controlMode,
        frame.half,
        frame.phase === 'windup' && this.deliveryStarted && controls.pitch ? 'between' : frame.phase,
        frame.phase === 'pitch' && frame.steal !== null ? this.character(frame.steal.runnerId).name : false,
        this.inputs.throwDown !== undefined,
        controls.bat && this.storiesOn && !!frame.batterId && ballSeenFrac(this.character(frame.batterId)) < 1
      );
      if (final) {
        hint = '🏁 GAME OVER';
      } else if (this.pickoffRun || (frame.phase === 'windup' && this.stealRun)) {
        hint = '';
      } else if (frame.phase === 'between' && this.wrongBaseCall) {
        hint = this.wrongBaseCall;
      } else if (controls.bat && this.inputs.steal && (frame.phase === 'windup' || frame.phase === 'between')) {
        hint = stealHint(frame.bases);
      } else if (frame.phase === 'between' && controls.pitch && this.crossingTrail.visible) {
        hint = '🟥 YOUR AIM · ◯ WHERE IT CROSSED';
      } else if (this.autoPitch && controls.pitch && this.controlMode !== 'versus' &&
                 (frame.phase === 'windup' && this.deliveryStarted || frame.phase === 'pitch' && !frame.steal)) {
        hint = '⏱ TIME’S UP · AUTO PITCH';
      } else if (this.onTheMound && !this.deliveryStarted) {
        const left = Math.max(1, Math.ceil(PITCH_CLOCK_SEC - this.windupElapsed));
        if (this.crossingTrail.visible) hint = '🟥 YOUR AIM · ◯ WHERE IT CROSSED';
        else if (this.spreadGuide.visible && this.controlMode !== 'versus') {
          hint = pitchAimHint(this.spreadGuide.position, this.spreadGuide.scale.x, this.zoneBox?.scale.x ?? 1,
            -this.breakTarget.position.x);
        }
        if (this.lockedPitch) {
          const cost = JUICE.COSTS[this.lockedPitch];
          const action = this.lockedPitch === 'crazy' ? 'SIDE SPIN' : this.lockedPitch === 'fireball' ? 'EXTRA FAST' : 'FLOATS';
          hint = frame.juice ? `🔒 ${action} · NEED ${cost} JUICE · HAVE ${frame.juice[this.humanSide]}` : '🔒 NEED JUICE MODE';
        }
        if (!this.lockedPitch && left <= 3 && this.controlMode !== 'versus') hint = `👆 TAP NOW · AUTO PITCH IN ${left}`;
        else if (!this.reviewingCall) hint += ` · ⏱ ${left}`;
      } else if (frame.phase === 'live' && frame.play) {
        const runner = frame.play.runners.find(r => r.queued && !r.done);
        const route = controls.field ? fieldRouteHint(manualRoute(frame.play), frame.play.queuedThrow, this.safeAt) : '';
        if (!showRunningTargets(frame.play)) {
          hint = frame.play.phase === 'live' && !frame.play.homeRun && !frame.play.foul && (controls.run || controls.field)
            ? '👀 WATCH THE FOUL LINE' : '';
        } else if (frame.play.trace.leftPark) hint = '';
        else if (controls.field && frame.play.throw) hint = flightHint(frame.play.throw);
        else if (choiceSeconds > 0) hint = `🧤 TAP A BASE · AUTO IN ${choiceSeconds}`;
        else if (controls.field && this.earlyThrow) hint = throwHint(this.earlyThrow, true);
        else if (controls.field && this.inputs.pointer && frame.play.heldBy === null) {
          hint = frame.play.drag?.expired ? '🧤 AUTO CHASE · LIFT THEN DRAG'
            : steering ? '🧤 STEERING · LIFT FOR AUTO CHASE' : '🧤 AUTO CHASE · MOVE TO STEER';
        } else if (controls.run && runner) hint = queuedRunHint(runner.to);
        else if (controls.run) hint = flyRunHint(frame.play) || extraBaseHint(frame.play) || hint;
        else if (route) hint = route;
        else if (controls.field && frame.play.queuedThrow) hint = throwHint(frame.play.queuedThrow);
        else if (controls.field && frame.play.heldBy !== null) hint = '🧤 TAP A BASE TO AIM';
      } else if (frame.phase === 'windup' || frame.phase === 'pitch') {
        if (this.waitsForWalk && !(controls.field && frame.steal)) {
          hint = '🚶 WINNIE WAITS · 4 BALLS → 1ST';
        } else if (this.inputs.swing) {
          hint = '';
        } else if (this.buntArmed && controls.bat && !controls.pitch && frame.phase === 'windup') {
          hint = this.buntForced ? '🤏 RAFI ALWAYS BUNTS' : '🤏 BUNT ON · TAP BUNT TO CANCEL';
        } else if (this.guideBat) {
          hint = this.outsidePitch ? '✋ BALL · LET IT GO'
            : this.timingRingOn ? '🏏 AIM AT ARROWS · TAP AS RING CLOSES' : '🏏 MATCH ARROWS · TAP AS BALL ARRIVES';
        } else if (controls.bat && this.foulStreak >= 2 && !controls.pitch) {
          hint = '↕ MOVE THE BAT TO THE BALL';
        } else if (this.batting && this.timingRingOn && !this.blind && !controls.field) {
          hint = '🏏 TAP AS THE RING CLOSES';
        }
      }
      this.controlHintEl.classList.toggle('steal-alert',
        controls.field && frame.phase === 'pitch' && !!frame.steal && this.inputs.throwDown === undefined);
      if (this.controlHintEl.textContent !== hint) this.controlHintEl.textContent = hint;
      this.controlHintEl.hidden = !hint;
      if (hint !== this.lastHint) {
        this.lastHint = hint;
        for (const fn of this.hintTap) fn(hint);
      }
    }
    // A stolen base or an out must not appear on the board before the call.
    if (!this.stealRun?.pending) this.board.update(
      scoreboardModel(
        frame,
        this.teamNames,
        (id) => this.character(id).name,
        // Pass and play has two people; "YOU BAT" would be wrong for one of them.
        final || this.controlMode === 'versus' ? null : controls.bat ? 'bat' : controls.pitch ? 'pitch' : null
      )
    );
    this.inningBreak.update(frame, this.callouts.visible || !!this.stealRun);
    this.matchup.update(
      frame.batterId,
      frame.pitcherId,
      this.matchupTally.lines(frame.batterId, frame.pitcherId),
      // The pitch can cross behind the left portrait on its way to the plate.
      !this.hold && frame.phase !== 'live' && frame.phase !== 'pitch' && frame.outs < 3 && !final,
      // The chips wear each kid's TEAM kit — the same index their model's
      // accents are dressed with — never the roster street colour.
      {
        batter: this.teamUniforms.get(frame.batterId),
        pitcher: this.teamUniforms.get(frame.pitcherId),
      },
      // The sweat pip: null is the feature off, and the threshold is the
      // sim's (`stamina.ts`), never restated here.
      frame.stamina !== null && isTired({ stamina: frame.stamina })
    );
    if (this.shiftEl) {
      const beat = frame.phase === 'windup' || frame.phase === 'between';
      const show = this.featureFlags.shifts && controls.field && beat && frame.shift !== null;
      this.shiftEl.hidden = !show;
      if (show) {
        const art = { normal: ['⬆️', 'NORMAL'], pull: ['⬅️', 'PULL'], oppo: ['➡️', 'OPPO'] }[frame.shift ?? 'normal'];
        const html = `<span class="spend-chip__icon">${art[0]}</span><span class="spend-chip__name">SHIFT ${art[1]}</span>`;
        if (this.shiftEl.innerHTML !== html) this.shiftEl.innerHTML = html;
      }
    }
    if (this.buntEl) {
      const beat = frame.phase === 'windup' || (frame.phase === 'pitch' && !this.inputs.swing);
      this.buntEl.hidden = !(controls.bat && !this.waitsForWalk && beat && frame.outs < 3);
      this.buntEl.disabled = this.buntForced;
      this.buntEl.classList.toggle('is-picked', this.buntArmed);
      this.buntEl.setAttribute('aria-pressed', String(this.buntArmed));
    }
    if (this.stealEl) {
      const beat = frame.phase === 'windup' || frame.phase === 'between';
      const going = frame.phase === 'pitch' && !controls.field ? frame.steal : null;
      const armed = this.inputs.steal === true || !!going;
      this.stealEl.hidden = !!this.hold || !(controls.bat && frame.outs < 3 && (going || beat && stealTarget(frame.bases)));
      this.stealEl.disabled = !!going;
      this.stealEl.classList.toggle('is-picked', armed);
      this.stealEl.setAttribute('aria-pressed', String(armed));
      const name = this.stealEl.querySelector('.spend-chip__name')!;
      const label = going ? (going.to === 2 ? '→ 2ND' : '→ 3RD') : armed ? 'STEAL ✓' : 'STEAL';
      if (name.textContent !== label) name.textContent = label;
    }
    if (this.throwEl) {
      const going = frame.phase === 'pitch' && frame.steal !== null;
      this.throwEl.hidden = !(controls.field && going);
      const queued = this.inputs.throwDown !== undefined;
      if (this.throwEl.classList.contains('is-picked') !== queued) {
        this.throwEl.classList.toggle('is-picked', queued);
        this.throwEl.querySelector('.spend-chip__icon')!.textContent = queued ? '✅' : '🚨';
        this.throwEl.querySelector('.spend-chip__name')!.textContent = queued ? 'READY!' : 'THROW!';
        this.throwEl.setAttribute('aria-label', queued ? 'Throw ready' : 'Throw to the base');
      }
    }
    // The tray: open when the person could buy something for the coming
    // pitch, each chip shown only while affordable, and read as armed once
    // the sim's own event said the meter paid for it.
    if (this.trayEl) {
      const affordable = this.affordableSpends();
      const open =
        affordable.length > 0 ||
        (frame.juice !== null && this.armedSpends.size > 0 && frame.phase !== 'live') ||
        (this.shiftEl !== null && !this.shiftEl.hidden);
      this.trayEl.classList.toggle('is-open', open);
      for (const [kind, chip] of this.trayChips) {
        const armed = this.armedSpends.has(kind);
        chip.hidden = !(affordable.includes(kind) || armed);
        chip.classList.toggle('is-armed', armed);
        chip.classList.toggle('is-picked', this.inputs.spend === kind);
      }
    }
    // ★ THE PICKER IS SHOWN, NOT HIDDEN BEHIND A KEYBINDING NOBODY KNOWS.
    if (!this.pickerEl) return;
    this.pickerEl.classList.toggle('is-open', this.onTheMound && !this.deliveryStarted && !this.pickoffRun);
    // The specials: on the picker only with the flag on; each card broke or
    // not by the sim's own `canSpend`. A picked special the meter can no
    // longer cover falls back to the fastball, so what the card says is what
    // the sim will throw — the sim would downgrade it anyway.
    const specials = this.featureFlags.specialPitches;
    const affordable = this.affordableSpecials();
    this.pickerEl.classList.toggle('has-specials', specials);
    // PICK OFF: the sim says whether there is anybody to throw at and a throw
    // left; the card is off the picker while a throw over is being played.
    if (this.pickoffEl) {
      this.pickoffEl.hidden = !this.onTheMound || !!this.pickoffRun || frame.pickoffsLeft <= 0;
      if (!this.pickoffEl.hidden) {
        const label = pickoffBase(frame.bases) === 2 ? 'THROW 2ND' : 'THROW 1ST';
        const name = this.pickoffEl.querySelector('.pitch-card__name')!;
        if (name.textContent !== label) {
          name.textContent = label;
          this.pickoffEl.setAttribute('aria-label', label + ' · ' + this.pickoffEl.title);
        }
      }
    }
    for (const [kind, card] of this.specialCards) {
      card.hidden = !specials;
      const broke = !affordable.includes(kind);
      card.classList.toggle('is-broke', broke);
      card.setAttribute('aria-disabled', String(broke));
      card.setAttribute('aria-label', `${PITCH_CARDS[kind].label} · ${JUICE.COSTS[kind]} juice${broke ? ' · locked' : ''}`);
    }
    if (isSpecialPitch(this.pitchKind) && !affordable.includes(this.pitchKind)) this.pitchKind = 'fastball';
    // ★ THE STORY, ON THE PICKER (`GameSpec.stories`, `sim/quirks.ts`). The
    // sim throws only what is on this arm's menu whatever is asked for, so a
    // card for a pitch she does not throw would be a card that lies: Lu has
    // one, Ezra three, and Musa's one is named for what it is. With the flag
    // off every card is shown under its own name, as before.
    const arm = this.storiesOn && frame.pitcherId ? this.character(frame.pitcherId) : null;
    const menu: readonly PitchKind[] = arm ? pitchMenu(arm) : KINDS;
    for (const [kind, card] of this.baseCards) {
      card.hidden = !menu.includes(kind);
      const art = (arm && pitchCardFor(arm, kind)) || PITCH_CARDS[kind];
      const icon = card.querySelector('.pitch-card__icon');
      const name = card.querySelector('.pitch-card__name');
      if (icon && icon.textContent !== art.icon) icon.textContent = art.icon;
      if (name && name.textContent !== art.label) name.textContent = art.label;
    }
    if (!isSpecialPitch(this.pitchKind) && !menu.includes(this.pitchKind)) this.pitchKind = menu[0];
    if (!this.onTheMound) return;
    for (const [kind, card] of this.baseCards) card.classList.toggle('is-picked', kind === this.pitchKind);
    for (const [kind, card] of this.specialCards) card.classList.toggle('is-picked', kind === this.pitchKind);
  }

  /**
   * Flip the park between day and night, live.
   *
   * The team screen's sun/moon chip calls this so the preview rule holds —
   * the park behind the picker IS the park the game starts in. Sky, fog,
   * lights and scenery swap; the sim never knows what time it is.
   */
  applyNight(night: boolean): void {
    if (night === this.night) return;
    this.night = night;

    this.applySky();

    this.field.setNight(night);
    this.scene.remove(this.lighting.root);
    this.lighting.key.dispose();
    this.lighting.fill.dispose();
    this.lighting.hemi.dispose();
    this.lighting = new Lighting({ shadowMapSize: this.renderer.tier.shadowMapSize, night });
    this.scene.add(this.lighting.root);

    const geo = VENUE_GEOMETRY[this.venue];
    this.scenery.root.removeFromParent();
    this.scenery.dispose();
    this.scenery = buildScenery(geo, this.venue, { night });
    this.scene.add(this.scenery.root);
  }

  /** This venue's sky pair for the current time of day. */
  private skyColours(): { top: number; horizon: number } {
    if (!this.night) return VENUE_LOOKS[this.venue].daySky ?? { top: SKY_TOP, horizon: SKY_HORIZON };
    return VENUE_LOOKS[this.venue].nightSky ?? { top: NIGHT_TOP, horizon: NIGHT_HORIZON };
  }

  /** Rebuild the sky and re-tint the fog from current (venue, night) state. */
  private applySky(): void {
    const { top, horizon } = this.skyColours();
    this.scene.remove(this.sky);
    this.sky.geometry.dispose();
    (this.sky.material as { dispose(): void }).dispose();
    this.sky = buildSky(top, horizon);
    this.scene.add(this.sky);
    (this.scene.fog as Fog).color.set(horizon);
  }

  /**
   * Swap the park itself, live — the venue chips' preview.
   *
   * Visual layers rebuild NOW (field, fence, scenery — the same trio
   * `LookSpike.buildVenue` swaps); the SIM keeps its current geometry until
   * `newGame` re-reads `VENUE_GEOMETRY[this.venue]`. That mismatch window is
   * deliberate and safe: the chips only exist on the team screen, which
   * covers the field, and PLAY BALL always starts a fresh game on the new
   * geometry.
   */
  applyVenue(id: VenueId): void {
    if (id === this.venue) return;
    this.venue = id;
    const geo = VENUE_GEOMETRY[id];
    const look = VENUE_LOOKS[id];
    this.field.root.removeFromParent();
    this.field.dispose();
    this.fence.root.removeFromParent();
    this.fence.dispose();
    this.scenery.root.removeFromParent();
    this.scenery.dispose();
    this.field = buildField(geo, look, this.outlines, { anisotropy: this.renderer.tier.anisotropy });
    this.field.setNight(this.night);
    this.fence = buildFence(geo, look, this.outlines);
    this.scenery = buildScenery(geo, id, { night: this.night });
    this.scene.add(this.field.root, this.fence.root, this.scenery.root);
    // A venue owns its night sky, so switching parks after dark re-tints it.
    this.applySky();
  }

  /**
   * A quick spark shower at the point of contact, scaled by how well the ball
   * was struck. Small soft embers, short lives: juice that reads as a flash
   * of sparks rather than a fireworks shell going off in the batter's face.
   */
  private spawnImpactBurst(contactHeightFt: number, strength: number): void {
    if (!this.impactBurst) {
      this.impactBurst = new Fireworks({ sizeFt: 0.5 });
      this.scene.add(this.impactBurst.points);
    }
    this.impactBurst.spawn(0, 0, Math.max(1.5, Math.min(contactHeightFt, 5)), 0xffce3a, {
      count: Math.round(22 + strength * 34),
      speedFts: 7 + strength * 8,
      lifeSec: 0.4 + strength * 0.3,
    });
  }

  /** Three staggered team-colour bursts over the outfield. */
  private queueFireworks(): void {
    const side = this.frame?.half === 'bottom' ? 'home' : 'away';
    const hex = Number(
      (UNIFORM_COLORS[this.uniformIdx[side]]?.jersey ?? '#ffce3a').replace('#', '0x')
    );
    const geo = VENUE_GEOMETRY[this.venue];
    [-24, 2, 26].forEach((spray, i) => {
      const d = fenceDistAt(geo, spray) + 34;
      const p = pointAt(spray, d);
      // Low on purpose — the clouds' lesson (PR 28): the plate camera's
      // frame top is ~11° of elevation, so a "realistic" 60ft shell pops
      // OFFSCREEN. Fence-top height is where the reference's bursts read.
      this.burstQueue.push({ delay: 0.25 + i * 0.45, x: p.x, z: p.z, h: 26 + i * 6, color: hex });
    });
  }

  /** What the HUD shows. Read-only, like everything else on this side. */
  scoreboard(): LiveFrame | null {
    return this.frame;
  }

  /**
   * Advance the fixed clock without drawing, for the DOM layout audit only.
   *
   * The audit needs a settled HUD at four game states; rendering every
   * intermediate frame in software WebGL spent the CI watchdog on pixels it
   * immediately discarded. This uses the exact `pump(1 / SIM_HZ)` path the
   * live tick uses, is inert in production, and the audit still calls `tick`
   * once at the reached state before measuring any box.
   */
  devStepFixedClock(ticks = 6): LiveFrame | null {
    if (!import.meta.env.DEV) return this.frame;
    // An instrument owns the clock from here: a replay would sit between it
    // and the state it probes, so one in progress ends and none starts
    // unbidden (`?replay=1` is the deliberate exception).
    this.instrumented = true;
    if (this.replay) this.endReplay();
    const count = Math.max(0, Math.floor(ticks));
    for (let i = 0; i < count; i++) {
      this.calloutMs += 1000 / SIM_HZ;
      const now = this.calloutMs;
      this.callouts.tick(now);
      this.pump(1 / SIM_HZ);
      // ★ PARTICLES AGE WITH THE REACH. Contact embers live 0.4-0.7s and age
      // only in `tick`, which a reach skips: the smoke's stills carried a
      // contact's embers, young and frozen, into beats seconds later, and they
      // read as speckles on the batter and dots over the next at-bat
      // (2026-09-29 playthrough). The live game never shows them.
      this.fireworks?.update(1 / SIM_HZ);
      this.impactBurst?.update(1 / SIM_HZ);
      this.surfaceBurst?.update(1 / SIM_HZ);
    }
    return this.frame;
  }

  /**
   * Paint `frames` real `tick()` frames from the fixed clock's OWN last
   * instant, each exactly one sim step — for the presentation smoke and the
   * layout audit, which reach a state with `devStepFixedClock` and then need
   * it drawn.
   *
   * ★ WHY NOT `tick(performance.now())`. The first wall-clock tick after a
   * reach carries the whole reach's wall time, and the 0.1s clamp is the only
   * thing bounding it — six sim steps the probe never sampled, on top of the
   * paint's own. The smoke reached a fly-out's catch at a sample boundary and
   * painted the between-pitch plate instead; and the same seed pumped a
   * DIFFERENT game run to run, because how far each paint carried the sim was
   * decided by the machine's load. Painting from `this.last` makes a paint
   * cost exactly `frames` steps whatever the machine is doing, so a reached
   * state and its painted state are the same state. The residual accumulator
   * is dropped for the same reason `devStepFixedClock` ignores it.
   */
  devPaint(frames = 1): void {
    if (!import.meta.env.DEV) return;
    const count = Math.max(0, Math.floor(frames));
    for (let i = 0; i < count; i++) {
      this.acc = 0;
      // A microsecond over the step, so float rounding cannot leave the
      // accumulator a hair short and paint a frame that pumped nothing.
      this.tick(this.last + 1000 / SIM_HZ + 1e-3);
    }
  }
}
