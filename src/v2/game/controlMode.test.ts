import { describe, expect, it } from 'vitest';
import { controlHint, controlsAt, humanSideOf, openingBeat, playerOf, type PlayerControlMode } from './controlMode';

describe('focused game controls', () => {
  it('explains the missing guide for an eyes-closed batter without covering a steal', () => {
    expect(controlHint('both', 'top', 'windup', false, false, true)).toContain('EYES CLOSED');
    expect(controlHint('both', 'top', 'pitch', false, false, true)).toContain('TAP');
    expect(controlHint('both', 'top', 'pitch')).not.toContain('EYES CLOSED');
    expect(controlHint('versus', 'top', 'pitch', 'Lu', false, true)).toContain('THROW');
    expect(controlHint('watch', 'top', 'pitch', false, false, true)).toBe('');
  });

  it('opens with a beat only when a solo batter faces the CPU', () => {
    for (const mode of ['both', 'batting', 'pitching', 'versus', 'home', 'watch'] as const) {
      expect(openingBeat(mode, false)).toBe(controlsAt(mode, 'top').bat && !controlsAt(mode, 'top').pitch);
      expect(openingBeat(mode, true)).toBe(false);
    }
  });
  it('confirms a queued throw and stops asking for another tap', () => {
    expect(controlHint('both', 'bottom', 'pitch', 'Lu')).toContain('TAP TO THROW');
    expect(controlHint('both', 'bottom', 'pitch', 'Lu', true)).toBe('✅ THROW READY!');
    expect(controlHint('versus', 'top', 'pitch', 'Lu', true)).toBe('✅ THROW READY!');
    expect(controlHint('watch', 'top', 'pitch', 'Lu', true)).toBe('');
  });

  it('never coaches an ignored input during spectator or CPU-controlled halves', () => {
    for (const phase of ['windup', 'pitch', 'live', 'between'] as const) {
      expect(controlHint('watch', 'top', phase)).toBe('');
      expect(controlHint('watch', 'bottom', phase)).toBe('');
      expect(controlHint('batting', 'bottom', phase)).toBe('');
      expect(controlHint('pitching', 'top', phase)).toBe('');
    }
    expect(controlHint('both', 'top', 'pitch')).toContain('TAP');
    expect(controlHint('both', 'bottom', 'windup')).toContain('PITCH');
    expect(controlHint('both', 'bottom', 'live')).toContain('THROW');
    expect(controlHint('both', 'top', 'live')).toContain('RUN');
    expect(controlHint('both', 'top', 'between')).toBe('');
  });
  it.each([
    ['both', {
      top: { bat: true, pitch: false, run: true, field: false },
      bottom: { bat: false, pitch: true, run: false, field: true },
    }],
    ['batting', {
      top: { bat: true, pitch: false, run: true, field: false },
      bottom: { bat: false, pitch: false, run: false, field: false },
    }],
    ['pitching', {
      top: { bat: false, pitch: false, run: false, field: false },
      bottom: { bat: false, pitch: true, run: false, field: true },
    }],
    ['watch', {
      top: { bat: false, pitch: false, run: false, field: false },
      bottom: { bat: false, pitch: false, run: false, field: false },
    }],
    // The online guest: `both`, from the home dugout.
    ['home', {
      top: { bat: false, pitch: true, run: false, field: true },
      bottom: { bat: true, pitch: false, run: true, field: false },
    }],
  ] as const)('%s mode exposes only its promised verbs', (mode, expected) => {
    expect(controlsAt(mode as PlayerControlMode, 'top')).toEqual(expected.top);
    expect(controlsAt(mode as PlayerControlMode, 'bottom')).toEqual(expected.bottom);
  });
});

describe('the side the sim is told', () => {
  it('★ agrees with controlsAt in every half, so no verb a mode hands out is one the sim drops', () => {
    // The sim reads one fact off `GameSpec.humanSide`: away bats the top and
    // fields the bottom, home the reverse. Every batting verb a mode grants
    // must fall in a half that side bats, and every fielding verb in a half it
    // fields — or the sim's side guards drop the person's own inputs.
    for (const mode of ['both', 'batting', 'pitching', 'home'] as const) {
      const side = humanSideOf(mode);
      expect(side, `${mode} seats a person`).toBeDefined();
      let verbs = 0;
      for (const half of ['top', 'bottom'] as const) {
        const simBats = side === (half === 'top' ? 'away' : 'home');
        const c = controlsAt(mode, half);
        if (c.bat || c.run) expect(simBats, `${mode} ${half}: a batting verb`).toBe(true);
        if (c.pitch || c.field) expect(simBats, `${mode} ${half}: a fielding verb`).toBe(false);
        verbs += Number(c.bat) + Number(c.run) + Number(c.pitch) + Number(c.field);
      }
      expect(verbs, `${mode} hands out something`).toBeGreaterThan(0);
    }
  });
  it('names no side where no single side is a person\'s', () => {
    expect(humanSideOf('watch')).toBeUndefined();
    expect(humanSideOf('versus')).toBeUndefined();
  });
});

describe('pass and play', () => {
  it('gives every half a batter and a fielder, and hands base taps to the fielder', () => {
    for (const half of ['top', 'bottom'] as const) {
      expect(controlsAt('versus', half)).toEqual({ bat: true, pitch: true, run: false, field: true });
      expect(playerOf(half, 'bat')).not.toBe(playerOf(half, 'field'));
    }
    expect(playerOf('top', 'bat')).toBe(1);
    expect(playerOf('bottom', 'bat')).toBe(2);
    expect(controlHint('versus', 'top', 'windup')).toContain('P2');
    expect(controlHint('versus', 'top', 'pitch')).toContain('P1');
    expect(controlHint('versus', 'bottom', 'pitch')).toContain('P2');
    expect(controlHint('versus', 'top', 'between')).toBe('');
  });
});
