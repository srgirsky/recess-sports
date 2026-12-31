import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';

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
