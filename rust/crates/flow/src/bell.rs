//! 谁动了睡着的在等的东西，就在这里叫它。叫早了不要紧（醒来看一眼再睡），叫晚了就和逐帧看的不一样。
//!
//! 编号照一帧里的先后排（见 sim.rs），所以动静是谁弄出来的（me）决定这一帧还来不来得及：编号比它大的来得及，别的等下一帧。
use crate::belt::{News, BACK, FORE, MIXED};
use crate::net::End;
use crate::{Arm, Belt, Nap, Plant, Stage, Wheel, NEVER};

/// 一条带边上的一排分拣器
#[derive(Default)]
struct Side {
    /// 第几根、在带上哪里
    list: Vec<(usize, i32)>,
    /// 哪几个睡着在等这条带上的动静（一个一位）
    on: Vec<u64>,
}

impl Side {
    /// 排在第几个
    fn push(&mut self, i: usize, at: i32) -> usize {
        self.list.push((i, at));
        self.on.resize(self.list.len().div_ceil(64), 0);
        self.list.len() - 1
    }

    /// 睡着在等的一个个交给 f
    #[inline]
    fn each(&self, mut f: impl FnMut(usize, i32)) {
        for (k, &w) in self.on.iter().enumerate() {
            let mut w = w;
            while w != 0 {
                let (i, at) = self.list[k * 64 + w.trailing_zeros() as usize];
                w &= w - 1;
                f(i, at);
            }
        }
    }
}

pub struct Bell {
    /// 第 0 根分拣器在时间轮上的编号
    arms: usize,
    /// 从每条带上拿货的（在哪：摸得到的那一段从哪开始）、往每条带上放货的
    pick: Vec<Side>,
    drop: Vec<Side>,
    /// 每根分拣器在两头的带上各排第几个
    seat: Vec<(usize, usize)>,
    /// 往每台工厂送料的
    feed: Vec<Vec<usize>>,
    /// 从每台工厂取货的
    take: Vec<Vec<usize>>,
    /// 等每条带的出口来货的、等带头空出来的（编号）
    pub exit: Vec<Vec<usize>>,
    pub head: Vec<Vec<usize>>,
    /// 看着每条带上哪一小段的喷涂机（编号, 哪一段）
    pub coat: Vec<Vec<(usize, i32)>>,
}

impl Bell {
    pub fn new(first: usize, arms: &[Arm], belts: usize, plants: usize) -> Self {
        let mut b = Bell {
            arms: first,
            pick: (0..belts).map(|_| Side::default()).collect(),
            drop: (0..belts).map(|_| Side::default()).collect(),
            seat: vec![(0, 0); arms.len()],
            feed: vec![Vec::new(); plants],
            take: vec![Vec::new(); plants],
            exit: vec![Vec::new(); belts],
            head: vec![Vec::new(); belts],
            coat: vec![Vec::new(); belts],
        };
        for (i, a) in arms.iter().enumerate() {
            match a.from {
                End::Belt(k, at) => b.seat[i].0 = b.pick[k].push(i, (at - 2).max(0)),
                End::Plant(f) => b.take[f].push(i),
            }
            match a.to {
                End::Belt(k, at) => b.seat[i].1 = b.drop[k].push(i, at),
                End::Plant(f) => b.feed[f].push(i),
            }
        }
        b
    }

    /// 第 i 根分拣器睡的样子变了（was：原来的）：在等哪条带的动静
    #[inline]
    pub fn settle(&mut self, i: usize, a: &Arm, was: Nap) {
        let side = |n: Nap| match n {
            Nap::Blind | Nap::Refused => 1,
            Nap::Packed { .. } => 2,
            _ => 0,
        };
        let (x, y) = (side(was), side(a.nap));
        if x == y {
            return;
        }
        for which in [x, y] {
            let (side, j) = match (which, a.from, a.to) {
                (1, End::Belt(k, _), _) => (&mut self.pick[k], self.seat[i].0),
                (2, _, End::Belt(k, _)) => (&mut self.drop[k], self.seat[i].1),
                _ => continue,
            };
            side.on[j / 64] ^= 1 << (j % 64);
        }
    }

    /// 工厂 f 存满的原料不一样了
    pub fn plant(
        &self,
        f: usize,
        me: usize,
        now: u32,
        arms: &[Arm],
        belts: &[Belt],
        plants: &[Plant],
        wheel: &mut Wheel,
    ) {
        let p = &plants[f];
        for &i in &self.feed[f] {
            let (a, id) = (&arms[i], self.arms + i);
            let t = now + (id <= me) as u32;
            match a.nap {
                Nap::Blind if !p.open => wheel.sooner(id, now, t),
                Nap::Dry => {
                    // 源头的工厂里可能一直有货，只是这边刚才不收
                    let End::Plant(g) = a.from else { continue };
                    if !p.open || a.ready(plants, g).is_some() {
                        wheel.sooner(id, now, t.max(a.back));
                    }
                }
                Nap::Refused => {
                    let End::Belt(k, _) = a.from else { continue };
                    if !p.open || p.wants(belts[k].only) {
                        wheel.sooner(id, now, t);
                    }
                }
                Nap::Full { next, every } if p.open => {
                    let late = t.saturating_sub(next).div_ceil(every);
                    wheel.sooner(id, now, next + late * every);
                }
                _ => {}
            }
        }
    }

    /// 工厂 f 刚出了成品（分拣器都排在工厂后面，这一帧就来得及）
    pub fn fresh(&self, f: usize, now: u32, arms: &[Arm], wheel: &mut Wheel) {
        for &i in &self.take[f] {
            let a = &arms[i];
            // 带上放不下的，手里还能再拿的也要叫
            let more = a.stage == Stage::Pick && a.stacks < a.max;
            if a.nap == Nap::Dry || more && matches!(a.nap, Nap::Packed { .. }) {
                wheel.sooner(self.arms + i, now, now.max(a.back));
            }
        }
    }

    /// 带 k 上刚放上来、拿走的那几件事
    pub fn belt(
        &self,
        k: usize,
        me: usize,
        now: u32,
        arms: &mut [Arm],
        belts: &mut [Belt],
        wheel: &mut Wheel,
    ) {
        if belts[k].news.is_empty() {
            return;
        }
        let mut news = std::mem::take(&mut belts[k].news);
        let b = &mut belts[k];
        let (speed, only) = (b.speed, b.only);
        let lag = |id: usize| (id <= me) as u32;
        // 走这么多小段最少几帧，还差几帧以内看得到的按看得到的那一帧算
        let after = |id: usize, dist: i32| {
            let w = if dist > 0 {
                ((dist + speed - 1) / speed) as u32
            } else {
                0
            };
            now + w.max(lag(id))
        };
        // 出口换了一个货物：等它到出口
        let exits = |b: &Belt, wheel: &mut Wheel| {
            let w = b.front_in();
            if w != NEVER {
                for &id in &self.exit[k] {
                    wheel.sooner(id, now, now + w.max(lag(id)));
                }
            }
        };
        for x in news.drain(..) {
            match x {
                News::Put {
                    at,
                    item,
                    n,
                    shoved,
                    first,
                } => {
                    self.pick[k].each(|i, a| {
                        let id = self.arms + i;
                        match arms[i].nap {
                            // 摸得到的货中心在 a − 5 ～ a + 8；被推回来的可能又摸得到
                            Nap::Blind if shoved && at >= a - 5 => {
                                wheel.sooner(id, now, after(id, 0))
                            }
                            Nap::Blind if at <= a + 8 => {
                                wheel.sooner(id, now, after(id, a - 5 - at))
                            }
                            Nap::Refused if only == MIXED => wheel.sooner(id, now, after(id, 0)),
                            _ => {}
                        }
                    });
                    self.drop[k].each(|i, a| {
                        let (arm, id) = (&arms[i], self.arms + i);
                        if arm.pile <= 1 {
                            return;
                        }
                        // 叠得上去的货中心在 a − 9 ～ a + 9 时碰得着
                        if shoved && at >= a - 9 {
                            wheel.sooner(id, now, after(id, 0));
                        } else if at <= a + 9 && item == arm.item && n < arm.pile {
                            wheel.sooner(id, now, after(id, a - 9 - at));
                        }
                    });
                    for &(id, cell) in &self.coat[k] {
                        // 盖得着这一小段的货中心在 cell − 5 ～ cell + 4
                        if shoved && at >= cell - FORE {
                            wheel.sooner(id, now, after(id, 0));
                        } else if at <= cell + BACK {
                            wheel.sooner(id, now, after(id, cell - FORE - at));
                        }
                    }
                    if first {
                        exits(b, wheel);
                    }
                }
                News::Gone { ahead, behind } => {
                    self.drop[k].each(|i, a| {
                        let Nap::Packed { owed } = arms[i].nap else {
                            return;
                        };
                        let id = self.arms + i;
                        if behind < a {
                            let dist = if ahead == i32::MAX { 0 } else { a + 6 - ahead };
                            wheel.sooner(id, now, after(id, dist));
                        } else if owed > 0 {
                            // 前面走了一个，后面的能多走一格
                            arms[i].nap = Nap::Packed { owed: owed - 1 };
                            if owed == 1 {
                                wheel.sooner(id, now, after(id, 0));
                            }
                        }
                    });
                    if ahead == i32::MAX {
                        exits(b, wheel);
                    }
                    // 最靠带头的那个走了，带头空出来得比想的早；堵着的一队也要往前走了
                    if b.head_jam || behind == i32::MIN {
                        let w = b.head_in();
                        b.head_jam = w == NEVER;
                        if w != NEVER {
                            for &id in &self.head[k] {
                                wheel.sooner(id, now, now + w.max(lag(id)));
                            }
                        }
                    }
                    if b.coat_jam {
                        b.coat_jam = false;
                        for &(id, _) in &self.coat[k] {
                            wheel.sooner(id, now, now + lag(id));
                        }
                    }
                }
                News::Fill => {
                    for &(id, _) in &self.coat[k] {
                        wheel.sooner(id, now, now + lag(id));
                    }
                }
            }
        }
        belts[k].news = news;
    }
}
