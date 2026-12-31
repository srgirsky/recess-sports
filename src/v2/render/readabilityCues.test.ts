import { describe, expect, it } from 'vitest';
import {
  SHADOW_MAX_SCALE,
  activeFielderCue,
  ballShadowCue,
  BALL_PRESENCE_MAX_SCALE,
  BALL_PRESENCE_REF_FT,
  BALL_DRAW_RADIUS_FT,
  bagTargetFeet,
  LIVE_BALL_MIN_DIAMETER_PX,
  ballPresenceCue,
} from './readabilityCues';

describe('ballShadowCue', () => {
  it('tracks the ball on the ground during pitches and live plays', () => {
    expect(ballShadowCue({ x: 12, y: 4, z: 38 }, 'pitch')).toMatchObject({
      visible: true,
      x: 12,
      z: 38,
    });
    expect(ballShadowCue({ x: -9, y: 0, z: 84 }, 'live')).toMatchObject({
      visible: true,
      x: -9,
      z: 84,
      scale: 1,
    });
  });

  it('grows with height but never becomes a landing-zone assist', () => {
    const low = ballShadowCue({ x: 0, y: 3, z: 0 }, 'live');
    const high = ballShadowCue({ x: 0, y: 300, z: 0 }, 'live');
    expect(high.scale).toBeGreaterThan(low.scale);
    expect(high.scale).toBe(SHADOW_MAX_SCALE);
  });

  it('stays out of menus and between-pitch staging', () => {
    expect(ballShadowCue({ x: 0, y: 3, z: 0 }, 'between').visible).toBe(false);
    expect(ballShadowCue({ x: 0, y: 3, z: 0 }, 'live', false).visible).toBe(false);
  });
});

describe('activeFielderCue', () => {
  const play = {
    active: 1,
    fielders: [{ p: { x: -8, z: 55 } }, { p: { x: 22, z: 91 } }],
  };

  it('marks exactly the fielder receiving human steering', () => {
    expect(activeFielderCue(play, true)).toEqual({
      visible: true,
      x: 22,
      z: 91,
      scale: 1,
    });
  });

  it('does not imply control on CPU or batting-side plays', () => {
    expect(activeFielderCue(play, false).visible).toBe(false);
    expect(activeFielderCue(play, true, false).visible).toBe(false);
    expect(activeFielderCue(null, true).visible).toBe(false);
  });
});

it('expands distant base targets while keeping grass between adjacent bags', () => {
  const view = { verticalFovDeg: 46, viewportHeightPx: 480 };
  expect(bagTargetFeet(110, 5, view)).toBe(14); // transition from the pitch camera
  expect(bagTargetFeet(90, 72, view)).toBe(14);
  expect(bagTargetFeet(260, 146, view)).toBeGreaterThan(18);
  expect(bagTargetFeet(330, 90, { ...view, viewportHeightPx: 320 })).toBeLessThan(25);
});

describe('ballPresenceCue', () => {
  const eye = { x: 0, y: 5, z: -18 };

  it('keeps a live ball readable through deep-camera cuts and phone resizing', () => {
    for (const height of [320, 390, 720, 1440]) {
      for (const fov of [32, 46, 60]) {
        for (const distance of [50, 150, 300, 450]) {
          const ball = { x: 0, y: 5, z: eye.z + distance };
          const cue = ballPresenceCue(ball, eye, 'live', true, {
            verticalFovDeg: fov, viewportHeightPx: height,
          });
          const diameter = BALL_DRAW_RADIUS_FT * cue.scale * height
            / (distance * Math.tan(fov * Math.PI / 360));
          expect(diameter).toBeGreaterThanOrEqual(LIVE_BALL_MIN_DIAMETER_PX - 1e-8);
          expect(ballPresenceCue(ball, eye, 'live', false, {
            verticalFovDeg: fov, viewportHeightPx: height,
          }).scale).toBe(1);
        }
      }
    }
  });

  it('keeps a pitch visible against the helmet even on short screens', () => {
    for (const viewportHeightPx of [320, 480, 720]) {
      for (const distance of [17, 35, 62]) {
        const ball = { ...eye, z: eye.z + distance };
        const view = { verticalFovDeg: 34, viewportHeightPx };
        const { scale } = ballPresenceCue(ball, eye, 'pitch', true, view);
        const pixels = BALL_DRAW_RADIUS_FT * scale * viewportHeightPx /
          (distance * Math.tan(17 * Math.PI / 180));
        expect(pixels).toBeGreaterThanOrEqual(13.99);
        expect(ballPresenceCue(ball, eye, 'pitch', false, view).scale).toBe(1);
      }
    }
  });

  it('leaves a close ball honest and grows a far one', () => {
    const near = ballPresenceCue({ x: 0, y: 5, z: -10 }, eye, 'pitch');
    expect(near.scale).toBeCloseTo(1, 5);
    const far = ballPresenceCue({ x: 0, y: 5, z: 24 }, eye, 'pitch');
    expect(far.scale).toBeCloseTo(42 / BALL_PRESENCE_REF_FT, 5);
  });

  it('caps before the ball reads as a beach ball', () => {
    const deep = ballPresenceCue({ x: 0, y: 5, z: 300 }, eye, 'live');
    expect(deep.scale).toBe(BALL_PRESENCE_MAX_SCALE);
  });

  it('is a gameplay cue only: honest at rest and on review surfaces', () => {
    expect(ballPresenceCue({ x: 0, y: 5, z: 46 }, eye, 'windup').scale).toBe(1);
    expect(ballPresenceCue({ x: 0, y: 5, z: 46 }, eye, 'between').scale).toBe(1);
    expect(ballPresenceCue({ x: 0, y: 5, z: 46 }, eye, 'pitch', false).scale).toBe(1);
  });
});
