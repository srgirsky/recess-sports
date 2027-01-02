// ---------------------------------------------------------------------------
// The broadcast-sized verdict over the field. Policy is in playCalloutModel;
// this file only paints it.
//
// ★ ON THE GAME'S CLOCK, NOT THE WALL'S. The beat used to be a CSS animation
// plus a `setTimeout`, both wall time, while the game runs on its own render
// clock: pause left the verdict fading over a frozen field, and the
// presentation smoke (which paints the fixed clock) caught every verdict
// mid-fade. GameView now calls `tick(now)` with elapsed game time, so the
// animation freezes on pause and advances through undrawn fixed steps.
// ---------------------------------------------------------------------------

import { actualThrow } from './playGuidance';
import type { SimEvent } from '../sim/game';
import { CALLOUT_TOTAL_MS, calloutKeyframes, playCalloutFor, type PlayCalloutModel } from './playCalloutModel';

export const OUT_LEAD_MS = 450;

export class PlayCallouts {
  readonly root = document.createElement('div');
  private readonly label = document.createElement('div');
  private readonly detail = document.createElement('div');
  private anim: Animation | null = null;
  private startedAt: number | null = null;
  private lastNow = 0;

  constructor(host: HTMLElement) {
    this.root.className = 'play-callout';
    this.root.setAttribute('aria-live', 'polite');
    this.root.setAttribute('aria-atomic', 'true');
    this.label.className = 'play-callout__label';
    this.detail.className = 'play-callout__detail';
    this.root.append(this.label, this.detail);
    host.appendChild(this.root);
  }

  onEvent(e: SimEvent, travelSec: number, windowMult: number, fielder?: string, undercut = 0): void {
    const model = playCalloutFor(e, travelSec, windowMult, undercut);
    if (!model) return;
    if (e.t === 'story' && e.beat === 'wrongBase' && fielder) model.detail = e.toBase ? actualThrow(fielder, e.toBase) : `${fielder.toUpperCase()} MIXED IT UP`;
    // Let the child see the glove before the verdict covers it. This
    // comes out of the existing field hold, on the same pausable clock.
    this.show(model, e.t === 'contact' && model.kind === 'out' ? OUT_LEAD_MS : 0);
  }

  show(model: PlayCalloutModel, delayMs = 0): void {
    this.label.textContent = model.label;
    const detail = model.detail;
    this.detail.textContent = detail ?? '';
    this.detail.classList.toggle('is-empty', detail === null);
    this.root.className = `play-callout is-${model.kind} is-open`;
    // A second call before the first clears restarts the pop.
    this.anim?.cancel();
    const motion = Number.parseFloat(getComputedStyle(this.root).getPropertyValue('--motion-scale'));
    this.anim = this.root.animate(calloutKeyframes(Number.isFinite(motion) ? motion : 1), { duration: CALLOUT_TOTAL_MS, fill: 'both' });
    this.anim.pause();
    this.anim.currentTime = 0;
    this.startedAt = this.lastNow + delayMs;
  }

  get visible(): boolean {
    return this.startedAt !== null;
  }

  /** Advance to the game clock's `now`, ms. */
  tick(now: number): void {
    this.lastNow = now;
    if (this.startedAt === null || !this.anim) return;
    const elapsed = now - this.startedAt;
    if (elapsed >= CALLOUT_TOTAL_MS) {
      this.reset();
      return;
    }
    this.anim.currentTime = Math.max(0, elapsed);
  }

  reset(): void {
    this.anim?.cancel();
    this.anim = null;
    this.startedAt = null;
    this.root.classList.remove('is-open');
  }
}
