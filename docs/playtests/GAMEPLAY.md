# Gameplay replay checklist

Use the [verification loop](../../README.md#verifying-gameplay-changes) for changes
to either game. These cases come from the December playtests. Keep the difference
between observing an input and confirming its effect. Record any gap in a PR,
including behavior seen only with a clock driver or a simulated device.

## Repeatable cases

| # | Game | What to replay and what to check |
|---|---|---|
| 1 | Both | Send a runner from third on a high fly with two outs. There must be no score event or run after a catch or force. Check a drop and a legal run too. |
| 2 | 3D | Take every pitch on Normal. Human swings must stay at zero while called strikes, walks and CPU swings still occur. |
| 3 | 3D | Attempt a steal during a foul, fair hit and third out. Restore the bases on a foul, move each runner once on contact and end the half on out three. |
| 4 | Both | Put Winnie first by hand. Explain the walk before the first pitch. The next regular batter gets the swing cue back. Check the suggested lineup separately. |
| 5 | Both | Tap toward second before reaching first. Verify the visible confirmation, rounding the bag, canceling at first, a blocked path and a catch. |
| 6 | 3D | Tap third during a ground-ball transfer. Compare the target, the throw and the receipt. Include the first tick, the last transfer tick and release. |
| 7 | 3D | Steer, then release or cancel a drag. Verify pointer control clears and the play finishes. |
| 8 | 3D | Try quick and held presses as pitcher and batter. Each press counts once. |
| 9 | 3D | Miss above or below the ball with good timing. Look for aim advice and check that audio refers only to visible controls. |
| 10 | 3D | At 880×480 and 740×320, leave the draft for Team Setup. Find skill, innings and Help before opening More. |
| 11 | Classic | Watch the first pitching and fielding prompts. Choose a pitch, tap the target, release the pitch, then hold a base and release a throw. |
| 12 | Both | Select a non-default pitch and wait out the clock. Compare the choice with the ball actually delivered. |
| 13 | Both | Compare a shallow outfield pickup, deep relay, routine infield play and inning-ending catch. A viable extra-base decision gets time. |
| 14 | 3D | Read the T-Ball description and play it. Verify centered fastball targets, aim and timing help, and CPU steal behavior. |
| 15 | Classic | Compare great contact caught in the field with a home run. Separate praise for timing from the play result. |
| 16 | 3D | Pitch at the center and edges. Compare the final marker with the ball’s actual crossing through the call. |
| 17 | Both | Find optional controls during a game. Check the pause guide, locked choices and whether help can be closed without an accidental action. |
| 18 | 3D | Watch a foul, a tie and a home lead after the last top half. Check the runner prompt and the next-batter preview against the actual next action. |
| 19 | Both | Compare a normal throw with Roya’s misdirection. Try a rundown, reversing once, then cover a bag without throwing at your feet. |
| 20 | Classic | Charge at first and drag to second. Check the moving target, safe release, warning and overcharge, then confirm the actual throw. |
| 21 | Both | Finish with more pitching strikeouts than at-bats. Check each results label identifies pitching credit. |
| 22 | Classic | View the Orchard from home plate with WebGL enabled and disabled. Look for one sky and a single set of landmarks. |
| 23 | 3D | After consecutive fouls, compare a fixed swing height with a corrected one. Check the aim tip resets for the next batter. |
| 24 | Both | Browse to a far player, make a pick and let the opponent choose. Check whose turn it is and that the remaining draft can be filled. In 3D the stamp beside the cards should change from Their Turn to Your Turn when the cards become available. |
| 25 | Both | Use Rematch or Play Again. Check the lineup, inning and reset score. In Classic compare Settings with Game Setup. |
| 26 | Classic | Compare strong swings across the plate with the same aim and weaker timing. Simulate through the throw. Track non-homer hits separately from home runs. |
| 27 | Both | Pitch to Winnie, then another batter. Match their zones, aim and actual crossings. Check the call after a breaking pitch misses an edge. |
| 28 | Classic | Tap shirts in each schoolyard row. Confirm the card belongs to the tapped kid, close without voting and check the tally. |
| 29 | Classic | Open Help during a pitch. Check the first tip, read-aloud, extra topics and return. Find the tired pitcher action. Compare a hands-off catch with steering. |
| 30 | Both | Follow the selected team color through a live play and the scorecard. Check that spectators have no field markers. |
| 31 | 3D | End a half on a force at second, then try a hit with a teammate tagged stretching. Verify hit credit, outs, sound and the inning card after the call clears. |
| 32 | 3D | Throw Fast with the bases empty, then with a runner aboard. The same tap still selects Fast. Pick Off is a separate target. Repeat on short landscape. |
| 33 | 3D | Follow the ball from release past a helmet. Check a deep drive on a phone-sized screen, including a throw near the outside of the expanded ring. |
| 34 | 3D | Browse several cards in a row, time the CPU turn in real seconds, and verify the candidate faces the camera above Pick Me. Start T-Ball from the title without a draft vote. |
| 35 | Classic | Let the pitch meter expire. Check the warning, selected kind, pitch location and automatic release. Compare a late manual miss and a tired arm. |
| 36 | Classic | Buy Power and Glove. Try the first visible frame, a repeat tap and a locked choice. Check energy, button text, and a clear batting target. |
| 37 | Classic | Follow a deep hit and a relay. Verify the automatic runner prompt and tap to return. Check the fielder’s shirt through catch and throw, one catch call and a clear plate when the half changes. |
| 38 | 3D | Track a grounder and a deep fly. Follow the named fielder and landing mark. Tap all four fixed bases on separate plays, including before pickup. Compare selection, release, follow-up throws and the actual out. Try grass, drag and Dive separately. |
| 39 | 3D | Compare gold arrows with actual pitch height, green bat alignment, timing and the call. Try a hidden pitch, a walk-only batter and All-Star. Compare pitch spread on a steady and wild arm, then allow a timeout. |
| 40 | 3D | Change the team and park in a short window. Confirm whole rows and preserved selections. Check both cuffs, the plate and scoreboard on a live play and the local team’s highlight after a loss. |
| 41 | Both | Change halves after a slide or catch. Inspect old poses, batters, uniforms and callouts. Compare both games’ prompts with the real actions taken after a delayed input. |
| 42 | Both | Tap just before, at and just after the plate crossing. Check that an actual swing registers on each side. Take the next pitch, try a walk-only kid and compare the final accepted and first rejected frames. |
| 43 | Classic | Advance from the last pick. Choose Blue as the first input on the lineup, swap two names, change the logo and start. Check the actual jersey and scoreboard. Tap six different help topics in succession and confirm their positions stay fixed. |
| 44 | Both | Compare the first fielder on a grounder near third with the actual pickup. Compare a throw from short with a first baseman carrying the ball to first. Check a wild throw separately. |
| 45 | Both | With runners on base, compare a fly with one and two outs. Check the warning, tag-up, drop and third-out cases. In 3D check that time alone cannot send a runner into a losing race at home. |
| 46 | 3D | Follow a pitch past a helmet and check the lower corners of the aim box with a catcher present. Compare visible spread for different arms. Match result totals to the winning players’ stats. |
| 47 | Classic | Trigger a replay, read the skip prompt, and tap. Repeat without tapping. Check duration, absence of live hints and return to play. |
| 48 | Both | Finish a draft with Auto. Check that a walk-only batter is explained. Review the level descriptions. In Classic inspect a late pick without losing the bench and change the lineup jerseys. |
| 49 | 3D | Follow a high pitch, a foul, a bouncing ball and a deep pickup on each side of the field. Compare the ball with the throwing hand at release. Ask a short arm to throw home through a cutoff, then check an uncovered first base and the run-in cue. |
| 50 | 3D | Finish on a third out and a walk-off. Look for GAME OVER on the last play and the scorecard directly after the call. Compare a tied third out that continues into extras. |
| 51 | Classic | Compare well-timed contact on a hit and an out. Send a slow batter toward second on a drive to the wall. Compare a Cannon throw with an ordinary relay, including the first-base call and replay. |
| 52 | 3D | Let a steal finish during an at-bat. Check the pitch controls and timer wait for the camera to return to the plate. Cancel a steal on a foul and make sure the next pitch is available. |
| 53 | Classic | Tap before, during and after ring contact on the pitch meter. Check a paused meter, Auto and a change of pitch type. The visible green period must agree with the timing grade. |
| 54 | Both | Fill all open spots. Auto leaves walk-only players for a manual pick. Repeat after picking Winnie and make sure she stays on the team. Check the 3D draft faces and both ends of the card strip. |
| 55 | Classic | Check the first throw instruction before and during the hold. Try a fly with empty bases, one with a tag-up available and one for the third out. Compare the decision window and check for stale hints. |
| 56 | 3D | Watch the first delivery and its opening cue. Swing too high, too low and late. Check the response. Arm Bunt, walk, then check the next batter and a rematch. |
| 57 | Both | Drag from the fielder onto the first landing marker. Hold through the bounce, then compare a tap, a short drag, a release and a deliberate change of direction. Verify pickup and that the last crossing ends a loose-ball play. |
| 58 | Both | Check an open extra base on short and deep hits. A risk warning still permits a tap. Check the queue, cancel, blocked paths, fly catches and force plays. |
| 59 | Classic | Let the pitch clock run without choosing a pitch. Compare a called ball, ball four, third strike, caught stealing and a successful steal. Watch for the out at the tag and both calls together. |
| 60 | Both | Bat as Yaz with the trait active. The hint explains why sight is lost. A normal batter keeps the usual guide. |
| 61 | 3D | Jump from a wide shot to the plate and check the ball on the first paint. Finish with multiple awards at 880×480 and 740×320. Verify complete cards, readable names and reachable actions. Distinguish an inside-the-park run from a ball over the fence. |
| 62 | Both | Aim breaking pitches at the center. In Classic check the intended crossing with accurate release and no scatter. In 3D the pink ring follows break, the square stays on aim and tapping blue brings the expected crossing back toward center. Check portrait with special pitches. |
| 63 | Classic | Tap during the CPU pick. Confirm a wait cue and no pick. On a fly, drag off target then hold still. The chase resumes. Pick up while pressed and follow the lift and throw cues to the highlighted bag. |
| 64 | Both | Confirm Rafi’s bunt restriction and Yaz’s lost pitch have named explanations. Order a steal, cancel it, order again and hit the pitch. No separate steal should be awarded. |
| 65 | 3D | Run an extra leg and cancel using both the path and the diamond. Check forced and occupied bases, retreats and a fly catch. With Roya throwing to the wrong base, check the actual destination at release and between plays. |
| 66 | 3D | Check the first frame of the draft before any animation step and after a uniform load. Everyone has a pose. Check that time estimates and extra innings are explained. |
| 67 | 3D | Compare gold and pink arrow directions with called strikes and high, low and wide takes. Match the arrows and tap on time. The sweet spot should meet the ball. Check early and late swings, bunts, hidden guides and the All-Star level. |
| 68 | Classic | Tap a waiting kid during the team walk and CPU scan. Confirm a local response with no queued pick. Leave the fielder alone and check that the hint explains automatic chasing. |
| 69 | 3D | Hit a low liner that can be cut off before the fence. Compare the runner advice and the Risk button with the projected pickup. Tap to try anyway, then cancel. |
| 70 | Classic | Catch a fly, pick up a grounder and receive a throw. Check four rings with the suggested bag highlighted immediately, no rings in flight and timing text clear of the infield. Hold second and release in green. |
| 71 | Classic | Tap Power at the instant a pitch starts and again a frame later in a separate run. Check one charge and no swing or aim change. Check insufficient juice, disabled and hidden controls too. |
| 72 | 3D | Watch a catchable fly with the bases empty and with a runner at second. Check the wait hint and orange Risk button. Let the ball drop. If a cutoff wins, both runners should hold even after a long chase. Tap to override. |
| 73 | Classic | Compare a clean relay with a missed cutoff on the same gap hit. Both runners finish their automatic advances safely. A turn back or a new try for third reopens the play. |
| 74 | Both | Get tagged stretching a hit. Check the hit, out and empty bag together. Contrast a force on a teammate or a caught fly after a provisional touch. Neither earns a hit. |
| 75 | Classic | Check the pitcher’s feet on the mound after a play and on a homer. Watch the batting pose clear on contact and the fielder label stay clear of runners and targets. |
| 76 | 3D | Drag with a finger or mouse. The blue target follows the pointer and the arrow starts at the selected fielder. Check a handoff, a moving intercept and release to auto-chase. |
| 77 | 3D | Replay a close steal with and without an early throw. Check the button, Ready confirmation, tag or arrival before the call, one outcome and a clear pitch target afterward. |
| 78 | 3D | Tap home on a long relay. If that runner scores before the cutoff, check the score, base lights and carrier’s name immediately. Home should clear unless there is another race there. Check the next play for double counting. |
| 79 | 3D | Note the center of Steal between batters. When Bunt appears tap the original spot. Confirm the intended base and tap again to cancel. |
| 80 | Classic | With the bases empty hit a catchable fly. Before two outs the first prompt should tell you to wait. Queue second on a drop, then cancel by tapping first. |
| 81 | 3D | Tie in the last regulation inning. Check the extra inning announcement, next pitch and a walk-off. On a loss, check the winning team’s name fits in portrait and landscape. |
| 82 | 3D | Drag away from a deep hit, then hold until the ball stops. Check the blue arrow clears with an automatic chase hint. Move a pixel, then lift and drag again. Only the fresh drag should steer. Check a slow batter with loaded bases and a run during a final throw. |
| 83 | Classic | Hold away from the ball with a slight tremor. Check the automatic chase and pickup without a timeout or a new carry. Move deliberately to carry and charge a throw. Check landing-marker holds and precise throw aim. Hold a distant base and watch the white ring thicken and turn green with the release prompt. |
| 84 | 3D | Put Rocket at first with Moose batting and drive a ball to Peaches in center. If she can run into throwing range in time, check the risk forecast for second and Moose holding at first. The second-base button offers Rocket a return while he runs to third. Tap the path from first to second to send Moose explicitly and compare the result. |
| 85 | Classic | Start muted. Identify who can make fielding mistakes before opening Help. Turn mistakes off, disable pitch aiming, restore it and toggle swing aiming. Check Easy, Hard, Watch, Practice and Reset. Compare the visible state with actual controls during play. Check both nearby question marks with sound on. |
| 86 | 3D | Before opening Help, name the selected difficulty and its effect, game length, jersey, logo and field. Change parks and return to Team. Recheck the same choices on a short phone screen. |
| 87 | 3D | Field a solo grounder. Wait 700 ms after possession, tap second and follow the ball to the receiver. Repeat with an early touch on the field, an early tap on the diamond and no input. Check the countdown, runner positions and actual destinations. Try a relay to an open base. |
| 88 | Classic | Draft one kid manually. Earn a boost, open and close More, then arm a boost. Check that the active choice stays visible and the menu never swings the bat. |
| 89 | Classic | Tap a corner pitch twice without moving. Follow a miss from aim to crossing. Swing on both sides of the green window and deliberately miss high and low. Check which way the game tells you to adjust. |
| 90 | Classic | Let a fielder pick up a grounder with a runner moving. Wait half a second and tap a bag. Compare with charging, carrying and doing nothing. Watch for a visible throw and its result. An ordinary wall single should leave play uninterrupted. |
| 91 | 3D | Identify each side before the pitch and again after contact. Watch the opener, take a strike and predict who bats next at the break. Explain both stat lines and the base a pre-pitch throw will target. |
| 92 | 3D | Pick first from deep left with a weak arm. Follow the choice until the runner is safe. Explain any change of target. Compare with a reachable throw and check the glove is visible before the out call. |
| 93 | 3D | Use Help, change the team color and logo and go back. Confirm the badge, difficulty and innings. Check the park picker and return without losing changes. |
| 94 | 3D | Try a big batter in portrait and landscape. Track the ball from the hand to the box. On defense, wait out a call before timing the eight seconds. Pick a Curve, try the blue center target and then deliberately aim wide. |
| 95 | 3D | Follow a sharp chop that hops over first. The initial marker should point toward a fielder who can reach the ball at glove height. Compare with a real pop fly and a routine roller. |
| 96 | Classic | Start Dev on the mound. Mix good and perfect releases with two strikes, then compare with another pitcher. Note how many balls reach a fielder. Check a fly out, a force and both team names on the final score. |
| 97 | Classic | Hit the wall against an ordinary center fielder. Watch for a cutoff and a safe first base. Compare a strong arm and a shallow grounder. Check the automatic run to first, then queue and cancel second. |
| 98 | Classic | With enough juice, let a liner drop. Tap Turbo twice during the run. Check that the runners speed up without jumping, the meter drops once, and the next batter starts without a boost. Repeat with Turbo bought before the pitch. |
| 99 | 3D | Throw from the outfield to first, then watch a relay. Track the baseball and ring from the hand through mid-flight to the receiver. Check the replay and confirm there is no jump from the pickup spot to the bag. |

## First-look UI review

Run this alongside the full games for changes to controls or setup. Show a
fresh reviewer each screen without notes, sound or Help. Before they tap,
record what they think is selected, what will happen, who it affects and
what they expect an unavailable control to do. Ask them to change one
default and undo it. Compare each prediction with what the game does.
Then try Help and spoken cues. Repeat with touch at a small screen size.

Record uncertainties even when the game finishes. For a time-sensitive
control, wait for the visible cue and allow time to react before tapping.
Check what the player sees immediately and follow the action to its result.

## Fresh-player pass

Give a tester only the goal of playing one game in each version. Keep this
checklist out of sight. Record where they hesitate, what they expect a tap to
do, which cues they notice and whether they recover without help. Compare
findings with the checklist after the session. Track new issues with their
own reproduction steps. A browser run cannot establish comprehension.

After each game, ask whether they want another turn and why. Record the
moment they would replay, the first confusing action and any stretches
without a decision. Retest reported problems on a revised build with a
fresh reviewer who has not seen the changes. Compare concrete examples
alongside ratings. Record use of clock stepping, mute or automation that
could change perceived difficulty, pace or personality.

Use the [playtest protocol](PROTOCOL.md) for testing with children and for
deciding whether a held feature can ship.
