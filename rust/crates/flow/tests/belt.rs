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
                        b.pop_front();
                        p.v.remove(0);
                    }
                }
                2 => {
                    let from = r.below(len) - 2;
                    let hit = p.reach(from);
                    assert_eq!(b.reach(from).ok(), hit, "{at}：在 {from} 取货");
                    if let Some(i) = hit.filter(|_| r.below(2) == 0) {
                        b.remove(i);
                        p.v.remove(i);
                    }
                }
                _ => {}
            }
        }
    }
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
