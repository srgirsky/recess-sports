import { FLOW, type ModeFeatures } from '../../config';
import type { Character, Quirk } from '../../data/types';
import { QUIRK_LABEL } from '../../data/quirkLabels';

type Tip = [string, string];

export function chasePrompt(name: string, steering: boolean, assist: 'auto' | 'magnet', airborne: boolean): string {
  const first = name.split(' ')[0].toUpperCase();
  const target = airborne ? 'RING' : 'BALL';
  if (steering) return `STEER ${first} TO ${target} · LIFT FOR AUTO CHASE`;
  const chase = assist === 'auto' ? `${first} RUNS` : 'AUTO CHASE';
  return `${chase} · OR DRAG TO ${airborne ? 'WHITE RING' : 'BALL'}`;
}

const TRAIT: Record<Quirk, string> = {
  never_swings: 'Wait for four balls to walk to first. No swings!',
  green_light: 'This runner sometimes steals a base on their own.',
  wild_arm: 'Fast pitches can fly past the box.',
  wobble: 'These pitches wiggle on the way in.',
  wrong_base: 'Sometimes this player throws to a different base than the one you tap.',
  clutch_behind: 'Watch for a big hit if this team falls behind.',
  clutch_risp: 'A runner on second or third helps this hitter in a tie or when behind.',
  clutch_runners: 'This batter hits better with a runner on base.',
  moonshot: 'Time it just right for a home run!',
  foul_back: 'A little hit often goes foul. Try again.',
  same_spot: 'Watch for a soft hit to the same spot.',
  hit_by_pitch: 'Getting hit by a pitch earns a trip to first.',
  always_bunts: 'Rafi only bunts. A bunt taps the ball softly.',
  one_curve: 'This pitcher only throws curves.',
  the_loop: 'The curve starts outside the box and loops back in.',
  rainbow: 'Wait a little longer for this high pitch.',
  heater: 'Look out for an extra fast pitch!',
  velocity: 'These pitches arrive a little sooner.',
  forty_percent: 'The wobbler can turn into an easy slow pitch.',
  brick_house: 'This catcher holds on tight and reaches farther.',
  sure_hands: 'This fielder holds on to catches.',
  never_tagged: 'This runner slips past tags.',
  fence_arm: 'Even from the fence, this player can throw straight to a base.',
  plays_alone: 'One fast player covers the whole outfield.',
  eyes_closed: 'The ball disappears halfway in. Remember where it was headed.',
};

export function traitTip(kid: Character): Tip | undefined {
  if (kid.quirk) return [`${kid.name} · ${QUIRK_LABEL[kid.quirk]}`, TRAIT[kid.quirk]];
  if (kid.ability === 'never_strikes_out') return [`🎯 ${kid.name}`, 'Even a missed swing can tap the ball.'];
  return undefined;
}

/** Put the current action first. A read-aloud card must describe an available control. */
export function classicTips(
  role: 'bat' | 'pitch' | 'field' | 'run', features: ModeFeatures, kids: Character[], batter?: Character
): Tip[] {
  const tips: Tip[] = [];
  const waits = batter?.quirk === 'never_swings';
  const bunts = batter?.quirk === 'always_bunts';
  const blind = batter?.quirk === 'eyes_closed';
  const swing: Tip = bunts ? ['🤏 Rafi only bunts', features.swingChoice
    ? 'Tap when the rings meet for a soft hit. Crazy Bunt sends it down the line.'
    : 'Tap when the rings meet for a soft hit.'] : blind ? ['🙈 Yaz closes her eyes', features.battingCursor
    ? 'Aim at the gold circle. The ball and white ring disappear halfway. Remember when to tap!'
    : 'The ball and white ring disappear halfway. Remember when to tap!'] : ['🏏 Swing', features.battingCursor && features.pitchSelection
    ? 'Move the blue dot into the gold circle. Tap there when the white ring meets it.'
    : 'Tap when the white ring meets the gold one. Let a red pitch go.'];
  const pitch: Tip = ['⚾ Pitch', features.pitchSelection
    ? 'Pick a pitch. Tap a square, then tap again when the shrinking ring turns green.'
    : 'Tap when the shrinking ring turns green.'];
  const field: Tip = ['🧤 Field and throw', 'Your fielder chases the ball. Drag to the ring or ball to help. Lift to stop steering. Tap a base to throw. For power, hold a base and let go in the green.'];
  const run: Tip = ['👟 Run', features.manualBaserunning
    ? 'Tap the path to second before you reach first. Tap first to cancel. Tap the old base to turn back.'
    : 'Tap to run to the next base.'];
  if (role === 'bat' || role === 'run') {
    if (waits) tips.push(traitTip(batter)!, run);
    else tips.push(...(role === 'bat' ? [swing, run] : [run, swing]));
    tips.push(['👟 Auto run', features.manualBaserunning
      ? 'Runners must go if pushed by a teammate. A deep hit or long throw can send them one more base.'
      : 'Runners go on their own when they must. A deep hit can send them one more base.']);
    if (features.swingChoice && !waits && !bunts) tips.push(
      ['🏏 Normal', 'Start with a regular swing. Tap More to try a different swing.'],
      ['🛡 Safe', 'Get more time to swing, but hit a little softer.'],
      ['💪 Big swing', 'Hit farther. Timing is trickier!'],
      ['⬇️ Grounder', 'Hit along the ground to avoid a catch.'],
      ['🤏 Bunt', 'Tap the ball a short way to help a runner.']
    );
    if (features.steals) tips.push(['💨 Steal', 'Tap Steal, then let the pitch go. If you hit a fair ball, normal running takes over.']);
    if (features.juice && !waits) tips.push(['⚡ Power', 'Tap Power for a harder hit when the ball comes.']);
    if (features.juice) tips.push(
      ['💨 Turbo', 'Run faster on your next play.'],
      ['🧢 Rally', 'Your team gets more time to swing until you change sides.']
    );
  } else {
    tips.push(...(role === 'field' ? [field, pitch] : [pitch, field]));
    tips.push(['⚾ Throw now', 'Tap the green base right away. If you wait for the auto throw, the runner may already be safe.' + (features.errors ? ' Fielding mistakes can send a throw wide.' : '')]);
    tips.push(['⚾ Auto pitch', features.pitchSelection
      ? `Each pitch gets ${FLOW.PITCH_CLOCK_MS / 1000} seconds to aim. At zero we aim for the middle. Miss the tap? Your pitcher throws for you.`
      : 'Missed the tap? Your pitcher throws for you. The batter can still hit it.']);
    if (features.pitchSelection) tips.push(
      ['🎯 Aim', 'Gold shows your aim. Red shows where a missed pitch went. Even a good tap can drift. The middle is safest.'],
      ['💨 Fast or 🐢 Slow', 'Try a fast pitch, then a slow one to fool the batter.'],
      ['🌙 Curve or 🌀 Screw', 'These pitches bend in opposite directions.'],
      ['🚶 Walk', 'Tap More, then Walk to give the batter first base.'],
      ['🧤 Move fielders', 'Tap More, then Move Fielders to bring them in or send them back.'],
      ['👀 Pick off', 'Throw to a runner’s base before the pitch to catch a steal.']
    );
    if (features.dive) tips.push(['🧤 Dive', 'Tap quickly while chasing the ball to dive for it.']);
    if (features.fatigue) tips.push(['🥵 Tired arm', 'Tired pitchers throw slower. Tap Switch to pick a fresh arm.']);
    if (features.juice) tips.push(
      ['🧤 Glove', 'Get extra help catching the next ball.'],
      ['🔥 Fireball', 'Throw a super fast pitch.'],
      ['🧊 Freeze', 'The ball stops in the air, then takes off again.'],
      ['⚡ Crazy', 'Make the ball wiggle on the way in.']
    );
  }
  if (features.juice) tips.splice(2, 0, ['⚡ Juice', (role === 'bat' || role === 'run') && !waits && features.swingChoice && !bunts
    ? 'Good plays fill your bar. Tap a boost to spend juice. Tap More for extra choices.'
    : role === 'pitch' || role === 'field'
      ? 'Good plays fill your bar. Tap a boost to spend juice. Locked pitches need more.'
      : 'Good plays fill your bar. Tap a boost to spend juice.']);
  for (const kid of kids) {
    if ((waits || blind || bunts) && kid.id === batter?.id) continue;
    const tip = traitTip(kid);
    if (tip) tips.push(tip);
  }
  return tips;
}
