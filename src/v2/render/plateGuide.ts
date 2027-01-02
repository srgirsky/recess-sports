import { BackSide, type BufferGeometry, DoubleSide, GreaterDepth, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { zoneMiss } from '../sim/atbat';
import { zoneBandFt, zoneHalfWidthFt } from '../sim/athletes';

/** Match the umpire on all four edges, even when the bat can reach a ball.
 * Keep the real height so the player can still choose to chase it. */
export function pointAtPitch(guide: Group, crossing: { x: number; y: number }, halfWidth: number): boolean {
  const miss = zoneMiss(crossing, undefined, halfWidth / zoneHalfWidthFt());
  guide.position.y = crossing.y;
  for (const arrow of guide.children) {
    const side = Math.sign(arrow.position.x);
    arrow.visible = miss !== 'wide' || side === Math.sign(crossing.x);
    arrow.rotation.z = miss === 'high' ? 0 : miss === 'low' ? Math.PI
      : side * (miss === 'wide' ? -1 : 1) * Math.PI / 2;
    if (arrow instanceof Mesh && arrow.renderOrder === 41) arrow.material.color.setHex(miss ? 0xff5577 : 0xffd23f);
  }
  return miss !== null;
}

/** A contrasting bullseye shows where to tap for a centre finish. It
 * sits on the same plane as the aim square, with no snap or input target. */
export function pitchBreakTarget(): Group {
  const target = new Group();
  for (const [inner, outer, color] of [[0, .4, 0x14202e], [0, .34, 0x28aeff], [.13, .21, 0xffffff]]) {
    const ring = new Mesh(new RingGeometry(inner, outer, 32),
      new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false,
        side: DoubleSide, toneMapped: false }));
    ring.renderOrder = 42 + target.children.length;
    target.add(ring);
  }
  target.visible = false;
  return target;
}

const RING_SIGMAS = 2;

/** A preview, never a prediction of the actual throw. The warning changes
 * when the pink band reaches an edge of this batter's strike zone. */
export function pitchAimHint(at: { x: number; y: number }, spread: number, zoneScale: number, breakDx: number): string {
  const [lo, hi] = zoneBandFt();
  const radius = spread * RING_SIGMAS;
  const risky = Math.abs(at.x) + radius > zoneHalfWidthFt() * zoneScale
    || Math.abs(at.y - (hi + lo) / 2) + radius > (hi - lo) * zoneScale / 2;
  if (breakDx !== 0) {
    const bend = breakDx < 0 ? 'BENDS LEFT' : 'BENDS RIGHT';
    return risky ? bend + ' · MAY MISS · TAP BLUE' : bend + ' · TAP BLUE FOR CENTER';
  }
  return risky ? '👆 PINK MAY MISS · TAP CENTER' : '👆 TAP TO PITCH · CENTER IS SAFEST';
}

/** Two release standard deviations. Pitch movement and the independent
 * misses in both axes can still take the ball outside. The old one-sigma
 * hairline almost disappeared inside the aim square. */
export function pitchSpreadGuide(): Group {
  const guide = new Group();
  for (const [inner, outer, color, opacity, order] of [
    [0, RING_SIGMAS, 0xff4c97, 0.22, 37],
    [1.58, 2.1, 0x451527, 0.95, 38],
    [1.72, RING_SIGMAS, 0xff91bf, 1, 39],
  ]) {
    const halo = new Mesh(new RingGeometry(inner, outer, 48),
      new MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false,
        side: DoubleSide, toneMapped: false }));
    halo.renderOrder = order;
    guide.add(halo);
  }
  guide.visible = false;
  return guide;
}

/** Keep the same gold-and-ink silhouette from release through the helmet.
 * Two back faces frame the lit ball, then a larger outline and white core
 * fill only the occluded pixels. Hiding the ball for Yaz hides all layers. */
export function pitchMarker(geometry: BufferGeometry): Group {
  const marker = new Group();
  for (const [scale, color, order] of [
    [1.60, 0x14202e, 41],
    [1.30, 0xffcd22, 42],
    [1.95, 0x14202e, 43],
    [1.62, 0xffcd22, 44],
    [1, 0xffffff, 45],
  ]) {
    const layer = new Mesh(geometry, new MeshBasicMaterial({
      color, transparent: true, depthWrite: false, toneMapped: false,
      ...(order <= 42 ? { side: BackSide } : { depthFunc: GreaterDepth }),
    }));
    layer.scale.setScalar(scale);
    layer.renderOrder = order;
    marker.add(layer);
  }
  marker.visible = false;
  return marker;
}
