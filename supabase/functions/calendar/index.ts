// GET /functions/v1/calendar?k=<key>[&download=1] -> the whole calendar as iCalendar.
// Deployed without JWT checks because calendar apps cannot send auth headers;
// list_trips() checks the key instead.
import { buildIcs } from "../_shared/ics.js";

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "GET" && req.method !== "HEAD") return text("Use GET", 405);
  const url = new URL(req.url);
  const key = url.searchParams.get("k");
  if (!key) return text("This link is not valid", 403);

  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/list_trips`, {
    method: "POST",
    headers: { apikey: anon, authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ p_key: key }),
  });
  if (res.status === 403) return text("This link is not valid", 403);
  if (!res.ok) {
    // An error status makes calendar apps keep their last good copy.
    console.error("list_trips failed", res.status, await res.text());
    return text("Could not read the calendar", 502);
  }

  const headers: Record<string, string> = {
    "content-type": "text/calendar; charset=utf-8",
    "cache-control": "no-store",
  };
  if (url.searchParams.has("download"))
    headers["content-disposition"] = 'attachment; filename="ski-apartment.ics"';
  return new Response(buildIcs(await res.json()), { headers });
});
