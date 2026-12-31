import { describe, expect, it } from 'vitest';
import { applyAtBat, applySteal, newHalfInning } from './inning';
import { liveStealPitch } from './steal';

describe('steals on a pitch', () => {
  it('records the runner out and the batter’s ball without ending the at-bat', () => {
    const half = newHalfInning();
    half.outs = 1;
    half.bases[1] = true;
    const ball = { kind: 'ball', bases: 0, description: 'Too far right.' } as const;
    expect(liveStealPitch('ball', applyAtBat(half, ball))).toBe(true);
    const caught = applySteal(half, 2, false);
    const after = applyAtBat(caught.state, ball);
    expect(after.batterDone).toBe(false);
    expect(after.state).toEqual({ ...newHalfInning(), outs: 2, count: { balls: 1, strikes: 0 } });
  });

  it('honors an inning-ending strikeout, ball four and fouls before starting a race', () => {
    const half = newHalfInning();
    half.bases[0] = true;
    half.count = { balls: 3, strikes: 2 };
    const allowed = (kind: 'strike' | 'ball' | 'foul') =>
      liveStealPitch(kind, applyAtBat(half, { kind, bases: 0, description: '' }));
    expect(allowed('ball')).toBe(false);
    expect(allowed('foul')).toBe(false);
    expect(allowed('strike')).toBe(true);
    half.outs = 2;
    expect(allowed('strike')).toBe(false);
  });
});
