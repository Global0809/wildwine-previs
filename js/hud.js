// Camera-solve HUD drawn on a 2D canvas in a 2520x1080 design space mapped onto the camera frame.
export const CY = [112, 232, 242], AM = [255, 182, 72], VI = [196, 150, 255], WH = [236, 241, 246],
  DM = [140, 162, 172], RD = [255, 92, 92], PU = [214, 130, 255], BG = [6, 10, 14], TG = [120, 240, 170];
export const SHOT_COL = { 1: CY, 2: AM, 3: VI };
export const W = 2520, H = 1080;
const FAM = {
  lbl: '"Bahnschrift", "Barlow Condensed", "Arial Narrow", sans-serif',
  mono: 'Consolas, "JetBrains Mono", "Menlo", monospace',
};

export function tc(t, fps = 24) {
  const f = Math.round(t * fps);
  return `00:00:${String(Math.floor(f / fps)).padStart(2, '0')}:${String(f % fps).padStart(2, '0')}`;
}
const fx = (v, d, w = 0) => { const s = v.toFixed(d); return w ? s.padStart(w) : s; };
const sg = (v, d, w = 0) => { const s = (v >= 0 ? '+' : '') + v.toFixed(d); return w ? s.padStart(w) : s; };
export { fx, sg };

export class G {
  constructor(ctx, s = 1, ox = 0, oy = 0, shadow = true) {
    this.c = ctx; this.s = s; this.ox = ox; this.oy = oy; this.shadow = shadow;
    ctx.setTransform(s * G.dpr, 0, 0, s * G.dpr, ox * G.dpr, oy * G.dpr);
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  }
  rgba(c, a = 255) { return `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a / 255))})`; }
  lw(w) { return Math.max(w, 0.9 / this.s); }
  line(pts, c, a = 255, w = 1) {
    if (pts.length < 2 || a <= 1) return;
    const x = this.c; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) x.lineTo(pts[k][0], pts[k][1]);
    x.strokeStyle = this.rgba(c, a); x.lineWidth = this.lw(w); x.stroke();
  }
  dline(p0, p1, c, a = 255, w = 1, dash = 6, gap = 5) {
    const x = this.c; x.save(); x.setLineDash([dash, gap]); this.line([p0, p1], c, a, w); x.restore();
  }
  rect(x0, y0, x1, y1, fill = null, fa = 255, outline = null, oa = 255, w = 1) {
    const x = this.c;
    if (fill && fa > 1) { x.fillStyle = this.rgba(fill, fa); x.fillRect(x0, y0, x1 - x0, y1 - y0); }
    if (outline && oa > 1) { x.strokeStyle = this.rgba(outline, oa); x.lineWidth = this.lw(w); x.strokeRect(x0, y0, x1 - x0, y1 - y0); }
  }
  poly(pts, c, a = 255) {
    if (a <= 1) return;
    const x = this.c; x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) x.lineTo(pts[k][0], pts[k][1]);
    x.closePath(); x.fillStyle = this.rgba(c, a); x.fill();
  }
  circle(cx, cy, r, outline = null, oa = 255, fill = null, fa = 255, w = 1) {
    const x = this.c; x.beginPath(); x.arc(cx, cy, Math.max(r, 0.1), 0, Math.PI * 2);
    if (fill) { x.fillStyle = this.rgba(fill, fa); x.fill(); }
    if (outline) { x.strokeStyle = this.rgba(outline, oa); x.lineWidth = this.lw(w); x.stroke(); }
  }
  arc(cx, cy, r, a0, a1, c, a = 255, w = 1) {
    const x = this.c; x.beginPath(); x.arc(cx, cy, Math.max(r, 0.1), a0, a1);
    x.strokeStyle = this.rgba(c, a); x.lineWidth = this.lw(w); x.stroke();
  }
  font(key, size) {
    const bold = key === 'monob' ? 'bold ' : (key === 'lbl' ? '600 ' : '');
    return `${bold}${size}px ${key === 'lbl' ? FAM.lbl : FAM.mono}`;
  }
  text(x, y, s, key, size, c, a = 255, anchor = 'la') {
    if (!s || a <= 1) return;
    const k = this.c;
    k.font = this.font(key, size);
    if ('fontStretch' in k) k.fontStretch = key === 'lbl' ? 'condensed' : 'normal';
    k.textAlign = anchor[0] === 'm' ? 'center' : anchor[0] === 'r' ? 'right' : 'left';
    const v = anchor[1];
    k.textBaseline = v === 'a' || v === 't' ? 'top' : v === 'm' ? 'middle' : v === 'd' ? 'bottom' : 'alphabetic';
    if (this.shadow) { k.shadowColor = 'rgba(0,0,0,0.65)'; k.shadowBlur = 3 * this.s * G.dpr; }
    k.fillStyle = this.rgba(c, a); k.fillText(s, x, y);
    if (this.shadow) { k.shadowBlur = 0; k.shadowColor = 'transparent'; }
  }
  tw(s, key, size) {
    const k = this.c; k.font = this.font(key, size);
    if ('fontStretch' in k) k.fontStretch = key === 'lbl' ? 'condensed' : 'normal';
    return k.measureText(s).width;
  }
  panel(x0, y0, x1, y1, title = null, a = 110) {
    this.rect(x0, y0, x1, y1, BG, a);
    const L = 12;
    for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]])
      this.line([[cx, cy + dy * L], [cx, cy], [cx + dx * L, cy]], WH, 215, 1.4);
    this.line([[x0, y0], [x1, y0]], WH, 45, 1);
    if (title) {
      this.rect(x0 + 12, y0 + 13, x0 + 16, y0 + 23, WH, 230);
      this.text(x0 + 24, y0 + 9, title, 'lbl', 15, WH, 235);
      this.line([[x0 + 12, y0 + 30], [x1 - 12, y0 + 30]], WH, 30, 1);
    }
  }
}
G.dpr = 1;

// ------------------------------------------------------------------ pieces
function bracket(g, x, y, s, col, a = 230, w = 1.6) {
  const h = s / 2, L = s * 0.28;
  for (const [cx, cy, dx, dy] of [[x - h, y - h, 1, 1], [x + h, y - h, -1, 1], [x - h, y + h, 1, -1], [x + h, y + h, -1, -1]])
    g.line([[cx, cy + dy * L], [cx, cy], [cx + dx * L, cy]], col, a, w);
}

function tracker(g, p, lens, label, sub, col, k = 1, up = true, top = 0) {
  const [x, y, d] = p;
  const s = Math.max(34, Math.min(170, 0.05 * (lens / 36) * W / Math.max(d, 0.05))) * k;
  if (up && y - s / 2 - 46 * k < top) up = false;   // keep the callout clear of the event banner
  bracket(g, x, y, s, col);
  g.circle(x, y, 2.2 * k, null, 255, col);
  const ex = x + s / 2 + 26 * k, ey = up ? y - s / 2 - 22 * k : y + s / 2 + 22 * k;
  g.line([[x + s / 2, up ? y - s / 2 : y + s / 2], [ex, ey], [ex + 6 * k, ey]], col, 200, 1.2);
  g.text(ex + 10 * k, ey - 2 * k, label, 'lbl', 16 * k, col, 245, 'ls');
  g.text(ex + 10 * k, ey + 2 * k, sub, 'mono', 12 * k, WH, 215, 'lt');
}

export function drawTrackers(g, st, k = 1, xlim = [20, W - 20], ylim = [20, H * 0.8], top = 0) {
  const { sol, i, L } = st;
  const t = sol.t[i], sid = sol.shot[i];
  let items;
  if (sid === 1) items = [['claw_L', 'CLAW_GRP.L  ·  ANCHOR', 'fissure lock  μ=0.62', AM, true],
    ['eye', t > 1.42 ? 'EYE  ·  AF TARGET' : 'EYE', null, VI, false],
    ['pod', 'POD.R  ·  FOREARM MOUNT', 'attached · rigid', PU, false]];
  else if (sid === 2) {
    const th = sol.plate_th[i];
    items = [['plate_L1', 'PLATE L1  ·  SHOULDER', `θ=${fx(th.L1 * 57.2958, 1, 5)}°  crease ${fx(sol.crease[i] * 57.2958, 1, 4)}°`, AM, true],
      ['plate_L4', 'RIDGE L4  ·  LIFTING', `θ=${fx(th.L4 * 57.2958, 1, 5)}°`, CY, false],
      ['pod', 'POD.R  ·  FOREARM MOUNT', 'attached', PU, false]];
  } else items = [['eye', 'EYE  ·  AF TARGET', null, VI, true],
    ['pod', 'POD.R  ·  14.6 kg', t >= 6.6 ? 'IMPACT B' : 'swing', PU, false],
    ['claw_L', 'CLAW.L', t >= 6.35 ? 'IMPACT A' : 'free', AM, false]];
  for (const [key, lab, sub0, col, up] of items) {
    const p = st.proj(st.P(sol.world[key]));
    if (p && p[0] > xlim[0] && p[0] < xlim[1] && p[1] > ylim[0] && p[1] < ylim[1]) {
      const sub = sub0 ?? (sid === 1 ? `d=${fx(p[2], 3)}m  dilation x${fx(sol.eye_scale[i], 2)}` : `d=${fx(p[2], 2)}m`);
      tracker(g, p, L.lens, lab, sub, col, k, up, top);
    }
  }
  const p = st.proj(st.P(sol.fpt, true));
  if (p && p[0] > xlim[0] && p[0] < xlim[1] && p[1] > ylim[0] && p[1] < ylim[1]) {
    const r = 22 * k;
    g.circle(p[0], p[1], r, WH, 200, null, 255, 1.2);
    for (let a = 0; a < 360; a += 90) {
      const ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180);
      g.line([[p[0] + ca * (r - 6 * k), p[1] + sa * (r - 6 * k)], [p[0] + ca * (r + 6 * k), p[1] + sa * (r + 6 * k)]], WH, 230, 1.4);
    }
    g.text(p[0] - r, p[1] + r + 6 * k, `AF  ${fx(L.focus, 3)}m`, 'mono', 11 * k, WH, 220);
  }
}

function drawGuides(g, k = 1) {
  const m = 14 * k, Lb = 46 * k;
  for (const [cx, cy, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]])
    g.line([[cx, cy + dy * Lb], [cx, cy], [cx + dx * Lb, cy]], WH, 160, 1.6);
  for (const j of [1, 2]) {
    g.dline([W * j / 3, 240], [W * j / 3, 850], WH, 26, 1, 3, 9);
    g.dline([520, H * j / 3], [1950, H * j / 3], WH, 26, 1, 3, 9);
  }
  const cx = W / 2, cy = H / 2, q = 14 * k;
  for (const [a, b] of [[[cx - q, cy], [cx - q / 3, cy]], [[cx + q / 3, cy], [cx + q, cy]], [[cx, cy - q], [cx, cy - q / 3]], [[cx, cy + q / 3], [cx, cy + q]]])
    g.line([a, b], WH, 140, 1.2);
}

function drawBanner(g, st, y = 92, k = 1) {
  const { sol, i } = st;
  const t = sol.t[i], s = sol.shots[sol.shot[i] - 1], sf = i + 1 - s.f0;
  if (s.id > 1 && sf < 10) g.text(W / 2, y - 28 * k, `HARD CUT  »  SH0${s.id}  ·  ${s.lens}mm`, 'lbl', 30 * k, AM, 255 * (1 - sf / 10), 'mm');
  if (s.id === 1 && st.loops > 0 && sf < 12) g.text(W / 2, y - 28 * k, `LOOP ${String(st.loops + 1).padStart(2, '0')}  »  SH01  ·  ${s.lens}mm  ·  SEAMLESS`, 'lbl', 30 * k, CY, 255 * (1 - sf / 12), 'mm');
  sol.events.forEach(([te, name], j) => {
    if (te <= t && t < te + 0.6 && te > 0.01) {
      const a = 255 * Math.sqrt(1 - (t - te) / 0.6);
      const txt = `E${String(j + 1).padStart(2, '0')}  ${name}`;
      const w = g.tw(txt, 'lbl', 22 * k) + 24 * k;
      g.rect(W / 2 - w / 2 - 14 * k, y, W / 2 + w / 2 + 14 * k, y + 32 * k, [40, 26, 6], a * 0.6, AM, a);
      const tx = W / 2 - w / 2;
      g.poly([[tx, y + 23 * k], [tx + 14 * k, y + 23 * k], [tx + 7 * k, y + 9 * k]], AM, a);
      g.text(tx + 24 * k, y + 16 * k, txt, 'lbl', 22 * k, AM, a, 'lm');
    }
  });
}

function drawTitle(g, st, k = 1) {
  const { sol, i, L } = st;
  const t = sol.t[i], s = sol.shots[sol.shot[i] - 1];
  g.text(40 * k, 34 * k, 'AICANFEEL  //  WILDWINE  ·  SEQ_01  ·  BODY-HORROR PREVIS  ·  LIVE CAMERA SOLVE', 'lbl', 17 * k, DM, 240);
  g.text(40 * k, 58 * k, `SH0${s.id} — ${s.name}`, 'lbl', 48 * k, WH, 250);
  g.text(40 * k, 124 * k, `${fx(L.lens, 0)}mm  ·  f/${fx(L.N, 1)}  ·  21:9  ·  24 fps  ·  ${L.name}`, 'mono', 16 * k, CY, 240);
  g.text(40 * k, 148 * k, `T+ ${tc(st.tNow ?? t)}    FRAME ${String(i + 1).padStart(4, '0')}/${String(sol.nf).padStart(4, '0')}    SHOT FRAME ${String(i + 2 - s.f0).padStart(2, '0')}/${s.f1 - s.f0 + 1}`, 'mono', 16 * k, WH, 230);
  if (Math.floor(performance.now() / 500) % 2 === 0) g.circle(48 * k, 186 * k, 6 * k, null, 255, RD);
  g.text(60 * k, 186 * k, 'LIVE  ·  WEBGL VIEWPORT  ·  REAL-TIME', 'lbl', 14 * k, RD, 230, 'lm');
  const T = st.tracks;
  if (T) g.text(40 * k, 210 * k, `TRACKS ${String(T.n).padStart(3)}  ·  SOLVED ${String(T.solved).padStart(3)}  ·  BA RMS ${fx(T.err, 3)} px  ·  CYCLE ${String(st.loops + 1).padStart(2, '0')}`, 'mono', 13 * k, TG, 225, 'lm');
}

export function drawTimeline(g, st, x0, x1, y0, y1, k = 1) {
  // mission-style timeline: progress rail, shot segments, event nodes (filled once passed)
  const { sol, i } = st;
  const t = st.tNow ?? sol.t[i], T = sol.nf / sol.fps, sid = sol.shot[i];
  g.rect(x0, y0, x1, y1, BG, 120);
  const TX = tv => x0 + 10 * k + tv / T * (x1 - x0 - 20 * k);
  const by = y0 + (y1 - y0) * 0.56;
  for (const s of sol.shots) {
    const a = (s.f0 - 1) / sol.fps, b = s.f1 / sol.fps, cur = s.id === sid;
    g.line([[TX(a) + 3, by], [TX(b) - 3, by]], cur ? SHOT_COL[s.id] : WH, cur ? 200 : 60, 1.4);
    g.text(TX(a) + 4 * k, y0 + 7 * k, `SH0${s.id}  ${s.name}  ·  ${s.lens}MM`, 'lbl', 11.5 * k, cur ? WH : DM, cur ? 240 : 140, 'lm');
  }
  g.line([[TX(0), by], [TX(t), by]], WH, 255, 2.4 * k);
  for (const c of sol.cuts) g.line([[TX(c), by - 8 * k], [TX(c), by + 8 * k]], AM, 220, 1.4);
  sol.events.forEach(([te, name], j) => {
    const x = TX(te), past = te <= t, active = past && t < te + 0.6;
    g.circle(x, by, (active ? 5.5 : 4) * k, active ? AM : WH, past ? 255 : 130, past ? (active ? AM : WH) : BG, 255, 1.2);
    g.text(x, by + 9 * k, `E${String(j + 1).padStart(2, '0')}`, 'mono', 8.5 * k, active ? AM : past ? WH : DM, past ? 230 : 150, 'ma');
  });
  const x = TX(t);
  g.circle(x, by, 8.5 * k, WH, 255, null, 255, 1.4);
  g.circle(x, by, 2.6 * k, null, 255, WH);
  g.text(x1 - 10 * k, y0 + 7 * k, `T+ ${tc(t)}`, 'mono', 11 * k, WH, 235, 'rm');
}

export function depthBar(g, st, x0, x1, by, k = 1) {
  const { sol, i, L } = st;
  const lg = Math.log10;
  const dx = d => x0 + (lg(Math.max(d, 0.25)) - lg(0.25)) / (lg(8) - lg(0.25)) * (x1 - x0);
  g.line([[x0, by], [x1, by]], DM, 160, 1);
  for (const m of [0.25, 0.5, 1, 2, 4, 8]) {
    g.line([[dx(m), by - 4 * k], [dx(m), by + 4 * k]], DM, 200, 1);
    g.text(dx(m), by + 8 * k, `${m}m`, 'mono', 10.5 * k, DM, 210, 'ma');
  }
  g.rect(dx(L.near), by - 9 * k, Math.max(dx(L.far), dx(L.near) + 2), by + 9 * k, CY, 90, CY, 220);
  g.line([[dx(L.focus), by - 15 * k], [dx(L.focus), by + 15 * k]], WH, 255, 2);
  const marks = [['eye', VI, 'EYE'], ['claw_L', AM, 'CLAW'], ['pod', PU, 'POD']].map(([key, col, lab]) => {
    const w = sol.world[key][i], p = L.posB;
    return [dx(Math.hypot(w[0] - p[0], w[1] - p[1], w[2] - p[2])), col, lab];
  }).sort((a, b) => a[0] - b[0]);
  const cl = [];
  for (const m of marks) {
    g.poly([[m[0], by - 12 * k], [m[0] - 5 * k, by - 21 * k], [m[0] + 5 * k, by - 21 * k]], m[1], 230);
    if (cl.length && m[0] - cl[cl.length - 1].at(-1)[0] < 34 * k) cl[cl.length - 1].push(m); else cl.push([m]);
  }
  for (const c of cl) {
    const ws = c.map(m => g.tw(m[2], 'mono', 10 * k));
    const tot = ws.reduce((a, b) => a + b, 0) + 8 * k * (c.length - 1);
    let lx = c.reduce((a, m) => a + m[0], 0) / c.length - tot / 2;
    c.forEach((m, j) => { g.text(lx, by - 24 * k, m[2], 'mono', 10 * k, m[1], 220, 'ld'); lx += ws[j] + 8 * k; });
  }
}

export function eventLog(g, st, x0, y2, n = 6, k = 1) {
  const { sol, i } = st;
  const t = sol.t[i], ev = sol.events;
  const k0 = Math.max(0, Math.min(ev.length - n, ev.filter(e => e[0] <= t).length - 2));
  ev.slice(k0, k0 + n).forEach(([te, name], j) => {
    const past = te <= t, active = te <= t && t < te + 0.6;
    const col = active ? AM : past ? WH : DM, my = y2 + 50 * k + j * 20 * k;
    if (active) g.poly([[x0 + 15 * k, my - 6 * k], [x0 + 15 * k, my + 6 * k], [x0 + 25 * k, my]], AM, 255);
    else if (past) g.rect(x0 + 16 * k, my - 4 * k, x0 + 24 * k, my + 4 * k, WH, 220);
    else g.circle(x0 + 20 * k, my, 3.5 * k, DM, 200, null, 255, 1.2);
    g.text(x0 + 34 * k, y2 + 42 * k + j * 20 * k, `E${String(k0 + j + 1).padStart(2, '0')}  ${fx(te, 2, 5)}s  ${name}`, 'mono', 13 * k, col, past ? 240 : 150);
  });
}

function drawLeft(g, st) {
  const { sol, i, L } = st;
  const t = sol.t[i];
  const x0 = 40, x1 = 470, y0 = 232;
  g.panel(x0, y0, x1, y0 + 260, 'OPTICS  ·  THIN-LENS MODEL  ·  LIVE', 120);
  const rows = [`FOCAL   ${fx(L.lens, 1, 5)} mm     APERTURE   f/${fx(L.N, 1)}`,
    `FOCUS   ${fx(L.focus, 3, 6)} m    HYPERFOCAL ${fx(L.hyper, 1, 5)} m`,
    `NEAR    ${fx(L.near, 3, 6)} m    FAR        ${fx(L.far, 3, 6)} m`,
    `DOF     ${fx((L.far - L.near) * 1000, 1, 6)} mm   CoC(eye)  ${fx(L.coc, 1, 6)} µm`,
    `FOV H ${fx(L.hf, 1, 4)}°  V ${fx(L.vf, 1, 4)}°   SENSOR 36.0×15.4`];
  rows.forEach((r, j) => g.text(x0 + 14, y0 + 42 + j * 21, r, 'mono', 14, WH, 225));
  depthBar(g, st, x0 + 22, x1 - 22, y0 + 190);
  const rack = (t >= 1.42 && t <= 1.9) || (t >= 4.95 && t <= 5.44);
  const tgt = { 1: t < 1.42 ? 'CLAW' : 'EYE', 2: (t >= 4.95 && t <= 5.44) ? 'RIDGE L4' : 'PLATE L1', 3: 'EYE' }[sol.shot[i]];
  g.circle(x0 + 20, y0 + 232, 4, null, 255, rack ? AM : CY);
  g.text(x0 + 30, y0 + 232, `${rack ? 'RACKING FOCUS ···' : 'FOCUS LOCKED'}   AF TARGET: ${tgt}`, 'lbl', 14, rack ? AM : CY, 240, 'lm');
  const y1 = y0 + 274;
  g.panel(x0, y1, x1, y1 + 200, 'CAMERA SOLVE  ·  6-DOF', 120);
  const p = L.posB;
  const rows2 = [`T    x${sg(p[0], 3, 7)}  y${sg(p[1], 3, 7)}  z${sg(p[2], 3, 7)}`,
    `R    pan ${sg(L.pan, 1, 7)}°   tilt ${sg(L.tilt, 1, 6)}°`,
    `|v|  ${fx(sol.speed[i], 2, 5)} m/s     |a|  ${fx(sol.acc[i], 1, 6)} m/s²`,
    `ω    ${fx(sol.omega[i], 1, 6)} °/s    Δs   ${fx(sol.arclen[i], 3, 6)} m`,
    `SOLVE  OK   reproj ${fx(sol.reproj[i], 2)}px   KF ${String(i + 1).padStart(3, '0')}`];
  rows2.forEach((r, j) => g.text(x0 + 14, y1 + 42 + j * 21, r, 'mono', 14, WH, 225));
  const vb = Math.min(1, sol.speed[i] / 5);
  g.rect(x0 + 14, y1 + 154, x1 - 14, y1 + 164, null, 255, DM, 140);
  g.rect(x0 + 14, y1 + 154, x0 + 14 + (x1 - x0 - 28) * vb, y1 + 164, vb > 0.55 ? AM : CY, 200);
  g.text(x0 + 14, y1 + 172, 'VELOCITY ENVELOPE  0 — 5 m/s', 'mono', 10.5, DM, 220);
  const y2 = y1 + 214;
  g.panel(x0, y2, x1, 858, 'EVENT LOG', 120);
  eventLog(g, st, x0, y2, 6);
}

export function graphDefs(sol, i) {
  return [['CAMERA SPEED |v|', 'm/s', [sol.speed], 0, 5.5, fx(sol.speed[i], 2), [CY]],
    ['FOCUS DISTANCE s_f  +  DOF', 'm', [sol.focus], 0, 3.2, fx(sol.focus[i], 3), [WH]],
    ['ANGULAR VELOCITY ω', '°/s', [sol.omega], 0, sol.omax, fx(sol.omega[i], 1), [AM]],
    ['PLATE OPENING θ(t)  ·  FIBER λ', 'rad', [...sol.plates, sol.lam3], 0, 1.15, fx(sol.pmax[i], 2), [...Array(8).fill(CY), RD]],
    ['ACCELERATION |a|  ·  JERK', 'm/s²', [sol.acc], 0, 30, fx(sol.acc[i], 1), [PU]],
    ['EYE DILATION  ·  RESPIRATION', '×', [sol.eye_scale, sol.breathS], 0.85, 1.52, fx(sol.eye_scale[i], 2), [VI, CY]]];
}
export const graphCount = w => (w >= 1150 ? 6 : w >= 700 ? 4 : 3);

export function drawGraph(g, sol, i, gi, x0, y0, x1, y1, bgA = 115, tNow = null) {
  const t = tNow ?? sol.t[i], T = sol.nf / sol.fps;
  const [title, unit, series, lo, hi, cur, cols] = graphDefs(sol, i)[gi];
  g.rect(x0, y0, x1, y1, BG, bgA);
  g.line([[x0, y0], [x0 + 14, y0]], WH, 220, 1.4);
  g.line([[x0, y0], [x0, y0 + 14]], WH, 220, 1.4);
  const val = `${cur} ${unit}`, room = x1 - x0 - 30 - g.tw(val, 'monob', 14);
  let ttl = title;                                   // narrow panels: drop the " · subtitle", then ellipsize
  if (g.tw(ttl, 'lbl', 13) > room) ttl = ttl.split('  ·  ')[0].split(' · ')[0];
  while (ttl.length > 4 && g.tw(ttl, 'lbl', 13) > room) ttl = ttl.slice(0, -2) + '…';
  g.text(x0 + 10, y0 + 6, ttl, 'lbl', 13, WH, 215);
  g.text(x1 - 10, y0 + 5, val, 'monob', 14, cols[0], 250, 'ra');
  const px0 = x0 + 8, px1 = x1 - 8, py0 = y0 + 28, py1 = y1 - 8;
  const X = tv => px0 + tv / T * (px1 - px0);
  const Y = v => py1 - (Math.min(Math.max(v, lo), hi) - lo) / (hi - lo) * (py1 - py0);
  for (let j = 1; j < 4; j++) { const yy = py0 + (py1 - py0) * j / 4; g.line([[px0, yy], [px1, yy]], WH, 14, 1); }
  for (const c of sol.cuts) g.dline([X(c), py0], [X(c), py1], AM, 130, 1, 3, 3);
  const tt = sol.t;
  if (gi === 1) for (const s of sol.shots) {
    const top = [], bot = [];
    for (let j = s.f0 - 1; j < s.f1; j++) { top.push([X(tt[j]), Y(sol.far[j])]); bot.unshift([X(tt[j]), Y(sol.near[j])]); }
    g.poly([...top, ...bot], CY, 60);
  }
  series.forEach((ser, sk) => {
    const col = cols[sk];
    for (const s of sol.shots) {
      const pts = [];
      for (let j = s.f0 - 1; j < s.f1; j++) pts.push([X(tt[j]), Y(ser[j])]);
      g.line(pts, col, gi === 3 && sk < 8 ? 70 : 90, 1);
      const done = pts.slice(0, Math.max(0, Math.min(s.f1, i + 1) - (s.f0 - 1)));
      if (done.length > 1) g.line(done, col, gi === 3 && sk < 8 ? 170 : 255, gi === 3 ? 1.4 : 1.8);
    }
  });
  g.line([[X(t), py0 - 2], [X(t), py1]], WH, 220, 1.2);
  g.circle(X(t), Y(gi !== 3 ? series[0][i] : sol.pmax[i]), 3.5, null, 255, WH);
  return { px0, px1, T };
}

function drawMinimap(g, st, x0 = 2000, y0 = 34, x1 = 2480, y1 = 356) {
  const { sol, i, L } = st;
  const s_ = 66, mcx = -1.05, mcy = -1.35;
  const wmap = (x, y) => [(x0 + x1) / 2 - 40 + (x - mcx) * s_, (y0 + y1) / 2 + 14 - (y - mcy) * s_];
  g.panel(x0, y0, x1, y1, 'PLAN VIEW  ·  XY  ·  GRID 0.5 m', 130);
  const gx0 = x0 + 10, gx1 = x1 - 96, gy0 = y0 + 38, gy1 = y1 - 10;
  for (let j = -12; j <= 12; j++) {
    const gx = wmap(mcx + j * 0.5, 0)[0];
    if (gx > gx0 && gx < gx1) g.line([[gx, gy0], [gx, gy1]], CY, j % 2 ? 22 : 40, 1);
    const gy = wmap(0, mcy + j * 0.5)[1];
    if (gy > gy0 && gy < gy1) g.line([[gx0, gy], [gx1, gy]], CY, j % 2 ? 22 : 40, 1);
  }
  const [tx, ty] = wmap(0, 0);
  g.circle(tx, ty, sol.tree.r * s_, DM, 200, [30, 36, 40], 200, 1.4);
  g.text(tx, ty, 'TREE', 'lbl', 12, DM, 220, 'mm');
  const sid = sol.shot[i];
  for (const s of sol.shots) {
    const pts = [];
    for (let j = s.f0 - 1; j < s.f1; j++) pts.push(wmap(sol.cam[j][0], sol.cam[j][1]));
    const cur = s.id === sid;
    g.line(pts, SHOT_COL[s.id], cur ? 120 : 55, 1.2);
    if (cur) g.line(pts.slice(0, i + 2 - s.f0), SHOT_COL[s.id], 255, 2.2);
    g.text(pts[0][0] + 4, pts[0][1] - 4, `SH0${s.id}`, 'lbl', 12, SHOT_COL[s.id], cur ? 200 : 110, 'ld');
  }
  const pel = [];
  for (let j = 0; j <= i; j++) pel.push(wmap(sol.pelvis[j][0], sol.pelvis[j][1]));
  g.line(pel, VI, 160, 1.2);
  const [px, py] = wmap(sol.pelvis[i][0], sol.pelvis[i][1]), yaw = sol.yaw[i];
  g.circle(px, py, 5, null, 255, VI);
  g.line([[px, py], [px - Math.sin(yaw) * 22, py - Math.cos(yaw) * 22]], VI, 255, 2);
  const [cx, cy] = wmap(L.posB[0], L.posB[1]);
  const f = L.fwdB, fl = Math.hypot(f[0], f[1]) || 1, ffx = f[0] / fl, ffy = f[1] / fl;
  const hf = Math.atan(18 / L.lens);
  const tri = [[cx, cy]];
  for (const a of [-hf, hf]) {
    const ca = Math.cos(a), sa = Math.sin(a);
    tri.push([cx + (ffx * ca - ffy * sa) * 0.95 * s_, cy - (ffx * sa + ffy * ca) * 0.95 * s_]);
  }
  g.poly(tri, SHOT_COL[sid], 55);
  g.line([tri[0], tri[1]], SHOT_COL[sid], 200, 1.2);
  g.line([tri[0], tri[2]], SHOT_COL[sid], 200, 1.2);
  g.circle(cx, cy, 5, null, 255, WH);
  const fp = wmap(sol.fpt[i][0], sol.fpt[i][1]);
  g.dline([cx, cy], fp, WH, 130, 1, 4, 4);
  const lx = x1 - 88;
  g.text(lx, y0 + 44, 'LEGEND', 'lbl', 12, DM, 220);
  [[CY, 'CAM SH01'], [AM, 'CAM SH02'], [VI, 'CAM SH03']].forEach(([c, s], j) => {
    g.line([[lx, y0 + 70 + j * 18], [lx + 14, y0 + 70 + j * 18]], c, 255, 2);
    g.text(lx + 19, y0 + 70 + j * 18, s, 'mono', 11, WH, 210, 'lm');
  });
  const p = L.posB;
  g.text(lx, y0 + 156, `X ${sg(p[0], 2)}`, 'mono', 12, CY, 230);
  g.text(lx, y0 + 172, `Y ${sg(p[1], 2)}`, 'mono', 12, CY, 230);
  g.text(lx, y0 + 188, `Z ${sg(p[2], 2)}`, 'mono', 12, CY, 230);
  g.text(lx, y0 + 212, 'HFOV', 'mono', 11, DM, 220);
  g.text(lx, y0 + 226, `${fx(L.hf, 1)}°`, 'mono', 13, WH, 240);
}

// ------------------------------------------------------------------ entry
export function drawCameraHUD(ctx, cssW, cssH, st) {
  const s = cssW / W;
  const g = new G(ctx, s, 0, 0);
  if (st.full) {
    drawTitle(g, st);
    drawGuides(g);
    drawBanner(g, st);
    drawSkeleton(g, st, st.proj, 1, 0.75);
    drawTrackCloud(g, st, 1, [480, 1990], [230, 860]);
    drawTrackers(g, st, 1, [480, 1990], [20, H * 0.8], 140);
    drawLeft(g, st);
    drawMinimap(g, st);
    if (st.gizmo) drawGizmo(g, 545, 805, 36, st.gizmo, 1);
    drawGauges(g, st, 1660, 790, 46, 118, 1);
    drawBrand(g, 2480, 17, 1, 225);
    const gw = (2480 - 40 - 5 * 14) / 6;
    for (let k = 0; k < 6; k++) drawGraph(g, st.sol, st.i, k, 40 + k * (gw + 14), 880, 40 + k * (gw + 14) + gw, 990, 115, st.tNow);
    drawTimeline(g, st, 40, 2480, 1002, 1046);
  } else {
    const k = Math.min(1.9, Math.max(1, 1500 / Math.max(cssW, 1)));
    drawTitle(g, st, k * 0.82);
    drawGuides(g, k);
    drawBanner(g, st, 60 * k, k * 0.85);
    drawSkeleton(g, st, st.proj, k * 0.85, 0.75);
    drawTrackCloud(g, st, k * 0.85, [20, W - 20], [250 * k, H - 90 * k]);
    drawTrackers(g, st, k * 0.85, [20, W - 20], [20, H - 170 * k], 60 * k + 40 * k);
    if (st.gizmo) drawGizmo(g, W - 90 * k, H - 150 * k, 34 * k, st.gizmo, k * 0.85);
    drawGauges(g, st, 90 * k, H - 160 * k, 38 * k, 105 * k, k * 0.85);
    drawBrand(g, W - 40 * k, 120 * k, k * 0.85, 210);
    const { L, sol, i } = st;
    const rows = [`FOCUS ${fx(L.focus, 3, 6)} m   DOF ${fx((L.far - L.near) * 1000, 1, 6)} mm`,
      `NEAR  ${fx(L.near, 3, 6)} m   FAR ${fx(L.far, 3, 6)} m`,
      `CoC(eye) ${fx(L.coc, 1, 7)} µm   |v| ${fx(sol.speed[i], 2, 4)} m/s`];
    rows.forEach((r, j) => g.text(W - 40 * k, 40 * k + j * 22 * k, r, 'mono', 15 * k * 0.82, j ? WH : CY, 235, 'ra'));
    drawTimeline(g, st, 30 * k, W - 30 * k, H - 64 * k, H - 16 * k, k * 0.9);
  }
}

export function drawWitnessHUD(ctx, cssW, cssH, st) {
  const g = new G(ctx, 1, 0, 0);
  const { sol, i, L } = st;
  drawSkeleton(g, st, st.projFree, 1, 0.9);
  drawTrackCloud(g, st, 0.8, [0, cssW], [0, cssH], false);
  for (let f = 0; f < sol.nf; f += 12) {
    const p = st.projFree(sol.cam[f]);
    if (p) { g.circle(p[0], p[1], 2.5, null, 255, SHOT_COL[sol.shot[f]]); g.text(p[0] + 5, p[1] + 4, `F${String(f + 1).padStart(3, '0')}`, 'mono', 9.5, DM, 200, 'lt'); }
  }
  if (st.gizmo) drawGizmo(g, cssW - 60, cssH - 70, 30, st.gizmo, 0.9);
  drawBrand(g, cssW - 16, 18, 0.9, 210);
  g.text(16, 16, 'WITNESS  ·  REAL-TIME 3D  ·  ORBIT: drag   PAN: right-drag   ZOOM: wheel', 'lbl', 15, WH, 240);
  g.text(16, 38, `ACTIVE ${L.name}   T(${sg(L.posB[0], 2)}, ${sg(L.posB[1], 2)}, ${sg(L.posB[2], 2)})   s_f ${fx(L.focus, 3)} m   F ${String(i + 1).padStart(4, '0')}`, 'mono', 12, WH, 220);
  for (const s of sol.shots) {
    const p = st.projFree(sol.cam[s.f0 - 1]);
    if (p) g.text(p[0] + 8, p[1] - 6, `SH0${s.id} · ${s.lens}mm`, 'lbl', 14, SHOT_COL[s.id], 235, 'ld');
  }
  const pc = st.projFree(sol.cam[i]);
  if (pc) g.text(pc[0] + 10, pc[1] + 10, L.name, 'mono', 11, WH, 230, 'lt');
  for (const [key, c, lab] of [['eye', VI, 'EYE'], ['pod', PU, 'POD'], ['claw_L', AM, 'CLAW']]) {
    const p = st.projFree(sol.world[key][i]);
    if (p) g.text(p[0] + 8, p[1] + 8, lab, 'mono', 11, c, 225, 'lt');
  }
  const ly = cssH - 64;
  [[CY, 'CAM SH01 PATH'], [AM, 'CAM SH02 PATH'], [VI, 'CAM SH03 PATH  ·  SUBJECT TRAIL']].forEach(([c, s], j) => {
    g.line([[16, ly + j * 17], [34, ly + j * 17]], c, 255, 2.5);
    g.text(42, ly + j * 17, s, 'mono', 11, WH, 215, 'lm');
  });
}

// ------------------------------------------------------------------ v2 overlays
const BONES = [['crown', 'head'], ['head', 'eye'], ['head', 'chest'], ['chest', 'pelvis'], ['chest', 'knuck_L'], ['knuck_L', 'claw_L'],
  ['chest', 'pod'], ['chest', 'plate_L1'], ['plate_L1', 'plate_L4'], ['pelvis', 'plate_L4']];
const JLAB = { crown: 'J_CROWN', head: 'J_HEAD', eye: 'J_EYE', chest: 'J_SPINE_03', pelvis: 'J_ROOT', knuck_L: 'IK_ARM.L',
  claw_L: 'EFF_CLAW.L', pod: 'J_POD.R', plate_L1: 'J_PLATE_L1', plate_L4: 'J_RIDGE_L4' };

/** IK rig overlay: bones between the solved joints, projected through the active view. */
export function drawSkeleton(g, st, proj, k = 1, op = 1) {
  const pts = {};
  for (const key of Object.keys(JLAB)) pts[key] = proj(st.P(key === 'pelvis' ? st.sol.pelvis : st.sol.world[key]));
  for (const [a, b] of BONES) {
    const p = pts[a], q = pts[b];
    if (!p || !q) continue;
    g.line([[p[0], p[1]], [q[0], q[1]]], [0, 0, 0], 120 * op, 3.4 * k);
    g.line([[p[0], p[1]], [q[0], q[1]]], WH, 170 * op, 1.1 * k);
  }
  let j = 0;
  for (const [key, p] of Object.entries(pts)) {
    if (!p) continue;
    g.circle(p[0], p[1], 5.5 * k, WH, 230 * op, [8, 8, 10], 170 * op, 1.2);
    g.circle(p[0], p[1], 1.8 * k, null, 255, VI, 255 * op);
    if (j++ % 2 === 0) g.text(p[0] + 9 * k, p[1] - 7 * k, JLAB[key], 'mono', 10 * k, WH, 175 * op, 'ld');
  }
}

/** Matchmove-style 2D feature tracks: crosses, short motion trails, IDs; colour = solve quality. */
export function drawTrackCloud(g, st, k = 1, xlim = [0, W], ylim = [0, H], trails = true) {
  const T = st.tracks;
  if (!T) return;
  const s = 4.2 * k;
  for (const p of T.pts) {
    if (!p.face || p.x < xlim[0] || p.x > xlim[1] || p.y < ylim[0] || p.y > ylim[1]) continue;
    const col = p.q < 0.06 ? RD : p.q < 0.2 ? AM : TG;
    if (trails && p.hist.length > 1) g.line([...p.hist, [p.x, p.y]], col, 75, 1);
    g.line([[p.x - s, p.y], [p.x + s, p.y]], col, 215, 1.1);
    g.line([[p.x, p.y - s], [p.x, p.y + s]], col, 215, 1.1);
    if (p.id % 9 === 0) g.text(p.x + 6 * k, p.y - 5 * k, `T${String(p.id).padStart(3, '0')}  ${fx(p.e, 2)}`, 'mono', 9.5 * k, col, 165, 'ld');
  }
}

/** View-orientation gizmo (world axes as seen from the active camera). */
export function drawGizmo(g, cx, cy, r, ax, k = 1) {
  g.circle(cx, cy, r + 10 * k, WH, 70, BG, 130, 1);
  for (const [x, y, z, lab, col] of [...ax].sort((a, b) => a[2] - b[2])) {
    const ex = cx + x * r, ey = cy + y * r, a = z < 0 ? 110 : 255;
    g.line([[cx, cy], [ex, ey]], col, a, 1.8 * k);
    g.circle(ex, ey, 7.5 * k, null, 255, col, a);
    g.text(ex, ey + 0.5 * k, lab, 'lbl', 10 * k, BG, 255, 'mm');
  }
  g.circle(cx, cy, 2 * k, null, 255, WH);
}

/** Telemetry dial (270° sweep): thin track, live arc, big readout. */
export function drawGauge(g, cx, cy, r, v, vmax, title, unit, dec, k = 1, col = WH) {
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, f = Math.max(0, Math.min(1, v / vmax));
  g.arc(cx, cy, r, a0, a1, WH, 45, 2.2 * k);
  for (let j = 0; j <= 10; j++) {
    const a = a0 + (a1 - a0) * j / 10, c = Math.cos(a), sn = Math.sin(a), L = j % 5 ? 4 : 8;
    g.line([[cx + c * (r + 5 * k), cy + sn * (r + 5 * k)], [cx + c * (r + (5 + L) * k), cy + sn * (r + (5 + L) * k)]], WH, j % 5 ? 70 : 150, 1);
  }
  if (f > 0.002) g.arc(cx, cy, r, a0, a0 + (a1 - a0) * f, col, 255, 2.6 * k);
  const ea = a0 + (a1 - a0) * f;
  g.circle(cx + Math.cos(ea) * r, cy + Math.sin(ea) * r, 3.2 * k, null, 255, col);
  g.text(cx, cy - 3 * k, fx(v, dec), 'lbl', 25 * k, WH, 250, 'mm');
  g.text(cx, cy + 17 * k, unit, 'mono', 10 * k, DM, 230, 'mm');
  g.text(cx, cy + r + 18 * k, title, 'lbl', 11.5 * k, WH, 215, 'mm');
}

export function drawGauges(g, st, cx0, cy, r, gap, k = 1) {
  const { sol, i, L } = st;
  drawGauge(g, cx0, cy, r, sol.speed[i], 6, 'CAM SPEED', 'M/S', 2, k, CY);
  drawGauge(g, cx0 + gap, cy, r, L.focus, 3.2, 'FOCUS', 'M', 3, k, WH);
  drawGauge(g, cx0 + 2 * gap, cy, r, Math.min(sol.omega[i], 99.9), 100, 'ANG VEL', '°/S', 1, k, AM);
}

/** Brand mark: ring with a pulse line, then the tracked wordmark. */
export function drawBrand(g, x, y, k = 1, a = 230, anchor = 'r') {
  const word = 'A I C A N F E E L', ww = g.tw(word, 'lbl', 13 * k), r = 8 * k;
  const x0 = anchor === 'r' ? x - ww - 2 * r - 10 * k : x;
  const cx = x0 + r, cy = y;
  g.circle(cx, cy, r, WH, a, null, 255, 1.3);
  g.line([[cx - r * 0.8, cy], [cx - r * 0.3, cy], [cx - r * 0.1, cy - r * 0.6], [cx + r * 0.15, cy + r * 0.55], [cx + r * 0.35, cy], [cx + r * 0.8, cy]], WH, a, 1.3);
  g.text(cx + r + 9 * k, cy + 0.5 * k, word, 'lbl', 13 * k, WH, a, 'lm');
}

// ------------------------------------------------------------------ scopes (computed from the rendered frame)
const _wcv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const _vcv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let _wimg = null, _vimg = null;
const VEC_TARGETS = [['R', [0.75, 0, 0]], ['MG', [0.75, 0, 0.75]], ['B', [0, 0, 0.75]], ['CY', [0, 0.75, 0.75]], ['G', [0, 0.75, 0]], ['YL', [0.75, 0.75, 0]]]
  .map(([n, [r, gg, b]]) => { const y = 0.2126 * r + 0.7152 * gg + 0.0722 * b; return [n, (b - y) / 1.8556, (r - y) / 1.5748]; });

export function drawScopes(ctx, cssW, cssH, sc) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const g = new G(ctx, 1, 0, 0, false);
  const pad = 10, top = 24, bot = cssH - 22, hh = bot - top;
  const vw = Math.min(hh, (cssW - 3 * pad) * 0.42), ww = cssW - 3 * pad - vw;
  g.text(pad, 7, 'LUMA WAVEFORM  ·  IRE', 'lbl', 11, WH, 220);
  g.text(2 * pad + ww, 7, 'VECTORSCOPE  ·  ×2', 'lbl', 11, WH, 220);
  g.rect(pad, top, pad + ww, bot, [0, 0, 0], 255, WH, 40);
  for (const v of [0, 25, 50, 75, 100]) {
    const y = bot - v / 100 * hh;
    g.line([[pad, y], [pad + ww, y]], WH, v % 50 ? 22 : 40, 1);
    g.text(pad + 3, y - 1, `${v}`, 'mono', 8.5, DM, 200, 'ld');
  }
  const vcx = 2 * pad + ww + vw / 2, vcy = top + hh / 2, vr = vw / 2 - 2;
  g.circle(vcx, vcy, vr, WH, 45, [0, 0, 0], 255, 1);
  g.circle(vcx, vcy, vr * 0.5, WH, 18, null, 255, 1);
  g.line([[vcx - vr, vcy], [vcx + vr, vcy]], WH, 22, 1); g.line([[vcx, vcy - vr], [vcx, vcy + vr]], WH, 22, 1);
  const sk = 123 * Math.PI / 180;
  g.line([[vcx, vcy], [vcx + Math.cos(sk) * vr, vcy - Math.sin(sk) * vr]], AM, 90, 1);
  if (!sc) return;
  if (!_wimg) { _wcv.width = 160; _wcv.height = 64; _wimg = _wcv.getContext('2d').createImageData(160, 64); _vcv.width = 72; _vcv.height = 72; _vimg = _vcv.getContext('2d').createImageData(72, 72); }
  const wd = _wimg.data, wm = sc.waveMax * 0.22 || 1;
  for (let x = 0; x < 160; x++) for (let l = 0; l < 64; l++) {
    const v = Math.min(1, sc.wave[x * 64 + l] / wm), o = ((63 - l) * 160 + x) * 4;
    wd[o] = 130; wd[o + 1] = 245; wd[o + 2] = 185; wd[o + 3] = v > 0 ? 40 + 215 * v : 0;
  }
  _wcv.getContext('2d').putImageData(_wimg, 0, 0);
  const vd = _vimg.data, vm = sc.vecMax * 0.18 || 1;
  for (let j = 0; j < 72 * 72; j++) { const v = Math.min(1, sc.vec[j] / vm), o = j * 4; vd[o] = 205; vd[o + 1] = 190; vd[o + 2] = 255; vd[o + 3] = v > 0 ? 50 + 205 * v : 0; }
  _vcv.getContext('2d').putImageData(_vimg, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(_wcv, pad, top, ww, hh);
  ctx.save(); ctx.beginPath(); ctx.arc(vcx, vcy, vr, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(_vcv, vcx - vr, vcy - vr, vr * 2, vr * 2); ctx.restore();
  for (const [n, cb, cr] of VEC_TARGETS) {
    const px = vcx + cb * 2 * vr * 1.2, py = vcy - cr * 2 * vr * 1.2;
    g.rect(px - 4, py - 4, px + 4, py + 4, null, 255, WH, 120);
    g.text(px + 6, py, n, 'mono', 8, DM, 210, 'lm');
  }
  const s = sc.stats;
  g.text(pad, cssH - 7, `LUMA μ ${fx(s.mean, 3)}  σ ${fx(s.std, 3)}   CLIP ${fx(s.clip, 2)}%   SAT ${fx(s.sat, 3)}   HUE ${fx(s.hue, 0)}°`, 'mono', 10, WH, 210, 'ls');
}
