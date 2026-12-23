import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export class ApiError extends Error {
  constructor(message, status) { super(message); this.name = 'ApiError'; this.status = status; }
}

async function rpc(name, args) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError('No connection. Check your signal and try again.', 0);
  }
  const body = await res.text();
  if (!res.ok) {
    let message = '';
    try { message = JSON.parse(body).message; } catch { /* not JSON: use the fallback */ }
    // 403/404/409 messages are written for people in the migration; others are technical.
    throw new ApiError([403, 404, 409].includes(res.status) && message
      ? `${message}.` : 'Something went wrong. Please try again.', res.status);
  }
  return body ? JSON.parse(body) : null;
}

export const listTrips = key => rpc('list_trips', { p_key: key });

export const saveTrip = (key, t) => rpc('save_trip', {
  p_key: key, p_id: t.id ?? null, p_arrive: t.arrive, p_depart: t.depart,
  p_members: t.members, p_guests: t.guests, p_guest_label: t.guest_label, p_note: t.note,
});

export const deleteTrip = (key, id) => rpc('delete_trip', { p_key: key, p_id: id });

export const listCleanings = key => rpc('list_cleanings', { p_key: key });

export const saveCleaning = (key, c) => rpc('save_cleaning', {
  p_key: key, p_id: c.id ?? null, p_day: c.day, p_note: c.note,
});

export const deleteCleaning = (key, id) => rpc('delete_cleaning', { p_key: key, p_id: id });

export function feedLinks(key) {
  const https = `${SUPABASE_URL}/functions/v1/calendar?k=${encodeURIComponent(key)}`;
  const webcal = https.replace(/^https?:/, 'webcal:');
  return {
    apple: webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    download: `${https}&download=1`,
  };
}
