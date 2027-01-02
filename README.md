# Recess Sports ⚾

A free web baseball game for little kids. You draft 9 of 30 neighborhood
characters, then play a short pitch-and-swing game. **The characters are the
product** — every player draft pick is tallied (the "voting machine"), so pick
rates tell us which kids to turn into toys and shows.

Built with **three.js** (3D), **Phaser 3** (Classic), TypeScript and Vite. It's a static site — no server, no
database, free to host. All state (including pick tallies) lives in the browser
for now; a real cross-player backend comes later.

**🎮 Play it:** https://srgirsky.github.io/recess-sports/

> New here? `AGENTS.md` is the quick architecture on-ramp (shared by every AI coding tool; `CLAUDE.md` symlinks to it),
> and `docs/OVERVIEW.md` has the full product + design context. This README is the
> hands-on run/build/deploy guide.

---

## Running it

```bash
npm install       # once
npm run dev       # dev server with hot reload -> http://localhost:5173
```

Open the URL in a browser. Edit a file and it reloads instantly (like Django's
runserver, but faster).

### Two games, one dev server

| Local URL | Game |
|---|---|
| `http://localhost:5173/` | 3D by default. A bare visit remembers a previous Classic choice. |
| `http://localhost:5173/v2/` | Always opens the 3D game. |
| `http://localhost:5173/classic/` | Classic, the 2D Phaser game. |

Both title screens let you switch games. If 3D cannot start on your device,
use **Classic** on the recovery screen. When browser storage is blocked you
can still play, but saves and preferences may disappear on reload.

### Playing

- Tap to swing or pitch. With a keyboard, use **Space** at the plate and
  **Esc** to pause or resume. A focused 3D button takes Space for itself.
- On the 3D title screen, **Play** opens the draft. **T-Ball** goes straight
  to Game Setup with two automatic teams. You can still choose the difficulty,
  lineup, park and team colors. Automatic teams skip the draft vote tally.
  In both drafts, pick Winnie yourself if you want to try her walk-only
  challenge. Auto leaves her off your team unless you already picked her.
  In 3D setup use **Park & Batting Order** for the field, day or night, and batting order.
  **Team** returns to the difficulty and innings. **Color & Logo** opens
  the jersey choices. Tap **Help** for one spoken tip at a time.
- In 3D, move the pointer to aim, drag to field a ball, and tap a base to
  throw or send a runner. Narrow windows automatically widen the pitch
  view to keep both the mound and plate on screen. A cream dot with a dark
  rim tracks the pitch when a player blocks your view. **More Games → Learn to Play**
  starts a coached inning. Team bats, mitts and the markers under players match the score and
  matchup cards. When the camera pulls back, the base rings and the area
  you can tap grow together. When a pickoff is available, **Throw 1st** or **Throw 2nd** lets
  you try to tag them before the pitch.
- In solo 3D through Normal, the first batter who can swing gets
  a pitch aimed at the middle of the zone. Gold arrows show the height to hit.
  Match the bat’s sweet spot to their height and tap as the ball arrives.
  The green bar confirms the pitch is within reach. Pink arrows point
  toward the missed edge of the zone. Let those pitches go by. On touch,
  tap at the gold arrows’ height. Yaz closes her eyes, so watch the ball early
  without arrows. When pitching, the pink ring shows where the pitch
  should finish. A larger ring means more uncertainty. Tap the blue
  target to aim a breaking pitch back toward the middle. Choosing a basic
  pitch in solo play through Normal previews a center finish. Move the
  pointer or tap another spot to aim elsewhere. You can pitch immediately
  or wait for the last call to clear before your eight seconds begin.
  If the clock runs out the pitcher throws for you.
- On defense in 3D, follow the highlighted ball to the landing marker. Drag
  to help the named fielder. Pick a base on the field or the fixed diamond
  before the pickup to queue a throw. In solo play you can also wait for
  the catch, then tap a base during the short countdown. Runners wait while
  you choose. At zero your team handles the play. A short arm can use a teammate
  to relay the ball. Near an uncovered base the fielder runs it in.
  **Too Far** means the fielder has to move closer. **Safe · Auto**
  means the runner got there first and the team is trying another play.
  **Dive** is a separate button.
- In Classic setup, **Fielding Mistakes** lets either team drop catches,
  fumble pickups or throw wild on Medium and Hard. **Aim Pitches** lets you
  pick a pitch and aim it. Keep that on to use **Aim Swings**. Turn both
  off to play by timing alone. Tap **?** by a setting for a spoken explanation.
- In Classic, turning a phone sideways gives you a bigger field. In portrait
  you can also use the large **Swing** or **Pitch** button below the field.
  On the lineup screen, select two names to swap batting order or two
  fielders to swap positions. **Play Ball** sits beside **Auto**.
- In Classic, tap **?** to pause and see one tip for the current play. Tap
  **More tips** to hear another topic. On the mound, **More** reveals Walk,
  field positioning in solo games, and special pitches. **Tired · Switch?**
  opens the list of replacement pitchers.
- Classic fielders chase the ball on their own. Drag toward the white
  ring or ball to steer. Lift to resume the chase. A finger parked away
  from the ball also gives control back. Once the fielder has the ball,
  tap a base for a quick throw in solo play or hold and release in the green for
  more power. The race pauses briefly on a pickup while you choose.
  A team-colored oval marks each runner.
  An automatic advance tells you why the runner is going. If you miss the
  second pitching tap, your pitcher uses ordinary timing. For a manual release, tap the
  same square again when the ring turns green. On a miss, follow the line
  from your gold target to the red circle. As you earn boosts, **More +
  Boosts** reveals extra choices. Armed boosts stay visible.
- Aim to swing when the rings meet in Classic. A tap a little before or
  after that instant still counts. The timing tip tells you which way to
  adjust. Diving catches, double plays and scoring wall bounces can trigger
  a replay. Tap to skip it.
- In either game, holding the landing marker keeps your fielder chasing
  after a bounce. Drag away to steer somewhere else. When you’re batting,
  **Eyes Closed** means Yaz loses sight of the pitch partway through.
  Watch early and time your tap.
- When stretching a hit, **Risky** means the defense may reach the next
  base first. Tap the path to try anyway. To cancel a second leg before
  reaching first, tap first. In 3D, blue **Go** sends a runner.
  Orange **Risk** lets you try while a catch or throw could still beat
  you. **Stop** cancels an extra base and **Back** turns the runner
  around when legal. You can wait on a base while the outfielder chases.
- Tap **Steal** before a pitch and tap again to cancel. If you put the
  ball in play, run as usual. In Classic the steal call names the bag and
  stays up with the pitch result. In 3D, **Steal** stays in place when
  **Bunt** appears. Tap **Throw!** as soon as an
  opponent starts to steal. **Ready!** confirms your tap. Watch for
  the call when the runner reaches the base or gets tagged.
- In 3D, drag anywhere on the field to steer the highlighted player.
  A blue arrow points to your target. Lift to let the team chase again.
  If the ball sits still for three seconds during a drag, your fielder
  chases it automatically. Lift and drag again to take over.
- In Classic, a small finger tremor won’t interrupt the chase. After a
  pickup, move again to carry the ball or hold a base to charge a throw.
  The selected ring turns white while charging. Let go when it gets
  thicker and turns green.
- In both games a tag while trying for an extra base still leaves you
  with the hit you earned. A catch or a force out on a teammate takes
  away the hit.
- With fewer than two outs, wait for a fly to land or be caught before
  sending a runner. An early start can cost an extra out on a catch.

### 3D review flags

Append these to `/v2/`. Combine flags with `&`.

| flag | effect |
|---|---|
| `?play=1` | go straight to a game with no menus |
| `?spike=1` | open the Look Spike to review the park and cast |
| `?anims=1` | the **Animation Spike** — review every clip (see below) |
| `?kids=18` | force the worst-case character count for a perf read |
| `?kid=<id>` | fill the Look Spike with one character for close model review |
| `?roster=1` | arrange all 30 models in one front-facing review grid |
| `?face=<cell>` | force an expression atlas cell during model review |
| `?perf=low\|mid\|high` | override the auto-detected device tier |
| `?proxy=1` | force primitive proxy characters everywhere |
| `?features=<list>` | switch **held** features on for a playtest: `all`, or a comma list of `stamina`, `juice`, `specialPitches`, `shifts`. All off otherwise — see "Playtesting with kids". `stamina` (a tiring pitcher), `juice` (the meter, its tray and three spends; keys `Q`/`W`/`E`) and `specialPitches` (three more pitch cards bought off that meter — needs `juice` too; keys `5`/`6`/`7`) and `shifts` (where the fielders start; the CPU pull-shifts its sluggers and a SHIFT chip cycles yours) are all ported |
| `?stories=0` | play the 3D game WITHOUT the cast's story behaviours (they are on for everyone; this is a review switch — `docs/world1/cast-scope.md`) |
| `?skill=<level>` | seed the skill level: `tball`, `rookie`, `normal` (default) or `allstar` — the same four chips as the team screen, which remembers the choice |
| `?log=1` | record the session and show the `⬇ LOG` download (counts only) |

v1 (`/classic/`) has one render flag: `?hidpi=0` draws at the old fixed 960×640
instead of filling a dense screen's pixels (`src/hidpi.ts`) — for an A/B, or to
rule the sharpening out when chasing a rendering bug.

Keys on the spike page: `1`–`5` switch camera preset, `V` cycles venue.

### Reviewing animation — `/v2/?anims=1`

The acceptance surface for `docs/v2/animation-brief.md`. Three of that brief's
four acceptance criteria are things you have to *watch*, so they need somewhere
to be watched: it plays any of the 43 clips on the selected delivered model (or
an honestly labelled fallback), at 0.6×, 1.0× or 1.4×, flashes the frame a clip's
marker lands on, renders the same character in a real **40 px** viewport (that
is criterion 4, literally), and prints a
computed **loop-seam** error — a seam that is merely nearly closed pops once per
stride and gets blamed on the playback rate instead.

Keys: `←`/`→` or space step through clips, `1`–`3` set the rate, `R` replays.
Add `&kid=<id>` to review a particular kid's takes. Clips marked `▫` are
procedural stand-ins, `▪` are shared delivery and `★` are that kid's overrides.
The stats panel must say `model model` for authored-model evidence; append
`&proxy=1` only for the deliberate proxy comparison.

The shared library is still generated from timing-correct stand-ins. The
`nostrike` eight-clip pass plus the `calls_shot`, `wheelchair_ace` and `big_lou`
nine-clip passes now resolve from their partial performance files and appear
with `★`. The seated `run` and `field_ready` (`wheelchair_ace`, Dev) author
propulsion and readiness through hands, shoulders and torso while the
simulation owns the sport chair. Slot ids outlive the kids who hold them: the
cast was re-cast in place in 2026-11 (`docs/world1/`), so a take or source file
named for Theo or Zoom belongs to the slot now held by Mars or Dev.

Deliveries replace motion **clip by clip**, so a character's priority takes are
reviewable without waiting for all 43. Each produced mesh also blends the
neck, elbow, wrist, knee and ankle surfaces across two bones so those forms bend
instead of separating like rigid capsules.

The on-screen readout shows fps, p95 frame time, draw calls and triangles
against the budget (≤90 draws, ≤180k tris). **Read it with the tab focused** —
a backgrounded tab throttles the animation loop and the numbers go meaningless.

**Test on a phone/tablet** (your real audience — swing timing feels different
with a finger than a mouse):

```bash
npm run dev -- --host   # prints a LAN URL you can open on a device on the same wifi
```

> ⚠️ Note: web games pause when their browser tab is in the **background**
> (the browser stops the animation loop). Keep the game tab in the foreground
> while playing — this is normal browser behavior, not a bug.

## Testing the logic

The tricky game rules (draft, at-bat, innings) live in pure functions with no
Phaser, so they're unit-tested headlessly:

```bash
npm test
```

## Verifying gameplay changes

Choose relevant cases from the [gameplay checklist](docs/playtests/GAMEPLAY.md).
Use Node 22.18+ and install the test browser once with `npx playwright install chromium`.

1. Capture the failing play before editing. Record the game, settings, input,
   what the player saw and what actually happened. Keep a seed or a clip.
2. Turn that play and a nearby legal alternative into persistent checks. For
   example, a third-out catch erases a crossing, a dropped ball can score.
3. Run `npm run verify:gameplay` on the final changes. It builds, runs the tests,
   probes mouse and touch, plays both games and checks both layouts.
   The 3D HUD audit uses a six-inning game and a stepped clock so every
   size reaches the same plays, including tired pitchers and power-ups. Menu checks use normal browser frames. For
   changes to the seeded Classic path also compare `scripts/goldlog.browser.js`.
4. Review the screenshots and traces. Retest the original gesture at normal
   speed on the affected screen sizes. For discoverability or feel, have a
   fresh player try without hints. Include the [first-look UI review](docs/playtests/GAMEPLAY.md#first-look-ui-review)
   for controls and settings. Record any untested devices or modes.
5. Fix failures and repeat the checks on the same revision. Attach the evidence
   and remaining uncertainties to the pull request.

`npm run audit:games` runs just the two browser games, from title to results,
with a fresh profile per game. It uses stepped clocks, Canvas for Classic
and proxy players for 3D. It checks selected pitches against delivery,
runner commands and cancellation, scores and restart behavior. It also checks
shirt changes, half-inning cleanup, auto pitches, setup pages, batting cues
and the player's highlight. The controls audit checks the field camera, all
four base buttons, throw delivery before and after pickup, drag safety and the separate Dive action. Inspect
`.art-review/game-replays/` locally or the `game-replays` CI artifact.
The separate batting and draft audits cover the delivered character models.

## Playtesting with kids

Four features — defensive shifts, pitcher stamina, juice/power-ups and special
pitches — are **held**: they ship off, and only a session with children can turn
one on. The holds are data in `docs/playtests/holds.json`; the flags are
`src/v2/sim/features.ts`; `scripts/playtest.lint.test.js` (part of `npm test`)
fails a held feature that defaults on and a hold lifted without a record.

Of the four, **stamina is ported** (`src/v2/sim/stamina.ts`, tunables in
`params.ts` `STAMINA`, provenance in `sim.stamina`): with `?features=stamina`
every pitch drains the pitcher's tank, below the line a 💦 pip shows on his
matchup chip and his pitches miss the spot more — both sides, CPU included.
There is no bullpen; a tired pitcher finishes the game.

**Juice is ported** too (`src/v2/sim/juice.ts`, tunables in `params.ts`
`JUICE`, provenance in `sim.juice`): with `?features=juice` each side has a
meter under its name on the scoreboard, charged by its own hits, homers, runs,
strikeouts thrown, caught flies and steals. Before a pitch, a tray on the left
edge offers what your side can afford — 💥 POWER (a faster bat that is harder
to time), 💨 TURBO (your runners' legs on the next ball in play) when you bat,
🧤 GLOVE (a longer reach and no drops) when you field; tap a chip or press
`Q`/`W`/`E`. A spend lasts the plate appearance. The CPU spends its own meter
when it trails and never yours.

**Special pitches are ported** as well (`src/v2/sim/pitch.ts`
`SPECIAL_PITCHES`, costs in `params.ts` `JUICE.COSTS`, provenance in
`sim.specialPitches`): with `?features=specialPitches,juice` the pitch picker
grows three cards below the four — 🤪 CRAZY (slower, breaks hard and is thrown
wild), ☄️ BLAZE (a quarter faster, rising) and 🧊 FLOATER (slow and hanging
on heavy backspin) — each a spend off the same meter, bought per pitch; a card
the meter cannot cover is greyed. Keys `5`/`6`/`7`. The CPU buys one when it
trails. Without `juice` there is no meter, so `specialPitches` alone changes
nothing.

**Shifts are ported** last (`src/v2/sim/shifts.ts`): with `?features=shifts` the
fielding side's alignment decides where its fielders START — rotated about home
toward the pull side or the opposite field, with the battery and the force-bag
corner anchored. The CPU pull-shifts on its sluggers; when you field, a SHIFT
chip on the left edge cycles NORMAL → PULL → OPPO before the pitch.

To run a session, follow `docs/playtests/PROTOCOL.md`. In short:

1. Open the game with the flags in the URL — `/?log=1` for the baseline, then
   `/?features=stamina` (or `juice`, `specialPitches,juice`, `shifts`) for ONE
   feature — the special pitches need the meter they are bought from, so their
   block carries `juice` too. Any `?features=` also switches the session log on.
2. Watch, and write down behaviour. At the end of a block tap **⬇ LOG** (top
   right beside the speaker, or beside pause on short screens) to download `playtest-<n>.json` — pitches, the
   child's swings/whiffs/hits, outs made in the field, taps per verb, elapsed
   time, and how the session ended. The last twenty sessions also sit in that
   browser's `localStorage` under `recess_playtest_log`.
3. Copy `docs/playtests/TEMPLATE.json` to `docs/playtests/<date>-<slug>.json`,
   fill it in (age bands only — no names, no recordings, no observer names;
   the lint checks), and open a PR.

**Lifting a hold:** with a record whose `verdicts.<feature>` is `"lift"`, set
that feature's `status` to `"lifted"` in `holds.json` with `liftedOn` and
`liftedBy: ["<record id>"]`. Only then may its `DEFAULT_FEATURES` entry become
`true`. The lint enforces the order.

## Checking a 3D asset delivery (v2)

Character models and the animation library follow strict delivery contracts
(`docs/v2/asset-contract.md`, `docs/v2/animation-brief.md`). The repeatable
direction → sculpt → motion → integration review is defined in
`docs/v2/character-production-playbook.md`. The validator is the first line of
technical acceptance — rejections are automatic and free, and a file that
passes can move to visual review:

```bash
npm run export:skeleton    # emit assets/v2/skeleton_recess_v1.glb from skeleton.ts
npm run export:animations  # emit the shared 43-clip runtime library
npm run export:signature-performance -- nostrike # emit the nostrike slot's eight-clip partial performance (Junebug)
npm run export:signature-performance -- calls_shot # emit the calls_shot slot's nine clips (Mars; authored for Theo)
npm run export:signature-performance -- wheelchair_ace # emit the wheelchair_ace slot's nine clips (Dev; authored for Zoom)
npm run export:signature-performance -- big_lou # emit the big_lou slot's nine clips (Guri; authored for Big Lou)
npm run export:signature-performance -- tank # emit the tank slot's eight clips (Sonny; authored for Tank)
npm run export:signature-performance -- mimi_mash # emit the mimi_mash slot's eight clips (Yaz; authored for Mimi Mash)
npm run export:audio       # emit stable v2 impact/crowd audio masters
npm run export:voices      # macOS maintainer tool: pre-render commentator + roster lines
npm run measure:audio      # ffmpeg: loudness + true peak per clip -> src/v2/ui/audioLoudness.json playback gains (re-run after any audio export)
npm run export:performance-brief # regenerate the 30-character production packet
npm run audition:voices    # print the non-shipping all-cast audition sheet
npm run generate:ai-voice # print the free local AI cast and commands
npm run generate:ai-voice -- --audition nostrike
npm run generate:ai-voice -- --ship nostrike
npm run validate:voice-delivery -- nostrike calls_shot wheelchair_ace big_lou tank mimi_mash
npm run validate:models    # check every .glb in assets/v2/
npm run validate:models path/to/anims_recess_v1.glb   # or one file
VERBOSE=1 npm run validate:models                     # also print measurements
```

The `calls_shot` slot's reference-hand source (Theo's pilot) already contains the one-time
`scripts/v2/blender/theo-hands.py` migration. Normal exports still use
`npm run export:authored-character -- calls_shot`. To reproduce that migration
without replacing the current source, extract its pre-migration revision to a
temporary file and run Blender there:

```bash
git show f741ac7:assets/v2/source/theo-pilot.blend > /tmp/theo-pilot.blend
blender --background /tmp/theo-pilot.blend --python scripts/v2/blender/theo-hands.py
```

The standalone migration refuses a source that already carries its revision
marker. The full `sculpt-theo-source.py` rebuild applies it automatically to
its fresh meshes, reusing existing finger joints and restoring the continuous
shirt weights. Run the model/hand tests and refresh visual evidence after any
rebuild; a cap edit must not restore the legacy fingers.

The committed voice bank remains the stable fallback. The production packet at
`docs/v2/character-performance-brief.md` gives every kid separate sculpt,
motion, casting, read and anti-caricature direction. The production path is the
free local Kokoro model: no API key and no per-line charge. It uses a pinned q8
model and named stock voices—never cloning or imitating a real person. Start by
auditioning the character's recorded short list, then promote the selected take:

```bash
npm run generate:ai-voice -- --audition nostrike
# record the selected stock voice + speed in scripts/v2/ai-voice-cast.mjs
npm run generate:ai-voice -- --ship nostrike
npm run validate:voice-delivery -- nostrike
```

The first run downloads the model into ignored `.cache/`; later inference runs
locally. Auditions land in `assets/v2/voice-auditions/`, never `public/`.
`--ship` writes the 48 kHz/24-bit mono PCM master under
`assets/v2/voice-delivery/kids/` and the runtime MP3 under `public/`. Listen in
the draft flow before approval. The title carries the required player-facing
AI-performance disclosure.

The older `npm run audition:voices -- --generate <ids>` command remains an
optional paid cloud comparison and needs `OPENAI_API_KEY`; it is not the default
production path. A future human performance can replace an AI master through
the same technical contract when rights and consent are documented.

### Seeing what the v2 ball does

```bash
npm run sim:trajectory     # carry tables, printed next to the fences to clear
npm run sim:game           # a whole v2 game, headless: line score, box score, play-by-play
npm run sim:game <seed>    # ...with a chosen seed
npm run dev                # then /v2/?play=1 watches a real v2 game in 3D
npm run sim:harness        # 50,000 plate appearances: rates, splits, histograms (~75s)
npm run sim:plate-sweep    # search the coupled plate constants against sim.retuneTargets
```

Headless, no art, no graphics — just the integrator. It prints the MLB-scale
validation first (a well-struck 100 mph / 30° ball must carry about 400 ft; if
that is wrong, every kid-scale number below it is wrong in the same direction),
then carry by exit velocity × launch angle, then how much exit velocity each
venue's fence actually demands, then fly hang as a ratio to the measured
home→1B anchor. Needs Node ≥ 22.6, like the other v2 scripts.

It checks bone names/order/bind pose, the height band, root motion, the 30 fps
grid, loop seams, body travel and marker frames, plus LOD budgets, material
slots and file size on characters. Every failure names the rule *and* why the
rule exists.

> The CLI needs **Node ≥ 22.6** — it imports the contract straight from
> TypeScript so the rules have exactly one home. CI runs the identical rules
> through vitest (`scripts/v2/validate-models.test.js`), so `npm test` covers it
> on any Node.

The rig is **generated, never hand-edited**: re-run `export:skeleton` after any
change to `src/v2/render/skeleton.ts`, or a test fails telling you to.

### Where the files go

| directory | job |
|---|---|
| `assets/v2/` | the artist's copy and the **validation inbox** — the rig they work from, and where a delivery is dropped to be checked |
| `public/v2/models/` | what actually **ships**: only files that have passed the gate get moved here |

Those are two deliberate acts. `validate:models` scans both.

### Shipping a delivery

```bash
cp kid_junebug.glb assets/v2/        # 1. into the inbox
npm run validate:models              # 2. gate it (and eyeball the normals — see the contract)
mv assets/v2/kid_junebug.glb public/v2/models/   # 3. ship it
npm run manifest:models              # 4. tell the runtime it exists
```

Step 4 is not optional: the manifest is what the page fetches to know which
characters have models. A `.glb` in the directory without a manifest entry never
loads and renders as a proxy forever, silently. A test fails if they drift.

### Regenerating the roster models

All 30 roster models are committed. They are deterministic first-party
deliveries generated from each character's authored body, face, hair and
accessory data: three LODs, the canonical skin, a per-character 4×4 expression
atlas and the four material slots expected by the runtime.

```bash
npm run export:roster-kid              # regenerate every unproduced roster model
npm run export:roster-kid -- turbo zippy  # regenerate selected characters
npm run validate:models                # validate the complete delivery
```

`export:roster-kid` is the procedural roster baseline, not the finished sculpt
path. It may be used for unproduced characters and fallback recovery; the
authored-character test rejects it if it overwrites a finished Blender delivery.

Before sculpting one, read the sheet:

```bash
npm run analyse:turnaround -- tank            # print what the drawing supports
npm run analyse:turnaround -- tank --write    # write scripts/v2/turnaround-specs/tank.spec.json
```

The spec is what a sculptor implements — views, materials, landmarks, the torso
profile and the garment colour bands, all in feet against the canonical rig. Read
its `notTraceable` entries FIRST: they are the numbers the drawing cannot supply,
each with the reason and what to use instead, and every expensive failure on this
project so far has been a number that should have been one of them. A character
needs an entry in `scripts/v2/turnaround-recipes.mjs` before it can be analysed —
that file declares the four things pixels cannot say (which view is which, which
parts come in pairs, what each colour is for, and where to look).

Finished characters ship from their editable Blender source with:

```bash
npm run generate:face-atlas -- nostrike
npm run export:authored-character -- nostrike
npm run capture:character-evidence -- nostrike
npm run review:character-fidelity -- nostrike
npm run measure:fidelity -- nostrike
npm run validate:models
npm run record:provenance            # refresh the machine half of the provenance record
npm run record:provenance -- --check # verify it; non-zero exit on drift
```

`record:provenance` writes `assets/v2/source/character-provenance.json` — per
kid, what baked the shipped take (`generated-stand-in` when it was
`proceduralClips.ts`), what synthesised the voice (`ai-voice-cast` or
`system-voice-bank`) and whether any of it is final delivery under the
performance brief's rule 5. The exporters call it after the manifest. The
`recorded` block (`by`, `at`, `boundSha256`) is the maintainer's signature: fill
it by hand, with the digest `npm run record:provenance -- --bind <id>` prints —
`scripts/v2/provenance.lint.test.js` refuses an agent's name there, and a script
never writes it.

The atlas command writes a character's 16-expression source texture from their
entry in `scripts/v2/face-specs.mjs`. ⚠️ Those cell coordinates are bound to that
head's atlas island window (`HeadSpec.island`), so they are NOT portable between
characters — copying one kid's numbers to another draws a correct face in the
wrong place. The two are solved together, per character. The export command loads `assets/v2/source/<name>-pilot.blend`, exports its mesh,
remaps Blender's skin order to the canonical rig without changing deformation,
compacts vertex colours/weights, stamps source and concept hashes, validates the
result and promotes it to `public/v2/models/`. The capture command drives the
live review page (`/v2/?anims=1&kid=<id>`) in headless Chromium and refreshes
the runtime hero, run and contact stills — re-run it whenever the delivered
model changes, or the board composites stale captures. It also writes four
expression stills (`grin`, `cheer`, `tongue`, `angry`), which is what rubric
3.14 is scored from — the review page's face button cycles the atlas cells, and
before it existed there was no surface anywhere that showed an open mouth in
gameplay lighting. Two consecutive reviews had to record 3.14 as unverifiable
for want of it. The review command then writes deterministic front/profile,
authored-model hero, run/contact and 40-pixel evidence to
`docs/v2/concepts/<name>-fidelity-review.png`.

⚠️ **A still of a looping clip shows one instant, not the cycle**, and reading it
as the cycle has cost two review rounds: a run captured mid-PASS was twice
scored as "the arms do not swing", when near-vertical arms are what a pass IS.
The run capture therefore pins a deterministic frame at a REACH, and every run
cycle in `proceduralClips.ts` peaks a quarter of the way through so one rule
holds for all of them. The builder
may mark that board `candidate`; final `approved` status requires a named human
approver and a hash of the exact board. A raw Blender export is not the
delivery path. The full checklist that defines a finished character is
`docs/v2/character-quality-rubric.md`.

`npm run apply:critique -- /tmp/critique-<id>.json` writes an independent
critic's verdict into the record in **the one order that is correct**: scores and
notes first, status **derived** from them, *then* the board re-rendered, and only
then that board's sha256 bound as `scoredBoardSha256`. The board prints the
scores, so hashing before rendering binds them to a board showing the previous
ones — the Mimi failure `authored-character.test.js` exists to catch, and it
looks exactly like success. This script exists so that ordering is not
re-derived by hand thirty times.

It **cannot** write `approved`, by construction rather than by rule: status is
computed as `candidate` when every applicable category scores ≥ 4 and
`needs-polish` otherwise, and there is no code path to anything else. It also
refuses a score that is not an integer 1–5 (or `null` for a bald kid's
`hairMass`), and refuses any score submitted without a note. ⚠️ It *applies* a
critique, it does not make one — the input must come from an independent critic
that rendered the board and ran the instruments itself, never from the sculptor.

`npm run review:signoff-page` collects all 30 boards, scores and critic notes
into one scrollable HTML page for a human pass (`--out <path>`, default
`docs/v2/concepts/roster-signoff.html`); publish it as an Artifact by hand. It
embeds each board as JPEG for size, but the **40-pixel read additionally as its
own lossless native-40px PNG** magnified with `image-rendering: pixelated` —
judge the field read from that strip, never from the board's JPEG copy. The
generated page is not committed; regenerate it after any board changes.

`measure:fidelity` reads the same board's front render and the approved
turnaround with ONE detector and prints each metric as concept vs delivered vs
delta, exiting non-zero when any is outside tolerance. Every target is derived
from the turnaround at run time, so it carries to any character with a concept
sheet, and every metric is a ratio against something in its own image — the two
renders are different pixel sizes, and comparing raw counts across them is how a
previous build shipped eyes 38% too small. Use it to settle the questions eye
scoring keeps getting wrong: the same Junebug board drew 4,4,4,4,4,3 from one
reviewer and 3,4,3,3,3,3 from the next.

Two of its outputs need reading correctly. `NOT MEASURED` is **not** a pass and
**not** a fact about the character: it means the head/neck detector found no
silhouette pinch between crown and shoulders, and the first thing to suspect is
the detector, not the drawing. Tank reported it and the cause was two pale
pixels — highlights on his eyes, close enough to his cream backdrop to split his
head's silhouette into three runs, so the scan measured the bridge between his
eyes as his head. Membership in the figure is decided by connectivity now
(`figure-mask.mjs`), which retires that whole class; if you still see
`NOT MEASURED`, look at the mask before concluding anything about the art. And
the command refuses outright, rather than reporting, when it cannot separate the
turnaround's front view from the rest of the sheet; fix the sheet, never the
tolerance, because the alternative is eight numbers measured across three
collaged views.

`npm run measure:strands -- <id> [bandLo] [bandHi]` is the ruler rubric 3.3
never had. "Hair mass" is the one scored category with no number behind it —
every critic reaches for "a smooth featureless blob caps at 4" and none can say
by how much — so this contrast-stretches each row of the hair mass, counts the
local minima along it (the creases between strand groups) and reports their
prominence, on the concept sheet and the delivered board with the same detector.
The band is the fraction of head height to sample from the crown down, default
0.05–0.45; a kid whose hair hangs low wants a taller one.

The first roster sweep says one thing plainly: **all fourteen hair kids
under-carry strand count while their prominence is fine or well over** — from
penny at 2% and mimi_mash at 3% up to smokey at 57% of the concept's count, at
70–318% of its prominence. The creases that exist are deep enough; there are not
enough of them, and the cause is Nyquist rather than art direction — Grizz's
afro asks for six lobes across twenty-four columns and no ring can express a
crease it has no columns for.

⚠️ **Read it as a relative instrument, never as a target to reach.** A concept
sheet's hair is drawn or photographed texture — Grizz's afro is hundreds of
individual curls at 15.9 minima per row — and a toon mesh should not reproduce
that, nor would a player want it. What a drawing like that actually reads as at
game scale is a scalloped silhouette over a rounded crown. Use this to answer
"did this build carry more grouping than the last one", and settle "is the hair
right" on the silhouette and the eye.

`npm run census:sculptlib` answers "which kids are actually built on HEAD's
shared library" — a report, never a gate. A change to `sculptlib/` reaches a kid
only when their `.blend` is rebuilt through Blender and re-exported, so after a
primitive lands most of the roster still ships a mesh the old library made, with
every score honestly bound to a board of that older mesh. The census prints, per
kid, how many library commits their source predates and which files moved, their
LOD0 triangles and headroom under the ceiling (a kid under about sixty spare must
trim before a shared change can even build), their status and scores, and open
findings by triage class — sorted most-stale-then-tightest, which is the batch
order for a polish sweep.

For the arm-weight migration on an existing authored source, run
`blender --background assets/v2/source/<slug>-pilot.blend --python scripts/v2/blender/repair-arm-skinning.py`,
then `npm run export:authored-character -- <id>`. This edits vertex groups only;
it preserves the source geometry instead of picking up unrelated sculpt-library
changes. Junebug is excluded because she already has authored joint blending.
Refresh runtime evidence and review boards after exporting as for any delivery.

The id a character is registered under and the slug their art was drawn under
differ for eleven of the thirty. `scripts/v2/character-registry.json` is the one
place that mapping lives — the `.mjs` tooling, the two Blender scripts and
`measure:fidelity` all read it, and `character-registry.test.js` binds it to
`ROSTER`. Add a character there before expecting any tool to find their board.

`/v2/?spike=1&roster=1` is the one-frame roster review; use
`/v2/?spike=1&kid=turbo` for a single-character field review.

### Changing the canonical rig

`src/v2/render/skeleton.ts` is the bind pose every delivered model is hashed
against, so editing it makes all 30 deliveries and all six authored `.blend`
sources stale at once. The order that works:

```bash
npm run retarget:rig -- --dry-run   # what would move, in mm, per source
npm run retarget:rig                # move the .blend armatures AND their skins
npm run export:skeleton             # the rig the artist is handed
npm run export:roster-kid           # the 24 procedural kids follow the table
npm run export:authored-character -- <id>   # once per authored character
npm run export:animations && npm run manifest:models && npm run validate:models
```

`retarget:rig` is the step with no substitute. A mesh is bound to the rest pose
it was skinned against; move the bones out from under it and the bind-pose board
looks unchanged, `validate:models` is satisfied by the new bind pose, and every
clip afterwards rotates those vertices about a pivot that is no longer inside
them. So it moves each vertex by the weighted sum of its own bones'
displacement. It is idempotent — a source already on-spec reports nothing to
move — and `-- --dry-run` changes nothing. Note that `export:proxy-kid` writes
five sample kids including `wheelchair_ace`, which is authored, so re-run
`export:authored-character -- wheelchair_ace` after it.

### Pinning BB2026 parity stills

```bash
npm run capture:parity-stills                  # delivered ids default to nostrike
npm run capture:parity-stills -- nostrike tank # hero stills for these ids
```

Drives the live v2 surfaces (play, roster grid, venue wide day/night, character
heroes) in headless Chromium and writes the stills to `docs/v2/parity/`
(gitignored — per-run review output, not committed evidence). When the local
BB2026 reference corpus is checked out beside this repo
(`../recess-spike-bb26/spike-bb26`, indexed frame by frame in
`docs/research/bb2026-storyboard-index.md`), it also composites a
reference | v2 | spike contact sheet per dimension; without the corpus it skips
the sheets with a warning. Parity judgements for
`docs/research/backyard-2026-reference.md` are made from these stills, never
from memory.

### Rebuilding the permanent fallback proxies

Nothing waits on the modeller. Stand-in characters are generated from the
primitive proxies, in the real delivery format:

```bash
npm run export:proxy-kid           # a representative five
npm run export:proxy-kid -- all    # the whole roster (~8MB, not committed)
npm run export:proxy-kid -- moose sprout
```

The proxy command is for rebuilding contract fixtures and fallback comparisons;
it is not the production-model exporter. Compare models against proxies in the
Look Spike with the 🎨 MODELS button, or use `?proxy=1` to force proxies
everywhere.

### After bumping `three`

The Draco and KTX2 decoders are committed under `public/v2/decoders/` because
they are fetched by URL at runtime, where no bundler can follow them:

```bash
npm run sync:decoders
```

`npm test` fails if they drift from the installed `three`.

## Checking the layout

Each Classic menu uses a fixed 960×640 layout, and pills size themselves
to their *rendered* text — so a label change or a platform's wider emoji can push
two controls into each other. This boots every screen headlessly and fails if any
two pieces of chrome overlap, leave the frame, collide in tap-area, or end up too
small to tap:

```bash
npx playwright install chromium   # once
npm run audit:layout
npm run audit:controls  # Classic and 3D, mouse and emulated touch
```

It checks venues, difficulty settings, solo and second-player lineups,
long team names and results with Fredoka loaded and blocked. Tap checks
include Phaser's display origin for both text and containers. Deliberate exceptions live in
`scripts/layout-audit.json` with a written reason. It also runs in CI
(`.github/workflows/ci.yml`) on every pull request.

The controls audit taps all 30 shirts during the Classic draft, checks the
spoken tip selection, automatic steals and folded pitch menu, then clicks centers and outer
edges on ten Classic buttons and checks for accidental swings or throws. It also plays to the 3D mound,
tests pitch names, icons and all four edges, pauses, delivers the selected
pitch and lets the idle clock expire. It uses a fixed clock and proxy models
for repeatability. Check timing and legibility on a real phone as well.

While playing locally, **press `L` on any menu screen** for the same check as an
overlay: chrome boxes in green, tap targets in blue, collisions flashing red.

v2's HUD and screens are DOM rather than a Phaser display list, so they have
their own gate:

```bash
npm run audit:v2-layout
```

It walks `#hud` and `#screens` at six viewports × six states — three in-game
plus the title, draft and result screens — and applies the *same*
`ui/layoutMath.ts` overlap predicates. The matrix is viewports rather than
content because v2 sizes everything off one `clamp()` in `tokens.css` — the
interesting sizes are the ones that pin that clamp at either end. It drives the
sim clock by hand, since a headless page throttles `requestAnimationFrame`.

The layout audit measures boxes; a second, cheaper gate watches the PICTURE:

```bash
npm run smoke:presentation [outDir]
```

It boots the real game, reaches each beat (waiting, delivery, pitch flight,
between) with the same hand-driven clock, paints real frames with synthetic
timestamps, and asserts which clip each principal is actually playing — the
batter in `bat_stance` holding a visible bat, the catcher crouched in
`field_ready`, the pitcher mid-`pitch_windup`. Screenshots and a `report.json`
land in `outDir` (default `.smoke/`). It exists because 1,857 state-level
tests stayed green while the painted game showed none of those things.

## Whole-game art review

The [art acceptance workflow](docs/v2/art-acceptance.md) covers the complete
scene, characters, parks, lighting, screens and action effects. It reuses the
existing sculpt ledger and keeps capture, critique and maintainer approval
separate.

```bash
npm run review:art                 # inventory, findings and HTML review board
npm run capture:art-benchmark      # local Vite + Chromium: desktop/phone, day/night
npm run audit:batting              # all 30 delivered kids: six actions, every authored frame, swings at 1.6/2.4/3.1ft
npm run audit:batting -- --check   # reject facing, palm gaps, arm jumps, shut elbows, palms in the body, slumped legs/neck, shaft hits
npm run capture:catcher            # all 30 as catcher: PITCH, PITCH_HERO, side, front boards → .art-review/catcher
npm run capture:catcher -- --clip=field_ready --ids=tank   # a before board, one kid
npm run audit:draft-stage -- --check  # the draft stage at 7 sizes: no card over a kid's face or feet, no clumped kids, card copy inside its frame
npm run review:art                 # include the newly captured evidence
npm run check:art-parity           # nonzero until every required review is approved
```

Install Chromium once with `npx playwright install chromium`. The capture owns
port 5187 (override with `ART_REVIEW_PORT`); it fails on missing full-page media,
proxy warnings, browser errors or an unreached at-bat outcome. It captures a
complete at-bat plus two seconds after the outcome at 30 fps, so allow several
minutes and disk space for motion sequences. Still images are lossless PNG;
motion frames are JPEG at quality 90. No visual approval is created.
Use `-- --profile=desktop-day` for a single-profile diagnostic; the report
correctly marks that partial benchmark incomplete. A full run replaces it.

The batting diagnostic owns port 5191 (`BATTING_AUDIT_PORT` overrides it) and
writes `.art-review/batting-diagnostic/probe.json`. It samples each delivered
stance at 0, 0.5 and 1 second through the production factory/director, using the
live game's plate transform. `--check` currently exposes ART-004; it is not a
required CI gate while the defect is open. Head direction and hand-bone offsets
are diagnostics, not proof of eye tracking, finger contact or complete motion
quality. Review each generated phase/action slot using the
[action review procedure](docs/v2/art-acceptance.md#action-review-procedure).

Open `.art-review/index.html` for the board; `.art-review/report.json` is its
machine-readable counterpart. `review:art -- --out=/absolute/path` changes only
the report output directory. Media remain linked to their receipt paths, so
share the report together with its media. The board lists uncaptured targets,
shows the existing character work by sweep, and allows motion scrubbing.
For live comparison, run `npm run dev` and use the same seeded review URL.
For a deployed animation review, open
`/v2/?anims=1&kid=<roster-id>&facecam=1&release=<deployed-commit>`.
The release value also versions model and animation requests, avoiding an older
cached rig after a deployment. The character-name button cycles the roster.

## Building & deploying (free)

```bash
npm run build     # type-checks, then outputs a static site to dist/
npm test          # run after building so bundle-size gates inspect dist/
npm run preview   # serve the built site locally to double-check
```

**Deployment is automatic via GitHub Pages.** A GitHub Actions workflow
(`.github/workflows/deploy.yml`) builds and publishes on every push to `main`:

```bash
git add -A && git commit -m "your message"
git push          # → Actions builds + deploys to https://srgirsky.github.io/recess-sports/
```

First-load caching: Pages/CDN can take a minute to reflect a push, and browsers
cache hard — hard-refresh (Cmd/Ctrl+Shift+R) if you don't see a change. Because
it's pure static files, there's nothing to provision and no running cost.

Two-device play also needs **no backend and no keys**: it connects browsers
directly over WebRTC using the free public PeerJS cloud broker, so the deploy
stays exactly this simple. Both games have it — 🔗 FRIEND on CLASSIC's title, and
🔗 PLAY A FRIEND under MORE GAMES in the new one. The two share room codes but
not rooms: both kids must be in the same game.

---

## How it's organized

```
src/
  main.ts            Phaser game setup + scene list (the "urls.py")
  config.ts          ★ ALL the tuning knobs: swing windows, innings, shake, audio
  scenes/            The "pages": Boot → Title → Draft → Game → Result
  data/
    types.ts         Character/Stats/... type definitions
    characters.ts    ★ The 30 kids (content — edit freely)
  art/               Draws each kid as flat-vector SVG (no image files)
  systems/           ★ Pure game logic (no Phaser) — draft, at-bat, innings, picklog
    audio.ts         Free code-synthesized SFX + voice (uses Web Audio / SpeechSynthesis)
    logic.test.ts    Headless tests for the pure logic
  ui/                Button, CharacterCard, MuteButton, effects (juice helpers)
  net/               Two-device play: pure wire protocol + the PeerJS session
  dev/               Dev-only pick-rate overlay
  v2/                ★ The three.js rebuild (separate game, /v2/)
    sim/             Pure, Node-runnable physics + field, in real feet
    render/          three.js layer — skeleton, proxy characters, clips, camera
    spike/           Review pages: LookSpike (art), AnimSpike (animation)
assets/v2/           Generated + delivered 3D assets (the rig, later the models)
scripts/v2/          The asset gates: glb read/write, exporter, validator, lints
```

★ = the files you'll most likely want to edit. (Architecture rationale: `docs/OVERVIEW.md`.)

## Handy things to know

- **Tune the feel** in `src/config.ts` — `TIMING` controls how forgiving the
  swing is (widen for younger kids), `PITCH_TRAVEL_MS` the pitch speed,
  `INNINGS` the game length, `SHAKE`/`RUNNER_TWEEN_MS`/`AUDIO` the juice.
- **Add/rebalance kids** in `src/data/characters.ts`. Stats are 1–10. The three
  signature kids use `ability` hooks (`never_strikes_out`, `calls_shot`,
  `unhittable_pitch`); everyone else is `none`.
- **Sound ships as static local assets** — six generated impact/crowd masters,
  commentator calls and one draft line per kid. Web Audio and browser speech
  remain graceful fallbacks. A 🔊/🔇 toggle (persisted) sits on Title/Game/Result.
- **See the "voting machine"**: on the title screen (dev mode only) press **D**
  to see which kids you've drafted most; **R** resets the tally.

## What's next

- A real backend to aggregate pick rates across all players
- Sculpt the other 29 characters in batches of five (Tank, Grizz, Sprout, Bubbles
  and Chip first — they retire the most shared hair, garment and accessory work)
- Eventually… the dinosaurs 🦖
