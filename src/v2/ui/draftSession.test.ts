// ---------------------------------------------------------------------------
// ★ THE ONE INVARIANT THE WHOLE PROJECT RESTS ON: only a person's pick votes.
//
// `picklog.ts`: "AI picks are intentionally NOT counted — we only want human
// preference." A CPU pick that gets tallied does not look like anything. There
// is no crash, no wrong number on screen, no red test — it just quietly poisons
// the one dataset the game exists to gather, and nobody finds out until someone
// asks which characters to make toys of.
//
// That is why the recorder is injected rather than called directly: this asserts
// the exact set of ids that were voted for, instead of trusting that the right
// branch happened to call the right function.
// ---------------------------------------------------------------------------

import { describe, expect, it, vi } from 'vitest';
import * as picklog from '../../systems/picklog';
import { CUSTOM_PLAYER_ID, ROSTER } from '../../data/characters';
import { makeRng } from '../sim/rng';
import {
  completeDraft,
  autoPickSpotlight,
  isDraftComplete,
  pickByCpu,
  pickByFriend,
  pickByHuman,
  startDraft,
  startNetDraft,
} from './draftSession';

const ALL = ROSTER.map((c) => c.id);

/** Play a whole draft, recording every vote. Returns the votes and the teams. */
function runDraft(seed: string, choose: (pool: string[]) => string) {
  const votes: string[] = [];
  const rng = makeRng(seed);
  let state = startDraft(ALL);
  let guard = 0;
  while (!isDraftComplete(state) && guard++ < 200) {
    if (state.turn === 'player') {
      state = pickByHuman(state, choose(state.pool), (id) => votes.push(id));
    } else {
      state = pickByCpu(state, rng).state;
    }
  }
  return { votes, state };
}

describe('★ only a person’s pick votes', () => {
  it('fills either turn without voting, preserves deliberate picks, and is idempotent', () => {
    const record = vi.spyOn(picklog, 'recordPick').mockImplementation(() => {});
    try {
      for (const captain of [undefined, CUSTOM_PLAYER_ID]) {
        for (const afterHuman of [false, true]) {
          const rng = makeRng('autofill');
          let state = startDraft(ALL, captain ? { player: captain, rng } : undefined);
          if (afterHuman) state = pickByHuman(state, state.pool[state.pool.length - 1]);
          const before = JSON.stringify(state);
          const votes = record.mock.calls.length;
          const done = completeDraft(state, rng);
          expect(isDraftComplete(done)).toBe(true);
          expect(done.playerTeam).toHaveLength(9);
          expect(done.aiTeam).toHaveLength(9);
          expect(new Set([...done.playerTeam, ...done.aiTeam]).size).toBe(18);
          expect(done.playerTeam.slice(0, state.playerTeam.length)).toEqual(state.playerTeam);
          expect(done.aiTeam.slice(0, state.aiTeam.length)).toEqual(state.aiTeam);
          expect(record).toHaveBeenCalledTimes(votes);
          expect(JSON.stringify(state)).toBe(before);
          expect(completeDraft(done, rng)).toBe(done);
        }
      }
    } finally {
      record.mockRestore();
    }
  });
  it('★ records every human pick and not one CPU pick', () => {
    const { votes, state } = runDraft('a', (pool) => pool[0]);

    expect(isDraftComplete(state), 'the draft did not finish').toBe(true);
    expect(votes).toEqual(state.playerTeam);
    // The teams are the same size, so a recorder that counted everything would
    // have exactly twice as many entries — assert the CPU's are absent by
    // IDENTITY, not by count, or a swapped pair would pass.
    for (const id of state.aiTeam) {
      expect(votes, `${id} was drafted by the CPU and got a vote`).not.toContain(id);
    }
    expect(votes).toHaveLength(9);
  });

  it('★ votes for the kid that was actually taken, in order', () => {
    // A recorder wired to the wrong id — the previous pick, the CPU's last one,
    // the first of the pool — produces a plausible-looking tally that is wrong
    // about every character. Pick deliberately from the END of the pool so an
    // off-by-one or a "first available" bug cannot coincide with the answer.
    const { votes, state } = runDraft('b', (pool) => pool[pool.length - 1]);
    expect(votes).toEqual(state.playerTeam);
  });

  it('does not vote for a pick the draft refuses', () => {
    const votes: string[] = [];
    const state = startDraft(ALL);
    const after = pickByHuman(state, 'not-a-real-kid', (id) => votes.push(id));
    expect(votes, 'a rejected pick still voted').toEqual([]);
    expect(after).toBe(state);
  });

  it('does not vote out of turn', () => {
    // The screen should not offer a pick on the CPU's turn, but "should not"
    // is not a guarantee — a double tap arrives before the CPU has answered.
    const votes: string[] = [];
    let state = startDraft(ALL);
    state = pickByHuman(state, ALL[0], (id) => votes.push(id));
    expect(state.turn).toBe('ai');
    const after = pickByHuman(state, ALL[1], (id) => votes.push(id));
    expect(votes, 'a tap during the CPU turn voted').toEqual([ALL[0]]);
    expect(after).toBe(state);
  });
});

describe('the CPU', () => {
  it('names the kid it took, so the board can show them leaving', () => {
    const rng = makeRng('c');
    let state = startDraft(ALL);
    state = pickByHuman(state, ALL[3], () => {});
    const { state: next, id } = pickByCpu(state, rng);
    expect(id).not.toBeNull();
    expect(next.aiTeam).toContain(id!);
    expect(next.pool).not.toContain(id!);
  });

  it('declines to pick on the human’s turn', () => {
    const state = startDraft(ALL);
    const { state: same, id } = pickByCpu(state, () => 0.5);
    expect(id).toBeNull();
    expect(same).toBe(state);
  });

  it('leaves nine and nine from one pool, with nobody drafted twice', () => {
    const { state } = runDraft('d', (pool) => pool[0]);
    const both = [...state.playerTeam, ...state.aiTeam];
    expect(both).toHaveLength(18);
    expect(new Set(both).size, 'a kid was drafted by both teams').toBe(18);
    for (const id of both) expect(state.pool).not.toContain(id);
  });
});

describe('a custom captain', () => {
  it('starts one captain on each side and records only eight authored picks', () => {
    const votes: string[] = [];
    const rng = makeRng('captains');
    let state = startDraft(ALL, { player: CUSTOM_PLAYER_ID, rng });
    expect(state.playerTeam).toEqual([CUSTOM_PLAYER_ID]);
    expect(state.aiTeam).toHaveLength(1);
    expect(state.pool).not.toContain(state.aiTeam[0]);
    expect(state.pool).not.toContain(CUSTOM_PLAYER_ID);

    let guard = 0;
    while (!isDraftComplete(state) && guard++ < 200) {
      state = state.turn === 'player'
        ? pickByHuman(state, state.pool[0], (id) => votes.push(id))
        : pickByCpu(state, rng).state;
    }
    expect(isDraftComplete(state)).toBe(true);
    expect(state.playerTeam).toHaveLength(9);
    expect(state.aiTeam).toHaveLength(9);
    expect(votes).toEqual(state.playerTeam.slice(1));
    expect(votes).toHaveLength(8);
  });
});

describe('★ an online draft: two devices, one board, and each child votes once', () => {
  /** Two devices drafting against each other, each recording its own votes. */
  function netDraft() {
    const votes = { host: [] as string[], guest: [] as string[] };
    let host = startNetDraft(ALL, true);
    let guest = startNetDraft(ALL, false);
    let guard = 0;
    while (!(isDraftComplete(host) && isDraftComplete(guest)) && guard++ < 200) {
      if (host.turn === 'player') {
        const id = host.pool[0];
        host = pickByHuman(host, id, (v) => votes.host.push(v));
        guest = pickByFriend(guest, id);
      } else {
        const id = guest.pool[guest.pool.length - 1];
        guest = pickByHuman(guest, id, (v) => votes.guest.push(v));
        host = pickByFriend(host, id);
      }
    }
    return { host, guest, votes };
  }

  it('the host opens; the guest’s board opens on the friend’s turn', () => {
    expect(startNetDraft(ALL, true).turn).toBe('player');
    expect(startNetDraft(ALL, false).turn).toBe('ai');
  });

  it('both devices finish holding the SAME two teams, mirrored', () => {
    const { host, guest } = netDraft();
    expect(isDraftComplete(host)).toBe(true);
    expect(isDraftComplete(guest)).toBe(true);
    // Each device calls its own nine `playerTeam`.
    expect(guest.aiTeam).toEqual(host.playerTeam);
    expect(guest.playerTeam).toEqual(host.aiTeam);
    expect(guest.pool).toEqual(host.pool);
    expect(new Set([...host.playerTeam, ...host.aiTeam]).size).toBe(18);
  });

  it('★ each device votes for its own nine and nobody else’s', () => {
    const { host, guest, votes } = netDraft();
    expect(votes.host).toEqual(host.playerTeam);
    expect(votes.guest).toEqual(guest.playerTeam);
    // Eighteen picks, eighteen votes, none counted on both devices.
    expect(votes.host.filter((id) => votes.guest.includes(id))).toEqual([]);
  });

  it('a friend’s pick out of turn, or for a kid already taken, changes nothing', () => {
    const state = startNetDraft(ALL, true);
    expect(pickByFriend(state, state.pool[0])).toBe(state); // it is OUR turn
    const waiting = startNetDraft(ALL, false);
    expect(pickByFriend(waiting, 'not-a-kid')).toBe(waiting);
    const taken = pickByFriend(waiting, waiting.pool[0]);
    expect(pickByFriend({ ...taken, turn: 'ai' }, waiting.pool[0])).toEqual({ ...taken, turn: 'ai' });
  });
});


describe('introducing an auto-drafted walk-only batter', () => {
  const waits = ROSTER.find(c => c.quirk === 'never_swings')!.id;
  const others = ALL.filter(id => id !== waits);
  const team = Object.freeze([others[0], waits, others[1]]);
  it('leaves waiting for a walk to an explicit choice and respects that choice', () => {
    for (const roll of [0, .5, .99]) {
      const draft = startDraft(ALL);
      expect(completeDraft(draft, () => roll).playerTeam).not.toContain(waits);
      const chosen = pickByHuman(draft, waits, () => {});
      expect(completeDraft(chosen, () => roll).playerTeam).toContain(waits);
    }
  });

  it('shows the exception even when it was not the last pick', () => {
    expect(autoPickSpotlight(team, 1, id => id === waits)).toBe(waits);
  });

  it('keeps the usual final card after a manual pick or with stories off', () => {
    expect(autoPickSpotlight(team, 2, id => id === waits)).toBe(others[1]);
    expect(autoPickSpotlight(team, 1, () => false)).toBe(others[1]);
  });
});
