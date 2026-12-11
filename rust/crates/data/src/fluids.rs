// 生成的，别手改：node tools/rust/gen-fluids.mjs（读游戏 29659 版导出的物品表 out/seed-data/tables-29659.json，
// ItemProtoSet 签名 9CE05937BC522A3CF37A2F3F4C017AE9，175 种物品里 IsFluid 为真的，按编号从小到大）。
// 生成时核过和 src/gamedata.js 的 FLUIDS 一样（同样的物品、同样的先后）；tests/golden.rs 另和 JS 的常数逐个比
use crate::ids::ItemId;

/// 液体：水、原油、精炼油、硫酸、氢、重氢
pub const FLUIDS: [ItemId; 6] = [
    ItemId(1000),
    ItemId(1007),
    ItemId(1114),
    ItemId(1116),
    ItemId(1120),
    ItemId(1121),
];
