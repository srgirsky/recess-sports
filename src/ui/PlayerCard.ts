// ---------------------------------------------------------------------------
// The draft scouting readouts — a reusable Backyard-style baseball card and a
// small hover "stat tag". Both take a Character and coordinates and know
// nothing about the draft, so Lineup/Album can reuse them later.
//
//  • playerCard  — the click-tier card: framed portrait, name, tagline,
//    a signature-ability chip (the 3 special kids + the 🤪 bunt kid), and the
//    stats as 1-10 dot ratings. Buttons (PICK/✕) are the caller's job.
//  • statTag     — the hover-tier tag: name and strongest rating, with a
//    little pointer aimed at the kid. Built ONCE and re-targeted per hover.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { COLORS, GAME_WIDTH, DRAFT } from '../config';
import type { Character, AbilityId } from '../data/types';
import { quirkLabel } from '../data/quirkLabels';
import { poseKey } from '../art/textureFactory';
import { panel, pill, FONT, OUTLINE } from './theme';
import { STAT_BARS, drawStatDots } from './statbars';

/** Display labels for the signature abilities (a card concern, not data). */
const ABILITY_LABEL: Partial<Record<AbilityId, string>> = {
  never_strikes_out: '🎯 NEVER MISSES',
  calls_shot: '🗣️ CALLS THE SHOT',
  unhittable_pitch: '🌀 CRAZY PITCH',
  crazy_bunt: '🤪 CRAZY BUNT',
};

/** The chip a kid's card carries: their ability, else their behaviour. */
export function signatureLabel(char: Character): string | undefined {
  return ABILITY_LABEL[char.ability] ?? quirkLabel(char);
}

/**
 * The big baseball card, centered at (x, y). Returns a Container; the caller
 * adds PICK/✕ buttons in the right column and owns depth.
 */
export function playerCard(
  scene: Phaser.Scene,
  char: Character,
  x: number,
  y: number
): Phaser.GameObjects.Container {
  const W = DRAFT.CARD_W;
  const H = DRAFT.CARD_H;
  const card = panel(scene, x, y, W, H, { fill: COLORS.cream, strokeWidth: 6 });

  // Left column: a framed portrait (the BB2001 "photo" look).
  const frameX = -W / 2 + 96;
  const frame = panel(scene, frameX, 0, 150, H - 26, { fill: 0xbfe0f5, strokeWidth: 4, radius: 12 });
  card.add(frame);
  const portrait = scene.add.image(frameX, H / 2 - 20, poseKey(char.id, 'stand')).setOrigin(0.5, 1);
  portrait.setScale(190 / portrait.height);
  card.add(portrait);

  // Right region: name, tagline, optional ability chip, dot ratings.
  const textX = frameX + 96; // left edge of the name/tagline/dots column
  const name = scene.add
    .text(textX, -H / 2 + 24, char.name, { fontFamily: FONT, fontSize: '28px', color: '#14202e', fontStyle: '700' })
    .setOrigin(0, 0.5);
  card.add(name);
  const tag = scene.add
    .text(textX, -H / 2 + 52, char.quirk === 'never_swings' ? 'She waits for four balls to walk to first.' : char.tagline, {
      fontFamily: FONT,
      fontSize: '15px',
      color: '#3a4654',
      wordWrap: { width: 300 },
    })
    .setOrigin(0, 0);
  card.add(tag);

  const label = signatureLabel(char);
  if (label) {
    const CHIP_Y = -28;
    const CHIP_FONT = 16;
    const chip = pill(scene, textX + 96, CHIP_Y, label, { fill: COLORS.gold, fontSize: CHIP_FONT, minW: 180 });
    card.add(chip.container);
    // Measure, then place: a tagline that wraps to a second line would run
    // under the chip, and the rating rows below leave the chip nowhere to go.
    // So the tagline gives way — a point at a time, down to a floor.
    // (The pill is font + 18 tall with a 4px stroke — `theme.pill`. Its
    // container's getBounds() sees only the label, so it cannot be asked.)
    const chipTop = CHIP_Y - (CHIP_FONT + 18) / 2 - 4;
    for (let size = 14; size >= 11 && tag.y + tag.height > chipTop; size--) tag.setFontSize(size);
  }
  // No chip → shift the block up so ordinary kids don't get a hole in the card.
  drawStatDots(scene, card, char.stats, {
    waitsForWalk: char.quirk === 'never_swings',
    x: textX,
    y: label ? 6 : -14,
    radius: DRAFT.DOT_R,
    pitch: DRAFT.DOT_PITCH,
    row: DRAFT.DOT_ROW,
  });

  return card;
}

/**
 * The hover tag. Built once; call show()/hide() as the pointer moves. `show`
 * takes the POINT the tag should sit above (the kid's head).
 */
export function statTag(scene: Phaser.Scene): {
  container: Phaser.GameObjects.Container;
  show(char: Character, x: number, y: number): void;
  wait(x: number, y: number, below: boolean): void;
  hide(): void;
} {
  const W = DRAFT.TAG_W;
  const H = DRAFT.TAG_H;
  const container = scene.add.container(0, 0).setVisible(false);

  const body = panel(scene, 0, 0, W, H, { fill: COLORS.cream, strokeWidth: 4, radius: 14 });
  container.add(body);
  // Downward pointer aimed at the kid (Graphics — add.triangle is unreliable).
  const arrow = scene.add.graphics();
  arrow.fillStyle(COLORS.cream, 1);
  arrow.fillTriangle(-9, H / 2 - 1, 9, H / 2 - 1, 0, H / 2 + 11);
  arrow.lineStyle(4, OUTLINE, 1);
  arrow.lineBetween(-9, H / 2 - 1, 0, H / 2 + 11);
  arrow.lineBetween(9, H / 2 - 1, 0, H / 2 + 11);
  container.add(arrow);

  const label = scene.add
    .text(0, -H / 2 + 20, '', { fontFamily: FONT, fontSize: '20px', color: '#14202e', fontStyle: '700' })
    .setOrigin(0.5);
  container.add(label);

  const skill = scene.add.text(0, 5, '', {
    fontFamily: FONT, fontSize: '16px', fontStyle: '600', color: '#285579',
  }).setOrigin(0.5);
  const meter = scene.add.graphics();
  container.add([skill, meter]);

  const place = (x: number, y: number, below: boolean, scale: number): void => {
    const edge = W * scale / 2 + 6;
    const cx = Phaser.Math.Clamp(x, edge, GAME_WIDTH - edge);
    arrow.setX(Phaser.Math.Clamp((x - cx) / scale, 24 - W / 2, W / 2 - 24));
    arrow.setScale(1, below ? -1 : 1);
    const dy = DRAFT.TAG_GAP + (H / 2 + 11) * scale;
    container.setScale(scale).setPosition(cx, below ? y + dy : Math.max(H * scale / 2 + 6, y - dy));
    container.setVisible(true);
  };

  // Reuse the tag's labels. Creating another Phaser Text during a CPU scan
  // would consume random numbers before the CPU chooses a teammate.
  const wait = (x: number, y: number, below: boolean): void => {
    label.setText('WAIT!').setFontSize(26).setY(-14);
    skill.setText('CPU is picking').setY(15);
    meter.setVisible(false);
    place(x, y, below, 0.82);
  };

  const show = (char: Character, x: number, y: number): void => {
    label.setText(char.name).setFontSize(20).setY(-H / 2 + 20);
    skill.setY(5);
    for (let size = 19; size >= 13 && label.width > W - 14; size--) label.setFontSize(size);
    const best = STAT_BARS.reduce((a, b) => char.stats[b.key] > char.stats[a.key] ? b : a);
    const score = char.stats[best.key];
    const waits = char.quirk === 'never_swings';
    skill.setText(waits ? 'Waits for a walk' : `${best.label}   ${score}/10`);
    meter.setVisible(!waits);
    meter.clear();
    const step = (W - 28) / 10;
    for (let i = 0; i < 10; i++) {
      meter.fillStyle(i < score ? best.color : 0xd8cdb5);
      meter.fillRoundedRect(-W / 2 + 14 + step * i, 20, step - 2, 9, 3);
    }
    place(x, y, false, 1);
  };
  const hide = (): void => {
    container.setVisible(false);
  };

  return { container, show, wait, hide };
}
