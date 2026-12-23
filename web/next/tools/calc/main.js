// 量产计算器：挑目标、改每分钟多少，下面清单算出每种物品要几座设备；设备型号、增产剂、配方、珍奇矿、外部供应都能换；
// 点清单里的一行选进蓝图（它要用的一起做），「生成蓝图」带去蓝图生成器；「分享」出一个短码链接（和旧版同一种，旧链接照样开）。
// 怎么算在 engine.js（旧版原样搬来），存设置在 store.js（新旧两版同一份）
import { DATA, GAME_IDS, ICONS } from 'nx:dsq';
import { wireTopbar } from '../../ui/topbar.js';
import { inner } from '../../ui/html.js';
import { xmasOn } from '../../ui/season.js';
import { wireBigNumber } from '../../ui/bignum.js';
import { tr, LANG_DIR } from '../../ui/lang.js';
import { openMenu, closeMenu } from '../../ui/menu.js';
import { openPicker } from '../../ui/picker.js';
import { toolHref } from '../../lib/links.js';
import { encodeShare, decodeShare } from '../../../src/share-code.js';
import { tracker, catchErrors } from '../../../src/telemetry.js';
import { version } from '../../../../package.json';
import { createCalc } from './engine.js';
import { parts, SCALE } from './parts.js';
import { restore, save, readTech, writeTech, watch } from './store.js';

catchErrors('calc', version); // 页面脚本出错也报（jserror，同旧版）
const events = tracker('calc', version);
const c = createCalc({ data: DATA, gameIds: GAME_IDS, icons: ICONS });
const P = parts(c);
const $ = (s) => document.querySelector(s);
const put = (k, h) => { $(`[data-slot="${k}"]`).innerHTML = inner(h); };
let last = null;
let rawOpen = false; // 右栏原料收起来的展开了没有

// ---------- 打开：读存着的设置，认不出的物品和配方去掉；科技选项照全站那份 ----------
function load() {
  const got = restore(c);
  c.state = got ? got.state : structuredClone(c.BASE);
  const s = c.state;
  s.goals = s.goals.filter((g) => c.PRODUCERS.has(g.name) || c.ICON_AT.has(g.name));
  for (const [k, v] of Object.entries(s.recipe)) if (!c.PRODUCERS.has(k) || (v !== 'raw' && v !== 'ext' && !c.BY_KEY.has(v))) delete s.recipe[k];
  s.pick = s.pick.filter((n) => c.PRODUCERS.has(n));
  c.putTech(s, readTech());
  return got?.merged ?? 0;
}
const merged = load();
// 只看分享时不写存档，也不跟着其他标签页换方案。第一次真改了，连同这份方案的科技一起存。
let hold = false;
function edited(tech = false) {
  if (hold || tech) shareTech();
  else save(c.state);
  hold = false;
}

/** 科技选项改了：写进全站那份（别的页面、蓝图生成器跟着换） */
function shareTech() {
  const t = c.techOf(c.state);
  c.putTech(c.state, t);
  save(c.state);
  writeTech(t);
}

// ---------- 画 ----------
// 重画会换掉按钮：焦点原来在哪个控件上（菜单是从哪个控件点开的），画完还回到它，用键盘的不用从头 Tab
let refocus = null;
const sig = (el) => (el?.dataset?.act ? ['act', 'key', 'name', 'item', 'i', 'v'].filter((k) => el.dataset[k] != null).map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`).join('') : null);
// 圣诞装饰（festive.js，过了季节不下）：表和原理图重画以后补上
let paintXmas = () => {};
if (xmasOn()) import('./festive.js').then((m) => { paintXmas = m.festive(); paintXmas(); });
function redraw(draw) {
  const a = document.activeElement, gone = () => !a || a === document.body || !document.contains(a);
  const want = refocus ?? (gone() ? null : sig(a));
  refocus = null;
  endHint();
  draw();
  paintXmas();
  if (want && gone()) [...document.querySelectorAll(want)].find((e) => e.matches('button, [tabindex], [contenteditable]'))?.focus({ preventScroll: true });
}
/** 菜单选了一项：记下点开它的控件，重画以后焦点回去 */
const menu = (anchor, spec, pick) => openMenu(anchor, spec, (v) => { refocus = sig(anchor); pick(v); });
function update() {
  last = c.compute();
  const s = c.state;
  redraw(() => {
    put('goal', P.goalBlock(s));
    put('more', P.moreGoals(s));
    put('ext', P.extBlock(last, s));
    put('tech', P.techList(last, s));
    put('stats', P.statsOf(last, s));
    put('table', P.tableOf(last, s));
    put('hot', P.hotOf(last, s));
    put('raw', P.rawList(last, rawOpen));
    put('power', P.powerList(last));
    put('powerby', P.powerByList(last));
    put('spray', P.sprayBlock(last, s));
    put('surplus', P.surplusBlock(last));
  });
}
/** 改设置：改完算不出来就撤回、说一句 */
function commit(change, { tech = false } = {}) {
  const before = c.state;
  const ok = c.commit(change);
  if (!ok) toast('配方互相依赖，已改回。换个配方再试');
  else if (!hold || JSON.stringify(before) !== JSON.stringify(c.state)) edited(tech);
  update();
  return ok;
}
let toastTimer = 0;
function toast(text) {
  const t = $('.cl-toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

// ---------- 挑目标（物品面板） ----------
const isRaw = (name) => !(c.PRODUCERS.get(name) || []).some((r) => !r.source);
// 外语页也认译名（同旧版：搜「iron」找得到铁矿）
const findIn = (name, q) => [name, P.shown(name), tr(P.shown(name))].some((n) => n.toLowerCase().includes(q));
function pickGoal(i) {
  const cur = c.state.goals[i]?.name;
  const launch = cur && c.isLaunch(c.state.goals[i]);
  openPicker({
    title: i < c.state.goals.length ? '换一样要做的' : '再加一样要做的',
    tabs: [['1', '物品'], ['2', '建筑'], ['3', '消耗']],
    tab: launch ? '3' : cur && c.ICONS[c.ICON_AT.get(cur)]?.[1] === 2 ? '2' : '1',
    cells: (tab, q, mobile) => {
      // 搜到的也照游戏格位排，桌面留原顺序。
      const hits = (list) => mobile ? list.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]) : list;
      const page = Number(tab);
      const builds = c.ICONS.filter((x) => x[1] === 2 && x[2] > 0);
      if (page === 3) {
        // 消耗：照建筑页摆，只有弹射器、发射井、射线接收站、太阳能板、能量枢纽、分馏塔、发电的能点（目标是它的阵列）
        const cell = ([name]) => {
          const L = c.TILE_LAUNCH.get(name);
          return L ? { value: `L:${L.item}`, name: P.ref(name), on: L.item === cur && launch } : { value: '', name: P.ref(name), off: true };
        };
        if (q) return hits(builds.filter(([n]) => findIn(n, q))).map(cell);
        return grid(builds, cell);
      }
      const list = c.ICONS.filter((x) => x[1] === page && x[2] > 0);
      const cell = ([name]) => ({ value: name, name: P.ref(name), on: name === cur && !launch, faint: isRaw(name) });
      if (q) return hits(c.ICONS.filter(([n]) => c.PRODUCERS.has(n) && findIn(n, q))).map(cell);
      return grid(list, cell);
    },
    onPick: (v) => {
      const launchPick = v.startsWith('L:');
      const name = launchPick ? v.slice(2) : v;
      const same = c.state.goals.findIndex((g) => g.name === name);
      if (same >= 0 && same !== i) {
        const rate = $(same ? `[data-act="rate"][data-i="${same}"]` : '[data-slot="goal"] [data-act="rate"]');
        rate.focus();
        getSelection()?.selectAllChildren(rate);
        return toast('已在目标里');
      }
      commit((s) => {
        if (i < s.goals.length) s.goals[i].name = name;
        else s.goals.push({ name, rate: 60 });
        // 消耗页选的走阵列配方，原料默认外部供应；建筑页选的改回做这种建筑（同旧版 pickGoal）
        if (launchPick) {
          if (!c.isLaunch({ name })) s.recipe[name] = c.LAUNCH_OF.get(name).key;
          const L = c.LAUNCH_BY_KEY.get(s.recipe[name]);
          if (L.feed && !s.recipe[L.feed]) s.recipe[L.feed] = 'ext';
        } else if (c.isLaunch({ name })) delete s.recipe[name];
        const first = s.goals.find((g) => c.PRODUCERS.has(g.name));
        if (!s.pick.length && first) s.pick = [first.name];
      });
    },
  });
}
/** 照游戏物品面板的格子摆：一行 14 格，没东西的格子空着 */
function grid(list, cell) {
  const at = new Map(list.map((x) => [`${x[2]}-${x[3]}`, x]));
  const rows = Math.max(0, ...list.map((x) => x[2]));
  const out = [];
  for (let r = 1; r <= rows; r++) for (let col = 1; col <= 14; col++) out.push(at.has(`${r}-${col}`) ? cell(at.get(`${r}-${col}`)) : null);
  return out;
}

// ---------- 点 ----------
const nice = (v) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, v))); return p >= 10 ? p / 2 : 1; };
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const act = t.dataset.act, s = c.state;
  if (act === 'pick') pickGoal(Number(t.dataset.i ?? 0));
  else if (act === 'add') pickGoal(s.goals.length);
  else if (act === 'rm-goal') commit((st) => st.goals.splice(Number(t.dataset.i), 1));
  else if (act === 'more' || act === 'less') {
    const g = s.goals[0];
    if (!g) return;
    const step = nice(g.rate);
    commit((st) => { st.goals[0].rate = Math.max(step, Math.round((g.rate + (act === 'more' ? step : -step)) / step) * step); });
  } else if (act === 'ext-rm') commit((st) => delete st.recipe[t.dataset.item]);
  else if (act === 'rare-off') commit(() => c.setRare(t.dataset.item, false));
  else if (act === 'rare-on') commit(() => c.setRare(t.dataset.item, true));
  else if (act === 'rare-menu') rareMenu(t);
  else if (act === 'tune') tuneMenu(t);
  else if (act === 'tech') techMenu(t);
  else if (act === 'spray-all') sprayMenu(t);
  else if (act === 'machine') machineMenu(t);
  else if (act === 'recipe') recipeMenu(t);
  else if (act === 'row-spray') rowSpray(t);
  else if (act === 'row') togglePick(t.dataset.key);
  else if (act === 'blueprint') openBlueprint();
  else if (act === 'beltless') openBlueprint({ alt: true });
  else if (act === 'raw-more') { rawOpen = !rawOpen; put('raw', P.rawList(last, rawOpen)); }
});

const canSupply = (id) => !c.state.goals.some((g) => g.name === id);

/** 同一物品也可能是珍奇矿，外供动作和矿的开关分开记。 */
function rareMenu(btn) {
  const supply = last.rows.filter((r) => !r.ext && canSupply(r.name))
    .map((r) => ({ value: `ext:${r.name}`, label: P.shown(r.name), icon: P.ref(r.name), role: 'menuitem' }));
  const title = '这个星球有哪些珍奇矿';
  const rare = c.RARE.map((n) => ({ value: n, label: P.shown(n), note: c.state.rare[n] === false ? '没有' : '有', on: c.state.rare[n] !== false, role: 'menuitemcheckbox' }));
  menu(btn, {
    title: supply.length ? '点物品改为外部供应' : title,
    items: supply.length ? [...supply, { group: title }, ...rare] : rare,
    focusFirst: true,
  }, (v) => commit((s) => {
    if (v.startsWith('ext:')) s.recipe[v.slice(4)] = 'ext';
    else c.setRare(v, s.rare[v] === false);
  }));
}
/** 科技选项的「调整」：一档一起换传送带和四类设备 */
function tuneMenu(btn) {
  const now = c.tuneNow();
  menu(btn, { title: '一键换设备（增产剂不动）', items: c.TUNES.map((t, i) => ({ value: String(i), label: t.label, note: t.note, on: i === now })) }, (v) => commit(() => c.applyTune(c.TUNES[Number(v)]), { tech: true }));
}
/** 科技选项的一行：换这一类设备的型号（整张表一起换），或者传送带 */
function techMenu(row) {
  const key = row.dataset.name;
  if (key === 'belt') {
    menu(row, { title: '传送带', items: c.BELTS.map(([n, rate], i) => ({ value: String(i), label: P.shown(n), note: `${rate}/分`, on: i === c.state.belt })) }, (v) => commit((s) => { s.belt = Number(v); }, { tech: true }));
    return;
  }
  const kind = key.slice(5);
  menu(row, { title: `换成哪种${c.KIND_LABEL[kind]}（整张表）`, items: c.MACHINES[kind].map(([n, sp]) => ({ value: n, label: P.shown(n), note: `速度 ×${sp}`, on: c.state.kind[kind] === n })) }, (v) => commit((s) => {
    s.kind[kind] = v;
    for (const k of Object.keys(s.machineOf)) if (s.machineOf[k] === v && c.BY_KEY.get(k)?.kind === kind) delete s.machineOf[k];
  }, { tech: true }));
}
/**
 * 顶上一排的增产剂：等级；下面「怎么喷」四种，每种照这一档算一遍整条线，写设备几台、用电、原料每分钟（同旧版 fillWays；
 * 独立评审：四种方案的对比没了）。按目标挑的两种，自己比的那一栏加粗
 */
const WAY_GOAL = { machines: 0, power: 1 };
const waysCache = new Map();
function waysOf(level) {
  const s = c.state;
  const sig = JSON.stringify([level, s.goals, s.recipe, s.kind, s.machineOf, s.sprayOf, s.rare, s.belt]);
  if (!waysCache.has(sig)) {
    waysCache.set(sig, Object.fromEntries(c.WAYS.map((w) => [w, c.totalsOf(c.trial({ ...structuredClone(s), spray: { level, mode: w } }))])));
    if (waysCache.size > 12) waysCache.delete(waysCache.keys().next().value);
  }
  return waysCache.get(sig);
}
function sprayMenu(btn) {
  const sp = c.state.spray;
  const NOTE = { machines: '靠近原矿的加速，越往后越增产', power: '每行挑增产、加速或不喷', extra: '只能加速的照样加速', speed: '原料和不喷一样' };
  const NAME = { machines: '设备最少', power: '用电最少', extra: '全增产', speed: '全加速' };
  const L = sp.level || 3, vals = c.state.goals.some((g) => g.rate > 0) ? waysOf(L) : null;
  const big = (v) => (v >= 1000 ? c.num(Math.round(v)) : c.num(v));
  const way = (w) => ({ value: `W${w}`, label: NAME[w], note: NOTE[w], on: !!sp.level && sp.mode === w, own: WAY_GOAL[w], cols: vals ? [String(vals[w].units), big(vals[w].power), big(vals[w].raw)] : ['—', '—', '—'] });
  menu(btn, { title: '增产剂', items: [
    { value: 'L0', label: '不喷', note: '整张表都不喷', on: !sp.level },
    ...[1, 2, 3].map((l) => ({ value: `L${l}`, label: c.SPRAY[l].short, note: `快 ${c.SPRAY[l].speed * 100}% · 多 ${c.SPRAY[l].extra * 100}%`, on: sp.level === l })),
    { head: [`怎么喷（${c.SPRAY[L].short}）`, '设备', '用电 MW', '原料/分'] },
    ...c.WAYS.filter((w) => c.PICKING.has(w)).map(way),
    { group: '' },
    ...c.WAYS.filter((w) => !c.PICKING.has(w)).map(way),
  ] }, (v) => commit((s) => {
    if (v[0] === 'L') s.spray = { ...s.spray, level: Number(v.slice(1)) };
    else s.spray = { level: s.spray.level || 3, mode: v.slice(1) };
  }, { tech: true }));
}
/** 清单里一行的设备：这一行换一种型号 */
function machineMenu(btn) {
  const key = btn.dataset.key, r = c.BY_KEY.get(key);
  const cur = c.machineOf(r)[0];
  menu(btn, { title: `这一行用哪种${c.KIND_LABEL[r.kind]}`, items: c.MACHINES[r.kind].map(([n, sp]) => ({ value: n, label: P.shown(n), note: `速度 ×${sp}${n === c.state.kind[r.kind] ? '（整张表的）' : ''}`, on: n === cur })) }, (v) => commit((s) => {
    if (v === s.kind[r.kind]) delete s.machineOf[key];
    else s.machineOf[key] = v;
  }));
}
/** 清单里一行的配方：几种做法、能开采的当原料、不是目标的改成外部供应（同旧版 openMenu 的 recipe） */
function recipeMenu(btn) {
  const id = btn.dataset.item, list = c.PRODUCERS.get(id) || [], cur = c.sourceOf(id);
  const text = (r) => r.q.map((x) => `${P.shown(x.name)}${x.n !== 1 ? ` ×${c.num(x.n)}` : ''}`).join(' + ') || '—';
  const ext = c.state.recipe[id] === 'ext', mined = list.find((r) => r.source);
  const items = list.filter((r) => !r.source).map((r) => ({ value: r.key, label: text(r), note: `${c.KIND_LABEL[r.kind] || ''} · ${c.num(r.t)} 秒`, on: cur === r }));
  if (mined) items.push({ value: 'raw', label: '原料', note: `${c.SOURCE[mined.kind] ?? '开采'}，只算每分钟要多少`, on: !cur && !ext });
  if (canSupply(id)) items.push({ value: 'ext', label: '外部供应', note: '从别处运来，这条线不做', on: ext });
  // 第一项也要记住：有珍奇矿时自动选的可能是另一项。
  menu(btn, { title: `${P.shown(id)}从哪来`, items }, (v) => commit((s) => { s.recipe[id] = v; }));
}
/** 一行的增产剂：点顶栏给的那档、或者自己单独选过的那档改回跟顶栏；别的记成这一行单独选的。不喷的时候点了不变，说一句先去选等级（同旧版） */
function rowSpray(b) {
  const key = b.dataset.key, v = b.dataset.v;
  if (!c.state.spray.level) {
    if (v !== 'none') toast('现在不喷增产剂：要喷先点上面的「增产剂」选等级');
    return;
  }
  commit((s) => {
    if (s.sprayOf[key] === v || v === c.wayMode(c.BY_KEY.get(key))) delete s.sprayOf[key];
    else s.sprayOf[key] = v;
  });
}
/** 点清单里的一行：选进蓝图 / 取消；含在别的选上的里面的，说一句（同旧版 togglePick） */
function togglePick(name) {
  const { rows, tops, inside } = c.pickOf(last);
  const row = rows.find((x) => x.name === name);
  if (!row) return;
  const inc = inside.get(row.u);
  if (inc) return toast(`${P.shown(name)}已经含在${inc.from.map((u) => `「${P.shown(u.leader)}」`).join('')}里，跟着一起做`);
  const names = new Set(rows.filter((x) => tops.has(x.u)).map((x) => x.name));
  const on = !tops.has(row.u);
  for (const x of rows) if (x.u === row.u) (on ? names.add(x.name) : names.delete(x.name));
  c.state.pick = [...names];
  const after = c.pickOf(last);
  c.state.pick = rows.filter((x) => after.tops.has(x.u)).map((x) => x.name);
  edited();
  redraw(() => {
    put('table', P.tableOf(last, c.state));
    put('hot', P.hotOf(last, c.state));
  });
}
/**
 * 生成蓝图：选了的几样带去蓝图生成器（#plan=，同旧版），那边先填好、等用户点「生成蓝图」。
 * alt：橙色块里的「无带 →」：标成无带（beltless）；只选了一样不是目标的东西时是一塔一物（tower），产量往上取到 0.01 带（同旧版 makeBeltless）
 */
function openBlueprint({ alt = false } = {}) {
  const plan = c.picked(last, c.blueprintPlan);
  if (!plan) return toast('选的这几样，别的配方顺带产出的就够用了，蓝图里没有要做的东西');
  plan.auto = false;
  if (alt && P.towerPick(c.pickOf(last))) {
    plan.tower = true;
    const perBelt = { 1: 360, 2: 720, 3: 1800 }[plan.belt] * Number(plan.pile);
    for (const t of plan.targets) t.rate = Number((Math.ceil(t.rate / perBelt * 100 - 1e-9) / 100 * perBelt).toFixed(3));
  } else if (alt) plan.beltless = true;
  events.send('calc', { detail: plan.tower ? 'tower' : plan.beltless ? 'beltless' : 'belt', targets: plan.targets.map((t) => ({ target: t.id ?? t.target, rate: t.rate })) }); // 同旧版 track('calc')
  window.open(`${toolHref('gen', LANG_DIR)}#plan=${encodeURIComponent(JSON.stringify(plan))}`, '_blank', 'noopener');
}

// ---------- 直接改每分钟（大数字、其他目标的数）：按回车或者点别处才算 ----------
// 科技选项那几行不是按钮（li role=button）：回车、空格也当点了
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('[data-act="rate"], [data-act="row-rate"], [data-act="row-count"]')) { e.preventDefault(); e.target.blur(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][data-act]:not(button)')) { e.preventDefault(); e.target.click(); }
});
// 清单里一行的每分钟、台数（同旧版：改了，所有目标按同一个比例跟着变，比如「我只有 8 台研究站，能做多少」）
// 手机弹出键盘或继续滚动时，表头可能已经在屏幕上方。
let editing = null, footer = null;
function syncHint() {
  if (!editing) return;
  const offscreen = matchMedia('(max-width: 640px)').matches && $('.nx-thead').getBoundingClientRect().bottom <= (window.visualViewport?.offsetTop ?? 0);
  if (offscreen && !footer) {
    const sub = $('.cl-hot .nx-hot-s');
    footer = { sub, text: sub.textContent };
    sub.textContent = SCALE;
  } else if (!offscreen && footer) {
    footer.sub.textContent = footer.text;
    footer = null;
  }
}
function endHint() {
  if (!editing) return;
  delete editing.dataset.edit;
  if (footer) footer.sub.textContent = footer.text;
  editing = footer = null;
}
addEventListener('scroll', syncHint, { passive: true });
addEventListener('resize', syncHint);
window.visualViewport?.addEventListener('scroll', syncHint);
window.visualViewport?.addEventListener('resize', syncHint);
document.addEventListener('focusin', (e) => {
  const act = e.target.dataset?.act;
  if (act !== 'row-rate' && act !== 'row-count') return;
  editing = $('.nx-cal .nx-table');
  editing.dataset.edit = act;
  syncHint();
});
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!el.matches?.('[data-act="row-rate"], [data-act="row-count"]')) return;
  endHint();
  if (el.textContent.trim() === el.dataset.v) return; // 没改（台数写的是往上取整的，照原样离开不能当改成整数）
  const row = last?.rows.find((r) => r.name === el.dataset.key), v = Number(el.textContent.replace(/[,\s]/g, ''));
  const was = el.dataset.act === 'row-rate' ? row?.need : row?.u?.count;
  if (!(v > 0) || !(was > 0)) return update();
  const k = v / was;
  if (Math.abs(k - 1) < 1e-9) return;
  commit((s) => { for (const g of s.goals) g.rate = Number((g.rate * k).toFixed(3)); });
});
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!el.matches?.('[data-act="rate"]')) return;
  if (el.dataset.shown != null && el.textContent === el.dataset.shown) return; // 大数字点进去没改：不写回（写的可能是舍过的数）
  const i = Number(el.dataset.i ?? 0), v = Number(el.textContent.replace(/[,\s]/g, ''));
  if (!(v > 0) || !c.state.goals[i]) return update();
  if (Math.abs(v - c.state.goals[i].rate) < 1e-9) return;
  commit((s) => { s.goals[i].rate = v; });
});

// ---------- 分享：这一页的地址加 ?s=<短码>（同旧版 copyShare 的写法） ----------
wireBigNumber();
wireTopbar(undefined, {
  tool: 'calc',
  shareUrl: () => {
    const plan = c.sharePlanOf(last);
    const code = plan && encodeShare(plan);
    return `${location.origin}${location.pathname}${code ? `?s=${code}` : ''}`;
  },
  onShare: (r) => { if (r === 'copied' || r === 'shared') events.send('share', { detail: 'link' }); },
});

// ---------- 别的页面改了科技选项、别的标签页存了设置 ----------
watch({
  onTech: (diff) => { if (!hold && c.putTech(c.state, diff)) { save(c.state); update(); } },
  onState: () => { if (!hold) { load(); closeMenu(); update(); } },
});

// ---------- 地址里带来的：分享短码 ?s=、蓝图生成器带回来的 #plan=（读完去掉，刷新不再开） ----------
function bringBack(targets, p) {
  const r = c.bringBack(targets, p);
  if (!r) return;
  if (r.none) { if (!r.share) toast('蓝图生成器的目标计算器里没有，没带回来'); return; }
  c.state = r.state;
  hold = r.share;
  toast(r.share ? '换成了分享链接里的目标' : '换成了蓝图生成器的目标');
}
{
  const params = new URLSearchParams(location.search);
  if (params.has('s')) {
    const code = params.get('s');
    params.delete('s');
    const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    const p = decodeShare(code);
    if (p && !p.tower) bringBack(p.targets, p);
  }
  const m = /(?:^#|&)plan=([^&]*)/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const p = JSON.parse(decodeURIComponent(m[1]));
      if (Array.isArray(p?.targets)) bringBack(p.targets, p);
    } catch { /* 坏的方案当没有 */ }
  }
}
if (!hold) {
  // 全站那份里还没有的几项（第一次打开）：照现在的记上
  const had = readTech();
  const miss = Object.entries(c.techOf(c.state)).filter(([k]) => !(k in had));
  if (miss.length) writeTech(Object.fromEntries(miss));
  save(c.state);
  if (merged) toast('以前的几个页面并成了一页');
}
update();
