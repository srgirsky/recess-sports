// ---------------------------------------------------------------------------
// The matchup plate's numbers — pure, fed by `pa` events, owns no DOM.
//
// Name the stats for beginning readers. A walk leaves the batter without an
// official try, even when this is their second visit to the plate.
// Deliberately a fold over events rather than a read of `GameResult`: the
// result does not exist until the game ends, and the plate is for DURING.
// ---------------------------------------------------------------------------

import type { SimEvent } from '../sim/game';

export interface MatchupLines {
  /** "UP TO BAT" until the kid has one, then "1 HIT IN 2 TRIES". */
  batter: string;
  /** "0 STRIKEOUTS · 0 WALKS" — the pitcher's day so far. */
  pitcher: string;
}

export class MatchupTally {
  private readonly atBats = new Map<string, number>();
  private readonly hits = new Map<string, number>();
  private readonly ks = new Map<string, number>();
  private readonly walks = new Map<string, number>();

  /** Feed every sim event; everything but `pa` is ignored. */
  onEvent(e: SimEvent): void {
    if (e.t !== 'pa') return;
    const bump = (m: Map<string, number>, id: string): void => {
      m.set(id, (m.get(id) ?? 0) + 1);
    };
    // A walk is not an official at-bat — same rule the stats stream keeps.
    if (e.result !== 'walk') bump(this.atBats, e.batterId);
    if (e.result === 'hit') bump(this.hits, e.batterId);
    if (e.result === 'k') bump(this.ks, e.pitcherId);
    if (e.result === 'walk') bump(this.walks, e.pitcherId);
  }

  /** A rematch starts a new day. */
  reset(): void {
    this.atBats.clear();
    this.hits.clear();
    this.ks.clear();
    this.walks.clear();
  }

  lines(batterId: string, pitcherId: string): MatchupLines {
    const ab = this.atBats.get(batterId) ?? 0;
    const hits = this.hits.get(batterId) ?? 0;
    const ks = this.ks.get(pitcherId) ?? 0;
    const walks = this.walks.get(pitcherId) ?? 0;
    return {
      batter: ab === 0 ? 'UP TO BAT' : `${hits} ${hits === 1 ? 'HIT' : 'HITS'} IN ${ab} ${ab === 1 ? 'TRY' : 'TRIES'}`,
      pitcher: `${ks} ${ks === 1 ? 'STRIKEOUT' : 'STRIKEOUTS'} · ${walks} ${walks === 1 ? 'WALK' : 'WALKS'}`,
    };
  }
}
