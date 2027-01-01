// 拿在手里的：台球、毛线球、沙滩球，还有镜球和星际要塞；另加两件讲究用料的，十方和万花尺
import { angle, at, chain, dot, elerp, latOf, lift, lonOf, mul, RAD, slerp, spin, unit } from '../vec.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { AXES, halves, plain, range } from '../kit.js';
import { cellAt, cover, glow, local, mix, paint, ramp, shade, sketch } from '../paint.js';
import { baseOf, byLight, light, trim } from '../colors.js';

const { SOLIDS, ambo, facesOf, truncate } = M.meshes;
/** 主角朝这个经度、在赤道上：页面一打开就是从这边平着看的 */
export const FRONT = 124;
/** 正面往上抬几度 */
export const lean = (deg) => spin([-Math.sin(FRONT * RAD), 0, Math.cos(FRONT * RAD)], deg);
/** 调色板的几种颜色从暗到亮 */
/** 壳、框架的颜色：四个整数 */
export const solid = (c) => [...c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(255, v)))), 255];
export const WHITE = [255, 255, 255];
const flip = (i) => (i % 2 ? spin([1, 0, 0], 180) : undefined);

/** 逐格画一层：draw(调色板) 回 (格子) => 颜色。框架照 rim(调色板) 一种颜色；没写就跟着画走，取它两头和中间的平均，暗一点 */
export function picture(sheet, draw, { rim, ...more } = {}) {
  for (const f of sheet.frames) f.color = [0.1, 0.5, 0.9].map((t) => (f.euler ? elerp : slerp)(sheet.nodes[f.a].p, sheet.nodes[f.b].p, t));
  return { ratio: 1, sheet, proto: { shell: 6 }, cells: (p) => paint(draw(p)), colors: (p) => {
    if (rim) { const c = solid(rim(p)); return () => c; }
    const f = draw(p), of = (v) => f(cellAt(latOf(v), lonOf(v)));
    return (c, q) => solid(Array.isArray(c) ? c.map(of).reduce((sum, x) => sum.map((v, i) => v + x[i] * 0.27), [0, 0, 0]) : shade(of(q), c === 'line' ? 0.8 : 1));
  }, ...more };
}
/** 经纬线分的大块壳，一圈 12 块、一块 30 度高；画到 75 度的两头各盖一块 */
export function canvas(lat) {
  const top = Math.min(lat, 75), s = M.bricks({ n: 12, lats: M.flatRows(top, Math.round(top / 15)), shift: 0, wide: 1, tall: 1 });
  if (top === 75) for (const k of [75, -75]) s.ring(range(12, (i) => s.node(at(k, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true });
  return plain(s, lat);
}

// 二十面体的 12 个角、20 个面、30 条边的方向
const FACE = 63.4349488, FACES = facesOf(SOLIDS.icosa()).map((f) => f.mid), SIDES = ambo(SOLIDS.icosa()).points;
/** 足球：全封的球里节点和框架最少的一种，五边形朝上，5 级就能画。五边形的角离中心 a 度，在 21.6 到 23.1 之间六边形才铺得上 */
export function football(a = 22.6) {
  const s = new Sheet(), w = Math.sin(a * RAD);
  for (const f of facesOf(truncate(SOLIDS.icosa(), w / (w + Math.sin((FACE - a) * RAD))))) s.face(f.p, { color: 0, line: 'line' });
  return plain(s, 75);
}

/** n 股波浪线编成的圈，只有框架：每股绕一圈起伏 m 次，最高 top 度，交点上放节点。m 是 1 的时候每股差不多就是一个斜着的大圆 */
function braid(n, m, top) {
  const s = new Sheet(), all = 2 * n * m;
  for (let i = 0; i < n; i++) { const ids = range(all, (j) => s.node(at(top * Math.sin((Math.PI * (j - 2 * i)) / n), (j * 180) / n / m))); ids.forEach((q, k) => s.line(q, ids[(k + 1) % all], { color: 'line' })); }
  return s;
}



const pick = (t, x) => t.flatMap((v, i) => (v === x ? [i] : []));

/** 砖带：一圈 n 块，隔行错半块，edges 是每行的边界 */
function drum(n, edges, tone) {
  const s = new Sheet(), top = edges.length - 1, node = (b, x) => (b % top || x % 2 === (b ? (top - 1) % 2 : 0) ? [s.node(at(edges[b], (x * 180) / n))] : []);
  for (let k = 0; k < top; k++) for (let i = 0; i < n; i++) { const x = 2 * i + (k % 2); s.ring([node(k, x), node(k, x + 1), node(k, x + 2), node(k + 1, x + 2), node(k + 1, x + 1), node(k + 1, x)].flat(), { color: tone(k, i), line: 'line' }); }
  return s;
}

/** 拿来当灯的颜色：主色太暗（水墨）就用浅的 */
const lamp = (p) => p.tones[baseOf(p).tones[0].some((x) => x > 100) ? 0 : 1];

/** 台球上的数字：一笔一笔，高 14 度、宽 8 度 */
const DIGITS = [
  [[[0, 7], [-3.2, 4.8], [-4, 0], [-3.2, -4.8], [0, -7], [3.2, -4.8], [4, 0], [3.2, 4.8], [0, 7]]],
  [[[-2.4, 4.4], [0.6, 7]], [[0.6, 7], [0.6, -7]]],
  [[[-3.8, 3.8], [-2.4, 6.4], [0.4, 7], [3.4, 5.4], [3.2, 2], [0, -2.2], [-3.8, -7]], [[-3.8, -7], [4, -7]]],
  [[[-3.6, 5.2], [-0.8, 7], [2.8, 6], [3.2, 3], [0, 0.8]], [[0, 0.8], [3.4, -0.8], [3.8, -4], [1.8, -6.7], [-1, -7], [-3.8, -5]]],
  [[[1.8, 7], [-4.2, -2.6]], [[-4.2, -2.6], [4.4, -2.6]], [[1.8, 7], [1.8, -7]]],
  [[[3.6, 7], [-2.8, 7]], [[-2.8, 7], [-3.4, 1]], [[-3.4, 1], [0, 2], [3.4, 0.4], [3.8, -3.4], [1.8, -6.6], [-1, -7], [-3.8, -5]]],
  [[[2.8, 6.6], [-0.4, 5.8], [-3.4, 1.5], [-3.9, -3], [-1.8, -6.7], [1.8, -6.7], [3.9, -3.3], [2, 0.4], [-1, 0.6], [-3.6, -1.8]]],
  [[[-3.8, 7], [4, 7]], [[4, 7], [0.8, 1], [-1, -7]]],
  [[[0, 0.6], [-3, 2.4], [-2.6, 5.8], [0, 7], [2.6, 5.8], [3, 2.4], [0, 0.6]], [[0, 0.6], [-3.8, -1.8], [-3.2, -5.6], [0, -7], [3.2, -5.6], [3.8, -1.8], [0, 0.6]]],
];
DIGITS[9] = DIGITS[6].map((l) => l.map(([x, y]) => [-x, -y]));

// 每件后面的数：母星系、300 亿瓦，每十亿瓦几发火箭
export default [
  // 最省火箭：整颗球只有 60 个节点，花样全是涂的。1 到 7 号一色，8 号黑，9 号往后白底一道宽边。800 发
  { id: 'cue', name: '台球', lat: 75, make(r) {
    const s = football(), n = r.int(1, 15), own = r.int(0, 1), roll = r.pick([-1, 1]) * r.num(6, 20), text = `${n}`, two = text.length > 1, k = two ? 0.82 : 1.12;
    // 号码圆正好落在一块六边形里，框架不穿过去；背面还有一个
    const c = FACES.reduce((a, b) => (Math.abs(latOf(b) - 10.8) < 1 && Math.abs(lonOf(b) - 90) < Math.abs(lonOf(a) - 90) ? b : a)), up = at(90 + latOf(c), lonOf(c)), spots = [c, mul(c, -1)].map((q) => local(latOf(q), lonOf(q), 24));
    const ink = sketch([...text].flatMap((d, i) => DIGITS[d].map((p) => ({ p: p.map(([x, y]) => [x * k + (two ? i * 8.8 - 4.2 : 0), y * k]), tone: 0, wide: 3.2 }))).concat(n === 6 || n === 9 ? [{ p: [[-4, -11.5], [4, -11.5]], tone: 0, wide: 2 }] : []));
    const draw = (p) => {
      const [dark, mid, pale] = byLight(p), white = mix(pale, WHITE, 0.75), dye = n === 8 ? shade(dark, 0.22) : own || light(byLight(baseOf(p))[0]) < 50 ? mid : dark;
      return (q) => {
        for (const see of spots) { const [x, y] = see(q) ?? [99, 99]; if (Math.hypot(x, y) < 17.3) return ink(x, y, white, [[18, 18, 24]]); }
        return n < 9 ? dye : mix(white, dye, cover(Math.abs(Math.asin(dot([q.x, q.y, q.z], up)) / RAD) - 30));
      };
    };
    return s && [picture(s, draw, { rot: chain(spin(at(0, FRONT), roll), chain(lean(-latOf(c)), spin([0, 1, 0], lonOf(c) - FRONT))) })];
  } },
  // 一道一道缠起来的宽带子，每道朝一个方向，涂成一股一股的线。1 级也画得出来，正好遮住大半个天。1 级 1800 发，6 级 3000 发
  { id: 'yarn', name: '毛线球', lat: 15, make(r, lat) {
    const ring = plain(M.bricks({ n: 12, lats: [-14.9, 14.9], shift: 0, wide: 1, tall: 1 }), lat), full = lat >= 75, core = lat < 30 ? ring : canvas(lat), size = full ? range(5, (i) => 0.69 + 0.0775 * i) : lat < 30 ? [0.5, 0.56, 0.62, 0.9, 0.95, 1] : [0.55, 0.61, 0.67, 0.93, 1];
    // 二十面体的六根轴，一根轴一道。最外面两道正好在正面交叉，往里的一对比一对偏
    const see = SIDES[0], off = (a) => Math.abs(dot(a, see)) - r.next() * 1e-3, axes = halves(AXES[6]()).map((a) => [off(a), a]).sort((a, b) => b[0] - a[0]).slice(-size.length), back = lift(see);
    const rot = chain(spin(at(0, FRONT), r.num(0, 360)), chain(lift(at(r.num(-12, 12), FRONT + r.num(-12, 12))), [-back[0], -back[1], -back[2], back[3]]));
    // 一股线 2 格或 4 格宽，中间亮两边暗，再斜着压几道纹，看着是搓出来的
    const thick = r.pick([2, 4]), two = r.odds(0.4), draw = (i) => (p) => {
      const [dark, mid, pale] = byLight(p), c = two && i % 2 ? pale : mid, deep = shade(mix(c, dark, 0.6), 0.5);
      return (q) => mix(deep, c, (thick === 2 ? q.row % 2 : [1, 0.6, 0.25, 0.85][q.row % 4]) - ((q.col + q.row) % 3 ? 0 : 0.22));
    };
    return ring && core && size.map((ratio, i) => picture(i ? ring : core, draw(i), { ratio, tight: full ? 1.12 : undefined, rot: chain(rot, lift(axes[i][1])) }));
  } },
  // 赤道一道沟、上面一个大坑，满身钢板，亮着几扇窗。1250 发
  { id: 'fort', name: '星际要塞', lat: 75, make(r, lat) {
    const s = canvas(lat), dish = local(r.num(26, 32), FRONT + r.pick([-1, 1]) * r.num(12, 20)), big = r.num(17, 20), tall = r.pick([4, 5]);
    // 一圈一圈的钢板 [从多少度起, 深浅, 有没有窗]，宽窄不一样
    const plates = range(2 * Math.ceil(60 / tall), () => { const out = []; for (let x = 0; x < 360; x += r.num(7, 26)) out.push([x, r.num(0.68, 1.02), r.odds(0.3)]); return out; }), steel = (p) => mix(byLight(p)[1], [138, 146, 160], 0.78);
    const draw = (p) => {
      const [dark, mid, pale] = byLight(p), metal = steel(p), lamp = glow(mix(pale, mid, 0.3));
      return (q) => {
        const [x, v] = dish(q) ?? [99, 99], d = Math.hypot(x, v) / big, y = q.row < 60 ? 59 - q.row : q.row - 60;
        // 坑：光从左上来，凹下去的地方右下亮；一圈亮边，中间一盏灯
        if (d < 0.13) return lamp;
        if (d < 0.98) return shade(metal, (0.5 + (0.2 * x - 0.27 * v) / big) * (Math.abs(d - 0.55) < 0.04 ? 0.6 : 1));
        if (d < 1.09) return shade(metal, 1.18);
        if (y < 1) return q.col % 5 ? shade(dark, 0.16) : lamp;
        if (y < 2) return shade(metal, 1.1);
        const k = (y - 2) % tall, [from, tint, lit] = plates[Math.floor((y - 2) / tall) * 2 + (q.row < 60)].findLast(([x0]) => x0 <= q.lon);
        if (!k || q.lon - from < 360 / q.of) return shade(metal, 0.5);
        return lit && k === 2 && q.col % 3 === 0 && (q.col * 7 + y * 13) % 5 < 2 ? lamp : shade(metal, tint);
      };
    };
    return s && [picture(s, draw, { rim: (p) => shade(steel(p), 0.45) })];
  } },
  // 舞厅顶上的球：四百多块小镜子，几盏彩灯照出一片一片的亮。最能吃火箭，也吸得快：5000 发
  { id: 'mirror', name: '镜球', lat: 75, make(r, lat) {
    // 一格 9 度，越往两极一圈越少：40、20、10 块。两头各盖一块
    const s = new Sheet(), top = Math.floor((lat + 0.4) / 9), per = (k) => (k < 6 ? 40 : k < 8 ? 20 : 10), ring = (y, m) => range(m, (i) => at(y * 9, (i * 360) / m));
    for (const up of [1, -1]) {
      for (let y = 0; y < top; y++) { const m = per(y), k = per(Math.max(0, y - 1)) / m, low = ring(y * up, m * k), high = ring((y + 1) * up, m); for (let i = 0; i < m; i++) s.face([...range(k + 1, (j) => low[(i * k + j) % low.length]), high[(i + 1) % m], high[i]], { color: 0, line: 'line' }); }
      s.face(ring(top * up, per(top - 1)), { color: 0, line: 'line' });
    }
    const t = plain(s, lat), key = r.int(0, 999), lamps = range(14, (i) => ({ v: at(Math.asin(1 - (2 * i + 1) / 14) / RAD, i * 137.5 + key), tone: i % 3, wide: r.num(9, 16) })), luck = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + key) * 43758.5; return v - Math.floor(v); };
    const draw = (p) => {
      const steel = mix(p.tones[2], [150, 158, 175], 0.75), seen = new Map();
      // 一块镜子一个颜色：离哪盏灯近就是哪盏的颜色，每块歪一点，亮得不一样
      const one = (y, i, m) => { const c = m > 1 ? at((y + 0.5) * 9, ((i + 0.5) * 360) / m) : [0, y, 0], h = luck(y, i), hit = lamps.map((l) => ({ l, d: angle(l.v, unit(c)) / RAD / l.wide })).reduce((a, b) => (b.d < a.d ? b : a)), near = Math.exp(-((hit.d * (0.75 + 0.6 * h)) ** 2)), tone = p.tones[hit.l.tone]; return near > 0.62 ? glow(mix(tone, WHITE, 0.55 * near)) : mix(shade(steel, 0.35 + 0.65 * h * h), tone, near * 1.2); };
      return (q) => { const y = Math.floor(q.lat / 9), k = y < 0 ? -y - 1 : y, m = k < top ? per(k) : 1, i = m > 1 ? Math.floor((q.lon * m) / 360) : 0, id = `${y},${i}`; if (!seen.has(id)) seen.set(id, one(y, i, m)); return seen.get(id); };
    };
    return t && [{ ratio: 0.8, sheet: football() }, picture(t, draw, { rim: () => [16, 18, 26] })];
  } },
  // 一张帆都不用：只有框架。每层是一圈波浪线编的网，隔一层翻个身，转起来花纹一直在变。10400 发，不用等
  { id: 'wanhua', name: '万花尺', lat: 15, bare: true, make(r, lat) {
    const top = Math.min(lat, r.num(38, 72)) - 0.1, m = lat < 30 ? r.int(3, 5) : r.int(1, top > 45 ? 3 : 5), lo = lat < 45 ? 1 : r.num(0.55, 1), from = lat < 30 ? r.num(0.54, 0.6) : r.num(0.42, 0.56);
    // 一圈最多编几股：再多线就挨上了（一格一格试出来的）
    const most = (t) => (t < 23 || m > 3 || (m === 3 && t > 65) ? 8 : m < 3 && t > 32 && t < 63 ? 12 : 10);
    // 一样高的几层是同一张图，画一次查一次就够
    const drawn = new Map(), web = (high) => { const key = high.toFixed(3); if (!drawn.has(key)) drawn.set(key, braid(most(high), m, high)); return drawn.get(key); };
    const nest = (k) => range(k, (i) => { const t = i / (k - 1); return { ratio: from + (1 - from) * t, sheet: web(top * (lo + (1 - lo) * t)), rot: flip(i), colors: (p) => () => solid(ramp([p.tones[1], p.tones[0], p.tones[2]], t)) }; });
    // 只有框架，发多少电全看线有多长：不够长就多套几层
    const long = (all) => all.reduce((x, { ratio, sheet: s }) => x + ratio * s.frames.reduce((y, l) => y + angle(s.nodes[l.a].p, s.nodes[l.b].p), 0), 0);
    let k = r.int(4, 7), out = nest(k);
    while (k < 10 && long(out) < 390) out = nest(++k);
    const good = new Map([...new Set(out.map((l) => l.sheet))].map((s) => [s, plain(s, lat)]));
    return [...good.values()].every(Boolean) ? out.map((l) => ({ ...l, sheet: good.get(l.sheet) })) : null;
  } },
  // 低应力等级最省火箭的一种：几条带子绕着竖轴立起来，每条管一片，合起来正好遮住整个天。1 级 1900 发，3 级起 1700 发，30 小时上下
  { id: 'tianmu', name: '天幕', lat: 15, make(r, lat) {
    const h = r.pick([15, 30, 45].filter((x) => x <= lat)), k = { 15: 6, 30: 3, 45: 2 }[h], edges = { 15: [-14.9, 14.9], 30: [-29.9, 0, 29.9], 45: [-44.9, -14, 14, 44.9] }[h], lo = r.num(0.45, 0.65), turn = r.num(115, 175) + 180 / k, skin = r.pick([() => 0, (j, i) => i % 2, (j, i) => (i + j) % 2]);
    const s = plain(drum(r.pick([12, 14, 16]), edges, skin), lat);
    return s && range(k, (i) => ({ ratio: lo * (1 / lo) ** (i / (k - 1)), sheet: s, rot: chain(spin([0, 1, 0], turn + (i * 180) / k), spin([1, 0, 0], 90)), colors: (p) => (c) => solid(c === 'line' ? p.line : mix(solid(ramp([p.tones[1], p.tones[0], p.tones[2]], i / (k - 1))), trim(p), c * 0.3)) }));
  } },
];
