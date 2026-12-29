// 摆放搜索：决定配方组怎么拆块、每块放第几行、行内排第几、左边空几列。用模拟退火，成本由 route() 给出。
// - 拆块：大组（比如 11 台电动机）可以拆成几块放进不同的行，最宽那一行就不会把整张图撑宽，消灭中空行。
// - 空列（pad）：同一通道里上下两侧的分拣器同列时轨道必须错开，排不开时让两行错开几列。
// - 初始解：除了按层一行一组，还按若干目标宽度「折行」排布（像排版一样，一行放满就把组拆开换行），
//   让搜索从各种行数/宽度出发，自己权衡「多一行、少很多列」。
import { route, routeStage, STATION_COLS } from './route.js';
import { WORK } from './work.js';
import { SEARCH_ITERATIONS, SEARCH_RESTARTS, SEARCH_SEED, ARCHIVE, POLISH_BUDGET, POLISH_PASSES } from './tuning.js';
import { lankyHardOn, lankyWidth } from './layout/shared.js';
import { softKind } from './layout/score.js';
import { SPRAY_RELAY } from './spray-tune.js';
import { openText } from './rust-engine.js';
import { layers } from './graph.js';
import { typeset, typesetStates, typesetNeighbor, blockCaps, stationEstimate, polishCandidates } from './typeset.js';

const mulberry = (a) => {
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** 可复现的伪随机数（mulberry32）。rand.peek() 看下一个数是多少，不往前走 */
export function rng(seed) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    return mulberry(a);
  };
  rand.peek = () => mulberry((a + 0x6d2b79f5) >>> 0);
  return rand;
}

const clone = (rows) => rows.map((r) => r.slice());
const compact = (rows) => rows.filter((r) => r.length);
/**
 * 一个组最多拆成几块：块越多，物品带要经过的通道越多。限宽时大组放不进一行，按宽度放开；
 * 给了 caps（每块最多几台，typeset.js 的 blockCaps）时至少放到 ⌈台数 ÷ 每块最多几台⌉ + 1，一块的带子运不过来的大组也切得开
 */
const maxBlocks = (graph, gid, usable, caps = null) => {
  const g = graph.byId.get(gid);
  const m = usable ? Math.max(3, Math.ceil(g.width / usable) + 1) : 3;
  const cap = caps?.get(gid);
  return cap ? Math.max(m, Math.ceil(g.count / cap) + 1) : m;
};

const wholeBlocks = (graph) => Object.fromEntries(graph.groups.map((g) => [g.id, { gid: g.id, n: g.count }]));

/**
 * 初始解按运力切块：台数超过 caps（每块最多几台）的块就地切成 ⌈台数 ÷ 最多几台⌉ 块、台数尽量平均，在同一行里挨着放
 * （同一个通道里原料入口就能按位置在块与块之间切开，layout/belts.js）。新块 ID 照 wrapRows 的写法（组ID~w序号），跳过已有的；
 * 空列给切开后最左那块。没有超的块时原样返回
 */
function splitOver(st, caps) {
  if (!caps) return st;
  const over = (b) => b.n > caps.get(b.gid);
  if (!Object.values(st.blocks).some(over)) return st;
  const used = new Set(Object.keys(st.blocks));
  const pieces = new Map();
  const blocks = {};
  for (const [bid, b] of Object.entries(st.blocks)) {
    if (!over(b)) {
      blocks[bid] = b;
      continue;
    }
    const k = Math.ceil(b.n / caps.get(b.gid));
    const ids = [];
    for (let i = 0, p = 0; i < k; i++) {
      while (used.has(`${b.gid}~w${p}`)) p++;
      const id = `${b.gid}~w${p}`;
      used.add(id);
      blocks[id] = { gid: b.gid, n: Math.floor(b.n / k) + (i < b.n % k ? 1 : 0) };
      ids.push(id);
    }
    pieces.set(bid, ids);
  }
  const pads = {};
  for (const [bid, v] of Object.entries(st.pads)) pads[pieces.get(bid)?.[0] ?? bid] = v;
  return { ...st, rows: st.rows.map((r) => r.flatMap((bid) => pieces.get(bid) ?? [bid])), blocks, pads };
}

/** 初始解：按最长路径分层，一层一行，整组不拆 */
export function layeredRows(graph) {
  const L = layers(graph);
  const rows = [];
  for (const g of graph.groups) {
    const l = L.get(g.id);
    (rows[l] ||= []).push(g.id);
  }
  return compact(rows);
}

/**
 * 初始解：按目标宽度折行。组按生产层级从原料往成品排，一行放满就换行，
 * 放不下的组拆成两块；奇数行倒序（蛇形），让换行处的上下游在竖直方向相邻。
 */
export function wrapRows(graph, width) {
  const L = layers(graph);
  const groups = graph.groups.slice().sort((a, b) => L.get(a.id) - L.get(b.id));
  const rows = [[]];
  const blocks = {};
  let w = 0;
  for (const g of groups) {
    let left = g.count;
    let part = 0;
    while (left > 0) {
      const room = Math.max(w === 0 ? 1 : 0, Math.floor((width - w - g.trailing) / g.pitch)); // 空行至少放一台，防止死循环
      // 行尾只剩一台的空间、而组还剩不少时，宁可换行，避免切出一台的小块
      if (room <= 0 || (room === 1 && left > 2 && w > 0)) {
        rows.push([]);
        w = 0;
        continue;
      }
      const n = Math.min(room, left);
      const bid = part === 0 && n === g.count ? g.id : `${g.id}~w${part}`;
      blocks[bid] = { gid: g.id, n };
      rows[rows.length - 1].push(bid);
      w += n * g.pitch + g.trailing;
      left -= n;
      part++;
    }
  }
  rows.forEach((r, i) => {
    if (i % 2) r.reverse();
  });
  // 奇数行整体右移半个工厂（制造台 2 列、熔炉 1 列），上下两行的分拣器一开始就是交错的
  const pads = {};
  rows.forEach((r, i) => {
    if (i % 2 && r.length) pads[r[0]] = graph.byId.get(blocks[r[0]].gid).pitch === 4 ? 2 : 1;
  });
  return { rows: compact(rows), blocks, pads };
}

/** 一组候选初始解：按层排布 + 几种目标宽度的折行排布。usable 是限宽时一行里能放工厂的列数；给了 caps 时超运力的块切开（splitOver） */
export function initialStates(graph, usable = null, caps = null, lanky = false) {
  const total = graph.groups.reduce((a, g) => a + g.width, 0);
  const widest = Math.max(...graph.groups.map((g) => g.pitch * 2 + g.trailing));
  const states = usable ? [] : [splitOver({ rows: layeredRows(graph), blocks: wholeBlocks(graph), pads: {} }, caps)];
  const seen = new Set();
  const r0 = usable ? Math.ceil(total / usable) : 1;
  for (let r = r0; r <= r0 + 7; r++) {
    for (const slack of [0, 4]) {
      let w = Math.max(widest, Math.ceil(total / r) + slack);
      if (usable) w = Math.min(w, usable);
      if (seen.has(w)) continue;
      seen.add(w);
      // 细长硬罚分开着时（route.js 的 lankyHard）注定排成细长的行宽不要（layout/shared.js 的 lankyWidth）；按层排的那张行数由图定，留着
      if (lanky && lankyWidth(w, total)) continue;
      states.push(splitOver(wrapRows(graph, w), caps));
    }
  }
  return states;
}

/** 每个块最多空出的列数：错开一个工厂间距以内就够了 */
const maxPad = (graph, st, bid) => Math.min(3, graph.byId.get(st.blocks[bid].gid).pitch - 1);

const blocksOfGroup = (st) => {
  const m = new Map();
  for (const [bid, b] of Object.entries(st.blocks)) {
    if (!m.has(b.gid)) m.set(b.gid, []);
    m.get(b.gid).push(bid);
  }
  return m;
};

/** 生产区最宽那一行的列数（不算辅路） */
const rowsWidth = (graph, st) =>
  Math.max(
    1,
    ...st.rows.map((r) =>
      r.reduce((a, bid) => {
        const g = graph.byId.get(st.blocks[bid].gid);
        return a + st.blocks[bid].n * g.pitch + g.trailing + (st.pads[bid] || 0);
      }, 0),
    ),
  );

function neighborStreets(graph, st, rand) {
  const cur = [...(st.streets || [])];
  const W = rowsWidth(graph, st);
  const v = rand();
  if (!cur.length || (v < 0.4 && cur.length < 4)) cur.push(2 + Math.floor(rand() * Math.max(1, W - 4)));
  else if (v < 0.7) cur.splice(Math.floor(rand() * cur.length), 1);
  else {
    const i = Math.floor(rand() * cur.length);
    cur[i] = Math.max(1, cur[i] + (rand() < 0.5 ? -1 : 1) * (1 + Math.floor(rand() * 4)));
  }
  return [...new Set(cur)].sort((a, b) => a - b);
}

/** 并行：挑两排，合起来不超过最宽的一排（限宽时不超过可用宽度）就并成一排；优先挑窄的排 */
function mergeRows(graph, st, rand, usable) {
  const widthOf = (row) => row.reduce((a, bid) => {
    const g = graph.byId.get(st.blocks[bid].gid);
    return a + st.blocks[bid].n * g.pitch + g.trailing + (st.pads[bid] || 0);
  }, 0);
  const ws = st.rows.map(widthOf);
  const cap = usable ?? Math.max(...ws);
  // 按宽度从窄到宽排，在最窄的几排里随机挑一排，再找一排能装下它的
  const order = ws.map((w, i) => ({ w, i })).sort((a, b) => a.w - b.w);
  const a = order[Math.floor(rand() * Math.min(order.length, 4))];
  const fits = order.filter((o) => o.i !== a.i && o.w + a.w <= cap);
  if (!fits.length) return null;
  const b = fits[Math.floor(rand() * fits.length)];
  const rows = clone(st.rows);
  const into = rows[b.i];
  const moved = rows[a.i];
  // 放在左边还是右边随机；相邻的两排并到靠下的那排位置
  rows[b.i] = rand() < 0.5 ? [...into, ...moved] : [...moved, ...into];
  rows.splice(a.i, 1);
  return { ...st, rows: compact(rows) };
}

/**
 * 主干内核邻域刚才真正执行的是哪种动作（退到别的动作时记最后执行的那个）：只给 runRound 记动作的账（routeOptions.moveStats）读，
 * 不进状态、不多抽随机数。mergeRows 整排并行，pad 改空列，split 拆块，merge 合块，shift 挪一台，streets 辅路，
 * 其余是 neighborRows 的 rowMove 挪块到别行、swap 交换两块、mirror 整行镜像、swapRows 交换两行
 */
let lastMove = null;

/**
 * 主干内核各动作的占比（并行、辅路之外的那部分）：累计到 改空列、拆块、合块、挪一台 的上界，剩下的给 neighborRows（挪块、换块、镜像、换行）。
 * 各占 14% / 12% / 8% / 10% / 56%。
 */
const [mPad, mSplit, mMerge, mShift] = [0.14, 0.26, 0.34, 0.44];

const newId = (gid, rand) => `${gid}~${Math.floor(rand() * 2 ** 31).toString(36)}`;

function removeBlock(st, bid) {
  const rows = compact(st.rows.map((r) => r.filter((x) => x !== bid)));
  const blocks = { ...st.blocks };
  delete blocks[bid];
  const pads = { ...st.pads };
  delete pads[bid];
  return { ...st, rows, blocks, pads };
}

/**
 * hot：当前布局里和惩罚有关的块（route() 的 hot）。有惩罚时一半的动作挑它们下手，
 * 搜索就把力气花在出问题的地方，而不是在已经排好的块上随机游走。
 * caps：每块最多几台（typeset.js 的 blockCaps），拆块上限按它放开（maxBlocks）；capMoves 时合并、挪台也不让超（routeOptions.capMoves，见 prepare）。
 */
export function neighbor(graph, st, rand, usable = null, streets = false, hot = null, caps = null, capMoves = true) {
  let u = rand();
  const all = st.rows.flat();
  const hotIn = (list) => (hot?.length ? list.filter((b) => hot.includes(b)) : []);
  const pickFrom = (list) => {
    const h = hotIn(list);
    if (h.length && rand() < 0.5) return h[Math.floor(rand() * h.length)];
    return list[Math.floor(rand() * list.length)];
  };
  if (streets) {
    // 辅路：加一条、去一条或左右挪一挪（最多 4 条）
    if (u < 0.06) {
      lastMove = 'streets';
      return { ...st, streets: neighborStreets(graph, st, rand) };
    }
    u = (u - 0.06) / 0.94; // 其余的动作按原来的比例分
  }
  if (u < 0.05 && st.rows.length > 1) {
    // 并行：把一排整排并进另一排（合起来放得下时）。大产线里常有几排只放了一两组小配方，
    // 一块一块地挪每一步都会先把接线搅乱、被退火拒掉，整排一起并才跳得过去
    const merged = mergeRows(graph, st, rand, usable);
    if (merged) {
      lastMove = 'mergeRows';
      return merged;
    }
  }
  u = (u - 0.05) / 0.95;
  if (u < mPad) {
    // 改一个块左边的空列数
    const bid = pickFrom(all);
    const pads = { ...st.pads };
    const v = Math.floor(rand() * (maxPad(graph, st, bid) + 1));
    if (v) pads[bid] = v;
    else delete pads[bid];
    lastMove = 'pad';
    return { ...st, pads };
  }
  if (u < mSplit) {
    // 拆块：切下一部分，优先放到相邻行（两行夹着同一条通道，可以共用一条带）
    const byG = blocksOfGroup(st);
    const cand = all.filter((bid) => st.blocks[bid].n >= 2 && byG.get(st.blocks[bid].gid).length < maxBlocks(graph, st.blocks[bid].gid, usable, caps));
    if (!cand.length) return { ...st, rows: neighborRows(st.rows, rand, hot) };
    const bid = pickFrom(cand);
    const b = st.blocks[bid];
    const k = 1 + Math.floor(rand() * (b.n - 1));
    let nid = newId(b.gid, rand);
    while (nid in st.blocks) nid = newId(b.gid, rand); // 接着上一段的图退火、种子又一样时会抽到图里已有的号
    const blocks = { ...st.blocks, [bid]: { gid: b.gid, n: b.n - k }, [nid]: { gid: b.gid, n: k } };
    const rows = clone(st.rows);
    const ri = rows.findIndex((r) => r.includes(bid));
    if (rand() < 0.3) {
      rows[ri].splice(rows[ri].indexOf(bid) + (rand() < 0.5 ? 0 : 1), 0, nid);
    } else {
      const near = [ri - 1, ri + 1, ri - 1, ri + 1, Math.floor(rand() * (rows.length + 2)) - 1];
      const t = near[Math.floor(rand() * near.length)];
      if (t < 0) rows.unshift([nid]);
      else if (t >= rows.length) rows.push([nid]);
      else rows[t].splice(Math.floor(rand() * (rows[t].length + 1)), 0, nid);
    }
    lastMove = 'split';
    return { ...st, rows: compact(rows), blocks };
  }
  if (u < mMerge) {
    // 合并同组的两块
    const multi = [...blocksOfGroup(st).values()].filter((l) => l.length >= 2);
    if (!multi.length) return { ...st, rows: neighborRows(st.rows, rand, hot) };
    const list = multi[Math.floor(rand() * multi.length)];
    const i = Math.floor(rand() * list.length);
    let j = Math.floor(rand() * (list.length - 1));
    if (j >= i) j++;
    const keepId = list[i];
    const gone = list[j];
    // 合起来超运力（caps）就不合，换成换行：这一块的料一条带运不过来，注定不可行；大线上合并省下的面积常比超运力的罚分多，退火会收下
    if (caps && capMoves && st.blocks[keepId].n + st.blocks[gone].n > caps.get(st.blocks[keepId].gid)) return { ...st, rows: neighborRows(st.rows, rand, hot) };
    const next = removeBlock(st, gone);
    next.blocks[keepId] = { ...st.blocks[keepId], n: st.blocks[keepId].n + st.blocks[gone].n };
    lastMove = 'merge';
    return next;
  }
  if (u < mShift) {
    // 同组两块之间挪一台
    const multi = [...blocksOfGroup(st).values()].filter((l) => l.length >= 2);
    if (!multi.length) return { ...st, rows: neighborRows(st.rows, rand, hot) };
    const list = multi[Math.floor(rand() * multi.length)];
    const from = list.filter((bid) => st.blocks[bid].n >= 2);
    if (!from.length) return { ...st, rows: neighborRows(st.rows, rand, hot) };
    const a = from[Math.floor(rand() * from.length)];
    const others = list.filter((x) => x !== a);
    const b = others[Math.floor(rand() * others.length)];
    if (caps && capMoves && st.blocks[b].n + 1 > caps.get(st.blocks[b].gid)) return { ...st, rows: neighborRows(st.rows, rand, hot) }; // 同上：挪过去就超运力的不挪
    const blocks = { ...st.blocks, [a]: { ...st.blocks[a], n: st.blocks[a].n - 1 }, [b]: { ...st.blocks[b], n: st.blocks[b].n + 1 } };
    lastMove = 'shift';
    return { ...st, blocks };
  }
  return { ...st, rows: neighborRows(st.rows, rand, hot) };
}

function neighborRows(rows, rand, hot = null) {
  const next = clone(rows);
  const all = next.flatMap((r, ri) => r.map((gid, gi) => [ri, gi]));
  const hotPos = hot?.length ? all.filter(([ri, gi]) => hot.includes(next[ri][gi])) : [];
  const pick = () => (hotPos.length && rand() < 0.5 ? hotPos[Math.floor(rand() * hotPos.length)] : all[Math.floor(rand() * all.length)]);
  const u = rand();
  if (u < 0.45) {
    // 把一个块挪到另一行（可能新开一行）的任意位置
    const [ri, gi] = pick();
    const [gid] = next[ri].splice(gi, 1);
    const k = Math.floor(rand() * (next.length + 1));
    if (rand() < 0.2 || k === next.length) next.splice(k, 0, [gid]);
    else next[k].splice(Math.floor(rand() * (next[k].length + 1)), 0, gid);
    lastMove = 'rowMove';
  } else if (u < 0.85) {
    // 交换任意两个块
    const [r1, g1] = pick();
    const [r2, g2] = pick();
    [next[r1][g1], next[r2][g2]] = [next[r2][g2], next[r1][g1]];
    lastMove = 'swap';
  } else if (u < 0.95) {
    // 整行镜像
    const ri = Math.floor(rand() * next.length);
    next[ri].reverse();
    lastMove = 'mirror';
  } else {
    // 交换两行
    const a = Math.floor(rand() * next.length);
    const b = Math.floor(rand() * next.length);
    [next[a], next[b]] = [next[b], next[a]];
    lastMove = 'swapRows';
  }
  return compact(next);
}

/**
 * 参数的精确键：JSON 分不开的值（undefined、NaN、±Infinity、−0）单独标出来，有函数时返回 null（不记）。
 * 键一样，参数对 route() 来说就一模一样（键的先后不同只会算成不一样，少记几次，不会记错）
 */
export function exactKey(value) {
  let ok = true;
  const key = JSON.stringify(value, (k, v) => {
    if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') ok = false;
    if (v === undefined) return '\u0000undefined';
    if (typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0))) return `\u0000${Object.is(v, -0) ? '-0' : String(v)}`;
    return v;
  });
  return ok ? key : null;
}

// 初始解的评估记最近一份（同一张图、一样的走线参数和初始排法，键见 exactKey）：没达标接着搜时换种子不换参数、多线程合并各轮时，
// 不用再把十几个初始解各算一遍。route() 是确定的，记下的和重算的一样；初始解和结果都只读
// 几个起点一起搜时（plan/index.js 的 together）几份图轮着来，那段时间多记几份（keepMemos），搜完改回一份
let memos = 1;
const books = [];
export function keepMemos(n) {
  memos = n;
  for (const b of books) b.trim();
}
const newMemo = () => {
  let list = [];
  const book = {
    trim: () => (list = list.slice(0, memos)),
    get: (graph, key) => (key === null ? null : list.find((x) => x.graph === graph && x.key === key) ?? null),
    put: (graph, key, value) => {
      list = memos > 1 ? list.filter((x) => x.graph !== graph) : [];
      if (key !== null) list = [{ graph, key, ...value }, ...list].slice(0, memos);
    },
  };
  books.push(book);
  return book;
};
const candsMemo = newMemo();

/** 搜索要的几样派生参数（只看图和走线参数）：prepare、evalCands 共用 */
function searchSetup(graph, routeOptions) {
  const ts = routeOptions.core === 'typeset';
  return {
    // 限宽时一行里能放工厂的列数：紧凑布局去掉左右边缘各 1 列；物流站靠左侧时去掉站列和走廊 8 列、右边缘 1 列
    usable: routeOptions.maxWidth ? routeOptions.maxWidth - (routeOptions.station ? STATION_COLS + 1 : 2) : null,
    // 排版内核：每组一块最多几台（运力断块，typeset.js 的 blockCaps）；边缘放站时估要几座站，排版留站位
    caps: ts ? blockCaps(graph, routeOptions) : null,
    // 主干内核也按运力切块（同一个 blockCaps；开自动集装机时产物、中间品按集装后的运力，同 score.js 的超运力）：
    // 拆块上限放到切得开（maxBlocks），初始解里超运力的块就地切开（splitOver）
    masterCaps: ts ? null : blockCaps(graph, routeOptions, true),
    stations: ts && routeOptions.stationHoles ? stationEstimate(graph, routeOptions) : 0,
    gapsOn: ts && routeOptions.power === 'tesla', // 供电缝（typeset.js 的 gapChunk）
    // 目标长宽比（排版内核用，见 typeset.js 的 widthRange）
    // 直接给行宽（routeOptions.rowWidth，跨线的两块排成一样长）时按行宽，优先于长宽比
    aspect: ts ? (routeOptions.rowWidth > 0 ? { width: routeOptions.rowWidth } : routeOptions.aspectTarget ?? null) : null,
    // 细长硬罚分开着（layout/shared.js 的 lankyHardOn）：两种内核的初始解都去掉注定细长的行宽
    lanky: lankyHardOn(routeOptions),
  };
}

/** 还没评估的初始解，按生成的先后（prepare 排序之前那张单子）。routeOptions.core = 'typeset'：排版内核（typeset.js），状态是一条组的队和行宽，布局由队排版出来 */
function makeStates(graph, routeOptions, initial, S) {
  const states = routeOptions.core === 'typeset' ? typesetStates(graph, S.usable, S.caps, S.stations, S.gapsOn, S.aspect, S.lanky) : initialStates(graph, S.usable, S.masterCaps, S.lanky);
  return initial ? [splitOver({ rows: initial, blocks: wholeBlocks(graph), pads: {} }, S.masterCaps)] : states;
}

// 分开评估初始解（routeOptions.splitCands，plan/index.js 的 planLineAsync）：同一个线程先评估自己那一片（evalCands）、再跑一轮，
// 两次用同一张没评估的单子（键同 candsMemo）；主线程记排好的名次（rankMemo），同样的参数再搜一段时不用再分片评估
const statesMemo = newMemo();
const rankMemo = newMemo();
function cachedStates(graph, routeOptions, initial, S, key) {
  const known = statesMemo.get(graph, key);
  if (known) return known.states;
  const states = makeStates(graph, routeOptions, initial, S);
  statesMemo.put(graph, key, { states });
  return states;
}

/**
 * 单子里每个初始解和前面哪个一模一样（行、块、空列、辅路，连键的先后，见 exactKey）：canon[i] 是头一个一样的下标（自己是头一个时等于 i）。
 * route() 只看这几样、又是确定的，一样的初始解评估出来一样。排版内核不同的队、行宽常排成同一张（一两成到一半多）
 */
const canonMemo = new WeakMap();
function canonOf(states) {
  let canon = canonMemo.get(states);
  if (canon) return canon;
  canon = new Int32Array(states.length);
  const first = new Map();
  states.forEach((st, i) => {
    const k = exactKey([st.rows, st.blocks, st.pads, st.streets || []]);
    const j = k === null ? undefined : first.get(k);
    if (j === undefined) {
      canon[i] = i;
      if (k !== null) first.set(k, i);
    } else canon[i] = j;
  });
  canonMemo.set(states, canon);
  return canon;
}

/**
 * 一份「评估初始解」的活：单子（makeStates）里第 part、part + parts、part + 2·parts…个归这一片（隔着取：单子按队、行宽排，
 * 挨着的几个评估起来一样慢，隔着取各片才匀），返回各个的 [代价, 可行]。和 prepare 里逐个评估的一样（route() 确定）；只回数，布局不回传。
 * 一样的初始解只评估头一个（canonOf；routeOptions.dedupCands 写 false 关）：隔着取的是去掉重复以后那张单子，第 0 片带上 canon，rankCands 照它补上重复的
 */
export function evalCands(graph, options = {}, part = 0, parts = 1) {
  const routeOptions = options.routeOptions || {};
  const key = exactKey([routeOptions, options.initial ?? null]);
  const states = cachedStates(graph, routeOptions, options.initial, searchSetup(graph, routeOptions), key);
  const n = states.length;
  const list = [];
  const evalOne = (st) => {
    const L = route(graph, st.rows, routeOptions, st.pads, st.blocks, st.streets || []);
    list.push([L.cost, L.feasible]);
  };
  if (routeOptions.dedupCands === false) {
    for (let i = part; i < n; i += parts) evalOne(states[i]);
    return { n, part, parts, list };
  }
  const canon = canonOf(states);
  for (let i = 0, d = 0; i < n; i++) {
    if (canon[i] !== i) continue;
    if (d % parts === part) evalOne(states[i]);
    d++;
  }
  return { n, part, parts, list, ...(part === 0 ? { canon: Array.from(canon) } : {}) };
}

/**
 * 各片的结果拼成名次：order 是按代价排好的下标（和 prepare 一样的稳定排序、一样的比较），cost、ok 跟着 order。
 * 主线程记下（rankMemo），同样的参数（键同 candsMemo）再问 cachedRank 就直接给
 */
export function rankCands(graph, options, parts) {
  const n = parts[0]?.n ?? 0;
  const cost = new Array(n);
  const ok = new Array(n);
  const canon = parts.find((p) => p.canon)?.canon ?? null;
  if (canon) {
    // 去掉重复评估的（evalCands）：第 j 个不重复的是单子里的第 at[j] 个；重复的照抄头一个
    const at = [];
    for (let i = 0; i < n; i++) if (canon[i] === i) at.push(i);
    for (const p of parts) p.list.forEach(([c, f], k) => {
      cost[at[p.part + k * p.parts]] = c;
      ok[at[p.part + k * p.parts]] = f;
    });
    for (let i = 0; i < n; i++) if (canon[i] !== i) {
      cost[i] = cost[canon[i]];
      ok[i] = ok[canon[i]];
    }
  } else for (const p of parts) p.list.forEach(([c, f], k) => {
    cost[p.part + k * p.parts] = c;
    ok[p.part + k * p.parts] = f;
  });
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => cost[a] - cost[b]);
  const rank = { order, cost: order.map((i) => cost[i]), ok: order.map((i) => ok[i]) };
  const key = exactKey([options.routeOptions || {}, options.initial ?? null]);
  rankMemo.put(graph, key, { rank });
  return rank;
}
export function cachedRank(graph, options) {
  const key = exactKey([options.routeOptions || {}, options.initial ?? null]);
  return rankMemo.get(graph, key)?.rank ?? null;
}

/**
 * 按名次（rankCands）建 prepare 的 cands：排序后第 0 个评估出完整布局；full 时可行的也评估（主线程合并各轮要拿它们进存档，同 prepare），
 * 不然只留数。工作线程里的各轮只用第 0 个的布局（起始 best）和各个的代价、可行：可行的初始解由主线程合并时放进存档（mergeRounds），
 * 每轮的存档里少了它们，合并出来的候选一样（同一形状只留代价最低的、整体取前 candidateLimit 个，和放进哪一份存档无关）
 */
function rankedCands(graph, routeOptions, initial, S, key, rank, evalState, full) {
  const states = cachedStates(graph, routeOptions, initial, S, key);
  const cands = rank.order.map((i, j) => ({ st: states[i], cost: rank.cost[j], feasible: rank.ok[j], L: null }));
  for (let j = 0; j < cands.length; j++) if (j === 0 || (full && cands[j].feasible)) cands[j].L ??= evalState(cands[j].st); // 合并各轮时单子是现成的（plan/index.js 的 mergeAdopted），布局算好了
  return cands;
}

/** 主线程按名次填好 candsMemo（代替 precompute）：派完各轮以后在主线程做，和各轮并行 */
export function adoptCands(graph, options, rank) {
  const routeOptions = options.routeOptions || {};
  const key = exactKey([routeOptions, options.initial ?? null]);
  if (key === null || candsMemo.get(graph, key)) return;
  const evalState = (st) => route(graph, st.rows, routeOptions, st.pads, st.blocks, st.streets || []);
  candsMemo.put(graph, key, { cands: rankedCands(graph, routeOptions, options.initial, searchSetup(graph, routeOptions), key, rank, evalState, true) });
}

/**
 * 搜索的准备：初始解各算一遍、按代价排好，以及几个闭包。完全确定，各个线程各算一遍结果一样。
 * snapshotMs / onSnapshot：实时预览的快照钩子（网页「观摩退火」用）。每隔约 snapshotMs 毫秒把当前状态
 * 报给 onSnapshot，钩子只读（不碰随机数、不多算 evalState、不改搜索状态），不影响结果。
 * candRank：初始解已经分片评估过（rankCands 的名次，planLineAsync 带来），按它建 cands，不再逐个评估
 * evalWarm：写 false 时热启动那几张不评估（只数张数）：合并各轮、提前算初始解都不从它们出发，布局没人读（同 Rust 版的 eval_warm）
 */
function prepare(graph, { iterations = SEARCH_ITERATIONS, restarts = SEARCH_RESTARTS, seed = SEARCH_SEED, routeOptions = {}, initial, candidateLimit = ARCHIVE, snapshotMs = 0, onSnapshot = null, warm = null, masterWarm = null, masterWarms = null, candRank = null } = {}, evalWarm = true) {
  const evalState = (st) => route(graph, st.rows, routeOptions, st.pads, st.blocks, st.streets || []);
  // 辅路（预留整列空地）默认不开：大产线上多出来的邻域动作把搜索搅散了。需要时 routeOptions.streets = true。
  const useStreets = routeOptions.streets === true;
  const S = searchSetup(graph, routeOptions);
  const { usable, caps, masterCaps, stations, gapsOn, aspect } = S;
  const key = exactKey([routeOptions, initial ?? null]);
  let cands;
  const known = candsMemo.get(graph, key);
  if (known) cands = known.cands;
  else if (candRank) cands = rankedCands(graph, routeOptions, initial, S, key, candRank, evalState, false);
  else {
    cands = makeStates(graph, routeOptions, initial, S)
      .map((st) => {
        const L = evalState(st);
        return { st, cost: L.cost, feasible: L.feasible, L };
      })
      .sort((p, q) => p.cost - q.cost);
    // 评估完只留排序后第 0 个和可行解的完整布局，其余丢掉（candsMemo 在每个工作线程里常驻，不可行的布局没人读）
    for (let i = 1; i < cands.length; i++) if (!cands[i].feasible) cands[i].L = null;
    candsMemo.put(graph, key, { cands });
  }
  // 接力退火（排版内核）：上一段最好那张的队、行宽、站位、供电缝，重新排版、评估一遍，偶数轮从它出发（runRound）
  let warmCand = null;
  let warmCands = null;
  if (!evalWarm) {
    // 只留张数（工作量的账 initWork 数它），没有布局
    if (routeOptions.core === 'typeset' ? warm : masterWarm) warmCand = { st: null, L: null };
    if (warmCand && routeOptions.core !== 'typeset' && Array.isArray(masterWarms) && masterWarms.length >= 2) warmCands = masterWarms.map(() => warmCand);
  } else if (warm && routeOptions.core === 'typeset') {
    const st = { seq: warm.seq, W: warm.W, ...(warm.bays ? { bays: warm.bays } : {}), ...(warm.gaps ? { gaps: warm.gaps } : {}), ...typeset(graph, warm.seq, warm.W, caps, warm.bays, warm.gaps) };
    warmCand = { st, L: evalState(st) };
  } else if (masterWarm && routeOptions.core !== 'typeset') {
    // 主干内核热启动（plan/index.js 的 planCore：内核 auto 换主干内核时，排版内核最好那张的行、块、空列）：原样当起点，偶数轮从它出发，同上。
    // 块 ID 是 组ID、组ID#序号（分身单元）、…~t段号，route() 和主干内核的邻域只读块的 gid、n，不看 ID 长什么样
    const st = { rows: masterWarm.rows, blocks: masterWarm.blocks, pads: masterWarm.pads };
    warmCand = { st, L: evalState(st) };
    // 几张骨架热启动（routeOptions.skeletons，默认关，实验用；planFrame 的 handBack 交来的 masterWarms，第 0 张就是 masterWarm）：
    // 各张照上面一样评估，接力的轮第 s 轮从第 s % 张数 张出发（runRound），一张有硬伤不至于各轮全军覆没
    if (Array.isArray(masterWarms) && masterWarms.length >= 2) {
      warmCands = [warmCand];
      for (const w of masterWarms.slice(1)) {
        const st = { rows: w.rows, blocks: w.blocks, pads: w.pads };
        if (SPRAY_RELAY && w.sprayRelay) {
          if (useStreets && w.streets?.length) st.streets = w.streets;
          warmCands.push({ st, L: evalState(st), sprayRelay: true });
        } else warmCands.push({ st, L: evalState(st) });
      }
    }
  }
  // 邻域：排版内核改队的顺序和行宽（typesetNeighbor），否则照旧搬块
  // 合并、挪台不让超运力（routeOptions.capMoves，默认限）：auto 热启动那次 planFrame 关掉（plan/index.js）
  const capMoves = routeOptions.capMoves !== false;
  const step = routeOptions.core === 'typeset' ? (st, rand, hot, progress) => typesetNeighbor(graph, st, rand, hot, usable, caps, stations, gapsOn, aspect, progress) : (st, rand, hot) => neighbor(graph, st, rand, usable, useStreets, hot, masterCaps, capMoves);
  return { graph, routeOptions, evalState, useStreets, usable, cands, step, iterations, restarts, seed, candidateLimit, snapshotMs, onSnapshot, warmCand, warmCands, caps, gapsOn, aspect };
}

// 提前把初始解算好（只为填 candsMemo）：planLineAsync 派完各轮退火、等线程回来之前在主线程调它，初始解和搜索并行算。
// 必须和 mergeRounds 传同一个 options（req.options）才命中：candsMemo 的键只看 routeOptions 和 initial，不看 timeLimit / onSnapshot
export function precompute(graph, options = {}) {
  prepare(graph, options, false);
}

const keep = (st, layout) => ({ layout, rows: clone(st.rows), pads: { ...st.pads }, blocks: { ...st.blocks }, streets: [...(st.streets || [])], ...(st.seq ? { seq: st.seq.slice(), W: st.W } : {}), ...(st.bays ? { bays: st.bays.map((b) => ({ ...b })) } : {}), ...(st.gaps ? { gaps: st.gaps.slice() } : {}) });

/** 两个列表逐项相同 */
const sameList = (a, b) => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
/** 两个对象的键（连先后次序）和值都相同；same 比较值 */
const sameDict = (a, b, same) => {
  if (a === b) return true;
  const ka = Object.keys(a);
  if (!sameList(ka, Object.keys(b))) return false;
  for (const k of ka) if (!same(a[k], b[k])) return false;
  return true;
};
const sameBlock = (a, b) => a === b || sameDict(a, b, (x, y) => x === y);
/**
 * 邻域动作有时没改状态（空列改回原值、只有一块的行镜像、一块和自己交换、挪回原位……）：route() 确定、只看行、块、空列和辅路，
 * 结果和当前状态的一样，不用再算。键的先后也要一样（route 里遍历块、空列的次序会影响结果），严一点只会少省几次
 */
function sameState(a, b) {
  if (a.rows !== b.rows) {
    if (a.rows.length !== b.rows.length) return false;
    for (let i = 0; i < a.rows.length; i++) if (!sameList(a.rows[i], b.rows[i])) return false;
  }
  return sameDict(a.pads || {}, b.pads || {}, (x, y) => x === y) && sameDict(a.blocks || {}, b.blocks || {}, sameBlock) && sameList(a.streets || [], b.streets || []);
}
const better = (a, b) => (a.feasible !== b.feasible ? a.feasible : a.cost < b.cost);

/**
 * 邻域动作的账（routeOptions.moveStats === true，默认关、实验用）：每轮按「动作名 → 当时最要紧的硬罚种类」记每种动作提了几次、
 * 怎么收场的，看哪种动作值得多挑。只读：不抽随机数、不多算、不改状态。每格的数：
 * n 提了几次；same 没改状态；early 被提前拒绝；rej 算完了没接受；acc 接受了（same + early + rej + acc = n）；
 * down 接受了且代价比当前低；hard 接受了且硬罚合计比当前低；best 刷新了这一轮的最好。
 * nByTenth、accByTenth：按进度十等分的提出次数、接受次数（acc 同上，不含 same）。
 * early 和 rej 怎么分看 route() 提前排分拣器那一问开没开（earlySorters 'auto' 按用时自适应），同样的搜索跑两遍可能分得不一样，两者之和不变
 */
const MOVE_FIELDS = ['n', 'same', 'early', 'rej', 'acc', 'down', 'hard', 'best'];
const newMoveStats = () => ({ moves: {}, nByTenth: new Array(10).fill(0), accByTenth: new Array(10).fill(0) });
const moveCell = (stats, move, kind) => {
  const byKind = (stats.moves[move] ??= {});
  return (byKind[kind] ??= Object.fromEntries(MOVE_FIELDS.map((f) => [f, 0])));
};
/** 把 from 的账加进 into */
function addMoveStats(into, from) {
  for (const [move, byKind] of Object.entries(from.moves)) for (const [kind, c] of Object.entries(byKind)) {
    const cell = moveCell(into, move, kind);
    for (const f of MOVE_FIELDS) cell[f] += c[f];
  }
  for (let t = 0; t < 10; t++) {
    into.nByTenth[t] += from.nByTenth[t];
    into.accByTenth[t] += from.accByTenth[t];
  }
  return into;
}
/** 最要紧的硬罚（不是软罚、amount 最大的那条，并列取先出现的）的种类，没有硬罚是 none */
const topHardKind = (L) => {
  let top = null;
  for (const x of L.penalties || []) if (!softKind(x.kind) && (top === null || (x.amount ?? 0) > (top.amount ?? 0))) top = x;
  return top ? top.kind : 'none';
};
/** 硬罚合计（非软罚的 amount 之和） */
const hardSum = (L) => {
  let sum = 0;
  for (const x of L.penalties || []) if (!softKind(x.kind)) sum += x.amount ?? 0;
  return sum;
};

// 主干接力只换起点。按下一段的选项重排，避免把放宽层数、改集装上限带来的降罚算成骨架改善。
// 上次试过的水平没再改善就用回原起点；真实漏喷、同一处重复报的硬伤只在硬罚相等时分先后。
export function relayStarts(graph, options, pick, tried, gain) {
  const { masterWarm, masterWarms: starts, routeOptions: ro, restarts = SEARCH_RESTARTS } = options;
  if (!SPRAY_RELAY || ro.core === 'typeset' || !masterWarm || !Array.isArray(starts) || starts.length < 2 || restarts < 3 ||
      pick.layout.feasible || !pick.rows?.length || pick.layout.laneRepair) return tried;
  const { rows, blocks, pads, streets, layout } = pick;
  const st = { rows, blocks, pads, ...(ro.streets === true && streets?.length ? { streets } : {}), sprayRelay: true };
  const hard = hardSum(route(graph, rows, ro, pads, blocks, st.streets));
  if (tried && hard > tried.hard) return tried;
  const miss = layout.sprayMissed ?? Infinity;
  const sites = new Set(layout.penalties.filter((p) => !softKind(p.kind)).map((p) =>
    p.ch != null ? 'ch' + p.ch : JSON.stringify([p.leg, p.item, p.bids?.slice().sort()]))).size;
  if (tried && hard === tried.hard && (miss > tried.miss || (miss === tried.miss && sites >= tried.sites))) return tried;
  const penalty = (s) => hardSum(route(graph, s.rows, ro, s.pads, s.blocks));
  const floor = Math.min(penalty(masterWarm), ...starts.slice(1).map(penalty));
  if (!(Math.max(hard, hardSum(layout)) < floor * (1 - gain))) return tried;
  // 默认三张，换第 3、6、9、12 轮。张数不同时展开原来的轮转，非接力轮仍用原下标。
  // 没开 warmAll 时只有从 0 数的偶数轮用骨架，每六轮换其中两轮。
  const n = starts.length === 3 && ro.warmAll === true ? 3 : restarts;
  options.masterWarms = Array.from({ length: n }, (_, s) => {
    const use = ro.warmAll === true ? s % 3 === 2 : s % 6 === 2 || s % 6 === 4;
    return use ? st : starts[s % starts.length];
  });
  return { hard, miss, sites };
}

/**
 * 工作量的账（routeOptions.workStats === true，默认关、调参用，见 work.js）：每轮一份，只读（不抽随机数、不多算、不改状态）。
 * 稳的几项（同样的输入和种子、换机器、换线程数、两种驱动都一样）：
 *   steps 走了几步；same 邻域没改状态（不用算）；repeat 这一轮里提过的排法又被提出（多半按记下的结果判，不用再算）；
 *   其余的是头一回见的排法，按「关着提前排分拣器时会在哪儿收场」分：pre 高架之前那一问就拒了，want 补上分拣器位那一问拒了
 *   （这两问在 earlySorters 自适应开关之前，见 route.js 的 routeStage），late 往后才拒（提前排的分拣器那一问、高架里、打分里或算完了没接受），
 *   acc 算完了接受；start 这一轮起点评估了几次（0 或 1）；polish、polishRej 定点精修评估了几次、其中提前收手的；
 *   cut 是 1 时这一轮（或精修）是到了时间上限停的，步数跟机器快慢走，不稳。
 * 不稳的一项：routeCalls 这一轮实际调了几次 route()（同一排法再被提出时用不用重算，跟提前排分拣器那一臂当时拒没拒有关）。
 * moveStats 的 early / rej 不稳也是这个原因：那一臂开着时，有的排法在提前排分拣器那一问就被拒（early），关着时要算完才被接受判断拒掉（rej）；
 * 臂按用时自适应，两次跑开的时机不同，拒的总数（early + rej）一样，分法不一样
 */
const newRoundWork = (s) => ({ s, steps: 0, same: 0, repeat: 0, pre: 0, want: 0, late: 0, acc: 0, start: 0, polish: 0, polishRej: 0, cut: 0, routeCalls: 0 });
// 评估初始解那一步按「同一份初始解在这条线上第几次要」记（逻辑上的 candsMemo：和上一段搜索的图、走线参数、初始排法都一样就当记下了，
// 同单线程驱动；多线程驱动实际在各线程里各算各的，见 index.js 的账）
let workInitKey = null;
/** 这一段搜索在评估初始解、热启动、收尾上的活（逻辑上的，两种驱动一样）。states 初始解几个，unique 去掉一模一样的还剩几个，fresh 是 0 时这一份上一段刚评估过 */
function initWork(P, graph, initial) {
  const key = exactKey([P.routeOptions, initial ?? null]);
  const fresh = !(key !== null && workInitKey?.graph === graph && workInitKey.key === key);
  workInitKey = key === null ? null : { graph, key };
  const seen = new Set();
  let unique = 0;
  for (const c of P.cands) {
    const k = exactKey([c.st.rows, c.st.blocks, c.st.pads, c.st.streets || []]);
    if (k === null || !seen.has(k)) unique++;
    if (k !== null) seen.add(k);
  }
  return { states: P.cands.length, unique, fresh: fresh ? 1 : 0, warm: P.warmCands ? P.warmCands.length : P.warmCand ? 1 : 0, conclude: 0 };
}

/** 0..65535 的整数（−0 也算 0：route 里空列、台数、辅路的 −0 和 0 算出来一样） */
const small = (v) => (v & 0xffff) === v;
/**
 * 同一轮退火里评估过的排法：记下 route() 问过的代价下限（opt.rejectFloor 收到的 floor，按先后）和算完时的代价。冷下来以后
 * 同一个邻居常被提好几次，再被提出时按记下的数判，不用再算（见 runRound 的 evalSearch）。键和 sameState 一样严，
 * 块 ID、组 ID 按第一次出现编成小整数，连同各段的个数和数值逐个编成一个字符（都要是 0..65535 的整数，否则不记）。
 * 表满 limit 个就整张挪去旧表、开新表，最多记 2 × limit 个（同一个排法隔得最远的也就两千多次评估）
 */
function stateMemo(limit = 2048) {
  const ids = new Map();
  const id = (s) => {
    let v = ids.get(s);
    if (v === undefined) ids.set(s, (v = ids.size + 1));
    return v;
  };
  const buf = [];
  let now = new Map();
  let old = new Map();
  const set = (k, e) => {
    now.set(k, e);
    if (now.size >= limit) {
      old = now;
      now = new Map();
    }
  };
  return {
    set,
    get(k) {
      let e = now.get(k);
      if (e === undefined && (e = old.get(k)) !== undefined) set(k, e);
      return e;
    },
    /** 排法的键；有别的值（不是 0..65535 的整数、块不是 { gid, n }）时返回 null，不记 */
    key(x) {
      const { rows, pads, blocks } = x;
      const streets = x.streets || [];
      if (!blocks || !pads || !small(rows.length) || !small(streets.length)) return null;
      buf.length = 0;
      buf.push(rows.length);
      for (const row of rows) {
        if (!small(row.length)) return null;
        buf.push(row.length);
        for (const bid of row) buf.push(id(bid));
      }
      // 空列、块按对象里的先后逐个编（和 sameState 一样严：键的先后不同就算不同的排法），个数先占一格、编完再填
      let at = buf.length;
      let n = 0;
      buf.push(0);
      for (const bid in pads) {
        const v = pads[bid];
        if (!small(v)) return null;
        buf.push(id(bid), v);
        n++;
      }
      if (!small(n)) return null;
      buf[at] = n;
      at = buf.length;
      n = 0;
      buf.push(0);
      for (const bid in blocks) {
        const b = blocks[bid];
        if (!b || typeof b.gid !== 'string' || !small(b.n)) return null;
        buf.push(id(bid), id(b.gid), b.n);
        n++;
      }
      if (!small(n)) return null;
      buf[at] = n;
      buf.push(streets.length);
      for (const v of streets) {
        if (!small(v)) return null;
        buf.push(v);
      }
      if (ids.size > 0xffff) return null;
      return String.fromCharCode.apply(null, buf);
    },
  };
}

/** 候选存档：每种宽 × 高留代价最低的一个，最多 limit 个（超出时删掉最差的）。最终放站和供电后再决定用哪个 */
function makeArchive(limit) {
  const map = new Map();
  return {
    map,
    remember(st, L) {
      if (!L.feasible) return;
      const k = `${L.width}:${L.height}`;
      if (!map.has(k) || L.cost < map.get(k).layout.cost) map.set(k, keep(st, L));
      if (map.size > limit) {
        const worst = [...map.entries()].sort((a, b) => b[1].layout.cost - a[1].layout.cost)[0][0];
        map.delete(worst);
      }
    },
  };
}

/**
 * 第 s 轮退火：从第 s 个初始解出发（用完了就从扰动后的解出发），更新 archive，返回这一轮自己最好的那张。
 * 每轮的 best 都从排序后第 0 个初始解记起，和前面几轮搜到什么无关（定点精修修的是它），两种驱动才一样；跨轮取最好的由调用的一方做
 * （optimize、mergeRounds）。carried：单线程驱动前面几轮最好的那张，只给实时预览报「目前最好」用，不影响结果。
 * stats：这一轮动作的账（newMoveStats，routeOptions.moveStats 开着时才给），定点精修不记
 */
function runRound(P, s, roundEnd, archive, carried = null, stats = null, work = null) {
  const { graph, routeOptions, evalState, cands, step, iterations, seed, snapshotMs, onSnapshot, warmCands } = P;
  const warmCand = warmCands ? warmCands[s % warmCands.length] : P.warmCand; // 几张骨架时轮流（见 prepare）
  let best = keep(cands[0].st, cands[0].L);
  const rand = rng(seed + s * 1013);
  // 接力：偶数轮都从上一段最好那张（主干内核热启动时是排版内核最好那张）出发，起始温度低十倍，是在它附近细修；各轮靠各自的随机数分开。
  // 不先随机挪几步：大线挪一步整张重新断行，一条惩罚的图挪完常常变成几十条，低温退不回来。
  // 每轮都接力（routeOptions.warmAll === true，默认关，网页和考卷的三档都开）：只管主干内核热启动（masterWarm），奇数轮也从那张出发；排版内核的接力照旧偶数轮
  const relay = warmCand && (s % 2 === 0 || (routeOptions.warmAll === true && routeOptions.core !== 'typeset'));
  // 单线程各轮共用存档。只给这轮新留下的候选做标记，收尾时保护原轮次已经排出的图。
  const previous = relay && warmCand.sprayRelay ? new Set(archive.map.values()) : null;
  let st = relay ? warmCand.st : cands[s % cands.length].st;
  if (!relay && s >= cands.length) for (let k = 0; k < 10; k++) st = step(st, rand, null);
  let cur = relay ? warmCand.L : evalState(st);
  const route0 = WORK.route;
  if (work !== null && !relay) work.start = 1;
  if (relay) {
    archive.remember(st, cur);
    if (better(cur, best.layout)) best = keep(st, cur);
  }
  const t0 = Math.max(20, cur.cost * (relay ? 0.005 : 0.05));
  const t1 = 0.5;
  let T = t0;
  // 提前拒绝：route() 一步算到代价下限 floor 就问一句 opt.rejectFloor（route.js 的 layout、layout/score.js 的 scoreLayout 里问）：
  // 偷看接受判断要抽的随机数（不往前走），按 floor 都接受不了（留 1e-9 余量盖过舍入）就一定被拒，后面最费时的几步不用算；被拒的照样抽掉这个数
  const rejects = (floor) => floor > cur.cost && (cur.cost - floor) / T < Math.log(rand.peek()) - 1e-9;
  let floors = null; // 这次 route() 问过的下限（记进 memo）
  const searchOptions = {
    ...routeOptions,
    rejectFloor: (floor) => {
      if (floors) floors.push(floor);
      return rejects(floor);
    },
  };
  // 同一个排法再被提出时（stateMemo），route() 确定，按记下的下限和代价照原来的规则判：有下限现在会被拒，或算完过、偷看随机数不接受 → rejected；
  // 接受且是最近接受过的几个排法之一（平台上 A、B 代价相等，常来回接受）就用它当时的结果；否则照常调 route()。和重算一样只抽掉一个随机数
  const memo = stateMemo();
  const recent = [{ st, L: cur }]; // 最近接受的 4 个排法和结果（布局只读，共用不会被改）
  let stepKey = null; // 这一步排法的键（工作量的账认「头一回见」用）
  const seenKeys = work !== null ? new Set() : null;
  const evalSearch = (x) => {
    const key = memo.key(x);
    stepKey = key;
    const seen = key === null ? undefined : memo.get(key);
    if (seen) {
      for (const f of seen.floors) if (rejects(f)) return { rejected: true, cost: f };
      if (seen.cost !== undefined) {
        if (!(seen.cost <= cur.cost || rand.peek() < Math.exp((cur.cost - seen.cost) / T))) return { rejected: true, cost: seen.cost };
        for (const r of recent) if (sameState(r.st, x)) return r.L;
      }
    }
    floors = [];
    const L = route(graph, x.rows, searchOptions, x.pads, x.blocks, x.streets || []);
    if (key !== null) memo.set(key, { floors, cost: L.rejected ? undefined : L.cost });
    floors = null;
    return L;
  };
  // 实时预览的快照：借每 32 步那次时间检查，到点把当前状态交给钩子（只读，不影响结果）
  let nextSnap = onSnapshot && snapshotMs > 0 ? Date.now() + snapshotMs : Infinity;
  let accepted = 0;
  for (let i = 0; i < iterations; i++) {
    if ((i & 31) === 0) {
      const now = Date.now();
      if (now > roundEnd) {
        if (work !== null) work.cut = 1;
        break;
      }
      if (now >= nextSnap) {
        nextSnap = now + snapshotMs;
        // 目前最好：这一轮的没超过前面几轮带下来的那张（carried）时报带下来的
        const top = carried && !better(best.layout, carried.layout) ? carried.layout : best.layout;
        onSnapshot({ graph, s, i, iterations, T: t0 * Math.pow(t1 / t0, i / iterations), layout: cur, cost: cur.cost, best: top, bestCost: top.cost, feasible: cur.feasible, accepted });
      }
    }
    T = t0 * Math.pow(t1 / t0, i / iterations);
    const cand = step(st, rand, cur.hot, i / iterations); // 第四个参数只有排版内核用（局部重排的比例随进度变）
    let cell = null;
    let tenth = 0;
    if (stats) {
      cell = moveCell(stats, routeOptions.core === 'typeset' ? 'typeset' : lastMove, topHardKind(cur));
      cell.n++;
      tenth = Math.min(9, Math.floor((i * 10) / iterations));
      stats.nByTenth[tenth]++;
    }
    // 没改状态时直接沿用当前的结果：代价相等，下面的接受判断在 rand() 之前就成立，随机数、存档、best 都和重算一样
    const same = sameState(cand, st);
    const L = same ? cur : evalSearch(cand);
    // 工作量的账：头一回见的排法（fresh）一定调了 route()（stateMemo 里记的都见过），按它在哪儿收场记
    let fresh = false;
    if (work !== null) {
      work.steps++;
      if (same) work.same++;
      else if (stepKey !== null && seenKeys.has(stepKey)) work.repeat++;
      else {
        fresh = true;
        if (stepKey !== null) seenKeys.add(stepKey);
      }
    }
    if (L.rejected) {
      if (cell) cell.early++;
      if (fresh) {
        if (routeStage === 1) work.pre++;
        else if (routeStage === 2) work.want++;
        else work.late++;
      }
      rand(); // 注定被拒：抽掉接受判断本来要抽的那个随机数
      continue;
    }
    if (L.cost <= cur.cost || rand() < Math.exp((cur.cost - L.cost) / T)) {
      if (fresh) work.acc++;
      if (cell) {
        if (same) cell.same++;
        else {
          cell.acc++;
          stats.accByTenth[tenth]++;
          if (L.cost < cur.cost) cell.down++;
          if (hardSum(L) < hardSum(cur)) cell.hard++;
          if (better(L, best.layout)) cell.best++;
        }
      }
      if (L !== cur) {
        recent.push({ st: cand, L });
        if (recent.length > 4) recent.shift();
      }
      st = cand;
      cur = L;
      accepted++;
      archive.remember(st, cur);
      if (better(cur, best.layout)) best = keep(st, cur);
    } else {
      if (cell) cell.rej++;
      if (fresh) work.late++;
    }
  }
  // 定点精修（排版内核接力的轮）：从这一轮最好的出发，单步邻域挨个试、取最好的一步，直到没有更好的
  if (relay && best.seq) best = polish(P, best, archive, roundEnd, work);
  if (previous) {
    best.sprayRelay = true;
    for (const c of archive.map.values()) if (!previous.has(c)) c.sprayRelay = true;
  }
  if (work !== null) work.routeCalls = WORK.route - route0;
  return best;
}

/**
 * 定点精修：best 的单步邻域（围绕惩罚记下的单元）挨个评估，取最好的一步（可行优先、再比代价），有更好的就从它再来一遍。
 * 不抽随机数，只看排法本身；到时间上限就停。目前最好的那张可行时，route() 算到代价下限已经不比它低就提前收手
 * （opt.rejectFloor：下限不超过最终代价，被拒的一定比不上它；不可行时可行的哪怕代价高也算更好，就都算完）
 */
function polish(P, best, archive, roundEnd, work = null) {
  const { graph, routeOptions } = P;
  let cur = best;
  for (let pass = 0; pass < POLISH_PASSES; pass++) {
    let pick = null;
    let n = 0;
    const ref = () => (pick ?? cur).layout;
    // 这里被拒的候选不进存档（archive.remember），多拦一些就会改存档，所以不提前排分拣器（route.js 的 earlySorters）
    const fast = { ...routeOptions, earlySorters: false, rejectFloor: (floor) => ref().feasible && floor >= ref().cost };
    for (const st of polishCandidates(graph, cur, cur.layout.hot, P.caps, P.usable, P.gapsOn, P.aspect)) {
      if (++n > POLISH_BUDGET) break;
      if ((n & 15) === 0 && Date.now() > roundEnd) {
        if (work !== null) work.cut = 1;
        break;
      }
      const L = route(graph, st.rows, fast, st.pads, st.blocks, st.streets || []);
      if (work !== null) {
        work.polish++;
        if (L.rejected) work.polishRej++;
      }
      if (L.rejected) continue;
      archive.remember(st, L);
      if (better(L, ref())) pick = keep(st, L);
    }
    if (!pick) break;
    cur = pick;
  }
  return cur;
}

/**
 * 帮手线程交来的一张没解开时（只有宽高、代价、能不能用这几样，整张还是字；rust-engine.js 的 apart），解成 keep 的样子。
 * 合并、排名次都不用解开，一段搜索几十张里真用得上的只有收尾那几张。解开的记在它自己身上
 */
export function openKept(e, graph) {
  if (e.same) return openKept(e.same, graph);
  if (e.text === undefined) return e;
  return (e.full ??= openText(e.text, graph));
}

/** 收尾：同一行里紧挨着的同组两块（中间没空列）合成一块，几何完全不变，只是让结果更干净；再挑出存档里的候选 */
function conclude(P, best, history, archive, owns = null, moveStats = null, workStats = null) {
  const { evalState, cands } = P;
  for (const c of cands) if (better({ feasible: c.feasible, cost: c.cost }, best.layout)) best = keep(c.st, c.L ?? evalState(c.st));
  best = openKept(best, P.graph);
  const st = { rows: clone(best.rows), pads: { ...best.pads }, blocks: { ...best.blocks }, streets: [...(best.streets || [])] };
  let changed = false;
  // 排版内核排出来的同组相邻块是按运力、供电缝切的，合回去会超运力（不可行时只要代价没升就会收下），不合
  const merge = P.routeOptions.core !== 'typeset';
  for (const row of merge ? st.rows : []) {
    for (let i = row.length - 1; i > 0; i--) {
      const a = row[i - 1];
      const b = row[i];
      if (st.blocks[a].gid === st.blocks[b].gid && !st.pads[b]) {
        st.blocks[a] = { ...st.blocks[a], n: st.blocks[a].n + st.blocks[b].n };
        delete st.blocks[b];
        row.splice(i, 1);
        changed = true;
      }
    }
  }
  if (changed) {
    if (workStats !== null) workStats.init.conclude = 1;
    const L = evalState(st);
    if ((L.feasible || !best.layout.feasible) && L.cost <= best.layout.cost + 1e-9) {
      const merged = keep(st, L);
      if (best.sprayRelay) merged.sprayRelay = true;
      best = merged;
    }
  }
  return { ...best, history, candidates: [...archive.map.values()].sort((a, b) => a.layout.cost - b.layout.cost), ...(owns ? { skeletons: skeletonsOf(owns, skeletonCount(P.routeOptions)) } : {}), ...(moveStats ? { moveStats } : {}), ...(workStats ? { workStats } : {}) };
}

/** 带几张骨架（routeOptions.skeletons 是 2 以上的整数时，默认关、实验用）：几张，关着是 0 */
const skeletonCount = (ro) => (Number.isInteger(ro?.skeletons) && ro.skeletons > 1 ? ro.skeletons : 0);

/**
 * 各轮自己最好那张（按轮号排好）里挑 K 张交出去，planFrame 交接时给主干内核几张不同的起点：
 * 先按还剩几条硬罚（不数软罚和 slow）从少到多，再按硬罚合计（含 slow），再按代价；形状（宽 × 高）重复的只留排在前面的。
 * 每张带行、块、空列和排序看的几个数
 */
function skeletonsOf(owns, K) {
  const list = owns.map((b, i) => {
    const hard = b.layout.penalties.filter((x) => !softKind(x.kind));
    return { i, rows: b.rows, blocks: b.blocks, pads: b.pads, left: hard.filter((x) => x.kind !== 'slow').length, hard: hard.reduce((a, x) => a + (x.amount ?? 0), 0), cost: b.layout.cost, width: b.layout.width, height: b.layout.height };
  });
  list.sort((a, b) => a.left - b.left || a.hard - b.hard || a.cost - b.cost || a.i - b.i);
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const k = `${x.width}x${x.height}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const { i, ...rest } = x;
    out.push(rest);
    if (out.length >= K) break;
  }
  return out;
}

/**
 * 单线程搜索：restarts 轮退火依次跑，存档多轮共用；各轮各记各的 best，按轮次顺序取（严格更好才换），同 searchRounds + mergeRounds。
 * @returns {{layout: ReturnType<typeof route>, rows: string[][], pads: object, blocks: object, history: number[], candidates: object[]}}
 */
export function optimize(graph, options = {}) {
  const P = prepare(graph, options);
  // 时间上限（毫秒）：大产线到点就收手，返回当时最好的解；每轮平分剩余时间
  const deadline = options.timeLimit ? Date.now() + options.timeLimit : Infinity;
  const archive = makeArchive(P.candidateLimit);
  for (const c of P.cands) if (c.L) archive.remember(c.st, c.L);
  let best = keep(P.cands[0].st, P.cands[0].L);
  const history = [];
  const owns = skeletonCount(P.routeOptions) ? [] : null; // 各轮自己最好那张（带几张骨架时，见 skeletonsOf）
  const moveStats = P.routeOptions.moveStats === true ? newMoveStats() : null; // 各轮动作的账加起来
  const workStats = P.routeOptions.workStats === true ? { core: P.routeOptions.core === 'typeset' ? 'typeset' : 'master', init: initWork(P, graph, options.initial), rounds: [] } : null; // 工作量的账
  for (let s = 0; s < P.restarts; s++) {
    const roundEnd = Math.min(deadline, Date.now() + (deadline - Date.now()) / Math.max(1, P.restarts - s));
    const stats = moveStats ? newMoveStats() : null;
    const work = workStats ? newRoundWork(s) : null;
    const own = runRound(P, s, roundEnd, archive, best, stats, work);
    if (stats) addMoveStats(moveStats, stats);
    if (work) workStats.rounds.push(work);
    owns?.push(own);
    if (better(own.layout, best.layout)) best = own;
    history.push(best.layout.cost);
  }
  return conclude(P, best, history, archive, owns, moveStats, workStats);
}

/**
 * 并行搜索的一份活：只跑 rounds 里列出的那几轮（各轮各自一份存档和 best），交给 mergeRounds 合并。
 * 给后台线程用：输入输出都能被结构化克隆。
 */
export function searchRounds(graph, options = {}, rounds = []) {
  const P = prepare(graph, options);
  const deadline = options.timeLimit ? Date.now() + options.timeLimit : Infinity;
  return rounds.map((s, i) => {
    const archive = makeArchive(P.candidateLimit);
    for (const c of P.cands) if (c.L) archive.remember(c.st, c.L);
    // 这个线程分到的几轮平分剩余时间
    const roundEnd = Math.min(deadline, Date.now() + (deadline - Date.now()) / Math.max(1, rounds.length - i));
    const stats = P.routeOptions.moveStats === true ? newMoveStats() : null;
    const work = P.routeOptions.workStats === true ? newRoundWork(s) : null;
    const best = runRound(P, s, roundEnd, archive, null, stats, work);
    return { s, best, archive: [...archive.map.values()], ...(stats ? { moveStats: stats } : {}), ...(work ? { workStats: work } : {}) };
  });
}

/**
 * 合并各线程跑出来的轮次：按轮次顺序取 best（严格更好才换，和单线程一样平局留先跑的），
 * 存档按宽 × 高取代价最低的、保留前 candidateLimit 个。没有时间上限时结果与 optimize 一致，
 * 只有存档满了以后、代价并列的候选留哪个可能不同（optimize 多轮共用一份存档，这里每轮一份再合并）。
 */
export function mergeRounds(graph, options = {}, parts = []) {
  const P = prepare(graph, options, false);
  const sorted = parts.slice().sort((a, b) => a.s - b.s);
  const archive = makeArchive(P.candidateLimit);
  for (const c of P.cands) if (c.L) archive.remember(c.st, c.L);
  let best = keep(P.cands[0].st, P.cands[0].L);
  const history = [];
  for (const part of sorted) {
    for (const e of part.archive) {
      const k = `${e.layout.width}:${e.layout.height}`;
      const old = archive.map.get(k);
      if (!old || e.layout.cost < old.layout.cost) archive.map.set(k, e);
    }
    if (better(part.best.layout, best.layout)) best = part.best;
    history.push(best.layout.cost);
  }
  const top = [...archive.map.entries()].sort((a, b) => a[1].layout.cost - b[1].layout.cost).slice(0, P.candidateLimit);
  archive.map.clear();
  for (const [k, v] of top) archive.map.set(k, v);
  // 各轮动作的账按轮次顺序加起来（同 optimize）
  const moveStats = P.routeOptions.moveStats === true ? sorted.reduce((a, part) => (part.moveStats ? addMoveStats(a, part.moveStats) : a), newMoveStats()) : null;
  // 工作量的账：各轮的按轮号排好，初始解那一步按逻辑上的记（同 optimize）
  const workStats = P.routeOptions.workStats === true ? { core: P.routeOptions.core === 'typeset' ? 'typeset' : 'master', init: initWork(P, graph, options.initial), rounds: sorted.map((part) => part.workStats).filter(Boolean) } : null;
  return conclude(P, best, history, archive, skeletonCount(P.routeOptions) ? sorted.map((part) => part.best) : null, moveStats, workStats);
}
