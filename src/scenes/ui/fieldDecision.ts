import { LIVE } from '../../config';
import type { LivePlayState } from '../../systems/liveplay';

/** Open once at each loose-ball pickup with a runner still advancing.
 * A catch, a teammate's return or an already settled play needs no interruption. */
export function throwDecision(play: Pick<LivePlayState, 'mode' | 'phase' | 'ball' | 'runners' | 'events'>): boolean {
  return play.mode === 'defense' && play.phase === 'live' && play.ball.phase === 'held' &&
    play.events.some(e => e.t === 'pickup') &&
    play.runners.some(r => !r.done && !r.returning && r.to > r.from);
}

/** A tap makes a reliable short throw. Deliberately holding through green
 * buys more speed and still risks a wild throw if the player hangs on. */
export function releasePower(heldMs: number): number {
  const power = heldMs / LIVE.THROW_METER_MS;
  return power < LIVE.THROW_GREEN ? LIVE.THROW_GREEN : Math.min(1, power);
}
