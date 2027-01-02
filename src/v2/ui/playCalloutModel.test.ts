import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BAT, JUICE } from '../sim/params';
import type { SimEvent } from '../sim/game';
import { CALLOUT_TOTAL_MS, calloutKeyframes, playCalloutFor } from './playCalloutModel';

const event = (e: unknown): SimEvent => e as SimEvent;

describe('play callouts', () => {
  it('explains a strike taken without a swing', () => {
    expect(playCalloutFor(event({ t: 'pitch', kind: 'calledStrike', strikes: 0 })))
      .toEqual({ kind: 'strike', label: 'STRIKE', detail: 'NO SWING' });
  });

  it('shows the count-ending calls and swing timing', () => {
    expect(
      playCalloutFor(event({
        t: 'pitch', kind: 'swingingStrike', inZone: true, swung: true,
        timingErrorSec: -0.08, balls: 1, strikes: 2,
      }))
    ).toEqual({ kind: 'strike', label: 'STRIKEOUT!', detail: 'EARLY' });
    expect(
      playCalloutFor(event({
        t: 'pitch', kind: 'ball', inZone: false, swung: false,
        timingErrorSec: null, balls: 3, strikes: 1,
      }))
    ).toEqual({ kind: 'ball', label: 'WALK!', detail: null });
  });

  it('distinguishes running all the way home from clearing the fence', () => {
    expect(playCalloutFor(event({ t: 'contact', hit: 'HR', insidePark: true })))
      .toEqual({ kind: 'homer', label: 'HOME RUN!', detail: 'INSIDE THE PARK' });
  });

  it('uses the resolved play rather than guessing from a frame', () => {
    expect(playCalloutFor(event({ t: 'contact', hit: '2B', foul: false, flyCaught: false, timingErrorSec: 0.03 })))
      .toEqual({ kind: 'safe', label: 'SAFE!', detail: 'DOUBLE' });
    expect(playCalloutFor(event({ t: 'contact', hit: 'out', foul: false, flyCaught: true, timingErrorSec: 0 })))
      .toEqual({ kind: 'out', label: 'OUT', detail: 'NICE CATCH' });
    expect(playCalloutFor(event({ t: 'contact', hit: 'HR', foul: false, flyCaught: false, timingErrorSec: -0.01 })))
      .toEqual({ kind: 'homer', label: 'HOME RUN!', detail: 'TOUCH ’EM ALL' });
  });

  it('names a runner out even when the batter got a clean hit, including a run ahead of the tag', () => {
    const play = { batterId: 'a', outs: [{ runner: 'b', base: 3, forced: false }], runs: 0, sideOut: false };
    const e = { t: 'contact', hit: '1B', play };
    expect(playCalloutFor(event(e))).toEqual({ kind: 'out', label: 'OUT!', detail: 'AT 3RD · BATTER SAFE' });
    expect(playCalloutFor(event({ ...e, play: { ...play, runs: 1, sideOut: true } })))
      .toEqual({ kind: 'out', label: 'OUT!', detail: 'AT 3RD · +1 RUN' });
  });

  it('explains the inning-ending double play instead of celebrating the batter', () => {
    const play = {
      batterId: 'a', runs: 0, sideOut: true,
      outs: [{ runner: 'c', base: 3, forced: true }, { runner: 'b', base: 2, forced: true }],
    };
    expect(playCalloutFor(event({ t: 'contact', hit: 'out', play })))
      .toEqual({ kind: 'out', label: '2 OUTS!', detail: '3RD + 2ND' });
  });

  it.each(['wide', 'low', 'high'])('shows the missed edge on a ball or walk (%s)', miss => {
    for (const balls of [0, 3]) {
      expect(playCalloutFor(event({ t: 'pitch', kind: 'ball', balls, miss })))
        .toEqual({ kind: 'ball', label: balls === 3 ? 'WALK!' : 'BALL', detail: miss.toUpperCase() });
    }
  });

  it('waits for contact to resolve a ball in play', () => {
    expect(playCalloutFor(event({
      t: 'pitch', kind: 'inPlay', inZone: true, swung: true,
      timingErrorSec: 0, balls: 0, strikes: 0,
    }))).toBeNull();
    expect(playCalloutFor(event({ t: 'pa', batterId: 'a', pitcherId: 'b', result: 'hit' }))).toBeNull();
  });

  it('names a spend with its icon, and nothing to read beneath it', () => {
    expect(playCalloutFor(event({ t: 'spend', side: 'home', kind: 'turboLegs' }))).toEqual({
      kind: 'spend',
      label: '💨 TURBO LEGS!',
      detail: null,
    });
    expect(playCalloutFor(event({ t: 'spend', side: 'away', kind: 'goldenGlove' }))?.kind).toBe('spend');
    expect(playCalloutFor(event({ t: 'spend', side: 'away', kind: 'powerSwing' }))?.label).toMatch(/POWER/);
    // The special pitches are spends too, and the callout wears the card's icon.
    expect(playCalloutFor(event({ t: 'spend', side: 'home', kind: 'freezeball' }))?.label).toMatch(/🧊 FLOATER/);
    expect(playCalloutFor(event({ t: 'spend', side: 'home', kind: 'fireball' }))?.label).toMatch(/☄️ BLAZE/);
    expect(playCalloutFor(event({ t: 'spend', side: 'home', kind: 'crazy' }))?.label).toMatch(/🤪 CRAZY/);
  });
});

describe('a story beat is named, icon first', () => {
  const BEATS = ['heater', 'wobbler', 'clutch', 'moonshot', 'hitByPitch', 'slippedTag', 'wrongBase', 'greenLight', 'family'] as const;

  it.each(BEATS)('★ %s has a callout a child can read', (beat) => {
    const c = playCalloutFor({ t: 'story', kidId: 'x', beat });
    expect(c?.kind).toBe('story');
    // An icon, then at most two words: the pillar is minimal reading.
    const words = c!.label.replace(/[^A-Z !]/g, '').trim().split(/\s+/);
    expect(words.length).toBeLessThanOrEqual(2);
    expect(c!.label).toMatch(/^\P{L}+ [A-Z]/u);
  });

  it('★ no two beats say the same thing', () => {
    const labels = BEATS.map((beat) => playCalloutFor({ t: 'story', kidId: 'x', beat })!.label);
    expect(new Set(labels).size).toBe(BEATS.length);
  });
});

describe('the verdict stays up long enough to read', () => {
  it('keeps the same fade and reading time without movement under reduced motion', () => {
    const still = calloutKeyframes(0);
    expect(new Set(still.map((f) => f.transform)).size).toBe(1);
    const timing = (f: Keyframe) => [f.offset, f.opacity];
    expect(still.map(timing)).toEqual(calloutKeyframes().map(timing));
  });

  it('holds full strength for at least 1.2s (main: ~650ms of a 1050ms pop)', () => {
    const frames = calloutKeyframes();
    const opaque = frames.filter((f) => f.opacity === 1).map((f) => f.offset as number);
    const fullMs = (Math.max(...opaque) - Math.min(...opaque)) * CALLOUT_TOTAL_MS;
    expect(fullMs).toBeGreaterThanOrEqual(1200);
    expect(frames[0].opacity).toBe(0);
    expect(frames[frames.length - 1].opacity).toBe(0);
  });

  it('★ runs on the game clock: no wall-clock timer, ticked from GameView', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const callouts = readFileSync(join(here, 'PlayCallouts.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(callouts).not.toMatch(/setTimeout|performance\.now|Date\.now/);
    const view = readFileSync(join(here, '..', 'game', 'GameView.ts'), 'utf8');
    expect(view.match(/this\.callouts\.tick\(now\)/g)?.length).toBe(2);
  });
});

describe('swing guidance uses the timing window of the actual pitch', () => {
  it.each([-0.001, 0, 0.001, 0.05])('distinguishes an aim miss from a timing miss at %s seconds', error => {
    const e = { t: 'pitch', kind: 'swingingStrike', strikes: 0, timingErrorSec: error };
    expect(playCalloutFor(event(e), 1)?.detail).toBe('CHECK AIM');
    expect(playCalloutFor(event({ ...e, kind: 'foulTip' }), 1)?.detail).toBe('ON TIME');
  });
  it('tells a player which way to move the bat, only when timing was within reach', () => {
    const miss = (timingErrorSec: number) => event({ t: 'pitch', kind: 'swingingStrike', strikes: 0, timingErrorSec });
    expect(playCalloutFor(miss(.048), 1, 1, .8)?.detail).toBe('↑ AIM HIGHER');
    expect(playCalloutFor(miss(-.074), 1, 1, -.8)?.detail).toBe('↓ AIM LOWER');
    expect(playCalloutFor(miss(-.35), 1, 1, .8)?.detail).toBe('EARLY');
    expect(playCalloutFor(miss(.35), 1, 1, -.8)?.detail).toBe('LATE');
  });
  it('uses the wider bunt window and the narrower power swing window', () => {
    const miss = (timingErrorSec: number) => event({ t: 'pitch', kind: 'swingingStrike', strikes: 0, timingErrorSec });
    expect(playCalloutFor(miss(0.3), 1, BAT.BUNT_WINDOW_MULT)?.detail).toBe('CHECK AIM');
    expect(playCalloutFor(miss(0.21), 1, JUICE.POWER_WINDOW_MULT)?.detail).toBe('LATE');
  });
  it('still gives early and late feedback outside the window', () => {
    for (const timingErrorSec of [-0.3, 0.3]) {
      const e = event({ t: 'pitch', kind: 'swingingStrike', strikes: 0, timingErrorSec });
      expect(playCalloutFor(e, 1)?.detail).toBe(timingErrorSec < 0 ? 'EARLY' : 'LATE');
    }
  });
});
