// 出图后「检查」里的两种话，新旧两版页面共用：产不够的写实际能产多少（worker/judge.js 的 yieldGuard），多放了几台工厂（worker/goals.js 的 extraOf）
import { NONE, falls, thin } from './checks.js';

/** 用量太小，照常写一位小数会误报为零。 */
export const smallRate = (v, fmt) => v > 0 && v < 0.05 ? String(+v.toPrecision(2)) : fmt(v);
export const sprayText = (v, fmt) => v > 0 && v < 0.05 ? String(+v.toFixed(3) || +v.toPrecision(2)) : fmt(v);

/** 试跑过、产不够的那几种成品 [{ name, got, rate }]，got、rate 是写好的字。fmt：那一版页面写数的办法；写出来两个一样时都多写一位小数 */
export function shortNotes(d, fmt) {
  if (!falls(d) || d.mosaic) return []; // 大图是一块一块试跑的，哪块不够各写各的（mosaicLines、big-note.js）
  return d.flow.goals.filter((x) => x.short).map((x) => {
    const rate = fmt(x.rate), got = fmt(x.got), same = got === rate || Number(got) === Number(rate), two = (v) => String(+v.toFixed(2));
    return { name: x.name, rate: same ? two(x.rate) : rate, got: same || x.got < 1 ? two(x.got) : got };
  });
}

/** 没试跑成、排的时候又知道带子可能送不过来的：跨线图算出过线带不够的，一样一句（worker/cross.js 的 lack）；关了「冗余设计」的一句。试跑过的照试跑说 */
export const lackNotes = (d, fmt) => (!thin(d) ? [] : d.checks.carry.is === NONE ? ['可能不够，贴好后看一眼。'] : d.cross.lack.map((x) => `可能不够：有条送${x.name}的带子每分钟只够 ${fmt(x.can)} 个，要 ${fmt(x.need)} 个。`));

// sorterName：分拣器编号 → 名字

/** 图下面「检查」里的一句；没多放返回空 */
export function extraNote(extra, sorterName) {
  if (!(extra?.n > 0)) return '';
  if (!extra.sorter) return `为了产够，多放了 ${extra.n} 台工厂。`;
  return extra.tier ? `分拣器送得慢，多放了 ${extra.n} 台工厂。换${sorterName(extra.tier)}可以少放。` : `分拣器送得慢，多放了 ${extra.n} 台工厂。`;
}

/** 生成前预告里的一句：hint 是建议换哪档（calculate.js 的 sorterHint） */
export function extraAhead(extra, hint, sorterName) {
  if (extra?.n > 0 && extra.sorter) return extra.tier ? `分拣器送得慢，会多放 ${extra.n} 台工厂。换${sorterName(extra.tier)}可以少放。` : `分拣器送得慢，会多放 ${extra.n} 台工厂。`;
  if (!hint) return '';
  return hint.tier ? `「${hint.item}」的分拣器运力不足，建议试用${sorterName(hint.tier)}。` : `「${hint.item}」的分拣器运力不足。`;
}

/** 新版底栏：同一句话，换哪档不写进句子里，后面跟一个点了就换的词；没有要说的 text 是空的 */
export function extraTip(extra, hint) {
  if (extra?.n > 0 && extra.sorter) return { text: `分拣器送得慢，会多放 ${extra.n} 台工厂。`, tier: extra.tier };
  return hint ? { text: `「${hint.item}」的分拣器运力不足。`, tier: hint.tier } : { text: '' };
}
