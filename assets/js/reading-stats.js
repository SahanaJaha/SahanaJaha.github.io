/* Reading statistics (reading-stats.html), worked out from data/books.json:
   - monthly goal: data.monthGoals = { "2027-01": { books, pages } } (bot: /monthgoal). A goal carries on into later months
     until a new one is set; before the first one, it's the year's reading challenge shared out over the months of the log
   - month timeline: when each book was started and finished, opening on last month
   - page grid: one square per finished book, month by month, coloured by page count
   Squares and bars carry data-book, so clicking one opens the book's card (shelf.js). */

(() => {
  const root = document.getElementById("reading-stats");
  if (!root) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pad = n => String(n).padStart(2, "0");
  const now = new Date();
  const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const THIS_MONTH = TODAY.slice(0, 7);
  const addMonths = (ym, k) => { const i = +ym.slice(0, 4) * 12 + +ym.slice(5) - 1 + k; return `${Math.floor(i / 12)}-${pad(i % 12 + 1)}`; };
  const monthName = ym => `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
  const daysIn = ym => new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  const short = s => `${+s.slice(8)} ${MONTHS[+s.slice(5, 7) - 1].slice(0, 3)}`;
  const dayNo = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8)) / 864e5;
  const daysFor = b => isDate(b.started) && isDate(b.finished) && b.finished >= b.started ? dayNo(b.finished) - dayNo(b.started) + 1 : 0;
  const plural = (n, w) => `${n.toLocaleString("en")} ${w}${n === 1 ? "" : "s"}`;
  const sum = (l, f) => l.reduce((s, x) => s + f(x), 0);
  const pagesOf = b => +b.pages || 0;

  // page-count colours: .pc0 to .pc4 in style.css (one set for the light looks, one for the dark)
  const SIZES = [["under 200", 200], ["200–299", 300], ["300–399", 400], ["400–499", 500], ["500 or more", Infinity]];
  const size = b => pagesOf(b) ? SIZES.findIndex(([, max]) => pagesOf(b) < max) : -1;
  const pc = b => size(b) < 0 ? "pc-none" : `pc${size(b)}`;
  const head = t => `<h2 class="section-title"><span class="glyph">✦</span>${t}</h2>`;

  let books = [], read = [], data = {};

  /* ---------- monthly goals ---------- */
  function goalFor(ym) {
    const set = Object.keys(data.monthGoals || {}).filter(k => k <= ym).sort().pop();
    if (set) return data.monthGoals[set] || {};
    const year = +(data.challenge || {})[ym.slice(0, 4)] || 0;
    if (!year) return {};
    const first = firstMonth();                              // a log begun mid-year shares the goal over the months it had left
    const over = first && first.slice(0, 4) === ym.slice(0, 4) ? 13 - +first.slice(5) : 12;
    return { books: Math.ceil(year / over), from: year, over };
  }
  const firstMonth = () => read.map(b => b.finished.slice(0, 7)).sort()[0];
  const inMonth = ym => read.filter(b => b.finished.startsWith(ym));
  const bar = (have, goal, what) => `<div class="rs-bar ${have >= goal ? "met" : ""}" role="progressbar" aria-label="${what}" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(have, goal)}" aria-valuetext="${have} of ${goal}"><span style="width:${Math.min(100, have / goal * 100)}%"></span></div>`;
  function goals() {
    const g = goalFor(THIS_MONTH), list = inMonth(THIS_MONTH);
    const left = daysIn(THIS_MONTH) - now.getDate();
    const line = (have, goal, word) => `
      <div class="rs-goal-line"><b>${have.toLocaleString("en")}</b> of ${plural(goal, word)}
        <span>${have >= goal ? "✓ goal met" : `${(goal - have).toLocaleString("en")} to go`}</span></div>
      ${bar(have, goal, `${word}s this month`)}`;
    const first = firstMonth();
    const past = [];
    if (first) for (let m = addMonths(THIS_MONTH, -1); m >= first && past.length < 12; m = addMonths(m, -1)) past.push(m);
    return `${head("Monthly goal")}
      <div class="rs-goals">
        <div class="rs-card">
          <h3>${monthName(THIS_MONTH)}</h3>
          ${g.books ? line(list.length, g.books, "book") : ""}
          ${g.pages ? line(sum(list, pagesOf), g.pages, "page") : ""}
          ${g.books || g.pages ? "" : `<p class="rs-goal-line"><b>${list.length}</b> ${list.length === 1 ? "book" : "books"} so far. No goal set for this month.</p>`}
          <p class="rs-note">${left ? `${plural(left, "day")} left in the month` : "Last day of the month"}${g.from ? ` · my ${g.from}-book year, shared over ${plural(g.over, "month")}` : ""}</p>
        </div>
        ${past.length ? `<div class="rs-card">
          <h3>Earlier months</h3>
          ${past.map(m => {
            const pg = goalFor(m), l = inMonth(m), have = pg.books || !pg.pages ? l.length : sum(l, pagesOf), goal = pg.books || pg.pages;
            return `<div class="rs-past"><span>${monthName(m)}</span>${goal ? bar(have, goal, monthName(m)) : "<i></i>"}<span>${goal ? `${have.toLocaleString("en")} of ${goal.toLocaleString("en")}${have >= goal ? " ✓" : ""}` : plural(have, "book")}</span></div>`;
          }).join("")}
        </div>` : ""}
      </div>`;
  }

  /* ---------- the month's timeline ---------- */
  let month = addMonths(THIS_MONTH, -1);
  function timeline() {
    const n = daysIn(month), from = `${month}-01`, to = `${month}-${pad(n)}`;
    const rows = books
      .filter(b => (b.status === "read" && isDate(b.finished)) || (b.status === "reading" && isDate(b.started)))
      .map(b => ({ b, s: isDate(b.started) && (b.status === "reading" || b.started <= b.finished) ? b.started : b.finished, e: b.status === "read" ? b.finished : "" }))
      .filter(({ s, e }) => s <= to && (e || TODAY) >= from)
      .sort((x, y) => x.s.localeCompare(y.s) || (x.e || "9").localeCompare(y.e || "9"));
    const earliest = books.filter(b => b.status === "read" || b.status === "reading").map(b => b.started || b.finished).filter(isDate).sort()[0];
    const marks = [1, 5, 10, 15, 20, 25, n];
    const at = d => (d - 1) / n * 100;
    const list = rows.map(({ b, s, e }) => {
      const before = s < from, end = e || TODAY, after = end > to;
      const a = before ? 1 : +s.slice(8), z = after ? n : +end.slice(8);
      const when = e ? (s === e ? `${short(s)}, in a day` : `${short(s)} → ${short(e)}`) : `${short(s)} → still reading`;
      const tip = `${b.title}\n${when}${daysFor(b) > 1 ? ` · ${daysFor(b)} days` : ""}\n${pagesOf(b) ? plural(pagesOf(b), "page") : "page count unknown"}`;
      return `<div class="rs-row">
        <div class="rs-who"><b>${esc(b.title)}</b><span>${when}</span></div>
        <div class="rs-track"><button class="rs-span ${pc(b)} ${before ? "before" : ""} ${after ? "after" : ""} ${e ? "" : "going"}" data-book="${b.i}" data-tip="${esc(tip)}"
          aria-label="${esc(tip.replace(/\n/g, ", "))}" style="left:${at(a)}%;width:${(z - a + 1) / n * 100}%"></button></div>
      </div>`;
    }).join("");
    return `<div class="rs-tl-head">
        <button class="rs-nav" data-go="-1" aria-label="Month before" ${!earliest || month <= earliest.slice(0, 7) ? "disabled" : ""}><i class="fa-solid fa-chevron-left"></i></button>
        <h3 aria-live="polite">${monthName(month)}</h3>
        <button class="rs-nav" data-go="1" aria-label="Month after" ${month >= THIS_MONTH ? "disabled" : ""}><i class="fa-solid fa-chevron-right"></i></button>
      </div>
      ${rows.length ? `<div class="rs-tl" style="--n:${n}">
        <div class="rs-row rs-axis" aria-hidden="true"><div></div><div class="rs-track">${marks.map(d => `<span style="left:${at(d) + 50 / n}%">${d}</span>`).join("")}</div></div>
        ${list}</div>` : `<p class="dim">No books started or finished in ${monthName(month)}.</p>`}`;
  }

  /* ---------- one year: the page grid, totals, ratings ---------- */
  let year;
  function yearView() {
    const list = read.filter(b => b.finished.startsWith(year)).sort((a, b) => a.finished.localeCompare(b.finished));
    const sized = list.filter(pagesOf), timed = list.filter(daysFor), rated = list.filter(b => +b.rating);
    const pages = sum(list, pagesOf);
    const stat = (k, v, unit = "") => `<div class="lib-stat"><div class="ls-k">${k}</div><div class="ls-v">${v}${unit ? `<small> ${unit}</small>` : ""}</div></div>`;
    const tiles = `<div class="lib-stats">
      ${stat("Books finished", list.length)}
      ${stat("Pages turned", pages.toLocaleString("en"))}
      ${stat("Average length", sized.length ? Math.round(pages / sized.length) : "–", "pages")}
      ${stat("Average time", timed.length ? +(sum(timed, daysFor) / timed.length).toFixed(1) : "–", "days a book")}
      ${stat("Average rating", rated.length ? +(sum(rated, b => +b.rating) / rated.length).toFixed(2) : "–", "★")}
    </div>`;

    const grid = `<ul class="rs-legend" aria-label="Colours by page count">${SIZES.map(([name], i) =>
        `<li><i class="${`pc${i}`}"></i>${name}${i === SIZES.length - 1 ? " pages" : ""} <b>${list.filter(b => size(b) === i).length}</b></li>`).join("")}
        ${list.some(b => size(b) < 0) ? `<li><i class="pc-none"></i>unknown <b>${list.filter(b => size(b) < 0).length}</b></li>` : ""}</ul>
      <div class="rs-months">${MONTHS.map((name, i) => {
        const ym = `${year}-${pad(i + 1)}`;
        if (ym < firstMonth()) return "";                    // before the log began
        const l = list.filter(b => b.finished.startsWith(ym));
        return `<div class="rs-month ${l.length ? "" : "empty"}">
          <h3>${name}</h3>
          <div class="rs-sum">${l.length ? `${plural(l.length, "book")} · ${plural(sum(l, pagesOf), "page")}` : ym > THIS_MONTH ? "still to come" : "no books"}</div>
          <div class="rs-cells">${l.map(b => {
            const tip = `${b.title}\n${pagesOf(b) ? plural(pagesOf(b), "page") : "page count unknown"} · finished ${short(b.finished)}`;
            return `<button class="rs-cell ${pc(b)}" data-book="${b.i}" data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g, ", "))}">${pagesOf(b) || "?"}</button>`;
          }).join("")}</div>
        </div>`;
      }).join("")}</div>`;

    const best = (l, f) => l.slice().sort((a, b) => f(b) - f(a))[0];
    const pace = b => pagesOf(b) / daysFor(b);
    const quick = best(timed.filter(pagesOf), pace);
    const records = sized.length > 1 ? [["Longest", best(sized, pagesOf), b => plural(pagesOf(b), "page")],
      ["Shortest", best(sized, b => -pagesOf(b)), b => plural(pagesOf(b), "page")],
      ...(quick ? [["Fastest", quick, b => `${Math.round(pace(b))} pages a day`]] : [])] : [];
    const starRows = [5, 4, 3, 2, 1, 0].map(s => [s, rated.filter(b => Math.floor(+b.rating) === s).length]).filter(([s, k]) => s > 0 || k);
    const most = Math.max(1, ...starRows.map(r => r[1]));
    const extra = list.length ? `<div class="rs-goals">
        ${rated.length ? `<div class="rs-card"><h3>Ratings</h3>
          ${starRows.map(([s, k]) => `<div class="rs-past rs-rate"><span>${s === 5 ? "5 ★" : `${s || 0.25}–${s}.75 ★`}</span><div class="rs-count"><span style="width:${k / most * 100}%"></span></div><span>${k}</span></div>`).join("")}</div>` : ""}
        ${records.length ? `<div class="rs-card"><h3>Record holders</h3>
          ${records.map(([k, b, f]) => `<button class="rs-rec" data-book="${b.i}"><span>${k}</span><b>${esc(b.title)}</b><small>${f(b)}</small></button>`).join("")}</div>` : ""}
      </div>` : "";

    const table = list.length ? `<details class="rs-table"><summary>See ${year} as a table</summary><div><table>
        <thead><tr><th>Book</th><th>Pages</th><th>Started</th><th>Finished</th><th>Days</th><th>Rating</th></tr></thead>
        <tbody>${list.map(b => `<tr><td>${esc(b.title)}</td><td>${pagesOf(b) || "–"}</td><td>${isDate(b.started) ? short(b.started) : "–"}</td><td>${short(b.finished)}</td><td>${daysFor(b) || "–"}</td><td>${b.rating || "–"}</td></tr>`).join("")}</tbody>
      </table></div></details>` : "";
    return tiles + grid + extra + table;
  }

  /* ---------- the page ---------- */
  function draw() {
    const years = [...new Set([...read.map(b => b.finished.slice(0, 4)), TODAY.slice(0, 4)])].sort().reverse();
    year = years.find(y => read.some(b => b.finished.startsWith(y))) || years[0];   // the latest year with a finished book
    root.innerHTML = `
      <section>${goals()}</section>
      <section>${head("Started and finished")}<div class="rs-card" id="rs-timeline">${timeline()}</div></section>
      <section>
        <div class="lib-head">${head("Pages, month by month")}
          <div class="chips" role="group" aria-label="Year">${years.map(y => `<button class="chip ${y === year ? "on" : ""}" data-year="${y}" aria-pressed="${y === year}">${y}</button>`).join("")}</div></div>
        <div id="rs-year">${yearView()}</div>
      </section>
      <div class="rs-tip" role="tooltip" hidden></div>`;

    const tl = root.querySelector("#rs-timeline"), tip = root.querySelector(".rs-tip");
    root.addEventListener("click", e => {
      const go = e.target.closest("[data-go]"), y = e.target.closest("[data-year]");
      if (go) {
        month = addMonths(month, +go.dataset.go);
        tl.innerHTML = timeline();
        const same = tl.querySelector(`[data-go="${go.dataset.go}"]`);
        (same.disabled ? tl.querySelector(".rs-nav:not(:disabled)") : same)?.focus({ preventScroll: true });
      }
      if (y) {
        year = y.dataset.year;
        root.querySelectorAll("[data-year]").forEach(c => { c.classList.toggle("on", c === y); c.setAttribute("aria-pressed", c === y); });
        root.querySelector("#rs-year").innerHTML = yearView();
      }
      tip.hidden = true;
    });
    const show = e => {
      const t = e.target.closest?.("[data-tip]");
      tip.hidden = !t;
      if (!t) return;
      tip.textContent = t.dataset.tip;
      const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = `${Math.max(8, Math.min(document.documentElement.clientWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
      tip.style.top = `${r.top - h - 8 > 80 ? r.top - h - 8 : r.bottom + 8}px`;
    };
    root.addEventListener("pointerover", show);
    root.addEventListener("focusin", e => { if (e.target.matches(":focus-visible")) show(e); });
    root.addEventListener("pointerleave", () => { tip.hidden = true; });
    root.addEventListener("focusout", () => { tip.hidden = true; });
    addEventListener("scroll", () => { tip.hidden = true; }, { passive: true });
  }

  fetch("data/books.json", { cache: "no-cache" }).then(r => r.json()).then(d => {
    data = d;
    books = (d.books || []).map((b, i) => ({ ...b, i }));           // same numbering as shelf.js, for data-book
    read = books.filter(b => b.status === "read" && isDate(b.finished));
    draw();
  }).catch(e => { console.error(e); root.innerHTML = `<p class="dim">Couldn't count the pages just now.</p>`; });
})();
