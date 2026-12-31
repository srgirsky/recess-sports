// Read the same state as the drawing. In particular, no guessed result may
// replace a call: a projection into foul ground only suppresses the run hint.
import { decideAfterHalf, isWalkOff, shouldSkipBottom } from '../../systems/gameflow';
import type { LiveFrame } from '../sim/game';
import { GAME } from '../sim/params';
import { isFair } from '../sim/field';
import { extraBaseRisk, isCatchableFly, type PlayState } from '../sim/play';

export function finalHalf(frame: Pick<LiveFrame, 'inning' | 'half' | 'homeScore' | 'awayScore' | 'outs'>, regulation: number): boolean {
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
  return onBase.length ? '✋ FLY BALL · WAIT FOR THE CATCH' : '';
}

const BAG_NAMES = ['', '1ST', '2ND', '3RD', 'HOME'];
export function extraBaseHint(play: PlayState): string {
  const extra = extraBaseRisk(play);
  if (!extra) return '';
  const bag = BAG_NAMES[extra.base];
  return extra.risky ? `⚠ ${bag} IS RISKY · TAP PATH TO TRY` : `👟 TRY ${bag} · TAP THE PATH`;
}
export function queuedRunHint(to: number): string {
  return `✅ GO TO ${BAG_NAMES[to + 1]} · TAP ${BAG_NAMES[to]} TO STOP`;
}
export function throwHint(to: number): string {
  return `✅ THROW TO ${BAG_NAMES[to]}`;
}

export function fieldRouteHint(route: { base: number; carry: boolean; cutoff: number | null } | null): string {
  if (!route) return '';
  if (route.carry) return `🏃 RUN TO ${BAG_NAMES[route.base]}`;
  if (route.cutoff !== null) return `⚾ RELAY TO ${BAG_NAMES[route.base]}`;
  return '';
}
