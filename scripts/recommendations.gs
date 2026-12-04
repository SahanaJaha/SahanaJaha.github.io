/**
 * Book recommendations for the Library page (Google Apps Script, runs in Sahana's Google account).
 *
 * Visitors send a book from the "Recommend me a book" box on library.html.
 * It lands in the "Inbox" tab of this spreadsheet and Sahana gets an email with
 * Approve / Decline buttons. Approved books move to the "Shelf" tab, which the
 * website reads (?a=list) and shows as "Recommended to me". Nothing unapproved is
 * ever shown publicly.
 *
 * Setup (once):
 *   1. sheets.new, name it "Book recommendations".
 *   2. Extensions > Apps Script, replace everything with this file, Save.
 *   3. Pick "setup" in the function menu, Run, allow the permissions.
 *   4. Deploy > New deployment > type "Web app":
 *        Execute as: Me     Who has access: Anyone
 *      Deploy, and copy the Web app URL (ends in /exec) into RECS_URL in assets/js/shelf.js.
 */

const MAX = { title: 150, author: 100, name: 60, why: 500 };
const HOURLY_LIMIT = 30; // submissions per hour from everyone together, to blunt spam

function setup() {
  const ss = SpreadsheetApp.getActive();
  const inbox = ss.getSheetByName("Inbox") || ss.insertSheet("Inbox");
  if (inbox.getLastRow() === 0) inbox.appendRow(["Received", "Title", "Author", "From", "Why", "Status", "Key"]);
  const shelf = ss.getSheetByName("Shelf") || ss.insertSheet("Shelf");
  if (shelf.getLastRow() === 0) shelf.appendRow(["Approved", "Title", "Author", "From", "Why"]);
  const blank = ss.getSheetByName("Sheet1");
  if (blank && ss.getSheets().length > 2 && blank.getLastRow() === 0) ss.deleteSheet(blank);
  MailApp.getRemainingDailyQuota(); // asks for the email permission now rather than on the first visitor
}

const clean = (v, n) => String(v || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// A visitor sends a recommendation.
function doPost(e) {
  const p = (e && e.parameter) || {};
  if (p.website) return text("ok");                        // honeypot: bots fill hidden fields
  const title = clean(p.title, MAX.title), author = clean(p.author, MAX.author);
  if (!title) return text("missing title");

  const cache = CacheService.getScriptCache();
  const n = Number(cache.get("count") || 0);
  if (n >= HOURLY_LIMIT) return text("busy");
  cache.put("count", String(n + 1), 3600);

  const name = clean(p.name, MAX.name), why = clean(p.why, MAX.why);
  const key = Utilities.getUuid();
  const inbox = SpreadsheetApp.getActive().getSheetByName("Inbox");
  inbox.appendRow([new Date(), title, author, name, why, "waiting", key]);
  const row = inbox.getLastRow();

  const url = ScriptApp.getService().getUrl();
  const link = (a, label, colour) =>
    `<a href="${url}?a=${a}&r=${row}&k=${key}" style="display:inline-block;padding:10px 18px;margin-right:8px;border-radius:8px;background:${colour};color:#fff;text-decoration:none;font-weight:600">${label}</a>`;
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: `📚 Book recommendation: ${title}${author ? " by " + author : ""}`,
    htmlBody: `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.5">
      <p>Someone recommended a book on your website:</p>
      <p style="font-size:20px"><b>${esc(title)}</b>${author ? " by " + esc(author) : ""}</p>
      <p>From: ${esc(name || "anonymous")}</p>
      ${why ? `<blockquote style="border-left:3px solid #922235;margin:0;padding-left:12px;font-style:italic">${esc(why)}</blockquote>` : ""}
      <p style="margin-top:22px">${link("approve", "✓ Approve: put it on my shelf", "#922235")}${link("decline", "Decline", "#555")}</p>
    </div>`,
  });
  return text("ok");
}

// Approve / decline links from the email, and the public list the website reads.
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.a === "list") return json(list());

  const inbox = SpreadsheetApp.getActive().getSheetByName("Inbox");
  const r = Number(p.r);
  if (!(r > 1 && r <= inbox.getLastRow())) return page("That recommendation wasn't found.");
  const [when, title, author, name, why, status, key] = inbox.getRange(r, 1, 1, 7).getValues()[0];
  if (!p.k || p.k !== key) return page("That link isn't valid.");
  if (status !== "waiting") return page(`Already ${status}: <b>${esc(title)}</b>.`);

  if (p.a === "approve") {
    SpreadsheetApp.getActive().getSheetByName("Shelf").appendRow([new Date(), title, author, name, why]);
    inbox.getRange(r, 6).setValue("approved");
    return page(`✦ <b>${esc(title)}</b> is on your “Recommended to me” shelf. It shows on the site within a minute.`);
  }
  if (p.a === "decline") {
    inbox.getRange(r, 6).setValue("declined");
    return page(`Declined <b>${esc(title)}</b>. It won't appear on the site.`);
  }
  return page("Unknown action.");
}

function list() {
  const shelf = SpreadsheetApp.getActive().getSheetByName("Shelf");
  if (!shelf || shelf.getLastRow() < 2) return [];
  return shelf.getRange(2, 1, shelf.getLastRow() - 1, 5).getValues()
    .filter(r => r[1])
    .map(([when, title, author, name, why]) => ({
      title: String(title), author: String(author), from: String(name), why: String(why),
      date: when instanceof Date ? when.toISOString().slice(0, 10) : "",
    }))
    .reverse(); // newest first
}

const text = s => ContentService.createTextOutput(s);
const json = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const page = msg => HtmlService.createHtmlOutput(
  `<div style="font-family:Georgia,serif;font-size:18px;max-width:520px;margin:60px auto;padding:0 20px;line-height:1.5">${msg}
   <p><a href="https://sahanajaha.github.io/library.html" target="_blank">Open the Library →</a></p></div>`).setTitle("Library");
