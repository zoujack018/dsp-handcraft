// 计算器页面上会变的几块（纯函数）：照样图 out/redesign-1217/calc.mjs 和组件样张的摆法，往里填 engine.js 算的数。
// c 是 createCalc 出的计算器，res 是 c.compute() 的结果，s 是现在的设置（c.state）
import { html } from '../../ui/html.js';
import { targetBlock, blockHead, rowList, stats, seg, hotButton, gap } from '../../ui/panel.js';
import { table, pair, nameCell } from '../../ui/table.js';
import { chev, cross, plus } from '../../ui/glyphs.js';
import { icon } from '../../ui/icon.js';
import { scheme } from '../../ui/scheme.js';
import { schematicSvg } from '../../ui/schematic.js';
import { chainGraph } from './chain.js';

// 「物品」后面一句灰字说要点行（独立评审标「高」：不放勾选框，至少得说一句）
export const SCALE = '所有目标按比例变';
export const COLS = [['物品', '每分钟', '点行选进蓝图'], ['设备', '台数'], ['原料', '做一次'], ['增产剂']];
/** 原料多过这么多行就收起来，只留前几行和「还有几种」（独立评审：18 行把供电挤出屏幕） */
export const RAW_FOLD = 10;
/** 表下面原理图那块多宽（四栏加起来） */
const CHAIN_W = 864;
const SEG = [['none', '不喷'], ['extra', '增产'], ['speed', '加速']];
/** 参考发电设施的额定功率，MW（同旧版：火力发电厂烧什么燃料都是 2.16） */
const GENERATORS = [['火力发电厂', 2.16], ['微型聚变发电站', 15], ['人造恒星', 72]];
const WAY = { extra: '增产', speed: '加速', machines: '设备最少', power: '用电最少' };

export function parts(c) {
  const shown = (n) => c.SHOWN[n] || n;
  /** 物品给图标：页面上的叫法 + 图集里的叫法（老名字） */
  const ref = (n, key = n) => ({ name: shown(n), atlas: c.ICON_NAME[n] || n, key });
  const num = c.num;
  // 原矿能当目标，照旧版只算用量，不列采矿机。
  const rawOnly = (res) => res?.raw.length && !res.rows.length;

  // 同一件建筑能是生产目标，也能是发电阵列。单位跟着配方，放在编辑框外面。
  const rateUnit = (key) => c.LAUNCH_BY_KEY.get(key)?.unit ?? '/分';
  const rateLabel = (name, unit) => shown(name) + (unit === '/分' ? '每分钟' : ' ' + unit);
  const suffix = (unit) => html`<span class="cl-unit bl">${unit}</span>`;

  /** 左上角：第一个目标（大数字能直接改），别的目标在「其他目标」那块 */
  const goalBlock = (s) => {
    const g = s.goals[0];
    if (!g) return targetBlock({ name: null, empty: html`<button type="button" data-act="add">先选目标产物</button>` });
    const launch = c.LAUNCH_BY_KEY.get(s.recipe[g.name]), unit = rateUnit(s.recipe[g.name]);
    return targetBlock({ name: ref(g.name), rate: Number(Number(g.rate).toFixed(4)), unit: unit === '/分' ? '个 / 分钟' : unit, editable: true, rateLabel: launch?.aria });
  };
  const moreGoals = (s) => (s.goals.length < 2 ? '' : html`${blockHead({ title: '其他目标' })}<ul class="nx-rows cl-goals">${s.goals.slice(1).map((g, k) => {
    const unit = rateUnit(s.recipe[g.name]);
    return html`<li class="nx-row"><button class="cl-gpick" type="button" data-act="pick" data-i="${k + 1}">${icon(ref(g.name))}<span class="bl">${shown(g.name)}</span></button><span class="nx-val num bl" contenteditable="plaintext-only" inputmode="decimal" spellcheck="false" role="textbox" aria-label="${rateLabel(g.name, unit)}" data-act="rate" data-i="${k + 1}">${Number(Number(g.rate).toFixed(3))}</span>${unit === '/分' ? '' : suffix(unit)}<button class="cl-gx" type="button" data-act="rm-goal" data-i="${k + 1}" aria-label="不要${shown(g.name)}">${cross()}</button></li>`;
  })}</ul>`);

  /** 外部供应：设成外部供应（或原料）的、这条线用着的珍奇矿，× 改回去；用得上还没开的珍奇矿淡着，＋ 用上（同旧版左栏） */
  const extBlock = (res, s) => {
    const list = Object.keys(s.recipe).filter((n) => s.recipe[n] === 'ext' || s.recipe[n] === 'raw');
    const rare = res ? c.rareList(res).filter((n) => !list.includes(n)) : [];
    const items = [
      ...list.map((n) => ({ n, act: 'ext-rm', tip: `${shown(n)}改回自己生产` })),
      ...rare.filter((n) => c.rareInUse(res, n)).map((n) => ({ n, act: 'rare-off', tip: `这个星球没有${shown(n)}：用它的配方换成别的` })),
      ...rare.filter((n) => !c.rareInUse(res, n)).map((n) => ({ n, act: 'rare-on', tip: `这个星球有${shown(n)}的话点一下就用上`, off: true })),
    ];
    if (!items.length) return html`<p class="cl-none bl">${rawOnly(res) ? '直接采集' : '都在这条线里自己做'}</p>`;
    const rows = [];
    for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
    return html`<div class="nx-chips">${rows.map((pair2) => html`<div class="nx-chiprow">${pair2.map((x) => html`<div class="nx-chip${x.off ? ' off' : ''}">${icon(ref(x.n))}<span class="bl">${shown(x.n)}</span><button class="nx-chip-x" type="button" data-act="${x.act}" data-item="${x.n}" aria-label="${x.tip}" title="${x.tip}">${x.off ? plus(7) : cross()}</button></div>`)}</div>`)}</div>`;
  };

  /** 科技选项：这条线要建的每种设备几座，多的在上（同样图）；四类能换型号的那一种带小箭头（点了整张表一起换），最后是传送带 */
  const techList = (res, s) => {
    const rows = [...(res?.fleet ?? [])].sort((x, y) => y[1] - x[1]).map(([m, n]) => {
      const kind = c.PICKABLE.find((k) => s.kind[k] === m);
      return [{ ...ref(m), key: kind ? `kind:${kind}` : '' }, n];
    });
    const belt = c.BELTS[s.belt];
    rows.push([{ ...ref(belt[0]), key: 'belt' }, '']);
    return rowList(rows, { pick: (r) => !!r.key, act: 'tech' });
  };

  /** 顶上一排：用电、设备台数、原料几种、增产剂（点开换等级和喷法）。喷的时候小字写等级（增产剂 Mk.III），大字写喷法，一格 144 宽放得下 */
  const statsOf = (res, s) => {
    const t = res ? c.totalsOf(res) : { units: 0, power: 0 };
    const sp = c.SPRAY[s.spray.level];
    // 喷的时候：小字写等级和喷法，大字写每分钟喷掉几个（独立评审：看不到用量）
    return stats([['用电约', num(t.power), 'MW'], ['设备', t.units, '台'], ['原料', res ? res.raw.filter((x) => x.bring > c.EPS).length : 0, '种'], [sp ? `${sp.short} · ${WAY[s.spray.mode] ?? '增产'}` : '增产剂', sp ? `${num(t.spray ?? 0)} 个/分` : '不喷', '', 'spray-all']]);
  };

  /** 原料那格：图标一个挨一个，要几个写在后面（同样图） */
  const recipeIcons = (r) => {
    const roomy = r.q.length <= 4;
    return html`${r.q.map((x) => (x.n !== 1
      ? html`<span class="nx-ing">${icon(ref(x.name))}</span><span class="nx-q bl" aria-hidden="true">${num(x.n)}</span>`
      : html`<span class="nx-ing${roomy ? ' one' : ''}">${icon(ref(x.name))}</span>`))}`;
  };

  /** 表格：一行一种物品；选进蓝图的浅底加左边一道条，跟着一起做的左边斜线条；同一组设备只在第一行写台数 */
  const tableOf = (res, s) => {
    if (!res?.rows.length) return html`<div class="nx-table cl-empty"><p class="cl-none bl">${rawOnly(res) ? '只算原料用量' : '先选目标产物'}</p></div>`;
    const pk = c.pickOf(res);
    const showUnits = res.rows.some((r) => rateUnit(r.r?.key) !== '/分');
    const scale = (id) => html`<span class="cl-scale" id="${id}">${SCALE}</span>`;
    const cols = [
      ['物品', showUnits ? '数量' : '每分钟', html`<span class="cl-pick-hint">${COLS[0][2]}</span>${scale('cl-rate')}`],
      ['设备', '台数', scale('cl-count')], ...COLS.slice(2),
    ];
    const rows = res.rows.map((r, index) => {
      const unit = rateUnit(r.r?.key), after = showUnits ? suffix(unit) : '';
      if (r.ext) {
        return { key: r.name, cells: [
          pair(nameCell(ref(r.name)), html`<span class="num bl">${num(r.need)}</span>${after}`),
          html`<span class="nx-sub bl">从别处运来</span>`,
          html`<button class="cl-cellbtn" type="button" data-act="recipe" data-item="${r.name}" aria-label="${shown(r.name)}，外部供应。换配方"><span class="bl">外部供应</span>${chev()}</button>`,
          '',
        ] };
      }
      const u = r.u, m = u.machine, many = (c.MACHINES[u.r.kind]?.length ?? 0) > 1;
      const n = u.count < 1e-6 ? 0 : Math.ceil(u.count - 1e-6);
      // 台数能直接改（同旧版：改了目标按比例跟着变）；不是整数的下面一行小字写精确值
      const measure = c.unitOf(u.r.kind);
      const fractional = n && Math.abs(u.count - n) > 0.005;
      const desc = fractional ? `cl-need-${index} cl-count` : 'cl-count';
      const exact = fractional ? html`<span class="cl-exact bl" aria-hidden="true">需 ${num(u.count)}</span><span hidden id="cl-need-${index}">需 ${num(u.count)} ${measure}。</span>` : '';
      const dev = r.first
        ? pair(html`<button class="cl-cellbtn" type="button" data-act="machine" data-key="${u.r.key}"${many ? '' : html` disabled`} title="${many ? '这一行换一种型号' : ''}">${nameCell(ref(m[0]), { arrow: many ? chev() : '' })}</button>`, html`<span class="cl-cnt"><span class="num l bl cl-edit" contenteditable="plaintext-only" inputmode="decimal" spellcheck="false" role="textbox" aria-label="${shown(r.name)}，建造${measure}数" aria-describedby="${desc}" data-act="row-count" data-key="${r.name}" data-v="${n}" title="改台数，目标按比例跟着变">${n}</span>${exact}</span>`)
        : html`<span class="nx-sub bl">和${shown(u.leader)}同一组</span>`;
      const alts = (c.PRODUCERS.get(r.name) || []).filter((x) => !x.source).length + ((c.PRODUCERS.get(r.name) || []).some((x) => x.source) ? 1 : 0);
      const canPick = alts > 1 || !r.goal;
      // 做一次：一次出几个（不是 1 的写「出 2」）、几秒；能换的后面一个小箭头（独立评审：看不出能换配方、设外部供应）；顺带出的写在提示里
      const outN = u.r.out.find((o) => o.name === r.name)?.n ?? 1;
      const by = u.r.out.filter((o) => o.name !== r.name).map((o) => `${shown(o.name)} ×${num(o.n)}`);
      const action = r.goal ? '换配方' : '换配方或改外供';
      const extra = by.length ? `顺带出 ${by.join('、')}` : '';
      const tip = canPick ? `${r.goal ? '换配方' : '换配方，或改成外部供应'}${extra ? `（${extra}）` : ''}` : extra;
      const materials = u.r.q.map((x) => `${shown(x.name)} ${num(x.n)} 个`).join('，');
      const label = (detail) => [`${shown(r.name)}，${detail}`, extra, canPick && action].filter(Boolean).join('。');
      const ingredients = label(materials || '无需原料');
      const duration = label(`${num(u.r.t)} 秒出 ${num(outN)} 个`);
      const secs = html`<span class="nx-sub bl" aria-hidden="true">${outN !== 1 ? `出 ${num(outN)} · ` : ''}${num(u.r.t)} 秒${by.length ? ' · 有副产' : ''}</span>`;
      // 一组只报一次名称，图标旁省略的「1」也要读出来。
      const recipe = pair(canPick
        ? html`<button class="cl-cellbtn cl-recipe" type="button" data-act="recipe" data-item="${r.name}" aria-label="${ingredients}" title="${tip}">${recipeIcons(u.r)}</button>`
        : html`<span class="cl-recipe" role="img" aria-label="${ingredients}" title="${tip}">${recipeIcons(u.r)}</span>`,
      canPick
        ? html`<button class="cl-cellbtn cl-secs" type="button" data-act="recipe" data-item="${r.name}" aria-label="${duration}" title="${tip}">${secs}${chev()}</button>`
        : html`<span role="img" aria-label="${duration}">${secs}</span>`);
      const spray = u.r.noExtra === null || !u.r.q.length
        ? html`<span class="nx-sub bl">—</span>`
        : seg(SEG, u.mode || 'none', { name: 'row-spray', key: u.r.key, disabled: [...(u.r.noExtra ? ['extra'] : []), ...(u.r.onlyExtra ? ['speed'] : [])] });
      // 物品名是个按钮（同旧版）：用键盘也能选进蓝图；点这一行别的地方也一样
      const name = html`<button class="cl-namebtn" type="button" data-act="row" data-key="${r.name}" aria-pressed="${pk.tops.has(u)}" title="${pk.inside.has(u) ? '跟着选上的一起做' : pk.tops.has(u) ? '已选进蓝图，再点取消' : '选进蓝图'}">${nameCell(ref(r.name), { strong: r.goal || pk.tops.has(u) })}</button>`;
      return {
        key: r.name, on: pk.tops.has(u), along: pk.inside.has(u),
        cells: [pair(name, html`<span class="num bl cl-edit" contenteditable="plaintext-only" inputmode="decimal" spellcheck="false" role="textbox" aria-label="${rateLabel(r.name, unit)}" aria-describedby="cl-rate" data-act="row-rate" data-key="${r.name}" data-v="${num(r.need)}" title="${unit === '/分' ? '改每分钟，目标按比例跟着变' : '改数量，目标按比例跟着变'}">${num(r.need)}</span>${after}`), dev, recipe, spray],
      };
    });
    return table({ cols, rows, act: 'row', after: chainBlock(res) });
  };

  /**
   * 表下面的原理图（同生成器那张）：表短的时候填满下面，表长的时候接在最后一行下面、跟着一起滚。
   * 一比一放得下就一比一居中；放不下整张缩到四栏那么宽（不另外左右滚，免得看不到成品）
   */
  const chainBlock = (res) => {
    const g = chainGraph(res, shown);
    if (!g) return '';
    const sc = scheme(g);
    const nameAt = new Map(g.items.map((f) => [f.real, f.itemId])); // 图上的物品编号是清单里第几样（排线的颜色用），图标照名字找
    return html`<section class="cl-chain" aria-label="原理图"><h2 class="cl-chain-h"><span class="bl">原理图</span></h2><div class="cl-chain-b">${schematicSvg(sc, { nameOf: (id, n) => ref(nameAt.get(id) ?? n), view: [CHAIN_W, 0], size: true, label: '这条线的工序原理图' })}</div></section>`;
  };

  /** 右栏：原料一样一行，每分钟要运进来多少；多过 RAW_FOLD 行时收起，只留前几行和「还有几种」（open 展开着） */
  const rawList = (res, open = false) => {
    if (!res) return '';
    const all = res.raw.filter((x) => x.bring > c.EPS).map((x) => [ref(x.name), num(x.bring)]);
    if (all.length <= RAW_FOLD) return rowList(all);
    const shownRows = open ? all : all.slice(0, RAW_FOLD - 1);
    return html`${rowList(shownRows)}<button class="cl-more bl" type="button" data-act="raw-more">${open ? '收起' : `还有 ${all.length - shownRows.length} 种`}</button>`;
  };
  /** 供电：满负荷要几座发电设施（三种选一种就够） */
  const powerList = (res) => (res ? rowList(GENERATORS.map(([n, mw]) => [ref(n), Math.ceil(res.power / mw - 1e-9)])) : '');
  /** 每种设备各用多少电（同旧版「用电」标签下那张；独立评审要补回来）：一项一行，名字后写几台 */
  const powerByList = (res) => (res?.powerBy.size ? rowList([...res.powerBy].sort((a, b) => b[1] - a[1]).map(([m, w]) => [{ ...ref(m), name: `${shown(m)} ×${res.fleet.get(m) ?? 0}` }, num(w)])) : '');
  /** 多出来的副产（同旧版）：顺带做多了的，一项一行写每分钟多几个；没有就不放这块 */
  const surplusBlock = (res) => (res?.surplus.length ? html`${gap()}${blockHead({ title: '多出来的', note: '个 / 分钟' })}${rowList(res.surplus.map((x) => [ref(x.name), num(x.amount)]))}<p class="cl-foot bl">顺带出来的，用不完要运走或者存起来</p>` : '');
  /** 增产剂用量（喷的时候）：每种设备每分钟喷掉几个 */
  const sprayBlock = (res, s) => {
    const sp = c.SPRAY[s.spray.level];
    if (!sp || !res?.sprayBy.size) return '';
    return html`${gap()}${blockHead({ title: `增产剂 ${sp.short}`, note: `共 ${num(res.sprayUse)} 个 / 分钟` })}${rowList([...res.sprayBy].sort((a, b) => b[1] - a[1]).map(([m, v]) => [ref(m), num(v)]))}`;
  };

  /**
   * 生成蓝图：写选了几项；一样都没选时说先点行（独立评审）。选了的，副标题后面一个灰字「无带 →」（旧版第二个按钮）：
   * 只选了一样不是目标的东西时是「一塔一物 →」（一塔一物一张图只做一种东西，同旧版 towerPick）
   */
  const towerPick = (pk) => { const sel = pk.rows.filter((r) => pk.tops.has(r.u)); return sel.length === 1 && !sel[0].goal; };
  const hotOf = (res, s) => {
    const pk = res ? c.pickOf(res) : null;
    const sel = pk ? pk.rows.filter((r) => pk.tops.has(r.u)) : [];
    let sub = !res?.goals.length ? '先选目标产物' : !pk.rows.length ? '没有生产步骤' : '先点表里的行';
    if (sel.length) {
      const first = sel[0], unit = rateUnit(first.r.key), item = `${shown(first.name)} ${num(first.need)}`;
      // 阵列名长，先写数量和单位，免得 MW 被截掉。
      sub = unit === '/分' ? `选了 ${sel.length} 项：${item}/分${sel.length > 1 ? ' 等' : ''}`
        : `${item} ${unit}${sel.length > 1 ? ` 等 ${sel.length} 项` : ''}`;
    }
    const alt = sel.length ? html`<button class="cl-alt bl" type="button" data-act="beltless" title="${towerPick(pk) ? '一塔一物：一座物流站做一种东西' : '无带流：不用传送带，分拣器直接连'}">${towerPick(pk) ? '一塔一物' : '无带'} →</button>` : '';
    return html`<div class="cl-hot">${hotButton({ title: '生成蓝图', sub, act: 'blueprint', disabled: !sel.length })}${alt}</div>`;
  };

  return { ref, shown, goalBlock, moreGoals, extBlock, techList, statsOf, tableOf, rawList, powerList, powerByList, surplusBlock, sprayBlock, hotOf, towerPick };
}
