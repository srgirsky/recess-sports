// The wristbands are smaller than a pixel in the outfield. Give each active
// kid a two-tone team disc under their shoes, batched in two draws. These
// markers belong to the live view, never to the authored model or its rig.
import { CircleGeometry, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import type { KidView } from './CharacterModel';

export class TeamMarkers extends Group {
  private readonly trim = new InstancedMesh(new CircleGeometry(1, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xfff8dc, transparent: true, depthWrite: false }), 18);
  private readonly fill = new InstancedMesh(this.trim.geometry, new MeshBasicMaterial({ transparent: true, depthWrite: false }), 18);
  private readonly transformAt = new Matrix4();
  private readonly color = new Color();

  constructor() {
    super();
    this.name = 'team-footprints';
    // Every transform may change during a play. Disable culling on these
    // two small batches rather than reusing a stale bounds estimate.
    this.trim.frustumCulled = this.fill.frustumCulled = false;
    this.visible = false;
    // Dirt is itself transparent and depth-biased. Draw after that layer
    // while still letting the legs and bags occlude the patch underfoot.
    this.trim.renderOrder = 34;
    this.fill.renderOrder = 35;
    this.add(this.trim, this.fill);
  }

  paint(kids: ReadonlyMap<string, KidView>, roster: ReadonlyMap<string, number>, colors: (i: number) => number): void {
    let n = 0;
    for (const [id, uniform] of roster) {
      const root = kids.get(id)?.root;
      if (!root?.visible) continue;
      const { x, z } = root.position;
      const radius = Math.max(1.45, 1.35 * root.scale.x);
      this.trim.setMatrixAt(n, this.transformAt.makeScale(radius, radius, radius).setPosition(x, 0.025, z));
      this.fill.setMatrixAt(n, this.transformAt.makeScale(radius * 0.78, radius, radius * 0.78).setPosition(x, 0.035, z));
      this.fill.setColorAt(n++, this.color.setHex(colors(uniform)));
    }
    this.trim.count = this.fill.count = n;
    this.trim.instanceMatrix.needsUpdate = this.fill.instanceMatrix.needsUpdate = true;
    if (this.fill.instanceColor) this.fill.instanceColor.needsUpdate = true;
  }
}
