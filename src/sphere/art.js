// 玩家自己打的字、放的图画到球上。图是 { w, h, data RGBA }（网页画好交进来），回 [{ name, lat 最少多少度, draw }]，draw 给 generate.js 的 make
import { at, dot, RAD } from './vec.js';
import * as M from './motifs.js';
import { plain, range } from './kit.js';
import { coloured, FULL, mix, paint, shade } from './paint.js';
import { banner, easel, globe } from './designs/canvas.js';
import { byLight, chosen } from './colors.js';
import { ribbons } from './ribbon.js';
import { beltHalf, BLEED, disc, DOT, RADIUS } from './lens.js';

/** 主角朝这个经度：预览一打开就是从这边看的（同 designs/canvas.js） */
const FRONT = 124;
const read = ({ w, data }) => (x, y) => { const i = (y * w + x) * 4; return data[i + 3] ? [data[i], data[i + 1], data[i + 2], data[i + 3]] : null; };

/** 几张图之间留得出缝，要缩到几倍：看第一张的上下两边，每个点都得离自己的中心明显更近 */
function apart(pic, [me, ...others], px) {
  const rim = [-1, 0, 1].flatMap((i) => [-1, 1].map((j) => [i * pic.w, j * pic.h]));
  const free = (k) => rim.every(([x, y]) => { const l = Math.hypot(x, y), d = ((l * px * k) / 2) * RAD, p = me.c.map((c, i) => c * Math.cos(d) + ((me.e[i] * x + me.up[i] * y) / l) * Math.sin(d)); return others.every((o) => dot(p, me.c) - dot(p, o.c) >= 0.1); });
  let k = 1; while (k > 0.3 && !free(k)) k -= 0.02;
  return k;
}
/** 贴纸：图平着贴在球的正面，后面再贴一两张，不跟着经纬线变形；别的地方是底色。back(调色板) 回底色。r 骰子：贴几张、多大、贴多高、歪多少、网格多密，每次不同 */
function poster(bitmap, back, lat, big, r) {
  const n = r.pick([12, 15, 18]), copies = r.pick([2, 2, 3]), lift = r.num(-4, 4), roll = r.num(-9, 9) * RAD, size = r.num(0.82, 1);
  const top = Math.min(lat, 75), s = M.bricks({ n, lats: M.flatRows(top, Math.round(top / 15)), shift: 0, wide: 1, tall: 1 });
  if (top === 75) for (const k of [75, -75]) s.ring(range(n, (i) => s.node(at(k, ((i - 0.5) * 360) / n))), { color: 0, line: 'line', euler: true });
  const sheet = plain(s, lat);
  if (!sheet) return null;
  const faces = range(copies, (i) => {
    const lon = FRONT + (i * 360) / copies, e = [-Math.sin(lon * RAD), 0, Math.cos(lon * RAD)], up = at(90 + lift, lon), c = Math.cos(roll), s = Math.sin(roll);
    return { c: at(lift, lon), e: e.map((v, k) => v * c + up[k] * s), up: up.map((v, k) => v * c - e[k] * s) };
  });
  const draw = (pal) => {
    const pic = typeof bitmap === 'function' ? bitmap(pal) : bitmap, full = size * Math.min(big / pic.h, Math.min(360 / copies - 30, 130) / pic.w), px = full * apart(pic, faces, full), ground = back(pal, pic);
    const look = (v) => { // 单位球上一点 → 图上的颜色
      const f = faces.reduce((a, b) => (dot(v, b.c) > dot(v, a.c) ? b : a)), d = Math.acos(Math.max(-1, Math.min(1, dot(v, f.c)))) / RAD, x = dot(v, f.e), y = dot(v, f.up), l = Math.hypot(x, y) || 1;
      return get(Math.floor((d * x) / l / px + pic.w / 2), Math.floor(pic.h / 2 - (d * y) / l / px));
    };
    const get = (x, y) => x >= 0 && y >= 0 && x < pic.w && y < pic.h && pic.at(x, y);
    return (p) => {
      // 一格里取 5×5 个点平均，边不起锯齿
      let r = 0, g = 0, b = 0, k = 0;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const c = look(at(p.lat + i * 0.3, p.lon + (j * 72) / p.of)); if (c) { const w = (c[3] ?? 255) / 255; r += c[0] * w; g += c[1] * w; b += c[2] * w; k += w; } }
      return k ? [...mix(ground, [r / k, g / k, b / k], k / 25), FULL] : [...ground, FULL];
    };
  };
  // 节点、框架、壳本身一律底色：细线落在笔画上会整根亮起来
  const flat = (pal) => { const c = back(pal, typeof bitmap === 'function' ? bitmap(pal) : bitmap); return (tone) => [...shade(c, tone === 'line' ? 0.75 : 1).map(Math.round), 255]; };
  return [{ ratio: 1, sheet, proto: { shell: 6 }, cells: (p) => paint(draw(p)), colors: flat }];
}
/** 表情符号照它自己的颜色 */
const tinted = (p) => p[3] > 60 && coloured(p);
/** 字写在单层的窄带上（ribbon.js）：[{ name, make(骰子, 上下各几度, 第几批) }]。line 同 textArt，另带 em 一个字多高、cuts 每个字从哪到哪 */
export const bandArt = ({ line }) => ribbons({ ...line, at: read(line) });
/** 字只有浓淡，颜色用调色板里最亮的那种；底是最暗的那种，调暗一点；玩家挑的原样上。line 是写成一行的图，block 是分了行、方一点的图 */
export function textArt({ line, block }) {
  const ink = (art) => (pal) => { const c = byLight(pal)[2], g = read(art); return { flat: true, w: art.w, h: art.h, at: (x, y) => { const p = g(x, y); return p && [...(tinted(p) ? p.slice(0, 3) : c), p[3]]; } }; };
  const dark = (pal) => { const [c] = byLight(pal); return chosen(pal, c) ? c : shade(c, 0.55); };
  return [{ name: '灯牌', lat: 15, draw: (r, lat) => banner(ink(line), r, lat) }, { name: '写字', lat: 45, draw: (r, lat) => poster(ink(block), dark, lat, Math.min(2 * lat - 12, 78), r) }];
}
/** 腰带的花样：(沿着接缝走多少度, 偏离接缝几度, 半宽, [深, 中, 亮], 一圈几个, 中间那道占几成) => 颜色 */
const BELTS = {
  '腰带': (o, x, h, [dark, mid], n, part) => (Math.abs(x) < h * part ? mid : dark),
  '棋盘腰带': (o, x, h, [dark, , pale], n) => ((Math.floor((o * n) / 180) + (x > 0 ? 1 : 0)) % 2 ? dark : pale),
  '斜纹腰带': (o, x, h, [dark, mid], n) => ((((o * n) / 360 + (x / h) * 0.5) % 1) + 1) % 1 < 0.5 ? dark : mid,
  '圆珠腰带': (o, x, h, [dark, mid], n) => { const step = 360 / n; return Math.hypot((((o % step) + step) % step) - step / 2, x) < h * 0.52 ? mid : dark; },
};
/**
 * 放图。front、back 是裁好的两个圆，盖住前后各半个球；wide 是绕一圈的长图；seam 接缝两边各几度（尺寸见 lens.js，网页裁好交进来）。
 * way 是裁剪界面要给几个框：two 两个圆，round 一个长框。once 的没有花样可换，每批只出一颗
 */
export function imageArt({ front, back, wide, seam }) {
  const pixel = ({ w, h, data }, x, y) => { const i = (Math.min(h - 1, Math.max(0, Math.floor(y))) * w + Math.min(w - 1, Math.max(0, Math.floor(x)))) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const ease = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
  const [ex, , ez] = [-Math.sin(FRONT * RAD), 0, Math.cos(FRONT * RAD)], [fx, , fz] = at(0, FRONT);
  const side = (pic, d, x, y) => { const l = Math.hypot(x, y) || 1, k = (disc(d) * RADIUS) / l; return pixel(pic, pic.w / 2 + k * x, pic.h / 2 - k * y); };
  /** 前后两个圆：离正面中心 90 度的那一圈是接缝，两边各 seam 度里慢慢换过去 */
  const two = (belt) => ([x, y, z]) => {
    const d = Math.acos(Math.max(-1, Math.min(1, x * fx + z * fz))) / RAD, r = x * ex + z * ez, on = belt?.(Math.atan2(y, r) / RAD, d - 90);
    if (on) return on;
    const t = belt || !seam ? (d < 90 ? 1 : 0) : ease((90 + seam - d) / (2 * seam));
    return t === 1 ? side(front, d, r, y) : t === 0 ? side(back, 180 - d, -r, y) : mix(side(back, 180 - d, -r, y), side(front, d, r, y), t);
  };
  /** 一张长图绕一圈：左右两头在背面接上，也慢慢换过去 */
  const round = ([x, y, z]) => {
    const lon = Math.atan2(x * ex + z * ez, x * fx + z * fz) / RAD, v = (90 - Math.asin(Math.max(-1, Math.min(1, y))) / RAD) * DOT, get = (o) => pixel(wide, (o + 180 + BLEED) * DOT, v), far = 180 - Math.abs(lon);
    return far < seam ? mix(get(lon > 0 ? lon - 360 : lon + 360), get(lon), 0.5 + 0.5 * ease(far / seam)) : get(lon);
  };
  /** 一格取 3×3 个点平均，斜边不起锯齿 */
  const fine = (look) => (p) => { const c = [0, 0, 0]; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) look(at(p.lat + i * 0.5, p.lon + (j * 120) / p.of)).forEach((v, k) => { c[k] += v / 9; }); return [...c, FULL]; };
  const whole = (draw) => (r, lat) => { const sheet = globe(lat); return sheet && [easel(sheet, draw(r), { dim: 0.92, along: true })]; };
  const belted = (style) => (r) => {
    const h = beltHalf(seam), n = Math.max(6, Math.round((style === '圆珠腰带' ? 180 : 130) / h) + r.int(-2, 2)) * 2, swap = r.odds(0.5), part = r.num(0.25, 0.6);
    return (pal) => { const [a, b, c] = byLight(pal), tones = swap ? [b, a, c] : [a, b, c]; return fine(two((o, x) => (Math.abs(x) > h ? null : Math.abs(x) > h - 1.6 ? c : BELTS[style](o, x, h, tones, n, part)))); };
  };
  return [
    { name: '前后拼', way: 'two', once: true, lat: 45, draw: whole(() => () => fine(two())) }, { name: '绕一圈', way: 'round', once: true, lat: 45, draw: whole(() => () => fine(round)) },
    ...Object.keys(BELTS).map((name) => ({ name, way: 'two', lat: 45, draw: whole(belted(name)) })),
  ];
}
