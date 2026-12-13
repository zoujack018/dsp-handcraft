// 分拣器（2011~2014）：规划器、计算器、一塔一物、消耗页阵列共用。

/** 各类分拣器按长度（1/2/3 格）的速度，个/分钟（BWIKI「分拣器」词条，按未升级堆叠计算，game-rules 第 3 条） */
export const SORTER_SPEED = {
  2011: { 1: 90, 2: 45, 3: 30 }, // 分拣器
  2012: { 1: 180, 2: 90, 3: 60 }, // 高速分拣器
  2013: { 1: 360, 2: 180, 3: 120 }, // 极速分拣器
  2014: { 1: 600, 2: 300, 3: 150 }, // 集装分拣器
};

// 分拣器自身的端口。工厂槽位和带子端的 -1 另写在 inputFromSlot / outputToSlot。
// BlueprintUtils 按这两个口导出。建造时扫全部 16 口，FactorySystem.Import 读档只核对 0、1 口，
// 如果误用叠层的 14、15 口，空的 1 号口会把原本有效的取货目标清零。
export const SORTER_PORTS = { inputToSlot: 1, outputFromSlot: 0 };

export function checkSorterPorts(s, err) {
  if (s.inputToSlot !== SORTER_PORTS.inputToSlot || s.outputFromSlot !== SORTER_PORTS.outputFromSlot) {
    err(`分拣器 ${s.index} 自身端口错误（取 ${s.inputToSlot}、放 ${s.outputFromSlot}），应从 1 号口取、0 号口放，读档后可能断开`);
  }
}
