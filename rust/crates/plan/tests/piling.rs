//! plan/piling.js 对 JS：每个导出的密集直接调用（dump-misc.mjs），加上 route() 里抓的 productCap、pileCapOf、pileReach
//! （belts.js 调，capture-misc.mjs 的几条线开了 pileModel、sorterStack、关了集装机）
mod common;

use common::*;
use golden::Value;
use plan::piling::*;

fn cargo(v: &Value) -> Cargo {
    let a = v.as_arr().expect("货物要是数组");
    assert_eq!(a.len(), 5, "货物是 5 个数");
    std::array::from_fn(|i| num(&a[i]))
}

#[test]
fn every_export_covered() {
    let tested = [
        "STACK_AT",
        "itemsOf",
        "pileCapOf",
        "pileOnce",
        "pileReach",
        "productCap",
        "slotsOf",
        "takeItems",
    ];
    let missing: Vec<String> = exports("plan/piling.js")
        .into_iter()
        .filter(|e| !tested.contains(&e.as_str()))
        .collect();
    assert!(missing.is_empty(), "piling.js 有没对拍的导出：{missing:?}");
    let c = consts();
    let want = c
        .get("consts")
        .and_then(|x| x.get("plan/piling.js"))
        .and_then(|x| x.get("STACK_AT"))
        .expect("STACK_AT");
    let mut t = Tally::default();
    t.check(|| "STACK_AT".into(), want, &Value::Num(STACK_AT));
    t.finish("STACK_AT", 1, DIRECT);
}

#[test]
fn cargo_model_same_as_js() {
    let mut t = Tally::default();
    for v in direct_calls("slotsOf") {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(slots_of(&cargo(arg(&v, 0)))),
        );
    }
    t.finish("slotsOf", 500, DIRECT);

    let mut t = Tally::default();
    for v in direct_calls("itemsOf") {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(items_of(&cargo(arg(&v, 0)))),
        );
    }
    t.finish("itemsOf", 500, DIRECT);

    // pileOnce：fresh 不给是 Infinity；不改参数
    let mut t = Tally::default();
    for v in direct_calls("pileOnce") {
        let c = cargo(arg(&v, 0));
        let fresh = opt_num(arg(&v, 2)).unwrap_or(f64::INFINITY);
        t.check(
            || golden::to_text(&v),
            out(&v),
            &nums(pile_once(&c, num(arg(&v, 1)), fresh)),
        );
        assert!(v.get("after").is_none(), "pileOnce 改了参数");
    }
    t.finish("pileOnce", 2500, DIRECT);

    // takeItems：原地改 c、返回 c
    let mut t = Tally::default();
    for v in direct_calls("takeItems") {
        let mut c = cargo(arg(&v, 0));
        take_items(&mut c, num(arg(&v, 1)));
        t.check(
            || format!("{}（改后）", golden::to_text(&v)),
            after(&v, 0),
            &nums(c),
        );
        t.check(
            || format!("{}（返回）", golden::to_text(&v)),
            out(&v),
            &nums(c),
        );
    }
    t.finish("takeItems", 3000, DIRECT);
}

#[test]
fn caps_same_as_js() {
    let route = |name: &str| {
        route_calls(name)
            .into_iter()
            .flat_map(|(_, c)| c)
            .collect::<Vec<_>>()
    };
    let mut t = Tally::default();
    for v in direct_calls("pileReach")
        .into_iter()
        .chain(route("plan_piling.js_pileReach"))
    {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(pile_reach(num(arg(&v, 0)), num(arg(&v, 1)))),
        );
    }
    t.finish("pileReach", 140, CAPTURE);

    let mut t = Tally::default();
    for v in direct_calls("pileCapOf")
        .into_iter()
        .chain(route("plan_piling.js_pileCapOf"))
    {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(pile_cap_of(num(arg(&v, 0)), opt_num(arg(&v, 1)))),
        );
    }
    t.finish("pileCapOf", 500, CAPTURE);

    let mut t = Tally::default();
    for v in direct_calls("productCap")
        .into_iter()
        .chain(route("plan_piling.js_productCap"))
    {
        let pilers = arg(&v, 3).as_bool().expect("pilers 是布尔");
        let got = product_cap(
            num(arg(&v, 0)),
            num(arg(&v, 1)),
            num(arg(&v, 2)),
            pilers,
            opt_num(arg(&v, 4)),
        );
        t.check(|| golden::to_text(&v), out(&v), &Value::Num(got));
    }
    t.finish("productCap", 1000, CAPTURE);
}
