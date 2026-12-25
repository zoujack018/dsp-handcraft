//! 出图后把整张蓝图逐帧跑一遍（每秒 60 帧，满电），量每种成品一分钟真能出多少。
//!
//! 纸面上算够的图不一定够：分拣器来回要时间，料来得不巧就隔一个漏一个（docs/game-rules.md 第 3 条，用户 12/23 实测 7 张）。
//! 输入是 src/emit/flow-net.js 从蓝图读出的网络。工厂和分拣器在头一分钟里先后开工（无人机一台台建起来），先后由 seed 定。
//! 参照是开发仓库 out/yield-1223/tools/sim3.mjs，结果一个不差（tests/）。
mod bell;
pub mod belt;
mod net;
mod wheel;

pub use belt::{Belt, Cargo};
pub use net::{run, run_exits, Answer, Goal, Net, Order};

use bell::{Bell, When};
use net::{End, Fac};
use wheel::Wheel;

/// 一帧的工时
const FRAME: i64 = 10_000;
/// 喷涂机最多存多少次（推断：游戏数据里没导出，只影响存量）
const COATER_CAP: i32 = 300;
/// 一次装得下几种原料、产物
const KINDS: usize = 8;

/// 增产剂：每个货物喷几点、一瓶喷几次
fn spray_of(item: u32) -> Option<(i32, i32)> {
    match item {
        1141 => Some((1, 12)),
        1142 => Some((2, 24)),
        1143 => Some((4, 60)),
        _ => None,
    }
}
/// 几点增产：多出的产物、快多少
const BONUS: [f64; 11] = [
    0.0, 0.125, 0.2, 0.225, 0.25, 0.275, 0.3, 0.325, 0.35, 0.375, 0.4,
];
const HASTE: [f64; 11] = [0.0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5];

struct Plant<'a> {
    f: &'a Fac,
    got: [i32; KINDS],
    inc: [i32; KINDS],
    out: [i32; KINDS],
    time: i64,
    bonus: i64,
    pace: i64,
    plus: i64,
    on: bool,
    /// 被分拣器、上下层动过了：缺料、堵着睡着的要叫醒
    poked: bool,
    /// 还收不收料（哪种都没满到头）
    open: bool,
    /// 存料、成品、快慢变过几次：没变的话，上次没东西可递的这次照样没有（relay）
    turn: u32,
    /// 刚出了成品：叫醒从这里取货、睡着的分拣器
    fresh: bool,
}

/// 睡到有人叫
const NEVER: u32 = u32::MAX;

/// 分拣器睡着在等什么。每帧醒来看一眼的话，九成多是白看；谁动了它等的东西，谁来叫它
#[derive(Clone, Copy, Debug, PartialEq)]
enum Nap {
    /// 没睡，或者自己算好了几时醒
    No,
    /// 等带上的货过来（最早几时到算好了）：新放上来的货可能更早到；工厂满了要按另一个节拍歇
    Blind,
    /// 带上有货，工厂不收这种
    Refused,
    /// 工厂满了，隔 every 帧看一眼，下一眼在 next
    Full { next: u32, every: u32 },
    /// 带上没口子放货；owed：前面还得先拿走几个才轮得到（0 是算好了几时醒）
    Packed { owed: i32 },
}

impl Plant<'_> {
    /// 来了料、拿走了成品
    fn poke(&mut self) {
        self.poked = true;
        self.turn += 1;
        self.open = self.wants_any();
    }

    /// 第 i 种原料存到多少就不再收
    fn cap(&self, i: usize) -> i32 {
        if self.f.lab {
            if self.f.spend > 5_400_000 {
                6
            } else {
                3 * ((self.pace + 5001) / 10_000) as i32 + 3
            }
        } else {
            self.f.takes[i].1 * ((self.pace * 180 / self.f.spend) as i32 + 1).max(2)
        }
    }

    fn wants(&self, item: u32) -> bool {
        self.f
            .takes
            .iter()
            .position(|x| x.0 == item)
            .is_some_and(|i| self.got[i] < self.cap(i))
    }

    fn wants_any(&self) -> bool {
        (0..self.f.takes.len()).any(|i| self.got[i] < self.cap(i))
    }

    fn clogged(&self, i: usize) -> bool {
        let (n, have) = (self.f.gives[i].1, self.out[i]);
        if self.f.lab {
            have + n > 10 * ((self.pace + 9999) / 10_000) as i32
        } else {
            match self.f.kind {
                1 => have + n > 100,
                4 => have > n * 9,
                _ => have > n * 19,
            }
        }
    }

    fn deliver(&mut self) {
        self.fresh = true;
        for (o, g) in self.out.iter_mut().zip(&self.f.gives) {
            *o += g.1;
        }
    }

    /// 干活；返回下一次有事是第几帧，NEVER 是缺料或者堵着，等人来动它
    fn work(&mut self, now: u32) -> u32 {
        let next = self.advance(now);
        self.turn += 1;
        self.open = self.wants_any();
        next
    }

    fn advance(&mut self, now: u32) -> u32 {
        let f = self.f;
        if self.bonus >= f.spend * 10 {
            self.deliver();
            self.bonus -= f.spend * 10;
        }
        if self.time >= f.spend {
            self.on = false;
            if (0..f.gives.len()).any(|i| self.clogged(i)) {
                return NEVER;
            }
            self.deliver();
            self.plus = 0;
            self.pace = f.speed;
            self.time -= f.spend;
        }
        if !self.on {
            for (i, x) in f.takes.iter().enumerate() {
                self.inc[i] = self.inc[i].max(0);
                if self.got[i] < x.1 || self.got[i] == 0 {
                    self.time = 0;
                    return NEVER;
                }
            }
            let mut level = if f.takes.is_empty() { 0 } else { 10 };
            for (i, x) in f.takes.iter().enumerate() {
                let (have, use_n) = (self.got[i], x.1);
                let each = self.inc[i] / have;
                let odd = self.inc[i] - each * have - (have - use_n);
                self.got[i] = have - use_n;
                self.inc[i] -= each * use_n + odd.max(0);
                level = level.min(each);
                if self.got[i] == 0 {
                    self.inc[i] = 0;
                }
            }
            let level = level.max(0) as usize;
            if f.extra {
                self.plus = (f.speed as f64 * BONUS[level] * 10.0 + 0.1).floor() as i64;
                self.pace = f.speed;
            } else {
                self.plus = 0;
                self.pace = (f.speed as f64 * (1.0 + HASTE[level]) + 0.1).floor() as i64;
            }
            self.on = true;
        }
        // 一帧帧加到做完（或者多出的那份攒满）为止，中间没有别的事，直接跳过去
        let frames = |left: i64, each: i64| {
            if left <= 0 {
                0
            } else if each <= 0 {
                i64::MAX
            } else {
                (left + each - 1) / each
            }
        };
        let n = frames(f.spend - self.time, self.pace)
            .min(frames(f.spend * 10 - self.bonus, self.plus));
        self.time += n * self.pace;
        self.bonus += n * self.plus;
        now + (n as u32).max(1)
    }
}

/// 叠着的研究站：下面一座往上递原料，上面一座往下递成品。返回递没递东西
fn relay(p: &mut [Plant], low: usize, up: usize) -> bool {
    let (a, b) = if low < up {
        let (l, r) = p.split_at_mut(up);
        (&mut l[low], &mut r[0])
    } else {
        let (l, r) = p.split_at_mut(low);
        (&mut r[0], &mut l[up])
    };
    let spare = if a.f.spend > 5_400_000 {
        1
    } else {
        1 + (a.pace / 20_000) as i32
    };
    let mut moved = false;
    for i in 0..a.f.takes.len() {
        let keep = a.f.takes[i].1 + spare;
        if b.got[i] < b.cap(i) && a.got[i] >= keep {
            let n = (a.got[i] - keep).min(5);
            let x = n * a.inc[i] / a.got[i];
            a.got[i] -= n;
            a.inc[i] -= x;
            b.got[i] += n;
            b.inc[i] += x;
            if n > 0 {
                b.poke();
                moved = true;
            }
        }
    }
    if moved {
        a.open = a.wants_any(); // 往上递了料，下面这座又收得下了
        a.turn += 1;
    }
    let room = 10 * ((a.pace + 9999) / 10_000) as i32 - 2;
    if a.out[0] < room && b.out[0] > 0 {
        let n = (room - a.out[0]).min(b.out[0]);
        a.out[0] += n;
        a.fresh = true;
        b.out[0] -= n;
        a.turn += 1;
        b.poke();
        moved = true;
    }
    moved
}

#[derive(Clone, Copy, PartialEq)]
enum Stage {
    Pick,
    Drop,
}

struct Arm {
    from: End,
    to: End,
    /// 去一趟、回一趟各几帧
    trip: u32,
    filter: u32,
    /// 一趟最多拿几叠、放货叠几层、是不是来回不用等（集装分拣器满级）
    max: i32,
    pile: i32,
    fast: bool,
    wait: i64,
    stage: Stage,
    time: i64,
    idle: i32,
    item: u32,
    stacks: i32,
    n: i32,
    inc: i32,
    /// 这一帧之前没事可做（在路上、工厂不要料歇着）
    wake: u32,
    /// 上次没放下时那条带的 turn
    stuck: Option<u32>,
    /// 这一帧以前、带上没有新放的货时，摸不到东西
    blind: (u32, u32),
    /// 带上那种货工厂不收时，工厂的 turn
    refused: Option<u32>,
    nap: Nap,
}

impl Arm {
    fn pick(
        &mut self,
        now: u32,
        belts: &mut [Belt],
        plants: &mut [Plant],
    ) -> Option<(u32, i32, i32)> {
        if let End::Belt(k, at) = self.from {
            return self.pick_belt(now, &mut belts[k], at, plants);
        }
        match self.from {
            End::Belt(..) => None,
            End::Plant(f) => {
                let i = (0..plants[f].f.gives.len()).find(|&i| {
                    plants[f].out[i] > 0 && self.takes(plants, plants[f].f.gives[i].0)
                })?;
                plants[f].out[i] -= 1;
                plants[f].poke();
                Some((plants[f].f.gives[i].0, 1, 0))
            }
        }
    }

    /// 这种货拿不拿
    fn takes(&self, plants: &[Plant], item: u32) -> bool {
        (self.filter == 0 || item == self.filter)
            && (self.item == 0 || item == self.item)
            && match self.to {
                End::Plant(f) => plants[f].wants(item),
                End::Belt(..) => true,
            }
    }

    fn pick_belt(
        &mut self,
        now: u32,
        b: &mut Belt,
        at: i32,
        plants: &[Plant],
    ) -> Option<(u32, i32, i32)> {
        if now < self.blind.0 && self.blind.1 == b.puts {
            return None;
        }
        // 工厂没变过、带上只有一种货：上次不收，这次照样不收
        let state = match self.to {
            End::Plant(f) => plants[f].turn,
            End::Belt(..) => 0,
        };
        if self.refused == Some(state) && b.only != belt::MIXED {
            return None;
        }
        self.refused = None;
        match b.reach(at - 2) {
            Err(wait) => {
                self.blind = (now.saturating_add(wait as u32), b.puts);
                None
            }
            Ok(i) if self.takes(plants, b.cargo(i).item) => {
                let c = b.remove(i);
                Some((c.item, c.n, c.inc))
            }
            Ok(_) => {
                // 手里拿着东西时不记：放下以后收什么又不一样
                if self.item == 0 {
                    self.refused = Some(state);
                }
                None
            }
        }
    }

    fn hold(&mut self, (item, n, inc): (u32, i32, i32)) {
        self.item = item;
        self.stacks += 1;
        self.n += n;
        self.inc += inc;
    }

    fn empty(&mut self) {
        self.item = 0;
        self.stacks = 0;
        self.n = 0;
        self.inc = 0;
    }

    fn full_plant(&self, plants: &[Plant]) -> bool {
        matches!(self.to, End::Plant(f) if !plants[f].open)
    }

    /// 放一次，返回放没放下
    fn place(&mut self, belts: &mut [Belt], plants: &mut [Plant]) -> bool {
        if let End::Belt(k, at) = self.to {
            // 会叠的每次放完都照手里的个数重数叠数，没放下也数：四件一叠，没拿满的还能接着拿
            let recount = |n: i32| if n > 0 { (n - 1) / 4 + 1 } else { 0 };
            if self.stuck == Some(belts[k].turn) {
                if self.pile > 1 {
                    self.stacks = recount(self.n);
                }
                return false;
            }
            self.stuck = None;
            if self.pile > 1 {
                let had = self.n;
                belts[k].insert_piled(at, self.item, self.pile, &mut self.n, &mut self.inc);
                self.stacks = recount(self.n);
                if self.n == had {
                    self.stuck = Some(belts[k].turn);
                }
                return self.n < had;
            }
        }
        let n = self.n / self.stacks;
        let inc = (self.inc as f64 / self.n as f64 * n as f64 + 0.5).floor() as i32;
        match self.to {
            End::Belt(k, at) => {
                if !belts[k].insert(at, self.item, n, inc) {
                    self.stuck = Some(belts[k].turn);
                    return false;
                }
            }
            End::Plant(f) => {
                if let Some(i) = plants[f].f.takes.iter().position(|x| x.0 == self.item) {
                    plants[f].got[i] += n;
                    plants[f].inc[i] += inc;
                    plants[f].poke();
                }
            }
        }
        self.stacks -= 1;
        self.n -= n;
        self.inc -= inc;
        true
    }

    /// 对拍用：上次没拿到、没放下的都不记，下一帧真去试
    fn forget(&mut self) {
        self.blind = (0, 0);
        self.refused = None;
        self.stuck = None;
    }

    /// 倒着数的等待：还没到就再等一帧
    fn resting(&mut self) -> bool {
        let r = self.idle >= 1;
        self.idle -= 1;
        r
    }

    fn step(&mut self, now: u32, belts: &mut [Belt], plants: &mut [Plant]) {
        match self.stage {
            Stage::Pick => {
                let more = self.item == 0 || self.stacks < self.max;
                if more && !(matches!(self.to, End::Plant(_)) && self.resting()) {
                    if self.full_plant(plants) {
                        self.idle = 9;
                    } else if let Some(x) = self.pick(now, belts, plants) {
                        self.hold(x);
                        self.time = 0;
                    }
                }
                if self.item == 0 {
                    self.time = 0;
                    self.rest(now, plants);
                    self.await_source(plants);
                    self.doze(now, belts, plants);
                    return;
                }
                self.time += FRAME;
                if self.stacks == self.max || self.time >= self.wait {
                    self.time = 0;
                    self.stage = Stage::Drop;
                    self.wake = now + self.trip.max(1);
                }
            }
            Stage::Drop => {
                if self.resting() {
                    return;
                }
                if self.full_plant(plants) {
                    self.idle = 10;
                    self.rest(now, plants);
                    return;
                }
                let did = self.place(belts, plants);
                if self.stacks == 0 {
                    self.empty();
                    self.stage = Stage::Pick;
                    self.wake = now + self.trip.max(2);
                } else if !did {
                    self.squeeze(now, belts);
                }
            }
        }
    }

    /// 空着手、工厂里还没有能拿的成品：睡到它出货
    fn await_source(&mut self, plants: &[Plant]) {
        if let (End::Plant(f), End::Belt(..)) = (self.from, self.to) {
            let p = &plants[f];
            let any = (0..p.f.gives.len())
                .any(|i| p.out[i] > 0 && (self.filter == 0 || self.filter == p.f.gives[i].0));
            if !any {
                self.wake = NEVER;
            }
        }
    }

    /// 歇着的那几帧什么也不做：直接睡过去。工厂满着的话睡到它又收得下，醒来的时刻还是原来的节拍
    /// （空着手隔 10 帧看一眼，拿着东西隔 11 帧）
    fn rest(&mut self, now: u32, plants: &[Plant]) {
        if self.idle > 0 {
            let next = now + 1 + self.idle as u32;
            self.idle = 0;
            if self.full_plant(plants) {
                let every = if self.item == 0 { 10 } else { 11 };
                self.nap = Nap::Full { next, every };
                self.wake = NEVER;
            } else {
                self.wake = next;
            }
        }
    }

    /// 空着手、这一帧没拿到带上的货：没有别的动静的话，几时再看才有用
    fn doze(&mut self, now: u32, belts: &[Belt], plants: &[Plant]) {
        let End::Belt(k, _) = self.from else { return };
        if self.wake != 0 {
            return;
        }
        let b = &belts[k];
        let state = match self.to {
            // 满着的下一帧要改按另一个节拍歇
            End::Plant(f) if !plants[f].open => return,
            End::Plant(f) => plants[f].turn,
            End::Belt(..) => 0,
        };
        if self.blind.1 == b.puts && self.blind.0 > now + 1 {
            self.nap = Nap::Blind;
            self.wake = self.blind.0;
        } else if self.refused == Some(state) && b.only != belt::MIXED {
            self.nap = Nap::Refused;
            self.wake = NEVER;
        }
    }

    /// 拿满了、带上放不下：没有别的动静的话，几时再试才有用
    fn squeeze(&mut self, now: u32, belts: &[Belt]) {
        let End::Belt(k, at) = self.to else { return };
        if self.wake != 0 || self.stuck != Some(belts[k].turn) {
            return;
        }
        let fill = (self.pile > 1).then_some((self.item, self.pile));
        let (w, owed) = belts[k].opening(at, fill);
        if owed > 0 || w > 1 {
            self.nap = Nap::Packed { owed };
            self.wake = if owed > 0 {
                NEVER
            } else {
                now.saturating_add(w as u32)
            };
        }
    }

    /// 满级的集装分拣器：一帧里拿两次、放两次，不用来回
    fn step_both(&mut self, now: u32, belts: &mut [Belt], plants: &mut [Plant]) {
        self.both(now, belts, plants);
        if self.item == 0 {
            self.rest(now, plants);
            self.await_source(plants);
            self.doze(now, belts, plants);
        } else if self.stacks >= self.max {
            self.rest(now, plants);
            self.squeeze(now, belts);
        }
    }

    fn both(&mut self, now: u32, belts: &mut [Belt], plants: &mut [Plant]) {
        for _ in 0..2 {
            if self.item != 0 && self.stacks >= self.max {
                continue;
            }
            if matches!(self.to, End::Plant(_)) {
                if self.resting() {
                    break;
                }
                if self.full_plant(plants) {
                    self.idle = 9;
                    break;
                }
            }
            match self.pick(now, belts, plants) {
                Some(x) => self.hold(x),
                None => break,
            }
        }
        for _ in 0..2 {
            if self.item == 0 || self.stacks == 0 {
                self.empty();
                break;
            }
            if self.resting() {
                break;
            }
            if self.full_plant(plants) {
                self.idle = 10;
                break;
            }
            let did = self.place(belts, plants);
            if self.stacks == 0 {
                self.empty();
                break;
            }
            if !did || matches!(self.to, End::Belt(..)) && self.pile > 1 {
                break;
            }
        }
    }
}

struct Coater {
    on: Option<(usize, i32)>,
    feed: (usize, i32),
    time: i32,
    left: i32,
    extra: i32,
    item: u32,
}

impl Coater {
    fn step(&mut self, belts: &mut [Belt]) {
        if self.left + self.extra < COATER_CAP {
            self.refill(&mut belts[self.feed.0]);
        }
        let Some((k, at)) = self.on else { return };
        let b = &mut belts[k];
        if self.time < 10_000 {
            self.time += b.speed * 1000;
        }
        let Some((points, _)) = spray_of(self.item).filter(|_| self.time >= 10_000) else {
            return;
        };
        let Some(i) = b.covering(at) else { return };
        let c = b.cargo_mut(i);
        let n = c.n.min(self.left + self.extra);
        if n * points > c.inc {
            self.time -= 10_000;
            c.inc = n * points;
            self.extra -= n;
            if self.extra < 0 {
                self.left += self.extra;
                self.extra = 0;
                if self.left <= 0 {
                    self.left = 0;
                    self.item = 0;
                }
            }
        }
    }

    fn refill(&mut self, b: &mut Belt) {
        let at = self.feed.1;
        let Some(i) = b.covering(at) else { return };
        let item = b.cargo(i).item;
        if item != self.item && self.left == 0 {
            self.item = 0;
        }
        let Some((_, times)) = spray_of(item) else {
            return;
        };
        if self.item == 0 {
            self.item = item;
        }
        if self.item != item {
            return;
        }
        let Some(i) = b.reach(at - 2).ok().filter(|&i| b.cargo(i).item == item) else {
            return;
        };
        let c = b.remove(i);
        let mut inc = c.inc;
        for j in 0..c.n {
            let q = ((inc as f64 / (c.n - j) as f64 + 0.5).floor() as i32).min(10);
            self.left += times;
            self.extra += (times as f64 * BONUS[q as usize] + 0.1).floor() as i32;
            inc -= q;
        }
    }
}

type Pile = Option<(u32, i32, i32)>;

struct Piler {
    from: usize,
    to: usize,
    time: i32,
    cool: i32,
    /// 等第二个货物等几帧（看两头带子慢的那条）
    patience: i32,
    first: Pile,
    second: Pile,
}

impl Piler {
    fn step(&mut self, belts: &mut [Belt]) {
        let b = &mut belts[self.from];
        self.cool = (self.cool - 1).max(0);
        if self.time < 10_000 {
            self.time += b.speed * 1000;
        }
        let go = self.time >= 10_000;
        let room = if go {
            self.second.is_none()
        } else {
            self.first.is_none()
        };
        if room && b.front().is_some() {
            let c = b.pop_front();
            if go && self.first.is_some() {
                self.second = self.first.take();
            }
            self.first = Some((c.item, c.n, c.inc));
            if go {
                self.cool = self.patience;
                self.time -= 10_000;
            }
        }
        let o = &mut belts[self.to];
        let Some(gap) = o.head_gap() else { return };
        let mut put = |(item, n, inc): (u32, i32, i32)| o.put(gap + 4, item, n, inc);
        match (self.first, self.second) {
            (Some(a), Some(b)) => {
                if a.0 == b.0 {
                    let (n, inc) = (a.1 + b.1, a.2 + b.2);
                    if n > 4 {
                        let x = (inc as f64 / n as f64 * 4.0 + 0.5).floor() as i32;
                        put((a.0, 4, x));
                        self.first = Some((a.0, n - 4, inc - x));
                    } else {
                        put((a.0, n, inc));
                        self.first = None;
                    }
                } else {
                    put(b);
                }
                self.second = None;
            }
            (Some(a), None) if self.cool == 0 => {
                put(a);
                self.first = None;
            }
            _ => {}
        }
    }
}

/// 四向分流器，没设优先口、过滤（游戏的 UpdateSplitter）：每帧每条送进来的带把末端那个货物整个挪到一条出去的带头上，
/// 从排头找第一条带头有空的，用过的挪到队尾；都没空就停着
pub struct Fan {
    pub from: Vec<usize>,
    pub to: Vec<usize>,
}

impl Fan {
    pub fn new(from: Vec<usize>, to: Vec<usize>) -> Self {
        Fan { from, to }
    }

    pub fn step(&mut self, belts: &mut [Belt]) {
        // 先看哪几条末端有货，再一条条来。用过的挪到队尾以后，后面几条还照挪之前的位置算（游戏就这么写）
        let mut ready = [(0, 0); 4];
        let mut n = 0;
        for (i, &k) in self.from.iter().enumerate().take(4) {
            if belts[k].front().is_some() {
                ready[n] = (i, k);
                n += 1;
            }
        }
        for &(i, k) in &ready[..n] {
            let mut outs = self.to.iter().enumerate();
            let Some((o, j, gap)) = outs.find_map(|(o, &j)| belts[j].head_gap().map(|g| (o, j, g)))
            else {
                continue;
            };
            let c = belts[k].pop_front();
            belts[j].put(gap + 4, c.item, c.n, c.inc);
            self.from[i..].rotate_left(1);
            self.to[o..].rotate_left(1);
        }
    }
}

/// 和参照一样的随机数：头一分钟里谁先开工
struct Dice(u64);
impl Dice {
    fn new(seed: u32) -> Self {
        let mut d = Dice(seed as u64 * 7919 + 1);
        for _ in 0..5 {
            d.roll();
        }
        d
    }
    fn roll(&mut self) -> f64 {
        self.0 = self.0 * 48271 % 2_147_483_647;
        self.0 as f64 / 2_147_483_647.0
    }
    fn start(&mut self, seed: u32) -> u32 {
        if seed == 0 {
            0
        } else {
            (self.roll() * 3600.0).floor() as u32
        }
    }
}
