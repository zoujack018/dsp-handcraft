// 卫星配电站在行里的空位
//
// 为什么：配电站 3×3，要九格全空、头顶没有高架带。行里同一块的工厂挨着排（制造台之间只有 1 格缝，熔炉、化工厂、研究站、
// 对撞机没有缝），块与块之间的空列（pad）最多 3 列、还常被竖着走的高架带占掉，行中间几乎放不下。搜索算供电时，附近没空地的工厂
// 只能靠外沿加一条地，够不着就按不可行罚，退火最省事的出路是整行空着放配电站：多一行工厂、多一条通道，之后退火走不回来。
// 电力感应塔塞得进制造台之间的缝和通道里的空格，没有这个问题。
//
// 做法（route.js 调）：第一遍照原样排，估供电时有够不着的工厂/分拣器（power.js 的 powerBands 给的 lonely），才按第一遍真实的位置
// 给它们在行里挖空位，再排第二遍，两遍取代价低的。第一遍都够得着时不挖（规划器走带子之前看不见通道里的空格，挖了反而多挪工厂）。
// 挖法：从左往右扫还没覆盖的，在够得着它的各行里找最靠右的一个位置——行尾空地，或者两台工厂之间的缝，缝不够宽就把缝右边的工厂
// 往右挪，挪到够 3 格加上两边工厂要多隔的格数（gamedata.js 的 substationPad）；只用比最宽那行短的行，不把图撑宽（撑宽常常比另起一行还贵）。
// 挑覆盖得多、挪得少、离它近的。留好的空位这一行算「有工厂」，竖着走的高架带不从这里穿（layout/positions.js）；挖出来的那些供电时必放（power.js）。
//
// 退火里每排一遍就可能调一次，够不着的目标常有成百上千，所以不每挖一个就把全部目标重扫一遍：目标按坐标分桶，下一个要管的
// 从左往右按列找，算新覆盖几个只看空位周围几个桶；每个目标记着被几座空位盖住，挪工厂时只重算和挪动的目标、空位有关的那些对。
import { substationPad, powerApart } from '../../gamedata.js';
import { powerScale } from '../power.js';
import { powerReach } from '../../rules/power.js';
import { STATION_COLS } from './shared.js';

/** 第二遍行的位置会有一点出入（通道宽窄跟着变），覆盖按半径少 1 格算 */
const MARGIN = 1;
/** 目标按 GRID × GRID 格分桶；坐标不是有限数或绝对值超过 GRID_MAX 的不进桶，每次都看 */
const GRID = 8;
const GRID_MAX = 1e6;

/**
 * 按第一遍的布局 L 给够不着的挖空位。
 * @returns {{row: number, k: number, shift: number, x: number}[]} 按挖的先后：第 row 行第 k 台（行里按块的先后、块里按台数）起往右挪 shift 列，
 *   配电站中心最后落在第 x 列（占 x−1..x+1，纵向在这一行的中心）。positions.js 照这个先后挪
 */
export function powerHoles(L, opt) {
  const lonely = L.powerPlan?.lonely ?? [];
  const R = L.rows.length;
  if (!lonely.length || !R) return [];
  const { cover } = powerReach('substation', opt.powerOptions);
  const [kx, ky] = powerScale('substation', L, { ...opt.powerOptions, maxWidth: opt.maxWidth, maxHeight: opt.maxHeight }); // 覆盖按椭圆（power.js）
  const r2 = (cover - MARGIN) ** 2;
  const rmax = Math.sqrt(r2) + 1; // 按桶找目标的外框比半径多 1 格，浮点误差漏不掉
  const x0 = opt.station ? STATION_COLS : opt.leftMargin; // 生产区第一列
  const cy = L.rowCy;
  // 每行的工厂按 x 从左到右（中心是本地的一份，挪动只改这里）。左右各要多隔几格按配电站对这种工厂的留格
  const F = L.rows.map((row) =>
    row.flatMap((bid) => {
      const p = L.pos.get(bid);
      const { pad } = substationPad(p.g);
      return p.centers.map((x) => ({ x, hw: (p.g.bodyWidth - 1) / 2, padL: pad.left, padR: pad.right }));
    }),
  );
  const ends = L.rows.map((row) => (row.length ? Math.max(...row.map((bid) => L.pos.get(bid).x1)) + 1 : x0)); // 每行右边第一列空列
  const limit = Math.min(Math.max(...ends), opt.maxWidth ? opt.maxWidth - 1 : Infinity);
  // 缝 k（第 k − 1 台和第 k 台之间；0 是行头，n 是行尾）：左边最后一格被占的列、右边第一格被占的列。
  // lo 按行算好存着（用到才算，挪过工厂的行作废重算），顺带记这一行的 lo(h, 0..n−1) 是不是不减：不减时（几乎总是）找缝可以二分
  const loRow = L.rows.map(() => null);
  const mono = new Uint8Array(R);
  const los = (h) => {
    if (loRow[h]) return loRow[h];
    const f = F[h];
    const a = (loRow[h] = new Float64Array(f.length + 1));
    a[0] = x0 - 1;
    let up = 1;
    for (let k = 1; k <= f.length; k++) {
      a[k] = f[k - 1].x + f[k - 1].hw + f[k - 1].padR;
      if (k < f.length && !(a[k - 1] <= a[k])) up = 0;
    }
    mono[h] = up;
    return a;
  };
  const lo = (h, k) => los(h)[k];
  const hi = (h, k) => (k === F[h].length ? Infinity : F[h][k].x - F[h][k].hw - F[h][k].padL);
  /** 缝 0..n−1 里最后一个 lo + 2 > X 不成立的（没有就是 −1），和从 n − 1 往回一个个找的结果一样 */
  const lastGap = (h, X) => {
    const a = los(h);
    if (!mono[h]) {
      let j = F[h].length - 1;
      while (j >= 0 && a[j] + 2 > X) j--;
      return j;
    }
    let l = 0;
    let r = F[h].length;
    while (l < r) {
      const m = (l + r) >> 1;
      if (a[m] + 2 > X) r = m;
      else l = m + 1;
    }
    return l - 1;
  };

  // 要覆盖的：够不着的工厂、分拣器。tx 跟着挪工厂变；trow 记属于哪一行（挪工厂时跟着挪）；cnt 是盖住它的空位数，0 就是还没覆盖
  const N = lonely.length;
  const tx = new Float64Array(N);
  const ty = new Float64Array(N);
  const trow = new Array(N);
  const cnt = new Int32Array(N);
  const skip = new Uint8Array(N);
  const rowT = L.rows.map(() => []); // 每行自己的目标
  for (let i = 0; i < N; i++) {
    const t = lonely[i];
    tx[i] = t.x;
    ty[i] = t.y;
    const r = t.bid != null ? L.pos.get(t.bid)?.row ?? -1 : -1;
    trow[i] = r;
    if (Number.isInteger(r) && r >= 0 && r < R) rowT[r].push(i);
  }
  const covers = (sx, sy, i, dx) => (kx * (tx[i] + dx - sx)) ** 2 + (ky * (ty[i] - sy)) ** 2 <= r2;

  // 分桶：grid[by][bx] 是目标号的数组，slot 是目标在桶里的下标；不进桶的在 extra 里
  const inGrid = (i) => Math.abs(tx[i]) <= GRID_MAX && Math.abs(ty[i]) <= GRID_MAX;
  let X0 = Infinity;
  let Y0 = Infinity;
  for (let i = 0; i < N; i++)
    if (inGrid(i)) {
      X0 = Math.min(X0, tx[i]);
      Y0 = Math.min(Y0, ty[i]);
    }
  const grid = [];
  const extra = [];
  const by = new Int32Array(N).fill(-1);
  const bx = new Int32Array(N);
  const slot = new Int32Array(N);
  let cols = 0; // 桶的列数
  const put = (i) => {
    const row = (grid[by[i]] ??= []);
    const c = (bx[i] = Math.floor((tx[i] - X0) / GRID));
    const arr = (row[c] ??= []);
    slot[i] = arr.length;
    arr.push(i);
    if (c >= cols) cols = c + 1;
  };
  const take = (i) => {
    const arr = grid[by[i]][bx[i]];
    const last = arr.pop();
    if (last !== i) {
      arr[slot[i]] = last;
      slot[last] = slot[i];
    }
  };
  for (let i = 0; i < N; i++) {
    if (!inGrid(i)) extra.push(i);
    else {
      by[i] = Math.floor((ty[i] - Y0) / GRID);
      put(i);
    }
  }
  /** 目标 i 的 x 变大以后换桶 */
  const rebucket = (i) => {
    if (by[i] < 0) return;
    if (!(tx[i] <= GRID_MAX)) {
      take(i);
      by[i] = -1;
      extra.push(i);
    } else if (Math.floor((tx[i] - X0) / GRID) !== bx[i]) {
      take(i);
      put(i);
    }
  };
  const buf = new Int32Array(N);
  /** 可能被中心在 xa..xb、纵向 y 的空位盖住的目标写进 buf，返回个数（多给不漏） */
  const gather = (xa, xb, y) => {
    let m = 0;
    let b0 = Math.floor((y - rmax - Y0) / GRID);
    let b1 = Math.floor((y + rmax - Y0) / GRID);
    if (!(b0 >= 0)) b0 = 0;
    if (!(b1 < grid.length)) b1 = grid.length - 1;
    let c0 = Math.floor((xa - rmax - X0) / GRID);
    const c1 = Math.floor((xb + rmax - X0) / GRID);
    if (!(c0 >= 0)) c0 = 0;
    for (let b = b0; b <= b1; b++) {
      const row = grid[b];
      if (!row) continue;
      const e = c1 < row.length ? c1 : row.length - 1;
      for (let c = c0; c <= e; c++) {
        const arr = row[c];
        if (arr) for (let z = 0; z < arr.length; z++) buf[m++] = arr[z];
      }
    }
    for (let z = 0; z < extra.length; z++) buf[m++] = extra[z];
    return m;
  };

  // 下一个要管的：还没覆盖、没跳过的（open）里 x 最小的，同 x 取靠前的。桶号随 x 不减，所以它在最靠左、还有 open 目标的那一列桶里，
  // cp 以左的列都没有。走到一列时把这一列 open 的按 (x, 号) 排好，往后从前往后取、跳过关掉的；有目标重新露出来或挪进一列时
  // 那一列作废重排，cp 拉回那一列（refresh）。不进桶的另看，其中 x 是 NaN、y 不是有限数的不管：轮到它们时哪一行都找不出位置，只会记一个跳过
  let cp = 0;
  const col = []; // 每列排好的 open 目标，null 是要重排
  const colAt = []; // 取到第几个
  const open = (i) => cnt[i] === 0 && !skip[i];
  const next = () => {
    let t = -1;
    for (; cp < cols; cp++) {
      let list = col[cp];
      if (!list) {
        list = col[cp] = [];
        for (let b = 0; b < grid.length; b++) {
          const arr = grid[b]?.[cp];
          if (arr) for (const i of arr) if (open(i)) list.push(i);
        }
        list.sort((a, b) => tx[a] - tx[b] || a - b); // 桶里的 x 都是有限数，差为 0 就是相等
        colAt[cp] = 0;
      }
      let p = colAt[cp];
      while (p < list.length && !(open(list[p]) && by[list[p]] >= 0 && bx[list[p]] === cp)) p++;
      colAt[cp] = p;
      if (p < list.length) {
        t = list[p];
        break;
      }
    }
    for (const i of extra) if (open(i) && !Number.isNaN(tx[i]) && Number.isFinite(ty[i]) && (t < 0 || tx[i] < tx[t] || (tx[i] === tx[t] && i < t))) t = i;
    return t;
  };
  /** 目标 i 的状态或位置变过：open 的话它那一列要重排、cp 不能在它右边 */
  const refresh = (i) => {
    if (!open(i) || by[i] < 0) return;
    col[bx[i]] = null;
    if (bx[i] < cp) cp = bx[i];
  };

  const plan = [];
  const rowP = L.rows.map(() => []); // 每行已挖的空位
  const used = L.rows.map(() => new Set());
  // 两座配电站要南北隔 6 或东西隔 7（gamedata.js）。东西挨着都不嫌近的行不用看（东西离得越远只会越松）
  const close = L.rows.map(() => null); // 用到才算
  const near = (h, x) => {
    if (!plan.length) return false;
    if (!close[h]) {
      close[h] = [];
      for (let h2 = 0; h2 < R; h2++) if (!powerApart(2212, 2212, 0, cy[h2] - cy[h])) close[h].push(h2);
    }
    for (const h2 of close[h]) for (const s of rowP[h2]) if (!powerApart(2212, 2212, s.x - x, cy[h2] - cy[h])) return true;
    return false;
  };
  /** 目标 i 和已挖的各空位之间的覆盖关系按现在的位置计入（d = 1）或去掉（d = −1）。离 [sMin, sMax]（span 量的已挖空位的横向范围）超过 rmax 的哪座都盖不住它 */
  let sMin = Infinity;
  let sMax = -Infinity;
  const span = () => {
    sMin = Infinity;
    sMax = -Infinity;
    for (const s of plan) {
      if (s.x < sMin) sMin = s.x;
      if (s.x > sMax) sMax = s.x;
    }
  };
  const pairs = (i, d) => {
    if (tx[i] - sMax > rmax || sMin - tx[i] > rmax) return;
    for (let h2 = 0; h2 < R; h2++) if ((ky * (ty[i] - cy[h2])) ** 2 <= r2) for (const s of rowP[h2]) if (covers(s.x, cy[h2], i, 0)) cnt[i] += d;
  };
  const moving = new Uint8Array(N);
  for (;;) {
    const t = next();
    if (t < 0) break;
    const tX = tx[t];
    let best = null;
    for (let h = 0; h < R; h++) {
      const dy = cy[h] - ty[t];
      const ey = ky * dy;
      if (ey * ey > r2) continue;
      const reach = Math.sqrt(r2 - ey * ey) / kx;
      const n = F[h].length;
      let k = -1;
      let x = NaN;
      // 行尾空地：不用挪工厂，挑够得着它的最靠右一格
      const l = lo(h, n);
      for (let xe = Math.min(Math.floor(tX + reach), limit - 2); xe >= l + 2 && xe >= tX - reach; xe--)
        if (!near(h, xe)) {
          k = n;
          x = xe;
          break;
        }
      // 够不着就找行里的缝：找最靠右、够得着、没用过、和别的空位隔够的
      if (k < 0)
        for (let j = lastGap(h, tX + reach); j >= 0 && lo(h, j) + 2 >= tX - reach; j--)
          if (!used[h].has(j) && !near(h, lo(h, j) + 2)) {
            k = j;
            x = lo(h, j) + 2;
            break;
          }
      if (k < 0) continue;
      const shift = k === n ? 0 : Math.max(0, lo(h, k) + 4 - hi(h, k));
      const end = k === n ? Math.max(ends[h], x + 2) : ends[h] + shift;
      if (end > limit) continue;
      // 新覆盖几个（这一行缝右边的挪过以后再算）
      const at = lo(h, k);
      let gain = 0;
      for (let m = gather(shift > 0 ? x - shift : x, x, cy[h]), a = 0; a < m; a++) {
        const i = buf[a];
        if (cnt[i] === 0 && covers(x, cy[h], i, trow[i] === h && tx[i] > at ? shift : 0)) gain++;
      }
      if (!gain) continue;
      if (!best || gain > best.gain || (gain === best.gain && (shift < best.shift || (shift === best.shift && Math.abs(dy) < Math.abs(best.dy))))) best = { h, k, x, shift, end, gain, dy };
    }
    if (!best) {
      skip[t] = 1; // 够得着它的行都没有余量：留给搜索（外沿加地、腾出行尾）
      continue;
    }
    const { h, k, shift } = best;
    const touched = []; // 挪过的、盖住的空位数变少的目标，最后 refresh
    if (shift > 0) {
      // 缝右边的工厂往右挪，连同这一行要覆盖的、已经留好的空位。挪动的目标和各空位的覆盖关系先按旧位置去掉、挪完按新位置加回来；
      // 挪动的空位和没挪的目标之间的，逐对按新旧位置改
      const at = lo(h, k);
      const mq = rowT[h].filter((i) => tx[i] > at);
      const ms = rowP[h].filter((s) => s.x > at);
      span();
      for (const i of mq) {
        moving[i] = 1;
        pairs(i, -1);
      }
      for (const s of ms) {
        const x1 = s.x + shift;
        for (let m = gather(s.x, x1, cy[h]), a = 0; a < m; a++) {
          const i = buf[a];
          if (moving[i]) continue;
          const d = (covers(x1, cy[h], i, 0) ? 1 : 0) - (covers(s.x, cy[h], i, 0) ? 1 : 0);
          if (d) {
            cnt[i] += d;
            touched.push(i);
          }
        }
        s.x = x1;
      }
      for (let j = k; j < F[h].length; j++) F[h][j].x += shift;
      loRow[h] = null;
      for (const i of mq) {
        tx[i] += shift;
        rebucket(i);
      }
      span();
      for (const i of mq) {
        pairs(i, 1);
        moving[i] = 0;
        touched.push(i);
      }
    }
    const s = { row: h, k, shift, x: best.x };
    plan.push(s);
    rowP[h].push(s);
    used[h].add(k);
    ends[h] = best.end;
    for (let m = gather(s.x, s.x, cy[h]), a = 0; a < m; a++) if (covers(s.x, cy[h], buf[a], 0)) cnt[buf[a]]++;
    for (const i of touched) refresh(i);
  }
  return plan;
}
