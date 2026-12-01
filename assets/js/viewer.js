/* In-site PDF reader: viewer.html?file=resources/MA823/MA823_workbook.pdf
   Renders with PDF.js so PDFs open as a page on every browser (some phones and
   Chrome settings otherwise force a download). Only files under resources/ are allowed. */

(() => {
  const doc = document.querySelector("[data-v-doc]");
  if (!doc || !window.pdfjsLib) return;
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const params = new URLSearchParams(location.search);
  const file = params.get("file") || "";
  const $ = s => document.querySelector(s);
  const fail = msg => { doc.innerHTML = `<p class="viewer-error">${msg}</p>`; $("[data-v-title]").textContent = "Can't open this file"; };

  // only our own PDFs, no "..", no other sites
  if (!/^resources\/[^?#]+\.pdf$/i.test(file) || file.includes("..")) return fail("That file isn't one of mine.");

  const folder = file.split("/")[1];
  const name = decodeURIComponent(file.split("/").pop()).replace(/\.pdf$/i, "");
  const title = params.get("title") || name.replace(/^\d+[\s._-]+/, "").replace(/[_-]+/g, " ");
  document.title = `${title} · Sahana Jahagirdar`;
  $("[data-v-title]").textContent = title;
  $("[data-v-course]").textContent = params.get("course") || folder;
  $(".viewer-back").href = `courses.html#${encodeURIComponent(folder.toUpperCase())}`;
  $("[data-v-download]").href = file;

  let pdf, zoom = 1;
  const pages = [];

  function layout() {
    const base = Math.min(doc.clientWidth, 900) * zoom;
    pages.forEach(p => {
      p.el.style.width = base + "px";
      p.el.style.height = (base * p.ratio) + "px";
      p.done = false;
    });
    pages.forEach(p => { io.unobserve(p.el); io.observe(p.el); });
  }

  async function draw(p) {
    if (p.done || p.busy) return;
    p.busy = true;
    const page = await pdf.getPage(p.n);
    const cssW = p.el.clientWidth, vp1 = page.getViewport({ scale: 1 });
    const scale = (cssW / vp1.width) * Math.min(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale });
    const c = p.el.querySelector("canvas");
    c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    p.done = true; p.busy = false;
  }

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { const p = pages.find(x => x.el === e.target); if (p) draw(p); } });
  }, { rootMargin: "800px 0px" });

  pdfjsLib.getDocument(file).promise.then(async d => {
    pdf = d;
    $("[data-v-pages]").textContent = `${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"}`;
    const first = await pdf.getPage(1), v = first.getViewport({ scale: 1 });
    for (let n = 1; n <= pdf.numPages; n++) {
      const el = document.createElement("div");
      el.className = "v-page";
      el.innerHTML = `<canvas aria-label="Page ${n}"></canvas><span class="v-num">${n} / ${pdf.numPages}</span>`;
      doc.appendChild(el);
      pages.push({ n, el, ratio: v.height / v.width, done: false });
    }
    layout();
  }).catch(() => fail(`Couldn't open the PDF. <a href="${file}">Download it instead</a>.`));

  document.querySelectorAll("[data-v-zoom]").forEach(b => b.addEventListener("click", () => {
    zoom = Math.max(0.6, Math.min(2.2, zoom + 0.2 * +b.dataset.vZoom));
    layout();
  }));
  let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(layout, 200); });
})();
