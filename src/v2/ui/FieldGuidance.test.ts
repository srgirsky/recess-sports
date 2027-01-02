import { expect, it } from 'vitest';
import type { PlayState } from '../sim/play';
import { ballEdge, fieldFocus, fieldTarget, flightHint, needsThrowChoice, runnerButton, steeringTarget, throwDestination } from './FieldGuidance';

it('tracks an offscreen pitch across the top edge and clears on its return', () => {
  for (const [width, height] of [[740, 320], [880, 480], [390, 844]]) {
    for (const x of [100, 160, 200]) {
      expect(ballEdge({ x, y: -80 }, width, height)).toEqual({ x, y: 18 });
      expect(ballEdge({ x, y: 1 }, width, height)).toEqual({ x, y: 18 });
      expect(ballEdge({ x, y: 19 }, width, height)).toBeNull();
    }
  }
});

it('labels the actual carrier when a cutoff receives the throw, including fielder zero', () => {
  const play = { fielders: [{ charId: 'a' }, { charId: 'b' }], active: 1, heldBy: null } as PlayState;
  expect(fieldFocus(play).charId).toBe('b');
  play.heldBy = 0;
  expect(fieldFocus(play).charId).toBe('a');
});

it('marks the first landing, then the ground intercept, then clears at pickup', () => {
  const play = {
    ballPhase: 'flight', heldBy: null, landedAtSec: null,
    trace: { apexFt: 20, landing: { x: 1, z: 30 }, settle: { x: 1, z: 120 } },
    chase: { point: { x: 1, z: 52 } },
    ball: { p: { x: 1, z: 25 } },
  } as PlayState;
  expect(fieldTarget(play)).toEqual(play.trace.landing);
  // A big rebound only gets above the glove after the first bounce.
  play.trace.landAtSec = 0.04;
  play.trace.samples = [{ p: play.trace.landing!, tSec: 0.1, h: 10 }];
  expect(fieldTarget(play)).toEqual(play.chase.point);
  play.trace.apexFt = 2;
  expect(fieldTarget(play)).toEqual(play.chase.point);
  play.landedAtSec = 0.9;
  expect(fieldTarget(play)).toEqual(play.chase.point);
  play.ball.p.z = 65;
  expect(fieldTarget(play)).toEqual(play.ball.p);
  play.heldBy = 0;
  expect(fieldTarget(play)).toBeNull();
});

it('shows the current drag, then drops a stale marker as the chase takes over', () => {
  const pointer = { x: 0, z: 50 };
  const play = {
    heldBy: null, landedAtSec: null, trace: { apexFt: 18, landing: pointer, settle: { x: 0, z: 100 } },
    chase: { point: { x: 0, z: 78 } }, ball: { p: { x: 0, z: 10 } },
    drag: { ...pointer, onMarker: true },
  } as PlayState;
  expect(steeringTarget(play, pointer)).toEqual(pointer);
  play.landedAtSec = 1;
  expect(steeringTarget(play, pointer)).toBeNull();
  const moved = { x: 6, z: 50 };
  expect(steeringTarget(play, moved)).toEqual(moved);
  play.drag!.onMarker = false;
  expect(steeringTarget(play, pointer)).toEqual(pointer);
  expect(steeringTarget(play, undefined)).toBeNull();
  play.drag!.expired = true;
  expect(steeringTarget(play, moved)).toBeNull();
  play.drag = undefined;
  expect(steeringTarget(play, moved)).toEqual(moved);
  play.heldBy = 1;
  expect(steeringTarget(play, pointer)).toBeNull();
});

it('has a target for a remote frame without a chase election, never for a foul or a throw', () => {
  const play = {
    ballPhase: 'rolling', heldBy: null, landedAtSec: 0.7,
    trace: { settle: { x: 2, z: 112 } },
  } as PlayState;
  expect(fieldTarget(play)).toEqual(play.trace.settle);
  expect(fieldTarget({ ...play, foul: true })).toBeNull();
  expect(fieldTarget({ ...play, throw: {} as NonNullable<PlayState['throw']> })).toBeNull();
});

it('offers an extra base, a stop at first and a turn back, never a forced retreat', () => {
  const r = { charId: 'a', startBase: 0, from: 0, to: 1, done: null, queued: false };
  const play = { runners: [r], flyCaught: false } as PlayState;
  expect(runnerButton(play, 1)).toBeNull();
  expect(runnerButton(play, 2)).toBe('GO');
  expect(runnerButton(play, 3)).toBeNull();
  r.queued = true;
  expect(runnerButton(play, 1)).toBe('STOP');
  expect(runnerButton(play, 2)).toBeNull();
  r.from = 1;
  r.to = 2;
  r.queued = false;
  expect(runnerButton(play, 1)).toBe('BACK');
  expect(runnerButton(play, 3)).toBe('GO');
  r.from = 2;
  r.to = 1;
  expect(runnerButton(play, 2)).toBe('GO');
  r.from = 1;
  r.to = 2;
  play.runners.push({ ...play.runners[0], charId: 'b', startBase: 3, from: 3, to: 3 });
  expect(runnerButton(play, 3)).toBeNull();
  expect(runnerButton(play, 4)).toBe('GO');
  play.runners[0].startBase = 1;
  play.runners.push({ ...play.runners[0], charId: 'c', startBase: 0, from: 0, to: 1 });
  expect(runnerButton(play, 1)).toBeNull();
});

it('offers a choice on the pickup tick, skipping early taps, automatic relay legs and settled plays', () => {
  const play = {
    phase: 'live', heldBy: 0, heldAtSec: 0.75, elapsedSec: 0.75, landedAtSec: 0.5, trace: {},
  } as PlayState;
  expect(needsThrowChoice(play)).toBe(true);
  expect(needsThrowChoice(play, 2)).toBe(false);
  expect(needsThrowChoice({ ...play, queuedThrow: 4 })).toBe(false);
  expect(needsThrowChoice({ ...play, elapsedSec: 0.76 })).toBe(false);
  expect(needsThrowChoice({ ...play, heldBy: null })).toBe(false);
  expect(needsThrowChoice({ ...play, phase: 'done' })).toBe(false);
  expect(needsThrowChoice({ ...play, foul: true })).toBe(false);
});

it('keeps the target visible from tap through cutoff and follows the real bag if a throw strays', () => {
  const play = { throw: null } as PlayState;
  expect(throwDestination(play, 4)).toBe(4);
  play.queuedThrow = 4;
  expect(throwDestination(play)).toBe(4);
  expect(throwDestination(play, 1)).toBe(1);
  play.queuedThrow = undefined;
  play.throw = {
    releasedAtSec: 1, arrivesAtSec: 2, from: { x: 50, z: 150 }, relayBase: 4,
    target: { kind: 'fielder', idx: 0, at: { x: 10, z: 65 } },
  };
  expect(throwDestination(play)).toBe(4);
  expect(flightHint(play.throw)).toContain('RELAY TO HOME');
  play.throw.target = { kind: 'base', base: 2 };
  expect(throwDestination(play, 4)).toBe(2);
  expect(flightHint(play.throw)).toContain('THROW TO 2ND');
});
