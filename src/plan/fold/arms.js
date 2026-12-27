// 分拣器最长能伸几格还够快。伸得越长一趟越慢（game-rules 第 3 条），低档的多伸一格就可能供不上：叠的时候要加长，先看这里。
//
// 蓝图里没写带子上是什么。一条带上的分拣器都在搬同一种料：往带上放的那些工厂都产它，从带上取的那些工厂都用它，几边一对就剩一两种；
// 对不出是哪种的，按用得最多的那种算。工厂按一直开工、喷了的按 Mk.III 算：宁可说不够快。
import { RECIPES, SPRAY_LEVELS } from '../../gamedata.js';
import { SORTER_HEADROOM, SORTER_SPEED } from '../../rules/sorter.js';

const SORTER_MAX = 3;

/** 给每根取放段上的分拣器写上 most：最长几格还够快；本来就不够快的是 0（长短照原来的，不加长） */
export function limitArms({ B, segs, gaps, coaters }) {
  const arms = new Map(); // 第几条带 → [{ t, io, m, b 工厂的建筑, id 分拣器的型号 }]
  const add = (chain, t, s) => {
    if (!arms.has(chain)) arms.set(chain, []);
    arms.get(chain).push({ t, io: s.io, filter: s.b.filterId, id: s.b.itemId, m: s.m, b: B[s.factory] });
  };
  for (const s of segs) for (const t of s.sorters) add(s.chain, t, t.raw);
  for (const g of gaps) for (const t of g.taps) add(g.chain, t, t.s);
  for (const list of arms.values()) {
    let items = null;
    for (const a of list) {
      const r = RECIPES.get(a.b.recipeId);
      const own = a.filter ? [a.filter] : (r?.[a.io === 'in' ? 'inputs' : 'outputs'] ?? []).map((x) => x.id);
      items = items ? items.filter((i) => own.includes(i)) : own;
    }
    for (const a of list) {
      const r = RECIPES.get(a.b.recipeId);
      const both = list.filter((q) => q.m === a.m && q.io === a.io).length; // 同一台、同一条带、同样是取（放）的分着搬
      const need = Math.max(0, ...(r?.[a.io === 'in' ? 'inputs' : 'outputs'] ?? []).filter((x) => items?.includes(x.id)).map((x) => x.count)) * crafts(a, r, coaters.length > 0) / both;
      const speed = SORTER_SPEED[a.id];
      let most = 0;
      while (speed && need > 0 && most < SORTER_MAX && speed[most + 1] >= need * SORTER_HEADROOM) most++;
      a.t.most = most;
    }
  }
}

/** 一台工厂（一叠研究站）一分钟最多做几次 */
function crafts({ m, b }, r, sprayed) {
  if (!r) return Infinity;
  const fast = sprayed && r.proliferator && (b.parameters?.acceleratorMode > 0 || !(r.proliferator & 2)) ? 1 + SPRAY_LEVELS[3].speed : 1;
  return (60 / r.time) * m.g.speed * m.stack.length * fast;
}
