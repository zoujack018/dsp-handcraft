// 无带流蓝图生成器：改自 DSQ（戴森球计划量产量化计算器，github.com/122474363/DSQ）的 Scripts/blueprint.js，GPL-3.0。
// 数据表在 data.js，蓝图码用 src/vendor/codec/parser.js 的老格式（toOldStr，DSQ 原来自带的那份编码器）。重新摆放见 src/beltless/repack.js。
//
// 怎么排：生产建筑按配方表的先后一台台往右排，排满一行（宽高比 x_y_ratio）换行，每台带着自己的分拣器（出货在上、进货在下）；
// 然后每种物品在最右边铺一列竖直的带子（原料从上往下、产物和中间产物从下往上），分拣器全指到这列带子上——
// 分拣器离带子很远，贴的时候游戏照指向连上（「无带流」）。一条带接的分拣器有上限，运力不够就再铺一列。
// 要喷增产剂的带子留一节放喷涂机，最后用一条蛇形的带子把所有喷涂机串起来送增产剂。
//
// 本仓库改过的地方（结果和 DSQ 不同）：研究站补的第二根进货分拣器（DSQ 写成了出货）、拆带子时补的分拣器挑空槽（freeSlot）；
// X 射线裂解、重整精炼（原料里有自己的产物）的弹窗提醒和「自产自用的几台排到最后接」删了（网页排不了这两张配方，只排等离子精炼；
// 那段顺手把氢、精炼油的用料分拣器倒序，倒序留着）。
// 别的照 DSQ 的算法，一个数都不改：搜索之后的步骤、独立检查都按这个结果调过。
import { beltCount } from '../../emit/belt-label.js';
import { itemMap, buildingMap, CATEGORY, footprint, sorterPlace, teslaPlace } from './data.js';
import { toOldStr } from '../codec/parser.js';

const SORTER_IDS = new Set([2011, 2012, 2013, 2014]);
// 产量是每秒几个，除不尽有误差，差这么多以内算相等
const ZERO = 0.0000000001;

/** 一座建筑的蓝图数据（键的先后同游戏蓝图），没给的项照 DSQ 的建筑模板 */
const building = (fields) => ({
  index: 0,
  areaIndex: 0,
  localOffset: null,
  yaw: [0, 0],
  itemId: 0,
  modelIndex: 0,
  outputObjIdx: -1,
  inputObjIdx: -1,
  outputToSlot: 0,
  inputFromSlot: 0,
  outputFromSlot: 0,
  inputToSlot: 0,
  outputOffset: 0,
  inputOffset: 0,
  recipeId: 0,
  filterId: 0,
  parameters: null,
  ...fields,
});

/** 往 sorters[物品][side] 里登记一根分拣器（side：output 从建筑往带上放、input 从带上往建筑拿） */
function record(sorters, name, side, entry) {
  (sorters[name] ??= {})[side] ??= [];
  sorters[name][side].push(entry);
}

export class Blueprint {
  /**
   * title 蓝图名、iconId 五个图标；recipe：{ proliferator 喷的增产剂（DSQ 物品名）, subRecipes 配方表 }，
   * 配方表每行 { building: { name, num 台数 } 或 null（原料）, output / input: [{ name, rate 每台每秒 }], acceleratorMode -1 不喷、0 增产、1 加速, recipeID 游戏配方 ID }；
   * config 见 src/beltless/input.js（每条带最多接几根分拣器、原料堆几层、宽高比、研究站叠几层、供电塔间隔等）
   */
  constructor(title, iconId, recipe, config) {
    this.recipe = recipe;
    this.config = config;
    this.buildingIndex = -1; // 最后用掉的建筑编号
    this.blueprintSize = { x: 0, y: 0 };
    this.occupiedArea = []; // 每行占到哪：{ x1, y1, x2, y2 }，第 0 项是第一行下面那条边
    this.buildings = [];
    this.buildingArray = []; // 每行：[{ index 建筑编号, sorterList 它的分拣器 }]（拆带补分拣器、熔炉加宽时挪后面的建筑用）
    this.sorters = {}; // 物品 → { output: [...], input: [...] }，每项 { index, rate 每秒, ownerObjIdx, ownerName, ownerOffset, recipeID }
    this.sprayCoaterOffsetList = []; // 喷涂机那一节带子的位置（串增产剂带用）
    this.itemSummary = {};
    this.exits = new Map();
    this.conveyorStartOffsetX = 0;
    this.lastProductionBuildingType = -1;
    this.fastBeltSpeed = 30; // 三级带每秒几个（init 里照设置定）
    this.blueprintTemplate = {
      header: { layout: 10, icons: iconId, time: new Date(), gameVersion: '0.9.26.13026', shortDesc: title, desc: '' },
      version: 1,
      cursorOffset: { x: 0, y: 0 },
      cursorTargetArea: 0,
      dragBoxSize: { x: 1, y: 1 },
      primaryAreaIdx: 0,
      areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: 1, y: 1 } }],
      buildings: [],
    };
  }

  init() {
    this.sizeBlueprint();
    this.fastBeltSpeed = this.config.onlyConveyorBeltMk3Downgrade ? 28 : 30;
  }

  /** 新编号的空建筑 */
  nextBuilding(fields) {
    return building({ index: ++this.buildingIndex, ...fields });
  }

  /** 带子的一节：outputObjIdx 往哪节送（-1 是带尾），parameters 带尾、带头的图标标签。两头的坐标是同一个对象 */
  conveyorNode(offset, yaw, conveyor, outputObjIdx, outputToSlot, parameters) {
    return this.nextBuilding({ localOffset: [offset, offset], yaw, itemId: conveyor.itemId, modelIndex: conveyor.modelIndex, outputObjIdx, outputToSlot, inputToSlot: 1, parameters });
  }
  /** 往下一节送的一节（编号紧接着的那节） */
  pushNode(offset, yaw, conveyor, parameters = null) {
    this.buildings.push(this.conveyorNode(offset, yaw, conveyor, this.buildingIndex + 2, 1, parameters));
  }

  sprayCoater(offset, yaw) {
    const { itemId, modelIndex } = buildingMap.sprayCoater;
    return this.nextBuilding({ localOffset: [offset, offset], yaw, itemId, modelIndex, outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 });
  }

  /** 照占地估整张图的宽高（宽是高的 x_y_ratio 倍），排建筑时到了宽度就换行 */
  sizeBlueprint() {
    let total = 0;
    for (const sub of this.recipe.subRecipes) if (sub.building) total += this.footprintOf(sub).area * Math.ceil(sub.building.num);
    const y = Math.ceil(Math.sqrt(total / this.config.x_y_ratio));
    this.blueprintSize = { x: Math.ceil(this.config.x_y_ratio * y), y };
    this.occupiedArea = [{ x1: -1, y1: -1, x2: this.blueprintSize.x, y2: -1 }];
  }

  footprintOf(sub) {
    if (!sub.building) return { area: 0, x: 0, y: 0, centerPoint: [0, 0, 0, 0] };
    return footprint(buildingMap[sub.building.name].category, sub.output.length + sub.input.length, this.config.compactLayout);
  }

  /**
   * 竖直铺一列带子。dir 1 往上（产物、中间产物：先接出货分拣器 inputs，再接用料的进货分拣器 outputs），-1 往下（原料：只接进货分拣器）；
   * inputs / outputs 每项是接在同一节上的分拣器编号。新的一列在最后一行右边（occupiedArea 往右加宽一格）。
   * coat：留一节放喷涂机（只放在第偶数节上，免得堵住供料口），位置记进 sprayCoaterOffsetList
   */
  layColumn(conveyor, dir, inputs, outputs, label = null, coat = false) {
    const occ = this.occupiedArea;
    const row = occ[occ.length - 1];
    const below = occ[occ.length - 2];
    let nodes = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    // 列的起点：最后一行右边一格，从上一行的上沿起
    const start = () => {
      x = row.x2 + 1;
      y = below.y2 + 1;
      z = 0;
      row.x2 += 1;
    };
    // 把分拣器的一头指到刚铺的这节上
    const attach = (ids, key, slotKey) => {
      let left = ids.length;
      for (const b of this.buildings) {
        if (left <= 0) break;
        if (ids.includes(b.index)) {
          b[key] = this.buildingIndex;
          if (slotKey) b[slotKey] = -1;
          left--;
        }
      }
    };
    if (dir > 0) {
      for (let i = 0; i < inputs.length; i++) {
        if (i === 0) start();
        else y += 1;
        this.pushNode({ x, y, z }, [0, 0], conveyor);
        nodes++;
        attach(inputs[i], 'outputObjIdx');
      }
    }
    let coatAt = {};
    if (coat && dir > 0) {
      if (nodes % 2 === 0) this.pushNode({ x, y: ++y, z }, [0, 0], conveyor);
      coatAt = { x, y: ++y, z };
      this.sprayCoaterOffsetList.push({ x, y: y - 1, z });
      this.pushNode(coatAt, [0, 0], conveyor);
    }
    for (let i = 0; i < outputs.length; i++) {
      if (dir < 0 && i === 0) start();
      else y += 1;
      const last = dir > 0 && i === outputs.length - 1; // 往上的列：最后一节是带尾（终产物贴标签）
      const first = dir < 0 && i === 0; // 往下的列：第一节是带尾
      const out = last || first ? -1 : this.buildingIndex + 1 + dir;
      this.buildings.push(this.conveyorNode({ x, y, z }, dir < 0 ? [180, 180] : [0, 0], conveyor, out, out !== -1 ? 1 : 0, last ? label : null));
      nodes++;
      attach(outputs[i], 'inputObjIdx', 'inputFromSlot');
    }
    if (dir < 0) {
      // 往下的列：上面再接几节到带头（原料从这儿进），要喷涂的中间留一节放喷涂机；每节送往编号前一节
      const down = (offset, yaw, parameters = null) => this.buildings.push(this.conveyorNode(offset, yaw, conveyor, this.buildingIndex, 1, parameters));
      if (coat) {
        if (nodes % 2 === 0) down({ x, y: ++y, z }, [0, 0]);
        coatAt = { x, y: ++y, z };
        this.sprayCoaterOffsetList.push({ x, y: y + 1, z });
        down(coatAt, [180, 180]);
        down({ x, y: ++y, z }, [180, 180]);
      }
      down({ x, y: ++y, z }, [180, 180]);
      down({ x, y: ++y, z }, [180, 180], label);
    }
    if (coat) this.buildings.push(this.sprayCoater(coatAt, dir < 0 ? [180, 180] : [0, 0]));
  }

  /** 下一台生产建筑放哪：这一行还放得下就接着放，不然开新的一行。返回 { x, y, newLine } */
  placeMachine(fp) {
    const occ = this.occupiedArea;
    const row = occ[occ.length - 1];
    const cp = fp.centerPoint;
    if (this.blueprintSize.x - row.x2 >= fp.x / 2) {
      const x = row.x2 + 1 + cp[3];
      const y = occ[occ.length - 2].y2 + 1 + cp[0];
      row.x2 += fp.x;
      if (y + cp[2] > row.y2) row.y2 = y + cp[2]; // 这一行里来了更高的建筑，行的上沿跟着抬
      return { x, y, newLine: false };
    }
    const x = cp[3];
    const y = cp[0] + row.y2 + 1;
    occ.push({ x1: 0, y1: y - cp[0], x2: x + cp[1], y2: y + cp[2] });
    return { x, y, newLine: true };
  }

  /** 一行配方的生产建筑，每台带着分拣器；研究站一个位置往上叠到 maxLabLayers 层 */
  addMachines(sub) {
    const def = buildingMap[sub.building.name];
    const cat = def.category;
    const recipeId = parseInt(sub.recipeID);
    const mode = sub.acceleratorMode === 1 ? 1 : 0;
    let extra = 1; // 喷了增产剂：产量（加速时连原料）乘这么多
    if (this.recipe.proliferator) {
      if (sub.acceleratorMode === 0) extra += itemMap[this.recipe.proliferator].extra_rate;
      else if (sub.acceleratorMode === 1) extra += itemMap[this.recipe.proliferator].accelerate;
    }
    // 电力感应塔：一行里攒够间隔放一座（同一行配方里算）
    let towerThisLine = false;
    let towerDistance = 0;
    for (let i = 0; i < sub.building.num; i++) {
      this.buildingIndex++;
      this.lastProductionBuildingType = cat;
      const fp = this.footprintOf(sub);
      const { x, y, newLine } = this.placeMachine(fp);
      const z = 0;
      if (newLine) {
        towerThisLine = false;
        towerDistance = 0;
      }
      const machine = building({
        index: this.buildingIndex,
        localOffset: [{ x, y, z }, { x, y, z }],
        yaw: fp.yaw,
        itemId: def.itemId,
        modelIndex: def.modelIndex,
        recipeId,
        parameters: { acceleratorMode: mode },
      });
      const stacked = [];
      if (cat === CATEGORY.lab) {
        Object.assign(machine, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 });
        machine.parameters.researchMode = 1;
        this.buildings.push(machine);
        for (let layer = 1, i2 = i + 1; i2 < sub.building.num && layer < this.config.maxLabLayers; i2++, layer++, i++) {
          const h = buildingMap.lab.height * layer;
          const lab = this.nextBuilding({
            localOffset: [{ x, y, z: h }, { x, y, z: h }],
            yaw: machine.yaw, // 同一个数组（同 DSQ）
            itemId: def.itemId,
            modelIndex: def.modelIndex,
            recipeId,
            inputObjIdx: this.buildingIndex,
            outputToSlot: 14,
            inputFromSlot: 15,
            outputFromSlot: 15,
            inputToSlot: 14,
            parameters: { acceleratorMode: mode, researchMode: 1 },
          });
          this.buildings.push(lab);
          stacked.push(this.buildingIndex);
        }
      } else this.buildings.push(machine);
      const owner = machine.index;
      if (this.config.generateTeslaTower) {
        const rows = this.buildingArray.length;
        const interval = this.config.teslaTowerLineInterval;
        if ((interval > 1 && ((rows && rows % 2 === 0) || (newLine && rows % 2 === 1))) || (interval === 1 && rows)) {
          const t = teslaPlace({ x, y, z }, cat);
          towerDistance += t.distance;
          const every = this.config.teslaTowerInterval;
          if ((towerThisLine && towerDistance >= every) || (!towerThisLine && towerDistance >= every / 2) || (towerDistance >= every / 2 && this.blueprintSize.x - x < every)) {
            const tower = this.nextBuilding({ itemId: buildingMap.teslaTower.itemId, modelIndex: buildingMap.teslaTower.modelIndex, localOffset: [t.offset, t.offset] });
            towerDistance = 0;
            towerThisLine = true;
            this.buildingArray[this.buildingArray.length - 1].push({ index: tower.index, sorterList: [] });
            this.buildings.push(tower);
          }
        }
      }
      // 分拣器：从 slotMaxIndex 号槽往下，先出货后进货。不是整数台时最后一台的量按零头算；叠着的研究站算在底下这一台上
      let actualNum = Math.min(1, sub.building.num - i);
      if (cat === CATEGORY.lab) actualNum += stacked.length;
      const sorterList = this.addSorters(sub, def, { x, y, z }, owner, actualNum, extra);
      if (newLine) this.buildingArray.push([{ index: owner, sorterList }]);
      else this.buildingArray[this.buildingArray.length - 1].push({ index: owner, sorterList });
      for (const index of stacked) this.buildingArray[this.buildingArray.length - 1].push({ index, sorterList: [] });
    }
  }

  /**
   * 一台建筑的分拣器，返回它们的编号。每秒要搬的超过一级分拣器就用三级（只用三级时都是三级）；
   * 研究站叠得高、一根三级都搬不过来时，在下面第三个槽再放一根，满负荷搬，剩下的给原来那根
   */
  addSorters(sub, def, at, owner, actualNum, extra) {
    const cat = def.category;
    const speed = def.productionSpeed;
    const mk1 = buildingMap.sorterMk1;
    const mk3 = buildingMap.sorterMk3;
    const list = [];
    let slot = def.slotMaxIndex;
    // 放一根：side 是 output（从建筑往带上放）或 input（从带上往建筑拿），rate 登记的每秒搬多少
    const put = (item, side, sorter, rate, slotNo) => {
      const out = side === 'output';
      const b = this.nextBuilding({ itemId: sorter.itemId, modelIndex: sorter.modelIndex, filterId: itemMap[item.name].iconId, parameters: { length: 1 } });
      if (out) Object.assign(b, { inputObjIdx: owner, outputToSlot: -1, inputToSlot: 1, inputFromSlot: slotNo });
      else Object.assign(b, { outputObjIdx: owner, outputToSlot: slotNo, inputToSlot: 1 });
      const place = sorterPlace(at, cat, slotNo, out ? 0 : 1);
      b.localOffset = place.offset;
      b.yaw = place.yaw;
      this.buildings.push(b);
      list.push(this.buildingIndex);
      record(this.sorters, item.name, side, { index: b.index, rate, ownerObjIdx: owner, ownerName: sub.building.name, ownerOffset: { ...at }, recipeID: parseInt(sub.recipeID) });
    };
    // 一样东西一根（研究站搬不过来时两根，型号照总量挑），往下一个槽
    const each = (item, side, rate) => {
      const sorter = this.config.onlySorterMk3 || rate > mk1.sortingSpeed ? mk3 : mk1;
      if (cat === CATEGORY.lab && rate > mk3.sortingSpeed) {
        put(item, side, sorter, mk3.sortingSpeed, slot - 3);
        rate -= mk3.sortingSpeed;
      }
      put(item, side, sorter, rate, slot);
      slot--;
      if (!this.config.compactLayout && cat === CATEGORY.collider && slot === 5) slot = 2; // 对撞机不紧凑排时西边那三个槽不用
    };
    for (const item of sub.output) each(item, 'output', item.rate * speed * actualNum * extra);
    for (const item of sub.input) {
      let rate = item.rate * speed * actualNum;
      if (sub.acceleratorMode === 1) rate *= extra; // 加速时原料也多用，增产时不变
      // 研究站的第二根进货分拣器，本仓库改的：DSQ 原来照出货那段抄，写成从研究站往外拿、登记成供应这种料的分拣器，铺带时没人给它接带子，
      // 研究站下沿多出两头悬空的分拣器、这份料也少送一根。改成进货：指向研究站、登记进 input
      each(item, 'input', rate);
    }
    return list;
  }

  generateBuildings() {
    for (const sub of this.recipe.subRecipes) if (sub.building !== null) this.addMachines(sub);
  }

  /**
   * 带子排的先后：增产剂（取最高一级，线上不用它当原料时）、原料、终产物、多出来的（精炼油、氢、石墨烯、重氢）、别的中间产物。
   * 同一样东西后面又排到时不挪位置（对象键的先后）
   */
  sortItemSummary(summary) {
    const out = {};
    const pro = ['proliferatorMk3', 'proliferatorMk2', 'proliferatorMk1'];
    if (this.recipe.proliferator && !pro.includes(this.recipe.proliferator)) pro.unshift(this.recipe.proliferator); // input.js 另起名的喷涂用那份（这条线自己也产）
    for (const k of pro) {
      if (summary[k] && summary[k].toBuildingNum === 0) {
        out[k] = summary[k];
        break;
      }
    }
    for (const k in summary) if (summary[k].fromBuildingNum === 0) out[k] = summary[k];
    for (const k in summary) if (summary[k].toBuildingNum === 0) out[k] = summary[k];
    for (const k of ['refinedOil', 'hydrogen', 'graphene', 'deuterium']) if (summary[k] && summary[k].fromBuildingNum - summary[k].toBuildingNum > 0) out[k] = summary[k];
    for (const k in summary) if (summary[k].toBuildingNum !== 0 && summary[k].fromBuildingNum !== 0) out[k] = summary[k];
    return out;
  }

  /**
   * 本仓库加的：给生产建筑补进货分拣器时挑槽的先后（building 是 buildingMap 里的那项）。熔炉、制造台、研究站从 3 号往上，
   * 对撞机 2、1、0（不紧凑布局时西边 3~5 号不用，同 addSorters），别的从 0 号往上。头一个是 DSQ 原来固定用的；
   * 这些槽 addSorters 也会用，都在 footprint 给这台机器留的地方里
   */
  slotOrder(building) {
    const from = (a) => Array.from({ length: building.slotMaxIndex - a + 1 }, (_, i) => a + i);
    if ([CATEGORY.assembling, CATEGORY.smelter, CATEGORY.lab].includes(building.category)) return from(3);
    if (building.category === CATEGORY.collider) return [2, 1, 0];
    return from(0);
  }

  /** 本仓库加的：生产建筑 owner（编号）按 slotOrder 的先后还空着的第一个槽，都有分拣器接着了为 null */
  freeSlot(owner, building) {
    if (!this.usedSlots) {
      // 各台机器已经接了分拣器的槽：第一次用时从建好的分拣器里数，以后补一根记一根
      this.usedSlots = new Map();
      const add = (idx, slot) => {
        if (!this.usedSlots.has(idx)) this.usedSlots.set(idx, new Set());
        this.usedSlots.get(idx).add(slot);
      };
      for (const b of this.buildings) {
        if (!SORTER_IDS.has(b.itemId)) continue;
        if (b.outputObjIdx >= 0) add(b.outputObjIdx, b.outputToSlot);
        if (b.inputObjIdx >= 0) add(b.inputObjIdx, b.inputFromSlot);
      }
    }
    if (!this.usedSlots.has(owner)) this.usedSlots.set(owner, new Set());
    const used = this.usedSlots.get(owner);
    return this.slotOrder(building).find((s) => !used.has(s)) ?? null;
  }

  /**
   * 每种物品：从多少台建筑出、给多少台建筑用、每秒出多少（rate）、用多少（inputRate），要不要喷增产剂。
   * 研究站按叠好的位置数算台数。只在线上用、没有产出的（被排除的中间产物）当原料，rate 取用量
   */
  summarize() {
    const summary = {};
    for (const sub of this.recipe.subRecipes) {
      let extra = 1;
      if (this.recipe.proliferator) {
        if (sub.acceleratorMode === 0) extra += itemMap[this.recipe.proliferator].extra_rate;
        else if (sub.acceleratorMode === 1) extra += itemMap[this.recipe.proliferator].accelerate;
      }
      const def = sub.input === null ? null : buildingMap[sub.building.name];
      const machines = () => (def.category === CATEGORY.lab ? Math.ceil(sub.building.num / this.config.maxLabLayers) : sub.building.num);
      for (const out of sub.output) {
        let rate = 0;
        let from = 0;
        if (sub.input === null) rate = out.rate;
        else {
          from = machines();
          rate = out.rate * def.productionSpeed * sub.building.num * extra;
        }
        if (summary[out.name]) {
          summary[out.name].fromBuildingNum += from;
          summary[out.name].rate += rate;
        } else summary[out.name] = { rate, inputRate: 0, fromBuildingNum: from, toBuildingNum: 0 };
      }
      if (sub.input === null) continue;
      for (const inp of sub.input) {
        const to = machines();
        const s = summary[inp.name];
        if (s) {
          s.toBuildingNum += to;
          if (!s.needProliferator && sub.acceleratorMode !== -1) s.needProliferator = true;
          if (sub.acceleratorMode === 1) s.inputRate += inp.rate * def.productionSpeed * sub.building.num * extra;
          else s.inputRate += inp.rate * def.productionSpeed * sub.building.num;
        } else {
          let inputRate = inp.rate * def.productionSpeed * sub.building.num;
          if (sub.acceleratorMode === 1) inputRate *= extra;
          summary[inp.name] = { rate: 0, inputRate, fromBuildingNum: 0, toBuildingNum: to, needProliferator: sub.acceleratorMode !== -1 };
        }
      }
    }
    for (const k in summary) if (summary[k].rate === 0 && summary[k].inputRate !== 0) summary[k].rate = summary[k].inputRate;
    return summary;
  }

  /** 铺带子、把分拣器都指过去 */
  generateConveyorBelts() {
    this.itemSummary = this.sortItemSummary(this.summarize());
    const occ = this.occupiedArea;
    this.conveyorStartOffsetX = occ[occ.length - 1].x2;
    occ[occ.length - 1].x2++; // 横向空一格走喷涂带
    occ[occ.length - 2].y2++; // 竖向空一格，免得喷涂机撞到建筑
    for (const name in this.itemSummary) this.layItem(name, this.itemSummary[name]);
  }

  // 记下各出口取整前的秒流量，铺完再按比例分摊计划外送量。
  outputLabel(iconId, rate) {
    const label = { iconId, count: String(beltCount(rate * 60)) };
    if (!this.exits.has(iconId)) this.exits.set(iconId, []);
    this.exits.get(iconId).push({ label, rate });
    return label;
  }

  /** 一种物品的带子：照运力一列列铺，直到出的（原料是要的）都接完 */
  layItem(name, item) {
    const slow = buildingMap.conveyorBeltMk1;
    const fast = buildingMap.conveyorBeltMK3;
    let conveyor = slow;
    if (this.config.onlyConveyorBeltMk3) conveyor = fast;
    else if (item.rate >= slow.transportSpeed) {
      if (item.rate === slow.transportSpeed && this.config.upgradeConveyorBelt) conveyor = fast;
      else if (item.rate > slow.transportSpeed) conveyor = fast;
    }
    // 一列最多运多少：只有原料能堆叠
    const maxRate = item.fromBuildingNum === 0 ? this.fastBeltSpeed * this.config.conveyorBeltStackLayer : this.fastBeltSpeed;
    const perBelt = this.config.maxSorterNumOneBelt;
    const s = this.sorters[name];
    for (let totalDone = 0; item.rate - totalDone > ZERO; ) {
      let coat = item.needProliferator;
      let done = 0;
      let label = null;
      let room = Math.min(maxRate, item.rate - totalDone);
      const inputs = [];
      const outputs = [];
      let count = 0;
      if (item.fromBuildingNum !== 0) {
        // 出货分拣器从后往前接，这一列运不下的留给下一列
        for (let j = s.output.length - 1; j >= 0; j--) {
          if (s.output[j].rate - room > ZERO) break;
          if (count % perBelt === 0) inputs.push([s.output[j].index]);
          else inputs[inputs.length - 1].push(s.output[j].index);
          room -= s.output[j].rate;
          done += s.output[j].rate;
          s.output.pop();
          count++;
        }
      } else {
        // 原料：带头贴标签写每分钟多少
        inputs.push([]);
        label = { iconId: itemMap[name].iconId, count: String(beltCount(room * 60)) };
        done += room;
      }
      totalDone += done;
      let left = done; // 这一列实际运的
      count = 0;
      // 氢、精炼油：每铺一列，等着接的用料分拣器整串倒一次序（DSQ 原来在这里把用自己产物的 X 射线裂解、重整精炼排到最后，
      // 顺手倒的；那两张配方的处理删了，倒序留着，去掉蓝图会变）
      if (['hydrogen', 'refinedOil'].includes(name) && item.toBuildingNum !== 0) s.input.reverse();
      if (item.toBuildingNum !== 0) {
        for (let j = s.input.length - 1; j >= 0; j--) {
          if (totalDone + ZERO < item.rate && left + ZERO < s.input[j].rate) {
            // 这列不够这台用、后面还有列：这台拆成两根分拣器，一根接这列剩下的，另补一根接下一列
            // 本仓库加的：要拆的这台机器没有空槽了（补的分拣器只能和已有的落在同一格），在后面才接的里找最近一台有空槽的，
            // 两项对调、这一项重来：那台拆开，这台整份从下一列接
            const list = s.input;
            if (this.freeSlot(list[j].ownerObjIdx, buildingMap[list[j].ownerName]) == null) {
              let k = j - 1;
              while (k >= 0 && this.freeSlot(list[k].ownerObjIdx, buildingMap[list[k].ownerName]) == null) k--;
              if (k >= 0) {
                [list[j], list[k]] = [list[k], list[j]];
                j++;
                continue;
              }
            }
            outputs.push([s.input[j].index]);
            this.splitSorter(s.input, j, s.input[j].rate - left);
            break;
          }
          // 一列接的分拣器到了上限，或这是头一根：从新的一节接
          if (count % perBelt === 0) outputs.push([s.input[j].index]);
          else outputs[outputs.length - 1].push(s.input[j].index);
          left -= s.input[j].rate;
          s.input.pop();
          count++;
          if (left <= 0) {
            // 不会再铺新的列了还有没接的（台数不是整数的误差）：接着接
            if (j > 0 && totalDone >= item.rate) continue;
            break;
          }
        }
      } else {
        // 终产物：带尾贴标签写每分钟多少，不喷
        outputs.push([]);
        label ??= this.outputLabel(itemMap[name].iconId, left); // 只供喷涂机的增产剂也走这里，已有入口标签
        coat = false;
      }
      this.layColumn(conveyor, item.fromBuildingNum === 0 ? -1 : 1, inputs, outputs, label, coat);
    }
  }

  /**
   * list[j] 那根进货分拣器这一列只够它用一部分：给同一台建筑补一根（rate 每秒）接下一列，排到最前面等下一列接，原来那项去掉。
   * 熔炉补到第三根分拣器时侧边要多一格，同一行后面的建筑和分拣器往右挪一格
   */
  splitSorter(list, j, rate) {
    const e = list[j];
    const owner = buildingMap[e.ownerName];
    const sorter = this.config.onlySorterMk3 || rate > buildingMap.sorterMk1.sortingSpeed ? buildingMap.sorterMk3 : buildingMap.sorterMk1;
    const b = this.nextBuilding({ itemId: sorter.itemId, modelIndex: sorter.modelIndex, outputObjIdx: e.ownerObjIdx, inputToSlot: 1, parameters: { length: 1 } });
    // 本仓库改的：DSQ 原来固定接 3 号（熔炉、制造台、研究站）、2 号（对撞机）、0 号（别的），同一台机器要补第二根
    // （两种原料都在带子交界处拆开，或一种拆过两次）或这个槽原来就有分拣器（原料多的配方）时，两根落在同一格、互相碰撞。
    // 改成从同一个槽起挑这台机器还空着的（freeSlot），补第一根、槽又空着时照旧
    b.outputToSlot = this.freeSlot(b.outputObjIdx, owner) ?? this.slotOrder(owner)[0];
    this.usedSlots.get(b.outputObjIdx).add(b.outputToSlot);
    const place = sorterPlace(e.ownerOffset, owner.category, b.outputToSlot, 1);
    b.localOffset = place.offset;
    b.yaw = place.yaw;
    this.buildings.push(b);
    let shifting = false;
    let found = false;
    for (const row of this.buildingArray) {
      for (const spot of row) {
        if (spot.index === e.ownerObjIdx) {
          spot.sorterList.push(b.index);
          found = true;
          if (owner.category === CATEGORY.smelter && spot.sorterList.length === 3) shifting = true;
          else break;
        } else if (shifting) {
          let left = 1 + spot.sorterList.length;
          for (const x of this.buildings) {
            if (x.index === spot.index || spot.sorterList.includes(x.index)) {
              x.localOffset[0].x += 1;
              x.localOffset[1].x += 1;
              left--;
            }
            if (left <= 0) break;
          }
        }
      }
      if (found) break;
    }
    list.unshift({ index: b.index, rate, ownerObjIdx: e.ownerObjIdx, ownerName: e.ownerName, ownerOffset: e.ownerOffset, recipeID: e.recipeID });
    list.pop();
  }

  /**
   * 把所有喷涂机串成一条增产剂带：从最上一行最左那台起，同一行里朝一个方向走，到头了往下找隔两行（2、4、6…）的那排，
   * 拐过去、掉头接着走。selfSpray 时带头先过一台喷涂机绕一圈，增产剂自己也喷上
   */
  generateConveyorBeltsForSprayCoater() {
    const list = this.sprayCoaterOffsetList;
    if (list.length === 0) return;
    const pro = this.itemSummary[this.recipe.proliferator];
    let conveyor = buildingMap.conveyorBeltMk1;
    if (this.config.onlyConveyorBeltMk3) conveyor = buildingMap.conveyorBeltMK3;
    else if (pro && pro.rate > conveyor.transportSpeed) conveyor = buildingMap.conveyorBeltMK3;
    else if (!pro) conveyor = buildingMap.conveyorBeltMK3;
    let first = list[0];
    for (const at of list) {
      if (at.y > first.y) {
        first = at;
        continue;
      }
      if (at.y === first.y && at.x < first.x) first = at;
    }
    let label = { iconId: itemMap[this.recipe.proliferator].iconId };
    const up = (offset, parameters = null) => this.pushNode(offset, [0, 0], conveyor, parameters);
    if (this.config.selfSpray) {
      this.selfSprayLoop(first, conveyor, label);
      label = null;
    }
    up({ x: first.x - 1, y: first.y, z: 1 }, label);
    up({ x: first.x, y: first.y, z: 1 });
    let done = 1;
    let now = first;
    let dir = 1;
    while (done < list.length) {
      // 这一排里顺着方向接着走
      for (const at of list) {
        if (at.y !== now.y) continue;
        if (dir === 1 ? at.x > now.x : at.x < now.x) {
          for (let x = now.x + dir; dir === 1 ? x <= at.x : x >= at.x; x += dir) up({ x, y: now.y, z: 1 });
          now = at;
          done++;
        }
      }
      if (done === list.length) break;
      // 往下找最近的一排（隔 2、4、6… 行），先在这一排走到它的正上方，拐下去，再横着走到它
      let found = false;
      list.reverse();
      for (let delta = 2; !found; delta += 2) {
        if (delta > now.y) throw new Error('喷涂剂排线错误');
        for (const at of list) {
          if (at.y !== now.y - delta) continue;
          let last = now;
          if (dir === 1 && at.x > now.x) {
            for (let x = now.x + 1; x <= at.x; x++) {
              last = { x, y: now.y, z: 1 };
              up(last);
            }
          } else if (dir === -1 && at.x < now.x) {
            for (let x = now.x - 1; x >= at.x; x--) {
              last = { x, y: now.y, z: 1 };
              up(last);
            }
          }
          last = { x: last.x + dir, y: last.y, z: 1 };
          up(last);
          for (let i = 1; i <= delta; i++) {
            last = { x: last.x, y: now.y - i, z: 1 };
            up(last);
          }
          if (dir === -1 && at.x > last.x + 1) for (let x = last.x + 1; x < at.x; x++) up({ x, y: last.y, z: 1 });
          else if (dir === 1 && at.x < last.x - 1) for (let x = last.x - 1; x > at.x; x--) up({ x, y: last.y, z: 1 });
          up({ x: at.x, y: at.y, z: 1 });
          done++;
          now = at;
          found = true;
          break;
        }
      }
      dir = -dir;
    }
    this.buildings.push(this.conveyorNode({ x: now.x + dir, y: now.y, z: 1 }, [0, 0], conveyor, -1, -1, null));
  }

  /** selfSpray：增产剂带头在带子区左边先过一台喷涂机、绕一圈抬到第 1 层，再接到第一台喷涂机那排 */
  selfSprayLoop(first, conveyor, label) {
    const X = this.conveyorStartOffsetX;
    const start = { x: first.x, y: first.y, z: first.z };
    // 最后一行是研究站、对撞机时多让两格，化工厂一格
    if (this.lastProductionBuildingType === CATEGORY.lab || this.lastProductionBuildingType === CATEGORY.collider) start.y += 2;
    else if (this.lastProductionBuildingType === CATEGORY.plant) start.y += 1;
    const Y = start.y;
    const at = (dx, dy, z) => ({ x: dx === 0 ? X : X + dx, y: Y + dy, z });
    this.buildings.push(this.sprayCoater(at(-1, 4, 0), [0, 0]));
    // 带头（贴增产剂的标签）往下过喷涂机，绕回来抬高
    const LOOP = [
      [-1, 6, 0], [-1, 5, 0], [-1, 4, 0], [-1, 3, 0], [-1, 2, 0], [-2, 2, 0], [-2, 3, 0], [-2, 4, 0.5], [-2, 5, 1], [-2, 6, 1],
      [-1, 6, 1], [0, 6, 1], [0, 5, 1], [0, 4, 1], [0, 3, 1], [-1, 3, 1], [-2, 3, 1], [-2, 2, 1], [-2, 1, 1], [-1, 1, 1],
    ];
    LOOP.forEach(([dx, dy, z], k) => this.pushNode(at(dx, dy, z), [0, 0], conveyor, k === 0 ? label : null));
    for (let i = 0; i < start.x - X; i++) this.pushNode({ x: X + i, y: Y + 1, z: 1 }, [0, 0], conveyor);
    for (let i = 0; i < start.y - first.y; i++) this.pushNode({ x: start.x - 1, y: Y - i, z: 1 }, [0, 0], conveyor);
  }

  toStr() {
    return toOldStr(this.blueprintTemplate);
  }
}
