import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

const scriptCache = new Map<string, { body: string; etag: string }>();

function getEmbedScript(origin: string) {
  let cached = scriptCache.get(origin);
  if (cached) return cached;
  const body = `/*! Potstickers Embed Widget v0.1.0 | AGPL-3.0 | https://github.com/jh1nresh/potstickers */
(function (global) {
  "use strict";
  var DEFAULT_ORIGIN = ${JSON.stringify(origin)};
  var activeOverlay = null;
  function closeCancelFlow() {
    if (activeOverlay && activeOverlay.parentNode) activeOverlay.parentNode.removeChild(activeOverlay);
    activeOverlay = null;
  }
  function openCancelFlow(options) {
    options = options || {};
    closeCancelFlow();
    var baseUrl = (options.host || DEFAULT_ORIGIN).replace(/\\/+$/, "");
    var params = new URLSearchParams({ embed: "1" });
    ["apiKey:key", "customerId", "customerEmail", "subscriptionId", "planName"].forEach(function (entry) {
      var parts = entry.split(":");
      var optKey = parts[0], paramKey = parts[1] || parts[0];
      if (options[optKey]) params.set(paramKey, String(options[optKey]));
    });
    if (typeof options.mrrCents === "number") params.set("mrrCents", String(Math.max(0, Math.round(options.mrrCents))));
    var overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Cancel subscription flow");
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(22,20,18,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;";
    var frameWrap = document.createElement("div");
    frameWrap.style.cssText = "position:relative;width:100%;max-width:560px;height:660px;max-height:92dvh;background:#FAF7F2;border-radius:18px;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,0.28);border:1px solid #E5DDD0;";
    var iframe = document.createElement("iframe");
    iframe.src = baseUrl + "/widget?" + params.toString();
    iframe.style.cssText = "width:100%;height:100%;border:0;display:block;background:#FAF7F2;";
    iframe.setAttribute("title", "Potstickers Cancel Flow");
    function handleMessage(event) {
      if (event.origin !== new URL(baseUrl).origin) return;
      var data = event.data;
      if (!data || data.source !== "potstickers-widget") return;
      if (data.type === "close") {
        window.removeEventListener("message", handleMessage);
        closeCancelFlow();
        if (typeof options.onClose === "function") options.onClose();
      } else if (data.type === "complete" && typeof options.onComplete === "function") {
        options.onComplete(data.payload);
      }
    }
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) {
        window.removeEventListener("message", handleMessage);
        closeCancelFlow();
        if (typeof options.onClose === "function") options.onClose();
      }
    });
    window.addEventListener("message", handleMessage);
    frameWrap.appendChild(iframe);
    overlay.appendChild(frameWrap);
    document.body.appendChild(overlay);
    activeOverlay = overlay;
  }
  global.Potstickers = { openCancelFlow: openCancelFlow, closeCancelFlow: closeCancelFlow };
})(window);
`;
  const etag = `"${crypto.createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;
  cached = { body, etag };
  if (scriptCache.size > 32) scriptCache.clear();
  scriptCache.set(origin, cached);
  return cached;
}

export async function GET(req: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_APP_URL?.trim() || `${req.nextUrl.protocol}//${req.nextUrl.host}`;
  const { body, etag } = getEmbedScript(origin);
  const headers = {
    "Content-Type": "application/javascript; charset=utf-8",
    "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    ETag: etag,
    "Access-Control-Allow-Origin": "*",
  };
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers });
  }
  return new NextResponse(body, { status: 200, headers });
}
