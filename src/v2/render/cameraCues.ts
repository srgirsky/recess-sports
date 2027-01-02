// ---------------------------------------------------------------------------
// Camera POLICY. PURE — no three.js import, so it is unit-testable without a
// renderer. `CameraDirector` is the thin thing that applies a cue.
//
// This is the direct heir of v1's discipline of keeping `art/projection.ts`
// pure and render-side, and it buys something v1 could never have: because a
// cue is just numbers, `cameraCues.test.ts` can project the four bases through
// a preset's matrix and assert the RESULT — which is how two measurement
// records that v1 recorded as permanent `known-drift` get closed:
//
//   * `geometry.projectionType` — BB2001's field is true perspective, v1's was
//     affine. A PerspectiveCamera simply is one.
//   * `geometry.fieldScale` — BB's basepath spans 41-42% of frame height; v1
//     was stuck at 34.0% because four constraints pinned its zoom. A real
//     camera has a free parameter (distance) that an affine dolly does not.
//
// And v1's measured `FOUL_SLOPE` (1.197-1.241) turns out to be a property of
// THIS file, not of the field: the foul lines are 45° in world space, and the
// slope is what the camera must project them to.
// ---------------------------------------------------------------------------

/**
 * The game camera's far plane, in feet.
 *
 * ★ IT MUST REACH THE SKY DOME FROM EVERY RIG. The dome is a sphere of
 * `Sky.SKY_RADIUS_FT` about the origin, and a far plane equal to that radius
 * (as it was) clips the dome's far side for any eye not at the origin — from
 * the FIELD rig's elevation the horizon behind CF is over 980 ft away, and
 * what showed through the clip was the WebGL clear colour: a flat black wedge
 * on the sky, found by the presentation smoke's fielded beat (2026-09-01),
 * and probably the other half of re-audit #7's "giant unlit black triangle"
 * that #148 attributed to a roof cap. The fog already saturates to the
 * horizon colour at the old value, so nothing beyond it can read differently
 * from the dome. `cameraCues.test.ts` holds this above the radius plus the
 * farthest rig's reach, and pins GameView to citing it.
 */
export const CAMERA_FAR_FT = 1600;

export type CameraPreset = 'PITCH' | 'BATTING' | 'PITCH_HERO' | 'PLAY' | 'FIELD' | 'DEEP' | 'BANG' | 'HOMER';

/**
 * ★ THE FINDING THAT SPLITS `FIELD` FROM `PLAY`.
 *
 * BB2001's field framing and BB2001's character size are JOINTLY UNSATISFIABLE
 * at real scale, and going to real units is what exposed it:
 *
 *   `geometry.fieldScale`  basepath = 41.4% of frame height   (measured, n=3)
 *   `art.characterScale`   a fielder = 8-9% of frame height   (measured)
 *   => BB's kid is 0.205 basepaths tall.
 *   A real 4ft kid on a real 60ft basepath is 0.045-0.059 basepaths tall.
 *
 * BB's characters are ~3.5x larger relative to their field than real
 * proportions permit. Matching both records at once would need a FOURTEEN FOOT
 * kid — taller than the outfield wall they are supposed to catch balls at.
 * BB could do it because its field was a painted backdrop with no physics
 * behind it; we cannot, because the ball obeys real gravity over real
 * distances and that is the whole balance fix.
 *
 * So the two records are honoured in different places:
 *   FIELD  conforms to `geometry.fieldScale` and is the ESTABLISHING shot —
 *          half-inning starts, replays, the wide reset. It is also what
 *          `cameraCues.test.ts` asserts against, since it is the framing the
 *          measurements describe.
 *   PLAY   is the camera the game actually spends its time in. It ignores the
 *          field-scale record deliberately and gets its character presence
 *          from CAMERA DISTANCE instead of from oversized kids — which is what
 *          a modern 3D sports game does, and what a fixed-camera 2D game of
 *          2001 could not.
 *
 * See `render.characterPresence` in scripts/measures.json.
 */
export const CHARACTER_PRESENCE = {
  bbKidPerBasepath: 0.205,
  realKidPerBasepath: 0.052,
  /** What it would take to match BB at real scale. Recorded to be refused. */
  requiredKidHeightFt: 14.0,
} as const;

export interface CameraRig {
  /** Eye position, ft. */
  eye: [number, number, number];
  /** Look-at target, ft. */
  target: [number, number, number];
  /** Vertical field of view, degrees. */
  fov: number;
}

/**
 * The preset rigs.
 *
 * PITCH is the behind-the-catcher view for the mound and spectators — the TV angle,
 * and v1's `BattingView` rig without the hand-placed backdrop. FIELD is the
 * play camera. Note FIELD sits BEHIND home (negative z) looking out, which is
 * the classic looking-across-the-yard framing.
 */
export const RIGS: Record<CameraPreset, CameraRig> = {
  // ★ RAISED IN PR 13, THE FIRST TIME THIS RIG SAW A REAL SCENE. At eye 4.6ft
  // the camera sat at a standing catcher's own height, eight feet behind him —
  // so he filled the middle of the frame and the pitch, the one thing this view
  // exists to show, was behind his head. The preset's own comment always said
  // "behind-the-catcher view"; it now actually looks OVER him. Found by
  // watching `/v2/?play=1`, which is what that page is for.
  // ★ OFFSET BECAUSE A CENTRED CAMERA CANNOT SEE THE PLATE. The catcher posts
  // 5ft behind home and stands 6.43ft in drawn feet, so from a rig on the
  // z-axis he covers the STRIKE ZONE ENTIRELY — measured by raycasting the
  // camera at seven points across the zone and asking what is hit first: from
  // [0, 8.2, -18] the answer is the catcher at all seven. Height cannot fix it
  // (an eye at 16.5ft is still blocked; raising the eye steepens the ray but he
  // is close and tall), so the sightline has to go around him. 7.5ft is the
  // smallest offset at which all seven clear — 7.0 still loses the low inside
  // corner. `render.pitchFraming`.
  //
  // The +x side is not arbitrary: the batter stands at -2.2, so the far side
  // keeps him out of the sightline too, and `PITCH_HERO` was already offset
  // this way. Nothing in the policy changes — `chooseCamera` focuses PITCH at
  // [0, 2.4, 1] and always did; only where it watches from moved.
  //
  // ★ THE CAMERA PASS `render.pitchFraming` ASKED FOR, AND THE TWO THINGS IT
  // TURNED OUT TO BE. Sweeping 233 occlusion-free eyes × fov × target found the
  // shipped shot was wrong in ways the offset was never going to fix:
  //
  //   * THE TARGET, not the eye, was putting the zone off-centre. The rig
  //     looked 6ft IN FRONT of the plate, so with the eye offset +7.5 the zone
  //     landed at x +0.13 of frame — pushed toward the batter and the catcher,
  //     which is most of why the shot read as crowded. Looking AT the plate
  //     (z 0) centres it exactly, and costs nothing.
  //   * THE ZONE WAS TOO SMALL TO JUDGE. 8.3% of frame height for the one
  //     rectangle a six-year-old has to read. Coming in to 16ft on a longer
  //     lens (34° from 42°) puts it at 12.3%, up 48%.
  //
  // ★ AND CLOSER IS NOT BETTER, which is what the sweep had to be run to learn.
  // The obvious move — get near the plate so the zone is big — makes the
  // CATCHER the subject: at 11ft he spans 52% of frame width against 23% here,
  // and every close candidate was worse-composed than what it replaced. Depth
  // is what keeps him a foreground element, so the zone is bought with FOV
  // rather than with distance. The eye stays offset 7.5 for the reason above
  // it; occlusion is angular and no amount of dolly or lens changes that.
  PITCH: { eye: [7.5, 5, -16], target: [0, 3.2, 0], fov: 34 },
  // The offset TV shot puts the incoming ball behind the batter’s
  // helmet. A player at bat looks down the lane from just above the
  // catcher’s shoulder, with a wider lens to keep the whole zone and bat.
  BATTING: { eye: [1.2, 5.6, -10], target: [0, 2.55, 1], fov: 52 },
  PITCH_HERO: { eye: [3.6, 4.4, -11], target: [0, 2.6, 2], fov: 36 },
  // ★ SOLVED, not chosen. See FIELD_SOLVE below and cameraCues.test.ts.
  // The ESTABLISHING shot: conforms to `geometry.fieldScale`, shows the whole
  // park, used for half-inning starts, wide resets and replays.
  FIELD: { eye: [0, 99.63, -76.74], target: [0, 0, 42], fov: 46 },
  // The camera the game actually lives in — same 40° elevation (so the foul
  // slope never shifts on a cut) at 115ft instead of 155ft. Deliberately does
  // NOT conform to `geometry.fieldScale`: see CHARACTER_PRESENCE above for
  // why that record and the character-size record cannot both be met at real
  // scale, and why the answer is camera distance rather than giant kids.
  PLAY: { eye: [0, 73.92, -36.1], target: [0, 0, 52], fov: 46 },
  // Pulled back to 210ft to hold a deep fly's apex in frame, at 43.98° rather
  // than FIELD's 40° — because the projected foul slope is NOT a function of
  // elevation alone. Perspective strength falls with distance (the projection
  // tends toward orthographic, whose slope here is 1/sin θ), so holding the
  // elevation while pulling back would have shifted the slope 1.233 -> 1.317
  // and the cut would read as the FIELD tilting rather than the camera
  // stepping back. Elevation is re-solved to hold the slope instead.
  DEEP: { eye: [0, 145.83, -109.11], target: [0, 0, 42], fov: 46 },
  BANG: { eye: [0, 6, 0], target: [0, 2, 0], fov: 34 }, // positioned per-play
  HOMER: { eye: [0, 30, -40], target: [0, 20, 120], fov: 50 },
};

/**
 * How the FIELD rig was derived, kept next to the result so it can be re-solved
 * rather than nudged.
 *
 * Two of `scripts/measures.json`'s records constrain it, and they constrain
 * DIFFERENT free parameters, which is what makes the solve well-posed:
 *
 *   `geometry.foulSlope`  (1.197-1.241, status conformed, n=3)
 *        depends on ELEVATION only. Our first guess of ~23° projected the
 *        45° foul lines to a slope of 1.77 — far outside the band. 40° lands
 *        at 1.233.
 *   `geometry.fieldScale` (41.4-42.1% of frame height at the two LOCAL
 *        venues; the 52.3% stadium reading is a per-venue outlier the record
 *        itself says not to chase)
 *        depends on DISTANCE and FOV. 155ft at 46° vertical gives 41.4%.
 *
 * v1 recorded this as a permanent `known-drift` at 34.0%, because its affine
 * projection had a single ZOOM scalar pinned by four simultaneous layout
 * constraints. A perspective camera has independent elevation, distance and
 * FOV, so both records are satisfiable at once — which is the concrete,
 * measurable payoff of the renderer change.
 *
 * Note the metric is aspect-INDEPENDENT: with a fixed vertical FOV the
 * pixels-per-foot at a given depth do not change with aspect, so 41.4% holds
 * on 4:3, 3:2, 16:10 and 16:9 alike. Only how much extra WIDTH is revealed
 * changes — which is why the foul poles fall just outside a 4:3 frame and
 * comfortably inside anything wider.
 */
export const FIELD_SOLVE = {
  elevationDeg: 40,
  distanceFt: 155,
  lookAtZ: 42,
  fovDeg: 46,
  /** What the solve produces, asserted in cameraCues.test.ts. */
  expect: { basepathPctOfFrameHeight: 41.4, foulSlope: 1.233 },
} as const;

export interface CameraCue {
  preset: CameraPreset;
  /** A lens override when the viewport would crop the subject. */
  fov?: number;
  /** Where the camera should be looking, ft. */
  focus: [number, number, number];
  /**
   * How to get there. A CUT is instantaneous with a white flash; a BLEND is a
   * damped move over `ms`.
   */
  transition: 'cut' | { blendMs: number };
}

export interface CameraInput {
  /** Hold the batting view from windup through the pitch and its verdict. */
  humanBats?: boolean;
  phase: 'pitch' | 'contact' | 'live' | 'between';
  /** Ball position, ft. */
  ball?: [number, number, number];
  /** Lead runner position, ft. */
  leadRunner?: [number, number];
  /** The chasing fielder, ft. */
  chaser?: [number, number];
  /** Every live runner, ft — the cast the frame must keep readable. */
  runners?: ReadonlyArray<readonly [number, number]>;
  /** The bags those runners are racing toward, ft. */
  targetBags?: ReadonlyArray<readonly [number, number]>;
  /** Launch angle of the batted ball, degrees. */
  launchDeg?: number;
  /** Projected carry, ft. */
  carryFt?: number;
  /** A play at a base is within this many seconds. */
  bangBangSec?: number;
  homer?: boolean;
  /** A stolen base in progress — the runner's spot and the bag he is taking, (x, z) ft: the steal cam's subject. */
  steal?: { runner: readonly [number, number]; bag: readonly [number, number] };
}

/**
 * Pure pinhole projection through a rig: where a world point lands in NDC
 * when the camera sits at `eye` looking at `focus` with vertical fov `fovDeg`.
 * Null when the point is behind the camera. This is the policy's own eyes —
 * the reason it can promise a cast fits a frame without importing three.
 */
export function ndcThrough(
  eye: readonly [number, number, number],
  focus: readonly [number, number, number],
  fovDeg: number,
  aspect: number,
  p: readonly [number, number, number]
): [number, number] | null {
  const fx = focus[0] - eye[0];
  const fy = focus[1] - eye[1];
  const fz = focus[2] - eye[2];
  const fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
  const f = [fx / fl, fy / fl, fz / fl];
  // right = normalize(f × up), up = right × f — the standard y-up basis.
  let rx = -f[2];
  let rz = f[0];
  const rl = Math.sqrt(rx * rx + rz * rz) || 1;
  rx /= rl;
  rz /= rl;
  const ux = -f[1] * rz;
  const uy = f[0] * rz - f[2] * rx;
  const uz = f[1] * rx;
  const px = p[0] - eye[0];
  const py = p[1] - eye[1];
  const pz = p[2] - eye[2];
  const depth = px * f[0] + py * f[1] + pz * f[2];
  if (depth <= 0.01) return null;
  const cx = px * rx + pz * rz;
  const cy = px * ux + py * uy + pz * uz;
  const halfV = Math.tan((fovDeg * Math.PI) / 360);
  return [cx / (depth * halfV * aspect), cy / (depth * halfV)];
}

/**
 * Would every interest point sit inside the safe rect from this rig? Judged
 * at 4:3 for the field presets. The plate shot also accounts for narrower
 * windows, where the ball starts well to the left of the strike zone.
 */
function fitsRig(
  rig: CameraRig,
  focus: readonly [number, number, number],
  pts: ReadonlyArray<readonly [number, number, number]>
): boolean {
  for (const p of pts) {
    const n = ndcThrough(rig.eye, focus, rig.fov, 4 / 3, p);
    if (!n || Math.abs(n[0]) > SAFE_RECT || Math.abs(n[1]) > SAFE_RECT) return false;
  }
  return true;
}

/**
 * ★ THE HARD CUT. PITCH -> FIELD is instantaneous with a 90ms white flash,
 * never a blend.
 *
 * This is not a stylistic call: it is proven in v1 (`PLATE_VIEW`'s rig
 * show/hide plus `FX.HIT_PAUSE_MS`), it is what Backyard Baseball does, and a
 * blend across that much distance takes ~400ms during which a six-year-old
 * cannot tell where the ball is. Blends are reserved for non-gameplay.
 */
export function chooseCamera(input: CameraInput, prev?: CameraCue, aspect = 4 / 3): CameraCue {
  /**
   * The cast the live frame owes the player: ball, chaser, every runner and
   * the bag each is racing toward — BB2026's high view "keeps ball, chaser,
   * runners and target bags readable at the same time", and the round-2
   * re-audit's failing frame was exactly this list cropped to a dot and an
   * elbow. Kids get a torso height so a fit means their bodies, not their
   * shoelaces.
   */
  const interest = (): Array<[number, number, number]> => {
    const pts: Array<[number, number, number]> = [];
    if (input.ball) pts.push(input.ball);
    if (input.chaser) pts.push([input.chaser[0], 2.5, input.chaser[1]]);
    for (const r of input.runners ?? []) pts.push([r[0], 2.5, r[1]]);
    for (const b of input.targetBags ?? []) pts.push([b[0], 0, b[1]]);
    return pts;
  };

  const focusOf = (): [number, number, number] => {
    if (!input.ball) return [0, 0, 46];
    // Weighted focus: mostly the ball, but pulled toward the lead runner and
    // the chasing fielder so a play at a base stays in frame.
    let [fx, fy, fz] = input.ball;
    fx *= 0.6;
    fy *= 0.6;
    fz *= 0.6;
    if (input.leadRunner) {
      fx += input.leadRunner[0] * 0.25;
      fz += input.leadRunner[1] * 0.25;
    } else {
      fx /= 0.85;
      fz /= 0.85;
    }
    if (input.chaser) {
      fx += input.chaser[0] * 0.15;
      fz += input.chaser[1] * 0.15;
    }
    // With the full cast on the wire, split the look between the ball and the
    // cast's centre — a ball-only focus parks half the race off one edge.
    const pts = interest();
    if ((input.runners?.length ?? 0) > 0 && pts.length > 1) {
      let loX = pts[0][0], hiX = pts[0][0], loZ = pts[0][2], hiZ = pts[0][2];
      for (const p of pts) {
        if (p[0] < loX) loX = p[0];
        if (p[0] > hiX) hiX = p[0];
        if (p[2] < loZ) loZ = p[2];
        if (p[2] > hiZ) hiZ = p[2];
      }
      fx = fx * 0.55 + ((loX + hiX) / 2) * 0.45;
      fz = fz * 0.55 + ((loZ + hiZ) / 2) * 0.45;
    }
    return [fx, fy, fz];
  };

  if (input.homer) {
    return { preset: 'HOMER', focus: input.ball ?? [0, 20, 150], transition: { blendMs: 200 } };
  }

  // ★ THE STEAL CAM. The plate rig cannot see first base, so a runner going
  // was invisible however well the sim raced him (2026-10-29). While a steal
  // is in progress and no play is live, the PLAY rig looks between the runner
  // and his bag — a short blend, so it tracks him — and the plate rig takes
  // back over the moment the next pitch is thrown. The view withholds it
  // during the pitch while the person BATS: his tap needs the ball, not the
  // runner. `cameraCues.test.ts` holds runner and bag inside the safe rect
  // from the break to the bag on both legs.
  if (input.steal && input.phase !== 'live' && input.phase !== 'contact') {
    const [rx, rz] = input.steal.runner;
    const [bx, bz] = input.steal.bag;
    return {
      preset: 'PLAY',
      focus: [(rx + bx) / 2, 2.5, (rz + bz) / 2],
      transition: prev?.preset === 'PLAY' ? { blendMs: 220 } : 'cut',
    };
  }

  if (input.phase === 'pitch' || input.phase === 'between') {
    if (input.humanBats) {
      const { target, fov } = RIGS.BATTING;
      const halfAngle = fov * Math.PI / 360;
      return {
        preset: 'BATTING', focus: [...target],
        fov: aspect < 1 ? Math.atan(Math.tan(halfAngle) / aspect) * 360 / Math.PI : fov,
        transition: prev?.preset === 'BATTING' ? { blendMs: 0 } : 'cut',
      };
    }
    // Keep the offset eye that clears the catcher. As the window narrows
    // from 4:3 to square, aim a little toward the mound (mirrored sim x).
    // Below square, preserve the horizontal span by widening the vertical
    // lens. A resize must land immediately, even in the middle of a pitch.
    const narrow = Math.min(1, Math.max(0, 4 - 3 * aspect));
    const focus: CameraCue['focus'] = [narrow ? -1.15 * narrow : 0, 2.4, 1];
    const same = prev?.preset === 'PITCH' && prev.focus[0] === focus[0];
    const cue: CameraCue = { preset: 'PITCH', focus, transition: same ? { blendMs: 0 } : 'cut' };
    if (aspect < 1) {
      const halfAngle = RIGS.PITCH.fov * Math.PI / 360;
      cue.fov = Math.atan(Math.tan(halfAngle) / aspect) * 360 / Math.PI;
    }
    return cue;
  }

  if (input.bangBangSec !== undefined && input.bangBangSec <= 0.4) {
    return { preset: 'BANG', focus: focusOf(), transition: 'cut' };
  }

  // A deep fly needs the wider rig BEFORE it gets there, or the ball leaves
  // frame at the apex. Decided on the launch, not on where the ball is now.
  const deep = (input.launchDeg ?? 0) > 25 && (input.carryFt ?? 0) > 140;
  let preset: CameraPreset = deep ? 'DEEP' : 'PLAY';

  // ★ THE FIT LADDER. The presets are the dolly stops (115 → 155 → 210 ft),
  // and the policy climbs them until the whole cast sits inside SAFE_RECT —
  // solved through `ndcThrough`, never guessed from a spread constant. A
  // climb also re-centres the look on the cast: a ball-biased focus is right
  // when everything fits close, and exactly what parks half the race off one
  // edge when it does not. The climb deliberately trades against
  // CHARACTER_PRESENCE — a wider rig means smaller kids — so it happens only
  // when the alternative is a runner the player cannot see at all.
  let focus = focusOf();
  if (preset === 'PLAY') {
    const pts = interest();
    if (!fitsRig(RIGS.PLAY, focus, pts)) {
      let loX = pts[0][0], hiX = pts[0][0], loZ = pts[0][2], hiZ = pts[0][2];
      for (const p of pts) {
        if (p[0] < loX) loX = p[0];
        if (p[0] > hiX) hiX = p[0];
        if (p[2] < loZ) loZ = p[2];
        if (p[2] > hiZ) hiZ = p[2];
      }
      focus = [(loX + hiX) / 2, focus[1], (loZ + hiZ) / 2];
      preset = fitsRig(RIGS.FIELD, focus, pts) ? 'FIELD' : 'DEEP';
    }
  }

  return {
    preset,
    focus,
    // Contact is THE cut. Everything after it is a damped move.
    transition: input.phase === 'contact' ? 'cut' : { blendMs: 260 },
  };
}

/**
 * ★ PRESENCE: KIDS GROW WITH THEIR DISTANCE FROM THE LIVE CAMERA.
 *
 * `CHARACTER_PRESENCE` records that BB's kids are ~3.5x their field's real
 * proportion and that real scale plus camera distance was the chosen answer.
 * Measured on 2026-09-29, that answer left the chasing fielder at 3.4% of
 * frame height at the median (2.2% at p10) against BB2001's 8-9%, and a
 * camera dolly could not buy more without losing home plate from frame. The
 * maintainer then approved drawing kids larger in the wide live shots only.
 *
 * Render-only, like `CHARACTER_SCALE`: reach, catch radii and positions stay
 * the sim's. The multiplier rises smoothly with distance until a kid is
 * `targetFrameFrac` of frame height, capped at `maxScale` so no kid is drawn
 * past ~3.2x a real child (it was ~2.5x at the 1.6 cap). The plate, draft and break cameras never use it.
 */
export const PRESENCE = {
  /** Drawn height against the frame at the kid's distance. The live rigs look
   * 40° down, which foreshortens a standing kid to ~0.77 of it, so 0.075 here
   * lands near 6% of the picture. */
  targetFrameFrac: 0.075,
  /** 1.6 from 2026-09-29 to 2026-10-30; the maintainer raised it to 2.0 on
   * 2026-10-30 because the cap was what bound on the far half of the field
   * and a fly to the wall still filmed specks. `render.characterPresence`. */
  maxScale: 2.0,
} as const;

/**
 * Two kids closing on each other (a runner and a baseman on one bag) would
 * merge into one blob at full presence. Below `fullFt` of sim separation the
 * extra scale eases back, and at `noneFt` it is gone: they draw at base scale,
 * as they always had.
 */
export const PRESENCE_CROWD = { noneFt: 2, fullFt: 6 } as const;

/** `m` eased toward 1 by the nearest other participant's distance, ft. */
export function crowdTaper(m: number, nearestFt: number): number {
  const t = Math.min(1, Math.max(0, (nearestFt - PRESENCE_CROWD.noneFt) / (PRESENCE_CROWD.fullFt - PRESENCE_CROWD.noneFt)));
  return 1 + (m - 1) * t * t * (3 - 2 * t);
}

/** Render multiplier for a kid `distanceFt` from a camera of vertical
 * `fovDeg`, whose base drawn height is `drawnHeightFt`. 1 when near. */
export function presenceScale(distanceFt: number, fovDeg: number, drawnHeightFt: number): number {
  const frameFt = 2 * distanceFt * Math.tan((fovDeg * Math.PI) / 360);
  const want = (PRESENCE.targetFrameFrac * frameFt) / Math.max(drawnHeightFt, 1e-6);
  return Math.min(PRESENCE.maxScale, Math.max(1, want));
}

/**
 * The framing constraint a live frame must satisfy: the whole cast inside
 * this fraction of NDC. `chooseCamera`'s fit ladder climbs the preset rigs
 * until it holds — the "solve for a dolly distance instead of guessing" this
 * constant was exported for.
 */
export const SAFE_RECT = 0.85;

/** Critically-damped spring constant for camera moves, rad/s. */
export const CAMERA_OMEGA = 6;

/**
 * Critically-damped step toward a target. Frame-rate independent, and it
 * cannot overshoot — an overshooting camera on a fly ball reads as a stumble.
 */
export function damp(current: number, target: number, vel: number, dt: number, omega = CAMERA_OMEGA): [number, number] {
  const f = 1 + 2 * dt * omega;
  const oo = omega * omega;
  const hoo = dt * oo;
  const hhoo = dt * hoo;
  const det = 1 / (f + hhoo);
  const detX = (current * f + vel * dt + target * hhoo) * det;
  const detV = (vel + (target - current) * hoo) * det;
  return [detX, detV];
}

/**
 * Interactive play needs one view from contact through the throw. Fit the
 * diamond and the original trajectory once in angular space. No moving runner,
 * pickup, throw or close-play cut can take a bag from under a finger. This
 * also works when several sim ticks elapse before the first painted frame.
 * Spectators and replays still get the broadcast camera.
 */
export function controlCamera(
  trace: {
    landing: { x: number; z: number } | null;
    settle: { x: number; z: number };
    apexFt: number;
    samples?: readonly { p: { x: number; z: number } }[];
  },
  secondZ: number,
  aspect: number,
  posts: readonly { home: { x: number; z: number } }[] = []
): CameraCue {
  const landing = trace.landing ?? trace.settle;
  // A fence carom can land near home and rest well inside the corner.
  // Include its widest excursion, plus the outfielders if the ball can
  // reach them. Remote frames omit the samples but still have the posts.
  let widest = trace.settle;
  let farZ = Math.max(secondZ, landing.z, trace.settle.z);
  for (const { p } of trace.samples ?? []) {
    if (Math.abs(p.x) > Math.abs(widest.x)) widest = p;
    farZ = Math.max(farZ, p.z);
  }
  const fit = [landing, trace.settle, widest, { x: secondZ / 2, z: secondZ / 2 }];
  if (farZ > secondZ || Math.abs(widest.x) > secondZ / 2) {
    for (const { home } of posts) {
      fit.push(home);
      farZ = Math.max(farZ, home.z);
    }
  }
  const farX = Math.max(secondZ / 2, Math.abs(landing.x), Math.abs(widest.x));
  const preset = farZ > 145 || trace.apexFt > 45 || farX > 96 ? 'DEEP' : farZ > 105 ? 'FIELD' : 'PLAY';
  const eye = RIGS[preset].eye;
  const angle = (z: number, y: number) => Math.atan2(eye[1] - y, z - eye[2]);
  // Include the fielder's head and tag above the landing point. The apex is
  // near halfway out, while home stays centred at the bottom of the picture.
  const near = angle(0, 0);
  const far = Math.min(angle(farZ, 12), angle(landing.z / 2, trace.apexFt));
  const mid = (near + far) / 2;
  const focus: CameraCue['focus'] = [0, eye[1] - Math.sin(mid) * 100, eye[2] + Math.cos(mid) * 100];
  let tangent = Math.tan((near - far) / 2) / SAFE_RECT;
  for (const { x, z } of fit) {
    const depth = (z - eye[2]) * Math.cos(mid) + eye[1] * Math.sin(mid);
    tangent = Math.max(tangent, Math.abs(x) / (Math.max(1, depth) * aspect * SAFE_RECT));
  }
  return { preset, focus, fov: Math.min(135, Math.atan(tangent) * 360 / Math.PI), transition: 'cut' };
}
