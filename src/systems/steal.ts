// ---------------------------------------------------------------------------
// Steals (main mode). PURE. One roll decides the race: the runner's speed vs
// the catcher's arm, with a better jump off slow stuff (changeup/curve) and a
// bonus when the defending player reacts fast to the throw-down prompt.
// ---------------------------------------------------------------------------

import { PICKOFF, QUIRKS, STEAL_REACT, type PitchKind } from '../config';
import { isHalfOver, type ApplyResult, type HalfInningState } from './inning';
import type { AtBatKind } from './atbat';

/** A steal can follow a strike or a non-walk ball. The pitch itself gets
 * priority if it ends the half, e.g. a two-out strikeout. */
export function liveStealPitch(kind: AtBatKind, pitch: ApplyResult): boolean {
  return !isHalfOver(pitch.state) && (kind === 'strike' || (kind === 'ball' && !pitch.batterDone));
}

export interface StealSpec {
  /** The runner's speed stat (1-10). */
  runnerSpeed: number;
  /** The catcher's arm — their pitching stat (1-10). */
  catcherArm: number;
  /** What was thrown (null when unknown): slow breakers give a better jump. */
  pitchKind: PitchKind | null;
  /** 0-3: how sharply the defense reacted to the throw-down prompt. */
  reactBonus?: number;
  /** Added to the odds outright (`quirks.stealEdgeFor` — Zaya's Green Light). */
  edge?: number;
}

/** True = the runner made it. */
export function rollSteal(spec: StealSpec, rng: () => number): boolean {
  const slowStuff = spec.pitchKind === 'changeup' || spec.pitchKind === 'curve' ? 0.12 : 0;
  const p =
    0.5 +
    (spec.runnerSpeed - 5) * 0.05 -
    (spec.catcherArm - 5) * 0.05 -
    (spec.reactBonus ?? 0) * 0.06 +
    slowStuff +
    (spec.edge ?? 0);
  return rng() < Math.min(0.92, Math.max(0.08, p));
}

/** Convert time since the wide-view prompt to the original reaction scale.
 * Apply this once, on the defender's device, before sending a net tap. */
export function stealReactionMs(elapsedMs: number): number {
  const { READ_MS, WINDOW_MS } = STEAL_REACT;
  if (!Number.isFinite(elapsedMs)) return WINDOW_MS;
  return Math.max(0, Math.min(WINDOW_MS, elapsedMs - READ_MS));
}

/**
 * The defender's reaction time on the 🚨 throw-down prompt → `reactBonus`.
 * Measured on the DEFENDER's device (a net guest ships its own number), so
 * latency never eats the window. Late, missing or nonsense times score 0.
 */
export function stealReactBonus(reactMs: number): number {
  if (!Number.isFinite(reactMs)) return 0;
  const { WINDOW_MS, MAX_BONUS } = STEAL_REACT;
  const ms = Math.min(WINDOW_MS, Math.max(0, reactMs));
  return ((WINDOW_MS - ms) / WINDOW_MS) * MAX_BONUS;
}

/** Can a runner on `from` steal right now? Occupied, with the next bag open. */
export function canStealFrom(bases: readonly [boolean, boolean, boolean], from: 1 | 2): boolean {
  return bases[from - 1] && !bases[from];
}

/** Should the CPU try a steal this pitch? Speedsters go, slowpokes don't. */
export function cpuWantsSteal(runnerSpeed: number, rng: () => number, greenLight = false): boolean {
  // Zaya steals whenever she feels like it. Nobody calls it.
  if (greenLight) return rng() < QUIRKS.GREEN_LIGHT_GO;
  return rng() < 0.1 + Math.max(0, runnerSpeed - 5) * 0.035;
}

/** A throw over to a base to catch the runner leaning (BB2001's pickoff). */
export interface PickoffSpec {
  /** The runner's speed stat (1-10): quick kids dive back in time. */
  runnerSpeed: number;
  /** The pitcher's arm — their pitching stat (1-10). */
  pitcherArm: number;
  /** Was the runner about to go (the CPU had decided to steal this pitch)? */
  leaning: boolean;
}

/**
 * True = picked off. Reading the runner is the whole skill: one caught
 * leaning is usually out; one standing on the bag almost never is, so
 * throwing over blindly is a wasted beat, not a free out.
 */
export function rollPickoff(spec: PickoffSpec, rng: () => number): boolean {
  const base = spec.leaning ? PICKOFF.LEANING : PICKOFF.HOME;
  const p = base + (spec.pitcherArm - 5) * 0.03 - (spec.runnerSpeed - 5) * 0.03;
  return rng() < Math.min(0.85, Math.max(0.02, p));
}

/**
 * Fold a pickoff into the half inning: an out removes the runner from that
 * base and adds an out; a safe throw changes nothing. Count and batter are
 * untouched either way (a throw over is not a pitch).
 */
export function applyPickoff(prev: HalfInningState, base: 1 | 2 | 3, out: boolean): HalfInningState {
  if (!out || !prev.bases[base - 1]) return prev;
  const bases = [...prev.bases] as [boolean, boolean, boolean];
  bases[base - 1] = false;
  return { ...prev, bases, outs: prev.outs + 1 };
}
