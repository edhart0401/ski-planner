import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, escapeText, foldLine } from '../supabase/functions/_shared/ics.js';

const base = {
  id: '11111111-2222-3333-4444-555555555555',
  arrive: '2027-01-02', depart: '2027-01-09',
  members: ['Will', 'Tom'], guests: 0, guest_label: '', note: '',
  updated_at: '2026-12-23T15:00:00.123+00:00',
};
const unfold = s => s.replace(/\r\n /g, '');

test('escapes the characters RFC 5545 requires', () => {
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('folds to at most 75 octets without splitting characters', () => {
  const line = 'SUMMARY:' + 'é🎿x'.repeat(40);
  const folded = foldLine(line);
  for (const l of folded.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
  assert.equal(unfold(folded), line);
});

test('uses all-day dates with DTEND = departure day (exclusive)', () => {
  const ics = buildIcs([base]);
  assert.match(ics, /DTSTART;VALUE=DATE:20270102\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270109\r\n/);
});

test('UID is stable when a trip is edited', () => {
  const uid = s => s.match(/UID:(.*)\r\n/)[1];
  assert.equal(uid(buildIcs([base])), uid(buildIcs([{ ...base, arrive: '2027-01-03' }])));
});

test('summary names family and guests', () => {
  assert.match(unfold(buildIcs([base])), /SUMMARY:Ski apartment: Will\\, Tom\r\n/);
  assert.match(unfold(buildIcs([{ ...base, guests: 1 }])), /Will\\, Tom \+ 1 guest\r\n/);
  assert.match(unfold(buildIcs([{ ...base, members: [], guests: 4, guest_label: 'The Smiths' }])),
    /SUMMARY:Ski apartment: The Smiths \(4 guests\)\r\n/);
});

test('empty calendar is still a valid calendar; only CRLF line endings', () => {
  const ics = buildIcs([]);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(/[^\r]\n/.test(buildIcs([{ ...base, note: 'x\r\ny' }])), false);
});

test('cleanings are one-day events alongside trips', () => {
  const ics = unfold(buildIcs([base], [{ id: 'c1', day: '2027-01-31', note: '10am, keys', updated_at: base.updated_at }]));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(ics, /DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201\r\nSUMMARY:Ski apartment: cleaners\r\n/);
  assert.match(ics, /DESCRIPTION:10am\\, keys\r\n/);
});
