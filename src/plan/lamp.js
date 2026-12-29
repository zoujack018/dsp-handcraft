// 流速监测器的检测线照这张图自己的试跑定（用户 12/29：「每个图都该怎么设定，不要一刀砍死」）。
// 一律「要的减 5 个」两头不讨好：每分钟要 10 个的出 5 个就绿，150 引力矩阵那种一阵多一阵少的来回红。813 张真实题和常见题，够产还会误红的 46 张 → 6 张，
// 产量小的检测线反而更紧（最松的那 5%：要的五成 → 八成多）。欠产的不照自己定，还用原来的，照样红。
import { settled } from './calm.js';
import { LAMP_DIP, LAMP_LEAST, LAMP_ROOM } from './tuning.js';

const MINUTE = 3600; // 帧

/**
 * runs 是 lookTasks 的结果，rate 每分钟要几个，spans 是看了的统计时长（帧，头一种是图上现在的）。返回 { span 统计时长, line 每分钟到几个亮绿灯 }。
 * 满产以后最少的那一阵出几个，再留一点（最多留三成）：开工先后没试到的、玩家那边耽误的。时长挑最少的那阵离要的最近的，差不多就用图上现在的。
 * 最少的那一阵不到 2 个，留不出余地，怎么设都会闪，返回 null。看的这一阵还没满产的开工先后不拿来定，全都没满的说不准，返回 undefined（用原来的）
 */
export function lampFor(runs, rate, spans) {
  const full = runs.map((r) => [r, settled(r, rate)]).filter((x) => x[1] != null);
  if (!full.length) return undefined;
  let best = null;
  for (const [i, span] of spans.entries()) {
    const want = (rate * span) / MINUTE, low = Math.min(Math.max(want, 2), ...full.flatMap(([r, k]) => r.lows[0][i].slice(k)));
    if (!best || Math.min(1, low / want) > Math.min(1, best.low / best.want) + 0.005) best = { span, want, low };
  }
  const { span, want, low } = best;
  if (low < 2) return null;
  const least = Math.min(want, low), need = Math.max(1, least * LAMP_LEAST, least - Math.max(1, want * LAMP_ROOM) - Math.max(0, want - low) * LAMP_DIP);
  return { span, line: Math.max(1, Math.floor((need * MINUTE) / span + 1e-6)) };
}
