// The league ladder is shared by both menus. Only NEXT WEEK advances it.
// A title belongs to the completed week until then, so reloading Awards or
// switching between games cannot promote a team twice.
import { getCharacter, ROSTER } from '../data/characters';
import { finalOpponent, finalPending, standings, teamStrength, YOU } from './league';
import { sitsOnFriday } from './quirks';
import { isWeekOver, newSeason, teamForDay, type SeasonState } from './season';
import { TEAM_LOGOS } from './team';

const TIERS = ['PLAYGROUND', 'CITY', 'ALL-STAR'] as const;
const ids = ROSTER.map((kid) => kid.id);
const bench = [...ROSTER].sort((a, b) => a.stats.pitching - b.stats.pitching).map((kid) => kid.id);
const sits = (id: string) => sitsOnFriday(getCharacter(id));

/** Both games field the same kids, including Friday's bench replacements. */
export function leagueMatchup(s: SeasonState) {
  const final = isWeekOver(s);
  const opponent = final ? (s.final ? null : finalOpponent(s)) : s.gameIndex;
  if (opponent === null) return null;
  const rival = s.rivalTeams[opponent];
  const away = teamForDay(s.playerTeam, rival, s.gameIndex, bench, sits).team;
  const home = teamForDay(rival, away, s.gameIndex, bench, sits).team;
  return { opponent, final, away, home };
}

export function leagueProgress(s: SeasonState) {
  const { week, tier, titles } = s.career ?? { week: 1, tier: 0, titles: 0 };
  const complete = isWeekOver(s) && !finalPending(s);
  const champion = s.final?.result === 'W' || s.final?.result === 'T';
  const table = standings(s);
  const last = table[table.length - 1].team === YOU;
  const nextTier = !complete ? tier
    : champion && tier < 2 ? tier + 1
    : last && tier > 0 ? tier - 1 : tier;
  const nextTitles = titles + Number(champion);
  const status = !complete
    ? ['WIN THE FINAL TO MOVE UP', 'WIN THE FINAL TO MOVE UP · LAST MOVES DOWN', 'DEFEND THE TOP · LAST MOVES DOWN'][tier]
    : nextTier > tier ? '⬆ UP TO ' + TIERS[nextTier]
    : nextTier < tier ? '⬇ BACK TO ' + TIERS[nextTier]
    : champion ? '🏆 ALL-STAR CHAMPIONS' : 'STAY IN ' + TIERS[tier];
  return {
    complete, status, table,
    label: `${TIERS[tier]} LEAGUE  ·  WEEK ${week}  ·  🏆 ${nextTitles}`,
    next: { week: week + 1, tier: nextTier as 0 | 1 | 2, titles: nextTitles },
  };
}

export function nextWeek(s: SeasonState, rng: () => number): SeasonState {
  const { complete, next } = leagueProgress(s);
  if (!complete) return s;
  const fresh = newSeason(s.playerTeam, s.identity, ids, rng);
  fresh.career = next;
  if (next.tier > 0) {
    // Higher leagues get a wider pool to choose their nine from. Use the
    // same ratings as the league table, keeping the kids' real stats intact.
    fresh.rivalTeams = fresh.rivalTeams.map((team) => {
      const reserves = ids.filter((id) => !team.includes(id) && !s.playerTeam.includes(id));
      const pool = [...team];
      for (let i = 0; i < next.tier * 3 && reserves.length; i++) {
        pool.push(...reserves.splice(Math.floor(rng() * reserves.length), 1));
      }
      return pool.sort((a, b) => teamStrength([b]) - teamStrength([a])).slice(0, team.length);
    });
    fresh.rivals = fresh.rivals.map(({ color, logo }) => ({
      color, logo: (logo + next.tier) % TEAM_LOGOS.length,
    }));
  }
  return fresh;
}
