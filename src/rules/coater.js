// 喷涂机（2313）：规划器和独立检查共用。

/**
 * 喷涂机那一格头顶留多高（比它骑的带子高出的层数）：碰撞盒高的那块 2.5 m，约 1.9 层（out/colliders，推断，没实测；
 * docs/game-rules.md 第 14、24 条）。同一格叠喷涂机时上一台高 2 层，正好不碰
 */
export const COATER_HEADROOM = 2;
/** 比喷涂机骑的带子高 dz 层的带子在喷涂机那一格会不会撞：高出 0.3~2 层之间的都撞 */
export const beltHitsCoater = (dz) => dz > 0.3 && dz < COATER_HEADROOM - 0.01;
