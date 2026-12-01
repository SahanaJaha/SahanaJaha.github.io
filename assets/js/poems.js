/* Poetry page: renders data/poems.json (transcribed from @depression_and_romance).

   Each poem: { code, posted (ISO, from Instagram), title, untitled?, form: "verse"|"prose",
                align?: "center", caption?, text, slides, song? }
   Images live at assets/img/poems/<code>-<n>.jpg.

   To attach a song, set "song" on a poem:
     "song": { "title": "…", "artist": "…", "spotify": "https://open.spotify.com/track/…" }
   (the Spotify link is optional; title + artist alone still show the record). */

(() => {
  const root = document.getElementById("poems");
  if (!root) return;

  const TZ = "Asia/Kolkata";
  const IG = "https://www.instagram.com/p/";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const img = (code, n) => `assets/img/poems/${code}-${n}.jpg`;
  const trackId = s => (String(s || "").match(/track[/:]([A-Za-z0-9]{22})/) || [])[1] || null;

  const fmtDate = iso => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
  const fmtTime = iso => new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
  const year = iso => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, year: "numeric" });

  let poems = [], form = "all", oldestFirst = false;

  function body(p) {
    if (p.form === "prose") {
      return `<div class="pc-prose">${p.text.split(/\n\s*\n/).map(par => `<p>${esc(par)}</p>`).join("")}</div>`;
    }
    return `<div class="pc-verse ${p.align === "center" ? "center" : ""}">${p.text.split(/\n\s*\n/).map(st => `<p>${esc(st)}</p>`).join("")}</div>`;
  }

  // A drop-cap initial stands in for artwork, so the post image only appears on request.
  // Each wax seal is pressed at its own slight angle (stable per poem).
  const tilt = p => ([...p.code].reduce((a, c) => a + c.charCodeAt(0), 0) % 17) - 8;
  const initial = p => (p.title.match(/[A-Za-z0-9]/) || ["✦"])[0].toUpperCase();

  // The song: a record sliding out of a sleeve printed with the poem's initial.
  function record(p) {
    const s = p.song;
    if (!s) return "";
    const id = trackId(s.spotify);
    return `
      <div class="pc-record" data-track="${id || ""}">
        <button class="pc-sleeve" aria-label="Spin the record: ${esc(s.title)}${s.artist ? " by " + esc(s.artist) : ""}">
          <span class="pc-cover" aria-hidden="true"><span class="pc-cover-cap">${initial(p)}</span><span class="pc-cover-title">${esc(p.title)}</span></span>
          <span class="pc-disc"><span class="pc-disc-label"></span></span>
        </button>
        <div class="pc-song">
          <span class="pc-song-kicker">♪ ghost in the speakers</span>
          <span class="pc-song-title">${esc(s.title)}</span>
          ${s.artist ? `<span class="pc-song-artist">${esc(s.artist)}</span>` : ""}
          ${id
            ? `<button class="pc-play"><i class="fa-solid fa-play"></i> play</button>`
            : `<a class="pc-play" href="https://open.spotify.com/search/${encodeURIComponent([s.title, s.artist].filter(Boolean).join(" "))}" target="_blank" rel="noopener"><i class="fa-brands fa-spotify"></i> find on Spotify</a>`}
        </div>
        <div class="pc-embed"></div>
      </div>`;
  }

  function card(p) {
    const first = p.text.split("\n")[0];
    return `
      <article class="pc reveal in" id="poem-${esc(p.code)}" data-form="${p.form}">
        <button class="pc-head" aria-expanded="false">
          <span class="pc-thumb" style="--tilt:${tilt(p)}deg" aria-hidden="true"><span>${initial(p)}</span></span>
          <span class="pc-headtext">
            <span class="pc-title">${esc(p.title)}${p.untitled ? ` <em class="pc-untitled">(untitled)</em>` : ""}</span>
            <span class="pc-meta">
              <time datetime="${p.posted}">${fmtDate(p.posted)} · ${fmtTime(p.posted)}</time>
              <span class="pc-form">${p.form}</span>
              ${p.song ? `<span class="pc-hasSong"><i class="fa-solid fa-music"></i> ${esc(p.song.title)}${p.song.artist ? " · " + esc(p.song.artist) : ""}</span>` : ""}
            </span>
            <span class="pc-first">${esc(first)}…</span>
          </span>
          <i class="fa-solid fa-chevron-down pc-chev"></i>
        </button>
        <div class="pc-open"><div class="pc-inner">
          <div class="pc-flip">
            <div class="pc-face pc-text">
              ${record(p)}
              ${p.caption ? `<blockquote class="pc-epigraph">${esc(p.caption)}</blockquote>` : ""}
              ${body(p)}
              <div class="pc-sign">— Sahana Jahagirdar</div>
            </div>
            <div class="pc-face pc-original" hidden>
              <div class="pc-slides">${Array.from({ length: p.slides }, (_, i) =>
                `<img data-src="${img(p.code, i + 1)}" alt="Original Instagram post of “${esc(p.title)}”${p.slides > 1 ? `, slide ${i + 1} of ${p.slides}` : ""}" loading="lazy">`).join("")}
              </div>
            </div>
          </div>
          <div class="pc-actions">
            <button class="btn ghost pc-toggle"><i class="fa-regular fa-image"></i><span>See the original post</span></button>
            <a class="btn ghost" href="${IG}${esc(p.code)}/" target="_blank" rel="noopener"><i class="fa-brands fa-instagram"></i>On Instagram</a>
            <button class="btn ghost pc-link" title="Copy a link to this poem"><i class="fa-solid fa-link"></i>Link</button>
          </div>
        </div></div>
      </article>`;
  }

  function render() {
    const list = poems
      .filter(p => form === "all" || p.form === form)
      .sort((a, b) => (oldestFirst ? 1 : -1) * a.posted.localeCompare(b.posted));
    let html = "", y = null;
    for (const p of list) {
      const py = year(p.posted);
      if (py !== y) { html += `<h2 class="pc-year"><span>${py}</span></h2>`; y = py; }
      html += card(p);
    }
    root.innerHTML = html || `<p class="dim">No poems here.</p>`;
  }

  function open(article, scroll) {
    if (!article) return;
    article.classList.add("open");
    article.querySelector(".pc-head").setAttribute("aria-expanded", "true");
    if (scroll) article.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  function playSong(rec) {
    const id = rec.dataset.track;
    rec.classList.add("spinning");
    if (!id) return;
    const box = rec.querySelector(".pc-embed");
    if (!box.firstChild) {
      box.innerHTML = `<iframe src="https://open.spotify.com/embed/track/${id}?theme=0" width="100%" height="80" frameborder="0" loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" title="Spotify player"></iframe>`;
    }
  }

  root.addEventListener("click", e => {
    const art = e.target.closest(".pc");
    if (!art) return;
    if (e.target.closest(".pc-head")) {
      const isOpen = art.classList.toggle("open");
      art.querySelector(".pc-head").setAttribute("aria-expanded", isOpen);
      if (isOpen) history.replaceState(null, "", "#poem-" + art.id.slice(5));
      return;
    }
    if (e.target.closest("a.pc-play")) { e.target.closest(".pc-record").classList.add("spinning"); return; }
    if (e.target.closest(".pc-sleeve, .pc-play")) return playSong(e.target.closest(".pc-record"));
    if (e.target.closest(".pc-toggle")) {
      const flipped = art.classList.toggle("flipped");
      if (flipped) art.querySelectorAll(".pc-original img[data-src]").forEach(i => { i.src = i.dataset.src; i.removeAttribute("data-src"); });
      art.querySelector(".pc-text").hidden = flipped;
      art.querySelector(".pc-original").hidden = !flipped;
      art.querySelector(".pc-toggle span").textContent = flipped ? "Back to the text" : "See the original post";
      return;
    }
    if (e.target.closest(".pc-link")) {
      const url = location.href.split("#")[0] + "#" + art.id;
      navigator.clipboard?.writeText(url).then(() => {
        const b = e.target.closest(".pc-link");
        b.innerHTML = `<i class="fa-solid fa-check"></i>Copied`;
        setTimeout(() => (b.innerHTML = `<i class="fa-solid fa-link"></i>Link`), 1500);
      });
    }
  });

  // Controls
  document.querySelector("[data-poem-forms]")?.addEventListener("click", e => {
    const b = e.target.closest("button[data-f]");
    if (!b) return;
    form = b.dataset.f;
    b.parentElement.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
    render();
  });
  document.querySelector("[data-poem-order]")?.addEventListener("click", e => {
    oldestFirst = !oldestFirst;
    e.currentTarget.innerHTML = oldestFirst
      ? `<i class="fa-solid fa-arrow-up-wide-short"></i>Oldest first`
      : `<i class="fa-solid fa-arrow-down-wide-short"></i>Newest first`;
    render();
  });
  document.querySelector("[data-poem-random]")?.addEventListener("click", () => {
    const cards = [...root.querySelectorAll(".pc")];
    root.querySelectorAll(".pc.open").forEach(c => c.classList.remove("open"));
    open(cards[Math.floor(Math.random() * cards.length)], true);
  });

  fetch("data/poems.json", { cache: "no-cache" })
    .then(r => r.json())
    .then(d => {
      poems = d;
      const count = document.querySelector("[data-poem-count]");
      if (count) {
        const dates = d.map(p => p.posted).sort();
        const m = iso => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, month: "short", year: "numeric" });
        count.textContent = `${d.length} poems · ${m(dates[0])} – ${m(dates[dates.length - 1])}`;
      }
      render();
      if (location.hash.startsWith("#poem-")) open(document.getElementById(location.hash.slice(1)), true);
    })
    .catch(() => { root.innerHTML = `<p class="dim">Couldn't load the poems.</p>`; });
})();
