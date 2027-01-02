import { describe, expect, it } from 'vitest';
import { ERRORS, LIVE, PITCH_AUTO_THROW_MS, PITCH_METER_MS, PLATE_VIEW } from '../../config';
import { ROSTER, getCharacter } from '../../data/characters';
import { openingOrder } from '../../systems/lineup';
import { getFeatures } from '../../systems/mode';
import { pitchRelease } from '../../systems/pitch';
import { neverSwings, zoneScaleFor } from '../../systems/quirks';
import { batPrompt, missedPitch, moundCue, pathPrompt, pitchDriftTip, pitchPrompt, stealCall, swingCue, throwPrompt } from './classicCues';
import { chasePrompt, classicTips, traitTip } from './classicTips';

const main = getFeatures('main');
const kid = getFeatures('kid');
const winnie = ROSTER.find(neverSwings)!;
const regular = ROSTER.find(c => !c.quirk)!;

describe('Classic action prompts', () => {
  it('keeps a player’s own lineup intact when suggesting an automatic order', () => {
    const ids = [winnie.id, ...ROSTER.filter(c => c !== winnie).slice(0, 8).map(c => c.id)];
    const auto = openingOrder(ids, id => neverSwings(getCharacter(id)));
    expect(auto.slice(0, 3)).not.toContain(winnie.id);
    expect(new Set(auto)).toEqual(new Set(ids));
    expect(ids[0]).toBe(winnie.id);
  });

  it('teaches waiting before cues for a regular swing and returns those cues for the next batter', () => {
    for (const features of [kid, main]) {
      const team = [regular, winnie];
      const wait = classicTips('bat', features, team, winnie);
      expect(wait[0]).toEqual(traitTip(winnie));
      expect(wait[0][1]).toMatch(/four balls.*first/);
      expect(wait.slice(1).map(([title]) => title).join(' ')).not.toMatch(/Swing|Power|Bunt/i);
      expect(classicTips('bat', features, team, regular)[0][0]).toMatch(/Swing/);
      expect(batPrompt(winnie, features.battingCursor, true)).toMatch(/4 BALLS.*1ST/);
    }
    expect(batPrompt(regular, false, true)).toContain('LET IT GO');
    expect(batPrompt(regular, true, false)).toContain('AIM');
    expect(batPrompt(regular, false, false)).not.toContain('AIM');
  });

  it('explains Rafi’s bunt-only turn and only names available options', () => {
    const rafi = getCharacter('sprout');
    for (const features of [main, kid]) {
      expect(batPrompt(rafi, features.battingCursor, false)).toContain('RAFI ONLY BUNTS');
      expect(batPrompt(rafi, features.battingCursor, true)).toContain('LET IT GO');
      const tips = classicTips('bat', features, [rafi], rafi);
      expect(tips[0][0]).toContain('Rafi only bunts');
      expect(tips[0][1].includes('Crazy Bunt')).toBe(!!features.swingChoice);
      expect(tips.flat().join(' ')).not.toMatch(/Big swing|Normal|Safe/);
    }
    expect(classicTips('bat', main, [], regular).flat().join(' ')).toMatch(/Steal.*fair ball.*running takes over/);
  });

  it('warns Yaz before her ball disappears and prioritizes letting wild pitches go', () => {
    const yaz = getCharacter('mimi_mash');
    for (const features of [main, kid]) {
      expect(batPrompt(yaz, features.battingCursor, false)).toContain('YAZ CLOSES HER EYES');
      expect(batPrompt(yaz, features.battingCursor, true)).toContain('LET IT GO');
      const tips = classicTips('bat', features, [yaz], yaz);
      expect(tips[0][1]).toContain('disappear halfway');
      expect(tips[0][1].includes('Aim')).toBe(!!features.battingCursor);
    }
  });

  it('names the stolen bag or the attempted steal that caused the out', () => {
    expect(stealCall(2, false)).toBe('CAUGHT STEALING AT 3RD!');
    expect(stealCall(1, true)).toBe('STOLE 2ND!');
  });

  it('explains every signature player and skips disabled controls', () => {
    for (const player of ROSTER.filter(c => c.quirk || c.ability !== 'none')) {
      expect(traitTip(player)?.[1].length).toBeGreaterThan(10);
    }
    expect(classicTips('bat', kid, []).flat().join(' ')).not.toMatch(/dot|juice|steal|bunt/i);
    expect(classicTips('pitch', kid, []).flat().join(' ')).not.toMatch(/square|juice/i);
    expect(classicTips('pitch', main, [])[0][1]).toMatch(/square.*again/);
    expect(classicTips('field', main, [])[0][1]).toMatch(/hold a base.*green/);
    expect(classicTips('run', main, [])[0][1]).toMatch(/first to cancel/);
  });

  it('distinguishes automatic fielding from active steering and explains folded tactics', () => {
    expect(chasePrompt('Toby Okonkwo', false, 'auto', false)).toMatch(/TOBY RUNS.*OR DRAG TO BALL/);
    expect(chasePrompt('Toby Okonkwo', false, 'magnet', true)).toContain('AUTO CHASE · OR DRAG TO WHITE RING');
    expect(chasePrompt('Toby Okonkwo', false, 'magnet', false)).toContain('AUTO CHASE · OR DRAG TO BALL');
    for (const assist of ['magnet', 'auto'] as const) {
      expect(chasePrompt('Toby Okonkwo', true, assist, true)).toMatch(/STEER TOBY TO RING.*LIFT FOR AUTO CHASE/);
      expect(chasePrompt('Toby Okonkwo', true, assist, false)).toMatch(/STEER TOBY TO BALL.*LIFT FOR AUTO CHASE/);
    }
    const tips = classicTips('pitch', main, []).flat().join(' ');
    expect(tips).toMatch(/green base.*auto throw.*safe/);
    expect(tips).toContain('More, then Walk');
    expect(tips).toContain('More, then Move Fielders');
    expect(tips).toMatch(/Tired pitchers.*Switch/);
  });

  it('matches the release grade for every frame, through the late side and idle assist', () => {
    let prior = PLATE_VIEW.METER_RING.START_SCALE;
    for (let elapsed = 0; elapsed <= PITCH_METER_MS + PITCH_AUTO_THROW_MS; ++elapsed) {
      const { scale, ready, prompt } = moundCue(elapsed, true);
      const { band } = pitchRelease(elapsed);
      expect(scale).toBeLessThanOrEqual(prior);
      expect(ready).toBe(band === 'perfect' || band === 'good');
      expect(prompt === 'TAP NOW!').toBe(ready);
      // Even counting both stroke widths, touching rings never mean WILD.
      const separation = PLATE_VIEW.METER_RING.R * Math.abs(scale - 1);
      if (separation <= (4 + scale * 5) / 2) expect(band).toBe('perfect');
      prior = scale;
    }
    expect(moundCue(PITCH_METER_MS, false).scale).toBe(1);
    expect(moundCue(PITCH_METER_MS + 450, true)).toMatchObject({ scale: 0, late: true, prompt: 'AUTO PITCH COMING!' });
    expect(moundCue(0, false).prompt).not.toContain('AGAIN');
    expect(moundCue(0, true).prompt).toContain('AGAIN');
    expect(moundCue(0, true).prompt).toContain('ON GREEN');
    expect(classicTips('pitch', main, [])[0][1]).toMatch(/tap again.*green/i);
    expect(classicTips('pitch', main, []).flat().join(' ')).toMatch(/Gold.*Red.*missed pitch/);
    expect(moundCue(0, true, true).prompt).toMatch(/AUTO AIM AT CENTER.*TAP/);
    expect(moundCue(PITCH_METER_MS, true, true).prompt).toBe('TAP NOW!');
  });

  it('keeps time visible during a lock explanation and never shows zero early', () => {
    expect(pitchPrompt(5.1)).toMatch(/TAP A SQUARE · TAP ON GREEN\nAUTO AIM AT CENTER IN 6s/);
    expect(pitchPrompt(0.2, 55)).toMatch(/55 JUICE.*\nAUTO AIM AT CENTER IN 1s/);
    expect(pitchPrompt(0)).toMatch(/1s/);
  });

  it('explains the small zone and which edge the actual pitch missed', () => {
    const scale = zoneScaleFor(winnie);
    expect(pitchPrompt(9, undefined, scale)).toMatch(/SMALL ZONE.*MIDDLE\nAUTO AIM AT CENTER IN 9s/);
    expect(pitchPrompt(9, 30, scale)).toContain('30 JUICE');
    expect(missedPitch({x: 33, y: 25}, scale)).toContain('right');
    expect(missedPitch({x: -35, y: 31}, scale)).toContain('left');
    expect(missedPitch({x: -5, y: 55}, 1)).toContain('low');
    expect(missedPitch({x: 50, y: -60}, 1)).toContain('high');
  });

  it('explains misses with an actionable tip without blaming an automatic pitch on a late tap', () => {
    expect(pitchDriftTip(110, true, 1, false)).toMatch(/AUTO PITCH.*TAP/);
    expect(pitchDriftTip(140, false, 1.6, false)).toMatch(/LATE TAP.*SOONER/);
    expect(pitchDriftTip(-200, false, 1, false)).toMatch(/EARLY TAP.*WAIT/);
    expect(pitchDriftTip(0, false, 1.6, false)).toContain('WOBBLY ARM');
    expect(pitchDriftTip(0, false, 1, true)).toContain('TIRED ARM');
    expect(pitchDriftTip(0, false, 1, false)).toContain('DRIFT');
    for (const features of [main, kid]) {
      expect(classicTips('pitch', features, []).flat().join(' ')).toContain('throws for you');
      expect(classicTips('run', features, []).flat().join(' ')).toContain('deep hit');
    }
  });

  it('explains an automatic turn, prioritizes explicit orders and only offers a free return bag', () => {
    const turn = { from: 1, to: 2, startBase: 0, done: null, returning: false, autoAdvance: 'relay' } as const;
    expect(pathPrompt(undefined, [turn])).toMatch(/LONG THROW.*AUTO TO 2ND.*TAP 1ST TO RETURN/);
    expect(pathPrompt(undefined, [{ ...turn, from: 2, to: 3, autoAdvance: 'deep' }])).toContain('DEEP HIT');
    expect(pathPrompt(undefined, [turn, { ...turn, from: 0, to: 1 }])).not.toContain('RETURN');
    expect(pathPrompt(2, [turn])).toContain('2ND THEN 3RD');
    expect(pathPrompt(undefined, [{ ...turn, done: 'out' }])).toBe(pathPrompt(undefined));
  });

  it('teaches waiting on a fly, returning early, and tagging up after a catch', () => {
    const onSecond = { startBase: 2, from: 2, to: 2, done: null, returning: false } as const;
    const sent = { ...onSecond, to: 3 } as const;
    expect(pathPrompt(undefined, [onSecond], true)).toContain('WAIT FOR THE CATCH');
    expect(pathPrompt(undefined, [onSecond], false, true)).toMatch(/TAG UP.*TAP A PATH/);
    expect(pathPrompt(undefined, [{ ...onSecond, done: 'out' }], false, true)).not.toContain('TAG UP');
    expect(pathPrompt(undefined, [sent], true)).toContain('TAP 2ND TO GO BACK');
    expect(pathPrompt(undefined, [{ ...onSecond, tagging: true, from: 3 }])).toContain('RUN BACK TO 2ND');
    expect(pathPrompt(undefined, [onSecond], false)).not.toContain('WAIT');
    expect(pathPrompt(undefined, [{ ...onSecond, startBase: 0 }], true)).not.toContain('WAIT');
  });

  it('waits on a fly with empty bases but keeps a deliberate extra base cancellable', () => {
    const batter = { startBase: 0, from: 0, to: 1, done: null, returning: false } as const;
    expect(pathPrompt(undefined, [batter], true)).toContain('WAIT FOR IT TO LAND');
    expect(pathPrompt(undefined, [{ ...batter, from: 1 }], true)).toContain('WAIT');
    expect(pathPrompt(1, [{ ...batter, queued: true }], true)).toMatch(/IF IT DROPS.*2ND.*TAP 1ST TO STOP/);
    expect(pathPrompt(undefined, [batter], false)).toContain('TAP PATH TO GO');
  });

  it('gives an actionable correction for aimed swings without changing the timing grade', () => {
    const cue = (timed: 'miss' | 'weak' | 'good' | 'perfect', error: number, x = 0, y = 0) =>
      swingCue(timed, 'miss', { error, cursor: { x, y }, ball: { x: 0, y: 0 }, inZone: true });
    expect(cue('miss', -620, 80).label).toContain('WAIT');
    expect(cue('weak', 410).label).toContain('SOONER');
    expect(cue('good', 200, 80).label).toContain('AIM LEFT');
    expect(cue('perfect', 0, -80).label).toContain('AIM RIGHT');
    expect(cue('perfect', 0, 10, 80).label).toContain('AIM HIGHER');
    expect(cue('perfect', 0, 10, -80).label).toContain('AIM LOWER');
    const read = { error: 200, cursor: { x: 0, y: 0 }, ball: { x: 0, y: 0 }, inZone: true };
    expect(swingCue('good', 'good', read)).toEqual({ grade: 'good', label: 'GOOD · A BIT LATE' });
    expect(swingCue('good', 'weak', { ...read, error: -200 }).label).toContain('EARLY');
    expect(swingCue('perfect', 'miss', { ...read, inZone: false }).label).toContain('LET IT GO');
    expect(swingCue('perfect', 'good', read).label).toBe('PERFECT TIMING!');
  });

  it('grades timing separately from contact, and never promises a hit', () => {
    expect(swingCue('perfect', 'good')).toEqual({ grade: 'perfect', label: 'PERFECT TIMING!' });
    expect(swingCue('good', 'perfect')).toEqual({ grade: 'good', label: 'GOOD TIMING!' });
    expect(swingCue('perfect', 'miss').label).toBe('MISS!');
    expect(swingCue('miss', 'weak').label).toBe('CONTACT!');
  });

  it('pairs extra-base risk with the available tap, including a queued turn', () => {
    const risk = { base: 2, risky: true };
    const batter = { startBase: 0, from: 0, to: 1, done: null, returning: false } as const;
    expect(pathPrompt(undefined, [batter], false, false, risk)).toContain('AUTO TO 1ST');
    expect(pathPrompt(1, [{ ...batter, queued: true }], false, false, risk)).toContain('TAP 1ST TO STOP');
    expect(pathPrompt(undefined, [{ ...batter, from: 1 }], false, false, risk)).toContain('TAP PATH TO TRY');
    expect(pathPrompt(undefined, [], false, false, risk)).toMatch(/2ND IS RISKY.*TAP PATH TO TRY/);
    expect(pathPrompt(1, [], false, false, risk)).toMatch(/2ND IS RISKY.*TAP 1ST TO STOP/);
    expect(pathPrompt(undefined, [], false, false, { base: 4, risky: false })).toMatch(/ROOM FOR HOME.*TAP PATH TO GO/);
  });

  it('names the next leg and the bag that cancels the queued advance', () => {
    expect(pathPrompt(1)).toMatch(/1ST THEN 2ND.*TAP 1ST TO STOP/);
    expect(pathPrompt(2)).toMatch(/3RD.*TAP 2ND TO STOP/);
    expect(pathPrompt(3)).toMatch(/HOME.*TAP 3RD TO STOP/);
    expect(pathPrompt(undefined)).not.toMatch(/THEN/);
  });

  it('warns before the wild-throw penalty, only if errors can happen', () => {
    expect(LIVE.THROW_GREEN).toBeLessThan(LIVE.THROW_WARNING);
    expect(LIVE.THROW_WARNING).toBeLessThan(ERRORS.OVERCHARGE_START);
    expect(throwPrompt(LIVE.THROW_GREEN - 0.01, true)).toContain('HOLD');
    expect(throwPrompt(LIVE.THROW_GREEN, true)).toContain('GREEN');
    expect(throwPrompt(LIVE.THROW_GREEN, true)).toContain('LET GO NOW');
    expect(throwPrompt(LIVE.THROW_WARNING, true)).toContain('RELEASE NOW');
    expect(throwPrompt(ERRORS.OVERCHARGE_START, true)).toContain('TOO MUCH');
    expect(throwPrompt(1, false)).toContain('GREEN');
  });
});
