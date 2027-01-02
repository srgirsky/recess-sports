import { Color, Group, InstancedMesh, Matrix4 } from 'three';
import { expect, it } from 'vitest';
import { TeamMarkers } from './TeamMarkers';
import { jerseyHex } from './materials/registry';

it('carries the team and role from the plate to the field in a single batch, including a change of sides', () => {
  const kids = new Map(['bat', 'arm', 'runner', 'bench', 'fan'].map(id => [id, { root: new Group() }]));
  kids.get('bench')!.root.visible = false;
  kids.get('runner')!.root.position.set(10, 0, 20);
  const teams = new Map([['bat', 2], ['arm', 4], ['runner', 2], ['bench', 4]]);
  const matchup = { batterId: 'bat', pitcherId: 'arm', defence: { arm: 'P' } };
  const markers = new TeamMarkers();
  expect(markers.children).toHaveLength(1);
  const batch = markers.children[0] as InstancedMesh;
  const read = () => Array.from({ length: batch.count }, (_, i) => {
    const color = new Color();
    batch.getColorAt(i, color);
    return [color.getHex(), batch.geometry.getAttribute('runner').getX(i)];
  });
  markers.paint(kids, teams, matchup, false);
  const top = [[jerseyHex(2), 1], [jerseyHex(4), 0]];
  expect(read()).toEqual(top);
  markers.paint(kids, teams, matchup, true);
  expect(read()).toEqual([...top, [jerseyHex(2), 1]]);
  const matrix = new Matrix4();
  batch.getMatrixAt(2, matrix);
  expect([matrix.elements[12], matrix.elements[14]]).toEqual([10, 20]);

  markers.paint(kids, teams, { batterId: 'arm', pitcherId: 'bat', defence: { bat: 'P' } }, false);
  expect(read()).toEqual([[jerseyHex(2), 0], [jerseyHex(4), 1]]);
});
