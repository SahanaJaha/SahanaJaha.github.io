/* Courses page: one grid of tiles from data/courses.json (my transcript, no grades),
   filtered by Mathematics / Computer Science / Other / Taught.
   Files dropped into resources/<CODE>/ are indexed into data/resources.json by a GitHub job;
   a tile with files shows a paperclip and opens to list them. */

(() => {
  const root = document.getElementById("courses");
  if (!root) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = code => code.replace(/\s+/g, "").toUpperCase();
  const GROUP = { math: "math", cs: "cs", or: "other", other: "other" };
  const LABEL = { math: "Mathematics", cs: "Computer Science", other: "Other", taught: "Taught" };
  const ICON = { pdf: "fa-file-pdf", link: "fa-link", image: "fa-file-image", slides: "fa-file-powerpoint", doc: "fa-file-word", zip: "fa-file-zipper" };

  let groups = [], res = {}, filter = "all";

  function list(folder, t) {
    return `<ul class="tile-res">${(res[folder] || []).map(r =>
      `<li><i class="fa-solid ${ICON[r.kind] || "fa-file-lines"}"></i><a href="${esc(r.url || (r.kind === "pdf" ? `viewer.html?file=${encodeURIComponent(r.file)}&title=${encodeURIComponent(r.title)}&course=${encodeURIComponent(t.code + " · " + t.name)}` : encodeURI(r.file)))}" target="_blank" rel="noopener">${esc(r.title)}</a>${r.tag ? `<span>${esc(r.tag)}</span>` : ""}</li>`).join("")}</ul>`;
  }

  const tileHTML = t => {
    const n = (res[t.folder] || []).length;
    return `
      <div class="tile ${n ? "has-res" : ""}" id="${t.folder}" ${n ? `tabindex="0" role="button" aria-expanded="false"` : ""}>
        ${n ? `<span class="tile-clip" title="${n} file${n === 1 ? "" : "s"}"><i class="fa-solid fa-paperclip"></i> ${n}</span>` : ""}
        <h4>${t.taught ? `<span class="badge">TA</span>` : ""}${esc(t.name)}</h4>
        <p>${esc(t.code)}${t.taught ? ` · ${esc(t.sub)}` : ""}</p>
        ${n ? list(t.folder, t) : ""}
      </div>`;
  };

  // "All": one section per semester (newest first), taught last. Other filters: one flat grid.
  function render() {
    if (filter !== "all") {
      const flat = groups.flatMap(g => g.tiles).filter(t => t.group === filter);
      root.innerHTML = flat.length ? `<div class="grid-cards">${flat.map(tileHTML).join("")}</div>` : `<p class="dim">Nothing here.</p>`;
      return;
    }
    const html = groups.map(g => {
      const shown = g.tiles.filter(t => filter === "all" || t.group === filter);
      if (!shown.length) return "";
      return `<section class="sem">
        <h3 class="sem-title">${esc(g.title)}${g.current ? ` <span class="badge">in progress</span>` : ""}</h3>
        <div class="grid-cards">${shown.map(tileHTML).join("")}</div></section>`;
    }).join("");
    root.innerHTML = html || `<p class="dim">Nothing here.</p>`;
  }

  const toggle = el => { const open = el.classList.toggle("open"); el.setAttribute("aria-expanded", open); };
  root.addEventListener("click", e => { if (e.target.closest("a")) return; const t = e.target.closest(".tile.has-res"); if (t) toggle(t); });
  root.addEventListener("keydown", e => { const t = e.target.closest(".tile.has-res"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(t); } });
  document.querySelector("[data-filter-courses]")?.addEventListener("click", e => {
    const b = e.target.closest("button[data-f]"); if (!b) return;
    filter = b.dataset.f; b.parentElement.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); render();
  });

  Promise.all([
    fetch("data/courses.json", { cache: "no-cache" }).then(r => r.json()),
    fetch("data/resources.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([d, r]) => {
    res = r;
    const seen = new Set();
    for (const s of d.semesters) {
      const g = { title: `${s.term} ${s.year.replace("-", "–")}`, current: s.current, tiles: [] };
      for (const c of s.courses) {
        const f = slug(c.code);
        if (seen.has(f)) continue; // a course spanning two terms appears once, in its latest term
        seen.add(f);
        g.tiles.push({ name: c.name, code: c.code, folder: f, group: GROUP[c.area] || "other" });
      }
      if (g.tiles.length) groups.push(g);
    }
    groups.push({ title: "Teaching Assistantships", tiles: d.taught.map(t => ({ name: t.name, code: t.code, folder: t.folder.toUpperCase(), group: "taught", taught: true, sub: t.when })) });
    render();
    const el = location.hash ? document.getElementById(location.hash.slice(1).toUpperCase()) : null;
    if (el && el.classList.contains("has-res")) { toggle(el); el.scrollIntoView({ block: "center" }); }
  }).catch(() => { root.innerHTML = `<p class="dim">Couldn't load courses.</p>`; });
})();
