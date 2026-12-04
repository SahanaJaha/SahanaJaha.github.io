// Telegram relay for the Library bot (Cloudflare Worker, free plan).
// Telegram needs a webhook that answers 200 at once; Google Apps Script answers with a redirect,
// which Telegram treats as an error. This Worker answers Telegram immediately and hands the update
// to the Apps Script, passing along the secret Telegram attaches so the script knows it's genuine.
// It stores nothing and reads nothing else.

const APP_URL = "https://script.google.com/macros/s/AKfycbzyvg7TV6CpZdQTcCvVGSZeORV00JIWJrZs1Wi8nYIzsnuvKfIdbmdlZxpHtTtyloi5Iw/exec";

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "POST") return new Response("Library relay is running.");
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
    if (!secret) return new Response("missing secret", { status: 403 });
    const body = await request.text();
    ctx.waitUntil(fetch(APP_URL + "?tg=" + encodeURIComponent(secret), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      redirect: "manual", // the script has already run when Google replies with its redirect
    }));
    return new Response("ok");
  },
};
