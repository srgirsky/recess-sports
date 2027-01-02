// ---------------------------------------------------------------------------
// The schoolyard — title screen AND draft in one continuous world.
//
// Title beat: the school facade wears the RECESS SPORTS banner; one big PLAY
// button. Press it → the recess bell rings, the doors burst open, and all 30
// kids stream out to the blacktop and line up against the brick wall.
// The draft happens right there, playground style: tap a kid (they step
// forward, name spoken, stat card pops), PICK → they run to your side of the
// yard; the CPU visibly "scans" the wall before its kid walks to the other
// side. Both teams cheer when the wall is empty of nine-a-side.
//
// Draft RULES stay in systems/draft.ts (pure); every player pick still feeds
// the picklog voting machine. This scene is staging only.
// ---------------------------------------------------------------------------

import { setGameChoice } from '../data/gameChoice';
import Phaser from 'phaser';
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  COLORS,
  TEAM_SIZE,
  AI_PICK_DELAY_MS,
  ANIM,
  CROWD,
  KID_SIZE,
  NET,
  DRAFT,
} from '../config';
import { createCrowd, stepCrowd, type CrowdKidInit, type CrowdState } from '../systems/crowd';
import { getMode } from '../systems/mode';
import { neverSwings } from '../systems/quirks';
import { ROSTER, getCharacter } from '../data/characters';
import type { Character } from '../data/types';
import {
  createDraft,
  applyPick,
  chooseAiPick,
  chooseBestPick,
  isDraftComplete,
  type DraftState,
} from '../systems/draft';
import { recordPick } from '../systems/picklog';
import {
  poseKey,
  clearTeamVariant,
  setTeamVariant,
  STREET_SUFFIX,
  queueTeamTextures,
  teamSuffix,
} from '../art/textureFactory';
import { getSeason, newSeason, saveSeason } from '../systems/season';
import { getTeamIdentity, TEAM_LOGOS, type TeamIdentity } from '../systems/team';
import { activeSession, dropSession } from '../net/peer';
import { PickCourier, classifyDraftPick } from '../net/protocol';
import { makeButton } from '../ui/Button';
import { makeMuteButton } from '../ui/MuteButton';
import { ribbon, pill, panel, heading, FONT, OUTLINE } from '../ui/theme';
import { floatingText, burst, confetti } from '../ui/effects';
import { idleBob, squashHop, popIn, enterFrom, pulse, groundShadow, runCycle } from '../ui/anim';
import { playerCard, statTag } from '../ui/PlayerCard';
import { row, hitFromBox } from '../ui/layout';
import { mountPickRateOverlay } from '../dev/PickRateOverlay';
import { mountArtGallery } from '../dev/ArtGallery';
import * as audio from '../systems/audio';
import { commentatorProfile, kidVoice } from '../systems/voices';

type Phase =
  | 'title'
  | 'cutscene'
  | 'idle'
  | 'inspect'
  | 'playerRun'
  | 'cpuScan'
  | 'cpuRun'
  | 'auto'
  | 'done';

interface YardKid {
  char: Character;
  /** Container at the kid's FEET point; holds [shadow, img]. */
  root: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  home: { x: number; y: number; h: number; row: 0 | 1 };
  idle?: Phaser.Tweens.Tween;
  cycle?: { stop(restoreStand?: boolean): void };
  /** Cutscene-only: last whole stair index, for landing-squash detection. */
  lastStairStep?: number;
  /** Cutscene-only: crowd-sim time until which the landing squash decays. */
  squashUntil?: number;
}

/** How small a kid is drawn at the door vs their full wall-row size. */
const DOOR_SCALE = 0.55;

// Yard geometry.
const DOOR = { x: 480, y: 208 };
const STAIRS = { topY: 212, stepH: 12, count: 4 }; // concrete steps below the doors
const WALL_GAP = { left: 428, right: 532 }; // opening in the wall under the doors
const CURB_Y = 308; // back-row feet (on the concrete curb)
// Leave the back row's shirts clear of the front row's hair, both on
// screen and in Phaser's depth-first hit test.
const FRONT_Y = 380;
const WALL_SPACING = (GAME_WIDTH - 150) / 14;
const TEAM_Y = [454, 526, 598]; // three rows beside the scouting card

// Title-row centres, top→bottom, inside the blacktop band (314 → 633).
// Both rows are laid out horizontally by row(), so only the y's live here.
// MAIN_Y is 545, not 535: PLAY's real box is 113 tall (100 + the 8px lip + the
// 5px stroke, centred lip/2 BELOW its y), which at 535 reached up under the
// entry row once that row was centred rather than pinned at cx±250.
// The audit pins this — `npm run audit:layout`.
const TITLE = {
  RIBBON_Y: 358,
  VENUE_Y: 410,
  ENTRY_Y: 456,
  MAIN_Y: 545,
  TOGGLE_Y: 614,
};

export class SchoolyardScene extends Phaser.Scene {
  private state!: DraftState;
  private kids = new Map<string, YardKid>();
  private phase: Phase = 'title';
  private turnPill!: ReturnType<typeof pill>;
  private pillPulse?: Phaser.Tweens.Tween;
  private cutsceneJobs: Array<Phaser.Tweens.Tween | Phaser.Tweens.TweenChain | Phaser.Time.TimerEvent> = [];
  private doors: Phaser.GameObjects.Rectangle[] = [];
  private inspectObjs: Phaser.GameObjects.GameObject[] = [];
  private inspectedId?: string;
  private straightToDraft = false;
  private titleObjs: Phaser.GameObjects.GameObject[] = [];
  private skipHint?: Phaser.GameObjects.Container;
  private autoBtn?: Phaser.GameObjects.Container;
  private autoWalkers = 0;
  private crowd?: CrowdState;
  private passplay = false; // 👥 VS: both draft turns are human taps
  private netDraft = false; // 🔗: both draft turns are human taps, one remote
  private netPickCount = 0; // applied picks — remote pickNo must match
  private netPickQueue: Array<{ pickNo: number; charId: string }> = [];
  private netCourier?: PickCourier; // retransmits our unacked pick (loss ≠ deadlock)
  private netSearching = false; // channel 'reconnecting' — 🔍 pill owns the status
  private netFinishPending = false; // draft done but our last pick unacked — hold the exit
  // Hover scouting tier: a floating tag + floor spotlight over the hovered kid.
  private hoveredId?: string;
  private hoverTag?: ReturnType<typeof statTag>;
  private hoverSpot?: Phaser.GameObjects.Ellipse;
  private hoverHideTimer?: Phaser.Time.TimerEvent;

  constructor() {
    super('Schoolyard');
  }

  init(data?: { straightToDraft?: boolean; netDraft?: boolean }): void {
    this.kids = new Map();
    this.phase = 'title';
    this.cutsceneJobs = [];
    this.doors = [];
    this.inspectObjs = [];
    this.inspectedId = undefined;
    this.titleObjs = [];
    this.pillPulse = undefined;
    this.autoBtn = undefined;
    this.autoWalkers = 0;
    this.crowd = undefined;
    this.passplay = false;
    this.netDraft = data?.netDraft ?? false;
    this.netPickCount = 0;
    this.netPickQueue = [];
    this.netCourier = undefined;
    this.netSearching = false;
    this.netFinishPending = false;
    this.hoveredId = undefined;
    this.hoverTag = undefined;
    this.hoverSpot = undefined;
    this.hoverHideTimer = undefined;
    this.straightToDraft = data?.straightToDraft ?? false;
  }

  create(): void {
    // The draft always shows each kid's OWN look — street clothes, not team
    // jerseys. Arming the ':sc' variant flips the whole scene (wall, crowd,
    // inspect card, pennants) to personal outfits; GameScene.init clears it,
    // so games — kid mode included — stay in jerseys.
    clearTeamVariant();
    setTeamVariant(ROSTER.map((ch) => ch.id), STREET_SUFFIX);
    // A lingering net session with no net draft to serve = a stale game.
    if (!this.netDraft) dropSession();
    if (this.netDraft) {
      const session = activeSession();
      if (!session) {
        // The friend vanished between lobby and draft — back to the title.
        this.netDraft = false;
      } else {
        this.netCourier = new PickCourier(NET.DRAFT_RESEND_MS);
        // A plan left over from the last game must not start this one (rematch).
        this.registry.remove('netEarlyLineup');
        const un = session.onMessage((m) => {
          if (m.t === 'draftPick') {
            // Ack HERE, not in the idle-gated drain — the drain never runs
            // again after the final pick, and retransmits must still get
            // answered (duplicates included).
            session.send({ t: 'draftAck', pickNo: m.pickNo });
            this.netCourier?.ackedBy(m); // their later pick implicitly acks ours
            if (classifyDraftPick(m.pickNo, this.netPickCount) !== 'duplicate') {
              this.netPickQueue.push({ pickNo: m.pickNo, charId: m.charId });
            }
          } else if (m.t === 'draftAck') {
            this.netCourier?.ackedBy(m);
          } else if (m.t === 'lineup') {
            // The friend's device finished the draft ceremony first and they
            // already pressed PLAY BALL. `lineup` is sent ONCE, so dropping it
            // here strands us on "waiting for your friend…" forever while they
            // start a game alone — keep it for the Lineup screen to collect.
            this.registry.set('netEarlyLineup', m.plan);
          } else if (m.t === 'bye') {
            this.netAbort(); // friend quit cleanly — don't wait out the 30s window
          }
        });
        const unStatus = session.onStatus((s) => {
          if (s === 'gone') {
            this.netAbort();
          } else if (s === 'reconnecting') {
            this.netSearching = true;
            this.pillPulse?.stop();
            this.pillPulse = undefined;
            this.turnPill.container.setScale(1);
            this.turnPill.setText('🔍 FINDING YOUR FRIEND…', 0xa0c8e8);
          } else {
            // connected: resend our unacked pick right away, restore the pill.
            this.netSearching = false;
            this.netCourier?.poke(this.time.now);
            if (this.netFinishPending) this.turnPill.setText('PLAY BALL!', COLORS.gold);
            else this.refreshStatus();
          }
        });
        this.events.once('shutdown', () => {
          un();
          unStatus();
        });
      }
    }
    this.cameras.main.fadeIn(250, 0x6c, 0xc0, 0xf5);
    this.state = createDraft(ROSTER.map((c) => c.id));

    this.drawSchoolyard();
    this.turnPill = pill(this, GAME_WIDTH - 160, 34, '', { fill: COLORS.gold, minW: 250, maxW: 270 });
    this.turnPill.container.setVisible(false).setDepth(80);
    // Pre-register NEXT so even the first visible frame accepts a tap.
    // Online drafts must wait for both devices to confirm the final pick.
    if (!this.netDraft && getMode() === 'main' && !this.registry.get('seasonDraft')) {
      hitFromBox(this.turnPill.container);
      this.turnPill.container.disableInteractive();
      this.turnPill.container.once('pointerdown', () => this.openDraftedTeams());
    }
    makeMuteButton(this, 34, 34);

    // A tap anywhere fast-forwards the cutscene.
    this.input.on('pointerdown', () => {
      if (this.phase === 'cutscene') this.finishCutscene();
    });

    if (import.meta.env.DEV) {
      mountPickRateOverlay(this);
      mountArtGallery(this);
      this.add
        .text(GAME_WIDTH - 12, GAME_HEIGHT - 8, 'dev: D = pick rates · G = art gallery', {
          fontFamily: FONT,
          fontSize: '14px',
          color: '#ffffff',
        })
        .setOrigin(1, 1)
        .setAlpha(0.4);
    }

    if (this.straightToDraft) {
      this.startRecess();
    } else {
      this.buildTitle();
    }
  }

  // --- Environment ----------------------------------------------------------

  private drawSchoolyard(): void {
    const W = GAME_WIDTH;

    // Sky. The whole sky layer lags the cutscene camera pan slightly
    // (scrollFactor < 1) — parallax depth for free. The building/yard must
    // stay at 1 or the door would misalign with the crowd sim's world coords.
    const sky = this.add.graphics().setScrollFactor(ANIM.SKY_SCROLL_FACTOR);
    sky.fillGradientStyle(0x7cc4f2, 0x7cc4f2, 0xcdeeff, 0xcdeeff, 1);
    sky.fillRect(0, -80, W, 300);
    this.add.circle(880, 40, 34, 0xffe066).setDepth(0).setScrollFactor(ANIM.SKY_SCROLL_FACTOR);
    this.driftCloud(180, 30, 0.7, 46000);
    this.driftCloud(640, 22, 0.5, 58000);

    // --- School building ---
    const brick = 0xb5563e;
    const brickDk = 0x93432f;
    const g = this.add.graphics();
    // Facade.
    g.fillStyle(brick, 1);
    g.fillRect(0, 64, W, 148);
    // Roofline.
    g.fillStyle(0x6b7a88, 1);
    g.fillRect(0, 52, W, 14);
    g.fillStyle(0x592f23, 1);
    g.fillRect(0, 64, W, 6);
    // Mortar courses + staggered head joints.
    g.lineStyle(2, brickDk, 0.35);
    for (let y = 78; y < 212; y += 14) g.lineBetween(0, y, W, y);
    for (let y = 78; y < 212; y += 14) {
      const off = ((y / 14) & 1) === 0 ? 0 : 24;
      for (let x = off; x < W; x += 48) g.lineBetween(x, y, x, y + 14);
    }

    // Windows: two rows, three per side, leaving the center for banner + doors.
    const winXs = [70, 172, 274, 630, 732, 834];
    for (const wy of [86, 148]) {
      for (const wx of winXs) {
        const wg = this.add.graphics();
        wg.fillStyle(0x27404f, 1);
        wg.fillRoundedRect(wx - 26, wy - 22, 52, 46, 5);
        wg.fillStyle(0xbfe6f7, 0.9);
        wg.fillRoundedRect(wx - 22, wy - 18, 44, 38, 4);
        wg.lineStyle(3, 0x27404f, 1);
        wg.lineBetween(wx, wy - 18, wx, wy + 20);
        wg.lineBetween(wx - 22, wy + 1, wx + 22, wy + 1);
        // Sill, seated with a cast-shadow line beneath (key light upper-left).
        wg.fillStyle(0xd8cdb5, 1);
        wg.fillRect(wx - 28, wy + 22, 56, 5);
        wg.fillStyle(0x27404f, 0.25);
        wg.fillRect(wx - 27, wy + 27, 57, 2);
      }
    }

    // Door frame + the two swinging doors (origins at the hinges).
    const frame = this.add.graphics();
    frame.fillStyle(0x59352a, 1);
    frame.fillRoundedRect(DOOR.x - 52, 128, 104, 84, { tl: 10, tr: 10, bl: 0, br: 0 });
    // Hallway interior: dark at the ceiling, warming toward the floor, so the
    // opening reads as a space the kids come OUT of — not a flat panel.
    frame.fillGradientStyle(0x18222c, 0x18222c, 0x413528, 0x413528, 1);
    frame.fillRoundedRect(DOOR.x - 44, 136, 88, 76, { tl: 8, tr: 8, bl: 0, br: 0 });
    // Receding hallway floor (edges converge inward) + a faint far-end glow.
    frame.fillStyle(0x7d6547, 1);
    frame.fillPoints(
      [
        { x: DOOR.x - 44, y: 212 },
        { x: DOOR.x + 44, y: 212 },
        { x: DOOR.x + 22, y: 194 },
        { x: DOOR.x - 22, y: 194 },
      ],
      true
    );
    frame.fillStyle(0xc9a86d, 0.22);
    frame.fillRect(DOOR.x - 22, 176, 44, 18);
    // Frame jambs: lit on the left, shaded on the right — gives the doorway
    // visible thickness.
    frame.fillStyle(0x7a5540, 1);
    frame.fillRect(DOOR.x - 44, 146, 5, 66);
    frame.fillStyle(0x3a2018, 1);
    frame.fillRect(DOOR.x + 39, 146, 5, 66);
    const doorL = this.add
      .rectangle(DOOR.x - 43, 174, 42, 74, 0x8a5a3b)
      .setOrigin(0, 0.5)
      .setStrokeStyle(3, 0x59352a)
      .setDepth(1);
    const doorR = this.add
      .rectangle(DOOR.x + 43, 174, 42, 74, 0x8a5a3b)
      .setOrigin(1, 0.5)
      .setStrokeStyle(3, 0x59352a)
      .setDepth(1);
    this.doors = [doorL, doorR];
    // Little porthole windows on the doors.
    this.add.circle(DOOR.x - 22, 158, 7, 0xbfe6f7).setStrokeStyle(2, 0x59352a).setDepth(2);
    this.add.circle(DOOR.x + 22, 158, 7, 0xbfe6f7).setStrokeStyle(2, 0x59352a).setDepth(2);
    // Bell box above the doors.
    this.add.circle(DOOR.x, 118, 9, 0xffce3a).setStrokeStyle(3, OUTLINE).setDepth(2);

    // Flag on a pole, gently waving.
    this.add.rectangle(36, 130, 5, 165, 0x8a93a0).setOrigin(0.5, 1);
    const flag = this.add.graphics({ x: 39, y: 48 });
    flag.fillStyle(COLORS.red, 1);
    flag.fillTriangle(0, 0, 46, 9, 0, 18);
    this.tweens.add({ targets: flag, scaleX: 0.85, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

    // --- Brick playground wall (lighter, with a cap) + opening at the doors.
    const wall = this.add.graphics();
    const wallTone = 0xcf8a63;
    const wallDk = 0xb06f4c;
    const drawWallSlab = (x0: number, x1: number) => {
      wall.fillStyle(wallTone, 1);
      wall.fillRect(x0, 222, x1 - x0, 76);
      wall.fillStyle(0xdba277, 1);
      wall.fillRect(x0, 212, x1 - x0, 12);
      wall.lineStyle(2, wallDk, 0.4);
      for (let y = 236; y < 298; y += 15) wall.lineBetween(x0, y, x1, y);
      for (let y = 236; y < 298; y += 15) {
        const off = ((y / 15) & 1) === 0 ? 0 : 26;
        for (let x = x0 + off; x < x1; x += 52) wall.lineBetween(x, y, x, y + 15);
      }
    };
    drawWallSlab(0, WALL_GAP.left);
    drawWallSlab(WALL_GAP.right, W);
    wall.setDepth(3);
    // Gate posts at the opening.
    for (const px of [WALL_GAP.left, WALL_GAP.right]) {
      this.add.rectangle(px, 255, 14, 90, 0x9aa5b1).setStrokeStyle(3, 0x6b7a88).setDepth(4);
    }
    // Path from the doors through the gap — a trapezoid widening toward the
    // viewer (converging edges = perspective), with seams that spread apart
    // as the ground comes closer.
    const path = this.add.graphics().setDepth(2);
    const pathHalf = (y: number) =>
      (WALL_GAP.right - WALL_GAP.left) / 2 - 10 + 20 * ((y - 212) / 100);
    path.fillStyle(0x9aa5b1, 0.9);
    path.fillPoints(
      [
        { x: DOOR.x - pathHalf(212), y: 212 },
        { x: DOOR.x + pathHalf(212), y: 212 },
        { x: DOOR.x + pathHalf(312), y: 312 },
        { x: DOOR.x - pathHalf(312), y: 312 },
      ],
      true
    );
    path.lineStyle(2, 0x7f8a95, 0.35);
    for (const sy of [238, 266, 298]) {
      path.lineBetween(DOOR.x - pathHalf(sy), sy, DOOR.x + pathHalf(sy), sy);
    }

    // Concrete steps down from the doors (the kids hop these in the cutscene).
    // Drawn in the yard's 3/4 view. The wall slabs (depth 3) crop anything
    // outside the gap, so the perspective can't come from a wide silhouette —
    // it comes from FORESHORTENING instead: nearer steps show progressively
    // more tread (up-facing top surface), each tread's edges converge slightly
    // toward the door, and every step lip gets a bright nosing over a dark
    // riser + AO seat. Purely visual — the sim's stair clamp (door.x ±
    // STAIR_HALF_W) and stairBottomY are untouched, and the step heights sum
    // to exactly STAIRS.count * STAIRS.stepH so the hop flourish stays in sync
    // (per-step drawn edges drift ≤3px from the uniform hop rhythm).
    const stairs = this.add.graphics().setDepth(2);
    const stepHs = [10, 11, 13, 14]; // must sum to STAIRS.count * STAIRS.stepH
    const RISER_H = 5;
    const stairHalf = (edge: number) => 40 + edge * 2.5; // ±40 at the door → ±50 at the yard
    let sy = STAIRS.topY;
    for (let s = 0; s < STAIRS.count; s++) {
      const treadH = stepHs[s] - RISER_H;
      const hw0 = stairHalf(s);
      const hw1 = stairHalf(s + 1);
      // Tread: faces up toward the key light.
      stairs.fillStyle(0xdce2e7, 1);
      stairs.fillPoints(
        [
          { x: DOOR.x - hw0, y: sy },
          { x: DOOR.x + hw0, y: sy },
          { x: DOOR.x + hw1, y: sy + treadH },
          { x: DOOR.x - hw1, y: sy + treadH },
        ],
        true
      );
      // Nosing: the step lip catches the light.
      stairs.lineStyle(2, 0xf4f7f9, 1);
      stairs.lineBetween(DOOR.x - hw1, sy + treadH, DOOR.x + hw1, sy + treadH);
      // Riser: the vertical front face, darker.
      stairs.fillStyle(0x8f99a3, 1);
      stairs.fillRect(DOOR.x - hw1, sy + treadH + 1, hw1 * 2, RISER_H - 1);
      // AO line seating this step on the surface below.
      stairs.lineStyle(2, 0x27404f, 0.25);
      stairs.lineBetween(DOOR.x - hw1, sy + stepHs[s], DOOR.x + hw1, sy + stepHs[s]);
      sy += stepHs[s];
    }
    // Landing pad flaring onto the path + soft shadow pooling at the base.
    const stairBottom = STAIRS.topY + STAIRS.count * STAIRS.stepH;
    stairs.fillStyle(0xc8cfd6, 1);
    stairs.fillPoints(
      [
        { x: DOOR.x - stairHalf(STAIRS.count), y: stairBottom },
        { x: DOOR.x + stairHalf(STAIRS.count), y: stairBottom },
        { x: DOOR.x + stairHalf(STAIRS.count) + 3, y: stairBottom + 8 },
        { x: DOOR.x - stairHalf(STAIRS.count) - 3, y: stairBottom + 8 },
      ],
      true
    );
    stairs.fillStyle(0x27404f, 0.16);
    stairs.fillEllipse(DOOR.x, stairBottom + 10, stairHalf(STAIRS.count) * 2 + 12, 9);

    // Concrete curb the back row stands on: light top face, darker front face.
    this.add.rectangle(W / 2, 305, W, 18, 0xb9c0c7).setDepth(3);
    this.add.rectangle(W / 2, 298, W, 4, 0xd7dde2).setDepth(3);
    this.add.rectangle(W / 2, 311, W, 6, 0xa2aab2).setDepth(3);

    // --- Blacktop ---
    const bt = this.add.graphics();
    bt.fillStyle(0x434a52, 1);
    bt.fillRect(0, 314, W, GAME_HEIGHT - 314);
    // Patchy asphalt tone.
    bt.fillStyle(0x3a4149, 0.6);
    bt.fillEllipse(220, 420, 260, 90);
    bt.fillEllipse(700, 560, 320, 110);
    bt.fillEllipse(480, 620, 400, 90);
    bt.setDepth(2);

    // Chalk & paint markings (all Graphics — never add.triangle).
    const chalk = this.add.graphics().setDepth(3);
    // Four-square, left.
    chalk.lineStyle(4, 0xf3f6f8, 0.4);
    chalk.strokeRect(96, 470, 150, 130);
    chalk.lineBetween(171, 470, 171, 600);
    chalk.lineBetween(96, 535, 246, 535);
    // Hopscotch, right.
    chalk.lineStyle(4, 0xffe28a, 0.45);
    let hy = 600;
    for (const wdouble of [false, true, false, true, false]) {
      if (wdouble) {
        chalk.strokeRect(760 - 34, hy - 30, 34, 30);
        chalk.strokeRect(760, hy - 30, 34, 30);
      } else {
        chalk.strokeRect(760 - 17, hy - 30, 34, 30);
      }
      hy -= 30;
    }
    // Painted center circle.
    chalk.lineStyle(5, 0xf3f6f8, 0.28);
    chalk.strokeCircle(480, 560, 70);

    // Cast-shadow pass: everything vertical drops a soft navy shadow onto the
    // surface below it (key light upper-left → shadows fall lower-right).
    // This is what glues the flat shapes to the ground. Depth 4: above the
    // wall/path/curb, below the kids (11+).
    const shade = this.add.graphics().setDepth(4);
    // School facade onto the wall cap / path / top stair.
    shade.fillStyle(0x27404f, 0.12);
    shade.fillRect(0, 212, W, 7);
    shade.fillStyle(0x27404f, 0.15);
    shade.fillRect(0, 212, W, 3);
    // Playground wall slabs onto the curb, nudged right.
    shade.fillStyle(0x27404f, 0.14);
    shade.fillRect(4, 298, WALL_GAP.left, 8);
    shade.fillRect(WALL_GAP.right + 4, 298, W - WALL_GAP.right, 8);
    // Gate posts.
    shade.fillStyle(0x27404f, 0.18);
    for (const px of [WALL_GAP.left, WALL_GAP.right]) shade.fillEllipse(px + 10, 301, 24, 7);
    // Flagpole: contact blob + a faint diagonal on the facade behind it.
    shade.fillEllipse(41, 131, 14, 5);
    shade.lineStyle(5, 0x27404f, 0.1);
    shade.lineBetween(41, 72, 57, 129);

    // Team zone pennants.
    this.pennant(60, 396, COLORS.gold);
    this.pennant(900, 396, COLORS.red);
  }

  private pennant(x: number, y: number, color: number): void {
    this.add.rectangle(x, y, 5, 60, 0x8a93a0).setOrigin(0.5, 1).setDepth(4);
    const f = this.add.graphics({ x: x + 2, y: y - 58 }).setDepth(4);
    f.fillStyle(color, 1);
    f.fillTriangle(0, 0, 34, 7, 0, 14);
    f.lineStyle(3, OUTLINE, 1);
    f.strokeTriangle(0, 0, 34, 7, 0, 14);
  }

  /** A soft two-lobe cloud that drifts across the sky forever. */
  private driftCloud(x: number, y: number, scale: number, loopMs: number): void {
    const c = this.add
      .container(x, y)
      .setScale(scale)
      .setAlpha(0.9)
      .setDepth(0)
      .setScrollFactor(ANIM.SKY_SCROLL_FACTOR);
    c.add(this.add.circle(0, 0, 18, 0xffffff));
    c.add(this.add.circle(22, 4, 23, 0xffffff));
    c.add(this.add.circle(46, 0, 16, 0xffffff));
    c.add(this.add.ellipse(23, 12, 72, 20, 0xffffff));
    const drift = () => {
      const dist = GAME_WIDTH + 100 - c.x;
      this.tweens.add({
        targets: c,
        x: GAME_WIDTH + 100,
        duration: (dist / (GAME_WIDTH + 200)) * loopMs,
        ease: 'Linear',
        onComplete: () => {
          c.x = -100;
          drift();
        },
      });
    };
    drift();
  }

  // --- Title beat -----------------------------------------------------------

  private buildTitle(): void {
    // The banner hangs on the school between the window groups.
    const board = panel(this, GAME_WIDTH / 2, 108, 300, 92, {
      fill: 0x2f5d3a,
      strokeWidth: 5,
      radius: 12,
    });
    board.setDepth(5);
    const line1 = heading(this, GAME_WIDTH / 2, 88, 'RECESS', 42).setDepth(6);
    const line2 = heading(this, GAME_WIDTH / 2, 128, 'SPORTS', 42).setDepth(6);
    line1.setScale(0);
    line2.setScale(0);
    this.tweens.add({ targets: line1, scale: 1, delay: 150, duration: 260, ease: 'Back.out' });
    this.tweens.add({ targets: line2, scale: 1, delay: 300, duration: 260, ease: 'Back.out' });

    const tag = ribbon(this, GAME_WIDTH / 2, TITLE.RIBBON_Y, 'Recess is almost here…', {
      fill: COLORS.red,
      fontSize: 24,
      padX: 26,
    });
    tag.setDepth(5);
    enterFrom(this, tag, { dy: 40, delay: 350, dur: 320 });

    const play = makeButton(this, {
      x: GAME_WIDTH / 2,
      y: TITLE.MAIN_Y,
      label: 'PLAY',
      icon: '🔔',
      width: 300,
      height: 100,
      color: COLORS.gold,
      onClick: () => {
        if (this.phase !== 'title') return;
        audio.unlock();
        audio.pop();
        // The BB2001-style GAME SETUP page: game type / difficulty / innings /
        // errors / helpers / field. Its GAME → PLAY BALL runs the draft.
        this.scene.start('GameSetup');
      },
    });
    play.setDepth(5).setScale(0);
    this.tweens.add({
      targets: play,
      scale: 1,
      delay: 500,
      duration: 280,
      ease: 'Back.out',
      onComplete: () => pulse(this, play, { scale: 1.05, dur: 520 }),
    });

    // 👥 VS: pass-and-play — two kids draft against each other, then the
    // batting player holds the device each half.
    const vs = pill(this, GAME_WIDTH / 2, TITLE.ENTRY_Y, '👥 VS', { fill: COLORS.cream, fontSize: 20, minW: 110 });
    vs.container.setDepth(5);
    hitFromBox(vs.container);
    vs.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.unlock();
      audio.pop();
      this.passplay = true;
      this.titleObjs.forEach((o) => o.destroy());
      this.titleObjs = [];
      this.startRecess();
    });
    this.titleObjs.push(vs.container);

    // 🔗 two-device play: host/join over the emoji room code (LobbyScene).
    const link = pill(this, GAME_WIDTH / 2, TITLE.ENTRY_Y, '🔗 FRIEND', { fill: COLORS.cream, fontSize: 20, minW: 130 });
    link.container.setDepth(5);
    hitFromBox(link.container);
    link.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.unlock();
      audio.pop();
      this.scene.start('Lobby');
    });
    this.titleObjs.push(link.container);

    // 🏆 RECESS WEEK: the 5-game season (resumes mid-week automatically) and
    // 📔 the sticker album.
    const week = pill(this, GAME_WIDTH / 2, TITLE.ENTRY_Y, '🏆 SEASON', { fill: COLORS.gold, fontSize: 17, minW: 130, maxW: 130 });
    week.container.setDepth(5);
    hitFromBox(week.container);
    week.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.unlock();
      audio.pop();
      if (getSeason()) {
        this.scene.start('Season'); // resume the week in progress
      } else {
        // Draft first; finishDraft sees the flag and builds the season.
        this.registry.set('seasonDraft', true);
        this.titleObjs.forEach((o) => o.destroy());
        this.titleObjs = [];
        this.startRecess();
      }
    });
    this.titleObjs.push(week.container);

    const albumBtn = pill(this, GAME_WIDTH / 2, TITLE.ENTRY_Y, '📔', { fill: COLORS.cream, fontSize: 24, minW: 64 });
    albumBtn.container.setDepth(5);
    hitFromBox(albumBtn.container);
    albumBtn.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.unlock();
      this.scene.start('Album');
    });
    this.titleObjs.push(albumBtn.container);

    // ✨ 3D: the other game at the front door. A real title button, not a
    // link floating over the canvas: it shows only on this menu, it is
    // measured by row() and the layout audit like every other pill, and it
    // records the choice so the front door stops sending this browser back
    // here (data/gameChoice.ts).
    const to3d = pill(this, GAME_WIDTH / 2, TITLE.ENTRY_Y, '✨ 3D', { fill: COLORS.cream, fontSize: 20, minW: 100 });
    to3d.container.setDepth(5);
    hitFromBox(to3d.container);
    to3d.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.pop();
      setGameChoice('3d');
      window.location.href = '../';
    });
    this.titleObjs.push(to3d.container);

    // 🥎 batting practice: no draft, no innings — grab a bat and swing.
    const practice = pill(this, GAME_WIDTH / 2, TITLE.MAIN_Y, '🥎 PRACTICE', {
      fill: COLORS.cream,
      fontSize: 20,
      minW: 160,
    });
    practice.container.setDepth(5);
    hitFromBox(practice.container);
    practice.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.unlock();
      audio.pop();
      // A quick random 9-vs-9 so the cage is always ready.
      const shuffled = [...ROSTER].sort(() => Math.random() - 0.5).map((c) => c.id);
      this.scene.start('Game', {
        playerTeam: shuffled.slice(0, TEAM_SIZE),
        aiTeam: shuffled.slice(TEAM_SIZE, TEAM_SIZE * 2),
        practice: true,
      });
    });
    this.titleObjs.push(practice.container);

    // ⚙️ settings.
    const gear = pill(this, GAME_WIDTH / 2, TITLE.MAIN_Y, '⚙️', { fill: COLORS.cream, fontSize: 24, minW: 64 });
    gear.container.setDepth(5);
    hitFromBox(gear.container);
    gear.container.on('pointerdown', () => {
      if (this.phase !== 'title') return;
      audio.unlock();
      this.scene.start('Settings');
    });
    this.titleObjs.push(gear.container);

    // Both title rows are placed by MEASUREMENT, not the old fixed cx±250 /
    // cx±78 offsets — those assumed each pill was exactly its `minW`, which is
    // why two of them had already been hand-patched with a wider hit rect than
    // the pill they belonged to. Layout reads the unscaled `ui` box, so PLAY's
    // pulse(1.05) loop and its Back.out entrance tween can't make the row jitter.
    row([week.container, vs.container, link.container, albumBtn.container, to3d.container], {
      centerX: GAME_WIDTH / 2,
      y: TITLE.ENTRY_Y,
      // Wide on purpose: the entry pills are meant to spread across the
      // blacktop between the pennants, not huddle in the middle. maxW still
      // pulls them in if a label ever grows.
      gap: 50,
      maxW: 880,
    });
    row([practice.container, play, gear.container], {
      centerX: GAME_WIDTH / 2,
      y: TITLE.MAIN_Y,
      // Comfortably past 2x PLAY's 7.5px-per-side pulse overhang, and matches
      // the spread the fixed cx±250 offsets used to give this row.
      gap: 40,
      maxW: 900,
    });

    // Game mode (difficulty) and venue now live on the GAME SETUP page (PLAY),
    // so the title stays uncluttered — just the entry pills + PLAY.

    this.titleObjs.push(tag, play);
  }

  // --- Recess cutscene --------------------------------------------------------

  /** Ring the bell, fling the doors, stream all 30 kids to the wall. */
  private startRecess(): void {
    this.phase = 'cutscene';
    audio.bell();

    // Open on a close-up of the doors, then pull back to the whole yard as the
    // kids start streaming out.
    const cam = this.cameras.main;
    cam.setZoom(ANIM.CUTSCENE_ZOOM);
    cam.centerOn(DOOR.x, DOOR.y + 30);
    const pullBack = this.time.delayedCall(ANIM.CUTSCENE_ZOOM_HOLD_MS, () => {
      // NB: camera effects need exact EaseMap keys ('Sine.easeInOut'), unlike
      // tweens which also accept the 'Sine.inOut' shorthand.
      cam.pan(GAME_WIDTH / 2, GAME_HEIGHT / 2, ANIM.CUTSCENE_ZOOMOUT_MS, 'Sine.easeInOut');
      cam.zoomTo(1, ANIM.CUTSCENE_ZOOMOUT_MS, 'Sine.easeInOut');
    });
    this.cutsceneJobs.push(pullBack);

    // Small "skip" hint (icon only).
    this.skipHint = pill(this, GAME_WIDTH - 60, GAME_HEIGHT - 34, '⏩', {
      fill: 0xffffff,
      fontSize: 18,
      minW: 60,
    }).container;
    this.skipHint.setDepth(80).setAlpha(0.75);

    // Doors fly open shortly after the bell starts.
    const openDoors = this.time.delayedCall(420, () => {
      this.doors.forEach((d) =>
        this.tweens.add({ targets: d, scaleX: 0.16, duration: 220, ease: 'Quad.out' })
      );
      burst(this, DOOR.x, DOOR.y - 10, 0xffffff, 10);
    });
    this.cutsceneJobs.push(openDoors);

    // Compute everyone's home spot, then hand the stream to the crowd sim —
    // update() steps it every frame and positions the kids directly.
    const inits = this.assignHomes();
    this.crowd = createCrowd(
      inits,
      {
        door: DOOR,
        stairBottomY: STAIRS.topY + STAIRS.count * STAIRS.stepH,
        stairHalfW: CROWD.STAIR_HALF_W,
        gap: WALL_GAP,
        gapExitY: 318,
        wallTopY: 222,
      },
      CROWD,
      () => Math.random()
    );

    // Safety net: if update() ever stops stepping the sim, still start the draft.
    this.cutsceneJobs.push(
      this.time.delayedCall(CROWD.MAX_RUN_MS + 2000, () => this.finishCutscene())
    );
  }

  /** Steps the stream-out sim; a no-op outside the recess cutscene. */
  update(_t: number, delta: number): void {
    // Net: the friend's picks apply between our own animations.
    if (this.netDraft) {
      const session = activeSession();
      session?.tick(this.time.now);
      // Retransmit our unacked pick — NOT phase-gated: the final pick must
      // keep resending through 'done' or a lost ack deadlocks the friend.
      const again = this.netCourier?.due(this.time.now);
      if (again) session?.send(again);
      if (this.phase === 'idle' && this.netPickQueue.length > 0) {
        const pick = this.netPickQueue.shift()!;
        const kind = classifyDraftPick(pick.pickNo, this.netPickCount);
        if (kind === 'expected' && this.state.pool.includes(pick.charId)) {
          this.applyRemotePick(pick.charId);
        } else if (kind !== 'duplicate') {
          // A pick from the future or a kid not in the pool = true desync.
          this.netAbort(); // desync must fail loud, never quietly diverge
          return;
        }
      }
      if (this.netFinishPending && !this.netCourier?.unacked()) {
        this.netFinishPending = false;
        this.beginExitFade();
      }
    }
    if (this.phase !== 'cutscene' || !this.crowd) return;
    stepCrowd(this.crowd, delta, CROWD);
    for (const ev of this.crowd.events) {
      const kid = this.kids.get(ev.id);
      if (!kid) continue;
      if (ev.type === 'launched') {
        kid.root.setVisible(true);
        kid.cycle = runCycle(this, kid.img, kid.char.id);
      } else {
        kid.img.y = 0; // clear the run bob before idleBob captures its baseline
        this.settleKid(kid);
      }
    }
    this.renderCrowd();
    if (this.crowd.allSettled) {
      this.crowd = undefined;
      this.finishCutscene();
    }
  }

  /** Draw the sim state: positions set directly (never tweened — the sim owns them). */
  private renderCrowd(): void {
    if (!this.crowd) return;
    for (const k of this.crowd.kids) {
      if (k.phase !== 'stairs' && k.phase !== 'yard') continue;
      const kid = this.kids.get(k.id);
      if (!kid) continue;
      kid.root.setPosition(k.pos.x, k.pos.y);
      kid.root.setDepth(this.yardDepth(k.pos.y, k.pos.x));
      // Perspective: size is a function of screen y (= depth), not path
      // progress, so kids running sideways stay the same size and same-row
      // kids at the same y match. Normalized per kid by their home row, so f
      // hits exactly 1 when settleKid takes over — no pop.
      const t0 = Phaser.Math.Clamp((k.pos.y - DOOR.y) / (kid.home.y - DOOR.y), 0, 1);
      const f = DOOR_SCALE + (1 - DOOR_SCALE) * t0;
      kid.img.setScale((f * kid.home.h) / kid.img.height);
      kid.shadow.setScale(f);
      // Hysteresis so separation jiggle doesn't flicker the facing.
      if (Math.abs(k.vel.x) > 0.02) kid.img.setFlipX(k.vel.x < 0);
      // Flourish only — written to the img INSIDE the container so the sim's
      // feet position is never touched. Stairs: an arc per step, derived from
      // sim y so it survives fast-forward. Yard: a simple run bob.
      if (k.phase === 'stairs') {
        const stepPhase = (k.pos.y - STAIRS.topY) / STAIRS.stepH;
        const hopFrac = Math.abs(Math.sin(Math.PI * stepPhase));
        kid.img.y = -CROWD.STAIR_HOP_H * hopFrac;
        // Airborne = the ground shadow pulls away from the feet.
        kid.shadow.setScale(f * (1 - CROWD.AIR_SHADOW_SHRINK * hopFrac));
        const step = Math.floor(stepPhase);
        if (kid.lastStairStep !== undefined && step > kid.lastStairStep) {
          kid.squashUntil = this.crowd.timeMs + CROWD.SQUASH_MS;
        }
        kid.lastStairStep = step;
      } else {
        if (kid.lastStairStep !== undefined) {
          // Just came off the bottom step: landing squash + one dust puff.
          kid.lastStairStep = undefined;
          kid.squashUntil = this.crowd.timeMs + CROWD.SQUASH_MS;
          burst(this, k.pos.x, k.pos.y, 0xcfd6db, 4);
        }
        const t = k.bobSeed + (this.crowd.timeMs * CROWD.RUN_BOB_HZ * Math.PI) / 1000;
        kid.img.y = -CROWD.RUN_BOB_H * Math.abs(Math.sin(t));
      }
      // Landing squash: frame-driven decay (never a tween — this loop resets
      // the scale every frame and would fight one).
      if (kid.squashUntil !== undefined) {
        const left = kid.squashUntil - this.crowd.timeMs;
        if (left > 0) kid.img.scaleY *= 1 - CROWD.STAIR_SQUASH * (left / CROWD.SQUASH_MS);
        else kid.squashUntil = undefined;
      }
    }
  }

  /**
   * Draw order for kids in the yard: lower on screen = nearer = on top.
   * Output range ≈ 11–34 — above the environment (≤6), below the team
   * clusters (40/50), inspect (60+), and UI (80+). The tiny x term is a
   * deterministic tie-break for kids on the same row.
   */
  private yardDepth(y: number, x = 0): number {
    return 10 + (y - 200) * 0.15 + x * 0.0001;
  }

  /** Everyone's spot against the wall: 15 on the curb, 15 in front. */
  private assignHomes(): CrowdKidInit[] {
    const inits: CrowdKidInit[] = [];
    ROSTER.forEach((char, i) => {
      const row: 0 | 1 = i < 15 ? 0 : 1;
      const col = i % 15;
      const x = 75 + (col + row / 2) * WALL_SPACING;
      const home = {
        x: Math.min(GAME_WIDTH - 40, x),
        y: row === 0 ? CURB_Y : FRONT_Y,
        h: row === 0 ? KID_SIZE.WALL_BACK_H : KID_SIZE.WALL_FRONT_H,
        row,
      };
      const root = this.add
        .container(DOOR.x, DOOR.y)
        .setDepth(this.yardDepth(home.y, home.x));
      const shadow = groundShadow(this, 0, 2, 46);
      const img = this.add.image(0, 0, poseKey(char.id, 'stand')).setOrigin(0.5, 1);
      img.setScale((home.h * DOOR_SCALE) / img.height); // small at the door, grows en route
      shadow.setScale(DOOR_SCALE);
      root.add([shadow, img]);
      root.setVisible(false);
      this.kids.set(char.id, { char, root, img, shadow, home });
      inits.push({ id: char.id, home: { x: home.x, y: home.y } });
    });
    return inits;
  }

  /** Kid arrives at the wall: stand, hop, breathe, become tappable. */
  private settleKid(kid: YardKid): void {
    kid.cycle?.stop(true);
    kid.cycle = undefined;
    kid.img.setFlipX(false);
    kid.img.setScale(kid.home.h / kid.img.height);
    kid.shadow.setScale(1);
    kid.root.setPosition(kid.home.x, kid.home.y);
    kid.root.setDepth(this.yardDepth(kid.home.y, kid.home.x));
    squashHop(this, kid.img, { height: 8 });
    kid.idle?.stop();
    kid.idle = idleBob(this, kid.img, { amp: 3, dur: 800 + Math.random() * 400 });
    this.makeTappable(kid);
  }

  /** Idempotent cutscene fast-forward: everyone snaps to their spot. */
  finishCutscene(): void {
    if (this.phase !== 'cutscene') return;
    this.crowd = undefined;
    this.cutsceneJobs.forEach((j) => {
      if (j instanceof Phaser.Time.TimerEvent) j.remove(false);
      else j.stop();
    });
    this.cutsceneJobs = [];
    const cam = this.cameras.main;
    cam.panEffect.reset();
    cam.zoomEffect.reset();
    cam.setZoom(1);
    cam.centerOn(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    this.doors.forEach((d) => d.setScale(0.16, 1));
    for (const kid of this.kids.values()) {
      kid.cycle?.stop(true);
      kid.cycle = undefined;
      kid.root.setVisible(true);
      kid.img.y = 0; // clear any in-flight run bob before idleBob captures baseY
      this.settleKid(kid);
    }
    this.skipHint?.destroy();
    this.skipHint = undefined;

    const banner = ribbon(this, GAME_WIDTH / 2, 34, 'PICK YOUR TEAM', {
      fill: COLORS.red,
      fontSize: 30,
    });
    banner.setDepth(80);
    enterFrom(this, banner, { dy: -70, dur: 380, ease: 'Bounce.out' });
    this.turnPill.container.setVisible(true);
    // Skip-the-drafting escape hatch: fast-forwards the rest of the picks.
    // Depth 80 keeps it under the inspect panel's catcher, so a tap while a
    // stat card is open just closes the card. Hidden in net — every wire
    // pick is a deliberate human vote, and AUTO would desync the devices.
    if (!this.netDraft) {
      this.autoBtn = makeButton(this, {
        x: GAME_WIDTH - 160,
        y: 92,
        label: 'AUTO',
        icon: '⚡',
        width: 170,
        height: 52,
        color: 0x8a6de0,
        onClick: () => this.startAutoDraft(),
      });
      this.autoBtn.setDepth(80);
      enterFrom(this, this.autoBtn, { dy: -70, dur: 380, ease: 'Bounce.out' });
    }
    // Hover scouting: a floor spotlight (under the kids) + a re-targetable tag.
    this.hoverSpot = this.add.ellipse(0, 0, 74, 22, 0xffffff, 0.28).setDepth(9).setVisible(false);
    this.hoverTag = statTag(this);
    this.hoverTag.container.setDepth(75);
    this.events.once('shutdown', () => this.clearHover());

    audio.say('Pick your team!', commentatorProfile('A'), 'flush');
    this.phase = 'idle';
    this.refreshStatus();

    // Waiting kids occasionally hop — "pick me! pick me!"
    this.time.addEvent({
      delay: ANIM.AMBIENT_HOP_EVERY_MS,
      loop: true,
      callback: () => this.pickMeHop(),
    });
  }

  private pickMeHop(): void {
    if (this.phase !== 'idle' && this.phase !== 'cpuScan') return;
    // Skip the kid being read (inspect or hover) — a hop jiggles the sprite.
    const pool = this.state.pool.filter((id) => id !== this.inspectedId && id !== this.hoveredId);
    if (pool.length === 0) return;
    const kid = this.kids.get(pool[Math.floor(Math.random() * pool.length)]);
    if (!kid || kid.cycle) return;
    kid.idle?.stop();
    kid.img.y = 0;
    squashHop(this, kid.img, {
      height: 12,
      onDone: () => {
        if (this.kids.has(kid.char.id)) {
          kid.idle = idleBob(this, kid.img, { amp: 3, dur: 800 });
        }
      },
    });
  }

  // --- Tapping & inspecting ---------------------------------------------------

  private makeTappable(kid: YardKid): void {
    // The textures include transparent side margins. Split at the midpoint
    // between neighbours and give every visible back-row shirt its own lane.
    const w = WALL_SPACING;
    const top = kid.home.y - kid.home.h;
    const height = kid.home.row === 0 ? FRONT_Y - KID_SIZE.WALL_FRONT_H - top : kid.home.h;
    // settleKid can run twice (arrival + skip); clear every handler first.
    kid.root.off('pointerdown').off('pointerover').off('pointerout');
    kid.root.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(-w / 2, -kid.home.h, w, height),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
      useHandCursor: true,
    });
    kid.root.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      if (!this.passplay && !this.netDraft &&
          (this.phase === 'cpuScan' || this.phase === 'cpuRun' || this.phase === 'playerRun')) {
        event.stopPropagation();
        // Point at the actual tap even with audio muted. Keep the front
        // row's tag below the feet, clear of the kids standing behind.
        this.clearHover();
        const { x, y, h, row } = kid.home;
        this.hoverTag?.wait(x, row === 0 ? y - h : y, row === 1);
        this.hoverHideTimer = this.time.delayedCall(DRAFT.WAIT_TAG_MS, () => this.clearHover());
        this.tweens.add({
          targets: kid.img, x: { from: -5, to: 5 }, duration: 65, yoyo: true, repeat: 1,
          onComplete: () => kid.img.setX(0),
        });
        audio.waitTurn();
        this.pillPulse?.stop();
        this.turnPill.container.setScale(1);
        this.turnPill.setText(this.state.playerTeam.length < TEAM_SIZE
          ? 'WAIT · YOUR PICK NEXT' : 'WAIT · LAST CPU PICK', COLORS.cream);
        this.pillPulse = pulse(this, this.turnPill.container, { scale: 1.06, dur: 250 });
        return;
      }
      // Pass-and-play: BOTH turns are human taps (the 'ai' turn is Player 2).
      // Net: only MY side's turns are tappable — the friend's arrive by wire.
      if (this.phase !== 'idle' || !this.myDraftTurn()) return;
      if (!this.state.pool.includes(kid.char.id)) return;
      event.stopPropagation();
      this.inspectKid(kid.char.id);
    });
    kid.root.on('pointerover', () => this.hoverKid(kid.char.id));
    kid.root.on('pointerout', () => this.scheduleHoverHide());
  }

  /** Hover a kid on the wall: floor spotlight + a floating name/stat tag. */
  private hoverKid(id: string): void {
    if (this.phase !== 'idle' || !this.myDraftTurn()) return;
    if (!this.state.pool.includes(id)) return;
    const kid = this.kids.get(id);
    if (!kid || !this.hoverTag || !this.hoverSpot) return;
    this.hoverHideTimer?.remove(false);
    this.hoverHideTimer = undefined;
    this.hoveredId = id;
    this.hoverSpot.setPosition(kid.home.x, kid.home.y + 2).setVisible(true);
    this.hoverTag.show(kid.char, kid.home.x, kid.home.y - kid.home.h);
  }

  /** Grace period so sliding from one kid to the next doesn't strobe the tag. */
  private scheduleHoverHide(): void {
    if (!this.hoveredId) return; // a touch release must not dismiss the wait tag
    this.hoverHideTimer?.remove(false);
    this.hoverHideTimer = this.time.delayedCall(DRAFT.HOVER_HIDE_MS, () => this.clearHover());
  }

  /** Hide the hover tag + spotlight immediately (pick/inspect/turn change). */
  private clearHover(): void {
    this.hoverHideTimer?.remove(false);
    this.hoverHideTimer = undefined;
    this.hoveredId = undefined;
    this.hoverTag?.hide();
    this.hoverSpot?.setVisible(false);
  }

  /** Tap a kid: they step forward and their stat card pops. */
  inspectKid(id: string): void {
    if (this.phase !== 'idle') return;
    const kid = this.kids.get(id);
    if (!kid) return;
    this.clearHover(); // touch fires pointerover on tap-down — drop the tag
    this.phase = 'inspect';
    this.inspectedId = id;
    audio.pop();
    audio.say(kid.char.name, kidVoice(kid.char), 'flush'); // tap the wall = voice toybox

    kid.idle?.stop();
    kid.img.y = 0;
    kid.root.setDepth(60);
    this.tweens.add({
      targets: kid.root,
      y: kid.home.y + 14,
      duration: 160,
      ease: 'Quad.out',
    });
    this.tweens.add({ targets: kid.img, scale: (kid.home.h * 1.18) / kid.img.height, duration: 160 });

    this.buildInspectPanel(kid.char);
  }

  private buildInspectPanel(char: Character): void {
    // Tap-away catcher behind the panel.
    const catcher = this.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.001)
      .setDepth(98)
      .setInteractive();
    catcher.on('pointerdown', () => this.closeInspect());

    const px = GAME_WIDTH / 2;
    const py = DRAFT.CARD_Y;
    const card = playerCard(this, char, px, py);
    card.setDepth(100);
    popIn(this, card, 1);

    // Buttons live in the card's right column (depth above the card).
    const pick = makeButton(this, {
      x: px + DRAFT.CARD_W / 2 - 82,
      y: py + DRAFT.CARD_H / 2 - 52,
      label: 'PICK',
      icon: '✅',
      width: 148,
      height: 62,
      color: 0x3fae6b,
      onClick: () => this.confirmPick(),
    });
    pick.setDepth(101);
    const close = makeButton(this, {
      x: px + DRAFT.CARD_W / 2 - 44,
      y: py - DRAFT.CARD_H / 2 + 40,
      label: '✕',
      width: 62,
      height: 54,
      color: COLORS.red,
      onClick: () => this.closeInspect(),
    });
    close.setDepth(101);

    this.inspectObjs = [catcher, card, pick, close];
  }

  private closeInspect(): void {
    if (this.phase !== 'inspect') return;
    const kid = this.inspectedId ? this.kids.get(this.inspectedId) : undefined;
    this.inspectObjs.forEach((o) => o.destroy());
    this.inspectObjs = [];
    this.inspectedId = undefined;
    if (kid) this.returnToWall(kid);
    this.phase = 'idle';
  }

  private returnToWall(kid: YardKid): void {
    this.tweens.add({ targets: kid.root, y: kid.home.y, duration: 150 });
    this.tweens.add({
      targets: kid.img,
      scale: kid.home.h / kid.img.height,
      duration: 150,
      onComplete: () => {
        kid.root.setDepth(this.yardDepth(kid.home.y, kid.home.x));
        kid.idle = idleBob(this, kid.img, { amp: 3, dur: 800 });
      },
    });
  }

  /** PICK pressed: log the vote, and the kid runs to that side of the yard. */
  confirmPick(): void {
    if (this.phase !== 'inspect' || !this.inspectedId) return;
    const id = this.inspectedId;
    const kid = this.kids.get(id);
    if (!kid) return;
    this.clearHover();

    this.inspectObjs.forEach((o) => o.destroy());
    this.inspectObjs = [];
    this.inspectedId = undefined;

    // Which pennant the kid runs to — capture BEFORE applyPick flips the turn.
    const side = this.state.turn === 'player' ? 'player' : 'cpu';
    this.state = applyPick(this.state, id);
    // Every deliberate human tap is a vote — in pass-and-play, BOTH seats'
    // picks are genuine preferences (AUTO and solo-CPU picks still aren't).
    // Net: each device tallies only its OWN picks; the friend's device gets
    // the pick by wire and records it in ITS OWN picklog.
    recordPick(id);
    if (this.netDraft) {
      activeSession()?.send({ t: 'draftPick', pickNo: this.netPickCount, charId: id });
      // Courier retransmits until acked — a pick sent into a dead channel
      // (send() drops silently while reconnecting) must self-heal, not deadlock.
      this.netCourier?.arm(this.netPickCount, id, this.time.now);
      this.netPickCount += 1;
    }
    audio.pop();
    // The kid announces themself in their own voice as they run to the pennant.
    audio.say(kid.char.draftLine ?? `${kid.char.name}!`, kidVoice(kid.char), 'flush');

    this.phase = 'playerRun';
    this.refreshStatus();
    const teamLen = side === 'player' ? this.state.playerTeam.length : this.state.aiTeam.length;
    const slot = this.teamSpot(side, teamLen - 1);
    this.walkToTeam(kid, slot, () => {
      burst(this, slot.x, slot.y - 20, COLORS.gold, 10);
      this.afterPlayerPick();
    }, this.passplay || this.netDraft ? 1 : ANIM.PICK_RUN_SPEED);
  }

  private afterPlayerPick(): void {
    if (isDraftComplete(this.state)) {
      this.finishDraft();
      return;
    }
    if (this.passplay || this.netDraft) {
      // The other human's turn — back to the wall, no CPU theater. (Net: the
      // friend's pick arrives by wire and applies from the idle queue.)
      this.phase = 'idle';
      this.refreshStatus();
      return;
    }
    this.phase = 'cpuScan';
    this.refreshStatus();
    this.time.delayedCall(AI_PICK_DELAY_MS, () => this.cpuTurn());
  }

  /** Net: is the side on the clock THIS device's? */
  private myDraftTurn(): boolean {
    if (this.netDraft) {
      const mySide = activeSession()?.role === 'guest' ? 'ai' : 'player';
      return this.state.turn === mySide;
    }
    return this.state.turn === 'player' || this.passplay;
  }

  /** Net: apply the friend's wire pick — same walk, their pennant. */
  private applyRemotePick(id: string): void {
    this.clearHover();
    const kid = this.kids.get(id);
    const side = this.state.turn === 'player' ? 'player' : 'cpu';
    this.state = applyPick(this.state, id);
    this.netPickCount += 1;
    audio.pop();
    if (kid) audio.say(`${kid.char.name}!`, kidVoice(kid.char), 'chatter'); // droppable
    this.phase = 'cpuRun'; // reuse the walking phase; taps stay blocked
    this.refreshStatus();
    if (!kid) return;
    kid.idle?.stop();
    kid.img.y = 0;
    const teamLen = side === 'player' ? this.state.playerTeam.length : this.state.aiTeam.length;
    const slot = this.teamSpot(side, teamLen - 1);
    this.walkToTeam(kid, slot, () => {
      if (isDraftComplete(this.state)) {
        this.finishDraft();
        return;
      }
      this.phase = 'idle';
      this.refreshStatus();
    });
  }

  /** Net: the channel died or the picks diverged — no blame, back to title. */
  private netAbort(): void {
    dropSession();
    this.netDraft = false;
    audio.say('Good game!', commentatorProfile('A'), 'flush');
    this.scene.start('Schoolyard', { straightToDraft: false });
  }

  // --- CPU turn ---------------------------------------------------------------

  private cpuTurn(): void {
    if (this.phase !== 'cpuScan') return;
    const id = chooseAiPick(this.state, () => Math.random());

    const others = this.state.pool.filter((p) => p !== id);
    const stops: string[] = [];
    for (let i = 0; i < 3 && others.length > 0; i++) {
      stops.push(others[Math.floor(Math.random() * others.length)]);
    }
    stops.push(id);

    // A wandering "?" + spotlight while the CPU pretends to decide.
    const spot = this.add.ellipse(0, 0, 70, 22, 0xffffff, 0.25).setDepth(58).setVisible(false);
    const q = this.add
      .text(0, 0, '?', { fontFamily: FONT, fontSize: '34px', color: '#ffffff', fontStyle: '700' })
      .setOrigin(0.5, 1)
      .setStroke('#14202e', 6)
      .setDepth(59)
      .setVisible(false);

    let step = 0;
    const hop = () => {
      // AUTO can interrupt the scan mid-chain — bail before committing a pick.
      if (this.phase !== 'cpuScan') {
        spot.destroy();
        q.destroy();
        return;
      }
      const kid = this.kids.get(stops[step]);
      if (kid) {
        spot.setVisible(true).setPosition(kid.home.x, kid.home.y + 4);
        q.setVisible(true).setPosition(kid.home.x, kid.home.y - kid.home.h - 6);
        q.setScale(0.4);
        this.tweens.add({ targets: q, scale: 1, duration: 120, ease: 'Back.out' });
      }
      step += 1;
      if (step < stops.length) {
        this.time.delayedCall(ANIM.CPU_SCAN_HOP_MS, hop);
      } else {
        this.time.delayedCall(ANIM.CPU_SCAN_HOP_MS + 80, () => {
          spot.destroy();
          q.destroy();
          if (this.phase !== 'cpuScan') return;
          this.commitCpuPick(id);
        });
      }
    };
    hop();
  }

  private commitCpuPick(id: string): void {
    // Keep a recent wait tap visible across the scan-to-walk boundary.
    const kid = this.kids.get(id);
    this.state = applyPick(this.state, id);
    audio.pop();
    if (kid) audio.say(`${kid.char.name}!`, kidVoice(kid.char), 'chatter'); // droppable — never delays the draft
    this.phase = 'cpuRun';
    this.refreshStatus();
    if (!kid) return;
    kid.idle?.stop();
    kid.img.y = 0;
    floatingText(this, kid.home.x, kid.home.y - kid.home.h - 24, `CPU picks\n${kid.char.name}`, COLORS.red, 18);
    const slot = this.teamSpot('cpu', this.state.aiTeam.length - 1);
    this.walkToTeam(kid, slot, () => {
      if (isDraftComplete(this.state)) {
        this.finishDraft();
        return;
      }
      this.phase = 'idle';
      this.refreshStatus();
    }, ANIM.CPU_PICK_RUN_SPEED);
  }

  // --- Auto draft ---------------------------------------------------------------

  /** AUTO pressed: rapid-fire the rest of the draft. Safe in idle or cpuScan. */
  private startAutoDraft(): void {
    if (this.phase !== 'idle' && this.phase !== 'cpuScan') return;
    this.clearHover();
    this.phase = 'auto';
    this.autoBtn?.destroy();
    this.autoBtn = undefined;
    audio.pop();
    audio.say('Auto pick!', commentatorProfile('A'), 'flush');
    this.refreshStatus();
    // First pick waits one beat: a tap through an open stat card closes it on
    // pointerdown and lands here on pointerup, and the inspected kid needs
    // their ~150ms return-to-wall tween to finish before they can be drafted.
    this.time.delayedCall(ANIM.AUTO_PICK_STEP_MS, () => this.autoStep());
  }

  /** One auto pick for whoever's turn it is, then schedule the next. */
  private autoStep(): void {
    if (this.phase !== 'auto' || isDraftComplete(this.state)) return;
    const forPlayer = this.state.turn === 'player';
    const id = chooseBestPick(this.state, () => Math.random(), forPlayer || this.passplay ? neverSwings : undefined);
    this.state = applyPick(this.state, id);
    // NO recordPick — auto picks aren't human preference (see picklog.ts).
    this.refreshStatus();
    audio.pop();

    const kid = this.kids.get(id);
    const team = forPlayer ? 'player' : 'cpu';
    const idx = (forPlayer ? this.state.playerTeam : this.state.aiTeam).length - 1;
    if (kid) {
      // Walks overlap and durations vary with distance, so count them in and
      // out — the celebration waits for the LAST kid to land, not the last
      // one launched.
      this.autoWalkers += 1;
      this.walkToTeam(
        kid,
        this.teamSpot(team, idx),
        () => {
          this.autoWalkers -= 1;
          if (isDraftComplete(this.state) && this.autoWalkers === 0) this.finishDraft();
        },
        ANIM.AUTO_PICK_RUN_SPEED
      );
    }

    if (!isDraftComplete(this.state)) {
      this.time.delayedCall(ANIM.AUTO_PICK_STEP_MS, () => this.autoStep());
    } else if (!kid && this.autoWalkers === 0) {
      this.finishDraft(); // defensive: last pick's sprite missing
    }
  }

  // --- Walking to a team --------------------------------------------------------

  /** Where the n-th drafted kid stands in a team cluster. */
  private teamSpot(team: 'player' | 'cpu', idx: number): { x: number; y: number; h: number } {
    // Keep all nine in view when comparing a candidate with earlier picks.
    // Each side gets the space between the card edge and the canvas edge.
    const sideWidth = (GAME_WIDTH - DRAFT.CARD_W) / 2;
    const col = idx % 3;
    const offset = Math.round((col + 0.5) * sideWidth / 3);
    return {
      x: team === 'player' ? offset : GAME_WIDTH - offset,
      y: TEAM_Y[Math.floor(idx / 3)],
      h: 58,
    };
  }

  private walkToTeam(
    kid: YardKid,
    slot: { x: number; y: number; h: number },
    done: () => void,
    speedMult = 1
  ): void {
    kid.idle?.stop();
    kid.img.y = 0;
    kid.root.disableInteractive();
    kid.root.setDepth(70);
    kid.cycle = runCycle(this, kid.img, kid.char.id);
    kid.img.setFlipX(slot.x < kid.root.x);

    const dist = Math.hypot(slot.x - kid.root.x, slot.y - kid.root.y);
    const dur = Math.max(500, dist / 0.42) / speedMult;
    // Step down off the wall first if in the back row, then across.
    this.tweens.chain({
      targets: kid.root,
      tweens: [
        { y: kid.home.y === CURB_Y ? FRONT_Y : kid.root.y, duration: 140 / speedMult, ease: 'Quad.in' },
        { x: slot.x, y: slot.y, duration: dur, ease: 'Sine.inOut' },
      ],
      onComplete: () => {
        kid.cycle?.stop(true);
        kid.cycle = undefined;
        kid.img.setFlipX(false);
        // The hop owns both scale axes. Its landing must use bench size,
        // not the enlarged inspection pose that walked over from the wall.
        const scale = slot.h / kid.img.height;
        kid.root.setDepth(40 + 5 * TEAM_Y.indexOf(slot.y));
        squashHop(this, kid.img, { height: 10, baseScaleX: scale, baseScaleY: scale });
        done();
      },
    });
  }

  // --- Status & finish ------------------------------------------------------------

  private refreshStatus(): void {
    if (this.netSearching) return; // the 🔍 pill owns the status while reconnecting
    const mine = this.state.playerTeam.length;
    this.pillPulse?.stop();
    this.pillPulse = undefined;
    this.turnPill.container.setScale(1);
    if (isDraftComplete(this.state)) return;
    // Net: YOUR pick vs your FRIEND's — no CPU anywhere.
    if (this.netDraft) {
      const myTurn = this.myDraftTurn();
      const n = this.state.turn === 'player' ? mine : this.state.aiTeam.length;
      this.turnPill.setText(
        myTurn ? `YOUR PICK!  ${n}/${TEAM_SIZE}` : `FRIEND'S PICK…  ${n}/${TEAM_SIZE}`,
        myTurn ? COLORS.gold : 0xa0c8e8
      );
      if (this.phase === 'idle' && myTurn) {
        this.pillPulse = pulse(this, this.turnPill.container, { scale: 1.06, dur: 420 });
      }
      return;
    }
    // Pass-and-play: name the picking seat instead of YOUR/CPU.
    if (this.passplay && this.phase !== 'auto') {
      const p1 = this.state.turn === 'player';
      const n = p1 ? mine : this.state.aiTeam.length;
      this.turnPill.setText(`${p1 ? '1️⃣ P1' : '2️⃣ P2'} PICK!  ${n}/${TEAM_SIZE}`, p1 ? COLORS.gold : 0xd9a0e8);
      if (this.phase === 'idle') {
        this.pillPulse = pulse(this, this.turnPill.container, { scale: 1.06, dur: 420 });
      }
      return;
    }
    if (this.phase === 'idle' && this.state.turn === 'player') {
      this.clearHover();
      this.turnPill.setText(`YOUR PICK!  ${mine}/${TEAM_SIZE}`, COLORS.gold);
      this.pillPulse = pulse(this, this.turnPill.container, { scale: 1.06, dur: 420 });
    } else if (this.phase === 'inspect') {
      this.turnPill.setText(`YOUR PICK!  ${mine}/${TEAM_SIZE}`, COLORS.gold);
    } else if (this.phase === 'auto') {
      this.turnPill.setText('AUTO DRAFT!', COLORS.gold);
    } else {
      this.turnPill.setText('WAIT · CPU PICKING…', 0xe8a0a0);
    }
  }

  private finishDraft(): void {
    this.phase = 'done';
    this.pillPulse?.stop();
    this.turnPill.container.setScale(1);
    this.autoBtn?.destroy();
    this.autoBtn = undefined;
    this.clearHover();
    // Clear the curb as the two nines celebrate, so a completed draft
    // cannot be mistaken for another round of picks.
    for (const id of this.state.pool) {
      const kid = this.kids.get(id);
      if (!kid) continue;
      kid.root.disableInteractive();
      kid.idle?.stop();
      this.tweens.add({ targets: kid.root, alpha: 0, duration: 320 });
    }
    const next = this.registry.get('seasonDraft') ? 'RECESS WEEK!' : getMode() === 'main' ? 'NEXT · LINEUP' : 'PLAY BALL!';
    this.turnPill.setText(next, COLORS.gold);
    if (this.turnPill.container.input) this.turnPill.container.setInteractive();
    audio.cheer();
    confetti(this, 70);
    // Both clusters cheer, in a wave.
    const all = [...this.state.playerTeam, ...this.state.aiTeam];
    all.forEach((id, i) => {
      const kid = this.kids.get(id);
      if (!kid) return;
      this.time.delayedCall(ANIM.CHEER_WAVE_STAGGER_MS * (i % 9), () => {
        kid.img.setTexture(poseKey(id, 'cheer'));
        squashHop(this, kid.img, { height: 16 });
      });
    });
    this.time.delayedCall(1300, () => {
      if (this.netDraft && this.netCourier?.unacked()) {
        // The friend hasn't confirmed our last pick — hold the yard while the
        // courier retransmits (update() exits the moment the ack lands; the
        // staleness → 'gone' chain is the no-blame abort if they're truly gone).
        this.netFinishPending = true;
        this.turnPill.setText('🔍 FINDING YOUR FRIEND…', 0xa0c8e8);
        return;
      }
      this.beginExitFade();
    });
  }

  /** The cheer ceremony is over and (net) the last pick is acked — leave. */
  private beginExitFade(): void {
    this.cameras.main.fadeOut(280, 0x43, 0x4a, 0x52);
    this.time.delayedCall(300, () => {
      // A season draft rolls into Recess Week instead of a one-off game.
      if (this.registry.get('seasonDraft')) {
        this.registry.remove('seasonDraft');
        const identity = getTeamIdentity() ?? { color: 0, logo: 0 };
        saveSeason(
          newSeason(this.state.playerTeam, identity, ROSTER.map((c) => c.id), () => Math.random())
        );
        this.scene.start('Season');
        return;
      }
      if (this.netDraft) {
        // Net: both devices built the same teams pick-by-pick; identities came
        // from the lobby. CLASSIC: each device edits its OWN lineup next.
        const ids = this.registry.get('netIdentities') as
          | { away: TeamIdentity; home: TeamIdentity }
          | undefined;
        const next = getMode() === 'main' ? 'Lineup' : 'Game';
        const go = () =>
          this.scene.start(next, {
            playerTeam: this.state.playerTeam,
            aiTeam: this.state.aiTeam,
            identity: ids?.away,
            rival: ids?.home,
            matchType: 'net',
            netRole: activeSession()?.role ?? 'host',
          });
        // Kid mode skips the Lineup screen, and that screen is where jerseys
        // get baked — so bake them HERE, while this scene is still ticking the
        // session and acking the friend's last pick. (GameScene.preload would
        // catch them too, but a scene that is loading has no update(): the
        // device goes silent for the whole bake and the friend's end calls the
        // channel lost.)
        if (next === 'Game' && ids) {
          const bake = (team: string[], identity: TeamIdentity) =>
            queueTeamTextures(
              this,
              team.map(getCharacter),
              { color: identity.color, logo: TEAM_LOGOS[identity.logo].icon },
              teamSuffix(identity.color, identity.logo)
            );
          bake(this.state.playerTeam, ids.away);
          bake(this.state.aiTeam, ids.home);
          this.load.start();
          if (this.load.isLoading()) {
            this.load.once('complete', go);
            return;
          }
        }
        go();
        return;
      }
      this.openDraftedTeams();
    });
  }

  private openDraftedTeams(): void {
    // CLASSIC gets the lineup screen. Kid mode uses automatic defaults.
    this.scene.start(getMode() === 'main' ? 'Lineup' : 'Game', {
      playerTeam: this.state.playerTeam,
      aiTeam: this.state.aiTeam,
      matchType: this.passplay ? 'passplay' : 'solo',
    });
  }
}
