import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekLanes, monthWeeks } from '../js/runs.js';

const MON = '2027-01-04';
const trip = (arrive, depart, members, guests = 0) => ({ arrive, depart, members, guests });

test('a run spans mid-arrival to mid-departure', () => {
  const [lane] = weekLanes([trip('2027-01-05', '2027-01-08', ['Ed'])], MON);
  assert.deepEqual(lane, { who: 'Ed', segments: [{ from: 1.5, to: 4.5, starts: true, ends: true, label: 'E' }] });
});

test('a run is clipped at both week edges', () => {
  const [lane] = weekLanes([trip('2027-01-01', '2027-01-20', ['Tom'])], MON);
  assert.deepEqual(lane.segments[0], { from: 0, to: 7, starts: false, ends: false, label: 'T' });
});

test('departing on Monday still shows that morning, and arriving next Monday does not show', () => {
  assert.equal(weekLanes([trip('2027-01-01', MON, ['Ed'])], MON)[0].segments[0].to, 0.5);
  assert.deepEqual(weekLanes([trip('2027-01-11', '2027-01-12', ['Ed'])], MON), []);
});

test('back-to-back trips by one person join; guest changeovers share a lane; overlaps do not', () => {
  const a = weekLanes([trip(MON, '2027-01-06', ['Ed']), trip('2027-01-06', '2027-01-08', ['Ed'])], MON);
  assert.equal(a[0].segments.length, 1);
  assert.equal(weekLanes([trip(MON, '2027-01-06', [], 2), trip('2027-01-06', '2027-01-08', [], 3)], MON).length, 1);
  assert.equal(weekLanes([trip(MON, '2027-01-07', [], 2), trip('2027-01-06', '2027-01-08', [], 3)], MON).length, 2);
});

test('monthWeeks starts on Monday and covers the month', () => {
  const w = monthWeeks(2027, 1); // February 2027 starts on a Monday
  assert.equal(w.length, 4);
  assert.equal(w[0][0], '2027-02-01');
  assert.equal(w[3][6], '2027-02-28');
  assert.equal(monthWeeks(2027, 0)[0][0], '2026-12-28');
});
