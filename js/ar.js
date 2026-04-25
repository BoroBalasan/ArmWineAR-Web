// ArmWine AR — 8th Wall open-source + Three.js video plane

const TARGETS = [
  { id: "AramLabel",   shopUrl: "https://armwine.am" },
  { id: "PapLabel",    shopUrl: "https://armwine.am" },
  { id: "TigranLabel", shopUrl: "https://armwine.am" },
];

// ── Video URLs — Firebase Hosting /videos/ (same origin, no CORS, fast CDN) ──
// Files must be deployed as: /videos/AramLabel_Eng.mp4, /videos/AramLabel_Arm.mp4, etc.
function _videoUrl(targetId) {
  const sfx = currentLang === "hy" ? "Arm" : currentLang === "ru" ? "Rus" : "Eng";
  return `/videos/${targetId}_${sfx}.mp4`;
}

// ── Three.js setup ─────────────────────────────────────────────────────────────
let _renderer  = null;
let _scene     = null;
let _camera    = null;
let _plane     = null;
let _vidTex    = null;
let _vidAspect = 9 / 16; // portrait default; overridden by video metadata

// 8th Wall image targets have canonical pose in XZ plane (normal +Y, flat on ground).
// Three.js PlaneGeometry canonical pose is XY plane (normal +Z, facing camera).
// Multiplying by this pre-rotation converts Three.js reference to 8th Wall reference,
// so the 8th Wall quaternion correctly orients the plane in 3D space.
const _PRE_ROT = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // -90° around X

function _initThree() {
  const canvas = document.getElementById("ar-three");
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = Math.round(window.innerWidth  * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);

  _renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: false });
  _renderer.setPixelRatio(dpr);
  _renderer.setSize(window.innerWidth, window.innerHeight, false);
  _renderer.setClearColor(0x000000, 0);

  _scene = new THREE.Scene();

  // Camera stays at world origin (disableWorldTracking: true).
  // matrixAutoUpdate = false so we set matrices manually each frame.
  _camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 1000);
  _camera.updateProjectionMatrix(); // sets a usable default until 8th Wall intrinsics arrive
  _camera.matrixAutoUpdate = false;
  _camera.matrixWorld.identity();
  _camera.matrixWorldInverse.identity();

  const vidEl = document.getElementById("vidEl");
  vidEl.addEventListener("loadedmetadata", () => {
    if (vidEl.videoWidth && vidEl.videoHeight) {
      _vidAspect = vidEl.videoWidth / vidEl.videoHeight;
      console.log("[AR] video:", vidEl.videoWidth, "x", vidEl.videoHeight, "→ aspect:", _vidAspect.toFixed(3));
    }
  });

  _vidTex = new THREE.VideoTexture(vidEl);
  _vidTex.minFilter = THREE.LinearFilter;
  _vidTex.magFilter = THREE.LinearFilter;

  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({ map: _vidTex, side: THREE.DoubleSide });
  _plane = new THREE.Mesh(geo, mat);
  _plane.visible = false;
  _scene.add(_plane);

  // Render loop runs independently of 8th Wall's pipeline to avoid WebGL context conflicts
  (function _loop() {
    requestAnimationFrame(_loop);
    if (!_renderer || !_scene || !_camera) return;
    _vidTex.needsUpdate = true;
    _updatePlane();
    _renderer.render(_scene, _camera);
  })();

  console.log("[AR] Three.js ready");
}

// Camera intrinsics from 8th Wall = the actual phone camera projection matrix.
// Comes from processCpuResult.reality.intrinsics (16-element column-major array).
let _intrinsicsLogged = false;
function _updateCamera(cpuResult) {
  if (!_camera) return;
  const intrinsics = cpuResult?.reality?.intrinsics;
  if (!intrinsics) return;

  if (!_intrinsicsLogged) {
    _intrinsicsLogged = true;
    console.log("[AR] intrinsics received:", intrinsics.slice(0, 4).map(v => v.toFixed(3)).join(",") + "…");
  }
  _camera.projectionMatrix.fromArray(intrinsics);
  _camera.projectionMatrixInverse.copy(_camera.projectionMatrix).invert();
}

// ── Pose tracking ─────────────────────────────────────────────────────────────
let _pose = null;

function _updatePlane() {
  if (!_plane) return;
  if (!_pose) { _plane.visible = false; return; }

  const { position: p, rotation: r, scaledWidth: sw, scaledHeight: sh } = _pose;
  const planeH = (sh && sh > 0) ? sh : sw / _vidAspect;

  _plane.position.set(p.x, p.y, p.z);
  // Apply 8th Wall pose quaternion, then the coordinate-system pre-rotation
  _plane.quaternion.set(r.x, r.y, r.z, r.w).multiply(_PRE_ROT);
  _plane.scale.set(sw, planeH, 1);
  _plane.visible = true;
}

// ── Video playback ─────────────────────────────────────────────────────────────
let activeIdx  = -1;
let _lostTimer = null;
const LOST_GRACE = 1500;

function playClip(idx) {
  activeIdx = idx;
  const vid = document.getElementById("vidEl");
  const url = _videoUrl(TARGETS[idx].id);

  console.log("[AR] loading clip:", url);
  vid.onloadeddata = null; vid.onended = null;
  vid.pause(); vid.src = url; vid.muted = true; vid.load();

  vid.onloadeddata = function() {
    vid.play().then(() => { vid.muted = false; }).catch(() => {});
    _hideScanHint();
  };
  vid.onended = function() {
    if (activeIdx !== idx) return;
    vid.currentTime = 0;
    vid.play().catch(() => {});
  };
}

function stopClip() {
  activeIdx = -1; _pose = null;
  const vid = document.getElementById("vidEl");
  vid.onloadeddata = null; vid.onended = null;
  vid.pause(); vid.src = "";
  if (_plane) _plane.visible = false;
  _showScanHint();
}

function refreshClipLists() {
  if (activeIdx !== -1) playClip(activeIdx); // reload current video in new language
}

function _hideScanHint() { const e = document.getElementById("scanHint"); if (e) e.classList.add("hidden"); }
function _showScanHint() { const e = document.getElementById("scanHint"); if (e) e.classList.remove("hidden"); }

// ── 8th Wall image events ─────────────────────────────────────────────────────
const _seen = new Map();
function _once(key, fn) {
  if (_seen.has(key)) return;
  _seen.set(key, 1); setTimeout(() => _seen.delete(key), 200);
  fn();
}

function onFound(d) {
  const { name, position, rotation, scale, scaledWidth, scaledHeight } = d || {};
  if (!name) return;
  if (_lostTimer) { clearTimeout(_lostTimer); _lostTimer = null; }
  _once("F:" + name, () => {
    console.log("[AR] FOUND:", name, "sw:", scaledWidth, "sh:", scaledHeight,
                "pos:", JSON.stringify(position));
    const idx = TARGETS.findIndex(t => t.id === name);
    if (idx === -1) { console.warn("[AR] unknown target:", name); return; }
    if (position && rotation) _pose = { position, rotation, scale, scaledWidth, scaledHeight };
    if (activeIdx !== idx) playClip(idx);
  });
}

function onUpdated(d) {
  const { name, position, rotation, scale, scaledWidth, scaledHeight } = d || {};
  if (!name || !position || !rotation) return;
  const idx = TARGETS.findIndex(t => t.id === name);
  if (idx === activeIdx) _pose = { position, rotation, scale, scaledWidth, scaledHeight };
}

function onLost(d) {
  const { name } = d || {};
  if (!name) return;
  _once("L:" + name, () => {
    console.log("[AR] LOST:", name);
    const idx = TARGETS.findIndex(t => t.id === name);
    if (idx !== activeIdx) return;
    if (_lostTimer) clearTimeout(_lostTimer);
    _lostTimer = setTimeout(() => { _lostTimer = null; stopClip(); }, LOST_GRACE);
  });
}

// ── 8th Wall startup ───────────────────────────────────────────────────────────
async function startXR() {
  console.log("[AR] startXR — XR8:", !!window.XR8, "XrCtrl:", !!(window.XR8 && XR8.XrController));
  _initThree();

  let targetData = null;
  try {
    const results = await Promise.all(
      TARGETS.map(t => fetch("assets/targets/" + t.id + ".json").then(r => r.json()))
    );
    results.forEach(td => {
      if (td.imagePath && !td.imagePath.startsWith("http"))
        td.imagePath = new URL(td.imagePath, location.href).href;
    });
    targetData = results;
    console.log("[AR] targets loaded:", targetData.map(t => t.name).join(", "));
  } catch (e) { console.warn("[AR] target load error:", e.message); }

  if (targetData) {
    XR8.XrController.configure({
      imageTargetData: targetData,
      disableWorldTracking: true,
    });
  }

  if (XR8.GlTextureRenderer) XR8.addCameraPipelineModule(XR8.GlTextureRenderer.pipelineModule());
  XR8.addCameraPipelineModule(XR8.XrController.pipelineModule());

  const _guard = setTimeout(() => {
    const ls = document.getElementById("loadingScreen"), txt = document.getElementById("loadingTxt");
    if (ls && !ls.classList.contains("hidden")) {
      if (txt) txt.textContent = "Tap to reload";
      ls.style.cursor = "pointer"; ls.onclick = () => location.reload();
    }
  }, 20000);

  XR8.addCameraPipelineModule({
    name: "armwine",
    onStart: () => {
      clearTimeout(_guard);
      console.log("[AR] pipeline started");
      document.getElementById("loadingScreen").classList.add("hidden");
      document.getElementById("scanHint").classList.remove("hidden");
    },
    onException: e => {
      clearTimeout(_guard);
      console.error("[AR] exception:", e && (e.message || e.type || String(e)));
      const txt = document.getElementById("loadingTxt");
      const ls  = document.getElementById("loadingScreen");
      if (txt) txt.textContent = "Error — tap to reload";
      if (ls)  { ls.classList.remove("hidden"); ls.style.cursor = "pointer"; ls.onclick = () => location.reload(); }
    },
    onProcessFrame: ({ processCpuResult }) => {
      _updateCamera(processCpuResult);
    },
    listeners: [
      { event: "reality.imagefound",   process: e => onFound(  (e && e.detail) || e) },
      { event: "reality.imageupdated", process: e => onUpdated((e && e.detail) || e) },
      { event: "reality.imagelost",    process: e => onLost(   (e && e.detail) || e) },
    ],
  });

  window.addEventListener("xr:imagefound",   e => onFound(e.detail));
  window.addEventListener("xr:imageupdated", e => onUpdated(e.detail));
  window.addEventListener("xr:imagelost",    e => onLost(e.detail));

  const canvas = document.getElementById("ar-canvas");
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  XR8.run({ canvas });
}

async function initWhenReady() {
  for (let i = 0; i < 20; i++) {
    if (window.XR8 && XR8.XrController) { startXR(); return; }
    await new Promise(r => setTimeout(r, 400));
  }
  const txt = document.getElementById("loadingTxt");
  const ls  = document.getElementById("loadingScreen");
  if (txt) txt.textContent = "Engine failed — tap to reload";
  if (ls)  { ls.style.cursor = "pointer"; ls.onclick = () => location.reload(); }
}

window.XR8 ? initWhenReady() : window.addEventListener("xrloaded", initWhenReady);

document.addEventListener("DOMContentLoaded", () => {
  const lt = document.getElementById("loadingTxt"), st = document.getElementById("scanTxt");
  if (lt) lt.textContent = t("loadingTxt");
  if (st) st.textContent = t("scanTxt");
  document.querySelectorAll(".lang-btn-ar").forEach(btn => {
    btn.addEventListener("click", () => refreshClipLists());
  });
});

const _baseApply = window.applyLang;
window.applyLang = function(lang) {
  _baseApply(lang);
  refreshClipLists();
  const st = document.getElementById("scanTxt");
  if (st) st.textContent = t("scanTxt");
};
