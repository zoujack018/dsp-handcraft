// 计算器的圣诞装饰（用到才下，过了季节不下）：左栏底下「生成一塔一物蓝图」上面一小块地，一道积雪、一棵树、一座姜饼屋（同画稿 v4 的 scene）。
// 左栏上面的东西多了，碰到这块地就不画（装饰不压东西）
import { treeArt } from '../../ui/xmas.js';
import { houseArt } from '../../ui/xmas-art.js';

const svg = (w, h, vb, art, x, bottom, z) => `<svg class="xm" style="position:absolute;left:${x}px;bottom:${bottom}px;z-index:${z}" width="${w}" height="${h}" viewBox="${vb}" aria-hidden="true">${art}</svg>`;

/** host：左栏放这块地的那一格（贴着按钮上沿，288 宽） */
export function festive(host) {
  const w = 288, s = 0.8;
  const tw = 120 * s, th = (tw * 240) / 244, hw = 92 * s, hh = (hw * 152) / 172;
  const p = `M0 14V7C${w * 0.12} 1 ${w * 0.26} 10 ${w * 0.42} 6S${w * 0.7} 1 ${w * 0.84} 6S${w * 0.95} 9 ${w} 5V14Z`;
  const drift = svg(w, 14, `0 0 ${w} 14`, `<path class="w" d="${p}"/><path class="lo" stroke-width="1.2" d="${p.replace(/^M0 \d+V/, 'M0 ').replace(/V\d+Z$/, '')}"/>`, 0, 0, 9);
  host.innerHTML = drift + svg(tw, th, '0 0 244 240', treeArt(), 24, -6, 10) + svg(hw, hh, '0 0 172 152', houseArt(), 24 + tw + 18, -4, 10);
  host.style.height = `${Math.ceil(th)}px`;
  /** 上面的内容碰到这块地就藏起来 */
  return (above) => {
    if (!above) return;
    const top = host.getBoundingClientRect().top, bottom = above.getBoundingClientRect().bottom;
    host.style.visibility = bottom > top - 4 ? 'hidden' : '';
  };
}
