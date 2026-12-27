// 工厂横着挪：整行挪、从某一台起往右挪。上下两行对着伸的分拣器在一条矮通道里错不开时，靠它让开
import { FOLD_SLIDE_STARTS as STARTS, FOLD_SLIDE_LANES, FOLD_SLIDE_STEPS, FOLD_SLIDE_LIMIT } from '../tuning.js';
import { leftOf, rightOf, machineStationX } from './common.js';
import { slideFast } from './fast.js';
import { channelPlans, laneSearch, leftFirst, seat, seatPrep } from './channels.js';

export const noShift = (P) => P.rows.map((r) => r.machines.map(() => 0));

/** 一段上的分拣器跟着各自的工厂挪。by：工厂编号 → 几格 */
function moveSeg(s, by) {
  let a = Infinity;
  let b = -Infinity;
  const sorters = s.sorters.map((t) => {
    const d = by.get(t.machine);
    const col = d ? t.col + d : t.col;
    if (col < a) a = col;
    if (col > b) b = col;
    return d ? { ...t, cx: t.cx + d, col } : t;
  });
  return { ...s, sorters, a, b };
}

/** 挪过以后的一份模型：sh[r][i] 是第 r 行第 i 台往右几格，all 是整片几格，stationDx 是每座站几格 */
export function shifted(P, sh, all = 0, stationDx = null, W = P.W) {
  const by = new Map(); // 工厂编号 → 挪了几格
  const rows = P.rows.map((r) => ({
    ...r,
    machines: r.machines.map((m, i) => {
      const d = sh[r.r][i] + all;
      by.set(m.id, d);
      return { ...m, cx: m.cx + d };
    }),
  }));
  const segs = P.segs.map((s) => moveSeg(s, by));
  const nodes = P.nodes.map((n) => {
    if (n.row == null) return { ...n, x: n.x + all };
    let d = sh[n.row][0]; // 夹在行里的配电站跟着它左边那台走
    P.rows[n.row].machines.forEach((m, i) => {
      if (m.cx < n.x) d = sh[n.row][i];
    });
    return { ...n, x: n.x + d + all };
  });
  const gaps = P.gaps.map((g) => ({ ...g, x: g.x + sh[g.row][0] + all }));
  const stations = P.stations.map((s, k) => ({ x: s.x + (stationDx?.[k] ?? 0), y: s.y }));
  const groups = P.groups.map((g) => ({ ...g, x: g.x + (g.station == null ? all : (stationDx?.[g.station] ?? 0)) }));
  const pilers = P.pilers.map((p) => ({ ...p, x: p.x + all }));
  const fans = P.fans.map((f) => ({ ...f, x: f.x + all }));
  return { ...P, rows, segs, nodes, gaps, W, stations, groups, pilers, fans };
}

/** 第 r 行里和站横着挨得太近、得上下错开的工厂和配电站 */
function besideStation(P, r) {
  const out = new Set();
  P.stations.forEach((s, k) => {
    if (Math.abs(s.y - P.rows[r].cy) > 14) return;
    for (const m of P.rows[r].machines) if (Math.abs(m.cx - s.x) < machineStationX(m)) out.add(`${k}:m${m.id}`);
    P.nodes.forEach((n, i) => {
      if (n.row === r && Math.abs(n.x - s.x) <= P.env.power.stationX) out.add(`${k}:n${i}`);
    });
  });
  return out;
}

/** 一条通道从严到松几种排法：同一行同一层的两段隔 2 格、分拣器不加长；隔 1 格；隔 2 格但分拣器可以加长 1 格，先只加长还够快的（arms.js），再不行都可以（够不够让试跑说） */
export const RELAX = [{ gap: 2, longer: 0 }, { gap: 1, longer: 0 }, { gap: 2, longer: 1 }, { gap: 2, longer: 1, slow: true }];

/**
 * 每条通道最矮排几行；排不下就把通道上面那行往右挪，最多比现在最靠右的那行多伸 spare 格（负数是不许挪）。
 * blocked(c, h)：这条通道 h 行高时漂着的配电站占着哪里。返回 { sh, hmin }，有一条通道怎么都排不下就 null
 */
export function align(P, spare, blocked = () => []) {
  const sh = noShift(P);
  const ends = P.rows.map((r) => rightOf(r.machines.at(-1)));
  const left = Math.min(...P.rows.map((r) => leftOf(r.machines[0])));
  const limit = Math.max(...ends) + spare;
  const moved = new Map(); // 工厂编号 → 往右挪了几格，没挪的不记
  const hmin = [];
  for (let c = 0; c <= P.rows.length; c++) {
    if (P.meter.late) return null;
    const inner = c > 0 && c < P.rows.length;
    const got = fitChannel(P, c, moved, { inner, canShift: inner && spare >= 0, left, limit, blocked });
    if (!got) return null;
    if (got.row) {
      sh[c] = got.row;
      P.rows[c].machines.forEach((m, i) => moved.set(m.id, got.row[i]));
    }
    hmin.push(got.h);
  }
  return { sh, hmin };
}

function fitChannel(P, c, moved, { inner, canShift, left, limit, blocked }) {
  const segs = P.segs.filter((s) => s.channel === c).map((s) => moveSeg(s, moved)).sort(leftFirst);
  // 几份底子里同一条通道常常一模一样，只是右边放宽的格数不同：排过的、挪过的都记着
  const cols = `${c}:${segs.map((s) => s.sorters.map((t) => t.col).join()).join(';')}`;
  const memo = (P.meter.fits ??= new Map());
  if (!memo.has(cols)) memo.set(cols, new Map());
  const known = memo.get(cols);
  let slide = null;
  for (const { gap, longer, slow } of RELAX) {
    const most = gap > 1 ? 6 : Math.max(7, P.heights0[c]);
    for (let h = inner ? 1 : 0; h <= most; h++) {
      const how = { blocks: blocked(c, h), gap, longer, slow };
      const key = `${h},${gap},${longer},${slow},${how.blocks.map((b) => [b.x0, b.x1, b.y0, b.y1])}`;
      const fits = known.get(key) ?? channelPlans(P, c, h, { ...how, most: 1, tries: 200, segs }).length > 0;
      if (P.meter.late) return null; // 到点了，刚才那次没查完，不能记
      known.set(key, fits);
      if (fits) return { h };
      if (!canShift) continue;
      slide ??= slider(P, c, segs, left, limit, known);
      const row = slide(h, how, key);
      if (row) return { h, row };
    }
  }
  return null;
}

/** 挪通道 c 上面那行。memo：这条通道挪过的结果。返回 (h, how, how 写成的字) => 这一行每台往右挪几格（结尾最靠左的那种），不行是 null */
function slider(P, c, segs, left, limit, memo) {
  const { machines, cy } = P.rows[c];
  const S = seatPrep(P, segs);
  const index = new Map(machines.map((m, i) => [m.id, i]));
  const mine = S.machine.map((id) => index.get(id) ?? -1); // 每根分拣器是这行第几台的
  const dx = new Float64Array(S.n);
  const still = segs.map((s) => s.sorters.every((t) => !index.has(t.machine))); // 这段不跟着这行挪
  const rigid = P.gaps.some((g) => g.row === c); // 有夹带的行只能整行挪
  const before = besideStation(P, c);
  // 每台不许靠近的站（原来就挨着的不算）
  const near = machines.flatMap((m, i) => P.stations.flatMap((s, k) => (Math.abs(s.y - cy) > 14 || before.has(`${k}:m${m.id}`) ? [] : [{ i, at: m.cx - s.x, d: machineStationX(m) }])));
  // 夹在行里的配电站跟着它左边那台走，一样不许靠近
  P.nodes.forEach((n, j) => {
    if (n.row !== c) return;
    const i = Math.max(0, machines.findLastIndex((m) => m.cx < n.x));
    P.stations.forEach((s, k) => {
      if (Math.abs(s.y - cy) <= 14 && !before.has(`${k}:n${j}`)) near.push({ i, at: n.x - s.x, d: P.env.power.stationX + 1e-9 });
    });
  });
  const hitsStation = (row) => near.some(({ i, at, d }) => Math.abs(at + row[i]) < d);
  const row = { left: leftOf(machines[0]), right: rightOf(machines.at(-1)), min: left, max: limit, rigid, cx: machines.map((m) => m.cx), mine, near };
  const same = JSON.stringify([left, machines.map((m) => m.cx), near]);
  return (h, { blocks, gap, longer, slow }, how) => {
    const key = same + how;
    const old = memo.get(key);
    if (old && (old.row || !old.cut || limit <= old.limit)) return old.row && old.end <= limit ? old.row : null;
    const fast = slideFast(P, c, h, segs, S, row, { blocks, gap, longer, slow });
    if (fast) {
      if (!P.meter.late) memo.set(key, { limit, ...fast });
      return fast.row ?? null;
    }
    let cut = false; // 有没有挪到右边不让再挪的
    const { next } = laneSearch(P, c, h, segs, { blocks, gap, longer, slow });
    let lanes = [];
    for (let m; lanes.length < FOLD_SLIDE_LANES && (m = next()); ) lanes.push(m);
    let best = null;
    for (const start of STARTS) {
      if (P.meter.late) break;
      if (leftOf(machines[0]) + start < left) continue;
      for (const { at } of lanes) {
        const row = machines.map(() => start);
        for (let step = 0; step < FOLD_SLIDE_STEPS; step++) {
          const end = rightOf(machines.at(-1)) + row.at(-1);
          cut ||= end > limit;
          if (end > limit || (best && end >= best.end) || hitsStation(row)) break;
          for (let i = 0; i < S.n; i++) dx[i] = mine[i] < 0 ? 0 : row[mine[i]];
          const r = seat(S, h, at, blocks, gap, { shift: dx, limit: FOLD_SLIDE_LIMIT });
          if (r.ok) {
            best = { end, row: row.slice() };
            break;
          }
          if (r.core?.every((j) => still[j])) {
            // 光是不动的那几段就排不下，怎么挪都没用
            lanes = lanes.filter((l) => r.core.some((j) => l.at[j][0] !== at[j][0] || l.at[j][1] !== at[j][1]));
            break;
          }
          if (rigid || r.stuckCol == null) break;
          // 从卡住的那根分拣器所在的那台起，右边的都再让 1 格
          const from = machines.findIndex((m, i) => m.cx + row[i] + 1 >= r.stuckCol);
          if (from < 0) break;
          for (let j = from; j < row.length; j++) row[j]++;
        }
      }
    }
    if (!P.meter.late) memo.set(key, { limit, cut, ...best });
    return best?.row ?? null;
  };
}
