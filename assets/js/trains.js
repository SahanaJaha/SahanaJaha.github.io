/* Last Train Home: a reachability game on a temporal graph (my Liverpool internship).

   Tracks exist only at certain times (the timetable). A train leaving u at time t on a track
   open at t arrives at v at time t+1. At YOUR stations (circles) you pick an open track or wait.
   At the SIGNALMAN's stations (diamonds) he must send the train down an open track if there is
   one, and he picks which; otherwise it waits. Reach ★ by the deadline.

   "Reveal" computes the winning region backwards from the deadline, layer by layer:
   W[H] = {★}; a station is winning at t if (yours) some move/wait lands in W[t+1], or
   (signalman's) every forced move lands in W[t+1]. */

(() => {
  const root = document.getElementById("trains-game");
  if (!root) return;
  const SVGNS = "http://www.w3.org/2000/svg";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const R = 24;

  const LEVELS = [
    {
      title: "Missed Connections", H: 6, start: "S",
      blurb: "Every station is yours. Tracks only run at the times shown. Waiting is allowed. Get home by the deadline.",
      note: "A temporal graph is a graph whose edges come and go over time. Even with no opponent, the order and timing of moves matters: the obvious first train can strand you.",
      stations: { S: [80, 190, "me"], A: [240, 80, "me"], B: [240, 300, "me"], C: [400, 190, "me"], H: [540, 190, "home"] },
      tracks: [["S", "A", [0]], ["A", "C", [5]], ["S", "B", [2]], ["B", "C", [3]], ["C", "H", [4]]],
    },
    {
      title: "The Signalman", H: 5, start: "S",
      blurb: "The diamond junction J belongs to the signalman. He will send your train the wrong way whenever he can. Can timing beat him?",
      note: "Now it's a two-player game. At J the signalman must use an open track but chooses which. Arrive when the only open track goes home and he has no choice.",
      stations: { S: [80, 190, "me"], J: [300, 120, "sig"], D: [300, 300, "me"], H: [520, 190, "home"] },
      tracks: [["S", "J", [0, 2]], ["J", "H", [1, 3]], ["J", "D", [1]], ["D", "S", [2, 3]]],
    },
    {
      title: "The Night Network", H: 8, start: "S",
      blurb: "Two signalmen, eight hours, one way home. Plan your route, then reveal the winning region to see the whole game at once.",
      note: "The reveal fills in, from the deadline backwards, every (station, time) from which you can still force a win. My algorithm for a special case of temporal reachability works by this kind of back-propagation, exploiting the structure of winning regions to stay in the polynomial hierarchy.",
      stations: { S: [70, 200, "me"], P: [200, 80, "sig"], Q: [200, 320, "me"], M: [340, 200, "me"], D: [340, 50, "me"], N: [470, 90, "sig"], O: [470, 320, "me"], H: [580, 200, "home"] },
      tracks: [
        ["S", "P", [0, 1]], ["S", "Q", [0, 3]], ["P", "M", [1, 2]], ["P", "D", [1, 2]], ["Q", "M", [2, 4]], ["M", "N", [3, 5]],
        ["M", "O", [5]], ["N", "H", [4, 6]], ["N", "D", [4]], ["O", "H", [7]], ["Q", "O", [1]], ["D", "S", [3]],
      ],
    },
  ];

  root.innerHTML = `
    <div class="chips tg-levels"></div>
    <div class="card tg-board">
      <div class="ag-top">
        <div><div class="ag-title tg-title"></div><div class="ag-blurb tg-blurb"></div></div>
        <div class="ag-stats"><div><span>time</span><b class="tg-t">0</b></div><div><span>deadline</span><b class="tg-h">0</b></div></div>
      </div>
      <svg class="tg-svg" viewBox="0 0 620 390" role="img" aria-label="Temporal graph"></svg>
      <div class="tg-legend"><span><i class="lg me"></i>your station</span><span><i class="lg sig"></i>signalman</span><span><i class="lg open"></i>track open now</span><span><i class="lg win"></i>winning (after reveal)</span></div>
      <div class="ag-status tg-status" aria-live="polite"></div>
      <div class="ag-controls">
        <div class="ag-tools">
          <button class="btn tg-wait"><i class="fa-solid fa-hourglass-half"></i>Wait one hour</button>
          <button class="btn ghost tg-reset"><i class="fa-solid fa-arrows-rotate"></i>Restart</button>
        </div>
        <button class="btn ghost tg-reveal"><i class="fa-solid fa-wand-magic-sparkles"></i>Reveal the winning region</button>
      </div>
      <div class="tg-grid" hidden></div>
      <details class="ag-note"><summary>What does this have to do with research?</summary><p class="tg-note"></p></details>
    </div>`;
  const $ = s => root.querySelector(s);
  const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };

  let L, idx = 0, t, at, over, W, revealed, gEdges, train;

  function winning(lv) {
    const st = Object.keys(lv.stations), win = [];
    win[lv.H] = new Set(st.filter(s => lv.stations[s][2] === "home"));
    for (let tt = lv.H - 1; tt >= 0; tt--) {
      const nx = win[tt + 1], cur = new Set();
      for (const s of st) {
        const kind = lv.stations[s][2];
        if (kind === "home") { cur.add(s); continue; }
        const open = lv.tracks.filter(([u, , ts]) => u === s && ts.includes(tt)).map(([, v]) => v);
        if (kind === "me" ? nx.has(s) || open.some(v => nx.has(v)) : open.length ? open.every(v => nx.has(v)) : nx.has(s)) cur.add(s);
      }
      win[tt] = cur;
    }
    return win;
  }

  function tabs() {
    const box = $(".tg-levels"); box.innerHTML = "";
    LEVELS.forEach((lv, i) => {
      const b = document.createElement("button");
      b.className = "chip" + (i === idx ? " on" : ""); b.textContent = `${i + 1}. ${lv.title}`;
      b.onclick = () => load(i); box.appendChild(b);
    });
  }

  function draw() {
    const svg = $(".tg-svg"); svg.innerHTML = "";
    const defs = el("defs", {}, svg);
    const mk = el("marker", { id: "tg-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10 z", fill: "currentColor" }, mk);
    const pos = L.stations;
    const pairCount = {};
    gEdges = el("g", {}, svg);
    L.tracks.forEach(([u, v, ts], i) => {
      const [x1, y1] = pos[u], [x2, y2] = pos[v];
      const rev = L.tracks.some(([a, b]) => a === v && b === u);
      const bend = rev ? 30 : 0;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      const mx = (x1 + x2) / 2 + nx * bend, my = (y1 + y2) / 2 + ny * bend;
      const a = Math.atan2(my - y1, mx - x1), b = Math.atan2(my - y2, mx - x2);
      const g = el("g", { class: "tg-track", "data-i": i }, gEdges);
      el("path", { d: `M${x1 + R * Math.cos(a)},${y1 + R * Math.sin(a)} Q${mx},${my} ${x2 + (R + 3) * Math.cos(b)},${y2 + (R + 3) * Math.sin(b)}`, "marker-end": "url(#tg-arrow)" }, g);
      el("path", { class: "hit", d: `M${x1},${y1} Q${mx},${my} ${x2},${y2}` }, g);
      const lx = (x1 + x2) / 2 + nx * (bend * 0.5 + 15), ly = (y1 + y2) / 2 + ny * (bend * 0.5 + 15);
      const tx = el("text", { x: lx, y: ly + 4, "text-anchor": "middle" }, g);
      tx.textContent = "⏱ " + ts.join(",");
    });
    const gs = el("g", {}, svg);
    for (const s in pos) {
      const [x, y, kind] = pos[s];
      const g = el("g", { class: `tg-st ${kind}`, "data-s": s }, gs);
      if (kind === "sig") el("rect", { x: x - R * 0.85, y: y - R * 0.85, width: R * 1.7, height: R * 1.7, transform: `rotate(45 ${x} ${y})`, rx: 4 }, g);
      else el("circle", { cx: x, cy: y, r: R }, g);
      const tx = el("text", { x, y: y + 6, "text-anchor": "middle" }, g);
      tx.textContent = kind === "home" ? "★" : s;
    }
    train = el("circle", { r: 9, class: "tg-train" }, svg);
  }

  function update(instant) {
    $(".tg-t").textContent = t; $(".tg-h").textContent = L.H;
    const [x, y] = L.stations[at];
    train.style.transition = instant || reduced ? "none" : "";
    train.style.transform = `translate(${x + 14}px, ${y - 18}px)`;
    root.querySelectorAll(".tg-track").forEach(g => {
      const [u, , ts] = L.tracks[+g.dataset.i];
      g.classList.toggle("open", ts.includes(t));
      g.classList.toggle("mine", !over && u === at && ts.includes(t) && L.stations[at][2] === "me");
    });
    root.querySelectorAll(".tg-st").forEach(g => {
      g.classList.toggle("here", g.dataset.s === at);
      g.classList.toggle("win", revealed && t <= L.H && W[Math.min(t, L.H)].has(g.dataset.s));
    });
    $(".tg-wait").disabled = over || L.stations[at][2] !== "me";
    if (revealed) drawGrid();
  }

  function status(m, cls = "") { const s = $(".tg-status"); s.className = "ag-status tg-status " + cls; s.innerHTML = m; }

  function load(i) {
    idx = i; L = LEVELS[i]; W = winning(L);
    $(".tg-title").textContent = `Level ${i + 1} · ${L.title}`;
    $(".tg-blurb").textContent = L.blurb; $(".tg-note").textContent = L.note;
    revealed = false; $(".tg-grid").hidden = true; $(".tg-reveal").disabled = false;
    tabs(); draw(); restart();
  }

  function restart() {
    t = 0; at = L.start; over = false;
    status(W[0].has(at) ? "You can make it home. Click a glowing track from your station, or wait." : "Hmm, this one may not be winnable…");
    update(true); autoSignal();
  }

  function move(to) {
    at = to ?? at; t++;
    if (L.stations[at][2] === "home") { over = true; status(`✦ Home at hour ${t}, ${L.H - t} to spare.`, "win"); return update(); }
    if (t >= L.H) { over = true; status("The last train has gone. Stranded until morning. Try again, or reveal the winning region.", "lose"); return update(); }
    update(); autoSignal();
  }

  // The signalman moves as soon as the train sits at his junction.
  function autoSignal() {
    if (over || L.stations[at][2] !== "sig") return;
    const open = L.tracks.filter(([u, , ts]) => u === at && ts.includes(t)).map(([, v]) => v);
    setTimeout(() => {
      if (!open.length) { status("The signalman has no open track, so the train waits at his junction."); return move(null); }
      const bad = open.filter(v => !W[t + 1].has(v));
      const to = (bad.length ? bad : open)[Math.floor(Math.random() * (bad.length ? bad.length : open.length))];
      status(bad.length ? `The signalman throws the lever: off to ${L.stations[to][2] === "home" ? "★" : to}.` : `The signalman has no bad choice. He grudgingly sends you to ${L.stations[to][2] === "home" ? "★" : to}.`);
      move(to);
    }, reduced ? 0 : 700);
  }

  function drawGrid() {
    const st = Object.keys(L.stations);
    const box = $(".tg-grid");
    box.innerHTML = `<table><thead><tr><th>station</th>${Array.from({ length: L.H + 1 }, (_, k) => `<th class="${k === t ? "now" : ""}">t=${k}</th>`).join("")}</tr></thead><tbody>
      ${st.map(s => `<tr><th>${L.stations[s][2] === "home" ? "★" : s}${L.stations[s][2] === "sig" ? " ◆" : ""}</th>${Array.from({ length: L.H + 1 }, (_, k) =>
        `<td class="${W[k].has(s) ? "w" : ""} ${k === t && s === at ? "here" : ""}" style="--d:${(L.H - k) * 120}ms"></td>`).join("")}</tr>`).join("")}
      </tbody></table><p class="tg-cap">Filled cells: from this station at this hour you can force your way home. Computed right to left, from the deadline back to the start.</p>`;
  }

  root.addEventListener("click", e => {
    const tr = e.target.closest(".tg-track.mine");
    if (tr) return move(L.tracks[+tr.dataset.i][1]);
  });
  $(".tg-wait").onclick = () => !over && move(null);
  $(".tg-reset").onclick = restart;
  $(".tg-reveal").onclick = () => { revealed = true; $(".tg-grid").hidden = false; $(".tg-grid").classList.remove("anim"); void $(".tg-grid").offsetWidth; $(".tg-grid").classList.add("anim"); update(); };

  load(0);
})();
