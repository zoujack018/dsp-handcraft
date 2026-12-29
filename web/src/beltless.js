// 无带蓝图的平面图：量产计算器「生成无带蓝图」带过来的输入（handoff.js 的 beltless），src/beltless 出整张、重新摆放的那张。
// 画法同布线图（drawing.js）：深蓝底白线，网格 1 格细线、5 格粗线；机器画碰撞体那么大（src/gamedata.js），样子、标号同布线图（factoryShape）：
// 每组工厂（同一种设备用同一配方）一个字母，熔炉小写 a、b、c…，别的大写 A、B、C…（同 model.js 的 groupLabels），每台再按看图的顺序编号；
// 传送带顺着下游连成一条条，按运的物品上色（颜色表同布线图），运什么看带头带尾的标签或接在上面的分拣器筛的物品。带子、分拣器、物流站（T1、T2…）、
// 供电、喷涂机的样子同布线图（runShape、sorterShape、stationShape、powerShape、deviceShape），带子区叠着的几层画在一起，高架的画虚线（同布线图的总览）。
// 带头、带尾有标签又不接物流站的是进出口：原料入口虚线圈、产物出口实线圈，顺着带往外一格框着放物品图标（同布线图的原料入口）。
// 无带流的分拣器摆在机器边上，和带子区里的带子隔空连着（蓝图里记的上下游，要原地重建一次才连上），连线不画（几百根太费）。研究站叠几层只画一个框、写 ×层数。
// 带子区（传送带、喷涂机，两头都不接机器的分拣器）画在一组里（.bl-zone），外面一圈虚线框，整块能围着机器拖（app.js），进出口的图标和框上那行字
// 另放一组（.bl-zone-marks），拖的时候跟着挪、不跟着转。接了物流站时每块（站连它的带子、中间产物带，repack.js 的 parts）各一组（.bl-part），各自拖。
// 蓝图预览器（viewer-app.js）也用它画玩家贴进来的任意蓝图（opt.viewer）：不画带子区的框，另画储物仓、储液罐、集装机、分流器、发电、采矿、炮塔这些，
// 可以只看一层（opt.level），每台机器带上建筑编号（data-machine，看图工具 viewer.js 点中时交给页面）好点开看。
// 上万个建筑的大图（big-sheet.js）也从这里取料（opt.pieces）：同样的分组、编号、画法，只是不拼成一整张，每个建筑交一小块，看到哪儿画哪儿。
import { factoryLetters } from '../../src/model/layout.js';
import { COLORS, LINE, FINE, hatchDefs, factoryShape, stationShape, powerShape, deviceShape, sorterShape, runShape, viaShape, portShape, sliceRoutes, runPoints, linkedRuns } from './drawing.js';

const PAPER = '#112f52';
const FAINT = '#6f90b3';
const ARM = '#dbe8f7';
const FRAME = '#82a2c3'; // 图框线，同布线图
const SANS = '"DIN Alternate", "Bahnschrift", "PingFang SC", "Microsoft YaHei", sans-serif'; // 同布线图的字
export const KIND = { 2302: 'smelter', 2315: 'smelter', 2319: 'smelter', 2303: 'assembler', 2304: 'assembler', 2305: 'assembler', 2318: 'assembler', 2309: 'chemical', 2317: 'chemical', 2308: 'refinery', 2310: 'collider', 2901: 'lab', 2902: 'lab' };
/** 机器的框（格，朝北时）：宽、高、中心偏移；量子化工厂 8 宽（同 src/gamedata.js），研究站同布线图收到 4.3 */
export const FOOT = { smelter: [2.4, 2.4], assembler: [3.2, 3.2], lab: [4.3, 4.3], chemical: [6.8, 4, 0, 0.5], refinery: [2.8, 5.6, 0, -0.4], collider: [9, 5, -0.3, 0] };
export function factoryFoot(id, yaw) {
  const [w, h, sx = 0, sy = 0] = id === 2317 ? [8, 4, 0, 0.5] : FOOT[KIND[id]];
  if (yaw === 90) return [h, w, sy, -sx];
  if (yaw === 180) return [w, h, -sx, -sy];
  if (yaw === 270) return [h, w, -sy, sx];
  return [w, h, sx, sy];
}
const BELTS = new Set([2001, 2002, 2003]);
const SORTERS = new Set([2011, 2012, 2013, 2014]);
const STATIONS = new Set([2103, 2104]);
const COATER = 2313;
const F3 = (v) => Math.round(v * 1000) / 1000;
/** 同种机器用同一配方才共用字母。旧建筑表没有配方号时按产物分。 */
export const groupKey = (b) => `${b.itemId}:${b.recipeId || 'p' + b.product}`;
// 标号和字（同 drawing.js 的 tag、text，不转方向）
const tag = (x, y, letter, num, size) => `<text x="${x}" y="${F3(y + size * 0.35)}" fill="${LINE}" font-size="${size}" font-family='${SANS}' font-weight="500" text-anchor="middle">${letter}${num ? `<tspan dx="${F3(size * 0.12)}">${num}</tspan>` : ''}</text>`;
const text = (x, y, value, size = 0.8, color = LINE, weight = 400, extra = '') => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family='${SANS}' font-weight="${weight}" text-anchor="middle" dominant-baseline="central"${extra}>${value}</text>`;
const yawOf = (b) => ((Math.round(b.yaw) % 360) + 360) % 360;
// 预览器另画的建筑（opt.viewer）：碰撞体在朝北时的范围 [西, 东, 南, 北]（格，游戏 0.10.35 的建造碰撞体，out/colliders），
// shape 是同布线图的画法（drawing.js 的 factoryShape 那几种，大小同布线图），没有画法的画成方框写 mark
export const EXTRA = {
  2101: { box: [-1.2, 1.2, -1.2, 1.2], shape: 'store', mark: '仓' },
  2102: { box: [-2.2, 2.2, -1.2, 1.2], shape: 'store', mark: '仓' },
  2106: { box: [-1.75, 1.75, -1.75, 1.75], shape: 'smelter', mark: '罐' },
  2107: { box: [-1.23, 1.23, -1.31, 1.31], mark: '配' },
  2314: { box: [-1.2, 1.2, -1.2, 1.2], shape: 'fractionator' },
  2311: { box: [-2.15, 2.15, -2.15, 2.15], shape: 'ejector' },
  2312: { box: [-4.3, 4.3, -3.08, 4.52], shape: 'silo' },
  2208: { box: [-3.7, 3.7, -3.7, 3.7], shape: 'receiver' },
  2209: { box: [-3.1, 3.1, -3.1, 3.1], shape: 'exchanger' },
  2205: { box: [-1.35, 1.35, -1.35, 1.35], shape: 'solar' },
  2203: { box: [-1.15, 1.15, -1.25, 1.25], shape: 'generator', sub: 'wind' },
  2204: { box: [-2.11, 1.15, -3.1, 3.5], shape: 'generator', sub: 'thermal' },
  2211: { box: [-2.11, 1.15, -3.1, 3.5], shape: 'generator', sub: 'fusion' },
  2210: { box: [-3.3, 3.3, -3.3, 3.3], shape: 'generator', sub: 'star' },
  2213: { box: [-2.59, 2.59, -3.18, 3.22], mark: '地热' },
  2206: { box: [-1.11, 1.11, -1.27, 1.27], mark: '蓄电' },
  2207: { box: [-1.11, 1.11, -1.27, 1.27], mark: '蓄电' },
  2301: { box: [-1.91, 1.91, -3.1, 2.83], mark: '采矿' },
  2316: { box: [-4.5, 4.5, -14.46, 2.39], mark: '大型采矿' },
  2306: { box: [-0.96, 0.96, -2.69, 2.09], mark: '抽水' },
  2307: { box: [-2.39, 2.39, -4.54, 4.7], mark: '原油' },
  2105: { box: [-3.26, 3.26, -3.26, 3.26], mark: '采集' },
  3001: { box: [-1.55, 1.55, -1.55, 1.55], mark: '机枪' },
  3002: { box: [-2.15, 2.15, -1.95, 2.35], mark: '激光' },
  3003: { box: [-3.06, 3.06, -3.86, 2.86], mark: '加农' },
  3004: { box: [-4.77, 4.77, -4.77, 4.77], mark: '电浆' },
  3005: { box: [-2.59, 2.59, -2.59, 2.59], mark: '导弹' },
  3006: { box: [-2.59, 2.59, -2.59, 2.59], mark: '干扰' },
  3007: { box: [-4.7, 4.7, -4.7, 4.7], mark: '信号' },
  3008: { box: [-2.51, 2.51, -2.51, 2.51], mark: '护盾' },
  3009: { box: [-2.07, 2.07, -3.78, 2.94], mark: '基站' },
  3010: { box: [-2.15, 2.15, -2.15, 2.15], mark: '近程' },
  2401: { box: [-0.2, 0.2, -0.2, 0.2], mark: '' }, // 全息信标（蓝图生成器放进去的）：碰撞体 0.4 格见方，画个不写字的小方块
};
export const POWER_SIZE = { 2201: 1, 2202: 1, 2212: 3 }; // 电力感应塔、无线输电塔画小圆，卫星配电站 3×3
export const DEVICE = { 2040: 'piler', 2020: 'splitter' };
/** 没有线稿的建筑：方框，中间写字（字跟着框大小；预览器有图标的贴图标，见 beltlessSvg 的 extra） */
const plainBox = (cx, cy, w, h, mark, hidden) =>
  `<path d="M${F3(cx - w / 2)} ${F3(cy - h / 2)}h${F3(w)}v${F3(h)}h${F3(-w)}Z" fill="${hidden ? 'none' : PAPER}" stroke="${hidden ? FAINT : LINE}" stroke-width="${hidden ? 0.05 : 0.07}"${hidden ? ' stroke-dasharray="0.3 0.18"' : ''}/>` +
  (mark && !hidden ? text(F3(cx), F3(cy), mark, F3(Math.max(0.3, Math.min(0.8, (w * 0.8) / mark.length, h * 0.4))), FINE, 500) : '');

/**
 * 带子过了四向分流器就断成另一条：后面那条自己认不出运什么时，照送进这台分流器的带算（只送进来一种物品才认，混着运的、分流器设了过滤的不认）。
 * chains：[{ nodes（顺着走的带子）, item（认不出是 0） }]，直接改；byIdx：建筑编号 → 建筑；itemOf：带子编号 → 看得出这一节运什么
 */
export function passSplitters(chains, byIdx, itemOf) {
  const splitter = (i) => byIdx.get(i)?.itemId === 2020;
  const into = new Map();
  for (const c of chains) {
    const to = c.nodes[c.nodes.length - 1].out;
    if (!splitter(to)) continue;
    const mixed = new Set(c.nodes.map((n) => itemOf.get(n.index)).filter(Boolean)).size > 1;
    (into.get(to) ?? into.set(to, []).get(to)).push(mixed ? { item: 0 } : c);
  }
  // 分流器后面还能再接分流器：一层层往后认，认不出新的为止
  for (let more = into.size > 0; more; ) {
    more = false;
    for (const c of chains) {
      if (c.item || !splitter(c.nodes[0].in) || byIdx.get(c.nodes[0].in).filter) continue;
      const kinds = new Set((into.get(c.nodes[0].in) ?? []).map((k) => k.item));
      if (kinds.size !== 1 || kinds.has(0)) continue;
      [c.item] = kinds;
      more = true;
    }
  }
}

/**
 * buildings：worker/describe.js 的 inspectBlueprint 给的；icon(物品 ID)：以 (0, 0) 为中心、0.8 格见方的图标（app.js 的 drawIcon），没有给 null；
 * parts：接了物流站时各块 [{ kind: 'station' | 'mid', members 建筑编号 }]（repack.js 的 zone.parts），没有就是一整块带子区。
 * 返回 svg（带 viewBox，看图工具按它适配）、items（带子运的物品和颜色，按第一次出现）、ends（带头有标签的是原料、带尾的是产物）、
 * groups（工厂图例：标号、产物、设备、几叠、叠几层）、几样数。
 * opt.seam：跨线图（worker/cross.js 的 crossRun）两区之间那条 46.8° 线在哪（游戏的 y），另给楼层、缩略图和单层的带子。
 * opt.pieces（同 opt.viewer 一起给，大图 big-sheet.js 用）：不给 svg，给 pieces：每样建筑一列 { x, y 图上的中心, draw() 画出这一个 }，
 * 按画的先后分成 boxes 机器、extra 别的建筑、arms 分拣器和供电、base 物流站、zoneArms 两头都不接机器的分拣器、tops 压在带子上的小设备和进出口；
 * colorOf 物品 → 颜色，sheet 图框，viewBox 整张的取景。opt.stationTip：物流站照生成器那样带悬停提示
 */
export function beltlessSvg(buildings, icon = () => null, parts = null, opt = {}) {
  const view = !!opt.viewer;
  const cross = opt.seam != null;
  // 只看一层（预览器、跨线图）：level 是那层的 z（sliceRoutes 的楼层，0 是地面），'all' 是都看
  const level = (view || cross) && opt.level != null && opt.level !== 'all' ? opt.level : null;
  const byIdx = new Map(buildings.map((b) => [b.index, b]));
  const isBelt = (b) => !!b && BELTS.has(b.itemId);
  const isMachine = (b) => !!b && !!KIND[b.itemId];
  const isStation = (b) => !!b && STATIONS.has(b.itemId);
  // 带子区：机器、供电以外，除了接着机器的分拣器（同 src/beltless/repack.js 整块挪的那些）；接了站时按块分
  const inZone = (b) => !isMachine(b) && b.itemId !== 2201 && b.itemId !== 2212 && !(SORTERS.has(b.itemId) && (isMachine(byIdx.get(b.in)) || isMachine(byIdx.get(b.out))));
  const partOf = new Map((parts ?? []).flatMap((p, k) => p.members.map((i) => [i, k])));
  const groupOf = (b) => (parts ? partOf.get(b.index) ?? null : inZone(b) ? 0 : null);
  // 大图（opt.pieces）先不画，记下在哪、怎么画；平时当场画好
  const put = opt.pieces ? (list, x, y, draw) => list.push({ x, y, draw }) : (list, x, y, draw) => list.push(draw());
  const at = (p) => [p[0], -p[1]]; // 游戏里 y 朝北，图上朝上
  const cellOf = (b) => [Math.round(b.at[0][0]), -Math.round(b.at[0][1])]; // 带子那一格（原地升降那一叠错开了一点，画回整格）
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  // 带子区（接了站时每块）一组：站身、带子、分拣器、喷涂机、进出口的圈、图标，外沿
  const groups = (parts ?? [null]).map(() => ({ base: [], routes: [], arms: [], devices: [], ports: [], icons: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
  const free = []; // 不归哪一块的带子（增产剂带：拖过以后要重接，app.js 先藏起来）
  const zgrow = (g, x, y, hw, hh) => {
    g.x0 = Math.min(g.x0, x - hw);
    g.y0 = Math.min(g.y0, y - hh);
    g.x1 = Math.max(g.x1, x + hw);
    g.y1 = Math.max(g.y1, y + hh);
  };
  // 每节带运什么：带头、带尾那节的标签，或者接在上面的分拣器筛的物品
  const itemOf = new Map();
  for (const b of buildings) {
    if (isBelt(b) && b.label) itemOf.set(b.index, b.label);
    if (SORTERS.has(b.itemId) && b.filter) for (const k of [b.in, b.out]) if (isBelt(byIdx.get(k)) && !itemOf.has(k)) itemOf.set(k, b.filter);
  }
  const fed = new Set();
  for (const b of buildings) if (isBelt(b) && isBelt(byIdx.get(b.out))) fed.add(b.out);
  const seen = new Set();
  const chains = [];
  for (const b of buildings) {
    if (!isBelt(b) || fed.has(b.index) || seen.has(b.index)) continue;
    const nodes = [];
    for (let n = b; isBelt(n); n = byIdx.get(n.out)) {
      nodes.push(n);
      if (seen.has(n.index)) break; // 并进别的带：画到汇合那节为止
      seen.add(n.index);
    }
    const item = nodes.map((n) => itemOf.get(n.index)).find(Boolean) || 0;
    chains.push({ nodes, item });
  }
  passSplitters(chains, byIdx, itemOf);
  const items = [...new Set(chains.map((c) => c.item).filter(Boolean))];
  const colorOf = (item) => (item ? COLORS[items.indexOf(item) % COLORS.length] : FAINT);
  // 进出口图标放的那格不压别的带子、分拣器、喷涂机和别的图标：顺着带往外一格有东西就换到口的两旁、斜对角，再不行往外 2、3 格
  const taken = new Set();
  for (const b of buildings) {
    if (isBelt(b)) taken.add(cellOf(b).join());
    if (SORTERS.has(b.itemId)) for (const p of b.at) taken.add(at(p).map(Math.round).join());
    if (b.itemId === COATER) {
      const [x, y] = at(b.at[0]);
      for (const k of [-1, 0, 1]) taken.add((yawOf(b) % 180 ? [x + k, y] : [x, y + k]).map(Math.round).join()); // 喷涂机 3 格长，顺着带子
    }
  }
  const ends = { in: [], out: [] };
  const port = (g, end, next, input, color) => {
    const [x, y] = cellOf(end);
    const [u, v] = next ? cellOf(next) : [x, y + 1]; // 只有一节：图标放上面
    const [dx, dy] = [x - u, y - v];
    const sides = [[-dy, dx], [dy, -dx]];
    const spots = [[x + dx, y + dy], ...sides.map(([a, b]) => [x + a, y + b]), ...sides.map(([a, b]) => [x + dx + a, y + dy + b]), [x + 2 * dx, y + 2 * dy], [x + 3 * dx, y + 3 * dy]];
    const [ix, iy] = spots.find((p) => !taken.has(p.join())) ?? spots[0];
    taken.add(`${ix},${iy}`);
    put(g.ports, x, y, () => portShape(x, y, color, input));
    const pic = icon(end.label);
    if (pic) put(g.icons, ix, iy, () => `<g transform="translate(${F3(ix)} ${F3(iy)})"><rect x="-0.5" y="-0.5" width="1" height="1" fill="${PAPER}" stroke="${FINE}" stroke-width="0.04"/>${pic}</g>`);
    zgrow(g, ix, iy, 0.5, 0.5);
  };
  for (const c of chains) {
    const g = groups[groupOf(c.nodes[0])] ?? null;
    const cells = c.nodes.map((n) => [...cellOf(n), n.at[0][2]]);
    for (const [x, y] of cells) {
      grow(x, y);
      if (g) zgrow(g, x, y, 0.5, 0.5);
    }
    (g ? g.routes : free).push({ itemId: c.item, cells });
    // 从外面进来的原料、送出去的产物：接物流站的不算口（同布线图）
    const head = c.nodes[0], tail = c.nodes[c.nodes.length - 1];
    if (head.label) {
      if (!ends.in.includes(head.label)) ends.in.push(head.label);
      if (g && !isStation(byIdx.get(head.in))) port(g, head, c.nodes[1], true, colorOf(c.item));
    }
    if (tail !== head && tail.label) {
      if (!ends.out.includes(tail.label)) ends.out.push(tail.label);
      if (g && !isStation(byIdx.get(tail.out))) port(g, tail, c.nodes[c.nodes.length - 2], false, colorOf(c.item));
    }
  }
  // 机器：研究站叠了几层只画一个框；每组（同一种设备用同一配方，按出现的先后）一个标号，每台按看图的顺序（从上往下、每行从左往右）编号
  const machines = new Map();
  for (const b of buildings) {
    const kind = KIND[b.itemId];
    if (!kind) continue;
    const key = `${b.at[0][0]},${b.at[0][1]}:${groupKey(b)}`;
    if (machines.has(key)) machines.get(key).levels++;
    else machines.set(key, { b, kind, levels: 1 });
  }
  const groups0 = new Map();
  const next = factoryLetters();
  const placed = [];
  for (const m of machines.values()) {
    const { b, kind } = m;
    const k = groupKey(b);
    if (!groups0.has(k)) groups0.set(k, { letter: next(kind), product: b.product, factoryId: b.itemId, count: 0, levels: 1 });
    const g = groups0.get(k);
    g.count++;
    g.levels = Math.max(g.levels, m.levels);
    const [w, h, sx, sy] = factoryFoot(b.itemId, yawOf(b));
    const [cx, cy] = at([b.at[0][0] + sx, b.at[0][1] + sy]);
    grow(cx - w / 2, cy - h / 2);
    grow(cx + w / 2, cy + h / 2);
    placed.push({ ...m, g, cx, cy, w, h });
  }
  placed.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const nth = new Map();
  // 原油精炼厂的圆头放在没有分拣器的那一头：先记下每台接分拣器的那几个点
  const refEnds = new Map();
  for (const b of buildings) {
    if (!SORTERS.has(b.itemId)) continue;
    for (const [m, p] of [[byIdx.get(b.out), b.at[1] ?? b.at[0]], [byIdx.get(b.in), b.at[0]]]) if (m && KIND[m.itemId] === 'refinery') (refEnds.get(m) || refEnds.set(m, []).get(m)).push(at(p));
  }
  const roundOf = ({ b, cx, cy, w, h }) => {
    const ps = refEnds.get(b) ?? [];
    if (h < w) return 'none'; // 横放的画成长方（圆头画法只有竖放的）
    const lo = ps.some(([, y]) => y < cy), hi = ps.some(([, y]) => y > cy);
    return lo && hi ? 'none' : lo ? 'bottom' : hi ? 'top' : undefined;
  };
  const marked = []; // 预览器：每台机器的标号（点开看）
  const boxes = [];
  for (const m of placed) {
    const num = (nth.get(m.g) ?? 0) + 1;
    nth.set(m.g, num);
    if (view) marked.push({ index: m.b.index, letter: m.g.letter, num, levels: m.levels });
    put(boxes, m.cx, m.cy, () => {
      const shape = factoryShape(m.kind, m.cx, m.cy, m.w, m.h, { letter: m.g.letter, num, text, tag, hatch: 'bl-hatch', frame: opt.frame, levels: m.levels, hidden: level > 0, sub: m.b.itemId === 2318 || m.b.itemId === 2317 ? 'advanced' : undefined, round: m.kind === 'refinery' ? roundOf(m) : undefined });
      return view ? `<g class="factory" data-machine="${m.b.index}">${shape}</g>` : shape;
    });
  }
  // 分拣器、喷涂机、供电；带子区里的放进那一组，物流站（站身垫在接站口的带子下面）放进那一组的 base
  const arms = [];
  const extras = []; // 预览器另画的建筑（opt.viewer）
  let sorters = 0, power = 0, stations = 0;
  for (const b of buildings) {
    const [ax, ay] = at(b.at[0]);
    const g = groups[groupOf(b)] ?? null;
    if (SORTERS.has(b.itemId)) {
      // 转轴圈画在接机器的那头（往机器里送的在终点，从机器取的、两头都不接机器的在起点），爪在另一头
      const [bx, by] = at(b.at[1] ?? b.at[0]);
      const into = isMachine(byIdx.get(b.out)) && !isMachine(byIdx.get(b.in));
      const [fx, fy, ex, ey] = into ? [bx, by, ax, ay] : [ax, ay, bx, by];
      sorters++;
      put(g ? g.arms : arms, ex, ey, () => sorterShape(fx, fy, ex, ey, !into, ARM, Math.abs(ey - fy) > Math.abs(ex - fx)));
      if (g) for (const [x, y] of [[ax, ay], [bx, by]]) zgrow(g, x, y, 0.25, 0.25);
    } else if (b.itemId === COATER) {
      put(g ? g.devices : arms, ax, ay, () => deviceShape('coater', ax, ay, (Math.round(yawOf(b) / 90) * 90 + 270) % 360));
      if (g) zgrow(g, ax, ay, yawOf(b) % 180 ? 1.5 : 0.5, yawOf(b) % 180 ? 0.5 : 1.5);
    } else if (isStation(b)) {
      const no = ++stations;
      const tip = !view || opt.stationTip ? `<title>物流站 T${no} · 点一下看站口、存储，可以改供需和上限</title>` : '';
      put(g ? g.base : arms, ax, ay, () => `<g class="station" data-station="${no - 1}">${tip}${stationShape(ax, ay, `T${no}`, { hatch: 'bl-hatch', text })}</g>`);
      grow(ax - 3.5, ay - 3.5);
      grow(ax + 3.5, ay + 3.5);
      if (g) zgrow(g, ax, ay, 3.5, 3.5);
    } else if (b.itemId === 2201 || b.itemId === 2212 || (view && POWER_SIZE[b.itemId])) {
      power++;
      const h = b.itemId === 2212 ? 1.5 : 0.5; // 卫星配电站 3×3
      grow(ax - h, ay - h);
      grow(ax + h, ay + h);
      put(arms, ax, ay, () => powerShape(ax, ay, POWER_SIZE[b.itemId]));
    } else if (view && DEVICE[b.itemId]) {
      put(g ? g.devices : arms, ax, ay, () => deviceShape(DEVICE[b.itemId], ax, ay));
      grow(ax - 0.5, ay - 0.5);
      grow(ax + 0.5, ay + 0.5);
    } else if (b.itemId === 2030) {
      if (level === null || Math.round(b.at[0][2] * 2) / 2 === level) put(g ? g.devices : arms, ax, ay, () => deviceShape('monitor', ax, ay));
    } else if (view && !BELTS.has(b.itemId) && !SORTERS.has(b.itemId) && !KIND[b.itemId]) {
      extras.push(b);
    }
  }
  // 预览器另画的建筑：储物仓顶上放了物流配送器的，仓上画配送器，配送器自己不另画
  const extra = [];
  {
    const onTop = new Set(extras.filter((b) => b.itemId === 2107).map((b) => `${Math.round(b.at[0][0])},${Math.round(b.at[0][1])}`));
    for (const b of extras) {
      const e = EXTRA[b.itemId] ?? { box: [-0.5, 0.5, -0.5, 0.5], mark: '?' };
      const key = `${Math.round(b.at[0][0])},${Math.round(b.at[0][1])}`;
      if (b.itemId === 2107 && extras.some((o) => (o.itemId === 2101 || o.itemId === 2102) && `${Math.round(o.at[0][0])},${Math.round(o.at[0][1])}` === key)) continue;
      // 朝向取最近的 90°；碰撞体范围跟着转（同 src/rules/geometry.js 的 turnYaw：转 90° 后 (dx, dy) → (dy, −dx)）
      const yaw = (Math.round((b.yaw ?? 0) / 90) * 90 + 360) % 360;
      const [x0, x1, y0, y1] = e.box;
      const turn = ([dx, dy]) => (yaw === 90 ? [dy, -dx] : yaw === 180 ? [-dx, -dy] : yaw === 270 ? [-dy, dx] : [dx, dy]);
      const [sx, sy] = turn([(x0 + x1) / 2, (y0 + y1) / 2]);
      const [w, h] = yaw % 180 ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0];
      const [cx, cy] = at([b.at[0][0] + sx, b.at[0][1] + sy]);
      grow(cx - w / 2, cy - h / 2);
      grow(cx + w / 2, cy + h / 2);
      // 有线稿的（e.shape）照线稿画：储物仓写「仓」、储液罐写「罐」（同生成器，外语页也写中文），仓顶有配送器的画配送器、不写字；
      // 没有线稿的中间贴这座建筑自己的图标，没有图标的（不认识的建筑）写字
      const topped = (b.itemId === 2101 || b.itemId === 2102) && onTop.has(key);
      put(extra, cx, cy, () => {
        const pic = !e.shape && e.mark ? icon(b.itemId) : null;
        const mark = pic ? '' : topped ? '' : e.mark;
        const shape = e.shape ? factoryShape(e.shape, cx, cy, w, h, { letter: mark, dist: topped, text, tag, hatch: 'bl-hatch', hidden: level > 0, sub: e.sub }) : plainBox(cx, cy, w, h, mark, level > 0);
        const size = Math.max(0.5, Math.min(2.2, Math.min(w, h) * 0.55));
        const sticker = pic && !(level > 0) ? `<g transform="translate(${F3(cx)} ${F3(cy)}) scale(${F3(size / 0.8)})">${pic}</g>` : '';
        return `<g class="building" data-machine="${b.index}">${shape}${sticker}</g>`;
      });
    }
  }
  // 同布线图：坐标纸只铺在图框里，框外一圈是纸色。框比建筑外沿各宽 1 格，贴边的带子、分拣器不压框线；
  // 框外再留 1 格（整张比建筑外沿各宽 2 格）
  const frameOf = () => {
    if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [0, 0, 1, 1]; // 空蓝图
    const sheet = { x: x0 - 1, y: y0 - 1, w: x1 - x0 + 2, h: y1 - y0 + 2 };
    return { sheet, viewBox: `${F3(sheet.x - 1)} ${F3(sheet.y - 1)} ${F3(sheet.w + 2)} ${F3(sheet.h + 2)}` };
  };
  // 每节带子运什么（点开机器时说分拣器从哪条带上取）
  const beltItems = () => new Map(chains.flatMap((c) => c.nodes.map((n) => [n.index, c.item])));
  for (const m of machines.values()) { // 要多少出多少时，同一组里有的叠顶上少几座：最矮的几层（都一样高的不带）
    const g = groups0.get(groupKey(m.b));
    if (m.levels < g.levels) g.least = Math.min(g.least ?? m.levels, m.levels);
  }
  const totals = () => ({ items: items.map((id) => ({ id, color: colorOf(id) })), ends, groups: [...groups0.values()], stats: { width: Math.round(x1 - x0), height: Math.round(y1 - y0), factories: [...machines.values()].reduce((a, m) => a + m.levels, 0), sorters, belts: seen.size, power } });
  /** 小图上的建筑：只画轮廓 */
  const outlines = () => [
    ...placed.map((m) => factoryShape(m.kind, m.cx, m.cy, m.w, m.h, { mini: true })),
    ...buildings.filter(isStation).map((b) => stationShape(...at(b.at[0]), '', { mini: true })),
  ];
  /** 跨线图的 46.8° 线：横穿图框的虚线，左端上方写纬度 */
  const seamOf = (sheet) => (opt.seam != null ? `<g class="bl-seam"><line x1="${F3(sheet.x)}" x2="${F3(sheet.x + sheet.w)}" y1="${F3(-opt.seam)}" y2="${F3(-opt.seam)}" stroke="${FRAME}" stroke-width="0.12" stroke-dasharray="0.6 0.4"/><text x="${F3(sheet.x + 0.3)}" y="${F3(-opt.seam - 0.3)}" font-size="0.9" fill="${FRAME}" font-family='${SANS}'>46.8°</text></g>` : '');
  if (opt.pieces) {
    const [g] = groups;
    const frame = frameOf();
    return {
      ...totals(), ...frame, seam: seamOf(frame.sheet), machines: marked, beltItem: beltItems(), floors: sliceRoutes(g.routes), colorOf,
      pieces: { boxes, extra, arms, base: g.base, zoneArms: g.arms, tops: [...g.devices, ...g.ports, ...g.icons], outline: outlines },
    };
  }
  // 带子同布线图的总览：几层按 z 从低到高画，地面那层画完接分拣器，高架的虚线压在上面；同一格里换高度的画升降点（每格一个）
  const drawFloors = (floors, level, sorterParts = [], mini = false) => {
    let s = '';
    const vias = new Set();
    if (level !== null && !mini) {
      // 只看一层：别的层接着走的那几段画淡虚线（同布线图的单层图），分拣器只在地面那层画
      if (level > 0) sorterParts.splice(0);
      for (const run of linkedRuns(floors, level)) s += `<polyline points="${runPoints(run).map(([x, y]) => `${x},${y}`).join(' ')}" fill="none" stroke="${colorOf(run.itemId)}" stroke-width="0.12" stroke-opacity="0.65" stroke-dasharray="0.25 0.3"/>`;
    }
    for (const floor of floors) {
      if (level !== null && floor.z !== level) continue;
      if (floor.z > 0) s += sorterParts.splice(0).join('');
      for (const run of floor.runs) s += runShape(runPoints(run), run.cells, colorOf(run.itemId), { width: mini ? 0.5 : 0.3, plain: mini, dashed: floor.z > 0 && level === null });
      if (mini) continue;
      for (const v of floor.vias) {
        const key = `${v.x},${v.y},${v.itemId}`;
        if (vias.has(key)) continue;
        vias.add(key);
        s += viaShape(v.x, v.y, colorOf(v.itemId));
      }
    }
    return s + sorterParts.join('');
  };
  const drawRoutes = (routes, arms) => drawFloors(sliceRoutes(routes), level, arms);
  // 跨线图没有要拖的分块。只切一次楼层，主图换层时沿用底图和取景，只换带子。
  const layers = cross && sliceRoutes(groups[0].routes);
  const belts = (z) => drawFloors(layers, z === 'all' ? null : z, groups[0].arms.slice());
  // 每一组：底下一块透明的好按住，外面虚线框（比外沿宽半格），框上面写一行字。一整块带子区时图标和字另放一组（拖的时候不跟着转）
  let zone = '';
  let nStation = 0;
  groups.forEach((g, k) => {
    if (!Number.isFinite(g.x0)) return;
    if (cross) {
      zone = `<g class="bl-routes">${belts(level)}</g><g class="bl-marks">${g.devices.join('')}${g.ports.join('')}${g.icons.join('')}</g>`;
      return;
    }
    if (view) {
      const base = level > 0 ? `<g opacity="0.45">${g.base.join('')}</g>` : g.base.join('');
      zone += `<g class="bl-zone">${base}${drawRoutes(g.routes, g.arms)}${g.devices.join('')}${g.ports.join('')}${g.icons.join('')}</g>`;
      return;
    }
    const f = { x: g.x0 - 0.5, y: g.y0 - 0.5, w: g.x1 - g.x0 + 1, h: g.y1 - g.y0 + 1 };
    const r = `x="${F3(f.x)}" y="${F3(f.y)}" width="${F3(f.w)}" height="${F3(f.h)}"`;
    grow(f.x, f.y - 1.1);
    grow(f.x + f.w, f.y + f.h);
    const name = !parts ? '带子区 · 拖动换位置' : parts[k].kind === 'station' ? `物流站 ${++nStation}` : '中间产物带';
    const label = `<text x="${F3(f.x)}" y="${F3(f.y - 0.35)}" font-size="0.6" fill="${FINE}" font-family='${SANS}'>${name}</text>`;
    const body = `<rect ${r} fill="transparent"/>${g.base.join('')}${drawRoutes(g.routes, g.arms)}${g.devices.join('')}${g.ports.join('')}`;
    const frame = `<rect ${r} fill="none" stroke="${FRAME}" stroke-width="0.07" stroke-dasharray="0.45 0.3"/>`;
    zone += parts ? `<g class="bl-part" data-part="${k}">${body}${g.icons.join('')}${frame}${label}</g>` : `<g class="bl-zone">${body}${frame}</g><g class="bl-zone-marks">${g.icons.join('')}${label}</g>`;
  });
  const { sheet, viewBox } = frameOf();
  const rect = (fill, more = '') => `<rect x="${F3(sheet.x)}" y="${F3(sheet.y)}" width="${F3(sheet.w)}" height="${F3(sheet.h)}" fill="${fill}"${more}/>`;
  // 网格、工厂和物流站的手打阴影同布线图（drawing.js）：1 格细线、5 格粗线
  const grid = `<defs><pattern id="bl-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#1b3d60" stroke-width="0.035"/></pattern><pattern id="bl-major" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#bl-grid)"/><path d="M5 0H0V5" fill="none" stroke="#294c70" stroke-width="0.055"/></pattern>${hatchDefs('bl-hatch')}</defs>`;
  const base = boxes.join('') + extra.join('') + arms.join('');
  const under = cross ? `<g class="bl-base">${base}${groups[0].base.join('')}</g>` : level > 0 ? `<g opacity="0.45">${base}</g>` : base;
  const seam = seamOf(sheet);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${view || cross ? '蓝图平面图' : '无带蓝图平面图'}">${grid}${rect(PAPER)}${rect('url(#bl-major)')}${rect('none', ` stroke="${FRAME}" stroke-width="0.07"`)}${under}${zone}<g class="bl-free">${drawRoutes(free)}</g>${seam}</svg>`;
  const out = { svg, ...totals() };
  if (!view && !cross) return out;
  // 各层（右栏的楼层：z、格子）和每层的小图（建筑只画轮廓，用到才画）
  const floors = layers || sliceRoutes(groups.flatMap((g) => g.routes).concat(free));
  let outline = null;
  const thumbnail = (z) => {
    outline ??= outlines().join('');
    return `<svg viewBox="${viewBox}" aria-hidden="true">${rect(PAPER)}${outline}${drawFloors(floors, z === 'all' ? null : z, [], true)}</svg>`;
  };
  if (cross) return { ...out, floors, belts, thumbnail };
  // 预览器另要的：每台机器的标号、每节带子运什么
  return { ...out, machines: marked, beltItem: beltItems(), floors, thumbnail };
}
