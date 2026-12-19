// ---------------------------------------------------------------------------
// v2 entry point.
//
// `/v2/` is THE GAME now — title, play, result — and the three spikes stay
// reachable behind flags as permanent review surfaces. Each answers a question
// the others cannot, which is why none of them was deleted when the app landed:
//
//   /v2/            the app: title -> game -> result.
//   /v2/?play=1     the game with no shell, dropped straight in. The page that
//                   answers DOES IT PLAY RIGHT, and the one every measurement
//                   sweep and the layout audit drive.
//   /v2/?spike=1    the Look Spike — the park, the light, the characters, at
//                   kid scale. Answers "does it LOOK right?".
//   /v2/?anims=1    the Animation Spike — the acceptance surface for
//                   `docs/v2/animation-brief.md`. Three of that brief's four
//                   acceptance criteria are things you have to WATCH.
//
// Flags, readable on any of them:
//
//   ?proxy=1        force PROXY characters everywhere, even for kids whose
//                   model has been delivered (asset contract §5). The A/B for
//                   a delivery against the stand-in it replaces, and the way
//                   to get a deterministic scene with no network in it.
//   ?perf=low|mid|high   force a device tier (see `render/perfTier.ts`).
//   ?kids=N         how many characters the Look Spike builds (default 13).
//   ?kid=<id>        fill the Look Spike with one roster model for close review.
//   ?roster=1        arrange all 30 models in one front-facing review grid.
//   ?face=<cell>      force an expression atlas cell on a model review.
//   ?seed=S         the game seed. The same seed is the same game, which is
//                   what makes "watch that again" possible at all. A rematch
//                   walks from it rather than re-rolling, so a session stays
//                   reproducible from one flag.
//   ?venue=<VenueId>  where the game is played; TeamScreen owns the full list.
//   ?features=<list>  switch HELD features on for a playtest: `all`, or a
//                   comma list of `stamina`, `juice`, `specialPitches`,
//                   `shifts` (`sim/features.ts`). Every one is off otherwise,
//                   and `docs/playtests/holds.json` says why. Any `?features=`
//                   also turns the session log on.
//   ?log=1          record the session (`ui/sessionLog.ts`) and show the
//                   `⬇ LOG` download. Counts only; see docs/playtests/.
//   ?replay=1|0     replay EVERY play (the presentation smoke's page) or none;
//                   unset, the view replays the plays that earn one
//                   (`render/replayCues.ts`) — in slow motion, never re-simulated.
// ---------------------------------------------------------------------------

import { Router } from './ui/Router';
import { TitleScreen } from './ui/screens/TitleScreen';
import { App } from './App';
import { GameView } from './game/GameView';
import { isLogEnabled } from './ui/sessionLogEnabled';
import { assetUrl } from './render/assets';
import { setGameChoice } from '../data/gameChoice';

// CSS cannot resolve `public/v2/` from both `/` and the permanent `/v2/` alias
// by itself. Route shell art through the same page-aware resolver as models and
// audio so a working alias can never conceal a broken front door again.
document.documentElement.style.setProperty(
  '--clubhouse-art',
  `url("${assetUrl('art/clubhouse-treehouse.webp')}")`
);
document.documentElement.style.setProperty(
  '--trading-card-art',
  `url("${assetUrl('art/trading-card-frame.webp')}")`
);

const canvas = document.getElementById('stage') as HTMLCanvasElement | null;
if (!canvas) throw new Error('#stage canvas is missing from v2/index.html');
const screens = document.getElementById('screens');
if (!screens) throw new Error('#screens is missing from v2/index.html');

const params = new URLSearchParams(location.search);
// Opening the 3D game IS choosing it: a bare visit to the front door only got
// here because this browser has not chosen CLASSIC (index.html's redirect).
setGameChoice('3d');
// Review tools are loaded only when requested; their UI is not a startup cost
// for every child opening the game.
async function boot(): Promise<void> {
  const surface = params.has('play')
    ? new GameView(canvas!)
    : params.has('anims')
      ? new (await import('./spike/AnimSpike')).AnimSpike(canvas!)
      : params.has('spike')
        ? new (await import('./spike/LookSpike')).LookSpike(canvas!)
        : new App(canvas!, screens!);
  if (surface instanceof GameView) {
    // The bare play surface gets a freeze/resume toggle instead of the App's
    // pause screen. This is not only a courtesy — it is what closes the gate
    // hole the round-2 re-audit found: the layout audit drives `?play=1`,
    // which never mounted the App's pause button, so pause-vs-HUD collisions
    // (the ⏸ sat ON the matchup plate) were invisible to `audit:v2-layout`.
    // With the button live here, the audit measures it in every game state.
    let frozen = false;
    surface.onPauseRequest(() => {
      frozen = !frozen;
      surface.setPaused(frozen);
    });
    // The playtest session log on the bare surface too, so `?play=1&log=1`
    // records from the first pitch and the layout audit measures its button.
    // `start()` resolves before the first tick, so nothing is missed.
    const log = isLogEnabled(location.search)
      ? new (await import('./ui/sessionLog')).SessionLog() : null;
    log?.attach(surface);
    void surface.start().then(() => log?.begin());
  } else {
    void surface.start();
  }

  if (import.meta.env.DEV) {
    // ★ `__spike` KEEPS ITS NAME. Every measurement sweep, the layout audit and
    // `.claude/skills/verify` drive the page through it, and renaming a debug
    // handle to match a refactor breaks all of them for nothing.
    (window as unknown as { __spike: unknown }).__spike = surface;
  }

}
// A device without WebGL2 fails during construction, before App.start can
// show its loading screen. Keep the route to the canvas-based game available.
void boot().catch((error) => {
  if (params.has('play') || params.has('anims') || params.has('spike')) throw error;
  console.error('[3D] Could not open the game', error);
  new Router(screens).show(TitleScreen.startup('error'));
});
