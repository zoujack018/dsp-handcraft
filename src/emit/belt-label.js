// 带子标数：只有 JS 用，不放进和 Rust 对照的数据层（src/rules/）。
/** 带标只有整数，正流量最少写 1。 */
export const beltCount = (rate) => rate > 0 && rate < 0.5 ? 1 : Math.round(rate);
