// Runs the whole app locally with a throwaway database: npm run dev
// Open http://localhost:8123/?k=test-key
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshDb } from '../tests/helpers.js';
import { buildIcs } from '../supabase/functions/_shared/ics.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT ?? 8123);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const db = await freshDb();

const TRIP = `id, arrive::text, depart::text, members, guests, guest_label, note, created_at, updated_at`;
const CLEANING = 'id, day::text, note, created_at, updated_at';
const RPC = {
  list_trips: a => db.query(`select ${TRIP} from list_trips($1)`, [a.p_key]).then(r => r.rows),
  save_trip: a => db.query(`select ${TRIP} from save_trip($1,$2,$3::text::date,$4::text::date,$5,$6,$7,$8)`,
    [a.p_key, a.p_id, a.p_arrive, a.p_depart, a.p_members, a.p_guests, a.p_guest_label, a.p_note]).then(r => r.rows[0]),
  delete_trip: a => db.query('select delete_trip($1,$2)', [a.p_key, a.p_id]).then(() => null),
  list_cleanings: a => db.query(`select ${CLEANING} from list_cleanings($1)`, [a.p_key]).then(r => r.rows),
  save_cleaning: a => db.query(`select ${CLEANING} from save_cleaning($1,$2,$3::text::date,$4)`,
    [a.p_key, a.p_id, a.p_day, a.p_note]).then(r => r.rows[0]),
  delete_cleaning: a => db.query('select delete_cleaning($1,$2)', [a.p_key, a.p_id]).then(() => null),
};
const statusOf = e => (/^PT\d{3}$/.test(e.code) ? +e.code.slice(2) : 400);

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (status, type, body) => { res.writeHead(status, { 'content-type': type }); res.end(body); };
  try {
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      let body = '';
      for await (const c of req) body += c;
      const out = await RPC[url.pathname.split('/').pop()](JSON.parse(body));
      return send(200, 'application/json', JSON.stringify(out));
    }
    if (url.pathname === '/functions/v1/calendar') {
      const args = { p_key: url.searchParams.get('k') };
      return send(200, 'text/calendar', buildIcs(await RPC.list_trips(args), await RPC.list_cleanings(args)));
    }
    if (url.pathname === '/js/config.js')
      return send(200, TYPES['.js'], `export const SUPABASE_URL=location.origin,SUPABASE_ANON_KEY='local';`);
    const file = normalize(join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(ROOT)) return send(403, 'text/plain', 'No');
    return send(200, TYPES[extname(file)] ?? 'application/octet-stream', await readFile(file));
  } catch (e) {
    if (e.code === 'ENOENT') return send(404, 'text/plain', 'Not found');
    return send(statusOf(e), 'application/json', JSON.stringify({ message: e.message }));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}/?k=test-key`));
