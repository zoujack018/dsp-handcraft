// 仅供独立实验进程在两题之间调用，每个 JS 线程各一份。页面没有写入口。
import * as base from './tuning.js';
export * from './tuning.js';

export let ROUND_LANES = base.ROUND_LANES;
export let FINISH_COUNT = base.FINISH_COUNT;
export let ATTACH_TRIES = base.ATTACH_TRIES;
export let SPRAY_PLAN = base.SPRAY_PLAN;
export let TRY_AREA = base.TRY_AREA;
export let SPLIT_AREA = base.SPLIT_AREA;
export let RELAY = base.RELAY;
export let CROSS_RELAY = base.CROSS_RELAY;
export let HANDOFF = base.HANDOFF;
export let EFFORT = base.EFFORT;
export let NORMAL_EQUATOR = base.NORMAL_EQUATOR;
export let BLOCK_EFFORT = base.BLOCK_EFFORT;
export let BLOCK_STOP = base.BLOCK_STOP;
export let RUNNERS = base.RUNNERS;
export let RUNNER_MAX = base.RUNNER_MAX;
export let RETRY_MIN_MS = base.RETRY_MIN_MS;
export let RETRY_MAX_MS = base.RETRY_MAX_MS;
export let RETRY_FACTOR = base.RETRY_FACTOR;
export let RETRY_HARD = base.RETRY_HARD;
export let TURN_MOST = base.TURN_MOST;
export let TURNS = base.TURNS;
export let SIDES_MS = base.SIDES_MS;
export let SIDES_WAIT = base.SIDES_WAIT;
export let CHECK_RETRIES = base.CHECK_RETRIES;
export let BLOCK_ROUNDS = base.BLOCK_ROUNDS;
export let BLOCK_SHAPES_MIN = base.BLOCK_SHAPES_MIN;
export let BIG_LANES = base.BIG_LANES;
export let BIG_PACKS = base.BIG_PACKS;
export let CROSS_PACKS = base.CROSS_PACKS;
export let BIG_TRIES = base.BIG_TRIES;
export let BIG_SPOTS = base.BIG_SPOTS;
export let HALVES = base.HALVES;
export let HALVE_FROM = base.HALVE_FROM;
export let FOLD_OTHERS = base.FOLD_OTHERS;
export let FOLD_AGAIN_FACTOR = base.FOLD_AGAIN_FACTOR;
export let FOLD_GRACE = base.FOLD_GRACE;
export let FOLD_MANY_AFTER = base.FOLD_MANY_AFTER;
export let FOLD_MANY_LATE = base.FOLD_MANY_LATE;
export let FOLD_MANY_SPARE = base.FOLD_MANY_SPARE;
export let FOLD_MANY_GRACE = base.FOLD_MANY_GRACE;
export let FOLD_MANY_MIN_MS = base.FOLD_MANY_MIN_MS;
export let FOLD_SOON_FACTOR = base.FOLD_SOON_FACTOR;
export let FOLD_SOON_MIN_MS = base.FOLD_SOON_MIN_MS;
export let FOLD_SOON_MAX_MS = base.FOLD_SOON_MAX_MS;
export let FOLD_LATE_PER_CELL = base.FOLD_LATE_PER_CELL;
export let FOLD_LATE_MAX_MS = base.FOLD_LATE_MAX_MS;
export let FOLD_MS_MIN = base.FOLD_MS_MIN;
export let FOLD_MS_MAX = base.FOLD_MS_MAX;
export let FOLD_MS_FACTOR = base.FOLD_MS_FACTOR;
export let FOLD_AFTER = base.FOLD_AFTER;
export let FOLD_TRIES = base.FOLD_TRIES;
export let FOLD_LOWER_TRIES = base.FOLD_LOWER_TRIES;
export let FOLD_NARROW_TRIES = base.FOLD_NARROW_TRIES;
export let FOLD_NEARLY = base.FOLD_NEARLY;
export let FOLD_QUICK = base.FOLD_QUICK;
export let FOLD_FULL = base.FOLD_FULL;
export let FOLD_ROUNDS = base.FOLD_ROUNDS;
export let FOLD_REFUSALS = base.FOLD_REFUSALS;
export let FOLD_GATHER_TIME = base.FOLD_GATHER_TIME;
export let FOLD_GATHER_LEAST = base.FOLD_GATHER_LEAST;
export let FOLD_WORK_MIN = base.FOLD_WORK_MIN;
export let FOLD_WORK_MAX = base.FOLD_WORK_MAX;
export let FOLD_WORK_AREA = base.FOLD_WORK_AREA;
export let CROSS_AIM_ROUNDS = base.CROSS_AIM_ROUNDS;
export let CROSS_REFINE = base.CROSS_REFINE;
export let CROSS_SLACK_MIN = base.CROSS_SLACK_MIN;
export let CROSS_SLACK_MAX = base.CROSS_SLACK_MAX;
export let CROSS_WORTH = base.CROSS_WORTH;
export let CROSS_FREE_STATIONS = base.CROSS_FREE_STATIONS;
export let CROSS_EVEN = base.CROSS_EVEN;
export let CROSS_HALVES_AT = base.CROSS_HALVES_AT;
export let CROSS_HALVES_GROUPS = base.CROSS_HALVES_GROUPS;
export let CROSS_STARVED_ROUNDS = base.CROSS_STARVED_ROUNDS;

export let foldTimeScale = 1;
export let trackFoldRanks = false;

// 只列调用时读取的绑定。启动时已缓存的常数、几何边界、试跑合格线和玩家预设不在这里。
// TRY_AREA 和五个叠带镜像值由 race/host.mjs 同步给调参用的 WASM，普通 sweep 仍禁止设置它们。
const whole = new Set([
  'ROUND_LANES', 'SPRAY_PLAN', 'ATTACH_TRIES', 'FINISH_COUNT', 'TRY_AREA', 'HANDOFF.skeletons',
  'RELAY.after', 'RELAY.give', 'RELAY.long', 'RELAY.wait', 'RELAY.lanes', 'RELAY.quit', 'RELAY.pile',
  'CROSS_RELAY.after', 'CROSS_RELAY.give', 'CROSS_RELAY.long', 'CROSS_RELAY.lanes', 'CROSS_RELAY.quit',
  'NORMAL_EQUATOR.bigIters', 'BLOCK_EFFORT.E.iterations', 'BLOCK_EFFORT.E.bigIters', 'BLOCK_STOP.maxSegments',
  'RUNNERS', 'TURN_MOST', 'TURNS', 'SIDES_WAIT', 'CHECK_RETRIES',
  'BLOCK_ROUNDS', 'BLOCK_SHAPES_MIN', 'BIG_LANES', 'BIG_PACKS', 'CROSS_PACKS', 'BIG_TRIES', 'BIG_SPOTS', 'HALVES', 'HALVE_FROM',
  'FOLD_OTHERS', 'FOLD_TRIES', 'FOLD_LOWER_TRIES', 'FOLD_NARROW_TRIES', 'FOLD_NEARLY',
  'FOLD_ROUNDS', 'FOLD_REFUSALS', 'FOLD_WORK_AREA',
  'CROSS_AIM_ROUNDS', 'CROSS_REFINE', 'CROSS_FREE_STATIONS', 'CROSS_HALVES_GROUPS', 'CROSS_STARVED_ROUNDS',
  'EFFORT.quick.iterations', 'EFFORT.quick.bigIters', 'EFFORT.quick.restarts', 'EFFORT.quick.retries',
  'EFFORT.normal.iterations', 'EFFORT.normal.bigIters', 'EFFORT.normal.restarts', 'EFFORT.normal.retries',
  'EFFORT.fine.iterations', 'EFFORT.fine.bigIters', 'EFFORT.fine.restarts', 'EFFORT.fine.retries',
]);
const fraction = new Set([
  'RELAY.first', 'RELAY.hard', 'RELAY.steps', 'CROSS_RELAY.hard', 'CROSS_RELAY.steps',
  'FOLD_QUICK.walk', 'FOLD_FULL.walk', 'FOLD_QUICK.near', 'FOLD_FULL.near', 'FOLD_GATHER_TIME', 'FOLD_AFTER', 'CROSS_WORTH',
]);
const zero = new Set([
  'FOLD_OTHERS', 'FOLD_GRACE', 'FOLD_AGAIN_FACTOR', 'SPRAY_PLAN', 'ATTACH_TRIES', 'RUNNERS', 'CHECK_RETRIES', 'HALVES',
  'FOLD_MANY_AFTER', 'FOLD_MANY_LATE', 'FOLD_MANY_SPARE', 'FOLD_MANY_GRACE',
  'EFFORT.quick.retries', 'EFFORT.normal.retries', 'EFFORT.fine.retries',
]);
const numbers = new Set([
  'RELAY.push', 'CROSS_RELAY.push', 'BLOCK_STOP.maxMs',
  'RUNNER_MAX', 'RETRY_MIN_MS', 'RETRY_MAX_MS', 'RETRY_FACTOR', 'RETRY_HARD', 'SIDES_MS',
  'FOLD_AGAIN_FACTOR', 'FOLD_GRACE', 'FOLD_MANY_AFTER', 'FOLD_MANY_LATE', 'FOLD_MANY_SPARE',
  'FOLD_MANY_GRACE', 'FOLD_MANY_MIN_MS', 'FOLD_SOON_FACTOR', 'FOLD_SOON_MIN_MS', 'FOLD_SOON_MAX_MS',
  'FOLD_LATE_PER_CELL', 'FOLD_LATE_MAX_MS', 'FOLD_MS_MIN', 'FOLD_MS_MAX', 'FOLD_MS_FACTOR',
  'FOLD_FULL.tries', 'FOLD_QUICK.tries', 'FOLD_GATHER_LEAST', 'FOLD_WORK_MIN', 'FOLD_WORK_MAX',
  'CROSS_SLACK_MIN', 'CROSS_SLACK_MAX', 'CROSS_EVEN', 'CROSS_HALVES_AT',
]);
export const canTuneLive = (key) => whole.has(key) || fraction.has(key) || numbers.has(key);
export const liveKeys = () => [...whole, ...fraction, ...numbers];

// 构造一份完整的候选表。校验、批量实验预检不写当前线程的配置。
export function trialTable(changes = {}) {
  const c = Object.fromEntries(Object.entries(changes));
  const next = { ...base };
  for (const [key, value] of Object.entries(c)) {
    if (!canTuneLive(key)) throw Error('未支持运行时参数 ' + key);
    if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER || (value === 0 && !zero.has(key)) ||
        (whole.has(key) && !Number.isSafeInteger(value)) || (fraction.has(key) && value > 1)) {
      throw Error('无效运行时参数 ' + key);
    }
    // 仅复制修改路径，未变的对象继续用默认表。共享档位的继承关系在下方恢复。
    const parts = key.split('.');
    const field = parts.pop();
    let parent = next;
    for (const part of parts) {
      parent[part] = { ...parent[part] };
      parent = parent[part];
    }
    parent[field] = value;
  }
  for (const [lo, hi] of [['FOLD_SOON_MIN_MS','FOLD_SOON_MAX_MS'], ['FOLD_MS_MIN','FOLD_MS_MAX'],
    ['FOLD_WORK_MIN','FOLD_WORK_MAX'], ['RETRY_MIN_MS','RETRY_MAX_MS'], ['CROSS_SLACK_MIN','CROSS_SLACK_MAX']]) {
    if (next[lo] > next[hi]) throw Error(lo + ' 不能超过 ' + hi);
  }
  if (c.TRY_AREA != null) next.SPLIT_AREA = Math.min(next.TRY_AREA, base.SPLIT_AREA);
  if (next.RELAY !== base.RELAY) next.HANDOFF = { ...next.HANDOFF, relay: next.RELAY };
  if (next.HANDOFF !== base.HANDOFF || c.FINISH_COUNT != null) {
    const common = { ...next.HANDOFF, ...(c.FINISH_COUNT != null && { finishCount: c.FINISH_COUNT }) };
    next.EFFORT = Object.fromEntries(Object.entries(next.EFFORT).map(([k, tier]) => [k, { ...tier, ...common }]));
  }
  if (next.EFFORT.normal !== base.EFFORT.normal) {
    next.NORMAL_EQUATOR = { ...next.EFFORT.normal, bigIters: next.NORMAL_EQUATOR.bigIters };
  }
  const { normal, fine } = next.BLOCK_EFFORT;
  if (normal !== next.NORMAL_EQUATOR || fine !== next.EFFORT.fine) {
    const { iterations, bigIters } = next.BLOCK_EFFORT.E;
    next.BLOCK_EFFORT = { normal: next.NORMAL_EQUATOR, fine: next.EFFORT.fine,
      E: fine === next.EFFORT.fine ? next.BLOCK_EFFORT.E : { ...next.EFFORT.fine, iterations, bigIters } };
  }
  return next;
}

export function setTrial(changes = {}, { foldTime = 1, ranks = false } = {}) {
  if (!Number.isFinite(foldTime) || foldTime <= 0) throw Error('无效叠带时限倍率');
  const next = trialTable(changes);
  foldTimeScale = foldTime;
  trackFoldRanks = ranks === true;
  ({
    ROUND_LANES, FINISH_COUNT, ATTACH_TRIES, SPRAY_PLAN, TRY_AREA, SPLIT_AREA,
    RELAY, CROSS_RELAY, HANDOFF, EFFORT, NORMAL_EQUATOR, BLOCK_EFFORT, BLOCK_STOP,
    RUNNERS, RUNNER_MAX, RETRY_MIN_MS, RETRY_MAX_MS, RETRY_FACTOR, RETRY_HARD,
    TURN_MOST, TURNS, SIDES_MS, SIDES_WAIT, CHECK_RETRIES,
    BLOCK_ROUNDS, BLOCK_SHAPES_MIN, BIG_LANES, BIG_PACKS, CROSS_PACKS, BIG_TRIES, BIG_SPOTS, HALVES, HALVE_FROM,
    FOLD_OTHERS, FOLD_AGAIN_FACTOR, FOLD_GRACE, FOLD_MANY_AFTER, FOLD_MANY_LATE, FOLD_MANY_SPARE,
    FOLD_MANY_GRACE, FOLD_MANY_MIN_MS, FOLD_SOON_FACTOR, FOLD_SOON_MIN_MS, FOLD_SOON_MAX_MS,
    FOLD_LATE_PER_CELL, FOLD_LATE_MAX_MS, FOLD_MS_MIN, FOLD_MS_MAX, FOLD_MS_FACTOR,
    FOLD_AFTER, FOLD_TRIES, FOLD_LOWER_TRIES, FOLD_NARROW_TRIES, FOLD_NEARLY,
    FOLD_QUICK, FOLD_FULL, FOLD_ROUNDS, FOLD_REFUSALS, FOLD_GATHER_TIME, FOLD_GATHER_LEAST,
    FOLD_WORK_MIN, FOLD_WORK_MAX, FOLD_WORK_AREA,
    CROSS_AIM_ROUNDS, CROSS_REFINE, CROSS_SLACK_MIN, CROSS_SLACK_MAX, CROSS_WORTH,
    CROSS_FREE_STATIONS, CROSS_EVEN, CROSS_HALVES_AT, CROSS_HALVES_GROUPS, CROSS_STARVED_ROUNDS,
  } = next);
}
