// 外部供应（用户 12/19 晚：不再单开一块，生成前直接摆在页面上）：画布里是工序图，右栏是珍奇和换配方；画好以后右栏去掉。
// 数是引擎的产线（chain：每样东西在不在线上、几台、每分钟多少，谁用谁），图怎么摆照两版共用的 web/src/ext-graph.js
//（分层、重心法排顺序、直角连线），这里只画新样子：原料在上、目标在最下面；虚线框是外面送来的，没有框的是矿；点中间产物设成 / 取消外部供应。
// 右栏：珍奇矿（开了用它的新配方）、当原矿的几样（有机晶体、氢、重氢、硫酸）、别的新配方，一样一行开 / 关。点了怎么改照旧版 app.js 的 setExt、setUses
import { html, raw } from '../../ui/html.js';
import { EMPTY, PREPARE, graphRetry } from './parts.js';
import { icon } from '../../ui/icon.js';
import { blockHead } from '../../ui/panel.js';
import { cross } from '../../ui/glyphs.js';
import { num } from '../../lib/format.js';
import { extGraph, layoutGraph, graphLinks, GRAPH } from '../../../src/ext-graph.js';
import { tr } from '../../ui/lang.js';
/** 卡片 76 宽、名字一行放得下约 66：外语按译名量，放不下的折两行、字小一号（用户 12/25：英文名被截成「Unipolar ...」）。汉字一个字宽 12，别的算 6.6 */
const longName = (name) => { let w = 0; for (const ch of tr(String(name))) w += ch.charCodeAt(0) > 0x2e80 ? 12 : 6.6; return w > 68; };

/** 卡片多大、间距（比旧版小：上面图标、下面名字和数） */
const O = { ...GRAPH, w: 76, h: 72, gap: 8, link: 44, pad: 24 };
/** 能点的卡片右上角的记号，鼠标指上去才出来（page.css 的 .gn-xm）：线上做的是红叉（点了去掉、改成外面送来），外面送来的是回转箭头（点了改回线上做） */
const MARK = {
  line: raw('<svg class="gn-xm" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7"/></svg>'),
  ext: raw('<svg class="gn-xm" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.54 8.5A4 4 0 1 0 3.17 3.67M3.17 1.27V3.67H5.57"/></svg>'),
};
/** 默认外部供应的那几样（有机晶体、氢、重氢）和硫酸：当原矿，开 / 关（同旧版 RAW_LIKE、AUTO_RAW） */
export const RAW_LIKE = [1117, 1120, 1121, 1116];
const AUTO_RAW = [1117, 1120, 1121];
const FRAC_RECIPE = 115;

/** 新配方分组（同旧版 recipeGroups）：用同一种珍奇矿的合成一组，别的一道配方一组 */
function recipeGroups(d) {
  const goals = new Set(d.goals.map((g) => g.id)), groups = new Map();
  for (const x of d.recipes || [])
    for (const a of x.alts) {
      if (a.id === FRAC_RECIPE && !goals.has(x.id)) continue;
      if (a.ore && !a.main) continue;
      const key = a.ore ? `ore${a.ore.id}` : `r${a.id}`;
      if (!groups.has(key)) groups.set(key, { ore: a.ore, icon: a.key, name: a.ore ? a.ore.name : a.name, line: a.line, uses: [] });
      groups.get(key).uses.push({ item: x.id, name: x.name, recipe: a.id, on: x.chosen === a.id });
    }
  return [...groups.values()];
}

/** 重氢选了分馏、又不是目标时，引擎也会把它当外部供应。 */
const fractionated = (st, id) => id === 1121 && Number(st.recipes[id]) === FRAC_RECIPE;
export function extOn(st, d, name, nameToId) {
  const id = nameToId(name);
  return st.ext.includes(name) || fractionated(st, id) || (AUTO_RAW.includes(id) && !st.rareOff.includes(id) && !!d?.autoExt?.includes(name));
}
/** 设成 / 取消外部供应；取消的是默认的那几样时记下关掉了（同旧版 setExt） */
export function setExt(st, name, on, nameToId) {
  const id = nameToId(name);
  st.ext = st.ext.filter((n) => n !== name);
  if (on) {
    st.ext.push(name);
    if (AUTO_RAW.includes(id)) st.rareOff = st.rareOff.filter((x) => x !== id);
  } else {
    if (fractionated(st, id)) delete st.recipes[id];
    if (AUTO_RAW.includes(id) && !st.rareOff.includes(id)) st.rareOff.push(id);
  }
}
/** 开 / 关一组新配方（同旧版 setUses）：uses 是「物品:配方,…」，关掉的是珍奇时记下，引擎不再默认开 */
export function setUses(st, uses, on, rare) {
  for (const [item, r] of uses.split(',').map((p) => p.split(':').map(Number))) {
    if (on) {
      st.recipes[item] = r;
      st.rareOff = st.rareOff.filter((x) => x !== item);
    } else {
      delete st.recipes[item];
      if (rare && !st.rareOff.includes(item)) st.rareOff.push(item);
    }
  }
}

/** 依赖图：卡片绝对定位、连线一张 SVG 垫在下面，整张上下翻（原料在上）。ink：生成中，整张先淡下去，再从左往右上墨（页面每帧改 --ink） */
function graphHtml(d, ink = false) {
  const G = extGraph(d), L = layoutGraph(G, O), H = L.height;
  const goals = new Set(d.goals.map((g) => g.id));
  const cards = G.nodes.map((u, k) => {
    const p = L.pos[k], y = H - p.y - O.h, goal = goals.has(u.id);
    const kind = goal ? 'goal' : u.state === 'raw' ? 'raw' : u.state === 'external' ? 'ext' : u.state === 'by' ? 'by' : 'line';
    const pick = kind === 'line' || kind === 'ext';
    const count = u.count && kind !== 'ext' && kind !== 'raw' ? html`<span class="gn-xn">${num(u.count)} 台</span>` : '';
    const inner = html`${icon({ name: u.name }, 24)}<span class="gn-xt${longName(u.name) ? ' two' : ''}">${u.name}</span><span class="gn-xr"><span class="num">${num(u.rate ?? 0)}</span>${count}</span>`;
    const style = `left:${p.x - O.w / 2}px;top:${y}px;width:${O.w}px;height:${O.h}px`;
    return pick ? html`<button class="gn-xc ${kind}" type="button" data-act="ext-pick" data-name="${u.name}" style="${style}" title="${kind === 'ext' ? '点了改回在这条线里做' : '点了改成从外面送来'}">${inner}${MARK[kind]}</button>`
      : html`<div class="gn-xc ${kind}" style="${style}">${inner}</div>`;
  });
  return html`<div class="gn-xg${ink ? ' ink' : ''}" style="width:${L.width}px;height:${H}px${ink ? ';--ink:0' : ''}"><svg class="gn-xl" width="${L.width}" height="${H}" aria-hidden="true"><g transform="translate(0 ${H}) scale(1 -1)">${raw(graphLinks(G, L, O))}</g></svg>${cards}</div>`;
}

/** 右栏：珍奇矿、当原矿的几样、别的新配方，一样一行开 / 关。一行就是一个按钮，点哪里都换成另一边，右边一个字亮、一个字暗（用户 12/19 深夜） */
function sideHtml(d, st, nameOf, tower) {
  // 同一种珍奇矿会合成一行。一塔一物先筛目标，开关才不会顺手改掉上游配方。
  const target = tower && st.targets.length === 1 ? st.targets[0].id : null;
  const groups = recipeGroups(tower ? { ...d, recipes: d.recipes?.filter((r) => r.id === target) } : d);
  const names = new Map([...d.goals, ...d.units].map((u) => [u.id, u.name]));
  const live = (id) => d.edges.filter((e) => e.from === id && e.state !== 'dropped').map((e) => names.get(e.to)).filter(Boolean);
  const row = (ic, name, sub, on, attrs) => html`<button class="gn-xs" type="button" role="switch" data-act="ext-flip" aria-checked="${on ? 'true' : 'false'}" data-on="${on ? '1' : '0'}" ${attrs}>${icon({ name: ic })}<span class="gn-xs-t"><span class="gn-xs-n bl">${name}</span><span class="gn-xs-s bl">${sub}</span></span><span class="gn-xs-v" aria-hidden="true"><span class="bl${on ? ' on' : ''}">开</span><span class="bl${on ? '' : ' on'}">关</span></span></button>`;
  const uses = (g) => g.uses.map((u) => `${u.item}:${u.recipe}`).join(',');
  const rare = groups.filter((g) => g.ore).map((g) => row(g.name, g.name, `做${[...new Set(g.uses.map((u) => u.name))].join('、')}`, g.uses.every((u) => u.on), html`data-uses="${uses(g)}" data-rare="1"`));
  const raws = tower ? [] : RAW_LIKE.map((id) => d.units.find((u) => u.id === id && u.state !== 'dropped')).filter(Boolean)
    .map((u) => row(u.name, u.name, u.state === 'external' ? '当原矿，从外面送来' : `在线上做${live(u.id).length ? `，给${live(u.id).join('、')}` : ''}`, u.state === 'external', html`data-ext="${u.name}"`));
  const alts = groups.filter((g) => !g.ore).map((g) => row(g.icon?.name ?? (g.icon?.id ? nameOf(g.icon.id) : g.name), g.name, g.line ?? '', g.uses.every((u) => u.on), html`data-uses="${uses(g)}"`));
  if (tower) return groups.length ? html`${blockHead({ title: '换配方' })}${rare}${alts}` : '';
  return html`${blockHead({ title: '珍奇', note: '有就打开，线短很多' })}${rare.length || raws.length ? html`${rare}${raws}` : html`<p class="gn-xs-none bl">这条线用不上珍奇</p>`}
${alts.length ? html`${blockHead({ title: '换配方' })}${alts}` : ''}`;
}

/** 生成前画布里的工序图：还在算时一行字，算不出时写为什么；ink 是生成中（从左往右上墨） */
export function extCanvas(d, { ink = false } = {}) {
  const msg = !d ? PREPARE : d.error ? graphRetry() : !d.goals?.length ? EMPTY : null;
  const body = msg ? html`<p class="gn-xmsg bl">${msg}</p>` : graphHtml(d, ink);
  return html`<div class="gn-xcv">${body}</div>`;
}

/** 生成前的右栏：珍奇、当原矿的几样、换配方，一样一行开 / 关 */
export function extSide(d, st, nameOf, { tower = false, fc = null } = {}) {
  if (tower) {
    const items = !fc?.error && fc?.supplied?.filter(Boolean);
    return html`<div class="nx-scroll">${items?.length ? html`${blockHead({ title: '物流站送来' })}
      ${items.map((name) => html`<div class="gn-supplied">${icon({ name })}<span>${name}</span></div>`)}` : ''}
      ${d?.goals?.length && !d.error ? sideHtml(d, st, nameOf, true) : ''}</div>`;
  }
  if (!d?.goals?.length || d.error) return html`<div class="nx-scroll"></div>`;
  return html`<div class="nx-scroll">${sideHtml(d, st, nameOf, false)}</div>`; // 「石墨烯会多出氢…」那句删掉（样图 v4，用户 12/25）
}
