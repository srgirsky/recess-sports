// One skyline for the picker, the plate and the wide field. A 960 × 150
// illustration above the fence cap. Each building is anchored to the local
// fence height, but its windows and roof remain level even on a short porch.
// All variation is deterministic, including the beat that follows a live hit.
import type Phaser from 'phaser';
import type { VenueDef } from '../data/venues';

type Look = VenueDef['look'];
type Ink = Phaser.GameObjects.Graphics;
const cream = 0xfff2cb;
const slate = 0x314b62;
const red = 0xe55240;
const gold = 0xffcf47;

export function paintBallpark(
  g: Ink, look: Look, left: number, width: number, cap: (x: number) => number,
  height: number, impactX = 0, beat = 0
): void {
  const scale = width / 960;
  const x = (u: number) => left + u * scale;
  const lift = (u: number) => beat * Math.max(0, 1 - Math.abs(x(u) - impactX) / (width * 0.55));
  // The sea horizon stays level above the curved wooden fence. Let the
  // water continue behind the fence so a boat never appears above the sea.
  const sea = look.landmark === 'castle' ? cap(x(480)) : undefined;
  const y = (u: number, v: number) => (sea ?? cap(x(u))) - v * height / 150;
  const rect = (u: number, v: number, w: number, h: number, color: number) =>
    g.fillStyle(color).fillRect(x(u), y(u, v), w * scale, h * height / 150);
  const disk = (u: number, v: number, r: number, color: number) =>
    g.fillStyle(color).fillEllipse(x(u), y(u, v), 2 * r * scale, r * height / 75);
  const tri = (a: number, b: number, c: number, d: number, e: number, f: number, color: number) =>
    g.fillStyle(color).fillTriangle(x(a), y(a, b), x(c), y(c, d), x(e), y(e, f));
  const line = (a: number, b: number, c: number, d: number, color: number, w = 3) =>
    g.lineStyle(w * scale, color).lineBetween(x(a), y(a, b), x(c), y(c, d));
  function pennant(u: number, v: number) {
    line(u, v, u, v + 32, slate);
    tri(u, v + 32, u + 30, v + 23 + 11 * lift(u), u, v + 15, red);
  }
  function tree(u: number, v: number, r: number, apples = false) {
    rect(u - 4, v, 8, v + 3, 0x77553e);
    disk(u, v, r, 0x32694d);
    disk(u - r * 0.45, v + 4, r * 0.76, 0x50934e);
    disk(u + 2, v + r * 0.58, r * 0.7, 0x79b84e);
    if (apples) {
      for (const i of [-1, 0, 1]) {
        const h = v + (i === 0 ? 16 : -2) - (i === 1 ? lift(u) * 27 : 0);
        disk(u + i * 16, h, 5, 0xc5362d);
        disk(u + i * 16 - 1, h + 1, 3, 0xff7052);
      }
    }
  }
  function windows(u: number, v: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = u + i * 23;
      rect(a, v, 15, 19, slate);
      rect(a + 2, v - 2, 11, 13, lift(a) > 0.42 ? gold : 0x9ed2dc);
      rect(a + 6, v - 1, 2, 15, cream);
      rect(a - 2, v - 17, 19, 3, cream);
    }
  }
  switch (look.landmark) {
    case 'grandstand':
      for (const a of [70, 850]) {
        rect(a + 18, 94, 7, 104, slate);
        rect(a - 9, 117, 60, 36, slate);
        for (let i = 0; i < 8; i++) disk(a + (i % 4) * 14, 106 - 15 * (i >> 2), 5, lift(a) > 0.28 ? 0xffffff : gold);
      }
      for (const u of [144, 342, 540]) {
        rect(u, 69, 196, 80, slate);
        for (let j = 0; j < 12; j++) {
          rect(u + j * 16, 78, 16, 12, j % 2 ? red : cream);
          tri(u + j * 16, 66, u + j * 16 + 16, 66, u + j * 16 + 8, 59, j % 2 ? red : cream);
          const pos = u + j * 16 + 8;
          const jump = lift(pos) * (j % 2 ? 20 : 12);
          rect(pos - 5, 27 + jump, 10, 28, [red, gold, 0x489ee8][j % 3]);
          disk(pos, 32 + jump, 6, j % 3 ? cream : 0xbf7f55);
        }
        pennant(u + 92, 78);
      }
      break;
    case 'backyard':
      for (let i = 0; i < 15; i++) tree(18 + 68 * i, 20 + (i % 3) * 9, 36);
      for (const [u, h, paint] of [[115, 70, 0xf1c281], [420, 56, 0x8ad0c0], [730, 74, cream]]) {
        rect(u, h, 126, h + 12, paint);
        rect(u + 88, h + 37, 16, 39, 0x945447);
        tri(u - 12, h, u + 63, h + 42, u + 138, h, 0xa6473f);
        line(u - 11, h, u + 63, h + 42, cream, 5);
        windows(u + 12, h - 12, 5);
        disk(u + 63, h + 13, 7, cream);
      }
      for (const u of [275, 578]) {
        for (const post of [u, u + 118]) rect(post - 2, 77, 4, 80, 0x704637);
        line(u, 70, u + 118, 70, slate, 2);
        for (let j = 0; j < 4; j++) {
          const a = u + 8 + j * 28;
          const swing = lift(a) * 21;
          tri(a, 70, a + 19, 70, a + 19 + swing, 39, [cream, red, gold, 0x73c7ec][j]);
          tri(a, 70, a + 19 + swing, 39, a + swing, 39, [cream, red, gold, 0x73c7ec][j]);
        }
      }
      break;
    case 'school':
      for (let i = 0; i < 16; i++) rect(60 * i, 52 + (i * 43) % 68, 61, 55 + (i * 43) % 68, i % 2 ? 0x829aad : 0x63819c);
      for (const u of [0, 335, 690]) {
        rect(u, 82, 270, 92, 0xb95843);
        rect(u, 88, 270, 8, slate);
        for (const v of [71, 35]) windows(u + 13, v, 11);
      }
      // Rooftop water tank and two hoops with nets that kick on a hit.
      for (const u of [192, 755]) {
        rect(u - 4, 65, 8, 72, slate);
        rect(u - 41, 74, 82, 53, slate);
        rect(u - 37, 70, 74, 45, cream);
        rect(u - 17, 52, 34, 22, red);
        rect(u - 14, 49, 28, 16, cream);
        for (let i = -2; i <= 2; i++) line(u + i * 8, 31, u + i * 5 + lift(u) * 16, 9 + lift(u) * 9, cream, 2);
        rect(u - 20, 33, 40, 6, 0xff642d);
      }
      for (const a of [460, 503]) rect(a, 94, 4, 14, slate);
      rect(456, 130, 55, 39, 0x82574c);
      tri(449, 128, 483, 148, 517, 128, slate);
      for (const v of [98, 120]) rect(454, v, 59, 4, slate);
      break;
    case 'castle':
      rect(0, 51, 960, 104, 0x47bfc6);
      for (let i = 0; i < 28; i++) rect(i * 36, 40 - i % 5 * 8, 21, 3, 0xaff5df);
      for (const u of [104, 675]) {
        rect(u, 59, 170, 94, 0xe5ae5b);
        for (const off of [0, 66, 132]) {
          const a = u + off, h = off === 66 ? 115 : 81;
          rect(a, h, 41, h + 35, 0xffd783);
          rect(a + 30, h, 11, h + 35, 0xd38c4c);
          for (let i = 0; i < 3; i++) rect(a + 15 * i, h + 10, 11, 12, 0xffd783);
          disk(a + 19, h - 19, 7, 0x986142);
          rect(a + 12, h - 19, 14, 13, 0x986142);
          if (off === 66) pennant(a + 19, h);
        }
      }
      for (const u of [338, 528]) {
        const bob = 8 * lift(u);
        tri(u, 52 + bob, u + 76, 52 + bob, u + 58, 37 + bob, 0xb3503d);
        tri(u + 37, 55 + bob, u + 37, 108 + bob, u + 3, 55 + bob, cream);
        tri(u + 41, 55 + bob, u + 41, 91 + bob, u + 70, 55 + bob, gold);
      }
      break;
    case 'barn':
      for (const u of [140, 520, 850]) tri(u - 300, 0, u, 95, u + 300, 0, 0x9fc669);
      disk(649, 106, 27, slate);
      rect(622, 106, 54, 117, 0xbcbfae);
      for (let i = 0; i < 18; i++) tree(18 + 56 * i, 27 + (i % 3) * 9, 29, true);
      rect(685, 76, 140, 82, 0xc14d36);
      tri(668, 76, 755, 124, 842, 76, 0x993d34);
      line(668, 76, 755, 124, cream, 6);
      line(755, 124, 842, 76, cream, 6);
      rect(724, 57, 62, 59, 0x903a30);
      line(724, 57, 786, 0, cream, 5);
      line(786, 57, 724, 0, cream, 5);
      windows(748, 97, 1);
      // Windmill blades spin a quarter turn when the ball hits the ground.
      tri(130, 0, 152, 88, 174, 0, 0x844737);
      for (let j = 0; j < 4; j++) {
        const t = j * Math.PI / 2 + 0.35 + lift(152) * 1.57;
        tri(152, 88, 152 + 54 * Math.cos(t), 88 + 54 * Math.sin(t),
          152 + 53 * Math.cos(t + 0.38), 88 + 53 * Math.sin(t + 0.38), cream);
      }
      disk(152, 88, 7, red);
      break;
  }
}
