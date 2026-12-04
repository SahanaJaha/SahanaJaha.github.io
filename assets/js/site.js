/* Shared header, footer, ember background and scroll reveals.
   Every page includes <div id="site-header"></div> and <div id="site-footer"></div>. */

const NAV = [
  ["index.html", "Home"],
  ["research.html", "Research"],
  ["side-quests.html", "Side-Quests"],
  ["courses.html", "Courses"],
  ["poetry.html", "Poetry"],
  ["library.html", "Library"],
  ["thoughts.html", "Thoughts"],
  ["listening.html", "Listening"],
  ["automata.html", "✦ Play", "play"],
  ["contact.html", "Contact"],
];

/* The menu is a row of book spines on a shelf: each link gets a leather colour and a height
   (and, in the phone menu's stacked pile, a width). The current page's book is pulled out. */
const SPINES = ["#51111f", "#452635", "#6b2134", "#2c1420", "#922235", "#3a1a28", "#5e3a48", "#23202e", "#7a1c2e", "#33232b"];
const SPINE_H = [40, 36, 42, 38, 44, 37, 41, 35, 43, 39];
const SPINE_W = [72, 86, 66, 92, 78, 70, 88, 74, 82, 68];

const QUOTES = [
  "“Every finite automaton dreams of a reset word.”",
  "“A strategy is just a promise you keep against an adversary.”",
  "“Even in the dark, some states are reachable.”",
];

function currentPage() {
  const p = location.pathname.split("/").pop();
  return p === "" ? "index.html" : p;
}

function renderHeader() {
  const el = document.getElementById("site-header");
  if (!el) return;
  const here = currentPage();
  el.outerHTML = `
  <header class="site-header">
    <nav class="nav-wrap" aria-label="Main">
      <a class="brand" href="index.html"><span class="sigil">SJ</span>Sahana Jahagirdar</a>
      <button class="nav-toggle" aria-label="Open menu" aria-expanded="false"><i class="fa-solid fa-bars"></i></button>
      <ul class="nav-links">
        ${NAV.map(([href, label, cls], i) =>
          `<li><a href="${href}" class="book ${cls || ""} ${href === here ? "active" : ""}" style="--c:${SPINES[i % SPINES.length]};--h:${SPINE_H[i % SPINE_H.length]}px;--lw:${SPINE_W[i % SPINE_W.length]}%"${href === here ? ` aria-current="page"` : ""}>${label}</a></li>`).join("")}
      </ul>
    </nav>
  </header>`;
  const btn = document.querySelector(".nav-toggle");
  const links = document.querySelector(".nav-links");
  btn.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    btn.setAttribute("aria-expanded", open);
  });
}

function renderFooter() {
  const el = document.getElementById("site-footer");
  if (!el) return;
  const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  el.outerHTML = `
  <footer class="site-footer">
    <div class="quote">${q}</div>
    <div>© ${new Date().getFullYear()} Sahana Jahagirdar ·
      <a href="https://github.com/SahanaJaha" target="_blank" rel="noopener">GitHub</a> ·
      <a href="https://www.linkedin.com/in/sahana-jahagirdar-b96b6a297/" target="_blank" rel="noopener">LinkedIn</a> ·
      <a href="contact.html">Contact</a></div>
  </footer>`;
}

/* Drifting ember particles: slow, sparse, and off when reduced motion is requested. */
function embers() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas");
  c.id = "embers";
  document.body.prepend(c);
  const ctx = c.getContext("2d");
  let w, h, parts;
  const resize = () => {
    w = c.width = innerWidth * devicePixelRatio;
    h = c.height = innerHeight * devicePixelRatio;
    c.style.width = innerWidth + "px";
    c.style.height = innerHeight + "px";
    const n = Math.round(Math.min(60, innerWidth / 22));
    parts = Array.from({ length: n }, () => spawn(true));
  };
  const spawn = (anywhere) => ({
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : h + 10,
    r: (Math.random() * 1.6 + 0.4) * devicePixelRatio,
    vy: (Math.random() * 0.25 + 0.08) * devicePixelRatio,
    vx: (Math.random() - 0.5) * 0.15 * devicePixelRatio,
    a: Math.random() * 0.6 + 0.2,
    t: Math.random() * Math.PI * 2,
  });
  const tick = () => {
    ctx.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.y -= p.vy; p.t += 0.01; p.x += p.vx + Math.sin(p.t) * 0.15;
      if (p.y < -10) Object.assign(p, spawn(false));
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
      g.addColorStop(0, `rgba(255, 80, 110, ${p.a})`);
      g.addColorStop(1, "rgba(146, 34, 53, 0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(tick);
  };
  addEventListener("resize", resize);
  resize(); tick();
}

function reveals() {
  const els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) { els.forEach(e => e.classList.add("in")); return; }
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.08 });
  els.forEach(e => io.observe(e));
}

/* Typewriter that cycles through phrases (used on the home profile card). */
function rotator() {
  const el = document.querySelector("[data-rotate]");
  if (!el) return;
  const words = JSON.parse(el.dataset.rotate);
  const out = document.createElement("span");
  el.append(out, Object.assign(document.createElement("span"), { className: "caret", innerHTML: "&nbsp;" }));
  let i = 0, j = 0, del = false;
  const step = () => {
    const word = words[i];
    out.textContent = word.slice(0, j);
    if (!del && j === word.length) { del = true; return setTimeout(step, 1800); }
    if (del && j === 0) { del = false; i = (i + 1) % words.length; }
    j += del ? -1 : 1;
    setTimeout(step, del ? 35 : 70);
  };
  step();
}

/* Spotify track id from a share link (open.spotify.com/track/<id>?si=…) or a bare id. */
function spotifyTrackId(s) {
  const m = String(s || "").trim().match(/track[/:]([A-Za-z0-9]{22})|^([A-Za-z0-9]{22})$/);
  return m ? m[1] || m[2] : null;
}

/* Collapsible posts: click a card to expand it.
   A post with data-track="<Spotify song link>" gets a soundtrack player when opened. */
function posts() {
  document.querySelectorAll(".post").forEach(p => {
    p.setAttribute("tabindex", "0");
    const trackId = spotifyTrackId(p.dataset.track);
    if (trackId) {
      const meta = p.querySelector(".meta");
      if (meta) meta.insertAdjacentHTML("beforeend", `<span class="has-track"><i class="fa-solid fa-music"></i> soundtrack</span>`);
    }
    const addPlayer = () => {
      if (!trackId || p.querySelector(".soundtrack")) return;
      const full = p.querySelector(".full");
      const box = document.createElement("div");
      box.className = "soundtrack";
      box.innerHTML = `<div class="st-label"><i class="fa-brands fa-spotify"></i>Soundtrack</div>
        <iframe title="Soundtrack for ${p.querySelector("h3")?.textContent || "this poem"}" src="https://open.spotify.com/embed/track/${trackId}?theme=0"
          width="100%" height="80" frameborder="0" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>`;
      full.after(box);
    };
    const toggle = () => { if (p.classList.toggle("open")) addPlayer(); };
    p.addEventListener("click", e => { if (!e.target.closest("a, .soundtrack")) toggle(); });
    p.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  });
}

/* Course filter chips. */
function filters() {
  const bar = document.querySelector("[data-filter-bar]");
  if (!bar) return;
  const items = document.querySelectorAll("[data-tags]");
  bar.addEventListener("click", e => {
    const b = e.target.closest("button.chip");
    if (!b) return;
    bar.querySelectorAll("button.chip").forEach(x => x.classList.toggle("on", x === b));
    const f = b.dataset.f;
    items.forEach(it => { it.style.display = f === "all" || it.dataset.tags.includes(f) ? "" : "none"; });
  });
}

renderHeader();
renderFooter();
embers();
reveals();
rotator();
posts();
filters();
