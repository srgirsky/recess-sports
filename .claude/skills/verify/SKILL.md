---
name: verify
description: How to run and drive Recess Sports for end-to-end verification (dev server + Chrome + headless clock pumping).
---

# Verifying Recess Sports changes at the surface

## Gameplay changes

Follow README’s **Verifying gameplay changes** loop. Reproduce the report,
check input, visible response and outcome, then run `npm run verify:gameplay`
against both games and inspect the evidence. Record what still needs a human
playtest. A completed game alone cannot establish that a command worked.

## Launch

```bash
npm run dev          # Vite on http://localhost:5173/ (background it)
```

Open the game you are verifying by its own URL: `/classic/` for v1 (everything
below is v1's procedure) or `/v2/` for v2. Don't use the bare `/`: once a
browser has opened CLASSIC, the front door redirects it there
(`src/data/gameChoice.ts`), so `/` does not reliably mean v2.

## The occlusion trap

If `document.hidden` is true (Chrome window behind other windows — common for
automation sessions), Phaser's rAF is throttled/frozen: tweens crawl, timers
don't fire, real clicks land on not-yet-appeared UI. `osascript -e 'tell
application "Google Chrome" to activate'` may not help (and AppleScript tab
enumeration can time out). Don't fight it — switch to headless clock pumping.

## Headless clock pumping (works while occluded)

Install once via the browser javascript tool (per AGENTS.md gotchas — timers follow the
loop clock, tweens follow `Date.now()`, so pump BOTH):

```js
window.pump = (ms, dt = 50) => {
  const g = window.__game;
  let t = Math.max(g.loop.time, performance.now());
  for (let e = 0; e < ms; e += dt) {
    t += dt;
    for (const sc of g.scene.getScenes(true)) sc.tweens.startTime -= dt;
    g.loop.step(t);
  }
  return g.loop.time;
};
```

Screenshots still capture the current painted state — pump, then screenshot.

## Driving the Schoolyard (title → draft)

```js
const s = window.__game.scene.getScene('Schoolyard');
// PLAY: the titleObjs container at logical (480, TITLE.MAIN_Y = 535); makeButton fires on pointerup
s.titleObjs.find(o => o.x === 480 && o.y === 535).emit('pointerup');
pump(600);            // phase 'cutscene', 30 kids spawn
s.finishCutscene();   // public tap-to-skip → phase 'idle'
// Manual pick: s.inspectKid(s.state.pool[0]); pump(300); s.confirmPick();
// One full pick round-trip (walk + AI delay + scan + CPU walk) ≈ pump(7000)
// AUTO: s.autoBtn.emit('pointerup'); full 18-pick auto draft ≈ pump(9000),
//   then pump(2500) more for the cheer + transition to the Game scene.
// Restart draft from the Game scene:
//   game.scene.getScene('Game').scene.start('Schoolyard', {straightToDraft: true})
```

State to assert: `s.phase`, `s.state.playerTeam/aiTeam/pool/turn`,
`localStorage.getItem('recess_pickcounts')` (only deliberate human picks tally),
`game.scene.getScenes(true)` for scene transitions.

GameScene has its own headless hooks — see AGENTS.md gotchas
(`resolvePlayerSwing`, `resolvePlayerPitch`, `setLivePointer`, ...).
Concretely: force a swing with `gameScene.resolvePlayerSwing(band, false)` in the
top half, or a pitch with `gameScene.resolvePlayerPitch(band)` in the bottom
(wait for `phase === 'aiming'`). Drive a live play with
`gameScene.setLivePointer(x, y)`, `commandThrow(base, power)` and `commandRun()`,
and inspect it with `getLivePlay()` while pumping the loop.

## Two-device play (v1 online) in ONE tab

Two tabs cannot both be foreground, and the hidden one's rAF stops. Put both
devices in one page instead: from `/classic/`, replace the body with two
`<iframe src="/classic/">` (host `H`, guest `G`) and drive both
`contentWindow.__game`s from the parent. Same origin, so they share
`localStorage` — real devices do not.

- **Clocks:** if the pane is hidden, let both games boot to `Schoolyard` on
  their own, THEN `game.loop.sleep()` each and step both from one parent
  `setInterval(16)` with `w.__game.loop.step(w.performance.now())` — real time,
  so tweens and timers agree and nothing needs `pump`'s tween rewind. Taking the
  clocks during Boot stalls the page for minutes.
- **Connect:** `scene.start('Lobby')` on both; `lobby.hostFlow()` on H, wait for
  `lobby.codeHex`, then `lobby.joinWithCode(code)` on G. The session object is
  `lobby.session` (`onMessage`/`onStatus` taps make a wire log).
- **Draft/lineup:** each side, on its own turn (`s.myDraftTurn()`),
  `inspectKid(pool[0])` then `confirmPick()`; in CLASSIC call `Lineup.go()`.
- **Play (CLASSIC):** the fielding side throws with
  `resolvePlayerPitchPlan('fastball', {x:0,y:0}, 'perfect', 0)` while its
  `pitchSelect` is up; the batting side swings with
  `resolvePlayerSwingAimed(0, g.pitchPlan.actual)` near `pitchTravelMs`. Kid mode:
  `resolvePlayerPitch(band)` on `phase === 'aiming'`, `resolvePlayerSwing(band, false)`.
- **Every source edit full-reloads the page and both iframes** — finish edits,
  then run. Do not run `npm test` beside it: one shared main thread starves, both
  ends see a stall, and you are testing the reconnect path instead.
- A missing jersey shows as `texture.key === '__MISSING'` on a visible Image;
  walk both scenes' display lists for it rather than trusting a screenshot.

## Two-device play (v2 online) in ONE tab

Same idea at `/v2/`: two `<iframe src="/v2/">`, each with its own `__spike`
(the `App`). Park the parent page's own loop first
(`window.requestAnimationFrame = () => 0`).

- **Clocks:** v2 has no loop object to step. Once both show the title, replace
  each iframe's rAF with a timer —
  `w.requestAnimationFrame = (cb) => w.setTimeout(() => cb(w.performance.now()), 16)`.
  `GameView.tick` looks the global up on every call, so the running loop moves
  onto the timer and keeps real time in a hidden pane.
- **Lobby:** click `.screen--title .btn--modes`, then
  `.mode-card[data-mode="online"]`. Host: `[data-lobby="host"]`; the room is
  `__spike.match.session.roomId` (`recess-` + four hex digits). Guest:
  `[data-lobby="join"]`, then click `.lobby-grid__pic` at each digit's index.
- **Draft:** click `.screen--draft .draft-preview__pick` on whichever device has
  one; both leave for the game on their own after the last pick.
- **Play:** per device, `gv = __spike.game`. When `gv.onTheMound` and
  `!gv.deliveryStarted`: set `gv.inputs.pitch = {kind, aimLateralFt, aimHeightFt}`
  and call `gv.beginPitchDelivery()`. When `gv.batting` and the ball is about to
  cross (`gv.pitchElapsed >= gv.frame.pitch.travelSec`): set
  `gv.inputs.swing = {atSec: gv.pitchElapsed, aimHeightFt}`. For real contact aim
  at the crossing: `(await w.eval('import("/src/v2/sim/pitch.ts")')).flyToPlate(release).state.p.y`.
- **Compare:** `gv.onSimEvent` on both and require the two event lists equal;
  `gv.frame` should match field for field, and the guest's
  `gv.net.game.pending` should hover at 0–1.
- **A stall:** a busy loop in the parent (`while (Date.now() - t0 < 8000) {}`)
  stops both devices at once; both sessions should go `reconnecting` and come
  back `connected` without help.
