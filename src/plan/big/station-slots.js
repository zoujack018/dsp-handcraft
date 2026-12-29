// 大图：站里每种货存多少、开不开星际。整张图里自己做、自己用的货不该从别的星球运，也不该在做它的站里囤一大堆。
import { item } from '../../gamedata.js';

/** 氢多半是副产物，做的和用的对不上数，照外来料存满格 */
const HYDROGEN = 1120;
/** 增产剂 Mk.I～Mk.III */
const SPRAYS = new Set([1141, 1142, 1143]);
/** 两个数差不到 1% 算对得上（取整的零头） */
const EVEN = 0.99;
/** 做的比用的多出这么多（占做的），多的就要运走，不能只开本地（cut.js 的 spillOf、页面「要运走」同一条线） */
export const SPILL = 1e-3;
/** 供应格、需求格最少存几件 */
const MIN_SUPPLY = 1000;
const MIN_DEMAND = 2000;

const upTo100 = (x) => Math.ceil(x / 100) * 100;

/**
 * blocks、between 是 cutLine 切出来的，targets 是整张图要的成品。返回（都是普通数组，能 postMessage）：
 *   local [物品号] 图里做多少用多少的货：只开本地，不开星际。多出来要运走的不算，别的星球得接得走
 *   caps [[物品号, { s, d, far }]] 图里做得够的货每格存几件：s 供应格、d 需求格，没有 s 的供应格照满格。需求格同时不开星际；
 *     far 是图里做的不够、差的从别的星球来的（拿低一级增产剂喷着做高一级，喷涂用掉的那些）：需求格一样多存，星际留着开；
 *     home 是图里够用的氢：格子照满格，需求格一样不开星际，免得余氢还没运走又从别的星球收进来
 * 供应格存小一点，中间料存满得快，多出来的产能就不去抢料。供应格约存 15 秒，需求格约存 1 分钟。
 */
export function slotCaps(blocks, between, targets) {
  const goods = new Set(targets.map((t) => item(t.target).id));
  // 哪一份进出这种货最多，每分钟多少
  const most = (id, isFlow) => Math.max(0, ...blocks.map((b) => b.calc.flows.filter((f) => f.itemId === id && isFlow(f)).reduce((sum, f) => sum + f.rate, 0) / b.n));

  const local = between.filter(({ item: id, need, supply }) => !goods.has(id) && (supply > need ? supply - need <= SPILL * supply : supply > EVEN * need)).map((x) => x.item);
  const caps = [];
  for (const { item: id, need, supply } of between) {
    const far = supply < EVEN * need;
    if (id === HYDROGEN && supply > need) caps.push([id, { home: true }]);
    if (id === HYDROGEN || (far && !SPRAYS.has(id))) continue;
    const cap = { ...(far ? { far } : null), d: Math.max(MIN_DEMAND, upTo100(most(id, (f) => f.from === 'RAW'))) };
    // 成品、做多了的货要往外运，供应格照存满格
    if (!far && !goods.has(id) && need >= EVEN * supply) cap.s = Math.max(MIN_SUPPLY, upTo100(most(id, (f) => f.to === 'OUT') / 4));
    caps.push([id, cap]);
  }
  return { local, caps };
}
