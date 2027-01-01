// 网页后台（web/src/worker.js）的一段：这张图每种建筑几台、量产计算器写几台（右栏「产量」最下面列的），照计算器的台数排产量会怎样（那条灰线）。
// 计算器一道工序只按产量算台数、往上取整。图里还要看分拣器送不送得过来、几种成品抢不抢料、分成几条带以后凑不凑得成整台。
import { calculate } from '../../../src/calc/calculator.js';
import { item } from '../../../src/gamedata.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { fromStr } from '../../../src/vendor/codec/parser.js';
import { tested } from '../checks.js';
import { goalsOf } from './goals.js';
import { lineInput } from './params.js';
import { CANCELLED, cancelled } from './progress.js';
import { once } from './run.js';
import { hub } from './state.js';
import { CALM_TIME, withIP } from './station.js';
import { currentPool, engineAccEnd, engineAccStart, poolReady } from './threads.js';
import { drawnOk, upgradeFor } from './upgrade.js';

const EPS = 1e-6;
const SPRAYS = [1141, 1142, 1143], SHIPS = [5001, 5002]; // 增产剂三级；物流运输机、星际物流运输船

/** 计算器写几台：每道工序往上取整（同 web/next/tools/calc/engine.js）。有三种题计算器的算法和这里不一样，说不准就返回 null 不比：
 *  副产物自己也做的（计算器先拿副产的抵掉），喷增产剂时做增产剂的（计算器把喷掉的也算进去），喷增产剂时做物流运输机、船的（计算器只给加速）。
 *  12/29 拿 1525 道旧题和全部物品各 12 种设置对过，除了这三种没有一道不同 */
function askedUnits(p) {
  const { spare, only, even, calm, ...asked } = p;
  const { targets, frac } = goalsOf(asked), { units, byproducts } = calculate(lineInput(asked, targets, frac));
  const made = new Set(units.map((u) => u.itemId));
  if (byproducts.some((b) => made.has(b.itemId)) || (Number(p.spray) && (SHIPS.some((x) => made.has(x)) || targets.some((t) => SPRAYS.includes(Number(t.target)))))) return null;
  return units.map((u) => ({ recipeId: u.recipeId, factory: u.factoryId, n: Math.ceil(u.exact - EPS) }));
}

/**
 * 右栏列的建筑：制造台、熔炉这些有配方的，每种计算器几台、图里几台，多的在前（传送带、分拣器计算器不写，不列）。
 * 返回 { from 计算器共几台, to 图里共几台, grew 有没有哪道工序多放了, list: [{ name, from, to }] }；计算器的台数说不准的（askedUnits）from 都是 null，只写图里几台。
 * 不是整条产线（阵列、切块拼的大图）、没试跑过的返回 null。
 */
export function moreOn(d, p) {
  if (d.error || !d.feasible || !d.blueprint || d.mosaic || d.array || !tested(d)) return null;
  const asked = askedUnits(p), here = fromStr(d.blueprint).buildings.filter((b) => b.recipeId > 0);
  const add = (m, k, n) => m.set(k, (m.get(k) ?? 0) + n), all = (m) => [...m.values()].reduce((a, b) => a + b, 0);
  const to = new Map(), made = new Map(), from = new Map(), want = new Map(); // 图里、计算器：各按建筑、按配方
  for (const b of here) (add(to, b.itemId, 1), add(made, b.recipeId, 1));
  for (const u of asked ?? []) (add(from, u.factory, u.n), add(want, u.recipeId, u.n));
  const list = [...new Set([...to.keys(), ...from.keys()])].map((id) => ({ name: item(id).name, from: asked ? from.get(id) ?? 0 : null, to: to.get(id) ?? 0 }));
  return { from: asked ? all(from) : null, to: here.length, grew: [...want].some(([r, n]) => (made.get(r) ?? 0) > n), list: list.sort((a, b) => b.to - a.to) };
}

const ALT_ID = -2; // 页面的编号从 1 数起：它的进度、预览页面都不认（同 warm.js）
const ALT_MS = 3000; // 这张图排了这么久以上的，不自动再排一张不加建筑的：玩家关了「冗余设计」才排
const ALT_UPTO = 300; // 台，同上
const ALT_TIMES = 2, ALT_LEAST = 4000; // 最多排这张图用时的两倍（至少给 4 秒，台数太少接不上的要两三秒才知道），到点就算了，玩家关了「冗余设计」再排
let going = null; // 正在排的那张
let owed = null; // 还没给页面的 { id 页面上那张的编号, p, ms 最多排多久 }：被别的打断了，等闲下来接着做（altGo）
let waits = null; // 玩家关了「冗余设计」点了生成、在等 going 排完的那一次的编号
let pair = null; // 页面上这一题的两张整张留着 { key, plain 平常的, lean 不加建筑的 }，各是 { d 交给页面的, line 「继续优化」接着的, at 留下时 line 里的图 }

const keyOf = ({ calcCount, monitorIP, big, ...p }) => JSON.stringify(p); // 和页面 main.js 的 keyOf 认同一题
const sideOf = (p) => (p.calcCount ? 'lean' : 'plain');
function hold(p, d) {
  const key = keyOf(p), line = hub.lastLine?.d.blueprint === d.blueprint ? hub.lastLine : null;
  if (pair?.key !== key) pair = { key };
  pair[sideOf(p)] = { d, line, at: line?.d };
}
/** 留着的那张现在的样子：继续优化换过图的是换过的 */
const nowOf = ({ d, line, at }) => (line && line.d !== at ? { ...line.d, engineRun: d.engineRun, ...(d.kept ? { kept: true } : {}) } : d);
/** 发 bare：data 是不加建筑那张的试跑结果（同页面上那张的 flow）；照那么多台排不出能用的图，data 是 null，页面不画灰线 */
const bare = (id, d) => {
  if (!cancelled.has(id) && (tested(d) || !drawnOk(d))) self.postMessage({ type: 'bare', id, data: drawnOk(d) ? d.flow : null });
};

/** 图交出去以后：开着、关了的两张都留着（hold），一台没多放的也留，来回换不丢继续优化过的；有多放的，后台照计算器的台数再排一张（judge.js 的 calcCount），产量给页面画对比线。不拖慢出图，玩家一点别的就让路（altStop） */
export function altRun(id, d, p, more) {
  owed = null;
  if (cancelled.has(id)) return;
  if (p.calcCount) { // 照计算器台数排的、引擎还没载上所以没试跑的不留：来回换时多半下完了，重新排。跨线图没照（judge.js），照留
    const { carry, run: ran } = d?.checks ?? {};
    return carry?.why === 'lean' && ran.why === 'engine' ? undefined : hold(p, d);
  }
  if (!drawnOk(d)) return;
  hold(p, d);
  if (d.cross || !more?.grew) return; // 跨线图多半关了也一样，不自动排
  if (pair.lean) return bare(id, nowOf(pair.lean));
  const ms = d.ms - (d[CALM_TIME] ?? 0); // 看稳不稳、为了稳再排的不算：这里问的是排一张要多久
  if (more.to > ALT_UPTO || !(ms < ALT_MS)) return;
  owed = { id, p, ms: Math.max(ALT_LEAST, ms * ALT_TIMES) };
  altGo();
}
const quit = () => {
  cancelled.add(ALT_ID);
  currentPool()?.clear?.(new Error(CANCELLED));
};
/** 接着排还欠着的那张。id：继续优化换了图的，页面上那张现在的编号 */
export function altGo(id = owed?.id) {
  if (!owed || going || hub.planning || engineMode() !== 'rust') return;
  owed.id = id;
  const { p, ms } = owed, keep = hub.lastLine, lean = { ...p, calcCount: true };
  let clock = null;
  const plan = async () => {
    if (!(await poolReady())?.ok || cancelled.has(ALT_ID)) return; // 玩家点过「停下」的，帮手线程要重开
    clock = setTimeout(() => {
      if (waits != null) return; // 玩家在等它
      owed = null;
      quit();
    }, ms);
    const acc = engineAccStart(), alt = await once(lean, ALT_ID);
    if (cancelled.has(ALT_ID)) return;
    alt.engineRun = engineAccEnd(acc);
    const upgrade = upgradeFor(lean, alt);
    if (upgrade) alt.upgrade = upgrade;
    owed = null;
    hold(lean, alt);
    bare(id, alt);
  };
  const done = () => {
    clearTimeout(clock);
    hub.planning--;
    if (hub.activeId === ALT_ID) hub.activeId = null;
    hub.lastLine = keep; // 「继续优化」接着的还是页面上那张
    cancelled.delete(ALT_ID);
    going = null;
    self.postMessage({ type: 'doing', step: null });
  };
  hub.planning++;
  self.postMessage({ type: 'doing', step: 'alt' }); // 页面记下后台在做什么（web/src/alive.js）
  going = plan().catch((e) => {
    if (cancelled.has(ALT_ID)) return;
    console.info(`[dsp-handcraft] 没排成不加建筑的那张：${e.message}`);
    owed = null;
    bare(id, { error: e.message });
  }).then(done, done);
}
/** 玩家关了「冗余设计」点了生成，正等着后台那张排完 */
export const altWaits = (id) => !!going && waits === id;
/** 玩家点了生成、继续优化，或者要测速：马上停。id：只在玩家等着的是这一次时停（等的时候点了「停下」） */
export async function altStop(id = null) {
  if (!going || (id != null && !altWaits(id))) return;
  quit();
  await going;
}
/**
 * 只动了左栏「冗余设计」再点生成的（swap）：那张排好过就直接给，正在排就等它，都没有返回 null、从头排。继续优化换过图的给换过的那张。
 * 联动编号换成这次抽的：两张都贴进游戏，信号不串。平常点「生成蓝图」不从这里拿，上一题的两张放掉
 */
export async function altTake(id, p, swap) {
  if (!swap || pair?.key !== keyOf(p)) return (pair = null);
  if (going && p.calcCount) {
    waits = id;
    await going;
    waits = null;
  }
  const had = pair?.[sideOf(p)];
  if (!had || cancelled.has(id)) return null;
  const { line } = had, d = nowOf(had);
  d.blueprint = withIP(d.blueprint, p.monitorIP);
  if (line) Object.assign(line, { d: { ...line.d, blueprint: d.blueprint }, p: { ...line.p, monitorIP: p.monitorIP } });
  hub.lastLine = line;
  return d;
}
