// 挑物品弹窗里的格子照游戏物品面板摆：14 列 8 行，一格不挪（计算器、生成器共用；弹窗在 picker.js）
export const COLS = 14, ROWS = 8;
/** at(x)：这一样在第几行、第几列；cell(x)：这一格长什么样。没东西的格子是 null，弹窗画成空格子占着位置：
 *  建筑只有 5 行，下面 3 行全空着（用户 12/27 选的）。做不出来的矿那列（第 14 列）也在（用户 12/27 加回来）。
 *  回的数组带着 cols（一行几格） */
export function gridOf(list, { at, cell }) {
  const rows = Math.max(ROWS, ...list.map((x) => at(x)[0])), cols = Math.max(COLS, ...list.map((x) => at(x)[1]));
  const out = Array(rows * cols).fill(null);
  for (const x of list) { const [r, c] = at(x); out[(r - 1) * cols + c - 1] = cell(x); }
  return Object.assign(out, { cols });
}
