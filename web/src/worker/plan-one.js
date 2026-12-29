// 网页后台（web/src/worker.js）的一段：搜索、出蓝图、检查，排出一张。
import { emitBlueprint } from '../../../src/emit/blueprint.js';
import { MOST_ROWS } from '../../../src/emit/tall.js';
import { blueprintSize } from '../../../src/metrics/space.js';
import { FLOW_RUNS } from '../../../src/plan/flow-check.js';
import { AGAIN_SEED, canPlanMore, keepResume, planLine, planLineAsync } from '../../../src/plan/index.js';
import { CHECK_REMAIN_MS, CHECK_RETRIES, CHECK_SEED_STEP, CROSS_ROWS, PREVIEW_SNAPSHOT_MS, SEARCH_SEED, SIDES_MS, SIDES_WAIT, TURNS, TURN_MOST } from '../../../src/plan/tuning-live.js';
import { economyOf } from '../line-tech.js';
import { part } from '../parts.js';
import { carvedCheck, checkPlanBlueprint, describePlan, lineParts } from './describe.js';
import { startFlow } from './flow.js';
import { foldable } from './fold.js';
import { beltZoneOf, routeOf, stationOf, wantsWide } from './params.js';
import { cancelled, snapshotPayload } from './progress.js';
import { hub } from './state.js';

/** 排一张：搜索、出蓝图、检查，整理成页面要的结果（more：routeOptions 再加、改的几项，同 routeOf；keep：记不记住这张给「继续优化」用） */
export async function planOne(calc, p, helpers, effort, restarts, onRound = null, preview = null, more = null, keep = true) {
  const myId = hub.activeId; // 这一份的编号（排的时候 activeId 可能换成后来的一份：暂停着的被新的一份停掉时）
  let plan;
  let options;
  // 太高的还要压一压、跨线或切块，不先试跑。要叠带的也不先：叠好的够了就用不着（judged）
  const ahead = !foldable(p);
  const rows = beltZoneOf(p) === 'high' ? CROSS_ROWS : MOST_ROWS;
  const drawn = (L) => (bp) => ahead && L.feasible && blueprintSize(L).height <= rows && startFlow(bp, p, helpers);
  const likely = (graph, L) => {
    try {
      emitBlueprint(graph, L, { belt: Number(p.belt), sorter: Number(p.sorter), parts: lineParts(L, p, graph), stationPrefs: p.stationPrefs, code: false, onBlueprint: drawn(L) });
    } catch {
      /* 只是猜，出不了图的留给后面报 */
    }
  };
  const began = Date.now();
  let once;
  try {
    options = {
      ...effort,
      restarts,
      // 「蓝图长宽比」N：排版内核往宽 : 长 = N : 1 排（aspectTarget，覆盖档位默认的 16:9），长边比短边的上限 aspectCap 所有内核都守
      ...(p.aspect ? { aspectTarget: Number(p.aspect) } : {}),
      routeOptions: routeOf(p, p.station ? more : { portSides: true, entryWeight: 300, ...more }), // 不接站：进口都在右边、出口都在左边，条数越少越好
      ...(p.station ? {} : { gather: true, ...(effort.untilTarget ? { untilTarget: { ...effort.untilTarget, patienceInfeasible: SIDES_WAIT } } : {}) }), // 再收成一条挨一条（plan/gather.js）
      ...(economyOf(p) ? { economy: true } : {}), // 只在收尾和出图选档时用，不改变搜索参数
      ...(p.carve === true ? { carve: true, carveStationPrefs: p.stationPrefs } : {}),
      station: stationOf(p),
      power: p.power || null,
      ...(p.strip ? { powerOptions: { zone: part('big').HIGH } } : null), // 高纬度大图的块
      orient: p.orient || 'h',
      onRound,
      spares: true, // 产量不够时先从没挑中的里换（runnerUp）
      // 多半就交这张时先派试跑，和最后那一试叠着做。线程要够两边分，不然后面的活得等试跑跑完
      ...(ahead && helpers && helpers.size >= 2 * FLOW_RUNS && (p.orient || 'h') === 'h' ? { onLikely: likely } : {}),
      // 同样的输入再点一次「生成蓝图」换一个种子（app.js 记这是第几次）；第一次用规划器默认的种子，和命令行一样
      ...(p.again > 0 ? { seed: SEARCH_SEED + AGAIN_SEED * p.again } : {}),
    };
    if (preview) {
      options.snapshotMs = PREVIEW_SNAPSHOT_MS; // 实时预览：每半秒报一次步数（实测估时用），这一轮最好那张换了才带图、最多一秒一份
      if (!helpers) {
        // 单线程回退：就地装快照钩子（多线程时帮手线程自己装，见 onmessage 的 task 分支）
        const st = { last: 0, bestRef: null, space: null };
        options.onSnapshot = (snap) => preview.take({ gen: 1, options }, snapshotPayload(snap, st));
      }
    }
    once = async (o) => {
      try {
        return helpers ? await planLineAsync(calc, o, helpers) : planLine(calc, o);
      } catch (e) {
        if (!helpers || e.item || cancelled.has(myId)) throw e; // 取消本轮生成停掉的：不再重来
        return planLine(calc, o); // 帮手线程中途出错：单线程重来
      }
    };
    plan = await once(options);
  } catch (e) {
    return { error: e.message, suggestRaw: e.item ?? null };
  }
  for (let k = 0; wantsWide(effort, p) && k < TURNS && plan.layout.height >= plan.layout.width && plan.layout.area <= TURN_MOST && !cancelled.has(myId); k++) {
    // 时限里排不下再一次的不换（产量不够、多留余量再排的那次时限很短，到点整个掐掉，排好的这张也跟着丢）
    const used = Date.now() - began;
    if (used + used / (k + 1) > (effort.untilTarget?.maxMs ?? Infinity)) break;
    // 多半是这个种子没碰上好的：竖的代价已经加过，留代价小的那张
    const again = await once({ ...options, seed: (options.seed ?? 7) + 4099 * (4 + 2 * k) }).catch(() => null);
    const ms = (plan.ms ?? 0) + (again?.ms ?? 0);
    if (again?.layout.feasible && (!plan.layout.feasible || again.layout.finalCost < plan.layout.finalCost)) plan = keepResume(again, { ...again, ms });
    else plan.ms = ms;
  }
  // 规划器觉得达标了、出蓝图后检查却没过，总时限内换种子重排（最多 3 次），留过了的那张
  let checked;
  if (effort.untilTarget) {
    const blueprintOk = (pl) => {
      checked = carvedCheck(pl, calc, p, drawn(pl.layout));
      if (checked) return true;
      // 换种子前只出原来的简头。提前算标题和说明可能耗掉重排所剩的时间。
      const parts = lineParts(pl.layout, p, pl.graph);
      const { str, issues } = emitBlueprint(pl.graph, pl.layout, { belt: Number(p.belt), sorter: Number(p.sorter), parts, onBlueprint: p.stationPrefs == null ? drawn(pl.layout) : null });
      if (issues.length) return false;
      const check = checkPlanBlueprint(str, calc, p, pl.layout);
      if (!check.ok) return false;
      if (p.stationPrefs == null) checked = { str, issues, check, parts };
      return true;
    };
    const stopAt = Date.now() + effort.untilTarget.maxMs - (plan.ms ?? 0);
    // 太高的留给叠带、同一轮的备选或限高重排，别先换种子丢了备选。
    for (let k = 1; k <= CHECK_RETRIES && plan.targetMet && !(blueprintSize(plan.layout).height > MOST_ROWS) && !blueprintOk(plan) && stopAt - Date.now() > CHECK_REMAIN_MS; k++) {
      try {
        // 重排只能用总时限剩下的时间（不然每次重排又领一份完整的时限）
        const again = await once({ ...options, seed: (options.seed ?? SEARCH_SEED) + CHECK_SEED_STEP * k, untilTarget: { ...options.untilTarget, maxMs: Math.max(0, stopAt - Date.now()) } });
        if (again.targetMet) plan = keepResume(again, { ...again, ms: (plan.ms ?? 0) + (again.ms ?? 0) });
      } catch {
        break;
      }
    }
  }
  // 口归一边排不成的（多是低配喷增产剂的）：换个种子再排一次；还不成就照原来的规矩排，也不强求横着：口散着、竖着都比排不成好
  let used = options;
  if (options.routeOptions.portSides) {
    const { portSides, entryWeight, ...loose } = options.routeOptions;
    const seed = (options.seed ?? 7) + 4099 * 5;
    for (const o of [{ ...options, seed }, { ...options, seed, routeOptions: loose, untilTarget: effort.untilTarget, aspectTarget: Number(p.aspect) || undefined }]) {
      if (plan.layout.feasible || cancelled.has(myId)) break;
      if (o.routeOptions.portSides && (plan.ms ?? 0) > SIDES_MS) continue;
      const again = await once(o).catch(() => null);
      if (!again) continue;
      const ms = (plan.ms ?? 0) + (again.ms ?? 0);
      if (again.layout.feasible) [plan, used] = [keepResume(again, { ...again, ms }), o];
      else plan.ms = ms;
    }
  }
  const d = describePlan(plan, calc, p, effort, helpers ? helpers.size : 1, checked, drawn(plan.layout));
  // 记住这一张，页面点「继续优化」时接着它搜（improve）；被取消、后来又开了别的一份的不记
  if (keep && !cancelled.has(myId) && hub.activeId === myId && canPlanMore(plan)) {
    plan.resume.options = used === options ? options : { ...options, routeOptions: used.routeOptions, aspectTarget: used.aspectTarget }; // 预检不通过换过种子，也从这次生成原定的种子和时限出发
    hub.lastLine = { id: myId, plan, calc, p, effort, d, n: 0 };
  }
  return d;
}
