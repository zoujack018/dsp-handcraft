// 网页后台（web/src/worker.js）的一段：全球。勾上的几块都排好以后拼成一张（约定见 docs/globe.md「拼成一张」）。
// 拼图、照游戏贴一遍、查碰撞、补电线杆都在 src/planet/join.js，按需下载（parts/globe.js）
import { part } from '../parts.js';
import { alignWords } from '../beacon.js';
import { hub } from './state.js';

/**
 * pieces：[{ key 哪一块, str 蓝图码, place 后台给那张图的摆法, times 贴几张 }]，title、desc、icons 写进蓝图头（不给照默认），goals 每块做什么、做多少（写在对齐的信标上，beacon.js 的 alignWords）。
 * 回 { str, buildings 几座, areas 几个区, nets 连完几张电网, added 补了几座电线杆, errors 查出来的问题, error }：
 * parts 分开贴的几份（src/planet/split.js；建筑不多、或者查出问题的是空的），plots 每块地方单独一张 { [哪一块]: { str, buildings } }。errors 里有东西也照样给图；error 是压根拼不成（放不下、图认不出来）
 */
export function globeJoin({ pieces, title, desc, icons, goals }) {
  const { joinPlanet, plotSheets, splitPlanet } = part('globe'), whole = joinPlanet(pieces, { title, desc, icons, mark: alignWords(goals, hub.beaconPack) });
  const { str, buildings, areas, nets, added, errors } = whole;
  return { str, buildings, areas, nets, added, errors, parts: errors.length ? [] : splitPlanet(whole, { title }), plots: plotSheets(whole), error: null };
}
