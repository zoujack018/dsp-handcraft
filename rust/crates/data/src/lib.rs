//! 游戏数据层（src/gamedata.js）和游戏规则（src/rules/*.js）的 Rust 版，和 JS 逐位一样（约定见 rust/README.md）。
//!
//! - 物品、配方在 [`GameData`] 里：`GameData::vanilla()` 从 data/Vanilla.json 建，`add_game_data` 补别的网页带来的（同 JS 的 addGameData）。
//!   JS 模块级的表变成这个值的字段，模块级函数变成它的方法；没有全局可变状态。
//! - 不看物品表的常数、几何、纬度、供电间距是自由函数，名字照 JS 改成蛇形（stationSpan → `station_span`）。
//! - 规则按 JS 的文件分在 [`rules`] 下。
//! - JS 的 number 一律 f64；物品、配方编号用 [`ItemId`] / [`ItemKey`] / [`RecipeId`]，槽位、等级这类编号用 u32。
//!   JS 里 undefined 和有值不一样的地方用 Option。

mod jsm;

pub mod boxes;
pub mod consts;
pub mod factory;
pub mod fluids;
pub mod gamedata;
pub mod ids;
pub mod lat;
pub mod rules;
pub mod spacing;

pub use boxes::*;
pub use consts::*;
pub use factory::*;
pub use fluids::*;
pub use gamedata::*;
pub use ids::*;
pub use lat::*;
pub use spacing::*;

use std::fmt;

/// 和 JS 抛的 Error 同一句话（Display 一字不差）
#[derive(Clone, Debug, PartialEq)]
pub enum DataError {
    /// 未知物品 ID …
    UnknownItemId(ItemId),
    /// 未知物品「…」（原样写调用方给的名字）
    UnknownItemName(String),
    /// 未知配方 ID …
    UnknownRecipeId(RecipeId),
    /// 未知配方「…」
    UnknownRecipeName(String),
    /// 未知工厂 ID …
    UnknownFactory(ItemId),
    /// 不认识的纬度区 …（latZone）
    UnknownLatZone(String),
    /// 「建设纬度」只有 equator high，没有 …（freeZone）
    NotFreeZone(String),
    /// 数据 JSON 读不了（JS 那边没有对应的）
    BadData(String),
}

impl fmt::Display for DataError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DataError::UnknownItemId(id) => write!(f, "未知物品 ID {id}"),
            DataError::UnknownItemName(s) => write!(f, "未知物品「{s}」"),
            DataError::UnknownRecipeId(id) => write!(f, "未知配方 ID {id}"),
            DataError::UnknownRecipeName(s) => write!(f, "未知配方「{s}」"),
            DataError::UnknownFactory(id) => write!(f, "未知工厂 ID {id}"),
            DataError::UnknownLatZone(k) => {
                let keys: Vec<&str> = LAT_ZONE_KEYS.iter().map(|k| k.as_str()).collect();
                write!(f, "不认识的纬度区 {k}（有：{}）", keys.join(" "))
            }
            DataError::NotFreeZone(k) => {
                let keys: Vec<&str> = FREE_ZONES.iter().map(|(k, _)| k.as_str()).collect();
                write!(f, "「建设纬度」只有 {}，没有 {k}", keys.join(" "))
            }
            DataError::BadData(s) => write!(f, "{s}"),
        }
    }
}

impl std::error::Error for DataError {}

/// normName：游戏数据里的名称带不间断空格（U+00A0），换成普通空格再去掉两头空白（JS 的 trim：比 Rust 的多去 U+FEFF、不去 U+0085）
pub fn norm_name(s: &str) -> String {
    jsm::trim(&s.replace('\u{a0}', " ")).to_string()
}
