// DIY 能摆的小件：从现成的作品里剪下来的一样样东西。每样写明从哪件作品、哪个种子、第几层、第几座岛剪的（pieces.js 的 islands），作品改了要重新认一遍（test/sphere-pieces.test.js 会报）
import { assemble } from './build.js';
import { PALETTES, worn } from './colors.js';
import { DESIGNS, dress } from './designs.js';
import { globe } from './designs/canvas.js';
import { huesOf, tintFor } from './generate.js';
import { dice } from './kit.js';
import { cut, islands, join, settle, tints } from './pieces.js';
import { KIND } from '../codec/sphere.js';

// 最后一个数是刚放上去时多大：有的照原来那么大，拆下来换成直的框架就太挤
const of = (list) => list.map(([id, name, design, seed, layer, k, scale = 1]) => ({ id, name, scale, from: { design, seed, layer, k } }));
export const ELEMENTS = [
  { id: 'animal', name: '动物', list: of([
    ['ox', '牛', 'scoxen', 304, 2, 0], ['oxhead', '牛头', 'scoxen', 304, 1, 0], ['flamingo', '火烈鸟', 'gaflamingo', 102, 0, 1], ['parrot', '鹦鹉', 'lwparrots', 203, 0, 5], ['bird', '小鸟', 'orchirp', 102, 0, 0],
    ['spider', '蜘蛛', 'dylegs', 304, 1, 2], ['facefish', '人面鱼', 'anfish', 304, 1, 2], ['flyingfish', '飞鱼', 'gaflying', 102, 0, 2], ['fish', '小鱼', 'lwkelp', 102, 1, 2], ['starfish', '海星', 'aquarium', 102, 3, 0],
    ['puffer', '河豚', 'aquarium', 102, 2, 3], ['horse', '木马', 'carousel', 304, 1, 6], ['antelope', '羚羊', 'deleap', 102, 1, 4], ['dragonfly', '蜻蜓', 'dewing', 102, 1, 3], ['cicada', '金蝉', 'cxcicada', 102, 0, 2],
    ['butterfly', '蝴蝶', 'butterfly', 304, 7, 2], ['sunbird', '神鸟', 'sunbird', 304, 1, 7], ['gull', '飞鸟', 'pbsea', 304, 1, 0], ['jelly', '水母', 'poblue', 102, 1, 0],
  ]) },
  { id: 'plant', name: '花草', list: of([
    ['clover', '四叶草', 'clover', 304, 1, 5], ['lotus', '莲花', 'vines', 102, 5, 1], ['cherry', '樱花', 'petals', 304, 6, 4], ['blossom', '小蓝花', 'egg', 304, 1, 9], ['hairpin', '簪花', 'cxplume', 304, 1, 16],
    ['maple', '枫叶', 'lwmaple', 102, 0, 5], ['acorn', '橡果', 'lwacorn', 102, 1, 0], ['bamboo', '竹子', 'glbamboo', 304, 0, 3], ['bluebell', '蓝铃花', 'lwbluebells', 304, 0, 0], ['palm', '棕榈', 'pbtiger', 304, 1, 0],
    ['bigtree', '巨树', 'glgrove', 102, 1, 0], ['pine', '松树', 'lwolive', 102, 0, 0], ['lamptree', '灯树', 'lwtunnel', 304, 0, 3], ['kelp', '海藻', 'lwkelp', 203, 0, 0], ['fern', '蕨叶', 'gafern', 102, 0, 0],
    ['passion', '西番莲', 'gapassion', 304, 0, 0], ['mushroom', '蘑菇', 'mimould', 203, 0, 0], ['twig', '枯枝', 'khozone', 304, 0, 3], ['leaf', '树叶', 'sccup', 304, 0, 16], ['coral', '珊瑚', 'lwglass', 304, 0, 3],
  ]) },
  { id: 'made', name: '车船', list: of([
    ['longship', '长船', 'rdlongship', 304, 0, 2], ['dragonboat', '龙舟', 'bbrace', 304, 1, 2], ['sailboat', '帆船', 'poboats', 102, 1, 1], ['biplane', '双翼机', 'dywings', 102, 1, 3], ['plane', '飞机', 'orradar', 304, 1, 0],
    ['car', '汽车', 'dydrive', 102, 0, 4], ['runner', '奔跑的人', 'dyescape', 102, 1, 2], ['dancers', '牵手跳舞', 'andance', 102, 2, 2], ['cabin', '小屋', 'snowglobe', 304, 0, 0], ['greentower', '绿塔', 'dyemerald', 102, 2, 0],
    ['pipes', '管子楼', 'pbpipes', 102, 1, 0], ['statue', '石像', 'pbheads', 304, 1, 6], ['gable', '马头墙', 'fohui', 304, 0, 2], ['fan', '折扇', 'cxfan', 203, 0, 1], ['rocket', '火箭', 'khburn', 102, 2, 6], ['farhill', '远山', 'hills', 102, 3, 1],
  ]) },
  { id: 'form', name: '图形', list: of([
    ['star', '星星', 'pbicarus', 304, 1, 1], ['gem', '宝石', 'gemstone', 203, 1, 41], ['disc', '圆盘', 'pbdiscs', 304, 1, 0], ['cogdisc', '齿盘', 'pbdiscs', 102, 2, 1], ['tile', '瓦当', 'ansishen', 304, 0, 5],
    ['stardisc', '星空盘', 'tbpocket', 304, 1, 1], ['cloudbox', '云盒', 'cxtixi', 304, 1, 1], ['valve', '阀门', 'jxvault', 304, 3, 0], ['crosswheel', '十字轮', 'xpsaros', 304, 1, 1], ['sunhand', '太阳指针', 'orprague', 304, 3, 0],
    ['redsun', '红日', 'bbforce', 304, 1, 6], ['bolt', '闪电', 'wlbolt', 102, 1, 2, 1.25], ['flame', '火苗', 'cxwick', 304, 0, 1], ['icecrystal', '冰晶', 'wlcrystal', 102, 3, 11], ['impossible', '不可能三角', 'penrose', 203, 0, 7],
    ['colorwheel', '彩轮', 'disque', 304, 3, 1], ['cong', '玉琮', 'ancong', 304, 2, 3], ['dipper', '北斗', 'skdipper', 102, 1, 0], ['pointer', '指针', 'jxtour', 304, 4, 0], ['easteregg', '彩蛋', 'egg', 304, 5, 0],
  ]) },
];
export const ELEMENT = new Map(ELEMENTS.flatMap((g) => g.list).map((x) => [x.id, x]));

const raws = new Map(), parts = new Map(), solos = new Map(), sizes = new Map();
/** 作品没上色的图纸，同 designs.js 的 draft，颜色晚点再配 */
function raw({ design, seed }) {
  const key = `${design},${seed}`;
  if (!raws.has(key)) { const d = DESIGNS.find((x) => x.id === design); let L = null; for (let i = 0; i < 40 && !L; i++) L = d.make(dice(seed * 7919 + i * 104729 + 1), 90); raws.set(key, L); }
  return raws.get(key);
}
/** 剪下来，上 tint 这套颜色 */
function snip({ from }, tint, told) {
  const [l] = dress([raw(from)[from.layer]], worn(huesOf(from.design, from.seed), tint, told));
  return cut(l, islands(l.sheet)[from.k]);
}
/** 一层图纸当成一颗单层的球：能照 generate.js 的 shades、recolor 看颜色、换颜色。draw(调色板, 点名要的没有) 重新上色 */
function single(id, { seed = 1, palette, hues, on, draw }) {
  return { id, seed, palette, ...(hues && { hues }), tint: hues ?? PALETTES[palette], on: [on], sphere: assemble([{ ...on, radius: 8000 }], KIND.layer), from: { seed, lat: 90, swaps: new Map([[0, draw]]) }, seen: new Map() };
}
/** 小件单独当一层，放在正中：颜色 1、2、3 各是哪几块照这一件自己的面积排 */
export function soloOf(id, palette) {
  const key = `${id},${palette}`;
  if (!solos.has(key)) {
    if (solos.size > 160) solos.clear();
    const el = ELEMENT.get(id), { seed, design } = el.from, hues = huesOf(design, seed), at = settle(snip(el, PALETTES[palette], false), { lat: 0, lon: 0, scale: el.scale });
    solos.set(key, single(id, { seed, palette, hues, on: join([at]), draw: (tint, told) => tints([{ ...at, part: snip(el, tint, told) }]) }));
  }
  return solos.get(key);
}
/** 上好颜色、能摆的一件（pieces.js 的 seat、drop）。palette 是它自己的配色，有原作颜色的照原作；paint 是玩家改过的 */
export function partOf(id, palette, { from = null, colors = [] } = {}) {
  const key = JSON.stringify([id, palette, from, colors]);
  if (!parts.has(key)) {
    if (parts.size > 240) parts.clear();
    const { tint, told } = colors.some(Boolean) ? tintFor(soloOf(id, palette), from, colors) : { tint: PALETTES[from ?? palette], told: !!from };
    parts.set(key, snip(ELEMENT.get(id), tint, told));
  }
  return parts.get(key);
}
/** 这一件能缩到多小、放到多大：[最小, 最大]，5% 一档 */
export function sizesOf(id) {
  if (!sizes.has(id)) {
    const { scale } = ELEMENT.get(id), part = partOf(id, 'gold'), can = (k) => !!settle(part, { lat: 0, lon: 0, scale: k / 20 }), out = [scale * 20, scale * 20];
    while (out[0] > 8 && can(out[0] - 1)) out[0]--;
    while (out[1] < 36 && can(out[1] + 1)) out[1]++;
    sizes.set(id, out.map((k) => k / 20));
  }
  return sizes.get(id);
}
/** 素球：一种颜色的整球，垫在小件底下不抢眼 */
export function plainBall(palette) {
  const on = { ratio: 1, rot: [0, 0, 0, 1], sheet: (plainSheet ??= globe(90)) }, draw = (tint) => dress([on], tint)[0];
  return single('plain', { palette, on: draw(PALETTES[palette]), draw });
}
let plainSheet = null;
