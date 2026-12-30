// 贴边装箱：把每份块摆进一条带（bands.js：赤道 131 行高）里的长条，每份从几种形状里挑一种（能转 180°），总宽压到最小。
//
// 做法（guided local search）：先贪心摆一遍；再一次压窄 0.6%，压窄以后撞在一起的块一份一份换形状、换位置，挑撞得最少的地方放；
// 老解不开的那几对越撞越重，逼着它们分开。解开了就再压，解不开就打乱一点重来。两块撞不撞、撞多深都查 gaps.js 的表。
//
// 不看钟，做满多少活就停：同样的候选、种子、步数，哪台机器装出来都一样。一步是 STEP_WORK 份活，一份活大约是一次比大小。
import { Gaps, FREE, RING_STEP } from './gaps.js';

/** 每次压窄几成 */
const SQUEEZE = 0.006;
/** 撞的总量这么多轮没再变小就算解不开 */
const PATIENCE = 40;
/** 一次最多解几轮 */
const MAX_SWEEPS = 400;
/** 还撞着的一对每轮加重到几倍（撞得最深的那对加满），不撞了的每轮减轻到几倍 */
const HEAVIER = 1.35;
const LIGHTER = 0.97;
/** 换位置时一份最多试几种形状 */
const VARY = 6;
/** 解不开以后：一成从头乱摆，三成从中间切开两半对调，剩下的随便换几对 */
const RESHUFFLE = 0.1;
const CUT = 0.3;
/** 南北错开一行就能躲开的，算撞得浅：南北叠着几行 × 这个数和东西向要让的列数取小 */
const VERTICAL = 2;
/** 找位置先隔几行看一处，挑中了再在上下几行里细看 */
const ROW_STEP = 3;
/** 撞着线那边的有多重：那边不会让，比两份互撞重 */
const WALL = 3;
/** 上下不叠着、只是盒子伸出来碰到的一对，深浅只看东西向 */
const NOT_STACKED = 99;

/**
 * 一步算几份活。原型的一步是「看一次钟」，同样两万步在 80 个例子上用时 0.14～2.2 秒，差 16 倍；换成数活以后，
 * 3～60 份的 60 个例子每步 49～90 微秒，差不到 2 倍（Mac mini，2026/12/24）
 */
const STEP_WORK = 30000;
/** 各种活一次折成几份（在 Mac mini 上照用时拟合的）：看一格挡不挡、看一对撞多深、贪心躲一块、每轮和每摆一份的零碎 */
const PER_CELL = 3;
const PER_PAIR = 7;
const PER_DODGE = 5;
const PER_TURN = 300;

/** 一个固定的随机数序列（xorshift32），种子一样就一样 */
export function randomFrom(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

class Packer {
  /** slots[i]：第 i 份能挑的轮廓（outline.js 的 pickOutlines）；同一个轮廓对象只算一次 */
  constructor(slots, { steps, seed, enough = 0, walls = null, circle = 0 }) {
    this.enough = enough; // 窄到这么多就不用再压
    this.circle = circle; // 一圈几格。给了就按绕一圈压：最左和最右那几份在星球背面挨着，也不许碰，压的是一圈最少要几列；没给只看总宽
    this.turn = 0; // 压到的那一圈有几列，查撞的时候隔着接缝的也算；0 是不管接缝
    this.walls = walls;
    this.work = 0;
    this.limit = steps * STEP_WORK;
    const ids = new Map();
    this.shapes = [];
    this.options = slots.map((list) => Int32Array.from(list, (s) => {
      if (!ids.has(s)) ids.set(s, this.shapes.push(s) - 1);
      return ids.get(s);
    }));
    this.byArea = this.options.map((o) => Array.from(o).sort((a, b) => this.shapes[a].area - this.shapes[b].area));
    this.gaps = new Gaps(this.shapes);
    this.H = this.gaps.H;
    const { H } = this;
    this.w = Int32Array.from(this.shapes, (s) => s.w);
    this.narrowest = Math.max(...this.options.map((o) => Math.min(...Array.from(o, (v) => this.w[v])))); // 总宽不可能比这个还窄，到了就不用再试
    this.h = Int32Array.from(this.shapes, (s) => s.h);
    // 每种形状的最下面一行能放在哪几行：平常整条带都行；轮廓带着 rows 的（whole.js）照它
    this.low = Int32Array.from(this.shapes, (s) => s.rows?.[0] ?? 0);
    this.high = Int32Array.from(this.shapes, (s) => s.rows?.[1] ?? H - s.h);
    const n = slots.length;
    this.n = n;
    this.all = Array.from({ length: n }, (_, i) => i);
    this.others = this.all.map((i) => this.all.filter((j) => j !== i));
    // 现在的摆法：第 i 份用哪个轮廓、左下角在哪
    this.shape = new Int32Array(n);
    this.x = new Int32Array(n);
    this.y = new Int32Array(n);
    this.weight = new Float32Array(n * n).fill(1); // 每一对撞起来有多重
    this.rnd = randomFrom(seed);
    this.best = null;
    this.log = [];
    this.sweeps = 0;
    this.spot = { cost: Infinity, shape: -1, x: 0, y: 0 };
    // scan 的草稿：第 y 行（按 y·n 起的一段）里挡路的块，各挡住 (from, to) 这一段、多重、南北要挪几格
    this.room = (circle ? 3 : 1) * n + (walls?.most ?? 0); // 一行最多几段。绕一圈的，一份往东、往西各转一圈还算两段
    this.from = new Int32Array(H * this.room);
    this.to = new Int32Array(H * this.room);
    this.heavy = new Float32Array(H * this.room);
    this.deep = new Int32Array(H * this.room);
    this.blocked = new Int32Array(H);
  }

  /** 活做满了没有。间距表是边用边算的，也算在里面 */
  spent() {
    return this.work + this.gaps.work >= this.limit;
  }

  pick(k) {
    return Math.floor(this.rnd() * k);
  }

  table(a, b) {
    return this.gaps.tables[a * this.gaps.n + b] ?? this.gaps.get(a, b);
  }

  // ---------- 摆法 ----------

  keep(W) {
    return { W, shape: this.shape.slice(), x: this.x.slice(), y: this.y.slice() };
  }

  restore(s) {
    this.shape.set(s.shape);
    this.x.set(s.x);
    this.y.set(s.y);
  }

  /** 现在这种摆法宽 W、不撞：比手上最好的窄就记下，返回记没记。size 是拿来比的数：总宽，绕一圈的是一圈最少要几列 */
  note(W) {
    const size = this.circle ? this.ring(W) : W;
    if (this.best && size >= this.best.size) return false;
    this.best = { ...this.keep(W), size };
    this.log.push([Math.round((this.work + this.gaps.work) / STEP_WORK), W]);
    return true;
  }

  /** 绕一圈时首尾不碰，最少要几列（同 ringOf） */
  ring(W) {
    const { shape, x, y, n, H } = this;
    let ring = W;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const gap = this.table(shape[i], shape[j])[y[j] - y[i] + H];
        if (gap !== FREE && x[i] + gap - x[j] > ring) ring = x[i] + gap - x[j];
      }
    return ring;
  }

  /** 第 i、j 两份撞得多深，不撞是 0。东西向从左边让、从右边让、南北错开，取最省的那样 */
  depth(i, j) {
    const { shape, x, y, h, H } = this;
    const dy = y[j] - y[i];
    const right = this.table(shape[i], shape[j])[dy + H]; // j 在右边时最少隔几列
    const left = this.table(shape[j], shape[i])[H - dy];
    if (right === FREE || left === FREE) return 0;
    let p = x[i] + right - x[j];
    let q = x[j] + left - x[i];
    if (p <= 0 || q <= 0) {
      if (!this.turn) return 0;
      const turn = p <= 0 ? this.turn : -this.turn; // 隔着接缝再看：j 在右边够远的往西转一圈，在左边的往东转一圈
      p += turn;
      q -= turn;
      if (p <= 0 || q <= 0) return 0;
    }
    const rows = Math.min(y[i] + h[shape[i]], y[j] + h[shape[j]]) - Math.max(y[i], y[j]);
    return Math.min(p, q, rows > 0 ? rows * VERTICAL : NOT_STACKED) + 1;
  }

  /** 第 i 份陷进线那边的块多深，不撞是 0（walls：装线北时，线南已经摆好的挡住哪几段） */
  wallDepth(i) {
    if (!this.walls) return 0;
    const { from, to } = this.walls.at(this.shapes[this.shape[i]], this.y[i]);
    let m = 0;
    for (let k = 0; k < from.length; k++) m = Math.max(m, Math.min(this.x[i] - from[k], to[k] - this.x[i]));
    return m;
  }

  /** 都在宽 W 以内、两两不撞 */
  valid(W) {
    for (let i = 0; i < this.n; i++) {
      if (this.x[i] < 0 || this.x[i] + this.w[this.shape[i]] > W || this.wallDepth(i) > 0) return false;
      for (let j = i + 1; j < this.n; j++) if (this.depth(i, j) > 0) return false;
    }
    return true;
  }

  // ---------- 开头：贪心 ----------

  /** 几种先后各贪心摆一遍，留最窄的 */
  start() {
    for (let k = 0; k < 6 && (k < 1 || this.work + this.gaps.work < this.limit * 0.9); k++) {
      const key = this.all.map((i) => -this.shapes[this.byArea[i][0]].area * (k ? 0.6 + 0.8 * this.rnd() : 1)); // 大的先摆，先后稍微打乱
      const W = this.greedy(this.all.slice().sort((a, b) => key[a] - key[b]), k % 2 ? 4 : 12);
      if (W != null && this.valid(W)) this.note(W);
    }
    this.restore(this.best);
  }

  /** 照 order 一份一份摆到最靠左的地方，每份试面积最小的 kinds 种形状；返回总宽，有一份放不下返回 null */
  greedy(order, kinds) {
    const { h, w, low, high } = this;
    const done = [];
    let W = 0;
    for (const i of order) {
      let b = null;
      for (const v of this.byArea[i].slice(0, kinds))
        for (let y = low[v]; y <= high[v]; y++) {
          const x = this.leftmost(v, y, done, b ? b.end - w[v] : 1e6);
          if (x < 0) continue;
          const end = x + w[v];
          if (!b || end < b.end || (end === b.end && h[v] > h[b.v])) b = { v, x, y, end };
        }
      if (!b) return null;
      this.shape[i] = b.v;
      this.x[i] = b.x;
      this.y[i] = b.y;
      done.push(i);
      W = Math.max(W, b.end);
    }
    return W;
  }

  /** 轮廓 v 放在第 y 行，躲开已经摆好的，最左能到第几列；超过 max 返回 -1 */
  leftmost(v, y, done, max) {
    const { from, to, H } = this;
    let m = 0;
    this.work += done.length * PER_DODGE;
    for (const j of done) {
      const d = this.y[j] - y;
      const right = this.table(v, this.shape[j])[d + H];
      if (right === FREE) continue;
      const left = this.table(this.shape[j], v)[H - d];
      if (left === FREE) continue;
      from[m] = this.x[j] - right;
      to[m++] = this.x[j] + left;
    }
    if (this.walls) {
      const wall = this.walls.at(this.shapes[v], y);
      for (let k = 0; k < wall.from.length; k++) {
        from[m] = wall.from[k];
        to[m++] = wall.to[k];
      }
    }
    let x = 0;
    for (let moved = true; moved; ) {
      moved = false;
      for (let u = 0; u < m; u++)
        if (x > from[u] && x < to[u]) {
          x = to[u];
          moved = true;
          if (x > max) return -1;
        }
    }
    return x <= max ? x : -1;
  }

  // ---------- 压窄 ----------

  /** 第 i 份在 list 这些形状里挑一处撞得最轻的地方放（按 weight 加权），宽度不超过 W；找不到时 shape 是 -1 */
  bestSpot(i, list, W) {
    const s = this.spot;
    s.cost = Infinity;
    s.shape = -1;
    s.x = 0;
    s.y = 0;
    for (const v of list) if (this.scan(i, v, W, this.firstRow(v), this.H, ROW_STEP)) return s;
    if (s.shape >= 0) {
      const { shape: v, y } = s;
      this.scan(i, v, W, y - ROW_STEP + 1, y - 1, 1) || this.scan(i, v, W, y + 1, y + ROW_STEP - 1, 1);
    }
    return s;
  }

  /** 隔几行看一处，从哪行看起。只有一两行能放的（轮廓带着 rows）也要看得到 */
  firstRow(v) {
    const y = this.low[v] + this.pick(ROW_STEP);
    return this.shapes[v].rows ? Math.min(y, this.high[v]) : y;
  }

  /** 第 i 份用轮廓 v 摆在 y0、y0 + step……y1 这些行，更轻的记进 spot；找到一处完全不撞的就停，返回 true */
  scan(i, v, W, y0, y1, step) {
    const { shape, y: ys, x: xs, h, weight, others, blocked, from, to, heavy, deep, n, H, turn, room: wide } = this;
    const hv = h[v];
    const low = this.low[v];
    const top1 = this.high[v];
    const wmax = W - this.w[v];
    if (top1 < low || wmax < 0) return false;
    if (y0 < low) y0 = low;
    if (y1 > top1) y1 = top1;
    for (let y = y0; y <= y1; y += step) blocked[y] = 0;
    const list = others[i];
    this.work += list.length * Math.max(0, Math.floor((y1 - y0) / step) + 1) * PER_CELL;
    for (let u = 0; u < list.length; u++) {
      const j = list[u];
      const vj = shape[j];
      const right = this.table(v, vj);
      const left = this.table(vj, v);
      const xj = xs[j];
      const yj = ys[j];
      const top = yj + h[vj];
      const wt = weight[i * n + j];
      const { most } = this.gaps;
      for (let x = xj - turn; x <= xj + turn; x += turn || 1) { // 绕一圈的，往西、往东各转一圈的那两份也挡
        if (x !== xj && (x + most <= 0 || x - most >= wmax)) continue; // 离接缝远，转过去够不着
        for (let y = y0; y <= y1; y += step) {
          const a = right[yj - y + H];
          if (a === FREE) continue;
          const b = left[y - yj + H];
          if (b === FREE) continue;
          const lo = x - a;
          const hi = x + b;
          if (hi <= lo || hi <= 0 || lo >= wmax) continue; // 挡的那一段全在框外
          const k = y * wide + blocked[y]++;
          from[k] = lo;
          to[k] = hi;
          heavy[k] = wt;
          const rows = (y + hv < top ? y + hv : top) - (y > yj ? y : yj);
          deep[k] = rows > 0 ? rows * VERTICAL : NOT_STACKED;
        }
      }
    }
    if (this.walls) this.addWalls(v, y0, y1, step, wmax);
    for (let y = y0; y <= y1; y += step) if (this.scanRow(v, y, wmax)) return true;
    return false;
  }

  addWalls(v, y0, y1, step, wmax) {
    const { blocked, from, to, heavy, deep, room } = this;
    for (let y = y0; y <= y1; y += step) {
      const wall = this.walls.at(this.shapes[v], y);
      for (let k = 0; k < wall.from.length; k++) {
        if (wall.to[k] <= 0 || wall.from[k] >= wmax) continue;
        const e = y * room + blocked[y]++;
        from[e] = wall.from[k];
        to[e] = wall.to[k];
        heavy[e] = WALL;
        deep[e] = NOT_STACKED;
      }
    }
  }

  /** 第 y 行：代价是折线，最低点一定在某一段的边上，所以只看各段的两头和行的两头 */
  scanRow(v, y, wmax) {
    const { from, to, heavy, deep, spot } = this;
    const k0 = y * this.room;
    const m = this.blocked[y];
    const k1 = k0 + m;
    if (!m) {
      spot.cost = 0;
      spot.shape = v;
      spot.x = this.pick(wmax + 1);
      spot.y = y;
      return true;
    }
    for (let c = -1; c <= 2 * m; c++) {
      const x = c < 0 ? 0 : c === 2 * m ? wmax : c & 1 ? to[k0 + (c >> 1)] : from[k0 + (c >> 1)];
      if (x < 0 || x > wmax) continue;
      let cost = 0;
      let u = k0;
      for (; u < k1; u++) {
        const p = x - from[u];
        const q = to[u] - x;
        if (p <= 0 || q <= 0) continue;
        const e = p < q ? p : q;
        const f = deep[u];
        cost += heavy[u] * ((e < f ? e : f) + 1);
        if (cost >= spot.cost) break;
      }
      this.work += u - k0 + 2;
      if (cost >= spot.cost) continue;
      spot.cost = cost;
      spot.shape = v;
      spot.x = x;
      spot.y = y;
      if (!cost) return true;
    }
    return false;
  }

  /** 宽度压到 W（绕一圈的：一圈压到 W 列），把撞的解开；解开了返回 true */
  separate(W) {
    const { x, w, shape, n } = this;
    if (this.circle) this.turn = W;
    this.weight.fill(1);
    let low = Infinity;
    let stale = 0;
    for (let i = 0; i < n; i++) if (x[i] + w[shape[i]] > W) x[i] = Math.max(0, W - w[shape[i]]);
    for (let s = 0; s < MAX_SWEEPS && stale < PATIENCE; s++) {
      if (this.spent()) return false;
      this.sweeps++;
      this.work += PER_TURN + n * n * 2 * PER_PAIR;
      const hit = this.colliding(W);
      if (!hit.length) return true;
      if (!this.sweep(hit, W)) return false;
      const total = this.reweigh();
      if (total < low - 0.5) {
        low = total;
        stale = 0;
      } else stale++;
    }
    return false;
  }

  /** 哪几份出了框或者撞着别人 */
  colliding(W) {
    const { x, w, shape, n } = this;
    return this.all.filter((i) => {
      if (x[i] + w[shape[i]] > W || this.wallDepth(i) > 0) return true;
      for (let j = 0; j < n; j++) if (j !== i && this.depth(i, j) > 0) return true;
      return false;
    });
  }

  /** 撞着的打乱先后，一份一份重摆；到点了返回 false */
  sweep(hit, W) {
    const { x, y, w, shape, weight, n } = this;
    for (let k = hit.length - 1; k > 0; k--) {
      const e = this.pick(k + 1);
      [hit[k], hit[e]] = [hit[e], hit[k]];
    }
    for (const i of hit) {
      let cost = this.wallDepth(i);
      for (let j = 0; j < n; j++) if (j !== i) cost += weight[i * n + j] * this.depth(i, j);
      if (!cost && x[i] + w[shape[i]] <= W) continue; // 别人挪开以后已经不撞了
      this.work += PER_TURN;
      const b = this.bestSpot(i, this.kindsToTry(i), W);
      if (b.shape >= 0) {
        shape[i] = b.shape;
        x[i] = b.x;
        y[i] = b.y;
      }
      if (this.spent()) return false;
    }
    return true;
  }

  /** 换位置时试哪几种形状：现在用的，加上随便抽的几种 */
  kindsToTry(i) {
    const o = this.options[i];
    if (o.length <= VARY) return o;
    const list = [this.shape[i]];
    while (list.length < VARY) {
      const v = this.byArea[i][this.pick(o.length)];
      if (!list.includes(v)) list.push(v);
    }
    return list;
  }

  /** 还撞着的加重、不撞的减轻；返回撞的总量（不加权） */
  reweigh() {
    const { weight, n } = this;
    const deep = [];
    let total = 0;
    let most = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const c = this.depth(i, j);
        deep.push(c);
        total += c;
        if (c > most) most = c;
      }
    let k = 0;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const c = deep[k++];
        const z = weight[i * n + j];
        weight[i * n + j] = weight[j * n + i] = c > 0 ? z * (1 + (HEAVIER - 1) * (0.5 + (0.5 * c) / most)) : Math.max(1, z * LIGHTER);
      }
    return total;
  }

  /** 左右先后不变，全部往左推紧，返回推紧以后的宽。绕一圈的连接缝一起推：一圈能短到几列就短到几列（不超过 this.turn），turn 跟着改 */
  pushLeft() {
    const { shape, x, y, w, n, H } = this;
    const pairs = []; // [左, 右, 最少隔几列]
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const gap = this.table(shape[i], shape[j])[y[j] - y[i] + H];
        if (gap === FREE || x[i] + gap > x[j]) continue;
        if (j < i && x[j] + this.table(shape[j], shape[i])[y[i] - y[j] + H] <= x[i]) continue; // 哪边在左都成立的只记一次
        pairs.push(i, j, gap);
      }
    const push = (list, turn) => { // list 里每三个数一条：右边那份至少在左边那份往东几列；turn 不是 0 的减掉一圈
      let moved = false;
      for (let e = 0; e < list.length; e += 3) {
        const v = x[list[e]] + list[e + 2] - turn;
        if (v <= x[list[e + 1]]) continue;
        x[list[e + 1]] = v;
        moved = true;
      }
      return moved;
    };
    const width = () => this.all.reduce((W, i) => Math.max(W, x[i] + w[shape[i]]), 0);
    x.fill(0);
    for (let k = 0; k < 4 * n && push(pairs, 0); k++);
    const W = width();
    if (!this.turn) return W;
    const seam = []; // 隔着接缝挨着的
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const gap = this.table(shape[i], shape[j])[y[j] - y[i] + H];
        if (gap !== FREE) seam.push(i, j, gap);
      }
    /** 一圈 C 列推不推得开，推得开时 x 就是推好的 */
    const fits = (C) => {
      x.fill(0);
      for (let k = 0; k < 4 * n; k++) {
        const moved = push(pairs, 0);
        if (!push(seam, C) && !moved) return width() <= C;
        if (width() > C) return false;
      }
      return false;
    };
    let [lo, hi] = [W, this.turn];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (fits(mid)) hi = mid;
      else lo = mid + 1;
    }
    if (!fits(hi)) return Infinity;
    this.turn = hi;
    return width();
  }

  // ---------- 解不开时打乱 ----------

  /** 连着 fails 次没解开：从最好的那种摆法出发打乱一点，偶尔从头乱摆。goal 是要压到的宽 */
  shake(fails, goal) {
    const u = this.rnd();
    if (u < RESHUFFLE) return this.scatter(goal);
    this.restore(this.best);
    if (u < RESHUFFLE + CUT) this.swapHalves(goal);
    else this.swapPairs(1 + this.pick(Math.min(1 + fails / 4, this.n / 3)));
  }

  scatter(goal) {
    for (const i of this.all) {
      const o = this.byArea[i];
      const v = o[Math.floor(this.rnd() ** 1.5 * o.length)]; // 偏向面积小的
      this.shape[i] = v;
      this.x[i] = this.pick(Math.max(1, goal - this.w[v]));
      this.y[i] = this.low[v] + this.pick(this.high[v] - this.low[v] + 1);
    }
  }

  /** 从中间一刀切开，两半对调 */
  swapHalves(goal) {
    const { x, w, shape, best } = this;
    const cut = this.pick(best.size);
    for (const i of this.all) {
      const mid = x[i] + w[shape[i]] / 2;
      x[i] = Math.max(0, Math.min(goal - w[shape[i]], mid < cut ? x[i] + best.size - cut : x[i] - cut));
    }
  }

  swapPairs(times) {
    const { x, y, w, low, high, shape, best } = this;
    const move = (i, toX, toY) => {
      x[i] = Math.min(toX, Math.max(0, best.size - w[shape[i]]));
      y[i] = Math.max(low[shape[i]], Math.min(toY, high[shape[i]]));
    };
    for (let k = 0; k < times; k++) {
      const i = this.pick(this.n);
      const j = this.pick(this.n);
      if (i === j) continue;
      const [xi, yi] = [x[i], y[i]];
      move(i, x[j], y[j]);
      move(j, xi, yi);
    }
  }

  /** 不用再压了 */
  done() {
    return this.best.size <= Math.max(this.narrowest, this.circle && this.enough ? this.circle : this.enough); // 绕一圈的只问放不放得下
  }

  run() {
    this.start();
    let fails = 0;
    while (!this.spent() && !this.done()) {
      const step = Math.max(1, Math.round(this.best.size * SQUEEZE * (fails ? 0.5 ** Math.min(3, fails >> 1) : 1))); // 解不开就少压一点
      const goal = this.best.size - step;
      if (fails) this.shake(fails, goal);
      if (!this.separate(goal)) {
        fails++;
        continue;
      }
      const loose = this.keep(0);
      const W = this.pushLeft();
      let better = W <= goal && this.valid(W) && this.note(W);
      if (!better) {
        this.restore(loose);
        better = this.note(goal);
      }
      if (!better) { // 只有一份、几乎占满一圈的：自己的头尾碰着，挪不开
        fails++;
        continue;
      }
      fails = 0;
      this.restore(this.best);
    }
  }
}

/**
 * slots[i] = 第 i 份能挑的轮廓。enough：窄到这么多就停；walls：线那边已经摆好的（seam.js 的 Walls）；circle：一圈几格，给了就按绕一圈压，首尾也不碰，
 * 返回里多一个 ring（最少要几列），这时 enough 只要不是 0，就是一圈放得下就停。返回 { W 总宽, at: [{ i 第几份, v 轮廓, x, y 左下角 }], steps 用了几步, sweeps 解了几轮, log: [[第几步, 宽]], gaps }
 */
export function packSlots(slots, { steps, seed = 1, enough = 0, walls = null, circle = 0 }) {
  const p = new Packer(slots, { steps, seed, enough, walls, circle });
  const got = solver?.(packJob(p, { steps, seed, enough, walls, circle }));
  if (!got) p.run();
  const { W, shape, x, y, size } = got ?? p.best;
  return {
    W, ...(circle ? { ring: size } : null), at: p.all.map((i) => ({ i, v: p.shapes[shape[i]], x: x[i], y: y[i] })),
    steps: got?.steps ?? Math.round((p.work + p.gaps.work) / STEP_WORK), sweeps: (got ?? p).sweeps, log: (got ?? p).log, gaps: p.gaps,
  };
}

/** 换一份引擎来装（Rust 的，rust/crates/pack）：收 packJob 的活，交 { W, size, shape, x, y, steps, sweeps, log }，做不了交空，照旧用 JS。两边一格不差 */
let solver = null;
export const packWith = (fn) => { solver = fn; };

/** 一份活写成纯数字的：轮廓的层、候选、几张间距表；线那边的墙（walls）按行全算好 */
function packJob(p, { steps, seed, enough, walls, circle }) {
  const { gaps } = p, { power } = gaps.steps;
  const wallRows = (s, v) => Array.from({ length: Math.max(0, p.high[v] - p.low[v] + 1) }, (_, k) => {
    const { from, to } = walls.at(s, p.low[v] + k);
    return from.flatMap((x, n) => [x, to[n]]);
  });
  return {
    H: p.H, steps, seed, enough, circle, most: walls?.most ?? 0, station: gaps.steps.station, ring: RING_STEP,
    power: ['2201,2201', '2201,2212', '2212,2201', '2212,2212'].map((k) => power.get(k)),
    options: p.options.map((o) => Array.from(o)), byArea: p.byArea,
    shapes: p.shapes.map((s, v) => ({
      w: s.w, h: s.h, area: s.area, low: p.low[v], high: p.high[v], given: Boolean(s.rows),
      stations: s.stations.map((q) => [q.x, q.y]), power: s.power.map((q) => [q.id, q.x, q.y]),
      layers: Object.fromEntries(Object.entries(gaps.layers[v]).map(([k, l]) => [k, l.lo ? { lo: Array.from(l.lo), hi: Array.from(l.hi) } : l])),
    })),
    walls: walls && p.shapes.map(wallRows),
  };
}

/** 复核一种摆法：出框的份数加上两两撞的对数，应该是 0 */
export function countClashes({ W, at, gaps }) {
  const { H } = gaps;
  const id = new Map(gaps.outlines.map((v, i) => [v, i]));
  let bad = 0;
  for (const a of at) {
    if (a.x < 0 || a.y < 0 || a.x + a.v.w > W || a.y + a.v.h > H) bad++;
    for (const b of at) {
      if (b.i <= a.i) continue;
      const right = gaps.get(id.get(a.v), id.get(b.v))[b.y - a.y + H];
      const left = gaps.get(id.get(b.v), id.get(a.v))[a.y - b.y + H];
      if (right !== FREE && b.x < a.x + right && a.x < b.x + left) bad++;
    }
  }
  return bad;
}

/** 首尾在星球背面碰头：最右那几份的右边接着就是最左那几份。一圈最少要几列才不碰（不小于总宽） */
export function ringOf({ W, at, gaps }) {
  const { H } = gaps;
  const id = new Map(gaps.outlines.map((v, i) => [v, i]));
  let ring = W;
  for (const a of at)
    for (const b of at) {
      const gap = gaps.get(id.get(a.v), id.get(b.v))[b.y - a.y + H];
      if (gap !== FREE) ring = Math.max(ring, a.x + gap - b.x);
    }
  return ring;
}
