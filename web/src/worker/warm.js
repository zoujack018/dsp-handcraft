// 网页后台（web/src/worker.js）的一段：热身。
import { WARM_MOST } from '../../../src/plan/tuning-live.js';
import { CANCELLED, cancelled } from './progress.js';
import { once } from './run.js';
import { hub } from './state.js';
import { currentPool } from './threads.js';

// 浏览器先用编得快、跑得慢的代码，跑热了才换成快的：开页后第一次点「生成蓝图」因此比后面几次慢约 0.1 秒，小图慢一倍（12/24 在 Chrome 里量的）。
// 测完速、Rust 引擎也编好以后，后台自己排几张小图（WARMS），结果扔掉。这时玩家点了生成就让路（warmStop），只剩帮手线程手上那一份。只为跑热，不碰任何规划结果
const WARM_ID = -1; // 页面的编号从 1 数起：它的进度、预览页面都不认
const WARM = { raw: [], recipes: {}, rare: true, rareOff: [], layout: 'line', assembler: '2305', smelter: '2302', chemical: '2309', lab: '2901', labstack: 15, belt: '3', sorter: '2014', station: 'ils', pile: '4', pilertech: '0', power: 'substation', spray: 0, sprayMode: 'extra', warper: '0', full: '0', aspect: '', effort: 'normal', fracengine: 'template', beacon: '0', carve: true, lat: 'high', stationPrefs: null, orient: 'h', autoSorter: false, lumino: 1, wind: 100, again: 0, rust: '1', targets: [{ target: 6003, rate: 60 }] };
/** 挨个排这几张：头两张是常见的样子（赤道、不接站，会裁空缝、叠带），最后一张高纬度、接站。只排一张时头一次点还是慢，叠带、裁空缝没跑热 */
const WARM_EASY = { ...WARM, lat: 'equator', station: '', belt: '2', sorter: '2012', power: 'tesla', assembler: '2304', targets: [{ target: 1205, rate: 30 }] };
const WARMS = [WARM_EASY, { ...WARM_EASY, again: 1 }, WARM];
let warming = null; // 正在热身：做完（或停下）的 Promise
export function warmUp() {
  if (hub.warmed || !hub.benchAsked || hub.planning || hub.lastLine || hub.engineWant !== 'rust' || !hub.engineGot?.module) return;
  if (!currentPool()?.ok) return; // 帮手线程开不了、没回音：会占住后台线程自己，玩家这时点生成要等它
  hub.warmed = true;
  self.postMessage({ type: 'doing', step: 'warm' }); // 页面记下后台在做什么（web/src/alive.js）
  const done = () => {
    self.postMessage({ type: 'doing', step: null });
    if (hub.activeId === WARM_ID) hub.activeId = null;
    if (hub.lastLine?.id === WARM_ID) hub.lastLine = null;
    cancelled.delete(WARM_ID);
    warming = null;
  };
  const until = performance.now() + WARM_MOST;
  warming = (async () => {
    for (const p of WARMS) if (!cancelled.has(WARM_ID) && performance.now() < until) await once(p, WARM_ID);
  })().then(done, done);
}
/** 玩家点了生成：热身马上停 */
export async function warmStop() {
  if (!warming) return;
  cancelled.add(WARM_ID);
  currentPool()?.clear?.(new Error(CANCELLED));
  await warming;
}
