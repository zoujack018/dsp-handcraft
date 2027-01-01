// 所有作品。每件 { id, name 给玩家看的名字, lat 最少要画到多少度, make(r, lat), bare 不往里加芯（只有框架的，或者中间要空着看得见恒星的）, tight 靠轮廓认的，各层之间最多被拉开几倍,
// hues 原作的颜色 [{ line, tones }, …]（名画、文物、真有其物的）：平时就画这几套里的一套，种子挑；玩家点了配色、挑了颜色才换 }：r 是随机数发生器（kit.js 的 dice），lat 是应力系统到多少度；
// 回几层图纸 [{ ratio 这层多大, rot 朝向, sheet, way 怎么上色, from 从第几色开始, colors 自己上色 (调色板) => (第几色, 位置) => [r, g, b, 255], proto, cells 逐格涂的颜色 }]，画不出来回 null
import { dice } from './kit.js';
import { painter, quiet } from './colors.js';
import basic from './designs/basic.js';
import flowers from './designs/flowers.js';
import weaves from './designs/weaves.js';
import spirals from './designs/spirals.js';
import bands from './designs/bands.js';
import shapes from './designs/shapes.js';
import canvas from './designs/canvas.js';
import plain from './designs/plain.js';
import dome from './designs/dome.js';
import paint from './designs/paint.js';
import china from './designs/china.js';
import craft from './designs/craft.js';
import nature from './designs/nature.js';
import fest from './designs/fest.js';
import light from './designs/light.js';
import myth from './designs/myth.js';
import geometry from './designs/geometry.js';
import ancient from './designs/ancient.js';
import scroll from './designs/scroll.js';
import folk from './designs/folk.js';
import stijl from './designs/stijl.js';
import suprem from './designs/suprem.js';
import abstract from './designs/abstract.js';
import matisse from './designs/matisse.js';
import postwar from './designs/postwar.js';
import deco from './designs/deco.js';
import dream from './designs/dream.js';
import orrery from './designs/orrery.js';
import garden from './designs/garden.js';
import silk from './designs/silk.js';
import bauhaus from './designs/bauhaus.js';
import cloth from './designs/cloth.js';
import japan from './designs/japan.js';
import sky from './designs/sky.js';
import micro from './designs/micro.js';
import stage from './designs/stage.js';
import ride from './designs/ride.js';
import glade from './designs/glade.js';
import terra from './designs/terra.js';
import astro from './designs/astro.js';
import gears from './designs/gears.js';
import phys from './designs/phys.js';
import movie from './designs/movie.js';
import redfar from './designs/redfar.js';
import modern from './designs/modern.js';
import grove from './designs/grove.js';
import globes from './designs/globes.js';
import sights from './designs/sights.js';
import engines from './designs/engines.js';
import waves from './designs/waves.js';
import screen from './designs/screen.js';
import frontier from './designs/frontier.js';

export const FAMILIES = { flowers, weaves, spirals, bands, shapes, canvas, plain, basic, dome, paint, china, craft, nature, fest, light, myth, geometry,
  ancient, scroll, folk, stijl, suprem, abstract, matisse, postwar, deco, dream, orrery, garden,
  silk, bauhaus, cloth, japan, sky, micro, stage, ride, glade, terra, astro, gears, phys, movie, redfar,
  modern, grove, globes, sights, engines, waves, screen, frontier };
export const DESIGNS = Object.entries(FAMILIES).flatMap(([family, all]) => all.map((d) => ({ tight: family === 'shapes' ? 1.1 : undefined, ...d, ...(d.hues && { hues: d.hues.map((h) => ({ ...h, real: true })) }), family })));
/** 玩家挑了框架的颜色：有壳的层，框架和节点（上色时不给第几块）一律用它 */
const framed = (p, f, shells) => (p.edge && shells ? (c, at, k) => (k === undefined ? [...p.edge, 255] : f(c, at, k)) : f);
/** 图纸配上调色板：颜色、逐格涂的都定下来 */
export const dress = (L, palette) => L.map((l) => ({ l, p: l.sheet.shells.length ? quiet(palette) : palette })).map(({ l, p }) => ({ rot: [0, 0, 0, 1], ...l, colors: framed(p, l.colors?.(p) ?? painter(p, l), l.sheet.shells.length), cells: typeof l.cells === 'function' ? l.cells(palette) : l.cells }));
/** 出一份还没上色的图纸，画不出来的换一把骰子再试。同一个 id、seed、lat 每次一样 */
export function bare(id, seed, lat) {
  const d = DESIGNS.find((x) => x.id === id);
  if (lat < d.lat) return null;
  for (let i = 0; i < 40; i++) {
    const L = d.make(dice(seed * 7919 + i * 104729 + 1), lat);
    if (L) return d.tight ? L.map((l) => ({ tight: d.tight, ...l })) : L;
  }
  return null;
}
export const draft = (id, seed, lat, palette) => { const L = bare(id, seed, lat); return L && dress(L, palette); };
