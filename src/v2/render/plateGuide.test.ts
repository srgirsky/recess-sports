import { expect, it } from 'vitest';
import { GreaterDepth, Mesh, MeshBasicMaterial, Object3D, Raycaster, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { getCharacter } from '../../data/characters';
import { releaseScatterFt } from '../sim/atbat';
import type { LiveFrame } from '../sim/game';
import { AnimationDirector } from './AnimationDirector';
import { applyFrame, CATCHER_STANCE, type SceneRefs } from './bridge';
import { ndcThrough, RIGS } from './cameraCues';
import { pitchMarker, pitchSpreadGuide } from './plateGuide';
import { ProxyCharacter } from './ProxyCharacter';
import { buildProceduralClips } from './proceduralClips';

it('clears the plate on the first frame after a cheer and marks a pitch behind Sonny’s helmet', () => {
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
  let obstructed = 0;
  for (const z of [0, 10, 20, 30]) {
    for (const x of [-.8, 0, .8]) {
      for (const y of z ? [3, 5, 7] : [1.2, 2, 2.7]) {
        const path = new Vector3(x, y, z).sub(eye);
        ray.far = path.length();
        ray.set(eye, path.normalize());
        const hits = ray.intersectObject(scene, true);
        if (!z) expect(hits.length, 'blocked zone at ' + [x, y]).toBe(0);
        else if (hits.length) obstructed++;
      }
    }
  }
  expect(obstructed).toBeGreaterThan(0);
  const marker = pitchMarker(new SphereGeometry());
  const layers = marker.children.filter(c => c instanceof Mesh && c.material.depthFunc === GreaterDepth);
  expect(layers.map(c => c.scale.x)).toEqual([1.95, 1.62, 1]);
  expect(layers.every(c => c instanceof Mesh && !c.material.depthWrite)).toBe(true);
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
