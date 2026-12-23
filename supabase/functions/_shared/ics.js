// Pure iCalendar (RFC 5545) builder. No Deno/Node APIs, so it is testable anywhere.

export function escapeText(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

// Lines may be at most 75 octets; continuations start with a space.
export function foldLine(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '', size = 0;
  for (const ch of line) { // iterates code points, so emoji are never split
    const n = enc.encode(ch).length;
    if (size + n > 75) { out.push(cur); cur = ' '; size = 1; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

const compact = iso => iso.replace(/-/g, '');
const stamp = ts => new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function describeWho(t) {
  const n = t.guests || 0;
  const count = `${n} guest${n === 1 ? '' : 's'}`;
  const guests = n === 0 ? '' : t.guest_label ? `${t.guest_label} (${count})` : count;
  return [t.members.join(', '), guests].filter(Boolean).join(' + ');
}

const nextDay = iso => new Date(Date.parse(iso) + 864e5).toISOString().slice(0, 10);

function event({ id, start, end, summary, note, updated_at }) {
  const lines = ['BEGIN:VEVENT', `UID:${id}@ski-planner`, `DTSTAMP:${stamp(updated_at)}`,
    `LAST-MODIFIED:${stamp(updated_at)}`,
    `DTSTART;VALUE=DATE:${compact(start)}`, `DTEND;VALUE=DATE:${compact(end)}`,
    `SUMMARY:${escapeText(summary)}`, 'TRANSP:TRANSPARENT'];
  if (note) lines.push(`DESCRIPTION:${escapeText(note)}`);
  return [...lines, 'END:VEVENT'];
}

export function buildIcs(trips, cleanings = []) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ski planner//EN', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', 'X-WR-CALNAME:Ski apartment',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
    ...trips.flatMap(t => event({ ...t, start: t.arrive, end: t.depart, summary: `Ski apartment: ${describeWho(t)}` })),
    ...cleanings.flatMap(c => event({ ...c, start: c.day, end: nextDay(c.day), summary: 'Ski apartment: cleaners' })),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
