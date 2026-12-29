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
use crate::ctx::{RouteCtx, RouteError, Stage, TapAt, UNSET};
use crate::shared::{track_perms, STATION_COLS};
use crate::sorters::{speed_at, speed_table};
use model::layout::{Channel, Io, Leg, LegKind, LinkLeg, Part, PenaltyKind, Segment, SprayGap};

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
    /// 一段一段定轨用的
    step: StepScratch,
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
        step,
        ..
    } = sc;
    c.step_far = 0.0;
    step.cuts.clear();
    step.cut_taps.clear();
    if opt.track_cuts {
        step.goes_on.clear();
        step.goes_on.resize(c.segments.len(), false);
        for l in &c.legs {
            match &l.kind {
                LegKind::Link(l) => step.goes_on[l.from as usize] = true,
                LegKind::Out(l) if l.from >= 0 => step.goes_on[l.from as usize] = true,
                _ => {}
            }
        }
    }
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
            // 整条通道放不下：一段一段定轨（opt.trackSteps），够不着的只罚那几根分拣器，不连累整条通道
            if opt.track_steps && ch.wide.is_none() {
                step_assign(c, &mut ch, segs, step);
            }
        }
        let wide = ch.wide == Some(true);
        // 第 4 条轨（opt.fourthTrack）：下方那行的分拣器够得着第 0~2 条、上方那行够得着第 1~3 条，每根都够得着的排法在下面 C2 里找，
        // 找不到才在那里罚；别的情况按超出的条数罚
        let four = opt.fourth_track && ch.n == opt.max_tracks + 1.0 && !wide;
        if ch.n > opt.max_tracks && !four && (!wide || ch.n > WIDE_MAX as f64) {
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

    apply_cuts(c, &step.cuts, &step.cut_taps);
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

/// 一段一段定轨时同时留几种走法
const STEP_STATES: usize = 8;
/// 多占一条轨道当成多少罚分（一行几百格）
const STEP_LANE: f64 = 600.0;
/// 每条轨道最多到第几条（左边缘算法的条数超过它的照旧按超轨罚）
const STEP_MOST: usize = 8;

/// 折线：两组工厂之间至少空这么多格才切得开（前一截的尾、竖着的高架、后一截的头在同一列，原地升起、横过去、原地落下）
const CUT_ROOM: f64 = 1.0;
/// 空得超过这么多格的，中间那截单算一段：可以留在地上，也可以整截抬上高架
const CUT_LONG: f64 = 14.0;
/// 换一次轨道、抬高一格当成多少台·格的分拣器
const CUT_COST: f64 = 12.0;
const CUT_LIFT: f64 = 0.5;
/// 带能抬走，轨数就可以比左边缘算法的少：从少几条试起；同时留几种走法
const CUT_FEWER: usize = 2;
const CUT_STATES: usize = 8;
/// 抬在高架上，不占地面轨道
const LIFTED: u8 = u8::MAX;
/// 掉头：上下两行都要取的一截，先贴着一行走到头，再掉头贴着另一行走回来，占两条轨道。steps 里记成 TURN | 先走的轨道 << 3 | 后走的轨道
const TURN: u8 = 0x80;
/// 各条轨道上是第几截（StepState::on 里的 16 位）带上这一位：下一截不能在同一条轨道上接着走
const SHUT: usize = 0x8000;

/// 这一截从哪条轨道接着上游（掉头的是先走的那条）
fn lead(t: u8) -> usize {
    (if t & TURN != 0 { t >> 3 & 7 } else { t }) as usize
}

/// 定轨的一截：一条带在能切的地方（没有哪台工厂跨着的空当）切开，相邻两截换轨道时中间用高架接。不切的带整条是一截
#[derive(Clone, Copy, Debug)]
struct Piece {
    /// segments 里第几段
    si: usize,
    /// 占轨道从哪列到哪列
    a: f64,
    b: f64,
    /// 这一截第一个、最后一个要用的列
    x0: f64,
    x1: f64,
    /// 同一条带的前一截（左边那截）在 pieces 里排第几，没有是 usize::MAX
    prev: usize,
    /// 没有工厂取放的空截
    bare: bool,
    /// 能不能掉头：1 先走下方那行，2 先走上方那行（有放料的那一行要先走），0 不能
    turn: u8,
    /// 掉头走完还要接着往下游走（高架从头上跨回去）
    more: bool,
}

/// 切开的一段：第几段的、占哪几列、第几条轨道、是不是掉头往回走的那趟、取放口（cut_taps 的一截）
#[derive(Clone, Copy, Debug)]
struct CutPart {
    si: usize,
    x0: f64,
    x1: f64,
    track: i32,
    back: bool,
    taps: (usize, usize),
}

/// 走到某一截时的一种走法：各条轨道上是第几截（每条 16 位，第几截 + 1，空着是 0）、够不着的口数、代价、历史（steps 的下标）、还没碰上对方的不能同轨的段
#[derive(Clone, Copy, Debug)]
struct StepState {
    on: u128,
    far: f64,
    cost: f64,
    at: u32,
    mark: u64,
}

/// 按线程复用的缓冲（先写后读）
#[derive(Clone, Debug, Default)]
struct StepScratch {
    pieces: Vec<Piece>,
    spans: Vec<(f64, f64, [f64; 2])>,
    table: Vec<[[f64; 2]; 2 * STEP_MOST]>,
    partners: Vec<(u32, u32)>,
    steps: Vec<(u32, u8)>,
    now: Vec<StepState>,
    next: Vec<StepState>,
    to: Vec<u8>,
    tos: Vec<u8>,
    /// 要切开的带：一条带的几段挨着写，按流向
    cuts: Vec<CutPart>,
    cut_taps: Vec<TapAt>,
    /// 各段后面还接不接高架
    goes_on: Vec<bool>,
}

/// 两头流向一致、没劈开的带才切
fn can_cut(s: &Segment) -> bool {
    s.dir != 0.0 && s.dir == s.dout && s.split.is_none() && s.cont.is_none()
}

/// 把一个通道的段（排好的）切成一截一截，按左端排好。相邻两组工厂要的轨道一样、离得又不远的不切
fn cut_pieces(c: &RouteCtx, ch: &Channel, segs: &[usize], goes_on: &[bool], out: &mut Vec<Piece>, spans: &mut Vec<(f64, f64, [f64; 2])>) {
    out.clear();
    for &si in segs {
        let s = &c.segments[si];
        let whole = Piece { si, a: s.a, b: s.b, x0: s.a, x1: s.b, prev: usize::MAX, bare: false, turn: 0, more: false };
        if !c.opt.track_cuts || !can_cut(s) || c.taps.of(si).is_empty() {
            out.push(whole);
            continue;
        }
        // 每组工厂占的列、要从下方（上方）伸几格（不要是 -1）
        spans.clear();
        for tp in c.taps.of(si) {
            let p = &c.places[tp.p as usize];
            let need = if p.row != ch.c { [c.extra_top(p), -1.0] } else { [-1.0, c.extra_bottom(p)] };
            spans.push((p.tmin, p.tmax, need));
        }
        let mid = matches!(s.spray_gap, Some(SprayGap::Mid));
        if let (true, Some(gx)) = (mid, s.gap_x) {
            let end = gx + s.dir * 5.0;
            spans.push((jsmath::min(gx, end), jsmath::max(gx, end), [-1.0, -1.0]));
        }
        spans.sort_by(|p, q| p.0.total_cmp(&q.0).then(p.1.total_cmp(&q.1)));
        // 挨着的并成一组：先并切不开的，再并要的轨道一样、离得不远的
        let mut n = 0;
        let mut i = 0;
        while i < spans.len() {
            let mut g = spans[i];
            i += 1;
            while i < spans.len() && spans[i].0 - g.1 - 1.0 < CUT_ROOM {
                g.1 = jsmath::max(g.1, spans[i].1);
                g.2 = [jsmath::max(g.2[0], spans[i].2[0]), jsmath::max(g.2[1], spans[i].2[1])];
                i += 1;
            }
            if n > 0 && spans[n - 1].2 == g.2 && g.0 - spans[n - 1].1 - 1.0 <= CUT_LONG {
                spans[n - 1].1 = g.1;
            } else {
                spans[n] = g;
                n += 1;
            }
        }
        let right = s.dir > 0.0;
        let mut a = s.a;
        for k in 0..n {
            let (mut x0, x1, need) = spans[k];
            if k > 0 {
                x0 = a + 1.0;
            }
            let mut me = Piece { a, b: s.b, x0, x1, ..whole };
            // 掉头：两行都要取，放料的都在一行；后面还接着高架的最后一截不掉头，图的两边留得出竖着的高架
            let last = if right { k + 1 == n } else { k == 0 };
            if need[0] >= 0.0 && need[1] >= 0.0 && !mid && !(last && goes_on[si]) && x0 - 3.0 >= (if c.side { STATION_COLS } else { c.x_l }) && x1 + 3.0 <= c.x_r {
                me.turn = 3;
                for tp in c.taps.of(si) {
                    let p = &c.places[tp.p as usize];
                    if tp.io == Io::Out && p.tmin >= x0 && p.tmax <= x1 {
                        me.turn &= if p.row != ch.c { 1 } else { 2 };
                    }
                }
                me.more = !last;
                if me.turn != 0 && last {
                    // 掉头的地方在头外面多占一格
                    if right { me.b += 1.0 } else { me.a -= 1.0 }
                }
            }
            if k + 1 == n {
                out.push(me);
                break;
            }
            let to = spans[k + 1].0;
            out.push(Piece { b: x1 + 1.0, ..me });
            if to - x1 - 1.0 > CUT_LONG {
                out.push(Piece { a: x1 + 1.0, b: to - 1.0, x0: x1 + 2.0, x1: to - 2.0, bare: true, ..whole });
                a = to - 1.0;
            } else {
                a = x1 + 1.0;
            }
        }
    }
    if !c.opt.track_cuts {
        return; // 先后照旧
    }
    out.sort_by(|p, q| p.a.total_cmp(&q.a).then(p.b.total_cmp(&q.b)).then(p.si.cmp(&q.si)));
    for i in 0..out.len() {
        let si = out[i].si;
        out[i].prev = out[..i].iter().rposition(|q| q.si == si).unwrap_or(usize::MAX);
    }
}

/// 一段一段定轨（opt.trackSteps，跨线图的块用）。一条通道有几百格长时，整条统一挑一种轨道排法太难：有一处够不着，几十处都跟着作废。
/// 这里从左往右逐截放，前面的走完了轨道就空出来，后面的重新挑；同时留着的走法按「各条轨道上是哪一截」合并，所以等于每一处各挑各的排法。
/// 先比够不着的口数，再比分拣器长短。轨数从左边缘算法的条数起，全够得着就用它，不然多试一条（多一条轨整条通道高一行）。
/// opt.trackCuts 时一条带还能半路换轨道（折线，cut_pieces）：两截之间用一小段高架接，长的空截可以整截抬上去。
/// 够不着的由分拣器那一步一根一根地罚，这里不罚整条通道。放成了返回 true。segs 是这个通道排好的段
fn step_assign(c: &mut RouteCtx, ch: &mut Channel, segs: &[usize], sc: &mut StepScratch) -> bool {
    let StepScratch { pieces, spans, table, partners, steps, now, next, to, tos, cuts, cut_taps, goes_on } = sc;
    let n0 = ch.n as usize;
    let Some(speed) = speed_table(c.opt.sorter) else {
        return false;
    };
    let cut = c.opt.track_cuts;
    if (n0 > STEP_MOST && !cut) || segs.len() > 250 {
        return false;
    }
    cut_pieces(c, ch, segs, goes_on, pieces, spans);
    let m = pieces.len();
    // 每截由下方、上方接的：伸 1、2、… 格时够不着的口数和代价
    table.clear();
    table.resize(m, [[0.0f64; 2]; 2 * STEP_MOST]);
    for (i, e) in pieces.iter().enumerate() {
        if e.bare {
            continue;
        }
        for tp in c.taps.of(e.si) {
            let p = &c.places[tp.p as usize];
            if p.tmin < e.x0 || p.tmax > e.x1 {
                continue;
            }
            let below = p.row != ch.c;
            let extra = if below { c.extra_top(p) } else { c.extra_bottom(p) };
            for k in 0..STEP_MOST {
                let len = k as f64 + 1.0 + extra;
                let q = &mut table[i][if below { k } else { STEP_MOST + k }];
                if len > 3.0 {
                    q[0] += 1.0;
                    q[1] += p.n * 100.0;
                } else {
                    let sp = speed_at(&speed, len).unwrap_or(f64::NAN);
                    let k = ((tp.rate * c.opt.headroom) / sp - 1e-9).ceil();
                    q[1] += p.n * (len - 1.0 + jsmath::max(0.0, k - 1.0) * 3.0);
                }
            }
        }
    }
    // 不能同轨的对方在这个通道里排第几（没有的不管）。号小的在上游：上游最后一截和下游第一截之间那根高架两头不能同轨
    partners.clear();
    let end_of = |si: usize, last: bool| {
        let right = (c.segments[si].dir > 0.0) == last;
        let at = |e: &Piece| e.si == si;
        if right { pieces.iter().rposition(at) } else { pieces.iter().position(at) }
    };
    for (i, e) in pieces.iter().enumerate() {
        for &id in c.segments[e.si].no_track_with.iter().flatten() {
            let id = id as usize;
            if end_of(e.si, e.si < id) != Some(i) {
                continue;
            }
            if let Some(q) = end_of(id, id < e.si) {
                partners.push((i as u32, q as u32));
            }
        }
    }
    let mark_of = |i: usize, t: usize| (i as u64 * 8 + t as u64 + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15);
    let p_tracks = c.p().tracks;
    let mut best: Option<(f64, f64, usize)> = None;
    // 最少、最多几条轨；同时留几种走法
    let least = if cut { n0.saturating_sub(CUT_FEWER).clamp(3, WIDE_MAX).min(n0) } else { n0 };
    let most = n0.max(WIDE_MAX.min(n0 + 1)).min(STEP_MOST);
    let keep = if cut { CUT_STATES } else { STEP_STATES };
    let score_of = |n: usize, far: f64, cost: f64| far * p_tracks + (n - least) as f64 * STEP_LANE + if !cut { 0.0 } else if n > WIDE_MAX { cost + (n as f64 - 3.0) * p_tracks } else { cost };
    for n in least..=most {
        steps.clear();
        now.clear();
        now.push(StepState { on: 0, far: 0.0, cost: 0.0, at: u32::MAX, mark: 0 });
        let mut pairs = 0; // partners 里第 i 截的从哪一项起
        for (i, e) in pieces.iter().enumerate() {
            next.clear();
            let mine = pairs..pairs + partners[pairs..].iter().take_while(|x| x.0 as usize == i).count();
            pairs = mine.end;
            for st in now.iter() {
                // 已经走完的腾出轨道；同一条带的前一截还在哪条轨上（接着用同一条就不用换）
                let (mut on, mut stay) = (st.on, usize::MAX);
                for t in 0..n {
                    let q = (on >> (16 * t) & 0xffff) as usize;
                    if q > 0 && e.a >= pieces[(q & !SHUT) - 1].b + 1.0 {
                        on &= !(0xffffu128 << (16 * t));
                    }
                    if q > 0 && q - 1 == e.prev {
                        stay = t;
                    }
                }
                // 已经放好的对方在第几条轨
                let (mut taken, mut mark, mut wait) = (0u32, st.mark, false);
                for &(_, q) in &partners[mine.clone()] {
                    let q = q as usize;
                    if q < i {
                        let mut at = st.at;
                        for _ in q + 1..i {
                            at = steps[at as usize].0;
                        }
                        let t = lead(steps[at as usize].1);
                        taken |= 1 << t;
                        mark ^= mark_of(q, t);
                    } else {
                        wait = true;
                    }
                }
                let mut put = |mut x: StepState, t: u8| {
                    x.at = steps.len() as u32;
                    match next.iter_mut().find(|y| y.on == x.on && y.mark == x.mark) {
                        Some(y) if x.far < y.far || (x.far == y.far && x.cost < y.cost) => *y = x,
                        Some(_) => return,
                        None => next.push(x),
                    }
                    steps.push((st.at, t));
                };
                // 前一截的尾和这一截的头在同一列：接着用同一条轨道就不用等它空出来
                let on_with = |t: usize, q: usize| on & !(0xffffu128 << (16 * t)) | (q as u128) << (16 * t);
                for t in 0..n {
                    if (on >> (16 * t) & 0xffff != 0 && t != stay) || taken >> t & 1 == 1 {
                        continue;
                    }
                    let (lo, hi) = (&table[i][t], &table[i][STEP_MOST + n - 1 - t]);
                    let x = StepState {
                        on: on_with(t, i + 1),
                        far: st.far + lo[0] + hi[0],
                        cost: st.cost + lo[1] + hi[1] + if e.prev != usize::MAX && t != stay { CUT_COST } else { 0.0 },
                        at: 0,
                        mark: if wait { mark ^ mark_of(i, t) } else { mark },
                    };
                    put(x, t as u8);
                }
                if e.turn != 0 {
                    let right = c.segments[e.si].dir > 0.0;
                    let free = |t: usize| on >> (16 * t) & 0xffff == 0;
                    let head = e.prev != usize::MAX;
                    // 掉头一次；中间的一截走完要从头上跨回去；左边那截在下游时也是跨回去接的
                    let base = CUT_COST + if e.more { (e.x1 - e.x0) * CUT_LIFT } else { 0.0 } + if head && !right { CUT_COST } else { 0.0 };
                    for lo in 0..n.min(3) {
                        for hi in (lo + 1).max(n.saturating_sub(3))..n {
                            let (p, q) = (&table[i][lo], &table[i][STEP_MOST + n - 1 - hi]);
                            for (bit, one, two) in [(1, lo, hi), (2, hi, lo)] {
                                if e.turn & bit == 0 || taken >> one & 1 == 1 || !free(two) || !(free(one) || (right && one == stay)) {
                                    continue;
                                }
                                let x = StepState {
                                    on: on_with(one, (i + 1) | if right { SHUT } else { 0 }) | (((i + 1) | SHUT) as u128) << (16 * two),
                                    far: st.far + p[0] + q[0],
                                    cost: st.cost + p[1] + q[1] + base + if head && right && one != stay { CUT_COST } else { 0.0 },
                                    at: 0,
                                    mark: if wait { mark ^ mark_of(i, one) } else { mark },
                                };
                                put(x, TURN | (one as u8) << 3 | two as u8);
                            }
                        }
                    }
                }
                if e.bare {
                    put(StepState { on, far: st.far, cost: st.cost + (e.b - e.a) * CUT_LIFT, at: 0, mark }, LIFTED);
                }
            }
            if next.len() > keep {
                next.sort_by(|x, y| x.far.total_cmp(&y.far).then(x.cost.total_cmp(&y.cost)));
                next.truncate(keep);
            }
            std::mem::swap(now, next);
            // 已经比不过前面那个轨数的，不用走完
            if best.is_some_and(|q| now.iter().all(|x| score_of(n, x.far, x.cost) >= q.0)) {
                now.clear();
            }
            if now.is_empty() {
                break;
            }
        }
        let Some(end) = now.iter().copied().reduce(|x, y| if y.far < x.far || (y.far == x.far && y.cost < x.cost) { y } else { x }) else {
            continue;
        };
        let score = score_of(n, end.far, end.cost);
        if best.as_ref().is_none_or(|q| score < q.0) {
            to.clear();
            to.resize(m, 0);
            let mut at = end.at;
            for i in (0..m).rev() {
                let (from, t) = steps[at as usize];
                to[i] = t;
                at = from;
            }
            best = Some((score, end.far, n));
            std::mem::swap(to, tos);
        }
        if end.far == 0.0 {
            break;
        }
    }
    let Some((_, far, n)) = best else {
        return false;
    };
    c.step_far += far;
    ch.tracks = vec![f64::NEG_INFINITY; n];
    for (e, &t) in pieces.iter().zip(tos.iter()) {
        if t != LIFTED {
            ch.tracks[lead(t)] = e.b;
            if t & TURN != 0 {
                ch.tracks[(t & 7) as usize] = e.b;
            }
        }
        if e.prev == usize::MAX {
            c.segments[e.si].track = lead(t) as i32;
        }
    }
    // 换了轨道的带记下来，全部通道定完再切开（apply_cuts）
    if c.opt.track_cuts {
        for &si in segs {
            let from = cuts.len();
            let right = c.segments[si].dir > 0.0;
            let mut open = false; // 上一段还能在同一条轨道上接着走
            let mut one = |e: &Piece, t: u8| {
                if t == LIFTED {
                    open = false;
                    return;
                }
                // side：只要下方（true）、上方（false）那行的取放口
                let mut lay = |track: usize, back: bool, side: Option<bool>| {
                    match cuts[from..].last_mut() {
                        Some(q) if open && !back && q.track == track as i32 => {
                            q.x0 = jsmath::min(q.x0, e.x0);
                            q.x1 = jsmath::max(q.x1, e.x1);
                        }
                        _ => cuts.push(CutPart { si, x0: e.x0, x1: e.x1, track: track as i32, back, taps: (cut_taps.len(), 0) }),
                    }
                    if !e.bare {
                        for tp in c.taps.of(si) {
                            let p = &c.places[tp.p as usize];
                            if p.tmin >= e.x0 && p.tmax <= e.x1 && side.is_none_or(|s| s == (p.row != ch.c)) {
                                cut_taps.push(*tp);
                            }
                        }
                    }
                    cuts.last_mut().expect("刚放的一段").taps.1 = cut_taps.len();
                };
                if t & TURN != 0 {
                    let (one, two) = (lead(t), (t & 7) as usize);
                    lay(one, false, Some(one < two));
                    lay(two, true, Some(two < one));
                    open = false;
                } else {
                    lay(t as usize, false, None);
                    open = true;
                }
            };
            let mine = pieces.iter().zip(tos.iter()).filter(|x| x.0.si == si);
            if right {
                mine.for_each(|(e, &t)| one(e, t));
            } else {
                mine.rev().for_each(|(e, &t)| one(e, t));
            }
            if cuts.len() - from < 2 {
                cuts.truncate(from);
            }
        }
    }
    ch.n = n as f64;
    ch.wide = Some(true);
    true
}

/// 把定轨时换了轨道的带切成几段，中间各加一截高架（和两个通道之间的高架一样的零件）。原来的号留给上游第一段
fn apply_cuts(c: &mut RouteCtx, cuts: &[CutPart], cut_taps: &[TapAt]) {
    if cuts.is_empty() {
        return;
    }
    let mut lists: Vec<Vec<TapAt>> = (0..c.segments.len()).map(|si| c.taps.of(si).to_vec()).collect();
    for run in cuts.chunk_by(|p, q| p.si == q.si) {
        let si = run[0].si;
        let whole = c.segments[si].clone();
        let k = run.len();
        let right = whole.dir > 0.0;
        let mut parts: Vec<Part> = Vec::with_capacity(2 * k - 2);
        let mut last = si;
        for (i, q) in run.iter().enumerate() {
            let mut s = whole.clone();
            let end = i + 1 == k;
            s.track = q.track;
            if q.back {
                s.dir = -whole.dir;
                s.dout = s.dir;
            }
            // 头一段的头、没掉头的最后一段的尾照旧；掉头走完就到底的，尾不用多留
            let stop = if end && q.back { 0.0 } else { 1.0 };
            let (head, tail) = if s.dir > 0.0 { (q.x0 - 1.0, q.x1 + stop) } else { (q.x1 + 1.0, q.x0 - stop) };
            let head = if i > 0 { head } else if right { whole.a } else { whole.b };
            let tail = if !end || q.back { tail } else if right { whole.b } else { whole.a };
            (s.a, s.b) = if s.dir > 0.0 { (head, tail) } else { (tail, head) };
            if i > 0 {
                s.fed = true;
                s.entry_x = Some(head);
                s.no_track_with = None; // 轨道已经定了，后面不再看
            }
            if !end || q.back {
                s.exit_x = Some(tail);
            }
            let mine = match whole.spray_gap {
                Some(SprayGap::In | SprayGap::LegIn | SprayGap::EdgeIn) => i == 0,
                Some(SprayGap::Out | SprayGap::LegOut) => end,
                _ => whole.gap_x.is_some_and(|x| x >= s.a && x <= s.b),
            };
            if !mine {
                s.spray_gap = None;
                s.gap_x = None;
            }
            let id = if i == 0 { si } else { c.segments.len() };
            s.id = id as u32;
            let taps = cut_taps[q.taps.0..q.taps.1].to_vec();
            if i == 0 {
                lists[si] = taps;
                c.segments[si] = s;
                continue;
            }
            // 接过来的高架：前一段的尾和这一段的头同一列的就在这一列换行，不然紧挨着尾竖着换行、再走到这一段的头
            let from = &c.segments[last];
            let tail = from.exit_x.expect("切开的前一段有尾");
            let leg = c.legs.len();
            c.legs.push(Leg {
                item_id: whole.item_id,
                kind: LegKind::Link(LinkLeg {
                    from: last as i32,
                    xv: if tail == head { tail } else { tail + from.dout },
                    to: id as i32,
                    spray: None,
                }),
                rate: whole.rate,
                id: leg as u32,
                cells: Vec::new(),
                shadow: Vec::new(),
                level: UNSET,
                broken: None,
                road: None,
                seam: None,
            });
            parts.push(Part::Leg(leg as u32));
            parts.push(Part::Seg(id as u32));
            lists.push(taps);
            c.segments.push(s);
            last = id;
        }
        // 链里插进新的几段，原来从这条带出去的高架改从最后一段出去
        let me = Part::Seg(si as u32);
        let (ci, at) = c.chains.iter().enumerate().find_map(|(ci, ch)| ch.parts.iter().position(|p| *p == me).map(|at| (ci, at))).expect("每段都在一条链里");
        if let Some(&Part::Leg(l)) = c.chains[ci].parts.get(at + 1) {
            match &mut c.legs[l as usize].kind {
                LegKind::Link(l) => {
                    l.from = last as i32;
                    if let Some(sp) = l.spray.as_mut().filter(|sp| sp.seg as usize == si) {
                        sp.seg = last as u32;
                    }
                }
                LegKind::Out(l) => l.from = last as i32,
                LegKind::In(_) => unreachable!("段后面不会是入口"),
            }
        }
        c.chains[ci].parts.splice(at + 1..at + 1, parts);
    }
    c.taps.clear();
    for l in lists {
        l.into_iter().for_each(|t| c.taps.push(t));
        c.taps.end_seg();
    }
}
