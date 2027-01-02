// ---------------------------------------------------------------------------
// Big-play feedback, as a pure decision.
//
// BB2026 writes the verdict over the field in letters a child can read from
// across the room: STRIKE / SAFE / OUT, with EARLY or LATE beneath a swing.
// The sim already emits the umpire's verdict and the play's resolved hit type,
// so this file translates those facts and never re-judges a pitch or play.
// ---------------------------------------------------------------------------

import { timingQuality } from '../sim/contact';
import type { SimEvent } from '../sim/game';
import type { SpendKind } from '../sim/juice';
import type { StoryBeat } from '../sim/quirks';

export type PlayCalloutKind = 'ball' | 'strike' | 'foul' | 'safe' | 'out' | 'homer' | 'spend' | 'story';

/** What each spend is called over the field — an icon carries it; the word is short. */
const SPEND_LABELS: Record<SpendKind, string> = {
  powerSwing: '💥 POWER SWING!',
  turboLegs: '💨 TURBO LEGS!',
  goldenGlove: '🧤 GOLDEN GLOVE!',
  // The three special pitches (`features.specialPitches`) are spends too, and
  // the icon is the card's — a kid connects the callout to what he tapped.
  crazy: '🤪 CRAZY BALL!',
  fireball: '☄️ BLAZE!',
  freezeball: '🧊 FLOATER!',
};

/**
 * A kid's story, said over the field (`GameSpec.stories`). Icon first, two
 * words at most: the kid this is for cannot read the sheet the story is from.
 */
const STORY_LABELS: Record<StoryBeat, { label: string; detail: string | null }> = {
  heater: { label: '🔥 HEATER!', detail: null },
  wobbler: { label: '🎲 WOBBLER!', detail: 'IT WORKED' },
  clutch: { label: '⭐ CLUTCH!', detail: null },
  moonshot: { label: '🌙 MOONSHOT!', detail: null },
  hitByPitch: { label: '😵 OW!', detail: 'FREE BASE' },
  slippedTag: { label: '💨 NO TAG!', detail: null },
  wrongBase: { label: '🤷 WRONG BASE!', detail: null },
  greenLight: { label: '🟢 GREEN LIGHT!', detail: null },
  family: { label: '👫 FAMILY!', detail: null },
};

/**
 * ★ THE VERDICT STAYS UP LONG ENOUGH TO READ. The first beat was one 1050ms
 * CSS pop that sat fully opaque for ~650ms of it (16%..78%) — a blink for a
 * four-year-old, and BB2026 holds its verdicts. The approved bar
 * (docs/research/backyard-2026-reference.md, 2026-09-29) is at least 1.2s at
 * full strength. The beat is data here so a test can hold it, and it runs on
 * the GAME's clock (`PlayCallouts.tick`), so pause freezes it and an
 * instrument painting the fixed clock paints what a player sees.
 */
export const CALLOUT_BEAT = { popMs: 170, holdMs: 1250, fadeMs: 280 } as const;
export const CALLOUT_TOTAL_MS = CALLOUT_BEAT.popMs + CALLOUT_BEAT.holdMs + CALLOUT_BEAT.fadeMs;

/** The pop, the hold and the fade as Web Animations keyframes. */
export function calloutKeyframes(motionScale = 1): Keyframe[] {
  const at = (ms: number) => ms / CALLOUT_TOTAL_MS;
  const t = (scale: number, rot: number, lift = -50) =>
    motionScale === 0 ? 'translate(-50%, -50%)' : `translate(-50%, ${lift}%) scale(${scale}) rotate(${rot}deg)`;
  return [
    { offset: 0, opacity: 0, transform: t(0.7, -2) },
    { offset: at(CALLOUT_BEAT.popMs * 0.6), opacity: 1, transform: t(1 + 0.12 * motionScale, 1) },
    { offset: at(CALLOUT_BEAT.popMs), opacity: 1, transform: t(1, -1) },
    { offset: at(CALLOUT_BEAT.popMs + CALLOUT_BEAT.holdMs), opacity: 1, transform: t(1, -1) },
    { offset: 1, opacity: 0, transform: t(0.98, -1, -56) },
  ];
}

export interface PlayCalloutModel {
  kind: PlayCalloutKind;
  label: string;
  detail: string | null;
}

function timingDetail(errorSec: number | null, travelSec: number, windowMult: number, miss = false, undercut = 0): string | null {
  if (errorSec === null) return null;
  // A pitch can pass above or below a perfectly timed swing. Give the
  // player a useful correction instead of grading a millisecond as late.
  if (travelSec > 0) {
    const quality = timingQuality(errorSec, travelSec, windowMult);
    if (miss && quality > 0) {
      // Only a player's swing carries a measured height. A mistimed
      // swing fails before the barrel test, even if both were off.
      if (undercut > 0) return '↑ AIM HIGHER';
      if (undercut < 0) return '↓ AIM LOWER';
      return 'CHECK AIM';
    }
    if (quality === 1) return 'ON TIME';
  }
  if (errorSec < 0) return 'EARLY';
  if (errorSec > 0) return 'LATE';
  return 'ON TIME';
}

export function playCalloutFor(e: SimEvent, travelSec = 0, windowMult = 1, undercut = 0): PlayCalloutModel | null {
  if (e.t === 'pitch') {
    switch (e.kind) {
      case 'ball':
        return { kind: 'ball', label: e.balls === 3 ? 'WALK!' : 'BALL', detail: e.miss?.toUpperCase() ?? null };
      case 'calledStrike':
        return {
          kind: 'strike',
          label: e.strikes === 2 ? 'STRIKEOUT!' : 'STRIKE',
          detail: 'NO SWING',
        };
      case 'swingingStrike':
        return {
          kind: 'strike',
          label: e.strikes === 2 ? 'STRIKEOUT!' : 'STRIKE',
          detail: timingDetail(e.timingErrorSec, travelSec, windowMult, true, undercut),
        };
      case 'foulTip':
        return { kind: 'foul', label: 'FOUL', detail: timingDetail(e.timingErrorSec, travelSec, windowMult) };
      case 'inPlay':
        // The contact event arrives after the live play and owns the verdict.
        return null;
    }
  }

  if (e.t === 'pa') return null;
  if (e.t === 'spend') return { kind: 'spend', label: SPEND_LABELS[e.kind], detail: null };
  if (e.t === 'story') return { kind: 'story', ...STORY_LABELS[e.beat] };
  // The stolen base: the same SAFE / OUT a kid reads at a bag, with the bag
  // beneath it. Fired after the pitch's own event, so this is the verdict
  // left showing when both land on one instant.
  if (e.t === 'steal') {
    const bag = e.to === 2 ? 'SECOND' : 'THIRD';
    return e.safe
      ? { kind: 'safe', label: 'SAFE!', detail: `STOLE ${bag}` }
      : { kind: 'out', label: 'OUT', detail: 'CAUGHT STEALING' };
  }
  // A throw over: the pitcher's one trick, named so a kid learns what it did.
  if (e.t === 'pickoff') {
    return e.out
      ? { kind: 'out', label: 'OUT', detail: 'PICKED OFF' }
      : { kind: 'safe', label: 'SAFE', detail: e.leaning ? 'GOT BACK' : 'ON THE BAG' };
  }
  if (e.foul) return { kind: 'foul', label: 'FOUL', detail: timingDetail(e.timingErrorSec, travelSec, windowMult) };
  // The hit describes just the batter. Give the outs precedence, including
  // force plays and tags after a clean hit. A fly catch has no bag to name.
  if (e.play?.outs.length) {
    const { outs, batterId, runs, sideOut } = e.play;
    const bags = ['', '1ST', '2ND', '3RD', 'HOME'];
    const where = outs.map(out => e.flyCaught && out.runner === batterId ? 'CATCH' : bags[out.base]);
    const outAt = where.length === 1 ? (e.flyCaught ? 'NICE CATCH' : 'AT ' + where[0]) : where.join(' + ');
    const extra = runs ? '+' + runs + (runs === 1 ? ' RUN' : ' RUNS')
      : sideOut ? (outs.length === 1 ? '3 OUTS' : '') : outs.every(out => out.runner !== batterId) ? 'BATTER SAFE' : '';
    return {
      kind: 'out',
      label: outs.length > 1 ? outs.length + ' OUTS!' : 'OUT!',
      detail: extra ? outAt + ' · ' + extra : outAt,
    };
  }
  if (e.hit === 'HR') return { kind: 'homer', label: 'HOME RUN!', detail: e.insidePark ? 'INSIDE THE PARK' : 'TOUCH ’EM ALL' };
  if (e.hit === 'out') return { kind: 'out', label: 'OUT', detail: e.flyCaught ? 'NICE CATCH' : null };
  const detail = e.hit === '1B' ? 'SINGLE' : e.hit === '2B' ? 'DOUBLE' : 'TRIPLE';
  return { kind: 'safe', label: 'SAFE!', detail };
}
