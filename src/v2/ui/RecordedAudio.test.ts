import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMMENTARY_LINES } from '../../data/commentary';
import * as audio from '../../systems/audio';
import { ANNOUNCE_COOLDOWN_MS, poolSizes } from '../../systems/announcer';
import { Sound } from './Sound';
import { RecordedAudio, RECORDED_COMMENTARY, RECORDED_CUE_FILES } from './RecordedAudio';

describe('recorded audio bank', () => {
  it('gives every audible gameplay cue a stable asset', () => {
    expect(Object.keys(RECORDED_CUE_FILES).sort()).toEqual(
      ['call:strike', 'cheer', 'crack', 'out', 'pop', 'whiff', 'woosh'].sort()
    );
  });

  it('keeps assets under the v2 audio root', () => {
    for (const file of Object.values(RECORDED_CUE_FILES)) expect(file).toMatch(/^[a-z-]+\.wav$/);
  });

  it('records every commentator moment the v2 cue policy emits', () => {
    expect([...RECORDED_COMMENTARY].sort()).toEqual(
      ['homer', 'strikeoutSwinging', 'strikeoutPitched', 'hitSafe', 'outRace', 'catch', 'walk'].sort()
    );
  });
});

describe('recordings and live calls', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('routes the recorded plays through the cooldown and rotates all the way back to a take', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.spyOn(RecordedAudio.prototype, 'play').mockImplementation(() => {});
    const voice = vi.spyOn(RecordedAudio.prototype, 'playCommentary').mockImplementation(() => {});
    const sound = new Sound();
    const walk = () => sound.onEvent({
      t: 'pitch', kind: 'ball', inZone: false, swung: false, timingErrorSec: null, balls: 3, strikes: 1,
    });
    for (let i = 0; i < poolSizes().walk; i++) {
      walk();
      walk(); // simultaneous events do not bypass the gate
      now += ANNOUNCE_COOLDOWN_MS;
    }
    const calls = voice.mock.calls.map(([, text]) => text);
    expect(calls).toHaveLength(poolSizes().walk);
    expect(new Set(calls).size).toBe(calls.length);
    expect(calls).toContain(COMMENTARY_LINES.walk.text);
  });

  it('plays only the matching take when speech is available and cancels stale fallbacks', async () => {
    const pause = vi.fn();
    const play = vi.fn().mockRejectedValue(new Error('interrupted'));
    vi.stubGlobal('Audio', class { pause = pause; play = play; });
    const inventory = vi.spyOn(audio, 'hasSpeechVoice').mockReturnValue(true);
    const bank = new RecordedAudio();
    const original = vi.fn();
    const other = vi.fn();
    bank.playCommentary('catch', COMMENTARY_LINES.catch.text, original);
    expect(play).toHaveBeenCalledTimes(1);
    bank.playCommentary('catch', 'Right in the glove!', other);
    expect(other).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(original).not.toHaveBeenCalled();
    inventory.mockReturnValue(false);
    bank.playCommentary('catch', 'Right in the glove!', other);
    expect(play).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    expect(other).toHaveBeenCalledTimes(2);
  });
});
