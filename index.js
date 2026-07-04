// ============================================================================
//  Patrol Weather Worker  —  Cloudflare Worker
//  A tiny, safe proxy so the "What Do I Fly Today" tool can read official
//  TAFs / METARs from aviationweather.gov (which don't allow direct browser
//  access). It ONLY forwards those two specific requests and nothing else.
// ============================================================================

// The only upstream endpoints this worker is allowed to fetch:
const ALLOWED = {
  taf:   "https://aviationweather.gov/api/data/taf",
  metar: "https://aviationweather.gov/api/data/metar",
};

// Headers that let your tool (a web page) read the response:
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request) {
    // Browsers send a preflight "OPTIONS" check first — answer it.
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    const url = new URL(request.url);
    const src = url.searchParams.get("src");   // "taf" or "metar"
    const ids = url.searchParams.get("ids");   // e.g. "CYEG,CYQF"
    const base = ALLOWED[src];

    if (!base || !ids) {
      return json({ error: "Use ?src=taf&ids=CYEG,CYQF" }, 400);
    }

    // Keep only letters, digits and commas from the station list (safety):
    const clean = ids.replace(/[^A-Za-z0-9,]/g, "").slice(0, 300);
    const upstream = `${base}?ids=${clean}&format=json`;

    try {
      const resp = await fetch(upstream, {
        headers: { "User-Agent": "what-do-i-fly-today patrol tool" },
        cf: { cacheTtl: 300, cacheEverything: true },   // cache 5 minutes
      });
      const body = await resp.text();
      return new Response(body, {
        status: resp.status,
        headers: { ...CORS, "Content-Type": "application/json" },
      });
    } catch (e) {
      return json({ error: "Could not reach the weather service" }, 502);
    }
  },
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
