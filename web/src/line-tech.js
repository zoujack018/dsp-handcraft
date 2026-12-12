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

export const starterMachines = (p) => !p.station && (!p.power || p.power === 'tesla') && String(p.smelter) === '2302' && String(p.assembler) === '2303' && !sprayOf(p).level;

// 低科技预设及同等设备的自选组合。只放宽带速和普通分拣器档位，升降、叠货解锁条件不变。
export function economyOf(p) {
  return Number(p.chemical) === 2309 && Number(p.lab) === 2901 && [2011, 2012, 2013].includes(Number(p.sorter)) && starterMachines(p);
}
