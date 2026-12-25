//! 四向分流器：和照抄游戏代码（CargoTraffic.UpdateSplitter、SplitterComponent 的 InputAlternate / OutputAlternate、
//! InputReorder / OutputReorder）的写法一帧帧对，每条带上的货物位置、种类、先后都要一样；另看出口都通时平分、堵一条时全走另一条。
use flow::{Belt, Fan};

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

/// 游戏里四个口的先后：0 是没接，别的是带子编号加一
type Slots = [usize; 4];

fn reorder(s: &mut Slots) {
    if s[0] == 0 {
        if s[1] == 0 {
            if s[2] != 0 {
                *s = [s[2], s[3], 0, 0];
            } else if s[3] != 0 {
                *s = [s[3], 0, 0, 0];
            }
            return;
        }
        *s = [s[1], s[2], s[3], 0];
    }
    if s[1] == 0 {
        if s[2] != 0 {
            *s = [s[0], s[2], s[3], 0];
        } else if s[3] != 0 {
            *s = [s[0], s[3], 0, 0];
        }
    } else if s[2] == 0 {
        s[2] = s[3];
        s[3] = 0;
    }
}

fn alternate(s: &mut Slots, i: usize) {
    let num = s[i];
    match i {
        0 => *s = [s[1], s[2], s[3], num],
        1 => *s = [s[0], s[2], s[3], num],
        2 => *s = [s[0], s[1], s[3], num],
        _ => {}
    }
    reorder(s);
}

fn game(input: &mut Slots, output: &mut Slots, belts: &mut [Belt]) {
    let mut queue = Vec::new();
    for (i, &k) in input.iter().enumerate() {
        if k == 0 {
            break;
        }
        if belts[k - 1].front().is_some() {
            queue.push((i, k - 1));
        }
    }
    for (i, k) in queue {
        let mut hit = None;
        for (o, &j) in output.iter().enumerate() {
            if j == 0 {
                break;
            }
            if let Some(gap) = belts[j - 1].head_gap() {
                hit = Some((o, j - 1, gap));
                break;
            }
        }
        if let Some((o, j, gap)) = hit {
            let c = belts[k].pop_front();
            belts[j].put(gap + 4, c.item, c.n, c.inc);
            alternate(input, i);
            alternate(output, o);
        }
    }
}

fn slots(v: &[usize]) -> Slots {
    let mut s = [0; 4];
    for (a, b) in s.iter_mut().zip(v) {
        *a = b + 1;
    }
    s
}

#[test]
fn same_as_game_code() {
    let mut moved = 0;
    for seed in 0..90u64 {
        let mut r = Rng(seed * 101 + 7);
        let ins = 1 + (seed % 3) as usize;
        let outs = 1 + r.below(4 - ins as i32) as usize;
        let make = |r: &mut Rng| Belt::new(21 * (1 + r.below(6)), [1, 2, 5][r.below(3) as usize]);
        let mut a: Vec<Belt> = (0..ins + outs).map(|_| make(&mut r)).collect();
        let mut b = a.clone();
        let from: Vec<usize> = (0..ins).collect();
        let to: Vec<usize> = (ins..ins + outs).collect();
        let (mut input, mut output) = (slots(&from), slots(&to));
        let mut fan = Fan::new(from, to);
        // 每条出口多容易送走：有的一直通，有的时不时堵，有的一直堵
        let ease: Vec<i32> = (0..outs)
            .map(|_| [100, 12, 3, 0][r.below(4) as usize])
            .collect();
        let mut next = 1;
        for step in 0..3000 {
            for k in 0..ins {
                if r.below(3) > 0 {
                    let (n, item) = (1 + r.below(4), next);
                    let fed = a[k].feed(item, n);
                    assert_eq!(fed, b[k].feed(item, n));
                    next += u32::from(fed);
                }
            }
            fan.step(&mut a);
            game(&mut input, &mut output, &mut b);
            for (k, &e) in ease.iter().enumerate() {
                if r.below(100) < e && a[ins + k].front().is_some() {
                    let (x, y) = (a[ins + k].pop_front(), b[ins + k].pop_front());
                    assert_eq!((x.item, x.n, x.inc), (y.item, y.n, y.inc));
                    moved += 1;
                }
            }
            for (k, (x, y)) in a.iter().zip(&b).enumerate() {
                let list = |b: &Belt| -> Vec<_> {
                    (0..b.count())
                        .map(|i| (b.pos(i), b.cargo(i).item, b.cargo(i).n))
                        .collect()
                };
                assert_eq!(list(x), list(y), "种子 {seed} 第 {step} 步第 {k} 条带");
            }
            for x in a.iter_mut().chain(&mut b) {
                x.advance();
            }
        }
    }
    assert!(moved > 10_000, "真有货过去：{moved}");
}

/// 一进两出：都通时一人一半，一条堵住就全走另一条，一个不少
#[test]
fn even_split_and_overflow() {
    for speed in [1, 2, 5] {
        for blocked in [false, true] {
            let mut belts = vec![
                Belt::new(105, speed),
                Belt::new(63, speed),
                Belt::new(84, speed),
            ];
            let mut fan = Fan::new(vec![0], vec![1, 2]);
            let (mut fed, mut out) = (0, [0, 0]);
            for _ in 0..20_000 {
                fed += i32::from(belts[0].feed(7, 2));
                fan.step(&mut belts);
                for (k, n) in out.iter_mut().enumerate() {
                    if (k == 0 || !blocked) && belts[1 + k].front().is_some() {
                        belts[1 + k].pop_front();
                        *n += 1;
                    }
                }
                for b in &mut belts {
                    b.advance();
                }
            }
            let left: usize = belts.iter().map(|b| b.count()).sum();
            assert_eq!(fed, out[0] + out[1] + left as i32, "一个不少");
            // 满带每帧走 speed 小段、一个货物占 10 小段
            let full = 20_000 * speed / 10;
            assert!(
                (out[0] + out[1] - full).abs() < full / 20,
                "满带照样过：{out:?}，该约 {full}"
            );
            if blocked {
                assert_eq!(out[1], 0);
            } else {
                assert!((out[0] - out[1]).abs() <= 2, "平分：{out:?}");
            }
        }
    }
}
