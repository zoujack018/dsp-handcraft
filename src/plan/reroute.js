// 后处理重走（routeOptions.reroute，默认关）：落地、喷涂机、增产剂带、集装机都放完以后、放供电之前（plan/finish-one.js 的 finishTail），
// 别的都不动，把每条带上两个固定格之间的那几截（段间高架、站的接线、出入口的接线）拆了重走。
// 默认只重走最后挑中的那张，哪一项都不比原来差才换上（plan/frame.js 的 planFrame，守门是 rerouteWorse）。
//
// 每截在（格、高度档 h、朝向）上做 A*：h = 0 地面、1 半层、2 第 1 层……（z = h / 2，game-rules 第 38 条）。代价：
//   水平走一格 1 + a[h′]；高度变一档 tau，一格变两档（陡坡，要超级磁场）另加 steep；拐弯 turn，变高同时拐弯另加 slopeTurn；
//   原地竖直升降每层 2·tau + lift 加那一节带子，只在直行的格子里做（坡越缓越好，game-rules 第 6 条）；叠格另加 over，相遇再加 meet；
//   外框（固定的东西加原来的接线围成的框）外每格另加 outer，每往外撑一列（行）另加那一边的长度 × exit；
//   外框以内、固定的东西围成的框以外：外框最外一圈每格另加 ring（往里收）。
//   不用原地升降（route.js 的 noLift）时一格最多变一档、不原地升降。
// 固定格：地面段（trim 把段两头超出首尾分拣器的那几格并进相邻那截）、站口和站身边那格、边缘出入口那格；
//   经过集装机、喷涂机的截，侧边总线、喷涂窗口、接仓的截整截不动。挡路的见「二、网格」。
// 排法：原来长的先排，一截截拆了重走，整体重排 passes 遍（哪一遍谁都没变就停）；找不到路的截留着原来那条（它的格子一直空着）。
//   每截当场验收（gate，守门最后一次开）：新路换上以后全图相遇（守门的口径）会超过进门时的数，这条新路不收，留着现在那条。
// 原料接线可以换站口（resource，见 prepare），只有一段、全是取料口的原料带可以整段掉头（flip，同 stations.js）；
// 供电设施位重走前先选（L.powerReserve），放供电时现选的要往外加地、而这一组原样还能用，就用这一组。
import { chainTiles } from '../model/layout.js';
import { sprayGuards } from './layout/elevation.js';
import { portRays, zoneEw } from './layout/shared.js';
import { cropToContent, stationSlots } from './stations.js';
import { STATION_PORTS } from '../rules/station.js';
import { placePower } from './power.js';
import { powerCells, realItem, diskReach } from '../gamedata.js';
import { inDiskBand } from '../rules/power.js';
import { slopesCross } from '../rules/belts.js';
import { WORK } from './work.js';

/**
 * 代价和开关（routeOptions.reroute 为 true 时用这些；写成对象的按它覆盖，ro.rrTau 这种也认，见 rerouteOptions）。代价见文件开头，
 * a 按高度档（按示范图校的，超出的每档加 2）；newSlot：原料接线换到一座还没存这种原料的站另加；passes 拆了重走几遍；
 * maxH 最高几档（12 = 第 6 层）；budget 每次 A* 最多出堆几次；pad 布局四周多给几格绕路；power 先选供电设施位；resource、flip、trim 见文件开头；
 * mode：'pick' 只重走最后挑中的那张，'all' 每个候选都重走、重走后的代价参与挑选；repair：「五、相遇修补」（守门哪几次做见 planFrame）；
 * gate：每截当场验收（逐截循环前的 admit：新路会让全图相遇超过进门时的数就不收），开了就用不着相遇修补；
 * tries：守门最多试几次（planFrame：前三次不验收，第四次验收）
 */
export const REROUTE = { a: [0, 0.8, 0.4, 2, 4], tau: 3, steep: 1.5, lift: 6, turn: 5, slopeTurn: 0.5, over: 1, meet: 2, outer: 2, ring: 0.5, exit: 1, newSlot: 2, passes: 3, maxH: 12, budget: 40000, pad: 4, resource: true, flip: true, power: true, trim: true, mode: 'pick', repair: true, gate: false, tries: 4 };
const KEYS = Object.keys(REROUTE);

/** routeOptions → 重走的参数；没开时 null。ro.reroute 可以是 true 或参数对象，ro.rrXxx（如 ro.rrTau=2）也认 */
export function rerouteOptions(ro) {
  if (!ro?.reroute) return null;
  const o = { ...REROUTE, a: REROUTE.a.slice() };
  const src = typeof ro.reroute === 'object' ? ro.reroute : {};
  for (const k of KEYS) {
    const alt = ro[`rr${k[0].toUpperCase()}${k.slice(1)}`];
    const v = src[k] ?? alt;
    if (v == null) continue;
    if (k === 'a') o.a = (Array.isArray(v) ? v : String(v).split(/[+/]/)).map(Number);
    else if (typeof REROUTE[k] === 'boolean') o[k] = v === true || v === 1 || v === '1' || v === 'true';
    else if (typeof REROUTE[k] === 'string') o[k] = String(v);
    else o[k] = Number(v);
  }
  return o;
}

/** 空中各档里最便宜的代价。查表前与 AIR（第 1..maxH 位）相与，下标必为偶数；零号保留初值 0。 */
export function minAirCosts(maxH, costs) {
  const table = new Float64Array(2 ** (maxH + 1));
  for (let m = 2; m < table.length; m += 2) {
    let v = Infinity;
    for (let h = 1; h <= maxH; h++) if (m & (1 << h) && costs[h] < v) v = costs[h];
    table[m] = v;
  }
  return table;
}

/** 堆按 f 排，f 一样时先出走得远的（g 大的）：同样代价的路很多（地面上曼哈顿距离一样的走法），不这样会把一大片平手的格都出一遍 */
const TIE = 1e-7;
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const back = (d) => (d + 2) & 3;
const dirOf = (dx, dy) => (dx > 0 ? 0 : dy > 0 ? 1 : dx < 0 ? 2 : dy < 0 ? 3 : -1);
/** 朝 d 走（-1：还没定）到相对位置 (dx, dy) 至少拐几次弯：正前方 0，前方或两侧 1，身后 2，正后方 3（同 stations.js 的 minTurns） */
function minTurns(d, dx, dy) {
  if (!dx && !dy) return 0;
  if (d < 0) return dx && dy ? 1 : 0;
  const along = dx * DX[d] + dy * DY[d];
  const side = DX[d] ? dy : dx;
  if (along > 0) return side ? 1 : 0;
  if (along === 0) return 1;
  return side ? 2 : 3;
}

// A* 的工作区（按线程复用）：状态 s = ((格 × HN) + 档) × 4 + 朝向
let G = new Float64Array(0);
let PR = new Int32Array(0);
let ST = new Int32Array(0); // G[s] 是这一次写的（戳）
let CL = new Int32Array(0); // 这一次已经出过堆
let LF = new Uint8Array(0); // 进这个状态的那一步先在上一格原地升降过
let stamp = 0;
let hk = new Float64Array(1024);
let hv = new Int32Array(1024);
// 启发值的地图（见 rerouteBelts 里的 buildMap）：每格地面、空中两层到终点的代价下限，按线程复用
let MD = new Float64Array(0);
let MS = new Int32Array(0); // MD 是这一次写的（戳）
let MC = new Int32Array(0); // 这一次已经定了
let WANT = new Int32Array(0); // 起点四周的格（戳）
let mstamp = 0;
let mk = new Float64Array(1024);
let mv = new Int32Array(1024);
function ensureMap(n) {
  if (MD.length >= n && mstamp < 2e9) return;
  const m = Math.max(n, Math.ceil(MD.length * 1.25));
  MD = new Float64Array(m);
  MS = new Int32Array(m);
  MC = new Int32Array(m);
  WANT = new Int32Array(m);
  mstamp = 0;
}
function ensure(n) {
  if (G.length >= n && stamp < 2e9) return;
  const m = Math.max(n, Math.ceil(G.length * 1.25));
  G = new Float64Array(m);
  PR = new Int32Array(m);
  ST = new Int32Array(m);
  CL = new Int32Array(m);
  LF = new Uint8Array(m);
  stamp = 0;
}

/**
 * 带子的格子按链的顺序列出来（和 chainTiles 逐项一样），同时记下每一截（part）占第几到第几格。
 * 返回 { main, extra, spans: [{ part, i, j }] }，main[i..j) 是这一截的格子
 */
function chainSpans(L, chain) {
  const main = [];
  const spans = [];
  for (const part of chain.parts) {
    const i = main.length;
    if (part.gap != null) {
      // 研究站夹带（layout/belts.js 的 labGaps）那一列，同 chainTiles
      const g = L.labGaps[part.gap];
      for (let y = g.y0; y <= g.y1; y++) main.push([g.x, y, 0]);
    } else if (part.leg != null) {
      const l = L.legs[part.leg];
      if (l.kind === 'in') {
        if (l.stub) main.push(...l.stub);
        if (l.pre) main.push(...l.pre);
        if (!l.direct && l.seam == null) main.push([l.edge, l.py, 0]); // 通到线边的口停在高处（同 chainTiles）
        main.push(...l.cells);
      } else if (l.kind === 'out') {
        main.push(...l.cells);
        if (!l.direct && l.seam == null) main.push([l.edge, l.py, 0]);
        if (l.stub) main.push(...l.stub.slice().reverse());
      } else main.push(...l.cells);
    } else {
      const s = L.segments[part.seg];
      const run = (a, b) => {
        const st = a <= b ? 1 : -1;
        for (let x = a; st > 0 ? x <= b : x >= b; x += st) main.push([x, s.y, 0]);
      };
      if (s.split == null) {
        if (s.dir > 0) run(s.a, s.b);
        else run(s.b, s.a);
      } else if (s.cont === 'L') {
        if (s.split > s.a) run(s.split - 1, s.a);
      } else if (s.cont === 'R') run(s.split, s.b);
    }
    spans.push({ part, i, j: main.length });
  }
  const { extra } = chainTiles(L, chain);
  return { main, extra, spans };
}

/**
 * 后处理重走：直接改 L（各截的格子、站的接线和存储、翻过来的段），最后裁边、重数带子（cropToContent）。
 * ctx：{ opts（rerouteOptions 的结果）, power, powerOptions, maxWidth, maxHeight, slots（物流站的额外格子：keepFree 留增产剂的空格） }。
 * 结果统计记在 L.reroute：{ nets 截数, kept 留着原来的路的, switched 换了站或口的原料接线, flipped 翻过来的段, pops A* 出堆合计,
 *   meets 相遇 [进门时, 重走完, 修补完（修补跑了才有）], reverted 相遇修补退回原来的路的截数, gated 当场验收没收的新路（开了 gate 才有）, ms }
 */
export function rerouteBelts(L, { opts = REROUTE, power = null, powerOptions = null, maxWidth = null, maxHeight = null, slots = null } = {}) {
  const t0 = performance.now();
  // 先选好供电设施位，新路不占（真正的供电在后面另放）。要在裁段之前选，不然塔会放到裁下来的那几格上、这一截就回不去了
  let prePower = null;
  if (power && opts.power) {
    try {
      prePower = placePower(L, power, { ...powerOptions, maxWidth, maxHeight });
      const e = prePower.extend;
      // 没往外加地、全覆盖到的那一组记下来（跟着布局平移，plan/finish-one.js 的 finishTail 用）
      if (!prePower.uncovered && !e.left && !e.right && !e.bottom && !e.top) L.powerReserve = { type: power, nodes: prePower.nodes.map(({ x, y }) => ({ x, y })) };
    } catch {
      prePower = null; // 预选失败（不会）：不预留
    }
  }
  const powMs = performance.now() - t0;
  const noLift = !!L.noLift;
  const DMAX = noLift ? 1 : 2;
  // 接卫星配电站时新路不上 4 层以上（第 8 档）：顶盘（4.18~5.27 层，game-rules 第 38 条）供电放好以前不知道在哪，顶盘以上也去不了
  const MAXH = Math.min(opts.maxH, power === 'substation' ? 8 : 14); // 第 7 层以上不走（OVERPASS_ZMAX：只确认到第 7 层）
  const stations = L.stations || [];
  const edgeStations = L.stationMode === 'edge';

  // 高得离谱的（第 15 层以上，不会有）：不动（档位用 int32 的位记，最多 30 档）。要在下面裁段之前看，裁了就得写回
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    for (const q of [...t.main, ...t.extra.flat()]) if (q[2] > 14.5) return L;
  }
  for (const w of L.proLines || []) for (const q of w.cells) if (q[2] > 14.5) return L;
  // —— 一、要重走的截 ——
  // 每截：start / goal 两个固定格 [x, y]、出发时的朝向（startDir，-1 不限）、只能直走出去（straight，站口）、
  // 进终点时不能从哪个方向来（goalBad：终点后面链接着走的那格）、原来的格子（old，两头固定格之间的，[x, y, h]）、写回的办法
  const nets = [];
  const fixedTiles = []; // 不重走的带子：每条是一串 [x, y, z]，fixedChain 同一下标记它是哪条链（增产剂带每条一个号，排在物品链后面）
  const fixedChain = [];
  const pushFixed = (tiles, chain) => {
    fixedTiles.push(tiles);
    fixedChain.push(chain);
  };
  const chainInfo = L.chains.map((ch, ci) => ({ ch, ci, ...chainSpans(L, ch) }));
  const singles = new Set(); // 只有一段的原料带（能翻）
  for (const { ch } of chainInfo) if (ch.parts.length === 2 && ch.parts[0].leg != null && ch.parts[1].seg != null) singles.add(ch.parts[1].seg);
  const H2 = (z) => Math.round(z * 2);
  const lastOther = (tiles, k) => {
    // tiles[k] 之前最后一个不在同一格的（来路），没有时 null
    for (let j = k - 1; j >= 0; j--) if (tiles[j][0] !== tiles[k][0] || tiles[j][1] !== tiles[k][1]) return tiles[j];
    return null;
  };
  const nextOther = (tiles, k) => {
    for (let j = k + 1; j < tiles.length; j++) if (tiles[j][0] !== tiles[k][0] || tiles[j][1] !== tiles[k][1]) return tiles[j];
    return null;
  };
  const dirFromTo = (a, b) => (a && b ? dirOf(Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])) : -1);
  const portOfLeg = new Map(L.ports.map((p) => [p.leg, p]));
  // 每段被分拣器接的列（段两头超出首尾分拣器的那几格，trim 开着时并进接着它的那截一起重走）
  const tapCols = new Map();
  for (const so of L.sorterList) {
    if (!tapCols.has(so.segId)) tapCols.set(so.segId, new Set());
    tapCols.get(so.segId).add(so.col);
  }
  const trimmable = (sg) => sg && sg.split == null && !sg.sprayGap && (sg.dir === 1 || sg.dir === -1) && tapCols.has(sg.id);
  // 自动集装机那一格和顺着带子前后各一格（集装机前后伸进邻格）不动：哪截带子经过它们就整截不重走，段也不裁到它们
  const pin = new Set();
  for (const p of L.pilers || []) for (const k of [-1, 0, 1]) pin.add(`${p.x + k * p.dx},${p.y + k * p.dy}`);
  // 喷涂机骑的那格和顺着带子前后各两格（game-rules 第 24 条）同样不动；喷涂机所在的链也不翻（翻过来喷涂机就到了取料口后面）
  const pin3 = new Set();
  const coated = new Set();
  for (const c of L.coaters || []) {
    coated.add(c.chain);
    const dx = Math.sign(c.x - c.ix), dy = Math.sign(c.y - c.iy);
    for (let k = -2; k <= 2; k++) pin3.add(`${c.x + k * dx},${c.y + k * dy},${c.z ?? 0}`);
  }
  const pinned = (t) => (t[2] === 0 && pin.has(`${t[0]},${t[1]}`)) || pin3.has(`${t[0]},${t[1]},${t[2]}`);
  for (const info of chainInfo) {
    const { ch, main, extra, spans } = info;
    const keep = new Uint8Array(main.length).fill(1); // 1：这一格不重走（固定）
    for (let si = 0; si < spans.length; si++) {
      const sp = spans[si];
      const { part, i, j } = sp;
      if (part.leg == null) continue;
      const l = L.legs[part.leg];
      if (l.broken || l.spray || l.pre) continue;
      if (l.gap != null) continue; // 研究站夹带接出去的那截照原来的路
      if (l.seam != null) continue; // 通到线边的高架照原来的路（口停在高处，拼的时候从那里过线）
      if (l.bus != null && !l.stub) continue; // 侧边总线整条留着（几条并排走得整齐）
      if (l.kind === 'in' && l.stub && !edgeStations) continue;
      if (l.kind === 'out' && l.stub && !edgeStations) continue;
      const port = portOfLeg.get(l.id);
      let net = null;
      if (l.kind === 'link') {
        if (i < 1 || j >= main.length) continue;
        const s = main[i - 1];
        const g = main[j];
        net = { type: 'link', leg: l, start: s, startDir: dirFromTo(lastOther(main, i - 1), s), goal: g, goalOut: dirFromTo(g, nextOther(main, j)), old: main.slice(i, j) };
      } else if (l.kind === 'in' && l.stub) {
        if (j >= main.length || j - i < 2) continue;
        const pc = main[i]; // 站口那格（站身里）
        const be = main[i + 1]; // 站身边上那格
        const g = main[j];
        net = { type: 'feed', leg: l, port, start: be, startDir: dirFromTo(pc, be), straight: true, portCell: pc, goal: g, goalOut: dirFromTo(g, nextOther(main, j)), old: main.slice(i + 2, j), station: { ...l.station } };
        // 能翻：只有一段、不喷涂、不劈开、段上全是取料口
        const seg = L.segments[ch.parts[1]?.seg];
        if (singles.has(seg?.id) && ch.parts[1].seg === seg.id && !seg.sprayGap && seg.split == null && seg.taps.every((t) => t.io === 'in') && !coated.has(info.ci)) net.flipSeg = seg;
      } else if (l.kind === 'out' && l.stub) {
        if (i < 1 || j - i < 2) continue;
        const s = main[i - 1];
        const be = main[j - 2];
        const pc = main[j - 1];
        net = { type: 'sink', leg: l, port, start: s, startDir: dirFromTo(lastOther(main, i - 1), s), goal: be, goalOut: dirFromTo(be, pc), portCell: pc, old: main.slice(i, j - 2), station: { ...l.station } };
      } else if (l.kind === 'in' && !l.stub) {
        if (l.direct || j >= main.length) continue;
        const pc = main[i]; // 边缘出入口那格（固定）
        const g = main[j];
        const raySide = port && port.x <= (L.width - 1) / 2 ? -1 : 1;
        net = { type: 'edgeIn', leg: l, port, start: pc, startDir: dirOf(-raySide, 0), goal: g, goalOut: dirFromTo(g, nextOther(main, j)), old: main.slice(i + 1, j) };
      } else if (l.kind === 'out' && !l.stub) {
        if (l.direct || i < 1) continue;
        const s = main[i - 1];
        const pc = main[j - 1];
        const raySide = port && port.x <= (L.width - 1) / 2 ? -1 : 1;
        net = { type: 'edgeOut', leg: l, port, start: s, startDir: dirFromTo(lastOther(main, i - 1), s), goal: pc, goalOut: dirOf(raySide, 0), old: main.slice(i, j - 1) };
      }
      if (!net) continue;
      if (net.old.some(pinned)) continue;
      if (opts.trim) {
        // 起点那头：前一截是地面段、起点是它最后一格，最后一根分拣器之后多出来的几格并进这一截（段裁到最后一根分拣器那列）
        const prev = spans[si - 1];
        const sgA = prev && prev.part.seg != null ? L.segments[prev.part.seg] : null;
        if ((net.type === 'link' || net.type === 'sink' || net.type === 'edgeOut') && trimmable(sgA) && main[prev.j - 1] === net.start) {
          const cols = tapCols.get(sgA.id);
          let k = prev.j - 1;
          while (k > prev.i && !cols.has(main[k][0])) k--;
          if (cols.has(main[k][0]) && k < prev.j - 1 && !main.slice(k + 1, prev.j).some(pinned)) {
            for (let q = k + 1; q < prev.j; q++) keep[q] = 0;
            net.old = [...main.slice(k + 1, prev.j), ...net.old];
            net.start = main[k];
            net.startDir = dirFromTo(lastOther(main, k), main[k]);
            if (sgA.dir > 0) sgA.b = main[k][0];
            else sgA.a = main[k][0];
            sgA.exitX = main[k][0];
          }
        }
        // 终点那头：后一截是地面段、终点是它第一格，第一根分拣器之前多出来的几格并进来（段从第一根分拣器那列起）
        const next = spans[si + 1];
        const sgB = next && next.part.seg != null ? L.segments[next.part.seg] : null;
        if ((net.type === 'link' || net.type === 'feed' || net.type === 'edgeIn') && trimmable(sgB) && main[next.i] === net.goal) {
          const cols = tapCols.get(sgB.id);
          let k = next.i;
          while (k < next.j - 1 && !cols.has(main[k][0])) k++;
          if (cols.has(main[k][0]) && k > next.i && !main.slice(next.i, k).some(pinned)) {
            for (let q = next.i; q < k; q++) keep[q] = 0;
            net.old = [...net.old, ...main.slice(next.i, k)];
            net.goal = main[k];
            net.goalOut = dirFromTo(main[k], nextOther(main, k));
            if (sgB.dir > 0) sgB.a = main[k][0];
            else sgB.b = main[k][0];
            sgB.entryX = main[k][0];
          }
        }
      }
      for (let k = i; k < j; k++) keep[k] = 0;
      // 两头的固定格（站口、站身边那格、出入口格）照旧算固定
      for (let k = i; k < j; k++) {
        const t = main[k];
        if (t === net.portCell || t === net.start || t === net.goal) keep[k] = 1;
      }
      net.chain = ch.ci ?? info.ci;
      net.itemId = ch.itemId;
      net.old = net.old.map(([x, y, z]) => [x, y, H2(z)]);
      nets.push(net);
    }
    // 固定的那几格按原来的顺序分成几串（相邻的才连着，算边用）
    let run = [];
    for (let k = 0; k < main.length; k++) {
      if (keep[k]) run.push(main[k]);
      else if (run.length) {
        pushFixed(run, info.ci);
        run = [];
      }
    }
    if (run.length) pushFixed(run, info.ci);
    for (const t of extra) pushFixed(t, info.ci);
  }
  // 增产剂带（plan/addons.js，重走在它之后）：不动，当固定的让开
  (L.proLines || []).forEach((pl, k) => pushFixed(pl.cells, L.chains.length + k));
  if (!nets.length) return L;

  // —— 二、网格 ——
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; // 固定的东西围成的外框（outer 从这里往外算）
  const inc = (x, y) => {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  };
  for (const p of L.pos.values()) {
    const hw = (p.g.bodyWidth - 1) / 2;
    const cy = L.rowCy[p.row];
    for (const cx of p.centers) {
      inc(Math.ceil(cx - hw), cy - p.g.bodyBelow);
      inc(Math.floor(cx + hw), cy + p.g.bodyAbove);
    }
  }
  for (const st of stations) {
    inc(st.x - 3, st.y - 3);
    inc(st.x + 3, st.y + 3);
  }
  for (const t of fixedTiles) for (const [x, y] of t) inc(x, y);
  const cx0 = x0, cx1 = x1, cy0 = y0, cy1 = y1;
  // 外框（走出去要撑大的那个框）：固定的东西加上原来的接线
  for (const n of nets) for (const [x, y] of n.old) inc(x, y);
  const fx0 = x0, fx1 = x1, fy0 = y0, fy1 = y1;
  const W0 = L.width, H0 = L.height;
  const padX = maxWidth ? Math.max(0, Math.floor((maxWidth - Math.max(W0, x1 - x0 + 1)) / 2)) : opts.pad;
  const padY = maxHeight ? Math.max(0, Math.floor((maxHeight - Math.max(H0, y1 - y0 + 1)) / 2)) : opts.pad;
  const X0 = Math.min(x0, 0) - padX;
  const Y0 = Math.min(y0, 0) - padY;
  const X1 = Math.max(x1, W0 - 1) + padX;
  const Y1 = Math.max(y1, H0 - 1) + padY;
  const GW = X1 - X0 + 1;
  const GH = Y1 - Y0 + 1;
  const NC = GW * GH;
  const HN = Math.max(opts.maxH + 1, 1 + Math.max(0, ...nets.map((n) => Math.max(0, ...n.old.map((t) => t[2]))), ...fixedTiles.flat().map((t) => H2(t[2]))));
  if (HN > 30) throw new Error('重走：带子高到第 15 层以上'); // 进门时已经查过（见「一、要重走的截」前面），走不到这里
  const ALL = 2 ** HN - 1;
  const inb = (x, y) => x >= X0 && x <= X1 && y >= Y0 && y <= Y1;
  const cid = (x, y) => (y - Y0) * GW + (x - X0);
  const AH = new Float64Array(HN);
  for (let h = 0; h < HN; h++) AH[h] = h < opts.a.length ? opts.a[h] : opts.a[opts.a.length - 1] + 2 * (h - opts.a.length + 1);
  // 每种下一档、升降幅度（0~2）、是否拐弯的步价只算一次。外框、跨线等代价仍按原顺序往后加，保留浮点平手。
  const stepCost = new Float64Array(HN * 6);
  for (let h2 = 0; h2 <= MAXH; h2++) {
    for (let dh = 0; dh <= DMAX; dh++) {
      const base = 1 + AH[h2] + opts.tau * dh + (dh === 2 ? opts.steep : 0);
      stepCost[6 * h2 + dh] = base + 0 + 0;
      stepCost[6 * h2 + dh + 3] = base + opts.turn + (dh ? opts.slopeTurn : 0);
    }
  }
  const blk = new Int32Array(NC); // 新路不能用的档（位）
  // 分拣器手臂底下的地面、半层不走（半层不压分拣器是硬规则；地面是保守，这一截原来走的地面格照旧能走，见 armAt）
  const arm = new Int32Array(NC);
  const occ = new Int32Array(NC); // 已经有带子的档（位）：固定的和已排的
  const outer = new Float64Array(NC);
  // 外框的代价（见文件开头）：exit 进格时按这一格在框外第几列、第几行（DXO、DYO）比上一格多出来的算（面积在最终代价里按 1 倍算）
  const RING = new Float64Array(NC);
  const DXO = new Int16Array(NC);
  const DYO = new Int16Array(NC);
  for (let y = Y0; y <= Y1; y++)
    for (let x = X0; x <= X1; x++) {
      const c = cid(x, y);
      if (x < fx0 || x > fx1 || y < fy0 || y > fy1) outer[c] = opts.outer;
      else if ((x < cx0 || x > cx1 || y < cy0 || y > cy1) && (x === fx0 || x === fx1 || y === fy0 || y === fy1)) RING[c] = opts.ring;
      DXO[c] = x < fx0 ? fx0 - x : x > fx1 ? x - fx1 : 0;
      DYO[c] = y < fy0 ? fy0 - y : y > fy1 ? y - fy1 : 0;
    }
  const exitW = opts.exit * (fy1 - fy0 + 1); // 往左右撑一列
  const exitH = opts.exit * (fx1 - fx0 + 1); // 往上下撑一行
  const exitCost = (c, c2) => (DXO[c2] > DXO[c] ? (DXO[c2] - DXO[c]) * exitW : 0) + (DYO[c2] > DYO[c] ? (DYO[c2] - DYO[c]) * exitH : 0);
  const block = (x, y, m) => {
    if (Number.isInteger(x) && Number.isInteger(y) && inb(x, y)) blk[cid(x, y)] |= m;
  };
  const bits = (lo, hi) => {
    let m = 0;
    for (let h = Math.max(0, lo); h <= Math.min(HN - 1, hi); h++) m |= 1 << h;
    return m;
  };
  // 挡路：工厂、物流站、仓的机身（所有高度）
  for (const p of L.pos.values()) {
    const hw = (p.g.bodyWidth - 1) / 2;
    const cy = L.rowCy[p.row];
    for (const cx of p.centers) for (let x = Math.ceil(cx - hw); x <= Math.floor(cx + hw); x++) for (let y = cy - p.g.bodyBelow; y <= cy + p.g.bodyAbove; y++) block(x, y, ALL);
  }
  for (const st of stations) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) block(st.x + dx, st.y + dy, ALL);
  // 分拣器：手臂那几格（工厂边到带子之间）的地面和半层，接的那格的半层
  for (const s of L.sorterList) {
    const p = L.pos.get(s.bid);
    const edge = L.rowCy[p.row] + (s.side === 'top' ? p.g.edgeAbove : -p.g.edgeBelow);
    const belt = L.segments[s.segId].y;
    for (let y = Math.min(edge, belt) + 1; y < Math.max(edge, belt); y++) if (inb(s.col, y)) arm[cid(s.col, y)] |= 0b11;
    block(s.col, belt, 0b10);
  }
  // 研究站夹带的侧面分拣器（横着，手臂压着研究站本体和夹带那格）：接的那格的半层
  for (const g of L.labGaps || []) for (const t of g.taps) block(g.x, t.y, 0b10);
  // 喷涂空当的保护区：候选格到 2.5 层、取料格两侧的地面到 1.5 层；高架上的窗口按那一层上下各半层
  const guards = sprayGuards(L.segments, L.legs);
  for (const [x, y] of guards.guard2) block(x, y, bits(0, 5));
  for (const [x, y] of guards.guard1) block(x, y, bits(0, 3));
  for (const [x, y, z] of guards.guardZ) block(x, y, bits(H2(z) - 1, H2(z) + 1));
  // 边缘出入口往外那一行的地面
  for (const [x, y] of portRays(L)) block(x, y, 1);
  // 喷涂机（两层高，骑在第 z 层的带子上，压着前后各一格）、自动集装机（骑在地面带上，前后伸进邻格）：机身那几格新路不走
  for (const c of L.coaters || []) {
    const dx = Math.sign(c.x - c.ix), dy = Math.sign(c.y - c.iy);
    for (const k of [-1, 0, 1]) block(c.x + k * dx, c.y + k * dy, bits(H2(c.z ?? 0), H2(c.z ?? 0) + 5));
  }
  for (const p of L.pilers || []) for (const k of [-1, 0, 1]) block(p.x + k * p.dx, p.y + k * p.dy, ALL); // 集装机头顶也不走（放的时候就要求头顶没有高架）
  // 限宽、限长：网格外框就是上限（见 padX、padY），不另外挡
  // 先选好的供电设施位（见开头的 prePower）
  if (prePower) for (const n of prePower.nodes) for (const [x, y] of powerCells(prePower.itemId, n.x, n.y)) block(x, y, ALL);

  // —— 三、占用和边 ——
  // 边：每格往 +x、+y 两条，链表头 EH[2c + 方向]；条目记小格号那头的档、另一头的档、哪一截（-1 固定）、第几版（拆掉一截就换版，旧条目作废）
  const EH = new Int32Array(2 * NC);
  let eNext = new Int32Array(1024);
  let eA = new Int8Array(1024);
  let eB = new Int8Array(1024);
  let eOwn = new Int32Array(1024);
  let eVer = new Int32Array(1024);
  let eTop = 0;
  const ver = new Int32Array(nets.length);
  const growE = () => {
    const g = (a) => {
      const b = new a.constructor(a.length * 2);
      b.set(a);
      return b;
    };
    eNext = g(eNext);
    eA = g(eA);
    eB = g(eB);
    eOwn = g(eOwn);
    eVer = g(eVer);
  };
  // 两格之间那条边的槽：(c, c′) 相邻；flip：c′ 是小格号那头
  let slot = 0;
  let flipE = 0;
  const edgeSlot = (c, c2) => {
    if (c2 === c + 1) {
      slot = 2 * c;
      flipE = 0;
    } else if (c2 === c - 1) {
      slot = 2 * c2;
      flipE = 1;
    } else if (c2 === c + GW) {
      slot = 2 * c + 1;
      flipE = 0;
    } else {
      slot = 2 * c2 + 1;
      flipE = 1;
    }
  };
  const putEdge = (c, h, c2, h2, own) => {
    edgeSlot(c, c2);
    if (eTop === eNext.length) growE();
    eNext[eTop] = EH[slot];
    eA[eTop] = flipE ? h2 : h;
    eB[eTop] = flipE ? h : h2;
    eOwn[eTop] = own;
    eVer[eTop] = own >= 0 ? ver[own] : 0;
    EH[slot] = ++eTop;
  };
  /** 从 (c, h) 走到相邻的 (c2, h2) 时，同一条边上别的带子有没有和它上下对调的 */
  const edgeOk = (c, h, c2, h2) => {
    edgeSlot(c, c2);
    return edgeFits(EH[slot], flipE, h, h2);
  };
  const edgeFits = (head, flip, h, h2) => {
    for (let e = head; e; e = eNext[e - 1]) {
      const own = eOwn[e - 1];
      if (own >= 0 && eVer[e - 1] !== ver[own]) continue;
      const a = flip ? eB[e - 1] : eA[e - 1]; // 它在 c 的档
      const b = flip ? eA[e - 1] : eB[e - 1]; // 在 c2 的
      if (slopesCross(h, h2, a, b)) return false; // 上下对调了（rules/belts.js）
    }
    return true;
  };
  /** 一串格子 [x, y, h] 记进占用（同一格相邻两节之间那几档也占：原地升降的中间不许别的带子穿），边记进边表；返回占的 [格, 位] 以便拆掉 */
  // skipFirst / skipLast：头尾那一格是两头的固定格（地面段、站口、出入口），它自己那一档已经按固定的记过，这里不记（拆的时候也不动它）
  const lay = (tiles, own, skipFirst = false, skipLast = false) => {
    const marks = [];
    for (let k = 0; k < tiles.length; k++) {
      const [x, y, h] = tiles[k];
      if (!inb(x, y)) continue;
      const c = cid(x, y);
      let m = (skipFirst && k === 0) || (skipLast && k === tiles.length - 1) ? 0 : 1 << h;
      const p = k ? tiles[k - 1] : null;
      if (p && p[0] === x && p[1] === y && p[2] !== h) m |= bits(Math.min(p[2], h) + 1, Math.max(p[2], h) - 1); // 原地升降那一叠的中间几档
      m &= ~occ[c] | 0; // 已经记过的（固定格自己那一档）不重复记
      if (m) {
        occ[c] |= m;
        marks.push(c, m);
      }
      if (p && (p[0] !== x || p[1] !== y) && inb(p[0], p[1])) putEdge(cid(p[0], p[1]), p[2], c, h, own);
    }
    return marks;
  };
  const unlay = (marks) => {
    for (let k = 0; k < marks.length; k += 2) occ[marks[k]] &= ~marks[k + 1];
  };
  // 每条链固定的那几格占的位（算「同一格有没有别的链」时扣掉自己这条链的，见 search 的 others）
  const chainMarks = new Map();
  fixedTiles.forEach((t, k) => {
    const m = lay(t.map(([x, y, z]) => [x, y, H2(z)]), -1);
    const ch = fixedChain[k];
    if (!chainMarks.has(ch)) chainMarks.set(ch, []);
    chainMarks.get(ch).push(m);
  });
  // 每截的两头（固定格）+ 原来的路
  const full = (n, route) => [[n.start[0], n.start[1], 0], ...route, [n.goal[0], n.goal[1], 0]];
  nets.forEach((n, k) => {
    n.id = k;
    n.route = n.old;
    n.marks = lay(full(n, n.old), k, true, true);
    n.from = { start: n.start, goal: n.goal, portCell: n.portCell ?? null }; // 裁段以后的两头（相遇修补看两头变没变）
  });

  // 同一格里有没有别的链（自己这条链的固定格、同一条链别的截不算）：叠格、相遇的代价只按别的链算
  const OWNS = new Int32Array(NC);
  const OWNB = new Int32Array(NC);
  let ownStamp = 0;
  const netsOfChain = new Map();
  for (const n of nets) {
    if (!netsOfChain.has(n.chain)) netsOfChain.set(n.chain, []);
    netsOfChain.get(n.chain).push(n);
  }
  const markOwn = (n) => {
    ownStamp++;
    const put = (marks) => {
      for (let k = 0; k < marks.length; k += 2) {
        const c = marks[k];
        if (OWNS[c] !== ownStamp) {
          OWNS[c] = ownStamp;
          OWNB[c] = marks[k + 1];
        } else OWNB[c] |= marks[k + 1];
      }
    };
    for (const m of chainMarks.get(n.chain) ?? []) put(m);
    for (const n2 of netsOfChain.get(n.chain) ?? []) if (n2 !== n) put(n2.marks);
  };
  const others = (c) => (OWNS[c] === ownStamp ? occ[c] & ~OWNB[c] : occ[c]);
  // 这一截原来就走在地面的格（含裁段并进来的）：分拣器手臂底下的地面照旧能走（原来就是这样），半层照样不行
  const OLDG = new Int32Array(NC);
  let oldStamp = 0;
  const markOld = (n) => {
    oldStamp++;
    for (const t of n.old) if (t[2] === 0 && inb(t[0], t[1])) OLDG[cid(t[0], t[1])] = oldStamp;
  };
  const armAt = (c) => (OLDG[c] === oldStamp ? arm[c] & ~1 : arm[c]);

  // —— 物流站的口、存的东西（原料接线换站用）——
  const portKey = (k, slot) => k * 16 + slot;
  const used = new Map(); // 站口 → 哪一截（-1 固定）
  const netOfLeg = new Map(nets.filter((n) => n.leg).map((n) => [n.leg.id, n]));
  for (const [k, st] of stations.entries()) for (const p of st.ports) used.set(portKey(k, p.slot), p.leg != null && netOfLeg.has(p.leg) ? netOfLeg.get(p.leg).id : -1);
  // 每座站静态存的（不是重走的原料接线带来的）：供应、翘曲器、别的需求
  const feedNets = nets.filter((n) => n.type === 'feed');
  const feedLegs = new Set(feedNets.map((n) => n.leg.id));
  const staticItems = stations.map((st) => {
    const fromFeeds = new Set(st.ports.filter((p) => p.leg != null && feedLegs.has(p.leg)).map((p) => realItem(p.itemId)));
    const keepIds = new Set(st.ports.filter((p) => !(p.leg != null && feedLegs.has(p.leg))).map((p) => realItem(p.itemId)));
    return st.items.filter((it) => it.role !== 'demand' || !fromFeeds.has(realItem(it.itemId)) || keepIds.has(realItem(it.itemId)));
  });
  const demandUse = stations.map(() => new Map()); // 站 → 物品 → 现在几条原料接线从这里出
  for (const n of feedNets) {
    const m = demandUse[n.station.k];
    const it = realItem(n.itemId);
    m.set(it, (m.get(it) ?? 0) + 1);
  }
  const itemCount = (k) => {
    const s = new Set(staticItems[k].map((it) => realItem(it.itemId)));
    for (const [it, c] of demandUse[k]) if (c > 0) s.add(it);
    return s.size;
  };
  const has = (k, it) => staticItems[k].some((x) => realItem(x.itemId) === it && x.role === 'demand') || (demandUse[k].get(it) ?? 0) > 0;
  const supplies = (k, it) => staticItems[k].some((x) => realItem(x.itemId) === it && x.role === 'supply');
  // 增产剂的空格（keepFree）：重走在放增产剂带之后，喷涂时增产剂已经占上一格了，不用再留
  const PRO_ITEMS = new Set([1141, 1142, 1143]);
  const keepPro = slots?.keepFree && !stations.some((st) => st.items.some((it) => PRO_ITEMS.has(realItem(it.itemId))));
  const keepNeed = (keepPro ? 1 : 0) + (slots?.sharedWarper && stations.length > 1 ? 1 : 0);
  const slotCap = stationSlots(L.stationType);
  const freeTotal = () => stations.reduce((a, st, k) => a + slotCap - itemCount(k), 0);

  // —— 四、A* ——
  const NS = NC * HN * 4;
  ensure(NS);
  ensureMap(2 * NC);
  const goalAt = new Int32Array(NC).fill(-1);
  const goals = [];
  const starts = [];
  let pops = 0;
  const heapPush = (n, f, s) => {
    if (n === hk.length) {
      const k2 = new Float64Array(n * 2);
      k2.set(hk);
      hk = k2;
      const v2 = new Int32Array(n * 2);
      v2.set(hv);
      hv = v2;
    }
    let i = n;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hk[p] <= f) break;
      hk[i] = hk[p];
      hv[i] = hv[p];
      i = p;
    }
    hk[i] = f;
    hv[i] = s;
  };
  const heapPop = (n) => {
    // 取走堆顶（调用方先读 hv[0]），n 是取走前的大小
    const lk = hk[n - 1];
    const lv = hv[n - 1];
    const m = n - 1;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= m) break;
      if (c + 1 < m && hk[c + 1] < hk[c]) c++;
      if (hk[c] >= lk) break;
      hk[i] = hk[c];
      hv[i] = hv[c];
      i = c;
    }
    hk[i] = lk;
    hv[i] = lv;
  };
  const gx = (c) => (c % GW) + X0;
  const gy = (c) => Math.floor(c / GW) + Y0;
  /**
   * 启发值的地图：从终点倒着做一遍两层（地面 / 空中）的 Dijkstra，得每格每层到终点的代价下限（走法放宽：空中不分哪一档、按空着的档里
   * 最便宜的 a 算，换层按 tau，不管拐弯、上下对调和原地升降），是一致的。起点四周的格都定下来、再往外 slack 以后就停，没定的格按前沿值算
   */
  const AIR = bits(1, MAXH);
  let front = 0;
  let mapMs = 0;
  let mapPops = 0;
  // U：只要代价不超过 U 的路时，只算起点到它、它到终点加起来可能不超过 U 的格（以起点、终点为焦点的椭圆），找到的路和不设 U 一样
  const buildMap = (avoidMask, U = Infinity) => {
    mstamp++;
    const ms = mstamp;
    let size = 0;
    const tau = opts.tau;
    const mpush = (v, f) => {
      if (size === mk.length) {
        const k2 = new Float64Array(size * 2);
        k2.set(mk);
        mk = k2;
        const v2 = new Int32Array(size * 2);
        v2.set(mv);
        mv = v2;
      }
      let i = size++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (mk[p] <= f) break;
        mk[i] = mk[p];
        mv[i] = mv[p];
        i = p;
      }
      mk[i] = f;
      mv[i] = v;
    };
    const mpop = () => {
      const lk = mk[size - 1];
      const lv = mv[size - 1];
      const m = --size;
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= m) break;
        if (c + 1 < m && mk[c + 1] < mk[c]) c++;
        if (mk[c] >= lk) break;
        mk[i] = mk[c];
        mv[i] = mv[c];
        i = c;
      }
      mk[i] = lk;
      mv[i] = lv;
    };
    // 起点四周要定下来的格（WANT 记这一次的戳）
    let pending = 0;
    for (const s0 of starts) {
      const x = gx(s0.c), y = gy(s0.c);
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (!inb(nx, ny)) continue;
        const c = cid(nx, ny);
        if (WANT[c] !== ms) {
          WANT[c] = ms;
          pending++;
        }
      }
    }
    for (const q of goals) {
      MD[2 * q.c] = 0;
      MS[2 * q.c] = ms;
      mpush(2 * q.c, 0);
    }
    let cap = Infinity;
    front = 0;
    const over = opts.over;
    const meet = opts.meet;
    // 起点那一圈的外接框（几个起点时按框算到这一格的曼哈顿距离：不比到最近那个起点的远，照样是下限）
    const bound = U !== Infinity;
    let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
    if (bound) for (const s0 of starts) {
      const sx = s0.c % GW;
      const sy = (s0.c - sx) / GW;
      if (sx < bx0) bx0 = sx;
      if (sx > bx1) bx1 = sx;
      if (sy < by0) by0 = sy;
      if (sy > by1) by1 = sy;
    }
    while (size) {
      const v = mv[0];
      const dv = mk[0];
      mpop();
      if (MC[v] === ms) continue;
      MC[v] = ms;
      mapPops++;
      front = dv;
      if (bound ? dv > U : dv > cap) break;
      const c2 = v >> 1;
      const L2 = v & 1;
      if (WANT[c2] === ms) {
        WANT[c2] = 0;
        if (!--pending) cap = dv + 24;
      }
      // 走进 (c2, L2) 这一步的代价（不含换层）
      let enter;
      const gi = goalAt[c2];
      const oc = others(c2);
      const isGoal = gi >= 0 && L2 === 0;
      const edge = outer[c2] + RING[c2];
      if (isGoal) enter = 1 + edge + goals[gi].g0;
      else if (L2 === 0) enter = 1 + edge + (oc ? over : 0);
      else enter = 1 + MINA[~(blk[c2] | occ[c2] | arm[c2]) & AIR] + edge + (oc ? over : 0);
      const meetHere = !isGoal && oc ? meet : 0; // 从没有别的链的格走进有的：这一步另加 meet（见 search）
      const x2 = c2 % GW;
      const y2 = (c2 - x2) / GW;
      for (let d = 0; d < 4; d++) {
        let c;
        if (bound) {
          // 起点到这一格至少还要走曼哈顿距离那么多格（每格至少 1）：加上它到终点的下限超过 U 的不算
          const cx = d === 0 ? x2 - 1 : d === 1 ? x2 + 1 : x2;
          const cy = d === 2 ? y2 - 1 : d === 3 ? y2 + 1 : y2;
          if (dv + 1 + (cx < bx0 ? bx0 - cx : cx > bx1 ? cx - bx1 : 0) + (cy < by0 ? by0 - cy : cy > by1 ? cy - by1 : 0) > U) continue;
        }
        if (d === 0) {
          if (x2 === 0) continue;
          c = c2 - 1;
        } else if (d === 1) {
          if (x2 === GW - 1) continue;
          c = c2 + 1;
        } else if (d === 2) {
          c = c2 - GW;
          if (c < 0) continue;
        } else {
          c = c2 + GW;
          if (c >= NC) continue;
        }
        if (avoidMask && avoidMask.has(c)) continue;
        const used = blk[c] | occ[c] | armAt(c);
        const step = enter + (meetHere && !others(c) ? meetHere : 0) + exitCost(c, c2);
        if (!(used & 1)) {
          const u = 2 * c;
          if (MC[u] !== ms) {
            const nd = dv + step + (L2 ? tau : 0);
            if (MS[u] !== ms || MD[u] > nd) {
              MS[u] = ms;
              MD[u] = nd;
              mpush(u, nd);
            }
          }
        }
        if (~used & AIR) {
          const u = 2 * c + 1;
          if (MC[u] !== ms) {
            const nd = dv + step + (L2 ? 0 : tau);
            if (MS[u] !== ms || MD[u] > nd) {
              MS[u] = ms;
              MD[u] = nd;
              mpush(u, nd);
            }
          }
        }
      }
    }
    if (bound || (!size && cap === Infinity)) front = Infinity; // 都定了（地图里够得着的都算完了），或者只算了 U 以内的：没定的就是走不到（或用不上）
    return ms;
  };
  const MINA = minAirCosts(MAXH, AH);
  /**
   * 一截的 A*：starts（[{ c, d, straight, g0, port }]）到 goals（[{ c, bad, flip, port }]）。返回 { tiles: [x, y, h]（两头之间）, start, goal, cost }，走不通 null
   */
  const search = (n, avoidMask = null, U = Infinity) => {
    markOwn(n);
    markOld(n);
    stamp++;
    const st = stamp;
    let size = 0;
    const tau = opts.tau;
    const tm = performance.now();
    const ms = buildMap(avoidMask, U);
    mapMs += performance.now() - tm;
    const lim = front;
    const turnsToGoal = (x, y, d) => {
      let t = 4;
      for (let i = 0; i < goals.length; i++) {
        const q = goals[i];
        const k = minTurns(d, q.x - x, q.y - y);
        if (k < t) t = k;
        if (!t) break;
      }
      return t;
    };
    const heur = (c, h, t) => {
      const u = 2 * c + (h ? 1 : 0);
      const base = MC[u] === ms ? MD[u] : lim;
      if (base === Infinity) return Infinity;
      return base + (h ? tau * (h - 1) : 0) + opts.turn * t;
    };
    for (let k = 0; k < starts.length; k++) {
      const s0 = starts[k];
      const d = s0.d < 0 ? 0 : s0.d;
      const s = (s0.c * HN) * 4 + d;
      if (ST[s] === st && G[s] <= s0.g0) continue;
      ST[s] = st;
      G[s] = s0.g0;
      PR[s] = -1 - k;
      LF[s] = 0;
      heapPush(size++, s0.g0, s);
    }
    const budget = opts.budget;
    while (size) {
      const s = hv[0];
      heapPop(size--);
      if (CL[s] === st) continue;
      CL[s] = st;
      if (++pops > 4e9) break;
      if (budget && --n.left < 0) return null;
      const d = s & 3;
      const h = (s >> 2) % HN;
      const c = Math.floor(s / 4 / HN);
      const g = G[s];
      if (PR[s] >= 0 && h === 0 && goalAt[c] >= 0 && goals[goalAt[c]].reached === st) {
        // 到了终点
        return backtrack(s, goals[goalAt[c]]);
      }
      const atStart = PR[s] < 0;
      const s0 = atStart ? starts[-1 - PR[s]] : null;
      const dFree = atStart && s0.d < 0; // 链头，没有来路：朝哪都行
      const x = gx(c), y = gy(c);
      const ocHere = others(c);
      const hLo = Math.max(0, h - DMAX), hHi = Math.min(MAXH, h + DMAX);
      for (let nd = 0; nd < 4; nd++) {
        if (!dFree && nd === back(d)) continue;
        if (atStart && s0.straight && nd !== d) continue;
        const nx = x + DX[nd], ny = y + DY[nd];
        if (!inb(nx, ny)) continue;
        const c2 = cid(nx, ny);
        const turned = !dFree && nd !== d;
        const gi = goalAt[c2];
        // 同一条边的各档共用占用、外框代价和边表。地面终点仍按原来的终点规则进入。
        const blocked = avoidMask && avoidMask.has(c2) ? ALL : blk[c2] | occ[c2] | armAt(c2);
        if (blocked === ALL && gi < 0) continue;
        const occupied = others(c2);
        const over = occupied ? opts.over + (ocHere ? 0 : opts.meet) : 0;
        const outside = outer[c2], ring = RING[c2], exit = exitCost(c, c2);
        const turnOffset = turned ? 3 : 0;
        edgeSlot(c, c2);
        const head = EH[slot], flip = flipE;
        let turns = -1;
        for (let h2 = hLo; h2 <= hHi; h2++) {
          if ((blocked & (1 << h2)) && !(gi >= 0 && h2 === 0)) continue;
          const dh = h2 > h ? h2 - h : h - h2;
          let cost = stepCost[6 * h2 + dh + turnOffset] + outside + ring + exit;
          if (gi >= 0 && h2 === 0) {
            const q = goals[gi];
            if (nd === q.bad) continue;
            if (head && !edgeFits(head, flip, h, 0)) continue;
            const s2 = (c2 * HN) * 4 + nd;
            const ng = g + cost + q.g0 + (q.out >= 0 && nd !== q.out ? opts.turn : 0); // 拐进终点那一格也算一次拐弯
            if (ST[s2] === st && G[s2] <= ng) continue;
            ST[s2] = st;
            G[s2] = ng;
            PR[s2] = s;
            LF[s2] = 0;
            q.reached = st;
            heapPush(size++, ng - TIE * ng, s2);
            continue;
          }
          if (occupied) cost += over;
          const s2 = ((c2 * HN) + h2) * 4 + nd;
          const ng = g + cost;
          if (ST[s2] === st && G[s2] <= ng) continue;
          if (head && !edgeFits(head, flip, h, h2)) continue;
          ST[s2] = st;
          G[s2] = ng;
          PR[s2] = s;
          LF[s2] = 0;
          if (turns < 0) turns = turnsToGoal(nx, ny, nd);
          const f = ng + heur(c2, h2, turns);
          if (f === Infinity) continue;
          heapPush(size++, f - TIE * ng, s2);
        }
        // 原地竖直升降：在这一格一层层升（降），再直着走到下一格（只在直行的格子里：进来和出去同一个方向）
        if (noLift || turned || dFree) continue;
        if (atStart && s0.straight) continue; // 站身里不升降
        const here = blk[c] | occ[c] | armAt(c);
        for (const step of [2, -2]) {
          let extra = 0;
          for (let hl = h + step; hl >= 0 && hl <= MAXH; hl += step) {
            // 前面的档已在前几步查过，只查新跨过的两档。下一格被挡时仍要累加升降代价。
            if (here & (3 << (step > 0 ? hl - 1 : hl))) break;
            extra += 2 * tau + opts.lift + 1 + AH[hl];
            if ((blocked & (1 << hl)) && !(gi >= 0 && hl === 0)) continue;
            const cost = 1 + AH[hl] + outside + ring + exit + extra;
            if (gi >= 0 && hl === 0) {
              const q = goals[gi];
              if (nd === q.bad || (head && !edgeFits(head, flip, 0, 0))) continue;
              const s2 = (c2 * HN) * 4 + nd;
              const ng = g + cost + q.g0 + (q.out >= 0 && nd !== q.out ? opts.turn : 0);
              if (ST[s2] === st && G[s2] <= ng) continue;
              ST[s2] = st;
              G[s2] = ng;
              PR[s2] = s;
              LF[s2] = 1;
              q.reached = st;
              heapPush(size++, ng - TIE * ng, s2);
              continue;
            }
            const s2 = ((c2 * HN) + hl) * 4 + nd;
            const ng = g + cost + over;
            if (ST[s2] === st && G[s2] <= ng) continue;
            if (head && !edgeFits(head, flip, hl, hl)) continue;
            ST[s2] = st;
            G[s2] = ng;
            PR[s2] = s;
            LF[s2] = 1;
            if (turns < 0) turns = turnsToGoal(nx, ny, nd);
            const f = ng + heur(c2, hl, turns);
            if (f === Infinity) continue;
            heapPush(size++, f - TIE * ng, s2);
          }
        }
      }
    }
    return null;
  };
  const backtrack = (s, q) => {
    const states = [];
    let cur = s;
    while (cur >= 0) {
      states.push(cur);
      cur = PR[cur];
    }
    const start = starts[-1 - cur];
    states.reverse();
    const tiles = [];
    for (let k = 1; k < states.length; k++) {
      const a = states[k - 1];
      const b = states[k];
      const ha = (a >> 2) % HN;
      const hb = (b >> 2) % HN;
      const ca = Math.floor(a / 4 / HN);
      const cb = Math.floor(b / 4 / HN);
      if (LF[b]) for (let hh = ha + (hb > ha ? 2 : -2); hb > ha ? hh <= hb : hh >= hb; hh += hb > ha ? 2 : -2) tiles.push([gx(ca), gy(ca), hh]);
      if (k < states.length - 1) tiles.push([gx(cb), gy(cb), hb]);
    }
    return { tiles, start, goal: q, cost: G[s] };
  };

  // 一截的起点、终点（原料接线换站、翻段的选项在这里展开）
  const prepare = (n) => {
    starts.length = 0;
    for (const q of goals) goalAt[q.c] = -1;
    goals.length = 0;
    const addGoal = (x, y, bad, extra = {}) => {
      if (!inb(x, y)) return;
      const c = cid(x, y);
      if (goalAt[c] >= 0) return;
      goalAt[c] = goals.length;
      goals.push({ c, x, y, bad, g0: 0, reached: 0, ...extra });
    };
    const startAt = (x, y, d, straight, g0 = 0, extra = {}) => {
      if (inb(x, y)) starts.push({ c: cid(x, y), d, straight, g0, ...extra });
    };
    if (n.type === 'feed' && opts.resource) {
      const it = realItem(n.itemId);
      for (const [k, st] of stations.entries()) {
        const own = k === n.station.k;
        const hasIt = has(k, it);
        let g0 = own ? 0 : 0.5;
        // 原来那座站：照旧能回去（拆掉时让出来的那一格还给它）
        if (!hasIt && !own) {
          if (supplies(k, it)) continue; // 同种物品的供应和需求不进同一座站（game-rules 第 37 条）
          if (itemCount(k) >= slotCap) continue;
          if (freeTotal() - 1 < keepNeed) continue;
          g0 += opts.newSlot;
        }
        for (const q of STATION_PORTS) {
          const pk = portKey(k, q.slot);
          if (used.has(pk) && used.get(pk) !== n.id) continue;
          startAt(st.x + q.dx + q.nx, st.y + q.dy + q.ny, dirOf(q.nx, q.ny), true, g0, { port: { k, slot: q.slot, cell: [st.x + q.dx, st.y + q.dy] } });
        }
      }
    } else startAt(n.start[0], n.start[1], n.startDir, !!n.straight);
    if (n.type === 'feed' && n.flipSeg) {
      // 只有一段的原料带：段头照原来的方向进；能翻时也可以接段尾、整段反着流（进的那一格不能从段里那一格来）
      const sg = n.flipSeg;
      const out = dirOf(sg.dir, 0);
      addGoal(sg.entryX, sg.y, back(out), { out });
      if (opts.flip && sg.exitX !== sg.entryX) addGoal(sg.exitX, sg.y, out, { out: back(out), flip: true });
    } else addGoal(n.goal[0], n.goal[1], n.goalOut >= 0 ? back(n.goalOut) : -1, { out: n.goalOut });
  };
  /** 路自己压到自己的格（同一格不连着走了两次，或者从两头的固定格上空又走过） */
  const dupOf = (r) => {
    const seen = new Set([r.start.c]);
    const dup = new Set();
    let prev = r.start.c;
    for (const [x, y] of r.tiles) {
      const c = cid(x, y);
      if (c !== prev && seen.has(c)) dup.add(c);
      seen.add(c);
      prev = c;
    }
    if (seen.has(r.goal.c)) dup.add(r.goal.c);
    return dup;
  };

  // —— 相遇的账 ——
  // 守门比的那个相遇（beltStats 的 meet）另记一本（meetLedger）：相遇修补（五）拿它数进门时和重走完的，
  // 每截当场验收（opts.gate，下面的 admit）一路跟着收下的新路改。两样都不开时不建
  const tally = opts.repair || opts.gate ? (() => {
    const KW = GW + 2; // 格的编号左右各多留一列，±1 不会绕到别的行
    const pros = L.proLines || [];
    let NR = 0;
    const chainRun = []; // 第 ci 条链的主链是第几条，劈开的几半接着排
    for (const info of chainInfo) {
      chainRun.push(NR);
      NR += 1 + info.extra.length;
    }
    const proRun = NR;
    NR += pros.length;
    const led = meetLedger(NR, KW);
    // 有不在网格里或不是整数的格（不会）：记 led.bad，不修补也不验收
    const keyOf = (x, y) => {
      if (Number.isInteger(x) && Number.isInteger(y) && inb(x, y)) return (y - Y0 + 1) * KW + (x - X0 + 1);
      led.bad = true;
      return -1;
    };
    const put = (r, t, d) => led.put(r, keyOf(t[0], t[1]), d);
    // 进门时：链还是原来的格子（chainSpans 列的，和 chainTiles 一样）
    chainInfo.forEach((info, ci) => {
      for (const t of info.main) put(chainRun[ci], t, 1);
      info.extra.forEach((e, k) => {
        for (const t of e) put(chainRun[ci] + 1 + k, t, 1);
      });
    });
    pros.forEach((p, k) => {
      for (const t of p.cells) put(proRun + k, t, 1);
    });
    const pm0 = led.pairs();
    return { led, NR, keyOf, put, runOf: (n) => chainRun[n.chain], pm0, meet0: led.total(pm0) };
  })() : null;

  // 一截写回去之前先在表里放上它的新路
  const setupMs = performance.now() - t0;
  const order = nets.slice().sort((a, b) => b.old.length - a.old.length || a.id - b.id);
  let kept = 0;
  let selfFix = 0;
  const totalBudget = opts.budget > 0 ? opts.budget : Infinity;
  const sameRoute = (a, b) => a.length === b.length && a.every((t, k) => t[0] === b[k][0] && t[1] === b[k][1] && t[2] === b[k][2]);
  // 每截当场验收（opts.gate）：gatePm 是现在每一对带的相遇、gateNow 是全图合计，跟着收下的新路改
  const gatePm = opts.gate ? new Map(tally.pm0) : null;
  let gateNow = tally ? tally.meet0 : 0;
  let gated = 0;
  /**
   * 这一截换成新路 r 以后，全图相遇（守门的口径）不超过进门时的数就收下（改账），返回 true；超了不收、账不动，返回 false。
   * 换了站口的原料接线，站口和站身边那两格跟着换，一起算；掉头只是换接段的哪一头，段的格子不变
   */
  const admit = (n, r) => {
    const { led, keyOf } = tally;
    const port = n.type === 'feed' ? r.start.port : null;
    const moved = !!port && (port.k !== n.station.k || port.slot !== n.station.slot);
    if (!moved && sameRoute(r.tiles, n.route)) return true;
    const key = (t) => keyOf(t[0], t[1]);
    const del = n.route.map(key);
    const add = r.tiles.map(key);
    if (moved) {
      del.push(key(n.portCell), key(n.start));
      add.push(key(port.cell), keyOf(gx(r.start.c), gy(r.start.c)));
    }
    if (led.bad) return true;
    const run = tally.runOf(n);
    const sw = led.swap(gatePm, run, del, add);
    if (gateNow + sw.d > tally.meet0) return false;
    led.commit(gatePm, run, del, add, sw.after);
    gateNow += sw.d;
    return true;
  };
  let passesRun = 0;
  for (let pass = 0; pass < opts.passes; pass++) {
    passesRun++;
    let changed = 0;
    for (const n of order) {
      // 前一遍把展开上限用光也没找到的：多半还是找不到，后面几遍不再找，留着原来的路
      if (n.dead) continue;
      // 拆掉
      unlay(n.marks);
      ver[n.id]++;
      if (n.type === 'feed') {
        used.delete(portKey(n.station.k, n.station.slot));
        const m = demandUse[n.station.k];
        const it = realItem(n.itemId);
        m.set(it, (m.get(it) ?? 1) - 1);
      }
      prepare(n);
      // 离开的那座站不能空掉（最后一个口）：只有这一个口时原来那座站之外的起点去掉
      if (n.type === 'feed' && opts.resource) {
        const k0 = n.station.k;
        const busy = [...used.keys()].some((q) => Math.floor(q / 16) === k0);
        if (!busy) for (let i = starts.length - 1; i >= 0; i--) if (starts[i].port && starts[i].port.k !== k0) starts.splice(i, 1);
      }
      n.left = totalBudget;
      // 第二遍起先只找代价不超过上一遍那条 1.1 倍加 5 的路（见 buildMap 的 U；那条路还在，代价多不了多少），找不到再整张找
      const U = pass > 0 && Number.isFinite(n.cost) ? n.cost * 1.1 + 5 : Infinity;
      let r = search(n, null, U);
      if (!r && U !== Infinity) {
        n.left = totalBudget;
        r = search(n);
      }
      // 自己压到自己：把重复的格挡住再找，最多两次，还压着就当没找到
      let avoid = null;
      for (let t = 0; r && t < 3; t++) {
        const dup = dupOf(r);
        if (!dup.size) break;
        if (t === 2) {
          r = null;
          break;
        }
        selfFix++;
        avoid = new Set([...(avoid ?? []), ...dup]);
        n.left = totalBudget;
        r = search(n, avoid);
      }
      // 每截当场验收：没收下的留着现在这条（后面几遍别的截挪开了再找）
      const refused = !!(r && gatePm && !admit(n, r));
      if (refused) r = null;
      if (r) {
        if (!sameRoute(r.tiles, n.route) || !!r.goal.flip || (r.start.port && (r.start.port.k !== n.station.k || r.start.port.slot !== n.station.slot))) changed++;
        n.route = r.tiles;
        n.cost = r.cost;
        if (n.type === 'feed' && r.start.port) {
          n.station = { k: r.start.port.k, slot: r.start.port.slot };
          n.start = [gx(r.start.c), gy(r.start.c)];
          n.portCell = r.start.port.cell;
        }
        n.flipped = !!r.goal.flip;
        n.goal = [r.goal.x, r.goal.y];
      } else if (refused) gated++;
      else {
        kept++;
        if (n.left < 0) n.dead = true;
      }
      if (n.type === 'feed') {
        used.set(portKey(n.station.k, n.station.slot), n.id);
        const m = demandUse[n.station.k];
        const it = realItem(n.itemId);
        m.set(it, (m.get(it) ?? 0) + 1);
      }
      n.marks = lay(full(n, n.route), n.id, true, true);
      if (n.flipped && n.flipSeg && r) {
        // 接的是段尾：这一段翻过来（下一遍再按翻过的段找两头）
        const s = n.flipSeg;
        s.dir = -s.dir;
        s.dout = -s.dout;
        [s.entryX, s.exitX] = [s.exitX, s.entryX];
        n.flipped = false;
        n.flips = (n.flips ?? 0) + 1;
      }
    }
    // 这一遍谁都没变：再排一遍也一样（同样的表、同样的次序、A* 是确定的），不用再排
    if (!changed) break;
  }

  const passMs = performance.now() - t0 - setupMs;
  // —— 五、相遇修补 ——
  // 每截各自最省，合起来交叠反而多了（加重相遇、叠格的代价也压不住）。按 beltStats 的口径（和守门比的同一个数）数进门时和重走完的相遇，多了就一截截退回原来的路：
  // 每次在相遇变多的那几对里、新路和对方有共用格的截中，挑退回以后全图相遇少得最多的（一样多先挑原地升降、带节回来得少的，再按编号），
  // 退到不比进门时多为止；退不到，或者变了的截全退了（守门会照单全收、不再试第二次），就一截也不退。
  // 只退两头没变的截（换了站或口、翻过来的接不上原来的路），退回的路要过 fits（和 search 同样的规矩）
  let meets = null; // [进门时, 重走完]，修补跑了再加一个修补完的
  let reverted = 0;
  const tRepair = performance.now();
  if (gatePm) {
    // 当场验收：账已经是重走完的，相遇不比进门时多，用不着修补
    if (!tally.led.bad) meets = [tally.meet0, gateNow];
  } else if (tally) {
    const { led, NR, keyOf, put, runOf, pm0, meet0 } = tally;
    const { cnt } = led;
    // 重走完：每截原来的格子换成新路；换了站的原料接线，站口和站身边那格也换（同下面写回的 stub）
    for (const n of nets) {
      const r = runOf(n);
      for (const t of n.old) put(r, t, -1);
      for (const t of n.route) put(r, t, 1);
      if (n.type === 'feed') {
        put(r, n.from.portCell, -1);
        put(r, n.from.start, -1);
        put(r, n.portCell, 1);
        put(r, n.start, 1);
      }
    }
    const pm = led.pairs();
    const meet1 = led.total(pm);
    if (!led.bad) meets = [meet0, meet1];
    if (!led.bad && meet1 > meet0) {
      const byRun = new Map();
      for (const n of nets) {
        const r = runOf(n);
        if (!byRun.has(r)) byRun.set(r, []);
        byRun.get(r).push(n);
      }
      const same2 = (a, b) => a[0] === b[0] && a[1] === b[1];
      const pure = (n) => !sameRoute(n.route, n.old) && same2(n.start, n.from.start) && same2(n.goal, n.from.goal) && !((n.flips ?? 0) % 2) && (n.type !== 'feed' || same2(n.portCell, n.from.portCell));
      const liftsOf = (n, route) => {
        const P = full(n, route);
        let k = 0;
        for (let i = 1; i < P.length; i++) if (same2(P[i], P[i - 1]) && P[i][2] !== P[i - 1][2]) k++;
        return k;
      };
      const key = (t) => keyOf(t[0], t[1]);
      // 这一截换成 route（[x, y, h]，两头之间）在现在的占用里行不行：先把它自己拆掉（边换版），逐格按 search 的规矩查，查完照原样放回去
      const fits = (n, route) => {
        unlay(n.marks);
        ver[n.id]++;
        markOld(n);
        const P = full(n, route);
        let ok = true;
        for (let k = 1; ok && k < P.length; k++) {
          const p = P[k - 1];
          const [x, y, h] = P[k];
          const c = cid(x, y);
          const same = p[0] === x && p[1] === y;
          let m = k < P.length - 1 ? 1 << h : 0; // 终点是固定格，它那一档按固定的记过（同 lay 的 skipLast）
          if (same && p[2] !== h) m |= bits(Math.min(p[2], h) + 1, Math.max(p[2], h) - 1); // 原地升降那一叠的中间几档
          if ((blk[c] | occ[c] | armAt(c)) & m) ok = false;
          else if (!same && !edgeOk(cid(p[0], p[1]), p[2], c, h)) ok = false;
        }
        n.marks = lay(full(n, n.route), n.id, true, true);
        return ok;
      };
      const relay = (n, route) => {
        unlay(n.marks);
        ver[n.id]++;
        n.route = route;
        n.marks = lay(full(n, route), n.id, true, true);
      };
      const undo = [];
      let now = meet1;
      while (now > meet0) {
        // 候选：相遇变多的那几对里，新路和对方有共用格的截
        const cand = new Set();
        for (const [pk, v] of pm) {
          if (v <= (pm0.get(pk) ?? 0)) continue;
          const a = Math.floor(pk / NR);
          const b = pk - a * NR;
          for (const [r, s] of [[a, b], [b, a]]) for (const n of byRun.get(r) ?? []) if (!cand.has(n) && pure(n) && n.route.some((t) => cnt[s].has(key(t)))) cand.add(n);
        }
        let best = null;
        for (const n of [...cand].sort((p, q) => p.id - q.id)) {
          // 退回以后全图相遇变多少（meetLedger 的 swap）
          const r = runOf(n);
          const del = n.route.map(key);
          const add = n.old.map(key);
          const { d, after } = led.swap(pm, r, del, add);
          if (d >= 0) continue;
          const dl = liftsOf(n, n.old) - liftsOf(n, n.route);
          const dn = n.old.length - n.route.length;
          if (best && (d > best.d || (d === best.d && (dl > best.dl || (dl === best.dl && dn >= best.dn))))) continue;
          if (!fits(n, n.old)) continue;
          best = { n, r, d, dl, dn, del, add, after };
        }
        if (!best) break;
        const { n, r } = best;
        undo.push([n, n.route]);
        led.commit(pm, r, best.del, best.add, best.after);
        relay(n, n.old);
        now += best.d;
      }
      // 退不到进门时的数，或者退得一截都没变（和原图一样）：都换回新路
      const moved = (n) => !sameRoute(n.route, n.old) || !same2(n.start, n.from.start) || !same2(n.goal, n.from.goal) || (n.flips ?? 0) % 2 || (n.type === 'feed' && !same2(n.portCell, n.from.portCell));
      const back = led.bad || now > meet0 || !nets.some(moved);
      if (back) for (const [n, route] of undo.reverse()) relay(n, route);
      else reverted = undo.length;
      meets.push(back ? meet1 : now);
    }
  }
  const repairMs = performance.now() - tRepair;
  // —— 六、写回 ——
  const Z = (tiles) => tiles.map(([x, y, h]) => [x, y, h / 2]);
  let switched = 0;
  for (const n of nets) {
    const r = Z(n.route);
    const l = n.leg;
    if (n.type === 'link' || n.type === 'edgeIn' || n.type === 'edgeOut') {
      l.cells = r;
      l.shadow = [];
      l.level = Math.max(0, ...r.map((q) => q[2]));
    } else if (n.type === 'feed' || n.type === 'sink') {
      const pc = [n.portCell[0], n.portCell[1], 0];
      const be = [n.start[0], n.start[1], 0];
      if (n.type === 'feed') l.stub = [pc, be, ...r];
      else l.stub = [[n.portCell[0], n.portCell[1], 0], [n.goal[0], n.goal[1], 0], ...r.slice().reverse()];
      l.cells = [];
      l.shadow = [];
      l.level = 0;
      l.direct = true;
      const target = n.type === 'feed' ? n.goal : n.start;
      [l.edge, l.py] = target;
      if (n.port) {
        n.port.x = target[0];
        n.port.y = target[1];
        n.port.direct = true;
      }
      if (n.type === 'feed') {
        if (l.station.k !== n.station.k || l.station.slot !== n.station.slot) switched++;
        l.station = { ...n.station };
        if (n.port) {
          n.port.station = n.station.k;
          n.port.slot = n.station.slot;
        }
      }
    }
  }
  // 站的口和存的东西照最后的接法重排：原料接线的口按现在接在哪座站；存储格先留原来还用得上的（顺序不变），再补新加的
  if (feedNets.length && opts.resource) {
    for (const [k, st] of stations.entries()) {
      st.ports = st.ports.filter((p) => !(p.leg != null && feedLegs.has(p.leg)));
      for (const n of feedNets) if (n.station.k === k) st.ports.push({ slot: n.station.slot, leg: n.leg.id, itemId: n.port?.itemId ?? n.itemId, dir: 'out' });
      const need = new Set(st.ports.map((p) => realItem(p.itemId)));
      const items = st.items.filter((it) => it.role !== 'demand' || need.has(realItem(it.itemId)) || !feedNets.some((n) => realItem(n.itemId) === realItem(it.itemId)));
      for (const n of feedNets) if (n.station.k === k && !items.some((it) => realItem(it.itemId) === realItem(n.itemId))) items.push({ itemId: realItem(n.itemId), role: 'demand' });
      st.items = items;
    }
  }
  const flipped = nets.reduce((a, n) => a + (n.flips ?? 0) % 2, 0);
  cropToContent(L);
  WORK.reroute++;
  WORK.reroutePops += pops + mapPops;
  L.reroute = { nets: nets.length, passes: passesRun, kept, switched, flipped, selfFix, pops, mapPops, mapMs: Math.round(mapMs), powMs: Math.round(powMs), setupMs: Math.round(setupMs), passMs: Math.round(passMs), meets, reverted, ...(gatePm ? { gated } : null), repairMs: Math.round(repairMs), ms: Math.round(performance.now() - t0) };
  return L;
}

/**
 * 相遇的账，口径同 beltStats 的 meet（守门比的那个数）：NR 条带（每条链的主链、劈开的那半、增产剂带各一条），记每条带各格走过几次（cnt）、
 * 每格有哪几条带（at）；一对带共用的格按相邻连成几处就是几次相遇。格用编号记：左右相邻差 1、上下相邻差 KW（每行左右各留一列空号，±1 不会绕到别的行）。
 *   put(r, k, d)：第 r 条带在格 k 多走 d 次（负的是少走）；次数成了负的记 bad（账不能用了）
 *   pairs()：整张重数，每一对的相遇（pk(a, b) → 几处）；total(pm) 合计
 *   swap(pm, r, del, add)：第 r 条带少走 del、多走 add（格的编号各一串，可以重复）以后全图相遇变多少。只有这条带和这些格上别的带配的那几对
 *     共用的格会变，只重数这几对；返回 { d, after: [[另一条带, 这一对新的相遇], …] }，账不动
 *   commit(pm, r, del, add, after)：照 swap 的结果改账和 pm
 */
export function meetLedger(NR, KW) {
  const cnt = Array.from({ length: NR }, () => new Map());
  const at = new Map();
  const led = { cnt, at, bad: false };
  const pk = (a, b) => (a < b ? a * NR + b : b * NR + a);
  const put = (r, k, d) => {
    if (k < 0) return;
    const m = cnt[r];
    const v = (m.get(k) ?? 0) + d;
    if (v < 0) {
      led.bad = true;
      return;
    }
    if (v) m.set(k, v);
    else m.delete(k);
    if (d > 0 && v === 1) {
      const l = at.get(k);
      if (l) l.push(r);
      else at.set(k, [r]);
    } else if (d < 0 && !v) {
      const l = at.get(k);
      l.splice(l.indexOf(r), 1);
      if (!l.length) at.delete(k);
    }
  };
  // 一组格按相邻连成几处
  const comps = (keys) => {
    const left = new Set(keys);
    let m = 0;
    for (const k0 of keys) {
      if (!left.delete(k0)) continue;
      m++;
      const q = [k0];
      while (q.length) {
        const k = q.pop();
        for (const k2 of [k + 1, k - 1, k + KW, k - KW]) if (left.delete(k2)) q.push(k2);
      }
    }
    return m;
  };
  const pairs = () => {
    const lists = new Map();
    for (const [k, rs] of at) {
      if (rs.length < 2) continue;
      for (let i = 0; i < rs.length; i++)
        for (let j = i + 1; j < rs.length; j++) {
          const p = pk(rs[i], rs[j]);
          const l = lists.get(p);
          if (l) l.push(k);
          else lists.set(p, [k]);
        }
    }
    const pm = new Map();
    for (const [p, keys] of lists) pm.set(p, comps(keys));
    return pm;
  };
  const total = (pm) => {
    let s = 0;
    for (const v of pm.values()) s += v;
    return s;
  };
  // 两条带共用的格连成几处（A、B：格 → 次数）
  const shared = (A, B) => {
    const [S, T] = A.size <= B.size ? [A, B] : [B, A];
    const keys = [];
    for (const k of S.keys()) if (T.has(k)) keys.push(k);
    return keys.length ? comps(keys) : 0;
  };
  const swap = (pm, r, del, add) => {
    const A = new Map(cnt[r]);
    const bump = (k, d) => {
      const v = (A.get(k) ?? 0) + d;
      if (v > 0) A.set(k, v);
      else A.delete(k);
    };
    for (const k of del) bump(k, -1);
    for (const k of add) bump(k, 1);
    const near = new Set();
    for (const k of del) for (const s of at.get(k) ?? []) if (s !== r) near.add(s);
    for (const k of add) for (const s of at.get(k) ?? []) if (s !== r) near.add(s);
    let d = 0;
    const after = [];
    for (const s of near) {
      const v = shared(A, cnt[s]);
      after.push([s, v]);
      d += v - (pm.get(pk(r, s)) ?? 0);
    }
    return { d, after };
  };
  const commit = (pm, r, del, add, after) => {
    for (const k of del) put(r, k, -1);
    for (const k of add) put(r, k, 1);
    for (const [s, v] of after) {
      if (v) pm.set(pk(r, s), v);
      else pm.delete(pk(r, s));
    }
  };
  return Object.assign(led, { pk, put, pairs, total, swap, commit });
}

/**
 * 一张布局的带子量（守门用，口径照 src/metrics/crossings.js，只是直接看布局不出蓝图）：每条链的主链、劈开的死胡同那半、增产剂带各算一条。
 * nodes 节数、air 离地的节、lifts 原地升降的节（同一格前后两节高度不同）、top 最高层、stacked 叠格（一格里两条以上）、meet 相遇（两条共用的格按相邻连成一处处）
 */
export function beltStats(L) {
  const runs = [];
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    runs.push(t.main, ...t.extra);
  }
  for (const w of L.warperLinks || []) runs.push(w.cells);
  for (const p of L.proLines || []) runs.push(p.cells);
  return runStats(runs);
}

/** 一组带子（每条一串 [x, y, z]）的带子量，各项见 beltStats */
export function runStats(runs) {
  let nodes = 0, air = 0, lifts = 0, top = 0, turns = 0;
  const at = new Map(); // "x,y" → 这一格有哪几条（序号）
  runs.forEach((t, ri) => {
    nodes += t.length;
    // 拐弯：相邻两步的平面方向不同算一次，原地升降那几步跳过（同 crossings.js 的 turns）
    let pd = null;
    for (let k = 1; k < t.length; k++) {
      const d = Math.sign(t[k][0] - t[k - 1][0]) * 3 + Math.sign(t[k][1] - t[k - 1][1]);
      if (!d) continue;
      if (pd != null && d !== pd) turns++;
      pd = d;
    }
    for (let k = 0; k < t.length; k++) {
      const [x, y, z] = t[k];
      if (z >= 0.1) air++;
      if (z > top) top = z;
      if (k && t[k - 1][0] === x && t[k - 1][1] === y && t[k - 1][2] !== z) lifts++;
      const key = `${x},${y}`;
      const s = at.get(key);
      if (!s) at.set(key, [ri]);
      else if (!s.includes(ri)) s.push(ri);
    }
  });
  let stacked = 0;
  const pairs = new Map();
  for (const [key, s] of at) {
    if (s.length < 2) continue;
    stacked++;
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j < s.length; j++) {
        const pk = s[i] < s[j] ? `${s[i]}|${s[j]}` : `${s[j]}|${s[i]}`;
        (pairs.get(pk) ?? pairs.set(pk, []).get(pk)).push(key);
      }
  }
  let meet = 0;
  for (const keys of pairs.values()) {
    const left = new Set(keys);
    for (const k0 of keys) {
      if (!left.has(k0)) continue;
      left.delete(k0);
      meet++;
      const q = [k0];
      while (q.length) {
        const [x, y] = q.pop().split(',').map(Number);
        for (const k2 of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`]) if (left.has(k2)) {
          left.delete(k2);
          q.push(k2);
        }
      }
    }
  }
  return { nodes, air, lifts, top, stacked, meet, turns };
}

/**
 * 卫星配电站顶盘那一圈（离中心正好 SUBSTATION_DISK.reach 格、4.18~5.27 层）里有几节带子（独立检查 emit/check.js 报「顶盘撞上高架带」）。
 * 放供电（plan/power.js 的 markDisk）已经让开这一圈里这种高度的带子，这里留着当守门的保险
 */
export function diskHits(L) {
  if (L.power?.itemId !== 2212 || !L.power.nodes?.length) return 0;
  // 底座 3×3 外面、顶盘够得着的那一圈（赤道上离中心正好 reach 格；按纬度区排时东西向更远，gamedata.js 的 diskReach）
  const R = diskReach(zoneEw(L) ?? 1);
  const ring = new Set();
  for (const n of L.power.nodes)
    for (let x = n.x - R.x; x <= n.x + R.x; x++) for (let y = n.y - R.y; y <= n.y + R.y; y++) if (Math.max(Math.abs(x - n.x), Math.abs(y - n.y)) >= 2) ring.add(`${x},${y}`);
  let hits = 0;
  const scan = (t) => {
    for (const [x, y, z] of t) if (inDiskBand(z) && ring.has(`${x},${y}`)) hits++;
  };
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    scan(t.main);
    for (const e of t.extra) scan(e);
  }
  for (const p of L.proLines || []) scan(p.cells);
  return hits;
}

/**
 * 守门：重走后的那张哪一项都不比原来的差（带子节数、离地、原地升降、最高层、叠格、相遇、面积、最终代价，可行、供电覆盖、撞顶盘），返回差了的那几项（空数组是都不差）。
 * 原来那张有带子撞上卫星配电站的顶盘（贴不进游戏、要重排）、重走以后一处不撞的，带子那几项和最终代价不比，只看面积、可行、供电。
 */
export function rerouteWorse(oldL, oldS, newL, newS) {
  const why = [];
  const hOld = diskHits(oldL), hNew = diskHits(newL);
  const fixes = hOld > 0 && hNew === 0;
  const keys = ['nodes', 'air', 'lifts', 'top', 'stacked', 'meet'];
  if (!fixes) for (const k of keys) if (newS[k] > oldS[k] + 1e-9) why.push(`${k} ${oldS[k]}→${newS[k]}`);
  if (hNew > hOld) why.push(`撞顶盘 ${hOld}→${hNew}`);
  if (newL.area > oldL.area) why.push(`area ${oldL.area}→${newL.area}`);
  if (!fixes && newL.finalCost > oldL.finalCost + 1e-6) why.push(`finalCost ${Math.round(oldL.finalCost)}→${Math.round(newL.finalCost)}`);
  if (oldL.feasible && !newL.feasible) why.push('不可行');
  if ((newL.power?.uncovered ?? 0) > (oldL.power?.uncovered ?? 0)) why.push('供电没覆盖');
  return why;
}
