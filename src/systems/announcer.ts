// ---------------------------------------------------------------------------
// The booth: two kid commentators — Pip (speaker 'A', a hyped little kid) and
// Rocco (speaker 'B', a deadpan older kid) — perched on a milk crate behind
// the backstop. PURE-ish (a tiny stateful picker with an injected rng): line
// pools per moment, per-moment rotation, a rate limiter so the booth
// doesn't talk over itself, strict speaker alternation, and an occasional
// two-line call-and-response on the big moments. The scene feeds each line
// into audio.say() with the matching commentator VoiceProfile.
// ---------------------------------------------------------------------------

import { COMMENTARY_LINES } from '../data/commentary';
import { VOICE } from '../config';
import type { Speaker } from './voices';

export type AnnounceKind =
  | 'homer'
  | 'calledShot'
  | 'strikeoutSwinging'
  | 'strikeoutPitched'
  | 'hitSafe'
  | 'outRace'
  | 'doublePlay'
  | 'catch'
  | 'errorDrop'
  | 'errorWild'
  | 'stealSafe'
  | 'stealCaught'
  | 'walk'
  | 'sacFly'
  | 'crazyPitch'
  | 'bonk'
  | 'winning'
  | 'losing';

export interface AnnounceLine {
  text: string;
  speaker: Speaker;
}

const POOLS: Record<AnnounceKind, string[]> = {
  homer: [
    COMMENTARY_LINES.homer.text,
    'See ya! That ball is going to a whole different recess!',
    'Kiss it goodbye! Home run, {name}!',
    'Over the fence! Who brought another ball?',
  ],
  calledShot: [
    'They called it! Pip, did you see?',
    'No way! Right where they pointed!',
    "Called shot! I'm never doubting {name} again.",
  ],
  strikeoutSwinging: [
    COMMENTARY_LINES.strikeoutSwinging.text,
    'Got the swing! That’s three.',
    'Swung right through it!',
    '{name} goes down swinging!',
    'A big swing, but the pitcher wins this one.',
  ],
  strikeoutPitched: [
    COMMENTARY_LINES.strikeoutPitched.text,
    'Strike three! Rocco owes me a nickel.',
    'Down goes {name}! Strikeout!',
    'Right past the bat!',
    'Make that three. Nice work on the mound!',
  ],
  hitSafe: [
    COMMENTARY_LINES.hitSafe.text,
    'That one found a gap!',
    '{name} is aboard!',
    'Way to go, {name}!',
    'A hit! Pass me the scorebook.',
  ],
  outRace: [
    COMMENTARY_LINES.outRace.text,
    'Out by a step!',
    'Just in time for the out!',
    'Nice play! One more for the defense.',
    'Out! I thought they had it.',
  ],
  doublePlay: [
    'TWO! A double play! Are you kidding me?!',
    'Two outs, one ball! Pip just fell off the crate.',
    'Double play! That is the coolest thing I have seen since lunch!',
  ],
  catch: [
    COMMENTARY_LINES.catch.text,
    'Right in the glove!',
    'Never took their eyes off it.',
    'Up it goes, and down for the out!',
    'Nice catch! Can you show me that one?',
  ],
  errorDrop: [
    'Oh no, they dropped it!',
    'It popped out of the glove! Everybody run!',
    'Still loose! Go get it!',
  ],
  errorWild: [
    'The throw sails away! Take a base!',
    'Wild throw! Keep an eye on that runner.',
    'Where are they throwing that?! Keep running!',
  ],
  stealSafe: [
    'Stolen base! What speed!',
    'Going... going... SAFE! Stolen base!',
    'Swiped it! The catcher never had a chance!',
  ],
  stealCaught: [
    'Caught stealing! The arm wins!',
    'The throw is down... GOT EM!',
    'Caught trying to sneak one by!',
  ],
  walk: [
    COMMENTARY_LINES.walk.text,
    'A walk! Free baseball! My favorite price!',
    'Four balls! Trot on down!',
    'That puts another runner on.',
  ],
  sacFly: [
    'The runner tags and SCORES! Sacrifice fly!',
    'Deep enough! Tag up and come home!',
    'A sac fly! That is TEAMWORK, Rocco!',
  ],
  crazyPitch: [
    'Here comes the CRAZY one! Look at it dance!',
    'What IS that pitch?! It went around my head!',
    'The crazy ball! Rocco, cover your juice box!',
  ],
  bonk: [
    'Off the tree! Play it, somebody!',
    'BONK! The old oak says no!',
    'Tree ball! Rocco says that is a legal play. It is.',
  ],
  winning: [
    'What a ballgame! You win! Pip is actually crying.',
    'Victory! The kids storm the field!',
    'That is the game! Best one since ever!',
  ],
  losing: [
    'Tough one today. Get em next recess!',
    'The other team takes it. Rematch tomorrow. Bring snacks.',
    'Rocco says we won the snacks.',
  ],
};

/** Short second-kid reactions for the big moments (call-and-response). */
const REACTS: Partial<Record<AnnounceKind, string[]>> = {
  homer: ['NO WAY!', 'I am telling the whole school!', 'That ball is in another zip code.'],
  calledShot: ['I need to sit down. I AM sitting down.', 'Unbelievable. Genuinely.'],
  doublePlay: ['TWO of them! At ONCE!', 'You owe me a juice box.'],
  outRace: ['So close! But no!', 'That is going in my diary.'],
  catch: ['Robbed! ROBBED!', 'What a glove.'],
  stealSafe: ['Zoom.', 'Did you even SEE them go?!'],
  stealCaught: ['Ouch.', 'Told ya.'],
  winning: ['Best day ever!', 'We should do this every recess.'],
  losing: ['Still fun though.', 'I want a rematch. Today.'],
  crazyPitch: ['My eyes hurt.', 'That should not be allowed. It is allowed.'],
};

/** Lower-priority calls are dropped while the booth is still "talking". */
export const ANNOUNCE_COOLDOWN_MS = 2500;

export class Announcer {
  // Pool identity separates calls from reactions and one moment from another.
  private readonly used = new Map<string[], string[]>();

  /** Draw without replacement. A refill excludes the last line for one draw.
   * Exactly one draw per choice, even with one line left, keeps Classic's
   * gameplay randomness independent of how far through a pool we are. */
  private choose(pool: string[]): string {
    const history = this.used.get(pool) ?? [];
    const last = history[history.length - 1];
    if (history.length === pool.length) history.length = 0;
    const available = pool.filter((s) => !history.includes(s) && (s !== last || pool.length === 1));
    const picked = available[Math.floor(this.rng() * available.length) % available.length];
    history.push(picked);
    this.used.set(pool, history);
    return picked;
  }

  private lastAt = -Infinity;
  private lastSpeaker: Speaker = 'B'; // Pip ('A') opens the game

  constructor(private rng: () => number = Math.random) {}

  /**
   * Lines for this moment, or null if the booth is busy (priority 1).
   * Priority 2 moments (homers, DPs) always speak — and can
   * come back as a two-line exchange where the other kid reacts.
   */
  line(
    kind: AnnounceKind,
    now: number,
    ctx: { name?: string } = {},
    priority: 1 | 2 = 1,
  ): AnnounceLine[] | null {
    if (priority < 2 && now - this.lastAt < ANNOUNCE_COOLDOWN_MS) return null;
    const pick = this.choose(POOLS[kind]);
    this.lastAt = now;
    // Alternate the booth — unless the line name-drops the other kid, which
    // pins it to the mouth it was written for (Pip talks about Rocco & v.v.).
    const speaker: Speaker = pick.includes('Rocco')
      ? 'A'
      : pick.includes('Pip')
        ? 'B'
        : this.lastSpeaker === 'A'
          ? 'B'
          : 'A';
    this.lastSpeaker = speaker;
    const lines: AnnounceLine[] = [
      { text: pick.replace('{name}', ctx.name ?? 'the kid'), speaker },
    ];
    const reacts = REACTS[kind];
    if (priority === 2 && reacts && this.rng() < VOICE.EXCHANGE_CHANCE) {
      const react = this.choose(reacts);
      lines.push({ text: react, speaker: speaker === 'A' ? 'B' : 'A' });
    }
    return lines;
  }
}

/** Exported for tests: every kind has a non-empty pool. */
export function poolSizes(): Record<AnnounceKind, number> {
  return Object.fromEntries(Object.entries(POOLS).map(([k, v]) => [k, v.length])) as Record<
    AnnounceKind,
    number
  >;
}
