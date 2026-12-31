// Input coordinates are in each game's own unprojected field units. Bases take
// precedence over nearby paths, and the runner already on a path owns it.
interface Runner {
  charId: string;
  from: number;
  to: number;
  startBase: number;
  done: string | null;
  tagging?: boolean;
  returning?: boolean;
  queued?: boolean;
}

type Point = { x: number; y: number };
type Order = { sendRunner: string } | { holdRunner: string } | { queueRunner: string };

export function runnerOrder(runners: readonly Runner[], tap: Point, bag: (n: number) => Point, reach: number): Order | null {
  const live = runners.filter(r => r.done === null && !r.returning);
  const origin = (r: Runner) => r.tagging ? r.startBase : Math.min(r.from, r.to);
  const near = (p: Point) => Math.hypot(tap.x - p.x, tap.y - p.y) <= reach;
  // Never guess between teammates. An occupied destination or a lead runner
  // already using this leg must not give a trailing runner a free advance.
  function queue(from: number): Order | null {
    const moving = live.filter(r => !r.tagging && r.to === from && r.from < from);
    if (moving.length !== 1 || live.some(r => origin(r) === from || (from < 3 && r.to === from + 1))) return null;
    return { queueRunner: moving[0].charId };
  }
  for (let n = 1; n <= 4; n++) {
    if (!near(bag(n))) continue;
    const hold = live.find(r => origin(r) === n);
    if (hold) return { holdRunner: hold.charId };
    const go = live.find(r => origin(r) + 1 === n);
    if (go) return go.queued ? { holdRunner: go.charId } : { sendRunner: go.charId };
    return queue(n - 1);
  }
  for (let n = 0; n < 4; n++) {
    const a = bag(n);
    const b = bag(n + 1);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = ((tap.x - a.x) * dx + (tap.y - a.y) * dy) / (dx * dx + dy * dy);
    if (t <= 0 || t >= 1 || !near({ x: a.x + t * dx, y: a.y + t * dy })) continue;
    const go = live.find(r => origin(r) === n);
    return go ? { sendRunner: go.charId } : queue(n);
  }
  return null;
}
