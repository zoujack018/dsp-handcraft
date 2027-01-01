// 出图以后要跟玩家说的话，沿用旧版 fillNotes。页面上只写要改的（err）和非知道不可的（must），别的和规划器自己的过程一起打到控制台（dev）。
// 上页面的分两截：h 哪里、出了什么事（牌子的标题，一眼看得懂），t 为什么、怎么办，标题说得清的不写 t。切块、跨线、站列、试跑这些是我们自己的说法，不上页面。
// 一样东西要运走、要接走、要从外面送，贴在哪片纬度、别转方向，要贴几次，站放在边上：用户 12/30 从牌子上去掉了，只进控制台，别再加回来（docs/decisions.md）。
// 用到才下，和 draw.js 一起
import { num } from '../../lib/format.js';
import { passes } from '../../../src/checks.js';
import { extraNote, lackNotes, shortNotes, smallRate, sprayText } from '../../../src/extra-note.js';
import { cutPlan } from '../../../src/big-note.js';
import { SORTER, upgradeSay } from './parts.js';

const fmt = (v) => num(v, 1);
function spillNote(x, cross) {
  const n = x.extra ? smallRate(x.rate, fmt) : fmt(x.rate);
  return { t: `${x.name}要运走：${cross ? `按出口带标数，多出 ${n}/分` : `每分钟多出 ${n} 个`}，不运走会堵。` };
}

/** 共享翘曲器这几句（同旧版 warperNote） */
function warperNote(w) {
  if (!w?.of) return [];
  if (w.n === w.of) return ['每座物流站都存一格空间翘曲器（星际需求）。'];
  if (w.linked == null) return [`${w.n} 座物流站存一格空间翘曲器（星际需求），另外 ${w.of - w.n} 座满了放不下。`];
  return [`${w.n} 座物流站存一格空间翘曲器，${w.linked} 座通过传送带接收。`, ...(w.notes ?? [])];
}

/**
 * 切块拼成的大图（worker/big.js 的 bigRun，结果里的 mosaic）的几条 [{ h, t, err, must }]：产量不够的（红）、哪几座站缺翘曲器；
 * 没有 h 的只进控制台（几种块几份、贴在哪、块之间运什么、还要从外面送多少、多出来的要运走、运输科技要高，东西多于 5 样时只列 4 样）
 */
const LISTED = 4;
export function mosaicLines(m) {
  const paste = !m.high ? `只能贴在赤道附近，别转方向。${m.spots < 7 ? '贴不下就往南或往北挪 5 行。' : ''}` // spots：南北 7 个位置里几个贴得下
    : m.north ? '贴的时候对准纬度 46.8°，图会自动吸过去，别转方向。' : '贴在纬度 28.8° 到 46.8° 之间，别转方向。';
  const li = [
    ...(m.short ?? []).map((x) => (x.share > 0 ? { h: `「${x.name}」产量不够`, t: `只能产出要的 ${Math.floor(x.share * 100)}%。`, err: true } : { h: `「${x.name}」的产量没核对`, t: '可能不够，贴好后看一眼。', err: true })),
    { t: `${m.kinds} 种块，共 ${m.copies} 份。` },
    { t: paste },
  ];
  const between = m.between ?? [];
  if (between.length) {
    const row = (x) => `${x.name} ${fmt(Math.min(x.need, x.supply))}/分`; // 只写图里自己做、自己用的那部分
    const shown = between.length > LISTED + 1 ? LISTED : between.length; // 只多一样就不收了
    const more = between.length - shown;
    li.push({ t: `块之间靠物流站运：${between.slice(0, shown).map(row).join('、')}${more ? `，还有 ${more} 样` : ''}。` });
  }
  for (const x of between) if (x.supply < 0.99 * x.need) li.push({ t: `要从外面送${x.name}：每分钟 ${fmt(x.need - x.supply)} 个。` });
  for (const x of m.spill ?? []) li.push(spillNote(x));
  if (m.dry?.length) li.push({ h: `物流站 ${m.dry.join('、')} 没有空间翘曲器`, t: '', must: true });
  li.push({ t: '运输机、运输船的科技要高，不然料送不够。' });
  return li;
}
/** 南北两块的图（高纬度排太高时，worker/line.js 的 tallHigh → crossRun）怎么贴；北边做几成、太长的写调低产量只进控制台 */
function crossLines(c) {
  return [
    { h: '贴的时候对准纬度 46.8°', t: '', must: true },
    c.northShare ? { t: `两块各做各的，互不相连，线北做 ${c.northShare}%。` } : null,
    c.long ? { t: '图太长，产量调低会方正些。' } : null,
  ].filter(Boolean);
}

/** 按哪片纬度排的：贴在哪、贴的时候别转 90°（同旧版 zoneNote），只进控制台 */
function zoneNote(d) {
  if (d.tall) return [{ t: `只能贴在赤道附近：这张高 ${d.tall.rows} 行，高纬度贴不下。` }];
  if (d.reach) return [{ t: `能贴到南北纬 ${d.reach}°，粘贴时别转向。` }];
  if (d.zone && d.array && d.ports?.length) return [{ t: '粘贴时别转向。' }];
  if (d.zone?.ring) return [{ t: '粘贴时别转向。' }]; // 全球里绕着纬线一圈圈排的：每圈照自己那一行的格宽放，没有最窄的一说
  if (d.zone) return [{ t: '贴的时候别转方向：格子越靠近两极越窄，转了建筑可能撞在一起。' }]; // 东西向的间距照这片纬度最窄的格留的
  return [];
}
/** 软的几种：排成了也会有，不算没排成的原因 */
const SOFT = new Set(['aspect', 'long', 'fill']);
/** 毛病全是分拣器慢、后台又没说该升的（送得过来，只是没有余量）：升一档就有余量了 */
function slowUp(d) {
  const kinds = (d.penalties ?? []).map((p) => p.kind).filter((k) => !SOFT.has(k)), a = d.sorterAdvice;
  if (!kinds.length || kinds.some((k) => k !== 'slow') || !a?.worst || !a.tier) return null;
  return { main: 'sorter', sorter: String(a.tier), why: '分拣器不够快：' };
}
/** 毛病出在带子上的几种（tracks 也管够不着带子的分拣器） */
const BELT_BAD = ['tracks', 'slots', 'shortfall', 'clash', 'level', 'route', 'belt'];
/**
 * 不能用的那张怎么说：{ title 毛病出在哪, why 为什么, fix 怎么办, up 该升级的, mark 图上标哪几种毛病（faults.js）}。规划器自己的话（第几号通道要几条轨道）只进控制台。
 * cut：这个网站能切块排（用得了 Rust 引擎），排不成又差一样设置就能切的写差哪样（worker/big.js 的 cutHint）
 */
export function failOf(d, { cut = false } = {}) {
  const up = d.upgrade ?? slowUp(d), m = d.metrics ?? {}, check = d.check ?? {}, slow = { kinds: ['slow'] }, belts = { kinds: BELT_BAD };
  if (up) {
    const { title, text } = upgradeSay(up, d.sorterAdvice?.worst);
    return { title, why: text, fix: '', up, mark: { kinds: [...(up.sorter ? slow.kinds : []), ...(up.main === 'sorter' && up.belt ? BELT_BAD : [])], item: up.item } }; // 按钮升哪几样就标哪几样
  }
  const n = new Map();
  for (const { kind } of d.penalties ?? []) if (!SOFT.has(kind)) n.set(kind, (n.get(kind) ?? 0) + 1);
  if (n.size === 1 && n.has('slow')) return { title: '分拣器不够快', why: '分拣器已经是最快的。', fix: '换慢一档的设备再排。', mark: slow };
  const less = '把产量改小一点，或者再排一次。';
  if (d.array || !n.size) return { title: '这张图不能用', why: check.advice ?? (d.array && check.errors?.[0]) ?? `贴进游戏会有 ${check.errors?.length || ''} 处断带、分拣器够不着这类问题。`.replace('  ', ' '), fix: d.array || check.advice ? '' : less };
  const big = { title: '产线太大，一张图排不下', why: BELT_BAD.some((k) => n.has(k)) ? '有些带子没排好。' : '', mark: belts };
  if (cut && d.cutWhy && (m.factories > 120 || m.stationFallback)) return { ...big, fix: cutPlan({ why: d.cutWhy }) };
  if (m.factories > 120) return { ...big, fix: '把产量改小，或者把电路板、处理器这类中间产物设为外部供应，分开生成。' };
  n.delete('slow'); // 带子挤的时候分拣器离得远，慢是跟着来的
  const [top] = [...n].sort((a, b) => b[1] - a[1])[0];
  if (top === 'width' || top === 'height') return { title: '超过了你设的宽、长上限', why: '', fix: '把上限调大，或者把产量改小一点。' };
  if (top === 'power') return { title: '有工厂没通电', why: '供电设施放不下。', fix: less, mark: { kinds: ['power'] } };
  if (top === 'spray') return { title: '喷涂机放不下', why: '', fix: less, mark: { kinds: ['spray'] } };
  return { title: '带子排不开', why: '工厂之间的带子太多了。', fix: less, mark: belts };
}
/**
 * 画好了，但有事要玩家知道的：{ title, text 一样一行（字，或者 { h, t }）, act, word, bad 有毛病（没有就只是提醒，不标红）}；没事是 null。
 * 标题直接写出了什么事（产量差多少、哪几样要接走、哪座站缺翘曲器），不写「几处要看」；不止一件的，头一件当标题，别的一件一行
 */
export function warnOf(d, { flat = false } = {}) {
  const li = (notesOf(d, { flat }).li ?? []).filter((x) => x.h), short = shortNotes(d, fmt), flow = flowNotes(d).map((x) => x.t);
  const err = li.filter((x) => x.err && !(short.length && flow.includes(x.t))), all = [...err, ...li.filter((x) => x.must && !x.err)].map(({ h, t }) => ({ h, t }));
  if (short.length) {
    const less = d.flow.goals.filter((x) => x.short).map((x) => 1 - x.got / x.rate), worst = short[less.indexOf(Math.max(...less))]; // 标题和下面说的是同一种：差得最多的
    const more = short.length > 1 ? `还有 ${short.length - 1} 样也不够。` : '';
    return { bad: true, title: `产量差 ${Math.max(1, Math.round(Math.max(...less) * 100))}%`, text: [`${worst.name}每分钟约产 ${worst.got} 个，要的是 ${worst.rate} 个。${more}`, ...all], act: 'regen', word: '换个排法' };
  }
  if (!all.length) return null;
  const [top, ...rest] = all;
  return { bad: err.length > 0, title: top.h, text: [...(top.t ? [top.t] : []), ...rest] };
}

/** 出图后试跑的话（web/src/worker/judge.js 的 yieldGuard，同旧版 flowNotes）：产不够写实际能产多少；多放了工厂的写几台、为什么 */
function flowNotes(d) {
  const li = shortNotes(d, fmt).map((x) => ({ h: '产量不够', t: `${x.name}实际约产 ${x.got}/分，要的是 ${x.rate}。`, err: true }));
  li.push(...lackNotes(d, fmt).map((t) => ({ h: '产量没核对', t, err: true })));
  const extra = d.feasible ? extraNote(d.extra, (id) => SORTER[id]) : '';
  if (extra) li.push({ t: extra });
  return li;
}

/**
 * li [{ h 出了什么事, t 为什么、怎么办, err 要改的（红）, must 贴的时候非知道不可, ok 通过 }]（err、must 的都有 h，没有 h 的只进控制台），dev 是控制台里看的细节。flat：无带蓝图不报（DSQ 的槽位写法、隔空连带子是无带流本来的样子），
 * li 是 null，这一栏藏起来（同旧版）。不能用的那张为什么不能用在牌子上说（failOf），这里不写
 */
const PILED = /^接进来的原料要叠 (\S+) 层/;
/** 阵列、一塔一物自己写的一句（fractionate、tower/onetower.js）：接进来的带子要叠几层（单层的不够运）上页面，别的只进控制台（要贴几次写在底栏读数和复制以后那句里） */
function arrayNote(t) {
  const k = PILED.exec(t)?.[1];
  return k ? { h: `送进来的原料要叠 ${k} 层`, t: '不叠就不够用。', must: true } : { t };
}
export function notesOf(d, { flat = false } = {}) {
  const li = [], dev = [];
  const check = d.check ?? { ok: true, errors: [], warnings: [] }, validate = d.validate ?? { errors: [] }, m = d.metrics ?? {};
  const extra = (d.byproducts ?? []).filter((b) => b.extra).map((b) => spillNote(b, d.cross));
  if (flat) {
    // 照建设纬度查出会撞的、长宽比守不住的要告诉玩家（同旧版状态栏）；别的几条照旧只进控制台
    const hit = d.lat ? (check.errors ?? []).filter((e) => /^(?:[^：]*：)?东西向按/.test(e)) : [];
    const li = hit.length ? [{ h: '贴下去会撞', t: `有 ${hit.length} 处建筑挨得太近。`, err: true }]
      : d.zone?.limitMiss ? [{ h: '超过了你设的宽、长上限', t: '排不进去，出的是最接近的一张。', err: true }] : [];
    return { li: li.length ? li : null, dev: [...(check.errors ?? []), ...extra.map((x) => x.t)] };
  }
  // 大图：检查报的（红）、试跑产不够的，再写几种块、怎么贴、块之间运什么；不写「检查通过」（同旧版 showFlat）
  if (d.mosaic) {
    dev.push(...(check.errors ?? []));
    li.push(...flowNotes(d), ...mosaicLines(d.mosaic));
    dev.push(...(check.warnings ?? []));
    return { li, dev };
  }
  if (d.array) {
    dev.push(...(check.errors ?? []));
    dev.push(...(check.warnings ?? []));
    for (const n of d.array.notes ?? []) li.push(arrayNote(n));
    li.push(...zoneNote(d));
    if (d.array.legend != null) { if (d.array.legend) li.push({ t: d.array.legend }); }
    else if (d.array.plan?.engine === 'anneal') li.push({ t: '图中字母是各个氢循环（每个接物流站一个出站口、一个进站口）；三角指向分馏塔的产物口。半层的是重氢跨过回程带的那一节，1 层的是增产剂带，分在 L2、L3 查看。' });
    else li.push({ t: '图中 A~D 是四个氢循环（各接物流站一个出站口）；三角指向分馏塔的产物口。原图的高架有两种高度（0.5 和 1 层），分在 L2、L3 查看。' });
    return { li, dev };
  }
  if (passes(d)) li.push({ t: '检查通过。', ok: true });
  li.push(...flowNotes(d));
  dev.push(...(check.warnings ?? []));
  for (const k of ['aspect', 'long']) { const p = d.penalties?.find((x) => x.kind === k); if (p) li.push({ t: p.msg }); }
  dev.push(...(d.penalties ?? []).map((p) => p.msg));
  dev.push(...(check.errors ?? []), ...(validate.errors ?? [])); // 写的是第几格、第几条通道，玩家看不懂：页面上只写可能有地方接不上
  if (d.feasible && check.ok && validate.errors?.length) li.push({ h: '可能有地方没接上', t: '贴好后看看有没有停着的工厂，或者再排一次。', err: true });
  if (m.stationFallback) li.push({ t: '物流站放不进图里，排在了最左边，能用，只是多占地方。' });
  for (const s of m.splitFit ?? []) dev.push(`拆带凑整：${s.item} 多放 ${s.to - s.from} 台${s.factory}（${s.from} → ${s.to}），分 ${s.belts} 条带才凑得齐`);
  const tech = [m.lifted && '直上直下的垂直传送带', m.steep && '一格升一层的陡坡'].filter(Boolean);
  const unlock = tech.length && !m.noLift ? '需解锁「超级磁场发生器」' : '';
  if (unlock) li.push({ t: `用到${tech.join('和')}，前期没解锁「超级磁场发生器」时建不了。` });
  if (d.metrics && !m.power) li.push({ t: '没放供电，贴好后自己补。' }); // 跨线图没有 metrics，供电两块里都有
  if (d.cross) li.push(...crossLines(d.cross));
  li.push(...zoneNote(d));
  const ad = d.addons;
  if (ad?.spray) {
    const st = [...new Set((ad.lines ?? []).map((x) => x.match(/^物流站 (\d+)/)?.[1]).filter(Boolean))];
    li.push({ t: `${st.length ? `物流站 ${st.join('、')} 里放增产剂` : '增产剂从边缘的入口送进来'}，约 ${sprayText(ad.spray.rate, fmt)}/分。` });
    dev.push(`增产剂带 ${ad.lines?.length ?? 0} 条：${(ad.lines ?? []).join('、')}；吃到增产的配方：${(ad.spray.units ?? []).join('、')}`);
  }
  if (ad?.warper) li.push(...warperNote(ad.warper).map((t) => ({ t })));
  const dry = (ad?.warper ?? d.cross?.warper)?.notes?.map((t) => t.match(/^物流站 (\d+) 接不上翘曲器带/)?.[1]).filter(Boolean);
  if (dry?.length) li.push({ h: `物流站 T${dry.join('、T')} 没有空间翘曲器`, t: '换个排法，或自己接带送翘曲器。', must: true });
  dev.push(...(ad?.notes ?? []));
  li.push(...extra);
  const by = (d.byproducts ?? []).filter((b) => !b.extra), rates = by.map((b) => `${b.name} ${fmt(b.rate)}/分`).join('、');
  if (by.length && d.stations?.length) li.push({ t: `副产物 ${rates} 单独一条带送出进物流站。` });
  else if (by.length > 1) li.push({ h: '副产物要接走', t: `${rates}，不接走会堵。`, must: true });
  else if (by.length) li.push({ t: `${by[0].name}要接走：这是副产物，每分钟 ${fmt(by[0].rate)} 个，不接走会堵。` });
  return { li, dev, unlock };
}
