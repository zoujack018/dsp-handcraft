// 切块拼成的大图（后台 worker/big.js 的 bigRun，结果里带 mosaic）在页面上写的几句：太大的弹窗里、图下面「检查」里。新旧两版页面以后共用；画法在 big-sheet.js
import { smallRate } from './extra-note.js';

/** 东西多的先列这么几样，剩下的收起来 */
const LISTED = 4;

/** 差哪样设置（worker/planet.js 的 bigReason）接在「这么大的产线」「全球的产线」后面，写成一句玩家看得懂的话；切块是我们自己的说法，不上页面 */
export const needSay = (what, why) => (/^要/.test(why) ? `${what}${why}` : /排不了。$/.test(why) ? `${what}，${why}` : why);
/** 太大的弹窗里写一句要换哪样设置才排得了；big 是预告里的那一项（worker/big.js 的 bigForecast），切得成、没有这一项的不写 */
export const cutPlan = (big) => (big?.why ? needSay('这么大的产线', `${big.why.replace(/。$/, '')}。`) : '');

/** 高纬度的：跨线的写贴在哪条线上，一条带就够的写贴在哪两条线之间 */
const highNotes = (m) => (m.north ? [`<li>线南 ${m.w}×${m.south}，线北 ${m.north}×${m.h - m.south}。</li>`, '<li>贴的时候吸到 46.8° 线上，别转方向。</li>'] : [`<li>整张 ${m.w} 列 × ${m.h} 行。</li>`, '<li>贴在 28.8° 到 46.8° 之间，别转方向。</li>']);

/** 「检查」里的几条（<li>）。fmt、esc：那一版页面写数、写字的办法 */
export function mosaicNotes(m, { fmt, esc }) {
  const li = [
    ...(m.short ?? []).map((x) => `<li class="err">${x.share > 0 ? `「${esc(x.name)}」这块只能产出要的 ${Math.floor(x.share * 100)}%。` : `「${esc(x.name)}」这块没试跑成，产量没核对。`}</li>`),
    `<li>${m.kinds} 种块，共 ${m.copies} 份。</li>`,
    ...(m.high ? highNotes(m) : [`<li>整张 ${m.w} 列 × ${m.h} 行。</li>`, '<li>只能贴在赤道附近，别转方向。</li>']),
  ];
  // spots：南北 7 个位置里几个贴得下（世界格的竖线每隔几行错开一次，站和机器可能刚好压上）
  if (!m.high && m.spots < 7) li.push('<li>贴不下就往南或往北挪 5 行。</li>');
  if (m.between.length) {
    const row = (x) => `<li>${esc(x.name)} ${fmt(Math.min(x.need, x.supply))}/分</li>`; // 只写图里自己做、自己用的那部分
    const shown = m.between.length > LISTED + 1 ? LISTED : m.between.length; // 只多一样就不收了
    const more = m.between.slice(shown);
    li.push(`<li>块之间靠物流站运：<ul>${m.between.slice(0, shown).map(row).join('')}</ul>${more.length ? `<details><summary>还有 ${more.length} 样</summary><ul>${more.map(row).join('')}</ul></details>` : ''}</li>`);
  }
  for (const x of m.between) if (x.supply < 0.99 * x.need) li.push(`<li>${esc(x.name)}还要从外面送 ${fmt(x.need - x.supply)}/分。</li>`);
  for (const x of m.spill ?? []) li.push(`<li>多出${esc(x.name)} ${x.extra ? smallRate(x.rate, fmt) : fmt(x.rate)}/分，要运走，不然会堵。</li>`);
  if (m.dry?.length) li.push(`<li>物流站 ${m.dry.join('、')} 接不上翘曲器带，也没有空格存翘曲器。</li>`);
  li.push('<li>运输机、运输船的科技要高，不然料送不够。</li>');
  return li;
}

/**
 * 「接口」里的几条（<li>）：一种块贴好几份，存的东西一样的站并成一条，写几座。
 * storageOf(站)：这座站存什么的那几个字；一样的字就是一样的站
 */
export function stationRows(cfgs, storageOf) {
  const same = new Map();
  cfgs.forEach((cfg, k) => {
    const s = storageOf(cfg);
    (same.get(s) ?? same.set(s, []).get(s)).push(k + 1);
  });
  return [...same].map(([s, at]) => (at.length > 1 ? `<li>${at.length} 座物流站：${s}</li>` : `<li>物流站 ${at[0]}：${s}</li>`));
}
