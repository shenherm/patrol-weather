// ============================================================================
//  Patrol Weather Worker  —  Cloudflare Worker
//  A tiny, safe proxy for the "What Do I Fly Today" tool. It forwards two
//  kinds of request and adds the CORS headers a browser needs:
//    • official TAFs / METARs from aviationweather.gov
//    • your published Google Sheets "Feed" CSV (which Google otherwise
//      redirects to a server that blocks browser access)
//  It will only fetch those specific sources. Paste the whole file and Deploy.
// ============================================================================

const ALLOWED = {
  taf:   "https://aviationweather.gov/api/data/taf",
  metar: "https://aviationweather.gov/api/data/metar",
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    const url = new URL(request.url);
    const src = url.searchParams.get("src");

    // ---- Google Sheets published CSV (calendar feed) ----
    if (src === "sheet") {
      const sheetUrl = url.searchParams.get("url");
      if (!sheetUrl || !/^https:\/\/docs\.google\.com\//.test(sheetUrl)) {
        return json({ error: "sheet url must be a https://docs.google.com/ link" }, 400);
      }
      try {
        const resp = await fetch(sheetUrl, { cf: { cacheTtl: 120, cacheEverything: true } });
        const body = await resp.text();
        return new Response(body, {
          status: resp.status,
          headers: { ...CORS, "Content-Type": "text/csv; charset=utf-8" },
        });
      } catch (e) {
        return json({ error: "Could not fetch the sheet" }, 502);
      }
    }

    // ---- aviation weather (TAF / METAR) ----
    const ids = url.searchParams.get("ids");
    const base = ALLOWED[src];
    if (!base || !ids) {
      return json({ error: "Use ?src=taf&ids=CYEG,CYQF  or  ?src=sheet&url=..." }, 400);
    }
    const clean = ids.replace(/[^A-Za-z0-9,]/g, "").slice(0, 300);
    const upstream = `${base}?ids=${clean}&format=json`;
    try {
      const resp = await fetch(upstream, {
        headers: { "User-Agent": "what-do-i-fly-today patrol tool" },
        cf: { cacheTtl: 300, cacheEverything: true },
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
