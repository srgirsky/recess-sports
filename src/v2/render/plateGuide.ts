import { BackSide, type BufferGeometry, DoubleSide, GreaterDepth, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { zoneMiss } from '../sim/atbat';
import { zoneHalfWidthFt } from '../sim/athletes';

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

/** Two release standard deviations. Pitch movement and the independent
 * misses in both axes can still take the ball outside. The old one-sigma
 * hairline almost disappeared inside the aim square. */
export function pitchSpreadGuide(): Group {
  const guide = new Group();
  for (const [inner, outer, color, opacity, order] of [
    [0, 2, 0xff4c97, 0.22, 37],
    [1.58, 2.1, 0x451527, 0.95, 38],
    [1.72, 2, 0xff91bf, 1, 39],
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

/** A pitched ball can pass behind a helmet. The lit ball writes depth
 * first. A gold and ink silhouette appears only where nearer geometry
 * blocks it. Every layer is a child of the ball, including for blind hits. */
export function pitchMarker(geometry: BufferGeometry): Group {
  const marker = new Group();
  for (const [scale, color, order] of [
    [1.24, 0x14202e, 42],
    [1.95, 0x14202e, 43],
    [1.62, 0xffcd22, 44],
    [1, 0xffffff, 45],
  ]) {
    const layer = new Mesh(geometry, new MeshBasicMaterial({
      color, transparent: true, depthWrite: false, toneMapped: false,
      ...(order === 42 ? { side: BackSide } : { depthFunc: GreaterDepth }),
    }));
    layer.scale.setScalar(scale);
    layer.renderOrder = order;
    marker.add(layer);
  }
  marker.visible = false;
  return marker;
}
