/* The Writing Desk (writing-desk.html)

   On the desk, for everyone to see:
   - a typewriter that types a line or two from one of my poems (data/poems.json), different every visit
   - loose manuscript pages: my newest poems, each opening on the Poetry page
   - half-finished drafts lying out, and crumpled ones in the bin (data/desk.json, added from
     Telegram with /draft and /scrap in the Library bot, see scripts/recommendations.gs)

   At the desk, private to whoever is sitting there (saved only in this browser's localStorage):
   - today's list: daily tasks, with "every day" tasks that come back unticked each morning
   - a study hourglass that chimes and gives a keepsake for every full hour
   - the ideas notebook */

(() => {
  const root = document.getElementById("desk");
  if (!root) return;

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const pretty = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${+m[3]} ${MONTHS[m[2] - 1]} ${m[1]}` : ""; };
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ink = s => esc(s).replace(/~~(.+?)~~/g, "<s>$1</s>");   // ~~struck out~~ words in drafts
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- private storage (this browser only) ---------- */
  const KEY = "writing-desk";
  const blank = () => ({ tasks: [], ideas: [], timer: { running: false, since: 0, banked: 0, awarded: 0 }, keepsakes: {}, studied: {}, mute: false });
  let store = blank();
  try { store = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { /* private window: works, just won't remember */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } };

  /* ================= the desk scene ================= */
  const KEYS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
  root.innerHTML = `
    <div class="desk">
      <div class="desk-top">
        <section class="tw" aria-label="Typewriter">
          <div class="tw-carriage">
            <div class="tw-paper">
              <div class="tw-type" aria-hidden="true"><span class="tw-text"></span><span class="tw-caret"></span></div>
              <p class="sr-only tw-sr" aria-live="polite"></p>
              <div class="tw-from"></div>
            </div>
            <div class="tw-roller"><i></i><i></i></div>
          </div>
          <div class="tw-body">
            <span class="tw-bell" aria-hidden="true"></span>
            <div class="tw-plate">SJ · No. VII</div>
            <div class="tw-keys" aria-hidden="true">${KEYS.map(r => `<div>${[...r].map(k => `<span class="tw-key" data-k="${k}">${k}</span>`).join("")}</div>`).join("")}</div>
            <div class="tw-space" aria-hidden="true"></div>
          </div>
          <button class="tw-return" type="button"><i class="fa-solid fa-arrow-turn-down fa-flip-horizontal"></i> Return the carriage</button>
        </section>

        <section class="dk-pile" aria-label="My newest poems"><p class="dk-wait">gathering the pages…</p></section>

        <section class="dk-drafts" aria-label="Half-finished drafts">
          <div class="dk-label">half-finished</div>
          <div class="dk-draft-row"></div>
        </section>

        <div class="dk-props">
          <button class="dk-prop dk-ink" type="button" aria-label="Dip the quill (types a new line)">
            <svg viewBox="0 0 96 132" aria-hidden="true">
              <defs>
                <radialGradient id="dkGlass" cx=".32" cy=".28" r=".85"><stop offset="0" stop-color="#4a3a4e"/><stop offset=".5" stop-color="#1b111d"/><stop offset="1" stop-color="#060308"/></radialGradient>
                <linearGradient id="dkBrass" x1="0" x2="1"><stop offset="0" stop-color="#5e4520"/><stop offset=".45" stop-color="#e2c27a"/><stop offset=".7" stop-color="#a8813f"/><stop offset="1" stop-color="#5e4520"/></linearGradient>
                <linearGradient id="dkVane" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#9c8f80"/><stop offset=".45" stop-color="#ddd2c2"/><stop offset="1" stop-color="#f6f0e6"/></linearGradient>
              </defs>
              <g class="dk-quill">
                <path d="M45 84 C 54 58, 70 30, 90 6" fill="none" stroke="#c9bba6" stroke-width="1.4" stroke-linecap="round"/>
                <path d="M53 60 C 50 44, 62 24, 90 6 C 80 22, 68 40, 56 58 Z" fill="url(#dkVane)" opacity=".95"/>
                <path d="M57 64 C 71 54, 84 34, 90 6 C 82 24, 72 44, 56 60 Z" fill="url(#dkVane)" opacity=".8"/>
                <path d="M58 52 l-5 -3 M62 46 l-6 -4 M66 40 l-6 -5 M71 33 l-5 -6 M60 56 l6 -1 M65 50 l7 -1 M70 43 l7 -2 M75 36 l6 -3" stroke="rgba(110,95,85,.4)" stroke-width=".6"/>
              </g>
              <rect x="33" y="62" width="30" height="7" rx="2" fill="url(#dkBrass)"/>
              <rect x="36" y="68" width="24" height="10" rx="2" fill="#120a14"/>
              <path d="M16 86 Q16 77 26 77 H70 Q80 77 80 86 V118 Q80 128 70 128 H26 Q16 128 16 118 Z" fill="url(#dkGlass)"/>
              <path d="M16 112 H80 V118 Q80 128 70 128 H26 Q16 128 16 118 Z" fill="rgba(20,8,28,.6)"/>
              <rect x="22" y="84" width="3.5" height="30" rx="1.7" fill="rgba(255,255,255,.14)"/>
              <path d="M24 82 Q25 79.5 29 79.5" stroke="rgba(255,255,255,.3)" stroke-width="2" stroke-linecap="round" fill="none"/>
              <rect x="70" y="88" width="2" height="22" rx="1" fill="rgba(255,255,255,.06)"/>
            </svg>
          </button>
          <button class="dk-prop dk-watch" type="button" aria-label="Pocket watch">
            <svg viewBox="0 0 100 124" aria-hidden="true">
              <defs>
                <radialGradient id="dkCase" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#f6dc96"/><stop offset=".5" stop-color="#b38a42"/><stop offset="1" stop-color="#5a4019"/></radialGradient>
                <radialGradient id="dkFace" cx=".45" cy=".4" r=".75"><stop offset="0" stop-color="#f7efe0"/><stop offset="1" stop-color="#ddd0b8"/></radialGradient>
              </defs>
              <circle cx="50" cy="9" r="6.5" fill="none" stroke="url(#dkBrass)" stroke-width="2.6"/>
              <rect x="45" y="14" width="10" height="9" rx="2.5" fill="url(#dkBrass)"/>
              <circle cx="50" cy="73" r="45" fill="url(#dkCase)"/>
              <circle cx="50" cy="73" r="39.5" fill="none" stroke="rgba(60,40,15,.55)" stroke-width="1.2"/>
              <circle cx="50" cy="73" r="37" fill="url(#dkFace)"/>
              <g class="dk-ticks" stroke="#3a2a24" stroke-linecap="round"></g>
              <text x="50" y="49" text-anchor="middle" font-family="Cormorant Garamond, serif" font-size="9" font-weight="600" fill="#3a2a24">XII</text>
              <line class="dk-h" x1="50" y1="73" x2="50" y2="54" stroke="#2a1a16" stroke-width="2.6" stroke-linecap="round"/>
              <line class="dk-m" x1="50" y1="73" x2="50" y2="45" stroke="#2a1a16" stroke-width="1.6" stroke-linecap="round"/>
              <line class="dk-s" x1="50" y1="79" x2="50" y2="43" stroke="#8e1a2e" stroke-width=".8" stroke-linecap="round"/>
              <circle cx="50" cy="73" r="2.2" fill="#8e1a2e"/>
              <ellipse cx="38" cy="58" rx="16" ry="9" fill="rgba(255,255,255,.18)" transform="rotate(-30 38 58)"/>
            </svg>
          </button>
          <button class="dk-prop dk-cdl" type="button" aria-label="Blow out the candle" aria-pressed="false">
            <span class="cdl-flame"><span class="cdl-fl"></span></span>
            <span class="cdl-smoke" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="cdl-wick"></span>
            <span class="cdl-wax"></span>
            <span class="cdl-holder"></span>
          </button>
        </div>
      </div>
      <div class="desk-edge"></div>
      <div class="dk-floor">
        <span class="dk-leg"></span>
        <span class="dk-leg"></span>
        <div class="dk-binwrap">
          <div class="dk-bin" role="group" aria-label="The bin: crumpled drafts">
            <div class="dk-balls"></div>
            <div class="dk-basket"></div>
          </div>
          <div class="dk-bin-cap"></div>
        </div>
      </div>
    </div>`;

  /* ---------- typewriter ---------- */
  const paperText = root.querySelector(".tw-text"), from = root.querySelector(".tw-from"), sr = root.querySelector(".tw-sr");
  const carriage = root.querySelector(".tw-carriage"), bell = root.querySelector(".tw-bell");
  const keyEls = Object.fromEntries([...root.querySelectorAll(".tw-key")].map(k => [k.dataset.k, k]));
  let poems = [], lastLine = "", typing;

  function linesOf(p) {
    const raw = p.form === "verse" ? p.text.split(/\n+/) : p.text.split(/(?<=[.!?…])\s+/);
    const ls = raw.map(x => x.trim()).filter(Boolean);
    const out = [];
    for (let i = 0; i < ls.length; i++) {
      let line = ls[i];
      if (p.form === "verse" && line.length < 45 && ls[i + 1]) line += "\n" + ls[i + 1];   // a short verse line brings its neighbour
      if (line.length >= 18 && line.length <= 130) out.push(line);
    }
    return out;
  }
  function pickLine() {
    for (let tries = 0; tries < 30; tries++) {
      const r = Math.random();
      const p = poems[Math.floor(r * r * poems.length)];        // leans towards the newer poems
      const ls = linesOf(p);
      if (!ls.length) continue;
      const line = ls[Math.floor(Math.random() * ls.length)];
      if (line !== lastLine || tries > 10) return { line, p };
    }
    return null;
  }
  function press(ch) {
    const k = keyEls[(ch || "").toUpperCase()];
    if (!k) return;
    k.classList.add("down");
    setTimeout(() => k.classList.remove("down"), 90);
  }
  function typeLine() {
    if (!poems.length) return;
    const pick = pickLine();
    if (!pick) return;
    lastLine = pick.line;
    clearTimeout(typing);
    from.classList.remove("show");
    carriage.style.setProperty("--car", "0px");
    paperText.textContent = "";
    const finish = () => {
      from.innerHTML = `— from <a href="poetry.html#poem-${esc(pick.p.code)}">${esc(pick.p.title || "untitled")}</a>, ${pretty(pick.p.posted)}`;
      from.classList.add("show");
      sr.textContent = `${pick.line} (from ${pick.p.title || "an untitled poem"})`;
      bell.classList.remove("ding"); void bell.offsetWidth; bell.classList.add("ding");
    };
    if (reduce) { paperText.textContent = pick.line; return finish(); }
    let i = 0;
    const text = pick.line;
    const step = () => {
      i++;
      paperText.textContent = text.slice(0, i);
      press(text[i - 1]);
      carriage.style.setProperty("--car", `${-Math.round((i % 60) / 60 * 26)}px`);   // the carriage creeps left as it types
      if (i < text.length) typing = setTimeout(step, 34 + Math.random() * 70 + (/[,.;:!?\n]/.test(text[i - 1]) ? 220 : 0));
      else finish();
    };
    typing = setTimeout(step, 450);
  }
  root.querySelector(".tw-return").addEventListener("click", typeLine);

  /* ---------- the props: they notice you ----------
     - the candle flame leans away from the pointer and flutters when it moves fast nearby;
       click to blow it out (the desk goes dim, a wisp of smoke) and again to relight
     - the pocket watch keeps the visitor's real time
     - dipping the quill in the ink types a fresh line */
  const deskTop = root.querySelector(".desk-top");
  const cdl = root.querySelector(".dk-cdl"), flame = cdl.querySelector(".cdl-flame");
  let lean = 0, want = 0, flutter = 0, lastX = 0, lastY = 0, lastT = 0, raf = 0;
  function placeGlow() {
    const d = deskTop.getBoundingClientRect(), f = flame.getBoundingClientRect();
    deskTop.style.setProperty("--lx", `${f.left + f.width / 2 - d.left}px`);
    deskTop.style.setProperty("--ly", `${f.top + f.height / 2 - d.top}px`);
  }
  function animateFlame() {
    lean += (want - lean) * 0.12;
    flutter *= 0.92;
    want *= 0.96;
    flame.style.setProperty("--lean", `${lean.toFixed(2)}deg`);
    flame.style.setProperty("--stretch", (1 + flutter * 0.25 + Math.abs(lean) / 90).toFixed(3));
    flame.style.setProperty("--wobble", `${((Math.random() - 0.5) * flutter * 8).toFixed(2)}deg`);
    raf = Math.abs(lean) > 0.05 || Math.abs(want) > 0.05 || flutter > 0.02 ? requestAnimationFrame(animateFlame) : 0;
  }
  if (!reduce) addEventListener("pointermove", e => {
    if (cdl.classList.contains("out")) return;
    const f = flame.getBoundingClientRect();
    const dx = e.clientX - (f.left + f.width / 2), dy = e.clientY - (f.top + f.height / 2);
    const dist = Math.hypot(dx, dy);
    const near = Math.max(0, 1 - dist / 280);
    if (!near) return;
    const now = performance.now(), dt = Math.max(16, now - lastT);
    const speed = Math.min(3, Math.hypot(e.clientX - lastX, e.clientY - lastY) / dt);
    lastX = e.clientX; lastY = e.clientY; lastT = now;
    want = Math.max(-28, Math.min(28, (dx > 0 ? 1 : -1) * near * (14 + speed * 10)));   // lean away from the pointer
    flutter = Math.min(1, flutter + near * speed * 0.5);
    if (!raf) raf = requestAnimationFrame(animateFlame);
  }, { passive: true });
  cdl.addEventListener("click", () => {
    const out = !cdl.classList.contains("out");
    cdl.classList.toggle("out", out);
    cdl.classList.remove("relit"); void cdl.offsetWidth;
    if (!out) cdl.classList.add("relit");
    deskTop.classList.toggle("dim", out);
    cdl.setAttribute("aria-pressed", out);
    cdl.setAttribute("aria-label", out ? "Light the candle" : "Blow out the candle");
  });
  placeGlow();
  addEventListener("resize", placeGlow);
  setTimeout(placeGlow, 800);

  const watch = root.querySelector(".dk-watch svg");
  watch.querySelector(".dk-ticks").innerHTML = Array.from({ length: 12 }, (_, i) =>
    i ? `<line x1="50" y1="39" x2="50" y2="${i % 3 ? 42 : 44}" stroke-width="${i % 3 ? 0.8 : 1.4}" transform="rotate(${i * 30} 50 73)"/>` : "").join("");
  const hands = ["h", "m", "s"].map(k => watch.querySelector(".dk-" + k));
  function setWatch() {
    const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    [h * 30, m * 6, s * 6].forEach((a, i) => hands[i].setAttribute("transform", `rotate(${a} 50 73)`));
    root.querySelector(".dk-watch").setAttribute("aria-label", `Pocket watch: ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
  }
  setWatch();
  setInterval(setWatch, 1000);
  root.querySelector(".dk-watch").addEventListener("click", e => {
    const w = e.currentTarget; w.classList.remove("tilt"); void w.offsetWidth; w.classList.add("tilt");
  });

  const inkwell = root.querySelector(".dk-ink");
  inkwell.addEventListener("click", () => {
    inkwell.classList.remove("dip"); void inkwell.offsetWidth; inkwell.classList.add("dip");
    setTimeout(typeLine, reduce ? 0 : 650);
  });

  /* ---------- manuscript pile: the newest poems ---------- */
  const SPOTS = [[20, 44, -2.5], [2, 14, -7], [28, 0, 5], [8, 30, 3.5], [16, 58, -4.5]];   // x %, y px, tilt
  function pile() {
    const el = root.querySelector(".dk-pile");
    const newest = poems.slice(0, 5);
    if (!newest.length) { el.innerHTML = ""; return; }
    el.innerHTML = `<div class="dk-label">the newest pages</div>` + newest.map((p, i) => {
      const [x, y, r] = SPOTS[i];
      const body = p.form === "verse" ? p.text.split(/\n/).slice(0, 7).join("\n") : p.text.slice(0, 260) + (p.text.length > 260 ? "…" : "");
      return `<a class="ms" href="poetry.html#poem-${esc(p.code)}" style="--x:${x}%;--y:${y}px;--r:${r}deg;z-index:${10 - i}">
        <span class="ms-date">${pretty(p.posted)}</span>
        <span class="ms-title">${esc(p.title || "untitled")}</span>
        <span class="ms-lines">${esc(body)}</span>
      </a>`;
    }).reverse().join("");
  }

  /* ---------- drafts on the desk, and crumpled ones in the bin ---------- */
  function drafts(list) {
    const row = root.querySelector(".dk-draft-row");
    const live = list.filter(d => d.state !== "crumpled").sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    // each draft is a loosely rolled scroll tossed on the desk: a few words peek out of the unrolled end,
    // and clicking it unrolls the whole thing, however long
    const peek = d => d.text.replace(/~~(.+?)~~/g, "").split(/\n/).map(x => x.trim()).filter(Boolean).slice(0, 2).join(" / ");
    row.innerHTML = live.length ? live.slice(0, 6).map((d, i) => {
      const h = hash(d.id || d.text);
      const tilt = ((h % 23) - 11) * 0.9;                       // degrees, the same every visit
      const len = 150 + Math.min(80, d.text.length / 6) + (h >>> 6) % 20;
      return `<button class="scroll" type="button" data-draft="${i}" style="--r:${tilt.toFixed(1)}deg;--w:${Math.round(len)}px;--y:${(h >>> 11) % 14}px"
        aria-label="Unroll a draft from ${pretty(d.date) || "some night"}">
        <span class="sc-sheet"><span class="sc-peek">${esc(peek(d))}</span></span>
        <span class="sc-roll"><span class="sc-tie"></span></span>
      </button>`;
    }).join("")
      : `<div class="scroll empty" style="--r:-4deg;--w:200px;--y:0px"><span class="sc-sheet"><span class="sc-peek">nothing half-finished right now</span></span><span class="sc-roll"></span></div>`;
    row.onclick = e => {
      const b = e.target.closest("[data-draft]");
      if (b) unroll(live[b.dataset.draft]);
    };

    const scraps = list.filter(d => d.state === "crumpled").sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 8);
    root.querySelector(".dk-balls").innerHTML = scraps.map((d, i) => {
      const h = hash(d.id || d.text);
      const left = 8 + ((i * 37 + h % 17) % 64);
      const up = (h >>> 5) % 16 + (i % 2) * 8;
      return `<button class="dk-ball" data-scrap="${i}" style="left:${left}%;bottom:${up}px;--r:${(h >>> 9) % 360}deg"
        aria-label="Uncrumple a draft from ${pretty(d.date) || "some night"}"></button>`;
    }).join("");
    root.querySelector(".dk-bin-cap").textContent = scraps.length ? `the bin · ${scraps.length} crumpled ${scraps.length === 1 ? "draft" : "drafts"}` : "the bin is empty, for now";
    root.querySelector(".dk-balls").onclick = e => {
      const b = e.target.closest("[data-scrap]");
      if (b) unfold(scraps[b.dataset.scrap]);
    };
  }
  let unrollDlg;
  function unroll(d) {
    if (!unrollDlg) {
      unrollDlg = document.createElement("dialog");
      unrollDlg.className = "dk-unroll";
      document.body.append(unrollDlg);
      unrollDlg.addEventListener("click", e => { if (e.target === unrollDlg || e.target.closest(".dk-uf-close")) unrollDlg.close(); });
    }
    unrollDlg.innerHTML = `
      <div class="ur">
        <span class="ur-roll"></span>
        <div class="ur-sheet">
          <span class="dk-draft-date">${pretty(d.date)} · unfinished</span>
          <div class="dk-uf-text">${ink(d.text)}<span class="dk-trail">…</span></div>
        </div>
        <span class="ur-roll"></span>
        <button class="dk-uf-close" type="button">roll it back up</button>
      </div>`;
    unrollDlg.showModal();
    unrollDlg.querySelector(".ur-sheet").scrollTop = 0;
  }
  let unfoldDlg;
  function unfold(d) {
    if (!unfoldDlg) {
      unfoldDlg = document.createElement("dialog");
      unfoldDlg.className = "dk-unfold";
      document.body.append(unfoldDlg);
      unfoldDlg.addEventListener("click", e => { if (e.target === unfoldDlg || e.target.closest(".dk-uf-close")) unfoldDlg.close(); });
    }
    unfoldDlg.innerHTML = `
      <div class="dk-uf-paper">
        <span class="dk-draft-date">${pretty(d.date)}</span>
        <div class="dk-uf-text">${ink(d.text)}</div>
        <button class="dk-uf-close" type="button">crumple it back</button>
      </div>`;
    unfoldDlg.showModal();
  }

  Promise.all([
    fetch("data/poems.json", { cache: "no-cache" }).then(r => r.json()).catch(() => []),
    fetch("data/desk.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([p, d]) => {
    poems = (p || []).filter(x => x && x.text).sort((a, b) => (b.posted || "").localeCompare(a.posted || ""));
    pile();
    drafts((d && d.drafts) || []);
    typeLine();
  });

  /* ================= at the desk: private tools ================= */
  const tools = document.getElementById("desk-tools");
  if (!tools) return;
  tools.innerHTML = `
    <section class="pad" aria-label="Today's list">
      <header class="pad-head"><span>Today's list</span><span class="pad-date"></span></header>
      <ul class="pad-list"></ul>
      <form class="pad-add" autocomplete="off">
        <input name="t" maxlength="140" placeholder="add a task…" aria-label="New task">
        <button type="button" class="pad-every" aria-pressed="false" title="Repeat every day"><i class="fa-solid fa-repeat"></i><span>every day</span></button>
        <button type="submit" class="pad-plus" aria-label="Add task"><i class="fa-solid fa-plus"></i></button>
      </form>
      <footer class="pad-foot"><span class="pad-count"></span><button type="button" class="pad-clear">clear finished</button></footer>
    </section>

    <section class="hg-panel" aria-label="Study hourglass">
      <button class="hg" type="button" aria-label="Turn the hourglass to start">
        <span class="hg-glass" aria-hidden="true">
          <span class="hg-bulb top"><span class="hg-sand"></span></span>
          <span class="hg-bulb bottom"><span class="hg-sand"></span></span>
          <span class="hg-stream"></span>
        </span>
      </button>
      <div class="hg-side">
        <div class="hg-k">Study hourglass</div>
        <div class="hg-time" role="timer">0:00:00</div>
        <div class="hg-sub"></div>
        <div class="hg-btns">
          <button type="button" class="btn hg-go"><i class="fa-solid fa-play"></i>Start</button>
          <button type="button" class="btn ghost hg-stop"><i class="fa-solid fa-flag-checkered"></i>Finish</button>
          <button type="button" class="hg-mute" aria-pressed="false" title="Chime on/off"><i class="fa-solid fa-bell"></i></button>
        </div>
        <div class="hg-today"></div>
      </div>
      <div class="curio">
        <div class="hg-k">The curio tray <span class="curio-n"></span></div>
        <div class="curio-row"></div>
      </div>
    </section>

    <section class="nb" aria-label="The ideas notebook">
      <header class="nb-head">
        <h3>The ideas notebook</h3>
        <div class="nb-tools">
          <input class="nb-search" type="search" placeholder="search…" aria-label="Search ideas">
          <button type="button" class="nb-io" data-io="out" title="Download a backup"><i class="fa-solid fa-download"></i></button>
          <label class="nb-io" title="Restore from a backup"><i class="fa-solid fa-upload"></i><input type="file" accept="application/json,.json" hidden></label>
        </div>
      </header>
      <div class="nb-tags" role="group" aria-label="Show"></div>
      <form class="nb-add" autocomplete="off">
        <textarea name="t" rows="2" maxlength="1200" placeholder="an idea, before it escapes…" aria-label="New idea"></textarea>
        <div class="nb-add-row">
          <div class="nb-pick" role="radiogroup" aria-label="Kind of idea"></div>
          <button type="submit" class="btn"><i class="fa-solid fa-pen-nib"></i>Jot it down</button>
        </div>
      </form>
      <div class="nb-grid"></div>
    </section>`;

  /* ---------- today's list ---------- */
  const padList = tools.querySelector(".pad-list"), padForm = tools.querySelector(".pad-add"), everyBtn = tools.querySelector(".pad-every");
  const isDone = t => t.every ? t.done === dayKey() : !!t.done;
  const visible = () => {
    const today = dayKey();
    return store.tasks.filter(t => t.every || !t.done || t.done === today);
  };
  function renderTasks() {
    const now = new Date(), today = dayKey(now);
    tools.querySelector(".pad-date").textContent = `${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;
    const list = visible().sort((a, b) => isDone(a) - isDone(b));
    padList.innerHTML = list.length ? list.map(t => `
      <li class="${isDone(t) ? "done" : ""}" data-id="${t.id}">
        <button type="button" class="pad-check" aria-pressed="${isDone(t)}" aria-label="${isDone(t) ? "Untick" : "Tick off"} ${esc(t.text)}"></button>
        <span class="pad-t">${esc(t.text)}</span>
        ${t.every ? `<span class="pad-tag" title="every day"><i class="fa-solid fa-repeat"></i></span>` : t.made && t.made < today && !t.done ? `<span class="pad-tag">since ${pretty(t.made).replace(/ \d{4}$/, "")}</span>` : ""}
        <button type="button" class="pad-x" aria-label="Delete ${esc(t.text)}"><i class="fa-solid fa-xmark"></i></button>
      </li>`).join("") : `<li class="pad-empty">a clean page. what's first?</li>`;
    const done = list.filter(isDone).length;
    tools.querySelector(".pad-count").textContent = list.length ? (done === list.length ? `all ${done} done ✦` : `${done} of ${list.length} done`) : "";
  }
  padForm.addEventListener("submit", e => {
    e.preventDefault();
    const text = padForm.t.value.trim();
    if (!text) return;
    store.tasks.push({ id: uid(), text, every: everyBtn.getAttribute("aria-pressed") === "true", done: null, made: dayKey() });
    padForm.t.value = "";
    save(); renderTasks();
  });
  everyBtn.addEventListener("click", () => everyBtn.setAttribute("aria-pressed", everyBtn.getAttribute("aria-pressed") !== "true"));
  padList.addEventListener("click", e => {
    const li = e.target.closest("li[data-id]"); if (!li) return;
    const t = store.tasks.find(x => x.id === li.dataset.id); if (!t) return;
    if (e.target.closest(".pad-check")) t.done = isDone(t) ? null : dayKey();
    else if (e.target.closest(".pad-x")) store.tasks.splice(store.tasks.indexOf(t), 1);
    else return;
    save(); renderTasks();
  });
  tools.querySelector(".pad-clear").addEventListener("click", () => {
    store.tasks = store.tasks.filter(t => t.every || !t.done);
    save(); renderTasks();
  });

  /* ---------- study hourglass ---------- */
  const HOUR = 3600000;
  const KEEPSAKES = [
    ["key", "fa-key", "a brass key"], ["feather", "fa-feather-pointed", "a raven's feather"], ["moon", "fa-moon", "a sliver of moon"],
    ["gem", "fa-gem", "a garnet"], ["letter", "fa-envelope", "a sealed letter"], ["knight", "fa-chess-knight", "a chess knight"],
    ["ring", "fa-ring", "a silver ring"], ["skull", "fa-skull", "a tiny skull"], ["sprig", "fa-seedling", "a pressed sprig"],
    ["candle", "fa-fire-flame-curved", "a candle flame"], ["compass", "fa-compass", "a little compass"], ["scroll", "fa-scroll", "a rolled map"],
  ];
  const RARE = [["star", "fa-star", "a fallen star"], ["crown", "fa-crown", "a gilded crown"]];   // for the third hour and beyond
  const ALL = Object.fromEntries([...KEEPSAKES, ...RARE].map(k => [k[0], k]));
  const T = store.timer;
  const elapsed = () => T.banked + (T.running ? Date.now() - T.since : 0);
  const clock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
  const short = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`; };
  const hg = tools.querySelector(".hg"), goBtn = tools.querySelector(".hg-go"), muteBtn = tools.querySelector(".hg-mute");
  let audio;

  function chime() {
    if (store.mute) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      const t0 = audio.currentTime + 0.05;
      [659.25, 783.99, 987.77, 1318.51, 987.77, 1318.51].forEach((f, i) => {     // a little music-box arpeggio
        const t = t0 + i * 0.16 + (i > 3 ? 0.18 : 0);
        [1, 2.01].forEach((mult, j) => {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = "sine"; o.frequency.value = f * mult;
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(j ? 0.05 : 0.16, t + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
          o.connect(g).connect(audio.destination);
          o.start(t); o.stop(t + 1.9);
        });
      });
    } catch (e) { /* no sound available */ }
  }
  function earn(hourNo) {
    const pool = hourNo >= 3 && Math.random() < 0.5 ? RARE : KEEPSAKES;
    const fresh = pool.filter(k => !store.keepsakes[k[0]]);
    const k = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    store.keepsakes[k[0]] = (store.keepsakes[k[0]] || 0) + 1;
    save();
    chime();
    hg.classList.remove("flip"); void hg.offsetWidth; hg.classList.add("flip");
    renderCurio(k[0]);
    reward(hourNo, k);
  }
  let rewardDlg;
  function reward(hourNo, k) {
    if (!rewardDlg) {
      rewardDlg = document.createElement("dialog");
      rewardDlg.className = "hg-reward";
      document.body.append(rewardDlg);
      rewardDlg.addEventListener("click", e => { if (e.target === rewardDlg || e.target.closest(".hg-r-ok")) rewardDlg.close(); });
    }
    const WORDS = ["", "One hour", "Two hours", "Three hours", "Four hours", "Five hours", "Six hours"];
    rewardDlg.innerHTML = `
      <div class="hg-r-card">
        <div class="hg-r-sparks" aria-hidden="true">${"<i></i>".repeat(10)}</div>
        <div class="hg-r-k">${WORDS[hourNo] || `${hourNo} hours`} of study ✦</div>
        <div class="hg-r-obj"><i class="fa-solid ${k[1]}"></i></div>
        <p>You earned <b>${k[2]}</b> for the curio tray.</p>
        <button type="button" class="btn hg-r-ok">Back to it</button>
      </div>`;
    if (!rewardDlg.open) rewardDlg.showModal();
  }
  function renderCurio(fresh) {
    const owned = Object.entries(store.keepsakes).filter(([id]) => ALL[id]);
    const n = owned.reduce((s, [, c]) => s + c, 0);
    tools.querySelector(".curio-n").textContent = n ? `· ${n}` : "";
    tools.querySelector(".curio-row").innerHTML = owned.length
      ? owned.map(([id, c]) => `<span class="curio-item ${id === fresh ? "new" : ""} ${RARE.some(r => r[0] === id) ? "rare" : ""}" title="${esc(ALL[id][2])}${c > 1 ? ` × ${c}` : ""}">
          <i class="fa-solid ${ALL[id][1]}"></i>${c > 1 ? `<b>${c}</b>` : ""}</span>`).join("")
      : `<span class="curio-empty">Study for a full hour to earn your first keepsake.</span>`;
  }
  function tick() {
    const ms = elapsed();
    const hours = Math.floor(ms / HOUR);
    while (T.awarded < hours) { T.awarded++; save(); earn(T.awarded); }
    const frac = (ms % HOUR) / HOUR;
    hg.style.setProperty("--frac", frac.toFixed(4));
    hg.classList.toggle("running", T.running);
    hg.classList.toggle("resting", !T.running && ms > 0);   // paused: laid on its side, so the sand stops
    hg.setAttribute("aria-label", T.running ? "Lay the hourglass on its side to pause" : ms ? "Stand the hourglass up to carry on" : "Turn the hourglass to start");
    tools.querySelector(".hg-time").textContent = clock(ms);
    const left = HOUR - (ms % HOUR);
    tools.querySelector(".hg-sub").textContent = !ms ? "Turn the hourglass to begin."
      : T.running ? `${Math.ceil(left / 60000)} min to your ${T.awarded ? "next" : "first"} keepsake`
      : `Resting on its side · ${Math.ceil(left / 60000)} min to go when you stand it up`;
    const today = (store.studied[dayKey()] || 0) + ms;
    const total = Object.values(store.studied).reduce((s, v) => s + v, 0) + ms;
    tools.querySelector(".hg-today").textContent = total >= 60000 ? `Today ${short(today)} · all time ${short(total)}` : "";
    goBtn.innerHTML = T.running ? `<i class="fa-solid fa-pause"></i>Pause` : `<i class="fa-solid fa-play"></i>${ms ? "Resume" : "Start"}`;
    document.title = T.running ? `⏳ ${clock(ms)} · Writing Desk` : baseTitle;
  }
  const baseTitle = document.title;
  function startStop(turn) {
    if (T.running) { T.banked = elapsed(); T.running = false; }
    else {
      if (turn && !elapsed() && !reduce) { hg.classList.remove("flip"); void hg.offsetWidth; hg.classList.add("flip"); }   // a fresh start: turn it over
      T.running = true; T.since = Date.now();
      try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { /* ignore */ }   // unlock sound on this tap
    }
    save(); tick();
  }
  goBtn.addEventListener("click", () => startStop(false));
  hg.addEventListener("click", () => startStop(true));
  hg.addEventListener("animationend", () => hg.classList.remove("flip"));
  tools.querySelector(".hg-stop").addEventListener("click", () => {
    const ms = elapsed();
    if (!ms) return;
    store.studied[dayKey()] = (store.studied[dayKey()] || 0) + ms;
    Object.assign(T, { running: false, since: 0, banked: 0, awarded: 0 });
    save(); tick();
  });
  const paintMute = () => {
    muteBtn.setAttribute("aria-pressed", store.mute);
    muteBtn.innerHTML = `<i class="fa-solid ${store.mute ? "fa-bell-slash" : "fa-bell"}"></i>`;
  };
  muteBtn.addEventListener("click", () => { store.mute = !store.mute; save(); paintMute(); if (!store.mute) chime(); });
  paintMute();
  renderCurio();
  tick();
  setInterval(tick, 1000);

  /* ---------- the ideas notebook ---------- */
  const TAGS = [["writing", "Writing", "fa-pen-nib"], ["site", "Website", "fa-globe"], ["research", "Research", "fa-flask"], ["life", "Life", "fa-seedling"], ["other", "Other", "fa-star"]];
  const TAG = Object.fromEntries(TAGS.map(t => [t[0], t]));
  const nb = tools.querySelector(".nb"), grid = nb.querySelector(".nb-grid"), nbForm = nb.querySelector(".nb-add");
  let showTag = "all", query = "", pickTag = "writing";
  nb.querySelector(".nb-tags").innerHTML = [["all", "All"], ...TAGS].map(([id, label]) =>
    `<button type="button" class="chip ${id === "all" ? "on" : ""}" data-tag="${id}">${esc(label)}</button>`).join("");
  const paintPick = () => {
    nb.querySelector(".nb-pick").innerHTML = TAGS.map(([id, label, icon]) =>
      `<button type="button" role="radio" aria-checked="${id === pickTag}" data-pick="${id}" title="${label}"><i class="fa-solid ${icon}"></i><span>${label}</span></button>`).join("");
  };
  paintPick();
  function renderIdeas() {
    const q = query.toLowerCase();
    const list = store.ideas
      .filter(i => (showTag === "all" || i.tag === showTag) && (!q || i.text.toLowerCase().includes(q)))
      .sort((a, b) => (b.pin - a.pin) || (b.at || 0) - (a.at || 0));
    grid.innerHTML = list.length ? list.map(i => {
      const tilt = (((hash(i.id) % 7) - 3) * 0.6).toFixed(1);
      return `<article class="idea ${i.tag} ${i.pin ? "pinned" : ""}" data-id="${i.id}" style="--r:${tilt}deg">
        <div class="idea-top"><span><i class="fa-solid ${(TAG[i.tag] || TAG.other)[2]}"></i> ${pretty(dayKey(new Date(i.at)))}</span>
          <span><button type="button" class="idea-pin" aria-pressed="${!!i.pin}" title="${i.pin ? "Unpin" : "Pin to the top"}"><i class="fa-solid fa-thumbtack"></i></button>
          <button type="button" class="idea-x" title="Tear out"><i class="fa-solid fa-xmark"></i></button></span></div>
        <div class="idea-t" contenteditable="plaintext-only" spellcheck="true" aria-label="Edit idea">${esc(i.text)}</div>
      </article>`;
    }).join("") : `<p class="nb-empty">${store.ideas.length ? "Nothing matches." : "The first page is blank. Every good thing starts as a scribble here."}</p>`;
  }
  nbForm.addEventListener("submit", e => {
    e.preventDefault();
    const text = nbForm.t.value.trim();
    if (!text) return;
    store.ideas.push({ id: uid(), text, tag: pickTag, at: Date.now(), pin: false });
    nbForm.t.value = "";
    save(); renderIdeas();
  });
  nbForm.t.addEventListener("keydown", e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) nbForm.requestSubmit(); });
  nb.querySelector(".nb-pick").addEventListener("click", e => {
    const b = e.target.closest("[data-pick]"); if (!b) return;
    pickTag = b.dataset.pick; paintPick();
  });
  nb.querySelector(".nb-tags").addEventListener("click", e => {
    const b = e.target.closest("[data-tag]"); if (!b) return;
    showTag = b.dataset.tag;
    nb.querySelectorAll(".nb-tags .chip").forEach(x => x.classList.toggle("on", x === b));
    renderIdeas();
  });
  nb.querySelector(".nb-search").addEventListener("input", e => { query = e.target.value.trim(); renderIdeas(); });
  grid.addEventListener("click", e => {
    const card = e.target.closest(".idea"); if (!card) return;
    const i = store.ideas.find(x => x.id === card.dataset.id); if (!i) return;
    if (e.target.closest(".idea-pin")) { i.pin = !i.pin; save(); renderIdeas(); }
    if (e.target.closest(".idea-x") && confirm("Tear this idea out of the notebook?")) {
      store.ideas.splice(store.ideas.indexOf(i), 1); save(); renderIdeas();
    }
  });
  grid.addEventListener("focusout", e => {
    const t = e.target.closest(".idea-t"); if (!t) return;
    const i = store.ideas.find(x => x.id === t.closest(".idea").dataset.id);
    const text = t.innerText.trim();
    if (i && text && text !== i.text) { i.text = text; save(); }
    if (i && !text) t.textContent = i.text;
  });

  // backups: everything at the desk (tasks, ideas, study log, keepsakes) as one file
  nb.querySelector('[data-io="out"]').addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `writing-desk-${dayKey()}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  nb.querySelector('input[type="file"]').addEventListener("change", e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(txt => {
      const d = JSON.parse(txt);
      const merge = (a = [], b = []) => { const ids = new Set(a.map(x => x.id)); return [...a, ...b.filter(x => x && x.id && !ids.has(x.id))]; };
      store.tasks = merge(store.tasks, d.tasks);
      store.ideas = merge(store.ideas, d.ideas);
      for (const [k, v] of Object.entries(d.keepsakes || {})) store.keepsakes[k] = Math.max(store.keepsakes[k] || 0, +v || 0);
      for (const [k, v] of Object.entries(d.studied || {})) store.studied[k] = Math.max(store.studied[k] || 0, +v || 0);
      save(); renderTasks(); renderIdeas(); renderCurio(); tick();
      alert("Restored ✦");
    }).catch(() => alert("That file didn't look like a desk backup."));
    e.target.value = "";
  });

  renderTasks();
  renderIdeas();
  // a new day while the page is open: the list resets its every-day tasks
  let lastDay = dayKey();
  setInterval(() => { if (dayKey() !== lastDay) { lastDay = dayKey(); renderTasks(); } }, 60000);
  // another tab at the desk changed something
  addEventListener("storage", e => {
    if (e.key !== KEY) return;
    try { store = { ...blank(), ...JSON.parse(e.newValue || "{}") }; Object.assign(T, store.timer); store.timer = T; } catch (err) { return; }
    renderTasks(); renderIdeas(); renderCurio(); tick();
  });
})();
