// 叠带交给 Rust（rust/crates/fold）的几个入口，图和活逐字一样（换边除外：turns，JS 没有）：整件事（openTask、nextTask，whole.js 用），做不了整件的还有里头最费的几个紧凑循环。
// 用不了时每个函数返回 undefined（openTask 是 null），调用方照原来的 JS 做。
//
// 数直接放进 wasm 的内存：进来的写在 dsp_fold_buf 给的那块，交回来的在各函数返回的地址。wasm 的内存变大（grow）时旧视图全作废，
// 所以视图每次现取（views），不跨调用留着；site.block 这些 JS 自己用的数组也不放在 wasm 里，要走线了整块抄过去。
import { FACE_EW, SORTER_FACE_GAP } from '../../gamedata.js';
import { foldEngine, foldFailed, foldGrew } from '../rust-engine.js';
import { NEARLY } from './common.js';

let ex = null; // 这次叠带用的导出；null 是照 JS 做
let owner = null; // 哪次叠带（Meter）的，别的都照 JS 做
let trapped = false;

/** 开始一次叠带（index.js 的 fold）：拿引擎，上一次记着的全清掉。刚崩过的这次照 JS 做 */
export function startFold(meter, strict = false) {
  owner = meter;
  ex = trapped ? null : foldEngine();
  trapped = false;
  sent = null;
  held = [];
  known = new WeakMap();
  ways.clear();
  if (!ex) {
    if (strict) { owner = null; throw Error('工作量实验无法启动 Rust 叠带'); }
    return;
  }
  try {
    ex.dsp_fold_reset(FACE_EW[0], FACE_EW[1], SORTER_FACE_GAP);
    size = ex.memory.buffer.byteLength;
  } catch (e) {
    foldFailed(e);
    ex = null;
    if (strict) { owner = null; throw e; }
  }
}
/** 这次叠完了：大图用的几块大数组还给引擎（约每格 1 KB，留着的话这个线程下次搜索不够用） */
export function endFold(strict = false) {
  try {
    ex?.dsp_fold_reset(FACE_EW[0], FACE_EW[1], SORTER_FACE_GAP);
  } catch (e) {
    foldFailed(e); // 图已经叠好了，只是下次换个实例
    if (strict) throw e;
  } finally {
    ex = owner = null;
    trapped = false; // 实验模式出错时直接收工，没有紧接着的 JS 重试去清标志
  }
}
/** 这次叠带里 wasm 崩过：图不能要，index.js 从头再叠一遍（那一遍照 JS 做） */
export const wasmTrapped = () => trapped;
function broken(e) {
  foldFailed(e);
  ex = null;
  trapped = true;
  throw e;
}
/** 叫 wasm 里的 name。返回 0 的是数不对，也当崩了 */
function call(name, ...args) {
  let r;
  try {
    r = ex[name](...args);
  } catch (e) {
    broken(e);
  }
  if (r === 0) broken(new Error(`${name} 的数不对`));
  return r;
}
let f64 = new Float64Array(0);
let u8 = null;
let size = 0; // 引擎的内存多大
/** 现在的内存当 f64、当字节看 */
function views() {
  const { buffer } = ex.memory;
  if (f64.buffer !== buffer) {
    f64 = new Float64Array(buffer);
    u8 = new Uint8Array(buffer);
    if (buffer.byteLength > size) foldGrew(size, buffer.byteLength);
    size = buffer.byteLength;
  }
  return f64;
}
const MAX_LEVELS = 6; // 走线最多几个高度
/** 要一块放得下 n 个数的，返回从 f64 的第几个起 */
const room = (n) => call('dsp_fold_buf', n) / 8;

/** 账和后面的数从第几个起：[取了几次堆, 走了几条线, 落列几步, 排了几次通道, …] */
function readTally(meter, at) {
  const v = views();
  let p = at / 8;
  for (const k of ['pops', 'finds', 'seats', 'plans']) meter[k] = v[p++];
  return p;
}
/** 整件事交给 Rust（whole.js）：data 是摊好的图。做好底子了返回 { least 估得最小的底子有多大 }；没有引擎、旧的 wasm、那边做不了返回 null，照旧做 */
export function openTask(meter, data) {
  if (!ex?.dsp_fold_open || meter !== owner) return null;
  const o = room(data.length);
  views().set(data, o);
  let at;
  try {
    at = ex.dsp_fold_open(data.length);
    if (!at) ex.dsp_fold_reset(FACE_EW[0], FACE_EW[1], SORTER_FACE_GAP); // 读了一半的不留
  } catch (e) {
    broken(e);
  }
  if (!at) return null;
  const p = readTally(meter, at);
  return { least: f64[p] ? f64[p + 1] : undefined };
}
/** 接着走，直到下一张走通的，交给 read(数, 从第几个起)；没有了返回 { why }。ok：上一张要了没有 */
export function nextTask(meter, ok, read) {
  const p = readTally(meter, call('dsp_fold_next', ok ? 1 : 0));
  return f64[p] ? read(f64, p + 1) : { why: String.fromCharCode(...f64.subarray(p + 2, p + 2 + f64[p + 1])) };
}

let sent = null; // 哪一批线已经送进去了（cutFast 送的，接着 routeFast 就不用再送）
/** 图和线送进引擎，做不了返回 false。R 是 Router，只用它的尺寸、block、meter */
function send(R, nets) {
  if (!ex || R.meter !== owner || R.Z > MAX_LEVELS) return false;
  const { W, H, Z, N, block } = R;
  const head = Math.ceil(N / 8);
  let size = head;
  for (const n of nets) size += 3 + 6 * (n.src.length + n.dst.length);
  let o = room(size);
  const m = views();
  u8.set(N === block.length ? block : block.subarray(0, N), o * 8);
  o += head;
  for (const { src, dst, length } of nets) {
    m[o++] = src.length;
    m[o++] = dst.length;
    m[o++] = length;
    for (const s of src) {
      m[o++] = s.node;
      m[o++] = s.leave ?? 4;
      m[o++] = -1;
      m[o++] = s.flat ? 1 : 0;
      m[o++] = s.cost ?? 0;
      m[o++] = s.port == null ? -1 : s.port - R.firstPort;
    }
    for (const t of dst) {
      m[o++] = t.node;
      m[o++] = t.enter ?? -1;
      m[o++] = t.notEnter ?? -1;
      m[o++] = t.flat ? 1 : 0;
      m[o++] = 0;
      m[o++] = t.port == null ? -1 : t.port - R.firstPort;
    }
  }
  call('dsp_fold_route', W, H, Z, R.count - R.firstPort, nets.length);
  return true;
}

/** Router.cutOff。用不了返回 undefined */
export function cutFast(R, nets) {
  if (!send(R, nets)) return undefined;
  sent = nets;
  return call('dsp_fold_cut') - 2;
}

/** 照走上一回的那几条线送进去，起头。rough：它们还没取直过 */
function begin(nets, start, rough, doubt) {
  const kept = start?.flatMap((p, i) => (p ? [[i, nets[i].src.indexOf(p.from), nets[i].dst.indexOf(p.to), p.cells.length, ...p.cells]] : [])) ?? [];
  let o = room(kept.reduce((n, l) => n + l.length, 0));
  const m = views();
  for (const l of kept) {
    m.set(l, o);
    o += l.length;
  }
  call('dsp_fold_start', doubt, kept.length, rough ? 0 : 1);
}

/** Router.run 整个在 Rust 里做；stop() 每轮出来问一次。返回值同 run，用不了返回 undefined */
export function routeFast(R, nets, { rounds, stop, room: watch, start = null, rough = false, doubt = -1 }) {
  if (sent !== nets && !send(R, nets)) return undefined;
  sent = null;
  begin(nets, start, rough, doubt);
  const { W, H, A, meter } = R;
  const { finds, pops } = meter;
  /** 交回来的从第几个数起；账先记上 */
  const read = (at) => {
    const v = views();
    meter.finds = finds + v[at / 8];
    meter.pops = pops + v[at / 8 + 1];
    return at / 8 + 2;
  };
  /** 从第 p 个数起，每条线怎么走的；0 格的是 null */
  const pathsAt = (p) => {
    const v = views();
    return nets.map(({ src, dst }) => {
      const from = src[v[p]];
      const to = dst[v[p + 1]];
      const n = v[p + 2];
      p += 3;
      const cells = new Array(n);
      for (let i = 0; i < n; i++) cells[i] = R.at(v[p + i]);
      p += n;
      return n ? { from, to, cells } : null;
    });
  };
  let how = -1;
  for (let left = rounds; left; left--) {
    const at = read(call('dsp_fold_step')); // 先叫完再取视图：这一步里内存可能变大
    how = views()[at];
    if (how !== -1 || stop()) break;
  }
  if (how >= 0) return { ok: false, dead: how };
  if (how !== -2) {
    const p = read(call('dsp_fold_clashes'));
    const v = views();
    // 没撞的是有线自己绕回来了，也算一处
    const clashes = v[p] || 1;
    const at = Array.from({ length: v[p + 1] }, (_, i) => R.at(v[p + 2 + i]));
    return { ok: false, clashes, at, paths: clashes > NEARLY ? null : pathsAt(read(call('dsp_fold_almost'))) };
  }
  if (watch) {
    const at = room(Math.ceil(A / 8)) * 8;
    views();
    for (let y = 0, r = 0; y < H; y++) for (let x = 0; x < W; x++, r++) u8[at + r] = watch.fits(x, y) ? 1 : 0;
  }
  return { ok: true, paths: pathsAt(read(call('dsp_fold_paths', watch ? watch.net : -1))) };
}

// 通道：段、分拣器摊平了放在 wasm 的一个位子里，同一批段（segs 数组）只送一次；位子轮着用，被别的占了就重送
const SLOTS = 256;
const MAX_ROWS = 32;
const MAX_SEGS = 64;
const MAX_SORTERS = 4096;
const MAX_WAY = 31; // 一根分拣器最多几个槽
let held = []; // 每个位子放着谁
let turn = 0;
let known = new WeakMap(); // segs → 摊平的
const ways = new Map(); // 槽的排法 → 编号

/** 一批分拣器摊平；有做不了的返回 null。S 是 seatPrep 的（每根的槽已经照远近排好） */
function flatten(P, c, segs, S) {
  if (S.n > MAX_SORTERS) return null;
  const way = [];
  for (const w of S.way) {
    if (!ways.has(w)) {
      const n = w.k.length;
      if (n > MAX_WAY) return null;
      const o = room(2 * n);
      const m = views();
      m.set(w.k, o);
      m.set(w.off, o + n);
      ways.set(w, call('dsp_fold_way', n) - 1);
    }
    way.push(ways.get(w));
  }
  const bottom = c ? P.rows[c - 1].cy + P.rows[c - 1].above + 1 : 0;
  const out = [P.rows[c - 1]?.above ?? 0, P.rows[c]?.below ?? 0];
  for (const s of segs) out.push(s.a, s.b, s.dir, s.y - bottom);
  for (let i = 0; i < S.n; i++) out.push(S.seg[i], S.top[i], S.out[i], S.cx[i], S.col[i], way[i]);
  // 同一侧、同样长、同一种工厂的算一种（同 rowPrices）
  let kinds = 0;
  segs.forEach((s, seg) => {
    const by = new Map();
    for (const t of s.sorters) {
      const k = `${t.side}${t.length0}${t.most}${t.g.key}`;
      if (by.has(k)) by.get(k).n++;
      else by.set(k, { t, n: 1 });
    }
    for (const { t, n } of by.values()) out.push(seg, t.side === 'top' ? 1 : 0, t.side === 'top' ? t.g.edgeAbove : t.g.edgeBelow, t.length0, t.most, n);
    kinds += by.size;
  });
  return { data: Float64Array.from(out), segs: segs.length, sorters: S.n, kinds, raw: S.raw, slot: -1, row: null };
}

/** 这批段在哪个位子；做不了返回 null */
function seated(P, c, segs, prep) {
  let e = known.get(segs);
  if (e === undefined) {
    e = segs.length > MAX_SEGS ? null : flatten(P, c, segs, prep());
    known.set(segs, e);
  }
  if (!e || held[e.slot] === e) return e;
  const o = room(e.data.length);
  views().set(e.data, o);
  e.slot = turn++ % SLOTS;
  e.row = null;
  call('dsp_fold_channel', e.slot, e.segs, e.sorters, e.kinds);
  held[e.slot] = e;
  return e;
}
/** 怎么排（most、tries、as_is 挪行时不看）和占着的地方 */
function putOrder(meter, { blocks, gap, longer, slow, most = 0, tries = 0 }, asIs = false) {
  let o = room(7 + blocks.length * 4);
  const m = views();
  for (const v of [gap, longer, slow ? 1 : 0, meter.due, most, tries, asIs ? 1 : 0]) m[o++] = v;
  for (const b of blocks) {
    m[o++] = b.x0;
    m[o++] = b.x1;
    m[o++] = b.y0;
    m[o++] = b.y1;
  }
}

/** channelPlans（channels.js）里排法那一段，段不空、h 至少 1。prep()：seatPrep 那份，头一次才要。用不了返回 undefined */
export function plansFast(P, c, h, segs, prep, how) {
  if (!ex || P.meter !== owner || h > MAX_ROWS) return undefined;
  const e = seated(P, c, segs, prep);
  if (!e) return undefined;
  const { meter } = P;
  putOrder(meter, how, P.heights0[c] === h);
  const at = call('dsp_fold_plans', e.slot, h, how.blocks.length);
  const v = views();
  let p = at / 8;
  meter.seats += v[p++];
  return Array.from({ length: v[p++] }, () => {
    const cost = v[p++];
    const lane = p;
    const ext = p + 2 * e.segs;
    const cols = ext + 2 * e.segs;
    p = cols + e.sorters;
    return {
      cost, at: new Map(segs.map((s, i) => [s.id, [v[lane + 2 * i], v[lane + 2 * i + 1]]])), ext: new Map(segs.map((s, i) => [s.id, [v[ext + 2 * i], v[ext + 2 * i + 1]]])),
      cols: new Map(e.raw.map((t, i) => [t, v[cols + i]])),
    };
  });
}

/**
 * 挪上面那行（rows.js 的 slider）。row：{ left, right 这行最左最右, min, max 左边、右边最多到哪, rigid 只能整行挪, cx 每台的中心, mine 每根分拣器是第几台的,
 * near [{ i 跟着第几台, at 在站右边几格, d 至少离几格 }] }。返回 { cut 挪到过右边不让再挪的没有, 挪成了还有 row 每台往右几格、end 结尾在哪 }，用不了返回 undefined
 */
export function slideFast(P, c, h, segs, S, row, how) {
  if (!ex || P.meter !== owner || h > MAX_ROWS) return undefined;
  const e = seated(P, c, segs, () => S);
  if (!e) return undefined;
  if (e.row !== row) {
    const data = [row.left, row.right, row.min, row.max, row.rigid ? 1 : 0, ...row.cx, ...row.mine, ...row.near.flatMap((n) => [n.i, n.at, n.d])];
    const o = room(data.length);
    views().set(data, o);
    call('dsp_fold_row', e.slot, row.cx.length, row.mine.length, row.near.length);
    e.row = row;
  }
  const { meter } = P;
  putOrder(meter, how);
  const at = call('dsp_fold_slide', e.slot, h, how.blocks.length);
  const v = views();
  const p = at / 8;
  meter.seats += v[p];
  const cut = v[p + 1] === 1;
  if (!v[p + 2]) return { cut };
  const by = Array.from(v.subarray(p + 3, p + 3 + row.cx.length));
  return { cut, row: by, end: row.right + by.at(-1) };
}
