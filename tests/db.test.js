import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, KEY } from './helpers.js';

let db;
before(async () => { db = await freshDb(); });

const save = (o = {}) => {
  const t = { key: KEY, id: null, arrive: '2027-01-02', depart: '2027-01-09', members: ['Ed'], guests: 0, ...o };
  return db.query('select * from save_trip($1,$2,$3::text::date,$4::text::date,$5,$6,$7,$8)',
    [t.key, t.id, t.arrive, t.depart, t.members, t.guests, '', '']).then(r => r.rows[0]);
};
const list = async (key = KEY) => (await db.query('select * from list_trips($1)', [key])).rows;

test('the public role cannot touch the tables or key check directly', async () => {
  for (const sql of ['select * from trips', 'select * from app_secret', 'delete from trips',
    "update app_secret set key_hash = 'x'", "select require_key('x')"])
    await assert.rejects(db.query(sql), /permission denied/, sql);
});

test('every operation rejects a wrong or missing key', async () => {
  for (const key of ['wrong', '', null]) {
    await assert.rejects(list(key), { code: 'PT403' });
    await assert.rejects(save({ key }), { code: 'PT403' });
    await assert.rejects(db.query('select delete_trip($1, gen_random_uuid())', [key]), { code: 'PT403' });
  }
});

test('add, edit, delete round trip', async () => {
  const t = await save();
  assert.equal((await list()).length, 1);
  await save({ id: t.id, members: ['Ed', 'Katie', 'Ed'], guests: 2 });
  const [edited] = await list();
  assert.equal(edited.id, t.id);
  assert.deepEqual(edited.members, ['Ed', 'Katie']);
  await db.query('select delete_trip($1,$2)', [KEY, t.id]);
  assert.equal((await list()).length, 0);
  await assert.rejects(save({ id: t.id }), { code: 'PT404' });
});

test('guests-only and over-8 trips are allowed', async () => {
  assert.equal((await save({ members: [], guests: 9 })).guests, 9);
});

test('invalid trips are rejected by the database itself', async () => {
  await assert.rejects(save({ depart: '2027-01-02' }), /depart_after_arrive/);
  await assert.rejects(save({ members: [], guests: 0 }), /somebody_is_going/);
  await assert.rejects(save({ members: ['Bob'] }), /known_members/);
  await assert.rejects(save({ guests: -1 }), /sensible_guests/);
});

const clean = (day, o = {}) => db.query('select id, day::text, note from save_cleaning($1,$2,$3::text::date,$4)',
  [o.key === undefined ? KEY : o.key, o.id ?? null, day, o.note ?? '']).then(r => r.rows[0]);
const cleanings = async (key = KEY) => (await db.query('select id, day::text, note from list_cleanings($1)', [key])).rows;

test('cleanings are locked without the key', async () => {
  await assert.rejects(db.query('select * from cleanings'), /permission denied/);
  for (const key of ['wrong', null]) {
    await assert.rejects(cleanings(key), { code: 'PT403' });
    await assert.rejects(clean('2027-01-09', { key }), { code: 'PT403' });
    await assert.rejects(db.query('select delete_cleaning($1, gen_random_uuid())', [key]), { code: 'PT403' });
  }
});

test('cleanings: add, move, delete, and never two on one day', async () => {
  const a = await clean('2027-01-09', { note: '10am' });
  const b = await clean('2027-01-16');
  await assert.rejects(clean('2027-01-09'), { code: 'PT409' });
  await assert.rejects(clean('2027-01-09', { id: b.id }), { code: 'PT409' });
  await clean('2027-01-10', { id: a.id, note: '11am' });
  assert.deepEqual((await cleanings()).map(c => [c.day, c.note]), [['2027-01-10', '11am'], ['2027-01-16', '']]);
  await db.query('select delete_cleaning($1,$2)', [KEY, a.id]);
  await assert.rejects(clean('2027-01-11', { id: a.id }), { code: 'PT404' });
  assert.equal((await cleanings()).length, 1);
});
