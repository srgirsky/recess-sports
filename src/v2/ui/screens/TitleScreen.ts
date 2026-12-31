// ---------------------------------------------------------------------------
// The title. PLAY remains the one dominant verb; the clubhouse is a quiet door
// back to things the player has already earned.
//
// ★ DESIGN PILLAR, NOT MINIMALISM: "minimal reading, icon- and voice-forward".
// The audience is four to eight, and a four-year-old cannot read RECESS SPORTS
// either — the wordmark is a picture to them. So there is exactly one dominant
// thing to do and it is the biggest thing on screen.
//
// ★ AND THE PARK IS BEHIND IT, LIVE. v1's title is a drawn schoolyard in a
// Phaser scene; here the title is DOM over the 3D field as it loads, then
// reveals the place they are about to play in. That
// is free, and it is the reason `Router` does not tear the world down to show a
// screen.
// ---------------------------------------------------------------------------

import { button, el } from '../dom';
import type { Screen } from '../Router';
import { getCharacter } from '../../../data/characters';
import { portrait } from '../portrait';
import { portraitFloorShare } from '../../render/characterPortrait';
import { assetUrl } from '../../render/assets';
import { setGameChoice } from '../../../data/gameChoice';

export class TitleScreen implements Screen {
  static startup(state: 'loading' | 'error'): TitleScreen {
    const noop = () => {};
    return new TitleScreen(noop, noop, noop, noop, state);
  }

  constructor(
    private readonly onPlay: () => void,
    private readonly onClubhouse: () => void,
    private readonly onSeason: () => void,
    private readonly onModes: () => void,
    private readonly startup?: 'loading' | 'error',
    private readonly onTball?: () => void
  ) {}

  mount(): HTMLElement {
    const root = el('div', 'screen screen--title');

    // The game is a character product. Put the cast on the front door rather
    // than asking a wordmark and an empty field to sell them by implication.
    const lockup = el('div', 'title-lockup');
    const hero = (id: string, mod: string): HTMLElement => {
      const c = getCharacter(id);
      const frame = el('div', `title-hero title-hero--${mod}`);
      frame.setAttribute('aria-hidden', 'true');
      // ★ THE KIDS STAND ON THE SILL. The portrait keeps floor below the
      // shoes, so an image bottom-aligned to the lockup hovered its kid a
      // twelfth of its height above the window sill, doubled in mid-air by a
      // hard offset shadow (2026-09-29 playthrough). The image drops by that
      // floor, derived from the portrait camera, and a contact shadow sits
      // where the shoes meet the line.
      frame.style.setProperty('--floor-share', String(portraitFloorShare()));
      frame.appendChild(portrait(c, '', { street: true }));
      return frame;
    };

    const card = el('div', 'title-card');
    card.append(
      el('h1', 'title-card__mark', 'RECESS'),
      el('h1', 'title-card__mark title-card__mark--two', 'SPORTS'),
      el('p', 'title-card__tag', this.startup === 'loading'
        ? 'getting the team ready…'
        : this.startup === 'error' ? '3D couldn’t start · try Classic' : 'pick your team · play ball')
    );
    if (this.startup) card.querySelector('.title-card__tag')?.setAttribute('role', 'status');
    lockup.append(hero('nostrike', 'left'), card, hero('wheelchair_ace', 'right'));

    // ★ THE ONE DOMINANT VERB. `⚾ PLAY` rather than a menu of modes: choosing a
    // mode is reading, and setup is a later screen's problem. The quiet
    // clubhouse is retrospective—it never stands between a kid and a game.
    const actions = el('div', 'title-actions');
    actions.append(
      button(this.startup === 'error' ? '↻ TRY AGAIN' : this.startup === 'loading' ? '⚾ LOADING…' : '⚾  PLAY',
        this.startup === 'error' ? () => location.reload() : this.onPlay, 'btn--hero'),
      button('🏠  CLUBHOUSE', this.onClubhouse, 'btn--quiet btn--clubhouse'),
      button('🏆  SEASON', this.onSeason, 'btn--quiet btn--season'),
      button('🎯  MORE GAMES', this.onModes, 'btn--quiet btn--modes')
    );
    if (this.startup) {
      for (const action of actions.querySelectorAll('button')) {
        action.disabled = !(this.startup === 'error' && action.classList.contains('btn--hero'));
      }
    }

    // ★ THE WAY TO v1, AND IT IS DELIBERATELY SMALL. v2 took the front door
    // at the cutover, and v1 still has its own setup shell. Nobody
    // should have to guess its URL. It is the only text on this screen a
    // four-year-old is not expected to read, which is why it is last, quiet,
    // and below the thing they came for. Choosing it is REMEMBERED
    // (data/gameChoice.ts): the front door sends this browser back to CLASSIC
    // until CLASSIC's own ✨ 3D button says otherwise.
    const classic = button('🕹  CLASSIC', () => {
      setGameChoice('classic');
      location.href = assetUrl('../classic/');
    }, 'btn--quiet btn--small');

    // Small, persistent production disclosure. It is not a decision a child
    // must read, so it stays outside the one-dominant-verb hierarchy.
    const voiceDisclosure = el('p', 'title-voice-note', 'Character voices include AI-generated performances.');

    const shortcuts = el('div', 'title-shortcuts');
    if (this.onTball) {
      const tball = button('🐣 T-BALL', this.onTball, 'btn--quiet btn--small btn--tball');
      tball.setAttribute('aria-label', 'T-Ball with automatic teams');
      shortcuts.append(tball);
    }
    shortcuts.append(classic);
    root.append(lockup, actions, shortcuts, voiceDisclosure);
    return root;
  }
}
