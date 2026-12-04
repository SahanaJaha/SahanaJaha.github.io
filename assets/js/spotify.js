/* Spotify on the site, fed by data/spotify.json (written hourly by .github/workflows/spotify.yml).

   - #spotify-mini  (home sidebar): today's record, "last heard", poem crossover, play.
   - #listening     (listening.html): one panel per stat. To drop a stat, remove its
                     name from LISTENING_PANELS below. Order there = order on the page.

   Add ?spotify=demo to any URL to preview with sample data. */

const LISTENING_PANELS = [
  "hero",        // song of the day on a big record
  "crossover",   // poems whose soundtrack I'm still listening to
  "moon",        // night-owl moon: share of plays between midnight and 4 am
  "repeat",      // repeat offender: most replayed song in 30 days
  "headphones",  // hours in headphones (≈ screenings of The Imitation Game)
  "flames",      // old flames vs new obsessions (all-time vs this month)
  "seance",      // top artists in a séance circle
  "hours",       // when I listen: plays per hour
  "wheel",       // spin the wheel: random all-time favourite
];

(() => {
  const mini = document.getElementById("spotify-mini");
  const room = document.getElementById("listening");
  if (!mini && !room) return;

  const SOURCES = [
    "https://raw.githubusercontent.com/SahanaJaha/SahanaJaha.github.io/master/data/spotify.json",
    "data/spotify.json",
  ];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hourLabel = h => (h % 12 || 12) + (h < 12 ? " am" : " pm");
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function ago(iso) {
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 2) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  }
  const cover = (t, cls) => t?.image
    ? `<img class="${cls}" src="${esc(t.image)}" alt="" loading="lazy">`
    : `<span class="${cls} cover-blank"><i class="fa-solid fa-music"></i></span>`;
  const embed = (id, h = 80) => `<iframe src="https://open.spotify.com/embed/track/${encodeURIComponent(id)}?theme=0" width="100%" height="${h}"
    frameborder="0" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" title="Spotify player"></iframe>`;

  // ---------- data ----------
  const DEMO = (() => {
    const t = (n, a, y) => ({ id: "", name: n, artists: a, image: null, url: null, year: y, ms: 200000 });
    const month = [t("Sample Song", "Artist A", 2019), t("Second Song", "Artist B", 2008), t("Third Song", "Artist C", 1985), t("Fourth", "Artist D", 2022), t("Fifth", "Artist E", 2014)];
    const ever = [month[2], t("Old Favourite", "Artist F", 1979), month[0], t("Forever Song", "Artist G", 2011), t("Classic", "Artist H", 1995)];
    return {
      configured: true, demo: true, timezone: "Asia/Kolkata", updated: new Date().toISOString(),
      songOfTheDay: { ...month[0], plays: 7, isToday: true }, playsThatDay: 23,
      lastPlayed: { ...month[1], at: new Date(Date.now() - 25 * 60000).toISOString() },
      topMonth: month, topAllTime: ever, wheel: ever,
      topArtists: ["Artist A", "Artist B", "Artist C", "Artist D", "Artist E"].map(n => ({ name: n, image: null, url: null })),
      repeat: { ...month[0], plays: 14 }, minutes: 2460, listeningDays: 21, historyDays: 30,
      hours: [14, 19, 22, 11, 4, 1, 0, 0, 2, 3, 5, 6, 4, 7, 6, 8, 9, 10, 12, 9, 11, 15, 18, 21],
      avgYear: 2009, decades: { "1970s": 1, "1980s": 3, "1990s": 4, "2000s": 9, "2010s": 18, "2020s": 15 },
    };
  })();

  async function loadData() {
    if (new URLSearchParams(location.search).get("spotify") === "demo") return DEMO;
    for (const src of SOURCES) {
      try { const r = await fetch(src, { cache: "no-store" }); if (r.ok) return await r.json(); } catch { /* next */ }
    }
    return null;
  }
  async function loadPoems() {
    try { const r = await fetch("data/poems.json", { cache: "no-cache" }); return r.ok ? await r.json() : []; } catch { return []; }
  }
  const poemTrack = p => (String(p.song?.spotify || "").match(/track\/([A-Za-z0-9]{22})/) || [])[1];

  // ---------- home sidebar ----------
  function renderMini(d, poems) {
    const s = d.songOfTheDay || d.lastPlayed;
    if (!s) return;
    const haunt = poems.find(p => poemTrack(p) && [d.songOfTheDay?.id, d.lastPlayed?.id].includes(poemTrack(p)));
    mini.hidden = false;
    mini.innerHTML = `
      <div class="mini-kicker">♪ ${d.songOfTheDay?.isToday ? "on repeat today" : "last on repeat"}</div>
      <div class="mini-row">
        <button class="mini-disc" aria-label="Play ${esc(s.name)}">${cover(s, "mini-label")}<span class="mini-hole"></span></button>
        <div class="mini-text">
          <div class="mini-title">${esc(s.name)}</div>
          <div class="mini-artist">${esc(s.artists)}</div>
          ${d.lastPlayed ? `<div class="mini-when">last heard ${ago(d.lastPlayed.at)}</div>` : ""}
        </div>
      </div>
      ${haunt ? `<a class="mini-haunt" href="poetry.html#poem-${esc(haunt.code)}">currently haunting: <em>${esc(haunt.title)}</em></a>` : ""}
      <div class="mini-embed"></div>
      <a class="mini-more" href="listening.html">Enter the Listening Room <i class="fa-solid fa-arrow-right"></i></a>`;
    const play = () => {
      mini.querySelector(".mini-disc").classList.add("playing");
      const box = mini.querySelector(".mini-embed");
      if (s.id && !box.firstChild) box.innerHTML = embed(s.id);
    };
    mini.querySelector(".mini-disc").addEventListener("click", play);
  }

  // ---------- listening room panels ----------
  const P = {};

  P.hero = d => {
    const s = d.songOfTheDay;
    if (!s) return "";
    const when = s.isToday ? "today" : "on " + new Date(s.day + "T12:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });
    return `
      <section class="lr-panel lr-wide lr-hero">
        <button class="vinyl lr-play" data-id="${esc(s.id)}" aria-label="Play ${esc(s.name)}"><span class="grooves"></span>${cover(s, "label")}<span class="spindle"></span></button>
        <div class="spin-info">
          <div class="kicker">Most played ${when}</div>
          <h3 class="spin-title">${esc(s.name)}</h3>
          <div class="spin-artist">${esc(s.artists)}</div>
          <div class="spin-count"><b>${s.plays}</b> ${s.plays === 1 ? "play" : "plays"} · ${d.playsThatDay} songs ${s.isToday ? "today" : "that day"}
            ${d.lastPlayed ? `· last heard ${ago(d.lastPlayed.at)}` : ""}</div>
          <div class="spin-actions">
            ${s.id ? `<button class="btn lr-play" data-id="${esc(s.id)}"><i class="fa-solid fa-play"></i>Listen here</button>` : ""}
            ${s.url ? `<a class="btn ghost" href="${esc(s.url)}" target="_blank" rel="noopener"><i class="fa-brands fa-spotify"></i>Open in Spotify</a>` : ""}
          </div>
        </div>
        <div class="lr-embed"></div>
      </section>`;
  };

  P.crossover = (d, poems) => {
    const ids = new Set([...(d.topMonth || []), ...(d.topAllTime || []), d.songOfTheDay, d.lastPlayed, d.repeat].filter(Boolean).map(t => t.id));
    const hits = poems.filter(p => poemTrack(p) && ids.has(poemTrack(p)));
    return `
      <section class="lr-panel lr-wide lr-crossover">
        <h4>Still haunting my poems</h4>
        ${hits.length
          ? `<p class="lr-sub">Songs I gave to poems that are still in rotation:</p>
             <ul>${hits.map(p => `<li><a href="poetry.html#poem-${esc(p.code)}"><em>${esc(p.title)}</em></a> <span>♪ ${esc(p.song.title)} · ${esc(p.song.artist)}</span></li>`).join("")}</ul>`
          : `<p class="lr-sub">None of my poems' soundtracks are in rotation right now. The ghosts are resting.
             <a href="poetry.html">Wake one up →</a></p>`}
      </section>`;
  };

  P.moon = d => {
    const h = d.hours || [], total = h.reduce((a, b) => a + b, 0);
    if (!total) return "";
    const pct = Math.round((100 * h.slice(0, 4).reduce((a, b) => a + b, 0)) / total);
    const p = Math.min(1, pct / 40); // 40%+ of plays after midnight = full moon
    const phase = pct < 3 ? ["New moon", "suspiciously well-rested"]
      : pct < 12 ? ["Waxing crescent", "the occasional 2 am spiral"]
      : pct < 22 ? ["First quarter", "a regular at the witching hour"]
      : pct < 35 ? ["Waxing gibbous", "sleep is a social construct"]
      : ["Full moon", "certified creature of the night"];
    return `
      <section class="lr-panel lr-moon">
        <h4>Night-owl moon</h4>
        <svg viewBox="0 0 100 100" class="moon" role="img" aria-label="${phase[0]}: ${pct}% of plays between midnight and 4 am">
          <defs><mask id="moonmask"><rect width="100" height="100" fill="#fff"/><circle cx="${(50 - 80 * p).toFixed(1)}" cy="50" r="38" fill="#000"/></mask></defs>
          <circle cx="50" cy="50" r="38" class="moon-dark"/>
          <circle cx="50" cy="50" r="38" class="moon-lit" mask="url(#moonmask)"/>
        </svg>
        <div class="lr-big">${pct}%</div>
        <p class="lr-sub">of my plays happen between midnight and 4 am.<br><b>${phase[0]}</b>: ${phase[1]}.</p>
      </section>`;
  };

  P.repeat = d => {
    const r = d.repeat;
    if (!r) return "";
    const verdict = r.plays >= 15 ? "Someone check on me." : r.plays >= 8 ? "Are you okay?" : r.plays >= 4 ? "A healthy obsession." : "Practically restrained.";
    return `
      <section class="lr-panel lr-repeat">
        <h4>Repeat offender</h4>
        <div class="lr-track">${cover(r, "lr-cover")}<div><b>${esc(r.name)}</b><span>${esc(r.artists)}</span></div></div>
        <div class="lr-big">${r.plays}×</div>
        <p class="lr-sub">in the last ${d.historyDays || 30} days. ${verdict}</p>
        ${r.id ? `<button class="btn ghost lr-play" data-id="${esc(r.id)}"><i class="fa-solid fa-play"></i>Play the offender</button><div class="lr-embed"></div>` : ""}
      </section>`;
  };

  P.headphones = d => {
    if (!d.minutes) return "";
    const hrs = d.minutes / 60, inter = d.minutes / 114; // The Imitation Game runs 114 minutes
    return `
      <section class="lr-panel lr-headphones">
        <h4>Hours in headphones</h4>
        <div class="lr-big">${hrs >= 10 ? Math.round(hrs) : hrs.toFixed(1)}<small> h</small></div>
        <p class="lr-sub">over ${plural(d.listeningDays || 0, "day")} of listening, or roughly
          <b>${inter >= 10 ? Math.round(inter) : inter.toFixed(1)}</b> back-to-back screenings of <em>The Imitation Game</em>.</p>
        <div class="lr-reels" aria-hidden="true">${"<i class='fa-solid fa-film'></i>".repeat(Math.min(12, Math.max(1, Math.round(inter))))}</div>
      </section>`;
  };

  P.flames = d => {
    const ever = d.topAllTime || [], now = d.topMonth || [];
    if (!ever.length || !now.length) return "";
    const everIds = new Set(ever.map(t => t.id)), nowIds = new Set(now.map(t => t.id));
    const row = (t, i, tag) => `<li><span class="rank">${i + 1}</span>${cover(t, "mini")}<span class="tt"><b>${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a>` : esc(t.name)}</b><small>${esc(t.artists)}</small></span>${tag}</li>`;
    return `
      <section class="lr-panel lr-wide lr-flames">
        <h4>Old flames vs. new obsessions</h4>
        <div class="lr-cols">
          <div><div class="lr-col-head">🕯 Old flames <small>all time</small></div>
            <ol>${ever.slice(0, 7).map((t, i) => row(t, i, nowIds.has(t.id) ? `<span class="lr-tag">still haunting me</span>` : "")).join("")}</ol></div>
          <div><div class="lr-col-head">🔥 New obsessions <small>this month</small></div>
            <ol>${now.slice(0, 7).map((t, i) => row(t, i, everIds.has(t.id) ? `<span class="lr-tag">still haunting me</span>` : `<span class="lr-tag fresh">fresh</span>`)).join("")}</ol></div>
        </div>
      </section>`;
  };

  P.seance = d => {
    const a = (d.topArtists || []).slice(0, 5);
    if (!a.length) return "";
    const pos = a.map((_, i) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / a.length; return [50 + 38 * Math.cos(ang), 50 + 38 * Math.sin(ang)]; });
    return `
      <section class="lr-panel lr-seance">
        <h4>Séance circle</h4>
        <p class="lr-sub">The artists I've summoned most this month. The brighter the flame, the more I've called on them.</p>
        <div class="seance">
          <div class="seance-ring"></div>
          <div class="seance-centre">✦</div>
          ${a.map((x, i) => `
            <a class="seance-spirit" style="left:${pos[i][0]}%;top:${pos[i][1]}%;--glow:${(1 - i * 0.18).toFixed(2)}" ${x.url ? `href="${esc(x.url)}" target="_blank" rel="noopener"` : ""} title="#${i + 1} ${esc(x.name)}">
              <span class="flame"></span>${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy">` : `<span class="cover-blank"><i class="fa-solid fa-user"></i></span>`}
              <span class="seance-name">${esc(x.name)}</span>
            </a>`).join("")}
        </div>
      </section>`;
  };

  P.timetravel = d => {
    const dec = d.decades || {};
    const keys = Object.keys(dec);
    if (!d.avgYear || !keys.length) return "";
    const max = Math.max(...Object.values(dec));
    return `
      <section class="lr-panel lr-time">
        <h4>Time travel</h4>
        <p class="lr-sub">My music this month was born, on average, in</p>
        <div class="lr-big">${d.avgYear}</div>
        <div class="decades">${keys.map(k => `<div class="dec"><span class="dec-bar" style="height:${Math.max(6, (dec[k] / max) * 100)}%" title="${dec[k]} songs"></span><span class="dec-label">${k.replace(/^(\d\d)(\d\d)s$/, "'$2s")}</span></div>`).join("")}</div>
      </section>`;
  };

  P.hours = d => {
    const h = d.hours || [], total = h.reduce((a, b) => a + b, 0);
    if (!total) return "";
    const max = Math.max(...h), peak = h.indexOf(max);
    const W = 480, H = 150, pad = 22, bw = (W - pad * 2) / 24;
    const now = +new Date().toLocaleString("en-US", { timeZone: d.timezone || "Asia/Kolkata", hour: "numeric", hour12: false }) % 24;
    const bars = h.map((v, i) => {
      const bh = Math.max(2, (v / max) * (H - 46)), x = pad + i * bw + 2, y = H - 24 - bh;
      return `<rect class="bar ${i < 4 ? "witch" : ""} ${i === peak ? "peak" : ""} ${i === now ? "now" : ""}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" style="--i:${i}"><title>${hourLabel(i)}: ${plural(v, "play")}</title></rect>`;
    }).join("");
    const ticks = [0, 6, 12, 18].map(i => `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${i === 0 ? "midnight" : i === 12 ? "noon" : hourLabel(i)}</text>`).join("");
    return `
      <section class="lr-panel lr-wide spin-hours">
        <h4>When I listen</h4>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Plays per hour of day over the last ${d.historyDays || 30} days. Peak at ${hourLabel(peak)}.">
          <rect class="witch-band" x="${pad}" y="8" width="${(bw * 4).toFixed(1)}" height="${H - 32}" rx="6"></rect>
          <text class="witch-label" x="${pad + 6}" y="22">witching hours</text>${bars}${ticks}
        </svg>
        <div class="spin-stats"><span><b>${hourLabel(peak)}</b> peak hour</span><span><b>${total}</b> plays recorded</span></div>
      </section>`;
  };

  P.wheel = d => {
    if (!(d.wheel || []).length) return "";
    return `
      <section class="lr-panel lr-wheel">
        <h4>Spin the wheel</h4>
        <p class="lr-sub">A random song from my all-time top ${d.wheel.length}.</p>
        <button class="wheel-disc" aria-label="Spin for a random song"><span class="wheel-label">SPIN</span></button>
        <div class="wheel-result" aria-live="polite"></div>
        <div class="lr-embed"></div>
      </section>`;
  };

  function renderRoom(d, poems) {
    room.innerHTML =
      (d.demo ? `<div class="draft-note"><i class="fa-solid fa-flask"></i> Demo data.</div>` : "") +
      `<div class="lr-grid">${LISTENING_PANELS.map(k => (P[k] ? P[k](d, poems) : "")).join("")}</div>` +
      `<div class="spin-updated">Updates hourly from Spotify${d.lastPlayed ? ` · last song heard ${ago(d.lastPlayed.at)}` : ""}${d.timezone ? ` · times in ${esc(d.timezone.split("/").pop().replace("_", " "))}` : ""}</div>`;

    room.addEventListener("click", e => {
      const b = e.target.closest(".lr-play");
      if (b && b.dataset.id) {
        const panel = b.closest(".lr-panel");
        panel.querySelector(".vinyl")?.classList.add("playing");
        const box = panel.querySelector(".lr-embed");
        box.innerHTML = embed(b.dataset.id, panel.classList.contains("lr-hero") ? 152 : 80);
        return;
      }
      const w = e.target.closest(".wheel-disc");
      if (w) {
        const pick = d.wheel[Math.floor(Math.random() * d.wheel.length)];
        const panel = w.closest(".lr-panel");
        w.classList.remove("spun"); void w.offsetWidth; w.classList.add("spun");
        panel.querySelector(".lr-embed").innerHTML = "";
        setTimeout(() => {
          panel.querySelector(".wheel-result").innerHTML = `<b>${esc(pick.name)}</b><span>${esc(pick.artists)}</span>`;
          if (pick.id) panel.querySelector(".lr-embed").innerHTML = embed(pick.id);
        }, reduced ? 0 : 1300);
      }
    });
  }

  Promise.all([loadData(), loadPoems()]).then(([d, poems]) => {
    if (!d?.configured) {
      if (room) room.innerHTML = `<p class="dim">The record player is warming up. Check back soon.</p>`;
      return;
    }
    if (mini) renderMini(d, poems);
    if (room) renderRoom(d, poems);
  });
})();
