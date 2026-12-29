// 轨道：每个通道里地面段分到第几条轨道、按流量重排，再定各通道和工厂行的纵向位置
import { SORTER_SPEED } from '../../rules/sorter.js';
import { STATION_COLS, TRACK_PERMS } from './shared.js';

/** 热点里反复用的临时数组：长度不够时换一块更长的，各次调用共用（同一线程里 route() 不会重入，用完即弃） */
const SCRATCH = [];
const scratch = (slot, Type, n) => {
  let a = SCRATCH[slot];
  if (!a || a.length < n) a = SCRATCH[slot] = new Type(Math.max(n, 64));
  return a;
};
/** 同样各次调用共用的普通数组（放段对象、轨道末端这些要原样保留的值）：都是先写后读，只读这一次写过的前几项 */
const LISTS = [];
const list = (slot) => (LISTS[slot] ??= []);
/** 每个通道的地面段（按通道分桶）：BUCKETS[c] 的前 nOf[c] 项是这一次的，同样各次共用 */
const BUCKETS = [];

/** 宽通道最多几条轨（opt.wideTracks）：分拣器最长 3 格，下方一行够第 0~2 条、上方一行够第 n−3~n−1 条 */
export const WIDE_MAX = 6;
/** 一段一段定轨（stepAssign）：同时留几种走法、多占一条轨道当成多少罚分、最多几条轨。同 rust/crates/plan/src/tracks.rs */
const STEP_STATES = 8;
const STEP_LANE = 600;
const STEP_MOST = 8;
/** 折线（opt.trackCuts）：两组工厂之间至少空几格才切得开；空得超过几格的中间那截单算一段；换一次轨道、抬高一格当成多少台·格的分拣器 */
const CUT_ROOM = 1;
const CUT_LONG = 14;
const CUT_COST = 12;
const CUT_LIFT = 0.5;
/** 带能抬走，轨数就可以比左边缘算法的少：从少几条试起；同时留几种走法 */
const CUT_FEWER = 2;
const CUT_STATES = 8;
/** 抬在高架上，不占地面轨道 */
const LIFTED = -1;
/** 掉头：上下两行都要取的一截，先贴着一行走到头，再掉头贴着另一行走回来，占两条轨道。记成 TURN + 先走的轨道 × 8 + 后走的轨道 */
const TURN = 128;
/** 各条轨道上是第几截，加上这个数：下一截不能在同一条轨道上接着走 */
const SHUT = 32768;
/** 这一截从哪条轨道接着上游（掉头的是先走的那条） */
const lead = (t) => (t >= TURN ? (t >> 3) & 7 : t);
/** 段没有取放口时用的空数组（只读） */
const NO_TAPS = [];
/** 超轨惩罚有关的块：第 c − 1、c 行的块按行、行里的先后排开，每次一份新数组 */
const rowsBids = (rows, c) => {
  const out = [];
  for (let r = 0; r < rows.length; r++) {
    if (r !== c && r !== c - 1) continue;
    const row = rows[r];
    for (let i = 0; i < row.length; i++) out.push(row[i]);
  }
  return out;
};

/** route() 的一步：读写共享的布局上下文 c */
export function placeTracks(c) {
  const { P, R, addPenalty, extraBottom, extraTop, labGaps, legs, opt, pos, rowAbove, rowBelow, rows, segments, side, xL, xR } = c;
  // 研究站夹带（layout/belts.js 的 labGaps）往上方通道升出去：最上面一行有夹带时，最上面那条通道没有段也留 1 行给它走
  let gapTop = false;
  if (labGaps) for (let i = 0; i < labGaps.length; i++) if (labGaps[i].row === R - 1) gapTop = true;
  // ---------- C. 轨道分配（左边缘算法；实测同轨首尾相接的两段不会被游戏自动连上，所以可以紧挨） ----------
  // 每个通道：c 通道号、tracks 各条轨道目前的末端、n 轨道数、h 占几行、base 第一条轨道的 y。排完这个通道的轨道再建
  const channels = [];
  // 每个通道的地面段（保持 segments 里的先后，桶见 BUCKETS），下面 C、C2 共用。通道号不是 0..R 的整数时跳过（-0 当 0）
  const nOf = scratch(8, Int32Array, R + 1);
  nOf.fill(0, 0, R + 1);
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const ch = s.ch;
    if ((ch | 0) !== ch || ch < 0 || ch > R) continue;
    (BUCKETS[ch] ??= [])[nOf[ch]++] = s;
  }
  // 不能同轨的两段（layout/belts.js 的 noTrackWith：喷涂时同一通道里由高架相连的放料段、取料段）：对方已经分在这条轨道上就跳过
  const partnerOn = (s, t) => {
    const ids = s.noTrackWith;
    if (!ids) return false;
    for (let i = 0; i < ids.length; i++) if (segments[ids[i]].track === t) return true;
    return false;
  };
  /**
   * 宽通道分轨：每段由谁接决定能放哪几条轨（下方那行的口 t + 1 + 多伸的 ≤ 3，上方那行的口 n − t + 多伸的 ≤ 3），
   * 从左往右逐段放：只被下方接的从低往高找空轨、只被上方接的从高往低、两边都接的从低往高（能放的本来就在中间）。
   * 轨数从左边缘算法的条数起往上试到 WIDE_MAX，放得下就定下来（ch.wide），都放不下就照旧（下面按超轨罚）
   */
  // segs 的前 m 项是这个通道排好的段（共用的数组）
  const wideAssign = (ch, segs, m) => {
    const hasA = scratch(3, Uint8Array, m);
    const hasB = scratch(4, Uint8Array, m);
    const xA = scratch(5, Int32Array, m);
    const xB = scratch(6, Int32Array, m);
    const keep = scratch(7, Int32Array, m);
    for (let i = 0; i < m; i++) {
      const s = segs[i];
      hasA[i] = 0;
      hasB[i] = 0;
      xA[i] = 0;
      xB[i] = 0;
      keep[i] = s.track;
      const taps = s.taps || NO_TAPS;
      for (let j = 0; j < taps.length; j++) {
        const p = pos.get(taps[j].bid);
        if (p.row !== ch.c) {
          hasB[i] = 1;
          xB[i] = Math.max(xB[i], extraTop(p));
        } else {
          hasA[i] = 1;
          xA[i] = Math.max(xA[i], extraBottom(p));
        }
      }
    }
    // 各条轨道目前的末端：前 n 项是这一轮的（共用的数组，每轮先写满 n 项再读）
    const ends = list(2);
    for (let n = ch.n; n <= WIDE_MAX; n++) {
      for (let t = 0; t < n; t++) ends[t] = -Infinity;
      for (let i = 0; i < m; i++) segs[i].track = -1;
      let ok = true;
      for (let i = 0; i < m && ok; i++) {
        const s = segs[i];
        const lo = hasA[i] ? Math.max(0, n - 3 + xA[i]) : 0;
        const hi = hasB[i] ? Math.min(n - 1, 2 - xB[i]) : n - 1;
        let t = -1;
        if (hasA[i] && !hasB[i]) {
          for (let u = hi; u >= lo; u--)
            if (s.a >= ends[u] + 1 && !partnerOn(s, u)) {
              t = u;
              break;
            }
        } else
          for (let u = lo; u <= hi; u++)
            if (s.a >= ends[u] + 1 && !partnerOn(s, u)) {
              t = u;
              break;
            }
        if (t < 0) ok = false;
        else {
          ends[t] = s.b;
          s.track = t;
        }
      }
      if (ok) {
        ch.n = n;
        ch.wide = true;
        ch.tracks = ends.slice(0, n);
        return;
      }
    }
    for (let i = 0; i < m; i++) segs[i].track = keep[i];
  };
  /** 把一个通道的段（排好的）切成一截一截，按左端排好。相邻两组工厂要的轨道一样、离得又不远的不切；劈开的带不切 */
  const cutPieces = (ch, segs, m) => {
    const out = [];
    for (let k = 0; k < m; k++) {
      const s = segs[k];
      const whole = { s, a: s.a, b: s.b, x0: s.a, x1: s.b, prev: -1, bare: false, turn: 0, more: false };
      if (!opt.trackCuts || !s.dir || s.dir !== s.dout || s.split != null || s.cont != null || !s.taps?.length) {
        out.push(whole);
        continue;
      }
      // 每组工厂占的列、要从下方（上方）伸几格（不要是 -1）
      const spans = s.taps.map((tp) => {
        const p = pos.get(tp.bid);
        return p.row !== ch.c ? { x0: p.tmin, x1: p.tmax, lo: extraTop(p), hi: -1 } : { x0: p.tmin, x1: p.tmax, lo: -1, hi: extraBottom(p) };
      });
      const mid = s.sprayGap === 'mid';
      if (mid && s.gapX != null) {
        const end = s.gapX + s.dir * 5;
        spans.push({ x0: Math.min(s.gapX, end), x1: Math.max(s.gapX, end), lo: -1, hi: -1 });
      }
      spans.sort((p, q) => p.x0 - q.x0 || p.x1 - q.x1);
      // 挨着的并成一组：先并切不开的，再并要的轨道一样、离得不远的
      const runs = [];
      for (let i = 0; i < spans.length; ) {
        const g = { ...spans[i++] };
        while (i < spans.length && spans[i].x0 - g.x1 - 1 < CUT_ROOM) {
          g.x1 = Math.max(g.x1, spans[i].x1);
          g.lo = Math.max(g.lo, spans[i].lo);
          g.hi = Math.max(g.hi, spans[i].hi);
          i++;
        }
        const q = runs.at(-1);
        if (q && q.lo === g.lo && q.hi === g.hi && g.x0 - q.x1 - 1 <= CUT_LONG) q.x1 = g.x1;
        else runs.push(g);
      }
      const right = s.dir > 0;
      let { a } = s;
      for (let i = 0; i < runs.length; i++) {
        const { x1, lo, hi } = runs[i];
        const x0 = i ? a + 1 : runs[i].x0;
        const me = { ...whole, a, x0, x1 };
        // 掉头：两行都要取，放料的都在一行；后面还接着高架的最后一截不掉头，图的两边留得出竖着的高架
        const last = right ? i + 1 === runs.length : i === 0;
        if (lo >= 0 && hi >= 0 && !mid && !(last && goesOn.has(s.id)) && x0 - 3 >= (side ? STATION_COLS : xL) && x1 + 3 <= xR) {
          me.turn = 3;
          for (const tp of s.taps) {
            const p = pos.get(tp.bid);
            if (tp.io === 'out' && p.tmin >= x0 && p.tmax <= x1) me.turn &= p.row !== ch.c ? 1 : 2;
          }
          me.more = !last;
          if (me.turn && last) {
            // 掉头的地方在头外面多占一格
            if (right) me.b += 1;
            else me.a -= 1;
          }
        }
        out.push(me);
        if (i + 1 === runs.length) break;
        const to = runs[i + 1].x0;
        me.b = x1 + 1;
        if (to - x1 - 1 > CUT_LONG) {
          out.push({ ...whole, a: x1 + 1, b: to - 1, x0: x1 + 2, x1: to - 2, bare: true });
          a = to - 1;
        } else a = x1 + 1;
      }
    }
    if (!opt.trackCuts) return out; // 先后照旧
    out.sort((p, q) => p.a - q.a || p.b - q.b || p.s.id - q.s.id);
    const seen = new Map();
    for (let i = 0; i < out.length; i++) {
      out[i].prev = seen.get(out[i].s) ?? -1;
      seen.set(out[i].s, i);
    }
    return out;
  };
  /** 定轨时换了轨道的带：[段, 按流向的各段 { x0, x1, track, back, taps }]，全部通道定完再切开（applyCuts） */
  const cuts = [];
  /** 后面还接着高架的段 */
  const goesOn = new Set(opt.trackCuts ? legs.map((l) => l.from).filter((id) => id >= 0) : []);
  /**
   * 一段一段定轨（opt.trackSteps，跨线图的块用）。一条通道有几百格长时，整条统一挑一种轨道排法太难：有一处够不着，几十处都跟着作废。
   * 这里从左往右逐截放，前面的走完了轨道就空出来，后面的重新挑；同时留着的走法按「各条轨道占到哪」合并，等于每一处各挑各的最好排法。
   * opt.trackCuts 时一条带还能半路换轨道（折线，cutPieces）：两截之间用一小段高架接，长的空截可以整截抬上去。
   * 先比够不着的台数，再比分拣器长短。放成了返回 true。segs 的前 m 项是这个通道排好的段
   */
  const stepAssign = (ch, segs, m) => {
    const n0 = ch.n;
    const speed = SORTER_SPEED[opt.sorter];
    const cut = !!opt.trackCuts;
    if (!speed || (n0 > STEP_MOST && !cut) || m > 250) return false;
    const pieces = cutPieces(ch, segs, m);
    const w = pieces.length;
    const far = new Float64Array(w * 2 * STEP_MOST); // 第 i 截由下方（前一半）、上方（后一半）接，伸 1、2、… 格时够不着的台数、代价
    const fee = new Float64Array(w * 2 * STEP_MOST);
    for (let i = 0; i < w; i++) {
      const e = pieces[i];
      if (e.bare) continue;
      for (const tp of e.s.taps || NO_TAPS) {
        const p = pos.get(tp.bid);
        if (p.tmin < e.x0 || p.tmax > e.x1) continue;
        const below = p.row !== ch.c;
        const extra = below ? extraTop(p) : extraBottom(p);
        for (let k = 0; k < STEP_MOST; k++) {
          const len = k + 1 + extra;
          const q = (2 * i + (below ? 0 : 1)) * STEP_MOST + k;
          if (len > 3) {
            far[q]++;
            fee[q] += p.n * 100;
          } else fee[q] += p.n * (len - 1 + Math.max(0, Math.ceil((tp.rate * opt.headroom) / speed[len] - 1e-9) - 1) * 3);
        }
      }
    }
    // 不能同轨的两段：号小的在上游，上游最后一截和下游第一截之间那根高架两头不能同轨
    const partners = [];
    const endOf = (s, last) => (s.dir > 0 === last ? pieces.findLastIndex((e) => e.s === s) : pieces.findIndex((e) => e.s === s));
    for (let i = 0; i < w; i++) {
      const { s } = pieces[i];
      const mine = [];
      for (const id of s.noTrackWith ?? NO_TAPS) {
        const t = segs.findIndex((x, k) => k < m && x.id === id);
        if (t >= 0 && endOf(s, s.id < id) === i) mine.push(endOf(segs[t], id < s.id));
      }
      partners.push(mine);
    }
    let best = null;
    // 最少、最多几条轨；同时留几种走法
    const least = cut ? Math.min(n0, WIDE_MAX, Math.max(3, n0 - CUT_FEWER)) : n0;
    const most = Math.min(STEP_MOST, Math.max(n0, Math.min(WIDE_MAX, n0 + 1)));
    const keep = cut ? CUT_STATES : STEP_STATES;
    const scoreOf = (n, x) => x.far * P.tracks + (n - least) * STEP_LANE + (!cut ? 0 : n > WIDE_MAX ? x.cost + (n - 3) * P.tracks : x.cost);
    for (let n = least; n <= most; n++) {
      const from = [];
      const lane = [];
      let now = [{ on: Array(n).fill(-1), far: 0, cost: 0, at: -1, mark: '' }]; // on：各条轨道上是第几截，空着是 -1
      for (let i = 0; i < w; i++) {
        const { a, b, prev, bare, turn } = pieces[i];
        const right = pieces[i].s.dir > 0;
        const next = [];
        for (const st of now) {
          const stay = prev >= 0 ? st.on.indexOf(prev) : -1; // 同一条带的前一截还在哪条轨上（接着用同一条就不用换）
          const on = st.on.map((q) => (q >= 0 && a >= pieces[q % SHUT].b + 1 ? -1 : q));
          let taken = 0;
          let mark = st.mark;
          let wait = false;
          for (const q of partners[i]) {
            if (q < i) {
              let at = st.at;
              for (let k = q + 1; k < i; k++) at = from[at];
              taken |= 1 << lead(lane[at]);
              mark = mark.replace(` ${q}:${lead(lane[at])}`, '');
            } else wait = true;
          }
          const put = (x, t) => {
            const k = next.findIndex((y) => y.mark === x.mark && y.on.every((v, j) => v === x.on[j]));
            if (k >= 0 && !(x.far < next[k].far || (x.far === next[k].far && x.cost < next[k].cost))) return;
            x.at = from.length;
            if (k >= 0) next[k] = x;
            else next.push(x);
            from.push(st.at);
            lane.push(t);
          };
          for (let t = 0; t < n; t++) {
            if ((on[t] >= 0 && t !== stay) || (taken >> t) & 1) continue; // 前一截的尾和这一截的头在同一列：接着用同一条轨道就不用等它空出来
            const lo = 2 * i * STEP_MOST + t;
            const hi = (2 * i + 1) * STEP_MOST + n - 1 - t;
            const e = on.slice();
            e[t] = i;
            const cost = st.cost + fee[lo] + fee[hi] + (prev >= 0 && t !== stay ? CUT_COST : 0);
            put({ on: e, far: st.far + far[lo] + far[hi], cost, mark: wait ? `${mark} ${i}:${t}` : mark }, t);
          }
          if (turn) {
            // 掉头一次；中间的一截走完要从头上跨回去；左边那截在下游时也是跨回去接的
            const base = CUT_COST + (pieces[i].more ? (pieces[i].x1 - pieces[i].x0) * CUT_LIFT : 0) + (prev >= 0 && !right ? CUT_COST : 0);
            for (let lo = 0; lo < Math.min(3, n); lo++) {
              for (let hi = Math.max(lo + 1, n - 3); hi < n; hi++) {
                const p = 2 * i * STEP_MOST + lo;
                const q = (2 * i + 1) * STEP_MOST + n - 1 - hi;
                for (const [bit, one, two] of [[1, lo, hi], [2, hi, lo]]) {
                  if (!(turn & bit) || (taken >> one) & 1 || on[two] >= 0 || !(on[one] < 0 || (right && one === stay))) continue;
                  const e = on.slice();
                  e[one] = right ? i + SHUT : i;
                  e[two] = i + SHUT;
                  const cost = st.cost + fee[p] + fee[q] + base + (prev >= 0 && right && one !== stay ? CUT_COST : 0);
                  put({ on: e, far: st.far + far[p] + far[q], cost, mark: wait ? `${mark} ${i}:${one}` : mark }, TURN + one * 8 + two);
                }
              }
            }
          }
          if (bare) put({ on, far: st.far, cost: st.cost + (b - a) * CUT_LIFT, mark }, LIFTED);
        }
        if (next.length > keep) {
          next.sort((x, y) => x.far - y.far || x.cost - y.cost);
          next.length = keep;
        }
        now = best && next.every((x) => scoreOf(n, x) >= best.score) ? [] : next; // 已经比不过前面那个轨数的，不用走完
        if (!now.length) break;
      }
      if (!now.length) continue;
      const end = now.reduce((x, y) => (y.far < x.far || (y.far === x.far && y.cost < x.cost) ? y : x));
      const score = scoreOf(n, end);
      if (!best || score < best.score) {
        const to = Array(w);
        for (let i = w - 1, at = end.at; i >= 0; i--, at = from[at]) to[i] = lane[at];
        best = { score, n, to };
      }
      if (end.far === 0) break;
    }
    if (!best) return false;
    ch.n = best.n;
    ch.wide = true;
    ch.tracks = Array(best.n).fill(-Infinity);
    for (let i = 0; i < w; i++) {
      const t = best.to[i];
      if (t !== LIFTED) {
        ch.tracks[lead(t)] = pieces[i].b;
        if (t >= TURN) ch.tracks[t & 7] = pieces[i].b;
      }
      if (pieces[i].prev < 0) pieces[i].s.track = lead(t);
    }
    if (!opt.trackCuts) return true;
    // 换了轨道的带记下来，全部通道定完再切开
    for (let k = 0; k < m; k++) {
      const s = segs[k];
      const runs = [];
      let open = false; // 上一段还能在同一条轨道上接着走
      const mine = [];
      for (let i = 0; i < w; i++) if (pieces[i].s === s) mine.push(i);
      if (s.dir <= 0) mine.reverse();
      for (const i of mine) {
        const e = pieces[i];
        const t = best.to[i];
        if (t === LIFTED) {
          open = false;
          continue;
        }
        // rows：只要下方（true）、上方（false）那行的取放口
        const lay = (track, back, rows) => {
          let q = runs.at(-1);
          if (q && open && !back && q.track === track) {
            q.x0 = Math.min(q.x0, e.x0);
            q.x1 = Math.max(q.x1, e.x1);
          } else runs.push((q = { x0: e.x0, x1: e.x1, track, back, taps: [] }));
          for (const tp of e.bare ? NO_TAPS : s.taps || NO_TAPS) {
            const p = pos.get(tp.bid);
            if (p.tmin >= e.x0 && p.tmax <= e.x1 && (rows == null || rows === (p.row !== ch.c))) q.taps.push(tp);
          }
        };
        if (t >= TURN) {
          const one = lead(t);
          const two = t & 7;
          lay(one, false, one < two);
          lay(two, true, two < one);
          open = false;
        } else {
          lay(t, false, null);
          open = true;
        }
      }
      if (runs.length > 1) cuts.push([s, runs]);
    }
    return true;
  };
  /** 把定轨时换了轨道的带切成几段，中间各加一截高架（和两个通道之间的高架一样的零件）。原来的号留给上游第一段 */
  const applyCuts = () => {
    for (const [s, runs] of cuts) {
      const whole = { ...s };
      const right = whole.dir > 0;
      const parts = [];
      let last = s;
      runs.forEach(({ x0, x1, track, back, taps }, i) => {
        const end = i + 1 === runs.length;
        const me = { ...whole, track, taps };
        if (back) me.dir = me.dout = -whole.dir;
        // 头一段的头、没掉头的最后一段的尾照旧；掉头走完就到底的，尾不用多留
        const stop = end && back ? 0 : 1;
        const head = i > 0 ? (me.dir > 0 ? x0 - 1 : x1 + 1) : right ? whole.a : whole.b;
        const tail = !end || back ? (me.dir > 0 ? x1 + stop : x0 - stop) : right ? whole.b : whole.a;
        me.a = me.dir > 0 ? head : tail;
        me.b = me.dir > 0 ? tail : head;
        if (i > 0) {
          me.id = segments.length;
          me.fed = true;
          me.entryX = head;
          delete me.noTrackWith; // 轨道已经定了，后面不再看
        }
        if (!end || back) me.exitX = tail;
        const gap = whole.sprayGap;
        const mine = gap === 'in' || gap === 'legIn' || gap === 'edgeIn' ? i === 0 : gap === 'out' || gap === 'legOut' ? end : whole.gapX != null && whole.gapX >= me.a && whole.gapX <= me.b;
        if (!mine) me.sprayGap = me.gapX = null;
        if (i === 0) {
          Object.assign(s, me);
          return;
        }
        // 接过来的高架：前一段的尾和这一段的头同一列的就在这一列换行，不然紧挨着尾竖着换行、再走到这一段的头
        const leg = { itemId: whole.itemId, kind: 'link', from: last.id, xv: last.exitX === head ? head : last.exitX + last.dout, rate: whole.rate, id: legs.length, cells: [], to: me.id };
        legs.push(leg);
        segments.push(me);
        parts.push({ leg: leg.id }, { seg: me.id });
        last = me;
      });
      // 链里插进新的几段，原来从这条带出去的高架改从最后一段出去
      for (const { parts: list } of c.chains) {
        const at = list.findIndex((q) => q.seg === s.id);
        if (at < 0) continue;
        const out = legs[list[at + 1]?.leg];
        if (out) {
          out.from = last.id;
          if (out.spray?.seg === s.id) out.spray.seg = last.id;
        }
        list.splice(at + 1, 0, ...parts);
        break;
      }
    }
  };
  // 排序用的副本（共用的数组，前 m 项是这个通道的）；各条轨道目前的末端先记在 tr 的前 nt 项，排完再给通道对象一份刚好长度的
  const segs = list(0);
  const tr = list(1);
  for (let c = 0; c <= R; c++) {
    // 按 (a, b) 从小到大排（稳定的插入排序；一个通道里段不多）
    const m = nOf[c];
    const bucket = BUCKETS[c];
    for (let i = 0; i < m; i++) segs[i] = bucket[i];
    for (let i = 1; i < m; i++) {
      const s = segs[i];
      let j = i - 1;
      while (j >= 0 && (segs[j].a > s.a || (segs[j].a === s.a && segs[j].b > s.b))) {
        segs[j + 1] = segs[j];
        j--;
      }
      segs[j + 1] = s;
    }
    let nt = 0;
    for (let k = 0; k < m; k++) {
      const s = segs[k];
      let t = -1;
      for (let i = 0; i < nt; i++) {
        if (s.a >= tr[i] + 1 && !partnerOn(s, i)) {
          t = i;
          break;
        }
      }
      if (t < 0) t = nt++;
      tr[t] = s.b;
      s.track = t;
    }
    const ch = { c, tracks: tr.slice(0, nt), n: nt, h: 0, base: 0 };
    channels.push(ch);
    // 宽通道（opt.wideTracks）：按够得着重新分轨，成了就不罚、下面 C2 也不再重排
    if (opt.wideTracks && ch.n > opt.maxTracks) {
      wideAssign(ch, segs, m);
      // 整条通道放不下：一段一段定轨（opt.trackSteps），够不着的只罚那几根分拣器，不连累整条通道
      if (opt.trackSteps && !ch.wide) stepAssign(ch, segs, m);
    }
    // 第 4 条轨（opt.fourthTrack）：下方那行的分拣器够得着第 0~2 条、上方那行够得着第 1~3 条，每根都够得着的排法在下面 C2 里找，
    // 找不到才在那里罚；别的情况按超出的条数罚
    const four = opt.fourthTrack && ch.n === opt.maxTracks + 1 && !ch.wide;
    if (ch.n > opt.maxTracks && !four && (!ch.wide || ch.n > WIDE_MAX)) addPenalty('tracks', P.tracks * (ch.n - opt.maxTracks), `通道${ch.c} 需要 ${ch.n} 条地面轨道，超过分拣器够得着的 ${opt.maxTracks} 条`, rowsBids(rows, ch.c), null, null, ch.c);
    // 行与行之间至少留 1 格，防止制造台碰撞体（约 3.2 格）重叠（两行化工厂隔 1 行实测能放，game-rules 第 22 条）
    ch.h = (ch.c > 0 && ch.c < R) || (gapTop && ch.c === R) ? Math.max(ch.n, 1) : ch.n;
  }

  applyCuts();

  // ---------- C2. 轨道重排：常用的轨道挪到离使用它的工厂更近的一侧，分拣器就短 ----------
  // 4 条轨道（fourthTrack）时还要挑一种每根分拣器都够得着的排法：先比够不着的根数、再比代价；一根都躲不开就按超轨罚
  const speed = SORTER_SPEED[opt.sorter];
  for (let c = 0; c <= R; c++) {
    const ch = channels[c];
    const n = ch.n;
    const four = opt.fourthTrack && n === opt.maxTracks + 1;
    if (ch.wide || n < 2 || (n > 3 && !four)) continue;
    const segs = BUCKETS[c];
    const m = nOf[c];
    // 每个使用者（各段的各个取放口，按段、口的先后）原来在第几条轨道，挪到第 t 条轨道时的代价 at[n·u + t]：
    // 只取决于 t，先算好，各种排列直接查；far[n·u + t] 是够不着（只在 4 条轨道时数）
    let nu = 0;
    for (let i = 0; i < m; i++) nu += segs[i].taps.length;
    const track = scratch(0, Int32Array, nu);
    const at = scratch(1, Float64Array, n * nu);
    const far = four ? scratch(2, Uint8Array, n * nu) : null;
    let u = 0;
    for (let i = 0; i < m; i++) {
      const s = segs[i];
      for (let j = 0; j < s.taps.length; j++) {
        const tp = s.taps[j];
        const p = pos.get(tp.bid);
        const below = p.row !== ch.c; // 从下面一行的工厂伸上来（否则是上面一行伸下来）
        const extra = below ? extraTop(p) : extraBottom(p);
        track[u] = s.track;
        for (let t = 0; t < n; t++) {
          const len = (below ? t + 1 : n - t) + extra;
          if (len > 3) {
            at[n * u + t] = p.n * 100; // 够不着
            if (far) far[n * u + t] = 1;
            continue;
          }
          if (far) far[n * u + t] = 0;
          const k = Math.ceil((tp.rate * opt.headroom) / speed[len] - 1e-9);
          at[n * u + t] = p.n * (len - 1 + Math.max(0, k - 1) * 3);
        }
        u++;
      }
    }
    let pick = null;
    let pickCost = 0;
    let pickFar = 0;
    const perms = TRACK_PERMS[n];
    for (let q = 0; q < perms.length; q++) {
      const perm = perms[q];
      let cost = 0;
      let nf = 0;
      for (let i = 0; i < nu; i++) {
        const j = n * i + perm[track[i]];
        cost += at[j];
        if (far) nf += far[j];
      }
      if (!pick || (far ? nf < pickFar || (nf === pickFar && cost < pickCost) : cost < pickCost)) {
        pick = perm;
        pickCost = cost;
        pickFar = nf;
      }
    }
    for (let i = 0; i < m; i++) segs[i].track = pick[segs[i].track];
    if (four && pickFar) addPenalty('tracks', P.tracks * (n - opt.maxTracks), `通道${ch.c} 需要 ${n} 条地面轨道，第 ${n} 条有 ${pickFar} 根分拣器够不着`, rowsBids(rows, ch.c), null, null, ch.c);
  }

  // ---------- D. 纵向位置 ----------
  // 每行工厂中心的 y 先记在共用数组的前 R 项，再给一份刚好长度的
  let y = 0;
  const cy = list(3);
  for (let c = 0; c <= R; c++) {
    channels[c].base = y;
    y += channels[c].h;
    if (c < R) {
      cy[c] = y + rowBelow[c];
      y += rowBelow[c] + rowAbove[c] + 1;
    }
  }
  const rowCy = cy.slice(0, R);
  let height = y;
  for (let i = 0; i < segments.length; i++) segments[i].y = channels[segments[i].ch].base + segments[i].track;
  // 夹带的纵向位置：带头是最下面那根分拣器接的那格，带尾（原地升起那格）是研究站本体最上面一行，再往上一格就是上方通道的第一条轨
  if (labGaps) {
    for (let i = 0; i < labGaps.length; i++) {
      const gp = labGaps[i];
      const cy = rowCy[gp.row];
      let lo = Infinity;
      for (let j = 0; j < gp.taps.length; j++) {
        const t = gp.taps[j];
        t.y = cy + t.dy;
        lo = Math.min(lo, t.y);
      }
      gp.y0 = lo;
      gp.y1 = cy + pos.get(gp.bid).g.bodyAbove;
    }
  }

  // 逐个写回 c，不用先拼一个对象
  c.channels = channels;
  c.height = height;
  c.rowCy = rowCy;
}
