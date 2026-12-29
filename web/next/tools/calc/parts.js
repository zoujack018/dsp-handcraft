// 计算器页面上会变的几块（纯函数，出 HTML）：照 12/25 定稿的画稿 out/layout-1224/v4/（?p=calc）摆。
// c 是 createCalc 出的计算器，res 是 c.compute() 的结果，s 是现在的设置（c.state）。
// 菜单直接写在格子里（.hv > .mm），移上去弹、点一下开关（main.js 管开关和钉位置）；选中的那项名字下面一道粗线（C1 墨线框）
import { html, raw } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { goalFont } from '../../ui/panel.js';
import { numEm } from '../../ui/digit.js';
/** 目标最多几样（用户 12/25「目标产物最多可以增加到 8 个」，原来 4） */
export const MAX_GOALS = 8;
/** 目标产物到几样为止一行一个；再多就一排两个（田字格，用户 12/25） */
const ROWS = 3;

export const CHEV = raw('<svg class="cl-chev" width="8" height="5" viewBox="0 0 8 5" aria-hidden="true"><path d="M.5.5 4 4 7.5.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>');
const ARROW = raw('<svg class="cl-arrow" width="24" height="16" viewBox="0 0 24 16" aria-hidden="true"><path d="M0 8H22M15 1 22 8 15 15" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>');

/** 读数四格，顺序照画稿：设备、用电、原料、增产剂 */
export const TABS = [['units', '设备'], ['power', '用电约'], ['raw', '原料 · 每分钟运进来'], ['spray', '增产剂 · 每分钟用']];
/** 参考发电设施的额定功率，MW（同旧版：火力发电厂烧什么燃料都是 2.16） */
const GENERATORS = [['火力发电厂', 2.16], ['微型聚变发电站', 15], ['人造恒星', 72]];
const WAYN = { extra: '全增产', speed: '全加速', machines: '设备最少', power: '用电最少', last: '最后一道' };
const WAYNOTE = { extra: '省原料', speed: '省机器，不省原料', machines: '靠前的加速，靠后的增产', power: '每一步挑最省电的' };
/** 换目标那格：六种矩阵后面再给这几样（同画稿） */
const SEG = [['none', '不喷'], ['extra', '增产'], ['speed', '加速']];
/** 线短（十行以内）时每行写两行字：名字下面写给谁用，设备下面写每台多少 */
export const SHORT = 10;
/** 最长那档叫「黑雾科技」（用户 12/25） */
const TL = (s) => (s === '高科技（黑雾）' ? '黑雾科技' : s);
/** 科技条里照旧版那排写「Mk.I 制造台」 */
const oldName = (n) => String(n).replace(/^制造台\s*(Mk\.\S+)$/, '$1 制造台');
const attrs = (a) => (a ? Object.entries(a).filter(([, v]) => v != null).map(([k, v]) => html` data-${raw(k)}="${v}"`) : '');
const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** 一个菜单：名字左对齐，小字靠右；选中的加粗加下划线。pic 的那项画图标不写名字（换配方），名字写在 label 里给读屏和悬停 */
function menu({ head = '', label = '', items = [], cls = '' }) {
  const anyIc = items.some((i) => i.ic);
  return html`<div class="mm${cls ? ` ${cls}` : ''}" role="menu" aria-label="${label || head}" data-keep="style">${head ? html`<div class="mm-h" aria-hidden="true">${head}</div>` : ''}${items.map((it) => html`<button type="button" class="mi${it.on ? ' on' : ''}" role="menuitemradio" aria-checked="${it.on ? 'true' : 'false'}"${it.label ? html` aria-label="${it.label}" title="${it.label}"` : ''}${attrs(it.a)}>${it.pic ? html`<span class="pic">${it.pic}</span>` : ''}${anyIc ? html`<span class="m-ic">${it.ic ? icon(it.ic, 22) : ''}</span>` : ''}${it.t || !it.pic ? html`<span class="t"><span>${it.t}</span></span>` : ''}<small>${it.note || ''}</small></button>`)}</div>`;
}
/** 能弹菜单的一格：外面一层管悬停，里面一个按钮管键盘和点 */
const hv = (cls, label, inner, mm, { key, a } = {}) => html`<div class="hv ${cls}"${key ? html` data-key="${key}"` : ''}><button type="button" class="hv-b" aria-haspopup="menu" aria-expanded="false" data-keep="aria-expanded" aria-label="${label}"${attrs(a)}>${inner}</button>${mm}</div>`;

export function parts(c) {
  const shown = (n) => c.SHOWN[n] || n;
  /** 物品给图标：页面上的叫法 + 图集里的叫法（老名字） */
  const ref = (n) => ({ name: shown(n), atlas: c.ICON_NAME[n] || n });
  const num = c.num;
  const rateUnit = (key) => c.LAUNCH_BY_KEY.get(key)?.unit ?? '/分';
  const rawOf = (res) => (res ? res.raw.filter((x) => x.bring > c.EPS) : []);

  // ---------- 科技条（A4）：科技、传送带、熔炉、制造台、化工厂、研究站、增产剂、喷法；两格合起来是下面一格宽，竖线对齐 ----------
  /** ways：喷的时候四种喷法照这一档各算一遍（main.js 算好给），{ machines: { units, power, raw }, … } */
  function strip(s, ways) {
    const tune = c.tuneNow();
    const tname = tune >= 0 ? TL(c.TUNES[tune].label) : c.isDefaultTech() ? '默认' : '自定义';
    const tech = hv('sc c1', `科技：${tname}`, html`<span class="v b">${tname}</span>${CHEV}`,
      menu({ label: '科技 · 一档换掉下面所有设备', items: c.TUNES.map((t, i) => ({ t: TL(t.label), note: t.note, on: i === tune, a: { act: 'tune', v: i } })) }), { key: 'tech' });
    const B = c.BELTS[s.belt];
    const belt = hv('sc', `传送带：${shown(B[0])}`, html`${icon(ref(B[0]), 22)}<span class="v">${shown(B[0])}</span>${CHEV}`,
      menu({ label: '传送带', items: c.BELTS.map(([n, rate], i) => ({ ic: ref(n), t: shown(n), note: `${rate}/分`, on: i === s.belt, a: { act: 'belt', v: i } })) }), { key: 'belt' });
    const kind = (k, label, cls) => {
      const cur = s.kind[k];
      return hv(`sc${cls}`, `${label}：${shown(cur)}`, html`${icon(ref(cur), 22)}<span class="v">${oldName(shown(cur))}</span>${CHEV}`,
        menu({ label, items: c.MACHINES[k].map(([m, sp]) => ({ ic: ref(m), t: shown(m), note: `速度 ×${sp}`, on: m === cur, a: { act: 'kind', kind: k, v: m } })) }), { key: `kind:${k}` });
    };
    const lv = s.spray.level, mode = s.spray.mode || 'extra', SP = c.SPRAY;
    const none = { ...ref(SP[3].name), off: true }; // 不喷增产剂：图标变灰（用户 12/25）
    const spray = hv('sc gap', `增产剂：${lv ? `增产剂 ${SP[lv].short}` : '不喷增产剂'}`,
      lv ? html`${icon(ref(SP[lv].name), 22)}<span class="v">增产剂 ${SP[lv].short}</span>${CHEV}` : html`${icon(none, 22)}<span class="v">不喷增产剂</span>${CHEV}`,
      menu({ label: '增产剂', items: [{ ic: none, t: '不喷增产剂', on: !lv, a: { act: 'spray', v: 0 } }, ...[1, 2, 3].map((l) => ({ ic: ref(SP[l].name), t: `增产剂 ${SP[l].short}`, on: lv === l, a: { act: 'spray', v: l } }))] }), { key: 'spray' });
    // 没选增产剂也能先定喷法（用户 12/25），选了才用上；喷的时候列四种喷法各要几台、多少电、多少原料，最好的加粗
    let wayMenu;
    if (lv && ways) {
      const n = (k) => Math.min(...c.WAYS.map((w) => ways[w][k]));
      const best = { units: n('units'), power: n('power'), raw: n('raw') };
      const big = (v) => (v >= 1000 ? num(Math.round(v)) : num(v));
      wayMenu = html`<div class="mm mr mw-m" role="menu" aria-label="怎么喷" data-keep="style"><div class="mm-h" aria-hidden="true">怎么喷</div><div class="mw h" aria-hidden="true"><span></span><span>设备</span><span>用电 MW</span><span>原料/分</span></div>${c.WAYS.map((w) => {
        const v = ways[w];
        return html`<button type="button" class="mw${mode === w ? ' on' : ''}" role="menuitemradio" aria-checked="${mode === w ? 'true' : 'false'}" data-act="way" data-v="${w}"><span class="tx"><span>${WAYN[w]}</span><small>${WAYNOTE[w]}</small></span><b class="${v.units === best.units ? 'best' : ''}">${v.units}</b><b class="${v.power === best.power ? 'best' : ''}">${big(v.power)}</b><b class="${v.raw === best.raw ? 'best' : ''}">${big(v.raw)}</b></button>`;
      })}</div>`;
    } else wayMenu = menu({ cls: 'mr', head: '怎么喷（选了增产剂才用上）', items: ['machines', 'power', 'extra', 'speed'].map((w) => ({ t: WAYN[w], note: WAYNOTE[w], on: mode === w, a: { act: 'way', v: w } })) });
    const way = hv('sc', `喷法：${WAYN[mode]}`, html`<span class="k">喷法</span><span class="v">${WAYN[mode]}</span>${CHEV}`, wayMenu, { key: 'way' });
    return html`${tech}${belt}${kind('冶炼设备', '熔炉', ' gap')}${kind('制作台', '制造台', '')}${kind('化工设备', '化工厂', ' gap')}${kind('研究站', '研究站', '')}${spray}${way}`;
  }

  // ---------- 读数四格：点一格，下面列明细 ----------
  function stats(res, tab) {
    const t = res ? c.totalsOf(res) : null;
    const v = {
      units: [t ? t.units : '—', '台'],
      power: [t ? num(t.power) : '—', 'MW'],
      raw: [res ? rawOf(res).length : '—', '种'],
      spray: [res ? (res.sp ? num(res.sprayUse || 0) : '0') : '—', '个/分'],
    };
    const at = Math.max(0, TABS.findIndex(([k]) => k === tab));
    return html`${TABS.map(([k, label]) => html`<button type="button" class="stat${k === tab ? ' on' : ''}" role="tab" aria-selected="${k === tab ? 'true' : 'false'}" aria-controls="cl-pan" data-tab="${k}" data-key="${k}"><small>${label}${CHEV}</small><span class="v"><span class="n" data-n>${v[k][0]}</span><u>${v[k][1]}</u></span></button>`)}<i class="cl-bar" style="--i:${at}" aria-hidden="true" data-key="bar"></i>`;
  }

  /** 明细：一样一行（图标、名字、数），四列，从左往右排 */
  const li = (key, n, v, u, sub = '') => html`<li data-key="${key}">${icon(ref(n))}<span class="nm">${shown(n)}</span>${sub ? html`<span class="sub">${sub}</span>` : ''}<span class="v"><span data-n>${v}</span>${u ? html`<span class="u">${u}</span>` : ''}</span></li>`;
  const grid = (key, lis) => html`<ul class="cl-g" data-key="${key}" data-anim>${lis}</ul>`;
  function panel(res, tab) {
    if (!res || (!res.rows.length && !res.raw.length)) return html`<div class="cl-pin" data-key="none"><p class="one">先选目标产物</p></div>`;
    let body;
    if (tab === 'raw') body = grid('raw', rawOf(res).map((x) => li(`raw:${x.name}`, x.name, num(x.bring), '')));
    else if (tab === 'units') body = grid('units', [...res.fleet].sort((a, b) => b[1] - a[1]).map(([m, n]) => li(`u:${m}`, m, n, '台')));
    else if (tab === 'power') {
      // 产电和用电分开：产电单独一组在上面（任选一种），下面「用电约 … MW」每种设备各用多少（用户 12/25）
      const gens = GENERATORS.map(([n, mw]) => li(`g:${n}`, n, Math.ceil(res.power / mw - 1e-9), '座'));
      const by = [...res.powerBy].sort((a, b) => b[1] - a[1]).map(([m, w]) => li(`p:${m}`, m, num(w), 'MW', `×${res.fleet.get(m) ?? 0}`));
      body = html`<div class="gh" data-key="gh1">产电 · 任选一种</div>${grid('gens', gens)}<div class="gh" data-key="gh2">用电约 <span data-n>${num(res.power)}</span> MW</div>${grid('powerby', by)}`;
    } else if (res.sp) body = grid('spray', [...res.sprayBy].sort((a, b) => b[1] - a[1]).map(([m, n]) => li(`s:${m}`, m, num(n), '个/分')));
    // 不喷时也照这样列，每种设备写 0（用户 12/25）
    else body = grid('spray', [...res.fleet].sort((a, b) => b[1] - a[1]).map(([m]) => li(`s:${m}`, m, 0, '个/分')));
    return html`<div class="cl-pin${tab === 'power' ? ' pw' : ''}" data-key="tab:${tab}">${body}</div>`;
  }

  // ---------- 表格：四列一样宽，和读数四格、科技条的竖线对齐 ----------
  function table(res, s) {
    if (!res?.rows.length) return html`<p class="one" data-key="none">${res?.raw.length ? '只算原料用量' : '先选目标产物'}</p>`;
    const pk = c.pickOf(res);
    const tall = res.rows.length <= SHORT;
    const units = res.rows.some((r) => rateUnit(r.r?.key) !== '/分');
    const head = html`<div class="thead" data-key="thead"><div class="th"><span>物品</span><span>${units ? '数量' : '每分钟'}</span></div><div class="th"><span>设备</span><span>台数</span></div><div class="th"><span>原料</span><span>做一次</span></div><div class="th"><span>增产剂</span></div></div>`;
    return html`${head}<div class="tb" data-key="tb" data-anim>${res.rows.map((r, i) => row(res, s, r, i, pk, tall, units))}</div>${spare(res)}`;
  }
  /** 清单底下：线里用不完的副产物（做精炼油多出来的氢这类），每分钟多出多少、做什么时出来的（同 4.6；用户 12/25「如果有多余的氢或其他产物，它不会在下面标出来」） */
  const spare = (res) => (res.surplus.length ? html`<div class="spare" data-key="spare"><div class="tr"><div class="td"><b>多余的副产物</b><span class="r"><span class="sub">每分钟</span></span></div></div>${res.surplus.map((x) => html`<div class="tr" data-key="spare:${x.name}"><div class="td">${icon(ref(x.name))}<span class="nm">${shown(x.name)}</span><span class="r"><span class="n18" data-n>${num(x.amount)}</span></span></div><div class="td from">${x.from.length ? html`<span class="sub">做${x.from.map(shown).join('、')}时顺带的</span>` : ''}</div></div>`)}</div>` : '');
  /** 物品下面那行小字：目标写「目标产物」，别的写给谁用 */
  const subLine = (res, r) => {
    const u = res.usedBy.get(r.name) || [];
    return r.goal || !u.length ? '目标产物' : `做${u.map(shown).join('、')}用`;
  };
  function row(res, s, r, index, pk, tall, units) {
    const unit = rateUnit(r.r?.key);
    const energy = unit === '座';
    const quantity = energy ? Math.ceil(r.u.count - 1e-6) : r.need;
    const after = units ? html`<u class="ru">${unit}</u>` : '';
    const label = `${shown(r.name)}${unit === '/分' ? '每分钟' : ` ${unit}`}`;
    const need = html`<span class="n18 cl-edit" contenteditable="plaintext-only" inputmode="decimal" spellcheck="false" role="textbox" aria-label="${label}" data-n data-act="row-rate" data-key="${r.name}" data-v="${num(quantity)}" title="改这个数，所有目标按比例跟着变">${num(quantity)}</span>`;
    const name = tall ? html`<span class="nmc"><span class="nm${r.goal ? ' b' : ''}">${shown(r.name)}</span><small>${subLine(res, r)}</small></span>` : html`<span class="nm${r.goal ? ' b' : ''}">${shown(r.name)}</span>`;
    const first = (on) => html`<div class="td">${on == null ? html`${icon(ref(r.name))}${name}` : html`<button type="button" class="pk" data-act="row" data-key="${r.name}" aria-pressed="${on ? 'true' : 'false'}" title="${on ? '已选进蓝图，再点取消' : '选进蓝图'}">${icon(ref(r.name))}${name}</button>`}${r.other > c.EPS ? html`<span class="cnt"><span>${need}${after}</span><span class="need" title="别的配方顺带产出的，先用上">其中副产 ${num(Math.min(r.other, r.need))}</span></span>` : html`<span class="r">${need}${after}</span>`}</div>`;
    if (r.ext) return html`<div class="tr${tall ? ' tall' : ''}" data-key="${r.name}">${first(null)}<div class="td"><span class="sub">从别处运来</span></div><div class="td"></div><div class="td"></div></div>`;
    const u = r.u, m = u.machine[0];
    const many = (c.MACHINES[u.r.kind]?.length ?? 0) > 1;
    const n = u.count < 1e-6 ? 0 : Math.ceil(u.count - 1e-6);
    const exact = n && Math.abs(u.count - n) > 0.005 ? num(u.count) : null;
    const measure = energy ? '座' : c.unitOf(u.r.kind);
    const cnt = html`<span class="cnt"><span class="n20 cl-edit" contenteditable="plaintext-only" inputmode="decimal" spellcheck="false" role="textbox" aria-label="${shown(r.name)}，建造${measure}数${exact ? `（需 ${exact}）` : ''}" data-n data-act="row-count" data-key="${r.name}" data-v="${n}" title="改台数，所有目标按比例跟着变">${n}</span>${exact ? html`<span class="need" aria-hidden="true">需 ${exact}</span>` : ''}</span>`;
    const mm = many ? menu({ head: '这一行用哪种', items: c.MACHINES[u.r.kind].map(([mm2, sp]) => ({ ic: ref(mm2), t: shown(mm2), note: `速度 ×${sp}`, on: mm2 === m, a: { act: 'machine', key: u.r.key, v: mm2 } })) }) : '';
    let mach;
    if (!r.first) mach = html`<span class="sub">和${shown(u.leader)}同一组</span>`;
    else if (tall) {
      // 设备那格：图标、名字和「每台多少」两行（用户 12/25）
      const per = !energy && u.count > 1e-6 ? html`<small>每${measure} ${+(r.need / u.count).toFixed(2)}${unit === '/分' ? '/分' : ` ${unit}`}</small>` : '';
      const inner = html`${icon(ref(m))}<span class="nmc"><span class="ml"><span class="nm">${shown(m)}</span>${many ? CHEV : ''}</span>${per}</span>`;
      mach = html`${many ? hv('mc', `${shown(r.name)}的设备：${shown(m)}，换一种`, inner, mm) : html`<span class="mc">${inner}</span>`}${cnt}`;
    } else {
      const inner = html`${icon(ref(m))}<span class="nm">${shown(m)}</span>${many ? CHEV : ''}`;
      mach = html`${many ? hv('mh', `${shown(r.name)}的设备：${shown(m)}，换一种`, inner, mm) : html`<span class="mh">${inner}</span>`}${cnt}`;
    }
    // 原料那格：图标一个挨一个，要几个写在后面；图标和它右边的箭头点开换配方、改成原料或外部供应，菜单从这一列左边开（用户 12/25「不放在 per craft 那边」），最右边「出 N · 几秒」只是字
    // 能源配方的用料和秒数是按单位出力折算的，只显示原料种类。
    const pics = (q, count = false) => q.map((x) => html`<span class="ing">${icon(ref(x.name))}${!count && x.n !== 1 ? html`<i class="q">${num(x.n)}</i>` : ''}</span>`);
    const ing = pics(u.r.q, energy);
    const outN = u.r.out.find((o) => o.name === r.name)?.n ?? 1;
    const by = u.r.out.filter((o) => o.name !== r.name);
    const list = c.PRODUCERS.get(r.name) || [], cur = c.sourceOf(r.name);
    // 菜单里每个配方画图标加数量（同那格，上下对齐），右边是用的设备和几秒；当原料、外部供应画这样东西自己，写几个字（用户 12/25「尽量用图表示 input 的改变，不要用文字了」）
    const text = (x) => x.q.map((q) => `${shown(q.name)}${rateUnit(x.key) !== '座' && q.n !== 1 ? ` ×${num(q.n)}` : ''}`).join(' + ') || '无需原料';
    const self = html`<span class="ing">${icon(ref(r.name))}</span>`;
    const maker = (k) => s.kind[k] ?? c.MACHINES[k]?.[0][0];
    const items = list.filter((x) => !x.source).map((x) => ({ pic: x.q.length ? pics(x.q, rateUnit(x.key) === '座') : null, t: x.q.length ? '' : '无需原料', label: text(x), note: html`${maker(x.kind) ? icon(ref(maker(x.kind)), 20) : ''}<span>${rateUnit(x.key) === '座' ? '阵列' : `${num(x.t)} 秒`}</span>`, on: cur === x, a: { act: 'recipe', item: r.name, v: x.key } }));
    const mined = list.find((x) => x.source);
    if (mined) items.push({ pic: self, t: '原料', on: false, a: { act: 'recipe', item: r.name, v: 'raw' } });
    if (!r.goal && !s.goals.some((g) => g.name === r.name)) items.push({ pic: self, t: '外部供应', on: false, a: { act: 'recipe', item: r.name, v: 'ext' } });
    const materials = u.r.q.map((x) => `${shown(x.name)} ${num(x.n)} 个`).join('，') || '无需原料';
    const secsText = energy ? '—' : outN !== 1 ? `${num(u.r.t)} 秒出 ${num(outN)} 个` : `${num(u.r.t)} 秒`;
    const way = hv('way', energy ? `${shown(r.name)}：${text(u.r)}。换配方` : `${shown(r.name)}：${materials}；${num(u.r.t)} 秒出 ${num(outN)} 个${by.length ? `，顺带出 ${by.map((o) => `${shown(o.name)} ×${num(o.n)}`).join('、')}` : ''}。换配方`, html`${ing.length ? ing : html`<span class="sub">无需原料</span>`}${CHEV}`, menu({ label: `${shown(r.name)}从哪来`, items }));
    // 增产剂：不喷、增产、加速；这个配方不能增产（或只能增产）的那项淡着、点不了
    const canSpray = u.r.noExtra !== null && u.r.q.length;
    const off = (k) => !canSpray ? k !== 'none' : (k === 'extra' && u.r.noExtra) || (k === 'speed' && u.r.onlyExtra);
    const mode = u.mode || 'none';
    const seg = html`<span class="seg" role="group" aria-label="${shown(r.name)}的增产剂">${SEG.map(([k, t]) => html`<button type="button" class="${mode === k ? 'on' : ''}${off(k) ? ' off' : ''}" aria-pressed="${mode === k ? 'true' : 'false'}"${off(k) ? html` disabled` : html` data-act="rowspray" data-key="${u.r.key}" data-v="${k}"`}>${t}</button>`)}</span>`;
    const cls = pk.tops.has(u) ? ' on' : pk.inside.has(u) ? ' in' : '';
    return html`<div class="tr${cls}${tall ? ' tall' : ''}" data-key="${r.name}" data-pick="${r.name}">${first(pk.tops.has(u))}<div class="td">${mach}</div><div class="td">${way}<span class="secs${by.length ? ' by' : ''}">${by.length ? html`<span>${secsText}</span><span>· 有副产</span>` : secsText}</span></div><div class="td">${seg}</div></div>`;
  }

  // ---------- 左栏：目标产物、外部供应 ----------
  function goalBlock(s, gi) {
    const gs = s.goals;
    if (!gs.length) return html`<div class="head"><span>目标产物</span><button type="button" class="act" data-act="add">＋ 添加目标</button></div><div class="goal empty"><button type="button" class="first" data-act="add">先选目标产物</button></div>`;
    const cur = Math.min(gi, gs.length - 1), many = gs.length > 1, four = gs.length > ROWS;
    // 点没选中的那样先选中（大数字改它），点选中的那样直接开挑物品的大弹窗（用户 12/25：删掉「换一样」小弹窗，直接弹大弹窗）；几样目标时右键去掉（同生成器，main.js）
    const tile = (g, i) => html`<div class="tg${many && i === cur ? ' on' : ''}" data-key="g${i}"${many ? html` title="右键去掉"` : ''}><button type="button" class="tg-b" data-act="gsel" data-i="${i}" aria-label="目标产物：${shown(g.name)}，${many && i !== cur ? '点了改它的数量' : '点了换一样'}">${icon(ref(g.name), 36)}<span class="nm${four && goalFont(shown(g.name)) < 12 ? ' two' : ''}"${four ? html` style="--fz:${goalFont(shown(g.name))}px"` : ''}>${shown(g.name)}</span>${four ? '' : CHEV}</button></div>`;
    const g = gs[cur], unit = rateUnit(s.recipe[g.name]);
    const value = c.amount(s, g);
    const v = String(Number(Number(value).toFixed(4)));
    const output = unit === '座' ? value * c.energyPer(s, g.name) : 0;
    const label = output ? html`${fmt(value)} 座 ${s.recipe[g.name] === 'g9313' ? `· 全开 ${fmt(output)} 光子/分` : `= ${fmt(output)} MW`}`
      : html`${many ? `${shown(g.name)} · ` : ''}${unit === '/分' ? '个 / 分钟' : unit}`;
    const add = gs.length < MAX_GOALS ? html`<button type="button" class="act" data-act="add">＋ 添加目标</button>` : '';
    return html`<div class="head"><span>目标产物</span>${add}</div><div class="goal"><div class="tgs${four ? ' four' : many ? ' rows' : ''}">${gs.map(tile)}</div>
<div class="big"><input class="n" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="${shown(g.name)}${unit === '/分' ? '每分钟要多少' : ` ${unit}`}" data-rate="${cur}" value="${v}" style="font-size:${bigFont(v)}px"><span class="pm"><button type="button" data-act="step" data-v="10" aria-label="多 10">+</button><button type="button" data-act="step" data-v="-10" aria-label="少 10">−</button></span></div>
<div class="dim2"><i class="l"></i><i class="r"></i><span>${g.grid ? `${g.grid.rows} × ${g.grid.cols} · ` : ''}${label}</span></div></div>`;
  }
  /** 外部供应：这条线用着的珍奇矿、改成外部供应（或原料）的；只有标题那一行点开弹窗，小叉去掉那一样 */
  function extBlock(res, s) {
    const rare = res ? c.rareList(res).filter((n) => c.rareInUse(res, n)) : [];
    const ext = Object.keys(s.recipe).filter((n) => s.recipe[n] === 'ext' || s.recipe[n] === 'raw');
    const chip = (key, n, a, tip) => html`<div class="chip" data-key="${key}">${icon(ref(n))}<span class="nm">${shown(n)}</span><button type="button" class="x"${attrs(a)} aria-label="${tip}" title="${tip}">✕</button></div>`;
    return html`<div class="rule"></div><button type="button" class="head exh" data-act="extopen" aria-haspopup="dialog"><span>外部供应</span><span class="act">调整${CHEV}</span></button>
<div class="chips" data-anim>${rare.map((n) => chip(`r:${n}`, n, { act: 'rare', item: n, v: 0 }, `这个星球没有${shown(n)}：用它的配方换成别的`))}${ext.map((n) => chip(`x:${n}`, n, { act: 'unext', item: n }, `${shown(n)}改回自己生产`))}</div>`;
  }

  // ---------- 左下两个按钮：一塔一物（白）在上，生成蓝图（橙）在下 ----------
  function hot(res, s, pile) {
    const pk = res ? c.pickOf(res) : null;
    const ok = !!pk?.rows.length;
    const picked = ok ? pk.rows.filter((r) => r.first && pk.tops.has(r.u)) : [];
    const sub = !ok ? (res?.raw.length ? '没有生产步骤' : '先选目标产物') : picked.length ? `选了 ${picked.length} 样 · ${picked.reduce((t, r) => t + Math.ceil(r.u.count - 1e-6), 0)} 台` : `整条线 · ${c.totalsOf(res).units} 台`;
    const targets = ok ? c.blueprintTargets(c.pickedGoals(res, pk)) : [];
    const tower = c.towerAmount(targets, pile);
    const note = tower ? `约 ${tower.belts} 带 = ${fmt(tower.rate)} 个/分` : targets.length > 1 ? '只能选一种产物' : '一座物流站只管一种产物';
    return html`<button type="button" class="hot tw" data-act="tower"${tower ? '' : html` disabled`}><b>生成一塔一物蓝图</b><small>${note}</small>${ARROW}</button><button type="button" class="hot" data-act="blueprint"${ok ? '' : html` disabled`}><b>生成蓝图</b><small>${sub}</small>${ARROW}</button>`;
  }

  return { ref, shown, strip, stats, panel, table, goalBlock, extBlock, hot };
}

/** 大数字的字号：框 180 宽，最大 120（数字多宽见 ui/digit.js） */
export const bigFont = (text) => +Math.min(120, 176 / Math.max(0.1, numEm(text || '0'))).toFixed(2);
