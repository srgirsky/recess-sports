// ---------------------------------------------------------------------------
// The draft. A roster board feeds one big character spotlight; you take nine.
//
// ★ THE PORTRAITS ARE v1's OWN ART, INLINED. `art/CharacterArt.ts` hand-draws
// each kid as an SVG STRING from their `VisualParams`, which is exactly what a
// DOM card wants — resolution-independent, no image files, and the same thirty
// faces v1 draws, so the two games look like one product rather than two.
// Nothing is copied: this calls the same builder.
//
// ⚠️ AND IT GOES THROUGH `portrait.ts`, WHICH RENDERS IT AS AN <img>. Inlining
// thirty SVGs into one page collapses every gradient id onto the first, so all
// thirty kids wear the first kid's shirt. See that file; it is not a style
// choice.
//
// ★ THE SCHOOLYARD IS THE VOTE EARNING ITS MOMENT. A wall of thirty equally
// small cards makes the cast read as inventory. The full-width live bench stops
// on one kid, keeps both teams physically staged, and asks PICK?; the horizontal
// roster below finds a kid, the big beat confirms them, and only that
// confirmation calls `pickByHuman` and records the vote.
// ---------------------------------------------------------------------------

import { button, el } from '../dom';
import type { Screen } from '../Router';
import {
  completeDraft,
  autoPickSpotlight,
  isDraftComplete,
  pickByCpu,
  pickByFriend,
  pickByHuman,
  startDraft,
  startNetDraft,
  type DraftState,
} from '../draftSession';
import { portrait } from '../portrait';
import { getCharacter } from '../../../data/characters';
import type { Rng } from '../../sim/rng';
import type { Character } from '../../../data/types';
import { neverSwings } from '../../sim/quirks';
import { quirkLabel } from '../../../data/quirkLabels';

/** Read once: the stories are on unless a review URL says `?stories=0` (`GameView.newGame`). */
const STORY_ON = typeof location === 'undefined' || new URLSearchParams(location.search).get('stories') !== '0';
import {
  DRAFT_REACT_SEC,
  DRAFT_WALK_OFF_SEC,
  type DraftSpotlightMode,
} from '../../render/draftPresentation';

/** Let the acting beat and walk-off finish before the CPU owns the spotlight. */
const CPU_BEAT_MS = (DRAFT_REACT_SEC + DRAFT_WALK_OFF_SEC) * 1000 + 120;

/** The four stats a card shows, in the order they read. */
const CARD_STATS = [
  ['contact', '🎯'],
  ['power', '💪'],
  ['speed', '💨'],
  ['pitching', '⚾'],
] as const;

const SPOTLIGHT_STATS = [
  ['contact', '🎯', 'HIT'],
  ['power', '💪', 'POWER'],
  ['speed', '💨', 'RUN'],
  ['pitching', '⚾', 'PITCH'],
  ['fielding', '🧤', 'GLOVE'],
] as const;

/**
 * The other drafter, when it is a friend on another device rather than the
 * CPU. The screen stays what it was — one board, your bench and theirs — and
 * only where the other side's pick COMES FROM changes: off the wire, whenever
 * the friend makes it, instead of off a timer.
 */
export interface DraftFriend {
  /** We pick first (the host does). */
  first: boolean;
  /** We picked: put it on the wire. */
  send(id: string): void;
  /** Hear the friend's picks, in order. Returns the unsubscribe. */
  onPick(fn: (id: string) => void): () => void;
}

export class DraftScreen implements Screen {
  private state: DraftState;
  private root!: HTMLElement;
  private board!: HTMLElement;
  private sizing?: ResizeObserver;
  private spotlight!: HTMLElement;
  private slots!: HTMLElement;
  private status!: HTMLElement;
  private go!: HTMLButtonElement;
  private fill!: HTMLButtonElement;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Set while the CPU is picking, so a fast second tap cannot double-pick. */
  private busy = false;
  private autoFilled = false;
  private spotlightId: string | null;
  private spotlightMode: DraftSpotlightMode = 'pick';
  private unhear: (() => void) | null = null;
  private readyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    allIds: string[],
    private readonly rng: Rng,
    private readonly onPicked: (c: Character) => void,
    private readonly onReady: (playerTeam: string[], aiTeam: string[]) => void,
    /** Lets the one three.js scene perform across the full schoolyard bench. */
    private readonly onSpotlight?: (
      id: string | null,
      pool: readonly string[],
      playerTeam: readonly string[],
      aiTeam: readonly string[],
      host: HTMLElement | null,
      mode: DraftSpotlightMode
    ) => void,
    private readonly lookup: (id: string) => Character = getCharacter,
    playerCaptainId?: string,
    private readonly onBack?: () => void,
    /** An online draft: the friend picking where the CPU would. */
    private readonly friend?: DraftFriend
  ) {
    this.state = friend
      ? startNetDraft(allIds, friend.first)
      : startDraft(allIds, playerCaptainId ? { player: playerCaptainId, rng } : undefined);
    this.spotlightId = this.state.pool[0] ?? null;
    // The guest's board opens on the friend's turn.
    this.busy = this.state.turn !== 'player';
  }

  mount(): HTMLElement {
    this.root = el('div', 'screen screen--draft');

    const head = el('div', 'draft-head');
    head.appendChild(el('h1', 'draft-head__title', 'PICK YOUR TEAM'));
    this.status = el('p', 'draft-head__status');
    this.status.setAttribute('role', 'status');
    head.appendChild(this.status);
    if (this.onBack) head.appendChild(button('← BACK', this.onBack, 'draft-head__back btn--quiet btn--small'));
    this.fill = button('⚡ PICK THE REST', () => this.fillTeam(), 'draft-head__fill btn--quiet btn--small');
    head.appendChild(this.fill);

    this.slots = el('div', 'draft-slots');
    this.board = el('div', 'draft-board');
    // Fit complete cards between the arrows. The short landscape layout
    // uses two vertical columns and does not read this property.
    this.sizing = new ResizeObserver(([entry]) => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const n = Math.max(1, Math.round(entry.contentRect.width / (6.2 * rem)));
      this.board.style.setProperty('--cards', String(n));
    });
    this.sizing.observe(this.board);
    for (const id of this.state.pool) this.board.appendChild(this.card(id));
    this.spotlight = el('aside', 'draft-preview');
    const workbench = el('div', 'draft-workbench');
    // The place comes first: the board is a horizontal bench below the live
    // schoolyard, not a wall a child must cross before reaching the character.
    const browse = el('div', 'draft-browse');
    const page = (direction: number) => {
      const vertical = getComputedStyle(this.board).gridAutoFlow === 'row';
      const size = vertical ? this.board.clientHeight : this.board.clientWidth;
      // Keep one familiar card visible between pages.
      const distance = direction * size * 0.82;
      this.board.scrollBy(vertical ? { top: distance } : { left: distance });
    };
    const prev = button('', () => page(-1), 'draft-browse__prev');
    const next = button('', () => page(1), 'draft-browse__next');
    prev.setAttribute('aria-label', 'Previous players');
    next.setAttribute('aria-label', 'More players');
    browse.append(prev, this.board, next);
    workbench.append(this.spotlight, browse);

    this.go = button('TEAM SETUP →', () => this.finish(), 'btn--hero');
    this.go.classList.add('is-hidden');

    this.root.append(head, this.slots, workbench, this.go);
    this.paint();
    // Subscribed AFTER the first paint: picks that beat this screen here are
    // handed over at once, and each one repaints.
    if (this.friend) this.unhear = this.friend.onPick((id) => this.friendPicked(id));
    return this.root;
  }

  unmount(): void {
    this.sizing?.disconnect();
    this.unhear?.();
    this.unhear = null;
    if (this.readyTimer !== null) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.onSpotlight?.(null, [], [], [], null, 'pick');
  }

  /** One card. */
  private card(id: string): HTMLElement {
    const c = this.lookup(id);
    const node = el('button', 'kid interactive');
    node.type = 'button';
    node.dataset.id = id;
    node.setAttribute('aria-label', `${c.name}: ${c.tagline}`);

    const art = el('div', 'kid__art');
    art.appendChild(portrait(c, c.name, { street: true }));
    node.appendChild(art);
    // A long cast name (the World 1 sheet gives every kid a surname) steps the
    // type down one notch rather than losing its tail to the ellipsis.
    node.appendChild(el('span', c.name.length > 13 ? 'kid__name kid__name--long' : 'kid__name', c.name));

    const bars = el('div', 'kid__bars');
    for (const [key, icon] of CARD_STATS) {
      if (STORY_ON && neverSwings(c) && (key === 'contact' || key === 'power')) continue;
      const row = el('div', 'kid__bar');
      row.appendChild(el('span', 'kid__bar-icon', icon));
      const track = el('span', 'kid__bar-track');
      const fill = el('i', 'kid__bar-fill');
      // 1-10 as a percentage. The bar IS the stat, so it must not be rescaled
      // to make the roster look flatter or spikier than it is.
      fill.style.inlineSize = `${(c.stats[key] / 10) * 100}%`;
      track.appendChild(fill);
      row.appendChild(track);
      bars.appendChild(row);
    }
    node.appendChild(bars);

    node.addEventListener('click', () => this.inspect(id));
    return node;
  }

  /** Put one kid on the big card. Looking is free; confirming is the vote. */
  private inspect(id: string): void {
    if (this.busy || this.state.turn !== 'player' || !this.state.pool.includes(id)) return;
    this.spotlightId = id;
    this.spotlightMode = 'pick';
    this.paint();
  }

  private take(id: string): void {
    if (this.busy || this.state.turn !== 'player') return;
    const next = pickByHuman(this.state, id);
    if (next === this.state) return;
    this.state = next;
    this.busy = true;
    this.spotlightId = id;
    this.spotlightMode = 'mine';
    // ★ THE KID SAYS THEIR OWN NAME, in their own derived voice. It is the most
    // characterful thing v1 does and it costs one call — and it is the moment
    // the vote is cast, so it is also the feedback that the tap registered.
    this.onPicked(this.lookup(id));
    this.paint();

    if (this.friend) {
      // Online the other pick is a person's, and arrives when they make it.
      this.friend.send(id);
      this.readyWhenDone();
      return;
    }

    // ★ THE CPU'S PICK IS SHOWN, NOT SILENT. v1 wanders a "?" spotlight across
    // the wall before its pick walks off; the least this can do is name the kid
    // it took and leave them on screen for a beat. A board where the other
    // team's picks simply vanish reads as kids disappearing.
    this.timer = setTimeout(() => {
      const { state, id: taken } = pickByCpu(this.state, this.rng);
      this.state = state;
      this.reveal(taken);
    }, CPU_BEAT_MS);
  }

  /** The friend's pick, off the wire. Not a vote here — their device took it. */
  private friendPicked(id: string): void {
    const next = pickByFriend(this.state, id);
    if (next === this.state) return;
    this.state = next;
    if (this.timer !== null) clearTimeout(this.timer);
    this.reveal(id);
    this.readyWhenDone();
  }

  /**
   * Online there is no PLAY BALL to tap: when the last pick lands, both
   * devices go together after the reveal's beat. A button would be a second
   * handshake for a kid to get stuck behind.
   */
  private readyWhenDone(): void {
    if (!this.friend || this.readyTimer !== null || !isDraftComplete(this.state)) return;
    this.readyTimer = setTimeout(() => this.finish(), CPU_BEAT_MS);
  }

  /** Show the other side's pick, then hand the spotlight back. */
  private reveal(taken: string | null): void {
    this.busy = false;
    if (taken) {
      this.spotlightId = taken;
      this.spotlightMode = 'cpu';
    }
    this.paint(taken);
    // ★ AND THEN THE SPOTLIGHT COMES BACK. Leaving the CPU's kid up ended
    // the flow: `canPick` needs `spotlightMode === 'pick'`, nothing else
    // re-armed it, so after every CPU reveal the hero slot showed a dead
    // OFF THE BOARD stamp until the player discovered the card row —
    // which, at short viewports, was below the fold. A 6-year-old is not
    // going to find that. After the same beat the reveal itself got, hand
    // the spotlight to the next candidate; a card tap during the beat
    // (which sets `pick` mode itself) wins over this default.
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.spotlightMode !== 'cpu' || isDraftComplete(this.state) || this.state.turn !== 'player') {
        return;
      }
      this.spotlightId = this.state.pool[0] ?? null;
      this.spotlightMode = 'pick';
      this.paint();
    }, CPU_BEAT_MS);
  }

  private fillTeam(): void {
    // Cancel both the pending CPU pick and its reveal before replacing state.
    // Otherwise a late timer can repaint over PLAY BALL after autofill.
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const picked = this.state.playerTeam.length;
    this.state = completeDraft(this.state, this.rng);
    this.busy = false;
    // An automatic pick can put a walk-only kid in the lineup without the
    // player ever seeing that card. Introduce the exception before setup.
    this.autoFilled = true;
    this.spotlightId = autoPickSpotlight(this.state.playerTeam, picked, id => STORY_ON && neverSwings(this.lookup(id)));
    this.spotlightMode = 'mine';
    this.paint();
  }

  /** How many of the nine were filled at the last paint — the newest pops. */
  private painted = 0;

  private paint(cpuTook: string | null = null): void {
    // Your nine slots, filled left to right. The slot that JUST filled pops —
    // BB's trading-card beat, spent on the moment the vote lands in the tray.
    const filled = this.state.playerTeam.filter(Boolean).length;
    if (!this.slots.childElementCount || filled !== this.painted) this.paintSlots(filled);

    // The pool only shrinks. Keep the other cards, their images, keyboard
    // focus and scroll position intact when previewing or taking a kid.
    const done = isDraftComplete(this.state);
    for (const card of this.board.querySelectorAll<HTMLButtonElement>('.kid')) {
      const id = card.dataset.id!;
      if (!this.state.pool.includes(id)) {
        card.remove();
        continue;
      }
      card.disabled = this.busy || done;
      card.setAttribute('aria-pressed', String(this.spotlightMode === 'pick' && this.spotlightId === id));
    }
    this.paintSpotlight();
    // The CPU reveal names its kid AND hands the turn back — without the
    // second half the board reads locked after every reveal (round-2 nit).
    this.status.textContent = cpuTook
      ? isDraftComplete(this.state)
        ? `they took ${this.lookup(cpuTook).name}`
        : `they took ${this.lookup(cpuTook).name} — your turn!`
      : done
        ? 'your team is ready!'
        : this.busy
          ? this.friend
            ? 'your friend is picking… 🔍'
            : 'they’re picking…'
          : this.spotlightMode === 'pick'
            ? `your turn — ${9 - this.state.playerTeam.length} to go`
            : `tap a kid — ${9 - this.state.playerTeam.length} to go`;

    // Online: no auto-fill (every pick on the wire is a person's) and no PLAY
    // BALL (`readyWhenDone`).
    this.go.classList.toggle('is-hidden', !done || !!this.friend);
    this.fill.classList.toggle('is-hidden', done || !!this.friend);
    this.board.classList.toggle('is-locked', this.busy || done);
  }

  private paintSlots(filled: number): void {
    this.slots.replaceChildren();
    for (let i = 0; i < 9; i++) {
      const id = this.state.playerTeam[i];
      const isNew = id !== undefined && i === filled - 1 && filled > this.painted;
      const slot = el('div', `draft-slot${id ? ' is-filled' : ''}${isNew ? ' is-new' : ''}`);
      if (id) {
        const art = el('div', 'draft-slot__art');
        const kid = this.lookup(id);
        art.appendChild(portrait(kid, kid.name, { uniform: 0 }));
        slot.appendChild(art);
      }
      this.slots.appendChild(slot);
    }
    this.painted = filled;
  }

  private paintSpotlight(): void {
    this.spotlight.replaceChildren();
    const id = this.spotlightId;
    if (!id) return;
    const c = this.lookup(id);

    const ribbon = el(
      'div',
      `draft-preview__ribbon is-${this.spotlightMode}`,
      this.spotlightMode === 'mine'
        ? this.autoFilled ? 'AUTO PICK' : 'YOU PICKED'
        : this.spotlightMode === 'cpu'
          ? 'THEY PICKED'
          : 'PICK?'
    );
    const art = el('div', 'draft-preview__art');
    if (this.onSpotlight) {
      art.classList.add('is-live');
      art.setAttribute('role', 'img');
      art.setAttribute('aria-label', `${c.name} performing in 3D`);
    } else {
      // Standalone/tests can still use the shared portrait without a scene.
      art.appendChild(portrait(c, c.name, { street: true }));
    }
    // The trading-card moment: the identity plate wears the card frame and
    // carries the kid's own line, so a pick reads as pulling their card.
    const identity = el('div', 'draft-preview__identity');
    // The ribbon heads the kid's own card: it names the beat for THIS kid, and
    // loose on the stage it either sat in the candidate's column or collided
    // with the bench labels (2026-09-29 review).
    identity.appendChild(ribbon);
    identity.append(
      el('h2', 'draft-preview__name', c.name),
      el('p', 'draft-preview__tagline', c.tagline)
    );
    // The kid's story, named (`GameSpec.stories`): the same words the classic
    // card carries (`data/quirkLabels.ts`), and only while the 3D game is
    // actually playing the stories — a chip for a behaviour that is switched
    // off would be a promise the game does not keep.
    const story = STORY_ON ? quirkLabel(c) : undefined;
    // The walk-only rule replaces both batting ratings, including on small screens.
    if (story && !neverSwings(c)) identity.appendChild(el('p', 'draft-preview__story', story));
    if (c.draftLine) identity.appendChild(el('p', 'draft-preview__line', `“${c.draftLine}”`));

    const ratings = el('div', 'draft-preview__ratings');
    for (const [key, icon, label] of SPOTLIGHT_STATS) {
      const row = el('div', 'draft-rating');
      if (STORY_ON && neverSwings(c) && (key === 'contact' || key === 'power')) {
        row.classList.add('draft-rating--wait');
        row.appendChild(el('span', 'draft-rating__wait', key === 'contact' ? '🚶 NEVER SWINGS' : '4 BALLS → 1ST BASE'));
        ratings.appendChild(row);
        continue;
      }
      row.setAttribute('aria-label', `${label} ${c.stats[key]} out of 10`);
      row.append(el('span', 'draft-rating__icon', icon), el('span', 'draft-rating__label', label));
      const dots = el('span', 'draft-rating__dots');
      for (let i = 1; i <= 10; i++) dots.appendChild(el('i', `draft-rating__dot${i <= c.stats[key] ? ' is-on' : ''}`));
      row.appendChild(dots);
      ratings.appendChild(row);
    }

    // ★ THE STAGE READS THIS LAYOUT. The slot is the empty centre cell the
    // candidate is framed into, and every plate marked `stageCover` is a place
    // no kid's face or feet may be drawn under (GameView.withDraftStage).
    const slot = el('div', 'draft-preview__slot');
    slot.dataset.stageSlot = '';
    const mine = el('div', 'draft-preview__bench is-mine', '⭐ YOUR BENCH');
    const cpu = el('div', 'draft-preview__bench is-cpu', '⚾ THEIR BENCH');
    for (const cover of [ribbon, mine, cpu, identity, ratings]) cover.dataset.stageCover = '';
    this.spotlight.append(mine, cpu, art, slot, identity, ratings);
    const canPick =
      this.spotlightMode === 'pick' &&
      this.state.turn === 'player' &&
      this.state.pool.includes(id) &&
      !this.busy;
    if (canPick) {
      const pick = button('⭐  PICK ME!', () => this.take(id), 'draft-preview__pick');
      pick.dataset.stageCover = '';
      this.spotlight.appendChild(pick);
    }
    else if (isDraftComplete(this.state) && this.friend) {
      const stamp = el('div', 'draft-preview__stamp is-mine', 'GET READY! ⚾');
      stamp.dataset.stageCover = '';
      this.spotlight.appendChild(stamp);
    }
    else if (isDraftComplete(this.state)) {
      // ★ THE WAY FORWARD LIVES IN THE HERO SLOT. The go button used to sit
      // at the bottom of the scroll column — below the fold at laptop sizes,
      // so a child who finished the draft saw no way to continue (round-2
      // re-audit). The slot that sold every pick now sells the game.
      this.go.classList.remove('is-hidden');
      this.go.dataset.stageCover = '';
      this.spotlight.appendChild(this.go);
    } else {
      // Online, the kid in the spotlight while the friend chooses is still on
      // the board — it is simply not our turn.
      const waiting = !!this.friend && this.spotlightMode === 'pick';
      const stamp = el(
        'div',
        `draft-preview__stamp is-${this.spotlightMode}`,
        this.spotlightMode === 'mine' ? 'ON YOUR TEAM!' : waiting ? 'YOUR FRIEND’S TURN' : 'OFF THE BOARD'
      );
      stamp.dataset.stageCover = '';
      this.spotlight.appendChild(stamp);
    }
    this.onSpotlight?.(
      id,
      this.state.pool,
      this.state.playerTeam,
      this.state.aiTeam,
      art,
      this.spotlightMode
    );
  }

  private finish(): void {
    if (!isDraftComplete(this.state)) return;
    this.onReady([...this.state.playerTeam], [...this.state.aiTeam]);
  }
}
