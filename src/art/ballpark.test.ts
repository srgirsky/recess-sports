import type Phaser from 'phaser';
import { describe, it, expect } from 'vitest';
import { VENUES, type VenueDef } from '../data/venues';
import { paintBallpark } from './ballpark';

// Compare the actual paths independently of colour: a palette swap alone
// cannot identify a park, and a static prop cannot react to a hit.
function trace(v: VenueDef, impactX: number, beat: number): unknown[] {
  const paths: unknown[] = [];
  const ink = {
    fillStyle() { return this; },
    lineStyle() { return this; },
    fillRect(...p: number[]) { paths.push(['rect', ...p]); },
    fillTriangle(...p: number[]) { paths.push(['tri', ...p]); },
    fillEllipse(...p: number[]) { paths.push(['ellipse', ...p]); },
    lineBetween(...p: number[]) { paths.push(['line', ...p]); },
  };
  paintBallpark(ink as unknown as Phaser.GameObjects.Graphics, v.look, 0, 960, () => 180, 150, impactX, beat);
  return paths;
}

describe('Classic skylines', () => {
  const fields = Object.values(VENUES);
  it('has distinct silhouettes even without colour', () => {
    const silhouettes = fields.map(v => JSON.stringify(trace(v, 0, 0)));
    expect(new Set(silhouettes).size).toBe(fields.length);
  });
  for (const v of fields) {
    it(v.name + ' reacts on the side hit and settles back to its original drawing', () => {
      const still = trace(v, 0, 0);
      const left = trace(v, 180, 1);
      const right = trace(v, 780, 1);
      expect(left).not.toEqual(still);
      expect(right).not.toEqual(still);
      expect(left).not.toEqual(right);
      expect(trace(v, 780, 0)).toEqual(still);
    });
  }
});
