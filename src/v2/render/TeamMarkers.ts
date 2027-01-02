// The cuffs are subpixel in the outfield. Runners stand on diamonds and
// fielders on circles, even if the two team colours look the same. One
// instanced quad per kid draws the fill, cream keyline and dark outline.
import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three';
import type { KidView } from './CharacterModel';
import { UNIFORM_COLORS } from '../../art/palette';

const CAPACITY = 18;
const palette = UNIFORM_COLORS.map(({ jersey }) => new Color(jersey));

function markerMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float runner;
      varying float vRunner;
      varying vec2 vPoint;
      varying vec3 vColor;
      void main() {
        vPoint = uv * 2.0 - 1.0;
        vColor = instanceColor;
        vRunner = runner;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vRunner;
      varying vec2 vPoint;
      varying vec3 vColor;
      void main() {
        vec2 p = abs(vPoint);
        float d = vRunner > 0.5 ? p.x + p.y : length(p);
        float aa = min(0.08, 0.5 * fwidth(d));
        vec3 c = mix(vColor, vec3(1.0, 0.94, 0.78), smoothstep(0.72-aa, 0.72+aa, d));
        c = mix(c, vec3(0.015, 0.03, 0.05), smoothstep(0.86-aa, 0.86+aa, d));
        gl_FragColor = vec4(c, 1.0 - smoothstep(0.94-aa, 0.94+aa, d));
        #include <colorspace_fragment>
      }
    `,
  });
}

interface Matchup {
  batterId: string;
  pitcherId: string;
  defence: Readonly<Record<string, unknown>>;
}

export class TeamMarkers extends Group {
  private readonly discs = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), markerMaterial(), CAPACITY);
  private readonly runner = new InstancedBufferAttribute(new Float32Array(CAPACITY), 1);
  private readonly transformAt = new Matrix4();

  constructor() {
    super();
    this.name = 'team-footprints';
    this.discs.geometry.setAttribute('runner', this.runner);
    // Ensure three always declares instanceColor, even on an empty first frame.
    this.discs.setColorAt(0, palette[0]);
    this.discs.count = 0;
    this.discs.frustumCulled = false;
    this.visible = false;
    // Dirt is itself transparent and depth-biased. Draw after that layer
    // while still letting the legs and bags occlude the patch underfoot.
    this.discs.renderOrder = 35;
    this.add(this.discs);
  }

  paint(kids: ReadonlyMap<string, Pick<KidView, 'root'>>, roster: ReadonlyMap<string, number>, matchup: Matchup, wide: boolean): void {
    let n = 0;
    for (const [id, uniform] of roster) {
      if (!wide && id !== matchup.batterId && id !== matchup.pitcherId) continue;
      const root = kids.get(id)?.root;
      if (!root?.visible) continue;
      const { x, z } = root.position;
      const running = !(id in matchup.defence);
      // Same area for both shapes. Keep the plate and mound patches small
      // so the batter's feet don't cover home or the pitch target.
      const radius = (wide ? Math.max(1.55, 1.57 * root.scale.x) : 0.69 * root.scale.x) * (running ? 1.25 : 1);
      this.discs.setMatrixAt(n, this.transformAt.makeScale(radius, 1, radius).setPosition(x, 0.035, z));
      this.discs.setColorAt(n, palette[uniform]);
      this.runner.setX(n++, running ? 1 : 0);
    }
    this.discs.count = n;
    this.discs.instanceMatrix.needsUpdate = this.runner.needsUpdate = true;
    if (this.discs.instanceColor) this.discs.instanceColor.needsUpdate = true;
  }
}
