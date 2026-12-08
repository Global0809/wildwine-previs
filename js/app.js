// WILDWINE · SEQ_01 — real-time previs / camera-solve viewer
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Tube } from './nurbs.js';
import { G, W, H, CY, AM, VI, WH, DM, RD, PU, SHOT_COL, fx, sg, tc, drawCameraHUD, drawWitnessHUD, drawGraph, depthBar } from './hud.js';

const $ = id => document.getElementById(id);
const loadMsg = (m, p) => { $('load-msg').textContent = m; if (p != null) $('load-bar').style.width = `${p}%`; };

const TEX = {
  'CAMERA PATH  ·  CATMULL–ROM': String.raw`C(u)=\tfrac12\,[\,1\;\,u\;\,u^2\;\,u^3\,]\,M_{CR}\,[\,P_{i-1}\;P_i\;P_{i+1}\;P_{i+2}\,]^{T}`,
  'ORIENTATION  ·  QUATERNION SLERP': String.raw`q(t)=q_0\left(q_0^{-1}q_1\right)^{u}\qquad \lVert q\rVert=1`,
  'OPTICS  ·  CIRCLE OF CONFUSION': String.raw`c_{eye}=\dfrac{f^2}{N}\cdot\dfrac{|s_e-s_f|}{s_e\,(s_f-f)}`,
  'TEMPLE FIBER  ·  KELVIN–VOIGT': String.raw`\sigma=E\varepsilon+\eta\dot{\varepsilon}\qquad \dot{\varepsilon}=\dfrac{d\varepsilon}{dt}`,
  'CLAW ANCHOR  ·  COULOMB GRIP': String.raw`F_{grip}=\mu F_N\;\ge\; mg\sin\varphi`,
  'SWEEP + BRAKE  ·  DAMPED SPRING': String.raw`\ddot{x}+2\zeta\omega\dot{x}+\omega^2x=\omega^2x^{*}`,
  'FOREGROUND PARALLAX': String.raw`\Delta p=\dfrac{f_{px}\cdot v_{\perp}\cdot\Delta t}{Z}`,
  'PLATE L1  ·  BENDING / BUCKLING': String.raw`\sigma=\dfrac{My}{I}=E\kappa y\qquad P_{cr}=\dfrac{\pi^2EI}{(KL)^2}`,
  'FIBER STRETCH  ·  NECKING': String.raw`\lambda=\dfrac{l}{l_0}\qquad r_{eff}=r_0\,\lambda^{-1/2}`,
  'POD  ·  DAMPED PENDULUM': String.raw`\ddot{\theta}=-\dfrac{g}{L}\sin\theta-c\,\dot{\theta}`,
  'GROUND IMPACT  ·  IMPULSE': String.raw`J=\int F\,dt=m\,\Delta v\qquad \Delta t_{AB}=0.25\,\mathrm{s}`,
  'RESPIRATION  ·  CHEST HEAVE': String.raw`V(t)=V_0\left(1+A\sin 2\pi f_r t\right)`,
};

const S = {
  frame: 1, shown: -1, playing: false, speed: 1, loop: true, mode: 'camera', hud: true, wire: false, dof: true,
  mist: true, present: false, fstop: 1.2, sel: null, acc: 0, last: performance.now(), ft: [], ms: 8,
};

let man, bin, sol, NF;
const R = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
const B2T = b => new THREE.Vector3(b[0], b[2], -b[1]);

// ------------------------------------------------------------------ load
async function load() {
  loadMsg('Fetching scene manifest…', 5);
  man = await (await fetch('data/scene.json')).json();
  loadMsg('Streaming geometry + baked animation (4.2 MB)…', 20);
  bin = await (await fetch('data/scene.bin')).arrayBuffer();
  loadMsg('Loading solver channels…', 55);
  sol = await (await fetch('data/solver.json')).json();
  NF = sol.nf;
  sol.t = Array.from({ length: NF }, (_, k) => k / sol.fps);
  sol.shot = Array.from({ length: NF }, (_, k) => sol.shots.find(s => s.f0 <= k + 1 && k + 1 <= s.f1).id);
  sol.cuts = sol.shots.slice(1).map(s => (s.f0 - 1) / sol.fps);
  sol.pmax = Array.from({ length: NF }, (_, k) => Math.max(...sol.plates.map(p => p[k])));
  sol.omax = Math.max(60, Math.max(...sol.omega) * 1.05);
}
const F32 = (off, n) => new Float32Array(bin, off, n);
const U32 = (off, n) => new Uint32Array(bin, off, n);
const setM34 = (M, a, o = 0) => M.set(a[o], a[o + 3], a[o + 6], a[o + 9], a[o + 1], a[o + 4], a[o + 7], a[o + 10], a[o + 2], a[o + 5], a[o + 8], a[o + 11], 0, 0, 0, 1);

// ------------------------------------------------------------------ three
let renderer, scene, root, shotCam, witCam, controls, composer, renderPass, bokeh;
const objs = [], tubes = [], wires = [];
let key, rim, fill, hemi, eyeLight, shaft, witness = {};

function buildScene() {
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  const wc = man.world_color;
  scene.background = new THREE.Color().setRGB(wc[0], wc[1], wc[2]);
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(0.035, 0.022, 0.06), 0.085);
  root = new THREE.Group();
  root.rotation.x = -Math.PI / 2;
  scene.add(root);

  const wireMat = new THREE.MeshBasicMaterial({ color: 0x70e8f2, wireframe: true, transparent: true, opacity: 0.28, depthWrite: false, fog: true });
  const mkMat = (c, flat = true) => new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2]), roughness: 0.82, metalness: 0, flatShading: flat });
  let n = 0;
  for (const m of man.meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(F32(m.pos, m.nv * 3), 3));
    g.setIndex(new THREE.BufferAttribute(U32(m.idx, m.ni), 1));
    g.computeBoundingSphere();
    const mat = mkMat(m.color);
    if (m.name === 'eye') { mat.emissive = new THREE.Color(0.42, 0.16, 0.9); mat.emissiveIntensity = 1.4; mat.roughness = 0.35; }
    if (m.name === 'POD') { mat.emissive = new THREE.Color(0.22, 0.06, 0.32); mat.emissiveIntensity = 0.6; }
    const mesh = new THREE.Mesh(g, mat);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = !m.name.startsWith('ENV_ground');
    mesh.receiveShadow = true;
    const mats = F32(m.mat, (m.anim ? NF : 1) * 12);
    setM34(mesh.matrix, mats, 0);
    const w = new THREE.Mesh(g, wireMat); w.visible = false; mesh.add(w); wires.push(w);
    root.add(mesh);
    objs.push({ spec: m, obj: mesh, mats, kind: 'mesh', baseEmissive: mat.emissive.clone(), baseEI: mat.emissiveIntensity });
    n++;
  }
  for (const c of man.curves) {
    const mat = mkMat(c.color, false);
    const tube = new Tube(c, mat);
    tube.mesh.matrixAutoUpdate = false;
    tube.mesh.castShadow = true; tube.mesh.receiveShadow = true;
    const mats = F32(c.mat, (c.manim ? NF : 1) * 12);
    setM34(tube.mesh.matrix, mats, 0);
    const pts = F32(c.pts, (c.anim ? NF : 1) * c.npts * 4);
    const bfe = c.bfe >= 0 ? F32(c.bfe, NF) : null;
    tube.update(pts.subarray(0, c.npts * 4), bfe ? bfe[0] : c.bfe0);
    const w = new THREE.Mesh(tube.geometry, wireMat); w.visible = false; tube.mesh.add(w); wires.push(w);
    root.add(tube.mesh);
    const o = { spec: c, obj: tube.mesh, mats, kind: 'curve', tube, pts, bfe, baseEmissive: mat.emissive.clone(), baseEI: 1 };
    objs.push(o); tubes.push(o);
  }

  // foreground-parallax cards sit right in front of the shot lenses: render them only through the
  // shot camera (layer 1), so the witness view isn't blocked by them.
  for (const o of objs) if (o.spec.coll === 'FOREGROUND_PARALLAX') o.obj.traverse(c => c.layers.set(1));

  // cameras
  shotCam = new THREE.PerspectiveCamera(30, W / H, 0.02, 200);
  shotCam.layers.enable(1);
  shotCam.matrixAutoUpdate = false;
  scene.add(shotCam);
  witCam = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 300);
  witCam.position.copy(B2T([-6.2, -5.0, 3.4]));       // clear sightline between the background trees
  controls = new OrbitControls(witCam, $('hud').parentElement);
  controls.target.copy(B2T([-1.3, -1.4, 0.9]));
  controls.enableDamping = true;
  controls.enabled = false;
  controls.update();

  // lights
  hemi = new THREE.HemisphereLight(0x9fb4d0, 0x241a12, 0.9);
  scene.add(hemi);
  key = new THREE.DirectionalLight(0xe8eeff, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const sc = key.shadow.camera; sc.left = -3; sc.right = 3; sc.top = 3; sc.bottom = -3; sc.near = 0.5; sc.far = 25;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  rim = new THREE.DirectionalLight(0x9fe6ff, 2.2);
  scene.add(rim, rim.target);
  fill = new THREE.DirectionalLight(0x7a52c8, 0.7);
  scene.add(fill, fill.target);
  eyeLight = new THREE.PointLight(0xa070ff, 1.6, 1.4, 1.5);
  scene.add(eyeLight);
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xc8dcff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.62, 3.4, 40, 1, true), shaftMat);
  scene.add(shaft);

  // witness helpers
  const wg = new THREE.Group(); wg.visible = false; scene.add(wg);
  const lineFrom = (arr, col, op = 1) => {
    const g = new THREE.BufferGeometry().setFromPoints(arr.map(B2T));
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color(`rgb(${col.join(',')})`), transparent: true, opacity: op, depthTest: false }));
  };
  witness.paths = sol.shots.map(s => { const l = lineFrom(sol.cam.slice(s.f0 - 1, s.f1), SHOT_COL[s.id], 0.45); l.renderOrder = 5; wg.add(l); return l; });
  witness.done = sol.shots.map(s => { const l = lineFrom(sol.cam.slice(s.f0 - 1, s.f1), SHOT_COL[s.id], 1); l.renderOrder = 6; wg.add(l); return l; });
  witness.trail = lineFrom(sol.pelvis, VI, 0.85); wg.add(witness.trail);
  witness.ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineDashedMaterial({ color: 0xecf1f6, dashSize: 0.05, gapSize: 0.04, transparent: true, opacity: 0.85, depthTest: false }));
  wg.add(witness.ray);
  witness.proxy = new THREE.PerspectiveCamera(30, W / H, 0.05, 1.0);
  witness.proxy.matrixAutoUpdate = false;
  witness.helper = new THREE.CameraHelper(witness.proxy);
  wg.add(witness.proxy, witness.helper);
  witness.dots = ['eye', 'pod', 'claw_L'].map((k, j) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(`rgb(${[VI, PU, AM][j].join(',')})`), depthTest: false }));
    m.renderOrder = 7; wg.add(m); return m;
  });
  const grid = new THREE.GridHelper(12, 24, 0x2a5560, 0x15262c); grid.position.y = 0.002; wg.add(grid);
  witness.group = wg;

  // post (lens DOF)
  composer = new EffectComposer(renderer);
  renderPass = new RenderPass(scene, shotCam);
  bokeh = new BokehPass(scene, shotCam, { focus: 1.0, aperture: 0.04, maxblur: 0.014 });
  composer.addPass(renderPass);
  composer.addPass(bokeh);
  composer.addPass(new OutputPass());
  return n;
}

// ------------------------------------------------------------------ per-frame
const _M = new THREE.Matrix4(), _M2 = new THREE.Matrix4();
function camMatrix(i, out) {
  const a = F32(man.camtrack.m + i * 64, 16);
  _M2.set(...a);
  return out.multiplyMatrices(R, _M2);
}

function live(i) {
  const lens = man.camtrack.lens[i], s = Math.max(0.01, man.camtrack.focus[i]), N = S.fstop;
  const c = 0.030e-3, f = lens / 1000;
  const Hh = f * f / (N * c) + f;
  const near = s * (Hh - f) / (Hh + s - 2 * f), far = s < Hh ? s * (Hh - f) / (Hh - s) : 999;
  const a = F32(man.camtrack.m + i * 64, 16);
  const posB = [a[3], a[7], a[11]], fwdB = [-a[2], -a[6], -a[10]];
  const e = sol.world.eye[i];
  const se = Math.hypot(e[0] - posB[0], e[1] - posB[1], e[2] - posB[2]);
  const coc = Math.abs(se - s) / se * f * f / (N * Math.max(s - f, 1e-4)) * 1e6;
  return {
    lens, focus: s, N, near, far: Math.min(far, 999), hyper: Hh, coc, posB, fwdB, name: man.camtrack.names[i],
    pan: Math.atan2(-fwdB[0], fwdB[1]) * 57.2958, tilt: Math.asin(Math.max(-1, Math.min(1, fwdB[2]))) * 57.2958,
    hf: 2 * Math.atan(18 / lens) * 57.2958, vf: 2 * Math.atan(18 / lens * H / W) * 57.2958,
  };
}

const LIGHT = { 1: [-0.35, 0.55, 0.76], 2: [0.55, 0.45, 0.70], 3: [0.45, -0.35, 0.82] };
function applyFrame(f) {
  const i = f - 1;
  for (const o of objs) {
    const anim = o.kind === 'mesh' ? o.spec.anim : o.spec.manim;
    if (anim) { setM34(o.obj.matrix, o.mats, i * 12); o.obj.matrixWorldNeedsUpdate = true; }
  }
  for (const o of tubes) {
    if (o.spec.anim || o.bfe) {
      const k = o.spec.anim ? i : 0, n4 = o.spec.npts * 4;
      o.tube.update(o.pts.subarray(k * n4, k * n4 + n4), o.bfe ? o.bfe[i] : o.spec.bfe0);
    }
  }
  camMatrix(i, shotCam.matrix);
  shotCam.matrixWorldNeedsUpdate = true;
  const lens = man.camtrack.lens[i];
  camVfov = 2 * Math.atan((18 / lens) * (H / W)) * 180 / Math.PI;
  setShotProjection();
  shotCam.updateMatrixWorld(true);

  const sid = sol.shot[i];
  const tgt = B2T(sol.world.chest[i]);
  const ld = B2T(LIGHT[sid]).normalize();
  key.target.position.copy(tgt); key.position.copy(tgt).addScaledVector(ld, 9);
  const cpos = new THREE.Vector3().setFromMatrixPosition(shotCam.matrixWorld);
  const back = tgt.clone().sub(cpos).setY(0).normalize();
  rim.target.position.copy(tgt); rim.position.copy(tgt).addScaledVector(back, 6).add(new THREE.Vector3(0, 3.2, 0));
  fill.target.position.copy(tgt); fill.position.copy(cpos).add(new THREE.Vector3(0, -0.6, 0));
  eyeLight.position.copy(B2T(sol.world.eye[i]));
  const t = sol.t[i];
  const sh = sid === 3 ? smooth((t - 6.75) / 0.8) * (1 - 0.35 * smooth((t - 7.6) / 0.4)) : 0;
  shaft.material.opacity = 0.16 * sh;
  shaft.visible = sh > 0.001;
  const cr = B2T(sol.world.crown[Math.min(NF - 1, 176)]);
  shaft.position.set(cr.x, cr.y + 1.55, cr.z);

  // witness helpers
  sol.shots.forEach((s, j) => {
    const cur = s.id === sid;
    witness.done[j].geometry.setDrawRange(0, cur ? i + 2 - s.f0 : 0);
    witness.paths[j].material.opacity = cur ? 0.55 : 0.3;
  });
  witness.trail.geometry.setDrawRange(0, i + 1);
  const rp = witness.ray.geometry.attributes.position;
  const c0 = B2T(sol.cam[i]), c1 = B2T(sol.fpt[i]);
  rp.setXYZ(0, c0.x, c0.y, c0.z); rp.setXYZ(1, c1.x, c1.y, c1.z); rp.needsUpdate = true;
  witness.ray.computeLineDistances();
  witness.proxy.matrix.copy(shotCam.matrix);
  witness.proxy.fov = camVfov; witness.proxy.far = Math.max(0.3, man.camtrack.focus[i]);
  witness.proxy.updateProjectionMatrix(); witness.proxy.updateMatrixWorld(true); witness.helper.update();
  ['eye', 'pod', 'claw_L'].forEach((k, j) => witness.dots[j].position.copy(B2T(sol.world[k][i])));
  S.shown = f;
}
const smooth = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

// ------------------------------------------------------------------ layout / sizing
let frameRect = { x: 0, y: 0, w: 1, h: 1 }, stageRect = { w: 1, h: 1 }, camVfov = 30;
// Camera view renders the whole viewport (like a DCC camera view with passepartout): the 21:9 film
// gate is the centred frameRect, and the projection is widened so the gate keeps the true lens FOV.
function setShotProjection() {
  const k = S.mode === 'camera' ? stageRect.h / frameRect.h : 1;
  const fov = 2 * Math.atan(Math.tan(camVfov * Math.PI / 360) * k) * 180 / Math.PI;
  const asp = S.mode === 'camera' ? stageRect.w / stageRect.h : W / H;
  if (Math.abs(shotCam.fov - fov) > 1e-5 || Math.abs(shotCam.aspect - asp) > 1e-5) {
    shotCam.fov = fov; shotCam.aspect = asp; shotCam.updateProjectionMatrix();
  }
}
function layout() {
  const vp = $('viewport').getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio, 1.5);
  let r;
  const m = S.present ? 0 : 0.035;           // breathing room so the dimmed overscan is visible
  if (S.mode === 'camera') {
    const ar = W / H, aw = vp.width * (1 - 2 * m), ah = vp.height * (1 - 2 * m);
    let w = aw, h = w / ar;
    if (h > ah) { h = ah; w = h * ar; }
    r = { x: (vp.width - w) / 2, y: (vp.height - h) / 2, w, h };
  } else r = { x: 0, y: 0, w: vp.width, h: vp.height };
  frameRect = r; stageRect = { w: vp.width, h: vp.height };
  const gl = $('gl'), hudc = $('hud');
  Object.assign(gl.style, { left: '0px', top: '0px', width: `${vp.width}px`, height: `${vp.height}px` });
  Object.assign(hudc.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  const pp = $('pp');
  pp.style.display = S.mode === 'camera' ? 'block' : 'none';
  Object.assign(pp.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  renderer.setPixelRatio(dpr);
  renderer.setSize(Math.round(vp.width), Math.round(vp.height), false);
  composer.setPixelRatio(dpr);
  composer.setSize(Math.round(vp.width), Math.round(vp.height));
  const hud = $('hud'); const hd = window.devicePixelRatio || 1;
  hud.width = Math.round(r.w * hd); hud.height = Math.round(r.h * hd);
  witCam.aspect = vp.width / vp.height; witCam.updateProjectionMatrix();
  setShotProjection();
  for (const id of ['graphcv', 'timeline', 'depthcv']) {
    const c = $(id), b = c.getBoundingClientRect();
    c.width = Math.round(b.width * hd); c.height = Math.round(b.height * hd);
  }
  placeSolverOverlay();
}

function placeSolverOverlay() {
  const el = $('right');
  if (!S.present) { el.style.left = el.style.top = el.style.transform = ''; return; }
  const s = frameRect.w / W;
  el.style.left = `${frameRect.x + 2000 * s}px`;
  el.style.top = `${frameRect.y + 372 * s}px`;
  el.style.transform = `scale(${s})`;
}

// ------------------------------------------------------------------ UI: outliner
function buildOutliner() {
  const rootN = { name: 'Scene Collection', kids: new Map(), items: [] };
  const all = [...objs.map(o => ({ o, coll: o.spec.coll, name: o.spec.name, type: o.kind })),
    ...man.cameras.map(c => ({ o: null, coll: c.coll, name: c.name, type: 'camera', cam: c }))];
  for (const it of all) {
    let node = rootN;
    for (const part of (it.coll || '').split('/').filter(Boolean)) {
      if (!node.kids.has(part)) node.kids.set(part, { name: part, kids: new Map(), items: [] });
      node = node.kids.get(part);
    }
    node.items.push(it);
  }
  const tree = $('tree');
  const count = n => n.items.length + [...n.kids.values()].reduce((a, k) => a + count(k), 0);
  const objsOf = n => [...n.items.filter(x => x.o).map(x => x.o), ...[...n.kids.values()].flatMap(objsOf)];
  const ICON = { mesh: '▲', curve: '∿', camera: '◧' };
  function render(node, depth, parent) {
    const row = document.createElement('div');
    row.className = 'row coll'; row.style.setProperty('--d', depth);
    row.innerHTML = `<span class="car">▾</span><span class="ic" style="color:var(--am)">▣</span><span class="nm">${node.name}</span><span class="muted">${count(node)}</span><span class="eye">◉</span>`;
    const kids = document.createElement('div'); kids.className = 'kids';
    if (depth >= 1 && node.items.length > 6) kids.classList.add('closed');
    row.querySelector('.car').textContent = kids.classList.contains('closed') ? '▸' : '▾';
    row.addEventListener('click', e => {
      if (e.target.classList.contains('eye')) {
        const os = objsOf(node); const vis = !os.every(o => !o.obj.visible);
        os.forEach(o => { o.obj.visible = !vis; }); e.target.classList.toggle('off', vis);
        tree.querySelectorAll('.row.obj').forEach(r => { const o = r._o; if (o) r.querySelector('.eye').classList.toggle('off', !o.obj.visible); });
        return;
      }
      kids.classList.toggle('closed');
      row.querySelector('.car').textContent = kids.classList.contains('closed') ? '▸' : '▾';
    });
    parent.append(row, kids);
    for (const k of [...node.kids.values()]) render(k, depth + 1, kids);
    for (const it of node.items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const r = document.createElement('div');
      r.className = 'row obj'; r.style.setProperty('--d', depth + 1); r._o = it.o;
      const anim = it.o ? (it.o.spec.anim || it.o.spec.manim) : it.cam?.anim;
      r.innerHTML = `<span class="car"></span><span class="ic" style="color:${it.type === 'camera' ? 'var(--cy)' : it.type === 'curve' ? 'var(--vi)' : 'var(--dim)'}">${ICON[it.type]}</span><span class="nm">${it.name}</span>${anim ? '<span class="anim" title="animated">◆</span>' : ''}<span class="eye">${it.o ? '◉' : ''}</span>`;
      r.addEventListener('click', e => {
        if (it.type === 'camera') { const sh = sol.shots.find(s => it.name.includes(`SH0${s.id}`)); if (sh) seek(sh.f0); return; }
        if (e.target.classList.contains('eye')) { it.o.obj.visible = !it.o.obj.visible; e.target.classList.toggle('off', !it.o.obj.visible); return; }
        select(it.o, r);
      });
      kids.append(r);
    }
  }
  render(rootN, 0, tree);
  $('obj-count').textContent = `${objs.length + man.cameras.length} objects`;
}

function select(o, row) {
  if (S.sel) { const m = S.sel.obj.material; m.emissive.copy(S.sel.baseEmissive); m.emissiveIntensity = S.sel.baseEI; }
  document.querySelectorAll('.tree .row.sel').forEach(r => r.classList.remove('sel'));
  if (S.sel === o) { S.sel = null; return; }
  S.sel = o; row?.classList.add('sel');
  const m = o.obj.material; m.emissive.set(0x5a3a08); m.emissiveIntensity = 1.0;
}

// ------------------------------------------------------------------ UI: solver panel
let eqTitles = '';
function updateSolver(i, L) {
  const blocks = sol.blocks[i];
  const key = blocks.map(b => b[0]).join('|');
  if (key !== eqTitles && window.katex) {
    eqTitles = key;
    $('eqs').innerHTML = blocks.map(([t], j) => `<div class="eq"><div class="eq-t">${String(j + 1).padStart(2, '0')}  ${t}</div><div class="eq-m" id="eqm${j}"></div><div class="eq-v" id="eqv${j}"></div></div>`).join('');
    blocks.forEach(([t], j) => katex.render(TEX[t] || t, $(`eqm${j}`), { throwOnError: false, displayMode: false }));
  }
  blocks.forEach(([, v], j) => { const e = $(`eqv${j}`); if (e && e.textContent !== v) e.textContent = v; });
  $('optics').innerHTML =
    `<span class="c">${L.name}</span>  ${fx(L.lens, 0)}mm  f/${fx(L.N, 1)}  FOV ${fx(L.hf, 1)}°\n` +
    `FOCUS  ${fx(L.focus, 3, 6)} m   HYPERFOCAL ${fx(L.hyper, 1, 5)} m\n` +
    `NEAR   ${fx(L.near, 3, 6)} m   FAR  ${fx(L.far, 3, 7)} m\n` +
    `DOF    ${fx((L.far - L.near) * 1000, 1, 6)} mm  CoC(eye) ${fx(L.coc, 1, 7)} µm`;
  const c = $('depthcv'), hd = window.devicePixelRatio || 1;
  const ctx = c.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
  G.dpr = hd;
  const g = new G(ctx, 1, 0, 0, false);
  depthBar(g, { sol, i, L }, 18, c.width / hd - 18, 36, 0.95);
}

function updateProps(i, L) {
  const rows = [['Camera', L.name], ['Focal length', `${fx(L.lens, 1)} mm`], ['Sensor', '36.0 × 15.4 mm'], ['Aperture', `f/${fx(L.N, 1)}`],
    ['Focus distance', `${fx(L.focus, 3)} m`], ['Near / far', `${fx(L.near, 3)} / ${fx(L.far, 3)} m`], ['Depth of field', `${fx((L.far - L.near) * 1000, 1)} mm`],
    ['Position', `${sg(L.posB[0], 2)} ${sg(L.posB[1], 2)} ${sg(L.posB[2], 2)}`], ['Pan / tilt', `${sg(L.pan, 1)}° / ${sg(L.tilt, 1)}°`], ['Format', '2520×1080 · 24 fps']];
  $('camprops').innerHTML = rows.map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`).join('');
  if (S.sel) {
    const o = S.sel, p = new THREE.Vector3().setFromMatrixPosition(o.obj.matrix);
    const r2 = [['Name', o.spec.name], ['Type', o.kind === 'curve' ? `NURBS curve · ${o.spec.npts} pts` : `Mesh · ${(o.spec.ni / 3) | 0} tris`],
      ['Collection', (o.spec.coll || '-').split('/').pop()], ['Animated', (o.spec.anim || o.spec.manim) ? 'yes · baked 192 f' : 'static'],
      ['Origin', `${sg(p.x, 2)} ${sg(p.y, 2)} ${sg(p.z, 2)}`]];
    $('selprops').innerHTML = r2.map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`).join('');
  }
}

// ------------------------------------------------------------------ UI: graph editor + timeline
function drawGraphPanel(i) {
  const c = $('graphcv'), hd = window.devicePixelRatio || 1, ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
  G.dpr = hd;
  const g = new G(ctx, 1, 0, 0, false);
  const w = c.width / hd, h = c.height / hd, gap = 10, gw = (w - 20 - 3 * gap) / 4;
  graphRects = [];
  for (let k = 0; k < 4; k++) {
    const x0 = 10 + k * (gw + gap);
    const r = drawGraph(g, sol, i, k, x0, 8, x0 + gw, h - 8, 255);
    graphRects.push(r);
  }
}
let graphRects = [];

function drawTimelinePanel(i) {
  const c = $('timeline'), hd = window.devicePixelRatio || 1, ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
  G.dpr = hd;
  const g = new G(ctx, 1, 0, 0, false);
  const w = c.width / hd, h = c.height / hd;
  const X = f => 6 + (f - 1) / (NF - 1) * (w - 12);
  g.rect(0, 0, w, h, [9, 13, 17], 255);
  for (const s of sol.shots) {
    const cur = s.id === sol.shot[i];
    g.rect(X(s.f0), 3, X(s.f1 + 1) - 1, 15, SHOT_COL[s.id], cur ? 110 : 45, SHOT_COL[s.id], cur ? 220 : 90);
    g.text(X(s.f0) + 6, 9.5, `SH0${s.id} ${s.name} · ${s.lens}mm`, 'lbl', 11.5, WH, cur ? 245 : 150, 'lm');
  }
  for (let f = 1; f <= NF; f++) {
    const big = (f - 1) % 24 === 0, mid = (f - 1) % 6 === 0;
    if (!mid && !big) continue;
    g.line([[X(f), h - (big ? 14 : 8)], [X(f), h]], DM, big ? 200 : 110, 1);
    if (big) g.text(X(f) + 3, h - 6, `${f}`, 'mono', 9.5, DM, 200, 'ls');
  }
  let lastX = -1e9, lane = 0;
  for (const [f, name, cam] of man.markers) {
    if (cam) continue;
    const x = X(f);
    lane = x - lastX < 70 ? (lane + 1) % 2 : 0; lastX = x;
    const past = f <= i + 1;
    g.poly([[x - 4, 18], [x + 4, 18], [x, 24]], past ? AM : DM, 230);
    g.text(x + 5, 21 + lane * 10, name.split(' ')[0], 'mono', 9.5, past ? AM : DM, 220, 'lm');
  }
  const x = X(i + 1);
  g.rect(x - 1, 0, x + 1, h, CY, 255);
  g.poly([[x - 6, 0], [x + 6, 0], [x, 7]], CY, 255);
}

function frameFromTimelineX(px) {
  const c = $('timeline'), b = c.getBoundingClientRect();
  return Math.round((px - b.left - 6) / (b.width - 12) * (NF - 1)) + 1;
}
function frameFromGraphX(px) {
  const c = $('graphcv'), b = c.getBoundingClientRect(), x = px - b.left;
  const r = graphRects.find(r => x >= r.px0 - 8 && x <= r.px1 + 8) || graphRects[0];
  return Math.round(Math.max(0, Math.min(1, (x - r.px0) / (r.px1 - r.px0))) * (NF - 1)) + 1;
}

// ------------------------------------------------------------------ actions
function seek(f) { S.frame = Math.max(1, Math.min(NF, f)); S.acc = 0; }
function setMode(m) {
  S.mode = m;
  $('btn-cam').classList.toggle('on', m === 'camera'); $('btn-wit').classList.toggle('on', m === 'witness');
  controls.enabled = m === 'witness'; witness.group.visible = m === 'witness';
  $('hud').style.pointerEvents = 'none';
  layout();
}
function togglePlay(force) {
  S.playing = force ?? !S.playing;
  if (S.playing && S.frame >= NF && !S.loop) S.frame = 1;
  $('btn-play').textContent = S.playing ? '❚❚' : '▶';
  $('pill-live').textContent = S.playing ? '● LIVE · PLAYING' : '● IDLE';
  $('pill-live').classList.toggle('on', S.playing);
  $('solver-state').textContent = S.playing ? 'SOLVING' : 'IDLE';
  S.last = performance.now();
}
function present(on) {
  on = on ?? !S.present;
  if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  if (!on && document.fullscreenElement) document.exitFullscreen?.();
  S.present = on;
  document.body.classList.toggle('present', on);
  if (on && S.mode !== 'camera') setMode('camera');
  setTimeout(layout, 60); setTimeout(layout, 400);
}
function toggle(name) {
  S[name] = !S[name];
  const btn = $(`t-${name}`); if (btn) btn.classList.toggle('on', S[name]);
  if (name === 'wire') wires.forEach(w => { w.visible = S.wire; });
  if (name === 'mist') scene.fog.density = S.mist ? 0.085 : 0;
  if (name === 'hud') document.body.classList.toggle('nohud', !S.hud);
}
const ACT = {
  'mode-camera': () => setMode('camera'), 'mode-witness': () => setMode('witness'), present: () => present(),
  'toggle-hud': () => toggle('hud'), 'toggle-wire': () => toggle('wire'), 'toggle-dof': () => toggle('dof'), 'toggle-mist': () => toggle('mist'),
  'toggle-loop': () => toggle('loop'), play: () => togglePlay(), restart: () => { seek(1); togglePlay(true); },
  'step-back': () => { togglePlay(false); seek(S.frame - 1); }, 'step-fwd': () => { togglePlay(false); seek(S.frame + 1); },
  'shot-1': () => seek(sol.shots[0].f0), 'shot-2': () => seek(sol.shots[1].f0), 'shot-3': () => seek(sol.shots[2].f0),
  'speed-1': () => setSpeed(1), 'speed-0.5': () => setSpeed(0.5), 'speed-0.25': () => setSpeed(0.25),
  help: () => $('help').classList.toggle('hidden'),
};
function setSpeed(v) { S.speed = v; $('speed').value = String(v); }

function bindUI() {
  document.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); ACT[el.dataset.act]?.(); }));
  $('speed').addEventListener('change', e => setSpeed(parseFloat(e.target.value)));
  $('fstop').addEventListener('input', e => { S.fstop = parseFloat(e.target.value); $('fstop-v').textContent = `f/${S.fstop.toFixed(1)}`; });
  const scrub = (el, fn) => {
    let down = false;
    el.addEventListener('pointerdown', e => { down = true; el.setPointerCapture(e.pointerId); togglePlay(false); seek(fn(e.clientX)); });
    el.addEventListener('pointermove', e => { if (down) seek(fn(e.clientX)); });
    el.addEventListener('pointerup', () => { down = false; });
  };
  scrub($('timeline'), frameFromTimelineX);
  scrub($('graphcv'), frameFromGraphX);
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.present) present(false); else layout(); });
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const k = e.key;
    const map = { ' ': 'play', Home: 'restart', ArrowLeft: 'step-back', ArrowRight: 'step-fwd', '1': 'shot-1', '2': 'shot-2', '3': 'shot-3',
      c: 'mode-camera', v: 'mode-witness', p: 'present', h: 'toggle-hud', w: 'toggle-wire', d: 'toggle-dof', m: 'toggle-mist', l: 'toggle-loop', '?': 'help' };
    const a = map[k] ?? map[k.toLowerCase()];
    if (a) { e.preventDefault(); ACT[a](); }
    if (k === 'Escape' && !$('help').classList.contains('hidden')) ACT.help();
  });
}

// ------------------------------------------------------------------ loop
const _v = new THREE.Vector3();
function projCam(b) {
  const v = B2T(b);
  _v.copy(v).applyMatrix4(shotCam.matrixWorldInverse);
  if (_v.z > -0.05) return null;
  const d = -_v.z;
  v.project(shotCam);                       // NDC of the full stage → film-gate design space
  const sx = (v.x + 1) / 2 * stageRect.w, sy = (1 - v.y) / 2 * stageRect.h;
  return [(sx - frameRect.x) / frameRect.w * W, (sy - frameRect.y) / frameRect.h * H, d];
}
function projFree(b) {
  const v = B2T(b);
  _v.copy(v).applyMatrix4(witCam.matrixWorldInverse);
  if (_v.z > -0.05) return null;
  v.project(witCam);
  return [(v.x + 1) / 2 * frameRect.w, (1 - v.y) / 2 * frameRect.h];
}

let gpuName = '';
function tick(now) {
  const t0 = performance.now();
  const dt = Math.min(0.25, (now - S.last) / 1000); S.last = now;
  if (S.playing) {
    S.acc += dt * S.speed;
    const step = 1 / sol.fps;
    while (S.acc >= step) {
      S.acc -= step; S.frame++;
      if (S.frame > NF) { if (S.loop) S.frame = 1; else { S.frame = NF; togglePlay(false); } }
      S.ft.push(now); if (S.ft.length > 25) S.ft.shift();
    }
  }
  if (S.frame !== S.shown) applyFrame(S.frame);
  const i = S.frame - 1, L = live(i);

  // render
  if (S.mode === 'camera') {
    if (S.dof) {
      bokeh.uniforms.focus.value = L.focus;
      bokeh.uniforms.aperture.value = 0.00105 * L.lens / L.N;
      bokeh.uniforms.maxblur.value = 0.016;
      bokeh.uniforms.nearClip.value = shotCam.near; bokeh.uniforms.farClip.value = shotCam.far;
      renderPass.camera = shotCam; bokeh.camera = shotCam;
      composer.render();
    } else renderer.render(scene, shotCam);
  } else {
    controls.update();
    renderer.render(scene, witCam);
  }

  // HUD
  const hud = $('hud'), hd = window.devicePixelRatio || 1, ctx = hud.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, hud.width, hud.height);
  G.dpr = hd;
  const st = { sol, i, L, proj: projCam, projFree, full: frameRect.w >= 1500 };
  if (S.hud) {
    if (S.mode === 'camera') drawCameraHUD(ctx, frameRect.w, frameRect.h, st);
    else drawWitnessHUD(ctx, frameRect.w, frameRect.h, st);
  }
  if (S.present) placeSolverOverlay();
  updateSolver(i, L);
  if (!S.present) {
    drawGraphPanel(i);
    drawTimelinePanel(i);
    updateProps(i, L);
    $('tc').textContent = tc(sol.t[i]);
    $('fr').textContent = `F ${String(S.frame).padStart(4, '0')} / ${NF}  ·  SH0${sol.shot[i]}`;
    const fps = S.ft.length > 2 && now - S.ft.at(-1) < 300 ? (S.ft.length - 1) / ((S.ft.at(-1) - S.ft[0]) / 1000) : 0;
    $('pill-fps').textContent = fps ? `${fps.toFixed(1)} fps · ${S.ms.toFixed(1)} ms` : `${S.ms.toFixed(1)} ms/frame`;
    const info = renderer.info.render;
    $('st-left').textContent = S.playing ? `Playing · ${S.speed}× · ${S.loop ? 'loop' : 'once'}` : 'Paused · drag timeline or graphs to scrub';
    $('st-mid').textContent = gpuName;
    $('st-right').textContent = `${man.tris.toLocaleString()} tris · ${objs.length} objects · ${info.calls} draw calls · ${S.mode.toUpperCase()} VIEW`;
  }
  S.ms = S.ms * 0.9 + (performance.now() - t0) * 0.1;
  if (S.snapReq) {             // composite every canvas at its on-page position (used for QA captures)
    const d = window.devicePixelRatio || 1, out = document.createElement('canvas');
    out.width = innerWidth * d; out.height = innerHeight * d;
    const c = out.getContext('2d'); c.fillStyle = '#07090c'; c.fillRect(0, 0, out.width, out.height);
    for (const cv of document.querySelectorAll('canvas')) {
      const r = cv.getBoundingClientRect(); if (!r.width || getComputedStyle(cv).display === 'none') continue;
      c.drawImage(cv, r.left * d, r.top * d, r.width * d, r.height * d);
    }
    S.snapReq(out.toDataURL('image/png')); S.snapReq = null;
  }
  requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ boot
(async () => {
  try {
    await load();
    loadMsg('Building scene graph…', 70);
    await new Promise(r => setTimeout(r, 30));
    buildScene();
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    gpuName = `WebGL2 · ${dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL).replace(/ANGLE \(|\)$/g, '').split(',').slice(0, 2).join(',') : 'GPU'}`;
    loadMsg('Compiling shaders…', 85);
    buildOutliner();
    bindUI();
    layout();
    applyFrame(1);
    renderer.compile(scene, shotCam);
    loadMsg('Ready', 100);
    setTimeout(() => $('loader').classList.add('done'), 250);
    requestAnimationFrame(t => { S.last = t; tick(t); });
    window.__wildwine = { S, seek, setMode, present, togglePlay, get witCam() { return witCam; }, get controls() { return controls; }, objs, snap: () => new Promise(r => { S.snapReq = r; }) };
  } catch (err) {
    console.error(err);
    loadMsg(`Failed to start: ${err.message}`, 100);
  }
})();
