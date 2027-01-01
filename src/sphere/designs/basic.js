// 第一批作品：锦鳞、彩绸、灯笼、星环……样子从玩家的球里学来，也有新想的（玫瑰窗、蜂巢、浑天仪、向日葵、走马灯）
import { add, at, chain, dot, lift, mul, RAD, slerp, spin, sub, unit } from '../vec.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { AXES, belts, halves, plain, range, squeeze } from '../kit.js';
import { glow, local, mix, paint, shade, sketch } from '../paint.js';
import { canvas, football, FRONT, lean, picture, solid, WHITE } from './plain.js';
import { byLight } from '../colors.js';

const { SOLIDS, dual, facesOf, geodesic, voronoi, sunflower } = M.meshes;

/** 一圈 n 格、一排一排错开半格的蜂窝，越往两极格子越小（墨卡托那样），回每格一圈角 */
function rowsOfSix(n, lat) {
  const R = 360 / n / Math.sqrt(3), top = Math.min(lat - 0.5, Math.acos(11.2 / R) / RAD), rise = (d) => Math.log(Math.tan((45 + d / 2) * RAD)) / RAD, back = (y) => (2 * Math.atan(Math.exp(y * RAD))) / RAD - 90;
  const k = Math.max(1, Math.round(((2 * rise(top)) / R - 0.5) / 1.5)), tall = (2 * rise(top)) / (R * (1.5 * k + 0.5));
  return range(k).flatMap((j) => range(n, (i) => range(6, (c) => { const a = (30 + 60 * c) * RAD; return at(back(((j - (k - 1) / 2) * 1.5 + Math.sin(a)) * R * tall), ((i + (j % 2) / 2) * 360) / n + R * Math.cos(a)); })));
}
/** 蜜蜂：头朝右，身长 34 度。0 黄、1 黑、2 翅膀 */
const BEE = sketch([
  { p: [[-3, 5], [-9, 12], [-6, 18], [0, 16], [3, 6]], tone: 2 }, { p: [[1, 5], [4, 14], [10, 17], [12, 10], [6, 5]], tone: 2 },
  { p: [[-14, 0], [-10, 6], [0, 8], [9, 6.5], [13, 1], [9, -6], [0, -8], [-10, -6]], tone: 0 },
  ...[[-8, 6], [-1, 7], [6, 6.5]].map(([x, h]) => ({ p: [[x + 1, h], [x, 0], [x + 1, -h]], tone: 1, wide: 3.6 })),
  { p: [[10, 1], [12, 6], [17, 6], [19, 1], [17, -3], [12, -3]], tone: 1 }, { p: [[16, 5], [17, 9], [20, 11]], tone: 1, wide: 1.8 }, { p: [[-14, 0], [-18, -1]], tone: 1, wide: 2 },
]);
/** 几只蜜蜂 [{ see 以它为中心的平面图, way 朝左还是朝右, tilt 歪多少 }]：这个方向上是什么颜色，没有回 null */
const bee = (all, p) => (v) => {
  const [, mid, pale] = byLight(p), ink = [[255, 200, 40], [24, 18, 14], mix(pale, WHITE, 0.6)];
  for (const { see, way, tilt } of all) { const q = see(v), a = Math.cos(tilt), b = Math.sin(tilt), c = q && BEE((q[0] * a + q[1] * b) * way, q[1] * a - q[0] * b, mid, ink); if (c && c !== mid) return c; }
  return null;
};

export default [
  { id: 'scales', name: '锦鳞', lat: 30, make(r, lat) {
    const n = r.pick([10, 12, 14, 16, 18, 20]), tall = r.num(0.9, 1.8), way = r.pick(['rows', 'solid', 'alt', 'spiral']), crown = r.odds(0.6) ? 1 : null;
    const s = squeeze(lat, (cap) => { const top = M.topFor(n, cap); return M.lattice({ n, lats: M.evenRows(top, M.rowsFor(n, top, tall)), crown, fill: (k, i) => (way === 'rows' ? k % 3 : way === 'alt' ? (k % 2 ? 0 : null) : way === 'spiral' ? (i % 2 ? null : k % 2) : 0) }); });
    return s && [{ ratio: 1, sheet: s, way: way === 'solid' ? 'up' : 'flat' }];
  } },
  { id: 'silk', name: '彩绸', lat: 45, make(r, lat) {
    const n = r.pick([6, 8, 10, 12]), twist = r.pick([-1, 1]) * r.num(60, 320), wide = r.num(0.4, 0.62), rows = Math.max(8, Math.round((Math.abs(twist) + 160) / 26)), taper = r.pick([0, 0.4]), way = r.pick(['flat', 'round', 'up']);
    const s = squeeze(Math.min(lat, 84), (cap) => M.ribbons({ n, twist, wide, rows, taper, lat: M.topFor(n * 2.2, cap), fill: (i) => i % 2 }));
    return s && [{ ratio: 1, sheet: s, way }];
  } },
  // 教堂的玫瑰窗：正中朝着人，花瓣、一圈圆窗、一圈拱，一格一格绕着转。背面一样
  { id: 'window', name: '玫瑰窗', lat: 75, make(r, lat) {
    const [n, leafy] = r.pick([[10, false], [10, true], [12, false]]), step = 360 / n, s = new Sheet(), swap = r.odds(0.5), hub = lat < 90 ? 15 : 9.5;
    // 一圈 10 格的边长，中间要补节点，走直线补出来的会挤到圆窗，得顺着纬线走；12 格的不用，走直线算得快一倍
    // cells 是一格里的几块 [颜色, ...[横, 竖]]：横竖都从 0 到 1，竖着从中间往外
    const row = (from, to, off, cells) => { for (const up of [1, -1]) for (let i = 0; i < n; i++) for (const [color, ...pts] of cells) s.face(pts.map(([x, y]) => at(up * (90 - from - (to - from) * y), (i + x + off) * step)), { color, line: 'line', euler: pts.map((p, k) => n < 12 && p[1] === pts[(k + 1) % pts.length][1]) }); };
    const thin = (from, to, y) => Math.max(0.12, 2.25 / step / Math.sin((from + (to - from) * y) * RAD)), bar = (tone) => [[tone, [0, 0], [1, 0], [1, 1], [0, 1]]];
    const leaf = (w, tone, back) => [[tone, [0, 0], [1, 0], [1 - w, 0.55], [0.5, 1], [w, 0.55]], [back, [0.5, 1], [1 - w, 0.55], [1, 0], [1 + w, 0.55], [1.5, 1]]];
    for (const up of [1, -1]) s.face(range(n, (i) => at(up * (90 - hub), i * step)), { color: 'hub', line: 'line', euler: n < 12 });
    row(hub, 33, 0, leaf(thin(hub, 33, 0.55), 'petal', 'back'));
    row(33, 38, 0.5, bar('rim'));
    const v = Math.max(0.12, 3.2 / step / Math.sin(49 * RAD)), [a, b, c, d, e, f, g, h] = [[0.5, 0.2], [0.76, 0.28], [1 - v, 0.48], [0.76, 0.68], [0.5, 0.78], [0.24, 0.68], [v, 0.48], [0.24, 0.28]];
    if (leafy) row(38, 61, 0.5, leaf(thin(38, 61, 0.55), 'round', 'wall'));
    else row(38, 61, 0.5, [['round', a, b, c, d, e, f, g, h], ['wall', [0, 0], [1, 0], b, a, h, g, [0, 1]], ['wall', [1, 0], [1, 1], [0, 1], g, f, e, d, c, b]]);
    row(61, 66, 0.5, bar('rim'));
    row(66, 90, 0.5, bar('arch'));
    const t = plain(s, lat);
    return t && [{ ratio: 0.8, sheet: football() }, { ratio: 1, sheet: t, rot: lift(at(0, FRONT)), colors: (p) => {
      const [dark, mid, pale] = byLight(p), [x, y] = swap ? [mid, pale] : [pale, mid], dye = { hub: mix(y, WHITE, 0.2), petal: mix(x, WHITE, 0.1), back: shade(dark, 0.42), rim: mix(y, WHITE, 0.2), round: mix(x, WHITE, 0.1), wall: shade(dark, 0.62), arch: shade(mid, 0.6), line: shade(dark, 0.18) };
      return (c) => solid(dye[c]);
    } }];
  } },
  // 蜂窝上停着三只蜜蜂。节点多，吸得最快。画得到顶的铺满整个球，画不到的一排一排转圈铺，边是齐的
  { id: 'comb', name: '蜂巢', lat: 45, make(r, lat) {
    const s = new Sheet(), inset = r.num(0.38, 0.42), bees = range(3, (i) => ({ see: local(i ? r.num(-16, 16) : r.num(-5, 5), FRONT + i * 120 + r.num(-12, 12), 30), way: r.pick([-1, 1]), tilt: r.num(-30, 30) * RAD }));
    for (const p of lat < 90 ? rowsOfSix(r.pick([10, 11, 12]), lat) : facesOf(dual(geodesic(SOLIDS.icosa(), 3))).map((f) => f.p)) {
      const mid = unit(p.reduce(add)), up = unit(sub([0, 1, 0], mul(mid, mid[1]))), inner = p.map((v) => slerp(v, mid, inset));
      // 光从上面来：上壁背光（0）、下壁迎光（1），看着就凹下去了。格子底是 1 到 3，越靠上越亮
      p.forEach((v, i) => { const j = (i + 1) % p.length; s.face([v, p[j], inner[j], inner[i]], { color: 0.5 - 0.5 * dot(unit(sub(unit(add(v, p[j])), mid)), up), line: 'line' }); });
      s.fan(inner, { color: 2 + mid[1], line: 'line' });
    }
    const t = plain(s, lat);
    if (!t) return null;
    for (const f of t.frames) f.color = [0.2, 0.5, 0.8].map((k) => slerp(t.nodes[f.a].p, t.nodes[f.b].p, k));
    return [{ ratio: 1, sheet: t, proto: { shell: 6 }, cells: (p) => paint(bee(bees, p)), colors: (p) => {
      const [, mid, pale] = byLight(p), wax = mix(mid, pale, 0.5), edge = shade(wax, 0.8), sees = bee(bees, p);
      // 蜜蜂身上的框架跟着它的颜色，不然一道一道横在上面
      const over = (all) => { const c = all.map(([x, y, z]) => sees({ x, y, z })).filter(Boolean); return c.length * 2 > all.length ? c.reduce((sum, v) => sum.map((k, i) => k + (v[i] * 0.85) / c.length), [0, 0, 0]) : edge; };
      return (c, q) => solid(c === 'line' ? over([unit(q)]) : Array.isArray(c) ? over(c) : c > 1 ? shade(mid, 0.55 + c / 5) : mix(shade(mid, 0.18), wax, c));
    } }];
  } },
  { id: 'sunflower', name: '向日葵', lat: 60, make(r, lat) {
    const n = r.pick([60, 80, 100, 120]), arms = r.pick([3, 5, 8, 13]), inset = r.num(0.12, 0.24);
    const mesh = voronoi(sunflower(n), 1), s = plain(M.windows({ mesh, lat, inset, style: 'island', fill: (f) => { const k = f.i % arms; return k % 3; } }), lat);
    return s && [{ ratio: 1, sheet: s }];
  } },
  { id: 'lotus', name: '莲台', lat: 60, tight: 1.15, make(r, lat) {
    const n = r.pick([8, 10, 12]), sets = r.int(4, 7), lean = r.pick([0, 0, 10]), high = Math.min(lat - 5, r.num(25, 48)), out = [];
    for (let i = 0; i < sets; i++) {
      const t = i / (sets - 1), s = squeeze(lat, (cap) => M.petals({ n, base: -M.topFor(n * 2.1, cap), tip: high - 66 * t, belly: 0.55, bend: lean, turn: (i % 2) / 2, tone: () => i % 3 }));
      if (!s) return null;
      out.push({ ratio: 0.4 + 0.6 * t, sheet: s });
    }
    return out;
  } },
  { id: 'lantern', name: '灯笼', lat: 45, make(r, lat) {
    const n = r.pick([8, 10, 12]), twist = r.pick([0, 0, 90, 150, -120]), lit = r.pick([() => M.tiles({ mesh: geodesic(SOLIDS.icosa(), 2), lat, fill: () => 1 }), () => M.tiles({ mesh: SOLIDS.soccer(), lat, fill: (f) => (f.n === 5 ? 2 : 1) })]);
    const core = plain(lit(), lat), s = squeeze(Math.min(lat, 80), (cap) => M.ribbons({ n, twist, wide: r.pick([0.42, 0.42]), rows: 12, taper: 0.3, lat: M.topFor(n * 2.4, cap) }));
    return core && s && [{ ratio: r.num(0.42, 0.6), sheet: core }, { ratio: 1, sheet: s }];
  } },
  { id: 'nest', name: '绣球', lat: 60, make(r, lat) {
    const mesh = r.pick([SOLIDS.dodeca, SOLIDS.soccer, SOLIDS.icosid, SOLIDS.cuboct])(), inset = r.num(0.2, 0.34), k = r.int(2, 4), off = r.odds(0.5);
    const s = plain(M.windows({ mesh, lat, inset }), lat);
    return s && range(k, (i) => ({ ratio: 0.45 + (0.55 * i) / (k - 1), sheet: s, rot: off ? spin([0, 1, 0], i * 36) : undefined, from: i }));
  } },
  // 外面一横一竖两个大环，里面三个小环套着一颗地球，每个环上都有刻度
  { id: 'armillary', name: '浑天仪', lat: 15, make(r, lat) {
    const half = Math.min(lat - 0.1, r.num(8, 10)), rows = Math.floor(half / 1.5), ring = plain(M.bricks({ n: 12, lats: [-half, half], shift: 0, wide: 1, tall: 1 }), lat), core = lat < 30 ? null : canvas(lat);
    // 两道亮边，中间一格一格的短线，30 度一道发亮的长线
    const scale = (tone) => (p) => {
      const all = byLight(p), c = all[tone], edge = mix(c, WHITE, 0.25);
      return (q) => { const y = q.row < 60 ? 59 - q.row : q.row - 60; return y >= rows - 1 ? edge : y === rows - 2 ? shade(c, 0.35) : q.col % 20 === 0 ? glow(all[2]) : shade(c, y > 0 && q.col % 4 === 0 ? 0.4 : 0.85); };
    };
    const earth = (p) => { const [dark, mid, pale] = byLight(p); return (q) => (Math.abs(q.lat) % 30 < 1.5 || q.lon % 30 < 1.5 ? pale : mix(dark, mid, 0.5 + q.y / 2)); };
    // 竖着的环转到半侧面：正对着看只剩一条，挡在正中
    const away = [Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], yaw = spin([0, 1, 0], r.pick([-1, 1]) * r.num(28, 50)), tilt = chain(yaw, spin(away, r.pick([-1, 1]) * r.num(28, 40)));
    const hoop = ([ratio, tone, rot, tight]) => picture(ring, scale(tone), { ratio, rot, tight });
    return ring && [...(core ? [picture(core, earth, { ratio: 0.38, rot: tilt })] : []), ...[[0.46, 0, chain(tilt, spin([1, 0, 0], 23.5))], [0.53, 2, tilt], [0.6, 0, chain(yaw, lean(90))], [0.93, 1, undefined, 1.12], [1, 1, chain(yaw, spin(away, 90)), 1.12]].map(hoop)];
  } },
  { id: 'saturn', name: '星环', lat: 9, make(r, lat) {
    const tilt = spin([1, 0, 0.2], r.num(12, 28)), half = Math.min(lat, 9), rings = r.int(2, 4), core = lat >= 60 ? plain(M.stars({ mesh: SOLIDS.soccer(), lat, sharp: 0.42, stars: () => 0, roses: () => 1 }), lat) : plain(M.belt({ style: 'check', n: 24, half: Math.min(lat, 40), rows: 4 }), lat);
    const s = range(rings, () => plain(belts(r, half * r.num(0.6, 1)), lat));
    return core && s.every(Boolean) && [{ ratio: 0.42, sheet: core, rot: tilt }, ...s.map((x, i) => ({ ratio: 0.68 + (0.32 * i) / (rings - 1), sheet: x, rot: tilt, from: i + 1 }))];
  } },
  { id: 'drift', name: '走马灯', lat: 45, make(r, lat) {
    const n = r.pick([8, 10, 12]), twist = r.num(90, 200), build = (t, w) => squeeze(Math.min(lat, 82), (cap) => M.ribbons({ n, twist: t, wide: w, rows: 13, lat: M.topFor(n * 2.2, cap) })), a = build(twist, 0.45), b = build(-twist, 0.45);
    return a && b && [{ ratio: 0.8, sheet: a }, { ratio: 1, sheet: b, from: 1 }];
  } },
  { id: 'corona', name: '日冕', lat: 60, make(r, lat) {
    const n = r.pick([12, 14, 16]), core = plain(M.tiles({ mesh: geodesic(SOLIDS.icosa(), 2), lat, fill: () => 1 }), lat), s = squeeze(Math.min(lat, 78), (cap) => M.spindles({ n, lo: -cap, hi: cap, wide: 0.72, lean: r.pick([0, 0, 0]), rows: 8, tone: (i) => (i % 2) * 2 }));
    return core && s && [{ ratio: 0.45, sheet: core }, { ratio: 1, sheet: s }];
  } },
  { id: 'swirl', name: '旋流', lat: 45, make(r, lat) {
    const n = r.pick([12, 14, 16, 18]), skew = r.pick([-0.25, 0.25, 0.75, 1, 0.1]), open = r.odds(0.5);
    const s = squeeze(lat, (cap) => { const top = M.topFor(n, cap); return M.lattice({ n, skew, lats: M.evenRows(top, M.rowsFor(n, top, r.next() * 0 + 1.3)), fill: (k, i) => (i % 2 ? (open ? null : 1) : 0) }); });
    return s && [{ ratio: 1, sheet: s }];
  } },
  { id: 'rattan', name: '藤编', lat: 9, make(r, lat) {
    const axes = halves(AXES[r.pick([3, 4, 6, 6, 10])]()), half = Math.min(lat, { 3: 15, 4: 14, 6: 11, 10: 8 }[axes.length]), s = plain(belts(r, half), lat);
    return s && axes.map((a, i) => ({ ratio: 0.86 + (0.14 * i) / (axes.length - 1), sheet: s, rot: lift(a), from: i }));
  } },
];
