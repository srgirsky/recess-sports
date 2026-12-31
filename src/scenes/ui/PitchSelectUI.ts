// ---------------------------------------------------------------------------
// Main-mode mound UI: pick a pitch from the Backyard-style card stack on the
// right edge, then tap a strike-zone cell to aim it. Pure view — it reports
// {kind, target} and GameScene does the rest (juice spends for special cards
// are validated scene-side; this UI only knows affordable vs locked).
// Also exports the strike-zone overlay both halves draw while a pitch flies.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { COLORS, FLOW, GAME_WIDTH, PLATE_ZONE, PLATE_VIEW, PITCHES, type PitchKind } from '../../config';
import type { PlateLoc } from '../../systems/pitchkind';
import { availablePitches, pitchGridTarget } from '../../systems/pitchkind';
import { nextAlignment, type Alignment } from '../../systems/alignment';
import { plateToScreen } from '../../art/plateView';
import { FONT, OUTLINE, pill } from '../../ui/theme';
import { hitFromBox } from '../../ui/layout';
import { PITCH_HINT } from './actionHints';
import { pitchPrompt } from './classicCues';
import { makeCardStack, type CardDef } from './EdgeCards';
import * as audio from '../../systems/audio';

/**
 * The strike-zone window: rounded outline + faint 3x3 grid, floating on the
 * behind-plate rig (art/plateView maps plate coords to it, ZONE.SCALE-sized).
 * Destroy it with the rest of the pitch visuals.
 */
export function zoneOutline(scene: Phaser.Scene, alpha = 0.75, zoneScale = 1): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(PLATE_VIEW.DEPTH + 2).setAlpha(alpha);
  // `zoneScale` is the batter's own zone (`quirks.zoneScaleFor`): the box drawn
  // is the box the umpire calls, so a small kid's small zone is visible.
  const W = PLATE_ZONE.W * PLATE_VIEW.ZONE.SCALE * zoneScale;
  const H = PLATE_ZONE.H * PLATE_VIEW.ZONE.SCALE * zoneScale;
  const c = plateToScreen({ x: 0, y: 0 });
  g.lineStyle(3, COLORS.white, 0.9);
  g.strokeRoundedRect(c.x - W / 2, c.y - H / 2, W, H, 10);
  g.lineStyle(1.5, COLORS.white, 0.35);
  for (const f of [-1 / 6, 1 / 6]) {
    g.lineBetween(c.x + W * f, c.y - H / 2, c.x + W * f, c.y + H / 2);
    g.lineBetween(c.x - W / 2, c.y + H * f, c.x + W / 2, c.y + H * f);
  }
  return g;
}

export interface PitchSelect {
  readonly selected: PitchKind;
  countdown(seconds: number): void;
  destroy(): void;
}

/** A juice-gated special pitch entry for the card stack. */
export interface SpecialPitchOption {
  kind: PitchKind;
  /** Can the fielding seat afford it right now? Locked card otherwise. */
  affordable: boolean;
  /** Juice cost, shown as the card's badge. */
  cost: number;
}

/** The left column's centre x (WALK, the pad, the pickoff): open sky left
 *  of the prompt. 148px pills end at x≈168, clear of the rig's third baseman. */
const WALK_X = 94;
/** The positioning pad sits under WALK, still clear of the rig's 3B. */
const ALIGN_Y = 196;
/** …and the pickoff under that. */
const PICKOFF_Y = 244;
const ALIGN_LABEL: Record<Alignment, string> = {
  normal: '🧤 MOVE FIELDERS',
  in: '🧤 INFIELD IN',
  deep: '🧤 PLAY DEEP',
};

/** Card label = the PITCHES label minus its leading emoji (the icon slot). */
const cardParts = (kind: PitchKind, text = PITCHES[kind].label): { icon: string; label: string } => {
  const [icon, ...rest] = text.split(' ');
  return { icon, label: rest.join(' ') };
};

/**
 * Show the right-edge pitch card stack + tappable 3x3 zone grid. The first pitch on the menu
 * starts selected; a grid tap confirms and fires onDone once. Caller destroys
 * any leftovers.
 */
export function showPitchSelect(
  scene: Phaser.Scene,
  opts: {
    /** Juice specials to append below the base cards (locked when broke). */
    specials: SpecialPitchOption[];
    /** This pitcher's own base menu (`quirks.pitchMenuFor`). Default: the four. */
    kinds?: readonly PitchKind[];
    /** A base card's own label for this pitcher (`quirks.pitchLabelFor`). */
    labelFor?: (kind: PitchKind) => string | undefined;
    /** The batter's own strike zone, as a fraction of the standard one. */
    zoneScale?: number;
    onDone: (kind: PitchKind, target: PlateLoc) => void;
    /** BB2001's INTENTIONAL WALK card: when given, a 🚶 WALK pill sits left
     *  of the prompt and one tap sends the batter to first — no aim, no throw. */
    onWalk?: () => void;
    /** BB2001's positioning pad: when given, a 🧤 pill under WALK cycles the
     *  defence NORMAL → INFIELD IN → OUTFIELD DEEP before the pitch. */
    alignment?: { current: Alignment; onChange: (a: Alignment) => void };
    /** BB2001's pickoff: when given, a 👀 pill under the pad throws over to
     *  the lead runner's base. `hot` = that runner is leaning (pulses red). */
    pickoff?: { label: string; hot: boolean; onThrow: () => void };
    /** Pin screen-anchored chrome (prompt + card stack) to the UI camera. The
     *  zone grid stays in WORLD space: the frontal plate mapping already makes
     *  it a big tap target, and the camera never zooms anyway. */
    pin: <T extends Phaser.GameObjects.GameObject>(go: T) => T;
  }
): PitchSelect {
  const objs: Phaser.GameObjects.GameObject[] = [];
  const kinds = opts.kinds ?? availablePitches(false);
  let selected: PitchKind = kinds[0];
  let lockedCost: number | undefined;
  let done = false;

  // --- Prompt ---------------------------------------------------------------
  const prompt = scene.add
    .text(GAME_WIDTH / 2, 148, pitchPrompt(FLOW.PITCH_CLOCK_MS / 1000, undefined, opts.zoneScale), {
      fontFamily: FONT,
      fontSize: '22px',
      align: 'center',
      color: '#ffffff',
      stroke: '#26333f',
      strokeThickness: 6,
      fontStyle: '700',
    })
    .setOrigin(0.5)
    .setDepth(90);
  // One continuous clock per pitch. Choosing another card keeps the same
  // deadline and the highlighted pitch is aimed down the middle at zero.
  const rail = opts.pin(scene.add.graphics().setDepth(90));
  const countdown = (seconds: number) => {
    const fraction = Phaser.Math.Clamp(seconds * 1000 / FLOW.PITCH_CLOCK_MS, 0, 1);
    const width = 264;
    const x = (GAME_WIDTH - width) / 2;
    rail.clear().fillStyle(COLORS.ink).fillRoundedRect(x - 2, 180, width + 4, 10, 5);
    rail.fillStyle(COLORS.gold).fillRect(x, 182, width * fraction, 6);
    const text = pitchPrompt(seconds, lockedCost, opts.zoneScale);
    if (text !== prompt.text) {
      prompt.setText(text);
      prompt.setScale(Math.min(1, 530 / prompt.width));
    }
  };
  countdown(FLOW.PITCH_CLOCK_MS / 1000);
  opts.pin(prompt);
  objs.push(prompt, rail);

  // Leave the steal warning and the four everyday pitches visible. Keep
  // tactics and special pitches under the same More control.
  const tactics: Phaser.GameObjects.Container[] = [];

  // --- Intentional walk -----------------------------------------------------
  // Not a card: the stack already runs seven deep to just above the strip,
  // and an eighth would sit on it. The sky left of the prompt is free.
  if (opts.onWalk) {
    const onWalk = opts.onWalk;
    const walk = pill(scene, WALK_X, 148, '🚶 WALK · Give 1st', { fill: COLORS.cream, fontSize: 16, maxW: 174 });
    walk.container.setDepth(90);
    hitFromBox(walk.container);
    walk.container.on(
      'pointerdown',
      (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation(); // GameScene's scene-level tap throws
        if (done) return;
        done = true;
        audio.pop();
        onWalk();
      }
    );
    opts.pin(walk.container);
    objs.push(walk.container);
    tactics.push(walk.container);
  }

  // --- Positioning pad --------------------------------------------------------
  if (opts.alignment) {
    const { onChange } = opts.alignment;
    let current = opts.alignment.current;
    // minW holds all three labels, so the measured hit box never changes.
    const pad = pill(scene, WALK_X, ALIGN_Y, ALIGN_LABEL[current], { fill: COLORS.cream, fontSize: 16, minW: 174, maxW: 174 });
    pad.container.setDepth(90);
    hitFromBox(pad.container);
    pad.container.on(
      'pointerdown',
      (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation(); // GameScene's scene-level tap throws
        if (done) return;
        current = nextAlignment(current);
        pad.setText(ALIGN_LABEL[current], current === 'normal' ? COLORS.cream : COLORS.gold);
        audio.pop();
        onChange(current);
      }
    );
    opts.pin(pad.container);
    objs.push(pad.container);
    tactics.push(pad.container);
  }

  // --- Pickoff ----------------------------------------------------------------
  if (opts.pickoff) {
    const { label, hot, onThrow } = opts.pickoff;
    const po = pill(scene, WALK_X, PICKOFF_Y, label, {
      fill: hot ? COLORS.red : COLORS.cream,
      textColor: hot ? '#ffffff' : '#14202e',
      fontSize: 18,
      maxW: 148,
    });
    po.container.setDepth(90);
    hitFromBox(po.container);
    // The tell: a runner about to go has the pill throbbing at you.
    if (hot) scene.tweens.add({ targets: po.container, scale: 1.08, duration: 300, yoyo: true, repeat: -1 });
    po.container.on(
      'pointerdown',
      (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation(); // GameScene's scene-level tap throws
        if (done) return;
        done = true;
        onThrow();
      }
    );
    opts.pin(po.container);
    objs.push(po.container);
  }

  // --- Pitch cards (right edge, base group + specials group) ---------------
  const cards: CardDef[] = kinds.map((kind) => {
    const label = opts.labelFor?.(kind);
    return { id: kind, ...cardParts(kind, label), tip: label ? 'May wobble' : PITCH_HINT[kind] };
  });
  opts.specials.forEach((sp, i) => {
    cards.push({
      id: sp.kind,
      ...cardParts(sp.kind),
      tip: PITCH_HINT[sp.kind],
      sub: `⚡${sp.cost}`,
      locked: !sp.affordable,
      gapBefore: i === 0,
    });
  });
  const stack = makeCardStack(scene, {
    cards,
    selectedId: selected,
    moreFrom: kinds.length,
    onExpand: tactics.length ? open => tactics.forEach(c => c.setVisible(open)) : undefined,
    onLocked: id => {
      lockedCost = opts.specials.find(sp => sp.kind === id)?.cost;
      if (lockedCost) audio.say(`You need ${lockedCost} juice. Try a free pitch!`, undefined, 'flush');
    },
    onSelect: (id) => {
      selected = id as PitchKind;
      lockedCost = undefined;
      audio.pop();
    },
    pin: opts.pin,
  });

  // --- Zone grid ------------------------------------------------------------
  // Keep the picker full-size. The meter and flight show the chosen
  // square's center in the batter's actual (sometimes smaller) zone.
  objs.push(zoneOutline(scene, 0.9));
  const { W, H } = PLATE_ZONE;
  // Targets stay PLATE-coord (what resolvePitchLocation consumes); only the
  // drawn cell size is screen-scaled by the frontal mapping.
  const cellW = W / 3;
  const cellH = H / 3;
  const drawW = cellW * PLATE_VIEW.ZONE.SCALE - 4;
  const drawH = cellH * PLATE_VIEW.ZONE.SCALE - 4;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const target = pitchGridTarget(col, row, opts.zoneScale);
      const c = plateToScreen(pitchGridTarget(col, row));
      const cell = scene.add
        .rectangle(c.x, c.y, drawW, drawH, COLORS.gold, 0.12)
        .setDepth(89)
        .setInteractive();
      cell.on('pointerover', () => cell.setFillStyle(COLORS.gold, 0.4));
      cell.on('pointerout', () => cell.setFillStyle(COLORS.gold, 0.12));
      cell.on('pointerdown', () => {
        if (done) return;
        done = true;
        audio.pop();
        // A quick confirm flash on the chosen cell, then hand over.
        const flash = scene.add
          .rectangle(c.x, c.y, drawW, drawH, COLORS.gold, 0.7)
          .setDepth(91)
          .setStrokeStyle(3, OUTLINE);
        objs.push(flash);
        scene.tweens.add({ targets: flash, alpha: 0, duration: 260 });
        opts.onDone(selected, target);
      });
      objs.push(cell);
    }
  }

  return {
    get selected() { return selected; },
    countdown,
    destroy() {
      stack.destroy();
      for (const o of objs) o.destroy();
      objs.length = 0;
    },
  };
}
