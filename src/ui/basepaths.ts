// The UI works in either game's own field units. Never look for the nearest
// bag on an unbounded field. A tap on the grass is not a running instruction.
interface Runner {
  charId: string;
  from: number;
  to: number;
  startBase: number;
  done: string | null;
  tagging?: boolean;
  returning?: boolean;
}

type Point = { x: number; y: number };
type Order = { sendRunner: string } | { holdRunner: string };

/** Tap the path toward the next bag to go. Tap the old bag to stay or go back.
 * Resolve shared endpoints before path interiors, so a touch on second can't
 * accidentally send the runner standing there when the player meant hold. */
export function runnerOrder(runners: readonly Runner[], tap: Point, bag: (n: number) => Point, reach: number): Order | null {
  const live = runners.filter(r => r.done === null && !r.returning);
  const origin = (r: Runner) => r.tagging ? r.startBase : Math.min(r.from, r.to);
  const near = (p: Point) => Math.hypot(tap.x - p.x, tap.y - p.y) <= reach;
  for (let n = 1; n <= 4; n++) {
    if (!near(bag(n))) continue;
    const hold = live.find(r => origin(r) === n);
    if (hold) return { holdRunner: hold.charId };
    const go = live.find(r => origin(r) + 1 === n);
    return go ? { sendRunner: go.charId } : null;
  }
  for (const r of live) {
    const n = origin(r);
    const a = bag(n);
    const b = bag(n + 1);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = ((tap.x - a.x) * dx + (tap.y - a.y) * dy) / (dx * dx + dy * dy);
    if (t <= 0 || t >= 1 || !near({ x: a.x + t * dx, y: a.y + t * dy })) continue;
    return { sendRunner: r.charId };
  }
  return null;
}
