import { items } from "./itemsData.js";
export const itemsMap = new Map();
for (const i of items) {
    itemsMap.set(i.id, i);
}

/** 传送带类 建筑id */
export const beltBuildIds = new Set([
    2001, // 传送带
    2002, // 高速传送带
    2003, // 极速传送带
]);

/** 是否 传送带 */
export function isBelt(id) { return beltBuildIds.has(id); }

/** 分拣器类 建筑id */
export const inserterBuildIds = new Set([
    2011, // 分拣器
    2012, // 高速分拣器
    2013, // 极速分拣器
    2014, // 集装分拣器
]);

/** 是否 分拣器 */
export function isInserter(id) { return inserterBuildIds.has(id); }

/** 制造厂类(需指定制造配方的建筑) 建筑id */
export const assemblerBuildIds = new Set([
    2303, // 制造台 Mk.I
    2304, // 制造台 Mk.II
    2305, // 制造台 Mk.III
    2318, // 重组式制造台
    2302, // 电弧熔炉
    2315, // 位面熔炉
    2319, // 负熵熔炉
    2308, // 原油精炼厂
    2309, // 化工厂
    2317, // 量子化工厂
    2310, // 微型粒子对撞机
]);

/** 是否 制造厂类建筑(需指定制造配方的建筑) */
export function isAssembler(id) { return assemblerBuildIds.has(id); }

/** 是否 研究站 */
export function isLab(id) { return id === 2901 || id === 2902; }

/** 炮台类 建筑id */
export const turretBuildIds = new Set([
    3001, // 高斯机枪塔
    3002, // 高频激光塔
    3003, // 聚爆加农炮
    3004, // 磁化电浆炮
    3005, // 导弹防御塔
    3006, // 干扰塔
    3010, // 近程电浆塔
]);

/** 是否 炮台 */
export function isTurret(id) { return turretBuildIds.has(id); }