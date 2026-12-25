//! 分拣器没事就睡，等人来叫；叫早了不要紧，叫晚了结果就变。随机搭的小网络各跑两遍：照常睡、每帧都看一眼，
//! 每一叠是几时从哪条带送走的都要一样。
use flow::{run_exits, Net, Order};

struct Rng(u64);
impl Rng {
    fn below(&mut self, n: i32) -> i32 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((self.0 >> 33) % n as u64) as i32
    }
    fn one<T: Copy>(&mut self, list: &[T]) -> T {
        list[self.below(list.len() as i32) as usize]
    }
}

/// 随机搭一个：原料带 → 第一排工厂 → 中间带 → 第二排工厂 → 成品带，混带、集装、喷涂、叠着的研究站都掺一点。
/// 返回网络、怎么跑（JSON）
fn draw(r: &mut Rng) -> (String, String) {
    // 四张里一张全用满级的集装分拣器：一帧里又拿又放，放不下时还接着拿
    let top = r.below(4) == 0;
    let speed: Vec<i32> = (0..4).map(|_| r.one(&[1, 2, 5])).collect();
    let len: Vec<i32> = (0..4).map(|_| 21 * (12 + r.below(50))).collect();
    let mut belts: Vec<String> = (0..4)
        .map(|k| format!("[{},{}]", len[k], speed[k]))
        .collect();
    let (mut facs, mut arms) = (Vec::new(), Vec::new());
    let spot = |r: &mut Rng, k: usize| 21 * r.below(len[k] / 21) + 10;
    let mut arm = |r: &mut Rng, from: String, to: String, filter: i32| {
        let big = top || r.below(3) == 0;
        let trip = if big {
            100_000
        } else {
            r.one(&[100_000, 200_000, 400_000])
        };
        arms.push(format!(
            r#"{{"from":[{from}],"to":[{to}],"trip":{trip},"big":{big},"filter":{filter}}}"#
        ));
    };
    // 第一排：1 做成 2，有的顺带出 4；第二排：2 和 3 做成 5。带 0 走 1，带 1 走 2 和 4，带 2 走 5，带 3 走 3（有的并进带 0 混着走）
    let mixed = r.below(2) == 0;
    let labs = r.below(3) == 0;
    let (one, two) = (2 + r.below(5), 1 + r.below(4));
    let mut n = 0;
    for _ in 0..one {
        let side = if r.below(4) == 0 { ",[4,1]" } else { "" };
        facs.push(format!(
            r#"{{"lab":false,"kind":5,"spend":{},"speed":{},"extra":{},"up":-1,"takes":[[1,{}]],"gives":[[2,{}]{side}]}}"#,
            r.one(&[600_000, 1_200_000, 3_600_000]),
            r.one(&[7_500, 10_000, 20_000]),
            r.below(2) == 0,
            1 + r.below(3),
            1 + r.below(2),
        ));
        for _ in 0..1 + r.below(2) {
            let at = spot(r, 0);
            let filter = r.one(&[0, 1]);
            arm(r, format!("0,{at}"), format!("{n}"), filter);
            let at = spot(r, 1);
            arm(r, format!("{n}"), format!("1,{at}"), 0);
        }
        n += 1;
    }
    for _ in 0..two {
        let up = if labs { n + 1 } else { -1 };
        let make = |up: i32| {
            format!(
                r#"{{"lab":{labs},"kind":5,"spend":1800000,"speed":10000,"extra":false,"up":{up},"takes":[[2,2],[3,1]],"gives":[[5,1]]}}"#
            )
        };
        facs.push(make(up));
        if labs {
            facs.push(make(-1));
        }
        for from in [1, if mixed { 0 } else { 3 }] {
            for _ in 0..1 + r.below(2) {
                let at = spot(r, from);
                let filter = r.one(&[0, if from == 1 { 2 } else { 3 }]);
                arm(r, format!("{from},{at}"), format!("{n}"), filter);
            }
        }
        let at = spot(r, 2);
        arm(r, format!("{n}"), format!("2,{at}"), 0);
        n += if labs { 2 } else { 1 };
    }
    let mut heads = vec![
        format!(
            r#"{{"k":0,"item":1,"station":true,"stack":{},"need":0}}"#,
            r.one(&[0, 1, 4])
        ),
        format!(
            r#"{{"k":3,"item":3,"station":false,"stack":0,"need":{}}}"#,
            60 + r.below(3000)
        ),
    ];
    let mut tails = vec![
        r#"{"k":2,"to":[],"shared":false,"only":[5],"pass":false}"#.to_string(),
        format!(
            r#"{{"k":1,"to":[],"shared":{},"pass":false}}"#,
            r.below(3) == 0
        ),
    ];
    if mixed {
        let at = spot(r, 0);
        tails.push(format!(
            r#"{{"k":3,"to":[0,{at}],"shared":false,"pass":false}}"#
        ));
    }
    // 料带有的一路通到底（用不完的送走），有的走到头堵着
    if r.below(3) > 0 {
        tails.push(r#"{"k":0,"to":[],"shared":false,"pass":false}"#.to_string());
    }
    let mut pilers = Vec::new();
    if r.below(2) == 0 {
        // 中间带的尾巴接一台集装机，出来的那条第二排接着取
        let (k, n) = (belts.len(), 21 * (10 + r.below(30)));
        belts.push(format!("[{n},{}]", speed[1]));
        pilers.push(format!(r#"{{"from":1,"to":{k}}}"#));
        tails[1] = format!(
            r#"{{"k":{k},"to":[],"shared":{},"pass":false}}"#,
            r.below(2) == 0
        );
        for f in 0..facs.len() {
            if facs[f].contains("[3,1]") && r.below(3) > 0 {
                let at = 21 * (1 + r.below(n / 21 - 2)) + 10;
                arms.push(format!(
                    r#"{{"from":[{k},{at}],"to":[{f}],"trip":100000,"big":{},"filter":0}}"#,
                    top || r.below(3) == 0
                ));
            }
        }
    }
    if r.below(2) == 0 {
        // 成品带后面接一台集装机，再接一段带子送走
        let k = belts.len();
        belts.push(format!("[{},{}]", 21 * 8, speed[2]));
        pilers.push(format!(r#"{{"from":2,"to":{k}}}"#));
        tails[0] = format!(r#"{{"k":{k},"to":[],"shared":false,"only":[5],"pass":false}}"#);
    }
    let mut coats = Vec::new();
    if r.below(2) == 0 {
        let k = belts.len();
        belts.push(format!("[{},1]", 21 * 5));
        if r.below(2) == 0 {
            heads.push(format!(
                r#"{{"k":{k},"item":1143,"station":true,"stack":1,"need":0}}"#
            ));
        } else {
            // 增产剂图里自己做：喷得慢，那条短带很快堵上，放货的分拣器要等喷涂机拿走才有口子
            let f = facs.len();
            facs.push(r#"{"lab":false,"kind":5,"spend":600000,"speed":20000,"extra":false,"up":-1,"takes":[[1,1]],"gives":[[1143,1]]}"#.to_string());
            for (from, to) in [
                (format!("0,{}", spot(r, 0)), f.to_string()),
                (f.to_string(), format!("{k},31")),
            ] {
                arms.push(format!(
                    r#"{{"from":[{from}],"to":[{to}],"trip":100000,"big":{},"filter":0}}"#,
                    top || r.below(3) == 0
                ));
            }
        }
        coats.push(format!(
            r#"{{"on":[0,{}],"feed":[{k},{}]}}"#,
            spot(r, 0),
            21 * 3 + 10
        ));
    }
    let mut fans = Vec::new();
    if r.below(2) == 0 {
        // 料带的尾巴接一台四向分流器：分出去的一条第二排接着取，另一条直接送走
        let (k, n) = (belts.len(), 21 * (10 + r.below(30)));
        belts.push(format!("[{n},{}]", speed[3]));
        belts.push(format!("[{},{}]", 21 * 6, r.one(&[1, 2, 5])));
        for f in 0..facs.len() {
            if facs[f].contains("[3,1]") && r.below(2) == 0 {
                let at = 21 * (1 + r.below(n / 21 - 2)) + 10;
                arms.push(format!(
                    r#"{{"from":[{k},{at}],"to":[{f}],"trip":100000,"big":{},"filter":0}}"#,
                    top || r.below(3) == 0
                ));
            }
        }
        if !mixed {
            fans.push(format!(r#"{{"from":[3],"to":[{k},{}]}}"#, k + 1));
            if r.below(2) == 0 {
                tails.push(format!(
                    r#"{{"k":{},"to":[],"shared":false,"pass":false}}"#,
                    k + 1
                ));
            }
        }
    }
    let net = format!(
        r#"{{"belts":[{}],"facs":[{}],"arms":[{}],"coats":[{}],"pilers":[{}],"fans":[{}],"heads":[{}],"tails":[{}]}}"#,
        belts.join(","),
        facs.join(","),
        arms.join(","),
        coats.join(","),
        pilers.join(","),
        fans.join(","),
        heads.join(","),
        tails.join(",")
    );
    // 「集装分拣器改良」0～6 级（gamedata.js 的 PILE_SORTER_TECH）：手里最多几叠、放下叠几层、一帧里能不能又拿又放
    let level = if top {
        [4, 4, 1]
    } else {
        r.one(&[
            [2, 1, 0],
            [2, 2, 0],
            [3, 2, 0],
            [3, 3, 0],
            [4, 3, 0],
            [4, 4, 0],
            [4, 4, 1],
        ])
    };
    let from: Vec<String> = (1..9).map(|m| m.to_string()).collect();
    // 每分钟量一次，要的量高得到不了：一路量到最后，哪一分钟差一个都看得出来
    let order = format!(
        r#"{{"stack":{},"sorter":[{},{},{}],"from":[{}],"minutes":1,"enough":2,"goals":[[5,1000000,0,0],[2,1000000,0,0]],"seed":{}}}"#,
        r.one(&[1, 2, 4]),
        level[0],
        level[1],
        level[2],
        from.join(","),
        r.below(5)
    );
    (net, order)
}

#[test]
fn sleeping_changes_nothing() {
    let (mut busy, mut idle) = (0, 0);
    for seed in 0..500u64 {
        let mut r = Rng(seed * 131 + 7);
        let (net, order) = draw(&mut r);
        let net = Net::from_v(&golden::parse(&net).unwrap()).unwrap();
        // 量的时候逐分钟各看一次：只留第 1～k 分钟，每个 k 的最后一分钟都比
        let last = 1 + r.below(8);
        let mut order = Order::from_v(&golden::parse(&order).unwrap()).unwrap();
        order.from.truncate(last as usize);
        let ((a, x), (b, y)) = (
            run_exits(&net, &order, false),
            run_exits(&net, &order, true),
        );
        if let Some(i) = (0..x.len().max(y.len())).find(|&i| x.get(i) != y.get(i)) {
            panic!(
                "种子 {seed}：第 {i} 叠，睡着跑 {:?}，每帧都看 {:?}",
                x.get(i),
                y.get(i)
            );
        }
        assert_eq!(a.rates, b.rates, "种子 {seed}，第 {last} 分钟");
        assert_eq!(a.share.to_bits(), b.share.to_bits(), "种子 {seed}");
        if a.rates[0] > 0.0 {
            busy += 1;
        } else {
            idle += 1;
        }
    }
    assert!(busy > 250, "真出了成品的 {busy}，没出的 {idle}");
}

/// 时间轮 64 个一组：63 号放下一件，同一帧轮到 64 号去拿，不能等到下一帧让 0 号先拿走
#[test]
fn wakes_across_groups_in_the_same_frame() {
    let arm = |i| match i {
        63 => r#"{"from":[0],"to":[0,10],"trip":30000,"big":true,"filter":0}"#,
        _ => r#"{"from":[0,10],"to":[1,10],"trip":50000,"filter":0}"#,
    };
    let arms: Vec<&str> = (0..65).map(arm).collect();
    let net = format!(
        r#"{{"belts":[[42,1],[63,1]],"facs":[{{"kind":4,"speed":10000,"spend":600000,"up":-1,"takes":[],"gives":[[2,1]]}}],"arms":[{}],"heads":[],"tails":[{{"k":1,"to":[]}}],"coats":[],"pilers":[],"fans":[]}}"#,
        arms.join(",")
    );
    let order = r#"{"seed":0,"stack":1,"sorter":[4,4,1],"from":[0],"minutes":2,"enough":2,"goals":[[2,10000,0,0]]}"#;
    let net = Net::from_v(&golden::parse(&net).unwrap()).unwrap();
    let order = Order::from_v(&golden::parse(order).unwrap()).unwrap();
    let (x, y) = (
        run_exits(&net, &order, false).1,
        run_exits(&net, &order, true).1,
    );
    assert!(x.len() > 100, "只送走 {} 叠", x.len());
    assert_eq!(x, y);
}
