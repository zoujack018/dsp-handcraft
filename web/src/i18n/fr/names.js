// 物品、建筑、配方名（法文）：游戏官方译名在 names-game.js（tools/i18n/game-names.mjs 从游戏 Locale/1036 生成，别手改），
// 这里是游戏里没有、或者页面上的意思和游戏那条不一样的，盖在上面。
import game from './names-game.js';

export default {
  ...game,
  '传送带': 'Convoyeur', // 页面上单说「传送带」多是泛指（游戏里这个名字是一级的那种：Convoyeur MK I；游戏的统计页泛指也写 Convoyeur）
  '粒子对撞机': 'Micro-collisionneur', // DSQ 的叫法，同微型粒子对撞机
  '\u00a0-\u00a0推进器': 'Propulseur',
  '黄爪': 'Trieur MK I', // 一级分拣器，同绿爪、蓝爪照游戏的 Trieur MK II / MK III
  '[射线接收带透镜]临界光子': '[Récepteur de rayons avec lentille] Photon critique',
  '[充电]蓄电器（满）-放置充电': '[Recharge] Accumulateur (chargé) - rechargé sur place',
  '[充电]蓄电器（满）-能量枢纽充电': '[Recharge] Accumulateur (chargé) - rechargé dans un échangeur d\'énergie',
  'Mk.Ⅰ': 'MK I', // 游戏法文的等级都这么写：Convoyeur MK I、Assembleur MK II、Multiplicateur MK III
  'Mk.Ⅱ': 'MK II',
  'Mk.Ⅲ': 'MK III',
  // 游戏法文把石矿（Stone）、石材（Stone Brick）都叫 Pierre，页面上分不开：石矿照游戏写 Pierre，石材照英文名写
  '石材': 'Brique de pierre',
  '[无中生有]石材': '[À partir de rien] Brique de pierre',
  '有机晶体（原始）': 'Cristal organique (primaire)', // 游戏里拼错成 pirmaire
};
