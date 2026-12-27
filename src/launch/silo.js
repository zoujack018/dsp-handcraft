// 垂直发射井阵列：照用户给的「火箭发射1.88w」（整星蓝图）的排法铺一块，加一座物流站出小型运载火箭。不走排产线的搜索。
//
// 原图的排法：
//   一条东西向的带，带北 7 格一排发射井（朝向 180，正面朝南对着带子），带南 7 格一排（朝向 0，正面朝北）；分拣器长 3、
//   从带子那格直着插进井的 0 号口（两头坐标、朝向、口号照原图抄）。带和带南北隔 21 格，上一条带的北排和下一条带的南排背靠背隔 7 格。
//   同一条带两边的井东西错开 1 格：两个分拣器要是接同一格带子会相撞（game-rules 第 1 条）。
//   井的建造盒（out/colliders，模型 74）：主体 8.67 × 7.64 格、高 19 m，正面两角各多一个 2.39 格见方、高 6 m 的盒子，两角之间宽 11.94 格。
//   所以一排里井的东西间距 × 格宽要不小于 11.94：原图按纬度用 12（赤道）、13、14。原图只用电力感应塔，每台井一座左右。
//
// 井距和图高跟左栏「建设纬度」（gamedata 的 LAT_ZONES：赤道 / 中纬 / 高纬 / 极地）：一张蓝图要整张落在同一条纬度带里（游戏按图高几行判，
//   报「非法跨越回归线」），所以图高不超过那一片最矮的纬度带（赤道 131、中纬 50、高纬 25 格；极地 15 格放不下一排井），宽不超过一圈；
//   井距按那一片最窄的格宽 r 算（赤道 0.918、中纬 0.856、高纬 0.852）。
//   电力感应塔、不放供电：井距 × r ≥ 两角外沿 11.94（赤道、中纬 14，高纬 15）。
//   卫星配电站放在同一排两台井主体中间（不占井位）：顶盘 5.49 格见方、在 6~7 m，井主体高 19 m 宽 8.67，
//   井距 × r − 8.67 ≥ 5.49（赤道 16、中纬高纬 17，配电站在半格上；用户 2026/12/05 贴过井距 15（格宽 0.95 算的）那张）。
//   几条带时放在背靠背两排井的缝里，只有一条带时放在井中心往背面 1 格（不加图高）。
//   为了缝两边的井对齐，带子两边错开 1 格的方向逐条带交替：双数条带北的井在 X、带南在 X+1，单数条反过来。
//
// 这里：一条带从站东面中间的口（10 号）出来往东走，到头拐上 21 格往西走，再拐上往东……蛇形来回，一张图一条带。
// 站在西南角；井的两角离站十字、离增产剂带都留够（东西向按格宽 0.829 算）；带子拐弯那一竖离井中心至少 8 格（同样按 0.829 让开两角）。
// 一张图最多 7 条带（赤道图高不过 131 格，最多 6 条；中纬 2 条；高纬 1 条）、宽约 300 格，再多就分几份粘贴。
// 带子、分拣器、物流站（星际 / 行星内）、站出货叠几层、翘曲器格、供电、喷增产剂、宽长上限照生成器左栏和顶上的选项：
//   供电：电力感应塔放在井正面两角之间、带子旁边 2 格（一座管这台井和这一列两个分拣器）、背靠背两排井的缝里、站北南各 5 格，
//     贪心挑；卫星配电站放在背靠背两排井的缝里（只有一条带时放在同一排两台井中间）和站北南各 7 格，先每隔一道缝、每隔两列放一座再贪心补。
//     都要盖住每台井、每个分拣器（取料那头）、物流站、喷涂机，彼此连得上。
//   喷增产剂：站口那条带上 x=6 骑一台喷涂机，站南面东边的口（8 号）出增产剂带绕到喷涂机背后那格上方第 1 层断头（同弹射器阵列）。
import { toStr } from '../vendor/codec/parser.js';
import { GAME_VERSION } from '../gamedata.js';
import { powerReach } from '../rules/power.js';
import { feedSorter, beltNotes, SUB, TESLA, COATER, PRO_SLOT, COATER_X, PRO_PATH, BELTS, SORTER_MODEL, PRO, SPRAYS, SPRAY, optionsOf, greedy, widestFor, fits, records, zoneOpt, zoneNote, gridBlock } from './common.js';
import { STATION_PORT_AT } from '../rules/station.js';
import { SILO_WORK_MW, SILO_IDLE_MW } from './specs.js';

const SILO = 2312;
const ROCKET = 1503;

const ROW = 21; // 带和带南北隔几格
const OFF = 7; // 井中心离带子几格
const CORNERS = 2 * (4.7748 + 1.1937); // 井正面两角外沿宽（格）
const SEAM = 2 * 4.3371 + 2 * 2.7455; // 两台井主体中间要塞下配电站顶盘：井主体宽 + 顶盘宽
/** 格宽 r 时一排里井东西隔几格，见文件头 */
const pitchAt = (r, power) => Math.ceil((power === 'substation' ? SEAM : CORNERS) / r - 1e-9);
/** 高 height 格的图按哪个格宽排（独立检查也按这个查） */
const ratioOf = (o) => o.zone.ew;
const SHIFT = 1; // 同一条带两边的井东西错开几格（两边的分拣器不接同一格带子）
const X0 = 12; // 每条带上带北第一台井的 x（站中心是原点）
const END = 8; // 带子拐弯那一竖离最近的井中心几格
const TAIL = 2; // 最后一条带截到最后一个分拣器再往前几格
const MAX_ROWS = 7; // 一张图最多几条带（高约 150 格）
const maxM = (p) => Math.floor(280 / p) + 1; // 每条带每边最多几台（宽约 300 格）
const PORT = { slot: 10, dx: STATION_PORT_AT[10][0] };
const SORTER = { len: 3, reach: 3.104 }; // 分拣器从带子那格伸出去 3.104 格（原图）

const BASE_RATE = 5; // 每台每分钟（充能 480 帧 + 冷却 240 帧）
export const WORK_MW = SILO_WORK_MW; // 工作功率、待机功率的数在 specs.js（网页后台一开就要）
export const IDLE_MW = SILO_IDLE_MW;
export const perSilo = (spray = 3) => BASE_RATE * SPRAY[spray].speed;

const DEFAULTS = { spray: 3, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'tesla', zone: 'equator', warper: false, maxWidth: null, maxHeight: null, maxAspect: null };

/**
 * 一张图的格子：rows 条带、每条带上带北、带南各 m 个位，井东西隔 p 格。x, y 是井中心，bx, by 是它取料的那格带子，yaw 是井的朝向。
 * 双数条带北的井在 X0 + p·k、带南往东 1 格，单数条反过来：上一条带北和下一条带南背靠背的两排对齐
 */
function grid(rows, m, p) {
  const xL = PORT.dx;
  const xR = X0 + SHIFT + p * (m - 1) + END;
  const slots = [];
  for (let r = 0; r < rows; r++) {
    const by = ROW * r;
    const odd = r % 2;
    for (let k = 0; k < m; k++) {
      const x = X0 + p * k;
      const xu = x + (odd ? SHIFT : 0);
      const xd = x + (odd ? 0 : SHIFT);
      slots.push({ r, k, side: 'up', x: xu, y: by + OFF, yaw: 180, bx: xu, by });
      slots.push({ r, k, side: 'down', x: xd, y: by - OFF, yaw: 0, bx: xd, by });
    }
  }
  return { xL, xR, rows, m, p, slots };
}

/** 带子按流向的每一格：第 0 条带往东，到头往北拐上下一条，往西……（站口那节在最前）；lastTo 是最后一条带截到哪 */
function beltPath(rows, xL, xR, lastTo = null) {
  const path = [];
  for (let r = 0; r < rows; r++) {
    const y = ROW * r;
    const east = r % 2 === 0;
    const from = east ? xL : xR;
    let to = east ? xR : xL;
    if (r === rows - 1 && lastTo != null) to = lastTo;
    const step = east ? 1 : -1;
    for (let x = from; east ? x <= to : x >= to; x += step) path.push([x, y, 0]);
    if (r < rows - 1) for (let y1 = y + 1; y1 < y + ROW; y1++) path.push([to, y1, 0]);
  }
  return path;
}

/**
 * 供电：返回 { towers: 电力感应塔 [{x, y}], subs: 卫星配电站 [{x, y}] }；不放供电为空；补不全返回 null。
 * extra 是另外要供电的点（物流站、喷涂机）；p 是井距
 */
function placePower(slots, o, extra, p) {
  if (!o.power) return { towers: [], subs: [] };
  const targets = extra.map((q) => ({ x: q.x, y: q.y, own: null }));
  for (const s of slots) targets.push({ x: s.x, y: s.y, own: null }, { x: s.bx, y: s.by, own: null });
  const ex = widestFor(o.zone, slots);
  const scale = (q) => ({ ...q, x: q.x * ex });
  if (o.power === 'substation') {
    // 候选：带北每两台井中间、往北 OFF + 3 格（背靠背两排井的缝）；站北、站南 7 格。
    // 只有一条带时没有缝，放在同一排两台井中间、井中心往背面 1 格（顶盘夹在两台井主体之间，不出井的外框）；两条以上，里面的缝够得着最上、最下两排。
    // 离赤道远、格子宽的地方差一点够不着时，挪到缝的正中间（OFF + 3.5 格）再试
    const rows = Math.max(...slots.map((s) => s.r)) + 1;
    const last = new Map();
    for (const s of slots) last.set(`${s.r}${s.side}`, Math.max(last.get(`${s.r}${s.side}`) ?? 0, s.k));
    const { cover, link } = powerReach('substation');
    const place = (back) => {
      const cands = [{ x: 0, y: 7 }, { x: 0, y: -7 }];
      const init = [];
      for (const s of slots) {
        if (s.k >= last.get(`${s.r}${s.side}`)) continue;
        if (s.side === 'up' && (s.r < rows - 1 || rows === 1)) {
          if (s.r % 2 === 0 && s.k % 2 === 0) init.push(cands.length);
          cands.push({ x: s.x + p / 2, y: s.by + OFF + back });
        } else if (s.side === 'down' && rows === 1) cands.push({ x: s.x + p / 2, y: s.by - OFF - back });
      }
      const got = greedy(targets.map(scale), cands.map(scale), init, cover, link);
      return got && { towers: [], subs: got.map((i) => cands[i]) };
    };
    return rows === 1 ? place(1) : place(3) ?? place(OFF / 2);
  }
  // 电力感应塔：井正面两角之间、带子旁边 2 格（带北的井在分拣器东边 2 格，带南的在西边 2 格）；
  // 背靠背两排井的缝里（带北那台东边 6 格、往北 3 格：前后两台井都在 7.96 格内）；站北、站南 5 格
  const cands = [{ x: 2, y: 5 }, { x: 0, y: -5 }];
  for (const s of slots) {
    cands.push(s.side === 'up' ? { x: s.x + 2, y: s.by + 2 } : { x: s.x - 2, y: s.by - 2 });
    if (s.side === 'up') cands.push({ x: s.x + 6, y: s.by + OFF + 3 });
  }
  const { cover, link } = powerReach('tesla');
  const got = greedy(targets.map(scale), cands.map(scale), [], cover, link);
  return got && { towers: got.map((i) => cands[i]), subs: [] };
}

const powerTargets = (o) => [...(o.station ? [{ x: 0, y: 0 }] : []), ...(o.spray ? [{ x: COATER_X, y: 0 }] : [])];

/** 一张图的外框（宽、高），和出图时平移、裁边的算法一样。井东西各 6 格；带北的井往南（正面）6 格、往北 4 格，带南的反过来 */
function extent(g, keep, pw, o, lastTo = null) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const at = (x, y, w, s, n = s) => {
    x0 = Math.min(x0, Math.floor(x) - w);
    y0 = Math.min(y0, Math.floor(y) - s);
    x1 = Math.max(x1, Math.ceil(x) + w);
    y1 = Math.max(y1, Math.ceil(y) + n);
  };
  if (o.station) at(0, 0, 3, 3);
  for (const [x, y] of beltPath(g.rows, g.xL, g.xR, lastTo)) at(x, y, 0, 0);
  if (o.spray) for (const [x, y] of PRO_PATH) at(x, y, 0, 0);
  for (const s of keep) {
    if (s.side === 'up') at(s.x, s.y, 6, 6, 4);
    else at(s.x, s.y, 6, 4, 6);
  }
  for (const t of pw.towers) at(t.x, t.y, 0, 0);
  for (const t of pw.subs) at(t.x, t.y, 3, 3);
  return { width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 };
}

/** 一张图放 n 台：挑带子条数、每条带的位数，装得下 n 台、在上限以内、外接 16:9 框最小的 */
function sizeFor(n, o) {
  let best = null;
  const none = { towers: [], subs: [] };
  for (let rows = 1; rows <= MAX_ROWS; rows++) {
    // 图高只看几条带（井距只管东西）；供电只会让图更高、能进的带更少、最窄的格更宽，按不放供电的高度算井距只会更稳
    const h0 = extent(grid(rows, 1, 15), grid(rows, 1, 15).slots, none, o).height;
    if (o.maxHeight != null && h0 > o.maxHeight) break; // 带子再多只会更长
    const ratio = ratioOf(o, h0);
    const p = pitchAt(ratio, o.power);
    for (let m = 1; m <= maxM(p); m++) {
      const g = grid(rows, m, p);
      if (g.slots.length < n) continue;
      const e0 = extent(g, g.slots, none, o);
      if (o.maxWidth != null && e0.width > o.maxWidth) break;
      if (o.maxAspect != null && e0.width > e0.height * o.maxAspect + 1e-9) break;
      if (o.maxAspect != null && e0.height > e0.width * o.maxAspect + 1e-9) continue;
      const pw = placePower(g.slots, o, powerTargets(o), p);
      if (!pw) continue;
      const e = extent(g, g.slots, pw, o);
      if (!fits(e, o)) continue;
      const box = Math.max(e.width / 16, e.height / 9);
      if (!best || box < best.box - 1e-9) best = { rows, m, p, ratio, box };
      break;
    }
  }
  return best;
}

/** 填了几排 × 几列：一条带两排，单数排时最后一条带只留带南那排。返回 { rows 带子条数, m, p, ratio, g, keep, pw }，供电放不下返回 null */
function gridSize({ cols, rows }, o) {
  const lanes = Math.ceil(rows / 2);
  const ratio = ratioOf(o);
  const p = pitchAt(ratio, o.power);
  const g = grid(lanes, cols, p);
  const keep = g.slots.filter((s) => !(rows % 2 && s.r === lanes - 1 && s.side === 'up'));
  const pw = placePower(keep, o, powerTargets(o), p);
  return pw && { rows: lanes, m: cols, p, ratio, g, keep, pw };
}

/**
 * 蓝图生成器画图用的模型（字段同弹射器阵列的 ejectorModel）：井按排（同一个 y）一组、字母 A，
 * 分拣器从带子那格取料送进井，供电设施、物流站、火箭带、增产剂带和喷涂机
 */
export function siloModel(r) {
  const B = r.bp.buildings;
  const P = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });
  const isBelt = (b) => b && b.itemId >= 2001 && b.itemId <= 2003;
  const byY = new Map();
  for (const e of B.filter((b) => b.itemId === SILO)) {
    const p = P(e);
    if (!byY.has(p.y)) byY.set(p.y, { xs: [], yaw: Math.round(e.yaw[0]) });
    byY.get(p.y).xs.push(p.x);
  }
  // 井的框：东西 12 格；带北的井（朝南）往南 6、往北 3 格，带南的反过来
  const rows = [...byY]
    .sort((a, b) => a[0] - b[0])
    .map(([cy, { xs, yaw }]) => ({ cy, groups: [{ id: `s${cy}`, letter: 'A', item: '小型运载火箭', factory: '垂直发射井', kind: 'silo', count: xs.length, centers: xs.sort((a, b) => a - b), below: yaw === 180 ? 6 : 3, above: yaw === 180 ? 3 : 6 }] }));
  const sorters = B.filter((b) => b.itemId >= 2011 && b.itemId <= 2014).map((s) => ({ x: s.localOffset[0].x, y0: s.localOffset[1].y, y1: s.localOffset[0].y, io: 'in', itemId: ROCKET, factoryItem: '小型运载火箭', len: s.parameters?.length ?? 1 }));
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const pro = PRO[r.spray];
  const routes = B.filter((b) => isBelt(b) && b.inputObjIdx === (st?.index ?? -1)).map((h) => {
    const cells = [];
    for (let b = h; isBelt(b); b = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null) cells.push([P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))]);
    return { itemId: !st ? h.parameters.iconId : h.inputFromSlot === PRO_SLOT ? pro : ROCKET, cells, inPort: !st, outPort: false };
  });
  const sub = r.power === 'substation';
  const reach = powerReach(sub ? 'substation' : 'tesla');
  return {
    width: r.width,
    height: r.height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items: { [ROCKET]: { name: '小型运载火箭', letter: 'r', rate: r.silos * r.per }, ...(pro ? { [pro]: { name: SPRAY[r.spray].name, letter: 'p', rate: r.proPerMin } } : {}) },
    segments: [],
    legs: [],
    sorters,
    power: r.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: B.filter((b) => b.itemId === (sub ? SUB : TESLA)).map(P) } : null,
    stations: st ? [P(st)] : [],
    stubs: [],
    routes,
    devices: B.filter((b) => b.itemId === COATER).map((b) => ({ ...P(b), kind: 'coater', yaw: b.yaw[0] })),
    streets: [],
    trunk: null,
  };
}

/**
 * 垂直发射井阵列。rate 每分钟要发射的小型运载火箭；选项见 DEFAULTS（spray 喷的增产剂 0~3、belt 1~3、sorter 分拣器 ID、
 * station 'ils' | 'pls' | ''、pile 站出货叠几层 1~4、power 'substation' | 'tesla' | ''、zone 建设纬度（gamedata 的 LAT_ZONES 的 key 或 latZone() 的结果）、
 * warper 星际站放翘曲器格、maxWidth / maxHeight / maxAspect 上限）。独立检查按返回的 narrow 查窄格。
 * 给了 grid = { cols, rows } 就不看 rate：正好 rows 排、每排 cols 台。
 * 一张图（一条带）放不下就分几份粘贴：返回其中一份。
 */
export function siloArray(rate, opts = {}) {
  const o = optionsOf(DEFAULTS, opts);
  o.zone = zoneOpt(o.zone);
  o.maxHeight = Math.min(o.maxHeight ?? Infinity, o.zone.rows);
  o.maxWidth = Math.min(o.maxWidth ?? Infinity, o.zone.cells);
  const per = perSilo(o.spray);
  const beltMin = BELTS[o.belt].perMin * o.pile;
  const cap = Math.max(1, Math.floor(beltMin / per));
  const fixed = opts.grid ? gridBlock(opts.grid, cap, (b) => gridSize(b, o)) : null;
  if (opts.grid && !fixed) throw new Error('发射井阵列：这几排几列放不下供电设施。');
  const need = fixed ? fixed.need : Math.ceil(rate / per - 1e-9);
  let copies = fixed ? fixed.copies : Math.max(1, Math.ceil(need / cap));
  let n = Math.ceil(need / copies);
  let size = fixed ? fixed.got : sizeFor(n, o);
  while (!size && n > 1) {
    copies++;
    n = Math.ceil(need / copies);
    size = sizeFor(n, o);
  }
  if (!size) {
    const h1 = extent(grid(1, 1, 15), grid(1, 1, 15).slots, { towers: [], subs: [] }, o).height;
    if (h1 > o.zone.rows) throw new Error(`发射井阵列在「建设纬度」${o.zone.name}放不下：一排井连带子就有 ${h1} 格高，那里的纬度带只有 ${o.zone.rows} 格`);
    throw new Error('发射井阵列：宽度、长度上限太小，一台都放不下');
  }
  const { rows, m, p, ratio } = size;
  const g = size.g ?? grid(rows, m, p);
  const extra = powerTargets(o);
  // 多出来的井位：顺着带子从末端往回空出来，供电重新放，空到刚好还够 n 台为止（二分找最多能空几个）。
  // 最后一条带上最先到的那个位留到最后才空（它撑着图的上沿）；带子截到最后一条带上最后一个分拣器再往前 TAIL 格
  const lastRow = rows - 1;
  const lastEast = lastRow % 2 === 0;
  const along = (s) => s.r * 100000 + (s.r % 2 === 0 ? s.bx : -s.bx);
  const order = g.slots.map((s, i) => i).sort((a, b) => along(g.slots[b]) - along(g.slots[a]));
  const top = order.filter((i) => g.slots[i].r === lastRow).at(-1);
  order.splice(order.indexOf(top), 1);
  order.push(top);
  const lastToOf = (k) => {
    const xs = k.filter((s) => s.r === lastRow).map((s) => s.bx);
    return k.length < g.slots.length && xs.length ? (lastEast ? Math.max(...xs) + TAIL : Math.min(...xs) - TAIL) : null;
  };
  const trial = (cut) => {
    const drop = new Set(order.slice(0, cut));
    const k = g.slots.filter((s, i) => !drop.has(i));
    const pw = placePower(k, o, extra, p);
    return pw && k.length >= n && fits(extent(g, k, pw, o, lastToOf(k)), o) ? { keep: k, pw } : null;
  };
  let best = size.keep ? size : trial(0);
  let lo = 0;
  let hi = size.keep ? 0 : Math.max(0, g.slots.length - n);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const t = trial(mid);
    if (t) {
      best = t;
      lo = mid;
    } else hi = mid - 1;
  }
  const { keep, pw } = best;
  const lastTo = lastToOf(keep);

  // ---------- 记录 ----------
  const { B, add, base, station, spray, chain: chainFrom } = records(o);
  // 物流站：小型运载火箭（本地、星际都需求）10 号口送出，喷增产剂时增产剂需求、8 号口送出，星际站可再放一格翘曲器
  const st = station(ROCKET, PORT.slot, PRO_SLOT);
  const belt = BELTS[o.belt];
  const path = beltPath(rows, g.xL, g.xR, lastTo);
  const list = chainFrom(st, path, PORT.slot, ROCKET);
  const beltAt = new Map(path.map(([x, y], i) => [`${x},${y}`, list[i]]));
  spray(st);
  // 井、分拣器
  let silos = 0;
  keep.forEach((s) => {
    const bt = beltAt.get(`${s.bx},${s.by}`);
    if (!bt) throw new Error(`发射井阵列：(${s.bx},${s.by}) 没有带子`);
    const e = add(base(SILO, 74, s.x, s.y, s.yaw));
    silos++;
    const dir = s.side === 'up' ? 1 : -1;
    const sorter = feedSorter(o, SORTER.len, per);
    const so = add(base(sorter, SORTER_MODEL[sorter], s.bx, s.by, s.side === 'up' ? 0 : 180));
    so.localOffset = [
      { x: s.bx, y: s.by, z: -0.0007 },
      { x: s.bx, y: s.by + dir * SORTER.reach, z: -0.0098 },
    ];
    so.parameters = { length: SORTER.len };
    Object.assign(so, { inputObjIdx: bt.index, inputFromSlot: -1, inputToSlot: 1, outputObjIdx: e.index, outputToSlot: 0, outputFromSlot: 0 });
  });
  for (const t of pw.towers) add(base(TESLA, 44, t.x, t.y));
  for (const t of pw.subs) add(base(SUB, 68, t.x, t.y));

  // ---------- 平移到从 0 开始、外框 ----------
  const ext = extent(g, keep, pw, o, lastTo);
  for (const b of B) for (const q of b.localOffset) { q.x -= ext.x0; q.y -= ext.y0; }
  const { width, height } = ext;
  const subs = pw.subs.length;
  const s = SPRAY[o.spray];
  const peak = silos * per;
  const workMW = silos * WORK_MW * s.power;
  const proPerMin = o.spray ? peak / SPRAYS[o.spray] : 0;
  const bp = {
    header: {
      layout: 10,
      icons: [SILO, ROCKET, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `发射井阵列 ${silos} 台`,
      desc: `${width}×${height} 格；垂直发射井 ${silos} 台，小型运载火箭${o.spray ? `喷${s.name}` : '不喷'}，全开每分钟 ${Math.round(peak)} 枚；全开用电约 ${Math.round(workMW)} MW。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const stName = o.station === 'pls' ? '行星内物流站' : '星际物流站';
  const notes = !st ? beltNotes(copies) : [
    `每台发射井按每分钟 ${per} 枚算（${o.spray ? `火箭喷了${s.name}，加速 ${Math.round((s.speed - 1) * 100)}%` : '火箭不喷增产剂'}）；戴森球上有还没造完的节点才发射，造完了就停。`,
    `一条${belt.name}、物流站出货叠 ${o.pile} 层，每分钟运 ${beltMin} 枚，一张图最多 ${cap} 台。`,
    o.spray
      ? `${stName}需求小型运载火箭和${s.name}（${o.station === 'pls' ? '本地' : '本地、星际都是'}），站口后面那台喷涂机给火箭喷上，增产剂每分钟约 ${+proPerMin.toFixed(1)} 个。`
      : `${stName}需求小型运载火箭（${o.station === 'pls' ? '本地' : '本地、星际都是'}）。`,
    o.power === 'substation'
      ? rows > 1 ? '卫星配电站放在背靠背两排井中间的缝里，只管分电，要接到你的电网上。' : '卫星配电站放在同一排两台井中间，只管分电，要接到你的电网上。'
      : o.power ? '电力感应塔只管分电，要接到你的电网上。' : '没放供电设施，要自己接电。',
    zoneNote('垂直发射井', p, height, o.zone),
    `用电：全开约 ${Math.round(workMW)} MW（每台 ${+(WORK_MW * s.power).toFixed(1)} MW），待机每台 ${IDLE_MW * 1000} kW。`,
  ];
  if (o.station && copies > 1) notes.unshift(`要 ${need} 台，分 ${copies} 份粘贴，每份 ${silos} 台。`);
  const legend = !st ? '' : [
    '图中 A 是垂直发射井（先画成方块），一条火箭带从物流站出来蛇形走完，带子两边的井正面朝带子，每台一个分拣器取料',
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
    o.spray ? '站口后面的菱形是喷涂机，增产剂带从站南边绕过来、坡上第 1 层接到它背后（在 L2、L3 查看）' : '',
  ].filter(Boolean).join('；') + '。';
  return { str: toStr(bp), bp, width, height, silos, subs, towers: pw.towers.length, copies, need, per, rows, m, pitch: p, zone: o.zone.key, narrow: ratio, notes, legend, workMW, proPerMin, spray: o.spray, power: o.power, station: o.station, sorter: o.sorter, cap };
}
