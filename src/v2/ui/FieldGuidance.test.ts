import { expect, it } from 'vitest';
import type { PlayState } from '../sim/play';
import { ballEdge, fieldTarget, runnerButton } from './FieldGuidance';

it('tracks an offscreen pitch across the top edge and clears on its return', () => {
  for (const [width, height] of [[740, 320], [880, 480], [390, 844]]) {
    for (const x of [100, 160, 200]) {
      expect(ballEdge({ x, y: -80 }, width, height)).toEqual({ x, y: 18 });
      expect(ballEdge({ x, y: 1 }, width, height)).toEqual({ x, y: 18 });
      expect(ballEdge({ x, y: 19 }, width, height)).toBeNull();
    }
  }
});

it('marks the first landing, then the ground intercept, then clears at pickup', () => {
  const play = {
    ballPhase: 'flight', heldBy: null, landedAtSec: null,
    trace: { apexFt: 20, landing: { x: 1, z: 30 }, settle: { x: 1, z: 120 } },
    chase: { point: { x: 1, z: 52 } },
    ball: { p: { x: 1, z: 25 } },
  } as PlayState;
  expect(fieldTarget(play)).toEqual(play.trace.landing);
  play.trace.apexFt = 2;
  expect(fieldTarget(play)).toEqual(play.chase.point);
  play.landedAtSec = 0.9;
  expect(fieldTarget(play)).toEqual(play.chase.point);
  play.ball.p.z = 65;
  expect(fieldTarget(play)).toEqual(play.ball.p);
  play.heldBy = 0;
  expect(fieldTarget(play)).toBeNull();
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
