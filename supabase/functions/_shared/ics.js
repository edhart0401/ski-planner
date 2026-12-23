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

export function buildIcs(trips) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ski planner//EN', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', 'X-WR-CALNAME:Ski apartment',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
  ];
  for (const t of trips) {
    lines.push('BEGIN:VEVENT', `UID:${t.id}@ski-planner`, `DTSTAMP:${stamp(t.updated_at)}`,
      `LAST-MODIFIED:${stamp(t.updated_at)}`,
      `DTSTART;VALUE=DATE:${compact(t.arrive)}`, `DTEND;VALUE=DATE:${compact(t.depart)}`,
      `SUMMARY:${escapeText('Ski apartment: ' + describeWho(t))}`, 'TRANSP:TRANSPARENT');
    if (t.note) lines.push(`DESCRIPTION:${escapeText(t.note)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
