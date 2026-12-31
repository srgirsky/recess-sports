import { expect, it } from 'vitest';
import { Mesh, MeshBasicMaterial, Object3D, Raycaster, RingGeometry, Vector3 } from 'three';
import { getCharacter } from '../../data/characters';
import { releaseScatterFt } from '../sim/atbat';
import type { LiveFrame } from '../sim/game';
import { AnimationDirector } from './AnimationDirector';
import { applyFrame, CATCHER_STANCE, type SceneRefs } from './bridge';
import { ndcThrough, RIGS } from './cameraCues';
import { pitchSpreadGuide } from './plateGuide';
import { ProxyCharacter } from './ProxyCharacter';
import { buildProceduralClips } from './proceduralClips';

it('clears the plate and the flight past Sonny’s helmet on the first frame after a cheer', () => {
  const scene = new Object3D();
  scene.scale.x = -1;
  const refs: SceneRefs = { kids: new Map(), directors: new Map(), ball: new Object3D() };
  for (const id of ['tank', 'gizmo']) {
    const kid = new ProxyCharacter(getCharacter(id)!.visual);
    scene.add(kid.root);
    refs.kids.set(id, kid);
    refs.directors.set(id, new AnimationDirector(kid.mesh, { clips: buildProceduralClips() }));
  }
  const dir = refs.directors.get('gizmo')!;
  const crown = () => refs.kids.get('gizmo')!.bones.find(b => b.name === 'HeadTop_End')!.getWorldPosition(new Vector3()).y;
  dir.seek(CATCHER_STANCE, 0);
  const low = crown();
  dir.seek('cheer', .2);
  expect(crown()).toBeGreaterThan(low);
  refs.directors.get('tank')!.seek('bat_stance', 0);
  const windup = { phase: 'windup', defence: { gizmo: 'C' }, batterId: 'tank', baseIds: [] } as unknown as LiveFrame;
  applyFrame(refs, windup, 0);
  scene.updateMatrixWorld(true);
  expect(crown()).toBeCloseTo(low, 4);
  const eye = new Vector3(...RIGS.PITCH.eye);
  const ray = new Raycaster();
  for (const z of [0, 10, 20, 30]) {
    for (const x of [-.8, 0, .8]) {
      for (const y of z ? [3, 5, 7] : [1.2, 2, 2.7]) {
        const path = new Vector3(x, y, z).sub(eye);
        ray.far = path.length();
        ray.set(eye, path.normalize());
        expect(ray.intersectObject(scene, true).length, 'blocked pitch at ' + [x, y, z]).toBe(0);
      }
    }
  }
  for (const actor of refs.directors.values()) actor.dispose();
  for (const kid of refs.kids.values()) kid.dispose();
});

it('draws Dev’s pink band at least two pixels thick on a short landscape phone', () => {
  const guide = pitchSpreadGuide();
  const ring = guide.children.find(c => c instanceof Mesh && c.material.opacity === 1) as Mesh<RingGeometry, MeshBasicMaterial>;
  const { innerRadius, outerRadius } = ring.geometry.parameters;
  const sigma = releaseScatterFt(getCharacter('wheelchair_ace')!, 'fastball', true);
  const { eye, target, fov } = RIGS.PITCH;
  const px = (r: number) => ndcThrough(eye, target, fov, 740 / 320, [0, 2 + r * sigma, 0])![1] * 160;
  expect(px(outerRadius) - px(innerRadius)).toBeGreaterThan(2);
  expect(px(outerRadius) - px(0)).toBeGreaterThan(14);
  expect(ring.material.depthTest).toBe(false);
});
