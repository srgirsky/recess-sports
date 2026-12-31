// ---------------------------------------------------------------------------
// The Result screen. `resultModel.ts` decides what it says.
//
// ★ "GOOD GAME!" AND NOT "YOU LOSE". v1's online mode already made this call for
// a disconnect — a "no-blame GOOD GAME!" — and it is the right one for a losing
// scoreline too, for a four-to-eight audience whose next decision is whether to
// press PLAY AGAIN. The score is right there and says who won; the headline does
// not need to twist the knife.
//
// ★ THE GAME ENDS ON THE GREEN BOARD, NOT A GREY CARD. BB2026 closes every game
// on the diegetic line-score scoreboard with portraits (reference notes,
// screenshot 6), and the round-2 re-audit called our dark card the last plain
// rectangle in the product. The board is the inning-break board's own language
// — same builder (`lineScoreTable.ts`), same scoreboard green — and the award
// chips wear the season screen's portrait-card idiom, so Friday's pennant and
// tonight's game read as one product.
// ---------------------------------------------------------------------------

import { button, el } from '../dom';
import type { Screen } from '../Router';
import { portrait } from '../portrait';
import { lineScoreHTML } from '../lineScoreTable';
import { verdictLine, type ResultModel } from '../resultModel';
import type { Character } from '../../../data/types';

export class ResultScreen implements Screen {
  private againBtn: HTMLButtonElement | null = null;

  /**
   * Relabel the left-hand button after the screen is up — an online rematch
   * is a vote, so the button has to say it is waiting, or that it cannot.
   */
  setAgain(label: string, enabled = true): void {
    if (!this.againBtn) return;
    this.againBtn.textContent = label;
    this.againBtn.disabled = !enabled;
  }

  constructor(
    private readonly model: ResultModel,
    /** Full character lookup — the custom captain has a face here too. */
    private readonly lookup: (id: string) => Character,
    private readonly onAgain: () => void,
    private readonly onHome: () => void,
    private readonly labels: { headline?: string; again?: string; home?: string } = {}
  ) {}

  mount(): HTMLElement {
    const m = this.model;
    const root = el('div', `screen screen--result is-${m.verdict}`);

    const board = el('div', 'result-board');
    board.appendChild(el('h1', 'result-board__verdict', this.labels.headline ?? verdictLine(m.verdict)));
    board.appendChild(
      el('p', 'result-board__note', m.walkOff ? '⚡ WALK-OFF!' : `${m.innings} INNINGS · FINAL`)
    );

    // The line score, in scoreboard order — away on top, exactly as the
    // between-innings board draws it, from the same builder.
    const innings = m.lineScore.length;
    const html = lineScoreHTML('result-board', Math.max(innings, 1), [
      { name: m.awayName.toUpperCase(), cells: m.lineScore.map((s) => s[0]), total: m.awayRuns },
      { name: m.homeName.toUpperCase(), cells: m.lineScore.map((s) => s[1]), total: m.homeRuns },
    ]);
    const table = el('div', 'result-board__table');
    const headRow = el('div', 'result-board__row result-board__row--head');
    headRow.innerHTML = html.head;
    const awayRow = el('div', `result-board__row${m.awayRuns > m.homeRuns ? ' is-winner' : ''}`);
    awayRow.innerHTML = html.rows[0];
    const homeRow = el('div', `result-board__row${m.homeRuns > m.awayRuns ? ' is-winner' : ''}`);
    homeRow.innerHTML = html.rows[1];
    table.append(headRow, awayRow, homeRow);
    board.appendChild(table);

    // The stars, as portrait cards — the season screen's award idiom, shared
    // classes and all. Each is skipped when nobody earned it, rather than
    // shown empty: an award with a blank next to it reads as a bug to a
    // parent and as nothing at all to a kid.
    const stars = el('div', 'season-awards result-board__stars');
    const labels = new Map<string, string[]>();
    for (const [icon, label, id] of [
      ['🏅', 'YOUR STAR', m.yourStarId ?? null],
      ['⭐', 'MVP', m.mvpId],
      ['💥', m.homers ? m.homers + (m.homers === 1 ? ' HOMER' : ' HOMERS') : 'HOMERS', m.homerId],
      ['🔥', m.strikeouts ? m.strikeouts + ' K THROWN' : 'K THROWN', m.strikeoutId],
    ] as Array<[string, string, string | null]>) {
      if (!id) continue;
      labels.set(id, [...labels.get(id) ?? [], `${icon} ${label}`]);
    }
    for (const [id, awards] of labels) {
      const c = this.lookup(id);
      const card = el('div', 'season-award');
      if (id === m.yourStarId) card.classList.add('is-your-star');
      const art = el('span', 'season-award__art');
      const uniform = m.uniforms?.[id];
      art.appendChild(portrait(c, '', { street: uniform === undefined, uniform }));
      const title = el('div', 'result-award-titles');
      title.append(...awards.map(label => el('strong', 'season-award__label', label)));
      card.append(
        title,
        art,
        el('span', 'season-award__name', c.name)
      );
      stars.appendChild(card);
    }
    if (stars.childElementCount > 0) board.appendChild(stars);

    const actions = el('div', 'result-actions');
    this.againBtn = button(this.labels.again ?? '⚾  PLAY AGAIN', this.onAgain, 'btn--hero');
    actions.append(
      this.againBtn,
      button(this.labels.home ?? '🏠  HOME', this.onHome, 'btn--quiet')
    );

    // The board scrolls inside `.screen-scroll` on short frames; the actions
    // stay on glass (the hero rule this repo now audits for).
    const scroll = el('div', 'screen-scroll');
    scroll.appendChild(board);
    root.append(scroll, actions);
    return root;
  }
}
