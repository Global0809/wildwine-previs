// WILDWINE · SEQ_01 — real-time previs / camera-solve viewer
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildAmbient } from './ambient.js';
import { Tube } from './nurbs.js';
import { G, W, H, CY, AM, VI, WH, DM, RD, PU, SHOT_COL, fx, sg, tc, drawCameraHUD, drawWitnessHUD, drawGraph, depthBar, graphCount, drawScopes } from './hud.js';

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
  frame: 1, pos: 1, clock: 0, loops: 0, fi: null, scrubbing: false, shown: -1, playing: false, speed: 1, loop: true, mode: 'camera', hud: true, wire: false, dof: true,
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
  sol.lam3 = sol.lam.map(v => v / 3);
  sol.breathS = sol.breath.map(v => 0.95 + v * 3);
}
const F32 = (off, n) => new Float32Array(bin, off, n);
const U32 = (off, n) => new Uint32Array(bin, off, n);
const setM34 = (M, a, o = 0) => M.set(a[o], a[o + 3], a[o + 6], a[o + 9], a[o + 1], a[o + 4], a[o + 7], a[o + 10], a[o + 2], a[o + 5], a[o + 8], a[o + 11], 0, 0, 0, 1);

// ------------------------------------------------------------------ three
let renderer, scene, root, shotCam, witCam, controls, composer, renderPass, bokeh, bloom, ambient;
const objs = [], tubes = [], wires = [], fxObjs = [];
let key, rim, fill, hemi, eyeLight, shaft, witness = {};

function buildScene() {
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;              // count every pass of the composer, not just the last one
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

  // ambient set dressing (spores, fireflies, grass, vines, fungi, god rays, leaves, mist, forest ring)
  ambient = buildAmbient({ root, sol, B2T, trunk: objs.filter(o => /^TREE_(trunk|buttress)/.test(o.spec.name)).map(o => o.obj) });
  for (const e of ambient.fx) fxObjs.push({ spec: { name: e.name, coll: 'FX_AMBIENT', anim: true, count: e.count, fxkind: e.kind }, obj: e.obj, kind: 'fx' });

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
  // per-frame ticks along every camera path
  {
    const pg = new THREE.BufferGeometry().setFromPoints(sol.cam.map(B2T));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(sol.cam.flatMap((_, k) => SHOT_COL[sol.shot[k]].map(v => v / 255)), 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 }));
    pts.renderOrder = 6; wg.add(pts);
  }
  // focus plane + near/far depth-of-field planes, carried by the active shot camera
  {
    const fg = new THREE.Group(); fg.matrixAutoUpdate = false;
    const quad = new THREE.PlaneGeometry(1, 1), edge = new THREE.EdgesGeometry(quad);
    const mk = (col, op, fillOp) => {
      const g = new THREE.Group();
      if (fillOp) g.add(new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: fillOp, side: THREE.DoubleSide, depthWrite: false })));
      g.add(new THREE.LineSegments(edge, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false })));
      fg.add(g); return g;
    };
    witness.fplane = mk(0x70e8f2, 0.95, 0.10); witness.nplane = mk(0xffb648, 0.6, 0); witness.farplane = mk(0xffb648, 0.6, 0);
    wg.add(fg); witness.fgroup = fg;
  }
  witness.group = wg;

  // post (lens DOF)
  composer = new EffectComposer(renderer);
  renderPass = new RenderPass(scene, shotCam);
  bokeh = new BokehPass(scene, shotCam, { focus: 1.0, aperture: 0.04, maxblur: 0.014 });
  composer.addPass(renderPass);
  composer.addPass(bokeh);
  bloom = new UnrealBloomPass(new THREE.Vector2(512, 256), 0.42, 0.5, 0.92);   // fireflies, fungi, eye glow
  composer.addPass(bloom);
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

function live(fi) {
  const { i, io, ic, u } = fi;
  const lens = man.camtrack.lens[i], N = S.fstop;
  const s = Math.max(0.01, lerp(man.camtrack.focus[i], man.camtrack.focus[ic], u));
  const c = 0.030e-3, f = lens / 1000;
  const Hh = f * f / (N * c) + f;
  const near = s * (Hh - f) / (Hh + s - 2 * f), far = s < Hh ? s * (Hh - f) / (Hh - s) : 999;
  const a = F32(man.camtrack.m + i * 64, 16), b = F32(man.camtrack.m + ic * 64, 16);
  const M = Array.from(a, (v, k) => v + (b[k] - v) * u);
  const posB = [M[3], M[7], M[11]];
  const fl = Math.hypot(M[2], M[6], M[10]) || 1, fwdB = [-M[2] / fl, -M[6] / fl, -M[10] / fl];
  const e = lerp3(sol.world.eye[i], sol.world.eye[io], u);
  const se = Math.hypot(e[0] - posB[0], e[1] - posB[1], e[2] - posB[2]);
  const coc = Math.abs(se - s) / se * f * f / (N * Math.max(s - f, 1e-4)) * 1e6;
  return {
    lens, focus: s, N, near, far: Math.min(far, 999), hyper: Hh, coc, posB, fwdB, M, name: man.camtrack.names[i],
    pan: Math.atan2(-fwdB[0], fwdB[1]) * 57.2958, tilt: Math.asin(Math.max(-1, Math.min(1, fwdB[2]))) * 57.2958,
    hf: 2 * Math.atan(18 / lens) * 57.2958, vf: 2 * Math.atan(18 / lens * H / W) * 57.2958,
  };
}

function updateFocusPlanes(focus) {
  if (!witness.fgroup) return;
  witness.fgroup.matrix.copy(shotCam.matrix); witness.fgroup.matrixWorldNeedsUpdate = true;
  const f = man.camtrack.lens[S.fi.i] / 1000, Hh = f * f / (S.fstop * 0.03e-3) + f;
  const near = focus * (Hh - f) / (Hh + focus - 2 * f), far = focus < Hh ? focus * (Hh - f) / (Hh - focus) : 40;
  const tv = Math.tan(camVfov * Math.PI / 360);
  for (const [g, d] of [[witness.fplane, focus], [witness.nplane, near], [witness.farplane, Math.min(far, 40)]]) {
    const hh = d * tv; g.position.set(0, 0, -d); g.scale.set(2 * hh * W / H, 2 * hh, 1);
  }
}

const LIGHT = { 1: [-0.35, 0.55, 0.76], 2: [0.55, 0.45, 0.70], 3: [0.45, -0.35, 0.82] };
// Continuous playback: S.pos is a float frame position (1 … NF+1). Every tick the pose is blended
// between the two baked frames around it, so motion is smooth at any display refresh rate.
// Camera data never blends across a hard cut, and nothing blends across the loop wrap.
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _sc = new THREE.Vector3();
const _Ma = new THREE.Matrix4(), _Mb = new THREE.Matrix4(), _m12 = new Float32Array(12);
function frameIdx(pos) {
  const f = Math.min(NF, Math.max(1, Math.floor(pos)));
  const i = f - 1, u = Math.min(1, Math.max(0, pos - f));
  const io = f < NF ? i + 1 : i;                                   // objects: continuous across cuts
  const ic = f < NF && sol.shot[i + 1] === sol.shot[i] ? i + 1 : i; // camera: never across a cut
  return { f, i, io, ic, u };
}
const lerp = (a, b, u) => a + (b - a) * u;
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
function applyPose(pos) {
  const { f, i, io, ic, u } = frameIdx(pos);
  S.fi = { f, i, io, ic, u };
  for (const o of objs) {
    const anim = o.kind === 'mesh' ? o.spec.anim : o.spec.manim;
    if (!anim) continue;
    const a = i * 12, b = io * 12, m = o.mats;
    for (let k = 0; k < 12; k++) _m12[k] = m[a + k] + (m[b + k] - m[a + k]) * u;
    setM34(o.obj.matrix, _m12, 0); o.obj.matrixWorldNeedsUpdate = true;
  }
  for (const o of tubes) {
    if (!(o.spec.anim || o.bfe)) continue;
    const n4 = o.spec.npts * 4;
    let P;
    if (o.spec.anim) {
      P = o.tmp || (o.tmp = new Float32Array(n4));
      const a = i * n4, b = io * n4;
      for (let k = 0; k < n4; k++) P[k] = o.pts[a + k] + (o.pts[b + k] - o.pts[a + k]) * u;
    } else P = o.pts.subarray(0, n4);
    o.tube.update(P, o.bfe ? lerp(o.bfe[i], o.bfe[io], u) : o.spec.bfe0);
  }
  camMatrix(i, _Ma); camMatrix(ic, _Mb);
  _Ma.decompose(_pa, _qa, _sc); _Mb.decompose(_pb, _qb, _sc);
  shotCam.matrix.compose(_pa.lerp(_pb, u), _qa.slerp(_qb, u), _sc.set(1, 1, 1));
  shotCam.matrixWorldNeedsUpdate = true;
  const lens = man.camtrack.lens[i];
  camVfov = 2 * Math.atan((18 / lens) * (H / W)) * 180 / Math.PI;
  setShotProjection();
  shotCam.updateMatrixWorld(true);

  const sid = sol.shot[i];
  const tgt = B2T(lerp3(sol.world.chest[i], sol.world.chest[io], u));
  const ld = B2T(LIGHT[sid]).normalize();
  key.target.position.copy(tgt); key.position.copy(tgt).addScaledVector(ld, 9);
  const cpos = new THREE.Vector3().setFromMatrixPosition(shotCam.matrixWorld);
  const back = tgt.clone().sub(cpos).setY(0).normalize();
  rim.target.position.copy(tgt); rim.position.copy(tgt).addScaledVector(back, 6).add(new THREE.Vector3(0, 3.2, 0));
  fill.target.position.copy(tgt); fill.position.copy(cpos).add(new THREE.Vector3(0, -0.6, 0));
  eyeLight.position.copy(B2T(lerp3(sol.world.eye[i], sol.world.eye[io], u)));
  const t = (pos - 1) / sol.fps;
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
  const c0 = _pa, c1 = B2T(lerp3(sol.fpt[i], sol.fpt[ic], u));
  rp.setXYZ(0, c0.x, c0.y, c0.z); rp.setXYZ(1, c1.x, c1.y, c1.z); rp.needsUpdate = true;
  witness.ray.computeLineDistances();
  const focus = lerp(man.camtrack.focus[i], man.camtrack.focus[ic], u);
  witness.proxy.matrix.copy(shotCam.matrix);
  witness.proxy.fov = camVfov; witness.proxy.far = Math.max(0.3, focus);
  witness.proxy.updateProjectionMatrix(); witness.proxy.updateMatrixWorld(true); witness.helper.update();
  ['eye', 'pod', 'claw_L'].forEach((k, j) => witness.dots[j].position.copy(B2T(lerp3(sol.world[k][i], sol.world[k][io], u))));
  updateFocusPlanes(focus);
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
  for (const id of ['graphcv', 'timeline', 'depthcv', 'scopecv']) {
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
    ...fxObjs.map(o => ({ o, coll: o.spec.coll, name: `${o.spec.name} · ${o.spec.count.toLocaleString()}`, type: 'fx' })),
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
  const ICON = { mesh: '▲', curve: '∿', camera: '◧', fx: '✦' };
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
      r.innerHTML = `<span class="car"></span><span class="ic" style="color:${it.type === 'camera' ? 'var(--cy)' : it.type === 'curve' ? 'var(--vi)' : it.type === 'fx' ? 'var(--am)' : 'var(--dim)'}">${ICON[it.type]}</span><span class="nm">${it.name}</span>${anim ? '<span class="anim" title="animated">◆</span>' : ''}<span class="eye">${it.o ? '◉' : ''}</span>`;
      r.addEventListener('click', e => {
        if (it.type === 'camera') { const sh = sol.shots.find(s => it.name.includes(`SH0${s.id}`)); if (sh) seek(sh.f0); return; }
        if (e.target.classList.contains('eye')) { it.o.obj.visible = !it.o.obj.visible; e.target.classList.toggle('off', !it.o.obj.visible); return; }
        if (it.type !== 'fx') select(it.o, r);
      });
      kids.append(r);
    }
  }
  render(rootN, 0, tree);
  $('obj-count').textContent = `${objs.length + fxObjs.length + man.cameras.length} OBJECTS`;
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
const TEXC = {};
const texHTML = t => TEXC[t] ?? (TEXC[t] = window.katex ? katex.renderToString(TEX[t] || t, { throwOnError: false }) : t);
function updateSolver(i, L) {
  const blocks = sol.blocks[i];
  const key = blocks.map(b => b[0]).join('|');
  if (key !== eqTitles && window.katex) {
    eqTitles = key;
    $('eqs').innerHTML = blocks.map(([t], j) => `<div class="eq"><div class="eq-t">${String(j + 1).padStart(2, '0')}  ${t}</div><div class="eq-m" id="eqm${j}"></div><div class="eq-v" id="eqv${j}"></div></div>`).join('');
    blocks.forEach(([t], j) => { $(`eqm${j}`).innerHTML = texHTML(t); });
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
function drawGraphPanel(i, tNow) {
  const c = $('graphcv'), hd = window.devicePixelRatio || 1, ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
  G.dpr = hd;
  const g = new G(ctx, 1, 0, 0, false);
  const w = c.width / hd, h = c.height / hd, n = graphCount(w), gap = 10, gw = (w - 20 - (n - 1) * gap) / n;
  graphRects = [];
  for (let k = 0; k < n; k++) {
    const x0 = 10 + k * (gw + gap);
    graphRects.push(drawGraph(g, sol, i, k, x0, 8, x0 + gw, h - 8, 255, tNow));
  }
}
let graphRects = [];

function drawTimelinePanel(i, pos) {
  // mission-style rail: shot segments, event nodes, cut ticks, frame ruler, playhead
  const c = $('timeline'), hd = window.devicePixelRatio || 1, ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
  G.dpr = hd;
  const g = new G(ctx, 1, 0, 0, false);
  const w = c.width / hd, h = c.height / hd;
  const X = f => 8 + (f - 1) / NF * (w - 16);
  const by = 21, sid = sol.shot[i];
  for (const s of sol.shots) {
    const cur = s.id === sid;
    g.line([[X(s.f0) + 2, by], [X(s.f1 + 1) - 2, by]], cur ? SHOT_COL[s.id] : WH, cur ? 230 : 55, cur ? 2 : 1.2);
    g.text(X(s.f0) + 2, 7, `SH0${s.id}  ${s.name}  ·  ${s.lens}MM`, 'lbl', 11, cur ? WH : DM, cur ? 245 : 150, 'lm');
  }
  g.line([[X(1), by], [X(pos), by]], WH, 255, 2.4);
  for (const s of sol.shots.slice(1)) g.line([[X(s.f0), by - 7], [X(s.f0), by + 7]], AM, 230, 1.4);
  let lastX = -1e9, lane = 0;
  for (const [f, name, cam] of man.markers) {
    if (cam) continue;
    const x = X(f), past = f <= pos;
    g.circle(x, by, 3.8, WH, past ? 255 : 120, past ? WH : [0, 0, 0], 255, 1.2);
    lane = x - lastX < 64 ? (lane + 1) % 2 : 0; lastX = x;
    g.text(x, by + 9 + lane * 9, name.split(' ')[0], 'mono', 8.5, past ? WH : DM, past ? 220 : 140, 'ma');
  }
  for (let f = 1; f <= NF + 1; f += 6) {
    const big = (f - 1) % 24 === 0;
    g.line([[X(f), h - (big ? 9 : 5)], [X(f), h]], WH, big ? 120 : 50, 1);
    if (big && f <= NF) g.text(X(f) + 3, h - 2, `${f}`, 'mono', 8.5, DM, 190, 'ls');
  }
  const x = X(pos);
  g.circle(x, by, 7.5, WH, 255, null, 255, 1.4);
  g.circle(x, by, 2.4, null, 255, WH);
  g.line([[x, by + 8], [x, h]], WH, 140, 1);
}

function frameFromTimelineX(px) {
  const c = $('timeline'), b = c.getBoundingClientRect();
  return Math.round((px - b.left - 8) / (b.width - 16) * NF) + 1;
}
function frameFromGraphX(px) {
  const c = $('graphcv'), b = c.getBoundingClientRect(), x = px - b.left;
  const r = graphRects.find(r => x >= r.px0 - 8 && x <= r.px1 + 8) || graphRects[0];
  return Math.round(Math.max(0, Math.min(1, (x - r.px0) / (r.px1 - r.px0))) * (NF - 1)) + 1;
}

// ------------------------------------------------------------------ actions
function seek(f) { S.pos = Math.max(1, Math.min(NF, f)); }
function setMode(m) {
  S.mode = m; S.modeChanged = true;
  $('btn-cam').classList.toggle('on', m === 'camera'); $('btn-wit').classList.toggle('on', m === 'witness');
  controls.enabled = m === 'witness'; witness.group.visible = m === 'witness';
  $('hud').style.pointerEvents = 'none';
  layout();
}
function togglePlay(force) {
  S.playing = force ?? !S.playing;
  if (S.playing && S.pos >= NF && !S.loop) S.pos = 1;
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
    // scrubbing holds the playhead; playback resumes on release so it never stops for good
    el.addEventListener('pointerdown', e => { down = true; S.scrubbing = true; el.setPointerCapture(e.pointerId); seek(fn(e.clientX)); });
    el.addEventListener('pointermove', e => { if (down) seek(fn(e.clientX)); });
    const up = () => { down = false; S.scrubbing = false; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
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

// ------------------------------------------------------------------ feature tracks (matchmove point cloud)
const TR = [];
function buildTracks() {
  let sd = 4242; const rr = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
  const rig = objs.filter(o => o.kind === 'mesh' && (o.spec.coll || '').startsWith('WILDWINE_RIG'));
  const total = rig.reduce((a, o) => a + Math.sqrt(o.spec.nv), 0);
  let id = 1;
  for (const o of rig) {
    const g = o.obj.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, Nn = g.attributes.normal;
    const n = Math.max(1, Math.round(160 * Math.sqrt(o.spec.nv) / total));
    for (let k = 0; k < n; k++) {
      const vi = (rr() * P.count) | 0;
      TR.push({ o, v: new THREE.Vector3().fromBufferAttribute(P, vi), n: new THREE.Vector3().fromBufferAttribute(Nn, vi), id: id++, q: rr(), hist: [] });
    }
  }
}
const _tp = new THREE.Vector3(), _tn = new THREE.Vector3();
function trackFrame(proj, camB, stepped, reset) {
  const pts = []; let n = 0, solved = 0, err = 0;
  for (const t of TR) {
    if (reset) t.hist.length = 0;
    if (!t.o.obj.visible) continue;
    _tp.copy(t.v).applyMatrix4(t.o.obj.matrix);
    _tn.copy(t.n).transformDirection(t.o.obj.matrix);
    const face = _tn.x * (camB[0] - _tp.x) + _tn.y * (camB[1] - _tp.y) + _tn.z * (camB[2] - _tp.z) > 0;
    const p = proj([_tp.x, _tp.y, _tp.z]);
    if (!p) { t.hist.length = 0; continue; }
    if (stepped) { t.hist.push([p[0], p[1]]); if (t.hist.length > 10) t.hist.shift(); }
    const e = 0.11 + 0.55 * t.q * t.q + 0.04 * Math.sin(S.clock * 3 + t.id);
    pts.push({ x: p[0], y: p[1], id: t.id, q: t.q, face, hist: t.hist, e });
    if (face) { n++; if (t.q > 0.06) { solved++; err += e; } }
  }
  return { pts, n, solved, err: solved ? err / solved : 0 };
}

// world axes as seen from a camera → 2D gizmo
function gizmoAxes(cam) {
  const inv = new THREE.Matrix4().copy(cam.matrixWorld).invert();
  return [[[1, 0, 0], 'X', RD], [[0, 1, 0], 'Y', [120, 240, 140]], [[0, 0, 1], 'Z', [110, 160, 255]]].map(([b, lab, col]) => {
    const v = B2T(b).transformDirection(inv);
    return [v.x, -v.y, v.z, lab, col];
  });
}

// ------------------------------------------------------------------ scopes (sampled from the rendered frame)
const SC = { c: null, x: null, wave: new Float32Array(160 * 64), vec: new Float32Array(72 * 72), waveMax: 1, vecMax: 1, stats: null, n: 0 };
function sampleScopes() {
  if (!SC.c) { SC.c = document.createElement('canvas'); SC.c.width = 160; SC.c.height = 68; SC.x = SC.c.getContext('2d'); }
  const gl = $('gl'), pr = renderer.getPixelRatio();
  const r = S.mode === 'camera' ? [frameRect.x * pr, frameRect.y * pr, frameRect.w * pr, frameRect.h * pr] : [0, 0, gl.width, gl.height];
  SC.x.drawImage(gl, r[0], r[1], r[2], r[3], 0, 0, 160, 68);
  const d = SC.x.getImageData(0, 0, 160, 68).data;
  const wv = SC.wave, vc = SC.vec; wv.fill(0); vc.fill(0);
  let sum = 0, sum2 = 0, clip = 0, sat = 0, hx = 0, hy = 0;
  for (let y = 0; y < 68; y++) for (let x = 0; x < 160; x++) {
    const o = (y * 160 + x) * 4, R = d[o] / 255, Gc = d[o + 1] / 255, B = d[o + 2] / 255;
    const Y = 0.2126 * R + 0.7152 * Gc + 0.0722 * B, cb = (B - Y) / 1.8556, cr = (R - Y) / 1.5748;
    wv[x * 64 + Math.min(63, (Y * 63) | 0)]++;
    const vx = Math.round(36 + cb * 2 * 72 * 0.5), vy = Math.round(36 - cr * 2 * 72 * 0.5);
    if (vx >= 0 && vx < 72 && vy >= 0 && vy < 72) vc[vy * 72 + vx]++;
    sum += Y; sum2 += Y * Y; if (Y > 0.98) clip++; sat += Math.hypot(cb, cr); hx += cb; hy += cr;
  }
  const n = 160 * 68, mean = sum / n;
  SC.waveMax = Math.max(...wv); SC.vecMax = Math.max(...vc);
  SC.stats = { mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), clip: clip / n * 100, sat: sat / n, hue: (Math.atan2(hy, hx) * 57.2958 + 360) % 360 };
}

// ------------------------------------------------------------------ camera matrix + solver log panels
const f4 = v => (v >= 0 ? '+' : '-') + Math.abs(v).toFixed(4);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _M4 = new THREE.Matrix4();
function updateMatrixPanel(L) {
  const m = L.M;
  _M4.set(...m); _q.setFromRotationMatrix(_M4); _e.setFromRotationMatrix(_M4, 'XYZ');
  const det = _M4.determinant(), fpx = L.lens / 36 * W;
  const row = (r, l, rr) => `${l} ${f4(m[r * 4])}  ${f4(m[r * 4 + 1])}  ${f4(m[r * 4 + 2])}   <b>${f4(m[r * 4 + 3])}</b> ${rr}`;
  $('matrix').innerHTML =
    `<span class="mh">M<sub>world</sub> · ${L.name}</span><span class="mr">det ${f4(det)}</span>\n` +
    `${row(0, '┌', '┐')}\n${row(1, '│', '│')}\n${row(2, '│', '│')}\n${row(3, '└', '┘')}\n` +
    `<span class="mk">q</span>  w${f4(_q.w)} x${f4(_q.x)} y${f4(_q.y)} z${f4(_q.z)}\n` +
    `<span class="mk">E</span>  XYZ ${sg(_e.x * 57.2958, 2)}° ${sg(_e.y * 57.2958, 2)}° ${sg(_e.z * 57.2958, 2)}°\n` +
    `<span class="mk">K</span>  fx ${fpx.toFixed(1)}  fy ${fpx.toFixed(1)}  cx 1260.0  cy 540.0`;
}

const LOG = [];
function logLine(tag, msg, cls = '') {
  const el = $('log'); if (!el) return;
  const d = new Date(), ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`;
  const line = document.createElement('div');
  line.className = `ll ${cls}`;
  line.innerHTML = `<span class="ts">${ts}</span><span class="tg">${tag}</span>${msg}`;
  el.appendChild(line);
  while (el.childNodes.length > 80) el.removeChild(el.firstChild);
  el.scrollTop = el.scrollHeight;
}
let baIter = 0;
function genLog(L, i, T) {
  const r = Math.random(), sid = sol.shot[i];
  if (r < 0.26) { baIter++; const c0 = 2.4e-4 + Math.random() * 1.5e-4; logLine('BA', `iter ${String(baIter % 10000).padStart(4, '0')}  cost ${c0.toExponential(2)} → ${(c0 * (0.86 + Math.random() * 0.1)).toExponential(2)}  λ=1e-${3 + (baIter % 3)}`); }
  else if (r < 0.46 && T && T.pts.length) { const p = T.pts[(Math.random() * T.pts.length) | 0]; logLine('TRACK', `T${String(p.id).padStart(3, '0')}  KLT  err ${p.e.toFixed(3)}px  ${p.q < 0.06 ? '<span class="bad">REJECT</span>' : 'OK'}`, p.q < 0.06 ? 'warn' : ''); }
  else if (r < 0.58) logLine('LENS', `f=${L.lens.toFixed(2)}mm  N=${L.N.toFixed(1)}  s_f=${L.focus.toFixed(3)}m  CoC=${L.coc.toFixed(1)}µm`);
  else if (r < 0.68) logLine('DOF', `near ${L.near.toFixed(3)}  far ${L.far.toFixed(3)}  Δ ${((L.far - L.near) * 1000).toFixed(1)}mm`);
  else if (r < 0.78) logLine('RIG', `IK.ARM.L solved ${2 + ((Math.random() * 5) | 0)} it  |e|=${(Math.random() * 0.9 + 0.1).toFixed(2)}mm  SPINE_03 ok`);
  else if (r < 0.86) logLine('PHYS', `POD pendulum θ=${sg(Math.sin(S.clock * 2.3) * 70, 1)}°  fibers λ=${sol.lam[i].toFixed(2)}  λc=${sol.lamc}`);
  else if (r < 0.93) logLine('GPU', `${renderer.info.render.calls} calls  ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris  ${S.ms.toFixed(1)}ms  SH0${sid}`);
  else logLine('FX', `spores 2800  fireflies 120  leaves ${ambient.fx.find(f => f.name === 'FX_LEAVES_FALLING')?.count ?? 0}  t=${S.clock.toFixed(1)}s`);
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

function onFrameChange(f, prev) {
  S.ft.push(performance.now()); if (S.ft.length > 25) S.ft.shift();
  const a = sol.shot[prev - 1], b = sol.shot[f - 1];
  if (prev && a !== b && f > prev) logLine('CUT', `SH0${a} → SH0${b}  ·  ${sol.shots[b - 1].lens}mm  ·  hard cut`, 'cut');
  const t0 = (prev - 1) / sol.fps, t1 = (f - 1) / sol.fps;
  if (f > prev) sol.events.forEach(([te, name], j) => { if (te > t0 && te <= t1) logLine('EVENT', `E${String(j + 1).padStart(2, '0')}  ${name}`, 'ev'); });
}

let gpuName = '', tickN = 0;
function tick(now) {
  const t0 = performance.now();
  renderer.info.reset();
  const dt = Math.min(0.1, Math.max(0, (now - S.last) / 1000)); S.last = now;
  S.clock += dt;                                       // wall clock: ambient FX never reset
  if (S.playing && !S.scrubbing) {
    S.pos += dt * sol.fps * S.speed;
    if (S.pos >= NF + 1) {
      if (S.loop) { S.pos -= NF; S.loops++; logLine('LOOP', `wrap ${NF} → 1  ·  seamless  ·  cycle ${String(S.loops + 1).padStart(2, '0')}`, 'loop'); }
      else { S.pos = NF; togglePlay(false); }
    }
  }
  applyPose(S.pos);
  const fi = S.fi, i = fi.i;
  const stepped = fi.f !== S.frame;
  const wrapped = stepped && fi.f < S.frame;
  if (stepped) { onFrameChange(fi.f, S.frame); S.frame = fi.f; }
  const L = live(fi);
  const viewCam = S.mode === 'camera' ? shotCam : witCam;
  if (S.mode !== 'camera') controls.update();
  const dbs = renderer.getDrawingBufferSize(new THREE.Vector2());
  ambient.update(S.clock, viewCam, dbs.y);

  // render: scene → lens DoF (camera view) → bloom → output
  renderPass.camera = viewCam;
  bokeh.enabled = S.mode === 'camera' && S.dof;
  if (bokeh.enabled) {
    bokeh.uniforms.focus.value = L.focus;
    bokeh.uniforms.aperture.value = 0.00105 * L.lens / L.N;
    bokeh.uniforms.maxblur.value = 0.016;
    bokeh.uniforms.nearClip.value = shotCam.near; bokeh.uniforms.farClip.value = shotCam.far;
    bokeh.camera = shotCam;
  }
  composer.render();
  if (!S.present && ++tickN % 3 === 0) { sampleScopes(); SC.dirty = true; }

  // HUD
  const tNow = (S.pos - 1) / sol.fps;
  const camB = S.mode === 'camera' ? L.posB : [witCam.position.x, -witCam.position.z, witCam.position.y];
  const cut = stepped && sol.shot[i] !== sol.shot[Math.max(0, i - 1)];
  const tracks = trackFrame(S.mode === 'camera' ? projCam : projFree, camB, stepped, cut || wrapped || S.modeChanged);
  S.modeChanged = false;
  const P = (arr, cam = false) => lerp3(arr[i], arr[cam ? fi.ic : fi.io], fi.u);
  const hud = $('hud'), hd = window.devicePixelRatio || 1, ctx = hud.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, hud.width, hud.height);
  G.dpr = hd;
  const st = { sol, i, L, P, tNow, loops: S.loops, tracks, gizmo: gizmoAxes(viewCam), proj: projCam, projFree, full: frameRect.w >= 1500 };
  if (S.hud) {
    if (S.mode === 'camera') drawCameraHUD(ctx, frameRect.w, frameRect.h, st);
    else drawWitnessHUD(ctx, frameRect.w, frameRect.h, st);
  }
  if (S.present) placeSolverOverlay();
  updateSolver(i, L);
  if (S.playing && S.clock > (S.nextLog || 0)) { genLog(L, i, tracks); S.nextLog = S.clock + 0.12 + Math.random() * 0.38; }
  if (!S.present) {
    drawGraphPanel(i, tNow);
    drawTimelinePanel(i, S.pos);
    if (SC.dirty) { SC.dirty = false; const c = $('scopecv'); G.dpr = hd; drawScopes(c.getContext('2d'), c.width / hd, c.height / hd, SC.stats ? SC : null); }
    updateProps(i, L);
    updateMatrixPanel(L);
    $('tc').textContent = `T+ ${tc(tNow)}`;
    $('fr').textContent = `F ${String(S.frame).padStart(4, '0')} / ${NF}  ·  SH0${sol.shot[i]}  ·  CYCLE ${String(S.loops + 1).padStart(2, '0')}`;
    const fps = S.ft.length > 2 && now - S.ft.at(-1) < 300 ? (S.ft.length - 1) / ((S.ft.at(-1) - S.ft[0]) / 1000) : 0;
    const dfps = 1000 / Math.max(1, S.frameDt || 16.7);
    $('pill-fps').textContent = `${dfps.toFixed(0)} Hz · ${fps ? fps.toFixed(1) : '--'} fps · ${S.ms.toFixed(1)} ms`;
    const info = renderer.info.render;
    $('st-left').textContent = S.playing ? `PLAYING · ${S.speed}× · ${S.loop ? 'SEAMLESS LOOP' : 'ONCE'} · CYCLE ${S.loops + 1}` : 'PAUSED · DRAG TIMELINE OR GRAPHS TO SCRUB';
    $('st-mid').textContent = gpuName;
    $('st-right').textContent = `${(man.tris + ambient.tris).toLocaleString()} TRIS · ${objs.length + fxObjs.length} OBJECTS · ${info.calls} DRAW CALLS · ${TR.length} TRACKS · ${S.mode.toUpperCase()} VIEW`;
  }
  S.frameDt = (S.frameDt || 16.7) * 0.9 + dt * 1000 * 0.1;
  S.ms = S.ms * 0.9 + (performance.now() - t0) * 0.1;
  if (S.snapReq) {             // composite every canvas at its on-page position (used for QA captures)
    const d = window.devicePixelRatio || 1, out = document.createElement('canvas');
    out.width = innerWidth * d; out.height = innerHeight * d;
    const c = out.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, out.width, out.height);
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
    buildTracks();
    Object.keys(TEX).forEach(texHTML);
    applyPose(1);
    renderer.compile(scene, shotCam);
    loadMsg('Ready', 100);
    setTimeout(() => $('loader').classList.add('done'), 250);
    logLine('SYS', `AICANFEEL previs engine · ${gpuName}`, 'sys');
    logLine('SYS', `scene ${(man.tris + ambient.tris).toLocaleString()} tris · ${TR.length} feature tracks · ${fxObjs.length} FX systems`, 'sys');
    togglePlay(true);                                  // autoplay, seamless loop
    requestAnimationFrame(t => { S.last = t; tick(t); });
    window.__wildwine = { S, seek, setMode, present, togglePlay, get witCam() { return witCam; }, get controls() { return controls; }, objs, snap: () => new Promise(r => { S.snapReq = r; }) };
  } catch (err) {
    console.error(err);
    loadMsg(`Failed to start: ${err.message}`, 100);
  }
})();
