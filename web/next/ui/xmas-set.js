// 圣诞布景里的摆件：有哪几样、灯在哪、这次打开挑哪几样、一栏里怎么摆。只算数，不碰页面；布景在 xmas-scene.js，图在 ui/xmas/*.webp，样式在 xmas.css
/** 每样原画多大（像素，[宽, 高]）。照同一个比例缩，描边就一样粗，大小也对得上 */
export const SIZE = {
  tree: [663, 996], snowman: [730, 1003], houses: [974, 828], globe: [635, 862],
  canes: [319, 720], jar: [402, 552], mug: [454, 450], tag: [570, 405], gifts: [310, 404], ginger: [318, 409],
  // 跨年那几天的（点一下的反应在 newyear.js），再下面是一月「新年愿望」的（wish.js）
  sign: [1437, 753], tower: [310, 994], calendar: [390, 413], lantern: [776, 959], champagne: [586, 583], rockets: [331, 671], sparklers: [329, 674], popper: [284, 664], wheel: [817, 950],
  ice: [1452, 668], wish: [612, 983], scope: [631, 967], cranes: [762, 928], dandelion: [563, 900], bottle: [250, 407], skylamp: [326, 484],
};
/** 会亮的灯：在图上的框 [左, 上, 宽, 高]，占整张的几分之几（和「名字-l.webp」对着，出图时一起量的） */
export const LIGHTS = {
  houses: [[0.15,0.197,0.062,0.106],[0.782,0.279,0.061,0.1],[0.461,0.351,0.072,0.087],[0.074,0.413,0.077,0.147],[0.201,0.413,0.078,0.147],[0.704,0.46,0.08,0.134],[0.853,0.46,0.079,0.134],[0.381,0.527,0.076,0.12],[0.525,0.527,0.076,0.12],[0.053,0.693,0.07,0.147],[0.241,0.693,0.068,0.147],[0.678,0.723,0.07,0.124],[0.887,0.723,0.069,0.124],[0.354,0.729,0.069,0.121],[0.56,0.729,0.069,0.121]],
  jar: [[0.445,0.438,0.08,0.058],[0.09,0.478,0.08,0.058],[0.769,0.536,0.077,0.056],[0.545,0.578,0.08,0.056],[0.246,0.609,0.08,0.056],[0.808,0.699,0.08,0.058],[0.07,0.732,0.077,0.056],[0.478,0.741,0.08,0.056],[0.766,0.851,0.08,0.056],[0.226,0.877,0.077,0.058],[0.54,0.915,0.08,0.056]],
  tree: [[0.4,0.0,0.204,0.123],[0.302,0.331,0.033,0.022],[0.661,0.333,0.033,0.022],[0.403,0.362,0.033,0.023],[0.551,0.366,0.035,0.022],[0.226,0.68,0.035,0.023],[0.733,0.682,0.035,0.023],[0.383,0.706,0.033,0.023],[0.584,0.708,0.035,0.022]],
  globe: [[0.356,0.481,0.123,0.093]],
  // 灯牌：2、0、2、7、星，照这个次序亮。钟楼：四扇窗、钟面。灯笼架：左右两盏
  sign: [[0.054,0.236,0.17,0.567],[0.29,0.235,0.186,0.571],[0.541,0.236,0.17,0.567],[0.775,0.247,0.173,0.51],[0.824,0,0.104,0.184]],
  tower: [[0.216,0.544,0.187,0.097],[0.587,0.544,0.187,0.097],[0.216,0.671,0.187,0.097],[0.587,0.671,0.187,0.097],[0.119,0.255,0.752,0.234]],
  lantern: [[0.0,0.17,0.387,0.36],[0.615,0.17,0.385,0.36]],
  // 冰雕：2、0、2、7，也照这个次序亮。天灯：整盏
  ice: [[0.001,0.0,0.251,0.838],[0.256,0.0,0.237,0.838],[0.495,0.0,0.237,0.838],[0.735,0.0,0.264,0.838]],
  skylamp: [[0.006,0.004,0.988,0.992]],
};
/** 三段各抽哪几样：大的、小的、远景。left 是左栏总摆的那样（计算器只有左栏有布景），上面的 2027 是画死的，过了这一年要重画 */
const WOODS = ['firs', 'peaks', 'village'], SETS = {
  xmas: { big: ['tree', 'snowman', 'houses', 'globe'], small: ['canes', 'jar', 'mug', 'tag', 'gifts', 'ginger'], far: WOODS },
  party: { big: ['tower', 'lantern', 'wheel'], small: ['champagne', 'rockets', 'sparklers', 'calendar', 'popper'], far: ['city', 'city'], left: 'sign' },
  wish: { big: ['wish', 'scope', 'cranes', 'dandelion'], small: ['bottle', 'skylamp'], far: WOODS, left: 'ice' },
};
/** 2027 那两样矮而宽：小件只压住底座一点，不挡数字；日月挂到它上面 */
export const low = (name) => name === 'sign' || name === 'ice';
/** 迎的是哪一年：12 月是来年，一月就是今年 */
export const yearOn = (d = new Date()) => d.getFullYear() + (d.getMonth() === 11 ? 1 : 0);
/** 这会儿摆哪一套：圣诞 xmas、跨年 party（12/26 到 12/31）、新年愿望 wish（整个一月）。地址带 ?xmas=newyear、?xmas=wish 不看日期，平时也能看 */
export const season = (d = new Date(), search = globalThis.location?.search ?? '') => ({ newyear: 'party', wish: 'wish' })[/[?&]xmas=(\w+)/.exec(search)?.[1]] ?? (d.getMonth() === 0 ? 'wish' : d.getMonth() === 11 && d.getDate() > 25 ? 'party' : 'xmas');

const shuffle = (list, rnd) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/**
 * 抽签：每次打开页面抽一回，左栏、右栏各一份，两边不重样（用户 12/25「每次进去都可能不一样」）。
 * 一份是后面一样大的，前面多半再有一样小的，最多就两样（用户 12/25「留白，不要喧宾夺主」）；side 是小的站大的哪边，at 是靠栏的哪一边（左栏靠左、右栏靠右）；
 * spare 是地方太矮、大的站不下时换上的小的；
 * far、seed 给远景：哪一种（树林、雪山、村子；跨年是城里的楼），坡和树怎么起伏。
 * set 是哪一套（season）：跨年和一月，左栏总是 2027，每栏都有一样小的
 */
export function draw(rnd = Math.random, set = season(), year = yearOn()) {
  const S = SETS[set], far = shuffle(S.far, rnd), small = shuffle(S.small, rnd), big = shuffle(S.big, rnd);
  if (S.left && year === 2027) big.push(S.left);
  return [0, 1].map((at) => {
    const spare = small.pop();
    return { at, big: big.pop(), few: set === 'xmas' && rnd() < 0.3 ? null : spare, spare, side: rnd() < 0.5 ? -1 : 1, far: far.pop(), seed: 1 + Math.floor(rnd() * 1e6) };
  });
}

/** 大的站在后面、高一点，小的站在前面、低一点，也画大一点点：近的大、远的小。左右和栏里的字对齐，只占一边，另一边空着 */
const PAD = 24, BACK = 17, FRONT = 8, NEAR = 1.12, MAX = 0.12, MIN = 0.085, TOP = 12, LAP = 0.7, SIGN = 0.94; // SIGN：2027 前面的小件压得少
/**
 * 在宽 W、高 H 的一段空处摆：小的压着大的一角（叠起来才有前后）。摆不下就只摆大的，再不行摆小的，还不行就空着（null）。
 * 返回 [{ name, x, y, w, h, back }]，y 是脚离地多高
 */
export function fit({ at, big, few, spare, side }, W, H) {
  for (const [b, f] of [[big, few], [big, null], [null, spare]]) {
    const [bw, bh] = SIZE[b] ?? [0, 0], [fw, fh] = SIZE[f] ?? [0, 0], lap = low(b) ? SIGN : LAP, total = bw + fw * NEAR * (b ? lap : 1);
    const k = Math.min(MAX, (W - 2 * PAD) / total, b ? (H - BACK - TOP) / bh : 1, f ? (H - FRONT - TOP) / (NEAR * fh) : 1);
    if (k < MIN) continue;
    const x0 = at ? W - PAD - total * k : PAD, left = side < 0, s = k * NEAR;
    const out = [];
    if (b) out.push({ name: b, x: x0 + (f && left ? fw * s * lap : 0), y: BACK, w: bw * k, h: bh * k, back: true });
    if (f) out.push({ name: f, x: left || !b ? x0 : x0 + total * k - fw * s, y: FRONT, w: fw * s, h: fh * s, back: false });
    return out;
  }
  return null;
}
