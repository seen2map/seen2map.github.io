/*
 * Seen2Map page logic: fills content from config.js, swaps placeholders for
 * real media when paths are configured, and drives the interactive sections.
 * The 3D viewer lives in explore3d.js (ES module).
 */
(function () {
  "use strict";

  const CFG = window.SEEN2MAP_CONFIG || {};
  const Illus = window.Seen2MapIllus;
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function h(tag, attrs, html) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // ------------------------------------------------------------ header
  function renderHeader() {
    const p = CFG.paper || {};
    const name = p.projectName || "Seen2Map";
    $('[data-bind="projectName"]').textContent = name;

    const titleEl = $('[data-bind="fullTitle"]');
    if (p.fullTitle) {
      const prefix = name + ":";
      const subtitle = p.fullTitle.indexOf(prefix) === 0 ? p.fullTitle.slice(prefix.length).trim() : p.fullTitle;
      titleEl.textContent = subtitle;
      document.title = p.fullTitle;
    } else {
      titleEl.innerHTML = '<span class="muted">[Full paper title &mdash; to be confirmed]</span>';
    }

    const venueEl = $('[data-bind="venue"]');
    if (p.venue) { venueEl.textContent = p.venue; venueEl.hidden = false; }

    const envelope = '<svg class="envelope" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.8 6.6l8.2 6.4 8.2-6.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    let anyEqual = false, anyCorresponding = false;
    const authors = (p.authors || []).map(function (a) {
      anyEqual = anyEqual || !!a.equal;
      anyCorresponding = anyCorresponding || !!a.corresponding;
      const sup = (a.affiliations || []).join(",") + (a.equal ? "*" : "");
      const name = a.url ? '<a href="' + esc(a.url) + '">' + esc(a.name) + "</a>" : esc(a.name);
      let mark = "";
      if (a.corresponding) {
        mark = a.email
          ? '<a class="corr" href="mailto:' + esc(a.email) + '" title="Corresponding author" aria-label="Email corresponding author">' + envelope + "</a>"
          : '<span class="corr" title="Corresponding author" aria-label="Corresponding author">' + envelope + "</span>";
      }
      return '<span class="author">' + name + (sup ? "<sup>" + sup + "</sup>" : "") + mark + "</span>";
    });
    $('[data-bind="authors"]').innerHTML = authors.join("") +
      (p.authorsArePlaceholder ? ' <span class="tag">Placeholder</span>' : "");

    let affils = (p.affiliations || []).map(function (a, i) {
      return '<span class="affil"><sup>' + (i + 1) + "</sup>" + esc(a) + "</span>";
    }).join("");
    const notes = [];
    if (anyEqual) notes.push("<span>* Equal contribution</span>");
    if (anyCorresponding) notes.push('<span class="corr-note">' + envelope + "Corresponding author</span>");
    if (notes.length) affils += '<div class="author-notes">' + notes.join("") + "</div>";
    $('[data-bind="affiliations"]').innerHTML = affils;
    $('[data-bind="authors"]').hidden = !authors.length;
    $('[data-bind="affiliations"]').hidden = !affils;

    const links = CFG.links || {};
    const missing = [];
    $$("[data-link]").forEach(function (btn) {
      const key = btn.getAttribute("data-link");
      const url = links[key];
      if (url) {
        btn.href = url;
        if (/^https?:/.test(url)) { btn.target = "_blank"; btn.rel = "noopener"; }
      } else {
        btn.classList.add("is-disabled");
        btn.setAttribute("aria-disabled", "true");
        btn.title = "Coming Soon";
        missing.push(btn.textContent.trim());
      }
    });
    if (missing.length) {
      $('[data-bind="links"]').after(h("p", { class: "links-note" }, esc(missing.join(", ")) + ": Coming Soon"));
    }
  }

  // ------------------------------------------------------- visibility
  function applySectionVisibility() {
    const sections = CFG.sections || {};
    const dev = /[?&]dev=1\b/.test(location.search);
    $$("[data-section]").forEach(function (sec) {
      const key = sec.getAttribute("data-section");
      const on = key === "limitations" ? sections.limitations === true || dev : sections[key] !== false;
      if (!on) sec.remove();
    });
  }

  // ------------------------------------------------------- media slots
  function videoHTML(src, poster) {
    return '<video autoplay muted loop playsinline preload="metadata"' +
      (poster ? ' poster="' + esc(poster) + '"' : "") +
      '><source src="' + esc(src) + '" type="video/mp4"></video>';
  }

  function applyMedia() {
    const media = CFG.media || {};
    $$("[data-media]").forEach(function (slot) {
      const m = media[slot.getAttribute("data-media")];
      if (!m) return;
      if (m.scenes && m.scenes.length) {
        setupGallery(slot, slot.getAttribute("data-media"), m.scenes);
      } else if (m.youtube) {
        slot.innerHTML = '<iframe src="' + esc(m.youtube) + '" title="Seen2Map video" allowfullscreen loading="lazy"></iframe>';
      } else if (m.video) {
        slot.innerHTML = videoHTML(m.video, m.poster);
      } else if (m.image) {
        slot.innerHTML = '<img src="' + esc(m.image) + '" alt="" loading="lazy">';
      } else if (m.poster) {
        slot.innerHTML = '<img src="' + esc(m.poster) + '" alt="" loading="lazy">';
      } else {
        return;
      }
      slot.classList.add("has-media");
      const legend = $('[data-placeholder-legend="' + slot.getAttribute("data-media") + '"]');
      if (legend) legend.hidden = true;
    });
  }

  // Scene gallery: "All" plays every scene once in turn, a single scene loops.
  function setupGallery(slot, key, scenes) {
    const select = $('[data-gallery-select="' + key + '"]');
    slot.innerHTML = '<video muted playsinline autoplay preload="auto"></video>';
    const video = $("video", slot);
    let mode = "all";
    let index = 0;

    function play(i) {
      index = i;
      const s = scenes[i];
      video.loop = mode !== "all";
      video.poster = s.poster || "";
      video.src = s.video;
      video.setAttribute("aria-label", s.name);
      const p = video.play();
      if (p && p.catch) p.catch(function () {});
    }

    video.addEventListener("ended", function () {
      if (mode === "all") play((index + 1) % scenes.length);
    });

    if (select) {
      select.innerHTML = '<option value="all">All scenes</option>' +
        scenes.map(function (s, i) { return '<option value="' + i + '">' + esc(s.name) + "</option>"; }).join("");
      select.addEventListener("change", function () {
        mode = select.value === "all" ? "all" : "one";
        play(mode === "all" ? 0 : Number(select.value));
      });
    }
    play(0);
  }

  // Teaser panels are tall on desktop (portrait plan) and wide on mobile.
  function setupTeaser() {
    const mq = window.matchMedia("(max-width: 768px)");
    function draw() {
      $$('svg[data-illus^="teaser-"]').forEach(function (svg) {
        const portrait = !mq.matches;
        svg.setAttribute("data-orient", portrait ? "portrait" : "landscape");
        svg.setAttribute("viewBox", portrait ? "0 0 250 400" : "0 0 400 250");
        Illus.render(svg);
      });
    }
    if (mq.addEventListener) mq.addEventListener("change", draw);
    draw();
  }

  // ------------------------------------------------------------- tabs
  function bindTabs(name, onChange) {
    const group = $('[data-tabs="' + name + '"]');
    if (!group) return;
    group.addEventListener("click", function (e) {
      const btn = e.target.closest(".tab");
      if (!btn) return;
      $$(".tab", group).forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      onChange(btn.getAttribute("data-value"));
    });
  }

  // -------------------------------------------------------- prediction
  // Real cases: Indoor/Outdoor tabs, one chip per case, four aligned 800x600 images.
  const predState = { domain: "indoor", index: 0 };

  function renderDepthLegend(depth) {
    const ticks = [];
    for (let v = 0; v <= depth.max; v += depth.step) {
      ticks.push('<span style="left:' + (100 * v / depth.max) + '%">' + v + "</span>");
    }
    return '<div class="dl-bar"><div class="dl-grad"></div><div class="dl-ticks">' + ticks.join("") + "</div>" +
      '<div class="dl-title">Depth (' + esc(depth.unit) + "): near &rarr; far</div></div>" +
      '<div class="dl-none"><i></i>No surface in range</div>';
  }

  function renderPrediction(domain) {
    const grid = $(".pred-grid");
    const P = CFG.prediction && CFG.prediction[domain];
    if (!grid || !P) return;
    if (domain !== predState.domain) predState.index = 0;
    predState.domain = domain;
    const i = predState.index;
    const c = P.cases[i];
    const base = "static/images/prediction/" + domain + "/case_" + String(i + 1).padStart(3, "0") + "/";

    const chips = $("[data-pred-cases]");
    chips.innerHTML = P.cases.map(function (k, j) {
      return '<button class="chip' + (j === i ? " is-active" : "") + '" data-i="' + j + '">' +
        esc(k.scene) + " &middot; step " + k.step + "</button>";
    }).join("");

    $$(".pred-cell", grid).forEach(function (el) { el.remove(); });
    const overlayOn = $("[data-pred-overlay]").checked;
    [["partial_scene", "Partial Scene"], ["candidate_view", "Candidate View"],
     ["predicted_depth", "Predicted Depth"], ["ground_truth", "Ground Truth"]].forEach(function (p) {
      let html = '<img src="' + base + p[0] + '.png" width="800" height="600" alt="' + esc(p[1] + ", " + c.scene + ", step " + c.step) + '">';
      if (p[0] === "predicted_depth") {
        html += '<img class="pred-overlay" src="' + base + 'predicted_region_overlay.png" alt=""' + (overlayOn ? "" : " hidden") + ">";
      }
      grid.appendChild(h("div", { class: "pred-cell", "data-label": p[1] }, html));
    });

    $("[data-pred-caption]").innerHTML = esc(P.dataset) + " &middot; " + esc(c.scene) + " &middot; step " + c.step +
      " &middot; " + c.unknown + "% of the candidate's rays pass through unobserved space";
    $("[data-pred-legend]").innerHTML = renderDepthLegend(P.depth);
  }

  function setupPrediction() {
    const chips = $("[data-pred-cases]");
    if (!chips) return;
    chips.addEventListener("click", function (e) {
      const b = e.target.closest(".chip");
      if (!b) return;
      predState.index = Number(b.getAttribute("data-i"));
      renderPrediction(predState.domain);
    });
    $("[data-pred-overlay]").addEventListener("change", function (e) {
      $$(".pred-overlay").forEach(function (o) { o.hidden = !e.target.checked; });
    });
    renderPrediction("indoor");
    bindTabs("prediction", renderPrediction);
  }

  // --------------------------------------------------------------- NBV
  // Looking Ahead: one real planning state; candidate bars, overview and the two views are linked.
  function setupNBV() {
    const DATA = window.SEEN2MAP_NBV;
    const stage = $("[data-nbv-stage]");
    if (!DATA || !stage) return;
    const st = { domain: "indoor", state: 0, cand: null };
    const nextBox = $("[data-nbv-next]");

    function poly(pts) { return pts.map(function (p) { return p[0] + "," + p[1]; }).join(" "); }
    function frustumSVG(f, cls) {
      const a = f[0], c = f.slice(1);
      return '<g class="' + cls + '"><polygon points="' + poly(c) + '"/>' +
        c.map(function (p) { return '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + p[0] + '" y2="' + p[1] + '"/>'; }).join("") +
        '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="7"/></g>';
    }

    function renderState() {
      const S = DATA[st.domain][st.state];
      const c = S.candidates.find(function (k) { return k.id === st.cand; }) || S.candidates[0];
      const showNext = nextBox.checked && c.next && c.hasNext;

      $("[data-nbv-states]").innerHTML = DATA[st.domain].map(function (s, j) {
        return '<button class="chip' + (j === st.state ? " is-active" : "") + '" data-i="' + j + '">' +
          esc(s.scene) + " &middot; step " + s.step + "</button>";
      }).join("");

      stage.innerHTML =
        '<img src="' + S.dir + 'scene_base.png" width="1600" height="900" alt="Partial map of ' + esc(S.scene) + ' at step ' + S.step + '">' +
        (showNext ? '<img class="nbv-layer" src="' + S.dir + c.id + '_next_new_layer.png" alt="">' : "") +
        '<img class="nbv-layer" src="' + S.dir + c.id + '_new_layer.png" alt="">' +
        '<svg class="nbv-svg" viewBox="0 0 1600 900" aria-hidden="true">' +
        (showNext ? frustumSVG(c.next, "fr fr-next") : "") +
        frustumSVG(c.frustum, "fr fr-active") + "</svg>";
      $("[data-nbv-next-legend]").hidden = !showNext;

      const max = Math.max.apply(null, S.candidates.map(function (k) { return k.gain; }));
      const sorted = S.candidates.slice().sort(function (x, y) { return x.rank - y.rank; });
      $("[data-nbv-bars]").innerHTML = sorted.map(function (k) {
        return '<button class="nbv-bar' + (k.id === c.id ? " is-active" : "") + (k.eligible ? "" : " is-off") + '" data-c="' + k.id + '">' +
          '<span class="nb-id">' + k.id + (k.selected ? " &#9733;" : "") + "</span>" +
          '<span class="nb-track"><i class="nb-two" style="width:' + (100 * k.gain / max).toFixed(1) + '%"></i>' +
          '<i class="nb-one" style="width:' + (100 * k.oneStep / max).toFixed(1) + '%"></i></span>' +
          '<span class="nb-val">' + Math.round(k.gain) + "</span></button>";
      }).join("");

      $$("[data-nbv-label]").forEach(function (e) { e.textContent = c.id; });
      $("[data-nbv-depth]").innerHTML = '<img src="' + S.dir + c.id + '_pred_depth.png" width="800" height="600" alt="Predicted depth of candidate ' + c.id + '">';
      $("[data-nbv-novel]").innerHTML = '<img src="' + S.dir + c.id + '_new_in_view.png" width="800" height="600" alt="Predicted new coverage of candidate ' + c.id + '">';

      const n = S.candidates.length;
      let cap = esc(S.dataset) + " &middot; " + esc(S.scene) + " &middot; step " + S.step + " &middot; " + c.id + ": rank " + c.rank + " of " + n;
      if (c.selected) cap += " &middot; <b>&#9733; chosen next view</b>";
      else if (!c.eligible) cap += " &middot; already visited, not eligible";
      $("[data-nbv-caption]").innerHTML = cap;
      $("[data-nbv-legend]").innerHTML = renderDepthLegend({ max: S.depth.max, step: S.depth.max > 20 ? 10 : 2, unit: S.depth.unit }) +
        '<div class="dl-none"><i style="background:#269D7B"></i>New coverage</div>' +
        '<div class="dl-none"><i style="background:#E3E6EA"></i>Nothing new</div>';
    }

    function selectState(domain, i) {
      st.domain = domain; st.state = i;
      st.cand = DATA[domain][i].selected;
      renderState();
    }

    $("[data-nbv-states]").addEventListener("click", function (e) {
      const b = e.target.closest(".chip");
      if (b) selectState(st.domain, Number(b.getAttribute("data-i")));
    });
    $("[data-nbv-bars]").addEventListener("click", function (e) {
      const b = e.target.closest(".nbv-bar");
      if (b) { st.cand = b.getAttribute("data-c"); renderState(); }
    });
    nextBox.addEventListener("change", renderState);
    bindTabs("nbv-domain", function (d) { selectState(d, 0); });
    selectState("indoor", 0);
  }

  // ----------------------------------------------------- results table
  // Paper Table 1: grouped header (domain → AUC / Coverage → metric), best bold, second underlined.
  function renderResultsTable() {
    const table = $('[data-bind="results-table"]');
    const T = CFG.resultsTable;
    if (!table || !T) return;

    // Rank each column: best and second-best among reported values.
    const rank = T.groups.map(function (_, g) {
      return T.columns[g].map(function (_, c) {
        const vals = T.rows.map(function (r) { return r.values[g][c]; })
          .filter(function (v) { return v != null; })
          .sort(function (a, b) { return b - a; })
          .filter(function (v, i, arr) { return arr.indexOf(v) === i; });
        return { best: vals[0], second: vals[1] };
      });
    });

    let head = '<thead><tr><th rowspan="3" class="col-method">Method</th>';
    T.groups.forEach(function (g) {
      head += '<th colspan="6" class="grp">' + esc(g.label) + '<span class="grp-note">' + esc(g.note) + "</span></th>";
    });
    head += "</tr><tr>";
    T.groups.forEach(function () {
      head += '<th colspan="3" class="metric-grp grp-start">AUC &uarr;</th><th colspan="3" class="metric-grp">Coverage &uarr;</th>';
    });
    head += "</tr><tr>";
    T.groups.forEach(function (g, gi) {
      T.columns[gi].forEach(function (c, ci) {
        const label = c.replace(/^(AUC|Cov)@/, "@");
        head += "<th" + (ci === 0 ? ' class="grp-start"' : "") + ">" + esc(label) + "</th>";
      });
    });
    head += "</tr></thead>";

    const body = "<tbody>" + T.rows.map(function (r) {
      let tr = "<tr" + (r.ours ? ' class="is-ours"' : "") + '><th scope="row" class="col-method">' +
        esc(r.method) + (r.dagger ? "<sup>&dagger;</sup>" : "") + "</th>";
      T.groups.forEach(function (_, gi) {
        r.values[gi].forEach(function (v, ci) {
          const k = rank[gi][ci];
          const cls = [ci === 0 ? "grp-start" : "", v === k.best ? "best" : v === k.second ? "second" : "", v == null ? "na" : ""]
            .filter(Boolean).join(" ");
          tr += "<td" + (cls ? ' class="' + cls + '"' : "") + ">" + (v == null ? "&ndash;" : v.toFixed(3)) + "</td>";
        });
      });
      return tr + "</tr>";
    }).join("") + "</tbody>";

    table.innerHTML = head + body;
  }

  // ----------------------------------------------------------- bibtex
  function setupCopy() {
    $$("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const text = document.getElementById(btn.getAttribute("data-copy")).textContent;
        const done = function () {
          btn.textContent = "Copied";
          setTimeout(function () { btn.textContent = "Copy"; }, 1600);
        };
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
      });
    });
  }

  // -------------------------------------------------------------- init
  document.addEventListener("DOMContentLoaded", function () {
    applySectionVisibility();
    renderHeader();
    Illus.renderAll();
    setupTeaser();
    setupPrediction();
    setupNBV();
    renderResultsTable();
    applyMedia();
    setupCopy();
  });
})();
