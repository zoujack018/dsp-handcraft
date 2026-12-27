//! golden::Value ↔ model 的换算。
//! - 结构体（记录）写成 `Value::Rec`：比的时候不看键的先后（JS 按代码路径陆续加键，先后会变）；读的时候多出不认识的键就报错。
//! - `Dict`（JS 普通对象当字典用）写成 `Value::Obj`，键的先后算数；`IndexMap` 写成 JS 的 Map。
//! - 键的三种「没有」分开：没有这个键（`opt`）、值是 null（`nul`）、值是 undefined（`und`）。
use crate::ids::GroupIdx;
use golden::fast::IndexMap;
use golden::write::{num_text, write_key, write_str, write_value};
use golden::Value;
use std::fmt;
use std::hash::Hash;
use std::sync::Arc;

/// 换算出错：在哪（`$.legs[3].py` 这种路径）、为什么
#[derive(Clone, Debug)]
pub struct Error {
    pub path: String,
    pub msg: String,
}

impl Error {
    pub fn new(msg: impl Into<String>) -> Self {
        Error {
            path: String::new(),
            msg: msg.into(),
        }
    }
    /// 往路径前面补一段（从里往外退的时候补）
    pub fn at(mut self, seg: &str) -> Self {
        self.path.insert_str(0, seg);
        self
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "${}：{}", self.path, self.msg)
    }
}

impl std::error::Error for Error {}

pub type Res<T> = Result<T, Error>;

/// 组号 ↔ 组下标（Graph 实现它；读 graph 自己时用一张临时表）
pub trait GroupTable {
    fn index_of(&self, id: &str) -> Option<GroupIdx>;
    /// 组号；排紧那套几何的下标（组下标 + 组数）给的也是那个组的号
    fn id_of(&self, g: GroupIdx) -> Option<&str>;
    /// 一共几组：不小于它的下标是「组下标 + 组数」，指那个组排紧的几何（Group.tight）
    fn n_groups(&self) -> usize;
}

/// 一串组号当表用（读 graph 时 byId 还没建好）
impl GroupTable for Vec<String> {
    fn index_of(&self, id: &str) -> Option<GroupIdx> {
        self.iter()
            .position(|x| x == id)
            .map(|i| GroupIdx(i as u32))
    }
    fn id_of(&self, g: GroupIdx) -> Option<&str> {
        self.get(g.0 as usize).map(String::as_str)
    }
    fn n_groups(&self) -> usize {
        self.len()
    }
}

/// 换算的上下文：布局里引用组的地方（pos 的 g）要按 graph 换成下标、写回时换回组号
#[derive(Clone, Copy, Default)]
pub struct Cx<'a> {
    pub groups: Option<&'a dyn GroupTable>,
}

impl<'a> Cx<'a> {
    pub fn with_groups(groups: &'a dyn GroupTable) -> Self {
        Cx {
            groups: Some(groups),
        }
    }
}

/// 从 golden::Value 读
pub trait FromV: Sized {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self>;
}

/// 写成 golden::Value，或者直接写成字
pub trait ToV {
    fn to_v(&self, cx: &Cx) -> Value;
    /// 写成标准 JSON 接在 out 后面，和 `golden::to_text(&self.to_v(cx))` 一字不差。
    /// 数、字符串、数组、记录这些直接写，省掉中间那棵 Value；没单写的照 to_v 来
    fn push_text(&self, cx: &Cx, out: &mut String) {
        write_value(out, &self.to_v(cx));
    }
}

/// 不要上下文时的简写
pub fn from_value<T: FromV>(v: &Value) -> Res<T> {
    T::from_v(v, &Cx::default())
}
pub fn to_value<T: ToV>(x: &T) -> Value {
    x.to_v(&Cx::default())
}

fn want(what: &str, v: &Value) -> Error {
    let t = golden::to_text(v);
    let t = if t.chars().count() > 60 {
        format!("{}…", t.chars().take(60).collect::<String>())
    } else {
        t
    };
    Error::new(format!("要{what}，实际是{} {t}", v.kind()))
}

impl FromV for f64 {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        v.as_num().ok_or_else(|| want("数", v))
    }
}
impl ToV for f64 {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Num(*self)
    }
    fn push_text(&self, _: &Cx, out: &mut String) {
        num_text(out, *self);
    }
}

/// 下标一类的整数：JS 里是数，这里要求是 [lo, hi] 里的整数、不是 -0（-0 存成整数就写不回去了）
fn int(v: &Value, lo: f64, hi: f64) -> Res<f64> {
    match v {
        Value::Num(x)
            if x.fract() == 0.0 && *x >= lo && *x <= hi && !(*x == 0.0 && x.is_sign_negative()) =>
        {
            Ok(*x)
        }
        _ => Err(want(&format!("{lo}~{hi} 的整数"), v)),
    }
}
impl FromV for u32 {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        Ok(int(v, 0.0, u32::MAX as f64)? as u32)
    }
}
impl ToV for u32 {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Num(*self as f64)
    }
    fn push_text(&self, _: &Cx, out: &mut String) {
        num_text(out, *self as f64);
    }
}
impl FromV for i32 {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        Ok(int(v, i32::MIN as f64, i32::MAX as f64)? as i32)
    }
}
impl ToV for i32 {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Num(*self as f64)
    }
    fn push_text(&self, _: &Cx, out: &mut String) {
        num_text(out, *self as f64);
    }
}

impl FromV for bool {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        v.as_bool().ok_or_else(|| want("布尔", v))
    }
}
impl ToV for bool {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Bool(*self)
    }
}

impl FromV for String {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        v.as_str()
            .map(str::to_string)
            .ok_or_else(|| want("字符串", v))
    }
}
impl ToV for String {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Str(self.clone())
    }
    fn push_text(&self, _: &Cx, out: &mut String) {
        write_str(out, self);
    }
}

/// 没细分的值原样留着
impl FromV for Value {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        Ok(v.clone())
    }
}
impl ToV for Value {
    fn to_v(&self, _: &Cx) -> Value {
        self.clone()
    }
    fn push_text(&self, _: &Cx, out: &mut String) {
        write_value(out, self);
    }
}

/// 一串东西写成 JSON 数组
fn push_list<'x, T: ToV + 'x>(xs: impl IntoIterator<Item = &'x T>, cx: &Cx, out: &mut String) {
    out.push('[');
    for (i, x) in xs.into_iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        x.push_text(cx, out);
    }
    out.push(']');
}

impl<T: FromV> FromV for Vec<T> {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let a = v.as_arr().ok_or_else(|| want("数组", v))?;
        a.iter()
            .enumerate()
            .map(|(i, x)| T::from_v(x, cx).map_err(|e| e.at(&format!("[{i}]"))))
            .collect()
    }
}
impl<T: ToV> ToV for Vec<T> {
    fn to_v(&self, cx: &Cx) -> Value {
        Value::Arr(self.iter().map(|x| x.to_v(cx)).collect())
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        push_list(self, cx, out);
    }
}

/// 装箱的（组里套着的另一套几何）
impl<T: FromV> FromV for Box<T> {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        T::from_v(v, cx).map(Box::new)
    }
}
impl<T: ToV> ToV for Box<T> {
    fn to_v(&self, cx: &Cx) -> Value {
        (**self).to_v(cx)
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        (**self).push_text(cx, out);
    }
}

/// 定长数组（格子 [x, y, z]、[dx, dy] 这种）
impl<T: FromV, const N: usize> FromV for [T; N] {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let list = Vec::<T>::from_v(v, cx)?;
        let n = list.len();
        list.try_into()
            .map_err(|_| Error::new(format!("要 {N} 个元素，实际 {n} 个")))
    }
}
impl<T: ToV, const N: usize> ToV for [T; N] {
    fn to_v(&self, cx: &Cx) -> Value {
        Value::Arr(self.iter().map(|x| x.to_v(cx)).collect())
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        push_list(self, cx, out);
    }
}

/// 能当 JS Map 键的类型
pub trait MapKey: FromV + ToV + Eq + Hash + Clone {}
impl MapKey for String {}
impl MapKey for u32 {}

/// JS 的 Map：照插入的先后
impl<K: MapKey, V: FromV> FromV for IndexMap<K, V> {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let Value::Map(es) = v else {
            return Err(want("Map", v));
        };
        let mut out = IndexMap::with_capacity_and_hasher(es.len(), Default::default());
        for (i, (k, x)) in es.iter().enumerate() {
            let key = K::from_v(k, cx).map_err(|e| e.at(&format!("<key {i}>")))?;
            let val =
                V::from_v(x, cx).map_err(|e| e.at(&format!("{{{}}}", golden::path::map_key(k))))?;
            if out.insert(key, val).is_some() {
                return Err(Error::new(format!("Map 的第 {i} 条键重复")));
            }
        }
        Ok(out)
    }
}
impl<K: MapKey, V: ToV> ToV for IndexMap<K, V> {
    fn to_v(&self, cx: &Cx) -> Value {
        Value::Map(self.iter().map(|(k, x)| (k.to_v(cx), x.to_v(cx))).collect())
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        out.push_str(r#"{"$map":["#);
        for (i, (k, x)) in self.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push('[');
            k.push_text(cx, out);
            out.push(',');
            x.push_text(cx, out);
            out.push(']');
        }
        out.push_str("]}");
    }
}

/// JS 普通对象当字典用（键是字符串）。键的先后照 JS：像数组下标的键（"0"、"12"）按数从小到大排在最前，其余按插入的先后；
/// 已有的键改值不挪位置（同 JS 赋值）。pads、blocks、slots、slotPos、sorterLengths 这些用它。
/// `==` 连键的先后也比（IndexMap 自己的 `==` 不比先后，结构体里的 IndexMap 字段也是；对拍用 golden::diff）。
/// 复制出来的几份共用一份数据，要改的那份改之前才抄（搜索里一步多半不改 pads、blocks）
#[derive(Clone, Debug)]
pub struct Dict<V>(Arc<IndexMap<String, V>>);

impl<V: PartialEq> PartialEq for Dict<V> {
    fn eq(&self, o: &Self) -> bool {
        self.0.len() == o.0.len() && self.0.iter().zip(o.0.iter()).all(|(a, b)| a == b)
    }
}

impl<V> Default for Dict<V> {
    fn default() -> Self {
        Dict(Arc::default())
    }
}

/// JS 的数组下标键：不带前导零的十进制整数，0 ~ 2^32 − 2
pub fn array_index(k: &str) -> Option<u32> {
    if k.is_empty()
        || k.len() > 10
        || !k.bytes().all(|b| b.is_ascii_digit())
        || (k.len() > 1 && k.starts_with('0'))
    {
        return None;
    }
    k.parse::<u64>()
        .ok()
        .filter(|&n| n <= 4_294_967_294)
        .map(|n| n as u32)
}

impl<V> Dict<V> {
    pub fn new() -> Self {
        Dict::default()
    }
    pub fn len(&self) -> usize {
        self.0.len()
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
    pub fn get(&self, k: &str) -> Option<&V> {
        self.0.get(k)
    }
    pub fn contains_key(&self, k: &str) -> bool {
        self.0.contains_key(k)
    }
    pub fn iter(&self) -> indexmap::map::Iter<'_, String, V> {
        self.0.iter()
    }
    pub fn keys(&self) -> indexmap::map::Keys<'_, String, V> {
        self.0.keys()
    }
    pub fn values(&self) -> indexmap::map::Values<'_, String, V> {
        self.0.values()
    }
    pub fn as_map(&self) -> &IndexMap<String, V> {
        &self.0
    }
    /// 两份共用着同一份数据（一定一样；不共用的也可能一样）
    pub fn shares(&self, o: &Self) -> bool {
        Arc::ptr_eq(&self.0, &o.0)
    }
}

impl<V: Clone> Dict<V> {
    pub fn get_mut(&mut self, k: &str) -> Option<&mut V> {
        Arc::make_mut(&mut self.0).get_mut(k)
    }
    /// 同 JS 的 `o[k] = v`：已有的键原地换值；新的下标键插到该在的位置，别的键接在最后
    pub fn insert(&mut self, k: impl Into<String>, v: V) -> Option<V> {
        let k = k.into();
        let m = Arc::make_mut(&mut self.0);
        if let Some(old) = m.get_mut(&k) {
            return Some(std::mem::replace(old, v));
        }
        match array_index(&k) {
            Some(n) => {
                let at = m
                    .keys()
                    .position(|x| array_index(x).is_none_or(|m| m > n))
                    .unwrap_or(m.len());
                m.shift_insert(at, k, v);
            }
            None => {
                m.insert(k, v);
            }
        }
        None
    }
    /// 同 JS 的 `delete o[k]`（后面的键往前挪，先后不变）
    pub fn remove(&mut self, k: &str) -> Option<V> {
        if !self.contains_key(k) {
            return None;
        }
        Arc::make_mut(&mut self.0).shift_remove(k)
    }
}

impl<V: Clone> FromIterator<(String, V)> for Dict<V> {
    fn from_iter<I: IntoIterator<Item = (String, V)>>(it: I) -> Self {
        let mut d = Dict::new();
        for (k, v) in it {
            d.insert(k, v);
        }
        d
    }
}

impl<V: FromV> FromV for Dict<V> {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let m = match v {
            Value::Obj(m) | Value::Rec(m) => m,
            _ => return Err(want("对象", v)),
        };
        let mut out = IndexMap::with_capacity_and_hasher(m.len(), Default::default());
        let mut last: Option<u32> = None;
        let mut named = false;
        for (k, x) in m {
            // 读进来的先后要合 JS 的规矩（下标键在前、从小到大），不合说明数据不是 JS 普通对象来的
            match array_index(k) {
                Some(n) if named || last.is_some_and(|l| l >= n) => {
                    return Err(Error::new(format!("对象键的先后不像 JS：{k}")))
                }
                Some(n) => last = Some(n),
                None => named = true,
            }
            out.insert(
                k.clone(),
                V::from_v(x, cx).map_err(|e| e.at(&format!(".{k}")))?,
            );
        }
        Ok(Dict(Arc::new(out)))
    }
}
impl<V: ToV> ToV for Dict<V> {
    fn to_v(&self, cx: &Cx) -> Value {
        Value::Obj(
            self.0
                .iter()
                .map(|(k, x)| (k.clone(), x.to_v(cx)))
                .collect(),
        )
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        Wr::text(cx, out, |w| self.iter().for_each(|(k, x)| w.req(k, x)));
    }
}

/// 读记录（JS 对象）：按键取，最后 `end` 查有没有不认识的键
pub struct Rd<'v, 'c> {
    m: &'v IndexMap<String, Value>,
    used: Vec<bool>,
    cx: &'c Cx<'c>,
    what: &'static str,
}

impl<'v, 'c> Rd<'v, 'c> {
    pub fn new(v: &'v Value, cx: &'c Cx<'c>, what: &'static str) -> Res<Self> {
        match v {
            Value::Obj(m) | Value::Rec(m) => Ok(Rd {
                m,
                used: vec![false; m.len()],
                cx,
                what,
            }),
            _ => Err(want(&format!("对象（{what}）"), v)),
        }
    }
    pub fn cx(&self) -> &'c Cx<'c> {
        self.cx
    }
    fn take(&mut self, k: &str) -> Option<&'v Value> {
        let (i, _, v) = self.m.get_full(k)?;
        self.used[i] = true;
        Some(v)
    }
    fn read<T: FromV>(&self, k: &str, v: &Value) -> Res<T> {
        T::from_v(v, self.cx).map_err(|e| e.at(&format!(".{k}")))
    }
    /// 必有，不能是 undefined
    pub fn req<T: FromV>(&mut self, k: &str) -> Res<T> {
        match self.take(k) {
            None => Err(Error::new(format!("{} 缺键 {k}", self.what))),
            Some(Value::Undef) => Err(Error::new(format!("{} 的 {k} 是 undefined", self.what))),
            Some(v) => self.read(k, v),
        }
    }
    /// 同 req，只是换一个上下文读（graph 读自己的 byId 时用）
    pub fn req_in<T: FromV>(&mut self, k: &str, cx: &Cx) -> Res<T> {
        match self.take(k) {
            None => Err(Error::new(format!("{} 缺键 {k}", self.what))),
            Some(Value::Undef) => Err(Error::new(format!("{} 的 {k} 是 undefined", self.what))),
            Some(v) => T::from_v(v, cx).map_err(|e| e.at(&format!(".{k}"))),
        }
    }
    /// 可以没有这个键（没有 → None）
    pub fn opt<T: FromV>(&mut self, k: &str) -> Res<Option<T>> {
        match self.take(k) {
            None => Ok(None),
            Some(Value::Undef) => Err(Error::new(format!(
                "{} 的 {k} 是 undefined（这里只认没有这个键）",
                self.what
            ))),
            Some(v) => self.read(k, v).map(Some),
        }
    }
    /// 必有，可以是 null（null → None）
    pub fn nul<T: FromV>(&mut self, k: &str) -> Res<Option<T>> {
        match self.take(k) {
            None => Err(Error::new(format!("{} 缺键 {k}", self.what))),
            Some(Value::Null) => Ok(None),
            Some(Value::Undef) => Err(Error::new(format!("{} 的 {k} 是 undefined", self.what))),
            Some(v) => self.read(k, v).map(Some),
        }
    }
    /// 可以没有、可以是 null（没有 → None，null → Some(None)）
    pub fn opt_nul<T: FromV>(&mut self, k: &str) -> Res<Option<Option<T>>> {
        match self.take(k) {
            None => Ok(None),
            Some(Value::Null) => Ok(Some(None)),
            Some(Value::Undef) => Err(Error::new(format!("{} 的 {k} 是 undefined", self.what))),
            Some(v) => self.read(k, v).map(|x| Some(Some(x))),
        }
    }
    /// 必有，可以是 undefined（undefined → None）：键在、值是 undefined，和没有这个键不一样
    pub fn und<T: FromV>(&mut self, k: &str) -> Res<Option<T>> {
        match self.take(k) {
            None => Err(Error::new(format!(
                "{} 缺键 {k}（应该有、值可以是 undefined）",
                self.what
            ))),
            Some(Value::Undef) => Ok(None),
            Some(v) => self.read(k, v).map(Some),
        }
    }
    /// 还没读的键（照原来的先后），给存别的键的记录用
    pub fn rest(&mut self) -> IndexMap<String, Value> {
        let mut out = IndexMap::default();
        for (i, (k, v)) in self.m.iter().enumerate() {
            if !self.used[i] {
                self.used[i] = true;
                out.insert(k.clone(), v.clone());
            }
        }
        out
    }
    /// 有不认识的键就报错（JS 多出来的字段不能悄悄丢掉）
    pub fn end(self) -> Res<()> {
        let left: Vec<&str> = self
            .m
            .keys()
            .zip(&self.used)
            .filter(|(_, u)| !**u)
            .map(|(k, _)| k.as_str())
            .collect();
        if left.is_empty() {
            Ok(())
        } else {
            Err(Error::new(format!(
                "{} 有不认识的键：{}",
                self.what,
                left.join("、")
            )))
        }
    }
}

/// 写记录：按调用的先后加键。[`Wr::new`] 拼成 `Value::Rec`（最后 `done`），[`Wr::text`] 直接写成标准 JSON
pub struct Wr<'c, 'o> {
    to: To<'o>,
    cx: &'c Cx<'c>,
}

enum To<'o> {
    Tree(IndexMap<String, Value>),
    /// 接在哪串字后面、写过键没有。同一个键写两遍这里不管（拼树时后一遍盖掉前一遍）
    Text(&'o mut String, bool),
}

impl<'c, 'o> Wr<'c, 'o> {
    pub fn new(cx: &'c Cx<'c>) -> Self {
        Wr {
            to: To::Tree(IndexMap::default()),
            cx,
        }
    }
    /// 花括号里的键由 f 一个个写
    pub fn text(cx: &'c Cx<'c>, out: &'o mut String, f: impl FnOnce(&mut Self)) {
        out.push('{');
        let mut w = Wr {
            to: To::Text(out, false),
            cx,
        };
        f(&mut w);
        if let To::Text(out, _) = w.to {
            out.push('}');
        }
    }
    pub fn req<T: ToV>(&mut self, k: &str, v: &T) {
        match &mut self.to {
            To::Tree(m) => {
                m.insert(k.to_string(), v.to_v(self.cx));
            }
            To::Text(out, some) => {
                if std::mem::replace(some, true) {
                    out.push(',');
                }
                write_key(out, k);
                out.push(':');
                v.push_text(self.cx, out);
            }
        }
    }
    pub fn opt<T: ToV>(&mut self, k: &str, v: &Option<T>) {
        if let Some(x) = v {
            self.req(k, x);
        }
    }
    pub fn nul<T: ToV>(&mut self, k: &str, v: &Option<T>) {
        match v {
            Some(x) => self.req(k, x),
            None => self.req(k, &Value::Null),
        }
    }
    pub fn opt_nul<T: ToV>(&mut self, k: &str, v: &Option<Option<T>>) {
        if let Some(x) = v {
            self.nul(k, x);
        }
    }
    pub fn und<T: ToV>(&mut self, k: &str, v: &Option<T>) {
        match v {
            Some(x) => self.req(k, x),
            None => self.req(k, &Value::Undef),
        }
    }
    pub fn raw(&mut self, k: &str, v: Value) {
        self.req(k, &v);
    }
    /// 把 rest 收的键原样接上
    pub fn rest(&mut self, rest: &IndexMap<String, Value>) {
        for (k, v) in rest {
            self.req(k, v);
        }
    }
    pub fn done(self) -> Value {
        match self.to {
            To::Tree(m) => Value::Rec(m),
            To::Text(..) => unreachable!("直接写成字的由 text 收尾"),
        }
    }
}

/// 有 `put(&self, w: &mut Wr)`（一个个写键）的类型：两种写法都照它来
#[macro_export]
macro_rules! to_v_by_put {
    ($name:ident) => {
        impl $crate::conv::ToV for $name {
            fn to_v(&self, cx: &$crate::conv::Cx) -> $crate::golden::Value {
                let mut w = $crate::conv::Wr::new(cx);
                self.put(&mut w);
                w.done()
            }
            fn push_text(&self, cx: &$crate::conv::Cx, out: &mut String) {
                $crate::conv::Wr::text(cx, out, |w| self.put(w));
            }
        }
    };
}

/// 定义一种记录（JS 对象）：结构体 + 读写。每个字段写成 `名字: 类型 = 方式 "JS 的键"`，方式是 Rd / Wr 的
/// req（必有）、opt（可以没有，Option）、nul（可以是 null，Option）、opt_nul（两样都行，Option<Option>）、und（可以是 undefined，Option）。
/// 字段的先后就是写出来的键的先后（照 JS 最常见的先后写）
#[macro_export]
macro_rules! record {
    (
        $(#[$meta:meta])*
        pub struct $name:ident {
            $(
                $(#[$fmeta:meta])*
                $field:ident : $ty:ty = $mode:ident $key:literal
            ),* $(,)?
        }
    ) => {
        $(#[$meta])*
        #[derive(Clone, Debug, PartialEq)]
        pub struct $name {
            $( $(#[$fmeta])* pub $field: $ty, )*
        }
        impl $crate::conv::FromV for $name {
            fn from_v(v: &$crate::golden::Value, cx: &$crate::conv::Cx) -> $crate::conv::Res<Self> {
                let mut r = $crate::conv::Rd::new(v, cx, stringify!($name))?;
                let out = $name { $( $field: r.$mode($key)?, )* };
                r.end()?;
                Ok(out)
            }
        }
        impl $name {
            fn put(&self, w: &mut $crate::conv::Wr) {
                $( w.$mode($key, &self.$field); )*
            }
        }
        $crate::to_v_by_put!($name);
    };
}

/// 定义一种取值固定的字符串（JS 里的 'in' | 'out' 这种）：枚举 + 读写 + as_str
#[macro_export]
macro_rules! str_enum {
    (
        $(#[$meta:meta])*
        pub enum $name:ident {
            $( $(#[$vmeta:meta])* $var:ident = $s:literal ),* $(,)?
        }
    ) => {
        $(#[$meta])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
        pub enum $name {
            $( $(#[$vmeta])* $var, )*
        }
        impl $name {
            /// JS 里的字符串
            pub fn as_str(self) -> &'static str {
                match self { $( $name::$var => $s, )* }
            }
            pub fn parse(s: &str) -> Option<Self> {
                match s { $( $s => Some($name::$var), )* _ => None }
            }
        }
        impl $crate::conv::FromV for $name {
            fn from_v(v: &$crate::golden::Value, _: &$crate::conv::Cx) -> $crate::conv::Res<Self> {
                v.as_str().and_then($name::parse).ok_or_else(|| {
                    $crate::conv::Error::new(format!(concat!(stringify!($name), " 只能是 {}，实际是 {}"), [$($s),*].join(" | "), $crate::golden::to_text(v)))
                })
            }
        }
        impl $crate::conv::ToV for $name {
            fn to_v(&self, _: &$crate::conv::Cx) -> $crate::golden::Value {
                $crate::golden::Value::Str(self.as_str().to_string())
            }
            fn push_text(&self, _: &$crate::conv::Cx, out: &mut String) {
                $crate::golden::write::write_str(out, self.as_str());
            }
        }
    };
}
