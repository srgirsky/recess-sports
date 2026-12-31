import Phaser from 'phaser';
import { COLORS, HUD } from '../../config';
import { hitFromBox } from '../../ui/layout';
import { pill } from '../../ui/theme';
import { BOOST_LABEL } from './actionHints';

// A pitch can start after Phaser has collected this frame's interactive
// controls. Let the scene check newly painted boosts before handling a field
// tap. Phaser does the hit test, including camera, visibility and enabled state.
const pending = new WeakMap<Phaser.Scene, Map<Phaser.GameObjects.Container, () => void>>();

export function newBoostAt(
  scene: Phaser.Scene, pointer: Phaser.Input.Pointer, camera: Phaser.Cameras.Scene2D.Camera
): (() => void) | undefined {
  const buttons = pending.get(scene);
  if (!buttons?.size) return undefined;
  const [hit] = scene.input.manager.hitTest(pointer, [...buttons.keys()], camera);
  return buttons.get(hit);
}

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
  hitFromBox(container);
  const press = () => {
    if (armed) return;
    if (!activate()) {
      setText('⚡ NEED MORE JUICE');
      return;
    }
    armed = true;
    // In-place confirmation keeps the same target throughout a double tap.
    setText(active, COLORS.gold);
    scene.tweens.add({ targets: container, scale: 1.05, yoyo: true, repeat: 1, duration: 160 });
  };
  container.on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    press();
  });
  if (!pending.has(scene)) {
    pending.set(scene, new Map());
    scene.events.once(Phaser.Scenes.Events.PRE_UPDATE, () => pending.delete(scene));
  }
  pending.get(scene)!.set(container, press);
  return container;
}
