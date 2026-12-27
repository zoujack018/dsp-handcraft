// 蓝图预览器的「检查（宽松）」：独立检查（src/emit/check.js）是照生成器的写法查的，玩家自己搭的蓝图会报一大堆写法不同的地方
// （竖直升降的写法、槽位、配方、供电覆盖……antian 那张能用的蓝图报 99 处）。这里只挑游戏里贴不上、或者贴了会坏的几类给玩家看，
// 别的不报：建筑相撞（分拣器之间的不算，玩家的图里常有、游戏能贴）、两座物流站太近、供电设施太近、传送带两节接不上、
// 分拣器太斜、模型号不对（贴的时候报错崩掉）。带子之间穿模（游戏不查）、卫星配电站离物流站的那圈（游戏里导出的蓝图也报）不算。
// 跨好几条纬度带的蓝图（全球蓝图）不查：独立检查拿各区自己的坐标比，不同区的建筑看着挤在一起，全是误报
import { checkBlueprint } from '../emit/check.js';
import { fromStr } from '../vendor/codec/parser.js';

/** 集装机碰分流器：独立检查一律按 38 号的十字算，39、40 号的形状不一样（game-rules 第 66 条），会误报，只认 38 号的 */
const onFan = (m, at) => at.get(Number(/^自动集装机 \d+ 和四向分流器 (\d+) 撞了$/.exec(m)?.[1]))?.modelIndex === 38;
/** 几类：key、页面上写的名字、认哪些报错（at：编号 → 建筑） */
export const RULES = [
  { key: 'clash', name: '建筑不相撞', bad: '建筑相撞', test: (m, at) => (/与.*(碰撞|按游戏的建造盒会撞（赤道上就撞）)$/.test(m) || /压在/.test(m) || onFan(m, at)) && !/^分拣器/.test(m) },
  { key: 'station', name: '物流站间距够', bad: '物流站太近', test: (m) => /^物流站 \d+ 与 \d+ 相距/.test(m) },
  { key: 'power', name: '供电设施间距够', bad: '供电设施太近', test: (m) => /离得太近（中心至少隔|顶盘相碰|离工厂 \d+ 太近/.test(m) },
  { key: 'belt', name: '传送带接得上', bad: '传送带接不上', test: (m) => /^传送带 \d+→\d+ (不相邻|两节相距超过|斜着升降)|^传送带 \d+ 在地面以下/.test(m) },
  { key: 'sorter', name: '分拣器不太斜', bad: '分拣器太斜', test: (m) => /^分拣器 \d+ 太斜/.test(m) },
  { key: 'model', name: '模型号没问题', bad: '模型号不对', test: (m) => /模型号/.test(m) },
];

/** 查一张蓝图：[{ key, name, bad, count, samples: 前几条原话 }]，count 为 0 是这一类没问题；跨好几条纬度带的不查，返回 null */
export function lenientCheck(str) {
  const bp = fromStr(str.trim());
  if (bp.areas.length > 1) return null;
  // 坐标不是数、或大得离谱（一个星球一圈也就一千来格）的坏数据：独立检查会算很久、冻住页面，直接当查不了（页面上写「查不了这张」）
  const sane = (p) => Math.abs(p.x) < 1e4 && Math.abs(p.y) < 1e4 && Math.abs(p.z) < 1e4;
  if (!bp.buildings.every((b) => b.localOffset.every(sane))) throw new Error('coordinates out of range');
  const { errors } = checkBlueprint(str, { maxErrors: 1e7 });
  const at = new Map(bp.buildings.map((b) => [b.index, b]));
  return RULES.map((r) => {
    const hit = errors.filter((m) => r.test(m, at));
    return { key: r.key, name: r.name, bad: r.bad, count: hit.length, samples: hit.slice(0, 3) };
  });
}
