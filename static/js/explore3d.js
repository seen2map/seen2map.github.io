/*
 * Interactive 3D Exploration: replays a real Seen2Map episode as point clouds.
 * Data: static/data/explore/ (built by tools/build_explore_data.py from _source/3d_exploration).
 *   observed.bin       x,y,z uint16 | r,g,b uint8 | first_step uint16   (11 B, little-endian)
 *   predicted_sXXX.bin x,y,z uint16 | confidence uint8                  (7 B), one file per keyframe
 *   gt_context.bin     x,y,z uint16                                     (6 B)
 * Positions are quantized to the scene bbox; the Points objects carry the bbox as scale/offset.
 */
import * as THREE from "./vendor/three.module.min.js";
import { OrbitControls } from "./vendor/OrbitControls.js";

const BASE = "static/data/explore/";
const COL = { predicted: new THREE.Color("#D6247F"), trajectory: 0xe8710a, gt: new THREE.Color("#8d96a3"), frustum: 0x2b2f36 };
const EPISODE_SECONDS = 13; // playback length of a whole episode

const root = document.getElementById("viewer");
if (root) init();

// ------------------------------------------------------------------ shaders
const VERT = /* glsl */ `
  attribute vec3 rgb;
  attribute float alpha;
  uniform float uSize;
  uniform float uProj;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * uProj / -mv.z, 1.0, 48.0);
    vColor = rgb;
    vAlpha = alpha;
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uUseColor;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    if (dot(d, d) > 0.25) discard;
    vec3 c = mix(uColor, vColor, uUseColor);
    gl_FragColor = vec4(c, uOpacity * vAlpha);
  }`;

function pointsMaterial(opts) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: !!opts.transparent,
    depthWrite: !opts.transparent,
    uniforms: {
      uSize: { value: opts.size },
      uProj: { value: 500 },
      uColor: { value: opts.color || new THREE.Color(1, 1, 1) },
      uUseColor: { value: opts.useColor ? 1 : 0 },
      uOpacity: { value: opts.opacity == null ? 1 : opts.opacity },
    },
  });
}

// ------------------------------------------------------------------ decoding
function bboxObject(points, sj) {
  const mn = sj.bbox_min, mx = sj.bbox_max;
  points.scale.set(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
  points.position.set(mn[0], mn[1], mn[2]);
  points.frustumCulled = false;
  return points;
}

// Observed points are sorted by first_step so that "observed up to step t" is a draw range.
function decodeObserved(buf, n, steps) {
  const dv = new DataView(buf);
  const counts = new Uint32Array(steps + 2);
  for (let i = 0; i < n; i++) counts[dv.getUint16(i * 11 + 9, true) + 1]++;
  for (let s = 1; s < counts.length; s++) counts[s] += counts[s - 1]; // counts[s] = #points with first_step < s
  const upTo = new Uint32Array(steps + 1);
  for (let s = 0; s <= steps; s++) upTo[s] = counts[s + 1];
  const next = counts.slice();
  const pos = new Uint16Array(n * 3), rgb = new Uint8Array(n * 3), alpha = new Float32Array(n).fill(1);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < n; i++) {
    const o = i * 11, j = next[dv.getUint16(o + 9, true)]++;
    pos[j * 3] = dv.getUint16(o, true);
    pos[j * 3 + 1] = dv.getUint16(o + 2, true);
    pos[j * 3 + 2] = dv.getUint16(o + 4, true);
    rgb[j * 3] = bytes[o + 6];
    rgb[j * 3 + 1] = bytes[o + 7];
    rgb[j * 3 + 2] = bytes[o + 8];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3, true));
  g.setAttribute("rgb", new THREE.BufferAttribute(rgb, 3, true));
  g.setAttribute("alpha", new THREE.BufferAttribute(alpha, 1));
  return { geometry: g, upTo };
}

function decodeSimple(buf, n, stride, hasConf) {
  const dv = new DataView(buf);
  const pos = new Uint16Array(n * 3), alpha = new Float32Array(n), rgb = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o = i * stride;
    pos[i * 3] = dv.getUint16(o, true);
    pos[i * 3 + 1] = dv.getUint16(o + 2, true);
    pos[i * 3 + 2] = dv.getUint16(o + 4, true);
    alpha[i] = hasConf ? 0.35 + 0.65 * (dv.getUint8(o + 6) / 255) : 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3, true));
  g.setAttribute("rgb", new THREE.BufferAttribute(rgb, 3, true));
  g.setAttribute("alpha", new THREE.BufferAttribute(alpha, 1));
  return g;
}

async function fetchBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.arrayBuffer();
}

const cache = new Map();
async function loadScene(domain, id) {
  const key = domain + "/" + id;
  if (cache.has(key)) return cache.get(key);
  const dir = BASE + key + "/";
  const p = (async function () {
    const sj = await (await fetch(dir + "scene.json")).json();
    const c = sj.counts;
    const [obs, gt, ...preds] = await Promise.all(
      [fetchBuf(dir + "observed.bin"), c.gt_context ? fetchBuf(dir + "gt_context.bin") : null].concat(
        sj.keyframes.map(function (k) { return fetchBuf(dir + "predicted_s" + String(k).padStart(3, "0") + ".bin"); })
      )
    );
    return {
      sj: sj,
      observed: decodeObserved(obs, c.observed, sj.steps),
      gt: gt ? decodeSimple(gt, c.gt_context, 6, false) : null,
      predicted: preds.map(function (b, i) { return decodeSimple(b, c.predicted[String(sj.keyframes[i])], 7, true); }),
    };
  })();
  cache.set(key, p);
  p.catch(function () { cache.delete(key); });
  return p;
}

// ------------------------------------------------------------------ viewer
function init() {
  const $ = function (s) { return document.querySelector(s); };
  const msg = root.querySelector("[data-x3d-msg]");
  const stepEl = root.querySelector("[data-x3d-step]");
  const covEl = root.querySelector("[data-x3d-cov]");
  const slider = $("#viewer-slider");
  const select = $("#viewer-scene");
  const playBtn = $("#viewer-play");
  const maxEl = $("[data-x3d-max]");
  const layerBoxes = Array.from(document.querySelectorAll('#interactive input[data-layer]'));

  function showMsg(text) { msg.textContent = text || ""; msg.hidden = !text; }

  if (location.protocol === "file:") {
    showMsg("The 3D viewer needs the page to be served over http (for example: python -m http.server).");
    return;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    showMsg("WebGL is not available in this browser.");
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  root.insertBefore(renderer.domElement, root.firstChild);

  const scene3 = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.01, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true;

  const state = { domain: "indoor", index: 0, step: 0, data: null, group: null, playing: false, visible: false, dirty: true, token: 0, acc: 0, last: 0 };
  let index = null;

  // --- render loop (only while visible and something changes)
  function requestRender() { state.dirty = true; }
  controls.addEventListener("change", requestRender);

  function frame(t) {
    requestAnimationFrame(frame);
    if (!state.visible) { state.last = t; return; }
    const dt = Math.min(0.1, (t - (state.last || t)) / 1000);
    state.last = t;
    if (state.playing && state.data) {
      const T = state.data.sj.steps;
      state.acc += dt * T / EPISODE_SECONDS;
      if (state.acc >= 1) {
        const n = Math.floor(state.acc);
        state.acc -= n;
        setStep(Math.min(T, state.step + n));
        if (state.step >= T) setPlaying(false);
      }
    }
    controls.update();
    if (state.dirty) {
      state.dirty = false;
      renderer.render(scene3, camera);
    }
  }
  requestAnimationFrame(frame);

  function resize() {
    const w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const proj = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    scene3.traverse(function (o) { if (o.material && o.material.uniforms && o.material.uniforms.uProj) o.material.uniforms.uProj.value = proj; });
    requestRender();
  }
  new ResizeObserver(resize).observe(root);

  new IntersectionObserver(function (entries) {
    state.visible = entries[0].isIntersecting;
    if (state.visible && !state.data && index) selectScene(state.domain, state.index);
    if (state.visible) requestRender();
  }, { rootMargin: "200px" }).observe(root);

  // --- build the three.js objects of one scene
  function build(data) {
    const sj = data.sj;
    const mn = new THREE.Vector3().fromArray(sj.bbox_min), mx = new THREE.Vector3().fromArray(sj.bbox_max);
    const diag = mn.distanceTo(mx);
    const g = new THREE.Group();

    const gt = data.gt ? bboxObject(new THREE.Points(data.gt, pointsMaterial({ size: sj.gt_context_voxel_size * 1.4, color: COL.gt, opacity: 0.22, transparent: true })), sj) : null;
    if (gt) { gt.renderOrder = 0; g.add(gt); }

    const obs = bboxObject(new THREE.Points(data.observed.geometry, pointsMaterial({ size: sj.voxel_size * 1.7, useColor: true })), sj);
    obs.renderOrder = 1;
    g.add(obs);

    const preds = data.predicted.map(function (geo) {
      const p = bboxObject(new THREE.Points(geo, pointsMaterial({ size: sj.predicted_cell_size * 0.6, color: COL.predicted, opacity: 0.75, transparent: true })), sj);
      p.renderOrder = 2;
      p.visible = false;
      g.add(p);
      return p;
    });

    const tPos = new Float32Array(sj.trajectory.length * 3);
    sj.trajectory.forEach(function (e, i) { tPos.set(e.position, i * 3); });
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3));
    const traj = new THREE.Group();
    const line = new THREE.Line(tGeo, new THREE.LineBasicMaterial({ color: COL.trajectory, transparent: true, opacity: 0.95 }));
    line.frustumCulled = false;
    traj.add(line);
    const knots = new THREE.Points(tGeo, new THREE.PointsMaterial({ color: COL.trajectory, size: 4, sizeAttenuation: false }));
    knots.frustumCulled = false;
    traj.add(knots);

    // current camera: frustum outline (vertical fov, aspect from the sensor)
    const d = diag * 0.035;
    const hh = Math.tan(THREE.MathUtils.degToRad(sj.camera_fov_deg / 2)) * d, hw = hh * (sj.camera_aspect || 16 / 9);
    const c = [[-hw, -hh, -d], [hw, -hh, -d], [hw, hh, -d], [-hw, hh, -d]];
    const seg = [];
    c.forEach(function (p, i) { seg.push(0, 0, 0, p[0], p[1], p[2]); const q = c[(i + 1) % 4]; seg.push(p[0], p[1], p[2], q[0], q[1], q[2]); });
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
    const frustum = new THREE.LineSegments(fGeo, new THREE.LineBasicMaterial({ color: COL.frustum }));
    const dot = new THREE.Mesh(new THREE.SphereGeometry(diag * 0.006, 12, 8), new THREE.MeshBasicMaterial({ color: COL.trajectory }));
    frustum.add(dot);
    traj.add(frustum);
    traj.renderOrder = 3;
    g.add(traj);

    // Radius of the final observed map around the view target (95th percentile, robust to stray points).
    const P = data.observed.geometry.attributes.position.array, tgt = sj.default_view.target, dists = [];
    const sx = mx.x - mn.x, sy = mx.y - mn.y, sz = mx.z - mn.z;
    for (let i = 0; i < P.length; i += 3 * 37) {
      const x = mn.x + (P[i] / 65535) * sx - tgt[0], y = mn.y + (P[i + 1] / 65535) * sy - tgt[1], z = mn.z + (P[i + 2] / 65535) * sz - tgt[2];
      dists.push(Math.sqrt(x * x + y * y + z * z));
    }
    dists.sort(function (a, b) { return a - b; });
    const radius = dists[Math.floor(dists.length * 0.95)] || diag / 2;

    return { group: g, obs: obs, preds: preds, gt: gt, traj: traj, line: line, knots: knots, frustum: frustum, diag: diag, radius: radius };
  }

  function disposeGroup() {
    if (!state.group) return;
    scene3.remove(state.group.group);
    state.group.group.traverse(function (o) { if (o.material) o.material.dispose(); });
    state.group = null;
  }

  function resetView() {
    if (!state.data) return;
    const v = state.data.sj.default_view;
    const diag = state.group.diag;
    camera.fov = v.fov_deg || 45;
    camera.near = diag * 0.002;
    camera.far = diag * 30;
    // Keep the authored viewing direction, but move in so the scene fills the frame.
    const target = new THREE.Vector3().fromArray(v.target);
    const dir = new THREE.Vector3().fromArray(v.position).sub(target).normalize();
    const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const hf = Math.atan(Math.tan(vf) * Math.max(camera.aspect, 0.5));
    const dist = (state.group.radius * 1.05) / Math.sin(Math.min(vf, hf));
    camera.position.copy(target).addScaledVector(dir, dist);
    controls.target.copy(target);
    camera.updateProjectionMatrix();
    controls.update();
    resize();
  }

  function applyLayers() {
    if (!state.group) return;
    const on = {};
    layerBoxes.forEach(function (b) { on[b.getAttribute("data-layer")] = b.checked; });
    state.group.obs.visible = on.observed;
    state.group.traj.visible = on.trajectory;
    if (state.group.gt) state.group.gt.visible = on.gt;
    state.showPred = on.predicted;
    setStep(state.step);
  }

  function setStep(s) {
    state.step = s;
    slider.value = s;
    if (!state.data) return;
    const sj = state.data.sj, G = state.group;
    G.obs.geometry.setDrawRange(0, state.data.observed.upTo[s]);
    let k = -1;
    sj.keyframes.forEach(function (kf, i) { if (kf <= s) k = i; });
    G.preds.forEach(function (p, i) { p.visible = !!state.showPred && i === k; });
    G.line.geometry.setDrawRange(0, s + 1);
    const pose = sj.trajectory[s];
    G.frustum.position.fromArray(pose.position);
    G.frustum.quaternion.fromArray(pose.quaternion);
    stepEl.textContent = s === sj.steps ? "Final · Step " + s : "Step " + s + " / " + sj.steps;
    covEl.textContent = "Coverage " + (100 * sj.coverage[s]).toFixed(1) + "%";
    requestRender();
  }

  function setPlaying(p) {
    state.playing = p;
    state.acc = 0;
    playBtn.classList.toggle("is-playing", p);
    playBtn.setAttribute("aria-label", p ? "Pause" : "Play");
  }

  async function selectScene(domain, i) {
    state.domain = domain;
    state.index = i;
    const entry = index[domain][i];
    const token = ++state.token;
    setPlaying(false);
    showMsg("Loading " + entry.scene_name + "…");
    let data;
    try {
      data = await loadScene(domain, entry.id);
    } catch (e) {
      if (token === state.token) showMsg("Could not load the 3D data (" + e.message + ").");
      return;
    }
    if (token !== state.token) return;
    disposeGroup();
    state.data = data;
    state.group = build(data);
    scene3.add(state.group.group);
    slider.max = data.sj.steps;
    maxEl.textContent = "Final · " + data.sj.steps;
    showMsg("");
    resetView();
    applyLayers();
    setStep(0);
    setPlaying(true);
  }

  function fillSelect() {
    select.innerHTML = index[state.domain].map(function (s, i) {
      return '<option value="' + i + '">' + s.scene_name + "</option>";
    }).join("");
    select.value = String(state.index);
  }

  // --- UI
  const tabs = document.querySelector('[data-tabs="viewer-domain"]');
  tabs.addEventListener("click", function (e) {
    const btn = e.target.closest(".tab");
    if (!btn || !index) return;
    tabs.querySelectorAll(".tab").forEach(function (b) {
      b.classList.toggle("is-active", b === btn);
      b.setAttribute("aria-selected", b === btn ? "true" : "false");
    });
    state.domain = btn.getAttribute("data-value");
    state.index = 0;
    fillSelect();
    selectScene(state.domain, 0);
  });
  select.addEventListener("change", function () { selectScene(state.domain, parseInt(select.value, 10)); });
  slider.addEventListener("input", function () { setPlaying(false); setStep(parseInt(slider.value, 10)); });
  layerBoxes.forEach(function (b) { b.addEventListener("change", applyLayers); });
  playBtn.addEventListener("click", function () {
    if (!state.data) return;
    if (state.playing) return setPlaying(false);
    if (state.step >= state.data.sj.steps) setStep(0);
    setPlaying(true);
  });
  $("#viewer-reset").addEventListener("click", resetView);

  fetch(BASE + "index.json")
    .then(function (r) { return r.json(); })
    .then(function (j) {
      index = j;
      fillSelect();
      if (state.visible) selectScene(state.domain, state.index);
    })
    .catch(function () { showMsg("Could not load the 3D scene list."); });

  // test hook
  window.__x3d = { state: state, setStep: setStep, camera: camera, controls: controls };
}
