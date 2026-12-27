//! 边角：数不对的要退回、不能越界；乱造的题走出来的线自己查得过去；同一份东西换大小图接着用，结果和新开的一样。
//! 和 JS 逐字一样由 test/fold-rust.test.js 对拍，这里只管 Rust 自己站得住（debug 编的带溢出和越界检查）。
use fold::route::{Router, Step};
use fold::seat::{Channel, Clock, How, Kind, Seats, Seg, Sorter, Want};

/// 种子固定的随机
struct Random(u64);
impl Random {
    fn next(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as usize % n
    }
}

/// 起点 [格, 方向, -1, 平, 价, 口]
fn src(node: usize, dir: usize) -> [f64; 6] {
    [node as f64, dir as f64, -1.0, 0.0, 0.0, -1.0]
}
fn dst(node: usize) -> [f64; 6] {
    [node as f64, -1.0, -1.0, 0.0, 0.0, -1.0]
}
fn run(r: &mut Router, rounds: usize) -> Step {
    r.start(None);
    steps(r, rounds)
}
fn steps(r: &mut Router, rounds: usize) -> Step {
    let mut s = Step::More;
    for _ in 0..rounds {
        s = r.step();
        if s != Step::More {
            break;
        }
    }
    s
}
fn paths(r: &Router) -> Vec<Vec<usize>> {
    (0..r.nets()).map(|i| r.path(i).2.collect()).collect()
}

#[test]
fn bad_numbers_are_refused() {
    let mut r = Router::default();
    assert!(!r.open(0, 3, 1, 0, &[]));
    assert!(!r.open(3, 3, 7, 0, &[0; 63]));
    assert!(!r.open(3, 3, 2, 0, &[0; 17]));
    assert!(r.open(3, 3, 2, 1, &[0; 18]));
    assert!(!r.net(1.0, &[src(18, 0)], &[dst(0)]), "格在图外");
    for odd in [-3.0, f64::NAN] {
        let mut s = src(0, 0);
        s[0] = odd;
        assert!(!r.net(1.0, &[s], &[dst(1)]), "负数、NaN 不能当成第 0 格");
    }
    assert!(!r.net(1.0, &[src(0, 4)], &[dst(1)]), "没有这个方向");
    assert!(!r.net(1.0, &[], &[dst(1)]));
    let mut far = dst(1);
    far[5] = 1.0;
    assert!(!r.net(1.0, &[src(0, 0)], &[far]), "没有这个口");

    let mut s = Seats::default();
    s.reset([0.9, 1.0], 0.43);
    assert!(s.way(&[0.0; 32], &[0.0; 32]).is_none());
    assert!(s.way(&[0.0; 2], &[0.0; 3]).is_none());
}

#[test]
fn random_routes_hold() {
    let mut rnd = Random(0x9e37_79b9_7f4a_7c15);
    let mut used = Router::default();
    let mut clear = 0;
    for _ in 0..600 {
        let (w, h, z) = (1 + rnd.next(18), 1 + rnd.next(12), 1 + rnd.next(6));
        let area = w * h;
        let block: Vec<u8> = (0..area * z).map(|_| (rnd.next(8) == 0) as u8).collect();
        let nets: Vec<_> = (0..1 + rnd.next(6)).map(|_| (src(rnd.next(area * z), rnd.next(4)), dst(rnd.next(area * z)), rnd.next(9))).collect();
        let mut fresh = Router::default();
        let mut out = Vec::new();
        for r in [&mut used, &mut fresh] {
            assert!(r.open(w, h, z, 0, &block));
            for (a, b, l) in &nets {
                assert!(r.net(*l as f64, &[*a], &[*b]));
            }
            let cut = r.cut_off();
            let s = run(r, 30);
            assert!(cut.is_none() || matches!(s, Step::Dead(_)), "说没路，却走得通");
            if s == Step::Clear {
                r.straighten();
                r.leave_room(0, &vec![1; area]);
            }
            out.push((s, r.finds, r.pops, if s == Step::Clear { paths(r) } else { Vec::new() }));
        }
        assert_eq!(out[0], out[1], "接着用的和新开的不一样");
        if out[0].0 != Step::Clear {
            continue;
        }
        clear += 1;
        // 照走上一回的：不用再找路，走出来一样
        let r = &mut used;
        let ways: Vec<Vec<f64>> = out[0].3.iter().map(|p| p.iter().map(|&n| n as f64).collect()).collect();
        assert!(r.open(w, h, z, 0, &block));
        for (a, b, l) in &nets {
            assert!(r.net(*l as f64, &[*a], &[*b]));
        }
        r.start(Some(0));
        assert!(!r.follow(nets.len(), 0, 0, &ways[0], true) && !r.follow(0, 1, 0, &ways[0], true) && !r.follow(0, 0, 0, &[], true) && !r.follow(0, 0, 0, &[f64::NAN], true), "数不对的不要");
        assert!(ways.iter().enumerate().all(|(i, p)| r.follow(i, 0, 0, p, true)));
        assert_eq!(steps(r, 30), Step::Clear);
        r.straighten();
        assert_eq!((paths(r), r.finds), (out[0].3.clone(), 0));
        let mut taken = vec![false; area * z];
        for (p, (a, b, _)) in out[0].3.iter().zip(&nets) {
            assert_eq!((p[0], p[p.len() - 1]), (a[0] as usize, b[0] as usize));
            for q in p.windows(2) {
                let at = |n: usize| ((n % area % w) as i32, (n % area / w) as i32, (n / area) as i32);
                let (a, b) = (at(q[0]), at(q[1]));
                assert_eq!((a.0 - b.0).abs() + (a.1 - b.1).abs(), 1, "一步走一格");
                assert!((a.2 - b.2).abs() <= 1, "一步最多差一层");
            }
            for &n in &p[1..p.len() - 1] {
                assert!(block[n] == 0 && !taken[n], "撞墙、撞线");
                taken[n] = true;
            }
        }
    }
    assert!(clear > 100, "走通的太少，白测了：{clear}");
}

/// 随便造一条通道：几段，每段的分拣器都从同一边伸出来
fn channel(rnd: &mut Random, s: &mut Seats) -> (Channel, Vec<Sorter>) {
    s.reset([0.83, 1.0], 0.43);
    let way = [s.way(&[-1.0, 0.0, 1.0], &[-0.795, 0.0, 0.795]).unwrap(), s.way(&[0.0, -1.0, 1.0], &[0.0, -0.795, 0.795]).unwrap()];
    let n = 1 + rnd.next(4);
    let mut segs = Vec::new();
    let mut sorters = Vec::new();
    let mut kinds = Vec::new();
    for seg in 0..n {
        let top = rnd.next(2) == 0;
        let x = rnd.next(6) as f64;
        let count = 1 + rnd.next(5);
        for i in 0..count {
            let cx = x + 1.0 + 4.0 * i as f64;
            let w = rnd.next(2);
            sorters.push(Sorter { seg, top, out: rnd.next(2) == 0, cx, col: cx - 1.0 + w as f64, way: way[w] });
        }
        let cols: Vec<f64> = sorters.iter().filter(|t| t.seg == seg).map(|t| t.col).collect();
        segs.push(Seg { a: cols[0], b: cols[count - 1], dir: if rnd.next(2) == 0 { 1.0 } else { -1.0 }, row: seg as f64 });
        kinds.push(Kind { seg, top, edge: 1.0, length: 2.0, most: 3.0, n: count as f64 });
    }
    (Channel::new(segs, sorters.clone(), kinds, 1.0, 1.0), sorters)
}

#[test]
fn random_channels_hold() {
    let mut rnd = Random(77);
    let clock = Clock { due: f64::INFINITY, now: || 0.0 };
    let mut found = 0;
    for _ in 0..400 {
        let mut s = Seats::default();
        let (mut ch, sorters) = channel(&mut rnd, &mut s);
        let h = 1 + rnd.next(5);
        let how = How { gap: 2.0, longer: 1.0, slow: false };
        let want = Want { most: 6, tries: 100, as_is: false };
        let plans = s.plans(&mut ch, h, &[], how, want, clock);
        for p in &plans {
            found += 1;
            assert!(p.at.iter().all(|&(y, k)| y >= 0.0 && y < h as f64 && (k == 0.0 || k == 1.0)));
            for (t, c) in sorters.iter().zip(&p.cols) {
                assert!((c - t.cx).abs() <= 1.0, "落在工厂外");
                assert!(p.ext[t.seg].0 <= *c && p.ext[t.seg].1 >= *c);
            }
        }
        // 再问一遍，记着的不改结果
        let again = s.plans(&mut ch, h, &[], how, want, clock);
        assert_eq!(format!("{plans:?}"), format!("{again:?}"));
    }
    assert!(found > 300, "排成的太少，白测了：{found}");
}

/// 高过 32 行的（JS 自己做时不交过来，整件事在这边做时才有）：上下两边隔得远，和 20 行的一个样，只是从上面伸下来的那几段跟着往上
#[test]
fn tall_channels_hold() {
    let mut rnd = Random(5);
    let clock = Clock { due: f64::INFINITY, now: || 0.0 };
    let (how, want) = (How { gap: 2.0, longer: 1.0, slow: false }, Want { most: 6, tries: 100, as_is: false });
    let mut found = 0;
    for _ in 0..200 {
        let mut s = Seats::default();
        let (mut ch, sorters) = channel(&mut rnd, &mut s);
        let low = s.plans(&mut ch, 20, &[], how, want, clock);
        let used = std::mem::take(&mut s.seats);
        let tall = s.plans(&mut ch, 50, &[], how, want, clock);
        assert_eq!((low.len(), used), (tall.len(), s.seats));
        for (a, b) in low.iter().zip(&tall) {
            found += 1;
            assert_eq!((a.cost, &a.ext, &a.cols), (b.cost, &b.ext, &b.cols));
            for t in &sorters {
                let ((y, k), up) = (a.at[t.seg], if t.top { 0.0 } else { 30.0 });
                assert_eq!((y + up, k), b.at[t.seg]);
            }
        }
    }
    assert!(found > 300, "排成的太少，白测了：{found}");
}

/// 两根想落同一列、在同一段上一放一取：放的在上游。同一列再来一根别的段的，还是这个先后（以前绕成了圈，交回 JS 从头做）
#[test]
fn third_sorter_in_a_column_keeps_the_order() {
    let clock = Clock { due: f64::INFINITY, now: || 0.0 };
    for (dir, third, top) in [(1.0, false, false), (1.0, true, false), (1.0, true, true), (-1.0, false, false), (-1.0, true, false), (-1.0, true, true)] {
        let mut s = Seats::default();
        s.reset([0.83, 1.0], 0.43);
        let way = s.way(&[-1.0, 0.0, 1.0], &[-0.795, 0.0, 0.795]).unwrap();
        let one = |seg, top, out| Sorter { seg, top, out, cx: 5.0, col: 5.0, way };
        let kind = |seg, top| Kind { seg, top, edge: 1.0, length: 2.0, most: 3.0, n: 1.0 };
        let mut sorters = vec![one(0, true, true), one(0, false, false)];
        let mut kinds = vec![kind(0, true), kind(0, false)];
        let mut segs = vec![Seg { a: 5.0, b: 5.0, dir, row: 0.0 }];
        if third {
            sorters.push(one(1, top, true));
            kinds.push(kind(1, top));
            segs.push(Seg { a: 5.0, b: 5.0, dir: 1.0, row: 1.0 });
        }
        let mut ch = Channel::new(segs, sorters, kinds, 1.0, 1.0);
        let plans = s.plans(&mut ch, 3, &[], How { gap: 2.0, longer: 1.0, slow: false }, Want { most: 6, tries: 100, as_is: false }, clock);
        assert!(!plans.is_empty());
        for p in &plans {
            assert!((p.cols[1] - p.cols[0]) * dir > 0.0, "流向 {dir}：{:?}", p.cols);
        }
    }
}
