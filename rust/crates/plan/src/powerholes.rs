//! 卫星配电站在行里的空位（src/plan/layout/powerholes.js）。
//!
//! 为什么、怎么挖见 JS 的文件头：route() 第一遍排完、估供电有够不着的（powerBands 的 lonely）时，按第一遍真实的位置给它们在行里挖空位
//! （行尾空地，或两台工厂之间的缝，缝不够宽就把右边的工厂往右挪），再排第二遍（positions.rs 照这份计划挪工厂、留空位），两遍取代价低的。
//! 挖法、挑法（覆盖得多、挪得少、离得近）、目标的分桶、下一个要管的目标怎么找、挪工厂时只重算哪些覆盖关系，都照抄 JS：
//! 每一步挑中谁取决于这些先后，结果才和 JS 一样。
//!
//! route() 怎么用（route.js）：第一遍 first = layout(…, holePlan None)；opt.power 是 substation、opt.power_holes 开、first 没被拒、
//! first.power_plan 的 lonely 不空、route() 收的 streets 是空的，才 plan = power_holes(graph, &PowerHolesInput::from_layout(first), opt)；
//! plan 空就返回 first；不然排第二遍 layout(…, holePlan Some(plan))，rejectFloor 包一层：floor ≥ first.cost 就拒，不然问原来的；
//! 返回 second.cost < first.cost ? second : first（second 被原来的 rejectFloor 拒了、下限又比 first.cost 低时返回的是被拒的 second，照抄）。
//!
//! 和 JS 不一样的地方：JS 的稀疏数组（桶、每列排好的目标）在这里是补齐了空位的 Vec（空的 Vec 就是 JS 的空洞，长度的意思一样）；
//! 目标号、桶号这些 JS 存在 Int32Array 里的照样用整数。
// 照抄 JS 的写法：!(a <= b) 遇 NaN 和 a > b 不一样
#![allow(clippy::neg_cmp_op_on_partial_ord)]
use crate::ctx::RouteError;
use crate::power::{power_scale, PowerOpts};
use crate::shared::STATION_COLS;
use crate::sorters::PosView;
use data::rules::power::{power_reach, PowerType};
use data::{power_apart, substation_pad, FactoryKind, GroupGeo, ItemId, SUBSTATION};
use model::golden::fast::HashSet;
use model::graph::{Graph, Group};
use model::layout::{HolePlan, Layout, Lonely};
use model::options::Opt;

/// 第二遍行的位置会有一点出入（通道宽窄跟着变），覆盖按半径少 1 格算
const MARGIN: f64 = 1.0;
/// 目标按 GRID × GRID 格分桶；坐标不是有限数或绝对值超过 GRID_MAX 的不进桶，每次都看
const GRID: f64 = 8.0;
const GRID_MAX: f64 = 1e6;

/// powerHoles 读的第一遍布局（JS 的 L：rows、pos、rowCy、width、height、powerPlan.lonely）
#[derive(Clone, Copy)]
pub struct PowerHolesInput<'a> {
    pub rows: &'a [Vec<String>],
    pub pos: PosView<'a>,
    pub row_cy: &'a [f64],
    pub width: f64,
    pub height: f64,
    /// L.powerPlan?.lonely ?? []
    pub lonely: &'a [Lonely],
}

impl<'a> PowerHolesInput<'a> {
    /// 从 route() 第一遍的结果取
    pub fn from_layout(l: &'a Layout) -> Self {
        PowerHolesInput {
            rows: &l.rows,
            pos: PosView::Map(&l.pos),
            row_cy: &l.row_cy,
            width: l.width,
            height: l.height,
            lonely: l
                .power_plan
                .as_ref()
                .map_or(&[][..], |p| p.lonely.as_slice()),
        }
    }
}

/// 组的几何换成 data 的 GroupGeo（substationPad 读的那几样，同 power.rs）
fn geo(g: &Group) -> GroupGeo {
    GroupGeo {
        kind: FactoryKind::parse(g.kind.as_str()),
        factory_id: Some(ItemId(g.factory_id)),
        levels: Some(g.levels),
        level_z: Some(g.level_z),
        lat_ew: g.lat_ew,
        body_width: Some(g.body_width),
        body_below: Some(g.body_below),
        body_above: Some(g.body_above),
    }
}

/// 同 jsmath::pow(v, 2.0)
fn sq(v: f64) -> f64 {
    v * v
}

/// 行里的一台工厂：中心列、半宽，左右各要多隔几格（配电站对这种工厂的留格）
#[derive(Clone, Copy)]
struct Fac {
    x: f64,
    hw: f64,
    pad_l: f64,
    pad_r: f64,
}

/// 挑中的位置
#[derive(Clone, Copy)]
struct Best {
    h: usize,
    k: usize,
    x: f64,
    shift: f64,
    end: f64,
    gain: u32,
    dy: f64,
}

/// JS 里 powerHoles 的局部变量和内部函数
struct Digger {
    r: usize,
    kx: f64,
    ky: f64,
    r2: f64,
    rmax: f64,
    x0: f64,
    cy: Vec<f64>,
    limit: f64,
    /// 每行的工厂按 x 从左到右（挪动只改这里）
    f: Vec<Vec<Fac>>,
    /// 每行右边第一列空列
    ends: Vec<f64>,
    /// 每行的 lo(h, 0..=n)（用到才算，挪过工厂的行作废）和它是不是不减
    lo_row: Vec<Option<Vec<f64>>>,
    mono: Vec<bool>,
    // 目标：坐标、属于哪一行、被几座空位盖住、跳过没有
    tx: Vec<f64>,
    ty: Vec<f64>,
    trow: Vec<i64>,
    cnt: Vec<i32>,
    skip: Vec<bool>,
    moving: Vec<bool>,
    /// 每行自己的目标
    row_t: Vec<Vec<usize>>,
    // 分桶：grid[by][bx] 是目标号，slot 是目标在桶里的下标；不进桶的在 extra 里
    x0g: f64,
    y0g: f64,
    grid: Vec<Vec<Vec<usize>>>,
    extra: Vec<usize>,
    by: Vec<i32>,
    bx: Vec<i32>,
    slot: Vec<usize>,
    /// 桶的列数
    cols: usize,
    buf: Vec<usize>,
    // 下一个要管的：每列排好的 open 目标（None 是要重排）、取到第几个、从哪一列找起
    cp: usize,
    col: Vec<Option<Vec<usize>>>,
    col_at: Vec<usize>,
    // 挖好的空位（按挖的先后）、每行的空位（plan 的下标）、每行用过的缝、东西挨着都嫌近的行
    plan: Vec<HolePlan>,
    row_p: Vec<Vec<usize>>,
    used: Vec<HashSet<usize>>,
    close: Vec<Option<Vec<usize>>>,
    s_min: f64,
    s_max: f64,
}

impl Digger {
    /// 缝 k 左边最后一格被占的列（lo），按行算好存着
    fn los(&mut self, h: usize) -> &[f64] {
        if self.lo_row[h].is_none() {
            let f = &self.f[h];
            let mut a = vec![0.0; f.len() + 1];
            a[0] = self.x0 - 1.0;
            let mut up = true;
            for k in 1..=f.len() {
                let q = f[k - 1];
                a[k] = q.x + q.hw + q.pad_r;
                if k < f.len() && !(a[k - 1] <= a[k]) {
                    up = false;
                }
            }
            self.mono[h] = up;
            self.lo_row[h] = Some(a);
        }
        self.lo_row[h].as_deref().expect("刚算好")
    }

    fn lo(&mut self, h: usize, k: usize) -> f64 {
        self.los(h)[k]
    }

    /// 缝 k 右边第一格被占的列（行尾是 +∞）
    fn hi(&self, h: usize, k: usize) -> f64 {
        match self.f[h].get(k) {
            None => f64::INFINITY,
            Some(q) => q.x - q.hw - q.pad_l,
        }
    }

    /// 缝 0..n−1 里最后一个 lo + 2 > X 不成立的（没有就是 −1），和从 n − 1 往回一个个找的结果一样
    fn last_gap(&mut self, h: usize, xx: f64) -> i64 {
        self.los(h);
        let n = self.f[h].len();
        let a = self.lo_row[h].as_deref().expect("刚算好");
        if !self.mono[h] {
            let mut j = n as i64 - 1;
            while j >= 0 && a[j as usize] + 2.0 > xx {
                j -= 1;
            }
            return j;
        }
        let (mut l, mut r) = (0usize, n);
        while l < r {
            let m = (l + r) >> 1;
            if a[m] + 2.0 > xx {
                r = m;
            } else {
                l = m + 1;
            }
        }
        l as i64 - 1
    }

    /// 中心在 (sx, sy) 的空位盖不盖得住目标 i（目标往右挪 dx 以后）：覆盖按椭圆
    fn covers(&self, sx: f64, sy: f64, i: usize, dx: f64) -> bool {
        sq(self.kx * (self.tx[i] + dx - sx)) + sq(self.ky * (self.ty[i] - sy)) <= self.r2
    }

    fn in_grid(&self, i: usize) -> bool {
        self.tx[i].abs() <= GRID_MAX && self.ty[i].abs() <= GRID_MAX
    }

    fn put(&mut self, i: usize) {
        let b = self.by[i] as usize;
        if self.grid.len() <= b {
            self.grid.resize_with(b + 1, Vec::new);
        }
        let c = ((self.tx[i] - self.x0g) / GRID).floor();
        self.bx[i] = c as i32;
        let cu = c as usize;
        let row = &mut self.grid[b];
        if row.len() <= cu {
            row.resize_with(cu + 1, Vec::new);
        }
        self.slot[i] = row[cu].len();
        row[cu].push(i);
        if cu >= self.cols {
            self.cols = cu + 1;
        }
    }

    fn take(&mut self, i: usize) {
        let arr = &mut self.grid[self.by[i] as usize][self.bx[i] as usize];
        let last = arr.pop().expect("目标在这个桶里");
        if last != i {
            arr[self.slot[i]] = last;
            self.slot[last] = self.slot[i];
        }
    }

    /// 目标 i 的 x 变大以后换桶
    fn rebucket(&mut self, i: usize) {
        if self.by[i] < 0 {
            return;
        }
        if !(self.tx[i] <= GRID_MAX) {
            self.take(i);
            self.by[i] = -1;
            self.extra.push(i);
        } else if ((self.tx[i] - self.x0g) / GRID).floor() != self.bx[i] as f64 {
            self.take(i);
            self.put(i);
        }
    }

    /// 可能被中心在 xa..xb、纵向 y 的空位盖住的目标写进 buf，返回个数（多给不漏）
    fn gather(&mut self, xa: f64, xb: f64, y: f64) -> usize {
        self.buf.clear();
        let mut b0 = ((y - self.rmax - self.y0g) / GRID).floor();
        let mut b1 = ((y + self.rmax - self.y0g) / GRID).floor();
        if !(b0 >= 0.0) {
            b0 = 0.0;
        }
        let glen = self.grid.len() as f64;
        if !(b1 < glen) {
            b1 = glen - 1.0;
        }
        let mut c0 = ((xa - self.rmax - self.x0g) / GRID).floor();
        let c1 = ((xb + self.rmax - self.x0g) / GRID).floor();
        if !(c0 >= 0.0) {
            c0 = 0.0;
        }
        let mut b = b0;
        while b <= b1 {
            let row = &self.grid[b as usize];
            let rlen = row.len() as f64;
            let e = if c1 < rlen { c1 } else { rlen - 1.0 };
            let mut c = c0;
            while c <= e {
                self.buf.extend_from_slice(&row[c as usize]);
                c += 1.0;
            }
            b += 1.0;
        }
        self.buf.extend_from_slice(&self.extra);
        self.buf.len()
    }

    fn open(&self, i: usize) -> bool {
        self.cnt[i] == 0 && !self.skip[i]
    }

    /// 下一个要管的：还没覆盖、没跳过的里 x 最小的，同 x 取号小的
    fn next(&mut self) -> Option<usize> {
        let mut t: Option<usize> = None;
        while self.cp < self.cols {
            let cp = self.cp;
            if self.col.len() <= cp {
                self.col.resize(cp + 1, None);
                self.col_at.resize(cp + 1, 0);
            }
            if self.col[cp].is_none() {
                let mut list = Vec::new();
                for row in &self.grid {
                    if let Some(arr) = row.get(cp) {
                        list.extend(arr.iter().copied().filter(|&i| self.open(i)));
                    }
                }
                // 桶里的 x 都是有限数
                let tx = &self.tx;
                list.sort_by(|&a, &b| {
                    tx[a]
                        .partial_cmp(&tx[b])
                        .expect("桶里的 x 是有限数")
                        .then(a.cmp(&b))
                });
                self.col[cp] = Some(list);
                self.col_at[cp] = 0;
            }
            let list = self.col[cp].as_ref().expect("刚排好");
            let mut p = self.col_at[cp];
            while p < list.len() {
                let i = list[p];
                if self.open(i) && self.by[i] >= 0 && self.bx[i] as usize == cp {
                    break;
                }
                p += 1;
            }
            self.col_at[cp] = p;
            if p < list.len() {
                t = Some(list[p]);
                break;
            }
            self.cp += 1;
        }
        // 不进桶的另看；x 是 NaN、y 不是有限数的不管
        for &i in &self.extra {
            if self.open(i)
                && !self.tx[i].is_nan()
                && self.ty[i].is_finite()
                && t.is_none_or(|t| self.tx[i] < self.tx[t] || (self.tx[i] == self.tx[t] && i < t))
            {
                t = Some(i);
            }
        }
        t
    }

    /// 目标 i 的状态或位置变过：open 的话它那一列要重排、cp 不能在它右边
    fn refresh(&mut self, i: usize) {
        if !self.open(i) || self.by[i] < 0 {
            return;
        }
        let b = self.bx[i] as usize;
        if self.col.len() <= b {
            self.col.resize(b + 1, None);
            self.col_at.resize(b + 1, 0);
        }
        self.col[b] = None;
        if b < self.cp {
            self.cp = b;
        }
    }

    /// 两座配电站要南北隔 6 或东西隔 7：第 h 行第 x 列和已挖的空位挨得太近
    fn near(&mut self, h: usize, x: f64) -> bool {
        if self.plan.is_empty() {
            return false;
        }
        if self.close[h].is_none() {
            let cy = &self.cy;
            let list = (0..self.r)
                .filter(|&h2| !power_apart(SUBSTATION, SUBSTATION, 0.0, cy[h2] - cy[h], None))
                .collect();
            self.close[h] = Some(list);
        }
        let close = self.close[h].as_ref().expect("刚算好");
        close.iter().any(|&h2| {
            self.row_p[h2].iter().any(|&si| {
                // JS 的 powerApart(2212, 2212, dx, dy)：两座配电站不看 3.5 m 那条（k 不给）
                !power_apart(
                    SUBSTATION,
                    SUBSTATION,
                    self.plan[si].x - x,
                    self.cy[h2] - self.cy[h],
                    None,
                )
            })
        })
    }

    /// 已挖的空位的横向范围
    fn span(&mut self) {
        self.s_min = f64::INFINITY;
        self.s_max = f64::NEG_INFINITY;
        for s in &self.plan {
            if s.x < self.s_min {
                self.s_min = s.x;
            }
            if s.x > self.s_max {
                self.s_max = s.x;
            }
        }
    }

    /// 目标 i 和已挖的各空位之间的覆盖关系按现在的位置计入（d = 1）或去掉（d = −1）
    fn pairs(&mut self, i: usize, d: i32) {
        if self.tx[i] - self.s_max > self.rmax || self.s_min - self.tx[i] > self.rmax {
            return;
        }
        let mut n = 0;
        for h2 in 0..self.r {
            if sq(self.ky * (self.ty[i] - self.cy[h2])) <= self.r2 {
                for &si in &self.row_p[h2] {
                    if self.covers(self.plan[si].x, self.cy[h2], i, 0.0) {
                        n += d;
                    }
                }
            }
        }
        self.cnt[i] += n;
    }
}

/// powerHoles(L, opt)：按第一遍的布局给够不着的挖空位。按挖的先后：第 row 行第 k 台（行里按块的先后、块里按台数）起往右挪 shift 列，
/// 配电站中心最后落在第 x 列（占 x−1..x+1，纵向在这一行的中心）。positions.rs 照这个先后挪
pub fn power_holes(
    graph: &Graph,
    l: &PowerHolesInput,
    opt: &Opt,
) -> Result<Vec<HolePlan>, RouteError> {
    let lonely = l.lonely;
    let r = l.rows.len();
    if lonely.is_empty() || r == 0 {
        return Ok(Vec::new());
    }
    let po = PowerOpts::of_route(opt).map_err(RouteError::new)?;
    let cover = power_reach(PowerType::Substation, &po.reach).cover;
    // 覆盖按椭圆（power.js）
    let [kx, ky] = power_scale(PowerType::Substation, l.width, l.height, &po, true);
    let r2 = jsmath::pow(cover - MARGIN, 2.0);
    let rmax = r2.sqrt() + 1.0; // 按桶找目标的外框比半径多 1 格，浮点误差漏不掉
    let x0 = if opt.station.is_some() {
        STATION_COLS
    } else {
        opt.left_margin
    }; // 生产区第一列
    let cy: Vec<f64> = (0..r)
        .map(|h| l.row_cy.get(h).copied().unwrap_or(f64::NAN))
        .collect();
    let pos_of = |bid: &str| {
        l.pos
            .get(bid)
            .ok_or_else(|| RouteError::new(format!("powerHoles：pos 里没有块 {bid}")))
    };
    // 每行的工厂按 x 从左到右，左右各要多隔几格按配电站对这种工厂的留格
    let mut f: Vec<Vec<Fac>> = Vec::with_capacity(r);
    let mut ends: Vec<f64> = Vec::with_capacity(r);
    for row in l.rows {
        let mut facs = Vec::new();
        let mut end = f64::NEG_INFINITY;
        for bid in row {
            let p = pos_of(bid)?;
            let g = graph.group(p.g);
            let pad = substation_pad(&geo(g)).pad;
            let hw = (g.body_width - 1.0) / 2.0;
            facs.extend(p.centers.iter().map(|&x| Fac {
                x,
                hw,
                pad_l: pad.left,
                pad_r: pad.right,
            }));
            end = jsmath::max(end, p.x1);
        }
        f.push(facs);
        // 每行右边第一列空列
        ends.push(if row.is_empty() { x0 } else { end + 1.0 });
    }
    let max_w = opt.max_width.filter(|&w| w != 0.0 && !w.is_nan());
    let limit = jsmath::min(
        jsmath::max_of(&ends),
        max_w.map_or(f64::INFINITY, |w| w - 1.0),
    );

    // 要覆盖的：够不着的工厂、分拣器。tx 跟着挪工厂变；trow 记属于哪一行；cnt 是盖住它的空位数，0 就是还没覆盖
    let n = lonely.len();
    let mut d = Digger {
        r,
        kx,
        ky,
        r2,
        rmax,
        x0,
        cy,
        limit,
        f,
        ends,
        lo_row: vec![None; r],
        mono: vec![false; r],
        tx: lonely.iter().map(|t| t.x).collect(),
        ty: lonely.iter().map(|t| t.y).collect(),
        trow: vec![-1; n],
        cnt: vec![0; n],
        skip: vec![false; n],
        moving: vec![false; n],
        row_t: vec![Vec::new(); r],
        x0g: f64::INFINITY,
        y0g: f64::INFINITY,
        grid: Vec::new(),
        extra: Vec::new(),
        by: vec![-1; n],
        bx: vec![0; n],
        slot: vec![0; n],
        cols: 0,
        buf: Vec::with_capacity(n),
        cp: 0,
        col: Vec::new(),
        col_at: Vec::new(),
        plan: Vec::new(),
        row_p: vec![Vec::new(); r],
        used: vec![HashSet::default(); r],
        close: vec![None; r],
        s_min: f64::INFINITY,
        s_max: f64::NEG_INFINITY,
    };
    // 同一块的各台、各根常常连着，块号和上一个一样的不用再查
    let mut last: Option<(&str, i64)> = None;
    for (i, t) in lonely.iter().enumerate() {
        let row = match (t.bid.as_deref(), last) {
            (Some(b), Some((k, row))) if k == b => row,
            (Some(b), _) => {
                let row = l.pos.get(b).map_or(-1, |p| p.row as i64);
                last = Some((b, row));
                row
            }
            (None, _) => -1,
        };
        d.trow[i] = row;
        if row >= 0 && (row as usize) < r {
            d.row_t[row as usize].push(i);
        }
    }
    // 分桶
    for i in 0..n {
        if d.in_grid(i) {
            d.x0g = jsmath::min(d.x0g, d.tx[i]);
            d.y0g = jsmath::min(d.y0g, d.ty[i]);
        }
    }
    for i in 0..n {
        if !d.in_grid(i) {
            d.extra.push(i);
        } else {
            d.by[i] = ((d.ty[i] - d.y0g) / GRID).floor() as i32;
            d.put(i);
        }
    }

    while let Some(t) = d.next() {
        let t_x = d.tx[t];
        let mut best: Option<Best> = None;
        for h in 0..r {
            let dy = d.cy[h] - d.ty[t];
            let ey = ky * dy;
            if ey * ey > r2 {
                continue;
            }
            let reach = (r2 - ey * ey).sqrt() / kx;
            let nf = d.f[h].len();
            let mut k: i64 = -1;
            let mut x = f64::NAN;
            // 行尾空地：不用挪工厂，挑够得着它的最靠右一格
            let l0 = d.lo(h, nf);
            let mut xe = jsmath::min((t_x + reach).floor(), d.limit - 2.0);
            while xe >= l0 + 2.0 && xe >= t_x - reach {
                if !d.near(h, xe) {
                    k = nf as i64;
                    x = xe;
                    break;
                }
                xe -= 1.0;
            }
            // 够不着就找行里的缝：找最靠右、够得着、没用过、和别的空位隔够的
            if k < 0 {
                let mut j = d.last_gap(h, t_x + reach);
                while j >= 0 && d.lo(h, j as usize) + 2.0 >= t_x - reach {
                    let ju = j as usize;
                    let xj = d.lo(h, ju) + 2.0;
                    if !d.used[h].contains(&ju) && !d.near(h, xj) {
                        k = j;
                        x = xj;
                        break;
                    }
                    j -= 1;
                }
            }
            if k < 0 {
                continue;
            }
            let k = k as usize;
            let shift = if k == nf {
                0.0
            } else {
                jsmath::max(0.0, d.lo(h, k) + 4.0 - d.hi(h, k))
            };
            let end = if k == nf {
                jsmath::max(d.ends[h], x + 2.0)
            } else {
                d.ends[h] + shift
            };
            if end > d.limit {
                continue;
            }
            // 新覆盖几个（这一行缝右边的挪过以后再算）
            let at = d.lo(h, k);
            let mut gain = 0u32;
            let m = d.gather(if shift > 0.0 { x - shift } else { x }, x, d.cy[h]);
            for a in 0..m {
                let i = d.buf[a];
                let dx = if d.trow[i] == h as i64 && d.tx[i] > at {
                    shift
                } else {
                    0.0
                };
                if d.cnt[i] == 0 && d.covers(x, d.cy[h], i, dx) {
                    gain += 1;
                }
            }
            if gain == 0 {
                continue;
            }
            let better = match &best {
                None => true,
                Some(b) => {
                    gain > b.gain
                        || (gain == b.gain
                            && (shift < b.shift || (shift == b.shift && dy.abs() < b.dy.abs())))
                }
            };
            if better {
                best = Some(Best {
                    h,
                    k,
                    x,
                    shift,
                    end,
                    gain,
                    dy,
                });
            }
        }
        let Some(best) = best else {
            d.skip[t] = true; // 够得着它的行都没有余量：留给搜索（外沿加地、腾出行尾）
            continue;
        };
        let Best { h, k, shift, .. } = best;
        let cyh = d.cy[h];
        let mut touched: Vec<usize> = Vec::new(); // 挪过的、盖住的空位数变少的目标，最后 refresh
        if shift > 0.0 {
            // 缝右边的工厂往右挪，连同这一行要覆盖的、已经留好的空位。挪动的目标和各空位的覆盖关系先按旧位置去掉、挪完按新位置加回来；
            // 挪动的空位和没挪的目标之间的，逐对按新旧位置改
            let at = d.lo(h, k);
            let mq: Vec<usize> = d.row_t[h]
                .iter()
                .copied()
                .filter(|&i| d.tx[i] > at)
                .collect();
            let ms: Vec<usize> = d.row_p[h]
                .iter()
                .copied()
                .filter(|&si| d.plan[si].x > at)
                .collect();
            d.span();
            for &i in &mq {
                d.moving[i] = true;
                d.pairs(i, -1);
            }
            for &si in &ms {
                let sx = d.plan[si].x;
                let x1 = sx + shift;
                let m = d.gather(sx, x1, cyh);
                for a in 0..m {
                    let i = d.buf[a];
                    if d.moving[i] {
                        continue;
                    }
                    let dd =
                        i32::from(d.covers(x1, cyh, i, 0.0)) - i32::from(d.covers(sx, cyh, i, 0.0));
                    if dd != 0 {
                        d.cnt[i] += dd;
                        touched.push(i);
                    }
                }
                d.plan[si].x = x1;
            }
            for q in d.f[h][k..].iter_mut() {
                q.x += shift;
            }
            d.lo_row[h] = None;
            for &i in &mq {
                d.tx[i] += shift;
                d.rebucket(i);
            }
            d.span();
            for &i in &mq {
                d.pairs(i, 1);
                d.moving[i] = false;
                touched.push(i);
            }
        }
        let si = d.plan.len();
        d.plan.push(HolePlan {
            row: h as u32,
            k: k as u32,
            shift,
            x: best.x,
        });
        d.row_p[h].push(si);
        d.used[h].insert(k);
        d.ends[h] = best.end;
        let m = d.gather(best.x, best.x, cyh);
        for a in 0..m {
            let i = d.buf[a];
            if d.covers(best.x, cyh, i, 0.0) {
                d.cnt[i] += 1;
            }
        }
        for i in touched {
            d.refresh(i);
        }
    }
    Ok(d.plan)
}
