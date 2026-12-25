//! 时间轮：谁哪一帧有事，提前登记在那一帧；每帧只看登记的，按编号从小到大。
use crate::NEVER;

/// 最多提前登记这么多帧；更远的先登记到最远，到时候再往后挪
const TURN: u32 = 4096;

pub struct Wheel {
    words: usize,
    bits: Vec<u64>,
    /// 每个人下一次有事是第几帧，NEVER 是等人叫
    due: Vec<u32>,
}

impl Wheel {
    pub fn new(due: Vec<u32>) -> Self {
        let words = due.len().div_ceil(64).max(1);
        let mut w = Wheel {
            words,
            bits: vec![0; words * TURN as usize],
            due: Vec::new(),
        };
        w.due = due;
        for i in 0..w.due.len() {
            w.mark(i, w.due[i].min(TURN - 1));
        }
        w
    }

    pub fn words(&self) -> usize {
        self.words
    }

    fn mark(&mut self, i: usize, t: u32) {
        self.bits[(t % TURN) as usize * self.words + i / 64] |= 1 << (i % 64);
    }

    /// 取走第 now 帧登记的第 k 组（一组 64 个）
    pub fn take(&mut self, now: u32, k: usize) -> u64 {
        std::mem::take(&mut self.bits[(now % TURN) as usize * self.words + k])
    }

    /// 到没到点：登记得太远、先挪到最远那一帧的，这时再往后登记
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
    pub fn next(&mut self, i: usize, now: u32, due: u32) {
        self.due[i] = due;
        if due != NEVER {
            self.mark(i, due.clamp(now + 1, now + TURN - 1));
        }
    }

    /// 睡着的叫早一点：第 t 帧起来（本来更早就照旧）。t 不能早过 now
    pub fn sooner(&mut self, i: usize, now: u32, t: u32) {
        if t < self.due[i] {
            self.due[i] = t;
            self.mark(i, t.min(now + TURN - 1));
        }
    }

    /// 等人叫的：叫它在第 t 帧起来
    pub fn call(&mut self, i: usize, t: u32) {
        if self.due[i] == NEVER {
            self.due[i] = t;
            self.mark(i, t);
        }
    }
}
