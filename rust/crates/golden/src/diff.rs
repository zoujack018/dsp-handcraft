//! 逐位比两个 Value，报前几处差在哪（路径写法见 path.rs）。
//! 数按位比（-0 和 0 不一样；NaN 和 NaN 算一样，格式里不带 NaN 的位）；Map、Set、数组按先后比；
//! 两边都是读进来的对象（Obj）时连键的先后也比，有一边是 model 写出来的记录（Rec）时不比键的先后（见 Value 的说明）
use crate::path::{map_key, parse_pat, path_text, Pat, Seg};
use crate::value::Value;
use crate::write::{num_text, to_text};

/// 比的选项
#[derive(Clone, Debug)]
pub struct Opts {
    /// 最多记几条差（总数照样数全）
    pub max: usize,
    /// 不比的路径（前缀匹配，`*` 通配一段），比如 `$.legs[*].road`、`$.pos{*}.g`
    pub ignore: Vec<String>,
}

impl Default for Opts {
    fn default() -> Self {
        Opts {
            max: 20,
            ignore: Vec::new(),
        }
    }
}

impl Opts {
    pub fn max(mut self, n: usize) -> Self {
        self.max = n;
        self
    }
    pub fn ignore(mut self, path: &str) -> Self {
        self.ignore.push(path.to_string());
        self
    }
}

/// 一处差
#[derive(Clone, Debug)]
pub struct Diff {
    pub path: String,
    pub what: String,
}

/// 比的结果
#[derive(Clone, Debug, Default)]
pub struct Report {
    /// 一共几处差
    pub total: usize,
    /// 前 max 处
    pub diffs: Vec<Diff>,
}

impl Report {
    pub fn same(&self) -> bool {
        self.total == 0
    }
    /// 写成几行字
    pub fn text(&self) -> String {
        let mut s = format!("{} 处不一样", self.total);
        for d in &self.diffs {
            s.push_str(&format!("\n  {}：{}", d.path, d.what));
        }
        if self.total > self.diffs.len() {
            s.push_str(&format!("\n  ……（只列了前 {} 处）", self.diffs.len()));
        }
        s
    }
}

/// 比 expected（标准答案）和 actual
pub fn diff(expected: &Value, actual: &Value, opts: &Opts) -> Report {
    let pats = opts
        .ignore
        .iter()
        .map(|p| parse_pat(p).unwrap_or_else(|e| panic!("忽略表：{e}")))
        .collect::<Vec<_>>();
    let mut cx = Cx {
        pats,
        max: opts.max,
        report: Report::default(),
        path: Vec::new(),
    };
    cx.walk(expected, actual);
    cx.report
}

/// 不一样就 panic，信息里带 label 和前几处差
pub fn assert_same(expected: &Value, actual: &Value, opts: &Opts, label: &str) {
    let r = diff(expected, actual, opts);
    if !r.same() {
        panic!("{label}：{}", r.text());
    }
}

/// 路径的一段（借着值里的字符串，报差时才写成文字）
#[derive(Clone, Copy)]
enum S<'a> {
    Key(&'a str),
    Index(usize),
    MapKey(&'a Value),
    SetIdx(usize),
}

struct Cx<'a> {
    pats: Vec<Vec<Pat>>,
    max: usize,
    report: Report,
    path: Vec<S<'a>>,
}

fn owned(s: &S) -> Seg {
    match *s {
        S::Key(k) => Seg::Key(k.to_string()),
        S::Index(i) => Seg::Index(i),
        S::MapKey(k) => Seg::MapKey(map_key(k)),
        S::SetIdx(i) => Seg::SetIdx(i),
    }
}

/// 值的短写法（报差用）
fn short(v: &Value) -> String {
    let t = match v {
        Value::Num(x) => {
            let mut s = String::new();
            num_text(&mut s, *x);
            return s;
        }
        _ => to_text(v),
    };
    if t.chars().count() > 80 {
        format!("{}…", t.chars().take(80).collect::<String>())
    } else {
        t
    }
}

/// 忽略表里的一条盖不盖这条路径（同 path::matches，只是不先把路径写成文字）
fn hit(pat: &[Pat], path: &[S]) -> bool {
    pat.len() <= path.len()
        && pat.iter().zip(path).all(|(p, s)| match (p, s) {
            (Pat::Key(None), S::Key(_))
            | (Pat::Index(None), S::Index(_))
            | (Pat::MapKey(None), S::MapKey(_))
            | (Pat::SetIdx(None), S::SetIdx(_)) => true,
            (Pat::Key(Some(a)), S::Key(b)) => a == b,
            (Pat::MapKey(Some(a)), S::MapKey(b)) => *a == map_key(b),
            (Pat::Index(Some(a)), S::Index(b)) | (Pat::SetIdx(Some(a)), S::SetIdx(b)) => a == b,
            _ => false,
        })
}

fn num_same(a: f64, b: f64) -> bool {
    (a.is_nan() && b.is_nan()) || a.to_bits() == b.to_bits()
}

impl<'a> Cx<'a> {
    fn ignored(&self) -> bool {
        self.pats.iter().any(|p| hit(p, &self.path))
    }
    fn note(&mut self, what: String) {
        self.report.total += 1;
        if self.report.diffs.len() < self.max {
            let segs: Vec<Seg> = self.path.iter().map(owned).collect();
            self.report.diffs.push(Diff {
                path: path_text(&segs),
                what,
            });
        }
    }
    fn child(&mut self, s: S<'a>, e: &'a Value, a: &'a Value) {
        self.path.push(s);
        self.walk(e, a);
        self.path.pop();
    }
    fn walk(&mut self, e: &'a Value, a: &'a Value) {
        if self.ignored() {
            return;
        }
        match (e, a) {
            (Value::Undef, Value::Undef) | (Value::Null, Value::Null) => {}
            (Value::Bool(x), Value::Bool(y)) if x == y => {}
            (Value::Num(x), Value::Num(y)) if num_same(*x, *y) => {}
            (Value::Str(x), Value::Str(y)) if x == y => {}
            (Value::Group(x), Value::Group(y))
            | (Value::Tight(x), Value::Tight(y))
            | (Value::Fn(x), Value::Fn(y))
                if x == y => {}
            (Value::Arr(x), Value::Arr(y)) => self.list(x, y, false),
            (Value::Set(x), Value::Set(y)) => self.list(x, y, true),
            (Value::Typed(kx, x), Value::Typed(ky, y)) => {
                if kx != ky {
                    self.note(format!("类型数组种类：期望 {kx}，实际 {ky}"));
                } else if x.len() != y.len() {
                    self.note(format!("长度：期望 {}，实际 {}", x.len(), y.len()));
                } else if let Some(i) = (0..x.len()).find(|&i| !num_same(x[i], y[i])) {
                    self.path.push(S::Index(i));
                    self.note(format!(
                        "期望 {}，实际 {}",
                        short(&Value::Num(x[i])),
                        short(&Value::Num(y[i]))
                    ));
                    self.path.pop();
                }
            }
            (Value::Obj(x), Value::Obj(y)) => self.object(x, y, true),
            (Value::Obj(x) | Value::Rec(x), Value::Obj(y) | Value::Rec(y)) => {
                self.object(x, y, false)
            }
            (Value::Map(x), Value::Map(y)) => {
                if x.len() != y.len() {
                    self.note(format!("Map 条数：期望 {}，实际 {}", x.len(), y.len()));
                }
                for (i, ((ke, ve), (ka, va))) in x.iter().zip(y).enumerate() {
                    let r = diff(
                        ke,
                        ka,
                        &Opts {
                            max: 0,
                            ignore: Vec::new(),
                        },
                    );
                    if !r.same() {
                        self.note(format!(
                            "第 {i} 条的键：期望 {}，实际 {}",
                            short(ke),
                            short(ka)
                        ));
                    }
                    self.child(S::MapKey(ke), ve, va);
                }
            }
            _ if std::mem::discriminant(e) == std::mem::discriminant(a) => {
                self.note(format!("期望 {}，实际 {}", short(e), short(a)))
            }
            _ => self.note(format!(
                "类型不一样：期望{} {}，实际{} {}",
                e.kind(),
                short(e),
                a.kind(),
                short(a)
            )),
        }
    }
    fn list(&mut self, x: &'a [Value], y: &'a [Value], set: bool) {
        if x.len() != y.len() {
            self.note(format!("长度：期望 {}，实际 {}", x.len(), y.len()));
        }
        for (i, (ve, va)) in x.iter().zip(y).enumerate() {
            self.child(if set { S::SetIdx(i) } else { S::Index(i) }, ve, va);
        }
    }
    fn object(
        &mut self,
        x: &'a crate::fast::IndexMap<String, Value>,
        y: &'a crate::fast::IndexMap<String, Value>,
        ordered: bool,
    ) {
        for k in x.keys() {
            if !y.contains_key(k) {
                self.path.push(S::Key(k));
                if !self.ignored() {
                    self.note(format!("少了这个键（期望 {}）", short(&x[k])));
                }
                self.path.pop();
            }
        }
        for k in y.keys() {
            if !x.contains_key(k) {
                self.path.push(S::Key(k));
                if !self.ignored() {
                    self.note(format!("多了这个键（实际 {}）", short(&y[k])));
                }
                self.path.pop();
            }
        }
        if ordered
            && x.len() == y.len()
            && x.keys().all(|k| y.contains_key(k))
            && !x.keys().eq(y.keys())
        {
            self.note(format!(
                "键的先后：期望 {}，实际 {}",
                x.keys().cloned().collect::<Vec<_>>().join(","),
                y.keys().cloned().collect::<Vec<_>>().join(",")
            ));
        }
        for (k, ve) in x {
            if let Some(va) = y.get(k) {
                self.child(S::Key(k), ve, va);
            }
        }
    }
}
