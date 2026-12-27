// 网页后台（web/src/worker.js）的一段：物品表。
import { calculate } from '../../../src/calc/calculator.js';
import { ITEMS, RAW_ITEM_IDS, addGameData, defaultRecipe, plannable } from '../../../src/gamedata.js';
import vanilla from '../../../data/Vanilla.json' with { type: 'json' };
import { hub } from './state.js';

const extraItems = []; // 加进来的物品，物品陈列里接在「物品」页最后一行后面
export function takeDefs(d) {
  hub.defs = d;
  extraItems.push(...addGameData(d).items);
}
/** 木材、植物燃料：只能手采，物品陈列里不放，也没有图标（配方里用到时照常认名字，画线条图形） */
const HAND_GATHERED = new Set([1030, 1031]);
const LAST_ROW = Math.max(...vanilla.items.filter((x) => Math.floor(x.GridIndex / 1000) === 1).map((x) => Math.floor((x.GridIndex % 1000) / 100)));

/**
 * 物品陈列：按游戏里的格位（GridIndex = 页×1000 + 行×100 + 列）列出全部物品，并标出状态：
 *   raw        原矿，始终从边缘供应
 *   ok         只用熔炉/制造台就能做（考虑已选的外部供应）
 *   partial    产线里有原油精炼厂等暂不支持的工厂，选中后会建议把它们设为外部供应
 *   self       它本身就要用原油精炼厂等暂不支持的工厂，不能作为目标
 *   none       没有单产物的常规配方（比如只能由精炼副产得到），只能当外部供应
 */
export function catalog(raw = []) {
  const out = [];
  for (const it of ITEMS.values()) {
    const k = extraItems.indexOf(it.id);
    const gi = k >= 0 ? 1000 : vanilla.items.find((x) => x.ID === it.id)?.GridIndex ?? -1;
    if (gi < 1000) continue;
    let status;
    if (RAW_ITEM_IDS.has(it.id)) status = 'raw';
    else {
      if (!defaultRecipe(it.id)) status = 'none';
      else {
        try {
          const calc = calculate({ target: it.id, rate: 60, raw: raw.filter((n) => n !== it.name) });
          const self = calc.units.find((u) => u.itemId === it.id);
          status = self && !plannable(self.recipeId, self.factoryId) ? 'self' : calc.units.every((u) => plannable(u.recipeId, u.factoryId)) ? 'ok' : 'partial';
        } catch {
          status = 'partial';
        }
      }
    }
    out.push({
      id: it.id,
      name: it.name,
      page: Math.floor(gi / 1000),
      row: k >= 0 ? LAST_ROW + 1 + Math.floor(k / 14) : Math.floor((gi % 1000) / 100),
      col: k >= 0 ? 1 + (k % 14) : gi % 100,
      type: it.type,
      icon: HAND_GATHERED.has(it.id) ? '' : vanilla.items.find((x) => x.ID === it.id)?.IconName ?? '',
      status,
      ...(HAND_GATHERED.has(it.id) && { hidden: true }),
    });
  }
  return out;
}
