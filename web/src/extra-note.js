// 出图后「检查」里的两种话，新旧两版页面共用：产不够的写实际能产多少（worker/judge.js 的 yieldGuard），多放了几台工厂（worker/goals.js 的 extraOf）

/** 产不够的那几种成品 [{ name, got, rate }]，got、rate 是写好的字。fmt：那一版页面写数的办法；写出来和要的一样时多写一位小数 */
export function shortNotes(flow, fmt) {
  if (flow?.ok !== false) return [];
  return flow.goals.filter((x) => x.short).map((x) => {
    const rate = fmt(x.rate);
    const got = fmt(x.got);
    return { name: x.name, rate, got: got === rate || Number(got) === Number(rate) || x.got < 1 ? String(+x.got.toFixed(2)) : got };
  });
}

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
  return hint ? `「${hint.item}」的分拣器运力不足，建议试用${sorterName(hint.tier)}。` : '';
}
