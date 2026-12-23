import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, nightsOf, headcount, occupancyByNight, nightsOverCapacity, validateTrip,
} from '../js/occupancy.js';

const trip = (arrive, depart, members = [], guests = 0, id = 'x') =>
  ({ id, arrive, depart, members, guests });

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // leap year
});

test('addDays is immune to DST changes (late March)', () => {
  assert.equal(addDays('2027-03-27', 1), '2027-03-28');
  assert.equal(addDays('2027-03-28', 1), '2027-03-29');
});

test('nightsOf excludes the departure day', () => {
  assert.deepEqual(nightsOf(trip('2027-01-02', '2027-01-05')), ['2027-01-02', '2027-01-03', '2027-01-04']);
});

test('nightsOf a one-night stay is a single night', () => {
  assert.deepEqual(nightsOf(trip('2027-01-02', '2027-01-03')), ['2027-01-02']);
});

test('headcount counts members and guests', () => {
  assert.equal(headcount(trip('2027-01-01', '2027-01-02', ['Ed', 'Tom'], 3)), 5);
  assert.equal(headcount(trip('2027-01-01', '2027-01-02', [], 4)), 4);
});

test('changeover day is not double counted', () => {
  const occ = occupancyByNight([
    trip('2027-01-01', '2027-01-04', ['Will', 'Charlotte'], 0, 'a'),
    trip('2027-01-04', '2027-01-06', [], 6, 'b'),
  ]);
  assert.equal(occ.get('2027-01-03').count, 2);
  assert.equal(occ.get('2027-01-04').count, 6);
  assert.deepEqual(occ.get('2027-01-04').tripIds, ['b']);
  assert.equal(occ.has('2027-01-06'), false);
});

test('overlapping trips sum and over-capacity nights are reported', () => {
  const trips = [
    trip('2027-02-01', '2027-02-08', ['Will', 'Charlotte', 'Tom', 'Ed', 'Katie'], 0, 'a'),
    trip('2027-02-05', '2027-02-07', [], 4, 'b'),
  ];
  const occ = occupancyByNight(trips);
  assert.equal(occ.get('2027-02-04').count, 5);
  assert.equal(occ.get('2027-02-05').count, 9);
  assert.deepEqual(nightsOverCapacity(occ, 8), ['2027-02-05', '2027-02-06']);
});

test('exactly at capacity is not over', () => {
  const occ = occupancyByNight([trip('2027-02-01', '2027-02-02', ['Ed'], 7)]);
  assert.deepEqual(nightsOverCapacity(occ, 8), []);
});

test('validateTrip accepts guests-only trips', () => {
  assert.deepEqual(validateTrip(trip('2027-01-01', '2027-01-03', [], 2)), []);
});

test('validateTrip rejects bad input with readable reasons', () => {
  assert.ok(validateTrip(trip('', '2027-01-03', ['Ed'])).length > 0);
  assert.ok(validateTrip(trip('2027-01-03', '2027-01-03', ['Ed'])).some(e => /after/.test(e)));
  assert.ok(validateTrip(trip('2027-01-01', '2027-01-03', [], 0)).some(e => /who/i.test(e)));
  assert.ok(validateTrip(trip('2027-01-01', '2027-01-03', ['Bob'])).some(e => /Bob/.test(e)));
  assert.ok(validateTrip(trip('2027-01-01', '2027-01-03', [], -1)).length > 0);
});
