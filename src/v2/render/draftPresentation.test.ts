import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  DRAFT_CAST_POSITIONS,
  DRAFT_CPU_POSITIONS,
  DRAFT_PLAYER_POSITIONS,
  DRAFT_REACT_SEC,
  DRAFT_BENCH_X_FT,
  DRAFT_WALK_OFF_SEC,
  DRAFT_WALK_SEC,
  draftCast,
  draftHeroPose,
  draftHeroFacing,
  draftStageCast,
} from './draftPresentation';

describe('draft presentation policy', () => {
  it('hands the board back quickly without dropping the pick reaction', () => {
    expect(DRAFT_REACT_SEC).toBeGreaterThan(0.4);
    expect(DRAFT_REACT_SEC + DRAFT_WALK_OFF_SEC).toBeLessThan(1.5);
  });

  it('turns the batting face toward the lens and walks toward the chosen bench', () => {
    // BattingPose points the head down local -X; the stage camera is on -Z.
    const yaw = draftHeroFacing('bat_stance', 'pick');
    expect(Math.sin(yaw - Math.PI / 2)).toBeCloseTo(0);
    expect(Math.cos(yaw - Math.PI / 2)).toBeCloseTo(-1);
    for (const mode of ['pick', 'mine', 'cpu'] as const) {
      const travel = mode === 'cpu' ? -1 : 1;
      expect(Math.sin(draftHeroFacing('walk_on', mode))).toBeCloseTo(travel);
    }
    expect(draftHeroFacing('pose_card', 'pick')).toBe(Math.PI);
  });
  it('walks a new candidate to centre, then holds the authored card pose', () => {
    expect(draftHeroPose(0, 'pick', true)).toEqual({ clip: 'walk_on', xFt: -3.8 });
    const mid = draftHeroPose(DRAFT_WALK_SEC / 2, 'pick', true);
    expect(mid.clip).toBe('walk_on');
    expect(mid.xFt).toBeGreaterThan(-3.8);
    expect(mid.xFt).toBeLessThan(0);
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true)).toEqual({ clip: 'pose_card', xFt: 0 });
  });

  it('lets each candidate own the held hero silhouette', () => {
    // World 1 cast, by slot id: Junebug plants at the plate, Mars strikes the
    // called-shot pose, Dev and Sonny hold a glove, Guri postures, Yaz is a bat.
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true, 'nostrike').clip).toBe('bat_stance');
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true, 'calls_shot').clip).toBe('pose_card');
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true, 'wheelchair_ace').clip).toBe('field_ready');
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true, 'big_lou').clip).toBe('pose_card');
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true, 'tank').clip).toBe('field_ready');
    expect(draftHeroPose(DRAFT_WALK_SEC, 'pick', true, 'mimi_mash').clip).toBe('bat_stance');
  });

  it('reacts in place when the same candidate is picked', () => {
    expect(draftHeroPose(0, 'mine', false)).toEqual({ clip: 'cheer', xFt: 0 });
    expect(draftHeroPose(DRAFT_REACT_SEC, 'mine', false)).toEqual({ clip: 'walk_on', xFt: 0 });
    const leaving = draftHeroPose(DRAFT_REACT_SEC + DRAFT_WALK_OFF_SEC / 2, 'mine', false);
    expect(leaving.clip).toBe('walk_on');
    expect(leaving.xFt).toBeGreaterThan(0);
    expect(draftHeroPose(DRAFT_REACT_SEC + DRAFT_WALK_OFF_SEC, 'mine', false)).toEqual({
      clip: 'pose_card', xFt: DRAFT_BENCH_X_FT,
    });
    expect(draftHeroPose(0, 'cpu', false).clip).toBe('cheer');
  });

  it('uses the picked kid\'s directed reaction instead of a shared cheer', () => {
    expect(draftHeroPose(0, 'mine', false, 'nostrike').clip).toBe('cheer_fierce');
    expect(draftHeroPose(0, 'mine', false, 'calls_shot').clip).toBe('cheer_goofy');
    expect(draftHeroPose(0, 'cpu', false, 'wheelchair_ace').clip).toBe('cheer');
    expect(draftHeroPose(0, 'mine', false, 'big_lou').clip).toBe('cheer_goofy');
    expect(draftHeroPose(0, 'mine', false, 'tank').clip).toBe('cheer_tender');
    expect(draftHeroPose(0, 'mine', false, 'rocket').clip).toBe('cheer_cool');
  });

  it('puts the selected kid first and never duplicates the waiting cast', () => {
    expect(draftCast('c', ['a', 'b', 'c', 'd'], 3)).toEqual(['c', 'a', 'b']);
    expect(draftCast('c', ['c', 'c', 'a'], 7)).toEqual(['c', 'a']);
  });

  it('stages waiting kids and both benches once, within the visible cap', () => {
    const cast = draftStageCast(
      'c',
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      ['mine-0', 'mine-1', 'c'],
      ['cpu-0', 'cpu-1']
    );
    expect(cast.waiting).toEqual(['a', 'b', 'd', 'e', 'f', 'g']);
    expect(cast.player).toEqual(['mine-1', 'mine-0']);
    expect(cast.cpu).toEqual(['cpu-1', 'cpu-0']);
    expect(new Set(cast.all).size).toBe(cast.all.length);
    expect(cast.all).toHaveLength(11);
  });

  it('spaces every stage mark for a drawn body, bat included', () => {
    // A kid is drawn at 1.6x scale (~1.8ft of shoulder on the wide ones), so
    // two marks closer than 2.3ft stand kids inside each other — the
    // 2026-08-24 live review's bench showed exactly that, plus a carried bat
    // through a neighbour's chest. The hero holds the [0, 0] chalk mark.
    // The hero holds the [0, 0] chalk mark, and a just-picked kid finishes
    // their walk-off standing at [±DRAFT_BENCH_X_FT, 0] next to the bench.
    const marks: Array<readonly [number, number]> = [
      [0, 0],
      [DRAFT_BENCH_X_FT, 0],
      [-DRAFT_BENCH_X_FT, 0],
      ...DRAFT_CAST_POSITIONS,
      ...DRAFT_PLAYER_POSITIONS,
      ...DRAFT_CPU_POSITIONS,
    ];
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        const gap = Math.hypot(marks[i][0] - marks[j][0], marks[i][1] - marks[j][1]);
        expect(gap, `marks ${i} and ${j} are ${gap.toFixed(2)}ft apart`).toBeGreaterThanOrEqual(2.3);
      }
    }
  });

  it('is connected from the draft screen to the one scene and renderer', () => {
    const app = readFileSync(new URL('../App.ts', import.meta.url), 'utf8');
    const screen = readFileSync(new URL('../ui/screens/DraftScreen.ts', import.meta.url), 'utf8');
    const view = readFileSync(new URL('../game/GameView.ts', import.meta.url), 'utf8');
    expect(app).toMatch(/setDraftSpotlight/);
    expect(screen).toMatch(/draft-preview__art.*is-live/s);
    expect(view).toMatch(/draftHeroPose\(/);
    expect(view).toMatch(/renderInset\(this\.scene, this\.draftCamera/);
  });
});

describe('the finished draft keeps its last pick on the mark', () => {
  it('reacts, then holds the hero pose at centre instead of walking to a bench', () => {
    const late = draftHeroPose(10, 'mine', true, undefined, true);
    expect(late.xFt).toBe(0);
    expect(late.clip).not.toBe('walk_on');
    expect(draftHeroPose(10, 'mine', true).xFt).not.toBe(0);
  });
});
