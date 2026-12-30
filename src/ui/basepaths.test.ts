import { it, expect } from 'vitest';
import { runnerOrder } from './basepaths';
const bag = (n: number) => [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 2 }, { x: -1, y: 1 }][n % 4];
const runner = { charId: 'lead', startBase: 2, from: 2, to: 2, done: null };
it('targets the path, ignores grass and separates the two sides of a shared bag', () => {
  const order = (x: number, y: number) => runnerOrder([runner, { ...runner, charId: 'trail', from: 1, to: 1 }], { x, y }, bag, .2);
  expect(order(0, 1)).toBeNull();
  expect(order(0, 2)).toEqual({ holdRunner: 'lead' });
  expect(order(-.5, 1.5)).toEqual({ sendRunner: 'lead' });
  expect(order(.5, 1.5)).toEqual({ sendRunner: 'trail' });
});
it('targets a returning runner by the original bag and never sends a retired kid', () => {
  expect(runnerOrder([{ ...runner, from: 3 }], bag(3), bag, .2)).toEqual({ sendRunner: 'lead' });
  expect(runnerOrder([{ ...runner, to: 3 }], bag(2), bag, .2)).toEqual({ holdRunner: 'lead' });
  expect(runnerOrder([{ ...runner, done: 'out' }], bag(3), bag, .2)).toBeNull();
});

it('queues the next leg, cancels on the nearer bag and never steals a teammate’s path', () => {
  const bat = { ...runner, charId: 'bat', startBase: 0, from: 0, to: 1 };
  const path = { x: .5, y: 1.5 };
  expect(runnerOrder([bat], path, bag, .2)).toEqual({ queueRunner: 'bat' });
  expect(runnerOrder([bat], bag(2), bag, .2)).toEqual({ queueRunner: 'bat' });
  expect(runnerOrder([{ ...bat, queued: true }], bag(1), bag, .2)).toEqual({ holdRunner: 'bat' });
  expect(runnerOrder([bat, runner], path, bag, .2)).toBeNull();
  expect(runnerOrder([bat, { ...runner, from: 1 }], path, bag, .2)).toEqual({ sendRunner: 'lead' });
  for (const state of [{ returning: true }, { tagging: true }, { done: 'out' }]) {
    expect(runnerOrder([{ ...bat, ...state }], path, bag, .2)).toBeNull();
  }
});
