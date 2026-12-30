import { describe, expect, it } from 'vitest';
import { VENUE_GEOMETRY, type VenueId } from '../sim/field';
import { VENUE_LOOKS } from './Field';
import { impactStrength, surfaceImpact } from './impactCues';

describe('impact spectacle', () => {
  it('stages harder contact more strongly without changing the hit', () => {
    expect(impactStrength(95, '1B', false)).toBeGreaterThan(impactStrength(55, '1B', false));
  });

  it('lets homers spend the most and keeps fouls restrained', () => {
    expect(impactStrength(82, 'HR', false)).toBeGreaterThan(impactStrength(82, '1B', false));
    expect(impactStrength(82, '1B', true)).toBeLessThan(impactStrength(82, '1B', false));
  });

  it('is bounded for any launch the sim can report', () => {
    for (const speed of [0, 45, 75, 100, 200]) {
      expect(impactStrength(speed, 'HR', false)).toBeGreaterThanOrEqual(0);
      expect(impactStrength(speed, 'HR', false)).toBeLessThanOrEqual(1);
    }
  });
});

describe('surface reactions', () => {
  const impact = (id: VenueId, t: 'land' | 'carom' | 'bonk') =>
    surfaceImpact(t, VENUE_GEOMETRY[id], VENUE_LOOKS[id]);

  it('kicks off asphalt more quickly and hangs longer on soft dirt', () => {
    const hard = impact('blacktop', 'land');
    const soft = impact('sandlot', 'land');
    expect(hard.speedFts).toBeGreaterThan(soft.speedFts);
    expect(hard.lifeSec).toBeLessThan(soft.lifeSec);
    expect(hard.color).not.toBe(soft.color);
  });

  it('reflects the material that the ball actually touched', () => {
    for (const id of Object.keys(VENUE_GEOMETRY) as VenueId[]) {
      expect(impact(id, 'carom').color).toBe(VENUE_LOOKS[id].fenceTrim);
      expect(impact(id, 'land').count).toBeGreaterThan(0);
    }
    expect(impact('sandlot', 'bonk').color).toBe(VENUE_LOOKS.sandlot.grass);
    expect(impact('blacktop', 'carom').speedFts).toBeGreaterThan(impact('sandlot', 'carom').speedFts);
  });
});
