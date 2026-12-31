// ---------------------------------------------------------------------------
// The pause screen. Two big cards, icon-first: keep playing, or go home.
//
// Re-audit #4's second half: a kid trapped in a blowout had NO exit — no
// pause, no quit, no home. This is that exit. It is deliberately tiny: the
// game behind it is frozen by `GameView.setPaused`, not torn down, so KEEP
// PLAYING costs nothing and GO HOME is the title's own flow.
// ---------------------------------------------------------------------------

import { setupHelp } from '../../../ui/setupHelp';
import { button, el } from '../dom';
import type { Screen } from '../Router';

export class PauseScreen implements Screen {
  constructor(
    private readonly onResume: () => void,
    private readonly onQuit: () => void,
    private readonly read?: (line: string) => void
  ) {}

  private readonly resumeKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && !e.repeat && !document.querySelector('.setup-guide[open]')) this.onResume();
  };

  unmount(): void {
    window.removeEventListener('keydown', this.resumeKey);
  }

  mount(): HTMLElement {
    window.addEventListener('keydown', this.resumeKey);
    const root = el('div', 'screen screen--pause');
    const sign = el('header', 'mode-head');
    sign.append(el('h1', 'mode-head__title', '⏸ PAUSED'));
    const cards = el('div', 'mode-cards');
    const resume = button('', this.onResume, 'mode-card');
    resume.setAttribute('aria-label', 'keep playing');
    resume.append(el('span', 'mode-card__icon', '▶'), el('strong', 'mode-card__title', 'KEEP PLAYING'));
    const quit = button('', this.onQuit, 'mode-card');
    quit.setAttribute('aria-label', 'go home');
    quit.append(el('span', 'mode-card__icon', '🏠'), el('strong', 'mode-card__title', 'GO HOME'));
    const guide = setupHelp([
      ['🏏 Bat', 'Move up or down to match the gold arrows. Tap as the ball arrives. Pink arrows mean let it go by.'],
      ['🚶 Winnie', 'Winnie waits instead of swinging. Four balls send her to first.'],
      ['🧢 Bunt', 'Tap Bunt, then tap as the ball arrives for a short hit. Tap Bunt again to go back to swinging.'],
      ['👟 Run', 'Tap Go or the path to run. Stop cancels an extra base. Back turns you around when you have a choice.'],
      ['💨 Steal', 'Tap Steal before a pitch. Tap again to cancel. If you hit the ball, run as usual.'],
      ['⚾ Pitch', 'Tap blue to aim a bending pitch back to the middle. Otherwise tap the box. Pink shows where it may go. The white circle shows where it crossed.'],
      ['🧤 Field', 'Drag anywhere on the field. The named player follows the blue ring. Lift for auto chase. Tap a base to throw or Dive for a close catch.'],
      ['👀 Pick off', 'Throw back to the base before pitching to catch a runner sneaking away.'],
      ['⚡ Juice', 'When juice is on, big plays earn points. Spend them for a big swing, faster feet, better catches or special pitches.'],
    ], this.read, 'How to play');
    const tips = button('', () => guide.showModal(), 'mode-card');
    tips.append(el('span', 'mode-card__icon', '💡'), el('strong', 'mode-card__title', 'HOW TO PLAY'));
    cards.append(resume, tips, quit);
    root.append(sign, cards, guide);
    return root;
  }
}
