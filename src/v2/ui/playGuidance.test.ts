import { describe, expect, it } from 'vitest';
import type { LiveFrame } from '../sim/game';
import type { PlayState } from '../sim/play';
import { wrongBaseHint, stealHint, fieldRouteHint, finalHalf, inningBreakCaption, flyRunHint, gameDecided, queuedRunHint, showRunningTargets, throwHint } from './playGuidance';

describe('only suggest a possible next action', () => {
  const last = { inning: 2, half: 'top' as const, homeScore: 2, awayScore: 1, outs: 3 };
  it('skips an unnecessary bottom half and never promises another lineup after the last out', () => {
    expect(finalHalf(last, 2)).toBe(true);
    expect(finalHalf({ ...last, outs: 2 }, 2)).toBe(false);
    expect(finalHalf({ ...last, half: 'bottom', awayScore: 3 }, 2)).toBe(true);
    expect(finalHalf({ ...last, awayScore: 2 }, 2)).toBe(false);
    expect(finalHalf({ ...last, half: 'bottom', awayScore: 2 }, 2)).toBe(false);
    expect(finalHalf(last, 3)).toBe(false);
  });

  it('announces the next extra inning only after the tying half is complete', () => {
    const tied = { ...last, half: 'bottom' as const, awayScore: 2 };
    expect(inningBreakCaption(tied, 2)).toBe('TIED! EXTRA INNING');
    expect(inningBreakCaption({ ...tied, inning: 4 }, 4)).toBe('TIED! EXTRA INNING');
    expect(inningBreakCaption(tied, 4)).toBe('END OF BOTTOM 2');
    expect(inningBreakCaption({ ...tied, half: 'top' }, 2)).toBe('END OF TOP 2');
    expect(inningBreakCaption({ ...tied, outs: 2 }, 2)).not.toContain('EXTRA');
    expect(inningBreakCaption({ ...tied, awayScore: 3 }, 2)).not.toContain('EXTRA');
    expect(inningBreakCaption({ ...tied, inning: 3 }, 2)).not.toContain('EXTRA');
  });

  it('ends on the actual last play, including a walk-off, and leaves a tied game live', () => {
    const f = { ...last, phase: 'between', half: 'bottom' } as LiveFrame;
    expect(gameDecided(f, 2)).toBe(true);
    expect(gameDecided({ ...f, outs: 1 }, 2)).toBe(true);
    expect(gameDecided({ ...f, homeScore: 1 }, 2)).toBe(false);
    expect(gameDecided({ ...f, phase: 'live' }, 2)).toBe(false);
    expect(fieldRouteHint({ base: 4, cutoff: 0, carry: false })).toContain('RELAY TO HOME');
    expect(fieldRouteHint({ base: 1, cutoff: null, carry: true })).toContain('RUN TO 1ST');
  });

  it('distinguishes a carry, a long throw, and a new automatic target after a safe call', () => {
    const deep = { base: 1, cutoff: null, carry: true, outOfRange: true };
    expect(fieldRouteHint(deep, 1)).toMatch(/✅ 1ST.*TOO FAR.*RUN IT IN/);
    expect(fieldRouteHint({ ...deep, base: 3 }, undefined, 1)).toMatch(/1ST SAFE.*AUTO.*3RD/);
    expect(fieldRouteHint({ ...deep, base: 3 })).toMatch(/^AUTO.*3RD/);
    expect(fieldRouteHint({ ...deep, carry: false, cutoff: 3 }, 1)).toMatch(/✅ RELAY TO 1ST/);
    expect(fieldRouteHint({ ...deep, outOfRange: false }, 1)).toMatch(/✅ RUN TO 1ST/);
  });

  it('does not flash a run cue as a foul descends or suggest running on a dead ball', () => {
    const play = { landedAtSec: null, trace: { landing: { x: 2, z: 8 } } } as PlayState;
    expect(showRunningTargets(play)).toBe(true);
    play.trace.landing!.x = 9;
    expect(showRunningTargets(play)).toBe(false);
    play.landedAtSec = 1;
    play.foul = true;
    expect(showRunningTargets(play)).toBe(false);
    play.foul = false;
    play.homeRun = true;
    expect(showRunningTargets(play)).toBe(false);
    play.homeRun = false;
    expect(showRunningTargets(play)).toBe(true);
    play.phase = 'done';
    expect(showRunningTargets(play)).toBe(false);
  });

  it('warns runners on a catchable fly and clears the warning when the ball drops', () => {
    const play = { outsBefore: 1, landedAtSec: null, trace: { apexFt: 40 },
      runners: [{ startBase: 2, to: 2 }] } as PlayState;
    expect(flyRunHint(play)).toContain('WAIT');
    expect(flyRunHint({ ...play, runners: [] })).toContain('WAIT');
    play.runners[0].to = 3;
    expect(flyRunHint(play)).toContain('GO BACK');
    expect(flyRunHint({ ...play, outsBefore: 2 })).toBe('');
    expect(flyRunHint({ ...play, landedAtSec: 1 })).toBe('');
    expect(flyRunHint({ ...play, flyCaught: true })).toBe('');
  });

  it('names actual throws, and explains the steal before the pitch', () => {
    expect(wrongBaseHint('Roya', 4)).toContain('ROYA THREW HOME');
    expect(wrongBaseHint('Roya', 1)).toContain('ROYA THREW TO 1ST');
    expect(stealHint([true, false, false])).toMatch(/2ND.*HIT/);
    expect(stealHint([true, true, false])).toMatch(/3RD.*HIT/);
    expect(stealHint([true, true, true])).toBe('');
  });

  it('distinguishes the requested destination from the bag that cancels it', () => {
    expect(queuedRunHint(1)).toContain('GO TO 2ND · TAP 1ST TO STOP');
    expect(queuedRunHint(3)).toContain('GO TO HOME · TAP 3RD TO STOP');
    expect(throwHint(1, true)).toContain('AIM FOR 1ST ON PICKUP');
    expect(throwHint(4)).toContain('THROW TO HOME');
  });
});
