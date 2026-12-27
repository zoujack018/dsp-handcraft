// 摆放和走线：上下位置、每段放哪都定了以后，把建筑和段占的格子标上，给喷涂机找地方，剩下的连接交给 router 走。
import { FOLD_ROUTE_ROUNDS as ROUNDS } from '../tuning.js';
import { colliderBox, inBox } from '../../rules/geometry.js';
import { STATION_PORTS } from '../../rules/station.js';
import { powerTooTight } from './boxes.js';
import { placeCoaters, placeFans, placePilers } from './coaters.js';
import { leftOf, rightOf } from './common.js';
import { powerGap } from './power.js';
import { dirOf, Router } from './router.js';

const MONITOR_STATION = 3.6; // 流速监测器离站中心至少这么远（碰撞体）

/**
 * plans：每条通道用哪种排法；V：上下位置。keep[i]：第 i 座配电站留不留；floatAt：漂着的配电站 → { c 哪条通道, y 第几行 }；
 * more：额外要先占住的配电站；levels：走线用几个高度；spots 见 coaters.js；probe 走线前先看供电补不补得齐，'only' 是看完就回 { gap }；like 上一回走的（同一份底子，挪过一点；没走通的 rough 是 true），能照走的线照走；doubt 上一回没路的是哪条线。
 * 成了返回 { ok: true, … 工地上的东西, nets, paths, gap 供电差哪些（powerGap） }；不成 { ok: false, why, at 出事的地方, dark 供电不管带子也补不齐, stuckGroup 哪组喷涂机放不下, deadGroups 没路的那条线连着哪几组（集装机是 `p${编号}`）}
 */
export function build(P, plans, V, { keep, floatAt, levels, spots, more, stop, probe, like, doubt }) {
  const site = newSite(P, plans, V, levels);
  const failed = placePower(site, keep, floatAt, more) ?? layRuns(site) ?? raiseArms(site) ?? (blockGaps(site), placeCoaters(site, spots)) ?? placePilers(site, spots) ?? placeFans(site, spots);
  if (failed) return failed;
  if (probe === 'only') return { gap: powerGap(P, site) };
  const nets = netsOf(site);
  if (nets.some((n) => !n.src.length || !n.dst.length)) return { ok: false, why: '口全被挡住', at: [] };
  const { router } = site;
  const dead = (i) => ({ ok: false, dead: i, why: '有线没路', at: [router.at(nets[i].src[0].node), router.at(nets[i].dst[0].node)], noRoute: true, deadGroups: nets[i].groups, groupAt: site.groupAt, pileAt: site.pileAt, fanAt: site.fanAt });
  const cut = router.cutOff(nets);
  if (cut >= 0) return dead(cut);
  const unlit = ({ miss }) => ({ ok: false, why: '供电盖不全', at: miss, dark: true });
  let gap = probe ? powerGap(P, site) : null;
  if (gap && !gap.full && !gap.want) return unlit(gap); // 走通了也没电，不用走
  const r = router.run(nets, { rounds: ROUNDS, stop, room: roomFor(site, nets), start: like && nets.map((n, i) => again(router, n, like.nets[i], like.paths[i], like.router)), rough: like?.rough, doubt });
  if (r.ok) {
    gap ??= powerGap(P, site);
    return gap.full || gap.want ? { ok: true, ...site, nets, paths: r.paths, gap } : unlit(gap);
  }
  if (r.dead != null) return { ...dead(r.dead), probed: probe };
  const walked = r.paths && { nets, paths: r.paths, router, rough: true }; // 只差几处：下一回接着走
  return { ok: false, why: `撞 ${r.clashes} 处`, at: r.at, probed: probe, groupAt: site.groupAt, pileAt: site.pileAt, fanAt: site.fanAt, walked };
}

/** 一条线两头一起挪了几格、中间没有新挡着的，就整条跟着挪。old、p 是上一回的线和走法（没有的要重走），was 上一回的 router */
function again(router, net, old, p, was) {
  if (!p) return null;
  const same = (list, before, s) => {
    if (s.slot == null && s.y == null) return list[before.indexOf(s)];
    const k = was.at(s.node)[2];
    return list.find((q) => q.slot === s.slot && q.y === s.y && router.at(q.node)[2] === k);
  };
  const from = same(net.src, old.src, p.from);
  const to = same(net.dst, old.dst, p.to);
  if (!from || !to) return null;
  const [ax, ay, ak] = was.at(p.from.node);
  const [bx, by, bk] = was.at(p.to.node);
  const [cx, cy, ck] = router.at(from.node);
  const [dx, dy, dk] = router.at(to.node);
  if (cx - ax !== dx - bx || cy - ay !== dy - by || ck !== ak || dk !== bk) return null;
  return router.retrace(p.cells.map(([x, y, z]) => [x + cx - ax, y + cy - ay, z]), from, to);
}

/** 流速监测器放在成品进站那条线上：要在供电范围里，离站身够远。没有这条线（P.watch 是第几条带）就不留 */
function roomFor({ P, nodes, stations }, nets) {
  const { power, ew } = P.env;
  if (P.watch == null || !power) return null;
  let net = -1;
  for (const [i, n] of nets.entries()) if (n.chain === P.watch) net = i;
  const fits = (x, y) =>
    nodes.some((n) => ((n.x - x) * ew) ** 2 + (n.y - y) ** 2 <= power.cover ** 2) && !stations.some((s) => Math.abs(s.x - x) * ew < MONITOR_STATION && Math.abs(s.y - y) < MONITOR_STATION);
  return { net, fits };
}

/** 工地：哪些格占着。工厂和站先标上 */
function newSite(P, plans, V, levels) {
  const { W } = P;
  const { H } = V;
  const A = W * H;
  const router = new Router(W, H, levels, P.stations.length * 12 + (P.edge ? 2 * H : 0) + P.fans.length * 4, P.meter);
  const { block } = router;
  const body = new Uint8Array(A); // 建筑占的格，哪个高度都不能走
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const site = {
    P, V, W, H, A, plans, router, body,
    stations: P.stations.map((s, k) => ({ x: s.x, y: V.stationY[k] })),
    nodes: [], // 供电设施
    segAt: new Map(), // 段 → { y, k, a, b, dir }
    gapAt: [], // 夹带 → { x, y0, y1, up }
    groupAt: [], // 喷涂机组 → { x, y, k, flip, coaters }
    coatAt: new Map(), // 喷涂机 → { x, y, k, back }
    pileAt: [], // 集装机 → { x, y, d 流向 }
    fanAt: [], // 四向分流器 → { x, y }
    arm: new Uint8Array(A), // 分拣器手臂经过的格：1 接地面带，2 接半层带
    half: new Uint8Array(A), // 段放在半层的格
    /** (x, y) 从高度 k 起往上 n 个半层都空着 */
    free(x, y, k, n = 1) {
      if (!inside(x, y)) return false;
      for (let q = k; q < Math.min(k + n, levels); q++) if (block[q * A + y * W + x]) return false;
      return true;
    },
    fill(x, y, k) {
      if (inside(x, y) && k < levels) block[k * A + y * W + x] = 1;
    },
    solid(x, y) {
      if (!inside(x, y)) return;
      body[y * W + x] = 1;
      for (let k = 0; k < levels; k++) block[k * A + y * W + x] = 1;
    },
  };
  for (const r of P.rows)
    for (const m of r.machines) {
      const cy = V.cy[r.r];
      for (let y = cy - m.g.bodyBelow; y <= cy + m.g.bodyAbove; y++) for (let x = leftOf(m); x <= rightOf(m); x++) site.solid(x, y);
      const box = colliderBox(m.g.factoryId, 0, m.cx, cy); // 碰撞体比本体大的，盖到的格也算
      for (let y = Math.floor(box.y - box.h / 2); y <= box.y + box.h / 2; y++) for (let x = Math.floor(box.x - box.w / 2); x <= box.x + box.w / 2; x++) if (inBox(box, x, y)) site.solid(x, y);
    }
  for (const s of site.stations) square(s.x, s.y, 3, site.solid);
  // 不接站的图：开口的那一边最外面一列只放口（口要比别的东西往外多出一格，emit/check.js 的 edgePorts）
  P.edge?.forEach((open, side) => {
    if (open) for (let y = 0; y < H; y++) site.solid(side ? W - 1 : 0, y);
  });
  return site;
}

function square(x, y, reach, put) {
  for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) put(x + a, y + b);
}

function placePower(site, keep, floatAt, more) {
  const { P, V, W, H, nodes, body } = site;
  if (!P.env.power) return null;
  const { r: R, apart, stationX, stationY } = P.env.power;
  const put = (x, y) => {
    nodes.push({ x, y });
    square(x, y, R, site.solid);
  };
  for (const [i, n] of P.nodes.entries()) {
    if (!keep[i]) continue;
    if (n.x < R || n.x + R >= W) return { ok: false, why: '供电出外框', at: [] };
    let y = n.row == null ? V.base[floatAt.get(i).c] + floatAt.get(i).y : V.cy[n.row] + n.dy;
    if (powerTooTight(P, V, n.x, y)) {
      // 夹在行里的往上或往下错 1 格试试，不能伸出这行工厂
      const r = P.rows[n.row];
      const cy = V.cy[n.row];
      const d = r && [1, -1].find((d) => y + d - R >= cy - r.below && y + d + R <= cy + r.above && !powerTooTight(P, V, n.x, y + d));
      if (!d) return { ok: false, why: '供电贴着工厂', at: [[n.x, y - 2, 0], [n.x, y + 2, 0]] };
      y += d;
    }
    put(n.x, y);
  }
  for (const n of more) {
    let clear = n.x >= R && n.y >= R && n.x + R < W && n.y + R < H;
    square(n.x, n.y, R, (x, y) => (clear &&= !body[y * W + x]));
    if (clear) put(n.x, n.y);
  }
  for (const [i, a] of nodes.entries())
    for (const b of nodes.slice(0, i)) if (!apart(a.x - b.x, a.y - b.y)) return { ok: false, why: '两座供电挨着', at: [[a.x, (a.y + b.y) / 2, 0]] };
  for (const n of nodes) for (const s of site.stations) if (Math.abs(n.x - s.x) <= stationX && Math.abs(n.y - s.y) <= stationY) return { ok: false, why: '供电贴着站', at: [] };
  return null;
}

/** 取放段照通道的排法铺上 */
function layRuns({ P, V, W, plans, router, segAt, half }) {
  for (const s of P.segs) {
    const plan = plans[s.channel];
    const [row, k] = plan.at.get(s.id);
    const [a, b] = plan.ext.get(s.id);
    const y = V.base[s.channel] + row;
    segAt.set(s.id, { y, k, a, b, dir: s.dir });
    for (let x = a; x <= b; x++) {
      const n = router.node(x, y, k);
      if (x < 0 || x >= W || router.block[n]) return { ok: false, why: '段压在建筑上', at: [[x, y, k / 2]] };
      router.block[n] = 1;
      if (k === 1) half[y * W + x] = 1;
    }
  }
  return null;
}

/** 分拣器从工厂边伸到带子：路过的格不许有半层带（从头顶过的要第 1 层以上） */
function raiseArms({ P, V, W, plans, router, segAt, arm, half }) {
  for (const s of P.segs) {
    const { y, k } = segAt.get(s.id);
    const mark = k ? 2 : 1;
    for (const t of s.sorters) {
      const col = plans[s.channel].cols.get(t.raw);
      arm[y * W + col] = mark;
      const [from, to] = t.side === 'top' ? [Math.floor(V.cy[s.channel - 1] + t.g.edgeAbove) + 1, y - 1] : [y + 1, Math.ceil(V.cy[s.channel] - t.g.edgeBelow) - 1];
      for (let v = from; v <= to; v++) {
        arm[v * W + col] = mark;
        if (half[v * W + col]) return { ok: false, why: '手臂碰半层带', at: [[col, v, 0.5]] };
        router.block[router.node(col, v, 1)] = 1;
      }
    }
  }
  return null;
}

/** 夹带那几格跟着行走，头顶也不许过带 */
function blockGaps(site) {
  const { P, V, gapAt, fill, router } = site;
  for (const g of P.gaps) {
    const dy = V.cy[g.row] - P.rows[g.row].cy;
    const q = { x: g.x, y0: g.y0 + dy, y1: g.y1 + dy, up: g.up };
    for (let y = q.y0; y <= q.y1; y++) for (let k = 0; k < router.Z; k++) fill(q.x, y, k);
    gapAt.push(q);
  }
}

/** 增产剂带从一组喷涂机背后穿过的那几格，按走的先后；d 往哪走、k 在哪个高度 */
function feedRun({ P, groupAt }, group) {
  const g = groupAt[group];
  const [bx, by] = P.groups[group].members[0].back;
  const sign = g.flip ? -1 : 1;
  const cells = g.coaters.map((c) => [c.x + bx, c.y + by, (g.k + 2) / 2]);
  if (g.flip) cells.reverse();
  return { cells, k: g.k + 2, d: dirOf(sign * P.groups[group].dir[0], sign * P.groups[group].dir[1]) };
}

/** 每条带上挨着的两样东西之间要走一条线：{ chain 第几条带, leg 第几截, src, dst 两头可以在哪, length 估多长, groups 连着哪几组喷涂机 } */
function netsOf(site) {
  const { P, router } = site;
  const nets = [];
  const groupsOf = (parts) => parts.map((p) => (p.pile != null ? `p${p.pile}` : p.fan != null ? `f${p.fan}` : (p.group ?? (p.coat == null ? null : P.coaters[p.coat].group)))).filter((g) => g != null);
  P.chains.forEach(({ parts }, chain) => {
    for (let leg = 0; leg + 1 < parts.length; leg++) {
      const src = leaving(site, parts[leg]);
      const dst = entering(site, parts[leg + 1]);
      const [ax, ay] = router.at(src[0]?.node ?? 0);
      const [bx, by] = router.at(dst[0]?.node ?? 0);
      nets.push({ chain, leg, src, dst, length: Math.abs(ax - bx) + Math.abs(ay - by), groups: groupsOf([parts[leg], parts[leg + 1]]) });
    }
  });
  return nets;
}

const UP = 2;
const DOWN = 3;
/** 从这样东西出来，线能从哪开始 */
function leaving(site, p) {
  const { router, gapAt, coatAt, segAt, pileAt } = site;
  if (p.st != null) return stationPorts(site, p);
  if (p.port) return edgePorts(site, p);
  if (p.fan != null) return fanPorts(site, p);
  if (p.pile != null) {
    const { x, y, d: [dx, dy] } = pileAt[p.pile];
    return [{ node: router.node(x + dx, y + dy, 0), leave: dirOf(dx, dy), flat: true }];
  }
  if (p.gap != null) {
    // 夹带到头以后可以原地升半层到一层半（实测，第 97 条的补测），越高越贵
    const g = gapAt[p.gap];
    return [0, 1, 2, 3].map((k) => ({ node: router.node(g.x, g.up > 0 ? g.y1 : g.y0, k), leave: g.up > 0 ? UP : DOWN, cost: k ? 2 + k : 0 }));
  }
  if (p.coat != null) {
    const { x, y, k, back: [bx, by] } = coatAt.get(p.coat);
    return [{ node: router.node(x - bx, y - by, k), leave: dirOf(-bx, -by), flat: true }];
  }
  if (p.feeds) {
    const { cells, k, d } = feedRun(site, p.group);
    const [x, y] = cells.at(-1);
    return [{ node: router.node(x, y, k), leave: d, flat: true }];
  }
  const s = segAt.get(p.seg);
  return [{ node: router.node(s.dir > 0 ? s.b : s.a, s.y, s.k), leave: s.dir > 0 ? 0 : 1 }];
}

/** 进这样东西，线要到哪 */
function entering(site, p) {
  const { router, gapAt, coatAt, segAt, pileAt } = site;
  if (p.st != null) return stationPorts(site, p);
  if (p.port) return edgePorts(site, p);
  if (p.fan != null) return fanPorts(site, p);
  if (p.pile != null) {
    const { x, y, d: [dx, dy] } = pileAt[p.pile];
    return [{ node: router.node(x - dx, y - dy, 0), enter: dirOf(dx, dy), flat: true }];
  }
  if (p.gap != null) {
    const g = gapAt[p.gap];
    return [{ node: router.node(g.x, g.up > 0 ? g.y0 : g.y1, 0), enter: g.up > 0 ? UP : DOWN }];
  }
  if (p.coat != null) {
    const { x, y, k, back: [bx, by] } = coatAt.get(p.coat);
    return [{ node: router.node(x + bx, y + by, k), enter: dirOf(-bx, -by), flat: true }];
  }
  if (p.feeds) {
    const { cells, k, d } = feedRun(site, p.group);
    const [x, y] = cells[0];
    return [{ node: router.node(x, y, k), enter: d, flat: true }];
  }
  const s = segAt.get(p.seg);
  return [{ node: router.node(s.dir > 0 ? s.a : s.b, s.y, s.k), notEnter: s.dir > 0 ? 1 : 0 }];
}

/** 站的哪个口都行，地面、半层两个高度都行；口外两格要在图里 */
function stationPorts({ P, stations, router, W, H }, p) {
  const s = stations[p.st];
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const out = [];
  for (const q of STATION_PORTS) {
    if (q.ny && !P.usesNorthSouth) continue;
    const x = s.x + q.dx + q.nx;
    const y = s.y + q.dy + q.ny;
    if (!inside(x, y) || !inside(x + q.nx, y + q.ny)) continue;
    const d = dirOf(q.nx, q.ny);
    const way = p.dir === 'out' ? { leave: d } : { enter: d ^ 1 };
    for (let k = 0; k < 2; k++) out.push({ node: router.node(x, y, k), ...way, port: router.firstPort + p.st * 12 + q.slot, slot: q.slot, wall: [s.x + q.dx, s.y + q.dy, k / 2] });
  }
  return out;
}

const FAN_SLOT = [1, 3, 0, 2]; // 分流器朝向 0 时，东、西、北、南四面的口号（game-rules 第 48 条）
/** 四向分流器哪一面都行，一面一条带 */
function fanPorts({ P, fanAt, stations, router, W, H }, p) {
  const { x, y } = fanAt[p.fan];
  const first = router.firstPort + stations.length * 12 + (P.edge ? 2 * H : 0) + p.fan * 4;
  const out = [];
  for (const [d, [dx, dy]] of [[1, 0], [-1, 0], [0, 1], [0, -1]].entries()) {
    if (x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H) continue;
    out.push({ node: router.node(x + dx, y + dy, 0), ...(p.dir === 'out' ? { leave: d } : { enter: d ^ 1 }), flat: true, port: first + d, slot: FAN_SLOT[d], wall: [x, y, 0] });
  }
  return out;
}

/** 不接站的图的口：开口的两边最外一列，一格一条带，哪一行都行；几个口要在一处的（parse.js 的 holdPorts）整组一起换算，只许离自己那行 reach 行。原来那行附近的排前面（估线长用第一个） */
function edgePorts({ P, V, stations, router, W, H }, p) {
  const { y: from, off, lo, hi, reach } = p.hold ?? { y: p.y, off: 0, lo: 0, hi: 0, reach: H };
  const y0 = off + Math.max(-lo, Math.min(H - 1 - hi, Math.round(V.map(from))));
  const out = [];
  for (const side of [p.side]) {
    const inward = side ? 1 : 0;
    const way = p.port === 'in' ? { leave: inward } : { enter: inward ^ 1 };
    for (let y = 0; y < H; y++) if (Math.abs(y - y0) <= reach) out.push({ node: router.node(side ? W - 1 : 0, y, 0), ...way, flat: true, y, side, port: router.firstPort + stations.length * 12 + side * H + y });
  }
  return out.sort((a, b) => (a.side !== p.side) - (b.side !== p.side) || Math.abs(a.y - y0) - Math.abs(b.y - y0));
}

/**
 * 走完线，把每条带从头到尾的格子串起来。返回 { cells: 每条带 [[x, y, 高度]…], slots: 带 → { out 从站的几号口出来, in 从几号口进 } }
 */
export function chainCells(site) {
  const { P, nets, paths } = site;
  const pathOf = new Map(nets.map((n, i) => [`${n.chain}:${n.leg}`, paths[i]]));
  const slots = [];
  const cells = P.chains.map(({ parts }, chain) => {
    const out = [];
    const put = (c) => {
      const e = out.at(-1);
      if (!(e && e[0] === c[0] && e[1] === c[1] && Math.abs(e[2] - c[2]) < 1e-9)) out.push(c);
    };
    slots[chain] = {};
    parts.forEach((p, i) => {
      if (i) {
        const path = pathOf.get(`${chain}:${i - 1}`);
        path.cells.forEach(put);
        if (p.st != null || p.fan != null) {
          put(path.to.wall);
          slots[chain].in = path.to.slot;
        }
      } else if (p.st != null || p.fan != null) {
        const { from } = pathOf.get(`${chain}:0`);
        put(from.wall);
        slots[chain].out = from.slot;
      }
      innerCells(site, p).forEach(put);
    });
    return out;
  });
  return { cells, slots };
}

/** 段、夹带、喷涂机脚下、增产剂穿过的那几格，按走的先后 */
function innerCells(site, p) {
  const range = (a, b, cell) => Array.from({ length: b - a + 1 }, (_, i) => cell(a + i));
  if (p.seg != null) {
    const s = site.segAt.get(p.seg);
    const c = range(s.a, s.b, (x) => [x, s.y, s.k / 2]);
    return s.dir > 0 ? c : c.reverse();
  }
  if (p.gap != null) {
    const g = site.gapAt[p.gap];
    const c = range(g.y0, g.y1, (y) => [g.x, y, 0]);
    return g.up > 0 ? c : c.reverse();
  }
  if (p.coat != null) {
    const { x, y, k, back: [bx, by] } = site.coatAt.get(p.coat);
    return [1, 0, -1].map((j) => [x + j * bx, y + j * by, k / 2]);
  }
  if (p.pile != null) {
    const { x, y, d: [dx, dy] } = site.pileAt[p.pile];
    return [-1, 0, 1].map((j) => [x + j * dx, y + j * dy, 0]);
  }
  return p.feeds ? feedRun(site, p.group).cells : [];
}
