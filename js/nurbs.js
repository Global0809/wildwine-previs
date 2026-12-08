// NURBS curve evaluation (clamped uniform knots, unit weights) + swept tube geometry.
// Mirrors Blender's endpoint NURBS with per-point radius and round bevel.
import * as THREE from 'three';

function knots(n, k) {
  const U = new Float64Array(n + k);
  for (let i = 0; i < n + k; i++) U[i] = i < k ? 0 : (i >= n ? n - k + 1 : i - k + 1);
  return U;
}

function basis(n, k, U, u, out, tmp) {
  const umax = U[n];
  if (u >= umax) { out.fill(0); out[n - 1] = 1; return; }
  const m = n + k - 1;
  for (let i = 0; i < m; i++) tmp[i] = (u >= U[i] && u < U[i + 1]) ? 1 : 0;
  for (let d = 2; d <= k; d++) {
    for (let i = 0; i < n + k - d; i++) {
      const d1 = U[i + d - 1] - U[i], d2 = U[i + d] - U[i + 1];
      const a = d1 > 0 ? (u - U[i]) / d1 * tmp[i] : 0;
      const b = d2 > 0 ? (U[i + d] - u) / d2 * tmp[i + 1] : 0;
      tmp[i] = a + b;
    }
  }
  for (let i = 0; i < n; i++) out[i] = tmp[i];
}

export class Tube {
  constructor(spec, material) {
    this.n = spec.npts;
    this.k = Math.min(spec.order, spec.npts);
    this.U = knots(this.n, this.k);
    this.S = Math.max(8, Math.min(64, spec.res * (this.n - 1) + 1));
    this.R = 2 * (spec.bevel_res + 2);
    this.caps = spec.caps;
    const S = this.S, R = this.R;
    const nv = S * R + 2;
    this.pos = new Float32Array(nv * 3);
    this.nor = new Float32Array(nv * 3);
    const idx = [];
    for (let s = 0; s < S - 1; s++) {
      for (let r = 0; r < R; r++) {
        const a = s * R + r, b = s * R + (r + 1) % R, c = (s + 1) * R + r, d = (s + 1) * R + (r + 1) % R;
        idx.push(a, c, b, b, c, d);
      }
    }
    if (this.caps) {
      const c0 = S * R, c1 = S * R + 1;
      for (let r = 0; r < R; r++) {
        idx.push(c0, (r + 1) % R, r);
        idx.push(c1, (S - 1) * R + r, (S - 1) * R + (r + 1) % R);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3));
    g.setIndex(idx);
    this.geometry = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this._N = new Float64Array(this.n);
    this._T = new Float64Array(this.n + this.k);
    this._C = new Float64Array(S * 3);
    this._Rr = new Float64Array(S);
  }

  update(P, frac = 1.0) {
    // P: Float32Array of n * (x, y, z, radius)
    const { n, k, U, S, R } = this;
    const umax = U[n] * Math.max(0.001, Math.min(1, frac));
    const C = this._C, Rr = this._Rr, N = this._N;
    for (let s = 0; s < S; s++) {
      basis(n, k, U, umax * s / (S - 1), N, this._T);
      let x = 0, y = 0, z = 0, r = 0;
      for (let i = 0; i < n; i++) {
        const w = N[i];
        if (!w) continue;
        x += w * P[i * 4]; y += w * P[i * 4 + 1]; z += w * P[i * 4 + 2]; r += w * P[i * 4 + 3];
      }
      C[s * 3] = x; C[s * 3 + 1] = y; C[s * 3 + 2] = z; Rr[s] = Math.max(0, r);
    }
    // parallel-transport frames
    const T = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3(), tmp = new THREE.Vector3();
    const pos = this.pos, nor = this.nor;
    for (let s = 0; s < S; s++) {
      const a = Math.max(0, s - 1), b = Math.min(S - 1, s + 1);
      T.set(C[b * 3] - C[a * 3], C[b * 3 + 1] - C[a * 3 + 1], C[b * 3 + 2] - C[a * 3 + 2]);
      if (T.lengthSq() < 1e-14) T.set(0, 0, 1);
      T.normalize();
      if (s === 0) {
        tmp.set(Math.abs(T.z) < 0.9 ? 0 : 1, 0, Math.abs(T.z) < 0.9 ? 1 : 0);
        Nn.crossVectors(T, tmp).normalize();
      } else {
        Nn.addScaledVector(T, -Nn.dot(T));
        if (Nn.lengthSq() < 1e-12) Nn.set(T.y, -T.x, 0);
        Nn.normalize();
      }
      B.crossVectors(T, Nn);
      for (let r = 0; r < R; r++) {
        const ang = (r / R) * Math.PI * 2;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const nx = Nn.x * ca + B.x * sa, ny = Nn.y * ca + B.y * sa, nz = Nn.z * ca + B.z * sa;
        const o = (s * R + r) * 3;
        pos[o] = C[s * 3] + nx * Rr[s]; pos[o + 1] = C[s * 3 + 1] + ny * Rr[s]; pos[o + 2] = C[s * 3 + 2] + nz * Rr[s];
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      }
      if (s === 0 || s === S - 1) {
        const o = (S * R + (s === 0 ? 0 : 1)) * 3;
        pos[o] = C[s * 3]; pos[o + 1] = C[s * 3 + 1]; pos[o + 2] = C[s * 3 + 2];
        const sg = s === 0 ? -1 : 1;
        nor[o] = T.x * sg; nor[o + 1] = T.y * sg; nor[o + 2] = T.z * sg;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
  }
}
