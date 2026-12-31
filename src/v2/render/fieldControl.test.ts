import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { ROSTER } from '../../data/characters';
import { FIRST, SECOND, THIRD, HOME } from '../sim/field';
import { AnimationDirector } from './AnimationDirector';
import { buildProceduralClips } from './proceduralClips';
import { clearGroundPoses, type SceneRefs } from './bridge';
import { controlCamera, ndcThrough, RIGS } from './cameraCues';
import { ProxyCharacter } from './ProxyCharacter';

describe('interactive field shot', () => {
  for (const aspect of [880 / 480, 740 / 320, 4 / 3, 390 / 844]) {
    it('cuts directly to a view of all bags and the landing, aspect ' + aspect.toFixed(2), () => {
      for (const trace of [
        { landing: { x: -22, z: 57 }, settle: { x: -64, z: 161 }, apexFt: 5 },
        { landing: { x: 149, z: 157 }, settle: { x: 115, z: 122 }, apexFt: 61 },
        { landing: { x: 6, z: 21 }, settle: { x: 7, z: 31 }, apexFt: 44 },
        { landing: null, settle: { x: -16, z: 97 }, apexFt: 2 },
      ]) {
        const cue = controlCamera(trace, SECOND.z, aspect);
        expect(cue.transition).toBe('cut');
        const eye = RIGS[cue.preset].eye;
        expect(eye[1]).toBeGreaterThan(70);
        for (const p of [FIRST, SECOND, THIRD, HOME, trace.settle, trace.landing ?? trace.settle]) {
          const [x, y] = ndcThrough(eye, cue.focus, cue.fov!, aspect, [p.x, 0, p.z])!;
          expect(Math.abs(x)).toBeLessThan(0.86);
          expect(Math.abs(y)).toBeLessThan(0.86);
          if (p === HOME) expect(x).toBeCloseTo(0);
        }
      }
    });
  }

  it('keeps the far corner and the outfielder in view on a hard carom', () => {
    const trace = {
      landing: { x: -10, z: 11 }, settle: { x: -83, z: 93 }, apexFt: 3,
      samples: [{ p: { x: -136, z: 151 } }],
    };
    const home = { x: -70, z: 145 };
    for (const aspect of [4 / 3, 390 / 844]) {
      const cue = controlCamera(trace, SECOND.z, aspect, [{ home }]);
      const eye = RIGS[cue.preset].eye;
      for (const p of [trace.samples[0].p, home]) {
        const [x, y] = ndcThrough(eye, cue.focus, cue.fov!, aspect, [p.x, 0, p.z])!;
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.86);
      }
    }
  });

  it('does not carry a slide or dive into the next windup when the render clock lags', () => {
    const kid = new ProxyCharacter(ROSTER[0].visual);
    const dir = new AnimationDirector(kid.mesh, { clips: buildProceduralClips() });
    const refs: SceneRefs = { kids: new Map([['kid', kid]]), directors: new Map([['kid', dir]]), ball: new Object3D() };
    const head = () => kid.bones.find(b => b.name === 'Head')!.getWorldPosition(new Vector3());
    dir.seek('idle', 0);
    const standing = head();
    for (const clip of ['slide', 'dive_left', 'dive_right', 'getup'] as const) {
      dir.seek(clip, 0.45);
      expect(head().distanceTo(standing)).toBeGreaterThan(0.2);
      clearGroundPoses(refs, new Set());
      expect(dir.playing).toBe('idle');
      expect(head().distanceTo(standing)).toBeLessThan(1e-5);
    }
    dir.seek('pitch_windup', 0.2);
    clearGroundPoses(refs, new Set());
    expect(dir.playing).toBe('pitch_windup');
    dir.dispose();
    kid.dispose();
  });
});
