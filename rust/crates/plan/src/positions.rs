//! 横向位置（src/plan/layout/positions.js）：把块排进各行，定每台工厂的中心列、能竖直穿行的空列和出入口所在的列。
//! placeBlocks 写进 c 的闭包：纯读的 atPort、entryCol、exitCol、extraTop、extraBottom、itemBids 是这里给 RouteCtx 加的方法；
//! addLoad、bestColumn 共用每行被工厂占的列、每列已有的竖直段，在 Columns 里（ctx.cols）。
//! JS 模块顶上按线程复用的类型数组（busyBits、busyAcc、busyRow、LOAD、TMP）是 Columns 的几块缓冲：reset 时清空重用，不带状态过次。
//! Rust 另外为了快（结果一样）：placeBlocks 查块号、组号、pads 用每次现建的小散列表（不用 IndexMap 的 SipHash），
//! places、pos、blocksOf 覆盖着写上一次的（Columns 里留着，route.rs 跑完一遍用 [`Columns::recycle`] 收回来，见 Placer）；
//! bestColumn 后面的列不可能更便宜时就停。
use crate::ctx::{RouteCtx, RouteError, Stage};
use crate::shared::{STATION_COLS, STATION_SIZE, TRUNK};
use model::golden::fast::IndexMap;
use model::ids::{GroupIdx, ItemKey};
use model::layout::{HolePlan, Pos};

/// isInt：v 是 [lo, hi) 里的整数（-0 也算 0）
fn is_int(v: f64, lo: f64, hi: f64) -> bool {
    jsmath::to_int32(v) as f64 == v && v >= lo && v < hi
}

/// JS 数组按下标读（arr[i]）：i 不是数组里的下标时是 undefined，参与运算得 NaN
fn at(v: &[f64], i: f64) -> f64 {
    if i.fract() == 0.0 && i >= 0.0 && i < v.len() as f64 {
        v[i as usize]
    } else {
        f64::NAN
    }
}

/// [...new Set(streets)].sort((a, b) => a - b)：按 SameValueZero 去重（NaN 算一个，+0、-0 算一个、留先出现的），再照 V8 排
fn sorted_streets(streets: &[f64]) -> Vec<f64> {
    let mut out: Vec<f64> = Vec::with_capacity(streets.len());
    for &s in streets {
        if !out.iter().any(|&u| (u.is_nan() && s.is_nan()) || u == s) {
            out.push(s);
        }
    }
    js_sort_by_diff(&mut out);
    out
}

/// arr.sort((a, b) => a - b)。去过重的数两两不等，有 NaN 以外的比较都自洽，什么稳定排序都一样；
/// 有 NaN 时（a - b 是 NaN，V8 当 0）比较不自洽，结果看算法：照 V8 对不到 64 个元素的做法（TimSort 只有一段：先数开头的升序或严格降序段、
/// 降序的倒过来，其余二分插入）。64 个以上又有 NaN 的没照抄（辅路不会有这么多）
fn js_sort_by_diff(a: &mut [f64]) {
    let n = a.len();
    if n < 2 {
        return;
    }
    if n >= 64 {
        assert!(
            !a.iter().any(|x| x.is_nan()),
            "辅路有 NaN 又多于 63 个：V8 的 TimSort 合并段没照抄"
        );
        a.sort_by(|x, y| x.partial_cmp(y).expect("没有 NaN"));
        return;
    }
    // V8 的 SortCompare：比较函数的结果是 NaN 时当 0
    let cmp = |x: f64, y: f64| {
        let v = x - y;
        if v.is_nan() {
            0.0
        } else {
            v
        }
    };
    // CountAndMakeRun(0, n)
    let desc = cmp(a[1], a[0]) < 0.0;
    let mut run = 2;
    let mut prev = a[1];
    while run < n {
        let o = cmp(a[run], prev);
        if (desc && o >= 0.0) || (!desc && o < 0.0) {
            break;
        }
        prev = a[run];
        run += 1;
    }
    if desc {
        a[..run].reverse();
    }
    // BinaryInsertionSort(0, run, n)
    for start in run..n {
        let pivot = a[start];
        let (mut left, mut right) = (0, start);
        while left < right {
            let mid = left + ((right - left) >> 1);
            if cmp(pivot, a[mid]) < 0.0 {
                right = mid;
            } else {
                left = mid + 1;
            }
        }
        a.copy_within(left..start, left + 1);
        a[left] = pivot;
    }
}

/// 块号、组号这类短字符串的散列（FNV-1a，同 belts.rs）：比 IndexMap 用的 SipHash 快得多
fn str_hash(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in s.as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// 两个短字符串一样（块号、组号只有几个字节，逐字节比比调 memcmp 快）
fn same_str(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x == y)
}

/// 按键查 IndexMap 下标的小散列表（每次按表的键现建，开放寻址、至多半满）：格里是下标 + 1，0 是空格。
/// 查到的格回表里比键，所以和 get_index_of 一样
#[derive(Clone, Debug, Default)]
struct KeyIndex {
    slots: Vec<u32>,
}

impl KeyIndex {
    fn build<V>(&mut self, map: &IndexMap<String, V>) {
        let size = (2 * map.len()).next_power_of_two().max(16);
        let mask = size - 1;
        self.slots.clear();
        self.slots.resize(size, 0);
        for (i, k) in map.keys().enumerate() {
            let mut j = str_hash(k) as usize & mask;
            while self.slots[j] != 0 {
                j = (j + 1) & mask;
            }
            self.slots[j] = i as u32 + 1;
        }
    }

    /// map.get_index_of(key)（map 是建表时那一张）
    fn find<V>(&self, map: &IndexMap<String, V>, key: &str) -> Option<usize> {
        let mask = self.slots.len() - 1;
        let mut j = str_hash(key) as usize & mask;
        loop {
            let s = self.slots[j];
            if s == 0 {
                return None;
            }
            let i = (s - 1) as usize;
            if same_str(map.get_index(i).expect("建表时的下标").0, key) {
                return Some(i);
            }
            j = (j + 1) & mask;
        }
    }
}

/// map.get_index_of(key)：不到两项时直接查（IndexMap 这时不算散列），不然查 ix（按 map 现建的）
fn find_in<V>(ix: &KeyIndex, map: &IndexMap<String, V>, key: &str) -> Option<usize> {
    if map.len() < 2 {
        map.get_index_of(key)
    } else {
        ix.find(map, key)
    }
}

/// 字符串换成 v 的内容（原有的缓冲够长就不分配）
fn set_str(s: &mut String, v: &str) {
    s.clear();
    s.push_str(v);
}

/// placeBlocks 的查找表和上一次的结果（Columns 里一份，跨调用反复用；结果和它以前装过什么无关）：
/// 查组号（graph.byId）、块号（blocks）、pads 的小散列表每次现建；places、pos、blocksOf 是上一遍 route() 用完还回来的
/// （[`Columns::recycle`]），这一次覆盖着写：块号、组号的字符串和 centers 接着用，和上一次开头一样的那一截 pos、blocksOf 连键都不用重插
#[derive(Clone, Debug, Default)]
struct Placer {
    gids: KeyIndex,
    blks: KeyIndex,
    pads: KeyIndex,
    /// byId 的下标 → 这组在 blocksOf 的第几项（NONE：这一次还没有块）
    bo_of: Vec<u32>,
    places: Vec<Pos>,
    /// 块数比上一次少时多出来的 Pos（下一次块多了再用）
    spare: Vec<Pos>,
    pos: IndexMap<String, usize>,
    blocks_of: IndexMap<String, Vec<usize>>,
    /// 退下来的键、blocksOf 的值
    strs: Vec<String>,
    vecs: Vec<Vec<usize>>,
}

impl Placer {
    /// 池里拿一个字符串，写成 v
    fn str_of(&mut self, v: &str) -> String {
        let mut s = self.strs.pop().unwrap_or_default();
        set_str(&mut s, v);
        s
    }

    /// 这一次没写完（出错）：三张表原样收回去
    fn keep(
        &mut self,
        places: Vec<Pos>,
        pos: IndexMap<String, usize>,
        bo: IndexMap<String, Vec<usize>>,
    ) {
        self.places = places;
        self.pos = pos;
        self.blocks_of = bo;
    }
}

/// route() 的一步（positions.js 的 placeBlocks）：读 c 的 rows、pads、blocks、streets、holePlan，写 R1 的字段和 cols
pub fn place_blocks(c: &mut RouteCtx) -> Result<(), RouteError> {
    let mut cols = std::mem::take(&mut c.cols);
    let mut pl = std::mem::take(&mut cols.placer);
    let res = place(c, &mut pl);
    if res.is_ok() {
        cols.reset(c);
        c.stage = Stage::Placed;
    }
    cols.placer = pl;
    c.cols = cols;
    res
}

fn place(c: &mut RouteCtx, pl: &mut Placer) -> Result<(), RouteError> {
    let graph = c.graph;
    let opt = c.opt;
    let rows = c.rows;
    let side = c.side;
    let by_id = &graph.by_id;
    let blocks = c.blocks.map(|d| d.as_map());
    let pads = c.pads.as_map();
    let loose = c.loose.as_deref();
    // geoOf：第 r 行里这一组的几何。跨线图的一块里格子够宽的行排紧，量过离线几行、放不下的行（loose）照原来的间距
    let cross = graph.row_side.is_some();
    let geo_of = |g: GroupIdx, r: usize| {
        if !cross || loose.is_some_and(|l| l[r]) {
            g
        } else {
            graph.row_geo(g, graph.row_from_line(r, rows.len()))
        }
    };
    pl.gids.build(by_id);
    if let Some(b) = blocks.filter(|b| b.len() >= 2) {
        pl.blks.build(b);
    }
    if pads.len() >= 2 {
        pl.pads.build(pads);
    }
    pl.bo_of.clear();
    pl.bo_of.resize(by_id.len(), NONE);
    // ---------- A. 横向位置 ----------
    // 上一次的 places、pos、blocksOf 覆盖着写：k 是第几块，np、nb 是 pos、blocksOf 写好了几项；
    // 上一次的 [np, pos_keep)、[nb, bo_keep) 还没动（键和这一次同一位置的一样就接着用）
    let mut places = std::mem::take(&mut pl.places);
    let mut pos = std::mem::take(&mut pl.pos);
    let mut blocks_of = std::mem::take(&mut pl.blocks_of);
    let (mut np, mut pos_keep) = (0, pos.len());
    let (mut nb, mut bo_keep) = (0, blocks_of.len());
    let mut k = 0;
    let mut row_width = 0.0;
    // 辅路：生产区里预留的整列空地（相对生产区第一列的偏移），每一行的块都让开它
    let mut street_x: Vec<f64> = Vec::new();
    // 生产区第一列
    let x0 = if side { STATION_COLS } else { opt.left_margin };
    // 没有辅路（退火里最常见）时不用去重排序
    if !c.streets.is_empty() {
        for o in sorted_streets(c.streets) {
            street_x.push(x0 + o);
        }
    }
    if let Some(n) = opt.mid_streets.filter(|&n| n > 0.0) {
        let mut width = 0.0;
        for (r, row) in rows.iter().enumerate() {
            let mut w = 0.0;
            for bid in row {
                let (gid, count) = match blocks.and_then(|b| b.get(bid)) {
                    Some(b) => (b.gid.as_str(), b.n),
                    None => (
                        bid.as_str(),
                        graph
                            .group(
                                *by_id
                                    .get(bid)
                                    .ok_or_else(|| RouteError::new(format!("没有组 {bid}")))?,
                            )
                            .count,
                    ),
                };
                let g = graph.group(geo_of(
                    *by_id
                        .get(gid)
                        .ok_or_else(|| RouteError::new(format!("没有组 {gid}")))?,
                    r,
                ));
                let pad = pads
                    .get(bid)
                    .copied()
                    .filter(|x| !x.is_nan())
                    .unwrap_or(0.0);
                w += pad + count * g.pitch + g.trailing;
            }
            width = jsmath::max(width, w);
        }
        for k in 1..=n as usize {
            street_x.push(x0 + jsmath::round(width * k as f64 / (n + 1.0)));
        }
        js_sort_by_diff(&mut street_x);
    }
    let mut put_all = || -> Result<(), RouteError> {
        for (r, row) in rows.iter().enumerate() {
            let mut x = x0;
            let mut prev: Option<GroupIdx> = None; // 同一行左边紧挨着的那块的组
            for bid in row {
                // put：把块放在 x 处（含左边空列），x 挪到下一块的起点。
                // blockOf：块的组和台数；blocks 为 null 或没有这一块时，块号就是组号、整组一块（b 是组号在 byId 的下标）
                let (gid, n, b) =
                    match blocks.and_then(|d| find_in(&pl.blks, d, bid).map(|i| &d[i])) {
                        Some(blk) => {
                            let b = find_in(&pl.gids, by_id, &blk.gid).ok_or_else(|| {
                                RouteError::new(format!("块 {bid} 的组 {} 不在 graph 里", blk.gid))
                            })?;
                            (blk.gid.as_str(), blk.n, b)
                        }
                        None => {
                            let b = find_in(&pl.gids, by_id, bid).ok_or_else(|| {
                                RouteError::new(format!("没有块 {bid}，graph 里也没有这个组"))
                            })?;
                            (bid.as_str(), graph.group(by_id[b]).count, b)
                        }
                    };
                let gi = geo_of(by_id[b], r);
                let g = graph.group(gi);
                // 按纬度区排时两块交界的两台在那区最窄的格上也不能撞：中心距不够两边建造盒伸出的格数就补空列，和退火给的左边空列取大的
                let lp = match prev.map(|p| graph.group(p)) {
                    Some(pg) => match (pg.lat_r, g.lat_l) {
                        (Some(lat_r), Some(lat_l)) => {
                            (lat_r + lat_l - (pg.pitch + pg.trailing - pg.center + g.center) - 1e-6)
                                .ceil()
                        }
                        _ => 0.0,
                    },
                    None => 0.0,
                };
                // pads[bid] || 0：没有、0、-0、NaN 都是 0
                let pad = match find_in(&pl.pads, pads, bid).map(|i| pads[i]) {
                    Some(v) if v != 0.0 && !v.is_nan() => v,
                    _ => 0.0,
                };
                x += if lp > pad { lp } else { pad };
                let w0 = n * g.pitch + g.trailing;
                for &sx in &street_x {
                    if sx >= x && sx <= x + w0 - 1.0 {
                        x = sx + 1.0; // 块压在辅路上：整块挪到辅路右边
                    }
                }
                let w = n * g.pitch + g.trailing;
                if k == places.len() {
                    places.push(pl.spare.pop().unwrap_or_else(|| Pos {
                        bid: String::new(),
                        gid: String::new(),
                        g: gi,
                        n,
                        row: 0,
                        x0: 0.0,
                        x1: 0.0,
                        centers: Vec::new(),
                        tmin: 0.0,
                        tmax: 0.0,
                    }));
                }
                // 第 k 块：上一次的 Pos 整个改写（字段一个不落：Pos 多了字段这里编不过）
                let Pos {
                    bid: p_bid,
                    gid: p_gid,
                    g: p_g,
                    n: p_n,
                    row: p_row,
                    x0: p_x0,
                    x1: p_x1,
                    centers,
                    tmin,
                    tmax,
                } = &mut places[k];
                set_str(p_bid, bid);
                set_str(p_gid, gid);
                *p_g = gi;
                *p_n = n;
                *p_row = r as u32;
                *p_x0 = x;
                *p_x1 = x + w - 1.0;
                // 一台工厂中心在其占位内的偏移（g.center）
                centers.clear();
                let mut i = 0.0;
                while i < n {
                    centers.push(x + i * g.pitch + g.center);
                    i += 1.0;
                }
                // 取放料的列：中心左右各 1 列（三个槽位）
                let reach = 1.0;
                *tmin = at(centers, 0.0) + g.tap - reach;
                *tmax = at(centers, n - 1.0) + g.tap + reach;
                // pos.set：块号重复时换掉值、位置不变（同 JS 的 Map）
                if np < pos_keep && same_str(pos.get_index(np).expect("np < pos_keep").0, bid) {
                    pos[np] = k; // 上一次这里也是这一块
                    np += 1;
                } else {
                    if np < pos_keep {
                        pl.strs.extend(pos.drain(np..pos_keep).map(|(s, _)| s));
                        pos_keep = np;
                    }
                    let s = pl.str_of(bid);
                    if pos.insert_full(s, k).1.is_none() {
                        np += 1;
                    }
                }
                // blocksOf：同一组的几块都留着
                let j = pl.bo_of[b];
                if j != NONE {
                    blocks_of[j as usize].push(k);
                } else {
                    if nb < bo_keep
                        && same_str(blocks_of.get_index(nb).expect("nb < bo_keep").0, gid)
                    {
                        let v = &mut blocks_of[nb];
                        v.clear();
                        v.push(k);
                    } else {
                        if nb < bo_keep {
                            for (s, v) in blocks_of.drain(nb..bo_keep) {
                                pl.strs.push(s);
                                pl.vecs.push(v);
                            }
                            bo_keep = nb;
                        }
                        let s = pl.str_of(gid);
                        let mut v = pl.vecs.pop().unwrap_or_default();
                        v.clear();
                        v.push(k);
                        blocks_of.insert(s, v);
                    }
                    pl.bo_of[b] = nb as u32;
                    nb += 1;
                }
                k += 1;
                x += w;
                prev = Some(gi);
            }
            row_width = jsmath::max(row_width, x - opt.left_margin);
        }
        Ok(())
    };
    let res = put_all();
    // 上一次多出来的块、键收起来
    pl.spare.extend(places.drain(k.min(places.len())..));
    if np < pos_keep {
        pl.strs.extend(pos.drain(np..pos_keep).map(|(s, _)| s));
    }
    if nb < bo_keep {
        for (s, v) in blocks_of.drain(nb..bo_keep) {
            pl.strs.push(s);
            pl.vecs.push(v);
        }
    }
    if let Err(e) = res {
        // 出错时 c 照 JS 不写（三张表收回去，下一次照样能用）
        pl.keep(places, pos, blocks_of);
        return Err(e);
    }
    // 卫星配电站的空位（第二遍）：照挖的先后把缝右边的工厂往右挪（同一块里缝右边那几台，块的右沿跟着挪；后面的块整块挪）
    let holes: &[HolePlan] = c.hole_plan.unwrap_or(&[]);
    if !holes.is_empty() {
        // F：每行逐台工厂（哪一块、块里第几台）
        let f: Vec<Vec<(usize, usize)>> = rows
            .iter()
            .map(|row| {
                row.iter()
                    .flat_map(|bid| {
                        let k = pos[bid.as_str()];
                        (0..places[k].centers.len()).map(move |i| (k, i))
                    })
                    .collect()
            })
            .collect();
        // JS：for (let j = h.k; h.shift > 0 && j < F[h.row].length; j++)，shift 不大于 0（或 NaN）时不看 F[h.row]
        for h in holes.iter().filter(|h| h.shift > 0.0) {
            let Some(fr) = f.get(h.row as usize) else {
                pl.keep(places, pos, blocks_of);
                return Err(RouteError::new(format!(
                    "配电站空位的行 {} 超出了行数",
                    h.row
                )));
            };
            let mut last: Option<usize> = None;
            for &(k, i) in fr.iter().skip(h.k as usize) {
                let p = &mut places[k];
                p.centers[i] += h.shift;
                if last == Some(k) {
                    continue;
                }
                last = Some(k);
                if i == 0 {
                    p.x0 += h.shift;
                    p.tmin += h.shift;
                }
                p.x1 += h.shift;
                p.tmax += h.shift;
            }
        }
        for row in rows.iter().filter(|row| !row.is_empty()) {
            let xs: Vec<f64> = row.iter().map(|bid| places[pos[bid.as_str()]].x1).collect();
            row_width = jsmath::max(row_width, jsmath::max_of(&xs) + 1.0 - opt.left_margin);
        }
    }
    // 每行本体在中心下方、上方各占几行（JS 读 pos.get(bid) 的组：块号重复时 pos 里是后放的那块，组一样，按放的先后读）
    let mut row_below = Vec::with_capacity(rows.len());
    let mut row_above = Vec::with_capacity(rows.len());
    let mut t = 0;
    for row in rows {
        let mut below = 1.0;
        let mut above = 1.0;
        for _ in row {
            let g = graph.group(places[t].g);
            below = jsmath::max(below, g.body_below);
            above = jsmath::max(above, g.body_above);
            t += 1;
        }
        row_below.push(below);
        row_above.push(above);
    }
    for g in &graph.groups {
        // blocksOf.get(g.id)：blocksOf 的键都在 byId 里，按 byId 的下标找
        let mut n = 0.0;
        if let Some(b) = find_in(&pl.gids, by_id, &g.id) {
            if pl.bo_of[b] != NONE {
                for &k in &blocks_of[pl.bo_of[b] as usize] {
                    n += places[k].n;
                }
            }
        }
        if n != g.count {
            pl.keep(places, pos, blocks_of);
            return Err(RouteError::new(format!(
                "{} 的块合计 {} 台，应为 {} 台",
                g.item,
                jsmath::number_to_string(n),
                jsmath::number_to_string(g.count)
            )));
        }
    }
    let x_l = 0.0;
    let x_r = opt.left_margin + row_width;
    // WB 是负数时（左边距给了负数之类）JS 在 new Uint8Array(WB) 报 RangeError：ToIndex 取整后小于 0 或超过 2^53 − 1
    let wb = x_r + 3.0;
    if !(wb.is_finite() && wb.fract() == 0.0 && wb >= 0.0) {
        let t = if wb.is_nan() { 0.0 } else { wb.trunc() };
        if !(0.0..=9007199254740991.0).contains(&t) {
            pl.keep(places, pos, blocks_of);
            return Err(RouteError::new(format!(
                "RangeError: Invalid typed array length: {}",
                jsmath::number_to_string(wb)
            )));
        }
    }
    // 逐个写回 c
    c.places = places;
    c.pos = pos;
    c.blocks_of = blocks_of;
    c.corridor = TRUNK; // 主干走廊（物流站右侧那一列）
    c.power_holes = holes;
    c.row_above = row_above;
    c.row_below = row_below;
    c.station_x = (STATION_SIZE - 1.0) / 2.0; // 物流站中心列
    c.street_x = street_x;
    c.x_l = x_l;
    c.x_r = x_r;
    Ok(())
}

/// placeBlocks 放在 c 上的纯读闭包
impl RouteCtx<'_> {
    /// entryCol：原料入口所在的列（d 是段的流向，原料从背后进来）：普通布局在左右边缘，接物流站时在主干走廊
    pub fn entry_col(&self, d: f64) -> f64 {
        if self.side {
            self.corridor
        } else if d > 0.0 {
            self.x_l
        } else {
            self.x_r
        }
    }
    /// exitCol：成品出口所在的列
    pub fn exit_col(&self, dout: f64) -> f64 {
        if self.side {
            self.corridor
        } else if dout > 0.0 {
            self.x_r
        } else {
            self.x_l
        }
    }
    /// atPort：段的端头是否已经在出入口那一列（这时出入口就是段的端头，不用高架）
    pub fn at_port(&self, x: f64, col: f64) -> bool {
        if col == self.x_l {
            x <= self.x_l
        } else if col == self.x_r {
            x >= self.x_r
        } else {
            x == col
        }
    }
    /// extraTop：块的分拣器从工厂落点到上方通道第一条轨道还要多伸几格
    pub fn extra_top(&self, p: &Pos) -> f64 {
        self.row_above
            .get(p.row as usize)
            .copied()
            .unwrap_or(f64::NAN)
            - self.graph.group(p.g).edge_above
    }
    /// extraBottom：同上，下方通道
    pub fn extra_bottom(&self, p: &Pos) -> f64 {
        self.row_below
            .get(p.row as usize)
            .copied()
            .unwrap_or(f64::NAN)
            - self.graph.group(p.g).edge_below
    }
    /// itemBids：一种物品的生产者和消费者所在的块（生产者在前，再按消费者的先后；每次一份新的）。
    /// JS 按物品记住第一次算的（只为快），这里每次现算，一样
    pub fn item_bids(&self, item: ItemKey) -> Vec<String> {
        let f = self
            .graph
            .items
            .get(&item)
            .unwrap_or_else(|| panic!("graph.items 里没有物品 {}", item.0));
        let mut bids = Vec::new();
        for gid in
            std::iter::once(f.producer.as_str()).chain(f.consumers.iter().map(|c| c.to.as_str()))
        {
            bids.extend(self.group_blocks(gid).map(|p| p.bid.clone()));
        }
        bids
    }
}

/// bestColumn 挑中的列和它的代价
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Column {
    pub x: f64,
    pub cost: f64,
}

/// 竖直段链表的空指针
const NONE: u32 = u32::MAX;

/// addLoad、bestColumn 的状态（positions.js）：每行被工厂占的列（位图，备用的按行累计表用到才建），每列已有的竖直高架段。
/// reset 照 placeBlocks 的后半段按块的位置建（c 里 R1 的字段要先写好）；几块缓冲 reset 时清空重用
#[derive(Clone, Debug, Default)]
pub struct Columns {
    x_l: f64,
    x_r: f64,
    /// WB = xR + 3：位图、按列存的竖直段管到第几列（不含）
    wb: f64,
    /// 行数 R
    rows: usize,
    /// 每行几个 32 位字（NW）
    nw: usize,
    /// WB 是非负整数：有位图
    bits_ok: bool,
    /// 按列存竖直段的列数（LW：有位图时 WB，否则 0）
    lw: f64,
    crowd_weight: f64,
    /// crowdWeight ≥ 0：不算拥挤已经不比当前最好的便宜的列不用再数（浮点加非负数不会变小，NaN 照常算）
    crowd_skip: bool,
    /// 位图：第 r 行第 x 列是 busy[r × nw + (x >> 5)] 的第 (x & 31) 位，只记 0..WB−1 的整数列
    busy: Vec<i32>,
    /// 0..LW 的整数列：最后记的那条竖直段在 load 里的下标（NONE 是没有）
    head: Vec<u32>,
    /// 竖直段（按通道号的区间）：(下端, 上端, 同一列前一条的下标)
    load: Vec<(f64, f64, u32)>,
    /// 别的列号（几乎不会）：(列号, 下端, 上端)。JS 按属性名存，-0 和 0、各个 NaN 算同一列
    far: Vec<(f64, f64, f64)>,
    /// 按行累计表要用的：每块 (行, x0, x1)、靠左侧、配电站空位
    spans: Vec<(usize, f64, f64)>,
    side: bool,
    holes: Vec<HolePlan>,
    /// 按行累计表（第 r 行之前占了几行），用到才建
    acc: Option<Vec<i32>>,
    /// placeBlocks 的查找表和上一次的结果（不是 addLoad、bestColumn 的状态，只是放在这里跨调用留着）
    placer: Placer,
}

/// 位图一行里 [a, b) 这几列置 1（整字整字地写）
fn set_bits(words: &mut [i32], a: usize, b: usize) {
    if a >= b {
        return;
    }
    let (wa, wz) = (a >> 5, (b - 1) >> 5);
    for (w, word) in words.iter_mut().enumerate().take(wz + 1).skip(wa) {
        let lo = if w == wa { a & 31 } else { 0 };
        let hi = if w == wz { (b - 1) & 31 } else { 31 };
        *word |= ((u32::MAX >> (31 - hi)) & (u32::MAX << lo)) as i32;
    }
}

/// JS 类型数组按数下标读：下标是 [0, len) 里的整数（-0 也算 0）才读得到，别的是 undefined（这里 NaN）
fn ta_get<T: Copy + Into<f64>>(a: &[T], i: f64) -> f64 {
    if i.fract() == 0.0 && i >= 0.0 && i < a.len() as f64 {
        a[i as usize].into()
    } else {
        f64::NAN
    }
}

/// 类型数组的长度（ToIndex 取整）：按刚好够长的新缓冲算（JS 复用的缓冲可能更长，只有 WB 不是整数时才读得到多出来的那截）
fn ta_len(n: f64) -> usize {
    if n > 0.0 {
        n.trunc() as usize
    } else {
        0
    }
}

/// for (let x = x0; x <= x1; x++) 里落在 [0, len) 的整数 x（x0 不是整数时一个也没有）。
/// JS 照写会逐个走过范围外的 x，结果一样
fn int_span(x0: f64, x1: f64, len: f64) -> std::ops::Range<i64> {
    if !(x0.is_finite() && x0.fract() == 0.0 && x0 <= x1) {
        return 0..0;
    }
    let a = if x0 < 0.0 { 0.0 } else { x0 };
    let b = x1.floor().min(len - 1.0);
    if a > b {
        0..0
    } else {
        a as i64..b as i64 + 1
    }
}

/// 配电站空位那 3 列（for (let x = h.x − 1; x <= h.x + 1; x++)，h.x 不一定是整数）
fn hole_cols(h: &HolePlan, mut f: impl FnMut(f64)) {
    let mut x = h.x - 1.0;
    while x <= h.x + 1.0 {
        f(x);
        let nx = x + 1.0;
        if nx == x {
            break; // 大到加 1 不变（JS 在这里死循环）
        }
        x = nx;
    }
}

impl Columns {
    /// placeBlocks 后半段：建位图、清空竖直段。读 c 的 places、pos、rows、side、power_holes、x_l、x_r、opt.crowdWeight
    pub fn reset(&mut self, c: &RouteCtx) {
        let wb = c.x_r + 3.0;
        let r = c.rows.len();
        self.x_l = c.x_l;
        self.x_r = c.x_r;
        self.wb = wb;
        self.rows = r;
        self.nw = (jsmath::to_uint32(wb + 31.0) >> 5) as usize;
        self.bits_ok = wb.is_finite() && wb.fract() == 0.0 && wb >= 0.0;
        self.lw = if self.bits_ok { wb } else { 0.0 };
        self.crowd_weight = c.opt.crowd_weight;
        self.crowd_skip = c.opt.crowd_weight >= 0.0;
        self.spans.clear();
        let mut t = 0;
        for (ri, row) in c.rows.iter().enumerate() {
            for bid in row {
                // pos.get(bid)：placeBlocks 按 rows 的先后记 pos，第 t 块多半就是 pos 的第 t 项（先比块号，对不上再查）
                let i = match c.pos.get_index(t) {
                    Some((b, &i)) if same_str(b, bid) => i,
                    _ => *c.pos.get(bid.as_str()).expect("placeBlocks 放过每一块"),
                };
                let p = &c.places[i];
                self.spans.push((ri, p.x0, p.x1));
                t += 1;
            }
        }
        self.side = c.side;
        self.holes.clear();
        self.holes.extend_from_slice(c.power_holes);
        self.acc = None;
        // 每行被工厂占位的列（含制造台之间 1 格的窄缝）；物流站那 7 列一律不让竖直走线
        self.busy.clear();
        if self.bits_ok {
            let nw = self.nw;
            self.busy.resize(r * nw, 0);
            let busy = &mut self.busy;
            for &(ri, x0, x1) in &self.spans {
                let span = int_span(x0, x1, wb);
                if span.end <= (nw as i64) << 5 {
                    // 落在这一行的字里（WB 不大到 ToUint32 回绕时总是这样）：整字整字地写
                    set_bits(
                        &mut busy[ri * nw..(ri + 1) * nw],
                        span.start as usize,
                        span.end as usize,
                    );
                } else {
                    for x in span {
                        busy[ri * nw + (x >> 5) as usize] |= 1 << (x & 31);
                    }
                }
            }
            if self.side {
                for ri in 0..r {
                    let mut x = 0;
                    while (x as f64) < STATION_SIZE && (x as f64) < wb {
                        busy[ri * nw + (x >> 5)] |= 1 << (x & 31);
                        x += 1;
                    }
                }
            }
            // 配电站的空位：竖着走的高架带不从这里穿（JS 这里不查整数，按 ToInt32 截；行号超出的写不进这一次的表）
            for h in &self.holes {
                hole_cols(h, |x| {
                    if x >= 0.0 && x < wb {
                        let xi = jsmath::to_int32(x);
                        let i = h.row as usize * nw + (xi >> 5) as usize;
                        if i < busy.len() {
                            busy[i] |= 1 << (xi & 31);
                        }
                    }
                });
            }
        }
        // 每列已有的竖直段：这一次还没有
        self.head.clear();
        self.head.resize(self.lw as usize, NONE);
        self.load.clear();
        self.far.clear();
    }

    /// 一遍 route() 用完：c 里还在的 places、pos、blocksOf 收回来，下一次 placeBlocks 覆盖着写（route.rs 的 layout() 最后调；
    /// 不调也行，只是下一次要重新分配）。没放成时三样都是空的（出错时 placeBlocks 自己收回去了），不动；
    /// route_lite 打完分时 places、pos 已经挪进了结果（Scored），那两样等 [`Columns::give_back_pos`] 还
    pub fn recycle(&mut self, c: &mut RouteCtx) {
        let pl = &mut self.placer;
        if !c.places.is_empty() {
            pl.places = std::mem::take(&mut c.places);
            pl.pos = std::mem::take(&mut c.pos);
        }
        if !c.blocks_of.is_empty() {
            pl.blocks_of = std::mem::take(&mut c.blocks_of);
        }
    }

    /// route_lite 的结果还回来的 places、pos（route.rs 的 RouteScratch::give_back 调）：下一次 placeBlocks 覆盖着写
    pub fn give_back_pos(&mut self, pos: IndexMap<String, usize>, places: Vec<Pos>) {
        if !places.is_empty() {
            let pl = &mut self.placer;
            pl.places = places;
            pl.pos = pos;
        }
    }

    /// 按行累计表（JS 的 accTable）：第 r 行之前在第 x 列占了几行，表是 acc[r × WB + x]。下标都照 JS 的数算
    fn ensure_acc(&mut self) {
        if self.acc.is_some() {
            return;
        }
        let wb = self.wb;
        let mut acc = vec![0i32; ta_len((self.rows as f64 + 1.0) * wb)];
        let mut busy = vec![0u8; ta_len(wb + STATION_SIZE)];
        // acc.fill(0, 0, WB)：新缓冲本来就是 0
        for r in 0..self.rows {
            // busy.fill(0, 0, WB)：只清前 trunc(WB) 格
            let end = ta_len(wb).min(busy.len());
            busy[..end].fill(0);
            let len = busy.len() as f64;
            for &(ri, x0, x1) in &self.spans {
                if ri == r {
                    for x in int_span(x0, x1, len) {
                        busy[x as usize] = 1;
                    }
                }
            }
            if self.side {
                for x in 0..(STATION_SIZE as usize).min(busy.len()) {
                    busy[x] = 1;
                }
            }
            for h in &self.holes {
                if h.row as usize == r {
                    hole_cols(h, |x| {
                        if x.fract() == 0.0 && x >= 0.0 && x < len {
                            busy[x as usize] = 1;
                        }
                    });
                }
            }
            let mut x = 0.0;
            while x < wb {
                let v = ta_get(&acc, r as f64 * wb + x) + ta_get(&busy, x);
                let i = (r as f64 + 1.0) * wb + x;
                if i.fract() == 0.0 && i >= 0.0 && i < acc.len() as f64 {
                    acc[i as usize] = jsmath::to_int32(v); // Int32Array 存 NaN 是 0
                }
                x += 1.0;
            }
        }
        self.acc = Some(acc);
    }

    /// 第 x 列已有的竖直段里和 [lo, hi] 相交的有几条（JS 的 hits，first 一直是 false）
    fn hits(&self, x: f64, lo: f64, hi: f64) -> f64 {
        let mut n = 0.0;
        if is_int(x, 0.0, self.lw) {
            let mut i = self.head[x as usize];
            while i != NONE {
                let (a, b, next) = self.load[i as usize];
                if a <= hi && lo <= b {
                    n += 1.0;
                }
                i = next;
            }
        } else {
            for &(k, a, b) in &self.far {
                if ((k.is_nan() && x.is_nan()) || k == x) && a <= hi && lo <= b {
                    n += 1.0;
                }
            }
        }
        n
    }

    /// crowd：第 x 列在通道 c1、c2 之间已经挤了几条竖直段
    fn crowd(&self, x: f64, c1: f64, c2: f64) -> f64 {
        self.hits(x, jsmath::min(c1, c2), jsmath::max(c1, c2))
    }

    /// addLoad：第 x 列记一条在通道 c1、c2 之间竖直走的高架段（同一列上区间相交的两段只能叠在不同层）
    pub fn add_load(&mut self, x: f64, c1: f64, c2: f64) {
        let lo = jsmath::min(c1, c2);
        let hi = jsmath::max(c1, c2);
        if is_int(x, 0.0, self.lw) {
            let xi = x as usize;
            self.load.push((lo, hi, self.head[xi]));
            self.head[xi] = (self.load.len() - 1) as u32;
        } else {
            self.far.push((x, lo, hi));
        }
    }

    /// bestColumn：两段之间的竖直列。出段在 xs 沿 d0 方向离开、进段在 xd 沿 d1 方向进入，竖直走在通道 c1、c2 之间；
    /// 两头最好都隔 2 格以上，只隔 1 格的也能用、多付 3 格；g0min 是出段那头至少隔几格（JS 默认 1）。
    /// 代价是两头的横向距离加上这列已有的竖直段 × crowdWeight，取最小的（并列取列号小的）；没有能用的列时 None
    /// 这里的代价要是改便宜了，belts.rs 的 link_low（淘汰走法用的下界）要跟着改：下界估高了会悄悄丢掉更好的走法
    #[allow(clippy::too_many_arguments)]
    pub fn best_column(
        &mut self,
        xs: f64,
        d0: f64,
        xd: f64,
        d1: f64,
        c1: f64,
        c2: f64,
        g0min: f64,
    ) -> Option<Column> {
        // 流向是 ±1 的整数时，只有 xs、xd 之间那一段列可能合格，不用从 xL 扫到 xR + 1
        let mut x0 = self.x_l;
        let mut x1 = self.x_r + 1.0;
        if is_int(xs, -1e9, 1e9)
            && is_int(xd, -1e9, 1e9)
            && (d0 == 1.0 || d0 == -1.0)
            && (d1 == 1.0 || d1 == -1.0)
        {
            if d0 > 0.0 {
                x0 = jsmath::max(x0, xs + g0min);
            } else {
                x1 = jsmath::min(x1, xs - g0min);
            }
            if d1 > 0.0 {
                x1 = jsmath::min(x1, xd - 1.0);
            } else {
                x0 = jsmath::max(x0, xd + 1.0);
            }
        }
        let lo = jsmath::min(c1, c2);
        let hi = jsmath::max(c1, c2);
        // 目前最好的列：(found, x, cost)
        let mut best = (false, 0.0, 0.0);
        // 一列合格以后的比价（两条路一样）
        let consider = |cols: &Columns, best: &mut (bool, f64, f64), x: f64| {
            let g0 = (x - xs) * d0;
            let g1 = (xd - x) * d1;
            let base = (x - xs).abs()
                + (xd - x).abs()
                + if g0 < 2.0 { 3.0 } else { 0.0 }
                + if g1 < 2.0 { 3.0 } else { 0.0 };
            if best.0 && cols.crowd_skip && base >= best.2 {
                return;
            }
            let cost = base + cols.crowd(x, c1, c2) * cols.crowd_weight;
            if !best.0 || cost < best.2 {
                *best = (true, x, cost);
            }
        };
        let rows = self.rows as f64;
        // 两条路都按列号从小到大看能用的列（穿过的各行在这一列都没有工厂）
        if self.bits_ok
            && is_int(lo, 0.0, rows + 1.0)
            && is_int(hi, 0.0, rows + 1.0)
            && is_int(x0, 0.0, self.wb)
            && is_int(x1, -1.0, self.wb)
        {
            // 后面的列都会被上面那句跳过时就不用再看了：x' ≥ x 的列不算拥挤的代价至少是 max(|xd − xs|, 2x − xs − xd)，
            // 不比目前最好的便宜就停。xs、xd、列号都是不大的整数时这几个数算得精确，和逐列跳过一样
            let early =
                self.crowd_skip && is_int(xs, -1e9, 1e9) && is_int(xd, -1e9, 1e9) && self.wb <= 1e9;
            let flat = (xd - xs).abs();
            // 位图：穿过的行（lo..hi−1）在 x0..x1 这几个字里按位或起来，没被占的位就是能用的列，从低位往高位挨个取
            let (x0, x1) = (x0 as i32, x1 as i32);
            let (lo, hi) = (lo as usize, hi as usize);
            if early && d0 == -1.0 && d1 == 1.0 && g0min >= 0.0 && self.crowd_weight.is_finite() {
                return self.best_left(xs, xd, (x0, x1), (lo, hi), g0min);
            }
            let mut w = x0 >> 5;
            'scan: while w <= x1 >> 5 && x1 >= x0 {
                let mut m: i32 = 0;
                for r in lo..hi {
                    m |= self.busy[r * self.nw + w as usize];
                }
                let b0 = 0.max(x0 - (w << 5));
                let b1 = 31.min(x1 - (w << 5));
                // 同 JS 的 32 位运算：1 << 31 是负数，减 1 回绕
                let range = (if b1 == 31 {
                    -1
                } else {
                    (1i32 << (b1 + 1)).wrapping_sub(1)
                }) & !(if b0 == 0 {
                    0
                } else {
                    (1i32 << b0).wrapping_sub(1)
                });
                let mut free = !m & range;
                while free != 0 {
                    let low = free & free.wrapping_neg();
                    free ^= low;
                    let x = ((w << 5) + 31 - (low as u32).leading_zeros() as i32) as f64;
                    if early && best.0 && (flat >= best.2 || 2.0 * x - xs - xd >= best.2) {
                        break 'scan;
                    }
                    let g0 = (x - xs) * d0;
                    let g1 = (xd - x) * d1;
                    if g0 < g0min || g1 < 1.0 {
                        continue;
                    }
                    consider(self, &mut best, x);
                }
                w += 1;
            }
        } else {
            // 位图用不了（参数不是这样的整数，几乎不会）：逐列查按行累计的占用表（表外的列当空着）
            self.ensure_acc();
            let acc = self.acc.as_deref().expect("刚建好");
            let wb = self.wb;
            let nb = (rows + 1.0) * wb;
            let r_lo = lo * wb;
            let r_hi = hi * wb;
            let mut x = x0;
            while x <= x1 {
                let g0 = (x - xs) * d0;
                let g1 = (xd - x) * d1;
                // 下标到了 NB 的当读不到，这一列不能用
                if !(g0 < g0min || g1 < 1.0)
                    && (x < 0.0
                        || x >= wb
                        || (r_hi + x < nb && ta_get(acc, r_hi + x) - ta_get(acc, r_lo + x) == 0.0))
                {
                    consider(self, &mut best, x);
                }
                x += 1.0;
            }
        }
        best.0.then_some(Column {
            x: best.1,
            cost: best.2,
        })
    }

    /// bestColumn 里出段往左走、进段往右走的那种：能用的列（x0..=x1，穿过第 rows.0..rows.1 行）都在两头的左边，越往右越近。
    /// 从右往左看：再往左的列至少要 xs + xd − 2x（精确的整数），比目前最好的贵就停；一样贵的取左边的（同从左往右取第一个最便宜的）
    fn best_left(
        &self,
        xs: f64,
        xd: f64,
        (x0, x1): (i32, i32),
        rows: (usize, usize),
        g0min: f64,
    ) -> Option<Column> {
        let mut best: Option<Column> = None;
        if x1 < x0 {
            return None;
        }
        let mut w = x1 >> 5;
        while w >= x0 >> 5 {
            let mut m: i32 = 0;
            for r in rows.0..rows.1 {
                m |= self.busy[r * self.nw + w as usize];
            }
            let lo = 0.max(x0 - (w << 5));
            let hi = 31.min(x1 - (w << 5));
            let mut free = !m as u32 & (u32::MAX >> (31 - hi)) & (u32::MAX << lo);
            while free != 0 {
                let top = 31 - free.leading_zeros() as i32;
                free ^= 1 << top;
                let x = ((w << 5) + top) as f64;
                let far = xs + xd - 2.0 * x;
                if best.is_some_and(|b| far > b.cost) {
                    return best;
                }
                let g0 = xs - x;
                let g1 = xd - x;
                if g0 < g0min || g1 < 1.0 {
                    continue;
                }
                let base =
                    far + if g0 < 2.0 { 3.0 } else { 0.0 } + if g1 < 2.0 { 3.0 } else { 0.0 };
                if best.is_some_and(|b| base > b.cost) {
                    continue;
                }
                let cost = base + self.hits(x, rows.0 as f64, rows.1 as f64) * self.crowd_weight;
                if best.is_none_or(|b| cost <= b.cost) {
                    best = Some(Column { x, cost });
                }
            }
            w -= 1;
        }
        best
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 排序照 node（v26）的结果：[...new Set(a)].sort((x, y) => x - y)
    #[test]
    fn streets_sort_like_v8() {
        let nan = f64::NAN;
        let show = |v: Vec<f64>| {
            v.iter()
                .map(|x| jsmath::number_to_string(*x))
                .collect::<Vec<_>>()
                .join(",")
        };
        assert_eq!(show(sorted_streets(&[3.0, 1.0, 2.0, 1.0])), "1,2,3");
        assert_eq!(show(sorted_streets(&[-0.0, 0.0, 5.0])), "0,5");
        assert_eq!(show(sorted_streets(&[3.0, nan, 1.0, 2.0])), "3,NaN,1,2");
        assert_eq!(
            show(sorted_streets(&[nan, 3.0, 1.0, 2.0, nan])),
            "NaN,1,2,3"
        );
        assert_eq!(
            show(sorted_streets(&[5.0, 4.0, nan, 1.0, 3.0])),
            "1,3,4,5,NaN"
        );
        assert_eq!(
            show(sorted_streets(&[2.0, 1.0, 0.0, nan, 7.0, 3.0])),
            "0,1,2,NaN,3,7"
        );
    }
}
