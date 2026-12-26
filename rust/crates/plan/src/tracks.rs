//! 分轨（src/plan/layout/tracks.js 的 placeTracks，route 第三步）：每个通道里的地面段分到第几条轨道、按流量重排，
//! 再定各通道和工厂行的纵向位置。写段的 track、y，c 的 channels、height、rowCy；研究站夹带（labGaps）填纵向的格子。
//!
//! 和 JS 的对应：
//! - JS 模块顶上按线程复用的数组（SCRATCH、LISTS、BUCKETS）在 [`Scratch`] 里，按线程复用：都是先写后读、只读这一次写过的，结果一样。
//! - 插入排序照抄（比较函数遇 NaN 时和别的稳定排序排得不一样，段的 a、b 不会是 NaN，照抄最好对）。
//! - 轨道重排时各使用者的代价多半是整数：先按「原来第几条轨 → 挪到第几条」加成一张小表（sum_users），每种排列只加几个数
//!   （整数加法和先后无关）；有不是整数的就照 JS 逐个使用者加。
//! - 类型数组照 JS 的存法：宽通道里多伸的格数存进 Int32Array（ToInt32，小数截掉、NaN 是 0）。
//! - JS 读 undefined 抛错的地方（不认识的分拣器、通道号超出、轨数超过 TRACK_PERMS 的表）返回 RouteError；
//!   noTrackWith 指的段不在 segments 里是前几步的毛病，直接 panic。
use crate::ctx::{RouteCtx, RouteError, Stage};
use crate::shared::track_perms;
use crate::sorters::{speed_at, speed_table};
use model::layout::{Channel, PenaltyKind, Segment};

/// 宽通道最多几条轨（opt.wideTracks）：分拣器最长 3 格，下方一行够第 0~2 条、上方一行够第 n−3~n−1 条
pub const WIDE_MAX: usize = 6;

/// rowsBids：超轨惩罚有关的块，第 c − 1、c 行的块按行、行里的先后排开
fn rows_bids(rows: &[Vec<String>], c: usize) -> Vec<String> {
    let mut out = Vec::new();
    for (r, row) in rows.iter().enumerate() {
        if r != c && r + 1 != c {
            continue;
        }
        out.extend(row.iter().cloned());
    }
    out
}

/// partnerOn：不能同轨的两段（layout/belts.js 的 noTrackWith：喷涂时同一通道里由高架相连的放料段、取料段），对方已经分在第 t 条轨上
fn partner_on(segs: &[Segment], s: usize, t: i32) -> bool {
    segs[s].no_track_with.as_ref().is_some_and(|ids| {
        ids.iter().any(|&id| {
            segs.get(id as usize)
                .unwrap_or_else(|| panic!("段 {s} 的 noTrackWith 指的段 {id} 不在 segments 里"))
                .track
                == t
        })
    })
}

/// placeTracks 按线程复用的缓冲（每次先写后读，结果和以前装过什么无关）
#[derive(Clone, Debug, Default)]
pub struct Scratch {
    /// 每个通道的段：第 ch 个通道是 ids[first[ch]..first[ch + 1]]（段在 segments 里的下标，先后同 segments）
    first: Vec<usize>,
    ids: Vec<usize>,
    /// 一个通道按 (a, b) 排好的段：(a, b, 段)，和只有段的那一份
    order: Vec<(f64, f64, usize)>,
    segs: Vec<usize>,
    /// 各个使用者原来在第几条轨、挪到各条轨的代价、够不着没有
    track: Vec<i32>,
    at: Vec<f64>,
    far: Vec<u8>,
}

/// 轨道重排：一个通道里各个使用者（取放口）的代价和够不着的根数，按 (原来第几条, 挪到第几条) 加起来。
/// 只管多伸 0~2 格、台数是不大的整数的（几乎都是）：这时代价都是整数，怎么分组加都没有舍入，和逐个使用者加一样。
/// 有一个不是（或者分拣器不认识）就返回 false，调用方照 JS 逐个加
fn sum_users(
    c: &RouteCtx,
    ch: &Channel,
    segs: &[usize],
    speed: Option<[f64; 3]>,
    sum: &mut [[f64; 4]; 4],
    sum_far: &mut [[u32; 4]; 4],
) -> bool {
    let Some(speed) = speed else {
        return false;
    };
    let least = speed[0].min(speed[1]).min(speed[2]);
    // 按 (原来第几条, 从上面还是下面伸过来, 多伸几格) 分组
    let mut lump = [[[Lump::default(); 3]; 2]; 4];
    let headroom = c.opt.headroom;
    let mut users = 0usize;
    for &si in segs {
        let taps = c.taps.of(si);
        users += taps.len();
        let lump = &mut lump[c.segments[si].track as usize];
        for tp in taps {
            let p = &c.places[tp.p as usize];
            let below = p.row != ch.c; // 从下面一行的工厂伸上来（否则是上面一行伸下来）
            let extra = if below {
                c.extra_top(p)
            } else {
                c.extra_bottom(p)
            };
            let e = extra as usize;
            let need = tp.rate * headroom;
            let plain = need < least * 1e3
                && e < 3
                && e as f64 == extra
                && p.n.abs() < MANY
                && p.n.trunc() == p.n;
            if !plain {
                return false;
            }
            let q = &mut lump[below as usize][e];
            q.many += p.n;
            q.count += 1;
            if need > least {
                for (more, sp) in q.more.iter_mut().zip(speed) {
                    let k = (need / sp - 1e-9).ceil();
                    *more += p.n * (jsmath::max(0.0, k - 1.0) * 3.0);
                }
            }
        }
    }
    let n = ch.n as usize;
    for (from, sides) in lump.iter().enumerate() {
        for (below, extras) in sides.iter().enumerate() {
            for (e, q) in extras.iter().enumerate() {
                if q.count == 0 {
                    continue;
                }
                for t in 0..n {
                    let len = if below == 1 { t + 1 } else { n - t } + e;
                    if len > 3 {
                        sum[from][t] += q.many * 100.0; // 够不着
                        sum_far[from][t] += q.count;
                    } else {
                        sum[from][t] += q.many * (len - 1) as f64 + q.more[len - 1];
                    }
                }
            }
        }
    }
    users < 1 << 20
}

/// 台数不超过这么多（一个通道的使用者不超过 2^20 个、一个口要的分拣器不超过一千根）时，代价怎么加都在能精确表示的整数里
const MANY: f64 = 1e5;

/// 一组使用者：台数的和、口的个数；长 1、2、3 格时一根分拣器不够的，多出来的几根按 3 格一根计（乘上台数）加起来
#[derive(Clone, Copy, Debug, Default)]
struct Lump {
    many: f64,
    count: u32,
    more: [f64; 3],
}

/// route() 的一步（tracks.js 的 placeTracks）：读 R1、R2 写的字段，写段的 track、y 和 c 的 channels、height、rowCy
pub fn place_tracks(c: &mut RouteCtx) -> Result<(), RouteError> {
    place_tracks_with(c, &mut Scratch::default())
}

/// 同 [`place_tracks`]，缓冲用 sc 的（route() 每个线程留一份）
pub fn place_tracks_with(c: &mut RouteCtx, sc: &mut Scratch) -> Result<(), RouteError> {
    stack_rows(c, sc);
    settle_tracks(c, sc)
}

/// placeTracks 的前一半：各段先分到第几条轨道，由轨数定下各通道、各行工厂的高低。总高这时就定了，后一半不再动它
pub fn stack_rows(c: &mut RouteCtx, sc: &mut Scratch) {
    let r = c.r;
    let opt = c.opt;
    let p_tracks = c.p().tracks;
    // 研究站夹带（layout/belts.js 的 labGaps）往上方通道升出去：最上面一行有夹带时，最上面那条通道没有段也留 1 行给它走
    let gap_top = c
        .lab_gaps
        .as_ref()
        .is_some_and(|g| g.iter().any(|gp| gp.row as usize + 1 == r));
    // ---------- C. 轨道分配（左边缘算法；实测同轨首尾相接的两段不会被游戏自动连上，所以可以紧挨） ----------
    // 每个通道的地面段（段在 segments 里的下标，保持 segments 里的先后），下面 C、C2 共用。通道号超出 0..R 的跳过（JS 接着在 D 里抛错）
    let Scratch {
        first,
        ids,
        order,
        segs,
        ..
    } = sc;
    first.clear();
    first.resize(r + 2, 0);
    for s in &c.segments {
        if s.ch as usize <= r {
            first[s.ch as usize + 1] += 1;
        }
    }
    for ch in 0..=r {
        first[ch + 1] += first[ch];
    }
    ids.clear();
    ids.resize(first[r + 1], 0);
    for (i, s) in c.segments.iter().enumerate() {
        let ch = s.ch as usize;
        if ch <= r {
            ids[first[ch]] = i;
            first[ch] += 1; // 先当写到哪了用，写完就是下一个通道的开头
        }
    }
    first.copy_within(0..=r, 1);
    first[0] = 0;
    let mut channels: Vec<Channel> = Vec::with_capacity(r + 1);
    for ci in 0..=r {
        // 按 (a, b) 从小到大排（稳定的插入排序；一个通道里段不多）
        order.clear();
        for &s in &ids[first[ci]..first[ci + 1]] {
            let me = (c.segments[s].a, c.segments[s].b, s);
            order.push(me);
            let mut j = order.len() - 1;
            while j > 0 {
                let q = order[j - 1];
                if q.0 > me.0 || (q.0 == me.0 && q.1 > me.1) {
                    order[j] = q;
                    j -= 1;
                } else {
                    break;
                }
            }
            order[j] = me;
        }
        // 各条轨道目前的末端
        let mut tr: Vec<f64> = Vec::new();
        for &(a, b, s) in order.iter() {
            let t = (0..tr.len())
                .find(|&i| a >= tr[i] + 1.0 && !partner_on(&c.segments, s, i as i32))
                .unwrap_or_else(|| {
                    tr.push(0.0);
                    tr.len() - 1
                });
            tr[t] = b;
            c.segments[s].track = t as i32;
        }
        let mut ch = Channel {
            c: ci as u32,
            n: tr.len() as f64,
            tracks: tr,
            h: 0.0,
            base: 0.0,
            wide: None,
        };
        // 宽通道（opt.wideTracks）：按够得着重新分轨，成了就不罚、下面 C2 也不再重排
        if opt.wide_tracks && ch.n > opt.max_tracks {
            segs.clear();
            segs.extend(order.iter().map(|x| x.2));
            wide_assign(c, &mut ch, segs);
        }
        let wide = ch.wide == Some(true);
        // 第 4 条轨（opt.fourthTrack）：下方那行的分拣器够得着第 0~2 条、上方那行够得着第 1~3 条，每根都够得着的排法在下面 C2 里找，
        // 找不到才在那里罚；别的情况按超出的条数罚
        let four = opt.fourth_track && ch.n == opt.max_tracks + 1.0 && !wide;
        if ch.n > opt.max_tracks && !four && !wide {
            c.penalties.add(
                PenaltyKind::Tracks,
                p_tracks * (ch.n - opt.max_tracks),
                format!(
                    "通道{} 需要 {} 条地面轨道，超过分拣器够得着的 {} 条",
                    ch.c,
                    jsmath::number_to_string(ch.n),
                    jsmath::number_to_string(opt.max_tracks)
                ),
                Some(rows_bids(c.rows, ci)),
                None,
                None,
                Some(ch.c),
            );
        }
        // 行与行之间至少留 1 格，防止制造台碰撞体（约 3.2 格）重叠（两行化工厂隔 1 行实测能放，game-rules 第 22 条）
        ch.h = if (ci > 0 && ci < r) || (gap_top && ci == r) {
            jsmath::max(ch.n, 1.0)
        } else {
            ch.n
        };
        channels.push(ch);
    }

    // ---------- D. 纵向位置 ----------
    let mut y = 0.0;
    let mut row_cy: Vec<f64> = Vec::with_capacity(r);
    // rowBelow[c]、rowAbove[c]：R1 每行一项；JS 读到 undefined 时算出 NaN，这里也是
    let at_row = |v: &[f64], i: usize| v.get(i).copied().unwrap_or(f64::NAN);
    for (ci, ch) in channels.iter_mut().enumerate() {
        ch.base = y;
        y += ch.h;
        if ci < r {
            let (below, above) = (at_row(&c.row_below, ci), at_row(&c.row_above, ci));
            row_cy.push(y + below);
            y += below + above + 1.0;
        }
    }
    c.channels = channels;
    c.height = y;
    c.row_cy = row_cy;
}

/// placeTracks 的后一半（[`stack_rows`] 用同一份 sc 走完才能调）：通道里的轨道重排，写段的 y、夹带的纵向格子
pub fn settle_tracks(c: &mut RouteCtx, sc: &mut Scratch) -> Result<(), RouteError> {
    let r = c.r;
    let opt = c.opt;
    let p_tracks = c.p().tracks;
    let Scratch {
        first,
        ids,
        track,
        at,
        far,
        ..
    } = sc;
    let channels = std::mem::take(&mut c.channels);

    // ---------- C2. 轨道重排：常用的轨道挪到离使用它的工厂更近的一侧，分拣器就短 ----------
    // 4 条轨道（fourthTrack）时还要挑一种每根分拣器都够得着的排法：先比够不着的根数、再比代价；一根都躲不开就按超轨罚
    let speed = speed_table(opt.sorter);
    for (ci, ch) in channels.iter().enumerate() {
        let n = ch.n;
        let four = opt.fourth_track && n == opt.max_tracks + 1.0;
        if ch.wide == Some(true) || n < 2.0 || (n > 3.0 && !four) {
            continue;
        }
        let segs = &ids[first[ci]..first[ci + 1]];
        let nn = n as usize;
        let perms = if nn <= 4 {
            track_perms(nn)
        } else {
            return Err(RouteError::new(format!(
                "通道{} 有 {nn} 条轨要重排，TRACK_PERMS 只有 0~4 条",
                ch.c
            )));
        };
        // 同样的代价、够不着的根数按 (原来第几条, 挪到第几条) 加起来，各种排列只加几个数
        let mut sum = [[0.0f64; 4]; 4];
        let mut sum_far = [[0u32; 4]; 4];
        let whole = sum_users(c, ch, segs, speed, &mut sum, &mut sum_far);
        // 有代价不是整数的：每个使用者（各段的各个取放口，按段在 segments 里、口的先后）原来在第几条轨道（track），
        // 挪到第 t 条轨道时的代价 at[n·u + t]：只取决于 t，先算好，各种排列直接查；far[n·u + t] 是够不着（只在 4 条轨道时数）
        track.clear();
        at.clear();
        far.clear();
        for &si in if whole { &[][..] } else { segs } {
            let s = &c.segments[si];
            for tp in c.taps.of(si) {
                let p = &c.places[tp.p as usize];
                let below = p.row != ch.c; // 从下面一行的工厂伸上来（否则是上面一行伸下来）
                let extra = if below {
                    c.extra_top(p)
                } else {
                    c.extra_bottom(p)
                };
                track.push(s.track);
                for t in 0..nn {
                    let len = (if below { t as f64 + 1.0 } else { n - t as f64 }) + extra;
                    if len > 3.0 {
                        if four {
                            far.push(1);
                        }
                        at.push(p.n * 100.0); // 够不着
                        continue;
                    }
                    if four {
                        far.push(0);
                    }
                    // JS 的 speed[len]：分拣器不认识时 speed 是 undefined，读它抛错；长度不是 1、2、3 时是 undefined，除出来 NaN
                    let sp = speed.as_ref().ok_or_else(|| {
                        RouteError::new(format!(
                            "不认识的分拣器 {}（rules/sorter.js 的 SORTER_SPEED 里没有）",
                            jsmath::number_to_string(opt.sorter)
                        ))
                    })?;
                    let sp = speed_at(sp, len).unwrap_or(f64::NAN);
                    let k = ((tp.rate * opt.headroom) / sp - 1e-9).ceil();
                    at.push(p.n * (len - 1.0 + jsmath::max(0.0, k - 1.0) * 3.0));
                }
            }
        }
        let mut pick: Option<&[usize]> = None;
        let mut pick_cost = 0.0;
        let mut pick_far = 0u32;
        for perm in perms {
            let mut cost = 0.0;
            let mut nf = 0u32;
            if whole {
                for (t, &to) in perm.iter().enumerate() {
                    cost += sum[t][to];
                    nf += sum_far[t][to];
                }
            } else {
                for (i, &t) in track.iter().enumerate() {
                    let j = nn * i + perm[t as usize];
                    cost += at[j];
                    if four {
                        nf += far[j] as u32;
                    }
                }
            }
            let better = match pick {
                None => true,
                Some(_) if four => nf < pick_far || (nf == pick_far && cost < pick_cost),
                Some(_) => cost < pick_cost,
            };
            if better {
                pick = Some(perm.as_slice());
                pick_cost = cost;
                pick_far = nf;
            }
        }
        let pick = pick.expect("TRACK_PERMS 每一项至少一种排列");
        for &si in segs {
            let s = &mut c.segments[si];
            s.track = pick[s.track as usize] as i32;
        }
        if four && pick_far != 0 {
            c.penalties.add(
                PenaltyKind::Tracks,
                p_tracks * (n - opt.max_tracks),
                format!(
                    "通道{} 需要 {} 条地面轨道，第 {} 条有 {pick_far} 根分拣器够不着",
                    ch.c,
                    jsmath::number_to_string(n),
                    jsmath::number_to_string(n)
                ),
                Some(rows_bids(c.rows, ci)),
                None,
                None,
                Some(ch.c),
            );
        }
    }

    for (i, s) in c.segments.iter_mut().enumerate() {
        let ch = channels.get(s.ch as usize).ok_or_else(|| {
            RouteError::new(format!(
                "段 {i} 的通道 {} 超出了 0..{r}（JS 读 channels[ch].base 抛错）",
                s.ch
            ))
        })?;
        s.y = ch.base + s.track as f64;
    }
    // 夹带的纵向位置：带头是最下面那根分拣器接的那格，带尾（原地升起那格）是研究站本体最上面一行，再往上一格就是上方通道的第一条轨
    if let Some(mut gaps) = c.lab_gaps.take() {
        for gp in &mut gaps {
            let cy = c.row_cy.get(gp.row as usize).copied().unwrap_or(f64::NAN);
            let mut lo = f64::INFINITY;
            for t in &mut gp.taps {
                t.y = cy + t.dy;
                lo = jsmath::min(lo, t.y);
            }
            gp.y0 = lo;
            let p = c.pos_of(&gp.bid).expect("夹带在 placeBlocks 放过的块里");
            gp.y1 = cy + c.graph.group(p.g).body_above;
        }
        c.lab_gaps = Some(gaps);
    }

    c.channels = channels;
    c.stage = Stage::Tracked;
    Ok(())
}

/// 宽通道分轨（tracks.js 的 wideAssign）：每段由谁接决定能放哪几条轨（下方那行的口 t + 1 + 多伸的 ≤ 3，上方那行的口 n − t + 多伸的 ≤ 3），
/// 从左往右逐段放：只被下方接的从低往高找空轨、只被上方接的从高往低、两边都接的从低往高（能放的本来就在中间）。
/// 轨数从左边缘算法的条数起往上试到 WIDE_MAX，放得下就定下来（ch.wide），都放不下就照旧（调用方按超轨罚）。segs 是这个通道排好的段
fn wide_assign(c: &mut RouteCtx, ch: &mut Channel, segs: &[usize]) {
    let m = segs.len();
    // 每段：上方那行有没有口接（JS 的 hasA）、下方那行有没有（hasB），各自多伸几格（JS 存在 Int32Array 里），原来的轨（keep）
    let mut has_a = vec![false; m];
    let mut has_b = vec![false; m];
    let mut xa = vec![0i32; m];
    let mut xb = vec![0i32; m];
    let mut keep = vec![0i32; m];
    for (i, &si) in segs.iter().enumerate() {
        keep[i] = c.segments[si].track;
        for tp in c.taps.of(si) {
            let p = &c.places[tp.p as usize];
            if p.row != ch.c {
                has_b[i] = true;
                xb[i] = jsmath::to_int32(jsmath::max(xb[i] as f64, c.extra_top(p)));
            } else {
                has_a[i] = true;
                xa[i] = jsmath::to_int32(jsmath::max(xa[i] as f64, c.extra_bottom(p)));
            }
        }
    }
    // 各条轨道目前的末端：前 n 项是这一轮的
    let mut ends = [f64::NEG_INFINITY; WIDE_MAX];
    let mut n = ch.n as usize;
    while n <= WIDE_MAX {
        ends[..n].fill(f64::NEG_INFINITY);
        for &si in segs {
            c.segments[si].track = -1;
        }
        let mut ok = true;
        for (i, &si) in segs.iter().enumerate() {
            let a = c.segments[si].a;
            let ni = n as i64;
            let lo: i64 = if has_a[i] {
                0.max(ni - 3 + xa[i] as i64)
            } else {
                0
            };
            let hi: i64 = if has_b[i] {
                (ni - 1).min(2 - xb[i] as i64)
            } else {
                ni - 1
            };
            let fits =
                |u: i64| a >= ends[u as usize] + 1.0 && !partner_on(&c.segments, si, u as i32);
            let t = if has_a[i] && !has_b[i] {
                (lo..=hi).rev().find(|&u| fits(u))
            } else {
                (lo..=hi).find(|&u| fits(u))
            };
            match t {
                None => {
                    ok = false;
                    break;
                }
                Some(t) => {
                    ends[t as usize] = c.segments[si].b;
                    c.segments[si].track = t as i32;
                }
            }
        }
        if ok {
            ch.n = n as f64;
            ch.wide = Some(true);
            ch.tracks = ends[..n].to_vec();
            return;
        }
        n += 1;
    }
    for (i, &si) in segs.iter().enumerate() {
        c.segments[si].track = keep[i];
    }
}
