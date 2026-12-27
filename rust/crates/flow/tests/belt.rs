//! 传送带：和「每帧逐个往前挪」的朴素写法一步步对，位置、货物、碰不碰得到都要一样。
use flow::belt::{Belt, SPAN};

/// 朴素的一条带：从出口往来路排，记每个货物的中心
struct Plain {
    len: i32,
    speed: i32,
    v: Vec<(i32, u32)>,
}

impl Plain {
    fn advance(&mut self) {
        let mut limit = self.len - 6;
        for c in &mut self.v {
            c.0 = (c.0 + self.speed).min(limit);
            limit = c.0 - SPAN;
        }
    }

    /// [from, from + 5) 里从来路往出口找，第一个「中心往来路 4 小段、或最前面那一小段」碰得到的
    fn reach(&self, from: i32) -> Option<usize> {
        let a = from.max(0);
        for cell in a..(a + 5).min(self.len) {
            for (i, c) in self.v.iter().enumerate() {
                if (c.0 - 4..=c.0).contains(&cell) || cell == c.0 + 5 {
                    return Some(i);
                }
            }
        }
        None
    }
}

struct Rng(u64);
impl Rng {
    fn below(&mut self, n: i32) -> i32 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((self.0 >> 33) % n as u64) as i32
    }
}

fn same(b: &Belt, p: &Plain, at: &str) {
    assert_eq!(b.count(), p.v.len(), "{at}：个数");
    for (i, c) in p.v.iter().enumerate() {
        assert_eq!((b.pos(i), b.cargo(i).item), *c, "{at}：第 {i} 个");
    }
}

#[test]
fn same_as_moving_one_by_one() {
    for seed in 0..60u64 {
        let mut r = Rng(seed * 77 + 5);
        let speed = [1, 2, 5][(seed % 3) as usize];
        let len = 21 * (3 + r.below(30));
        let mut b = Belt::new(len, speed);
        let mut p = Plain {
            len,
            speed,
            v: Vec::new(),
        };
        let mut next = 1;
        for step in 0..3000 {
            let at = format!("种子 {seed} 第 {step} 步");
            b.advance();
            p.advance();
            same(&b, &p, &at);
            match r.below(4) {
                0 => {
                    let tail = p.v.last().map_or(len, |c| c.0 - 4);
                    let fits = b.feed(next, 1);
                    assert_eq!(fits, tail >= SPAN, "{at}：带头放不放得下");
                    if fits {
                        p.v.push(((tail - 1).min(18) - 5, next));
                        next += 1;
                    }
                }
                1 if r.below(3) == 0 => {
                    let front = p.v.first().is_some_and(|c| c.0 == len - 6);
                    assert_eq!(b.front().is_some(), front, "{at}：出口");
                    if front {
                        let mut c = b.clone();
                        c.remove(0);
                        b.pop_front();
                        assert_eq!(format!("{b:?}"), format!("{c:?}"), "{at}：送走");
                        p.v.remove(0);
                    }
                }
                2 => {
                    let from = r.below(len) - 2;
                    let hit = p.reach(from);
                    assert_eq!(b.reach(from).ok(), hit, "{at}：在 {from} 取货");
                    if let Some(i) = hit.filter(|_| r.below(2) == 0) {
                        // 摸到以后接着拿，和按第几个去拿的一样
                        let mut c = b.clone();
                        c.take(b.grip(from).expect("刚摸到"));
                        b.remove(i);
                        assert_eq!(format!("{b:?}"), format!("{c:?}"), "{at}：接着拿");
                        p.v.remove(i);
                    }
                }
                _ => {}
            }
        }
    }
}

/// 隔好多帧才看一眼的，和每帧都走的一样；说「几帧以后」出口有货、带头有空、下一个盖到某一格的，早一帧晚一帧都不行
#[test]
fn catching_up_is_walking_every_frame() {
    let mut met = [0; 6];
    for seed in 0..300u64 {
        let mut r = Rng(seed * 91 + 7);
        let speed = [1, 2, 5][(seed % 3) as usize];
        let len = 21 * (2 + r.below(20));
        let (mut a, mut b) = (Belt::new(len, speed), Belt::new(len, speed));
        let (mut now, mut next) = (0, 1);
        for _ in 0..400 {
            let n = if r.below(12) == 0 {
                r.below(400)
            } else {
                r.below(12)
            };
            for _ in 0..n {
                a.advance();
            }
            now += n as u32;
            b.catch_up(now);
            let at = format!("种子 {seed} 第 {now} 帧");
            assert_eq!(format!("{a:?}"), format!("{b:?}"), "{at}");
            let act = r.below(5);
            let spot = r.below(len);
            for x in [&mut a, &mut b] {
                match act {
                    0 | 1 => drop(x.feed(next, 1)),
                    2 => drop(x.insert(spot, next, 1, 0)),
                    3 if x.front().is_some() => drop(x.pop_front()),
                    4 => drop(x.grip(spot).map(|g| x.take(g))),
                    _ => {}
                }
            }
            next += 1;
            if r.below(8) > 0 {
                continue;
            }
            // 没人再动它，一帧帧走着看：说的那一帧之前没有，到了那一帧就有
            let cell = r.below(len);
            let on = b.covering(cell).map(|i| b.cargo(i).item);
            let said = [b.front_in(), b.head_in(), b.arrive(cell)];
            let mut c = b.clone();
            let mut seen = [u32::MAX; 3];
            for k in 0..(len / speed + 30) as u32 {
                let now = c.covering(cell).map(|i| c.cargo(i).item);
                let here = [
                    c.front().is_some(),
                    c.head_gap().is_some(),
                    now.is_some() && now != on,
                ];
                for (s, yes) in seen.iter_mut().zip(here) {
                    if yes {
                        *s = k.min(*s);
                    }
                }
                c.advance();
            }
            assert_eq!(said, seen, "{at}：出口、带头、第 {cell} 格");
            for (i, s) in said.iter().enumerate() {
                met[i * 2 + (*s == u32::MAX) as usize] += 1;
            }
        }
    }
    assert!(met.iter().all(|&n| n > 50), "几种都要遇到：{met:?}");
}

/// 会叠层的放法一次找好位置，和分开做的一样：先补盖着前面那格的，再补盖着后面那格的，还有剩的另放一叠
#[test]
fn piling_is_filling_then_inserting() {
    fn fill(b: &mut Belt, cell: i32, max: i32, n: &mut i32, inc: &mut i32) {
        if *n == 0 || cell < 0 || cell >= b.len {
            return;
        }
        let Some(i) = b.covering(cell) else { return };
        let c = b.cargo_mut(i);
        if c.item != 1 || c.n >= max {
            return;
        }
        let (mut k, mut part) = (*n, *inc);
        if max - c.n < *n {
            k = max - c.n;
            let (each, odd) = (*inc / *n, *inc % *n);
            part = each * k + (odd - (*n - k)).max(0);
        }
        (c.n, c.inc) = (c.n + k, c.inc + part);
        (*n, *inc) = (*n - k, *inc - part);
    }
    let (mut topped, mut put, mut none) = (0, 0, 0);
    for seed in 0..3000u64 {
        let mut r = Rng(seed * 17 + 1);
        let len = 21 * (2 + r.below(12));
        let mut b = Belt::new(len, [1, 2, 5][(seed % 3) as usize]);
        for _ in 0..60 {
            for _ in 0..r.below(6) {
                b.advance();
            }
            if r.below(3) == 0 {
                b.feed(1 + r.below(2) as u32, 1 + r.below(4));
            }
            if r.below(9) == 0 && b.front().is_some() {
                b.pop_front();
            }
            let (at, max) = (r.below(len), 1 + r.below(4));
            let (n, inc) = (1 + r.below(8), r.below(3) * r.below(20));
            let (mut c, mut n0, mut inc0) = (b.clone(), n, inc);
            fill(&mut c, at + 5, max, &mut n0, &mut inc0);
            fill(&mut c, at - 4, max, &mut n0, &mut inc0);
            topped += (n0 < n) as i32;
            if n0 > 0 {
                let k = n0.min(max);
                let part = if n0 > k {
                    (inc0 as f64 * k as f64 / n0 as f64 + 0.5).floor() as i32
                } else {
                    inc0
                };
                if c.insert(at, 1, k, part) {
                    (n0, inc0) = (n0 - k, inc0 - part);
                    put += 1;
                } else {
                    none += 1;
                }
            }
            let (mut n1, mut inc1) = (n, inc);
            b.insert_piled(at, 1, max, &mut n1, &mut inc1);
            let what =
                |b: &Belt| -> Vec<_> { (0..b.count()).map(|i| (b.pos(i), *b.cargo(i))).collect() };
            assert_eq!(
                (n1, inc1, what(&b)),
                (n0, inc0, what(&c)),
                "种子 {seed}：放在 {at}"
            );
        }
    }
    assert!(
        topped > 1000 && put > 1000 && none > 1000,
        "{topped} {put} {none}"
    );
}

/// 碰不到时说「至少这么多帧以后才可能碰到」：没有新放的货，这么多帧以内真的一直碰不到
#[test]
fn blind_time_is_never_too_long() {
    for seed in 0..200u64 {
        let mut r = Rng(seed * 31 + 9);
        let mut b = Belt::new(21 * 20, [1, 2, 5][(seed % 3) as usize]);
        for _ in 0..r.below(300) {
            b.advance();
            if r.below(6) == 0 {
                b.feed(1, 1);
            }
        }
        let from = r.below(21 * 20) - 2;
        if let Err(wait) = b.reach(from) {
            for k in 1..wait.min(500) {
                b.advance();
                assert!(
                    b.reach(from).is_err(),
                    "种子 {seed}：说等 {wait} 帧，第 {k} 帧就碰到了"
                );
            }
        }
    }
}

/// 分拣器往带上放：放完一个不少、互不重叠、先后不乱，放不下时什么都不动
#[test]
fn insert_keeps_order_and_room() {
    let (mut put, mut refused) = (0, 0);
    for seed in 0..80u64 {
        let mut r = Rng(seed * 13 + 3);
        let len = 21 * (4 + r.below(20));
        let mut b = Belt::new(len, [1, 2, 5][(seed % 3) as usize]);
        for step in 0..2000 {
            b.advance();
            if r.below(3) == 0 {
                b.feed(1, 1);
            }
            let before: Vec<i32> = (0..b.count()).map(|i| b.pos(i)).collect();
            if b.insert(r.below(len), 2, 1, 0) {
                put += 1;
                assert_eq!(b.count(), before.len() + 1);
            } else {
                refused += 1;
                assert_eq!((0..b.count()).map(|i| b.pos(i)).collect::<Vec<_>>(), before);
            }
            for i in 0..b.count() {
                let ahead = if i == 0 { len + 4 } else { b.pos(i - 1) };
                assert!(
                    b.pos(i) <= ahead - SPAN,
                    "种子 {seed} 第 {step} 步：第 {i} 个压着前面"
                );
                assert!(b.pos(i) >= 4, "种子 {seed} 第 {step} 步：伸出带头");
            }
            if r.below(2) == 0 && b.front().is_some() {
                b.pop_front();
            }
        }
    }
    assert!(
        put > 1000 && refused > 1000,
        "两种都要试到：{put} {refused}"
    );
}

/// 放不下时说「最早几帧以后、前面还得先拿走几个」：没人拿、没人放的话，这么多帧以内真的一直放不下；
/// 出口隔一阵拿走一个的话，没拿够以前也放不下
#[test]
fn opening_time_is_never_too_long() {
    let mut met = 0;
    for seed in 0..6000u64 {
        let mut r = Rng(seed * 31 + 9);
        let len = 21 * (3 + r.below(30));
        let mut b = Belt::new(len, [1, 2, 5][(seed % 3) as usize]);
        let load = 1 + r.below(6);
        for _ in 0..r.below(500) {
            b.advance();
            if r.below(load) == 0 {
                b.feed(1 + r.below(2) as u32, 1 + r.below(4));
            }
            if r.below(9) == 0 {
                let p = r.below(len);
                b.insert(p, 1, 1 + r.below(4), 0);
            }
            if r.below(12) == 0 && b.front().is_some() {
                b.pop_front();
            }
        }
        let at = r.below(len);
        let piled = r.below(2) == 0;
        let fits = |b: &Belt| {
            let mut b = b.clone();
            if piled {
                let (mut n, mut inc) = (3, 0);
                b.insert_piled(at, 1, 4, &mut n, &mut inc);
                n < 3
            } else {
                b.insert(at, 1, 1, 0)
            }
        };
        if at < 4 || at + 5 >= len || fits(&b) {
            continue;
        }
        let (wait, owed) = b.opening(at, piled.then_some((1, 4)));
        let (gone, mut left) = (r.below(3), owed);
        met += 1;
        for k in 1..400 {
            b.advance();
            if if owed > 0 { left > 0 } else { k < wait } {
                assert!(
                    !fits(&b),
                    "种子 {seed}：放在 {at}，说要 {wait} 帧、先走 {owed} 个，第 {k} 帧就放得下了"
                );
            }
            if gone > 0 && r.below(gone * 4) == 0 && b.front().is_some() {
                let near = b.count() > 1 && b.pos(1) >= at;
                b.pop_front();
                if !near {
                    break;
                }
                left -= 1;
            }
        }
    }
    assert!(met > 1500, "真遇到放不下的只有 {met}");
}
