// 能量枢纽阵列（放电）：一座物流站送满的蓄电器、收空的，能量枢纽一排排放电，按要多少 MW 铺正好的台数。
// 参考用户给的「360 MW 枢纽启动阵列」（作者 Ambush_Bug，out/exp-tab/ref/hub-360mw.txt：8 台围一座行星内物流站，站需求蓄电器（满）、
// 供应蓄电器）；用户 2026/12/05：「原图做的一般,不好看,传送带很乱,你整理一下,然后让它可拓展」——排法是这里重新定的，接口、数据照原图和游戏：
//   能量枢纽（模型 45）：顶上 9.31 格见方、离地 5.6~9.7 m，主体 6.21 格见方、0~10.6 m；四面各一个口（朝向 0：北 0、东 1、南 2、西 3），
//   插口那节带子离中心 2 格（原图）。放电 54 MW（游戏数据 exchangeEnergyPerTick 900000），一个满蓄电器 540 MJ 放 10 秒，每台每分钟 6 个进 6 个出。
//   能量枢纽自己是电线杆（连接长度 15.5 m），一排里、排和排之间都隔 10 格左右，自己连成网；只给物流站补一座电力感应塔（卫星配电站）。
//
// 排法（同射线接收站阵列的路子，带子不交叉）：
//   能量枢纽一排排，排和排南北隔 10 格（顶上 9.31 格），东西隔 p 格（顶上 9.31 ÷ 那一片最窄的格宽：赤道、中纬、高纬 11，极地 12）。两排之间走一条东西向的带，
//   满蓄电器带和空蓄电器带交替：第 0 排南边是满带、北边是空带，第 1 排反过来（满带在北），第 2 排又满带在南……相邻两排共用中间那条带。
//   每台能量枢纽从西口（3 号）进满的：满带在它西边 4 格那列骑一台四向分流器，分一截带子拐到这排的高度、往东 2 格插进西口；
//   从东口（1 号）出空的：往东 2 格拐向空带那边，并进空带。进、出两截都在两台之间的空当里，各走各的列。
//   物流站在西南角（站中心是原点）：最下面那条满带从站东面中间的口（10 号）往东走，上面还有满带时走到东头拐上去成一条竖带，
//   每到一条满带骑一台分流器往西分出去；空带都往西流，在站正北那一列（x = 0）并成一条竖带往南，进站北面中间的口（1 号）。
//   空蓄电器一个一个出来不能叠，一条带的速度就是一张图的上限（极速带每分钟 1800 个，300 台），多了分几份。
//   纬度同发射井、射线接收站阵列跟左栏「建设纬度」（图高、宽不超过那一片的纬度带）。
import { toStr } from '../vendor/codec/parser.js';
import { GAME_VERSION } from '../gamedata.js';
import { beltNotes, SUB, TESLA, COATER, PRO, PRO_SLOT, SPRAY, SPRAYS, BELTS, SPLITTER, SLOT, NEAR_SPLIT, optionsOf, fits, singleExtent, records, zoneOpt, zoneNote, network, gridBlock } from './common.js';
import { powerReach } from '../rules/power.js';
import { EXCHANGER_MW_PER, EXCHANGER_PER_MIN, EXCHANGER_WORK_MW, EXCHANGER_IDLE_MW } from './specs.js';

const EXCHANGER = 2209;
const EXCHANGER_MODEL = 45;
const FULL = 2207;
const EMPTY = 2206;

const ROW = 10; // 排距
const firstX = (o) => o.spray ? 14 : 10; // 喷涂时第一台分流器（中心往西 4 格）不能占喷涂机前两格
const EAST = 6; // 最后一列到东边满带竖带
const IN_COL = -4; // 进料那列相对能量枢纽中心
const OUT_COL = 4; // 出料那列
const PORT_D = 2; // 插口那节带子离中心
const TOP = 2 * 4.6554; // 顶上东西宽（格）
const MAX_ROWS = 12;
const maxM = (p) => Math.floor(280 / p) + 1;
const pitchAt = (r) => Math.ceil(TOP / r - 1e-9);
const ratioOf = (o) => o.zone.ew;
const PORT_FULL = { slot: 10, x: 2, y: 0 };
const PORT_EMPTY = { slot: 1, x: 0, y: 2 };
const TOWER_AT = { x: 3, y: -3 };
const SUB_AT = { x: -8, y: 0 };

// 每台放电多少 MW、每分钟进出几个、用电：数在 specs.js（网页后台一开就要）
export const MW_PER = EXCHANGER_MW_PER;
export const PER_MIN = EXCHANGER_PER_MIN;
export const WORK_MW = EXCHANGER_WORK_MW;
export const IDLE_MW = EXCHANGER_IDLE_MW;

const DEFAULTS = { belt: 3, station: 'ils', pile: 4, power: 'tesla', zone: 'equator', warper: false, maxWidth: null, maxHeight: null, maxAspect: null };

/** 第 i 排（从下往上，中心 y = 10i + 5）：满带、空带在哪 */
const rowOf = (i) => {
  const y = ROW * i + 5;
  return i % 2 === 0 ? { y, fullY: y - 5, emptyY: y + 5 } : { y, fullY: y + 5, emptyY: y - 5 };
};
function slotsOf(n, m, p, o) {
  const out = [];
  for (let j = 0; j < n; j++) {
    const i = Math.floor(j / m);
    const k = j % m;
    out.push({ i, k, x: firstX(o) + p * k, ...rowOf(i) });
  }
  return out;
}
function extentOf(slots, p, m, o) {
  const rows = Math.max(...slots.map((s) => s.i)) + 1;
  const xE = firstX(o) + p * (m - 1) + EAST;
  const x0 = o.power === 'substation' ? SUB_AT.x - 3 : -3;
  const top = ROW * rows; // 最上面那条带
  const y0 = o.spray ? -4 : -3;
  return singleExtent({ x0, y0, width: xE - x0 + 1, height: top - y0 + 1, xE, rows }, o, slots.length);
}
function sizeFor(n, o) {
  let best = null;
  for (let m = 1; m <= n; m++) {
    const rows = Math.ceil(n / m);
    if (rows > MAX_ROWS) continue;
    if (rows > 1 && n - (rows - 1) * m < 1) continue;
    const h = ROW * rows + 4;
    if (o.maxHeight != null && h > o.maxHeight) continue;
    const ratio = ratioOf(o, h);
    const p = pitchAt(ratio);
    if (m > maxM(p)) break;
    const e = extentOf(slotsOf(n, m, p, o), p, m, o);
    if (!fits(e, o)) continue;
    const box = Math.max(e.width / 16, e.height / 9);
    if (!best || box < best.box - 1e-9) best = { m, p, ratio, box };
  }
  return best;
}

/**
 * 蓝图生成器画图用的模型（字段同 receiverModel）：能量枢纽按排一组、字母 A；带子按段画（满带、空带，遇分流器、并口断开），
 * 分流器画成设备，供电设施、物流站
 */
export function exchangerModel(r) {
  const B = r.bp.buildings;
  const P = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });
  const isBelt = (b) => b && b.itemId >= 2001 && b.itemId <= 2003;
  const byY = new Map();
  for (const e of B.filter((b) => b.itemId === EXCHANGER)) {
    const p = P(e);
    if (!byY.has(p.y)) byY.set(p.y, []);
    byY.get(p.y).push(p.x);
  }
  const rows = [...byY]
    .sort((a, b) => a[0] - b[0])
    .map(([cy, xs]) => ({ cy, groups: [{ id: `e${cy}`, letter: 'A', item: '蓄电器（满）', factory: '能量枢纽', kind: 'exchanger', count: xs.length, centers: xs.sort((a, b) => a - b), below: 4, above: 4 }] }));
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const pro = PRO[r.spray];
  const itemOf = (head) => {
    if (st && head.inputObjIdx === st.index && head.inputFromSlot === PRO_SLOT) return pro;
    if (head.parameters?.iconId) return head.parameters.iconId;
    const from = head.inputObjIdx >= 0 ? B[head.inputObjIdx] : null;
    return from === st || from?.itemId === SPLITTER ? FULL : EMPTY;
  };
  const routes = [];
  for (const head of B.filter((b) => isBelt(b) && !isBelt(B[b.inputObjIdx]))) {
    const cells = [];
    const push = (b) => {
      const c = [P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))];
      const last = cells.at(-1);
      if (!last || last[0] !== c[0] || last[1] !== c[1] || last[2] !== c[2]) cells.push(c);
    };
    let outPort = false;
    for (let b = head; b; ) {
      push(b);
      if (b.outputObjIdx < 0 && b.parameters?.iconId === EMPTY) outPort = true;
      const n = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null;
      if (!isBelt(n)) break;
      if (n.inputObjIdx !== b.index) {
        push(n);
        break;
      }
      b = n;
    }
    routes.push({ itemId: itemOf(head), cells, inPort: head.inputObjIdx < 0 && !!head.parameters?.iconId, outPort });
  }
  const sub = r.power === 'substation';
  const reach = powerReach(sub ? 'substation' : 'tesla');
  return {
    width: r.width,
    height: r.height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items: { [FULL]: { name: '蓄电器（满）', letter: 'f', rate: r.fullPerMin }, [EMPTY]: { name: '蓄电器', letter: 'e', rate: r.fullPerMin }, ...(pro ? { [pro]: { name: SPRAY[r.spray].name, letter: 'p', rate: r.proPerMin } } : {}) },
    segments: [],
    legs: [],
    sorters: [],
    power: r.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: B.filter((b) => b.itemId === (sub ? SUB : TESLA)).map(P) } : null,
    stations: st ? [P(st)] : [],
    stubs: [],
    routes,
    devices: B.filter((b) => b.itemId === SPLITTER || b.itemId === COATER).map((b) => ({ ...P(b), kind: b.itemId === COATER ? 'coater' : 'splitter', yaw: b.yaw[0] })),
    streets: [],
    trunk: null,
  };
}

/**
 * 能量枢纽阵列（放电）。mw 要多少 MW；选项见 DEFAULTS（belt、station 'ils' | 'pls' | ''、pile 站出货叠几层、power 'substation' | 'tesla' | ''（只给物流站）、
 * zone 建设纬度（LAT_ZONES 的 key 或 latZone() 的结果）、warper、maxWidth / maxHeight / maxAspect）。一条空蓄电器带运不过来就分几份粘贴：返回其中一份。
 * 给了 grid = { cols, rows } 就不看 mw：正好 rows 排、每排 cols 台。
 */
export function exchangerArray(mw, opts = {}) {
  const o = optionsOf(DEFAULTS, opts);
  if (!o.station && !o.spray) o.power = '';
  // 增产点随蓄电器保留，放电加快，收空蓄电器的单层带也要跟得上。
  const per = MW_PER * SPRAY[o.spray].speed;
  const perMin = PER_MIN * SPRAY[o.spray].speed;
  o.zone = zoneOpt(o.zone);
  o.maxHeight = Math.min(o.maxHeight ?? Infinity, o.zone.rows);
  o.maxWidth = Math.min(o.maxWidth ?? Infinity, o.zone.cells);
  const belt = BELTS[o.belt];
  const cap = Math.max(1, Math.floor(belt.perMin / perMin + 1e-9));
  const fixed = opts.grid ? gridBlock(opts.grid, cap, ({ cols }) => ({ m: cols, p: pitchAt(ratioOf(o)), ratio: ratioOf(o) })) : null;
  const need = fixed ? fixed.need : Math.max(1, Math.ceil(mw / per - 1e-9));
  let copies = fixed ? fixed.copies : Math.max(1, Math.ceil(need / cap));
  let n = Math.ceil(need / copies);
  let size = fixed ? fixed.got : sizeFor(n, o);
  while (!size && n > 1) {
    copies++;
    n = Math.ceil(need / copies);
    size = sizeFor(n, o);
  }
  if (!size) throw new Error('能量枢纽阵列：宽度、长度上限太小，一台都放不下');
  const { m, p, ratio } = size;
  const slots = slotsOf(n, m, p, o);
  const ext = extentOf(slots, p, m, o);
  const { xE } = ext;

  // ---------- 记录 ----------
  const rec = records(o);
  const { B, add, base, station } = rec;
  // 物流站：蓄电器（满）需求、10 号口送出；蓄电器（空的）供应、1 号口收进来；星际站可再放一格翘曲器
  const st = station(FULL, PORT_FULL.slot, PRO_SLOT);
  if (st) {
    const params = st.parameters;
    const free = params.storage.findIndex((s, i) => !s.itemId && !(o.warper && i === params.storage.length - 1));
    params.storage[free] = { itemId: EMPTY, localRole: 1, remoteRole: 1, max: o.station === 'pls' ? 5000 : 10000, lockAmount: 0 };
    params.slots[PORT_EMPTY.slot] = { dir: 2, storageIdx: free + 1 };
  }
  const { run, into, outOf, track, lay, mergeSlots } = network(rec, belt);

  for (const s of slots) {
    s.ex = add(base(EXCHANGER, EXCHANGER_MODEL, s.x, s.y));
    s.ex.parameters = { mode: -1 }; // 放电
  }

  // 满带：每条（y）上哪几列骑分流器（这一列往北、往南的能量枢纽）
  const fullLines = new Map();
  for (const s of slots) {
    const cx = s.x + IN_COL;
    if (!fullLines.has(s.fullY)) fullLines.set(s.fullY, new Map());
    const cols = fullLines.get(s.fullY);
    if (!cols.has(cx)) cols.set(cx, []);
    cols.get(cx).push(s);
  }
  const fullYs = [...fullLines.keys()].sort((a, b) => a - b);
  const topFull = fullYs.at(-1);
  const fullCols = (y) => [...(fullLines.get(y)?.keys() ?? [])].sort((a, b) => a - b);
  // 一串满带：最下面那条（y = 0，从站口往东）→ 上面还有满带时走到东头拐上去 → 东边竖带（中间每条满带骑一台分流器）→ 最上面那条往西
  const more = fullYs.length > 1;
  const spine = track('x', 0, PORT_FULL.x, more ? xE : Math.max(...fullCols(0)), fullCols(0), SLOT.W, SLOT.E);
  if (more) {
    spine.push(...track('y', xE, 1, topFull, fullYs.slice(1, -1), SLOT.S, SLOT.N));
    spine.push(...track('x', topFull, xE - 1, Math.min(...fullCols(topFull)), fullCols(topFull), SLOT.E, SLOT.W));
  }
  const splits = lay(spine, st ? { obj: st, slot: PORT_FULL.slot } : { item: FULL });
  for (const t of splits.filter((mm) => mm.at[0] === xE)) {
    const y = t.at[1];
    const cols = fullCols(y);
    splits.push(...lay(track('x', y, xE, Math.min(...cols), [xE, ...cols], SLOT.E, SLOT.W).slice(1), { obj: t.obj, slot: SLOT.W }));
  }
  // 每台骑在满带上的分流器往北、往南分一截，拐到那排的高度、往东插进能量枢纽的西口
  for (const mm of splits) {
    const [x, y] = mm.at;
    for (const s of fullLines.get(y)?.get(x) ?? []) {
      const d = s.y > y ? 1 : -1;
      const pts = [...[...NEAR_SPLIT].reverse().map(([dd, z]) => [x, y + d * dd, z])];
      for (let v = y + 2 * d; d > 0 ? v <= s.y : v >= s.y; v += d) pts.push([x, v, 0]);
      for (let v = x + 1; v <= s.x - PORT_D; v++) pts.push([v, s.y, 0]);
      const list = run(pts, 90);
      outOf(list, mm.obj, d > 0 ? SLOT.N : SLOT.S);
      into(list, s.ex, SLOT.W);
    }
  }

  // 空带：每条（y）从最东那台的出料列往西流到 x = 1，并进 x = 0 那条往南的竖带；最上面那条直接拐下去，竖带进站北口
  const emptyLines = new Map();
  for (const s of slots) emptyLines.set(s.emptyY, Math.max(emptyLines.get(s.emptyY) ?? -Infinity, s.x + OUT_COL));
  const emptyYs = [...emptyLines.keys()].sort((a, b) => a - b);
  const topEmpty = emptyYs.at(-1);
  const cellAt = new Map();
  const topPts = [];
  for (let x = emptyLines.get(topEmpty); x >= 0; x--) topPts.push([x, topEmpty, 0]);
  for (let y = topEmpty - 1; y >= PORT_EMPTY.y; y--) topPts.push([0, y, 0]);
  const down = run(topPts, 180);
  if (st) into(down, st, PORT_EMPTY.slot);
  else down.at(-1).parameters = { iconId: EMPTY, count: 0 };
  down.forEach((b, i) => cellAt.set(`${topPts[i][0]},${topPts[i][1]}`, b));
  for (const y of emptyYs.slice(0, -1)) {
    const pts = [];
    for (let x = emptyLines.get(y); x >= 1; x--) pts.push([x, y, 0]);
    const list = run(pts, 270);
    list.forEach((b, i) => cellAt.set(`${pts[i][0]},${pts[i][1]}`, b));
    Object.assign(list.at(-1), { outputObjIdx: cellAt.get(`0,${y}`).index, outputToSlot: 1 });
  }
  // 能量枢纽东口出空蓄电器：往东 2 格拐向空带，并进空带那一格
  for (const s of slots) {
    const d = s.emptyY > s.y ? 1 : -1;
    const cx = s.x + OUT_COL;
    const pts = [];
    for (let v = s.x + PORT_D; v <= cx; v++) pts.push([v, s.y, 0]);
    for (let v = s.y + d; d > 0 ? v < s.emptyY : v > s.emptyY; v += d) pts.push([cx, v, 0]);
    const list = run(pts, d > 0 ? 0 : 180);
    outOf(list, s.ex, SLOT.E);
    Object.assign(list.at(-1), { outputObjIdx: cellAt.get(`${cx},${s.emptyY}`).index, outputToSlot: 1 });
  }
  mergeSlots();
  rec.spray(st);

  // 供电：只管物流站（能量枢纽自己连成网，电力感应塔离最近那台 13 格以内能连上）
  const towers = o.power === 'tesla' ? [TOWER_AT] : [];
  const subs = o.power === 'substation' ? [SUB_AT] : [];
  for (const t of towers) add(base(TESLA, 44, t.x, t.y));
  for (const t of subs) add(base(SUB, 68, t.x, t.y));

  // ---------- 平移到从 0 开始 ----------
  for (const b of B) for (const q of b.localOffset) { q.x -= ext.x0; q.y -= ext.y0; }
  const { width, height } = ext;
  const units = slots.length;
  const totalMW = units * per;
  const fullPerMin = units * perMin;
  const bp = {
    header: {
      layout: 10,
      icons: [EXCHANGER, FULL, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `能量枢纽阵列 ${units} 台`,
      desc: `${width}×${height} 格；能量枢纽 ${units} 台放电，满负荷 ${totalMW} MW，每分钟用 ${fullPerMin} 个满的蓄电器。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const notes = !st ? beltNotes(copies) : o.spray ? [`发电 ${totalMW} MW`] : [
    `每台能量枢纽放电 ${MW_PER} MW，一个满的蓄电器（540 MJ）放 10 秒；${units} 台满负荷 ${totalMW} MW，每分钟进 ${fullPerMin} 个满的、出 ${fullPerMin} 个空的。用电少的时候放得慢，蓄电器用得也少。`,
    `空蓄电器一个一个出来不能叠，一条${belt.name}每分钟运 ${belt.perMin} 个，一张图最多 ${cap} 台。`,
    o.station === 'pls' ? '行星内物流站需求蓄电器（满）、供应空的蓄电器（本地）。' : '星际物流站需求蓄电器（满）、供应空的蓄电器（本地、星际都是），能从别的星球运满的来。',
    o.power === 'substation' ? '能量枢纽自己连成电网（连接长度 15.5 m），卫星配电站只给物流站供电，整片挨着你的电网贴上就接上。'
      : o.power ? '能量枢纽自己连成电网（连接长度 15.5 m），电力感应塔只给物流站供电，整片挨着你的电网贴上就接上。' : '能量枢纽自己连成电网（连接长度 15.5 m）；没放供电设施，物流站要自己接电。',
    zoneNote('能量枢纽', p, height, o.zone),
  ];
  if (st && copies > 1) notes.unshift(`要 ${need} 台，分 ${copies} 份粘贴，每份 ${units} 台。`);
  const legend = !st ? '' : [
    '图中 A 是能量枢纽（先画成方块），满蓄电器带从物流站出来，每台西边一列骑一台四向分流器分过去、插进西口，东口出空蓄电器，空带往西并成一条回站',
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
  ].filter(Boolean).join('；') + '。';
  return { str: toStr(bp), bp, width, height, units, exchangers: units, splitters: B.filter((b) => b.itemId === SPLITTER).length, subs: subs.length, towers: towers.length, copies, need, rows: ext.rows, m, pitch: p, zone: o.zone.key, narrow: ratio, notes, legend, totalMW, fullPerMin, cap, power: o.power, station: o.station, sorter: o.sorter, spray: o.spray, proPerMin: o.spray ? fullPerMin / SPRAYS[o.spray] : 0, workMW: 0, per, peak: totalMW };
}
