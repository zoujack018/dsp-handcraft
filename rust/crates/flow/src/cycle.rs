//! 转圈了没有：开工先后定了以后，往后每一帧都是定死的，没有随机。某一帧开头的整个状态和以前某一帧一模一样，
//! 从那以后就全是重复，不用再跑：送走多少照这一圈数出来，和一直跑到底一个不差。
//!
//! 状态里的时刻都写成「离现在几帧」；睡着的几时再看、上次没成的记号都不算，它们只省事，不改结果。
//! 真实的线多半开工两三分钟就转起圈来（一圈几百到几万帧），以前要一直跑到第 23 分钟。
use crate::sim::Sim;
use crate::{ripen, Nap, Stage, Wheel, NEVER};

/// 比这还远的时刻当成「没个头」（一次试跑最多两百多万帧）
const FAR: u32 = 1 << 30;
/// 第一次记在第几帧：头一分钟里工厂和分拣器先后开工，还没稳
const FIRST: u64 = 4800;
/// 每次记的比上次晚几分之一、记着的留到几倍的时候：留得越久，越长的圈也认得出来
const STEP: f64 = 1.25;
const KEEP: f64 = 2.2;
/// 记一帧时挑几台正在干活的工厂，这几台都对上了才整份对
const PROBES: usize = 3;
/// 送走的最多记这么多份（一份 12 字节，共 12 MB：浏览器里地方有限）。记满了，记着的几帧都作废，从头再记
pub(crate) const SENT: usize = 1 << 20;

fn rel(due: u32, now: u32) -> i64 {
    match due {
        NEVER => -1,
        x if x >= FAR => -2,
        x => x.saturating_sub(now) as i64,
    }
}

/// 工厂满着、分拣器隔几帧看一眼：下一眼离现在几帧；过了点还没人叫醒的，只看踩在哪一拍上
fn beat(next: u32, every: u32, now: u32) -> i64 {
    if next >= now {
        (next - now) as i64
    } else {
        -(((now - next) % every) as i64)
    }
}

/// 把第 now 帧开头的整个状态按固定的先后一个数一个数地交给 f；f 回 false 就停，返回走没走完。变得勤的放前面，对不上时早点看出来。
/// 记着「上次没成」「几时再看」的都不算状态：叫得早一点晚一点，做成的事一件不差（tests/awake.rs）。
/// nap(第几根分拣器, 下一眼是第几帧, 踩的拍子)：给出这一项该交哪个数
fn walk(
    s: &Sim,
    now: u32,
    nap: impl Fn(usize, u32, i64) -> i64,
    mut f: impl FnMut(i64) -> bool,
) -> bool {
    macro_rules! put {
        ($($x:expr),+ $(,)?) => {{ $( if !f($x as i64) { return false; } )+ }};
    }
    for (i, p) in s.plants.iter().enumerate() {
        put!(rel(s.wheel.due(i), now), p.got[0], p.out[0]);
    }
    for (i, a) in s.arms.iter().enumerate() {
        let due = match a.nap {
            Nap::No | Nap::Full { .. } => rel(s.wheel.due(s.ids.arms + i), now),
            _ => -3,
        };
        put!(due, a.n);
    }
    if !s.pairs.is_empty() {
        put!(now & 3); // 叠着的研究站每 4 帧递一次
    }
    for q in s.quota.iter().flatten() {
        put!(q.at(now));
    }
    for p in &s.plants {
        for i in 0..p.takes.len() {
            put!(p.got[i], p.inc[i]);
        }
        for i in 0..p.gives.len() {
            put!(p.out[i]);
        }
        put!(p.time, p.bonus, p.pace, p.plus, p.on);
    }
    for (i, a) in s.arms.iter().enumerate() {
        let wait = !a.fast && a.stage == Stage::Pick && a.item != 0; // 等着凑满的，等了几帧
                                                                     // idle 减到 0 以下还往下减，都是「不用歇」
        put!(
            a.stage == Stage::Drop,
            a.back.saturating_sub(now),
            if wait { now - a.held } else { 0 },
            a.idle.max(0),
            a.item,
            a.stacks,
            a.inc
        );
        if let Nap::Full { next, every } = a.nap {
            put!(every, nap(i, next, beat(next, every, now)));
        }
    }
    for h in &s.heads {
        put!(h.free > now);
    }
    for c in &s.coats {
        let pace = c.on.map_or(0, |(k, _)| s.belts[k].speed * 1000);
        let time = if pace > 0 {
            ripen(c.time, pace, now - c.seen)
        } else {
            0
        };
        put!(time, c.left, c.extra, c.item);
    }
    for p in &s.pilers {
        let frames = now - p.seen;
        put!(
            ripen(p.time, s.belts[p.from].speed * 1000, frames),
            (p.cool - frames as i32).max(0)
        );
        for x in [p.first, p.second] {
            match x {
                None => put!(0),
                Some((item, n, inc)) => put!(item, n, inc),
            }
        }
    }
    for x in &s.fans {
        for &k in x.from.iter().chain(&x.to) {
            put!(k);
        }
    }
    s.belts.iter().all(|b| b.walk(&mut f))
}

/// 记着的一帧
struct Mark {
    t: u64,
    /// 先对的几台工厂：第几台、那时离下一次有事几帧
    probes: Vec<(usize, u32)>,
    words: Vec<i64>,
    /// 等工厂腾地方的分拣器：(下一眼是第几帧, 踩的拍子)
    naps: Vec<(u32, i64)>,
}

/// 看着转没转圈
pub(crate) struct Watch {
    /// 几时看一眼：该再记一帧了，或者记着的哪一帧可能又来了一回（没有就是 u64::MAX）
    pub next: u64,
    /// 几时再记一帧
    due: u64,
    marks: Vec<Mark>,
}

impl Watch {
    pub fn new() -> Self {
        Watch {
            next: FIRST,
            due: FIRST,
            marks: Vec::new(),
        }
    }

    /// 不看
    pub fn shut() -> Self {
        Watch {
            next: u64::MAX,
            due: u64::MAX,
            marks: Vec::new(),
        }
    }

    /// 先对的工厂刚定下几时干完：记着的那几帧，从第 t 帧起最早几时可能又来一回
    pub fn aim(&mut self, t: u64, wheel: &Wheel) {
        let again = self.marks.iter().filter_map(|m| m.again(t, wheel)).min();
        self.next = again.unwrap_or(u64::MAX).min(self.due);
    }

    /// 看一眼（带子都已经走到第 t 帧）。第 t 帧和记着的哪一帧一模一样，就返回那一帧
    pub fn look(&mut self, t: u64, s: &mut Sim) -> Option<u64> {
        if !s.log {
            self.marks.clear(); // 送走的没记全，照它数不出来
        }
        for m in &self.marks {
            if m.again(t, &s.wheel) == Some(t) && m.near(t, &s.wheel) && m.same(s, t as u32) {
                return Some(m.t);
            }
        }
        if t >= self.due {
            self.mark(t, s);
        }
        self.aim(t + 1, &s.wheel);
        None
    }

    fn mark(&mut self, t: u64, s: &mut Sim) {
        let now = t as u32;
        // 正在干活、离做完还有几帧的工厂，隔开着挑
        let busy: Vec<(usize, u32)> = (0..s.plants.len())
            .filter_map(|i| {
                let left = rel(s.wheel.due(i), now);
                (left > 0).then_some((i, left as u32))
            })
            .collect();
        if busy.is_empty() {
            self.due = t + 7; // 一台都没在干活，对不出来，过几帧再记
            return;
        }
        let n = busy.len().min(PROBES);
        let probes = (0..n).map(|k| busy[k * busy.len() / n]).collect();
        let naps = s
            .arms
            .iter()
            .map(|a| match a.nap {
                Nap::Full { next, every } => (next, beat(next, every, now)),
                _ => (0, 0),
            })
            .collect();
        let mut words = Vec::new();
        walk(
            s,
            now,
            |_, _, beat| beat,
            |x| {
                words.push(x);
                true
            },
        );
        self.marks.retain(|m| m.t as f64 * KEEP > t as f64);
        self.marks.push(Mark {
            t,
            probes,
            words,
            naps,
        });
        self.settle(s);
        self.due = (t as f64 * STEP) as u64;
    }

    /// 记着的几帧变了：先对的是哪几台工厂、送走的从哪一帧记起
    fn settle(&self, s: &mut Sim) {
        s.probe.fill(false);
        for m in &self.marks {
            s.probe[m.probes[0].0] = true;
        }
        s.log = !self.marks.is_empty();
        match self.marks.first() {
            Some(m) => s.sent.retain(|x| x.0 as u64 >= m.t),
            None => s.sent.clear(),
        }
    }
}

impl Mark {
    /// 从第 t 帧起，先对的头一台工厂几时又离做完那么多帧（它正干着的这一轮里）
    fn again(&self, t: u64, wheel: &Wheel) -> Option<u64> {
        let (i, left) = self.probes[0];
        match wheel.due(i) {
            NEVER => None,
            due => (due.checked_sub(left)? as u64 >= t).then_some((due - left) as u64),
        }
    }

    fn near(&self, t: u64, wheel: &Wheel) -> bool {
        let near = |&(i, left): &(usize, u32)| wheel.due(i) as u64 == t + left as u64;
        self.probes.iter().all(near)
    }

    /// 现在的状态和记着的一样不一样
    fn same(&self, s: &Sim, now: u32) -> bool {
        let mut old = self.words.iter();
        walk(
            s,
            now,
            // 从那时起一直没人叫醒过（下一眼还是那一帧）：这一圈里没人看它踩在哪一拍上，往后也不会有，不用对
            |i, next, beat| {
                if self.naps[i].0 == next {
                    self.naps[i].1
                } else {
                    beat
                }
            },
            |x| old.next() == Some(&x),
        ) && old.next().is_none()
    }
}

/// 第 e 帧送走的一份，每 lap 帧又来一回：再来的那些里落在 [from, to) 的有几回
pub(crate) fn again(e: u64, lap: u64, from: u64, to: u64) -> i64 {
    let before = |x: u64| if x > e { (x - e).div_ceil(lap) - 1 } else { 0 }; // 第 x 帧以前再来过几回
    before(to) as i64 - before(from.max(e + lap)) as i64
}

#[cfg(test)]
mod tests {
    use super::again;

    #[test]
    fn again_counts_like_by_hand() {
        for e in 0..12u64 {
            for lap in 1..9 {
                for from in 0..40 {
                    for to in from..45 {
                        let slow = (1..60)
                            .map(|k| e + k * lap)
                            .filter(|x| (from..to).contains(x));
                        assert_eq!(
                            again(e, lap, from, to),
                            slow.count() as i64,
                            "{e} {lap} {from} {to}"
                        );
                    }
                }
            }
        }
    }
}
