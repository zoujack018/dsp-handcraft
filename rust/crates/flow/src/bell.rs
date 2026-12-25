//! 谁动了睡着的分拣器在等的东西，就在这里叫它。叫早了不要紧（醒来看一眼再睡），叫晚了就和逐帧看的不一样。
//!
//! 一帧里先是工厂，再是分拣器按编号一根根来，然后是喷涂机、集装机、带头带尾，最后带子走一格。所以动静出在哪一步，
//! 决定这一帧还来不来得及：工厂那步的都来得及；第 j 根分拣器弄出来的，编号比它大的来得及；再往后的都等下一帧。
use crate::belt::{News, MIXED};
use crate::net::End;
use crate::{Arm, Belt, Nap, Plant, Wheel};

/// 动静出在一帧里的哪一步
#[derive(Clone, Copy)]
pub enum When {
    Before,
    Arm(usize),
    After,
}

impl When {
    /// 第 i 根最早几帧以后看得到
    fn lag(self, i: usize) -> u32 {
        match self {
            When::Before => 0,
            When::Arm(j) => (i <= j) as u32,
            When::After => 1,
        }
    }
}

pub struct Bell {
    /// 从每条带上拿货的：(编号, 摸得到的那一段从哪开始)
    pick: Vec<Vec<(usize, i32)>>,
    /// 往每条带上放货的：(编号, 放在哪)
    drop: Vec<Vec<(usize, i32)>>,
    /// 往每台工厂送料的
    feed: Vec<Vec<usize>>,
}

impl Bell {
    pub fn new(arms: &[Arm], belts: usize, plants: usize) -> Self {
        let mut b = Bell {
            pick: vec![Vec::new(); belts],
            drop: vec![Vec::new(); belts],
            feed: vec![Vec::new(); plants],
        };
        for (i, a) in arms.iter().enumerate() {
            if let End::Belt(k, at) = a.from {
                b.pick[k].push((i, (at - 2).max(0)));
            }
            match a.to {
                End::Belt(k, at) => b.drop[k].push((i, at)),
                End::Plant(f) => b.feed[f].push(i),
            }
        }
        b
    }

    /// 工厂 f 的存料、快慢变了
    #[allow(clippy::too_many_arguments)]
    pub fn plant(
        &self,
        f: usize,
        when: When,
        now: u32,
        arms: &[Arm],
        belts: &[Belt],
        plants: &[Plant],
        trips: &mut Wheel,
    ) {
        let p = &plants[f];
        for &i in &self.feed[f] {
            let a = &arms[i];
            let t = now + when.lag(i);
            match a.nap {
                Nap::Blind if !p.open => trips.sooner(i, now, t),
                Nap::Refused => {
                    let End::Belt(k, _) = a.from else { continue };
                    if !p.open || p.wants(belts[k].only) {
                        trips.sooner(i, now, t);
                    }
                }
                Nap::Full { next, every } if p.open => {
                    let late = t.saturating_sub(next).div_ceil(every);
                    trips.sooner(i, now, next + late * every);
                }
                _ => {}
            }
        }
    }

    /// 带 k 上刚放上来、拿走的那几件事
    pub fn belt(
        &self,
        k: usize,
        when: When,
        now: u32,
        arms: &mut [Arm],
        belts: &mut [Belt],
        trips: &mut Wheel,
    ) {
        if belts[k].news.is_empty() {
            return;
        }
        let mut news = std::mem::take(&mut belts[k].news);
        let (speed, only) = (belts[k].speed, belts[k].only);
        // 走这么多小段最少几帧，还差几帧以内看得到的按看得到的那一帧算
        let after = |i: usize, dist: i32| {
            let w = if dist > 0 {
                ((dist + speed - 1) / speed) as u32
            } else {
                0
            };
            now + w.max(when.lag(i))
        };
        for x in news.drain(..) {
            match x {
                News::Put {
                    at,
                    item,
                    n,
                    shoved,
                } => {
                    for &(i, a) in &self.pick[k] {
                        match arms[i].nap {
                            // 摸得到的货中心在 a − 5 ～ a + 8；被推回来的可能又摸得到
                            Nap::Blind if shoved && at >= a - 5 => {
                                trips.sooner(i, now, after(i, 0))
                            }
                            Nap::Blind if at <= a + 8 => trips.sooner(i, now, after(i, a - 5 - at)),
                            Nap::Refused if only == MIXED => trips.sooner(i, now, after(i, 0)),
                            _ => {}
                        }
                    }
                    for &(i, a) in &self.drop[k] {
                        let arm = &arms[i];
                        if !matches!(arm.nap, Nap::Packed { .. }) || arm.pile <= 1 {
                            continue;
                        }
                        // 叠得上去的货中心在 a − 9 ～ a + 9 时碰得着
                        if shoved && at >= a - 9 {
                            trips.sooner(i, now, after(i, 0));
                        } else if at <= a + 9 && item == arm.item && n < arm.pile {
                            trips.sooner(i, now, after(i, a - 9 - at));
                        }
                    }
                }
                News::Gone { ahead, behind } => {
                    for &(i, a) in &self.drop[k] {
                        let Nap::Packed { owed } = arms[i].nap else {
                            continue;
                        };
                        if behind < a {
                            let dist = if ahead == i32::MAX { 0 } else { a + 6 - ahead };
                            trips.sooner(i, now, after(i, dist));
                        } else if owed > 0 {
                            // 前面走了一个，后面的能多走一格
                            arms[i].nap = Nap::Packed { owed: owed - 1 };
                            if owed == 1 {
                                trips.sooner(i, now, after(i, 0));
                            }
                        }
                    }
                }
            }
        }
        belts[k].news = news;
    }
}
