// 玩家打的字写在单层的窄带上：一圈重复着写，逐格涂。上下各 15 度是应力系统 1 级，那时整球还画不了
import { at, latOf, lonOf } from './vec.js';
import { Sheet } from './sheet.js';
import { plain, range } from './kit.js';
import { cellAt, coloured, glow, mean, mix, paint, shade } from './paint.js';
import { baseOf, byLight, chosen, light } from './colors.js';

/** 上下各几度：再窄汉字就看不清了 */
export const WORDY = [15, 30];
/** 一圈 240 格、一行 1.5 度；0 格在经度 -90。第一遍字的正中朝 124 度，页面一打开就看着它 */
export const TALL = 1.5;
const AROUND = 240, FRONT = (124 + 90) / TALL, lonAt = (col) => col * TALL - 90;
const mod = (a, n) => ((a % n) + n) % n;
/** 字这一条能占到上下几度：再高，一块壳就大得手画铺不上，外面另加一排窄的，窄过 4.5 度节点就太挤 */
export const innerOf = (half) => (half <= 20 ? half : Math.min(20, half - 4.5));
/** 这么高的一排，一块最宽几度 */
export const widest = (inner) => Math.min(30, 2 * Math.sqrt(22.8 ** 2 - inner ** 2));

/** 竖着分块的一条：lats 从下往上几条横线，lons 竖线在哪几度（绕一圈）。teeth 一块上下两头各几个尖，尖到 tip 度，尖头偏在一格的几成 */
export function belt(lats, lons, teeth = 0, tip = 0, lean = 0.5) {
  const s = new Sheet(), n = lons.length, [low, high] = [lats[0], lats.at(-1)];
  for (let i = 0; i < n; i++) {
    const l = lons[i], w = mod(lons[(i + 1) % n] - l, 360) || 360, steps = range(teeth + 1 || 1, (k) => l + (w * k) / (teeth || 1));
    for (let k = 0; k < lats.length - 1; k++) {
      const [a, b] = [lats[k], lats[k + 1]], along = (y, out) => (teeth && out ? steps : [l, l + w]).map((x) => at(y, x)), down = along(a, a === low), up = along(b, b === high).reverse();
      s.face([...down, ...up], { color: 0, line: 'line', euler: [...down.slice(1).map(() => true), false, ...up.slice(1).map(() => true), false] });
    }
    for (let k = 0; k < teeth; k++) for (const [y, t] of [[low, -tip], [high, tip]]) s.face([at(y, steps[k]), at(y, steps[k + 1]), at(t, steps[k] + (steps[k + 1] - steps[k]) * lean)], { color: 1, line: 'line', euler: [true, false, false] });
  }
  return s;
}
/** 竖线放在字和字中间，一块装不下几个字就几个字一条，一个字太宽的才从字里面过，左右挪一挪，挑笔画最少的那一列（「中」正中就是一竖），挪不开就多分一块。more(一共几块) 给 belt 的尖 */
function posts(lats, inner, { start, times, pitch, seams, inkAt }, more = () => []) {
  for (let most = widest(inner) / TALL; most > 6; most *= 0.93) {
    const lons = [], split = (from, to, n) => { // 分成 n 块，每条竖线在平分的地方左右挪，挑笔画最少的；ink 是最糟那条压着几成笔画
      const at = [from], near = range(13, (q) => (q % 2 ? -1 : 1) * Math.ceil(q / 2) * 0.5); let ink = 0;
      for (let k = 1; k < n; k++) { const even = from + ((to - from) * k) / n, x = near.map((d) => even + d).filter((x) => x - at.at(-1) <= most && to - x <= most * (n - k) && x - at.at(-1) > 4).reduce((a, x) => (inkAt(x) < inkAt(a) - 0.02 ? x : a), even); at.push(x); ink = Math.max(ink, inkAt(x)); }
      return { at, ink };
    };
    for (let i = 0; i < seams.length - 1;) {
      let j = i + 1; while (j + 1 < seams.length && seams[j + 1] - seams[i] <= most) j++;
      const need = Math.ceil((seams[j] - seams[i]) / most - 1e-6), [a, b] = [split(seams[i], seams[j], need), need > 1 && split(seams[i], seams[j], need + 1)];
      lons.push(...(b && a.ink > 0.4 && b.ink < a.ink - 0.2 ? b : a).at);
      i = j;
    }
    const all = range(times, (k) => lons.map((x) => lonAt(start + k * pitch + x))).flat(), s = all.length > 2 && plain(belt(lats, all, ...more(all.length)));
    if (s) return s;
  }
  return null;
}

/** 排一圈字：room 上下各几行能写，gap 两遍之间至少空几格。seams 是一遍里字和字的缝在第几格（头尾是两遍的正中间，空当宽的贴着字边再加一条）。inkAt(第几格) 是那条竖线上有几成是笔画。look 回每一格的 { ink 字盖住几成和颜色, off 离两遍正中间几格 } */
function typeset(pic, room, gap) {
  const h = Math.max(pic.h, 0.72 * (pic.em ?? pic.h)), rows = Math.min(2 * room, Math.floor(((AROUND - gap) * h) / pic.w)), wide = (rows * pic.w) / h, times = Math.max(1, Math.floor(AROUND / (wide + gap))), pitch = AROUND / times, start = Math.round(FRONT - wide / 2);
  const px = h / rows, drop = (h - pic.h) / 2, top = Math.ceil(rows / 2);
  const space = pitch - wide, words = (pic.cuts ?? []).filter(Boolean), rim = space / 2 > 4.2 ? [1] : [], seams = [-space / 2, ...rim.map((d) => -d), ...words.slice(1).map((c, i) => (words[i][1] + c[0]) / 2 / px).filter((x, i, l) => x > 2.2 && x < wide - 2.2 && (!i || x - l[i - 1] > 3.2)), ...rim.map((d) => wide + d), wide + space / 2];
  return { rows, times, pitch, start, space, seams, inkAt: (x) => (x <= 0 || x >= wide ? 0 : bold(mean(pic, (x - 1) * px, (x + 1) * px, -drop, h - drop)?.[3] ?? 0)), look: ({ row, col }) => {
    const x = mod(col - start, AROUND); let k = Math.floor(x / pitch); if (x < Math.round(k * pitch)) k--; else if (x >= Math.round((k + 1) * pitch)) k++;
    const u = x - Math.round(k * pitch), y = top - 1 - (row - 60);
    return { off: mod(u + 0.5 - wide / 2, pitch) - pitch / 2, ink: y < 0 || y >= rows || u > wide ? null : mean(pic, u * px, (u + 1) * px, y * px - drop, (y + 1) * px - drop) };
  } };
}
/** 笔画细，一格只盖住一半也算写上了，不然汉字糊成一片 */
const bold = (k) => Math.max(0, Math.min(1, (k - 0.24) / 0.46));
/** 表情符号照它自己的颜色，字用 tone */
const write = (ink, under, tone, bright) => { const k = ink ? bold(ink[3]) : 0; if (!k) return under; const c = mix(under, coloured(ink) ? ink : tone, k); return bright && k > 0.5 ? glow(c) : c; };
/** 两遍之间的小花：(横着几格, 竖着几格, 多大) => 在不在里面 */
const MARKS = { diamond: (x, y, s) => Math.abs(x) + Math.abs(y) <= s, dot: (x, y, s) => Math.hypot(x, y) <= s * 0.8, plus: (x, y, s) => Math.min(Math.abs(x), Math.abs(y)) <= s * 0.3 && Math.max(Math.abs(x), Math.abs(y)) <= s, star: (x, y, s) => Math.abs(x * y) <= s * 0.35 && Math.max(Math.abs(x), Math.abs(y)) <= s, bars: (x, y, s) => Math.abs(y) <= s * 1.3 && Math.abs(Math.abs(x) - s * 0.5) <= 0.5 };
/** 玩家挑的底色原样上，配色里的调暗一点，字才亮得出来 */
const deep = (pal, c, k = 0.55) => (chosen(pal, c) ? c : shade(c, k));

/**
 * 六种样子。turn(几种里挑一种) 换一批就轮到下一种，别的照骰子 r 掷。R 上下各几行，m 字的上下各空几行；e 是离边几行（最外面一行是 0）。
 * tones(调色板) 回 (格子, 这一格的字) => 颜色
 */
const PLAIN = {
  字带: (r, turn) => {
    const style = turn(['one', 'dots', 'two']), mark = MARKS[r.pick(Object.keys(MARKS))], beat = r.pick([4, 5, 6]);
    return { gap: 12, margin: (R) => Math.max(2, Math.round(R * 0.2)), back: (pal) => deep(pal, byLight(pal)[0]), tones: (pal, { m, rows, space }) => {
      const [dark, mid, pale] = byLight(pal), ground = deep(pal, dark), big = Math.min(space * 0.28, rows * 0.24), t = Math.max(1, Math.round(m / 5));
      return (p, { ink, off }, e, y) => (e < t || (style === 'two' && m > 3 && e >= t * 2 && e < t * 3) ? (style === 'dots' && p.col % beat >= beat / 2 ? ground : mid) : big >= 1.2 && mark(off, y, big) ? mid : write(ink, ground, pale));
    } };
  },
  跑马灯: (r, turn) => {
    const chase = turn([2, 3, 4]), mark = MARKS[r.pick(['diamond', 'dot', 'star'])];
    return { gap: 12, margin: (R) => Math.max(2, Math.round(R * 0.15)), back: (pal) => deep(pal, byLight(pal)[0], 0.18), tones: (pal, { m, rows, space }) => {
      const [dark, mid, pale] = byLight(pal), flat = chosen(pal, dark), big = Math.min(space * 0.28, rows * 0.24), t = Math.max(1, Math.round(m / 4));
      return (p, { ink, off }, e, y) => {
        const ground = flat ? dark : shade(dark, (p.col + p.row) % 2 ? 0.12 : 0.24);
        return e < t ? (Math.floor(p.col / (chase * t)) % 2 ? glow(mid) : shade(dark, 0.3)) : big >= 1.2 && mark(off, y, big) ? glow(mid) : write(ink, ground, pale, true);
      };
    } };
  },
  警戒线: (r, turn) => {
    const w = turn([3, 4, 5, 6]), way = r.pick([-1, 1]);
    return { gap: 14, margin: (R) => Math.max(3, Math.round(R * 0.24)), back: (pal) => byLight(pal)[2], tones: (pal, { m, space }) => {
      const [dark, mid, pale] = byLight(pal), ink2 = deep(pal, dark, 0.5);
      return (p, { ink, off }, e, y) => {
        const slash = Math.floor(mod(p.col + way * y, AROUND) / w) % 2;
        return e < m - 1 ? (slash ? ink2 : mid) : write(ink, Math.abs(off + way * y * 0.6) < Math.min(3, space * 0.18) ? mid : pale, ink2);
      };
    } };
  },
  胶片: (r, turn) => {
    const step = turn([1, 2, 4]);
    const film = (pal) => { const [, mid] = byLight(pal), [dark] = byLight(baseOf(pal)); return mix(mid, dark, chosen(pal, mid) ? 0 : 0.6); }; // 掺的暗色照原来那套，只换最暗的那种时底色不动
    return { gap: 12, margin: (R) => Math.max(3, Math.round(R * 0.26)), back: film, tones: (pal, { m, space }) => {
      const [dark, mid, pale] = byLight(pal), strip = deep(pal, dark, 0.3), low = Math.max(1, Math.floor(m * 0.25)), high = Math.max(low + 1, Math.floor(m * 0.68)), big = Math.max(1, Math.round((high - low) * 0.9)), n = Math.round(AROUND / (2 * big + step));
      return (p, { ink, off }, e) => (e < m ? (e >= low && e < high && mod((p.col * n) / AROUND, 1) < 0.5 ? pale : strip) : Math.abs(off) < 1 ? strip : Math.abs(off) < space * 0.3 ? mid : write(ink, film(pal), pale));
    } };
  },
};
/** 上下两头是尖的：字在中间那条，尖是另外的壳 */
function crown(r, turn, pic, half) {
  const tip = half, inner = half - Math.max(4.5, half * 0.28), room = Math.floor(inner / TALL + 0.01), set = typeset(pic, room, 10), mark = MARKS[r.pick(Object.keys(MARKS))], turns = r.odds(0.5), lean = turn([0.5, 0.15, 0.85]);
  const sheet = posts([-inner, inner], inner, set, (n) => [n > 20 ? 1 : n > 13 ? 2 : 3, tip, lean]);
  const draw = (pal) => { const [dark, mid, pale] = byLight(pal), ground = deep(pal, dark), big = Math.min(set.space * 0.28, set.rows * 0.24); return (p) => { const l = set.look(p), y = p.lat / TALL; return Math.abs(p.lat) > inner ? mid : big >= 1.2 && mark(l.off, y, big) ? (turns ? mid : pale) : write(l.ink, ground, pale); }; };
  return { sheet, draw, line: (v, to) => !to || Math.abs(latOf(v)) > inner + 0.1 || Math.abs(latOf(to)) > inner + 0.1, back: (pal) => deep(pal, byLight(pal)[0]) };
}
/** 一个字一块，框架就在字和字中间，像一排麻将牌 */
function tiles(r, turn, pic, half) {
  const inner = innerOf(half), room = Math.floor(inner / TALL + 0.01), h = Math.max(pic.h, 0.72 * (pic.em ?? pic.h)), spans = pic.cuts ?? [[0, pic.w]], c = spans.length, broad = Math.max(h * 0.2, ...spans.map((s) => (s ? s[1] - s[0] : 0))), mark = MARKS[r.pick(['diamond', 'dot', 'plus', 'star'])], swap = turn([0, 1]);
  const most = Math.max(4, Math.min(2 * Math.max(2, room - Math.max(half > inner ? 1 : 2, Math.round(room * 0.12))), Math.floor(((AROUND / (c + 1) - 1) * h) / broad))), fits = (q) => Math.max(1, Math.floor(AROUND / (((q * broad) / h + 1) * (c + 1))));
  // 字小一两行就能多排一遍、一块不用再分两半的，就小一点
  const rows = range(3, (i) => most - i).find((q) => q >= 4 && (AROUND * TALL) / (fits(q) * (c + 1)) <= widest(inner) + 1e-6) ?? most, times = fits(rows), n = times * (c + 1), pitch = AROUND / n, need = Math.ceil((pitch * TALL) / widest(inner) - 1e-6), start = Math.round(FRONT - (c * pitch) / 2);
  const lats = half > inner ? [-half, -inner, inner, half] : [-inner, inner], px = h / rows, drop = (h - pic.h) / 2, top = Math.ceil(rows / 2);
  // 一个字分几块：中间那几条竖线要是正好压在笔画上，这个字多分一块（汉字正中常有一竖）。hit 是平均压着几成笔画
  const hit = (s, k) => range(k - 1, (i) => (s[0] + s[1]) / 2 + ((i + 1) / k - 0.5) * pitch * px).reduce((a, x) => a + bold(mean(pic, x - px, x + px, -drop, h - drop)?.[3] ?? 0), 0) / (k - 1);
  const cut = (ks) => plain(belt(lats, range(n, (i) => range(ks[i % (c + 1)], (k) => lonAt(start) + (i + k / ks[i % (c + 1)]) * pitch * TALL)).flat())), same = range(c + 1, () => need), finer = same.map((k, t) => (k > 1 && spans[t] && hit(spans[t], k + 1) < hit(spans[t], k) - 0.1 ? k + 1 : k));
  const sheet = (finer.some((k) => k > need) && cut(finer)) || cut(same);
  const draw = (pal) => {
    const [dark, mid, pale] = byLight(pal), [d, m, l] = byLight(baseOf(pal)).map(light), a = deep(pal, dark), on = l - m > m - d ? pale : a;
    return (p) => {
      const x = mod(p.col - start, AROUND), i = Math.floor((x + 0.5) / pitch), t = i % (c + 1), u = x + 0.5 - (i + 0.5) * pitch, y = top - 1 - (p.row - 60), span = spans[t], v = (p.lat / TALL);
      if (Math.abs(p.lat) > inner) return (i + (p.lat > 0)) % 2 ? pale : a;
      const blank = t === c || !span, odd = (t + swap) % 2, ground = blank ? pale : odd ? mid : a;
      if (blank) return mark(u, v, Math.min(pitch, rows) * 0.26) ? a : ground;
      const from = (span[0] + span[1]) / 2 + (u - 0.5) * px;
      return y < 0 || y >= rows || from + px <= span[0] || from >= span[1] ? ground : write(mean(pic, Math.max(span[0], from), Math.min(span[1], from + px), y * px - drop, (y + 1) * px - drop), ground, odd ? on : pale);
    };
  };
  // 一块太宽、中间另加的竖线染成那一块的底色
  const back = (pal, v) => { const [dark, mid, pale] = byLight(pal), t = Math.floor(mod((lonOf(v) - lonAt(start)) / TALL + 0.3, AROUND) / pitch) % (c + 1); return t === c || !spans[t] ? pale : (t + swap) % 2 ? mid : deep(pal, dark); };
  return { sheet, draw, back, line: (v) => { const x = (lonOf(v) - lonAt(start)) / (pitch * TALL); return Math.abs(x - Math.round(x)) < 0.02; } };
}
function strap(style, r, turn, pic, half) {
  const inner = innerOf(half), R = Math.round(half / TALL), make = PLAIN[style](r, turn), room = Math.min(R - make.margin(R), Math.floor(inner / TALL + 0.01) - (half > inner ? 0 : 1)), set = typeset(pic, room, make.gap), m = R - Math.ceil(set.rows / 2);
  const sheet = posts(half > inner ? [-half, -inner, inner, half] : [-inner, inner], inner, set);
  const draw = (pal) => { const tone = make.tones(pal, { ...set, R, m: Math.min(m, R - room) }); return (p) => tone(p, set.look(p), Math.max(0, R - 1 - (p.row < 60 ? 59 - p.row : p.row - 60)), p.row - 59.5); };
  return { sheet, draw, line: () => false, back: make.back };
}
/**
 * 涂画的带子框架怎么上色：横着的用框架的颜色；竖着的从画中间穿过去，压着哪种颜色多就染成哪种（多半是底色，整条压在一竖上的是笔画的颜色），不把字切断。
 * line(这一头, 另一头) 是真的也用框架的颜色；back(调色板, 位置) 是看不出压着什么时染的底色
 */
export const dye = ({ draw, line = () => false, back = (pal) => byLight(pal)[0] }) => {
  const flat = (v, to) => !to || Math.abs(latOf(to) - latOf(v)) < 0.1, high = (v) => Math.abs(latOf(v)) > 1;
  return (pal) => { const f = draw(pal); return (tone, v, _, to = v) => {
    if (tone === 'line' && ((flat(v, to) && high(v)) || line(v, to))) return [...pal.line.map(Math.round), 255];
    const base = back(pal, v).map(Math.round), seen = {}; // 沿着它两边各看 16 格，过半才算
    if (tone === 'line') for (let i = 0; i < 32; i++) { const c = f(cellAt(latOf(v) + ((latOf(to) - latOf(v)) * ((i >> 1) + 0.5)) / 16, lonOf(v) + (i % 2 ? 0.4 : -0.4))); if (c) { const k = c.slice(0, 3).map(Math.round); seen[k] = [(seen[k]?.[0] ?? 0) + 1, k]; } }
    return [...(Object.values(seen).find(([n]) => n > 16)?.[1] ?? base), 255];
  }; };
};
/** pic 是写成一行的字 { w, h, at, em 一个字多高, cuts 每个字从哪到哪（空格是 null） }。回 [{ name, make(骰子, 上下各几度, 第几批) => 图纸 }] */
export const ribbons = (pic) => ['字带', '色块', '跑马灯', '锯齿', '警戒线', '胶片'].map((name) => ({ name, make: (r, half, batch = 0) => {
  const turn = (list) => list[batch % list.length];
  const { sheet, draw, line, back } = name === '锯齿' ? crown(r, turn, pic, half) : name === '色块' ? tiles(r, turn, pic, half) : strap(name, r, turn, pic, half);
  if (!sheet) return null;
  return [{ ratio: 1, sheet, proto: { shell: 6 }, dyed: true, colors: dye({ draw, line, back }), cells: (pal) => { const f = draw(pal); return paint((p) => (Math.abs(p.lat) < half + TALL ? f(p) : null)); } }];
} }));
