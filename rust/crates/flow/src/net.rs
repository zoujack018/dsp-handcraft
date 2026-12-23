//! 网络和总循环。网络的写法见 src/emit/flow-net.js
use crate::{Arm, Belt, Coater, Dice, Piler, Plant, Stage, Wheel, KINDS};
use golden::Value;

/// 分拣器、喷涂机接在哪：第几条带的第几小段，或者第几台工厂
#[derive(Clone, Copy, Debug)]
pub enum End {
    Belt(usize, i32),
    Plant(usize),
}

#[derive(Clone, Debug)]
pub struct Fac {
    pub lab: bool,
    pub kind: i32,
    /// 一次要多少工时、一帧做多少工时
    pub spend: i64,
    pub speed: i64,
    /// 喷了增产剂是多出产物（不然是加快）
    pub extra: bool,
    /// 叠在上面的那座研究站
    pub up: Option<usize>,
    pub takes: Vec<(u32, i32)>,
    pub gives: Vec<(u32, i32)>,
}

struct ArmNet {
    from: End,
    to: End,
    trip: i64,
    big: bool,
    filter: u32,
}

struct Head {
    k: usize,
    item: u32,
    station: bool,
    /// 这座站自己设的叠层；0 是没设，照 Order 的
    stack: i32,
    need: f64,
}

struct Tail {
    k: usize,
    to: Option<(usize, i32)>,
    /// 中间料的带尾：只有成品从这里送走
    shared: bool,
    /// 接的站收得下哪几种，别的堵在站口；不是接站的没有
    only: Option<Vec<u32>>,
    /// 站和站之间递料的带子：出去的不算产量
    pass: bool,
}

type Coat = (Option<(usize, i32)>, (usize, i32));

pub struct Net {
    belts: Vec<(i32, i32)>,
    facs: Vec<Fac>,
    arms: Vec<ArmNet>,
    coats: Vec<Coat>,
    pilers: Vec<(usize, usize)>,
    heads: Vec<Head>,
    tails: Vec<Tail>,
}

/// 怎么跑
pub struct Order {
    pub seed: u32,
    /// 站出货叠几层
    pub stack: i32,
    /// 集装分拣器一趟拿几叠、放货叠几层、是不是满级
    pub sorter: (i32, i32, bool),
    /// 从第几分钟开始量（可以量几次：不够的接着跑，到下一个时候再量）、每次量几分钟
    pub from: Vec<f64>,
    pub minutes: f64,
    pub goals: Vec<Goal>,
    /// 出到几成算够
    pub enough: f64,
}

/// 一种成品
pub struct Goal {
    pub item: u32,
    /// 要的每分钟
    pub rate: f64,
    /// 只按要的量拿走（好几种成品时：不然超产的会抢别人的料）
    pub cut: bool,
    /// 量的总数少，容许差几个（窗口卡在哪一刻的误差）
    pub slack: f64,
}

/// 每种成品每分钟出多少（照 goals 的先后），和最少的那种出到几成
pub struct Answer {
    pub rates: Vec<f64>,
    pub share: f64,
}

fn num(v: &Value, key: &str) -> Result<f64, String> {
    v.get(key)
        .and_then(Value::as_num)
        .ok_or_else(|| format!("网络缺 {key}"))
}
fn arr<'a>(v: &'a Value, key: &str) -> Result<&'a [Value], String> {
    v.get(key)
        .and_then(Value::as_arr)
        .ok_or_else(|| format!("网络缺 {key}"))
}
fn nums(v: &Value) -> Vec<f64> {
    v.as_arr()
        .map(|a| a.iter().filter_map(Value::as_num).collect())
        .unwrap_or_default()
}
fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

impl Net {
    pub fn from_v(v: &Value) -> Result<Net, String> {
        let belts: Vec<(i32, i32)> = arr(v, "belts")?
            .iter()
            .map(|b| match nums(b)[..] {
                [len, speed] => Ok((len as i32, speed as i32)),
                _ => Err("带子写得不对".to_string()),
            })
            .collect::<Result<_, _>>()?;
        let count = arr(v, "facs")?.len();
        let spot = |a: &[f64]| -> Result<(usize, i32), String> {
            match a {
                [k, i] if (*k as usize) < belts.len() && (*i as i32) < belts[*k as usize].0 => {
                    Ok((*k as usize, *i as i32))
                }
                _ => Err("接的带子不对".into()),
            }
        };
        let end = |v: Option<&Value>| -> Result<End, String> {
            match nums(v.unwrap_or(&Value::Null))[..] {
                [f] if (f as usize) < count => Ok(End::Plant(f as usize)),
                ref a => spot(a).map(|(k, i)| End::Belt(k, i)),
            }
        };
        let pairs = |f: &Value, key: &str| -> Result<Vec<(u32, i32)>, String> {
            let list: Vec<_> = arr(f, key)?
                .iter()
                .filter_map(|x| match nums(x)[..] {
                    [id, n] => Some((id as u32, n as i32)),
                    _ => None,
                })
                .collect();
            if list.len() > KINDS {
                return Err("一道配方的种类太多".into());
            }
            Ok(list)
        };
        let facs = arr(v, "facs")?
            .iter()
            .map(|f| {
                let up = num(f, "up")?;
                Ok(Fac {
                    lab: flag(f, "lab"),
                    kind: num(f, "kind")? as i32,
                    spend: num(f, "spend")? as i64,
                    speed: num(f, "speed")? as i64,
                    extra: flag(f, "extra"),
                    up: (up >= 0.0 && (up as usize) < count).then_some(up as usize),
                    takes: pairs(f, "takes")?,
                    gives: pairs(f, "gives")?,
                })
            })
            .collect::<Result<_, String>>()?;
        let arms = arr(v, "arms")?
            .iter()
            .map(|a| {
                Ok(ArmNet {
                    from: end(a.get("from"))?,
                    to: end(a.get("to"))?,
                    trip: num(a, "trip")? as i64,
                    big: flag(a, "big"),
                    filter: num(a, "filter")? as u32,
                })
            })
            .collect::<Result<_, String>>()?;
        let coats = arr(v, "coats")?
            .iter()
            .map(|c| {
                let on = nums(c.get("on").unwrap_or(&Value::Null));
                let on = if on.is_empty() {
                    None
                } else {
                    Some(spot(&on)?)
                };
                Ok((on, spot(&nums(c.get("feed").unwrap_or(&Value::Null)))?))
            })
            .collect::<Result<_, String>>()?;
        let belt_of = |x: f64| {
            if x >= 0.0 && (x as usize) < belts.len() {
                Ok(x as usize)
            } else {
                Err("带子的编号不对".to_string())
            }
        };
        let pilers = arr(v, "pilers")?
            .iter()
            .map(|p| Ok((belt_of(num(p, "from")?)?, belt_of(num(p, "to")?)?)))
            .collect::<Result<_, String>>()?;
        let heads = arr(v, "heads")?
            .iter()
            .map(|h| {
                Ok(Head {
                    k: belt_of(num(h, "k")?)?,
                    item: num(h, "item")? as u32,
                    station: flag(h, "station"),
                    stack: num(h, "stack")? as i32,
                    need: num(h, "need")?,
                })
            })
            .collect::<Result<_, String>>()?;
        let tails = arr(v, "tails")?
            .iter()
            .map(|t| {
                let to = nums(t.get("to").unwrap_or(&Value::Null));
                Ok(Tail {
                    k: belt_of(num(t, "k")?)?,
                    to: if to.is_empty() {
                        None
                    } else {
                        Some(spot(&to)?)
                    },
                    shared: flag(t, "shared"),
                    only: t
                        .get("only")
                        .map(|x| nums(x).iter().map(|&id| id as u32).collect()),
                    pass: flag(t, "pass"),
                })
            })
            .collect::<Result<_, String>>()?;
        Ok(Net {
            belts,
            facs,
            arms,
            coats,
            pilers,
            heads,
            tails,
        })
    }
}

impl Order {
    pub fn from_v(v: &Value) -> Result<Order, String> {
        let s = nums(v.get("sorter").unwrap_or(&Value::Null));
        let [take, put, both] = s[..] else {
            return Err("缺集装分拣器等级".into());
        };
        let from = nums(v.get("from").unwrap_or(&Value::Null));
        if from.is_empty() {
            return Err("没说从第几分钟开始量".into());
        }
        Ok(Order {
            seed: num(v, "seed")? as u32,
            stack: num(v, "stack")? as i32,
            sorter: (take as i32, put as i32, both > 0.0),
            from,
            minutes: num(v, "minutes")?,
            goals: arr(v, "goals")?
                .iter()
                .filter_map(|g| match nums(g)[..] {
                    [item, rate, cut, slack] => Some(Goal {
                        item: item as u32,
                        rate,
                        cut: cut > 0.0,
                        slack,
                    }),
                    _ => None,
                })
                .collect(),
            enough: num(v, "enough")?,
        })
    }
}

/// 一段时间里送走了多少
struct Window {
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

    fn answer(&self, o: &Order) -> Answer {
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
        Answer { rates, share }
    }
}

pub fn run(net: &Net, o: &Order) -> Answer {
    let mut dice = Dice::new(o.seed);
    let mut belts: Vec<Belt> = net.belts.iter().map(|b| Belt::new(b.0, b.1)).collect();
    let mut plants: Vec<Plant> = net
        .facs
        .iter()
        .map(|f| Plant {
            f,
            got: [0; KINDS],
            inc: [0; KINDS],
            out: [0; KINDS],
            time: 0,
            bonus: 0,
            pace: f.speed,
            plus: 0,
            on: false,
            poked: false,
            turn: 0,
            open: true,
            fresh: false,
        })
        .collect();
    let mut shifts = Wheel::new(plants.iter().map(|_| dice.start(o.seed)).collect());
    let mut arms: Vec<Arm> = net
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
            wait: if a.big { 40_000 } else { 0 },
            stage: Stage::Pick,
            time: 0,
            idle: 0,
            item: 0,
            stacks: 0,
            n: 0,
            inc: 0,
            wake: dice.start(o.seed),
            stuck: None,
            blind: (0, 0),
            refused: None,
        })
        .collect();
    let mut trips = Wheel::new(arms.iter().map(|a| a.wake).collect());
    // 从每台工厂取货的是哪几根
    let mut takers: Vec<Vec<usize>> = vec![Vec::new(); net.facs.len()];
    for (i, a) in net.arms.iter().enumerate() {
        if let End::Plant(f) = a.from {
            takers[f].push(i);
        }
    }
    let mut coats: Vec<Coater> = net
        .coats
        .iter()
        .map(|&(on, feed)| Coater {
            on,
            feed,
            time: 0,
            left: 0,
            extra: 0,
            item: 0,
        })
        .collect();
    let mut pilers: Vec<Piler> = net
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
        })
        .collect();
    // 物流站出货按站里设的叠层；外来的料一条带装不下才叠
    let mut heads: Vec<(usize, u32, i32, bool)> = net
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
            (h.k, h.item, n, false)
        })
        .collect();
    // 叠着的研究站每 4 帧递一次，按编号错开；上次没东西可递时记下两座的 turn
    let mut labs: [Vec<(usize, usize, u64)>; 4] = Default::default();
    for (i, f) in net.facs.iter().enumerate() {
        if let Some(u) = f.up {
            labs[i & 3].push((i, u, u64::MAX));
        }
    }
    // 好几种成品的图每种只按要的量拿走，不然超产的会抢别人的料
    let mut quota: Vec<f64> = vec![0.0; o.goals.len()];
    let mut windows: Vec<Window> = o
        .from
        .iter()
        .map(|&m| Window::new(m, o.minutes, o.goals.len()))
        .collect();
    let mut seen = 0;

    let mut t = 0u64;
    loop {
        if t >= windows[seen].to {
            let a = windows[seen].answer(o);
            // 不够就一路量到最后一次：前两次一样多、甚至更少，也可能是半路的料还没存满
            if a.share >= o.enough || seen + 1 == windows.len() {
                return a;
            }
            seen += 1;
        }
        let now = t.min(u32::MAX as u64) as u32;
        let mut fresh = false;
        for k in 0..shifts.words() {
            let mut m = shifts.take(now, k);
            while m != 0 {
                let i = k * 64 + m.trailing_zeros() as usize;
                m &= m - 1;
                if shifts.ready(i, now) {
                    let next = plants[i].work(now);
                    plants[i].poked = false;
                    shifts.next(i, now, next);
                    fresh |= plants[i].fresh;
                }
            }
        }
        for (low, up, seen) in &mut labs[now as usize & 3] {
            let (low, up) = (*low, *up);
            let state = (plants[low].turn as u64) << 32 | plants[up].turn as u64;
            if state == *seen {
                continue;
            }
            if !crate::relay(&mut plants, low, up) {
                *seen = state;
                continue;
            }
            fresh |= plants[low].fresh;
            if plants[up].poked {
                plants[up].poked = false;
                shifts.call(up, now + 1);
            }
        }
        if fresh {
            for (p, takers) in plants.iter_mut().zip(&takers) {
                if !p.fresh {
                    continue;
                }
                p.fresh = false;
                for &i in takers {
                    trips.call(i, now);
                }
            }
        }
        for k in 0..trips.words() {
            let mut m = trips.take(now, k);
            while m != 0 {
                let i = k * 64 + m.trailing_zeros() as usize;
                m &= m - 1;
                if !trips.ready(i, now) {
                    continue;
                }
                let a = &mut arms[i];
                a.wake = 0;
                if a.fast {
                    a.step_both(now, &mut belts, &mut plants);
                } else {
                    a.step(now, &mut belts, &mut plants);
                }
                trips.next(i, now, a.wake);
                for end in [a.from, a.to] {
                    if let End::Plant(f) = end {
                        if plants[f].poked {
                            plants[f].poked = false;
                            shifts.call(f, now + 1);
                        }
                    }
                }
            }
        }
        for c in &mut coats {
            c.step(&mut belts);
        }
        for p in &mut pilers {
            p.step(&mut belts);
        }
        for h in &mut heads {
            h.3 = !h.3 && belts[h.0].feed(h.1, h.2);
        }
        for (q, g) in quota.iter_mut().zip(&o.goals) {
            if g.cut {
                *q = (*q + g.rate / 3600.0).min((g.rate / 30.0).max(8.0));
            }
        }
        for e in &net.tails {
            let Some(&c) = belts[e.k].front() else {
                continue;
            };
            let goal = o.goals.iter().position(|g| g.item == c.item && !e.pass);
            if e.shared && goal.is_none() {
                continue;
            }
            if e.only.as_ref().is_some_and(|x| !x.contains(&c.item)) {
                continue;
            }
            if let Some((j, at)) = e.to {
                let at = at.min(belts[j].len - 6);
                if belts[j].insert(at, c.item, c.n, c.inc) {
                    belts[e.k].pop_front();
                }
                continue;
            }
            if let Some(g) = goal {
                if o.goals[g].cut {
                    if quota[g] < c.n as f64 {
                        continue;
                    }
                    quota[g] -= c.n as f64;
                }
                for w in &mut windows {
                    if t >= w.from && t < w.to {
                        w.out[g] += c.n as i64;
                    }
                }
            }
            belts[e.k].pop_front();
        }
        for b in &mut belts {
            b.advance();
        }
        t += 1;
    }
}
