// GET /functions/v1/calendar?k=<key>[&download=1] -> the whole calendar as iCalendar.
// Deployed without JWT checks because calendar apps cannot send auth headers;
// the database functions check the key instead.
import { buildIcs } from "../_shared/ics.js";

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "GET" && req.method !== "HEAD") return text("Use GET", 405);
  const url = new URL(req.url);
  const key = url.searchParams.get("k");
  if (!key) return text("This link is not valid", 403);

  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const list = (name: string) =>
    fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: anon, authorization: `Bearer ${anon}`, "content-type": "application/json" },
      body: JSON.stringify({ p_key: key }),
    });
  const replies = await Promise.all([list("list_trips"), list("list_cleanings")]);
  if (replies.some((r) => r.status === 403)) return text("This link is not valid", 403);
  const failed = replies.find((r) => !r.ok);
  if (failed) {
    // An error status makes calendar apps keep their last good copy.
    console.error("Reading the calendar failed", failed.status, await failed.text());
    return text("Could not read the calendar", 502);
  }
  const [trips, cleanings] = await Promise.all(replies.map((r) => r.json()));

  const headers: Record<string, string> = {
    "content-type": "text/calendar; charset=utf-8",
    "cache-control": "no-store",
  };
  if (url.searchParams.has("download"))
    headers["content-disposition"] = 'attachment; filename="ski-apartment.ics"';
  return new Response(buildIcs(trips, cleanings), { headers });
});
