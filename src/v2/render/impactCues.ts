// Contact spectacle policy, pure and sim-blind. The sim reports the hit; this
// decides only how much chrome it earns.

import type { FieldGeometry } from '../sim/field';
import type { VenueLook } from './Field';
import type { HitType } from '../sim/game';

export function impactStrength(exitVelocityFts: number, hit: HitType, foul: boolean): number {
  const speed = Math.max(0, Math.min(1, (exitVelocityFts - 45) / 55));
  if (foul) return Math.max(0.22, speed * 0.42);
  const moment = hit === 'HR' ? 0.28 : hit === '3B' ? 0.18 : hit === '2B' ? 0.1 : 0;
  return Math.max(0.28, Math.min(1, speed + moment));
}

/** A livelier surface kicks up a quicker fan. Soft dirt hangs in the air. */
export function surfaceImpact(
  event: 'land' | 'carom' | 'bonk',
  geo: FieldGeometry,
  look: VenueLook
): { color: number; count: number; speedFts: number; lifeSec: number } {
  if (event === 'bonk') return { color: look.grass, count: 30, speedFts: 8, lifeSec: 0.8 };
  if (event === 'carom') {
    return { color: look.fenceTrim, count: 24, speedFts: 25 * geo.wallRestitution, lifeSec: 0.42 };
  }
  return {
    color: look.mowPattern === 'court' ? 0x8fdfff : look.dirt,
    count: Math.round(12 + geo.rollFriction * 42),
    speedFts: 10 * geo.bounceMult,
    lifeSec: 0.24 + geo.rollFriction,
  };
}
