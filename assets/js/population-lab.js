/* The Population Lab: three experiments next to "Herd the Tokens", each tied to a result
   from my MPI-SWS internship on positional strategies in population control.

   1. Rulebook  - write a positional strategy (one letter per set of occupied states) and
                  watch it run itself against the adversary, for any N.
   2. Cut-off   - an exact solver decides, for N = 1..8, whether the controller can win.
   3. Swarm     - randomised setting: synchronisation time vs N with and without a cycle. */

(() => {
  const root = document.getElementById("population-lab");
  if (!root) return;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Automata reused from the main game (window.__HERD_LEVELS); fall back to local copies.
  const SPLIT = {
    title: "Split Paths", letters: ["a", "b", "c"], start: "q", target: "T", bad: null, states: ["q", "L", "R", "T"],
    delta: { q: { a: ["L", "R"], b: ["q"], c: ["q"] }, L: { a: ["L"], b: ["T"], c: ["q"] }, R: { a: ["R"], b: ["q"], c: ["T"] }, T: { a: ["T"], b: ["T"], c: ["T"] } },
  };
  const CUT = {
    title: "The Cut-off", letters: ["a", "l", "r"], start: "q", target: "T", bad: "X", states: ["q", "L", "R", "T", "X"],
    delta: { q: { a: ["L", "R"], l: ["q"], r: ["q"] }, L: { a: ["L"], l: ["T"], r: ["X"] }, R: { a: ["R"], r: ["T"], l: ["X"] }, T: { a: ["T"], l: ["T"], r: ["T"] }, X: { a: ["X"], l: ["X"], r: ["X"] } },
  };
  // A gentler gadget whose answer flips at N = 3: two safe exits, one shared trap.
  const NARROW = {
    title: "The Narrow Gate", letters: ["a", "b", "c", "d"], start: "q", target: "T", bad: "X", states: ["q", "A", "B", "C", "T", "X"],
    delta: {
      q: { a: ["A", "B", "C"], b: ["q"], c: ["q"], d: ["q"] },
      A: { a: ["A"], b: ["T"], c: ["T"], d: ["X"] },
      B: { a: ["B"], b: ["T"], c: ["X"], d: ["T"] },
      C: { a: ["C"], b: ["X"], c: ["T"], d: ["T"] },
      T: { a: ["T"], b: ["T"], c: ["T"], d: ["T"] }, X: { a: ["X"], b: ["X"], c: ["X"], d: ["X"] },
    },
  };

  root.innerHTML = `
    <div class="lab-tabs chips" role="tablist">
      <button class="chip on" data-tab="rule">1 · Write a rulebook</button>
      <button class="chip" data-tab="cut">2 · Find the cut-off</button>
      <button class="chip" data-tab="swarm">3 · The random swarm</button>
    </div>
    <section class="card lab-pane" data-pane="rule"></section>
    <section class="card lab-pane" data-pane="cut" hidden></section>
    <section class="card lab-pane" data-pane="swarm" hidden></section>`;
  root.querySelector(".lab-tabs").addEventListener("click", e => {
    const b = e.target.closest("button[data-tab]"); if (!b) return;
    root.querySelectorAll(".lab-tabs button").forEach(x => x.classList.toggle("on", x === b));
    root.querySelectorAll(".lab-pane").forEach(p => (p.hidden = p.dataset.pane !== b.dataset.tab));
  });

  // ================= 1. Rulebook (positional strategy) =================
  (() => {
    const pane = root.querySelector('[data-pane="rule"]');
    const A = SPLIT;
    let rules = {}, cfg, steps, timer, N = 6, flip = 0;
    const support = c => A.states.filter(s => c[s] > 0).join(",");
    pane.innerHTML = `
      <h3>Write a rulebook, then let it play</h3>
      <p class="lab-lede">A <strong>positional</strong> strategy can't remember the past: it looks only at <em>which states are occupied</em>
        and plays a fixed letter. Below is <em>Split Paths</em> from the game. Each time the autopilot meets a situation with no rule,
        it stops and asks you for one. Once your rulebook wins, crank up N: the same finite rulebook keeps working.</p>
      <div class="rb-grid">
        <div>
          <div class="rb-config" aria-live="polite"></div>
          <div class="rb-ask"></div>
          <div class="rb-status"></div>
          <div class="rb-controls">
            <label>N = <b class="rb-n">6</b> <input type="range" min="1" max="40" value="6" class="rb-range"></label>
            <button class="btn rb-run"><i class="fa-solid fa-play"></i>Run autopilot</button>
            <button class="btn ghost rb-clear"><i class="fa-solid fa-eraser"></i>Clear rulebook</button>
          </div>
        </div>
        <div class="rb-book"><h4>Your rulebook</h4><table><thead><tr><th>if these are occupied…</th><th>play</th></tr></thead><tbody></tbody></table></div>
      </div>`;
    const $ = s => pane.querySelector(s);

    function drawCfg() {
      const max = Math.max(1, N);
      $(".rb-config").innerHTML = A.states.map(s => `
        <div class="rb-state ${s === A.target ? "target" : ""} ${cfg[s] ? "on" : ""}">
          <span class="rb-name">${s === A.target ? "★" : s}</span>
          <span class="rb-bar"><span style="width:${(100 * cfg[s]) / max}%"></span></span>
          <span class="rb-count">${cfg[s]}</span>
        </div>`).join("") + `<div class="rb-steps">step ${steps}</div>`;
    }
    function drawBook() {
      const rows = Object.entries(rules);
      $(".rb-book tbody").innerHTML = rows.length
        ? rows.map(([k, l]) => `<tr><td>{${k.replace(A.target, "★")}}</td><td><code>${l}</code></td></tr>`).join("")
        : `<tr><td colspan="2" class="dim">empty: the autopilot will ask you</td></tr>`;
    }
    function reset() { cfg = Object.fromEntries(A.states.map(s => [s, 0])); cfg[A.start] = N; steps = 0; flip = 0; $(".rb-ask").innerHTML = ""; $(".rb-status").textContent = ""; drawCfg(); }
    function step() {
      if (cfg[A.target] === N) { $(".rb-status").innerHTML = `✦ All ${N} home in ${steps} steps, using ${Object.keys(rules).length} rules.`; return false; }
      if (steps > 200) { $(".rb-status").innerHTML = `The rulebook is going in circles. The adversary has found a loop. Try different rules.`; return false; }
      const sup = support(cfg);
      const l = rules[sup];
      if (!l) {
        $(".rb-ask").innerHTML = `<p>No rule for <b>{${sup.replace(A.target, "★")}}</b>. Which letter?</p>` +
          A.letters.map(x => `<button class="ag-key rb-pick" data-l="${x}">${x}</button>`).join("");
        return false;
      }
      const next = Object.fromEntries(A.states.map(s => [s, 0]));
      for (const s of A.states) {
        const succ = A.delta[s][l];
        for (let k = 0; k < cfg[s]; k++) next[succ.length === 1 ? succ[0] : succ[flip++ % succ.length]]++; // adversary splits
      }
      cfg = next; steps++; drawCfg(); return true;
    }
    function run() {
      clearInterval(timer);
      $(".rb-ask").innerHTML = "";
      timer = setInterval(() => { if (!step()) clearInterval(timer); }, reduced ? 0 : 450);
    }
    pane.addEventListener("click", e => {
      const p = e.target.closest(".rb-pick");
      if (p) { rules[support(cfg)] = p.dataset.l; drawBook(); run(); return; }
      if (e.target.closest(".rb-run")) { clearInterval(timer); reset(); run(); }
      if (e.target.closest(".rb-clear")) { clearInterval(timer); rules = {}; drawBook(); reset(); }
    });
    $(".rb-range").addEventListener("input", e => { N = +e.target.value; $(".rb-n").textContent = N; clearInterval(timer); reset(); });
    reset(); drawBook();
  })();

  // ================= 2. Cut-off (exact solver) =================
  // Configurations are count vectors. The controller picks a letter; the adversary
  // distributes every state's tokens among that state's successors in any way.
  function solve(A, N) {
    const S = A.states, idx = Object.fromEntries(S.map((s, i) => [s, i]));
    const key = c => c.join(",");
    const comps = (k, m) => { // all ways to put k tokens into m bins
      if (m === 1) return [[k]];
      const out = [];
      for (let i = 0; i <= k; i++) for (const r of comps(k - i, m - 1)) out.push([i, ...r]);
      return out;
    };
    const succs = (c, l) => {
      let acc = [new Array(S.length).fill(0)];
      S.forEach((s, i) => {
        if (!c[i]) return;
        const tg = A.delta[s][l].map(t => idx[t]);
        const next = [];
        for (const base of acc) for (const split of comps(c[i], tg.length)) {
          const v = base.slice(); split.forEach((n, j) => (v[tg[j]] += n)); next.push(v);
        }
        acc = next;
      });
      return [...new Map(acc.map(v => [key(v), v])).values()];
    };
    const start = new Array(S.length).fill(0); start[idx[A.start]] = N;
    const all = new Map([[key(start), start]]), q = [start], edges = new Map();
    while (q.length) {
      const c = q.pop(), byL = {};
      for (const l of A.letters) {
        byL[l] = succs(c, l).map(v => { const k = key(v); if (!all.has(k)) { all.set(k, v); q.push(v); } return k; });
      }
      edges.set(key(c), byL);
    }
    const t = idx[A.target], b = A.bad ? idx[A.bad] : -1;
    const win = new Set([...all].filter(([, v]) => v[t] === N).map(([k]) => k));
    let changed = true;
    while (changed) {
      changed = false;
      for (const [k, v] of all) {
        if (win.has(k) || (b >= 0 && v[b] > 0)) continue;
        if (A.letters.some(l => edges.get(k)[l].every(s => win.has(s)))) { win.add(k); changed = true; }
      }
    }
    return { win: win.has(key(start)), configs: all.size };
  }

  (() => {
    const pane = root.querySelector('[data-pane="cut"]');
    const games = [CUT, NARROW, SPLIT];
    pane.innerHTML = `
      <h3>Find the cut-off</h3>
      <p class="lab-lede">Whether the controller can win can depend on how many tokens there are. Beyond some
        <strong>cut-off</strong> the answer stops changing. In general that cut-off can be doubly exponential;
        for <strong>positional</strong> strategies I showed it is at most single-exponential.
        Pick a game and summon tokens: an exact solver checks every way the adversary could split them.</p>
      <div class="chips cut-games">${games.map((g, i) => `<button class="chip ${i ? "" : "on"}" data-g="${i}">${g.title}</button>`).join("")}</div>
      <div class="cut-row" aria-live="polite"></div>
      <div class="cut-note"></div>
      <button class="btn cut-more"><i class="fa-solid fa-ghost"></i>Summon more tokens</button>`;
    let g = 0, upto = 0;
    const row = pane.querySelector(".cut-row");
    function reset() { upto = 0; row.innerHTML = ""; pane.querySelector(".cut-note").textContent = ""; more(); }
    function more() {
      if (upto >= 8) return;
      upto++;
      const r = solve(games[g], upto);
      row.insertAdjacentHTML("beforeend", `<div class="cut-cell ${r.win ? "win" : "lose"}" title="${r.configs} configurations checked"><b>N=${upto}</b><span>${r.win ? "win" : "lose"}</span></div>`);
      const cells = [...row.children].map(c => c.classList.contains("win"));
      const flipAt = cells.findIndex((w, i) => i && w !== cells[i - 1]);
      pane.querySelector(".cut-note").innerHTML = flipAt > 0
        ? `The answer flips at <b>N = ${flipAt + 1}</b>, so here the cut-off is ${flipAt}.`
        : upto > 1 ? `No flip yet. ${cells[0] ? "Winnable" : "Lost"} for every N so far.` : "";
      pane.querySelector(".cut-more").disabled = upto >= 8;
    }
    pane.querySelector(".cut-games").addEventListener("click", e => {
      const b = e.target.closest("button[data-g]"); if (!b) return;
      g = +b.dataset.g; pane.querySelectorAll(".cut-games button").forEach(x => x.classList.toggle("on", x === b)); reset();
    });
    pane.querySelector(".cut-more").addEventListener("click", more);
    reset(); more(); more();
  })();

  // ================= 3. Swarm (randomised setting) =================
  (() => {
    const pane = root.querySelector('[data-pane="swarm"]');
    pane.innerHTML = `
      <h3>The random swarm</h3>
      <p class="lab-lede">Now nature, not an adversary, resolves the choices: each token flips a fair coin.
        In the <strong>cyclic</strong> automaton a token at <i>q</i> either reaches ★ or loops back to <i>q</i>.
        In the <strong>acyclic</strong> one it passes through a middle state and always arrives in two steps.
        How long until the <em>whole swarm</em> has arrived? I showed a reachable cycle forces Ω(log N), while
        an acyclic graph gives constant time.</p>
      <div class="swarm-legend"><span class="sw cyc"></span>cyclic: q →{q, ★} <span class="sw acy"></span>acyclic: q →{m₁, m₂} → ★</div>
      <svg class="swarm-chart" viewBox="0 0 520 240" role="img" aria-label="Average synchronisation time against number of tokens"></svg>
      <button class="btn swarm-run"><i class="fa-solid fa-dice"></i>Release the swarm</button>`;
    const svg = pane.querySelector("svg");
    const Ns = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
    const W = 520, H = 240, L = 44, R = 16, T = 16, B = 34;
    const x = i => L + (i * (W - L - R)) / (Ns.length - 1);
    const y = v => H - B - (v / 14) * (H - B - T);
    function axes() {
      let s = `<line class="ax" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/><line class="ax" x1="${L}" y1="${T}" x2="${L}" y2="${H - B}"/>`;
      Ns.forEach((n, i) => { if (i % 2 === 0) s += `<text x="${x(i)}" y="${H - 14}" text-anchor="middle">${n}</text>`; });
      [0, 4, 8, 12].forEach(v => (s += `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text><line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`));
      s += `<text x="${(L + W - R) / 2}" y="${H - 1}" text-anchor="middle" class="lbl">tokens N (log scale)</text>`;
      s += `<text x="12" y="${(T + H - B) / 2}" text-anchor="middle" class="lbl" transform="rotate(-90 12 ${(T + H - B) / 2})">steps to sync</text>`;
      svg.innerHTML = s;
    }
    const simCyc = n => { let left = n, t = 0; while (left) { t++; let k = 0; for (let i = 0; i < left; i++) if (Math.random() < 0.5) k++; left -= k; } return t; };
    const avg = (f, n, trials = 300) => { let s = 0; for (let i = 0; i < trials; i++) s += f(n); return s / trials; };
    function run() {
      axes();
      const cyc = [], acy = [];
      let i = 0;
      const tick = () => {
        cyc.push(avg(simCyc, Ns[i])); acy.push(2);
        const path = arr => arr.map((v, j) => `${j ? "L" : "M"}${x(j).toFixed(1)},${y(v).toFixed(1)}`).join("");
        svg.querySelectorAll(".series").forEach(e => e.remove());
        svg.insertAdjacentHTML("beforeend", `<g class="series"><path class="cyc" d="${path(cyc)}"/><path class="acy" d="${path(acy)}"/>
          ${cyc.map((v, j) => `<circle class="cyc" cx="${x(j)}" cy="${y(v)}" r="3.5"><title>N=${Ns[j]}: ${v.toFixed(2)} steps</title></circle>`).join("")}
          ${acy.map((v, j) => `<circle class="acy" cx="${x(j)}" cy="${y(v)}" r="3.5"><title>N=${Ns[j]}: 2 steps</title></circle>`).join("")}</g>`);
        if (++i < Ns.length) setTimeout(tick, reduced ? 0 : 160);
      };
      tick();
    }
    pane.querySelector(".swarm-run").addEventListener("click", run);
    axes();
  })();
})();
