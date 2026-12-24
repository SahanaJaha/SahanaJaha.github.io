/* Blog: a reading blog, built from LaTeX: blog/blog.tex, plus one file per post in blog/posts/.

   - \begin{intro} ... \end{intro}      → the scroll at the top of the page
   - \begin{paper}{id} ... \end{paper}  → the carousel of papers I'm reading (\status{reading})
                                          or about to write up (\status{upcoming})
   - \begin{post}{slug} ... \end{post}  → a blog post, newest \date first; opens at thoughts.html#slug

   A small LaTeX reader turns the post bodies into HTML (sections, lists, emphasis, links,
   footnotes, figures, \scribble margin notes); maths goes through KaTeX, with the
   \newcommand / \DeclareMathOperator macros from the file's preamble.
   Posts marked \draft only show at thoughts.html?drafts. */

(() => {
  const root = document.getElementById("reading-room");
  if (!root) return;
  const SRC = "blog/blog.tex";
  const showDrafts = /[?&]drafts\b/.test(location.search);

  const escText = s => String(s ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const escAttr = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pretty = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${+m[3]} ${MONTHS[m[2] - 1]} ${m[1]}` : escText(iso || ""); };

  /* ================= a small LaTeX reader ================= */

  // drop % comments (a line that was only a comment disappears, like in TeX)
  function stripComments(src) {
    return src.split("\n").flatMap(line => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "\\") { i++; continue; }
        if (line[i] === "%") { const kept = line.slice(0, i); return kept.trim() ? [kept] : []; }
      }
      return [line];
    }).join("\n");
  }
  // {balanced group} starting at (or after spaces from) i
  function readGroup(s, i) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (s[i] !== "{") return null;
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (c === "\\") { j++; continue; }
      if (c === "{") depth++;
      else if (c === "}" && --depth === 0) return { text: s.slice(i + 1, j), end: j + 1 };
    }
    return { text: s.slice(i + 1), end: s.length };
  }
  function readOpt(s, i) {
    if (s[i] !== "[") return null;
    const j = s.indexOf("]", i);
    return j < 0 ? null : { text: s.slice(i + 1, j), end: j + 1 };
  }
  // pull every \name{...} out of a block; returns [values, rest]
  function take(body, name) {
    const vals = [];
    const re = new RegExp(`\\\\${name}(?![a-zA-Z])`, "g");
    let out = "", last = 0, m;
    while ((m = re.exec(body))) {
      const g = readGroup(body, m.index + m[0].length);
      if (!g) { if (name === "draft") { vals.push(true); out += body.slice(last, m.index); last = m.index + m[0].length; } continue; }
      vals.push(g.text.trim());
      out += body.slice(last, m.index);
      last = g.end;
      re.lastIndex = g.end;
    }
    return [vals, out + body.slice(last)];
  }
  function blocks(src, env) {
    const found = [];
    const re = new RegExp(`\\\\begin\\{${env}\\}`, "g");
    let m;
    while ((m = re.exec(src))) {
      const id = readGroup(src, m.index + m[0].length);
      const start = id ? id.end : m.index + m[0].length;
      const end = src.indexOf(`\\end{${env}}`, start);
      if (end < 0) break;
      found.push({ id: id ? id.text.trim() : "", body: src.slice(start, end) });
      re.lastIndex = end;
    }
    return found;
  }
  // \newcommand{\X}[n]{...}, \renewcommand, \DeclareMathOperator{\X}{op} → KaTeX macros
  function macrosFrom(pre) {
    const macros = {};
    const re = /\\(newcommand|renewcommand|providecommand|DeclareMathOperator\*?)\s*/g;
    let m;
    while ((m = re.exec(pre))) {
      let i = m.index + m[0].length, name;
      const g = readGroup(pre, i);
      if (g) { name = g.text.trim(); i = g.end; }
      else { const n = /^\\[a-zA-Z]+/.exec(pre.slice(i)); if (!n) continue; name = n[0]; i += n[0].length; }
      while (pre[i] === "[") { const o = readOpt(pre, i); if (!o) break; i = o.end; }
      const def = readGroup(pre, i);
      if (!def || !/^\\[a-zA-Z]+$/.test(name)) continue;
      if (["\\scribble", "\\title", "\\date", "\\paper", "\\tags", "\\hook", "\\draft", "\\excerpt"].includes(name)) continue;
      macros[name] = m[1].startsWith("Declare") ? `\\operatorname${m[1].endsWith("*") ? "*" : ""}{${def.text}}` : def.text;
      re.lastIndex = def.end;
    }
    return macros;
  }

  let MACROS = {};
  function math(tex, display) {
    if (window.katex) {
      try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, macros: { ...MACROS }, trust: false }); }
      catch (e) { /* fall through */ }
    }
    return display ? `<pre class="bl-math-raw">${escText(tex)}</pre>` : `<code>${escText(tex)}</code>`;
  }

  // the body of one post → HTML
  function render(tex) {
    const store = [];            // finished HTML pieces, referenced by placeholders
    const keep = (html, block) => { store.push(html); return block ? `\u0001${store.length - 1}\u0001` : `\u0000${store.length - 1}\u0000`; };
    const notes = [];

    // 1. things whose insides must not be touched: verbatim, maths
    tex = tex.replace(/\\begin\{(verbatim|lstlisting)\}([\s\S]*?)\\end\{\1\}/g, (_, e, code) => keep(`<pre class="bl-code"><code>${escText(code.replace(/^\n|\n\s*$/g, ""))}</code></pre>`, true));
    tex = tex.replace(/\\verb(.)([\s\S]*?)\1/g, (_, d, code) => keep(`<code>${escText(code)}</code>`));
    tex = tex.replace(/\\begin\{(equation|align|gather|multline|eqnarray)(\*?)\}([\s\S]*?)\\end\{\1\2\}/g, (_, env, star, body) => {
      body = body.replace(/\\label\{[^}]*\}/g, "").replace(/\\nonumber|\\notag/g, "");
      const wrap = env === "align" || env === "eqnarray" ? `\\begin{aligned}${body}\\end{aligned}` : env === "gather" || env === "multline" ? `\\begin{gathered}${body}\\end{gathered}` : body;
      return keep(`<div class="bl-display">${math(wrap, true)}</div>`, true);
    });
    tex = tex.replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => keep(`<div class="bl-display">${math(m, true)}</div>`, true));
    tex = tex.replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => keep(`<div class="bl-display">${math(m, true)}</div>`, true));
    tex = tex.replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => keep(math(m, false)));
    tex = tex.replace(/(^|[^\\])\$((?:\\\$|[^$])+?)\$/g, (_, pre, m) => pre + keep(math(m, false)));

    // 2. inline LaTeX → HTML
    const SIMPLE = { emph: "em", textit: "em", textsl: "em", textbf: "strong", texttt: "code", underline: "u", sout: "s" };
    const DROP_GROUP = new Set(["label", "vspace", "hspace", "index", "phantom", "thispagestyle", "pagestyle", "setlength"]);
    const WORDS = { LaTeX: "LaTeX", TeX: "TeX", ldots: "…", dots: "…", textellipsis: "…", today: pretty(new Date().toISOString().slice(0, 10)),
      newline: "<br>", linebreak: "<br>", qquad: "&emsp;&emsp;", quad: "&emsp;", textbackslash: "\\", S: "§", P: "¶", copyright: "©" };
    function inline(s) {
      let out = "", i = 0;
      while (i < s.length) {
        const c = s[i];
        if (c === "\u0000") { const j = s.indexOf("\u0000", i + 1); out += store[+s.slice(i + 1, j)]; i = j + 1; continue; }
        if (c === "\\") {
          const rest = s.slice(i);
          const sym = /^\\([^a-zA-Z])/.exec(rest);
          if (sym) {
            const ch = sym[1];
            out += ch === "\\" ? "<br>" : ch === "," ? "&thinsp;" : ch === "@" || ch === "/" || ch === "-" ? "" : ch === " " ? " " : ch;
            i += 2;
            continue;
          }
          const m = /^\\([a-zA-Z]+)\*?/.exec(rest);
          const name = m[1];
          i += m[0].length;
          if (SIMPLE[name]) { const g = readGroup(s, i); if (g) { out += `<${SIMPLE[name]}>${inline(g.text)}</${SIMPLE[name]}>`; i = g.end; } continue; }
          if (name === "textsc") { const g = readGroup(s, i); if (g) { out += `<span class="bl-sc">${inline(g.text)}</span>`; i = g.end; } continue; }
          if (name === "href") {
            const u = readGroup(s, i); if (!u) continue;
            const t = readGroup(s, u.end); if (!t) { i = u.end; continue; }
            const url = u.text.replace(/\\([%#&_])/g, "$1").replace(/&amp;/g, "&");
            const ok = /^(https?:|mailto:|#|[\w./-]+$)/i.test(url);
            out += ok ? `<a href="${escAttr(url)}"${/^https?:/i.test(url) ? ` target="_blank" rel="noopener"` : ""}>${inline(t.text)}</a>` : inline(t.text);
            i = t.end; continue;
          }
          if (name === "url") {
            const u = readGroup(s, i); if (!u) continue;
            const url = u.text.replace(/\\([%#&_])/g, "$1").replace(/&amp;/g, "&");
            out += /^https?:/i.test(url) ? `<a href="${escAttr(url)}" target="_blank" rel="noopener">${escText(url)}</a>` : escText(url);
            i = u.end; continue;
          }
          if (name === "footnote") {
            const g = readGroup(s, i); if (!g) continue;
            notes.push(inline(g.text));
            const n = notes.length;
            out += `<sup class="bl-fn-ref"><a href="#fn-${n}" id="fnref-${n}">${n}</a></sup>`;
            i = g.end; continue;
          }
          if (name === "scribble" || name === "marginnote" || name === "marginpar") {
            const g = readGroup(s, i); if (!g) continue;
            out += `<span class="bl-scribble"><span>${inline(g.text)}</span></span>`;
            i = g.end; continue;
          }
          if (name === "cite") {
            const o = readOpt(s, i); if (o) i = o.end;
            const g = readGroup(s, i); if (!g) continue;
            out += `<span class="bl-cite">[${escText(g.text)}${o ? `, ${inline(o.text)}` : ""}]</span>`;
            i = g.end; continue;
          }
          if (name === "includegraphics") {
            const o = readOpt(s, i); if (o) i = o.end;
            const g = readGroup(s, i); if (!g) continue;
            const path = g.text.trim();
            const src = /^https?:/i.test(path) ? path : `blog/${path.replace(/^\.?\//, "")}`;
            out += `<img class="bl-img" src="${escAttr(src)}" alt="" loading="lazy">`;
            i = g.end; continue;
          }
          if (WORDS[name] !== undefined) { out += WORDS[name]; if (s[i] === " " && /^(LaTeX|TeX|ldots|dots)$/.test(name)) { out += " "; i++; } continue; }
          if (DROP_GROUP.has(name)) { const o = readOpt(s, i); if (o) i = o.end; const g = readGroup(s, i); if (g) i = g.end; continue; }
          if (name === "ref" || name === "eqref" || name === "pageref") { const g = readGroup(s, i); if (g) i = g.end; continue; }
          // anything else: keep what's inside its braces, if it has any
          const g = /^\s*\{/.test(s.slice(i)) ? readGroup(s, i) : null;
          if (g) { out += inline(g.text); i = g.end; }
          continue;
        }
        if (c === "{" || c === "}") { i++; continue; }
        if (c === "~") { out += "&nbsp;"; i++; continue; }
        if (s.startsWith("---", i)) { out += "—"; i += 3; continue; }
        if (s.startsWith("--", i)) { out += "–"; i += 2; continue; }
        if (s.startsWith("``", i)) { out += "“"; i += 2; continue; }
        if (s.startsWith("''", i)) { out += "”"; i += 2; continue; }
        if (c === "`") { out += "‘"; i++; continue; }
        if (c === "'") { out += "’"; i++; continue; }
        out += c; i++;
      }
      return out;
    }

    // 3. block structure
    function paragraphs(s) {
      return s.split(/\n[ \t]*\n/).map(chunk => {
        const parts = chunk.split(/(\u0001\d+\u0001)/);
        return parts.map(p => {
          const b = /^\u0001(\d+)\u0001$/.exec(p);
          if (b) return store[+b[1]];
          const text = p.trim();
          return text ? `<p>${inline(text)}</p>` : "";
        }).join("");
      }).join("");
    }
    tex = escText(tex);
    // environments, innermost first
    const ENV = /\\begin\{(itemize|enumerate|description|quote|quotation|center|figure|abstract)\*?\}(?:\[[^\]]*\])?((?:(?!\\begin\{(?:itemize|enumerate|description|quote|quotation|center|figure|abstract)\*?\})[\s\S])*?)\\end\{\1\*?\}/;
    let guard = 0, m;
    while ((m = ENV.exec(tex)) && guard++ < 500) {
      const [all, env, body] = m;
      let html;
      if (env === "itemize" || env === "enumerate" || env === "description") {
        const items = body.split(/\\item(?![a-zA-Z])/).slice(1).map(it => {
          const o = it.match(/^\s*\[([^\]]*)\]/);
          const text = o ? it.slice(o[0].length) : it;
          const label = o ? `<strong class="bl-dt">${inline(o[1])}</strong> ` : "";
          const inner = paragraphs(text.trim()).replace(/^<p>([\s\S]*?)<\/p>/, "$1");
          return `<li>${label}${inner}</li>`;
        }).join("");
        const tag = env === "enumerate" ? "ol" : "ul";
        html = `<${tag} class="bl-list ${env === "description" ? "bl-desc" : ""}">${items}</${tag}>`;
      } else if (env === "figure") {
        const [caps, rest] = take(body, "caption");
        html = `<figure class="bl-figure">${paragraphs(rest.replace(/\\centering/g, "")).replace(/<\/?p>/g, "")}${caps.length ? `<figcaption>${inline(caps[0])}</figcaption>` : ""}</figure>`;
      } else if (env === "center") {
        html = `<div class="bl-center">${paragraphs(body)}</div>`;
      } else {
        html = `<blockquote class="bl-quote">${paragraphs(body)}</blockquote>`;
      }
      tex = tex.slice(0, m.index) + keep(html, true) + tex.slice(m.index + all.length);
    }
    // headings
    const HRE = /\\(section|subsection|subsubsection|paragraph)\*?\s*(?=\{)/g;
    const HTAG = { section: "h2", subsection: "h3", subsubsection: "h4", paragraph: "h5" };
    let out = "", idx = 0, hm;
    while ((hm = HRE.exec(tex))) {
      const g = readGroup(tex, hm.index + hm[0].length);
      if (!g) continue;
      const tag = HTAG[hm[1]];
      out += tex.slice(idx, hm.index) + "\n\n" + keep(`<${tag} class="bl-h">${inline(g.text)}</${tag}>`, true) + "\n\n";
      idx = g.end;
      HRE.lastIndex = g.end;
    }
    tex = out + tex.slice(idx);

    let html = paragraphs(tex.replace(/\\(noindent|medskip|bigskip|smallskip|centering|par|hfill|clearpage|newpage|maketitle)(?![a-zA-Z])/g, "\n"));
    if (notes.length) html += `<ol class="bl-notes">${notes.map((n, k) => `<li id="fn-${k + 1}">${n} <a href="#fnref-${k + 1}" aria-label="back to the text">↩</a></li>`).join("")}</ol>`;
    return html;
  }

  /* ================= read the file ================= */
  function parse(src) {
    src = stripComments(src.replace(/\r\n?/g, "\n"));
    const pre = src.split(/\\begin\{document\}/)[0];
    MACROS = macrosFrom(pre);
    const papers = blocks(src, "paper").map(({ id, body }) => {
      const f = name => take(body, name)[0][0] || "";
      return { id, title: f("title"), authors: f("authors"), venue: f("venue"), link: f("link"), status: (f("status") || "reading").toLowerCase(), why: f("why") };
    });
    const posts = blocks(src, "post").map(({ id, body }) => {
      let vals, rest = body;
      const meta = {};
      for (const k of ["title", "date", "paper", "tags", "hook", "excerpt", "draft"]) { [vals, rest] = take(rest, k); meta[k] = vals; }
      return {
        slug: id.replace(/[^\w-]/g, "-").toLowerCase(), title: meta.title[0] || "Untitled", date: meta.date[0] || "",
        paper: meta.paper[0] || "", tags: (meta.tags[0] || "").split(",").map(t => t.trim()).filter(Boolean),
        hooks: meta.hook, excerpt: meta.excerpt[0] || "", draft: meta.draft.length > 0, body: rest,
      };
    }).filter(p => showDrafts || !p.draft).sort((a, b) => b.date.localeCompare(a.date));
    return { papers, posts, intro: (blocks(src, "intro")[0] || { body: "" }).body };
  }

  /* ================= the page ================= */
  let data = { papers: [], posts: [], intro: "" };
  const baseTitle = document.title;
  const plain = html => { const d = document.createElement("div"); d.innerHTML = html; d.querySelectorAll(".katex-mathml, .bl-notes, .bl-scribble").forEach(x => x.remove()); return d.textContent.replace(/\s+/g, " ").trim(); };
  const inl = t => render(t).replace(/^<p>([\s\S]*)<\/p>$/, "$1");          // LaTeX in a title → inline HTML
  const lead = html => {                                                       // the opening paragraph(s), as plain text
    const d = document.createElement("div"); d.innerHTML = html;
    d.querySelectorAll(".katex-mathml, .bl-fn-ref, .bl-scribble").forEach(x => x.remove());
    let text = "";
    for (const p of d.querySelectorAll(":scope > p")) { text += (text ? " " : "") + p.textContent.trim(); if (text.length > 140) break; }
    text = text.replace(/\s+/g, " ");
    return text.length > 260 ? text.slice(0, 257).replace(/\s\S*$/, "") + "…" : text;
  };
  const authorsShort = a => { const list = a.split(/\s*,\s*|\s+and\s+/).filter(Boolean); return list.length > 3 ? `${list.slice(0, 2).join(", ")} et al.` : list.join(", "); };
  const paperOf = p => data.papers.find(x => x.id === p.paper);
  const postFor = paper => data.posts.find(p => p.paper === paper.id);

  /* ---------- the introduction: a scroll that unrolls down the page ---------- */
  const ROLLED = "blog-scroll-rolled";                      // remembers if a visitor rolled it up
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let greeted = false;                                      // it unrolls once per visit, not on every return from a post
  const scroll = () => !data.intro.trim() ? "" : `
      <section class="bs" aria-label="Introduction">
        <div class="bs-rod" aria-hidden="true"></div>
        <div class="bs-clip"><div class="bs-sheet" id="bs-sheet">${render(data.intro)}</div></div>
        <div class="bs-rod bs-low" aria-hidden="true"></div>
        <button class="bs-seal" type="button" aria-controls="bs-sheet"></button>
      </section>`;
  function wireScroll() {
    const el = root.querySelector(".bs");
    if (!el) return;
    const seal = el.querySelector(".bs-seal"), clip = el.querySelector(".bs-clip");
    const set = (open, move = !calm.matches) => {
      if (move) {                                           // from the height it has now to the full parchment (or nothing)
        clip.style.height = `${clip.offsetHeight}px`;
        void clip.offsetHeight;
        clip.style.height = open ? `${clip.scrollHeight}px` : "0px";
      } else clip.style.height = open ? "auto" : "0px";
      el.classList.toggle("open", open);
      clip.inert = !open;
      seal.setAttribute("aria-expanded", open);
      seal.textContent = open ? "Roll it up" : "Unroll the scroll";
    };
    clip.addEventListener("transitionend", e => { if (e.target === clip && el.classList.contains("open")) clip.style.height = "auto"; });
    let rolled = false;
    try { rolled = localStorage.getItem(ROLLED) === "1"; } catch {}
    if (!rolled && !greeted && !calm.matches) { set(false, false); setTimeout(() => set(true), 450); }
    else set(!rolled, false);
    greeted = true;
    seal.onclick = () => {
      const open = !el.classList.contains("open");
      set(open);
      try { open ? localStorage.removeItem(ROLLED) : localStorage.setItem(ROLLED, "1"); } catch {}
    };
  }

  /* ---------- the papers: a ring that turns by itself ----------
     One paper faces you, its neighbours are angled behind it. It turns every few seconds, and waits while
     you point at it, tab into it, scroll away, switch tabs or press pause. */
  const TURN = 4500;
  function carousel() {
    const shelf = data.papers.filter(p => p.status === "reading" || p.status === "upcoming")
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "reading" ? -1 : 1));
    if (!shelf.length) return `<p class="dim">Nothing on the reading pile at the moment.</p>`;
    const many = shelf.length > 1;
    return `
      <div class="rr-carousel" role="group" aria-roledescription="carousel" aria-label="Papers I'm reading">
        <div class="rr-ring">
          ${shelf.map((p, i) => {
            const post = postFor(p);
            return `<article class="rr-paper" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${shelf.length}">
              <span class="rr-stamp ${p.status}">${p.status === "reading" ? "Reading now" : "Post coming soon"}</span>
              <div class="rr-venue">${escText(p.venue || "preprint")}</div>
              <h3 class="rr-title">${inl(p.title)}</h3>
              <div class="rr-authors" title="${escAttr(p.authors)}">${escText(authorsShort(p.authors))}</div>
              <div class="rr-rule"></div>
              ${p.why ? `<p class="rr-why">${escText(p.why)}</p>` : `<div class="rr-lines" aria-hidden="true"><i></i><i></i><i></i></div>`}
              <div class="rr-actions">
                ${p.link ? `<a href="${escAttr(p.link)}" target="_blank" rel="noopener">Open the paper <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ""}
                ${post ? `<a href="#${escAttr(post.slug)}" class="rr-read">Read my post →</a>` : ""}
              </div>
            </article>`;
          }).join("")}
        </div>
        ${many ? `<div class="rr-controls">
          <button class="rr-nav prev" type="button" aria-label="Previous paper"><i class="fa-solid fa-chevron-left"></i></button>
          <div class="rr-dots">${shelf.map((_, i) => `<button type="button" aria-label="Paper ${i + 1}" data-dot="${i}"></button>`).join("")}</div>
          <button class="rr-nav next" type="button" aria-label="Next paper"><i class="fa-solid fa-chevron-right"></i></button>
          <button class="rr-nav play" type="button"></button>
        </div>` : ""}
      </div>`;
  }
  let stopRing = () => {};
  function wireCarousel() {
    stopRing();
    const box = root.querySelector(".rr-carousel");
    if (!box) return;
    const ring = box.querySelector(".rr-ring"), cards = [...ring.children], dots = [...box.querySelectorAll("[data-dot]")];
    const n = cards.length;
    let cur = 0;
    const go = k => {
      cur = (k + n) % n;
      cards.forEach((c, i) => {
        let d = (i - cur + n) % n;
        if (d > n / 2) d -= n;                               // the short way round the ring
        c.style.setProperty("--d", d);
        c.style.setProperty("--ad", Math.abs(d));
        c.classList.toggle("front", d === 0);
        c.classList.toggle("away", Math.abs(d) > 1);
        c.setAttribute("aria-hidden", d !== 0);
        c.querySelectorAll("a").forEach(a => { a.tabIndex = d === 0 ? 0 : -1; });
      });
      dots.forEach((b, i) => b.setAttribute("aria-current", i === cur));
    };
    go(0);
    if (n < 2) return;

    const play = box.querySelector(".play");
    let paused = calm.matches, seen = true, timer = 0;
    const busy = () => box.matches(":hover") && matchMedia("(hover: hover)").matches || !!box.querySelector(":focus-visible");
    const restart = () => { clearInterval(timer); timer = setInterval(() => { if (!paused && seen && !document.hidden && !busy()) go(cur + 1); }, TURN); };
    const paint = () => {
      play.innerHTML = `<i class="fa-solid fa-${paused ? "play" : "pause"}"></i>`;
      play.setAttribute("aria-label", paused ? "Start turning the papers" : "Stop turning the papers");
    };
    const turn = k => { go(k); restart(); };                 // a full pause after every turn made by hand
    play.onclick = () => { paused = !paused; paint(); restart(); };
    box.querySelector(".prev").onclick = () => turn(cur - 1);
    box.querySelector(".next").onclick = () => turn(cur + 1);
    dots.forEach((b, i) => (b.onclick = () => turn(i)));
    let x0 = null, swiped = false;
    ring.addEventListener("pointerdown", e => { x0 = e.clientX; swiped = false; });
    ring.addEventListener("pointerup", e => {
      const dx = x0 === null ? 0 : e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) { swiped = true; turn(cur + (dx < 0 ? 1 : -1)); }
    });
    ring.addEventListener("dragstart", e => e.preventDefault());
    ring.addEventListener("click", e => {
      if (swiped) { e.preventDefault(); swiped = false; return; }
      const i = cards.indexOf(e.target.closest(".rr-paper"));
      if (i >= 0 && i !== cur) { e.preventDefault(); turn(i); }  // tap a paper at the side to bring it round
    });
    const io = new IntersectionObserver(([en]) => { seen = en.isIntersecting; });
    io.observe(box);
    paint(); restart();
    stopRing = () => { clearInterval(timer); io.disconnect(); stopRing = () => {}; };
  }

  function listView() {
    document.title = baseTitle;
    const tags = [...new Set(data.posts.flatMap(p => p.tags))].sort();
    root.innerHTML = `
      ${scroll()}
      <section class="rr-pile">
        <div class="rr-head"><h2 class="section-title"><span class="glyph">✦</span>On my desk</h2></div>
        ${carousel()}
      </section>
      <section class="rr-blog">
        <h2 class="section-title"><span class="glyph">✦</span>The blog</h2>
        ${tags.length > 1 ? `<div class="chips rr-tags" role="group" aria-label="Filter by tag"><button class="chip on" data-tag="">All</button>${tags.map(t => `<button class="chip" data-tag="${escAttr(t)}">${escText(t)}</button>`).join("")}</div>` : ""}
        ${showDrafts && missing.length ? `<p class="dim">Listed in blog.tex but not found: ${missing.map(escText).join(", ")}</p>` : ""}
        <div class="rr-posts">
          ${data.posts.length ? data.posts.map(p => {
            const paper = paperOf(p);
            const body = render(p.body);
            const words = plain(body).split(" ").length;
            const ex = p.excerpt ? inl(p.excerpt) : escText(lead(body));
            const [y, mo, d] = (p.date || "").split("-");
            return `<a class="rr-entry" href="#${escAttr(p.slug)}" data-tags="${escAttr(p.tags.join("|"))}">
              <div class="rr-date"><b>${d ? +d : ""}</b><span>${mo ? MONTHS[mo - 1].slice(0, 3) : ""}</span><small>${y || ""}</small></div>
              <div class="rr-entry-main">
                ${p.draft ? `<span class="rr-draft">draft</span>` : ""}
                <h3>${inl(p.title)}</h3>
                ${paper ? `<div class="rr-on">on <em>${inl(paper.title)}</em></div>` : ""}
                <p>${ex}</p>
                <div class="rr-meta">${Math.max(1, Math.round(words / 200))} min read${p.tags.length ? ` · ${p.tags.map(escText).join(" · ")}` : ""}<span class="rr-more">Read it →</span></div>
              </div>
            </a>`;
          }).join("") : `<div class="rr-empty"><p>The first post is still being written.</p><p class="dim">Meanwhile, the papers above are the ones keeping me up.</p></div>`}
        </div>
      </section>`;
    wireScroll();
    wireCarousel();
    root.querySelector(".rr-tags")?.addEventListener("click", e => {
      const b = e.target.closest("[data-tag]"); if (!b) return;
      root.querySelectorAll(".rr-tags .chip").forEach(x => x.classList.toggle("on", x === b));
      root.querySelectorAll(".rr-entry").forEach(en => { en.hidden = !!b.dataset.tag && !en.dataset.tags.split("|").includes(b.dataset.tag); });
    });
  }

  function postView(p) {
    const paper = paperOf(p);
    const k = data.posts.indexOf(p), newer = data.posts[k - 1], older = data.posts[k + 1];
    const body = render(p.body);
    const words = plain(body).split(" ").length;
    document.title = `${plain(inl(p.title))} · Blog · Sahana Jahagirdar`;
    root.innerHTML = `
      <article class="bl-post">
        <a class="bl-back" href="#">← all posts</a>
        <header class="bl-head">
          ${p.draft ? `<span class="rr-draft">draft</span>` : ""}
          <h1>${inl(p.title)}</h1>
          <div class="bl-meta">${pretty(p.date)} · ${Math.max(1, Math.round(words / 200))} min read${p.tags.length ? ` · ${p.tags.map(escText).join(" · ")}` : ""}</div>
        </header>
        ${paper || p.hooks.length ? `<div class="bl-top">
          ${paper ? `<div class="bl-paper">
            <div class="bl-paper-k">The paper</div>
            <div class="bl-paper-t">${inl(paper.title)}</div>
            <div class="bl-paper-a">${escText(paper.authors)}</div>
            ${paper.venue ? `<div class="bl-paper-v">${escText(paper.venue)}</div>` : ""}
            ${paper.link ? `<a href="${escAttr(paper.link)}" target="_blank" rel="noopener">Read it yourself <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ""}
          </div>` : ""}
          ${p.hooks.length ? `<div class="bl-hooks"><div class="bl-paper-k">What hooked me</div><ul>${p.hooks.map(h => `<li>${render(h).replace(/^<p>|<\/p>$/g, "")}</li>`).join("")}</ul></div>` : ""}
        </div>` : ""}
        <div class="bl-body">${body}</div>
        <nav class="bl-pager">
          ${older ? `<a href="#${escAttr(older.slug)}"><small>older</small>${inl(older.title)}</a>` : "<span></span>"}
          ${newer ? `<a href="#${escAttr(newer.slug)}" class="newer"><small>newer</small>${inl(newer.title)}</a>` : "<span></span>"}
        </nav>
      </article>`;
  }

  function route() {
    const slug = decodeURIComponent(location.hash.slice(1));
    const p = slug && data.posts.find(x => x.slug === slug);
    if (p) { stopRing(); postView(p); scrollTo({ top: root.getBoundingClientRect().top + scrollY - 90 }); }
    else {
      const wasPost = root.querySelector(".bl-post");
      listView();
      if (wasPost) scrollTo({ top: 0 });
    }
    document.querySelector(".page-head")?.toggleAttribute("hidden", !!p);
  }

  const load = path => fetch(path, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.text(); });
  // \input{posts/name} pulls in blog/posts/name.tex. A file that can't be found is skipped, so one typo can't take
  // the whole page down; thoughts.html?drafts says which.
  const missing = [];
  async function withInputs(src) {
    const INPUT = /\\(?:input|include)\s*\{\s*([\w./ -]+?)\s*\}/g;
    src = stripComments(src.replace(/\r\n?/g, "\n"));
    const names = [...new Set([...src.matchAll(INPUT)].map(m => m[1]))];
    const files = new Map(await Promise.all(names.map(async n => {
      const path = `blog/${n.replace(/\.tex$/, "")}.tex`;
      try { return [n, await load(path)]; } catch (e) { missing.push(path); console.warn("Blog:", e.message); return [n, ""]; }
    })));
    return src.replace(INPUT, (_, n) => `\n${files.get(n)}\n`);
  }

  load(SRC).then(withInputs).then(src => {
    data = parse(src);
    route();
    addEventListener("hashchange", route);
  }).catch(() => { root.innerHTML = `<p class="dim">Couldn't open the blog just now.</p>`; });
})();
