// Ambient set dressing for the forest: spores, fireflies, grass, vines, fungi, god rays, leaves, mist,
// background forest. Everything is built in Blender coordinates (Z up) under the scene's root group and
// is driven by a wall clock that never resets, so it keeps flowing straight through cuts and loop wraps.
import * as THREE from 'three';

let seed = 90210;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;   // deterministic layout
const R = (a, b) => a + (b - a) * rnd();
const pick = arr => arr[(rnd() * arr.length) | 0];

const U = { uTime: { value: 0 }, uScale: { value: 900 } };

const PARTICLE_VS = /* glsl */`
uniform float uTime, uScale, uAmp, uMax, uBlink;
uniform vec3 uMin, uSize, uDrift;
attribute float aSeed, aSize;
attribute vec3 aColor;
varying vec3 vColor;
varying float vA;
void main() {
  float t = uTime, s = aSeed * 6.2831853;
  vec3 p = position + uDrift * t;
  p += uAmp * vec3(sin(t * 0.21 + s) + 0.5 * sin(t * 0.53 + s * 3.1),
                   cos(t * 0.17 + s * 1.7) + 0.5 * sin(t * 0.41 + s * 2.3),
                   0.6 * sin(t * 0.13 + s * 0.7) + 0.3 * sin(t * 0.37 + s * 4.1));
  p = uMin + mod(p - uMin, uSize);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.001);
  gl_PointSize = clamp(aSize * uScale / d, 1.5, uMax);
  float tw = mix(0.62 + 0.38 * sin(t * (1.3 + aSeed * 2.1) + s * 7.0),
                 0.08 + pow(max(0.0, sin(t * (0.55 + aSeed * 0.9) + s * 5.0)), 5.0), uBlink);
  vA = tw * smoothstep(0.07, 0.32, d) * (1.0 - smoothstep(8.0, 15.0, d));
  vColor = aColor;
}`;
const PARTICLE_FS = /* glsl */`
varying vec3 vColor;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float a = exp(-r * r * 3.5) * (1.0 - smoothstep(0.8, 1.0, r));
  gl_FragColor = vec4(vColor, a * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const RAY_VS = /* glsl */`
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vP = mv.xyz; vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;
const RAY_FS = /* glsl */`
uniform float uTime, uPhase, uOpacity; uniform vec3 uColor;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main() {
  float f = abs(dot(normalize(vN), normalize(-vP)));
  float edge = pow(f, 2.2);
  float along = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
  float flick = 0.7 + 0.3 * sin(uTime * 0.6 + uPhase) * sin(uTime * 0.23 + uPhase * 2.0);
  float dust = 0.82 + 0.18 * sin(vUv.y * 38.0 - uTime * 0.9 + uPhase) * sin(vUv.x * 25.0 + uTime * 0.3);
  gl_FragColor = vec4(uColor, edge * along * flick * dust * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function particles(n, o) {
  const pos = new Float32Array(n * 3), sd = new Float32Array(n), sz = new Float32Array(n), col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    pos[k * 3] = o.min[0] + rnd() * o.size[0];
    pos[k * 3 + 1] = o.min[1] + rnd() * o.size[1];
    pos[k * 3 + 2] = o.min[2] + rnd() * o.size[2];
    sd[k] = rnd(); sz[k] = R(o.s0, o.s1);
    const c = pick(o.colors), m = R(0.55, 1.0) * o.gain;
    col.set([c[0] * m, c[1] * m, c[2] * m], k * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.uTime, uScale: U.uScale, uAmp: { value: o.amp }, uMax: { value: o.maxPx }, uBlink: { value: o.blink },
      uMin: { value: new THREE.Vector3(...o.min) }, uSize: { value: new THREE.Vector3(...o.size) }, uDrift: { value: new THREE.Vector3(...o.drift) },
    },
    vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

function radialTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * @param {object} p
 * @param {THREE.Group} p.root      Z-up root group (Blender space)
 * @param {object} p.sol            solver channels (camera path, focus points, subject points)
 * @param {THREE.Mesh[]} p.trunk    tree trunk + buttress meshes, used to place fungi on the bark
 * @param {(b:number[])=>THREE.Vector3} p.B2T
 */
export function buildAmbient({ root, sol, trunk, B2T }) {
  const fx = [];
  const tick = [];
  let tris = 0;

  // keep-out volume: every camera position plus its line of sight to the focus target
  const KO = [];
  for (let i = 0; i < sol.nf; i++) {
    const c = sol.cam[i], f = sol.fpt[i];
    for (const a of [0, 0.2, 0.4, 0.6, 0.8]) KO.push([c[0] + (f[0] - c[0]) * a, c[1] + (f[1] - c[1]) * a, c[2] + (f[2] - c[2]) * a]);
  }
  const SUBJ = ['eye', 'pod', 'claw_L', 'knuck_L', 'head', 'chest', 'crown', 'plate_L1', 'plate_L4']
    .flatMap(k => sol.world[k].filter((_, i) => i % 6 === 0));
  const clearXY = (x, y, r, zmax = 1e9) => KO.every(p => p[2] > zmax || (p[0] - x) ** 2 + (p[1] - y) ** 2 > r * r);
  const clear3 = (x, y, z, r) => KO.every(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2 > r * r);
  const clearSubj = (x, y, z, r) => SUBJ.every(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2 > r * r);
  const add = (name, obj, count, kind, t = 0) => { root.add(obj); fx.push({ name, obj, count, kind }); tris += t; };

  // ---- 1. spores: slow-rising motes that turn into bokeh orbs right in front of the f/1.2 lenses
  add('FX_SPORES', particles(2800, {
    min: [-5.5, -6.5, 0.02], size: [9.5, 9.5, 4.4], drift: [0.018, 0.011, 0.034], amp: 0.32, s0: 0.003, s1: 0.0095,
    colors: [[0.78, 0.62, 1.0], [0.45, 0.9, 1.0], [1.0, 0.78, 0.5], [0.9, 0.9, 1.0]], gain: 0.75, maxPx: 42, blink: 0,
  }), 2800, 'points');

  // ---- 2. fireflies: bigger, brighter, blinking (bright enough to bloom)
  add('FX_FIREFLIES', particles(120, {
    min: [-4.8, -5.8, 0.15], size: [7.5, 7.5, 3.0], drift: [0, 0, 0], amp: 0.95, s0: 0.012, s1: 0.024,
    colors: [[1.0, 0.72, 0.3], [0.55, 1.0, 0.78], [0.8, 0.55, 1.0]], gain: 3.2, maxPx: 60, blink: 0.9,
  }), 120, 'points');

  // ---- 3. grass: instanced blades with GPU wind
  {
    const SEG = 4, pos = [], idx = [];
    for (let k = 0; k <= SEG; k++) { const h = k / SEG, w = 0.5 * (1 - h) ** 0.85; pos.push(-w, 0.18 * h * h, h, w, 0.18 * h * h, h); }
    for (let k = 0; k < SEG; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float hh = position.z; vec4 ip = instanceMatrix[3];
        float wv = sin(uTime * 1.5 + ip.x * 1.7 + ip.y * 1.3) + 0.45 * sin(uTime * 3.3 + ip.x * 4.1 - ip.y * 2.0);
        transformed.y += wv * 0.16 * hh * hh;
        transformed.x += cos(uTime * 1.05 + ip.y * 2.1) * 0.07 * hh * hh;`);
    };
    const N = 6500, im = new THREE.InstancedMesh(g, mat, N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), Z = new THREE.Vector3(0, 0, 1);
    let n = 0;
    for (let a = 0; a < 30000 && n < N; a++) {
      const r = 1.35 + 10 * rnd() ** 1.6, th = rnd() * Math.PI * 2, x = r * Math.cos(th), y = r * Math.sin(th);
      const h = R(0.1, 0.42) * (r < 3 ? 1 : 0.85);
      if (!clearXY(x, y, 0.42, h + 0.55)) continue;
      q.setFromAxisAngle(Z, rnd() * Math.PI * 2);
      const w = R(0.012, 0.03);
      m.compose(new THREE.Vector3(x, y, 0), q, new THREE.Vector3(w, h, h));
      im.setMatrixAt(n, m);
      im.setColorAt(n, c.setRGB(R(0.07, 0.14), R(0.16, 0.3), R(0.15, 0.24)));
      n++;
    }
    im.count = n; im.receiveShadow = true; im.frustumCulled = false;
    add('FX_GRASS_INSTANCED', im, n, 'instanced', n * SEG * 2);
  }

  // ---- 4. hanging vines with swaying anchors and glowing seed pods at the tips
  {
    const vineMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.12, 0.2, 0.16), roughness: 0.85 });
    const podMat = new THREE.MeshStandardMaterial({ color: 0x3a1f5a, emissive: new THREE.Color(0.62, 0.32, 1.0), emissiveIntensity: 1.6, roughness: 0.4 });
    const podGeo = new THREE.SphereGeometry(1, 10, 8);
    const grp = new THREE.Group(), vines = [];
    let n = 0, vt = 0;
    for (let a = 0; a < 600 && n < 34; a++) {
      const r = R(1.3, 7.5), th = rnd() * Math.PI * 2, x = r * Math.cos(th), y = r * Math.sin(th);
      if (!clearXY(x, y, 0.85)) continue;
      const top = R(4.2, 7.2), bottom = R(0.45, 2.6), L = top - bottom;
      const pts = [];
      const ph = rnd() * 6.28, wob = R(0.05, 0.22);
      for (let k = 0; k <= 8; k++) {
        const s = k / 8;
        pts.push(new THREE.Vector3(Math.sin(s * 3.1 + ph) * wob * s, Math.cos(s * 2.3 + ph) * wob * s, -L * s));
      }
      pts.push(new THREE.Vector3(pts[8].x + R(-0.08, 0.08), pts[8].y + R(-0.08, 0.08), -L - R(0.04, 0.12)));
      const rad = R(0.008, 0.019);
      const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, rad, 5, false);
      const anchor = new THREE.Group(); anchor.position.set(x, y, top);
      const tube = new THREE.Mesh(tg, vineMat); tube.castShadow = true;
      anchor.add(tube);
      const pod = new THREE.Mesh(podGeo, podMat); pod.scale.setScalar(R(0.018, 0.034)); pod.position.copy(pts[9]);
      anchor.add(pod);
      grp.add(anchor);
      vines.push({ anchor, ph, sp: R(0.35, 0.65) });
      vt += 44 * 5 * 2 + 160; n++;
    }
    add('FX_VINES_HANGING', grp, n, 'group', vt);
    tick.push(t => {
      for (const v of vines) { v.anchor.rotation.x = Math.sin(t * v.sp + v.ph) * 0.03; v.anchor.rotation.y = Math.cos(t * v.sp * 0.8 + v.ph * 1.3) * 0.03; }
      podMat.emissiveIntensity = 1.3 + 0.5 * Math.sin(t * 1.4);
    });
  }

  // ---- 5. bioluminescent shelf fungi, ray-cast onto the bark of the trunk and buttress roots
  {
    const cap = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
    const mats = [new THREE.MeshStandardMaterial({ color: 0x1a3a40, emissive: new THREE.Color(0.25, 0.95, 1.0), emissiveIntensity: 1.2, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: 0x2a1840, emissive: new THREE.Color(0.75, 0.4, 1.0), emissiveIntensity: 1.2, roughness: 0.5 })];
    const ims = mats.map(mt => new THREE.InstancedMesh(cap, mt, 140));
    const cnt = [0, 0];
    root.updateMatrixWorld(true);
    trunk.forEach(m => m.updateMatrixWorld(true));
    const rc = new THREE.Raycaster(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Zb = new THREE.Vector3(0, 0, 1);
    const toB = v => new THREE.Vector3(v.x, -v.z, v.y);
    for (let cl = 0; cl < 34; cl++) {
      const th0 = rnd() * Math.PI * 2, z0 = R(0.12, 3.2), which = rnd() < 0.55 ? 0 : 1, k = 3 + ((rnd() * 7) | 0);
      for (let j = 0; j < k; j++) {
        const th = th0 + R(-0.18, 0.18), z = Math.max(0.05, z0 + R(-0.16, 0.16));
        const o = B2T([3.2 * Math.cos(th), 3.2 * Math.sin(th), z]), d = B2T([0, 0, z]).sub(o).normalize();
        rc.set(o, d);
        const hit = rc.intersectObjects(trunk, false)[0];
        if (!hit || !hit.face) continue;
        const p = toB(hit.point);
        if (!clearSubj(p.x, p.y, p.z, 0.32) || !clear3(p.x, p.y, p.z, 0.3)) continue;
        const nW = hit.face.normal.clone().transformDirection(hit.object.matrixWorld), nB = toB(nW).normalize();
        const up = nB.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, 0, 0.85)).normalize();
        Q.setFromUnitVectors(Zb, up);
        const r = R(0.018, 0.07);
        M.compose(p.addScaledVector(nB, 0.004), Q, new THREE.Vector3(r, r * R(0.8, 1.2), r * 0.42));
        if (cnt[which] < 140) ims[which].setMatrixAt(cnt[which]++, M);
      }
    }
    ims.forEach((im, j) => { im.count = cnt[j]; im.frustumCulled = false; });
    const grp = new THREE.Group(); grp.add(...ims);
    add('FX_FUNGI_BIOLUM', grp, cnt[0] + cnt[1], 'instanced', (cnt[0] + cnt[1]) * 144);
    tick.push(t => { mats[0].emissiveIntensity = 1.05 + 0.35 * Math.sin(t * 0.9); mats[1].emissiveIntensity = 1.05 + 0.35 * Math.sin(t * 0.7 + 2.1); });
  }

  // ---- 6. god rays slanting through the canopy
  {
    const grp = new THREE.Group(), rays = [];
    const dir = new THREE.Vector3(0.22, 0.14, 1).normalize();
    let n = 0;
    for (let a = 0; a < 400 && n < 8; a++) {
      const x = R(-7, 5), y = R(-8, 4), h = R(8, 11), r1 = R(0.45, 1.1);
      if (Math.hypot(x, y) < 1.8) continue;
      let ok = true;
      for (let s = 0; s <= 1.001 && ok; s += 0.08) {
        const px = x + dir.x * h * s, py = y + dir.y * h * s, pz = dir.z * h * s, rr = r1 + (0.12 - r1) * s;
        ok = clear3(px, py, pz, rr + 0.7) && clearSubj(px, py, pz, rr + 0.25);
      }
      if (!ok) continue;
      const g = new THREE.CylinderGeometry(0.12, r1, h, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, h / 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: U.uTime, uPhase: { value: rnd() * 10 }, uOpacity: { value: R(0.05, 0.11) }, uColor: { value: new THREE.Color(0.78, 0.86, 1.0) } },
        vertexShader: RAY_VS, fragmentShader: RAY_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const ray = new THREE.Mesh(g, mat);
      ray.position.set(x, y, 0); ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      grp.add(ray); rays.push(ray); n++;
    }
    add('FX_GODRAYS_VOLUME', grp, n, 'group', n * 56);
  }

  // ---- 7. falling leaves / petals
  {
    const N = 240, g = new THREE.PlaneGeometry(0.032, 0.046);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(g, mat, N);
    const L = [], c = new THREE.Color();
    for (let a = 0; a < 5000 && L.length < N; a++) {
      const x = R(-6.5, 4.5), y = R(-7.5, 3.5);
      if (!clearXY(x, y, 0.45)) continue;
      L.push({ x, y, v: R(0.22, 0.42), ph: rnd(), amp: R(0.1, 0.35), r1: R(0.8, 2.6), r2: R(0.5, 1.9) });
      const k = rnd();
      im.setColorAt(L.length - 1, k < 0.45 ? c.setRGB(0.55, 0.45, 0.75) : k < 0.8 ? c.setRGB(0.25, 0.42, 0.38) : c.setRGB(0.75, 0.55, 0.3));
    }
    im.count = L.length; im.frustumCulled = false; im.castShadow = false;
    add('FX_LEAVES_FALLING', im, L.length, 'instanced', L.length * 2);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Sc = new THREE.Vector3(1, 1, 1);
    const TOP = 5.4;
    tick.push(t => {
      L.forEach((l, j) => {
        const z = TOP - ((t * l.v + l.ph * TOP) % TOP);
        P.set(l.x + Math.sin(t * 0.9 + l.ph * 9) * l.amp, l.y + Math.cos(t * 0.7 + l.ph * 7) * l.amp * 0.6, z);
        Q.setFromEuler(E.set(t * l.r1 + l.ph * 6, t * l.r2, l.ph * 3));
        im.setMatrixAt(j, M.compose(P, Q, Sc));
      });
      im.instanceMatrix.needsUpdate = true;
    });
  }

  // ---- 8. low mist cards
  {
    const tex = radialTexture(), grp = new THREE.Group(), cards = [];
    let n = 0;
    for (let a = 0; a < 800 && n < 26; a++) {
      const r = R(1.6, 10), th = rnd() * Math.PI * 2, x = r * Math.cos(th), y = r * Math.sin(th), z = R(0.15, 1.5), s = R(2.4, 5.5);
      if (!clear3(x, y, z, s * 0.55 + 0.6)) continue;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(0.52, 0.45, 0.75), transparent: true, opacity: R(0.05, 0.11), depthWrite: false, fog: true }));
      sp.scale.set(s, s * 0.45, 1); sp.position.set(x, y, z);
      grp.add(sp); cards.push({ sp, x, y, ph: rnd() * 6.28 }); n++;
    }
    add('FX_MIST_CARDS', grp, n, 'group', n * 2);
    tick.push(t => { for (const c of cards) { c.sp.position.x = c.x + Math.sin(t * 0.05 + c.ph) * 0.6; c.sp.position.y = c.y + Math.cos(t * 0.04 + c.ph) * 0.4; } });
  }

  // ---- 9. background forest ring (silhouettes in the mist)
  {
    const g = new THREE.CylinderGeometry(0.24, 0.46, 1, 8, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.09, 0.08, 0.12), roughness: 0.95 });
    const N = 90, im = new THREE.InstancedMesh(g, mat, N), M = new THREE.Matrix4();
    for (let k = 0; k < N; k++) {
      const r = R(12, 26), th = rnd() * Math.PI * 2, s = R(0.8, 1.7), h = R(9, 17);
      M.compose(new THREE.Vector3(r * Math.cos(th), r * Math.sin(th), -0.2), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(R(-1, 1), R(-1, 1), 0).normalize(), R(0, 0.06)), new THREE.Vector3(s, s, h));
      im.setMatrixAt(k, M);
    }
    add('FX_FOREST_RING', im, N, 'instanced', N * 32);
  }

  return {
    fx, tris,
    update(t, cam, pxH) {
      U.uTime.value = t;
      U.uScale.value = pxH / (2 * Math.tan(cam.fov * Math.PI / 360));
      for (const f of tick) f(t);
    },
  };
}
