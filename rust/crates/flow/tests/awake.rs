//! 分拣器没事就睡，等人来叫；叫早了不要紧，叫晚了结果就变。随机搭的小网络各跑两遍：照常睡、每帧都看一眼，
//! 每一叠是几时从哪条带送走的都要一样。再各跑两遍：转圈了就停、一帧帧跑到底，量出来的也要一个不差。
use flow::{run, run_both, run_exits, run_plain, Answer, Net, Order};
use golden::Value;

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
    // 四张里一张有慢的：做一次要上千帧
    let crawl = r.below(4) == 0;
    let mut n = 0;
    for _ in 0..one {
        let side = if r.below(4) == 0 { ",[4,1]" } else { "" };
        facs.push(format!(
            r#"{{"lab":false,"kind":5,"spend":{},"speed":{},"extra":{},"up":-1,"takes":[[1,{}]],"gives":[[2,{}]{side}]}}"#,
            if crawl && r.below(2) == 0 {
                18_000_000
            } else {
                r.one(&[600_000, 1_200_000, 3_600_000])
            },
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
    // 慢的研究站少存料、少往上递
    let slow = if crawl { 7_200_000 } else { 1_800_000 };
    for _ in 0..two {
        let up = if labs { n + 1 } else { -1 };
        let make = |up: i32| {
            format!(
                r#"{{"lab":{labs},"kind":5,"spend":{slow},"speed":10000,"extra":false,"up":{up},"takes":[[2,2],[3,1]],"gives":[[5,1]]}}"#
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
        if r.below(4) == 0 {
            // 不经过带子，从第一排直接递过来
            let from = r.below(one);
            arm(r, format!("{from}"), format!("{n}"), 0);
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

/// 再拼上几张不相干的（more 里抽一个）：各转各的圈，出的是同一种成品，按要的量拿走时几条带尾共用一份
fn draws(r: &mut Rng, more: &[i32]) -> (Value, Value) {
    let (net, order) = draw(r);
    let mut all = golden::parse(&net).unwrap();
    for _ in 0..r.one(more) {
        let net = draw(r).0;
        join(&mut all, golden::parse(&net).unwrap());
    }
    (all, golden::parse(&order).unwrap())
}

fn list<'a>(v: &'a mut Value, key: &str) -> &'a mut Vec<Value> {
    match v {
        Value::Obj(m) => match m.get_mut(key) {
            Some(Value::Arr(a)) => a,
            x => panic!("{key} 不是一排：{x:?}"),
        },
        _ => panic!("不是对象：{v:?}"),
    }
}

/// 把 more 接在 all 后面，里头的编号都往后挪
fn join(all: &mut Value, mut more: Value) {
    let (belts, facs) = (list(all, "belts").len(), list(all, "facs").len());
    let shift = |x: &mut Value, n: usize| match x {
        Value::Num(x) if *x >= 0.0 => *x += n as f64,
        _ => {}
    };
    let field = |v: &mut Value, key: &str, n: usize| match v {
        Value::Obj(m) => shift(m.get_mut(key).expect(key), n),
        _ => panic!("不是对象：{v:?}"),
    };
    for x in list(&mut more, "facs") {
        field(x, "up", facs);
    }
    for x in list(&mut more, "arms") {
        for end in ["from", "to"] {
            let e = list(x, end);
            let n = if e.len() == 2 { belts } else { facs };
            shift(&mut e[0], n);
        }
    }
    for x in list(&mut more, "coats") {
        shift(&mut list(x, "on")[0], belts);
        shift(&mut list(x, "feed")[0], belts);
    }
    for x in list(&mut more, "pilers") {
        field(x, "from", belts);
        field(x, "to", belts);
    }
    for x in list(&mut more, "fans") {
        for end in ["from", "to"] {
            list(x, end).iter_mut().for_each(|k| shift(k, belts));
        }
    }
    for x in list(&mut more, "heads") {
        field(x, "k", belts);
    }
    for x in list(&mut more, "tails") {
        field(x, "k", belts);
        if let Some(k) = list(x, "to").first_mut() {
            shift(k, belts);
        }
    }
    for key in [
        "belts", "facs", "arms", "coats", "pilers", "fans", "heads", "tails",
    ] {
        let x = std::mem::take(list(&mut more, key));
        list(all, key).extend(x);
    }
}

#[test]
fn sleeping_changes_nothing() {
    let (mut busy, mut idle) = (0, 0);
    for seed in 0..500u64 {
        let mut r = Rng(seed * 131 + 7);
        let (net, order) = draws(&mut r, &[0, 0, 1, 2]);
        let net = Net::from_v(&net).unwrap();
        let mut order = Order::from_v(&order).unwrap();
        // 量的时候逐分钟各看一次：只留第 1～k 分钟，每个 k 的最后一分钟都比
        let last = 1 + r.below(8);
        order.from.truncate(last as usize);
        // 有的只按要的量拿走
        for g in &mut order.goals {
            g.rate = r.one(&[45.5, 300.0, 1e6]);
            g.cut = r.below(3) == 0;
        }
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

#[test]
fn stopping_on_a_lap_changes_nothing() {
    let (mut busy, mut early, mut full) = (0, 0, 0);
    for seed in 0..600u64 {
        let mut r = Rng(seed * 977 + 3);
        let (net, order) = draws(&mut r, &[0, 0, 0, 1]);
        let net = Net::from_v(&net).unwrap();
        let mut o = Order::from_v(&order).unwrap();
        // 和网页上一样分几次量；要的量有高有低，有的只按要的拿走，有的一次就够
        o.from = r
            .one(&[
                &[2.0, 5.0, 12.0][..],
                &[1.0, 9.0],
                &[4.0],
                &[3.0, 3.5, 20.0],
            ])
            .to_vec();
        o.minutes = r.one(&[1.0, 5.0, 8.0]);
        o.enough = r.one(&[0.9, 2.0]);
        for g in &mut o.goals {
            g.rate = r.one(&[7.0, 45.5, 200.0, 1e6]);
            g.cut = r.below(2) == 0;
            g.slack = r.below(2) as f64;
        }
        let (a, b) = (run(&net, &o), run_plain(&net, &o));
        assert_eq!(a.rates, b.rates, "种子 {seed}，停在第 {} 帧", a.ran);
        assert_eq!(a.share.to_bits(), b.share.to_bits(), "种子 {seed}");
        assert!(a.ran <= b.ran, "种子 {seed}");
        // 几分钟满产：要的量调到出得来的九成，提前停的照圈子接着数，和一路跑到底的一样
        if seed % 3 == 0 && b.rates.iter().all(|&r| r > 0.0) {
            for (g, r) in o.goals.iter_mut().zip(&b.rates) {
                (g.rate, g.cut) = (r * 0.9, false);
            }
            let (a, b) = (run(&net, &o), run_plain(&net, &o));
            if b.full.is_some() {
                assert_eq!(a.full, b.full, "种子 {seed}，停在第 {} 帧", a.ran);
                full += (a.ran < b.ran) as i32;
            }
        }
        busy += (a.rates[0] > 0.0) as i32;
        early += (a.ran < b.ran) as i32;
    }
    assert!(
        busy > 300 && early > 100 && full > 4,
        "出了成品的 {busy}，提前停的 {early}，提前停又满产的 {full}"
    );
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

/// 流速监测器：每 5 分钟里最少过几个，和一帧一帧数的一样；要不要它，别的结果都不变
#[test]
fn lamps_match_counting_every_frame() {
    let (mut busy, mut parts) = (0, 0);
    for seed in 0..60u64 {
        let mut r = Rng(seed * 53 + 11);
        let (net, order) = draws(&mut r, &[0, 0, 1]);
        let net = Net::from_v(&net).unwrap();
        let mut o = Order::from_v(&order).unwrap();
        (o.from, o.minutes, o.enough) = (vec![0.0], 15.0, 9.0);
        let bare = run_plain(&net, &o);
        o.lamps = vec![3600, 61, 2880];
        let (a, exits) = run_exits(&net, &o, false);
        assert_eq!(a.rates, bare.rates, "种子 {seed}");
        assert_eq!((a.full, &a.curve), (bare.full, &bare.curve), "种子 {seed}");
        assert!(bare.lows.is_empty() && bare.idle.is_empty() && !a.idle.is_empty());
        let ran = a.ran as usize; // 转圈了提前停的，后面没有真的一叠一叠，只比停之前的几段
        for (goal, spans) in o.goals.iter().zip(&a.lows) {
            let mut sum = vec![0; ran + 1]; // 开工到这一帧之前一共送走几个
            for e in exits.iter().filter(|e| e.2 == goal.item && (e.0 as usize) < ran) {
                sum[e.0 as usize + 1] += e.3 as u32;
            }
            for t in 0..ran {
                sum[t + 1] += sum[t];
            }
            for (lows, &span) in spans.iter().zip(&o.lamps) {
                for (k, &low) in lows.iter().enumerate().take(ran / 18000) {
                    let least = (k * 18000 + 1..=(k + 1) * 18000)
                        .map(|t| sum[t] - sum[t.saturating_sub(span as usize)])
                        .min();
                    assert_eq!(Some(low), least, "种子 {seed}，第 {k} 段，{span} 帧");
                    parts += (low > 0) as i32;
                }
            }
        }
        busy += (a.rates[0] > 0.0) as i32;
    }
    assert!(busy > 20 && parts > 60, "出了成品的 {busy} 张，监测器一直有数的 {parts} 段");
}

/// 试跑和看稳不稳一趟跑完（run_both）：两样各和单跑的一个不差，先报的和最后给的一样；不够的不接着看
#[test]
fn both_in_one_run_match_two_runs() {
    let all = |a: &Answer| format!("{:?}", (&a.rates, a.share, a.ran, a.full, &a.curve, &a.lows, &a.idle));
    let (mut early, mut short, mut lap, mut after) = (0, 0, 0, 0);
    for seed in 0..400u64 {
        let mut r = Rng(seed * 389 + 5);
        let (net, order) = draws(&mut r, &[0, 0, 0, 1]);
        let net = Net::from_v(&net).unwrap();
        let (mut o, mut look) = (Order::from_v(&order).unwrap(), Order::from_v(&order).unwrap());
        // 有的够得早，有的量几次才够，有的看完了还没量完
        o.from = r.one(&[&[2.0, 5.0, 12.0][..], &[3.0], &[9.0, 30.0]]).to_vec();
        (o.minutes, o.enough) = (r.one(&[1.0, 5.0]), 0.9);
        (look.from, look.minutes, look.enough) = (vec![0.0], 20.0, 9.0);
        look.lamps = vec![3600, 2880];
        let rates: Vec<f64> = o.goals.iter().map(|_| r.one(&[7.0, 45.5, 200.0])).collect();
        for x in [&mut o, &mut look] {
            for (g, &rate) in x.goals.iter_mut().zip(&rates) {
                g.rate = rate;
            }
        }
        let (a, b) = (run(&net, &o), run(&net, &look));
        let mut told = Vec::new();
        let (x, y) = run_both(&net, &o, &look, &mut |a| told.push(all(a)));
        assert_eq!(all(&x), all(&a), "种子 {seed}");
        assert!(told.is_empty() || told == [all(&a)], "种子 {seed}");
        early += told.len();
        match y {
            Some(y) => {
                assert_eq!(all(&y), all(&b), "种子 {seed}");
                lap += (b.ran < 72000) as i32;
                after += (a.ran > 72000) as i32;
            }
            None => {
                assert!(a.share < o.enough && told.is_empty(), "种子 {seed}：够了却没看");
                short += 1;
            }
        }
    }
    assert!(early > 20 && short > 20 && lap > 50 && after > 5, "先报的 {early}，不够的 {short}，转圈的 {lap}，看完还在量的 {after}");
}
