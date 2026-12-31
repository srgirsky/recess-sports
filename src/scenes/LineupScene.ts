// ---------------------------------------------------------------------------
// Lineup screen (CLASSIC only): between the draft and the game, set your
// batting order, positions, and starting pitcher. Icon-forward for the age
// band: tap a kid, tap another kid — they trade places. Left column = the
// 1-9 batting order; right = a chalk mini-diamond with the 9 position pads
// (the kid on the mound pad IS your starting pitcher). AUTO re-deals the
// smart default; GO plays ball. Kid mode never sees this screen.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, COLORS } from '../config';
import { getCharacter } from '../data/characters';
import type { TeamState } from '../data/types';
import type { PositionId } from '../systems/geometry';
import { storyLineup } from '../systems/quirks';
import { autoAssign, swapOrder, swapPositions, validateLineup, type LineupPlan } from '../systems/lineup';
import { makeButton } from '../ui/Button';
import { heading, ribbon, pill, FONT } from '../ui/theme';
import { column, hitFromBox, MIN_TOUCH, row, tagUi } from '../ui/layout';
import { activeSession, dropSession } from '../net/peer';
import { popIn } from '../ui/anim';
import * as audio from '../systems/audio';
import { kidVoice, commentatorProfile } from '../systems/voices';
import {
  getTeamIdentity,
  setTeamIdentity,
  teamName,
  pickRival,
  TEAM_LOGOS,
  type TeamIdentity,
} from '../systems/team';
import { poseKey, queueTeamTextures, setTeamVariant, teamSuffix } from '../art/textureFactory';
import { UNIFORM_COLORS } from '../art/palette';
import { getGamesPlayed } from '../systems/picklog';
import { getSeason, saveSeason } from '../systems/season';
import { finalOpponent } from '../systems/league';

/** Game init payload once lineups exist: teams + optional full plans. */
export interface GameInitData extends TeamState {
  playerPlan?: LineupPlan;
  aiPlan?: LineupPlan;
  /** Team identities (CLASSIC): drive jersey variants + spoken team names. */
  identity?: TeamIdentity;
  rival?: TeamIdentity;
  /** Batting practice: endless pitches, no outs, no innings, big DONE button. */
  practice?: boolean;
  /** Spectator (WATCH): both teams CPU-driven, no human input. */
  spectator?: boolean;
  /** This game counts toward the Recess Week season. */
  seasonGame?: boolean;
  /** …and it is Saturday's championship (systems/league.ts), not a weekday. */
  seasonFinal?: boolean;
  /** Pass-and-play: both seats human-batted, the batting player holds the device.
   *  Net: two devices — the host runs the one true sim, the guest mirrors. */
  matchType?: 'solo' | 'passplay' | 'net';
  /** Two-device play only: which end of the wire this device is. */
  netRole?: 'host' | 'guest';
}

/** Where each position pad sits on the mini-diamond (screen coords). */
const PAD_SPOTS: Record<PositionId, { x: number; y: number }> = {
  C: { x: 700, y: 520 },
  P: { x: 700, y: 420 },
  '1B': { x: 800, y: 400 },
  '2B': { x: 758, y: 310 },
  SS: { x: 642, y: 310 },
  '3B': { x: 600, y: 400 },
  LF: { x: 570, y: 218 },
  CF: { x: 700, y: 185 },
  RF: { x: 830, y: 218 },
};

interface Chip {
  container: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Arc;
  portrait: Phaser.GameObjects.Image;
  kind: 'order' | 'pos';
  /** Order index or position id. */
  slot: number | PositionId;
}

export class LineupScene extends Phaser.Scene {
  private teams!: TeamState;
  private plan!: LineupPlan;
  private aiPlan!: LineupPlan;
  private chips: Chip[] = [];
  private selected?: Chip;
  private identity!: TeamIdentity;
  private rival!: TeamIdentity;
  private refreshIdentity?: () => void;
  private seasonGame = false;
  private seasonFinal = false;
  private matchType: 'solo' | 'passplay' | 'net' = 'solo';
  private pass: 1 | 2 = 1;
  private aPlan?: LineupPlan; // pass 1's plan, carried into pass 2
  private aIdentity?: TeamIdentity;
  private editingTeam: string[] = [];
  // Net: both devices edit their OWN nine at the same time; PLAY BALL waits
  // for the friend's plan to arrive before either game starts.
  private netRole?: 'host' | 'guest';
  private theirPlan?: LineupPlan;
  private netReady = false; // we pressed PLAY BALL
  private awayIdentity?: TeamIdentity;
  private homeIdentity?: TeamIdentity;

  constructor() {
    super('Lineup');
  }

  create(
    data: TeamState & {
      seasonGame?: boolean;
      seasonFinal?: boolean;
      matchType?: 'solo' | 'passplay' | 'net';
      netRole?: 'host' | 'guest';
      identity?: TeamIdentity;
      rival?: TeamIdentity;
      pass?: 1 | 2;
      aPlan?: LineupPlan;
      aIdentity?: TeamIdentity;
    }
  ): void {
    this.teams = data;
    this.seasonGame = data.seasonGame ?? false;
    this.seasonFinal = data.seasonFinal ?? false;
    this.matchType = data.matchType ?? 'solo';
    this.pass = data.pass ?? 1;
    this.aPlan = data.aPlan;
    this.aIdentity = data.aIdentity;
    this.netRole = data.netRole;
    this.theirPlan = undefined;
    this.netReady = false;
    // Pass-and-play runs this screen twice: pass 1 edits Player 1's nine,
    // pass 2 (after the handoff) edits Player 2's. Net runs it ONCE per
    // device, each editing its own seat concurrently.
    const passB = this.matchType === 'passplay' && this.pass === 2;
    const netGuest = this.matchType === 'net' && this.netRole === 'guest';
    this.editingTeam = passB || netGuest ? data.aiTeam : data.playerTeam;
    this.plan = storyLineup(autoAssign(this.editingTeam));
    this.aiPlan = storyLineup(autoAssign(data.aiTeam));
    this.selected = undefined;
    if (this.matchType === 'net') {
      // Identities were agreed in the lobby — fixed for this game.
      this.awayIdentity = data.identity;
      this.homeIdentity = data.rival;
      this.identity = (netGuest ? data.rival : data.identity) ?? { color: 0, logo: 0 };
      this.rival = (netGuest ? data.identity : data.rival) ?? { color: 1, logo: 1 };
      // The friend's plan may have beaten us here (see SchoolyardScene).
      const early = this.registry.get('netEarlyLineup') as LineupPlan | undefined;
      this.registry.remove('netEarlyLineup');
      if (early) this.theirPlan = early;
      const session = activeSession();
      if (session) {
        const un = session.onMessage((m) => {
          if (m.t === 'lineup') {
            this.theirPlan = m.plan;
            if (this.netReady) this.netStart();
          } else if (m.t === 'draftPick') {
            // Backstop: our ack to the friend's FINAL pick was lost and they
            // are still retransmitting from the draft — re-ack, stateless.
            session.send({ t: 'draftAck', pickNo: m.pickNo });
          }
        });
        const unStatus = session.onStatus((s) => {
          if (s === 'gone') {
            dropSession();
            this.scene.start('Schoolyard', { straightToDraft: false });
          }
        });
        // Heartbeat + staleness ride the Phaser clock, and this screen can sit
        // open for minutes. Without a tick here the friend's device (still in
        // the draft, or already ticking) hears silence, calls the channel
        // lost, and a host that does so can never recover: only a guest
        // re-dials, and this guest does not know anything is wrong.
        const tick = () => activeSession()?.tick(this.time.now);
        this.events.on('update', tick);
        this.events.once('shutdown', () => {
          un();
          unStatus();
          this.events.off('update', tick);
        });
      }
    } else if (passB) {
      // Player 2's identity is per-session; steer clear of Player 1's color.
      const taken = this.aIdentity?.color ?? -1;
      this.identity = { color: taken === 3 ? 4 : 3, logo: 3 };
    } else {
      this.identity = getTeamIdentity() ?? { color: 0, logo: 0 };
    }
    // Season games face the WEEK's scheduled rival; exhibitions rotate.
    if (this.matchType !== 'net') {
      const season = this.seasonGame ? getSeason() : null;
      // …and the week's team wears the week's colours — the league table and
      // the rival schedule were both built around them.
      if (season) this.identity = season.identity;
      // Saturday's final faces whoever else topped the league table.
      const day = season && this.seasonFinal ? finalOpponent(season) : season?.gameIndex;
      this.rival = season && day != null ? season.rivals[day] : pickRival(this.identity, getGamesPlayed());
    }

    // Chalkboard-green backdrop, like the dugout wall.
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x2f6e4f, 0x2f6e4f, 0x3f8a63, 0x3f8a63, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    // Chalk diamond on the right half.
    const chalk = this.add.graphics();
    chalk.lineStyle(3, 0xffffff, 0.5);
    chalk.strokeCircle(700, 425, 26); // mound
    chalk.lineBetween(700, 520, 810, 408); // home -> 1B line
    chalk.lineBetween(810, 408, 700, 305); // 1B -> 2B
    chalk.lineBetween(700, 305, 590, 408); // 2B -> 3B
    chalk.lineBetween(590, 408, 700, 520); // 3B -> home

    const who =
      this.matchType === 'passplay' ? (this.pass === 2 ? '2️⃣ PLAYER 2' : '1️⃣ PLAYER 1') : '⚾ YOUR';
    ribbon(this, GAME_WIDTH / 2, 46, `${who} LINEUP`);
    heading(this, 145, 96, 'TAP TWO TO SWAP', 22, '#fff4de', { maxW: 196, minFontSize: 16 });
    heading(this, 700, 110, 'POSITIONS', 26, '#fff4de');

    this.buildChips();
    this.buildIdentityPicker();
    this.load.on('complete', this.updatePortraits, this);
    this.events.once('shutdown', () => this.load.off('complete', this.updatePortraits, this));
    this.queueJerseys();

    const auto = makeButton(this, {
      x: 0,
      y: GAME_HEIGHT - 56,
      label: 'AUTO',
      icon: '⚡',
      width: 210,
      height: 74,
      onClick: () => {
        this.plan = storyLineup(autoAssign(this.editingTeam));
        this.selected = undefined;
        audio.pop();
        this.buildChips();
      },
    });
    const play = makeButton(this, {
      x: 0,
      y: GAME_HEIGHT - 56,
      label: 'PLAY BALL!',
      icon: '▶',
      width: 260,
      height: 74,
      onClick: () => this.go(),
    });
    // Leave home plate clear all the way through the catcher's label.
    row([auto, play], { left: 60, gap: 48 });
  }

  private go(): void {
    if (!validateLineup(this.plan, this.editingTeam)) return; // can't happen via swaps
    audio.cheer();

    if (this.matchType === 'net') {
      if (this.netReady) return; // double-tap guard
      this.netReady = true;
      activeSession()?.send({
        t: 'lineup',
        seat: this.netRole === 'guest' ? 1 : 0,
        plan: this.plan,
      });
      if (this.theirPlan) {
        this.netStart();
      } else {
        const wait = pill(this, GAME_WIDTH / 2, GAME_HEIGHT - 130, 'waiting for your friend… 🔍', {
          fill: COLORS.cream,
          fontSize: 20,
        });
        this.tweens.add({ targets: wait.container, alpha: 0.5, duration: 500, yoyo: true, repeat: -1 });
      }
      return;
    }

    if (this.matchType === 'passplay' && this.pass === 1) {
      // Hand the device to Player 2 for THEIR lineup + identity.
      audio.say('Player two, your turn!', commentatorProfile('A'), 'flush');
      this.scene.restart({
        ...this.teams,
        matchType: 'passplay',
        pass: 2,
        aPlan: this.plan,
        aIdentity: this.identity,
      });
      return;
    }

    const passB = this.matchType === 'passplay' && this.pass === 2;
    const payload: GameInitData = passB
      ? {
          playerTeam: this.aPlan!.order,
          aiTeam: this.plan.order,
          playerPlan: this.aPlan!,
          aiPlan: this.plan,
          identity: this.aIdentity,
          rival: this.identity,
          matchType: 'passplay',
          seasonGame: false,
        }
      : {
          playerTeam: this.plan.order,
          aiTeam: this.aiPlan.order,
          playerPlan: this.plan,
          aiPlan: this.aiPlan,
          identity: this.identity,
          rival: this.rival,
          seasonGame: this.seasonGame,
          seasonFinal: this.seasonFinal,
        };
    this.cameras.main.fadeOut(240, 0, 0, 0);
    // Jersey variants render in well under a second — but never start the
    // game before the loader has finished baking them.
    const start = () => this.scene.start('Game', payload);
    this.time.delayedCall(260, () => {
      if (this.load.isLoading()) this.load.once('complete', start);
      else start();
    });
  }

  /** Net: both plans known — identical Game payloads on both devices. */
  private netStart(): void {
    const myIsHost = this.netRole !== 'guest';
    const hostPlan = myIsHost ? this.plan : this.theirPlan!;
    const guestPlan = myIsHost ? this.theirPlan! : this.plan;
    const payload: GameInitData = {
      playerTeam: hostPlan.order,
      aiTeam: guestPlan.order,
      playerPlan: hostPlan,
      aiPlan: guestPlan,
      identity: this.awayIdentity,
      rival: this.homeIdentity,
      matchType: 'net',
      netRole: this.netRole,
    };
    this.cameras.main.fadeOut(240, 0, 0, 0);
    const start = () => this.scene.start('Game', payload);
    this.time.delayedCall(260, () => {
      if (this.load.isLoading()) this.load.once('complete', start);
      else start();
    });
  }

  /**
   * MY TEAM: a color-dot row + logo-emoji grid in the middle column. The
   * "name" is the spoken color+logo pair — naming a team requires zero
   * reading. Changing either re-bakes the jersey textures in the background.
   */
  private buildIdentityPicker(): void {
    this.refreshIdentity = undefined;
    // Net: identities were agreed in the lobby — show the badge, no editing.
    const locked = this.matchType === 'net';
    const root = this.add.container(440, 150);
    const title = this.add
      .text(0, -34, 'MY TEAM', { fontFamily: FONT, fontSize: '20px', color: '#fff4de', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setStroke('#14202e', 5);
    const jersey = parseInt(UNIFORM_COLORS[this.identity.color].jersey.slice(1), 16);
    const preview = this.add.circle(0, 16, 34, jersey).setStrokeStyle(4, COLORS.ink, 0.9);
    const logo = this.add.text(0, 16, TEAM_LOGOS[this.identity.logo].icon, { fontSize: '34px' }).setOrigin(0.5);
    root.add([title, preview, logo]);
    if (locked) return;

    // Give each choice the same target even when the glyph is small. Put
    // the two grids between the order and the diamond, above the buttons.
    const choice = (art: Phaser.GameObjects.GameObject, label: string, pick: () => void) => {
      const cell = this.add.container(0, 0, [art]);
      tagUi(cell, { role: 'icon', ox: 0, oy: 0, w: MIN_TOUCH, h: MIN_TOUCH, label });
      hitFromBox(cell);
      cell.on('pointerdown', pick);
      root.add(cell);
      return cell;
    };
    const colors = UNIFORM_COLORS.map((u, i) => {
      const dot = this.add
        .circle(0, 0, 18, parseInt(u.jersey.slice(1), 16))
        .setStrokeStyle(3, i === this.identity.color ? COLORS.gold : COLORS.ink, 1);
      return choice(dot, u.jersey, () => this.setIdentity({ ...this.identity, color: i }));
    });
    const logos = TEAM_LOGOS.map((l, i) => {
      const t = this.add
        .text(0, 0, l.icon, {
          fontSize: i === this.identity.logo ? '34px' : '26px',
        })
        .setOrigin(0.5);
      t.setAlpha(i === this.identity.logo ? 1 : 0.65);
      return choice(t, l.name, () => this.setIdentity({ ...this.identity, logo: i }));
    });
    const rows = [];
    for (const group of [colors, logos]) {
      for (let i = 0; i < group.length; i += 3) {
        const cells = group.slice(i, i + 3);
        row(cells, { centerX: 0, gap: 2 });
        rows.push(cells);
      }
    }
    column(rows, { top: 60, gap: 2 });
    // Keep the registered targets alive for quick colour → logo taps.
    this.refreshIdentity = () => {
      preview.setFillStyle(parseInt(UNIFORM_COLORS[this.identity.color].jersey.slice(1), 16));
      logo.setText(TEAM_LOGOS[this.identity.logo].icon);
      colors.forEach((cell, i) => {
        (cell.getAt(0) as Phaser.GameObjects.Arc).setStrokeStyle(3, i === this.identity.color ? COLORS.gold : COLORS.ink);
      });
      logos.forEach((cell, i) => {
        const active = i === this.identity.logo;
        (cell.getAt(0) as Phaser.GameObjects.Text).setFontSize(active ? 34 : 26).setAlpha(active ? 1 : 0.65);
      });
    };
  }

  private setIdentity(next: TeamIdentity): void {
    const season = this.seasonGame ? getSeason() : null;
    if (season) {
      // A season game keeps the week's scheduled rival, so a colour that
      // matches theirs would put both teams in one jersey: refuse it.
      if (next.color === this.rival?.color) {
        audio.whiff();
        return;
      }
      saveSeason({ ...season, identity: next });
    }
    this.identity = next;
    // Player 2's pick is session-only; only the device owner's seat persists.
    if (!(this.matchType === 'passplay' && this.pass === 2)) {
      setTeamIdentity(next);
      if (!season) this.rival = pickRival(next, getGamesPlayed());
    }
    audio.pop();
    audio.say(`${teamName(next)}!`, commentatorProfile('A'), 'flush');
    this.refreshIdentity?.();
    this.queueJerseys();
  }

  /** Bake team-jersey texture variants in the background. */
  private queueJerseys(): void {
    const chars = (ids: string[]) => ids.map(getCharacter);
    // This pass's team in this pass's colors.
    queueTeamTextures(
      this,
      chars(this.editingTeam),
      { color: this.identity.color, logo: TEAM_LOGOS[this.identity.logo].icon },
      teamSuffix(this.identity.color, this.identity.logo)
    );
    // Solo also bakes the CPU rival here; pass-and-play bakes each team on
    // its own pass (pass 1 already covered Player 1's nine). Net: the OTHER
    // nine is the friend's — which for a guest is playerTeam, not aiTeam. (It
    // used to bake aiTeam for both roles, so a guest dressed its own kids twice
    // and drew the host's whole team as missing-texture boxes.)
    if (this.matchType !== 'passplay') {
      const guest = this.matchType === 'net' && this.netRole === 'guest';
      queueTeamTextures(
        this,
        chars(guest ? this.teams.playerTeam : this.teams.aiTeam),
        { color: this.rival.color, logo: TEAM_LOGOS[this.rival.logo].icon },
        teamSuffix(this.rival.color, this.rival.logo)
      );
    }
    this.load.start();
  }

  /** Both copies of each kid wear the chosen team's uniform. Read the
   * latest selection when loading finishes, even after rapid colour changes. */
  private updatePortraits(): void {
    setTeamVariant(this.editingTeam, teamSuffix(this.identity.color, this.identity.logo));
    for (const chip of this.chips) {
      const key = poseKey(this.idAt(chip), 'stand');
      if (this.textures.exists(key)) chip.portrait.setTexture(key);
    }
  }

  /** (Re)draw every chip from the current plan. */
  private buildChips(): void {
    for (const c of this.chips) c.container.destroy();
    this.chips = [];

    // Batting order: two columns of portrait chips, numbered.
    const order = this.plan.order.map((id, i) => {
      const chip = this.makeChip(i < 5 ? 76 : 236, 0, id, 'order', i, `${i + 1}`);
      this.chips.push(chip);
      return chip.container;
    });
    const lines = order.slice(0, 5).map((first, i) => [first, ...order.slice(i + 5, i + 6)]);
    column(lines, { top: 120, bottom: 532, gap: 2, justify: 'space-between' });

    // Position pads on the diamond.
    const byPos = new Map<PositionId, string>();
    for (const [id, pos] of Object.entries(this.plan.positions)) byPos.set(pos, id);
    for (const [pos, spot] of Object.entries(PAD_SPOTS) as Array<[PositionId, { x: number; y: number }]>) {
      const id = byPos.get(pos);
      if (!id) continue;
      this.chips.push(this.makeChip(spot.x, spot.y, id, 'pos', pos, pos));
    }
  }

  /** One tappable kid chip: portrait + tiny label + selection ring. */
  private makeChip(
    x: number,
    y: number,
    id: string,
    kind: 'order' | 'pos',
    slot: number | PositionId,
    label: string
  ): Chip {
    const char = getCharacter(id);
    const c = this.add.container(x, y);
    const isPitcherPad = kind === 'pos' && slot === 'P';
    const bg = this.add
      .circle(0, 0, kind === 'order' ? 36 : 32, isPitcherPad ? COLORS.gold : COLORS.cream, 1)
      .setStrokeStyle(3, COLORS.ink, 0.85);
    const ring = this.add
      .circle(0, 0, kind === 'order' ? 41 : 37)
      .setStrokeStyle(5, COLORS.gold, 1)
      .setVisible(false);
    const img = this.add.image(0, 2, poseKey(id, 'stand')).setOrigin(0.5, 0.55);
    img.setScale((kind === 'order' ? 62 : 54) / img.height);
    const tag = this.add
      .text(kind === 'order' ? -34 : 0, kind === 'order' ? -26 : 34, label, {
        fontFamily: FONT,
        fontSize: kind === 'order' ? '20px' : '15px',
        color: '#fff4de',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setStroke('#14202e', 5);
    c.add([ring, bg, img, tag]);
    if (kind === 'order') {
      const name = this.add
        .text(44, 0, char.name.split(' ')[0], {
          fontFamily: FONT,
          fontSize: '15px',
          color: '#fff4de',
        })
        .setOrigin(0, 0.5)
        .setStroke('#14202e', 4);
      name.setScale(Math.min(1, 66 / name.width));
      c.add(name);
    }
    // Include the name beside each portrait and the tag below each fielder.
    const box = kind === 'order'
      ? { ox: 31, oy: 0, w: 158, h: 80 }
      : { ox: 0, oy: 4, w: 84, h: 84 };
    c.setSize(box.w, box.h);
    tagUi(c, { role: 'card', ...box, label: char.name.split(' ')[0] });
    hitFromBox(c);
    const chip: Chip = { container: c, ring, portrait: img, kind, slot };
    c.on('pointerdown', () => this.tapChip(chip, char.name));
    popIn(this, c, 1);
    return chip;
  }

  /** Tap-tap swapping, scoped to the chip's own group (order vs positions). */
  private tapChip(chip: Chip, name: string): void {
    if (!this.selected) {
      this.selected = chip;
      chip.ring.setVisible(true);
      audio.pop();
      const id = this.idAt(chip);
      audio.say(name, kidVoice(getCharacter(id)), 'chatter');
      return;
    }
    if (this.selected === chip) {
      this.selected.ring.setVisible(false);
      this.selected = undefined;
      return;
    }
    if (this.selected.kind !== chip.kind) {
      // Switch selection across groups instead of a confusing cross-swap.
      this.selected.ring.setVisible(false);
      this.selected = chip;
      chip.ring.setVisible(true);
      audio.pop();
      return;
    }
    if (chip.kind === 'order') {
      this.plan = swapOrder(this.plan, this.selected.slot as number, chip.slot as number);
    } else {
      this.plan = swapPositions(this.plan, this.idAt(this.selected), this.idAt(chip));
    }
    audio.crack();
    this.selected = undefined;
    this.buildChips();
  }

  private idAt(chip: Chip): string {
    if (chip.kind === 'order') return this.plan.order[chip.slot as number];
    for (const [id, pos] of Object.entries(this.plan.positions)) {
      if (pos === chip.slot) return id;
    }
    return this.plan.order[0];
  }
}
