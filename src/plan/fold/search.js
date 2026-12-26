// 一份底子怎么走通：从最矮的通道高起，走不通就换花样、再不行加高最挤的通道；走通了再试着压矮、收窄。
//
// 底子（P）定了工厂和配电站横着在哪。这里决定的是：每条通道几行、段放哪行哪层、喷涂机放哪、站放哪一行。
import { build, chainCells } from './build.js';
import { channelPlans, segsIn } from './channels.js';
import { leftOf, rightOf } from './common.js';
import { fillPower } from './power.js';
import { RELAX, noShift, shifted } from './rows.js';
import { floatRange, floaters, vertical } from './vertical.js';

const TALLEST = 12; // 一条通道最多几行
const USUAL = 1500; // 这么多格的图，下面三样的回数照写的来，越小的图越多试（times）
const TRIES = 4; // 一份底子在一样的通道高下走几回，不成就加高一行、放回去排队
const LOWER_TRIES = 2; // 压矮走几回
const NARROW_TRIES = 3; // 收窄走几回
const DARK = 3; // 供电补不全时，先占住想放的地方再走，最多几回
const NO_ROOM = 1e9;

export const SLIM = 6; // 工厂和站照原来的摆法，最多还能收窄几列（站往工厂里靠）：没细看的底子先按这么多算
/** 收窄一列的几种挪法 */
const MOVES = [{ all: 0, left: 0, right: -1 }, { all: -1, left: 0, right: -1 }, { all: -1, left: -1, right: -1 }, { all: 0, left: 0, right: 0 }];

const keyOf = (c, h, seats) => `${c},${h},${seats.map((b) => `${b.x0},${b.y0},${b.y1}`)}`;
/** 通道从 was 改成 h 行：没改的照用原来的排法，改了的从头一种起 */
const samePicks = (h, was, picks) => picks.map((p, c) => (h[c] === was[c] ? p : 0));
const sameShift = (plan, dx) => ({ ...plan, ext: new Map([...plan.ext].map(([k, [a, b]]) => [k, [a + dx, b + dx]])), cols: new Map([...plan.cols].map(([k, x]) => [k, x + dx])) });

export class Trial {
  /** keep[i]：第 i 座供电设施留不留；levels：走线用几个高度；ratio：长边最多是短边的几倍；rnd：带种子的随机数；pains：下多大功夫（index.js 的 FULL、QUICK）；stop()：这份底子的活干够了没有 */
  constructor(P, { keep, levels, ratio = Infinity, rnd, pains, stop }) {
    Object.assign(this, { P, keep, levels, ratio, rnd, pains, stop });
    this.channels = P.rows.length + 1;
    this.floating = floaters(P, keep);
    this.movable = P.groups.length + P.pilers.length + P.fans.length > 0; // 有没有能换地方的喷涂机、集装机、分流器
    this.segs = []; // 通道 → 段（segsOf）
    this.plans = new Map();
    this.held = new Map(); // 只问过排不排得下的（holds）
    this.settled = new Map(); // 没横着挪过的 settle 算过的
    this.heat = new Float64Array(this.channels); // 每条通道出过几次事
    this.nearly = null; // 这样的通道高下走不通、但只差几处的那回 { h, spots, picks, walked }：加高以后从它接着走。先占住的配电站不留：加高的那行以下都挪了，原来的格子对不上
    this.lastWhy = ''; // 最近一次没走通是为什么；一回都没走成是空的
    this.segCount = Array.from({ length: this.channels }, (_, c) => P.segs.filter((s) => s.channel === c).length);
  }

  /**
   * 通道 c 排成 h 行的几种排法，便宜的在前。漂着的配电站靠下、靠上各算一遍；plan.nodes 记着它们放在哪。
   * seats：伸进这条通道的站占着哪（stationSeats）
   */
  plansOf(c, h, seats = []) {
    const key = keyOf(c, h, seats);
    if (this.plans.has(key)) return this.plans.get(key);
    const out = [];
    for (const side of this.floating.has(c) ? ['lo', 'hi'] : [null]) {
      const nodes = side ? this.powerIn(c, h, side) : [];
      if (!nodes) continue;
      for (const how of RELAX) {
        const plans = channelPlans(this.P, c, h, { blocks: seats.length ? [...nodes, ...seats] : nodes, ...how, segs: this.segsOf(c) });
        if (!plans.length) continue;
        out.push(...plans.map((p) => ({ ...p, nodes })));
        break;
      }
    }
    out.sort((a, b) => a.cost - b.cost);
    this.plans.set(key, out);
    return out;
  }

  /** 通道 c 排成 h 行排不排得下。只问行不行，找到一种就停，比 plansOf 省 */
  holds(c, h, seats = []) {
    const key = keyOf(c, h, seats);
    if (this.plans.has(key)) return this.plans.get(key).length > 0;
    if (this.held.has(key)) return this.held.get(key);
    let ok = false;
    for (const side of this.floating.has(c) ? ['lo', 'hi'] : [null]) {
      const nodes = side ? this.powerIn(c, h, side) : [];
      if (!nodes) continue;
      const blocks = seats.length ? [...nodes, ...seats] : nodes;
      ok = RELAX.some((how) => channelPlans(this.P, c, h, { blocks, ...how, most: 1, segs: this.segsOf(c) }).length);
      if (ok) break;
    }
    this.held.set(key, ok);
    return ok;
  }

  segsOf(c) {
    return (this.segs[c] ??= segsIn(this.P, c));
  }

  powerIn(c, h, side) {
    const out = [];
    for (const i of this.floating.get(c)) {
      const range = floatRange(this.P, c, h, i);
      if (!range) return null;
      const { x } = this.P.nodes[i];
      const y = range[side];
      const { r } = this.P.env.power;
      out.push({ i, y, x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    }
    return out;
  }

  /** 每条通道最矮几行才排得下；有一条怎么都排不下，返回 null、记下原因 */
  lowest() {
    const out = [];
    for (let c = 0; c < this.channels; c++) {
      let h = this.P.hmin[c];
      while (h <= TALLEST && !this.holds(c, h)) h++;
      if (h > TALLEST) {
        this.lastWhy = `通道 ${c} 分拣器排不下`;
        return null;
      }
      out.push(h);
    }
    return out;
  }

  /** 站 k（中心在第 y 行）伸进通道 c 的那一块，行从通道底数；那一带没有段就不用管，返回 null。dx：Q 比 P 整片往右挪了几格 */
  stationSeat(Q, k, y, c, base, h, dx) {
    const y0 = y - 3 - base[c];
    const y1 = y + 3 - base[c];
    if (y1 < 0 || y0 >= h[c]) return null;
    const x = Q.stations[k].x - dx;
    if (!this.P.segs.some((s) => s.channel === c && s.a <= x + 7 && s.b >= x - 7)) return null;
    return { x0: x - 4, x1: x + 4, y0: Math.max(0, y0), y1: Math.min(h[c] - 1, y1) }; // 伸出通道的不算，好认出是同一回事
  }

  /** 每条通道有哪几座站伸进来 */
  stationSeats(Q, V, h, dx) {
    return h.map((_, c) => Q.stations.flatMap((_, k) => this.stationSeat(Q, k, V.stationY[k], c, V.base, h, dx) ?? []));
  }

  /** 站放不下就加高：在顶住它的那几条通道里挑段最挤的，一次一行。返回 { h, V, seats }，加到头还不行是 null。Q 是横着挪过的 P；高到 most 行还没放下就不加了，回 { h, V } */
  settle(Q, heights, dx = 0, most = Infinity) {
    if (Q !== this.P) return this.settleIn(Q, heights, dx, most);
    const key = heights.join();
    if (this.settled.has(key)) return this.settled.get(key);
    const r = this.settleIn(Q, heights, dx, most);
    if (!r || r.seats) this.settled.set(key, r);
    return r;
  }

  settleIn(Q, heights, dx, most) {
    const h = heights.slice();
    const fits = (k, y, base) =>
      h.every((x, c) => {
        const seat = this.stationSeat(Q, k, y, c, base, h, dx);
        return !seat || this.holds(c, x, [seat]);
      });
    for (let i = 0; i < 40; i++) {
      if (most < Infinity) {
        const V = vertical(Q, h, null, true);
        if (V.H >= most) return { h, V };
      }
      const V = vertical(Q, h, fits);
      if (!V.lack) return { h, V, seats: this.stationSeats(Q, V, h, dx) };
      const [from, to] = V.lack;
      let best = -1;
      let worst = -1;
      for (let c = from; c <= to; c++) {
        if (!this.holds(c, h[c] + 1)) continue;
        const crowd = this.segCount[c] / Math.max(1, h[c]) + (c === from || c === to ? 0.01 : 0);
        if (crowd > worst) {
          worst = crowd;
          best = c;
        }
      }
      if (best < 0) return null;
      h[best]++;
    }
    return null;
  }

  heightOf(h) {
    return this.settle(this.P, h)?.V.H ?? NO_ROOM;
  }

  /**
   * 在这样的通道高下走最多 tries 回，每回不成就在出事的地方换排法、挪喷涂机。成了返回 { Q, site, h, H, W, chains, nodes, spots, more, picks }。
   * Q 是整片往右挪了 dx 格的 P（收窄时用）；spots 喷涂机从哪种放法起头，picks 每条通道从第几种排法起头；more 先占住的配电站；like 上一回走通的工地，路照着它走
   */
  attempt(heights, tries, { Q = this.P, dx = 0, spots = new Map(), more = [], picks = null, like = null } = {}) {
    const { P } = this;
    const settled = this.settle(Q, heights, dx);
    if (!settled) {
      this.lastWhy = '站放不下';
      return null;
    }
    const { h, V, seats } = settled;
    const pick = h.map((_, c) => picks?.[c] ?? 0); // 每条通道用第几种排法
    this.heat.fill(0);
    this.nearly = null;
    let dark = 0;
    let probe = true;
    let doubt = -1;
    for (let t = 0; t < tries && !this.stop(); ) {
      const chosen = this.choose(h, seats, pick);
      if (!chosen) {
        this.lastWhy = '通道没有排法';
        return null;
      }
      const floatAt = floatsOf(chosen);
      const plans = dx ? chosen.map((p) => sameShift(p, dx)) : chosen;
      const r = build(Q, plans, V, { keep: this.keep, floatAt, levels: this.levels, spots, more, stop: this.stop, probe, like, doubt });
      doubt = r.dead ?? -1;
      if (r.probed) probe = false; // 这样的通道高供电补得齐，看一回就够
      let step = 1;
      if (r.dark) {
        this.lastWhy = r.why;
        this.hotAt(V, r.at, true);
        return null;
      }
      if (r.ok) {
        const chains = chainCells(r);
        const nodes = fillPower(Q, r, chains.cells, r.gap);
        if (nodes) return { Q, site: r, h, H: V.H, W: Q.W, chains, nodes, spots, more, picks: pick };
        this.lastWhy = '供电盖不全';
        r.at = r.gap.miss;
        if (dark++ < DARK) {
          more = [...more, ...r.gap.want]; // 知道补在哪了：先占住再走一回
          t += step;
          continue;
        }
        // 占住了也不行：把没电的那几处记成出事的地方，换一份或者加高
        if (t >= 1) {
          this.hotAt(V, r.at, true);
          return null;
        }
        more = [];
      } else {
        this.lastWhy = r.why;
        if (r.walked) {
          like = r.walked;
          this.nearly = { h, spots, picks: pick.slice(), walked: like };
        }
        // 喷涂机没地方、有线没路，多半是喷涂机摆得不好，换个摆法就行，这种回合便宜，只算 0.2 回
        if (this.movable && (r.noRoute || r.stuckGroup != null)) step = 0.2;
      }
      this.reshuffle(pick, h, V, r);
      if (this.movable) spots = this.moveCoaters(spots, r);
      t += step;
    }
    return null;
  }

  /** 每条通道用第 pick[c] 种排法；有一条没有排法是 null */
  choose(h, seats, pick) {
    const chosen = h.map((x, c) => {
      const all = this.plansOf(c, x, seats[c]);
      return all[pick[c] % all.length];
    });
    return chosen.every(Boolean) ? chosen : null;
  }

  /** 通道这样高（不走线，段照头一种排法），还有几处供电盖不到；摆不下、说不准的是无穷大 */
  unlitAt(heights) {
    const S = this.settle(this.P, heights);
    const chosen = S && this.choose(S.h, S.seats, S.h.map(() => 0));
    if (!chosen) return Infinity;
    const { gap } = build(this.P, chosen, S.V, { keep: this.keep, floatAt: floatsOf(chosen), levels: this.levels, spots: new Map(), more: [], stop: this.stop, probe: 'only' });
    return !gap ? Infinity : gap.full || gap.want ? 0 : gap.miss.length;
  }

  /** 出事的地方在哪几条通道，记一笔。dark 是没电的点：在工厂那行里的，上下两条通道都算 */
  hotAt(V, at, dark = false) {
    const { rows } = this.P;
    const hot = new Set();
    for (const [, y] of at) {
      let c = 0;
      while (c < rows.length && V.cy[c] + rows[c].above < y) c++;
      for (const q of dark && c < rows.length && y > V.cy[c] - rows[c].below ? [c, c + 1] : [c]) {
        hot.add(q);
        this.heat[q]++;
      }
    }
    return hot;
  }

  /** 出事的那几条通道换排法 */
  reshuffle(pick, h, V, r) {
    const { P, rnd } = this;
    const change = (c) => {
      pick[c] = Math.floor(rnd() * this.plansOf(c, h[c]).length);
    };
    const hot = this.hotAt(V, r.at);
    if (r.noRoute) for (let c = 0; c < this.channels; c++) if (rnd() < 0.15) hot.add(c);
    for (const c of hot) if (rnd() < 0.7) change(c);
    if (!hot.size || rnd() < 0.3) change(Math.floor(rnd() * this.channels));
  }

  /** 出事的地方旁边的喷涂机、集装机换个放法，返回新的 spots */
  moveCoaters(old, r) {
    const { P, rnd } = this;
    const spots = new Map(old);
    const move = (id) => {
      if (typeof id === 'string') return spots.set(id, { skip: Math.floor(rnd() * rnd() * 24) }); // 集装机、分流器
      const alone = P.groups[id].members.length === 1;
      const skip = Math.floor(rnd() * rnd() * 24);
      const flip = rnd() < 0.3 && (alone || rnd() < 0.3);
      spots.set(id, { skip, flip, lift: rnd() < 0.25 });
    };
    if (r.stuckGroup != null) {
      // 这组没地方放：别的组让让
      for (const g of P.groups) if (g.id !== r.stuckGroup && rnd() < 0.5) move(g.id);
      return spots;
    }
    const near = new Set(r.deadGroups ?? []);
    for (const g of r.groupAt ?? []) if (r.at.some(([x, y]) => Math.abs(x - g.x) + Math.abs(y - g.y) < 6)) near.add(g.id);
    for (const [name, list] of [['p', r.pileAt], ['f', r.fanAt]])
      list?.forEach((q, i) => {
        if (r.at.some(([x, y]) => Math.abs(x - q.x) + Math.abs(y - q.y) < 6)) near.add(name + i);
      });
    for (const id of near) if (rnd() < 0.7) move(id);
    if (!near.size && rnd() < 0.5) {
      const all = [...P.groups.map((g) => g.id), ...P.pilers.map((p) => `p${p.id}`), ...P.fans.map((f) => `f${f.id}`)];
      move(all[Math.floor(rnd() * all.length)]);
    }
    return spots;
  }

  /** 走几回：小图走一回便宜，多试几回 */
  times(n) {
    return Math.max(1, Math.round(n * Math.min(3, Math.max(this.pains.tries, USUAL / (this.P.W * this.P.H)))));
  }

  /** 有长宽比上限时，太扁了就把段最挤的通道加高到守得住 */
  stretch(h, w) {
    const least = Math.ceil(w / this.ratio - 1e-9);
    for (let i = 0; i < 40; i++) {
      const S = this.settle(this.P, h);
      if (!S || S.V.H >= least) return S?.h ?? h;
      h = S.h.slice();
      for (let more = least - S.V.H; more > 0; more--) {
        // 差几行一次加够，再看站放不放得下
        const order = h.map((_, c) => c).sort((a, c) => this.segCount[c] / (1 + h[c]) - this.segCount[a] / (1 + h[a]) || a - c);
        const c = order.find((c) => this.holds(c, h[c] + 1));
        if (c == null) return h;
        h[c]++;
      }
    }
    return h;
  }

  /** 从最矮的通道高起。返回这样至少多大（面积），怎么都放不下、或者不比 cap 小是 null，原因在 lastWhy */
  open(cap) {
    this.hmin = this.lowest();
    if (!this.hmin) return null;
    const w = widthOf(this.P);
    this.w = Math.max(1, w - SLIM); // 先往窄了估
    const low = this.settle(this.P, this.hmin, 0, Math.ceil(cap / this.w));
    if (!low) return this.give('站放不下');
    if (!low.seats) return this.give(this.notSmaller());
    this.h = this.ratio < Infinity ? this.stretch(this.hmin, w) : this.hmin;
    this.dark = 0;
    this.rounds = 0;
    const size = this.size(cap);
    if (size == null) return null;
    if (size >= cap) return this.give(this.notSmaller());
    this.w = Math.min(w, this.P.W - this.slide({ all: 0, left: 0, right: 0, w: 0 }, [], this.h, this.H).length);
    return this.H * this.w;
  }

  /** 现在的通道高下整张至少多大 */
  size(cap) {
    const S = this.settle(this.P, this.h, 0, Math.ceil(cap / this.w));
    if (!S) return this.give('站放不下');
    this.h = S.h;
    this.H = S.V.H;
    return S.V.H * this.w;
  }

  /**
   * 在现在的通道高下走一回；走不通就把出事最多的通道加高 1 行。cap：面积比这小才要。
   * 返回 { best 走通的 }，或者 { size 加高以后至少多大 }；没指望了是 null，原因在 lastWhy
   */
  step(cap) {
    const { rnd } = this;
    if (this.H * this.w >= cap) return this.give(this.notSmaller());
    const n = this.nearly;
    const best = this.attempt(this.h, this.times(TRIES), n ? { spots: n.spots, picks: samePicks(this.h, n.h, n.picks), like: n.walked } : {});
    if (best) return { best: this.lower(best, this.hmin) };
    const stuck = () => this.give(`走不通：${this.lastWhy || '活干够了'}`);
    if (this.stop() || ++this.rounds >= 10 || (this.lastWhy === '供电盖不全' && ++this.dark > 3)) return stuck();
    if ((this.H + 1) * this.w >= cap) return this.give(this.notSmaller());
    const unlit = this.lastWhy === '供电盖不全'; // 供电设施要一整块空地：加在一条里，别摊开
    const heat = this.heat.map((x, c) => x + 0.2 * ((this.heat[c - 1] ?? 0) + (this.heat[c + 1] ?? 0))); // 自己加不了，隔壁的也有用
    const order = this.h.map((x, c) => ({ c, heat: unlit ? heat[c] + x / 100 : heat[c] / (1 + x), tie: rnd() })).sort((a, b) => b.heat - a.heat || a.tie - b.tie);
    const can = order.filter((o) => this.holds(o.c, this.h[o.c] + 1));
    if (!can.length) return stuck();
    const [first, second] = can.map(({ c }) => this.h.map((x, i) => x + (i === c)));
    this.h = unlit && second && this.unlitAt(second) < this.unlitAt(first) ? second : first; // 缺电的，头两条里加哪条更管用，看一眼就知道
    const size = this.size(cap);
    return size == null ? null : { size };
  }

  notSmaller() {
    return `不比现有的小${this.lastWhy && `（${this.lastWhy}）`}`;
  }

  give(why) {
    this.lastWhy = why;
    return null;
  }

  /** 从走通了的 best 改一点再走：先照它补供电的地方占住；补过供电的不行再不占、让它重新挑 */
  again(best, h, tries, how = {}) {
    const { spots, more } = best;
    const picks = samePicks(h, best.h, best.picks);
    return this.attempt(h, tries, { ...how, spots, more, picks, like: best.site }) ?? (more.length ? this.attempt(h, tries, { ...how, spots, picks, like: best.site }) : null);
  }

  /** 走通了，一条条通道试着减 1 行 */
  lower(best, hmin) {
    for (let again = true; again && !this.stop(); ) {
      again = false;
      for (let c = 0; c < this.channels; c++) {
        if (best.h[c] <= hmin[c]) continue;
        const h = best.h.slice();
        h[c]--;
        const H = this.heightOf(h);
        if (H >= best.H || best.W > H * this.ratio + 1e-9) continue;
        const r = this.again(best, h, this.times(LOWER_TRIES));
        if (r && r.H < best.H) {
          best = r;
          again = true;
          break;
        }
      }
    }
    return best;
  }

  /** 从 at（整片、左边的站、右边的站各挪了几格，图宽了几列）起，不用 dead 里的挪法，一列列能收到哪：只看摆不摆得下、高不高过 H，不走线 */
  slide(at, dead, h, H) {
    const { P, keep } = this;
    const none = noShift(P);
    const isLeft = leftStations(P);
    const [west, east] = rims(P);
    const inside = (Q) =>
      Q.rows.every((r) => leftOf(r.machines[0]) >= west && rightOf(r.machines.at(-1)) < Q.W - east) &&
      Q.stations.every((s) => s.x >= 3 && s.x + 3 < Q.W) &&
      Q.nodes.every((n, i) => !keep[i] || (n.x - P.env.power.r >= west && n.x + P.env.power.r < Q.W - east));
    const out = [];
    const off = new Set(dead);
    for (let i = 0; i < MOVES.length; ) {
      const move = MOVES[i];
      const next = { all: at.all + move.all, left: at.left + move.left, right: at.right + move.right, w: at.w - 1 };
      const Q = off.has(i) ? null : shifted(P, none, next.all, isLeft.map((l) => (l ? next.left : next.right)), P.W + next.w);
      if (!Q || !inside(Q) || H > Q.W * this.ratio + 1e-9 || !(this.settle(Q, h, next.all)?.V.H <= H)) {
        off.add(i++);
        continue;
      }
      out.push({ at: next, Q, i });
      at = next;
      i = 0;
    }
    return out;
  }

  /**
   * 收窄：右边的站靠过来；整片工厂连右边的站靠过去；左边的站也跟着；只裁右边的空列。
   * 先不走线、只看摆不摆得下，一列列挪到头；再从最窄的走起，走不通折半往回退。cap：面积比这小才要，再窄也到不了的不走
   */
  narrow(best, cap) {
    const dead = new Set();
    for (let at = { all: 0, left: 0, right: 0, w: 0 }; !this.stop(); ) {
      const way = this.slide(at, dead, best.h, best.H);
      const far = way.findIndex(({ Q }) => Q.W * best.H < cap); // 至少收到这一步才有用
      if (far < 0) break;
      let lo = 0; // 收到第几步走得通
      let hi = way.length;
      while (lo < hi && hi > far && !this.stop()) {
        const mid = hi === way.length && !lo ? hi : Math.max(far + 1, (lo + hi + 1) >> 1);
        const { Q, at: to } = way[mid - 1];
        const go = (from) => {
          const r = this.again(from, best.h, this.times(NARROW_TRIES), { Q, dx: to.all });
          return r && r.H <= best.H ? r : null;
        };
        const r = go(best) ?? (this.pains.afresh ? go({ ...best, site: null }) : null); // 照上一回的线改不成，从头走还可能成
        if (r) {
          best = r;
          at = to;
          lo = mid;
        } else hi = mid - 1;
      }
      if (lo === way.length) continue; // 还能不能再挪，再看一眼
      if (lo <= far && best.W * best.H >= cap) break;
      dead.add(way[lo].i);
    }
    return best;
  }
}

/** 漂着的配电站各放在哪条通道第几行 */
const floatsOf = (chosen) => new Map(chosen.flatMap((p, c) => (p.nodes ?? []).map((n) => [n.i, { c, y: n.y }])));

/** 哪些站在工厂左边（按各行头尾的平均算中线） */
function leftStations(P) {
  const mid = P.rows.reduce((x, r) => x + r.machines[0].cx + r.machines.at(-1).cx, 0) / (2 * P.rows.length);
  return P.stations.map((s) => s.x < mid);
}

/** 工厂、行里的配电站、站从最左到最右一共几列：收窄最多收到这么宽 */
export function widthOf(P) {
  const ends = [];
  for (const n of P.nodes) if (n.row != null) ends.push(n.x - P.env.power.r, n.x + P.env.power.r);
  for (const r of P.rows) ends.push(leftOf(r.machines[0]), rightOf(r.machines.at(-1)));
  for (const s of P.stations) ends.push(s.x - 3, s.x + 3);
  const [west, east] = rims(P);
  return Math.max(...ends) - Math.min(...ends) + 1 + west + east;
}
/** 不接站的图，左右两边各要给口留几列 */
const rims = (P) => (P.edge ?? [false, false]).map(Number);

/** 站往外让：左边有站就整片往右 l 格，右边的站再往右 r 格 */
function apart(P, isLeft, l, r) {
  const Q = shifted(P, noShift(P), l, isLeft.map((left) => (left ? 0 : l + r)), P.W + l + r);
  Q.hmin = P.hmin;
  return Q;
}

/** 给站口的喷涂机腾地方：站（连着旁边的喷涂机）往外让 n 列 */
export function aside(P, n) {
  const isLeft = leftStations(P);
  return apart(P, isLeft, isLeft.includes(true) ? n : 0, isLeft.includes(false) ? n : 0);
}

/** 站和工厂上下错不开、把高度撑住了：横着让开几列，换矮几行。挑估出来面积最小的 */
export function unstick(P) {
  const isLeft = leftStations(P);
  const { H } = vertical(P, P.hmin, null, true); // 站都让开了最矮也有这么高
  let best = null;
  for (let l = 0; l <= 6; l++)
    for (let r = 0; r <= 6; r++) {
      if ((!l && !r) || (l && !isLeft.includes(true)) || (r && !isLeft.includes(false))) continue;
      // 只看站和工厂隔多远，不用真挪整片
      const Q = { ...P, stations: P.stations.map((s, k) => ({ x: s.x + (isLeft[k] ? -l : r), y: s.y })) };
      const width = widthOf(Q);
      if (best && H * width >= best.area) continue;
      P.meter.seats += 300;
      const area = leastHeight(Q).height * width;
      if (!best || area < best.area) best = { area, l, r };
    }
  return best && apart(P, isLeft, best.l, best.r);
}

/** 通道都压到最矮时整张至少多高。站还放不下的（stuck）把差的几行加上 */
export function leastHeight(P) {
  const V = vertical(P, P.hmin, null, true);
  return V.lack ? { height: V.H + V.need, stuck: true } : { height: V.H, stuck: false };
}
