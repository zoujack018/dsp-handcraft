//! JS 的值（标准 JSON 读进来的样子）。格式见 FORMAT.md
use crate::fast::IndexMap;

/// 类型数组的种类（JS 的构造函数名）
pub const TYPED_KINDS: [&str; 9] = [
    "Int8Array",
    "Uint8Array",
    "Uint8ClampedArray",
    "Int16Array",
    "Uint16Array",
    "Int32Array",
    "Uint32Array",
    "Float32Array",
    "Float64Array",
];

/// 一个 JS 值。数一律 f64（-0、NaN、±Infinity 也在里面）。
/// 对象分两种：`Obj` 是从 JSON 读进来的普通对象（键的先后算数，比的时候也比先后）；
/// `Rec` 是 model 里结构体写出来的「记录」：键的先后不算数（JS 按代码路径陆续加键，同一种记录键的先后会变，比如 legs）。
/// JSON 写出来两种一样，读进来都是 `Obj`。
#[derive(Clone, Debug)]
pub enum Value {
    Undef,
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Value>),
    Obj(IndexMap<String, Value>),
    Rec(IndexMap<String, Value>),
    /// JS 的 Map：按插入的先后，键保留原来的类型
    Map(Vec<(Value, Value)>),
    /// JS 的 Set：按插入的先后
    Set(Vec<Value>),
    /// 类型数组：种类（TYPED_KINDS 之一）和元素
    Typed(String, Vec<f64>),
    /// graph 的组对象（只写组号）
    Group(String),
    /// 组排紧那套几何的对象（跨线图的一块，graph.js 的 g.tight）：只写组号
    Tight(String),
    /// 函数（只有名字）
    Fn(String),
    /// 已经写好的一段标准 JSON，写出去时原样抄（搜索的结果很大，直接写成字，不先拼一棵树）。读进来的没有这一种
    Json(String),
}

/// `==` 是最严的相等：同一种（Obj 和 Rec 也算两种）、数逐位（NaN 等于 NaN）、键的先后也比。
/// 拿 model 写出来的和标准答案比要用 `golden::diff`（记录不比键的先后）
impl PartialEq for Value {
    fn eq(&self, o: &Value) -> bool {
        let num = |a: f64, b: f64| (a.is_nan() && b.is_nan()) || a.to_bits() == b.to_bits();
        match (self, o) {
            (Value::Undef, Value::Undef) | (Value::Null, Value::Null) => true,
            (Value::Bool(a), Value::Bool(b)) => a == b,
            (Value::Num(a), Value::Num(b)) => num(*a, *b),
            (Value::Str(a), Value::Str(b))
            | (Value::Group(a), Value::Group(b))
            | (Value::Tight(a), Value::Tight(b))
            | (Value::Fn(a), Value::Fn(b))
            | (Value::Json(a), Value::Json(b)) => a == b,
            (Value::Arr(a), Value::Arr(b)) | (Value::Set(a), Value::Set(b)) => a == b,
            (Value::Obj(a), Value::Obj(b)) | (Value::Rec(a), Value::Rec(b)) => {
                a.len() == b.len()
                    && a.iter()
                        .zip(b)
                        .all(|((ka, va), (kb, vb))| ka == kb && va == vb)
            }
            (Value::Map(a), Value::Map(b)) => a == b,
            (Value::Typed(ka, a), Value::Typed(kb, b)) => {
                ka == kb && a.len() == b.len() && a.iter().zip(b).all(|(x, y)| num(*x, *y))
            }
            _ => false,
        }
    }
}

impl Value {
    /// 类型名（报差时用）
    pub fn kind(&self) -> &'static str {
        match self {
            Value::Undef => "undefined",
            Value::Null => "null",
            Value::Bool(_) => "布尔",
            Value::Num(_) => "数",
            Value::Str(_) => "字符串",
            Value::Arr(_) => "数组",
            Value::Obj(_) => "对象",
            Value::Rec(_) => "记录",
            Value::Map(_) => "Map",
            Value::Set(_) => "Set",
            Value::Typed(..) => "类型数组",
            Value::Group(_) => "组引用",
            Value::Tight(_) => "排紧的组引用",
            Value::Fn(_) => "函数",
            Value::Json(_) => "写好的 JSON",
        }
    }
    /// 对象或记录的键值表
    pub fn as_obj(&self) -> Option<&IndexMap<String, Value>> {
        match self {
            Value::Obj(m) | Value::Rec(m) => Some(m),
            _ => None,
        }
    }
    pub fn as_arr(&self) -> Option<&[Value]> {
        match self {
            Value::Arr(a) => Some(a),
            _ => None,
        }
    }
    pub fn as_num(&self) -> Option<f64> {
        match self {
            Value::Num(x) => Some(*x),
            _ => None,
        }
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }
    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Value::Bool(b) => Some(*b),
            _ => None,
        }
    }
    /// 对象（或记录）里取一个键；不是对象或没有这个键时 None
    pub fn get(&self, key: &str) -> Option<&Value> {
        self.as_obj()?.get(key)
    }
    /// 按路径取（`.a[3].b`、`{"g3"}` 这种写法，同 diff 的路径；不支持通配）
    pub fn at(&self, path: &str) -> Option<&Value> {
        let segs = crate::path::parse(path).ok()?;
        let mut v = self;
        for s in &segs {
            v = match (s, v) {
                (crate::path::Seg::Key(k), Value::Obj(m) | Value::Rec(m)) => m.get(k)?,
                (crate::path::Seg::Index(i), Value::Arr(a) | Value::Set(a)) => a.get(*i)?,
                (crate::path::Seg::MapKey(k), Value::Map(es)) => {
                    &es.iter()
                        .find(|(key, _)| crate::path::map_key(key) == *k)?
                        .1
                }
                _ => return None,
            };
        }
        Some(v)
    }
}
