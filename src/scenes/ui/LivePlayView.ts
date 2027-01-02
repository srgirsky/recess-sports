// ---------------------------------------------------------------------------
// The live-play VIEW: every sprite the live-play sim owns (fielders, runner
// tokens, the ball + shadow, the steering spotlight, base rings, the throw-
// charge meter, the GO banner) and the render pass that places them each
// frame. Strictly sim-blind: it receives LivePlayState values and never calls
// stepLivePlay/finishLivePlay — GameScene stays the controller (it steps the
// sim, drains events for stats/juice, and owns all input state; the view only
// DRAWS from it via the accessor closures in LivePlayViewDeps).
//
// Extracted verbatim from GameScene so the guest renderer in two-device play
// can drive the exact same sprites from streamed ReplayFrames.
// ---------------------------------------------------------------------------

import { alignedSpot, type Alignment } from '../../systems/alignment';
import Phaser from 'phaser';
import {
  GAME_WIDTH,
  COLORS,
  ERRORS,
  ANIM,
  FX,
  LIVE,
  KID_SIZE,
  HUD,
} from '../../config';
import type { VenueDef } from '../../data/venues';
import {
  HOME,
  basePos,
  dist,
  DEFAULT_GEOMETRY,
  type FieldGeometry,
  type PositionId,
  type Vec,
} from '../../systems/geometry';
import type { LiveParams } from '../../systems/mode';
import { extraBaseAdvice, type LivePlayState, type LiveEvent } from '../../systems/liveplay';
import { project, depthScale } from '../../art/projection';
import { poseKey } from '../../art/textureFactory';
import { idleBob, squashHop, groundShadow, runCycle, reactPose } from '../../ui/anim';
import { screenShake, burst, floatingText } from '../../ui/effects';
import { bagName, kidRunPrompt, pathPrompt, throwBand } from './classicCues';
import { row } from '../../ui/layout';
import { overlaps, type Box } from '../../ui/layoutMath';
import { FONT, pill } from '../../ui/theme';
import { getCharacter } from '../../data/characters';
import * as audio from '../../systems/audio';
import { commentatorProfile } from '../../systems/voices';

/** One on-screen kid the live play can move (fielder or runner). */
export interface LiveSprite {
  container: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  charId: string;
  cycle: { stop(restoreStand?: boolean): void } | null;
  lastX: number;
  /** Sprite height at the plate; the projection shrinks it with depth. */
  baseH: number;
}

const RUNNER_H = KID_SIZE.RUNNER_H; // runner sprite height

/** Accessor closures back into scene-owned state the view must draw from. */
export interface LivePlayViewDeps {
  /** The shared mound sprite — owned by the scene's pitch ceremony. */
  pitcherSprite: () => Phaser.GameObjects.Image | undefined;
  /** Route screen-space prompts and the throw meter onto the UI camera. */
  pin: (o: Phaser.GameObjects.Container | Phaser.GameObjects.Graphics) => void;
  /** Venue look, for the carom burst color. */
  look: VenueDef['look'];
  wakeSkyline: (hitX: number) => void;
}

/** Per-play sprite setup payload for beginPlay. */
export interface BeginPlayOpts {
  /** The scene's settled runner tokens (keyed by base) — wrapped into live sprites. */
  runnerTokens: Map<number, Phaser.GameObjects.Container>;
  /** The batter's fresh runner token (scene-made — makeRunner is ceremony-shared). */
  batterToken: Phaser.GameObjects.Container;
  batterId: string;
  /** Main mode: the bases are the controls (rings), else the big GO prompt. */
  manualBaserunning: boolean;
  /** First play of this kind this game — speak the one-shot coach line. */
  firstPlay: boolean;
  /** Net guest spectating the other player's play: no tappable prompts. */
  prompts?: boolean;
}

// The initial paint and spoken tip precede the first simulation step.
// With two outs a catch ends the half, so runners can go immediately.
function flyRisk(s: LivePlayState): boolean {
  return s.ball.phase === 'flight' && s.outsBefore < 2 && !s.flyCaught;
}

export class LivePlayView {
  private fielderSprites: LiveSprite[] = []; // parallel to assignment
  private liveRunnerSprites = new Map<string, LiveSprite>();
  private liveCalls: Phaser.GameObjects.Text[] = [];
  // A catch and the batter out are two sim events for one visible play.
  // Pair the two event texts into one call, preserving the seeded draw order.
  private catchCall?: Phaser.GameObjects.Text;
  private catchIcon?: Phaser.GameObjects.Text;
  private liveBall?: Phaser.GameObjects.Arc;
  private liveBallShadow?: Phaser.GameObjects.Ellipse;
  private lastTrailAt = 0; // spawn gate for the live-ball streak dots
  private activeMarker?: Phaser.GameObjects.Ellipse;
  private nameBubble?: Phaser.GameObjects.Container;
  private nameBubbleBg?: Phaser.GameObjects.Graphics;
  private nameBubbleText?: Phaser.GameObjects.Text;
  private nameAnchor: Vec = { x: 0, y: 0 };
  private nameBubbleFor = -1; // fielder index the bubble currently names
  private activeGlow?: Phaser.GameObjects.Ellipse;
  /** Gold chevron bobbing over the controlled fielder (bob tween on the child). */
  private chevron?: Phaser.GameObjects.Container;
  /** The Backyard steering capsule: chaser → ball, redrawn every frame. */
  private steerCapsule?: Phaser.GameObjects.Graphics;
  /** Landing-preview ring, visible while a hit hangs in the air. */
  private landingRing?: Phaser.GameObjects.Arc;
  private baseRings: Array<Phaser.GameObjects.Arc | Phaser.GameObjects.Ellipse> = [];
  private chargeMeter?: Phaser.GameObjects.Graphics;
  private runPaths?: Phaser.GameObjects.Graphics;
  private pathCue?: ReturnType<typeof pill>;
  /** The view's copy of the defensive assignment (sim order, index 0 = P). */
  private assignment: Array<{ position: PositionId; charId: string }> = [];
  /** Where the defence stands between plays (the positioning pad's preset). */
  private alignment: Alignment = 'normal';
  private geo: FieldGeometry = DEFAULT_GEOMETRY;

  constructor(
    private scene: Phaser.Scene,
    private deps: LivePlayViewDeps
  ) {}

  /**
   * Stand the defending team's nine kids at their positions for this half.
   * Index 0 is always the pitcher (rendered by the existing mound sprite);
   * the other eight get fresh container sprites. The SIM moves these — the
   * scene must never tween them during a live play.
   */
  buildDefense(assignment: Array<{ position: PositionId; charId: string }>): void {
    for (const f of this.fielderSprites) {
      f.cycle?.stop(false); // kill the texture-swap timer BEFORE the image dies
      f.cycle = null;
      if (f.container !== (this.deps.pitcherSprite() as unknown)) f.container.destroy();
    }
    this.fielderSprites = [];
    this.assignment = assignment;

    assignment.forEach((a, i) => {
      if (i === 0) return; // the mound sprite plays P
      const p = alignedSpot(a.position, this.alignment, this.geo);
      const q = project(p);
      const ds = depthScale(p);
      const c = this.scene.add.container(q.x, q.y).setDepth(26);
      const shadow = groundShadow(this.scene, 0, 3, 40 * ds);
      // Fielders wait in the ready crouch, gloves out.
      const img = this.scene.add.image(0, 0, poseKey(a.charId, 'ready')).setOrigin(0.5, 0.95);
      const baseH = KID_SIZE.FIELDER_H;
      img.setScale((baseH * ds) / img.height);
      c.add([shadow, img]);
      idleBob(this.scene, img, { amp: 3, dur: 1000 + i * 90 }); // bob the IMAGE — the sim owns the container
      this.fielderSprites.push({ container: c, img, charId: a.charId, cycle: null, lastX: q.x, baseH });
    });
  }

  /**
   * The positioning pad moved the defence: trot everyone to their new spot.
   * Only ever called between plays — mid-play the sim owns these sprites.
   * `trot: false` just records it, for a defence about to be rebuilt.
   */
  setAlignment(alignment: Alignment, geo: FieldGeometry, trot = true): void {
    this.alignment = alignment;
    this.geo = geo;
    if (!trot) return;
    this.assignment.forEach((a, i) => {
      const spr = this.fielderSpriteAt(i);
      if (!spr) return;
      const q = project(alignedSpot(a.position, alignment, geo));
      this.scene.tweens.killTweensOf(spr.container);
      this.scene.tweens.add({ targets: spr.container, x: q.x, y: q.y, duration: 380, ease: 'Sine.inOut' });
    });
  }

  /** A wrapper so index 0 (the pitcher) resolves to the mound sprite. */
  private fielderSpriteAt(i: number): LiveSprite | undefined {
    if (i === 0) return undefined; // handled specially via pitcherSprite
    return this.fielderSprites[i - 1];
  }

  /** These calls follow the live clock. None belongs on the rewound field. */
  liveCall(x: number, y: number, label: string, color: number, size: number): Phaser.GameObjects.Text {
    const call = floatingText(this.scene, x, y, label, color, size);
    this.liveCalls.push(call);
    return call;
  }

  /**
   * The visual verbs for one sim event: SFX, pops, shakes, floating text,
   * reaction poses, and the out/score runner send-offs. The controller keeps
   * the drain loop and its bookkeeping (highlights, stats, booth calls).
   */
  reactTo(e: LiveEvent, s: LivePlayState): void {
    switch (e.t) {
      case 'catch': {
        audio.pop();
        const bq = project(s.ball.pos);
        const name = getCharacter(e.fielder).name.split(' ')[0].toUpperCase();
        const x = Phaser.Math.Clamp(bq.x, 170, GAME_WIDTH - 170);
        this.catchCall = this.liveCall(x + 20, Math.max(85, bq.y - 40), `CAUGHT BY ${name}!`, COLORS.gold, 24);
        if (s.mode === 'defense') audio.cheer();
        // The catcher's glove-up beat.
        const cspr = this.fielderSprites.find((f) => f.charId === e.fielder);
        if (cspr && cspr.img.active) {
          cspr.cycle?.stop(false);
          cspr.cycle = null;
          reactPose(this.scene, cspr.img, e.fielder, 'catch', { holdMs: ANIM.ACTION_HOLD_MS, restoreTo: poseKey(cspr.charId, 'stand') });
        }
        break;
      }
      case 'pickup':
        audio.pop();
        break;
      case 'land': {
        const lq = project(s.ball.pos);
        this.deps.wakeSkyline(lq.x);
        burst(this.scene, lq.x, lq.y, this.deps.look.asphalt ? 0x9bd9ff : this.deps.look.grassDark, 6);
        // Chalk ring marking the landing spot — reads at a glance where the
        // ball came down even if you were watching your runner.
        const ring = this.scene.add.ellipse(lq.x, lq.y, 26, 11).setStrokeStyle(4, COLORS.white, 0.85).setDepth(13);
        this.scene.tweens.add({
          targets: ring,
          scaleX: 2.1,
          scaleY: 2.1,
          alpha: 0,
          duration: FX.LAND_RING_MS,
          ease: 'Quad.out',
          onComplete: () => ring.destroy(),
        });
        break;
      }
      case 'bonk': {
        const kq = project(s.ball.pos);
        this.deps.wakeSkyline(kq.x);
        const apples = this.deps.look.landmark === 'barn';
        this.liveCall(kq.x, kq.y - 40, apples ? 'BONK! 🍎' : 'BONK! 🌳', COLORS.white, 26);
        burst(this.scene, kq.x, kq.y - 20, apples ? 0xe54b36 : 0x529a49, 8);
        audio.pop();
        break;
      }
      case 'carom': {
        const cq = project(s.ball.pos);
        this.deps.wakeSkyline(cq.x);
        this.liveCall(cq.x, cq.y - 36, 'OFF THE WALL!', COLORS.gold, 26);
        burst(this.scene, cq.x, cq.y - 12, this.deps.look.fenceTrim, 8);
        screenShake(this.scene, 2);
        audio.pop();
        break;
      }
      case 'error': {
        const label = e.kind === 'wild' ? 'WILD THROW!' : e.kind === 'drop' ? 'DROPPED IT!' : 'BOBBLED!';
        const eq = project(s.ball.pos);
        this.liveCall(eq.x, eq.y - 44, label, COLORS.red, 28);
        screenShake(this.scene, 3);
        audio.whiff();
        // The flustered kid wears it on their face for the fumble beat.
        const fspr = this.fielderSprites.find((f) => f.charId === e.fielder);
        if (fspr && !fspr.cycle && fspr.img.active) {
          reactPose(this.scene, fspr.img, e.fielder, 'upset');
        }
        // An error by the CPU while your kids run = a gift. Cheer it.
        if (s.mode === 'offense') audio.cheer();
        break;
      }
      case 'throw': {
        audio.pitchWoosh();
        this.hideBaseRings();
        // The thrower whips through the release pose, facing the target bag.
        const tspr = e.fielder ? this.fielderSprites.find((f) => f.charId === e.fielder) : undefined;
        if (tspr && tspr.img.active) {
          tspr.cycle?.stop(false);
          tspr.cycle = null;
          tspr.img.setFlipX(project(basePos(e.toBase)).x < tspr.container.x);
          reactPose(this.scene, tspr.img, e.fielder!, 'throw', { holdMs: ANIM.ACTION_HOLD_MS, restoreTo: poseKey(tspr.charId, 'stand') });
        }
        break;
      }
      case 'relay': {
        // Same release read as a throw, aimed at a TEAMMATE. Deliberately does
        // NOT light the base rings: a relay is not a play at a bag, and showing
        // rings would tell the player a runner is in danger when nobody is.
        audio.pitchWoosh();
        const rspr = e.fielder ? this.fielderSprites.find((f) => f.charId === e.fielder) : undefined;
        const dst = this.fielderSprites.find((f) => f.charId === e.to);
        if (rspr && rspr.img.active) {
          rspr.cycle?.stop(false);
          rspr.cycle = null;
          if (dst) rspr.img.setFlipX(dst.container.x < rspr.container.x);
          reactPose(this.scene, rspr.img, e.fielder!, 'throw', {
            holdMs: ANIM.ACTION_HOLD_MS,
            restoreTo: poseKey(rspr.charId, 'stand'),
          });
        }
        break;
      }
      case 'out': {
        const call = this.catchCall;
        if (call?.active && s.runners.some(r => r.isBatter && r.charId === e.runner)) {
          // The batter was retired by the catch itself, not at first.
          this.catchIcon = this.liveCall(call.x - call.width / 2 - 22, call.y, '🧤', COLORS.gold, 28);
        } else {
          const p = project(basePos(e.base));
          this.catchIcon?.destroy();
          this.catchIcon = undefined;
          this.catchCall?.destroy();
          this.catchCall = undefined;
          this.liveCall(p.x, p.y - 46, `OUT AT ${bagName(e.base)}!`, COLORS.red, 28);
          if (s.mode === 'defense') audio.cheer();
        }
        screenShake(this.scene, 4);
        if (s.mode === 'offense') audio.whiff();
        const spr = this.liveRunnerSprites.get(e.runner);
        if (spr) {
          spr.cycle?.stop(false);
          spr.cycle = null;
          // Fade but DON'T destroy — a replay may need them back; the
          // settle sweep disposes of everyone off-base.
          this.scene.tweens.add({
            targets: spr.container,
            alpha: 0,
            y: spr.container.y - 10,
            duration: 320,
            delay: 120,
          });
        }
        break;
      }
      case 'score': {
        burst(this.scene, HOME.x, HOME.y - 20, COLORS.gold, 14);
        audio.cheer();
        this.liveCall(HOME.x, HOME.y - 60, '+1', COLORS.gold, 34);
        const spr = this.liveRunnerSprites.get(e.runner);
        if (spr) {
          spr.cycle?.stop(true);
          spr.cycle = null;
          squashHop(this.scene, spr.img, { height: 18 });
          this.scene.time.delayedCall(480, () => spr.container.setAlpha(0)); // sweep disposes at settle
        }
        break;
      }
      case 'dive': {
        const dq = project(s.fielders[s.active].pos);
        burst(this.scene, dq.x, dq.y + 4, COLORS.dirt, 5);
        audio.pitchWoosh();
        break;
      }
      case 'diveMiss': {
        const mq = project(s.fielders[s.active].pos);
        this.liveCall(mq.x, mq.y - 40, 'JUST MISSED!', COLORS.white, 24);
        burst(this.scene, mq.x, mq.y + 2, COLORS.dirt, 8);
        break;
      }
      case 'safe':
      case 'run':
      case 'playOver':
        break;
    }
  }

  /** Sprite setup for a fresh live play (the sim state was just created). */
  beginPlay(state: LivePlayState, opts: BeginPlayOpts): void {
    // The sim owns the pitcher's body now — stop his breathing/windup tweens.
    const pitcher = this.deps.pitcherSprite();
    if (pitcher) {
      this.scene.tweens.killTweensOf(pitcher);
      pitcher.setAngle(0);
    }

    // The batter becomes a runner token at home; existing runners keep theirs.
    this.liveRunnerSprites = new Map();
    for (const token of opts.runnerTokens.values()) {
      const img = token.getAt(1) as Phaser.GameObjects.Image;
      const id = token.getData('id') as string;
      this.liveRunnerSprites.set(id, { container: token, img, charId: id, cycle: null, lastX: token.x, baseH: RUNNER_H });
    }
    this.liveRunnerSprites.set(opts.batterId, {
      container: opts.batterToken,
      img: opts.batterToken.getAt(1) as Phaser.GameObjects.Image,
      charId: opts.batterId,
      cycle: null,
      lastX: opts.batterToken.x,
      baseH: RUNNER_H,
    });

    // Ball + shadow, sim-positioned every frame.
    this.liveBallShadow = this.scene.add.ellipse(HOME.x, HOME.y, 16, 6, COLORS.ink, 0.3).setDepth(14);
    this.liveBall = this.scene.add.circle(HOME.x, HOME.y - 10, 9, COLORS.white).setStrokeStyle(2, COLORS.ink).setDepth(42);

    // Landing preview (both modes — runners read the drop spot too): a pulsing
    // ring at the sim's predicted landing point while the hit hangs in the air.
    const M = FX.LIVE_MARKER;
    this.landingRing = this.scene.add
      .circle(0, 0, M.RING_R)
      .setStrokeStyle(4, COLORS.white, 0.9)
      .setDepth(13)
      .setVisible(false);
    this.scene.tweens.add({
      targets: this.landingRing,
      scale: M.RING_PULSE_SCALE,
      duration: M.RING_PULSE_MS,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.inOut',
    });

    if (state.mode === 'defense') {
      // Spotlight the kid you steer (all created PROJECTED — render moves them
      // in projected space every frame).
      const chaser = project(state.fielders[state.active].pos);
      this.activeGlow = this.scene.add
        .ellipse(chaser.x, chaser.y + 4, 74, 28, COLORS.gold, 0.18)
        .setDepth(24);
      this.activeMarker = this.scene.add
        .ellipse(chaser.x, chaser.y + 4, 52, 20)
        .setStrokeStyle(4, COLORS.gold)
        .setDepth(25);
      this.scene.tweens.add({ targets: this.activeMarker, alpha: 0.45, duration: 380, yoyo: true, repeat: -1 });
      // The "YOU" chevron over their head, bobbing on its child so render owns
      // the container's sim-driven position.
      this.chevron = this.scene.add.container(chaser.x, chaser.y).setDepth(27);
      const tri = this.scene.add
        .triangle(0, 0, 0, 0, M.CHEVRON_H, 0, M.CHEVRON_H / 2, M.CHEVRON_H * 0.85, COLORS.gold)
        .setStrokeStyle(2, 0x26333f, 1)
        .setOrigin(0.5, 0.5);
      this.chevron.add(tri);
      this.scene.tweens.add({
        targets: tri,
        y: M.CHEVRON_BOB,
        duration: 340,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      });
      // BB2001-style name bubble trailing the controlled kid. The Text is
      // created HERE, once per play (its canvas-texture key draws Math.random
      // — a fixed point in the seeded stream); chaser switches only setText,
      // which re-renders the same canvas and never touches the rng.
      this.nameBubbleBg = this.scene.add.graphics();
      this.nameBubbleText = this.scene.add
        .text(0, 0, '', { fontFamily: FONT, fontSize: '15px', color: '#fff6e0', fontStyle: '700' })
        .setOrigin(0.5);
      this.nameBubble = this.scene.add
        .container(chaser.x, chaser.y + M.NAME.DY, [this.nameBubbleBg, this.nameBubbleText])
        .setDepth(26)
        .setAlpha(0.92);
      this.nameBubbleFor = -1;
      // The steering capsule (chaser → ball), redrawn per frame in render().
      this.steerCapsule = this.scene.add.graphics().setDepth(24);
      if (opts.firstPlay && opts.prompts !== false) {
        audio.say(state.ball.phase === 'flight' ? 'You can help! Drag to the white ring.' : 'You can help! Drag to the ball.', commentatorProfile('A'), 'flush');
      }
    } else if (opts.prompts !== false) {
      const manual = opts.manualBaserunning;
      if (manual) {
        // The bases are controls. A deliberate early tap can still queue a turn.
        this.showBaseRings();
        this.runPaths = this.scene.add.graphics().setDepth(23);
      }
      const wait = flyRisk(state);
      const prompt = manual ? pathPrompt(undefined, state.runners, wait) : kidRunPrompt(wait, false);
      this.pathCue = pill(this.scene, GAME_WIDTH / 2, HUD.STRIP.TOP - 28, prompt, {
        fill: COLORS.gold, fontSize: manual ? 19 : 28, maxW: 490,
      });
      const { container } = this.pathCue;
      container.setDepth(95);
      this.deps.pin(container);
      this.scene.tweens.add({ targets: container, scale: manual ? 1.06 : 1.07, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      if (opts.firstPlay) {
        const tip = wait ? 'Fly ball! Wait for it to land.'
          : manual ? 'Tap the path to go. Tap the old base to stay or turn back.' : 'Run! Tap to take the next base!';
        audio.say(tip, commentatorProfile('A'), 'flush');
      }
    }
  }

  private updatePathCue(prompt: string, color = COLORS.gold): void {
    if (!this.pathCue || this.pathCue.label.text === prompt) return;
    this.pathCue.setText(prompt, color);
    row([this.pathCue.container], { centerX: GAME_WIDTH / 2, y: HUD.STRIP.TOP - 28 });
  }

  /** Place everything the sim owns for this frame (live loop AND replay). */
  render(s: LivePlayState, params?: LiveParams): void {
    // Fielders (index 0 = the mound pitcher sprite).
    s.fielders.forEach((f, i) => {
      const q = project(f.pos);
      if (i === 0) {
        this.deps.pitcherSprite()?.setPosition(q.x, q.y);
        return;
      }
      const spr = this.fielderSpriteAt(i);
      if (!spr) return;
      // Mid-dive (or face-down after a whiff): the dive pose owns the sprite.
      if (f.diveUntil !== undefined || f.diveDown) {
        spr.cycle?.stop(false);
        spr.cycle = null;
        const key = poseKey(f.charId, 'dive');
        if (spr.img.texture.key !== key) spr.img.setTexture(key);
        spr.img.setFlipX(project(s.ball.pos).x < q.x);
        // depthScale takes a LOGICAL point. Passing the projected q worked only
        // while project() was the identity in y; with a field zoom it reads the
        // depth off a screen row and sizes the diver wrong.
        spr.img.setScale((spr.baseH * depthScale(f.pos)) / spr.img.height);
        spr.container.setPosition(q.x, q.y);
        return;
      }
      // Fresh off a dive: make sure the stand texture is back.
      if (spr.img.texture.key === poseKey(f.charId, 'dive') && !spr.cycle) {
        spr.img.setTexture(poseKey(f.charId, 'stand'));
      }
      this.moveLiveSprite(spr, q.x, q.y, f.pos);
    });

    // Show which path each runner can take, even while the old bag is
    // hidden under a runner. Redraw from the sim so a hold stops the cue.
    if (this.runPaths) {
      const g = this.runPaths.clear();
      const queued = s.runners.filter(r => r.queued && !r.done && !r.returning && !r.tagging && r.to < 4);
      const advice = params ? extraBaseAdvice(s, params) : undefined;
      const pathColor = advice?.risky ? 0xff9862 : 0x8aff91;
      this.baseRings.forEach((ring, i) => ring.setStrokeStyle(
        advice?.base === i + 1 ? 9 : 5, advice?.base === i + 1 ? pathColor : COLORS.gold, 0.95
      ));
      const prompt = pathPrompt(queued[0]?.to, s.runners, flyRisk(s),
        s.flyCaught || !!this.catchCall, advice);
      this.updatePathCue(prompt, queued.length || advice ? pathColor : COLORS.gold);
      for (const r of queued) {
        const a = project(basePos(r.to)), b = project(basePos(r.to + 1));
        g.lineStyle(8, COLORS.ink, 0.85).lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(5, pathColor, 1).lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(6, pathColor, 1).strokeCircle(b.x, b.y, 23);
      }
      for (const r of s.runners) {
        if (r.done !== null || r.returning || r.tagging) continue;
        // Show the recommended leg while the batter is still racing to
        // first. The same path already accepts a tap to round the bag.
        const advised = advice && advice.base === r.to + 1 && r.from <= r.to;
        const from = advised ? r.to : Math.min(r.from, r.to);
        if (from < 1 || from > 3) continue;
        const a = project(basePos(from));
        const b = project(basePos(from + 1));
        if (advised && !r.queued) {
          // Dashes invite a tap. The solid line above confirms the order.
          const dx = (b.x - a.x) / 11, dy = (b.y - a.y) / 11;
          for (let i = 2; i < 9; i++) {
            const x = a.x + dx * i, y = a.y + dy * i;
            g.lineStyle(9, COLORS.ink, 0.8).lineBetween(x, y, x + dx * 0.6, y + dy * 0.6);
            g.lineStyle(5, pathColor, 1).lineBetween(x, y, x + dx * 0.6, y + dy * 0.6);
          }
        }
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const x = (a.x + b.x) / 2;
        const y = (a.y + b.y) / 2;
        for (const [width, color] of [[10, COLORS.ink], [6, advice?.base === from + 1 ? pathColor : r.hold ? COLORS.gold : 0x8aff91]]) {
          g.lineStyle(width, color, 0.95);
          for (const offset of [-0.7, 0.7]) {
            g.lineBetween(x, y, x - 15 * Math.cos(angle + offset), y - 15 * Math.sin(angle + offset));
          }
        }
      }
    } else if (this.pathCue) {
      this.updatePathCue(kidRunPrompt(flyRisk(s), s.flyCaught || !!this.catchCall));
    }

    // Runners. Done runners are scene-owned again (their exit animations —
    // fade on an out, hop on a score — must not be fought or their run cycle
    // restarted on a dying sprite).
    for (const r of s.runners) {
      if (r.done !== null) continue;
      const spr = this.liveRunnerSprites.get(r.charId);
      if (!spr || !spr.container.active) continue;
      // A runner closing on a bag with the ball bearing down HITS THE DIRT.
      const contested =
        r.to !== r.from &&
        r.progress > 0.72 &&
        ((s.ball.phase === 'thrown' &&
          s.ball.throw?.target.kind === 'base' &&
          s.ball.throw.target.base === r.to) ||
          (s.ball.phase === 'held' &&
            s.ball.heldBy !== null &&
            dist(s.fielders[s.ball.heldBy].pos, basePos(r.to)) < 70));
      if (contested) {
        spr.cycle?.stop(false);
        spr.cycle = null;
        spr.img.setTexture(poseKey(r.charId, 'slide'));
        const q = project(r.pos);
        spr.img.setFlipX(project(basePos(r.to)).x < spr.container.x);
        spr.container.setPosition(q.x, q.y - 6);
        continue;
      }
      const q = project(r.pos);
      this.moveLiveSprite(spr, q.x, q.y - 6, r.pos);
    }

    // Ball: lift by arc height; the shadow stays on the ground plane.
    if (this.liveBall && this.liveBallShadow) {
      const b = s.ball;
      if (b.phase === 'held' && b.heldBy !== null) {
        const hq = project(s.fielders[b.heldBy].pos);
        this.liveBall.setPosition(hq.x + 12, hq.y - 34).setScale(1).setVisible(true);
        this.liveBallShadow.setVisible(false);
      } else {
        const bq = project(b.pos);
        const lift = b.height * (b.phase === 'thrown' ? 46 : 92);
        // A high ball is nearer the camera: swell it, and thin its shadow.
        this.liveBall.setPosition(bq.x, bq.y - 10 - lift).setScale(1 + b.height * 0.35).setVisible(true);
        this.liveBallShadow.setPosition(bq.x, bq.y).setVisible(true);
        this.liveBallShadow.setScale(1 - b.height * 0.45).setAlpha(1 - b.height * 0.45);
        // Streak dots behind an airborne ball (visual only — never the sim's).
        if (b.height >= FX.HIT_TRAIL_MIN_H && this.scene.time.now - this.lastTrailAt >= FX.HIT_TRAIL_EVERY_MS) {
          this.lastTrailAt = this.scene.time.now;
          const dot = this.scene.add
            .circle(this.liveBall.x, this.liveBall.y, 5 * this.liveBall.scale, COLORS.white, 0.45)
            .setDepth(41);
          this.scene.tweens.add({
            targets: dot,
            alpha: 0,
            scale: 0.4,
            duration: FX.HIT_TRAIL_LIFE_MS,
            onComplete: () => dot.destroy(),
          });
        }
      }
    }

    // The steering spotlight + chevron follow the chaser.
    if (this.activeMarker) {
      const cq = project(s.fielders[s.active].pos);
      this.activeMarker.setPosition(cq.x, cq.y + 4);
      this.activeGlow?.setPosition(cq.x, cq.y + 4);
      const chaserSpr = s.active === 0 ? this.deps.pitcherSprite() : this.fielderSpriteAt(s.active)?.img;
      const headY = cq.y - (chaserSpr?.displayHeight ?? 60) - 14;
      this.chevron?.setPosition(cq.x, headY);
      this.placeFielderName(s, cq, headY);
    }

    // The Backyard steering capsule: your fielder → where the ball will be
    // (the predicted landing while it flies, the ball itself once it's down).
    // Loose ball only — it vanishes the moment someone holds or throws it.
    if (this.steerCapsule) {
      const g = this.steerCapsule;
      g.clear();
      const loose = s.ball.phase === 'flight' || s.ball.phase === 'rolling';
      if (loose) {
        const M = FX.LIVE_MARKER;
        const from = project(s.fielders[s.active].pos);
        const target = s.ball.phase === 'flight' ? s.launch.landing : s.ball.pos;
        const to = project(target);
        // Width follows the LOGICAL midpoint, not the projected one — same
        // rule as every other depthScale call here.
        const w = M.CAPSULE_W * depthScale({
          x: (s.fielders[s.active].pos.x + target.x) / 2,
          y: (s.fielders[s.active].pos.y + target.y) / 2,
        });
        // Alpha-stepped segments: bright at the fielder, fading toward the ball.
        for (let i = 0; i < M.CAPSULE_SEGMENTS; i++) {
          const t0 = i / M.CAPSULE_SEGMENTS;
          const t1 = (i + 1) / M.CAPSULE_SEGMENTS;
          g.lineStyle(w, COLORS.gold, M.CAPSULE_ALPHA * (1 - i / M.CAPSULE_SEGMENTS) + 0.12);
          g.beginPath();
          g.moveTo(from.x + (to.x - from.x) * t0, from.y + 4 + (to.y - from.y) * t0);
          g.lineTo(from.x + (to.x - from.x) * t1, from.y + 4 + (to.y - from.y) * t1);
          g.strokePath();
        }
      }
    }

    // Landing preview while the hit hangs; the post-land chalk ring takes over.
    if (this.landingRing) {
      const inFlight = s.ball.phase === 'flight';
      this.landingRing.setVisible(inFlight);
      if (inFlight) {
        const lq = project(s.launch.landing);
        this.landingRing.setPosition(lq.x, lq.y);
      }
    }
  }

  /** Preview the release band alongside the instructions before a press.
   * Keep it fixed in the HUD while charging, clear of every fielder's face. */
  showThrowMeter(power: number, errors: boolean, y: number, decisionLeft = 0): void {
    if (!this.chargeMeter) {
      this.chargeMeter = this.scene.add.graphics().setDepth(95);
      this.deps.pin(this.chargeMeter);
    }
    const g = this.chargeMeter.clear().setPosition(HUD.SPEND_COL.X, y);
    const p = Phaser.Math.Clamp(power, 0, 1);
    if (decisionLeft > 0) {
      // A countdown dial reads differently from the horizontal charge bar.
      const top = -Math.PI / 2;
      g.fillStyle(COLORS.ink, 0.95).fillCircle(0, 0, 21);
      g.lineStyle(5, COLORS.gold, 1).beginPath()
        .arc(0, 0, 15, top, top + 2 * Math.PI * decisionLeft, false).strokePath();
      g.lineStyle(3, COLORS.white, 1).lineBetween(0, -10, 0, 0).lineBetween(0, 0, 7, 0);
      return;
    }
    const width = 160;
    const x = (fraction: number) => width * (fraction - 0.5);
    g.fillStyle(COLORS.ink, 0.95).fillRoundedRect(x(0) - 6, -13, width + 12, 26, 8);
    // The marker travels over a fixed green band. When Oopsies are
    // disabled, the full-power end is safe too.
    const end = errors ? LIVE.THROW_WARNING : 1;
    g.fillStyle(0x8aff91, 1).fillRect(x(LIVE.THROW_GREEN), -8, width * (end - LIVE.THROW_GREEN), 16);
    if (errors) {
      g.fillStyle(COLORS.gold, 1).fillRect(x(end), -8, width * (1 - end), 16);
      g.fillStyle(COLORS.red, 1).fillRect(x(ERRORS.OVERCHARGE_START), -8, width * (1 - ERRORS.OVERCHARGE_START), 16);
    }
    const over = errors && p >= ERRORS.OVERCHARGE_START;
    g.lineStyle(3, over ? COLORS.red : COLORS.ink).strokeRoundedRect(x(0) - 6, -13, width + 12, 26, 8);
    const cursor = x(p);
    g.fillStyle(COLORS.ink).fillRoundedRect(cursor - 5, -17, 10, 34, 4);
    g.fillStyle(over ? COLORS.red : COLORS.white).fillRoundedRect(cursor - 3, -15, 6, 30, 3);
  }

  /** Direct placement + run-cycle bookkeeping for one sim-owned kid.
   *  (x, y are already-projected screen coords; y carries the depth.) */
  /**
   * Move a sim-owned sprite to a SCREEN position, sized from its LOGICAL one.
   *
   * The two are separate arguments on purpose: depthScale answers "how far
   * away is this kid", which is a question about the flat field, and reading it
   * off a screen row silently ties sprite size to the field zoom.
   */
  private moveLiveSprite(spr: LiveSprite, x: number, y: number, at: Vec): void {
    const moving = Math.abs(x - spr.container.x) > 0.5 || Math.abs(y - spr.container.y) > 0.5;
    if (moving) {
      if (!spr.cycle) spr.cycle = runCycle(this.scene, spr.img, spr.charId);
      if (Math.abs(x - spr.container.x) > 0.5) spr.img.setFlipX(x < spr.container.x);
    } else if (spr.cycle) {
      spr.cycle.stop(true);
      spr.cycle = null;
      spr.img.setFlipX(false);
    }
    spr.img.setScale((spr.baseH * depthScale(at)) / spr.img.height);
    spr.container.setPosition(x, y);
  }

  /** Second sits behind the pitcher's head in this projection. Flatten its
   * glow and release pulse only. Input still uses the logical bag locations. */
  private baseRing(base: number, radius: number) {
    const p = project(basePos(base));
    return base === 2
      ? this.scene.add.ellipse(p.x, p.y, 2 * radius, 0.85 * radius)
      : this.scene.add.circle(p.x, p.y, radius);
  }

  /** Four fat glowing rings — throw targets while you hold the ball. */
  showBaseRings(): void {
    if (this.baseRings.length > 0) return;
    ([1, 2, 3, 4] as const).forEach((base) => {
      const ring = this.baseRing(base, 30).setStrokeStyle(5, COLORS.gold, 0.9).setDepth(24);
      this.scene.tweens.add({ targets: ring, scale: 1.25, alpha: 0.5, duration: 430, yoyo: true, repeat: -1 });
      this.baseRings.push(ring);
    });
  }

  hideBaseRings(): void {
    this.baseRings.forEach((r) => r.destroy());
    this.baseRings.length = 0;
  }

  /** Keep the release cue on the bag under the finger as well as the HUD.
   * The wider green stroke also marks the window without relying on hue. */
  aimCharge(chargeBase: 1 | 2 | 3 | 4, band?: ReturnType<typeof throwBand>): void {
    const color = band === 'hold' ? COLORS.white : band === 'warning' ? 0xff982e
      : band === 'over' ? COLORS.red : 0x8aff91;
    const width = band === 'green' ? 14 : 9;
    this.baseRings.forEach((r, i) => r.setStrokeStyle(
      i + 1 === chargeBase ? width : 5, i + 1 === chargeBase ? color : COLORS.gold, 0.95
    ));
  }

  /** A quick tap can start and release between paints. Echo the original
   *  target even if the fielder sends it to another bag a tick later. */
  markThrowAim(base: 1 | 2 | 3 | 4): void {
    const pulse = this.baseRing(base, 19).setStrokeStyle(6, 0x8aff91).setDepth(45);
    this.scene.tweens.add({
      targets: pulse, scale: 1.9, alpha: 0, duration: 420, ease: 'Quad.in',
      onComplete: () => pulse.destroy(),
    });
  }

  /** Throw released: the meter goes; rings stay until the sim's throw event. */
  releaseCharge(): void {
    this.chargeMeter?.destroy();
    this.chargeMeter = undefined;
  }

  /** Charge cancelled (pause, half boundary): meter down, rings back to gold. */
  cancelCharge(): void {
    this.releaseCharge();
    this.baseRings.forEach((r) => r.setStrokeStyle(5, COLORS.gold, 0.9));
  }

  /** Out/scored runners faded during the live play — bring everyone back. */
  restoreRunnersForReplay(): void {
    for (const call of this.liveCalls) if (call.active) call.setVisible(false);
    // During a replay, a tap only skips. Hide every cue for live input.
    this.pathCue?.container.setVisible(false);
    this.runPaths?.setVisible(false);
    this.hideBaseRings();
    this.releaseCharge();
    this.steerCapsule?.setVisible(false);
    this.chevron?.setVisible(false);
    for (const spr of this.liveRunnerSprites.values()) {
      if (!spr.container.active) continue;
      this.scene.tweens.killTweensOf(spr.container);
      spr.container.setAlpha(1);
    }
  }

  /** Follow the kid, but keep the name out of the runner's path. Lag the
   * anchor alone so a detour around a runner won't send the label drifting. */
  private placeFielderName(s: LivePlayState, feet: Vec, headY: number): void {
    const bubble = this.nameBubble;
    if (!bubble || !this.nameBubbleText) return;
    const { DY, LAG } = FX.LIVE_MARKER.NAME;
    const anchor = this.nameAnchor;
    // Snap to a newly elected chaser instead of naming the previous kid.
    const lag = s.active === this.nameBubbleFor ? LAG : 1;
    anchor.x += (feet.x - anchor.x) * lag;
    anchor.y += (feet.y + DY - anchor.y) * lag;
    this.setBubbleName(s);
    const w = this.nameBubbleText.width + 18;
    const obstacles: Box[] = [];
    for (const { container } of this.liveRunnerSprites.values()) {
      if (!container.active || !container.visible) continue;
      const r = container.getBounds();
      obstacles.push({ x: r.centerX, y: r.centerY, w: r.width + 8, h: r.height + 8 });
    }
    if (this.liveBall) {
      const { x, y, displayWidth } = this.liveBall;
      obstacles.push({ x, y, w: displayWidth + 8, h: displayWidth + 8 });
    }
    // Reserve the whole pulsing ring even on the first held frame, before
    // the local coach has created the targets.
    if (s.ball.phase === 'held') {
      for (const base of [1, 2, 3, 4]) {
        obstacles.push({ ...project(basePos(base)), w: 86, h: 86 });
      }
    }
    // Prefer the foul side when a runner is arriving at first or third.
    const side = (feet.x < GAME_WIDTH / 2 ? -1 : 1) * (w / 2 + 40);
    const spot = [anchor, { x: feet.x + side, y: feet.y + DY },
      { x: feet.x + side, y: feet.y + 2 * DY }, { x: feet.x - side, y: feet.y + DY },
      { x: feet.x, y: headY - 24 }]
      .find(({ x, y }) => x > w / 2 && x < GAME_WIDTH - w / 2 && y > 60 && y < HUD.STRIP.TOP - 78 &&
        !obstacles.some(other => overlaps({ x, y, w, h: 24 }, other)));
    bubble.setVisible(!!spot);
    if (spot) bubble.setPosition(spot.x, spot.y);
  }

  /** Re-label the bubble when steering hops to a different fielder. */
  private setBubbleName(s: LivePlayState): void {
    if (s.active === this.nameBubbleFor || !this.nameBubbleText || !this.nameBubbleBg) return;
    this.nameBubbleFor = s.active;
    const first = getCharacter(s.fielders[s.active].charId).name.split(' ')[0].toUpperCase();
    this.nameBubbleText.setText(first);
    const w = this.nameBubbleText.width + 18;
    const g = this.nameBubbleBg;
    g.clear();
    g.fillStyle(0x203b6b, 0.94);
    g.fillRoundedRect(-w / 2, -12, w, 24, 12);
  }

  /**
   * The play settled: chrome down, fielders trot home, and the runner-token
   * map is rebuilt from where the sim left everyone. Returns the next
   * base→token map for the scene's `runners`.
   */
  settlePlay(outcome: { baseIds: Array<string | null>; outs: number; runs?: number }): Map<number, Phaser.GameObjects.Container> {
    this.liveCalls.length = 0;
    // Chrome down.
    // A simple catch is already announced at the glove. Let the pair
    // finish its own fade, even if the play settled on the catch frame.
    if (outcome.runs) {
      this.catchIcon?.destroy();
      this.catchCall?.destroy();
    }
    this.catchCall = undefined;
    this.catchIcon = undefined;
    this.hideBaseRings();
    this.nameBubble?.destroy();
    this.nameBubble = undefined;
    this.nameBubbleBg = undefined;
    this.nameBubbleText = undefined;
    this.activeMarker?.destroy();
    this.activeMarker = undefined;
    this.activeGlow?.destroy();
    this.activeGlow = undefined;
    this.chevron?.destroy();
    this.chevron = undefined;
    this.steerCapsule?.destroy();
    this.steerCapsule = undefined;
    this.landingRing?.destroy();
    this.landingRing = undefined;
    this.releaseCharge();
    this.runPaths?.destroy();
    this.runPaths = undefined;
    this.pathCue?.container.destroy();
    this.pathCue = undefined;
    this.liveBall?.destroy();
    this.liveBall = undefined;
    this.liveBallShadow?.destroy();
    this.liveBallShadow = undefined;

    // Fielders trot home; the winner side cheers a beat.
    this.resetFieldersAfterPlay(outcome.outs > 0);

    // Rebuild the base->token map from where the sim left everyone.
    const nextRunners = new Map<number, Phaser.GameObjects.Container>();
    outcome.baseIds.forEach((id, i) => {
      if (!id) return;
      const spr = this.liveRunnerSprites.get(id);
      if (!spr || !spr.container.active) return;
      spr.cycle?.stop(false);
      spr.cycle = null;
      spr.img.setTexture(poseKey(id, 'stand')); // whatever they ended in (run/slide) → standing
      const p = project(basePos(i + 1));
      spr.container.setPosition(p.x, p.y - 6);
      spr.img.setFlipX(false);
      nextRunners.set(i + 1, spr.container);
    });
    // Anything not standing on a base (outs already faded, scorers hopped) — sweep.
    for (const [id, spr] of this.liveRunnerSprites) {
      if (!outcome.baseIds.includes(id) && spr.container.active) {
        spr.cycle?.stop(false);
        spr.cycle = null;
        this.scene.time.delayedCall(520, () => spr.container.destroy());
      }
    }
    this.liveRunnerSprites = new Map();
    return nextRunners;
  }

  /** Walk every fielder back to their spot; a successful defense cheers first. */
  private resetFieldersAfterPlay(gotAnOut: boolean): void {
    this.assignment.forEach((a, i) => {
      const home = project(alignedSpot(a.position, this.alignment, this.geo));
      if (i === 0) {
        const pitcher = this.deps.pitcherSprite();
        if (pitcher) {
          pitcher.setPosition(home.x, home.y);
          idleBob(this.scene, pitcher, { amp: 4, dur: 1100 });
        }
        return;
      }
      const spr = this.fielderSpriteAt(i);
      if (!spr) return;
      spr.cycle?.stop(false);
      spr.cycle = null;
      spr.img.setTexture(poseKey(spr.charId, 'ready')); // back to the crouch
      spr.img.setFlipX(false);
      // Kids who left their spot were in on the play — a hop if it worked.
      if (gotAnOut && dist({ x: spr.container.x, y: spr.container.y }, home) > 8) {
        squashHop(this.scene, spr.img, { height: 14 });
      }
      this.scene.tweens.add({
        targets: spr.container,
        x: home.x,
        y: home.y,
        duration: 420,
        ease: 'Sine.inOut',
      });
    });
  }
}
