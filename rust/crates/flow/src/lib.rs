//! 出图后把整张蓝图逐帧跑一遍（每秒 60 帧，满电），量每种成品一分钟真能出多少。
//!
//! 纸面上算够的图不一定够：分拣器来回要时间，料来得不巧就隔一个漏一个（docs/game-rules.md 第 3 条，用户 12/23 实测 7 张）。
//! 输入是 src/emit/flow-net.js 从蓝图读出的网络。工厂和分拣器在头一分钟里先后开工（无人机一台台建起来），先后由 seed 定。
//! 参照是开发仓库 out/yield-1223/tools/sim3.mjs，结果一个不差（tests/）。
mod bell;
pub mod belt;
mod cycle;
mod net;
mod sim;
mod wheel;

pub use belt::{Belt, Cargo};
pub use net::{Answer, Goal, Net, Order};
pub use sim::{run, run_both, run_exits, run_plain};

use net::{End, Fac};
use wheel::Wheel;

/// 一帧的工时
const FRAME: i64 = 10_000;
/// 喷涂机、集装机攒够这么多才动一回
const RIPE: i32 = 10_000;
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

/// 一张配方的原料或者产物：(什么, 几个)。放在工厂自己身上，不用每次去别处取
#[derive(Clone, Copy)]
struct Few {
    list: [(u32, i32); KINDS],
    n: usize,
}

impl Few {
    fn new(v: &[(u32, i32)]) -> Self {
        let mut list = [(0, 0); KINDS];
        list[..v.len()].copy_from_slice(v);
        Few { list, n: v.len() }
    }
}

impl std::ops::Deref for Few {
    type Target = [(u32, i32)];
    #[inline]
    fn deref(&self) -> &Self::Target {
        &self.list[..self.n]
    }
}

struct Plant {
    lab: bool,
    kind: i32,
    /// 一次要多少工时、一帧做多少工时
    spend: i64,
    speed: i64,
    /// 喷了增产剂是多出产物（不然是加快）
    extra: bool,
    takes: Few,
    gives: Few,
    got: [i32; KINDS],
    inc: [i32; KINDS],
    out: [i32; KINDS],
    /// 每种原料存到多少就不再收（跟着快慢变）
    cap: [i32; KINDS],
    /// 哪几种原料存满了（一种一位）；上次跟送料的分拣器说的是什么
    full: u32,
    told: u32,
    time: i64,
    bonus: i64,
    pace: i64,
    plus: i64,
    on: bool,
    /// 被分拣器、上下层动过了：缺料、堵着睡着的可能要叫醒
    poked: bool,
    /// 还收不收料（哪种都没满到头）
    open: bool,
    /// 存料、快慢变过几次（研究站连成品也算）：没变的话，上次不收的、没东西可递的这次照样
    turn: u32,
    /// 刚出了成品：叫醒从这里取货、睡着的分拣器
    fresh: bool,
}

/// 睡到有人叫
const NEVER: u32 = u32::MAX;

/// 攒到够为止，每帧加 step：再过 frames 帧攒到多少
fn ripen(have: i32, step: i32, frames: u32) -> i32 {
    have + step * unripe(have, step).min(frames) as i32
}
/// 还要几帧才攒够
fn unripe(have: i32, step: i32) -> u32 {
    if have >= RIPE {
        0
    } else {
        ((RIPE - have + step - 1) / step) as u32
    }
}
/// 第 now 帧看第 k 条带
fn see(belts: &mut [Belt], k: usize, now: u32) -> &mut Belt {
    let b = &mut belts[k];
    b.catch_up(now);
    b
}

/// 分拣器睡着在等什么。每帧醒来看一眼的话，九成多是白看；谁动了它等的东西，谁来叫它
#[derive(Clone, Copy, Debug, PartialEq)]
enum Nap {
    /// 没睡，或者自己算好了几时醒
    No,
    /// 源头的工厂没有能拿的成品（没出，或者出的这边现在不收）
    Dry,
    /// 等带上的货过来（最早几时到算好了）：新放上来的货可能更早到；工厂满了要按另一个节拍歇
    Blind,
    /// 带上有货，工厂不收这种
    Refused,
    /// 工厂满了，隔 every 帧看一眼，下一眼在 next
    Full { next: u32, every: u32 },
    /// 带上没口子放货；owed：前面还得先拿走几个才轮得到（0 是算好了几时醒）。
    /// 手里还没拿满的（满级的集装分拣器），工厂又出了货也要叫
    Packed { owed: i32 },
}

impl Plant {
    fn new(f: &Fac) -> Self {
        let mut p = Plant {
            lab: f.lab,
            kind: f.kind,
            spend: f.spend,
            speed: f.speed,
            extra: f.extra,
            takes: Few::new(&f.takes),
            gives: Few::new(&f.gives),
            got: [0; KINDS],
            inc: [0; KINDS],
            out: [0; KINDS],
            cap: [0; KINDS],
            full: 0,
            told: 0,
            time: 0,
            bonus: 0,
            pace: f.speed,
            plus: 0,
            on: false,
            poked: false,
            open: true,
            turn: 0,
            fresh: false,
        };
        p.recap();
        p
    }

    /// 快慢定了，每种原料存到多少就不再收
    fn recap(&mut self) {
        for (i, x) in self.takes.iter().enumerate() {
            self.cap[i] = if self.lab {
                if self.spend > 5_400_000 {
                    6
                } else {
                    3 * ((self.pace + 5001) / 10_000) as i32 + 3
                }
            } else {
                x.1 * ((self.pace * 180 / self.spend) as i32 + 1).max(2)
            };
        }
    }

    /// 存料变了：哪几种满了
    fn weigh(&mut self) {
        let n = self.takes.len();
        self.full = (0..n).fold(0, |m, i| m | ((self.got[i] >= self.cap[i]) as u32) << i);
        self.open = self.full + 1 != 1 << n;
        self.turn += 1;
    }

    /// 送来一叠
    fn put(&mut self, item: u32, n: i32, inc: i32) {
        if let Some(i) = self.takes.iter().position(|x| x.0 == item) {
            self.got[i] += n;
            self.inc[i] += inc;
            self.poked = true;
            self.weigh();
        }
    }

    fn wants(&self, item: u32) -> bool {
        let i = self.takes.iter().position(|x| x.0 == item);
        i.is_some_and(|i| self.full >> i & 1 == 0)
    }

    /// 停着的现在开得了工了没有：做完了堵着的看腾没腾出地方，缺料的看料够不够
    fn can_go(&self) -> bool {
        if self.time >= self.spend {
            !(0..self.gives.len()).any(|i| self.clogged(i))
        } else {
            let mut takes = self.takes.iter().zip(&self.got);
            takes.all(|(x, &got)| got >= x.1.max(1))
        }
    }

    /// 这一刻在干什么：0 干活，1 做完了堵着，2 + i 缺第 i 种料
    fn doing(&self) -> usize {
        if self.on {
            0
        } else if self.time >= self.spend {
            1
        } else {
            let mut takes = self.takes.iter().zip(&self.got);
            takes.position(|(x, &got)| got < x.1.max(1)).map_or(0, |i| 2 + i)
        }
    }

    fn clogged(&self, i: usize) -> bool {
        let (n, have) = (self.gives[i].1, self.out[i]);
        if self.lab {
            have + n > 10 * ((self.pace + 9999) / 10_000) as i32
        } else {
            match self.kind {
                1 => have + n > 100,
                4 => have > n * 9,
                _ => have > n * 19,
            }
        }
    }

    fn deliver(&mut self) {
        self.fresh = true;
        for (o, g) in self.out.iter_mut().zip(&*self.gives) {
            *o += g.1;
        }
    }

    /// 干活；返回下一次有事是第几帧，NEVER 是缺料或者堵着，等人来动它
    fn work(&mut self, now: u32) -> u32 {
        let pace = self.pace;
        let next = self.advance(now);
        if self.pace != pace {
            self.recap();
        }
        self.weigh();
        next
    }

    fn advance(&mut self, now: u32) -> u32 {
        let spend = self.spend;
        if self.bonus >= spend * 10 {
            self.deliver();
            self.bonus -= spend * 10;
        }
        if self.time >= spend {
            self.on = false;
            if (0..self.gives.len()).any(|i| self.clogged(i)) {
                return NEVER;
            }
            self.deliver();
            self.plus = 0;
            self.pace = self.speed;
            self.time -= spend;
        }
        if !self.on {
            let kinds = self.takes.n;
            for i in 0..kinds {
                self.inc[i] = self.inc[i].max(0);
                if self.got[i] < self.takes[i].1 || self.got[i] == 0 {
                    self.time = 0;
                    return NEVER;
                }
            }
            let mut level = if kinds == 0 { 0 } else { 10 };
            for i in 0..kinds {
                let (have, use_n) = (self.got[i], self.takes[i].1);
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
            if self.extra {
                self.plus = (self.speed as f64 * BONUS[level] * 10.0 + 0.1).floor() as i64;
                self.pace = self.speed;
            } else {
                self.plus = 0;
                self.pace = (self.speed as f64 * (1.0 + HASTE[level]) + 0.1).floor() as i64;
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
        let n =
            frames(spend - self.time, self.pace).min(frames(spend * 10 - self.bonus, self.plus));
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
    let spare = if a.spend > 5_400_000 {
        1
    } else {
        1 + (a.pace / 20_000) as i32
    };
    let mut moved = false;
    for i in 0..a.takes.len() {
        let keep = a.takes[i].1 + spare;
        if b.got[i] < b.cap[i] && a.got[i] >= keep {
            let n = (a.got[i] - keep).min(5);
            let x = n * a.inc[i] / a.got[i];
            a.got[i] -= n;
            a.inc[i] -= x;
            b.got[i] += n;
            b.inc[i] += x;
            moved |= n > 0;
        }
    }
    if moved {
        a.weigh(); // 往上递了料，下面这座又收得下了
        b.weigh();
        b.poked = true;
    }
    let room = 10 * ((a.pace + 9999) / 10_000) as i32 - 2;
    if a.out[0] < room && b.out[0] > 0 {
        let n = (room - a.out[0]).min(b.out[0]);
        a.out[0] += n;
        a.fresh = true;
        b.out[0] -= n;
        a.turn += 1;
        b.turn += 1;
        b.poked = true;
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
    /// 拿到一叠以后最多等几帧凑满
    wait: u32,
    stage: Stage,
    /// 最后一叠是第几帧拿的
    held: u32,
    idle: i32,
    item: u32,
    stacks: i32,
    n: i32,
    inc: i32,
    /// 这一帧之前没事可做（在路上、睡着）；0 是下一帧接着看
    wake: u32,
    /// 在路上的话几时到
    back: u32,
    /// 上次没放下时那条带的 turn
    stuck: Option<u32>,
    /// 这一帧以前、带上没有新放的货时，摸不到东西
    blind: (u32, u32),
    /// 带上那种货工厂不收时，工厂的 turn
    refused: Option<u32>,
    nap: Nap,
}

impl Arm {
    /// 轮到它了：做这一帧的事，做完没别的可做就算好几时再看。awake（对拍用）：不算，也不记上次没成的，下一帧接着看
    fn step(&mut self, now: u32, belts: &mut [Belt], plants: &mut [Plant], awake: bool) {
        self.wake = 0;
        self.back = 0;
        self.nap = Nap::No;
        if self.fast {
            self.both(now, belts, plants);
        } else {
            self.once(now, belts, plants);
        }
        if awake {
            self.blind = (0, 0);
            self.refused = None;
            self.stuck = None;
        } else if self.back > 0 {
            self.travel(plants);
        } else {
            self.sleep(now, belts, plants);
        }
    }

    /// 上路了：到了也没事可做的，路上就睡着，等人叫（最早到了再起来）
    fn travel(&mut self, plants: &[Plant]) {
        if self.full_plant(plants) && self.idle <= 0 {
            let every = if self.item == 0 { 10 } else { 11 };
            self.nap = Nap::Full {
                next: self.back,
                every,
            };
            self.wake = NEVER;
        } else if self.item == 0
            && matches!(self.from, End::Plant(f) if self.ready(plants, f).is_none())
        {
            self.nap = Nap::Dry;
            self.wake = NEVER;
        }
    }

    /// 走一趟，几帧以后到
    fn go(&mut self, now: u32, trip: u32) {
        self.back = now + trip;
        self.wake = self.back;
    }

    fn pick(
        &mut self,
        now: u32,
        belts: &mut [Belt],
        plants: &mut [Plant],
    ) -> Option<(u32, i32, i32)> {
        match self.from {
            End::Belt(k, at) => self.pick_belt(now, &mut belts[k], at, plants),
            End::Plant(f) => {
                let i = self.ready(plants, f)?;
                let p = &mut plants[f];
                p.out[i] -= 1;
                p.poked = true;
                p.turn += p.lab as u32;
                Some((p.gives[i].0, 1, 0))
            }
        }
    }

    /// 工厂 f 里能拿的成品是第几种
    fn ready(&self, plants: &[Plant], f: usize) -> Option<usize> {
        let p = &plants[f];
        (0..p.gives.len()).find(|&i| p.out[i] > 0 && self.takes(plants, p.gives[i].0))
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
        b.catch_up(now);
        match b.grip(at - 2) {
            Err(i32::MAX) => {
                self.blind = (NEVER, b.puts);
                None
            }
            Err(wait) => {
                self.blind = (now + wait as u32, b.puts);
                None
            }
            Ok(g) if self.takes(plants, b.cargo(g.i).item) => {
                let c = b.take(g);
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
    fn place(&mut self, now: u32, belts: &mut [Belt], plants: &mut [Plant]) -> bool {
        if let End::Belt(k, at) = self.to {
            let b = see(belts, k, now);
            // 会叠的每次放完都照手里的个数重数叠数，没放下也数：四件一叠，没拿满的还能接着拿
            let recount = |n: i32| if n > 0 { (n - 1) / 4 + 1 } else { 0 };
            if self.stuck == Some(b.turn) {
                if self.pile > 1 {
                    self.stacks = recount(self.n);
                }
                return false;
            }
            self.stuck = None;
            if self.pile > 1 {
                let had = self.n;
                b.insert_piled(at, self.item, self.pile, &mut self.n, &mut self.inc);
                self.stacks = recount(self.n);
                if self.n == had {
                    self.stuck = Some(b.turn);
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
            End::Plant(f) => plants[f].put(self.item, n, inc),
        }
        self.stacks -= 1;
        self.n -= n;
        self.inc -= inc;
        true
    }

    /// 倒着数的等待：还没到就再等一帧
    fn resting(&mut self) -> bool {
        let r = self.idle >= 1;
        self.idle -= 1;
        r
    }

    /// 一般的分拣器：拿够了（或者等够了）走一趟，放完再回来
    fn once(&mut self, now: u32, belts: &mut [Belt], plants: &mut [Plant]) {
        match self.stage {
            Stage::Pick => {
                let more = self.item == 0 || self.stacks < self.max;
                if more && !(matches!(self.to, End::Plant(_)) && self.resting()) {
                    if self.full_plant(plants) {
                        self.idle = 9;
                    } else if let Some(x) = self.pick(now, belts, plants) {
                        self.hold(x);
                        self.held = now;
                    }
                }
                if self.item != 0 && (self.stacks == self.max || now + 1 - self.held >= self.wait) {
                    self.stage = Stage::Drop;
                    self.go(now, self.trip.max(1));
                }
            }
            Stage::Drop => {
                if self.resting() {
                    return;
                }
                if self.full_plant(plants) {
                    self.idle = 10;
                    return;
                }
                self.place(now, belts, plants);
                if self.stacks == 0 {
                    self.empty();
                    self.stage = Stage::Pick;
                    self.go(now, self.trip.max(2));
                }
            }
        }
    }

    /// 满级的集装分拣器：一帧里拿两次、放两次，不用来回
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
            let did = self.place(now, belts, plants);
            if self.stacks == 0 {
                self.empty();
                break;
            }
            if !did || matches!(self.to, End::Belt(..)) && self.pile > 1 {
                break;
            }
        }
    }

    /// 这一帧做完了、不在路上：没有别的动静的话，几时再看才有用。算不出来就下一帧接着看
    fn sleep(&mut self, now: u32, belts: &[Belt], plants: &[Plant]) {
        let empty = self.item == 0;
        let more = self.stage == Stage::Pick && self.stacks < self.max;
        if self.idle > 0 {
            self.rest(now, plants, empty, more);
        } else if empty {
            self.doze(now, belts, plants);
        } else if !more {
            self.squeeze(now, belts);
        } else if self.fast {
            // 手里有、还能再拿：带上放不下、工厂里也没有能接着拿的，等带上有口子，或者工厂又出货
            if matches!(self.from, End::Plant(f) if self.ready(plants, f).is_none()) {
                self.squeeze(now, belts);
            }
        } else {
            self.gather(now, belts, plants);
        }
    }

    /// 歇着的那几帧什么也不做：直接睡过去。工厂满着的话睡到它又收得下，醒来的时刻还是原来的节拍：
    /// 空着手隔 10 帧看一眼，拿着东西隔 11 帧；满级的集装分拣器还能再拿时，拿之前、放之前各数一下，隔 5 帧
    fn rest(&mut self, now: u32, plants: &[Plant], empty: bool, more: bool) {
        let (each, every) = match (empty, more) {
            (true, _) => (1, 10),
            (_, true) if self.fast => (2, 5),
            (_, true) => return, // 等着凑满的，等够了就走
            _ => (1, 11),
        };
        let next = now + 1 + (self.idle / each) as u32;
        self.idle %= each;
        if self.idle == 0 && self.full_plant(plants) {
            self.nap = Nap::Full { next, every };
            self.wake = NEVER;
        } else {
            self.wake = next;
        }
    }

    /// 空着手、这一帧没拿到
    fn doze(&mut self, now: u32, belts: &[Belt], plants: &[Plant]) {
        let state = match self.to {
            // 满着的下一帧要改按另一个节拍歇
            End::Plant(f) if !plants[f].open => return,
            End::Plant(f) => plants[f].turn,
            End::Belt(..) => 0,
        };
        match self.from {
            End::Plant(f) => {
                if self.ready(plants, f).is_none() {
                    self.nap = Nap::Dry;
                    self.wake = NEVER;
                }
            }
            End::Belt(k, _) => {
                let b = &belts[k];
                if self.blind.1 == b.puts && self.blind.0 > now + 1 {
                    self.nap = Nap::Blind;
                    self.wake = self.blind.0;
                } else if self.refused == Some(state) && b.only != belt::MIXED {
                    self.nap = Nap::Refused;
                    self.wake = NEVER;
                }
            }
        }
    }

    /// 拿着几叠等着凑满：等够了就走，在那以前只有源头来了货才要看
    fn gather(&mut self, now: u32, belts: &[Belt], plants: &[Plant]) {
        let end = self.held + self.wait - 1;
        let (nap, wake) = match self.from {
            End::Belt(k, _) if self.blind.1 == belts[k].puts => (Nap::Blind, end.min(self.blind.0)),
            End::Plant(f) if self.ready(plants, f).is_none() => (Nap::Dry, end),
            _ => return,
        };
        if wake > now + 1 && !self.full_plant(plants) {
            self.nap = nap;
            self.wake = wake;
        }
    }

    /// 拿满了、带上放不下
    fn squeeze(&mut self, now: u32, belts: &[Belt]) {
        let End::Belt(k, at) = self.to else { return };
        if self.stuck != Some(belts[k].turn) {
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
}

struct Coater {
    on: Option<(usize, i32)>,
    feed: (usize, i32),
    time: i32,
    left: i32,
    extra: i32,
    item: u32,
    /// 时间攒到第几帧开头了
    seen: u32,
}

impl Coater {
    /// 返回下一次几时要看
    fn step(&mut self, now: u32, belts: &mut [Belt]) -> u32 {
        if self.short() {
            self.refill(see(belts, self.feed.0, now));
        }
        let frames = now + 1 - self.seen;
        self.seen = now + 1;
        let Some((k, at)) = self.on else {
            return self.hungry(now, belts);
        };
        let b = see(belts, k, now);
        let pace = b.speed * 1000;
        self.time = ripen(self.time, pace, frames);
        let mut due = NEVER;
        if let Some((points, _)) = spray_of(self.item) {
            if self.time >= RIPE {
                self.spray(b, at, points);
            }
            // 刚喷过：攒够了再看；不然等下一个货物来
            due = match unripe(self.time, pace) {
                0 => {
                    let w = b.arrive(at);
                    b.coat_jam |= w == NEVER;
                    now.saturating_add(w)
                }
                w => now + w,
            };
        }
        due.min(self.hungry(now, belts))
    }

    /// 还存得下
    fn short(&self) -> bool {
        self.left + self.extra < COATER_CAP
    }

    /// 几时再看有没有增产剂可拿
    fn hungry(&self, now: u32, belts: &mut [Belt]) -> u32 {
        if !self.short() {
            return NEVER;
        }
        let b = see(belts, self.feed.0, now);
        if b.covering(self.feed.1).is_some() {
            return now + 1;
        }
        let w = b.arrive(self.feed.1);
        b.coat_jam |= w == NEVER;
        now.saturating_add(w)
    }

    fn spray(&mut self, b: &mut Belt, at: i32, points: i32) {
        let Some(i) = b.covering(at) else { return };
        let c = b.cargo_mut(i);
        let n = c.n.min(self.left + self.extra);
        if n * points > c.inc {
            self.time -= RIPE;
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
        let Some(g) = b.grip(at - 2).ok().filter(|g| b.cargo(g.i).item == item) else {
            return;
        };
        let c = b.take(g);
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
    /// 时间攒到第几帧开头了
    seen: u32,
}

impl Piler {
    /// 做这一帧的事，返回下一次几时有事
    fn step(&mut self, now: u32, belts: &mut [Belt]) -> u32 {
        self.shift(now, belts);
        let b = &belts[self.from];
        // 手里没有的来了就拿；有一个的要攒够时间才拿第二个；两个的不拿
        let mut w = match (self.first, self.second) {
            (None, _) => b.front_in(),
            (_, None) => b.front_in().max(unripe(self.time, b.speed * 1000)),
            _ => NEVER,
        };
        if self.first.is_some() {
            let o = &mut belts[self.to];
            let gap = o.head_in();
            o.head_jam |= gap == NEVER;
            let ripe = if self.second.is_some() {
                0
            } else {
                self.cool as u32
            };
            w = w.min(gap.max(ripe));
        }
        now.saturating_add(w.max(1))
    }

    fn shift(&mut self, now: u32, belts: &mut [Belt]) {
        let frames = now + 1 - self.seen;
        self.seen = now + 1;
        see(belts, self.to, now);
        let b = see(belts, self.from, now);
        self.cool = (self.cool - frames as i32).max(0);
        self.time = ripen(self.time, b.speed * 1000, frames);
        let go = self.time >= RIPE;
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
                self.time -= RIPE;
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
