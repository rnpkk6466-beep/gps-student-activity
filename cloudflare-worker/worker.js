/**
 * Cloudflare Worker CORS proxy.
 * Set GAS_URL to the deployed Apps Script /exec URL.
 */
export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400"
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method === "GET") {
      return new Response(JSON.stringify({ success: true, service: "GPS Activity API Proxy" }), {
        headers: { ...cors, "Content-Type": "application/json" }
      });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
    if (!env.GAS_URL) return new Response(JSON.stringify({ success: false, error: { message: "GAS_URL is not configured" } }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" }
    });
    try {
      const body = await request.text();
      const upstream = await fetch(env.GAS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body
      });
      const resultText = await upstream.text();
      return new Response(resultText, {
        status: 200,
        headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: { message: "เชื่อมต่อ Apps Script ไม่สำเร็จ: " + err.message } }), {
        status: 502, headers: { ...cors, "Content-Type": "application/json" }
      });
    }
  }
};

