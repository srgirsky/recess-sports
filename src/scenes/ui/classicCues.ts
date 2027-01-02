// Instructions are derived from what the player can do in the current phase.
// The simulation owns the outcome. These also serve the phone and guest HUD.
import { CURSOR, ERRORS, LIVE, PITCH_METER_MS, PITCH_TIMING, PLATE_VIEW, PLATE_ZONE } from '../../config';
import type { Character } from '../../data/types';
import { alwaysBunts, neverSwings, swingsBlind } from '../../systems/quirks';
import type { SwingBand } from '../../systems/atbat';
import type { ExtraBaseAdvice, RunnerState } from '../../systems/liveplay';
import { pitchRelease } from '../../systems/pitch';
import type { PlateLoc } from '../../systems/pitchkind';

export function pitchPrompt(seconds: number, lockedCost?: number, zoneScale = 1): string {
  const guide = zoneScale < 1 ? 'SMALL ZONE · TRY THE MIDDLE' : 'PICK A PITCH · TAP A SQUARE · TAP ON GREEN';
  const action = lockedCost ? `🔒 NEED ${lockedCost} JUICE · TRY A FREE PITCH` : guide;
  return `${action}\nAUTO AIM AT CENTER IN ${Math.max(1, Math.ceil(seconds))}s`;
}

// Evaluate the same release clock for the ring, its cue and a real tap.
// Continue through the target instead of pinning a late ring at perfect.
export function moundCue(elapsed: number, picked: boolean, autoAim = false) {
  const { band, error } = pitchRelease(elapsed);
  const ready = band === 'perfect' || band === 'good';
  const late = error > 0 && !ready;
  const scale = Math.max(0, 1 - (PLATE_VIEW.METER_RING.START_SCALE - 1) *
    Math.sin(Math.PI / 2 * error / PITCH_METER_MS));
  const prompt = ready ? 'TAP NOW!' : late ? 'AUTO PITCH COMING!'
    : autoAim ? 'AUTO AIM AT CENTER · TAP ON GREEN'
    : picked ? 'TAP AGAIN ON GREEN · OR WAIT FOR AUTO' : 'TAP ON GREEN · OR WAIT FOR AUTO';
  return { scale, ready, late, prompt };
}

// Describe the crossing. The scoreboard separately calls the ball.
export function missedPitch(actual: PlateLoc, scale: number): string {
  const dx = Math.abs(actual.x) - PLATE_ZONE.W * scale / 2;
  const dy = Math.abs(actual.y) - PLATE_ZONE.H * scale / 2;
  if (dx > dy) return actual.x < 0 ? 'Too far left.' : 'Too far right.';
  return actual.y < 0 ? 'Too high.' : 'Too low.';
}

// A pitch type changes the flight, but timing and arm control widen the miss.
// Report the action the kid can change without claiming to know a random roll.
export function pitchDriftTip(error: number, automatic: boolean, scatterMult: number, tired: boolean): string {
  if (automatic) return 'AUTO PITCH · TAP ON GREEN NEXT TIME';
  if (Math.abs(error) > PITCH_TIMING.PERFECT) {
    return error > 0 ? 'LATE TAP · TRY A BIT SOONER' : 'EARLY TAP · WAIT A LITTLE LONGER';
  }
  if (tired) return 'TIRED ARM · TRY A FRESH PITCHER';
  if (scatterMult > 1) return 'WOBBLY ARM · AIM FOR THE MIDDLE';
  return 'PITCHES CAN DRIFT · AIM FOR THE MIDDLE';
}

// A pitcher's ability, aim or a power-up can change contact quality.
// Grade the player's tap, leaving the result to the live play.
export interface SwingRead {
  error: number;
  cursor: PlateLoc;
  ball: PlateLoc;
  inZone: boolean;
}

export function swingCue(timed: SwingBand, contact: SwingBand, read?: SwingRead): { grade: SwingBand; label: string } {
  if (read) {
    const grade = contact === 'miss' ? 'miss' : timed;
    if (!read.inZone && contact === 'miss') return { grade, label: 'RED RING · LET IT GO' };
    const early = read.error < 0;
    if (timed === 'miss' || timed === 'weak') {
      return { grade, label: early ? 'EARLY · WAIT A BIT' : 'LATE · TAP SOONER' };
    }
    if (contact === 'miss') {
      const x = read.ball.x - read.cursor.x, y = read.ball.y - read.cursor.y;
      if (Math.hypot(x, y) > CURSOR.SWEET_R) {
        const aim = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'LEFT' : 'RIGHT') : (y < 0 ? 'HIGHER' : 'LOWER');
        return { grade, label: 'AIM ' + aim };
      }
    } else if (timed === 'good') {
      return { grade, label: early ? 'GOOD · A BIT EARLY' : 'GOOD · A BIT LATE' };
    }
  }
  if (contact === 'miss') return { grade: 'miss', label: 'MISS!' };
  if (timed === 'perfect') return { grade: timed, label: 'PERFECT TIMING!' };
  if (timed === 'good') return { grade: timed, label: 'GOOD TIMING!' };
  return { grade: 'weak', label: 'CONTACT!' };
}

export function batPrompt(batter: Character, cursor: boolean, wild: boolean): string {
  if (neverSwings(batter)) return '🚶 WINNIE WAITS FOR 4 BALLS → 1ST';
  if (wild) return 'RED RING · LET IT GO';
  if (alwaysBunts(batter)) return 'RAFI ONLY BUNTS · TAP WHEN RINGS MEET';
  if (swingsBlind(batter)) return '🙈 YAZ CLOSES HER EYES · TIME YOUR TAP';
  return cursor ? 'AIM THE BLUE DOT · TAP WHEN RINGS MEET' : 'TAP WHEN THE RINGS MEET';
}

export function throwBand(power: number, errors: boolean) {
  if (errors && power >= ERRORS.OVERCHARGE_START) return 'over';
  if (errors && power >= LIVE.THROW_WARNING) return 'warning';
  return power >= LIVE.THROW_GREEN ? 'green' : 'hold';
}

const THROW_PROMPT = {
  hold: 'HOLD FOR GREEN', green: 'GREEN · LET GO NOW!',
  warning: 'RELEASE NOW!', over: 'TOO MUCH POWER!',
};

export function throwPrompt(power: number, errors: boolean): string {
  return THROW_PROMPT[throwBand(power, errors)];
}

export const bagName = (base: number): string => ['HOME', '1ST', '2ND', '3RD', 'HOME'][base];

export function stealCall(from: 1 | 2, safe: boolean): string {
  return `${safe ? 'STOLE' : 'CAUGHT STEALING AT'} ${bagName(from + 1)}!`;
}

type PathRunner = Pick<RunnerState, 'from' | 'to' | 'autoAdvance' | 'done' | 'returning' | 'tagging' | 'startBase' | 'queued'>;

const WAIT_FOR_FLY = 'FLY BALL · WAIT FOR IT TO LAND';

export function kidRunPrompt(flyRisk: boolean, caught: boolean): string {
  if (caught) return 'CAUGHT! · GOING BACK';
  return flyRisk ? WAIT_FOR_FLY : 'TAP TO RUN!  ▶';
}

export function pathPrompt(
  next: number | undefined,
  runners: readonly PathRunner[] = [],
  flyRisk = false,
  caught = false,
  advice?: ExtraBaseAdvice
): string {
  const tagging = runners.find(r => !r.done && r.tagging);
  if (tagging) return `CAUGHT! RUN BACK TO ${bagName(tagging.startBase)}`;
  if (caught && runners.some(r => !r.done && r.from > 0 && r.from === r.to)) {
    return 'TAG UP · TAP A PATH TO RUN OR WAIT TO STAY';
  }
  if (flyRisk && runners.some(r => !r.done && r.startBase > 0 && !r.returning)) {
    const off = runners.find(r => !r.done && r.startBase > 0 && r.to > r.startBase);
    return off && off.from === off.startBase && !off.queued &&
      !runners.some(r => r !== off && !r.done && r.to === off.startBase)
      ? `FLY BALL · TAP ${bagName(off.startBase)} TO GO BACK`
      : 'FLY BALL · WAIT FOR THE CATCH!';
  }
  // With nobody aboard the batter runs to first automatically. An early
  // order for second only matters on a drop, but can still be cancelled.
  if (flyRisk && runners.some(r => !r.done && r.startBase === 0 && r.to === 1)) {
    return next === undefined ? WAIT_FOR_FLY : 'IF IT DROPS · 2ND · TAP 1ST TO STOP';
  }
  if (advice?.risky && next !== undefined) return `${bagName(advice.base)} IS RISKY · TAP ${bagName(next)} TO STOP`;
  if (next !== undefined) return `${bagName(next)} THEN ${bagName(next + 1)}  ·  TAP ${bagName(next)} TO STOP`;
  const auto = runners.find(r => r.autoAdvance && !r.done && !r.returning && !r.tagging && r.from < r.to);
  if (!auto && advice?.risky && advice.base === 2 &&
      runners.some(r => !r.done && r.from === 0 && r.to === 1)) {
    return 'AUTO TO 1ST · NO TAP NEEDED';
  }
  if (!auto && advice) return advice.risky
    ? `${bagName(advice.base)} IS RISKY · TAP PATH TO TRY`
    : `ROOM FOR ${bagName(advice.base)} · TAP PATH TO GO`;
  if (!auto) return 'TAP PATH TO GO  ·  TAP OLD BASE TO HOLD';
  const why = auto.autoAdvance === 'relay' ? 'LONG THROW' : 'DEEP HIT';
  const back = runners.some(r => r !== auto && !r.done && r.to === auto.from)
    ? '' : ` · TAP ${bagName(auto.from)} TO RETURN`;
  return `${why} · AUTO TO ${bagName(auto.to)}${back}`;
}
