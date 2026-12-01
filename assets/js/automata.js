/* Herd the Tokens — a small game about synchronising automata and population control.
   Mounts into <div id="automata-game"></div>. No dependencies. */

(() => {
  const SVGNS = "http://www.w3.org/2000/svg";
  const R = 26; // state radius

  // ---------- levels ----------
  // delta[state][letter] = list of successors (one = deterministic, several = adversary/random picks)
  const LEVELS = [
    {
      title: "Three Candles", mode: "sync", letters: ["a", "b"],
      blurb: "One token sits on every state. Type a word so that all tokens end up on the <strong>same</strong> state.",
      note: "A word that sends every state to one state is a <em>synchronising</em> (or reset) word. Finding the shortest one is NP-hard in general.",
      states: { A: [140, 260], B: [300, 90], C: [460, 260] },
      delta: { A: { a: ["B"], b: ["A"] }, B: { a: ["B"], b: ["C"] }, C: { a: ["A"], b: ["C"] } },
    },
    {
      title: "Černý's Clock", mode: "sync", letters: ["a", "b"],
      blurb: "<strong>a</strong> rotates every token one step clockwise. <strong>b</strong> only moves the token on state 2. Merge them all.",
      note: "This is the Černý automaton on 3 states. Its shortest reset word has length (n−1)² = 4, and the Černý conjecture says no n-state automaton needs longer.",
      states: { 0: [300, 80], 1: [470, 270], 2: [130, 270] },
      delta: { 0: { a: ["1"], b: ["0"] }, 1: { a: ["2"], b: ["1"] }, 2: { a: ["0"], b: ["0"] } },
    },
    {
      title: "The Long Night", mode: "sync", letters: ["a", "b"],
      blurb: "Same rules, four states. Par is long: think about it as merging one pair at a time.",
      note: "Černý automaton on 4 states, with a shortest reset word of length 9. The conjecture has been open since the 1960s; the best known upper bound is cubic.",
      states: { 0: [170, 90], 1: [430, 90], 2: [430, 280], 3: [170, 280] },
      delta: { 0: { a: ["1"], b: ["0"] }, 1: { a: ["2"], b: ["1"] }, 2: { a: ["3"], b: ["2"] }, 3: { a: ["0"], b: ["0"] } },
    },
    {
      title: "Split Paths", mode: "pop", letters: ["a", "b", "c"], start: "q", N: 6,
      blurb: "All tokens start on <strong>q</strong>. Letter <strong>a</strong> scatters them; the opponent decides who goes where. Bring <strong>every</strong> token to the glowing target ★.",
      note: "This is a <em>population control</em> game: you pick one letter for the whole population, and an adversary resolves the nondeterminism for each token. Watch how many rounds you need as N grows: roughly log N against a splitting adversary.",
      states: { q: [110, 185], L: [300, 80], R: [300, 290], T: [490, 185, "target"] },
      delta: {
        q: { a: ["L", "R"], b: ["q"], c: ["q"] },
        L: { a: ["L"], b: ["T"], c: ["q"] },
        R: { a: ["R"], b: ["q"], c: ["T"] },
        T: { a: ["T"], b: ["T"], c: ["T"] },
      },
    },
    {
      title: "The Cut-off", mode: "pop", letters: ["a", "l", "r"], start: "q", N: 1,
      blurb: "Reach ★ without any token falling into the abyss ✕. Win with N = 1, then try N = 2. Can you?",
      note: "With one token you always win. With two, the adversary sends them different ways and you can't save both. Whether a population game is winnable can depend on N, and the <em>cut-off</em> is the N beyond which the answer stops changing. My MPI-SWS work bounds this cut-off for positional strategies.",
      states: { q: [100, 185], L: [280, 80], R: [280, 290], T: [480, 80, "target"], X: [480, 290, "bad"] },
      delta: {
        q: { a: ["L", "R"], l: ["q"], r: ["q"] },
        L: { a: ["L"], l: ["T"], r: ["X"] },
        R: { a: ["R"], r: ["T"], l: ["X"] },
        T: { a: ["T"], l: ["T"], r: ["T"] },
        X: { a: ["X"], l: ["X"], r: ["X"] },
      },
    },
  ];

  // ---------- helpers ----------
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const kind = (lvl, s) => lvl.states[s][2] || null;

  // Shortest synchronising word by BFS over subsets (fine for tiny automata).
  function shortestReset(lvl) {
    const all = Object.keys(lvl.states).sort();
    const key = set => [...set].sort().join(",");
    const seen = new Map([[key(all), ""]]);
    let frontier = [all];
    while (frontier.length) {
      const next = [];
      for (const set of frontier) {
        const w = seen.get(key(set));
        if (set.length === 1) return w.length;
        for (const l of lvl.letters) {
          const img = [...new Set(set.map(s => lvl.delta[s][l][0]))];
          const k = key(img);
          if (!seen.has(k)) { seen.set(k, w + l); next.push(img); }
        }
      }
      frontier = next;
    }
    return null;
  }

  // Distance to target assuming the adversary is hostile only via traps (used for its greedy choices).
  function distances(lvl) {
    const d = {};
    const states = Object.keys(lvl.states);
    states.forEach(s => (d[s] = kind(lvl, s) === "target" ? 0 : Infinity));
    let changed = true;
    while (changed) {
      changed = false;
      for (const s of states) {
        if (kind(lvl, s) === "bad") continue;
        for (const l of lvl.letters) {
          const succ = lvl.delta[s][l];
          const worst = Math.max(...succ.map(t => d[t]));
          if (worst + 1 < d[s]) { d[s] = worst + 1; changed = true; }
        }
        // fall back to optimistic distance so splits still look "far"
        for (const l of lvl.letters) for (const t of lvl.delta[s][l])
          if (d[t] + 1 < d[s] && d[s] === Infinity) { d[s] = d[t] + 2; changed = true; }
      }
    }
    return d;
  }

  const store = {
    get() { try { return JSON.parse(localStorage.getItem("herd-tokens") || "{}"); } catch { return {}; } },
    set(v) { try { localStorage.setItem("herd-tokens", JSON.stringify(v)); } catch {} },
  };

  // ---------- game ----------
  function mount(root) {
    root.innerHTML = `
      <div class="ag">
        <div class="ag-levels" role="tablist" aria-label="Levels"></div>
        <div class="ag-board card">
          <div class="ag-top">
            <div><div class="ag-title"></div><div class="ag-blurb"></div></div>
            <div class="ag-stats"><div><span>steps</span><b class="ag-steps">0</b></div><div><span class="ag-parlabel">par</span><b class="ag-par">–</b></div></div>
          </div>
          <svg class="ag-svg" viewBox="0 0 600 370" role="img" aria-label="Automaton"></svg>
          <div class="ag-word" aria-live="polite"></div>
          <div class="ag-status" aria-live="polite"></div>
          <div class="ag-controls">
            <div class="ag-letters"></div>
            <div class="ag-tools">
              <button class="btn ghost ag-undo" title="Undo (Backspace)"><i class="fa-solid fa-rotate-left"></i>Undo</button>
              <button class="btn ghost ag-reset" title="Restart (R)"><i class="fa-solid fa-arrows-rotate"></i>Restart</button>
            </div>
          </div>
          <div class="ag-popctl">
            <label>Tokens N = <b class="ag-nval"></b><input type="range" min="1" max="12" class="ag-n"></label>
            <div class="chips ag-modes">
              <button class="chip on" data-m="adv">Adversarial</button>
              <button class="chip" data-m="rand">Randomised</button>
            </div>
          </div>
          <details class="ag-note"><summary>What does this have to do with research?</summary><p></p></details>
        </div>
      </div>`;

    const $ = s => root.querySelector(s);
    const svg = $(".ag-svg");
    let L, idx = 0, tokens = [], history = [], word = "", over = false, N = 1, mode = "adv", dist = {}, par = null;
    const progress = store.get();

    function renderLevelTabs() {
      const box = $(".ag-levels");
      box.innerHTML = "";
      LEVELS.forEach((lv, i) => {
        const b = document.createElement("button");
        b.className = "chip" + (i === idx ? " on" : "");
        b.innerHTML = `${i + 1}. ${lv.title}${progress[i] ? " ✦" : ""}`;
        b.onclick = () => load(i);
        box.appendChild(b);
      });
    }

    function load(i) {
      idx = i; L = LEVELS[i];
      if (L.mode === "pop") { N = L.N; $(".ag-n").value = N; }
      dist = L.mode === "pop" ? distances(L) : {};
      par = L.mode === "sync" ? shortestReset(L) : null;
      $(".ag-title").textContent = `Level ${i + 1} · ${L.title}`;
      $(".ag-blurb").innerHTML = L.blurb;
      $(".ag-note p").innerHTML = L.note;
      $(".ag-popctl").style.display = L.mode === "pop" ? "" : "none";
      $(".ag-parlabel").textContent = L.mode === "pop" ? "best" : "par";
      const letters = $(".ag-letters");
      letters.innerHTML = "";
      L.letters.forEach(l => {
        const b = document.createElement("button");
        b.className = "ag-key"; b.textContent = l; b.title = `Play letter ${l} (key ${l.toUpperCase()})`;
        b.onclick = () => play(l);
        letters.appendChild(b);
      });
      drawGraph();
      restart();
      renderLevelTabs();
    }

    function restart() {
      tokens = L.mode === "sync" ? Object.keys(L.states) : Array(N).fill(L.start);
      history = []; word = ""; over = false;
      $(".ag-nval").textContent = N;
      status("");
      update(true);
    }

    // --- drawing ---
    let tokenEls = [];
    function drawGraph() {
      svg.innerHTML = "";
      const defs = el("defs", {}, svg);
      const mk = el("marker", { id: "ag-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, defs);
      el("path", { d: "M0,0 L10,5 L0,10 z", fill: "#922235" }, mk);
      const glow = el("filter", { id: "ag-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
      el("feGaussianBlur", { stdDeviation: 3, result: "b" }, glow);
      const m = el("feMerge", {}, glow); el("feMergeNode", { in: "b" }, m); el("feMergeNode", { in: "SourceGraphic" }, m);

      const pos = L.states;
      const cx = Object.values(pos).reduce((a, p) => a + p[0], 0) / Object.keys(pos).length;
      const cy = Object.values(pos).reduce((a, p) => a + p[1], 0) / Object.keys(pos).length;

      // collect edges with grouped letters
      const edges = new Map();
      for (const s in L.delta) for (const l of L.letters) for (const t of L.delta[s][l]) {
        const k = s + "→" + t;
        if (!edges.has(k)) edges.set(k, { s, t, letters: [] });
        edges.get(k).letters.push(l);
      }
      const gEdges = el("g", { class: "ag-edges" }, svg);
      for (const e of edges.values()) {
        const [x1, y1] = pos[e.s], [x2, y2] = pos[e.t];
        let d, lx, ly;
        if (e.s === e.t) {
          let ang = Math.atan2(y1 - cy, x1 - cx);
          if (!isFinite(ang) || (x1 === cx && y1 === cy)) ang = -Math.PI / 2;
          const a1 = ang - 0.45, a2 = ang + 0.45, far = 72;
          const p1 = [x1 + R * Math.cos(a1), y1 + R * Math.sin(a1)];
          const p2 = [x1 + R * Math.cos(a2), y1 + R * Math.sin(a2)];
          const c1 = [x1 + far * Math.cos(a1 - 0.35), y1 + far * Math.sin(a1 - 0.35)];
          const c2 = [x1 + far * Math.cos(a2 + 0.35), y1 + far * Math.sin(a2 + 0.35)];
          d = `M${p1} C${c1} ${c2} ${p2}`;
          lx = x1 + (far - 6) * Math.cos(ang); ly = y1 + (far - 6) * Math.sin(ang);
        } else {
          const bend = edges.has(e.t + "→" + e.s) ? 34 : 0;
          const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
          const nx = -dy / len, ny = dx / len;
          const mx = (x1 + x2) / 2 + nx * bend, my = (y1 + y2) / 2 + ny * bend;
          const a = Math.atan2(my - y1, mx - x1), b = Math.atan2(my - y2, mx - x2);
          const p1 = [x1 + R * Math.cos(a), y1 + R * Math.sin(a)];
          const p2 = [x2 + (R + 2) * Math.cos(b), y2 + (R + 2) * Math.sin(b)];
          d = `M${p1} Q${mx},${my} ${p2}`;
          lx = (x1 + x2) / 2 + nx * (bend * 0.5 + 13); ly = (y1 + y2) / 2 + ny * (bend * 0.5 + 13);
        }
        const g = el("g", { class: "ag-edge", "data-s": e.s, "data-l": e.letters.join(" ") }, gEdges);
        el("path", { d, fill: "none", "marker-end": "url(#ag-arrow)" }, g);
        const tx = el("text", { x: lx, y: ly + 4, "text-anchor": "middle" }, g);
        tx.textContent = e.letters.join(",");
      }

      const gStates = el("g", {}, svg);
      for (const s in pos) {
        const [x, y, k] = pos[s];
        const g = el("g", { class: "ag-state " + (k || "") }, gStates);
        el("circle", { cx: x, cy: y, r: R }, g);
        if (k === "target") el("circle", { cx: x, cy: y, r: R - 5, class: "inner" }, g);
        const t = el("text", { x, y: y + 6, "text-anchor": "middle" }, g);
        t.textContent = k === "target" ? "★" : k === "bad" ? "✕" : s;
      }

      const gTok = el("g", { class: "ag-tokens" }, svg);
      const maxTok = Math.max(Object.keys(pos).length, 12);
      tokenEls = Array.from({ length: maxTok }, (_, i) => {
        const c = el("circle", { r: 6.5, class: "ag-token", filter: "url(#ag-glow)" }, gTok);
        c.style.setProperty("--h", (i * 37) % 60 - 20);
        return c;
      });
    }

    function placeTokens(instant) {
      const groups = {};
      tokens.forEach((s, i) => (groups[s] = groups[s] || []).push(i));
      tokenEls.forEach(c => (c.style.display = "none"));
      for (const s in groups) {
        const [x, y] = L.states[s];
        const ids = groups[s], n = ids.length;
        ids.forEach((tid, j) => {
          const c = tokenEls[tid];
          const ang = (j / n) * Math.PI * 2 + Math.PI / 2; // first token sits below the label
          const rr = 16;
          c.style.display = "";
          c.style.transition = instant ? "none" : "";
          c.style.transform = `translate(${x + rr * Math.cos(ang)}px, ${y + rr * Math.sin(ang)}px)`;
        });
      }
    }

    function update(instant) {
      placeTokens(instant);
      $(".ag-steps").textContent = word.length;
      const best = progress[idx];
      $(".ag-par").textContent = L.mode === "sync" ? par : best ? best : "–";
      $(".ag-word").innerHTML = word ? `word: <code>${word}</code>` : `<span class="dim">press a letter to begin</span>`;
      root.querySelectorAll(".ag-key").forEach(b => (b.disabled = over));
    }

    function status(msg, cls = "") {
      const s = $(".ag-status");
      s.className = "ag-status " + cls;
      s.innerHTML = msg;
    }

    let flipper = 0;
    function play(l) {
      if (over) return;
      history.push(tokens.slice());
      // flash the edges being used
      const live = new Set(tokens);
      root.querySelectorAll(".ag-edge").forEach(g => {
        const hot = live.has(g.dataset.s) && g.dataset.l.split(" ").includes(l);
        g.classList.toggle("hot", hot);
      });
      setTimeout(() => root.querySelectorAll(".ag-edge.hot").forEach(g => g.classList.remove("hot")), 500);

      tokens = tokens.map(s => {
        const succ = L.delta[s][l];
        if (succ.length === 1) return succ[0];
        if (mode === "rand") return succ[Math.floor(Math.random() * succ.length)];
        // adversary: go as far from the target as possible, splitting ties
        const worst = Math.max(...succ.map(t => dist[t]));
        const ties = succ.filter(t => dist[t] === worst);
        return ties[flipper++ % ties.length];
      });
      word += l;
      update(false);
      check();
    }

    function check() {
      const done = (msg, cls) => { over = true; status(msg, cls); update(false); };
      if (L.mode === "sync") {
        if (new Set(tokens).size === 1) {
          const k = word.length;
          const verdict = k === par ? "Optimal: that's a shortest reset word." : `Par is ${par}. Can you find a shorter word?`;
          record(k);
          done(`✦ Synchronised in ${k} step${k > 1 ? "s" : ""}. ${verdict}`, "win");
        }
      } else {
        if (tokens.some(s => kind(L, s) === "bad")) return done("✕ A token fell into the abyss. The adversary wins this round. Try a different N or strategy.", "lose");
        if (tokens.every(s => kind(L, s) === "target")) {
          record(word.length);
          done(`✦ ${N > 1 ? `All ${N} tokens are` : "Your token is"} home in ${word.length} steps.`, "win");
        }
      }
    }

    function record(k) {
      if (!progress[idx] || k < progress[idx]) progress[idx] = k;
      store.set(progress);
      renderLevelTabs();
    }

    // --- wiring ---
    $(".ag-undo").onclick = () => {
      if (!history.length) return;
      tokens = history.pop(); word = word.slice(0, -1); over = false; status(""); update(false);
    };
    $(".ag-reset").onclick = restart;
    $(".ag-n").oninput = e => { N = +e.target.value; restart(); };
    $(".ag-modes").onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      mode = b.dataset.m;
      root.querySelectorAll(".ag-modes button").forEach(x => x.classList.toggle("on", x === b));
      restart();
    };
    document.addEventListener("keydown", e => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest("input, textarea, select")) return;
      const k = e.key.toLowerCase();
      if (L.letters.includes(k)) { e.preventDefault(); play(k); }
      else if (e.key === "Backspace") { e.preventDefault(); $(".ag-undo").click(); }
      else if (k === "r") restart();
    });

    load(0);
  }

  const root = document.getElementById("automata-game");
  if (root) mount(root);
  window.__HERD_LEVELS = LEVELS; // for debugging
})();
