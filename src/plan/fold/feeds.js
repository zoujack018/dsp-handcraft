// 增产剂带的账，交给 Rust 打磨带子时用（rust/crates/fold/src/mend/share.rs）：哪几条带的喷涂机可以换着喂，每组喷涂机一分钟吃几个增产剂，一条带一分钟送得了几个
import { BELT_SPEED, RECIPES, SPRAY_LEVELS, factory } from '../../gamedata.js';

const FASTER = 2; // 喷了增产剂的工厂最多快这么多倍（加速档）
const LEVELS = SPRAY_LEVELS.filter(Boolean);
const FEWEST = Math.min(...LEVELS.map((l) => l.sprays)); // 认不出是哪一级的，照最费的算

/**
 * 返回 { mix 每条带是第几类（同一类的可以换着喂，换不了的是 -1）, load 每组喷涂机一分钟最多吃几个增产剂, most 一条带一分钟送几个 }。
 * 换得了的：从站口、进料口、分流器出来，后面只喂喷涂机的。从同一根带用分流器分出去的几条自成一类：别的带的喷涂机挪过去，那根带不一定送得动
 */
export function feedsOf(P) {
  const { B, chains, groups, stationB } = P;
  const at = new Map(B.map((b) => [b.index, b]));
  const intoFan = new Map(); // 分流器 → 送进它的那条带
  chains.forEach(({ parts }, i) => parts.at(-1).fan != null && intoFan.set(parts.at(-1).fan, i));
  const root = (i, n = 0) => {
    const { fan } = chains[i].parts[0];
    return fan != null && intoFan.has(fan) && n < 50 ? root(intoFan.get(fan), n + 1) : i;
  };
  const itemOf = (i) => {
    const [a] = chains[i].parts;
    if (a.st == null) return B[chains[i].head].parameters?.iconId ?? 0;
    const { slots, storage } = stationB[a.st].parameters ?? {};
    return storage?.[(slots?.[a.slot]?.storageIdx ?? 0) - 1]?.itemId ?? 0;
  };
  const classes = new Map();
  const mix = chains.map(({ parts, head }, i) => {
    const [a, ...rest] = parts;
    const open = a.st != null || a.fan != null || a.port === 'in';
    if (!open || !rest.length || !rest.every((p) => p.feeds)) return -1;
    const item = itemOf(root(i));
    if (!item) return -1;
    const key = `${B[head].itemId}/${item}/${a.fan != null ? root(i) : ''}`;
    if (!classes.has(key)) classes.set(key, classes.size);
    return classes.get(key);
  });
  const load = groups.map((g) => {
    const sprays = LEVELS.find((l) => l.item === itemOf(root(g.chain)))?.sprays ?? FEWEST;
    return g.members.reduce((n, c) => n + eaten(P, at, c), 0) / sprays;
  });
  const belts = chains.filter((_, i) => mix[i] >= 0).map((c) => (BELT_SPEED[B[c.head].itemId - 2000] ?? 0) * 60);
  return { mix, load, most: belts.length ? Math.min(...belts) : 0 };
}

/** 一台喷涂机一分钟最多喷几个：它下游从这条带上取料的工厂，各照配方里吃得最快的那种料算 */
function eaten({ chains, segs, gaps }, at, c) {
  const { parts } = chains[c.chain];
  const from = parts.findIndex((p) => p.coat === c.id);
  const takers = new Map();
  for (const p of parts.slice(from + 1)) {
    const l = p.seg != null ? segs[p.seg].sorters.map((s) => s.raw) : p.gap != null ? gaps[p.gap].taps.map((t) => t.s) : [];
    for (const s of l) if (s.io === 'in') takers.set(s.m.id, s.m);
  }
  let n = 0;
  for (const m of takers.values()) {
    const b = at.get(m.stack[0]);
    const r = RECIPES.get(b?.recipeId);
    if (!r) continue;
    n += (Math.max(...r.inputs.map((x) => x.count)) / r.time) * 60 * factory(b.itemId).speed * m.stack.length * FASTER;
  }
  return n;
}
