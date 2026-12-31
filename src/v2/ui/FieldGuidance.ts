import type { Vec2 } from '../sim/field';
import { isCatchableFly, type PlayState } from '../sim/play';
import { chaseTarget } from '../sim/fielders';
import { showRunningTargets } from './playGuidance';
import './styles/fieldGuidance.css';

export type Bag = 1 | 2 | 3 | 4;
type Point = { x: number; y: number };
type Project = (p: Vec2, h?: number) => Point;

/** The first bounce of a fly, then the intercept the chaser is running to.
 * Remote viewers receive the landing and settle, but no election details. */
export function fieldTarget(play: PlayState): Vec2 | null {
  if (play.heldBy !== null || play.throw || !showRunningTargets(play) || play.trace.leftPark) return null;
  const fly = isCatchableFly(play);
  if (fly && play.trace.landing) return play.trace.landing;
  return play.chase ? chaseTarget(play.trace, play.ball.p, play.chase, false) : play.trace.settle;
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

const BAGS = ['1ST', '2ND', '3RD', 'HOME'];

/** The markers belong to the field and never receive input. The controls
 * live in the HUD so that a throw can be chosen even before the pickup. */
export class FieldGuidance {
  private readonly layer = document.createElement('div');
  private readonly line = marker(this.layer, 'field-path');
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
        if (e.button === 0) act(choice);
      });
      el.addEventListener('click', e => { if (e.detail === 0) act(choice); });
      parent.appendChild(el);
      return el;
    };
    this.bags = BAGS.map((label, i) => button(this.diamond, label, (i + 1) as Bag));
    this.dive = button(hud, 'DIVE', 'dive');
    this.dive.classList.add('field-dive');
    this.hide();
  }

  hide(): void {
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
    fielder: string | null, selected: Bag | undefined
  ): void {
    const field = !!fielder && showRunningTargets(play) && !play.trace.leftPark;
    const loose = play.heldBy === null && !play.throw;
    this.hud.classList.add('is-live');
    this.layer.hidden = false;
    this.diamond.hidden = !field;
    this.dive.hidden = !field || !loose;
    if (field) this.bags.forEach((el, i) => {
      el.disabled = !!play.throw;
      el.setAttribute('aria-pressed', String(selected === i + 1));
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

    const active = play.fielders[play.active];
    const focus = target ?? active?.p;
    this.hud.classList.toggle('hint-right', !!focus && focus.x < 0);
    this.name.hidden = !field || !active || !!play.throw;
    if (!this.name.hidden) {
      const at = project(active.p);
      if (this.name.textContent !== fielder) this.name.textContent = fielder;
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
