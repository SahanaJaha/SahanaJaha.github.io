/* Ink Doesn't Lie: distributional safety for Markov chains / MDPs (with Prof. Akshay S. & Prof. Žikelić).

   A probability distribution over three wells (A, B, C) is a point in a triangle.
   One step of the chain maps it linearly: x' = x·P. Safety: the ink in C stays ≤ θ forever.

   You can't watch forever, so you seal a certificate: up to two straight lines (half-planes,
   kept on the side away from C). Their intersection with the triangle is a region R. It's an
   inductive invariant if
     (1) the starting distribution is in R,
     (2) R lies inside the safe zone (c ≤ θ),
     (3) one step maps R into itself. Since the step is linear, checking R's corners suffices.
   That is the shape of the full-program-induction certificates in my project, in miniature. */

(() => {
  const root = document.getElementById("ink-game");
  if (!root) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";

  const LEVELS = [
    {
      title: "The Leaky Well", theta: 0.25, x0: [1, 0, 0],
      blurb: "Ink starts in A and leaks between wells. Pour to watch it, then seal a certificate proving C never passes the red line.",
      note: "Watching a few steps proves nothing about forever. An inductive invariant does: a region that contains the start, stays safe, and is closed under one step.",
      P: { A: [[0.7, 0.3, 0]], B: [[0.3, 0.5, 0.2]], C: [[0.6, 0.2, 0.2]] },
    },
    {
      title: "Choose Your Currents", theta: 0.2, x0: [1, 0, 0],
      blurb: "Now each well has two valves. Pick a strategy that keeps C safe, then certify it. Some safe strategies are much easier to prove than others.",
      note: "For MDPs the certificate comes with a witnessing strategy. My framework synthesises both at once through Farkas-based SMT encodings.",
      P: {
        A: [[0.6, 0.4, 0], [0.2, 0.3, 0.5]],
        B: [[0.1, 0.6, 0.3], [0.5, 0.45, 0.05]],
        C: [[0.7, 0.3, 0], [0.3, 0.3, 0.4]],
      },
    },
    {
      title: "The Haunted Spiral", theta: 0.35, x0: [1, 0, 0],
      blurb: "This ink spirals A → B → C → A, creeping toward its resting point. It is safe. A two-seal certificate exists, but it is fiendish to find.",
      note: "Rotating behaviour like this is what makes the problem hard: I showed that deciding whether the induction procedure converges is Positivity-hard, by a poly-time reduction from Markov-chain safety. No one knows if Positivity is even decidable.",
      P: { A: [[0.5, 0.5, 0]], B: [[0, 0.5, 0.5]], C: [[0.8, 0, 0.2]] },
    },
  ];

  // triangle geometry: barycentric (a,b,c) -> screen
  const VA = [200, 24], VB = [36, 300], VC = [364, 300];
  const toXY = ([a, b, c]) => [a * VA[0] + b * VB[0] + c * VC[0], a * VA[1] + b * VB[1] + c * VC[1]];
  const toBary = ([x, y]) => {
    const d = (VB[1] - VC[1]) * (VA[0] - VC[0]) + (VC[0] - VB[0]) * (VA[1] - VC[1]);
    const a = ((VB[1] - VC[1]) * (x - VC[0]) + (VC[0] - VB[0]) * (y - VC[1])) / d;
    const b = ((VC[1] - VA[1]) * (x - VC[0]) + (VA[0] - VC[0]) * (y - VC[1])) / d;
    return [a, b, 1 - a - b];
  };
  const mul = (x, M) => [0, 1, 2].map(j => x[0] * M[0][j] + x[1] * M[1][j] + x[2] * M[2][j]);
  const side = (h1, h2, p) => (h2[0] - h1[0]) * (p[1] - h1[1]) - (h2[1] - h1[1]) * (p[0] - h1[0]);

  root.innerHTML = `
    <div class="chips ink-levels"></div>
    <div class="card ink-board">
      <div class="ag-top"><div><div class="ag-title ink-title"></div><div class="ag-blurb ink-blurb"></div></div>
        <div class="ag-stats"><div><span>step</span><b class="ink-step">0</b></div><div><span>max C</span><b class="ink-max">0</b></div></div></div>
      <div class="ink-main">
        <svg class="ink-svg" viewBox="0 0 400 330" role="img" aria-label="Distribution triangle"></svg>
        <div class="ink-side">
          <div class="wells"></div>
          <div class="ink-valves"></div>
          <div class="ink-btns">
            <button class="btn ink-pour"><i class="fa-solid fa-droplet"></i>Pour</button>
            <button class="btn ghost ink-reset"><i class="fa-solid fa-arrows-rotate"></i>Reset ink</button>
          </div>
          <div class="ag-status ink-status" aria-live="polite"></div>
        </div>
      </div>
      <div class="ink-proof">
        <h4>Seal a certificate</h4>
        <p class="lab-lede">Drag the glowing handles to place a seal line. The kept region is the side away from C. Add a second seal if one isn't enough.
          The dashed ghost shows where your region lands after one step.</p>
        <div class="ink-btns"><button class="btn ghost ink-add"><i class="fa-solid fa-plus"></i>Add a second seal</button><button class="btn ghost ink-hint"><i class="fa-regular fa-lightbulb"></i>Hint</button></div>
        <ul class="ink-checks">
          <li data-c="0"><i></i>The starting ink is inside the region</li>
          <li data-c="1"><i></i>The whole region is safe (C ≤ θ)</li>
          <li data-c="2"><i></i>One step maps the region into itself</li>
        </ul>
        <div class="ink-verdict" aria-live="polite"></div>
      </div>
      <details class="ag-note"><summary>What does this have to do with research?</summary><p class="ink-note"></p></details>
    </div>`;
  const $ = s => root.querySelector(s);
  const svg = $(".ink-svg");
  const el = (tag, attrs = {}, parent = svg) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };

  let L, idx = 0, choice, x, steps, maxC, timer, seals, layer = {};

  const matrix = () => ["A", "B", "C"].map((s, i) => L.P[s][choice[i]]);

  function tabs() {
    const box = $(".ink-levels"); box.innerHTML = "";
    LEVELS.forEach((lv, i) => { const b = document.createElement("button"); b.className = "chip" + (i === idx ? " on" : ""); b.textContent = `${i + 1}. ${lv.title}`; b.onclick = () => load(i); box.appendChild(b); });
  }

  function drawStatic() {
    svg.innerHTML = "";
    el("polygon", { points: [VA, VB, VC].map(p => p.join(",")).join(" "), class: "ink-tri" });
    const t = L.theta, p1 = toXY([1 - t, 0, t]), p2 = toXY([0, 1 - t, t]);
    el("polygon", { points: [p1, p2, VC].map(p => p.join(",")).join(" "), class: "ink-bad" });
    el("line", { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], class: "ink-theta" });
    const lbl = el("text", { x: (p1[0] + p2[0]) / 2 + 30, y: (p1[1] + p2[1]) / 2 - 6, class: "ink-theta-l" }); lbl.textContent = `C = ${t}`;
    [["A", VA, 0, -8], ["B", VB, -14, 16], ["C", VC, 14, 16]].forEach(([n, v, dx, dy]) => { const e = el("text", { x: v[0] + dx, y: v[1] + dy, class: "ink-v" + (n === "C" ? " bad" : "") }); e.textContent = n; });
    layer.region = el("polygon", { class: "ink-region" });
    layer.ghost = el("polygon", { class: "ink-ghost" });
    layer.lines = el("g", {});
    layer.trail = el("g", {});
    layer.dot = el("circle", { r: 7, class: "ink-dot" });
    layer.handles = el("g", {});
  }

  function valves() {
    const box = $(".ink-valves");
    const multi = Object.values(L.P).some(r => r.length > 1);
    if (!multi) { box.innerHTML = ""; return; }
    box.innerHTML = `<div class="valve-title">Valves (your strategy)</div>` + ["A", "B", "C"].map((s, i) => `
      <div class="valve"><b>${s}</b>${L.P[s].map((row, k) => `<button class="chip ${choice[i] === k ? "on" : ""}" data-s="${i}" data-k="${k}" title="→ A ${row[0]}, B ${row[1]}, C ${row[2]}">${"αβ"[k]} <small>${row.map(v => Math.round(v * 100)).join("·")}</small></button>`).join("")}</div>`).join("");
  }

  function wells() {
    $(".wells").innerHTML = ["A", "B", "C"].map((s, i) => `
      <div class="well ${s === "C" ? "bad" : ""}"><div class="well-glass"><div class="well-ink" style="height:${(x[i] * 100).toFixed(1)}%"></div>
      ${s === "C" ? `<div class="well-line" style="bottom:${L.theta * 100}%"></div>` : ""}</div><span>${s} ${(x[i] * 100).toFixed(0)}%</span></div>`).join("");
    const [px, py] = toXY(x);
    layer.dot.setAttribute("cx", px); layer.dot.setAttribute("cy", py);
    $(".ink-step").textContent = steps; $(".ink-max").textContent = maxC.toFixed(2);
  }

  function resetInk() {
    clearInterval(timer); x = L.x0.slice(); steps = 0; maxC = x[2]; layer.trail.innerHTML = "";
    status(""); wells();
  }
  function status(m, cls = "") { const s = $(".ink-status"); s.className = "ag-status ink-status " + cls; s.innerHTML = m; }

  function pour() {
    clearInterval(timer);
    const M = matrix(); let n = 0;
    const tick = () => {
      const [ox, oy] = toXY(x);
      x = mul(x, M); steps++; n++; maxC = Math.max(maxC, x[2]);
      const [nx, ny] = toXY(x);
      el("line", { x1: ox, y1: oy, x2: nx, y2: ny, class: "ink-trail" }, layer.trail);
      wells();
      if (x[2] > L.theta + 1e-9) { clearInterval(timer); status(`✕ Step ${steps}: C reached ${(x[2] * 100).toFixed(1)}%. The ink spilled over the line.`, "lose"); return false; }
      if (n >= 30) { clearInterval(timer); status(`Safe for ${steps} steps… but is it safe <em>forever</em>? Watching can't tell you. Seal a certificate below.`); return false; }
      return true;
    };
    if (reduced) { while (tick()); } else timer = setInterval(() => { if (!tick()) clearInterval(timer); }, 140);
  }

  // ---------- certificate ----------
  function clip(poly, h1, h2, keepSign) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const fp = side(h1, h2, p) * keepSign, fq = side(h1, h2, q) * keepSign;
      if (fp >= -1e-9) out.push(p);
      if ((fp < 0) !== (fq < 0) && Math.abs(fp - fq) > 1e-12) { const t = fp / (fp - fq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    }
    return out;
  }
  const keep = s => -Math.sign(side(s[0], s[1], VC)) || 1; // keep the side away from C
  const inside = p => seals.every(s => side(s[0], s[1], p) * keep(s) >= -1e-6);

  function check() {
    layer.lines.innerHTML = ""; layer.handles.innerHTML = "";
    let R = [VA, VB, VC];
    seals.forEach((s, si) => {
      const [h1, h2] = s, dx = h2[0] - h1[0], dy = h2[1] - h1[1];
      el("line", { x1: h1[0] - dx * 3, y1: h1[1] - dy * 3, x2: h2[0] + dx * 3, y2: h2[1] + dy * 3, class: "ink-seal" }, layer.lines);
      R = clip(R, h1, h2, keep(s));
      s.forEach((h, hi) => { const c = el("circle", { cx: h[0], cy: h[1], r: 9, class: "ink-handle", "data-s": si, "data-h": hi, tabindex: 0 }, layer.handles); c.setAttribute("aria-label", `Seal ${si + 1} handle ${hi + 1}`); });
    });
    const M = matrix();
    const ok = [false, false, false];
    if (R.length >= 3) {
      ok[0] = inside(toXY(L.x0));
      const bary = R.map(toBary);
      ok[1] = bary.every(v => v[2] <= L.theta + 1e-6);
      const img = bary.map(v => toXY(mul(v, M)));
      ok[2] = img.every(inside);
      layer.region.setAttribute("points", R.map(p => p.join(",")).join(" "));
      layer.ghost.setAttribute("points", img.map(p => p.join(",")).join(" "));
      layer.ghost.classList.toggle("bad", !ok[2]);
    } else { layer.region.setAttribute("points", ""); layer.ghost.setAttribute("points", ""); }
    layer.region.classList.toggle("good", ok.every(Boolean));
    root.querySelectorAll(".ink-checks li").forEach((li, i) => li.classList.toggle("ok", ok[i]));
    $(".ink-verdict").innerHTML = ok.every(Boolean)
      ? `✦ Sealed. This region is an inductive invariant, so the ink in C stays ≤ ${L.theta} <strong>forever</strong>, no pouring required.`
      : R.length < 3 ? "Your seals have cut away the whole triangle." : "";
    $(".ink-add").disabled = seals.length > 1;
  }

  function defaultSeals() {
    const t = L.theta;
    const p1 = toXY([1 - t * 0.6, 0, t * 0.6]), p2 = toXY([0, 1 - t * 0.6, t * 0.6]);
    return [[[p1[0] - 10, p1[1]], [p2[0] + 10, p2[1]]]];
  }

  // dragging
  let drag = null;
  const pt = e => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [Math.max(0, Math.min(400, q.x)), Math.max(0, Math.min(330, q.y))]; };
  svg.addEventListener("pointerdown", e => { const h = e.target.closest(".ink-handle"); if (!h) return; drag = [+h.dataset.s, +h.dataset.h]; svg.setPointerCapture(e.pointerId); e.preventDefault(); });
  svg.addEventListener("pointermove", e => { if (!drag) return; seals[drag[0]][drag[1]] = pt(e); check(); });
  svg.addEventListener("pointerup", () => (drag = null));
  svg.addEventListener("keydown", e => { // keyboard nudging for handles
    const h = e.target.closest(".ink-handle"); if (!h) return;
    const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (!d) return;
    e.preventDefault(); const s = +h.dataset.s, k = +h.dataset.h; seals[s][k] = [seals[s][k][0] + d[0], seals[s][k][1] + d[1]]; check();
    root.querySelector(`.ink-handle[data-s="${s}"][data-h="${k}"]`)?.focus();
  });

  $(".ink-valves").addEventListener("click", e => {
    const b = e.target.closest("button[data-s]"); if (!b) return;
    choice[+b.dataset.s] = +b.dataset.k; valves(); resetInk(); check();
  });
  $(".ink-pour").onclick = pour;
  $(".ink-reset").onclick = resetInk;
  $(".ink-add").onclick = () => {
    const a = toXY([0.85, 0.15, 0]), b = toXY([0.35, 0.65, 0]);
    seals.push([[a[0] + 30, a[1] + 30], [b[0] + 30, b[1] - 10]]); check();
  };
  const HINTS = [
    "Try a line that hugs the path the ink actually takes, a little on the C side of it. Watch the ghost: it must land inside your region.",
    "First find valves that keep C small (pour to test). Then certify. Opening B's second valve helps a lot.",
    "Honestly? Most people never find it. You need two seals that wrap around the spiral's resting point, and the ghost has to fit inside both.",
  ];
  $(".ink-hint").onclick = () => status(HINTS[idx]);

  function load(i) {
    idx = i; L = LEVELS[i]; choice = [0, 0, 0];
    $(".ink-title").textContent = `Level ${i + 1} · ${L.title}`; $(".ink-blurb").textContent = L.blurb; $(".ink-note").textContent = L.note;
    tabs(); drawStatic(); valves(); seals = defaultSeals(); resetInk(); check();
  }
  load(0);
})();
