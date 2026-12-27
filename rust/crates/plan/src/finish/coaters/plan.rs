//! 增产剂带先定串法再铺（ctx.sprayPlan，只有 Rust 版做）：哪条带接哪几台喷涂机、什么次序、每台骑在哪、从哪个站口出，
//! 先一起定好（局部搜索），再照着铺。长度先按直线算，定下来用到的几截再按绕开障碍的下限估准、重定；
//! 真铺出来比估的长、接不上的也记下来，下一回照记的重定。coaters.rs 的 from_stations 铺几回取最短。
use super::{Attach, Cell, Dir, Line, Pave, Seat, Source, Tidy};

/// 长度按寻路的走法算（× 25，不算拐弯，同 path.rs 的下限表）：高架第一层平走一格 28，升降一层 100
const FLAT: i32 = 28;
const CLIMB: i32 = 100;
/// 照定好的接一截，代价超过「估的 × STRIDE + SLACK」就算接不上
const STRIDE: f64 = 1.5;
const SLACK: f64 = 16.0;
/// 接不上的那一截按比估的多这么多算
const DEAD_END: i32 = 24 * FLAT;
/// 接不了的算这么长（几百截加起来也不溢出）
const NEVER: i32 = 1 << 22;
/// 定好以后把用到的几截估准、重定，最多几遍
const REFINE: usize = 6;

/// 定一回最多挪几次。每次都变短，本来就停得下来（几十次）；算错了也不许卡住
const MOVES: usize = 2000;

/// 照着铺的结果
pub(super) enum Lay {
    /// 铺完了（没接上的留在 todo 里）
    Done,
    /// 铺到一半已经比最短的那回长，不铺了；长度记下了，再定一回还可能更短
    Over,
    /// 照估的就不会更短，不用再试
    Stop,
}

/// 一段带子的长度（FLAT、CLIMB 的单位）
pub(super) fn toll(cells: &[Cell], tidy: &Tidy) -> i32 {
    let up = (tidy.climb * 25.0).round() as i32;
    let step = |q: &[Cell]| match q[0][2] == q[1][2] {
        true => 25 + up * q[0][2] as i32,
        false => CLIMB,
    };
    let mut len = cells.windows(2).map(step).sum();
    if tidy.turn > 0.0 {
        // 升降那几节不算，看升降前后平着走的方向
        let flat = cells.windows(2).filter(|q| q[0][2] == q[1][2]);
        let dirs: Vec<Dir> = flat
            .map(|q| [q[1][0] - q[0][0], q[1][1] - q[0][1]])
            .collect();
        let bends = dirs.windows(2).filter(|q| q[0] != q[1]).count() as i32;
        len += bends * bend_of(tidy);
    }
    len
}

/// 拐一个弯多付多少
fn bend_of(tidy: &Tidy) -> i32 {
    (tidy.turn * 25.0).round() as i32
}

/// 从 a 朝 d 走出来、朝 e 走进 b，至少拐几个弯
fn bends(a: Cell, d: Dir, b: Cell, e: Dir) -> i32 {
    let (vx, vy) = (b[0] - a[0], b[1] - a[1]);
    let ahead = vx * d[0] + vy * d[1];
    let side = (vx * d[1]).abs() + (vy * d[0]).abs();
    let turn = d[0] * e[0] + d[1] * e[1];
    if turn > 0.0 {
        return match (side == 0.0, ahead >= 0.0) {
            (true, true) => 0,
            (false, true) => 2,
            _ => 4,
        };
    }
    if turn < 0.0 {
        return if side == 0.0 { 4 } else { 2 };
    }
    // 朝旁边进去：先往前走到那条线上，再顺着 e 走进去
    if ahead >= 0.0 && vx * e[0] + vy * e[1] >= 0.0 {
        1
    } else {
        3
    }
}

/// 骑在一个位置上、从一个方向横穿取料格。同一个位置的两个方向挨着放（下标差最低一位）；
/// 只有一侧进得来的（end）穿不过去，只能当一条带的最后一台，倒过来的那个选项不能用
#[derive(Clone, Copy)]
pub(super) struct Stop {
    seat: usize,
    pub(super) dir: Dir,
    pub(super) end: bool,
    /// 取料格前面那格、过去以后那格
    pub(super) from: Cell,
    pub(super) to: Cell,
}

/// 定串法要的：每条带的几个选项，两两之间要铺多长
pub(super) struct Planner {
    /// 要喷的带（Pave 的 wants 下标）
    ids: Vec<usize>,
    /// 每条带每分钟要几个增产剂；一条增产剂带最多运几个
    rate: Vec<f64>,
    cap: f64,
    /// 每条带的位置（定的时候的）
    seats: Vec<Vec<Seat>>,
    stops: Vec<Stop>,
    /// 骑在那里多付多少（[`Pave::fee`]）
    fee: Vec<i32>,
    /// 每条带的选项在 stops 里从哪到哪
    range: Vec<(usize, usize)>,
    /// hops[a * n + b]：过了 a 再接 b，中间铺多长
    hops: Vec<i32>,
    /// 那一截估准了没有（绕开开工前就有的障碍的下限，或者真铺过）
    sure: Vec<bool>,
    /// 站口（站、口、口外第一格、朝哪边）
    ports: Vec<(u32, u32, Cell, Dir)>,
    /// first[p * n + b]：从站口 p 出来接 b，中间铺多长
    first: Vec<i32>,
    first_sure: Vec<bool>,
    /// 上一次定的：每条带接谁、各选哪个；下一次从这里接着改
    runs: Vec<Vec<usize>>,
    pick: Vec<usize>,
}

/// 一条带：站口、依次接的（带在 ids 里的下标、选项）
struct Run {
    port: usize,
    stops: Vec<(usize, usize)>,
}

fn steps(a: Cell, b: Cell) -> i32 {
    ((a[0] - b[0]).abs() + (a[1] - b[1]).abs()) as i32 * FLAT + (a[2] - b[2]).abs() as i32 * CLIMB
}

impl Planner {
    pub(super) fn new(p: &Pave, todo: &[usize]) -> Planner {
        let ids = todo.to_vec();
        let seats: Vec<Vec<Seat>> = ids.iter().map(|&w| p.wants[w].seats.clone()).collect();
        let free = |c: Cell| p.inside(c) && !p.has(c) && !p.solid(c);
        let good = |s: &Seat, end: bool| {
            let dirs = if end { &s.half } else { &s.perps };
            let side = |&d: &Dir| free(s.before(d)) && (end || free(s.after(d)));
            !dirs.is_empty() && !p.has(s.intake()) && dirs.iter().all(side)
        };
        // 穿得过去的位置一个都没有的，才挑只能当最后一台的
        let ok: Vec<(bool, Vec<usize>)> = seats
            .iter()
            .map(|v| {
                let list = |end| (0..v.len()).filter(|&i| good(&v[i], end)).collect();
                let pass: Vec<usize> = list(false);
                if pass.is_empty() {
                    (true, list(true))
                } else {
                    (false, pass)
                }
            })
            .collect();
        // 位置多的隔几格挑一个：各条带都挑同样那几列（竖带是行），喷涂机才排得成一条直线
        let most = ok.iter().map(|v| v.1.len()).max().unwrap_or(0);
        let gap = most.div_ceil(p.tidy.seats).max(1) as i64;
        let mut stops: Vec<Stop> = Vec::new();
        let mut range = Vec::new();
        for (v, (end, ok)) in seats.iter().zip(&ok) {
            let a = stops.len();
            for (k, &i) in ok.iter().enumerate() {
                let s = &v[i];
                if k > 0 && k + 1 < ok.len() && s.line().1.rem_euclid(gap) != 0 {
                    continue;
                }
                for &dir in if *end { &s.half } else { &s.perps } {
                    let stop = Stop {
                        seat: i,
                        dir,
                        end: *end,
                        from: s.before(dir),
                        to: s.after(dir),
                    };
                    stops.push(stop);
                    if *end {
                        stops.push(stop);
                    }
                }
            }
            range.push((a, stops.len()));
        }
        let from = p.sources();
        let from = from
            .iter()
            .map(|s| (s.station.k, s.station.slot, s.stub[2], s.dir));
        let bend = bend_of(&p.tidy);
        let mut plan = Planner::of(ids, seats, stops, range, from.collect(), bend);
        plan.rate = todo.iter().map(|&w| p.wants[w].rate).collect();
        plan.cap = p.cap;
        plan.fee = (0..plan.range.len())
            .flat_map(|w| (plan.range[w].0..plan.range[w].1).map(move |s| (w, s)))
            .map(|(w, s)| {
                let q = &plan.seats[w][plan.stops[s].seat];
                p.fee(q.x, q.y, q.z, p.wants[todo[w]].raw)
            })
            .collect();
        plan
    }
    /// 选项、站口都有了，两两之间先按直线算
    fn of(
        ids: Vec<usize>,
        seats: Vec<Vec<Seat>>,
        stops: Vec<Stop>,
        range: Vec<(usize, usize)>,
        ports: Vec<(u32, u32, Cell, Dir)>,
        bend: i32,
    ) -> Planner {
        let n = stops.len();
        // 只能当最后一台的，倒过来的那个选项
        let back = |s: usize| stops[s].end && s % 2 == 1;
        let mut hops = vec![0; n * n];
        for (a, p) in stops.iter().enumerate() {
            for (b, q) in stops.iter().enumerate() {
                // 出来那格正好是下一台的取料格、方向也对：少铺一格，也不用找路
                let on = p.dir == q.dir
                    && p.to == [q.from[0] + q.dir[0], q.from[1] + q.dir[1], q.from[2]];
                let no = p.end || back(b);
                hops[a * n + b] = if no {
                    NEVER
                } else if on {
                    -FLAT
                } else {
                    steps(p.to, q.from) + bend * bends(p.to, p.dir, q.from, q.dir)
                };
            }
        }
        let first = ports
            .iter()
            .flat_map(|q| {
                (0..n).map(|b| match back(b) {
                    true => NEVER,
                    false => {
                        let s = &stops[b];
                        steps(q.2, s.from) + bend * bends(q.2, q.3, s.from, s.dir)
                    }
                })
            })
            .collect();
        Planner {
            rate: vec![0.0; ids.len()],
            fee: vec![0; n],
            cap: f64::INFINITY,
            ids,
            seats,
            stops,
            range,
            sure: hops.iter().map(|&d| !(0..NEVER).contains(&d)).collect(),
            hops,
            first_sure: vec![false; ports.len() * n],
            ports,
            first,
            runs: Vec::new(),
            pick: Vec::new(),
        }
    }

    /// 定一回：各条带合起来最短（局部搜索：挪一段、掉头、换位置，再整条重挑位置）
    fn solve(&mut self) -> Vec<Run> {
        let (mut runs, mut pick) = (
            std::mem::take(&mut self.runs),
            std::mem::take(&mut self.pick),
        );
        let n = self.stops.len();
        // 站口那三节也算进长度
        let open: Vec<i32> = (0..n)
            .map(|b| {
                let d = (0..self.ports.len()).map(|p| self.first[p * n + b]).min();
                d.unwrap_or(NEVER) + 3 * FLAT
            })
            .collect();
        let edge = |a: Option<usize>, b: Option<usize>| match (a, b) {
            (_, None) => 0,
            (None, Some(b)) => open[b],
            (Some(a), Some(b)) => self.hops[a * n + b],
        };
        // 每条带先各开一条
        if runs.is_empty() {
            pick = vec![0; self.ids.len()];
            for (w, &(a, b)) in self.range.iter().enumerate() {
                if let Some(s) = (a..b).min_by_key(|&s| open[s] + self.fee[s]) {
                    pick[w] = s;
                    runs.push(vec![w]);
                }
            }
        }
        let load = |ws: &[usize]| ws.iter().map(|&w| self.rate[w]).sum::<f64>();
        let mut left = MOVES;
        loop {
            // 一次挪最省的那一段
            while left > 0 {
                left -= 1;
                let mut best = (0, None);
                let room = self.ports.len() as i32 - runs.len() as i32;
                let loads: Vec<f64> = runs.iter().map(|r| load(r)).collect();
                for (ra, run) in runs.iter().enumerate() {
                    for i in 0..run.len() {
                        for j in i..run.len() {
                            let p = i.checked_sub(1).map(|k| pick[run[k]]);
                            let q = run.get(j + 1).map(|&w| pick[w]);
                            let (s, e) = (pick[run[i]], pick[run[j]]);
                            let off = edge(p, Some(s)) + edge(Some(e), q) - edge(p, q);
                            let whole = run.len() == j + 1 - i;
                            // 只挪一台时能换位置：现在这个位置多付的也省得下
                            let fee = if i == j { self.fee[s] } else { 0 };
                            // 抽走省下的还不如现在最好的那步，插哪都不用看
                            if best.0 <= -off - fee - if whole && room < 0 { NEVER / 4 } else { 0 } {
                                continue;
                            }
                            let mut try_at =
                                |rb: usize, k: usize, p: Option<usize>, q: Option<usize>| {
                                    // 一条带占一个站口：条数比站口多的，并掉一条先算赚
                                    let merge = whole && room < 0 && rb != ra;
                                    let base = edge(p, q) + off + if merge { NEVER / 4 } else { 0 };
                                    let mut see = |cost: i32, flip: bool, stop: Option<usize>| {
                                        if cost - base < best.0 {
                                            best =
                                                (cost - base, Some((ra, i, j, rb, k, flip, stop)));
                                        }
                                    };
                                    if i == j {
                                        let (a, b) = self.range[run[i]];
                                        for s in a..b {
                                            see(
                                                edge(p, Some(s)) + edge(Some(s), q) + self.fee[s]
                                                    - fee,
                                                false,
                                                Some(s),
                                            );
                                        }
                                    } else {
                                        see(edge(p, Some(s)) + edge(Some(e), q), false, None);
                                        see(
                                            edge(p, Some(e ^ 1)) + edge(Some(s ^ 1), q),
                                            true,
                                            None,
                                        );
                                    }
                                };
                            let more = load(&run[i..=j]);
                            for (rb, to) in runs.iter().enumerate() {
                                if rb != ra && loads[rb] + more > self.cap + 1e-6 {
                                    continue; // 一条带运不过来
                                }
                                // 同一条里插回去：位置按抽走那一段之后的数
                                let len = if rb == ra {
                                    to.len() - (j + 1 - i)
                                } else {
                                    to.len()
                                };
                                let at = |k: usize| {
                                    pick[to[if rb == ra && k >= i { k + j + 1 - i } else { k }]]
                                };
                                for k in 0..=len {
                                    let p = k.checked_sub(1).map(at);
                                    let q = (k < len).then(|| at(k));
                                    try_at(rb, k, p, q);
                                }
                            }
                            if !whole && room > 0 {
                                try_at(runs.len(), 0, None, None);
                            }
                        }
                    }
                }
                let Some((ra, i, j, rb, k, flip, stop)) = best.1 else {
                    break;
                };
                let mut seg: Vec<usize> = runs[ra].drain(i..=j).collect();
                if let Some(s) = stop {
                    pick[seg[0]] = s;
                }
                if flip {
                    seg.reverse();
                    for &w in &seg {
                        pick[w] ^= 1;
                    }
                }
                if rb == runs.len() {
                    runs.push(seg);
                } else {
                    runs[rb].splice(k..k, seg);
                }
                runs.retain(|r| !r.is_empty());
            }
            // 次序不变，每条带整条重挑位置；有变短的再挪一轮
            let mut better = false;
            for run in &runs {
                let was: i32 = (0..run.len())
                    .map(|i| {
                        let s = pick[run[i]];
                        edge(i.checked_sub(1).map(|k| pick[run[k]]), Some(s)) + self.fee[s]
                    })
                    .sum();
                let (now, stops) = self.choose(run, |b| open[b]);
                if now < was {
                    better = true;
                    for (&w, s) in run.iter().zip(stops) {
                        pick[w] = s;
                    }
                }
            }
            if !better || left == 0 {
                break;
            }
        }
        let kept = (runs.clone(), pick);
        // 站口一条带占一个：短的先挑；口不够时接得多的先挑
        let len = |run: &Vec<usize>| self.choose(run, |b| open[b]).0;
        if runs.len() > self.ports.len() {
            runs.sort_by_key(|run| std::cmp::Reverse(run.len()));
        } else {
            runs.sort_by_key(len);
        }
        let mut taken = vec![false; self.ports.len()];
        let mut out = Vec::new();
        for run in runs {
            let near = |b: usize| {
                (0..self.ports.len())
                    .filter(|&p| !taken[p])
                    .min_by_key(|&p| self.first[p * n + b])
            };
            let cost = |b: usize| near(b).map_or(NEVER, |p| self.first[p * n + b]);
            let (_, stops) = self.choose(&run, cost);
            let Some(port) = near(stops[0]) else { break };
            taken[port] = true;
            out.push(Run {
                port,
                stops: run.into_iter().zip(stops).collect(),
            });
        }
        (self.runs, self.pick) = kept;
        out
    }

    /// 次序定了，每台骑在哪最短：长度和选项
    fn choose(&self, run: &[usize], open: impl Fn(usize) -> i32) -> (i32, Vec<usize>) {
        let n = self.stops.len();
        let (a, b) = self.range[run[0]];
        let mut cost: Vec<i32> = (a..b).map(|s| open(s) + self.fee[s]).collect();
        let mut back: Vec<Vec<usize>> = Vec::new();
        for q in run.windows(2) {
            let ((a, b), (c, d)) = (self.range[q[0]], self.range[q[1]]);
            let (next, from): (Vec<i32>, Vec<usize>) = (c..d)
                .map(|t| {
                    (a..b)
                        .map(|s| (cost[s - a] + self.hops[s * n + t], s))
                        .min()
                        .map(|(v, s)| (v + self.fee[t], s))
                        .expect("每条带都有选项")
                })
                .unzip();
            cost = next;
            back.push(from);
        }
        let last = self.range[run[run.len() - 1]].0;
        let (total, mut s) = cost
            .iter()
            .enumerate()
            .map(|(i, &c)| (c, last + i))
            .min()
            .expect("每条带都有选项");
        let mut out = vec![s];
        for (k, from) in back.iter().enumerate().rev() {
            s = from[s - self.range[run[k + 1]].0];
            out.push(s);
        }
        out.reverse();
        (total, out)
    }

    /// 照估的，这样串一共铺多长（站口往外两格、每台的取料格和过去那格都算）
    fn total(&self, runs: &[Run]) -> i32 {
        let n = self.stops.len();
        let run = |r: &Run| {
            let head = self.first[r.port * n + r.stops[0].1] + 2 * 25;
            let hops = r.stops.windows(2).map(|q| self.hops[q[0].1 * n + q[1].1]);
            let cells = r
                .stops
                .iter()
                .map(|q| if self.stops[q.1].end { 1 } else { 2 });
            let fees = r.stops.iter().map(|q| self.fee[q.1]);
            head + hops.sum::<i32>() + FLAT * cells.sum::<i32>() + fees.sum::<i32>()
        };
        runs.iter().map(run).sum()
    }
    /// 过了 a（没有是从站口 port 出来）接 b 那一截改成这么长
    fn learn(&mut self, port: usize, a: Option<usize>, b: usize, len: i32) {
        let n = self.stops.len();
        match a {
            // 倒着走一样长：掉头不改里面的长度，solve 才收得住
            Some(a) => {
                for i in [a * n + b, (b ^ 1) * n + (a ^ 1)] {
                    self.hops[i] = len;
                    self.sure[i] = true;
                }
            }
            None => {
                self.first[port * n + b] = len;
                self.first_sure[port * n + b] = true;
            }
        }
    }
    /// 定一回：用到的几截都按绕开障碍的下限估准，变长了就重定
    fn settle(&mut self, p: &mut Pave) -> Vec<Run> {
        let n = self.stops.len();
        let mut runs = self.solve();
        for _ in 0..REFINE {
            let mut longer = false;
            for run in &runs {
                let mut prev: Option<usize> = None;
                for &(_, b) in &run.stops {
                    let a = prev.replace(b);
                    let (was, sure) = match a {
                        Some(a) => (self.hops[a * n + b], self.sure[a * n + b]),
                        None => (
                            self.first[run.port * n + b],
                            self.first_sure[run.port * n + b],
                        ),
                    };
                    if sure {
                        continue;
                    }
                    let from = a.map_or(self.ports[run.port].2, |a| self.stops[a].to);
                    let len = p.least(from, self.stops[b].from).unwrap_or(was + DEAD_END);
                    self.learn(run.port, a, b, len.max(was));
                    longer |= len > was;
                }
            }
            if !longer {
                break;
            }
            runs = self.solve();
        }
        runs
    }

    /// 定一回、照着铺一回。most 是目前最短那回的长度，没有都喷上的是 None
    pub(super) fn lay(
        &mut self,
        p: &mut Pave,
        todo: &mut Vec<usize>,
        lines: &mut Vec<Line>,
        most: Option<i32>,
    ) -> Lay {
        let n = self.stops.len();
        let runs = self.settle(p);
        let mut total = self.total(&runs);
        if most.is_some_and(|m| total >= m) {
            return Lay::Stop;
        }
        for (w, s) in runs.iter().flat_map(|r| &r.stops) {
            p.wants[self.ids[*w]].seats = vec![self.seats[*w][self.stops[*s].seat].clone()];
        }
        // 后面几条带要用的站口先留着，前面铺的别压过去
        let mut stubs: Vec<[Cell; 3]> = Vec::new();
        let sources = p.sources();
        for run in runs.iter().rev() {
            let (k, slot, ..) = self.ports[run.port];
            let src = sources
                .iter()
                .find(|q| q.station.k == k && q.station.slot == slot);
            stubs.extend(src.map(|q| q.stub));
        }
        for run in runs {
            p.held = stubs.concat();
            stubs.pop();
            let (k, slot, ..) = self.ports[run.port];
            let mut line: Option<usize> = None;
            let mut last: Option<usize> = None;
            for (i, s) in run.stops {
                let w = self.ids[i];
                let prev = last.replace(s);
                if !todo.contains(&w) {
                    continue; // 顺路接上了
                }
                let a = match line {
                    Some(q) if lines[q].dead || !p.fits(&lines[q], w) => break,
                    Some(q) => Attach {
                        id: (true, q, lines[q].cells.len()),
                        line: Some(q),
                        src: None,
                        cur: lines[q].cur(),
                        dir: lines[q].dir,
                        open: 0.0,
                    },
                    None => {
                        let to = self.stops[s].from;
                        let far = |q: &Source| {
                            let own = q.station.k == k && q.station.slot == slot;
                            (!own, steps(q.stub[2], to))
                        };
                        let src = p.sources().into_iter().min_by_key(far);
                        let Some(src) = src else { break };
                        Attach {
                            id: (false, k as usize, slot as usize),
                            line: None,
                            cur: src.stub[2],
                            dir: src.dir,
                            open: 2.0,
                            src: Some(src),
                        }
                    }
                };
                let was = match prev {
                    Some(a) => self.hops[a * n + s],
                    None => self.first[run.port * n + s],
                };
                let cut = was as f64 / 25.0 * STRIDE + SLACK;
                let got = p.stride(&a, todo, w, &self.stops[s], cut);
                let len = match &got {
                    Some(h) => {
                        // 到取料格为止，取料格那一步另算（total）
                        let road = &h.cells[..h.cells.len() - !h.dead as usize];
                        {
                            let mut way = vec![a.cur];
                            way.extend(road);
                            toll(&way, &p.tidy) - FLAT
                        }.max(was)
                    }
                    None => was + DEAD_END,
                };
                // 前一台没照定的骑（换过位置），这一截的长度不作数
                let on = match prev {
                    Some(b) => self.stops[b].to == a.cur,
                    None => self.ports[run.port].2 == a.cur,
                };
                if on {
                    self.learn(run.port, prev, s, len);
                }
                total += len - was;
                if most.is_some_and(|m| total >= m) {
                    p.held.clear();
                    return Lay::Over;
                }
                let got = got.or_else(|| {
                    p.wants[w].seats = self.seats[i].clone();
                    p.prune(&[w]);
                    p.hop(&a, todo, w, !self.stops[s].end, cut * 2.0)
                });
                if let Some(h) = got {
                    p.commit(lines, &a, todo, w, h);
                    line = line.or(Some(lines.len() - 1));
                }
            }
        }
        p.held.clear();
        for (i, &w) in self.ids.iter().enumerate() {
            if todo.contains(&w) {
                p.wants[w].seats = self.seats[i].clone();
            }
        }
        p.prune(todo);
        Lay::Done
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 随手摆的几条带：每条几个位置、两个方向，有的只能当最后一台
    fn planner(seed: u32, wants: usize, ports: usize) -> Planner {
        let mut x = seed;
        let mut roll = |n: u32| {
            x = x.wrapping_mul(1_103_515_245).wrapping_add(12345);
            (x >> 16) % n
        };
        let (mut stops, mut range) = (Vec::new(), Vec::new());
        for _ in 0..wants {
            let (a, end) = (stops.len(), roll(5) == 0);
            for seat in 0..1 + roll(3) as usize {
                let (cx, cy) = (roll(30) as f64, roll(20) as f64);
                for d in [1.0, -1.0] {
                    let d = if end { 1.0 } else { d };
                    stops.push(Stop {
                        seat,
                        dir: [0.0, d],
                        end,
                        from: [cx, cy - d, 1.0],
                        to: [cx, cy + d, 1.0],
                    });
                }
            }
            range.push((a, stops.len()));
        }
        let ports = (0..ports).map(|k| (k as u32, 0, [roll(30) as f64, 0.0, 0.0], [0.0, 1.0]));
        Planner::of(
            (0..wants).collect(),
            Vec::new(),
            stops,
            range,
            ports.collect(),
            0,
        )
    }

    #[test]
    fn every_belt_gets_one_place() {
        for seed in 0..60 {
            let (wants, ports) = (2 + seed as usize % 9, 3 + seed as usize % 4);
            let mut p = planner(seed, wants, ports);
            let ends = p.range.iter().filter(|r| p.stops[r.0].end).count();
            let runs = p.solve();
            let mut got: Vec<usize> = Vec::new();
            for r in &runs {
                got.extend(r.stops.iter().map(|q| q.0));
                for (k, &(w, s)) in r.stops.iter().enumerate() {
                    assert!(
                        (p.range[w].0..p.range[w].1).contains(&s),
                        "骑在自己的位置上"
                    );
                    assert!(!p.stops[s].end || ends > ports || k + 1 == r.stops.len());
                }
            }
            got.sort_unstable();
            let mut at: Vec<usize> = runs.iter().map(|r| r.port).collect();
            at.sort_unstable();
            at.dedup();
            assert_eq!(at.len(), runs.len(), "一条线一个站口");
            if ends <= ports {
                assert_eq!(got, (0..wants).collect::<Vec<_>>(), "第 {seed} 份");
                assert!(p.total(&runs) < NEVER);
            }
        }
    }

    #[test]
    fn no_belt_carries_more_than_it_can() {
        // 2026/12/22：处理器 260/分全喷一级，14 台全串在一条黄带上，要 429 个/分、只运得了 360
        for seed in 0..60 {
            let (wants, ports) = (2 + seed as usize % 9, 12);
            let mut p = planner(seed, wants, ports);
            p.rate = (0..wants).map(|w| 40.0 + 10.0 * (w % 4) as f64).collect();
            p.cap = 120.0;
            let runs = p.solve();
            let load = |r: &Run| r.stops.iter().map(|q| p.rate[q.0]).sum::<f64>();
            assert!(runs.iter().all(|r| load(r) <= p.cap), "第 {seed} 份");
            assert_eq!(runs.iter().map(|r| r.stops.len()).sum::<usize>(), wants);
        }
    }

    #[test]
    fn no_port_still_stops() {
        // 2026/12/22：没有空站口时里面全是 NEVER，掉头来回倒，停不下来
        for seed in 0..60 {
            assert!(planner(seed, 11, 0).solve().is_empty());
        }
    }
}
