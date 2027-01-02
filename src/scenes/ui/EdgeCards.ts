// ---------------------------------------------------------------------------
// Backyard-style labeled action cards stacked on the RIGHT screen edge — the
// shared factory behind the pitch-select stack (mound) and the swing-type
// stack (batting). Pure view: cards report taps via onSelect and restyle via
// setSelected; the caller owns all game meaning. Geometry in config.HUD.CARDS.
// Every card stops propagation — GameScene's scene-level tap swings/throws.
// ---------------------------------------------------------------------------

import Phaser from 'phaser';
import { COLORS, HUD } from '../../config';
import { hitFromBox } from '../../ui/layout';
import { panel, pill, FONT } from '../../ui/theme';

export interface CardDef {
  id: string;
  /** Big emoji on the card's left. */
  icon: string;
  /** Short word label (FAST, SLOW, BIG...). */
  label: string;
  /** Short in-place hint, visible without hovering. */
  tip?: string;
  /** Small bottom-right badge, e.g. a juice cost ('⚡60'). */
  sub?: string;
  /** Locked cards can explain their cost but cannot be selected. */
  locked?: boolean;
  /** Extra 8px gap above this card (groups base pitches vs specials). */
  gapBefore?: boolean;
}

export interface CardStack {
  destroy(): void;
  setSelected(id: string): void;
  /** Hide after a swing while keeping the choice for the next pitch. */
  setVisible(v: boolean): void;
}

export function makeCardStack(
  scene: Phaser.Scene,
  opts: {
    cards: CardDef[];
    selectedId?: string;
    /** Initial cards stay in sight. More reveals the advanced group. */
    moreFrom?: number;
    moreLabel?: string;
    /** Also fold secondary controls outside the card stack, such as Walk. */
    onExpand?: (expanded: boolean) => void;
    onLocked?: (id: string) => void;
    onSelect: (id: string) => void;
    pin: <T extends Phaser.GameObjects.GameObject>(o: T) => T;
  }
): CardStack {
  const { X, W, H, GAP, TOP_Y } = HUD.CARDS;
  const root = scene.add.container(0, 0).setDepth(94);
  let selected = opts.selectedId;
  const restyles: Array<() => void> = [];

  const cards: Phaser.GameObjects.Container[] = [];
  let y = TOP_Y;
  for (const def of opts.cards) {
    if (def.gapBefore) y += 8;
    const card = panel(scene, X, y, W, H, {
      fill: COLORS.cream,
      radius: 14,
      strokeWidth: 4,
      shadowAlpha: 0.15,
    });
    const icon = scene.add.text(-58, 0, def.icon, { fontSize: '22px' }).setOrigin(0.5);
    const label = scene.add
      .text(-40, 0, def.tip ? [def.label, def.tip] : def.label, {
        fontFamily: FONT, fontSize: def.tip ? '15px' : '16px', color: '#14202e', fontStyle: '700',
      })
      .setOrigin(0, 0.5);
    const labelW = W / 2 - label.x - (def.sub ? 43 : 10);
    label.setScale(Math.min(1, labelW / label.width));
    card.add([icon, label]);
    if (def.sub) {
      card.add(
        scene.add
          .text(W / 2 - 8, H / 2 - 6, def.sub, { fontFamily: FONT, fontSize: '11px', color: '#5a6672', fontStyle: '700' })
          .setOrigin(1, 1)
      );
    }
    if (def.locked) {
      card.setAlpha(0.72);
      // Locked is still a real target, so a tap explains the cost instead
      // of reaching the field behind the card.
      hitFromBox(card, { padY: -2 });
      card.on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        opts.onLocked?.(def.id);
      });
      card.add(scene.add.text(W / 2 - 26, -H / 2 + 12, '🔒', { fontSize: '13px' }).setOrigin(0.5));
    } else {
      // Repaint the panel graphics gold/cream on selection change.
      const gfx = card.getAt(0) as Phaser.GameObjects.Graphics;
      const paint = (fill: number) => {
        gfx.clear();
        gfx.fillStyle(0x26333f, 0.15);
        gfx.fillRoundedRect(-W / 2, -H / 2 + 7, W, H, 14);
        gfx.fillStyle(fill, 1);
        gfx.fillRoundedRect(-W / 2, -H / 2, W, H, 14);
        gfx.lineStyle(4, 0x26333f, 1);
        gfx.strokeRoundedRect(-W / 2, -H / 2, W, H, 14);
      };
      const restyle = () => {
        const sel = def.id === selected;
        // Opaque either way — translucent cards let the fielders bleed through.
        paint(sel ? COLORS.gold : COLORS.cream);
        scene.tweens.killTweensOf(card); // a stale pick-pop must not fight this scale
        card.setScale(sel ? 1.06 : 1);
      };
      restyles.push(restyle);
      restyle();
      // Phaser adds a sized container's display origin before hit testing.
      // Use the published box, trimming shadow bleed between adjacent rows.
      hitFromBox(card, { padY: -2 });
      card.on(
        'pointerdown',
        (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
          e.stopPropagation();
          selected = def.id;
          for (const r of restyles) r();
          // BB2001-style pick flourish: the card pops and its art wiggles.
          // Taps only — programmatic setSelected stays quiet.
          scene.tweens.killTweensOf([card, icon]);
          icon.setAngle(0);
          scene.tweens.add({ targets: card, scale: { from: 1.22, to: 1.06 }, duration: 190, ease: 'Back.out' });
          scene.tweens.add({ targets: icon, angle: -14, duration: 70, yoyo: true, repeat: 2, ease: 'Sine.inOut' });
          opts.onSelect(def.id);
        }
      );
    }
    cards.push(card);
    root.add(card);
    y += GAP;
  }

  const moreFrom = opts.moreFrom;
  if (moreFrom !== undefined && (moreFrom < cards.length || opts.onExpand)) {
    let expanded = false;
    const openLabel = (opts.moreLabel ?? 'MORE') + ' ▾';
    const width = opts.moreLabel ? W : 112;
    const more = pill(scene, X, TOP_Y - GAP, openLabel, {
      minW: width, maxW: width, fontSize: opts.moreLabel ? 16 : 18, fill: COLORS.cream,
    });
    root.add(more.container);
    const arrange = () => {
      opts.onExpand?.(expanded);
      let index = 0;
      for (const [i, card] of cards.entries()) {
        const visible = expanded || i < moreFrom || opts.cards[i].id === selected;
        card.setVisible(visible);
        if (visible) card.setY(TOP_Y + index++ * GAP + (i >= moreFrom ? 8 : 0));
      }
    };
    hitFromBox(more.container);
    more.container.on('pointerdown', (_p: unknown, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
      e.stopPropagation();
      expanded = !expanded;
      more.setText(expanded ? 'CLOSE ▴' : openLabel, expanded ? COLORS.gold : COLORS.cream);
      arrange();
    });
    restyles.push(arrange);
    arrange();
  }
  opts.pin(root);
  return {
    destroy: () => root.destroy(),
    setVisible: (v: boolean) => {
      root.setVisible(v);
    },
    setSelected(id: string) {
      selected = id;
      for (const r of restyles) r();
    },
  };
}
