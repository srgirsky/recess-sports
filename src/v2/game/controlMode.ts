// Which live verbs belong to the person in each focused game mode. Pure so a
// hands-free mode cannot accidentally wait eight seconds for a hidden pitcher.

export type PlayerControlMode = 'both' | 'batting' | 'pitching' | 'watch' | 'versus' | 'home';

/** Only a solo player facing a CPU delivery needs time to get ready. */
export function openingBeat(mode: PlayerControlMode, online: boolean): boolean {
  return !online && (mode === 'both' || mode === 'batting');
}

/**
 * PASS AND PLAY (`versus`): two people, one device. Player 1 bats the top and
 * pitches the bottom; Player 2 the reverse — so in EVERY half one person bats
 * and the other pitches and fields. Base taps belong to the fielder (a throw);
 * the runners run themselves, because the same tap cannot mean both.
 */
export function playerOf(half: 'top' | 'bottom', role: 'bat' | 'field'): 1 | 2 {
  return (half === 'top') === (role === 'bat') ? 1 : 2;
}

export function controlsAt(
  mode: PlayerControlMode,
  half: 'top' | 'bottom'
): { bat: boolean; pitch: boolean; run: boolean; field: boolean } {
  if (mode === 'versus') return { bat: true, pitch: true, run: false, field: true };
  // `home` is `both` from the other dugout: the online guest is the home side,
  // so it pitches and fields the top and bats and runs the bottom.
  if (mode === 'home') {
    const top = half === 'top';
    return { bat: !top, pitch: top, run: !top, field: top };
  }
  return {
    bat: half === 'top' && (mode === 'both' || mode === 'batting'),
    pitch: half === 'bottom' && (mode === 'both' || mode === 'pitching'),
    run: half === 'top' && (mode === 'both' || mode === 'batting'),
    field: half === 'bottom' && (mode === 'both' || mode === 'pitching'),
  };
}

/**
 * The side the sim is told the person plays (`GameSpec.humanSide`), or
 * undefined when no single side is theirs: a watched game, and pass and play.
 *
 * ★ IT MUST AGREE WITH `controlsAt`, HALF BY HALF, because the sim guards every
 * verb by it — a verb sent in a half the sim believes belongs to the other
 * role is dropped. Away bats the top and fields the bottom, which is exactly
 * where every solo mode hands out its verbs, so the person is AWAY in all
 * three; only the online guest (`home`) is HOME. Pitching practice used to answer 'home': the sim then took the half
 * the person pitches for the half they bat, and dropped PICK OFF and THROW!
 * as wrong-side. `controlMode.test.ts` asserts the agreement for every mode.
 */
export function humanSideOf(mode: PlayerControlMode): 'away' | 'home' | undefined {
  if (mode === 'watch' || mode === 'versus') return undefined;
  // The online guest sits in the home dugout (`controlsAt`'s `home` branch).
  return mode === 'home' ? 'home' : 'away';
}

/** A short instruction for the verb that actually belongs to this player.
 * Watch mode and resolved plays must never ask for an input they ignore. */
export function controlHint(
  mode: PlayerControlMode,
  half: 'top' | 'bottom',
  phase: 'windup' | 'pitch' | 'live' | 'between',
  /**
   * The NAME of a runner going on this pitch (`LiveFrame.steal`), or false. The
   * fielder's one tap is the throw down, and the plate camera cannot see the
   * runner break, so the hint says who is going.
   */
  stealing: string | false = false,
  throwQueued = false,
  eyesClosed = false
): string {
  const controls = controlsAt(mode, half);
  if (phase === 'pitch' && controls.field && stealing && throwQueued) return '✅ THROW READY!';
  if (mode === 'versus') {
    const bat = `P${playerOf(half, 'bat')}`;
    const field = `P${playerOf(half, 'field')}`;
    if (phase === 'windup') return `👆 ${field}: AIM AT THE BOX · TAP TO PITCH`;
    if (phase === 'pitch' && stealing) return `🚨 ${field}: ${stealing.toUpperCase()} IS STEALING! TAP TO THROW`;
    if (phase === 'pitch' && eyesClosed) return `🙈 ${bat}: YAZ · EYES CLOSED · AIM ↕ & TAP`;
    if (phase === 'pitch') return `🏏 ${bat}: AIM ↕ · TAP AS BALL ARRIVES`;
    if (phase === 'live') return `🧤 ${field}: DRAG ON FIELD · TAP BASE TO THROW`;
    return '';
  }
  if (phase === 'windup' && controls.pitch) return '👆 AIM AT THE BOX · TAP TO PITCH';
  if (eyesClosed && controls.bat) {
    if (phase === 'windup') return '🙈 YAZ · EYES CLOSED · WATCH EARLY';
    if (phase === 'pitch') return '🙈 YAZ · EYES CLOSED · AIM ↕ & TAP';
  }
  if (phase === 'windup' && controls.bat) return '👀 WATCH THE BALL · AIM ↕';
  if (phase === 'pitch' && controls.field && stealing) return `🚨 ${stealing.toUpperCase()} IS STEALING! TAP TO THROW`;
  if (phase === 'pitch' && controls.bat) return '🏏 AIM ↕ · TAP AS BALL ARRIVES';
  if (phase === 'live' && controls.field) return '🧤 DRAG ON FIELD · TAP BASE TO THROW';
  if (phase === 'live' && controls.run) return '👟 TAP A BASE OR PATH TO RUN';
  return '';
}
