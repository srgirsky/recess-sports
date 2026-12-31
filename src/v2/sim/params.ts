// ---------------------------------------------------------------------------
// v2's tunables, in FEET and SECONDS. PURE.
//
// ★ WHY NOT `src/config.ts`
//
// That file is a 960x640 PIXEL world — `RUNNER_SPEED: 42.8` is px/s, `LIVE.
// CHASE.LEASH` is a px table, `PLATE_VIEW` is screen anchors. Putting
// `FENCE_HEIGHT_FT` next to them recreates exactly the unit confusion v2 exists
// to delete, and `defense.fielderSpeed` is what that costs: a px/s constant sat
// unchanged through five consecutive runner slowdowns because nobody could tell
// by looking whether it was still proportionate.
//
// A number in this file can be checked against a stopwatch, a tape measure, or
// a published paper. That is the whole point.
//
// NAMING: SCREAMING_SNAKE, because `conformance.test.js`'s token extractor
// harvests `/\b[A-Z][A-Z0-9_]{2,}\b/g` out of each record's `informs` and binds
// records to constants by name. A camelCase constant cannot be pointed at by a
// measurement record.
// ---------------------------------------------------------------------------

/**
 * The ball, at MLB's nominal midpoints.
 *
 * `Official Baseball Rules` 3.01 specifies 5 to 5-1/4 oz and a circumference of
 * 9 to 9-1/4 in; Little League Rulebook 1.09 adopts the same ball. Nathan's
 * published work uses the midpoints (5-1/8 oz, 9-1/8 in), and `BALL_K_PER_FT`
 * below is only comparable to his figure if we use them too.
 */
export const BALL = {
  /** oz. Rule 3.01 band 5 to 5.25. */
  MASS_OZ: 5.125,
  /** in. Rule 3.01 band 9 to 9.25. */
  CIRCUMFERENCE_IN: 9.125,
} as const;

/**
 * Air, US Standard Atmosphere 1976 at sea level.
 *
 * ★ Nathan's two papers disagree with each other by 0.4% here, and it is worth
 * knowing which one you are reproducing. The 2008 lift paper states
 * "rho is the air density (1.23 kg/m^3)"; the Trajectory Calculator writes
 * "nominally 1.225 kg/m^3 (or 0.0767 lb/ft^3)" — but 1.225 kg/m^3 is really
 * 0.076482 lb/ft^3, so his rounded 0.0767 is what makes his published K come
 * out at 5.509e-3 rather than the 5.493e-3 that 1.225 exactly gives. We use
 * 1.225 and record the gap rather than adopting a rounding to match a number.
 *
 * Altitude and temperature are a deliberate non-feature: every venue is a
 * neighbourhood at sea level, and a humidity model would be precision the rest
 * of the sim cannot use.
 */
export const AIR = {
  /** kg/m^3, sea level. */
  DENSITY_KG_M3: 1.225,
} as const;

/**
 * Drag and lift, from Nathan's Trajectory Calculator model (Eq. 10-11), fitted
 * by Levenberg-Marquardt to 2015-17 Statcast fly-ball trajectories:
 *
 *     C_D = CD_0 + CD_1 * (omega / 1000 rpm)
 *     C_L = CL_2 * S / (CL_0 + CL_1 * S),      S = R*omega/v  (spin factor)
 *
 * ★ BOTH FORMS ARE PURE ARITHMETIC, and that is load-bearing rather than
 * lucky. `+ - * /` and `Math.sqrt` are the only operations ECMAScript requires
 * to be correctly rounded; `Math.exp`, `Math.pow`, `Math.log` and the trig
 * functions are IMPLEMENTATION-APPROXIMATED and have changed across V8
 * versions. An aero model built on them yields a determinism fingerprint that
 * goes red on a Node bump and reads as somebody's bug. This one is bit-stable
 * with no interpolation tables at all — `purity.lint.test.js` keeps it that way.
 *
 * ★ WHAT THIS FIT IS NOT. It comes from MLB fly balls with exit velocity >= 90
 * mph and launch angles 20-35 degrees, indoors at Tropicana Field (Nathan
 * estimates rho = 1.194 there). Nathan verifies that C_D has no residual
 * velocity dependence "at least for speeds in the range 60-110 mph". OUR
 * BATTERS HIT 35-50 MPH. Everything below 60 mph is an extrapolation nobody
 * has validated, which is why `sim.aeroModel` carries that as an explicit
 * caveat instead of claiming the whole band.
 *
 * Spin decay (time constant ~30 s, per Nathan's Trackman note) and spin
 * precession are ignored, as he ignores them: a batted ball is airborne for
 * under 6 s.
 */
export const AERO = {
  /** Eq. 11. Dimensionless. */
  CD_0: 0.297,
  /** Eq. 11, per 1000 rpm. */
  CD_1: 0.0292,
  /** Eq. 11. Dimensionless. */
  CL_0: 0.583,
  CL_1: 2.333,
  CL_2: 1.12,
  /** The speed band Nathan's velocity-independence claim is verified over, mph. */
  FIT_SPEED_BAND_MPH: [60, 110],
  /** The spin-factor band the 2008 lift experiment covers. */
  FIT_SPIN_FACTOR_BAND: [0.09, 0.595],
} as const;

/**
 * What happens when the ball meets something solid.
 *
 * ★ THE MODEL FORM IS DERIVED; THE COEFFICIENTS ARE CITED OR PENDING. Same
 * split as `AERO` above, and for the same reason: rigid-body impact mechanics
 * is a thing you can derive on paper and check, while "how bouncy is shaggy
 * backyard grass" is an empirical number nobody in this repo has measured.
 * `sim.bounceModel` conforms the form; `sim.groundBounce`, `sim.rollFriction`
 * and `sim.wallRestitution` stay `awaiting-measurement` and say what would
 * close them.
 *
 * `COR_BASE` is the BASE ground restitution; each venue's `bounceMult` in
 * `field.ts` scales it. Keeping those two in separate files is deliberate —
 * v1 let one multiplier serve as both a hop multiplier and a wall multiplier
 * (`WALL_REST * bounceMult`), and the doc comment describing it stopped being
 * true. Here `bounceMult` means exactly what `field.ts` says it means: applied
 * to the ground restitution, and to nothing else.
 *
 * Published band: Brosnan & McNitt's "Pennbounce" work at Penn State's Center
 * for Sports Surface Research measured baseball COR across skinned infield,
 * natural turfgrass and two synthetic turfs at **0.4-0.6**, ordered
 * skinned >= synthetic > natural grass, and found COR tracks surface HARDNESS
 * (soil properties matter more than cutting height or thatch). At
 * `COR_BASE 0.50` the authored multipliers put the park's mown grass at 0.50
 * and the sandlot's shaggy grass at 0.40 — both inside that band — while the
 * blacktop lands at 0.65, deliberately OUTSIDE it, because asphalt is not a
 * turf surface and the band is for infields. A test asserts all three.
 */
export const BOUNCE = {
  /** Base ground coefficient of restitution, before the venue multiplier. */
  COR_BASE: 0.5,
  /**
   * Coulomb friction coefficient between ball and ground, governing whether an
   * impact GRIPS (the contact point stops) or SLIPS through. Not measured;
   * chosen high enough that a normal grounder grips, which is what makes
   * backspin behave.
   */
  MU_GROUND: 0.5,
  /** Tangential speed retained in a wall carom, on top of `wallRestitution`. */
  WALL_TANGENTIAL_KEEP: 0.8,
  /**
   * Below this rebound speed the ball stops bouncing and starts rolling.
   * Needed because restitution is geometric: without a floor a ball takes
   * infinitely many ever-smaller hops and the sim never advances (Zeno). v1
   * hit the same wall and papered over it with a 0.15 speed floor and a 3px
   * snap-to-settle.
   */
  REST_BOUNCE_FTS: 1.5,
  /** Below this ground speed a rolling ball is at rest. */
  REST_ROLL_FTS: 0.5,
  /**
   * How close to the fence a RESTING ball may sit, in ft.
   *
   * ★ Must stay well inside `FIELD_MARGIN` (4ft, where a FIELDER is clamped),
   * or the ball comes to rest somewhere nobody can legally stand and the play
   * runs to its length cap with a kid pressed against the wall. v1 shipped
   * exactly that bug via an unclamped wild-throw overshoot. The gap here is
   * 4 - 1 = 3ft, which PR 5's catch radius must cover; a test pins the
   * relationship so it cannot silently invert.
   */
  BALL_SETTLE_MARGIN_FT: 1,
} as const;

/**
 * The bat, and what happens when it meets the ball.
 *
 * ★ THE EXIT-VELOCITY IDENTITY IS NOT A FIT. Nathan ("Characterizing the
 * performance of baseball bats", Am. J. Phys. 71(2) 134-143, 2003) derives
 *
 *     Eq. 3   v_f = e_A * v_ball + (1 + e_A) * v_bat
 *
 * "from nothing other than the definition of e_A followed by a change of
 * inertial reference frame" — it is exact for any ball, bat or collision model.
 * The only thing that needs a value is the collision efficiency e_A, and that
 * is itself derived rather than assumed:
 *
 *     Eq. 6   e_A = (e - r) / (1 + r),      r = m / M_eff   (bat recoil factor)
 *
 * with e the ball-bat coefficient of restitution, measured at 0.45-0.50 in the
 * sweet-spot zone at game speeds.
 *
 * ★ EQ. 6 IS WHY A KID IS NOT A SMALL ADULT. A light bat has a LARGE recoil
 * factor, so more of the collision goes into moving the bat and less into the
 * ball. At an adult's effective mass (~20oz at the sweet spot) e_A is about
 * 0.20; at a youth bat's ~14oz it is 0.098. Halving e_A costs a kid far less
 * than you would guess — the `(1 + e_A)` term on bat speed dominates — which is
 * exactly why bat speed, not bat "power", is the stat that matters.
 */
export const BAT = {
  /** Ball-bat COR in the sweet-spot zone. Nathan: 0.45-0.50 at game speeds. */
  BALL_BAT_COR: 0.5,
  /**
   * Effective bat mass at the sweet spot, oz. A youth bat, not an adult's.
   * `e_A` is DERIVED from this via Eq. 6 rather than stated, so the two can
   * never disagree — see `collisionEfficiency` in `contact.ts`.
   */
  EFFECTIVE_MASS_OZ: 14,
  /** Barrel radius, ft. A 2.5in youth barrel. Sets the contact geometry. */
  BARREL_RADIUS_FT: 0.104,
  /**
   * Bat speed at the sweet spot, mph, mapped linearly from the `power` stat
   * 1..10.
   *
   * ★ BOXED IN, NOT CHOSEN. Published Little League bat speed runs 40-60 mph
   * with roughly +2.5 mph per year of age from 9U, so 35-53 is that band
   * carried down to four-to-eight-year-olds. The top end is then pinned from
   * the other side by `sim.carryVsFence`: it has to clear the park's 185ft
   * line and NOT its 212ft centre. Both constraints land on the same number.
   *
   * Independent corroboration: at e_A 0.098 and no pitch (a tee), bat 40-50
   * gives exit velocity 44-55 mph, against a published 8U tee band of 45-55.
   */
  SPEED_MIN_MPH: 35,
  SPEED_MAX_MPH: 53,
  /**
   * How far off the sweet spot the barrel can meet the ball before e_A has
   * fallen to nothing, ft. Nathan: e_A "is expected to be a strong function of
   * the impact location along the axis of the bat", largest in a zone roughly
   * 4-6in from the barrel end.
   */
  SWEET_SPOT_SPAN_FT: 0.5,
  /**
   * ★ THE GRIP ENHANCEMENT — SET TO 1.0, AND THAT IS THE HONEST NUMBER.
   *
   * Kensrud, Nathan & Smith ("Oblique Collisions of Baseballs and Softballs
   * with a Bat", arXiv:1610.03464) found the ball GRIPS the bat rather than
   * rolling off it, "resulting in a spin that was up to 40% greater than would
   * be obtained by rolling contact of rigid bodies" — the same finding as
   * `sim.bounceModel`'s, and the obvious thing to do is apply the 1.4.
   *
   * Applying it DOUBLE-COUNTS. Working their own numbers back: they measured
   * spins of 0-3500 rpm over scattering angles 0-30 deg at bat speeds 63-88
   * mph, and the rigid-body ROLLING prediction at 30 deg and 88 mph is already
   * ~3600 rpm. Their measured ceiling sits at the rolling limit, not 40% above
   * it, so the 40% must be normalised against something the abstract does not
   * state — a different reference model, or a subset of angles. Multiplying our
   * rolling result by 1.4 put a kid's batted ball at 4600-5400 rpm, comfortably
   * outside the band the paper measured.
   *
   * So: use the DERIVED rolling limit, which lands inside their measured band,
   * and record the enhancement as pending rather than guessing at a
   * normalisation. `sim.obliqueContact` carries what would close it.
   */
  GRIP_SPIN_ENHANCEMENT: 1,
  /**
   * The swing window, as a FRACTION of the pitch's flight time.
   *
   * ★ A FRACTION ON PURPOSE. `pace.swingWindows` records the invariant that
   * "CONTACT must stay below the FASTEST possible travelMs in every mode, or
   * timing stops being a skill" — and v1 can only satisfy that by assertion,
   * because `bandFromError` compares `Math.abs(errorMs)` against absolute-ms
   * constants and never looks at `travelMs`. That is precisely how a 380ms
   * window ended up wider than a 270ms flight. Expressed as a fraction it
   * holds by construction and there is nothing left to assert.
   *
   * Same record: a window is DERIVED, never measured — it is an internal
   * tolerance with no on-screen representation, so no footage can reveal one.
   */
  CONTACT_WINDOW_FRAC: 0.24,
  /** Inside this fraction of the flight, contact is square. */
  PERFECT_WINDOW_FRAC: 0.065,
  /**
   * Spray from timing, degrees of pull per foot of contact depth.
   *
   * DERIVED. v1's equivalent was a bare `spec.errorMs / 300` literal inside
   * `resolveContactAimed` — the one number in that file coupled to timing-error
   * magnitude, and it did NOT move when the pitch corridor was re-measured from
   * 297ms to 1350ms. Named here so it cannot go stale invisibly.
   */
  PULL_DEG_PER_FT: 12,
  /**
   * The upward tilt of the bat's path through the zone, degrees.
   *
   * ★ WITHOUT THIS THE AVERAGE BATTED BALL LEAVES AT EXACTLY 0 DEGREES, and for
   * four PRs it did. `atbat.ts` derives the undercut as
   * `(crossing.y - judged.y) * UNDERCUT_FROM_JUDGE`, and `judged.y` is
   * `crossing.y + bell() * judgeFt` — so the undercut is `-bell() * judgeFt *
   * k`, which is EXACTLY zero-mean. `contact.ts` then takes `asin` of it, so the
   * launch-angle distribution was symmetric about zero BY CONSTRUCTION: every
   * kid in the game swung dead level and the mean batted ball was a line drive
   * into the dirt. Since the `ground` class is everything below 10 degrees —
   * which includes the whole negative half — a 60% ground-ball share was not a
   * mistuning, it was arithmetic. PR 8's harness measured 60.2% and a launch
   * median of 2.5 degrees; `sim.swingPlane` has the numbers.
   *
   * ★ AND IT IS NOT THE PITCH'S DESCENT ANGLE, which is the tempting derivation.
   * Our pitches arrive descending 22-40 degrees (mean 28.1) because a 25.6mph
   * lob over 46ft falls a long way, and a swing matched to that plane would put
   * essentially everything in the air. A real attack angle is a modest upward
   * tilt of the swing itself, measured independently of the pitch — which is why
   * `sim.swingPlane` answers to `reference: 'baseball'` and not to our own
   * `sim.pitchCorridorV2`.
   *
   * The undercut is measured PERPENDICULAR TO THE BAT'S PATH, so this adds to
   * the line-of-centres angle rather than replacing it. That is a statement
   * about which frame the geometry is in, not a fudge term.
   *
   * 8 degrees sits inside the published adult band (roughly 6-10) and at the
   * bottom of the coaching range taught to amateurs, which is the defensible
   * place to put a four-to-eight-year-old swinging a bat that is heavy for them.
   * It is `awaiting-measurement` because nobody has put a bat sensor on a child
   * this age; `sim.swingPlane` says so and says what would close it.
   */
  ATTACK_ANGLE_DEG: 8,
  /**
   * ★ THE BUNT (a person's verb only). The bat is held out over the plate and
   * met by the ball, so three things change and nothing else does:
   *   · the timing window is this many times wider — the barrel is WAITING in
   *     the ball's path rather than crossing it,
   *   · the bat's own speed is this small push, ft/s, so Nathan Eq. 3 makes the
   *     exit velocity mostly `e_A x pitch speed` — a soft ball by physics, not
   *     by a cap,
   *   · the swing plane is level, and timing steers the ball this fraction as
   *     much as it steers a full swing.
   * Authored, unmeasured: nobody has timed a six-year-old's bunt. The ordering
   * a test asserts (a bunt is softer than a swing and easier to put in play)
   * is what binds, not these values.
   */
  BUNT_WINDOW_MULT: 2.5,
  BUNT_PUSH_FTS: 6,
  BUNT_SPRAY_MULT: 0.5,
} as const;

/**
 * The four coupled plate constants, overridable per game.
 *
 * ★ A TYPED SEAM RATHER THAN A SCRIPT THAT REWRITES THIS FILE. `sim.retuneTargets`
 * needs these four searched together, because each moves more than one target
 * and two of them move targets in OPPOSITE directions. The obvious way to sweep
 * is to patch `params.ts` per candidate — and PR 7's gate sweep did exactly that
 * and left two injected values in the tree across two interrupted runs, one of
 * which hung the suite rather than failing it. An injected override cannot
 * survive the process that injected it.
 *
 * It is also the shape v1 already uses: `systems/mode.ts`'s `resolveLiveParams`
 * takes an optional `FeatureOverrides` for the same reason. Omitting the field
 * resolves to the constants below, so the default path is byte-identical.
 */
export interface PlateOverrides {
  attackAngleDeg?: number;
  undercutFromJudge?: number;
  pullDegPerFt?: number;
  twoStrikeProtectFt?: number;
  /**
   * ★ THE DEFENCE AXES, ADDED IN PR 10. PR 9 proved the plate constants cannot
   * be set alone — several combinations hit every plate target while taking runs
   * per game from 4.90 to 15.35, because the strikeout rate was hiding a defence
   * that converts under a third of balls in play. So the sweep needs both sides
   * on one seam, and `resolvePlate` is already the one place they are resolved.
   */
  firstStepFrac?: number;
  dropBase?: number;
}

export interface PlateParams {
  attackAngleDeg: number;
  undercutFromJudge: number;
  pullDegPerFt: number;
  twoStrikeProtectFt: number;
  firstStepFrac: number;
  dropBase: number;
}

export function resolvePlate(over?: PlateOverrides): PlateParams {
  return {
    attackAngleDeg: over?.attackAngleDeg ?? BAT.ATTACK_ANGLE_DEG,
    undercutFromJudge: over?.undercutFromJudge ?? ATBAT.UNDERCUT_FROM_JUDGE,
    pullDegPerFt: over?.pullDegPerFt ?? BAT.PULL_DEG_PER_FT,
    twoStrikeProtectFt: over?.twoStrikeProtectFt ?? ATBAT.TWO_STRIKE_PROTECT_FT,
    firstStepFrac: over?.firstStepFrac ?? DEFENSE.FIRST_STEP_FRAC,
    dropBase: over?.dropBase ?? DEFENSE.DROP_BASE,
  };
}

/**
 * The pitch.
 *
 * ★ ANCHORED ON ONE MEASUREMENT, AND IT IS n=1. `pace.pitchCorridor` brackets a
 * single BB2001 HEAT pitch against a millisecond stopwatch captured in the same
 * frame: release 12:58.87, plate 13:00.10 — a flight of 1230ms over the 46ft
 * mound. That is 37.4 ft/s, or 25.5 mph: a real seven-year-old's fastball, which
 * is the happy check that the whole real-units decision rests on.
 *
 * The record is `awaiting-measurement`, not `conformed`, and says why: "n=1 at
 * this rigour. The repo convention is n<3 stays a partialReading, and the entire
 * point of this record is that overclaiming is how the 270ms happened." Every
 * earlier reading — BB's own 270ms, a YouTube 250ms, two of our own at 180-200 —
 * made the same mistake, marking release at the first frame the ~5px ball could
 * be SPOTTED against the grass, which is late by construction.
 */
export const PITCH = {
  /**
   * ★ THE MEASURED QUANTITY IS THE FLIGHT TIME, NOT A SPEED — and conflating
   * them is a mistake this file made first.
   *
   * The record brackets 1230ms over the 46ft mound and `docs/OVERVIEW.md`
   * summarises that as "25.6 mph, exactly a seven-year-old's fastball". That
   * figure is 46ft / 1.23s: the ball's average pace toward the plate. It is NOT
   * the release speed, and using it as one puts the pitch 26 FEET UNDERGROUND
   * at the plate — because a 46ft flight lasting 1.23s falls 24ft under gravity
   * on the way, so the ball has to be thrown UPWARD to arrive hittable.
   *
   * So the flight time is the anchor and the release velocity is SOLVED from
   * it: `releasePitch` finds the (speed, elevation) that both crosses the plate
   * at the aim height and takes this long doing it. Two constraints, two
   * unknowns. That makes the one measurement this project actually owns the
   * thing the pitch is built on, rather than a number reinterpreted to fit.
   */
  FLIGHT_TIME_SEC: 1.23,
  /** Release point height, ft. A kid's overhand release. */
  RELEASE_HEIGHT_FT: 4.2,
  /**
   * Arm spread. DELIBERATELY NOT A CURVE: `pace.pitchCorridor.armRatingCaveat`
   * records that BB's on-screen "PT" is a pitches-thrown counter rather than a
   * rating, so flight time cannot be bound to a pitcher stat from that footage —
   * "ARM_MULT remains uncalibrated". This is a spread around the one measured
   * flight, and it is honest about being one.
   */
  ARM_MULT_MIN: 0.86,
  ARM_MULT_MAX: 1.18,
  /**
   * The most steps `releasePitch`'s outer solve takes over release SPEED (the
   * wanted flight time). It leaves early once the flight is within
   * `AIM_TOL_SEC` or the bracket is narrower than `SOLVE_SPEED_TOL_FTS`: a
   * reachable target takes three or four false-position steps, and only a
   * saturated one — halving toward the reachability cliff — uses nine. It
   * was six unbracketed secant steps until 2026-11-13; see `releasePitch`.
   */
  AIM_ITERATIONS: 12,
  /**
   * The bracket `releasePitch` solves release speed inside, ft/s. The floor is
   * below the slowest speed that reaches the plate at all (~39) and the
   * ceiling above the fastest pitch anything asks for (the fireball from the
   * best arm is ~57).
   */
  SOLVE_SPEED_LO_FTS: 34,
  SOLVE_SPEED_HI_FTS: 66,
  /**
   * How narrow the bracket gets before the solve stops, ft/s. At the cliff a
   * tenth of a foot per second is about four milliseconds of flight, inside
   * `AIM_TOL_SEC`.
   */
  SOLVE_SPEED_TOL_FTS: 0.1,
  /** Close enough on flight time, seconds. */
  AIM_TOL_SEC: 0.005,
  /**
   * Bisection steps for the elevation solve, and the coarse scan that brackets
   * it.
   *
   * ★ 26 WAS MEASURING NOTHING, the same way `INTEGRATOR.FLIGHT_HZ`'s first
   * convergence test was. The bracket is 1.6 rad wide, so 26 halvings resolve
   * 2.4e-8 rad — at the 46ft mound, a millionth of a foot of crossing height.
   *
   * ★ AND THE MEASUREMENT SAID SOMETHING BETTER THAN THE ARGUMENT. Swept over 64
   * solves (4 kinds x 4 arms x 4 aim heights), the worst aim error at 26/12 is
   * **1.114 ft** and at 14/8 it is **0.870**: cutting the iterations did not
   * degrade the aim, it improved it slightly. Both numbers are the same residual
   * and it is not the bisection — it is a weak arm throwing a CHANGEUP, where
   * `wantSec` is long enough that no reachable release both takes that long and
   * arrives that low, so the solve saturates and the ball crosses under its
   * target. That is the saturation `sim.throwSpeed.comparedWithThePitch` already
   * records, seen from the other end, and it is why a pitcher's intent is not a
   * promise. Recorded rather than tuned away.
   *
   * The edit is worth making because the solve costs 13.6ms — three hundred and
   * fifty times the flight it produces — and `releaseAtSpot` must warm a memo of
   * (kind x arm x spot) before a game can be played. 8.6ms now.
   */
  ELEV_ITERATIONS: 14,
  ELEV_SCAN: 8,
  /** Ternary steps spent finding the true peak when the scan's best sample still misses low. */
  ELEV_PEAK_STEPS: 8,
  /** The elevation solve stops when the ball crosses within this of its aim height, ft. */
  ELEV_TOL_FT: 0.002,
  /**
   * Half-width of the bracket the elevation solve first tries round the
   * previous speed's answer, rad. Wide enough for a foot or two per second of
   * speed, narrow enough to stay on the low branch.
   */
  ELEV_NEAR_RAD: 0.12,
  /** A pitch that has not reached the plate by now is not going to. */
  MAX_FLIGHT_SEC: 5,
} as const;

/**
 * Baserunning.
 *
 * ★ THE ANCHOR IS ONE EQUATION IN TWO UNKNOWNS, and pretending otherwise is how
 * a "measured" constant gets invented. `pace.homeToFirst` is the most solid
 * timing measurement this project owns — 4200ms from leaving the box to
 * touching first, n=3, spread 261ms, and the record calls it "THE anchor: every
 * other pace constant is measured against it". But a 60ft leg in 4.200s
 * constrains a (top speed, acceleration) PAIR, not either one; v1 resolved that
 * by assuming no acceleration at all and running every kid at a flat 14.29 ft/s,
 * which is too fast out of the box and too slow at the bag.
 *
 * So the second constraint comes from somewhere else: published peak sprint
 * velocity for 7-9 year olds runs about 5.0-5.8 m/s, and 18 ft/s (5.49 m/s) is
 * the middle of it. That fixes the top speed, and the ACCELERATION is then
 * SOLVED from the measured leg rather than chosen — see `sprintAccelFtS2`.
 *
 * The arithmetic is worth stating because it is exact. With a constant
 * acceleration `a` to a top speed `V` and then a cap, the time to cover `d` is
 *
 *     t = T/2 + d/V ,   where T = V/a is the time spent accelerating
 *
 * for any `d` past the acceleration distance. So T = 2*(t - d/V), and nothing
 * about it is fitted.
 */
export const RUN = {
  /**
   * Peak sprint speed, mph, mapped linearly from the `speed` stat 1..10.
   *
   * The stat-5 kid lands at 12.278 mph = 18.007 ft/s, which is what makes the
   * measured leg come out at 4197ms — the same figure `pace.homeToFirst.ours`
   * records for v1, reached from a completely different model.
   *
   * The 1.38x spread across the roster is narrower than v1's ±6%/point (1.71x).
   * Neither is measured; this one at least stays inside the published band at
   * both ends.
   */
  TOP_SPEED_MIN_MPH: 10.5,
  TOP_SPEED_MAX_MPH: 14.5,
  /** `pace.homeToFirst`, seconds. The measurement the acceleration is solved from. */
  HOME_TO_FIRST_SEC: 4.2,
  /** Which stat that measurement describes. "A BB runner", not the average one. */
  ANCHOR_SPEED_STAT: 5,
  /**
   * A runner who just touched a bag holds it this long before a policy may send
   * them again. v1's `RUN2.BASE_DWELL_MS`, and its reason survives: a leg
   * finishes and the policy runs later in the SAME tick, so without it a runner
   * relaunches with zero frames on the base.
   */
  /**
   * How far off the bag a runner leads, ft.
   *
   * ★ LOAD-BEARING AND UNMEASURED, the standing `sim.rollFriction` has. Raced
   * from a standing start ON the bag the steal is degenerate — the runner loses
   * to any arm that can reach second by 1.1-2.4s and beats any arm that cannot,
   * so nobody ever steals and no tuning fixes it, because the SHAPE is wrong.
   * Ten feet is a modest primary lead for a small child; nobody has measured one.
   * `sim.stealRace` says so rather than burying it here.
   */
  LEAD_FT: 10,
  /**
   * How badly a runner can misjudge the pitcher's first move, seconds.
   *
   * The jump, and the ONLY randomness in a steal. An error in TIME rather than a
   * coin weighted by the outcome — the `plateJudgementFt` pattern — so a fast
   * kid with a bad jump can be thrown out.
   */
  JUMP_SIGMA_WORST_SEC: 0.22,
  JUMP_SIGMA_BEST_SEC: 0.08,
  /**
   * How clear the race must be before a runner on SECOND takes third, seconds.
   *
   * ★ NOT A RATE. Second is scoring position — from there he scores on a single
   * — so third adds very little while the out costs exactly as much. He takes it
   * only when it is nearly free. Raising this makes him more conservative about
   * one specific base, which is a baseball judgement; there is no constant
   * anywhere that makes steals in general more or less frequent.
   */
  STEAL_THIRD_MARGIN_SEC: 0.6,
  /**
   * How well a runner must read the pitcher's first move to GO, seconds.
   *
   * ★ WHICH PITCH HE GOES ON IS A READ, NOT A RATE. Until the pickoff existed
   * the CPU's runner went on the first pitch he projected to win, which made
   * "throw over on the first pitch" a free out. A runner picks his pitch: he
   * goes when his jump — the race's own draw, `jumpSigmaSec` — is no later
   * than this, and the race then runs on that same jump, so he never goes on
   * the read that would have cost him the bag. A person's order is not gated:
   * they are allowed to gamble.
   */
  GO_ON_JUMP_SEC: 0.05,
  /**
   * The pickoff: a throw over to a bag instead of a pitch — v1's #7 and
   * BB2001's counter to the steal — a RACE here like the steal, from the first
   * motion of the move to the ball on the bag.
   *
   * PICKOFF_MOVE_SEC: the pitcher's step-off and turn before the ball leaves,
   * seen by the runner from its first motion. A kid's; adults take ~0.7.
   * DIVE_FT / DIVE_SEC: the last body length back is a dive — a fall covers it
   * faster than a standing start can.
   * PICKOFF_READ_SEC: how late a SET runner leaves. He is watching the pitcher
   * with his weight back.
   * PICKOFF_READ_LEANING_SEC: how late a runner who is GOING leaves. He is on
   * the steal lead with his weight forward, and the first step back is the
   * slow one.
   * LEAD_RETURN_MARGIN_SEC: ★ THE SET LEAD IS SIZED TO THE ARM. A runner who
   * is not going takes the longest lead he can get back from with this to
   * spare (`setLeadFt`), capped at `LEAD_FT`, the steal lead. So a runner on
   * his lead is nearly never picked, whatever the arm — his one risk is a bad
   * read — while a runner who was going is in a real race he often loses.
   * Judgements, every one; `sim.pickoffRace` says so and records the spread.
   * PICKOFF_MAX_PER_PA: v1's cap — a pitcher cannot stall a kid's at-bat.
   */
  PICKOFF_MOVE_SEC: 0.9,
  DIVE_FT: 4,
  DIVE_SEC: 0.4,
  PICKOFF_READ_SEC: 0.15,
  PICKOFF_READ_LEANING_SEC: 0.45,
  LEAD_RETURN_MARGIN_SEC: 0.35,
  PICKOFF_MAX_PER_PA: 2,
  BASE_DWELL_SEC: 0.4,
  /**
   * A reversal cannot be undone this soon. v1's `RUN2.REVERSE_COOLDOWN_MS` —
   * each direction gets a real commitment, so a rundown reads as a rundown
   * rather than a stutter.
   */
  REVERSE_COOLDOWN_SEC: 0.6,
} as const;

/**
 * The defence.
 *
 * ★ TWO OF THESE NUMBERS ARE THE POINT OF THE WHOLE FILE, and neither had a
 * measurement record in v1 at all.
 *
 * REACH. v1's `LIVE.CATCH_RADIUS` is 34px. At its own 2.994 px/ft that is
 * 11.36ft — a four-foot child catching a ball eleven feet away — with pickup at
 * 9.35ft and a dive adding 10ft more for a 21.4ft diving catch. Area scales as
 * r², so a v1 fielder covers 14.3x the ground a real kid can. Nothing in
 * `defense.*` records this, and `defense.fielderSpeed.notSufficient` spent its
 * whole argument on chase speed while every ball a fielder "reached" was a
 * putout partly because reaching was this cheap.
 *
 * THROW SPEED. `defense.throwSpeed` is `blocked` — the catcher-to-second steal
 * it planned to measure does not occur in the capture — and
 * `defense.fielderSpeed.nextLever` names it, not the chase, as the binding term
 * on a batter-to-first race. v2 cannot unblock the BB2001 reading, so it anchors
 * on a different reference class: published youth throwing velocity, ~36-42 mph
 * at 8U and 37-50 at 9U.
 */
export const DEFENSE = {
  /**
   * How far from a fielder's feet a ball can be and still be caught, ft.
   *
   * A four-foot kid's arm span is about their height, so half a span is 2ft from
   * the body centre, and a glove adds roughly another foot. Three feet is a
   * child at full stretch, which is what a catch radius is meant to mean.
   *
   * ★ IT HAS A HARD FLOOR AND THIS IS IT. `BOUNCE.BALL_SETTLE_MARGIN_FT` lets a
   * ball rest 1ft from the wall while `FIELD_MARGIN` clamps a FIELDER at 4ft, so
   * a ball against the fence sits exactly 3ft from the nearest legal standing
   * spot. `bounce.test.ts` has been asserting that gap is at most 3 since PR 3,
   * with the message "PR 5 catch radius must cover this". Three feet covers it
   * with nothing to spare — which is why the relationship is pinned from both
   * ends rather than left to be noticed later.
   */
  REACH_FT: 3,
  /**
   * The height the reach sphere is centred on, ft — a kid's chest.
   *
   * ★ v1 HAS NO SUCH THING, and that absence is a whole fudge. Its fly-ball test
   * is `dist(chaser.pos, b.pos) <= catchRadius` in the FLAT plane, so a fielder
   * standing under a ball forty feet up is "within 34px" of it. What stops that
   * catch is `CATCHABLE_TAIL` — a rule that only the last 40% of a flight can be
   * caught — which is a timing constant standing in for a geometry fact. With a
   * centre and a radius the rule falls out: reach tops out at 6ft, so a ball
   * above that is not catchable, whenever in the flight it happens to be.
   */
  CATCH_CENTRE_FT: 3,
  /**
   * The kid the reach is derived from, ft. Mirrors `render/skeleton.ts`'s
   * `REFERENCE_HEIGHT_FT`, which the sim may not import (that is the whole job
   * of the purity gate). `sim-contract.test.js` reads both and fails if they
   * drift — the one place allowed to look at each.
   */
  REFERENCE_HEIGHT_FT: 4,
  /**
   * A DIVE adds this much reach, ft. v1 adds 30px = 10ft, taking a diving catch
   * out to 21.4ft. A real dive extends a kid by roughly their own torso.
   */
  DIVE_REACH_FT: 1.6,
  /** How long the lunge lasts, seconds. v1's `LIVE.DIVE.WINDOW_MS`. */
  DIVE_WINDOW_SEC: 0.34,
  /** Face-down-in-the-grass after an empty dive, seconds. */
  DIVE_WHIFF_SEC: 0.8,
  /**
   * Throwing velocity, mph, from the `pitching` stat 1..10.
   *
   * Published youth bands: 36-42 mph at 8U, 37-50 at 9U. Against the anchored
   * 18 ft/s runner this is 2.4x-4.9x runner speed, where v1 CLASSIC throws at
   * 9.65x and v1 KID — the mode that actually produces base hits — at 4.60x.
   * That KID sits inside the published band and CLASSIC sits at twice its top is
   * the strongest thing anyone has been able to say about `defense.throwSpeed`
   * since it was blocked.
   */
  THROW_SPEED_MIN_MPH: 30,
  THROW_SPEED_MAX_MPH: 48,
  /**
   * Gather-and-release once the ball is secured, seconds.
   *
   * v1 spends `cpuThrowDelayMs` 1192ms here on top of `cpuReactionMs` 835ms —
   * 2027ms of a fielder standing perfectly still, 48% of the batter's entire
   * 4200ms leg. This is a kid catching a ball, finding the bag and letting go.
   */
  RELEASE_SEC: 0.45,
  /**
   * Read-and-go, seconds, from the `fielding` stat.
   *
   * Published simple visual reaction time in 8-10 year olds is roughly 280-350ms;
   * a fielder must also decide where the ball is going, so the band starts above
   * it. Compare v1's 835ms (main) / 1093ms (kid), which `defense.cpuReaction`
   * holds at `awaiting-measurement` with an explicit warning that its 1050ms
   * partial reading "cannot separate a DECISION DELAY from an ACCELERATION
   * RAMP". v2 models the ramp, so the two are no longer confounded here.
   */
  /**
   * The speed a fielder already has when the ball is struck, as a FRACTION of
   * his own top speed.
   *
   * ★ EVERY FIELDER STARTED EVERY PLAY FROM A DEAD STOP, and that is a modelling
   * gap rather than a tuning choice. `sprintAccelFtS2` is DERIVED from
   * `pace.homeToFirst` — a BATTER's leg, out of a batting stance, having just
   * swung — and `makeFielder` then applied that same standing-start ramp to a
   * kid in a ready crouch who has taken a split-step as the pitch is delivered.
   * Those are different starting conditions for the same athlete.
   *
   * What it cost is measured: against the median 51mph grounder an infielder has
   * 1.20s before the ball reaches his depth, 0.39s of it goes to the read, and
   * 0.81s of a 1.736s ramp from zero covers 3.5ft. Plus a 3ft reach that is
   * 6.5ft of range against an 18ft half-gap — 36% of it — which is why ground
   * balls were 81.4% hits.
   *
   * ★ IT IS AN INITIAL STATE, NOT A DIFFERENT ACCELERATION, and the distinction
   * is enforced. `purity.lint.test.js` asserts that `makeFielder` and
   * `makeRunner` agree on `accelFtS2` over all 30 kids and stats 1-10 — the
   * "exactly one kid speed" rule, which exists because v1's `FIELDER_SPEED` sat
   * at 2.48x runner speed through five runner slowdowns. Giving fielders a
   * quicker ramp is precisely that drift. Same athlete, same acceleration,
   * different starting condition.
   *
   * ★ AND A FRACTION, NEVER AN ABSOLUTE ft/s, which the first draft got wrong.
   * A fixed 4 ft/s head start is a fifth of a fast kid's top speed and a third
   * of a slow one's, so it silently favours slow fielders — and it showed up
   * immediately in the chaser election, whose speed-dependence spread grew from
   * 7.4pp to 12.1pp. A split-step is a proportional thing: the faster athlete
   * gets more out of it. Same reasoning as `CUT_AHEAD_FRAC` being dimensionless
   * rather than a duration, and as `pace.swingWindows` insisting a swing window
   * is a fraction of the flight and never milliseconds.
   */
  FIRST_STEP_FRAC: 0.22,
  REACTION_MIN_SEC: 0.3,
  REACTION_MAX_SEC: 0.5,
  /** Chance of dropping a routine fly at glove 5, before the stat adjustment. */
  DROP_BASE: 0.14,
  /** How much each point of `fielding` buys. v1's `ERRORS.PER_GLOVE`. */
  DROP_PER_GLOVE: 0.02,
  /** A grounder is easier to handle than a fly. v1's `ERRORS.BOBBLE_FACTOR`. */
  BOBBLE_FACTOR: 0.5,
  /** A muffed ball freezes the kid this long, seconds. */
  FUMBLE_SEC: 0.65,
  /**
   * Chaser election: how far ahead the ball's path is sampled, seconds, and how
   * many samples. v1's `LIVE.CHASE.HORIZON_MS` / `SAMPLES`.
   */
  CHASE_HORIZON_SEC: 8,
  CHASE_SAMPLES: 24,
  /**
   * How finely the play reducer samples the ball's path, seconds.
   *
   * ★ THE ELECTION AIMS AT A SAMPLE, so the grid is the resolution of the aim
   * point — and `cutOff` returns the FIRST sample a fielder can beat the ball
   * to, which a coarse grid pushes late. `CHASE_SAMPLES` 24 over an 8s horizon
   * is one point every third of a second, or seven feet of a rolling ball: a
   * shortstop was told to meet a grounder seven feet deeper than he needed to,
   * every time, which is seven feet added to the throw AND to the play.
   */
  CHASE_STEP_SEC: 0.05,
  /**
   * The cut-ahead gate: how much sooner a challenger must reach the ball before
   * it is taken off the fielder whose zone it settles in.
   *
   * ★ A RATIO RATHER THAN A DURATION — AND MEASURING THAT DECISION CORRECTED THE
   * REASON FOR IT. v1's `LIVE.CHASE.CUT_AHEAD_MS` is a fixed 400ms compared
   * against BALL-PATH times, and `defense.chaserElection` measured the zone
   * owner being overridden 27.7% of the time at 106px/s against 32.4% at
   * 42.8px/s, concluding the constant "cannot be speed-neutral by construction".
   * The obvious inference — express it as a fraction and the drift goes away —
   * is WRONG, and this file's first draft asserted it.
   *
   * Measured over 215 launches at three uniform defence speeds (0.5x, 1x, 2x),
   * running the two gate forms on identical inputs: the ratio drifts 7.4pp and a
   * fixed 0.40s gate drifts 7.4pp. They are the same. The override rate moves
   * because a speed change alters WHICH FIELDERS CAN INTERCEPT AT ALL, which no
   * gate form touches.
   *
   * So this stays a ratio for a smaller and honest reason: it is dimensionless,
   * so it cannot silently become a different rule when the times it compares
   * change scale, and there is no unit for a future retune to leave stale. It is
   * a correctness-of-form change, not a measured improvement, and
   * `sim.chaserElectionGate` records the measurement rather than the hope.
   */
  CUT_AHEAD_FRAC: 0.15,
  /**
   * Leash: how near a fielder's POST the ball must settle for them to be a
   * candidate at all, ft. v1's `LIVE.CHASE.LEASH` converted directly — the
   * infield geometry is the one part of v1's field that was already real (a 60ft
   * basepath), so 90/170/250px are 30/57/84ft with no reinterpretation.
   *
   * Without it, ranking a grounder on "who gets there first" hands nearly every
   * one to the pitcher, who starts closest to the ball's early path at every
   * spray angle.
   */
  LEASH_FT: { P: 30, C: 30, '1B': 57, '3B': 57, '2B': 84, SS: 84, LF: 1e4, CF: 1e4, RF: 1e4 },
  /** A chaser already this close to the ball keeps it. v1's `KEEP_RADIUS`. */
  KEEP_RADIUS_FT: 20,
  /** Handovers cannot come faster than this, seconds. A human-perception beat. */
  SWITCH_COOLDOWN_SEC: 0.5,
  /** A challenger must beat the incumbent by this fraction. Same form and same
   *  reasoning as `CUT_AHEAD_FRAC`, including its limits. */
  SWITCH_MARGIN_FRAC: 0.12,
  /** Slack on a cut-off: a fielder arriving this much late still cuts it off. */
  CUTOFF_GRACE_SEC: 0.12,
} as const;

/**
 * The play itself — the handful of numbers that are about a PLAY rather than
 * about a ball, a kid or an arm.
 *
 * ★ TWO OF v1's ARE DELIBERATELY ABSENT, and their absence is the finding.
 *
 * `RUN2.TAG_RADIUS` is 26px = **8.7 ft** at v1's own scale: a fielder tagging a
 * runner from nine feet away. There is no tag radius here because a tag is a
 * glove touching a runner, which is `reachFt()` — the same three feet the catch
 * uses, from the same arm. One quantity, one place, exactly as `athletes.ts`
 * exists to enforce.
 *
 * `RUN2.SAFE_RADIUS` (14px, "a runner within this of a bag counts as standing
 * ON it") does not exist either, and this one is not even a re-derivation: v2's
 * runners are LEG-parameterised, so `isSettled(r)` — `to === from` — *is*
 * standing on the bag. v1 needs a radius because its runners are positions on a
 * field and it has to ask geometry a question the state already answers.
 */
export const PLAY = {
  OUTFIELD_DECISION_SEC: 1.8,
  /** A continuous drag can miss a stationary loose ball this long before auto chase resumes. */
  DRAG_REST_SEC: 3,
  /**
   * Hard cap on a play, seconds.
   *
   * v1's `LIVE.MAX_PLAY_MS` is 21862 and its comment says "NOT measured --
   * scaled with RUNNER_SPEED". Ours is a real bound: the longest legitimate
   * sequence is a ball to the deepest fence (~212ft), a chase, a relay in, and
   * a runner going first to home (180ft from a standing start, ~11s at the
   * slowest stat) — and, the World 1 sweep showed, a SLOW runner ahead of a
   * FAST one, so the defence takes its outs in sequence: the tag at the plate
   * waits for the slow kid, then the ball goes back to third for the fast one.
   * That is 18s with nothing wrong in it. Twenty-five clears it with the
   * quarter of headroom the test demands, and — the part v1 never had —
   * `play.test.ts` asserts NO LEGITIMATE PLAY EVER REACHES IT. A cap that fires
   * is a soft-lock that was caught, not a rule. `sim.playClock`.
   */
  MAX_PLAY_SEC: 25,
  /**
   * The infinite-relay guard. v1's `LIVE.RELAY.MAX_LEGS`: outfielder -> cutoff
   * -> pitcher, then stop.
   */
  RELAY_MAX_LEGS: 2,
  /**
   * How much a throw must beat a runner by to be worth making, seconds.
   *
   * v1's `bestBeatableBase` uses a bare `throwMs < runnerMs` and then vetoes the
   * throw entirely when nothing is beatable. The margin is here because the
   * runner's remaining time is computed from their CURRENT speed and a fielder
   * cannot know it exactly; throwing on a coin-flip is how a defence gives away
   * bases on overthrows it did not need to attempt.
   */
  THROW_MARGIN_SEC: 0.1,
  /**
   * ★ THERE IS NO GREED DISTANCE, AND THAT IS THE POINT.
   *
   * v1 sends a CPU runner when the ball is more than `CPU_RUNNER_GREED_DIST`
   * (180px = 60.1ft, one basepath) from the next bag — a DISTANCE standing in
   * for a RACE. A distance cannot see that the kid holding the ball is 190ft
   * away with an arm that reaches 97, so a ball in the gap reads the same as a
   * ball in the shortstop's glove once both are "far from second".
   *
   * `play.ts`'s `worthTaking` asks the question instead, through the same
   * `throwFlightSec` the defence uses to decide whether to throw at all — so the
   * two sides of the race are measured the same way. It is what makes a gap ball
   * a DOUBLE rather than a single: the outfielder has the ball and still cannot
   * do anything with it.
   */
  /**
   * Nobody has picked the ball up in this long? Everyone goes. v1's
   * `LIVE.CPU_RUNNER_PATIENCE_MS` (2981ms), which was itself scaled rather than
   * measured; kept at three seconds because it reads as "kids notice".
   */
  RUNNER_PATIENCE_SEC: 3,
} as const;

/**
 * The plate appearance.
 *
 * ★ THE STRIKE ZONE IS THE THIRD v1 CONSTANT WITH NO UNITS, and it is the
 * purest case of the three. `LIVE.CATCH_RADIUS` was 34 PIXELS, which converts to
 * a wrong number of feet (11.36). `RUN2.TAG_RADIUS` was 26 px, likewise (8.7ft).
 * v1's `PLATE_ZONE` is `{ W: 96, H: 100 }` in "plate coords" — a space
 * `art/plateView.ts` maps to the screen at about 1.8x and which **nothing
 * relates to the field at all**. It is not a wrong size. It has no size. v1
 * never needed the zone to be a place, only a rectangle to test a rolled
 * crossing point against, so the question never came up.
 *
 * Here the ball's crossing is a FACT ABOUT ITS TRAJECTORY — `flyToPlate`
 * integrates it — so the zone has to be somewhere real.
 */
export const ATBAT = {
  /**
   * Half-width of the strike zone at the plate, ft.
   *
   * DERIVED, not chosen. `Official Baseball Rules` 2.02 and Little League
   * Rulebook 1.05 both specify a 17-inch plate, and the strike is defined over
   * "any part of home plate" — so the BALL'S CENTRE may sit a ball-radius
   * outside each edge and still be a strike. Half-width is therefore
   * `8.5in + r_ball`, which `zoneHalfWidthFt()` computes rather than restating.
   */
  PLATE_HALF_WIDTH_IN: 8.5,
  /**
   * Zone floor and ceiling as FRACTIONS of the batter's height — the rulebook
   * definition ("the hollow beneath the kneecap" to "the midpoint between the
   * top of the shoulders and the top of the uniform pants"), which is why they
   * are fractions rather than feet: the zone belongs to the kid, not the park.
   *
   * On the 4.0ft reference kid these are 1.12ft and 2.48ft. Anthropometric
   * knee height runs about 0.28 of stature and the sternum notch about 0.62,
   * and those are the two numbers.
   */
  ZONE_BOTTOM_FRAC: 0.28,
  ZONE_TOP_FRAC: 0.62,
  /**
   * ★ HOW BADLY A BATTER MISJUDGES A PITCH — and it is ONE quantity, which is
   * the whole design.
   *
   * The obvious build gives the batter a chase rate and a timing sigma, tuned
   * separately. But a real batter does not have two faculties; he has one, and
   * it is "where and when is that ball going to be". Give him a single
   * judgement error and both behaviours fall out: he swings when he BELIEVES
   * the pitch is a strike (so chases and takes are consequences, not
   * constants), and the same error in time becomes `SwingSpec.timingErrorSec`
   * (so whiffs and weak contact come out of `contact.ts`'s existing window).
   *
   * A better `contact` kid then chases less AND times better, from one number,
   * without either being asserted anywhere.
   *
   * The spatial band is in FEET at the plate: a stat-1 kid's read is off by
   * about eight inches, a stat-10 kid's by two.
   */
  JUDGE_FT_WORST: 0.68,
  JUDGE_FT_BEST: 0.17,
  /**
   * The temporal half of the same error, as a FRACTION of the pitch's flight.
   *
   * ★ A FRACTION, NEVER MILLISECONDS. `pace.swingWindows` records what absolute
   * windows cost: v1's 380ms CONTACT band sat over a 270ms flight, so "a tap at
   * the instant of release still connects, and timing stops being a skill".
   * `BAT.CONTACT_WINDOW_FRAC` is a fraction for that reason, and a batter noise
   * measured in ms would reintroduce the same failure from the other side —
   * scale-free error against a scale-free window is the only combination that
   * cannot drift apart when the pitch corridor is re-measured.
   */
  JUDGE_FRAC_WORST: 0.2,
  JUDGE_FRAC_BEST: 0.09,
  /**
   * ★ THESE TWO ARE SIZED AGAINST `BAT.CONTACT_WINDOW_FRAC` (0.24), NOT PICKED
   * IN ISOLATION, and the first draft got that wrong in a way worth keeping.
   *
   * At 0.115/0.035 a miss needed 2.5 sigma of timing error, and `Rng.bell` has
   * BOUNDED SUPPORT (±3, by construction — see rng.ts). Measured over 4,000
   * pitches: **zero swinging strikes, at every contact stat**. Not rare — none.
   * A game in which nobody can swing through a pitch is not a broken tuning, it
   * is a missing mechanic, and a bounded noise makes that failure silent rather
   * than merely unlikely.
   *
   * At 0.20/0.09 a stat-3 kid misses on about 1.4 sigma and a stat-10 kid on
   * 2.7, so whiffing exists and scales with the stat. The RATE is not claimed:
   * nothing measures it, `sim.plateDiscipline` says so, and PR 8 is what will.
   */
  /**
   * With two strikes a batter protects: he offers at anything he reads as this
   * close to the zone rather than taking a call. Feet, outside the zone edge.
   *
   * ★ THIS IS WHAT BALANCES STRIKEOUTS AGAINST FOULS, and leaving it out is not
   * neutral — a batter who only ever swings at what he reads as a strike takes
   * a third strike every time his read is wrong, which turns a bad-contact kid
   * into a strikeout machine rather than a foul-ball machine. Real hitters,
   * including six-year-olds, flail with two strikes.
   */
  TWO_STRIKE_PROTECT_FT: 0.35,
  /**
   * How far a pitcher misses his spot, ft at the plate, from the `pitching`
   * stat. v1's equivalent (`PITCH_SCATTER`) is px and mixes in meter-timing
   * error from a human; there is no human here, so this is execution alone.
   */
  PITCH_SCATTER_FT_WORST: 0.75,
  PITCH_SCATTER_FT_BEST: 0.2,
  /**
   * How far under the ball the bat passes, ft, as a fraction of the judgement
   * error. The batter is aiming at where he thinks the ball is; the vertical
   * component of being wrong is the undercut `contact.ts` turns into a launch
   * angle. Positive undercut lifts, so a batter who reads the pitch LOW
   * (judged below actual) swings under it.
   */
  UNDERCUT_FROM_JUDGE: 0.3,
  /**
   * The two rings the 3x3 spot grid sits on, as fractions of the zone's half
   * extents: one INSIDE the zone (working the corner) and one just OUTSIDE it
   * (the waste pitch, thrown when ahead).
   *
   * ★ DISCRETE ON PURPOSE, and it is what makes the pitch affordable. A pitcher
   * aims at a SPOT, so the release solve is a property of (kind, arm, spot) — a
   * small finite set that is solved once and reused. A continuously-random aim
   * would have to re-solve every pitch at 13.6ms a time. See `releaseAtSpot`.
   */
  SPOT_RING_IN: 0.62,
  SPOT_RING_EDGE: 1.35,
  /** Strikes to a strikeout, balls to a walk. The rulebook, and a test. */
  STRIKES_PER_K: 3,
  BALLS_PER_WALK: 4,
} as const;

/**
 * Pitcher stamina — a held feature (`features.stamina`, off by default).
 *
 * ★ THIS IS v1's SHAPE RESTATED, NOT A MEASUREMENT. `src/config.ts`'s `FATIGUE`
 * block was tuned by feel for the pixel game and never measured against
 * anything; these four numbers are the same four, carried over so the v2 port
 * plays the way v1's did and a playtest compares one thing. Stamina is a
 * fraction of a full tank (unitless), the drains are fractions per pitch, and
 * `MAX_STAT_LOSS` is in pitching-stat points — so this is the one block here
 * that is neither feet nor seconds, and `sim.stamina` says why it is allowed:
 * nothing in it is a physical quantity, and the record names the playtest that
 * would settle whether the shape is right at all.
 *
 * ★ THE SAGGED STAT IS ROUNDED TO AN INTEGER BEFORE IT REACHES A CACHE.
 * `releaseAtSpot` memoises on `kind|pitchingStat|spot` (13.6ms per miss) and
 * `fastballFlightSec` on the stat alone; a fractional stat would miss every
 * key and re-solve every pitch. `stamina.ts` owns that rounding.
 *
 * There is no bullpen: v2 has no relief UI and no CPU relief rule, so a tired
 * pitcher stays tired. Recorded in `sim.stamina`.
 */
export const STAMINA = {
  /** Fraction of the tank one ordinary pitch costs (~33 pitches to empty). */
  DRAIN_PER_PITCH: 0.03,
  /** Fraction a special pitch (`pitch.ts` `SPECIAL_PITCHES`) costs — triple, as in v1. */
  DRAIN_SPECIAL: 0.09,
  /** Below this the sweat pip shows and the stat starts to sag. */
  TIRED_AT: 0.45,
  /** Pitching-stat points lost at an empty tank, floored at stat 1. */
  MAX_STAT_LOSS: 4,
} as const;

/**
 * The juice meter — a held feature (`features.juice`, off by default).
 *
 * ★ v1's SHAPE RESTATED, NOT A MEASUREMENT, like `STAMINA` above. `src/config.ts`'s
 * `JUICE` block was tuned by feel; the meter is unitless (0..MAX), the gains
 * and costs are meter points, and the three multipliers are the only physical
 * quantities here — each applied at one site so the roster's own numbers stay
 * the base: a power swing is the kid's OWN bat speed times `POWER_BAT_MULT`,
 * turbo legs are his OWN top speed times `TURBO_SPEED_MULT`, and the glove
 * bonus is added to the one `reachFt()` every fielder shares. `sim.juice` says
 * what would settle any of it.
 *
 * ★ A POWER SWING IS HARDER TO TIME, ON PURPOSE. v1 handed the power swing a
 * band upgrade and a quality bonus — a swing that is better in every way, which
 * is a cheat code rather than a choice. Here the bat is faster AND the contact
 * window is `POWER_WINDOW_MULT` of the normal one, because swinging harder is
 * harder to time; `juice.test.ts` measures both halves in a sweep. So a
 * six-year-old who spends it and whiffs was not robbed — he swung for the
 * fences.
 *
 * ★ `rallyCap` IS NOT PORTED. It widened the swing window for a whole half,
 * on top of the plate's own window — a second window-widening in a model whose
 * one window is a fraction of the flight by construction (`pace.swingWindows`).
 * Two knobs on one tolerance is how v1's 380ms band ended up wider than a
 * 270ms flight. Recorded in `sim.juice`.
 *
 * ★ THE CPU SPENDS WHEN IT IS BEHIND. `CPU_EAGERNESS` is the per-windup chance
 * it spends an affordable kind, keyed on the score: v1's 0.6 / 0.3 / 0.12. The
 * roll is drawn from a per-plate-appearance `fork('juice')` that nothing else
 * reads, so with the flag off the fork is never drawn and the goldens hold.
 * The special pitches (`features.specialPitches`) ride the same meter and
 * the same roll — `juice.ts` `cpuPickSpecialPitch` — and are only ever a
 * fielding-side spend; their physics live in `pitch.ts`, not here.
 */
export const JUICE = {
  /** The meter's ceiling, meter points. */
  MAX: 100,
  /** What each play charges the side that made it. */
  GAINS: {
    hit: 10,
    /** Charged INSTEAD of `hit` when the batter came all the way round. */
    homer: 30,
    run: 12,
    kThrown: 18,
    flyCaught: 10,
    steal: 20,
  },
  /** What each spend costs. Armed for the rest of the plate appearance. */
  COSTS: {
    /** The batting side: a faster bat with a narrower window (this PA's swings). */
    powerSwing: 55,
    /** The batting side: every runner's top speed up, on this PA's ball in play. */
    turboLegs: 40,
    /** The fielding side: longer reach and no drops, on this PA's ball in play. */
    goldenGlove: 40,
    /**
     * The fielding side's three special pitches (`features.specialPitches`,
     * `pitch.ts` `SPECIAL_PITCHES`), bought on the windup for THIS pitch: v1's
     * crazyPitch 55 / fireball 60 / freezeball 60, the ace's discount left
     * behind with the other ability hooks. A special is a spend so the meter
     * is the one thing that gates it — the sim downgrades an unaffordable one
     * to a fastball before the throw (`game.ts`), and the `spend` event names
     * the kind the way it names a glove.
     */
    crazy: 55,
    fireball: 60,
    freezeball: 60,
  },
  /** Bat speed multiplier on a power swing. */
  POWER_BAT_MULT: 1.15,
  /** Contact and perfect window multiplier on a power swing — under 1: harder to time. */
  POWER_WINDOW_MULT: 0.8,
  /** Runner top-speed multiplier under turbo legs. */
  TURBO_SPEED_MULT: 1.35,
  /** Feet added to every fielder's reach under a golden glove. */
  GLOVE_REACH_BONUS_FT: 1.0,
  /** Per-windup chance a CPU side spends an affordable kind, by score. */
  CPU_EAGERNESS: {
    trailing: 0.6,
    level: 0.3,
    leading: 0.12,
  },
} as const;

/**
 * The story behaviours (`GameSpec.stories`, `sim/quirks.ts`): what the cast
 * sheet says a kid does, as the handful of numbers the physical model does not
 * already hold.
 *
 * ★ NONE OF THESE IS MEASURED, AND ONLY TWO ARE SOURCED. `CLUTCH_POWER` is the
 * sheet's 0.95 on the 1-10 scale and `WOBBLER_WORKS` is its 40%. The rest are
 * first guesses for the maintainer to correct; the Archetypes document the
 * sheet cites for them has never been in this repo. They are deliberately NOT
 * read from `config.QUIRKS`: v1's values were sized against a pixel plate and
 * a banded swing, and several of them (a travel-time multiplier, a ball
 * chance) describe outcomes this model derives instead of stating.
 */
export const STORY = {
  /** Kwame's and Dev's execution error, as a multiple of their own arm's. The crazy ball is 2.0. */
  SCATTER_MULT: { wild_arm: 2.0, wobble: 1.5 },
  /** The fraction of the standard strike zone Winnie presents, each way. */
  SMALL_ZONE: 0.6,
  /** A Clutch kid's power stat in her moment (the sheet's 0.95). */
  CLUTCH_POWER: 9.5,
  /** How often Musa's one pitch works (the sheet's 40%). */
  WOBBLER_WORKS: 0.4,
  /**
   * Roz's release speed, as a multiple of each kind's own. The fireball is
   * 1.25 on a fastball, for scale.
   */
  VELOCITY_SPEED_MULT: 1.12,
  /**
   * Mars's perfectly timed ball. The exit speed is the slowest round number
   * that clears every venue's fence at this angle across the whole spray it
   * may take (swept: 100 leaves one park standing, 110 none); `quirks.test.ts`
   * asserts the clearing, not the number.
   */
  MOONSHOT: { EXIT_FTS: 112, ANGLE_DEG: 30, SPIN_RPM: 1800, SPRAY_MAX_DEG: 35, WINDOW_FRAC: 0.012 },
  /**
   * Josie's foul-backs: how square contact must be before it stops being a
   * candidate tick, and how often a candidate is one. Everyone else's pair is
   * `contact.ts`'s 0.18 and 0.45.
   */
  FOUL_BACK: { BELOW: 0.45, CHANCE: 0.6 },
  /** Hattie's one spot: a flare that comes down about ninety feet out, just right of second. */
  SAME_SPOT: { EXIT_FTS: 62, ANGLE_DEG: 22, SPRAY_DEG: 40, SPIN_RPM: 1200 },
  /**
   * How far inside the zone's edge a taken ball must cross to hit Sam, ft. He
   * crowds the plate: a ball this far in has nowhere else to go.
   */
  LEAN_IN_FT: 0.6,
  /** What siblings drafted onto the same nine each gain, at every stat (capped at 10). */
  SIBLING_BONUS: 1,
  /** Feet added to Sonny's reach: the golden glove's bonus, worn all game. */
  BRICK_HOUSE_REACH_FT: 1.0,
  /**
   * Rudy's and Amir's arm in the field, on the 1-10 scale. The top of the
   * scale and not past it: `throwSpeedFts` is anchored on a published band,
   * and an arm stronger than its ceiling would be a number with no source.
   */
  CANNON_ARM: 10,
  /** How often a throw of Roya's goes to a bag nobody chose. */
  WRONG_BASE: 0.35,
  /** Yaz, eyes closed: the contact stat she reads the ball with, and the power she hits it with. */
  BLIND: { CONTACT: 3, POWER: 10 },
  /** The fraction of a pitch's flight a person batting as Yaz gets to watch. */
  BLIND_SEEN_FRAC: 0.5,
} as const;

/**
 * The game above the plate appearance.
 *
 * Everything here is a RULE rather than a measurement, which is why the block is
 * four lines. `systems/gameflow.ts` owns the between-halves decisions and
 * `systems/inning.ts` owns the count — v2 does not restate either.
 */
export const GAME = {
  /** Half-innings per side. v1's `INNINGS` is 2 for the vertical slice. */
  REGULATION_INNINGS: 6,
  /** Bonus innings allowed on a tie before it stands. v1's `MAX_EXTRA_INNINGS`. */
  MAX_EXTRA_INNINGS: 1,
  /**
   * A safety net on the plate appearance, not a rule: no real at-bat lasts this
   * long, and a game that hits it has a bug in the count. Same discipline as
   * `PLAY.MAX_PLAY_SEC` — a cap that fires is a soft-lock that was caught, and
   * a test asserts no legitimate plate appearance reaches it.
   */
  MAX_PITCHES_PER_PA: 40,
} as const;

/**
 * Integration rates.
 *
 * ★ 240 Hz IS NOT AN ACCURACY CHOICE, and measuring it is what showed that.
 * `docs/OVERVIEW.md` promised "integrated RK4 at 240Hz" before any integrator
 * existed, and a number a document asserts is exactly what `render.rigHeight`
 * is about — the bone table said 4.0 ft and summed to 3.400 because nothing
 * computed the sum. So `flight.test.ts` computed this one, and the answer was
 * not the expected one: RK4 here is fourth-order (measured error ratios 16.20
 * and 16.13 per halving, against a textbook 2^4 = 16), and **accuracy is
 * saturated by 60 Hz** — a 60 Hz flight lands within 3e-9 ft of a 15360 Hz one,
 * and 240 Hz within 6e-12 ft. Nothing in this game can see 3e-9 ft.
 *
 * What 240 is actually for:
 *   1. PHASE. 240 = 4x60 = 2x120, so at both common refresh rates the
 *      accumulator remainder is exactly zero and the renderer's interpolation
 *      alpha (see `sampleAt`) is exact rather than nearly so.
 *   2. COLLISION SAMPLING. Guards are evaluated once per step, so the step size
 *      bounds how briefly a condition can hold and still be noticed — a ball
 *      passing a fielder's glove, say. Bisection makes the crossing EXACT once
 *      detected; it cannot detect one that opens and closes inside a step.
 *
 * The first draft of this comment claimed the convergence test derived the rate
 * from accuracy. It does not, and saying so would have been the design doc's
 * mistake made twice.
 *
 * STEP SIZE IS NOT THE COLLISION TOOL. A 130 ft/s liner covers 0.54 ft per
 * 240 Hz step — 2.2 ball diameters — and fixing that by raising the rate needs
 * >1000 Hz and is still only approximate. `stepFlight` BISECTS to the crossing
 * instead, which is exact to tolerance at any rate and costs nothing on the
 * ~99% of steps that contain no event.
 */
export const INTEGRATOR = {
  /** Hz. Ball flight. */
  FLIGHT_HZ: 240,
  /** Bisection tolerance on an event crossing, in seconds. */
  EVENT_TOL_SEC: 1e-7,
  /** Bisection iteration cap — a guard, not the accuracy knob. */
  EVENT_MAX_ITERS: 60,
} as const;
