// 挑物品弹窗里的格子照游戏物品面板摆（计算器、生成器共用；弹窗在 picker.js）
/** at(x)：这一样在第几行、第几列；made(x)：做得出来吗；cell(x)：这一格长什么样。没东西的格子是 null。
 *  最右边整列都做不出来的不要（用户 12/26「直接给裁掉」）：物品页少掉木材、金伯利矿石那列，剩 13 列；建筑页还是 14 列。
 *  回的数组带着 cols（一行几格） */
export function gridOf(list, { at, made, cell }) {
  const spot = new Map(list.map((x) => [at(x).join('-'), x]));
  const rows = Math.max(0, ...list.map((x) => at(x)[0])), cols = Math.max(0, ...list.filter(made).map((x) => at(x)[1]));
  const out = [];
  for (let r = 1; r <= rows; r++) for (let c = 1; c <= cols; c++) out.push(spot.has(`${r}-${c}`) ? cell(spot.get(`${r}-${c}`)) : null);
  return Object.assign(out, { cols });
}
