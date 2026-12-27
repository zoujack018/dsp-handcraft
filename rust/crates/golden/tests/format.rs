//! 格式本身：数照 JS 写、标签读写、比的规矩。不要标准答案目录
use golden::{diff, js_num, parse, to_text, Opts, Value};

/// node 里 String(x) 的结果（2026/12/10 用 node 26 量的）
#[test]
fn js_num_like_v8() {
    let cases: &[(f64, &str)] = &[
        (0.1, "0.1"),
        (0.1 + 0.2, "0.30000000000000004"),
        (1e21, "1e+21"),
        (1e20, "100000000000000000000"),
        (123456789012345680000.0, "123456789012345680000"),
        (1e-7, "1e-7"),
        (1.5e-7, "1.5e-7"),
        (0.000001, "0.000001"),
        (0.0000015, "0.0000015"),
        (5e-324, "5e-324"),
        (1.7976931348623157e308, "1.7976931348623157e+308"),
        (9007199254740992.0, "9007199254740992"),
        (9007199254740994.0, "9007199254740994"),
        (100.0, "100"),
        (1234.5678, "1234.5678"),
        (-0.5, "-0.5"),
        (-1e-7, "-1e-7"),
        (1.0 / 3.0, "0.3333333333333333"),
        (2.0 / 3.0, "0.6666666666666666"),
        (0.284, "0.284"),
        (1e100, "1e+100"),
        (4.35e-10, "4.35e-10"),
        (123e18, "123000000000000000000"),
        (999999999999999900000.0, "999999999999999900000"),
        (99999999999999980000.0, "99999999999999980000"),
        (1.1754943508222875e-38, "1.1754943508222875e-38"),
        (3.4028234663852886e38, "3.4028234663852886e+38"),
        (-1.23456789e-15, "-1.23456789e-15"),
        (0.0, "0"),
        (-0.0, "0"),
        (f64::NAN, "NaN"),
        (f64::INFINITY, "Infinity"),
        (f64::NEG_INFINITY, "-Infinity"),
    ];
    for &(x, want) in cases {
        assert_eq!(js_num(x), want, "{x:e}");
    }
}

#[test]
fn tags_roundtrip() {
    let text = r#"{"a":{"$undef":1},"b":[{"$num":"-0"},{"$num":"NaN"},{"$num":"Infinity"},{"$num":"-Infinity"},1.5,-2,1e+21],"m":{"$map":[[1201,"x"],["g3",{"$group":"g3"}]]},"s":{"$set":[1,"a"]},"t":{"$typed":["Int32Array",[1,-2,{"$num":"-0"}]]},"f":{"$fn":"rejectFloor"},"$$k":{"$$map":2},"esc":"引号\"反斜杠\\换行\n\u0001"}"#;
    let v = parse(text).unwrap();
    assert_eq!(to_text(&v), text);
    // 以 $ 开头的真键去掉一个 $
    let o = v.as_obj().unwrap();
    assert!(o.contains_key("$k"));
    assert!(o["$k"].as_obj().unwrap().contains_key("$map"));
    match v.at(".b[0]") {
        Some(Value::Num(x)) => assert!(*x == 0.0 && x.is_sign_negative()),
        other => panic!("{other:?}"),
    }
    assert!(matches!(v.at(r#".m{"g3"}"#), Some(Value::Group(g)) if g == "g3"));
    assert!(matches!(v.at(".m{1201}"), Some(Value::Str(s)) if s == "x"));
    // 不认识的标签报错
    assert!(parse(r#"{"$what":1}"#).is_err());
    assert!(parse(r#"{"a":{"$num":"1"}}"#).is_err());
}

#[test]
fn diff_rules() {
    let p = |t: &str| parse(t).unwrap();
    let same = |a: &Value, b: &Value| diff(a, b, &Opts::default()).same();
    // 数按位：-0 和 0 不一样，NaN 和 NaN 一样
    assert!(!same(&p(r#"[0]"#), &p(r#"[{"$num":"-0"}]"#)));
    assert!(same(&p(r#"[{"$num":"NaN"}]"#), &p(r#"[{"$num":"NaN"}]"#)));
    // undefined 和没有这个键不一样，和 null 也不一样
    assert!(!same(&p(r#"{"a":{"$undef":1}}"#), &p(r#"{}"#)));
    assert!(!same(&p(r#"{"a":{"$undef":1}}"#), &p(r#"{"a":null}"#)));
    // 读进来的对象比键的先后；有一边是记录时不比
    let ab = p(r#"{"a":1,"b":2}"#);
    let ba = p(r#"{"b":2,"a":1}"#);
    let r = diff(&ab, &ba, &Opts::default());
    assert_eq!(r.total, 1);
    assert!(r.diffs[0].what.contains("先后"), "{}", r.text());
    let rec = match &ba {
        Value::Obj(m) => Value::Rec(m.clone()),
        _ => unreachable!(),
    };
    assert!(same(&ab, &rec));
    // Map 按先后、键的类型算数
    assert!(!same(
        &p(r#"{"$map":[[1,"a"],[2,"b"]]}"#),
        &p(r#"{"$map":[[2,"b"],[1,"a"]]}"#)
    ));
    assert!(!same(
        &p(r#"{"$map":[[1,"a"]]}"#),
        &p(r#"{"$map":[["1","a"]]}"#)
    ));
    // 路径和忽略表
    let a = p(
        r#"{"legs":[{"road":"ring","level":1},{"road":"local","level":2}],"pos":{"$map":[["g3",{"x0":1}]]}}"#,
    );
    let b = p(
        r#"{"legs":[{"road":"trunk","level":1},{"road":"local","level":3}],"pos":{"$map":[["g3",{"x0":2}]]}}"#,
    );
    let r = diff(&a, &b, &Opts::default());
    assert_eq!(r.total, 3);
    let paths: Vec<&str> = r.diffs.iter().map(|d| d.path.as_str()).collect();
    assert_eq!(
        paths,
        ["$.legs[0].road", "$.legs[1].level", r#"$.pos{"g3"}.x0"#]
    );
    assert_eq!(
        diff(&a, &b, &Opts::default().ignore("$.legs[*].road")).total,
        2
    );
    assert_eq!(
        diff(
            &a,
            &b,
            &Opts::default().ignore("$.legs").ignore(r#"$.pos{"g3"}"#)
        )
        .total,
        0
    );
    assert_eq!(diff(&a, &b, &Opts::default().max(1)).diffs.len(), 1);
}

/// 找不到标准答案时报清楚该跑哪个脚本，不能悄悄算通过
#[test]
#[should_panic(expected = "node tools/rust/no-such-dump.mjs")]
fn missing_golden_says_which_script() {
    golden::require("no-such-dump", "tools/rust/no-such-dump.mjs");
}
