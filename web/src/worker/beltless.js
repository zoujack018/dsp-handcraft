// 网页后台（web/src/worker.js）的一段：无带蓝图。
import { calculate } from '../../../src/calc/calculator.js';
import { placedCells } from '../../../src/metrics/blueprint.js';
import { fromStr } from '../../../src/vendor/codec/parser.js';
import { lineOfCalc } from '../beacon.js';
import { inspectBlueprint, surplusOf } from './describe.js';
import { beltlessBlueprint, beltlessPlan } from './lazy.js';
import { aspectCap, lineInput, warpersOn, zoneFor, zoneInfo, zoneOf } from './params.js';
import { flatEnergy, stationCfg, withBeacon, withEdits, withPrefs } from './station.js';

/**
 * 无带蓝图（量产计算器「生成无带蓝图」、无带生成）：照页面的设置算产线、拼 DSQ 无带流生成器的输入（src/beltless/input.js），出整张、重新摆放
 * （带子区、物流站照画布上拖到的地方放），解出建筑表、跑独立检查。
 * 左栏「建设纬度」：东西向按那档最窄的格（gamedata.js 的 freeZone）；一张出完、图高不封顶，区域照 DSQ 写 1×1（同 3.5.2，游戏不拦跨分割线）
 */
export function beltlessRun(msg, p, targets, frac) {
  const lat = zoneFor(p);
  const opts = {
    zoneAt: msg.zoneAt,
    partShift: msg.partShift,
    station: p.station === 'ils' || p.station === 'pls' ? { type: p.station, pile: Number(p.pile) || 1, warper: p.station === 'ils' && warpersOn(p), belt: Number(p.belt) } : null,
    sorter: Number(p.sorter),
    belt: Number(p.belt),
    power: p.power,
    ...(lat ? { lat } : { wide: true }), // 没选纬度（测速那条线）照老的：化工厂、精炼厂东西向多留间距
    aspect: p.aspect ? Number(p.aspect) : undefined, // 挑机器排布宽度时往这个比例靠
    limits: { maxWidth: null, maxHeight: null, maxAspect: aspectCap(p) },
  };
  // 无带蓝图自己按 maxLabLayers 叠研究站（dsqInput 读的是总台数），不按有带的分拣器封顶
  const calc = calculate({ ...lineInput(p, targets, frac, zoneOf(p)), labSorter: null });
  const { plan, fit } = beltlessPlan(calc, p);
  const out = beltlessBlueprint(plan, { ...opts, fit });
  // 记住的站设置照有带的一样套上；复制时照拖到的位置重出的，面板里改过的格子再改一遍
  const text = withEdits(withPrefs(out.text, p.stationPrefs), msg.stationEdits);
  const cfg = stationCfg(text);
  const buildings = fromStr(text).buildings;
  const line = lineOfCalc(calc, flatEnergy(calc, buildings, cfg), { buildings, sprayedOut: out.sprayedOut });
  const { blueprint, energy, monitors } = withBeacon(text, line, p, { near: 'belt' });
  const look = inspectBlueprint(blueprint, lat ? { text: blueprint, zone: lat } : null);
  // 拖动整座站时，监测器跟着它骑的那条带走。
  if (out.zone?.parts) for (const monitor of monitors ?? []) {
    const at = monitor.localOffset[0];
    const belt = look.buildings.find((b) => b.itemId >= 2001 && b.itemId <= 2003 && b.at[0][0] === at.x && b.at[0][1] === at.y && b.at[0][2] === at.z);
    out.zone.parts.find((part) => part.members.includes(belt?.index))?.members.push(monitor.index);
  }
  return { ...look, byproducts: surplusOf(line), cells: placedCells(look.buildings), text: blueprint, zone: out.zone, lat: zoneInfo(lat), copies: 1, stationCfg: cfg, energy };
}
