import { THEMES } from './themes.js';

/** 素的配色：多半是一个颜色的深中浅三档。页面上排在有主题的后面 */
const PLAIN = {
  porcelain: { name: '青花', line: [190, 215, 255], tones: [[28, 78, 190], [225, 238, 255], [84, 140, 235]] },
  gold: { name: '鎏金', line: [255, 226, 150], tones: [[204, 146, 40], [252, 232, 176], [78, 46, 26]] },
  lotus: { name: '粉荷', line: [250, 206, 90], tones: [[242, 120, 164], [255, 226, 228], [44, 96, 54]] },
  jade: { name: '翡翠', line: [190, 255, 220], tones: [[30, 170, 110], [210, 255, 225], [20, 110, 120]] },
  lava: { name: '熔岩', line: [255, 190, 120], tones: [[255, 70, 20], [255, 190, 50], [130, 20, 30]] },
  ice: { name: '冰川', line: [230, 250, 255], tones: [[120, 210, 255], [240, 252, 255], [50, 110, 220]] },
  neon: { name: '霓虹', line: [120, 255, 240], tones: [[255, 40, 170], [60, 226, 255], [60, 20, 140]] },
  ink: { name: '水墨', line: [235, 235, 235], tones: [[40, 44, 52], [240, 240, 240], [130, 136, 148]] },
  aurora: { name: '极光', line: [200, 255, 230], tones: [[44, 214, 140], [150, 76, 206], [24, 32, 88]] },
  lilac: { name: '丁香', line: [226, 210, 255], tones: [[176, 132, 255], [238, 226, 255], [92, 64, 190]] },
  deep: { name: '深海', line: [150, 220, 255], tones: [[18, 92, 160], [120, 226, 240], [10, 40, 92]] },
  candy: { name: '糖果', line: [255, 246, 214], tones: [[255, 96, 150], [255, 226, 130], [52, 96, 190]] },
  cyber: { name: '印刷三色', line: [180, 255, 255], tones: [[0, 240, 255], [255, 230, 0], [255, 0, 110]] },
  berry: { name: '莓果', line: [255, 190, 220], tones: [[190, 30, 90], [255, 190, 214], [90, 20, 90]] },
  citrus: { name: '柑橘', line: [255, 214, 70], tones: [[255, 126, 12], [255, 234, 110], [48, 92, 24]] },
  rose: { name: '玫瑰金', line: [255, 214, 196], tones: [[206, 120, 114], [250, 224, 214], [80, 42, 70]] },
  galaxy: { name: '银河', line: [150, 190, 250], tones: [[58, 44, 140], [255, 228, 176], [178, 116, 204]] },
  turquoise: { name: '松石', line: [200, 250, 245], tones: [[48, 196, 190], [250, 240, 216], [198, 76, 32]] },
  flag: { name: '红白蓝', line: [235, 240, 255], tones: [[230, 50, 60], [245, 245, 245], [40, 80, 200]] },
  lime: { name: '青柠', line: [236, 255, 190], tones: [[160, 220, 40], [242, 250, 206], [18, 92, 72]] },
  coral: { name: '珊瑚海', line: [255, 230, 220], tones: [[255, 116, 108], [120, 224, 220], [20, 104, 140]] },
  edogrey: { name: '江户灰', line: [218, 132, 140], tones: [[124, 138, 108], [238, 212, 222], [82, 54, 90]] },
  taro: { name: '芋泥', line: [239, 213, 152], tones: [[150, 112, 176], [244, 222, 232], [86, 46, 108]] },
  nocturne: { name: '夜曲', line: [229, 176, 84], tones: [[73, 111, 115], [172, 198, 180], [34, 44, 59]] },
  quietgrey: { name: '高级灰', line: [236, 210, 170], tones: [[228, 222, 214], [178, 120, 114], [80, 102, 126]] },
  mocha: { name: '摩卡', line: [149, 180, 212], tones: [[164, 120, 100], [238, 226, 200], [87, 50, 34]] },
};
/** 调色板：tones 是壳的几种颜色，line 是节点和框架的颜色。名字给玩家看，plain 是素的 */
export const PALETTES = { ...THEMES, ...Object.fromEntries(Object.entries(PLAIN).map(([k, p]) => [k, { ...p, plain: true }])) };
/** 和别的差不多、并进去了的旧配色（用户 2026/12/31）：旧收藏里还记着，照留着的那套画 */
export const MERGED = { toadstool: 'christmas', peach: 'rose', desert: 'gold', dartfrog: 'hazard', maple: 'lava', neon_rain: 'sanxingdui', solarpunk: 'matrix', night: 'starry', cinnabar: 'constructivism', jupiter: 'dunhuang', peacock: 'qinglv', moss: 'jade', mint: 'jade', uvrock: 'halloween', scream: 'blackhole', dusk: 'sunset_grid' };
/** 多亮 */
export const light = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
/**
 * 玩家在一套配色 p 上换掉几种颜色：tones 三个、line 框架，没换的写 null。base 是原来那套。
 * 换了颜色，图案的摆法不能变：谁深谁浅、要不要绕开太暗的颜色，一律照 base 判断；玩家挑的颜色原样上，不调柔
 */
export const custom = (p, tones, line = null) => ({ ...p, base: p, line: line ?? p.line, edge: line, picked: tones.some(Boolean) ? tones.filter(Boolean) : undefined, tones: p.tones.map((t, i) => tones[i] ?? t) });
/** 有原作颜色（hues）的图案换进别的球：玩家点名要了壳的颜色（told）才跟着球走，只挑了框架的只换框架 */
export const worn = (hues, tint, told) => (told || !hues ? tint : tint.edge ? custom(hues, [null, null, null], tint.edge) : hues);
/** 判断深浅用的那套 */
export const baseOf = (p) => p.base ?? p;
/** 这个颜色是玩家挑的 */
export const chosen = (p, c) => !!p.picked?.includes(c);
/** 这个颜色该画原作的还是照配色：画着原作的颜色、玩家又没挑过这一个 */
export const truly = (p, c) => !!p.real && !chosen(p, c);
/** 从暗到亮 */
export const byLight = (p) => { const { tones } = baseOf(p); return tones.map((_, i) => i).sort((i, j) => light(tones[i]) - light(tones[j])).map((i) => p.tones[i]); };
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
export const rainbow = (t, s = 0.85) => [5, 3, 1].map((n) => { const k = (n + ((t % 1) + 1) * 6) % 6; return Math.round(255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))); });
/** 有壳的层，框架太亮会把花纹盖住：颜色往壳上靠一点，再暗一点。只有框架的照样亮 */
const softened = ({ line, tones }) => mix(line, mix(tones[0], tones[2], 1 / 3), 0.4).map((v) => Math.round(v * 0.75));
export const quiet = (p) => ({ ...p, line: p.edge ?? softened(baseOf(p)) });
/** 一层怎么上色：flat 按色号；up 从下往上一路换；round 绕着换（彩虹）；each 从第几色开始 */
export function painter(p, { way = 'flat', from = 0 } = {}) {
  const n = p.tones.length, tone = (i) => p.tones[(((i + from) % n) + n) % n];
  return (c, at) => {
    if (c === 'line') return [...p.line, 255];
    if (way === 'up') { const t = ((Math.asin(Math.max(-1, Math.min(1, at[1] / Math.hypot(...at)))) / Math.PI) + 0.5) * (n - 1), i = Math.min(n - 2, Math.floor(t)); return [...mix(tone(i), tone(i + 1), t - i), 255]; }
    if (way === 'round') return [...rainbow(Math.atan2(at[2], at[0]) / (2 * Math.PI)), 255];
    return [...tone(c), 255];
  };
}
/** 壳里要掺一点框架色的：一律掺原来那套调柔的，玩家另挑的框架色不染到壳上 */
export const trim = (p) => (p.base ? quiet(p.base).line : p.line);
