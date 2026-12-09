// 工作量计数（routeOptions.workStats === true，默认关、调参用）：「干了多少活」的账，只看输入和种子，代替秒数当分数。
// 只读：不抽随机数、不改状态、不改走哪条路，开着关着结果一字不差。
//
// 这里是各线程自己的一份计数器（WORK）：每次调用加一次（寻路出堆数在函数末尾一次加上，不在内层循环里加），关着时也照加、不读就是了。
// 驱动（plan/index.js 的 planLine、planLineAsync）在每份活前后各取一次（snapWork、workSince），差就是这份活干的，按段、按阶段记进账里。
// 字段：
//   route        route() 调了几次（搜索、评估初始解里都有；提前拒绝的分法跟 earlySorters 'auto' 走，见 place.js 的 runRound，不稳）
//   pathfind     接站、增产剂带等的寻路（stations.js 的 pathfind）调了几次
//   astar0       旧启发值的 A*（pathfind0）调了几次；astar0Pops 出堆合计（不稳：见 probeSpent）
//   probe        A* 之前的桶队列预判跑了几次；probePushes 它进队合计（不稳）
//   probeSpent   其中因为「这个终点以前耗完过预算」（stations.js 的 spent，线程里跨调用记着）才预判的次数：跟这个线程以前做过什么有关，
//                它不是 0 时 astar0Pops、probe、probePushes 会随线程分派、同一进程里跑过别的线而变
//   astarH       看得见障碍的 A*（pathfindH，接站开 attachHeur 时）调了几次；astarHPops 出堆合计
//   heurTable    pathfindH 的启发值表建了几张；heurPops 建表出队合计
//   attach       接物流站（attachStations）调了几次
//   power        选供电设施位（placePower）调了几次；powerCells 那几次布局的格数合计；powerCands 布局里能放设施的空位合计
//   reroute      后处理重走（rerouteBelts）做完了几次；reroutePops 它的 A* 出堆和建图出堆合计
export const WORK = { route: 0, pathfind: 0, astar0: 0, astar0Pops: 0, probe: 0, probePushes: 0, probeSpent: 0, astarH: 0, astarHPops: 0, heurTable: 0, heurPops: 0, attach: 0, power: 0, powerCells: 0, powerCands: 0, reroute: 0, reroutePops: 0 };
export const WORK_KEYS = Object.keys(WORK);
/** 会随线程分派、进程里以前跑过什么而变的几项（见上） */
export const WORK_UNSTABLE = ['route', 'astar0Pops', 'probe', 'probePushes', 'probeSpent'];

export const zeroWork = () => Object.fromEntries(WORK_KEYS.map((k) => [k, 0]));
export const snapWork = () => ({ ...WORK });
/** 从 a（snapWork）到现在这个线程干的活 */
export function workSince(a) {
  const d = {};
  for (const k of WORK_KEYS) d[k] = WORK[k] - a[k];
  return d;
}
/** 把 from 的各项加进 into（字段都是数；into 没有的补上） */
export function addCounts(into, from) {
  if (!from) return into;
  for (const k in from) into[k] = (into[k] ?? 0) + from[k];
  return into;
}
