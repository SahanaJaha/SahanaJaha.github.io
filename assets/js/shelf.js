/* The Library: my reading log (data/books.json), shown in four places.
   - Library page (#library): reading challenge, nightstand, shelves by year, cover view
   - home sidebar bookcase (#bookcase): reading now + favourites
   - a shelf of spines above the footer on every other page
   Clicking any spine or cover opens the book as an open-book card.
   Books, progress, ratings and marginalia arrive from the Telegram bot (scripts/recommendations.gs). */

(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // leather colours inside the site's palette, plus a few muted inks for variety
  const LEATHER = ["#51111f", "#922235", "#452635", "#2c1420", "#6b2134", "#3a1a28", "#5e3a48", "#7a1c2e", "#23202e", "#2b3326", "#4a2c1e", "#33232b"];
  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const colour = b => b.color || LEATHER[hash(b.title + b.author) % LEATHER.length];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const date = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? `${+m[3]} ${MONTHS[m[2] - 1]} ${m[1]}` : ""; };
  // ratings go in quarter stars: 3.75 is three full stars, one three-quarters filled, one empty, then the number
  const stars = r => {
    r = Math.min(5, +r || 0);
    if (!r) return "";
    const whole = Math.floor(r), part = r - whole;
    return `<span class="stars" role="img" aria-label="${r} out of 5">${"★".repeat(whole)}${part ? `<span class="part" style="--f:${part * 100}%">★</span>` : ""}<span class="off">${"★".repeat(5 - whole - (part ? 1 : 0))}</span>${part ? `<small>${r}</small>` : ""}</span>`;
  };
  // Spoilers: ||words|| hide a few words; a whole quote (m.spoiler) or review (b.reviewSpoiler) can be hidden too.
  // Hidden text is blurred until tapped. Escapes first, so the bars are the only markup that gets through.
  const SPOIL = `class="spoiler" role="button" tabindex="0" aria-label="Spoiler, hidden. Activate to reveal"`;
  const spoil = s => esc(s).replace(/\|\|([\s\S]+?)\|\|/g, `<span ${SPOIL}><span class="sp-t">$1</span></span>`);
  const plain = s => String(s ?? "").replace(/\|\|/g, "");
  const spoilBlock = (html, what) => `<div class="spoiler block" role="button" tabindex="0" aria-label="${what} hidden as a spoiler. Activate to reveal">
      <span class="sp-warn"><i class="fa-solid fa-eye-slash"></i> ${what} contains spoilers · tap to reveal</span><div class="sp-t">${html}</div></div>`;
  const THIS_YEAR = String(new Date().getFullYear());

  let books = [];
  // Google Apps Script web app behind "Recommend me a book" (scripts/recommendations.gs). Empty = section hidden.
  const RECS_URL = "https://script.google.com/macros/s/AKfycbzyvg7TV6CpZdQTcCvVGSZeORV00JIWJrZs1Wi8nYIzsnuvKfIdbmdlZxpHtTtyloi5Iw/exec";

  function spine(b, k = 1) {
    const h = hash(b.title + b.author);
    const height = 76 + (h >>> 4) % 25;                       // % of the shelf height
    const width = Math.round((22 + Math.min(14, b.title.length * 0.45) + (h >>> 9) % 5) * k);
    return `<button class="spine ${b.status === "want" ? "want" : ""} ${b.status === "reading" ? "reading" : ""}" data-book="${b.i}"
      style="--c:${colour(b)};--h:${height}%;--w:${width}px" title="${esc(b.title)} · ${esc(b.author)}"
      aria-label="${esc(b.title)} by ${esc(b.author)}">
      ${b.status === "reading" ? `<span class="bkmk" aria-hidden="true"></span>` : ""}
      <span class="spine-t">${esc(b.title)}</span>
      ${b.fav ? `<span class="spine-star" aria-hidden="true">✦</span>` : ""}
    </button>`;
  }

  // real cover if we have one, otherwise a cloth cover in the book's colour
  const cover = b => b.cover
    ? `<img class="cover" src="${esc(b.cover)}" alt="" loading="lazy">`
    : `<div class="cover cloth" style="--c:${colour(b)}"><span>${esc(b.title)}</span><small>${esc(b.author)}</small></div>`;

  /* ---------- marginalia ----------
     Quotes I saved from a book, each with an optional note I scribbled beside it.
     Stored as b.margins = [{ quote, note, page }] (the bot adds them); an old single b.quote still shows. */
  const margins = b => [...(b.quote ? [{ quote: b.quote }] : []), ...(b.margins || [])].filter(m => m && m.quote);
  const ARROW = `<svg class="mg-arrow" viewBox="0 0 40 22" aria-hidden="true"><path d="M38 4 C 28 2, 16 6, 6 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M5 9 L 5.5 16 L 12.5 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function marginRow(m, i) {
    const h = hash(m.quote + i);
    const tilt = (((h % 9) - 4) * 0.7).toFixed(1);
    const row = `<div class="mg-row">
      <p class="mg-text"><span class="mg-ul">${spoil(m.quote)}</span>${m.page ? ` <span class="mg-pg">p.&nbsp;${esc(m.page)}</span>` : ""}</p>
      <div class="mg-note" style="--tilt:${tilt}deg">${m.note ? `${ARROW}<span>${spoil(m.note)}</span>` : `<span class="mg-star">✶</span>`}</div>
    </div>`;
    return m.spoiler ? spoilBlock(row, "This quote") : row;
  }

  function review(b) {
    const html = b.review.split(/\n{2,}/).map(p => `<p class="bk-note">${spoil(p).replace(/\n/g, "<br>")}</p>`).join("");
    return b.reviewSpoiler ? spoilBlock(html, "My review") : html;
  }

  /* ---------- the open-book card ---------- */
  let dlg;
  function openBook(b) {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "book-card";
      document.body.append(dlg);
      dlg.addEventListener("click", e => { if (e.target === dlg || e.target.closest(".bk-close")) dlg.close(); });
    }
    const fromLine = b.from ? ` · recommended by ${esc(b.from)}` : "";
    const when = b.status === "reading"
      ? `On the nightstand${b.progress ? ` · ${b.progress}% in` : ""}${b.started ? ` · since ${date(b.started)}` : ""}`
      : b.status === "want" ? `On the Someday Pile${fromLine}`
      : b.status === "rec" ? `Left on my doorstep${b.from ? ` by ${esc(b.from)}` : ""}${b.recommended ? ` · ${date(b.recommended)}` : ""}`
      : `Devoured${b.finished ? ` ${date(b.finished)}` : ""}${fromLine}`;
    const showWhy = b.why && !b.review;
    const notes = margins(b);
    dlg.innerHTML = `
      <button class="bk-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
      <div class="bk-pages">
        <div class="bk-left">
          ${cover(b)}
          <h3>${esc(b.title)}</h3>
          <div class="bk-author">${esc(b.author)}</div>
          ${stars(b.rating)}
          <div class="bk-status">${b.status === "reading" ? `<span class="rib-dot"></span>` : ""}${when}</div>
          <div class="bk-meta">${[b.pages ? `${b.pages} pages` : "", b.fav ? `<span class="bk-fav">✦ a favourite</span>` : ""].filter(Boolean).join(" · ")}</div>
          ${b.tags?.length ? `<div class="bk-tags">${b.tags.map(t => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
        </div>
        <div class="bk-right">
          ${b.status === "rec" || showWhy
            ? `<div class="bk-kicker">Why I should read it</div><p class="bk-note ${b.why ? "" : "dim"}">${esc(b.why || "No reason given. A mystery recommendation.")}</p>`
            : b.review ? `<div class="bk-kicker">My review</div>${review(b)}` : ""}
          ${notes.length ? `<div class="bk-kicker mg-k">Marginalia</div><div class="mg-page">${notes.map(marginRow).join("")}</div>` : ""}
          ${!notes.length && !b.review && !(b.status === "rec" || showWhy) ? `<div class="bk-kicker">Marginalia</div><p class="bk-note dim">No notes in the margins yet.</p>` : ""}
        </div>
      </div>`;
    dlg.showModal();
  }
  // tap (or Enter/Space) on a hidden spoiler reveals it, and doesn't also open the book underneath
  const reveal = e => {
    const sp = e.target.closest(".spoiler:not(.shown)");
    if (!sp) return false;
    e.preventDefault(); e.stopPropagation();
    sp.classList.add("shown"); sp.removeAttribute("role"); sp.removeAttribute("aria-label"); sp.removeAttribute("tabindex");
    return true;
  };
  document.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") reveal(e); });
  document.addEventListener("click", e => {
    if (reveal(e)) return;
    const s = e.target.closest("[data-book]");
    if (s && books[s.dataset.book]) openBook(books[s.dataset.book]);
  });

  const byFinished = (a, b) => (b.finished || "").localeCompare(a.finished || "");

  /* ---------- shelf above the footer (every page except the Library itself) ---------- */
  function footerShelf() {
    const foot = document.querySelector(".site-footer");
    if (!foot || document.getElementById("library")) return;
    // every book I own a copy of in spirit: reading first, then finished (newest first), then the Someday Pile and the doorstep
    const pick = [...books.filter(b => b.status === "reading"), ...books.filter(b => b.status === "read").sort(byFinished),
      ...books.filter(b => b.status === "want"), ...books.filter(b => b.status === "rec")];
    if (!pick.length) return;
    foot.insertAdjacentHTML("beforebegin", `
      <section class="footer-shelf" aria-label="My bookshelf">
        <div class="fs-inner">
          <div class="fs-top">
            <div class="fs-row">${pick.slice(0, 120).map(b => spine(b, 0.9)).join("")}</div>
            <a class="bookend tomb" href="library.html" aria-label="Enter the Library">
              <span class="tomb-book" aria-hidden="true"><i class="fa-solid fa-book-open"></i></span>
              <b>The<br>Library</b><span class="tomb-small">keeper of all knowledge</span></a>
          </div>
          <div class="plank"></div>
        </div>
      </section>`);
  }

  /* ---------- home sidebar: the nightstand ----------
     On top, the books I'm reading lie in a messy pile (each a little off-centre and tilted, but
     the same every visit) beside a candle. Below the drawer, an open shelf holds the Someday Pile. */
  function bookcase() {
    const el = document.getElementById("bookcase");
    if (!el) return;
    const reading = books.filter(b => b.status === "reading").sort((a, b) => (b.started || "").localeCompare(a.started || ""));
    const someday = books.filter(b => b.status === "want");
    if (!reading.length && !someday.length) return;
    const pile = reading.slice(0, 6).map(b => {
      const h = hash(b.title + b.author);
      const width = 62 + h % 30;                    // % of the tabletop
      const shift = ((h >>> 5) % 25) - 12;          // px off-centre
      const tilt = (((h >>> 10) % 9) - 4) * 0.55;   // degrees
      const thick = 19 + (h >>> 14) % 7;            // px
      return `<button class="nt-book" data-book="${b.i}" title="${esc(b.title)} · ${esc(b.author)}"
        style="--c:${colour(b)};width:${width}%;height:${thick}px;translate:${shift}px 0;rotate:${tilt}deg">
        <span>${esc(b.title)}</span></button>`;
    }).join("");
    el.innerHTML = `
      <div class="mini-kicker">✦ The nightstand</div>
      <div class="nt">
        <div class="nt-pile">
          ${pile || `<p class="nt-empty">nothing on the go</p>`}
          <span class="nt-candle" aria-hidden="true"><i></i></span>
        </div>
        <div class="nt-top"></div>
        <div class="nt-body">
          <div class="nt-drawer"><span class="nt-knob"></span><span>someday ↓</span><span class="nt-knob"></span></div>
          <div class="nt-shelf" aria-label="The Someday Pile">
            ${someday.length ? someday.slice(0, 14).map(b => spine(b, 0.6)).join("") : `<span class="nt-empty">the someday pile is empty</span>`}
          </div>
        </div>
        <div class="nt-legs"><i></i><i></i></div>
      </div>
      <a class="mini-more" href="library.html">Browse the whole library →</a>
      <a class="mini-more" href="reading-stats.html">See my reading statistics →</a>`;
    el.hidden = false;
  }

  /* ---------- Library page ---------- */
  function library(d) {
    const el = document.getElementById("library");
    if (!el) return;
    if (!books.length) { el.innerHTML = `<p class="dim">The shelves are empty for now. Books are on their way.</p>`; return; }

    const read = books.filter(b => b.status === "read");
    const reading = books.filter(b => b.status === "reading");
    const want = books.filter(b => b.status === "want");
    const thisYear = read.filter(b => (b.finished || "").startsWith(THIS_YEAR));
    const goal = +(d.challenge || {})[THIS_YEAR] || 0;
    const rated = read.filter(b => b.rating);
    const avg = rated.length ? (rated.reduce((s, b) => s + b.rating, 0) / rated.length).toFixed(1) : "–";
    const pagesYear = thisYear.reduce((s, b) => s + (+b.pages || 0), 0);

    // shelves: one per year finished (newest first), then undated, then the wishlist
    const years = [...new Set(read.map(b => (b.finished || "").slice(0, 4)))].sort().reverse();
    const shelves = [
      ...years.map(y => [y ? `Devoured in ${y}` : "Devoured, once upon a time", read.filter(b => (b.finished || "").slice(0, 4) === y).sort(byFinished)]),
      ["The Someday Pile", want],
    ].filter(([, l]) => l.length);

    // a handful of saved quotes from across the shelves, the ones with a note first, freshly shuffled each visit
    const scraps = books.flatMap(b => margins(b).filter(m => !m.spoiler).map(m => [b, m]))
      .map(x => [x, (x[1].note ? 0 : 1) + Math.random()]).sort((a, c) => a[1] - c[1]).slice(0, 6).map(x => x[0]);

    el.innerHTML = `
      <div class="lib-stats">
        <div class="lib-stat challenge">
          <div class="ls-k">${THIS_YEAR} reading challenge</div>
          <div class="ls-v">${thisYear.length}${goal ? `<small> of ${goal} books</small>` : `<small> books</small>`}</div>
          ${goal ? `<div class="ls-bar"><span style="width:${Math.min(100, thisYear.length / goal * 100)}%"></span></div>` : ""}
        </div>
        <div class="lib-stat"><div class="ls-k">Pages turned in ${THIS_YEAR}</div><div class="ls-v">${pagesYear.toLocaleString()}</div></div>
        <div class="lib-stat"><div class="ls-k">Average rating</div><div class="ls-v">${avg}<small> ★</small></div></div>
        <div class="lib-stat"><div class="ls-k">All-time</div><div class="ls-v">${read.length}<small> read · ${want.length} waiting</small></div></div>
      </div>
      <p class="lib-more"><a class="btn" href="reading-stats.html"><i class="fa-solid fa-chart-simple"></i> Reading statistics</a></p>

      ${reading.length ? `
      <h2 class="section-title"><span class="glyph">✦</span>On the nightstand</h2>
      <div class="nightstand">${reading.map(b => `
        <button class="ns-book" data-book="${b.i}">
          ${cover(b)}
          <div class="ns-text">
            <div class="ns-title">${esc(b.title)}</div>
            <div class="ns-author">${esc(b.author)}</div>
            <div class="ls-bar"><span style="width:${+b.progress || 0}%"></span></div>
            <div class="ns-when">${b.progress ? `${b.progress}% · ` : ""}${b.started ? `since ${date(b.started)}` : "just started"}</div>
          </div>
        </button>`).join("")}</div>` : ""}

      <div class="lib-head">
        <h2 class="section-title"><span class="glyph">✦</span>The shelves</h2>
        <div class="chips lib-view" role="group" aria-label="View">
          <button class="chip on" data-view="spines"><i class="fa-solid fa-book"></i> Spines</button>
          <button class="chip" data-view="covers"><i class="fa-solid fa-border-all"></i> Covers</button>
        </div>
      </div>
      ${shelves.map(([name, list]) => `
        <section class="lib-shelf">
          <h3 class="sem-title">${esc(name)} <span class="lib-count">${list.length}</span></h3>
          <div class="lib-row">${list.map(b => `<div class="slot">${spine(b, 1.1)}</div>`).join("")}</div>
          <div class="lib-covers">${list.map(b => `
            <button class="cv" data-book="${b.i}">${cover(b)}<span class="cv-t">${esc(b.title)}</span>${stars(b.rating)}</button>`).join("")}</div>
        </section>`).join("")}
      ${scraps.length ? `
      <h2 class="section-title"><span class="glyph">✦</span>Scribbled in the margins</h2>
      <div class="mg-slips">${scraps.map(([b, m], k) => `
        <button class="mg-slip" data-book="${b.i}" aria-label="${esc(plain(m.quote))} (${esc(b.title)})" style="--tilt:${(((hash(m.quote) % 7) - 3) * 0.6).toFixed(1)}deg">
          <span class="mg-slip-q">${spoil(m.quote)}</span>
          ${m.note ? `<span class="mg-slip-n">${spoil(m.note)}</span>` : ""}
          <span class="mg-slip-b">${esc(b.title)} · ${esc(b.author)}${m.page ? ` · p. ${esc(m.page)}` : ""}</span>
        </button>`).join("")}</div>` : ""}`;

    el.querySelector(".lib-view").addEventListener("click", e => {
      const b = e.target.closest("button[data-view]"); if (!b) return;
      el.querySelectorAll(".lib-view button").forEach(x => x.classList.toggle("on", x === b));
      el.classList.toggle("show-covers", b.dataset.view === "covers");
    });
  }

  /* ---------- Recommended to me + the visitor form (Library page) ---------- */
  function recommendations() {
    const el = document.getElementById("recs");
    if (!el || !RECS_URL) return;
    el.innerHTML = `
      <h2 class="section-title"><span class="glyph">✦</span>Left on my doorstep</h2>
      <p class="dim rec-lede">Books friends and strangers have recommended to me.</p>
      <div class="rec-shelf"><p class="dim">Checking the mailbox…</p></div>
      <form class="rec-form" autocomplete="off">
        <div class="rc-pocket" aria-hidden="true"><span>DATE DUE</span></div>
        <div class="rc-head">
          <span class="rc-kicker">Library of Sahana J. · Reader's card</span>
          <span class="rc-no">No. ${String(Math.floor(Math.random() * 900) + 100)}</span>
        </div>
        <h3>Recommend me a book</h3>
        <p class="rc-sub">Something you think I'd love? Write it on the card. I read every one, and the ones I pick up go on the shelf above.</p>
        <label class="rc-line"><span>Title</span><input name="title" required maxlength="150" placeholder="the book that changed your mind"></label>
        <label class="rc-line"><span>Author</span><input name="author" required maxlength="100" placeholder="who wrote it"></label>
        <label class="rc-line"><span>Signed</span><input name="name" maxlength="60" placeholder="your name (optional)"></label>
        <label class="rec-hp" aria-hidden="true">Leave empty<input name="hp_shelfmark" tabindex="-1" autocomplete="off"></label>
        <label class="rc-line rc-why"><span>Because…</span><textarea name="why" maxlength="500" rows="3" placeholder="why I should read it (optional)"></textarea></label>
        <div class="rc-foot">
          <button class="rc-send" type="submit"><span class="rc-seal">✦</span> Slip it into the returns box</button>
          <p class="rec-msg" role="status"></p>
        </div>
        <div class="rc-stamp" aria-hidden="true">Received<small>with thanks</small></div>
      </form>`;

    const shelf = el.querySelector(".rec-shelf");
    // approved recommendations live in books.json with status "rec" (added from Telegram)
    const recs = books.filter(b => b.status === "rec").sort((a, b) => (b.recommended || "").localeCompare(a.recommended || ""));
    shelf.innerHTML = recs.length
      ? `<div class="lib-row">${recs.map(b => `<div class="slot">${spine(b, 1.1)}</div>`).join("")}</div>`
      : `<p class="dim">Nothing on the doorstep yet. Be the first to leave something.</p>`;

    const form = el.querySelector(".rec-form"), msg = form.querySelector(".rec-msg"), btn = form.querySelector("button");
    form.addEventListener("submit", e => {
      e.preventDefault();
      btn.disabled = true; msg.textContent = "Sending…";
      fetch(RECS_URL, { method: "POST", mode: "no-cors", body: new URLSearchParams(new FormData(form)) })
        .then(() => {
          form.reset(); msg.textContent = "Thank you! It's in my inbox now ✦";
          form.classList.remove("stamped"); void form.offsetWidth; form.classList.add("stamped");
          setTimeout(() => form.classList.remove("stamped"), 4200);
        })
        .catch(() => { msg.textContent = "That didn't go through. Please try again in a bit."; })
        .finally(() => { btn.disabled = false; });
    });
  }

  fetch("data/books.json", { cache: "no-cache" }).then(r => r.json()).then(d => {
    books = (d.books || []).map((b, i) => ({ ...b, i }));
    footerShelf();
    bookcase();
    library(d);
  }).catch(() => {
    const el = document.getElementById("library");
    if (el) el.innerHTML = `<p class="dim">Couldn't open the library.</p>`;
  }).finally(recommendations);
})();
