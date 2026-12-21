// 分拣器（2011~2014）：规划器、计算器、一塔一物、消耗页阵列共用。
import tiers from '../../data/ProductionTiers.json' with { type: 'json' };
import headroom from '../../data/SorterHeadroom.json' with { type: 'json' };

/** 各类分拣器按长度（1/2/3 格）的速度，个/分钟（BWIKI「分拣器」词条，按未升级堆叠计算，game-rules 第 3 条）。
 * 2011 至 2014 依次为普通、高速、极速、集装分拣器。 */
export const SORTER_SPEED = tiers.SORTER_SPEED;

// 分拣器自身的端口。工厂槽位和带子端的 -1 另写在 inputFromSlot / outputToSlot。
// BlueprintUtils 按这两个口导出。建造时扫全部 16 口，FactorySystem.Import 读档只核对 0、1 口，
// 如果误用叠层的 14、15 口，空的 1 号口会把原本有效的取货目标清零。
export const SORTER_PORTS = { inputToSlot: 1, outputFromSlot: 0 };

export function checkSorterPorts(s, err) {
  if (s.inputToSlot !== SORTER_PORTS.inputToSlot || s.outputFromSlot !== SORTER_PORTS.outputFromSlot) {
    err(`分拣器 ${s.index} 自身端口错误（取 ${s.inputToSlot}、放 ${s.outputFromSlot}），应从 1 号口取、0 号口放，读档后可能断开`);
  }
}

export const SORTER_HEADROOM = headroom;

/**
 * loads 是一台工厂（或一叠研究站）每分钟各种料和产物的量。只适用于上下各三个槽的工厂。
 * 照 plan/sorters.js 的算法放宽着算：上下两侧、每侧最多 3 根分拣器，每侧的通道里每条轨道一种物品、
 * 离得最近的那条伸 1 格、再远 2 格、3 格；一种物品不够快就并排加根（根数同 sorters.js：⌈量 × 余量 ÷ 速度⌉）。
 * 这样都摆不下，排法里一定有「分拣器不够快」
 */
export function canFeed(loads, speed) {
  const n = loads.length;
  if (n > 6) return false;
  const used = [0, 0];
  const taken = new Uint8Array(6); // 位置 0~2 是一侧的长 1/2/3，3~5 是另一侧
  const go = (i) => {
    if (i === n) return true;
    for (let pos = 0; pos < 6; pos++) {
      if (taken[pos]) continue;
      const k = Math.ceil((loads[i] * SORTER_HEADROOM) / speed[(pos % 3) + 1] - 1e-9);
      const sd = pos < 3 ? 0 : 1;
      if (used[sd] + k > 3) continue;
      taken[pos] = 1;
      used[sd] += k;
      if (go(i + 1)) return true;
      taken[pos] = 0;
      used[sd] -= k;
    }
    return false;
  };
  return go(0);
}
