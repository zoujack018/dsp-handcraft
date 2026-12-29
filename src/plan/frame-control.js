// 一次 planFrame 独有的交接和停搜记录。不同方向或不同内核的搜索不能共享历史。
import { softKind } from './layout/score.js';
import { PLAN_HANDOFF as HANDOFF, QUIT_FROM, QUIT_WINDOW, QUIT_REMAIN, QUIT_FULL } from './tuning.js';

export const hardOf = (L) => L.penalties.filter((x) => !softKind(x.kind));
export const leftOf = (L) => hardOf(L).filter((x) => x.kind !== 'slow').length;

export function frameControl(graph, options, routeOptions, lankyOnly, met) {
  // planCore 的内核 'auto' 用：搜完第 giveUpAfter 段最好那张还不可行就不往下搜了，交回去换主干内核，带上这张的行、块、空列给主干内核热启动
  const giveUp = (L, n) => n >= (options.giveUpAfter ?? Infinity) && !L.feasible;
  // 按还剩几条交接（routeOptions.handoffLeft，见 HANDOFF）：只在 auto 的排版内核那次（带 giveUpAfter）起作用。
  // 剩几条不数软罚，也不数「分拣器不够快」（slow，跟着超轨来的）；硬罚合计不含软罚、含 slow。
  // 挑中那张太细长（带 lanky 罚分）照旧搜满 giveUpAfter 段：形状是排版内核的事，交出去主干内核也改不了
  const handoffOn = routeOptions.handoffLeft === true && options.giveUpAfter != null;
  const hardSum = (L) => hardOf(L).reduce((a, x) => a + (x.amount ?? 0), 0);
  // 剩的毛病还一大堆、又降不动，再搜也排不出来（relay.quit）：fewest 记主干内核搜完各段时，到那时剩得最少的有几处毛病
  const big = graph.groups.reduce((a, g) => a + g.count, 0) >= QUIT_FROM;
  const quitAt = routeOptions.core !== 'typeset' && big ? options.relay?.quit ?? Infinity : Infinity;
  const fewest = [];
  const LONG = options.relay?.long ?? QUIT_WINDOW;
  /** 最近 n 段搜下来，毛病还剩一大堆、又没降到先前的 QUIT_REMAIN 或以下 */
  const flatFor = (n = LONG) => fewest.at(-1) > quitAt && fewest.at(-1) > QUIT_REMAIN * (fewest.at(-1 - n) ?? Infinity);
  /** 到点（options.hopeBy）还没有一张能用的，不搜了、也不换主干内核；没给 hopeBy 是不看。只差太细长的算能用（同 polishPick） */
  const hopeLost = (L) => options.hopeBy < Date.now() && !L.feasible && (!!L.unattached || !lankyOnly(L));
  /** 又搜完一段、挑中 L：记下来，返回是不是没指望了 */
  const hopeless = (L) => {
    fewest.push(Math.min(fewest.at(-1) ?? Infinity, hardOf(L).length));
    // DSQ 保留希望时限，关闭按连续停滞段数提前放弃的分支。
    if (typeof NX_DSQ !== 'undefined' && NX_DSQ) return hopeLost(L);
    return hopeLost(L) || flatFor(LONG + QUIT_FULL);
  };
  let lastHard = null; // 上一段挑中那张的硬罚合计（第一段没有，算有进步）
  // 搜完第 n 段、挑中 L 时交不交；prev 是上一段挑中那张的硬罚合计
  const handOver = (L, n, remember = false) => {
    if (!handoffOn) return giveUp(L, n);
    const prev = lastHard;
    if (remember) lastHard = hardSum(L);
    // 排版内核排出能用的了、还没达标：搜满 relay.after 段也交给主干内核，从这张接着挪块。relay.least 是达标了也交，小搜至少走这么多段
    if (L.feasible) return n >= (options.relay?.after ?? Infinity) && (options.relay.least > 0 || !met(L));
    const G = options.giveUpAfter;
    if (L.penalties.some((x) => x.kind === 'lanky')) return n >= G;
    if (options.relay?.give && n >= options.relay.give) return true; // 小搜会接着各路自己的结果走时，排版内核多排几段不如早交
    const k = leftOf(L);
    if (k <= HANDOFF.now) return true;
    if (n >= Math.max(G, HANDOFF.max)) return true;
    if (k >= HANDOFF.hold) return prev != null && !(hardSum(L) < prev * (1 - HANDOFF.gain));
    return n >= G;
  };
  // 预测也要模拟一次 hopeless，后续步数会读取试算的纪录，结束后丢弃。
  function preview() {
    const seen = fewest.length;
    const hard = lastHard;
    return () => { fewest.length = seen; lastHard = hard; };
  }
  return { big, handoffOn, flatFor, hopeLost, hopeless, handOver, preview };
}
