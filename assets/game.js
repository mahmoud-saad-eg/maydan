/* ميدان — a wave shooter for a phone.
   Three.js r149 (vendored). Everything else is here. */
(function () {
  "use strict";
  var T = THREE;
  var AR = "٠١٢٣٤٥٦٧٨٩";
  function ar(n) { return String(Math.round(n)).replace(/[0-9]/g, function (d) { return AR[+d]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  var $ = function (s) { return document.querySelector(s); };

  /* ------------------------------------------------------------------ tuning */
  var CFG = {
    arena: 14,            // half size of the play area
    eye: 1.62,
    speed: 5.6,
    pr: 0.42,             // player radius
    maxHp: 100,
    mag: 30,
    reloadTime: 1.15,
    rof: 0.112,
    dmg: 26,
    spread: 0.0055,
    autoAngle: 0.055,     // radians of aim assist for auto fire
    sens: 0.0026,         // look sensitivity, radians per css pixel
    maxPitch: 1.05,
    maxAlive: 13
  };

  var ENEMY = {
    grunt:  { hp: 62,  speed: 3.15, r: 0.52, dmg: 8,  cd: 1.0, score: 100, reach: 1.25, col: 0x3d4a5e, eye: 0xff3b30 },
    spitter:{ hp: 46,  speed: 2.25, r: 0.46, dmg: 12, cd: 2.2, score: 150, reach: 9.5, col: 0x4a3560, eye: 0xc45bff },
    tank:   { hp: 240, speed: 1.75, r: 0.82, dmg: 19, cd: 1.5, score: 320, reach: 1.6, col: 0x4d362b, eye: 0xffa23c }
  };

  /* ------------------------------------------------------------------ dom */
  var cv = $("#cv"), hud = $("#hud");
  var el = {
    score: $("#scoreV"), best: $("#bestV"), wave: $("#waveV"),
    hp: $("#hpfill"), hpv: $("#hpv"), ammo: $("#ammoV"), ammoSub: $("#ammoSub"),
    banner: $("#banner"), vig: $("#vig"), flash: $("#flash"), cross: $("#cross"),
    hitmark: $("#hitmark"), stick: $("#stick"), knob: $("#stickKnob"), perf: $("#perf"),
    rotate: $("#rotate"), ovStart: $("#ovStart"), ovEnd: $("#ovEnd"), endScore: $("#endScore"),
    endSub: $("#endSub"), endTitle: $("#endTitle"), endKicker: $("#endKicker")
  };

  /* ------------------------------------------------------------------ save */
  var SAVE_KEY = "maydan-v1";
  var save = { best: 0, runs: 0, bestWave: 0, kills: 0 };
  try { var raw = localStorage.getItem(SAVE_KEY); if (raw) { var p = JSON.parse(raw); for (var k in save) if (p[k] !== undefined) save[k] = p[k]; } } catch (e) {}
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  /* ------------------------------------------------------------------ audio */
  var AC = null, master = null, drone = null;
  function audio() {
    if (!AC) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C();
      master = AC.createGain(); master.gain.value = 0.9; master.connect(AC.destination);
    }
    if (AC.state === "suspended") { try { AC.resume(); } catch (e) {} }
    return AC;
  }
  var NOISE = null;
  function noiseBuf(dur) {
    var a = audio(); if (!a) return null;
    if (NOISE && NOISE.duration >= dur) return NOISE;
    var n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
    NOISE = b;
    return b;
  }
  var SFX = {
    shot: function () {
      var a = audio(); if (!a) return;
      var src = a.createBufferSource(); src.buffer = noiseBuf(0.09);
      var f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2600;
      var g = a.createGain(); g.gain.value = 0.22;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      var o = a.createOscillator(), og = a.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(180, a.currentTime);
      o.frequency.exponentialRampToValueAtTime(60, a.currentTime + 0.08);
      og.gain.setValueAtTime(0.18, a.currentTime);
      og.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.1);
      o.connect(og); og.connect(master); o.start(); o.stop(a.currentTime + 0.11);
    },
    hit: function () {
      var a = audio(); if (!a) return;
      var o = a.createOscillator(), g = a.createGain();
      o.type = "square"; o.frequency.setValueAtTime(1250, a.currentTime);
      o.frequency.exponentialRampToValueAtTime(700, a.currentTime + 0.05);
      g.gain.setValueAtTime(0.09, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.06);
      o.connect(g); g.connect(master); o.start(); o.stop(a.currentTime + 0.07);
    },
    kill: function () {
      var a = audio(); if (!a) return;
      var o = a.createOscillator(), g = a.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(320, a.currentTime);
      o.frequency.exponentialRampToValueAtTime(70, a.currentTime + 0.2);
      g.gain.setValueAtTime(0.13, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.22);
      o.connect(g); g.connect(master); o.start(); o.stop(a.currentTime + 0.23);
    },
    hurt: function () {
      var a = audio(); if (!a) return;
      var src = a.createBufferSource(); src.buffer = noiseBuf(0.18);
      var f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 380;
      var g = a.createGain(); g.gain.value = 0.3;
      src.connect(f); f.connect(g); g.connect(master); src.start();
    },
    reload: function () {
      var a = audio(); if (!a) return;
      [0, 0.12].forEach(function (t, i) {
        var o = a.createOscillator(), g = a.createGain();
        o.type = "square"; o.frequency.value = i ? 520 : 340;
        g.gain.setValueAtTime(0.0001, a.currentTime + t);
        g.gain.linearRampToValueAtTime(0.07, a.currentTime + t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + t + 0.07);
        o.connect(g); g.connect(master); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.08);
      });
    },
    wave: function () {
      var a = audio(); if (!a) return;
      [330, 494].forEach(function (hz, i) {
        var o = a.createOscillator(), g = a.createGain();
        o.type = "triangle"; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, a.currentTime + i * 0.14);
        g.gain.linearRampToValueAtTime(0.14, a.currentTime + i * 0.14 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + i * 0.14 + 0.3);
        o.connect(g); g.connect(master); o.start(a.currentTime + i * 0.14); o.stop(a.currentTime + i * 0.14 + 0.32);
      });
    },
    pickup: function () {
      var a = audio(); if (!a) return;
      var o = a.createOscillator(), g = a.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(660, a.currentTime);
      o.frequency.exponentialRampToValueAtTime(1320, a.currentTime + 0.12);
      g.gain.setValueAtTime(0.12, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.18);
      o.connect(g); g.connect(master); o.start(); o.stop(a.currentTime + 0.19);
    },
    startDrone: function () {
      var a = audio(); if (!a || drone) return;
      drone = a.createGain(); drone.gain.value = 0.0; drone.connect(master);
      [46, 69, 92.5].forEach(function (hz, i) {
        var o = a.createOscillator(), g = a.createGain();
        o.type = i === 2 ? "sine" : "triangle"; o.frequency.value = hz;
        g.gain.value = i === 2 ? 0.5 : 0.9;
        o.connect(g); g.connect(drone); o.start();
        var lfo = a.createOscillator(), lg = a.createGain();
        lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = 0.35;
        lfo.connect(lg); lg.connect(g.gain); lfo.start();
      });
      drone.gain.linearRampToValueAtTime(0.055, a.currentTime + 3);
    },
    stopDrone: function () {
      var a = AC; if (!a || !drone) return;
      try { drone.gain.cancelScheduledValues(a.currentTime); drone.gain.linearRampToValueAtTime(0, a.currentTime + 0.4); } catch (e) {}
      drone = null;
    }
  };
  function buzz(ms) { if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }

  /* ------------------------------------------------------------------ renderer */
  var renderer = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x07080c, 1);

  var scene = new T.Scene();
  scene.fog = new T.Fog(0x080a10, 10, 38);
  (function sky() {
    var c = document.createElement("canvas"); c.width = 8; c.height = 128;
    var g = c.getContext("2d"), grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, "#0d1b30"); grd.addColorStop(0.42, "#14243c"); grd.addColorStop(0.62, "#0c121c"); grd.addColorStop(1, "#080a10");
    g.fillStyle = grd; g.fillRect(0, 0, 8, 128);
    var t = new T.CanvasTexture(c);
    scene.background = t;
  })();
  var camera = new T.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 140);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  var hemi = new T.HemisphereLight(0xa8c8ff, 0x1a1f2b, 1.15); scene.add(hemi);
  var dir = new T.DirectionalLight(0xdbe8ff, 0.9); dir.position.set(14, 26, 10); scene.add(dir);
  var key = new T.PointLight(0x6fd8ff, 1.5, 34, 2); key.position.set(0, 7, 0); scene.add(key);

  /* ------------------------------------------------------------------ world */
  var colliders = [];   // {x1,x2,z1,z2,h}
  var A = CFG.arena;

  function gridTexture() {
    var c = document.createElement("canvas"); c.width = c.height = 256;
    var g = c.getContext("2d");
    g.fillStyle = "#1b2230"; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(120,180,235,.42)"; g.lineWidth = 3;
    g.strokeRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(120,170,220,.10)"; g.lineWidth = 1;
    for (var i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke();
    }
    var tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(A * 2, A * 2);
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  var matFloor = new T.MeshLambertMaterial({ map: gridTexture(), color: 0xffffff });
  var floor = new T.Mesh(new T.PlaneGeometry(A * 2 + 4, A * 2 + 4), matFloor);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  function panelTexture() {
    var c = document.createElement("canvas"); c.width = c.height = 256;
    var g = c.getContext("2d");
    g.fillStyle = "#1e2734"; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(130,185,240,.16)"; g.lineWidth = 2;
    for (var i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke(); }
    g.strokeStyle = "rgba(130,185,240,.10)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 192); g.lineTo(256, 192); g.stroke();
    g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke();
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(6, 1);
    return t;
  }
  var matWall = new T.MeshLambertMaterial({ map: panelTexture(), color: 0xdfe8f5 });
  var matBox = new T.MeshLambertMaterial({ color: 0x2c3848 });
  var matGlowC = new T.MeshBasicMaterial({ color: 0x38e0ff });
  var matGlowO = new T.MeshBasicMaterial({ color: 0xff7a3c });
  var geoBox = new T.BoxGeometry(1, 1, 1);

  function addBox(x, z, w, d, h, glow) {
    var m = new T.Mesh(geoBox, matBox);
    m.position.set(x, h / 2, z); m.scale.set(w, h, d);
    scene.add(m);
    colliders.push({ x1: x - w / 2, x2: x + w / 2, z1: z - d / 2, z2: z + d / 2, h: h });
    // neon strip near the top
    var s = new T.Mesh(geoBox, glow ? matGlowO : matGlowC);
    s.position.set(x, h - 0.06, z); s.scale.set(w * 0.94, 0.055, d * 0.94);
    scene.add(s);
    return m;
  }

  // perimeter walls
  [[0, -A, A * 2 + 2, 1], [0, A, A * 2 + 2, 1], [-A, 0, 1, A * 2 + 2], [A, 0, 1, A * 2 + 2]].forEach(function (w) {
    var m = new T.Mesh(geoBox, matWall);
    m.position.set(w[0], 1.6, w[1]); m.scale.set(w[2], 3.2, w[3]);
    scene.add(m);
    var base = new T.Mesh(geoBox, matGlowC);
    base.position.set(w[0], 0.07, w[1]);
    base.scale.set(w[2] * 0.99, 0.12, w[3] * 1.35);
    scene.add(base);
    var cap = new T.Mesh(geoBox, matGlowO);
    cap.position.set(w[0], 3.16, w[1]);
    cap.scale.set(w[2] * 0.99, 0.06, w[3] * 1.3);
    scene.add(cap);
  });

  // cover layout — symmetric-ish so no side is a trap
  addBox(-6, -5, 3.6, 1.1, 1.5);
  addBox(6, 5, 3.6, 1.1, 1.5, true);
  addBox(-6, 6, 1.1, 3.6, 1.9);
  addBox(6, -6, 1.1, 3.6, 1.9, true);
  addBox(0, -9, 4.6, 1.0, 1.2);
  addBox(0, 9, 4.6, 1.0, 1.2, true);
  addBox(-11, 0, 1.0, 4.6, 1.7);
  addBox(11, 0, 1.0, 4.6, 1.7, true);
  addBox(-3, 3, 1.5, 1.5, 1.1);
  addBox(3, -3, 1.5, 1.5, 1.1, true);
  addBox(-11, -11, 2.0, 2.0, 2.4);
  addBox(11, 11, 2.0, 2.0, 2.4, true);
  addBox(-11, 11, 2.0, 2.0, 2.4, true);
  addBox(11, -11, 2.0, 2.0, 2.4);

  // neon pylons along the walls — atmosphere + depth cues
  var pyGeo = new T.BoxGeometry(0.22, 3.0, 0.22);
  for (var px = -A + 3; px <= A - 3; px += 5.5) {
    [[px, -A + 0.6], [px, A - 0.6], [-A + 0.6, px], [A - 0.6, px]].forEach(function (q) {
      var m = new T.Mesh(pyGeo, matGlowC);
      m.position.set(q[0], 1.5, q[1]);
      m.material = matGlowC;
      scene.add(m);
    });
  }

  // centre platform markings
  var ringGeo = new T.RingGeometry(3.2, 3.35, 48);
  var ringMat = new T.MeshBasicMaterial({ color: 0x38e0ff, transparent: true, opacity: 0.22, side: T.DoubleSide });
  var ring = new T.Mesh(ringGeo, ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; scene.add(ring);

  /* ------------------------------------------------------------------ gun view model */
  var gun = new T.Group();
  var matGun = new T.MeshBasicMaterial({ color: 0x424d5b });
  var matGun2 = new T.MeshBasicMaterial({ color: 0x252d38 });
  var matGun3 = new T.MeshBasicMaterial({ color: 0x353f4d });
  function part(mat, w, h, d, x, y, z, rx) {
    var m = new T.Mesh(geoBox, mat);
    m.scale.set(w, h, d); m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    gun.add(m); return m;
  }
  part(matGun, 0.085, 0.105, 0.34, 0, 0, -0.05);        // receiver
  part(matGun2, 0.045, 0.045, 0.4, 0, 0.012, -0.4);     // barrel
  part(matGun3, 0.05, 0.1, 0.09, 0, -0.075, -0.3);      // foregrip
  part(matGun2, 0.062, 0.062, 0.055, 0, 0.012, -0.53);  // brake
  part(matGun2, 0.07, 0.17, 0.1, 0, -0.11, -0.015, 0.16); // mag
  part(matGun2, 0.062, 0.15, 0.075, 0, -0.1, 0.09, -0.28); // grip
  part(matGun3, 0.07, 0.085, 0.16, 0, -0.005, 0.15);    // stock
  part(matGun2, 0.028, 0.05, 0.05, 0, 0.085, -0.1);     // sight
  part(matGlowC, 0.014, 0.016, 0.22, 0.048, 0.02, -0.18); // glow strip
  var matHand = new T.MeshBasicMaterial({ color: 0x7d5f4c });
  part(matHand, 0.075, 0.075, 0.1, 0, -0.115, 0.075);    // trigger hand
  part(matHand, 0.07, 0.07, 0.11, 0, -0.085, -0.28);     // front hand
  var muzzle = new T.Mesh(new T.PlaneGeometry(0.3, 0.3), new T.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
  muzzle.position.set(0, 0.012, -0.6); gun.add(muzzle);
  gun.position.set(0.255, -0.215, -0.54);
  gun.rotation.set(0.05, -0.15, 0.02);
  gun.scale.setScalar(0.64);
  camera.add(gun);

  /* ------------------------------------------------------------------ pools */
  var tracers = [];
  for (var ti = 0; ti < 10; ti++) {
    var g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(6), 3));
    var ln = new T.Line(g, new T.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, blending: T.AdditiveBlending }));
    ln.frustumCulled = false; scene.add(ln); tracers.push({ line: ln, t: 1 });
  }
  function tracer(a, b) {
    var slot = tracers[0];
    for (var i = 0; i < tracers.length; i++) if (tracers[i].t >= 1) { slot = tracers[i]; break; }
    var pos = slot.line.geometry.attributes.position;
    pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, b.x, b.y, b.z); pos.needsUpdate = true;
    slot.line.material.opacity = 0.9; slot.t = 0;
  }

  var sparks = [];
  var sparkGeo = new T.OctahedronGeometry(0.09, 0);
  for (var si = 0; si < 14; si++) {
    var sm = new T.Mesh(sparkGeo, new T.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
    sm.visible = false; scene.add(sm); sparks.push({ m: sm, t: 1 });
  }
  function spark(p, color) {
    var s = null;
    for (var i = 0; i < sparks.length; i++) if (sparks[i].t >= 1) { s = sparks[i]; break; }
    if (!s) s = sparks[0];
    s.m.position.copy(p); s.m.material.color.setHex(color || 0xffd27a);
    s.m.material.opacity = 1; s.m.scale.setScalar(1); s.m.visible = true; s.t = 0;
  }

  /* ------------------------------------------------------------------ enemies */
  var enemies = [];
  var dying = [];
  var geoBody = new T.BoxGeometry(0.72, 0.92, 0.52);
  var geoHead = new T.BoxGeometry(0.44, 0.34, 0.4);
  var geoEye = new T.BoxGeometry(0.42, 0.075, 0.03);
  var geoLeg = new T.BoxGeometry(0.18, 0.5, 0.2);
  var geoOrb = new T.IcosahedronGeometry(0.44, 0);
  var geoRing = new T.TorusGeometry(0.52, 0.045, 6, 18);
  var geoProj = new T.SphereGeometry(0.16, 8, 6);
  var glowTex = (function () {
    var c = document.createElement("canvas"); c.width = c.height = 64;
    var g = c.getContext("2d");
    var grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.35, "rgba(255,255,255,.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  })();
  var glowMats = {};
  function glowMat(hex) {
    if (!glowMats[hex]) {
      glowMats[hex] = new T.SpriteMaterial({
        map: glowTex, color: hex, transparent: true, opacity: 0.85,
        blending: T.AdditiveBlending, depthWrite: false, depthTest: true
      });
    }
    return glowMats[hex];
  }
  var geoFoot = new T.RingGeometry(0.34, 0.56, 22);
  var matProj = new T.MeshBasicMaterial({ color: 0xc45bff });

  function makeEnemy(type) {
    var def = ENEMY[type];
    var g = new T.Group();
    var body = new T.MeshLambertMaterial({ color: def.col });
    var dark = new T.MeshLambertMaterial({ color: 0x2a3441 });
    var eye = new T.MeshBasicMaterial({ color: def.eye });

    if (type === "spitter") {
      var orb = new T.Mesh(geoOrb, body); orb.position.y = 1.15; g.add(orb);
      var ringM = new T.Mesh(geoRing, eye); ringM.position.y = 1.15; ringM.rotation.x = Math.PI / 2; g.add(ringM);
      var glow = new T.Mesh(new T.SphereGeometry(0.17, 8, 6), eye); glow.position.set(0, 1.15, 0.36); g.add(glow);
    } else {
      body.emissive = new T.Color(def.eye).multiplyScalar(0.34);
      var b = new T.Mesh(geoBody, body); b.position.y = 0.92; g.add(b);
      var strip = new T.Mesh(geoBox, eye); strip.scale.set(0.34, 0.05, 0.02); strip.position.set(0, 1.12, -0.27); g.add(strip);
      var h = new T.Mesh(geoHead, dark); h.position.y = 1.5; g.add(h);
      var e = new T.Mesh(geoEye, eye); e.position.set(0, 1.52, -0.21); g.add(e);
      var l1 = new T.Mesh(geoLeg, dark); l1.position.set(-0.19, 0.25, 0); g.add(l1);
      var l2 = new T.Mesh(geoLeg, dark); l2.position.set(0.19, 0.25, 0); g.add(l2);
      if (type === "tank") {
        g.scale.setScalar(1.45);
        var sh = new T.Mesh(geoBody, dark); sh.scale.set(1.5, 0.35, 1.1); sh.position.y = 1.36; g.add(sh);
      }
    }
    var halo = new T.Sprite(glowMat(def.eye));
    g.userData.halo = halo;
    halo.scale.set(1.5, 1.5, 1);
    halo.position.set(0, type === "spitter" ? 1.15 : (type === "tank" ? 2.05 : 1.52), 0);
    g.add(halo);
    var footGlow = new T.Mesh(geoFoot, new T.MeshBasicMaterial({
      color: def.eye, transparent: true, opacity: 0.5, side: T.DoubleSide,
      blending: T.AdditiveBlending, depthWrite: false
    }));
    footGlow.rotation.x = -Math.PI / 2; footGlow.position.y = 0.035;
    g.add(footGlow);
    g.userData.legs = g.children.filter(function (c) { return c.geometry === geoLeg; });
    return g;
  }

  function spawnEnemy(type, at) {
    var def = ENEMY[type];
    var pos = at ? at.clone() : spawnPoint();
    var mesh = makeEnemy(type);
    mesh.position.copy(pos);
    mesh.scale.multiplyScalar(0.01);
    scene.add(mesh);
    var e = {
      type: type, def: def, hp: def.hp, maxHp: def.hp,
      mesh: mesh, pos: pos.clone(), vel: new T.Vector3(), halo: mesh.userData.halo, windup: 0,
      cd: rand(0.2, 0.9), phase: rand(0, 6.28), born: performance.now(),
      spawn: 0, dead: false
    };
    enemies.push(e);
    return e;
  }

  var spawnFx = [];
  var geoTele = new T.RingGeometry(0.55, 0.95, 26);
  function telegraph(pos, type) {
    var m = new T.Mesh(geoTele, new T.MeshBasicMaterial({
      color: 0xff3b30, transparent: true, opacity: 0.9, side: T.DoubleSide,
      blending: T.AdditiveBlending, depthWrite: false
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(pos.x, 0.05, pos.z);
    m.scale.setScalar(0.45);
    scene.add(m);
    spawnFx.push({ mesh: m, pos: pos.clone(), t: 0, dur: 0.6, type: type });
  }
  function updateSpawns(dt) {
    for (var i = spawnFx.length - 1; i >= 0; i--) {
      var f = spawnFx[i];
      f.t += dt;
      var k = Math.min(1, f.t / f.dur);
      f.mesh.scale.setScalar(0.45 + k * 1.5);
      f.mesh.material.opacity = 0.9 * (1 - k * 0.25);
      f.mesh.rotation.z += dt * 2.2;
      if (f.t >= f.dur) {
        scene.remove(f.mesh);
        spawnFx.splice(i, 1);
        spawnEnemy(f.type, f.pos);
      }
    }
  }

  function spawnPoint() {
    // prefer points far from the player and out of sight-ish
    var best = null, bestD = -1;
    for (var i = 0; i < 7; i++) {
      var a = rand(0, Math.PI * 2), r = rand(A - 3.2, A - 1.3);
      var p = new T.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      var d = p.distanceTo(player.pos);
      if (d > bestD) { bestD = d; best = p; }
    }
    return best;
  }

  /* ------------------------------------------------------------------ player */
  var player = {
    pos: new T.Vector3(-2.5, 0, 11.4), yaw: 0.16, pitch: 0, hp: CFG.maxHp,
    ammo: CFG.mag, reloading: false, reloadEnd: 0, lastShot: 0, kick: 0, bob: 0, hurtT: 0
  };
  var proj = [];
  var pickups = [];

  /* ------------------------------------------------------------------ state */
  var G = {
    state: "menu",        // menu | play | break | over
    wave: 0, score: 0, kills: 0, toSpawn: [], spawnT: 0, breakEnd: 0,
    t: 0, last: 0, frames: 0, fpsT: 0, fps: 0, running: false
  };
  window.__perf = { fps: 0, frames: 0, ms: 0 };

  /* ------------------------------------------------------------------ input */
  var stickId = null, stickO = { x: 0, y: 0 }, move = { x: 0, y: 0 };
  var aimId = null, aimPrev = { x: 0, y: 0 }, firing = false;

  function portrait() { return window.innerHeight > window.innerWidth * 1.02; }
  function resize() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // portrait needs a taller lens, landscape a tighter one so the gun and the field read right
    camera.fov = portrait() ? 74 : 64;
    camera.updateProjectionMatrix();
    if (el.rotate) el.rotate.hidden = !portrait();
  }
  function goFullscreen() {
    var d = document.documentElement;
    try {
      if (d.requestFullscreen) d.requestFullscreen().catch(function () {});
      else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen();
    } catch (e) {}
    try {
      if (screen.orientation && screen.orientation.lock) {
        var pr = screen.orientation.lock("landscape");
        if (pr && pr.catch) pr.catch(function () {});
      }
    } catch (e) {}
  }
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", function () { setTimeout(resize, 220); });

  function showStick(x, y) {
    el.stick.style.left = (x - 56) + "px";
    el.stick.style.top = (y - 56) + "px";
    el.stick.classList.add("on");
    el.knob.style.transform = "translate(0,0)";
  }

  cv.addEventListener("pointerdown", function (e) {
    if (G.state !== "play") return;
    var x = e.clientX, y = e.clientY;
    if (x < window.innerWidth * 0.46 && stickId === null) {
      stickId = e.pointerId; stickO.x = x; stickO.y = y; showStick(x, y);
      cv.setPointerCapture(e.pointerId);
    } else if (aimId === null) {
      aimId = e.pointerId; aimPrev.x = x; aimPrev.y = y;
      cv.setPointerCapture(e.pointerId);
    }
  });
  cv.addEventListener("pointermove", function (e) {
    if (e.pointerId === stickId) {
      var dx = e.clientX - stickO.x, dy = e.clientY - stickO.y;
      var len = Math.hypot(dx, dy), max = 52;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      el.knob.style.transform = "translate(" + dx + "px," + dy + "px)";
      move.x = dx / max; move.y = -dy / max;
    } else if (e.pointerId === aimId) {
      var ax = e.clientX - aimPrev.x, ay = e.clientY - aimPrev.y;
      aimPrev.x = e.clientX; aimPrev.y = e.clientY;
      player.yaw -= ax * CFG.sens;
      player.pitch = clamp(player.pitch - ay * CFG.sens, -CFG.maxPitch, CFG.maxPitch);
    }
  });
  function endPointer(e) {
    if (e.pointerId === stickId) { stickId = null; move.x = move.y = 0; el.stick.classList.remove("on"); }
    if (e.pointerId === aimId) { aimId = null; }
  }
  cv.addEventListener("pointerup", endPointer);
  cv.addEventListener("pointercancel", endPointer);

  var fireBtn = $("#fireBtn");
  fireBtn.addEventListener("pointerdown", function (e) { e.preventDefault(); firing = true; fireBtn.classList.add("on"); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    fireBtn.addEventListener(ev, function () { firing = false; });
  });

  /* ------------------------------------------------------------------ collision */
  function blocked(x, z, r) {
    for (var i = 0; i < colliders.length; i++) {
      var c = colliders[i];
      var cx = clamp(x, c.x1, c.x2), cz = clamp(z, c.z1, c.z2);
      var dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < r * r) return c;
    }
    return null;
  }
  function slide(pos, dx, dz, r) {
    var nx = pos.x + dx;
    if (!blocked(nx, pos.z, r)) pos.x = nx;
    var nz = pos.z + dz;
    if (!blocked(pos.x, nz, r)) pos.z = nz;
    pos.x = clamp(pos.x, -A + 1.2, A - 1.2);
    pos.z = clamp(pos.z, -A + 1.2, A - 1.2);
  }

  function rayBox(o, d, c) {
    var t1 = (c.x1 - o.x) / (d.x || 1e-9), t2 = (c.x2 - o.x) / (d.x || 1e-9);
    var tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
    var t3 = (c.z1 - o.z) / (d.z || 1e-9), t4 = (c.z2 - o.z) / (d.z || 1e-9);
    tmin = Math.max(tmin, Math.min(t3, t4)); tmax = Math.min(tmax, Math.max(t3, t4));
    var t5 = (0 - o.y) / (d.y || 1e-9), t6 = (c.h - o.y) / (d.y || 1e-9);
    tmin = Math.max(tmin, Math.min(t5, t6)); tmax = Math.min(tmax, Math.max(t5, t6));
    if (tmax < 0 || tmin > tmax) return Infinity;
    return tmin > 0 ? tmin : Infinity;
  }
  function coverDist(o, d, maxT) {
    var best = maxT;
    for (var i = 0; i < colliders.length; i++) {
      var t = rayBox(o, d, colliders[i]);
      if (t < best) best = t;
    }
    return best;
  }
  function los(a, b) {
    var d = new T.Vector3().subVectors(b, a);
    var len = d.length(); d.divideScalar(len || 1);
    return coverDist(a, d, len) >= len - 0.15;
  }

  /* ------------------------------------------------------------------ shooting */
  var muzzleWorld = new T.Vector3();
  var dirV = new T.Vector3();

  function aimDir(spreadAmt) {
    var d = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (spreadAmt) {
      d.x += rand(-spreadAmt, spreadAmt); d.y += rand(-spreadAmt, spreadAmt); d.z += rand(-spreadAmt, spreadAmt);
      d.normalize();
    }
    return d;
  }

  var _v1 = new T.Vector3(), _v2 = new T.Vector3();
  function acquire(maxAngle) {
    var best = null, bestDot = Math.cos(maxAngle);
    var eye = camera.position;
    var fwd = _v1.set(0, 0, -1).applyQuaternion(camera.quaternion);
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.dead) continue;
      var chestY = e.type === "spitter" ? 1.15 : 0.95;
      var dx = e.pos.x - eye.x, dy = (e.pos.y + chestY) - eye.y, dz = e.pos.z - eye.z;
      var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > 40) continue;
      var dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / (dist || 1);
      if (dot < bestDot) continue;
      var nd = _v2.set(dx / dist, dy / dist, dz / dist);
      if (coverDist(eye, nd, dist) < dist - 0.35) continue;
      bestDot = dot; best = e;
    }
    return best;
  }

  function shoot(aimAt) {
    var now = performance.now() / 1000;
    if (player.reloading || now - player.lastShot < CFG.rof) return;
    if (player.ammo <= 0) { startReload(); return; }
    player.lastShot = now;
    player.ammo--;
    player.kick = 1;
    SFX.shot(); buzz(8);
    muzzle.material.opacity = 0.95;
    el.flash.style.opacity = 0.08;
    setTimeout(function () { el.flash.style.opacity = 0; }, 40);

    var eye = camera.position.clone();
    var d;
    if (aimAt) {
      var c = new T.Vector3(aimAt.pos.x, aimAt.type === "spitter" ? 1.15 : 0.95, aimAt.pos.z);
      d = c.sub(eye).normalize();
      d.x += rand(-0.004, 0.004); d.y += rand(-0.004, 0.004); d.z += rand(-0.004, 0.004);
      d.normalize();
    } else {
      d = aimDir(CFG.spread);
    }
    var maxT = coverDist(eye, d, 60);
    var hitE = null, hitT = maxT;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.dead) continue;
      var cy = e.type === "spitter" ? 1.15 : 0.95;
      var oc = new T.Vector3(e.pos.x - eye.x, (e.pos.y + cy) - eye.y, e.pos.z - eye.z);
      var t = oc.dot(d);
      if (t < 0.5 || t > hitT) continue;
      var perp = oc.clone().sub(d.clone().multiplyScalar(t)).length();
      var rr = e.def.r * (e.type === "spitter" ? 1.0 : 1.35);
      if (perp <= rr) { hitT = t; hitE = e; }
    }
    var end = eye.clone().add(d.clone().multiplyScalar(Math.min(hitT, 60)));
    tracer(eye, end);
    if (hitE) {
      damageEnemy(hitE, CFG.dmg, end);
      hitMark();
    } else if (hitT < 59) {
      spark(end, 0x9fd8ff);
    }
    updateAmmoUI();
    if (player.ammo <= 0) setTimeout(startReload, 220);
  }

  var hitT = 0;
  function hitMark() { el.hitmark.classList.add("on"); hitT = 0.12; }

  function damageEnemy(e, dmg, at) {
    e.hp -= dmg;
    e.flashT = 0.1;
    if (e.halo) { e.halo.scale.set(2.4, 2.4, 1); setTimeout(function () { if (e.halo && !e.dead) e.halo.scale.set(1.5, 1.5, 1); }, 90); }
    SFX.hit();
    spark(at, 0xffc46b);
    var push = new T.Vector3(e.pos.x - player.pos.x, 0, e.pos.z - player.pos.z).normalize().multiplyScalar(0.06);
    e.pos.add(push);
    if (e.hp <= 0) killEnemy(e);
  }

  function killEnemy(e) {
    e.dead = true;
    G.kills++;
    G.score += e.def.score;
    SFX.kill();
    buzz(14);
    spark(new T.Vector3(e.pos.x, 0.9, e.pos.z), 0xff8a3c);
    spark(new T.Vector3(e.pos.x, 1.1, e.pos.z), 0xffd27a);
    var idx = enemies.indexOf(e); if (idx >= 0) enemies.splice(idx, 1);
    e.dyingT = 0.26;
    e.baseScale = e.type === "tank" ? 1.45 : 1;
    dying.push(e);
    el.score.textContent = ar(G.score);
    if (Math.random() < 0.10) dropPickup(e.pos.clone());
  }

  /* ------------------------------------------------------------------ player damage */
  function hurt(dmg) {
    if (G.state !== "play") return;
    player.hp -= dmg;
    el.vig.classList.add("hit");
    clearTimeout(hurt._t);
    hurt._t = setTimeout(function () { el.vig.classList.remove("hit"); }, 220);
    el.vig.classList.toggle("low", player.hp > 0 && player.hp < 32);
    SFX.hurt(); buzz([10, 30, 10]);
    if (player.hp <= 0) { player.hp = 0; die(); }
    updateHpUI();
  }

  function die() {
    G.state = "over";
    SFX.stopDrone();
    save.best = Math.max(save.best, G.score);
    save.bestWave = Math.max(save.bestWave, G.wave);
    save.kills += G.kills; save.runs++;
    persist();
    el.endKicker.textContent = "خلصت";
    el.endTitle.textContent = "مت";
    el.endScore.textContent = ar(G.score);
    el.endSub.innerHTML = "وصلت للموجة " + ar(G.wave) + " · قتلت " + ar(G.kills) +
      "<br>أحسن سكور: " + ar(save.best);
    el.ovEnd.hidden = false;
    el.best.textContent = ar(save.best);
    if (drone) { /* stopped above */ }
  }

  /* ------------------------------------------------------------------ pickups */
  var geoPick = new T.BoxGeometry(0.42, 0.42, 0.42);
  var matPick = new T.MeshBasicMaterial({ color: 0x5ce68a });
  function dropPickup(pos) {
    var m = new T.Mesh(geoPick, matPick);
    pos.y = 0.6; m.position.copy(pos);
    scene.add(m);
    pickups.push({ mesh: m, pos: pos, t: 0 });
  }

  /* ------------------------------------------------------------------ waves */
  function waveComp(n) {
    var list = [];
    var grunts = Math.min(4 + n, 12);
    for (var i = 0; i < grunts; i++) list.push("grunt");
    if (n >= 3) for (var j = 0; j < Math.min(1 + Math.floor((n - 3) / 2), 5); j++) list.push("spitter");
    if (n >= 5) for (var k = 0; k < Math.min(1 + Math.floor((n - 5) / 3), 4); k++) list.push("tank");
    // shuffle
    for (var s = list.length - 1; s > 0; s--) { var r = Math.floor(Math.random() * (s + 1)); var t = list[s]; list[s] = list[r]; list[r] = t; }
    return list;
  }

  function startWave(n) {
    G.wave = n;
    G.toSpawn = waveComp(n);
    G.spawnT = 0;
    G.state = "play";
    el.wave.textContent = "الموجة " + ar(n);
    banner("الموجة " + ar(n), G.toSpawn.length + " عدو");
    SFX.wave();
  }

  function banner(big, small) {
    el.banner.innerHTML = big + (small ? "<small>" + small + "</small>" : "");
    el.banner.classList.add("on");
    clearTimeout(banner._t);
    banner._t = setTimeout(function () { el.banner.classList.remove("on"); }, 1600);
  }

  function waveCleared() {
    G.state = "break";
    G.breakEnd = G.t + 4.2;
    G.score += 50 * G.wave;
    el.score.textContent = ar(G.score);
    banner("خلصت الموجة " + ar(G.wave), "+" + ar(50 * G.wave) + " · استعد");
    player.hp = Math.min(CFG.maxHp, player.hp + 18);
    updateHpUI();
    if (Math.random() < 0.8) {
      var a = rand(0, 6.28);
      dropPickup(new T.Vector3(Math.cos(a) * 5, 0, Math.sin(a) * 5));
    }
  }

  /* ------------------------------------------------------------------ HUD */
  function updateHpUI() {
    var pct = clamp(player.hp / CFG.maxHp, 0, 1);
    el.hp.style.width = (pct * 100) + "%";
    el.hp.className = pct < 0.3 ? "crit" : pct < 0.6 ? "warn" : "";
    el.hpv.textContent = ar(player.hp);
  }
  function updateAmmoUI() {
    el.ammo.textContent = player.reloading ? "..." : ar(player.ammo);
    el.ammoSub.textContent = player.reloading ? "بفشّش" : "طلقة";
    $(".ammo").classList.toggle("reloading", player.reloading);
  }
  function startReload() {
    if (player.reloading || player.ammo === CFG.mag) return;
    player.reloading = true; player.reloadEnd = performance.now() / 1000 + CFG.reloadTime;
    SFX.reload(); updateAmmoUI();
  }

  /* ------------------------------------------------------------------ update */
  function updatePlayer(dt) {
    var sp = CFG.speed;
    if (Math.abs(move.x) > 0.02 || Math.abs(move.y) > 0.02) {
      var fwd = new T.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      var right = new T.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
      var v = new T.Vector3().addScaledVector(fwd, move.y).addScaledVector(right, move.x);
      if (v.lengthSq() > 1) v.normalize();
      slide(player.pos, v.x * sp * dt, v.z * sp * dt, CFG.pr);
      player.bob += dt * 11;
    } else {
      player.bob += dt * 3;
    }
    camera.position.set(player.pos.x, CFG.eye + Math.sin(player.bob) * 0.022, player.pos.z);
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;

    // recoil
    player.kick = Math.max(0, player.kick - dt * 7);
    gun.position.z = -0.54 + player.kick * 0.07;
    gun.position.y = -0.215 - player.kick * 0.011;
    gun.rotation.x = player.kick * 0.16;
    muzzle.material.opacity = Math.max(0, muzzle.material.opacity - dt * 14);

    // reload
    if (player.reloading && performance.now() / 1000 >= player.reloadEnd) {
      player.reloading = false; player.ammo = CFG.mag; updateAmmoUI();
    }

    // fire
    var target = acquire(CFG.autoAngle);
    var lock = !!target;
    if (lock !== el.cross._lock) { el.cross._lock = lock; el.cross.classList.toggle("lock", lock); }
    if (target || firing) {
      if (target) shoot(target);
      else if (firing) shoot(null);
    }
  }

  function updateEnemies(dt) {
    var pp = player.pos;
    for (var i = enemies.length - 1; i >= 0; i--) {
      var e = enemies[i];
      if (e.dead) continue;
      e.spawn = Math.min(1, e.spawn + dt * 3.2);
      e.phase += dt * (e.type === "spitter" ? 2.2 : 7.5);

      var dx = pp.x - e.pos.x, dz = pp.z - e.pos.z;
      var dist = Math.hypot(dx, dz) || 0.001;
      var nx = dx / dist, nz = dz / dist;

      var speed = e.def.speed;
      var want = 0;
      if (e.type === "spitter") {
        if (dist > 10.5) want = 1;
        else if (dist < 7) want = -1;
      } else {
        if (dist > e.def.reach * 0.85) want = 1;
      }
      var mx = nx * want * speed * dt, mz = nz * want * speed * dt;

      // separation
      for (var j = 0; j < enemies.length; j++) {
        if (j === i) continue;
        var o = enemies[j];
        var sx = e.pos.x - o.pos.x, sz = e.pos.z - o.pos.z;
        var sd = Math.hypot(sx, sz);
        var minD = e.def.r + o.def.r;
        if (sd < minD && sd > 0.001) {
          mx += (sx / sd) * (minD - sd) * 2.4 * dt * 3;
          mz += (sz / sd) * (minD - sd) * 2.4 * dt * 3;
        }
      }
      slide(e.pos, mx, mz, e.def.r * 0.9);

      // face the player
      e.mesh.position.set(e.pos.x, 0, e.pos.z);
      e.mesh.rotation.y = Math.atan2(dx, dz);
      e.mesh.scale.setScalar(e.spawn * (e.type === "tank" ? 1.45 : 1));

      // bob / legs
      if (e.type === "spitter") {
        e.mesh.position.y = 0.25 + Math.sin(e.phase) * 0.12;
      } else {
        e.mesh.position.y = Math.abs(Math.sin(e.phase)) * 0.06;
        var legs = e.mesh.userData.legs || [];
        legs.forEach(function (l, k) { l.rotation.x = Math.sin(e.phase + k * 3.14) * 0.6; });
      }

      // attack
      e.cd -= dt;
      if (e.type === "spitter") {
        if (e.cd <= 0 && dist < 16 && los(new T.Vector3(e.pos.x, 1.15, e.pos.z), new T.Vector3(pp.x, CFG.eye - 0.2, pp.z))) {
          e.cd = e.def.cd + rand(0, 0.6);
          var from = new T.Vector3(e.pos.x, 1.15, e.pos.z);
          var to = new T.Vector3(pp.x, CFG.eye - 0.25, pp.z).sub(from).normalize();
          var m = new T.Mesh(geoProj, matProj);
          m.position.copy(from); scene.add(m);
          proj.push({ mesh: m, pos: from.clone(), vel: to.multiplyScalar(13), life: 4 });
          SFX.hit();
        }
      } else if (e.windup > 0) {
        e.windup -= dt;
        e.mesh.position.y = 0.06 + Math.abs(Math.sin(e.phase * 2.4)) * 0.16;
        if (e.halo) e.halo.scale.setScalar(1.5 + 1.2 * (1 - e.windup / 0.34));
        if (e.windup <= 0) {
          e.windup = 0;
          e.cd = e.def.cd;
          if (e.halo) e.halo.scale.set(1.5, 1.5, 1);
          if (Math.hypot(pp.x - e.pos.x, pp.z - e.pos.z) < e.def.reach * 1.25) {
            hurt(e.def.dmg);
            slide(player.pos, nx * -0.4, nz * -0.4, CFG.pr);
            e.mesh.position.y += 0.12;
          }
        }
      } else if (dist < e.def.reach && e.cd <= 0) {
        e.windup = 0.34;
      }


    }
  }

  function updateProjectiles(dt) {
    for (var i = proj.length - 1; i >= 0; i--) {
      var p = proj[i];
      p.life -= dt;
      var step = p.vel.clone().multiplyScalar(dt);
      p.pos.add(step);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.y += dt * 6;
      var hitP = Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z) < 0.62 &&
        Math.abs(p.pos.y - (CFG.eye - 0.3)) < 0.9;
      var hitW = blocked(p.pos.x, p.pos.z, 0.1);
      if (hitP) { hurt(ENEMY.spitter.dmg); spark(p.pos.clone(), 0xc45bff); }
      if (hitP || hitW || p.life <= 0 || p.pos.y < 0) {
        scene.remove(p.mesh); proj.splice(i, 1);
      }
    }
  }

  function updatePickups(dt) {
    for (var i = pickups.length - 1; i >= 0; i--) {
      var p = pickups[i];
      p.t += dt;
      p.mesh.rotation.y += dt * 1.8;
      p.mesh.position.y = 0.6 + Math.sin(p.t * 2.4) * 0.09;
      if (Math.hypot(p.mesh.position.x - player.pos.x, p.mesh.position.z - player.pos.z) < 1.1) {
        player.hp = Math.min(CFG.maxHp, player.hp + 28);
        updateHpUI(); SFX.pickup(); buzz(12);
        spark(p.mesh.position.clone(), 0x5ce68a);
        scene.remove(p.mesh); pickups.splice(i, 1);
      }
    }
  }

  function updateFx(dt) {
    for (var i = 0; i < tracers.length; i++) {
      var tr = tracers[i];
      if (tr.t < 1) {
        tr.t = Math.min(1, tr.t + dt * 9);
        tr.line.material.opacity = 0.9 * (1 - tr.t);
      }
    }
    for (var j = 0; j < sparks.length; j++) {
      var s = sparks[j];
      if (s.t < 1) {
        s.t = Math.min(1, s.t + dt * 3.4);
        s.m.scale.setScalar(1 + s.t * 1.6);
        s.m.material.opacity = 1 - s.t;
        if (s.t >= 1) s.m.visible = false;
      }
    }
    for (var di = dying.length - 1; di >= 0; di--) {
      var d = dying[di];
      d.dyingT -= dt;
      var k = Math.max(0, d.dyingT / 0.26);
      d.mesh.scale.setScalar(d.baseScale * k);
      d.mesh.rotation.y += dt * 9;
      d.mesh.position.y = (1 - k) * -0.3;
      if (d.dyingT <= 0) { scene.remove(d.mesh); dying.splice(di, 1); }
    }
    if (hitT > 0) { hitT -= dt; if (hitT <= 0) el.hitmark.classList.remove("on"); }
    if (player.hurtT > 0) player.hurtT -= dt;
    ring.rotation.z += dt * 0.15;
  }

  function updateWaves(dt) {
    if (G.state === "play") {
      if (G.toSpawn.length && enemies.length + spawnFx.length < CFG.maxAlive) {
        G.spawnT -= dt;
        if (G.spawnT <= 0) {
          telegraph(spawnPoint(), G.toSpawn.shift());
          G.spawnT = rand(0.5, 1.1);
        }
      }
      if (!G.toSpawn.length && !enemies.length && !spawnFx.length) waveCleared();
    } else if (G.state === "break") {
      if (G.t >= G.breakEnd) startWave(G.wave + 1);
    }
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    var now = ts / 1000;
    if (!G.last) G.last = now;
    var dt = Math.min(0.05, now - G.last);
    G.last = now;
    if (G.state === "menu") { renderer.render(scene, camera); return; }
    G.t += dt;

    if (G.state === "play" || G.state === "break") {
      updatePlayer(dt);
      updateSpawns(dt);
      updateEnemies(dt);
      updateProjectiles(dt);
      updatePickups(dt);
      updateWaves(dt);
    }
    updateFx(dt);
    renderer.render(scene, camera);

    G.frames++;
    // keep phones smooth: if we are struggling, drop the render resolution once
    if (G.state === "play" && !G.dropped && now - G.fpsT > 0.5 && G.fps && G.fps < 46 && G.t > 3) {
      G.slowT = (G.slowT || 0) + 1;
      if (G.slowT >= 3) {
        G.dropped = true;
        renderer.setPixelRatio(1);
        renderer.setSize(window.innerWidth, window.innerHeight, false);
      }
    }
    if (now - G.fpsT > 0.5) {
      G.fps = Math.round(G.frames / (now - G.fpsT));
      G.frames = 0; G.fpsT = now;
      window.__perf = { fps: G.fps, ms: Math.round(1000 / Math.max(1, G.fps)), frames: G.frames };
      if (el.perf.classList.contains("on")) el.perf.textContent = G.fps + " fps · w" + G.wave + " · hp" + Math.round(player.hp) + " · e" + enemies.length + " · s" + G.score;
    }
  }

  /* ------------------------------------------------------------------ flow */
  function resetGame() {
    enemies.forEach(function (e) { scene.remove(e.mesh); }); enemies.length = 0;
    dying.forEach(function (e) { scene.remove(e.mesh); }); dying.length = 0;
    proj.forEach(function (p) { scene.remove(p.mesh); }); proj.length = 0;
    pickups.forEach(function (p) { scene.remove(p.mesh); }); pickups.length = 0;
    spawnFx.forEach(function (f) { scene.remove(f.mesh); }); spawnFx.length = 0;
    player.pos.set(-2.5, 0, 11.4); player.yaw = 0.16; player.pitch = 0;
    player.hp = CFG.maxHp; player.ammo = CFG.mag; player.reloading = false;
    player.lastShot = 0; player.kick = 0;
    G.score = 0; G.kills = 0; G.wave = 0; G.toSpawn = []; G.spawnT = 0;
    G.t = 0; G.last = 0;
    el.score.textContent = "٠"; el.wave.textContent = "الموجة ١";
    updateHpUI(); updateAmmoUI();
    el.best.textContent = ar(save.best);
  }

  function play() {
    audio(); SFX.startDrone();
    el.ovStart.hidden = true; el.ovEnd.hidden = true;
    resetGame();
    G.state = "break"; G.breakEnd = 1.4;
    startWave(1);
  }

  $("#playBtn").addEventListener("click", function () { goFullscreen(); play(); });
  $("#againBtn").addEventListener("click", function () { goFullscreen(); el.ovEnd.hidden = true; play(); });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden && (G.state === "play" || G.state === "break")) {
      G.state = "over";
      save.best = Math.max(save.best, G.score); persist();
      el.endKicker.textContent = "وقفة";
      el.endTitle.textContent = "وقفت";
      el.endScore.textContent = ar(G.score);
      el.endSub.innerHTML = "الموجة " + ar(G.wave) + " · قتلت " + ar(G.kills);
      el.ovEnd.hidden = false;
      SFX.stopDrone();
    }
  });

  /* test hooks — small, harmless, used to check the live build */
  window.__game = {
    state: function () { return { state: G.state, wave: G.wave, score: G.score, kills: G.kills, hp: player.hp, ammo: player.ammo, enemies: enemies.length, spawn: G.toSpawn.length, x: +player.pos.x.toFixed(2), z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(2), pitch: +player.pitch.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
    play: play,
    hurt: hurt,
    perf: function () { return window.__perf; },
    bench: function (n) {
      n = n || 60;
      var gl = renderer.getContext(), px = new Uint8Array(4);
      renderer.render(scene, camera);
      var t0 = performance.now();
      for (var i = 0; i < n; i++) { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
      return { ms: +(((performance.now() - t0) / n).toFixed(2)) };
    },
    ratio: function (r) { renderer.setPixelRatio(r); renderer.setSize(window.innerWidth, window.innerHeight, false); return renderer.getPixelRatio(); },
    bench2: function (n) {
      n = n || 120;
      var gl = renderer.getContext(), px = new Uint8Array(4);
      renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      var t0 = performance.now();
      for (var i = 0; i < n; i++) renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { ms: +(((performance.now() - t0) / n).toFixed(2)) };
    }
  };

  /* ------------------------------------------------------------------ boot */
  resize();
  var qs = new URLSearchParams(location.search);
  if (qs.get("perf") === "1") el.perf.classList.add("on");
  el.best.textContent = ar(save.best);
  updateHpUI(); updateAmmoUI();
  player.pos.set(0, 0, 12);
  camera.position.set(-2.5, CFG.eye, 11.4);
  camera.rotation.y = 0.16;
  requestAnimationFrame(frame);
  if (qs.get("auto") === "1") setTimeout(play, 60);
})();
