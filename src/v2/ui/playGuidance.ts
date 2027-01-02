// Read the same state as the drawing. In particular, no guessed result may
// replace a call: a projection into foul ground only suppresses the run hint.
import { decideAfterHalf, isWalkOff, shouldSkipBottom } from '../../systems/gameflow';
import type { LiveFrame } from '../sim/game';
import { GAME } from '../sim/params';
import { isFair } from '../sim/field';
import { extraBaseRisk, isCatchableFly, type PlayState } from '../sim/play';

type HalfScore = Pick<LiveFrame, 'inning' | 'half' | 'homeScore' | 'awayScore' | 'outs'>;

export function inningBreakCaption(frame: HalfScore, regulation: number): string {
  const { inning, half, awayScore, homeScore } = frame;
  const next = decideAfterHalf(inning, half, regulation, awayScore, homeScore, GAME.MAX_EXTRA_INNINGS);
  if (frame.outs >= 3 && !next.done && next.extra) return 'TIED! EXTRA INNING';
  return `END OF ${half === 'top' ? 'TOP' : 'BOTTOM'} ${inning}`;
}

export function finalHalf(frame: HalfScore, regulation: number): boolean {
  if (frame.outs < 3) return false;
  const { inning, half, homeScore, awayScore } = frame;
  return half === 'top' ? shouldSkipBottom(inning, regulation, homeScore, awayScore)
    : decideAfterHalf(inning, half, regulation, awayScore, homeScore, GAME.MAX_EXTRA_INNINGS).done;
}

export function gameDecided(frame: LiveFrame, regulation: number): boolean {
  return frame.phase === 'between' && (finalHalf(frame, regulation) ||
    isWalkOff(frame.inning, regulation, frame.half, frame.homeScore, frame.awayScore));
}

export function showRunningTargets(play: PlayState): boolean {
  if (play.foul || play.homeRun || play.phase === 'done') return false;
  return play.landedAtSec !== null || !play.trace.landing || isFair(play.trace.landing);
}

export function flyRunHint(play: PlayState): string {
  if (play.outsBefore >= 2 || play.flyCaught || !isCatchableFly(play)) return '';
  const onBase = play.runners.filter(r => r.startBase > 0 && !r.done);
  if (onBase.some(r => r.to > r.startBase)) return '⚠ FLY BALL · CATCH MEANS GO BACK';
  return '✋ FLY BALL · WAIT FOR IT TO LAND';
}

const BAG_NAMES = ['', '1ST', '2ND', '3RD', 'HOME'];
export function actualThrow(name: string, actual: number): string {
  const bag = actual === 4 ? 'HOME' : 'TO ' + BAG_NAMES[actual];
  return `${name.toUpperCase()} THREW ${bag}`;
}
export function wrongBaseHint(name: string, actual: number): string {
  return '🤷 WRONG BASE · ' + actualThrow(name, actual);
}
export function stealTarget(bases: LiveFrame['bases']): 0 | 2 | 3 {
  return bases[1] && !bases[2] ? 3 : bases[0] && !bases[1] ? 2 : 0;
}
export function stealHint(bases: LiveFrame['bases']): string {
  const to = stealTarget(bases);
  return to ? `💨 STEAL ${BAG_NAMES[to]} · HIT? STEAL OFF` : '';
}
export function extraBaseHint(play: PlayState): string {
  const extra = extraBaseRisk(play);
  if (!extra) return '';
  const bag = BAG_NAMES[extra.base];
  return extra.risky ? `⚠ ${bag} IS RISKY · TAP PATH TO TRY` : `👟 TRY ${bag} · TAP THE PATH`;
}
export function queuedRunHint(to: number): string {
  return `✅ GO TO ${BAG_NAMES[to + 1]} · TAP ${BAG_NAMES[to]} TO STOP`;
}
export function throwHint(to: number, early = false): string {
  return early ? `✅ AIM FOR ${BAG_NAMES[to]} ON PICKUP` : `✅ THROW TO ${BAG_NAMES[to]}`;
}

/** Choosing a bag can mean carrying the ball until someone is in range.
 * A runner who gets there first ends the order and hands the next play to the team. */
export function fieldRouteHint(
  route: { base: number; carry: boolean; cutoff: number | null; outOfRange?: boolean } | null,
  chosen?: number, safe?: number
): string {
  if (!route) return '';
  const bag = BAG_NAMES[route.base];
  const auto = safe ? `${BAG_NAMES[safe]} SAFE · AUTO` : 'AUTO';
  const prefix = chosen ? '✅' : auto;
  if (route.carry) {
    if (route.outOfRange) return chosen ? `✅ ${bag} · TOO FAR · RUN IT IN` : `${auto} · RUN IN FOR ${bag}`;
    return `${prefix} RUN TO ${bag} WITH BALL`;
  }
  if (route.cutoff !== null) return `${prefix} RELAY TO ${bag}`;
  return !chosen && safe ? `${auto} · TAP A BASE` : '';
}
