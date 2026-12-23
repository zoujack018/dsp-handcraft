//! 后处理（src/finish/）对拍 JS。标准答案是 tools/rust/capture-finish.mjs 抓的 out/rust-golden/calls/finish/（没有就报该跑哪个脚本）：
//! 每个函数每次调用一行，写着调用之前、之后的参数和返回值。这里从「之前」建布局、跑 Rust，和「之后」逐位比。
//! 只许这几样不一样：重走线的几个用时（Rust 里记 0）。
//! 只比一条线：FINISH_CASE=green cargo test …
use golden::{Opts, Value};
use model::conv::{Cx, FromV, ToV};
use model::graph::Group;
use model::ids::{ItemKey, RealItem};
use model::layout::{Layout, Site};
use model::options::{AvoidStation, StationType};
use model::Graph;
use plan::finish::ctx::{group_ids, groups_graph};
use plan::finish::ground::GroundTax;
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
    let mut t = Tally::default();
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
        t.check(&c.label, c.out(), &l.map_or(Value::Null, |l| c.write(&l)));
        if let Some(s) = stuck {
            let want = c.after(1).get("fail").and_then(|f| f.get("wired"));
            assert_eq!(
                want.and_then(Value::as_bool).unwrap_or(false),
                s.wired,
                "{}：头顶占没占",
                c.label
            );
        }
    }
    t.done("attachStations");
}

#[test]
fn cleared() {
    let mut t = Tally::default();
    for c in calls("clearStubs") {
        let cx = Cx::default();
        let nodes = Vec::<Site>::from_v(c.arg(1).expect("设施位"), &cx).expect("设施位");
        let num = |k| c.opt(2, k).and_then(Value::as_num);
        let o = stations::ClearOpts {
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
        t.check(&c.label, c.out(), &got);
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
    edits("addAddons", |c, l| {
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
            plan: 0,
            line_cap: f64::INFINITY,
            tidy: plan::finish::path::Tidy::OFF,
            pins: &[],
            names: &all,
        };
        addons::add_addons(&c.graph, l, &o);
    });
}

#[test]
fn finished() {
    let mut t = Tally::default();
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
        t.check(&c.label, c.out(), &got);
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
