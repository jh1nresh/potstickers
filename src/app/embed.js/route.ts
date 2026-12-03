import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    `${req.nextUrl.protocol}//${req.nextUrl.host}`;

  const script = `/*! Potstickers Embed Widget v0.1.0 | AGPL-3.0 | https://github.com/jh1nresh/potstickers */
(function (global) {
  "use strict";
  var DEFAULT_ORIGIN = ${JSON.stringify(origin)};
  var activeOverlay = null;

  function closeCancelFlow() {
    if (activeOverlay && activeOverlay.parentNode) {
      activeOverlay.parentNode.removeChild(activeOverlay);
    }
    activeOverlay = null;
  }

  function openCancelFlow(options) {
    options = options || {};
    closeCancelFlow();

    var baseUrl = (options.host || DEFAULT_ORIGIN).replace(/\\/+$/, "");
    var params = new URLSearchParams();
    params.set("embed", "1");
    if (options.apiKey) params.set("key", String(options.apiKey));
    if (options.customerId) params.set("customerId", String(options.customerId));
    if (options.customerEmail) params.set("customerEmail", String(options.customerEmail));
    if (options.subscriptionId) params.set("subscriptionId", String(options.subscriptionId));
    if (options.planName) params.set("planName", String(options.planName));
    if (typeof options.mrrCents === "number") params.set("mrrCents", String(Math.max(0, Math.round(options.mrrCents))));

    var overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Cancel subscription flow");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;background:rgba(22,20,18,0.58);" +
      "backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;";

    var frameWrap = document.createElement("div");
    frameWrap.style.cssText =
      "position:relative;width:100%;max-width:560px;height:660px;max-height:92vh;" +
      "background:#FAF7F2;border-radius:18px;overflow:hidden;" +
      "box-shadow:0 24px 64px rgba(0,0,0,0.28);border:1px solid #E5DDD0;";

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
      } else if (data.type === "complete") {
        if (typeof options.onComplete === "function") options.onComplete(data.payload);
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

  global.Potstickers = {
    openCancelFlow: openCancelFlow,
    closeCancelFlow: closeCancelFlow,
  };
})(window);
`;

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
