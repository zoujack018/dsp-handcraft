// 在壳上逐格涂颜色：灯牌上的字和图、织锦、青花、脸谱、锦鲤池、星月夜、城市夜景、地球
import { at, chain, latOf, lift, lonOf, RAD, slerp, spin } from '../vec.js';
import { baseOf, byLight, chosen, light, PALETTES } from '../colors.js';
import * as M from '../motifs.js';
import { plain, range, squeeze } from '../kit.js';
import { EARTH } from '../earth.js';
import { cellAt, cells, cover, glow, local, mix, noise, paint, ramp, shade, sketch, stamp, wrap } from '../paint.js';

/** 主角朝这个经度：页面一打开就是从这边看的 */
const FRONT = 124;
const mod = (a, n) => ((a % n) + n) % n;
const gapOf = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
/** 调色板的几种颜色从暗到亮 */

/** 画布：经纬线分的大块壳，一圈 12 块、一块 30 度高；画到 75 度的两头各盖一块 */
export function globe(lat, n = 12) {
  const top = Math.min(lat, 75), s = M.bricks({ n, lats: M.flatRows(top, Math.round(top / 15)), shift: 0, wide: 1, tall: 1 });
  if (top === 75) for (const k of [75, -75]) s.ring(range(n, (i) => s.node(at(k, ((i - 0.5) * 360) / n))), { color: 0, line: 'line', euler: true });
  return plain(s, lat);
}
/** 一层画布，draw(调色板) 回 (格子) => 颜色。框架和壳自己的颜色照 rim(调色板) 上一种不抢画的，没写就跟着画走、框架压暗到 dim；along 框架取一路上的平均色，不然落在笔画上的整根都是笔画的颜色 */
export const easel = (sheet, draw, { rim, dim = 0.7, along = false, ...more } = {}) => ({ ratio: 1, sheet, proto: { shell: 6 }, cells: (p) => paint(draw(p)), colors: (p) => { const f = draw(p), one = rim && [...rim(p).map(Math.round), 255]; const at = (v) => f(cellAt(latOf(v), lonOf(v))), mean = (a, b) => [0, 1, 2].map((k) => range(7, (i) => at(slerp(a, b, i / 6))[k]).reduce((x, y) => x + y, 0) / 7); return (tone, v, _, to) => one ?? [...shade(along && to ? mean(v, to) : at(v), tone === 'line' ? dim : 1).map(Math.round), 255]; }, ...more });

/** 会发光的小伙伴，一个字符一个像素：a b c 是调色板的三种颜色，w 白，k 黑 */
const FRIENDS = [
  ['.aaa...aaa.', 'aaaaa.aaaaa', 'awwaaaaaaaa', 'awaaaaaaaaa', 'aaaaaaaaaaa', 'aaaaaaaaaaa', '.aaaaaaaaa.', '..aaaaaaa..', '...aaaaa...', '....aaa....', '.....a.....'],
  ['b.........b', 'bb.......bb', 'bab.....bab', 'bbbbbbbbbbb', 'bbbbbbbbbbb', 'bkkbbbbbkkb', 'bkwbbabbkwb', 'bbbbbbbbbbb', 'bbbkbkbkbbb', '.bbbkbkbbb.', '..bbbbbbb..'],
  ['.....a.....', '....aaa....', '...bbbbb...', '...bbkbb...', '...bkwkb...', '...bbkbb...', '...bbbbb...', '..abbbbba..', '.aabbbbbaa.', '.aa.www.aa.', '.....w.....'],
  ['.....a.....', '.....c.....', '..ccccccc..', '..ckkckkc..', '..ckwckwc..', '..ccccccc..', 'b..ccccc..b', 'bbccaaaccbb', '..ccaaacc..', '..cc...cc..', '.bbb...bbb.'],
  ['....bbb....', '...bwbbb...', '..bwbbbbb..', '..bbbbbbb..', '.aaaaaaaaa.', 'aaaaaaaaaaa', 'wawawawawaw', '.aaaaaaaaa.', '...c...c...', '..c.....c..', '.c.......c.'],
  ['.....a.....', '.....a.....', '....aaa....', '....aaa....', 'aaaawaaaaaa', '.aaaaaaaaa.', '..aaaaaaa..', '...aaaaa...', '..aaaaaaa..', '..aaa.aaa..', '.aa.....aa.'],
];
/** 几个小伙伴排成一条长图，中间空几格 */
const parade = (who, gap) => (pal) => {
  const [c, a, b] = byLight(pal), dye = { a, b, c: mix(c, a, 0.3), w: [255, 255, 255], k: [6, 6, 12] }, each = 11 + gap;
  return { w: who.length * each, h: 11, at: (x, y) => dye[FRIENDS[who[Math.floor(x / each)]][y][x % each]] ?? null };
};
/** 往左或往右歪 deg 度，前后只差一点，正面的字留在赤道上。o 是 0～2π 的骰子 */
const sway = (o, deg) => spin(at(0, FRONT + ((o % Math.PI) / Math.PI - 0.5) * 34 + (o > Math.PI ? 180 : 0)), deg);
/**
 * 灯牌：一圈暗底的屏，亮着的字和图绕着恒星转。bitmap 是图（格式见 paint.js 的 mean），或者 (调色板) => 图；网页把玩家打的字、传的图画成图交进来。
 * 高不过 15 个像素的，一个像素一格，最清楚；方方的大图（高 24 以上）贴满整个球，画不到那么高纬度的还是一圈。gap 是两张图中间空几度
 */
export function banner(bitmap, r, lat, gap = 8) {
  const of = (pal) => (typeof bitmap === 'function' ? bitmap(pal) : bitmap), { w, h } = of(PALETTES.gold), flat = (pal, dark) => of(pal).flat && chosen(pal, dark); // 玩家打的字：挑的底色原样上
  if (lat >= 60 && h >= 24 && w < h * 2.5) {
    // 最宽 130 度，正面一眼看得全；贴几张照四个角算，角比中间宽，互相不盖住
    const tall = Math.min(100, 130 / (w / h)) * r.num(0.72, 1), o = r.num(0, 6.3), sheet = globe(lat), across = (tall * w) / h, slant = Math.hypot(across, tall), corner = Math.atan2((Math.sin((slant / 2) * RAD) * across) / slant, Math.cos((slant / 2) * RAD)) / RAD, times = Math.max(1, Math.min(Math.floor(360 / (across + 10)), Math.floor(176 / corner)));
    return sheet && [easel(sheet, (pal) => { const lay = stamp(of(pal), { lon: FRONT, height: tall, times }), [dark] = byLight(pal); return (p) => lay(p, flat(pal, dark) ? dark : shade(dark, 0.18 + 0.14 * Math.abs(p.y))); }, { rim: (pal) => shade(byLight(pal)[0], 0.3), rot: sway(o, r.num(0, 14)) })];
  }
  const tall = Math.min(h <= 15 ? h * 1.5 : 22.5, (354 * h) / w), wide = (tall * w) / h, half = Math.min(15, Math.ceil(tall / 3 + 2) * 1.5), ring = plain(M.bricks({ n: 12, lats: [-half, half], shift: 0, wide: 1, tall: 1 }), lat), chase = r.pick([2, 3, 4]);
  // 绕一整圈的字：头尾之间空一截，接头在背面
  const around = (pic, lon) => { const long = pic.flat ? w + h : w; return wrap({ ...pic, w: long, at: (x, y) => (x < w ? pic.at(x, y) : null) }, { lon: pic.flat ? lon + 180 : lon, height: (360 * h) / long, bright: true }); };
  const screen = (lon) => (pal) => {
    const [dark, , pale] = byLight(pal), lay = wide > 330 ? around(of(pal), lon) : stamp(of(pal), { lon, height: tall, times: Math.floor(360 / (wide + gap)), bright: true });
    return (p) => (Math.abs(p.lat) > half - 1.5 ? (Math.floor(p.col / chase) % 2 ? glow(pale) : shade(dark, 0.3)) : lay(p, flat(pal, dark) ? dark : shade(dark, (p.col + p.row) % 2 ? 0.12 : 0.2)));
  };
  const rim = (pal) => shade(byLight(pal)[0], 0.25), tilt = sway(r.num(0, 6.3), r.num(6, 20));
  if (lat < 45) return ring && range(3, (i) => easel(ring, screen(FRONT + i * 40), { rim, ratio: 0.8 + i * 0.1, rot: chain(tilt, spin([Math.cos(i * 120 * RAD), 0, Math.sin(i * 120 * RAD)], 58)) }));
  const n = r.pick([10, 12, 14]), way = r.odds(0.5), ball = squeeze(lat, (cap) => { const top = M.topFor(n, cap); return M.lattice({ n, lats: M.evenRows(top, M.rowsFor(n, top, 1.2)), crown: 1, fill: (k, i) => (way ? k % 3 : (i + (k >> 1)) % 2) }); });
  return ring && ball && [{ ratio: r.num(0.74, 0.8), sheet: ball, from: r.int(0, 2) }, easel(ring, screen(FRONT), { rim, rot: tilt })];
}

export default [
  { id: 'skyline', name: '不夜城', lat: 30, make(r, lat) {
    const n = noise(r), sheet = globe(lat), base = -6, big = r.num(7, 10), moon = local(Math.min(r.num(26, 34), lat - big), FRONT + r.num(-26, 26));
    // 一圈 240 列，远近两排楼：每栋宽几格、多高、顶上什么样
    const street = (lo, hi, wide) => { const out = []; while (out.length < 240) { const w = Math.min(r.int(...wide), 240 - out.length), tall = r.int(lo, hi) * (r.odds(0.12) ? 1.5 : 1), roof = r.pick(['flat', 'flat', 'step', 'mast', 'slope']); for (let i = 0; i < w; i++) { const e = Math.min(i, w - 1 - i); out.push({ i, w, tall: Math.round(tall + (roof === 'step' ? Math.min(e, 2) * 2 : roof === 'mast' && i === w >> 1 ? 4 : roof === 'slope' ? i * 0.6 : 0)), roof: Math.round(tall), key: r.next(), warm: r.odds(0.7), gap: w > 5 ? 2 : 3 }); } } return out; };
    const far = street(9, 16, [4, 9]), near = street(3, 11, [4, 10]), lamp = (c, y, col) => { const v = Math.sin(col * 127.1 + y * 311.7 + c.key) * 43758.5; return v - Math.floor(v); };
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), sky = [mix(mid, pale, 0.5), mid, mix(dark, mid, 0.4), shade(dark, 0.6), shade(dark, 0.32), shade(dark, 0.2), shade(dark, 0.14)], warm = [255, 206, 120];
      const above = (p, lat, col) => {
        const y = Math.floor((lat - base) / 1.5), a = near[col], b = far[col];
        if (y < a.tall) return y < a.roof - 1 && a.i > 0 && a.i < a.w - 1 && y % 2 === 1 && lamp(a, y, col) < 0.5 ? glow(a.warm ? warm : pale) : shade(dark, 0.09);
        if (y < b.tall) return y < b.roof - 1 && y % 2 === 0 && b.i % 2 === 1 && lamp(b, y, col) < 0.38 ? mix(mid, warm, 0.6) : mix(shade(dark, 0.3), sky[1], 0.12);
        const [u, v] = moon(p), d = Math.hypot(u, v);
        if (d < big) return glow(mix([255, 246, 220], pale, 0.4 + 0.5 * n(p.x * 6, p.y * 6, p.z * 6, 2)));
        const c = ramp(sky, (lat - base) / 80);
        return d < big * 3 ? mix(c, pale, 0.4 * (1 - d / big / 3) ** 2) : lat > 14 && n(p.x * 40, p.y * 40, p.z * 40) > 0.62 ? glow([255, 255, 240]) : c;
      };
      return (p) => {
        const wave = (y) => Math.round(2.2 * n(y * 0.9, p.lon / 14, 4));
        if (p.lat > base) return above(p, p.lat, Math.floor(p.lon / 1.5) % 240);
        const deep = base - p.lat, y = Math.floor(deep / 1.5), col = (Math.floor(p.lon / 1.5) + wave(y) + 240) % 240, up = at(base + deep, col * 1.5), c = above({ x: up[0], y: up[1], z: up[2] }, base + deep, col);
        return mix(shade(c, y % 2 ? 0.42 : 0.62), shade(dark, 0.18), deep / 60);
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.22) })];
  } },
  { id: 'banner', name: '灯牌', lat: 15, make(r, lat) {
    const all = range(FRIENDS.length), who = range(r.int(3, 5), () => all.splice(r.int(0, all.length - 1), 1)[0]);
    return banner(parade(who, r.pick([3, 5, 7])), r, lat, 0);
  } },
  { id: 'giant', name: '气态巨星', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), tilt = chain(spin(at(0, FRONT + 90), -11), spin(at(0, FRONT), r.pick([-1, 1]) * r.num(8, 24))), waves = range(5, () => [r.num(3, 20), r.num(0, 6.3), r.num(0.3, 1)]), spot = local(r.num(12, 22), FRONT + r.num(-20, 14)), big = r.num(14, 18), rings = r.int(3, 5);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), bands = [shade(dark, 0.5), dark, mix(dark, mid, 0.5), mid, mix(mid, pale, 0.6), pale, mix(pale, mid, 0.3), mid], [deep] = byLight(baseOf(pal)), hot = light(deep) > 90 || deep[0] < 150 ? [214, 66, 40] : [255, 236, 210];
      return (p) => {
        const [x, y] = spot(p), d = Math.hypot(x / big, y / (big * 0.58)), o = Math.atan2(y / 0.58, x), near = Math.max(0, 1 - d / 1.9);
        const curl = 0.055 * n(p.x * 4, p.y * 14, p.z * 4, 2) + 0.03 * n(p.x * 9, p.y * 26, p.z * 9, 2), l = p.y + curl * (1 - p.y * p.y) + near * 0.13 * Math.sign(y);
        const c = ramp(bands, 0.5 + 0.21 * waves.reduce((sum, [f, a, k]) => sum + k * Math.sin(f * l * 1.6 + a), 0));
        const eye = ramp([mix(hot, pale, 0.55), hot, mix(hot, dark, 0.3), mix(hot, pale, 0.35)], d + 0.16 * Math.sin(2 * o + d * 11));
        return mix(mix(c, mix(pale, [255, 255, 255], 0.5), cover((d - 1.2) * big * 0.6) * 0.8), eye, cover((d - 1) * big * 0.7));
      };
    };
    const ring = range(rings, () => plain(M.belt({ style: 'solid', n: 36, half: r.num(2.1, 2.7), rows: 1 }), lat)), dust = range(rings, () => [r.int(0, 2), r.num(0.55, 1)]);
    return sheet && ring.every(Boolean) && [easel(sheet, draw, { ratio: 0.6, rot: tilt }), ...ring.map((s, i) => ({ ratio: 1 - (rings - 1 - i) * 0.07, sheet: s, rot: tilt, colors: (p) => (tone) => [...shade(p.tones[dust[i][0]], tone === 'line' ? 0.5 : dust[i][1]).map(Math.round), 255] }))];
  } },
  { id: 'eye', name: '天眼', lat: 60, make(r, lat) {
    const n = noise(r), top = Math.min(lat, 75), s = M.bricks({ n: 12, lats: M.flatRows(top, Math.round(top / 15)), shift: 0, wide: 1, tall: 1 });
    if (top === 75) s.ring(range(12, (i) => s.node(at(-75, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true });
    const sheet = plain(s, lat), hole = 90 - top, iris = hole + r.num(27, 33), black = hole + r.num(1.5, 6), night = r.odds(0.45), grain = r.pick([6, 8, 11]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), white = night ? shade(dark, 0.14) : [242, 238, 232], vein = night ? glow(mid) : [200, 52, 48];
      return (p) => {
        const d = 90 - p.lat, a = p.lon * RAD, t = (d - black) / (iris - black), fibre = n(Math.cos(a) * grain, d / 24, Math.sin(a) * grain, 2), ray = n(Math.cos(a) * 17, d / 30 + 7, Math.sin(a) * 17);
        if (t < 0) return [4, 4, 8];
        if (t < 1) { const c = ramp([mix(pale, [255, 255, 255], 0.3), pale, mid, mix(mid, dark, 0.6), dark, shade(dark, 0.4), shade(dark, 0.15)], t + 0.26 * fibre); return ray > 0.18 + t * 0.7 || t < 0.12 ? glow(mix(c, pale, 0.65)) : c; }
        const far = (d - iris) / 90, e = 0.03, web = (k) => n(p.x * 2.6 + k, p.y * 2.6, p.z * 2.6, 2), v = web(0), slope = Math.max(0.25, Math.hypot(v - web(e), v - n(p.x * 2.6, p.y * 2.6 + e, p.z * 2.6, 2), v - n(p.x * 2.6, p.y * 2.6, p.z * 2.6 + e, 2)) / e), base = mix(white, night ? shade(dark, 0.4) : [222, 160, 150], far * 0.9);
        const k = cover((Math.abs(v) / slope / 2.6 / RAD) - 0.25 - far * 0.6) * Math.min(1, far * 7);
        return d < iris + 3 ? mix(shade(dark, 0.15), white, (d - iris) / 3) : k > 0.5 && night ? vein : mix(base, vein, k * 0.85);
      };
    };
    return sheet && [easel(sheet, draw, { rot: lift(at(r.num(-5, 5), FRONT + r.num(-10, 10))) })];
  } },
  { id: 'sea', name: '海日', lat: 45, make(r, lat) {
    const n = noise(r), sheet = globe(lat), horizon = r.num(-10, -2), sun = local(horizon + r.num(12, 20), FRONT + r.num(-14, 14)), moon = local(r.num(24, 34), FRONT + 180 + r.num(-20, 20), 11), big = r.num(16, 21), size = r.pick([14, 16, 18]), rho = 540 / size / 2.1, tier = rho * 0.46;
    // 云：几条圆头的长条叠成一朵，越往下越长，底下压一道影子
    const clouds = range(10, (i) => { const lt = r.num(20, 62), lon = i * 36 + r.num(-10, 10), k = r.int(2, 4), half = r.num(9, 17); return range(k, (j) => ({ lon: lon + (r.num(-5, 5) * (k - j)) / Math.cos(lt * RAD), lat: lt - j * 3, half: (half * (j + 1.2)) / (k + 0.4), last: j === k - 1 })); }).flat();
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), sky = [mix(mid, pale, 0.85), mix(mid, pale, 0.45), mid, mix(mid, dark, 0.6), dark, shade(dark, 0.55)], foam = mix(pale, [255, 255, 255], 0.5), far = (c) => Math.hypot(...[0, 1, 2].map((i) => c[i] - sky[0][i])), disc = [[226, 34, 34], [255, 236, 190]].sort((a, b) => far(b) - far(a))[0];
      return (p) => {
        const c = Math.cos(p.lat * RAD);
        for (let j = Math.max(0, Math.ceil((p.lat - rho + 90) / tier)); j * tier - 90 <= Math.min(p.lat, horizon + 3 - rho * 0.7); j++) {
          const l = j * tier - 90, w = 360 / Math.max(5, Math.round(size * Math.cos(l * RAD))), u = mod(p.lon + (j % 2 ? w / 2 : 0), w) - w / 2, d = rho - Math.hypot(u * c, p.lat - l);
          if (d < 0 || l > horizon - rho * 0.7 + 4 * n(Math.cos((p.lon - u) * RAD) * 2, 2, Math.sin((p.lon - u) * RAD) * 2)) continue;
          const k = d < 1.6 ? 0 : 1 + Math.floor((d - 1.6) / 2.6), deep = (l + 90) / (horizon + 90);
          return k === 0 ? foam : k % 2 ? mix(shade(dark, 0.4), dark, deep) : mix(shade(dark, 0.7), mix(mid, pale, 0.25), deep);
        }
        const [x, y] = sun(p), d = Math.hypot(x, y);
        let cloud = 0;
        for (const q of clouds) { const e = Math.hypot(Math.max(0, Math.abs(gapOf(p.lon, q.lon)) * c - q.half), p.lat - q.lat); if (e < 2.2) cloud = Math.max(cloud, q.last && p.lat < q.lat - 0.2 ? 1 : 2); }
        if (cloud) return cloud === 2 ? foam : mix(foam, mid, 0.45);
        if (moon(p)) return glow([255, 246, 222]);
        if (d < big) return glow(mix(disc, [255, 150, 60], 0.4 * (0.5 + y / big / 2)));
        return mix(ramp(sky, (p.lat - horizon) / 88), [255, 244, 220], 0.5 * Math.max(0, 1 - d / big / 2.2) ** 1.5);
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => mix(byLight(pal)[0], byLight(pal)[1], 0.6), proto: { shell: 3 } })];
  } },
  { id: 'earth', name: '地球', lat: 75, hues: [{ line: [30, 70, 140], tones: [[14, 52, 134], [88, 156, 62], [226, 190, 118]] }], make(r, lat) {
    // 打开时哪一面朝着人：亚洲、欧洲和非洲、美洲。只转 22.5 度的整数倍，每一行的格子才和地图对得齐。北极朝正上方，单抄这一层贴进去也不歪
    const n = noise(r), sheet = globe(lat), turned = r.pick([-22.5, -112.5, -202.5]);
    const draw = (pal) => {
      // 海是最深的那个颜色，草木是中间那个，沙漠、高原、冰雪是最浅的那个。玩家挑过哪个，哪一片就换；没挑的照真地球；点了一套配色的照配色
      const [dark, mid, pale] = byLight(pal), WHITE = [255, 255, 255], at = (c, mine, truth, tint) => (chosen(pal, c) ? mine : pal.real ? truth : tint);
      const [deep, shelf] = at(dark, [dark, mix(dark, WHITE, 0.25)], [[14, 52, 134], [48, 136, 204]], [shade(dark, 0.52), mix(shade(dark, 0.72), mid, 0.22)]);
      const [grass, jungle, savanna, taiga] = at(mid, [mid, shade(mid, 0.72), mix(mid, WHITE, 0.22), shade(mid, 0.84)], [[88, 156, 62], [24, 108, 48], [160, 172, 78], [44, 104, 66]], [mid, shade(mid, 0.88), mix(mid, pale, 0.3), shade(mid, 0.94)]);
      const [sand, high, tundra, ice] = at(pale, [pale, shade(pale, 0.78), mix(pale, grass, 0.45), mix(pale, WHITE, 0.7)], [[226, 190, 118], [150, 118, 80], [140, 146, 116], [246, 250, 255]], [pale, mix(pale, mid, 0.4), mix(pale, mid, 0.6), mix(pale, WHITE, 0.6)]);
      const land = [null, grass, jungle, savanna, sand, high, taiga, tundra, ice], kind = (row, of, lon) => EARTH[row][Math.floor((mod(lon + turned + 180, 360) * of) / 360)];
      return (p) => {
        const k = kind(p.row, p.of, p.lon), step = 360 / p.of, soft = (c) => (chosen(pal, c) ? c : shade(c, 1 + 0.12 * n(p.x * 6, p.y * 6, p.z * 6, 2)));
        if (k) return soft(land[k]);
        // 挨着陆地的一格是浅海，海岸线才清楚
        const up = [p.row - 1, p.row + 1].filter((q) => q >= 0 && q < EARTH.length), near = kind(p.row, p.of, p.lon - step) || kind(p.row, p.of, p.lon + step) || up.some((q) => kind(q, EARTH[q].length, p.lon));
        return near ? shelf : soft(deep);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'gogh', name: '星月夜', lat: 45, hues: [{ line: [92, 130, 190], tones: [[28, 62, 146], [96, 152, 196], [222, 222, 168]] }, { line: [70, 110, 170], tones: [[18, 44, 112], [44, 110, 150], [240, 206, 112]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), tree = FRONT - r.num(36, 48);
    const stars = range(8, (i) => ({ lon: FRONT + 62 + i * 34 + r.num(-8, 8), lat: r.num(18, 54), big: r.num(6, 9), way: r.pick([1, -1]) })), swirl = [{ lon: FRONT - 16, lat: r.num(12, 20), big: 21, way: 1 }, { lon: FRONT + 14, lat: r.num(0, 8), big: 15, way: -1 }, ...range(5, (i) => ({ lon: FRONT + 72 + i * 46 + r.num(-6, 6), lat: r.num(-2, 14), big: r.num(13, 20), way: i % 2 ? 1 : -1 }))], moon = { lon: FRONT + r.num(28, 40), lat: r.num(32, 40), big: 14, way: 1 };
    const eddies = [moon, ...stars, ...swirl].map((e) => ({ ...e, at: local(e.lat, e.lon, e.big * 2.6) })), hill = (lon) => -24 + 8 * n(Math.cos(lon * RAD) * 1.5, 3, Math.sin(lon * RAD) * 1.5, 2);
    // 风大体往东吹，绕着星星和旋涡打转；一笔就是顺着风抹开的一段杂色
    const wind = cells().map((p) => {
      let x = 0.6, y = 0.15 * Math.sin(6 * p.lon * RAD);
      for (const e of eddies) { const q = e.at(p); if (!q) continue; const d = Math.hypot(...q), k = (2.6 * Math.exp(-0.5 * (d / e.big) ** 2) * e.way) / (d || 1); x -= q[1] * k; y += q[0] * k; }
      const l = Math.hypot(x, y) || 1;
      return [y / l, x / l / Math.max(0.06, Math.cos(p.lat * RAD))];
    });
    const dab = cells().map((p) => n(p.x * 15, p.y * 15, p.z * 15)), brush = cells().map((p) => { let sum = 0; for (const way of [1.7, -1.7]) { let { lat: a, lon: o } = p; for (let i = 0, at = p.i; i < 8; i++) { sum += dab[at]; a += wind[at][0] * way; o += wind[at][1] * way; at = cellAt(a, o).i; } } return sum / 6.4; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), gold = [255, 212, 84], sky = [shade(dark, 0.22), shade(dark, 0.6), dark, mix(dark, mid, 0.75), mix(mid, pale, 0.75)];
      return (p) => {
        const s = brush[p.i], x = gapOf(p.lon, tree) * Math.cos(p.lat * RAD), t = (p.lat + 62) / 104;
        // 柏树：一团往上窜的黑火
        if (t > 0 && t < 1 && Math.abs(x - 2.5 * Math.sin(p.lat / 7)) < 14 * Math.sin(Math.PI * t ** 0.55) * (1 - t * 0.6) + s) return ramp([[4, 10, 12], [16, 34, 26], [64, 78, 36]], 0.3 + s);
        const ground = hill(p.lon), town = Math.sin(Math.floor(p.lon / 4.5) * 91.7 + Math.floor(p.lat / 4.5) * 37.3) * 999 % 1;
        if (p.lat < ground) return p.lat > ground - 13 && town > 0.72 && mod(p.lon, 4.5) < 3 && mod(p.lat, 4.5) < 3 ? glow([255, 196, 84]) : ramp([shade(dark, 0.12), shade(dark, 0.35), mix(shade(dark, 0.7), [50, 104, 88], 0.6), [150, 170, 100]], 0.4 + s * 0.55 + (p.lat - ground) / 110);
        let c = ramp(sky, 0.47 + s * 0.8);
        for (const e of eddies.slice(0, 9)) {
          const q = e.at(p); if (!q) continue;
          const d = Math.hypot(...q) / e.big;
          if (e.big === 14 ? d < 0.6 && Math.hypot(q[0] - 4, q[1] - 1.5) / e.big > 0.46 : d < 0.34) return glow(e.big === 14 ? [255, 186, 50] : [255, 240, 184]);
          if (d < 1.7) c = mix(c, mix(gold, pale, d / 1.7), (1.7 - d) * 0.95 * (0.62 + 0.38 * Math.cos(d * 12)) + s * 0.35);
        }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.4) })];
  } },
  { id: 'contour', name: '等高线', lat: 45, make(r, lat) {
    const n = noise(r), sheet = globe(lat), size = r.num(1, 1.4), steps = r.pick([12, 14, 16]), high = (v) => (0.5 + 0.6 * n(v[0] * size, v[1] * size, v[2] * size, 2)) * steps, hop = 1.5;
    // 每格的高度和四邻的：线只画在真的跨过这一级的地方，平顶上不糊成一片
    const lines = cells().map((p) => {
      const h = high([p.x, p.y, p.z]), side = hop / Math.max(0.05, Math.cos(p.lat * RAD)), near = [at(p.lat + hop, p.lon), at(p.lat - hop, p.lon), at(p.lat, p.lon + side), at(p.lat, p.lon - side)].map(high), k = Math.round(h);
      return { h, main: k % 4 === 0, d: Math.max(h, ...near) >= k && Math.min(h, ...near) <= k ? Math.abs(h - k) / (Math.hypot(near[0] - near[1], near[2] - near[3]) / 2 / hop || 1) : 9 };
    });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), land = [shade(dark, 0.1), shade(dark, 0.3), shade(dark, 0.65), shade(mix(dark, mid, 0.6), 0.8)];
      return ({ i }) => { const { h, main, d } = lines[i], line = cover(d - (main ? 0.8 : 0.3)); return main && line > 0.5 ? glow(mix(pale, [255, 255, 255], 0.2)) : mix(ramp(land, Math.floor(h) / steps), mix(mid, pale, 0.6), line * 0.75); };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.3) })];
  } },
  { id: 'koi', name: '锦鲤', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), way = r.pick([0, Math.PI]), dots = M.meshes.sunflower(r.int(15, 18)), near = (dots.length - 1) >> 1, off = FRONT + r.num(-14, 14) - lonOf(dots[near]), spots = dots.map((v) => local(latOf(v) + r.num(-3, 3), lonOf(v) + off + r.num(-3, 3), 36)); // 赤道上的那个位置是鱼，转到正面来
    const fish = spots.filter((_, i) => i % 3).map((to, i) => ({ at: to, turn: way + r.num(-0.9, 0.9), long: r.num(29, 36), bend: r.pick([-1, 1]) * r.num(0.3, 0.9), kind: i ? r.pick(['red', 'red', 'gold', 'ink', 'calico']) : 'red', key: i * 7.7 })), pads = spots.filter((_, i) => i % 3 === 0).flatMap((to) => range(r.int(1, 3), (j) => ({ at: to, x: j ? r.num(-13, 13) : 0, y: j ? r.pick([-1, 1]) * r.num(9, 13) : 0, big: r.num(6.5, 10), cut: r.num(0, 360), bloom: !j && r.odds(0.6) })));
    // 一条鱼：沿着身子 t 从头 0 到尾巴尖 1.35，v 是离中线多远
    const body = (f, q, x = q[0], y = q[1]) => {
      const t = 0.62 - (x * Math.cos(f.turn) + y * Math.sin(f.turn)) / f.long, v = Math.abs((y * Math.cos(f.turn) - x * Math.sin(f.turn)) / f.long + f.bend * 0.45 * (t - 0.4) ** 2);
      if (t < 0 || t > 1.35) return null;
      if (t < 0.98 && v < 0.02 + 0.16 * Math.sin(Math.PI * Math.min(1, (t + 0.03) / 1.02) ** 0.7)) return { t, v };
      return (t > 0.9 && v < 0.03 + (t - 0.9) * 0.48 && v > (t - 1.14) * 0.6) || Math.hypot((t - 0.36 - (v - 0.15) * 0.9) / 0.075, (v - 0.23) / 0.12) < 1 ? { fin: true } : null;
    };
    const draw = (pal) => {
      const [dark, mid] = byLight(pal), red = [255, 84, 36], white = [255, 250, 242], ink = [18, 18, 26];
      const water = (p) => mix(ramp([shade(dark, 0.2), shade(dark, 0.45), shade(mix(dark, mid, 0.4), 0.66)], 0.45 + 0.6 * n(p.x * 1.4, p.y * 1.4 + 4, p.z * 1.4, 2)), mid, 0.22 * cover(Math.abs(n(p.x * 3, p.y * 3, p.z * 3, 1)) - 0.03, 0.09));
      return (p) => {
        for (const f of pads) {
          const q = f.at(p); if (!q) continue;
          const x = q[0] - f.x, y = q[1] - f.y, d = Math.hypot(x, y), o = Math.atan2(y, x);
          if (f.bloom && d < 5.2 + 1.3 * Math.cos(o * 8)) return d < 1.6 ? glow([255, 214, 90]) : mix([255, 120, 166], white, d / 6);
          if (d < f.big && Math.abs(gapOf(o / RAD, f.cut)) > 15) return d > f.big - 1.3 ? [128, 190, 100] : Math.abs(Math.sin(o * 4.5)) < 0.18 ? [84, 152, 80] : [42, 108, 62];
        }
        let under = 1;
        for (const f of fish) {
          const q = f.at(p); if (!q) continue;
          const b = body(f, q); if (!b) { if (body(f, q, q[0] - 2.4, q[1] + 3)) under = 0.4; continue; }
          if (b.fin) return mix(f.kind === 'gold' ? [255, 196, 80] : f.kind === 'ink' ? [120, 120, 134] : white, water(p), 0.3);
          if (Math.abs(b.t - 0.12) < 0.035 && b.v > 0.06) return ink;
          const spot = n(b.t * 3.4 + f.key, 0, f.key) + 0.2 * n(p.x * 12, p.y * 12, p.z * 12);
          if (f.kind === 'gold') return glow(mix([255, 226, 120], [255, 160, 30], b.v * 6));
          if (f.kind === 'ink') return b.v < 0.03 ? [96, 96, 112] : ink;
          return f.kind === 'calico' && spot < -0.12 ? ink : spot > -0.02 ? glow(red) : white;
        }
        return shade(water(p), under);
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.3) })];
  } },
  { id: 'porcelain', name: '官窑', lat: 60, make(r, lat) {
    const sheet = globe(lat), k = r.pick([6, 8, 10]), many = r.pick([8, 10, 12]), swap = r.odds(0.4), wide = 360 / k, half = wide / 2, stretch = half / 22.5;
    const both = (list) => list.flatMap((s) => [s, { ...s, p: s.p.map(([x, y]) => [-x, y]) }]);
    // 缠枝莲：藤从左边中间拱到右边中间，拱下面一朵莲，空的地方添叶子；下一朵上下翻过来
    const lotus = sketch([
      { p: [[-half - 1, 2], [-half, 0], [-half + 3, -0 + 8], [-half * 0.5, 16.5], [0, 18.6], [half * 0.5, 16.5], [half - 3, 8], [half, 0], [half + 1, -2]], wide: 2.1, tone: 0 },
      ...both([
        { p: [[half * 0.62, 15], [half * 0.72, 19.5], [half * 0.98, 20], [half * 0.85, 15.5]], tone: 0 },
        { p: [[half - 4, 10], [half + 1, 12.5], [half + 2, 8.5], [half - 2, 6]], tone: 1 },
        { p: [[half - 5, 9], [half - 10 * stretch, 9.5], [half - 10 * stretch, 4], [half - 6.4, 4.6]], wide: 1.4, tone: 0 },
        { p: [[half - 2, -4], [half - 7, -8], [half - 7, -14.5], [half - 12 * stretch, -17], [half - 11 * stretch, -12.6]], wide: 1.5, tone: 0 },
        { p: [[half - 6, -15], [half - 4.5, -19.5], [half - 10 * stretch, -20], [half - 11 * stretch, -17]], tone: 1 },
        { p: [[3.4, -5.4], [8, -5], [11.5, -9.5], [6.5, -11], [2.6, -9]], tone: 0 },
        { p: [[4.4, -4.6], [9, -1.2], [14.6, -2.4], [10.4, -6], [6, -7]], tone: 1 },
        { p: [[4, -3], [7.5, 3.5], [13, 5.4], [11.6, 0], [7, -3.6]], tone: 0 },
        { p: [[2.6, -1.4], [4.4, 7], [8.6, 11], [8.6, 4.6], [5.4, -1]], tone: 1 },
      ]),
      { p: [[0, 14.4], [3.6, 8], [3.4, 1.6], [0, -1.4], [-3.4, 1.6], [-3.6, 8]], tone: 0 },
      { p: [[0, -0.6], [3.4, -3.4], [2.6, -7.6], [0, -9], [-2.6, -7.6], [-3.4, -3.4]], tone: 2 }, { p: [[0, -2], [2, -4], [1.4, -6.6], [0, -7.4], [-1.4, -6.6], [-2, -4]], tone: 0 },
    ]);
    // 肩上一圈如意云头往下垂，底下一圈莲瓣往上立
    const cloud = [[0, -2], [3.4, 1.4], [8, 0.6], [12, 3.4], [12.6, 8], [9.4, 11], [10, 14], [14, 15.6], [15.6, 20], [15.8, 34], [-15.8, 34], [-15.6, 20], [-14, 15.6], [-10, 14], [-9.4, 11], [-12.6, 8], [-12, 3.4], [-8, 0.6], [-3.4, 1.4]], shrink = (p, t) => p.map(([x, y]) => [x * t, 34 - (34 - y) * (0.5 + t / 2)]);
    const collar = sketch([{ p: cloud, tone: 0 }, { p: shrink(cloud, 0.82), tone: 2 }, { p: shrink(cloud, 0.68), tone: 1 }, { p: [[0, 6], [2.8, 9], [6.4, 9.6], [4, 13], [4.6, 17], [0, 15.4], [-4.6, 17], [-4, 13], [-6.4, 9.6], [-2.8, 9]], tone: 2 }, { p: [[0, 10], [1.5, 12], [0, 14], [-1.5, 12]], tone: 0 }]);
    const leaf = [[0, 27], [6, 24.5], [11.4, 18], [13.4, 8], [13.6, -3], [-13.6, -3], [-13.4, 8], [-11.4, 18], [-6, 24.5]], small = (t, up) => leaf.map(([x, y]) => [x * t, up + y * t]);
    const panel = sketch([{ p: leaf, tone: 0 }, { p: small(0.84, 0), tone: 2 }, { p: small(0.68, 0), tone: 1 }, { p: [[0, 15], [4, 10], [3, 5], [0, 7], [-3, 5], [-4, 10]], tone: 2 }, { p: [[-5, 1.4], [0, 3], [5, 1.4]], wide: 1.4, tone: 2 }]);
    const fret = ['######.#', '#....#.#', '#.##.#.#', '#.#..#.#', '#.####.#'];
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), blue = shade(dark, 0.78), wash = mix(dark, mid, 0.35), white = mix(pale, [255, 255, 255], 0.55), ink = swap ? [white, mix(mid, pale, 0.5), blue] : [blue, wash, white], ground = ink[2];
      return (p) => {
        const y = Math.floor(Math.abs(p.lat) / 1.5), l = Math.abs(p.lat), c = Math.cos(p.lat * RAD);
        if (y < 14) { const o = Math.floor(p.lon / wide); return lotus(p.lon - (o + 0.5) * wide, p.lat * (o % 2 ? -1 : 1), ground, ink); }
        if (y < 15 || y === 20) return ink[0];
        if (y < 20) return ink[fret[y - 15][p.col % 8] === '#' ? 0 : 2];
        const w = 360 / many;
        if (l < 63) return (p.lat > 0 ? collar : panel)(((mod(p.lon, w) - w / 2) * 32) / w * (0.86 + 0.14 * c), l - 33.5, p.lat > 0 ? ground : ink[1], ink);
        return l < 64.5 || (l > 81 && l < 84) ? ink[0] : l < 66 ? ground : l > 84 ? ink[1] : mix(ink[0], ground, cover(l - 74 - 6 * Math.cos(many * p.lon * RAD)));
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => (swap ? shade(byLight(pal)[0], 0.6) : mix(byLight(pal)[1], byLight(pal)[2], 0.6)) })];
  } },
];
