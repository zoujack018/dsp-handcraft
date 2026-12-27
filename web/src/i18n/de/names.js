// 物品、建筑、配方名（德文）：游戏官方译名在 names-game.js（tools/i18n/game-names.mjs 从游戏 Locale/1031 生成，别手改），
// 这里是游戏里没有、或者页面上的意思和游戏那条不一样的，盖在上面。
import game from './names-game.js';

export default {
  ...game,
  '传送带': 'Fließband', // 页面上单说「传送带」多是泛指（游戏里这个名字是一级的那种：Fließband Typ I）
  '粒子对撞机': 'Mikro-Beschleuniger', // DSQ 的叫法，同微型粒子对撞机
  '\u00a0-\u00a0推进器': 'Triebwerk',
  '黄爪': 'Sorter Typ I', // 一级分拣器的游戏名（泛指的「分拣器」游戏叫 Sorter）
  '[射线接收带透镜]临界光子': '[Strahlen-Receiver mit Linse] Kritisches Photon',
  '[充电]蓄电器（满）-放置充电': '[Laden] Akkumulator (voll) – vor Ort geladen',
  '[充电]蓄电器（满）-能量枢纽充电': '[Laden] Akkumulator (voll) – im Energietauscher geladen',
  // 等级：德文游戏写 Typ I / II / III（Fließband Typ III、Proliferator Typ II），不写 Mk.
  'Mk.Ⅰ': 'Typ I',
  'Mk.Ⅱ': 'Typ II',
  'Mk.Ⅲ': 'Typ III',
};
