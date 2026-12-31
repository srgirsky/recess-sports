// ---------------------------------------------------------------------------
// What replaced the v1 bundle-hash invariant.
//
// ★ AGENTS.md SAID "a v2 change that alters `dist/assets/main-*.js` is a bug"
// from the day v2 started, and PR 13 retired it. The play view is the first v2
// code to import the sim, which value-imports the pure `systems/inning`, so for
// the first time both entry points needed the same v1 module and Rollup hoisted
// it into a shared chunk — v1's bundle moved without a line of v1 changing.
// Three fixes were measured and none preserves the hash; building v1 ALONE
// produces a different hash and 18kB more, which proves the hash was a property
// of the combined build rather than a fingerprint of v1's source.
// `render.v1BundleInvariant` has the arithmetic.
//
// The guarantee is carried by `purity.lint.test.js` § "v1 has no path to v2"
// (v1's module graph cannot reach v2) and by the empty v1 source diff. What
// those two do NOT catch is accidental bloat, which the hash incidentally did —
// so that is what this file keeps.
//
// It runs only when `dist/` exists, so `npm test` does not require a build.
// ---------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const assets = join(repo, 'dist', 'assets');

/**
 * Measured at PR 13, kB. The band is +-2%: bloat is the thing worth catching.
 *
 * V1 held its pin until the 1948 entry below; every raise before it is v2's.
 *
 * ⚠️ THE NUMBERS CHANGED MEANING at PR 21: they are now what an ENTRY LOADS
 * (its chunk plus its preloads), not the size of one file. See `entryKb`.
 *
 * V2 RAISES, each a reviewed act with what earned it:
 *   782 -> 799   PR 20, the app shell. `App`, `Router`, the title and result
 *                screens, the DOM helpers and the pure `resultModel` -- plus
 *                v1's `systems/awards`, which the result screen IMPORTS rather
 *                than reimplementing so a kid who is MVP here is MVP by the
 *                same arithmetic as in the sticker album. 17kB for the whole
 *                front end of the game, and it is the last thing standing
 *                between v2 and being playable end to end.
 *   799 -> 887   PR 21, the draft. 30 kid cards drawn by v1's own
 *                `art/CharacterArt.ts` -- 62kB of SVG builder, IMPORTED rather
 *                than a second set of thirty portraits commissioned or copied.
 *                v1 already paid for it, so the shared chunk it moves into is
 *                loaded by both entries and v1's own payload is unchanged
 *                (1908.4 -> 1908.7kB).
 *   887 -> 971   The parity-finish branch: the live 30-kid park, play callouts,
 *                batting-order strategy, clubhouse/season flow, Recess Week,
 *                and eleven distinct venues with their scenery plans.
 *   971 -> 977   The complete production roster: richer proxy geometry, the
 *                roster review modes, face-atlas state, and the compatible
 *                vertex-palette merge path. The 30 GLBs live in `public/` and
 *                are not counted in this JavaScript figure.
 *   977 -> 982   Character performance: 30 explicit acting profiles, coordinated
 *                body/face direction, quiet presence, and eight directed
 *                reaction contracts. Authored keys stay in the public GLB.
 *   982 -> 983   Draft identity: race-safe personal-colour model swaps keep the
 *                undrafted cast from reading as two synchronized teams.
 *   983 -> 1005  Bespoke performance delivery: per-kid partial clip loading,
 *                manifest discovery and source-labelled animation review.
 *   1005 -> 1032 Found stale, not raised on purpose: the play-end hold and
 *                home-run trot (#223, #224) and Acting Batches 2-8 (#225-#228,
 *                ~1,500 lines of per-kid procedural clips) each landed without
 *                a built `dist/`, which is the only time this file runs. main
 *                measured 1032kB the day the playtest instrument was built.
 *   1032 -> 1037 The playtest instrument: `sim/features.ts`, the session fold
 *                and log (`ui/sessionModel.ts`, `ui/sessionLog.ts`), the
 *                `⬇ LOG` button and the listener lists in `GameView`. 5kB
 *                for the thing every held feature is judged by.
 *   Instant replay adds about 6kB for snapshot/seek and view-side playback
 *   (`render/replayCues.ts`, bridge, director and `GameView`).
 *   1069 -> 1091 Found stale again: #261-#269 (catcher squat, live presence,
 *                skipped batting order, held verdicts, chain-link backstop,
 *                draft framing, inning board, title stands, audio gains)
 *                landed without a built `dist/`; 4ed5ca0 measured 1088.9kB.
 *                The batting-margin work on top (#270-#272: the diagonal
 *                give, wrist pronation share, the visible finish, the
 *                chest-frame lead elbow and the squared, scheduled bunt)
 *                adds 1.8kB, and was what crossed the band. v1 unchanged.
 *   1091 -> 1130 Online play, and stale once more. main measured 1103.8kB the
 *                day this was built (0c43d555: the steal, the pickoff and the
 *                presence work since the last pin, inside the band and so
 *                unrecorded). v2's two-device mode is the other 26.5kB:
 *                `src/v2/net/` (the frame diff, `RemoteGame`, the seat, the
 *                input guard, `OnlineMatch`), the lobby and notice screens,
 *                the friend's half of the draft, and `net/protocol.ts`, which
 *                v2 now imports and Rollup therefore moved into the shared
 *                chunk. peerjs itself is NOT in this number and must not be:
 *                v2 imports `net/peer.ts` lazily, so its 92kB chunk is fetched
 *                when the lobby opens a room and never by the front door. v1
 *                moved 1934.4 -> 1934.7kB (the protocol's new messages).
 *   V1 1909 -> 1948, V2 1130 -> 1153. The signature looks, and v1's FIRST
 *                re-pin. The pin was already stale: main measured 1940.3kB
 *                (1.6% over, inside the band) from v1 work that each stayed
 *                under it -- the BB2001 parity list, the switch button, the
 *                net protocol. The looks add 7.3kB of SVG builder to
 *                `art/CharacterArt.ts` (hijab, patka, helmet, catcher's gear,
 *                tzitzit, the bat variants, the racing chair) and that crossed
 *                it: 1947.6kB. v2 shares that chunk for its draft board, so it
 *                moved by the same 7.3kB, 1145.3 -> 1152.6, and sat at exactly
 *                2.0% -- green by rounding. Both re-pinned to what they
 *                measure so the band is a band again.
 *   V1 1948 -> 1902. The playtest pass adds runner, pitching and coaching
 *                controls. Only opening or joining a room now downloads
 *                PeerJS, saving 89kB at startup. Pin the smaller total.
 */
const V1_KB = 1902;
const V2_KB = 1153;
const TOLERANCE = 0.02;

/**
 * What an ENTRY actually costs a player: its own chunk plus every chunk its
 * HTML preloads.
 *
 * ★ MEASURING ONE FILE IS THE RETIRED HASH'S MISTAKE IN ANOTHER FORM. This
 * summed `main-*.js` alone, and the moment v2's draft board started using v1's
 * `art/CharacterArt.ts` Rollup hoisted 62kB out of v1's entry into the shared
 * chunk — so `main-` "shrank" 1887 -> 1824 and the gate reported a 3.3% drift
 * on a build where v1's real payload moved by 0.3kB (1908.4 -> 1908.7). Chunk
 * BOUNDARIES are a property of the combined build, exactly as the hash was;
 * only the total an entry pulls down is a property of the entry.
 *
 * Read from the built HTML rather than by prefix, so a chunk that is renamed or
 * split cannot fall out of the measurement silently.
 */
const entryKb = (html) => {
  const file = join(repo, 'dist', html);
  if (!existsSync(file)) return null;
  const src = readFileSync(file, 'utf8');
  const names = [...src.matchAll(/(?:src|href)="[^"]*?\/assets\/([^"]+\.js)"/g)].map((m) => m[1]);
  if (names.length === 0) return null;
  return names.reduce((kb, n) => kb + statSync(join(assets, n)).size / 1000, 0);
};

describe('the built bundles stay the size they were', () => {
  it.runIf(existsSync(assets))('★ v1 has not silently gained weight', () => {
    // ★ /classic/, since the cutover. `dist/index.html` is v2 now, and reading
    // it here would pin v1's budget against v2's bundle -- a green gate
    // measuring the wrong game.
    const kb = entryKb('classic/index.html');
    expect(kb, 'no v1 entry in dist/classic/').not.toBeNull();
    const drift = Math.abs(kb - V1_KB) / V1_KB;
    expect(
      drift,
      `v1 loads ${kb.toFixed(0)}kB against a pinned ${V1_KB}kB. If this is deliberate, move the constant AND say what earned it.`
    ).toBeLessThan(TOLERANCE);
  });

  it.runIf(existsSync(assets))('and v2 has not either', () => {
    const kb = entryKb('v2/index.html');
    expect(kb, 'no v2 entry in dist/').not.toBeNull();
    expect(
      Math.abs(kb - V2_KB) / V2_KB,
      `v2 loads ${kb.toFixed(0)}kB against a pinned ${V2_KB}kB.`
    ).toBeLessThan(TOLERANCE);
  });
});
