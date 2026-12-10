/* SUPER BOXE 3D · Canto do Sossego
 * 3D PBR Cartoon (Three.js) + controle SNES por celular (PeerJS/QR Code).
 * 2 lutadores, 5 rounds, KO / TKO / decisão de 3 juízes + ?preview=1 para Google Sites. */
(() => {
  'use strict';

  const THREE = window.THREE;
  const $ = (id) => document.getElementById(id);

  if (!THREE) {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div style="position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:#070d1d;color:#fff;font:700 20px sans-serif;text-align:center;padding:24px">Não foi possível carregar o motor 3D (sem internet?). Recarregue a página.</div>'
    );
    return;
  }

  /* ======================= GUARD WEBGL & UTILS ======================= */
  const isSoftwareGl = (() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch (_) {
      return false;
    }
  })();

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const damp = (cur, tgt, k, dt) => lerp(cur, tgt, 1 - Math.exp(-k * dt));
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = (t) => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  };

  const params = new URLSearchParams(location.search);
  const previewVal = params.get('preview');
  const isPreview = params.has('preview') && previewVal !== '0' && previewVal !== 'false';

  /* ======================= CONFIGURAÇÃO ======================= */
  const ROUNDS = 5;
  const REST_TIME = 9;
  const LIMIT = 3.72;
  const PEER_PREFIX = 'superboxe-';

  const COLORS = [
    { name: 'Canto Vermelho', hex: '#ef4444', num: 0xe53935, dark: 0x7f1d1d },
    { name: 'Canto Azul', hex: '#3b82f6', num: 0x1e6fe0, dark: 0x1e3a8a },
  ];

  // 6 personagens estilizados alinhados ao elenco Canto do Sossego
  const CHARS = [
    { id: 'bia', name: 'Bia', gender: 'F', skin: 0xf6c7a0, hair: 0x6b3a22, iris: 0x3b82f6, style: 'pony' },
    { id: 'lia', name: 'Lia', gender: 'F', skin: 0x9c6239, hair: 0x18181b, iris: 0x78350f, style: 'afro' },
    { id: 'maya', name: 'Maya', gender: 'F', skin: 0xf8d2b8, hair: 0x9a5b32, iris: 0x16a34a, style: 'puff' },
    { id: 'leo', name: 'Léo', gender: 'M', skin: 0xf7cbb0, hair: 0x9a4b26, iris: 0x2563eb, style: 'tuft' },
    { id: 'teo', name: 'Téo', gender: 'M', skin: 0xd99b66, hair: 0x29180e, iris: 0x451a03, style: 'curly' },
    { id: 'caio', name: 'Caio', gender: 'M', skin: 0xf5c8a8, hair: 0xc2410c, iris: 0x0f766e, style: 'mohawk' },
  ];

  const PUNCH = {
    jab: { wind: 0.065, strike: 0.088, rec: 0.19, dmg: 6.2, reachX: 1.32, stam: 6, kb: 1.85, stun: 0.14 },
    cross: { wind: 0.165, strike: 0.105, rec: 0.33, dmg: 14.5, reachX: 1.15, stam: 15, kb: 4.9, stun: 0.31 },
  };

  const DIFF = {
    easy: { think: [0.35, 0.7], atk: 0.42, def: 0.16, tap: 4.3 },
    normal: { think: [0.22, 0.45], atk: 0.6, def: 0.36, tap: 6.1 },
    hard: { think: [0.12, 0.28], atk: 0.78, def: 0.62, tap: 8.2 },
  };

  const COMIC_HEAD = ['POW!', 'BAM!', 'PAF!', 'TOMA!', 'BOF!', 'ÚI!', 'CRAC!', 'PLAFT!'];
  const COMIC_BODY = ['NO BUCHO!', 'UF!', 'AI BARRIGA!', 'TUF!'];
  const FUNNY_CALL = ['QUE SOCO!', 'ISSO DOEU NA ALMA!', 'VIROU PANQUECA!', 'CABEÇA GIRANDO!', 'ATÉ A VOVÓ SENTIU!'];

  /* ======================= ÁUDIO PROCEDURAL ======================= */
  let actx = null;
  let master = null;
  let muted = false;
  let noiseBuf = null;
  let bellSwing = 0;

  function unlockAudio() {
    try {
      if (!actx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        actx = new AC();
        master = actx.createGain();
        master.gain.value = 0.82;
        master.connect(actx.destination);
        noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (actx.state === 'suspended') actx.resume();
    } catch (_) {}
  }

  ['pointerdown', 'keydown', 'touchstart'].forEach((e) =>
    window.addEventListener(e, unlockAudio, { passive: true })
  );

  function tone(f0, f1, dur, type = 'sine', vol = 0.12, delay = 0) {
    if (!actx || muted) return;
    const t = actx.currentTime + delay;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function noise(dur, vol = 0.2, cut = 1200, type = 'lowpass', attack = 0, delay = 0) {
    if (!actx || muted || !noiseBuf) return;
    const t = actx.currentTime + delay;
    const s = actx.createBufferSource();
    const f = actx.createBiquadFilter();
    const g = actx.createGain();
    s.buffer = noiseBuf;
    f.type = type;
    f.frequency.value = cut;
    g.gain.setValueAtTime(attack ? 0.0001 : vol, t);
    if (attack) g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(master);
    s.start(t);
    s.stop(t + dur + 0.03);
  }

  const SFX = {
    hit(p, body = false) {
      if (body) {
        noise(0.14, 0.2 + 0.2 * p, 420);
        tone(125, 42, 0.2, 'sine', 0.25 + 0.18 * p);
      } else {
        noise(0.12, 0.18 + 0.25 * p, 780);
        tone(175, 48, 0.17, 'sine', 0.22 + 0.2 * p);
        tone(340, 95, 0.07, 'square', 0.055);
      }
    },
    whoosh() {
      noise(0.13, 0.07, 2600, 'bandpass');
    },
    block() {
      noise(0.08, 0.16, 3200, 'highpass');
      tone(240, 150, 0.09, 'triangle', 0.1);
    },
    bell(n = 1) {
      bellSwing = 1.0;
      for (let i = 0; i < n; i++) {
        tone(880, 860, 0.9, 'sine', 0.16, i * 0.28);
        tone(1320, 1300, 0.7, 'sine', 0.08, i * 0.28);
      }
    },
    ooh() {
      noise(1.0, 0.13, 900, 'bandpass', 0.25);
      tone(300, 480, 0.8, 'triangle', 0.04);
    },
    cheer() {
      noise(1.3, 0.15, 1500, 'bandpass', 0.2);
    },
    tick(n) {
      tone(n >= 8 ? 880 : 520, n >= 8 ? 880 : 520, 0.1, 'square', 0.07);
    },
    ko() {
      tone(130, 35, 0.75, 'sawtooth', 0.24);
      noise(0.55, 0.3, 500);
    },
    boing() {
      tone(200, 520, 0.18, 'sine', 0.12);
      tone(520, 180, 0.2, 'sine', 0.1, 0.12);
    },
    start() {
      tone(520, 520, 0.12, 'square', 0.08);
      tone(780, 780, 0.18, 'square', 0.08, 0.14);
    },
  };

  let bgmTimer = null;
  let bgmStep = 0;
  const MEL = [523.25, 659.25, 783.99, 659.25, 880, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 392];
  const BAS = [130.81, 130.81, 196, 196, 174.61, 174.61, 196, 196, 130.81, 130.81, 164.81, 164.81, 146.83, 196, 130.81, 130.81];

  function bgm(on) {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
    if (!on) return;
    bgmTimer = setInterval(() => {
      if (muted || !actx || state.paused || isPreview) return;
      const i = bgmStep++ % 16;
      tone(BAS[i] / 2, BAS[i] / 2, 0.2, 'triangle', 0.05);
      if (i % 2 === 0) tone(MEL[i], MEL[i], 0.16, 'square', 0.018);
    }, 225);
  }

  /* ======================= CENA, PBR & ILUMINAÇÃO ======================= */
  if (THREE.ColorManagement) {
    if ('enabled' in THREE.ColorManagement) THREE.ColorManagement.enabled = true;
    if ('legacyMode' in THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  }

  const ua = navigator.userAgent || '';
  const isSmartTv = /SmartTV|Tizen|NetCast|WebTV|HbbTV|Web0S|VIDAA|CrKey|BRAVIA|AFTB|AFTT|AFTS|Shield/i.test(ua);
  const isMobileOrTv =
    isSmartTv ||
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) ||
    (navigator.maxTouchPoints > 1 && window.innerWidth <= 1200);

  function computeTargetPixelRatio(tier) {
    if (isSoftwareGl) return 1;
    const dpr = window.devicePixelRatio || 1;
    if (tier === 'ultra') {
      return Math.min(0.65, 768 / Math.max(window.innerWidth, 768));
    }
    if (tier === 'light') {
      return Math.min(0.9, 1180 / Math.max(window.innerWidth, 1180));
    }
    return Math.min(dpr, 1.75);
  }

  const mount = $('canvas-mount');
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isSmartTv && window.innerWidth < 1920,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(computeTargetPixelRatio('normal'));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if (THREE.sRGBEncoding) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  mount.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

  const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070c1a);
  const arenaFog = new THREE.FogExp2(0x070c1a, 0.022);
  scene.fog = arenaFog;

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(4.5, 2.7, 8.6);

  // Environment Map procedural (reflexos realistas nos metais, couro das luvas e cetim dos calções)
  let studioEnvTex = null;
  (function buildStudioEnv() {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x0b152c);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(20, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0x0d1b38, side: THREE.BackSide })
      );
      envScene.add(dome);
      const topPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 14),
        new THREE.MeshBasicMaterial({ color: 0xfff3d6, side: THREE.DoubleSide })
      );
      topPanel.position.set(0, 10, 0);
      topPanel.rotation.x = Math.PI / 2;
      envScene.add(topPanel);
      const redGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 6),
        new THREE.MeshBasicMaterial({ color: 0xff5a5a, side: THREE.DoubleSide })
      );
      redGlow.position.set(-10, 3, 2);
      redGlow.rotation.y = Math.PI / 2;
      envScene.add(redGlow);
      const blueGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 6),
        new THREE.MeshBasicMaterial({ color: 0x60a5fa, side: THREE.DoubleSide })
      );
      blueGlow.position.set(10, 3, 2);
      blueGlow.rotation.y = -Math.PI / 2;
      envScene.add(blueGlow);
      studioEnvTex = pmrem.fromScene(envScene, 0.04).texture;
      scene.environment = studioEnvTex;
      envScene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      pmrem.dispose();
    } catch (_) {}
  })();

  // Iluminação 3-pontos + spots dos cantos
  const hemiLight = new THREE.HemisphereLight(0xcbe0ff, 0x261d2b, 0.72);
  scene.add(hemiLight);

  const key = new THREE.DirectionalLight(0xfff4e0, 1.18);
  key.position.set(3.2, 10.5, 6.2);
  key.castShadow = !isSoftwareGl;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6.5, right: 6.5, top: 6, bottom: -6, near: 1, far: 25 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const rimRed = new THREE.DirectionalLight(0xff6b6b, 0.5);
  rimRed.position.set(-7, 5, -5);
  scene.add(rimRed);

  const rimBlue = new THREE.DirectionalLight(0x60a5fa, 0.5);
  rimBlue.position.set(7, 5, -5);
  scene.add(rimBlue);

  const ringSpot = new THREE.SpotLight(0xffe7b8, 1.35, 22, Math.PI / 4, 0.45, 1.2);
  ringSpot.position.set(0, 7.6, 1.2);
  ringSpot.target.position.set(0, 0.8, 0);
  scene.add(ringSpot);
  scene.add(ringSpot.target);

  const mat = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.58, metalness: 0.0 }, o));
  const pmat = (c, o = {}) => new THREE.MeshPhysicalMaterial(Object.assign({ color: c, roughness: 0.32, metalness: 0.08 }, o));
  const mesh = (g, m, shadow = true) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = shadow;
    x.receiveShadow = true;
    return x;
  };
  const srgb = (t) => {
    if ('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
    return t;
  };
  function cvs(w, h, fn) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  }

  /* ======================= RINGUE & ARENA 3D ======================= */
  const shadowTex = new THREE.CanvasTexture(
    cvs(128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 6, 64, 64, 60);
      grad.addColorStop(0, 'rgba(0,0,0,0.62)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.24)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    })
  );

  // Chão da arena com grid sutil
  const floorTex = srgb(
    new THREE.CanvasTexture(
      cvs(512, 512, (g, w, h) => {
        g.fillStyle = '#0e162b';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(148,163,184,0.08)';
        g.lineWidth = 2;
        for (let i = 0; i <= w; i += 64) {
          g.beginPath();
          g.moveTo(i, 0);
          g.lineTo(i, h);
          g.stroke();
          g.beginPath();
          g.moveTo(0, i);
          g.lineTo(w, i);
          g.stroke();
        }
      })
    )
  );
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(16, 16);

  const arenaFloor = mesh(
    new THREE.PlaneGeometry(96, 96),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85, metalness: 0.08 }),
    false
  );
  arenaFloor.rotation.x = -Math.PI / 2;
  arenaFloor.position.y = -1.2;
  scene.add(arenaFloor);

  // Lona do ringue detalhada
  const matTex = srgb(
    new THREE.CanvasTexture(
      cvs(1024, 1024, (g, w, h) => {
        g.fillStyle = '#cbd5e1';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#edf2fa';
        g.fillRect(52, 52, w - 104, h - 104);
        // Textura de lona
        for (let i = 0; i < 4500; i++) {
          g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(30,58,138,0.04)';
          g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        g.strokeStyle = '#1e3a8a';
        g.lineWidth = 14;
        g.strokeRect(52, 52, w - 104, h - 104);

        // Cantos coloridos
        const drawCorner = (cx, cy, dx, dy, fill) => {
          g.fillStyle = fill;
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + dx * 210, cy);
          g.lineTo(cx, cy + dy * 210);
          g.closePath();
          g.fill();
        };
        drawCorner(52, 52, 1, 1, 'rgba(239,68,68,0.92)');
        drawCorner(52, h - 52, 1, -1, 'rgba(239,68,68,0.92)');
        drawCorner(w - 52, 52, -1, 1, 'rgba(59,130,246,0.92)');
        drawCorner(w - 52, h - 52, -1, -1, 'rgba(59,130,246,0.92)');

        // Medalhão central
        g.beginPath();
        g.arc(w / 2, h / 2, 252, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.65)';
        g.fill();
        g.lineWidth = 12;
        g.strokeStyle = '#1e3a8a';
        g.stroke();

        g.beginPath();
        g.arc(w / 2, h / 2, 228, 0, Math.PI * 2);
        g.lineWidth = 5;
        g.strokeStyle = '#dc2626';
        g.stroke();

        g.fillStyle = '#0f172a';
        g.textAlign = 'center';
        g.font = '900 116px Impact, "Barlow Condensed", sans-serif';
        g.fillText('SUPER BOXE', w / 2, h / 2 + 12);
        g.font = '800 50px "Barlow Condensed", Arial, sans-serif';
        g.fillStyle = '#b91c1c';
        g.fillText('CANTO DO SOSSEGO', w / 2, h / 2 + 82);
      })
    )
  );

  // Saia do ringue com patrocínio
  const skirtTex = srgb(
    new THREE.CanvasTexture(
      cvs(1024, 192, (g, w, h) => {
        g.fillStyle = '#10204a';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#facc15';
        g.fillRect(0, 0, w, 14);
        g.fillRect(0, h - 14, w, 14);
        g.fillStyle = '#facc15';
        g.font = '900 72px "Barlow Condensed", Impact, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SUPER BOXE 3D  ·  CANTO DO SOSSEGO', w / 2, h / 2 + 2);
      })
    )
  );

  const apronMesh = mesh(
    new THREE.BoxGeometry(10.0, 1.2, 10.0),
    [
      new THREE.MeshStandardMaterial({ map: skirtTex, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ map: skirtTex, roughness: 0.55 }),
      mat(0x1e293b, { roughness: 0.8 }),
      mat(0x0f172a, { roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ map: skirtTex, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ map: skirtTex, roughness: 0.55 }),
    ]
  );
  apronMesh.position.y = -0.6;
  scene.add(apronMesh);

  const matTop = mesh(
    new THREE.PlaneGeometry(9.45, 9.45),
    new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.78 }),
    false
  );
  matTop.rotation.x = -Math.PI / 2;
  matTop.position.y = 0.01;
  scene.add(matTop);

  // Escadas do ringue e banquinhos nos cantos
  const stepMat = mat(0x475569, { roughness: 0.45, metalness: 0.45 });
  const rubberMat = mat(0x111827, { roughness: 0.85 });
  [-1, 1].forEach((side) => {
    const cornerColor = side < 0 ? 0xe53935 : 0x1e6fe0;
    for (let s = 0; s < 3; s++) {
      const st = mesh(new THREE.BoxGeometry(0.42, 0.34, 1.35), stepMat);
      st.position.set(side * (5.1 + (2 - s) * 0.42), -1.03 + s * 0.34, -2.5);
      scene.add(st);
      const pad = mesh(new THREE.BoxGeometry(0.38, 0.03, 1.28), rubberMat);
      pad.position.set(side * (5.1 + (2 - s) * 0.42), -0.85 + s * 0.34, -2.5);
      scene.add(pad);
    }
    // Banquinho do lutador fora do corner
    const stoolTop = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 14), mat(cornerColor, { roughness: 0.5 }));
    stoolTop.position.set(side * 5.25, -0.35, 3.6);
    scene.add(stoolTop);
    const stoolLeg = mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.85, 10), mat(0xcbd5e1, { metalness: 0.8, roughness: 0.25 }));
    stoolLeg.position.set(side * 5.25, -0.78, 3.6);
    scene.add(stoolLeg);
  });

  // Barricada de segurança ao redor da área do ringue
  const railMat = mat(0x334155, { metalness: 0.55, roughness: 0.35 });
  [
    [0, 6.4, 13.6, 0.12],
    [0, -6.2, 13.6, 0.12],
  ].forEach(([rx, rz, rw, rd]) => {
    const rTop = mesh(new THREE.BoxGeometry(rw, 0.09, rd), railMat, false);
    rTop.position.set(rx, -0.22, rz);
    scene.add(rTop);
  });

  // Postes, tensores metálicos, gongo e cordas elásticas segmentadas
  const ropeMats = [
    pmat(0xef4444, { roughness: 0.34, clearcoat: 0.2 }),
    pmat(0xf8fafc, { roughness: 0.36, clearcoat: 0.2 }),
    pmat(0x3b82f6, { roughness: 0.34, clearcoat: 0.2 }),
  ];
  const steelMat = mat(0xd1d5db, { roughness: 0.22, metalness: 0.88 });
  const brassMat = pmat(0xfacc15, { roughness: 0.18, metalness: 0.92, clearcoat: 0.5 });

  const P = 4.6;
  const ropeHeights = [0.55, 0.95, 1.35];
  [
    [-P, -P, 0xe53935],
    [-P, P, 0xe53935],
    [P, -P, 0x1e6fe0],
    [P, P, 0x1e6fe0],
  ].forEach(([x, z, c]) => {
    const post = mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.75, 14), steelMat);
    post.position.set(x, 0.87, z);
    scene.add(post);

    const cap = mesh(new THREE.SphereGeometry(0.13, 12, 10), steelMat);
    cap.position.set(x, 1.75, z);
    scene.add(cap);

    const pad = mesh(new THREE.CylinderGeometry(0.19, 0.19, 1.12, 16), pmat(c, { roughness: 0.35, clearcoat: 0.25 }));
    pad.position.set(x, 0.88, z);
    scene.add(pad);

    // Tensores metálicos ligando o poste às cordas
    ropeHeights.forEach((h) => {
      const link = mesh(new THREE.TorusGeometry(0.065, 0.02, 8, 12), steelMat, false);
      link.position.set(x - Math.sign(x) * 0.18, h, z - Math.sign(z) * 0.18);
      scene.add(link);
    });
  });

  // Gongo suspenso no poste traseiro esquerdo
  const bellGroup = new THREE.Group();
  bellGroup.position.set(-P - 0.35, 1.55, -P - 0.1);
  const bellDish = mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.11, 18), brassMat);
  bellDish.rotation.z = Math.PI / 2;
  bellGroup.add(bellDish);
  const bellKnob = mesh(new THREE.SphereGeometry(0.06, 10, 8), steelMat, false);
  bellKnob.position.x = 0.06;
  bellGroup.add(bellKnob);
  scene.add(bellGroup);

  // Cordas elásticas segmentadas (9 segmentos para curvar de forma realista ao impacto!)
  const ropes = [];
  const SEG_N = 9;
  function addSegmentedRope(ax, az, bx, bz, h, ci, side, ox, oz, near) {
    const segLen = Math.hypot(bx - ax, bz - az) / SEG_N;
    const baseMat = near ? ropeMats[ci].clone() : ropeMats[ci];
    if (near) {
      baseMat.transparent = true;
      baseMat.opacity = 0.24;
    }
    const segs = [];
    for (let s = 0; s < SEG_N; s++) {
      const u = (s + 0.5) / SEG_N;
      const sx = lerp(ax, bx, u);
      const sz = lerp(az, bz, u);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, segLen * 1.03, 8), baseMat);
      m.position.set(sx, h, sz);
      m.rotation.z = bx !== ax ? Math.PI / 2 : 0;
      m.rotation.x = bz !== az ? Math.PI / 2 : 0;
      m.castShadow = !near;
      scene.add(m);
      segs.push({ m, base: m.position.clone(), u });
    }
    ropes.push({ segs, out: new THREE.Vector3(ox, 0, oz), side, h });
  }

  ropeHeights.forEach((h, i) => {
    addSegmentedRope(-P, -P, P, -P, h, i, -1, 0, -1, false);
    addSegmentedRope(-P, P, P, P, h, i, -1, 0, 1, true);
    addSegmentedRope(-P, -P, -P, P, h, i, 0, -1, 0, false);
    addSegmentedRope(P, -P, P, P, h, i, 1, 1, 0, false);
  });
  const ropeAmp = [0, 0];

  /* ---- Estrutura aérea (Truss de luzes, cones volumétricos e Jumbotron) ---- */
  const trussMat = mat(0x64748b, { metalness: 0.78, roughness: 0.3 });
  const trussGroup = new THREE.Group();
  scene.add(trussGroup);
  // Barras da treliça aérea
  [
    [0, 6.7, -5.6, 12.2, 0.28, 0.28],
    [0, 6.7, 5.6, 12.2, 0.28, 0.28],
    [-6.0, 6.7, 0, 0.28, 0.28, 11.4],
    [6.0, 6.7, 0, 0.28, 0.28, 11.4],
  ].forEach(([tx, ty, tz, tw, th, td]) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), trussMat);
    b.position.set(tx, ty, tz);
    trussGroup.add(b);
  });

  // Refletores e cones de luz suaves
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff6d6 });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff1c4,
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const lightCones = [];
  [
    [-4.2, -4.6, 0.26],
    [0, -4.8, 0.3],
    [4.2, -4.6, 0.26],
    [-4.8, 0, 0],
    [4.8, 0, 0],
  ].forEach(([lx, lz, rotX]) => {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.45, 10), mat(0x1e293b, { metalness: 0.6 }));
    can.position.set(lx, 6.5, lz);
    can.rotation.x = rotX;
    trussGroup.add(can);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10), bulbMat);
    bulb.position.set(lx, 6.26, lz + Math.sin(rotX) * 0.2);
    bulb.rotation.x = Math.PI / 2 + rotX;
    trussGroup.add(bulb);
    if (!isSoftwareGl) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.3, 6.2, 16, 1, true), beamMat);
      cone.position.set(lx * 0.65, 3.3, lz * 0.65);
      cone.rotation.z = lx * 0.06;
      cone.rotation.x = -lz * 0.06;
      trussGroup.add(cone);
      lightCones.push(cone);
    }
  });

  // Jumbotron aéreo dinâmico
  const jumboCanvas = cvs(512, 192, () => {});
  const jumboCtx = jumboCanvas.getContext('2d');
  const jumboTex = srgb(new THREE.CanvasTexture(jumboCanvas));
  let jumboSig = '';
  function updateJumbotron(line1, line2, accent = '#facc15') {
    const sig = `${line1}|${line2}|${accent}`;
    if (sig === jumboSig) return;
    jumboSig = sig;
    jumboCtx.fillStyle = '#091124';
    jumboCtx.fillRect(0, 0, 512, 192);
    jumboCtx.strokeStyle = accent;
    jumboCtx.lineWidth = 8;
    jumboCtx.strokeRect(8, 8, 496, 176);
    jumboCtx.textAlign = 'center';
    jumboCtx.fillStyle = accent;
    jumboCtx.font = '900 66px "Barlow Condensed", Impact, sans-serif';
    jumboCtx.fillText(line1, 256, 86);
    jumboCtx.fillStyle = '#f8fafc';
    jumboCtx.font = '800 34px "Barlow Condensed", Arial, sans-serif';
    jumboCtx.fillText(line2, 256, 146);
    jumboTex.needsUpdate = true;
  }
  updateJumbotron('SUPER BOXE 3D', 'CANTO DO SOSSEGO');
  const jumboMesh = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 1.8, 0.55),
    [
      mat(0x1e293b),
      mat(0x1e293b),
      mat(0x1e293b),
      mat(0x1e293b),
      new THREE.MeshBasicMaterial({ map: jumboTex }),
      new THREE.MeshBasicMaterial({ map: jumboTex }),
    ]
  );
  jumboMesh.position.set(0, 6.95, -5.2);
  scene.add(jumboMesh);

  /* ---- Plateia 3D animada + Flashes de Câmera ---- */
  const CROWD_N = 330;
  const crowdBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.27, 0.62, 8), new THREE.MeshStandardMaterial({ roughness: 0.78 }), CROWD_N);
  const crowdHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.65 }), CROWD_N);
  const crowdArm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.44, 6), new THREE.MeshStandardMaterial({ roughness: 0.75 }), CROWD_N);
  const crowd = [];

  const crowdTiersGroup = new THREE.Group();
  scene.add(crowdTiersGroup);

  (function buildCrowd() {
    const shirt = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xa855f7, 0xe5e7eb, 0x14b8a6];
    const skins = [0xf1c4a0, 0xc68642, 0x8d5524, 0xe0ac69, 0x6b4226, 0xffdbac];
    const tierMat = mat(0x17213e, { roughness: 0.9 });
    const add = (x, y, z, rot) => {
      const i = crowd.length;
      if (i >= CROWD_N) return;
      const sc = rand(0.9, 1.12);
      crowd.push({ x, y, z, rot, ph: Math.random() * 6.28, sp: 4 + Math.random() * 3, sc });
      const col = new THREE.Color(pick(shirt));
      crowdBody.setColorAt(i, col);
      crowdArm.setColorAt(i, col);
      crowdHead.setColorAt(i, new THREE.Color(pick(skins)));
    };
    for (let r = 0; r < 5; r++) {
      const y = r * 0.62;
      const z = -7.6 - r * 1.05;
      const st = mesh(new THREE.BoxGeometry(27, 0.62, 1.05), tierMat, false);
      st.position.set(0, y - 0.3, z);
      crowdTiersGroup.add(st);
      for (let k = 0; k < 25; k++) add(-11.4 + k * 0.95 + (r % 2) * 0.4, y + 0.3, z + 0.1, 0);
    }
    for (let s = -1; s <= 1; s += 2) {
      for (let r = 0; r < 4; r++) {
        const y = r * 0.62;
        const x = s * (7.8 + r * 1.05);
        const st = mesh(new THREE.BoxGeometry(1.05, 0.62, 14.5), tierMat, false);
        st.position.set(x, y - 0.3, -1);
        crowdTiersGroup.add(st);
        for (let k = 0; k < 10; k++) add(x, y + 0.3, -6.2 + k * 1.2 + (r % 2) * 0.45, s);
      }
    }
    crowdBody.frustumCulled = false;
    crowdHead.frustumCulled = false;
    crowdArm.frustumCulled = false;
    if (crowdBody.instanceColor) {
      crowdBody.instanceColor.needsUpdate = true;
      crowdHead.instanceColor.needsUpdate = true;
      crowdArm.instanceColor.needsUpdate = true;
    }
  })();

  crowdBody.castShadow = false;
  crowdHead.castShadow = false;
  crowdArm.castShadow = false;
  scene.add(crowdBody, crowdHead, crowdArm);

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3(1, 1, 1);
  const _e = new THREE.Euler();
  let crowdHype = 0.3;

  function updateCrowd(t, maxCount = CROWD_N, withArms = true) {
    const n = Math.min(crowd.length, maxCount);
    for (let i = 0; i < n; i++) {
      const c = crowd[i];
      const jump = Math.abs(Math.sin(t * c.sp + c.ph)) * (0.04 + 0.35 * crowdHype);
      const yaw = c.rot ? (c.rot > 0 ? -Math.PI / 2 : Math.PI / 2) : 0;
      _e.set(0, yaw, 0);
      _q.setFromEuler(_e);
      _s.set(c.sc, c.sc, c.sc);
      _p.set(c.x, c.y + 0.3 * c.sc + jump, c.z);
      crowdBody.setMatrixAt(i, _m.compose(_p, _q, _s));
      _p.set(c.x, c.y + 0.84 * c.sc + jump, c.z);
      crowdHead.setMatrixAt(i, _m.compose(_p, _q, _s));

      if (withArms) {
        const armWave = Math.sin(t * (c.sp + 2) + c.ph) * 0.32 * crowdHype;
        _e.set(armWave, yaw, c.rot ? 0 : 0.25);
        _q.setFromEuler(_e);
        _p.set(c.x + (c.rot ? 0 : 0.24), c.y + (0.65 + 0.26 * crowdHype) * c.sc + jump, c.z + (c.rot ? 0.24 : 0));
        crowdArm.setMatrixAt(i, _m.compose(_p, _q, _s));
      }
    }
    crowdBody.instanceMatrix.needsUpdate = true;
    crowdHead.instanceMatrix.needsUpdate = true;
    if (withArms) crowdArm.instanceMatrix.needsUpdate = true;
  }

  // Flashes fotográficos na arquibancada
  const flashTex = srgb(
    new THREE.CanvasTexture(
      cvs(64, 64, (g) => {
        const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
        gr.addColorStop(0, '#ffffff');
        gr.addColorStop(0.35, '#fef08a');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
      })
    )
  );
  const crowdFlashes = Array.from({ length: 14 }, () => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: flashTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    sp.scale.set(0.95, 0.95, 1);
    scene.add(sp);
    return { sp, life: 0, max: 0.1 };
  });

  function triggerCrowdFlashes(count = 3) {
    for (let i = 0; i < count; i++) {
      const f = crowdFlashes.find((fl) => fl.life <= 0);
      if (!f || !crowd.length) break;
      const c = pick(crowd);
      f.sp.position.set(c.x, c.y + 1.0, c.z + 0.2);
      f.max = rand(0.07, 0.13);
      f.life = f.max;
    }
  }

  function updateCrowdFlashes(dt) {
    if (Math.random() < (0.04 + crowdHype * 0.26) * (dt * 60)) {
      triggerCrowdFlashes(crowdHype > 0.7 ? 2 : 1);
    }
    crowdFlashes.forEach((f) => {
      if (f.life <= 0) {
        f.sp.material.opacity = 0;
        return;
      }
      f.life -= dt;
      f.sp.material.opacity = clamp(f.life / f.max, 0, 1);
    });
  }

  // Faixa de fundo da arena
  const bannerTex = srgb(
    new THREE.CanvasTexture(
      cvs(1024, 256, (g, w, h) => {
        g.fillStyle = '#7f1d1d';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#facc15';
        g.lineWidth = 12;
        g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#fde047';
        g.textAlign = 'center';
        g.font = '900 116px Impact, "Barlow Condensed", sans-serif';
        g.fillText('SUPER BOXE 3D', w / 2, 134);
        g.fillStyle = '#fff';
        g.font = '800 46px "Barlow Condensed", Arial, sans-serif';
        g.fillText('CANTO DO SOSSEGO · FAMÍLIA EM FESTA', w / 2, 212);
      })
    )
  );
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.2), new THREE.MeshBasicMaterial({ map: bannerTex }));
  bannerMesh.position.set(0, 6.2, -13.4);
  scene.add(bannerMesh);

  /* ======================= EFEITOS DE IMPACTO & CONFETE ======================= */
  const texStar = srgb(
    new THREE.CanvasTexture(
      cvs(64, 64, (g) => {
        g.fillStyle = '#fde047';
        g.strokeStyle = '#a16207';
        g.lineWidth = 3;
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? 11 : 26;
          g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
        g.stroke();
      })
    )
  );

  const texDrop = srgb(
    new THREE.CanvasTexture(
      cvs(64, 64, (g) => {
        g.fillStyle = '#bae6fd';
        g.strokeStyle = '#0369a1';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(32, 6);
        g.quadraticCurveTo(54, 36, 32, 56);
        g.quadraticCurveTo(10, 36, 32, 6);
        g.fill();
        g.stroke();
      })
    )
  );

  const texBurst = srgb(
    new THREE.CanvasTexture(
      cvs(128, 128, (g) => {
        g.fillStyle = '#fff7b0';
        g.strokeStyle = '#f97316';
        g.lineWidth = 5;
        g.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8;
          const r = i % 2 ? 26 : 60;
          g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
        g.stroke();
      })
    )
  );

  const texSpiral = srgb(
    new THREE.CanvasTexture(
      cvs(128, 128, (g) => {
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(64, 64, 62, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#111';
        g.lineWidth = 9;
        g.beginPath();
        for (let a = 0; a < 14; a += 0.2) {
          const r = 3 + a * 4.2;
          g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
        }
        g.stroke();
      })
    )
  );

  const comicTex = {};
  function comicTexture(word, col) {
    const k = word + col;
    if (!comicTex[k]) {
      comicTex[k] = srgb(
        new THREE.CanvasTexture(
          cvs(440, 160, (g, w, h) => {
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = '900 84px Impact, "Barlow Condensed", Arial Black, sans-serif';
            g.lineWidth = 15;
            g.lineJoin = 'round';
            g.strokeStyle = '#1f1300';
            g.strokeText(word, w / 2, h / 2 + 4);
            g.fillStyle = col;
            g.fillText(word, w / 2, h / 2 + 4);
          })
        )
      );
    }
    return comicTex[k];
  }

  const parts = [];
  const partPool = Array.from({ length: 110 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    s.visible = false;
    scene.add(s);
    return s;
  });

  function spawnPart(tex, x, y, z, o = {}) {
    const s = partPool.find((p) => !p.visible);
    if (!s) return null;
    s.material.map = tex;
    s.material.opacity = 1;
    s.material.rotation = o.rot || 0;
    s.material.color.set(o.color || 0xffffff);
    s.material.needsUpdate = true;
    s.position.set(x, y, z);
    s.visible = true;
    s.scale.set(o.w || 0.3, o.h || o.w || 0.3, 1);
    parts.push({
      s,
      vx: o.vx || 0,
      vy: o.vy || 0,
      vz: o.vz || 0,
      g: o.g || 0,
      life: o.life || 0.8,
      max: o.life || 0.8,
      w0: o.w || 0.3,
      h0: o.h || o.w || 0.3,
      grow: o.grow || 1,
      spin: o.spin || 0,
    });
    return s;
  }

  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        parts.splice(i, 1);
        continue;
      }
      p.vy -= p.g * dt;
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += p.vz * dt;
      p.s.material.rotation += p.spin * dt;
      const k = 1 - p.life / p.max;
      const sc = lerp(1, p.grow, easeOut(k));
      p.s.scale.set(p.w0 * sc, p.h0 * sc, 1);
      p.s.material.opacity = clamp(p.life / (p.max * 0.35), 0, 1);
    }
  }

  function comicText(word, x, y, z, col, size = 1) {
    return spawnPart(comicTexture(word, col), x, y, z, {
      w: 1.72 * size,
      h: 0.62 * size,
      vy: 1.15,
      life: 0.95,
      grow: 1.32,
      rot: rand(-0.16, 0.16),
    });
  }

  function burst(x, y, z, n, big) {
    spawnPart(texBurst, x, y, z, { w: 0.22, life: 0.22, grow: big ? 5.8 : 3.6, spin: 2.2 });
    for (let i = 0; i < n; i++) {
      spawnPart(texStar, x, y, z, {
        w: rand(0.15, 0.28),
        vx: rand(-2.8, 2.8),
        vy: rand(0.6, 3.4),
        vz: rand(-1.3, 1.3),
        g: 5.2,
        life: rand(0.5, 0.9),
        spin: rand(-9, 9),
      });
    }
  }

  function sweat(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      spawnPart(texDrop, x, y, z, {
        w: rand(0.11, 0.19),
        vx: rand(-2.6, 2.6),
        vy: rand(1.2, 3.6),
        vz: rand(-1.4, 1.4),
        g: 9.2,
        life: rand(0.5, 0.85),
      });
    }
  }

  // Ondas de choque 3D e rastros de vento de soco
  const shockGeo = new THREE.RingGeometry(0.14, 0.24, 24);
  const shockwaves = [];
  function spawnShockwave(x, y, z, color = 0xfacc15, maxScale = 4.2, tiltY = false) {
    const m = new THREE.Mesh(
      shockGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    m.position.set(x, y, z);
    if (tiltY) m.rotation.y = Math.PI / 2;
    else m.rotation.x = Math.PI / 2;
    scene.add(m);
    shockwaves.push({ m, life: 0.28, max: 0.28, maxScale });
  }

  const slashGeo = new THREE.PlaneGeometry(0.55, 0.14);
  const slashes = [];
  function spawnPunchTrail(x, y, z, dir, color) {
    const m = new THREE.Mesh(
      slashGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    m.position.set(x, y, z);
    m.rotation.z = dir > 0 ? 0.08 : -0.08;
    scene.add(m);
    slashes.push({ m, life: 0.12, max: 0.12 });
  }

  const flyers = [];
  function flyMouthguard(x, y, z, vx) {
    const m = mesh(new THREE.BoxGeometry(0.22, 0.075, 0.1), mat(0xffffff, { roughness: 0.25 }), false);
    m.position.set(x, y, z);
    scene.add(m);
    flyers.push({ m, vx, vy: 3.6, vz: rand(-1.1, 1.1), life: 1.6 });
  }

  // Confete 3D na vitória
  const confettiGeo = new THREE.PlaneGeometry(0.13, 0.08);
  const confettiColors = [0xfacc15, 0xef4444, 0x3b82f6, 0x22c55e, 0xf472b6, 0x38bdf8];
  const confetti = [];
  function spawnVictoryConfetti(wx) {
    const n = isSoftwareGl || state.activeTier === 'light' ? 36 : state.activeTier === 'ultra' ? 18 : 95;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(
        confettiGeo,
        new THREE.MeshBasicMaterial({ color: confettiColors[i % confettiColors.length], side: THREE.DoubleSide })
      );
      m.position.set(wx + rand(-2.6, 2.6), rand(3.5, 6.8), rand(-2.2, 2.2));
      scene.add(m);
      confetti.push({
        m,
        vx: rand(-0.9, 0.9),
        vy: rand(-1.8, -0.8),
        vz: rand(-0.7, 0.7),
        rx: rand(-8, 8),
        ry: rand(-8, 8),
        life: rand(3.5, 6.2),
      });
    }
  }

  function clearVictoryConfetti() {
    for (let i = confetti.length - 1; i >= 0; i--) {
      scene.remove(confetti[i].m);
      confetti[i].m.material.dispose();
    }
    confetti.length = 0;
  }

  function updateFx(dt) {
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        scene.remove(sw.m);
        sw.m.material.dispose();
        shockwaves.splice(i, 1);
        continue;
      }
      const k = 1 - sw.life / sw.max;
      sw.m.scale.setScalar(lerp(1, sw.maxScale, easeOut(k)));
      sw.m.material.opacity = clamp(sw.life / sw.max, 0, 1) * 0.85;
    }

    for (let i = slashes.length - 1; i >= 0; i--) {
      const sl = slashes[i];
      sl.life -= dt;
      if (sl.life <= 0) {
        scene.remove(sl.m);
        sl.m.material.dispose();
        slashes.splice(i, 1);
        continue;
      }
      sl.m.material.opacity = clamp(sl.life / sl.max, 0, 1) * 0.55;
      sl.m.scale.x = lerp(1.0, 1.8, 1 - sl.life / sl.max);
    }

    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i];
      f.life -= dt;
      f.vy -= 11 * dt;
      f.m.position.x += f.vx * dt;
      f.m.position.y += f.vy * dt;
      f.m.position.z += f.vz * dt;
      f.m.rotation.x += 9 * dt;
      f.m.rotation.z += 7 * dt;
      if (f.m.position.y < 0.05) {
        f.m.position.y = 0.05;
        f.vy *= -0.4;
        f.vx *= 0.6;
      }
      if (f.life <= 0) {
        scene.remove(f.m);
        f.m.geometry.dispose();
        flyers.splice(i, 1);
      }
    }

    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.life -= dt;
      c.m.position.x += (c.vx + Math.sin(state.time * 4 + i) * 0.4) * dt;
      c.m.position.y += c.vy * dt;
      c.m.position.z += c.vz * dt;
      c.m.rotation.x += c.rx * dt;
      c.m.rotation.y += c.ry * dt;
      if (c.m.position.y < 0.03 || c.life <= 0) {
        scene.remove(c.m);
        c.m.material.dispose();
        confetti.splice(i, 1);
      }
    }
  }

  let vigTimer = 0;
  function flashVignette(strong = false) {
    const el = $('impact-vignette');
    if (!el) return;
    el.style.background = strong
      ? 'radial-gradient(circle at center, transparent 42%, rgba(239,68,68,0.45) 100%)'
      : 'radial-gradient(circle at center, transparent 54%, rgba(250,204,21,0.3) 100%)';
    el.style.opacity = '1';
    clearTimeout(vigTimer);
    vigTimer = setTimeout(() => {
      el.style.opacity = '0';
    }, strong ? 190 : 120);
  }

  /* ======================= RIG 3D PIXAR/FUTE-PLAY DOS LUTADORES ======================= */
  const _v = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  function setSeg(m, A, B) {
    _v.subVectors(B, A);
    const len = _v.length() || 1e-4;
    m.position.copy(A).addScaledVector(_v, 0.5);
    m.quaternion.setFromUnitVectors(_up, _v.divideScalar(len));
    m.scale.set(1, len, 1);
  }

  const _dir = new THREE.Vector3();
  const _perp = new THREE.Vector3();
  const _pole = new THREE.Vector3();
  function solveElbow(S, T, side, out) {
    const l1 = 0.36;
    const l2 = 0.36;
    _dir.subVectors(T, S);
    let d = _dir.length();
    const dm = l1 + l2 - 0.02;
    if (d > dm) {
      T.copy(S).addScaledVector(_dir, dm / d);
      d = dm;
    }
    if (d < 0.12) d = 0.12;
    _dir.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    _pole.set(-0.26, -1, side * 0.72);
    _perp.copy(_pole).addScaledVector(_dir, -_pole.dot(_dir)).normalize();
    out.copy(S).addScaledVector(_dir, a).addScaledVector(_perp, h);
    return out;
  }

  function disposeObj(o) {
    o.traverse((c) => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) {
        (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose());
      }
    });
  }

  function shade(hex, f) {
    const c = new THREE.Color(hex);
    c.multiplyScalar(f);
    return c;
  }

  function makeSingletTex(colHex) {
    return srgb(
      new THREE.CanvasTexture(
        cvs(256, 256, (g) => {
          g.fillStyle = colHex;
          g.fillRect(0, 0, 256, 256);
          // Faixas esportivas horizontais contínuas (sem emenda feia na malha)
          g.fillStyle = 'rgba(255,255,255,0.92)';
          g.fillRect(0, 22, 256, 16);
          g.fillStyle = '#facc15';
          g.fillRect(0, 108, 256, 22);
          g.fillStyle = 'rgba(255,255,255,0.22)';
          g.fillRect(0, 136, 256, 8);
        })
      )
    );
  }

  function buildRig(F) {
    if (F.root) {
      scene.remove(F.root);
      disposeObj(F.root);
    }
    const ch = F.ch;
    const corner = COLORS[F.idx];
    const cc = corner.num;

    const skin = mat(ch.skin, { roughness: 0.56 });
    const skinD = mat(shade(ch.skin, 0.82).getHex(), { roughness: 0.56 });
    const satin = pmat(cc, { roughness: 0.34, metalness: 0.08, clearcoat: 0.28, clearcoatRoughness: 0.3 });
    const singletMat = new THREE.MeshStandardMaterial({ map: makeSingletTex(corner.hex), roughness: 0.55 });
    const leather = pmat(cc, { roughness: 0.25, metalness: 0.08, clearcoat: 0.52, clearcoatRoughness: 0.24 });
    const white = mat(0xf8fafc, { roughness: 0.42 });
    const goldMat = pmat(0xfacc15, { roughness: 0.28, metalness: 0.65 });
    const dark = mat(0x0f172a, { roughness: 0.35 });
    const hairM = mat(ch.hair, { roughness: 0.72 });
    const irisMat = mat(ch.iris, { roughness: 0.25 });

    const root = new THREE.Group();
    const body = new THREE.Group();
    const hips = new THREE.Group();
    const upper = new THREE.Group();

    // Sombra de contato + anel identificador no chão do ringue
    const groundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 1.45),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
    );
    groundShadow.rotation.x = -Math.PI / 2;
    groundShadow.position.y = 0.02;
    root.add(groundShadow);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.66, 26),
      new THREE.MeshBasicMaterial({ color: cc, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.025;
    root.add(floorRing);

    root.add(body);
    body.add(hips);
    hips.position.y = 0.82;
    hips.add(upper);
    upper.position.y = 0.06;

    const R = { root, body, hips, upper, skin, groundShadow, floorRing };

    // Calção de cetim + cinto dourado + faixa lateral
    const tr = mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.34, 18), satin);
    tr.position.y = -0.02;
    hips.add(tr);

    const wb = mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.075, 18), white);
    wb.position.y = 0.15;
    hips.add(wb);

    const beltBuckle = mesh(new THREE.BoxGeometry(0.06, 0.065, 0.14), goldMat, false);
    beltBuckle.position.set(0.27, 0.15, 0);
    hips.add(beltBuckle);

    [-1, 1].forEach((s) => {
      const stripe = mesh(new THREE.BoxGeometry(0.06, 0.28, 0.05), white, false);
      stripe.position.set(0, -0.03, s * 0.31);
      hips.add(stripe);
    });

    // Pernas + joelhos + botas de boxe com cadarço e sola
    R.legs = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.position.set(0, -0.1, s * 0.155);
      hips.add(g);

      const th = mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.34, 12), skin);
      th.position.y = -0.17;
      g.add(th);

      const knee = mesh(new THREE.SphereGeometry(0.084, 10, 8), skin);
      knee.position.y = -0.34;
      g.add(knee);

      const calf = mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.24, 12), skin);
      calf.position.y = -0.46;
      g.add(calf);

      const cuff = mesh(new THREE.CylinderGeometry(0.086, 0.082, 0.12, 12), satin);
      cuff.position.y = -0.57;
      g.add(cuff);

      const boot = mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), white);
      boot.position.set(0.06, -0.66, 0);
      g.add(boot);

      const sole = mesh(new THREE.BoxGeometry(0.35, 0.04, 0.21), dark, false);
      sole.position.set(0.06, -0.73, 0);
      g.add(sole);

      const toe = mesh(new THREE.SphereGeometry(0.095, 10, 8), satin);
      toe.position.set(0.2, -0.66, 0);
      toe.scale.set(1.05, 0.78, 1);
      g.add(toe);

      return g;
    });

    // Tronco atlético + regata texturizada + ombros deltoides
    const torso = mesh(new THREE.CapsuleGeometry(0.265, 0.34, 8, 16), singletMat);
    torso.position.y = 0.32;
    torso.scale.set(0.84, 1, 1.15);
    upper.add(torso);

    const neck = mesh(new THREE.CylinderGeometry(0.082, 0.095, 0.15, 10), skin);
    neck.position.y = 0.66;
    upper.add(neck);

    R.shoulders = [-1, 1].map((s) => {
      const m = mesh(new THREE.SphereGeometry(0.122, 12, 10), skin);
      m.position.set(0, 0.5, s * 0.31);
      upper.add(m);
      return new THREE.Vector3(0, 0.5, s * 0.31);
    });

    // Braços com IK + luvas de couro com polegar separado e atadura branca
    R.arms = [-1, 1].map((s) => {
      const ua = mesh(new THREE.CylinderGeometry(0.08, 0.072, 1, 10), skin);
      const fa = mesh(new THREE.CylinderGeometry(0.074, 0.062, 1, 10), skin);
      const elb = mesh(new THREE.SphereGeometry(0.078, 10, 8), skin);

      const gloveGroup = new THREE.Group();
      const gl = mesh(new THREE.SphereGeometry(0.17, 16, 14), leather);
      gl.scale.set(1.18, 1.0, 1.05);
      gloveGroup.add(gl);

      const thumb = mesh(new THREE.SphereGeometry(0.078, 10, 8), leather);
      thumb.position.set(0.02, 0.09, -s * 0.13);
      thumb.scale.set(1.2, 0.9, 0.85);
      gloveGroup.add(thumb);

      const glBand = mesh(new THREE.CylinderGeometry(0.12, 0.125, 0.06, 12), goldMat, false);
      glBand.rotation.z = Math.PI / 2;
      glBand.position.set(-0.11, 0, 0);
      gloveGroup.add(glBand);

      const cuff = mesh(new THREE.CylinderGeometry(0.092, 0.088, 0.09, 12), white);
      upper.add(ua, fa, gloveGroup, cuff, elb);
      return { ua, fa, gl: gloveGroup, cuff, elb, s };
    });

    // Cabeça estilo Pixar / Fute-Play
    const head = new THREE.Group();
    head.position.set(0.05, 0.99, 0);
    upper.add(head);
    R.head = head;

    const hs = mesh(new THREE.SphereGeometry(0.365, 28, 22), skin);
    hs.scale.set(1.0, 1.04, 0.98);
    head.add(hs);

    // Orelhas
    [-1, 1].forEach((s) => {
      const ear = mesh(new THREE.SphereGeometry(0.085, 10, 8), skin);
      ear.position.set(-0.02, -0.02, s * 0.35);
      ear.scale.set(0.55, 1, 0.45);
      head.add(ear);
    });

    // Capacete olímpico opcional (toggle no lobby!)
    const gearGroup = new THREE.Group();
    const gearShell = mesh(
      new THREE.SphereGeometry(0.39, 24, 14, Math.PI + 0.92, Math.PI * 2 - 1.84, 0, Math.PI * 0.64),
      leather
    );
    gearShell.material.side = THREE.DoubleSide;
    gearShell.scale.set(1, 1.04, 1);
    gearGroup.add(gearShell);
    [-1, 1].forEach((s) => {
      const earPad = mesh(new THREE.SphereGeometry(0.105, 10, 8), leather);
      earPad.position.set(-0.03, -0.02, s * 0.37);
      earPad.scale.set(0.7, 1, 0.55);
      gearGroup.add(earPad);
    });
    gearGroup.visible = state.headgear;
    head.add(gearGroup);
    R.gear = gearGroup;

    // Cabelo exclusivo dos 6 personagens
    R.hairTail = null;
    const st = ch.style;
    if (st === 'pony') {
      const crown = mesh(new THREE.SphereGeometry(0.382, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM);
      crown.rotation.z = 0.22;
      head.add(crown);
      const g = new THREE.Group();
      g.position.set(-0.36, 0.14, 0);
      head.add(g);
      const tie = mesh(new THREE.SphereGeometry(0.065, 8, 6), satin);
      g.add(tie);
      const t = mesh(new THREE.CapsuleGeometry(0.075, 0.36, 6, 10), hairM);
      t.position.set(-0.04, -0.22, 0);
      t.rotation.z = 0.18;
      g.add(t);
      R.hairTail = g;
    } else if (st === 'afro') {
      [
        [-0.08, 0.22, 0, 0.35],
        [-0.14, 0.12, 0.24, 0.22],
        [-0.14, 0.12, -0.24, 0.22],
        [-0.24, 0.24, 0.15, 0.2],
        [-0.24, 0.24, -0.15, 0.2],
      ].forEach(([x, y, z, r]) => {
        const b = mesh(new THREE.SphereGeometry(r, 12, 10), hairM);
        b.position.set(x, y, z);
        head.add(b);
      });
      const band = mesh(new THREE.TorusGeometry(0.375, 0.036, 8, 22), white);
      band.rotation.order = 'ZYX';
      band.rotation.set(Math.PI / 2, 0, 0.24);
      band.position.y = 0.16;
      head.add(band);
    } else if (st === 'puff') {
      const crown = mesh(new THREE.SphereGeometry(0.38, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM);
      crown.rotation.z = 0.22;
      head.add(crown);
      [
        [-0.18, 0.35, 0.18],
        [-0.18, 0.35, -0.18],
      ].forEach(([x, y, z]) => {
        const b = mesh(new THREE.SphereGeometry(0.16, 12, 10), hairM);
        b.position.set(x, y, z);
        head.add(b);
      });
    } else if (st === 'tuft') {
      const base = mesh(new THREE.SphereGeometry(0.38, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), hairM);
      base.rotation.z = 0.2;
      head.add(base);
      for (let i = 0; i < 4; i++) {
        const sp = mesh(new THREE.ConeGeometry(0.085, 0.22, 8), hairM);
        sp.position.set(0.14 - i * 0.11, 0.41 - i * 0.02, (i % 2 ? 1 : -1) * 0.06);
        sp.rotation.z = -0.35 + i * 0.12;
        head.add(sp);
      }
    } else if (st === 'curly') {
      const base = mesh(new THREE.SphereGeometry(0.38, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), hairM);
      base.rotation.z = 0.2;
      head.add(base);
      for (let i = 0; i < 5; i++) {
        const curl = mesh(new THREE.SphereGeometry(0.12, 10, 8), hairM);
        curl.position.set(0.1 - i * 0.09, 0.38 + (i % 2) * 0.04, (i % 2 ? 1 : -1) * 0.08);
        head.add(curl);
      }
    } else if (st === 'mohawk') {
      for (let i = 0; i < 6; i++) {
        const b = mesh(new THREE.BoxGeometry(0.1, 0.13 + (i % 2) * 0.08, 0.065), hairM);
        b.position.set(-0.2 + i * 0.095, 0.41, 0);
        b.rotation.z = -0.15;
        head.add(b);
      }
    }

    // Rosto expressivo: olhos com íris + brilho specular + espiral KO
    R.eyes = [-1, 1].map((s) => {
      const g = new THREE.Group();
      g.position.set(0.295, 0.075, s * 0.135);
      head.add(g);

      const w = mesh(new THREE.SphereGeometry(0.105, 14, 12), white, false);
      w.scale.set(0.8, 1.05, 1);
      g.add(w);

      const iris = mesh(new THREE.SphereGeometry(0.056, 10, 8), irisMat, false);
      iris.position.set(0.068, 0, 0);
      iris.scale.set(0.65, 1, 1);
      g.add(iris);

      const pu = mesh(new THREE.SphereGeometry(0.038, 10, 8), dark, false);
      pu.position.set(0.082, 0, 0);
      g.add(pu);

      const glint = mesh(new THREE.SphereGeometry(0.015, 6, 6), white, false);
      glint.position.set(0.098, 0.02, 0.02);
      g.add(glint);

      const sp = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, 0.2),
        new THREE.MeshBasicMaterial({ map: texSpiral, transparent: true })
      );
      sp.position.set(0.092, 0, 0);
      sp.rotation.y = Math.PI / 2;
      sp.visible = false;
      g.add(sp);

      return { g, pu, iris, glint, sp, s };
    });

    R.brows = [-1, 1].map((s) => {
      const b = mesh(new THREE.BoxGeometry(0.04, 0.032, 0.135), hairM, false);
      b.position.set(0.285, 0.215, s * 0.135);
      head.add(b);
      return { b, s };
    });

    const nose = mesh(new THREE.SphereGeometry(0.062, 10, 8), skinD, false);
    nose.position.set(0.36, -0.025, 0);
    head.add(nose);

    R.mouth = new THREE.Group();
    R.mouth.position.set(0.328, -0.15, 0);
    head.add(R.mouth);

    R.mouthIn = mesh(new THREE.SphereGeometry(1, 12, 8), dark, false);
    R.mouth.add(R.mouthIn);
    R.guard = mesh(new THREE.BoxGeometry(0.022, 0.036, 0.1), white, false);
    R.mouth.add(R.guard);
    R.tongue = mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0xf472b6), false);
    R.mouth.add(R.tongue);

    // Estrelinhas girando ao redor da cabeça quando tonto/nocauteado
    R.birds = Array.from({ length: 3 }, () => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texStar, transparent: true, depthWrite: false }));
      sp.scale.set(0.22, 0.22, 1);
      sp.visible = false;
      head.add(sp);
      return sp;
    });

    root.traverse((o) => {
      if (o.isMesh) o.receiveShadow = false;
    });

    scene.add(root);
    Object.assign(F, { root, rig: R });
    root.rotation.y = F.dir > 0 ? 0 : Math.PI;
  }

  /* ======================= ESTADO DOS LUTADORES ======================= */
  const spring = (x = 0) => ({ x, v: 0 });
  const stepSpring = (s, tgt, k, c, dt) => {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      s.v += ((tgt - s.x) * k - s.v * c) * h;
      s.x += s.v * h;
    }
  };

  const slots = [0, 1].map((i) => ({
    lane: i,
    conn: null,
    charId: CHARS[i === 0 ? 0 : 3].id,
    input: { move: 0, guard: false, taunt: false },
    kbIn: { move: 0, guard: false, taunt: false },
    pressQ: [],
    last: null,
    lastMsg: 0,
  }));

  const state = {
    phase: 'LOBBY',
    paused: false,
    mode: '1p',
    diff: 'normal',
    cam: '45',
    qualityMode: 'auto',
    activeTier: 'normal',
    headgear: false,
    roundTime: 60,
    round: 1,
    timer: 60,
    phaseT: 0,
    countN: 0,
    countT: 0,
    downed: null,
    hitStop: 0,
    slowT: 0,
    timeScale: 1,
    rounds: [],
    result: null,
    restT: 0,
    shake: 0,
    time: 0,
    tkoWho: null,
  };

  try {
    const c = localStorage.getItem('superboxe_cam');
    const d = localStorage.getItem('superboxe_diff');
    const m = localStorage.getItem('superboxe_mode');
    const g = localStorage.getItem('superboxe_gear');
    if (c === 'side' || c === '45' || c === 'tv') state.cam = c;
    if (DIFF[d]) state.diff = d;
    if (m === '1p' || m === '2p') state.mode = m;
    if (g === 'on') state.headgear = true;
  } catch (_) {}
  if (isPreview) state.mode = 'demo';

  function newFighter(i) {
    return {
      idx: i,
      dir: i === 0 ? 1 : -1,
      ch: CHARS.find((c) => c.id === slots[i].charId),
      x: i === 0 ? -1.5 : 1.5,
      vx: 0,
      health: 100,
      stamina: 100,
      stamT: 0,
      stunT: 0,
      blockT: 0,
      guard: false,
      guardT: 0,
      punch: null,
      down: false,
      getup: 0,
      meter: 0,
      need: 8,
      tauntT: 0,
      tauntCd: 0,
      celebrate: false,
      invuln: 0,
      combo: 0,
      comboT: 0,
      pts: 0,
      kdRound: 0,
      kdFight: 0,
      t: Math.random() * 10,
      walk: 0,
      flinchT: 0,
      flinchLvl: 0,
      flinchSide: 0,
      lostGuardT: 0,
      fallA: spring(0),
      sp: {
        pitch: spring(),
        yaw: spring(),
        lean: spring(),
        twist: spring(),
        squash: spring(),
        tail: spring(),
      },
      ex: { brow: 0.3, eye: 1, eyeL: 1, eyeR: 1, bulge: 1, cross: 0, mouth: 0.04, mw: 0.1, mTilt: 0, tongue: 0, spiral: 0 },
      ai: { t: 0.3, queue: [], qT: 0, guardT: 0, move: 0, tapT: 0, input: { move: 0, guard: false, taunt: false } },
      root: null,
      rig: null,
    };
  }

  let fighters = [];
  function rebuildFighters() {
    fighters.forEach((f) => {
      if (f.root) {
        scene.remove(f.root);
        disposeObj(f.root);
      }
    });
    fighters = [newFighter(0), newFighter(1)];
    fighters.forEach(buildRig);
  }
  const isBot = (i) => !(state.mode === '2p' || (state.mode === '1p' && i === 0));

  /* ---- Árbitro 3D detalhado ---- */
  const ref = (() => {
    const g = new THREE.Group();
    const shirtTex = srgb(
      new THREE.CanvasTexture(
        cvs(128, 128, (cx) => {
          cx.fillStyle = '#f8fafc';
          cx.fillRect(0, 0, 128, 128);
          cx.fillStyle = '#1e293b';
          for (let x = 0; x < 128; x += 24) cx.fillRect(x, 0, 11, 128);
        })
      )
    );
    const w = new THREE.MeshStandardMaterial({ map: shirtTex, roughness: 0.6 });
    const b = mat(0x111827, { roughness: 0.7 });
    const sk = mat(0xe0ac69, { roughness: 0.58 });
    const bowMat = mat(0xdc2626, { roughness: 0.45 });

    const legL = mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.8, 10), b);
    legL.position.set(0, 0.4, -0.1);
    const legR = mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.8, 10), b);
    legR.position.set(0, 0.4, 0.1);
    g.add(legL, legR);

    const tor = mesh(new THREE.CapsuleGeometry(0.22, 0.34, 6, 12), w);
    tor.position.y = 1.15;
    g.add(tor);

    const hd = mesh(new THREE.SphereGeometry(0.21, 16, 12), sk);
    hd.position.y = 1.72;
    g.add(hd);

    const hair = mesh(new THREE.SphereGeometry(0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(0x64748b));
    hair.position.y = 1.74;
    hair.rotation.x = -0.2;
    g.add(hair);

    const tie = mesh(new THREE.BoxGeometry(0.04, 0.06, 0.15), bowMat, false);
    tie.position.set(0.21, 1.47, 0);
    g.add(tie);

    [-1, 1].forEach((s) => {
      const e = mesh(new THREE.SphereGeometry(0.032, 8, 6), b, false);
      e.position.set(0.185, 1.75, s * 0.072);
      g.add(e);
    });

    const arm = new THREE.Group();
    arm.position.set(0, 1.4, 0.27);
    const am = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 8), w);
    am.position.y = -0.27;
    arm.add(am);
    const hand = mesh(new THREE.SphereGeometry(0.085, 8, 6), sk);
    hand.position.y = -0.58;
    arm.add(hand);
    g.add(arm);

    const refSh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.0),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.45 })
    );
    refSh.rotation.x = -Math.PI / 2;
    refSh.position.y = 0.02;
    g.add(refSh);

    g.position.set(0, 0, -1.85);
    scene.add(g);
    return { g, arm, x: 0, a: 0 };
  })();

  /* ======================= LUTA: LÓGICA & FÍSICA ======================= */
  const _gl = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _endVec = new THREE.Vector3();
  const _recVec = new THREE.Vector3();

  function guardPos(F, s, out) {
    if (F.guard || F.blockT > 0) out.set(0.5, 0.94, s * 0.15);
    else out.set(0.42, 0.76, s * 0.2);
    return out;
  }

  function gloveLocal(F, s, out) {
    const p = F.punch;
    if (F.down || F.getup > 0) {
      out.set(0.1 + Math.sin(F.t * 3 + s) * 0.04, -0.12, s * 0.42);
      return out;
    }
    if (F.celebrate || F.tauntT > 0) {
      out.set(0.2, 1.42 + Math.sin(F.t * 14 + s * 1.6) * 0.1, s * 0.46);
      return out;
    }
    guardPos(F, s, out);
    if (F.stunT > 0) {
      out.y -= 0.18 * Math.min(1, F.stunT * 6);
      out.x -= 0.08;
    }
    out.y += Math.sin(F.t * 5 + s) * 0.022;

    if (p && p.side === s) {
      const D = PUNCH[p.type];
      const cross = p.type === 'cross';
      const wind = _a.set(out.x - 0.22, out.y - (cross ? 0.13 : 0.04), s * (cross ? 0.66 : 0.2));
      const end = _endVec.set(D.reachX, cross ? 0.8 : 0.98, cross ? -s * 0.05 : s * 0.1);
      if (p.phase === 'wind') out.lerp(wind, easeOut(p.t / D.wind));
      else if (p.phase === 'strike') {
        const k = easeOut(p.t / D.strike);
        out.copy(wind).lerp(end, k);
        if (cross) out.z += s * 0.52 * Math.sin(Math.PI * k);
      } else {
        const k = easeInOut(p.t / D.rec);
        out.copy(end).lerp(guardPos(F, s, _recVec), k);
      }
    }
    return out;
  }

  function gloveWorld(F, s) {
    gloveLocal(F, s, _gl);
    return { x: F.x + F.dir * _gl.x, y: 0.85 + _gl.y, z: F.dir * _gl.z };
  }

  const foe = (F) => fighters[1 - F.idx];

  function say(text, ms) {
    fighters.forEach((f) => {
      const c = slots[f.idx].conn;
      if (c && c.open) c.send({ type: 'say', text, ms });
    });
  }

  function vib(F, ms) {
    const c = slots[F.idx].conn;
    if (c && c.open) c.send({ type: 'vibrate', ms });
  }

  function callout(text, ms = 1600) {
    const el = $('callout');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(callout.t);
    callout.t = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function banner(title, sub = '', ms = 0) {
    $('banner-title').textContent = title;
    $('banner-sub').textContent = sub;
    const el = $('banner');
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(banner.t);
    if (ms) banner.t = setTimeout(() => el.classList.add('hidden'), ms);
  }

  const hideBanner = () => $('banner').classList.add('hidden');

  function startPunch(F, type, side) {
    if (F.punch) return false;
    F.punch = { type, side, phase: 'wind', t: 0, hit: false };
    F.stamina = Math.max(0, F.stamina - PUNCH[type].stam);
    F.stamT = 0.6;
    F.guard = false;
    return true;
  }

  function landHit(att, def, p, D, zone) {
    const hx = def.x + def.dir * 0.05;
    const guarded = def.guard && def.guardT > 0.06 && def.stunT <= 0 && !def.punch && !def.down;
    let power = D.dmg * (0.6 + 0.4 * clamp(att.stamina / 55, 0, 1)) * (zone === 'body' ? 0.68 : 1);

    if (guarded) {
      def.stamina = Math.max(0, def.stamina - power * 1.3);
      def.blockT = 0.25;
      def.vx += att.dir * D.kb * 0.25;
      att.vx -= att.dir * D.kb * 0.08;
      att.combo = 0;
      SFX.block();
      state.hitStop = Math.max(state.hitStop, 0.03);
      state.shake = Math.max(state.shake, 0.025);
      burst(hx - att.dir * 0.3, 1.7, 0.05, 3, false);
      spawnShockwave(hx - att.dir * 0.28, 1.65, 0.15, 0x93c5fd, 2.2, true);
      comicText(pick(['BLOCK!', 'PAREDÃO!']), hx, 2.28, 0.4, '#e5e7eb', 0.65);
      def.sp.lean.v -= 1.2;
      vib(def, 20);
      if (def.stamina <= 0) {
        def.stunT = 0.72;
        def.guard = false;
        callout('GUARDA QUEBRADA!');
        def.flinchT = 0.7;
        def.flinchLvl = 1.05;
        def.flinchSide = 0;
        spawnShockwave(hx, 1.75, 0.2, 0xfacc15, 3.6, true);
      }
      return;
    }

    const counter = !!(def.punch && (def.punch.phase === 'wind' || def.punch.phase === 'strike'));
    if (counter) power *= 1.35;

    att.combo = att.comboT > 0 ? att.combo + 1 : 1;
    att.comboT = 1.15;
    power *= 1 + Math.min(att.combo - 1, 4) * 0.06;

    def.health -= power;
    att.pts += power * (counter ? 1.25 : 1) * (1 + 0.1 * (att.combo - 1));
    if (zone === 'body') {
      def.stamina = Math.max(0, def.stamina - power * 0.72);
    }

    if (def.punch && def.punch.phase !== 'strike') def.punch = null;
    def.stunT = Math.max(def.stunT, D.stun * (counter ? 1.3 : 1) * (zone === 'body' ? 0.8 : 1));
    def.guard = false;
    def.vx += att.dir * D.kb * (counter ? 1.25 : 1) * (zone === 'body' ? 0.72 : 1);
    att.vx -= att.dir * D.kb * 0.06;

    const heavy = power >= 12;
    const cross = p.type === 'cross';
    const side = cross ? -p.side : 0;

    def.flinchT = heavy ? 0.78 : 0.45;
    def.flinchLvl = clamp(power / 14, 0.3, 1.6);
    def.flinchSide = side;

    // Molas de reação da cabeça/tronco
    def.sp.pitch.v += clamp(4 + power * 0.46, 4, 14.5) * (zone === 'body' ? 0.38 : 1);
    if (cross) def.sp.yaw.v += -p.side * clamp(8 + power * 0.5, 8, 15.5);
    else def.sp.yaw.v += rand(-2, 2);
    def.sp.lean.v += zone === 'body' ? -4.8 : 2.2 + power * 0.28;
    def.sp.twist.v += -p.side * 3.1 * (cross ? 1.65 : 0.65);
    def.sp.squash.v -= 3.2 + power * 0.26;
    def.sp.tail.v += 8.5;

    // Efeitos visuais de alto impacto
    const hy = zone === 'body' ? 1.15 : 1.83;
    burst(hx - att.dir * 0.25, hy, 0.15, heavy ? 9 : 4, heavy);
    sweat(hx, hy + 0.2, 0.1, heavy ? 7 : 3);
    if (heavy || counter) {
      spawnShockwave(hx - att.dir * 0.22, hy, 0.25, counter ? 0xf87171 : 0xfacc15, heavy ? 4.2 : 3.0, true);
      flashVignette(counter);
      triggerCrowdFlashes(2);
    }

    const word = zone === 'body' ? pick(COMIC_BODY) : pick(COMIC_HEAD);
    comicText(
      word,
      hx - att.dir * 0.2,
      hy + 0.58,
      0.52,
      pick(['#fde047', '#fb923c', '#f87171', '#a3e635']),
      heavy ? 1.15 : 0.85
    );

    if (power >= 15 && zone === 'head') {
      flyMouthguard(hx, 1.75, 0, att.dir * rand(2.2, 4.2));
      def.lostGuardT = 3.2;
    }
    SFX.hit(clamp(power / 18, 0, 1), zone === 'body');
    if (heavy) SFX.ooh();

    state.hitStop = Math.max(state.hitStop, 0.04 + power * 0.004);
    state.shake = Math.max(state.shake, 0.055 + power * 0.013);
    crowdHype = Math.min(1, crowdHype + 0.09 + power * 0.012);
    vib(def, heavy ? 85 : 35);

    if (counter) callout('CONTRA-ATAQUE!', 950);
    else if (att.combo >= 3) callout(`COMBO x${att.combo}!`, 950);
    else if (power >= 16) callout(pick(FUNNY_CALL), 1100);

    if (def.health <= 0 || (power >= 18 && def.health < 18)) knockdown(def, att);
  }

  function tryHit(att, def, p, D) {
    if (def.down || def.getup > 0 || def.invuln > 0) return false;
    const g = gloveWorld(att, p.side);
    const hx = def.x + def.dir * 0.05;
    const dh = Math.hypot(g.x - hx, g.y - 1.83, g.z);
    const db = Math.hypot(g.x - def.x, g.y - 1.15, g.z);
    const zone = dh < 0.62 ? 'head' : db < 0.66 ? 'body' : null;
    if (!zone) return false;
    landHit(att, def, p, D, zone);
    return true;
  }

  function knockdown(def, att) {
    def.health = 0;
    def.down = true;
    def.getup = 0;
    def.punch = null;
    def.guard = false;
    def.kdRound++;
    def.kdFight++;
    att.pts += 28;
    att.celebrate = false;
    def.vx += att.dir * 5.2;
    def.need = 8 + 5 * (def.kdRound - 1);
    def.meter = 0;
    def.flinchT = 1;
    def.flinchLvl = 1.6;

    state.downed = def;
    state.countN = 0;
    state.countT = -1.4;
    state.slowT = 0.78;
    state.hitStop = Math.max(state.hitStop, 0.14);
    state.shake = 0.38;

    SFX.ko();
    SFX.ooh();
    crowdHype = 1;
    vib(def, 260);
    flashVignette(true);
    triggerCrowdFlashes(6);
    spawnShockwave(def.x, 0.15, 0, 0xfacc15, 7.5, false);
    comicText('NOCAUTE!', def.x, 2.65, 0.6, '#fde047', 1.55);

    if (def.kdRound >= 3 || def.kdFight >= 4) {
      state.phase = 'TKO';
      state.phaseT = 0;
      state.tkoWho = def;
      state.slowT = 1.0;
      updateJumbotron('TKO!', 'LUTA ENCERRADA', '#ef4444');
      banner(
        'TKO!',
        def.kdRound >= 3 ? 'Terceira queda no round: o juiz para a luta!' : 'Quarta queda na luta: o juiz para a luta!'
      );
    } else {
      state.phase = 'COUNT';
      updateJumbotron('QUEDA!', `CONTAGEM · ${def.ch.name.toUpperCase()}`, '#facc15');
      callout(`QUEDA ${def.kdRound}! O JUIZ COMEÇA A CONTAR`, 1800);
      if (!isBot(def.idx)) say('APERTE OS BOTÕES DE SOCO!', 4000);
    }
  }

  /* ---- Entrada / IA ---- */
  function getInput(F) {
    if (isBot(F.idx)) return F.ai.input;
    const s = slots[F.idx];
    return {
      move: s.input.move || s.kbIn.move,
      guard: s.input.guard || s.kbIn.guard,
      taunt: s.input.taunt || s.kbIn.taunt,
    };
  }

  function aiThink(F, o, dt) {
    const ai = F.ai;
    const D = DIFF[state.diff];
    const inp = ai.input;
    const q = slots[F.idx].pressQ;
    const dist = Math.abs(o.x - F.x);
    const toward = Math.sign(o.x - F.x);

    if (F.down) {
      ai.tapT -= dt;
      const rate = D.tap * rand(0.7, 1.15);
      if (ai.tapT <= 0) {
        q.push('sl');
        ai.tapT = 1 / rate;
      }
      inp.move = 0;
      inp.guard = false;
      return;
    }

    ai.t -= dt;
    ai.guardT -= dt;
    ai.qT -= dt;
    inp.guard = ai.guardT > 0 && !F.punch;
    inp.taunt = false;
    if (ai.queue.length && ai.qT <= 0 && !F.punch && F.stunT <= 0) {
      q.push(ai.queue.shift());
      ai.qT = rand(0.05, 0.18);
    }
    if (ai.t > 0) {
      inp.move = ai.move;
      return;
    }
    ai.t = rand(D.think[0], D.think[1]);
    const threat = o.punch && (o.punch.phase === 'wind' || o.punch.phase === 'strike') && dist < 2.1;
    if (threat && Math.random() < D.def) {
      ai.guardT = rand(0.35, 0.7);
      ai.move = Math.random() < 0.4 ? -toward : 0;
      ai.queue.length = 0;
      return;
    }
    if (F.stamina < 22 && Math.random() < 0.7) {
      ai.guardT = rand(0.4, 0.9);
      ai.move = dist < 2 ? -toward : 0;
      return;
    }
    if (o.down || F.stunT > 0) {
      ai.move = 0;
      return;
    }
    if (dist > 1.95) {
      ai.move = toward;
      return;
    }
    if (dist < 0.95) {
      if (Math.random() < 0.55) ai.move = -toward;
      else {
        ai.move = 0;
        ai.queue.push(pick(['cl', 'cr']));
      }
      return;
    }
    if (Math.random() < D.atk) {
      const combos = [
        ['sl', 'sr'],
        ['sl', 'sl', 'cr'],
        ['sr', 'cl'],
        ['cl'],
        ['cr'],
        ['sl', 'sr', 'sl', 'cr'],
        ['sr'],
      ];
      ai.queue = pick(combos).slice(0, state.diff === 'easy' ? 2 : 4);
      ai.move = 0;
    } else {
      ai.move = Math.random() < 0.5 ? -toward : dist > 1.5 ? toward : 0;
    }
  }

  function stepFighter(F, o, dt, active) {
    F.t += dt;
    const q = slots[F.idx].pressQ;
    if (isBot(F.idx) && active) aiThink(F, o, dt);
    else if (isBot(F.idx)) {
      F.ai.input.move = 0;
      F.ai.input.guard = false;
    }

    const inp = getInput(F);
    F.comboT = Math.max(0, F.comboT - dt);
    if (F.comboT <= 0) F.combo = 0;
    F.blockT = Math.max(0, F.blockT - dt);
    F.invuln = Math.max(0, F.invuln - dt);
    F.tauntCd = Math.max(0, F.tauntCd - dt);
    F.flinchT = Math.max(0, F.flinchT - dt);
    F.lostGuardT = Math.max(0, F.lostGuardT - dt);
    F.stamT = Math.max(0, F.stamT - dt);
    if (!F.punch && F.stamT <= 0 && F.stunT <= 0 && !F.down) {
      F.stamina = Math.min(100, F.stamina + (F.guard ? 9 : 17) * dt);
    }

    let target = 0;
    if (F.down) {
      const taps = q.length;
      q.length = 0;
      F.meter += taps;
      F.vx *= Math.exp(-2.2 * dt);
    } else if (F.getup > 0) {
      F.getup -= dt;
      F.vx *= Math.exp(-5 * dt);
      if (F.getup <= 0) F.getup = 0;
    } else {
      F.stunT = Math.max(0, F.stunT - dt);
      const canAct = active && F.stunT <= 0 && F.tauntT <= 0;
      F.tauntT = Math.max(0, F.tauntT - dt);
      F.guard = canAct && inp.guard && !F.punch;
      F.guardT = F.guard ? F.guardT + dt : 0;

      if (canAct && inp.taunt && F.tauntCd <= 0 && !F.punch) {
        F.tauntT = 0.9;
        F.tauntCd = 4;
        F.stamina = Math.min(100, F.stamina + 10);
        crowdHype = Math.min(1, crowdHype + 0.16);
        SFX.cheer();
      }

      if (canAct) {
        while (q.length) {
          const ev = q[0];
          if (!F.punch) {
            q.shift();
            startPunch(F, ev[0] === 's' ? 'jab' : 'cross', ev[1] === 'l' ? -1 : 1);
          } else if (F.punch.phase === 'rec' && F.punch.t > PUNCH[F.punch.type].rec * 0.55) {
            F.punch = null;
            q.shift();
            startPunch(F, ev[0] === 's' ? 'jab' : 'cross', ev[1] === 'l' ? -1 : 1);
          } else if (q.length > 2) q.shift();
          else break;
        }
      } else if (!active || F.stunT > 0) {
        if (q.length > 3) q.length = 0;
      }

      if (F.punch) {
        const p = F.punch;
        const D = PUNCH[p.type];
        p.t += dt;
        if (p.phase === 'wind' && p.t >= D.wind) {
          p.phase = 'strike';
          p.t = 0;
          SFX.whoosh();
          const gw = gloveWorld(F, p.side);
          spawnPunchTrail(gw.x + F.dir * 0.35, gw.y, gw.z, F.dir, COLORS[F.idx].num);
        } else if (p.phase === 'strike') {
          if (!p.hit && p.t / D.strike >= 0.45 && tryHit(F, o, p, D)) p.hit = true;
          if (p.t >= D.strike) {
            p.phase = 'rec';
            p.t = 0;
          }
        } else if (p.phase === 'rec' && p.t >= D.rec) {
          F.punch = null;
        }
      }

      const mv = canAct ? inp.move : active ? 0 : F.autoMove || 0;
      let spd = 2.25;
      if (mv * F.dir < 0) spd = 1.92;
      if (F.punch) spd *= 0.35;
      if (F.guard) spd *= 0.55;
      if (F.stamina < 10) spd *= 0.7;
      if (F.health < 20) spd *= 0.75;
      target = clamp(mv, -1, 1) * spd;
    }

    const acc = target === 0 ? 14 : 22;
    F.vx += clamp(target - F.vx, -acc * dt, acc * dt);
    F.walk += Math.abs(F.vx) * dt * 3.2;
  }

  function physics(dt) {
    const [a, b] = fighters;
    fighters.forEach((F) => {
      F.x += F.vx * dt;
      const over = Math.abs(F.x) - LIMIT;
      if (over > 0) {
        const sg = Math.sign(F.x);
        F.vx -= sg * over * 110 * dt;
        F.vx *= Math.max(0, 1 - 3 * dt);
        if (Math.abs(F.vx) > 1.5 && over > 0.12 && (F.ropeCd || 0) <= 0) {
          F.ropeCd = 0.35;
          ropeAmp[sg > 0 ? 1 : 0] = Math.min(0.38, Math.abs(F.vx) * 0.075);
          SFX.boing();
          if (Math.abs(F.vx) > 3) comicText('BOING!', F.x, 2.3, 0.6, '#7dd3fc', 0.85);
        }
        F.x = clamp(F.x, -LIMIT - 0.5, LIMIT + 0.5);
      }
      F.ropeCd = Math.max(0, (F.ropeCd || 0) - dt);
    });
    const minD = 0.84;
    const d = b.x - a.x;
    if (d < minD) {
      const push = (minD - d) / 2;
      a.x -= push;
      b.x += push;
      const m = (a.vx + b.vx) / 2;
      a.vx = lerp(a.vx, m - 0.2, 0.5);
      b.vx = lerp(b.vx, m + 0.2, 0.5);
    }
  }

  /* ---- Rounds e fluxo da luta ---- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmt = (t) => {
    const x = Math.max(0, Math.ceil(t));
    return `${Math.floor(x / 60)}:${pad2(x % 60)}`;
  };

  function resetRoundFighters(full) {
    fighters.forEach((F) => {
      F.pts = 0;
      F.kdRound = 0;
      F.punch = null;
      F.down = false;
      F.getup = 0;
      F.stunT = 0;
      F.guard = false;
      F.celebrate = false;
      F.combo = 0;
      F.vx = 0;
      F.tauntT = 0;
      F.x = F.idx === 0 ? -1.5 : 1.5;
      F.stamina = 100;
      F.invuln = 0;
      F.fallA.x = 0;
      F.fallA.v = 0;
      if (full) {
        F.health = 100;
        F.kdFight = 0;
        F.lostGuardT = 0;
      }
      slots[F.idx].pressQ.length = 0;
      F.ai.queue.length = 0;
    });
  }

  function startMatch() {
    unlockAudio();
    clearVictoryConfetti();
    rebuildFightersIfNeeded();
    state.round = 1;
    state.rounds = [];
    state.result = null;
    state.downed = null;
    state.timeScale = 1;
    ringSpot.color.setHex(0xffe7b8);
    ringSpot.target.position.set(0, 0.8, 0);
    ringSpot.intensity = 1.35;

    resetRoundFighters(true);
    beginRound();
    bgm(true);
    ['lobby-overlay', 'rest-overlay', 'result-overlay', 'pause-overlay'].forEach((id) =>
      $(id).classList.add('hidden')
    );
    $('top-hud').classList.remove('hidden');
    $('dock').classList.remove('hidden');
  }

  function beginRound() {
    state.phase = 'INTRO';
    state.phaseT = 0;
    state.timer = state.roundTime;
    state.timeScale = 1;
    fighters.forEach((F) => {
      F.pts = 0;
      F.kdRound = 0;
      F.x = F.idx === 0 ? -1.5 : 1.5;
      F.vx = 0;
      F.celebrate = false;
      F.autoMove = 0;
    });
    updateJumbotron(`ROUND ${state.round}/${ROUNDS}`, `${fighters[0].ch.name.toUpperCase()} VS ${fighters[1].ch.name.toUpperCase()}`);
    banner(`ROUND ${state.round}`, state.round === ROUNDS ? 'ROUND FINAL!' : 'Preparar...');
    SFX.start();
  }

  function endRound() {
    SFX.bell(3);
    const [a, b] = fighters;
    state.rounds.push({ pts: [a.pts, b.pts], kd: [a.kdRound, b.kdRound] });
    state.phase = 'ENDROUND';
    state.phaseT = 0;
    updateJumbotron('GONGO!', `FIM DO ROUND ${state.round}`);
    banner('GONGO!', `Fim do round ${state.round}`);
    fighters.forEach((F) => {
      F.punch = null;
      F.guard = false;
    });
  }

  function scoreRound(R, noiseAmt) {
    const diff = R.pts[0] - R.pts[1] + noiseAmt;
    if (Math.abs(diff) < 1.5) return [10, 10];
    const w = diff > 0 ? 0 : 1;
    const l = 1 - w;
    const kdDiff = R.kd[l] - R.kd[w];
    let lo = 9;
    if (kdDiff >= 2) lo = 7;
    else if (kdDiff >= 1) lo = 8;
    const s = [10, 10];
    s[l] = lo;
    return s;
  }

  function roundsTable(upto, judge) {
    let ta = 0;
    let tb = 0;
    let rows = '';
    state.rounds.slice(0, upto).forEach((R, i) => {
      const s = scoreRound(R, judge ? judge[i] : 0);
      ta += s[0];
      tb += s[1];
      rows += `<tr><td>${i + 1}</td><td class="c-red">${s[0]}</td><td class="c-blue">${s[1]}</td><td>${
        R.kd[0] ? '🔴 ' + R.kd[0] + 'x ' : ''
      }${R.kd[1] ? '🔵 ' + R.kd[1] + 'x' : ''}</td></tr>`;
    });
    return { ta, tb, rows };
  }

  function enterRest() {
    state.phase = 'REST';
    state.restT = REST_TIME;
    hideBanner();
    const t = roundsTable(state.rounds.length);
    $('rest-title').textContent = `FIM DO ROUND ${state.round}`;
    $('rest-table').innerHTML = `<table class="score"><tr><th>ROUND</th><th class="c-red">${fighters[0].ch.name.toUpperCase()}</th><th class="c-blue">${fighters[1].ch.name.toUpperCase()}</th><th>QUEDAS</th></tr>${
      t.rows
    }<tr><th>TOTAL</th><th class="c-red" style="font-size:16px">${t.ta}</th><th class="c-blue" style="font-size:16px">${t.tb}</th><th></th></tr></table>`;
    $('rest-overlay').classList.remove('hidden');
    fighters.forEach((F) => {
      F.health = Math.min(100, F.health + 32);
      F.stamina = 100;
      F.autoMove = 0;
    });
  }

  function afterRest() {
    $('rest-overlay').classList.add('hidden');
    state.round++;
    resetRoundFighters(false);
    beginRound();
  }

  function endMatch(method, winnerIdx, detail) {
    bgm(false);
    state.phase = 'RESULT';
    state.phaseT = 0;
    state.downed = null;

    const w = winnerIdx == null ? null : fighters[winnerIdx];
    if (w) {
      w.celebrate = true;
      foe(w).celebrate = false;
      SFX.cheer();
    }

    let judgesHtml = '';
    let subtitle = detail || '';
    if (method === 'DEC') {
      const judges = [0, 1, 2].map(() => state.rounds.map(() => rand(-9, 9)));
      const tot = judges.map((jn) => roundsTable(state.rounds.length, jn));
      const votes = [0, 0, 0];
      tot.forEach((t) => {
        if (t.ta > t.tb) votes[0]++;
        else if (t.tb > t.ta) votes[1]++;
      });
      judgesHtml = `<div class="judges">${tot
        .map((t, i) => `<div class="judge">JUIZ ${i + 1}<b><span class="c-red">${t.ta}</span> - <span class="c-blue">${t.tb}</span></b></div>`)
        .join('')}</div>`;
      if (votes[0] === votes[1]) {
        winnerIdx = null;
        subtitle = 'Os juízes não se decidem: EMPATE!';
      } else {
        winnerIdx = votes[0] > votes[1] ? 0 : 1;
        const mx = Math.max(votes[0], votes[1]);
        subtitle = mx === 3 ? 'Decisão unânime dos juízes' : 'Decisão dividida dos juízes';
      }
      if (winnerIdx != null) {
        fighters[winnerIdx].celebrate = true;
        SFX.cheer();
      }
    }

    const t = roundsTable(state.rounds.length);
    const tableHtml = state.rounds.length
      ? `<table class="score"><tr><th>ROUND</th><th class="c-red">${fighters[0].ch.name.toUpperCase()}</th><th class="c-blue">${fighters[1].ch.name.toUpperCase()}</th><th>QUEDAS</th></tr>${t.rows}</table>`
      : '';
    const wf = winnerIdx == null ? null : fighters[winnerIdx];
    state.result = { method, winnerIdx };

    if (wf) {
      updateJumbotron(`${wf.ch.name.toUpperCase()} VENCEU!`, method === 'KO' ? 'NOCAUTE!' : method === 'TKO' ? 'TKO!' : 'CAMPEÃO', '#22c55e');
      ringSpot.color.setHex(0xfef08a);
      ringSpot.target.position.set(wf.x, 0.9, 0);
      ringSpot.intensity = 2.0;
      spawnVictoryConfetti(wf.x);
      triggerCrowdFlashes(8);
    } else {
      updateJumbotron('EMPATE!', 'QUE LUTA EQUILIBRADA', '#facc15');
    }

    $('result-title').textContent = wf ? `${wf.ch.name.toUpperCase()} VENCEU!` : 'EMPATE!';
    $('result-title').style.color = wf ? (winnerIdx === 0 ? '#fca5a5' : '#93c5fd') : '#facc15';
    $('result-sub').textContent = (method === 'KO' ? 'NOCAUTE! ' : method === 'TKO' ? 'TKO! ' : '') + subtitle;
    $('result-judges').innerHTML = judgesHtml;
    $('result-table').innerHTML = tableHtml;

    setTimeout(() => {
      if (state.phase === 'RESULT') $('result-overlay').classList.remove('hidden');
    }, isPreview ? 0 : 1900);
    $('top-hud').classList.add('hidden');
  }

  /* ---- Atualização por fase ---- */
  function updateGame(dt) {
    const [a, b] = fighters;
    state.phaseT += dt;
    const ph = state.phase;

    if (ph === 'INTRO') {
      if (state.phaseT > 1.5 && state.phaseT - dt <= 1.5) banner('LUTEM!', '', 0);
      if (state.phaseT > 2.3) {
        hideBanner();
        state.phase = 'FIGHT';
        state.phaseT = 0;
        SFX.bell(1);
      }
    } else if (ph === 'FIGHT') {
      state.timer -= dt;
      if (state.timer <= 0) {
        state.timer = 0;
        endRound();
      }
    } else if (ph === 'COUNT') {
      const D = state.downed;
      const att = foe(D);
      state.countT += dt;
      if (state.countT >= 1) {
        state.countT -= 1;
        state.countN++;
        SFX.tick(state.countN);
        if (state.countN >= 10) {
          endMatch('KO', att.idx, `${att.ch.name} nocauteou no round ${state.round}!`);
          SFX.ko();
          banner('NOCAUTE!', `${att.ch.name} venceu por KO`);
          return;
        }
      }
      D.meter = Math.max(0, D.meter - 2.4 * dt);
      att.autoMove = att.dir > 0 ? -1 : 1;
      if (D.meter >= D.need && state.countN >= 3) {
        D.down = false;
        D.getup = 1.0;
        D.health = Math.max(25, 50 - 7 * D.kdRound);
        D.invuln = 2.2;
        state.phase = 'GETUP';
        state.phaseT = 0;
        updateJumbotron(`ROUND ${state.round}/${ROUNDS}`, `${a.ch.name.toUpperCase()} VS ${b.ch.name.toUpperCase()}`);
        callout(`${D.ch.name} LEVANTOU NO ${state.countN}!`, 1600);
        SFX.cheer();
      }
    } else if (ph === 'GETUP') {
      const D = state.downed;
      foe(D).autoMove = 0;
      if (D.getup <= 0 && state.phaseT > 1.2) {
        state.phase = 'FIGHT';
        state.downed = null;
        banner('BOXE!', '', 700);
        SFX.start();
      }
    } else if (ph === 'TKO') {
      if (state.phaseT > 2.8) {
        const D = state.tkoWho;
        endMatch('TKO', foe(D).idx, `${foe(D).ch.name} venceu por TKO no round ${state.round}`);
      }
    } else if (ph === 'ENDROUND') {
      fighters.forEach((F) => {
        F.autoMove = 0;
      });
      if (state.phaseT > 2.4) {
        hideBanner();
        if (state.round >= ROUNDS) endMatch('DEC', null, '');
        else enterRest();
      }
    } else if (ph === 'REST') {
      state.restT -= dt;
      $('rest-timer').textContent = Math.max(0, Math.ceil(state.restT));
      fighters.forEach((F) => {
        F.autoMove = Math.abs(F.x) > 3 ? 0 : F.dir > 0 ? -1 : 1;
      });
      if (state.restT <= 0) afterRest();
    } else if (ph === 'RESULT') {
      if (isPreview && state.phaseT > 5) {
        startMatch();
        return;
      }
    }

    const active = state.phase === 'FIGHT';
    const frozen = ['COUNT', 'GETUP', 'TKO', 'RESULT'].includes(state.phase);
    fighters.forEach((F) => {
      if (frozen) F.autoMove = F.autoMove || 0;
    });

    stepFighter(a, b, dt, active);
    stepFighter(b, a, dt, active);
    physics(dt);

    // Watchdog de rede: evita input preso caso o celular perca pacote
    slots.forEach((s) => {
      if (s.conn && performance.now() - s.lastMsg > 600) {
        s.input.move = 0;
        s.input.guard = false;
        s.input.taunt = false;
      }
    });
  }

  /* ======================= ANIMAÇÃO DOS LUTADORES & RINGUE ======================= */
  function exprTarget(F, e, time) {
    const run = F.punch && F.punch.phase !== 'rec';
    const blink = !run && !F.down && F.flinchT <= 0 && !F.celebrate && ((time * 0.65 + F.idx * 0.43) % 3.6) > 3.48;
    Object.assign(e, {
      brow: 0.35,
      eye: blink ? 0.12 : 1,
      eyeL: 1,
      eyeR: 1,
      bulge: 1,
      cross: 0,
      mouth: 0.045,
      mw: 0.105,
      mTilt: 0,
      tongue: 0,
      spiral: 0,
    });
    if (F.stamina < 18) {
      e.mouth = 0.1 + Math.sin(time * 10 + F.idx) * 0.03;
      e.tongue = 0.58;
      e.eye = 0.68;
      e.brow = -0.35;
    }
    if (F.health < 22) {
      e.cross = 0.62;
      e.eye = 0.85;
      e.eyeL = 1.15;
      e.eyeR = 0.75;
      e.tongue = Math.max(e.tongue, 0.35);
      e.brow = -0.25;
      e.mTilt = 0.14;
    }
    if (run) {
      e.brow = 0.85;
      e.mouth = 0.095;
      e.mw = 0.16;
      e.eye = 0.8;
    }
    if (F.guard || F.blockT > 0) {
      e.eye = 0.36;
      e.brow = 0.68;
      e.mouth = 0.032;
      e.mw = 0.145;
    }
    if (F.tauntT > 0) {
      e.eye = 1.18;
      e.brow = 1.05;
      e.mouth = 0.12;
      e.mw = 0.21;
      e.tongue = 1.05;
      e.mTilt = Math.sin(time * 18) * 0.12;
    }
    if (F.celebrate && !F.down) {
      e.eye = 0.25;
      e.brow = -0.25;
      e.mouth = 0.16;
      e.mw = 0.23;
      e.tongue = 0.2;
    }
    if (F.flinchT > 0) {
      const k = clamp(F.flinchT / 0.78, 0, 1);
      const L = F.flinchLvl;
      if (L < 0.7) {
        e.eye = 0.12;
        e.brow = -0.78;
        e.mouth = 0.11;
        e.mw = 0.11;
        e.mTilt = F.flinchSide ? F.flinchSide * 0.26 : 0.18;
      } else {
        // Olhos arregalados / vesgos e bocão aberto de desenho animado no socão!
        e.eye = 1.85;
        e.bulge = 1.38;
        e.cross = 0.95;
        e.brow = -1.0;
        e.mouth = 0.25;
        e.mw = 0.185;
        e.tongue = 0.62;
        e.mTilt = F.flinchSide ? F.flinchSide * 0.24 : -0.14;
        if (F.flinchSide > 0) {
          e.eyeR = 1.32;
          e.eyeL = 0.35;
        } else if (F.flinchSide < 0) {
          e.eyeL = 1.32;
          e.eyeR = 0.35;
        }
      }
      if (k < 0.48 && L >= 0.7) {
        e.eye = 1.25;
        e.cross = 0.55;
      }
    }
    if (F.down || F.getup > 0) {
      e.spiral = F.down ? 1 : 0.65;
      e.tongue = 0.98;
      e.mouth = 0.145;
      e.mw = 0.135;
      e.mTilt = 0.22;
      e.eye = 1.24;
      e.brow = -0.68;
    }
    return e;
  }

  const _g1 = new THREE.Vector3();
  const _sh = new THREE.Vector3();
  const _el1 = new THREE.Vector3();

  function animateFighter(F, dt, time) {
    const R = F.rig;
    if (!R) return;
    const sp = F.sp;
    const e = F.ex;
    const T = exprTarget(F, F._t || (F._t = {}), time);
    const moving = Math.min(1, Math.abs(F.vx) / 2.2);

    const p = F.punch;
    const strike = p && p.phase === 'strike';
    stepSpring(sp.pitch, 0, 240, 11, dt);
    stepSpring(sp.yaw, 0, 240, 11, dt);
    stepSpring(sp.lean, F.guard ? -0.12 : F.down ? 0 : -0.05, 150, 9, dt);
    stepSpring(sp.twist, p ? p.side * (p.type === 'cross' ? 0.65 : 0.28) * (p.phase === 'rec' ? 0.3 : 1) : 0, 170, 12, dt);
    stepSpring(sp.squash, 0, 220, 8, dt);
    stepSpring(sp.tail, 0, 90, 4, dt);
    stepSpring(F.fallA, F.down ? 1.52 : 0, F.down ? 70 : 38, F.down ? 7 : 9, dt);

    const k = 24;
    ['brow', 'eye', 'eyeL', 'eyeR', 'bulge', 'cross', 'mouth', 'mw', 'mTilt', 'tongue', 'spiral'].forEach((n) => {
      e[n] = damp(e[n], T[n], n === 'eye' || n === 'cross' ? 42 : k, dt);
    });

    // Brilho sutil de suor na pele conforme cansaço/vida cai
    R.skin.roughness = lerp(0.56, 0.28, clamp(1 - F.health / 100, 0, 1));

    const bob = Math.abs(Math.sin(F.t * (F.down ? 0 : 7 + moving * 3))) * (F.down ? 0 : 0.036 + 0.02 * moving);
    R.body.position.y = bob + 0.32 * Math.sin(clamp(F.fallA.x, 0, 1.6)) * 0.9;
    R.body.rotation.z = F.fallA.x;
    R.body.rotation.x = F.down ? Math.sin(F.t * 12) * 0.02 : 0;

    R.root.position.x = F.x;
    R.root.position.z = F.idx === 0 ? 0.05 : -0.05;
    R.root.rotation.y = F.dir > 0 ? 0 : Math.PI;
    R.groundShadow.visible = !F.down;
    R.floorRing.visible = !F.down;

    R.upper.rotation.z = sp.lean.x + (strike ? -0.12 : 0);
    R.upper.rotation.y = sp.twist.x;
    R.upper.rotation.x = F.stamina < 12 ? Math.sin(time * 3 + F.idx) * 0.04 : 0;

    const sw = Math.sin(F.walk * 2) * 0.5 * moving;
    const idle = Math.sin(F.t * 7 + F.idx) * 0.07;
    if (F.down) {
      R.legs[0].rotation.z = 0.25;
      R.legs[1].rotation.z = -0.1;
    } else {
      R.legs[0].rotation.z = 0.2 + sw + idle;
      R.legs[1].rotation.z = -0.12 - sw - idle;
    }

    const sq = 1 + sp.squash.x * 0.05;
    R.head.rotation.z = sp.pitch.x + (F.down ? -0.4 : 0) + (F.tauntT > 0 ? -0.15 : 0);
    R.head.rotation.y = sp.yaw.x;
    R.head.rotation.x = Math.sin(F.t * 3) * 0.02 + (F.health < 22 && !F.down ? Math.sin(F.t * 2.3) * 0.12 : 0);
    R.head.scale.set(sq, 1 / Math.max(0.7, sq), sq);
    if (R.hairTail) R.hairTail.rotation.z = -sp.pitch.x * 0.8 + sp.tail.x * 0.4 + 0.1;

    const jitter = F.flinchT > 0 || F.stunT > 0 ? 0.018 : e.cross > 0.2 ? 0.008 : 0;
    R.eyes.forEach((E) => {
      const sideScale = E.s > 0 ? e.eyeR : e.eyeL;
      const open = Math.max(0.06, e.eye * sideScale);
      const bl = e.bulge * lerp(1, sideScale, 0.45);
      E.g.scale.set(bl, open * bl, bl);
      const jz = jitter ? Math.sin(time * 34 + E.s * 2.2) * jitter : 0;
      const jy = jitter ? Math.cos(time * 28 + E.s * 1.7) * jitter : Math.sin(time * 4 + F.idx) * 0.012 * e.cross;
      E.pu.position.z = -E.s * e.cross * 0.042 + jz;
      E.pu.position.y = jy;
      E.iris.position.z = E.pu.position.z;
      E.iris.position.y = E.pu.position.y;
      E.glint.position.z = E.pu.position.z + 0.018;
      E.glint.position.y = E.pu.position.y + 0.02;
      E.sp.visible = e.spiral > 0.5;
      E.pu.visible = !E.sp.visible;
      E.iris.visible = !E.sp.visible;
      E.glint.visible = !E.sp.visible;
      if (E.sp.visible) E.sp.rotation.z = time * 9 * (E.s > 0 ? 1 : -1);
    });

    R.brows.forEach((B) => {
      const asym = F.tauntT > 0 && B.s > 0 ? 0.35 : 0;
      B.b.rotation.x = (-e.brow + asym) * 0.52 * B.s;
      B.b.position.y = 0.215 + (e.brow < 0 ? -e.brow * 0.055 : -e.brow * 0.02) + (e.eye > 1.4 ? 0.045 : 0);
    });

    R.mouth.scale.set(1, 1, 1);
    R.mouth.rotation.x = e.mTilt;
    R.mouthIn.scale.set(0.032, Math.max(0.014, e.mouth), e.mw);
    R.guard.visible = e.mouth > 0.065 && F.lostGuardT <= 0;
    R.guard.position.set(0.01, e.mouth * 0.68, 0);
    R.guard.scale.set(1, 1, Math.max(0.5, e.mw / 0.1));

    R.tongue.visible = e.tongue > 0.1;
    if (R.tongue.visible) {
      const wag = F.tauntT > 0 ? Math.sin(time * 24) * 0.045 : F.down ? Math.sin(time * 5) * 0.02 : 0;
      R.tongue.scale.set(0.65, 0.54 * e.tongue, 1.32);
      R.tongue.position.set(0.022, -e.mouth * 0.78, (F.down ? 0.032 : 0) + wag);
      R.tongue.rotation.x = F.tauntT > 0 ? Math.sin(time * 24) * 0.32 : 0;
    }

    const dizzy = F.down || (F.health < 20 && F.stunT > 0) || F.getup > 0;
    R.birds.forEach((b, i) => {
      b.visible = dizzy;
      if (dizzy) {
        const a = time * 4 + i * 2.09;
        b.position.set(Math.cos(a) * 0.4, 0.52 + Math.sin(a * 2) * 0.03, Math.sin(a) * 0.4);
      }
    });

    R.arms.forEach((A, i) => {
      gloveLocal(F, A.s, _g1);
      _sh.copy(R.shoulders[i]);
      solveElbow(_sh, _g1, A.s, _el1);
      setSeg(A.ua, _sh, _el1);
      setSeg(A.fa, _el1, _g1);
      A.elb.position.copy(_el1);
      A.gl.position.copy(_g1);
      A.cuff.position.copy(_g1).addScaledVector(_dir.subVectors(_el1, _g1).normalize(), 0.14);
      A.cuff.quaternion.setFromUnitVectors(_up, _dir);
      A.gl.rotation.set(0, 0, 0);
      if (p && p.side === A.s && p.phase !== 'rec') A.gl.rotation.x = A.s * 0.5;
    });
  }

  function animateRef(dt, time) {
    const [a, b] = fighters;
    let tx = (a.x + b.x) * 0.5;
    let tz = -1.85;
    let arm = 0.12;
    if (state.phase === 'COUNT' || state.phase === 'GETUP') {
      const D = state.downed;
      tx = D.x - D.dir * 0.12;
      tz = -1.15;
      arm = Math.PI - 0.2 + Math.sin(state.countT * Math.PI) * -0.82;
    } else if (state.phase === 'TKO') {
      tz = -1.15;
      arm = Math.PI * 0.95 + Math.sin(time * 12) * 0.22;
      tx = state.tkoWho.x;
    }
    ref.x = damp(ref.x, tx, 6, dt);
    ref.g.position.x = ref.x;
    ref.g.position.z = damp(ref.g.position.z, tz, 5, dt);
    ref.a = damp(ref.a, arm, 12, dt);
    ref.arm.rotation.z = ref.a;
  }

  function animateRopes(time, dt) {
    ropeAmp[0] = Math.max(0, ropeAmp[0] - dt * 0.36);
    ropeAmp[1] = Math.max(0, ropeAmp[1] - dt * 0.36);
    ropes.forEach((r) => {
      const amp = r.side < 0 ? 0 : ropeAmp[r.side > 0 ? 1 : 0];
      r.segs.forEach((seg) => {
        const bow = Math.sin(Math.PI * seg.u);
        const off = r.out.x !== 0 && amp > 0 ? amp * bow * Math.sin(time * 28) * (1.15 - r.h * 0.38) : 0;
        seg.m.position.copy(seg.base).addScaledVector(r.out, off);
      });
    });

    if (bellSwing > 0) {
      bellSwing = Math.max(0, bellSwing - dt * 1.4);
      bellGroup.rotation.z = Math.sin(time * 42) * 0.22 * bellSwing;
    } else {
      bellGroup.rotation.z = 0;
    }
  }

  /* ======================= CÂMERA DINÂMICA ======================= */
  const camPos = new THREE.Vector3(5, 2.6, 8.2);
  const camLook = new THREE.Vector3(0, 1.3, 0);
  const _lt = new THREE.Vector3();

  function updateCamera(dt, time) {
    const [a, b] = fighters;
    const mid = (a.x + b.x) / 2;
    const gap = Math.abs(b.x - a.x);
    const asp = camera.aspect;

    let ang = state.cam === 'side' ? 0 : state.cam === 'tv' ? 0.36 : 0.62;
    let dist = (state.cam === 'tv' ? Math.max(6.8, gap * 0.85 + 4.9) : Math.max(7.4, gap * 0.9 + 5.2)) * Math.max(1, 1.78 / asp);
    let h = state.cam === 'tv' ? 2.55 + gap * 0.1 : 2.0 + gap * 0.1;
    let lookY = 1.25;

    if (state.phase === 'LOBBY') {
      ang = 0.55 + Math.sin(time * 0.28) * 0.48;
      dist = 7.4;
      h = 2.45;
    }
    if (state.phase === 'COUNT' || state.phase === 'TKO') {
      dist *= 0.8;
      h = 1.42;
    }

    if (state.phase === 'RESULT' && state.result && state.result.winnerIdx != null) {
      const w = fighters[state.result.winnerIdx];
      ang = 0.45 + Math.sin(time * 0.6) * 0.16;
      dist = 4.1;
      h = 1.55;
      camPos.lerp(_lt.set(w.x + Math.sin(ang) * dist, h, Math.cos(ang) * dist), 1 - Math.exp(-2.2 * dt));
      camLook.lerp(_lt.set(w.x, 1.4, 0), 1 - Math.exp(-4 * dt));
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      return;
    }

    const want = _lt.set(mid + Math.sin(ang) * dist, h, Math.cos(ang) * dist);
    camPos.lerp(want, 1 - Math.exp(-4 * dt));
    camLook.x = damp(camLook.x, mid, 5, dt);
    camLook.y = damp(camLook.y, lookY, 5, dt);
    camLook.z = 0;

    state.shake = Math.max(0, state.shake - dt * 0.9);
    const sh = state.shake;
    camera.position.set(camPos.x + (Math.random() - 0.5) * sh, camPos.y + (Math.random() - 0.5) * sh, camPos.z);
    camera.lookAt(camLook);
  }

  /* ======================= HUD ======================= */
  function buildPips() {
    $('round-pips').innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
      let c = 'pip';
      const R = state.rounds[i];
      if (R) {
        const s = scoreRound(R, 0);
        c += s[0] > s[1] ? ' red' : s[1] > s[0] ? ' blue' : ' draw';
      } else if (i === state.round - 1) c += ' cur';
      return `<span class="${c}"></span>`;
    }).join('');
  }

  let pipSig = '';
  function updateHud() {
    if (['LOBBY', 'RESULT'].includes(state.phase)) return;
    fighters.forEach((F, i) => {
      $(`p${i}-name`).textContent = `${F.ch.name.toUpperCase()}${isBot(i) ? ' (NPC)' : ''}`;
      const hp = $(`p${i}-hp`);
      const trail = $(`p${i}-hp-trail`);
      const pc = clamp(F.health, 0, 100);
      hp.style.width = pc + '%';
      hp.style.background = `linear-gradient(180deg,hsl(${pc * 1.2},85%,62%),hsl(${pc * 1.2},80%,40%))`;
      if (trail) trail.style.width = pc + '%';

      $(`p${i}-st`).style.width = clamp(F.stamina, 0, 100) + '%';
      $(`p${i}-pts`).textContent = Math.round(F.pts);
      $(`p${i}-kd`).textContent = '✖'.repeat(F.kdRound);

      const comboEl = $(`p${i}-combo`);
      if (comboEl) {
        if (F.combo >= 2 && F.comboT > 0) {
          comboEl.textContent = `COMBO x${F.combo}!`;
          comboEl.classList.add('show');
        } else {
          comboEl.classList.remove('show');
        }
      }
    });

    $('round-label').textContent = `ROUND ${state.round}/${ROUNDS}`;
    $('round-clock').textContent = fmt(state.timer);
    const sig = state.round + '|' + state.rounds.length;
    if (sig !== pipSig) {
      pipSig = sig;
      buildPips();
    }

    const cb = $('count-box');
    const barWrap = $('count-bar-wrap');
    if (state.phase === 'COUNT') {
      cb.classList.remove('hidden');
      $('count-num').textContent = Math.max(0, state.countN) || '';
      const D = state.downed;
      const pct = Math.min(100, Math.round((D.meter / D.need) * 100));
      $('count-sub').textContent = isBot(D.idx) ? '' : `${D.ch.name}: APERTE OS BOTÕES DE SOCO! ${pct}%`;
      if (!isBot(D.idx)) {
        barWrap.classList.remove('hidden');
        $('count-bar-fill').style.width = pct + '%';
      } else {
        barWrap.classList.add('hidden');
      }
    } else if (state.phase === 'GETUP') {
      cb.classList.remove('hidden');
      $('count-sub').textContent = '';
      barWrap.classList.add('hidden');
    } else {
      cb.classList.add('hidden');
    }
  }

  /* ======================= REDE (PeerJS + SINCRONIZAÇÃO DE PERSONAGENS) ======================= */
  let hostPeer = null;
  let roomCode = '';
  const makeCode = () => String(Math.floor(1000 + Math.random() * 9000));
  const controllerUrl = (c) => {
    const u = new URL('controle.html', location.href);
    u.searchParams.set('sala', c);
    return u.toString();
  };

  function broadcastRoster() {
    slots.forEach((s) => {
      if (s.conn && s.conn.open) {
        s.conn.send({ type: 'roster', takenCharId: slots[1 - s.lane].charId });
      }
    });
  }

  function sendAssigned(s) {
    if (!s.conn || !s.conn.open) return;
    s.conn.send({
      type: 'assigned',
      lane: s.lane,
      color: COLORS[s.lane],
      charId: s.charId,
      takenCharId: slots[1 - s.lane].charId,
      characters: CHARS.map((c) => ({ id: c.id, name: c.name, gender: c.gender })),
    });
  }

  function renderQr(code) {
    const url = controllerUrl(code);
    $('room-code-display').textContent = code;
    $('mini-code').textContent = code;
    $('open-controller-link').href = url;
    const box = $('qrcode-container');
    box.innerHTML = '';
    if (typeof window.QRCode !== 'undefined') {
      new window.QRCode(box, {
        text: url,
        width: 176,
        height: 176,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M,
      });
    }
  }

  function handleInput(s, msg) {
    s.lastMsg = performance.now();
    s.input.move = clamp(Math.round(msg.move || 0), -1, 1);
    s.input.guard = !!msg.guard;
    s.input.taunt = !!msg.taunt;
    const keys = ['sl', 'sr', 'cl', 'cr'];
    if (!s.last) {
      s.last = {};
      keys.forEach((k) => {
        s.last[k] = msg[k] || 0;
        if ((msg[k] || 0) > 0) s.pressQ.push(k);
      });
      return;
    }
    keys.forEach((k) => {
      const v = msg[k] || 0;
      if (v !== s.last[k]) {
        const n = clamp((v - s.last[k] + 256) % 256, 1, 3);
        for (let i = 0; i < n; i++) s.pressQ.push(k);
        s.last[k] = v;
      }
    });
    if (s.pressQ.length > 8) s.pressQ.splice(0, s.pressQ.length - 8);
  }

  function initPeerHost() {
    roomCode = makeCode();
    renderQr(roomCode);
    const st = $('peer-status-text');
    if (typeof window.Peer === 'undefined') {
      st.textContent = 'Modo Local (teclado + NPC)';
      return;
    }
    if (hostPeer) {
      try {
        hostPeer.destroy();
      } catch (_) {}
    }
    st.textContent = 'Abrindo sala na rede...';

    const peer = new window.Peer(`${PEER_PREFIX}${roomCode}`, {
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
    hostPeer = peer;

    peer.on('open', () => {
      st.textContent = `Sala ${roomCode} pronta (1 ou 2 celulares)`;
    });

    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id') initPeerHost();
      else st.textContent = `Sala ${roomCode} (rede local / sem internet para conectar celulares)`;
    });

    peer.on('connection', (conn) => {
      const s = slots.find((x) => !x.conn);
      if (!s || isPreview) {
        conn.on('open', () => {
          conn.send({ type: 'full' });
          setTimeout(() => conn.close(), 300);
        });
        return;
      }

      s.conn = conn;
      s.last = null;
      s.lastMsg = performance.now();
      s.pressQ.length = 0;

      if (state.mode === 'demo') state.mode = '1p';
      if (s.lane === 1 && state.mode === '1p') state.mode = '2p';

      conn.on('open', () => {
        sendAssigned(s);
        broadcastRoster();
        renderLobby();
        if (state.phase === 'LOBBY') rebuildFighters();
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'input') {
          handleInput(s, msg);
        } else if (msg.type === 'setChar' && CHARS.some((c) => c.id === msg.charId)) {
          // Correção: impede ambos os lutadores escolherem o mesmo personagem pelo celular!
          if (slots[1 - s.lane].charId === msg.charId) {
            sendAssigned(s);
            conn.send({ type: 'say', text: 'Já escolhido no outro canto!', ms: 1600 });
            return;
          }
          s.charId = msg.charId;
          broadcastRoster();
          renderLobby();
          if (state.phase === 'LOBBY') rebuildFighters();
        } else if (msg.type === 'meta') {
          if (msg.action === 'start') {
            if (state.phase === 'LOBBY') startMatch();
            else if (state.phase === 'FIGHT') pauseGame();
            else if (state.paused) resumeGame();
            else if (state.phase === 'REST') state.restT = 0;
            else if (state.phase === 'RESULT' && !isPreview) startMatch();
          } else if (msg.action === 'cam') {
            cycleCam();
          }
        }
      });

      const gone = () => {
        if (s.conn === conn) {
          s.conn = null;
          s.input.move = 0;
          s.input.guard = false;
          s.input.taunt = false;
          renderLobby();
        }
      };
      conn.on('close', gone);
      conn.on('error', gone);
    });
  }

  /* ======================= UI / LOBBY ======================= */
  const CAM_LABELS = { side: 'De Lado', '45': '45 Graus', tv: 'Arena TV' };

  function renderLobby() {
    const grid = $('slots-grid');
    grid.innerHTML = '';
    slots.forEach((s, i) => {
      const ch = CHARS.find((c) => c.id === s.charId);
      const bot = isBot(i);
      const status = s.conn
        ? 'Celular conectado ✓'
        : bot
        ? `NPC (${{ easy: 'fácil', normal: 'normal', hard: 'difícil' }[state.diff]})`
        : i === 0
        ? 'Teclado J1 (ou conecte celular)'
        : 'Teclado J2 (ou conecte celular)';
      const card = document.createElement('div');
      card.className = `slot-card ${i === 0 ? 'red' : 'blue'}`;
      card.innerHTML = `<div class="slot-top"><span style="color:${COLORS[i].hex}">${COLORS[i].name.toUpperCase()}</span></div><div class="slot-status ${
        s.conn ? 'ok' : ''
      }">${status}</div><div class="slot-char-row"><span class="slot-char-name">${ch.name} (${
        ch.gender === 'F' ? 'Fem' : 'Masc'
      })</span><span><button class="mini-btn" data-s="${i}" data-d="-1">◀</button> <button class="mini-btn" data-s="${i}" data-d="1">▶</button></span></div>`;
      grid.appendChild(card);
    });

    grid.querySelectorAll('.mini-btn').forEach((b) =>
      b.addEventListener('click', () => cycleChar(+b.dataset.s, +b.dataset.d))
    );
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
    document.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('active', b.dataset.diff === state.diff));
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === state.cam));
    document.querySelectorAll('[data-time]').forEach((b) => b.classList.toggle('active', +b.dataset.time === state.roundTime));
    document.querySelectorAll('[data-gear]').forEach((b) => b.classList.toggle('active', (b.dataset.gear === 'on') === state.headgear));
    document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('active', b.dataset.quality === state.qualityMode));
    $('cam-btn').textContent = `Câmera: ${CAM_LABELS[state.cam] || '45 Graus'}`;
  }

  function applyQualityMode(mode, autoTier = 0, persist = true) {
    if (!['auto', 'normal', 'light', 'ultra'].includes(mode)) mode = 'auto';
    state.qualityMode = mode;

    let tier = 'normal';
    if (mode === 'ultra') tier = 'ultra';
    else if (mode === 'light') tier = 'light';
    else if (mode === 'auto') {
      if (autoTier >= 2) tier = 'ultra';
      else if (autoTier === 1) tier = 'light';
      else tier = isSmartTv ? 'light' : 'normal';
    }
    state.activeTier = tier;

    const isNormal = tier === 'normal';
    const isUltra = tier === 'ultra';

    renderer.setPixelRatio(computeTargetPixelRatio(tier));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = isUltra ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isUltra ? 1.0 : 1.08;

    const wantShadows = !isSoftwareGl && isNormal;
    if (renderer.shadowMap.enabled !== wantShadows) {
      renderer.shadowMap.enabled = wantShadows;
      renderer.shadowMap.autoUpdate = wantShadows;
      key.castShadow = wantShadows;
      scene.traverse((obj) => {
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => (m.needsUpdate = true));
          else obj.material.needsUpdate = true;
        }
      });
    } else {
      key.castShadow = wantShadows;
    }

    scene.environment = isNormal ? studioEnvTex : null;
    scene.fog = isNormal ? arenaFog : null;
    rimRed.visible = isNormal;
    rimBlue.visible = isNormal;
    ringSpot.visible = isNormal;
    hemiLight.intensity = isUltra ? 1.08 : tier === 'light' ? 0.94 : 0.72;
    key.intensity = isUltra ? 1.05 : tier === 'light' ? 1.15 : 1.18;

    lightCones.forEach((c) => {
      c.visible = isNormal;
    });
    trussGroup.visible = !isUltra;

    const showCrowd = !isUltra;
    crowdTiersGroup.visible = showCrowd;
    crowdBody.visible = showCrowd;
    crowdHead.visible = showCrowd;
    crowdArm.visible = isNormal;
    const crowdCount = isNormal ? CROWD_N : Math.floor(CROWD_N * 0.5);
    crowdBody.count = crowdCount;
    crowdHead.count = crowdCount;
    crowdArm.count = isNormal ? CROWD_N : 0;
    if (showCrowd) updateCrowd(state.time, crowdCount, isNormal);

    if (isUltra) {
      crowdFlashes.forEach((f) => {
        f.life = 0;
        f.sp.material.opacity = 0;
      });
    }

    if (persist) {
      try {
        localStorage.setItem('superboxe_quality', mode);
      } catch (_) {}
    }

    const qBtn = $('quality-btn');
    if (qBtn) {
      if (mode === 'auto') {
        qBtn.textContent =
          tier === 'ultra' ? 'Gráficos: Ultra Leve (Auto)' : tier === 'light' ? 'Gráficos: Leve (Auto)' : 'Gráficos: Auto';
      } else if (mode === 'ultra') {
        qBtn.textContent = 'Gráficos: Ultra Leve';
      } else if (mode === 'light') {
        qBtn.textContent = 'Gráficos: Leve (TV)';
      } else {
        qBtn.textContent = 'Gráficos: Normal (PC)';
      }
    }
    document.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('active', b.dataset.quality === mode));
  }

  function cycleChar(i, d) {
    const other = slots[1 - i].charId;
    let idx = CHARS.findIndex((c) => c.id === slots[i].charId);
    do {
      idx = (idx + d + CHARS.length) % CHARS.length;
    } while (CHARS[idx].id === other);
    slots[i].charId = CHARS[idx].id;
    sendAssigned(slots[i]);
    broadcastRoster();
    renderLobby();
    rebuildFighters();
  }

  function rebuildFightersIfNeeded() {
    if (!fighters.length || fighters.some((F, i) => F.ch.id !== slots[i].charId)) rebuildFighters();
  }

  function cycleCam() {
    const order = ['45', 'side', 'tv'];
    state.cam = order[(order.indexOf(state.cam) + 1) % order.length];
    try {
      localStorage.setItem('superboxe_cam', state.cam);
    } catch (_) {}
    renderLobby();
  }

  function pauseGame() {
    if (!['FIGHT', 'INTRO', 'COUNT'].includes(state.phase)) return;
    state.paused = true;
    $('pause-overlay').classList.remove('hidden');
  }

  function resumeGame() {
    state.paused = false;
    $('pause-overlay').classList.add('hidden');
  }

  function toLobby() {
    bgm(false);
    clearVictoryConfetti();
    ringSpot.color.setHex(0xffe7b8);
    ringSpot.target.position.set(0, 0.8, 0);
    ringSpot.intensity = 1.35;
    state.paused = false;
    state.phase = 'LOBBY';
    state.timeScale = 1;
    state.downed = null;
    ['rest-overlay', 'result-overlay', 'pause-overlay', 'banner', 'count-box', 'callout', 'top-hud', 'dock'].forEach((id) =>
      $(id).classList.add('hidden')
    );
    $('lobby-overlay').classList.remove('hidden');
    updateJumbotron('SUPER BOXE 3D', 'CANTO DO SOSSEGO');
    rebuildFighters();
    resetRoundFighters(true);
    renderLobby();
  }

  function syncMute() {
    const t = `Som: ${muted ? 'Desligado' : 'Ligado'}`;
    $('mute-btn').textContent = t;
    $('lobby-mute-btn').textContent = t;
  }

  function toggleFs() {
    const d = document;
    const el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      return;
    }
    const f = el.requestFullscreen || el.webkitRequestFullscreen;
    if (f) {
      try {
        const r = f.call(el);
        if (r && r.catch) r.catch(() => {});
      } catch (_) {}
    }
  }

  document.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      state.mode = b.dataset.mode;
      try {
        localStorage.setItem('superboxe_mode', state.mode);
      } catch (_) {}
      renderLobby();
    })
  );
  document.querySelectorAll('[data-diff]').forEach((b) =>
    b.addEventListener('click', () => {
      state.diff = b.dataset.diff;
      try {
        localStorage.setItem('superboxe_diff', state.diff);
      } catch (_) {}
      renderLobby();
    })
  );
  document.querySelectorAll('[data-cam]').forEach((b) =>
    b.addEventListener('click', () => {
      state.cam = b.dataset.cam;
      try {
        localStorage.setItem('superboxe_cam', state.cam);
      } catch (_) {}
      renderLobby();
    })
  );
  document.querySelectorAll('[data-time]').forEach((b) =>
    b.addEventListener('click', () => {
      state.roundTime = +b.dataset.time;
      renderLobby();
    })
  );
  document.querySelectorAll('[data-gear]').forEach((b) =>
    b.addEventListener('click', () => {
      state.headgear = b.dataset.gear === 'on';
      try {
        localStorage.setItem('superboxe_gear', state.headgear ? 'on' : 'off');
      } catch (_) {}
      fighters.forEach((F) => {
        if (F.rig && F.rig.gear) F.rig.gear.visible = state.headgear;
      });
      renderLobby();
    })
  );
  document.querySelectorAll('[data-quality]').forEach((b) =>
    b.addEventListener('click', () => {
      applyQualityMode(b.dataset.quality, 0, true);
    })
  );

  $('start-btn').addEventListener('click', startMatch);
  $('rematch-btn').addEventListener('click', startMatch);
  $('back-lobby-btn').addEventListener('click', toLobby);
  $('pause-lobby-btn').addEventListener('click', toLobby);
  $('lobby-btn').addEventListener('click', toLobby);
  $('resume-btn').addEventListener('click', resumeGame);
  $('pause-btn').addEventListener('click', () => (state.paused ? resumeGame() : pauseGame()));
  $('cam-btn').addEventListener('click', cycleCam);
  $('quality-btn').addEventListener('click', () => {
    const order = ['auto', 'light', 'ultra', 'normal'];
    const next = order[(order.indexOf(state.qualityMode) + 1) % order.length];
    applyQualityMode(next, 0, true);
  });

  ['mute-btn', 'lobby-mute-btn'].forEach((id) =>
    $(id).addEventListener('click', () => {
      muted = !muted;
      if (!muted) unlockAudio();
      syncMute();
    })
  );
  ['fullscreen-btn', 'lobby-fullscreen-btn'].forEach((id) => $(id).addEventListener('click', toggleFs));
  $('copy-link-btn').addEventListener('click', () => {
    const u = controllerUrl(roomCode);
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject())
      .then(() => ($('copy-link-btn').textContent = 'Copiado!'))
      .catch(() => window.prompt('Copie o link:', u));
  });

  /* ---- Teclado ---- */
  const KEYS = {
    KeyA: [0, 'L'],
    KeyD: [0, 'R'],
    KeyS: [0, 'G'],
    KeyW: [0, 'T'],
    KeyF: [0, 'sl'],
    KeyG: [0, 'sr'],
    KeyR: [0, 'cl'],
    KeyT: [0, 'cr'],
    ArrowLeft: [1, 'L'],
    ArrowRight: [1, 'R'],
    ArrowDown: [1, 'G'],
    ArrowUp: [1, 'T'],
    KeyJ: [1, 'sl'],
    KeyK: [1, 'sr'],
    KeyU: [1, 'cl'],
    KeyI: [1, 'cr'],
  };
  const held = { 0: {}, 1: {} };
  function kbSlot(set) {
    return state.mode === '2p' ? set : 0;
  }
  function kbRecalc() {
    slots.forEach((s) => {
      s.kbIn.move = 0;
      s.kbIn.guard = false;
      s.kbIn.taunt = false;
    });
    [0, 1].forEach((set) => {
      const sl = slots[kbSlot(set)];
      const h = held[set];
      if (h.R && !h.L) sl.kbIn.move = 1;
      else if (h.L && !h.R) sl.kbIn.move = -1;
      if (h.G) sl.kbIn.guard = true;
      if (h.T) sl.kbIn.taunt = true;
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && !e.repeat) {
      state.paused ? resumeGame() : pauseGame();
      return;
    }
    if (e.code === 'KeyC' && !e.repeat) {
      cycleCam();
      return;
    }
    if (e.code === 'KeyM' && !e.repeat) {
      muted = !muted;
      if (!muted) unlockAudio();
      syncMute();
      return;
    }
    if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      if (state.phase === 'LOBBY') {
        e.preventDefault();
        startMatch();
        return;
      }
      if (state.phase === 'REST') {
        state.restT = 0;
        return;
      }
    }
    const k = KEYS[e.code];
    if (!k) return;
    e.preventDefault();
    if (e.repeat) return;
    const [set, a] = k;
    if (a.length === 2) slots[kbSlot(set)].pressQ.push(a);
    else {
      held[set][a] = true;
      kbRecalc();
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = KEYS[e.code];
    if (!k || k[1].length === 2) return;
    held[k[0]][k[1]] = false;
    kbRecalc();
  });
  window.addEventListener('blur', () => {
    held[0] = {};
    held[1] = {};
    kbRecalc();
  });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(computeTargetPixelRatio(state.activeTier));
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ======================= LOOP DE RENDERIZAÇÃO ======================= */
  function afterDraw(cb) {
    try {
      const gl = renderer.getContext();
      if (gl && gl.fenceSync) {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            setTimeout(cb, 80);
          }
        };
        setTimeout(poll, 5);
        return;
      }
    } catch (_) {}
    setTimeout(cb, 80);
  }

  let last = performance.now();
  let perfSampleCount = 0;
  let perfSampleSum = 0;
  let slowWindowStreak = 0;
  let crowdAccum = 0;

  function tick() {
    const now = performance.now();
    const realFrameMs = now - last;
    const dt = Math.min(0.05, realFrameMs / 1000);
    last = now;
    state.time += dt;

    // Monitor automático de FPS em 2 estágios para Smart TVs / dispositivos antigos
    if (!isSoftwareGl && state.qualityMode === 'auto' && state.activeTier !== 'ultra' && realFrameMs < 250) {
      perfSampleCount += 1;
      perfSampleSum += realFrameMs;
      if (perfSampleCount >= 30) {
        const avgMs = perfSampleSum / perfSampleCount;
        perfSampleCount = 0;
        perfSampleSum = 0;
        const thresholdMs = state.activeTier === 'normal' ? 40 : 48;
        if (avgMs > thresholdMs) {
          slowWindowStreak += 1;
          if (slowWindowStreak >= 2) {
            slowWindowStreak = 0;
            const nextAutoTier = state.activeTier === 'normal' ? 1 : 2;
            applyQualityMode('auto', nextAutoTier, false);
          }
        } else {
          slowWindowStreak = 0;
        }
      }
    }

    let sim = dt;
    if (state.paused) sim = 0;
    else if (state.hitStop > 0) {
      state.hitStop -= dt;
      sim = 0;
    } else {
      if (state.slowT > 0) {
        state.slowT -= dt;
        state.timeScale = 0.3;
      } else state.timeScale = 1;
      sim = dt * state.timeScale;
    }

    if (sim > 0) {
      updateGame(sim);
      crowdHype = Math.max(0.22, crowdHype - sim * 0.06);
    }

    fighters.forEach((F) => animateFighter(F, sim, state.time));
    if (sim > 0) {
      animateRef(sim, state.time);
      updateParts(sim);
      updateFx(sim);
    }

    animateRopes(state.time, dt);
    if (state.activeTier === 'normal') {
      updateCrowd(state.time, CROWD_N, true);
      updateCrowdFlashes(dt);
    } else if (state.activeTier === 'light') {
      crowdAccum += dt;
      if (crowdAccum >= 0.08) {
        crowdAccum = 0;
        updateCrowd(state.time, Math.floor(CROWD_N * 0.5), false);
      }
      updateCrowdFlashes(dt);
    }
    updateCamera(dt, state.time);
    updateHud();
    renderer.render(scene, camera);

    if (isSoftwareGl) afterDraw(tick);
    else requestAnimationFrame(tick);
  }

  /* ======================= INICIALIZAÇÃO ======================= */
  rebuildFighters();
  try {
    const savedQuality = localStorage.getItem('superboxe_quality');
    if (savedQuality && ['auto', 'normal', 'light', 'ultra'].includes(savedQuality)) {
      applyQualityMode(savedQuality, 0, false);
    } else {
      applyQualityMode(isMobileOrTv ? 'auto' : 'normal', 0, false);
    }
  } catch (_) {
    applyQualityMode('normal', 0, false);
  }
  renderLobby();
  syncMute();
  if (!isSoftwareGl && renderer.compile) {
    try {
      renderer.compile(scene, camera);
    } catch (_) {}
  }

  if (isPreview) {
    document.body.classList.add('is-preview');
    muted = true;
    syncMute();
    startMatch();
  } else {
    initPeerHost();
  }

  if (params.has('debug')) {
    window.__boxe = { camera, ref, state, fighters, slots, startMatch, knockdown, landHit, PUNCH, endRound, SFX, applyQualityMode };
  }

  tick();
})();
