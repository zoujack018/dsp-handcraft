//! 叠一块的头和尾（src/plan/fold/index.js 的 gather、routeDrafts）：先攒几十份「底子」（配电站和工厂横着怎么放），按估出来的最小面积排队；
//! 再从最有希望的开始一份份走线（trial），走通一份就交给 JS 写成蓝图、过检查（[`Task::next`]），成了拿它当新的上限，后面估得不够小的跳过。
use std::borrow::Cow;
use std::collections::HashSet;
use std::fmt::Write;
use std::hash::BuildHasherDefault;
use std::rc::Rc;

use crate::flip::rebalance;
use crate::model::{read, Fx, Model, Odd, Reader, Res, Table};
use crate::order::shorten;
use crate::power::{bare, fix, open_holes, Random};
use crate::rows::{align, floaters, shifted, Taken};
use crate::trial::{aside, unstick, width_of, Best, Pains, Stepped, Trial, SLIM};
use crate::vertical::{float_range, least_height};
use crate::{Kit, Stop};

const AFTER: f64 = 0.03; // 走通一张以后，再花这么多成的活还没有更小的，就算了
const SMALL: f64 = 6000.0; // 不到这么多格的，走线的上限放宽
const SPARE: [i32; 4] = [0, 1, 2, -1]; // 原来的配电站不动时，行最多往右多伸几格；-1 是工厂一格不挪
const TURNS: f64 = 0.1; // 挑换边最多用几成活
const HOLE_SPARE: [i32; 18] = [0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 26, 32, 38, 44, 50, 56, 62]; // 重新开洞时往右多伸几格

/// 底子怎么来的
#[derive(Clone, Copy, PartialEq)]
enum From {
    Still,    // 原位
    InRows,   // 行里
    Again,    // 重放
    Closed,   // 合缝
    NewHoles, // 开洞
}
/// 站往外让了没有
#[derive(Clone, Copy, PartialEq)]
enum Apart {
    No,
    Coaters, // 喷
    Away,    // 站
}

/// 一份底子：keep 哪几座配电站留着；from、apart 是哪一类（同一类连着不成就先试别的类）；least 估的最小面积；
/// real：开过洞还没对齐的，最右能到哪——轮到它了再对齐，换成真的几份
struct Draft {
    p: Rc<Model>,
    keep: Rc<[bool]>,
    from: From,
    apart: Apart,
    least: i32,
    real: Option<i32>,
    /// 从哪份改来的（mark）：对齐了的、站让开了的。别的是 0
    root: f64,
}
impl Draft {
    /// 是哪几类（记着不成过几次用）；换过边没有也算一类
    fn kinds(&self) -> impl Iterator<Item = usize> {
        [self.from as usize, 5 + self.apart as usize].into_iter().chain((!self.p.base.turned.is_empty()).then_some(8))
    }
}
/// 排着队的：现在至少多大，花过多少活，走到一半的
struct Queued {
    d: Rc<Draft>,
    size: f64,
    used: f64,
    trial: Option<Box<Trial>>,
}
fn queued(d: &Rc<Draft>) -> Queued {
    Queued { d: d.clone(), size: d.least as f64, used: 0.0, trial: None }
}

/// JS 交来的几个选项（index.js 的 fold）
struct Order {
    seed: f64,
    budget: f64,
    rounds: f64,
    /// 长边最多是短边的几倍；面积比这小才要
    ratio: f64,
    cap: f64,
    /// 到这时就停；一张都没走通的拖到 last；做底子用到 gather
    until: f64,
    last: f64,
    gather: f64,
    pains: Pains,
    /// 走线最多用几成活
    walk: f64,
    /// 要不要试换边（flip.rs）；走通了要不要把带子打磨短（Trial::trim）
    turns: bool,
    trim: bool,
    /// 不叠小，占地照原图、只打磨带子（same）
    still: bool,
    /// 带子只走地面（没解锁抬升的存档，配 still 用）
    ground: bool,
    /// 走通的那张要不要带上起点（trial.rs 的 Start），别的帮手拿去换着走法再走；一个弯抵几格
    roll: bool,
    bend: f64,
    /// 只做这个：照这个起点（again）换着走法再走，花这么多活，用这个种子
    again: Vec<f64>,
    work: f64,
    dice: f64,
}

pub struct Task {
    pub kit: Kit,
    /// 估得最小的底子有多大
    pub least: Option<f64>,
    o: Order,
    p: Rc<Model>,
    /// 理过先后以后，大约少走几节带（order.rs）
    less: i32,
    /// 带子要穿过机器的（喷涂机、集装机、分流器）：难走，多给点活
    coated: bool,
    every: Vec<Rc<Draft>>,
    queue: Vec<Queued>,
    /// 做过的底子
    seen: HashSet<String, BuildHasherDefault<Fx>>,
    /// 每一类不成过几次
    failed: [f64; 9],
    /// 比这小才要；一份底子最多用多少活；总共用到多少；上一张走通时用了多少
    area: f64,
    share: f64,
    most: f64,
    since: f64,
    found: bool,
    cleared: bool,

    round: f64,
    /// 走过几份
    n: f64,
    none: &'static str,
    why: Cow<'static, str>,
    /// 交出去等着说行不行的那张多大
    asked: Option<f64>,
}

impl Task {
    /// 读进来（先后同 whole.js 的 pack），做好底子
    pub fn open(mut kit: Kit, data: &[f64]) -> Result<Task, (Kit, Odd)> {
        match Task::first(&mut kit, data) {
            Ok((o, p, less)) => {
                let coated = p.base.groups.len() + p.base.pilers.len() + p.base.fans.len() > 0;
                let area = p.w as f64 * p.base.h as f64;
                let mut t = Task {
                    share: o.budget * if coated { 0.22 } else { 0.12 },
                    area: area.min(o.cap),
                    kit, least: None, o, p, less, coated,
                    every: Vec::new(),
                    queue: Vec::new(),
                    seen: HashSet::default(),
                    failed: [0.0; 9],
                    most: 0.0,
                    since: 0.0,
                    found: false,
                    cleared: false,
                    round: 0.0,
                    n: 0.0,
                    none: "",
                    why: "".into(),
                    asked: None,
                };
                t.kit.due = t.o.gather;
                match if t.o.still { Ok(Vec::new()) } else { t.gather() } {
                    Ok(l) => t.every = l,
                    Err(e) => return Err((t.kit, e)),
                }
                t.kit.due = t.o.last;
                t.least = t.every.first().map(|d| d.least as f64);
                t.none = if t.every.is_empty() { "分拣器错不开" } else { "叠完不会更小" };
                t.queue = t.every.iter().map(queued).collect();
                let small = (SMALL / area).max(1.0).min(4.0); // 小图走一回便宜，多给几倍
                t.most = t.kit.used() + t.o.budget * t.o.walk.min(t.o.pains.walk * small * if coated { 2.0 } else { 1.0 }); // 做底子用掉的不算：做得省了，走线别跟着多磨
                Ok(t)
            }
            Err(e) => Err((kit, e)),
        }
    }
    fn first(kit: &mut Kit, data: &[f64]) -> Res<(Order, Rc<Model>, i32)> {
        let mut r = Reader(data);
        let o = Order {
            seed: r.num()?,
            budget: r.num()?,
            rounds: r.num()?,
            ratio: r.num()?,
            cap: r.num()?,
            until: r.num()?,
            last: r.num()?,
            gather: r.num()?,
            pains: Pains { walk: r.num()?, near: r.num()?, tries: r.num()?, afresh: r.flag()? },
            walk: r.num()?,
            turns: r.flag()?,
            trim: r.flag()?,
            still: r.flag()?,
            ground: r.flag()?,
            roll: r.flag()?,
            bend: r.num()?,
            again: r.list(|r| r.num())?,
            work: r.num()?,
            dice: r.num()?,
        };
        kit.sharp = o.trim;
        let mut p = read(&mut r, &mut kit.seats)?;
        let mut less = 0;
        if let Some(q) = o.trim.then(|| shorten(&p)).flatten() {
            (p, less) = q;
        }
        if r.0.is_empty() { Ok((o, Rc::new(p), less)) } else { Err(Odd) }
    }

    /// 走线：哪份底子现在至少的面积最小就先走哪份，走一回不通，把它加高一点、放回去排队。
    /// 返回下一张走通的；没有了是 None，原因在 why。ok：上一张 JS 收下没有
    pub fn next(&mut self, ok: bool) -> Res<Option<Best>> {
        if self.o.still {
            return self.same();
        }
        if !self.o.again.is_empty() {
            return self.roll();
        }
        if let Some(area) = self.asked.take().filter(|_| ok) {
            self.found = true;
            self.kit.due = self.o.until;
            self.area = area;
            self.since = self.kit.used();
        }
        while self.kit.used() <= self.most && !self.kit.late() {
            if self.found && self.kit.used() - self.since > self.o.budget * AFTER {
                break;
            }
            if self.queue.is_empty() && !self.found && !self.cleared && !self.p.station_x.is_empty() {
                // 一张都没走通：站不伸进有段的通道，再走一遍（长长的单排常是这样才行）
                self.cleared = true;
                let mut l = Vec::new();
                for d in self.every.iter().filter(|d| d.real.is_none()) {
                    let n = l.len();
                    give_way(&mut self.kit, d, &mut l)?;
                    rooted(&mut l[n..], d);
                }
                l.retain(|d| self.maybe(d));
                by_least(&mut l);
                self.queue = l.iter().map(queued).collect();
                self.failed = [0.0; 9];
            }
            if self.queue.is_empty() {
                // 走完一遍活还没用完：估得比现在小的那几份换一套随机再走
                self.round += 1.0;
                if self.round >= self.o.rounds {
                    break;
                }
                self.queue = self.every.iter().filter(|d| d.real.is_none() && self.maybe(d)).map(queued).collect();
                self.failed = [0.0; 9];
                if self.queue.is_empty() {
                    break;
                }
            }
            let rank = |q: &Queued| {
                q.size * (1.0 + 0.03 * q.d.kinds().map(|k| self.failed[k]).sum::<f64>())
            };
            let first = (1..self.queue.len()).fold(0, |first, j| if rank(&self.queue[j]) < rank(&self.queue[first]) - 1e-9 { j } else { first });
            let mut q = self.queue.remove(first);
            let worth = if q.trial.is_some() { self.smaller(q.size) } else { self.maybe(&q.d) };
            if !worth {
                continue;
            }
            if let Some(limit) = q.d.real {
                if let Some(p) = fix(&mut self.kit, &q.d.p, limit) {
                    let mut l = Vec::new();
                    self.add(p, q.d.from, &q.d.keep, None, &mut l)?;
                    rooted(&mut l, &q.d);
                    self.queue.extend(l.iter().map(queued));
                    self.every.extend(l);
                }
                continue;
            }
            if let Some(best) = self.walk(&mut q)? {
                self.asked = Some(best.w as f64 * best.h as f64);
                return Ok(Some(best));
            }
        }
        Ok(None)
    }
    /// 占地照原图，只把带子打磨短。只有一张
    fn same(&mut self) -> Res<Option<Best>> {
        if std::mem::replace(&mut self.cleared, true) {
            return Ok(None);
        }
        let p = self.p.clone();
        let full = (p.w * p.base.h) as f64;
        let (w, h) = (p.w as f64, p.base.h as f64);
        if full > self.o.cap || (w / h).max(h / w) > self.o.ratio + 1e-9 {
            return Ok(None);
        }
        self.kit.stop = Stop { used: 0.0, start: self.kit.used(), share: self.share, most: f64::INFINITY };
        let keep = p.nodes.iter().map(|_| true).collect();
        let mut trial = Trial::new(p, keep, self.levels(), self.o.ratio, Random::new(self.o.seed * 7.0 + self.n), self.o.pains);
        let Some(best) = trial.still(&mut self.kit)?.filter(|r| (r.w * r.h) as f64 <= full) else {
            self.why = trial.why;
            return Ok(None);
        };
        self.kit.stop = Stop { share: f64::INFINITY, most: f64::INFINITY, ..self.kit.stop };
        let mut r = trial.trim(&mut self.kit, best)?;
        r.saved += r.covered(self.less);
        Ok(Some(r))
    }
    /// 照 again 那个起点换着走法再走，只有一张。做底子没做出同一份的不做
    fn roll(&mut self) -> Res<Option<Best>> {
        let again = std::mem::take(&mut self.o.again);
        let (start, &[own, root]) = again.split_last_chunk::<2>().ok_or(Odd)?;
        self.o.still = true; // 下一回就没有了
        self.cleared = true;
        let mut found = self.every.iter().find(|d| mark(d) == own).cloned();
        if let Some(from) = self.every.iter().find(|d| found.is_none() && mark(d) == root).cloned() {
            let mut l = Vec::new();
            match from.real {
                Some(limit) => {
                    if let Some(p) = fix(&mut self.kit, &from.p, limit) {
                        self.add(p, from.from, &from.keep, None, &mut l)?;
                    }
                }
                None => give_way(&mut self.kit, &from, &mut l)?,
            }
            found = l.into_iter().find(|d| mark(d) == own);
        }
        let Some(d) = found else {
            self.why = "认不出是哪份底子".into();
            return Ok(None);
        };
        let rnd = Random::new(self.o.dice);
        let mut trial = Trial::new(d.p.clone(), d.keep.clone(), self.levels(), self.o.ratio, rnd, self.o.pains);
        let Ok(start) = trial.resume(&mut Reader(start)) else {
            self.why = "起点的数不对".into();
            return Ok(None);
        };
        self.kit.stop = Stop { used: 0.0, start: self.kit.used(), share: f64::INFINITY, most: f64::INFINITY };
        let r = trial.roll(&mut self.kit, start, self.o.work, self.o.bend)?;
        self.why = "换着走法没有更省的".into();
        Ok(r.map(|(mut r, start)| {
            r.saved += r.covered(self.less);
            let mut out = Vec::new();
            start.put(&mut out);
            out.extend([own, root]);
            r.again = Some(out);
            r
        }))
    }
    /// 走线用几个高度
    fn levels(&self) -> i32 {
        if self.o.ground { 1 } else if self.coated { 6 } else { 5 }
    }
    pub fn why(&self) -> &str {
        match &*self.why {
            "" if self.queue.is_empty() => self.none,
            "" => "活干够了，还没走通",
            why => why,
        }
    }

    /// 比手上的小得够多
    fn smaller(&self, size: f64) -> bool {
        size < self.area * self.o.pains.near
    }
    /// 没细看过的往窄了估
    fn maybe(&self, d: &Draft) -> bool {
        self.smaller(d.least as f64 * (1.0 - SLIM as f64 / d.p.w as f64))
    }

    /// 走一份底子一回。没走通的，还有指望就放回去排队
    fn walk(&mut self, q: &mut Queued) -> Res<Option<Best>> {
        let start = self.kit.used();
        self.kit.stop = Stop { used: q.used, start, share: self.share, most: f64::INFINITY };
        let fresh = q.trial.is_none();
        let mut trial = q.trial.take().unwrap_or_else(|| {
            let rnd = Random::new(self.o.seed * 7.0 + self.n);
            self.n += 1.0;
            Box::new(Trial::new(q.d.p.clone(), q.d.keep.clone(), self.levels(), self.o.ratio, rnd, self.o.pains))
        });
        let mut step = None;
        if fresh {
            match trial.open(&mut self.kit, self.area)? {
                None => {
                    self.why = trial.why.clone();
                    return Ok(None);
                }
                Some(size) if size > q.size => step = Some(size), // 比估的大：放回去重新排
                Some(_) => (),
            }
        }
        if step.is_none() {
            match trial.step(&mut self.kit, self.area)? {
                Some(Stepped::Best(best)) => {
                    self.kit.stop = Stop { share: self.share * 1.6, most: self.most * 1.1, ..self.kit.stop }; // 走通了，再多给一点收窄
                    let r = trial.narrow(&mut self.kit, best, self.area * 0.995)?;
                    let (w, h) = (r.w as f64, r.h as f64);
                    if w * h >= self.area || (w / h).max(h / w) > self.o.ratio + 1e-9 {
                        return Ok(None);
                    }
                    if !self.o.trim {
                        return Ok(Some(r));
                    }
                    let was = self.kit.used();
                    self.kit.stop = Stop { share: f64::INFINITY, most: f64::INFINITY, ..self.kit.stop };
                    let raw = (self.o.roll && self.coated).then(|| r.start(r.price(self.o.bend)));
                    let mut r = trial.trim(&mut self.kit, r)?;
                    r.again = raw.map(|mut raw| {
                        raw.least = r.price(self.o.bend);
                        let mut out = Vec::new();
                        raw.put(&mut out);
                        out.extend([mark(&q.d), q.d.root]);
                        out
                    });
                    r.saved += r.covered(self.less);
                    self.most += self.kit.used() - was;
                    return Ok(Some(r));
                }
                Some(Stepped::Size(size)) => step = Some(size),
                None => {
                    self.why = trial.why.clone();
                    q.d.kinds().for_each(|k| self.failed[k] += 1.0);
                    return Ok(None);
                }
            }
        }
        let size = step.ok_or(Odd)?;
        if self.smaller(size) {
            self.queue.push(Queued { d: q.d.clone(), size, used: q.used + self.kit.used() - start, trial: Some(trial) });
        } else {
            let _: Option<()> = trial.not_smaller();
            self.why = trial.why.clone();
        }
        Ok(None)
    }

    /// 做底子：原来的，和换了边能更矮的
    fn gather(&mut self) -> Res<Vec<Rc<Draft>>> {
        let p = self.p.clone();
        let mut out = Vec::new();
        self.gather_from(&p, &mut out)?;
        if self.o.turns {
            if let Some((q, _)) = rebalance(&mut self.kit, &p, self.o.budget * TURNS)? {
                self.gather_from(&Rc::new(q), &mut out)?;
            }
        }
        by_least(&mut out);
        Ok(out)
    }
    fn gather_from(&mut self, p0: &Rc<Model>, out: &mut Vec<Rc<Draft>>) -> Res<()> {
        let b = &*p0.base;
        let budget = self.o.budget;
        let start = self.kit.used();
        // 原来的配电站：都留着、只留行里的（走完线再补）。都不留的（重放）只有喷涂的图用得上，别的很少走得成，成了也小不了多少
        let mut keeps: Vec<(From, Rc<[bool]>)> = vec![(From::Still, p0.nodes.iter().map(|_| true).collect()), (From::InRows, p0.nodes.iter().map(|n| n.row.is_some()).collect())];
        if self.coated {
            keeps.push((From::Again, p0.nodes.iter().map(|_| false).collect()));
        }
        for i in 0..keeps.len() {
            let (from, keep) = keeps[i].clone();
            if keeps[..i].iter().any(|k| k.1 == keep) {
                continue;
            }
            let floating = floaters(p0, &keep);
            for spare in SPARE {
                if self.kit.used() - start > budget * 0.35 {
                    break;
                }
                if spare < 0 {
                    if !b.turned.is_empty() {
                        break; // 原来的高度是照原来那边的
                    }
                    self.add(Model { hmin: b.heights0.clone(), ..(**p0).clone() }, from, &keep, None, out)?;
                } else if let Some(fit) = align(&mut self.kit, p0, spare, |c, h| blocked(p0, &floating, c, h)) {
                    self.add(Model { hmin: fit.hmin, ..shifted(p0, &fit.sh, 0, None, p0.w + spare) }, from, &keep, None, out)?;
                }
            }
        }
        let size = b.power.as_ref().map(|w| w.r);
        // 感应塔全撤掉，行里给它们留的缝合上（走完线再在空地上补）
        if size == Some(0) {
            let q = bare(p0);
            let keep: Rc<[bool]> = Rc::new([]);
            for spare in SPARE.into_iter().filter(|&s| s >= 0) {
                if let Some(fit) = align(&mut self.kit, &q, spare, |_, _| Vec::new()) {
                    self.add(Model { hmin: fit.hmin, ..shifted(&q, &fit.sh, 0, None, q.w + spare) }, From::Closed, &keep, None, out)?;
                }
            }
        }
        if size == Some(1) {
            // 配电站全撤掉，在行里重新开洞
            let from = self.kit.used();
            let mut tried = 0;
            let mut holes = Table::default();
            for spare in HOLE_SPARE {
                if self.kit.late() || spare as f64 > (p0.w as f64 * 0.14).max(6.0) || self.kit.used() - from > budget * 0.3 || tried > 3 {
                    break;
                }
                let mut got = false;
                for shift in if spare == 0 { vec![0] } else { vec![0, spare] } {
                    for (p, limit) in open_holes(&mut self.kit, p0, spare, shift, self.o.seed, &mut holes)? {
                        got = true;
                        let keep: Rc<[bool]> = p.nodes.iter().map(|_| true).collect();
                        self.add(p, From::NewHoles, &keep, Some(limit), out)?;
                    }
                }
                if got || tried > 0 {
                    tried += 1; // 从开成第一批起，再多试三批
                }
            }
        }
        Ok(())
    }

    /// 一份底子，连同它站往外让开的几份。limit：开过洞还没对齐的，先按估的占个位置
    fn add(&mut self, p: Model, from: From, keep: &Rc<[bool]>, limit: Option<i32>, out: &mut Vec<Rc<Draft>>) -> Res<()> {
        let key = key_of(&p, keep);
        if self.seen.contains(&key) {
            return Ok(());
        }
        if limit.is_none() {
            self.seen.insert(key);
        }
        let (height, stuck) = least_height(&p, &p.station_x)?;
        let least = width_of(&p, &p.station_x) * height;
        // 站往外让开的
        let away = if stuck && !p.station_x.is_empty() { unstick(&mut self.kit, &p)? } else { None };
        let away = away.map(|q| Ok((width_of(&q, &q.station_x) * least_height(&q, &q.station_x)?.0, q))).transpose()?.filter(|a| a.0 < least);
        let mut put = |p: Model, apart: Apart, least: i32, real: Option<i32>| out.push(Rc::new(Draft { p: Rc::new(p), keep: keep.clone(), from, apart, least, real, root: 0.0 }));
        if limit.is_some() {
            put(p, Apart::No, away.map_or(least, |a| a.0), limit);
            return Ok(());
        }
        let wide = p.base.groups.iter().any(|g| g.station.is_some()).then(|| aside(&p, 2));
        put(p, Apart::No, least, None);
        if let Some(q) = wide {
            let least = width_of(&q, &q.station_x) * height;
            put(q, Apart::Coaters, least, None);
        }
        if let Some((least, q)) = away {
            put(q, Apart::Away, least, None);
        }
        Ok(())
    }
}

impl Best {
    /// 交给 JS 的一串数（whole.js 的 unpack 照这个先后读）：[宽, 高, 每台工厂在第几列…, 每行工厂的中心在第几行…, 站 (x, y)…, 段 (行, 层)…, 分拣器的列…, 夹带的列…,
    /// 喷涂机 (x, y, 骑在第几个半层, 背后那格在哪边 dx, dy)…, 集装机 (x, y, 流向 dx, dy)…, 分流器 (x, y)…, 几座供电、供电 (x, y)…, 每条带 [从几号口出来, 从几号口进（没有是 -1）, 几格, 格 (x, y, 第几个半层)…]…, 几段换了边、哪几段, 打磨让带子、分拣器少盖了几格地面, 占地是不是照原图的, 换着走法的起点几个数、哪几个]
    pub fn put(&self, out: &mut Vec<f64>) -> Res<()> {
        let (s, cy) = (&self.routed.site, &self.vert().ok_or(Odd)?.cy);
        let mut put = |l: &[i32]| out.extend(l.iter().map(|&v| v as f64));
        put(&[self.w, self.h]);
        put(&self.q.cx);
        put(cy);
        s.stations.iter().for_each(|s| put(&[s.0, s.1]));
        s.runs.iter().for_each(|r| put(&[r.y, r.k]));
        put(&s.cols);
        s.gaps.iter().for_each(|g| put(&[g.x]));
        s.coats.iter().for_each(|c| put(&[c.x, c.y, c.k, c.back.0, c.back.1]));
        s.piles.iter().for_each(|q| put(&[q.x, q.y, q.d.0, q.d.1]));
        s.fans.iter().for_each(|f| put(&[f.0, f.1]));
        put(&[self.nodes.len() as i32]);
        self.nodes.iter().for_each(|n| put(&[n.0, n.1]));
        for c in self.chains.iter() {
            put(&[c.out, c.into, c.cells.len() as i32]);
            c.cells.iter().for_each(|c| put(&[c.0, c.1, c.2]));
        }
        let turned = &self.q.base.turned;
        put(&[turned.len() as i32]);
        turned.iter().for_each(|&id| put(&[id as i32]));
        put(&[self.saved, self.same as i32]);
        let again = self.again.as_deref().unwrap_or_default();
        out.push(again.len() as f64);
        out.extend(again);
        Ok(())
    }
}

/// 认得出是同一份：每台工厂、留着的每座供电在哪。照 JS 写成一串字，连着写会撞的也一样撞
fn key_of(p: &Model, keep: &[bool]) -> String {
    let mut s = String::with_capacity(p.cx.len() * 4 + p.nodes.len() * 8);
    if !p.base.turned.is_empty() {
        s.push('~');
    }
    for (i, r) in p.base.rows.iter().enumerate() {
        for (j, m) in r.machines().enumerate() {
            let sep = if j > 0 { "," } else if i > 0 { "|" } else { "" };
            let _ = write!(s, "{sep}{}", p.cx[m]);
        }
    }
    for (i, n) in p.nodes.iter().enumerate() {
        if i > 0 {
            s.push(' ');
        }
        if keep.get(i) == Some(&true) {
            let _ = write!(s, "{},{}", n.x, n.y);
        }
    }
    s
}

fn rooted(l: &mut [Rc<Draft>], from: &Draft) {
    let root = mark(from);
    l.iter_mut().filter_map(Rc::get_mut).for_each(|d| d.root = root);
}
/// 认底子用的一个数：工厂、站、留着的供电都在一样的地方才一样
fn mark(d: &Draft) -> f64 {
    let mut h = 0xcbf2_9ce4_8422_2325u64;
    let mut eat = |x: u64| h = (h ^ x).wrapping_mul(0x100_0000_01b3);
    key_of(&d.p, &d.keep).bytes().for_each(|b| eat(b as u64));
    d.p.station_x.iter().chain(&d.p.group_x).for_each(|&x| eat(x as u32 as u64));
    d.p.base.turned.iter().for_each(|&id| eat(id as u64));
    eat(d.p.clear as u64);
    eat(d.real.is_some() as u64);
    (h >> 12) as f64
}

/// 同一份底子，站整条让开有段的通道；让不开、把高度撑住了的，再来一份站往外挪几列的
fn give_way(kit: &mut Kit, d: &Draft, out: &mut Vec<Rc<Draft>>) -> Res<()> {
    let p = Model { clear: true, ..(*d.p).clone() };
    let (height, stuck) = least_height(&p, &p.station_x)?;
    let away = if stuck && d.apart == Apart::No { unstick(kit, &p)? } else { None };
    let mut put = |p: Model, apart: Apart, height: i32| {
        let least = width_of(&p, &p.station_x) * height;
        out.push(Rc::new(Draft { p: Rc::new(p), keep: d.keep.clone(), from: d.from, apart, least, real: None, root: 0.0 }));
    };
    put(p, d.apart, height);
    if let Some(q) = away {
        let height = least_height(&q, &q.station_x)?.0;
        put(q, Apart::Away, height);
    }
    Ok(())
}

/// 一样小的先试原来的配电站都留着的：不用补电，最容易走通
fn by_least(l: &mut [Rc<Draft>]) {
    l.sort_by_key(|d| (d.least, d.from != From::Still, d.p.nodes.len()));
}

/// 漂着的配电站在通道里占着哪：最上面那条通道贴着顶，别的贴着底
fn blocked(p: &Model, floating: &[Vec<usize>], c: usize, h: i32) -> Vec<Taken> {
    const LOTS: i32 = 1_000_000_000;
    let r = p.base.power.as_ref().map_or(0, |w| w.r);
    let one = |&i: &usize| {
        let (lo, hi) = float_range(p, c, h, i)?;
        let (x, y) = (p.nodes[i].x, if c == p.base.rows.len() { hi } else { lo });
        Some([x - r, x + r, y - r, y + r])
    };
    floating[c].iter().map(one).collect::<Option<Vec<_>>>().unwrap_or_else(|| vec![[-LOTS, LOTS, 0, LOTS]])
}
