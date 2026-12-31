import Phaser from 'phaser';
import { COLORS, HUD } from '../../config';
import { hitFromBox } from '../../ui/layout';
import { pill } from '../../ui/theme';
import { BOOST_LABEL } from './actionHints';

/** Keep every boost, including the confirmation, in the left rail.
 * Arming a boost must never decorate the pitch target or cost a swing. */
export function boostButton(
  scene: Phaser.Scene,
  y: number,
  kind: keyof typeof BOOST_LABEL,
  armed: boolean,
  activate: () => boolean,
): Phaser.GameObjects.Container {
  const [ready, active] = BOOST_LABEL[kind];
  const { container, setText } = pill(scene, HUD.SPEND_COL.X, y, armed ? active : ready, {
    fill: armed ? COLORS.gold : COLORS.cream,
    minW: 204, maxW: 204, fontSize: 16,
  });
  // Phaser registers a new target at PRE_UPDATE. A chip created by a
  // timer later in this tick must wait for that pass before it is painted.
  hitFromBox(container);
  container.setVisible(false);
  scene.events.once(Phaser.Scenes.Events.PRE_UPDATE, () => {
    if (container.active) container.setVisible(true);
  });
  container.on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    if (armed) return;
    if (!activate()) {
      setText('⚡ NEED MORE JUICE');
      return;
    }
    armed = true;
    // In-place confirmation keeps the same target throughout a double tap.
    setText(active, COLORS.gold);
    scene.tweens.add({ targets: container, scale: 1.05, yoyo: true, repeat: 1, duration: 160 });
  });
  return container;
}
