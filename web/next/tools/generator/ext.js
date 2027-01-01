// 外部供应（用户 12/19 晚：不再单开一块，生成前直接摆在页面上）：画布里是工序图，右栏是珍奇和换配方；画好以后右栏去掉。
// 数是引擎的产线（chain：每样东西在不在线上、几台、每分钟多少，谁用谁），图怎么摆照两版共用的 web/src/ext-graph.js
//（分层、重心法排顺序、直角连线），这里只画新样子：原料在上、目标在最下面；虚线框是外面送来的；点中间产物设成 / 取消外部供应，矿和水这些原料也有框，点不掉。
// 右栏：珍奇矿（开了用它的新配方）、当原矿的几样（有机晶体、氢、重氢、硫酸）、别的新配方，一样一行开 / 关。点了怎么改照旧版 app.js 的 setExt、setUses
import { html, raw } from '../../ui/html.js';
import { EMPTY, PREPARE, graphRetry } from './parts.js';
import { icon } from '../../ui/icon.js';
import { blockHead } from '../../ui/panel.js';
import { cross } from '../../ui/glyphs.js';
import { num, rateText } from '../../lib/format.js';
import { extGraph, layoutGraph, graphLinks, GRAPH } from '../../../src/ext-graph.js';
import { ARRAY_RECIPES } from './consume.js';
import { tr } from '../../ui/lang.js';
/** 卡片 76 宽、名字一行放得下约 66：外语按译名量，放不下的折两行、字小一号（用户 12/25：英文名被截成「Unipolar ...」）。汉字一个字宽 12，别的算 6.6 */
const longName = (name) => { let w = 0; for (const ch of tr(String(name))) w += ch.charCodeAt(0) > 0x2e80 ? 12 : 6.6; return w > 68; };
/** 外语里最长那个词一行放不下就小一点（卡片里放字 72 宽，最小 7.5 号）：不从词中间断开 */
const wordSize = (name) => { const s = tr(String(name)); if (/[\u2e80-\ud7af]/.test(s)) return 0; const w = Math.max(...s.split(/[\s-]+/).map((x) => x.length)) * (/[\u0400-\u04ff]/.test(s) ? .67 : .58); return w * 10 > 72 ? Math.max(7.5, Math.floor(720 / w) / 10) : 0; };

/** 卡片多大、间距（比旧版小：上面图标、下面名字和数） */
const O = { ...GRAPH, w: 76, h: 72, gap: 8, link: 44, pad: 24 };
/** 宽屏的工序图尽量占满画布（用户 12/25「尽量非常非常满」）：四边只留 ROOM；卡片少的不撑满（同日「小的线……搞一个上限」），
 *  一张卡最高占画布的八分之一左右（画布高 ÷ TALL 倍）：照画布高定，大屏小屏看着一样。
 *  横着排（原料在左、成品在右）和竖着排都算一遍，放得更大的那种就用哪种，再把另一个方向多出来的地方匀给间距（最多到原来的 STRETCH 倍，两三张卡的图不拉到两头去） */
export const ROOM = 12, TALL = 600;
const FULL = { ...O, pad: 10 }, STRETCH = 1.8;
/** 这种排法整张放得下时是几倍；w、h 是图的宽高，room 是画布 */
export const fullZoom = (room, w, h) => Math.min(Math.max(1, room.h / TALL), (room.w - 2 * ROOM) / w, (room.h - 2 * ROOM) / h);
/** 连线在两层卡片正中间拐弯（用户 12/25「线中间来一点」）：layoutGraph 的横线贴着产物那头，这里挪到空当中间，同一层几根照旧隔 o.lane、整束居中 */
const midBars = (o, L) => {
  const tops = new Map(), lanes = new Map();
  for (const p of L.pos) { tops.set(p.level, p.y); lanes.set(p.level, Math.max(lanes.get(p.level) ?? 0, p.lane + 1)); }
  return { ...L, pos: L.pos.map((p) => (p.lane < 0 || !tops.has(p.level + 1) ? p : { ...p, bar: Math.round((p.y + o.h + tops.get(p.level + 1)) / 2 + o.lane * (p.lane - (lanes.get(p.level) - 1) / 2)) })) };
};
const laid = new WeakMap(); // 每张图横、竖两种各排一次：五十张卡的要三十毫秒，拉窗口时只重算倍数和间距
/** room：画布多大 { w, h }（窄屏不给，照旧竖着排）；was：这几样目标上一次怎么排的（'x' 横、'y' 竖）。改一样外供不要横竖来回翻，差不到两成就照旧 */
export function arrange(G, room = null, was = '') {
  if (!(room?.w > 0 && room?.h > 0)) return { flow: 'y', o: O, L: midBars(O, layoutGraph(G, O)) };
  if (!laid.has(G)) laid.set(G, [{ ...FULL, w: O.h, h: O.w }, FULL].map((o) => ({ o, L: layoutGraph(G, o) }))); // layoutGraph 是竖着排的：横着用时卡片的宽高对调
  const [x, y] = laid.get(G).map(({ o, L }, i) => {
    const flow = 'xy'[i];
    return { flow, o, L, z: fullZoom(room, ...(flow === 'x' ? [L.height, L.width] : [L.width, L.height])) };
  });
  const best = x.z >= y.z ? x : y, old = { x, y }[was], pick = old && old.z > best.z * 0.8 ? old : best;
  const { flow, o, L, z } = pick, side = flow === 'x' ? [room.h, room.w] : [room.w, room.h];
  const more = (full, len, card) => Math.max(1, Math.min(STRETCH, ((full - 2 * ROOM) / z - 2 * o.pad - card) / Math.max(1, len - 2 * o.pad - card)));
  const kx = more(side[0], L.width, o.w), ky = more(side[1], L.height, o.h), x0 = o.pad + o.w / 2;
  const pos = L.pos.map((p) => ({ ...p, x: Math.round(x0 + (p.x - x0) * kx), y: Math.round(o.pad + (p.y - o.pad) * ky) }));
  return { flow, o, L: midBars(o, { pos, width: Math.max(...pos.map((p) => p.x)) + x0, height: Math.max(...pos.map((p) => p.y)) + o.h + o.pad }) };
}
/** 能点的卡片右上角的记号，鼠标指上去才出来（page.css 的 .gn-xm）：线上做的是红叉（点了去掉、改成外面送来），外面送来的是回转箭头（点了改回线上做） */
const MARK = {
  line: raw('<svg class="gn-xm" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7"/></svg>'),
  ext: raw('<svg class="gn-xm" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.54 8.5A4 4 0 1 0 3.17 3.67M3.17 1.27V3.67H5.57"/></svg>'),
};
/** 默认外部供应的那几样（有机晶体、氢、重氢）和硫酸：当原矿，开 / 关（同旧版 RAW_LIKE、AUTO_RAW） */
export const RAW_LIKE = [1117, 1120, 1121, 1116];
const AUTO_RAW = RAW_LIKE; // 都默认从外面送来（用户 12/25；硫酸是新版才算上的，defaults.js 的 WITH_ACID）
const FRAC_RECIPE = 115;

/** 新配方分组（同旧版 recipeGroups）：用同一种珍奇矿的合成一组，别的一道配方一组 */
function recipeGroups(d) {
  const goals = new Set(d.goals.map((g) => g.id)), groups = new Map();
  for (const x of d.recipes || [])
    for (const a of x.alts) {
      if (a.id === FRAC_RECIPE && !goals.has(x.id)) continue;
      if (a.ore && !a.main) continue;
      if (ARRAY_RECIPES.has(a.id)) continue;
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

/** 依赖图：卡片绝对定位、连线一张 SVG 垫在下面。layoutGraph 成品在上：竖着时整张上下翻（原料在上），横着时转过来（原料在左）。ink：生成中，整张先淡下去，再从左往右上墨（页面每帧改 --ink） */
let kept = null; // 上一张怎么排的：图和画布都没变（只是重画一遍）就照用
function graphHtml(d, { ink = false, room = null, was = '' } = {}) {
  const key = room ? `${room.w}x${room.h}` : '';
  if (kept?.d !== d || kept.key !== key || (was && was !== kept.flow)) { const G = kept?.d === d ? kept.G : extGraph(d); kept = { d, key, G, ...arrange(G, room, was) }; }
  const { G, flow, o, L } = kept, H = L.height, side = flow === 'x';
  const [width, height] = side ? [H, L.width] : [L.width, H];
  const goals = new Set(d.goals.map((g) => g.id));
  const cards = G.nodes.map((u, k) => {
    const p = L.pos[k], a = H - p.y - o.h, b = p.x - o.w / 2, goal = goals.has(u.id);
    const kind = goal ? 'goal' : u.state === 'raw' ? 'raw' : u.state === 'external' ? 'ext' : u.state === 'by' ? 'by' : 'line';
    const pick = kind === 'line' || kind === 'ext';
    // 每分钟几个后面跟着写：几台；从外面来的写「送来」，顺带出的写「副产」（用户 12/28，不然两种虚线框看不出差别）
    const from = { ext: '送来', by: '副产' }[kind], tag = from ?? (u.count && kind !== 'raw' ? `${num(u.labs ?? u.count)} 台` : '');
    const count = tag ? html`<span class="gn-xn">${tag}</span>` : '';
    const rate = rateText(u.rate ?? 0);
    const long = count && rate.length + tag.length > 10; // 「28,000 234 台」一行放不下
    const inner = html`${icon({ name: u.name }, 24)}<span class="gn-xt${longName(u.name) ? ' two' : ''}"${wordSize(u.name) ? html` style="font-size:${wordSize(u.name)}px"` : ''}>${u.name}</span><span class="gn-xr${long ? ' long' : from ? ' tag' : ''}"><span class="num">${rate}</span>${count}</span>`;
    const style = `left:${side ? a : b}px;top:${side ? b : a}px;width:${O.w}px;height:${O.h}px`;
    return pick ? html`<button class="gn-xc ${kind}" type="button" data-act="ext-pick" data-name="${u.name}" data-id="${u.id}" style="${style}" title="${kind === 'ext' ? '点击改回自己做' : '点击改为外部供应'}">${inner}${MARK[kind]}</button>`
      : html`<div class="gn-xc ${kind}" data-id="${u.id}" style="${style}">${inner}</div>`;
  });
  return html`<div class="gn-xg${ink ? ' ink' : ''}" data-flow="${flow}" style="width:${width}px;height:${height}px${ink ? ';--inked:0' : ''}"><svg class="gn-xl" width="${width}" height="${height}" aria-hidden="true"><g transform="${side ? `matrix(0 1 -1 0 ${H} 0)` : `translate(0 ${H}) scale(1 -1)`}">${raw(graphLinks(G, L, o))}</g></svg>${cards}</div>`;
}

/** 右栏：珍奇矿、当原矿的几样、别的新配方，一样一行开 / 关。一行就是一个按钮，点哪里都换成另一边，右边一个字亮、一个字暗（用户 12/19 深夜） */
function sideHtml(d, st, nameOf, tower) {
  // 同一种珍奇矿会合成一行。一塔一物先筛目标，开关才不会顺手改掉上游配方。
  const target = tower && st.targets.length === 1 ? st.targets[0].id : null;
  const groups = recipeGroups(tower ? { ...d, recipes: d.recipes?.filter((r) => r.id === target) } : d);
  const names = new Map([...d.goals, ...d.units].map((u) => [u.id, u.name]));
  const live = (id) => d.edges.filter((e) => e.from === id && e.state !== 'dropped').map((e) => names.get(e.to)).filter(Boolean);
  const row = (ic, name, sub, on, attrs) => html`<button class="gn-xs" type="button" role="switch" data-act="ext-flip" aria-checked="${on ? 'true' : 'false'}" data-on="${on ? '1' : '0'}" ${attrs}>${icon({ name: ic })}<span class="gn-xs-t"><span class="gn-xs-n bl" title="${name}">${name}</span><span class="gn-xs-s bl" title="${sub}">${sub}</span></span><span class="gn-xs-v" aria-hidden="true"><span class="bl${on ? ' on' : ''}">开</span><span class="bl${on ? '' : ' on'}">关</span></span></button>`;
  const uses = (g) => g.uses.map((u) => `${u.item}:${u.recipe}`).join(',');
  const rare = groups.filter((g) => g.ore).map((g) => row(g.name, g.name, `做${[...new Set(g.uses.map((u) => u.name))].join('、')}`, g.uses.every((u) => u.on), html`data-uses="${uses(g)}" data-rare="1"`));
  const raws = tower ? [] : RAW_LIKE.map((id) => d.units.find((u) => u.id === id && u.state !== 'dropped')).filter(Boolean)
    .map((u) => row(u.name, u.name, u.state === 'external' ? '从外面送来' : `在线上做${live(u.id).length ? `，给${live(u.id).join('、')}` : ''}`, u.state === 'external', html`data-ext="${u.name}"`));
  const alts = groups.filter((g) => !g.ore).map((g) => row(g.icon?.name ?? (g.icon?.id ? nameOf(g.icon.id) : g.name), g.name, g.line ?? '', g.uses.every((u) => u.on), html`data-uses="${uses(g)}"`));
  if (tower) return groups.length ? html`${blockHead({ title: '换配方' })}${rare}${alts}` : '';
  return html`${blockHead({ title: '珍奇', note: '有的开，没有的关' })}${rare.length || raws.length ? html`${rare}${raws}` : html`<p class="gn-xs-none bl">这条线用不上珍奇</p>`}
${alts.length ? html`${blockHead({ title: '换配方' })}${alts}` : ''}`;
}

/** 生成前画布里的工序图：还在算时一行字，算不出时写为什么；ink 是生成中（从左往右上墨），room、was 见 arrange */
export function extCanvas(d, opt = {}) {
  const msg = !d ? PREPARE : d.error ? graphRetry() : !d.goals?.length ? EMPTY : null;
  const body = msg ? html`<p class="gn-xmsg bl">${msg}</p>` : graphHtml(d, opt);
  return html`<div class="gn-xcv">${msg ? body : html`<div class="gn-xw">${body}</div>`}</div>`;
}

/** 生成前的右栏：珍奇、当原矿的几样、换配方，一样一行开 / 关。lock 全球正在排，先不给改 */
export function extSide(d, st, nameOf, { tower = false, fc = null, launch = false, lock = false } = {}) {
  if (tower) {
    const items = !fc?.error && fc?.supplied?.filter(Boolean);
    return html`<div class="nx-scroll">${items?.length ? html`${blockHead({ title: st.station ? '物流站送来' : '传送带送来' })}
      ${items.map((name) => html`<div class="gn-supplied">${icon({ name })}<span>${name}</span></div>`)}` : ''}
      ${d?.goals?.length && !d.error ? sideHtml(d, st, nameOf, true) : ''}</div>`;
  }
  if (!d?.goals?.length || d.error) return html`<div class="nx-scroll"></div>`;
  // launch：消耗页的阵列，燃料、弹药在左栏挑，这里不再列一遍
  return html`<div class="nx-scroll"${lock ? html` inert` : ''}>${sideHtml(launch ? { ...d, recipes: [] } : d, st, nameOf, false)}</div>`; // 「石墨烯会多出氢…」那句删掉（样图 v4，用户 12/25）
}
