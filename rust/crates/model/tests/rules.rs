//! 换算的规矩：Dict 的键照 JS 排、不认识的键报错、undefined / null / 没有分得开、往返的比较真能抓到改动
use golden::{parse, Opts, Value};
use model::conv::{from_value, to_value, Cx, Dict, FromV, ToV};
use model::dump::CaseData;
use model::graph::Group;
use model::layout::{Leg, Pos};

#[test]
fn dict_keys_like_js() {
    // JS：像数组下标的键按数排在最前，其余按插入的先后；改值不挪位置
    let mut d = Dict::new();
    for (k, v) in [
        ("b", 1.0),
        ("7", 2.0),
        ("-1", 3.0),
        ("1", 4.0),
        ("a", 5.0),
        ("10", 6.0),
        ("01", 7.0),
    ] {
        d.insert(k, v);
    }
    d.insert("b", 8.0);
    let keys: Vec<&str> = d.keys().map(String::as_str).collect();
    assert_eq!(keys, ["1", "7", "10", "b", "-1", "a", "01"]);
    assert_eq!(d.get("b"), Some(&8.0));
    d.remove("7");
    assert_eq!(
        d.keys().map(String::as_str).collect::<Vec<_>>(),
        ["1", "10", "b", "-1", "a", "01"]
    );
    // 读进来的先后不合 JS 的规矩就报错
    assert!(from_value::<Dict<f64>>(&parse(r#"{"a":1,"0":2}"#).unwrap()).is_err());
    assert!(from_value::<Dict<f64>>(&parse(r#"{"2":1,"1":2}"#).unwrap()).is_err());
    assert!(from_value::<Dict<f64>>(&parse(r#"{"0":1,"1":2,"-1":3}"#).unwrap()).is_ok());
}

#[test]
fn unknown_and_missing_keys_fail() {
    let cx = Cx::default();
    let link = r#"{"itemId":1101,"kind":"link","from":0,"xv":3,"rate":60,"id":1,"cells":[[3,1,1]],"to":2,"shadow":[],"level":1,"road":"ring"}"#;
    let leg = Leg::from_v(&parse(link).unwrap(), &cx).unwrap();
    assert_eq!(golden::to_text(&leg.to_v(&cx)), link);
    // 多出来的键（比如后处理才加的 post）不能悄悄丢掉
    let e = Leg::from_v(
        &parse(&link.replace(r#""road":"ring""#, r#""road":"ring","post":[]"#)).unwrap(),
        &cx,
    )
    .unwrap_err();
    assert!(e.to_string().contains("post"), "{e}");
    // 缺键、种类不对
    assert!(Leg::from_v(&parse(&link.replace(r#","level":1"#, "")).unwrap(), &cx).is_err());
    assert!(Leg::from_v(
        &parse(&link.replace(r#""road":"ring""#, r#""road":"highway""#)).unwrap(),
        &cx
    )
    .is_err());
    // 下标一类的字段不收小数、负数、-0
    assert!(Leg::from_v(
        &parse(&link.replace(r#""id":1"#, r#""id":1.5"#)).unwrap(),
        &cx
    )
    .is_err());
    assert!(Leg::from_v(
        &parse(&link.replace(r#""id":1"#, r#""id":{"$num":"-0"}"#)).unwrap(),
        &cx
    )
    .is_err());
}

#[test]
fn undefined_null_absent_are_different() {
    let dir = golden::route::dir();
    let graph = golden::load(&dir.join("gm30t/graph.json"));
    let g0 = graph.get("groups").and_then(Value::as_arr).unwrap()[0].clone();
    let cx = Cx::default();
    let group = Group::from_v(&g0, &cx).unwrap();
    assert_eq!(
        group.collider_shift, None,
        "g0 的 colliderShift 是 undefined"
    );
    let back = group.to_v(&cx);
    assert!(matches!(back.get("colliderShift"), Some(Value::Undef)));
    // 没有这个键、或者是 null：都不收（这个键在 JS 里一直有、值是 undefined 或 [dx, dy]）
    let Value::Obj(mut m) = g0 else { panic!() };
    m.insert("colliderShift".into(), Value::Null);
    assert!(Group::from_v(&Value::Obj(m.clone()), &cx).is_err());
    m.shift_remove("colliderShift");
    assert!(Group::from_v(&Value::Obj(m), &cx).is_err());
}

/// 往返的比较有用：model 里改一点，写回去就和标准答案对不上，而且报得出在哪
#[test]
fn roundtrip_check_catches_changes() {
    let case = golden::route::cases()
        .into_iter()
        .find(|c| c.name == "gm30t")
        .expect("清单里有 gm30t");
    let data = CaseData::load(&case);
    let file = &case.route_files()[0];
    let v = golden::load(file);
    let cx = data.graph.cx();
    let doc = data.route_doc(file);
    let want = v.get("layout").unwrap();
    let same = |l: &model::Layout| golden::diff(want, &l.to_v(&cx), &Opts::default());
    assert!(same(&doc.layout).same());
    // 一个格子的 z 差一点点
    let mut l = doc.layout.clone();
    l.legs[0].cells[0][2] += 1e-12;
    let r = same(&l);
    assert_eq!(r.total, 1);
    assert_eq!(r.diffs[0].path, "$.legs[0].cells[0][2]");
    // 0 换成 -0
    let mut l = doc.layout.clone();
    let i = l
        .segments
        .iter()
        .position(|s| s.a == 0.0)
        .expect("有 a 是 0 的段");
    l.segments[i].a = -0.0;
    assert_eq!(same(&l).diffs[0].path, format!("$.segments[{i}].a"));
    // 键在不在：加一个 broken
    let mut l = doc.layout.clone();
    let i = l.legs.iter().position(|g| g.broken.is_none()).unwrap();
    l.legs[i].broken = Some(true);
    assert!(
        same(&l).diffs[0].what.contains("多了"),
        "{}",
        same(&l).text()
    );
    // Map 的先后（pos 按块排进去的先后）
    let mut l = doc.layout.clone();
    l.pos.swap_indices(0, 1);
    assert!(!same(&l).same());
    // Dict 的先后（pads、blocks 的键按 JS 对象的先后）
    let mut l = doc.layout.clone();
    let mut blocks = l.blocks.clone().unwrap();
    let first = blocks.keys().next().unwrap().clone();
    let b = blocks.remove(&first).unwrap();
    blocks.insert(first, b);
    l.blocks = Some(blocks);
    assert!(
        same(&l).diffs.iter().any(|d| d.what.contains("先后")),
        "{}",
        same(&l).text()
    );
    // 组引用换成别的组
    let mut l = doc.layout.clone();
    let p: &mut Pos = l.pos.values_mut().next().unwrap();
    p.g = model::GroupIdx((p.g.0 + 1) % data.graph.groups.len() as u32);
    assert!(same(&l).diffs[0].path.ends_with(".g"));
    // 没 graph 时读不了组引用
    assert!(model::Layout::from_v(want, &Cx::default()).is_err());
    let _ = to_value(&doc.state);
}
