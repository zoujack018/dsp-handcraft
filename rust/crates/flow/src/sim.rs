//! 总循环。一帧里的先后：工厂 → 叠着的研究站 → 分拣器按编号 → 四向分流器 → 喷涂机 → 集装机 → 带头 → 带尾，最后带子走一格。
//!
//! 每样东西在时间轮上有个编号，就照这个先后排：一帧里从小到大轮一遍就是对的先后，编号比正在做的大的这一帧叫得到，
//! 别的等下一帧。每样做完一件事就算好自己下一次几时有事，动了别人在等的东西就去叫（bell.rs）；
//! 带子、定额、喷涂机攒的时间都照帧号现算，所以没人有事的帧整帧跳过去。
use crate::bell::Bell;
use crate::cycle::{again, Watch, SENT};
use crate::net::{Answer, End, Net, Order};
use crate::{see, Arm, Belt, Coater, Dice, Fan, Nap, Piler, Plant, Stage, Wheel, NEVER};

/// 按整数记送走几个（ONE 份是一个），加多少遍尾数都不会飘
const ONE: i64 = 3_600_000;

/// 从第几帧起才算出够了：往后这么久（每种成品至少两分钟、够送走一百个）一直有要的 99%
const FULL: f64 = 0.99;
const FULL_LEAST: usize = 100;
/// 产量曲线几秒一格；转圈了提前停的，也照那一圈接着数到这么久
const BIN: usize = 15;
const CURVE_LEAST: usize = 30 * 60;

/// 从开工起每秒送走几个，看几时满产
struct Ramp {
    made: Vec<Vec<u32>>,
    /// 每一叠第几帧送走、几个；没要 lamps 的不记
    hits: Option<Vec<Vec<(u32, u32)>>>,
}
/// lows 几分钟一段
const PART: usize = 5;

impl Ramp {
    fn add(&mut self, goal: usize, frame: u64, n: i32) {
        let (made, s) = (&mut self.made[goal], (frame / 60) as usize);
        if made.len() <= s {
            made.resize(s + 1, 0);
        }
        made[s] += n as u32;
        if let Some(h) = &mut self.hits {
            h[goal].push((frame as u32, n as u32));
        }
    }

    /// 流速监测器每一帧看最近这么多帧里过了几个（o.lamps）。每 PART 分钟一段，窗口结尾落在这一段里的，最少是几个：
    /// 一种成品一行，里面一种统计时长一行。前 secs 秒的数是齐的，不满一段的尾巴不要
    fn lows(&mut self, o: &Order, secs: usize) -> Vec<Vec<Vec<u32>>> {
        let part = (PART * 3600) as u32;
        let parts = secs as u32 * 60 / part;
        let Some(hits) = &mut self.hits else {
            return Vec::new();
        };
        let row = |h: &Vec<(u32, u32)>, span: u32| {
            // 只有一叠离开窗口的那一刻才会变少，看那几刻和每段的开头就够
            let (mut out, mut sum, mut tail, mut head) = (vec![u32::MAX; parts as usize], 0, 0, 0);
            let mut look = |end: u32| {
                // 窗口是 (end - span, end]
                while head < h.len() && h[head].0 <= end {
                    sum += h[head].1;
                    head += 1;
                }
                while tail < head && h[tail].0 + span <= end {
                    sum -= h[tail].1;
                    tail += 1;
                }
                let k = (end / part) as usize;
                if k < out.len() {
                    out[k] = out[k].min(sum);
                }
            };
            let mut ends: Vec<u32> = h.iter().map(|x| x.0 + span).chain((0..parts).map(|k| k * part)).collect();
            ends.sort_unstable();
            ends.into_iter().for_each(&mut look);
            out
        };
        hits.iter_mut()
            .map(|h| {
                h.sort_unstable();
                o.lamps.iter().map(|&span| row(h, span)).collect()
            })
            .collect()
    }

    /// 往后看几秒
    fn span(rate: f64) -> usize {
        ((FULL_LEAST as f64 / rate).ceil() as usize).max(2) * 60
    }

    /// 前 secs 秒的数是齐的；每种成品都出够是第几分钟
    fn full(&self, o: &Order, secs: usize) -> Option<f64> {
        let mut last = 0;
        for (g, made) in o.goals.iter().zip(&self.made) {
            let span = Self::span(g.rate);
            // 窗口卡得不巧会差一个
            let want = (g.rate * span as f64 / 60.0 * FULL - 1.0).max(1.0);
            let at = |s: usize| made.get(s).map_or(0, |&n| n as u64);
            let mut sum: u64 = (0..span).map(at).sum();
            let mut s = 0;
            while (sum as f64) < want {
                if s + span >= secs {
                    return None;
                }
                sum = sum + at(s + span) - at(s);
                s += 1;
            }
            last = last.max(s);
        }
        Some(last as f64 / 60.0)
    }

    /// 前 secs 秒每 BIN 秒送走几个，不满一格的尾巴不要
    fn curve(&self, secs: usize) -> Vec<Vec<u32>> {
        let bin = |made: &Vec<u32>, i: usize| made.iter().skip(i * BIN).take(BIN).sum();
        let row = |made| (0..secs / BIN).map(|i| bin(made, i)).collect();
        self.made.iter().map(row).collect()
    }
}

/// 一段时间里送走了多少
pub(crate) struct Window {
    from: u64,
    to: u64,
    out: Vec<i64>,
}

impl Window {
    fn new(from: f64, minutes: f64, goals: usize) -> Self {
        let from = (from * 3600.0).round() as u64;
        Window {
            from,
            to: from + (minutes * 3600.0).round() as u64,
            out: vec![0; goals],
        }
    }

    fn answer(&self, o: &Order, ran: u64) -> Answer {
        let m = (self.to - self.from) as f64 / 3600.0;
        // 差一个是量的窗口卡得不巧，一个都没出就是没出
        let rates: Vec<f64> = self.out.iter().map(|&n| n as f64 / m).collect();
        let share = rates
            .iter()
            .zip(&o.goals)
            .map(|(r, g)| {
                if *r > 0.0 {
                    (r + g.slack / m) / g.rate
                } else {
                    0.0
                }
            })
            .fold(f64::INFINITY, f64::min);
        Answer {
            rates,
            share,
            ran,
            full: None,
            curve: Vec::new(),
            lows: Vec::new(),
            idle: Vec::new(),
        }
    }
}

pub fn run(net: &Net, o: &Order) -> Answer {
    go(net, o, false, Watch::new(), &mut |_| ())
}

/// 一趟量两样：照 o 试跑够不够，照 look 从开工起看一段（只有一段，不提前停）。开工的先后要一样，两样各和单跑的一个不差。
/// 先定下来够的，当场用 told 说一声再接着看；不够的就不看了（第二样是 None）
pub fn run_both(net: &Net, o: &Order, look: &Order, told: &mut dyn FnMut(&Answer)) -> (Answer, Option<Answer>) {
    both(net, o, Some(look), false, Watch::new(), &mut |_| (), told)
}

/// 不看转没转圈，一直跑到底（对拍用）
#[doc(hidden)]
pub fn run_plain(net: &Net, o: &Order) -> Answer {
    go(net, o, false, Watch::shut(), &mut |_| ())
}

/// 送走的一叠：第几帧、哪条带、什么货、几个、几点
#[doc(hidden)]
pub type Exit = (u64, usize, u32, i32, i32);

/// 对拍用：连每一叠是几时送走的一起给。awake：谁都不睡，上次没成的也不记，每帧真去试一回，
/// 慢，结果要和睡的一个不差
#[doc(hidden)]
pub fn run_exits(net: &Net, o: &Order, awake: bool) -> (Answer, Vec<Exit>) {
    let mut exits = Vec::new();
    let answer = go(net, o, awake, Watch::shut(), &mut |e| exits.push(e));
    (answer, exits)
}

/// 正往带头送货的（物流站出货、外来的料）
pub(crate) struct Feeder {
    k: usize,
    item: u32,
    /// 一叠几个
    n: i32,
    /// 最早第几帧能再送：送过一个，下一帧歇着
    pub free: u32,
}

/// 好几种成品的图每种只按要的量拿走，不然超产的会抢别人的料：每帧加一点，攒满为止，送走一个扣一个
pub(crate) struct Quota {
    each: i64,
    most: i64,
    have: i64,
    /// 加到第几帧开头了
    seen: u32,
}

impl Quota {
    /// 第 now 帧开头有多少
    pub fn at(&self, now: u32) -> i64 {
        (self.have + self.each * (now - self.seen) as i64).min(self.most)
    }

    /// 第 now 帧加过以后扣掉 need；不够就不扣，返回还要几帧才够
    fn take(&mut self, now: u32, need: i64) -> Result<(), u32> {
        self.have = self.at(now + 1);
        self.seen = now + 1;
        if self.have >= need {
            self.have -= need;
            return Ok(());
        }
        if self.each <= 0 || need > self.most {
            return Err(NEVER);
        }
        let short = need - self.have;
        Err(((short + self.each - 1) / self.each).min(NEVER as i64) as u32)
    }
}

/// 叠着的两座研究站：每 4 帧递一次，按下面那座的编号错开
pub(crate) struct Pair {
    pub low: usize,
    pub up: usize,
    /// 上次没东西可递时两座的 turn：没变过就还是没有
    seen: u64,
}

/// 每样东西的编号从哪开始（一组 64 个对齐）
#[derive(Clone, Copy)]
pub(crate) struct Ids {
    pairs: usize,
    pub arms: usize,
    fans: usize,
    coats: usize,
    pilers: usize,
    heads: usize,
    tails: usize,
}

pub(crate) struct Sim<'a> {
    net: &'a Net,
    o: &'a Order,
    awake: bool,
    pub plants: Vec<Plant>,
    pub pairs: Vec<Pair>,
    pub arms: Vec<Arm>,
    pub fans: Vec<Fan>,
    pub coats: Vec<Coater>,
    pub pilers: Vec<Piler>,
    pub heads: Vec<Feeder>,
    pub belts: Vec<Belt>,
    /// 每种成品的定额（不限的是 None）
    pub quota: Vec<Option<Quota>>,
    pub ids: Ids,
    pub wheel: Wheel,
    bell: Bell,
    /// 每台工厂在哪几对研究站里
    stacks: Vec<Vec<usize>>,
    windows: Vec<Window>,
    /// 送走的成品，从最早记着的那帧起：第几帧、哪一种、几个（log：在记，也还没记满，见 cycle.rs）
    pub sent: Vec<(u32, u32, i32)>,
    pub log: bool,
    ramp: Ramp,
    /// 干完一轮要告诉 cycle.rs 的工厂；有没有这样的刚干完
    pub probe: Vec<bool>,
    pub rung: bool,
}

impl<'a> Sim<'a> {
    fn new(net: &'a Net, o: &'a Order, awake: bool) -> Self {
        let mut dice = Dice::new(o.seed);
        let mut due: Vec<u32> = net.facs.iter().map(|_| dice.start(o.seed)).collect();
        let start: Vec<u32> = net.arms.iter().map(|_| dice.start(o.seed)).collect();
        let pairs: Vec<Pair> = net
            .facs
            .iter()
            .enumerate()
            .filter_map(|(low, f)| {
                Some(Pair {
                    low,
                    up: f.up?,
                    seen: u64::MAX,
                })
            })
            .collect();
        let mut group = |n: usize, at: &dyn Fn(usize) -> u32| {
            due.resize(due.len().next_multiple_of(64), NEVER);
            let first = due.len();
            due.extend((0..n).map(at));
            first
        };
        // 除了工厂和分拣器，开头都看一眼
        let ids = Ids {
            pairs: group(pairs.len(), &|i| pairs[i].low as u32 & 3),
            arms: group(net.arms.len(), &|i| start[i]),
            fans: group(net.fans.len(), &|_| 0),
            coats: group(net.coats.len(), &|_| 0),
            pilers: group(net.pilers.len(), &|_| 0),
            heads: group(net.heads.len(), &|_| 0),
            tails: group(net.tails.len(), &|_| 0),
        };
        let plants: Vec<Plant> = net.facs.iter().map(Plant::new).collect();
        let arms: Vec<Arm> = net
            .arms
            .iter()
            .map(|a| Arm {
                from: a.from,
                to: a.to,
                trip: (a.trip / crate::FRAME) as u32,
                filter: a.filter,
                max: if a.big { o.sorter.0 } else { 1 },
                pile: if a.big { o.sorter.1 } else { 1 },
                fast: a.big && o.sorter.2,
                wait: if a.big { 4 } else { 0 },
                stage: Stage::Pick,
                held: 0,
                idle: 0,
                item: 0,
                stacks: 0,
                n: 0,
                inc: 0,
                wake: 0,
                back: 0,
                stuck: None,
                blind: (0, 0),
                refused: None,
                nap: Nap::No,
            })
            .collect();
        let coats = net
            .coats
            .iter()
            .map(|&(on, feed)| Coater {
                on,
                feed,
                time: 0,
                left: 0,
                extra: 0,
                item: 0,
                seen: 0,
            })
            .collect();
        let pilers = net
            .pilers
            .iter()
            .map(|&(from, to)| Piler {
                from,
                to,
                time: 0,
                cool: 0,
                patience: match net.belts[from].1.min(net.belts[to].1) {
                    1 => 11,
                    2 => 6,
                    _ => 3,
                },
                first: None,
                second: None,
                seen: 0,
            })
            .collect();
        let fans = net
            .fans
            .iter()
            .map(|(from, to)| Fan::new(from.clone(), to.clone()))
            .collect();
        // 物流站出货按站里设的叠层；外来的料一条带装不下才叠
        let heads = net
            .heads
            .iter()
            .map(|h| {
                let full = net.belts[h.k].1 as f64 * 360.0;
                let n = if h.station {
                    if h.stack > 0 {
                        h.stack
                    } else {
                        o.stack
                    }
                } else {
                    ((h.need / full).ceil() as i32).clamp(1, 4)
                };
                Feeder {
                    k: h.k,
                    item: h.item,
                    n,
                    free: 0,
                }
            })
            .collect();
        let quota = o
            .goals
            .iter()
            .map(|g| {
                g.cut.then(|| Quota {
                    each: (g.rate * (ONE as f64 / 3600.0)).round() as i64,
                    most: ((g.rate / 30.0).max(8.0) * ONE as f64) as i64,
                    have: 0,
                    seen: 0,
                })
            })
            .collect();
        let mut bell = Bell::new(ids.arms, &arms, net.belts.len(), net.facs.len());
        for (i, (from, to)) in net.fans.iter().enumerate() {
            for &k in from {
                bell.exit[k].push(ids.fans + i);
            }
            for &k in to {
                bell.head[k].push(ids.fans + i);
            }
        }
        for (i, &(on, feed)) in net.coats.iter().enumerate() {
            for (k, at) in on.into_iter().chain([feed]) {
                bell.coat[k].push((ids.coats + i, at));
            }
        }
        for (i, &(from, to)) in net.pilers.iter().enumerate() {
            bell.exit[from].push(ids.pilers + i);
            bell.head[to].push(ids.pilers + i);
        }
        for (i, h) in net.heads.iter().enumerate() {
            bell.head[h.k].push(ids.heads + i);
        }
        for (i, e) in net.tails.iter().enumerate() {
            bell.exit[e.k].push(ids.tails + i);
        }
        let mut stacks = vec![Vec::new(); net.facs.len()];
        for (i, p) in pairs.iter().enumerate() {
            stacks[p.low].push(i);
            stacks[p.up].push(i);
        }
        Sim {
            net,
            o,
            awake,
            probe: vec![false; plants.len()],
            plants,
            pairs,
            arms,
            fans,
            coats,
            pilers,
            heads,
            belts: net.belts.iter().map(|b| Belt::new(b.0, b.1)).collect(),
            quota,
            ids,
            wheel: Wheel::new(due),
            bell,
            stacks,
            windows: o
                .from
                .iter()
                .map(|&m| Window::new(m, o.minutes, o.goals.len()))
                .collect(),
            ramp: Ramp {
                made: vec![Vec::new(); o.goals.len()],
                hits: (!o.lamps.is_empty()).then(|| vec![Vec::new(); o.goals.len()]),
            },
            sent: Vec::new(),
            log: false,
            rung: false,
        }
    }

    /// 轮到第 id 个
    #[inline]
    fn act(&mut self, id: usize, now: u32, exit: &mut impl FnMut(Exit)) {
        let at = self.ids;
        if id < at.pairs {
            self.plant(id, now);
        } else if id < at.arms {
            self.pair(id - at.pairs, id, now);
        } else if id < at.fans {
            self.arm(id - at.arms, id, now);
        } else {
            self.wheel.next(id, now, NEVER); // 做的事也可能叫到自己，算好的时间和叫的取早的
            let due = if id < at.coats {
                self.fan(id - at.fans, id, now)
            } else if id < at.pilers {
                self.coat(id - at.coats, id, now)
            } else if id < at.heads {
                self.piler(id - at.pilers, id, now)
            } else if id < at.tails {
                self.head(id - at.heads, id, now)
            } else {
                self.tail(id - at.tails, id, now, exit)
            };
            let due = if self.awake { 0 } else { due };
            self.wheel.sooner(id, now, due.max(now + 1));
        }
    }

    /// 带 k 上刚发生的事说给在等的人听
    fn news(&mut self, k: usize, me: usize, now: u32) {
        let (arms, belts) = (&mut self.arms, &mut self.belts);
        self.bell.belt(k, me, now, arms, belts, &mut self.wheel);
    }

    /// 工厂 f 的存料、成品、快慢变了
    fn stir(&mut self, f: usize, me: usize, now: u32) {
        let p = &mut self.plants[f];
        // 送料的只看哪几种满了
        if std::mem::replace(&mut p.told, p.full) != p.full {
            self.bell.plant(
                f,
                me,
                now,
                &self.arms,
                &self.belts,
                &self.plants,
                &mut self.wheel,
            );
        }
        for &j in &self.stacks[f] {
            let id = self.ids.pairs + j;
            let t = now + (id <= me) as u32;
            let turn = (self.pairs[j].low as u32).wrapping_sub(t) & 3;
            self.wheel.sooner(id, now, t + turn);
        }
    }

    /// 工厂 f 被动过的话，停着的又开得了工就叫起来。返回动没动过
    fn nudge(&mut self, f: usize, now: u32) -> bool {
        let p = &mut self.plants[f];
        let poked = std::mem::take(&mut p.poked);
        if poked && self.wheel.due(f) == NEVER && (self.awake || p.can_go()) {
            self.wheel.call(f, now + 1);
        }
        poked
    }

    fn plant(&mut self, i: usize, now: u32) {
        let p = &mut self.plants[i];
        let next = p.work(now);
        p.poked = false;
        let fresh = std::mem::take(&mut p.fresh);
        self.wheel.next(i, now, next);
        self.rung |= self.probe[i];
        if fresh {
            self.bell.fresh(i, now, &self.arms, &mut self.wheel);
        }
        self.stir(i, i, now);
    }

    fn pair(&mut self, j: usize, id: usize, now: u32) {
        let Pair { low, up, seen } = self.pairs[j];
        self.wheel
            .next(id, now, if self.awake { now + 4 } else { NEVER });
        let state = (self.plants[low].turn as u64) << 32 | self.plants[up].turn as u64;
        if state == seen && !self.awake {
            return;
        }
        if !crate::relay(&mut self.plants, low, up) {
            self.pairs[j].seen = state;
            return;
        }
        if std::mem::take(&mut self.plants[low].fresh) {
            self.bell.fresh(low, now, &self.arms, &mut self.wheel);
        }
        self.stir(low, id, now);
        self.stir(up, id, now);
        self.nudge(up, now);
    }

    fn arm(&mut self, i: usize, id: usize, now: u32) {
        let a = &mut self.arms[i];
        let was = a.nap;
        a.step(now, &mut self.belts, &mut self.plants, self.awake);
        self.bell.settle(i, a, was);
        let (from, to) = (a.from, a.to);
        self.wheel.next(id, now, a.wake);
        for end in [from, to] {
            match end {
                End::Belt(k, _) => self.news(k, id, now),
                End::Plant(f) => {
                    if self.nudge(f, now) {
                        self.stir(f, id, now);
                    }
                }
            }
        }
    }

    fn fan(&mut self, j: usize, id: usize, now: u32) -> u32 {
        let f = &mut self.fans[j];
        for &k in f.from.iter().chain(&f.to) {
            see(&mut self.belts, k, now);
        }
        f.step(&mut self.belts);
        // 进来的带有货到了末端、出去的带头又有空才动得了
        let (mut come, mut room) = (NEVER, NEVER);
        for i in 0..self.fans[j].from.len() {
            let k = self.fans[j].from[i];
            come = come.min(self.belts[k].front_in());
            self.news(k, id, now);
        }
        for i in 0..self.fans[j].to.len() {
            let k = self.fans[j].to[i];
            let w = self.belts[k].head_in();
            self.belts[k].head_jam |= w == NEVER;
            room = room.min(w);
            self.news(k, id, now);
        }
        now.saturating_add(come.max(room).max(1))
    }

    fn coat(&mut self, j: usize, id: usize, now: u32) -> u32 {
        let c = &mut self.coats[j];
        let due = c.step(now, &mut self.belts);
        let k = c.feed.0;
        self.news(k, id, now);
        due
    }

    fn piler(&mut self, j: usize, id: usize, now: u32) -> u32 {
        let p = &mut self.pilers[j];
        let due = p.step(now, &mut self.belts);
        for k in [p.from, p.to] {
            self.news(k, id, now);
        }
        due
    }

    fn head(&mut self, j: usize, id: usize, now: u32) -> u32 {
        let h = &mut self.heads[j];
        let k = h.k;
        let b = see(&mut self.belts, k, now);
        if now >= h.free && b.feed(h.item, h.n) {
            h.free = now + 2;
        }
        let w = b.head_in();
        b.head_jam |= w == NEVER;
        let due = now.saturating_add(w.max(1)).max(h.free);
        self.news(k, id, now);
        due
    }

    fn tail(&mut self, j: usize, id: usize, now: u32, exit: &mut impl FnMut(Exit)) -> u32 {
        let e = &self.net.tails[j];
        let b = see(&mut self.belts, e.k, now);
        let Some(&c) = b.front() else {
            return now.saturating_add(b.front_in().max(1));
        };
        let goal = self
            .o
            .goals
            .iter()
            .position(|g| g.item == c.item && !e.pass);
        // 不从这里送走的、站里收不下的：堵着，等这一个被拿走
        if e.shared && goal.is_none() || e.only.as_ref().is_some_and(|x| !x.contains(&c.item)) {
            return NEVER;
        }
        if let Some((to, at)) = e.to {
            let o = see(&mut self.belts, to, now);
            if !o.insert(at.min(o.len - 6), c.item, c.n, c.inc) {
                return now + 1;
            }
            self.belts[e.k].pop_front();
            self.news(to, id, now);
        } else {
            if let Some(g) = goal {
                if let Some(q) = &mut self.quota[g] {
                    if let Err(w) = q.take(now, c.n as i64 * ONE) {
                        return now.saturating_add(w);
                    }
                }
                for w in &mut self.windows {
                    if (w.from..w.to).contains(&(now as u64)) {
                        w.out[g] += c.n as i64;
                    }
                }
                self.ramp.add(g, now as u64, c.n);
                self.log &= self.sent.len() < SENT;
                if self.log {
                    self.sent.push((now, g as u32, c.n));
                }
            }
            self.belts[e.k].pop_front();
            exit((now as u64, e.k, c.item, c.n, c.inc));
        }
        self.news(e.k, id, now);
        now.saturating_add(self.belts[e.k].front_in().max(1))
    }
}

/// 从第几帧起、隔几帧看一眼每台工厂在干什么（o.lamps 要的）。间隔取个质数，免得和工厂的节拍对上，总看到同一刻
const EYE: (u64, u64) = (5 * 3600, 607);

fn go(net: &Net, o: &Order, awake: bool, watch: Watch, exit: &mut impl FnMut(Exit)) -> Answer {
    both(net, o, None, awake, watch, exit, &mut |_| ()).0
}

fn both(
    net: &Net,
    o: &Order,
    look: Option<&Order>,
    awake: bool,
    mut watch: Watch,
    exit: &mut impl FnMut(Exit),
    told: &mut dyn FnMut(&Answer),
) -> (Answer, Option<Answer>) {
    let mut s = Sim::new(net, o, awake);
    let count = s.windows.len();
    if let Some(l) = look {
        s.windows.push(Window::new(l.from[0], l.minutes, o.goals.len()));
        s.ramp.hits = Some(vec![Vec::new(); o.goals.len()]);
    }
    let mut idle = Vec::new();
    let mut eye = NEVER as u64;
    if look.is_some() || !o.lamps.is_empty() {
        idle = net.facs.iter().map(|f| vec![0; 2 + f.takes.len()]).collect::<Vec<Vec<u32>>>();
        eye = EYE.0;
    }
    // 从第 0 秒起数齐了 secs 秒，曲线画到第 drawn 秒
    let answer = |s: &mut Sim, idle: &[Vec<u32>], o: &Order, a: Answer, secs: usize, drawn: usize| {
        let lamps = !o.lamps.is_empty();
        Answer {
            full: s.ramp.full(o, secs),
            curve: s.ramp.curve(drawn),
            lows: if lamps { s.ramp.lows(o, drawn) } else { Vec::new() },
            idle: if lamps { idle.to_vec() } else { Vec::new() },
            ..a
        }
    };
    let (mut trial, mut seen) = (None, 0); // 够不够；量到第几次了
    let mut looked = None;
    let mut t = 0u64;
    loop {
        // 下一个有事的帧：有人登记、量完一次、该记一笔或者可能转圈了
        let next = |open: bool, i: usize| if open { s.windows[i].to } else { u64::MAX };
        let ends = next(trial.is_none(), seen).min(next(look.is_some() && looked.is_none(), count));
        let stop = ends.min(watch.next).min(eye);
        t = stop.min(s.wheel.first(t as u32) as u64).max(t);
        let now = t as u32;
        if t >= eye {
            eye += EYE.1;
            for (n, p) in idle.iter_mut().zip(&s.plants) {
                n[p.doing()] += 1;
            }
        }
        if t >= watch.next {
            for b in &mut s.belts {
                b.catch_up(now);
            }
            if let Some(from) = watch.look(t, &mut s) {
                // 转圈了：没量完的几次照这一圈数出来
                for w in s.windows.iter_mut().filter(|w| w.to > t) {
                    for &(e, g, n) in s.sent.iter().filter(|x| x.0 as u64 >= from) {
                        w.out[g as usize] += n as i64 * again(e as u64, t - from, w.from, w.to);
                    }
                }
                // 几时满产还要往后看一段：也照这一圈接着数
                let more = o.goals.iter().map(|g| Ramp::span(g.rate)).max();
                let secs = (t / 60) as usize + more.unwrap_or(0);
                let drawn = secs.max(CURVE_LEAST);
                for &(e, g, n) in s.sent.iter().filter(|x| x.0 as u64 >= from) {
                    let mut e = e as u64 + (t - from);
                    while e < drawn as u64 * 60 {
                        s.ramp.add(g as usize, e, n);
                        e += t - from;
                    }
                }
                let trial = trial.unwrap_or_else(|| {
                    let mut each = s.windows[seen..count].iter().map(|w| w.answer(o, t));
                    let mut a = each.next().unwrap();
                    while a.share < o.enough {
                        let Some(b) = each.next() else { break };
                        a = b;
                    }
                    answer(&mut s, &idle, o, a, secs, drawn)
                });
                let looked = looked.or_else(|| {
                    let l = look?;
                    let a = s.windows[count].answer(l, t);
                    Some(answer(&mut s, &idle, l, a, secs, drawn))
                });
                return (trial, looked);
            }
        }
        let secs = (t / 60) as usize;
        if trial.is_none() && t >= s.windows[seen].to {
            let a = s.windows[seen].answer(o, t);
            // 不够就一路量到最后一次：前两次一样多、甚至更少，也可能是半路的料还没存满
            if a.share >= o.enough || seen + 1 == count {
                let a = answer(&mut s, &idle, o, a, secs, secs);
                if a.share < o.enough {
                    return (a, looked);
                }
                if look.is_some() && looked.is_none() {
                    told(&a);
                }
                trial = Some(a);
            } else {
                seen += 1;
            }
        }
        if let Some(l) = look.filter(|_| looked.is_none() && t >= s.windows[count].to) {
            let a = s.windows[count].answer(l, t);
            looked = Some(answer(&mut s, &idle, l, a, secs, secs));
        }
        if look.is_none() || looked.is_some() {
            if let Some(a) = trial {
                return (a, looked);
            }
        }
        while let Some(id) = s.wheel.pop(now) {
            if s.wheel.ready(id, now) {
                s.act(id, now, exit);
            }
        }
        t += 1;
        if s.rung {
            s.rung = false;
            watch.aim(t, &s.wheel);
        }
    }
}
