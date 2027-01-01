// DIY 的后台那一半：左边的来源一张一张送，拼装台（bench.js）每动一下重拼一颗，撤销、随机拼、存本机都在这里
import { assemble } from '../../../../src/sphere/build.js';
import { DESIGNS } from '../../../../src/sphere/designs.js';
import { ELEMENT, ELEMENTS, partOf, sizesOf } from '../../../../src/sphere/elements.js';
import { whole } from '../../../../src/sphere/generate.js';
import { dice } from '../../../../src/sphere/kit.js';
import { join, settle } from '../../../../src/sphere/pieces.js';
import { STRIPS } from '../../../../src/sphere/strips.js';
import { SWARMS } from '../../../../src/sphere/swarm.js';
import { at } from '../../../../src/sphere/vec.js';
import { KIND } from '../../../../src/codec/sphere.js';
import { alone, blank, compose, edit, known, mostOf, NONE, open, pieces, revive, solid, wells, write } from './bench.js';
import { load, save } from './bench-store.js';
import { shuffle } from './pick.js';

/** 一次给几张；撤销留几步；正面朝着经度几度（同 paint 的 FRONT） */
const COUNT = 12, DEEP = 80, FRONT = 124;
const band = (id, seed, palette) => ({ key: `band:${id}`, record: { id, seed, palette, form: { half: 15, radius: 8000 } } });
const ball = (id, seed, palette) => ({ key: `ball:${id}`, record: { id, seed, palette } });
const sail = (id, seed, palette) => ({ key: `sail:${id}`, record: { id, seed, palette, form: { radius: 13000, sails: 1e5 } } });
const plain = (palette) => ({ key: 'plain', record: { palette } });
/** 这件作品这颗种子是不是一层就盖满：先看图纸，不用上色 */
const isWhole = (d, seed) => { const raw = d.make(dice(seed * 7919 + 1), 90); return raw && whole(raw); };

/** send 送给网页，slim 去掉送不过去的函数，breathe 让一让，attempt 出错跳过，listed 去掉下架的 */
export function benchJobs({ send, slim, breathe, attempt, listed = (_, ids) => ids }) {
  const designs = () => { const on = new Set(listed('ball', DESIGNS.map((d) => d.id))); return DESIGNS.filter((d) => on.has(d.id)); };
  let s = blank(), past = [], go = null, start = null, stacked = false, last = null, sent = new Set(), shelf = new Map(), now = 0, dragged = 0;

  /** 拼好送过去。没变的层只送朝向，网页手上有 */
  function show({ sel, say, quick = false } = {}) {
    const made = attempt('compose', () => compose(s, { quick, was: last }));
    if (!made) return;
    const layers = made.sphere.layers.map((l) => (sent.has(l.stamp) ? { id: l.id, rot: l.rot, radius: l.radius, stamp: l.stamp, same: true } : l));
    sent = new Set(layers.map((l) => l.stamp)); last = made;
    send('bench', { ball: { ...made, sphere: { ...made.sphere, layers } }, undo: past.length > 0, quick, ...(sel && { sel }), ...(say && { say }) });
    if (!quick) save(s);
  }
  function turnTo(next) { if (next === s) return; past.push(s); if (past.length > DEEP) past.shift(); s = next; }
  /** 左边点的那张：整颗，或者从外往里第几层 */
  function taken({ from, layer = null, at = null }) {
    const item = shelf.get(from), all = item && pieces(item);
    if (!all) return null;
    if (all.sail && !all.rows.length) return { do: 'sail', from: all.sail };
    if (layer == null && (all.rows.length > 1 || item.record.bench)) return { do: 'whole', from: all };
    const row = all.rows[layer ?? 0];
    return at == null ? { do: 'add', row } : { do: 'swap', row, at };
  }

  /** 左边一张一张送：id 第几次要的，旧的就停 */
  async function tiles(id, list, make) {
    let got = 0;
    for (const x of list) {
      await breathe();
      while (performance.now() - dragged < 250) await new Promise((ok) => { setTimeout(ok, 60); }); // 正拖着：先让它跟手
      if (now !== id) return;
      const t = attempt(x?.key ?? x, () => make(x));
      if (!t) continue;
      send('tile', { id, ...t }); got++;
      if (got >= (list.most ?? Infinity)) break;
    }
    send('shelfDone', { id, got });
  }
  /** 一条收藏那样的来源 → 一张小图。many 是有好几层，点开挑 */
  function source(item) {
    const own = known(item);
    if (!own) return null;
    const key = `${own.key}|${own.record.seed ?? ''}|${own.record.palette ?? ''}`;
    let shown, many;
    if (own.record.bench) {
      const s = revive(own.record.bench);
      if (!s?.rows.length && !s?.sail) return null;
      own.record = { ...own.record, bench: s }; shown = { ...compose(s), name: own.record.name }; many = s.rows.length > 0;
    } else if (own.key === 'plain') shown = { name: '素球', sphere: alone(pieces(own).rows[0]), layers: [{}] };
    else {
      const it = open(own);
      if (!it) return null;
      shown = slim(it.mixed ?? it.base, { name: it.name, way: it.way, shellStyles: it.shellStyles, layerKey: it.layerKey, nth: 0, custom: own.record.colors?.some(Boolean) }, NONE); many = it.base.layers.length > 1;
    }
    shelf.set(key, own);
    return { key, src: own, many, ball: shown };
  }
  const small = (palette) => ({ id, scale }) => { const x = settle(partOf(id, palette), { lat: 0, lon: FRONT, scale }); return { key: `el:${id}`, el: id, ball: { name: ELEMENT.get(id).name, layers: [], near: x.half, sphere: assemble([{ rot: [0, 0, 0, 1], ...join([x]), radius: 8000 }], KIND.layer) } }; };

  /** 随机拼一颗：一层打底，上面要么三大两小几样东西，要么两条歪着的窄带 */
  function lucky(seed, names) {
    const r = dice(seed * 7 + 3), tone = names[seed % names.length];
    let made = blank(); const run = (op) => { const got = edit(made, op); made = got.s; return got; };
    const full = () => { for (const d of shuffle(designs(), seed)) if (isWhole(d, seed)) { const row = attempt(d.id, () => pieces(ball(d.id, seed, tone))?.rows[0]); if (row && solid(row)) return row; } return null; };
    const things = r.odds(0.6);
    run({ do: 'add', row: (things ? null : full()) ?? pieces(plain(tone)).rows[0] });
    if (things) {
      // 量一件要剪一次，够数就停
      const some = (list, n, ok) => { const got = []; for (const x of list) { if (got.length === n) break; if (ok(partOf(x.id, 'gold').size)) got.push(x); } return got; };
      const big = some(shuffle(r.pick(ELEMENTS).list, seed), 3, (w) => w >= 60 && w <= 112), little = some(shuffle(ELEMENTS.flatMap((g) => g.list), seed + 1), 2, (w) => w < 46);
      big.forEach((x, i) => run({ do: 'put', el: x.id, palette: tone, face: at(0, FRONT + i * 120) }));
      little.forEach((x, i) => run({ do: 'put', el: x.id, palette: names[(seed + 1) % names.length], face: at(i ? -46 : 46, FRONT + 60) }));
    } else for (const [i, id] of shuffle(listed('band', Object.keys(STRIPS)), seed).slice(0, 2).entries()) {
      const { sel } = run({ do: 'add', row: pieces(band(id, seed, names[(seed + i) % names.length])).rows[0] });
      if (sel) run({ do: 'row', row: sel.row, set: { lean: r.int(4, 12) * 5, to: r.int(0, 23) * 15 } });
      if (sel && i) run({ do: 'flip', row: sel.row });
    }
    return made;
  }

  return {
    /** 进来：有拼到一半的接着拼，没有就从正看着的那颗改起。reply 里 fresh 是从头来的 */
    async bench({ seen, names, seed }) {
      const kept = await load().then((x) => attempt('load', () => revive(x)));
      s = kept?.rows.length || kept?.sail ? kept : blank();
      const fresh = s.rows.length === 0 && !s.sail;
      if (fresh) { const from = (seen && attempt('split', () => pieces(known(seen)))) || pieces(plain(names[seed % names.length])); s = edit(s, { do: 'whole', from }).s; }
      past = []; go = null;
      send('benchReady', { fresh }); show({ sel: {} });
    },
    shelf({ id, tab, group, seed, names, records = [], first = null }) {
      now = id; shelf = new Map(); const n = seed * 101 + 1, name = (i) => names[i % names.length], lead = first ? [first] : [];
      const seenId = first?.record?.id, of = (group, all, make) => shuffle(listed(group, Object.keys(all)), n).filter((k) => k !== seenId).map((k, i) => make(k, n, name(i)));
      if (tab === 'piece') return tiles(id, ELEMENTS.find((g) => g.id === group).list, small(name(0)));
      if (tab === 'saved') return tiles(id, records, source);
      if (tab === 'band') return tiles(id, [...lead, ...of('band', STRIPS, band)], source);
      if (tab === 'sail') return tiles(id, [...lead, ...of('sail', SWARMS, sail)], source);
      const one = tab === 'one', list = [...lead, ...(one ? [plain(name(0))] : []), ...shuffle(designs(), n).filter((d) => d.id !== seenId).map((d, i) => ({ d, i }))];
      return tiles(id, Object.assign(list, { most: COUNT }), (x) => { if (!x.d) return source(x); return isWhole(x.d, n) === one ? source(ball(x.d.id, n, name(x.i))) : null; });
    },
    /** 点开一颗多层的：从外到里每层一张 */
    open({ key }) {
      const all = shelf.get(key) && attempt(key, () => pieces(shelf.get(key)));
      if (all) send('opened', { key, tiles: all.rows.map((row, i) => ({ key: i, ball: { name: `第 ${i + 1} 层`, layers: [], sphere: alone(row) } })) });
    },
    /** 动一下。gesture 相同的是同一次拖动：都从刚按下去那一刻算，撤销也只算一步；quick 还没松手 */
    edit({ op, gesture = null, quick = false }) {
      if (quick) dragged = performance.now();
      const same = gesture != null && gesture === go;
      if (!same) { go = gesture; start = s; stacked = false; }
      const from = same ? start : s, real = op.do === 'take' ? attempt('take', () => taken(op)) : op, got = real && attempt(op.do, () => edit(from, real));
      if (!got) return show({ say: '没加上，换一个试试' });
      // 碰着了：留在上一个放得下的地方
      if (got.s !== from) { if (!same || !stacked) { past.push(from); if (past.length > DEEP) past.shift(); stacked = true; } s = got.s; }
      show({ ...got, quick });
    },
    /** 松手了：把数算准，存起来 */
    rest() { go = null; dragged = 0; show(); },
    undo() { if (!past.length) return; s = past.pop(); go = null; show(); },
    lucky({ seed, names }) { const made = attempt('lucky', () => lucky(seed, names)); if (made) turnTo(made); show({ sel: {} }); },
    /** 选中的现在是哪几种颜色；选中的是小件，再告诉网页能缩放到多少、一圈最多几个 */
    dyes({ sel }) {
      const it = s.rows.find((x) => x.key === sel.row)?.items?.find((x) => x.key === sel.item);
      const got = attempt('dyes', () => wells(s, sel));
      if (got) send('dyes', { sel, ...got, ...(it && { limits: { sizes: sizesOf(it.el), most: mostOf(it) } }) });
    },
    write({ only = null }) { const text = attempt('write', () => write(s, only)); send('text', { text, only, bench: true }); },
    /** 存进收藏：留一份现在的样子 */
    keep({ name }) { send('kept', { key: `mix:${Date.now().toString(36)}`, record: { name, bench: s } }); },
  };
}
