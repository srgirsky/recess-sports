// Words shared by the voice exporter and the live booth. Each recording
// is one choice in its pool, so it cannot repeat over every matching play.
export const COMMENTARY_LINES = {
  homer: { speaker: 'pip', text: 'It is gone! Home run!' },
  strikeoutSwinging: { speaker: 'pip', text: 'Swing and a miss! Strike three!' },
  strikeoutPitched: { speaker: 'rocco', text: 'Strike three. What a pitch.' },
  hitSafe: { speaker: 'pip', text: 'Base hit! Everybody is safe!' },
  outRace: { speaker: 'rocco', text: 'Got them at the bag!' },
  catch: { speaker: 'pip', text: 'Caught it! What a grab!' },
  walk: { speaker: 'rocco', text: 'Ball four. Take your base.' },
} as const;
