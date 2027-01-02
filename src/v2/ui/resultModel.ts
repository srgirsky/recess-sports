// ---------------------------------------------------------------------------
// What the Result screen says, as a PURE model. `ResultScreen.ts` draws it.
//
// Same split as `scoreboardModel.ts`, for the same reason: "did the player win"
// is a rule, and a rule belongs somewhere a test can reach without a browser.
// ---------------------------------------------------------------------------

import type { GameResult } from '../sim/game';
import { computeAwards } from '../../systems/awards';

export type Verdict = 'win' | 'loss' | 'tie';

export interface ResultModel {
  verdict: Verdict;
  /** The player's own line, then the opponent's. Always this order. */
  yourName: string;
  yourRuns: number;
  theirName: string;
  theirRuns: number;
  innings: number;
  walkOff: boolean;
  /** Best bat of the game, as a character id, or null if nobody batted. */
  mvpId: string | null;
  mvpHits?: number;
  /** Most home runs, if anyone hit one. */
  homerId: string | null;
  /** Most strikeouts thrown, if anyone threw one. */
  strikeoutId: string | null;
  homers?: number;
  strikeouts?: number;
  /** Give the local team a place on the board even in a shutout. */
  yourStarId?: string | null;
  yourStarStat?: string;
  uniforms?: Record<string, number | undefined>;
  /**
   * The finished game's per-inning line, away then home per entry — the board
   * BB2026 ends every game on. Unlike the score rows above this is in
   * SCOREBOARD order (away/home), because a line score is a fixture of the
   * sport, not of whoever held the device.
   */
  lineScore: ReadonlyArray<readonly [number, number | null]>;
  awayName: string;
  homeName: string;
  awayRuns: number;
  homeRuns: number;
}

export interface ResultTeams {
  away: string;
  home: string;
  /** Which side the human played. */
  you: 'away' | 'home';
}

/**
 * One finished game in, one result out.
 *
 * ★ THE VERDICT IS THE PLAYER'S, NOT THE SCOREBOARD'S. `GameResult` is symmetric
 * — it knows away and home and has no idea who was holding the device — so the
 * screen's whole job is to re-say it from one side. Getting this backwards does
 * not crash and does not fail a type check; it tells a six-year-old they lost a
 * game they won, which is the single worst bug this screen can have. That is why
 * `you` is required rather than defaulted.
 */
export function resultModel(
  result: GameResult,
  teams: ResultTeams,
  rosterOrder: string[],
  yourIds: readonly string[] = []
): ResultModel {
  const youAreAway = teams.you === 'away';
  const yourRuns = youAreAway ? result.awayScore : result.homeScore;
  const theirRuns = youAreAway ? result.homeScore : result.awayScore;

  // ★ `computeAwards` IS v1's, IMPORTED RATHER THAN REWRITTEN. It is pure, it
  // already breaks ties deterministically by roster order, and it is the
  // definition the sticker album and the season awards use — so a kid who is
  // "MVP" here is MVP by the same arithmetic everywhere else in the product.
  const awards = computeAwards(result.lines, rosterOrder);
  const own = computeAwards(result.lines, [...yourIds]);
  const yourStarId = own.mvp ?? own.strikeoutKing ?? yourIds.find(id => result.lines[id]?.ab) ?? yourIds[0] ?? null;

  const line = yourStarId ? result.lines[yourStarId] : undefined;
  // When the same kid already has the award, the card carries that stat.
  const yourStarStat = !line || yourStarId === awards.mvp ? undefined
    : line.h ? `${line.h} ${line.h === 1 ? 'HIT' : 'HITS'}`
    : line.r ? `${line.r} ${line.r === 1 ? 'RUN' : 'RUNS'}`
    : line.k && yourStarId !== awards.strikeoutKing ? `${line.k} ${line.k === 1 ? 'STRIKEOUT' : 'STRIKEOUTS'}`
    : undefined;

  return {
    verdict: yourRuns > theirRuns ? 'win' : yourRuns < theirRuns ? 'loss' : 'tie',
    yourName: youAreAway ? teams.away : teams.home,
    yourRuns,
    theirName: youAreAway ? teams.home : teams.away,
    theirRuns,
    innings: result.innings,
    walkOff: result.walkOff,
    yourStarId,
    yourStarStat,
    mvpId: awards.mvp,
    mvpHits: awards.mvp ? result.lines[awards.mvp].h : 0,
    homerId: awards.homerKing,
    strikeoutId: awards.strikeoutKing,
    homers: awards.homerKing ? result.lines[awards.homerKing].hr : 0,
    strikeouts: awards.strikeoutKing ? result.lines[awards.strikeoutKing].k : 0,
    lineScore: result.lineScore,
    awayName: teams.away,
    homeName: teams.home,
    awayRuns: result.awayScore,
    homeRuns: result.homeScore,
  };
}

/** The headline, in the fewest words a new reader can manage. */
export function verdictLine({ verdict, theirName }: Pick<ResultModel, 'verdict' | 'theirName'>): string {
  if (verdict === 'loss') return `${theirName.toUpperCase()} WON!`;
  return verdict === 'win' ? 'YOU WIN!' : 'ALL TIED!';
}

/** Who won a pass-and-play game. Player 1 is the away side (bats first). */
export function versusHeadline(away: number, home: number): string {
  if (away === home) return 'TIE GAME!';
  return away > home ? '🏆 PLAYER 1 WINS!' : '🏆 PLAYER 2 WINS!';
}
