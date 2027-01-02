// ---------------------------------------------------------------------------
// GAME SETUP — the Backyard-Baseball-2001 single-page pre-game menu. One screen
// gathers everything: game type (GAME / PRACTICE / WATCH), the difficulty
// ladder (TEE-BALL / EASY / MEDIUM / HARD), innings, an errors ON/OFF toggle,
// swing and pitch aiming, RESET ALL, and a CHOOSE A
// FIELD picker with a live preview. Everything applies immediately and is
// spoken (no reading needed); PLAY BALL routes by the chosen game type.
//
// Reached from the title PLAY button. GAME → the draft (Schoolyard,
// straightToDraft) → Lineup/Game; PRACTICE / WATCH → a quick random 9-v-9.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { paintBallpark } from '../art/ballpark';
import {
  GAME_WIDTH,
  GAME_HEIGHT,
  COLORS,
  TEAM_SIZE,
  DIFFICULTY_TIERS,
  type DifficultyLevel,
} from '../config';
import { ROSTER } from '../data/characters';
import { VENUES, type VenueDef, type VenueId } from '../data/venues';
import { getVenue, setVenue } from '../systems/venue';
import { getDifficulty, setDifficulty } from '../systems/mode';
import {
  getSettings,
  saveSettings,
  INNING_CHOICES,
  type Settings,
} from '../systems/settings';
import * as audio from '../systems/audio';
import { commentatorProfile } from '../systems/voices';
import { setupHelp } from '../ui/setupHelp';
import { makeButton } from '../ui/Button';
import { ribbon, pill, heading } from '../ui/theme';
import { row, columnGroups, hitFromBox, remeasureText, type Item } from '../ui/layout';
import { shadeInt, lightenInt, grassFlecks } from '../art/fieldTexture';
import { mountLayoutOverlay } from '../dev/LayoutOverlay';

type GameType = 'game' | 'practice' | 'watch';

const DIFF_ORDER: DifficultyLevel[] = ['teeball', 'easy', 'medium', 'hard'];

/** The field-preview card footprint (top-right, mirroring BB's photo panel). */
const PREVIEW = { x: 716, y: 292, w: 400, h: 244 };

/**
 * The left choice column. Nothing here is a per-item x — every row measures its
 * own pills and fits itself into `maxW`, which is what the preview panel's left
 * edge (PREVIEW.x - PREVIEW.w / 2 = 516) leaves free.
 */
const LEFT = { cx: 262, maxW: 486, top: 88, bottom: 562 };

/** Bottom row (back + reset), and the venue row under the preview. */
const FOOT_Y = 600;
const VENUE_ROW_Y = 452;

export class GameSetupScene extends Phaser.Scene {
  private settings!: Settings;
  private gameType: GameType = 'game';
  private venueIdx = 0;

  // Re-styled on every change so the current pick reads as gold + full size.
  private typePills: Array<{ t: GameType; c: Phaser.GameObjects.Container }> = [];
  private diffPills: Array<{ d: DifficultyLevel; c: Phaser.GameObjects.Container }> = [];
  private inningPills: Array<{ n: number; c: Phaser.GameObjects.Container }> = [];
  private errorPills: Array<{ on: boolean; c: Phaser.GameObjects.Container }> = [];
  private helperPills: Array<{ key: 'swingSpot' | 'pitchLocator'; c: Phaser.GameObjects.Container }> = [];
  private chips = new Map<Phaser.GameObjects.Container, ReturnType<typeof pill>>();
  private fieldHint!: Phaser.GameObjects.Text;
  private aimHint!: Phaser.GameObjects.Text;
  private fieldHelp!: Phaser.GameObjects.Container;
  private aimHelp!: Phaser.GameObjects.Container;
  private previewLabel?: Phaser.GameObjects.Text;
  private preview?: Phaser.GameObjects.Container;
  /** ◀ NAME ▶ — re-flowed whenever the venue name's width changes. */
  private venueRow: Item[] = [];

  constructor() {
    super('GameSetup');
  }

  create(): void {
    if (import.meta.env.DEV) mountLayoutOverlay(this);
    this.chips.clear();
    this.settings = { ...getSettings(), difficulty: getDifficulty() };
    this.gameType = 'game';
    const ids = Object.keys(VENUES) as VenueId[];
    this.venueIdx = Math.max(0, ids.indexOf(getVenue().id));
    this.typePills = [];
    this.diffPills = [];
    this.inningPills = [];
    this.errorPills = [];
    this.helperPills = [];

    const bg = this.add.graphics();
    bg.fillGradientStyle(0x3f6f9e, 0x3f6f9e, 0x5a8fc0, 0x5a8fc0, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // The game is ready as-is. Make the single tap to start the first
    // thing kids see and hear, with every saved choice still in sight.
    ribbon(this, GAME_WIDTH / 2, 44, '⚾ READY? TAP PLAY BALL', { fontSize: 32 });
    this.speak('Tap Play Ball to pick your team');

    // --- Left column: the choices -----------------------------------------
    // Everything is built at the column centre with a throwaway y, then MEASURED
    // and placed below. Nothing here may hardcode a pitch: pills size themselves
    // to their rendered text, and emoji widths differ per platform.
    const hGame = heading(this, LEFT.cx, 0, 'CHOOSE A GAME', 22, '#fff4de');
    (
      [
        { t: 'game' as GameType, label: '⚾ GAME' },
        { t: 'practice' as GameType, label: '🥎 BATTING PRACTICE' },
        { t: 'watch' as GameType, label: '👀 WATCH' },
      ]
    ).forEach(({ t, label }) => {
      const c = this.choiceChip(label, () => {
        this.gameType = t;
        this.speak(label);
        this.styleAll();
      }, 112, 16);
      this.typePills.push({ t, c });
    });

    const hHard = heading(this, LEFT.cx, 0, 'HOW HARD?   ·   Easy helps you field', 19, '#fff4de');
    DIFF_ORDER.forEach((d) => {
      const tier = DIFFICULTY_TIERS[d];
      const c = this.choiceChip(`${tier.icon} ${tier.label}`, () => {
        if (this.gameType === 'watch') return this.speak('Watch uses Easy.');
        if (d === this.settings.difficulty) return this.speak(tier.label);
        setDifficulty(d);
        // A fresh difficulty re-seeds the helper toggles to that mode's
        // defaults (RESET-ALL-lite), just like BB restores them per level.
        this.settings = getSettings();
        this.settings.errors = true;
        this.settings.swingSpot = tier.mode === 'main';
        this.settings.pitchLocator = tier.mode === 'main';
        saveSettings(this.settings);
        this.speak(tier.label);
        this.styleAll();
      }, 100, 15);
      this.diffPills.push({ d, c });
    });

    const hInnings = heading(this, LEFT.cx, 0, '⚾ INNINGS', 20, '#fff4de');
    INNING_CHOICES.forEach((n) => {
      const c = this.choiceChip(`${n}`, () => {
        if (this.gameType === 'practice') return this.speak('Practice has no innings.');
        this.settings.innings = n;
        saveSettings(this.settings);
        audio.pop();
        this.styleAll();
      }, 60);
      this.inningPills.push({ n, c });
    });

    // Put the consequences on the page. A nearby question mark reads
    // the matching explanation without changing a saved choice.
    const helpChip = (topic: number) => {
      const { container } = pill(this, LEFT.cx, 0, '?', { fontSize: 19, minW: 52, fill: 0xc6edff });
      hitFromBox(container);
      container.on('pointerup', () => {
        guide.showModal();
        const tip = guide.querySelectorAll<HTMLButtonElement>('.setup-guide-tip')[topic];
        tip.focus();
        tip.scrollIntoView({ block: 'nearest' });
        tip.click();
      });
      return container;
    };
    const hint = () => heading(this, LEFT.cx, 0, '…', 17, '#ffffff').setStroke('#203958', 3);
    const hField = heading(this, LEFT.cx, 0, '🧤 FIELDING MISTAKES', 20, '#fff4de');
    this.fieldHint = hint();
    this.fieldHelp = helpChip(0);
    for (const on of [true, false]) {
      const c = this.choiceChip(on ? 'ON' : 'OFF', () => {
        if (!this.canAim()) return this.speak(this.fieldHint.text);
        this.settings.errors = on;
        saveSettings(this.settings);
        audio.pop();
        this.styleAll();
        this.speak(this.fieldHint.text);
      }, 108);
      this.errorPills.push({ on, c });
    }

    const hAim = heading(this, LEFT.cx, 0, '🎯 AIMING', 20, '#fff4de');
    this.aimHint = hint();
    this.aimHelp = helpChip(1);
    for (const key of ['swingSpot', 'pitchLocator'] as const) {
      const c = this.choiceChip('', () => {
        if (!this.canAim() || (key === 'swingSpot' && !this.settings.pitchLocator)) {
          return this.speak(this.aimHint.text);
        }
        this.settings[key] = !this.settings[key];
        saveSettings(this.settings);
        audio.pop();
        this.styleAll();
        this.speak(this.aimHint.text);
      }, 190, 16);
      this.helperPills.push({ key, c });
    }

    // Five heading+pills groups: each heading hugs its own row, and all the
    // leftover vertical slack goes between the groups.
    columnGroups(
      [
        [[hGame], this.typePills.map((p) => p.c)],
        [[hHard], this.diffPills.map((p) => p.c)],
        [[hInnings], this.inningPills.map((p) => p.c)],
        [[hField], [this.fieldHint], [...this.errorPills.map((p) => p.c), this.fieldHelp]],
        [[hAim], [this.aimHint], [...this.helperPills.map((p) => p.c), this.aimHelp]],
      ],
      { top: LEFT.top, bottom: LEFT.bottom, gap: 8, innerGap: 6 }
    );
    const fit = { centerX: LEFT.cx, maxW: LEFT.maxW, minGap: 8 };
    row([hGame], fit);
    row([hHard], fit);
    row([hInnings], fit);
    row([hField], fit);
    row([hAim], fit);

    // --- Right column: field preview + PLAY BALL --------------------------
    heading(this, PREVIEW.x, 128, 'CHOOSE A FIELD', 22, '#c6ffb0');
    this.drawPreview();

    const prevBtn = pill(this, 0, 0, '◀', { fill: COLORS.cream, fontSize: 26, minW: 56 });
    hitFromBox(prevBtn.container);
    prevBtn.container.on('pointerdown', () => this.cycleVenue(-1));

    const nextBtn = pill(this, 0, 0, '▶', { fill: COLORS.cream, fontSize: 26, minW: 56 });
    hitFromBox(nextBtn.container);
    nextBtn.container.on('pointerdown', () => this.cycleVenue(1));

    // maxW keeps a long venue name from shouldering the arrows off the panel.
    this.previewLabel = heading(this, 0, 0, this.currentVenue().name, 24, '#ffffff', { maxW: 220 });
    this.venueRow = [prevBtn.container, this.previewLabel, nextBtn.container];
    this.layoutVenueRow();

    makeButton(this, {
      x: PREVIEW.x,
      y: GAME_HEIGHT - 66,
      label: 'PLAY BALL',
      icon: '▶️',
      width: 300,
      height: 86,
      color: COLORS.gold,
      onClick: () => this.playBall(),
    });

    // Back to the title, sharing the bottom row with RESET ALL — moving reset
    // out of the choice column is what makes room for the fifth group.
    const back = pill(this, 0, 0, '⬅', { fill: COLORS.cream, fontSize: 22, minW: 60 });
    hitFromBox(back.container);
    back.container.on('pointerdown', () => this.scene.start('Schoolyard', { straightToDraft: false }));

    const reset = pill(this, 0, 0, '♻ RESET ALL', { fill: COLORS.cream, fontSize: 16, minW: 170 });
    hitFromBox(reset.container);
    reset.container.on('pointerdown', () => this.resetAll());

    const guide = setupHelp([
      ['Fielding mistakes', 'On Medium and Hard, either team can drop a catch, fumble a pickup or throw wild. Turn this off to skip those mistakes.'],
      ['Aim swings', 'Move your bat target to meet the ball, then swing. Turn this off to just time your swing. Aim Pitches must be on to aim swings.'],
      ['Aim pitches', 'Pick a pitch, tap a square to aim, then time your throw. Turn this off to just time your pitches and swings.'],
      ['How hard?', 'Medium lets you aim and choose how much help you get. For slower pitches try Tee-Ball. Easy helps you field. Both skip fielding mistakes and aiming. Hard gives less fielding help.'],
      ['Choose a game', 'Game lets you draft a team. Practice lets you keep batting. Watch lets the computer play both teams.'],
      ['Innings', 'Each team gets a turn to bat in an inning. Pick 1 for a quick game.'],
      ['Choose a field', 'Use the arrows to try different fields. Balls race across the Blacktop and slow down in the Sandbox.'],
      ['Reset All', 'Go back to Game, Medium, 2 innings and the Park with fielding mistakes and aiming on.'],
    ], (line) => audio.say(line, commentatorProfile('A'), 'flush'));
    document.body.append(guide);
    this.events.once('shutdown', () => guide.remove());
    const help = pill(this, 0, 0, '?  HELP', { fontSize: 20, minW: 130 });
    hitFromBox(help.container);
    help.container.on('pointerup', () => guide.showModal());
    row([back.container, reset.container, help.container], { left: 24, y: FOOT_Y, gap: 20, maxW: LEFT.maxW });

    this.styleAll();
  }

  /** Re-centre ◀ NAME ▶ under the preview. Re-run whenever the name changes. */
  private layoutVenueRow(): void {
    if (this.venueRow.length) {
      row(this.venueRow, { centerX: PREVIEW.x, y: VENUE_ROW_Y, gap: 20, maxW: PREVIEW.w });
    }
  }

  // --- Chips ----------------------------------------------------------------

  /**
   * Built at the column centre with a throwaway y — `row()` and `columnGroups()`
   * own placement. The tap target is derived from the pill's measured box, so it
   * can never drift from the shape the way a hand-written rect did.
   */
  private choiceChip(
    label: string,
    onTap: () => void,
    minW = 120,
    fontSize = 18
  ): Phaser.GameObjects.Container {
    const chip = pill(this, LEFT.cx, 0, label, { fill: COLORS.cream, fontSize, minW });
    const { container } = chip;
    this.chips.set(container, chip);
    hitFromBox(container);
    container.on('pointerdown', onTap);
    return container;
  }

  private canAim(): boolean {
    return this.gameType !== 'watch' && DIFFICULTY_TIERS[this.settings.difficulty].mode === 'main';
  }

  private styleAll(): void {
    const watching = this.gameType === 'watch';
    const available = this.canAim();
    const mistakes = available && this.settings.errors;
    const pitches = available && this.settings.pitchLocator;
    const swings = pitches && this.settings.swingSpot;
    const set = (c: Phaser.GameObjects.Container, selected: boolean, enabled = true, label?: string) => {
      const chip = this.chips.get(c)!;
      chip.setText(label ?? chip.label.text, selected ? COLORS.gold : COLORS.cream);
      c.setAlpha(enabled ? 1 : 0.58);
    };
    for (const p of this.typePills) set(p.c, p.t === this.gameType);
    for (const p of this.diffPills) set(p.c, p.d === (watching ? 'easy' : this.settings.difficulty), !watching);
    for (const p of this.inningPills) {
      const enabled = this.gameType !== 'practice';
      set(p.c, enabled && p.n === this.settings.innings, enabled);
    }
    for (const p of this.errorPills) set(p.c, p.on === mistakes, available);
    for (const p of this.helperPills) {
      const batting = p.key === 'swingSpot';
      const on = batting ? swings : pitches;
      set(p.c, on, batting ? pitches : available, `AIM ${batting ? 'SWINGS' : 'PITCHES'} · ${on ? 'ON' : 'OFF'}`);
    }

    this.fieldHint.setText(watching ? 'Off while you watch. The computer plays on Easy.'
      : !available ? 'Off here. Choose Medium or Hard for mistakes.'
      : mistakes ? 'Either team can drop a catch or throw wild.'
      : 'No dropped catches or wild throws for either team.');
    this.aimHint.setText(watching ? 'The computer bats and pitches for both teams.'
      : !available ? 'Just time your taps. Try Medium or Hard to aim.'
      : !pitches ? 'Just time taps. Turn on Aim Pitches to aim swings.'
      : swings ? 'Aim Pitches lets you aim your bat, too.'
      : 'Just time your swing. Pick a pitch and aim.');
    const fit = { centerX: LEFT.cx, maxW: LEFT.maxW, minGap: 8 };
    row(this.typePills.map(p => p.c), { ...fit, gap: 16 });
    row(this.diffPills.map(p => p.c), { ...fit, gap: 14 });
    row(this.inningPills.map(p => p.c), { ...fit, gap: 16 });
    row([remeasureText(this.fieldHint)], fit);
    row([remeasureText(this.aimHint)], fit);
    row([...this.errorPills.map(p => p.c), this.fieldHelp], { ...fit, gap: 18 });
    row([...this.helperPills.map(p => p.c), this.aimHelp], { ...fit, gap: 12 });
  }

  private resetAll(): void {
    setDifficulty('medium');
    this.settings = getSettings();
    this.settings.errors = true;
    this.settings.swingSpot = true;
    this.settings.pitchLocator = true;
    this.settings.innings = 2;
    saveSettings(this.settings);
    setVenue('park');
    this.venueIdx = 0;
    this.gameType = 'game';
    this.drawPreview();
    this.setVenueLabel(this.currentVenue().name);
    audio.pop();
    this.speak('Reset!');
    this.styleAll();
  }

  // --- Field preview --------------------------------------------------------

  private currentVenue(): VenueDef {
    const ids = Object.keys(VENUES) as VenueId[];
    return VENUES[ids[this.venueIdx % ids.length]];
  }

  private cycleVenue(dir: 1 | -1): void {
    const n = Object.keys(VENUES).length;
    this.venueIdx = (this.venueIdx + dir + n) % n;
    const v = this.currentVenue();
    setVenue(v.id);
    this.drawPreview();
    this.setVenueLabel(v.name);
    audio.pop();
    this.speak(v.name);
  }

  /** A new name is a new width — re-measure and re-centre, never just setText. */
  private setVenueLabel(name: string): void {
    if (!this.previewLabel) return;
    remeasureText(this.previewLabel.setText(name));
    this.layoutVenueRow();
  }

  /**
   * A compact, representative field thumbnail built from the venue's palette
   * (not GameScene.drawField, which is deeply scene-coupled): grass fill with
   * flecks, a dirt diamond, the fence line tinted per style, and a skyline
   * shared with the two gameplay views.
   */
  private drawPreview(): void {
    this.preview?.destroy();
    const v = this.currentVenue();
    const { x, y, w, h } = PREVIEW;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    const left = -w / 2;
    const top = -h / 2;

    // Sky / skyline band behind the fence.
    g.fillStyle(v.look.asphalt ? 0x8fa0ad : 0x8fd0f4, 1);
    g.fillRect(left, top, w, h * 0.28);
    paintBallpark(g, v.look, left, w, () => top + h * 0.28 - 5, h * 0.24);

    // Outfield grass (or asphalt).
    g.fillStyle(v.look.grass, 1);
    g.fillRect(left, top + h * 0.28, w, h * 0.72);
    // Mow stripes / court tint.
    if (v.look.stripes || v.look.mowPattern === 'checker') {
      for (let i = 0; i < 6; i++) {
        if (i % 2 === 0) continue;
        g.fillStyle(v.look.grassDark, 0.5);
        g.fillRect(left + (i * w) / 6, top + h * 0.28, w / 6, h * 0.72);
      }
    }

    // Fence line just under the skyline band.
    g.fillStyle(v.look.fence, 1);
    g.fillRect(left, top + h * 0.28 - 6, w, 8);
    g.fillStyle(lightenInt(v.look.fence, 0.2), 1);
    g.fillRect(left, top + h * 0.28 - 6, w, 2);

    // Dirt infield diamond (a rotated square via a triangle pair).
    const cx = 0;
    const dy = top + h * 0.66;
    const dr = h * 0.3;
    g.fillStyle(v.look.dirt, 1);
    g.fillTriangle(cx, dy - dr, cx - dr * 1.2, dy, cx + dr * 1.2, dy);
    g.fillTriangle(cx - dr * 1.2, dy, cx + dr * 1.2, dy, cx, dy + dr);
    // Bases + mound dots.
    g.fillStyle(COLORS.white, 1);
    [
      [cx, dy - dr],
      [cx - dr * 1.2, dy],
      [cx + dr * 1.2, dy],
      [cx, dy + dr],
    ].forEach(([bx, by]) => g.fillRect(bx - 3, by - 3, 6, 6));
    g.fillStyle(shadeInt(v.look.dirt, 0.1), 1);
    g.fillCircle(cx, dy - dr * 0.1, 6);

    // A few grass flecks for texture (deterministic, rng-free).
    grassFlecks(
      g,
      left,
      top + h * 0.28,
      w,
      h * 0.72,
      lightenInt(v.look.grass, 0.18),
      v.look.grassDark,
      40
    );

    c.add(g);

    // Rounded frame on top.
    const frame = this.add.graphics();
    frame.lineStyle(6, COLORS.ink, 1);
    frame.strokeRoundedRect(left, top, w, h, 16);
    c.add(frame);

    // Mask the fill to the rounded rect so corners read clean.
    const maskG = this.make.graphics({});
    maskG.fillStyle(0xffffff);
    maskG.fillRoundedRect(x + left, y + top, w, h, 16);
    g.setMask(maskG.createGeometryMask());

    this.preview = c;
  }

  // --- Actions --------------------------------------------------------------

  private speak(word: string): void {
    audio.say(word + '!', commentatorProfile('A'), 'flush');
  }

  private playBall(): void {
    audio.unlock();
    audio.pop();
    if (this.gameType === 'game') {
      // Into the draft; finishDraft routes to Lineup (classic) or Game (kid).
      this.scene.start('Schoolyard', { straightToDraft: true });
      return;
    }
    // PRACTICE / WATCH: a quick random 9-v-9, no draft.
    const shuffled = [...ROSTER].sort(() => Math.random() - 0.5).map((ch) => ch.id);
    this.scene.start('Game', {
      playerTeam: shuffled.slice(0, TEAM_SIZE),
      aiTeam: shuffled.slice(TEAM_SIZE, TEAM_SIZE * 2),
      practice: this.gameType === 'practice',
      spectator: this.gameType === 'watch',
    });
  }
}
