//! powerholes.rs（src/plan/layout/powerholes.js）对拍 JS：tools/rust/capture-score.mjs 在 route() 里抓的 powerHoles 的每一次调用
//! （out/rust-golden/calls/powerholes/：em90ss 600 个排法开挖空位，另有换了 ew、跨线、限宽、覆盖半径、纬度区、竖排、靠左侧站的线）。
//! 第 0 个参数是第一遍的布局，只记了 powerHoles 读的几项（rows、pos、rowCy、width、height、powerPlan）；返回的空位计划逐位比
use golden::fast::IndexMap;
use golden::{Opts, Value};
use model::conv::{Cx, FromV, ToV};
use model::layout::{HolePlan, Lonely, Pos, PowerPlan};
use model::options::Opt;
use model::Graph;
use plan::powerholes::{power_holes, PowerHolesInput};

const SCRIPT: &str = "tools/rust/capture-score.mjs";
const FN_DIR: &str = "plan_layout_powerholes.js_powerHoles";

fn read_lines(path: &std::path::Path) -> Vec<Value> {
    let text = std::fs::read_to_string(path)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：重跑 node {SCRIPT}", path.display()));
    text.lines()
        .filter(|l| !l.is_empty())
        .map(|l| golden::parse(l).unwrap_or_else(|e| panic!("{}：{e}", path.display())))
        .collect()
}

fn field<'v>(l: &'v Value, k: &str) -> &'v Value {
    l.get(k).unwrap_or_else(|| panic!("布局缺 {k}"))
}

fn read<T: FromV>(v: &Value, cx: &Cx, what: &str) -> T {
    T::from_v(v, cx).unwrap_or_else(|e| panic!("{what} 读不成 model：{e}"))
}

#[test]
fn power_holes_same_as_js() {
    let dir = golden::require("calls/powerholes", SCRIPT);
    let cases = golden::load(&dir.join("cases.json"));
    let lines = cases
        .get("lines")
        .and_then(Value::as_obj)
        .expect("powerholes/cases.json 没有 lines");
    let (mut n, mut nbad, mut holes, mut shifted, mut ellipse) = (0, 0, 0, 0, 0);
    let mut bad: Vec<String> = Vec::new();
    for (line, ix) in lines {
        let base = ix.get("base").and_then(Value::as_str).expect("base");
        let p = golden::route::dir().join(base).join("graph.json");
        let graph = Graph::from_v(&golden::load(&p), &Cx::default())
            .unwrap_or_else(|e| panic!("{}：{e}", p.display()));
        let cx = graph.cx();
        let recs = read_lines(&dir.join(FN_DIR).join(format!("{line}.jsonl")));
        let want_rows = ix.get("rows").and_then(Value::as_num).expect("rows") as usize;
        assert_eq!(recs.len(), want_rows, "{line}：记录数和 cases.json 对不上");
        for rec in &recs {
            let label = || {
                format!(
                    "{line} {}",
                    rec.get("meta").map(golden::to_text).unwrap_or_default()
                )
            };
            let args = rec.get("in").and_then(Value::as_arr).expect("in");
            let l = &args[0];
            let rows: Vec<Vec<String>> = read(field(l, "rows"), &cx, "rows");
            let pos: IndexMap<String, Pos> = read(field(l, "pos"), &cx, "pos");
            let row_cy: Vec<f64> = read(field(l, "rowCy"), &cx, "rowCy");
            let width: f64 = read(field(l, "width"), &cx, "width");
            let height: f64 = read(field(l, "height"), &cx, "height");
            let plan: Option<PowerPlan> = match field(l, "powerPlan") {
                Value::Null => None,
                v => Some(read(v, &cx, "powerPlan")),
            };
            let lonely: &[Lonely] = plan.as_ref().map_or(&[][..], |p| p.lonely.as_slice());
            let opt: Opt = read(&args[1], &cx, "opt");
            let input = PowerHolesInput {
                rows: &rows,
                pos: (&pos).into(),
                row_cy: &row_cy,
                width,
                height,
                lonely,
            };
            let got =
                power_holes(&graph, &input, &opt).unwrap_or_else(|e| panic!("{}：{e}", label()));
            let want = rec.get("out").expect("out");
            n += 1;
            holes += got.len();
            shifted += got.iter().filter(|h: &&HolePlan| h.shift > 0.0).count();
            if opt.power_options.get("ew").is_some() || opt.power_options.get("zone").is_some() {
                ellipse += 1;
            }
            let got_v = Value::Arr(got.iter().map(|h| h.to_v(&cx)).collect());
            let r = golden::diff(want, &got_v, &Opts::default().max(5));
            if !r.same() {
                nbad += 1;
                if bad.len() < 8 {
                    bad.push(format!("{}：{}", label(), r.text()));
                }
            }
        }
        println!("{line:<14} {} 次", recs.len());
    }
    println!("powerHoles {n} 次，挖了 {holes} 个空位（{shifted} 个挪了工厂），按椭圆覆盖的 {ellipse} 次；{nbad} 次不一样");
    assert!(
        n >= 200 && holes >= 300 && shifted >= 200 && ellipse >= 30,
        "比得太少（{n} 次、{holes} 个空位、{shifted} 个挪了工厂、{ellipse} 次椭圆）：重跑 node {SCRIPT}"
    );
    assert!(bad.is_empty(), "{nbad} 次不一样：\n{}", bad.join("\n"));
}
