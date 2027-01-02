import { describe, expect, it } from 'vitest';
import { LIVE } from '../../config';
import type { LivePlayState } from '../../systems/liveplay';
import { releasePower, throwDecision } from './fieldDecision';
import { throwBand } from './classicCues';

describe('Classic throw at pickup', () => {
  it('offers a choice only on a live pickup with an advancing runner', () => {
    const play = {
      mode: 'defense', phase: 'live', ball: { phase: 'held' },
      runners: [{ from: 0, to: 1, done: null }],
      events: [{ t: 'pickup', fielder: 'shortstop' }],
    } as LivePlayState;
    expect(throwDecision(play)).toBe(true);
    expect(throwDecision({ ...play, mode: 'offense' })).toBe(false);
    expect(throwDecision({ ...play, phase: 'done' })).toBe(false);
    expect(throwDecision({ ...play, events: [] })).toBe(false);
    expect(throwDecision({ ...play, events: [{ t: 'catch', fielder: 'shortstop' }] })).toBe(false);
    expect(throwDecision({ ...play, runners: [] })).toBe(false);
    play.runners[0].from = 1;
    expect(throwDecision(play)).toBe(false);
  });

  it('accepts a one-frame tap and still rewards holding through the green band', () => {
    expect(throwBand(releasePower(0), true)).toBe('green');
    expect(releasePower(60)).toBeLessThan(releasePower(LIVE.THROW_METER_MS * 0.7));
    expect(throwBand(releasePower(LIVE.THROW_METER_MS * 0.7), true)).toBe('green');
    expect(throwBand(releasePower(LIVE.THROW_METER_MS), true)).toBe('over');
    expect(releasePower(3000)).toBe(1);
  });
});
