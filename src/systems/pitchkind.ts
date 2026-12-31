// ---------------------------------------------------------------------------
// Pitch types + strike-zone aiming (main mode). PURE.
//
// Everything works in "plate coords": px offsets from the strike-zone center
// (which the scene anchors at HOME.x, HOME.y + PLATE_ZONE.CY). The player (or
// the CPU) picks a pitch KIND and aims at a TARGET; meter timing + pitching
// stat decide how far the ball scatters from that aim; PLATE_ZONE decides
// whether the ACTUAL crossing point is a strike. The break numbers only shape
// the flight (ballCurveAt) and feed deception — aim is always "where it ends
// up", so aiming skill stays readable for kids.
// ---------------------------------------------------------------------------

import { PLATE_ZONE, PITCHES, PITCH_SCATTER, PITCH_FX, PITCH_SPEED, type PitchKind } from '../config';

export type { PitchKind };

/** A point in plate coords: (0,0) = strike-zone center. */
export interface PlateLoc {
  x: number;
  y: number;
}

/** One resolved pitch: what was thrown, where it was aimed, where it crossed. */
export interface PitchPlan {
  kind: PitchKind;
  target: PlateLoc;
  actual: PlateLoc;
  inZone: boolean;
  /** Flight time for this pitch given the half's base travel time (ms). */
  travelMs: number;
}

/**
 * The base rotation. `hasJuice` appends only the classic crazy (legacy shape —
 * the full juice-gated menu is specialPitches). IMPORTANT: the base-4 list is
 * what chooseCpuPitch samples with rng — its length is part of the goldlog
 * fingerprint's rng stream. New specials go in specialPitches, never here.
 */
export function availablePitches(hasJuice: boolean): PitchKind[] {
  const base: PitchKind[] = ['fastball', 'changeup', 'curve', 'screwball'];
  return hasJuice ? [...base, 'crazy'] : base;
}

/** The juice-gated specials, in card-stack display order. */
export function specialPitches(): PitchKind[] {
  return ['crazy', 'fireball', 'freezeball'];
}

/**
 * Visual flight progress u(t): identity for every kind except freezeball,
 * which holds spatially FROZEN for t ∈ [HOLD_START, HOLD_END] and still lands
 * at u(1)=1 — so the visual arrival IS travelMs and the swing-timing math
 * (error = now − pitchStart − travelMs) never changes. Piecewise-linear,
 * monotone non-decreasing, rng-free — shared by all flight renderers AND the
 * net guest, so both devices see the identical freeze.
 */
export function flightProgress(kind: PitchKind, t: number): number {
  if (kind !== 'freezeball') return t;
  const { HOLD_START: a, HOLD_END: b } = PITCH_FX.FREEZE;
  const k = 1 / (1 - (b - a)); // speedup that repays the frozen span
  if (t <= a) return t * k;
  if (t >= b) return Math.min(1, a * k + (t - b) * k);
  return a * k;
}

/**
 * The Backyard arm term: a better pitching stat means a genuinely FASTER
 * flight, not just a tighter one (fatigue's sagged stat makes tired arms
 * lob). Clamped so a content typo can't produce an untimeable pitch.
 */
export function armTravelMult(pitcherStat: number): number {
  const { BASE, PER_STAT, MIN, MAX } = PITCH_SPEED.ARM_MULT;
  return Math.min(MAX, Math.max(MIN, BASE - PER_STAT * pitcherStat));
}

/**
 * Render-only rainbow-arc height (px) for a pitch of this flight time: 0 for
 * fast pitches, growing (capped) for slow ones. Pure math shared by all three
 * flight renderers AND the net guest so both devices draw the identical lob —
 * never used by swing-timing or the sim.
 */
export function lobHeightPx(travelMs: number): number {
  const { FROM_MS, PER_MS, MAX_PX } = PITCH_SPEED.LOB;
  return Math.min(MAX_PX, Math.max(0, (travelMs - FROM_MS) * PER_MS));
}

/** A square on the pitch picker maps to a third of THIS batter’s zone.
 *  Keep the nine touch controls full-size, even for a tiny strike zone. */
export function pitchGridTarget(col: number, row: number, zoneScale = 1): PlateLoc {
  return {
    x: (col - 1) * (PLATE_ZONE.W / 3) * zoneScale,
    y: (row - 1) * (PLATE_ZONE.H / 3) * zoneScale,
  };
}

export function isInZone(p: PlateLoc): boolean {
  return Math.abs(p.x) <= PLATE_ZONE.W / 2 && Math.abs(p.y) <= PLATE_ZONE.H / 2;
}

/** How far (px) a point sits outside the zone edge. 0 when it's a strike. */
export function distOffZone(p: PlateLoc): number {
  const dx = Math.max(0, Math.abs(p.x) - PLATE_ZONE.W / 2);
  const dy = Math.max(0, Math.abs(p.y) - PLATE_ZONE.H / 2);
  return Math.hypot(dx, dy);
}

/** 0 at the zone center → 1 at the zone edge ("painting the corner"). */
export function edgeFactor(p: PlateLoc): number {
  return Math.min(1, Math.max(Math.abs(p.x) / (PLATE_ZONE.W / 2), Math.abs(p.y) / (PLATE_ZONE.H / 2)));
}

/**
 * Resolve where a thrown pitch actually crosses the plate. Scatter grows with
 * meter error and shrinks with the pitching stat; the aim point is the
 * intended FINAL location (break is flight shape, not drift).
 */
export function resolvePitchLocation(
  kind: PitchKind,
  target: PlateLoc,
  pitcherStat: number,
  meterErrorMs: number,
  baseTravelMs: number,
  rng: () => number,
  /** A wild arm's multiplier (`quirks.scatterMultFor`). 1 = an ordinary arm. */
  scatterMult = 1
): PitchPlan {
  const def = PITCHES[kind];
  const scatter = Math.min(
    PITCH_SCATTER.MAX,
    (PITCH_SCATTER.BASE +
      Math.abs(meterErrorMs) * PITCH_SCATTER.PER_ERROR_MS +
      Math.max(0, PITCH_SCATTER.CONTROL_STAT - pitcherStat) * PITCH_SCATTER.PER_STAT_BELOW) *
      scatterMult
  );
  const actual: PlateLoc = {
    x: target.x + (rng() * 2 - 1) * scatter,
    y: target.y + (rng() * 2 - 1) * scatter,
  };
  return {
    kind,
    target,
    actual,
    inZone: isInZone(actual),
    travelMs: (baseTravelMs / def.speedMult) * armTravelMult(pitcherStat),
  };
}

/**
 * The CPU pitcher's turn (the player is batting): pick a kind and a spot.
 * Ahead in the count it wastes pitches off the edge to tempt a chase; behind,
 * it grooves one. Execution error comes from the pitching stat.
 */
export function chooseCpuPitch(
  pitcherStat: number,
  count: { balls: number; strikes: number },
  baseTravelMs: number,
  rng: () => number,
  scatterMult = 1,
  /** This arm's own menu (`quirks.pitchMenuFor`). Default: the standard four. */
  kinds: readonly PitchKind[] = availablePitches(false)
): PitchPlan {
  const kind = kinds[Math.floor(rng() * kinds.length)];

  // Aim: corners by default; waste off the zone when ahead; groove when behind.
  const ahead = count.strikes >= 2 && count.balls <= 1;
  const behind = count.balls >= 3;
  const cornerX = (rng() < 0.5 ? -1 : 1) * (PLATE_ZONE.W / 2 - 12);
  const cornerY = (rng() < 0.5 ? -1 : 1) * (PLATE_ZONE.H / 2 - 14);
  let target: PlateLoc;
  if (ahead && rng() < 0.55) {
    // Waste pitch: just off the edge — a "don't swing" test with no telegraph.
    target = {
      x: cornerX * 1.55,
      y: cornerY * (rng() < 0.5 ? 1.4 : 0.6),
    };
  } else if (behind) {
    target = { x: cornerX * 0.3, y: cornerY * 0.3 }; // has to come in
  } else {
    target = { x: cornerX * (0.5 + rng() * 0.5), y: cornerY * (0.4 + rng() * 0.6) };
  }

  // CPU "meter error" scales down with its pitching stat.
  const errorMs = rng() * 160 * (1 - Math.min(9, pitcherStat) / 12);
  return resolvePitchLocation(kind, target, pitcherStat, errorMs, baseTravelMs, rng, scatterMult);
}

/**
 * The flight bend: an offset (plate-coord px) to ADD to a straight-line
 * mound→plate interpolation at flight fraction t (0..1). Zero at both ends so
 * the ball leaves the hand and arrives at `actual` exactly; the bow peaks
 * late so curves read as "breaking". Deterministic — shared by renderer + sim.
 */
export function ballCurveAt(plan: PitchPlan, t: number): PlateLoc {
  const def = PITCHES[plan.kind];
  const bow = Math.sin(Math.PI * t) * t; // 0 → peaks ~t 0.65 → 0
  const flutter = def.wobble > 0 ? Math.sin(t * Math.PI * 5) * def.wobble * Math.sin(Math.PI * t) : 0;
  return {
    x: def.breakX * bow + flutter,
    y: def.breakY * bow,
  };
}
