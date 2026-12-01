/* "Now Spinning": song of the day, top tracks this month, and listening by hour.
   Reads data/spotify.json, written hourly by .github/workflows/spotify.yml.
   The section stays hidden until Spotify is connected. Add ?spotify=demo to the URL
   to preview the layout with sample data. */

(() => {
  const root = document.getElementById("spotify");
  if (!root) return;
  const section = root.closest("[data-spotify-section]") || root;

  // raw.githubusercontent.com serves the newest commit without waiting for a Pages rebuild
  const SOURCES = [
    "https://raw.githubusercontent.com/SahanaJaha/SahanaJaha.github.io/master/data/spotify.json",
    "data/spotify.json",
  ];

  const DEMO = {
    configured: true, demo: true, timezone: "Asia/Kolkata", updated: new Date().toISOString(),
    songOfTheDay: { id: "", name: "Sample Song Title", artists: "Sample Artist", album: "Sample Album", image: null, url: null, plays: 7, isToday: true },
    playsThatDay: 23,
    topMonth: [
      { id: "", name: "Top Track One", artists: "Artist A", image: null, url: null },
      { id: "", name: "Top Track Two", artists: "Artist B", image: null, url: null },
      { id: "", name: "Top Track Three", artists: "Artist C", image: null, url: null },
      { id: "", name: "Top Track Four", artists: "Artist D", image: null, url: null },
      { id: "", name: "Top Track Five", artists: "Artist E", image: null, url: null },
    ],
    hours: [14, 19, 22, 11, 4, 1, 0, 0, 2, 3, 5, 6, 4, 7, 6, 8, 9, 10, 12, 9, 11, 15, 18, 21],
    historyDays: 30,
  };

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hourLabel = h => (h % 12 || 12) + (h < 12 ? " am" : " pm");

  async function load() {
    if (new URLSearchParams(location.search).get("spotify") === "demo") return DEMO;
    for (const src of SOURCES) {
      try {
        const r = await fetch(src, { cache: "no-store" });
        if (r.ok) return await r.json();
      } catch { /* try the next source */ }
    }
    return null;
  }

  function ago(iso) {
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 2) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  }

  function cover(t, cls) {
    return t.image
      ? `<img class="${cls}" src="${esc(t.image)}" alt="" loading="lazy">`
      : `<span class="${cls} cover-blank"><i class="fa-solid fa-music"></i></span>`;
  }

  function vinyl(d) {
    const s = d.songOfTheDay;
    if (!s) return `<div class="spin-empty">No plays recorded yet. The needle is waiting.</div>`;
    const when = s.isToday ? "today" : "on " + new Date(s.day + "T12:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });
    return `
      <div class="spin-hero">
        <button class="vinyl" aria-label="Play ${esc(s.name)}" ${s.id ? "" : "disabled"}>
          <span class="grooves"></span>
          ${cover(s, "label")}
          <span class="spindle"></span>
        </button>
        <div class="spin-info">
          <div class="kicker">Most played ${when}</div>
          <h3 class="spin-title">${esc(s.name)}</h3>
          <div class="spin-artist">${esc(s.artists)}</div>
          <div class="spin-count"><b>${s.plays}</b> play${s.plays === 1 ? "" : "s"} · ${d.playsThatDay} songs ${s.isToday ? "today" : "that day"}</div>
          <div class="spin-actions">
            ${s.id ? `<button class="btn spin-listen"><i class="fa-solid fa-play"></i>Listen here</button>` : ""}
            ${s.url ? `<a class="btn ghost" href="${esc(s.url)}" target="_blank" rel="noopener"><i class="fa-brands fa-spotify"></i>Open in Spotify</a>` : ""}
          </div>
        </div>
      </div>
      <div class="spin-embed"></div>`;
  }

  function top(d) {
    if (!d.topMonth?.length) return "";
    return `
      <div class="card spin-top">
        <h4>On repeat this month</h4>
        <ol>${d.topMonth.map((t, i) => `
          <li>
            <span class="rank">${i + 1}</span>${cover(t, "mini")}
            <span class="tt"><b>${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a>` : esc(t.name)}</b><small>${esc(t.artists)}</small></span>
          </li>`).join("")}
        </ol>
      </div>`;
  }

  // Listening by hour: 24 bars on a clock-like strip. Midnight–4 am are the witching hours.
  function hours(d) {
    const h = d.hours || [];
    const total = h.reduce((a, b) => a + b, 0);
    if (!total) return "";
    const max = Math.max(...h);
    const peak = h.indexOf(max);
    const witching = h.slice(0, 4).reduce((a, b) => a + b, 0);
    const pct = Math.round((100 * witching) / total);
    const W = 480, H = 150, pad = 22, bw = (W - pad * 2) / 24;
    const now = new Date().toLocaleString("en-US", { timeZone: d.timezone || "Asia/Kolkata", hour: "numeric", hour12: false }) % 24;
    const bars = h.map((v, i) => {
      const bh = max ? Math.max(2, (v / max) * (H - 46)) : 2;
      const x = pad + i * bw + 2, y = H - 24 - bh;
      const cls = ["bar", i < 4 ? "witch" : "", i === peak ? "peak" : "", i === now ? "now" : ""].join(" ");
      return `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${bh.toFixed(1)}" rx="3"
               style="--i:${i}"><title>${hourLabel(i)}: ${v} play${v === 1 ? "" : "s"}</title></rect>`;
    }).join("");
    const ticks = [0, 6, 12, 18].map(i =>
      `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${i === 0 ? "midnight" : i === 12 ? "noon" : hourLabel(i)}</text>`).join("");
    return `
      <div class="card spin-hours">
        <h4>When I listen</h4>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Plays per hour of day over the last ${d.historyDays || 30} days. Peak at ${hourLabel(peak)}.">
          <rect class="witch-band" x="${pad}" y="8" width="${(bw * 4).toFixed(1)}" height="${H - 32}" rx="6"></rect>
          <text class="witch-label" x="${pad + 6}" y="22">witching hours</text>
          ${bars}${ticks}
        </svg>
        <div class="spin-stats">
          <span><b>${hourLabel(peak)}</b> peak hour</span>
          <span><b>${pct}%</b> of plays between midnight and 4 am</span>
        </div>
      </div>`;
  }

  function render(d) {
    section.hidden = false;
    root.innerHTML = `
      ${d.demo ? `<div class="draft-note"><i class="fa-solid fa-flask"></i> Demo data. Connect Spotify to show your real listening.</div>` : ""}
      <div class="card spin-card">${vinyl(d)}</div>
      <div class="spin-grid">${top(d)}${hours(d)}</div>
      <div class="spin-updated">${d.updated ? `Synced from Spotify ${ago(d.updated)}` : ""}${d.timezone ? ` · times in ${esc(d.timezone.split("/").pop().replace("_", " "))}` : ""}</div>`;

    const s = d.songOfTheDay;
    const listen = () => {
      if (!s?.id) return;
      const box = root.querySelector(".spin-embed");
      root.querySelector(".vinyl").classList.add("playing");
      if (!box.firstChild) {
        box.innerHTML = `<iframe title="Spotify player: ${esc(s.name)}" src="https://open.spotify.com/embed/track/${encodeURIComponent(s.id)}?theme=0"
          width="100%" height="152" frameborder="0" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>`;
      }
    };
    root.querySelector(".spin-listen")?.addEventListener("click", listen);
    root.querySelector(".vinyl")?.addEventListener("click", listen);
  }

  load().then(d => { if (d?.configured) render(d); });
})();
