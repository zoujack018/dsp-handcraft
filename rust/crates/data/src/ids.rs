//! 编号的类型：游戏物品编号 ItemId、生产图里的物品键 ItemKey（副产物带偏移）、配方编号 RecipeId。
//! JS 里三种都是 number，混在一起用（gamedata.js 的 BYPRODUCT、STORE_COPY）；这里分开，换算只走下面这几个函数。

use std::fmt;

use serde::{Deserialize, Serialize};

/// 游戏里的物品编号（建筑也是物品，比如制造台 2303）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct ItemId(pub u32);

/// 生产图里的物品键（plan/graph.js 的 graph.items 的键）：真物品编号，或者副产物「BYPRODUCT + 真实编号 + STORE_COPY × k」
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct ItemKey(pub u32);

/// 配方编号
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct RecipeId(pub u32);

/// 副产物（比如石墨烯高效配方多出来的氢）在生产图里的编号是「真实编号 + BYPRODUCT」，单独走一条带（gamedata.js）
pub const BYPRODUCT: u32 = 100000;
/// 同一种副产物有几组工厂在出时，第 k 组（k ≥ 1）再加 STORE_COPY × k，各走各的带（plan/graph.js 的 byKey）
pub const STORE_COPY: u32 = 1000000;

impl ItemKey {
    /// 副产物的键：STORE_COPY × copy + BYPRODUCT + 真实编号（graph.js 的 byKeys，copy 从 0 数）
    pub fn byproduct(id: ItemId, copy: u32) -> ItemKey {
        ItemKey(STORE_COPY * copy + BYPRODUCT + id.0)
    }
    /// realItem：换回真实编号（出蓝图、物流站存储用）
    pub fn real(self) -> ItemId {
        ItemId(self.0 % BYPRODUCT)
    }
    /// baseItem：去掉 STORE_COPY 那层，副产物还是副产物（页面画图、喷不喷按它）
    pub fn base(self) -> ItemKey {
        if self.0 >= STORE_COPY {
            ItemKey(self.0 % STORE_COPY)
        } else {
            self
        }
    }
    /// 是不是副产物的键（≥ BYPRODUCT）
    pub fn is_byproduct(self) -> bool {
        self.0 >= BYPRODUCT
    }
}

impl From<ItemId> for ItemKey {
    fn from(id: ItemId) -> ItemKey {
        ItemKey(id.0)
    }
}

/// realItem（gamedata.js）
pub fn real_item(key: ItemKey) -> ItemId {
    key.real()
}

/// baseItem（gamedata.js）
pub fn base_item(key: ItemKey) -> ItemKey {
    key.base()
}

impl fmt::Display for ItemId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl fmt::Display for ItemKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl fmt::Display for RecipeId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}
