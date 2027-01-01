/**
 * 喷增产剂的等级和模式：页面已经把下拉里的 1/2/3（增产，旧设置照旧）和 1|speed 之类拆成 spray、sprayMode 两个字段；
 * 这里也认外部带过来的合写值。分馏阵列只看等级（它的分馏概率按等级算，和模式无关）。
 */
export function sprayOf(p) {
  const raw = String(p?.spray ?? '0');
  const bar = raw.indexOf('|');
  if (bar >= 0) return { level: Number(raw.slice(0, bar)) || 0, mode: raw.slice(bar + 1) === 'speed' ? 'speed' : 'extra' };
  const level = Number(raw) || 0;
  return { level, mode: level > 0 && p?.sprayMode === 'speed' ? 'speed' : 'extra' };
}

/** 逐道配方的喷法认哪几种（量产计算器每行的「增产 / 加速 / 无」） */
const PICKS = ['extra', 'speed', 'none'];
/**
 * 逐道配方的喷法 { 游戏配方 ID: 'extra' | 'speed' | 'none' }：量产计算器带过来的（handoff.js 的 sprayOf），认不出的项去掉，一项都没有给 null。
 * 后台线程用 recipeSprays：不喷增产剂时也给 null
 */
export function cleanSprayOf(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const out = {};
  for (const [k, v] of Object.entries(m)) if (Number.isInteger(Number(k)) && Number(k) > 0 && PICKS.includes(v)) out[Number(k)] = v;
  return Object.keys(out).length ? out : null;
}
export const recipeSprays = (p) => (sprayOf(p).level > 0 ? cleanSprayOf(p?.sprayOf) : null);

export const starterMachines = (p) => !p.station && (!p.power || p.power === 'tesla') && String(p.smelter) === '2302' && String(p.assembler) === '2303' && !sprayOf(p).level;

// 低科技预设及同等设备的自选组合，不看传送带、也放宽普通分拣器档位：收尾挑带子少的图，分拣器默认够用就换低一级。
export function economyOf(p) {
  return Number(p.chemical) === 2309 && Number(p.lab) === 2901 && [2011, 2012, 2013].includes(Number(p.sorter)) && starterMachines(p);
}
