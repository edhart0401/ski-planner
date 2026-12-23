// Pure occupancy logic. Dates are 'YYYY-MM-DD' strings throughout.
// A trip occupies the NIGHTS arrive .. depart-1; the departure day is a changeover
// and is not counted (matches ICS all-day events, where DTEND is exclusive).

export const FAMILY = ['Will', 'Charlotte', 'Tom', 'Ed', 'Katie'];
export const CAPACITY = 8;
export const MAX_GUESTS = 30;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Arithmetic in UTC so daylight-saving changes can never skip or repeat a day.
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function nightsOf(trip) {
  const out = [];
  for (let d = trip.arrive; d < trip.depart; d = addDays(d, 1)) out.push(d);
  return out;
}

export function headcount(trip) {
  return trip.members.length + (trip.guests || 0);
}

/** Map night -> { count, tripIds } for every night with someone staying. */
export function occupancyByNight(trips) {
  const occ = new Map();
  for (const t of trips) {
    const n = headcount(t);
    for (const night of nightsOf(t)) {
      const cur = occ.get(night) || { count: 0, tripIds: [] };
      cur.count += n;
      cur.tripIds.push(t.id);
      occ.set(night, cur);
    }
  }
  return occ;
}

export function nightsOverCapacity(occ, capacity = CAPACITY) {
  return [...occ].filter(([, v]) => v.count > capacity).map(([k]) => k).sort();
}

/** Returns a list of human-readable problems; empty means valid. */
export function validateTrip(t) {
  const errs = [];
  if (!ISO.test(t.arrive || '')) errs.push('Pick an arrival date.');
  if (!ISO.test(t.depart || '')) errs.push('Pick a departure date.');
  if (ISO.test(t.arrive || '') && ISO.test(t.depart || '') && t.depart <= t.arrive)
    errs.push('Departure must be after arrival.');
  const bad = (t.members || []).filter(m => !FAMILY.includes(m));
  if (bad.length) errs.push(`Unknown name: ${bad.join(', ')}.`);
  const g = t.guests ?? 0;
  if (!Number.isInteger(g) || g < 0 || g > MAX_GUESTS) errs.push(`Guests must be 0–${MAX_GUESTS}.`);
  if ((t.members || []).length + (Number.isInteger(g) && g > 0 ? g : 0) === 0)
    errs.push('Choose who is going, or add guests.');
  return errs;
}
