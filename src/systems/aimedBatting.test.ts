// A timing-band assertion misses a real failure: perfectly centered swings
// from both sides of the plate used to travel straight at the center fielder.
// Drive the resulting play all the way through the force race. Count homers
// separately so making more shots leave the park can't fix a singles drought.
import { expect, it } from 'vitest';
import { getCharacter, ROSTER } from '../data/characters';
import { bandFromError, resolveContactAimed } from './atbat';
import { autoAssign } from './lineup';
import { finishLivePlay, startLivePlay, stepLivePlay } from './liveplay';
import { getPitchBaseMs, getSwingTiming, resolveLiveParams } from './mode';
import { chooseCpuPitch } from './pitchkind';
import {
  cannonFor, chaseSpeedFor, neverSwings, pitchMenuFor, reachMultFor,
  scatterMultFor, storyLineup, sureHands, wrongBaseChance,
} from './quirks';

const params = resolveLiveParams('main');
const timing = getSwingTiming('main');
const hitters = ROSTER.filter(kid => !neverSwings(kid));

function attempt(seed: number, errorMs: number) {
  const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const batter = hitters[seed % hitters.length];
  const pool = ROSTER.filter(kid => kid !== batter);
  const nine = Array.from({ length: 9 }, () => pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  const lineup = storyLineup(autoAssign(nine.map(kid => kid.id)));
  const pitcher = getCharacter(lineup.pitcherId);
  const plan = chooseCpuPitch(
    pitcher.stats.pitching, { balls: 0, strikes: 0 }, getPitchBaseMs('main', 'batting'),
    rng, scatterMultFor(pitcher), pitchMenuFor(pitcher)
  );
  const { swing } = resolveContactAimed({
    band: bandFromError(errorMs, timing), errorMs, plan, cursor: plan.actual, batter, pitcher, rng,
  });
  if (swing.kind !== 'inPlay') return 'no play';
  if (swing.launch.homer) return 'homer';

  const defense = nine.map(kid => ({
    charId: kid.id, position: lineup.positions[kid.id], speed: chaseSpeedFor(kid),
    glove: kid.stats.fielding, arm: kid.stats.pitching, wrongBase: wrongBaseChance(kid),
    sure: sureHands(kid), reach: reachMultFor(kid), cannon: cannonFor(kid),
  }));
  let play = startLivePlay({
    mode: 'offense', launch: swing.launch, outs: 0, baseRunners: [], params, defense,
    batter: { charId: batter.id, speed: batter.stats.speed },
  });
  for (let tick = 0; play.phase !== 'done' && tick < 1000; tick++) {
    play = stepLivePlay(play, {}, 40, params, rng);
  }
  if (play.phase !== 'done') throw new Error('Unfinished fielding play');
  const result = finishLivePlay(play);
  return result.hitBases ? 'hit' : 'out';
}

it('rewards well-aimed swings with playable hits while leaving outs and homers in the mix', () => {
  const sample = (offset: number) => Array.from({ length: 400 }, (_, i) =>
    attempt(i + 1, i % 2 ? offset : -offset)
  );
  const precise = sample(20);
  const hits = (outcomes: string[]) => outcomes.filter(x => x === 'hit').length;
  const good = sample((timing.PERFECT + timing.GOOD) / 2);
  const weak = sample((timing.GOOD + timing.CONTACT) / 2);
  // Broad playability guards, not a target batting average for human players.
  expect(hits(precise)).toBeGreaterThan(precise.length / 4);
  expect(hits(precise)).toBeGreaterThan(hits(good));
  expect(hits(good)).toBeGreaterThan(hits(weak));
  expect(precise.filter(x => x === 'out').length).toBeGreaterThan(precise.length / 3);
  expect(precise).toContain('homer');
});
