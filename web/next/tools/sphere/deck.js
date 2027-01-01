// 发牌：所有作品排成一副牌，发过的不再发，发完再洗，每次「换一批」都是没见过的。一族一件轮着来，一批里不挤在一族。
// 受欢迎的在自己那一族里多半排前面（倍数见 score.js），下架的不进牌堆；没取到分数和名单时就是平常的洗牌
import { shuffle } from './pick.js';
import { grouped } from './score.js';

const OTHER = { one: 'many', many: 'one' };
/** 倍数大的多半往前排，不是一定。洗好以后，第 i 张当成抽到 i/n 到 (i+1)/n 之间的一个数，除以倍数再排：大家一样时就是洗出来的次序 */
export function favored(list, seed, weight) {
  const n = list.length;
  return shuffle(list, seed).map((d, i) => [d, -Math.log(1 - (i + ((seed * 0.6180339887 + i * 0.7548776662) % 1)) / n) / weight(d)]).sort((a, b) => a[1] - b[1]).map(([d]) => d);
}

/** all 是所有作品 { id, family } */
export function createDeck(all) {
  /** left 还没发的；hand 翻出来不是要的那一类（单层 one、多层 many）的，先放在手里，等轮到那一类再用；before 上一批出过的，重洗的时候排到最后；last 上次洗牌的种子 */
  let left = [], before = new Set(), last = 1, weight = () => 1, off = () => false;
  const hand = { one: [], many: [] };
  function arrange(r, skip) {
    const by = shuffle([...grouped(all, (d) => d.family).values()], r).map((l, i) => favored(l, r + i + 1, weight)), most = Math.max(...by.map((l) => l.length)), out = [];
    for (let k = 0; k < most; k++) for (const l of by) if (l[k] && !off(l[k]) && !skip.has(l[k])) out.push(l[k]);
    return out;
  }
  return {
    /** 要一张 kind 这一类的。r 洗牌的种子，used 这一批已经翻过的，不再翻。没有了回 null */
    draw(kind, r, used) {
      const held = hand[kind].findIndex((d) => !used.has(d));
      if (held >= 0) return hand[kind].splice(held, 1)[0];
      if (!left.some((d) => !used.has(d))) {
        last = r;
        left = [...left, ...arrange(r, new Set([...left, ...used, ...hand.one, ...hand.many]))].sort((a, b) => before.has(a) - before.has(b));
      }
      const i = left.findIndex((d) => !used.has(d));
      return i < 0 ? null : left.splice(i, 1)[0];
    },
    /** 翻出来的不是 kind 这一类：留给另一类 */
    hold(d, kind) { hand[OTHER[kind]].push(d); },
    /** 一批发完了 */
    done(used) { before = used; },
    /** 换上新的倍数 weight(d) 和下架名单 off(d)。发了一半才来的，没发的重排，发过的不回来 */
    rank(next) {
      ({ weight, off } = next);
      for (const k of ['one', 'many']) hand[k] = hand[k].filter((d) => !off(d));
      const kept = new Set(left);
      left = arrange(last, new Set(all.filter((d) => !kept.has(d))));
    },
  };
}
