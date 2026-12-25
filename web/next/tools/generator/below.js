// 图下的接口和检查沿用旧版 fillPorts、fillNotes、fillFlatPorts。站口和库存分开列，同一种料不一定只接一个口。
// 规划器自己的过程和来由打到控制台（dev）。用到才下，和 draw.js 一起
import { num } from '../../lib/format.js';
import { extraNote, shortNotes } from '../../../src/extra-note.js';
import { cutPlan } from '../../../src/big-note.js';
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

/**
 * 切块拼成的大图（worker.js 的 bigRun，结果里的 mosaic）「检查」里的几条 [{ t, err }]：产量不够的块（红）、几种块几份、怎么贴、
 * 块之间运什么、还要从外面送多少、副产物要运走、哪几座站缺翘曲器、运输科技要高。原句同旧版 web/src/big-note.js 的 mosaicNotes（那边写成 <li>，这边一句一项）；
 * 块之间运的东西多于 5 样时只列 4 样，后面写还有几样（旧版收进「还有 N 样」的折叠里）
 */
const LISTED = 4;
export function mosaicLines(m) {
  const high = m.north ? [`线南 ${m.w}×${m.south}，线北 ${m.north}×${m.h - m.south}。`, '贴的时候吸到 46.8° 线上，别转方向。'] : [`整张 ${m.w} 列 × ${m.h} 行。`, '贴在 28.8° 到 46.8° 之间，别转方向。'];
  const li = [
    ...(m.short ?? []).map((x) => ({ t: x.share > 0 ? `「${x.name}」这块只能产出要的 ${Math.floor(x.share * 100)}%。` : `「${x.name}」这块没试跑成，产量没核对。`, err: true })),
    { t: `${m.kinds} 种块，共 ${m.copies} 份。` },
    ...(m.high ? high : [`整张 ${m.w} 列 × ${m.h} 行。`, '只能贴在赤道附近，别转方向。']).map((t) => ({ t })),
  ];
  // spots：南北 7 个位置里几个贴得下
  if (!m.high && m.spots < 7) li.push({ t: '贴不下就往南或往北挪 5 行。' });
  const between = m.between ?? [];
  if (between.length) {
    const row = (x) => `${x.name} ${fmt(Math.min(x.need, x.supply))}/分`; // 只写图里自己做、自己用的那部分
    const shown = between.length > LISTED + 1 ? LISTED : between.length; // 只多一样就不收了
    const more = between.length - shown;
    li.push({ t: `块之间靠物流站运：${between.slice(0, shown).map(row).join('、')}${more ? `，还有 ${more} 样` : ''}。` });
  }
  for (const x of between) if (x.supply < 0.99 * x.need) li.push({ t: `${x.name}还要从外面送 ${fmt(x.need - x.supply)}/分。` });
  for (const x of m.spill ?? []) li.push({ t: `多出${x.name} ${fmt(x.rate)}/分，要运走，不然会堵。` });
  if (m.dry?.length) li.push({ t: `物流站 ${m.dry.join('、')} 接不上翘曲器带，也没有空格存翘曲器。` });
  li.push({ t: '运输机、运输船的科技要高，不然料送不够。' });
  return li;
}
/** 大图的「接口」：一种块贴好几份，存的东西一样的站并成一行，写几座（同旧版 big-note.js 的 stationRows）。storageOf(站) 是这座站存什么的那几个字 */
export function stationGroups(cfgs, storageOf) {
  const same = new Map();
  cfgs.forEach((cfg, k) => {
    const s = storageOf(cfg);
    (same.get(s) ?? same.set(s, []).get(s)).push(k + 1);
  });
  return [...same].map(([s, at]) => (at.length > 1 ? `${at.length} 座物流站：${s}` : `物流站 ${at[0]}：${s}`));
}
/** 跨线图（高纬度排太高时，worker.js 的 tallHigh → crossRun）出图后的几句：两块多大、怎么贴；两块各做各的写线北做几成；太长的写调低产量（同旧版状态栏，一句一项，外语页按句翻） */
function crossLines(c) {
  return [
    `跨线图：线南 ${c.south.x}×${c.south.y}、线北 ${c.north.x}×${c.north.y}。贴的时候吸到 46.8° 线上。`,
    c.northShare ? `两块各做各的，互不相连，线北做 ${c.northShare}%。` : '',
    c.long ? '图太长，产量调低会方正些。' : '',
  ].filter(Boolean).map((t) => ({ t }));
}

/** 「接口」：物流站居中的按站列出存什么、哪几个口；阵列列出入口出口；靠边的写从哪一边第几行送入、出来。flat 是无带蓝图 */
export function portsOf(d, nameOf, { flat = false } = {}) {
  const storageOf = (cfg) => cfg.storage.filter((x) => x.itemId).map((x) => `${nameOf(x.itemId)}（${cfgTxt(x)}）`).join('、');
  // 大图：一样的站并成一行；跨线图：两块各有物流站，列每座存什么（位置在图上看），后面接共享翘曲器那几句（同旧版 fillFlatPorts）
  if (d.mosaic) {
    const rows = stationGroups(d.stationCfg ?? [], storageOf);
    return rows.length ? rows : ['没有物流站'];
  }
  if (d.cross) {
    const rows = (d.stationCfg ?? []).map((cfg, k) => `物流站 ${k + 1}：${storageOf(cfg)}`);
    return [...(rows.length ? rows : ['没有物流站']), ...warperNote(d.cross.warper)];
  }
  if (flat) {
    const rows = (d.stationCfg ?? []).map((cfg, k) => `物流站 ${k + 1}：${storageOf(cfg)}`);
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
 * li 是 null，这一栏藏起来（同旧版）。cut：这个网站能切块排（有「Rust 加速」、没灰掉），排不成又差一样设置就能切的写差哪样（worker.js 的 cutHint）
 */
export function notesOf(d, { flat = false, cut = false } = {}) {
  const li = [], dev = [];
  const check = d.check ?? { ok: true, errors: [], warnings: [] }, validate = d.validate ?? { errors: [] }, m = d.metrics ?? {};
  if (flat) {
    // 照建设纬度查出会撞的、长宽比守不住的要告诉玩家（同旧版状态栏）；别的几条照旧只进控制台
    const hit = d.lat ? (check.errors ?? []).filter((e) => /^(?:[^：]*：)?东西向按/.test(e)) : [];
    const li = [...hit.slice(0, 3).map((t) => ({ t, err: true })), ...(!hit.length && d.zone?.limitMiss ? [{ t: '宽、长上限守不住，照最接近的出了', err: true }] : [])];
    return { li: li.length ? li : null, dev: [...(check.errors ?? [])] };
  }
  // 大图：检查报的（红）、试跑产不够的，再写几种块、怎么贴、块之间运什么；不写「检查通过」（同旧版 showFlat）
  if (d.mosaic) {
    for (const e of check.errors ?? []) li.push({ t: e, err: true });
    li.push(...flowNotes(d), ...mosaicLines(d.mosaic));
    dev.push(...(check.warnings ?? []));
    return { li, dev };
  }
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
  if (!d.feasible && d.cutWhy && cut) li.push({ t: '产线太大，一张图排不下。', err: true }, { t: cutPlan({ why: d.cutWhy }), err: true }); // 同旧版 cutFix
  else if (!d.feasible && m.factories > 120) li.push({ t: '产线太大，排不下。可以在「外部供应」里把电路板、处理器这类中间产物设为外部供应，分开生成。', err: true });
  const tech = [m.lifted && '直上直下的垂直传送带', m.steep && '一格升一层的陡坡'].filter(Boolean);
  const unlock = tech.length && !m.noLift ? '需解锁「超级磁场发生器」' : '';
  if (unlock) li.push({ t: `用到${tech.join('和')}，前期没解锁「超级磁场发生器」时建不了。` });
  if (d.metrics && !m.power) li.push({ t: '没放供电，贴好后自己补。' }); // 跨线图没有 metrics，供电两块里都有
  if (d.cross) li.push(...crossLines(d.cross));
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
