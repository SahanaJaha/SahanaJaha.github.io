/* Courses page: data/courses.json (from my transcript, no grades) + data/resources.json
   (auto-built from the resources/<CODE>/ folders by scripts/build_resources.py). */

(() => {
  const root = document.getElementById("courses");
  if (!root) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = code => code.replace(/\s+/g, "").toUpperCase();
  const AREAS = { math: "Mathematics", cs: "Computer Science", or: "OR & Games", other: "Other" };
  const ICON = { pdf: "fa-file-pdf", tex: "fa-file-code", notebook: "fa-book", code: "fa-file-code", zip: "fa-file-zipper", text: "fa-file-lines",
    image: "fa-file-image", slides: "fa-file-powerpoint", doc: "fa-file-word", sheet: "fa-file-excel", link: "fa-link", file: "fa-file" };
  const size = b => b > 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB";
  const date = d => d ? new Date(d + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

  let data, res = {}, area = "all", onlyRes = false, q = "";

  const resourceList = folder => {
    const items = res[folder] || [];
    if (!items.length) return `<p class="cr-empty">Nothing pinned here yet.</p>`;
    return `<ul class="cr-res">${items.map(r => {
      const href = r.url || r.file;
      const meta = r.url ? new URL(r.url).hostname.replace(/^www\./, "") : [r.kind.toUpperCase(), size(r.size), r.added && "added " + date(r.added)].filter(Boolean).join(" · ");
      return `<li><i class="fa-solid ${ICON[r.kind] || ICON.file}"></i>
        <a href="${esc(r.url ? r.url : encodeURI(href))}" target="_blank" rel="noopener">${esc(r.title)}</a>
        ${r.tag ? `<span class="cr-tag">${esc(r.tag)}</span>` : ""}<small>${esc(meta)}</small></li>`;
    }).join("")}</ul>`;
  };

  const card = c => {
    const f = slug(c.code), n = (res[f] || []).length;
    return `
      <article class="cr" id="${f}" data-area="${c.area}">
        <button class="cr-head" aria-expanded="false">
          <span class="cr-code">${esc(c.code)}</span>
          <span class="cr-name">${esc(c.name)}</span>
          <span class="cr-meta"><span>${esc(c.tag)}</span><span>${c.credits} cr</span>${n ? `<span class="cr-count"><i class="fa-solid fa-paperclip"></i> ${n}</span>` : ""}</span>
        </button>
        <div class="cr-body">${resourceList(f)}</div>
      </article>`;
  };

  const matches = c => (area === "all" || c.area === area) && (!onlyRes || (res[slug(c.code)] || []).length) &&
    (!q || (c.code + " " + c.name + " " + c.tag).toLowerCase().includes(q) || (res[slug(c.code)] || []).some(r => r.title.toLowerCase().includes(q)));

  function render() {
    let html = "";
    for (const s of data.semesters) {
      const cs = s.courses.filter(matches);
      if (!cs.length) continue;
      html += `<section class="cr-sem">
        <h2 class="cr-sem-title"><span>${esc(s.year)}</span> ${esc(s.term)}${s.current ? ` <span class="badge">in progress</span>` : ""}</h2>
        <div class="cr-grid">${cs.map(card).join("")}</div></section>`;
    }
    const taught = data.taught.filter(t => !onlyRes || (res[t.folder.toUpperCase()] || []).length)
      .filter(t => !q || (t.code + " " + t.name).toLowerCase().includes(q)).filter(() => area === "all" || area === "cs");
    if (taught.length) {
      html += `<section class="cr-sem"><h2 class="cr-sem-title"><span>Taught</span> as a TA</h2><div class="cr-grid">${taught.map(t => {
        const n = (res[t.folder.toUpperCase()] || []).length;
        return `<article class="cr taught" id="${esc(t.folder.toUpperCase())}"><button class="cr-head" aria-expanded="false">
          <span class="cr-code">${esc(t.code)}</span><span class="cr-name">${esc(t.name)}</span>
          <span class="cr-meta"><span>${esc(t.role)}</span><span>${esc(t.when)}</span>${n ? `<span class="cr-count"><i class="fa-solid fa-paperclip"></i> ${n}</span>` : ""}</span></button>
          <div class="cr-body">${resourceList(t.folder.toUpperCase())}</div></article>`;
      }).join("")}</div></section>`;
    }
    root.innerHTML = html || `<p class="dim">No courses match.</p>`;
  }

  root.addEventListener("click", e => {
    const h = e.target.closest(".cr-head"); if (!h) return;
    const card = h.closest(".cr"), open = card.classList.toggle("open");
    h.setAttribute("aria-expanded", open);
    if (open) history.replaceState(null, "", "#" + card.id);
  });
  document.querySelector("[data-cr-areas]")?.addEventListener("click", e => {
    const b = e.target.closest("button[data-a]"); if (!b) return;
    area = b.dataset.a; b.parentElement.querySelectorAll("button[data-a]").forEach(x => x.classList.toggle("on", x === b)); render();
  });
  document.querySelector("[data-cr-res]")?.addEventListener("click", e => { onlyRes = !onlyRes; e.currentTarget.classList.toggle("on", onlyRes); render(); });
  document.querySelector("[data-cr-search]")?.addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); render(); });

  Promise.all([
    fetch("data/courses.json", { cache: "no-cache" }).then(r => r.json()),
    fetch("data/resources.json", { cache: "no-cache" }).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([d, r]) => {
    data = d; res = r;
    const all = d.semesters.flatMap(s => s.courses);
    const unique = new Set(all.map(c => slug(c.code))).size;
    const nRes = Object.values(r).reduce((a, v) => a + v.length, 0);
    const stat = document.querySelector("[data-cr-stats]");
    if (stat) stat.textContent = `${unique} courses · ${d.semesters.length} semesters · ${nRes} resource${nRes === 1 ? "" : "s"} pinned`;
    render();
    const h = location.hash.slice(1).toUpperCase();
    const el = h && document.getElementById(h);
    if (el) { el.classList.add("open"); el.querySelector(".cr-head").setAttribute("aria-expanded", "true"); el.scrollIntoView({ block: "center" }); }
  }).catch(() => { root.innerHTML = `<p class="dim">Couldn't load courses.</p>`; });
})();
