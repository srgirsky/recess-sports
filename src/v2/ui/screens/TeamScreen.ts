// ---------------------------------------------------------------------------
// "What are we called?" — a colour, a logo, and the name that falls out of them.
//
// ★ NAMING WITH NO READING AND NO TYPING. `systems/team.ts` already had the
// idea and v2 gets it whole: the team's NAME is the spoken colour plus the
// spoken logo — "THE TEAL ROCKETS" — so a four-year-old names their team by
// pointing at a colour they like and an animal they like. There is no text
// field anywhere in this game, and there should not be.
//
// ★ AND THE COLOUR IS NOT DECORATION. It is the uniform the nine kids you just
// drafted actually wear on the field, which is the only thing that makes the
// two sides tellable apart at play distance. `pickRival` picks an opponent that
// does not clash.
// ---------------------------------------------------------------------------

import { setupHelp } from '../../../ui/setupHelp';
import { button, el } from '../dom';
import type { Screen } from '../Router';
import {
  TEAM_COLOR_NAMES,
  TEAM_LOGOS,
  teamName,
  type TeamIdentity,
} from '../../../systems/team';
import { UNIFORM_COLORS } from '../../../art/palette';
import { GAME_LENGTHS } from '../../game/GameView';
import type { VenueId } from '../../sim/field';
import type { Skill } from '../../sim/assist';

/**
 * How hard, as a picture: a chick for T-BALL up to a star. The sim owns what
 * each level does (`sim/assist.ts`); the chip only names it.
 */
export const SKILL_OPTIONS: ReadonlyArray<{ id: Skill; icon: string; label: string }> = [
  { id: 'tball', icon: '🐣', label: 'T-BALL' },
  { id: 'rookie', icon: '🧢', label: 'ROOKIE' },
  { id: 'normal', icon: '⚾', label: 'NORMAL' },
  { id: 'allstar', icon: '⭐', label: 'ALL-STAR' },
];

/** Every playable geometry must have one reachable, icon-first chip. */
export const VENUE_OPTIONS: ReadonlyArray<{ id: VenueId; icon: string; label: string }> = [
  { id: 'park', icon: '🌳', label: 'PARKS #2' },
  { id: 'sandlot', icon: '🏖️', label: 'SANDY FLATS' },
  { id: 'blacktop', icon: '🏙️', label: 'BLACKTOP' },
  { id: 'tin_can', icon: '🧱', label: 'TIN CANS' },
  { id: 'cement', icon: '🏪', label: 'CEMENT' },
  { id: 'steele', icon: '🏡', label: 'STEELE' },
  { id: 'playground', icon: '🛝', label: 'COMMONS' },
  { id: 'eckman', icon: '🌾', label: 'ECKMAN' },
  { id: 'dirt_yards', icon: '🛞', label: 'DIRT YARDS' },
  { id: 'big_city', icon: '🏟️', label: 'BIG CITY' },
  { id: 'dome', icon: '🌐', label: 'THE DOME' },
];

export class TeamScreen implements Screen {
  private choice: TeamIdentity;
  private nameEl!: HTMLElement;
  private root!: HTMLElement;

  private innings: number;

  private night: boolean;
  private venue: VenueId;
  private skill: Skill;

  constructor(
    start: TeamIdentity,
    startInnings: number,
    startNight: boolean,
    startVenue: VenueId,
    private readonly onInnings: (n: number) => void,
    private readonly onNight: (night: boolean) => void,
    private readonly onVenue: (v: VenueId) => void,
    private readonly onPreview: (t: TeamIdentity) => void,
    private readonly onReady: (t: TeamIdentity) => void,
    startSkill: Skill = 'normal',
    private readonly onSkill: (s: Skill) => void = () => {},
    /** Opens the batting order; the suggested order bats if it is never tapped. */
    private readonly onOrder?: () => void,
    private readonly read?: (line: string) => void
  ) {
    this.skill = startSkill;
    this.choice = { ...start };
    this.innings = startInnings;
    this.night = startNight;
    this.venue = startVenue;
  }

  mount(): HTMLElement {
    this.root = el('div', 'screen screen--team');

    const head = el('div', 'draft-head');
    head.appendChild(el('h1', 'draft-head__title', 'GAME SETUP'));
    this.nameEl = el('p', 'team-name');
    head.appendChild(this.nameEl);

    // Colours, as the jerseys they actually are.
    const colours = el('div', 'team-row');
    TEAM_COLOR_NAMES.forEach((label, i) => {
      const swatch = button('', () => this.set({ color: i }), 'swatch');
      swatch.style.background = UNIFORM_COLORS[i]?.jersey ?? '#888';
      swatch.dataset.color = String(i);
      swatch.setAttribute('aria-label', label);
      colours.appendChild(swatch);
    });

    const logos = el('div', 'team-row');
    TEAM_LOGOS.forEach((logo, i) => {
      const b = button('', () => this.set({ logo: i }), 'logo');
      b.appendChild(el('span', 'logo__icon', logo.icon));
      b.dataset.logo = String(i);
      b.setAttribute('aria-label', logo.name);
      logos.appendChild(b);
    });

    // Show both the rule and the estimate. "Three innings" means nothing
    // to a six-year-old or to the adult deciding whether there is time before
    // dinner; "9 min" means something to both. The numbers are measured, not
    // guessed — see GAME_LENGTHS.
    const lengths = el('div', 'team-row team-row--length');
    for (const choice of GAME_LENGTHS) {
      const b = button('', () => this.setInnings(choice.innings), 'length');
      b.dataset.innings = String(choice.innings);
      b.setAttribute('aria-label', `${choice.label}, ${choice.innings} innings, about ${choice.minutes} minutes`);
      b.append(
        el('span', 'length__label', `${choice.innings} INNINGS`),
        el('span', 'length__mins', `${choice.label} · ${choice.minutes} min`)
      );
      lengths.appendChild(b);
    }

    // ★ DAY OR NIGHT — BB2026's sun/moon, and the same preview rule as the
    // colours: tapping the moon flips the REAL park behind this screen,
    // because it is the park the game is about to start in.
    const times = el('div', 'team-row team-row--time');
    for (const t of [
      { night: false, icon: '☀️', label: 'DAY' },
      { night: true, icon: '🌙', label: 'NIGHT' },
    ]) {
      const b = button('', () => this.setNight(t.night), 'timechip');
      b.dataset.night = String(t.night);
      b.setAttribute('aria-label', t.label);
      b.append(el('span', 'timechip__icon', t.icon), el('span', 'timechip__label', t.label));
      times.appendChild(b);
    }

    // ★ WHERE we play — BB2026's field select, as chips. Same preview rule:
    // the park behind this screen rebuilds as you tap.
    const venues = el('div', 'team-row team-row--venue');
    for (const v of VENUE_OPTIONS) {
      const b = button('', () => this.setVenue(v.id), 'timechip venuechip');
      b.dataset.venue = v.id;
      b.setAttribute('aria-label', v.label);
      b.append(el('span', 'timechip__icon', v.icon), el('span', 'timechip__label', v.label));
      venues.appendChild(b);
    }

    // ★ HOW HARD — a picture per level. T-BALL is for the four-year-old who
    // wants to hit it every time; ALL-STAR is for the eight-year-old who
    // already does.
    const skills = el('div', 'team-row team-row--skill');
    for (const k of SKILL_OPTIONS) {
      const b = button('', () => this.setSkill(k.id), 'timechip skillchip');
      b.dataset.skill = k.id;
      b.setAttribute('aria-label', k.label);
      b.append(el('span', 'timechip__icon', k.icon), el('span', 'timechip__label', k.label));
      skills.appendChild(b);
    }

    // The choice rows scroll inside `.screen-scroll`; the head and the hero
    // stay on glass, so PLAY BALL is always visible (round-2 re-audit).
    const scroll = el('div', 'screen-scroll');
    const guide = setupHelp([
      ['T-Ball', 'Fastballs down the middle. Lots of swing help. Rivals won’t steal.'],
      ['Rookie', 'Mixed pitches and some swing help. Rivals won’t steal.'],
      ['Normal', 'Aim at the gold arrows. Time your swing. Watch for steals!'],
      ['All-Star', 'Tougher hitters. Pitches aimed at the edges of the box.'],
      ['Pitching', 'Tap inside the box. A wide pink ring means the pitch can stray farther. Aim for the middle! When time runs out, your pitcher throws for you.'],
      ['Game length', 'Each inning gives both teams a turn to bat. Minutes are an estimate.'],
      ['Team name', 'Pick a jersey color and a logo to name your team.'],
      ['Field', 'Tap a park to see it behind your team. Try day or night. The fences and the way the ball bounces change from park to park.'],
      ...(this.onOrder ? [['Batting order', 'Choose who bats first and who follows. Skip this to use the suggested order.'] as const] : []),
    ], this.read);
    // Keep all four levels together, including on short landscape screens.
    guide.classList.add('setup-guide-levels');
    this.root.append(guide);
    const actions = el('div', 'team-actions');
    const help = button('? HELP', () => guide.showModal(), 'btn--small btn--quiet');
    // Flip whole groups instead of leaving a half-hidden row behind Play.
    // Keep every control mounted so previews, selection and focus survive.
    const basics = el('div', 'setup-page setup-page--game');
    const extras = el('div', 'setup-page setup-page--park');
    extras.hidden = true;
    const more = button('PARK & ORDER →', () => {
      extras.hidden = !extras.hidden;
      basics.hidden = !extras.hidden;
      more.textContent = extras.hidden ? (this.onOrder ? 'PARK & ORDER →' : 'PARK →') : '← TEAM';
      more.setAttribute('aria-expanded', String(!extras.hidden));
      scroll.scrollTop = 0;
    }, 'btn--small btn--quiet setup-switch');
    if (!this.onOrder) more.textContent = 'PARK →';
    more.setAttribute('aria-expanded', 'false');
    actions.append(help, button('⚾ PLAY BALL', () => this.onReady(this.choice), 'btn--hero'), more);
    basics.append(skills, lengths, colours, logos);
    extras.append(times);
    if (this.onOrder) {
      const order = el('div', 'team-row team-row--order');
      const b = button('', () => this.onOrder?.(), 'timechip btn--order');
      b.append(el('span', 'timechip__icon', '📋'), el('span', 'timechip__label', 'BATTING ORDER'));
      order.appendChild(b);
      extras.appendChild(order);
    }
    extras.appendChild(venues);
    scroll.append(basics, extras);
    this.root.append(head, scroll, actions);
    this.paint();
    return this.root;
  }

  private setVenue(v: VenueId): void {
    this.venue = v;
    this.onVenue(v);
    this.paint();
  }

  private setSkill(skill: Skill): void {
    this.skill = skill;
    this.onSkill(skill);
    this.paint();
  }

  private setNight(night: boolean): void {
    this.night = night;
    this.onNight(night);
    this.paint();
  }

  private setInnings(n: number): void {
    this.innings = n;
    this.onInnings(n);
    this.paint();
  }

  private set(patch: Partial<TeamIdentity>): void {
    this.choice = { ...this.choice, ...patch };
    this.paint();
    // ★ THE PREVIEW IS THE REAL THING. The kids on the field behind this screen
    // change colour as you tap, because they are the same characters the game
    // is about to start with — there is no mock-up to drift from the game.
    this.onPreview(this.choice);
  }

  private paint(): void {
    this.nameEl.textContent = teamName(this.choice);
    for (const node of this.root.querySelectorAll<HTMLElement>('.swatch')) {
      mark(node, Number(node.dataset.color) === this.choice.color);
    }
    for (const node of this.root.querySelectorAll<HTMLElement>('.logo')) {
      mark(node, Number(node.dataset.logo) === this.choice.logo);
    }
    for (const node of this.root.querySelectorAll<HTMLElement>('.length')) {
      mark(node, Number(node.dataset.innings) === this.innings);
    }
    for (const node of this.root.querySelectorAll<HTMLElement>('.skillchip')) {
      mark(node, node.dataset.skill === this.skill);
    }
    // By its own attribute, not by exclusion: `.timechip:not(...)` also caught
    // the BATTING ORDER button, which then read as picked by day and as
    // disabled at night.
    for (const node of this.root.querySelectorAll<HTMLElement>('.timechip[data-night]')) {
      mark(node, (node.dataset.night === 'true') === this.night);
    }
    for (const node of this.root.querySelectorAll<HTMLElement>('.venuechip')) {
      mark(node, node.dataset.venue === this.venue);
    }
  }
}

/**
 * One call so the look and the announcement cannot disagree: a chip that is
 * gold is also `aria-pressed`. Colour alone told a sighted player which
 * choice was live and told a screen reader nothing.
 */
function mark(node: HTMLElement, picked: boolean): void {
  node.classList.toggle('is-picked', picked);
  node.setAttribute('aria-pressed', String(picked));
}
