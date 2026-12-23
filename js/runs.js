// Turns trips into the coloured "runs" drawn across one calendar week.
// A run goes from the middle of the arrival day to the middle of the departure day,
// so a changeover day shows one stay ending and the next beginning.
import { FAMILY, addDays } from './occupancy.js';

const dayIndex = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

function clip(weekStart, arrive, depart) {
  const from = dayIndex(weekStart, arrive) + 0.5;
  const to = dayIndex(weekStart, depart) + 0.5;
  if (to <= 0 || from >= 7) return null;
  return { from: Math.max(0, from), to: Math.min(7, to), starts: from > 0, ends: to < 7 };
}

function mergeStays(stays) {
  const out = [];
  for (const s of [...stays].sort((a, b) => a.arrive.localeCompare(b.arrive))) {
    const last = out.at(-1);
    if (last && s.arrive <= last.depart) { if (s.depart > last.depart) last.depart = s.depart; }
    else out.push({ arrive: s.arrive, depart: s.depart });
  }
  return out;
}

/** Lanes, top to bottom: [{ who, segments: [{ from, to, starts, ends, label }] }] */
export function weekLanes(trips, weekStart) {
  const end = addDays(weekStart, 7);
  const here = trips.filter(t => t.arrive < end && t.depart >= weekStart);
  const lanes = [];
  for (const who of FAMILY) {
    const segments = mergeStays(here.filter(t => t.members.includes(who)))
      .map(s => clip(weekStart, s.arrive, s.depart)).filter(Boolean)
      .map(s => ({ ...s, label: who[0] }));
    if (segments.length) lanes.push({ who, segments });
  }
  // Separate guest parties stay separate; each takes the first lane that is clear.
  const guestLanes = [];
  for (const t of here.filter(t => t.guests > 0).sort((a, b) => a.arrive.localeCompare(b.arrive))) {
    const seg = clip(weekStart, t.arrive, t.depart);
    if (!seg) continue;
    seg.label = String(t.guests);
    let lane = guestLanes.find(l => l.segments.at(-1).to <= seg.from);
    if (!lane) guestLanes.push(lane = { who: 'Guests', segments: [] });
    lane.segments.push(seg);
  }
  return [...lanes, ...guestLanes];
}

/** Monday-first weeks covering a month: arrays of 7 ISO dates. */
export function monthWeeks(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
  let day = addDays(first.toISOString().slice(0, 10), -((first.getUTCDay() + 6) % 7));
  const weeks = [];
  while (day <= last) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
    day = addDays(day, 7);
  }
  return weeks;
}
