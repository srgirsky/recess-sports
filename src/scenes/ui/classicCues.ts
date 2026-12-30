// Instructions are derived from what the player can do in the current phase.
// The simulation owns the outcome. These also serve the phone and guest HUD.
import { ERRORS, LIVE } from '../../config';

export function pitchPrompt(seconds: number, lockedCost?: number): string {
  const action = lockedCost ? `🔒 NEED ${lockedCost} JUICE · TRY A FREE PITCH` : 'PICK A PITCH · TAP A SQUARE';
  return `${action}   ${Math.max(1, Math.ceil(seconds))}s`;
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
