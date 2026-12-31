import { describe, expect, it } from 'vitest';
import { getCharacter } from '../../data/characters';
import { PITCHES } from '../../config';
import { getFeatures } from '../../systems/mode';
import { BOOST_LABEL, PITCH_HINT, SWING_HINT } from './actionHints';
import { batPrompt } from './classicCues';
import { classicTips } from './classicTips';

describe('Classic quick tips', () => {
  it('fits one short hint on every action card and describes the actual breaks', () => {
    expect(Object.keys(PITCH_HINT).sort()).toEqual(Object.keys(PITCHES).sort());
    for (const tip of [...Object.values(PITCH_HINT), ...Object.values(SWING_HINT)]) {
      expect(tip).toMatch(/^\S+( \S+){0,2}$/);
    }
    for (const kind of ['curve', 'screwball'] as const) {
      expect(PITCH_HINT[kind]).toContain(PITCHES[kind].breakX < 0 ? 'left' : 'right');
    }
  });

  it('identifies the same aim marker in live play and help', () => {
    expect(batPrompt(getCharacter('chip'), true, false)).toContain('BLUE DOT');
    const help = classicTips('bat', getFeatures('main'), [])[0][1];
    expect(help).toMatch(/blue dot.*gold circle.*white ring/);
  });

  it('keeps the button name visible in each confirmation and explains Glove before and after use', () => {
    for (const [ready, active] of Object.values(BOOST_LABEL)) {
      expect(active).toContain(ready.split(' ')[1] + ' ON');
    }
    for (const label of BOOST_LABEL.goldenGlove) expect(label).toMatch(/reach/i);
  });
});
