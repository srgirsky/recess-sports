import { runnerOrder } from '../../ui/basepaths';
import { basePos, clampToField, type Vec2 } from '../sim/field';
import { extraBaseRisk, baseIsOpen, isForced, isCatchableFly, steeringActive, type PlayState } from '../sim/play';
import { chaseTarget } from '../sim/fielders';
import { showRunningTargets } from './playGuidance';
import './styles/fieldGuidance.css';

export type Bag = 1 | 2 | 3 | 4;
type Point = { x: number; y: number };
type Project = (p: Vec2, h?: number) => Point;

/** Both the label and its placement follow possession through a cutoff. */
export function fieldFocus(play: PlayState) {
  return play.fielders[play.heldBy ?? play.active];
}

/** The first bounce of a fly, then the intercept the chaser is running to.
 * Remote viewers receive the landing and settle, but no election details. */
export function fieldTarget(play: PlayState): Vec2 | null {
  if (play.heldBy !== null || play.throw || !showRunningTargets(play) || play.trace.leftPark) return null;
  const fly = isCatchableFly(play);
  if (fly && play.trace.landing) return play.trace.landing;
  return play.chase ? chaseTarget(play.trace, play.ball.p, play.chase, false) : play.trace.settle;
}

/** The destination the active kid will actually pursue. A guest may lack
 * the host's field geometry or the history of a held marker. */
export function steeringTarget(play: PlayState, pointer?: Vec2): Vec2 | null {
  if (!pointer) return null;
  const target = fieldTarget(play);
  if (!target || !steeringActive(play.drag, pointer, target)) return null;
  return play.geo ? clampToField(play.geo, pointer) : pointer;
}

function marker(parent: HTMLElement, name: string): HTMLElement {
  const el = document.createElement('div');
  el.className = name;
  parent.appendChild(el);
  return el;
}

function place(el: HTMLElement, point: Point): void {
  el.style.left = point.x + 'px';
  el.style.top = point.y + 'px';
}

/** A pitch needs the same directional marker as a fly only while it
 * leaves the frame. Inside the frame its own silhouette is the cue. */
export function ballEdge(ball: Point, width: number, height: number): Point | null {
  const x = Math.max(18, Math.min(width - 18, ball.x));
  const y = Math.max(18, Math.min(height - 18, ball.y));
  return x === ball.x && y === ball.y ? null : { x, y };
}

// Mirror a tap on the painted bag. Only label choices that can change
// the runner's current plan, including stopping a queued extra leg.
export function runnerButton(play: PlayState, base: Bag): 'GO' | 'BACK' | 'STOP' | null {
  if (play.flyCaught) return null;
  const point = (n: number) => ({ x: basePos(n).x, y: basePos(n).z });
  const order = runnerOrder(play.runners, point(base), point, 0);
  if (!order) return null;
  if ('holdRunner' in order) {
    const r = play.runners.find(r => r.charId === order.holdRunner);
    if (!r) return null;
    if (r.queued) return base === r.to ? 'STOP' : null;
    return r.to > r.from && baseIsOpen(play, r, base) && !isForced(play, r) ? 'BACK' : null;
  }
  if ('queueRunner' in order) {
    const r = play.runners.find(r => r.charId === order.queueRunner);
    return r && !r.queued && baseIsOpen(play, r, base) ? 'GO' : null;
  }
  const r = play.runners.find(r => r.charId === order.sendRunner);
  return r && (r.from >= r.to || r.turnPending) && baseIsOpen(play, r, base) ? 'GO' : null;
}

const BAGS = ['1ST', '2ND', '3RD', 'HOME'];

/** A pickup or a new putout opportunity, never a completed catch or a
 * cutoff already committed to finishing a relay. Read on new sim ticks. */
export function needsThrowChoice(play: PlayState, selected?: Bag): boolean {
  return play.phase === 'live' && play.heldBy !== null && play.heldAtSec === play.elapsedSec &&
    !play.throw && !selected && !play.queuedThrow && !play.trace.leftPark && showRunningTargets(play);
}

/** Once released, follow the actual destination, including a stray throw
 * or the ultimate bag on the far side of a cutoff. */
export function throwDestination(play: PlayState, selected?: Bag): Bag | undefined {
  const flight = play.throw;
  if (!flight) return selected ?? play.queuedThrow;
  return flight.target.kind === 'base' ? flight.target.base : flight.relayBase;
}

export function flightHint(flight: NonNullable<PlayState['throw']>): string {
  if (flight.target.kind === 'base') return '⚾ THROW TO ' + BAGS[flight.target.base - 1];
  return flight.relayBase ? '⚾ RELAY TO ' + BAGS[flight.relayBase - 1] : '⚾ RELAY';
}

/** The markers belong to the field and never receive input. The controls
 * live in the HUD so that a throw can be chosen even before the pickup. */
export class FieldGuidance {
  private readonly layer = document.createElement('div');
  private readonly line = marker(this.layer, 'field-path');
  private readonly arrow = marker(this.layer, 'field-steer-path');
  private readonly destination = marker(this.layer, 'field-steer');
  private origin: Point | null = null;
  private readonly landing = marker(this.layer, 'field-landing');
  private readonly name = marker(this.layer, 'field-player');
  private readonly ball = marker(this.layer, 'field-ball');
  private readonly diamond: HTMLElement;
  private readonly dive: HTMLButtonElement;
  private readonly bags: HTMLButtonElement[];

  constructor(private readonly hud: HTMLElement, act: (choice: Bag | 'dive') => void) {
    this.layer.className = 'field-overlay';
    this.layer.setAttribute('aria-hidden', 'true');
    hud.before(this.layer);
    this.diamond = marker(hud, 'field-throws');
    const button = (parent: HTMLElement, label: string, choice: Bag | 'dive') => {
      const el = document.createElement('button');
      el.className = 'field-button interactive';
      el.type = 'button';
      el.textContent = label;
      el.setAttribute('aria-label', choice === 'dive' ? 'Dive for ball' : 'Throw to ' + label.toLowerCase());
      el.addEventListener('pointerdown', e => {
        if (!el.disabled && e.button === 0) act(choice);
      });
      el.addEventListener('click', e => { if (!el.disabled && e.detail === 0) act(choice); });
      parent.appendChild(el);
      return el;
    };
    this.bags = BAGS.map((label, i) => button(this.diamond, label, (i + 1) as Bag));
    this.dive = button(hud, 'DIVE', 'dive');
    this.dive.classList.add('field-dive');
    this.hide();
  }

  /** Pointer events can arrive before the next paint. Start at the last
   * visible pair of feet and refresh both ends on every camera update. */
  steer(to: Point | null): void {
    const from = this.origin;
    this.name.classList.toggle('is-steering', !!from && !!to);
    this.destination.hidden = this.arrow.hidden = !from || !to;
    if (!from || !to) return;
    place(this.destination, to);
    const dx = to.x - from.x, dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    this.arrow.hidden = length < 36;
    if (!this.arrow.hidden) {
      place(this.arrow, from);
      this.arrow.style.width = length - 32 + 'px';
      this.arrow.style.rotate = Math.atan2(dy, dx) + 'rad';
    }
  }

  hide(): void {
    this.origin = null;
    this.steer(null);
    this.hud.classList.remove('is-live', 'hint-right');
    this.layer.hidden = this.diamond.hidden = this.dive.hidden = true;
  }

  private markBall(ball: Point, edge: Point | null): void {
    this.ball.classList.toggle('is-outside', !!edge);
    this.ball.style.rotate = edge ? Math.atan2(ball.y - edge.y, ball.x - edge.x) + 'rad' : '';
    place(this.ball, edge ?? ball);
  }

  paintPitch(ball: Point, width: number, height: number): void {
    this.hide();
    const edge = ballEdge(ball, width, height);
    if (!edge) return;
    this.landing.hidden = this.line.hidden = this.name.hidden = true;
    this.layer.hidden = this.ball.hidden = false;
    this.markBall(ball, edge);
  }

  paint(
    play: PlayState, project: Project, ball: Point, width: number, height: number,
    fielder: string | null, selected: Bag | undefined, steering: Vec2 | null, choiceSeconds = 0
  ): void {
    const available = showRunningTargets(play) && !play.trace.leftPark;
    const field = !!fielder && available;
    const running = !fielder && available;
    const loose = play.heldBy === null && !play.throw;
    this.hud.classList.add('is-live');
    this.layer.hidden = false;
    this.diamond.hidden = !available;
    this.diamond.classList.toggle('is-running', running);
    if (field && choiceSeconds > 0) this.diamond.dataset.countdown = String(choiceSeconds);
    else delete this.diamond.dataset.countdown;
    this.dive.hidden = !field || !loose;
    if (available) this.bags.forEach((el, i) => {
      const action = running ? runnerButton(play, (i + 1) as Bag) : null;
      const risky = action === 'GO' && extraBaseRisk(play, i + 1)?.risky;
      const label = action ? (risky ? 'RISK' : action) + '\n' + BAGS[i] : BAGS[i];
      if (el.textContent !== label) el.textContent = label;
      el.disabled = running ? !action : !!play.throw;
      el.setAttribute('aria-label', risky ? 'Risk a run to ' + BAGS[i] : running ? label.replace('\n', action === 'STOP' ? ' at ' : ' to ') : 'Throw to ' + label.toLowerCase());
      el.setAttribute('aria-pressed', String(field && selected === i + 1));
      el.classList.toggle('is-risk', !!risky);
      el.classList.toggle('is-stop', action === 'STOP' || action === 'BACK');
    });

    const target = field ? fieldTarget(play) : null;
    this.landing.hidden = this.line.hidden = !target;
    if (target) {
      const end = project(target);
      const start = project(play.ball.p);
      const symbol = target === play.trace.landing ? '↓' : '◎';
      if (this.landing.textContent !== symbol) this.landing.textContent = symbol;
      place(this.landing, end);
      const dx = end.x - start.x, dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      this.line.hidden = length < 42;
      if (!this.line.hidden) {
        place(this.line, start);
        this.line.style.width = length - 22 + 'px';
        this.line.style.rotate = Math.atan2(dy, dx) + 'rad';
      }
    }

    const active = fieldFocus(play);
    const focus = target ?? active?.p;
    this.hud.classList.toggle('hint-right', !!focus && focus.x < 0);
    this.origin = target && active ? project(active.p) : null;
    this.steer(steering && project(steering));
    this.name.hidden = !field || !active || !!play.throw;
    if (!this.name.hidden) {
      const at = project(active.p);
      const label = play.heldBy !== null ? '⚾ ' + fielder : fielder;
      if (this.name.textContent !== label) this.name.textContent = label;
      // Put the label below the feet if it would run into the sky edge.
      const above = at.y - Math.max(32, height * 0.08);
      const nearBall = loose && Math.abs(at.x - ball.x) < 54 && Math.abs(above - 12 - ball.y) < 26;
      const landing = target && project(target);
      const nearMark = !!landing && Math.abs(at.x - landing.x) < 68 && Math.abs(above - 12 - landing.y) < 30;
      const obstructs = nearBall || nearMark;
      const below = above < 50 || obstructs && at.y + 46 < height;
      this.name.classList.toggle('is-below', below);
      place(this.name, { x: Math.max(50, Math.min(width - 50, at.x)),
        y: below ? at.y + 13 : obstructs ? above - 38 : above });
    }

    this.ball.hidden = play.heldBy !== null;
    if (!this.ball.hidden) this.markBall(ball, ballEdge(ball, width, height));
  }
}
