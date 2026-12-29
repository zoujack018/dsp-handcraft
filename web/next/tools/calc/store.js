// 计算器存在浏览器里的两份，新旧两版读写同一份（同旧版 web/calc/calc.js 的「设置」那段）：
// dsq-calc-tabs 这一页的设置（写成 { tabs: [一页] }，旧版本的页面也读得懂；更早没分页的 dsq-calc-next 第一次打开时搬进来）；
// dsphc-tech 科技选项全站一份（传送带、四类设备、增产剂），蓝图生成器也读写，哪个页面改了别的页面马上跟着换
import { mergeGoals } from './engine.js';

const STORE = 'dsq-calc-tabs';
const OLD_STORE = 'dsq-calc-next';
const TECH = 'dsphc-tech';

/** 读这一页的设置：返回 { state, merged }（以前开过好几页的，别的页的目标并进第一页，merged 是并进来几页）；读不到返回 null */
export function restore(calc) {
  let pages = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    const old = saved ? null : JSON.parse(localStorage.getItem(OLD_STORE));
    if (saved && Array.isArray(saved.tabs)) pages = saved.tabs.filter((t) => t && t.state && Array.isArray(t.state.goals)).map((t) => calc.filled(t.state));
    else if (old && Array.isArray(old.goals)) pages = [calc.filled(old)];
  } catch {
    /* 隐私窗口、存储被禁用：照默认 */
  }
  if (!pages.length) return null;
  const state = pages[0];
  const goals = pages.flatMap((p) => p.goals);
  state.goals = mergeGoals(goals);
  // 旧档的功率、光子数没截成三位小数。同名目标合计后照旧清单取整。
  for (const g of state.goals) {
    const per = calc.energyPer(state, g.name);
    if (per && !goals.some((t) => t.name === g.name && t.n)) g.n = Math.max(1, Math.ceil(g.rate / per - 1e-6));
  }
  return { state, merged: Math.max(0, pages.length - 1) };
}

export function save(state) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ tabs: [{ id: 'default', name: '总页面', state }] }));
  } catch {
    /* 存不了就算了，页面照常用 */
  }
}

export function readTech() {
  try {
    const t = JSON.parse(localStorage.getItem(TECH));
    return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
  } catch {
    return {};
  }
}
export function writeTech(patch) {
  try {
    localStorage.setItem(TECH, JSON.stringify({ ...readTech(), ...patch }));
  } catch {
    /* 存不了就只管这一页 */
  }
}

/**
 * 别的页面改了全站科技选项（onTech(只有改了的那几项)）、别的标签页存了这一页的设置而这一页在后台（onState()）。
 * 同旧版：只换别人改的那几项，不再写回去；正看着的这一页不被别的标签页的设置打断
 */
export function watch({ onTech, onState }) {
  addEventListener('storage', (e) => {
    if (e.key === TECH) {
      let was = {};
      try {
        was = JSON.parse(e.oldValue) || {};
      } catch {
        /* 以前没有 */
      }
      const now = readTech();
      onTech(Object.fromEntries(Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k])).map((k) => [k, now[k]])));
    } else if (e.key === STORE && document.hidden) onState();
  });
}
