//! 编号：两套物品号分开（docs/rust-port.md「移植时最容易错的」第 9 条），组引用存下标
use crate::conv::{Cx, Error, FromV, MapKey, Res, ToV};
use golden::write::write_str;
use golden::Value;

/// 副产物在生产图里的号 = 真号 + BYPRODUCT（gamedata.js）
pub const BYPRODUCT: u32 = 100_000;
/// 同一种副产物第 k 组（k ≥ 1）的号再加 k × STORE_COPY（gamedata.js、plan/graph.js 的 byKey）
pub const STORE_COPY: u32 = 1_000_000;

/// graph.items 的键（带子上的物品）：真物品号，或副产物加了偏移的号。Group.outputs、segments、legs、ports 的 itemId 都是它
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct ItemKey(pub u32);

impl ItemKey {
    /// gamedata.js 的 realItem：换回真物品号
    pub fn real(self) -> RealItem {
        RealItem(self.0 % BYPRODUCT)
    }
    /// gamedata.js 的 baseItem：去掉 STORE_COPY 那层（画图、喷不喷按它）
    pub fn base(self) -> u32 {
        if self.0 >= STORE_COPY {
            self.0 % STORE_COPY
        } else {
            self.0
        }
    }
}

/// 真物品号（gamedata 的物品表）：calc 里的、Group.inputs、routeOptions 的 sprayItems / westItems
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct RealItem(pub u32);

/// 组在 graph.groups 里的下标。JS 里布局的 pos[].g 直接引用组对象，这里存下标；标准 JSON 里写成 {"$group": 组号}。
/// 跨线图的一块里排紧的行，JS 的 pos[].g 是组的另一套几何（g.tight）：下标加上组数，标准 JSON 里写成 {"$tight": 组号}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct GroupIdx(pub u32);

impl FromV for ItemKey {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        u32::from_v(v, cx).map(ItemKey)
    }
}
impl ToV for ItemKey {
    fn to_v(&self, cx: &Cx) -> Value {
        self.0.to_v(cx)
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        self.0.push_text(cx, out);
    }
}
impl MapKey for ItemKey {}

impl FromV for RealItem {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        u32::from_v(v, cx).map(RealItem)
    }
}
impl ToV for RealItem {
    fn to_v(&self, cx: &Cx) -> Value {
        self.0.to_v(cx)
    }
}

impl FromV for GroupIdx {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let (id, tight) = match v {
            Value::Group(id) => (id, false),
            Value::Tight(id) => (id, true),
            _ => {
                return Err(Error::new(format!(
                    "要组引用 {{\"$group\": …}}，实际是{}",
                    v.kind()
                )))
            }
        };
        let table = cx
            .groups
            .ok_or_else(|| Error::new("读组引用要 graph（Cx::with_groups）"))?;
        table
            .index_of(id)
            .map(|g| GroupIdx(g.0 + if tight { table.n_groups() as u32 } else { 0 }))
            .ok_or_else(|| Error::new(format!("graph 里没有组 {id}")))
    }
}
impl GroupIdx {
    /// 组号、是不是排紧的那套几何
    fn id_in<'g>(self, cx: &Cx<'g>) -> (&'g str, bool) {
        let table = cx.groups.expect("写组引用要 graph（Cx::with_groups）");
        let id = table
            .id_of(self)
            .unwrap_or_else(|| panic!("graph 里没有第 {} 组", self.0));
        (id, self.0 as usize >= table.n_groups())
    }
}
impl ToV for GroupIdx {
    fn to_v(&self, cx: &Cx) -> Value {
        match self.id_in(cx) {
            (id, false) => Value::Group(id.to_string()),
            (id, true) => Value::Tight(id.to_string()),
        }
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        let (id, tight) = self.id_in(cx);
        out.push_str(if tight { r#"{"$tight":"# } else { r#"{"$group":"# });
        write_str(out, id);
        out.push('}');
    }
}
