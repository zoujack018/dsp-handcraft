//! 后处理（src/finish/）对拍 JS。标准答案是 tools/rust/capture-finish.mjs 抓的 out/rust-golden/calls/finish/（没有就报该跑哪个脚本）：
//! 每个函数每次调用一行，写着调用之前、之后的参数和返回值。这里从「之前」建布局、跑 Rust，和「之后」逐位比。
//! 只许这几样不一样：重走线的几个用时（Rust 里记 0）。
//! 接站、给供电让位、放喷涂机要找路，一样省的路挑的可以不是 JS 那条（path.rs）：只放过走的路（[`Allow`]），别的照旧逐位比，接线本身另查（[`wiring`]）。
//! 只比一条线：FINISH_CASE=green cargo test …
use data::rules::station::STATION_PORTS;
use golden::{Opts, Value};
use model::conv::{Cx, FromV, ToV};
use model::graph::Group;
use model::ids::{ItemKey, RealItem};
use model::layout::{Cell, Io, Layout, LegKind, LegStation, Site, StationRole};
use model::options::{AvoidStation, StationType};
use model::Graph;
use plan::finish::cells::{k2, k3, HashMap, HashSet};
use plan::finish::ctx::{group_ids, groups_graph};
use plan::finish::ground::GroundTax;
use plan::finish::path::port_stub;
use plan::finish::reroute::RerouteOpts;
use plan::finish::*;
use plan::power::PowerOpts;
use std::path::PathBuf;

const SCRIPT: &str = "tools/rust/capture-finish.mjs";

fn dir() -> PathBuf {
    golden::require("calls/finish", SCRIPT)
}

/// 一次调用
struct Call {
    label: String,
    rec: Value,
    graph: Graph,
    ids: Vec<String>,
}

impl Call {
    fn read(text: &str, line: usize) -> Call {
        let rec = golden::parse(text).unwrap_or_else(|e| panic!("第 {line} 行：{e}"));
        let label = format!(
            "{} 第 {} 次（第 {} 份活）",
            rec.get("case").and_then(Value::as_str).unwrap_or("?"),
            rec.get("i").and_then(Value::as_num).unwrap_or(-1.0),
            rec.get("task").and_then(Value::as_num).unwrap_or(-1.0),
        );
        let groups = Vec::<Group>::from_v(rec.get("groups").expect("有 groups"), &Cx::default())
            .unwrap_or_else(|e| panic!("{label}：groups{e}"));
        let ids = group_ids(groups.len());
        Call {
            label,
            rec,
            graph: groups_graph(groups),
            ids,
        }
    }
    /// 第 i 个参数，调用之前
    fn arg(&self, i: usize) -> Option<&Value> {
        self.rec.get("in").and_then(Value::as_arr)?.get(i)
    }
    /// 第 i 个参数，调用之后
    fn after(&self, i: usize) -> &Value {
        self.rec
            .get("after")
            .and_then(Value::as_arr)
            .or_else(|| self.rec.get("in").and_then(Value::as_arr))
            .and_then(|a| a.get(i))
            .expect("有这个参数")
    }
    fn out(&self) -> &Value {
        self.rec
            .get("out")
            .unwrap_or_else(|| panic!("{}：JS 抛错了", self.label))
    }
    /// 选项里的一样（没有、null 都是 None）
    fn opt(&self, i: usize, key: &str) -> Option<&Value> {
        self.arg(i)?
            .get(key)
            .filter(|v| !matches!(v, Value::Null | Value::Undef))
    }
    fn layout_of(&self, v: &Value) -> Layout {
        Layout::from_v(v, &Cx::with_groups(&self.ids))
            .unwrap_or_else(|e| panic!("{}：布局{e}", self.label))
    }
    fn layout(&self, i: usize) -> Layout {
        self.layout_of(self.arg(i).expect("有布局"))
    }
    fn power_opts(&self, i: usize) -> PowerOpts {
        self.arg(i)
            .filter(|v| v.as_obj().is_some())
            .map(|v| PowerOpts::from_value(v).unwrap_or_else(|e| panic!("{}：{e}", self.label)))
            .unwrap_or_default()
    }
    fn write(&self, x: &impl ToV) -> Value {
        x.to_v(&Cx::with_groups(&self.ids))
    }
    /// 点名用：# 后面是输入的指纹。重抓标准答案以后第几次会变，按指纹认
    fn name(&self) -> String {
        let text = golden::to_text(self.rec.get("in").expect("有参数"));
        let fnv = |h: u64, b: u8| (h ^ b as u64).wrapping_mul(0x100_0000_01b3);
        let h = text.bytes().fold(0xcbf2_9ce4_8422_2325, fnv);
        format!("{}#{:08x}", self.label, h as u32)
    }
}

/// 一个函数的每一行（按线名、先后）
fn calls(name: &str) -> Vec<Call> {
    let only = std::env::var("FINISH_CASE").ok();
    let mut out = Vec::new();
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir().join(name))
        .unwrap_or_else(|_| panic!("没有 {name} 的标准答案，先跑 node {SCRIPT}"))
        .map(|e| e.expect("读得到").path())
        .collect();
    files.sort();
    for f in files {
        let case = f.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        if only.as_deref().is_some_and(|o| o != case) {
            continue;
        }
        let text = std::fs::read_to_string(&f).expect("读得到");
        for (i, l) in text.lines().enumerate().filter(|(_, l)| !l.is_empty()) {
            out.push(Call::read(l, i + 1));
        }
    }
    out
}

#[derive(Default)]
struct Tally {
    n: usize,
    bad: Vec<String>,
}

fn opts() -> Opts {
    ["mapMs", "powMs", "setupMs", "passMs", "repairMs", "ms"]
        .iter()
        .fold(Opts::default().max(6), |o, k| {
            o.ignore(&format!("$.reroute.{k}"))
                .ignore(&format!("$.layout.reroute.{k}"))
        })
}

impl Tally {
    fn check(&mut self, label: &str, want: &Value, got: &Value) {
        self.n += 1;
        let r = golden::diff(want, got, &opts());
        if !r.same() {
            self.bad.push(format!("{label}：{}", r.text()));
        }
    }
    fn done(self, name: &str) {
        assert!(
            self.bad.is_empty(),
            "{name}：{} 次里 {} 次不一样\n{}",
            self.n,
            self.bad.len(),
            self.bad[..self.bad.len().min(6)].join("\n")
        );
        println!("{name}：{} 次都一样", self.n);
    }
}

/// 一个找路的函数放过什么。一样省的路有好几条，挑的可以不是 JS 那条：只有路和跟着路走的数（roads）可以不同，别的照旧逐位一样。
/// 路换了以后连累到别处的一份一份点名（[`Call::name`] 印的那一串）；用不上了的名字也算错，要拿掉。
struct Allow {
    roads: &'static [&'static str],
    /// JS 做得成、这边做不成的
    lost: &'static [&'static str],
    /// JS 做不成、这边做得成的
    found: &'static [&'static str],
    /// 别的也跟着变了的：哪一份、另外放过哪几样
    more: &'static [(&'static str, &'static [&'static str])],
    /// 两边都做成的，代价最多是 JS 的几倍：合起来、单看一份
    cost: [f64; 2],
}

/// 写在 [`Allow::more`] 里：裁边裁得不一样，整张挪几格再比
const SHIFT: &str = "平移";

const ATTACH: Allow = Allow {
    roads: &[
        "$.legs[*].stub",
        "$.legs[*].station.slot",
        "$.ports[*].slot",
        "$.stations[*].ports[*].slot",
        "$.stations[*].x",
        "$.stations[*].y",
        "$.belts",
        "$.airBelts",
    ],
    lost: &["blueMid 第 1 次（第 1 份活）#026e89ad"],
    found: &[],
    more: &[],
    cost: [1.0001, 1.001],
};
/// 站位、站口都不变
const CLEAR: Allow = Allow {
    roads: &["$.legs[*].stub", "$.belts", "$.airBelts"],
    lost: &[],
    found: &[],
    more: &[],
    cost: [1.0001, 1.001],
};
/// 喷涂机放在哪也不变
const ADDONS: Allow = Allow {
    roads: &["$.proLines[*].cells", "$.belts", "$.airBelts"],
    lost: &[],
    found: &[],
    more: &[],
    cost: [1.0001, 1.001],
};
const FINISH: Allow = Allow {
    roads: &[
        "$.legs[*].stub",
        "$.legs[*].cells",
        "$.legs[*].level",
        "$.legs[*].station.slot",
        "$.ports[*].slot",
        "$.stations[*].ports[*].slot",
        "$.stations[*].x",
        "$.stations[*].y",
        "$.proLines[*].cells",
        // 供电设施跟着接线挪，几座还是几座
        "$.power.nodes[*]",
        "$.powerReserve.nodes[*]",
        "$.belts",
        "$.airBelts",
        "$.groundedBelts",
        "$.finalCost",
        "$.space.space",
        "$.space.usedCells",
    ],
    lost: &[],
    found: &[
        "sprayShared 第 5 次（第 5 份活）#f71ae218",
        "sprayWarper 第 5 次（第 5 份活）#d4904125",
    ],
    more: &[
        // 头一遍有一组接不上，留着头顶又接了一遍（attachStations 少做成的那份）
        (
            "blueMid 第 1 次（第 1 份活）#27bf9580",
            &[
                SHIFT,
                "$.attachKept",
                "$.segments[*].dir",
                "$.segments[*].dout",
                "$.segments[*].entryX",
                "$.segments[*].exitX",
                "$.legs[*].edge",
                "$.ports[*].x",
                "$.width",
                "$.height",
                "$.area",
                "$.origin",
                "$.pilers",
                "$.addonNotes",
                "$.power.extend",
                "$.power.nodes",
                "$.powerReserve.nodes",
                "$.space",
            ],
        ),
        // 接线让开了另一格，一台集装机换了位置
        (
            "blueMidHigh 第 5 次（第 5 份活）#cd8d639e",
            &[
                "$.pilers[*].x",
                "$.pilers[*].y",
                "$.pilers[*].dx",
                "$.pilers[*].dy",
            ],
        ),
        (
            "blueMid 第 5 次（第 5 份活）#4c0b0dc7",
            &[
                "$.pilers[*].x",
                "$.addonNotes",
                "$.stackShort",
                "$.penalties[*].msg",
            ],
        ),
        ("spray 第 5 次（第 5 份活）#0b32289c", &["$.coaters"]),
        // JS 有一条带没喷上，这边都喷上了
        ("sprayShared 第 5 次（第 5 份活）#f71ae218", SPRAYED),
        ("sprayWarper 第 5 次（第 5 份活）#d4904125", SPRAYED),
    ],
    cost: [1.0008, 1.015],
};
const SPRAYED: &[&str] = &[
    "$.coaters",
    "$.proLines",
    "$.sprayMissed",
    "$.addonNotes",
    "$.feasible",
    "$.penalties",
    "$.width",
    "$.area",
    "$.space",
];

/// 名字里的指纹
fn mark(name: &str) -> &str {
    name.rsplit('#').next().unwrap_or(name)
}

/// 一份结果里的布局：attachStations、addAddons 自己就是，clearStubs 的 layout，finishOne 的 layout 和 pre.layout
fn sheets(v: &Value) -> Vec<&Value> {
    if v.get("rows").is_some() {
        return vec![v];
    }
    let pre = v.get("pre").and_then(|p| p.get("layout"));
    [v.get("layout"), pre].into_iter().flatten().collect()
}

/// 找路的函数：两边不一样的只许是路（[`Allow`]），每张图的接线自己要对（[`wiring`]），代价合起来不许比 JS 差
struct Fair {
    allow: Allow,
    n: usize,
    same: usize,
    /// 两边都做得成的，代价合计；差得最多的那份差几倍
    js: f64,
    rust: f64,
    worst: f64,
    /// 见过的指纹、用上了的名字
    seen: HashSet<String>,
    used: HashSet<String>,
    bad: Vec<String>,
}

impl Fair {
    fn new(allow: Allow) -> Fair {
        Fair {
            allow,
            n: 0,
            same: 0,
            js: 0.0,
            rust: 0.0,
            worst: 1.0,
            seen: HashSet::default(),
            used: HashSet::default(),
            bad: Vec::new(),
        }
    }
    /// price 是 None：没做成
    fn check(
        &mut self,
        c: &Call,
        want: &Value,
        got: &Value,
        price: impl Fn(&Value) -> Option<f64>,
    ) {
        self.n += 1;
        let name = c.name();
        self.seen.insert(mark(&name).to_string());
        // JS 那张也查：它不过就是检查写错了
        for (who, v) in [("JS", want), ("Rust", got)] {
            for v in sheets(v) {
                let bad = wiring(&c.graph, &c.layout_of(v));
                self.bad
                    .extend(bad.iter().map(|e| format!("{name}：{who} 那张{e}")));
            }
        }
        let (js, rust) = (price(want), price(got));
        if let (Some(js), Some(rust)) = (js, rust) {
            let x = rust / js;
            if !(js > 0.0 && x <= self.allow.cost[1]) {
                let most = self.allow.cost[1];
                (self.bad).push(format!("{name}：代价 {js}、{rust}，最多 {most} 倍"));
            }
            self.worst = self.worst.max(x);
            self.js += js;
            self.rust += rust;
        }
        if golden::diff(want, got, &opts()).same() {
            self.same += 1;
            return;
        }
        for (what, names, hit) in [
            ("少做成", self.allow.lost, js.is_some() && rust.is_none()),
            ("多做成", self.allow.found, js.is_none() && rust.is_some()),
        ] {
            if hit && names.iter().any(|n| mark(n) == mark(&name)) {
                self.used.insert(mark(&name).to_string());
            } else if hit {
                self.bad.push(format!("{name}：{what}，没点过名"));
            }
        }
        let (ws, gs) = (sheets(want), sheets(got));
        if ws.len() != gs.len() {
            // 一边没有图。上面点过名的不用再比；两边都没做成、交回来的却不一样，照旧算错
            if js.is_some() == rust.is_some() {
                self.bad.push(format!("{name}：交回来的不是一种"));
            }
            return;
        }
        let more = self.allow.more.iter().find(|m| mark(m.0) == mark(&name));
        let more = more.map_or(&[][..], |m| m.1);
        // 除了 skip 这一样，别的都放过以后还差哪里
        let left = |skip: Option<&str>| {
            let pass = self.allow.roads.iter().chain(more);
            let pass = pass.filter(|p| Some(**p) != skip && **p != SHIFT);
            let o = pass.fold(opts(), |o, p| o.ignore(p));
            let mut out = Vec::new();
            for (w, g) in ws.iter().zip(&gs) {
                let mut l = c.layout_of(g);
                if more.contains(&SHIFT) && skip != Some(SHIFT) {
                    align(&mut l, &c.layout_of(w));
                }
                let r = golden::diff(w, &c.write(&l), &o);
                if !r.same() {
                    out.push(r.text());
                }
                // 代价里除了面积和带数的部分和路无关，带数报得准不准也一样
                let (a, b) = (rest(w), rest(g));
                if (a - b).abs() >= 1e-6 || a.is_nan() != b.is_nan() {
                    out.push(format!("最终代价去掉面积和带数：期望 {a}，实际 {b}"));
                }
                let js = c.layout_of(w);
                let (a, b) = (miscount(&js), miscount(&l));
                if a != b {
                    out.push(format!(
                        "带数、高架、面积报多了几格：期望 {a:?}，实际 {b:?}"
                    ));
                }
                // 喷涂机换了位置的，哪条带有几台也不变
                let rides = |l: &Layout| {
                    let mut v: Vec<u32> = l.coaters.iter().flatten().map(|q| q.chain).collect();
                    v.sort_unstable();
                    v
                };
                // 漏喷数不一样的，JS 喷上的一处不少，一共要喷几处还是一样
                let (a, b) = (rides(&js), rides(&l));
                let on = |v: &[u32], c: u32| v.iter().filter(|&&x| x == c).count();
                let same = if js.spray_missed == l.spray_missed {
                    a == b
                } else {
                    a.iter().all(|&c| on(&b, c) >= on(&a, c))
                };
                if !same {
                    out.push(format!("各条带上的喷涂机：期望在 {a:?}，实际在 {b:?}"));
                }
                let spots = |l: &Layout| rides(l).len() as f64 + l.spray_missed.unwrap_or(0.0);
                if spots(&js) != spots(&l) {
                    let (a, b) = (spots(&js), spots(&l));
                    out.push(format!("喷上的加漏喷的：期望 {a}，实际 {b}"));
                }
                // 供电跟着接线挪，座数差不了一成
                let poles = |l: &Layout| l.power.as_ref().map_or(0, |p| p.nodes.len());
                let (a, b) = (poles(&js), poles(&l));
                if a.abs_diff(b) * 10 > a {
                    out.push(format!("供电设施：期望 {a} 座，实际 {b} 座"));
                }
            }
            if want.get("rows").is_none() {
                let o = opts().ignore("$.layout").ignore("$.pre.layout");
                let r = golden::diff(want, got, &o);
                if !r.same() {
                    out.push(r.text());
                }
            }
            out
        };
        for e in left(None) {
            self.bad.push(format!("{name}：{e}"));
        }
        if !more.is_empty() {
            self.used.insert(mark(&name).to_string());
            for p in more.iter().filter(|p| left(Some(p)).is_empty()) {
                self.bad.push(format!("{name}：{p} 两边一样，名单里不用写"));
            }
        }
    }
    fn done(mut self, name: &str) {
        let (x, most) = (self.rust / self.js, self.allow.cost[0]);
        let price = if self.js > 0.0 {
            format!("代价 ×{x:.6}（单份最多 ×{:.4}）", self.worst)
        } else {
            "没有一份两边都做得成，代价没有比".to_string()
        };
        println!(
            "{name}：{} 次里 {} 次逐位一样，别的只有路不同；{price}，点名放过 {} 份",
            self.n,
            self.same,
            self.used.len()
        );
        // 上限是照全部的线定的：只挑一条线跑，合计不算数，只看单份
        if !(x <= most) && std::env::var("FINISH_CASE").is_err() {
            self.bad.push(format!("合起来{price}，最多 {most} 倍"));
        }
        let a = &self.allow;
        for n in a
            .lost
            .iter()
            .chain(a.found)
            .chain(a.more.iter().map(|m| &m.0))
        {
            if self.seen.contains(mark(n)) && !self.used.contains(mark(n)) {
                self.bad.push(format!("{n}：已经和 JS 一样，从名单里拿掉"));
            }
        }
        assert!(
            self.bad.is_empty(),
            "{name}：{} 处不对\n{}",
            self.bad.len(),
            self.bad[..self.bad.len().min(12)].join("\n")
        );
    }
}
/// 最终代价去掉面积和带数（还没算代价的是 NaN）
fn rest(l: &Value) -> f64 {
    let num = |k| l.get(k).and_then(Value::as_num).unwrap_or(f64::NAN);
    num("finalCost") - num("area") - num("belts")
}

/// 挪到第一块、第一行和 to 对齐
fn align(l: &mut Layout, to: &Layout) {
    let at = |l: &Layout| {
        let x = l.pos.values().next().expect("有工厂").x0;
        (x, l.row_cy[0])
    };
    let ((x, y), (tx, ty)) = (at(l), at(to));
    coords::translate_layout(l, tx - x, ty - y);
}

/// 一张图的接线自己对不对（不看另一边）：站、口、带子三处互相记着，供需和流向对得上，接线从自己的站口出来，
/// 每条带一格挨一格，谁也不占别人的格，喷涂机、集装机骑在自己那条带上
fn wiring(graph: &Graph, l: &Layout) -> Vec<String> {
    let mut bad: Vec<String> = Vec::new();
    let pros = l.pro_lines.as_deref().unwrap_or(&[]);
    let near = |a: &Cell, b: &Cell| (a[0] - b[0]).abs() + (a[1] - b[1]).abs();

    // 站口：站往外送的是原料（需求），收进来的是成品（供应）；不接高架的是增产剂的口，也是往外送
    for (k, st) in l.stations.iter().enumerate() {
        let mut slots: HashSet<u32> = HashSet::default();
        for p in &st.ports {
            let at = format!("第 {k} 座站 {} 号口", p.slot);
            if p.slot as usize >= STATION_PORTS.len() || !slots.insert(p.slot) {
                bad.push(format!("{at}：没有这个口或者用了两次"));
            }
            let me = LegStation {
                k: k as u32,
                slot: p.slot,
            };
            let leg = p.leg.and_then(|i| l.legs.get(i as usize));
            let (dir, role) = match leg.map(|q| &q.kind) {
                Some(LegKind::Out(_)) => (Io::In, StationRole::Supply),
                _ => (Io::Out, StationRole::Demand),
            };
            if p.dir != dir {
                bad.push(format!("{at}：流向反了"));
            }
            let real = p.item_id.real();
            if !(st.items.iter()).any(|it| it.item_id.real() == real && it.role == role) {
                bad.push(format!("{at}：站里没存 {}，或者供需反了", real.0));
            }
            let known = match leg {
                Some(q) => q.station() == Some(&me) && q.item_id == p.item_id,
                None => {
                    let mine = |q: &&model::layout::ProLine| q.station.as_ref() == Some(&me);
                    p.leg.is_none()
                        && p.spray == Some(true)
                        && pros.iter().filter(mine).count() == 1
                        && pros.iter().find(mine).map(|q| q.item_id) == Some(real.0)
                }
            };
            if !known {
                bad.push(format!("{at}：带子那头没记着它"));
            }
        }
        for it in st.items.iter().filter(|it| it.role != StationRole::Warper) {
            let real = it.item_id.real();
            if !st.ports.iter().any(|p| p.item_id.real() == real) {
                bad.push(format!("第 {k} 座站存着 {}，没有口", real.0));
            }
        }
    }
    // 接线从自己的站口出来：头两格在站身里
    let mouth = |s: &LegStation| {
        let st = l.stations.get(s.k as usize)?;
        let held = st.ports.iter().any(|p| p.slot == s.slot);
        held.then(|| port_stub(st.x, st.y, s.slot))
    };
    for (i, leg) in l.legs.iter().enumerate() {
        let from = leg.station().and_then(mouth);
        let stub = leg.stub().unwrap_or(&[]);
        if leg.station().is_some() != leg.stub().is_some()
            || leg.station().is_some() && from.is_none_or(|m| stub.get(..2) != Some(&m[..2]))
        {
            bad.push(format!("第 {i} 段高架没从自己的站口出来"));
        }
        if matches!(leg.kind, LegKind::Link(_)) {
            continue;
        }
        let kind = match leg.kind {
            LegKind::In(_) => Io::In,
            _ => Io::Out,
        };
        let mine: Vec<_> = (l.ports.iter())
            .filter(|p| p.leg == Some(i as u32))
            .collect();
        // 不接站的出入口外头还接着几节的，口在最外头那节
        let ok = |p: &model::layout::Port| {
            let at = leg.station().map(|s| (s.k, s.slot));
            p.kind == kind
                && p.item_id == leg.item_id
                && p.station.zip(p.slot) == at
                && (at.is_none() || (Some(p.x), Some(p.y)) == (leg.edge(), leg.py()))
                && (p.direct == Some(true)) == leg.direct()
        };
        if mine.len() != 1 || !ok(mine[0]) {
            bad.push(format!("第 {i} 段高架和它的出入口对不上"));
        }
    }
    for (i, q) in pros.iter().enumerate() {
        let out = q
            .station
            .as_ref()
            .map(|s| mouth(s).is_some_and(|m| q.cells.get(..2) == Some(&m[..2])));
        if out == Some(false) || out.is_none() && q.edge.is_none() && q.fan.is_none() {
            bad.push(format!("第 {i} 条增产剂带没从自己的站口出来"));
        }
    }

    // 工厂、站、分拣器占的格
    let mut held: HashMap<i64, String> = HashMap::default();
    let mut roof: HashMap<i64, bool> = HashMap::default(); // 头顶过不去的格，true 是高处过得去的
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let (hw, cy) = ((g.body_width - 1.0) / 2.0, l.row_cy[p.row as usize]);
        let over = data::OVERPASS_IDS.contains(&data::ItemId(g.factory_id));
        for (i, &cx) in p.centers.iter().enumerate() {
            let mut x = cx - hw;
            while x <= cx + hw {
                let mut y = cy - g.body_below;
                while y <= cy + g.body_above {
                    held.insert(k3(x, y, 0.0), format!("{} {i}", p.bid));
                    roof.insert(k2(x, y), over);
                    y += 1.0;
                }
                x += 1.0;
            }
        }
    }
    let stubs = l.legs.iter().filter_map(|q| q.station());
    let doors: HashSet<i64> = (stubs.chain(pros.iter().filter_map(|q| q.station.as_ref())))
        .filter_map(mouth)
        .flat_map(|m| [m[0], m[1]])
        .map(|c| k2(c[0], c[1]))
        .collect();
    for (k, st) in l.stations.iter().enumerate() {
        for i in 0..49 {
            let (x, y) = (st.x + (i % 7 - 3) as f64, st.y + (i / 7 - 3) as f64);
            roof.insert(k2(x, y), false);
            if !doors.contains(&k2(x, y)) {
                if let Some(o) = held.insert(k3(x, y, 0.0), format!("第 {k} 座站")) {
                    bad.push(format!("第 {k} 座站压着{o}"));
                }
            }
        }
    }
    let mut poles: HashSet<i64> = HashSet::default();
    for s in &l.sorter_list {
        let p = &l.pos[&s.bid];
        let (g, cy) = (graph.group(p.g), l.row_cy[p.row as usize]);
        let y0 = match s.side {
            model::layout::Side::Top => cy + g.edge_above,
            model::layout::Side::Bottom => cy - g.edge_below,
        };
        let y1 = l.segments[s.seg_id.expect("分拣器要有段") as usize].y;
        let step = (y1 - y0).signum();
        let mut y = y0;
        while (y1 - y) * step > 0.0 {
            poles.insert(k2(s.col, y));
            y += step;
        }
    }

    // 每条带
    let tiles: Vec<_> = l.chains.iter().map(|ch| l.chain_tiles(ch)).collect();
    let mut runs: Vec<(String, &[Cell])> = Vec::new();
    for (i, t) in tiles.iter().enumerate() {
        runs.push((format!("第 {i} 条带"), &t.main));
        runs.extend(t.extra.iter().map(|x| (format!("第 {i} 条带"), &x[..])));
    }
    runs.extend(
        pros.iter()
            .enumerate()
            .map(|(i, q)| (format!("第 {i} 条增产剂带"), &q.cells[..])),
    );
    let (ox, oy) = l.origin.as_ref().map_or((0.0, 0.0), |o| (o.x, o.y));
    let flat_only = l.no_lift == Some(true);
    let ramp = if flat_only {
        data::RAMP_STEP
    } else {
        data::STEEP_DZ
    };
    for (who, run) in &runs {
        for (i, c) in run.iter().enumerate() {
            let [x, y, z] = *c;
            if let Some(o) = held.insert(k3(x, y, z), who.clone()) {
                bad.push(format!("{who}在 {c:?} 压着{o}"));
            }
            let pass = |over: bool| over && (data::OVERPASS_Z..=data::OVERPASS_ZMAX).contains(&z);
            if z > 0.0 && roof.get(&k2(x, y)).is_some_and(|&o| !pass(o)) {
                bad.push(format!("{who}在 {c:?} 从工厂或站的头顶过"));
            }
            if !(x >= -ox && x < l.width - ox && y >= -oy && y < l.height - oy) {
                bad.push(format!("{who}在 {c:?} 出了图"));
            }
            let Some(n) = run.get(i + 1) else { continue };
            let up = (n[2] - z).abs();
            let lift = near(c, n) == 0.0 && up == 1.0 && !flat_only;
            if !(lift || near(c, n) == 1.0 && up <= ramp) {
                bad.push(format!("{who}在 {c:?} 断开，下一格 {n:?}"));
            }
        }
    }
    let laid = (l.legs.iter())
        .flat_map(|q| q.stub().unwrap_or(&[]).iter().chain(&q.cells))
        .chain(pros.iter().flat_map(|q| &q.cells));
    for c in laid.filter(|c| c[2] == 0.0 && poles.contains(&k2(c[0], c[1]))) {
        bad.push(format!("地上的带子在 {c:?} 压着分拣器"));
    }

    // 骑在带子上的
    let on = |chain: u32, a: Cell, b: Cell| {
        let t = tiles.get(chain as usize);
        t.is_some_and(|t| {
            let runs = std::iter::once(&t.main).chain(&t.extra);
            runs.flat_map(|r| r.windows(2))
                .any(|w| w[0] == a && w[1] == b)
        })
    };
    let item = |chain: u32| l.chains.get(chain as usize).map(|c| c.item_id);
    let juice: HashSet<i64> = (pros.iter().flat_map(|q| &q.cells))
        .map(|c| k3(c[0], c[1], c[2]))
        .collect();
    let mut seats: HashSet<i64> = HashSet::default();
    for (i, q) in l.coaters.iter().flatten().enumerate() {
        if !seats.insert(k3(q.x, q.y, q.z)) {
            bad.push(format!("第 {i} 台喷涂机和前面的叠在一起"));
        }
        // 取料格在前一格（或后一格）带子的头顶，三格一条直线
        let (dx, dy) = (q.x - q.ix, q.y - q.iy);
        let at = |k: f64| [q.x + k * dx, q.y + k * dy, q.z];
        let ride = on(q.chain, at(-1.0), at(0.0)) && on(q.chain, at(0.0), at(1.0))
            || on(q.chain, at(1.0), at(0.0)) && on(q.chain, at(0.0), at(-1.0));
        if !ride || item(q.chain) != Some(q.item_id) {
            bad.push(format!("第 {i} 台喷涂机没骑在自己那条带上"));
        }
        if !juice.contains(&k3(q.ix, q.iy, q.z + 1.0)) {
            bad.push(format!("第 {i} 台喷涂机没接着增产剂带"));
        }
    }
    for (i, q) in l.pilers.iter().flatten().enumerate() {
        let at = |k: f64| [q.x + k * q.dx, q.y + k * q.dy, 0.0];
        let ride = on(q.chain, at(-1.0), at(0.0)) && on(q.chain, at(0.0), at(1.0));
        if !ride || item(q.chain) != Some(q.item_id) {
            bad.push(format!("第 {i} 台集装机没骑在自己那条带上"));
        }
    }
    for n in l.power.iter().flat_map(|p| &p.nodes) {
        let id = data::ItemId(l.power.as_ref().map_or(0, |p| p.item_id));
        for c in data::power_cells(id, n.x, n.y).iter() {
            if let Some(o) = held.insert(k3(c[0], c[1], 0.0), "供电设施".into()) {
                bad.push(format!("供电设施在 {c:?} 压着{o}"));
            }
        }
    }

    bad
}

/// 报的带数、高架带数、面积比真数出来的多多少：JS 有几处本来就数不准，两边差得一样就行
fn miscount(l: &Layout) -> [f64; 3] {
    let tiles: Vec<_> = l.chains.iter().map(|ch| l.chain_tiles(ch)).collect();
    let pros = l.pro_lines.as_deref().unwrap_or(&[]);
    let cells = (tiles
        .iter()
        .flat_map(|t| t.extra.iter().chain([&t.main]))
        .flatten())
    .chain(pros.iter().flat_map(|q| &q.cells));
    let (mut n, mut air) = (0.0, 0.0);
    for c in cells {
        n += 1.0;
        air += (c[2] > 0.0) as u32 as f64;
    }
    // 集装机那一格拆成两节，分流器那一格拆成进、出两节再多一节
    let fans = pros.iter().filter(|q| q.fan.is_some()).count();
    n += (l.pilers.as_ref().map_or(0, Vec::len) + 2 * fans) as f64;
    [l.belts - n, l.air_belts - air, l.area - l.width * l.height]
}

/// 一张图的代价：外框两倍，加上站到出入口的接线多长；不能用的 None
fn wired(l: &Value) -> Option<f64> {
    let num = |k| l.get(k).and_then(Value::as_num);
    let legs = l.get("legs").and_then(Value::as_arr)?;
    let stubs = legs.iter().filter_map(|q| q.get("stub")?.as_arr());
    Some(num("width")? * num("height")? * 2.0 + stubs.map(|c| c.len() as f64).sum::<f64>())
}

/// 直接改布局的函数：第 0 个参数是布局，和 JS 改完的比
fn edits(name: &str, f: impl Fn(&Call, &mut Layout)) {
    let mut t = Tally::default();
    for c in calls(name) {
        let mut l = c.layout(0);
        f(&c, &mut l);
        t.check(&c.label, c.after(0), &c.write(&l));
    }
    t.done(name);
}

#[test]
fn trim() {
    edits("trimSegmentEnds", |c, l| {
        ends::trim_segment_ends(&c.graph, l);
    });
}

#[test]
fn extend() {
    edits("extendPorts", |c, l| {
        let apply = c.opt(1, "apply").and_then(Value::as_bool).unwrap_or(true);
        let e = ends::extend_ports(&c.graph, l, apply);
        for (k, v) in [
            ("added", e.added as f64),
            ("failed", e.failed as f64),
            ("width", e.width),
            ("height", e.height),
        ] {
            let want = c.out().get(k).and_then(Value::as_num);
            assert_eq!(want, Some(v), "{}：{k}", c.label);
        }
    });
}

#[test]
fn translate() {
    edits("translateLayout", |c, l| {
        let n = |i| c.arg(i).and_then(Value::as_num).expect("平移的格数");
        coords::translate_layout(l, n(1), n(2));
    });
}

#[test]
fn crop() {
    edits("cropToContent", |c, l| coords::crop_to_content(&c.graph, l));
}

#[test]
fn warpers() {
    edits("storeWarpers", |_, l| stations::store_warpers(l));
}

#[test]
fn ground_belts() {
    edits("groundRoutes", |c, l| {
        let tax = c
            .arg(1)
            .filter(|v| v.as_obj().is_some())
            .map(|v| GroundTax::from_value(v).expect("变层税"));
        ground::ground_routes(&c.graph, l, tax.as_ref(), &[]);
    });
}

#[test]
fn rerouted() {
    edits("rerouteBelts", |c, l| {
        let o = RerouteOpts::from_value(c.opt(1, "opts").expect("重走的参数")).expect("重走的参数");
        let po = PowerOpts {
            max_width: c.opt(1, "maxWidth").and_then(Value::as_num),
            max_height: c.opt(1, "maxHeight").and_then(Value::as_num),
            ..c.opt(1, "powerOptions")
                .map(|v| PowerOpts::from_value(v).expect("供电的选项"))
                .unwrap_or_default()
        };
        let cx = Cx::default();
        let power = c
            .opt(1, "power")
            .map(|v| FromV::from_v(v, &cx).expect("哪种供电"));
        let slots = c
            .opt(1, "slots")
            .map(|v| FromV::from_v(v, &cx).expect("站的格"));
        reroute::reroute_belts(&c.graph, l, &o, power, &po, slots.as_ref());
    });
}

fn power_kind(c: &Call) -> data::rules::power::PowerType {
    let k = FromV::from_v(c.arg(1).expect("哪种供电"), &Cx::default()).expect("哪种供电");
    plan::power::power_type(k)
}

#[test]
fn placed() {
    let mut t = Tally::default();
    for c in calls("placePower") {
        // 接站之前拿搜索估的站位当站：stations 只有 x、y
        let mut v = c.arg(0).expect("有布局").clone();
        let mut hold = None;
        if let Value::Obj(m) = &mut v {
            let st = m.get("stations").and_then(Value::as_arr).unwrap_or(&[]);
            if st.first().is_some_and(|s| s.get("items").is_none()) {
                let sites = Value::Arr(st.to_vec());
                hold = Some(Vec::<Site>::from_v(&sites, &Cx::default()).expect("估的站位"));
                m.insert("stations".to_string(), Value::Arr(Vec::new()));
            }
        }
        let l = c.layout_of(&v);
        let o = c.power_opts(2);
        let p = power::place_power_with(&c.graph, &l, hold.as_deref(), power_kind(&c), &o);
        t.check(&c.label, c.out(), &c.write(&p));
    }
    t.done("placePower");
}

#[test]
fn fitted() {
    let mut t = Tally::default();
    for c in calls("fitPlacement") {
        let nodes = Vec::<Site>::from_v(c.arg(2).expect("设施位"), &Cx::default()).expect("设施位");
        let l = c.layout(0);
        let p = power::fit_placement(&c.graph, &l, power_kind(&c), &nodes, &c.power_opts(3));
        t.check(&c.label, c.out(), &p.map_or(Value::Null, |p| c.write(&p)));
    }
    t.done("fitPlacement");
}

#[test]
fn used_space() {
    let mut t = Tally::default();
    for c in calls("spaceStats") {
        t.check(
            &c.label,
            c.out(),
            &c.write(&space::space_stats(&c.graph, &c.layout(0))),
        );
    }
    t.done("spaceStats");
}

#[test]
fn delivered() {
    let mut t = Tally::default();
    for c in calls("deliveredStats") {
        let l = c.layout(0);
        let before = c
            .arg(1)
            .filter(|v| v.as_obj().is_some())
            .map(|v| c.layout_of(v));
        let s = space::delivered_stats(&c.graph, &l, before.as_ref().unwrap_or(&l));
        t.check(&c.label, c.out(), &c.write(&s));
    }
    t.done("deliveredStats");
}

fn attach_opts<'a>(
    c: &Call,
    reserve: &'a [[f64; 2]],
    avoid: &'a [AvoidStation],
    west: &'a [RealItem],
) -> stations::AttachOpts<'a> {
    let num = |k| c.opt(1, k).and_then(Value::as_num);
    let yes = |k| c.opt(1, k).and_then(Value::as_bool).unwrap_or(false);
    let cx = Cx::default();
    let slots = c.opt(1, "slots").map(|v| {
        let mut v = v.clone();
        if let Value::Obj(m) = &mut v {
            m.shift_remove("proItem");
        }
        v
    });
    stations::AttachOpts {
        kind: c
            .opt(1, "type")
            .map_or(StationType::Ils, |v| FromV::from_v(v, &cx).expect("站型")),
        stack: num("stack").unwrap_or(1.0),
        max_width: num("maxWidth"),
        max_height: num("maxHeight"),
        max_level: num("maxLevel").unwrap_or(6.0) as i32,
        site_limit: num("siteLimit").unwrap_or(10.0) as usize,
        reserve,
        reserve_item: num("reserveItem").map(|n| data::ItemId(n as u32)),
        towers: None,
        near: false,
        ring: None,
        slots: stations::Slots {
            base: slots
                .filter(|v| v.get("warper").is_some())
                .map(|v| FromV::from_v(&v, &cx).expect("站的格")),
            pro_item: c
                .opt(1, "slots")
                .and_then(|v| v.get("proItem"))
                .and_then(Value::as_num)
                .map(|n| n as u32),
        },
        split: yes("split"),
        keep: num("keep").unwrap_or(0.0) as i32,
        heur: yes("heur"),
        avoid,
        west,
        coat: None,
        shuffle: 0,
    }
}

fn list<T: FromV>(c: &Call, i: usize, key: &str) -> Vec<T> {
    c.opt(i, key)
        .map(|v| Vec::from_v(v, &Cx::default()).unwrap_or_else(|e| panic!("{key}：{e}")))
        .unwrap_or_default()
}

#[test]
fn attached() {
    let mut t = Fair::new(ATTACH);
    for c in calls("attachStations") {
        let (reserve, avoid, west) = (
            list::<[f64; 2]>(&c, 1, "reserve"),
            list::<AvoidStation>(&c, 1, "avoid"),
            list::<RealItem>(&c, 1, "west"),
        );
        let o = attach_opts(&c, &reserve, &avoid, &west);
        let mut stuck = c.opt(1, "fail").map(|f| stations::Stuck {
            levels: f.get("levels").and_then(Value::as_num).unwrap_or(3.0) as i32,
            wired: false,
        });
        let l = attach::attach_stations(&c.graph, &c.layout(0), &o, stuck.as_mut());
        let got = l.map_or(Value::Null, |l| c.write(&l));
        t.check(&c, c.out(), &got, wired);
        // 接不上时报的头顶占没占：做成没做成都要一样，点名少做成的那几份除外
        if let Some(s) = stuck {
            let want = c.after(1).get("fail").and_then(|f| f.get("wired"));
            let want = want.and_then(Value::as_bool).unwrap_or(false);
            let name = c.name();
            let named = ATTACH.lost.iter().any(|n| mark(n) == mark(&name));
            if want != s.wired && !named {
                t.bad
                    .push(format!("{name}：头顶占没占，JS {want}，Rust {}", s.wired));
            }
        }
    }
    t.done("attachStations");
}

#[test]
fn cleared() {
    let mut t = Fair::new(CLEAR);
    for c in calls("clearStubs") {
        let cx = Cx::default();
        let nodes = Vec::<Site>::from_v(c.arg(1).expect("设施位"), &cx).expect("设施位");
        let num = |k| c.opt(2, k).and_then(Value::as_num);
        let o = stations::ClearOpts {
            fence: false,
            kind: FromV::from_v(c.opt(2, "type").expect("哪种供电"), &cx).expect("哪种供电"),
            item_id: data::ItemId(num("itemId").expect("设施") as u32),
            keep: num("keep").unwrap_or(3.0) as usize,
            max_level: num("maxLevel").unwrap_or(6.0) as i32,
            max_width: num("maxWidth"),
            max_height: num("maxHeight"),
        };
        let got = stations::clear_stubs(&c.graph, &c.layout(0), &nodes, &o, &[]);
        let one = |k: &str, v: Value| Value::Obj([(k.to_string(), v)].into_iter().collect());
        let got = match got {
            None => Value::Null,
            Some(stations::Cleared::Failed(i)) => one("failed", Value::Num(i as f64)),
            Some(stations::Cleared::Layout(l)) => one("layout", c.write(&*l)),
        };
        t.check(&c, c.out(), &got, |v| wired(v.get("layout")?));
    }
    t.done("clearStubs");
}

/// 物品的名字（页面上由 JS 随活带过来）
fn names() -> addons::Names {
    let data = data::GameData::vanilla();
    let all = data
        .items()
        .map(|i| (RealItem(i.id.0), i.name.clone()))
        .collect();
    addons::Names(all)
}

fn ctx_of(c: &Call, v: &Value) -> FinishCtx {
    let ctx = FinishCtx::from_value(v).unwrap_or_else(|e| panic!("{}：{e}", c.label));
    FinishCtx {
        names: names(),
        ..ctx
    }
}

#[test]
fn added() {
    let all = names();
    let mut t = Fair::new(ADDONS);
    for c in &calls("addAddons") {
        let l = &mut c.layout(0);
        let ctx = ctx_of(c, c.rec.get("ctx").expect("记了 ctx"));
        let num = |k| c.opt(1, k).and_then(Value::as_num);
        let yes = |k| c.opt(1, k).and_then(Value::as_bool);
        let (items, to) = (
            list::<ItemKey>(c, 1, "sprayItems"),
            list::<String>(c, 1, "sprayTo"),
        );
        let po = c
            .opt(1, "powerOptions")
            .map(|v| PowerOpts::from_value(v).expect("供电的选项"))
            .unwrap_or_default();
        let later = |l: &mut Layout| {
            hold_power(&c.graph, l, ctx.power.expect("要供电"), &power_opts(&ctx));
        };
        let o = addons::AddonOpts {
            keep_warper: yes("keepWarper").unwrap_or(false),
            spray: num("spray").unwrap_or(0.0) as u32,
            spray_items: &items,
            spray_to: &to,
            coater_ew: num("coaterEw"),
            pile: yes("pile").unwrap_or(false),
            stack_cap: num("stackCap").unwrap_or(0.0),
            sorter_stack: num("sorterStack").unwrap_or(1.0),
            power_options: &po,
            room: yes("room").unwrap_or(true),
            room_reserve: c.opt(1, "roomReserve").is_some().then_some(&later),
            inside: yes("inside").unwrap_or(false),
            rows: None,
            joined: &[],
            plan: 0,
            line_cap: f64::INFINITY,
            tidy: plan::finish::path::Tidy::OFF,
            pins: &[],
            fan: false,
            names: &all,
        };
        addons::add_addons(&c.graph, l, &o);
        // 有一处喷不上就算没做成
        t.check(c, c.after(0), &c.write(l), |v| {
            let num = |k| v.get(k).and_then(Value::as_num);
            let line = |q: &Value| Some(q.get("cells")?.as_arr()?.len() as f64);
            let pro = v.get("proLines").and_then(Value::as_arr).unwrap_or(&[]);
            let area = num("width")? * num("height")?;
            (num("sprayMissed") == Some(0.0))
                .then(|| area * 2.0 + pro.iter().filter_map(line).sum::<f64>())
        });
    }
    t.done("addAddons");
}

#[test]
fn finished() {
    let mut t = Fair::new(FINISH);
    for c in calls("finishOne") {
        let ctx = ctx_of(&c, c.arg(1).expect("有 ctx"));
        let cand = c.arg(0).and_then(|v| v.get("layout")).expect("有布局");
        let got = finish_one(&c.graph, &c.layout_of(cand), &ctx);
        let obj = |v: Vec<(&str, Value)>| {
            Value::Obj(v.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
        };
        let got = match got {
            FinishOut::None => Value::Null,
            FinishOut::AttachRetry => obj(vec![("attachRetry", Value::Bool(true))]),
            FinishOut::Done(f) => {
                let mut v = vec![("layout", c.write(&f.layout))];
                if let Some((l, other)) = &f.pre {
                    let pre = vec![("layout", c.write(l)), ("other", Value::Num(*other))];
                    v.push(("pre", obj(pre)));
                }
                obj(v)
            }
        };
        t.check(&c, c.out(), &got, |v| {
            let l = v.get("layout")?;
            l.get("feasible")?.as_bool()?.then_some(())?;
            l.get("finalCost")?.as_num()
        });
    }
    t.done("finishOne");
}

#[test]
fn finished_tail() {
    edits("finishTail", |c, l| {
        let ctx = ctx_of(c, c.arg(1).expect("有 ctx"));
        let other = c.arg(2).and_then(Value::as_num).expect("有 other");
        finish_tail(&c.graph, l, &ctx, other);
    });
}
