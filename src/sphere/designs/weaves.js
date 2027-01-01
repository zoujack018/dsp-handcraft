// 编织和星纹：一根压一根的藤球、竹篓，叠方块、魔方、折纸星、宝石、藻井、七宝，还有松塔。
// 带子和折面都分明暗，平平一层也看得出凹凸；球里多半藏一颗亮的芯
import { add, angle, cross, dot, gap, latOf, lift, mul, RAD, spin, sub, turn, unit } from '../vec.js';
import { Sheet } from '../sheet.js';
import * as M from '../motifs.js';
import { AXES, halves, plain, range } from '../kit.js';
import { byLight, chosen, trim } from '../colors.js';

const { SOLIDS, ambo, dual, facesOf, geodesic, links, truncate } = M.meshes;
const line = 'line', NEAR = Math.cos(4.15 * RAD), HALF_SKY = M.meshes.sunflower(500).slice(0, 250);
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));

/** 带明暗的上色：色号的整数是第几色，小数是多亮（.5 是原色，小了暗、大了发白） */
const lit = (p) => (c) => {
  if (c === 'line') return [...p.line, 255];
  // 太暗的颜色掺一点框架色，不然分不出明暗；玩家挑的不掺
  const raw = p.tones[Math.floor(c) % 3], t = chosen(p, raw) ? raw : mix(raw, trim(p), Math.max(0, 0.3 - Math.max(...raw) / 400)), k = c - Math.floor(c);
  return [...(k < 0.5 ? mix(mul(t, 0.12), t, k * 2) : mix(t, [255, 255, 255], (k - 0.5) * 1.5)), 255];
};
/** 同 lit，色号从暗到亮排：0 最深，2 最浅 */
const ranked = (p) => lit({ ...p, tones: byLight(p) });
/** 从暗到亮连着变：壳的颜色写 0～1 */
const ramp = (p) => {
  const c = byLight(p);
  return (t) => { if (t === 'line') return [...p.line, 255]; const x = Math.max(0, Math.min(1, t)) * (c.length - 1), i = Math.min(c.length - 2, Math.floor(x)); return [...mix(c[i], c[i + 1], x - i), 255]; };
};
/** 转一转，让两头正好落在洞里：要的应力等级低一两级，样子不变（转掉的由层的朝向补回来） */
function settle(s) {
  const P = s.nodes.map((n) => n.p), high = (a) => P.reduce((m, p) => Math.max(m, Math.abs(dot(p, a))), 0);
  let best = { a: [0, 1, 0], h: high([0, 1, 0]) - 1e-3 };
  for (const a of HALF_SKY) { const h = high(a); if (h < best.h) best = { a, h }; }
  for (let step = 0.05; step > 1e-3; step *= 0.6) for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const a = unit(add(best.a, mul(d, step))), h = high(a); if (h < best.h) best = { a, h }; }
  const rot = lift(best.a), back = [-rot[0], -rot[1], -rot[2], rot[3]], out = new Sheet();
  s.nodes.forEach(({ p, color }) => out.node(turn(back, p), color));
  s.frames.forEach((f) => out.line(f.a, f.b, f));
  out.shells = s.shells;
  return { sheet: out, rot };
}

/** 一样大的圆圈，圆心在 axes，半径 far 度：每圈和别的圈碰在哪儿 */
function circles(axes, far) {
  const c = Math.cos(far * RAD), out = axes.map(() => []);
  let x = 0;
  axes.forEach((a, i) => axes.forEach((b, j) => {
    if (j <= i || dot(a, b) < -1 + 1e-6) return;
    const s = mul(add(a, b), c / (1 + dot(a, b))), n = cross(a, b), h = 1 - dot(s, s);
    if (h < 1e-3) return;
    for (const side of [1, -1]) { const p = unit(add(s, mul(unit(n), side * Math.sqrt(h)))); out[i].push({ p, x }); out[j].push({ p, x: x++ }); }
  }));
  return out.map((stops, i) => {
    const a = axes[i], u = unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(a, u), way = (p) => Math.atan2(dot(p, w), dot(p, u));
    return { closed: true, stops: stops.sort((s, t) => way(s.p) - way(t.p)).map((s) => ({ ...s, d: unit(cross(a, s.p)) })) };
  });
}
/** 网的每条边中间一个交叉，绳子到了交叉就一直往前走：什么网都能编 */
function strands(mesh) {
  const m = ambo(mesh), { around } = links(m), P = m.points, done = new Set(), out = [];
  const next = around.map((fs, v) => fs.map((f) => { const x = m.faces[f]; return x[(x.indexOf(v) + 1) % x.length]; }));
  P.forEach((_, v0) => [0, 1].forEach((i0) => {
    const stops = [];
    let v = v0, i = i0;
    while (!done.has(`${v},${i % 2}`)) {
      done.add(`${v},${i % 2}`);
      const to = sub(P[next[v][i]], P[next[v][(i + 2) % 4]]);
      stops.push({ p: P[v], x: v, d: unit(sub(to, mul(P[v], dot(to, P[v])))) });
      const w = next[v][i];
      i = (next[w].indexOf(v) + 2) % 4; v = w;
    }
    if (stops.length) out.push({ closed: true, stops });
  }));
  return out;
}
/**
 * 编起来：每个交叉一根压着另一根，顺着一根走一上一下轮着来。half 半宽几度，
 *  tone(i) 第 i 根第几色。被压住的地方暗、拱起来的地方亮，看着就是一根一根的
 */
function weave(all, { half, step, dark, bright, tone = () => 0 }) {
  const s = new Sheet(), wide = (p) => (typeof half === 'function' ? half(p) : half) * RAD, on = new Map(), over = all.map(() => null);
  all.forEach((t, i) => t.stops.forEach((c, k) => on.set(c.x, [...(on.get(c.x) ?? []), { i, k, d: c.d }])));
  // 第一个交叉口在上还是在下，从头一根定起，碰着的一根一根跟着定
  const settleFrom = (i) => all[i].stops.forEach((c, k) => on.get(c.x).forEach((o) => { if (over[o.i] == null) { over[o.i] = (k + over[i] + 1 + o.k) % 2; settleFrom(o.i); } }));
  all.forEach((_, i) => { if (over[i] == null) { over[i] = 0; settleFrom(i); } });
  // 交叉口的一个角：在第 i 根的 side 边上、往 dir 那头
  const corner = (i, k, dir, side) => {
    const { p, x, d } = all[i].stops[k], h = wide(p), o = on.get(x).find((q) => q.i !== i || q.k !== k), across = dot(d, cross(p, o.d));
    return unit(add(p, add(mul(d, (dir * Math.tan(h)) / Math.abs(across)), mul(o.d, (side * Math.tan(h)) / dot(o.d, cross(p, d))))));
  };
  const high = (i, k) => (k + over[i]) % 2 === 0, parts = [], fixed = [], sides = [-1, 1];
  all.forEach(({ stops, closed }, i) => stops.forEach((_, k) => {
    if (!closed && k === stops.length - 1) return;
    // 这一段从一个交叉口的边到下一个的边
    const j = (k + 1) % stops.length, P = sides.map((e) => corner(i, k, 1, e)), Q = sides.map((e) => corner(i, j, -1, e));
    parts.push({ i, k, j, P, Q });
    fixed.push(...P, ...Q);
  }));
  for (const { i, k, j, P, Q } of parts) {
    const A = all[i].stops[k], B = all[i].stops[j], far = angle(A.p, B.p), c = tone(i), a = +high(i, k), b = +high(i, j);
    // 从 A 到 B 的中线：两头顺着各自的方向，中间圆滑过去
    const mid = (t) => { const u = t * t * (3 - 2 * t); return unit(add(add(mul(A.p, 1 - u), mul(B.p, u)), add(mul(A.d, t * (1 - t) ** 2 * far), mul(B.d, t * t * (t - 1) * far)))); };
    const at = (t, side) => { const p = mid(t), q = mid(t + 1e-3), n = unit(cross(p, sub(q, p))); return unit(add(mul(p, Math.cos(wide(p))), mul(n, side * Math.sin(wide(p))))); };
    const from = sides.map((_, e) => dot(P[e], A.d) / far), to = sides.map((_, e) => 1 + dot(Q[e], B.d) / far), short = (Math.min(to[0] - from[0], to[1] - from[1]) * far) / RAD;
    const rows = (n) => range(n + 1, (r) => sides.map((side, e) => (r === 0 && P[e]) || (r === n && Q[e]) || at(from[e] + ((to[e] - from[e]) * r) / n, side)));
    // 能分几小段分几小段，别和旁边的角挤着
    let n = Math.max(1, Math.floor(short / step));
    while (n > 1 && rows(n).slice(1, -1).flat().some((p) => fixed.some((q) => dot(p, q) > NEAR))) n--;
    const row = rows(n).map((q) => q.map((p) => s.node(p))), shade = (r) => c + dark + (bright - dark) * (a + ((b - a) * (r + 0.5)) / n);
    row.forEach(([l, m], r) => {
      s.line(l, m, { color: shade(Math.min(r, n - 1)) });
      if (!r) return;
      s.line(row[r - 1][0], l, { color: line }); s.line(row[r - 1][1], m, { color: line });
      s.ring([...row[r - 1], m, l], { color: shade(r - 1) });
    });
  }
  // 交叉口自己是一块
  all.forEach(({ stops }, i) => stops.forEach((_, k) => { if (high(i, k)) s.face([corner(i, k, -1, -1), corner(i, k, -1, 1), corner(i, k, 1, 1), corner(i, k, 1, -1)], { color: tone(i) + bright, line }); }));
  return s;
}
/** 皮条：和 weave 一样一上一下，只是被压的那根断开，离上面那根 seam 度 */
function panels(all, { half, seam, step, tone }) {
  const s = new Sheet(), dark = 0.2, bright = 0.62, h = half * RAD, on = new Map(), over = all.map(() => null);
  all.forEach((t, i) => t.stops.forEach((c, k) => on.set(c.x, [...(on.get(c.x) ?? []), { i, k, d: c.d }])));
  const settleFrom = (i) => all[i].stops.forEach((c, k) => on.get(c.x).forEach((o) => { if (over[o.i] == null) { over[o.i] = (k + over[i] + 1 + o.k) % 2; settleFrom(o.i); } }));
  all.forEach((_, i) => { if (over[i] == null) { over[i] = 0; settleFrom(i); } });
  // 被压的那根断在哪儿：side 边上、往 dir 那头，离上面那根的边 seam 度
  const corner = (i, k, dir, side) => {
    const { p, x, d } = all[i].stops[k], o = on.get(x).find((q) => q.i !== i || q.k !== k), across = dot(d, cross(p, o.d));
    return unit(add(p, add(mul(d, (dir * Math.tan(h + seam * RAD)) / Math.abs(across)), mul(o.d, (side * Math.tan(h)) / dot(o.d, cross(p, d))))));
  };
  const high = (i, k) => (k + over[i]) % 2 === 0, parts = [], fixed = [], sides = [-1, 1];
  all.forEach(({ stops }, i) => stops.forEach((_, k) => {
    // 压着的从交叉中间走，被压的走到缝边为止
    const j = (k + 1) % stops.length, P = high(i, k) ? null : sides.map((e) => corner(i, k, 1, e)), Q = high(i, j) ? null : sides.map((e) => corner(i, j, -1, e));
    parts.push({ i, k, j, P, Q });
    fixed.push(...(P ?? []), ...(Q ?? []));
  }));
  for (const { i, k, j, P, Q } of parts) {
    const A = all[i].stops[k], B = all[i].stops[j], far = angle(A.p, B.p), c = tone(i), a = +high(i, k), b = +high(i, j);
    const mid = (t) => { const u = t * t * (3 - 2 * t); return unit(add(add(mul(A.p, 1 - u), mul(B.p, u)), add(mul(A.d, t * (1 - t) ** 2 * far), mul(B.d, t * t * (t - 1) * far)))); };
    const at = (t, side) => { const p = mid(t), q = mid(t + 1e-3), n = unit(cross(p, sub(q, p))); return unit(add(mul(p, Math.cos(h)), mul(n, side * Math.sin(h)))); };
    const from = sides.map((_, e) => (P ? dot(P[e], A.d) / far : 0)), to = sides.map((_, e) => 1 + (Q ? dot(Q[e], B.d) / far : 0)), short = (Math.min(to[0] - from[0], to[1] - from[1]) * far) / RAD;
    const rows = (n) => range(n + 1, (r) => sides.map((side, e) => (r === 0 && P?.[e]) || (r === n && Q?.[e]) || at(from[e] + ((to[e] - from[e]) * r) / n, side)));
    let n = Math.max(1, Math.floor(short / step));
    while (n > 1 && rows(n).slice(1, -1).flat().some((p) => fixed.some((q) => dot(p, q) > NEAR))) n--;
    const row = rows(n).map((q) => q.map((p) => s.node(p))), shade = (r) => c + dark + (bright - dark) * (a + ((b - a) * (r + 0.5)) / n);
    row.forEach(([l, m], r) => {
      s.line(l, m, { color: shade(Math.min(r, n - 1)) });
      if (!r) return;
      s.line(row[r - 1][0], l, { color: line }); s.line(row[r - 1][1], m, { color: line });
      s.ring([...row[r - 1], m, l], { color: shade(r - 1) });
    });
  }
  return s;
}
/**
 * 藤球：六根大圈带子，十二面体的每条边上两根交叉，三根在角上绞成一个点，每一面中间剩一块 hole 色的补丁。每根劈成 split 股，tone(j) 第 j 股第几色。
 *  压在上面的一截亮，两头钻到别人底下的暗
 */
function rattan({ split, tone, hole }) {
  const s = new Sheet(), mesh = SOLIDS.dodeca(), all = facesOf(mesh), { left } = links(mesh), cut = (a, b) => range(split + 1, (j) => M.slerp(a, b, j / split)), across = (a, b, color) => s.line(s.node(a), s.node(b), { color });
  // 带子半宽 10.81 度正好绞成一点。补丁的角：从边的中点往面心走，走到两根带子的边碰头的地方
  const w = Math.sin(10.81 * RAD), horn = (f, k) => { const m = unit(add(f.p[k], f.p[(k + 1) % 5])), slim = Math.asin(w / Math.sin(angle(m, f.p[k]))); return M.slerp(m, f.mid, Math.asin(w / Math.cos(slim)) / angle(m, f.mid)); };
  for (const f of all) {
    const H = f.p.map((_, k) => horn(f, k)), rim = [];
    f.p.forEach((_, k) => {
      const j = (k + 1) % 5, v = f.p[j], A = cut(H[k], v), B = cut(H[j], v), C = A.map((a, i) => (angle(a, B[i]) > 8.8 * RAD ? [M.slerp(a, B[i], 0.5)] : [])), g = all[left.get(`${f.ids[j]},${f.ids[k]}`)];
      rim.push(H[k], ...C[0]);
      // 一股分两半：这头还在上面，那头往底下钻。到角上太窄了就不分。股和股之间的线暗一点
      const seam = (i) => tone(i) + 0.28;
      C.forEach((c, i) => i && c.forEach((p) => s.node(p, seam(i))));
      range(split, (i) => { across(A[i], A[i + 1], tone(i) + 0.55); if (i) { across(A[i], C[i][0] ?? B[i], seam(i)); if (C[i].length) across(C[i][0], B[i], tone(i) + 0.05); } });
      range(split, (i) => {
        const c = tone(i), end = i < split - 1 ? [B[i + 1]] : [], thin = !C[i + 1].length;
        if (!thin) across(...C[i], ...C[i + 1], c + 0.36);
        s.face([A[i], A[i + 1], ...(thin ? [...end, B[i]] : C[i + 1]), ...C[i]], { color: c + (thin ? 0.36 : 0.55), line });
        if (!thin) s.face([...C[i], ...C[i + 1], B[i + 1], B[i]], { color: c + 0.2, line });
      });
      // 交叉口归上面那根，两面都轮到一次，只画一次
      if (g.i < f.i) return;
      const far = horn(g, g.ids.indexOf(f.ids[j])), low = cut(f.p[k], H[k]), high = cut(far, v), D = cut(f.p[k], far);
      A.slice(1, -1).forEach((a, i) => across(a, D[i + 1], seam(i)));
      range(split, (i) => {
        const c = tone(i) + 0.55;
        across(D[i], D[i + 1], c);
        s.face([A[i], ...(i ? [] : low.slice(1, -1).reverse()), D[i], D[i + 1], ...(i < split - 1 ? [] : high.slice(1, -1)), A[i + 1]], { color: c, line });
      });
    });
    s.face(rim, { color: hole, line });
  }
  return s;
}
/** 七宝：网的每条边一片梭子形的叶子，沿中线一半亮一半暗；叶子围出来的四角星另一种颜色。fat 半片叶子有边长的几成宽 */
function treasures({ mesh, fat, leaf, star }) {
  const s = new Sheet(), sun = [-0.35, 0.94, 0], join = (a, b, color) => s.line(s.node(a), s.node(b), { color });
  for (const f of facesOf(mesh)) {
    const rim = f.p.flatMap((a, k) => {
      const b = f.p[(k + 1) % f.n], n = unit(cross(a, b)), arc = [0.34, 0.66].map((u) => { const h = fat * angle(a, b) * (1 - (2 * u - 1) ** 2); return unit(add(mul(M.slerp(a, b, u), Math.cos(h)), mul(n, Math.sin(h)))); });
      join(a, b, leaf + 0.3);
      s.face([a, b, ...[...arc].reverse()], { color: leaf + (dot(n, sun) > -1e-3 ? 0.66 : 0.4), line });
      return [a, ...arc];
    });
    s.face(rim, { color: star, line });
  }
  return s;
}
/** 方的面切成 n×n 格 */
function quads(m, n) {
  const points = [], id = new Map(), put = (p) => { const k = p.map((x) => Math.round(x * 1e5)).join(); if (!id.has(k)) id.set(k, points.push(p) - 1); return id.get(k); };
  const faces = m.faces.flatMap((f) => { const [a, b, c, d] = f.map((v) => m.points[v]), g = range(n + 1, (i) => range(n + 1, (j) => put(M.slerp(M.slerp(a, b, i / n), M.slerp(d, c, i / n), j / n)))); return range(n * n, (k) => { const i = (k / n) | 0, j = k % n; return [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]; }); });
  return { points, faces };
}
/** 往里收 by 度的多边形，每条边都收这么多 */
function inset(p, by) {
  const d = Math.sin(by * RAD), n = p.map((a, i) => unit(cross(a, p[(i + 1) % p.length])));
  return p.map((a, i) => { const x = n[(i + p.length - 1) % p.length], y = n[i], v = mul(add(x, y), d / (1 + dot(x, y))); return add(v, mul(a, Math.sqrt(1 - dot(v, v)))); });
}
/**
 * 魔方：六面每面九张贴纸，隔着缝。cut 一刀切在离中心多远（0～1），look(面, 贴纸在面上的 x y（-1 0 1）) 第几面的颜色，twist 顶上、底下一层转到一半，各转了几度
 */
function cube({ cut, look, twist }) {
  const s = new Sheet(), side = Math.sqrt((1 - cut * cut) / 2), q = twist.map((d) => spin([0, 1, 0], d)), X = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  // 面上的一条格线：-2 -1 是一边，1 2 是另一边，2 在魔方的棱上
  const P = (z, x, y, i, j) => { const h = Math.abs(i) === 2 && Math.abs(j) === 2 ? 1 / Math.sqrt(3) : side, a = Math.abs(i) === 2 ? h : cut, b = Math.abs(j) === 2 ? h : cut; return add(add(mul(x, Math.sign(i) * a), mul(y, Math.sign(j) * b)), mul(z, Math.sqrt(1 - a * a - b * b))); };
  range(6, (f) => {
    const a = f % 3, z = mul(X[a], f < 3 ? 1 : -1), x = X[(a + 1) % 3], y = cross(z, x);
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const [x0, x1] = [[-2, -1], [-1, 1], [1, 2]][i + 1], [y0, y1] = [[-2, -1], [-1, 1], [1, 2]][j + 1], tile = inset([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([u, v]) => P(z, x, y, u, v)), 2.2), color = look(f, i, j), high = tile.reduce(add)[1] / 4;
      s.ring(tile.map((p) => s.node(high > cut ? turn(q[0], p) : high < -cut ? turn(q[1], p) : p, color)), { color, line: color });
    }
  });
  return s;
}
/** 墨卡托：高 y（度）→ 纬度，和反过来 */
const latAt = (y) => (2 * Math.atan(Math.exp(y * RAD))) / RAD - 90, riseTo = (lat) => Math.log(Math.tan((45 + lat / 2) * RAD)) / RAD;
/** 叠方块：蜂窝的每一格切成三片菱形，上亮、左中、右暗，看着是一摞一摞的方块。两头的口子够小就盖上一颗星 */
function blocks({ n, lat, tone = () => 0 }) {
  const s = new Sheet(), R = 360 / n / Math.sqrt(3), top = Math.min(lat, Math.acos(4.25 / R) / RAD), rise = 2 * riseTo(top), K = Math.max(1, Math.round((rise / R - 0.5) / 1.5)), tall = rise / (R * (1.5 * K + 0.5));
  const P = (k, i, deg, r = 1) => M.at(latAt(((k - (K - 1) / 2) * 1.5 + r * Math.sin(deg * RAD)) * R * tall), ((i + (k % 2) / 2) * 360) / n + r * R * Math.cos(deg * RAD));
  for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) for (const [a, b, c, l] of [[150, 90, 30, 0.8], [150, 210, 270, 0.5], [30, 330, 270, 0.24]]) s.face([P(k, i, 0, 0), P(k, i, a), P(k, i, b), P(k, i, c)], { color: tone(k, i) + l, line });
  for (const [k, a, b] of [[K - 1, 150, 90], [0, 210, 270]]) if (Math.abs(latOf(P(k, 0, a))) > 67.2) s.face(range(n, (i) => [P(k, i, a), P(k, i, b)]).flat(), { color: 1.5, line });
  return s;
}
/** 折纸星：网的每一面一朵尖瓣的星，每瓣沿中线一半亮一半暗；两朵之间的菱形另一种颜色。flat 的面不折，平平一块（或者空着） */
function paper({ mesh, leaf = () => 0, gap: gem = () => 1, reach = 0.5, flat = () => false }) {
  const s = new Sheet(), all = facesOf(mesh), { left } = links(mesh), off = all.map(flat);
  // 花瓣两边的凹口：面心和相邻两角的中间那里
  const dent = (f, k) => (off[f.i] ? [] : [M.slerp(f.mid, unit(add(f.p[k], f.p[(k + 1) % f.n])), reach)]);
  for (const f of all) {
    const t = leaf(f);
    if (off[f.i] && gem(f) != null) s.fan(f.p, { color: gem(f) + 0.62, line });
    f.p.forEach((c, k) => {
      const j = (k + 1) % f.n, o = all[left.get(`${f.ids[j]},${f.ids[k]}`)], u = gem(f);
      if (!off[f.i]) { s.face([f.mid, ...dent(f, (k + f.n - 1) % f.n), c], { color: t + 0.66, line }); s.face([f.mid, c, ...dent(f, k)], { color: t + 0.34, line }); }
      if (o.i > f.i && u != null) s.face([c, ...dent(o, o.ids.indexOf(f.ids[j])), f.p[j], ...dent(f, k)], { color: u + 0.5, line });
    });
  }
  return s;
}
/** 宝石：每一面磨成一颗切好的石头，中间一块平的台面，四周的刻面朝上的亮、朝下的暗。seam 石头和石头隔几度（0 是挨着） */
function gems({ mesh, table = 0.5, turned = false, seam = 0, deep = 0.42, tone = () => 0, flat = () => false }) {
  const s = new Sheet(), sun = [-0.35, 0.94, 0];
  for (const f of facesOf(mesh)) {
    const t = tone(f), up = sub(sun, mul(f.mid, dot(sun, f.mid))), inner = Math.min(...f.p.map((p, k) => angle(f.mid, unit(add(p, f.p[(k + 1) % f.n])))));
    const rim = f.p.map((p) => M.slerp(p, f.mid, (seam * RAD) / 2 / inner)), side = (ps) => t + 0.5 + deep * dot(unit(sub(unit(ps.reduce(add)), f.mid)), up), put = (ps, c = side(ps)) => s.face(ps, { color: c, line: c });
    if (flat(f)) { put(rim, t + 0.62); continue; }
    const top = rim.map((p, k) => M.slerp(turned ? unit(add(p, rim[(k + 1) % f.n])) : p, f.mid, 1 - table));
    rim.forEach((p, k) => { const j = (k + 1) % f.n, q = rim[j]; if (turned) { put([p, q, top[k]]); put([top[k], q, top[j]]); } else put([p, q, top[j], top[k]]); });
    s.fan(top, { color: t + 0.62, line: t + 0.62 });
  }
  return s;
}
/** 角和边都削掉，削出来的也是面：二十面体变成十边形、六边形、方块。w 三个数越大，新的角越靠近原来的面心、边、角 */
function bevel(m, w = [1, 1, 1]) {
  const all = facesOf(m), id = new Map(), points = [], { around, edges } = links(m);
  const of = (f, a, b) => { const key = `${f},${a},${b}`; if (!id.has(key)) id.set(key, points.push(unit(add(add(mul(all[f].mid, w[0]), mul(unit(add(m.points[a], m.points[b])), w[1])), mul(m.points[a], w[2])))) - 1); return id.get(key); };
  const next = (f, v, by) => { const x = m.faces[f]; return x[(x.indexOf(v) + by + x.length) % x.length]; };
  return { points, faces: [...m.faces.map((f, i) => f.flatMap((a, k) => [of(i, a, f[(k + 1) % f.length]), of(i, f[(k + 1) % f.length], a)])), ...around.map((fs, v) => fs.flatMap((f) => [of(f, v, next(f, v, 1)), of(f, v, next(f, v, -1))])),
    ...edges.map((e) => [of(e.l, e.a, e.b), of(e.r, e.a, e.b), of(e.r, e.b, e.a), of(e.l, e.b, e.a)])] };
}
/** 藻井：大面中间一颗折出棱的星，围一圈花瓣，两朵之间夹菱形。r1 星尖、r2 花瓣的肩各在几成远 */
function rosettes({ mesh, big = 8, r0 = 0.32, r1 = r0 + 0.2, r2 = 0.76, star = 1, petal = 0, gem = 2 }) {
  const s = new Sheet(), all = facesOf(mesh), { left } = links(mesh), side = (f, k, r) => M.slerp(f.mid, unit(add(f.p[k], f.p[(k + 1) % f.n])), r);
  for (const f of all) {
    if (f.n < big) { s.fan(f.p, { color: star + 0.5, line }); continue; }
    f.p.forEach((c, k) => {
      const h = (k + f.n - 1) % f.n, j = (k + 1) % f.n, d = M.slerp(f.mid, c, r0), e = M.slerp(f.mid, f.p[j], r0), a = side(f, h, r1), b = side(f, k, r1), o = side(f, h, r2), q = side(f, k, r2), g = all[left.get(`${f.ids[j]},${f.ids[k]}`)];
      s.face([f.mid, d, b], { color: star + 0.72, line }); s.face([f.mid, b, e], { color: star + 0.4, line });
      s.face([d, a, o, c].reverse(), { color: petal + 0.36, line }); s.face([d, c, q, b], { color: petal + 0.6, line });
      s.face([c, f.p[j], q], { color: gem + (g.n < big || g.i > f.i ? 0.6 : 0.36), line });
    });
  }
  return s;
}
/** 竹篓：横的一圈圈、斜的两个方向，编出六角的眼。上下各有一道箍，rows 几排眼 */
function basket({ n, lat, rows }) {
  const y = (j) => riseTo(lat) * ((2 * j) / rows - 1), step = 180 / n, all = [];
  const stop = (x, j, dx) => { const o = x * step, l = latAt(y(j)), a = o * RAD, b = l * RAD, dy = dx ? y(1) - y(0) : 0, e = [-Math.sin(a), 0, Math.cos(a)], up = [-Math.sin(b) * Math.cos(a), Math.cos(b), -Math.sin(b) * Math.sin(a)]; return { p: M.at(l, o), d: unit(add(mul(e, dx ? dx * step : 1), mul(up, dy))), x: `${j},${(((2 * x) % (4 * n)) + 4 * n) % (4 * n)}` }; };
  for (let j = 0; j <= rows; j++) all.push({ closed: true, stops: range(2 * n, (x) => stop(x, j, 0)) });
  for (const dx of [1, -1]) for (let m = 0; m < n; m++) all.push({ stops: range(2 * rows + 1, (k) => stop(2 * m + (dx < 0) + (dx * k) / 2, k / 2, dx)) });
  return all;
}
/** 斜着卷起来的方格：p 条往一边绕、q 条往另一边绕，绕一圈正好接上，越靠近两头越小。draw(第几条, 四个角) 画一格 */
function rolled({ p, q, top, draw }) {
  const h = p * p + q * q, end = riseTo(top), P = (a, b) => [(360 * (a * p + b * q)) / h, (360 * (b * p - a * q)) / h], n = Math.ceil((end * 2 * h) / 360 / Math.min(p, q)) + p + q;
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
    const c = [P(a, b), P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)], lon = (c[0][0] + c[2][0]) / 2;
    if (lon >= -1e-6 && lon < 360 - 1e-6 && c.every(([, y]) => Math.abs(latAt(y)) <= top)) draw(b, c.map(([x, y]) => M.at(latAt(y), x)));
  }
}
/** 两头没铺到的口子（只有一边有壳的框架围成的圈）够小就盖上 */
function seal(sheet, tone) {
  const s = sheet.tidy(), sides = s.shells.flatMap((x) => x.nodes.map((a, i) => [a, x.nodes[(i + 1) % x.nodes.length]])), taken = new Set(sides.map((e) => e.join())), next = new Map(sides.filter(([a, b]) => !taken.has(`${b},${a}`)).map(([a, b]) => [b, a]));
  while (next.size) {
    const loop = [next.keys().next().value];
    for (let a = next.get(loop[0]); a != null && a !== loop[0] && loop.length < 200; a = next.get(a)) loop.push(a);
    loop.forEach((a) => next.delete(a));
    const p = loop.map((a) => s.nodes[a].p), mid = unit(p.reduce(add));
    if (Math.max(...p.map((q) => gap(q, mid))) < 0.398) s.shells.push({ nodes: loop, color: tone });
  }
  return s;
}
/** 藏在里面的水晶芯，亮的那一色 */
const hearts = new Map();
function heart(lat, ratio) {
  if (!hearts.has(lat)) {
    const s = lat >= 75 ? settle(gems({ mesh: SOLIDS.soccer(), table: 0.72, deep: 0.26, tone: () => 1.12 })) : { sheet: M.lattice({ n: 12, lats: M.evenRows(lat, M.rowsFor(12, lat, 1.1)), fill: (k) => 1.5 + 0.1 * (k % 3) }) };
    hearts.set(lat, { ...s, sheet: plain(s.sheet, lat), colors: lit });
  }
  return { ratio, ...hearts.get(lat) };
}
/** 挨着的两个颜色不一样：先用 0、2，不够再用 1 */
const apart = (n, touch) => { const c = []; for (let i = 0; i < n; i++) c[i] = [0, 2, 1].find((k) => ![...touch(i)].some((j) => c[j] === k)) ?? (i % 2) * 2; return c; };
/** 绳子怎么上色：全一样，或者碰着的两根不一样 */
const dye = (r, all) => { const own = all.map((t) => new Set(t.stops.map((s) => s.x))), c = apart(all.length, (i) => range(i).filter((j) => [...own[i]].some((x) => own[j].has(x)))); return r.odds(0.4) ? () => 0 : (i) => c[i]; };
/** 转好、查过、配上芯，拼成一颗 */
const done = (s, lat, inside) => { const o = settle(s.tidy()), sheet = plain(o.sheet, lat); return sheet && [...(inside ? [inside] : []), { ratio: 1, ...o, sheet, colors: lit }]; };

export default [
  { id: 'takraw', name: '藤球', lat: 75, make(r, lat) {
    const split = r.pick([3, 4]), [a, b, c] = r.pick([[0, 2, 1], [2, 0, 1], [0, 1, 2]]), L = done(rattan({ split, hole: c + 0.55, tone: (j) => (j && j < split - 1 ? b : a) }), lat);
    return L && [{ ...L[0], colors: lit }];
  } },
  { id: 'qibao', name: '七宝', lat: 90, make(r, lat) {
    const [mesh, fat] = r.pick([[() => quads(SOLIDS.cube(), 3), 0.2], [() => dual(SOLIDS.rhombicosi()), 0.17]]), [leaf, star] = r.pick([[0, 2], [0, 1], [2, 0], [1, 0]]);
    const L = done(treasures({ mesh: mesh(), fat, leaf, star: star + 0.5 }), lat);
    return L && [{ ...L[0], colors: ranked }];
  } },
  // 横、左斜、右斜三个方向编出六角的眼。画得到顶就编成一整个球，画不到就留个篓口
  { id: 'basket', name: '竹篓', lat: 30, make(r, lat) {
    const inside = heart(lat, r.num(0.5, 0.7));
    if (lat === 90 && r.odds(0.5)) { const c = r.pick([[0, 2, 1], [0, 0.2, 2], [0.2, -0.15, 0]]); return done(weave(strands(geodesic(SOLIDS.icosa(), 2)), { half: r.num(2.6, 3.2), step: 6, tone: (i) => c[i % 3], dark: 0.3, bright: 0.72 }), lat, inside); }
    const [n, rows, half, top] = r.pick(lat < 45 ? [[10, 2, 3, 27], [11, 2, 2.6, 27], [12, 2, 2.6, 27]] : lat < 60 ? [[8, 2, 3.7, 42], [9, 3, 3.2, 42], [10, 3, 3, 42]] : [[8, 3, 4, 53], [8, 4, 3.4, 57], [9, 3, 3.4, 50], [10, 4, 3, 50]]);
    const way = r.pick([[1, 0, 2], [0.2, 0, 2], [2, 0, 0.2], [0.2, -0.15, 0]]), s = plain(weave(basket({ n, lat: top, rows }), { half: (p) => half * Math.sqrt(1 - p[1] ** 2), step: 4.6, dark: 0.3, bright: 0.72, tone: (i) => way[i <= rows ? 0 : i <= rows + n ? 1 : 2] }), lat);
    return s && [inside, { ratio: 1, sheet: s, colors: lit }];
  } },
  { id: 'blocks', name: '叠方块', lat: 30, make(r, lat) {
    const n = r.pick([10, 12, 14, 16, 18]), some = r.pick([() => 0, () => 0, (k, i) => (i % 2) * 2, (k) => (k % 2) * 2, (k, i) => ((i - (k >> 1)) % 3 === 0 ? 2 : 0)]);
    const s = plain(blocks({ n, lat: lat - 0.6, tone: some }), lat);
    return s && [{ ratio: 1, sheet: s, colors: lit }];
  } },
  { id: 'paperstar', name: '折纸星', lat: 75, make(r, lat) {
    const [mesh, lo] = r.pick([[SOLIDS.soccer, 0.42], [SOLIDS.soccer, 0.42], [() => dual(geodesic(SOLIDS.icosa(), 2)), 0.42], [SOLIDS.dodeca, 0.4], ...(lat < 90 ? [] : [[() => dual(geodesic(SOLIDS.icosa(), 3)), 0.57], [SOLIDS.rhombicosi, 0.57], [SOLIDS.icosid, 0.45], [() => dual(geodesic(SOLIDS.octa(), 3)), 0.45]])]);
    const m = mesh(), open = r.odds(0.6), few = Math.min(...m.faces.map((f) => f.length)), alone = r.odds(0.5);
    return done(paper({ mesh: m, reach: lo + r.num(0, 0.08), leaf: (f) => (alone && f.n === few ? 2 : 0), gap: () => (open ? null : 1), flat: (f) => lat < 90 && m.faces.length > 12 && Math.abs(f.mid[1]) > 0.99 }), lat, open ? heart(lat, r.num(0.5, 0.65)) : undefined);
  } },
  { id: 'gemstone', name: '宝石', lat: 75, make(r, lat) {
    const mesh = r.pick([SOLIDS.soccer, () => dual(geodesic(SOLIDS.icosa(), 2)), ...(lat < 90 ? [] : [() => dual(geodesic(SOLIDS.octa(), 3)), SOLIDS.icosid])])(), few = Math.min(...mesh.faces.map((f) => f.length));
    return done(gems({ mesh, seam: 4.4, table: r.num(0.45, 0.6), turned: r.odds(0.5), tone: (f) => (f.n === few ? 2 : 0), flat: (f) => lat < 90 && Math.abs(f.mid[1]) > 0.99 }), lat, heart(lat, 0.7));
  } },
  { id: 'rosette', name: '藻井', lat: 75, make(r, lat) {
    const [mesh, big, r0] = r.pick([[() => bevel(SOLIDS.octa(), [r.num(0.7, 1), 1.1, r.num(0.55, 0.75)]), 6, 0.35], ...(lat < 90 ? [] : [[() => truncate(SOLIDS.dodeca(), r.num(0.25, 0.32)), 10, 0.32], [() => bevel(SOLIDS.icosa(), [1, 1, 0.3]), 10, 0.38]])]), [a, b, c] = r.pick([[1, 0, 2], [2, 1, 0], [0, 2, 1], [1, 2, 0]]);
    return done(rosettes({ mesh: mesh(), big, star: a, petal: b, gem: c, r0, r2: r.num(0.74, 0.8) }), lat);
  } },
  { id: 'chain', name: '连环', lat: 75, make(r, lat) {
    const [n, far, half, step] = r.pick([[4, r.num(46, 48), r.num(3, 3.9), 6], [6, r.num(42.5, 45), r.num(2.6, 3.5), 4.8], ...(lat < 90 ? [] : [[10, r.num(28.6, 29.4), r.num(2.3, 2.7), 6]])]), all = circles(AXES[n](), far);
    return done(weave(all, { half, step, tone: dye(r, all), dark: 0.12, bright: 0.7 }), lat, heart(lat, r.num(0.5, 0.65)));
  } },
  { id: 'cuju', name: '蹴鞠', lat: 75, make(r, lat) {
    const [n, far, lo, hi] = r.pick([[6, 90, 6, 8.2], [6, 90, 6, 8.2], [4, 90, 8, 12], [3, 90, 9, 13], [3, 60, 4.5, 5.5]]), all = circles(far === 90 ? halves(AXES[n]()) : AXES[n](), far);
    return done(panels(all, { half: r.num(lo, hi), seam: 4.2, step: r.pick([4.6, 7]), tone: dye(r, all) }), lat, heart(lat, r.num(0.5, 0.62)));
  } },
  { id: 'knot', name: '同心结', lat: 75, make(r, lat) {
    const [mesh, lo, hi] = r.pick([[SOLIDS.soccer, 3, 4.4], [SOLIDS.cuboct, 4, 7], [SOLIDS.rhombi, 3.5, 6], [SOLIDS.rhombi, 3.5, 6], [SOLIDS.icosid, 3.5, 6], [SOLIDS.icosid, 3.5, 6], [() => bevel(SOLIDS.cube()), 3, 4], [() => r.pick([SOLIDS.prism, SOLIDS.anti])(5, 31), 4, 6]]), all = strands(mesh());
    return done(weave(all, { half: r.num(lo, hi), step: 6, tone: dye(r, all), dark: 0.12, bright: 0.7 }), lat, heart(lat, r.num(0.5, 0.65)));
  } },
  // 松果那样两个方向斜着卷的鳞片，每片四个小面：要么一面比一面亮，像一颗颗钉子；要么三种深浅一条条绕着走
  { id: 'studs', name: '松塔', lat: 45, make(r, lat) {
    const [p, q] = r.pick([[8, 13], [13, 8], [7, 14], [10, 10], [5, 15]]), way = r.pick(['gem', 'arm']), s = new Sheet();
    rolled({ p, q, top: Math.min(lat, 74), draw: (b, c) => { const m = unit(c.reduce(add)); c.forEach((a, i) => s.face([m, a, c[(i + 1) % 4]], { color: way === 'gem' ? [0.1, 0.45, 1, 0.6][i] : [0, 0.4, 0.8][((b % 3) + 3) % 3] + [0, 0.1, 0.2, 0.1][i], line })); } });
    const t = plain(seal(s, 0.5), lat);
    return t && [{ ratio: 1, sheet: t, colors: ramp }];
  } },
];
