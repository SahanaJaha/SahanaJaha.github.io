/**
 * Sahana's Library bot (Google Apps Script, runs in Sahana's Google account).
 *
 * 1. Visitor recommendations: the reader's card on library.html POSTs here. The book is
 *    matched on Open Library (official title + cover) and sent to Sahana on Telegram with
 *    buttons: onto the "Left on my doorstep" shelf, straight to "The Someday Pile", or decline.
 *    (Email with links is the fallback if Telegram isn't set up or fails.)
 * 2. The Telegram bot manages the whole Library: send a title to add a book, tap buttons to
 *    move it between shelves, rate it, favourite it, update progress; reply to a book with a
 *    note, "quote: ...", "margin: ...", or "40%". Only messages from Sahana's own chat are obeyed.
 * 3. The Writing Desk (writing-desk.html): /draft puts a half-finished draft on the desk, /scrap
 *    crumples one into the bin, /desk lists them with buttons. Stored in data/desk.json.
 *
 * Everything is stored in data/books.json of the website repo (read and written through the
 * GitHub API), so the website itself stays static and fast.
 *
 * Script Properties (Project Settings > Script Properties):
 *   TG_TOKEN  Telegram bot token from @BotFather
 *   TG_CHAT   filled in by connectTelegram()
 *   GH_TOKEN  GitHub fine-grained token: SahanaJaha.github.io only, Contents read and write
 *
 * Setup: run setup(), then connectTelegram() (after pressing Start in your bot).
 * Instant replies (optional): deploy scripts/telegram-relay.js as a Cloudflare Worker, put its address
 *   in Script Properties as RELAY_URL, run useInstantMode(). useMinuteMode() switches back.
 * Web app deployment: Execute as Me, access Anyone. After editing this code:
 *   Deploy > Manage deployments > pencil > Version: New version > Deploy (keeps the URL).
 */

// The public web-app URL (email Approve/Decline links use it).
const APP_URL = "https://script.google.com/macros/s/AKfycbzyvg7TV6CpZdQTcCvVGSZeORV00JIWJrZs1Wi8nYIzsnuvKfIdbmdlZxpHtTtyloi5Iw/exec";
const REPO = "SahanaJaha/SahanaJaha.github.io";
const BOOKS_PATH = "data/books.json";
const DESK_PATH = "data/desk.json";
const MAX = { title: 150, author: 100, name: 60, why: 500 };
const HOURLY_LIMIT = 30; // visitor submissions per hour, all together, to blunt spam
const TZ = "Asia/Kolkata";

// Shelf names match the website.
const SHELVES = {
  reading: { name: "On the nightstand", short: "Nightstand", icon: "🕯" },
  read: { name: "Devoured", short: "Devoured", icon: "📚" },
  want: { name: "The Someday Pile", short: "Someday", icon: "🌙" },
  rec: { name: "Left on my doorstep", short: "Doorstep", icon: "💌" },
};
const COMMAND_SHELF = { nightstand: "reading", devoured: "read", someday: "want", doorstep: "rec" };

const HELP = [
  "✦ <b>Your Library bot</b>",
  "",
  "• Send me any book title (or “title by author”) to add it. I find the cover; you pick the shelf.",
  "• /nightstand /devoured /someday /doorstep: open a shelf, then tap a book.",
  "• On a book: buttons move it between shelves, rate it, favourite it, or bump the progress.",
  "• Reply to a book with a note to save it as your review, or “40%” for progress.",
  "• Marginalia: reply to a book with “quote: the line // my note” (the note and a “p. 42” are optional). “margin: …” scribbles a note beside your latest quote; “unquote” removes it.",
  "• /find title: open a book you've logged.   /goal 30: set this year's reading challenge.",
  "",
  "✒️ <b>The writing desk</b>",
  "• /draft your lines: lay a half-finished draft on the desk (new lines are fine, ~~strike~~ crosses words out).",
  "• /scrap your lines: crumple one straight into the bin.   /desk: see them all, crumple, uncrumple or clear.",
  "• Reply to a draft with new text to keep writing it.",
  "",
  "<i>I check my messages about once a minute, and the website updates a minute or two after a change.</i>",
].join("\n");

const COMMANDS = [
  { command: "nightstand", description: "🕯 What I'm reading" },
  { command: "devoured", description: "📚 Books I've finished" },
  { command: "someday", description: "🌙 The Someday Pile" },
  { command: "doorstep", description: "💌 Recommended to me" },
  { command: "find", description: "Open a book: /find title" },
  { command: "goal", description: "Reading challenge: /goal 30" },
  { command: "draft", description: "✒️ Lay a draft on the writing desk" },
  { command: "scrap", description: "🗑 Crumple a draft into the bin" },
  { command: "desk", description: "✒️ What's on the writing desk" },
  { command: "help", description: "How this works" },
];

/* ======================= setup ======================= */

function setup() {
  const ss = SpreadsheetApp.getActive();
  const inbox = ss.getSheetByName("Inbox") || ss.insertSheet("Inbox");
  if (inbox.getLastRow() === 0) inbox.appendRow(["Received", "Title", "Author", "From", "Why", "Status", "Key"]);
  inbox.getRange(1, 8, 1, 4).setValues([["Matched title", "Matched author", "Cover", "Pages"]]);
  const blank = ss.getSheetByName("Sheet1");
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);
  MailApp.getRemainingDailyQuota();                                          // email permission
  UrlFetchApp.fetch("https://api.telegram.org", { muteHttpExceptions: true }); // outside-services permission
  ScriptApp.getProjectTriggers();                                            // triggers permission
}

// Run once after pressing Start in your bot: remembers your chat, adds the / menu, starts listening.
function connectTelegram() {
  if (!prop("TG_TOKEN")) throw new Error("Add TG_TOKEN in Project Settings > Script Properties first.");
  const updates = tg("getUpdates", { timeout: 0 }) || [];
  const msg = updates.map(function (u) { return u.message; }).filter(Boolean).pop();
  if (!msg && !prop("TG_CHAT")) throw new Error("No message found. Open your bot in Telegram, press Start or send it 'hi', then run this again.");
  if (msg) PropertiesService.getScriptProperties().setProperty("TG_CHAT", String(msg.chat.id));
  if (updates.length) PropertiesService.getScriptProperties().setProperty("TG_OFFSET", String(updates[updates.length - 1].update_id + 1));
  tg("setMyCommands", { commands: COMMANDS });
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "poll"; })) {
    ScriptApp.newTrigger("poll").timeBased().everyMinutes(1).create();
  }
  say("✦ Hello from your Library! Recommendations will arrive here, and you can manage your shelves from this chat.\n\n" + HELP);
  if (!prop("GH_TOKEN")) say("⚠️ One more thing: add GH_TOKEN in Script Properties so I can update the website.");
}

// Run once after updating this script: refreshes the / menu in Telegram (nothing else changes).
function refreshCommands() {
  tg("setMyCommands", { commands: COMMANDS });
  say("✦ I've learnt some new tricks: marginalia and the writing desk.\n\n" + HELP);
}

/* ======================= small helpers ======================= */

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function esc(str) { return String(str == null ? "" : str).replace(/[&<>"']/g, function (ch) { return ESCAPES[ch]; }); }
function clean(value, max) { return String(value || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max); }
function norm(str) { return String(str || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); }
function prop(name) { return PropertiesService.getScriptProperties().getProperty(name); }
function today() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"); }
function stars(n) { return n ? "★".repeat(n) + "☆".repeat(5 - n) : ""; }
function pretty(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? Utilities.formatDate(new Date(+m[1], m[2] - 1, +m[3], 12), TZ, "d MMM yyyy") : "";
}
// Stable short id for a book, used in Telegram buttons.
function bookId(b) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, norm(b.title) + "|" + norm(b.author), Utilities.Charset.UTF_8);
  return bytes.slice(0, 5).map(function (x) { return ((x + 256) % 256).toString(16).padStart(2, "0"); }).join("");
}
function text(str) { return ContentService.createTextOutput(str); }
function json(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function page(msg) {
  return HtmlService.createHtmlOutput(
    '<div style="font-family:Georgia,serif;font-size:18px;max-width:520px;margin:60px auto;padding:0 20px;line-height:1.5">' + msg +
    '<p><a href="https://sahanajaha.github.io/library.html" target="_blank">Open the Library →</a></p></div>').setTitle("Library");
}

/* ======================= Telegram ======================= */

function tg(method, payload) {
  const token = prop("TG_TOKEN");
  if (!token) return null;
  const r = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "post", contentType: "application/json", payload: JSON.stringify(payload || {}), muteHttpExceptions: true,
  });
  const res = JSON.parse(r.getContentText() || "{}");
  if (!res.ok) console.log(method + " failed: " + r.getContentText());
  return res.ok ? res.result : null;
}
function preview(cover) { return cover ? { url: cover, show_above_text: true, prefer_large_media: true } : { is_disabled: true }; }
function say(html, keyboard, cover) {
  const chat = prop("TG_CHAT");
  if (!chat) return null;
  return tg("sendMessage", { chat_id: chat, text: html, parse_mode: "HTML", link_preview_options: preview(cover),
    reply_markup: { inline_keyboard: keyboard || [] } });
}
function edit(msg, html, keyboard, cover) {
  return tg("editMessageText", { chat_id: msg.chat.id, message_id: msg.message_id, text: html, parse_mode: "HTML",
    link_preview_options: preview(cover), reply_markup: { inline_keyboard: keyboard || [] } });
}
function btn(label, data) { return { text: label, callback_data: data }; }

/* ======================= GitHub: data/books.json ======================= */

function gh(method, path, body) {
  const token = prop("GH_TOKEN");
  if (!token) throw new Error("GH_TOKEN is missing in Script Properties, so I can't update the website.");
  const opts = { method: method, muteHttpExceptions: true, headers: {
    Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } };
  if (body) { opts.contentType = "application/json"; opts.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch("https://api.github.com/repos/" + REPO + "/contents/" + path, opts);
  return { code: r.getResponseCode(), json: JSON.parse(r.getContentText() || "{}") };
}
// Read a JSON file from the website repo (a missing file counts as empty).
function loadJson(path) {
  const r = gh("get", path + "?ref=master");
  if (r.code === 404) return { data: {}, sha: null };
  if (r.code !== 200) throw new Error("Couldn't read " + path + " from GitHub (" + r.code + ").");
  const raw = Utilities.newBlob(Utilities.base64Decode(r.json.content.replace(/\n/g, ""))).getDataAsString("UTF-8");
  return { data: JSON.parse(raw), sha: r.json.sha };
}
// Read a JSON file, let fn change it, write it back (retrying if something else committed meanwhile).
// fn returns false to skip saving.
function changeJson(path, message, shape, fn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const file = loadJson(path);
    shape(file.data);
    const result = fn(file.data);
    if (result === false) return false;
    const body = { message: message, content: Utilities.base64Encode(JSON.stringify(file.data, null, 2) + "\n", Utilities.Charset.UTF_8), branch: "master" };
    if (file.sha) body.sha = file.sha;
    const r = gh("put", path, body);
    if (r.code === 200 || r.code === 201) return result;
    if (r.code !== 409 && r.code !== 422) throw new Error("Couldn't save to GitHub (" + r.code + "): " + (r.json.message || ""));
    Utilities.sleep(1500);
  }
  throw new Error("GitHub was busy; please try that again.");
}
function shapeLibrary(data) { data.books = data.books || []; data.challenge = data.challenge || {}; }
function shapeDesk(data) { data.drafts = data.drafts || []; }
function loadLibrary() { const f = loadJson(BOOKS_PATH); shapeLibrary(f.data); return f; }
function changeLibrary(message, fn) { return changeJson(BOOKS_PATH, "Library: " + message, shapeLibrary, fn); }
function loadDesk() { const f = loadJson(DESK_PATH); shapeDesk(f.data); return f; }
function changeDesk(message, fn) { return changeJson(DESK_PATH, "Desk: " + message, shapeDesk, fn); }
function findById(data, id) { return data.books.filter(function (b) { return bookId(b) === id; })[0]; }

/* ======================= Open Library lookup ======================= */

function searchBooks(query) {
  let params = { q: query };
  const m = /^(.*?)\s+by\s+(.+)$/i.exec(query);
  if (m) params = { title: m[1], author: m[2] };
  const qs = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
  try {
    const r = UrlFetchApp.fetch("https://openlibrary.org/search.json?" + qs +
      "&limit=5&fields=title,author_name,cover_i,number_of_pages_median,first_publish_year", { muteHttpExceptions: true });
    return (JSON.parse(r.getContentText()).docs || []).map(function (d) {
      return {
        title: d.title, author: (d.author_name || [""])[0], year: d.first_publish_year || "",
        cover: d.cover_i ? "https://covers.openlibrary.org/b/id/" + d.cover_i + "-L.jpg" : "",
        pages: d.number_of_pages_median || 0,
      };
    });
  } catch (e) {
    console.log("Open Library lookup failed: " + e);
    return [];
  }
}
function typedBook(query) {
  const m = /^(.*?)\s+by\s+(.+)$/i.exec(query);
  return { title: (m ? m[1] : query).trim(), author: m ? m[2].trim() : "", cover: "", pages: 0, year: "" };
}

/* ======================= the book card ======================= */

function cardText(b) {
  const s = SHELVES[b.status] || SHELVES.want;
  let line = s.icon + " " + s.name;
  if (b.status === "reading") line += (b.progress ? " · " + b.progress + "%" : "") + (b.started ? " · since " + pretty(b.started) : "");
  if (b.status === "read") line += (b.finished ? " · " + pretty(b.finished) : "") + (b.rating ? " · " + stars(b.rating) : "");
  if (b.from) line += " · from " + esc(b.from);
  const out = ["<b>" + esc(b.title) + "</b>" + (b.author ? "\n" + esc(b.author) : ""), "", line];
  if (b.fav) out.push("✦ a favourite");
  if (b.why) out.push("💬 <i>“" + esc(b.why.slice(0, 200)) + "”</i>");
  if (b.review) out.push("✎ " + esc(b.review.slice(0, 300)) + (b.review.length > 300 ? "…" : ""));
  const notes = margins(b);
  if (notes.length) {
    const last = notes[notes.length - 1];
    out.push("❝ <i>" + esc(last.quote.slice(0, 200)) + "</i>" + (last.page ? " (p. " + esc(last.page) + ")" : "") +
      (last.note ? "\n    ✍️ " + esc(last.note.slice(0, 160)) : "") + (notes.length > 1 ? "\n    <i>+ " + (notes.length - 1) + " more in the margins</i>" : ""));
  }
  out.push("", "<i>Reply with a note, “quote: … // my note”, “margin: …”, or a % to update.</i>");
  return out.join("\n");
}
function cardKeyboard(b) {
  const id = bookId(b), rows = [];
  rows.push(["reading", "read", "want"].filter(function (st) { return st !== b.status && !(b.status === "reading" && st === "read"); })
    .map(function (st) { return btn(SHELVES[st].icon + " " + SHELVES[st].short, "mv:" + id + ":" + st); }));
  if (b.status === "read") rows.push([1, 2, 3, 4, 5].map(function (n) { return btn((b.rating === n ? "●" : "") + n + "★", "rt:" + id + ":" + n); }));
  if (b.status === "reading") rows.push([btn("+10%", "pg:" + id + ":10"), btn("+25%", "pg:" + id + ":25"), btn("✓ Finished!", "mv:" + id + ":read")]);
  rows.push([btn(b.fav ? "✧ Unfavourite" : "✦ Favourite", "fv:" + id), btn("🗑 Remove", "rm:" + id)]);
  return rows;
}
function showCard(b, msg) { return msg ? edit(msg, cardText(b), cardKeyboard(b), b.cover) : say(cardText(b), cardKeyboard(b), b.cover); }
function idFromMarkup(markup) {
  const rows = (markup && markup.inline_keyboard) || [];
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i].length; j++) {
    const m = /^(?:mv|rt|fv|pg|rm):([0-9a-f]{10})/.exec(rows[i][j].callback_data || "");
    if (m) return m[1];
  }
  return null;
}

/* ======================= Telegram: polling and commands ======================= */

// Runs every minute in minute mode (trigger made by connectTelegram; removed by useInstantMode).
function poll() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const store = PropertiesService.getScriptProperties();
    const updates = tg("getUpdates", { offset: Number(store.getProperty("TG_OFFSET") || 0), timeout: 0,
      allowed_updates: ["message", "callback_query"] }) || [];
    updates.forEach(function (u) {
      store.setProperty("TG_OFFSET", String(u.update_id + 1)); // move on first, so one bad update can't loop forever
      try { handleUpdate(u); } catch (e) { console.log(e.stack || e); say("⚠️ " + esc(e.message || e)); }
    });
  } finally {
    lock.releaseLock();
  }
}

// Feedback while a tap is being handled: a toast, and a "⏳ Saving…" keyboard for changes
// (which also stops double taps). If it fails, the card gets a retry button.
const TOAST = { dk: "Saving…", ad: "Shelving it…", mv: "Moving it…", rt: "Rating…", pg: "Updating progress…", fv: "Saving…",
  ry: "Removing…", rc: "Filing it…", nx: "Finding the next match…", ty: "Using your spelling…", op: "Opening…", sh: "Opening the shelf…" };
const WRITES = ["ad", "mv", "rt", "pg", "fv", "ry", "rc", "dk"];
function setKeyboard(msg, rows) {
  tg("editMessageReplyMarkup", { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: rows } });
}

function handleUpdate(u) {
  const chat = prop("TG_CHAT");
  if (u.callback_query) {
    const q = u.callback_query, data = q.data || "", op = data.split(":")[0];
    if (!q.message || String(q.message.chat.id) !== chat) return;
    if (op === "noop") return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Still working on it…" });
    tg("answerCallbackQuery", { callback_query_id: q.id, text: TOAST[op] || "" });
    if (WRITES.indexOf(op) >= 0) setKeyboard(q.message, [[btn("⏳ Saving…", "noop")]]);
    try {
      return onButton(data, q.message);
    } catch (e) {
      if (WRITES.indexOf(op) >= 0) setKeyboard(q.message, [[btn("⚠️ That failed. Tap to try again", data)]]);
      throw e;
    }
  }
  const m = u.message;
  if (!m || String(m.chat.id) !== chat || !m.text) return; // only Sahana's own chat
  onText(m);
}

function onText(m) {
  const t = m.text.trim();
  const replyId = m.reply_to_message && idFromMarkup(m.reply_to_message.reply_markup);
  if (replyId) return onReplyToBook(replyId, t, m.reply_to_message);
  const draftId = m.reply_to_message && draftIdFromMarkup(m.reply_to_message.reply_markup);
  if (draftId && t.charAt(0) !== "/") return rewriteDraft(draftId, t, m.reply_to_message);

  let k;
  if (/^\/(start|help)\b/.test(t)) return say(HELP);
  if (/^\/(shelves|library)\b/.test(t)) return showShelves();
  if ((k = /^\/(nightstand|devoured|someday|doorstep)\b/.exec(t))) return listShelf(COMMAND_SHELF[k[1]]);
  if ((k = /^\/goal\s+(\d+)/.exec(t))) return setGoal(+k[1]);
  if ((k = /^\/find\s+(.+)/.exec(t))) return findBook(k[1]);
  if ((k = /^\/(draft|scrap)(?:@\w+)?\s+([\s\S]+)/.exec(t))) return addDraft(k[2], k[1] === "scrap" ? "crumpled" : "draft");
  if (/^\/(draft|scrap)\b/.test(t)) return say("Write the lines right after the command, like:\n<code>/draft the moon keeps borrowing\nmy name at night</code>");
  if (/^\/desk\b/.test(t)) return showDesk();
  if (t.charAt(0) === "/") return say("I don't know that one yet. Send /help to see what I can do.");
  return startSearch(t);
}

// Marginalia: b.margins = [{ quote, note, page }]. An old single b.quote is folded in the first time it's touched.
function margins(b) { return (b.quote ? [{ quote: b.quote }] : []).concat(b.margins || []); }
function foldQuote(b) { if (b.quote) { b.margins = [{ quote: b.quote }].concat(b.margins || []); delete b.quote; } b.margins = b.margins || []; }
function parseQuote(text) {
  let quote = text, note = "", page = "";
  const split = quote.split(/\s+\/\/\s*/);
  if (split.length > 1) { quote = split[0]; note = split.slice(1).join(" // "); }
  const p = /^\s*\(?p(?:age|g)?\.?\s*(\d+)\)?[:,.]?\s+([\s\S]+)$/i.exec(quote) || /^([\s\S]+?)\s*\(?p(?:age|g)?\.?\s*(\d+)\)?\s*$/i.exec(quote);
  if (p) { if (/^\d+$/.test(p[1])) { page = p[1]; quote = p[2]; } else { quote = p[1]; page = p[2]; } }
  quote = quote.trim().replace(/^["“”']+|["“”']+$/g, "").trim();
  const m = { quote: clean(quote, 600) };
  if (note.trim()) m.note = clean(note, 300);
  if (page) m.page = page;
  return m;
}

function onReplyToBook(id, t, cardMsg) {
  let k, label;
  const wait = say("✎ Saving…");
  const done = function (html) { return wait ? edit(wait, html, []) : say(html); };
  const b = changeLibrary("update a book", function (data) {
    const book = findById(data, id);
    if (!book) return false;
    if ((k = /^(\d{1,3})\s*%$/.exec(t))) { book.progress = Math.min(100, +k[1]); label = "progress " + book.progress + "%"; }
    else if ((k = /^quote:\s*([\s\S]+)/i.exec(t))) {
      const m = parseQuote(k[1]);
      if (!m.quote) return false;
      foldQuote(book); book.margins.push(m);
      label = "quote added to the margins" + (m.note ? ", with your note" : "");
    }
    else if ((k = /^(?:margin|marginalia|scribble):\s*([\s\S]+)/i.exec(t))) {
      foldQuote(book);
      if (!book.margins.length) { label = "no quote to write beside yet. Add one with “quote: …” first"; return book; }
      book.margins[book.margins.length - 1].note = clean(k[1], 300);
      label = "note scribbled in the margin";
    }
    else if (/^unquote\b/i.test(t)) {
      foldQuote(book);
      if (!book.margins.length) { label = "there were no quotes to remove"; return book; }
      book.margins.pop(); if (!book.margins.length) delete book.margins;
      label = "last quote removed";
    }
    else { book.review = t; label = "note saved"; }
    return book;
  });
  if (!b) return done("I couldn't find that book anymore.");
  showCard(b, cardMsg);
  done("✎ " + label + " for <b>" + esc(b.title) + "</b>.");
}

function onButton(data, msg) {
  const p = data.split(":");
  const op = p[0], id = p[1];
  if (op === "ad" || op === "nx" || op === "ty" || op === "x") return searchButton(op, id, p[2], msg);
  if (op === "rc") return recButton(+p[1], p[2], msg);
  if (op === "dk") return deskButton(p[1], p[2], msg);
  if (op === "sh") return listShelf(p[1]);
  if (op === "op") {
    const b = findById(loadLibrary().data, id);
    return b ? showCard(b) : say("That book isn't in the library anymore.");
  }
  if (op === "rm") {
    return edit(msg, msg.text ? esc(msg.text.split("\n")[0]) + "\n\nRemove this book from the library?" : "Remove this book?",
      [[btn("🗑 Yes, remove it", "ry:" + id), btn("Keep it", "bk:" + id)]]);
  }
  if (op === "ry") {
    const gone = changeLibrary("remove a book", function (data) {
      const book = findById(data, id);
      if (!book) return false;
      data.books.splice(data.books.indexOf(book), 1);
      return book;
    });
    return edit(msg, gone ? "🗑 Removed <b>" + esc(gone.title) + "</b>." : "Already gone.", []);
  }
  if (op === "bk") {
    const b = findById(loadLibrary().data, id);
    return b ? showCard(b, msg) : edit(msg, "That book isn't in the library anymore.", []);
  }

  // mv / rt / fv / pg: change one book, then redraw its card
  const b = changeLibrary(op === "mv" ? "move a book" : "update a book", function (data) {
    const book = findById(data, id);
    if (!book) return false;
    if (op === "mv") moveTo(book, p[2]);
    if (op === "rt") book.rating = +p[2];
    if (op === "fv") book.fav = !book.fav;
    if (op === "pg") book.progress = Math.min(100, (+book.progress || 0) + (+p[2]));
    return book;
  });
  if (!b) return edit(msg, "That book isn't in the library anymore.", []);
  showCard(b, msg);
}

function moveTo(book, status) {
  book.status = status;
  if (status === "reading" && !book.started) book.started = today();
  if (status === "read") { if (!book.finished) book.finished = today(); delete book.progress; }
}

/* ----- adding a book: search, pick the right edition, pick a shelf ----- */

function startSearch(query) {
  const wait = say("🔎 Looking up <b>" + esc(query) + "</b>…");
  const results = searchBooks(query);
  const token = Utilities.getUuid().slice(0, 8);
  CacheService.getScriptCache().put("s:" + token, JSON.stringify({ q: query, results: results.length ? results : [typedBook(query)], i: 0, found: results.length > 0 }), 21600);
  showCandidate(token, wait);
}
function showCandidate(token, msg) {
  const raw = CacheService.getScriptCache().get("s:" + token);
  if (!raw) return msg ? edit(msg, "That search expired. Send the title again.", []) : null;
  const s = JSON.parse(raw), c = s.results[s.i];
  const head = s.found ? "" : "I couldn't find <b>" + esc(s.q) + "</b> online, so here it is as you typed it.\n\n";
  const html = head + "<b>" + esc(c.title) + "</b>" + (c.author ? "\n" + esc(c.author) : "") +
    (c.year || c.pages ? "\n<i>" + [c.year, c.pages ? c.pages + " pages" : ""].filter(Boolean).join(" · ") + "</i>" : "") +
    "\n\nWhich shelf?";
  const rows = [[btn("🕯 Nightstand", "ad:" + token + ":reading"), btn("📚 Devoured", "ad:" + token + ":read"), btn("🌙 Someday", "ad:" + token + ":want")]];
  const more = [];
  if (s.i + 1 < s.results.length) more.push(btn("↻ Not this one", "nx:" + token));
  if (s.found) more.push(btn("✎ As I typed it", "ty:" + token));
  more.push(btn("✗ Cancel", "x:" + token));
  rows.push(more);
  return msg ? edit(msg, html, rows, c.cover) : say(html, rows, c.cover);
}
function searchButton(op, token, status, msg) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get("s:" + token);
  if (op === "x") { cache.remove("s:" + token); return edit(msg, "Cancelled.", []); }
  if (!raw) return edit(msg, "That search expired. Send the title again.", []);
  const s = JSON.parse(raw);
  if (op === "nx") s.i = Math.min(s.i + 1, s.results.length - 1);
  if (op === "ty") { s.results = [typedBook(s.q)]; s.i = 0; s.found = true; }
  if (op === "nx" || op === "ty") { cache.put("s:" + token, JSON.stringify(s), 21600); return showCandidate(token, msg); }

  const c = s.results[s.i];
  const b = changeLibrary("add “" + c.title + "”", function (data) {
    const book = { title: c.title, author: c.author };
    let existing = findById(data, bookId(book));
    if (!existing) {
      existing = book;
      if (c.cover) existing.cover = c.cover;
      if (c.pages) existing.pages = c.pages;
      data.books.push(existing);
    }
    moveTo(existing, status);
    return existing;
  });
  cache.remove("s:" + token);
  showCard(b, msg);
}

/* ----- shelves, find, goal ----- */

function showShelves() {
  const books = loadLibrary().data.books;
  const rows = ["reading", "read", "want", "rec"].map(function (st) {
    const n = books.filter(function (b) { return b.status === st; }).length;
    return [btn(SHELVES[st].icon + " " + SHELVES[st].name + " (" + n + ")", "sh:" + st)];
  });
  say("<b>Your shelves</b>", rows);
}
function listShelf(status) {
  const s = SHELVES[status];
  if (!s) return say("No such shelf.");
  let books = loadLibrary().data.books.filter(function (b) { return b.status === status; });
  if (status === "read") books.sort(function (a, b) { return String(b.finished || "").localeCompare(String(a.finished || "")); });
  if (!books.length) return say(s.icon + " <b>" + s.name + "</b> is empty.");
  const rows = books.slice(0, 60).map(function (b) {
    return [btn((b.fav ? "✦ " : "") + b.title.slice(0, 40) + (b.author ? " · " + b.author.split(" ").pop() : ""), "op:" + bookId(b))];
  });
  say(s.icon + " <b>" + s.name + "</b> (" + books.length + ")" + (books.length > 60 ? "\n<i>Showing the first 60.</i>" : ""), rows);
}
function findBook(query) {
  const q = norm(query);
  const hits = loadLibrary().data.books.filter(function (b) { return norm(b.title).indexOf(q) >= 0 || norm(b.author).indexOf(q) >= 0; });
  if (!hits.length) return say("Nothing called “" + esc(query) + "” in the library. Send just the title to add it.");
  if (hits.length === 1) return showCard(hits[0]);
  say("Which one?", hits.slice(0, 20).map(function (b) { return [btn(b.title.slice(0, 50), "op:" + bookId(b))]; }));
}
function setGoal(n) {
  const year = Utilities.formatDate(new Date(), TZ, "yyyy");
  changeLibrary("reading challenge " + year + ": " + n, function (data) { data.challenge[year] = n; return true; });
  say("🎯 Your " + year + " reading challenge is now <b>" + n + "</b> books.");
}

/* ======================= the writing desk (data/desk.json) ======================= */
// drafts: [{ id, text, date, state: "draft" | "crumpled" }]. "draft" lies on the desk, "crumpled" is in the bin.

function draftText(d) {
  const where = d.state === "crumpled" ? "🗑 In the bin" : "✒️ On the desk";
  return where + " · " + pretty(d.date) + "\n\n<i>" + esc(d.text.slice(0, 1500)) + "</i>\n\n<i>Reply with new text to keep writing it.</i>";
}
function draftKeyboard(d) {
  return [[d.state === "crumpled" ? btn("📃 Uncrumple", "dk:" + d.id + ":draft") : btn("🗑 Crumple it", "dk:" + d.id + ":crumpled"),
    btn("✕ Clear away", "dk:" + d.id + ":rm")]];
}
function draftIdFromMarkup(markup) {
  const rows = (markup && markup.inline_keyboard) || [];
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i].length; j++) {
    const m = /^dk:([0-9a-f]{8}):/.exec(rows[i][j].callback_data || "");
    if (m) return m[1];
  }
  return null;
}
function addDraft(text, state) {
  const wait = say(state === "crumpled" ? "🗑 Crumpling…" : "✒️ Laying it on the desk…");
  const d = changeDesk(state === "crumpled" ? "crumple a draft" : "add a draft", function (data) {
    const draft = { id: Utilities.getUuid().replace(/-/g, "").slice(0, 8), text: String(text).trim().slice(0, 1500), date: today(), state: state };
    data.drafts.push(draft);
    return draft;
  });
  return wait ? edit(wait, draftText(d), draftKeyboard(d)) : say(draftText(d), draftKeyboard(d));
}
function rewriteDraft(id, text, cardMsg) {
  const d = changeDesk("keep writing a draft", function (data) {
    const draft = data.drafts.filter(function (x) { return x.id === id; })[0];
    if (!draft) return false;
    draft.text = String(text).trim().slice(0, 1500);
    draft.date = today();
    return draft;
  });
  if (!d) return say("That draft isn't on the desk anymore.");
  edit(cardMsg, draftText(d), draftKeyboard(d));
  say("✒️ Draft updated.");
}
function deskButton(id, action, msg) {
  const d = changeDesk(action === "rm" ? "clear away a draft" : action === "crumpled" ? "crumple a draft" : "uncrumple a draft", function (data) {
    const draft = data.drafts.filter(function (x) { return x.id === id; })[0];
    if (!draft) return false;
    if (action === "rm") { data.drafts.splice(data.drafts.indexOf(draft), 1); draft.gone = true; }
    else draft.state = action === "crumpled" ? "crumpled" : "draft";
    return draft;
  });
  if (!d) return edit(msg, "That draft isn't on the desk anymore.", []);
  if (d.gone) return edit(msg, "✕ Cleared away.", []);
  edit(msg, draftText(d), draftKeyboard(d));
}
function showDesk() {
  const drafts = loadDesk().data.drafts.slice().sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
  if (!drafts.length) return say("✒️ The desk is clear and the bin is empty.\n\nSend <code>/draft your lines</code> to lay something out.");
  const out = drafts.filter(function (d) { return d.state !== "crumpled"; }), bin = drafts.filter(function (d) { return d.state === "crumpled"; });
  say("✒️ <b>The writing desk</b>: " + out.length + " on the desk, " + bin.length + " in the bin.");
  drafts.slice(0, 12).forEach(function (d) { say(draftText(d), draftKeyboard(d)); });
  if (drafts.length > 12) say("<i>Showing the newest 12.</i>");
}

/* ======================= instant mode (Telegram webhook via a relay) ======================= */
// Telegram can't call Apps Script directly (Google answers with a redirect, which Telegram treats as
// an error), so a tiny Cloudflare Worker (scripts/telegram-relay.js) answers Telegram at once and
// forwards each update here as ?tg=<secret>.

// Put your Worker's address in Script Properties as RELAY_URL, then run this.
function useInstantMode() {
  const url = prop("RELAY_URL");
  if (!url) throw new Error("Add RELAY_URL (your Cloudflare Worker address) in Script Properties first.");
  const store = PropertiesService.getScriptProperties();
  let secret = prop("TG_SECRET");
  if (!secret) { secret = Utilities.getUuid().replace(/-/g, ""); store.setProperty("TG_SECRET", secret); }
  if (!tg("setWebhook", { url: url, secret_token: secret, allowed_updates: ["message", "callback_query"] })) {
    throw new Error("Telegram didn't accept the relay address. Check RELAY_URL.");
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "poll") ScriptApp.deleteTrigger(t); });
  say("⚡ Instant mode is on. I'll answer right away now.");
}
// Back to checking once a minute (if the relay ever stops working).
function useMinuteMode() {
  tg("deleteWebhook", {});
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "poll"; })) {
    ScriptApp.newTrigger("poll").timeBased().everyMinutes(1).create();
  }
  say("🕰 Back to checking my messages once a minute.");
}
function onWebhook(e) {
  if (!prop("TG_SECRET") || e.parameter.tg !== prop("TG_SECRET")) return text("no");
  const u = JSON.parse((e.postData && e.postData.contents) || "{}");
  const cache = CacheService.getScriptCache();
  if (!u.update_id || cache.get("u:" + u.update_id)) return text("ok"); // each update once
  cache.put("u:" + u.update_id, "1", 21600);
  const lock = LockService.getScriptLock();
  lock.waitLock(25000); // one change at a time, so shelves never get out of step
  try { handleUpdate(u); } catch (err) { console.log(err.stack || err); say("⚠️ " + esc(err.message || err)); }
  finally { lock.releaseLock(); }
  return text("ok");
}

/* ======================= visitor recommendations ======================= */

function doPost(e) {
  if (e && e.parameter && e.parameter.tg !== undefined) return onWebhook(e);
  const p = (e && e.parameter) || {};
  if (p.website || p.hp_shelfmark) return text("ok"); // honeypot: bots fill hidden fields
  const title = clean(p.title, MAX.title), author = clean(p.author, MAX.author);
  if (!title) return text("missing title");

  const cache = CacheService.getScriptCache();
  const n = Number(cache.get("count") || 0);
  if (n >= HOURLY_LIMIT) return text("busy");
  cache.put("count", String(n + 1), 3600);

  const name = clean(p.name, MAX.name), why = clean(p.why, MAX.why);
  const match = searchBooks(author ? title + " by " + author : title)[0] || {};
  const key = Utilities.getUuid();
  const inbox = SpreadsheetApp.getActive().getSheetByName("Inbox");
  inbox.appendRow([new Date(), title, author, name, why, "waiting", key, match.title || "", match.author || "", match.cover || "", match.pages || ""]);
  const row = inbox.getLastRow();

  const shown = match.title ? match : { title: title, author: author };
  const typedDiffers = !!match.title && norm(match.title) !== norm(title);
  const html = "💌 <b>New recommendation</b>\n\n<b>" + esc(shown.title) + "</b>" + (shown.author ? "\n" + esc(shown.author) : "") +
    (typedDiffers ? "\n<i>(they wrote “" + esc(title) + "”" + (author ? " by " + esc(author) : "") + ")</i>" : "") +
    "\n\nfrom <b>" + esc(name || "someone anonymous") + "</b>" + (why ? "\n💬 <i>“" + esc(why) + "”</i>" : "");
  const rows = [[btn("💌 Onto my doorstep", "rc:" + row + ":rec"), btn("🌙 Someday pile", "rc:" + row + ":want")]];
  rows.push((typedDiffers ? [btn("✎ Use their spelling", "rc:" + row + ":typed")] : []).concat([btn("✗ Decline", "rc:" + row + ":no")]));
  if (say(html, rows, match.cover)) return text("ok");

  // fallback: email with links
  const href = function (a) { return (APP_URL || ScriptApp.getService().getUrl()) + "?a=" + a + "&r=" + row + "&k=" + key; };
  const link = function (a, label, colour) {
    return '<a href="' + href(a) + '" style="display:inline-block;padding:10px 18px;margin-right:8px;border-radius:8px;background:' +
      colour + ';color:#fff;text-decoration:none;font-weight:600">' + label + "</a>";
  };
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: "📚 Book recommendation: " + shown.title + (shown.author ? " by " + shown.author : ""),
    htmlBody: '<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5">' +
      "<p>Someone recommended a book on your website:</p>" +
      '<p style="font-size:20px"><b>' + esc(shown.title) + "</b>" + (shown.author ? " by " + esc(shown.author) : "") + "</p>" +
      "<p>From: " + esc(name || "anonymous") + "</p>" +
      (why ? '<blockquote style="border-left:3px solid #922235;margin:0;padding-left:12px;font-style:italic">' + esc(why) + "</blockquote>" : "") +
      '<p style="margin-top:22px">' + link("approve", "✓ Onto my doorstep shelf", "#922235") + link("decline", "Decline", "#555") + "</p></div>",
  });
  return text("ok");
}

// Decide on recommendation `row`: "rec" (doorstep shelf), "want" (Someday pile), "typed" (doorstep, their spelling), "no".
function decideRec(row, action) {
  const inbox = SpreadsheetApp.getActive().getSheetByName("Inbox");
  if (!(row > 1 && row <= inbox.getLastRow())) return { ok: false, msg: "That recommendation wasn't found." };
  const v = inbox.getRange(row, 1, 1, 11).getValues()[0];
  const title = v[1], author = v[2], from = v[3], why = v[4], status = v[5];
  if (status !== "waiting") return { ok: false, msg: "Already " + esc(status) + ": <b>" + esc(title) + "</b>." };
  if (action === "no") {
    inbox.getRange(row, 6).setValue("declined");
    return { ok: true, msg: "✗ Declined <b>" + esc(title) + "</b>. It won't appear on the site." };
  }
  const useMatch = action !== "typed" && !!v[7];
  const book = { title: String(useMatch ? v[7] : title), author: String(useMatch ? v[8] : author) };
  const b = changeLibrary("recommended “" + book.title + "”", function (data) {
    let existing = findById(data, bookId(book));
    if (!existing) {
      existing = book;
      existing.status = action === "want" ? "want" : "rec";
      if (useMatch && v[9]) existing.cover = String(v[9]);
      if (useMatch && v[10]) existing.pages = +v[10];
      data.books.push(existing);
    }
    if (from) existing.from = String(from);
    if (why) existing.why = String(why);
    existing.recommended = today();
    return existing;
  });
  inbox.getRange(row, 6).setValue(action === "want" ? "approved (someday)" : "approved");
  const where = { rec: "💌 on your doorstep", want: "🌙 on the Someday Pile", reading: "🕯 on your nightstand", read: "📚 with the Devoured" }[b.status] || "in the library";
  return { ok: true, book: b, msg: "<b>" + esc(b.title) + "</b> is " + where + ". It shows on the site in a minute or two." };
}
function recButton(row, action, msg) {
  const r = decideRec(row, action);
  if (r.book) return edit(msg, r.msg + "\n\n" + cardText(r.book), cardKeyboard(r.book), r.book.cover);
  edit(msg, r.msg, []);
}

// Email links, and an old list endpoint kept so cached pages don't break.
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.a === "list") return json([]);
  const inbox = SpreadsheetApp.getActive().getSheetByName("Inbox");
  const row = Number(p.r);
  if (!(row > 1 && row <= inbox.getLastRow())) return page("That recommendation wasn't found.");
  if (!p.k || p.k !== inbox.getRange(row, 7).getValue()) return page("That link isn't valid.");
  if (p.a !== "approve" && p.a !== "decline") return page("Unknown action.");
  try {
    return page(decideRec(row, p.a === "approve" ? "rec" : "no").msg);
  } catch (err) {
    return page("⚠️ " + esc(err.message || err));
  }
}
