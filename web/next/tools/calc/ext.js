// 外部供应弹窗：照线上 4.6（web/calc/index.html 的 #ext-dialog、web/calc/calc.js 的 extData / drawSide / openExt）原样搬来。
// 整条线画成依赖图（原料在上、目标在最下面），点中间产物设成 / 取消外部供应；右边一列开关珍奇矿和氢、重氢、硫酸。
// 画布、卡片、连线、右边那一列是两版共用的 web/src/ext-graph.js（蓝图生成器那个弹窗也是它）
import { createExtGraph, renderSide } from '../../../src/ext-graph.js';
import { ITEM_TYPES } from 'nx:calc-types';
import { inner } from '../../ui/html.js';
import { icon } from '../../ui/icon.js';
import { wheelArea, wheelFactor, tierArea, REACH } from '../../ui/wheel.js';

/** 当原料的那几样（有机晶体在珍奇矿里）：氢、重氢（气态巨星的轨道采集器）、硫酸（硫酸海），在线里时弹窗右边一列各一张卡 */
const RAW_LIKE = ['氢', '重氢', '硫酸'];

/**
 * c：计算器；commit(change)：改设置（改完页面重画、弹窗跟着重画）；ref(name)：图标要的名字。
 * 返回 { open(res), draw(res) 开着就照最新的结果重画, close() }
 */
export function extView(c, { commit, ref, toast }) {
  const dlg = document.getElementById('ext-dialog');
  const shown = (n) => c.SHOWN[n] || n;
  const ITEM_NO = new Map();
  const itemNo = (name) => { if (!ITEM_NO.has(name)) ITEM_NO.set(name, ITEM_NO.size + 1); return ITEM_NO.get(name); };
  const craftable = (name) => (c.PRODUCERS.get(name) || []).some((r) => !r.source);
  const type = (name) => ITEM_TYPES[c.gameIds[name]] ?? 0;
  const gl = (name) => inner(icon(ref(name), 28)).replace('class="nx-ic', 'class="gl nx-ic');
  // 鼠标在图上时滚轮缩放，出了图照常上下滚（用户 12/25）
  const tiers = document.getElementById('tiers');
  const zooming = wheelArea(tiers, (e) => {
    const stage = tiers.querySelector('.tree-stage');
    if (!stage) return false;
    const r = stage.getBoundingClientRect(), s = r.width / stage.offsetWidth;
    const hit = tierArea([...stage.querySelectorAll('.xt')].map((c) => [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight]));
    return hit((e.clientX - r.left) / s, (e.clientY - r.top) / s, REACH / s);
  });
  const graph = createExtGraph({
    box: tiers,
    wheelIn: (e) => (zooming(e) ? wheelFactor(e, tiers.clientHeight) : 0),
    foot: document.getElementById('ext-foot'),
    title: document.getElementById('ext-title'),
    fmt: c.num,
    icon: (u) => gl(c.UNSHOWN.get(u.name) || u.name),
    // 点中间产物：同清单里配方的下拉选「外部供应」，再点改回默认配方
    onPick: (u) => commit((s) => {
      const n = c.UNSHOWN.get(u.name) || u.name;
      if (s.recipe[n] === 'ext') delete s.recipe[n];
      else s.recipe[n] = 'ext';
    }),
  });

  /** solve() 的结果拼成依赖图要的样子（同 4.6 的 extData） */
  function data(res) {
    const s = c.state;
    const own = (u, name) => (u.r.out.find((o) => o.name === name)?.n || 0) * u.v * u.x;
    const fab = (u) => ({ factory: u.machine ? shown(u.machine[0]) : c.KIND_LABEL[u.r.kind] || u.r.kind, count: Math.ceil(u.count - 1e-6), levels: null });
    const runs = [...res.runs.values()].filter((u) => u.x > c.EPS);
    const goalNames = new Set(res.goals.map((g) => g.name));
    const sprayOnly = (name) => res.sp && name === res.sp.name && !goalNames.has(name);
    const isInput = (name) => runs.some((u) => u.r.in.some((q) => q.name === name));
    const goals = res.goals.map((g) => {
      const r = res.src.get(g.name);
      const u = r && res.runs.get(r);
      return { id: itemNo(g.name), name: g.name, type: type(g.name), out: g.rate, state: 'line', ...(u ? { ...fab(u), rate: own(u, g.name) } : { factory: '', count: 0, levels: null, rate: g.rate }) };
    });
    const units = [];
    for (const row of res.rows) {
      if (row.goal || s.recipe[row.name] === 'raw') continue;
      if (row.ext) {
        units.push({ id: itemNo(row.name), name: row.name, type: type(row.name), state: row.need > c.EPS ? 'external' : 'dropped', rate: Math.max(0, row.need - (row.other || 0)) });
        continue;
      }
      const u = row.u;
      units.push({ id: itemNo(row.name), name: row.name, type: type(row.name), state: 'line', rate: own(u, row.name), co: u.leader !== row.name ? itemNo(u.leader) : null, ...fab(u) });
    }
    const raws = res.raw
      .filter((x) => x.need > c.EPS && !goalNames.has(x.name) && !(s.recipe[x.name] === 'ext' && craftable(x.name)))
      .map((x) => ({ id: sprayOnly(x.name) && !isInput(x.name) ? null : itemNo(x.name), name: x.name, type: type(x.name), rate: x.bring }));
    const drawn = new Set([...goals, ...units.filter((u) => u.state !== 'dropped'), ...raws].map((u) => u.id));
    const edges = [];
    for (const u of runs) {
      const to = itemNo(u.leader);
      const k = u.r.kind === '射线接收塔' ? 1 / u.a : 1; // 同 solve()：射线接收站加速的是光子，透镜照样用
      for (const q of u.r.in) edges.push({ from: itemNo(q.name), to, rate: q.n * u.x * k, state: res.src.get(q.name) ? 'line' : s.recipe[q.name] === 'ext' && craftable(q.name) ? 'external' : 'raw' });
      for (const name of u.by) if (name !== u.leader) edges.push({ from: to, to: itemNo(name), rate: own(u, name), state: 'by' });
      for (const o of u.r.out) if (!u.by.includes(o.name) && drawn.has(itemNo(o.name)) && own(u, o.name) > c.EPS) edges.push({ from: to, to: itemNo(o.name), rate: own(u, o.name), state: 'by' });
    }
    const surplus = [], byproducts = [];
    for (const x of res.surplus) {
      const id = itemNo(x.name);
      if (drawn.has(id)) { surplus.push({ id, name: x.name, rate: x.amount }); continue; }
      const from = runs.filter((u) => own(u, x.name) > c.EPS);
      const total = from.reduce((a, u) => a + own(u, x.name), 0);
      for (const u of from) byproducts.push({ id, name: x.name, type: type(x.name), rate: (x.amount * own(u, x.name)) / total, of: u.leader, ofId: itemNo(u.leader) });
    }
    const unit = (g) => (c.isLaunch(g) ? c.LAUNCH_OF.get(g.name).unit : '/分');
    const name = (x) => ({ ...x, name: shown(x.name), ...(x.of ? { of: shown(x.of) } : {}) });
    return { title: res.goals.map((g) => `${shown(g.name)} ${c.num(g.rate)}${unit(g)}`).join(' + '), goals: goals.map(name), units: units.map(name), raws: raws.map(name), edges, surplus: surplus.map(name), byproducts: byproducts.map(name), blocking: [], suggested: [] };
  }
  /** 画布右边一列：这条线用着的、用得上的珍奇矿各一张卡（开着 = 在用），线里有的氢、重氢、硫酸各一张（开着 = 由外部供给） */
  function side(res) {
    const goals = new Set(res.goals.map((g) => g.name));
    const users = (name) => [...res.src].filter(([, r]) => r && r.in.some((q) => q.name === name)).map(([n]) => n);
    const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
    const card = (act, name, on, tip, uses) => ({ attrs: `data-act="${act}" data-item="${esc(name)}"`, on, tip, type: type(name), icon: gl(name), name: shown(name), uses: uses.map(shown) });
    const used = (list) => (list.length ? `，用于 ${list.map(shown).join('、')}` : '');
    const rare = c.rareList(res).map((n) => {
      const on = c.rareInUse(res, n), uses = c.rareUsers(res, n);
      return card('ext-rare', n, on, on ? `${shown(n)}：这个星球有${used(uses)}。点击改成没有：用它的配方换成别的` : `${shown(n)}：这个星球没有${used(uses)}。点击改成有：用得上它的配方都换过去`, uses);
    });
    const rawLike = RAW_LIKE.filter((n) => res.src.has(n) && craftable(n) && !goals.has(n)).map((n) => {
      const on = !res.src.get(n), uses = users(n);
      return card('raw-like', n, on, on ? `${shown(n)}：当原矿，由外部供给${used(uses)}。点击改回在产线里做` : `${shown(n)}：现在在产线里做${used(uses)}。点击当原矿，由外部供给`, uses);
    });
    renderSide(document.getElementById('ext-recipes'), [{ title: '珍奇和原矿', cards: [...rare, ...rawLike] }]);
  }
  /** 设成当原料、由外部供给，或改回在产线里做（同 4.6 的 setRawLike） */
  function setRawLike(s, name, ext) {
    delete s.recipe[name];
    const r = c.sourceOf(name);
    if (ext && r) s.recipe[name] = 'ext';
    if (!ext && !r) s.recipe[name] = (c.PRODUCERS.get(name) || []).find((x) => !x.source)?.key;
  }
  dlg.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (e.target === dlg) return dlg.close(); // 点遮罩关掉
    if (!t) return;
    const act = t.dataset.act, n = t.dataset.item;
    if (act === 'extclose') dlg.close();
    else if (act === 'ext-rare') commit(() => c.setRare(n, !t.classList.contains('is-on')));
    else if (act === 'raw-like') commit((s) => setRawLike(s, n, !t.classList.contains('is-on')));
  });
  const draw = (res) => {
    if (!dlg.open || !res) return;
    side(res);
    graph.render(data(res));
  };
  return {
    open(res) {
      if (!res?.goals.length) return toast('先选目标产物');
      graph.reset('');
      dlg.showModal();
      draw(res);
    },
    draw,
    close: () => dlg.open && dlg.close(),
  };
}
