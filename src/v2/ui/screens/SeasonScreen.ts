// ---------------------------------------------------------------------------
// Recess Week: five scheduled rivals, standings, a final and the next league.
// ---------------------------------------------------------------------------

import { getCharacter } from '../../../data/characters';
import type { SeasonState } from '../../../systems/season';
import { leagueProgress } from '../../../systems/leagueProgress';
import { finalOpponent, YOU } from '../../../systems/league';
import { teamName } from '../../../systems/team';
import { UNIFORM_COLORS } from '../../../art/palette';
import { button, el } from '../dom';
import { portrait } from '../portrait';
import type { Screen } from '../Router';
import { seasonModel } from '../seasonModel';

// The app loads the entire league route on demand.
export { leagueMatchup, nextWeek } from '../../../systems/leagueProgress';

export class SeasonScreen implements Screen {
  constructor(
    private readonly season: SeasonState,
    private readonly onPlay: () => void,
    private readonly onDone: (awardIds: string[], advance: boolean) => void,
    private readonly onBack: () => void
  ) {}

  mount(): HTMLElement {
    const model = seasonModel(this.season);
    const league = leagueProgress(this.season);
    const opponent = finalOpponent(this.season);
    const final = this.season.final;
    const title = final?.result === 'W' ? '🏆 CHAMPIONS!'
      : final?.result === 'T' ? '🤝 CO-CHAMPIONS!'
      : final ? '🥈 RUNNERS-UP'
      : opponent !== null ? '🏆 SATURDAY FINAL'
      : league.complete && model.pennant ? '🏆 PENNANT WINNERS!' : '⚾ SEASON';
    const root = el('div', 'screen screen--season');
    const board = el('div', 'season-board');
    const head = el('header', 'season-head');
    head.append(
      el('h1', 'season-head__title', title),
      el('p', 'season-head__team', league.label),
      el('p', 'season-head__record', `${model.teamName}  ·  ${model.wins} W  ·  ${model.losses} L${model.ties ? `  ·  ${model.ties} T` : ''}`)
    );
    board.appendChild(head);

    const days = el('div', 'season-days');
    model.days.forEach((day) => {
      const slot = el('div', `season-day${day.next ? ' is-next' : ''}${day.result ? ' is-played' : ''}`);
      slot.style.setProperty('--team-color', UNIFORM_COLORS[day.rivalColor]?.jersey ?? '#888');
      slot.append(
        el('strong', 'season-day__name', day.day),
        el('span', 'season-day__rival', day.rivalIcon),
        el('span', 'season-day__result', day.result ?? (day.next ? '⚾' : '·'))
      );
      slot.setAttribute('aria-label', `${day.day}, ${day.rivalName}${day.result ? `, ${day.result}` : day.next ? ', next game' : ''}`);
      days.appendChild(slot);
    });
    board.appendChild(days);

    const message = !league.complete && opponent !== null
      ? `VS ${teamName(this.season.rivals[opponent])}` : league.status;
    board.appendChild(el('strong', 'league-status', message));
    if (league.complete) {
      const awards = el('div', 'season-awards');
      model.awards.forEach((award) => {
        const c = getCharacter(award.id);
        const card = el('div', 'season-award');
        const art = el('span', 'season-award__art');
        art.appendChild(portrait(c, '', { street: true }));
        card.append(
          el('strong', 'season-award__label', `${award.icon} ${award.label}`),
          art,
          el('span', 'season-award__name', c.name)
        );
        awards.appendChild(card);
      });
      if (awards.childElementCount > 0) board.appendChild(awards);
      const recipients = model.awards.map((a) => a.id);
      board.append(
        button('⚾  NEXT WEEK', () => this.onDone(recipients, true), 'btn--hero season-finish'),
        button('END SEASON', () => this.onDone(recipients, false), 'btn--quiet season-retire')
      );
    } else {
      const play = opponent !== null ? '🏆 PLAY FINAL' : `⚾  PLAY ${model.days[this.season.gameIndex].day}`;
      board.appendChild(button(play, this.onPlay, 'btn--hero season-play'));
    }

    const table = el('ol', 'league-table');
    board.appendChild(el('strong', 'league-status', 'STANDINGS  ·  TOP 2 PLAY SATURDAY'));
    for (const r of league.table) {
      const mine = r.team === YOU;
      const name = mine ? model.teamName : teamName(this.season.rivals[r.team]);
      const row = el('li', mine ? 'is-mine' : '');
      row.append(el('span', '', name), el('strong', '', `${r.w}–${r.l}${r.t ? '–' + r.t : ''}`));
      table.appendChild(row);
    }
    board.appendChild(table);

    const back = button('←', this.onBack, 'btn--quiet season-back');
    back.setAttribute('aria-label', 'Back to home');
    root.append(board, back);
    return root;
  }
}
