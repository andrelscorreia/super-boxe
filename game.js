/* SUPER BOXE · Canto do Sossego
 * 3D (Three.js) + controle por celular (PeerJS/QR Code). 2 lutadores, 5 rounds, KO/TKO/decisão. */
(() => {
  'use strict';
  const THREE = window.THREE;
  const $ = (id) => document.getElementById(id);
  if (!THREE) {
    document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:#091224;color:#fff;font:700 20px sans-serif;text-align:center;padding:24px">Não foi possível carregar o motor 3D (sem internet?). Recarregue a página.</div>');
    return;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const damp = (cur, tgt, k, dt) => lerp(cur, tgt, 1 - Math.exp(-k * dt));
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  const params = new URLSearchParams(location.search);
  const isPreview = params.has('preview');

  /* ======================= CONFIG ======================= */
  const ROUNDS = 5;
  const REST_TIME = 9;
  const LIMIT = 3.7; // limite macio das cordas (centro do lutador)
  const PEER_PREFIX = 'superboxe-';
  const COLORS = [
    { name: 'Canto Vermelho', hex: '#ef4444', num: 0xe53935 },
    { name: 'Canto Azul', hex: '#3b82f6', num: 0x1e6fe0 },
  ];
  const CHARS = [
    { id: 'bia', name: 'Bia', gender: 'F', skin: 0xf1c4a0, hair: 0x7a3b12, style: 'pony' },
    { id: 'lia', name: 'Lia', gender: 'F', skin: 0xc68642, hair: 0x1b1b1b, style: 'bun' },
    { id: 'maya', name: 'Maya', gender: 'F', skin: 0x8d5524, hair: 0x2a1a0a, style: 'puff' },
    { id: 'leo', name: 'Léo', gender: 'M', skin: 0xf0c8a0, hair: 0xe0a030, style: 'tuft' },
    { id: 'teo', name: 'Téo', gender: 'M', skin: 0x6b4226, hair: 0x111111, style: 'none' },
    { id: 'caio', name: 'Caio', gender: 'M', skin: 0xd9a066, hair: 0xc2410c, style: 'mohawk' },
  ];
  const PUNCH = {
    jab: { wind: 0.07, strike: 0.09, rec: 0.2, dmg: 6, reachX: 1.3, stam: 6, kb: 1.8, stun: 0.14 },
    cross: { wind: 0.17, strike: 0.11, rec: 0.34, dmg: 14, reachX: 1.12, stam: 15, kb: 4.8, stun: 0.3 },
  };
  const DIFF = {
    easy: { think: [0.35, 0.7], atk: 0.4, def: 0.15, tap: 4.2 },
    normal: { think: [0.22, 0.45], atk: 0.58, def: 0.35, tap: 6 },
    hard: { think: [0.12, 0.3], atk: 0.75, def: 0.6, tap: 8 },
  };
  const COMIC = ['POW!', 'BAM!', 'PAF!', 'TOMA!', 'BOF!', 'ÚI!', 'CRAC!', 'PLAFT!'];
  const FUNNY_CALL = ['QUE SOCO!', 'ISSO DOEU NA ALMA!', 'VIROU PANQUECA!', 'CABEÇA GIRANDO!', 'ATÉ A VOVÓ SENTIU!'];

  /* ======================= ÁUDIO ======================= */
  let actx = null, master = null, muted = false, noiseBuf = null;
  function unlockAudio() {
    try {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        actx = new AC(); master = actx.createGain(); master.gain.value = 0.8; master.connect(actx.destination);
        noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
        const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (actx.state === 'suspended') actx.resume();
    } catch (_) {}
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => window.addEventListener(e, unlockAudio, { passive: true }));
  function tone(f0, f1, dur, type = 'sine', vol = 0.12, delay = 0) {
    if (!actx || muted) return;
    const t = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol = 0.2, cut = 1200, type = 'lowpass', attack = 0, delay = 0) {
    if (!actx || muted || !noiseBuf) return;
    const t = actx.currentTime + delay, s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = cut;
    g.gain.setValueAtTime(attack ? 0.0001 : vol, t);
    if (attack) g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.03);
  }
  const SFX = {
    hit(p) { noise(0.12, 0.18 + 0.25 * p, 700); tone(170, 48, 0.17, 'sine', 0.22 + 0.2 * p); tone(320, 90, 0.07, 'square', 0.05); },
    whoosh() { noise(0.13, 0.07, 2600, 'bandpass'); },
    block() { noise(0.08, 0.16, 3200, 'highpass'); tone(240, 150, 0.09, 'triangle', 0.1); },
    bell(n = 1) { for (let i = 0; i < n; i++) { tone(880, 860, 0.9, 'sine', 0.16, i * 0.28); tone(1320, 1300, 0.7, 'sine', 0.08, i * 0.28); } },
    ooh() { noise(1.0, 0.13, 900, 'bandpass', 0.25); tone(300, 480, 0.8, 'triangle', 0.04); },
    cheer() { noise(1.3, 0.14, 1500, 'bandpass', 0.2); },
    tick(n) { tone(n >= 8 ? 880 : 520, n >= 8 ? 880 : 520, 0.1, 'square', 0.07); },
    ko() { tone(130, 35, 0.7, 'sawtooth', 0.22); noise(0.5, 0.3, 500); },
    boing() { tone(200, 520, 0.18, 'sine', 0.12); tone(520, 180, 0.2, 'sine', 0.1, 0.12); },
    start() { tone(520, 520, 0.12, 'square', 0.08); tone(780, 780, 0.18, 'square', 0.08, 0.14); },
  };
  let bgmTimer = null, bgmStep = 0;
  const MEL = [523.25, 659.25, 783.99, 659.25, 880, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 392];
  const BAS = [130.81, 130.81, 196, 196, 174.61, 174.61, 196, 196, 130.81, 130.81, 164.81, 164.81, 146.83, 196, 130.81, 130.81];
  function bgm(on) {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    if (!on) return;
    bgmTimer = setInterval(() => {
      if (muted || !actx || state.paused) return;
      const i = bgmStep++ % 16; tone(BAS[i] / 2, BAS[i] / 2, 0.2, 'triangle', 0.05); if (i % 2 === 0) tone(MEL[i], MEL[i], 0.16, 'square', 0.018);
    }, 230);
  }

  /* ======================= CENA ======================= */
  const mount = $('canvas-mount');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let isSoftwareGl = false;
  try {
    const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    isSoftwareGl = /swiftshader|llvmpipe|software/i.test(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '');
  } catch (_) {}
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1022);
  scene.fog = new THREE.Fog(0x0a1022, 18, 46);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(4, 2.4, 8);

  scene.add(new THREE.HemisphereLight(0xdbe7ff, 0x3a2a22, 0.8));
  const key = new THREE.DirectionalLight(0xffffff, 0.95);
  key.position.set(3, 9, 6); key.castShadow = !isSoftwareGl;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 24 });
  scene.add(key);
  const spot = new THREE.PointLight(0xffe2a8, 0.55, 18); spot.position.set(0, 6, 1); scene.add(spot);

  const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6, metalness: 0.0 }, o));
  const mesh = (g, m, shadow = true) => { const x = new THREE.Mesh(g, m); x.castShadow = shadow; x.receiveShadow = true; return x; };
  const srgb = (t) => { t.encoding = THREE.sRGBEncoding; return t; };
  function cvs(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }

  /* ---- Ringue ---- */
  const matTex = srgb(new THREE.CanvasTexture(cvs(1024, 1024, (g, w, h) => {
    g.fillStyle = '#c9d4ea'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9eef8'; g.fillRect(48, 48, w - 96, h - 96);
    g.strokeStyle = '#1e3a8a'; g.lineWidth = 14; g.strokeRect(48, 48, w - 96, h - 96);
    g.fillStyle = 'rgba(239,68,68,.9)'; g.fillRect(48, 48, 150, 150);
    g.fillStyle = 'rgba(59,130,246,.9)'; g.fillRect(w - 198, h - 198, 150, 150);
    g.fillStyle = 'rgba(239,68,68,.9)'; g.fillRect(48, h - 198, 150, 150);
    g.fillStyle = 'rgba(59,130,246,.9)'; g.fillRect(w - 198, 48, 150, 150);
    g.beginPath(); g.arc(w / 2, h / 2, 250, 0, 7); g.lineWidth = 12; g.strokeStyle = '#1e3a8a'; g.stroke();
    g.fillStyle = '#1e3a8a'; g.textAlign = 'center';
    g.font = '900 120px Impact, "Barlow Condensed", sans-serif'; g.fillText('SUPER BOXE', w / 2, h / 2 + 20);
    g.font = '800 54px "Barlow Condensed", Arial, sans-serif'; g.fillStyle = '#b91c1c'; g.fillText('CANTO DO SOSSEGO', w / 2, h / 2 + 90);
  })));
  const arena = mesh(new THREE.PlaneGeometry(90, 90), mat(0x141a30, { roughness: 0.9 }), false); arena.rotation.x = -Math.PI / 2; arena.position.y = -1.2; scene.add(arena);
  const apron = mesh(new THREE.BoxGeometry(9.8, 1.2, 9.8), mat(0x172554)); apron.position.y = -0.6; scene.add(apron);
  const matTop = mesh(new THREE.PlaneGeometry(9.4, 9.4), new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.85 }), false);
  matTop.rotation.x = -Math.PI / 2; matTop.position.y = 0.01; scene.add(matTop);
  const ropeMats = [mat(0xef4444, { roughness: 0.4 }), mat(0xffffff, { roughness: 0.4 }), mat(0x3b82f6, { roughness: 0.4 })];
  const ropes = []; // {m, base:Vector3, out:Vector3, side}
  const P = 4.6;
  [[-P, -P, 0xe53935], [-P, P, 0xe53935], [P, -P, 0x1e6fe0], [P, P, 0x1e6fe0]].forEach(([x, z, c]) => {
    const post = mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.7, 12), mat(0x9ca3af)); post.position.set(x, 0.85, z); scene.add(post);
    const pad = mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.1, 14), mat(c)); pad.position.set(x, 0.85, z); scene.add(pad);
  });
  function addRope(ax, az, bx, bz, h, ci, side, ox, oz, near) {
    const len = Math.hypot(bx - ax, bz - az);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, len, 8), near ? ropeMats[ci].clone() : ropeMats[ci]);
    if (near) { m.material.transparent = true; m.material.opacity = 0.3; }
    m.position.set((ax + bx) / 2, h, (az + bz) / 2);
    m.rotation.z = bx !== ax ? Math.PI / 2 : 0; m.rotation.x = bz !== az ? Math.PI / 2 : 0;
    m.castShadow = !near; scene.add(m);
    ropes.push({ m, base: m.position.clone(), out: new THREE.Vector3(ox, 0, oz), side, h });
  }
  [0.55, 0.95, 1.35].forEach((h, i) => {
    addRope(-P, -P, P, -P, h, i, -1, 0, -1, false);
    addRope(-P, P, P, P, h, i, -1, 0, 1, true);
    addRope(-P, -P, -P, P, h, i, 0, -1, 0, false);
    addRope(P, -P, P, P, h, i, 1, 1, 0, false);
  });
  const ropeAmp = [0, 0]; // 0: esquerda (-x), 1: direita (+x)

  /* ---- Plateia ---- */
  const CROWD_N = 330;
  const crowdBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.26, 0.6, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), CROWD_N);
  const crowdHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.7 }), CROWD_N);
  const crowd = [];
  (function buildCrowd() {
    const shirt = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xa855f7, 0xe5e7eb, 0x14b8a6];
    const skins = [0xf1c4a0, 0xc68642, 0x8d5524, 0xe0ac69, 0x6b4226, 0xffdbac];
    const tiers = new THREE.Group(); scene.add(tiers);
    const tierMat = mat(0x1f2a4d, { roughness: 0.9 });
    const add = (x, y, z, rot) => {
      const i = crowd.length; if (i >= CROWD_N) return;
      crowd.push({ x, y, z, rot, ph: Math.random() * 6.28, sp: 4 + Math.random() * 3 });
      crowdBody.setColorAt(i, new THREE.Color(pick(shirt))); crowdHead.setColorAt(i, new THREE.Color(pick(skins)));
    };
    for (let r = 0; r < 5; r++) { // fundo
      const y = r * 0.6, z = -7.4 - r * 1.0;
      const st = mesh(new THREE.BoxGeometry(26, 0.6, 1.0), tierMat, false); st.position.set(0, y - 0.3 + 0.0, z); tiers.add(st);
      for (let k = 0; k < 24; k++) add(-11 + k * 0.95 + (r % 2) * 0.4, y + 0.3, z + 0.1, 0);
    }
    for (let s = -1; s <= 1; s += 2) for (let r = 0; r < 4; r++) { // laterais
      const y = r * 0.6, x = s * (7.6 + r * 1.0);
      const st = mesh(new THREE.BoxGeometry(1.0, 0.6, 14), tierMat, false); st.position.set(x, y - 0.3, -1); tiers.add(st);
      for (let k = 0; k < 9; k++) add(x, y + 0.3, -6 + k * 1.2 + (r % 2) * 0.5, s);
    }
  })();
  crowdBody.castShadow = false; crowdHead.castShadow = false;
  scene.add(crowdBody, crowdHead);
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
  let crowdHype = 0.3;
  function updateCrowd(t) {
    for (let i = 0; i < crowd.length; i++) {
      const c = crowd[i], j = Math.abs(Math.sin(t * c.sp + c.ph)) * (0.04 + 0.34 * crowdHype);
      _e.set(0, c.rot ? (c.rot > 0 ? -Math.PI / 2 : Math.PI / 2) : 0, 0); _q.setFromEuler(_e);
      _p.set(c.x, c.y + 0.3 + j, c.z); crowdBody.setMatrixAt(i, _m.compose(_p, _q, _s));
      _p.set(c.x, c.y + 0.82 + j, c.z); crowdHead.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    crowdBody.instanceMatrix.needsUpdate = true; crowdHead.instanceMatrix.needsUpdate = true;
    if (crowdBody.instanceColor) { crowdBody.instanceColor.needsUpdate = true; crowdHead.instanceColor.needsUpdate = true; }
  }
  // Faixa
  const bannerTex = srgb(new THREE.CanvasTexture(cvs(1024, 256, (g, w, h) => {
    g.fillStyle = '#7f1d1d'; g.fillRect(0, 0, w, h); g.strokeStyle = '#facc15'; g.lineWidth = 12; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#fde047'; g.textAlign = 'center'; g.font = '900 120px Impact, "Barlow Condensed", sans-serif'; g.fillText('SUPER BOXE', w / 2, 140);
    g.fillStyle = '#fff'; g.font = '800 48px Arial'; g.fillText('CANTO DO SOSSEGO · FAMÍLIA EM FESTA', w / 2, 215);
  })));
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: bannerTex })); bannerMesh.position.set(0, 7.5, -13.2); scene.add(bannerMesh);
  [-4.5, 4.5].forEach((x) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff1c2 })); l.position.set(x, 7.6, 0); scene.add(l); });

  /* ======================= SPRITES / PARTÍCULAS ======================= */
  const texStar = srgb(new THREE.CanvasTexture(cvs(64, 64, (g) => {
    g.fillStyle = '#fde047'; g.strokeStyle = '#a16207'; g.lineWidth = 3; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 26; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
  })));
  const texDrop = srgb(new THREE.CanvasTexture(cvs(64, 64, (g) => {
    g.fillStyle = '#bae6fd'; g.strokeStyle = '#0369a1'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 6); g.quadraticCurveTo(54, 36, 32, 56); g.quadraticCurveTo(10, 36, 32, 6); g.fill(); g.stroke();
  })));
  const texBurst = srgb(new THREE.CanvasTexture(cvs(128, 128, (g) => {
    g.fillStyle = '#fff7b0'; g.strokeStyle = '#f97316'; g.lineWidth = 5; g.beginPath();
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? 26 : 60; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
  })));
  const texSpiral = srgb(new THREE.CanvasTexture(cvs(128, 128, (g) => {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
    g.strokeStyle = '#111'; g.lineWidth = 9; g.beginPath();
    for (let a = 0; a < 14; a += 0.2) { const r = 3 + a * 4.2; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.stroke();
  })));
  const comicTex = {};
  function comicTexture(word, col) {
    const k = word + col;
    if (!comicTex[k]) comicTex[k] = srgb(new THREE.CanvasTexture(cvs(384, 160, (g, w, h) => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 104px Impact, "Barlow Condensed", Arial Black, sans-serif';
      g.lineWidth = 16; g.lineJoin = 'round'; g.strokeStyle = '#1f1300'; g.strokeText(word, w / 2, h / 2 + 4);
      g.fillStyle = col; g.fillText(word, w / 2, h / 2 + 4);
    })));
    return comicTex[k];
  }
  const parts = [];
  const partPool = Array.from({ length: 90 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); s.visible = false; scene.add(s); return s; });
  function spawnPart(tex, x, y, z, o = {}) {
    const s = partPool.find((p) => !p.visible); if (!s) return null;
    s.material.map = tex; s.material.opacity = 1; s.material.rotation = o.rot || 0; s.material.color.set(o.color || 0xffffff); s.material.needsUpdate = true;
    s.position.set(x, y, z); s.visible = true; s.scale.set(o.w || 0.3, o.h || o.w || 0.3, 1);
    parts.push({ s, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, g: o.g || 0, life: o.life || 0.8, max: o.life || 0.8, w0: o.w || 0.3, h0: o.h || o.w || 0.3, grow: o.grow || 1, spin: o.spin || 0, orbit: o.orbit });
    return s;
  }
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; parts.splice(i, 1); continue; }
      p.vy -= p.g * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      p.s.material.rotation += p.spin * dt;
      const k = 1 - p.life / p.max, sc = lerp(1, p.grow, easeOut(k));
      p.s.scale.set(p.w0 * sc, p.h0 * sc, 1); p.s.material.opacity = clamp(p.life / (p.max * 0.35), 0, 1);
    }
  }
  function comicText(word, x, y, z, col, size = 1) {
    const s = spawnPart(comicTexture(word, col), x, y, z, { w: 1.5 * size, h: 0.62 * size, vy: 1.1, life: 0.95, grow: 1.35, rot: rand(-0.18, 0.18) });
    return s;
  }
  function burst(x, y, z, n, big) {
    spawnPart(texBurst, x, y, z, { w: 0.2, life: 0.2, grow: big ? 5.5 : 3.5, spin: 2 });
    for (let i = 0; i < n; i++) spawnPart(texStar, x, y, z, { w: rand(0.14, 0.26), vx: rand(-2.6, 2.6), vy: rand(0.6, 3.2), vz: rand(-1.2, 1.2), g: 5, life: rand(0.5, 0.9), spin: rand(-8, 8) });
  }
  function sweat(x, y, z, n) {
    for (let i = 0; i < n; i++) spawnPart(texDrop, x, y, z, { w: rand(0.11, 0.18), vx: rand(-2.4, 2.4), vy: rand(1.2, 3.4), vz: rand(-1.4, 1.4), g: 9, life: rand(0.5, 0.85) });
  }
  const flyers = [];
  function flyMouthguard(x, y, z, vx) {
    const m = mesh(new THREE.BoxGeometry(0.2, 0.07, 0.09), mat(0xffffff, { roughness: 0.3 }), false);
    m.position.set(x, y, z); scene.add(m); flyers.push({ m, vx, vy: 3.4, vz: rand(-1, 1), life: 1.5 });
  }
  function updateFlyers(dt) {
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i]; f.life -= dt; f.vy -= 11 * dt;
      f.m.position.x += f.vx * dt; f.m.position.y += f.vy * dt; f.m.position.z += f.vz * dt; f.m.rotation.x += 9 * dt; f.m.rotation.z += 7 * dt;
      if (f.m.position.y < 0.05) { f.m.position.y = 0.05; f.vy *= -0.4; f.vx *= 0.6; }
      if (f.life <= 0) { scene.remove(f.m); f.m.geometry.dispose(); flyers.splice(i, 1); }
    }
  }

  /* ======================= RIG DO LUTADOR ======================= */
  const _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion();
  function setSeg(m, A, B) {
    _v.subVectors(B, A); const len = _v.length() || 1e-4;
    m.position.copy(A).addScaledVector(_v, 0.5); m.quaternion.setFromUnitVectors(_up, _v.divideScalar(len)); m.scale.set(1, len, 1);
  }
  const _el = new THREE.Vector3(), _dir = new THREE.Vector3(), _perp = new THREE.Vector3(), _pole = new THREE.Vector3();
  function solveElbow(S, T, side, out) {
    const l1 = 0.36, l2 = 0.36;
    _dir.subVectors(T, S); let d = _dir.length(); const dm = l1 + l2 - 0.02; if (d > dm) { T.copy(S).addScaledVector(_dir, dm / d); d = dm; }
    if (d < 0.12) d = 0.12;
    _dir.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    _pole.set(-0.25, -1, side * 0.7);
    _perp.copy(_pole).addScaledVector(_dir, -_pole.dot(_dir)).normalize();
    out.copy(S).addScaledVector(_dir, a).addScaledVector(_perp, h);
    return out;
  }
  function disposeObj(o) {
    o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) { (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose()); } });
  }
  function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return c; }

  function buildRig(F) {
    if (F.root) { scene.remove(F.root); disposeObj(F.root); }
    const ch = F.ch, cc = COLORS[F.idx].num;
    const skin = mat(ch.skin, { roughness: 0.65 }), skinD = mat(shade(ch.skin, 0.8).getHex()), blush = mat(shade(ch.skin, 0.95).lerp(new THREE.Color(0xff8080), 0.35).getHex());
    const cm = mat(cc, { roughness: 0.45 }), white = mat(0xffffff, { roughness: 0.5 }), dark = mat(0x111111, { roughness: 0.4 }), hairM = mat(ch.hair, { roughness: 0.8 });
    const root = new THREE.Group(), body = new THREE.Group(), hips = new THREE.Group(), upper = new THREE.Group();
    root.add(body); body.add(hips); hips.position.y = 0.8; hips.add(upper); upper.position.y = 0.05;
    const R = { root, body, hips, upper };

    // calção + cintura
    const tr = mesh(new THREE.CylinderGeometry(0.27, 0.32, 0.32, 18), cm); tr.position.y = -0.02; hips.add(tr);
    const wb = mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.06, 18), white); wb.position.y = 0.15; hips.add(wb);
    // pernas
    R.legs = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(0, -0.1, s * 0.15); hips.add(g);
      const th = mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.6, 10), skin); th.position.y = -0.3; g.add(th);
      const boot = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.2), white); boot.position.set(0.07, -0.68, 0); g.add(boot);
      const toe = mesh(new THREE.SphereGeometry(0.1, 10, 8), cm); toe.position.set(0.22, -0.68, 0); toe.scale.set(1, 0.8, 1); g.add(toe);
      return g;
    });
    // tronco (regata na cor do canto)
    const torso = mesh(new THREE.CapsuleGeometry(0.26, 0.34, 6, 14), cm); torso.position.y = 0.32; torso.scale.set(0.82, 1, 1.12); upper.add(torso);
    const neck = mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 8), skin); neck.position.y = 0.66; upper.add(neck);
    R.shoulders = [-1, 1].map((s) => { const m = mesh(new THREE.SphereGeometry(0.115, 10, 8), skin); m.position.set(0, 0.5, s * 0.3); upper.add(m); return new THREE.Vector3(0, 0.5, s * 0.3); });
    // braços
    R.arms = [-1, 1].map((s) => {
      const ua = mesh(new THREE.CylinderGeometry(0.075, 0.07, 1, 8), skin), fa = mesh(new THREE.CylinderGeometry(0.07, 0.06, 1, 8), skin);
      const gl = mesh(new THREE.SphereGeometry(0.17, 14, 12), cm); gl.scale.set(1.15, 1, 1.05);
      const cuff = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), white);
      const elb = mesh(new THREE.SphereGeometry(0.075, 8, 6), skin);
      upper.add(ua, fa, gl, cuff, elb); return { ua, fa, gl, cuff, elb, s };
    });
    // cabeça
    const head = new THREE.Group(); head.position.set(0.05, 0.98, 0); upper.add(head); R.head = head;
    const hs = mesh(new THREE.SphereGeometry(0.36, 28, 20), skin); hs.scale.set(1, 1.04, 1); head.add(hs);
    const gear = mesh(new THREE.SphereGeometry(0.385, 24, 14, Math.PI + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.64), cm); gear.material.side = THREE.DoubleSide; gear.scale.set(1, 1.04, 1); head.add(gear);
    [-1, 1].forEach((s) => { const ear = mesh(new THREE.SphereGeometry(0.1, 10, 8), cm); ear.position.set(-0.03, -0.03, s * 0.36); ear.scale.set(0.7, 1, 0.55); head.add(ear); });
    // cabelo
    R.hairTail = null;
    const st = ch.style;
    if (st === 'pony') { const g = new THREE.Group(); g.position.set(-0.36, 0.14, 0); head.add(g); const tie = mesh(new THREE.SphereGeometry(0.06, 8, 6), cm); g.add(tie); const t = mesh(new THREE.CapsuleGeometry(0.07, 0.34, 4, 8), hairM); t.position.set(-0.03, -0.22, 0); t.rotation.z = 0.15; g.add(t); R.hairTail = g; }
    else if (st === 'bun') { const b = mesh(new THREE.SphereGeometry(0.14, 12, 10), hairM); b.position.set(-0.06, 0.42, 0); head.add(b); }
    else if (st === 'puff') { [[-0.26, 0.26, 0], [-0.2, 0.36, 0.14], [-0.2, 0.36, -0.14], [-0.34, 0.12, 0.16], [-0.34, 0.12, -0.16]].forEach(([x, y, z]) => { const b = mesh(new THREE.SphereGeometry(0.15, 10, 8), hairM); b.position.set(x, y, z); head.add(b); }); }
    else if (st === 'tuft') { const b = mesh(new THREE.ConeGeometry(0.09, 0.2, 8), hairM); b.position.set(0.1, 0.43, 0); b.rotation.z = -0.5; head.add(b); const b2 = mesh(new THREE.SphereGeometry(0.1, 8, 6), hairM); b2.position.set(-0.1, 0.38, 0); head.add(b2); }
    else if (st === 'mohawk') { for (let i = 0; i < 6; i++) { const b = mesh(new THREE.BoxGeometry(0.1, 0.12 + (i % 2) * 0.08, 0.06), hairM); b.position.set(-0.22 + i * 0.09, 0.4, 0); head.add(b); } }
    // rosto
    R.eyes = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.position.set(0.3, 0.07, s * 0.135); head.add(g);
      const w = mesh(new THREE.SphereGeometry(0.105, 14, 12), white, false); w.scale.set(0.8, 1, 1); g.add(w);
      const pu = mesh(new THREE.SphereGeometry(0.052, 10, 8), dark, false); pu.position.set(0.075, 0, 0); g.add(pu);
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: texSpiral, transparent: true })); sp.position.set(0.088, 0, 0); sp.rotation.y = Math.PI / 2; sp.visible = false; g.add(sp);
      return { g, pu, sp, s };
    });
    R.brows = [-1, 1].map((s) => { const b = mesh(new THREE.BoxGeometry(0.035, 0.03, 0.13), dark, false); b.position.set(0.28, 0.215, s * 0.135); head.add(b); return { b, s }; });
    const nose = mesh(new THREE.SphereGeometry(0.06, 10, 8), skinD, false); nose.position.set(0.355, -0.03, 0); head.add(nose);
    R.mouth = new THREE.Group(); R.mouth.position.set(0.325, -0.15, 0); head.add(R.mouth);
    R.mouthIn = mesh(new THREE.SphereGeometry(1, 12, 8), dark, false); R.mouth.add(R.mouthIn);
    R.guard = mesh(new THREE.BoxGeometry(0.02, 0.035, 0.1), white, false); R.mouth.add(R.guard);
    R.tongue = mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0xf472b6), false); R.mouth.add(R.tongue);
    R.cheeks = [-1, 1].map((s) => { const c = mesh(new THREE.SphereGeometry(0.1, 10, 8), blush, false); c.position.set(0.265, -0.09, s * 0.2); head.add(c); return { c, s }; });
    // estrelinhas de tontura
    R.birds = Array.from({ length: 3 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texStar, transparent: true, depthWrite: false })); sp.scale.set(0.2, 0.2, 1); sp.visible = false; head.add(sp); return sp; });
    root.traverse((o) => { if (o.isMesh) o.receiveShadow = false; });
    scene.add(root); Object.assign(F, { root, rig: R });
    root.rotation.y = F.dir > 0 ? 0 : Math.PI;
  }

  /* ======================= LUTADORES ======================= */
  const spring = (x = 0) => ({ x, v: 0 });
  const stepSpring = (s, tgt, k, c, dt) => { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { s.v += ((tgt - s.x) * k - s.v * c) * h; s.x += s.v * h; } };

  const slots = [0, 1].map((i) => ({
    lane: i, conn: null, charId: CHARS[i === 0 ? 0 : 3].id,
    input: { move: 0, guard: false, taunt: false }, kbIn: { move: 0, guard: false, taunt: false },
    pressQ: [], last: null, lastMsg: 0,
  }));
  const state = {
    phase: 'LOBBY', paused: false, mode: '1p', diff: 'normal', cam: '45', roundTime: 60,
    round: 1, timer: 60, phaseT: 0, countN: 0, countT: 0, downed: null, hitStop: 0, slowT: 0, timeScale: 1,
    rounds: [], result: null, restT: 0, shake: 0, time: 0, resumeT: 0, tkoWho: null,
  };
  try {
    const c = localStorage.getItem('superboxe_cam'), d = localStorage.getItem('superboxe_diff'), m = localStorage.getItem('superboxe_mode');
    if (c === 'side' || c === '45') state.cam = c; if (DIFF[d]) state.diff = d; if (m === '1p' || m === '2p') state.mode = m;
  } catch (_) {}
  if (isPreview) state.mode = 'demo';

  function newFighter(i) {
    return {
      idx: i, dir: i === 0 ? 1 : -1, ch: CHARS.find((c) => c.id === slots[i].charId), x: i === 0 ? -1.5 : 1.5, vx: 0,
      health: 100, stamina: 100, stamT: 0, stunT: 0, blockT: 0, guard: false, guardT: 0, punch: null, down: false, getup: 0, meter: 0, need: 8,
      tauntT: 0, tauntCd: 0, celebrate: false, invuln: 0, combo: 0, comboT: 0, pts: 0, kdRound: 0, kdFight: 0, t: Math.random() * 10, walk: 0,
      lastY: 0, flinchT: 0, flinchLvl: 0, flinchSide: 0, fallA: spring(0),
      sp: { pitch: spring(), yaw: spring(), lean: spring(), twist: spring(), squash: spring(), cl: spring(), cr: spring(), tail: spring() },
      ex: { brow: 0.3, eye: 1, bulge: 1, cross: 0, mouth: 0.04, mw: 0.1, tongue: 0, cheekL: 1, cheekR: 1, spiral: 0 },
      ai: { t: 0.3, queue: [], qT: 0, guardT: 0, move: 0, tapT: 0, input: { move: 0, guard: false, taunt: false } },
      root: null, rig: null,
    };
  }
  let fighters = [];
  function rebuildFighters() {
    fighters.forEach((f) => { if (f.root) { scene.remove(f.root); disposeObj(f.root); } });
    fighters = [newFighter(0), newFighter(1)];
    fighters.forEach(buildRig);
  }
  const isBot = (i) => !(state.mode === '2p' || (state.mode === '1p' && i === 0));

  /* ---- Árbitro ---- */
  const ref = (() => {
    const g = new THREE.Group(); const w = mat(0xf8fafc), b = mat(0x111827), sk = mat(0xe0ac69);
    const legs = mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.8, 10), b); legs.position.y = 0.4; g.add(legs);
    const tor = mesh(new THREE.CapsuleGeometry(0.22, 0.32, 4, 10), w); tor.position.y = 1.15; g.add(tor);
    const hd = mesh(new THREE.SphereGeometry(0.2, 14, 12), sk); hd.position.y = 1.72; g.add(hd);
    const tie = mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), b); tie.position.set(0.2, 1.46, 0); g.add(tie);
    [-1, 1].forEach((s) => { const e = mesh(new THREE.SphereGeometry(0.03, 6, 5), b, false); e.position.set(0.18, 1.76, s * 0.07); g.add(e); });
    const arm = new THREE.Group(); arm.position.set(0, 1.4, 0.26); const am = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 8), w); am.position.y = -0.27; arm.add(am);
    const hand = mesh(new THREE.SphereGeometry(0.08, 8, 6), sk); hand.position.y = -0.58; arm.add(hand); g.add(arm);
    g.position.set(0, 0, -1.7); scene.add(g); return { g, arm, x: 0, a: 0 };
  })();

  /* ======================= LUTA: LÓGICA ======================= */
  const _gl = new THREE.Vector3();
  function guardPos(F, s, out) {
    if (F.guard || F.blockT > 0) out.set(0.5, 0.94, s * 0.15); else out.set(0.42, 0.76, s * 0.2);
    return out;
  }
  const _a = new THREE.Vector3();
  function gloveLocal(F, s, out) {
    const p = F.punch;
    if (F.down || F.getup > 0) { out.set(0.1 + Math.sin(F.t * 3 + s) * 0.04, -0.12, s * 0.42); return out; }
    if (F.celebrate || F.tauntT > 0) { out.set(0.2, 1.4 + Math.sin(F.t * 14 + s * 1.6) * 0.1, s * 0.46); return out; }
    guardPos(F, s, out);
    if (F.stunT > 0) { out.y -= 0.18 * Math.min(1, F.stunT * 6); out.x -= 0.08; }
    out.y += Math.sin(F.t * 5 + s) * 0.02;
    if (p && p.side === s) {
      const D = PUNCH[p.type], cross = p.type === 'cross';
      const wind = _a.set(out.x - 0.2, out.y - (cross ? 0.12 : 0.04), s * (cross ? 0.64 : 0.2));
      const end = new THREE.Vector3(D.reachX, cross ? 0.8 : 0.98, cross ? -s * 0.05 : s * 0.1);
      if (p.phase === 'wind') out.lerp(wind, easeOut(p.t / D.wind));
      else if (p.phase === 'strike') { const k = easeOut(p.t / D.strike); out.copy(wind).lerp(end, k); if (cross) out.z += s * 0.5 * Math.sin(Math.PI * k); }
      else { const k = easeInOut(p.t / D.rec); out.copy(end).lerp(guardPos(F, s, new THREE.Vector3()), k); }
    }
    return out;
  }
  function gloveWorld(F, s) { gloveLocal(F, s, _gl); return { x: F.x + F.dir * _gl.x, y: 0.85 + _gl.y, z: F.dir * _gl.z }; }

  const foe = (F) => fighters[1 - F.idx];
  function say(text, ms) { fighters.forEach((f) => { const c = slots[f.idx].conn; if (c && c.open) c.send({ type: 'say', text, ms }); }); }
  function vib(F, ms) { const c = slots[F.idx].conn; if (c && c.open) c.send({ type: 'vibrate', ms }); }
  function callout(text, ms = 1600) {
    const el = $('callout'); el.textContent = text; el.classList.remove('hidden'); clearTimeout(callout.t); callout.t = setTimeout(() => el.classList.add('hidden'), ms);
  }
  function banner(title, sub = '', ms = 0) {
    $('banner-title').textContent = title; $('banner-sub').textContent = sub; const el = $('banner'); el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(banner.t); if (ms) banner.t = setTimeout(() => el.classList.add('hidden'), ms);
  }
  const hideBanner = () => $('banner').classList.add('hidden');

  function startPunch(F, type, side) {
    if (F.punch) return false;
    F.punch = { type, side, phase: 'wind', t: 0, hit: false }; F.stamina = Math.max(0, F.stamina - PUNCH[type].stam); F.stamT = 0.6; F.guard = false;
    return true;
  }

  function landHit(att, def, p, D, zone) {
    const hx = def.x + def.dir * 0.05;
    const guarded = def.guard && def.guardT > 0.06 && def.stunT <= 0 && !def.punch && !def.down;
    let power = D.dmg * (0.6 + 0.4 * clamp(att.stamina / 55, 0, 1)) * (zone === 'body' ? 0.65 : 1);
    if (guarded) {
      def.stamina = Math.max(0, def.stamina - power * 1.3); def.blockT = 0.25; def.vx += att.dir * D.kb * 0.25; att.vx -= att.dir * D.kb * 0.08; att.combo = 0;
      SFX.block(); state.hitStop = Math.max(state.hitStop, 0.03); state.shake = Math.max(state.shake, 0.02);
      burst(hx - att.dir * 0.3, 1.7, 0.05, 3, false); comicText('BLOCK!', hx, 2.25, 0.4, '#e5e7eb', 0.6);
      def.sp.lean.v += 1.2 * -1; def.sp.cl.v += 4; def.sp.cr.v += 4; vib(def, 20);
      if (def.stamina <= 0) { def.stunT = 0.7; def.guard = false; callout('GUARDA QUEBRADA!'); def.flinchT = 0.7; def.flinchLvl = 1; def.flinchSide = 0; }
      return;
    }
    const counter = !!(def.punch && (def.punch.phase === 'wind' || def.punch.phase === 'strike'));
    if (counter) power *= 1.35;
    att.combo = att.comboT > 0 ? att.combo + 1 : 1; att.comboT = 1.1;
    power *= 1 + Math.min(att.combo - 1, 4) * 0.06;
    def.health -= power; att.pts += power * (counter ? 1.25 : 1) * (1 + 0.1 * (att.combo - 1));
    if (def.punch && def.punch.phase !== 'strike') def.punch = null;
    def.stunT = Math.max(def.stunT, D.stun * (counter ? 1.3 : 1) * (zone === 'body' ? 0.8 : 1)); def.guard = false;
    def.vx += att.dir * D.kb * (counter ? 1.25 : 1) * (zone === 'body' ? 0.7 : 1); att.vx -= att.dir * D.kb * 0.06;
    const heavy = power >= 12, cross = p.type === 'cross', side = cross ? -p.side : 0;
    def.flinchT = heavy ? 0.7 : 0.4; def.flinchLvl = clamp(power / 14, 0.3, 1.6); def.flinchSide = side;
    // física da cabeça/corpo (molas)
    def.sp.pitch.v += clamp(4 + power * 0.45, 4, 14) * (zone === 'body' ? 0.4 : 1);
    if (cross) def.sp.yaw.v += -p.side * clamp(8 + power * 0.5, 8, 15);
    else def.sp.yaw.v += rand(-2, 2);
    def.sp.lean.v += (zone === 'body' ? -4 : 2 + power * 0.28);
    def.sp.twist.v += -p.side * 3 * (cross ? 1.6 : 0.6);
    def.sp.squash.v -= 3 + power * 0.25; def.sp.tail.v += 8;
    const sx = side || (rand(0, 1) > 0.5 ? 1 : -1); (sx > 0 ? def.sp.cr : def.sp.cl).v += 10 + power * 0.6; (sx > 0 ? def.sp.cl : def.sp.cr).v += 3;
    // efeitos
    const hy = zone === 'body' ? 1.15 : 1.83;
    burst(hx - att.dir * 0.25, hy, 0.15, heavy ? 8 : 4, heavy); sweat(hx, hy + 0.2, 0.1, heavy ? 6 : 3);
    comicText(pick(COMIC), hx - att.dir * 0.2, hy + 0.55, 0.5, pick(['#fde047', '#fb923c', '#f87171', '#a3e635']), heavy ? 1.1 : 0.8);
    if (power >= 16) flyMouthguard(hx, 1.75, 0, att.dir * rand(2, 4));
    SFX.hit(clamp(power / 18, 0, 1)); if (heavy) SFX.ooh();
    state.hitStop = Math.max(state.hitStop, 0.04 + power * 0.004); state.shake = Math.max(state.shake, 0.05 + power * 0.012); crowdHype = Math.min(1, crowdHype + 0.08 + power * 0.01);
    vib(def, heavy ? 80 : 35);
    if (counter) { callout('CONTRA-ATAQUE!', 900); }
    else if (att.combo >= 3) callout(`COMBO x${att.combo}!`, 900);
    else if (power >= 16) callout(pick(FUNNY_CALL), 1100);
    if (def.health <= 0 || (power >= 18 && def.health < 18)) knockdown(def, att, power);
  }

  function tryHit(att, def, p, D) {
    if (def.down || def.getup > 0 || def.invuln > 0) return false;
    const g = gloveWorld(att, p.side);
    const hx = def.x + def.dir * 0.05, dh = Math.hypot(g.x - hx, g.y - 1.83, g.z), db = Math.hypot(g.x - def.x, g.y - 1.15, g.z);
    const zone = dh < 0.62 ? 'head' : db < 0.66 ? 'body' : null;
    if (!zone) return false;
    landHit(att, def, p, D, zone); return true;
  }

  function knockdown(def, att, power) {
    def.health = 0; def.down = true; def.getup = 0; def.punch = null; def.guard = false; def.kdRound++; def.kdFight++; att.pts += 28; att.celebrate = false;
    def.vx += att.dir * 5; def.need = 8 + 5 * (def.kdRound - 1); def.meter = 0; def.flinchT = 1; def.flinchLvl = 1.6;
    state.downed = def; state.countN = 0; state.countT = -1.4; state.slowT = 0.7; state.hitStop = Math.max(state.hitStop, 0.12); state.shake = 0.35;
    SFX.ko(); SFX.ooh(); crowdHype = 1; vib(def, 250);
    comicText('NOCAUTE!', def.x, 2.6, 0.6, '#fde047', 1.5);
    if (def.kdRound >= 3 || def.kdFight >= 4) {
      state.phase = 'TKO'; state.phaseT = 0; state.tkoWho = def; state.slowT = 1.0;
      banner('TKO!', def.kdRound >= 3 ? 'Terceira queda no round: o juiz para a luta!' : 'Quarta queda na luta: o juiz para a luta!');
    } else {
      state.phase = 'COUNT'; callout(`QUEDA ${def.kdRound}! O JUIZ COMEÇA A CONTAR`, 1800);
      if (!isBot(def.idx)) say('APERTE OS BOTÕES DE SOCO!', 4000);
    }
  }

  /* ---- Entrada / IA ---- */
  function getInput(F) {
    if (isBot(F.idx)) return F.ai.input;
    const s = slots[F.idx]; return { move: s.input.move || s.kbIn.move, guard: s.input.guard || s.kbIn.guard, taunt: s.input.taunt || s.kbIn.taunt };
  }
  function aiThink(F, o, dt) {
    const ai = F.ai, D = DIFF[state.diff], inp = ai.input, q = slots[F.idx].pressQ, dist = Math.abs(o.x - F.x), toward = Math.sign(o.x - F.x);
    if (F.down) {
      ai.tapT -= dt; const rate = D.tap * rand(0.7, 1.15); if (ai.tapT <= 0) { q.push('sl'); ai.tapT = 1 / rate; }
      inp.move = 0; inp.guard = false; return;
    }
    ai.t -= dt; ai.guardT -= dt; ai.qT -= dt;
    inp.guard = ai.guardT > 0 && !F.punch; inp.taunt = false;
    if (ai.queue.length && ai.qT <= 0 && !F.punch && F.stunT <= 0) { q.push(ai.queue.shift()); ai.qT = rand(0.05, 0.18); }
    if (ai.t > 0) { inp.move = ai.move; return; }
    ai.t = rand(D.think[0], D.think[1]);
    const threat = o.punch && (o.punch.phase === 'wind' || o.punch.phase === 'strike') && dist < 2.1;
    if (threat && Math.random() < D.def) { ai.guardT = rand(0.35, 0.7); ai.move = Math.random() < 0.4 ? -toward : 0; ai.queue.length = 0; return; }
    if (F.stamina < 22 && Math.random() < 0.7) { ai.guardT = rand(0.4, 0.9); ai.move = dist < 2 ? -toward : 0; return; }
    if (o.down || F.stunT > 0) { ai.move = 0; return; }
    if (dist > 1.95) { ai.move = toward; return; }
    if (dist < 0.95) { if (Math.random() < 0.55) ai.move = -toward; else { ai.move = 0; ai.queue.push(pick(['cl', 'cr'])); } return; }
    if (Math.random() < D.atk) {
      const combos = [['sl', 'sr'], ['sl', 'sl', 'cr'], ['sr', 'cl'], ['cl'], ['cr'], ['sl', 'sr', 'sl', 'cr'], ['sr']];
      ai.queue = pick(combos).slice(0, state.diff === 'easy' ? 2 : 4); ai.move = 0;
      if (Math.random() < 0.25) ai.move = toward * 0.0;
    } else ai.move = Math.random() < 0.5 ? -toward : (dist > 1.5 ? toward : 0);
  }

  function stepFighter(F, o, dt, active) {
    F.t += dt; const q = slots[F.idx].pressQ;
    if (isBot(F.idx) && active) aiThink(F, o, dt);
    else if (isBot(F.idx)) { F.ai.input.move = 0; F.ai.input.guard = false; }
    const inp = getInput(F);
    F.comboT = Math.max(0, F.comboT - dt); if (F.comboT <= 0) F.combo = 0;
    F.blockT = Math.max(0, F.blockT - dt); F.invuln = Math.max(0, F.invuln - dt); F.tauntCd = Math.max(0, F.tauntCd - dt);
    F.flinchT = Math.max(0, F.flinchT - dt); F.stamT = Math.max(0, F.stamT - dt);
    if (!F.punch && F.stamT <= 0 && F.stunT <= 0 && !F.down) F.stamina = Math.min(100, F.stamina + (F.guard ? 9 : 17) * dt);

    let target = 0;
    if (F.down) {
      // levantar: apertar botões de soco
      const taps = q.length; q.length = 0;
      if (!isBot(F.idx) || true) F.meter += taps;
      F.vx *= Math.exp(-2.2 * dt);
    } else if (F.getup > 0) {
      F.getup -= dt; F.vx *= Math.exp(-5 * dt); if (F.getup <= 0) { F.getup = 0; }
    } else {
      F.stunT = Math.max(0, F.stunT - dt);
      const canAct = active && F.stunT <= 0 && F.tauntT <= 0;
      F.tauntT = Math.max(0, F.tauntT - dt);
      F.guard = canAct && inp.guard && !F.punch; F.guardT = F.guard ? F.guardT + dt : 0;
      if (canAct && inp.taunt && F.tauntCd <= 0 && !F.punch) { F.tauntT = 0.9; F.tauntCd = 4; F.stamina = Math.min(100, F.stamina + 10); crowdHype = Math.min(1, crowdHype + 0.15); SFX.cheer(); }
      if (canAct) {
        while (q.length) {
          const ev = q[0];
          if (!F.punch) { q.shift(); startPunch(F, ev[0] === 's' ? 'jab' : 'cross', ev[1] === 'l' ? -1 : 1); }
          else if (F.punch.phase === 'rec' && F.punch.t > PUNCH[F.punch.type].rec * 0.55) { F.punch = null; q.shift(); startPunch(F, ev[0] === 's' ? 'jab' : 'cross', ev[1] === 'l' ? -1 : 1); }
          else if (q.length > 2) q.shift(); else break;
        }
      } else if (!active || F.stunT > 0) { if (q.length > 3) q.length = 0; }
      if (F.punch) {
        const p = F.punch, D = PUNCH[p.type]; p.t += dt;
        if (p.phase === 'wind' && p.t >= D.wind) { p.phase = 'strike'; p.t = 0; SFX.whoosh(); }
        else if (p.phase === 'strike') {
          if (!p.hit && p.t / D.strike >= 0.45 && tryHit(F, o, p, D)) p.hit = true;
          if (p.t >= D.strike) { p.phase = 'rec'; p.t = 0; }
        } else if (p.phase === 'rec' && p.t >= D.rec) F.punch = null;
      }
      let mv = canAct ? inp.move : (active ? 0 : F.autoMove || 0);
      let spd = 2.2; if (mv * F.dir < 0) spd = 1.9;
      if (F.punch) spd *= 0.35; if (F.guard) spd *= 0.55; if (F.stamina < 10) spd *= 0.7; if (F.health < 20) spd *= 0.75;
      target = clamp(mv, -1, 1) * spd;
    }
    // aceleração
    const acc = target === 0 ? 14 : 22; F.vx += clamp(target - F.vx, -acc * dt, acc * dt);
    F.walk += Math.abs(F.vx) * dt * 3.2;
  }

  function physics(dt) {
    const [a, b] = fighters;
    fighters.forEach((F) => {
      F.x += F.vx * dt;
      const over = Math.abs(F.x) - LIMIT;
      if (over > 0) {
        const sg = Math.sign(F.x); F.vx -= sg * over * 110 * dt; F.vx *= Math.max(0, 1 - 3 * dt);
        if (Math.abs(F.vx) > 1.5 && over > 0.12 && (F.ropeCd || 0) <= 0) {
          F.ropeCd = 0.35; ropeAmp[sg > 0 ? 1 : 0] = Math.min(0.28, Math.abs(F.vx) * 0.06); SFX.boing();
          if (Math.abs(F.vx) > 3) comicText('BOING!', F.x, 2.3, 0.6, '#7dd3fc', 0.8);
        }
        F.x = clamp(F.x, -LIMIT - 0.5, LIMIT + 0.5);
      }
      F.ropeCd = Math.max(0, (F.ropeCd || 0) - dt);
    });
    const minD = 0.82, d = b.x - a.x;
    if (d < minD) { const push = (minD - d) / 2; a.x -= push; b.x += push; const m = (a.vx + b.vx) / 2; a.vx = lerp(a.vx, m - 0.2, 0.5); b.vx = lerp(b.vx, m + 0.2, 0.5); }
  }

  /* ---- Rounds e fluxo da luta ---- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmt = (t) => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${pad2(t % 60)}`; };
  function resetRoundFighters(full) {
    fighters.forEach((F) => {
      F.pts = 0; F.kdRound = 0; F.punch = null; F.down = false; F.getup = 0; F.stunT = 0; F.guard = false; F.celebrate = false; F.combo = 0; F.vx = 0; F.tauntT = 0;
      F.x = F.idx === 0 ? -1.5 : 1.5; F.stamina = 100; F.invuln = 0; F.fallA.x = 0; F.fallA.v = 0;
      if (full) { F.health = 100; F.kdFight = 0; }
      slots[F.idx].pressQ.length = 0; F.ai.queue.length = 0;
    });
  }
  function startMatch() {
    unlockAudio(); rebuildFightersIfNeeded();
    state.round = 1; state.rounds = []; state.result = null; state.downed = null; state.timeScale = 1;
    resetRoundFighters(true); beginRound(); bgm(true);
    ['lobby-overlay', 'rest-overlay', 'result-overlay', 'pause-overlay'].forEach((id) => $(id).classList.add('hidden'));
    $('top-hud').classList.remove('hidden'); $('dock').classList.remove('hidden');
  }
  function beginRound() {
    state.phase = 'INTRO'; state.phaseT = 0; state.timer = state.roundTime; state.timeScale = 1;
    fighters.forEach((F) => { F.pts = 0; F.kdRound = 0; F.x = F.idx === 0 ? -1.5 : 1.5; F.vx = 0; F.celebrate = false; F.autoMove = 0; });
    banner(`ROUND ${state.round}`, state.round === ROUNDS ? 'ROUND FINAL!' : 'Preparar...'); SFX.start();
  }
  function endRound() {
    SFX.bell(3); const [a, b] = fighters;
    state.rounds.push({ pts: [a.pts, b.pts], kd: [a.kdRound, b.kdRound] });
    state.phase = 'ENDROUND'; state.phaseT = 0; banner('GONGO!', `Fim do round ${state.round}`); fighters.forEach((F) => { F.punch = null; F.guard = false; });
  }
  // pontuação oficial (10-9) de um round, com "ruído" por juiz
  function scoreRound(R, noise) {
    const diff = R.pts[0] - R.pts[1] + noise;
    if (Math.abs(diff) < 1.5) return [10, 10];
    const w = diff > 0 ? 0 : 1, l = 1 - w, kdDiff = R.kd[l] - R.kd[w]; let lo = 9;
    if (kdDiff >= 2) lo = 7; else if (kdDiff >= 1) lo = 8;
    const s = [10, 10]; s[l] = lo; return s;
  }
  function roundsTable(upto, judge) {
    let ta = 0, tb = 0, rows = '';
    state.rounds.slice(0, upto).forEach((R, i) => {
      const s = scoreRound(R, judge ? judge[i] : 0); ta += s[0]; tb += s[1];
      rows += `<tr><td>${i + 1}</td><td class="c-red">${s[0]}</td><td class="c-blue">${s[1]}</td><td>${R.kd[0] ? '🔴 ' + R.kd[0] + 'x ' : ''}${R.kd[1] ? '🔵 ' + R.kd[1] + 'x' : ''}</td></tr>`;
    });
    return { ta, tb, rows };
  }
  function enterRest() {
    state.phase = 'REST'; state.restT = REST_TIME; hideBanner();
    const t = roundsTable(state.rounds.length);
    $('rest-title').textContent = `FIM DO ROUND ${state.round}`;
    $('rest-table').innerHTML = `<table class="score"><tr><th>ROUND</th><th class="c-red">${fighters[0].ch.name.toUpperCase()}</th><th class="c-blue">${fighters[1].ch.name.toUpperCase()}</th><th>QUEDAS</th></tr>${t.rows}<tr><th>TOTAL</th><th class="c-red" style="font-size:16px">${t.ta}</th><th class="c-blue" style="font-size:16px">${t.tb}</th><th></th></tr></table>`;
    $('rest-overlay').classList.remove('hidden');
    fighters.forEach((F) => { F.health = Math.min(100, F.health + 32); F.stamina = 100; F.autoMove = 0; });
  }
  function afterRest() { $('rest-overlay').classList.add('hidden'); state.round++; resetRoundFighters(false); beginRound(); }

  function endMatch(method, winnerIdx, detail) {
    bgm(false); state.phase = 'RESULT'; state.phaseT = 0; state.downed = null;
    const w = winnerIdx == null ? null : fighters[winnerIdx];
    if (w) { w.celebrate = true; foe(w).celebrate = false; SFX.cheer(); }
    let judgesHtml = '', subtitle = detail || '', tableHtml = '';
    if (method === 'DEC') {
      const judges = [0, 1, 2].map(() => state.rounds.map(() => rand(-9, 9)));
      const tot = judges.map((jn) => roundsTable(state.rounds.length, jn)), votes = [0, 0, 0];
      tot.forEach((t) => { if (t.ta > t.tb) votes[0]++; else if (t.tb > t.ta) votes[1]++; });
      judgesHtml = `<div class="judges">${tot.map((t, i) => `<div class="judge">JUIZ ${i + 1}<b><span class="c-red">${t.ta}</span> - <span class="c-blue">${t.tb}</span></b></div>`).join('')}</div>`;
      if (votes[0] === votes[1]) { winnerIdx = null; subtitle = 'Os juízes não se decidem: EMPATE!'; }
      else { winnerIdx = votes[0] > votes[1] ? 0 : 1; const mx = Math.max(votes[0], votes[1]); subtitle = mx === 3 ? 'Decisão unânime dos juízes' : 'Decisão dividida dos juízes'; }
      if (winnerIdx != null) { fighters[winnerIdx].celebrate = true; SFX.cheer(); }
    }
    const t = roundsTable(state.rounds.length);
    tableHtml = state.rounds.length ? `<table class="score"><tr><th>ROUND</th><th class="c-red">${fighters[0].ch.name.toUpperCase()}</th><th class="c-blue">${fighters[1].ch.name.toUpperCase()}</th><th>QUEDAS</th></tr>${t.rows}</table>` : '';
    const wf = winnerIdx == null ? null : fighters[winnerIdx];
    state.result = { method, winnerIdx };
    $('result-title').textContent = wf ? `${wf.ch.name.toUpperCase()} VENCEU!` : 'EMPATE!';
    $('result-title').style.color = wf ? (winnerIdx === 0 ? '#fca5a5' : '#93c5fd') : '#facc15';
    $('result-sub').textContent = (method === 'KO' ? 'NOCAUTE! ' : method === 'TKO' ? 'TKO! ' : '') + subtitle;
    $('result-judges').innerHTML = judgesHtml; $('result-table').innerHTML = tableHtml;
    setTimeout(() => { if (state.phase === 'RESULT') $('result-overlay').classList.remove('hidden'); }, isPreview ? 0 : 1800);
    $('top-hud').classList.add('hidden');
  }

  /* ---- Atualização por fase ---- */
  function updateGame(dt) {
    const [a, b] = fighters; state.phaseT += dt;
    const ph = state.phase;
    if (ph === 'INTRO') {
      if (state.phaseT > 1.5 && state.phaseT - dt <= 1.5) banner('LUTEM!', '', 0);
      if (state.phaseT > 2.3) { hideBanner(); state.phase = 'FIGHT'; state.phaseT = 0; }
    } else if (ph === 'FIGHT') {
      state.timer -= dt; if (state.timer <= 0) { state.timer = 0; endRound(); }
    } else if (ph === 'COUNT') {
      const D = state.downed, att = foe(D);
      state.countT += dt;
      if (state.countT >= 1) {
        state.countT -= 1; state.countN++; SFX.tick(state.countN);
        if (state.countN >= 10) { endMatch('KO', att.idx, `${att.ch.name} nocauteou no round ${state.round}!`); SFX.ko(); banner('NOCAUTE!', `${att.ch.name} venceu por KO`); return; }
      }
      D.meter = Math.max(0, D.meter - 2.4 * dt);
      att.autoMove = att.dir > 0 ? -1 : 1; // vai ao córner neutro
      if (D.meter >= D.need && state.countN >= 3) { D.down = false; D.getup = 1.0; D.health = Math.max(25, 50 - 7 * D.kdRound); D.invuln = 2.2; state.phase = 'GETUP'; state.phaseT = 0; callout(`${D.ch.name} LEVANTOU NO ${state.countN}!`, 1600); SFX.cheer(); }
    } else if (ph === 'GETUP') {
      const D = state.downed; foe(D).autoMove = 0;
      if (D.getup <= 0 && state.phaseT > 1.2) { state.phase = 'FIGHT'; state.downed = null; banner('BOXE!', '', 700); SFX.start(); }
    } else if (ph === 'TKO') {
      if (state.phaseT > 2.8) { const D = state.tkoWho; endMatch('TKO', foe(D).idx, `${foe(D).ch.name} venceu por TKO no round ${state.round}`); }
    } else if (ph === 'ENDROUND') {
      fighters.forEach((F) => { F.autoMove = 0; });
      if (state.phaseT > 2.4) { hideBanner(); if (state.round >= ROUNDS) endMatch('DEC', null, ''); else enterRest(); }
    } else if (ph === 'REST') {
      state.restT -= dt; $('rest-timer').textContent = Math.max(0, Math.ceil(state.restT));
      fighters.forEach((F) => { F.autoMove = Math.abs(F.x) > 3 ? 0 : F.dir > 0 ? -1 : 1; });
      if (state.restT <= 0) afterRest();
    } else if (ph === 'RESULT') {
      if (isPreview && state.phaseT > 5) { startMatch(); }
    }
    const active = state.phase === 'FIGHT';
    const frozen = ['COUNT', 'GETUP', 'TKO', 'RESULT'].includes(state.phase);
    fighters.forEach((F) => { if (frozen) F.autoMove = F.autoMove || 0; });
    stepFighter(a, b, dt, active); stepFighter(b, a, dt, active); physics(dt);
    // watchdog de rede: zera botões se o celular ficou mudo
    slots.forEach((s) => { if (s.conn && performance.now() - s.lastMsg > 600) { s.input.move = 0; s.input.guard = false; s.input.taunt = false; } });
  }

  /* ======================= ANIMAÇÃO ======================= */
  function exprTarget(F, e) {
    const run = F.punch && F.punch.phase !== 'rec';
    Object.assign(e, { brow: 0.35, eye: 1, bulge: 1, cross: 0, mouth: 0.04, mw: 0.1, tongue: 0, cL: 1, cR: 1, spiral: 0 });
    if (F.stamina < 18) { e.mouth = 0.1; e.tongue = 0.45; e.eye = 0.7; e.brow = -0.3; }
    if (F.health < 22) { e.cross = 0.5; e.eye = 0.8; e.tongue = Math.max(e.tongue, 0.25); e.brow = -0.2; }
    if (run) { e.brow = 0.7; e.mouth = 0.1; e.mw = 0.14; e.eye = 0.8; }
    if (F.guard || F.blockT > 0) { e.eye = 0.45; e.brow = 0.6; e.mouth = 0.02; e.mw = 0.12; }
    if (F.tauntT > 0) { e.eye = 1.1; e.brow = 0.9; e.mouth = 0.07; e.mw = 0.2; e.tongue = 1; }
    if (F.celebrate && !F.down) { e.eye = 0.18; e.brow = -0.1; e.mouth = 0.14; e.mw = 0.2; }
    if (F.flinchT > 0) {
      const k = clamp(F.flinchT / 0.7, 0, 1), L = F.flinchLvl;
      if (L < 0.7) { e.eye = 0.12; e.brow = -0.7; e.mouth = 0.1; e.mw = 0.08; e.cL = 1.5; e.cR = 1.5; }
      else { e.eye = 1.7; e.bulge = 1.3; e.cross = 0.9; e.brow = -0.9; e.mouth = 0.22; e.mw = 0.17; e.tongue = 0.5; e.cL = 1.9; e.cR = 1.9; }
      if (F.flinchSide) { (F.flinchSide > 0 ? 'cR' : 'cL') in e && (e[F.flinchSide > 0 ? 'cR' : 'cL'] = 2.5); e[F.flinchSide > 0 ? 'cL' : 'cR'] = 0.8; }
      if (k < 0.5 && L >= 0.7) { e.eye = 1.2; e.cross = 0.4; }
    }
    if (F.down || F.getup > 0) { e.spiral = F.down ? 1 : 0.6; e.tongue = 0.9; e.mouth = 0.13; e.mw = 0.12; e.eye = 1.2; e.brow = -0.6; }
    return e;
  }
  const _g1 = new THREE.Vector3(), _sh = new THREE.Vector3(), _el1 = new THREE.Vector3();
  function animateFighter(F, dt, time) {
    const R = F.rig; if (!R) return;
    const sp = F.sp, e = F.ex, T = exprTarget(F, F._t || (F._t = {}));
    const moving = Math.min(1, Math.abs(F.vx) / 2.2);
    // molas
    const p = F.punch, strike = p && p.phase === 'strike';
    stepSpring(sp.pitch, 0, 240, 11, dt); stepSpring(sp.yaw, 0, 240, 11, dt);
    stepSpring(sp.lean, F.guard ? -0.12 : F.down ? 0 : -0.05, 150, 9, dt);
    stepSpring(sp.twist, p ? p.side * (p.type === 'cross' ? 0.65 : 0.28) * (p.phase === 'rec' ? 0.3 : 1) : 0, 170, 12, dt);
    stepSpring(sp.squash, 0, 220, 8, dt); stepSpring(sp.cl, 1, 160, 5, dt); stepSpring(sp.cr, 1, 160, 5, dt); stepSpring(sp.tail, 0, 90, 4, dt);
    stepSpring(F.fallA, F.down ? 1.52 : 0, F.down ? 70 : 38, F.down ? 7 : 9, dt);
    // expressão suave
    const k = 24;
    ['brow', 'eye', 'bulge', 'cross', 'mouth', 'mw', 'tongue', 'spiral'].forEach((n) => { e[n] = damp(e[n], T[n], n === 'eye' || n === 'cross' ? 40 : k, dt); });
    e.cheekL = damp(e.cheekL, T.cL, 20, dt); e.cheekR = damp(e.cheekR, T.cR, 20, dt);
    // corpo
    const bob = Math.abs(Math.sin(F.t * (F.down ? 0 : 7 + moving * 3))) * (F.down ? 0 : 0.035 + 0.02 * moving);
    R.body.position.y = bob + 0.32 * Math.sin(clamp(F.fallA.x, 0, 1.6)) * 0.9;
    R.body.rotation.z = F.fallA.x * (F.getup > 0 ? 1 : 1);
    R.body.rotation.x = F.down ? Math.sin(F.t * 12) * 0.02 : 0;
    R.root.position.x = F.x; R.root.position.z = F.idx === 0 ? 0.05 : -0.05;
    R.root.rotation.y = F.dir > 0 ? 0 : Math.PI;
    R.upper.rotation.z = sp.lean.x + (strike ? -0.12 : 0); R.upper.rotation.y = sp.twist.x;
    R.upper.rotation.x = F.stamina < 12 ? Math.sin(time * 3 + F.idx) * 0.04 : 0;
    // pernas
    const sw = Math.sin(F.walk * 2) * 0.5 * moving, idle = Math.sin(F.t * 7 + F.idx) * 0.07;
    if (F.down) { R.legs[0].rotation.z = 0.25; R.legs[1].rotation.z = -0.1; }
    else { R.legs[0].rotation.z = 0.2 + sw + idle; R.legs[1].rotation.z = -0.12 - sw - idle; }
    // cabeça
    const sq = 1 + sp.squash.x * 0.05;
    R.head.rotation.z = sp.pitch.x + (F.down ? -0.4 : 0) + (F.tauntT > 0 ? -0.15 : 0);
    R.head.rotation.y = sp.yaw.x; R.head.rotation.x = Math.sin(F.t * 3) * 0.02 + (F.health < 22 && !F.down ? Math.sin(F.t * 2.3) * 0.12 : 0);
    R.head.scale.set(sq, 1 / Math.max(0.7, sq), sq);
    if (R.hairTail) R.hairTail.rotation.z = -sp.pitch.x * 0.8 + sp.tail.x * 0.4 + 0.1;
    // rosto
    R.eyes.forEach((E) => {
      const open = Math.max(0.06, e.eye), bl = e.bulge;
      E.g.scale.set(bl, open * bl, bl);
      E.pu.position.z = -E.s * e.cross * 0.04; E.pu.position.y = Math.sin(time * 4 + F.idx) * 0.012 * e.cross;
      E.pu.scale.setScalar(1 / Math.max(0.6, bl * 0.85));
      E.sp.visible = e.spiral > 0.5; E.pu.visible = !E.sp.visible; if (E.sp.visible) E.sp.rotation.z = time * 9 * (E.s > 0 ? 1 : -1);
    });
    R.brows.forEach((B) => { B.b.rotation.x = -e.brow * 0.5 * B.s; B.b.position.y = 0.215 + (e.brow < 0 ? -e.brow * 0.05 : -e.brow * 0.02) + (e.eye > 1.4 ? 0.04 : 0); });
    R.mouth.scale.set(1, 1, 1); R.mouthIn.scale.set(0.03, Math.max(0.012, e.mouth), e.mw);
    R.guard.visible = e.mouth > 0.07; R.guard.position.set(0.01, e.mouth * 0.7, 0); R.guard.scale.set(1, 1, Math.max(0.5, e.mw / 0.1));
    R.tongue.visible = e.tongue > 0.1; R.tongue.scale.set(0.6, 0.5 * e.tongue, 1.3); R.tongue.position.set(0.02, -e.mouth * 0.8, 0);
    R.cheeks[0].c.scale.setScalar(Math.max(0.5, e.cheekL * sp.cl.x)); R.cheeks[1].c.scale.setScalar(Math.max(0.5, e.cheekR * sp.cr.x));
    // estrelinhas
    const dizzy = F.down || (F.health < 20 && F.stunT > 0) || F.getup > 0;
    R.birds.forEach((b, i) => { b.visible = dizzy; if (dizzy) { const a = time * 4 + i * 2.09; b.position.set(Math.cos(a) * 0.38, 0.52 + Math.sin(a * 2) * 0.03, Math.sin(a) * 0.38); } });
    // braços (IK 2 ossos)
    R.arms.forEach((A, i) => {
      gloveLocal(F, A.s, _g1);
      _sh.copy(R.shoulders[i]); solveElbow(_sh, _g1, A.s, _el1);
      setSeg(A.ua, _sh, _el1); setSeg(A.fa, _el1, _g1); A.elb.position.copy(_el1); A.gl.position.copy(_g1); A.cuff.position.copy(_g1).addScaledVector(_dir.subVectors(_el1, _g1).normalize(), 0.13);
      A.cuff.quaternion.setFromUnitVectors(_up, _dir);
      A.gl.rotation.set(0, 0, 0); if (p && p.side === A.s && p.phase !== 'rec') A.gl.rotation.x = A.s * 0.5;
    });
  }
  function animateRef(dt, time) {
    const [a, b] = fighters; let tx = (a.x + b.x) * 0.5, tz = -1.7, arm = 0.1;
    if (state.phase === 'COUNT' || state.phase === 'GETUP') { const D = state.downed; tx = D.x - D.dir * 0.1; tz = -1.1; arm = Math.PI - 0.2 + Math.sin(state.countT * Math.PI) * -0.8; }
    else if (state.phase === 'TKO') { tz = -1.1; arm = Math.PI * 0.95 + Math.sin(time * 12) * 0.2; tx = state.tkoWho.x; }
    ref.x = damp(ref.x, tx, 6, dt); ref.g.position.x = ref.x; ref.g.position.z = damp(ref.g.position.z, tz, 5, dt);
    ref.a = damp(ref.a, arm, 12, dt); ref.arm.rotation.z = ref.a; ref.arm.rotation.x = 0;
    ref.g.rotation.y = 0;
  }
  function animateRopes(time, dt) {
    ropeAmp[0] = Math.max(0, ropeAmp[0] - dt * 0.35); ropeAmp[1] = Math.max(0, ropeAmp[1] - dt * 0.35);
    ropes.forEach((r) => {
      const amp = r.side < 0 ? 0 : ropeAmp[r.side > 0 ? 1 : 0];
      const off = (r.out.x !== 0 && amp > 0) ? amp * Math.sin(time * 28) * (1.15 - r.h * 0.4) : 0;
      r.m.position.copy(r.base).addScaledVector(r.out, off);
    });
  }

  /* ======================= CÂMERA ======================= */
  const camPos = new THREE.Vector3(5, 2.6, 8), camLook = new THREE.Vector3(0, 1.3, 0), _lt = new THREE.Vector3();
  function updateCamera(dt, time) {
    const [a, b] = fighters, mid = (a.x + b.x) / 2, gap = Math.abs(b.x - a.x), asp = camera.aspect;
    let ang = state.cam === 'side' ? 0 : 0.6, dist = Math.max(7.4, gap * 0.9 + 5.2) * Math.max(1, 1.78 / asp), h = 2.0 + gap * 0.1, lookY = 1.25;
    if (state.phase === 'LOBBY') { ang = 0.55 + Math.sin(time * 0.25) * 0.5; dist = 7.5; h = 2.6; }
    if (state.phase === 'COUNT' || state.phase === 'TKO') { dist *= 0.82; h = 1.4; }
    if (state.phase === 'RESULT' && state.result && state.result.winnerIdx != null) { const w = fighters[state.result.winnerIdx]; ang = 0.45; dist = 4.2; h = 1.6; _lt.set(w.x, 1.4, 0); camPos.lerp(_lt.set(w.x + Math.sin(ang) * dist, h, Math.cos(ang) * dist), 1 - Math.exp(-2 * dt)); camLook.lerp(_lt.set(w.x, 1.4, 0), 1 - Math.exp(-4 * dt)); camera.position.copy(camPos); camera.lookAt(camLook); return; }
    const want = _lt.set(mid + Math.sin(ang) * dist, h, Math.cos(ang) * dist);
    camPos.lerp(want, 1 - Math.exp(-4 * dt));
    camLook.x = damp(camLook.x, mid, 5, dt); camLook.y = damp(camLook.y, lookY, 5, dt); camLook.z = 0;
    state.shake = Math.max(0, state.shake - dt * 0.9);
    const sh = state.shake;
    camera.position.set(camPos.x + (Math.random() - 0.5) * sh, camPos.y + (Math.random() - 0.5) * sh, camPos.z);
    camera.lookAt(camLook);
  }

  /* ======================= HUD ======================= */
  function buildPips() {
    $('round-pips').innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
      let c = 'pip'; const R = state.rounds[i];
      if (R) { const s = scoreRound(R, 0); c += s[0] > s[1] ? ' red' : s[1] > s[0] ? ' blue' : ' draw'; } else if (i === state.round - 1) c += ' cur';
      return `<span class="${c}"></span>`;
    }).join('');
  }
  let pipSig = '';
  function updateHud() {
    if (['LOBBY', 'RESULT'].includes(state.phase)) return;
    fighters.forEach((F, i) => {
      $(`p${i}-name`).textContent = `${F.ch.name.toUpperCase()}${isBot(i) ? ' (NPC)' : ''}`;
      const hp = $(`p${i}-hp`), pc = clamp(F.health, 0, 100);
      hp.style.width = pc + '%'; hp.style.background = `linear-gradient(180deg,hsl(${pc * 1.2},85%,62%),hsl(${pc * 1.2},80%,40%))`;
      $(`p${i}-st`).style.width = clamp(F.stamina, 0, 100) + '%'; $(`p${i}-pts`).textContent = Math.round(F.pts);
      $(`p${i}-kd`).textContent = '✖'.repeat(F.kdRound);
    });
    $('round-label').textContent = `ROUND ${state.round}/${ROUNDS}`; $('round-clock').textContent = fmt(state.timer);
    const sig = state.round + '|' + state.rounds.length; if (sig !== pipSig) { pipSig = sig; buildPips(); }
    const cb = $('count-box');
    if (state.phase === 'COUNT') { cb.classList.remove('hidden'); $('count-num').textContent = Math.max(0, state.countN) || ''; const D = state.downed; $('count-sub').textContent = isBot(D.idx) ? '' : `${D.ch.name}: APERTE OS BOTÕES DE SOCO! ${Math.min(100, Math.round(D.meter / D.need * 100))}%`; }
    else if (state.phase === 'GETUP') { cb.classList.remove('hidden'); $('count-sub').textContent = ''; } else cb.classList.add('hidden');
  }

  /* ======================= REDE (PeerJS) ======================= */
  let hostPeer = null, roomCode = '';
  const makeCode = () => String(Math.floor(1000 + Math.random() * 9000));
  const controllerUrl = (c) => { const u = new URL('controle.html', location.href); u.searchParams.set('sala', c); return u.toString(); };
  function renderQr(code) {
    const url = controllerUrl(code);
    $('room-code-display').textContent = code; $('mini-code').textContent = code; $('open-controller-link').href = url;
    const box = $('qrcode-container'); box.innerHTML = '';
    if (typeof window.QRCode !== 'undefined') new window.QRCode(box, { text: url, width: 176, height: 176, colorDark: '#0f172a', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
  }
  function handleInput(s, msg) {
    s.lastMsg = performance.now();
    s.input.move = clamp(Math.round(msg.move || 0), -1, 1); s.input.guard = !!msg.guard; s.input.taunt = !!msg.taunt;
    const keys = ['sl', 'sr', 'cl', 'cr'];
    if (!s.last) { s.last = {}; keys.forEach((k) => { s.last[k] = msg[k] || 0; if ((msg[k] || 0) > 0) s.pressQ.push(k); }); return; }
    keys.forEach((k) => { const v = msg[k] || 0; if (v !== s.last[k]) { const n = clamp(((v - s.last[k]) + 256) % 256, 1, 3); for (let i = 0; i < n; i++) s.pressQ.push(k); s.last[k] = v; } });
    if (s.pressQ.length > 8) s.pressQ.splice(0, s.pressQ.length - 8);
  }
  function initPeerHost() {
    roomCode = makeCode(); renderQr(roomCode);
    const st = $('peer-status-text');
    if (typeof window.Peer === 'undefined') { st.textContent = 'Modo Local (teclado + NPC)'; return; }
    if (hostPeer) { try { hostPeer.destroy(); } catch (_) {} }
    st.textContent = 'Abrindo sala na rede...';
    const peer = new window.Peer(`${PEER_PREFIX}${roomCode}`, { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] } });
    hostPeer = peer;
    peer.on('open', () => { st.textContent = `Sala ${roomCode} pronta (1 ou 2 celulares)`; });
    peer.on('error', (err) => { if (err && err.type === 'unavailable-id') initPeerHost(); else st.textContent = `Sala ${roomCode} (rede local / sem internet para conectar celulares)`; });
    peer.on('connection', (conn) => {
      if (state.phase !== 'LOBBY' && state.phase !== 'RESULT' && false) return;
      let s = slots.find((x) => !x.conn);
      if (!s || state.mode === 'demo' && isPreview) { conn.on('open', () => { conn.send({ type: 'full' }); setTimeout(() => conn.close(), 300); }); return; }
      s.conn = conn; s.last = null; s.lastMsg = performance.now(); s.pressQ.length = 0;
      if (state.mode === 'demo') state.mode = '1p';
      if (s.lane === 1 && state.mode === '1p') state.mode = '2p';
      conn.on('open', () => {
        conn.send({ type: 'assigned', lane: s.lane, color: COLORS[s.lane], charId: s.charId, characters: CHARS.map((c) => ({ id: c.id, name: c.name, gender: c.gender })) });
        renderLobby(); if (state.phase === 'LOBBY') rebuildFighters();
      });
      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'input') handleInput(s, msg);
        else if (msg.type === 'setChar' && CHARS.some((c) => c.id === msg.charId)) { s.charId = msg.charId; renderLobby(); if (state.phase === 'LOBBY') rebuildFighters(); }
        else if (msg.type === 'meta') {
          if (msg.action === 'start') {
            if (state.phase === 'LOBBY') startMatch(); else if (state.phase === 'FIGHT') pauseGame(); else if (state.paused) resumeGame();
            else if (state.phase === 'REST') state.restT = 0; else if (state.phase === 'RESULT' && !isPreview) startMatch();
          } else if (msg.action === 'cam') cycleCam();
        }
      });
      const gone = () => { if (s.conn === conn) { s.conn = null; s.input.move = 0; s.input.guard = false; s.input.taunt = false; renderLobby(); } };
      conn.on('close', gone); conn.on('error', gone);
    });
  }

  /* ======================= UI / LOBBY ======================= */
  function renderLobby() {
    const grid = $('slots-grid'); grid.innerHTML = '';
    slots.forEach((s, i) => {
      const ch = CHARS.find((c) => c.id === s.charId), bot = isBot(i);
      const status = s.conn ? 'Celular conectado ✓' : bot ? `NPC (${{ easy: 'fácil', normal: 'normal', hard: 'difícil' }[state.diff]})` : i === 0 ? 'Teclado J1 (ou conecte um celular)' : 'Teclado J2 (ou conecte um celular)';
      const card = document.createElement('div'); card.className = `slot-card ${i === 0 ? 'red' : 'blue'}`;
      card.innerHTML = `<div class="slot-top"><span style="color:${COLORS[i].hex}">${COLORS[i].name.toUpperCase()}</span></div><div class="slot-status ${s.conn ? 'ok' : ''}">${status}</div><div class="slot-char-row"><span class="slot-char-name">${ch.name} (${ch.gender === 'F' ? 'Fem' : 'Masc'})</span><span><button class="mini-btn" data-s="${i}" data-d="-1">◀</button> <button class="mini-btn" data-s="${i}" data-d="1">▶</button></span></div>`;
      grid.appendChild(card);
    });
    grid.querySelectorAll('.mini-btn').forEach((b) => b.addEventListener('click', () => cycleChar(+b.dataset.s, +b.dataset.d)));
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
    document.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('active', b.dataset.diff === state.diff));
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === state.cam));
    document.querySelectorAll('[data-time]').forEach((b) => b.classList.toggle('active', +b.dataset.time === state.roundTime));
    $('cam-btn').textContent = `Câmera: ${state.cam === 'side' ? 'De Lado' : '45 Graus'}`;
  }
  function cycleChar(i, d) {
    const other = slots[1 - i].charId; let idx = CHARS.findIndex((c) => c.id === slots[i].charId);
    do { idx = (idx + d + CHARS.length) % CHARS.length; } while (CHARS[idx].id === other);
    slots[i].charId = CHARS[idx].id; const c = slots[i].conn; if (c && c.open) c.send({ type: 'assigned', lane: i, color: COLORS[i], charId: slots[i].charId, characters: CHARS.map((x) => ({ id: x.id, name: x.name, gender: x.gender })) });
    renderLobby(); rebuildFighters();
  }
  function rebuildFightersIfNeeded() { if (!fighters.length || fighters.some((F, i) => F.ch.id !== slots[i].charId)) rebuildFighters(); }
  function cycleCam() { state.cam = state.cam === 'side' ? '45' : 'side'; try { localStorage.setItem('superboxe_cam', state.cam); } catch (_) {} renderLobby(); }
  function pauseGame() { if (!['FIGHT', 'INTRO', 'COUNT'].includes(state.phase)) return; state.paused = true; $('pause-overlay').classList.remove('hidden'); }
  function resumeGame() { state.paused = false; $('pause-overlay').classList.add('hidden'); }
  function toLobby() {
    bgm(false); state.paused = false; state.phase = 'LOBBY'; state.timeScale = 1; state.downed = null;
    ['rest-overlay', 'result-overlay', 'pause-overlay', 'banner', 'count-box', 'callout', 'top-hud', 'dock'].forEach((id) => $(id).classList.add('hidden'));
    $('lobby-overlay').classList.remove('hidden'); rebuildFighters(); resetRoundFighters(true); renderLobby();
  }
  function syncMute() { const t = `Som: ${muted ? 'Desligado' : 'Ligado'}`; $('mute-btn').textContent = t; $('lobby-mute-btn').textContent = t; }
  function toggleFs() {
    const d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) { try { const r = f.call(el); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
  }
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { state.mode = b.dataset.mode; try { localStorage.setItem('superboxe_mode', state.mode); } catch (_) {} renderLobby(); }));
  document.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => { state.diff = b.dataset.diff; try { localStorage.setItem('superboxe_diff', state.diff); } catch (_) {} renderLobby(); }));
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => { state.cam = b.dataset.cam; try { localStorage.setItem('superboxe_cam', state.cam); } catch (_) {} renderLobby(); }));
  document.querySelectorAll('[data-time]').forEach((b) => b.addEventListener('click', () => { state.roundTime = +b.dataset.time; renderLobby(); }));
  $('start-btn').addEventListener('click', startMatch);
  $('rematch-btn').addEventListener('click', startMatch);
  $('back-lobby-btn').addEventListener('click', toLobby); $('pause-lobby-btn').addEventListener('click', toLobby); $('lobby-btn').addEventListener('click', toLobby);
  $('resume-btn').addEventListener('click', resumeGame); $('pause-btn').addEventListener('click', () => (state.paused ? resumeGame() : pauseGame()));
  $('cam-btn').addEventListener('click', cycleCam);
  ['mute-btn', 'lobby-mute-btn'].forEach((id) => $(id).addEventListener('click', () => { muted = !muted; syncMute(); }));
  ['fullscreen-btn', 'lobby-fullscreen-btn'].forEach((id) => $(id).addEventListener('click', toggleFs));
  $('copy-link-btn').addEventListener('click', () => { const u = controllerUrl(roomCode); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => ($('copy-link-btn').textContent = 'Copiado!')).catch(() => window.prompt('Copie o link:', u)); });

  /* ---- Teclado ---- */
  const KEYS = {
    KeyA: [0, 'L'], KeyD: [0, 'R'], KeyS: [0, 'G'], KeyW: [0, 'T'], KeyF: [0, 'sl'], KeyG: [0, 'sr'], KeyR: [0, 'cl'], KeyT: [0, 'cr'],
    ArrowLeft: [1, 'L'], ArrowRight: [1, 'R'], ArrowDown: [1, 'G'], ArrowUp: [1, 'T'], KeyJ: [1, 'sl'], KeyK: [1, 'sr'], KeyU: [1, 'cl'], KeyI: [1, 'cr'],
  };
  const held = { 0: {}, 1: {} };
  function kbSlot(set) { return state.mode === '2p' ? set : 0; }
  function kbRecalc() {
    slots.forEach((s) => { s.kbIn.move = 0; s.kbIn.guard = false; s.kbIn.taunt = false; });
    [0, 1].forEach((set) => {
      const sl = slots[kbSlot(set)], h = held[set];
      if (h.R && !h.L) sl.kbIn.move = 1; else if (h.L && !h.R) sl.kbIn.move = -1;
      if (h.G) sl.kbIn.guard = true; if (h.T) sl.kbIn.taunt = true;
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && !e.repeat) { state.paused ? resumeGame() : pauseGame(); return; }
    if (e.code === 'KeyC' && !e.repeat) { cycleCam(); return; }
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      if (state.phase === 'LOBBY') { e.preventDefault(); startMatch(); return; }
      if (state.phase === 'REST') { state.restT = 0; return; }
    }
    const k = KEYS[e.code]; if (!k) return; e.preventDefault(); if (e.repeat) return;
    const [set, a] = k;
    if (a.length === 2) slots[kbSlot(set)].pressQ.push(a); else { held[set][a] = true; kbRecalc(); }
  });
  window.addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (!k || k[1].length === 2) return; held[k[0]][k[1]] = false; kbRecalc(); });
  window.addEventListener('blur', () => { held[0] = {}; held[1] = {}; kbRecalc(); });
  window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });

  /* ======================= LOOP ======================= */
  let last = performance.now();
  function tick() {
    requestAnimationFrame(tick);
    const now = performance.now(); let dt = Math.min(0.05, (now - last) / 1000); last = now; state.time += dt;
    let sim = dt;
    if (state.paused) sim = 0;
    else if (state.hitStop > 0) { state.hitStop -= dt; sim = 0; }
    else { if (state.slowT > 0) { state.slowT -= dt; state.timeScale = 0.3; } else state.timeScale = 1; sim = dt * state.timeScale; }
    if (sim > 0) { updateGame(sim); crowdHype = Math.max(0.2, crowdHype - sim * 0.06); }
    fighters.forEach((F) => animateFighter(F, sim, state.time));
    if (sim > 0) { animateRef(sim, state.time); updateParts(sim); updateFlyers(sim); }
    animateRopes(state.time, dt); updateCrowd(state.time); updateCamera(dt, state.time); updateHud();
    renderer.render(scene, camera);
  }

  /* ======================= INÍCIO ======================= */
  rebuildFighters(); renderLobby(); syncMute();
  if (isPreview) {
    document.body.classList.add('is-preview'); muted = true; syncMute(); startMatch();
  } else initPeerHost();
  if (params.has('debug')) window.__boxe = { camera, ref, state, fighters, slots, startMatch, knockdown, landHit, PUNCH, endRound, SFX };
  tick();
})();
