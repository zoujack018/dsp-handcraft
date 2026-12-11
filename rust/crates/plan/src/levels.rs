//! 高架段分层（src/plan/layout/levels.js）：在两两约束下给每段挑一层，长的段尽量低、短的段去高层。
//!
//! 约束（elevation.js 的 liftLegs 算好给进来）：neq 两段不能同层；above[i] 里的段 i 都必须比它们高；bad 怎么都放不下。
//! 做法：按「必须比别人低的先排」的拓扑序、同等条件长的先排，每段放到满足约束的最低层；贪心超过 maxLevel 时在 1..maxLevel 层里
//! 做最小冲突局部搜索（fit / fitSearch）；最后反复「能往下落就落、和更短的段换层」。
//!
//! 和 JS 的差别（都不改结果）：
//! - JS 按线程复用的缓冲区（`room`、`levelBuf`……、toCsr 的 `rowMark` / `rowStamp`）只为提速：这里收在 [`LevelScratch`]
//!   （[`solve_levels_with`]，liftLegs 的那份放在 elevation 的 Scratch 里）、toCsr 的标记表由调用方给（[`to_csr_with`]）；
//!   每处都先写后读，结果和缓冲区以前装过什么无关。[`solve_levels`]、[`to_csr`] 每次现开一份。
//! - JS 的 `csrOf` 把 Set 数组转成 CSR，只有 JS 的测试用；这里只收 CSR（[`Csr`]）。
//! - `onGreedy(hookCtx, nDead)` 的 hookCtx 只是原样转交，这里不要：回调自己带着上下文（[`solve_levels`] 的 `on_greedy`）。
//!
//! 整数：层用 i32（JS 存在 Int32Array 里）；CSR、边用 u32（都是段号、偏移，不会是负的）；随机数、位表用 u32 的回绕运算，
//! 和 JS 的 `>>> 0`、`Math.imul`、`x & -x`、`Math.clz32` 逐位一样。

/// CSR 约束表：第 i 行是 `adj[off[i] .. off[i + 1])`，`off[0] = 0`，行内按加的先后、不重复（[`to_csr`] 排的）。
/// 两个数组可以比要的长（liftLegs 的缓冲区按线程复用），只读前 n + 1 个和前 `off[n]` 个
#[derive(Clone, Copy, Debug)]
pub struct Csr<'a> {
    pub off: &'a [u32],
    pub adj: &'a [u32],
}

impl<'a> Csr<'a> {
    /// 第 i 行
    #[inline]
    fn row(&self, i: usize) -> &'a [u32] {
        &self.adj[self.off[i] as usize..self.off[i + 1] as usize]
    }
}

/// toCsr：按先后记下的 m 条边 e（第 t 条：行 `e[2t]`、值 `e[2t + 1]`，都在 0..n）排成 n 行的 CSR，写进 off（至少 n + 1 长）、adj（至少 m 长）。
/// 同一行按记下的先后放（计数排序是稳定的），重复的值只留第一次。只写 `off[0..=n]`、`adj[0..m)`：
/// 去重后 adj 里 `[off[n], m)` 留着计数排序放的值，别处原样（同 JS，测试连这些一起比）
pub fn to_csr(n: usize, e: &[u32], m: usize, off: &mut [u32], adj: &mut [u32]) {
    to_csr_with(&mut Vec::new(), n, e, m, off, adj);
}

/// 同 [`to_csr`]，去重的标记表用调用方的（按线程复用；进来时装着什么都行）
pub fn to_csr_with(
    mark: &mut Vec<u32>,
    n: usize,
    e: &[u32],
    m: usize,
    off: &mut [u32],
    adj: &mut [u32],
) {
    off[..=n].fill(0);
    for t in 0..m {
        off[e[2 * t] as usize + 1] += 1;
    }
    for i in 0..n {
        off[i + 1] += off[i];
    }
    // t 递增着放：同一行里先记的在前
    for t in 0..m {
        let r = e[2 * t] as usize;
        adj[off[r] as usize] = e[2 * t + 1];
        off[r] += 1;
    }
    // 放完 off[i] 停在第 i 行末尾（= 第 i + 1 行开头），挪回一位
    for i in (1..=n).rev() {
        off[i] = off[i - 1];
    }
    off[0] = 0;
    // 每行就地去重：往前挪（写的位置不超过读的位置），新的 off 跟着写。mark[j] = 值 j 出现过的那一行的戳（行号 + 1）
    mark.clear();
    mark.resize(n, 0);
    let mut w = 0usize;
    for i in 0..n {
        let s = i as u32 + 1;
        let a = off[i] as usize;
        let b = off[i + 1] as usize;
        off[i] = w as u32;
        for t in a..b {
            let j = adj[t];
            if mark[j as usize] == s {
                continue;
            }
            mark[j as usize] = s;
            adj[w] = j;
            w += 1;
        }
    }
    off[n] = w as u32;
}

/// solveLevels 的输入（JS 的第二个参数 o，回调另外给）
#[derive(Clone, Copy, Debug)]
pub struct LevelInput<'a> {
    /// 每段的格子数（权重）
    pub len: &'a [u32],
    /// 不能同层的段
    pub neq: Csr<'a>,
    /// above[i] 里的段 i 都必须比它们高
    pub above: Csr<'a>,
    /// 怎么都放不下的段（自己走回头路、两叠升降同格的短的那段……）
    pub bad: &'a [bool],
    /// 不罚的最高层：贪心排出来超过它时先在这几层里找没有冲突的分配
    pub max_level: i32,
    /// 最高试到第几层（再高就算断开；liftLegs 给 maxLevel + 24）
    pub top: i32,
}

/// solveLevels：每段的层，0 表示断开。
/// - `fixed_ok(i, L)`：第 L 层和已经固定的东西（物流站、喷涂保护区、形状随层变的段）不冲突。调用的先后和参数同 JS（liftLegs 的那个有缓存，先后要一样）。
/// - `on_greedy(nDead)`：贪心放完层、局部搜索之前问一次（route.js 的 elevAsk），nDead 是到这里判死的段数；答 true 就不往下算，返回 None
///   （JS 返回 null，liftLegs 随即作废这次评估）。JS 的 hookCtx 不要：回调自己带着上下文。
///
/// 每次现开缓冲区；反复调用时用 [`solve_levels_with`]
pub fn solve_levels(
    n: usize,
    o: &LevelInput,
    fixed_ok: impl FnMut(usize, i32) -> bool,
    on_greedy: Option<&mut dyn FnMut(usize) -> bool>,
) -> Option<Vec<i32>> {
    let mut sc = LevelScratch::default();
    solve_levels_with(&mut sc, n, o, fixed_ok, on_greedy).map(<[i32]>::to_vec)
}

/// solveLevels 按线程复用的缓冲区（JS 的 room、levelBuf……）：调用方一个线程留一份（`LevelScratch::default()` 起步）。
/// 内容不跨调用（每处先写后读），结果和它以前装过什么无关
#[derive(Debug, Default)]
pub struct LevelScratch {
    below_off: Vec<u32>,
    below_adj: Vec<u32>,
    level: Vec<i32>,
    dead: Vec<bool>,
    order: Vec<usize>,
    /// topo_order
    indeg: Vec<i32>,
    done: Vec<bool>,
    /// fit
    ids: Vec<usize>,
    d_off: Vec<usize>,
    d_len: Vec<usize>,
    d_buf: Vec<i32>,
    free: Vec<usize>,
    is_free: Vec<bool>,
    pos: Vec<usize>,
    cl: Vec<i32>,
    words: Vec<u32>,
    wcnt: Vec<i32>,
    tabu: Vec<i32>,
    best: Vec<i32>,
    per: Vec<i32>,
    pick: Vec<i32>,
    out: Vec<bool>,
    stack: Vec<usize>,
    /// improve
    live: Vec<usize>,
    /// 返回的每段的层
    result: Vec<i32>,
}

/// v 清空后填 k 个 x（留着以前的容量）
fn refill<T: Clone>(v: &mut Vec<T>, k: usize, x: T) {
    v.clear();
    v.resize(k, x);
}

/// 同 [`solve_levels`]，缓冲区用 sc 的；返回的层借着 sc（下一次调用之前有效）
pub fn solve_levels_with<'s>(
    sc: &'s mut LevelScratch,
    n: usize,
    o: &LevelInput,
    mut fixed_ok: impl FnMut(usize, i32) -> bool,
    on_greedy: Option<&mut dyn FnMut(usize) -> bool>,
) -> Option<&'s [i32]> {
    let len = o.len;
    let above = o.above;
    let a_off = above.off;
    let a_adj = above.adj;
    // below[j]：必须比 j 高的段（above 反过来），按 i 递增做计数排序放进去，每行按 i 递增、不重复
    let ma = a_off[n] as usize;
    let mut b_off = std::mem::take(&mut sc.below_off);
    let mut b_adj = std::mem::take(&mut sc.below_adj);
    refill(&mut b_off, n + 1, 0);
    refill(&mut b_adj, ma, 0);
    for &j in &a_adj[..ma] {
        b_off[j as usize + 1] += 1;
    }
    for j in 0..n {
        b_off[j + 1] += b_off[j];
    }
    for i in 0..n {
        for &j in above.row(i) {
            let j = j as usize;
            b_adj[b_off[j] as usize] = i as u32;
            b_off[j] += 1;
        }
    }
    // 放完 b_off[j] 停在第 j 行末尾（= 第 j + 1 行开头），挪回一位
    for j in (1..=n).rev() {
        b_off[j] = b_off[j - 1];
    }
    b_off[0] = 0;
    let mut level = std::mem::take(&mut sc.level);
    refill(&mut level, n, 0);
    let mut dead = std::mem::take(&mut sc.dead);
    dead.clear();
    dead.extend_from_slice(&o.bad[..n]);
    let mut order = std::mem::take(&mut sc.order);
    order.clear();
    let mut s = Solver {
        n,
        len,
        neq: o.neq,
        above,
        below_off: b_off,
        below_adj: b_adj,
        level,
        dead,
        order,
        max_level: o.max_level,
        top: o.top,
        sc,
    };
    s.topo_order();
    // 贪心：按拓扑序每段放到满足约束的最低层，放不下就断开
    for q in 0..s.order.len() {
        let i = s.order[q];
        s.place(i, &mut fixed_ok);
    }
    // 局部搜索之前问一次退火要不要拒（route.js 的 elevAsk）：到这里判死的段后面只会更多、不会再放回去。
    // 回调只读，不拒时照常算完（fit 的随机数每次调用按段数现开，跳过它不影响别的评估）
    if let Some(h) = on_greedy {
        let nd = s.dead.iter().filter(|&&d| d).count();
        if h(nd) {
            s.put_back();
            return None;
        }
    }
    let over = s.order.iter().any(|&i| s.level[i] > s.max_level);
    if over {
        let mut ids = std::mem::take(&mut s.sc.ids);
        ids.clear();
        ids.extend(s.order.iter().copied().filter(|&i| !s.dead[i]));
        s.fit(&ids, &mut fixed_ok);
        s.sc.ids = ids;
    }
    s.improve(&mut fixed_ok);
    let mut result = std::mem::take(&mut s.sc.result);
    result.clear();
    result.extend((0..n).map(|i| if s.dead[i] { 0 } else { s.level[i] }));
    let sc = s.put_back();
    sc.result = result;
    Some(&sc.result)
}

/// solveLevels 里各个内部函数共用的局部变量。几个常用的表从 sc 里拿出来放在这里（方法里照常写 self.level……），
/// 用完 [`Solver::put_back`] 还回去
struct Solver<'a, 's> {
    n: usize,
    len: &'a [u32],
    neq: Csr<'a>,
    above: Csr<'a>,
    below_off: Vec<u32>,
    below_adj: Vec<u32>,
    /// 每段现在的层（JS 的 levelBuf）
    level: Vec<i32>,
    /// 断开（JS 的 deadBuf，只按真假读）
    dead: Vec<bool>,
    /// 拓扑序（JS 的 order[0..no)）
    order: Vec<usize>,
    max_level: i32,
    top: i32,
    /// 别的缓冲区
    sc: &'s mut LevelScratch,
}

/// fit 的位表（段数不超过 32、maxLevel 在 0..=30 时，fitSearch 走 [`Solver::fit_search_small`]）：
/// 每段 above / below / neq 里没断开的邻居各一个字（第 j 位是段 j），free 里的段一个字，
/// lvl[L] 是现在在第 L 层（1..maxLevel）的段（没断开的），hi、lo 是层比 maxLevel 高、比 1 低的（没断开的，搜索中不动），
/// d[i] 是段 i 能挪的层（第 L 位是第 L 层）
struct Bits {
    a: [u32; 32],
    b: [u32; 32],
    n: [u32; 32],
    d: [u32; 32],
    fm: u32,
    lvl: [u32; 32],
    hi: u32,
    lo: u32,
}

/// fit 交给 fitSearch 的表（JS 的 fitSearch 一长串参数）
struct Fit {
    /// 能挪的段，按 ids 的先后
    free: Vec<usize>,
    /// 每段能挪的层：d_buf[d_off[i] .. + d_len[i])，层从低到高
    d_off: Vec<usize>,
    d_len: Vec<usize>,
    d_buf: Vec<i32>,
    is_free: Vec<bool>,
    /// 段 -> 它在 free 里的位置（只给 free 里的段写）
    pos: Vec<usize>,
    /// 每段当前的冲突数
    cl: Vec<i32>,
    /// 有冲突的段按它在 free 里的位置记的位表，wcnt 是每个字里的位数
    words: Vec<u32>,
    wcnt: Vec<i32>,
    /// 段 i 离开第 L 层后第几步之前不回去（i * (maxLevel + 1) + L；0 = 没禁）
    tabu: Vec<i32>,
    /// 冲突最少的那次分配
    best: Vec<i32>,
    /// 差分数组：段 i 在每层的冲突数
    per: Vec<i32>,
    /// 冲突一样少的几层
    pick: Vec<i32>,
    bits: Option<Bits>,
}

impl Fit {
    /// 表都还给 sc
    fn put_back(self, sc: &mut LevelScratch) {
        sc.free = self.free;
        sc.d_off = self.d_off;
        sc.d_len = self.d_len;
        sc.d_buf = self.d_buf;
        sc.is_free = self.is_free;
        sc.pos = self.pos;
        sc.cl = self.cl;
        sc.words = self.words;
        sc.wcnt = self.wcnt;
        sc.tabu = self.tabu;
        sc.best = self.best;
        sc.per = self.per;
        sc.pick = self.pick;
    }
}

/// mulberry32 的一步打乱：s 已经加过这一步的增量，unitOf(s) = mix(s) / 2³²
#[inline]
fn mix(s: u32) -> u32 {
    let mut t = (s ^ (s >> 15)).wrapping_mul(s | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    t ^ (t >> 14)
}

/// fitSearch 的随机数（mulberry32 的一步）：s 已经加过这一步的增量，返回 [0, 1)（JS 的 unitOf）
#[inline]
fn unit_of(s: u32) -> f64 {
    mix(s) as f64 / 4294967296.0
}

/// floor(unitOf(s) · m)：mix(s) / 2³² 和 m（小于 2²¹）的乘积在 f64 里是准的，所以就是 (mix(s) · m) >> 32
#[inline]
fn pick_of(s: u32, m: u32) -> u32 {
    ((mix(s) as u64 * m as u64) >> 32) as u32
}

/// Bron–Kerbosch（带主元）找最大团：r 是正在扩的团，p 是还能加的、x 是已经试过的（位表，第 j 位是段 j），
/// 比 best 大的团记进 best。budget 是还能递归几次，用完就停（best 还是一个团）
fn max_clique(adj: &[u32; 32], r: u32, mut p: u32, mut x: u32, best: &mut u32, budget: &mut u32) {
    if *budget == 0 {
        return;
    }
    *budget -= 1;
    if p == 0 && x == 0 {
        if r.count_ones() > best.count_ones() {
            *best = r;
        }
        return;
    }
    if r.count_ones() + p.count_ones() <= best.count_ones() {
        return;
    }
    let u = (p | x).trailing_zeros() as usize;
    let mut q = p & !adj[u];
    while q != 0 {
        let v = q.trailing_zeros() as usize;
        q &= q - 1;
        let bv = 1u32 << v;
        max_clique(adj, r | bv, p & adj[v], x & adj[v], best, budget);
        p &= !bv;
        x |= bv;
    }
}

/// x 里第 k 个（0 起，从低位数）置位的位置
#[inline]
fn kth_bit(mut x: u32, mut k: u32) -> u32 {
    while k > 0 {
        x &= x.wrapping_sub(1);
        k -= 1;
    }
    x.trailing_zeros()
}

/// 冲突数由正变 0 或由 0 变正时，把段在位表里的那一位翻过来（p 是它在 free 里的位置，d 是 ±1）
#[inline]
fn flip(words: &mut [u32], wcnt: &mut [i32], n_bad: &mut i32, p: usize, d: i32) {
    words[p >> 5] ^= 1 << (p & 31);
    wcnt[p >> 5] += d;
    *n_bad += d;
}

impl<'s> Solver<'_, 's> {
    /// 拿出来的表还给 sc
    fn put_back(self) -> &'s mut LevelScratch {
        let sc = self.sc;
        sc.below_off = self.below_off;
        sc.below_adj = self.below_adj;
        sc.level = self.level;
        sc.dead = self.dead;
        sc.order = self.order;
        sc
    }

    #[inline]
    fn below(&self, i: usize) -> &[u32] {
        &self.below_adj[self.below_off[i] as usize..self.below_off[i + 1] as usize]
    }

    /// 拓扑序：必须比别人低的先排；能排的里面长的先排（一样长的按编号）。成环时剩下的里面断开最短的
    fn topo_order(&mut self) {
        let n = self.n;
        let len = self.len;
        // 入度：没断开的段 i 的 above 里有几段没断开（必须先排它们）
        let indeg_of = |i: usize| -> i32 {
            if self.dead[i] {
                return 0;
            }
            self.above
                .row(i)
                .iter()
                .filter(|&&j| !self.dead[j as usize])
                .count() as i32
        };
        let mut indeg = std::mem::take(&mut self.sc.indeg);
        indeg.clear();
        indeg.extend((0..n).map(indeg_of));
        let mut done = std::mem::take(&mut self.sc.done);
        refill(&mut done, n, false);
        let mut left = self.dead.iter().filter(|&&d| !d).count();
        while left > 0 {
            let mut pick: Option<usize> = None;
            for i in 0..n {
                if !self.dead[i]
                    && !done[i]
                    && indeg[i] == 0
                    && pick.is_none_or(|p| len[i] > len[p])
                {
                    pick = Some(i);
                }
            }
            let Some(p) = pick else {
                // 成环：剩下的里面断开最短的
                let mut s: Option<usize> = None;
                for i in 0..n {
                    if !self.dead[i] && !done[i] && s.is_none_or(|s| len[i] < len[s]) {
                        s = Some(i);
                    }
                }
                let s = s.expect("还有没排的段");
                self.dead[s] = true;
                left -= 1;
                for t in self.below_off[s] as usize..self.below_off[s + 1] as usize {
                    let k = self.below_adj[t] as usize;
                    if !self.dead[k] && !done[k] {
                        indeg[k] -= 1;
                    }
                }
                continue;
            };
            done[p] = true;
            self.order.push(p);
            left -= 1;
            for t in self.below_off[p] as usize..self.below_off[p + 1] as usize {
                let k = self.below_adj[t] as usize;
                if !self.dead[k] && !done[k] {
                    indeg[k] -= 1;
                }
            }
        }
        self.sc.indeg = indeg;
        self.sc.done = done;
    }

    /// 段 i 从必须比它低的段的上面一层起，往上找第一个 ok 的层；到 top 还不行就断开（贪心和 fit 放回去共用）
    fn place(&mut self, i: usize, fixed_ok: &mut impl FnMut(usize, i32) -> bool) {
        let mut l = 1;
        for &j in self.above.row(i) {
            let j = j as usize;
            if !self.dead[j] && self.level[j] >= l {
                l = self.level[j] + 1;
            }
        }
        while l <= self.top && !self.ok(i, l, fixed_ok) {
            l += 1;
        }
        if l > self.top {
            self.dead[i] = true;
        } else {
            self.level[i] = l;
        }
    }

    /// 段 i 放在第 L 层和别的段有几处冲突（不算固定的东西）
    fn clash(&self, i: usize, l: i32) -> i32 {
        let mut c = 0;
        for &j in self.above.row(i) {
            let j = j as usize;
            if !self.dead[j] && l <= self.level[j] {
                c += 1;
            }
        }
        for &k in self.below(i) {
            let k = k as usize;
            if !self.dead[k] && l >= self.level[k] {
                c += 1;
            }
        }
        for &m in self.neq.row(i) {
            let m = m as usize;
            if !self.dead[m] && self.level[m] == l {
                c += 1;
            }
        }
        c
    }

    /// 段 i 放在第 L 层是否满足所有约束（别的段按当前的层；层是 0 的不算）。先查段之间的，都过了才问 fixed_ok
    fn ok(&self, i: usize, l: i32, fixed_ok: &mut impl FnMut(usize, i32) -> bool) -> bool {
        for &j in self.above.row(i) {
            let j = j as usize;
            if !self.dead[j] && self.level[j] != 0 && l <= self.level[j] {
                return false;
            }
        }
        for &k in self.below(i) {
            let k = k as usize;
            if !self.dead[k] && self.level[k] != 0 && l >= self.level[k] {
                return false;
            }
        }
        for &m in self.neq.row(i) {
            let m = m as usize;
            if !self.dead[m] && self.level[m] == l {
                return false;
            }
        }
        fixed_ok(i, l)
    }

    /// 贪心排出来超过 maxLevel 时：在 1..maxLevel 层里找没有冲突的分配（fitSearch）；找不到就取冲突最少的那次，
    /// 冲突的段先拿掉（短的先拿），连同必须比它高的段一路往上拿掉，再按拓扑序从低往高找空层放回去。ids 按 order 的先后
    fn fit(&mut self, ids: &[usize], fixed_ok: &mut impl FnMut(usize, i32) -> bool) {
        let n = self.n;
        let ml = self.max_level;
        let nids = ids.len();
        let sc = &mut *self.sc;
        // 每段能挪的层：1..maxLevel 里 fixedOk 的，按 ids 的顺序依次排
        let mut d_off = std::mem::take(&mut sc.d_off);
        let mut d_len = std::mem::take(&mut sc.d_len);
        let mut d_buf = std::mem::take(&mut sc.d_buf);
        refill(&mut d_off, n, 0);
        refill(&mut d_len, n, 0);
        d_buf.clear();
        for &i in ids {
            d_off[i] = d_buf.len();
            for l in 1..=ml {
                if fixed_ok(i, l) {
                    d_buf.push(l);
                }
            }
            d_len[i] = d_buf.len() - d_off[i];
        }
        // 1..maxLevel 层都被固定的东西挡住的段只能升上去，不动它
        let mut free = std::mem::take(&mut self.sc.free);
        free.clear();
        free.extend(ids.iter().copied().filter(|&i| d_len[i] != 0));
        let nf = free.len();
        for &i in &free {
            if self.level[i] <= ml {
                continue;
            }
            let mut b = 0;
            for &l in &d_buf[d_off[i]..d_off[i] + d_len[i]] {
                if b == 0 || self.clash(i, l) < self.clash(i, b) {
                    b = l;
                }
            }
            self.level[i] = b;
        }
        let sc = &mut *self.sc;
        let mut is_free = std::mem::take(&mut sc.is_free);
        let mut pos = std::mem::take(&mut sc.pos);
        refill(&mut is_free, n, false);
        refill(&mut pos, n, 0);
        for (p, &i) in free.iter().enumerate() {
            is_free[i] = true;
            pos[i] = p;
        }
        let mut cl = std::mem::take(&mut sc.cl);
        refill(&mut cl, n, 0);
        let nw = (nf + 31) >> 5;
        let mut words = std::mem::take(&mut sc.words);
        let mut wcnt = std::mem::take(&mut sc.wcnt);
        refill(&mut words, nw, 0);
        refill(&mut wcnt, nw, 0);
        let mut tot: i64 = 0;
        let mut n_bad: i32 = 0; // 有冲突（cl > 0）的段数
        for (p, &i) in free.iter().enumerate() {
            let c = self.clash(i, self.level[i]);
            cl[i] = c;
            tot += c as i64;
            if c > 0 {
                n_bad += 1;
                words[p >> 5] |= 1 << (p & 31);
                wcnt[p >> 5] += 1;
            }
        }
        let stride = (ml + 1) as usize;
        let bits = if n <= 32 && (0..=30).contains(&ml) {
            let mut bm = Bits {
                a: [0; 32],
                b: [0; 32],
                n: [0; 32],
                d: [0; 32],
                fm: 0,
                lvl: [0; 32],
                hi: 0,
                lo: 0,
            };
            for i in 0..n {
                if self.dead[i] {
                    continue;
                }
                for &j in self.above.row(i) {
                    if !self.dead[j as usize] {
                        bm.a[i] |= 1 << j;
                    }
                }
                for &j in self.below(i) {
                    if !self.dead[j as usize] {
                        bm.b[i] |= 1 << j;
                    }
                }
                for &j in self.neq.row(i) {
                    if !self.dead[j as usize] {
                        bm.n[i] |= 1 << j;
                    }
                }
                let l = self.level[i];
                if l < 1 {
                    bm.lo |= 1 << i;
                } else if l > ml {
                    bm.hi |= 1 << i;
                } else {
                    bm.lvl[l as usize] |= 1 << i;
                }
            }
            for &i in &free {
                bm.fm |= 1 << i;
                for &l in &d_buf[d_off[i]..d_off[i] + d_len[i]] {
                    bm.d[i] |= 1 << l;
                }
            }
            Some(bm)
        } else {
            None
        };
        // 逐段走的写法才用的表（有位表时不用）
        let sc = &mut *self.sc;
        let mut tabu = std::mem::take(&mut sc.tabu);
        let mut best = std::mem::take(&mut sc.best);
        let mut per = std::mem::take(&mut sc.per);
        let mut pick = std::mem::take(&mut sc.pick);
        if bits.is_none() {
            refill(&mut tabu, n * stride, 0);
            best.clear();
            best.extend_from_slice(&self.level);
            refill(&mut per, stride + 1, 0);
            refill(&mut pick, ml.max(0) as usize, 0);
        }
        let mut f = Fit {
            free,
            d_off,
            d_len,
            d_buf,
            is_free,
            pos,
            cl,
            words,
            wcnt,
            tabu,
            best,
            per,
            pick,
            bits,
        };
        // 随机数按段数起种：(n * 2654435761) >>> 0
        let seed = jsmath::to_uint32(n as f64 * 2654435761.0);
        let max_it = 100 + 30 * nids as i64;
        let best_c = self.fit_search(&mut f, max_it, seed, tot, n_bad);
        if best_c == 0 {
            f.put_back(self.sc);
            return;
        }
        // out 是标记，stack 按拿掉的先后排：free 按长短排好（插入排序：短的先、一样长按编号）先放在 stack 里，
        // 从前往后扫、拿掉的依次写到前面（写的位置不超过读的位置）
        let len = self.len;
        let mut out = std::mem::take(&mut self.sc.out);
        let mut stack = std::mem::take(&mut self.sc.stack);
        refill(&mut out, n, false);
        refill(&mut stack, n, 0);
        for p in 0..nf {
            let i = f.free[p];
            let mut q = p;
            while q > 0 {
                let h = stack[q - 1];
                if len[h] < len[i] || (len[h] == len[i] && h < i) {
                    break;
                }
                stack[q] = h;
                q -= 1;
            }
            stack[q] = i;
        }
        let mut sp = 0;
        for p in 0..nf {
            let i = stack[p];
            if self.clash(i, self.level[i]) > 0 {
                out[i] = true;
                self.level[i] = 0;
                stack[sp] = i;
                sp += 1;
            }
        }
        while sp > 0 {
            sp -= 1;
            let i = stack[sp];
            for t in self.below_off[i] as usize..self.below_off[i + 1] as usize {
                let k = self.below_adj[t] as usize;
                if !self.dead[k] && self.level[k] != 0 && !out[k] {
                    out[k] = true;
                    self.level[k] = 0;
                    stack[sp] = k; // 每段最多进一次（进之前先标 out），stack 长 n 够用
                    sp += 1;
                }
            }
        }
        // 按拓扑序放回去：上面没有压着的段，总能往上找到层
        for q in 0..self.order.len() {
            let i = self.order[q];
            if out[i] {
                self.place(i, fixed_ok);
            }
        }
        self.sc.out = out;
        self.sc.stack = stack;
        f.put_back(self.sc);
    }

    /// fitSearch：最小冲突局部搜索，最多 max_it 步。每步在有冲突的段里按 free 的顺序随机挑一段，挪到 1..maxLevel 里冲突最少的层
    /// （离开的那层 3 步之内不回去，一样少的随机挑）。cl 和 tot 增量维护：挪一段只改它自己和它的邻居。
    /// 冲突最少的那次分配抄在 best 里，最后抄回 level；返回它的冲突数。有位表时走 [`Solver::fit_search_small`]（一步一步一样）
    fn fit_search(
        &mut self,
        f: &mut Fit,
        max_it: i64,
        mut seed: u32,
        mut tot: i64,
        mut n_bad: i32,
    ) -> i64 {
        if f.bits.is_some() {
            return self.fit_search_small(f, max_it, seed, tot);
        }
        let n = self.n;
        let ml = self.max_level;
        let stride = (ml + 1) as usize;
        let (a_rows, neq) = (self.above, self.neq);
        f.per[0] = 0;
        let mut best_c = tot;
        let mut it: i64 = 0;
        while best_c > 0 && it < max_it {
            if n_bad == 0 {
                break;
            }
            // 有冲突的段里按 free 的顺序挑第 k 个（0 起）：先数到它在哪个字，再在字里去掉低的 k 位
            seed = seed.wrapping_add(0x6d2b79f5);
            let mut k = (unit_of(seed) * n_bad as f64).floor() as i32;
            let mut w = 0;
            while k >= f.wcnt[w] {
                k -= f.wcnt[w];
                w += 1;
            }
            let mut x = f.words[w];
            while k > 0 {
                x &= x.wrapping_sub(1);
                k -= 1;
            }
            let i = f.free[(w << 5) + (x & x.wrapping_neg()).trailing_zeros() as usize];
            let cur = self.level[i];
            // 段 i 在 1..maxLevel 每一层的冲突数（差分数组，per[0] 一直是 0），和对每层各调一次 clash 一样
            for l in 1..=stride {
                f.per[l] = 0;
            }
            for &j in a_rows.row(i) {
                let j = j as usize;
                if self.dead[j] {
                    continue;
                }
                let u = self.level[j].min(ml);
                if u >= 1 {
                    f.per[1] += 1;
                    f.per[u as usize + 1] -= 1;
                }
            } // L <= level[j]
            for t in self.below_off[i] as usize..self.below_off[i + 1] as usize {
                let k2 = self.below_adj[t] as usize;
                if self.dead[k2] {
                    continue;
                }
                let lo = self.level[k2].max(1);
                if lo <= ml {
                    f.per[lo as usize] += 1;
                    f.per[stride] -= 1;
                }
            } // L >= level[k]
            for &m in neq.row(i) {
                let m = m as usize;
                if self.dead[m] {
                    continue;
                }
                let l = self.level[m];
                if l >= 1 && l <= ml {
                    f.per[l as usize] += 1;
                    f.per[l as usize + 1] -= 1;
                }
            }
            for l in 1..=ml as usize {
                f.per[l] += f.per[l - 1];
            }
            let ti = i * stride;
            let mut np = 0usize;
            let mut pc = 0x7fffffff;
            for t in f.d_off[i]..f.d_off[i] + f.d_len[i] {
                let l = f.d_buf[t];
                if l == cur || f.tabu[ti + l as usize] as i64 > it {
                    continue;
                }
                let c = f.per[l as usize];
                if c < pc {
                    pc = c;
                    f.pick[0] = l;
                    np = 1;
                } else if c == pc {
                    f.pick[np] = l;
                    np += 1;
                }
            }
            if np == 0 {
                it += 1;
                continue;
            }
            f.tabu[ti + cur as usize] = (it + 3) as i32;
            seed = seed.wrapping_add(0x6d2b79f5);
            let to = f.pick[(unit_of(seed) * np as f64).floor() as usize];
            // 段 i 从 cur 层挪到 to 层（挑中的几层冲突数都是 pc）：自己的换掉，每个邻居只改和 i 那一条关系；cl 由正变 0 或由 0 变正时翻位
            {
                let o = f.cl[i];
                if (o > 0) != (pc > 0) {
                    flip(
                        &mut f.words,
                        &mut f.wcnt,
                        &mut n_bad,
                        f.pos[i],
                        if pc > 0 { 1 } else { -1 },
                    );
                }
                tot += (pc - o) as i64;
                f.cl[i] = pc;
            }
            // j 必须比 i 低：j 的冲突里数的是 level[j] >= level[i]
            for &j in a_rows.row(i) {
                let j = j as usize;
                if !f.is_free[j] {
                    continue;
                }
                let lj = self.level[j];
                let now = lj >= to;
                if (lj >= cur) == now {
                    continue;
                }
                let d = if now { 1 } else { -1 };
                let o = f.cl[j];
                f.cl[j] = o + d;
                tot += d as i64;
                if (o > 0) != (o + d > 0) {
                    flip(&mut f.words, &mut f.wcnt, &mut n_bad, f.pos[j], d);
                }
            }
            // k 必须比 i 高：k 的冲突里数的是 level[k] <= level[i]
            for t in self.below_off[i] as usize..self.below_off[i + 1] as usize {
                let k2 = self.below_adj[t] as usize;
                if !f.is_free[k2] {
                    continue;
                }
                let lk = self.level[k2];
                let now = lk <= to;
                if (lk <= cur) == now {
                    continue;
                }
                let d = if now { 1 } else { -1 };
                let o = f.cl[k2];
                f.cl[k2] = o + d;
                tot += d as i64;
                if (o > 0) != (o + d > 0) {
                    flip(&mut f.words, &mut f.wcnt, &mut n_bad, f.pos[k2], d);
                }
            }
            for &m in neq.row(i) {
                let m = m as usize;
                if !f.is_free[m] {
                    continue;
                }
                let lm = self.level[m];
                let now = lm == to;
                if (lm == cur) == now {
                    continue;
                }
                let d = if now { 1 } else { -1 };
                let o = f.cl[m];
                f.cl[m] = o + d;
                tot += d as i64;
                if (o > 0) != (o + d > 0) {
                    flip(&mut f.words, &mut f.wcnt, &mut n_bad, f.pos[m], d);
                }
            }
            self.level[i] = to;
            if tot < best_c {
                f.best.copy_from_slice(&self.level);
                best_c = tot;
            }
            it += 1;
        }
        self.level[..n].copy_from_slice(&f.best[..n]);
        best_c
    }

    /// fitSearch 的快路（有位表时：段数不超过 32、maxLevel 在 0..=30）。每一步和上面逐段走的写法一样
    /// （挑哪一段、挪到哪层、用掉几个随机数、tot 和最好的那次），只是用位表一次算：
    /// - 段 i 在第 L 层的冲突数 = above 里层 ≥ L 的 + below 里层 ≤ L 的 + neq 里层 = L 的，各一次 popcount
    ///   （pre[L] 是 1..L 层的段；各层的段互不相交，所以 1..maxLevel 里层 ≥ L 的就是 pre[maxLevel] 去掉 pre[L − 1]）；
    /// - 能挑的层、冲突最少的那几层各是一个字，随机挑的是第几个置位（层从低到高，同 pick 的先后）；
    /// - 邻居的冲突数：会变的四组（neq 里在 to 层的 +1、在 cur 层的 −1；above 里层在 [cur, to) 的 −1（往上挪）或 [to, cur) 的 +1；
    ///   below 里层在 (cur, to] 的 +1 或 (to, cur] 的 −1；一个邻居在几组里每组各算一次）一起加到 cl 上，
    ///   有冲突的位表照「cl > 0」重写（和每次变号时翻一位一样）；
    /// - floor(unitOf(s) · m) 用整数算（[`pick_of`]）；
    /// - 禁忌只看最近两次：离开的那层 3 步之内不回去，就是第 it − 1、it − 2 步设的还管用（每步至多设一次，
    ///   按步数的奇偶放两格，同一段同一层以最近那次为准，和整张表一样）。
    ///
    /// free 里的段搜索中一直在 1..maxLevel 层，别的没断开的段不动，所以 hi、lo 不变。下标都在 0..32（段数、层数不超过 32），
    /// `& 31` 只为让编译器省掉越界检查。
    ///
    /// 提前停：tot 不可能低于 [`Solver::conflict_floor`] 给的下限，最好的那次只在 tot 更低时才换，所以一到下限后面的步都不改结果
    /// （JS 一直走到 0 或 max_it；这里到下限就停，返回的分配和冲突数一样）
    fn fit_search_small(&mut self, f: &Fit, max_it: i64, mut seed: u32, mut tot: i64) -> i64 {
        let n = self.n;
        let ml = (self.max_level as usize).min(30);
        let bm = f.bits.as_ref().expect("快路要位表");
        let floor = self.conflict_floor(bm, ml);
        let (fm, hi, lo) = (bm.fm, bm.hi, bm.lo);
        let mut lvl = bm.lvl;
        let mut level = [0u32; 32];
        for (d, &s) in level.iter_mut().zip(&self.level[..n]) {
            *d = s as u32;
        }
        let mut best = level;
        let mut cl = [0i32; 32];
        cl[..n].copy_from_slice(&f.cl[..n]);
        // free 里的位置 ↔ 段（有冲突的位表按 free 的位置记）
        let mut seg_at = [0u8; 32];
        let mut pos = [0u8; 32];
        for (p, &i) in f.free.iter().enumerate() {
            seg_at[p] = i as u8;
            pos[i] = p as u8;
        }
        let mut word = f.words.first().copied().unwrap_or(0);
        // 最近两次设的禁忌（按设的那一步的奇偶放）：段、层、第几步
        let mut tb_seg = [usize::MAX; 2];
        let mut tb_lvl = [0u32; 2];
        let mut tb_it = [-8i64; 2];
        // pre[L] = 1..L 层的段；per[L] = 段 i 放第 L 层的冲突数
        let mut pre = [0u32; 32];
        let mut per = [0u32; 32];
        let mut best_c = tot;
        let mut it: i64 = 0;
        // 调试版照 JS 走完（到 0 或 max_it），每步核一次 tot 不低于下限
        let stop = if cfg!(debug_assertions) { 0 } else { floor };
        while best_c > stop && it < max_it {
            debug_assert!(tot >= floor, "fitSearch 的下限不对：tot {tot} < {floor}");
            let n_bad = word.count_ones();
            if n_bad == 0 {
                break;
            }
            seed = seed.wrapping_add(0x6d2b79f5);
            let i = seg_at[(kth_bit(word, pick_of(seed, n_bad)) & 31) as usize] as usize & 31;
            let cur = level[i] as usize & 31;
            for l in 1..=ml {
                pre[l] = pre[l - 1] | lvl[l];
            }
            let mid = pre[ml];
            let (ai, bi, ni) = (bm.a[i], bm.b[i], bm.n[i]);
            let mut allow = bm.d[i] & !(1u32 << cur);
            for s in 0..2 {
                let on = (tb_seg[s] == i) & (tb_it[s] + 3 > it);
                allow &= !((on as u32) << tb_lvl[s]);
            }
            let mut pc = u32::MAX;
            for l in 1..=ml {
                let ge = hi | (mid & !pre[l - 1]);
                let le = lo | pre[l];
                // 三个数的 popcount 一次数（拼成 96 位）
                let c =
                    ((ai & ge) as u128 | ((bi & le) as u128) << 32 | ((ni & lvl[l]) as u128) << 64)
                        .count_ones();
                per[l] = c;
                pc = if (allow >> l & 1 != 0) & (c < pc) {
                    c
                } else {
                    pc
                };
            }
            let mut mm = 0u32;
            for (l, &c) in per[..=ml].iter().enumerate().skip(1) {
                let ok = ((allow >> l) & 1) != 0;
                mm |= ((ok & (c == pc)) as u32) << l;
            }
            if mm == 0 {
                it += 1;
                continue;
            }
            let s = (it & 1) as usize;
            tb_seg[s] = i;
            tb_lvl[s] = cur as u32;
            tb_it[s] = it;
            seed = seed.wrapping_add(0x6d2b79f5);
            let to = (kth_bit(mm, pick_of(seed, mm.count_ones())) & 31) as usize;
            let pc = pc as i32;
            // 自己
            tot += (pc - cl[i]) as i64;
            cl[i] = pc;
            let pb = 1u32 << pos[i];
            word = if pc > 0 { word | pb } else { word & !pb };
            // 邻居
            let (l0, l1) = (cur.min(to), cur.max(to));
            let r_a = pre[l1 - 1] & !pre[l0 - 1];
            let r_b = pre[l1] & !pre[l0];
            let nm = ni & fm;
            let d_a: i32 = if to > cur { -1 } else { 1 };
            let g0 = nm & lvl[to];
            let g1 = nm & lvl[cur];
            let g2 = ai & fm & r_a;
            let g3 = bi & fm & r_b;
            tot += (g0.count_ones() as i32 - g1.count_ones() as i32
                + d_a * (g2.count_ones() as i32 - g3.count_ones() as i32))
                as i64;
            let mut u = g0 | g1 | g2 | g3;
            while u != 0 {
                let j = (u.trailing_zeros() & 31) as usize;
                u &= u.wrapping_sub(1);
                let d = (g0 >> j & 1) as i32 - (g1 >> j & 1) as i32
                    + d_a * ((g2 >> j & 1) as i32 - (g3 >> j & 1) as i32);
                let v = cl[j] + d;
                cl[j] = v;
                let pb = 1u32 << pos[j];
                word = if v > 0 { word | pb } else { word & !pb };
            }
            lvl[cur] &= !(1u32 << i);
            lvl[to] |= 1u32 << i;
            level[i] = to as u32;
            if tot < best_c {
                best = level;
                best_c = tot;
            }
            it += 1;
        }
        debug_assert!(tot >= floor, "fitSearch 的下限不对：tot {tot} < {floor}");
        for (d, &s) in self.level[..n].iter_mut().zip(&best) {
            *d = s as i32;
        }
        best_c
    }

    /// fitSearch 的冲突总数（tot = free 里每段的 clash 之和）在任何一种分配下（free 的段各在自己能挪的层，别的段不动）的下限。
    /// clash 是 above、below、neq 三样分开数的，下面三项数的是互不重的部分，可以加起来：
    /// - 固定的：free 的段压在层比 maxLevel 高、不动的段上面（above 里），或者层比 1 低的段在它 below 里，怎么挪都冲突，各计 1；
    /// - neq 团（free 的段两两之间 neq 的那部分）：两两不能同层（两边的 neq 里都有对方）的 k 段只有 m 层可用（各段能挪的层并起来）时，
    ///   至少 k − m 对同层，每对两段各计 1。找到一个团就把团里两两的边拿掉再找下一个，各团的同层对不重，加起来；
    /// - above 链（free 的段两两之间 above、below 的那部分）：一段比一段高的 L 段（每段都在前一段的 above 里）挤在 maxLevel（m）层里：
    ///   连着满足的几步层数一路往下，最多 m − 1 步，所以至少 ⌈(L − m) / m⌉ 步不满足，每步两段各计 1（above、below 各一次）。
    ///
    /// 团用带预算的 Bron–Kerbosch 找（找到的任何一个团都是对的下限，预算用完就用已经找到的）；链按拓扑序（order：要低的先排）求最长。
    /// 调试版的 fitSearch 每步核 tot 不低于它
    fn conflict_floor(&self, bm: &Bits, ml: usize) -> i64 {
        let n = self.n;
        let fm = bm.fm;
        let mut fixed = 0i64;
        let mut t = fm;
        while t != 0 {
            let i = t.trailing_zeros() as usize;
            t &= t - 1;
            fixed += ((bm.a[i] & bm.hi).count_ones() + (bm.b[i] & bm.lo).count_ones()) as i64;
        }
        // neq 团：只用 free 里两边都记着对方的
        let mut adj = [0u32; 32];
        for (i, a) in adj.iter_mut().enumerate().take(n) {
            if fm >> i & 1 != 0 {
                *a = bm.n[i] & fm & !(1u32 << i);
            }
        }
        for i in 0..n {
            let mut m = adj[i];
            while m != 0 {
                let j = m.trailing_zeros() as usize;
                m &= m - 1;
                if adj[j] >> i & 1 == 0 {
                    adj[i] &= !(1u32 << j);
                }
            }
        }
        // 一个团一个团找：找到的团里两两的边拿掉再找下一个，各团的同层对互不重复，可以加起来
        let mut clique = 0i64;
        let mut budget = 4000u32;
        loop {
            let mut q = 0u32;
            max_clique(&adj, 0, fm, 0, &mut q, &mut budget);
            let mut dom = 0u32;
            let mut t = q;
            while t != 0 {
                let i = t.trailing_zeros() as usize;
                t &= t - 1;
                dom |= bm.d[i];
            }
            let extra = q.count_ones() as i64 - dom.count_ones() as i64;
            if extra <= 0 {
                break;
            }
            clique += 2 * extra;
            let mut t = q;
            while t != 0 {
                let i = t.trailing_zeros() as usize;
                t &= t - 1;
                adj[i] &= !q;
            }
        }
        // above 链
        let mut len = [0i64; 32];
        let mut longest = 0i64;
        for &i in &self.order {
            if fm >> i & 1 == 0 {
                continue;
            }
            let mut b = 0;
            let mut a = bm.a[i] & fm;
            while a != 0 {
                let j = a.trailing_zeros() as usize;
                a &= a - 1;
                b = b.max(len[j]);
            }
            len[i] = b + 1;
            longest = longest.max(len[i]);
        }
        let m = ml as i64;
        let chain = if m > 0 && longest > m {
            2 * ((longest - m + m - 1) / m)
        } else {
            0
        };
        fixed + clique + chain
    }

    /// 改进：落低、长短换层，直到没有变化（最多 8 轮）。每次改动都让「格子数 × 层」的某种凸代价下降，不会循环。
    /// live：没断开的段，长的先、一样长按编号（插入排序）
    fn improve(&mut self, fixed_ok: &mut impl FnMut(usize, i32) -> bool) {
        let len = self.len;
        let mut live = std::mem::take(&mut self.sc.live);
        live.clear();
        for q in 0..self.order.len() {
            let i = self.order[q];
            if self.dead[i] {
                continue;
            }
            let mut p = live.len();
            live.push(i);
            while p > 0 {
                let h = live[p - 1];
                if len[h] > len[i] || (len[h] == len[i] && h < i) {
                    break;
                }
                live[p] = h;
                p -= 1;
            }
            live[p] = i;
        }
        for _round in 0..8 {
            let mut changed = false;
            for &i in &live {
                let cur = self.level[i];
                self.level[i] = 0;
                let mut l = 1;
                while l < cur && !self.ok(i, l, fixed_ok) {
                    l += 1;
                }
                self.level[i] = l;
                if l < cur {
                    changed = true;
                }
            }
            for &i in &live {
                let a = self.level[i];
                // 碰到第一个能换的就停（neq 的行按加的先后走）
                for &m in self.neq.row(i) {
                    let m = m as usize;
                    if self.dead[m] {
                        continue;
                    }
                    let b = self.level[m];
                    if b >= a || len[m] >= len[i] {
                        continue;
                    }
                    self.level[i] = 0;
                    self.level[m] = 0;
                    let mut swap = false;
                    if self.ok(m, a, fixed_ok) {
                        self.level[m] = a;
                        if self.ok(i, b, fixed_ok) {
                            swap = true;
                        }
                    }
                    self.level[i] = if swap { b } else { a };
                    self.level[m] = if swap { a } else { b };
                    if swap {
                        changed = true;
                        break;
                    }
                }
            }
            if !changed {
                break;
            }
        }
        self.sc.live = live;
    }
}
