// 三维走线：格 (x, y)，高度按半层（第 k 层在 k/2 处）。每步水平走一格，高度不变或差半层（实测能用，第 97 条）。
//
// 一批线一起走，谁都可以先抢，抢撞了就把那里的价加上去、让抢的几条重走，直到没有撞的（协商布线）。要抢的东西（资源）三种：
//   一格的一个高度，只许一条带；
//   两格之间的一条坡（同一条格边、同一对高度之间），只许一条，不然两条坡交叉；
//   站的一个口，只许一条带（地面、半层两个高度共用）。
// 资源编号：先是 N 个格，再是坡，最后 extra 个站口。
// 一个状态 = 格 × 5 + 走进来的方向（0～3；4 是起点还没方向），所以能算拐弯的钱、不许原地掉头。
import { NEARLY } from './common.js';
import { cutFast, routeFast } from './fast.js';

const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];
export const dirOf = (dx, dy) => (dx > 0 ? 0 : dx < 0 ? 1 : dy > 0 ? 2 : 3);

const LEVEL_COST = [1, 1.05, 1.5, 1.6, 2.2, 2.4, 3, 3.2, 3.6]; // 越高越贵
const SLOPE_COST = 1.2;
const TURN_COST = 0.6;
const PULL = 3; // 往终点拉的劲：大于 1 找得快，不保证最短。抢位子时用它，最后取直用 1
const ROOM_TRIES = 6; // 给监测器留位时，最多试几格
const ROOM_MOVES = 4; // 为留这一格，最多让几条线重走
const ROOM_PRESS = 2; // 贴地重走时，从别人占着的格上过要加几倍的价
const FEW = 24; // 线不多过这个数的小图：走一轮便宜，早认输又容易白白大一圈，多走几轮
const STALL = 4; // 撞的处数几轮不降就认输
const STALL_FEW = 8; // 小图的
// 第 3 轮起，平均每条线还撞着这么多处就认输（小图不看）。只拦降得太慢的：线多的图头几轮撞上百处很平常，多半后来走得通；
// 走不通的头几轮撞得反而少，死卡在最后一两处，那是 STALL 管的
const HOPE = [1.8, 0.9, 0.5, 0.4, 0.3, 0.25, 0.22, 0.2, 0.2, 0.15];
const GOAL = -1; // 价目表里终点的记号
const DONE = -Infinity; // 走完的状态，花费记成这个

// 大数组留着给下一次用，不重新开。内容不清：每条线领一个新号，数组里记着的号对不上就当没写过，所以前面走过什么不影响结果
const pool = new Map();
function borrow(Type, name, n) {
  let a = pool.get(name);
  if (!a || a.length < n) pool.set(name, (a = new Type(Math.ceil(n * 1.3))));
  return a;
}
let ticket = 1;

// 走线用的堆：键在 heapKey，状态在 heapState
let heapKey = new Float64Array(1 << 16);
let heapState = new Int32Array(1 << 16);
let heapSize = 0;
function growHeap() {
  const k = new Float64Array(heapKey.length * 2);
  const v = new Int32Array(heapKey.length * 2);
  k.set(heapKey);
  v.set(heapState);
  heapKey = k;
  heapState = v;
}
function heapPush(f, s) {
  if (heapSize >= heapKey.length) growHeap();
  let i = heapSize++;
  while (i) {
    const p = (i - 1) >> 1;
    if (heapKey[p] <= f) break;
    heapKey[i] = heapKey[p];
    heapState[i] = heapState[p];
    i = p;
  }
  heapKey[i] = f;
  heapState[i] = s;
}
export class Router {
  /** W×H 格、Z 个高度，另有 extra 个站口 */
  constructor(W, H, Z, extra, meter) {
    if (ticket > 1e9) {
      pool.clear(); // 号快用完了（32 位），重新来
      ticket = 1;
    }
    const A = W * H;
    const N = A * Z;
    Object.assign(this, { W, H, Z, A, N, meter, firstPort: N + 2 * A * (Z - 1) });
    this.count = this.firstPort + extra;
    this.block = borrow(Uint8Array, 'block', N).fill(0, 0, N); // 走不了的格
  }

  /** 只有 JS 走线时要的大数组 */
  prepare() {
    const { W, H, A, N } = this;
    this.use = borrow(Uint8Array, 'use', this.count); // 每样资源现在几条线在用
    this.history = borrow(Float32Array, 'history', this.count); // 撞过的加价
    this.cost = borrow(Float64Array, 'cost', N * 5);
    this.parent = borrow(Int32Array, 'parent', N * 5);
    this.seen = borrow(Int32Array, 'seen', N * 5); // 记的是号
    // 格 → 列、行：找路时不用除
    this.ax = borrow(Int32Array, 'ax', A);
    this.ay = borrow(Int32Array, 'ay', A);
    for (let r = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, r++) (this.ax[r] = x), (this.ay[r] = y);
    this.region = borrow(Int32Array, 'region', N); // 见 flood
    this.met = borrow(Int32Array, 'met', N); // 是不是这条线的起点（cutOff），记的是号
    this.price = borrow(Float64Array, 'price', this.firstPort); // 走进一格、走一条坡现在要多少钱（reprice），找路时只查这一张表
  }

  node(x, y, k) {
    return (k * this.H + y) * this.W + x;
  }

  /** 格的编号 → [x, y, 高度（层）] */
  at(n) {
    const k = Math.floor(n / this.A);
    const r = n - k * this.A;
    return [r % this.W, Math.floor(r / this.W), k / 2];
  }

  /** 从 (x, y) 往 d 走、在高度 k 和 k+1 之间的坡：来回算同一条 */
  slope(x, y, d, k) {
    if (d === 1) x--;
    else if (d === 3) y--;
    return this.N + (k * 2 + (d >> 1)) * this.A + y * this.W + x;
  }

  /** 格、坡 r 现在的价，走不了的格是无穷大 */
  priceOf(r) {
    const u = this.press * this.use[r];
    if (r >= this.N) return SLOPE_COST + (0.01 + this.history[r]) * (1 + u) + u; // 和 toll 一样，展开写是为了加的先后不变
    return this.block[r] ? Infinity : (LEVEL_COST[Math.floor(r / this.A)] + this.history[r]) * (1 + u);
  }

  /** 价目表从头写，paths 是占着位子的线。以前撞过的加价不算了 */
  newPrices(press, paths) {
    const { A, N, Z, block, price, history } = this;
    history.fill(0, 0, this.count);
    for (let k = 0; k < Z; k++) price.fill(LEVEL_COST[k], k * A, (k + 1) * A);
    for (let r = 0; r < N; r++) if (block[r]) price[r] = Infinity;
    price.fill(SLOPE_COST + 0.01, N, this.firstPort);
    this.reprice(press, paths);
  }

  /** 挤的价（press）变了：没线占着的价不变，只重算占着的。平时只改挪了窝的那几处（claim） */
  reprice(press, paths) {
    this.press = press;
    for (const p of paths) if (p) for (const r of p.res) if (r < this.firstPort) this.price[r] = this.priceOf(r);
  }

  /** 站口的价：越挤越贵 */
  toll(res) {
    const u = this.press * this.use[res];
    return (0.01 + this.history[res]) * (1 + u) + u;
  }

  /** 空着的格连成几片，每格记着是第几片（region，挡着的是 0） */
  flood() {
    const { W, H, A, N, Z, block, region, ax, ay } = this;
    const queue = borrow(Int32Array, 'queue', N);
    region.fill(0, 0, N);
    let id = 0;
    for (let s = 0; s < N; s++) {
      if (block[s] || region[s]) continue;
      region[s] = ++id;
      queue[0] = s;
      for (let i = 0, size = 1; i < size; i++) {
        const n = queue[i];
        const k = (n / A) | 0;
        const r = n - k * A;
        const x = ax[r];
        const y = ay[r];
        const k1 = k + 1 < Z ? k + 1 : k;
        for (let d = 0; d < 4; d++) {
          if (d === 0 ? x + 1 >= W : d === 1 ? x < 1 : d === 2 ? y + 1 >= H : y < 1) continue;
          const to = d === 0 ? r + 1 : d === 1 ? r - 1 : d === 2 ? r + W : r - W;
          for (let q = k ? k - 1 : 0; q <= k1; q++) {
            const m = q * A + to;
            if (block[m] || region[m]) continue;
            region[m] = id;
            queue[size++] = m;
          }
        }
      }
    }
  }

  /** 走线前先挑出没路的线：两头不在同一片空地上。比一条条找到头才知道没路省得多。返回第几条，没有是 -1。接着 run 时 block 不能再改 */
  cutOff(nets) {
    return cutFast(this, nets) ?? this.cutOffJs(nets);
  }

  cutOffJs(nets) {
    this.prepare();
    this.flood();
    const { met } = this;
    return nets.findIndex(({ src, dst }) => {
      const now = ++ticket;
      for (const s of src) met[s.node] = now;
      const out = new Set();
      for (const s of src) this.around(s, s.leave, (m) => void out.add(this.region[m] || -1 - m)); // 挡着的记成负的：可能正是终点那格
      return !dst.some((t) => this.around(t, t.enter, (m) => met[m] === now || out.has(this.region[m]) || out.has(-1 - t.node), t.notEnter));
    });
  }

  /** 线的一头 e 旁边、头一步（末一步）能踩的几格，一格格问 ask，有一格说行就停。way：起点只能往这边走、终点只能从这边进；not：不能从这边进 */
  around(e, way, ask, not) {
    const { W, H, A, Z, ax, ay } = this;
    const back = e.enter != null || not != null;
    const k = (e.node / A) | 0;
    const r = e.node - k * A;
    for (let d = 0; d < 4; d++) {
      // 起点不能原地掉头，平着出去的只有一个方向；终点进来的方向是定死的
      if (way != null && (back || e.flat ? d !== way : d === (way ^ 1))) continue;
      if (d === not) continue;
      const to = back ? d ^ 1 : d; // 终点要往回看一格
      if (to === 0 ? ax[r] + 1 >= W : to === 1 ? ax[r] < 1 : to === 2 ? ay[r] + 1 >= H : ay[r] < 1) continue;
      const base = to === 0 ? r + 1 : to === 1 ? r - 1 : to === 2 ? r + W : r - W;
      for (let q = e.flat || !k ? k : k - 1; q <= (e.flat || k + 1 >= Z ? k : k + 1); q++) if (ask(q * A + base)) return true;
    }
    return false;
  }

  /**
   * 走一条线。pull 往终点拉的劲。net.src、net.dst 是几个可选的头：
   *   { node, leave 只能往这边出发, enter 只能从这个方向进来, notEnter 不能从这个方向进来, flat 头一步（末一步）要平着, cost 加价, port 占的站口 }
   * 返回 { cells, res 占的资源, from 用了哪个起点, to 哪个终点, twice 同一格走了两次 }，没路返回 null
   */
  find(net, pull = PULL) {
    const { W, H, A, N, Z, cost, parent, seen, price } = this;
    const now = ++ticket;
    this.meter.finds++;
    const goals = new Map();
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    for (const t of net.dst) {
      price[t.node] = GOAL;
      goals.set(t.node, t);
      const r = t.node % A;
      const x = r % W;
      const y = (r - x) / W;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const ahead = (x, y) => ((x < x0 ? x0 - x : x > x1 ? x - x1 : 0) + (y < y0 ? y0 - y : y > y1 ? y - y1 : 0)) * pull;

    heapSize = 0;
    const flatStart = new Set();
    for (const s of net.src) {
      const state = s.node * 5 + (s.leave ?? 4);
      const c = (s.cost ?? 0) + (s.port != null ? this.toll(s.port) : 0);
      if (seen[state] === now && cost[state] <= c) continue;
      const r = s.node % A;
      const x = r % W;
      cost[state] = c;
      seen[state] = now;
      parent[state] = -1;
      if (s.flat) flatStart.add(state);
      heapPush(c + ahead(x, (r - x) / W), state);
    }

    let pops = 0;
    let end = -1;
    const { ax, ay } = this;
    const A2 = 2 * A;
    const top0 = Z - 1;
    let keys = heapKey;
    let states = heapState;
    let size = heapSize;
    while (size) {
      const state = states[0];
      // 取走堆顶，末尾那个补上来往下沉
      const lastKey = keys[--size];
      const lastState = states[size];
      if (size) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= size) break;
          let ck = keys[c];
          if (c + 1 < size) {
            const c2 = keys[c + 1];
            if (c2 < ck) {
              c++;
              ck = c2;
            }
          }
          if (ck >= lastKey) break;
          keys[i] = ck;
          states[i] = states[c];
          i = c;
        }
        keys[i] = lastKey;
        states[i] = lastState;
      }
      const c0 = cost[state];
      if (c0 === DONE) continue;
      cost[state] = DONE;
      pops++;
      const n = (state / 5) | 0;
      const came = state - n * 5;
      const isStart = parent[state] === -1;
      if (!isStart && price[n] === GOAL) {
        end = state;
        break;
      }
      const k = (n / A) | 0;
      const r = n - k * A;
      const x = ax[r];
      const y = ay[r];
      const flat = isStart && flatStart.size > 0 && flatStart.has(state);
      const k0 = flat || !k ? k : k - 1;
      const k1 = flat || k >= top0 ? k : k + 1;
      for (let d = 0; d < 4; d++) {
        if (came < 4 && (d ^ 1) === came) continue; // 不原地掉头
        if (flat && d !== came) continue;
        let base;
        let x2 = x;
        let y2 = y;
        if (d === 0) {
          if (++x2 >= W) continue;
          base = r + 1;
        } else if (d === 1) {
          if (--x2 < 0) continue;
          base = r - 1;
        } else if (d === 2) {
          if (++y2 >= H) continue;
          base = r + W;
        } else {
          if (--y2 < 0) continue;
          base = r - W;
        }
        const c1 = came < 4 && d !== came ? c0 + TURN_COST : c0;
        const h = ((x2 < x0 ? x0 - x2 : x2 > x1 ? x2 - x1 : 0) + (y2 < y0 ? y0 - y2 : y2 > y1 ? y2 - y1 : 0)) * pull;
        // 这一步要是有坡，坡的编号（slope）里高度那一段另加
        const ramp = N + (d >> 1) * A + (d & 1 ? base : r);
        for (let k2 = k0; k2 <= k1; k2++) {
          const m = k2 * A + base;
          const p = price[m];
          let c = c1;
          if (p === GOAL) {
            const t = goals.get(m);
            if ((t.enter != null && t.enter !== d) || t.notEnter === d) continue;
            if (t.flat && k2 !== k) continue;
            c += 0.01;
            if (t.port != null) c += this.toll(t.port);
          } else if (p === Infinity) continue;
          else c += p;
          if (k2 !== k) c += price[ramp + A2 * (k < k2 ? k : k2)];
          const s2 = m * 5 + d;
          if (seen[s2] === now && cost[s2] <= c) continue; // 走完的（DONE）也在这里挡下
          seen[s2] = now;
          cost[s2] = c;
          parent[s2] = state;
          const f = c + h;
          if (size >= keys.length) {
            heapSize = size;
            growHeap();
            keys = heapKey;
            states = heapState;
          }
          let i = size++;
          while (i) {
            const q = (i - 1) >> 1;
            const qk = keys[q];
            if (qk <= f) break;
            keys[i] = qk;
            states[i] = states[q];
            i = q;
          }
          keys[i] = f;
          states[i] = s2;
        }
      }
    }
    heapSize = size;
    this.meter.pops += pops;
    for (const t of net.dst) price[t.node] = this.priceOf(t.node);
    return end < 0 ? null : this.trace(net, end, goals.get((end - (end % 5)) / 5));
  }

  /** 从终点倒着找回整条线 */
  trace(net, end, to) {
    const { W, A, parent, history, price } = this;
    const last = (end - (end % 5)) / 5;
    const cells = [last];
    const res = [];
    const had = new Set(cells);
    let twice = false;
    for (let s = end; parent[s] !== -1; s = parent[s]) {
      const p = parent[s];
      const n = (p - (p % 5)) / 5;
      const r = n % A;
      const k = (n - r) / A;
      const next = cells.at(-1);
      const k2 = (next - (next % A)) / A;
      if (k !== k2) res.push(this.slope(r % W, (r - (r % W)) / W, s % 5, Math.min(k, k2)));
      if (had.has(n)) twice = true;
      had.add(n);
      cells.push(n);
    }
    cells.reverse();
    for (let i = 1; i + 1 < cells.length; i++) res.push(cells[i]); // 两头的格是别人的（段、站口），不算
    if (twice)
      for (const n of cells) {
        history[n] += 1;
        price[n] = this.priceOf(n);
      }
    const from = net.src.find((s) => s.node === cells[0]);
    if (from.port != null) res.push(from.port);
    if (to.port != null) res.push(to.port);
    return { cells, res, from, to, twice };
  }

  /** 上一回走好的一条线（cells 是新位置的 [x, y, 高度]）在这张图上还能不能照走。能就返回和 trace 一样的东西，不能是 null */
  retrace(cells, from, to) {
    const nodes = [];
    const res = [];
    for (const [i, [x, y, z]] of cells.entries()) {
      if (x < 0 || y < 0 || x >= this.W || y >= this.H) return null;
      const n = this.node(x, y, z * 2);
      const inner = i && i + 1 < cells.length;
      if (inner && this.block[n]) return null;
      if (inner) res.push(n);
      nodes.push(n);
      if (!i || cells[i - 1][2] === z) continue;
      const [px, py, pz] = cells[i - 1];
      res.push(this.slope(px, py, dirOf(x - px, y - py), Math.min(z, pz) * 2));
    }
    if (from.port != null) res.push(from.port);
    if (to.port != null) res.push(to.port);
    return { cells: nodes, res, from, to, twice: false };
  }

  claim(path, n) {
    for (const r of path.res) {
      this.use[r] += n;
      if (r < this.firstPort) this.price[r] = this.priceOf(r);
    }
  }

  /**
   * 一批线一起走；room 见 leaveRoom；start 每条线上一回走好、还能照走的（retrace），没有是 null，rough 是说它们还没取直过；doubt 上一回没路的那条，先走它。成了返回 { ok, paths }；不成：有一条没路 { ok: false, dead 哪条 }，或者撞着分不开 { ok: false, clashes 几处, at, paths 只差几处（NEARLY）时给，撞着的那几条是 null }。
   * at 是出事的格 [x, y, 高度]
   */
  run(nets, how) {
    return routeFast(this, nets, how) ?? this.runJs(nets, how);
  }

  runJs(nets, { rounds, stop, room = null, start = null, rough = false, doubt = -1 }) {
    this.prepare();
    const { use, history, N, A, firstPort } = this;
    use.fill(0, 0, this.count);
    const paths = start ? start.slice() : new Array(nets.length).fill(null);
    for (const p of paths) if (p) for (const r of p.res) use[r]++;
    const order = nets.map((_, i) => i).sort((a, b) => (b === doubt) - (a === doubt) || nets[a].length - nets[b].length || a - b); // 短的先走
    let press = 0.6;
    let bad = new Set();
    const few = nets.length <= FEW;
    let least = Infinity;
    let stall = 0;
    const hit = (p) => p.twice || p.res.some((r) => use[r] > 1);
    const out = (p) => ({ from: p.from, to: p.to, cells: p.cells.map((n) => this.at(n)) });
    for (let round = 0; round < rounds; round++) {
      if (round) this.reprice(press, paths);
      else this.newPrices(press, paths);
      const todo = !round ? order.filter((i) => !paths[i]) : order.filter((i) => hit(paths[i]));
      for (const i of todo) {
        if (paths[i]) this.claim(paths[i], -1);
        const p = this.find(nets[i]);
        if (!p) return { ok: false, dead: i };
        paths[i] = p;
        this.claim(p, 1);
      }
      const twice = paths.some((p) => p.twice);
      bad = new Set();
      for (const p of paths) for (const r of p.res) if (use[r] > 1) bad.add(r);
      if (!bad.size && !twice) break;
      for (const r of bad) history[r] += 0.8 * (use[r] - 1);
      press = Math.min(press * 1.35, 60);
      const clashes = bad.size;
      if (!clashes) bad.add(-1); // 没撞，但有线自己绕回来了，不算成
      if (clashes < least) {
        least = clashes;
        stall = 0;
      } else if (++stall > (few ? STALL_FEW : STALL)) break;
      if (!few && round > 1 && least > HOPE[Math.min(round - 2, HOPE.length - 1)] * nets.length) break;
      if (stop()) break;
    }
    if (bad.size) {
      const cells = [...bad].filter((r) => r >= 0 && r < firstPort);
      return { ok: false, clashes: bad.size, at: cells.map((r) => this.at(r < N ? r : (r - N) % A)), paths: bad.size > NEARLY ? null : paths.map((p) => (hit(p) ? null : out(p))) };
    }
    // 都不撞了，一条条单独重走一遍取直
    this.newPrices(1e4, paths);
    for (const i of order) {
      if (!rough && paths[i] === start?.[i]) continue; // 上一回已经直了
      this.claim(paths[i], -1);
      const p = this.find(nets[i], 1);
      if (p && !p.twice && !p.res.some((r) => use[r])) paths[i] = p;
      this.claim(paths[i], 1);
    }
    if (room) this.leaveRoom(nets, paths, room);
    return { ok: true, paths: paths.map(out) };
  }

  /**
   * 给流速监测器留一格：第 net 条线上要有一格整层的直带，头顶半层空着（监测器只碰得到这两层）。fits(x, y) 说那一格放不放得下。
   * 先看走好的有没有现成的；没有就让挡在头顶的让开；再不行这条线自己贴地重走，挡着它的让开。都不成就算了，不耽误这张图
   */
  leaveRoom(nets, paths, { net, fits }) {
    const { A, W, Z, use, block, price } = this;
    /** 这条线上能放监测器的几格的头顶，离终点近的在前 */
    const above = (p) => {
      const out = [];
      for (let i = p.cells.length - 2; i > 0; i--) {
        const [a, b, c] = [p.cells[i - 1], p.cells[i], p.cells[i + 1]];
        const r = b % A;
        const k = (b - r) / A;
        if (b - a !== c - b || k % 2 || k + 1 >= Z || Math.floor(a / A) !== k) continue;
        if (!block[b + A] && fits(r % W, Math.floor(r / W))) out.push(b + A);
      }
      return out;
    };
    const clear = (p, n) => p && !p.twice && !p.cells.includes(n) && !p.res.some((r) => use[r]);
    /** 这条线走 p、over 空出来，挡着的几条重走。有一条走不通就全部还原 */
    const swap = (p, over) => {
      const mine = new Set(p.res);
      const others = paths.flatMap((q, j) => (j !== net && (q.cells.includes(over) || q.res.some((r) => mine.has(r))) ? [j] : []));
      if (others.length > ROOM_MOVES) return false;
      const old = paths.slice();
      for (const j of [net, ...others]) this.claim(old[j], -1);
      block[over] = 1;
      price[over] = Infinity;
      this.claim(p, 1);
      paths[net] = p;
      const done = [net];
      for (const j of others) {
        const q = this.find(nets[j], 1);
        if (!clear(q, over)) break;
        paths[j] = q;
        this.claim(q, 1);
        done.push(j);
      }
      if (done.length > others.length) return true;
      for (const j of done) this.claim(paths[j], -1);
      block[over] = 0;
      price[over] = this.priceOf(over);
      for (const j of [net, ...others]) this.claim((paths[j] = old[j]), 1);
      return false;
    };
    const now = above(paths[net]);
    if (now.some((n) => !use[n]) || now.slice(0, ROOM_TRIES).some((n) => swap(paths[net], n))) return;
    this.claim(paths[net], -1);
    this.newPrices(ROOM_PRESS, paths);
    for (let k = 1; k < Z; k += 2) price.fill(Infinity, k * A, (k + 1) * A);
    const low = this.find(nets[net], 1);
    this.newPrices(1e4, paths);
    this.claim(paths[net], 1);
    if (low && !low.twice) above(low).slice(0, ROOM_TRIES).some((n) => swap(low, n));
  }
}
