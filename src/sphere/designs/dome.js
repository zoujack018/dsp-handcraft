// 巨蛋和地标：整个球变成一样东西
import { RAD, add, at, cross, dot, latOf, lift, lonOf, mul, slerp, spin, unit } from '../vec.js';
import { byLight, chosen, light, truly } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, paint, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';
import { EARTH } from '../earth.js';

const mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180, WHITE = [255, 255, 255], cos = (d) => Math.cos(d * RAD);
/** 以 lat、lon 为中心的平面：[往右几度, 往上几度] → 球面上的点，和 paint.js 的 local 是一对 */
const pin = (lat, lon) => { const c = at(lat, lon), e = [-Math.sin(lon * RAD), 0, Math.cos(lon * RAD)], n = at(lat + 90, lon); return ([x, y]) => { const d = Math.hypot(x, y); return d < 1e-9 ? c : add(mul(c, cos(d)), mul(add(mul(e, x / d), mul(n, y / d)), Math.sin(d * RAD))); }; };
/** 圆角方块、椭圆这类：离边多远（里面是负的），k 是 2 就是椭圆，大了变方 */
const blob = (x, y, w, h, k = 2) => { const d = (Math.abs(x / w) ** k + Math.abs(y / h) ** k) ** (1 / k); return (d - 1) * Math.min(w, h); };
/** 离一条线段多远 */
const seg = (x, y, ax, ay, bx, by) => { const u = bx - ax, v = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * u + (y - ay) * v) / (u * u + v * v))); return Math.hypot(x - ax - u * t, y - ay - v * t); };
/** 颜色挨个盖上去 */
const over = (c, ...all) => all.reduce((under, [top, d, soft]) => { const k = cover(d, soft); return k <= 0 ? under : k > 0.98 ? top : mix(under, top, k); }, c);
const paler = (c, k = 0.5) => mix(c, WHITE, k);

export default [
  { id: 'moon', name: '满月', lat: 75, hues: [{ line: [176, 174, 170], tones: [[104, 104, 112], [170, 166, 158], [236, 230, 216]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), lean = r.num(-9, 9);
    // 月海：真月亮正面的位置 [纬度, 经度, 半宽, 半高]
    const SEAS = [[33, -16, 19, 16], [28, 18, 12, 11], [9, 30, 14, 11], [17, 59, 9, 7], [-6, 51, 9, 13], [-15, 35, 6, 6], [-20, -15, 13, 10], [-24, -39, 7, 7], [-9, -25, 9, 7], [20, -55, 16, 22], [0, -48, 14, 14], [6, -32, 10, 8], [56, -18, 22, 4], [57, 16, 20, 4], [13, 4, 6, 5], [2, 2, 5, 4], [44, -32, 5, 4], [-5, -68, 3, 4], [51.6, -9, 2.6, 2], [57, 81, 6, 4], [1, 87, 5, 6], [13, 86, 5, 4], [27, 148, 6, 5], [-34, 164, 6, 5], [-19, -93, 5, 6], [-20, 129, 4, 4]].map(([a, o, w, h]) => ({ to: local(a, FRONT + o, 40), w, h }));
    // 辐射纹最长的几个坑：第谷、哥白尼、开普勒、阿利斯塔克、普罗克洛
    const RAYS = [[-43, -11, 3.4, 75], [10, -20, 3.4, 20], [8, -38, 2.2, 14], [24, -47, 2.2, 13], [16, 47, 2, 11], [-9, 61, 3, 12], [-35, 150, 3, 40], [30, -140, 3, 30]].map(([a, o, big, far]) => ({ to: local(a, FRONT + o, far + 4), big, far, q: r.num(0, 9) }));
    const pits = [[-58, -14, 6], [-11, 26, 3], [-26, 28, 3], [-52, 20, 4], [-30, 5, 4], [-8, -2, 3.4], ...range(170, () => [Math.asin(r.num(-0.96, 0.96)) / RAD, r.num(0, 360), 1.8 + 5.4 * r.next() ** 3]), ...range(26, () => [r.num(-70, -28), r.num(-30, 50), r.num(1.8, 4.5)])].map(([a, o, big]) => ({ to: local(a, FRONT + o, big * 1.6 + 1), big, a, o }));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), hi = truly(pal, pale) ? [236, 230, 216] : mix(pale, WHITE, 0.2), sea = chosen(pal, dark) ? dark : pal.real ? [104, 104, 112] : mix(shade(pale, 0.42), dark, 0.25), low = shade(sea, 0.55);
      return (p) => {
        const wob = 1.8 + 8 * n(p.x * 5, p.y * 5, p.z * 5, 3); let m = 9;
        for (const s of SEAS) { const q = s.to(p); if (q) m = Math.min(m, blob(q[0], q[1], s.w, s.h) + wob); }
        const wet = cover(m, 5), rough = n(p.x * 11, p.y * 11, p.z * 11, 3);
        let v = 0.8 + 0.24 * rough + 0.12 * n(p.x * 2, p.y * 2, p.z * 2), lit = 0;
        for (const c of pits) { const q = c.to(p); if (!q) continue; const d = Math.hypot(...q) / c.big; if (d > 1.5) continue; const slope = (q[0] * -0.7 + q[1] * 0.7) / c.big, k = 1 - 0.5 * wet; v += d < 0.85 ? -0.55 * k * slope - 0.18 * k : d < 1.25 ? (0.36 + 0.3 * slope) * k * (1.25 - d) * 2.5 : 0; }
        for (const c of RAYS) { const q = c.to(p); if (!q) continue; const d = Math.hypot(...q), a = Math.atan2(q[1], q[0]); lit = Math.max(lit, d < c.big ? (d < c.big * 0.5 ? 0.5 : 1) : cover(d - c.big * 1.8, 3) * 0.7, (1 - d / c.far) * Math.max(0, n(Math.cos(a) * 5 + c.q, Math.sin(a) * 5, d / 50) * 2.4 + 0.1) * 0.9); }
        const land = ramp([low, mix(low, hi, 0.55), hi, WHITE], v * 0.72), water = shade(sea, 0.86 + 0.3 * rough + 0.25 * (v - 0.8));
        const c = mix(mix(land, water, wet * 0.92), mix(hi, WHITE, 0.6), Math.min(1, lit) * 0.8);
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { dim: 0.9, along: true })];
  } },
  // 立着、稍微侧一点：全正对着，座舱就只剩一条边了
  { id: 'wheel', name: '摩天轮', lat: 15, bare: true, make(r, lat) {
    const k = r.pick([20, 22, 24]), arms = r.pick([10, 12]), look = r.int(0, 2), pods = new Sheet(), rails = new Sheet(), tips = r.pick([[4.6, 8, 11.5], [3.4, 6, 13], [5.4, 5.4, 11]]), step = 360 / k;
    // 最外面一圈座舱，八个角的胶囊
    range(k, (i) => { const [a, w, h] = tips, m = i * step; pods.face([[-a, -h], [a, -h], [w, -h * 0.45], [w, h * 0.45], [a, h], [-a, h], [-w, h * 0.45], [-w, -h * 0.45]].map(([x, y]) => at(y, m + Math.max(-step / 2 + 2.4, Math.min(step / 2 - 2.4, x)))), { color: i % 3, line: 'line' }); });
    // 轮圈：两条钢轨中间拉着斜撑
    const m = 36, rail = (s, h, on) => { for (const v of [-h, h]) range(m, (i) => (on ? s.face([[i, v - 2.2], [i + 1, v - 2.2], [i + 1, v + 2.2], [i, v + 2.2]].map(([x, y]) => at(y, x * 10)), { color: 0, line: 'line', euler: [true, false, true, false] }) : s.line(s.node(at(v, i * 10)), s.node(at(v, i * 10 + 10)), { euler: true, color: 'line' }))); };
    rail(rails, 9, true); range(m, (i) => { const [a, b, c] = [rails.node(at(-6.8, i * 10)), rails.node(at(6.8, i * 10)), rails.node(at(6.8, i * 10 + 10))]; rails.line(i % 2 ? b : a, i % 2 ? rails.node(at(-6.8, i * 10 + 10)) : c, { color: 'line' }); });
    // 灯串做的辐条：一层一小节，连起来是直的；转起来里圈快，辐条就拧成旋涡
    const bulbs = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.37].map((ratio, j) => { const s = new Sheet(), w = 2.6 / ratio, h = 10 - j * 0.6; range(arms, (i) => s.face([[-w, 0], [0, -h], [w, 0], [0, h]].map(([x, y]) => at(y, (i * 360) / arms + x)), { color: j % 3, line: 'line' })); return { ratio, sheet: plain(s, lat) }; });
    const hub = plain(M.belt({ style: 'gems', n: 12, half: 14, rows: 2 }), lat), axis = lift(at(r.num(-3, 3), FRONT + r.pick([-1, 1]) * r.num(26, 34))), [a, b] = [pods, rails].map((s) => plain(s, lat));
    const shine = (pal) => (tone) => [...(tone === 'line' ? paler(pal.tones[2], 0.5) : paler(pal.tones[look === 1 ? tone % 3 : look === 2 ? (tone + 1) % 3 : 0], 0.25)).map(Math.round), 255];
    const cabin = (pal) => (p) => { const i = Math.round(p.lon / step), x = off(p.lon, i * step), c = pal.tones[mod(i, k) % 3]; return Math.abs(p.lat) < 5 && Math.abs(x) < 3.4 ? glow([255, 238, 190]) : p.lat > 0 ? paler(c, 0.12) : shade(c, 0.86); };
    return a && b && hub && bulbs.every((l) => l.sheet) && [{ ratio: 0.28, sheet: hub }, ...bulbs.map((l) => ({ ...l, colors: shine, cells: (pal) => paint(() => glow(paler(pal.tones[look === 1 ? Math.round((0.86 - l.ratio) / 0.08) % 3 : 0], 0.3))) })), { ratio: 0.93, sheet: b, cells: (pal) => paint((p) => (Math.floor(p.lon / 5) % 2 ? glow(paler(pal.tones[0], 0.4)) : shade(pal.tones[0], 0.6))) }, easel(a, cabin, { dim: 0.6 })].map((l) => ({ ...l, rot: axis }));
  } },
  { id: 'snowglobe', name: '雪景球', lat: 75, tight: 1.12, bare: true, make(r, lat) {
    const n = noise(r), bowl = new Sheet(), trees = new Sheet(), homes = new Sheet(), glass = new Sheet(), air = new Sheet(), edge = -13, L = 'line', T = [];
    const ringOf = (s, m, a, b, color = 0) => range(m, (i) => s.face([[i, a], [i + 1, a], [i + 1, b], [i, b]].map(([x, y]) => at(y, (x * 360) / m)), { color, line: L, euler: [true, false, true, false] }));
    // 一碗雪
    [[-75, -54], [-54, -33], [-33, edge]].forEach(([a, b]) => ringOf(bowl, 14, a, b)); bowl.ring(range(14, (i) => bowl.node(at(-75, (i * 360) / 14))), { color: 0, line: L, euler: true });
    // 外圈松树，里圈小房子，屋里亮着灯
    const pine = (lon, y0, k) => { const to = pin(y0, lon), P = (l) => l.map(([x, y]) => to([x * k, y * k])), a = 4.4 / k; trees.face(P([[0, 38], [2 * a, 25], [a, 25], [2.5 * a, 12], [1.45 * a, 12], [-1.45 * a, 12], [-2.5 * a, 12], [-a, 25], [-2 * a, 25]]), { color: 0, line: L }); trees.face(P([[1.45 * a, 12], [3 * a, -1], [3, -1], [3, -7], [-3, -7], [-3, -1], [-3 * a, -1], [-1.45 * a, 12]]), { color: 0, line: L }); T.push({ to: local(y0, lon, 45), k }); };
    const m = r.pick([7, 8]), turn0 = r.num(0, 40); range(m, (i) => pine(turn0 + (i * 360) / m, edge + r.num(-1, 3), i % 2 ? r.num(0.92, 1) : r.num(0.74, 0.84)));
    const H = []; const q = r.pick([5, 6]); range(q, (i) => {
      const lon = (i * 360) / q + r.num(-4, 4), y0 = -15, to = pin(y0, lon), church = i === 0, wide = church ? 1 : r.num(1, 1.15), tall = church ? 1 : r.num(0.9, 1.15), P = (l) => l.map(([x, y]) => to([x * wide, y * tall]));
      if (church) { homes.face(P([[-7, 0], [7, 0], [7, 24], [-7, 24]]), { color: 0, line: L }); homes.face(P([[-7, 24], [7, 24], [0, 46]]), { color: 1, line: L }); } else { homes.face(P([[-11, 0], [11, 0], [11, 14], [-11, 14]]), { color: 0, line: L }); homes.face(P([[-11, 14], [11, 14], [16.5, 15.5], [0, 32], [-16.5, 15.5]]), { color: 1, line: L }); }
      H.push({ to: local(y0, lon, 60), wide, tall, church, tone: r.int(0, 2) });
    });
    // 底座：宽一圈的木头座；玻璃罩：几道反光；雪花：两层，转得一快一慢
    ringOf(glass, 18, -52, -41, 0); ringOf(glass, 18, -41, -31, 1);
    const flake = (s, a, o, k) => { const to = pin(a, o); s.face(range(6, (j) => to([k * Math.cos(j * 60 * RAD), k * Math.sin(j * 60 * RAD)])), { color: 0, line: L }); };
    const snow = (s, many, lo) => { const seen = []; for (let t = 0; t < 900 && seen.length < many; t++) { const a = Math.asin(r.num(Math.sin(lo * RAD), 0.94)) / RAD, o = r.num(0, 360), v = at(a, o); if (seen.every((w) => v[0] * w[0] + v[1] * w[1] + v[2] * w[2] < cos(17))) { seen.push(v); flake(s, a, o, 4.3); } } };
    snow(air, 34, 2); snow(glass, 24, -16);
    const sheets = [homes, trees, bowl, air, glass].map((s) => plain(s, lat));
    if (sheets.some((s) => !s)) return null;
    const night = (p) => byLight(p)[0], ICE = [226, 238, 255];
    const house = (pal) => (p) => { for (const h of H) { const v = h.to(p); if (!v) continue; const x = v[0] / h.wide, y = v[1] / h.tall, wall = mix(pal.tones[h.tone], [150, 70, 40], 0.35), roof = h.church ? 24 : 14; if (Math.abs(x) > 18 || y < -3 || y > 48) continue; if (y > roof) return h.church ? (y > 40 ? glow([255, 226, 120]) : mix(ICE, wall, (y - 24) % 6 < 1.6 ? 0.4 : 0)) : y < roof + 3 ? shade(ICE, 0.8) : ICE; const lit = h.church ? blob(x, y - 14, 2.6, 5) < 0 || (Math.abs(x) < 2.6 && y < 6) : (Math.abs(Math.abs(x) - 6) < 2.4 && Math.abs(y - 8) < 2.6) || (Math.abs(x) < 1.8 && y < 8); return lit ? glow([255, 214, 110]) : y < 1.4 ? ICE : wall; } return shade(ICE, 0.7); };
    const wood = (pal) => { const [dark, mid, pale] = byLight(pal), leaf = mix([20, 96, 66], dark, 0.35); return (p) => { for (const t of T) { const v = t.to(p); if (!v) continue; const x = v[0] / t.k, y = v[1] / t.k; if (Math.abs(x) > 16 || y < -8 || y > 40) continue; const e = y < 0 ? 0 : mod(y, 13), cap = y > 35 || (e > 8.6 - 0.35 * Math.abs(x) && y > 3); if (y < -1.4) return [92, 58, 38]; const bulb = mod(Math.round(x / 3) * 7 + Math.round(y / 3) * 5, 11) === 0 && Math.abs(x) < 9; return y > 34 ? glow([255, 230, 120]) : bulb ? glow(paler([mid, pale][Math.round(y / 3) % 2], 0.2)) : cap ? ICE : shade(leaf, 0.75 + 0.05 * e); } return leaf; }; };
    const drift = (pal) => (p) => { const v = n(p.x * 3, p.y * 6, p.z * 3, 3), h = (p.lat + 75) / 62, sp = n(p.x * 50, p.y * 50, p.z * 50); return sp > 0.72 ? glow(WHITE) : mix(mix(shade(night(pal), 0.8), [120, 150, 214], 0.55), ICE, h * 0.9 + 0.35 * v); };
    const stand = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => p.lat > -29 ? glow([236, 244, 255]) : p.lat > -34.4 || (p.lat < -40 && p.lat > -42) ? mix([255, 206, 110], pale, 0.2) : p.lat > -41 ? shade(mix([150, 60, 40], mid, 0.3), 0.85 + 0.2 * n(p.lon / 40, p.lat / 1.5, 3, 2)) : mod(p.lon, 20) < 3 ? mix([255, 206, 110], pale, 0.2) : shade(mix([110, 44, 30], dark, 0.3), 0.8); };
    const [h, t, b, a, g] = sheets, white = () => () => glow([236, 244, 255]);
    return [easel(h, house, { ratio: 0.6, along: true }), easel(t, wood, { ratio: 0.76, dim: 0.6, along: true }), easel(b, drift, { ratio: 0.84 }), easel(a, white, { ratio: 0.92 }), easel(g, stand, { ratio: 1, dim: 0.8 })];
  } },
  { id: 'aquarium', name: '鱼缸', lat: 75, tight: 1.3, make(r, lat) {
    const n = noise(r), tank = globe(lat), L = 'line', WATER = [[2, 16, 48], [4, 52, 104], [10, 116, 168], [60, 196, 214], [190, 250, 246]];
    // 鱼都朝右画：身子一块、尾巴一块，[往右几度, 往上几度]；skin(x, y) 回第几色：0 主色 1 浅色 2 深色 'w' 白 'k' 黑
    const eye = (x, y, a, b, k = 2.4) => { const d = Math.hypot(x - a, y - b); return d < k * 0.6 ? 'k' : d < k ? 'w' : null; };
    const FISH = {
      tang: { parts: [[[17, 0], [13, 6], [5, 10], [-5, 9.5], [-13, 3.5], [-13, -3.5], [-5, -9.5], [5, -10], [13, -6]], [[-13, 3.5], [-23, 9], [-19, 0], [-23, -9], [-13, -3.5]]], skin: (x, y) => eye(x, y, 11, 2.5) ?? (x < -13 ? 1 : Math.abs(y) > 7.6 ? 2 : x < 8 && Math.abs(y - 1.5 - 0.02 * x * x) < 1.6 ? 1 : 0) },
      clown: { parts: [[[15, 0], [11, 5.5], [3, 8.5], [-6, 7], [-12, 3], [-12, -3], [-6, -7], [3, -8.5], [11, -5.5]], [[-12, 3], [-21, 6.5], [-21, -6.5], [-12, -3]]], skin: (x, y) => { const s = Math.min(Math.abs(x - 6 + 0.02 * y * y), Math.abs(x + 3.5), Math.abs(x + 12)); return eye(x, y, 10.5, 2) ?? (s < 1.6 ? 'w' : s < 2.8 || x < -19.5 ? 'k' : 0); } },
      angel: { parts: [[[14, 0], [6, 7], [-3, 21], [-5, 9], [-10, 3], [-10, -3], [-5, -9], [-3, -21], [6, -7]], [[-10, 3], [-19, 7], [-19, -7], [-10, -3]]], skin: (x, y) => { const s = mod(x + 2, 8); return eye(x, y, 9, 1.5) ?? (x > 12 ? 1 : s < 3 ? 2 : Math.abs(y) > 10 ? 1 : 0); } },
      puffer: { parts: [[[14, 0], [11, 8], [3, 13.5], [-7, 12], [-13, 4], [-13, -4], [-7, -12], [3, -13.5], [11, -8]], [[-13, 4], [-21, 5], [-21, -5], [-13, -4]]], skin: (x, y) => eye(x, y, 7, 4.5, 3.4) ?? (x > 12.4 && Math.abs(y) < 2 ? 'k' : y < -3 ? 'w' : x < -13 ? 1 : mod(Math.round(x / 4) * 3 + Math.round(y / 4) * 2, 5) === 0 ? 2 : 1) },
      shark: { parts: [[[25, 1], [17, 5.5], [7, 7], [2, 14], [-2, 6.5], [-9, 4], [-9, -2], [2, -6], [15, -5]], [[-9, 4], [-19, 2.5], [-27, 11], [-24, 0], [-27, -7], [-19, -2.2], [-9, -2]]], skin: (x, y) => eye(x, y, 17.5, 2, 2) ?? (y < -1.5 + 0.06 * (x - 5) ? 'w' : x > 8.5 && x < 14 && mod(x, 2.6) < 1 && Math.abs(y - 1) < 2.6 ? 'k' : 2) },
      turtle: { parts: [[[11, 3.5], [6, 9], [-3, 10.5], [-11, 6], [-14, 0], [-11, -6], [-3, -10.5], [6, -9], [11, -3.5]], [[11, 3.5], [16, 5], [20, 0], [16, -5], [11, -3.5]], [[6, 9], [9, 20], [1, 17], [-3, 10.5]], [[6, -9], [-3, -10.5], [1, -17], [9, -20]], [[-11, 6], [-19, 10], [-14, 0]], [[-11, -6], [-14, 0], [-19, -10]]], skin: (x, y) => { if (blob(x + 1.5, y, 12.5, 10.5) > 0) return eye(x, y, 16.5, 2.6, 1) ?? eye(x, y, 16.5, -2.6, 1) ?? (mod(Math.round(x / 3) + Math.round(y / 3), 2) ? 0 : 1); const q = Math.min(Math.abs(Math.abs(y) - 4), Math.abs(y) < 4 ? Math.abs(mod(x + 1.5, 8) - 4) : Math.abs(mod(x + 5.5, 8) - 4)); return q < 0.9 || blob(x + 1.5, y, 12.5, 10.5) > -1.6 ? 1 : 2; } },
    };
    const kinds = Object.keys(FISH), lead = r.pick(['clown', 'tang', 'puffer', 'angel']), big = r.pick(['turtle', 'shark']), way = r.pick([1, -1]);
    // 三层鱼，一层往右游、一层往左游；大的在最外面
    const layers = [[0.8, 5], [0.9, 5], [1, 4]].map(([ratio, many], j) => {
      const s = new Sheet(), flip = (j % 2 ? -1 : 1) * way, on = [], step = 360 / many, o = j === 2 ? FRONT + r.num(-14, 14) : r.num(0, 360);
      range(many, (i) => { const kind = j === 2 && i === 0 ? big : j === 2 && i === 2 ? (big === 'turtle' ? 'shark' : 'turtle') : r.odds(0.4) ? lead : r.pick(kinds.slice(0, 4)), y = j === 2 && i === 0 ? r.num(-8, 8) : ((i + j) % 2 ? 17 : -16) + r.num(-8, 8), x = o + i * step + r.num(-5, 5), tilt = r.num(-14, 14) * RAD, k = kind === 'shark' ? 1 : r.num(1, 1.12), c = Math.cos(tilt), d = Math.sin(tilt), to = pin(y * flip, x * flip), f = FISH[kind];
        for (const part of f.parts) s.face(part.map(([u, v]) => { const a = (u * c - v * d) * k, b = (u * d + v * c) * k; return to([a, b * flip]); }), { color: 0, line: L });
        on.push({ to: local(y * flip, x * flip, 34), f, c, d, k, flip, dye: r.int(0, 2), real: kind === 'clown' }); });
      const sheet = plain(s, lat);
      const draw = (pal) => { const T = [...pal.tones].sort((a, b) => light(a) - light(b)), sets = [[T[1], paler(T[2], 0.3), shade(T[0], 0.7)], [[255, 122, 24], [255, 214, 60], [36, 40, 70]], [T[2], WHITE, T[0]]], named = { w: [250, 252, 255], k: [14, 14, 24] };
        return (p) => { for (const q of on) { const v = q.to(p); if (!v) continue; const u = v[0] / q.k, w = (v[1] * q.flip) / q.k, x = u * q.c + w * q.d, y = w * q.c - u * q.d; if (Math.abs(x) > 28 || Math.abs(y) > 24) continue; const t = q.f.skin(x, y), set = sets[q.real ? 1 : q.dye]; return named[t] ?? shade(set[t], 0.86 + 0.018 * y); } return T[1]; }; };
      return sheet && easel(sheet, draw, { ratio, dim: 0.55, along: true, rot: flip > 0 ? [0, 0, 0, 1] : spin([1, 0, 0], 180) });
    });
    // 水和珊瑚：上面透着光，底下沙子、珊瑚、海草
    const reef = range(26, (i) => ({ lon: (i * 360) / 26 + r.num(-5, 5), kind: r.pick(['weed', 'fan', 'tube', 'brain']), h: r.num(18, 38), w: r.num(6, 10), tone: r.int(0, 3), q: r.num(0, 9) }));
    const water = (pal) => { const dye = [...pal.tones, [255, 96, 120]].map((c) => (light(c) < 80 ? paler(c, 0.35) : c)); return (p) => {
      const floor = -33 + 5 * n(Math.cos(p.lon * RAD) * 2, 1, Math.sin(p.lon * RAD) * 2), c = cos(p.lat), beam = n(Math.cos(p.lon * RAD) * 6, p.lat / 90, Math.sin(p.lon * RAD) * 6, 2), top = Math.max(0, p.lat / 90 + 0.1);
      let out = ramp(WATER, (p.lat + 70) / 165 + 0.2 * top * beam + 0.015 * n(p.x * 14, p.y * 40, p.z * 14)); if (p.lat > 62 && n(p.x * 13, p.y * 13, p.z * 13) > 0.05) out = glow([210, 255, 250]);
      if (p.lat < floor) out = shade([236, 206, 150], 0.72 + 0.2 * n(p.x * 6, p.y * 20, p.z * 6, 2) + 0.004 * (p.lat + 90));
      for (const e of reef) { const x = off(p.lon, e.lon) * c, y = p.lat - floor + 5; if (Math.abs(x) > 14 || y < 0 || y > e.h + 4) continue; const t = y / e.h, col = dye[e.tone];
        if (e.kind === 'weed') { const s = Math.min(...[-3.4, 0, 3.4].map((d, j) => (t < 1 - j * 0.14 ? Math.abs(x - d - 2.4 * Math.sin(y / 5 + e.q + j)) : 9))); if (s < 1.5) out = mix([20, 110, 70], [130, 220, 90], t); }
        if (e.kind === 'fan') { const d = Math.hypot(x, y - e.h * 0.55) - e.h * 0.46, a = Math.atan2(x, y); if (d < 0 || (Math.abs(x) < 1.3 && y < e.h * 0.4)) out = Math.abs(Math.sin(a * 9)) < 0.45 || mod(Math.hypot(x, y), 5) < 1.3 ? col : shade(col, 0.55); }
        if (e.kind === 'tube') range(3, (j) => { const d = (j - 1) * e.w * 0.75, h = e.h * [0.7, 1, 0.55][j]; if (Math.abs(x - d) < e.w * 0.34 && y < h) out = y > h - 2.4 ? glow(paler(col, 0.4)) : shade(col, 0.62 + 0.1 * (x - d)); });
        if (e.kind === 'brain' && blob(x, y, e.w * 1.3, e.w * 1.5) < 0) out = Math.sin(x * 1.6 + 2 * Math.sin(y * 0.9)) > 0.1 ? col : shade(col, 0.6); }
      return out; }; };
    return tank && layers.every(Boolean) && [easel(tank, water, { ratio: 0.7, dim: 0.95, along: true }), ...layers];
  } },
  { id: 'vortex', name: '雨漩涡', lat: 75, bare: true, tight: 1.08, make(r, lat) {
    const n = noise(r), L = new Map(), on = (k) => { if (!L.has(k)) L.set(k, new Sheet()); return L.get(k); }, radius = r.num(0.27, 0.31), m = r.pick([14, 16]), radii = [0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 1], up = (R) => Math.acos(radius / R) / RAD, woods = [];
    const quad = (s, m, i, a, b, color, line = 'line') => s.face([[i, a], [i + 1, a], [i + 1, b], [i, b]].map(([x, y]) => at(y, (x * 360) / m)), { color, line, euler: [true, false, true, false] });
    // 水：一圈隔一条的水帘，从屋顶的圆口直直落到底，每层管自己那一段高
    radii.forEach((R, j) => { const top = j < 8 ? up((R + radii[j + 1]) / 2) : 74; range(m, (i) => { if (i % 2 && !j) return; if (!j) { range(3, (q) => quad(on(R), m, i, -top + (q * top) / 1.5, -top + ((q + 1) * top) / 1.5, 'water', 'water')); return; } const c = up(R) + (j < 8 ? 0 : -1), h = 3.3; quad(on(R), m, i, Math.min(c - h, 67), Math.min(74, c + h), 'water', 'water'); if (j < 6) quad(on(R), m, i, -c - h, -c + h, 'water', 'water'); }); });
    // 玻璃屋顶：三角格子，正中一个圆口往下漏水
    const roof = on(1), k = m, rows = [-4, 14, 31, 46, 58];
    rows.forEach((y, q) => range(k, (i) => { const o = q / 2, a = roof.node(at(y, ((i + o) * 360) / k)); roof.line(a, roof.node(at(y, ((i + 1 + o) * 360) / k)), { color: 'glass' }); if (q) { roof.line(a, roof.node(at(rows[q - 1], ((i + o - 0.5) * 360) / k)), { color: 'glass' }); roof.line(a, roof.node(at(rows[q - 1], ((i + o + 0.5) * 360) / k)), { color: 'glass' }); } }));
    // 林子：碗一样的梯田，屋里再站两圈树
    [[-4, -17], [-17, -31], [-31, -45], [-45, -58]].forEach(([a, b]) => range(k, (i) => quad(roof, k, i, b, a, 'tree')));
    [[0.92, 10, -13], [0.76, 6, -15]].forEach(([R, many, y0], j) => range(many, (i) => { const lon = ((i + j / 2) * 360) / many + r.num(-3, 3), k = r.num(0.88, 1.15), to = pin(y0, lon), P = (l) => l.map(([x, y]) => to([x * k, y * k])); on(R).face(P([[-2.4, 0], [2.4, 0], [2.4, 8], [9, 9], [11, 15], [7, 22], [0, 25], [-7, 22], [-11, 15], [-9, 9], [-2.4, 8]]), { color: 'tree', line: 'tree' }); woods.push({ R, to: local(y0, lon, 45), k, tone: r.int(0, 3) }); }));
    const list = [...L].map(([ratio, s]) => ({ ratio, sheet: plain(s, lat) })); if (list.some((l) => !l.sheet)) return null;
    const GREEN = [[8, 44, 30], [20, 96, 50], [66, 156, 70], [170, 214, 96]];
    const paintOf = (pal, R) => { const [dark, mid, pale] = byLight(pal), wet = paler(pale, 0.45); return (p) => {
      if (R === 1 && p.lat < -3.9 && p.lat > -58.5) { const t = mod(-4 - p.lat, 13.5) / 13.5, v = n(p.x * 13, p.y * 13, p.z * 13, 2), f = n(p.x * 26 + 5, p.y * 26, p.z * 26); return t < 0.12 ? glow(mix([255, 226, 150], pale, 0.3)) : f > 0.5 ? glow(mid) : ramp(GREEN, 0.55 + 0.6 * v - 0.3 * t); }
      for (const w of woods) if (w.R === R && Math.abs(p.lat) < 32) { const v = w.to(p); if (!v || Math.abs(v[0]) > 13 * w.k || v[1] < -1 || v[1] > 27 * w.k) continue; const y = v[1] / w.k; return y < 7.5 ? [96, 62, 40] : n(p.x * 30, p.y * 30, p.z * 30) > (w.tone ? 0.55 : 0) ? glow(w.tone ? mid : paler(mid, 0.2)) : ramp(GREEN, 0.4 + (y - 8) / 26 + 0.3 * n(p.x * 12, p.y * 12, p.z * 12)); }
      const s = n(Math.cos(p.lon * RAD) * 14, p.lat / 26, Math.sin(p.lon * RAD) * 14, 2); return s < -0.14 ? mix(mid, pale, 0.35) : glow(mix(mix(pale, mid, 0.45), wet, 0.5 + 3.4 * s)); }; };
    return list.map((l) => ({ ...l, proto: { shell: 6 }, cells: (pal) => paint(paintOf(pal, l.ratio)), colors: (pal) => { const [, mid, pale] = byLight(pal); return (tone) => [...(tone === 'water' ? mix(mid, pale, 0.6) : tone === 'tree' ? [36, 110, 58] : tone === 'glass' ? pal.line : [24, 70, 40]).map(Math.round), 255]; } }));
  } },
  { id: 'unisphere', name: '地球仪', lat: 75, hues: [{ line: [210, 218, 226], tones: [[92, 104, 120], [158, 170, 184], [226, 232, 238]] }, { line: [255, 226, 150], tones: [[120, 76, 30], [206, 140, 54], [255, 226, 160]] }], bare: true, tight: 1.05, make(r, lat) {
    const land = (y, x) => { const row = EARTH[Math.max(0, Math.min(119, Math.floor((y + 90) / 1.5)))]; return row[Math.floor((mod(x + 180, 360) * row.length) / 360) % row.length]; }, turned = FRONT - r.pick([105, 20, -80, -70]), size = r.pick([11, 12]), mesh = M.meshes.geodesic(M.meshes.SOLIDS.icosa(), size), plates = new Sheet(), grid = new Sheet();
    const wet = (p) => land(latOf(p), lonOf(p) - turned), dry = mesh.points.map((p) => wet(p) > 0);
    // 大陆是一块块三角钢板，海是空的，看得见里面的恒星
    for (const f of M.meshes.facesOf(mesh)) { const mid = unit(f.p.reduce(add)), many = f.ids.filter((i) => dry[i]).length; if ((many === 3 || (many === 2 && wet(mid)) || (many === 1 && wet(mid) && f.p.every((p) => wet(slerp(p, mid, 0.55))))) && f.p.every((p) => Math.abs(latOf(p)) < lat)) plates.face(f.p, { color: 0, line: 'line' }); }
    // 经纬线
    const G = [-60, -45, -30, -15, 0, 15, 30, 45, 60, 75]; G.forEach((y, k) => range(24, (i) => { const fat = Math.abs(y) < 70 || i % 2 === 0; if (!fat) return; const a = grid.node(at(y, i * 15)), step = Math.abs(y) < 70 ? 1 : 2; grid.line(a, grid.node(at(y, (i + step) * 15)), { euler: true, color: 'line' }); if (k) grid.line(grid.node(at(G[k - 1], i * 15)), a, { color: 'line' }); }));
    const orbit = range(3, (i) => { const s = new Sheet(), dots = range(r.int(1, 2), () => r.int(0, 23)); range(24, (k) => { if (!dots.includes(k)) { s.line(s.node(at(0, k * 15)), s.node(at(0, k * 15 + 15)), { color: 'line' }); return; } s.face([[0, 0], [5, 7.5], [0, 15], [-5, 7.5]].map(([y, x]) => at(y, k * 15 + x)), { color: 1, line: 'line' }); }); return s; });
    const [a, b, ...c] = [plates, grid, ...orbit].map((s) => plain(s, lat)); if (!a || !b || c.some((s) => !s)) return null;
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), tone = [[], [mid, 1], [shade(mid, 0.8), 1], [mix(mid, pale, 0.35), 1], [pale, 1], [mix(pale, dark, 0.35), 1], [mix(mid, dark, 0.35), 1], [mix(mid, pale, 0.5), 1], [paler(pale, 0.6), 1]]; return (p) => { const k = land(p.lat, p.lon - turned) || land(p.lat + 2, p.lon - turned) || land(p.lat - 2, p.lon - turned) || 1; return tone[k][0]; }; };
    const tilt = lift(at(72, FRONT + r.pick([70, -70]))), o = r.num(0, 360);
    return [{ ratio: 0.8, sheet: b, colors: (pal) => () => [...mix(pal.line, byLight(pal)[0], 0.35).map(Math.round), 255], rot: tilt }, easel(a, draw, { ratio: 0.86, dim: 0.8, rot: tilt }), ...c.map((s, i) => ({ ratio: 0.93 + i * 0.06, sheet: s, colors: (pal) => (t) => [...paler(pal.tones[i], t === 'line' ? 0.25 : 0.6).map(Math.round), 255], rot: lift(at([38, 30, 46][i], o + i * 120)) }))];
  } },
  { id: 'lightwood', name: '光之森林', lat: 75, hues: [{ line: [120, 110, 130], tones: [[24, 60, 190], [250, 90, 40], [250, 220, 70]] }], tight: 1.03, make(r, lat) {
    const n = noise(r), glass = globe(lat), stone = new Sheet(), t = r.pick([5, 6]), D = 180 / t, noon = r.num(0, 360), L = 'line';
    // 一根根石柱往上分叉，叉上再分叉，织成穹顶；窗洞都是空的，透出里面那层彩色玻璃。石头：每个窗洞往里收 w 度
    const rib = (ps, w) => {
      const mid = unit(ps.reduce(add)), k = Math.sin(w * RAD), edge = ps.map((p, i) => { const c = unit(cross(p, ps[(i + 1) % ps.length])); return dot(c, mid) > 0 ? c : mul(c, -1); });
      const inn = ps.map((p, i) => { const A = edge[(i + ps.length - 1) % ps.length], B = edge[i], sum = add(A, B), x = cross(A, B), l = Math.hypot(...x); if (l < 0.03) return unit(add(p, mul(unit(sum), Math.tan(w * RAD)))); const v = mul(sum, k / (1 + dot(A, B))); return unit(add(v, mul(x, (Math.sign(dot(x, p)) * Math.sqrt(Math.max(0, 1 - dot(v, v)))) / l))); });
      ps.forEach((p, i) => { const j = (i + 1) % ps.length; stone.face([p, ps[j], inn[j], inn[i]], { color: 0, line: L }); });
    };
    // 柱子之间的长窗、叉子里的菱形窗，最顶上一颗星
    range(t, (i) => { const a = i * 2 * D, foot = (o) => [at(-68, o), at(-49, o), at(-30, o), at(-12, o)]; rib([...foot(a), at(14, a + D / 2), at(33, a + D), at(14, a + 1.5 * D), ...foot(a + 2 * D).reverse(), at(-68, a + D)], 4.5); rib([at(-12, a), at(14, a + D / 2), at(33, a), at(14, a - D / 2)], 4.15); });
    range(2 * t, (i) => { const a = i * D; rib([at(14, a + D / 2), at(33, a + D), at(50, a + D / 2), at(33, a)], 4.15); rib([at(33, a), at(50, a + D / 2), at(65, a), at(50, a - D / 2)], 4.15); });
    rib(range(2 * t, (i) => [at(65, i * D), at(50, (i + 0.5) * D)]).flat(), 4.15);
    stone.ring(range(2 * t, (i) => stone.node(at(-68, i * D))), { color: 0, line: L });
    const wood = plain(stone, lat); if (!wood || !glass) return null;
    // 彩色玻璃：一小块一小块的，一边是清晨的蓝绿，一边是傍晚的橙红
    const bits = range(620, (i) => { const y = 1 - (2 * (i + 0.5)) / 620, o = i * 2.399963 + r.num(-0.25, 0.25), c = Math.sqrt(1 - y * y); return { v: unit([c * Math.cos(o), y + r.num(-0.03, 0.03), c * Math.sin(o)]), k: r.next(), j: r.num(-0.13, 0.13) }; }), seen = new Map();
    const pane = (p) => { const key = p.i; if (seen.has(key)) return seen.get(key); let a = -2, b = -2, w = null; for (const q of bits) { const d = p.x * q.v[0] + p.y * q.v[1] + p.z * q.v[2]; if (d > a) { b = a; a = d; w = q; } else if (d > b) b = d; } const out = { w, lead: Math.acos(Math.min(1, b)) - Math.acos(Math.min(1, a)) < 0.02 }; seen.set(key, out); return out; };
    const DAWN = [[24, 60, 190], [30, 140, 220], [40, 190, 170], [120, 210, 90], [250, 220, 70], [255, 160, 40], [250, 90, 40], [214, 36, 60]];
    const sky = (pal) => { const [dark, mid, pale] = byLight(pal), cs = pal.real ? DAWN : [light(dark) < 60 ? paler(dark, 0.2) : dark, dark, mix(dark, mid, 0.5), mid, mix(mid, pale, 0.5), pale]; return (p, j = 0) => { const a = Math.abs(off(lonOf([p.x, 0, p.z]), noon)) / 180; return ramp(cs, a + j + 0.12 * p.y); }; };
    const window = (pal) => { const c = sky(pal); return (p) => { const { w, lead } = pane(p), v = c(p, w.j); return lead ? shade(v, 0.3) : w.k > 0.86 ? glow(paler(v, 0.55)) : glow(shade(v, 0.8 + 0.3 * w.k)); }; };
    const bark = (pal) => { const c = sky(pal); return (p) => { const g = n(p.x * 5, p.y * 3, p.z * 5, 2); return shade(mix([246, 236, 216], paler(c(p), 0.4), 0.3), 0.82 + 0.12 * p.y + 0.12 * g); }; };
    return [easel(glass, window, { ratio: 0.9, dim: 0.5 }), easel(wood, bark, { ratio: 1, dim: 0.82 })];
  } },
];
