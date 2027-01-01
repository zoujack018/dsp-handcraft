// DIY 的网页那一半（用户 2026/12/31：一层一层叠、在球上摆小件，合成一种）：左边点一张就加上去，球上的小件按住能拖，右边改每一层。
// 拼了什么由后台线程记着（bench-worker.js），这里只发「做一下」，收回来拼好的球
import { angle, cross, dot, latOf, lonOf, RAD, turn } from '../../../../src/sphere/vec.js';
import { circle, front, hit, inward, outward } from './aim.js';
import { deskControls, deskKinds, deskLayers, deskLibrary, deskNote, deskTitle, nothing, target } from './diy-parts.js';
import { colorBlock, COPIES, ordered, sideBlock, statsBlock, strip, topBlock } from './parts.js';

const NOBODY = { row: null, item: null };
/** 从 a 转到 b，抄近路 */
const arc = (a, b) => { const q = [...cross(a, b), 1 + dot(a, b)], l = Math.hypot(...q); return q.map((v) => v / l); };
/**
 * cx 是主页面借给这里用的：put(格子, 内容)、worker() 新开一个后台线程、state（names 配色的次序，only 单看从里数第几层，spin）、info() 配色表、main 主图、
 * lens() 现在的镜头、look({ yaw, pitch }) 转过去、dirty() 重画、here() 人还在不在 DIY、see(哪里) 窄窗口里滚过去、thumbs(格子, 小图)、minis(球) 右栏的小图、lit(球) 乘上光度、marks(球) 有没有收藏、favorites、star(小图) 收藏或取消、order() 新的一批配色
 */
export function createDesk(cx) {
  const { state, put, slot } = cx;
  let worker = null, tab = 'piece', group = 'animal', tiles = [], busy = false, asked = 0, opened = null, swapping = null, batch = 1, names = [], lead = null, came = null;
  let ball = null, sel = NOBODY, undo = false, dyes = null, have = new Map(), grab = null, wake = 0, quiet = 0;
  const spun = new Map(); // 各层现在转过几弧度：半径一改快慢就变，自己记着才不会跳
  const post = (type, data) => worker.postMessage({ type, ...data });
  const rowOf = (key = sel.row) => ball?.rows.find((x) => x.key === key), itemOf = () => rowOf()?.items?.find((x) => x.key === sel.item);
  const layerOf = (row) => ({ rot: ball.sphere.layers[row.id - 1].rot, back: row.back, spun: spun.get(row.key) ?? 0 });
  const far = () => cx.main.model?.far ?? 1, spinning = () => !!state.spin && !itemOf() && !grab;

  // 拖着改的：上一下拼好了再送下一下，中间的跳过。gesture 同一次按住的算一步
  let flying = false, queued = null, gesture = 0, nudges = 0;
  /** 拖着的时候右栏照按下去那一刻的次序排，松手再重排：不然滑杆跟着换了行，就断在手里 */
  let order = null;
  function slideTo(op) { order ??= ball.rows.map((x) => x.key); const m = { op, gesture, quick: true }; if (flying) queued = m; else { flying = true; post('edit', m); } }
  function flush() { if (queued) post('edit', queued); queued = null; }
  function act(op) { flush(); keyed = false; post('edit', { op }); }
  const rest = () => { flush(); gesture++; post('rest'); };
  /** 滑杆的点挪到真正生效的数上：碰着了停住的、撤销了的。按着方向键连调的，停下来再挪，不然会丢几下 */
  let keyed = false, settling = 0;
  const align = () => { for (const x of slot('side').querySelectorAll('.sp-desk [data-slide]')) if (!x.matches(':active')) x.value = x.getAttribute('value'); };
  function settle() { clearTimeout(settling); if (keyed) settling = setTimeout(align, 400); else align(); }

  function hint(t) { const p = cx.hint; clearTimeout(quiet); p.textContent = t; p.hidden = !t; if (t) quiet = setTimeout(() => { p.hidden = true; }, 2600); }
  function select(next) {
    sel = { ...NOBODY, ...next };
    if (state.only != null) state.only = sel.row == null ? null : lookAt(sel.row);
    dyes = null; ask(); draw(); reveal();
    keyed = false; settle(); // 同一根滑杆换成了别的，点也要跟着挪
  }
  /** 选中的那一块滚进右栏看得见的地方，只滚右栏 */
  function reveal() {
    const box = slot('side').parentElement, li = box.querySelector('.sp-desk .watch');
    if (!li) return;
    const a = li.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (a.top < b.top) box.scrollTop += a.top - b.top; else if (a.bottom > b.bottom) box.scrollTop += Math.min(a.bottom - b.bottom, a.top - b.top);
  }
  /** 主图里从里数第几层 */
  const lookAt = (key) => { const i = ball.rows.findIndex((x) => x.key === key); return i < 0 ? null : ball.rows.length - 1 - i; };
  const ask = () => post('dyes', { sel });

  // ---------- 画 ----------
  // 格子和浏览共用：后台晚到的，人已经回浏览了就只记下、不画
  function drawShelf() {
    if (!cx.here()) return;
    put('library', deskLibrary(tab)); put('kinds', deskKinds({ tab, group }));
    put('art', deskNote({ swapping: swapping == null ? null : rowOf(swapping)?.id, opened: opened?.name })); put('band', '');
    const list = opened?.tiles ?? tiles;
    put('strip', list.length ? strip(list, null, busy && !opened, opened || tab === 'piece' ? null : (_, key) => { const t = tiles.find((x) => x.key === key); return t.src.key === 'plain' ? null : cx.marks(t); }, swapping == null ? 'add' : 'swap') : nothing(tab, busy));
    cx.thumbs(slot('strip'), list);
  }
  function drawColor() {
    if (!cx.here()) return;
    const info = cx.info(), p = info.palettes[dyes?.from ?? dyes?.palette] ?? info.palettes.gold, shown = [...p.tones, p.line].map((c, i) => dyes?.shown[i] ?? c), row = rowOf(), item = itemOf();
    put('color', colorBlock(info, { names: state.names, shown, used: shown.map((_, i) => !!dyes?.shown[i]), from: dyes?.from ?? null, own: !!dyes?.colors.some(Boolean), moves: dyes?.moves ?? 1, lead: target(item ? item.name : row ? `第 ${row.id} 层` : null), off: !!ball && !ball.rows.length && !ball.extra }));
  }
  function drawSide() {
    if (!cx.here()) return;
    const held = document.activeElement?.dataset?.slide;
    const b = ball && (ball.rows.length || ball.extra) ? cx.lit(ball) : null, row = rowOf(), i = b && row ? ordered(b).findIndex((l) => l.id === row.id) : null;
    const n = b?.layers.length ?? 0, sky = !n && b?.extra; // 只有戴森云
    put('stats', sky ? statsBlock(sky, true) : statsBlock(b)); put('top', topBlock(state, b?.star));
    put('side', b ? sideBlock(b, b.star, i, null, cx.howOpen(), false, null, deskLayers(b, sel, { limits: dyes?.limits, only: state.only != null, swapping, order })) : '');
    if (held && !document.activeElement?.dataset?.slide) slot('side').querySelector(`[data-slide="${held}"]`)?.focus({ preventScroll: true });
    cx.copyable(n > 0 || !!sky, n > 1 ? `全部 ${n} 层` : COPIES[sky ? 3 : n ? b.sphere.kind : 2]);
  }
  function drawBottom() { if (!cx.here()) return; put('title', deskTitle(ball)); put('controls', deskControls({ undo, empty: !ball?.rows.length && !ball?.extra, spinning: spinning() })); }
  function draw() { drawSide(); drawBottom(); drawColor(); cx.minis(ball); cx.dirty(); }

  // ---------- 后台送来的 ----------
  function fresh({ ball: b, sel: next, say, undo: can, quick }) {
    b.sphere.layers = b.sphere.layers.map((l) => (l.same ? { ...have.get(l.stamp), id: l.id, rot: l.rot, stamp: l.stamp } : l));
    have = new Map(b.sphere.layers.map((l) => [l.stamp, l]));
    ball = b; undo = can; flying = false;
    if (!quick) order = null;
    if (next) sel = { ...NOBODY, ...next };
    if (!itemOf()) sel = { row: rowOf() ? sel.row : null, item: null };
    const swapped = swapping;
    if (swapping != null && !rowOf(swapping)) swapping = null;
    for (const key of spun.keys()) if (!rowOf(key)) spun.delete(key);
    if (next) dyes = null;
    if (!cx.here()) return; // 再进来时 enter 会重画
    if (state.only != null) state.only = sel.row == null ? null : lookAt(sel.row);
    cx.main.set(b.sphere); cx.dirty();
    if (say) hint(say);
    cx.say(b.rows.length || b.extra ? '' : '点左边的图，加到球上');
    if (queued) { const m = queued; queued = null; flying = true; post('edit', m); }
    if (quick) { drawSide(); return; }
    if (next?.item) face();
    if (next || swapped != null) drawShelf(); // 换掉第几层：撤销了、挪了位置，那行字要跟着变
    ask(); draw(); settle();
    if (next) reveal();
  }
  /** 新放上去的在背面，就把球转过去 */
  function face() {
    const it = itemOf(), row = rowOf(), mid = it && outward(it.spots[0], layerOf(row));
    if (mid && angle(mid, front(cx.lens())) > 45 * RAD) cx.look({ yaw: Math.atan2(mid[0], -mid[2]), pitch: 0 });
  }
  const got = {
    benchReady: () => { shelf(); },
    bench: fresh,
    tile: (d) => { if (d.id !== asked) return; if (d.src && tab === 'saved') cx.saved.add(d.src.key); tiles.push(d); if (!opened) later(); },
    shelfDone: (d) => { if (d.id !== asked) return; busy = false; if (!opened && cx.here()) drawShelf(); cx.likes(tiles.flatMap((t) => (t.src && t.ball.id ? [t.ball] : []))); },
    opened: (d) => { if (!tiles.some((t) => t.key === d.key)) return; opened = { key: d.key, name: tiles.find((t) => t.key === d.key)?.ball.name ?? '', tiles: d.tiles }; slot('strip').scrollTop = slot('strip').scrollLeft = 0; drawShelf(); },
    dyes: (d) => { if (d.sel.row !== sel.row || d.sel.item !== sel.item) return; dyes = d; drawColor(); drawSide(); },
    kept: (d) => { cx.favorites.save(d.key, d.record); hint('已收藏'); if (tab === 'saved') shelf(); },
    text: (d) => { if (d.text) cx.copy(d.text, d.only); },
  };
  /** 小图一口气来好几张，攒一下再画 */
  const later = () => { wake ||= setTimeout(() => { wake = 0; if (cx.here() && !opened) drawShelf(); }, 40); };

  // ---------- 左边 ----------
  async function shelf() {
    const id = ++asked; tiles = []; busy = true; opened = null; names = state.names; slot('strip').scrollTop = slot('strip').scrollLeft = 0; drawShelf();
    const records = tab === 'saved' ? (await cx.favorites.all()) : [];
    if (id === asked) post('shelf', { id, tab, group, seed: batch, names, records, first: lead?.tab === tab ? lead : null });
  }
  function pick(key) {
    if (opened) return act({ do: 'take', from: opened.key, layer: Number(key), at: swapping, ...done() });
    const t = tiles.find((x) => x.key === key);
    if (!t) return;
    if (t.el) { const at = rowOf()?.items ? sel.row : null; return act({ do: 'put', el: t.el, palette: names[0], face: front(cx.lens()), spun: Object.fromEntries(spun), at }); }
    if (t.many) return post('open', { key });
    act({ do: 'take', from: key, at: tab === 'sail' ? null : swapping, ...done() });
  }
  const done = () => { swapping = null; return {}; };

  const slides = { r: (v) => ({ r: v }), lean: (v) => ({ lean: v }), to: (v) => ({ to: v }), times: (v) => ({ times: v }), turn: (v) => ({ turn: v }), scale: (v) => ({ scale: v / 100 }) };
  const acts = {
    set: ({ k, v }) => { if (k === 'tab') { if (tab === v && !opened) return; tab = v; if (v === 'piece' || v === 'sail') { swapping = null; drawSide(); } } else { if (group === v) return; group = v; } shelf(); },
    more: () => { if (!cx.spend()) return; batch++; state.names = cx.order(batch); shelf(); drawColor(); },
    pick: ({ v }) => pick(v),
    bookmark: async ({ v }) => { const t = tiles.find((x) => x.key === v); if (!t) return; const on = cx.star(t); if (!on && tab === 'saved') tiles = tiles.filter((x) => x !== t); drawShelf(); },
    whole: () => { act({ do: 'take', from: opened.key }); opened = null; drawShelf(); },
    shut: () => { opened = null; drawShelf(); },
    swapRow: () => { swapping = swapping === sel.row ? null : sel.row; if (swapping != null && ['piece', 'sail'].includes(tab)) { tab = 'one'; shelf(); } else drawShelf(); drawSide(); if (swapping != null) cx.see('.nx-left'); },
    unswap: () => { swapping = null; drawShelf(); drawSide(); },
    row: ({ v }) => select(sel.row === +v && sel.item == null ? NOBODY : { row: +v }),
    item: ({ v }) => select(sel.item === +v ? { row: sel.row } : { row: sel.row, item: +v }),
    aimall: () => select(NOBODY),
    solo: () => { state.only = state.only == null ? lookAt(sel.row) : null; draw(); if (state.only != null) cx.see('.sp-stage'); },
    flip: () => act({ do: 'flip', row: sel.row }),
    dropRow: () => act({ do: 'drop', row: sel.row }),
    dropItem: () => act({ do: 'drop', ...sel }),
    dropSail: () => act({ do: 'sail', from: null }),
    again: () => act({ do: 'again', ...sel, face: outward(itemOf().spots[0], layerOf(rowOf())), spun: Object.fromEntries(spun) }),
    mirror: () => act({ do: 'mirror', ...sel }),
    clear: () => act({ do: 'clear' }),
    undo: () => { flush(); keyed = false; post('undo'); },
    lucky: () => { spun.clear(); batch++; state.names = cx.order(batch); post('lucky', { seed: batch, names: state.names }); },
    keep: () => post('keep', { name: ball.name }),
    shell: ({ v }) => act({ do: 'shell', row: sel.row, proto: +v === 0 ? null : +v - 1 }),
    palette: ({ v }) => act({ do: 'paint', ...sel, from: dyes?.from === v && !dyes.colors.some(Boolean) ? null : v }),
    /** 换下一组配色，选中的（没选就整颗）跟着换成头一套 */
    swap: () => { state.names = cx.nextNames(); act({ do: 'paint', ...sel, from: state.names[0] }); },
    spin: () => { if (itemOf()) { state.spin = cx.SPIN; return select({ row: sel.row }); } state.spin = state.spin ? 0 : cx.SPIN; drawBottom(); },
    copy: () => { flush(); post('write', {}); },
    copy1: ({ v }) => { flush(); post('write', { only: v === 'sail' ? v : Number(v) }); },
  };

  return {
    acts,
    get ball() { return ball; },
    get sel() { return sel; },
    get tiles() { return opened?.tiles ?? tiles; },
    idle: () => !busy && !!ball && !flying && !wake,
    /** 进来：seen 是浏览里正看着的那颗，now 是它现在的样子（改一下颜色就换一个）。头一回没有拼到一半的，就从它改起；有的话，它排在左边头一张 */
    enter(seen, now) {
      const same = came === now; came = now;
      state.names = names.length ? names : state.names;
      if (!worker) {
        lead = seen; worker = cx.worker(); batch = cx.batch();
        worker.onmessage = ({ data }) => { if (data.type === 'benchReady' && !data.fresh && lead) tab = lead.tab; got[data.type]?.(data); };
        worker.onerror = () => { flying = false; hint('出错了'); };
        busy = true; drawShelf(); drawSide(); drawBottom(); drawColor(); cx.say('');
        return post('bench', { seen, names: state.names, seed: batch });
      }
      cx.main.set(ball?.sphere ?? null); if (ball) ask(); draw();
      if (seen && !same) { lead = seen; tab = seen.tab; shelf(); } else if (tab === 'saved') shelf(); else drawShelf();
      cx.say(ball?.rows.length || ball?.extra ? '' : '点左边的图，加到球上');
    },
    /** 回浏览：手上的先算准、存好 */
    leave() { rest(); hint(''); grab = null; cx.mark.setAttribute('d', ''); },
    right: drawSide,
    redraw: () => { drawShelf(); draw(); },
    /** 滑杆、取色 */
    typed(el) {
      const { dataset: { slide, color }, value } = el;
      if (slide && slides[slide]) { keyed = !el.matches(':active'); const item = sel.item != null; slideTo({ do: item ? 'item' : 'row', ...sel, set: slides[slide](Number(value)) }); return true; }
      if (color) { const rgb = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)); if (dyes) { dyes = { ...dyes, shown: dyes.shown.map((c, i) => (i === +color ? rgb : c)) }; drawColor(); } slideTo({ do: 'paint', ...sel, color: [+color, rgb] }); return true; }
      return false;
    },
    rest,
    escape() { if (swapping != null) acts.unswap(); else if (opened) acts.shut(); else if (sel.row != null) select(sel.item != null ? { row: sel.row } : NOBODY); },
    key(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { acts.undo(); return true; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.item != null) { acts.dropItem(); return true; }
      return false;
    },
    /** 方向键挪选中的小件；held 一直按着的算一步 */
    nudge([x, y], held) { const it = itemOf(); if (!it) return false; if (!held) nudges++; flush(); post('edit', { gesture: `key${nudges}`, op: { do: 'item', ...sel, set: { lat: Math.max(-90, Math.min(90, it.lat + y * 2)), lon: it.lon + x * 2 } } }); return true; },
    /** 按在球上：按到小件就抓住它 */
    grab(x, y) {
      if (!ball) return false;
      const L = cx.lens(), seen = state.only == null ? null : ball.rows.length - 1 - state.only;
      for (const [i, row] of ball.rows.entries()) {
        if (seen != null && i !== seen) continue;
        if (seen == null && row.full && hit(L, x, y, row.r / far())) return false; // 盖满的挡住了，里面的抓不到
        if (!row.items) continue;
        const p = hit(L, x, y, seen == null ? row.r / far() : 1), q = p && inward(p, layerOf(row));
        if (!q) continue;
        const near = row.items.flatMap((it) => it.spots.map((mid, k) => ({ it, k, by: angle(q, mid) / (it.half * RAD) }))).filter((o) => o.by < 0.95).sort((a, b) => a.by - b.by)[0];
        if (!near) continue;
        const { it, k } = near; gesture++;
        grab = { row: row.key, item: it.key, r: seen == null ? row.r / far() : 1, from: q, mid: it.spots[k], off: (360 * k) / it.times, moved: false };
        if (sel.item !== it.key) select({ row: row.key, item: it.key }); else drawBottom();
        return true;
      }
      return false;
    },
    get held() { return !!grab; },
    drag(x, y) {
      const row = rowOf(grab.row), p = row && hit(cx.lens(), x, y, grab.r);
      if (!p) return;
      // 按住的那一点转到哪，正中就跟着转到哪：记经纬度差的话，靠近南北极会跑到旁边去
      const { from, mid, off } = grab, q = turn(arc(from, inward(p, layerOf(row))), mid);
      grab.moved = true; slideTo({ do: 'item', row: grab.row, item: grab.item, set: { lat: latOf(q), lon: lonOf(q) - off } });
    },
    letGo() { const { moved } = grab; grab = null; if (moved) rest(); },
    /** 点了一下空的地方：不选了 */
    tap() { if (sel.row != null) select(NOBODY); },
    /** 过了 dt 秒（已经乘过快慢）；回要不要重画 */
    tick(dt) { if (!ball || !spinning() || !dt) return false; for (const l of cx.main.model?.layers ?? []) { const { key } = ball.rows[l.id - 1] ?? {}; if (key != null) spun.set(key, ((spun.get(key) ?? 0) + l.speed * dt) % (2 * Math.PI)); } return true; },
    turns: () => new Map((ball?.rows ?? []).map((x) => [x.id, spun.get(x.key) ?? 0])),
    /** 选中的小件外面画一圈虚线 */
    ring() {
      const it = itemOf(), row = rowOf(), i = it && lookAt(row.key), r = state.only == null ? (row?.r ?? 1) / far() : 1;
      cx.mark.setAttribute('d', it && (state.only == null || state.only === i) ? it.spots.map((mid) => circle(cx.lens(), mid, it.half + 2, layerOf(row), r)).join('') : '');
    },
    shelf: drawShelf, color: drawColor,
    halt: () => worker?.terminate(),
  };
}
