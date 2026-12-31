// Stable v2 audio assets with the shared synthesiser as fallback. The cue map
// remains in `soundCues.ts`; this module only decides file-or-synth playback.

import { COMMENTARY_LINES } from '../../data/commentary';
import { cancelSpeech, hasSpeechVoice, isMuted } from '../../systems/audio';
import { assetUrl } from '../render/assets';
import type { Cue } from './soundCues';
import type { AnnounceKind } from '../../systems/announcer';
import loudness from './audioLoudness.json';

/**
 * The element volume that plays `file` at the measured loudness bar
 * (`scripts/v2/measure-audio.mjs`): 1 for a clip that needs nothing, less for
 * a voice louder than the target or a clip near the ceiling. Never above 1.
 */
export function playbackVolume(file: string): number {
  const row = (loudness.files as Record<string, { gainDb: number } | undefined>)[file];
  return row ? Math.min(1, 10 ** (row.gainDb / 20)) : 1;
}

export const RECORDED_CUE_FILES: Partial<Record<Cue, string>> = {
  woosh: 'pitch-woosh.wav',
  crack: 'bat-crack.wav',
  whiff: 'swing-whiff.wav',
  pop: 'glove-pop.wav',
  cheer: 'crowd-cheer.wav',
  'call:strike': 'glove-pop.wav',
  out: 'out-stamp.wav',
};

type RecordedKind = keyof typeof COMMENTARY_LINES;
export const RECORDED_COMMENTARY = Object.keys(COMMENTARY_LINES) as ReadonlyArray<RecordedKind>;

export class RecordedAudio {
  private voice?: HTMLAudioElement;

  /** Supersede a prior call, including one still fetching its MP3. */
  stopVoice(): void {
    const prior = this.voice;
    this.voice = undefined;
    prior?.pause();
  }

  play(cue: Cue, fallback: () => void): void {
    const file = RECORDED_CUE_FILES[cue];
    if (!file || isMuted() || typeof Audio === 'undefined') return fallback();
    const clip = new Audio(assetUrl(`audio/${file}`));
    clip.volume = playbackVolume(file);
    void clip.play().catch(fallback);
  }

  playCommentary(kind: AnnounceKind, text: string, fallback: () => void): void {
    this.stopVoice();
    const take = COMMENTARY_LINES[kind as RecordedKind];
    // A matching clip has its own delivery. Otherwise use the actual words
    // the booth picked, retaining the clip on devices without a voice bank.
    if (!take || (text !== take.text && hasSpeechVoice())) {
      fallback();
      return;
    }
    this.playVoice(`voices/commentary/${kind}.mp3`, fallback);
  }

  playKid(id: string, fallback: () => void): void {
    this.stopVoice();
    this.playVoice(`voices/kids/${id}.mp3`, fallback);
  }

  private playVoice(file: string, fallback: () => void): void {
    if (isMuted()) return;
    if (typeof Audio === 'undefined') return fallback();
    cancelSpeech();
    const clip = new Audio(assetUrl(`audio/${file}`));
    this.voice = clip;
    clip.volume = playbackVolume(file);
    void clip.play().catch(() => {
      if (this.voice !== clip || isMuted()) return;
      this.voice = undefined;
      fallback();
    });
  }
}
