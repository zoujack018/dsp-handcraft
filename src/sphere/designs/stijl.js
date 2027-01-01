// 蒙德里安和风格派：每层只管一样东西（一种颜色、一把黑线），叠起来才是画；各层一转，构图就一直在变
import { at, lift, RAD } from '../vec.js';
import { byLight, chosen, light } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const mod = (a, n) => ((a % n) + n) % n, gapOf = (a, b) => mod(a - b + 180, 360) - 180, WHITE = [255, 255, 255], solid = (c) => [...c.map(Math.round), 255];
/** 打开页面时人平着看赤道：上下、左右、正对着人的三根轴 */
const UPWARD = [0, 1, 0], ACROSS = at(0, FRONT + 90), FACE = at(0, FRONT);
/** 一块横平竖直的长方形，太大的分几块。tone 写给上色用的名字 */
function slab(s, lo, hi, from, to, tone) {
  const near = lo * hi < 0 ? 0 : Math.min(Math.abs(lo), Math.abs(hi)), w = Math.max(1, Math.ceil(((to - from) * Math.cos(near * RAD)) / 24 - 1e-6)), h = Math.max(1, Math.ceil((hi - lo) / 24 - 1e-6)), X = (i) => from + ((to - from) * i) / w, Y = (k) => lo + ((hi - lo) * k) / h;
  for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) s.face([at(Y(k), X(i)), at(Y(k), X(i + 1)), at(Y(k + 1), X(i + 1)), at(Y(k + 1), X(i))], { color: tone, line: tone, euler: [true, false, true, false] });
}
/** 洗牌：先给每个掷一个数再排，哪个浏览器排出来都一样 */
const shuffle = (r, list) => list.map((v) => [r.next(), v]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
/** 绕一整圈的一条线，中间在 lat 度，wide 多宽 */
const hoop = (s, lat, wide, tone, n = 16) => range(n, (i) => s.face([at(lat - wide / 2, (i * 360) / n), at(lat - wide / 2, ((i + 1) * 360) / n), at(lat + wide / 2, ((i + 1) * 360) / n), at(lat + wide / 2, (i * 360) / n)], { color: tone, line: tone, euler: [true, false, true, false] }));
/** 白画布：几种白拼的一颗球，应力等级低的两头开口 */
function canvas(r, lat, n = 12) {
  const top = Math.min(lat, 75), s = M.bricks({ n, lats: M.flatRows(top, Math.max(2, Math.round(top / 15))), shift: 0, wide: 1, tall: 1, fill: () => r.pick(['white', 'white', 'cream', 'grey']) });
  if (top === 75) for (const k of [75, -75]) s.ring(range(n, (i) => s.node(at(k, ((i - 0.5) * 360) / n))), { color: 'white', line: 'line', euler: true });
  return plain(s, lat);
}
/** 红黄蓝黑白：画着原作就用原作的，玩家点了配色就深的当蓝、中的当红、浅的当黄 */
const primary = (pal) => {
  const [dark, mid, pale] = byLight(pal), real = !!pal.real;
  // 浅得发白的黄压深一点，不然在白底上看不见
  return { blue: dark, red: mid, crimson: real ? [168, 26, 38] : mix(mid, dark, 0.3), yellow: !real && !chosen(pal, pale) && light(pale) > 225 ? mix(pale, mid, 0.35) : pale, black: real ? [22, 22, 26] : shade(dark, 0.3), white: real ? [246, 244, 236] : mix(pale, WHITE, 0.86), cream: real ? [238, 235, 224] : mix(pale, WHITE, 0.76), grey: real ? [226, 228, 228] : mix(mix(pale, mid, 0.2), WHITE, 0.72), line: real ? [200, 198, 190] : mix(mix(pale, dark, 0.25), WHITE, 0.35) };
};
const inks = (pal) => { const all = primary(pal); return (t) => solid(all[t] ?? all.line); };
/** 斜 45 度的两根轴 */
const tilt = (v) => [0, 1, 2].map((i) => (UPWARD[i] + v * ACROSS[i]) / Math.SQRT2);
const LINE = [30, 30, 34], PRIMARY = [{ line: LINE, tones: [[224, 42, 30], [12, 58, 156], [246, 204, 40]] }], EARLY = { line: LINE, tones: [[226, 74, 36], [28, 62, 122], [250, 222, 90]] };

export default [
  { id: 'stprimary', name: '红黄蓝', lat: 60, tight: 1.08, bare: true, hues: [...PRIMARY, EARLY], make(r, lat) {
    // 最外面只有黑线，往里红的一层、蓝的一层、黄的一层，最里面一颗白球。黑线围出来的窗子里是什么颜色，每一刻都不一样
    const G = 7.5, N = 48, front = Math.round(FRONT / G), cage = new Sheet();
    // 横线：从上到下几道，每道一格宽；竖线：每两道横线之间各有几根，正面那一窗最大
    const rows = r.pick([[-53.5, -26, 26, 53.5], [-53.5, -34, 14, 53.5], [-53.5, -14, 34, 53.5]]), W = 5.2;
    const bars = rows.slice(1).map((_, k) => { const big = rows[k + 1] - rows[k] > 40, out = []; const start = front - (big ? 5 : r.int(1, 6)); let c = start; while (c < start + N - 4) { out.push(mod(c, N)); c += big ? r.pick([9, 10, 5, 6]) : r.pick([5, 7, 10, 12]); } return out; });
    rows.forEach((y, k) => {
      const cuts = new Set(range(N / 4, (i) => i * 4)); for (const b of [...(bars[k - 1] ?? []), ...(bars[k] ?? [])]) { cuts.add(b); cuts.add((b + 1) % N); }
      const all = [...cuts].sort((a, b) => a - b), lo = y - W / 2, hi = y + W / 2;
      all.forEach((a, i) => { const b = i + 1 < all.length ? all[i + 1] : all[0] + N; cage.face([at(lo, a * G), at(lo, b * G), at(hi, b * G), at(hi, a * G)], { color: 'black', line: 'black', euler: [true, false, true, false] }); });
    });
    bars.forEach((list, k) => { for (const b of list) slab(cage, rows[k] + W / 2, rows[k + 1] - W / 2, b * G, (b + 1) * G, 'black'); });
    const sheet = plain(cage, lat); if (!sheet) return null;
    // 颜色：打开时正好塞在黑线围的窗子里
    const panes = bars.flatMap((list, k) => { const all = [...list].sort((a, b) => a - b); return all.map((a, i) => ({ k, from: a + 0.5, to: (all[i + 1] ?? all[0] + N) + 0.5, lo: rows[k], hi: rows[k + 1] })); });
    const near = (p) => Math.abs(gapOf(((p.from + p.to) / 2) * G, FRONT)), order = [...panes].sort((a, b) => (b.hi - b.lo) * (b.to - b.from) / (20 + near(b)) - (a.hi - a.lo) * (a.to - a.from) / (20 + near(a)));
    const first = order[0], ahead = order.slice(1).filter((p) => near(p) < 62), seen = [...shuffle(r, ahead.slice(0, 3)), ...ahead.slice(3)], back = shuffle(r, order.slice(1).filter((p) => near(p) >= 62));
    const pick = { red: [first, back[0]], blue: [seen[0], back[1], back[2]], yellow: [seen[1], seen[4] ?? back[5], back[3]] };
    const layer = (tone, ratio) => { const s = new Sheet(), on = []; for (const p of pick[tone]) if (p && on.every((q) => p.lo > q.hi + 1 || q.lo > p.hi + 1 || Math.abs(gapOf((p.from + p.to) * G / 2, (q.from + q.to) * G / 2)) > ((p.to - p.from + q.to - q.from) * G) / 2 + 9)) on.push(p), slab(s, p.lo, p.hi, p.from * G, p.to * G, tone); return { ratio, sheet: plain(s, lat), colors: inks }; };
    const layers = [{ ratio: 1, sheet, colors: inks }, layer('red', 0.94), layer('blue', 0.88), layer('yellow', 0.82), { ratio: 0.76, sheet: canvas(r, lat), colors: inks }];
    return layers.every((l) => l.sheet) && layers;
  } },
  { id: 'stnyc', name: '纽约城', lat: 60, tight: 1.08, bare: true, hues: PRIMARY, make(r, lat) {
    // 23 条线：15 黄 4 蓝 4 红，和原作一样多。横的绕一根竖轴，竖的绕一根横轴，一层横一层竖套起来，线就真的一上一下编着
    const tones = shuffle(r, [...Array(15).fill('yellow'), ...Array(4).fill('blue'), ...Array(4).fill('red')]), K = 8, WIDE = 4.4;
    // 一幅画从上到下（从左到右）先撒好线，有疏有密。最靠边的两根和中间的一根归最外层，往里依次类推，同一层的就不会挤
    const size = (k) => 1 - k * 0.045, tall = (v, k) => Math.asin(Math.max(-0.99, Math.min(0.99, v / size(k)))) / RAD;
    const spots = (n, odd) => { for (let t = 0; t < 300; t++) {
      const wide = range(n - 1, () => 0.1 + r.next() ** 2.2), all = wide.reduce((a, b) => a + b), E = lat < 64 ? 0.79 : 0.83, room = 2 * E - (n - 1) * 0.078, x = [-E]; for (const w of wide) x.push(x.at(-1) + 0.078 + (w / all) * room);
      const mids = n === 12 ? [[4], [7], [5], [6]] : [[4], [6], [5], []], sets = range(4, (j) => [j, ...mids[j], n - 1 - j].map((i) => tall(x[i], 2 * j + odd)));
      if (sets.every((m) => m.every((v, i) => Math.abs(v) + WIDE / 2 < Math.min(lat, 64) && (!i || v - m[i - 1] > WIDE + 4.3)))) return sets;
    } return null; };
    const X = spots(11, 0), Y = spots(12, 1); if (!X || !Y) return null;
    const layers = range(K, (k) => {
      const ratio = size(k), s = new Sheet(), mine = (k % 2 ? Y : X)[k >> 1];
      for (const v of mine) hoop(s, v, WIDE, tones.pop(), Math.abs(v) > 50 ? 15 : 16);
      return { ratio, sheet: plain(s, lat), rot: lift(k % 2 ? UPWARD : ACROSS), colors: inks };
    });
    return layers.every((l) => l.sheet) && [...layers, { ratio: 1 - K * 0.045 - 0.01, sheet: canvas(r, lat), colors: inks }];
  } },
  { id: 'stpier', name: '码头与海', lat: 45, tight: 1.06, bare: true, hues: [{ line: [40, 40, 46], tones: [[40, 42, 48], [140, 144, 150], [238, 234, 224]] }, { line: [40, 40, 46], tones: [[40, 42, 48], [140, 150, 160], [214, 218, 220]] }], make(r, lat) {
    // 原作是一片椭圆的海，浪只剩加号减号。这里也扁成椭圆：一排浪一层，七层各走各的，浪就一排一排错开
    const K = 7, B = r.num(0.68, 0.74), edge = range(K + 1, (i) => -1 + (2 * i) / K), top = Math.min(lat, 75) - 0.6, mid = Math.round((FRONT + 90) / 1.5);
    const order = range(K).sort((a, b) => Math.abs(a - 2.9) - Math.abs(b - 2.9)), layers = [];
    for (const [rank, k] of order.entries()) {
      const c = (edge[k] + edge[k + 1]) / 2, th = Math.asin(c * 0.985), R0 = Math.hypot(Math.cos(th), B * Math.sin(th)), ratio = Math.min(R0, 1 - rank * 0.046), sheetTop = (z) => { const v = Math.asin(Math.max(-1, Math.min(1, (z * B) / ratio))) / RAD; return Math.max(-top, Math.min(top, v)); };
      const lo = sheetTop(edge[k] - 0.012), hi = sheetTop(edge[k + 1] + 0.012); if (hi - lo < 4.4) continue;
      const m = Math.max(Math.abs(lo), Math.abs(hi)) > 62 ? 12 : 15, sheet = plain(M.bricks({ n: m, lats: [lo, hi], shift: 0, wide: 1, tall: 1 }), lat); if (!sheet) return null;
      // 这一排里从左到右写一串符号
      const r0 = Math.ceil((lo + 90) / 1.5), r1 = Math.floor((hi + 90) / 1.5) - 1, N = 240, wide = 1 / Math.cos(((lo + hi) / 2) * RAD), rows = range(r1 - r0 + 1, () => new Uint8Array(N)), H = rows.length, set = (y, x) => { if (y >= 0 && y < H) rows[y][mod(x, N)] = 1; };
      const span = (y, x, dy, dx) => range(Math.abs(dy || dx) + 1, (i) => [y + i * Math.sign(dy), x + i * Math.sign(dx)]), free = (all) => all.every(([y, x]) => y >= 0 && y < H && [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => !rows[y + i]?.[mod(x + j, N)])));
      // 码头：正下方几根又长又直的竖线
      if (k < 3) for (const x of [-6, 6, ...(k < 2 ? [-2, 2] : [])]) for (let y = 0; y < H; y++) set(y, mid + Math.round(x * wide));
      for (let t = 0; t < 420; t++) {
        const y = r.int(0, H - 1), x = r.int(0, N - 1), h = r.int(1, 3), w = Math.round(r.int(2, 6) * wide), kind = r.pick(['+', '+', '+', '-', '-', '|', 'T', '⊥', 'L']);
        const all = [...('+|⊥L'.includes(kind) ? span(y, x, h, 0) : [[y, x]]), ...('+|T'.includes(kind) ? span(y, x, -h, 0) : []), ...(kind === '|' ? [] : span(y, x, 0, w)), ...('+-T⊥'.includes(kind) ? span(y, x, 0, -w) : [])];
        if (free(all)) for (const q of all) set(...q);
      }
      const draw = (pal) => { const [d, , w] = byLight(pal), paper = pal.real || chosen(pal, w) ? w : mix(w, WHITE, 0.6); return (p) => (rows[p.row - r0]?.[Math.floor(((p.col + 0.5) * N) / p.of)] ? d : paper); };
      layers.push(easel(sheet, draw, { ratio, rim: (pal) => mix(byLight(pal)[2], WHITE, 0.3) }));
    }
    return layers;
  } },
  { id: 'stdance', name: '俄罗斯舞', lat: 15, tight: 1.08, bare: true, hues: PRIMARY, make(r, lat) {
    // 一根根横竖的短杠，前后错开好几层，各走各的步子
    const top = Math.min(lat, 52) - 0.4, rows = Math.floor((2 * top + 4.4) / 9), K = 5, tones = r.pick([['black', 'red', 'yellow', 'blue', 'black'], ['black', 'blue', 'red', 'black', 'yellow'], ['red', 'black', 'blue', 'yellow', 'black']]);
    const layers = range(K, (k) => {
      const s = new Sheet(), on = [], free = (a, b, x, w) => on.every(([c, d, y, v]) => a > d + 4.3 || c > b + 4.3 || Math.abs(gapOf(x, y)) > w + v + 7.5);
      for (let t = 0; t < 260 && on.length < 4 + rows * 0.8; t++) { const up = (on.length + k) % 2 === 0, w = up ? 2.6 : r.num(9, 24), h = up ? r.num(9, Math.max(10, Math.min(56, 2 * top))) : 4.6, y = r.num(-top, top - h), x = t ? r.num(0, 360) : FRONT + r.num(-20, 20), W = up ? 2.6 / Math.cos(Math.max(Math.abs(y), Math.abs(y + h)) * RAD) : w; if (y + h > top || !free(y, y + h, x, W)) continue; on.push([y, y + h, x, W]); slab(s, y, y + h, x - W, x + W, tones[k]); }
      return { ratio: 1 - k * 0.055, sheet: plain(s, lat), colors: inks };
    });
    const drum = plain(M.bricks({ n: 12, lats: M.flatRows(Math.min(lat, 60), Math.max(1, Math.round(Math.min(lat, 60) / 15))), shift: 0, wide: 1, tall: 1, fill: () => 'white' }), lat);
    return drum && layers.every((l) => l.sheet) && [...layers, { ratio: 1 - K * 0.055 - 0.02, sheet: drum, colors: inks }];
  } },
  { id: 'stchair', name: '十五根木条', lat: 30, tight: 1.08, bare: true, hues: PRIMARY, make(r, lat) {
    // 15 根黑木条、一块红板、一块蓝板。木条搭过去都伸出头，断面涂黄；三个方向的木条各绕各的轴：横的五根轮着绕，竖的五根管前后，立在两边的五根管左右
    const axes = [UPWARD, ACROSS, FACE], W = 2.5;
    const layers = range(6, (k) => {
      const s = new Sheet(), n = k < 3 ? 3 : 2, ys = n === 3 ? [-r.num(20, 26), r.num(-4, 4), r.num(20, 26)] : [-r.num(10, 24), r.num(10, 24)], way = r.pick([1, -1]), base = k % 3 === 2 ? FRONT + 90 * (k === 2 ? 1 : -1) : FRONT;
      ys.forEach((y, i) => { const long = i % 2 ? r.num(74, 90) : r.num(66, 82), x = base + (i % 2 ? 180 + r.num(-14, 14) : way * (i - 1) * r.num(24, 36)), e = 5 / Math.cos(y * RAD), w = k === 5 ? 1.8 * W : W; slab(s, y - w, y + w, x - long, x + long, 'black'); for (const v of [1, -1]) slab(s, y - w, y + w, x + v * long - (v < 0 ? e : 0), x + v * long + (v > 0 ? e : 0), 'yellow'); });
      return { ratio: 1 - k * 0.055, sheet: plain(s, lat), rot: lift(axes[k % 3]), colors: inks };
    });
    // 红板朝前，蓝板从红板底下兜过去，一直立到背后
    const board = (tone, ratio, axis, x, long) => { const s = new Sheet(); slab(s, -24, 24, x - long, x + long, tone); return { ratio, sheet: plain(s, lat), rot: lift(axis), colors: inks }; };
    const all = [...layers, board('blue', 0.64, ACROSS, FRONT + 110, 90), board('red', 0.56, UPWARD, FRONT, 72)];
    return all.every((l) => l.sheet) && all;
  } },
  { id: 'stcounter', name: '斜着画', lat: 60, tight: 1.08, bare: true, hues: PRIMARY, make(r, lat) {
    // 整幅画歪 45 度。黑线和颜色故意对不上：线停着，颜色从线后面斜着滑过去
    const way = r.pick([1, -1]), A = tilt(way), B = tilt(-way);
    const lines = [[A, 1], [B, 0.95], [A, 0.9]].map(([axis, ratio], k) => { const s = new Sheet(); for (const y of k === 2 ? [r.num(-6, 6)] : [-r.num(18, 34), r.num(14, 34)]) hoop(s, y, r.pick([4.6, 6]), 'black'); return { ratio, sheet: plain(s, lat), rot: lift(axis), colors: inks }; });
    const s = new Sheet(); let x = FRONT - r.num(38, 58); const end = x + 360;
    for (const t of r.pick([[['red', 'white'], ['yellow', 'blue'], ['crimson'], ['blue', 'yellow'], ['blue'], ['yellow', 'red']], [['yellow', 'red'], ['blue'], ['crimson', 'yellow'], ['blue', 'white'], ['yellow'], ['red', 'blue']], [['blue', 'yellow'], ['red'], ['yellow', 'crimson'], ['white', 'red'], ['blue'], ['yellow', 'red']]])) { const w = r.num(38, 50); if (x + w > end - 6) break; const cut = r.num(-14, 14); if (t.length > 1) { slab(s, cut + 5, 52, x, x + w, t[0]); slab(s, -52, cut - 5, x + r.num(0, 14), x + w, t[1]); } else slab(s, cut - 28, cut + 28, x, x + w, t[0]); x += w + 7.5; }
    const color = { ratio: 0.84, sheet: plain(s, lat), rot: lift(A), colors: inks }, core = { ratio: 0.78, sheet: canvas(r, lat), rot: lift(A), colors: inks };
    return color.sheet && lines.every((l) => l.sheet) && [...lines, color, core];
  } },
  { id: 'sthalf', name: '一半又一半', lat: 75, tight: 1.08, bare: true, hues: [{ line: [30, 30, 34], tones: [[26, 26, 30], [168, 170, 172], [244, 242, 234]] }], make(r, lat) {
    // 黑方块小一半，就多一倍、往里一层、转得更快
    const inks = (pal) => { const [d, m, p] = byLight(pal), real = !!pal.real, all = { black: real || chosen(pal, d) ? d : shade(d, 0.45), white: real || chosen(pal, p) ? p : mix(p, WHITE, 0.7), grey: mix(m, WHITE, real ? 0.55 : 0.6), line: mix(m, WHITE, 0.3) }; all.cream = mix(all.white, all.grey, 0.18); return (t) => solid(all[t]); };
    const way = r.pick([1, -1]), lean = r.num(0.25, 0.95), raw = tilt(way).map((v, i) => v * lean + FACE[i] * 0.8), A = raw.map((v) => v / Math.hypot(...raw)), n = r.pick([3, 4, 5, 6]), w0 = n === 6 ? 38 : n === 5 ? 42 : 48, sizes = [w0, w0 / 2, w0 / 4, w0 / 8], turned = r.pick([0, r.num(-14, 14)]);
    let y = Math.min(lat - 1, n > 4 ? 74 : 80) - w0 * 1.875 - Math.max(4.4, w0 / 6) - 8.8; const spots = sizes.map((w) => { const c = y + w / 2; y += w + Math.max(4.4, w / 6); return c; });
    const layers = sizes.map((w, k) => { const s = new Sheet(); range(n, (i) => { const c = Math.cos(spots[k] * RAD), x = FRONT + turned * k + (i * 360) / n, W2 = Math.min(w / 2 / c, 180 / n - 2.4 / c); slab(s, spots[k] - w / 2, spots[k] + w / 2, x - W2, x + W2, 'black'); }); return { ratio: 1 - k * 0.06, sheet: plain(s, lat), rot: lift(A), colors: inks }; });
    return layers.every((l) => l.sheet) && [...layers, { ratio: 0.74, sheet: canvas(r, lat), rot: lift(A), colors: inks }];
  } },
  { id: 'stchecker', name: '昼夜棋盘', lat: 60, tight: 1.08, bare: true, hues: [{ line: [120, 120, 124], tones: [[52, 74, 140], [214, 84, 72], [244, 216, 128]] }], make(r, lat) {
    // 外面一幅亮的只铺了半边，边上零零落落；里面一幅暗的铺满。外面那层一转，天就一格一格黑下来
    const n = 24, top = lat >= 69 ? 69 : 60, rows = 12, dusk = FRONT + r.num(-14, 14) + r.pick([0, 180]), tile = (day, set) => { const s = M.bricks({ n, lats: M.flatRows(top, rows), shift: 0, wide: 1, tall: 1, fill: (k, i) => (day && r.next() < 0.5 - 0.62 * Math.sin((i * 15 - dusk) * RAD) ? null : r.pick(set)) }); if (top === 69) for (const v of [69, -69]) if (!day || v > 0 === (dusk < 200)) s.ring(range(n, (i) => s.node(at(v, (i - 0.5) * 15))), { euler: true, color: r.pick(set), line: 'line' }); return plain(s, lat); };
    const colors = (pal) => { const [d, m, p] = byLight(pal), pick = (c, other) => (chosen(pal, c) ? c : other), all = { blue: mix(d, WHITE, 0.5), pink: mix(m, WHITE, 0.45), yellow: pick(p, mix(p, WHITE, 0.3)), white: [246, 245, 240], pale: [222, 224, 226], navy: pick(d, shade(d, 0.7)), brick: pick(m, shade(m, 0.8)), coral: mix(m, p, 0.25), rose: pal.real ? [150, 88, 132] : mix(m, d, 0.45), line: mix(d, [120, 120, 120], 0.6) }; return (t) => solid(all[t] ?? all.line); };
    const day = tile(true, ['blue', 'pink', 'yellow', 'white', 'white', 'pale', 'pale']), night = tile(false, ['navy', 'navy', 'brick', 'brick', 'rose', 'coral']);
    return day && night && [{ ratio: 1, sheet: day, colors }, { ratio: 0.88, sheet: night, colors }];
  } },
  { id: 'sttree', name: '红树', lat: 60, hues: [{ line: [40, 40, 60], tones: [[28, 56, 138], [204, 56, 34], [196, 200, 202]] }], make(r, lat) {
    // 三年画了好几棵树，一棵比一棵不像树。正面是 1908 年的红树，往右转是灰树，再往右是开花的苹果树，枝子快变成格子了
    const sheet = globe(lat), n = noise(r), flip = r.pick([1, -1]);
    const grow = (wild) => {
      const out = [], limb = (x, y, a, len, w, depth) => {
        const p = [[x, y]], K = 6, side = r.pick([1, -1]); let b = a;
        for (let i = 1; i <= K; i++) { b += (Math.cos(b * RAD) > 0 ? -1 : 1) * (wild ? 5 : 7.5) + (wild ? r.num(-13, 13) : 0); x += (len / K) * Math.cos(b * RAD); y += (len / K) * Math.sin(b * RAD); p.push([x, y]); if (i > 1 && i < K && depth < 3 && w > (wild ? 1.25 : 1)) limb(x, y, b + side * (i % 2 ? 1 : -1) * r.num(28, 58), len * r.num(0.42, 0.66), w * r.num(0.5, 0.66), depth + 1); }
        out.push({ p: p.slice(0, 5), w }, { p: p.slice(3), w: w * 0.62 });
      };
      for (const a of [172, 146, 118, 88, 60, 34, 10]) limb(-4 + r.num(-2, 2), -20 + r.num(-3, 5), a + r.num(-7, 7), r.num(46, 62), r.num(3.2, 4.4), 0);
      return [...out, { p: [[3, -64], [1, -50], [-4, -36], [-6, -26], [-3, -14]], w: 7.5 }, { p: [[9, -66], [4, -52], [0, -42]], w: 5 }, { p: [[-7, -66], [-3, -52], [-3, -42]], w: 5 }].sort((a, b) => a.w - b.w);
    };
    const red = grow(true), grey = grow(false).filter((q) => q.w > 1.1);
    const A = sketch(red.flatMap((q) => [...(q.w > 1.6 ? [{ p: q.p, wide: q.w + 1.6, tone: 0 }] : []), { p: q.p, wide: Math.max(1.3, q.w), tone: q.w < 1.4 && r.odds(0.4) ? 0 : 1 }, ...(q.w > 2.4 ? [{ p: q.p.map(([x, y]) => [x - q.w * 0.22, y + q.w * 0.2]), wide: 1, tone: 2 }] : [])])), B = sketch(grey.map((q) => ({ p: q.p, wide: Math.max(1.5, q.w * 1.1), tone: 0 })));
    // 第三棵：全是扁扁的弧，两道一合像一片叶子
    const C = sketch([...range(54, () => { const x = r.num(-58, 58), y = r.num(-46, 58), l = r.num(12, 30), h = r.num(3, 9) * r.pick([1, -1]); return { p: [[x - l / 2, y], [x - l / 4, y + h * 0.75], [x, y + h], [x + l / 4, y + h * 0.75], [x + l / 2, y]], wide: 1.5, tone: 0 }; }), ...range(16, () => { const x = r.num(-50, 50), y = r.num(-50, 40); return { p: [[x, y], [x + r.num(-2, 2), y + r.num(10, 26)]], wide: 1.4, tone: 0 }; }), { p: [[0, -66], [-1, -40], [1, -10], [0, 30]], wide: 2.6, tone: 0 }]);
    const eyes = [0, 1, 2].map((i) => local(4, FRONT + i * 120 * flip, 88));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), real = !!pal.real, sky = [shade(dark, 0.62), dark, mix(dark, [70, 120, 200], 0.45), mix(dark, WHITE, 0.4)], grounds = [shade(dark, 0.55), mix(dark, mid, 0.35), mix(mid, WHITE, 0.15)], silver = [mix(shade(pale, 0.5), dark, 0.12), shade(pale, 0.72), pale, mix(pale, WHITE, 0.5)], bloom = real ? [[150, 140, 104], [186, 172, 126], [208, 200, 170], [150, 160, 158], [196, 168, 140]] : [mix(pale, mid, 0.45), mix(pale, mid, 0.25), mix(pale, WHITE, 0.4), mix(pale, dark, 0.3), mix(pale, mid, 0.6)];
      const night = shade(dark, 0.3), soot = real ? [34, 36, 42] : shade(dark, 0.32);
      return (p) => {
        const o = mod((p.lon - FRONT) * flip + 60 + 9 * n(p.x * 5, p.y * 5, p.z * 5), 360), k = Math.floor(o / 120), q = eyes[k](p);
        // 一笔一笔横着抹的短杠
        const dash = n(Math.cos(p.lon * RAD) * 7, p.lat * 0.42, Math.sin(p.lon * RAD) * 7), wash = n(p.x * 2.2, p.y * 2.2, p.z * 2.2, 2);
        let c;
        if (k === 0) c = p.lat < -40 + 4 * wash ? ramp(grounds, 0.4 + dash * 0.7 + 0.5 * wash) : ramp(sky, 0.42 + dash * 0.55 + wash * 0.5);
        else if (k === 1) { const swirl = q ? n(Math.hypot(q[0], q[1] + 20) * 0.16, Math.atan2(q[1] + 20, q[0]) * 2.2, 3) : 0; c = ramp(silver, 0.5 + swirl * 0.8 + dash * 0.25); }
        else { const [x, y] = q ?? [0, 0], u = Math.floor((x + 5 * Math.sin(y / 9)) / 9), v = Math.floor((y + 3 * Math.sin(x / 11)) / 7); c = mix(bloom[mod(u * 7 + v * 11 + ((u * v) % 3), 5)], bloom[2], 0.25 + dash * 0.6); }
        for (const [i, pic, tones] of [[2, C, [mix(soot, bloom[0], 0.2)]], [1, B, [soot]], [0, A, [night, mid, mix(mid, [255, 190, 90], 0.45)]]]) { const at2 = eyes[i](p); if (at2) c = pic(at2[0] * flip, at2[1], c, tones); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'stcow', name: '奶牛变方块', lat: 30, bare: true, hues: [{ line: [60, 60, 66], tones: [[28, 66, 154], [70, 146, 84], [246, 206, 62]] }], make(r, lat) {
    // 一头低头吃草的奶牛，绕球走一圈，走着走着变成 14 块长方形：1 黄 4 绿 3 蓝 4 黑 2 红，和原作一样多
    const ring = plain(M.bricks({ n: 12, lats: [-30, 0, 30], shift: 0, wide: 1, tall: 1 }), lat), turn = r.pick([0, 0, 1, 2, 4]), way = r.pick([1, -1]), face = r.pick([1, -1]), slip = r.num(-14, 14), wool = () => r.num(-1.6, 1.6), snap = (v) => Math.round(v / 1.5) * 1.5;
    const box = (tone, [a, b, c, d]) => ({ tone, p: [[a, b], [c, b], [c, d], [a, d]].map((q) => q.map(snap)) }), S = (tone, ...p) => ({ tone, p });
    // [颜色, 拼成牛的时候, 散开以后]，都是 [左, 下, 右, 上]
    const BLOCKS = [['green', [-33, -27, -18, -22.5], [-33, -25.5, -22.5, -9]], ['green', [-16.5, -27, -1.5, -22.5], [-13.5, -27, 3, -21]], ['green', [0, -27, 15, -22.5], [9, -4.5, 21, 9]], ['green', [16.5, -27, 33, -22.5], [22.5, 13.5, 33, 22.5]],
      ['black', [-21, 0, -6, 18], [-31.5, 6, -18, 12]], ['black', [-21, -22.5, -15, 0], [-18, -18, -12, 1.5]], ['black', [7.5, -22.5, 12, -6], [9, -22.5, 13.5, -9]], ['black', [-6, -6, 6, 0], [6, 13.5, 19.5, 18]],
      ['yellow', [-6, 0, 6, 18], [-6, -4.5, 6, 9]], ['blue', [6, -6, 18, 19.5], [-13.5, 15, 3, 22.5]], ['blue', [-12, -22.5, -7.5, 0], [-31.5, -3, -24, 1.5]], ['blue', [13.5, -22.5, 18, -6], [18, -21, 22.5, -9]], ['red', [18, -4.5, 25.5, 12], [25.5, -4.5, 33, 7.5]], ['red', [22.5, -19.5, 31.5, -4.5], [-6, -16.5, 4.5, -10.5]]];
    const grass = box('green', [-33, -27, 33, -22.5]), hoof = (x) => box('black', [x, -22.5, x + 4.5, -19.5]);
    const cow = [grass, S('black', [-21, 15], [-25.5, 9], [-26, -6], [-28, -12], [-23.5, -12], [-23.5, 8], [-20, 13]),
      { ...S('shade', [-13, -4], [-12, -14], [-12, -22.5], [-7.5, -22.5], [-7.5, -13], [-5, -5]), line: 1.5 }, { ...S('shade', [14, -5], [15, -14], [15, -22.5], [19.5, -22.5], [19.5, -13], [20, -5]), line: 1.5 },
      { ...S('white', [-21, 3], [-21, -9], [-19.5, -13], [-19.5, -22.5], [-15, -22.5], [-14.5, -12], [-10, -3]), line: 1.5 }, { ...S('white', [7, -3], [8, -13], [7.5, -22.5], [12, -22.5], [13, -12], [15, -3]), line: 1.5 },
      { ...S('white', [-21.5, 15], [-18, 17.5], [-6, 16], [6, 16], [13, 18.5], [18.5, 16], [23, 8], [26, 1], [30.5, -5], [33, -14], [31.5, -19], [27.5, -19.5], [24, -14], [20, -8], [16, -5.5], [8, -7.5], [-4, -8.5], [-12, -6], [-19, -4], [-22, 4]), line: 1.6 },
      S('white', [-19, 2], [-18, -9], [-12, -9], [-10, 2]), S('white', [9.5, 2], [10, -9], [13, -9], [14, 2]), S('pink', [-9, -7.5], [-2, -8.5], [-3, -12], [-8, -12]),
      ...r.pick([[[[-21.5, 15], [-18, 17], [-11, 16.4], [-9, 10], [-12, 3], [-17, 0], [-21, 3]], [[-4, 15.6], [6.5, 16], [8, 8], [4, 1], [-2, 3], [-6, 9]], [[12, 18], [18.5, 16], [22, 9], [18, 1], [13, 4], [10, 11]]], [[[-16, 17], [-2, 16], [0, 7], [-6, -1], [-14, 2], [-18, 9]], [[4, 16], [13, 18.5], [18.5, 16], [22, 9], [17, 3], [8, 5]], [[-21, 4], [-17, 2], [-15, -4], [-20, -4]]], [[[-21.5, 15], [-18, 17], [-13, 16.6], [-12, 9], [-18, 5], [-21.5, 7]], [[-8, 16], [10, 17], [12, 6], [5, -2], [-5, 0], [-11, 7]], [[16, 17], [18.5, 16], [23, 8], [19, 1], [15, 7]]]]).map((q) => S('black', ...q.map(([x, y]) => (y > 14 ? [x, y] : [x + wool(), y + wool()])))),
      S('black', [22, 6], [26, 1], [30.5, -5], [31.5, -9], [28, -11], [24, -9], [20.5, -2]), S('pink', [29, -15], [32.5, -14], [31.5, -18.5], [27.5, -19], [26.5, -15.5]), box('white', [25.5, -6, 27, -4.5]),
      S('black', [20.5, 3], [14, 3], [14.5, -1], [21, -1.5]), S('yellow', [23.5, 6], [27, 12], [30.5, 11], [27.5, 8], [26, 3]), hoof(-19.5), hoof(7.5), hoof(-12), hoof(15)];
    const sharp = [grass, S('black', [-20, 18], [-28, -9], [-25.5, -9], [-18, 9]), S('blue', [-13, 0], [-12, -22.5], [-7.5, -22.5], [-6, 0]), S('blue', [13, -3], [14, -22.5], [18.5, -22.5], [19.5, -3]), S('black', [-22, 18], [-6, 16.5], [-6, 0], [-21, 0]), S('black', [-21, 0], [-20, -22.5], [-15, -22.5], [-12, 0]),
      S('yellow', [-6, 16.5], [6, 16.5], [6, 0], [-6, 0]), S('black', [-9, 0], [6, 0], [6, -7.5]), S('blue', [6, 16.5], [15, 20], [23, 9], [16, -6], [6, -7.5]), S('black', [7, -5], [7.5, -22.5], [12, -22.5], [14.5, -5]), S('red', [15, 20], [30, -4], [20, -4]), S('red', [20, -4], [30, -4], [33, -18], [27, -21]), S('yellow', [25, 5], [31.5, 12], [27, 1])];
    // 一格一格的硬边，不晕开：line 是外面再描一道黑的
    const cut = (list) => (x, y) => { let out = null; for (const { p, tone, line } of list) { let odd = false, near = 9; p.forEach(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length], ux = bx - ax, uy = by - ay; if (ay > y !== by > y && x < ax + (ux * (y - ay)) / uy) odd = !odd; if (line) { const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t)); } }); if (odd) out = tone; else if (line && near < line) out = 'black'; } return out; };
    const stages = [cut(cow), cut(sharp), ...[0, 0.55, 1].map((t) => cut(BLOCKS.map(([tone, a, b]) => box(tone, a.map((v, i) => v + (b[i] - v) * t)))))];
    const draw = (pal) => {
      const [d, m, p0] = byLight(pal), real = !!pal.real, tones = { blue: d, green: m, yellow: p0, red: real ? [212, 52, 42] : mix(m, [230, 60, 50], 0.6), pink: real ? [238, 150, 140] : mix(mix(m, [230, 60, 50], 0.6), WHITE, 0.45), black: real ? [26, 26, 30] : shade(d, 0.35), white: WHITE, shade: [196, 198, 204] }, paper = real ? [232, 228, 214] : mix(p0, WHITE, 0.7);
      return (p) => { const i = mod(Math.round((way * gapOf(p.lon, FRONT + slip)) / 72) + turn, 5), x = face * gapOf(p.lon, FRONT + slip + way * (i - turn) * 72); return tones[stages[i](x + 0.02, p.lat + 0.01)] ?? paper; };
    };
    return ring && [easel(ring, draw, { rim: () => [120, 120, 124] })];
  } },
  { id: 'stvictory', name: '胜利之舞', lat: 60, tight: 1.08, bare: true, hues: PRIMARY, make(r, lat) {
    // 底下一颗画满的，外面飘着几十片还没定下来贴哪儿的彩色小纸片
    const sheet = globe(lat), W = 120, H = 60, cut = (n, lo, hi) => { const out = []; for (let x = r.int(0, 3); x < n - 1; x += r.int(lo, hi)) out.push(x); return out; }, V = new Set(cut(W, 4, 9)), R = new Set(cut(H, 3, 7)), grid = range(H, () => Array(W).fill('white'));
    const bits = ['yellow', 'yellow', 'yellow', 'red', 'blue', 'white', 'grey', 'black'], fields = ['white', 'white', 'grey', 'yellow', 'red', 'blue', 'white', 'grey', 'cream'];
    const xs = [...V], ys = [...R];
    ys.concat(H).forEach((y1, j) => { const y0 = j ? ys[j - 1] + 1 : 0; xs.forEach((x0, i) => { const x1 = (xs[i + 1] ?? xs[0] + W) - 1, tone = r.pick(fields), other = r.pick(fields.filter((t) => t !== tone).concat('red', 'blue')), a = r.int(1, 3), b = r.int(1, 2); for (let y = y0; y < y1; y++) for (let x = x0 + 1; x <= x1; x++) grid[y][mod(x, W)] = x - x0 >= a && x1 - x >= 1 && y - y0 >= b - 1 && y1 - y > 1 && x1 - x0 > 3 ? other : tone; }); });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (V.has(x) || R.has(y)) { let t = r.pick(bits); if (t === grid[y][mod(x - 1, W)]) t = r.pick(bits); grid[y][x] = t; }
    const draw = (pal) => { const all = primary(pal); return (p) => all[grid[p.row >> 1][Math.floor(((p.col + 0.5) * W) / p.of)]]; };
    const tape = [1, 0.95].map((ratio) => { const s = new Sheet(), on = []; for (let t = 0; t < 150 && on.length < 26; t++) { const w = r.pick([4.8, 4.8, 7, 10]), h = r.pick([4.8, 4.8, 7]), y = r.num(-54, 50), x = r.num(0, 360), c = Math.cos(Math.max(Math.abs(y), Math.abs(y + h)) * RAD), W2 = w / c / 2; if (on.some(([a, b, z, v]) => y < b + 4.3 && a < y + h + 4.3 && Math.abs(gapOf(x, z)) < W2 + v + 8)) continue; on.push([y, y + h, x, W2]); slab(s, y, y + h, x - W2, x + W2, r.pick(['yellow', 'red', 'blue', 'yellow', 'black'])); } return { ratio, sheet: plain(s, lat), colors: inks }; });
    return sheet && tape.every((l) => l.sheet) && [...tape, easel(sheet, draw, { ratio: 0.88, along: true, dim: 0.9 })];
  } },
  { id: 'stpastel', name: '彩色平面', lat: 60, tight: 1.08, bare: true, hues: [{ line: [150, 150, 150], tones: [[94, 130, 184], [226, 140, 150], [240, 208, 130]] }], make(r, lat) {
    // 粉的、蓝的、黄的长方形飘在白底上，谁也不挨着谁
    const colors = (pal) => { const [d, m, p] = byLight(pal), all = { ...primary(pal), blue: d, red: m, yellow: p, black: shade(d, 0.35) }; return (t) => solid(all[t] ?? all.line); };
    const layers = ['red', 'blue', 'yellow'].map((tone, k) => { const s = new Sheet(), on = []; for (let t = 0; t < 300 && on.length < 9; t++) { const w = r.num(14, 34), h = r.num(12, 30), y = r.num(-56, 56 - h), x = r.num(0, 360), c = Math.cos(Math.max(Math.abs(y), Math.abs(y + h)) * RAD), W2 = w / c / 2; if (W2 > 32 || on.some(([a, b, z, v]) => y < b + 4.3 && a < y + h + 4.3 && Math.abs(gapOf(x, z)) < W2 + v + 9)) continue; on.push([y, y + h, x, W2]); slab(s, y, y + h, x - W2, x + W2, tone); } return { ratio: 1 - k * 0.07, sheet: plain(s, lat), colors }; });
    return layers.every((l) => l.sheet) && [...layers, { ratio: 0.76, sheet: canvas(r, lat), colors }];
  } },
];
