// Instructions are derived from what the player can do in the current phase.
// The simulation owns the outcome. These also serve the phone and guest HUD.
import { ERRORS, LIVE, PLATE_ZONE } from '../../config';
import type { PlateLoc } from '../../systems/pitchkind';

export function pitchPrompt(seconds: number, lockedCost?: number, zoneScale = 1): string {
  const guide = zoneScale < 1 ? 'SMALL ZONE · TRY THE MIDDLE' : 'PICK A PITCH · TAP A SQUARE';
  const action = lockedCost ? `🔒 NEED ${lockedCost} JUICE · TRY A FREE PITCH` : guide;
  return `${action}   ${Math.max(1, Math.ceil(seconds))}s`;
}

// Describe the actual crossing. A pitch can drift even if the player
// already tapped the middle, so telling them to tap it again is unhelpful.
export function missedPitch(actual: PlateLoc, scale: number): string {
  const dx = Math.abs(actual.x) - PLATE_ZONE.W * scale / 2;
  const dy = Math.abs(actual.y) - PLATE_ZONE.H * scale / 2;
  if (dx > dy) return actual.x < 0 ? 'Ball! Too far left.' : 'Ball! Too far right.';
  return actual.y < 0 ? 'Ball! Too high.' : 'Ball! Too low.';
}

export function batPrompt(waiting: boolean, cursor: boolean, wild: boolean): string {
  if (waiting) return '🚶 WINNIE WAITS FOR 4 BALLS → 1ST';
  if (wild) return 'RED RING · LET IT GO';
  return cursor ? 'AIM THE DOT · TAP WHEN RINGS MEET' : 'TAP WHEN THE RINGS MEET';
}

export function throwPrompt(power: number, errors: boolean): string {
  if (errors && power >= ERRORS.OVERCHARGE_START) return 'TOO MUCH POWER!';
  if (errors && power >= LIVE.THROW_WARNING) return 'RELEASE NOW!';
  return 'LET GO IN THE GREEN';
}

export const bagName = (base: number): string => ['HOME', '1ST', '2ND', '3RD', 'HOME'][base];

export function pathPrompt(next: number | undefined): string {
  return next === undefined
    ? 'TAP PATH TO GO  ·  TAP OLD BASE TO HOLD'
    : `GOING TO ${bagName(next + 1)}  ·  TAP ${bagName(next)} TO STOP`;
}
