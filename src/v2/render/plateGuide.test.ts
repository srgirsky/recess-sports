import { expect, it } from 'vitest';
import { BackSide, GreaterDepth, Group, Mesh, MeshBasicMaterial, Object3D, Raycaster, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { getCharacter } from '../../data/characters';
import { zoneBandFt, zoneHalfWidthFt } from '../sim/athletes';
import { releaseScatterFt } from '../sim/atbat';
import type { LiveFrame } from '../sim/game';
import { AnimationDirector } from './AnimationDirector';
import { applyFrame, CATCHER_STANCE, type SceneRefs } from './bridge';
import { ndcThrough, RIGS } from './cameraCues';
import { pitchAimHint, pitchMarker, pitchSpreadGuide, pointAtPitch } from './plateGuide';
import { ProxyCharacter } from './ProxyCharacter';
import { buildProceduralClips } from './proceduralClips';

it('points out on either wide side and restores both arrows on the strike-zone edge', () => {
  const guide = new Group();
  const width = zoneHalfWidthFt();
  for (const side of [-1, 1]) {
    const arrow = new Mesh();
    arrow.position.x = side * (width + .18);
    arrow.renderOrder = 41;
    guide.add(arrow);
  }
  for (const side of [-1, 1]) {
    const x = side * width;
    expect(pointAtPitch(guide, { x: x * 1.01, y: 2 }, width)).toBe(true);
    expect(guide.position.y).toBe(2);
    const [arrow] = guide.children.filter(a => a.visible);
    expect(guide.children.filter(a => a.visible)).toHaveLength(1);
    expect(Math.sign(arrow.position.x)).toBe(side);
    expect(Math.sign(arrow.rotation.z)).toBe(-side);
    expect(pointAtPitch(guide, { x, y: 1.8 }, width)).toBe(false);
    expect(guide.children.every(a => a.visible && a.rotation.z * a.position.x > 0)).toBe(true);
  }
});

it('marks high and low takes even when the swing could reach them', () => {
  const guide = new Group();
  const arrow = new Mesh(new SphereGeometry(), new MeshBasicMaterial());
  arrow.renderOrder = 41;
  arrow.position.x = 1;
  guide.add(arrow);
  const [low, high] = zoneBandFt();
  for (const y of [low - .01, high + .01]) {
    expect(pointAtPitch(guide, { x: 0, y }, zoneHalfWidthFt())).toBe(true);
    expect(arrow.visible).toBe(true);
    expect(arrow.material.color.getHex()).toBe(0xff5577);
    expect(Math.sign(Math.cos(arrow.rotation.z))).toBe(y < low ? -1 : 1);
  }
  for (const y of [low, high]) {
    expect(pointAtPitch(guide, { x: 0, y }, zoneHalfWidthFt())).toBe(false);
    expect(arrow.material.color.getHex()).toBe(0xffd23f);
  }
});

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
  // The outline above is a fallback. A human batting behind this helmet
  // must see the actual delivery all the way from release to the plate.
  applyFrame(refs, windup, 0, 0, undefined, { battingView: true });
  scene.updateMatrixWorld(true);
  eye.set(...RIGS.BATTING.eye);
  for (const z of [0, 3, 6, 10, 15, 20, 30, 40]) {
    for (const x of [-.8, 0, .8]) {
      for (const y of z <= 3 ? [1.2, 2, 2.7] : [3, 5, 7]) {
        const path = new Vector3(x, y, z).sub(eye);
        ray.far = path.length();
        ray.set(eye, path.normalize());
        expect(ray.intersectObject(scene, true).length, 'blocked pitch at ' + [x, y, z]).toBe(0);
      }
    }
  }
  const marker = pitchMarker(new SphereGeometry());
  const outline = marker.children.filter(c => c instanceof Mesh && c.material.side === BackSide);
  // Even the smallest 14px pitch has two visible pixels of each colour.
  const [ink, gold] = outline;
  expect((ink.scale.x - gold.scale.x) * 7).toBeGreaterThanOrEqual(2);
  expect((gold.scale.x - 1) * 7).toBeGreaterThanOrEqual(2);
  expect(ink.renderOrder).toBeLessThan(gold.renderOrder);
  const layers = marker.children.filter(c => c instanceof Mesh && c.material.depthFunc === GreaterDepth);
  expect(layers.map(c => c.scale.x)).toEqual([1.95, 1.62, 1]);
  expect(layers.every(c => c instanceof Mesh && !c.material.depthWrite)).toBe(true);
  for (const actor of refs.directors.values()) actor.dispose();
  for (const kid of refs.kids.values()) kid.dispose();
});

it('warns when the pink band crosses any edge, including the small zone and breaking pitches', () => {
  const [lo, hi] = zoneBandFt();
  const mid = (lo + hi) / 2;
  const aim = (x: number, y: number, scale = 1, bend = 0) => pitchAimHint({ x, y }, .2, scale, bend);
  expect(aim(0, mid)).toContain('CENTER IS SAFEST');
  for (const y of [lo + .1, hi - .1]) expect(aim(0, y)).toContain('MAY MISS');
  for (const side of [-1, 1]) {
    const x = side * (zoneHalfWidthFt() - .1);
    expect(aim(x, mid)).toContain('MAY MISS');
    expect(aim(x, mid, 1, side)).toMatch(side < 0 ? /LEFT.*MAY MISS.*TAP BLUE/ : /RIGHT.*MAY MISS.*TAP BLUE/);
    expect(aim(0, mid, 1, side)).toContain('TAP BLUE FOR CENTER');
  }
  expect(aim(0, mid, .5)).toContain('MAY MISS');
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
