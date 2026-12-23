// Checks the real backend end to end, cleaning up after itself:
//   node --env-file=.env scripts/check-live.js     (needs FAMILY_LINK in .env)
import assert from 'node:assert/strict';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../js/config.js';
import { listTrips, saveTrip, deleteTrip, listCleanings, saveCleaning, deleteCleaning } from '../js/api.js';

const key = new URL(process.env.FAMILY_LINK).searchParams.get('k');
const headers = { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${SUPABASE_ANON_KEY}` };
const feed = (k = '') => fetch(`${SUPABASE_URL}/functions/v1/calendar${k && `?k=${k}`}`);
const trip = { arrive: '2030-01-02', depart: '2030-01-05', members: ['Ed'], guests: 1, guest_label: 'Check, test', note: '' };

for (const table of ['trips', 'app_secret', 'cleanings']) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*`, { headers });
  assert.ok([401, 403, 404].includes(r.status), `${table} is readable without the key: ${r.status}`);
}
for (const bad of ['wrong', '', null]) {
  await assert.rejects(listTrips(bad), { status: 403 });
  await assert.rejects(saveTrip(bad, trip), { status: 403 });
  await assert.rejects(listCleanings(bad), { status: 403 });
  await assert.rejects(saveCleaning(bad, { day: '2030-01-05', note: '' }), { status: 403 });
}
assert.equal((await feed()).status, 403);
assert.equal((await feed('wrong')).status, 403);

const before = (await listTrips(key)).length;
const saved = await saveTrip(key, trip);
let cleaning;
try {
  cleaning = await saveCleaning(key, { day: '2030-01-05', note: 'Check' });
  await assert.rejects(saveCleaning(key, { day: '2030-01-05', note: '' }), { status: 409 });
  assert.equal((await listTrips(key)).length, before + 1);
  await assert.rejects(deleteTrip('wrong', saved.id), { status: 403 });
  await assert.rejects(saveTrip(key, { ...trip, depart: trip.arrive }));
  assert.equal((await saveTrip(key, { ...trip, id: saved.id, guests: 3 })).guests, 3);
  const r = await feed(key);
  assert.match(r.headers.get('content-type'), /^text\/calendar/);
  const ics = (await r.text()).replace(/\r\n /g, '');
  assert.match(ics, /DTEND;VALUE=DATE:20300105\r\n/);
  assert.match(ics, /Ed \+ Check\\, test \(3 guests\)/);
  assert.match(ics, /Ski apartment: cleaners/);
  const dl = await fetch(`${SUPABASE_URL}/functions/v1/calendar?k=${key}&download=1`);
  assert.match(dl.headers.get('content-disposition'), /ski-apartment\.ics/);
} finally {
  await deleteTrip(key, saved.id);
  if (cleaning) await deleteCleaning(key, cleaning.id);
}
assert.equal((await listTrips(key)).length, before);
console.log('Live checks passed');
