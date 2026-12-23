// 图下的接口和检查沿用旧版 fillPorts、fillNotes、fillFlatPorts。站口和库存分开列，同一种料不一定只接一个口。
// 规划器自己的过程和来由打到控制台（dev）。用到才下，和 draw.js 一起
import { num } from '../../lib/format.js';
import { extraNote, shortNotes } from '../../../src/extra-note.js';
import { SORTER } from './parts.js';

const ROLE_NAMES = ['仓储', '供应', '需求'];
const fmt = (v) => num(v, 1);
/** 蓝图里实际的设置：本地、星际一样写一个，不一样分开写 */
const cfgTxt = (x) => (x.localRole === x.remoteRole ? ROLE_NAMES[x.localRole] : `本地${ROLE_NAMES[x.localRole]}、星际${ROLE_NAMES[x.remoteRole]}`);
const roleTxt = (r) => (r === 'supply' ? '供应' : r === 'warper' ? '星际需求' : '需求');

/** 共享翘曲器这几句（同旧版 warperNote） */
function warperNote(w) {
  if (!w?.of) return [];
  if (w.n === w.of) return ['每座物流站都存一格空间翘曲器（星际需求）。'];
  if (w.linked == null) return [`${w.n} 座物流站存一格空间翘曲器（星际需求），另外 ${w.of - w.n} 座满了放不下。`];
  return [`${w.n} 座物流站存一格空间翘曲器，${w.linked} 座通过传送带接收。`, ...(w.notes ?? [])];
}

/** 「接口」：物流站居中的按站列出存什么、哪几个口；阵列列出入口出口；靠边的写从哪一边第几行送入、出来。flat 是无带蓝图 */
export function portsOf(d, nameOf, { flat = false } = {}) {
  if (flat) {
    const rows = (d.stationCfg ?? []).map((cfg, k) => `物流站 ${k + 1}：${cfg.storage.filter((x) => x.itemId).map((x) => `${nameOf(x.itemId)}（${cfgTxt(x)}）`).join('、')}`);
    return rows.length ? rows : ['没有物流站'];
  }
  if (d.stations?.length) {
    return d.stations.map((st, k) => {
      const cfg = d.stationCfg?.[k]?.storage?.filter((x) => x?.itemId);
      const stock = cfg?.length
        ? cfg.map((x) => ({ item: nameOf(x.itemId), role: x.localRole != null && x.remoteRole != null ? cfgTxt(x) : '', max: x.max }))
        : (st.items ?? []).map((it) => ({ item: it.name, role: it.role ? roleTxt(it.role) : '' }));
      // 库存照存储格的顺序。站口从 0 开始，同种物品能接好几个口。
      const max = stock[0]?.max;
      const common = max != null && stock.every((x) => x.max === max) ? max : null;
      const ports = (st.ports ?? []).slice().sort((a, b) => a.slot - b.slot);
      return { station: k + 1, x: st.x, y: st.y, common, stock, ports };
    });
  }
  const ports = d.ports ?? [];
  if (d.array && ports.length) return ports.map((p) => `${p.kind === 'in' ? '原料入口' : '成品出口'} · ${p.item} ${fmt(p.rate)}/分`);
  const lines = ports
    .slice()
    .sort((a, b) => (a.kind === b.kind ? b.y - a.y : a.kind === 'in' ? -1 : 1))
    .map((p) => (p.kind === 'in' ? `${p.item} ${fmt(p.rate)}/分，从${p.side}边第 ${p.y} ${p.unit ?? '行'}送入` : `成品 ${p.item} ${fmt(p.rate)}/分，从${p.side}边第 ${p.y} ${p.unit ?? '行'}出来`));
  return lines.length ? lines : ['没有外部接口。'];
}

/** 按哪片纬度排的：贴的时候别转 90°（同旧版 zoneNote） */
function zoneNote(d) {
  if (d.tall) return [{ t: `这张高 ${d.tall.rows} 行，高纬度贴不下，只能贴在赤道附近。`, err: true }];
  if (d.reach) return [{ t: `能贴到南北纬 ${d.reach}°。粘贴时别转向。` }];
  if (d.zone && d.array && d.ports?.length) return [{ t: '粘贴时别转向。' }];
  if (d.zone) return [{ t: `按${d.zone.name}（${d.zone.from}°~${d.zone.to}°）最窄的格子排的：贴的时候别转 90°，东西向的间距是照这个方向留的。` }];
  return [];
}
/** 排不出可行的图时按问题种类合并成几行（同旧版的 PEN） */
const PEN = { tracks: '通道里带子太多，分拣器够不着', slots: '工厂一侧要接的物品超过分拣器位', shortfall: '有工厂取不到料', clash: '上下两行的分拣器撞在同一列', slow: '分拣器不够快', belt: '带子流量超过单条带运力', level: '高架叠不下', route: '有带子接不上', spray: '有带子留不出喷涂机的位置', power: '有工厂不在供电范围内', width: '超过宽度上限', height: '超过长度上限' };

/** 出图后试跑的话（web/src/worker.js 的 yieldGuard，同旧版 flowNotes）：产不够写实际能产多少；多放了工厂的写几台、为什么 */
function flowNotes(d) {
  const li = shortNotes(d.flow, fmt).map((x) => ({ t: `${x.name}实际约产 ${x.got}/分，要的是 ${x.rate}。`, err: true }));
  const extra = d.feasible ? extraNote(d.extra, (id) => SORTER[id]) : '';
  if (extra) li.push({ t: extra });
  return li;
}

/**
 * 「检查」：li [{ t 一句话, err 要改的（红）, ok 通过 }]，dev 是控制台里看的细节。flat：无带蓝图不报（DSQ 的槽位写法、隔空连带子是无带流本来的样子），
 * li 是 null，这一栏藏起来（同旧版）
 */
export function notesOf(d, { flat = false } = {}) {
  const li = [], dev = [];
  const check = d.check ?? { ok: true, errors: [], warnings: [] }, validate = d.validate ?? { errors: [] }, m = d.metrics ?? {};
  if (flat) return { li: null, dev: [...(check.errors ?? [])] };
  if (d.array) {
    for (const e of check.errors ?? []) li.push({ t: e, err: true });
    dev.push(...(check.warnings ?? []));
    for (const n of d.array.notes ?? []) li.push({ t: n });
    li.push(...zoneNote(d));
    if (d.array.legend != null) { if (d.array.legend) li.push({ t: d.array.legend }); }
    else if (d.array.plan?.engine === 'anneal') li.push({ t: '图中字母是各个氢循环（每个接物流站一个出站口、一个进站口）；三角指向分馏塔的产物口。半层的是重氢跨过回程带的那一节，1 层的是增产剂带，分在 L2、L3 查看。' });
    else li.push({ t: '图中 A~D 是四个氢循环（各接物流站一个出站口）；三角指向分馏塔的产物口。原图的高架有两种高度（0.5 和 1 层），分在 L2、L3 查看。' });
    return { li, dev };
  }
  if (check.ok && d.feasible && d.flow?.ok !== false) li.push({ t: '检查通过。', ok: true });
  li.push(...flowNotes(d));
  dev.push(...(check.warnings ?? []));
  const kinds = new Map();
  for (const p of d.penalties ?? []) {
    const k = kinds.get(p.kind) ?? { n: 0, msg: p.msg };
    k.n++;
    kinds.set(p.kind, k);
  }
  const hard = [...kinds].filter(([k]) => !['aspect', 'long', 'fill'].includes(k)).sort((a, b) => b[1].n - a[1].n);
  for (const [k, v] of hard.slice(0, 4)) li.push({ t: `${PEN[k] ?? k}${v.n > 1 ? `（${v.n} 处）` : ''}，比如：${v.msg}`, err: true });
  if (hard.length > 4) li.push({ t: `还有 ${hard.slice(4).map(([k]) => PEN[k] ?? k).join('、')}。`, err: true });
  for (const k of ['aspect', 'long']) if (kinds.has(k)) li.push({ t: kinds.get(k).msg });
  dev.push(...(d.penalties ?? []).map((p) => p.msg));
  if (d.feasible) {
    for (const e of check.errors ?? []) li.push({ t: e, err: true });
    for (const e of validate.errors ?? []) li.push({ t: e, err: true });
  } else {
    if (check.errors?.length) li.push({ t: `贴进游戏会有 ${check.errors.length} 处断带、分拣器够不着这类问题。`, err: true });
    dev.push(...(check.errors ?? []), ...(validate.errors ?? []));
  }
  if (m.stationFallback) li.push({ t: '物流站没放进空地，改成了靠左侧站列。可以在「外部供应」里拆出一部分再试。', err: true });
  for (const s of m.splitFit ?? []) dev.push(`拆带凑整：${s.item} 多放 ${s.to - s.from} 台${s.factory}（${s.from} → ${s.to}），分 ${s.belts} 条带才凑得齐`);
  if (!d.feasible && m.factories > 120) li.push({ t: '产线太大，排不下。可以在「外部供应」里把电路板、处理器这类中间产物设为外部供应，分开生成。', err: true });
  const tech = [m.lifted && '直上直下的垂直传送带', m.steep && '一格升一层的陡坡'].filter(Boolean);
  const unlock = tech.length && !m.noLift ? '需解锁「超级磁场发生器」' : '';
  if (unlock) li.push({ t: `用到${tech.join('和')}，前期没解锁「超级磁场发生器」时建不了。` });
  if (d.metrics && !m.power) li.push({ t: '没放供电，贴好后自己补。' }); // 跨线图没有 metrics，供电两块里都有
  li.push(...zoneNote(d));
  const ad = d.addons;
  if (ad?.spray) {
    const st = [...new Set((ad.lines ?? []).map((x) => x.match(/^物流站 (\d+)/)?.[1]).filter(Boolean))];
    li.push({ t: `${st.length ? `物流站 ${st.join('、')} 里放增产剂` : '增产剂从边缘的入口送进来'}，约 ${fmt(ad.spray.rate)}/分。` });
    dev.push(`增产剂带 ${ad.lines?.length ?? 0} 条：${(ad.lines ?? []).join('、')}；吃到增产的配方：${(ad.spray.units ?? []).join('、')}`);
  }
  if (ad?.warper) li.push(...warperNote(ad.warper).map((t) => ({ t })));
  dev.push(...(ad?.notes ?? []));
  if (d.byproducts?.length) li.push({ t: `副产物 ${d.byproducts.map((b) => `${b.name} ${fmt(b.rate)}/分`).join('、')} 单独一条带送出${d.stations?.length ? '进物流站' : '，要接走，不然会堵'}。` });
  return { li, dev, unlock };
}
