/* Seen2Map project page — Quantitative Results charts (plain SVG, no library).
 * Data: window.SEEN2MAP_QUANT (static/js/quant-data.js, built by tools/build_quant_data.py).
 */
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const W = 520, H = 330, M = { l: 50, r: 16, t: 16, b: 46 };
  const PW = W - M.l - M.r, PH = H - M.t - M.b;
  const EARLY = 20;

  // Paper styling: Seen2Map in orange, baselines in muted colours with distinct dashes.
  const STYLE = {
    seen2map:      { color: "#E8710A", dash: "",          width: 3.2 },
    magician:      { color: "#4A4F57", dash: "7 5",       width: 2 },
    macarons:      { color: "#4C7FC0", dash: "10 4 2 4",  width: 2 },
    scone:         { color: "#2BA39A", dash: "2 4",       width: 2.2 },
    fisherrf_full: { color: "#C9679E", dash: "8 3 2 3",   width: 1.8 },
    random_walk:   { color: "#A3A9B2", dash: "1.5 4",     width: 2 },
  };
  const ORDER = ["seen2map", "magician", "macarons", "scone", "fisherrf_full", "random_walk"];

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceMax(v) {
    const steps = [0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1];
    for (let i = 0; i < steps.length; i++) if (v <= steps[i] + 1e-9) return steps[i];
    return 1;
  }
  function fmt(v) { return (Math.round(v * 1000) / 1000).toFixed(3); }

  // ------------------------------------------------------------ curves
  function CurveCharts(root, data) {
    this.data = data;
    this.dataset = "macarons_pp";
    this.scene = "all";
    this.hidden = {};
    this.svgs = {
      cov: root.querySelector('[data-q-chart="cov"]'),
      auc: root.querySelector('[data-q-chart="auc"]'),
    };
    this.select = root.querySelector("[data-q-scene]");
    this.legend = root.querySelector("[data-q-legend]");
    this.note = root.querySelector("[data-q-note]");
    this.tips = {};
    this.drawn = false;
    const self = this;

    Object.keys(this.svgs).forEach(function (k) {
      const fig = self.svgs[k].parentNode;
      const tip = document.createElement("div");
      tip.className = "q-tip";
      tip.hidden = true;
      fig.appendChild(tip);
      self.tips[k] = tip;
    });

    this.select.addEventListener("change", function () { self.scene = self.select.value; self.render(); });
    this.legend.addEventListener("click", function (e) {
      const b = e.target.closest("button[data-m]");
      if (!b) return;
      const m = b.getAttribute("data-m");
      if (m === "seen2map") return;
      self.hidden[m] = !self.hidden[m];
      self.render();
    });
  }

  CurveCharts.prototype.setDataset = function (key) {
    this.dataset = key;
    this.scene = "all";
    this.render();
  };

  CurveCharts.prototype.methods = function () {
    const ms = this.data.datasets[this.dataset].methods;
    return ORDER.filter(function (m) { return ms[m]; });
  };

  CurveCharts.prototype.series = function (m, kind) {
    const M = this.data.datasets[this.dataset].methods[m];
    if (this.scene === "all") {
      return kind === "cov" ? { y: M.cov, ci: M.covCi } : { y: M.auc, ci: M.aucCi };
    }
    const c = M.scenes[this.scene];
    if (kind === "cov") return { y: c, ci: null };
    // AUC@T of the per-scene curve, same definition as the export (trapz / T, AUC@0 = C[0]).
    const a = [c[0]];
    let s = 0;
    for (let t = 1; t < c.length; t++) { s += (c[t - 1] + c[t]) / 2; a.push(s / t); }
    return { y: a, ci: null };
  };

  CurveCharts.prototype.render = function () {
    const D = this.data.datasets[this.dataset];
    const self = this;

    // Scene dropdown
    this.select.innerHTML = '<option value="all">All ' + (this.dataset === "mp3d" ? "floors" : "scenes") + " (mean)</option>" +
      D.scenes.map(function (s) {
        return '<option value="' + s.id + '"' + (s.id === self.scene ? " selected" : "") + ">" + s.label + "</option>";
      }).join("");

    // Legend
    this.legend.innerHTML = this.methods().map(function (m) {
      const st = STYLE[m];
      return '<button type="button" data-m="' + m + '" class="' + (self.hidden[m] ? "is-off" : "") + (m === "seen2map" ? " is-ours" : "") + '">' +
        '<svg viewBox="0 0 30 10" width="30" height="10"><line x1="1" y1="5" x2="29" y2="5" stroke="' + st.color +
        '" stroke-width="' + Math.min(st.width, 3) + '" stroke-dasharray="' + st.dash + '" stroke-linecap="round"/></svg>' +
        D.methods[m].label + "</button>";
    }).join("");

    this.note.textContent = this.scene === "all"
      ? "Mean over " + D.scenes.length + (this.dataset === "mp3d" ? " floors" : " scenes") + " (equal weight), shaded: 95% bootstrap CI. Hover to compare methods at any step."
      : "Single " + (this.dataset === "mp3d" ? "floor" : "scene") + ", mean over starting viewpoints. Hover to compare methods at any step.";

    ["cov", "auc"].forEach(function (k) { self.draw(k); });
    if (!this.drawn) this.animateOnView();
  };

  CurveCharts.prototype.draw = function (kind) {
    const svg = this.svgs[kind];
    const D = this.data.datasets[this.dataset];
    const N = D.steps;
    const self = this;
    const ms = this.methods().filter(function (m) { return !self.hidden[m]; });
    svg.innerHTML = "";

    let ymax = 0;
    ms.forEach(function (m) {
      const s = self.series(m, kind);
      s.y.forEach(function (v, i) { ymax = Math.max(ymax, s.ci ? s.ci[i][1] : v); });
    });
    ymax = niceMax(ymax * 1.04);
    const x = function (t) { return M.l + PW * t / N; };
    const y = function (v) { return M.t + PH * (1 - v / ymax); };

    // Early-stage band
    const band = el("g", { class: "q-early" }, svg);
    el("rect", { x: x(0), y: M.t, width: x(EARLY) - x(0), height: PH }, band);
    el("text", { x: x(EARLY / 2), y: M.t + 14, "text-anchor": "middle" }, band).textContent = "early";

    // Grid + axes
    const g = el("g", { class: "q-grid" }, svg);
    const ystep = ymax <= 0.3 ? 0.05 : ymax <= 0.6 ? 0.1 : 0.2;
    for (let v = 0; v <= ymax + 1e-9; v += ystep) {
      el("line", { x1: M.l, x2: M.l + PW, y1: y(v), y2: y(v) }, g);
      el("text", { x: M.l - 8, y: y(v) + 4, "text-anchor": "end" }, g).textContent = (Math.round(v * 100) / 100).toFixed(ystep < 0.1 ? 2 : 1);
    }
    const xstep = N === 150 ? 30 : 20;
    for (let t = 0; t <= N; t += xstep) {
      el("text", { x: x(t), y: M.t + PH + 18, "text-anchor": "middle" }, g).textContent = t;
    }
    el("line", { class: "q-axis", x1: M.l, x2: M.l + PW, y1: M.t + PH, y2: M.t + PH }, svg);
    el("text", { class: "q-axis-title", x: M.l + PW / 2, y: H - 6, "text-anchor": "middle" }, svg).textContent =
      kind === "cov" ? "Exploration step" : "Horizon T (steps)";
    el("text", { class: "q-axis-title", transform: "translate(13," + (M.t + PH / 2) + ") rotate(-90)", "text-anchor": "middle" }, svg)
      .textContent = kind === "cov" ? "Surface coverage" : "AUC@T";

    // Plot group (clipped for the draw-in animation)
    const clipId = "qclip-" + kind;
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: clipId }, defs);
    const clipRect = el("rect", { x: M.l - 4, y: 0, width: this.drawn ? PW + 8 : 0, height: H }, clip);
    const plot = el("g", { "clip-path": "url(#" + clipId + ")" }, svg);

    // CI bands first (under all lines), Seen2Map band strongest
    ms.slice().reverse().forEach(function (m) {
      const s = self.series(m, kind);
      if (!s.ci) return;
      let d = "M" + s.ci.map(function (c, i) { return x(i).toFixed(1) + "," + y(c[1]).toFixed(1); }).join("L");
      d += "L" + s.ci.slice().reverse().map(function (c, i) { return x(N - i).toFixed(1) + "," + y(c[0]).toFixed(1); }).join("L") + "Z";
      el("path", { d: d, fill: STYLE[m].color, "fill-opacity": m === "seen2map" ? 0.16 : 0.07, stroke: "none" }, plot);
    });
    // Lines, Seen2Map on top
    ms.slice().reverse().forEach(function (m) {
      const s = self.series(m, kind);
      const st = STYLE[m];
      el("path", {
        d: "M" + s.y.map(function (v, i) { return x(i).toFixed(1) + "," + y(v).toFixed(1); }).join("L"),
        fill: "none", stroke: st.color, "stroke-width": st.width, "stroke-dasharray": st.dash,
        "stroke-linecap": "round", "stroke-linejoin": "round",
      }, plot);
    });

    // Hover layer
    const hover = el("g", { class: "q-hover", visibility: "hidden" }, svg);
    el("line", { y1: M.t, y2: M.t + PH }, hover);
    const dots = ms.map(function (m) { return el("circle", { r: m === "seen2map" ? 4.5 : 3.5, fill: STYLE[m].color }, hover); });
    const hit = el("rect", { x: M.l, y: M.t, width: PW, height: PH, fill: "transparent" }, svg);

    this["_" + kind] = { svg: svg, x: x, y: y, N: N, hover: hover, dots: dots, ms: ms, clipRect: clipRect };

    function move(evt) {
      const r = svg.getBoundingClientRect();
      const px = (evt.touches ? evt.touches[0].clientX : evt.clientX) - r.left;
      const t = Math.max(0, Math.min(N, Math.round(((px / r.width) * W - M.l) / PW * N)));
      self.showAt(t);
    }
    hit.addEventListener("mousemove", move);
    hit.addEventListener("touchstart", move, { passive: true });
    hit.addEventListener("touchmove", move, { passive: true });
    hit.addEventListener("mouseleave", function () { self.hideHover(); });
  };

  CurveCharts.prototype.showAt = function (t) {
    const self = this;
    ["cov", "auc"].forEach(function (kind) {
      const c = self["_" + kind];
      if (!c) return;
      c.hover.setAttribute("visibility", "visible");
      const line = c.hover.querySelector("line");
      line.setAttribute("x1", c.x(t)); line.setAttribute("x2", c.x(t));
      const rows = c.ms.map(function (m, i) {
        const v = self.series(m, kind).y[t];
        c.dots[i].setAttribute("cx", c.x(t)); c.dots[i].setAttribute("cy", c.y(v));
        return { m: m, v: v };
      }).sort(function (a, b) { return b.v - a.v; });
      const tip = self.tips[kind];
      const D = self.data.datasets[self.dataset];
      tip.innerHTML = '<div class="q-tip-head">' + (kind === "cov" ? "Step " : "AUC@") + t + "</div>" +
        rows.map(function (r) {
          return '<div class="q-tip-row' + (r.m === "seen2map" ? " is-ours" : "") + '"><i style="background:' + STYLE[r.m].color + '"></i>' +
            D.methods[r.m].label.replace(" (Ours)", "") + "<b>" + fmt(r.v) + "</b></div>";
        }).join("");
      tip.hidden = false;
      const svgR = c.svg.getBoundingClientRect(), figR = c.svg.parentNode.getBoundingClientRect();
      const xPx = svgR.left - figR.left + (c.x(t) / W) * svgR.width;
      const left = xPx > figR.width * 0.55 ? xPx - tip.offsetWidth - 12 : xPx + 12;
      tip.style.left = Math.max(0, left) + "px";
      tip.style.top = (svgR.top - figR.top + (M.t + 6) / H * svgR.height) + "px";
    });
  };

  CurveCharts.prototype.hideHover = function () {
    const self = this;
    ["cov", "auc"].forEach(function (k) {
      const c = self["_" + k];
      if (c) c.hover.setAttribute("visibility", "hidden");
      self.tips[k].hidden = true;
    });
  };

  CurveCharts.prototype.animateOnView = function () {
    const self = this;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function run() {
      if (self.drawn) return;
      self.drawn = true;
      if (reduce) { finish(); return; }
      const t0 = performance.now(), dur = 1400;
      (function frame(now) {
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        ["cov", "auc"].forEach(function (k) { self["_" + k].clipRect.setAttribute("width", (PW + 8) * e); });
        if (p < 1) requestAnimationFrame(frame);
      })(t0);
    }
    function finish() { ["cov", "auc"].forEach(function (k) { self["_" + k].clipRect.setAttribute("width", PW + 8); }); }
    if (!("IntersectionObserver" in window)) { run(); return; }
    const io = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); run(); }
    }, { threshold: 0.35 });
    io.observe(this.svgs.cov);
  };

  // ----------------------------------------------------------- latency
  function drawLatency(svg, points, metric) {
    svg.innerHTML = "";
    const lo = Math.log10(0.3), hi = Math.log10(10);
    const x = function (s) { return M.l + PW * (Math.log10(s) - lo) / (hi - lo); };
    let ymin = Infinity, ymax = -Infinity;
    points.forEach(function (p) { ymin = Math.min(ymin, p[metric + "_err"][0]); ymax = Math.max(ymax, p[metric + "_err"][1]); });
    const step = metric === "final" ? 0.05 : 0.05;
    ymin = Math.floor(ymin / step) * step; ymax = Math.ceil(ymax / step) * step;
    const y = function (v) { return M.t + PH * (1 - (v - ymin) / (ymax - ymin)); };

    const g = el("g", { class: "q-grid" }, svg);
    for (let v = ymin; v <= ymax + 1e-9; v += step) {
      el("line", { x1: M.l, x2: M.l + PW, y1: y(v), y2: y(v) }, g);
      el("text", { x: M.l - 8, y: y(v) + 4, "text-anchor": "end" }, g).textContent = v.toFixed(2);
    }
    [0.3, 0.5, 1, 2, 5, 10].forEach(function (s) {
      el("line", { class: "q-vgrid", x1: x(s), x2: x(s), y1: M.t, y2: M.t + PH }, g);
      el("text", { x: x(s), y: M.t + PH + 18, "text-anchor": "middle" }, g).textContent = s;
    });
    el("line", { class: "q-axis", x1: M.l, x2: M.l + PW, y1: M.t + PH, y2: M.t + PH }, svg);
    el("text", { class: "q-axis-title", x: M.l + PW / 2, y: H - 6, "text-anchor": "middle" }, svg).textContent = "Median planning time per step (s, log scale)";
    el("text", { class: "q-axis-title", transform: "translate(13," + (M.t + PH / 2) + ") rotate(-90)", "text-anchor": "middle" }, svg)
      .textContent = metric === "auc20" ? "AUC@20" : metric === "auc100" ? "AUC@100" : "Final coverage";

    // "better" hint toward the top-left corner
    const hint = el("g", { class: "q-better" }, svg);
    el("path", { d: "M" + (M.l + 64) + "," + (M.t + 30) + " L" + (M.l + 16) + "," + (M.t + 10), "marker-end": "url(#q-arrow)" }, hint);
    el("text", { x: M.l + 68, y: M.t + 34 }, hint).textContent = "better";
    const defs = el("defs", {}, svg);
    const mk = el("marker", { id: "q-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10 z", fill: "#9aa1ab" }, mk);

    const ours = STYLE.seen2map.color;
    function line(variant, dash) {
      const ps = points.filter(function (p) { return p.variant === variant; }).sort(function (a, b) { return a.K - b.K; });
      el("path", {
        d: "M" + ps.map(function (p) { return x(p.latency_s).toFixed(1) + "," + y(p[metric]).toFixed(1); }).join("L"),
        fill: "none", stroke: ours, "stroke-width": 2, "stroke-dasharray": dash, opacity: 0.85,
      }, svg);
      return ps;
    }
    const joint = line("joint_coverage", "");
    const one = line("one_step", "5 4");

    points.forEach(function (p) {
      const cx = x(p.latency_s), cy = y(p[metric]);
      const isMag = p.method === "magician";
      const col = isMag ? STYLE.magician.color : ours;
      const grp = el("g", { class: "q-pt" }, svg);
      el("line", { x1: x(p.latency_err[0]), x2: x(p.latency_err[1]), y1: cy, y2: cy, stroke: col, "stroke-opacity": 0.28, "stroke-width": 1.4 }, grp);
      el("line", { x1: cx, x2: cx, y1: y(p[metric + "_err"][0]), y2: y(p[metric + "_err"][1]), stroke: col, "stroke-opacity": 0.28, "stroke-width": 1.4 }, grp);
      if (isMag) {
        el("rect", { x: cx - 6, y: cy - 6, width: 12, height: 12, fill: col, rx: 1.5 }, grp);
        el("text", { class: "q-ptlabel strong", x: cx - 10, y: cy + 4, "text-anchor": "end" }, grp).textContent = "MAGICIAN";
      } else if (p.is_default) {
        const r = 11, pts = [];
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
          pts.push((cx + rr * Math.cos(a)).toFixed(1) + "," + (cy + rr * Math.sin(a)).toFixed(1));
        }
        el("polygon", { points: pts.join(" "), fill: ours, stroke: "#fff", "stroke-width": 1.2 }, grp);
        el("text", { class: "q-ptlabel strong", x: cx, y: cy - 15, "text-anchor": "middle" }, grp).textContent = "Seen2Map (K=4)";
      } else if (p.variant === "joint_coverage") {
        el("circle", { cx: cx, cy: cy, r: 5, fill: ours, stroke: "#fff", "stroke-width": 1.2 }, grp);
        el("text", { class: "q-ptlabel", x: cx, y: cy - 10, "text-anchor": "middle" }, grp).textContent = "K=" + p.K;
      } else {
        el("polygon", { points: [cx, cy - 6, cx + 6, cy, cx, cy + 6, cx - 6, cy].join(","), fill: "#fff", stroke: ours, "stroke-width": 1.8 }, grp);
        el("text", { class: "q-ptlabel", x: cx, y: cy + 17, "text-anchor": "middle" }, grp).textContent = "K=" + p.K;
      }
      el("title", {}, grp).textContent = (isMag ? "MAGICIAN" : "Seen2Map, " + (p.variant === "one_step" ? "one-step" : "joint-coverage") + ", K=" + p.K) +
        "\n" + (metric === "final" ? "Final" : metric.toUpperCase().replace("AUC", "AUC@")) + ": " + fmt(p[metric]) +
        "\nMedian planning time: " + p.latency_s.toFixed(2) + " s";
    });
    void joint; void one;
  }

  function setupLatency(root, points) {
    const svg = root.querySelector('[data-q-chart="lat"]');
    if (!svg) return;
    const fig = svg.parentNode;
    const leg = document.createElement("div");
    leg.className = "q-legend small";
    leg.innerHTML =
      '<span><svg viewBox="0 0 34 12" width="34" height="12"><line x1="1" y1="6" x2="33" y2="6" stroke="#E8710A" stroke-width="2"/><circle cx="17" cy="6" r="4" fill="#E8710A"/></svg>Seen2Map, two-step joint coverage</span>' +
      '<span><svg viewBox="0 0 34 12" width="34" height="12"><line x1="1" y1="6" x2="33" y2="6" stroke="#E8710A" stroke-width="2" stroke-dasharray="5 4"/><polygon points="17,1 22,6 17,11 12,6" fill="#fff" stroke="#E8710A" stroke-width="1.6"/></svg>Seen2Map, one-step</span>' +
      '<span><svg viewBox="0 0 34 12" width="34" height="12"><rect x="12" y="1" width="10" height="10" rx="1.5" fill="#4A4F57"/></svg>MAGICIAN</span>';
    fig.insertBefore(leg, svg.nextSibling);
    let metric = "auc20";
    drawLatency(svg, points, metric);
    const tabs = root.querySelector('[data-tabs="q-metric"]');
    tabs.addEventListener("click", function (e) {
      const b = e.target.closest(".tab");
      if (!b) return;
      tabs.querySelectorAll(".tab").forEach(function (t) { t.classList.toggle("is-active", t === b); });
      metric = b.getAttribute("data-value");
      drawLatency(svg, points, metric);
    });
  }

  // -------------------------------------------------------------- init
  document.addEventListener("DOMContentLoaded", function () {
    const data = window.SEEN2MAP_QUANT;
    const root = document.getElementById("quantitative");
    if (!data || !root || !root.querySelector("[data-q-chart]")) return;
    const curves = new CurveCharts(root, data);
    curves.render();
    const tabs = root.querySelector('[data-tabs="q-dataset"]');
    tabs.addEventListener("click", function (e) {
      const b = e.target.closest(".tab");
      if (!b) return;
      tabs.querySelectorAll(".tab").forEach(function (t) { t.classList.toggle("is-active", t === b); });
      curves.setDataset(b.getAttribute("data-value"));
    });
    setupLatency(root, data.latency);
  });
})();
