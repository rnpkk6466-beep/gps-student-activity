
/**
 * GPS ACTIVITY API PROXY
 * Cloudflare Worker
 *
 * Frontend:
 * https://rnpkk6466-beep.github.io
 *
 * Backend:
 * Google Apps Script
 */

const DEFAULT_GAS_URL =
  "https://script.google.com/macros/s/AKfycbyhKK8zHhBlF-QsqbAyklzma5zfmz3d3H-fedDnl8ZfrV-NQacUwweFxvU5Xoz-DVj_/exec";

const ALLOWED_ORIGIN =
  "https://rnpkk6466-beep.github.io";

function makeCorsHeaders() {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...makeCorsHeaders(),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    // ตรวจสอบ Origin ของเว็บไซต์
    if (origin && origin !== ALLOWED_ORIGIN) {
      return json({
        success: false,
        error: {
          message: "CORS: Origin not allowed",
          origin
        }
      }, 403);
    }

    // รองรับ CORS Preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: makeCorsHeaders()
      });
    }

    // Health Check
    if (request.method === "GET") {
      return json({
        success: true,
        service: "GPS Activity API Proxy",
        status: "online",
        timestamp: new Date().toISOString()
      });
    }

    if (request.method !== "POST") {
      return json({
        success: false,
        error: {
          message: "Method not allowed"
        }
      }, 405);
    }

    const gasUrl = env.GAS_URL || DEFAULT_GAS_URL;

    try {
      const rawBody = await request.text();

      let payload;

      try {
        payload = JSON.parse(rawBody);
      } catch (error) {
        return json({
          success: false,
          error: {
            message: "Invalid JSON request"
          }
        }, 400);
      }

      if (!payload.action) {
        return json({
          success: false,
          error: {
            message: "Missing API action"
          }
        }, 400);
      }

      // ส่งข้อมูลไปยัง Google Apps Script
      const gasResponse = await fetch(gasUrl, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=UTF-8"
        },
        body: JSON.stringify(payload),
        redirect: "follow"
      });

      const gasText = await gasResponse.text();

      if (!gasResponse.ok) {
        return json({
          success: false,
          error: {
            message: "Google Apps Script HTTP Error",
            status: gasResponse.status,
            detail: gasText.slice(0, 500)
          }
        }, 502);
      }

      let result;

      try {
        result = JSON.parse(gasText);
      } catch (error) {
        return json({
          success: false,
          error: {
            message: "Google Apps Script did not return JSON",
            detail: gasText.slice(0, 500)
          }
        }, 502);
      }

      return json(result, 200);

    } catch (error) {
      return json({
        success: false,
        error: {
          message: "Cannot connect to Google Apps Script",
          detail: error.message
        }
      }, 502);
    }
  }
};
