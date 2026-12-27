//! 时间轮：谁哪一帧有事，提前登记在那一帧；每帧只看登记的，按编号从小到大。一个登记的都没有的帧直接跳过去。
use crate::NEVER;

/// 最多提前登记这么多帧；更远的先登记到最远，到时候再往后挪
const TURN: u32 = 1024;
const SLOTS: usize = TURN as usize;

pub struct Wheel {
    /// 每帧几组（一组 64 个），几组算一捆（一帧最多 64 捆）
    words: usize,
    pack: usize,
    bits: Vec<u64>,
    /// 每帧哪几捆里有登记的
    some: Vec<u64>,
    /// 哪几帧有登记的
    busy: [u64; SLOTS / 64],
    /// 每个人下一次有事是第几帧，NEVER 是等人叫
    due: Vec<u32>,
}

impl Wheel {
    pub fn new(due: Vec<u32>) -> Self {
        let words = due.len().div_ceil(64).max(1);
        let mut w = Wheel {
            words,
            pack: words.div_ceil(64),
            bits: vec![0; words * SLOTS],
            some: vec![0; SLOTS],
            busy: [0; SLOTS / 64],
            due,
        };
        for i in 0..w.due.len() {
            if w.due[i] != NEVER {
                w.mark(i, w.due[i].min(TURN - 1));
            }
        }
        w
    }

    /// 第 i 个下一次有事是第几帧
    #[inline]
    pub fn due(&self, i: usize) -> u32 {
        self.due[i]
    }

    #[inline]
    fn mark(&mut self, i: usize, t: u32) {
        let (slot, k) = ((t % TURN) as usize, i / 64);
        self.bits[slot * self.words + k] |= 1 << (i % 64);
        self.some[slot] |= 1 << (k / self.pack);
        self.busy[slot / 64] |= 1 << (slot % 64);
    }

    /// 从第 t 帧起，头一个有人登记的是第几帧（没有就是 NEVER）
    pub fn first(&self, t: u32) -> u32 {
        let at = (t % TURN) as usize;
        let mut k = at / 64;
        let mut m = self.busy[k] & (!0 << (at % 64));
        for _ in 0..=SLOTS / 64 {
            if m != 0 {
                let slot = (k * 64) as u32 + m.trailing_zeros();
                return t + (slot.wrapping_sub(t) % TURN);
            }
            k = (k + 1) % (SLOTS / 64);
            m = self.busy[k];
        }
        NEVER
    }

    /// 取走第 now 帧登记的编号最小的一个。做到一半又叫起来的（编号比正在做的大）这一帧也轮得到
    #[inline]
    pub fn pop(&mut self, now: u32) -> Option<usize> {
        let slot = (now % TURN) as usize;
        loop {
            let m = self.some[slot];
            if m == 0 {
                self.busy[slot / 64] &= !(1 << (slot % 64));
                return None;
            }
            let from = m.trailing_zeros() as usize * self.pack;
            for k in from..(from + self.pack).min(self.words) {
                let w = &mut self.bits[slot * self.words + k];
                if *w != 0 {
                    let i = k * 64 + w.trailing_zeros() as usize;
                    *w &= *w - 1;
                    return Some(i);
                }
            }
            self.some[slot] &= m - 1;
        }
    }

    /// 到没到点：登记得太远、先挪到最远那一帧的，这时再往后登记
    #[inline]
    pub fn ready(&mut self, i: usize, now: u32) -> bool {
        let due = self.due[i];
        if due > now {
            if due != NEVER {
                self.mark(i, due.min(now + TURN - 1));
            }
            return false;
        }
        true
    }

    /// 第 now 帧做完了，下一次是第 due 帧（不能早过下一帧）
    #[inline]
    pub fn next(&mut self, i: usize, now: u32, due: u32) {
        self.due[i] = due;
        if due != NEVER {
            self.mark(i, due.clamp(now + 1, now + TURN - 1));
        }
    }

    /// 等人叫的：叫它在第 t 帧起来。自己定好了时间的不动它
    #[inline]
    pub fn call(&mut self, i: usize, t: u32) {
        if self.due[i] == NEVER {
            self.due[i] = t;
            self.mark(i, t);
        }
    }

    /// 叫早一点：第 t 帧起来（本来更早就照旧）。t 不能早过 now
    #[inline]
    pub fn sooner(&mut self, i: usize, now: u32, t: u32) {
        if t < self.due[i] {
            self.due[i] = t;
            self.mark(i, t.min(now + TURN - 1));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 和「每帧从头到尾看一遍谁到点了」对：谁在哪一帧起来、先后都要一样。几千个人、隔几千帧的都有
    #[test]
    fn same_as_looking_at_everyone() {
        let mut x = 7u64;
        let mut below = |n: usize| {
            x = x
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            (x >> 33) as usize % n
        };
        for n in [1, 63, 64, 65, 700, 4096, 4097, 9000] {
            let mut due: Vec<u32> = (0..n)
                .map(|_| [NEVER, below(5) as u32, below(6000) as u32][below(3)])
                .collect();
            let mut w = Wheel::new(due.clone());
            let (mut t, mut woken) = (0, 0);
            while woken < 30_000 {
                let mut next = 0;
                while let Some(i) = w.pop(t) {
                    if !w.ready(i, t) {
                        continue;
                    }
                    let want = (next..n).find(|&k| due[k] <= t);
                    assert_eq!(Some(i), want, "{n} 个，第 {t} 帧");
                    (next, woken) = (i + 1, woken + 1);
                    due[i] = [NEVER, t + 1 + below(40) as u32, below(9000) as u32][below(3)];
                    w.next(i, t, due[i]);
                    due[i] = due[i].max(t + 1);
                    // 叫别人：编号大的这一帧就起得来
                    for _ in 0..below(4) {
                        let j = below(n);
                        let at = t + (j <= i) as u32 + [0, below(3000) as u32][below(2)];
                        if below(4) > 0 {
                            w.sooner(j, t, at);
                            due[j] = due[j].min(at);
                        } else if due[j] == NEVER {
                            w.call(j, t + 1);
                            due[j] = t + 1;
                        }
                    }
                }
                let least = *due.iter().min().unwrap();
                assert!(least > t, "{n} 个，第 {t} 帧有人没叫到");
                if least == NEVER {
                    w.sooner(below(n), t, t + 1);
                    due = w.due.clone();
                }
                // 跳到下一个有人登记的帧，不能跳过头
                let least = *due.iter().min().unwrap();
                t = w.first(t + 1);
                assert!(t <= least, "{n} 个，跳到第 {t} 帧，第 {least} 帧就有人");
            }
        }
    }
}
