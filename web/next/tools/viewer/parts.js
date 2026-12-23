// 预览器页面上会变的几块（纯函数）：打包时画出没贴蓝图的样子，页面里贴了蓝图以后照同一份画（main.js）。
// d 是 engine.js 的 analyze 结果，没贴蓝图时是 null
import { html, raw } from '../../ui/html.js';
import { targetBlock, blockHead, kvList, rowList, stats, hotButton } from '../../ui/panel.js';
import { canvasBar } from '../../ui/canvas.js';
import { lineTable, letterLegend } from '../../ui/lines.js';
import { check as okMark } from '../../ui/glyphs.js';
import { num } from '../../lib/format.js';

export const TABS_ALL = ['all', '总览'];

export function outBlock(d) {
  if (!d) return '';
  if (!d.main) return targetBlock({ label: '产出', name: null, add: null, empty: d.model.machines.length ? '这张图不出东西' : '这张没有工厂' });
  if (d.outs.length > 1) return html`${blockHead({ title: '整线产出', note: '个 / 分钟' })}${rowList(d.outs)}<p class="vw-none-t bl">按上游供料算</p>`;
  const { name, count, full, rate } = d.main;
  const label = html`<span class="bl">整线产出</span><span class="bl">按上游供料算</span>`;
  const compare = count && num(full) !== num(rate)
    ? html`<span class="vw-full bl"><span class="bl">${num(count)} 台满速</span><span class="num bl">${num(full)}</span><span class="bl">个 / 分钟</span></span>` : '';
  const item = { ...d.main, atlas: name, name: html`<span class="bl">${name}</span>${compare}` };
  return targetBlock({ label, name: item, rate, pick: false, pm: false, add: null });
}

/** 这张蓝图：名字、游戏版本、长度；出好几样的另写一行 */
export const infoList = (d) => kvList(d ? [...d.info, ['建筑', `${num(d.total)} 个`], ...(d.power.charge ? [['站充电', `最多 ${d.power.charge}`]] : [])] : [['名字', '—'], ['游戏版本', '—'], ['长度', '—']]);
// 没有读数的线也保留图上的编号，不把它算进外供。
export function linesList(d) {
  if (!d) return '';
  const group = (source, title) => {
    const rows = d.lines.filter((r) => r.source === source);
    return rows.length ? html`${blockHead({ title, note: '个 / 分钟' })}${lineTable(rows)}` : '';
  };
  return html`${group('made', '线路 · 满速产量')}${group('input', '线路 · 需从外面送入')}${group('unknown', '线路')}${d.lines.length ? '' : html`<p class="vw-none-t bl">这张没有带子</p>`}${letterLegend(d.legend)}`;
}

/** 顶上一排：尺寸、工作用电、传送带、检查（检查画完再查，先写「查着」） */
export const statsOf = (d, checked = undefined) => {
  if (!d) return html`<div class="vw-none">${stats([['尺寸', '—'], ['工作用电', '—'], ['传送带', '—'], ['检查', '—']], { short: true })}</div>`;
  const bad = checked ? checked.filter((x) => x.count).length : 0;
  const ck = checked === undefined ? '查着' : checked === null ? '不查' : bad ? `${bad} 项没过` : '通过';
  return html`<div class="${bad ? 'vw-bad' : ''}">${stats([['尺寸', `${d.size[0]}×${d.size[1]}`, '格'], ['工作用电', d.power.value, d.power.unit], ['传送带', num(d.model.stats.belts), '格'], ['检查', ck]], { short: true })}</div>`;
};

/** 底栏：总览、每一层（L1…），用电分布，缩放；没贴蓝图时都点不了 */
export const barOf = (d, active = 'all', power = false) => canvasBar({ tabs: [TABS_ALL, ...(d ? d.model.floors.filter((f) => f.cells.size).map((f) => [String(f.z + 1), `L${f.z + 1}`]) : [])], active, extra: [['extra', '用电分布', power]], disabled: !d, copyImage: true });

/** 复制蓝图（每页唯一的橙色）：没贴蓝图时点不了 */
export const hotOf = (d) => hotButton({ title: '复制蓝图', sub: d ? '换过型号，就复制换好的' : '', act: 'copy', glyph: 'copy', disabled: !d });

/** 要送进来的原料 */
export const rawList = (d) => (d ? (d.inputs.length ? html`${rowList(d.inputs)}<p class="vw-none-t bl">按整线产出算，未计运输限制</p>` : html`<p class="vw-none-t bl">不用从外面送</p>`) : '');

/** 科技选项：蓝图里每种建筑几座；能换等级的带小箭头（canChange 照 tiers.js 的 FAMILY_OF） */
/** 科技选项：每种建筑一行（能换的带小箭头）；extra 另加的几行（增产剂：[{ name, grid, key: 'spray' }, 'Mk.III 增产']） */
export const techList = (d, canChange, extra = []) => (d ? rowList([...d.list.map((x) => [{ ...x.item, key: x.id }, x.n]), ...extra], { pick: (r) => canChange(r.key), act: 'tier' }) : '');
export const techHead = (d) => blockHead({ title: '科技选项', note: d ? '调整' : '', act: d ? 'tune' : '', chev: !!d });

/** 检查：两项一行，过了的打勾，没过的写几处；跨好几条纬度带的不查 */
export const checkHead = (checked) => blockHead({ title: '检查', note: checked ? (checked.every((x) => !x.count) ? `${checked.length} 项都没问题` : `${checked.filter((x) => x.count).length} 项没过`) : '' });
export const checksOf = (checked) => {
  if (checked === undefined) return '';
  if (checked === null) return html`<p class="vw-none-t bl">跨好几条纬度带的蓝图，不查</p>`;
  const rows = checked.map((x) => [x]); // 一项一行（独立评审：两列挤在 240 宽里）
  return html`<div class="nx-checks vw-checks1">${rows.map((pair) => html`<div class="nx-chiprow">${pair.map((x) => (x.count
    ? html`<div class="nx-check bad"><i class="nx-xmark" aria-hidden="true"></i><span class="bl">${x.bad} ${x.count} 处</span></div>`
    : html`<div class="nx-check">${okMark()}<span class="bl">${x.name}</span></div>`))}</div>`)}</div>`;
};

/** 画布中间的一段话：没贴蓝图时教怎么用，解不开时说为什么；example 给了就带「先看一张示例」 */
export const msg = ([title, sub], { example = false, retry = '' } = {}) => html`<div class="vw-msg" role="status"><p class="vw-msg-t">${title}</p>${sub ? html`<p class="vw-msg-s">${sub}</p>` : ''}${retry || example ? html`<button class="vw-try" type="button" data-act="${retry || 'example'}">${retry === 'open' ? '请重新打开文件' : retry ? '重试' : '先看一张示例'}</button>` : ''}</div>`;
export const EMPTY = [raw('<span class="vw-dk">把蓝图字符串贴到左下角</span><span class="vw-pk">把蓝图字符串贴到下面</span>')];
