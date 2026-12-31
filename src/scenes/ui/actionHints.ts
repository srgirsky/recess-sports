import type { PitchKind } from '../../config';
import type { SwingType } from '../../systems/atbat';

// Keep the quick read on the button itself. No hover or extra tap needed.
export const SWING_HINT: Record<SwingType, string> = {
  safe: 'More time',
  normal: 'Regular hit',
  big: 'Hit farther',
  grounder: 'Roll it',
  bunt: 'Soft tap',
  crazyBunt: 'Down the line',
};

export const PITCH_HINT: Record<PitchKind, string> = {
  fastball: 'Flies fast',
  changeup: 'Slows down',
  curve: 'Bends left',
  screwball: 'Bends right',
  crazy: 'Wiggles',
  fireball: 'Extra fast',
  freezeball: 'Stops midair',
};

export const BOOST_LABEL = {
  powerSwing: ['💥 POWER · Hit harder', '✓ POWER ON'],
  turboLegs: ['💨 TURBO · Run faster', '✓ TURBO ON'],
  rallyCap: ['🧢 RALLY · More time', '✓ RALLY ON'],
  goldenGlove: ['🧤 GLOVE · Reach farther', '✓ GLOVE ON · Extra reach'],
} as const;
