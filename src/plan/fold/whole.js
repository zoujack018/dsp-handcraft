// 整件事交给 Rust（rust/crates/fold 的 task.rs）：读好的图和游戏的表摊成一串数交过去（pack），它攒底子、走线、压矮、收窄，一张张交回走通了的（unpack）；
// 写成蓝图、过检查、问调用方要不要还在这边。先走哪份、走成什么样、花多少活，和 index.js 的 gather、routeDrafts 逐字一样（换边除外：turns，JS 没有）；做不了就照旧。
import { GAME_BOXES, LAT_BANDS, SIDE_SLOT, STATION_GAP, STATION_GAP_PLS, slotPoint, stationEwRatio, widestEW } from '../../gamedata.js';
import { colliderBox } from '../../rules/geometry.js';
import { PILER_OVER } from '../../rules/piler.js';
import { STATION_PORTS } from '../../rules/station.js';
import { COATER, PILER, SPLITTER, halfWidth, machineStationX } from './common.js';
import { nextTask, openTask } from './fast.js';
import { feedsOf } from './feeds.js';
import { clearRows } from './side.js';

/**
 * P 是 parse 读好的。opts：{ seed, budget, rounds, ratio, cap, until, last, gather 做底子用到什么时候, pains, walk 走线最多用几成活, turns 试不试换边（flip.rs，只有 Rust 有）, trim 走通了要不要把带子打磨短（trial.rs 的 trim，只有 Rust 有）, still 占地照原图、只打磨（同上）, ground 带子只走地面（同上，配 still 用）, refusals 调用方退几张就算了, accept }，
 * finish(r, 上一张走通的) 写成蓝图、过检查，返回 { str, w, h, bp } 或 { fault }。返回 { least, all, why }（同 routeDrafts），这边做不了返回 null
 */
export function foldWhole(P, opts, finish) {
  const { meter } = P;
  const open = openTask(meter, pack(P, opts));
  if (!open) return null;
  const { accept, refusals } = opts;
  const all = [];
  let broken = null; // 走通了却没过检查的，头一个的毛病
  let turned = 0;
  let ok = false;
  for (;;) {
    const r = nextTask(meter, ok, (v, p) => unpack(P, v, p));
    if (r.why != null) return { least: open.least, all, why: broken ?? r.why };
    const made = finish(r, all.at(-1));
    if (r.turned) made.turned = true; // 这张换过边（JS 自己叠的没有这一项）
    if (r.saved) made.saved = r.saved; // 打磨让带子、分拣器少盖了几格地面（同上）
    if (r.again) made.again = r.again; // 换着走法再走的起点
    if (r.same) made.same = true; // 叠不小，占地照原图、只打磨了带子（同上）
    const refused = made.fault ? null : accept?.(made.str, made.w, made.h, made.bp, made);
    ok = !made.fault && !refused;
    if (ok) all.push(made);
    else broken ??= made.fault ?? refused;
    if (refused && ++turned >= refusals) return { least: open.least, all, why: broken };
  }
}

const widths = new Map(); // 纬度区 → 图高 0、1、2… 行时最宽的那格是标准格的几倍（power.js 的 powerScale），再高的照最后一个
function widest(zone) {
  const key = JSON.stringify(zone);
  if (!widths.has(key)) {
    const top = Math.max(...LAT_BANDS.map((b) => b.hi - b.lo + 1));
    widths.set(key, zone ? Array.from({ length: top + 2 }, (_, rows) => Math.max(1, widestEW(zone, rows))) : [1]);
  }
  return widths.get(key);
}

/** 摊成一串数，先后同 model.rs 的 read。一批东西先写有几个；没有的编号是 -1 */
function pack(P, { seed, budget, rounds, ratio, cap, until, last, gather, pains, walk, turns, trim, still, ground, roll, bend }) {
  const { env, rows, segs, gaps, chains, coaters, groups, pilers, fans, edge } = P;
  const out = [seed, budget, rounds, ratio, cap, until, last, gather, pains.walk, pains.near, pains.tries, +pains.afresh, walk, +!!turns, +trim, +still, +ground, +!!roll, bend, ...(roll.from ? [roll.from.length, ...roll.from, roll.work, roll.seed] : [0, 0, 0])];
  const list = (l, one) => {
    out.push(l.length);
    for (const v of l) one(v);
  };
  const boxes = (id) => list(GAME_BOXES.get(id) ?? [], (b) => out.push(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1));
  const sides = (m) => out.push(m.left, m.right, m.below, m.above);
  const maybe = (v) => out.push(v ?? -1);

  out.push(P.W, P.H, +P.usesNorthSouth, +!!edge, ...(edge ?? []).map(Number), P.doors ? (P.doors.top ? 1 : 2) : 0);
  maybe(P.watch);
  out.push(env.ew, env.given, stationEwRatio(env.ew), STATION_GAP, STATION_GAP_PLS);
  list(widest(env.zone), (v) => out.push(v));
  const { power } = env;
  out.push(+!!power);
  if (power) {
    out.push(power.id, power.r, power.stationX, power.stationY, power.cover, power.link);
    boxes(power.id);
  }
  list(STATION_PORTS, (q) => out.push(q.slot, q.dx, q.dy, q.nx, q.ny));
  out.push(...PILER_OVER.map((z) => z * 2));
  for (const id of [COATER, PILER, SPLITTER]) boxes(id);

  // 工厂：几种（同种的共用一份几何），再一行行
  const kinds = new Map();
  for (const r of rows) for (const m of r.machines) if (!kinds.has(m.g)) kinds.set(m.g, { m, i: kinds.size });
  list([...kinds.values()], ({ m }) => {
    const { g } = m;
    out.push(halfWidth(m), g.bodyBelow, g.bodyAbove, g.edgeBelow, g.edgeAbove, g.pitch, -g.edgeBelow + (g.edgeShiftBelow ?? 0), g.edgeAbove, g.ew, machineStationX(m));
    const c = colliderBox(g.factoryId, 0, 0, 0);
    out.push(c.x, c.y, c.w, c.h);
    const { pad, margin } = g.powerPad;
    sides(pad);
    out.push(+!!margin);
    if (margin) sides(margin);
    boxes(g.factoryId);
    for (const side of ['bottom', 'top'])
      list(Object.keys(g.slots[side]).map(Number), (k) => {
        const at = slotPoint(g, side, k);
        out.push(k, g.slotPos?.[g.slots[side][k]]?.[0] ?? k * SIDE_SLOT, at.dx, at.dy);
      });
  });
  const machineAt = new Map(); // 工厂 → 照行、照从左到右数第几台
  list(rows, (r) => {
    out.push(r.cy, r.below, r.above, r.near ?? 0, Math.min(r.far ?? P.H, P.H)); // 只有一台的行离线多远都行，far 是无穷大，引擎只收整数
    list(r.machines, (m) => {
      machineAt.set(m.id, machineAt.size);
      out.push(m.cx, kinds.get(m.g).i);
    });
  });
  list(segs, (s) => {
    out.push(s.channel, s.y, s.dir);
    list(s.sorters, (t) => out.push(machineAt.get(t.machine), t.col - t.cx, +(t.side === 'top'), +(t.io === 'out'), t.length0, t.most));
  });
  list(gaps, (g) => {
    out.push(g.row, g.x, g.y0, g.y1, +(g.up > 0));
    list(g.taps, (t) => out.push(t.dx, t.dy));
  });
  list([...P.stations.entries()], ([k, s]) => out.push(s.x, s.y, +P.pls[k], P.portCount[k], ...((c) => [c.length, ...c])(P.doors ? clearRows(P.doors, P.stationB[k].index, P.W) : [])));
  list(P.nodes, (n) => out.push(n.x, n.y, n.row ?? -1, n.dy ?? 0));
  out.push(coaters.length);
  list(groups, (g) => {
    out.push(g.k, g.yaw / 90, g.x, ...g.dir, g.station ?? -1, +g.endsChain);
    list(g.members, (c) => out.push(c.id, c.x, c.y, ...c.back, ...c.around.map((q) => q?.st ?? -1)));
  });
  list(pilers, (p) => out.push(p.x, p.y, ...p.dir));
  list(fans, (f) => out.push(f.x, f.y));
  list(chains, ({ parts }) =>
    list(parts, (p) => {
      if (p.st != null) out.push(0, p.st, +(p.dir === 'out'));
      else if (p.port) out.push(1, p.side, p.hold?.y ?? p.y, +(p.port === 'in'), p.hold?.off ?? 0, p.hold?.lo ?? 0, p.hold?.hi ?? 0, p.hold?.reach ?? -1);
      else if (p.door) out.push(8, p.x, p.k, +p.top, +(p.door === 'in'));
      else if (p.fan != null) out.push(2, p.fan, +(p.dir === 'out'));
      else if (p.pile != null) out.push(3, p.pile);
      else if (p.gap != null) out.push(4, p.gap);
      else if (p.coat != null) out.push(5, p.coat);
      else if (p.feeds) out.push(6, p.group);
      else out.push(7, p.seg);
    }),
  );
  list(P.heights0, (h) => out.push(h));
  const { mix, load, most } = feedsOf(P);
  out.push(most, ...mix, ...load);
  return out;
}

/** 交回来的一张（trial.rs 的 Best::put）还成 write 要的样子：v 里从第 p 个数起 */
function unpack(P, v, p) {
  const xy = () => ({ x: v[p++], y: v[p++] });
  const W = v[p++];
  const H = v[p++];
  const rows = P.rows.map((r) => ({ ...r, machines: r.machines.map((m) => ({ ...m, cx: v[p++] })) }));
  const V = { cy: rows.map(() => v[p++]) };
  const stations = P.stations.map(xy);
  const segAt = new Map(P.segs.map((s) => [s.id, { y: v[p++], k: v[p++] }]));
  const cols = new Map(P.segs.flatMap((s) => s.sorters.map((t) => [t.raw, v[p++]])));
  const gapAt = P.gaps.map(() => ({ x: v[p++] }));
  const coatAt = new Map(P.coaters.map((c) => [c.id, { ...xy(), k: v[p++], back: [v[p++], v[p++]] }]));
  const pileAt = P.pilers.map(() => ({ ...xy(), d: [v[p++], v[p++]] }));
  const fanAt = P.fans.map(xy);
  const nodes = Array.from({ length: v[p++] }, xy);
  const slots = [];
  const cells = P.chains.map(() => {
    const [out, into] = [v[p++], v[p++]];
    slots.push({ ...(out >= 0 && { out }), ...(into >= 0 && { in: into }) });
    return Array.from({ length: v[p++] }, () => [v[p++], v[p++], v[p++] / 2]);
  });
  const plans = P.heights0.map(() => ({ cols })); // 分拣器各不相同，几条通道共用一份
  const turned = new Set(Array.from({ length: v[p++] }, () => v[p++]));
  const segs = turned.size ? P.segs.map((s, i) => (turned.has(i) ? turn(P, s) : s)) : P.segs;
  const saved = v[p++];
  const same = !!v[p++];
  const n = v[p++];
  const again = n ? Array.from(v.subarray(p, p + n)) : null;
  return { W, H, turned: turned.size > 0, saved, same, again, Q: { ...P, W, rows, segs }, site: { V, H, stations, segAt, plans, gapAt, coatAt, pileAt, fanAt }, chains: { cells, slots }, nodes };
}

/** 换了边的段：上面那侧的挪到那行工厂下面，下面那侧的挪到上面（同 model.rs 的 turn） */
function turn(P, s) {
  const up = s.sorters[0].side === 'bottom';
  const row = P.rows[up ? s.channel : s.channel - 1];
  return {
    ...s,
    channel: s.channel + (up ? 1 : -1),
    y: up ? row.cy + row.above + 1 : row.cy - row.below - 1,
    sorters: s.sorters.map((t) => ({ ...t, side: up ? 'top' : 'bottom' })),
  };
}
