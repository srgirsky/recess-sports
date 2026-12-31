// Instructions are derived from what the player can do in the current phase.
// The simulation owns the outcome. These also serve the phone and guest HUD.
import { ERRORS, LIVE, PITCH_TIMING, PLATE_ZONE } from '../../config';
import type { SwingBand } from '../../systems/atbat';
import type { RunnerState } from '../../systems/liveplay';
import type { PlateLoc } from '../../systems/pitchkind';

export function pitchPrompt(seconds: number, lockedCost?: number, zoneScale = 1): string {
  const guide = zoneScale < 1 ? 'SMALL ZONE · TRY THE MIDDLE' : 'PICK A PITCH · TAP A SQUARE';
  const action = lockedCost ? `🔒 NEED ${lockedCost} JUICE · TRY A FREE PITCH` : guide;
  return `${action} · AUTO IN ${Math.max(1, Math.ceil(seconds))}s`;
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
  if (automatic) return 'AUTO PITCH · TAP WHEN THE RINGS MEET';
  if (Math.abs(error) > PITCH_TIMING.PERFECT) {
    return error > 0 ? 'LATE TAP · TRY A BIT SOONER' : 'EARLY TAP · WAIT A LITTLE LONGER';
  }
  if (tired) return 'TIRED ARM · TRY A FRESH PITCHER';
  if (scatterMult > 1) return 'WOBBLY ARM · AIM FOR THE MIDDLE';
  return 'PITCHES CAN DRIFT · AIM FOR THE MIDDLE';
}

// A pitcher's ability, aim or a power-up can change contact quality.
// Grade the player's tap, leaving the result to the live play.
export function swingCue(timed: SwingBand, contact: SwingBand): { grade: SwingBand; label: string } {
  if (contact === 'miss') return { grade: 'miss', label: 'MISS!' };
  if (timed === 'perfect') return { grade: timed, label: 'PERFECT TIMING!' };
  if (timed === 'good') return { grade: timed, label: 'GOOD TIMING!' };
  return { grade: 'weak', label: 'CONTACT!' };
}

export function batPrompt(waiting: boolean, cursor: boolean, wild: boolean): string {
  if (waiting) return '🚶 WINNIE WAITS FOR 4 BALLS → 1ST';
  if (wild) return 'RED RING · LET IT GO';
  return cursor ? 'AIM THE BLUE DOT · TAP WHEN RINGS MEET' : 'TAP WHEN THE RINGS MEET';
}

export function throwPrompt(power: number, errors: boolean): string {
  if (errors && power >= ERRORS.OVERCHARGE_START) return 'TOO MUCH POWER!';
  if (errors && power >= LIVE.THROW_WARNING) return 'RELEASE NOW!';
  return 'LET GO IN THE GREEN';
}

export const bagName = (base: number): string => ['HOME', '1ST', '2ND', '3RD', 'HOME'][base];

type PathRunner = Pick<RunnerState, 'from' | 'to' | 'autoAdvance' | 'done' | 'returning' | 'tagging' | 'startBase' | 'queued'>;

export function pathPrompt(next: number | undefined, runners: readonly PathRunner[] = [], flyRisk = false): string {
  const tagging = runners.find(r => !r.done && r.tagging);
  if (tagging) return `CAUGHT! RUN BACK TO ${bagName(tagging.startBase)}`;
  if (flyRisk && runners.some(r => !r.done && r.startBase > 0 && !r.returning)) {
    const off = runners.find(r => !r.done && r.startBase > 0 && r.to > r.startBase);
    return off && off.from === off.startBase && !off.queued &&
      !runners.some(r => r !== off && !r.done && r.to === off.startBase)
      ? `FLY BALL · TAP ${bagName(off.startBase)} TO GO BACK`
      : 'FLY BALL · WAIT FOR THE CATCH!';
  }
  if (next !== undefined) return `${bagName(next)} THEN ${bagName(next + 1)}  ·  TAP ${bagName(next)} TO STOP`;
  const auto = runners.find(r => r.autoAdvance && !r.done && !r.returning && !r.tagging && r.from < r.to);
  if (!auto) return 'TAP PATH TO GO  ·  TAP OLD BASE TO HOLD';
  const why = auto.autoAdvance === 'relay' ? 'LONG THROW' : 'DEEP HIT';
  const back = runners.some(r => r !== auto && !r.done && r.to === auto.from)
    ? '' : ` · TAP ${bagName(auto.from)} TO RETURN`;
  return `${why} · AUTO TO ${bagName(auto.to)}${back}`;
}
