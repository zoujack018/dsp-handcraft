// 物品、建筑、配方名（西班牙文）：游戏官方译名在 names-game.js（tools/i18n/game-names.mjs 从游戏 Locale/3082 生成，别手改），
// 这里是游戏里没有、或者页面上的意思和游戏那条不一样的，盖在上面。
import game from './names-game.js';

export default {
  ...game,
  '传送带': 'Cinta', // 页面上单说「传送带」多是泛指（游戏里这个名字是一级的那种：Cinta Transportadora Mk.I）
  '粒子对撞机': 'Colisionador de Partícula en miniatura', // DSQ 的叫法，同微型粒子对撞机
  '\u00a0-\u00a0推进器': 'Propulsor',
  '黄爪': 'Clasificador',
  '[射线接收带透镜]临界光子': '[Receptor de Rayos con lente] Fotón Crítico',
  '[充电]蓄电器（满）-放置充电': '[Carga] Acumulador (lleno) - cargado en su sitio',
  '[充电]蓄电器（满）-能量枢纽充电': '[Carga] Acumulador (lleno) - cargado en Intercambiador de Energía',
  'Mk.Ⅰ': 'Mk.I',
  'Mk.Ⅱ': 'Mk.II',
  'Mk.Ⅲ': 'Mk.III',
};
