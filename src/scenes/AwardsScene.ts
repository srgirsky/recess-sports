// ---------------------------------------------------------------------------
// End-of-week awards ceremony: a podium of the season's stat leaders (from
// the ACCUMULATED week stats — not the exhibition MVP), spoken intros, cheer
// poses, confetti, trophies into the sticker album. Keep the team for another week or retire.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, COLORS } from '../config';
import { getSeason, saveSeason, clearSeason, wonPennant, wonChampionship } from '../systems/season';
import { nextWeek, leagueProgress } from '../systems/leagueProgress';
import { row } from '../ui/layout';
import { computeAwards } from '../systems/awards';
import { statLine } from '../systems/stats';
import { recordTrophy } from '../systems/album';
import { getCharacter } from '../data/characters';
import { poseKey } from '../art/textureFactory';
import { makeButton } from '../ui/Button';
import { ribbon, heading, panel, FONT } from '../ui/theme';
import { confetti } from '../ui/effects';
import { squashHop } from '../ui/anim';
import * as audio from '../systems/audio';
import { commentatorProfile, kidVoice } from '../systems/voices';
import { mountLayoutOverlay } from '../dev/LayoutOverlay';

export class AwardsScene extends Phaser.Scene {
  constructor() {
    super('Awards');
  }

  create(): void {
    if (import.meta.env.DEV) mountLayoutOverlay(this);
    const season = getSeason();
    if (!season) {
      this.scene.start('Schoolyard', { straightToDraft: false });
      return;
    }
    const pennant = wonPennant(season);
    // Saturday's title outranks the pennant; a tied final is a shared crown.
    const champs = wonChampionship(season);
    const coChamps = season.final?.result === 'T';
    const awards = computeAwards(season.stats, season.playerTeam);

    const bg = this.add.graphics();
    bg.fillGradientStyle(0x3a6b8f, 0x3a6b8f, 0x77a8c9, 0x77a8c9, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const title = champs
      ? '🏆 RECESS CHAMPIONS! 🏆'
      : coChamps
        ? '🤝 CO-CHAMPIONS! 🤝'
        : pennant
          ? '🏆 PENNANT WINNERS! 🏆'
          : '⭐ AWARDS DAY ⭐';
    const crowned = champs || coChamps || pennant;
    ribbon(this, GAME_WIDTH / 2, 54, title, { fill: crowned ? COLORS.gold : COLORS.red });
    confetti(this, champs ? 160 : crowned ? 120 : 60);
    audio.say(
      champs
        ? 'Champions! You won the whole league!'
        : coChamps
          ? 'A tie in the final! Everybody is a champion!'
          : pennant
            ? 'You won the pennant! Unbelievable week!'
            : 'What a week of recess baseball!',
      commentatorProfile('A'),
      'flush'
    );

    const defs: Array<{ id: string | null; label: string; icon: string }> = [
      { id: awards.mvp, label: 'WEEK MVP', icon: '🏆' },
      { id: awards.homerKing, label: 'HOMER KING', icon: '💣' },
      { id: awards.strikeoutKing, label: 'K MACHINE', icon: '🔥' },
    ];
    const winners = defs.filter((d): d is { id: string; label: string; icon: string } => !!d.id);

    winners.forEach((d, i) => {
      const x = GAME_WIDTH / 2 + (i - (winners.length - 1) / 2) * 270;
      const char = getCharacter(d.id);
      panel(this, x, 330, 240, 320, { fill: COLORS.cream, strokeWidth: 5 });
      heading(this, x, 202, `${d.icon} ${d.label}`, 20, '#ffce3a');
      const img = this.add.image(x, 232, poseKey(d.id, 'cheer')).setOrigin(0.5, 0);
      img.setScale(160 / img.height);
      this.time.addEvent({
        delay: 1400 + i * 300,
        loop: true,
        callback: () => squashHop(this, img, { height: 18 }),
      });
      this.add
        .text(x, 420, char.name, { fontFamily: FONT, fontSize: '22px', color: '#14202e', fontStyle: '700' })
        .setOrigin(0.5);
      this.add
        .text(x, 452, statLine(season.stats[d.id]), {
          fontFamily: FONT,
          fontSize: '15px',
          color: '#3a4654',
        })
        .setOrigin(0.5);

      this.time.delayedCall(900 + i * 1400, () => {
        audio.say(`${char.name}!`, kidVoice(char), 'queue');
      });
    });

    const league = leagueProgress(season);
    heading(this, GAME_WIDTH / 2, 129, league.status, 28, '#fff4de', { maxW: 860, minFontSize: 18 });
    // Credit only on exit. Re-opening the podium must never double trophies.
    let finished = false;
    const finish = (advance: boolean) => {
      if (finished) return;
      finished = true;
      for (const winner of winners) recordTrophy(winner.id);
      if (advance) {
        saveSeason(nextWeek(season, Math.random));
        this.scene.start('Season');
      } else {
        clearSeason();
        this.scene.start('Schoolyard', { straightToDraft: false });
      }
    };
    const retire = makeButton(this, {
      x: 0, y: 0, label: 'END SEASON', width: 245, height: 60,
      color: COLORS.cream, onClick: () => finish(false),
    });
    const advance = makeButton(this, {
      x: 0, y: 0, label: 'NEXT WEEK', icon: '⚾', width: 325, height: 78,
      onClick: () => finish(true),
    });
    row([retire, advance], { centerX: GAME_WIDTH / 2, y: GAME_HEIGHT - 70, gap: 34 });
  }
}
