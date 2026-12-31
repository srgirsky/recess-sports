import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { getCharacter } from '../../data/characters';
import { AnimationDirector } from '../render/AnimationDirector';
import { buildProceduralClips } from '../render/proceduralClips';
import { ProxyCharacter } from '../render/ProxyCharacter';
import { GameView } from './GameView';

it('poses the draft immediately, including a late personal kit, without rewinding the cast', async () => {
  // Exercise the real stage handoff and mixers without a renderer or clock.
  const fallback = buildProceduralClips();
  const directors = new Map<string, AnimationDirector>();
  const build = (id: string) => {
    const kid = new ProxyCharacter(getCharacter(id).visual);
    directors.set(id, new AnimationDirector(kid.mesh, { fallback }));
    return kid;
  };
  const hero = build('nostrike');
  const waiting = build('calls_shot');
  const bench = build('tank');
  const walker = directors.get('nostrike')!;
  // The title's live game can leave an unrelated pose on the incoming actor.
  walker.play('bat_stance');
  walker.update(0.1);
  let redress!: () => void;
  const pending = new Promise<void>(resolve => { redress = resolve; });
  const view: GameView = Object.assign(Object.create(GameView.prototype), {
    refs: { directors }, draftProtected: new Set(), draftPersonal: new Set(),
    teamDressed: new Set(), teamBands: new Map(),
    dressCharacter: (id: string) => id === 'calls_shot' ? pending : Promise.resolve(),
  });
  const open = () => view.setDraftSpotlight('nostrike', ['calls_shot'], ['tank'], [], {} as HTMLElement, 'pick');
  const expectPosed = (kid: ProxyCharacter) => {
    const y = (name: string) => kid.bones.find(b => b.name === name)!.getWorldPosition(new Vector3()).y;
    for (const side of ['Left', 'Right']) {
      expect(Math.abs(y(side + 'Hand') - y(side + 'Arm'))).toBeGreaterThan(0.1);
    }
  };

  open();
  expect(walker.playing).toBe('walk_on');
  expect(walker.action?.time).toBe(0);
  for (const kid of [hero, waiting, bench]) expectPosed(kid);
  walker.update(0.12);
  const elapsed = walker.action!.time;
  directors.get('calls_shot')!.dispose();
  const replacement = build('calls_shot');
  redress();
  await pending;
  expectPosed(replacement);
  open();
  await pending;
  expect(walker.action!.time).toBe(elapsed);
  for (const d of directors.values()) d.dispose();
  for (const kid of [hero, waiting, bench, replacement]) kid.dispose();
});
