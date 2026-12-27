// 物流站的详情（样图 12「点物流站」）：生成器、预览器共用。几个格子照旧版（游戏面板：上限滑条、本地 / 星际色块）、站的设置一项一行，
// 能改的值下面一道虚线（data-act：st-role 点一下换、st-set 出菜单、st-flag 开关；上限拖滑条，stationSliders 接），改了怎么写进蓝图由各页自己管
import { html, raw } from './html.js';
import { icon } from './icon.js';
import { cross } from './glyphs.js';
import { num } from '../lib/format.js';

// ---------- 上面一行标题和 ×，下面一样一行 ----------
export const detailHead = (title, sub = '', pic = '') => html`<header class="gn-pw-h">${pic}<h2 class="gn-pw-t bl">${title}</h2>${sub ? html`<span class="gn-pw-s bl">${sub}</span>` : ''}<button class="gn-pw-x" type="button" data-act="side-close" aria-label="收起">${cross()}</button></header>`;
export const sec = (title, note = '') => html`<h3 class="gn-pw-sec gn-dt-sec bl"><span>${title}</span>${note ? html`<span class="gn-dt-note">${note}</span>` : ''}</h3>`;
export const kv = (k, v, unit = '', attrs = '') => html`<li class="gn-dt-kv"><span class="gn-dt-k bl">${k}</span><span class="gn-dt-v bl"${raw(attrs)}>${v}${unit ? html`<span class="gn-dt-u">${unit}</span>` : ''}</span></li>`;
export const CN = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];

/** 物流站的角色：游戏里 0 仓储、1 供应、2 需求。点一下换：仓储 → 供应 → 需求（同旧版） */
export const ROLE = ['存', '供', '要'];
export const ROLE_NAMES = ['仓储', '供应', '需求'];
/** 站的设置一项一行：键、名字、怎么写、单位、点了出哪几档（行星内站没有带 ils 的几项） */
export const STATION_SETS = [
  { k: 'workEnergyPerTick', name: '最大充能功率', unit: 'MW', opts: { ils: [30, 60, 120, 200, 300], pls: [6, 15, 30, 60] } },
  { k: 'tripRangeOfDrones', name: '运输机最远', unit: '°', opts: [20, 45, 90, 135, 180] },
  { k: 'tripRangeOfShips', name: '运输船最远', unit: 'ly', ils: true, opts: [1, 5, 10, 20, 40, 60, 10000], show: (v) => (v > 60 ? '不限' : v) },
  { k: 'warpEnableDistance', name: '多远才开曲速', unit: 'AU', ils: true, opts: [0.5, 2, 5, 12, 30, 60] },
  { k: 'deliveryAmountOfDrones', name: '运输机起送', unit: '%', opts: [1, 10, 25, 50, 100] },
  { k: 'deliveryAmountOfShips', name: '运输船起送', unit: '%', ils: true, opts: [1, 10, 25, 50, 100] },
];
export const STATION_FLAGS = [
  { k: 'includeOrbitCollector', name: '轨道采集器', on: '用', off: '不用' },
  { k: 'warperNecessary', name: '没翘曲器不出门', on: '开', off: '关' },
];
/** 一格的上限点了出哪几档（星际站一格基础 10,000、行星内 5,000；现在的数不在里面的也放进去） */
export const capOptions = (type, now) => [...new Set([...(type === 2103 ? [500, 1000, 2000, 5000] : [1000, 2000, 5000, 10000]), now])].sort((a, b) => a - b);

/**
 * 点物流站（样图 12 左）：第 k 座站（T k+1）。cfg 是引擎回的 stationCfg（storage 每格 { itemId, localRole, remoteRole, max }，
 * slots 每个口 { dir 1 出 2 进, storageIdx }，pilerCount，set 整站设置）。角色、上限、设置下面一道虚线，点了能改
 */
export function stationDetail(cfg, k, nameOf, { setsNote = '整张图一起改', foot = '改了就写进蓝图，以后生成的也照这样', more = '' } = {}) {
  const pls = cfg.type === 2103;
  const ports = (i) => {
    const list = cfg.slots.filter((sl) => sl.dir && sl.storageIdx === i + 1);
    if (!list.length) return '没接带子';
    return `${list.length} 个口${list.every((sl) => sl.dir === 1) ? '出站' : list.every((sl) => sl.dir === 2) ? '进站' : '进出'}`;
  };
  // 一格一行，照旧版（游戏里物流站面板）：左边色条跟星际那头（行星内站跟本地），上限下面一根滑条（整百），右边本地 / 星际两个色块，点一下换（用户 12/25「改成和游戏画面老版本的设置一样」）
  const role = (x, key, side) => html`<button class="gn-st-role r${x[key] ?? 0}" type="button" data-act="st-role" data-i="${x.i}" data-k="${key}" title="点一下换：供应 → 需求 → 仓储">${side}${ROLE_NAMES[x[key]] ?? '仓储'}</button>`;
  const top = pls ? 5000 : 10000; // 一格的基础容量；比它大的滑条放宽到两倍（同旧版）
  const rows = cfg.storage.map((x, i) => {
    if (!(x.itemId > 0)) return html`<li class="gn-st-row is-empty"><span class="gn-st-hole"></span><span class="gn-st-empty bl">空栏位</span></li>`;
    const name = nameOf(x.itemId), cap = Math.max(top, x.max > top ? top * 2 : 0), xi = { ...x, i };
    return html`<li class="gn-st-row r${pls ? x.localRole : x.remoteRole}">${icon({ name })}<span class="gn-st-mid"><span class="gn-st-name"><b class="bl">${name}</b><small class="bl">${ports(i)}</small></span><span class="gn-st-cap bl">上限 <b class="num" data-cap="${i}">${num(x.max)}</b></span><input class="gn-st-slider" type="range" min="0" max="${cap}" step="100" value="${x.max}" data-i="${i}" aria-label="${name}上限" style="--p:${+((x.max / cap) * 100).toFixed(2)}%"></span><span class="gn-st-btns">${role(xi, 'localRole', '本地')}${pls ? '' : role(xi, 'remoteRole', '星际')}</span></li>`;
  });
  const set = cfg.set ?? {};
  const sets = STATION_SETS.filter((d) => set[d.k] != null && !(pls && d.ils)).map((d) => {
    const v = set[d.k], shown = d.show ? d.show(v) : num(v, 1);
    return kv(d.name, html`<button class="gn-edit num" type="button" data-act="st-set" data-k="${d.k}">${shown}</button>`, typeof shown === 'number' || /^[\d.,]+$/.test(String(shown)) ? d.unit : '');
  });
  const flags = pls ? [] : STATION_FLAGS.filter((d) => set[d.k] != null).map((d) => kv(d.name, html`<button class="gn-edit" type="button" data-act="st-flag" data-k="${d.k}">${set[d.k] ? d.on : d.off}</button>`));
  return html`<section class="gn-pw gn-dt">${detailHead(`物流站 T${k + 1}`, pls ? '行星内' : '星际')}
${sec(`${CN[cfg.storage.length] ?? `${cfg.storage.length} `}个格子`)}<ul class="gn-st-rows">${rows}</ul>
${sec('站的设置', setsNote)}<ul class="gn-dt-kvs">${sets}${flags}${kv('出货叠几层', num(cfg.pilerCount || 1), '层')}</ul>${more}
<p class="gn-pw-f bl">${foot}</p></section>`;
}

/**
 * 上限滑条（同旧版）：拖的时候数字跟着变、滑条填色，松手才算改（commit(第几格, 新上限)）。root 只接一次，里面换几次都行
 */
export function stationSliders(root, commit) {
  const sync = (el) => {
    el.style.setProperty('--p', `${+((el.value / el.max) * 100).toFixed(2)}%`);
    const b = el.closest('.gn-st-row')?.querySelector('[data-cap]');
    if (b) b.textContent = num(Number(el.value));
  };
  root.addEventListener('input', (e) => { if (e.target.classList?.contains('gn-st-slider')) sync(e.target); });
  root.addEventListener('change', (e) => { if (e.target.classList?.contains('gn-st-slider')) commit(Number(e.target.dataset.i), Number(e.target.value)); });
}
