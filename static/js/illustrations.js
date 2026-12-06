/*
 * Lightweight SVG illustrations for Seen2Map placeholders.
 *
 * Everything drawn here is a SCHEMATIC ILLUSTRATION (top-down floor plan with
 * point-cloud-style walls). It is not produced by the Seen2Map model and must
 * always be shown with a "Placeholder" / "Illustration" / "UI Prototype" tag.
 *
 * Visibility is computed with simple 2D ray casting so the Observe / Predict /
 * Explore states look consistent.
 */
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const COLORS = {
    observed: "#3878C5",
    predicted: "#9472CF",
    newly: "#269D7B",
    unknown: "#BCC3CD",
    ink: "#363A40",
  };

  // ---------------------------------------------------------------- scenes
  function rect(id, x0, y0, x1, y1) {
    return [
      [id + "a", x0, y0, x1, y0],
      [id + "b", x1, y0, x1, y1],
      [id + "c", x1, y1, x0, y1],
      [id + "d", x0, y1, x0, y0],
    ];
  }

  const SCENES = {
    // Two rooms connected by a doorway (viewBox 400 x 250).
    indoor: {
      segments: [
        ["T1", 20, 20, 200, 20], ["T2", 200, 20, 380, 20],
        ["R1", 380, 20, 380, 125], ["R2", 380, 125, 380, 230],
        ["B1", 20, 230, 200, 230], ["B2", 200, 230, 380, 230],
        ["L1", 20, 20, 20, 125], ["L2", 20, 125, 20, 230],
        ["W1", 200, 20, 200, 100], ["W2", 200, 150, 200, 230],
      ]
        .concat(rect("F1", 55, 155, 120, 200))
        .concat(rect("F4", 45, 45, 95, 72))
        .concat(rect("F2", 265, 45, 330, 85))
        .concat(rect("F3", 285, 168, 350, 205)),
      start: [{ x: 95, y: 115, a: 0, fov: 360, r: 210 }],
      candidates: [
        { x: 205, y: 125, a: 0, fov: 70, r: 230 },
        { x: 150, y: 55, a: -10, fov: 70, r: 230 },
        { x: 130, y: 200, a: 180, fov: 70, r: 230 },
        { x: 145, y: 150, a: 10, fov: 70, r: 230 },
      ],
      trajectory: [[95, 115], [150, 120], [205, 125], [270, 128], [330, 135], [345, 115]],
    },
    // Building footprints seen from above (outdoor).
    outdoor: {
      segments: []
        .concat(rect("H1", 60, 55, 140, 120))
        .concat(rect("H2", 175, 35, 240, 95))
        .concat(rect("H3", 275, 65, 350, 150))
        .concat(rect("H4", 105, 160, 195, 215))
        .concat(rect("H5", 235, 175, 300, 220)),
      start: [{ x: 30, y: 230, a: -45, fov: 90, r: 230 }],
      candidates: [
        { x: 215, y: 135, a: -10, fov: 80, r: 230 },
        { x: 380, y: 30, a: 150, fov: 80, r: 230 },
        { x: 25, y: 25, a: 40, fov: 80, r: 230 },
        { x: 375, y: 235, a: -150, fov: 80, r: 230 },
      ],
      trajectory: [[30, 230], [90, 140], [215, 135], [250, 20], [380, 30], [380, 170]],
    },
  };

  // ------------------------------------------------------------- geometry
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function scatter(scene) {
    if (scene._points) return scene._points;
    const rand = rng(7);
    const pts = [];
    scene.segments.forEach(function (s) {
      const len = Math.hypot(s[3] - s[1], s[4] - s[2]);
      const n = Math.max(3, Math.round(len / 4.2));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push({
          seg: s[0],
          x: s[1] + (s[3] - s[1]) * t + (rand() - 0.5) * 2.6,
          y: s[2] + (s[4] - s[2]) * t + (rand() - 0.5) * 2.6,
          r: 1.25 + rand() * 0.6,
        });
      }
    });
    scene._points = pts;
    return pts;
  }

  function cross(ax, ay, bx, by) { return ax * by - ay * bx; }

  // True if segment p->q properly intersects segment s (excluding endpoints).
  function intersects(px, py, qx, qy, s) {
    const rx = qx - px, ry = qy - py;
    const sx = s[3] - s[1], sy = s[4] - s[2];
    const den = cross(rx, ry, sx, sy);
    if (Math.abs(den) < 1e-9) return false;
    const t = cross(s[1] - px, s[2] - py, sx, sy) / den;
    const u = cross(s[1] - px, s[2] - py, rx, ry) / den;
    return t > 0.001 && t < 0.97 && u > 0 && u < 1;
  }

  function visible(scene, cam, p) {
    const dx = p.x - cam.x, dy = p.y - cam.y;
    const d = Math.hypot(dx, dy);
    if (d > cam.r) return false;
    if (cam.fov < 360) {
      let ang = (Math.atan2(dy, dx) * 180) / Math.PI - cam.a;
      ang = ((ang + 540) % 360) - 180;
      if (Math.abs(ang) > cam.fov / 2) return false;
    }
    for (const s of scene.segments) {
      if (s[0] === p.seg) continue;
      if (intersects(cam.x, cam.y, p.x, p.y, s)) return false;
    }
    return true;
  }

  // Point states: observed ⊂ seen by observeCams, predicted / newly = unknown
  // points seen by predictCams / newCams.
  function classify(scene, observeCams, predictCams, newCams) {
    return scatter(scene).map(function (p) {
      let state = "unknown";
      if (observeCams.some(function (c) { return visible(scene, c, p); })) state = "observed";
      else if (newCams.some(function (c) { return visible(scene, c, p); })) state = "newly";
      else if (predictCams.some(function (c) { return visible(scene, c, p); })) state = "predicted";
      return { x: p.x, y: p.y, r: p.r, state: state };
    });
  }

  // ------------------------------------------------------------------ svg
  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function drawPoints(g, pts, states) {
    pts.forEach(function (p) {
      if (states && states.indexOf(p.state) < 0) return;
      el("circle", {
        cx: p.x.toFixed(1), cy: p.y.toFixed(1),
        r: (p.state === "unknown" ? p.r * 0.8 : p.r).toFixed(2),
        fill: COLORS[p.state],
        "fill-opacity": p.state === "unknown" ? 0.75 : 0.95,
      }, g);
    });
  }

  function drawFrustum(g, cam, opts) {
    opts = opts || {};
    const len = opts.len || 46;
    const half = Math.min(cam.fov, 100) / 2;
    const a0 = ((cam.a - half) * Math.PI) / 180;
    const a1 = ((cam.a + half) * Math.PI) / 180;
    const color = opts.color || COLORS.ink;
    const p = [
      cam.x, cam.y,
      cam.x + Math.cos(a0) * len, cam.y + Math.sin(a0) * len,
      cam.x + Math.cos(a1) * len, cam.y + Math.sin(a1) * len,
    ];
    const grp = el("g", { class: "frustum" + (opts.cls ? " " + opts.cls : "") }, g);
    el("polygon", {
      points: p[0] + "," + p[1] + " " + p[2] + "," + p[3] + " " + p[4] + "," + p[5],
      fill: color, "fill-opacity": opts.fillOpacity == null ? 0.1 : opts.fillOpacity,
      stroke: color, "stroke-width": opts.width || 1.4, "stroke-linejoin": "round",
      "stroke-dasharray": opts.dashed ? "4 3" : "none",
    }, grp);
    el("circle", { cx: cam.x, cy: cam.y, r: opts.dot || 4, fill: color }, grp);
    if (opts.label) {
      const lx = cam.x - Math.cos((cam.a * Math.PI) / 180) * 13;
      const ly = cam.y - Math.sin((cam.a * Math.PI) / 180) * 13;
      el("circle", { cx: lx, cy: ly, r: 8, fill: "#fff", stroke: color, "stroke-width": 1.2 }, grp);
      const t = el("text", {
        x: lx, y: ly + 3.6, "text-anchor": "middle", "font-size": 10,
        "font-family": "Google Sans, Noto Sans, sans-serif", fill: color, "font-weight": 700,
      }, grp);
      t.textContent = opts.label;
    }
    return grp;
  }

  function drawTrajectory(g, pts, n) {
    const used = pts.slice(0, n == null ? pts.length : n);
    if (used.length < 2) return;
    el("polyline", {
      points: used.map(function (p) { return p.join(","); }).join(" "),
      fill: "none", stroke: COLORS.ink, "stroke-width": 1.6,
      "stroke-dasharray": "5 4", "stroke-linecap": "round", "stroke-opacity": 0.75,
    }, g);
    used.forEach(function (p, i) {
      el("circle", { cx: p[0], cy: p[1], r: i === used.length - 1 ? 3.4 : 2.4, fill: COLORS.ink, "fill-opacity": 0.8 }, g);
    });
  }

  function clear(svg) { while (svg.firstChild) svg.removeChild(svg.firstChild); }

  // data-orient="portrait" turns the 400x250 plan by 90 degrees (viewBox 250x400).
  function sceneGroup(svg, dy) {
    if (svg.getAttribute("data-orient") === "portrait") {
      return el("g", { transform: "translate(250,0) rotate(90)" }, svg);
    }
    return el("g", { transform: "translate(0," + (dy || 0) + ")" }, svg);
  }

  function fov360(p, r) { return { x: p[0], y: p[1], a: 0, fov: 360, r: r }; }

  // ------------------------------------------------------------- drawings
  const DRAW = {
    "teaser-observe": function (svg) {
      const s = SCENES.indoor;
      const g = sceneGroup(svg);
      drawPoints(g, classify(s, s.start, [], []));
      drawFrustum(g, { x: s.start[0].x, y: s.start[0].y, a: -20, fov: 70 }, { color: COLORS.observed, len: 36 });
    },
    "teaser-predict": function (svg) {
      const s = SCENES.indoor;
      const g = sceneGroup(svg);
      drawPoints(g, classify(s, s.start, [s.candidates[0]], []));
      drawFrustum(g, s.candidates[1], { color: COLORS.ink, dashed: true, fillOpacity: 0.03, len: 34, dot: 3 });
      drawFrustum(g, s.candidates[3], { color: COLORS.ink, dashed: true, fillOpacity: 0.03, len: 34, dot: 3 });
      drawFrustum(g, s.candidates[0], { color: COLORS.predicted, len: 44 });
    },
    "teaser-explore": function (svg) {
      const s = SCENES.indoor;
      const g = sceneGroup(svg);
      drawPoints(g, classify(s, s.start, [], [s.candidates[0]]));
      drawTrajectory(g, s.trajectory, 3);
      drawFrustum(g, s.candidates[0], { color: COLORS.newly, len: 44 });
    },
    "indoor-result": function (svg) { resultPlaceholder(svg, SCENES.indoor); },
    "outdoor-result": function (svg) { resultPlaceholder(svg, SCENES.outdoor); },
  };

  function resultPlaceholder(svg, s) {
    const g = sceneGroup(svg, 25);
    const g2 = el("g", { opacity: 0.55 }, g);
    drawPoints(g2, classify(s, [], [], []));
    drawTrajectory(g2, s.trajectory);
    const play = el("g", { transform: "translate(200,150)" }, svg);
    el("circle", { r: 30, fill: "#fff", "fill-opacity": 0.92, stroke: COLORS.ink, "stroke-opacity": 0.25 }, play);
    el("path", { d: "M-8,-12 L14,0 L-8,12 Z", fill: COLORS.ink, "fill-opacity": 0.8 }, play);
  }

  // ------------------------------------------------------------------ API
  function render(svg, name, opts) {
    const fn = DRAW[name || svg.getAttribute("data-illus")];
    if (!fn) return;
    clear(svg);
    fn(svg, opts);
  }

  window.Seen2MapIllus = {
    render: render,
    renderAll: function (root) {
      (root || document).querySelectorAll("svg[data-illus]").forEach(function (svg) {
        render(svg, svg.getAttribute("data-illus"));
      });
    },
    COLORS: COLORS,
  };
})();
