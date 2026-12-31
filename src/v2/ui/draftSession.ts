// ---------------------------------------------------------------------------
// The draft, as rules. `DraftScreen.ts` is the thing you tap.
//
// ★ THIS IS THE PRODUCT, NOT A MENU. The root brief's first paragraph: the game
// is a "voting machine" — every draft pick is tallied, and pick rates reveal
// which kids should become toys and shows. A v2 that plays beautifully and logs
// nothing has shipped the demo and left the product behind.
//
// ★ AND THE ONE RULE IS WHICH PICKS COUNT. `picklog.ts` says it plainly: "AI
// picks are intentionally NOT counted — we only want human preference." v1 also
// excludes its ⚡ AUTO fast-forward for the same reason, and both of those are
// invisible failures: a CPU pick that got tallied does not look like anything,
// it just quietly poisons the dataset the whole project exists to gather. So the
// recorder is INJECTED here, which is what lets a test assert exactly which ids
// were voted for rather than trusting that the right branch called the right
// function.
//
// The draft state itself is v1's `systems/draft.ts`, imported and not
// reimplemented: it is pure, it is unit-tested, and `chooseBestPick` is the same
// greedy value the CPU has always used — so leaving a stud on the board costs
// you exactly what it costs in v1.
// ---------------------------------------------------------------------------

import {
  applyPick,
  chooseBestPick,
  createDraft,
  isDraftComplete,
  type DraftState,
} from '../../systems/draft';
import { recordPick } from '../../systems/picklog';
import { neverSwings } from '../sim/quirks';
import { CUSTOM_PLAYER_ID } from '../../data/characters';

export type { DraftState };
export { isDraftComplete };

/** Records a vote. Injected so a test can see exactly what was counted. */
export type VoteRecorder = (characterId: string) => void;

/** A custom captain starts on each bench; only the authored eight are votes. */
export interface DraftCaptains {
  player: string;
  rng: () => number;
}

export function startDraft(allIds: string[], captains?: DraftCaptains): DraftState {
  const fresh = createDraft(allIds);
  if (!captains) return fresh;
  // Give the CPU a real roster captain too, so both sides still draft eight
  // turns and finish together. The custom id never enters `pool`, therefore it
  // cannot be voted for or taken by the CPU.
  const cpuTurn: DraftState = { ...fresh, turn: 'ai' };
  const cpuCaptain = chooseBestPick(cpuTurn, captains.rng);
  const afterCpu = applyPick(cpuTurn, cpuCaptain);
  return { ...afterCpu, playerTeam: [captains.player] };
}

/**
 * An online draft: the same alternating draft, with a friend where the CPU
 * was. The HOST picks first; on the guest's device the board therefore opens
 * on the other side's turn. Each device sees ITSELF as `player`, so "your
 * bench" is the same code path on both — and only its own picks vote.
 */
export function startNetDraft(allIds: string[], first: boolean): DraftState {
  const fresh = createDraft(allIds);
  return first ? fresh : { ...fresh, turn: 'ai' };
}

/**
 * A pick the FRIEND made, on their own device. It does NOT vote here: their
 * device recorded it, and counting it twice would double one child's say.
 */
export function pickByFriend(state: DraftState, id: string): DraftState {
  if (state.turn !== 'ai' || !state.pool.includes(id)) return state;
  return applyPick(state, id);
}

/**
 * A pick the PERSON made. This is the one that votes.
 *
 * The vote is recorded even though `applyPick` may refuse the id (it returns
 * the state unchanged for a kid not in the pool) — so the guard is here, before
 * either happens, and a rejected pick votes for nothing.
 */
export function pickByHuman(
  state: DraftState,
  id: string,
  record: VoteRecorder = recordPick
): DraftState {
  if (state.turn !== 'player' || !state.pool.includes(id)) return state;
  record(id);
  return applyPick(state, id);
}

/**
 * A pick the CPU made. This one does NOT vote, and that is the whole point.
 *
 * Returns the id as well as the state so the screen can show WHICH kid was
 * taken — a draft where the other team's picks just silently vanish from the
 * board reads as kids disappearing.
 */
export function pickByCpu(
  state: DraftState,
  rng: () => number
): { state: DraftState; id: string | null } {
  if (state.turn !== 'ai' || state.pool.length === 0) return { state, id: null };
  const id = chooseBestPick(state, rng);
  return { state: applyPick(state, id), id };
}

/** Fill only the vacant slots. These are recommendations, never preference
 * votes; use the shared draft rules directly rather than pickByHuman. */
export function completeDraft(state: DraftState, rng: () => number): DraftState {
  let next = state;
  while (!isDraftComplete(next) && next.pool.length > 0) {
    // The shared roster evaluator knows only authored kids. A custom captain
    // keeps its actual slot, but is not a roster lookup or a vote; recommend
    // a complete supporting team from the authored pool.
    const candidates = { ...next, playerTeam: next.playerTeam.filter(id => id !== CUSTOM_PLAYER_ID) };
    const picked = applyPick(next, chooseBestPick(candidates, rng, next.turn === 'player' ? neverSwings : undefined));
    if (picked === next) break;
    next = picked;
  }
  return next;
}


/** Usually show the final pick. Introduce a walk-only batter the player
 * didn't inspect first, without changing the picks or the batting order. */
export function autoPickSpotlight(
  team: readonly string[], picked: number, waitsForWalk: (id: string) => boolean
): string | null {
  return team.slice(picked).find(waitsForWalk) ?? team[team.length - 1] ?? null;
}
