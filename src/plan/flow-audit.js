// 独立复核实际取放顺序。流量取自生产图，位置取自落好的分拣器和传送带，不依赖排带时的 taps、rate 和罚分。
import { chainTiles } from '../model/layout.js';
import { TOL } from './layout/shared.js';

const positive = (x) => Number.isFinite(x) && x > 0;
const key = (x, y) => x + ',' + y;

/**
 * cap 是一条带每分钟允许的物品数，caps 可按物品号单独指定。默认只查有内部消费者的产物，itemIds 可以点名检查成品或只检查正在重排的物品。
 * ok 仅在所选物品全部核清、每段名义流量在 [0, cap] 内、出口够用时为 true。缺信息或不支持的结构记 skipped，
 * 不将它们解释成缺料。这里核算物品数，自动集装机格位、喷涂、碰撞等仍由原检查负责。
 */
export function auditFlow(graph, L, { cap, itemIds, caps } = {}) {
  const lanes = [], issues = [], skipped = [];
  const ids = itemIds == null
    ? [...graph.items.values()].filter(f => f.producer !== 'RAW' && f.consumers.some(c => c.to !== 'OUT')).map(f => f.itemId)
    : new Set(itemIds);
  for (const itemId of ids) {
    const result = auditItem(graph, L, graph.items.get(itemId), caps?.get(itemId) ?? cap);
    if (typeof result === 'string') skipped.push({ itemId, reason: result });
    else {
      lanes.push(...result.lanes);
      issues.push(...result.issues);
    }
  }
  const ok = issues.length ? false : skipped.length || !lanes.length ? null : true;
  return { ok, lanes, issues, skipped };
}

function auditItem(graph, L, f, cap) {
  if (!f || f.producer === 'RAW' || !positive(cap) || !positive(f.perFactory)) return '缺产能或带运力';
  const { itemId, producer, perFactory } = f;
  const group = graph.byId.get(producer);
  if (!group || !f.consumers || group.sideItem === itemId || !L.sorterList || !L.pos || !L.chains) return '缺常规取放点';
  const inputs = new Map();
  let out = 0;
  for (const c of f.consumers) {
    if (!Number.isFinite(c.rate) || c.rate < 0) return '消费量不明';
    if (c.to === 'OUT') out += c.rate;
    else {
      if (c.to === producer || inputs.has(c.to)) return '自循环或重复消费者';
      const n = graph.byId.get(c.to)?.count;
      if (!Number.isInteger(n) || n <= 0) return '消费组台数不明';
      inputs.set(c.to, c.rate / n);
    }
  }

  // 每格只属于一条物理路径。地面格用来和实际分拣器对应，高架只承接流量。
  const ground = new Map(), lanes = [], routes = [], issues = [];
  for (let i = 0; i < L.chains.length; i++) {
    const ch = L.chains[i];
    if (ch.itemId !== itemId) continue;
    if (!ch.parts?.length) return '链路缺失';
    let exit = 0;
    for (const part of ch.parts) {
      if (part.gap != null) return '研究站侧出';
      if (part.leg != null) {
        const leg = L.legs?.[part.leg];
        if (!leg || leg.kind === 'in' || !leg.cells) return '外部入口或未落位的接带';
        if (leg.kind === 'out') {
          if (!positive(leg.rate)) return '出口量不明';
          exit += leg.rate;
        }
      } else {
        const seg = L.segments?.[part.seg];
        if (!seg || seg.itemId !== itemId || !Number.isInteger(seg.a) || !Number.isInteger(seg.b) || seg.a > seg.b || !Number.isFinite(seg.y)) return '缺地面段';
        if (seg.split == null && seg.dir !== 1 && seg.dir !== -1) return '段流向未知';
      }
    }
    out -= exit;
    // 从中间劈开的段另有一条背向的死胡同，单独成带。
    const { main, extra } = chainTiles(L, ch);
    const paths = [main, ...extra];
    for (let branch = 0; branch < paths.length; branch++) {
      const cells = paths[branch];
      if (!cells.length && !branch && !exit) continue;
      if (!cells.length) return '空带';
      const lane = { itemId, chain: i, branch, producers: {}, consumers: {}, prod: 0, need: 0, peak: 0, min: 0, end: 0, out: branch ? 0 : exit };
      lanes.push(lane);
      const route = { lane, cells, events: [] };
      routes.push(route);
      for (let j = 0; j < cells.length; j++) {
        const [x, y, z] = cells[j];
        if (z !== 0) continue;
        const k = key(x, y);
        if (ground.has(k)) return '带格归属不明';
        ground.set(k, { route, j });
      }
    }
  }
  if (Math.abs(out) > TOL) return '出口总量不符';

  // 同一台机器的并联分拣器分担一份流量，与集装机检查的口径一致。跨两条独立带时分担比例未知。
  const machines = new Map(), counts = new Map();
  for (const s of L.sorterList) {
    if (s.itemId !== itemId) continue;
    const p = L.pos.get(s.bid), seg = L.segments?.[s.segId];
    if (!p || !seg || seg.itemId !== itemId || !Number.isInteger(s.building) || s.building < 0 || !(s.building < p.n)) return '取放点缺失';
    const gid = p.gid ?? p.g?.id;
    if (s.col < seg.a || s.col > seg.b || (s.gid != null && s.gid !== gid)) return '分拣器与接带段不符';
    const give = s.io === 'out';
    if (give ? gid !== producer : s.io !== 'in' || !inputs.has(gid)) return '取放组不符';
    const cell = ground.get(key(s.col, seg.y));
    if (!cell || cell.route.events[cell.j]) return '分拣器未唯一对应带格';
    const id = s.bid + '#' + s.building;
    let m = machines.get(id);
    if (!m) {
      const rate = give ? perFactory : -inputs.get(gid);
      machines.set(id, m = { route: cell.route, rate, arms: 0 });
      counts.set(gid, (counts.get(gid) ?? 0) + 1);
      const lane = cell.route.lane, byGroup = give ? lane.producers : lane.consumers;
      byGroup[gid] = (byGroup[gid] ?? 0) + 1;
      if (give) lane.prod += rate;
      else lane.need -= rate;
    } else if (m.route !== cell.route) return '同台跨带取放';
    m.arms++;
    cell.route.events[cell.j] = m;
  }
  if (counts.get(producer) !== group.count) return '出料台数不符';
  for (const gid of inputs.keys()) if (counts.get(gid) !== graph.byId.get(gid).count) return '用料台数不符';

  // 每条带各自沿流向累加，背向的两段不能互借余量。
  for (const { lane, cells, events } of routes) {
    let lo = 0, hi = 0;
    const update = (delta, j) => {
      lane.end += delta;
      if (lane.end < lane.min) { lane.min = lane.end; lo = j; }
      if (lane.end > lane.peak) { lane.peak = lane.end; hi = j; }
    };
    for (let j = 0; j < cells.length; j++) {
      const m = events[j];
      if (m) update(m.rate / m.arms, j);
    }
    const issue = (kind, amount, j) => issues.push({ itemId, chain: lane.chain, branch: lane.branch, kind, amount, point: cells[j] });
    if (lane.min < -TOL) issue('shortfall', -lane.min, lo);
    if (lane.peak > cap + TOL) issue('capacity', lane.peak - cap, hi);
    if (lane.out > 0 && lane.out > lane.end + TOL) issue('out', lane.out - lane.end, cells.length - 1);
  }
  return { lanes, issues };
}
