# Recess Sports — Overview

The deep-context doc: what we're making, why, and how it's put together. For the quick AI on-ramp see `../AGENTS.md` (`CLAUDE.md` symlinks to it); for run/build/deploy see `../README.md`.

> **★ THIS FILE IS THE PAST TENSE, and that is what keeps it from duplicating the
> briefs.** It owns the STORY: what we believed, what the symptom looked like,
> which change fixed it, and what it cost. The briefs own the RULE — imperative,
> present tense, and lint-checked to contain no `PR <n>` and no "used to".
> `scripts/measures.json` owns the NUMBER with its provenance, and a brief cites
> the record id rather than the value.
>
> So a finding lands here once and is *pointed at* from the brief for the tree it
> governs. Writing the story into a brief as well is the duplication that made
> the root brief 161 kB; `../AGENTS.md` § "Keeping docs current" has the full
> routing, and `scripts/AGENTS.md` has the discipline for the records.
>
> This file is **not** auto-loaded, so length costs nothing per session. Be as
> generous here as the finding deserves.

---

## The product

**A free web baseball game for little kids** (ages 4–8, centered on 6). You draft a team of 9 from 30 neighborhood characters, then play a short pitch-and-swing game against a CPU team.

### The real thesis: the characters are the product

The game is free because **its job isn't to make money — it's to tell us which of the 30 kids people love.** Every time a player drafts a character, that pick is tallied. Pick rates are a voting machine: whoever wins gets the toy, the shorts, the show, the sequel. The classic kids' baseball games found their breakout character by accident; we're building the instrument that finds them on purpose.

Two consequences for every design decision:
1. The **draft** is the most important screen — it's where the vote happens. Characters must be distinct and lovable at a glance.
2. Pick logging is a **first-class feature**, not an analytics afterthought. (Today it's `localStorage`; a cross-player backend is the obvious next step.)

### The World 1 cast (2026-11)

The thirty kids are now the **World 1 cast** — `docs/world1/kids-roster-v0.7.md`,
seven Tier 1 heroes and twenty-three Tier 2 neighborhood kids across ten
archetypes, fifteen girls and fifteen boys, each with a hook that is a habit or a
flaw and never a heritage. The sheet arrived after thirty kids had already been
drawn, voiced and sculpted, and it turned out to be the same product re-cast
rather than a second roster: its three load-bearing hooks were already in the
game under `nostrike`, `calls_shot` and `wheelchair_ace`. So the cast was
**re-cast in place**: every kid kept the id of the slot it took over, because the
id is the tally key, the album key, the model filename and the registry key,
and nothing else about a kid is fixed. `Character.recast` records who held each
slot and whether the delivered v2 sculpt still stands in; four slots flipped
boy to girl and draw the proxy until a sculpt against the new sheet lands. The
pick tally and the album are scoped to the cast rather than re-keyed, so the
storage keys the root brief names stay shared across v1 and v2. What the sheet
asks for that the game does not yet have — the sport hijab, the patka,
tzitzit, catcher's gear, the racing chair; Clutch, the Wobble, Heater, hit by
pitch, Zaya's silence — is scoped in `docs/world1/cast-scope.md`.

Re-casting thirty kids under fixed ids moved about forty roster-derived pins,
and two of them were not pins at all. The per-kid acting table in
`src/v2/render/performance.ts` was indexed by roster POSITION, so reordering the
file had every kid wearing a neighbour's direction and only the by-id tests
noticed; it is keyed by slot id now. And the play-clock sweep's runner fixture
is indexed too, which turned two fast runners into a slow one ahead of a fast
one and exposed a carrier throwing to the bag he stood on — a ~0 s flight that
dropped the ball exactly when the tag was due, pre-existing in a sixth of swept
plays. The self-throw is gone, and the honest long play that remained (the
defence taking its outs in sequence) re-derived the cap: `sim.playClock`.

CI then found what the local suite had not. Two full World 1 names on the
matchup plate ("JUNEBUG HALLORAN" vs "ROZ ACHTERBERG") plus the LOG button are
wider than a 390px phone, and the chip's column had no floor under its name
(`overflow: hidden` zeroes a grid item's automatic minimum), so the chip
collapsed to its portrait and the batter's name ran off the left edge. The
column floors at the name now, and a phone shows first names — which is what a
five-year-old calls a kid anyway. The layout audit's seeded album and season
needed the version bump the cast gave them. And the thirty-game checksum, one
test against a thirty-second budget that main's last green run had spent
twenty-two seconds of, is thirty tests and a fold — the drain sweep's shape —
so a slow runner cannot fail a sim that did not change.

**The first re-cast sculpt: Greta, November 11.** The four slots that flipped
boy to girl had no drawing of the new kid, so nothing could be sculpted; the
four sheets were generated in the roster's turnaround format and approved by
the maintainer the same day. Greta (`grizz`) went first because her sheet fit
the shared skeleton and Mars's did not — Mars had been drawn with older-kid
proportions, shoulders at 2.88ft on a figure whose shoulder joint is at 2.47,
and was sent back to be redrawn. Greta was built from her own sheet rather
than carried on Grizz's body, and scored by six independent critics across
six builds: 3/3/2/2/3/3, then 3/3/2/3/3/3, 3/3/3/2/3/3, 3/3/3/3/3/3 and
3/4/3/3/4/3 twice, with all nine `measure:fidelity` metrics inside tolerance
at every recorded round but one mid-fix build.
She ships at `needs-polish` like most of the roster, with her findings in the
ledger, and the slot stops drawing the stand-in. Three things the rounds
turned up are not hers alone: the analyser and the atlas generator read a
slot's sheet through the registry's slug, so a re-cast must edit the registry
first or it measures the previous kid's drawing; the dark notch at each toe
is the shared shoe builder's end cap, visible on every light shoe; and the
slot's animation take and direction card are still the previous kid's, which
is why she idles in Grizz's slump. The procedure is in the sculpt skill's
re-cast section.

**Mars followed on her second sheet.** Redrawn at the roster's proportions
(tee from z 2.51, head 36% of the figure), she fits the rig, and three
independent critics scored three builds 3/4/3/3/3/3, 3/4/3/3/4/3 and
3/3/3/3/4/3 — the last one dropping proportions a point on its own row scans,
because her mane hides the neck on the drawing and `measure:fidelity` cannot
take the five head metrics on either side. What it can take (the shoe band and
the stance) is inside tolerance, and her hair carries 65% of the drawing's
strand count, the most of any re-cast kid so far. The rig turned out to be
TALLER than her sheet at one place: the fixed shoulder joint puts her sleeve
roots above the drawn collar, and the notch that left beside the neck was the
"slate wedge" two critics filed until the shoulder line was raised to meet
them. She ships at `needs-polish`; the slot stops drawing the stand-in.

**The signature looks, in the classic game.** The maintainer's read of the
re-cast was that the kids did not reflect their stories, and he was right: the
re-cast had changed thirty names, taglines and stat lines and none of the
things the roster says you would know a kid BY. Twenty-five of thirty had no
behaviour of their own, and not one of the seven signature looks existed in
the art. The looks went in first, in v1: Fatou's sport hijab and Guri's patka
(which replace the hair layer rather than sit on it), June's too-big helmet
and choked-up bat, Sonny's chest protector, shin guards and skull cap, Ezra's
tzitzit, Mars's bat — standing beside her on the draft wall, because that is
where a kid is chosen — and Dev's chair redrawn as a cambered racing chair.
They ride a new optional `VisualParams.signature`, separate from `accessory`
on purpose: v2 switches on accessories and would have needed every part in
three places on day one.

**The first behaviours, in the classic game.** Eleven kids now do on the field
what their tagline says. They ride an optional `Character.quirk`, read in one
pure module (`src/systems/quirks.ts`) that every reducer asks rather than
rolling for itself, under one rule: a kid without a quirk gets the unmodified
value and never reaches an extra rng draw, so a game with none of the eleven
in it is the game it was. Winnie takes every pitch behind a zone 60% the size
of anyone else's, and the box drawn at the plate shrinks to match; Zaya goes on
her own about every other pitch and says nothing all game; Mars's perfectly
timed swing is a home run whatever was thrown; the three Clutch kids bat with a
slugger's power in their own moment and are flagged when it arrives; Kwame's
and Dev's pitches scatter; Roya throws about one ball in three, full power, to
a base nobody chose; Josie fouls weak contact back; Hattie's ball lands in one
place. Two of them take a choice away from the player on purpose — Winnie will
not swing and Zaya does not wait to be sent — because that is the whole of who
they are. A second batch followed: Sam takes every ball and is hit by four in
ten of them, Rafi's only card is the bunt, Lu throws one pitch, Ezra never
throws a fastball, and Bao's pitch takes half again as long to arrive. A third
batch gave the last nine theirs, so every kid on the wall now plays to a
tagline: Jay's first fastball of each half is the Heater, at twice the stamina,
and no relief button exists while he is on the mound; every pitch of Roz's
arrives early; Musa has one pitch, which wobbles four times in ten and floats
the other six; Sonny and Greta never roll for a drop, and Sonny reaches
further than anyone; no tag, caught-stealing or pickoff ever lands on Ollie,
though a ball that beats him to a bag still retires him; Rudy and Amir throw
half again as hard, never wild, and straight at the bag from the outfield
instead of to the cutoff man; and Yaz's ball vanishes halfway to the plate,
with whatever she touches going up a band. Two rules about teams closed
the sheet: siblings drafted together are each one better at everything, and
Ezra is not there for Friday's game of Recess Week, where a kid from the block
fills his slot. The draft card names each behaviour on a chip. The
numbers are guesses: the cast sheet cites an Archetypes document
this repo has never held. What is still unbuilt is listed in
`docs/world1/cast-scope.md`.

**The same behaviours, in the 3D game's sim.** November 2026: all twenty-five
kids, the sibling bonus and the story positions play in v2. They landed
behind a flag and went on for everyone on 2026-11-14 (`GameSpec.stories`). v2 could not import v1's module (it is
not one of the sim's five) and should not have copied it: v1 states outcomes
(a travel-time multiplier, a band bump, a ball chance) and v2 derives them, so
`src/v2/sim/quirks.ts` changes only what the plate model takes as input: the
menu an arm picks from, the definition a pitch flies with, the size of the
release error, whether a batter offers, the zone he is called against, his
power this pitch, and later a fielder's hands, reach and arm and a runner's
jump. Two kids are the exception because their sheet line is about where the
ball goes: Hattie's lands in one place and Mars's perfect swing is gone. Almost every number is still a guess, and the first set doubled scoring
while every kid's own test passed; what holds them now is a gate on the whole
game's shape, not on the kid. The scope page has the per-kid table and what
is still missing.

### Design pillars (ages 4–8)

- **Minimal reading.** Icons, color, and voice over text. A 6-year-old who can't read should be able to play.
- **Icon/voice-forward.** Stats shown as bars/pips; callouts spoken; feedback is visual (pops, shakes, runners).
- **Short games.** Two innings (plus at most one bonus inning on a tie). Fast to start, fast to finish, easy to replay.
- **Forgiving but skillful.** Timing is the skill (see below); stats add character flavor; the timing windows are wide enough for little kids and tunable in `config.ts`.

### Roadmap

- **Phase 1 (now):** 30 kids on a diamond. Draft → play → result. Collect pick data. *This is what exists.*
- **Phase 2:** Turn the pick-rate winners into toys/shows; a real backend to aggregate votes across all players; more characters, richer art, sound.
- **Phase 3:** The wild stuff — e.g. drafting a T-rex. Deliberately held back so Phase 1 lands as "a real baseball game," not a novelty.

---

## v2 — the 3D rebuild (in progress, at `/v2/`)

v1 ships and works, but two things were not fixable by iterating on it, and they
turned out to have the same root cause: **it was never modelled at real scale.**

**1. The art could not stop looking flat.** `art/projection.ts` is 87 lines of
affine trapezoid pinch — no z, no perspective divide, no lights, no shadows. The
measurement records had already said so out loud: `geometry.projectionType` sat
at permanent `known-drift` because *BB's field is true perspective and ours is
affine*, and `geometry.fieldScale` was stuck at 34.0% against a measured 41–42%
because four layout constraints pinned the single `ZOOM` scalar. Neither is
reachable inside an affine projection, at any amount of tuning.

**2. The balance problem was geometry, not tuning.** Convert v1's field to feet
(its 179.64px basepath read as 60ft ⇒ 2.994 px/ft) and centre field sits at
**89ft — 1.49 basepaths** where Little League is 2.5–2.9, with the fence at 1.75
against a real 3.1–3.4. The outfield was half as deep as it should be and the
outfielders stood where a deep infield belongs. That is why BABIP went 0% → ~7%
against baseball's ~30% across three rounds of speed retuning and an invented
cutoff relay: **you cannot create an outfield gap when there is no outfield.**

A happier check pointing the same way: BB2001's measured pitch corridor of
1227ms over a 46ft mound is **25.6 mph** — exactly a 7-year-old's fastball. The
instrument and the real-units decision agree independently.

So v2 rebuilds on **three.js + real feet**: 60ft basepaths, 46ft mound, ~200ft
fences, a ball with real gravity, quadratic drag and Magnus spin integrated RK4
at 240Hz, and bat-ball contact that produces exit velocity, launch angle and
spray from *where and when* you swung — replacing v1's categorical
grounder/liner/fly roll. Hit rates then **emerge** instead of being tuned.

All HUD and menus become HTML/CSS over the canvas, which deletes the entire
measure-then-place layout apparatus (CSS Grid + one `clamp()` scalar does what
`solveRow`/`solveColumn` computed by hand) and makes v1's "any tap swings the
bat" gotcha class structurally impossible.

**v1 stays live and untouched throughout.** Both games build from one Vite
config; the votes (`recess_pickcounts`) are shared so the voting machine never
loses continuity. See `AGENTS.md` § "Which tree am I in?" for the split.

### What the renderer change buys, concretely

Two of v1's permanent `known-drift` records **close**, and they close in a unit
test rather than by eye. A real `PerspectiveCamera` has independent elevation,
distance and FOV where the affine projection had one pinned scalar, so
`render/cameraCues.ts`'s `FIELD` rig is *solved* rather than chosen — 40°
elevation, 155ft, 46° FOV — and `cameraCues.test.ts` projects the four bases
through its matrix to assert the measured foul slope (1.197–1.241) and basepath
framing (41.4%) directly. No pixels, no screenshot diff.

### The finding that came out of doing it

Real units made two *previously compatible* records arithmetically
contradictory. BB2001 draws a kid at **0.205 basepaths** tall; a real 4ft child
on a real 60ft basepath is **0.052**. Matching BB's character presence at BB's
field framing needs a **fourteen-foot kid** — taller than the wall they rob home
runs at. BB could do it because its field was a painted backdrop with no physics
behind it; we cannot, because real gravity over real distances *is* the balance
fix. Recorded as `render.characterPresence` in `scripts/measures.json`, and
resolved by splitting the wide camera (a conforming `FIELD` establishing shot, a
closer `PLAY` rig the game actually lives in) plus a render-only 1.6×
exaggeration that never touches the sim. This is the measurement discipline
doing exactly what it is for.

### Status

**Stage 0 (the Look Spike) is done** — the park in 3D at kid scale, toon-shaded
with inverted-hull outlines under the brand's upper-left key light, action-fitted
shadows, 18 proxy characters, at 60fps / 52 draw calls / 98k triangles against a
budget of 90 / 180k. Proxy characters are built from primitives on the *same*
canonical skeleton the commissioned models bind to, driven by the `VisualParams`
already authored for all 30 kids — so they are simultaneously the acceptance test
for the skeleton spec and the reason no engineering work is ever blocked on art.

**The animation contract is executable** (2026-07-30). The commission brief for
the shared clip library (`docs/v2/animation-brief.md`) cited four acceptance
gates, three of which did not exist: `npm run validate:models`, the
`skeleton_recess_v1.glb` it tells you to send with it, and any way at all to
*watch* a delivered clip. All three exist now. `src/v2/render/clips.ts` is the
43-clip contract in code and the two markdown copies are parsed and checked
against it; `scripts/v2/validate-models.mjs` rejects a delivery on bone order,
bind-pose drift, height band, root motion, off-grid frame rate, unclosed loop
seams, measured body travel and derived marker frames — and every one of those
rules has a test that deliberately breaks something and demands the specific
rejection, because a rule that never fires is indistinguishable from no rule.
Crude **procedural motion** covers all 43 clips and is exported into the shipped
shared GLB, so the real delivery path runs today rather than waiting on a
commission. A future acting pass replaces that file clip by clip, with the
in-bundle procedural clips retained only as load-failure fallbacks;
`/v2/?anims=1` is where both get reviewed. The Look Spike's defence now crouches in `field_ready` and
its batter takes a stance instead of standing in bind pose, and the animation
costs essentially nothing: 18 mixers measured at **0.063 ms/frame**, 0.4% of a
16.7 ms budget, with the scene at 56 draws / 109k triangles against 90 / 180k.

Writing it surfaced the kind of error the measurement instrument exists for.
**The canonical rig was 3.400 ft while claiming 4.0** — 15% short, and below the
3.6 ft floor of the height band the same file defines for everyone else —
because nothing ever summed the bone table. The proxy was shorter still (3.105
ft drawn), which quietly made `render.characterPresence`'s "~5% of frame height"
really 3.9%. It mattered because that number was about to be printed at the top
of a commission brief, and stride length, foot plants and dive travel are all
authored in absolute feet against the rig the animator is handed: a 3.4 ft rig
buys 35 clips whose every distance is 17% wrong, discovered after the invoice.
Fixed, and now pinned by a test that asserts the sum exactly and the drawn
bounding box within 2% — see `render.rigHeight`.

**Then the same instrument, pointed one layer down at the DRAWING rather than
the bone table, found four more** (2026-07-30). The bounding-box test measures a
single point of a single bald fixture, so it stayed green over a head drawn at
37% of body height against a brief that says 32%, a torso 0.49 ft tall and 1.18
ft wide (an ellipsoid axis handed a length where the API wanted a scale factor),
0.228 ft of open air where the neck goes — nothing was bound to the `Neck` bone
at all — and 44 of 44 hair × accessory combinations measured by nothing, which
hid an afro standing 14.2% of a body above the crown and a `spiky` whose cones
sat inside the skull, collapsing one of eleven silhouettes onto another. The
proxy is not disposable: it is the acceptance test for the skeleton spec, the
permanent LOD3, the load-failure fallback, and until models land it is the only
character anyone sees — so "readable silhouette", the presence
`render.characterPresence` says must come from design rather than size, was the
one term that was measurably wrong. Fixed and pinned across every style, and the
proxy now carries a facing cue (eyes, brows and a nose, never a mouth —
expression is a texture on the delivered models) because a featureless head is
rotationally ambiguous at 40 px, which is precisely the size the review page
judges at. The neck and the face cost 512 triangles a kid (2,936 → 3,448, +17%);
the Look Spike measures 46 draws / 93.3k triangles against the 90 / 180k budget.
See `render.proxySilhouette`.

**And the face was itself half invisible** — a different error class, found by
trying to add one more feature to it. The bbox tests measure the silhouette's
outside, so a feature swallowed by what is in front of it changes nothing they
look at: the afro was a single convex ball that covered its kid's entire head
(zero pixels of skin), the glasses sat 0.37 radii above the eyes and 0.011 radii
proud, and every feature was placed at an absolute depth while the skull's own
depth scales with head width, so a brow is swallowed on the widest four kids.
Features are derived from the skull surface now, a wide hair style carries its
silhouette and its hairline as two parts rather than one, and the visibility
question is asked by casting rays along the real play camera and checking which
part owns the frontmost surface — keyed on part identity, never colour, because
the nose is skin-coloured on a skin-coloured head. The review page was also
standing the kid with its back to the camera. See `render.proxyFace`.

**The character pipeline is consumable** (2026-07-30). The asset contract's §4
described a file nobody had produced and a runtime that could not have loaded
one: nothing under `src/v2/**` imported a `GLTFLoader`, `perfTier.lodBias` was
read by nobody, and the `MaterialRegistry` written for the four material slots
had never been handed one. `checkCharacter`'s rules had only ever seen two
synthetic fixtures built to fail. All of that is now live: a delivered
`kid_<id>.glb` loads through one Draco/KTX2-configured loader, switches between
its three LOD nodes at distances DERIVED from apparent pixel size, rebinds its
material slots onto the toon shader, takes the drafting team's colour as a
multiply on `M_Uniform`, swaps expressions out of the `face_atlas`, and degrades
to its proxy — as LOD3, and as the fallback on any failure — with `?proxy=1` to
force the comparison. `npm run export:proxy-kid` writes contract-legal stand-ins
from the proxies themselves, so the gate and the engine were both exercised
against real files before any art exists; the same move `proceduralClips.ts`
makes for animation.

Two things surfaced that only a running frame could. **A `.glb`'s joints are
siblings of its meshes**, so lifting the LOD nodes into a new group orphaned the
skeleton: thirteen characters reported a mesh, a LOD level and a shadow caster
each, and drew nothing at all. The unit tests could not see it — the scene graph
was correct in every respect they knew to ask about — and the readout said
"drawn 13 model / 0 proxy" over an empty field, which is exactly the failure the
review page's model-vs-proxy census exists to make visible. And **a delivered
model costs up to 8 draw calls where a proxy costs 2**: 13 models measured 122
draws against a budget of 90, while halving triangles. Neither number was wrong;
`ProxyCharacter`'s "the 2-draw-calls-per-character the perf budget allows" was
simply a fact about proxies that read as a fact about characters, and the 90 has
never been re-derived against a scene with models in it. Recorded as
`render.characterDrawCost` with the three ways to close it, rather than shipped
quietly over budget.

The roster production pass below closes that recorded drift without dropping
outlines or changing the asset contract. First-party deliveries keep the four
named slots in each GLB but mark their compatible vertex palette; at load time
the team tint is baked and all four primitives merge into one skinned colour
pass plus one merged hull. The same 13-model foreground review now measures
**66 draws against 90**, exactly matching 13 proxies, while using 58.5k rather
than 149.6k triangles.

**The sim core has started, and the first thing it needed was a fence** (2026-07-31).
`src/v2/sim/` was two files — unit conversion and field geometry — and 477 lines
against the render tree's 8,792. There was no ball, no integrator, no contact
model, no `Rng`; `G` was defined and used by nothing, and the four venue physics
fields (`rollFriction`, `wallRestitution`, `bounceMult`, `obstacles`) were
authored, tested, and consumed by nothing.

Step one is `sim/rng.ts`, and the interesting part is not the generator. v1's
most expensive determinism bug is that every `add.text` draws a UUID from
`Math.random`, so creating, removing or reordering **any** Text object shifted
the whole seeded stream and broke the goldlog. The lesson usually taken is "keep
cosmetics off the rng"; the deeper one is that a **single global stream makes
call order part of the contract**, so an unrelated change cascades and the
fingerprint reports a difference that means nothing. `fork(label)` derives each
substream from `(root seed, label)` and never from the parent's position, so
adding a draw to one cannot move another — the failure class is deleted rather
than avoided. `normal()` is deliberately absent: every textbook sampler needs
`Math.log`, which ECMAScript specifies as implementation-approximated, and a
fingerprint that depends on it goes red on a V8 bump and reads as somebody's bug.

The other half was the gate. `purity.lint.test.js` existed but its pure-systems
whitelist held **29 names**, among them `geometry` — v1's 960×640 screen pixels —
along with `liveplay`, `atbat`, `fielding`, `mode`, and six modules that touch
`localStorage` or Web Audio. The file's own header says its job is to stop pixels
leaking into the sim, because real feet *are* the balance fix. It was harmless
only because it was **vacuously satisfied**: nothing in the sim imported any
system at all, so the fence had never been leaned on, and a wish list would have
become a hole the moment sharing started for real. It is now five names, each
re-derived rather than asserted — a whitelisted module must itself be
browser-free, `Math.random`-free, and value-import only other pure modules,
because naming a module "pure" is a claim and nothing was checking the claim.
Type-only imports get their own wider lane (they erase, so they cannot carry a
constant), and a new one-way rule means nothing outside `src/v2/**` may import
v2 — which is what actually guarantees a v2 edit cannot reach v1's bundle, where
before there was only care. Every one of the six new rules was verified by
breaking the code it rejects and demanding the specific failure.

**The ball is real, and it answered the balance question before anything could
be tuned around it** (2026-07-31). Gravity, quadratic drag and Magnus spin,
integrated RK4, with collisions resolved by BISECTION rather than step size.
The coefficients are not invented: they are Nathan's published Trajectory
Calculator fit, read from the paper rather than recalled — `C_D = 0.297 +
0.0292·(ω/1000rpm)` and `C_L = 1.120·S/(0.583 + 2.333·S)`. Two happy
consequences fell out. Both forms are pure arithmetic, so the plan's committed
interpolation tables — there to keep the future determinism fingerprint stable
across V8 versions — turned out to be unnecessary, and a lint now keeps the
per-step path that way. And `K = ½ρA/m` folds air density, cross-section and
mass into one number that Nathan also publishes, so deriving it validates all
three at once: we get 5.4929e-3 against his 5.509e-3, and the 0.29% is *his*
rounding (his Eq. 9 normalises on 0.0767 lb/ft³; 1.225 kg/m³ is really
0.076482). Feeding his rounded density into our own formula reproduces his
constant exactly, which is what makes that a bookkeeping note rather than a
discrepancy.

Two things the measurement found that the design doc had asserted. **240 Hz is
not an accuracy choice.** RK4 here is fourth order — measured error ratios 16.20
and 16.13 per halving against a textbook 2⁴ — and accuracy *saturates at 60 Hz*,
where a flight lands within 3e-9 ft of a 15360 Hz reference. 240 earns its place
for phase (4×60 = 2×120, so the renderer's interpolation remainder is exact) and
for collision sampling, and the comment now says so. Getting there also cost a
test: the first convergence check compared 240/480/960 Hz and returned a ratio
of **zero**, which read as a broken integrator and was really a broken test —
at those rates the discretisation error is already at the double-precision
floor, so it was measuring rounding. The same class of error as
`pace.pitchCorridor`'s "the tolerance was the noise".

**And the plan's number-one risk turned out to point the other way.** It was
written as "every ball is a home run" — MLB-shaped exit velocities over a 200 ft
park. The integrator alone says the opposite: clearing the park's shortest fence
takes **57.5 mph** of exit velocity and its centre field takes 62.5, while
published youth guidance puts 8-and-under at 45–55 mph *off a tee* with game
exit velocity 5–10 mph lower. A real four-to-eight-year-old hits 35–50 mph and
clears nothing. That is v1's problem exactly inverted: v1 had no outfield so
every ball was an out; v2 has a real outfield and real kid strength, so nothing
leaves the yard. The resolution is a game-design decision and is recorded as
one — **the power stat earns it**: the fences stay, and PR 4 maps power 1→10
onto roughly 35→60 mph, so only genuine sluggers clear the short parts, the
park's 212 ft centre stays out of reach for everyone, and the sandlot's 150 ft
porch becomes the cheap-homer park its own data file already intends. Shrinking
the fences was the obvious alternative and loses more than it gains: it drags
`FIELD_POSITIONS` in with it and returns the outfield to about two basepaths,
which is the thing v2 exists to fix. See `sim.carryVsFence`.

The measurement schema grew a required field to hold all this. Every record now
declares `reference` — `bb2001 | baseball | physics | derived` — because
`conformed` had quietly begun to mean three incompatible things, and the failure
that invites is specific: somebody eventually conforms a game for four-to-eight-
year-olds to MLB's strikeout rate and every gate in the file agrees with them.

**The ball now bounces, rolls and caroms** (2026-07-31), which finally gives
`field.ts`'s venue physics fields a consumer and `fenceIsConvex` its first
actual caromed ball — the convexity had been asserted for three months on the
stated grounds that it "guarantees a caromed ball always reflects back INTO the
field", with nothing ever testing the consequent. It does now, across every
venue, every spray angle and every inbound heading.

The impact model is derived rather than looked up: solving the impulse problem
for a sphere gives the grip impulse `(2/7)m|u|` and `v' = (5v − 2ωR)/7`, and the
minus sign is the part memory gets wrong. Two results are worth stating because
both look like bugs and are not. **Topspin accelerates the ball off the bounce**
— measured 12.21 → 12.92 ft/s — because friction converts rotational energy into
translational; the first version of the test asserted that speed never increases,
failed on exactly that case, and was itself the error. The invariant is energy.
And **backspin does not bounce a baseball backward**. It does in the model, but
only above about 2900 rpm; at real batted-ball spin a chopper is slowed hard
(20 → 7.4 ft/s) and keeps going. The catchier claim was in the first draft of
the test name, and measuring it is what took it out.

**And the sim contradicted the venues.** The blacktop has by far the lowest
rolling friction and in isolation rolls a ball 3.6× as far as shaggy grass — but
end to end it comes to rest *shortest of the three*, because its restitution is
also the highest, so the ball spends its energy bouncing instead of rolling and
every landing takes forward speed out through the grip. `data/venues.ts` calls
it "hot asphalt — the ball SPRINGS" and means it as the fast park. A surface
cannot be both the springiest and the fastest; v1 only held both because its
bounce and roll multipliers were independent renderer knobs with no physics
between them. Recorded as `sim.venueRollFeel`, a `known-drift` with the ratio
pinned, rather than resolved by quietly editing a constant until the assertion
flipped — which is the failure mode this whole apparatus exists to catch.

One happier surprise: the ground restitutions were hand-authored months ago, and
a published band turned up for them. Brosnan & McNitt's Pennbounce work at Penn
State measured baseball COR on infield surfaces at **0.4–0.6**, tracking surface
hardness. The park's mown grass lands at 0.50 and the sandlot's shaggy grass at
0.40 — both inside it — while the blacktop's 0.65 falls outside, correctly,
because asphalt is not a turf surface. Somebody's guesswork, checked against real
literature after the fact, and it held.

**Contact is real, and the home run survived** (2026-07-31). A swing now produces
an exit velocity, a launch angle, a spray and a spin, and hands them to the
integrator — replacing v1's `buildLaunch`, which rolled a *category*
(grounder/liner/fly), looked the distance up in a table, and decided the home run
at the moment of contact. There, whether a ball left the yard was an input.

The physics is an identity rather than a fit. Nathan's
`v_f = e_A·v_ball + (1 + e_A)·v_bat` is exact for any ball, bat and collision
model, so it is asserted symbolically; and `e_A` is itself derived, from
`(e − r)/(1 + r)` with `r` the bat's recoil factor. That last relation is what
makes a child not a small adult: a light bat recoils more, so `e_A` falls from
about 0.20 at an adult's effective mass to 0.098 at a youth bat's. No fudge
factor appears anywhere. The check with no free parameter at all is the tee: off
a tee the pitch contributes nothing, so exit velocity is `(1 + e_A)·v_bat`, and
bat speeds of 40–50 mph give 44–55 — against a published 8-and-under tee band of
45–55. A physics identity and a coaching benchmark, agreeing.

**And `sim.carryVsFence` is closed.** The power stat maps to a bat speed (35–53
mph, which is published Little League data carried down to four-to-eight-year-
olds) and the collision turns that into carry. Measured over the real roster: 3
of 30 kids can clear the park's 185ft line, 12 of 30 can clear the sandlot's
150ft porch, and **nobody** reaches the park's 212ft centre. Exactly what the
record's resolution said it should be, with the fences untouched — which was the
point. An earlier band cleared the line by *one foot*, a number that reads as
success and behaves as failure once contact quality takes its cut; widening it
was a reviewed decision, on the record.

Three bugs shipped through the demo rather than through review, and all three
are the same shape — a solve that compensates for an error and hides it. Aiming
the pitch straight at the plate put it **26 feet underground**, because the
measured 1230ms is a flight *time*, not a release speed, and a 1.23s flight over
46ft falls 24ft on the way. Fixing that by solving for the release exposed the
next one: the crossing height is not monotone in elevation, so a plain bisection
returned a near-vertical lob that took 2.7s and crossed 170ft low. And with the
solve working, **every spin axis was inverted** — the fastball's "backspin" sank,
the curve rose while breaking toward first — and nothing caught it, because the
solve simply re-aimed and the ball still arrived exactly where it was sent. Only
the lateral break shows it, which is why a test now asserts break *direction*.

One correction to an earlier one, too. `bounce.ts` had recorded Kensrud, Nathan
& Smith's finding that a gripping ball spins "up to 40% greater than would be
obtained by rolling contact", and applying that here **double-counts**: their
measured ceiling of 3500 rpm sits at the rolling limit itself, not 40% above it,
so the 40% is normalised against something the abstract does not state.
Multiplying by 1.4 put a kid's batted ball outside the band the paper measured.
The derived rolling limit is used instead, and the enhancement is recorded as
pending rather than guessed at.

Finally, an open record got much heavier. Nathan's drag fit is verified over
60–110 mph. The roster hits 43–61, so **27 of 30 kids** (29 before the World 1 re-cast) put batted balls below
the floor of the band the fit was measured in: essentially every ball this game
will ever simulate is an extrapolation past the edge of the measurement, and the
statistical harness will be measuring BABIP straight through it.
`sim.aeroModelLowSpeed` has had its significance raised rather than being quietly
leaned on.

**Fielders and runners now exist, and a gap ball is finally a hit**
(2026-08-01). The headline was meant to be one speed function — `defense.fielderSpeed`
records v1's `FIELDER_SPEED` drifting to 2.48× runner speed across five retunes,
because fielders and runners each had a constant, and its conclusion was that "a
kid does not get faster by putting a glove on". Here there is no fielder speed to
drift: `athletes.ts` has one function per physical quantity and both callers call
it, with the purity lint asserting that textually *and* functionally, over all 30
kids and the whole 1–10 stat range rather than only the values the roster happens
to use.

Two larger things turned up while building it, and **neither had a measurement
record anywhere.** v1's `LIVE.CATCH_RADIUS` is 34px — **11.36 ft** at its own
scale, a four-foot child catching a ball eleven feet away, with a dive reaching
21.4. Area goes as r², so a v1 fielder covered **14.3× the ground a real kid
can**, which is a large part of why "every ball a fielder reaches is a putout"
and is nowhere in `defense.*`. And v1 CLASSIC throws at 9.65× runner speed
against a published youth band of roughly 2.9–4.1×; v1 KID, the one mode that
actually produces base hits, throws at 4.60×, which makes its playability an
explained result rather than a coincidence. Both are now records
(`sim.catchRadius`, `sim.throwSpeed`), the second anchored on published youth
throwing velocity because the BB2001 measurement is blocked on a play the capture
does not contain.

The sprint model is the nicest piece of arithmetic in the tree. `pace.homeToFirst`
measures 4200ms over 60ft, but **a leg time constrains a (top speed, acceleration)
pair, not either one** — v1 resolved that by assuming no acceleration at all and
running every kid flat at 14.29 ft/s. The second constraint comes from published
child peak velocity (~18 ft/s), and the acceleration is then *solved*:
`T = 2·(4.200 − 60/V)` = 1.736s, i.e. 10.37 ft/s². The measured leg comes back out
at 4200ms exactly, which is circular — but the *other* number the solve produces
was free to be absurd and is not, and that is what makes it conformed.

Three things went wrong in ways worth keeping. A glove modelled as a **sphere at
chest height** gives a ball lying on the ground 0.84 ft of horizontal reach, so
every routine grounder became a chase to the wall while the election insisted the
shortstop had cut it off; he had, he just could not bend over. The election
itself **left the reaction time out of the journey**, electing a kid whose 1.42s
cut-off included 0.46s of standing still — invisible in any fielder's position,
findable only by running the election against the pursuit it predicts. And the
throw's arc is closed-form through a half-angle identity so the file needs no
trig, which means an arm has a *range*: centre field to first is 129.7 ft and 27
of 30 kids cannot make it, so **the cutoff relay stops being a mechanic and
becomes what happens when nobody can reach the bag** — where v1 had to invent
`LIVE.RELAY` and gate it on a hand-picked depth, because at its geometry throw
distance could not discriminate at all.

One claim in this work was **wrong and is recorded as wrong**. v1's cut-ahead
gate is a fixed 400ms compared against ball-clock times, and
`defense.chaserElection` says it "cannot be speed-neutral by construction"; the
obvious fix is to express it as a ratio, and the first draft of this PR asserted
that doing so removed the drift. Measured on identical inputs over 215 launches
at three defence speeds: the ratio gate drifts 7.4pp and a fixed 0.40s gate
drifts 7.4pp. They are the same. What moves the override rate is which fielders
can intercept *at all*, which no gate form touches. The ratio stays for a smaller
and honest reason — it is dimensionless, so no future retune can leave a unit
stale — and `sim.chaserElectionGate` records the measurement instead of the hope.

The outcome is the thing the rewrite was for, and nothing was tuned to produce
it: at 31 mph a grounder is an out at every one of fifteen spray angles, at 42
mph it finds the holes, and at 55 mph it gets through. A ball into the true LF–CF
gap is a hit — `defense.fielderSpeed.notSufficient` measured v1's as "out by
897ms" — while a routine grounder to short is still an out by 302ms. Run
`npm run sim:trajectory` to see the table.

**The play reducer, and the answer** (2026-08-01). `src/v2/sim/play.ts` steps a
batted ball, nine kids and up to four runners to an outcome — CPU-driven on both
sides, with human steering, the dive verb, tag-ups and steals deferred to the
game loop that will actually have a player in it. It replaces a test-only
harness that stepped one chaser against one runner and declared its own bias:
*"every one of those omissions makes the DEFENCE look better than it will be, so
a hit here is a lower bound on a hit."*

**A ball into the gap is a double.** `defense.fielderSpeed.notSufficient`
measured six plays in v1 and every one was an out at first — the true LF–CF gap
by 897ms — and concluded the cause was structural. Through the real reducer:
the gap balls are doubles, the slow roller to third is still an out, and a
grounder through the 5–6 hole is a single. And the shape underneath it is the
thing the rewrite was for: a 31 mph grounder is an out at 12 of 15 spray angles,
a 42 mph one at 3, a 55 mph one at 2. **Nothing was tuned to produce that.** It
is not BABIP — grounders only, no strikeouts, uniform sprays — and
`sim.gapBallOutcome` says so at length, because the number is tempting.

The relay stopped being a mechanic. v1 had to *invent* `LIVE.RELAY`, gated on a
hand-picked 1.39 basepath legs, "because throw DISTANCE provably cannot do this
job". Here an arm has a range: centre field to first is 129.7 ft and 23 of 30
kids (27 before the World 1 re-cast) cannot throw it, so a cutoff man is what happens when nobody can reach the
bag — 16% of plays. v1's **look-back rule**, which concedes a base so the relay
buys anything, was deliberately *not* ported, and the outcome says it was not
needed: that rule is a statement about v1's geometry, not about relays.

Two v1 constants died rather than converting. `RUN2.TAG_RADIUS` is 26px = **8.7
ft** — a tag from nine feet — and there is no tag radius here because a tag is a
glove touching a runner, which is the same `reachFt()` the catch uses.
`RUN2.SAFE_RADIUS` is gone outright: v2's runners are leg-parameterised, so
`isSettled(r)` *is* standing on the bag. v1 needs a radius because it has to ask
geometry a question the state already answers.

**Six bugs, and the useful thing is how each was found.** A ball skipping
through the infield counted as *in the air*, so the election chased individual
hops and the pitcher fielded a grounder forty feet behind the shortstop. The
election charged every fielder a fresh standing-start ramp on each re-read,
saying a running kid was 0.87s slower than he was — so the shortstop *would not
charge*, and settled for meeting the ball fourteen feet deeper; that one was
worth seven of fifteen outs on the soft-grounder sweep by itself. `startLeg` has
no occupancy check and the reducer did not add one, so two runners stacked on
second — which does not look like a baserunning bug, it looks like a runner
**vanishing**, and only the accounting sweep could see it. And the first version
of the "one ball implementation" test compared `stepLooseBall` against
`traceLooseBall`, which is a *loop over* `stepLooseBall`: it asserted a function
equals itself and stayed green when the physics was deliberately broken.

The play clock is the one thing v1 has and v2 makes mean something. v1's
`MAX_PLAY_MS` is "NOT measured — scaled with `RUNNER_SPEED`", and nothing there
asserts a legitimate play stays under it, so the cap quietly became the way some
plays ended. Here the longest of 180 swept plays is 12.38s against a 20s cap and
**zero reach it** — `sim.playClock` exists to keep that true.

**The at-bat and the game loop** (2026-08-01). v2 plays a whole game headless —
`npm run sim:game` prints a line score, a box score and a play-by-play — and the
five shared `systems/` modules finally do the job the purity lint has been
guarding for three PRs. `inning.applyAtBat` owns the count, the walk and the rule
that a foul is a strike but never the third; `gameflow.decideAfterHalf` owns
extras; `stats.foldStats` owns what an at-bat is. None of it is restated in v2.

**The strike zone was the third v1 constant with no units, and the purest of the
three.** `LIVE.CATCH_RADIUS` was 34 pixels, which converts to a wrong number of
feet (11.36). `RUN2.TAG_RADIUS` was 26px, likewise (8.7). But `PLATE_ZONE` is
`{ W: 96, H: 100 }` in "plate coords" — a space mapped to the screen at ~1.8×
and related to the field by *nothing at all*. It is not a wrong size; it has no
size, because v1 never needed the zone to be a place. v2's is the rulebook's:
17in of plate plus a ball each side (19.9in wide), knees to the letters as
fractions of the batter's height (16.3in on a four-foot kid). And the umpire asks
the **trajectory** — a curveball that breaks out of the zone is a ball because it
broke, where v1 sets `inZone` on an aim point before the ball has gone anywhere.

**One judgement error, two behaviours.** v1 gives the CPU batter five constants
describing an outcome distribution — ball chance per band, a chase rate, a swing
band rolled off the stat. A hitter doesn't have five faculties, or two. Give him
*one* misjudgement of where and when the ball will be, sized by his `contact`
stat, and the rest falls out: he swings when he **believes** it is a strike, so
chases and takes are consequences; and the same error in time becomes the timing
error `contact.ts` already grades. A better-contact kid chases less *and* times
better, and there is no chase rate or whiff rate anywhere to tune apart.

**That noise failed silently first, which is the useful part.** `Rng` still has
no `normal()` — every sampler needs `Math.log`, which is banned — so the new
`bell()` is the Irwin–Hall sum of three uniforms: bit-stable, and **bounded at
±3σ**. Bounded support is a feature and a trap. At the first draft's sigma a
swinging strike needed 2.5σ, and the measurement over 4,000 pitches was **zero
swinging strikes at every contact stat** — not rare, none. A game where nobody
can swing through a pitch is a missing mechanic, not a bad tuning, and a bounded
noise turns "unlikely" into "impossible" without saying so. The band is now sized
against the contact window, and a test asserts the *relationship*.

**And `isFair` had no caller.** `field.ts` has exported it since it was written,
and `play.ts` stepped a ball, caromed it, relayed it and settled it without ever
asking which side of the line it came down on. Every batted ball in v2 was fair;
the foul ball — a third of the pitches in a real plate appearance — did not
exist. It does now, at first touchdown and at the fence, so a ball hooked over
the pole is a foul rather than a home run.

**Two performance findings, because PR 8 has to run 50,000 plate appearances.**
The pitch's release solve is a secant over a bisection — **13.6ms**, three
hundred and fifty times the flight it produces, or forty-nine minutes for PR 8's
200,000 pitches. The fix was not a faster solver but a better model: a pitcher
aims at a **spot**, and his execution error lands on his release rather than his
intention, so the solve is a property of (kind, arm, spot) and is memoised. And
the play reducer was **re-tracing** the ball on every re-read, when the ball
obeys the same physics from one tick to the next and the trace is identical —
what changes between reads is where the *fielders* are. Together: 1.7s per game
to 0.14s, and PR 8's 50k plate appearances from unusable to 113 seconds.

**And for four months that solve quietly inverted the pitching stat
(fixed 2026-11-13).** The outer half was six secant steps over release speed.
Below about 39 ft/s nothing thrown on the low branch reaches a 46 ft plate,
and the solve reported that as a five-second flight so the secant would push
the speed up. It extrapolated a slope through the cliff instead and stopped
wherever it was: a pitching-5 fastball asked for 1.28 s arrived in 1.01 s, a
pitching-7 one asked for 1.19 s arrived in 1.19 s, and every arm from 1 to 5
threw a quicker fastball than a 6. The record said so twice ("not in the
order wantSec asks for"; "a half-converged 1.02 s that the fireball equals")
and each time filed it as saturation, something the physics could not
deliver. It was the solver. A bracketed bisection, with "cannot reach" read
as plain "too slow", hits every reachable flight and lets an unreachable one
settle at the slowest pitch there is. What found it was not a gate: Roz's
story asks for a faster fastball, and the test that hers arrives sooner than
the same arm's failed at stat 5. `mound.test.ts` now asserts the order over
every kind, stat and spot; the game's shape moved by under a point
(`sim.pitch-corridor` theSolveIsABisection).

The game produces K% 25.6, BB% 10.5 and 6.8 runs a game — all plausible — and
**BABIP .624 against real baseball's ~.300**. Every second ball in play is a hit.
That is the defence, the causes are already on the record (`sim.throwSpeed` still
awaiting measurement, the 3ft reach, and the tag-ups PR 7 deferred), and
`sim.gameShape` is a `note` that reports it rather than a target that meets it.
Nothing was tuned to make the number look better; PR 8 measures it and PR 9 moves
it.

### PR 8 — the statistical conformance harness

50,045 plate appearances across 874 games, 8 seeds, 3 venues and a rotating
roster so all 30 kids bat, in **73.5 seconds**. `sim/harness.ts` is a pure
aggregator fed by an optional observer on `GameSpec`; the CI slice and
`npm run sim:harness` run through the same one, the way the layout audit and the
dev overlay share `layout.browser.js`.

**★ One correction to what this section used to promise.** It said the harness
would assert BABIP, the launch-angle split and exit-velocity shape *"against real
baseball bands"*. **For most of those quantities there is no band.** Published
youth data is thin and starts at 9U; nothing found measures four-to-eight-year-
olds, and `sim.note` says plainly that borrowing MLB's numbers is *the* failure
the `reference` field exists to prevent. So the harness does what this project's
own discipline requires: **measures, pins, and says what would close it**. What
it asserts outright is the part that needs no band — internal consistency,
ordering (a bad-contact lineup must strike out and chase more; a high-power one
must hit it harder and score more), and shape.

**★ And shape is what found the bug.** `resolveSwing` turned the undercut into a
launch angle through `asin(offset / centreSep)` and **clamped** the offset into
that separation first. The comment beside the clamp said *"beyond that separation
the bat misses the ball entirely, which is what the clamp means"* — but a clamp
means the opposite of a miss. `asin(±1)` is exactly ±90°, so every swing that had
actually gone by underneath the ball was recorded as one hit perfectly straight
up or straight down. A kid with contact 1 saturated beyond **0.74σ** of his own
vertical read: 46% of his swings.

Every *total* stayed plausible — 982 tests passed over it, `contact.test.ts`
asserts Nathan's identity symbolically (a claim about exit *speed*, silent about
where the bat was), and the old `sim.gameShape` reported an unremarkable 25.6%
strikeout rate. What it could not survive was a distribution: **22% of fair balls
in one 5° bin** at the top of the launch-angle scale, 8% more at the bottom.

The fix traded a wrong *shape* for a wrong *rate*, deliberately. Strikeouts went
20.6% → **43.0%** and BABIP .624 → **.713**, and the batted-ball split became
baseball-shaped (60/15/15/10 ground/line/fly/pop-up). The old 20.6% was never
right — it was arithmetic over a defect, since 30% of the balls it counted in
play were swings that had missed. A wrong rate is one number a retune moves; a
spike at a boundary is a discontinuity no tuning constant can reach.

**Nothing here was tuned.** The two numbers that are wrong now have names against
them: `ATBAT.UNDERCUT_FROM_JUDGE` turns a vertical *read* error into a bat
*placement* error at nearly half strength against a barrel that forgives 2.70
inches, and the foul-to-fair ratio is **3.4:1** where baseball is nearer 1:1.
Both are PR 9's.

The harness also had to be able to *fail*: a sweep breaks each new gate and
demands the specific rejection, including moving a tuning constant to prove the
pinned rates notice. It found three weaknesses in its own gates — a tautological
cut-boundary test that was true for any cut values, and two `SimEvent` fields
(the count, the hit type) that were emitted and read by nothing.

### PR 9 — the swing had no plane

The retune, and it turned into a missing mechanic. `atbat.ts` derives the
undercut as `(crossing.y − judged.y) × k` where `judged.y` is
`crossing.y + bell() × judgeFt` — so the undercut is `−bell() × judgeFt × k`,
**exactly zero-mean**. `contact.ts` takes `asin` of it, so the launch-angle
distribution was symmetric about zero **by construction**: every kid in the game
swung dead level and the average batted ball left the bat at 0°, a line drive
into the dirt.

No total could see it, and neither could the median. The `ground` class is
everything below 10°, which collects the whole negative half of a symmetric
distribution — so PR 8's 60.2% ground share was **arithmetic, not taste** — and
the launch median read 2.5°, which looks merely low. `harness.ts` now reports a
**mean**, which is the one statistic that reads 0 when there is no swing plane.

`BAT.ATTACK_ANGLE_DEG` is 8° — inside the published adult band (6–10°), at the
bottom of it because a child swinging a bat that is heavy for them holds less
plane. It is **not** the pitch's descent angle, which is the tempting
derivation: our pitches arrive descending 22–40° (mean 28.1) because a 25.6mph
lob over 46ft falls a long way, and a swing matched to that plane would put
everything in the air. Attack angle is a property of the *swing*.

| | before | after |
|---|---|---|
| ground share | 60.2% | **49.8%** |
| launch median / **mean** | 2.5° / **0.0°** | 12.5° / **8.0°** |
| BABIP | .713 | **.678** |
| runs per game | 5.34 | **4.48** |

**★ And the finding that resized the PR.** The four coupled plate constants
*were* swept as planned — 300 combinations through `npm run sim:plate-sweep`,
against targets written into `sim.retuneTargets` **before** the sweep ran. Several
combinations hit all six targets: one gives K% 15.4 and a 1.81 foul ratio. The
same combination takes **runs per game from 4.90 to 15.35**.

The strikeout rate is currently **load-bearing**: 43% strikeouts is hiding a
defence that converts under a third of balls in play, and removing it puts three
times as many balls in front of that defence. So the plate targets alone are
*under-determined* — they admit solutions that wreck the product — and the
strikeout, foul and pitches-per-PA targets moved to PR 10, where they can be
balanced against out conversion. That is the only place the balance can honestly
be struck.

So PR 9 ships the mechanism alone. Every measured axis improved except the
pop-up share (10.0% → 16.0%), which is attributed rather than mysterious:
centring a distribution whose *spread* is still too wide pushes its upper tail
past 50°, and the spread is `ATBAT.UNDERCUT_FROM_JUDGE` — measured, narrowing it
0.45 → 0.22 takes pop-ups 15.9% → 3.7%. PR 10 owns that dial.

### PR 10 — the defence, and the shortstop who watched it go by

The retune's other half, and the biggest defect in the sim so far.

**★ Every infielder was excluded from the election on any grounder headed for
the outfield.** `LEASH_FT` gated candidacy on how close a fielder's *post* is to
where the ball **comes to rest**. A grounder that eventually rolls into the
outfield settles 200ft from home — outside every infielder's leash — so the
shortstop was not in the election at all for a ball passing **9.8ft from his
post at t=1.05s**, comfortably inside his range. He stood and watched it go by;
the left fielder collected it at t=2.90s and needed a relay to reach first.

Measured: **outfielders were elected on 62.3% of all ground balls** and the
pitcher on 0%. After the fix — candidacy is earned by the settle point *or* by
an intercept near your own post, a strictly additional door — infielders take
88%, the pitcher takes 87% of balls hit up the middle (a comebacker *is* his
ball) and the corners take 82% down the lines. Ground-ball hits fell 81.4% →
69.2% and BABIP .678 → .589.

It also explains a change that looked like a failure. The **first step** —
seeding every fielder with a head start, because `sprintAccelFtS2` is derived
from a *batter's* leg out of a batting stance and was being applied to a kid in a
ready crouch — bought almost nothing on grounders on its own (81.4% → 83.5%).
A quicker fielder who is not in the election cannot help. Range and candidacy are
different questions, and only one of them was broken.

Two smaller mechanics landed with it: **`startDive` had no caller** (`isFair` in
PR 7, `BASE_COVER` in PR 6, all over again), and it needed a gate — diving as
soon as the ball entered the diving envelope meant *every routine fly ball was
caught mid-dive*. And `DROP_BASE` finally got a record, which promptly showed it
is **not a lever**: swept over a factor of seven, BABIP moves within noise.

Then the three plate rates PR 9 deferred, swept jointly with the defence:

| | before | after | target |
|---|---|---|---|
| strikeout rate | 42.4% | **17.3%** | 15–20 ✓ |
| walk rate | 11.5% | **10.4%** | 8–14 ✓ |
| foul : fair | 3.32 | **1.18** | 1–2 ✓ |
| pitches per PA | 5.08 | **3.99** | 3.6–4.6 ✓ |
| BABIP | .678 | **.660** | .40–.45 ✗ |
| runs/game | 4.48 | **5.68** | 8–12 ✗ |

**★ And the two it did not reach are reported, not papered over.** All four
approved levers were tried and three are measurably not levers: the drop rate,
positioning (the middle infield gap is 27.3° against 21.0° at the corners, and
narrowing it moves BABIP within noise) and the dive. What is left is a *time
budget* — four infielders cover 119ft of arc with roughly 20–26ft of range each
once the read and the ramp are paid, so about a fifth of the cone cannot be
covered by anybody. The two numbers that would move it, the arm and the reach,
are both `awaiting-measurement` bands this PR ruled out of scope precisely so
they could not be fitted to an outcome.

A game now reads 3–2 over six innings, against #50's 1–0 with fourteen
strikeouts.

### PR 11 — the venue record measured the wrong quantity

`sim.venueRollFeel` had been `known-drift` since PR 3: the blacktop, authored as
*"hot asphalt — the ball SPRINGS"*, comes to rest **shortest** of the three
venues, and the record blamed the bounce — *"the ball spends its energy BOUNCING
rather than rolling."*

**Resting distance is not speed.** At `rollFriction` 0.10 the blacktop's roll is
`v²/(2μg)` ≈ **411ft against its own 188ft fence**, so the ball reaches the wall,
`containRoll` caroms it back, and it stops short. The resting place is set by the
**fence**, not the surface — and `containRoll` is correct, deliberate, and was
itself a bug fix.

Measured over 60 conditions on quantities that actually mean "fast":

| | park | sandlot | **blacktop** |
|---|---|---|---|
| mean resting distance | 176ft | 171ft | **120ft** |
| time to reach 150ft | 2.75s | 2.92s | **2.70s** |
| time the ball stays live | 5.68s | 4.57s | **7.78s** |

The blacktop was already the fast park: quickest out, and the ball stays live
**37% longer than the park and 70% longer than the sandlot**. It rests short
*because* it travelled fast enough to hit the wall.

**No constant changed.** `npm run sim:harness` is byte-identical across the fix —
BABIP .660, 5.68 runs, the same singles/doubles/triples — which is how you know
the diagnosis moved and the physics did not.

Two traps are pinned in `bounce.test.ts`, including the guard that asserts the
blacktop rests **shortest** while being fastest, so anyone who tries to "fix"
that number has to delete the test and read why. The record's own proposed fix
would have made it worse (lowering `bounceMult` takes it 120ft → 76ft), and the
ordering could not have been bought at any price: the blacktop's fence is 188ft
at every angle against the park's 185–212, so it is simply a smaller park.

⚠️ The 411ft roll is now load-bearing and `sim.rollFriction` is still
`awaiting-measurement`. Measuring it would change the venue's whole character,
and the record says so.

### PR 12 — the last three deferrals

`play.ts`'s scope note had said since PR 6 that the dive verb, tag-ups, sac
flies and steals *"every one of them needs a player"*. PR 10 shipped the dive
with a CPU policy; this ships the rest. What they needed was a **decision**, and
v2 writes CPU decisions everywhere else.

**Tag-ups** are `worthTaking` asked from a standing start on a base — the same
function `maybeRoundBag` already used. A runner tags and goes when he beats the
throw, holds when he does not, and is **doubled off** if he was off the bag.

That work exposed a rules bug. `retireBatterOnCatch` identified the batter by
`from === 0`, and a batter-runner who has touched first is at `from === 1` — so
a 50° pop-up caught at t=4.17s, after he reached first at t=4.08, produced **a
caught fly and zero outs**. A caught fly retires the batter however long it hung,
and that cannot be expressed positionally.

**A sac fly is automatic**, and that is the arm band talking: **0 of 30 kids can
throw 180ft home**. Recorded rather than designed around — no mechanic was
invented to make it contested.

**A steal is a race, not a roll.** v1 rolls `p = 0.5 + (speed−5)·0.05 −
(arm−5)·0.05 + 0.12 if slow stuff`; v2 races the runner's leg against pitch
flight + catcher read + release + throw. The lead is what makes it a contest —
from a standing start on the bag it is degenerate — and **v1's +0.12 for slow
stuff falls out for free**: a changeup's 1.33s flight hands the runner exactly
0.31s over a fastball's 1.02s.

| | before | after |
|---|---|---|
| BABIP | .660 | **.624** |
| runs per game | 5.68 | **7.18** |
| extra-base share | 10.8% | 14.9% |

Runs moved toward `sim.retuneTargets`' 8–12 **without a tuning constant being
touched**, which is the only way that record accepts a target being approached.

**★ And one number is reported rather than defended.** "Go when you project to
win" produced **15.4 steal attempts a game at 94% safe**, because only **14 of
30** kids can throw the 90ft to second — against half the roster's catchers the
margin is literally infinite and no confidence threshold can decline it. A
situational decision model (second is scoring position; third adds little while
the out costs the same; two outs ends the inning) cut it to 10.29, which is
still too many. `sim.throwSpeed` is now **one unmeasured number setting four
different rates** — the relay, ground-ball BABIP, the automatic sac fly, and the
free steal. PR 10 ruled it fixed so it could not be fitted to an outcome, and
that decision gets more valuable with each consequence.

### PR 13 — the render membrane: v2 plays baseball

Twelve PRs built a complete headless sim and a render layer with a park,
characters, animation, materials and a camera policy. **They had never met.**
`/v2/?play=1` is the third page, and the first on which v2 plays a game.

Two things this document already described turned out not to be wired:
**`render/bridge.ts` did not exist** — it is called *"the single named coupling
point"* — and **`cameraCues.chooseCamera` was called by nothing**, a complete,
tested two-view policy with a hard cut that no code path reached. Both now
exist and are gated, in the shape `isFair` and `startDive` established.

**One architectural change.** `simulateGame` is four nested synchronous loops,
and rendering means the innermost is driven by the frame loop. Rather than write
a second live driver — which would drift from the 50,000-plate-appearance
harness silently — the flow became a **generator**: `simulateGameLive` yields and
`simulateGame` drains it. Measured before committing to it, a per-tick `yield`
costs **9ns**, ~0.7% of the harness's real work. The gate is **output identity**,
proven byte-for-byte across three venues × three seeds.

**Watching it found three things no test did:** the defence vanished between
pitches (the bridge only drew a live `PlayState`), every character stood in its
**bind pose** (nothing ever started a clip), and the pitch camera sat at a
standing catcher's own height so he filled the frame — a preset that had never
been looked through.

**★ And the v1 bundle invariant expired.** *"A v2 change that alters
`dist/assets/main-*.js` is a bug"* has stood since v2 began. The play view is the
first v2 code to import the sim, which value-imports the pure `systems/inning`,
so both entry points needed the same module, Rollup hoisted it into a shared
chunk, and v1's bundle moved without a line of v1 changing. Three fixes were
measured and none preserves the hash — **building v1 alone gives a different hash
and 18kB more**, which proves the hash was a property of the combined build
rather than a fingerprint of v1's source. The only literal fix is duplicating
those five modules *in source*, which is the drift PR 7 existed to prevent.

So the proxy was retired and the guarantee moved to what already enforced it:
the empty v1 source diff, and the lint asserting v1's module graph **cannot
reach** v2 — automatic, in CI, and always the real guarantee. A bundle-size band
keeps the one thing the hash incidentally caught. `render.v1BundleInvariant`
records all three attempts. **The bundle moving is evidence the sharing is real
rather than decorative.**

### Reading the play and directing runners

Classic on Medium and Hard and the 3D game share a gesture. Tap the path
ahead or the next open bag to send a runner. Tap their starting bag to hold
or turn back when safe. A hold lasts until another order or a force. If two
runners share a target, the bag controls the runner on it and the path picks
out the runner behind. Tapping the grass gives no order. Classic Easy and
Tee keep the single tap to advance the team. On the Classic keyboard,
Space sends the lead runner. Shift+Space sends all waiting runners who
have not been told to hold, before a catch.

While running to first, tap the next path or second to round first. Tap
first to cancel the extra base. The same rule applies heading to second or
third. A blocked bag or a catch clears that order. Both games withhold
provisional runs and scoring calls until a catch or third-out force can
no longer erase them. A runner beating a tag on another runner can still score.

Classic runners wait on a fly with fewer than two outs in the individual
control modes. They take forced advances and can take a free base on a deep
loose ball. The 3D game still estimates races to the next bag. In both games
a deep pickup with everyone on base leaves a short chance to send a runner
before a routine return throw. A catch or a third out can still end the play.

### PR 14 — the input membrane: you can field

`PlayInputs` has existed since PR 6 and **`stepPlay` never read it** — the
parameter was literally `_inputs`, defaulted and referenced nowhere in 1,300
lines, while its own header called it *"a typed seam so the signature does not
change when they land"*. This is them landing, and the signature did not change:
the generator's third type parameter carries them in through `.next(inputs)`, so
the headless path is unchanged **by construction** and PR 13's golden
fingerprints prove it.

Three verbs: **steer** the elected chaser with the pointer, **dive**, and
**throw to a bag**. Runner sends stay with the offence half and the plate verbs.

**Two things v1 has that v2 will not.** There is **no throw meter**, because
there is no power — `release` computes flight from the arm, a measured quantity,
where v1 needed a meter because its throws were arbitrary. And there is **no
fielding assist**, because the measurement said not to port one.

**★ The measurement.** `defense.fieldingAssist` records that v1's flat 0.5 magnet
*"was not a mild helper — it was the whole play"*: a deliberate perpendicular
mis-steer still finished 5.3px from the landing spot, inside a 39px reach. v2's
reach is 3ft. Running the same experiment here inverts it:

| aim | caught |
|---|---|
| CPU, no input | 16/27 |
| perfect | **16/27** |
| 3ft off | 5/27 |
| 8ft off | 2/27 |
| perpendicular | **0/27** (median 72.5ft adrift) |

Steering is the whole job, and done well it fields exactly as well as the CPU.
⚠️ What that table flags is the **tolerance**: three feet of aim error is a miss,
because three feet is the reach. For a seven-year-old on a touchscreen that is
plausibly unplayable — and it is the argument for an assist, sized from these
numbers rather than carried over from a game with nearly four times the reach.
`sim.fieldingInput` records it; PR 15 decides.

### PR 15 — the swing: you can bat

★ **A pitch had to be yielded before it resolved.** `pitchAndSwing` did
everything in one call — choose, release, fly, judge, swing — so PR 13's
`playAtBatLive` yielded its `pitch` frame *after* the outcome was already
settled: the view animated a ball whose fate was decided, and no human could bat
at it. It splits at the seam the model already had, `throwPitch` →
`resolvePitch`, with the yield between them.

★ **And the split provably could not move a draw.** `rng.ts`'s substreams derive
from `(root seed, label)` and never from position in the parent stream, so — in
its own words — *"forking in a different order gives the same streams"* and *"a
substream that is never drawn from costs nothing and shifts nothing"*. Two
functions forking the same labels off the same parent are indistinguishable from
one that forked both. PR 13's golden fingerprints and 30-game checksum are what
prove it, and the harness re-ran to the same 861 games / 50,054 plate
appearances / 200,383 pitches.

**A person supplies the model's own two error terms, and nothing new is invented
for him.** The CPU batter has exactly two — `plateJudgementFt` (where he thinks
the ball is) and `swingTimingSigmaFrac` (when he swings). A **tap** gives the
second (`timingErrorSec = tapAt − travelSec`) and the **pointer** gives the first
(`undercutFt = crossingY − aimY`), and from there both go through the same
`offer` path. **There is no human whiff rate and no human contact rate anywhere.**

**★ Two CPU rules deliberately do not apply, and both are statements about an AI
rather than about baseball.** `UNDERCUT_FROM_JUDGE` converts a *read* error into
a *placement* error — it exists because the CPU's aim is a misjudgement it is
unaware of, and a player's pointer **is** the placement. `TWO_STRIKE_PROTECT_FT`
exists so a poor-contact CPU kid is a foul-ball machine rather than a strikeout
machine. `swing.test.ts` asserts both by showing each constant moves the CPU's
outcomes and not the human's — the second half is what stops the first being
vacuous.

**★ Aim is a HEIGHT, not a point, and that is a modelling result.** `resolveSwing`
reads when the bat arrived and how far under the ball's centre it passed; where
the ball goes *laterally* is already decided, because `contact.ts` derives
`sprayDeg` from `timingErrorSec` — pulling it is what being early **means**. A
lateral aim term would be a second, independent source for the same quantity, so
a two-axis cursor would have put a field on the wire that nothing reads — the
defect PR 8 shipped twice. A lint asserts `HumanSwing` carries no lateral field.

**★ The measurement.** Timing is generous and aim is tight, and only one of them
is a choice:

| | value | is it tunable? |
|---|---|---|
| timing window | ±0.22s on a 1.17s flight (**18% of the flight**) | a fraction, by construction |
| aim tolerance | **2.70 in** | no — it is `BALL_RADIUS_FT + BAT.BARREL_RADIUS_FT` |
| crossing-height spread | 1.80 ft (p05–p95) | — |
| never moving the cursor | 30% in play | — |
| tracking the ball | 100% in play | — |

At the pitch rig the zone draws 89px tall, so 2.70in is about **22px** — a real
mouse target, and the skill gradient is real rather than pass/fail. Whether a
*child's* finger lands inside 22px is not known and is not claimed;
`sim.humanSwing` says so, and the assist stays unbuilt rather than guessed — the
same call `sim.fieldingInput` made for steering.

**★ A tail, because otherwise you could only ever be early.** The view advanced
the instant the ball reached the plate, so the latest expressible swing was
exactly on time and the whole late half of the window was unreachable *by
construction*. `SWING_TAIL_SEC` (0.35s) holds the frame past the crossing. The
timing test sweeps **both** signs for that reason — a one-sided sweep passes for
the broken build.

**★ And the camera could not see the plate at all.** Measured by raycasting
seven points across the strike zone against the live scene: from the centred
`RIGS.PITCH` the catcher is hit first at **all seven**. He posts 5ft behind home
and draws 6.43ft tall, so height cannot fix it — an eye at 16.5ft is still
blocked, and clearing him over the top needs a 53° bird's-eye view of a
*vertical* zone. 7.5ft of lateral offset is the smallest that clears all seven;
7.0 still loses the low inside corner. ⚠️ The zone is now visible and **the
framing is not good** — the shot reads from the first-base side and the catcher
crowds the zone's right edge. That is recorded as a `known-drift` in
`render.pitchFraming`, to be resolved in a camera pass rather than by quietly
retuning the eye until a screenshot looks better: the binding constraint is
occlusion, and only a raycast can see it. A projection test never could —
a point behind a catcher projects to exactly the same pixel as one in front.

### PR 16 — the mound and the baselines: the last two verbs

**★ Two more fields declared and read by nothing.** `sendRunner` and
`holdRunner` have been on `PlayInputs` since PR 6 — sixth and seventh instance of
the pattern, after `isFair`, `startDive`, `bridge.ts`, `PlayInputs` itself and
`swing`. A mechanism can be authored, typed and documented while no code path
reaches it, which is why every one of these ships with a lint.

**Pitching is choosing, exactly as fielding is.** A human replaces `choosePitch`
— a **kind** and a **spot** — and nothing else. The execution error stays
downstream and is scaled by the pitcher's `pitching` stat, so a player cannot
out-throw his own kid's arm. **There is no meter**, for the reason `play.ts`
already gives about throws: how hard the ball leaves the hand is
`throwSpeedFts`, a *measured* quantity, so a meter would be a second source for
something the roster already decides.

| arm | miss from the spot | strikes |
|---|---|---|
| 1 | 0.754 ft | 64.3% |
| 5 | 0.566 ft | 83.3% |
| 10 | 0.222 ft | 100% |

The gradient is monotone over the **same plan and the same seeds**, which is also
what proves the plan is not being ignored — a wired-but-inert plan shows every
arm missing identically. **★ And a person who grooves it throws far more strikes
than the CPU** (83.3% against 44.5% at the same arm), because `choosePitch`
deliberately aims *off* the edge when ahead to tempt a chase. That gap is the
size of the decision the verb hands over, not a defect in either.
`sim.humanPitch`.

**★ A pitch has to be decided before it is thrown**, so `LiveFrame` gains a
`windup` phase. Without it the only yield preceding a throw is the *previous*
pitch's, and a player would be choosing pitch N during pitch N−1's flight. It
cannot hang: v1's pitch-clock rule applies — dither and the ball is thrown for
you.

**Sends override judgement, never traffic.** A send skips `worthTaking` — the CPU
declines races it projects to lose and a person is allowed to gamble — but
`send` keeps `baseIsOpen`, because that guard is about traffic. A **forced**
runner cannot be held: the batter is coming and the bag is not his to keep.

**★ And the verb only has teeth on a ball still in the air**, which took a sweep
to find. On anything on the ground the CPU already sends every runner from every
base at every speed, so a human send is a no-op there — the first version of the
gate asserted `3 > 3` and passed for the wrong reason. On a catchable fly the CPU
correctly makes him tag, and a send is a real gamble: from second on a popup it
gets him thrown out. `sim.runnerSends`.

**★ The human needs a SIDE, or the two tap verbs collide** — the same tap on a
base means *throw there* when fielding and *send him there* when batting. v1
answers this with seats; v2's sim has no seat concept yet, so the spike bats in
the top half and pitches in the bottom, and both verbs stay reachable in one
game.

### PR 17 — the crouch that levitated, and the camera record it was being paid for

**★ Nothing had ever asked whether a clip touches the ground.** `skeleton.ts`'s
tests assert the BIND pose stands on the floor, and say why it matters — "a rig
whose toes float or sink is a rig every foot-plant in the library is authored
wrong on". Nobody then asked it of the library. Thirty-five clips are written as
joint angles, and bending a knee without also dropping the hips does not lower a
kid: **it lifts his feet.**

So the whole fielding family levitated. On the 4.0ft reference rig, `field_ready`
held both toes **0.451ft** off the grass — 11% of a body height — and every pose
derived from it (`field_scoop`, `catch_low`, `catch_chest`, `catch_jump`,
`throw_quick`) inherited the float. `bat_stance` and its three swings hovered
0.081ft. The hand-authored `hips` drops had the opposite sign problem: `slide`
buried a toe **1.141ft under the field**, `getup` 0.888, the dives 0.792.

**★ And it was already being paid for under someone else's name.**
`render.pitchFraming` recorded the PITCH camera as unable to see its own strike
zone and blamed a catcher who is "close and TALL" at 6.43 drawn feet. That is his
*standing* height. `bridge.ts` had been playing him `field_ready` since PR 13 —
the line's own comment says "he simply does what a catcher does" — and he had
been standing at full height with his feet in the air the whole time. A camera
record was describing an animation bug, which is what an unmeasured quantity
does: it turns up as somebody else's number.

The correction is **one rigid Y translation per clip, solved rather than picked**
— find the lowest bone over the whole clip and subtract it. Rigid is what makes
it safe: the vertical motion the author wrote is preserved exactly, so a run
keeps its 0.25ft flight phase and `catch_jump` its 1.75ft apex. Planting per
*key* would have glued the lower foot down and deleted both. And because the
offset is constant within a clip it contributes no velocity, so the peak-hand-
speed marker derivations were untouched — all 1204 existing tests passed
unchanged.

Two traps worth keeping. The first solve moved **nothing** while reporting
success, because `Root` sits at the origin by definition and pinned every clip's
minimum to zero. And the catcher's bounding box still read 6.43ft afterwards:
on a `SkinnedMesh`, `geometry.attributes.position` holds BIND-pose vertices and
the CPU never sees the skinned result, so a `Box3` reads a crouching kid at his
standing height. `Raycaster` applies the bone transform; that is why the ray
answers moved and the box did not.

The catcher now draws **5.33ft posed, 82.9% of standing**, and the re-measured
sweep finds **52** occlusion-free eyes where it had found essentially one. The
framing record stays `known-drift` and the eye deliberately stays put: where the
camera *should* go is a composition judgement that deserves its own change. The
pass now inherits two measured constraints rather than rediscovering them — the
offset may come down to 7.25 and either sign works, and **pulling back with a
longer lens is a dead end**, because occlusion is angular and the offset needed
scales as ~0.4×distance.

Also: **the batter had never taken a stance.** `bat_stance` is in the clip
contract and every swing names it as its `returnsTo`, and nothing had ever played
it — so the one kid the camera is pointed at waited for the pitch in `idle` and
settled out of a swing into a pose he had never been in. Same class as the
defence standing in bind pose before PR 13 drew it.

### PR 18 — a scoreboard instead of a debug string, and the gate the CSS claimed

v2 had been printing its whole game state into one pill:
`▲1 ROCKETS 0 – 0 COMETS 0-0 ●○○ ◇◇◇ 🏏 YOU BAT`. Honest about being a debug
readout, and not something you hand a six-year-old — the count is two digits that
mean nothing before you can read, the bases are three identical glyphs in a row,
and nothing about it changes *visibly* when a pitch changes it. It is now a
bottom strip: both teams with a ▶ on whoever bats, the inning, who is up, B/S/OUT
as coloured pips that pop when one lights, and a real base diamond. The pitch
picker moved out of the same string onto the right rail, and appears only on the
windup, which is the only beat the choice is collectable.

**★ The pip capacities are measured, and the obvious guess is wrong.** A pip row's
length is a claim about the rules, and a wrong one does not crash — it silently
clamps, so the count stops moving on the pitch that walked you, with nothing in
the console. Swept over five full games: balls stop at **3** and strikes at
**2**, because the fourth and the third end the plate appearance. **Outs are not
symmetric with that** — three really does occur, on the `between` frame that
reports the side retired. Writing `MAX_OUTS = 2` by analogy would have dropped a
pip on every half-inning.

**★ And the sweep that measured them read zeros, which found a real trap:
`simulateGameLive` yields the SAME object every tick, mutated in place.** Collect
frames in an array and you hold N references to one object carrying the last
tick's state — no error, no red test, every field a plausible value. The reuse is
deliberate and stays (it yields once per sim tick through a 50,000-plate-appearance
harness), but it was documented in exactly one place: `runPlayLive` said "the
`frame` object is REUSED across ticks — see `LiveFrame`", and `LiveFrame`, the
thing it pointed at, did not say so. The pointer is now real, and a test pins the
contract so a change to fresh-per-yield is a reviewed act.

**★ `tokens.css` had been claiming a gate that did not exist.** Its header read
"its overlap PREDICATES still gate CI — see scripts/v2/ui-audit.mjs", and that
file had never been written, so nothing checked v2's HUD for overlap while the
comment told every reader it did. Same class as `isFair` having no caller and
`bridge.ts` being documented before it existed — but worse, because a claim about
a *gate* is what stops the next person looking. It also explains why the root
brief lists `ui/layoutMath.ts`'s overlap predicates as "shared, never copied":
they were shared with nobody. `npm run audit:v2-layout` now imports the real ones,
so v1's chrome and v2's HUD are judged by the same arithmetic.

Its matrix is **viewports, not content**, because v2's layout strategy inverts
v1's: one `clamp()` drives every size in `rem`, which deletes `solveRow`/
`solveColumn` but moves the failure rather than removing it — a rem-scaled strip
collides at the ends of that clamp, on a short landscape phone and on a large
display, never at the size it was authored at.

Writing it was worth it three times over. It caught a name collision introduced
in the same change (a `scoreboard` field shadowing PlayView's `scoreboard()`
method) **on its first run**. Then it caught its own version of the defect it
exists to find: the "picker open" state pumped to `phase === 'windup'` and
stopped — which is the *top* of the first, where the human bats, so the picker
stayed hidden and the audit measured the scoreboard three times under a row
labelled "picker open". Sabotaging the CSS to drop the picker straight onto the
scoreboard produced a clean run. A state now names a selector it must be able to
see, and fails rather than passing quietly. And once it could see the picker,
**a CSS transition never advanced**: the class was applied, `visibility` computed
`visible`, the box had real width and height, and `opacity` sat at 0 forever,
because a transition runs on animation frames and a headless page composites on
its own schedule. That is v1's clock split — "timers follow the loop clock while
tweens follow wall-clock `Date.now()`" — with CSS as the second clock. The audit
disables transitions, which is right rather than a workaround: it measures
layout, and a transition is not layout.

### PR 19 — the camera pass: the target was the problem, not the eye

`render.pitchFraming` had asked for this explicitly, and warned against doing it
by nudging the eye until a screenshot improved. Done as a solve instead, and it
turned out to be two things, neither of which was the offset everyone was looking
at.

**★ The TARGET was pushing the zone off-centre.** The rig looked six feet *in
front of* the plate, so with the eye offset +7.5 the zone landed at x +0.13 of
frame — shoved toward the batter and the catcher, which is most of why the shot
read as crowded. Looking *at* the plate centres it at +0.03 and costs nothing at
all. Nobody had swept the target because it had never been treated as a free
parameter.

**★ And the zone was too small to judge.** 8.3% of frame height, for the one
rectangle a six-year-old has to read. Coming in to 16ft on a 34° lens instead of
18ft on 42° puts it at **12.2%, up 48%**, and the catcher grows only 23% → 25% of
frame width.

**★ Closer is not better, and the sweep had to be run to learn it.** The obvious
move is to get near the plate so the zone is big. It makes the *catcher* the
subject: at an 11ft eye he spans **52%** of frame width, and every close candidate
was worse-composed than the thing it replaced while scoring better on zone size.
Depth is what keeps him a foreground element, so the zone is bought with FOV
rather than with distance. Method worth keeping: occlusion depends only on the
eye, so 490 eyes were raycast first (233 clear) and the 1,343 surviving
eye × fov × target combinations were scored on pure projection — 270× cheaper
than sweeping all four together, which simply timed out.

The record stays `known-drift`, honestly: the shot still reads from the first-base
side, because the eye must stay offset and a centred one is 5/7 blocked. Both ways
out are bigger than a camera change — moving the catcher's post is a sim change
(it sets the steal race), and composing him as a deliberate foreground crop is art
direction rather than arithmetic.

**And the new framing immediately exposed something else: the player's barrel was
unclamped.** The plate plane a pointer is cast against is infinite, so a pointer
out at the fence set the barrel **5.97ft** up — above the batter's own head —
drawing the aim bar floating in the sky while every swing missed for a reason
nothing on screen explained. It clamps to the kid's own height now, in the *view*,
because `sim.humanSwing`'s rule is that a human's pointer IS the placement and the
model must not reinterpret it. Deliberately not narrowed toward the zone: that
would be a batting assist, and there is none.

### PR 20 — v2 becomes an app: a title, a result, and a game you can finish

v2 could play a whole game and had no way to **start** one and no way to
**finish** one. `/v2/` put you in a spike; `/v2/?play=1` dropped you mid-pitch
into a game already in progress; and when it ended the page simply stopped
moving. Every verb worked and there was no product around them.

**★ The result was being thrown away.** `simulateGameLive` *returns* a
`GameResult` — the line score, every kid's line, the tally — and the view read
`r.done` to decide whether to keep the frame and dropped `r.value` on the floor.
What looked like a hang was a completed game with nobody listening.

There is a title, a result screen and a router now, and the file that plays
baseball moved out of `spike/` to `game/GameView.ts` — it is what the product
runs on, and it should not be filed under a word that says otherwise. The two
review spikes stay where they are, because they really are spikes.

**★ The world is never torn down to show a screen.** v1 is five Phaser scenes and
a transition is a scene swap. Here the canvas is *always* the game and a screen
is DOM over it, so the title shows the real park with a game playing behind it,
PLAY AGAIN costs one generator instead of a model reload, and there is no Boot
screen because there is nothing to boot between screens. That has a consequence
worth stating: **the attract game can finish while the title is up**, which would
put a Result screen for a game nobody played over the PLAY button. Anything
reacting to the sim asks whether a screen is showing first.

`#hud` and `#screens` carry deliberately **opposite** pointer rules — the HUD is
`pointer-events: none` so taps reach the field, a screen is modal and takes every
tap — as two elements rather than one with a mode flag, so neither can be left in
the wrong state. The HUD hides behind a screen off a single `body.screen-open`
class, because a scoreboard reporting `▲1 · YOU BAT` under the wordmark is a lie
about a game that has not started.

The Result screen says **"GOOD GAME!"** and never "you lose". v1's online mode
already made that call for a disconnect and it is the right one for a losing
scoreline: the score is right there and says who won, and the next decision a
six-year-old makes is whether to press PLAY AGAIN. Its MVP comes from v1's own
`computeAwards`, imported rather than reimplemented, so a kid who is MVP here is
MVP by the same arithmetic as in the sticker album.

**★ And the layout gate PR 18 built found a bug in itself.** Extended to the two
new screens, it reported four elements off-frame that were plainly inside it.
`layoutMath`'s `Box` documents its x,y as *the centre* (matching Phaser's
`setOrigin(0.5)`); `getBoundingClientRect` returns the *top-left*. The audit had
been handing one to the other since the day it was written — shifting every box
by half its own size — and passed anyway, because the HUD is a centred strip
whose displacement happened not to push anything over an edge. A wrong rule
agreed with a right one until new content arrived. **Shared predicates are only
shared if the units are too.**

With the units fixed it found a genuine one: on a 740×320 phone held sideways the
result card is taller than the viewport — the verdict ran off the top at y −3 and
PLAY AGAIN off the bottom — and at that height `tokens.css`'s clamp is already
pinned to its 14px floor, so the scalar cannot rescue it. Compressed rather than
scrolled: a six-year-old should not have to discover that the button they need is
below the fold.

### PR 21 — the draft: v2 can finally cast a vote

Classic hover shows the kid’s name, strongest rating out of ten and a matching bar. Ties use card order. Tap to compare all five named ratings. The 3D preview keeps skill names visible on compact screens. Both scouting views leave the decorative emoji off the name.

The root brief's first paragraph says the game is a **voting machine** — every
draft pick is tallied, and pick rates reveal which kids become toys and shows.
v2 played beautifully and had shipped the demo without the product: there was no
way to pick a team, so there was no way to cast a vote.

Thirty kids on a board, you take nine, the CPU alternates, and **every human tap
is a vote**. The tally goes through v1's own `systems/picklog.ts` — the storage
keys are shared on purpose, so a kid who switches between `/` and `/v2/` in the
same browser keeps one continuous ledger. The draft state and the CPU's greedy
value are v1's `systems/draft.ts`, imported rather than reimplemented, so leaving
a stud on the board costs exactly what it costs in v1.

**★ The one invariant is which picks count**, and `picklog` states it: *"AI picks
are intentionally NOT counted — we only want human preference."* A CPU pick that
got tallied does not look like anything — no crash, no wrong number, no red test
— it just quietly poisons the one dataset the project exists to gather, and
nobody finds out until someone asks which characters to make toys of. So the
recorder is **injected**, which is what lets a test assert the exact set of ids
counted instead of trusting that the right branch called the right function.
Verified in the running UI too: nine picks, nine votes, none of the CPU's.

**★ And thirty kids came up in identical green.** The portraits are v1's own
`art/CharacterArt.ts` — the same thirty faces, imported, not a second set
commissioned — and the first board drew each one as inline SVG. `CharacterArt`
refers to its gradients by **id** (`url(#jerseyG)`, `url(#skinG)`), which is
correct and unremarkable while each drawing is its own document; v1 never sees it
because every kid becomes a separate Phaser texture. Inline thirty into one page
and the document holds thirty elements called `jerseyG`, every reference resolves
to the **first**, and all thirty kids wear the first kid's shirt, skin and hair.
Nothing errors. It reads as a palette bug in the art, and the art is fine.

Fixed structurally rather than by discipline: a portrait is an `<img>` with a
data URI, so each drawing is its own document and the collision is not avoided —
it is unrepresentable.

**The bundle gate fired, and was measuring the wrong thing.** Pulling in
`CharacterArt` made Rollup hoist 62kB *out* of v1's entry into the shared chunk,
so `main-*.js` "shrank" 1887 → 1824 and the gate reported a 3.3% drift on a build
where **v1's real payload moved by 0.3kB** (1908.4 → 1908.7). Measuring one file
is the retired bundle-hash's mistake in another form: chunk *boundaries* are a
property of the combined build, and only the total an entry pulls down is a
property of the entry. It reads the built HTML now and sums what each entry
actually loads.

The layout audit covers the draft too, which needed one honest change: it is the
first screen that **scrolls**, and below the fold is reachable where off the side
is not. Horizontal containment is asserted always, vertical only for screens that
do not scroll.

### PR 22 — v2 makes a noise

v2 was **completely silent**. v1 synthesizes every sound in code — Web Audio SFX,
browser speech, a stable derived voice per character, no files and no cost — and
none of it had ever been pointed at v2. It is `systems/audio.ts` and
`systems/voices.ts`, Phaser-free and importable, so the fix is wiring rather than
writing: a second bat crack would be a second sound for the same event that
drifts from the one v1 ships.

Bat crack, whiff, glove pop, the pitch leaving the hand, a cheer on a run, and
**every kid says their own name in their own voice when you draft them** — which
is the most characterful thing v1 does and costs one call. The mute is v1's mute,
persisted to the same key, so a parent who silenced the game at `/` does not have
to find the button again at `/v2/`.

**★ The decision is pure, because silence is what a broken cue table and a
working mute both sound like.** Every other view layer can be checked by looking
at it; this one cannot. A cue that never fires produces exactly nothing — which
is also the correct output when muted, when the tab has not been clicked, and
when there is no audio device. That is three ways to convince yourself it works
while it does not, so `soundCues.ts` is a function and the test drives it with
real games.

It caught its own first draft. The table keyed a whiff on `hit === 'miss'`, and
there is no such `HitType`: **a swing and a miss emits no `contact` event at
all**, it is a `pitch` with `kind: 'swingingStrike'`. The table was silent on
every whiff in the game and nothing but a sweep of the sim's actual output was
going to say so.

Two seams that already existed got their second consumer. `GameSpec.onEvent` has
carried the sim's own event stream since PR 8 with a comment reading
"`harness.ts` is its only consumer" — sound wants exactly what the harness wants,
*what happened*, synchronously, because by the time a frame is yielded a swing
and a take are indistinguishable. And runs and outs are **state**, so they come
from comparing snapshots — copied scalars, never the reused frame, or every
comparison is a thing against itself.

**★ And the layout audit caught a bug in this change, immediately.** The mute
lives in `#hud` so it survives every screen — but `body.screen-open #hud
{ visibility: hidden }` hides children too, so the one control that has to work
on the title, the draft and the result was invisible on all three, while its own
header claimed the opposite. Pointing the audit at the HUD on the app route
found it on the first run. The rule is stated as "everything except the mute"
rather than as a list of things to hide, so new game chrome is hidden by default
and a new persistent control is a deliberate exemption.

That also made the audit's tap-target rule stop being vacuous: the mute is the
first `.interactive` element the HUD has ever had, and until now nothing measured
the only persistent button in the game.

### PR 23 — the booth, and a rarity that is not a bug

v1 has two kid commentators — Pip, hyped, and Rocco, deadpan — with line pools per
moment, a no-repeat rule, a rate limiter, strict speaker alternation and an
occasional two-line exchange on the big calls. `systems/announcer.ts` is pure-ish
and Phaser-free, so v2 gets the booth by wiring rather than writing.

**★ The sim needed no change to be commentated; it was already saying enough.**
`SimEvent.pitch` carries `balls` and `strikes` *as they were before the pitch* —
fields the harness added because "a field nobody reads is a field nobody can
trust" — so a strikeout is a strike thrown at `strikes === 2` and a walk is ball
four at `balls === 3`. Seven of the booth's eighteen moments fall straight out of
events that already existed.

Homers and strikeouts are **priority 2**, which is the booth's "always speak"
lane: those are the calls a kid is waiting for, so they jump the rate limiter and
can come back as an exchange. Fouls are deliberately *not* a moment — a booth that
calls the most common contact event there is says nothing else all game.

**★ And a sweep of three whole games found no home run, which is not a bug.**
It is one in thirty at the park, and that is *measured and deliberate*:
`sim.carryVsFence` sets the fences so a power-10 kid clears the 185ft line and
**nobody** clears the 212ft centre, and `sim.gameShape` counted 155 across 861
games — a record whose own header says it "exists to be READ, not to be met",
because conforming a four-to-eight-year-olds' game to MLB's rates is precisely
the mistake the `reference` field exists to prevent.

So the test was wrong, not the sim. The rarest moment in the game is proven on a
constructed event, with the reason written next to it so the next person does not
"fix" the fences to make a test pass. A sweep is the right tool for *does the sim
emit this*; it is the wrong tool for *is the rarest moment wired up*.

One measurement trap worth keeping: driving the game by hand freezes the **wall**
clock, and the booth's rate limiter reads wall time. Hand-pumped, every
priority-1 line after the first is dropped and the booth looks broken. It is v1's
"timers follow the loop clock, tweens follow `Date.now()`" trap for the third
time in this arc, now wearing a rate limiter.

### Playtest follow-up — give each call room

The Classic and 3D booths use every line for a play before repeating one.
Each kind of play and each group of replies has its own history, so a walk
between two catches no longer makes the last catch line eligible again.
Classic also remembers the last few player comments across kids and leaves
“Play ball!” to the first pitch.

In 3D the seven recorded calls now share the same rotation and cooldown as
browser speech. The exporter and the booth use the same text in
`src/data/commentary.ts`. A matching line plays the MP3. Other lines use
the available browser voices, with less pitch shifting and less variation
in speed. Devices without a voice inventory can still play the recorded
call, so they have less variety. A new voice or mute stops the old clip.
The existing recordings still use stock voices.

### PR 24 — the players you could not see

The draft shipped a bug one PR earlier and nothing caught it. `GameView.start()`
built `ROSTER.slice(0, 18)`, which was the **entire cast** for as long as the two
teams *were* the first eighteen in roster order. The moment a player picks their
own nine, the teams scatter across all thirty — and a kid the scene never built
has no body.

**★ And nothing says so.** `showOnly` and `applyIdleDefence` both do
`refs.kids.get(id)` and skip a miss, so he bats, he fields, he is announced by
the booth, and there is nobody standing there. No error, no warning, no red test.
Drafting from the **back** of the board put two invisible players on the field —
Peaches and Flash Gordon Jr. — which is exactly the shape of test a "tap the
first available kid" sweep never produces.

The scene builds every kid on the roster now. It costs build time and memory and
**not draw calls**: they are hidden until a frame names them, and a hidden object
draws nothing, so `render.characterDrawCost`'s budget — which is about what is
*visible* — is untouched at ten on the field.

The rule is a throw rather than a comment, because the failure mode is silence:
any roster naming a kid the scene lacks stops the game with his name in the
message. `missingFromScene` is static and pure so a test can drive it without a
GPU, and the test pins **both halves** — that the old eighteen-kid scene fails a
real back-of-the-board draft, and that the whole roster passes it — so the fix
cannot be undone quietly.

### PR 25 — a colour, a logo, and the name that falls out of them

**★ Naming with no reading and no typing.** `systems/team.ts` already had the
idea and v2 gets it whole: a team's *name* is the spoken colour plus the spoken
logo — **"THE PURPLE TIGERS"** — so a four-year-old names their team by pointing
at a colour they like and an animal they like. There is no text field anywhere in
this game and there should not be. It persists to `recess_team`, the same key v1
writes, so a kid who named their team at `/` finds it already named at `/v2/`.

**And the colour is not decoration — it fixes something the draft broke.** Before
there was a draft, the two sides *were* roster halves, so a uniform keyed on
roster index happened to match the team. Once a player picks their own nine that
coincidence is gone and each side wears a mixture of both colours: you cannot
tell the teams apart. Now your nine wear your colour and `pickRival` puts the CPU
in something that does not clash.

The uniforms are **rebuilt, not recoloured**. `ProxyCharacter` bakes its palette
into geometry at construction, so a colour change means re-running the builder —
measured at **2.2 ms a kid, 39 ms for a whole game's eighteen**, which is
imperceptible behind the button that starts the game. A `setUniform` that rewrote
vertex colours would be more code for a saving nobody can perceive. The picker
previews on the **real characters** standing behind it, so there is no mock-up
that can drift from the game.

**★ And the layout audit caught a bug the design tokens had already warned
about.** Unpicked options sat back via `transform: scale()` on the button — and a
transform scales the **hit box** with it, so a 77 px target rendered and measured
66. `tokens.css` says, in a comment written for v1: *"chips render at scale(0.86)
when unselected, so the floor must clear 44px even shrunk."* I reintroduced the
exact bug the note exists to prevent, and the gate failed **78 tap targets** on
the first run of the new screen. The scale moved to `::before`, which is paint
rather than geometry, so the target is the same size whichever option is picked —
the only behaviour a kid can predict.

The audit also needed each screen's `reach` rewritten as *"get to my screen from
any screen"* rather than *"from the front door"*: the screen states run in
sequence on one page, so by the time the team picker runs, the draft has already
left the title behind.

### PR 26 — a seventeen-minute game for a six-year-old

The root brief lists three design pillars, and one of them is **short games**.
v1 ships `INNINGS = 2`. v2 had been defaulting to the *sim's*
`GAME.REGULATION_INNINGS` of **6** — a constant chosen for the harness, not for a
player — and nobody had ever measured what that costs in minutes.

| innings | pitches | minutes |
|---|---|---|
| 2 (v1's shipped default) | 60 | **~5** |
| 3 | 111 | ~9 |
| 6 (v2's default) | 217 | **~17** |

Three and a half times the sitting, for an audience that is four to eight, from a
number nobody chose.

**★ The two defaults stay different on purpose.** Every harness record —
`sim.gameShape`'s 861 games, the 50,000-plate-appearance sweep — was measured at
six innings, and moving the sim's default would silently restate all of them
without re-running anything. So the sim keeps its measurement default and the
*product* passes its own through `GameSpec.regulationInnings`, which is exactly
what that field is for. A test pins both, so neither can drift into the other.

The choice is offered **in minutes rather than innings**: "three innings" means
nothing to a six-year-old or to the adult deciding whether there is time before
dinner, and "9 min" means something to both. The numbers on the buttons are the
measured ones, and a test asserts the lengths really are ordered and separated —
a button labelled "5 min" that plays for seventeen is worse than no button.

And the layout audit caught the new row overflowing a 740×320 phone at the *top*,
where a scroll cannot reach. `place-content: center` clips a screen that outgrows
its viewport at **both** ends; the picker is start-aligned and scrollable now, so
growth goes downward. Third time in this arc that rule has bitten, and the first
time it was already written down.

### PR 27 — the cutover

`/` is v2. `/classic/` is v1. Each links to the other.

**★ v1 was moved, not retired**, and that is the whole shape of this change. It
still builds, still ships, and still holds Recess Week, the sticker album,
pass-and-play and the WebRTC online mode — none of which v2 has yet. Its source
is untouched: the back-link on the classic page lives in `classic/index.html`,
the SHELL, so `git diff main -- src ':!src/v2'` stays empty exactly as it has for
every PR of this rebuild.

**`/v2/` stays as a permanent alias.** Every measurement script,
`npm run audit:v2-layout` and `.claude/skills/verify` drive that URL, and an
alias costs one HTML file against breaking all of them.

Two gates had to follow the move, and both would have gone green while measuring
the wrong game:

- **`npm run audit:layout`** boots v1's menu screens and pointed at `/`. After
  the cutover that is v2's DOM, which has no Phaser display list at all — it
  would have found nothing and said so cheerfully. It points at `/classic/`.
- **`scripts/v2/bundle.lint.test.js`** read `dist/index.html` for v1's payload.
  That file is v2 now, so v1's budget would have been pinned against v2's
  bundle. It reads `dist/classic/index.html`. This is the second time that gate
  has been saved by measuring what an ENTRY loads rather than a file by name:
  the chunk called `main-*.js` is v2's now, and v1's is `classic-*.js`, and the
  gate did not notice because it never asked for either by name.

Verified after the move: `/` and `/v2/` both serve `src/v2/main.ts`, `/classic/`
serves `src/main.ts`, v1 boots its schoolyard at 960×640 with the font resolved,
and both layout audits are green.

**Where this leaves the rebuild.** v2 is the front door with the whole product
loop — title, character-first draft with the voting machine, team naming and
batting order, eleven selectable parks, a 3D game with sound and commentary, a
result, the shared sticker clubhouse, and Recess Week. What v1 still has and v2
does not: Practice and Watch, pass-and-play and online play, the juice meter and
its specials, instant replay, and the pause menu. `/classic/` is why none of
them had to block the cutover.

---

### PR 28 — the neighborhood: a world behind the fence

The first pass of the "on par with Backyard Baseball (2026)" push. Side-by-side
frames (reference notes in `docs/research/backyard-2026-reference.md`) made the
gap concrete: our camera, zone, scoreboard and play all had counterparts in the
BB2026 pitching view, but their park is a PLACE — houses, trees, a privacy
fence, telephone wires, background clutter — and ours was a green screen: turf,
wall, sky, nothing. Every establishing shot and every behind-plate frame showed
it.

`render/Scenery.ts` is that world. Pure set dressing outside the fence — a
plank-by-plank privacy fence ring, gabled houses with doors and windows,
tree clusters, bushes in the fence gap, telephone poles with sagging catenary
wires, one shed, puffy clouds — keyed per venue (`park` suburban, `sandlot`
warmer and treed, `blacktop` flat-roofed city blocks).

Two decisions carry the cost model. Everything bakes its transform and colour
into shared vertex-coloured BufferGeometries and merges into ONE mesh (plus one
for clouds): the whole neighborhood is 2 draw calls and ~10k triangles, spike-
measured at 46 draws / 94.9k tris against the 90/180k budget. And placement is
`sceneryPlan`, a pure function jittered by the shared `hash01` — deterministic,
Node-testable, no `Math.random`. `Scenery.test.ts` pins the three ways a prop
stops being scenery: a footprint inside the fence clearance (the sim cannot see
a house, so a fielder would run through the porch), a prop off the finite turf
plane (a floating box in the flyover), and an unmerged part spending its own
draw call.

One palette lesson worth keeping: the toon ramp's shadow step eats ~40%, so a
"slate" roof authored at its real-world value reads as BLACK from the plate.
Scenery colours are authored bright on purpose.

### PR 29a — the audit pays for its own boots

The neighborhood made `audit:v2-layout` flake, and the fix came in two halves
because the first was measured insufficient. First: the gate shrinks the 3D
canvas to 2px ("a headless WebGL frame costs its pixel count") but applied
that style only AFTER `page.goto`, so all 12 boots per run still rendered the
full scene at full viewport in software GL — an `addInitScript` now installs
it at document start, and the local run came back at 4:49 against ~8 minutes.
Then the very PR carrying that fix flaked the same way, which exposed the real
head of the class: every flake was `goto` timing out on **'load'**, which
waits for every subresource on a page this file measures none of. The gotos
now wait for 'domcontentloaded' plus the things the audit actually reads —
`__spike` present, `document.fonts.ready` settled (a text box measured
mid-`font-display: swap` is measured in the wrong font), and the existing
screen selector. The gate's assertions are untouched.

### PR 29 — the vivid sky

Item 2 of the BB2026 gap list: their sky band is a saturated cyan-blue, ours
read gray-lavender in every screenshot. The colour was duplicated — the sky's
horizon stop in `Sky.ts` and a `new Fog(0xcfe9f7, …)` in three scenes — so the
fix exports `SKY_TOP` / `SKY_HORIZON` from `Sky.ts` and every fog cites
`SKY_HORIZON`, because aerial haze IS the horizon colour thickening with
distance and a fog authored apart from the sky splits into a seam at the fence
line. One source of truth; the gray can never come back in only one of the four
places.

### PR 30 — the hand-limed foul line

Item 3 of the BB2026 gap list, scoped to its worst offender. The overlay's
every chalk mark already goes through the kit's worn `chalkLine`, but the foul
line beyond 100ft was one solid `BoxGeometry` stripe — the most synthetic
object on the field, touching the most hand-crafted one. It is now a ribbon
with the kit's own character: per-dash width and wear (hash-varied, no
`Math.random`), a slow two-sine lateral drift like a pushed chalker — the line
itself stays straight, and `sim/field.ts`'s rule line is untouched — and wear
as a TINT toward the venue's grass rather than alpha, because "chalk thinning
out" and "grass showing through" are the same pixel and a transparent ribbon
would need alpha sorting against the overlay below it.

### PR 31 — the pitch cards: tappable, and in the sticker language

Item 4 of the BB2026 gap list, and a reversal worth recording. The pitch
picker was a deliberate READOUT — text chips echoing the number keys — with a
written rationale: tappable chips would put four live targets over the field
during a steer beat. What that rationale missed is that the number keys were
the ONLY input, so a touch player could not choose a pitch at all; every phone
game was all fastballs, silently.

The reversal answers the objection with placement and timing instead of dead
chips: the cards hug the right EDGE — where BB2001 and BB2026 both put them —
and the picker only exists during `windup`, the one beat with nothing to
steer. The verb is still choosing (`sim.humanPitch` untouched). The look is
the sticker language the reference notes name: cream card, thick outline, hard
drop shadow, icon-first with one short word (🔥 FAST / 🐢 SLOW / 🌈 CURVE /
🌀 TWISTY), a keyboard hint that hides on coarse pointers, and ±1.4° of
rotation so the stack reads placed-by-hand.

### PR 42 — the plank and the pop

The last two flourishes item 6 left open. The draft and team headers become
BB's wooden sign — the "Pick-Up Window" plank, in one CSS rule with a degree
of tilt. And the draft gains its trading-card beat, spent where our flow
actually has a moment: the tray slot the vote lands in POPS (the scoreboard
pips' motion contract — `--motion-scale` zeroes the movement, the is-filled
colour change is the reduced-motion fallback). With these, every
engineering-side line in `docs/research/backyard-2026-reference.md` is
struck. Character production was the remaining visual line; the roster pass
below closes it without weakening the delivery contract.

### Roster production pass — thirty faces, not five stand-ins

The five committed `.glb` files were contract fixtures labelled `STAND-IN`, so
the apparent "25 models remaining" understated the actual gap: no roster member
had a production delivery. The first-party roster exporter now writes all 30
from the same authored character data that already owns their proportions,
hair, accessories and face personality. Each file carries three LODs on the
canonical 33-bone skin, a UV-mapped body and its own 4×4 expression atlas;
Zoom's silhouette includes the sport chair instead of rendering as a standing
kid. Hair and cap geometry were moved clear of the face after the first full
roster review exposed dark bands and visors through the eyes.

The next contact-sheet pass exposed a different erasure: every kid wore the
same moulded collar, waistband and chest badge after team tinting, even though
the roster already authored six outfit identities. Those identities now shape
the delivered geometry — striped bands, hood and pocket, overall bib and
buttons, dress flare, jacket zip and pockets, or the original tee — while all
pieces remain in the mergeable team-uniform slot. The clothes therefore survive
both recolouring and field distance without spending another draw call.

The distinction is executable. Production files never carry the `STAND-IN`
generator marker, `manifest.test.js` requires exactly the 30 `ROSTER` ids and
re-validates every committed GLB under the file cap (400KB then, 640KB now), and `?spike=1&roster=1` renders a
front-facing contact sheet of the complete batch. `?spike=1&kid=<id>` keeps the
single-character field review, while `?proxy=1` remains the honest A/B against
the permanent cheap fallback.

### Junebug vertical slice — direction becomes geometry and motion

The roster pass proved that thirty contract-legal models could ship; it did not
prove that one kid could receive a deliberately art-directed pass without
forking the rig or the runtime. Junebug is that proof. Her production-only mesh
replaces the generic ponytail and floating stripe bands with the performance
packet's clean arrow silhouette and athletic piping, while her fallback proxy
stays untouched. The visual target is recorded at
`docs/v2/concepts/junebug-turnaround.png`, so the sculpt has something concrete
to agree with rather than another adjective.

Motion uses the same narrow seam. `anims_nostrike_v1.glb` began as the five clips
players watch most — `idle`, `run`, `bat_stance`, `swing_contact`,
`swing_follow` — with economy and held beats in place of the shared sine-driven
motion. Her next pass completes the performance packet's priority set with a
practical collar-and-foot `idle_fidget`, a compact `cheer_fierce`, and an
`upset_fierce` that stomps once and breathes the frustration back down. Contact
remains physically derived on frame 7, the loops close exactly, and the ground
solve is the same one used by the shared library. The animation review labels
all eight `★` and leaves the omitted names on shared `▪`, proving a character
can improve in place rather than waiting for a new 43-clip monolith. The
direction-to-ship gates learned from this pilot are now captured in
`docs/v2/character-production-playbook.md` for the rest of the roster.

The follow-through pass closes the pilot's two remaining production gaps.
Junebug's shipping mesh now uses two-bone skinning bands at the neck, elbows,
wrists, knees and ankles plus rounded child-bound kneecaps, while the permanent
proxy stays rigid. Her roster line is generated locally with the pinned
Apache-licensed Kokoro model and a named stock voice, promoted through the same
48 kHz/24-bit master contract and disclosed on the title. The production
playbook now carries the literal A-to-Z operator sequence from roster audit
through merge.

### Big Talk Theo character pass — swagger without the salesman

Theo is the second complete signature-character proof. His approved turnaround
at `docs/v2/concepts/theo-turnaround.png` resolves the performance packet into a
broad tapered face, deliberately oversized cap and constructed open varsity
jacket. Those changes exist only in `kid_calls_shot.glb`; the permanent fallback
stays generic. The production mesh also uses the same two-bone joint bands that
made Junebug's close-up bends read as connected forms. The delivered geometry
review is recorded at `docs/v2/concepts/theo-in-game-review.png`.

`anims_calls_shot_v1.glb` replaces nine clips: the five high-frequency baseball
beats, his wandering `idle_fidget`, the held `pose_card`, and goofy win/loss
reactions that overcommit and catch their balance late. Contact remains derived
on frame 7, all loops close, and every take passes the shared ground solver. His
draft line is generated locally with Kokoro's named `am_puck` stock voice at
1.06×, promoted through the lossless master contract and covered by the same
AI-performance disclosure. The editable `theo-pilot.blend` packs the approved
turnaround for future sculpt iteration while the deterministic Node exporter
remains the contract-safe shipping path.

The September 20 hand-reference pass revisits Theo after draft screenshots
exposed defects that the previous elbow-weight and batting-position tests had
missed. His upstream source now contains a palms-down hand with separate finger
roots, distal curl hinges, an opposing thumb, outward-facing digit caps, and
blended roots. The delivered rig uses 41 bones under the unchanged 42-bone cap.
`HandPose` opts into the complete optional hand chain, separates elbow flexion
from forearm roll, blends finger poses, and leaves older rigs unchanged.
The batting solve seats the handle across this palm's surface and preserves
both hand contacts. A user-reported folded batting wrist exposed that anchor
contact alone was insufficient; grip roll and elbow swivel are now solved
together, with forearm pronation and continuous shoulder orientation. The
[reference report](v2/art/theo-hand-reference.md) records the correction and
its 120 Hz wrist/roll checks. His bunt now uses a separate split grip, a
barrel-hand cradle, a turn toward the pitcher and bent knees; preparation and
recovery move around the face while the receiving phase holds the bat steady.
Draft gestures use explicit arm poses that keep his face
clear. Jacket and tee share spine-weight falloff, with clearance for the inner
layer during large turns. The upset gesture also uses absolute arm poses:
additive shoulder rotations had driven the upper arms through the jacket.
Its rebaked take keeps the elbows outside the torso through the shrug and
slump. The subsequent [throwing pass](v2/art/throwing-reference.md) rebuilds
the shared overhand and quick throws, including Zoom's seated variants, and
shows preparation during the existing live-play transfer clock.

This is a Theo reference pass, not a claim that the other 29 characters have
the new hands or that the game has reached Backyard Baseball parity. The
review includes palm/back/side views, actual two-hand grips, draft screens,
all 43 action families, and a recorded transition sequence. The independent
fidelity record remains authoritative about unfinished character art; a green
bone, skinning, or bat-clearance test is never visual approval.

### Zoom Ramirez character pass — the chair is part of the athlete

Zoom completes the three-character production proof. His approved turnaround
at `docs/v2/concepts/zoom-turnaround.png` treats the child and compact sport
chair as one fast silhouette: cambered drive wheels, bright push rims, forward
casters, a low bucket, tucked legs and a swept spiky crown. The shipping model
keeps the chair root-bound to the sim while the upper body retains the organic
two-bone deformation bands used by Junebug and Theo. Its neutral delivery
review is recorded at `docs/v2/concepts/zoom-in-game-review.png`, and the
editable `zoom-pilot.blend` packs the direction target for later sculpt work.

`anims_wheelchair_ace_v1.glb` replaces nine clips. Wheel propulsion, quick
pivots and field readiness are authored through hands, shoulders and torso;
batting keeps contact derived on frame 7; and the cool win/loss reactions end
on the small inside-joke glance from his performance brief. His exact draft
line is generated locally with Kokoro's named `am_michael` stock voice at
0.98×, promoted to the lossless master and runtime MP3, fingerprinted, and
covered by the player-facing AI-performance disclosure. With all three
signature passes complete, production moves to Batch 1: Big Lou, Tank and Mimi
Mash.

### Tank character pass — enormous impact, economical effort

Tank is the second completed Batch 1 character. His approved turnaround at
`docs/v2/concepts/tank-turnaround.png` resolves the brief into a low, wide,
bald silhouette with a massive tee, short planted legs and sleepy compact
features. The production-only model broadens and rounds those forms while
keeping organic two-bone bands at every major joint; its delivered neutral
review is `docs/v2/concepts/tank-in-game-review.png`, and the editable
`tank-pilot.blend` packs the target for later source work.

`anims_tank_v1.glb` replaces eight clips: the five high-frequency baseball
beats, his economical `idle_fidget`, and fierce win/loss reactions. Slow loads,
full commitment and heavy settles communicate strength without monster,
caveman or tough-guy acting; contact remains derived on frame 7. His exact
draft line is generated locally with Kokoro's named `am_eric` stock voice at
0.9×, promoted to the fingerprinted lossless master and runtime MP3, and
covered by the player-facing AI-performance disclosure.

### Mimi Mash character pass — every shape points forward

Mimi completes Batch 1. Her approved turnaround at
`docs/v2/concepts/mimi-mash-turnaround.png` resolves the brief into a dense
curly halo, proud chin, broad constructed hoodie pocket, strong childlike
forearms and a spring-loaded stance. The production model retains that read in
three useful LODs under the 400 KB contract, with organic two-bone joint bands;
its delivered review is `docs/v2/concepts/mimi-mash-in-game-review.png`, and
`mimi-mash-pilot.blend` packs the target for future source work.

`anims_mimi_mash_v1.glb` replaces eight clips: the five high-frequency
baseball beats, her fence-pointing `idle_fidget`, and fierce win/loss
reactions. Fast ignition, whole-body rotation and one elastic rebound make the
performance enormous without turning competitive joy into anger; contact
remains derived on frame 7. Her exact draft line is generated locally with
Kokoro's named `af_nicole` stock voice at 1.08×, promoted to the fingerprinted
lossless master and runtime MP3, and covered by the existing player-facing AI
disclosure.

### Blender-authoritative fidelity correction — art direction reaches runtime

The six character passes above proved the rig, performance and delivery
contracts, but their editable `.blend` files were downstream review containers:
they imported GLBs produced by the procedural roster generator. The approved
turnarounds therefore influenced primitive choices without ever becoming the
shipping mesh source, which left a visible gap between concept art and motion.

Finished meshes now travel in the other direction. Blender evaluates the
upstream source geometry; the promotion wrapper remaps Blender's hierarchy-ordered
skin indices and inverse-bind matrices together into the existing canonical
order, compacts vertex colours and weights, stamps source and concept hashes,
then runs the unchanged model validator. A receipt makes any later procedural
overwrite fail CI. Deterministic review boards place the approved turnaround
beside front/profile renders, the live toon-shaded hero and a native 40-pixel
read, with scored gates for silhouette, proportions, hair, clothing and face.

The first board exposed a second failure: provenance was correct, but Mimi's
"sculpt" still scaled proxy vertices and added ring curls, while builder-entered
4/5 scores could call that approved. Her approval is revoked. Approval now
requires authored-model hero plus run/contact evidence and a named human signoff
bound to the current board hash.

Junebug is the replacement reference-sculpt pilot. Her three LODs were rebuilt
against the turnaround rather than deformed from the proxy: tapered head and
body proportions, skull-hugging hair and swept ponytail, signature red/coral
kit, piping, cuffs and shoes, plus a character-specific 16-expression atlas.
The anatomy polish replaces intersecting arm blobs with tapered two-bone
surfaces, corrects cuff orientation, adds palm/finger/thumb silhouettes, builds
layered sneakers with real soles and toe caps, and refines the jaw and facial
feature construction. Lower LODs retain the read without carrying hero-only
finger, lace or sidewall topology.
The runtime preserves that personal palette and applies team colour only to a
small accent surface. The animation spike now loads the delivered model through
`CharacterFactory`—and prints its source—instead of always showing a proxy, so
its hero, 40px, run and contact evidence finally measure the asset that ships.
Junebug is `candidate`, pending human art-direction approval; Theo, Zoom, Big
Lou, Tank and Mimi remain `needs-polish`. Batch 2 stays paused until all six pass.
*(Superseded — see "2026-08-15 — the campaign reaches candidate on all thirty"
below. Every kid named here is now `candidate`, the `batch2Status` flag is
retired, and `assets/v2/source/character-fidelity.json` is the record.)*

**The 40-pixel panel was clipped on every board for the whole sculpt campaign.**
The zoom strip ran to y=900 while the run/contact thumbnails composited at
y=840, and sharp composites in source order, so the bottom 31px — 4.4 of the 40
source pixels, the shoes and ankles — were painted over on all 30 boards. It
hid because the strip is bottom-padded: the cut lands mid-shin and reads as a
short kid, not a clipped one. It surfaced from the opposite end, when the
reviewer said the read "looks blurry" on the sign-off page — which was a
separate defect (JPEG at 4:2:0 plus a browser downscale over a 7× nearest zoom)
that sent someone looking at the panel closely for the first time. All 30 boards
were re-rendered on a 1600×1150 canvas with the animation row moved below the
strip, and `scoredBoardSha256` was rebound for all 30. **The GLBs are untouched
and the front/profile/hero renders are pixel-identical** — this is the Junebug
demotion's shape (better evidence, not a regression), but it does mean the
`heroAndFieldScale` scores were reached against a panel with no feet in it, and
that category is the one worth re-reading on the corrected boards.

### 2026 parity pass — two city parks, not two palettes

The BB2026 video only exposes two of its eleven fields clearly, so those are the
next two Recess venues: **Tin Can Alley** and **Cement Gardens**. Both are hard
city surfaces, but sharing `blacktop`'s numbers and swapping colours would erase
the reason to pick one. Tin Can is the tight high-wall game—rough service-lane
asphalt, a 16ft brick canyon, fire escapes and three recycling dumpsters.
Cement Gardens is the broader apartment parking court—quicker-than-grass
concrete, a low painted kerb, shop awnings, flower boxes and an espresso kiosk.
The original blacktop remains the slickest and springiest surface in the sim.

They use the existing one-source venue path end to end: `VenueId` and
`VENUE_GEOMETRY` own physical play, `VENUE_LOOKS` owns ground/fence/night colour,
`sceneryPlan` owns deterministic set dressing, and `VENUE_OPTIONS` is tested to
name every playable geometry exactly once. The neighborhood still merges to one
mesh plus clouds. That pass exposed five parks; the breadth pass below completes
the eleven-field roster with equally distinct place stories.

### 2026 parity pass — eleven parks, eleven kinds of baseball

The venue picker now reaches eleven parks. The existing park and sandlot become
**Parks Dept #2** and **Sandy Flats** in the player-facing roster, while the
original fast **Blacktop** remains Recess's own eleventh field. Six additions
close the reference game's breadth: **Steele Stadium**, **Playground Commons**,
**Eckman Acres**, **Dirt Yards**, **Big City Stadium**, and **Super Colossal
Dome**.

They are not six colour presets. Steele is a compact backyard with a pool;
Playground has a 64ft left-to-right fence swing and a school playset; Eckman is
the deepest soft-grass farm with a barn; Dirt Yards pairs a short left line with
bare earth and tire stacks; Big City has maintained quick grass, a block skyline
and bleachers; and the Dome has the quickest turf outside the Blacktop, the
highest padded wall, no outdoor clouds, and a neon structural canopy. Every
profile remains convex, every defensive post remains in bounds, and every
signature prop is planned outside the physical fence and merged into the same
one-scenery-draw budget (plus clouds outdoors).

The sim records each park at birth rather than trusting the adjectives. The
three-seed game fingerprints cover every venue, and `sim.venueRollFeel`
recomputes 60 identical contacts per park. Those measurements make the intended
differences concrete: Eckman produces the longest mean resting ball; the Dome
keeps one live longest; asymmetrical fields change which foul line is cheap.
The original three-venue checksum remains deliberately unchanged, so added
content cannot rewrite the established game baseline.

### 2026 parity pass — the clubhouse remembers

The pickup game remains the largest button on the front door, but the quiet
Clubhouse door now leads somewhere real: it folds the shared pick tally and
`recess_album` into games played, sticker completion, foil wins, trophies and
the player's three most-drafted kids. All thirty roster slots are present;
locked stickers stay mysterious, while an unlocked kid uses the existing street
portrait and speaks their authored line when tapped.

v2 now advances that same album after a completed human game. It records only
the human roster and only after the sim returns a result, so CPU picks remain
neither votes nor earned stickers and an attract-mode game behind a screen cannot
farm the book. The fold is pure (`clubhouseModel.ts`), the stores remain shared
systems rather than v2 copies, and the responsive audit reaches the new scrolling
screen at all six viewport extremes. The strategy, custom-player,
season/schedule and focused-modes shell is completed by the passes below.

The first strategy station is equally concrete: after the draft, all nine kids
appear in a movable batting order with contact, power and speed cues. The chosen
array is passed as `TeamSpec.order`; `planDefence` validates that it is an exact
permutation before using it, while the CPU and every headless measurement that
omits an order retain the existing stat-derived lineup. Field-position strategy
waits until it can present nine jobs without turning the game into a reading
test.

### 2026 parity pass — Recess Week crosses the front door

The v2 title starts or resumes the same `recess_season` save as Classic.
The 3D app loads the league board on demand so the standings and championship
cost nothing on the pickup path. The sim returns folded `KidStats`, while the
shared season reducer accepts `StatEvent[]`. The tested adapter
`seasonModel.statEventsFromLines` reconstructs those events so the same
reducer handles a game in either version. See **Recess Week & the sticker album**
for the current season rules.

### 2026 parity pass — the pickup bench becomes a place

The draft's clipped side card became the full-width schoolyard bench. The live
candidate owns most of the frame, six available kids wait behind them, and the
four most recent picks for each side remain physically visible under YOUR BENCH
and THEIR BENCH. A confirmed kid reacts, then plays the existing `walk_on` clip
across the chalk to the correct side before the CPU takes its turn. The roster
search became a horizontal bench below the place instead of the place being a
small window beside a thirty-card wall. This still borrows the already-loaded
scene objects for one clipped camera pass: no character clone, second renderer,
loader or model instance was introduced.

The Clubhouse gained an icon-first custom-player station: six nicknames, four
play styles, palette swatches, hair, gear and two voices. Its v1-independent
`recess_custom_player_v2` profile materializes as an ordinary `Character` and
uses the existing sim, strategy, matchup and permanent proxy path. It is a
non-voting captain rather than a 31st neighborhood kid: pickup begins with that
captain and a CPU captain already on the two benches, so the player makes eight
authored-character votes; the custom id never enters the draft pool, shared
pick tally, sticker album, production-model manifest or cross-renderer Recess
Week state.

Pickup remains the large one-tap title verb. The quieter MORE GAMES door adds
one-inning batting practice, one-inning pitching practice and a hands-free watch
game. All three pump `simulateGameLive`; a pure control policy decides whether
the top or bottom half exposes human batting/pitching verbs. CPU-only halves
therefore neither wait on invisible input nor claim YOU PITCH on the scoreboard,
and practice/watch games do not dilute the drafted-game pick-rate denominator.

### Instant replay — playback, never re-simulation (2026-09-12)

The last of the "spectacle" items from the 2026-08-08 re-audit, and the one
its own text had the least evidence for: "slow-motion hit cameras" is a
one-line assertion against a storyboard corpus sampled every ten seconds,
which cannot see a rate change at all. What the reference DOES record with a
frame is that BB2026 holds on its catches (the 2026-09-01 instrument note),
and that hold shipped first as `actionCues.playEndHoldSec`, view-side, with
the homer's trot behind it.

The replay that now follows the hold is v1's architecture carried across the
membrane. `render/replayCues.ts` is the pure half: a classifier folded tick by
tick from the play's own events (a dive that becomes a catch, two outs, a
carom, an out on a bang-bang throw — never a homer, whose beat the trot owns),
a snapshot of what the scene DREW each live tick (positions, facing, the clip
each kid was in and where, the ball, the camera policy's input — values, never
the frame, which is mutated in place), and the same camera policy over the
recorded input. `GameView` records one snapshot per drawn tick, and when a
play earns it, plays the tape back at `REPLAY.SPEED` through the same bridge
with each kid's clip SEEKED to its recorded time (`AnimationDirector.seek`),
under letterbox bars and a badge; any tap skips.

Two decisions carry the sim guarantee. The pump is skipped for the replay's
length exactly as pause skips it — the accumulator is zeroed, no sim step is
taken, the game resumes on the same sim instant — so no `pace.*` record and
no seeded fingerprint moves; running it inside the between beat was rejected
because a 3–15 s play at 0.55× would have needed the one between-pitch number
a stopwatch can see extended. And an instrument owns the clock: the first
`devStepFixedClock` call ends any replay and suppresses further ones, so the
layout audit and the presentation smoke probe the state they reached, with
`?replay=1` the deliberate exception that gives the smoke a page of its own.

`simclock.lint.test.js` named this shape as legitimate before it existed here
— "the replay's slow-motion playback clock legitimately scales delta ... a
render-side effect that never reaches the sim" — and the rate is recorded as
inherited, not measured (`render.replay-feel`).

### PR 41 — each park owns its night

The venue chips made night-at-the-sandlot a place a player can actually
stand, so the venues stop sharing one night. `VenueLook` grows an optional
`nightSky` pair — the city court's horizon carries the sodium wash of
streets past the brownstones; the rural sandlot goes deeper and colder; the
park keeps the default navy. One `applySky()` helper now owns every sky/fog
change (boot, the sun/moon flip, the venue swap — which previously would
have kept the old venue's night sky), because the fog-matches-horizon rule
is only safe while there is exactly one place that enforces it.

### Ballpark landmarks and reactions

Classic uses the same landscape in the field picker, at the plate and beyond
the projected fence. A landing, a wall rebound or a tree hit wakes the nearest
part of the scene. Fans jump at the Park, laundry swings in the Sandlot,
hoop nets kick on the Blacktop, sailboats bob behind the Sandbox castles and
the Orchard windmill turns. A direct hit on an apple tree shakes out red fruit.

All eleven 3D parks use live ball events for surface effects. The existing
bounce, friction and wall rebound settings control the speed and duration of
each spray. Both games keep this feedback in the renderer so a reaction cannot
change the next play.

### PR 40 — the venue chips

BB2026 headlines eleven fields behind a binocular select; we had three full
venues — geometry, looks, scenery, sim behaviour — reachable only by URL
parameter. The team screen now carries a venue row (🌳 PARK · 🪵 SANDLOT ·
🏙️ BLACKTOP) under the same preview rule as everything else on it: tapping
rebuilds the field, fence and scenery live behind the screen
(`GameView.applyVenue`, the LookSpike's swap trio with the night option
carried through). The SIM keeps its current geometry until PLAY BALL —
`newGame` re-reads `VENUE_GEOMETRY` — and that mismatch window is deliberate:
the chips only exist on a screen that covers the field. The sandlot's short
porch, dead walls and oak, and the blacktop's springy chain-link all become
reachable play, not just review surfaces.

### PR 39 — the light towers

The night key light finally hangs from something. Four towers join the
scenery plan at fixed sprays (±14° and ±42°, installed rather than
scattered — no jitter), pole + crossarm + a 2x3 lamp bank facing home,
merged into the neighborhood mesh for zero added draw calls. The lamp paint
keys on the night option: grey glass by day, bright warm at night. The
plate camera's ~11° frame top ruled here too — 42ft heads crossed the frame
as bare poles, so the towers stand 36ft with the corner pair pulled wide to
the foul poles.

### PR 38 — fireworks for a night homer

BB2026's night mode answers a home run with fireworks, and it is the right
reward for this audience: no reading, just the sky agreeing with you.
`render/Fireworks.ts` is one pooled additive `Points` — a burst is a
golden-angle shell fan under gentle gravity, hash-free and deterministic-ish
(the pool cursor phases shells apart), one draw call. GameView reacts to the
same homer event the booth calls — three staggered bursts over the outfield
in the batting team's jersey colour, night games only, built lazily so a day
game never pays. The burst HEIGHT is the clouds' lesson re-applied: a
"realistic" 60ft shell pops above the plate camera's ~11° frame top, so the
shells pop at fence-top height, where the reference's do.

### PR 37 — a camera cue per screen

The other half of the diegetic-menus equivalence (`docs/research` item 6):
BB2026 builds its menus as 3D scenes; ours are DOM over the live park, so the
park should COMPOSE for each screen. `GameView.setScreenCue` lets a screen
pin a camera preset that overrides `chooseCamera` while it is up, eased
through the same damp as every play move so showing a screen pans rather
than teleports. The title keeps the behind-plate hero shot; the draft looks
down the whole diamond from DEEP; the team picker frames the defence from
PLAY — the nine kids whose jerseys the swatches recolour, visible around the
chips; the result settles into PITCH_HERO. Null hands the camera back, and
starting the game always clears the cue.

### PR 36 — the sun and the moon on the team screen

Night stops being a URL parameter. The team screen gains BB2026's sun/moon
pair as a fourth chip row, and the choice obeys the screen's own preview rule
— the park behind the picker IS the park the game starts in, so tapping the
moon flips the real sky, fog, lights and scenery live via
`GameView.applyNight` (sky mesh swapped and disposed, lighting rebuilt,
scenery re-merged; the sim never knows what time it is). `?night=1` remains
as the review seed. The NIGHT chip stays cream rather than dark: the picked
state is the gold wash, and a dark chip beside it would read as disabled.

### PR 35 — night at the park, first pass

Gap item 7 — BB2026's headline "first since 2005" feature — as a review
surface: `?night=1`. The parameterisation paid for itself: `buildSky` already
took colours, so night is `NIGHT_TOP`/`NIGHT_HORIZON` exported beside the day
pair — the horizon is the brand's own cool-shadow tone (`SHADE_COOL`), night
being the shadow mix full-frame — with every fog citing the mode's horizon.
`Lighting` gains `night`: a dimmer flood-white key that KEEPS the upper-left
azimuth (the art convention is load-bearing after dark too; that is simply
where the flood bank hangs), navy sky bounce, a low warm sodium fill. The
scenery paints house windows LIT (vertex colour, not emissive — one merged
material serves the neighborhood) and the clouds slate. The day path passes no
option anywhere and stays byte-identical. Not yet: light towers with visible
cones, the sun/moon toggle chip, per-venue night looks.

### PR 34 — the inning break: the green board over the live park

Second slice of gap item 6. BB2026 fills the frame between halves with a park
scoreboard; ours now rides the sim's own beat — the trigger is the yield after
a half's third out (`phase === 'between' && outs >= 3`), which lands BEFORE
the game loop re-tops, so it is sim-paced and the audit's headless pump can
never strand it open. `LiveFrame` gained `lineScore` (the same accumulating
array the result publishes, shared by reference — additive, so the live/drain
identity gate never moved), and the board derives the JUST-finished half's
runs from the totals because the sim's push happens after this yield.
`body.inning-break` hides the rest of the HUD the way `body.screen-open`
does, a tap skips, and the audit gained an `inning break` state so the board
is measured at every viewport. On-deck panels wait for a lineup the frame
does not yet carry.

### PR 33 — the matchup plate, and the event it needed

First slice of gap item 6 (presentation beats): BB2001's corner plates and
BB2026's VS chips exist because a today-line — "1 FOR 2 TODAY" — tells a
six-year-old the story of the game in four words. Three layers, each thin:

- **The sim gained a `pa` observer event** at the two places a plate
  appearance ends, deliberately a RESTATEMENT of the `stats` pushes at the
  same sites rather than a second computation — `result: 'hit'` iff a hit
  stat was pushed, and so on, with the mapping written at the event
  definition. Events are not in `GameResult`, so the golden fingerprints
  never moved. The harness ignores it (it counts PAs from the result) and the
  booth ignores it (it already called the moment off pitch/contact); the
  sound table gives it cues, two of which dedupe with the same instant's
  pitch cue and two of which were genuinely silent moments before — nobody
  cheered a single, and a groundout's putout had no mitt pop.
- **`ui/matchupModel.ts`** is the pure fold; its sweep test plays a whole
  seeded game and asserts the fold equals the result's own per-kid lines,
  because nobody can eyeball "1 FOR 3" against the sim.
- **`ui/Matchup.ts`** is the plate: cream chips, portraits, VS wedge,
  top-LEFT because the mute owns top-right, svh-breathing for the same
  short-landscape reason as the pitch cards, hidden during live plays — both
  reference games collapse their HUD the moment the ball is in play — and
  `display: none` under 430px of height, where its row + the picker's + the
  scoreboard's exceed the frame outright.

Being the first HUD chrome near a frame EDGE, the plate also flushed out a
dormant audit bug of the exact class `asBox`'s own header records: the HUD
path passed raw top-left rects into the centre-convention predicates, so the
plate read as off-frame while 20px inside — and, corrected, the check briefly
surfaced a real 5px scoreboard overflow the displaced arithmetic had been
HIDING at short landscape. Both paths now go through `asBox`.

### PR 32 — the yard kids

Item 5 of the BB2026 gap list, and the cheapest one on it: BB's parks read as
a neighborhood partly because somebody is always WATCHING, and we were
already building all thirty kids — the twelve nobody drafted sat invisible in
the scene. `GameView.placeSpectators` now stands them in the
fence-to-privacy-ring band, facing home, idling with hash-staggered phase so
the crowd does not breathe in unison. Placement is hash-jittered off the
roster index, never random; recomputed per game so a rematch's new bench
watches the new game. The sim never knows they exist and the fence keeps them
out of every play. Twelve proxies at two draws each against the measured
46-draw scene — wall-occluded from the plate cameras (an 8ft fence hides a
kid-height kid, correctly), fully visible from the title, flyover and
live-play rigs, with the odd head peeking over a low corner.

## The 30 characters

Defined in `src/data/characters.ts` (pure content — edit freely). Each has stats (contact/power/speed/pitching, 1–10), a look (`VisualParams`), and an optional `ability`. Three signature kids are implemented via **ability hooks** so they're data-driven, not special-cased in scene code:

- **Junebug** — `never_strikes_out`: a miss becomes weak contact; she literally never whiffs.
- **Big Talk Theo** — `calls_shot`: a confident "HOME RUN, CALLED IT!" bubble every at-bat (always wrong; pure flavor, no mechanical effect).
- **Zoom Ramirez** — `unhittable_pitch`: as a pitcher, drags the batter's timing band down a notch; nearly unhittable (in a wheelchair, drawn as a special-case in the art).

The other 27 span archetypes (sluggers, speedsters, all-rounders, pitchers, weak-but-cute) so the draft has real trade-offs — passing on a stud lets the AI grab it.

---

## Architecture

### Scene flow

`Boot → Schoolyard → (CLASSIC) Lineup → Game → Result → (replay) Schoolyard`. The **Lineup screen** (`LineupScene`, CLASSIC only) sits between the draft and the game: tap-tap swaps set your batting order on a 1-9 portrait column and your positions on a chalk mini-diamond (whoever holds the mound pad starts at pitcher), with big AUTO and PLAY BALL buttons; the pure planning logic (`systems/lineup.ts` — best-arm-pitches, up-the-middle defense priority, classic batting-order heuristic) is shared with the CPU, so both teams field real lineups. In-game, **pitchers tire** (`systems/fatigue.ts`): every pitch drains stamina, a gassed arm sweats on the wind-up and scatters its pitches, and the 🥵 chip opens a bullpen picker (the CPU manages its own). The juice meter also stocks three new spends — 💨 turbo legs, 🧤 golden glove, 🧢 rally cap — and a capped **difficulty ramp** (`systems/difficulty.ts`) sharpens the CPU a notch per game played. Phaser scenes are like pages; state is handed forward as plain objects (`{playerTeam, aiTeam}` into Game; `{scores, playerTeam}` into Result). Global pick data goes to `localStorage`, not scene data. Mid-game there's also a **Pause overlay** (`PauseScene`): the ⏸ corner button (or ESC / P) freezes the whole GameScene via `scene.pause()` — sim, timers, tweens, camera, input — and launches a menu over the frozen field with big PLAY (resume) and HOME (quit to title) buttons plus the mute toggle.

- **Boot** — generates all 30 kids × 15 poses plus the rig's hero tier and the draft's street-clothes variants (~720 SVG textures across two sizes) once, shows a loading bar, hands off to the Schoolyard.
- **Schoolyard** — title screen and draft in ONE continuous world. Title beat: the brick school wears the RECESS SPORTS banner; the blacktop below has chalk four-square/hopscotch and two team pennants; a pulsing PLAY 🔔 button (unlocks audio). Press it and **recess begins**: the school bell rings, the double doors burst open, and all 30 kids stream out (real four-frame run cycles + ground shadows) through the gate and line up against the playground wall in two rows. The stream-out is a real crowd sim (`systems/crowd.ts` — pure, deterministic, unit-tested, same pattern as the live-play sim): launches are metered at the door, kids seek their wall spot with pairwise separation so bodies jostle instead of overlapping, stair/wall-gap constraints funnel the flow, and draw order is y-sorted every frame so nearer kids correctly pass in front; `SchoolyardScene.update()` steps it and positions the sprites directly (feel knobs in `config.CROWD`). The draft happens right there, sandlot style: hover a kid → a floating tag rides above them with their name and a mini stat-bar equalizer (a fast scouting read, no commitment); tap a kid → they step forward, say their name in their own voice (every character has a stable derived voice — `systems/voices.ts`), and a Backyard-style baseball card pops (framed portrait, tagline, a signature-ability chip for the special kids, 1-10 dot skill ratings, big PICK ✓); PICK → the kid shouts their own excited `draftLine` ("Moon shot time, baby!") and *runs across the yard* to your pennant. The CPU visibly wanders a "?" spotlight across the wall before its pick walks to the other side. Waiting kids bob and occasionally hop ("pick me!"). Every player pick is logged to the voting machine. An **⚡ AUTO button** (top-right, any point mid-draft) fast-forwards the rest: both sides' remaining picks fire in rapid succession (`chooseBestPick`, the same greedy value the CPU uses) and the kids sprint to their pennants in a few seconds — auto picks are deliberately NOT tallied by the voting machine, same rule as CPU picks: only deliberate human taps count as preference votes. When both teams have 9, everyone cheers (arms-up pose) in a wave with confetti, then it's off to the game. Cutscene is tap-to-skip. Dev overlays: D pick rates, G art gallery (P poses, A animate). Replays from the Result screen skip the title beat (`straightToDraft`).
- **Game** — BOTH halves are interactive with the same one-button timing input: you bat the top of each inning (swing when the ring closes) and **pitch the bottom** (throw when the mound ring closes; a good throw drags the CPU batter's swing band down, a wild one is usually a ball). **Every ball in play becomes a LIVE PLAY** — a real-time race stepped by the `liveplay.ts` sim: the defending team's nine kids stand at real positions; on defense the nearest fielder glows gold under a bobbing chevron and chases your pointer, with a Backyard-style glowing capsule stretching from your kid to where the ball is headed and a pulsing ring previewing exactly where a fly will drop (`FX.LIVE_MARKER`) — catch a fly = out; grab a grounder, then press near a base and hold to charge a throw — or run the ball to the bag yourself; on offense your runners advance one base per tap ("everybody GO!") while the CPU fields, and stretching into a throw gets you thrown out. Force-outs and fly-outs only (playground rules: ball beats you to the bag = out; caught fly = batter out, runners walk back free). Home runs are detected at launch and keep the classic celebration. Walks, walk-offs, skipped pointless bottom halves, and one bonus inning on a tie. A **difficulty ladder** on the GAME SETUP page (TEE-BALL / EASY / MEDIUM / HARD; persisted per-browser; MEDIUM is the default) picks the feel: TEE-BALL and EASY resolve to the forgiving KID feature set (slow CPU, big grab radius — tee-ball additionally sits the ball on a slow soft-lob tee so any timing makes contact); MEDIUM and HARD use the stricter CLASSIC set where the Backyard-Baseball-style mechanics (pitch aiming, batting cursor, manual baserunning, errors, steals, juice) land behind `MODES.main.features` flags, with HARD seeding the CPU difficulty ramp a couple levels up front. The tier also decides how much the game fields *for* you: the CLASSIC magnet assist that bends your steering toward the ball weakens as you climb, so on HARD getting under a fly is very nearly all your own doing. The internal `GameMode` (`main`/`kid`) is derived from the difficulty. The GAME SETUP page also carries the errors ON/OFF toggle and the 🎯 SWING SPOT / 🥊 PITCH LOCATOR helper toggles (which trim CLASSIC's batting cursor / pitch selection). **Pitch selection & aiming (CLASSIC, both halves)**: on the mound you pick a pitch from a Backyard-style stack of labeled cards on the right edge (`scenes/ui/EdgeCards.ts` — 💨 FAST / 🐢 SLOW / 🌙 CURVE / 🌀 SCREW, plus the juice specials below them showing 🔒 + their ⚡cost until you can afford one) and tap a 3×3 strike-zone cell, then hit the timing meter — meter error × pitching stat scatters the ball off your aim, and the CPU batter judges the ACTUAL crossing point (chases deceptive near-misses, punishes hangers). At the plate the CPU pitcher does the same at you: no red wild-pitch telegraph in CLASSIC — you read the drawn strike zone and the curving, speed-varying flight to decide swing vs take (`systems/pitchkind.ts`, `scenes/ui/PitchSelectUI.ts`). **The 3/4 camera (all modes)**: the field now reads like the classic looking-across-the-yard view — foul lines converge on a pinched fence, base plates pull toward the vanishing axis with depth, and every kid shrinks the deeper they stand (the batter towers in the foreground, outfielders are little). Under the hood the sim and every test still live in the flat logical space; `art/projection.ts` projects positions at draw time and un-projects pointer input, so aiming and steering land exactly where you point. **Two screen views (all modes)**: every pitch plays out in a true behind-home-plate perspective (`scenes/ui/BattingView.ts` — the TV/umpire angle): your batter big in the foreground seen from BEHIND (new rear-view pose art), the pitcher small in the distance facing you, the fielding team's actual catcher crouched at the bottom of the frame, the other seven defenders small at their real positions between the mound and the fence (so the close view shows the same nine kids as the wide field, foul lines spreading from the plate out to the poles), and the ball flying AT the camera and growing; the frontal strike zone / cursor / pitch grid are ~1.8× plate size (`art/plateView.ts` maps plate coords to it, `config.PLATE_VIEW` holds every anchor). The instant a ball is in play, a runner moves, or a steal race starts it HARD-CUTS (white-flash punch, Backyard style) back to the wide 3/4 field — the camera itself never pans or zooms. The HUD and prompts sit on a separate UI camera, with every screen-anchored lane declared in `config.HUD`. The scoreboard is a Backyard-style BOTTOM STRIP (`scenes/ui/Scoreboard.ts`): both teams' logo + name + score stacked on the left with a ▶ marking who's batting, an AT BAT block in the middle (the batter's name and their this-game line — "2-for-3 · 1 HR" — always tallied, both teams, every mode), a labeled B / S / OUT pip count that pulses whenever a pip lights, the inning, and a mini-diamond showing the base state (the STEAL! chips anchor just above it), with the umpire's BALL! / STRIKE! / FOUL! call popping above the strip — so the count is always readable and every pitch visibly changes something. **Poses & play-by-play (all modes)**: batters stand in at the plate in a real side-view batting stance (bat baked into the art — the old runtime bat prop is gone), pitchers wind up with a leg lift, all nine fielders wait in a gloves-out ready crouch, and runners hit the dirt with a dust-cloud slide whenever a throw is bearing down on their bag. Over it all, TWO kid commentators (`systems/announcer.ts` — Pip, a hyped little kid, and Rocco, a deadpan older kid, each with their own voice) trade the play-by-play through `audio.say`: pooled lines per moment with no back-to-back repeats and a rate limiter, the big calls (homers, double plays, THE called shot) always get through — and sometimes come back as a two-line exchange ("It is GONE!" / "NO WAY!"). The players talk too, Backyard style (`systems/chatter.ts`): batters hype themselves stepping in and your fielders heckle the CPU's batters ("Hey batter batter!"), each in their character's derived voice, rate-limited and droppable so they never talk over the booth. **Venues (all modes)**: a picker on the GAME SETUP page (with a live palette preview) chooses where recess happens — 🌳 The Park (the classic field), 🏡 The Sandlot (backyard: slanted wood fence with a SHORT right-field porch so oppo homers come cheap, deep left, shaggy slow grass, and the old oak in left-center that stops rollers dead with a BONK), or 🏀 The Blacktop (chain-link and fast asphalt — grounders scoot). Home-run thresholds scale with each direction's fence distance; bases and mound never move so the sim stays identical (`data/venues.ts`, `systems/venue.ts`, venue-aware `drawField`). **Juice meter (CLASSIC)**: great plays (perfect swings, hits, runs, Ks thrown, catches, double plays, steals) charge a ⚡ meter; spend it on a 💥 POWER SWING (band + quality boost — and Big Talk Theo's power swing is a GUARANTEED home run, the one time his called shot lands) or unlock a SPECIAL PITCH on the mound: the ⚡ CRAZY (huge break + flutter; Zoom's ability halves its cost), the 🔥 FIREBALL (extra fast, flies with a flame trail and a heat glow), or the 🧊 FREEZEBALL (a slow floater that flash-freezes into an ice cube MID-FLIGHT, hangs there wrecking your rhythm, then shatters out and finishes — pure time-remap, so the timing math stays honest). Every special drains triple stamina and gets its own screen-filling launch effect, and each ordinary pitch wears a themed flight trail too (speed lines, lazy loop, crescent moons, spiral, crackling bolts — `scenes/ui/PitchFx.ts`). The CPU has its own hidden meter and spends when trailing, picking among whichever specials it can afford (`systems/juice.ts`). **Steals (CLASSIC)**: with a runner on and the next bag open, a 💨 STEAL! chip appears above the scoreboard strip's mini-diamond during the pitch — arm it and the runner takes off; the race resolves on a strike or a (non-walk) ball against the catcher's arm, with a better jump off slow stuff (fouls and ball four send them scampering back). The CPU's speedsters steal against you too: a 🚨 throw-down prompt appears and a FAST tap sharpens your catcher's arm (`systems/steal.ts`, `applySteal` in `inning.ts`). **Full baserunning (CLASSIC)**: the bases are the controls — during a live play on offense, tap the base AHEAD of a runner to send them, the base BEHIND a mid-leg runner to turn them back. Real rules apply: force-outs only on forced runners; unforced runners must be TAGGED (the CPU carrier hunts off-bag runners, so getting caught in no-man's-land becomes a rundown); caught flies require a real tag-up (stray too far and you're doubled off), and a runner sent after tagging on a deep fly scores a genuine sac fly. Kid mode keeps the one-tap "everybody GO!" with free walk-backs. **Stat-driven fielders & errors (CLASSIC)**: every defender chases with their own speed stat, and errors are real — flies get dropped and grounders bobbled (glove/`fielding` stat), throws sail past the bag (arm/`pitching` stat, worse when the throw meter is overcharged). An error leaves the ball live where it fell and the flustered kid frozen for a beat, so runners take extra bases; kid mode runs the error multiplier at 0. Drafting a good glove finally matters (the draft AI values it too). **Batting cursor (CLASSIC)**: a gold sweet-spot reticle follows your pointer over the plate; a tap swings at the reticle. Contact = timing band × cursor-vs-ball overlap (dead-on keeps the band, fringe costs one, way off whiffs), swing timing pulls/pushes the spray (early = left field, late = oppo), and meeting the ball under/over its center lifts flies or chops grounders (`resolveContactAimed` + shared `buildLaunch` in `systems/atbat.ts`; CLASSIC widens the raw timing windows via `MODES.main.swingTiming` since aim is the new skill). All the juice (below) on a full ballpark backdrop (gradient sky, sun/clouds, a crowd in the stands, an outfield wall with bunting, a dirt warning track hugging the fence arc, haze-tinted treetops peeking over the wall, checkerboard-mowed grass — with each venue picking its own scenery combination via `data/venues.ts` look descriptors: the sandlot's rooftops and planks, the blacktop's brick wall, chain-link, painted three-point arc and hopscotch grid — a manicured dirt infield with mottled-speckle texture, a grass center cutout ringed by real worn basepaths with dirt circles biting into the grass at every bag, hand-limed chalk foul lines and batter's boxes, 3D pillow bases (cast shadow + shaded side face, whole bag lights gold when occupied), mound, and home plate) drawn procedurally (and fully deterministically — no `Math.random`) in `GameScene.drawField()` — with real depth dressing: the sun sits top-LEFT to match the characters' key light, mow stripes converge through the 3/4 projection, the fence has posts and casts a contact shadow, an atmospheric haze band cools the deep outfield, the mound is a lit dome, base bags lie flat on the ground plane, and a high live ball swells toward the camera while its ground shadow thins.
- **Result** — win/lose, team MVP, confetti + voice, rematch.
- **My team, my game**: on the Lineup screen you also pick a **team identity** — a uniform color + a logo emoji; the spoken pair IS the team name ("THE TEAL ROCKETS!") — and both squads take the field in real team jerseys with the logo on the badge (a texture-variant resolver recolors every pose behind the scenes; the CPU fields preset rivals like the Purple Tigers). Pressing PLAY opens the Backyard-2001-style **GAME SETUP** page (`GameSetupScene`) — one screen for game type (⚾ GAME / 🥎 PRACTICE / 👀 WATCH), the difficulty ladder, innings (1/2/3/6/9), errors, helper toggles, RESET ALL, and the field picker with a live preview; PLAY BALL runs the draft (GAME) or a quick random 9-v-9 (PRACTICE/WATCH). 🥎 **PRACTICE** is endless batting practice (no outs, no innings, a big DONE button); 👀 **WATCH** (spectator) sits both teams on CPU auto-pilot so you can just watch a game play itself (a 👀 STOP button exits). ⚙️ **Settings** still holds the independent SFX/voice volume sliders (with live audio feedback) and the game-length pick.

### The golden rule: pure logic vs. view

Everything tricky lives in `src/systems/` as **pure functions with no Phaser imports** — the same discipline as separating service functions from views in a web app:

- `draft.ts` — draft state, strict alternation, and a greedy value function (grabs the highest-value kid left, so leaving a stud on the board costs you); `chooseBestPick` picks for whichever side's turn it is (powers the CPU every turn and the AUTO fast-forward for both sides).
- `atbat.ts` — **Timing is the skill, stats shape the launch.** Swing error → a band (Perfect/Good/Weak/Miss); `resolveContact` turns a contact band into a **trajectory** (grounder/liner/fly, landing spot, hang time) instead of a pre-rolled hit/out — power/contact push the ball deeper, and only over-the-fence homers are decided here. Whether anything else is a hit or an out now *emerges* from the live play. Ability hooks apply to the band.
- `fielding.ts` — **who goes and gets it.** PURE chaser election, no Phaser and no rng. A ball in the air goes to whoever is nearest its landing spot; a ball on the ground goes to whoever can *cut it off* soonest — but only among fielders whose post is near where it will SETTLE (`LIVE.CHASE.LEASH`), and the fielder whose zone it settles in keeps it unless someone gets there `CUT_AHEAD_MS` sooner. Both gates exist because the obvious metric fails in both directions: rank purely on "who reaches it first" and the pitcher fields every grounder (a grounder starts at home, so P is nearest its early path at every angle); leash it but rank on raw time and a third baseman charges across in front of the shortstop for a ball rolling right at him. Re-election happens only when the ball turns up somewhere new — it lands, caroms, bonks, is bobbled, or a wild throw dies — behind a keep-radius, cooldown and margin, so the kid you are steering never flickers out from under you.
- `liveplay.ts` — **the live-play sim.** A tick-based reducer (`startLivePlay`/`stepLivePlay`/`finishLivePlay`) the scene steps every frame with the player's inputs (pointer steer, charge-and-release throws, "everybody GO!" taps). Ball flight/roll, one chased fielder (elected by `fielding.ts`, and it can change hands mid-play), base-covering receivers, runner legs, force races, CPU policies for whichever side the human isn't playing, plus no-soft-lock guards (auto-throw, a hard play-length cap). Emits per-tick events the scene turns into juice. **The ball really bounces**: a landed fly/liner carries its ground speed into diminishing hops (`LIVE.BOUNCE`, deterministic — no rng), then rolls out; hopping/rolling balls **carom off the fence** (reflection off the arc's inward normal — doubles off the wall are real, and the venue's `bounceMult` makes asphalt springy, shaggy grass dead). A hopping ball can only be scooped low (`PICKUP_MAX_H`), never caught for an out. **Fielding assist is mode-tied AND difficulty-scaled**: KID mode is `'auto'` (leave the pointer alone and your fielder plays itself — any real steering overrides instantly); CLASSIC is `'magnet'` (your steering is blended toward the ball while it's loose, so the kid leans the right way), and after the idle-takeover delay with nobody steering a CLASSIC chaser ambles after a loose ball at a fraction of full speed rather than standing frozen while the play runs out the clock. How much the magnet helps is a *difficulty* value, not one global constant: MEDIUM bends 30% of each step toward the ball and HARD only 12.5%, so on the hard tiers ignoring the ball genuinely drops it. The magnet is pure redirection — it lerps between two points each within one step, so it can never move you faster than steering yourself — and the idle amble is always slower than steering, at every tier, so letting go is never the better way to play. **A resting ball is always retrievable**: every settle site goes through `settleBallAt`, which clamps the spot into the field — a wild throw's overshoot used to land outside anywhere a fielder may stand (1B and 3B sit exactly on the foul lines), stranding the ball for the full play-length cap. The sail is preserved by rotating the overshoot to the nearest in-bounds direction rather than truncating it, so an overthrow at first ends up down the right-field line. The scene reports pointer staleness as a raw fact (`LiveInputs.pointerActive`); the sim decides.
- `geometry.ts` — the field's screen-space coordinates (bases, mound, the 9 fielding spots, fence) shared by the sim and the renderer so they can never disagree. The layout is a normal ballpark: bases sit exactly on the foul lines (`FOUL_SLOPE`), foul-pole x's derive per venue from the fence, there's a real outfield band beyond second base, and the fence is a **rounded arc** — `fenceBulge` px deeper at mid-fence than the pole-to-pole chord (`fencePointAt`/`fenceYAtX` evaluate the curve, `fenceNormalAt` gives the inward normal caroms reflect off; the bulge must stay ≥ 0 so containment stays convex). Also owns `clampToField`, the containment clamp the sim applies to fielder movement — a steered or CPU fielder can never be driven past the fence, far outside the foul cone, or off the bottom of the screen.
- `pitchkind.ts` — main-mode pitch types + strike-zone aiming (plate-coord space, scatter model, CPU pitch selection, flight-bend curve shared by logic and renderer).
- `mode.ts` — the persisted game mode (CLASSIC `main` / KID `kid`, migrates the old `recess_difficulty` key) plus the player-facing **difficulty ladder** on top (`getDifficulty`/`setDifficulty` + `DIFFICULTY_TIERS`; `setDifficulty` syncs both the stored difficulty and the derived `recess_mode`), `getFeatures` (per-mode mechanic flags, with an optional `FeatureOverrides` that can only DISABLE — errors/swing-spot/pitch-locator — so defaults stay a no-op), and `resolveLiveParams`, which merges `config.LIVE` with the `config.MODES[mode].live` multipliers, the chosen difficulty's `DIFFICULTY_TIERS[d].fielding` assist multipliers, and the errors override into the flat params object the sim consumes.
- `pitch.ts` — the mirror of `atbat.ts` for the defense half. Throw error → a pitch band (Perfect/Good/Weak/**Wild**); a strong arm forgives sloppy timing; pitch quality shifts the CPU batter's swing band (perfect = harder to hit, wild = usually taken for a ball). Also rolls the AI's occasional wild pitch at the player — the red "don't swing!" telegraph.
- `inning.ts` — count/outs/bases state machine, including **balls and walks** (forced runners only; a bases-loaded walk scores). `applyAtBat` returns the new state **and** a `movements` list (each runner's from→to base) for walks/homers; `applyLivePlay` folds a finished live play's outs/runs/bases back in (live plays animate themselves in real time, so `movements` is empty).
- `gameflow.ts` — game-level sequencing between halves: skip a pointless bottom (home CPU already leads after the top of the final inning), end instantly on a walk-off, grant one bonus inning on a tie.
- `picklog.ts` — the voting machine: `localStorage` tally + rate readout.

Scenes call these reducers and animate the result. This is why the logic is unit-tested (`logic.test.ts`) while the scenes aren't — the bugs live in the rules, and the rules are isolated.

### Layout: measure, then place

Classic pitch and swing cards use the measured panel bounds. Phaser adds the container origin to each tap, so the old centre-relative rectangle only covered the upper left quarter of each card. Locked specials stay disabled.

The one place scene code *does* get a hard rule, because it shipped a visible bug. Every screen is a fixed 960×640 absolute layout, but `pill()` sizes itself to its **rendered** text — so the long-standing habit of spacing a row at a hardcoded pitch (`x0 + i * 140`) was a standing bet that no label would ever measure wider than the pitch. It lost: `🥎 PRACTICE` measures ~142 against a 140 pitch, and on the GAME SETUP page `🎯 SWING SPOT` ended up sitting on top of `OFF` while `🥊 PITCH LOCATOR` ran under the field preview. Because emoji glyph widths depend on the platform's font fallback, the same row could look fine on one machine and collide on another.

The fix is the same split as everywhere else in the codebase — pure math, thin view:

- `ui/layoutMath.ts` — no Phaser, unit-tested: `solveRow` (spend the gap down to `minGap` *before* scaling anything, then clamp at a legibility floor and report `overflow` rather than squash), `solveColumn`, and the collision predicates.
- `ui/layout.ts` — the Phaser adapter: `row()`, `column()`, `columnGroups()` (a heading hugs its own pills; the leftover slack goes *between* groups), and `hitFromBox()`, which derives a tap target from the measured box instead of a hand-written rectangle. Every UI-kit builder publishes its true footprint — stroke bleed, drop shadow, `makeButton`'s bottom lip — so nothing downstream has to rediscover them. It is **measure-then-place, never build-and-place**: `add.text` is the only UI call that draws from `Math.random`, so placing already-built objects is fingerprint-neutral for the goldlog by construction.

And because a layout rule nobody checks is a layout rule that rots, `npm run audit:layout` boots every menu screen headlessly, walks the display list, and fails on any overlap, off-frame element, tap-area collision, or too-small target — across the content that actually causes trouble (all three venues, every difficulty, the longest of the 56 team names, all five Result variants) in both the Fredoka and font-blocked states. It runs in CI on every PR; press **L** in dev for the same check as an on-screen overlay. It is deliberately an AABB audit and not a screenshot diff: half of the original bug was a hit-area collision, which produces no pixel difference at all.

### Character art pipeline

Classic’s SVG portraits now share a tapered jaw and ears tucked behind the cheek. Short hair and curls have irregular silhouettes, and the blush is softer. The 3D menus use these illustrations only while loading or if a rendered portrait fails. The on-field meshes have separate sculpt sources.

No image files. `art/CharacterArt.ts` hand-draws each kid as a **hybrid toy-brand SVG string** — a crisp navy contour around every silhouette shape (the Backyard-Baseball precision that survives sprite-size rendering) with soft airbrushed **gradient volume** inside it and warm-brown interior facial ink, under a single upper-left warm key light (per-kid palette-derived gradients: radial on skin/hair so heads read as spheres, linear on top/bottom garments; cool navy-mixed shadow stops + warm highlight stops; limbs keep offset highlight strokes since gradients on strokes are unreliable), rounded proportions, and real expressions — from `VisualParams`: `skin` / `hair` / `hairColor` / `uniform` / `accessory` plus personality knobs `expression`, `bodyType` (now just a preset), and `freckles`, **and the per-kid silhouette specs that make 30 kids read as 30 different bodies**: `body: BodySpec` (height anchored at the ground line so feet stay planted, shoulder/hip width, belly, neck length, head width/height — every field clamped so content typos can't break the art) and `face: FaceSpec` (eye gap/size/style — classic sclera, button, or heavy-lidded sleepy — nose arc/dot/wedge, mouth width, cheek-blush intensity). Every kid also owns a street `outfit` (tee/stripeTee/hoodie/overalls/dress/jacket in `STREET_COLORS`) worn ONLY during the draft via the `:sc` texture variant — jerseys everywhere else. Hair styles include short/curly/ponytail/buzz/mohawk/bald/afro/pigtails/spiky/bun/long. **Each kid renders in 25 poses** (stand, the four-frame run gait, cheer, the gameplay set bat/windup/windup2/ready/slide/throw/catch/dive, the swing frames swingLoad/swingMid/swingFollow with rear twins, the rear-view rig pair, and the upset/nervous/dodge reactions). Side poses use the classic small-sprite **¾ cheat** — the front-view head rides the side-view body, tilted toward travel — so all hairstyles and expressions are reused verbatim. Every pose bottoms out on the same ground line so texture swaps never make feet pop. `art/textureFactory.ts` base64-encodes each SVG into a data URI and loads it as a Phaser texture keyed by `poseKey(id, pose)` (`id`, `id:run1`, …) in **two size tiers**: a base tier rasterized near display size (1.2× viewBox — the SVG rasterizer downsamples far better than GPU minification, which was the old blur) and a `:hi` hero tier (2.4×) only for the behind-plate rig's 230-288px close-ups (`heroKey`, consumed only by `BattingView`). `art.test.ts` asserts every kid × pose yields valid, undefined-free SVG, that no two kids render identically, and that jersey renders ignore the outfit field. Dev tool: press **G** on the Schoolyard for the gallery; **P** cycles poses, **A** live-animates the run cycle.

### Feel & juice

- **Tunables** in `config.ts`: `TIMING` + `PITCH_TIMING` windows, `PITCH_TRAVEL_MS` + the pitch-meter timings, `FLOW` (all between-moments pacing — next-pitch/next-batter/half-start delays and banner hold times; a banner's hold must be ≤ the FLOW beat that follows it so calls stay readable), `INNINGS` + `MAX_EXTRA_INNINGS`, `WILD_PITCH_CHANCE`, `SHAKE`, `RUNNER_TWEEN_MS`, `SHOW_TIMING_RING`, `AUDIO`, `VOICE` (the two commentator profiles, the `PICK` curated-voice ranking tiers + `GENDER` name-regex voice classification, derived kid-voice ranges incl. the `GENDER_PITCH` boy/girl bands, per-utterance `JITTER`, speech-queue caps, chatter cadence, speech volume), plus the live-play block: `LIVE` (launch distribution, fielder/runner/throw speeds, grab radii, throw-meter and play-length caps, `ASSIST` magnet blend + pointer staleness + CLASSIC idle takeover, `CHASE` chaser-election leash/cut-ahead/hysteresis, `BOUNCE` hop/restitution/carom physics) and `MODES` (per-mode live-sim multipliers incl. `fielderAssist` + `ModeFeatures` flags).
- **`ui/theme.ts`** — the shared UI kit that makes every screen match: the brand font (self-hosted Fredoka), the mascot outline color, and `panel()`/`ribbon()`/`pill()`/`heading()` helpers for rounded, outlined, drop-shadowed chrome. Buttons and draft cards are built on it; the font is awaited in Boot before the Title shows.
- **`ui/effects.ts`** — screen shake, particle burst, floating text, confetti.
- **`ui/anim.ts`** — character animation helpers: pose-texture animation (`runCycle` loops the 4-frame `RUN_FRAMES` gait — reach → pass → crossover → pass, `poseSequence` steps one-shot frame sequences), `groundShadow`, plus procedural tweens (idle "breathing" bob, celebratory squash-hop, pop-in, `enterFrom` staggered reveals, `pulse` attention loops). In-game: a real **four-frame swing** (stance → load → contact frame with a swoosh, timed under the hit-pause flash → follow-through, with a whiff over-rotation), a two-frame pitcher **wind-up** (leg lift → stride/plant), CPU batters **jog to the plate**, and baserunners are the **actual kids** sprinting the bases with real leg cycles, ground shadows, and direction-aware flips. Scene transitions use quick camera fades. Timing lives in `config.ANIM`.
- **`systems/audio.ts`** — free, code-synthesized sound: Web Audio SFX (bat crack, whiff, pop, cheer, pitch woosh) + browser SpeechSynthesis voices + a persisted mute. No files, no cost. Every voice is a `VoiceProfile` (pitch/rate/voiceIdx/voiceGender, from `systems/voices.ts`): the two booth commentators plus a stable derived voice per character. Speakers land on a **curated voice list** — `curateVoices` scores the browser's voice inventory by childlike suitability (real child voices like Edge's "Microsoft Ana" first, then neural/Google voices, with deep novelty voices excluded; tiers in `config.VOICE.PICK`) and partitions it into mixed/boy/girl sublists by name regex (`VOICE.PICK.GENDER` — the SpeechSynthesis API exposes no gender), so each kid's voice matches their `voiceGender` from `data/characters.ts`; when a browser offers no gender-marked voices, gendered pitch bands (`VOICE.KID.GENDER_PITCH`) keep boys and girls audibly apart on the mixed list. Each utterance gets a tiny pitch/rate jitter (`config.VOICE.JITTER`) so repeated lines don't sound robotically identical. A small speech queue keeps lines from cancelling each other — big moments flush it, chatter only speaks when everything is quiet.
- In-game juice: a contracting **timing ring** teaches when to swing; band feedback (PERFECT!/GOOD!/…); contact pop + shake scaled to hit size; a held **contact frame** (white pop + a beat in the plate view) before the cut to the wide field; the live hit ball streaks a fading trail and stamps a chalk ring where it lands; runners actually run the bases and cross home with a burst.
- **New verbs (CLASSIC)**: pre-pitch **swing-type chips** (🛡 safe = choke up for contact, 💪 big = crushed-or-nothing, 🤏 bunt = a dead ball in front of the plate) reshape the timing windows and the launch (`systems/atbat.ts` `timingForSwing`/`SwingType`); on defense a quick **tap mid-chase = DIVE** — a short reach burst that turns just-out-of-reach liners into highlight catches, and an empty dive leaves your kid face-down in the grass with the ball live (`LiveInputs.dive`, `LIVE.DIVE`). Every kid also has a real **batting stance** now (`VisualParams.stance`: open/crouch/high) plus throw/catch/dive action art and dedicated mid-swing/follow-through frames in both the side and behind-plate views, batters waggle the bat while they wait, and every hand is drawn (chunky fists wrap the bat handle, fingers spread on cheers and scoops) instead of the old circle mittens.
- **Where the feel numbers come from** (`scripts/measure/` + `scripts/measures.json`): a small measurement instrument for reading real Backyard Baseball 2001 footage, because every "Backyard feel" constant was originally tuned from memory and the one number that got written down was wrong — a claimed 234px basepath that is actually 179.6px, which left home→1B ~40% fast for months. `lib.js` is pure math (robust order statistics, a spread **floored at one frame period** so no measurement can claim more precision than the instrument had, and a **derived** confidence — n and spread decide it, never an operator); `video.js` is the ffmpeg side (play indexing by scene cut, motion tracking, **background subtraction** — a temporal-median background plus foreground blobs, which is how you find a ball in a venue whose fence and crowd are the same colour as it — and the screen-capture helpers that find the emulator window and tell game footage from desktop by pixel structure alone); `screenshot.js` recovers exact colour from ScummVM's integer window blit and refuses when the source has been filtered. `measures.json` holds the records — each names the `config.ts` constant it informs and carries a status that `conformance.test.js` asserts on every `npm test`, so a measurement can't go stale unnoticed. **Result so far**: BB's field is true *perspective* where ours is affine (confirmed on **three** venues from two independent sources). Its foul slope turned out to be a *per-venue* property spanning 1.197–1.241 — a third venue overturned an earlier record that had read a tight two-source agreement as one global 1.240, and our 1.2 sits inside the band. **Pitching was re-measured against a real clock** (2026-07-26: a fastball flies **1227ms** at an average arm, `PITCH_SPEED.MAIN_BASE_MS` 297→1350, with `ANIM.WINDUP_MS` 380→800 — our pitch had been ~5× too fast with half the telegraph. The superseded "270ms" reading, and the 727 and 250 before it, all marked *release* at the first frame the ~5px ball could be **spotted** against the grass, which is late by construction; magnify ≥2× before judging any frame. `pace.pitchCorridor` stays `awaiting-measurement` at n=1 under the repo's own n<3 rule) **— and the dead time between pitches** is now FILLED rather than merely waited out — the catcher throws the ball back and the pitcher gets set, skippable with a tap, exactly what BB does and what its absence had us reading as "too fast"; a 10s idle clock on the mound throws for you if you never pick a pitch). **The pace is measured AND retuned** (2026-07-24: `RUNNER_SPEED` 85→42.8, `FLY_HANG_MS` →2875–5075, `BETWEEN_PITCH_MS` →2550, with every coupled speed/delay scaled 1.987× but *not* measured). **And the first of those scaled-not-measured constants has now been fixed** (2026-07-28): fielders were running at **2.48× runner speed** — the slowest fielder in the game outran the fastest baserunner, and an outfielder could carry the ball to the plate in 2.5s against a 4.2s basepath leg. The number had sat unchanged through *five* consecutive runner slowdowns and then been faithfully scaled by the retune, because it was the one pace constant with no record and no conformance pin. Fielders and baserunners are the same kids, so the ratio is now **1.0** (`LIVE.FIELDER_RUN_RATIO`), and both it and the per-mode multipliers are pinned. Two latent bugs surfaced the moment fielders stopped being fast enough to paper over them: doubling a runner off a caught fly only ever worked by the carrier *footracing them for a tag* (the throw was gated behind 2.3s of stacked delays), and a runner turned back from the plate could settle standing on home with no run scored, silently vanishing from the inning. Both fixed. **A CUTOFF RELAY now makes outfield balls hits** (2026-07-29): watching the BB2001 capture settled it — an infield grounder is fielded and thrown to first for the out, but a ball that lands on the outfield grass is relayed outfielder → cutoff man → pitcher while the batter runs to THIRD, and BB never *attempts* a throw to first from out there. Ours now does the same (`LIVE.RELAY`, CPU defense in CLASSIC): a deep gap ball is a clean double instead of an out by 0.9s. It is not a geometry fix — BB's field proportions turned out to match ours within a few percent. Offense went from **0% of balls in play** to ~7%; real baseball is ~30%, and the remaining ceiling is that flies are still almost always caught and grounders are cut off in the infield before they ever reach the grass. What the earlier speed change did **not** do is make base hits possible — every ball a fielder reaches is still an out at first, and the next lever is the throw ratio (CLASSIC throws at 9.65× runner speed; kid mode, which does yield hits, throws at 4.60×). Originally: BB runs home→1B in **4200ms** (n=3) against our 2113ms, so we cover the basepath in half its time — recorded as a `known-drift` with the retune deliberately held for a separate pass, since `RUNNER_SPEED` is coupled to the CPU reaction/throw delays. **Fly hang is measured too** (n=4): BB's flies hang 2875–5075ms against our 2000–2900ms — measured not from the ball, which BB often draws into a picture-in-picture inset, but from the big green landing-preview disc it paints on the grass for exactly as long as the ball is airborne. The result reversed the assumption it was meant to confirm: our flies are only 14–38% long *relative to the run*, and in absolute terms BB's are LONGER, so slowing the runner without lengthening the flies would overshoot. Between-pitch is measured as well (n=3): BB takes 2550ms from the ball arriving to the pitcher having it back, against our 1250ms — but that one is already correctly *proportioned* to the anchor, so it scales along with the runner fix rather than needing its own judgement call. What remains unmeasured is the pitch corridor, the umpire-call delay and the contact→depart beat; each record names the work that would close it, and a test refuses to let one stop saying. A second pass also closed a loophole the instrument had left open: two `src/config.ts` comments asserted Backyard measurements that no record backed, and a test now refuses to let a comment claim one without a record — the record is allowed to say "not measured", but not to imply otherwise by silence. The pass also had to *reject* a rival explanation before any of it counted: a ~4.2s leg was almost perfectly explainable as an emulator running a frame-locked game 1.4× slow, and `instrument.clockValidity` is the test that ruled it out.
- **Big-moment spectacle** (`scenes/ui/Spectacle.ts`): home runs get the full show — a gold star-trailed ball soaring over the fence, fireworks, crowd flashbulbs, confetti — and the juice spends get signature screen-filling effects (gold sun-ray burst for the power swing, electric bolts for the crazy pitch, a hot orange wash + rising embers for the fireball, an icy wash + crystallizing snowflake for the freezeball). **Reaction art**: every kid has baked `upset` and `nervous` poses (plus reaction expressions) — strikeout victims turn to the camera and slump, a two-strike CPU batter sweats while you pick your pitch, and a kid who boots a ball wears it on their face (`anim.reactPose` / `BattingView.reactBatter`).

---

## Key design decisions (and why)

- **Phaser + web, not a native engine** — free, instantly playable via a link, no app store, fast iteration. Matches "free game for kids."
- **SVG art generated in code** — zero asset cost, infinitely editable, crisp at any size; a stand-in until/if real art is commissioned.
- **Pure-function game logic** — testable, reasoning-friendly, and it lets a first-time-gamedev developer separate "my rules are wrong" from "my animation is wrong."
- **Free static hosting (GitHub Pages)** — no server, no running cost; the one place that eventually needs a backend (aggregating pick votes across players) is deliberately deferred.

### Recess Week & the sticker album

**🏆 SEASON** opens the same league in Classic and 3D. Draft nine once.
Each week has five weekday games, a six-team standings table and a Saturday
final for the top two. Three weekday wins earn a pennant. The final counts
toward individual awards and stays separate from the weekday standings.

**Playground → City → All-Star.** Winning or tying the final moves your team
up a league. Last place moves down one. The ladder stops at either end.
City and All-Star rivals choose their nine from progressively larger pools
using the standings' strength ratings. The player's difficulty setting stays put.

**Next Week** keeps your team, saves your league and title count, and starts
a new schedule with fresh stats. **End Season** retires the team so the next
visit starts a new draft. Both buttons award the week's individual trophies.
The sticker album keeps those trophies, draft stickers and win foils.
The existing `recess_season` key holds the optional career record.
Saves without it start at Playground week one with all games and stats intact.
`systems/leagueProgress.ts` supplies both games with the same progression,
matchup and Friday substitutes.

- **📼 Instant replay (CLASSIC)**: highlight-worthy live plays — a catch off a dive, a double play, a ball off the wall — re-run themselves in letterboxed slow motion before the game moves on (tap to skip). Implemented as position-snapshot playback through the ordinary live-play renderer (`systems/replay.ts`), never re-simulation.

### Pass-and-play 2P (👥 VS)

Two kids, one device. GameScene now runs on a **two-seat model** (`SeatState` — team/score/lineup/pitcher/plan/fatigue/juice/identity per seat, resolved by `battingSeat()`/`fieldingSeat()`): in VS mode both seats are human *batters* — the batting player holds the device for their whole half (swing aiming, swing-type chips, steals, sends), while the defending team is CPU-pitched and CPU-fielded, so the device never has to change hands mid-pitch. Both kids draft face-to-face (every tap is a real voting-machine pick), each sets their own lineup and team identity on back-to-back Lineup passes, and a full-screen team-colored **handoff splash** ("THE TEAL ROCKETS, YOU'RE UP!" — tap when ready) gates each half. PvP balance: no CPU difficulty ramp, no CPU juice spends against an absent human, the juice meter follows whoever's batting, and the winner's team name headlines the Result. A seeded **gold-log harness** (`scripts/goldlog.browser.js`) guards all of this: solo CLASSIC and KID games are byte-identical before and after the seat refactor.

### Two-device online play (🔗 FRIEND)

Two kids, two devices, zero backend: WebRTC through the free PeerJS cloud broker — the site is still pure static files. Kids exchange a **four-emoji room code** (the wire id is alphanumeric hex; the emoji are just its kid-readable rendering), then draft face-to-face over the wire (each device tallies only its own picks — real votes; picks are ack'd and retransmitted until confirmed, so a transient connection blip can't strand the draft), set lineups concurrently, and play a full game. The **host runs the one true sim**; the remote player's decisions enter at the exact seams the CPU used to fill (their pitch meter and swing timing resolve on *their* device — latency can never eat a timing window), and the **guest never simulates**: it mirrors semantic beats and renders live plays by streaming positions-only `ReplayFrame`s at 20 Hz through the same `LivePlayView` the instant replay uses, interpolated to 60 fps with `lerpFrames`. No free text travels on the wire (identities are color/logo indexes). Disconnects pause under a "Looking for your friend… 🔍" overlay with a 30-second wall-clock reconnect window; a lost friend mid-play is finished by the CPU policies, and a timeout ends in a no-blame "GOOD GAME!". Pure pieces in `src/net/protocol.ts` (+ `lerpFrames` in `systems/replay.ts`), the only peerjs import in `src/net/peer.ts`, entry via `scenes/LobbyScene.ts`.

In Classic, tap as soon as the steal alert appears during the pitch. THROW READY
confirms the tap. A foul, walk or ball in play cancels it. Defenders who wait for
the wide view get a second to read the prompt before the original 900 ms scoring
window starts. The host allows both intervals plus network slack. The throw and
runner now arrive in the order the race decided. In 3D, the existing early throw
also shows READY while the pitch is in flight. Its physical race is unchanged.

The three edges the first version left open are closed (protocol v9). **Steals are human on both ends**: a guest batter arms a steal on the same 💨 chips and it rides the `swing` message, and whichever kid is defending gets the 🚨 TAP prompt on their own device — a remote defender's reaction time travels as one number (`liveInput.stealTap`), so latency cannot eat the window, and the host parks the race for it exactly as it parks for a pitch or a swing. The guest plays the dash off a `steal` message instead of watching a runner blink between bags. **The guest changes its own pitcher**: every `HudSnap` now carries both arms' stamina, so the guest's 🥵 NEW PITCHER chip appears when it should; the change is a `relief` request the host validates, and the host's own change is announced the same way. The CPU no longer manages a remote kid's bullpen. **PLAY AGAIN on the Result screen is a two-tap vote** (`RematchVote`): the channel stays open, the button says it is waiting, and when both kids have tapped both devices walk back into the networked draft — a fresh draft, because the picks are the product.

Building those against two live browsers found four faults the mode had shipped with, all fixed in the same change. **Jerseys:** a guest's device baked jerseys for its own nine twice and never for the host's, so the host's whole team drew as missing-texture boxes on the guest's screen; and a kid-mode online game, which skips the Lineup screen, had nothing baking jerseys at all. Lineup now bakes the right nine, the net draft bakes both on its way out in kid mode (while it is still ticking the session), and `GameScene.preload` is the backstop. **The lineup handoff:** `lineup` is sent once, and a device still finishing the draft ceremony dropped it — leaving that kid on "waiting for your friend…" forever while the other started a game alone; the draft scene now keeps it for the Lineup screen. **Heartbeats:** the Lineup screen never ticked the session, so a device parked there sent nothing and the other end called the channel lost. **Soft disconnects never healed:** a quiet spell longer than `NET.STALE_MS` with the channel still open — a tab switched away, a stalled clock — put a session into recovery that only a guest re-dial could end, so a host that noticed first waited out the whole 30 seconds and ended the game on a friend who was already back. Traffic on an open channel now ends the recovery (`net/peer.ts`), and a guest that recovers asks for the snapshot (`resync`) because only the host can send `resume`. An 8-second stall mid-game was measured both ways: 30 seconds to GOOD GAME before, an instant resume after.

### Two-device online play in v2 (🔗 PLAY A FRIEND, under MORE GAMES)

v2 plays a friend on a second device with the same room codes, the same broker and the same session layer as v1 (`src/net/peer.ts`, shared and still the only peerjs import — loaded lazily, so the front door does not pay for WebRTC until the lobby opens). A v2 hello says `game: 'v2'`, so a CLASSIC device that dials a v2 room is told it is the other game rather than left to desync.

**The host runs the one sim and the guest never simulates** — v1's rule, for v1's reason — but the mirror is built differently, because v2 already had the seam. `GameView` pumps a generator: it calls `next(inputs)` and draws the `LiveFrame` that comes back. The guest pumps a `RemoteGame` (`src/v2/net/frameWire.ts`) that answers the same `next()` with the host's frames, each preceded by the sim events that led to it. So the guest's windup, pitch flight, play-end hold, camera, callouts and sound are `GameView`'s own code fed the same sequence, not a second implementation. A test plays a whole game through encode → JSON text → decode and requires the guest to be handed, tick for tick, the frame the host yielded, every event in order, and the same final result.

**A live play is sent as what changed.** One frame per sim tick is about 3.8 kB of JSON; a structural diff against the previous frame (`jsonDelta.ts`) is 374 bytes on the test's seed — roughly 22 kB/s at sixty ticks where whole frames would be 226. The diff is generic rather than a hand-kept list of "dynamic" fields, so a field added to `PlayState` cannot be forgotten on the wire. Every non-live frame and the first tick of every play go whole, which makes each one a resync point.

**Every timing window resolves on the acting device.** A swing is `atSec`, seconds into the pitch on the batter's own screen, and a throw down likewise, so latency cannot eat a window; what it costs is a short wait while the host holds a finished pitch for the guest's word that its own window has closed (`OnlineSeat.ts`, `NET_GRACE_SEC`). **Online the sim has no side to guard** — it is run as pass-and-play runs it, with no human side — so `inputWire.ts` is the guard: each kid's verbs are admitted only for the role they hold this half, and everything off the wire is rebuilt field by field before it is believed. Tests assert it as behaviour: a guest's swing changes the game while it bats and changes nothing while the host does.

**One subscriber for the whole match** (`OnlineMatch.ts`). Each of v1's online faults lived in the gap between one scene unsubscribing and the next subscribing; v2 has one listener for the life of the session, and whatever arrives before its screen exists is kept — the friend's picks queue for the draft, game traffic queues in the seat. The draft is the same alternating board with the friend picking where the CPU would; each device votes only for its own nine (`draftSession.pickByFriend` does not vote). No PLAY BALL tap: both devices go together after the last pick. Pause is both devices'; a dropped channel pauses under LOOKING FOR YOUR FRIEND and resumes with a whole frame; a friend who leaves is GOOD GAME and never a reason. PLAY AGAIN on the Result is the two-tap vote, into a fresh draft.

Not in this first version: a batting-order screen (the drafted order bats), the custom captain, and instant replay (it stops the pump, and two pumps must stay in step). Reading the live-input path for this also turned up a likely fault in SOLO play that this change does not touch: `GameView` sets the steering pointer on any live tap, including a batter's tap on a base, and the sim applies a pointer to the fielding side without asking whose it was.

## 2026-08-08 BB2026 production re-audit — parity is not polish

The 41-minute reference video was compared again against the deployed v2 at the
same 1280×720 frame. The engineering checklist above was honest but insufficient:
it proved that the right *systems* existed, while the side-by-side still looked
like a prototype next to a shipped game. The remaining gap is production value,
in this order:

1. **Characters and animation.** The thirty generated GLBs satisfy the asset
   contract and keep every kid distinct. Junebug, Theo, Zoom and Big Lou now
   have production silhouettes, organic joint weighting and character-authored
   partial motion; the remaining roster models and shared clips are still
   primitive fallbacks beside BB2026's sculpted faces, clothing, hair and
   expression. The first performance pass gives all 30 kids explicit hero stance,
   emotional spirit and tempo direction, coordinates body clips with the face
   atlas, de-synchronizes blinks/fidgets, and expands the contract with four
   distinct win and loss takes. The schoolyard also restores each undrafted
   kid's authored personal colour instead of flattening the cast into two team
   kits before teams exist. This removes the synchronized-mannequin failure
   while leaving the dominant quality gap honest: organic models and
   character-authored motion still need to roll through the roster. A generated
   30-character production packet now directs each kid's
   sculpt, motion, casting, read and anti-caricature boundaries, and optional
   partial animation files let those individual takes override the shared
   library kid by kid. Commission the shared movement language first, pilot
   Junebug, Theo and Zoom as complete performances, then replace the roster in
   reviewed batches through the existing validator and A/B page.

   **Sculpt: done to `candidate`, all thirty (2026-08-15).** Seven batches,
   PRs #123–#137, plus a stance-and-mouth pass (#140). **Acting: all thirty
   (2026-09-11).** `anims_<id>_v1.glb` takes exist for every roster kid: the
   six pilots, then Batches 2–8 in one day through the same path and gates
   (`docs/research/backyard-2026-reference.md`, that date). They are
   generated, disclosed stand-ins on the same footing as the pilots —
   acceptance rule 5 of the performance brief still asks the maintainer to
   record provenance — so the shared library is now a failure fallback only.
   The remaining distance on characters is the 4→5 sculpt polish and any
   per-kid take the maintainer wants re-directed, not sculpting or acting
   from scratch.
2. **Venue art density.** Eleven parks now play differently and carry signature
   props, but their houses, foliage and ground are low-poly procedural forms.
   The reference layers hand-authored buildings, vegetation, decals, litter,
   flowers, weathering and small story props to every edge. Build one production
   modular environment kit, prove it on Parks Dept #2, then roll the kit through
   the other ten without breaking the scenery draw/triangle gate.
3. **Audio identity.** Recess has complete cue coverage, a free local AI voice
   production path and promoted masters for Junebug, Theo, Zoom, Big Lou, Tank
   and Mimi Mash;
   BB2026 still has richer commentary, music, bespoke impacts and crowd
   reactions. Cast the roster from
   named stock voices after each character batch establishes its personality,
   and produce the two commentators through the same disclosed path. Keep the
   existing cue map as the executable coverage contract.
4. **Diegetic shell art.** Recess's DOM screens are usable and complete, but the
   reference's treehouse stations, floating trading cards and field-select
   binocular view feel like physical places. Replace generic emoji/card art with
   commissioned icons and a small set of reusable 3D clubhouse props; do not
   rebuild the already-tested navigation or storage models.
5. **Spectacle and optional arcade systems.** The reference adds slow-motion hit
   cameras, stronger impact staging, hustle, defensive shifts, juice/stamina and
   special pitches. Recess already has the healthier measured core—timing,
   location, steering, dives, throws and manual sends—so add spectacle first.
   Treat power-ups and shifts as product choices, not automatic parity work.

The first engineering slice from this re-audit is deliberately small and broad:
the gameplay scoreboard now uses the cream outlined sticker language, the ball
casts a height-responsive readability shadow, and the one human-controlled
fielder carries a gold ground ring. These close visible inference costs without
changing a single sim outcome.

### Production plan delivered

The five-phase plan above was executed as one production pass on 2026-08-08:

1. **Characters and animation:** all thirty roster GLBs were regenerated with
   richer face, clothing and footwear detail while remaining inside the shipped
   LOD/size contract. A single delivered `anims_recess_v1.glb` now carries the
   forty-three marker-compatible clips; the runtime and animation spike load it
   first and retain the procedural clips only as a per-clip failure fallback.
   Optional partial `anims_<id>_v1.glb` files replace named clips for one kid at
   a time, with all thirty performances directed in a generated production
   packet. This establishes the batchable character-acting pipeline now proven
   on the signature trio and Big Lou; shared fallbacks remain visibly labelled
   until each remaining kid completes the same gates.
2. **Venue art density:** one reusable scenery-detail kit—benches, bicycles,
   flowerbeds, mailboxes, chalkboards, crates and pennants—was proved with five
   distinct modules at Parks Dept #2, then composed deterministically across all
   eleven parks. Houses gained foundations, window construction, door hardware
   and facade weathering without adding a second scenery draw.
3. **Audio identity:** six static impact/crowd masters, seven commentator calls
   and one draft line for every roster kid now ship as compressed runtime
   assets. They play through the existing cue and mute contracts, with the Web
   Audio synthesizer and browser speech kept as graceful fallbacks. The voice
   exporter is reproducible on macOS; the newer Kokoro path adds free local
   stock-voice auditions, promoted lossless masters and player-facing AI
   disclosure without making a cloud service a runtime dependency.
4. **Diegetic shell art:** commissioned raster art now gives the title,
   Clubhouse and mode screens a treehouse setting and frames draft/collection
   choices as physical trading cards. The venue chooser reads as a wooden field
   viewing station. Navigation, tap targets, storage and game-mode semantics are
   unchanged.
5. **Spectacle before systems:** hard contact now gets a 3D contact burst and
   strength-scaled render-only lens punch, layered on the existing home
   run camera and fireworks. The effect reads only resolved contact data and
   cannot alter the simulation. Defensive shifts, stamina and power-up systems
   were deliberately not added: without playtest evidence they would make the
   measured core less legible rather than more complete.

Every generated asset has a deterministic exporter or a checked-in art master,
and the model, animation, audio, scenery, layout and simulation gates remain the
acceptance contract for replacements.

**2026-08-10 addendum.** The procedural-art spike this re-audit motivated has
run its course: three orchestrated runs on branch `spike/bb26-one-shot`,
critic-scored against the reference each lap, exited at
spike-vs-v2-baseline scores of 7v2 silhouette, 7v2 face, 8v3 motion, 8v2
venue, 9v1 HUD and 8v2 vibe against the reference's fixed 10. Every
harvested mechanism — face ratios, parts assembly, pose extremes, camera
presets, the HUD rail, the backdrop kit — is written up with its numbers and
its v2 port target in `docs/research/spike-harvest.md`. The follow-up is the
character-batch production sweep: feed the harvested specs into the Blender
pipeline and roll them through the roster in the same reviewed batches the
plan above established.

## 2026-08-12 — the other 29 characters, and what the pilot actually bought

Junebug was approved on 2026-08-12: **1 of 30**, seven review rounds, and a
3,096-line sculpt script. The obvious reading is that the roster costs
twenty-nine more of those, and it is wrong.

**Her script is 1,467 lines of code and 1,629 lines of comment**, and of the
code only **193 lines are irreducibly hers** — the hair cap and its traced
hairline table, the headband arch, the gather bun, the ponytail, the arrowhead
barb and the tie. 456 lines are generic machinery that moves unchanged
(`MeshBuilder`, `head_surface`, `build_lod`, the palette/UV/atlas plumbing) and
818 are generic construction code driven by about twelve of her measured tables
(arms, legs, shoes, ears, torso, pelvis, neck).

Reading the ~55 `★` findings in her header the same way, they fall into three
groups and only the third recurs per kid. **Renderer and format invariants you
can only get wrong once**: single-sided glTF materials drawing background where
the hair cap's front half ends, faces wound inside out, the AgX shoulder turning
skin grey at field scale, a rim polyline chorded by its column count, and the
fidelity board's own light rig keying from +x while filling from *behind*, which
faked a sculpt asymmetry on every face. **Anatomy rules true of every child**: an
ear is a helix, concha, tragus and lobe rather than a bump; a nose is three
forms; the neck must be narrower than the jaw or the chin has nowhere to be; a
shoe is one lasted upper and not a union of balls; the sock ends *inside* the
shoe. And then the 193 lines. **The seven rounds bought a library, not a
character** — it has simply never been extracted.

The per-kid cost is also bounded by a small vocabulary rather than by thirty. The
roster's authored `VisualParams` use **11 hair styles, 5 accessories (16 kids
have none) and 6 garment kinds**, with `short` serving six kids and `stripeTee`
seven. So the authored work is roughly 21 modules amortised across the roster
plus a per-character spec, and Junebug already retired ponytail, headband and
stripeTee. That is what changed the production rule from one-character-per-PR to
batches of five chosen to *retire shared construction* rather than to walk the
roster in order.

### Three tools that reported success without doing their job

Preparing for that batch found the same failure shape three times, and it is
worth naming because none of them went red.

**The concept-art slug map had drifted into a live bug.** A roster id and the
filename its art was drawn under differ for 11 of the 30 (`ace_kid` is drawn as
`ace`, `bend_it` as `bendy-bao`, `diva` as `dazzle`). The mapping lived in three
places and all three knew only the six pilot characters. PR #119 then added 24
turnarounds and changed no code, so `npm run measure:fidelity -- ace_kid` looked
for a file that does not exist and `review:character-fidelity` threw — the tool
the quality rubric names as the thing that must settle §3 *before* any eye score
could not run at all for six characters. Nothing failed, because **a lookup that
is never performed cannot fail**. It is one JSON file now, read by the `.mjs`
tooling, the two Blender scripts and the loader-less `measure:fidelity` alike,
with a test binding it to `ROSTER` so it stays a mapping and never becomes a
second roster.

**`measure:fidelity` claimed in its own header to "transfer to the other 29
characters unchanged".** That was true of the targets and false of the detectors,
and running it across the roster for the first time found four ways it produced
numbers for characters it could not measure. Its backdrop came from one corner
sample at ±16, but **seven of the thirty sheets are vignetted past that** — Tank's
runs 240,225,208 at the edge against 251,239,226 in the middle — so the "front
view" was the whole 1658px collage, 97% of the sheet, and the head was measured
across three views at once. Its occupancy test asked whether a column held *any*
non-backdrop pixel, which a drop shadow satisfies, so Bubbles' four figures
merged into one run on a backdrop that is genuinely flat. Its garment metric
asked `isRed` and `isCream`, which is Junebug's shoe: on a kid whose shoes are
not red both counters read zero, both images agree at zero, and the check passes
having measured nothing. And its head/neck detector returns the narrowest run in
a window, so when the scan fails it returns **the window edge** — Tank measured
15.2% head height against Junebug's 33.9%, the floor's own value dressed as a
measurement, and the sculpt would have been told to shrink a head that was not
too big.

**★ The fourth was then diagnosed wrong, which is the most useful part of it.**
Tank's boundary hit was written up as "a kid with no neck has no pinch to find,
which is a fact about the drawing" — an explanation that fitted the evidence and
was false. Measuring his silhouette row by row found the real cause: his backdrop
is cream, the highlights on his eyes are pale enough to land inside the backdrop
tolerance, and **two single pixels split his head's silhouette into three runs**
— 114-188, 190-231, 233-308. The detector follows the run containing the figure's
centre column, so it faithfully reported the 42px bridge *between his eyes* as
the width of his head, against 211px on the row above.

A hole cannot be told from the outside world by COLOUR, because it is the same
colour as the outside world. It can be told by CONNECTIVITY. The figure mask is a
flood fill inward from the frame edge now (`scripts/v2/figure-mask.mjs`), so
anything the fill never reaches is figure whatever its colour — which retires the
same near-miss for a white sock, a cream sole, a specular on a bald crown and
every pale garment on the roster. Tank measures 27.6% head height against a
delivered 32.3%, an actionable defect where `NOT MEASURED` was a shrug.

The lesson is not about pixels. **A guard that refuses to report is not an
explanation of why it refused**, and the guard being right made the wrong
explanation comfortable to believe.

The backdrop is sampled per column now (a figure never touches the top edge, so
each column's own first rows *are* its backdrop), occupancy is a fraction of
column height, the two garment tones are read off the concept and applied to both
images, and a boundary hit reports `NOT MEASURED` and exits non-zero. All 30
sheets now resolve a single front figure of 190–343px. Junebug stayed green
throughout and her shoe deltas *tightened*, +2.23/+2.93 to +0.43/−0.78.

**And `batch2Status` could only ever hold one value.** The gate required it to
read `'paused'` while any character was not approved; since `pending` counts
`candidate` too, that stays true until all thirty are approved, at which point
there is no batch left to pause. It was also believed to be what serialized
production and never was — `baseline` is the registry's authored set, so
registering a new character makes them a member rather than an `extra`. What
replaced it is per character and enforces what the flag was reaching for:
`scoredBoardSha256` binds the six scores to the board's bytes (the board renders
the shipped GLB, so that binds them to the delivery), and a `measure:fidelity`
run must be recorded against that same board. **That is the Mimi failure made
mechanical rather than remembered.** The four finished-work mesh checks also
stopped being keyed on Junebug's id and now follow the *claim*, so `needs-polish`
is exempt by definition and the second sculpt is checked as hard as the first.

### The image-to-3D experiment, written down before it disappears

On 2026-08-11 a TripoSR run was done outside this repository, in a sibling
directory (`../recess-img23d/`) with no branch, no gates and a `node_modules`
symlinked into this tree — so a routine cleanup would erase it. It is recorded
here because its finding is real and its only durable copy was a session
transcript.

Junebug's approved turnaround, front view only, through `stabilityai/TripoSR` on
Apple Silicon: **1.2s forward pass on MPS, 10.7s to extract, 22,152 vertices,
free and MIT.** The result splits cleanly and the split is the useful part.

**On form it beat the hand-written build**, on exactly the axes that had cost the
most rounds: real ears with a rim, an inner shadow and a lobe (rubric 3.10
verbatim), a headband that wraps with hair visible above *and* below it, a skull
that holds full cheek width and then falls away to a small chin, and a nose that
reads as a form. **On face detail it loses badly** — the eyes are dark smears
with no sclera, the brows are smudges, the mouth is a blur. Two limitations were
recorded: the vertex colours carry the concept render's lighting baked in, and
there is no ponytail, because a single front view cannot know what it cannot see.

That split agrees, from the other direction, with the spike's own recorded
ceiling: `spike-harvest.md` says thirty recognisable kids need authored hair
volumes, accessories and body types, and that faces which act need authored blend
states rather than ratio specs. Neither document cited the other. The natural
reading of both is **let a generator make the form and keep the atlas for the
face**.

What has never been attempted is the step that decides it: retopologising the
mesh, conforming it to the canonical rig's bone order and bind pose, splitting it
across the four material slots, and generating LOD0/1/2 at 7000/3000/1200 (the caps have since been relaxed; see `scripts/v2/modelRules.mjs`). Two
gates stand in the way and one of them is new — `palette.lint.test.js` requires
every vertex colour to be a *declared swatch*, and a photogrammetric colour field
has thousands. A bounded experiment on branch `spike/img23d-conform` is scoped to
answer exactly that question against Junebug, who is the only character with an
approved baseline to be measured against. If it fails, the mesh is still useful
as a **measuring instrument** — a real 3D form to read the per-character tables
off, instead of tracing pixel columns off a PNG, which is what those 1,629
comment lines largely are.

## 2026-08-12 — the second character, and the gate the first one never needed

Tank is the roster's second authored sculpt and the reason the batch plan puts
the bald kid first: with no hair to score, a failure anywhere else is provably a
failure of the shared body library. He found four things in it, and the fourth
is the one worth keeping.

**Three were ordinary and each cost one round.** A bald character's procedural
bootstrap has no `M_Hair`, so the sculpt died on a `KeyError` deep in the LOD
builder against a contract that names four material slots. His ears sat at
Junebug's centre at Junebug's size, because the first lift of `sculptlib.ear`
shared the construction and kept her placement — his head measured 0.97 aspect
against a concept's 1.12, and the concept's head aspect is measured across the
EARS. And his face needed its own atlas island window: pushed through hers, his
measured brow, eye and mouth latitudes land at cell y 15, 46 and 118, with the
mouth's own lower lip running off the bottom of the cell.

**The fourth is a hole in the gate stack.** Tank reached ALL EIGHT of
`measure:fidelity`'s metrics inside tolerance, `validate:models` 38/38, a clean
fidelity board and 1,516 passing tests — with his arms on the wrong side of his
body and two feet from the bones that drive them.

The canonical rig is a **T-pose**: `LeftForeArm` at x −0.918, `LeftHand` at
−1.365, both at z 2.471. The sculpt authored arms hanging from shoulder to hip.
Left bones live at **negative x**, and the sculpt called +x "Left", so each arm
was driven by the opposite limb's bones. `LeftToeBase` sits at y −0.259, so
forward is **−y**, and the shoes were built toe-forward in +y — his feet pointed
backwards.

Every gate that passed reads the **bind pose**, where a mesh sitting far from
its bones looks exactly like a mesh sitting on them. The playbook has always
said "reject a technically valid model that only works in the bind pose"; this
is what that sentence was pointing at. Only the runtime run still showed it, as
arms swinging like planks about pivots outside themselves — `render.legStance`'s
failure mode reached from a new direction.

What settled it was a comparison rather than a rule: Junebug's own `LeftHand`
vertices measure x −1.618…−1.312, wrapped around her bone at −1.365. Tank's
measured +0.654…+0.850.

So it is a gate. A vertex's dominant bone must be among its nearest by rest
distance — a **rank**, not a distance, because distance cannot separate them: a
skull legitimately sits 1.3 ft above the `Head` bone, further than a misbound
forearm sits from its own. Measured across the delivered roster: Junebug 5, Tank
after the fix 6, Theo 9, Big Lou 8, Mimi 10 — and Tank before the fix **31**.
`Root` is exempt because Zoom's wheelchair legitimately hangs off it at 28.

**And one metric was being chased into that defect.** Rounds 1–3 moved Tank's
hip separation to make ankle daylight come out right — moving a mesh off its
bones to satisfy a number in a bind-pose render, which is precisely what that
metric's own comment warns against ("read a failure here as *look at the
stance*"). His concept draws his feet touching; the canonical stance splays
every character's legs. It is a recorded drift for him, not a sculpt defect, and
trying to close it is what caused the binding error.

## 2026-08-15 — the campaign reaches candidate on all thirty

Seven batches (PRs #123–#137) plus a stance-and-mouth pass (#140) took the
roster from two authored characters to thirty. Every kid now ships a
Blender-authored `kid_<id>.glb` with a turnaround spec, a fidelity board, runtime
and expression evidence, and six category scores from an **independent critic** —
never its own sculptor — bound to that board's hash. No proxy remains on disk.

**The batches were chosen to retire shared construction, not to walk the
roster**, and it paid: Junebug's script is 2,418 lines where a batch-6 kid's is
under 900, because `sculptlib/` carries the body. The order was Grizz (the first
hair mass, #130), then Sprout/Bubbles/Chip (#131), then batches through the
hardest five — Mimi, Theo, Zoom, Big Lou and Tank at round 32 — last (#136).

**Nothing is `approved`, and that is the gate working.** Junebug was approved on
2026-08-12 and demoted on 08-14: the face-atlas composite fix and the ACES→Neutral
tone-mapping change both re-render the runtime hero that her board composites, so
the board her approval was bound to stopped existing. Her GLB is byte-identical.
`approvedBy`/`approvedAt`/`approvedEvidenceSha256` were cleared and `humanReview`
moved to `priorHumanReview` verbatim, because **an agent may not author, rewrite
or re-affirm a human verdict**.

### What the campaign left behind, and it is a list not a mood

Every kid carries a `polishFindings` array naming exactly what stands between its
4s and 5s — **125 findings across the 29 unfrozen kids**. They are not 125
separate defects; clustered they are a few missing shared primitives, each hitting
many kids: no sculpted strand grouping (14 kids — the rubric caps a smooth blob at
4 however correct its silhouette), missing hem/cuff/sole construction (13),
decal-not-form pockets and patches (10), faceted or butt-joined transitions (9),
a mouth that collapses to a stroke at card distance (8), and a 40 px lower body
that sinks into shadow (7). That is the shape of the 4→5 pass: build the primitive
once, give each kid its own traced numbers, sweep.

### Two instrument findings from the 2026-08-16 audit of the gates themselves

- **`featurelatitude.lint.test.js` covered 26 of 30 and nothing asked who was
  missing.** It iterated its own table, so `nostrike`, `sprout`, `bubbles` and
  `chip` sat outside it while it reported green. Membership is now stated from
  both sides — measured, or exempt with a recorded reason and the measurement
  behind it. The three unsculpted-trace kids are there because their sheets defeat
  the analyser anatomically (Sprout's "mouth" is his nostrils and lands *above*
  his eyes; Bubbles' "brow" is her crown; Chip's mouth lands between his brow and
  his eye), which is the failure that file's own header predicts.
- **That gate's arithmetic is model space, and the board has a camera.** It
  reproduces the shipped GLB's island→z map to 0.002 ft, but the board is a
  *perspective* render and the two do not compose linearly — on Junebug,
  crown-to-brow implies 142 px/ft where brow-to-eye implies 135 and eye-to-mouth
  132. So a delivery can sit inside the gate and read differently on the board, or
  the reverse. Hers is the reverse: against a geometry-measured span her brow and
  eye sit ~3 points high, while on the board they read within 1.2 points of her
  drawing. Neither instrument is wrong; they measure different things, and the
  repair is never to fit a `span` backwards from what the model already delivers.

## 2026-09-12 — rule 5 gets a record, and thirty stand-ins say so

**What was believed.** The performance brief's acceptance rule 5 — "the
maintainer records performer/model/animation provenance before shipping;
generated and system stand-ins are not final delivery" — was a sentence in a
generated document, and everyone treated a sentence as a gate. It was not. There
was no field to write into, no script to derive one, and nothing that went red
when a kid shipped without it.

**What the symptom looked like.** Six kids got a code-baked take in August;
Acting Batches 2–8 (#225–#228) gave the other twenty-four theirs in one day in
September. Every one of the thirty is `proceduralClips.ts` output played by
`AnimationDirector` ahead of the shared library, and every voice is either the
macOS `say` bank or a Kokoro stock voice. All of that is disclosed in prose
somewhere, and none of it was on any record a test read — so the roster
sign-off page could show thirty rows at candidate with nothing on them saying
"stand-in", and nobody had ever recorded looking. A second thing hid under the
same silence: the takes carry `idle` and `run`, the clips six of the seven
evidence stills are shot on, and the evidence record stamped only the model.
Twenty-four kids' hero, run and face stills predate their takes.

**The change.** `assets/v2/source/character-provenance.json` is the record:
per kid, the model's receipt and board, the take with its sha and the builder
that baked it, the voice with its sha and generator, `finalDelivery` derived
from each kind, and a `recorded` block only a human writes.
`scripts/v2/character-provenance.mjs` derives the machine half — the kind is
read off `proceduralClips.ts` and `AI_VOICE_CAST`, never typed — and the two
exporters call it after the manifest. `provenance.lint.test.js` holds the record
to the shipped bytes, refuses a claimed kind, refuses an agent's name in
`recorded.by`, and reports (never fails) a signature that has gone stale. The
evidence record now stamps the take too, with the first stamping derived from
disk rather than shot — the re-capture of the twenty-four is a named follow-up.
`export-pilot-performance.mjs` is retired: it re-baked Junebug under a second
generator string and turned the freshness lint red. Every row today reads
`generated-stand-in` / `awaiting-maintainer`, which is the rule's own verdict,
and the honest one.
## 2026-09-12 — the playtest instrument: the holds become data

The 2026-08-08 re-audit above ends with a sentence that bound nothing:
"Defensive shifts, stamina and power-up systems were deliberately not added:
without playtest evidence they would make the measured core less legible rather
than more complete." It was true, it was in two prose files, and it enforced
itself the way every unenforced rule in this repo has — until somebody ported a
feature and defaulted it on, nobody would know a decision had been reversed.
Special pitches were worse off: listed among the reference's arcade systems in
item 5 and never held at all, so the sentence could not even be quoted for them.

The instrument comes before any of the four ports because the ports are cheap
and the evidence is not. Each port is a day; each has a v1 precedent
(`fatigue.ts`, `juice.ts`, the special pitch kinds) and a clear v2-native shape.
What none of them has is a child who has played it. Porting first and holding
the flag off would still leave the same question — *should this default on?* —
with the same answer, which is a session with kids and a record of what they
did. So the record format, the session shape and the rule that a hold lifts only
by a record all landed first, and the flags landed with them so the ports have
something to hang off.

What shipped:

- **`docs/playtests/holds.json`** — the four features as data: `shifts`,
  `stamina` and `juice` `held` (2026-08-08, Seth Girsky, the sentence quoted
  and its two sources cited), `specialPitches` `never-held` with a note. A hold
  becomes `lifted` only with `liftedOn` and `liftedBy: [record ids]`.
- **`docs/playtests/PROTOCOL.md`** — the ages 4–8 session shape (pairs, two
  fifteen-minute blocks, baseline first, then ONE feature), observation prompts
  per feature, the two `measures.json` records whose `whatWouldClose` already
  said "a playtest, not a measurement" (`sim.human-pitch`, `sim.runner-sends`)
  quoted verbatim as the questions every session answers, and the privacy rule:
  observations only, age bands `4-5`/`6-8`, no names, recordings or observer
  names. `TEMPLATE.json` is the record to copy.
- **`scripts/playtest.lint.test.js`** — the teeth. Every `held`/`never-held`
  feature's `DEFAULT_FEATURES` value must be `false`; a `lifted` hold must name
  a record carrying `verdict: "lift"` for it; every record is scanned for keys
  that could identify a child and for email addresses; the protocol must quote
  the two questions verbatim. Broken once each way before it was trusted, and
  the messages are in its header.
- **`src/v2/sim/features.ts`** — `Features`, `DEFAULT_FEATURES` (all false) and
  `parseFeatures('all' | 'a,b')`, pure and import-free. `GameSpec.features` and
  `PlaySpec.features` carry the type; `GameView.newGame` reads `?features=`.
  Nothing consumes it, and `game.test.ts` proves it: the fingerprints with the
  field absent, at the defaults and at `all` are identical, and the golden
  values and `CHECKSUM_30` did not move. When a port lands, `all` must differ.
- **The session log** — `ui/sessionModel.ts` is a pure fold over the sim's
  events, the frame scalars `soundCues.snapshot` already copies, and the input
  verbs `GameView.onInput` now reports at every site that writes `PlayInputs`.
  It counts pitches, human-side swings/whiffs/hits, outs made while fielding,
  taps per verb, elapsed time and how the session ended. `sessionModel.test.ts`
  folds real seeded games and reconciles every count against
  `GameResult.tally`, the per-kid lines and the rule that every top half ends on
  three outs. `ui/sessionLog.ts` stores it (`recess_playtest_log`, capped at
  twenty), enabled by `?log=1` or any `?features=`, and downloads it from a
  `⬇ LOG` button beside the mute. `GameView.onSimEvent`/`onFrame`/`onGameEnd`
  became listener lists so the log is a second consumer rather than a
  replacement for sound. The sim has no path to any of it.

The `audit:v2-layout` matrix gained a `&log=1` scenario so the button is a
measured box like the pause and the mute. What stays with the maintainer is the
session itself: run one per `PROTOCOL.md`, file the record, and lift a hold —
which is now the only way a held feature defaults on.

### The first port: stamina, behind its flag

The stamina port landed the same day, and it is the instrument's first
customer. `src/v2/sim/stamina.ts` is v2-native — `systems/fatigue.ts` reads
`src/config.ts`'s `FATIGUE` and is not on the sim's five-module fence — and its
four numbers (`params.ts` `STAMINA`: 0.03 a pitch, 0.09 for a special, tired
below 0.45, four stat points lost at empty) are v1's restated, recorded as
unmeasured in `sim.stamina`. Every pitch drains the fielding side's tank; below
the line the pitcher's effective `pitching` stat sags and the plate model
already there does the rest — a tired arm misses the spot more, and the CPU
batter punishes it through the same judgement it always had. Nothing new is
drawn from the rng, and CPU pitchers tire too: the flag is per game, not per
side.

Two things about the port are worth more than the port. First, the sagged stat
is **rounded to an integer in 1..10**, because `releaseAtSpot` memoises the
release solve on `kind|pitchingStat|spot` at 13.6ms a miss and
`fastballFlightSec` on the stat alone — v1 handed a fraction to a scatter
formula and paid nothing; here a fraction would be a fresh key every pitch and
the forty-nine-minute harness again. `stamina.test.ts` sweeps the whole
(stat, stamina) plane for integers in the band. Second, with the flag off the
pitcher handed to `throwPitch` **is the roster object** — no spread, no
rounding — which is why the nine golden fingerprints and `CHECKSUM_30` did not
move, and `game.test.ts` now proves all three cases the instrument asked for:
absent and the defaults identical, the three unported flags inert, and
`stamina: true` a different game on every seed. The effect is measured rather
than asserted: over eight seeded games the share of pitches in the zone falls
from 49.6% in innings 1–2 to 43.4% from the fifth on with the flag on, against
51.4% → 51.1% on the same seeds with it off (`sim.stamina`).

The tell is a 💦 pip inside the pitcher's chip on the matchup plate, in flow so
the chip grows by one row rather than a badge overhanging it, and
`audit:v2-layout` now runs the game scenarios with `&features=stamina` and pumps
a `tired pitcher` state until it shows. There is no bullpen — v2 has no relief
UI and no CPU relief rule — and that is deliberate: whether children ask to
change pitcher is one of the questions `PROTOCOL.md` § Stamina sends the
observer in with, and the answer decides whether a bullpen is worth its UI.
`DEFAULT_FEATURES.stamina` stays `false` until a record says lift.

### The second port: juice, behind its flag

The meter followed the same day and the same shape: `src/v2/sim/juice.ts` is
v2-native (`systems/juice.ts` reads `src/config.ts`'s `JUICE` and the ability
hooks, neither on the fence), its numbers are v1's restated in `params.ts`
`JUICE` and recorded as unmeasured in `sim.juice`, and the flag stays off. Each
side has a meter, charged at the five sites the game loop already had — the
hit push (a homer charges 30 instead of 10), the scored loop, a strikeout
thrown, a caught fly, a steal — and spent on the windup, the one frame the sim
reads a person's choices on. A spend is armed for the plate appearance it was
bought in.

What was ported is three spends, and what each one is in v2 is the point. A
**power swing** is the kid's own bat speed times 1.15 AND both timing windows
times 0.8 — v1 made it better in every way, which is a cheat code; here
swinging harder is harder to time, and `juice.test.ts` measures both halves in
one sweep (mean exit velocity up on a square swing, contact rate down across
the window in both directions). **Turbo legs** multiply every batting-side
runner's top speed at the boost site in `beginPlay`, so `makeRunner` and
`makeFielder` stay the one kid speed the purity lint asserts. A **golden
glove** adds a foot to every fielder's reach and overrides the drop VERDICT
while the drop roll is still drawn — so `rng.drop.draws` is identical with and
without it and no later stream moves. Two pinned plays, found by a grid search
and recorded as found: a speed-5 kid's blooper is a single on his legs and a
double at 1.35x; a can of corn that seed `glove3` muffs is caught with the
glove. `rallyCap` was left behind on purpose — a second window-widening on top
of the plate's own is how v1's 380 ms band got wider than a 270 ms flight.

Two things the port needed that the sim did not have. `GameSpec.humanSide`,
because the CPU rolls to spend when it trails and must never spend the person's
meter for them — a person proposes through `PlayInputs.spend` and the sim
checks its own `canSpend`; the view only asks. And a `spend` event, so the
crowd cheers it, the callout names it, and the session log can count what a
child pressed. The HUD is a thin gold track under each team's name on the
scoreboard strip and a `.spend-tray` of `.interactive` chips on the left edge,
the picker's mirror, shown on the beats before a windup when the person's side
can afford one (`Q`/`W`/`E` on a keyboard). `audit:v2-layout` now runs the game
scenarios with `&features=all` and pumps a `spend tray` state until the tray
opens — on the bottom half beside the open picker, which is the collision worth
measuring. With the flag off every site is a null guard, `boost` is undefined
into the play and `power` false into the swing, and the nine goldens,
`CHECKSUM_30` and the live==headless identity did not move.
`DEFAULT_FEATURES.juice` stays `false` until a record says lift.

### The third port: special pitches, behind its flag

The three special pitches followed, and the shape is the smallest of the
three ports because the sim already had everything but the kinds: a special
is a **parameter set** in the one pitch model (`pitch.ts` `SPECIAL_PITCHES`:
speed multiplier, spin rate, spin axis, and a `scatterMult` on the kid's own
execution error), kept in a separate record so `PITCHES` — the four keys the
CPU's `choosePitch` draws from — is byte-identical and every golden holds.
The kinds are spends off the juice meter (`JUICE.COSTS`: v1's 55 / 60 / 60,
bought per pitch, only ever the fielding side's), which is why the flag needs
`juice` on and is inert alone. `game.ts` is the gate: a person's plan may
carry a special kind whatever the picker showed, and it is thrown as one only
when the flag is on, the meter is theirs, and `spend` covers it — otherwise it
is a fastball, silently, with no `spend` event. The CPU buys one when it
trails off the same per-PA `fork('juice')` its powers roll on, keeping the
spot it would have drawn (`fork('choose')` keys on the label, so drawing it in
`game.ts` and handing it in is the same plan). A special drains the arm
triple, the seam `stamina.ts` had been holding for it.

What v1's freezeball was could not be ported, and that is written down rather
than approximated: it was a **time remap** — `flightProgress` held the ball at
45-75% of its travel so the timing read at release was wrong at the plate. The
v2 bridge draws the pitch by re-integrating the sim's release with plain
`stepFlight`, so a mid-flight hold would need a second flight model in the
renderer; slowing the clock instead is barred by `simclock.lint` and
`paintclock.lint`. So the freezeball is a **floater** — slow, heavy backspin,
Magnus lift making it hang — and the card says 🧊 FLOATER. And the floater is
as slow as the solve can throw, not as slow as the plan asked: specified at
0.58x (~2.1 s), the physics can hang a ball that long (measured: 39 ft/s at
0.8 rad crosses after 1.83 s) but `releasePitch` bisects the pitcher's low
branch and its six-step secant reads an unreachable trial as a 5 s flight, so
asked for more hang than that branch has it ends on the fallback elevation and
the ball crosses eight feet over its aim for stats 1-7. 0.72x is the slowest
multiplier at which every (stat, spot) solve lands within 0.05 ft — swept,
recorded in `sim.specialPitches` — and it hangs 1.15-1.58 s against the
fastball's 1.01-1.19. That is the same saturation the base changeup already
shows at weak arms, and closing it is the solver's job.

The picker grows three cards below the four (🤪 CRAZY, ☄️ BLAZE, 🧊 FLOATER;
keys 5-7), built by the same card construction so `hitrect.lint` sees one,
greyed and `aria-disabled` when the sim's own `canSpend` says the meter is
short, and the stack becomes two columns of four so it is never taller than
it was on a short landscape phone. `audit:v2-layout`'s `windup, picker open`
state now requires a special card visible. `specialPitches.test.ts` sweeps all
seven kinds over ten arms and nine spots, pins the flight ORDER (floater >
changeup > fastball > fireball) rather than any value, asserts the crazy ball
as a spread, and drives the gate both ways — downgrade with the flag off or
the meter short, paid at the sim's cost with both on, a different game on the
seeds where the CPU affords one. `DEFAULT_FEATURES.specialPitches` stays
`false` until a record says lift.

## What's explicitly not built yet

Human-performed voice acting, a cross-player pick-rate backend, externally
sculpted/animated character replacements, more characters, and the Phase 3
dinosaurs. Online play has no listed edges left in either game (see
"Two-device online play" and "Two-device online play in v2").

## Whole-game art acceptance

The presentation campaign now has a complete-scene benchmark before roster-wide
rollout: Parks Dept #2 through a real at-bat, at desktop and landscape-phone
sizes, in day and night. The generated review board derives its character,
venue and screen inventory from production definitions and reads the existing
sculpt critiques instead of duplicating them. Evidence is bound to current
source bytes; independent visual review and maintainer approval are separate
from technical validation. No new visual parity claim is made by installing the
process. The [workflow](v2/art-acceptance.md) owns the rules; README owns commands.

## 2026-09-18 — reconcile the unfinished character branches

The branch audit found that most apparent outstanding work had already landed
through squash merges. The remaining sculpt-batch-three commit held Smokey,
Bubbles and Penny models whose critic rounds had never completed. Their runtime
stills were recaptured with the current character takes, their boards regenerated,
and independent reviewers compared each change with the models on main. Smokey's
nape, nose and collar, Bubbles' crown and ears, and Penny's narrower, longer nape
were retained as incremental improvements. Their records remained `needs-polish`;
the new scores did not assert human approval or completion of the wider art
campaign. Each measurement outside tolerance stayed in the fidelity record.

The separate ledger-triage worktree held uncommitted alternatives for Big Lou,
Moose, Dex and Tank. Its exact contents were checkpointed before reconciliation
and preserved under `archive/2026-09-18/character-wip`. Main's newer body traces
and Lou's corrected stripe chart took precedence over the older alternatives.
The original BB2026 experiment and superseded hem sweep were archived under
`archive/2026-09-18/bb26-one-shot` and `archive/2026-09-18/hem-sweep-4`; their
production work had already landed through the harvest and joined hem-sweep PRs.

Dex's curved cap bill and lower jean cuffs were recovered, as were Tank's
asymmetric belly profile and raised collar. Each source was rebuilt into its
Blender model before export, then captured with the current runtime takes and
independently reviewed against main. Reviewers found improvements without new
blocking visual regressions; inherited findings remained in the sculpt ledger
with fresh measurements and sweep classifications.

Dex's recovered curved bill exposed an inherited winding error: its top normal
pointed downward and its underside upward in the exported GLB. Reversing the
plate and perimeter faces restored outward normals before the evidence was
recaptured. A source scan found similar grid patterns in Ace, Chip, Lefty,
Moose and Theo; those are inspection candidates, not five independently proven
defects. Moose's exported main model also confirmed inverted brim normals, but
that repair remains open because the combined brim recovery below was rejected.

Lou's recovered collar, neck and footwear alternative was rejected after paired
review: it added a tall striped collar tube and pinched sock-to-shoe junctions,
and increased the measurement failures from one to five. Lou's source, model,
and evidence were restored exactly to main. The longer shorts may merit a
separate future experiment, but the combined patch was not a verified improvement.
The original alternative remains in the archived worktree checkpoint.

Moose's lowered brim was also rejected: after correcting its winding, the
fresh runtime views showed it hiding the eyes and brows. Main's source, model
and evidence were retained exactly. A winding-only repair on the existing brim
needs its own visual review; neither an obscured face nor an unreviewed repair
was merged merely to empty a branch. Both rejected rebuilt alternatives and
the independent reviews are in the local reconciliation recovery archive.

The final retained set changes five characters (Smokey, Bubbles, Penny, Dex
and Tank), with no gameplay or shared sculpt-library changes. All 114 test
files passed (2,261 tests, 12 existing skips), all 62 model contracts passed,
and both site entry points built successfully. Historical squash-merged branches
and six obsolete worktrees were removed only after commit/tree comparison and
verified recovery archives. Future work starts from the reconciled main branch.

## Parks Dept #2 environment benchmark pass

The first complete-scene inspection exposed a material problem beneath the
missing-detail impression: the grass and scenery decoded hexadecimal colours
to linear twice, crushing lighter channels. The park pilot corrected that
conversion, softened mowing contrast and ground-normal blotches, and kept the
other venues' treatment unchanged pending review. Fence planks, joints and
rails stayed inside the existing wall draw. Houses gained upper-storey detail
above the playing fence; replacing the rotated-box roof with a triangular
prism stopped its lower half cutting through those windows. Larger canopies
and clustered hedges added depth beyond the wall. Clouds used smoothly shaded
lobes with a cool underside, instead of the ground's hard toon terminator.

The same seeded scene was inspected at plate, field and deep cameras on
desktop and landscape phone in daylight and at night. Before/after counts
showed no added draw calls; the existing scenery geometry budget stayed
binding. The wider camera already exceeded the historical whole-scene draw
target in the baseline, so this comparison does not claim full performance
acceptance. Complete at-bat evidence and reviewer decisions belong to the
[art acceptance workflow](v2/art-acceptance.md); this pass did not approve the
benchmark, resolve the roster's sculpt debts or establish reference parity.

## September 18 critical parity review

The current review distinguishes implemented features from a finished player
experience. The first correction pass makes startup visible, restores
face-forward draft presentation, adds an exit and automatic completion without
counting automatic votes, and explains the current gameplay input. A second
pass derives portraits from the same runtime characters, so the cards no longer
show unrelated faces and clothing, and keeps the roster chooser visible beside
the candidate on short landscape screens. Existing
physical rules and held features are unchanged. The remaining readiness gaps,
evidence limits and next review order are in the
[critical parity review](research/parity-review-2026-09-18.md); visual findings
remain owned by the existing whole-game and sculpt ledgers. No parity or art
approval is implied by this pass.

## September 19 arm deformation correction

The delivered-model census found no elbow or wrist weight blending on 29 of
30 characters. The shared arm builder treated garment station labels as rigid
bone assignments, including upper-arm skin assigned to the forearm. It now
blends around the canonical joints while preserving each character's shoulder
falloff. The original Blender sources receive the same weight-only correction;
their geometry and rig stay intact. Lefty's sleeve piping follows the arm's
weights. Junebug retains her separately authored joint blends.

The batting constraint also used independent shortest-arc rotations for the
two arm segments. That placed the hands correctly while twisting the elbow.
Both segments now share a bend plane, with elbow direction relative to the
turning chest. Delivered-weight and elbow-twist regressions accompany matched
runtime comparisons. This corrects deformation without claiming finished
character art: Tank's ready-pose torso intersection and the existing sculpt
polish findings remain separate work.

## September 22 athletic pose review

A runtime review found four separate problems: Theo's cap sat like a helmet,
run knees folded forward, the shuffle walked in place, and pitching rotated a
low upper arm rather than showing a raised overhand delivery. Theo's cap now
has a smaller rounded crown and a curved, closed-rim visor seated at its lower
opening. The independent review confirms that the extra brow-band silhouette
is gone. Theo remains `needs-polish`: two locked-concept proportion metrics
reflect the requested cap reduction, and three existing shoe-tone metrics
remain outside tolerance. Hair, shoe and clothing findings remain in his
character-fidelity record.

Shared running and Junebug's bespoke run now bend recovering knees backward;
the seated athlete retains his own motion. Shuffles open laterally with flexed
knees and uncrossed feet. Pitching has a balance gather, hand separation during
the stride, a raised elbow and hand, high release, and a forward follow-through.
The visual references were [Little League's grip and stance example](https://www.littleleague.org/university/articles/gripstancecoverage/)
and the four-pose stride sequence on page 4 of [East County Little League's
pitching drills](https://dt5602vnjxv0c.cloudfront.net/portals/3285/docs/coaching%20documents/ecll%20baseball%20pitching%20drills.pdf).
The poses are cartoon authoring, not measured biomechanics. Throw/pitch physics
and release-event timing remain unchanged.

Theo's reference-hand batting stance places the hands beside the rear shoulder
with the front elbow below them. Its preparation into the split-hand bunt is
slower, allowing the elbows and forearms to turn continuously while the wrists
stay aligned. Other characters retain their existing hand rigs. These scoped
improvements do not certify whole-roster hand anatomy or Backyard Baseball
visual parity.

The evidence tool now seeks and holds exact frames instead of racing the wall
clock. This exposed a director bug: seeking a clip during its fade could leave
its weight at zero, painting idle under a run label. Seeking now cancels fades
and stops competing actions. A regression compares every posed bone against a
clean seek. Evidence still requires inspecting the pixels; a clip label alone
is not proof of the displayed motion.

### Batting clearance and connected pitch footwork — September 24, 2026

The ready stance still pulled Theo's rear elbow across his upper torso because
the reference-hand grip mirrored the handle direction twice. Both palms now
share that direction; the bat sits more upright beside the rear shoulder, with
the chest turned enough to leave both elbows outside the shirt. The transition
into bunt clears the shoulder before settling into the receiving pose and keeps
some elbow flexion while the upper hand slides.

The pitch's old leg keys lifted both feet during the stride and reset the hips
at clip boundaries. Windup, stride and release now share one authored hip and
ankle trajectory: rear-foot support through the gather, lead-foot landing before
arm acceleration, and rear-foot recovery during follow-through. Leg rotations
are solved against those foot plants; this does not change the simulation's
pitch speed or release instant. Regression checks cover foot plants, clip joins,
ready elbow clearance and grip continuity. Delivered-model frame sweeps and
multi-angle close-ups complement those checks; they do not certify anatomical
perfection or whole-game art parity.

### Roster hand-rig migration

The roster comparison exposed a delivery gap: Theo alone had the reference
finger joints. Updating shared animation code therefore left the other models
on their older hands. The migration moves that construction into
`sculptlib/reference_hands.py`, called by each character's own source builder
with explicit finger dimensions. Bodies, faces, clothing and identity remain
authored per character; rebuilding the whole cast from one template would lose
the distinctions the game depends on. Junebug retains four visible fingers,
with the last two sharing a curl hinge within the skeleton budget.

The rollout pairs each rebuilt source and exported model with fresh runtime
captures, measurements, multi-angle motion review and an independent critique.
The reference-hand gate now enumerates the roster so a lone upgraded model
cannot stand in for all thirty. Technical grip checks remain distinct from
visual approval, and existing sculpt findings stay in the fidelity ledger.

The wider-body pilot also exposed large authored torso rolls and absolute arm
angles accidentally added to an existing idle pose. Batting now establishes
an upright shoulder frame before solving the grip; Lou's draft, fidget and
upset poses keep the arms outboard. Leaving a constrained batting pose blends
through an outboard release waypoint instead of dropping the correction in
one frame. Zippy, Penny, Bubbles and Clover hold their ready handles farther
forward to clear their hair. The bat approaches and leaves that stance along
a forward arc, which also clears Bubbles' hair during the transition. Neither
change moves the swing's contact point. These changes affect rendering only.

Character pose identity is passed separately from facial acting. The animation
review tool had omitted the actor so expression controls stayed manual, which
also omitted seated and hair-clearance adjustments. It now receives the same
pose identity as gameplay while retaining manual expression control.

This migration is not whole-character art approval. The independent reviews
retain clothing intersections, face and silhouette defects in the fidelity
ledger. Contact forearm clearance and the raised knob-side bunt elbow also
remain open: a contact solver that looked acceptable on Theo failed on other
body shapes, so it was not included. Further pose changes must pass the roster
review as well as the mechanical sweep before replacing the shared motion.

## September 27 — beyond the reference: levels, a coach, the bunt, two players, shifts

A review against the reference named the gaps that code could close: no guided
first game, no easy level or difficulty choice, no bunt, no two-player game at
the front door, and the one unported held system. This pass closes all five in
v2 and leaves every existing record and golden fingerprint where it was.

- **Skill levels** (`sim/assist.ts`): T-BALL, ROOKIE, NORMAL and ALL-STAR, one
  picture per chip on the team screen, remembered per browser. An assist
  shrinks the person's own timing and aim error before the swing model sees it,
  so contact, launch and the play stay physics. Measured over the same clumsy,
  wandering-late tap: NORMAL 10 hits and 18 strikeouts, T-BALL 21 hits and 0.
  The first attempt at T-BALL helped less than NORMAL. It pulled the aim to the
  ball's centre, which launches at the swing plane alone, a low skipper. The
  aim now pulls a few hundredths of a foot under centre, into a line drive.
  The same measurement found a crash: a meatball is nearly the same pitch every
  time, so a child repeating one late tap fouled forever and hit the pitch cap,
  which throws. A patience ramp now ends the at-bat in a ball in play. With no
  person in the game every level is the identity, and a test proves it.
- **The coach and the timing ring** (`ui/coachModel.ts`): the control hint is
  spoken as well as shown — each verb twice per browser, and every time on a
  cooldown in the new LEARN TO PLAY lesson. T-BALL, ROOKIE and the lesson draw a
  ring that closes on the zone exactly as the ball arrives, scaled from the
  pitch's own flight time, and turns green inside the sweet window.
- **The bunt** (`BAT.BUNT_*`): a BUNT chip (or B) squares the batter around. The
  bat is held in the ball's path, so the timing window is wider, the barrel's own
  speed is a small push, and Nathan's equation makes the ball soft on its own.
  The bunt clip is timed so its held receiving pose meets the pitch. Only a
  person bunts, so no CPU fingerprint moves.
- **Two players** (`controlMode.ts` `versus`): pass and play on one device.
  Player 1 bats the top and pitches the bottom; every half has one batter and
  one fielder, the hint names whose turn it is, and runners run themselves
  because a base tap belongs to the thrower.
- **Shifts, the fourth port** (`sim/shifts.ts`): where the fielders START,
  rotated about home by a literal cos/sin pair; the CPU pull-shifts on its
  sluggers and a person cycles a SHIFT chip. It stays `held` and defaults off
  like the other three, and `game.test.ts` now proves it is not inert.

- **Base targets**: the reference notes said live play hid where to tap.
  Captures now show all runners and bags in the wide shot, but the bags were
  small white squares. While a base tap means something (a throw when
  fielding, a send when running), each bag gets a pulsing ground ring drawn at
  `BAG_TAP_FT`. That is the radius `nearestBase` accepts, so the ring shown is
  the target that counts.

- **The bunt's receiving pose**: every roster fidelity record carried the same
  shared motion finding: at the held frame the knob-hand elbow rose beside the
  face with a vertical forearm. A roster-wide probe measured it on all 30
  delivered models, 0.50-0.59ft above the shoulder. The grip search now
  charges an elbow above the shoulder and treats the wrist's 40-degree gate
  as a wall, and the bunt holds the bat lower and nearer the body. Every
  standing model now keeps both elbows at least 0.17ft below the shoulder.
  The seated athlete is partly fixed. His trunk turns toward the wrists, and
  at the standing weight the search jumped 42 degrees between samples
  (`audit:batting --check` caught it in CI). At the lower seated weight his
  elbow sits at shoulder height, down from 0.29ft above it, with no jump. An
  independent review of the first attempt judged it better but the knob arm
  too straight, and the grip was hidden under the review panel. The tucked
  hold answers both points. The per-kid findings remain in the ledger for a
  reviewer to close. This change does not approve them.

- **The swing meets the ball out in front**: critics flagged a foreshortened
  forearm with an angular elbow at the swing's contact frame, and a roster
  probe found the top elbow shut to 58-69 degrees on all 30 delivered models
  (29-65 on a high pitch), the hands tucked beside the rear hip. Moving
  contact out front alone fixed the pose and broke the motion: the finish was
  mirrored through contact, so the hands travelled twice as far and the arms
  flipped between quarter-frames. The hand path is now its own curve to a
  fixed finish, low pitches tilt the barrel instead of squatting, and three
  solver faults the sweep exposed are gone (the top sleeve's pole under the
  shoulder, a full-reach knob wrist, a wandering lead grip). The CONTACT
  marker is derived from peak hand speed, so the hands whip through the ball
  to keep it on frame 7. An independent critic then found Big Lou's and
  Tank's bats growing out of their stomachs: out front, a wide kid's palms
  sat inside his own torso. They always had (0.48ft deep on `main`, hidden at
  the hip), and nothing measured it. A second critic found the first fix had
  moved the cost into the legs: the pelvis slid over planted feet toward the
  hands, so hips dropped and knees caved. Reach now comes from the trunk (a
  soft-capped bend spread over the spine, the shoulders trailing the hips
  through contact, the hands kept near the chest while the barrel tilts), and
  the seated batter meets the ball nearer. `audit:batting` sweeps 1.6, 2.4 and
  3.1ft pitches plus the review default and fails a shut elbow, a palm inside
  the body, a dropped pelvis, caved knees or a sunken head; `main` fails all
  of them. At contact the top elbow is 85-132 degrees.

- **The swing's three leftovers**: the reviews behind the out-front swing left
  three things open, and all three were measurement-first. From the pitcher,
  the knees CROSSED at every pitch height: the pelvis opened to the pitcher
  while each knee still aimed at the plate, so both folded toward the stance
  line between hip joints now spread across it (0.21-0.41ft of cave across
  the pelvis). The knees now point where the hips face and the rear foot
  pivots on its ball. The bat STALLED at the ball, easing to a stop at
  contact (2.6 degrees per half-frame, 25 either side), so the follow-through
  read as a snap; it now arrives and leaves at one angular speed. Zoom's rear
  shoulder rose beside his cheek on a low pitch because his seated trunk
  side-bent to reach; it now bends forward and turns only, and his hands drop
  once they are past his knees instead of resting on his lap. The strike zone
  itself is unchanged: it is a rule, and a seated zone is a product decision.

- **The lead arm at contact**: a critic flagged a stubby vertical forearm above
  the hands on some kids and an upper arm crossing high on the chest on
  others. Both were one defect, and it was the LEAD arm, not the rear one as
  reported: the elbow rode up in front of the chest over a forearm hanging
  vertical to the knob. The palm model held every handle at right angles to
  the forearm, and with the bat pointing at the plate a straight lead wrist
  could only aim the forearm up. The lead hand now holds the bat diagonally,
  as a real grip does. The seated grip is unchanged.
  A follow-up review found the lead elbow still level with the shoulder, the
  upper arm pointing straight out of its front: a short sleeve seen down its
  length read as a ball with a thin arm stuck in it, and on a high pitch the
  arm foreshortened into a stub at the collar. The diagonal is now steeper at
  mid height, easing off for low balls (where the tilted barrel already folds
  the wrist) and the smallest kids' letters-high balls, and the lead elbow
  sits below the shoulder.
  The fidelity findings stay open for a reviewer.

- **Venue identity from the plate**: captured from the batting camera, Steele,
  Commons and Eckman read as one park. Their signature structures cleared the
  fence and still hid, because they stood in left-centre, behind a
  right-handed batter. They now stand in right-centre, built at 1.5x about
  their own base as set dressing (no added triangles). Scaling exposed two
  barn defects: the roof slabs formed a V instead of a ridge, and the open
  gable showed sky. Both are fixed.

What still cannot be closed from code stays open: no child has played any of
this (`docs/playtests/` holds no record), and no art target has been approved.

## September 29 — kids you can see in the live shots

The 2026-09-29 playthrough found the live cameras showing kids as dark specks.
Measured across every live frame of three seeded games, through the real bridge
and ladder, the chasing fielder stood 3.4% of frame height at the median and
2.2% at p10; BB2001 draws its fielders at 8-9%. The ladder's rigs stand behind
home and only turn toward the play, so a chase in the corner is filmed from
about 250ft.

A dolly was tried first: the same 40-degree view, moved over the field and
centred on the cast. It raised the median to 4.0% but pushed home plate out of
frame on throws and runs, and an independent critic judged the trade even.
With home kept in the cast it measured worse than the parked eye (3.2%). No
camera move can enlarge the kids without losing the landmark small children
steer by.

The maintainer then approved the lever `render.characterPresence` had refused:
the wide live shots draw each kid larger with distance from the camera, up to a
further 1.6x (`cameraCues.ts` `PRESENCE`), render-only like `CHARACTER_SCALE`.
Positions, reach and catches stay the sim's; the plate, draft and break
cameras never scale. The median is now 5.0% and p10 3.5%, and the 1.6x cap is
what binds. `cameraPresence.test.ts` holds both floors and fails on the
unscaled game. BB's ~3.5x proportion stays out of reach by choice.

## September 29 — the draft stage reads its own layout

The 2026-09-29 playthrough found the draft's one live stage fighting the DOM
plates drawn over it. At 1280x720 the candidate's head was cropped by the stage
top and her feet stood under PICK ME; a waiting kid's face sat under the stat
card; after Pick the Rest the benches piled into one interpenetrating clump;
and Moose's draft line ran through the card frame's corner ornament. Every gate
was green, because `audit:v2-layout` measures the plates and the kids are
pixels.

The DraftScreen now marks the empty centre column the candidate belongs in
(`data-stage-slot`) and every plate (`data-stage-cover`). The stage camera
keeps its distance, because the backstop stands just behind it (a first
attempt that dollied back filmed the backstop wall), and solves its lens and
view offset each frame so the candidate stands in that column. Any other kid
whose face, crown or feet would land under a plate or off the stage is not
drawn, and of two overlapping silhouettes only the nearer is. The finished
draft keeps its last pick on the mark under PLAY BALL. The PICK?/YOU PICKED
ribbon became a tab on the name card it labels, the bench labels moved to the
stage's free bottom corners (hidden on phones, where the button spans them),
the waiting group steps in and back on a narrow stage so a phone still shows
someone waiting, and the card frame is nine-sliced and clipped to its painted
border so its corners keep one size and no cream shows past them. An
independent critic took the draft from 2/5 to 3.5/5 over three rounds
(desktop about 4/5), each round's findings fixed and re-checked.

`npm run audit:draft-stage -- --check` (in CI) drives the real draft at the
six layout-audit viewports plus 1280x720 through four beats, and fails a face,
crown or foot under a plate or off the stage, a clump, a vanished crowd, and
card copy outside its frame. It fails on main's staging with the playthrough's
exact findings. Two things stay open, recorded rather than fixed here: at
tablet size only the centre column is clear of the plates, so two kids stand
beside the candidate rather than six; and Moose's crouched hero pose draws his
dark trousers as foreshortened ovals from the front, the same shading
artifact the catcher review found on Tank.

## October 1 — v1 against Backyard Baseball 2001

The maintainer wants v1 kept up alongside v2, so v1 got its own review against
BB2001. Most of the core loop was already there (draft, juice, special pitches,
steals, tag-ups, dives, relief, three venues). The ranked list of what was
missing is in `docs/research/bb2001-v1-parity.md`.

**The first gap was the box score.** The strip's batting line only counted hits
and at-bats, and the Result screen's "TEAM MVP" was simply the highest-*rated*
kid on the team. A seven-strikeout pitcher lost it to a hitless slugger.
`systems/boxscore.ts` is a new v1-only reducer: plate appearances by result,
extra-base hits, RBI, runs, walks, steals, pitch counts, strikeouts and catches.
It stays separate from `stats.ts` because that module is v2's season ledger and
its shape is fixed. The strip now shows a BB-style "today" line, and the Result
screen crowns a **Player of the Game** from that box, with the featured team's
box beside it. A net guest never simulates, so it has no box and keeps the old
rated card under its old, accurate name.

The layout audit now feeds Result a worst-case box: the nine longest names and
every column in double digits. It also covers the no-box fallback, and that case
caught a bug that predated this work. The online-play GOOD GAME button sat
beyond the bottom of the frame, because it was the only Result button not using
the shared metrics. Tallying draws no rng and creates no objects mid-game, and
both seeded fingerprints reproduce byte for byte (`scripts/goldlogs.json`).

**The intentional walk** was the second gap. BB2001's pitch stack ends with an
INTENTIONAL WALK card. v1's stack already runs seven cards deep to just above
the scoreboard strip, so the walk is a 🚶 WALK pill in the open sky left of the
prompt instead. One tap is ball four with nothing thrown, through the ordinary
walk path, so only forced runners move and a bases-loaded walk scores. The
pill's Text draws from `Math.random` for its texture key, which moved the main
goldlog. The harness never taps it, and the game still ends 0-0 through the
bonus inning. It was recaptured with that reason recorded.

**The GROUNDER swing** came third. BB2001 gives every batter POWER, LINE DRIVE,
GROUNDER and BUNT. v1 had SAFE (the line-drive role), BIG and BUNT, and no way
to say "keep it on the ground". ⬇️ GROUNDER forces a ground ball. It gets half
SAFE's timing forgiveness and no quality penalty, so a perfect chop still gets
through the infield where a bunt would die. `SwingType` crosses the wire, so
`NET.PROTOCOL_VERSION` went to 7. The two new Texts per at-bat moved the main
goldlog again, and it was recaptured with the reason recorded. Kid mode shows
neither control, and its fingerprint is unchanged.

**Defensive positioning** was fourth. BB2001 repositions the defence from the
mini-diamond before a pitch. v1's version is a 🧤 pad under WALK that cycles
NORMAL, INFIELD IN and PLAY DEEP (`systems/alignment.ts`). Only the starting
spots move: each fielder's `home` in the live sim, plus both views. The chaser
election's leash and the walk back after a play therefore follow automatically,
and no rule downstream had to learn about it. Each spot moves along its line
from the plate and is clamped per venue. On the sandlot, the normal right
fielder already stands on the short porch, so PLAY DEEP leaves him there rather
than backing him into the wall. The pad is solo-only, because a net guest
rebuilds the host's play from the classic spots, and it resets every half.
The CPU defence stays NORMAL, so nothing changes for a player who never
touches the pad.

**The championship** was fifth. A BB2001 season is a league with a standings
table and a title game. Recess Week was five games against five rivals and a
pennant for three wins. `systems/league.ts` builds the rest of the league
around those games. The six teams play a true round robin across the weekdays:
on day *d* you play rival *d*, and the other four rivals pair off so every two
teams meet exactly once. The hub shows a league table under the weekday slots.
If you finish in the top two after Friday, Saturday's CHAMPIONSHIP is against
the other top-two team. The Awards ribbon then crowns champions, co-champions
or the pennant.

Both games derive rival results from the saved rosters through a hashed
seed. The same week always produces the same table. The championship result
lives in an optional field outside the five weekday `results`.

The league table exposed two older bugs. With five rival presets, a player whose
colour matched one faced the same team twice in a week. A sixth preset (the Teal
Rockets) fixes that, and it lengthens the exhibition rotation in both games. A
season game's Lineup also used the global team identity instead of the week's,
and changing colours there swapped the week's scheduled rival for an exhibition
one. A season game now wears the week's colours and keeps its rival. A colour
that would clash with the rival is refused, and any change is saved back to the
week. The layout audit's season fixture had been recording objects where
`'W'`/`'L'` belonged. It now builds real weeks: mid-week, missed the cut, final
pending, champions, and the champions Awards.

**Season stats** came sixth. BB2001 keeps season leaders beside its standings.
In v1 the hub's 📊 STATS button opens `LeadersScene`: the week's line for each of
your nine, read from the same `SeasonState.stats` ledger the awards use, with
each column's leader lit gold. AB never lights up, since it counts turns rather
than achievements, and nobody lights up in a column where the whole team ties.

**Pickoffs** were seventh. BB2001 lets the pitcher throw over to catch a runner
leaning. In v1 the CPU runner used to decide whether to steal at the moment of
release, so there was nothing to read. The decision now happens when the pitch
menu opens, and the left column gains a 👀 PICK OFF pill for the lead runner on
first or second. A runner who has decided to go makes the pill throb red, which
gives four-to-eight-year-olds a tell they can actually see. A runner caught
leaning is out a bit over half the time, and one standing on the bag almost
never (`PICKOFF`, `rollPickoff`). Either way the runner stays put for that pitch
and the menu returns for the same batter and count. Throws over are capped at
two per batter so a pickoff can't stall an at-bat. The left column's pills
narrowed to 148px to stay clear of the close view's third baseman.

**The live-play HUD** was ninth. BB2001 drops to a mini scoreboard when the
view goes wide. v1's strip now hides the count, the AT BAT line and its
mini-diamond in the wide view, keeping the teams, score, outs and inning. Doing
this exposed a real defect: the swing cards stayed on screen through every live
play, covering the right field line. They now hide when the pitch is thrown, as
BB2001's do, and come back when the same batter is up again. Both changes are
visibility toggles that create nothing and draw no rng, and the main goldlog
reproduces `431766fe` unchanged.

Two gaps were not built, on purpose. A **coin toss** for first pick would let
the greedy CPU captain take the most valuable kid half the time, lowering that
kid's pick rate for a reason that has nothing to do with popularity. Picks are
the vote, so the player keeps the first pick. **Pinch hitters** don't apply: a
drafted team is exactly nine kids, so there is no bench to bring in. That
closes the v1 gap list in `docs/research/bb2001-v1-parity.md`.

**Two more parks**: BB2001 had several ballparks to choose from, and v1 had
three. Venues are pure data (`data/venues.ts`), so the new ones are built from
the existing renderer vocabulary and play differently through numbers alone.
🏰 **The Sandbox** has a roll multiplier of 0.65 and a bounce of 0.45, so
grounders bog down into infield hits and flies land dead. 🍎 **The Orchard**
mirrors the sandlot's porch on the left and puts a fruit-hung tree in each
outfield gap. Every geometry property test already iterates `VENUES`
(convexity, fair cone, obstacle clearance, wild-throw settle, aligned spots), so
both passed those on arrival. The layout audit's venue sweep was a literal 3,
which would have skipped them, and it now counts the data. `hello.venueId` can
name a park an older build doesn't know, so `NET.PROTOCOL_VERSION` went to 8.
v2 has its own parks and doesn't import this file.

**The mound line**: BB2001's ON THE MOUND plate reads "2 PT, 0 K, 0 BB". The box
already counted all three, so CLASSIC's strip now shows `⚾ 14 PT · 3 K · 1 BB`
under the inning (`boxscore.moundLine`), and hides it in the wide view with the
rest of the count. It stays out of kid mode on purpose. Kid mode is the
minimal-reading tier, and its board is created before the first pitch, where one
more Text would shift the whole seeded stream. A first attempt that drew it in
both modes changed the kid fingerprint, so it was gated.

## October 2 — v1's field in true perspective

BB2001 draws its field in perspective. The far half of the diamond is shorter
than the near half, so its diagonals don't bisect each other. That was measured
on three venues back in July (`geometry.projectionType`), and v1 stayed flat as
a deliberate style choice until the maintainer asked for the match.

The camera in `art/projection.ts` is now a homography anchored at the plate:
`w = 1 + K·(HOME.y − y)`, with both x and y offsets divided by `w`. Three
properties made it the right model rather than an eyeballed curve:
- **The strength has a closed form, ½·K·leg/(1 + K·leg).** K is solved from the
  measured median (0.0872), not tuned. The drawn diamond then reproduces BB's
  park venue almost exactly: strength 0.0872 against 0.0872, near/far 1.422
  against 1.422, leg spread 11.6% against 12.46%.
- **It is projective, so lines stay lines.** The chalk is drawn as one straight
  segment from home to the pole, and first base still sits exactly on it. The old
  linear x-pinch was not quite projective.
- **Anchored at the plate, it shrinks x and y by the same factor along every ray
  from home.** So the drawn foul slope stays exactly 1.2, and `geometry.foulSlope`
  needed no change at all.

Perspective compresses the outfield toward the fence. The same four layout
constraints that pinned the old zoom (field bottom on the frame edge, catcher
above the strip, fence headroom, maximum basepath) now allow ZOOM 1.64 instead
of 1.28. The diamond grows from 34% to 38% of frame height, and the
`geometry.fieldScale` drift against BB's 41-42% halves, from −19.3% to −9.7%.

Painted ground shapes (the mound, plate, chalk boxes, worn dirt circles, the
blacktop's court paint, and the orchard trees whose canopy is the sim's
collision circle) now size by a new `groundScale(p)`, the field's local scale.
They used the kids' gentler `depthScale` times ZOOM, which would have left
them the wrong size under perspective. Kids still use `depthScale`.

The old conformance check measured affinity on the sim's base constants. That
is a flat square by design, so it read 0 forever and could never see the
camera. It now projects the four bases and asserts several things:
- the strength sits inside BB's band;
- the drawn foul slope stays in its band;
- first base lies on the chalk line;
- `unproject` inverts `project` exactly.

The change is render-only. The sim, every systems test, and both goldlog
fingerprints (main `a71e6a2f`, kid `a1686f32`) are byte-identical.

## November 10 — v1 fills the pixels a dense screen actually has

What we believed: v1's art was the problem when it looked "soft". It was not.
The game is authored in a fixed 960×640 space and `Scale.FIT` stretches that
canvas with CSS, so on a 2× tablet the browser was upscaling a 960-wide picture
to roughly 2,000 device pixels. The kid textures are rasterised at 240×312 —
far above their on-field size — so the detail was there and being thrown away
at the last step.

Phaser 3 dropped its `resolution` config long ago, and the usual workaround (a
bigger game plus a zoomed camera) would touch every scene and every hand-placed
coordinate. `src/hidpi.ts` works one layer down instead: the canvas backing
store is enlarged by the device pixel ratio (rounded up, capped at 2), and the
GL viewport and scissor calls that address it are translated. Phaser still
believes it draws 960×640. Text is its own canvas texture, so `scene.add.text`
is wrapped to rasterise glyphs at the same ratio; a Text's logical width does
not depend on resolution, so measure-then-place layout does not move.

Two things went wrong on the way and both are in the module's comments. The
renderer CACHES its scissor and skips the GL call when the rect is unchanged,
so the full-screen rect it set at boot is never sent again — the first capture
drew a quarter of the picture on a black canvas until the rect was re-seeded
from GL at install. The same cache is why the rects are re-issued whenever
drawing moves between the screen and a render target.

Render-only: no system, no rng path and no layout number changed. `?hidpi=0`
turns it off; the Canvas-renderer fallback and 1× screens are untouched.

## November 9 — a tap to send a runner steered the other team's fielder

What we believed: the person's verbs were kept apart by side. STEAL, THROW!
and PICK OFF each had a guard in the sim and a test that a wrong-side order
leaves the game byte-identical, and the view routed a base tap to "send" when
batting and "throw" when fielding.

What reading it for v2's online mode turned up, and a test then confirmed:
the five verbs of a ball in play had no guard at all. The view set
`inputs.pointer` on every press of a live ball in EITHER role, and `stepPlay`
steers the elected chaser to a pointer without knowing whose it is. So in the
ordinary solo game, a child batting who tapped a base to send a runner also
sent the CPU's chaser to stand on that base, for the rest of the play. Three
seeded games, with a pointer on second base through the top-half live frames
and nothing else, went from 0-2, 2-1 and 8-11 to 27-5, 44-1 and 26-11 — 19,
33 and 23 home runs where there had been none, every one a ball nobody
chased. That is the worst case (a tap early in every play), measured in the
sim and not on a child. The reverse leaked in the sim too (a person fielding
could send or hold the CPU's runners), though no view sent it.

The change (PR `fix/v2-solo-pointer-leak`): `game.ts` `liveVerbs` drops the
fielding verbs from the person batting and the running verbs from the person
fielding, where the half is known — the sim guards, the view only proposes —
and the view no longer sets a pointer while the person runs, so its input
count stays a count of inputs the sim could read. No side named (headless, a
watched game, pass and play) passes everything through, the same object, and
no golden moved.

Guarding by side exposed a second fault. PITCHING PRACTICE told the sim the
person was HOME while handing them the bottom half's pitching and fielding —
which is AWAY's defence. The sim therefore took the half they pitch for the
half they bat: in one seeded game PICK OFF was offered on 44 windups and
dropped every time, and the CPU's runners never went, so THROW! never came
up (told the right side, the same game has 25 throws over and 3 steals
against the person). The level's assist landed on the wrong half, the Result
screen judged the team they had pitched against, and the new guard would
have dropped their fielding too. `controlMode.ts` `humanSideOf` now owns
the answer (AWAY in every mode that seats a person), their own kid joins that
team, and a test asserts the side agrees with `controlsAt` half by half.

## October 30 — the live-shot presence cap goes to 2.0x

Worklist #2's tail: with the 1.6x cap from September 29, kids in the widest
live shots — a fly to the wall, the DEEP rig — still read as specks, because
the cap, not the target, was what bound on the far half of the field. The
maintainer raised `PRESENCE.maxScale` to 2.0. Same survey as before, through
the real bridge and ladder over three seeded games: the chasing fielder now
stands 5.9% of frame height at the median and 4.3% at p10 (from 5.0% and
3.5%; BB2001 is 8–9%). Render-only, as before; the plate, draft and board
cameras never scale, and the crowd taper still eases two kids on one bag
back to base scale. `cameraPresence.test.ts` holds the new floors.

## October 30 — PICK OFF, and the runner who picked his pitch

What we believed: the stolen base was a play now, and the pitcher's counter
to it — BB2001's pickoff, v1's #7 — was a matter of adding a verb and a
lead model.

What building it showed: two things the records did not hold. First, raced
from the steal lead a runner who is NOT going is simply out against every arm
on the roster — at a kid's acceleration ten feet takes longer to come back
from than a throw from the mound takes to land — the standing start's
degeneracy with the sign flipped. A lead is by definition one you can return
from, so the model has two leads: the steal lead when he is going, and a set
lead solved from the pitcher's arm when he is not (`setLeadFt`). Second, the
CPU's runner went on the first pitch he projected to win, deterministically,
so a child who threw over on the first pitch with a runner on had him leaning
every time: a free out. The fix is in the runner — he goes on the pitch he
reads well (`RUN.GO_ON_JUMP_SEC`, the race's own jump read before the throw)
and holds for the pitch after a throw over — and it moved the harness from
10.74 steals a game at 95% to 9.69 at 99.6%: he goes less and is caught less,
because the attempts he declines are the ones a bad read would have lost.
The goldens were recaptured for it.

The change (PR `feat/v2-pickoff`): PICK OFF (chip, or P) for the person
pitching while a runner is on first or second and the league's runners go;
the windup comes back carrying what happened, the pitcher's throw flies to
the bag at the race's pace while the runner dives back — or breaks the wrong
way, turns, and is tagged short — and the callout, the mitt, the booth and
the tally land with the ball. Two throws a plate appearance, the count
untouched; a third out this way ends the half and the batter leads off the
next inning. A set runner is nearly never had; a runner who was going nearly
always is. `sim.pickoffRace` records the spread and says every constant in it
is a judgement.

## October 29 — the stolen base becomes a play

What we believed: the steal was a solved sim problem with one open number.
`sim.stealRace` had measured 10.3 attempts a game at 96% safe, called it too
many, and traced it to the arm band — half the roster's catchers could not
reach second, so the margin was infinite and no threshold could decline it.

What the screen showed: nothing. A steal emitted no event, the pitch frame
never said a runner was going, and the bridge drew runners from `baseIds`, so
a child pitching saw a runner on first and then a runner on second, ten
times a game, with no sound, no callout and no booth line — the booth has had
`stealSafe` / `stealCaught` lines since v1 and v2 never fired them. A child
batting could not order one; their runners went on the CPU's judgement.

The change (PR `feat/v2-steal-play`): the runner is decided before the throw,
with no draw, so the pitch frame carries him; the race resolves to a
`{t:'steal'}` event after the pitch's own, which the callout, the crowd, the
booth and the session log all hear; the view runs him down the basepath at
the pace the sim raced him, to a cheer on the bag or a sulk short of it; and
two verbs exist — STEAL for the person batting, THROW! for the person
fielding, whose tap's lateness past the ball's arrival is the catcher's read.

Two findings worth keeping. The relay (a catcher who cannot reach throws
through the pitcher, the cutoff man's rule) made every margin finite and did
not move the rate at all: 10.78 at 96% became 10.74 at 95%. Kids' legs beat
kids' arms, relay or not, so the runner is right to go, and the product's
answer is a league rule rather than a knob: at T-BALL and ROOKIE the CPU does
not run on a child, as a 7U league does not. And a steal is still off camera
from the plate rig; the steal cam is the next change.

## November 9 — the look turns from toy to real

The maintainer, looking at both games: "everything looks bad still", and then
the sentence that decided it — "I just want it to look as real as possible more
than anything." Until then v2's look was the toy-brand one on purpose: every
surface quantised to four flat lighting bands, zero specular, a heavy ink
contour round each kid. That is what read as a cartoon before a single model
was judged.

`src/v2/render/look.ts` now owns the choice and `real` is the default. Same
models, lights and palette; what changed is how light falls on them — a smooth
wrapped falloff instead of bands, one broad soft highlight from the key light,
the contour thinned to a hairline, a wider shadow penumbra, grass with blade
detail near the camera, and procedural grain in the infield dirt (the painted
overlay has about ten texels a foot, so the foreground of every pitch was a
flat fill). `?look=toon` keeps the old look one flag away, the way `?tonemap=`
keeps the old curve.

What this did not change, and what still caps realism: the models themselves
(low-poly chibi kids, the sculpt campaign's subject), the flat-shaded houses
and trees beyond the fence, and the painted sky. v1 is untouched; its own
sharpness problem is that it renders a fixed 960x640 and lets the browser
stretch it, which is measured but not yet fixed.

**November 10, the scenery follows.** The neighbourhood is one merged mesh with
a colour per vertex and no UVs, so a house wall was one flat colour edge to
edge — the last thing in frame still saying "toy". `materials/surfaceDetail.ts`
adds procedural detail keyed on what a fragment already knows (world position,
world normal, its own colour): lapped siding on upright faces, staggered
shingle courses on pitched ones, leaf clumps on saturated green, a darker foot
where anything meets the ground. Foliage is told from a green-painted house by
SATURATION, not by green excess — the first cut mottled the house. Every line
pattern fades by its own screen-space derivative, as the park's plank wall
does. The sky gains a haze band that is exactly the horizon colour at the
horizon (the fog rule holds), and every venue takes the smooth self-shaded
cloud. All of it sits behind `REAL`; `?look=toon` is unchanged.

**November 10, a second pass on both looks.** The maintainer merged the real
look and asked for two things at once: more real, and a toon that is "less
awkward and fake". Looking at the side-by-side, the toon's problem was never
that it was banded. It was three separate things: its band edges were a
one-texel hard cut that zig-zagged along the long thin triangles of a limb; its
ink line was heavy enough to draw the kid rather than edge him; and it stood in
a world of flat fills. So `?look=toon` now means exactly two things — banded
light and an ink contour — and nothing else:

- the ramp's bands are still flat, but each blends into the next over a small
  fraction of its width (`toonRamp`), so the mesh cannot serrate the edge;
- the contour is about three quarters of its old width;
- the WORLD is shared: dirt grain, turf blades, siding and shingles, the soft
  clouds, the horizon haze and the lobed tree crowns belong to both looks.

The real look gains what a smooth ramp cannot give a flat-coloured model: a
faint cloth weave stitched to the bind-pose position (so it rides the limb
rather than swimming through it) and fading by its own screen derivative, and
an under-side darkening by world normal that seats a head on its shoulders and
a cap brim over a face. Tree and bush crowns are no longer perfect 8-sided
balls: a few more segments and broad radial lobes, inside the neighbourhood's
existing triangle budget. Before and after: `docs/v2/look/pass2-cartoon.jpg`,
`pass2-realistic.jpg`, `pass2-both.jpg`. Still true and still the ceiling: the
kid models themselves are low-poly, and nothing here was measured on a tablet.

## October 2 — switching between the two games

Both games were reachable from each other, but awkwardly:
- **3D → Classic:** v2's title had a deliberately quiet "🕹 CLASSIC GAME" button.
- **Classic → 3D:** v1 had a "✨ new game" link pinned over the canvas by its
  HTML shell. It sat next to pause and mute through every game, because v1 was
  "frozen" and its source couldn't be touched.

Now that v1 is maintained again:
- **Matching buttons:** v1's title has a real **✨ 3D** pill in its entry row
  (measured by `row()`, audited like every other pill), and the shell link is
  gone. v2's button reads **🕹 CLASSIC** to match.
- **The last choice is remembered** (`src/data/gameChoice.ts`, key
  `recess_game`, shared like the other cross-game keys). The front door's
  `index.html` checks it in a tiny inline script before the 3D bundle
  downloads, so a Classic player opening the site lands straight in Classic
  with no 3D flash.
- **What does not redirect:** a URL with a query string (a deliberate 3D link
  such as `/?seed=7`), and the `/v2/` alias that every audit drives.
  `gameChoice.test.ts` holds the inline script's key and value in step with the
  module, and asserts the alias never redirects.

### Setup help

Classic’s yellow **? HELP** opens a guide without changing the draft or setup.
Tap a card to hear it with voice enabled. Tee-Ball and Easy show Oopsies off
and ignore the aiming switches. In 3D, **? HELP** beside Play Ball explains
the skill levels, team choices and game length. Both guides close with Got it
or Escape and keep the current selections.

### Following a play from contact to the call

The third independent replay exposed a difference between a reachable
control and a readable play. In 3D the camera could miss contact and still
be moving as the user tapped a base. Interactive fielding now frames the
play from its trajectory, identifies the controlled fielder and separates
throw choices from diving. The plate shows height cues and release spread
without changing the contact or pitch physics. Team cuffs and the local
team’s result card keep the draft visible through the end of the game.

In Classic the missed pitching tap used to score as a very late release.
The rescue now uses ordinary timing. Automatic running, boosts and missed
pitches give feedback where the player acts. A catch and a batter retirement
are still separate baseball events, but the player gets a single catch call.

### Timing at the plate and decisions on the bases

A fourth blind run finished both games but found a Classic swing could
register as a take just after the rings met. The complete browser replays
now exercise a slightly late swing on the rematch in both games. Classic
also keeps help topics in place and separates replay prompts from live
controls. Both versions warn about leaving early on a fly.

In solo 3D a manual fielder gets an intercept for a grounder from the
first frame. On offense, forced runners leave with two outs even on a fly,
and automatic decisions at home account for a pickup before the ball
stops. A possible run remains provisional until the play rules allow it.
The test sweep checks for stalls under both player roles as well as CPU play.

### Keeping track of a throw

The fifth blind playtest found a right fielder holding the ball on the
opposite side of the park. In 3D the hand was already in world space when
the mirrored field transformed it a second time. A separate delay occurred
when a tap asked for a throw beyond the fielder’s range. Solo defense now
keeps the chosen base through a cutoff and carries the ball when necessary.
A decisive play holds the field through the call and leads to the scorecard.
A steal can resolve in mid-count. The next pitch now waits for the steal
camera to finish before the clock runs or the player can aim.

The 3D draft calls out Winnie’s walk rule when Auto picks her. In Classic
the inspection card leaves the benches visible, uniform changes apply to
the lineup portraits, and good timing and a successful hit get separate
feedback. A Cannon throw identifies the fielder who can beat a runner
even from the wall.

### The visible timing window

The sixth blind session finished both games and found that the Classic
pitch meter froze on the target long after a tap would be late. The ring
now travels through the target and shows when to tap. The throw meter
is visible before the hold. Empty-base catches no longer reserve time for
a tag-up. When a runner can tag, the decision window stays open.

In both drafts Auto leaves a walk-only turn to a deliberate pick. The CPU
can still select Winnie. In 3D a saved field rotation had turned some
candidates away from the camera. Preserving their original angles keeps
the card and the next field view consistent. The first solo delivery
follows a Play Ball cue, a height miss gives a direction, and Bunt clears
when the plate appearance ends.

### A drag that outlived the landing spot

Holding the landing marker through a bounce stranded a fielder in both
games. The seventh blind test isolated a shallow fly in 3D where a tap
gave up a single but holding still let the runner circle the bases. A
Classic liner exposed the same problem. Holding that first target now
tracks the chase after the bounce. A new direction still steers. Once
the final runner scores, a loose ball no longer keeps the play alive.

The two games now flag risky extra bases and explain Yaz’s disappearing
pitch. Classic shows the steal and pitch calls together. An out posts at
the tag. In 3D, the first frame after a cut uses the new camera to size
the ball. The scorecard makes more room for awards on short screens.
An inside-the-park home run has its own call and counts in the same total.

### Seeing the pitch before choosing it

In the eighth blind game, the 3D pitcher aimed at the center and saw
a centered pink ring even when the pitch would bend outside. The square
now marks aim, the ring follows the expected break and a blue target
shows where to tap for a centered finish. Classic already compensates
for break. Its draft now acknowledges a tap during the computer’s turn,
and fielders resume chasing when a drag stops away from the ball.

A player missed the moving basepaths in 3D. The same orders are now
available on the fixed diamond. The games explain Rafi’s bunts, Yaz’s
closed eyes and what happens to a steal on contact. When Roya mixes up
a throw in 3D the call names the base she actually threw to.

### Putting the sweet spot on the arrows

The ninth blind test found the pitcher fielded seven of eleven
well-timed swings in 3D. A matched sweep across the roster explained
why. The arrows put the middle of the barrel at ball height, sending
the ball low and straight up the middle. In solo games with arrows,
the pointer now positions the bat’s existing line-drive sweet spot.
The bat, green contact check and swing all use that placement. Timing
still sets the direction. Bunting and swings without a guide keep
their original aim. The umpire’s high and low calls now have pink
arrows like pitches off the sides of the plate.

The draft starts with the kids already posed in 3D. In Classic,
a tap during the computer’s turn gets a response at the tapped kid.
Classic also explains when a fielder will give chase on their own.

Replaying the same swing exposed a second problem. The game told the
runner to try for second because it expected the ball to roll to the
fence. The fielder cut it off first. The runner’s decision and the advice
now consider that earlier pickup on every base. If the throw could win,
the diamond marks the extra base in orange and labels it Risk.

The tenth blind test turned up two gaps in that advice. The extra
base could still look safe during a fly or while a runner waited on
second. On a long chase, elapsed time alone could send that runner
straight into a tag. Each 3D button now checks its own destination.
The player’s runners wait out a losing race unless forced or sent.
The CPU kept its earlier behavior.

In Classic the throw prompt could appear without targets after a
catch or relay. The rings now follow possession, and the timing message
stays above the infield. A tap on Power in the first frame of a pitch
could also count as a swing. The scene checks newly drawn boosts with
Phaser’s hit test until the regular input list catches up.

On the eleventh blind pass, a wild Classic relay let the defense
recover and retire a runner it would have conceded on a clean throw.
Both outcomes now protect the same runners up to their current bags.
Another base or a reversal gives the defense a new play. The Classic
pitcher now returns to the projected mound, the batter clears on
contact and the fielder label moves away from runners and throw rings.

Looking up that play in the box score exposed a separate issue in
both games. A runner tagged trying for an extra base lost the hit
already earned. The box now credits the last safe bag and the play
still records the out. A 3D replay across all 63 regression games
isolated the change to hit credit and its plate appearance events.
The test harness counts tags after hits separately so the original
defensive and batting comparisons can still be checked.

The 3D fielder moved when dragged, but the player could barely see
which kid was responding. A blue target and arrow now show where
the active fielder is going. On a steal the defense can still tap
during the pitch. The call, sound and scoreboard wait for the runner
to arrive or be tagged, and the next pitch waits for the call to clear.

A runner scored during a 3D relay in the twelfth blind game. The
score waited for play to end and the throw prompt still pointed home.
The scoreboard now adds confirmed runs and outs while the ball is live,
then uses the inning totals after the play. The cutoff checks whether
the original race is still on. Steal also has a fixed spot because the
arrival of Bunt moved it out from under a tap.

The 3D inning board now calls out an extra inning and the loss screen
names the winning team. In Classic an empty diamond used to prompt a
run before a fly landed. The first cue now says to wait and explains
that an early order for second depends on the ball dropping.

A long drag in the thirteenth blind test steered the defender toward
third while the ball sat in right. In the stress test, some slow
runners were still circling the bases when the play clock ran out.
3D now hands the chase back to the fielder after the ball sits still.
The pointer can still cost a catch, and a new drag restores control.

Classic already let a resting finger yield to the chase. A slight
tremor could keep that finger in control, and an expired gesture could
start steering the next ball carrier. Small movements now accumulate
before they count as a new direction. Throw aiming stays precise.

The Classic throw meter was hard to watch while aiming at a base.
The meter is wider and the release cue appears at the selected base
too. Its ring changes from white to thick green as the prompt says
to let go. Timing and throw strength are unchanged.

The row of 3D draft cards dims during a computer pick. Players looking
at the cards could miss the turn message at the top, so the space
where Pick Me was now names whose turn it is. The ribbon still says
who took the player.

In a practice game Moose took second automatically and was tagged
out. Peaches was too far away to throw there at first, but she ran
into range. The extra-base hint and automatic runners now include
that route when judging an optional advance for a player.

A full game on defaults let reviewers skip the meaning of “Oopsies.”
Classic now explains fielding mistakes beside the choice and shows
when pitch aiming also gates swing aiming. The 3D setup gives an example
for each difficulty and shows the current field before play.

The old 3D throw check stopped at an early tap during pursuit. A player
who waited to see the pickup could miss the entire transfer. In solo play
the race now pauses briefly for a choice. The field display follows the
destination through release. The browser check follows the ball to receipt.

More Games now loads when opened, like the draft and the online lobby.
The clubhouse statistics code travels with its screen. These changes keep
the new throwing cues within the existing startup budget.

### What the next play should teach

A blind pair of games exposed gaps that a final score missed. In Classic
a player could win without making a defensive choice. A solo pickup now
leaves time to pick a base, and a tap makes a useful throw. Pitch release
stays at the chosen square. The review connects that aim to the actual
miss. Hand drafting moves faster, secondary boosts share the swing menu
and routine bounces no longer stop play for a replay.

In 3D, a first-time player could open with a walk without trying the bat.
The first eligible solo batter through Normal gets a pitch aimed for the
middle. The plate still judges the actual crossing. Team gear and distinct
markers carry the draft color into the wide view. On defense, choosing a
base and throwing there are separate events. A weak arm can require a
carry and the runner may get there first. The cue follows that sequence.
The catch gets a clear beat before the call, and the matchup, batting
order and awards spell out what the numbers mean.

The production build keeps the measured audio gains and leaves the
measurement report on disk for validation. This keeps the new cues
within the existing startup budget.

The next blind game ended on a sharp chop. The catcher was highlighted
because the height of a later bounce made the first few feet look like
a fly. The first baseman could reach the spot on the ground while the
ball was still well overhead. When a person fields, the initial read now
separates flight from rebounds and the chase considers reachable height.
The batting camera also looks past the hitter’s shoulder so a large helmet
leaves the lane open. Pitchers keep their original view.

Selecting a basic pitch in solo play through Normal now previews where to
aim for the middle. A tap can still pick another target and each arm keeps
its own scatter. The previous call costs no time on the solo pitch clock.
The steal alert appears as the runner goes, separate from the pre-pitch
throw. Team customization has its own page and setup help speaks one
topic at a time.

Classic now names the fielder on a catch and the base on a tag or force.
A well-timed swing can still go right to a glove. The final score names
both teams and the scorecard spells out the batting and pitching numbers.

Two blind Classic shutouts featured the same ace, Dev. Against a computer
batter, his automatic contact penalty could stack with a perfect release
before the corner and deception checks. On two strikes a computer batter
now protects against that combination. Dev keeps his contact advantage,
a real miss stays a miss and the umpire still judges the actual crossing.
The adjustment only applies to computer batters facing aimed pitches.

A third Classic game revealed three outs at first after the ball bounced
off the wall. An ordinary outfielder could start chasing the batter during
the throwing delay, cross the cutoff threshold and throw directly to first.
The fielder now stays put for the relay on a deep pickup. Strong arms can
still throw straight to the bag. While the batter races to first, a risky
extra base now prompts a reminder that the first leg is automatic.

That opponent had both Amir and Rudy, who can skip the cutoff. In solo
Classic the Turbo button now appears during a race once the ball is on
the ground, if the player can afford it. A tap speeds the distance left
for everyone on this play. The existing pre-pitch choice still works.
Buying early and tapping again costs nothing extra.

A 3D throw to first was accepted and arrived while the baseball still
appeared beside the left fielder. The loose ball stays at pickup during
a throw. The renderer now draws the ball from the throw's release point
to the base or relay target using its flight time and gravity. The HUD
marker follows the same ball, and the controls check samples both on
the way to the bag.
