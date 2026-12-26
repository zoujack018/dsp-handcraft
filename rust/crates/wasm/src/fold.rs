//! 叠带（crates/fold）。整件事是 `dsp_fold_open`、`dsp_fold_next` 两个；别的是里头最费的几块，JS 自己做的时候一份活里要叫几万次。
//! 所以和 dsp_run 不同，数不写成 JSON，直接放在两块 f64 数组里：
//! 进来的：JS 用 `dsp_fold_buf(几个数)` 要一块够大的、写进去，再叫下面的；交回去的写在另一块里，每个函数返回它的地址（0 是数不对）。
//! 两块都可能在下一次调用时换地方，内存也可能变大（视图就作废了），所以 JS 每次照刚返回的地址、现在的 memory.buffer 读。JS 那头是 src/plan/fold/fast.js。
use std::cell::RefCell;

use fold::route::{Router, Step};
use fold::seat::{fits, Block, Channel, Clock, How, Kind, Plan, Row, Seats, Seg, Slid, Sorter, Want};
use fold::task::Task;
use fold::Kit;

use crate::host;

#[derive(Default)]
struct Fold {
    /// 进来的数、交回去的数
    buf: Vec<f64>,
    out: Vec<f64>,
    router: Router,
    seats: Seats,
    /// 几条通道，JS 按位子换（一份底子的每条通道一个位子）
    channels: Vec<Channel>,
    /// 整件事在这边做的；做着时 router、seats 在它手里
    task: Option<Box<Task>>,
}

thread_local! {
    static FOLD: RefCell<Fold> = RefCell::new(Fold::default());
}
fn with<R>(f: impl FnOnce(&mut Fold) -> R) -> R {
    FOLD.with(|x| f(&mut x.borrow_mut()))
}

/// 进来的数组至少 n 个数，返回地址
#[no_mangle]
pub extern "C" fn dsp_fold_buf(n: usize) -> *mut f64 {
    with(|x| {
        if x.buf.len() < n {
            x.buf.resize(n.max(1 << 12).next_power_of_two(), 0.0);
        }
        x.buf.as_mut_ptr()
    })
}

/// 开始叠一块：进来的 n 个数是 whole.js 的 pack 写的，做好底子。返回 [账 4 个, 有没有底子, 估得最小的底子有多大]；0 是这边做不了，什么都没动，JS 照旧做。
/// 账是取了几次堆、走了几条线、落列几步、排了几次通道（common.js 的 Meter）
#[no_mangle]
pub extern "C" fn dsp_fold_open(n: usize) -> *const f64 {
    with(|x| {
        x.put_back();
        let Some(data) = x.buf.get(..n) else {
            return std::ptr::null();
        };
        let kit = Kit::new(std::mem::take(&mut x.router), std::mem::take(&mut x.seats), host::perf_ms);
        match Task::open(kit, data) {
            Ok(t) => {
                x.out.clear();
                x.out.extend(t.kit.tally());
                x.out.extend([t.least.is_some() as u32 as f64, t.least.unwrap_or(0.0)]);
                x.task = Some(Box::new(t));
                x.out.as_ptr()
            }
            Err((kit, _)) => {
                (x.router, x.seats) = (kit.router, kit.seats);
                std::ptr::null()
            }
        }
    })
}
/// 接着走线，直到下一张走通的。ok：上一张 JS 收下没有（头一次随便）。返回 [账 4 个, 1, 那张（fold::trial::Best::put）…]，
/// 或者没有了：[账 4 个, 0, 几个字, 为什么（UTF-16）…]；0 是走到了不该有的地方，JS 从头照自己的做
#[no_mangle]
pub extern "C" fn dsp_fold_next(ok: u32) -> *const f64 {
    with(|x| {
        let Some(t) = &mut x.task else {
            return std::ptr::null();
        };
        let Ok(best) = t.next(ok != 0) else {
            return std::ptr::null();
        };
        x.out.clear();
        x.out.extend(t.kit.tally());
        match best {
            Some(best) => {
                x.out.push(1.0);
                if best.put(&mut x.out).is_err() {
                    return std::ptr::null();
                }
            }
            None => {
                let why: Vec<u16> = t.why().encode_utf16().collect();
                x.out.extend([0.0, why.len() as f64]);
                x.out.extend(why.into_iter().map(f64::from));
            }
        }
        x.out.as_ptr()
    })
}

/// 顺着读进来的数组；读过头给 None
struct Reader<'a>(&'a [f64]);
impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [f64]> {
        let (a, b) = self.0.split_at_checked(n)?;
        self.0 = b;
        Some(a)
    }
    fn count(&mut self) -> Option<usize> {
        self.take(1).map(|v| v[0] as usize)
    }
    /// n 行，一行 K 个
    fn rows<const K: usize>(&mut self, n: usize) -> Option<&'a [[f64; K]]> {
        Some(self.take(n.checked_mul(K)?)?.as_chunks().0)
    }
}

/// 送一张图进来：w×h 格、z 个高度、ports 个站口、nets 条线。进来的数组里先是走不了的格（每格一个字节，补齐到 8 的倍数），
/// 再是每条线 [几个起点, 几个终点, 估长, 起点…, 终点…]（每个 6 个数，见 Router::net）。1 成了，0 数不对
#[no_mangle]
pub extern "C" fn dsp_fold_route(w: usize, h: usize, z: usize, ports: usize, nets: usize) -> u32 {
    with(|x| read_route(x, [w, h, z, ports, nets]).is_some() as u32)
}
fn read_route(x: &mut Fold, [w, h, z, ports, nets]: [usize; 5]) -> Option<()> {
    let n = w.checked_mul(h)?.checked_mul(z)?;
    let mut r = Reader(&x.buf);
    let block = bytes(r.take(n.div_ceil(8))?, n);
    x.router.open(w, h, z, ports, block).then_some(())?;
    for _ in 0..nets {
        let (src, dst, length) = (r.count()?, r.count()?, r.take(1)?[0]);
        x.router.net(length, r.rows(src)?, r.rows(dst)?).then_some(())?;
    }
    Some(())
}
/// 挑出一条没路的线：第几条加 2，没有是 1
#[no_mangle]
pub extern "C" fn dsp_fold_cut() -> u32 {
    with(|x| x.router.cut_off().map_or(1, |i| i as u32 + 2))
}
/// 起头。doubt：先走第几条（-1 没有）；进来的数组里是照走上一回的 kept 条线：[第几条, 第几个起点, 第几个终点, 几格, 格…]…；straight 是 1，它们取直过了。1 成了，0 数不对
#[no_mangle]
pub extern "C" fn dsp_fold_start(doubt: i32, kept: usize, straight: u32) -> u32 {
    with(|x| {
        x.router.start(usize::try_from(doubt).ok());
        let mut r = Reader(&x.buf);
        let mut follow = || {
            let &[net, from, to, n] = r.take(4)? else {
                return None;
            };
            x.router.follow(net as usize, from as usize, to as usize, r.take(n as usize)?, straight != 0).then_some(())
        };
        (0..kept).all(|_| follow().is_some()) as u32
    })
}
/// 前 n 个字节
fn bytes(v: &[f64], n: usize) -> &[u8] {
    assert!(n <= v.len() * 8);
    // 安全：f64 的内存当字节读总是行的，长度刚查过
    unsafe { std::slice::from_raw_parts(v.as_ptr() as *const u8, n) }
}

/// 走一轮：[一共走了几条线, 取了几次堆, 怎么样]。最后那个 ≥ 0 是第几条线没路，-1 还撞着（再来一轮），-2 都不撞了，-3 老是分不开
#[no_mangle]
pub extern "C" fn dsp_fold_step() -> *const f64 {
    with(|x| {
        let r = x.router.step();
        x.routed([match r {
            Step::Dead(i) => i as f64,
            Step::More => -1.0,
            Step::Clear => -2.0,
            Step::Stuck => -3.0,
        }])
    })
}

/// 还撞着的：[走了几条线, 取了几次堆, 几处, 几格, 格…]
#[no_mangle]
pub extern "C" fn dsp_fold_clashes() -> *const f64 {
    with(|x| {
        let (n, cells) = x.router.clashes();
        let cells: Vec<f64> = cells.map(|c| c as f64).collect();
        x.routed([n as f64, cells.len() as f64].into_iter().chain(cells))
    })
}

/// 没走通的，没撞的那些线怎么走的：格式同 [`dsp_fold_paths`]，撞着的是 0 格
#[no_mangle]
pub extern "C" fn dsp_fold_almost() -> *const f64 {
    with(|x| {
        x.routed([]);
        put_paths(x, |r, i| !r.hit(i))
    })
}
/// 每条线 [第几个起点, 第几个终点, 几格, 格…]，不要的 0 格
fn put_paths(x: &mut Fold, want: impl Fn(&Router, usize) -> bool) -> *const f64 {
    for i in 0..x.router.nets() {
        let (from, to, cells) = x.router.path(i);
        let n = if want(&x.router, i) { cells.len() } else { 0 };
        x.out.extend([from as f64, to as f64, n as f64]);
        x.out.extend(cells.take(n).map(|c| c as f64));
    }
    x.out.as_ptr()
}

/// 取直；room ≥ 0 时再给第 room 条线上的监测器留一格，进来的数组里是每格放不放得下（每格一个字节）。
/// 返回走好的线：[走了几条线, 取了几次堆, 每条线 [第几个起点, 第几个终点, 几格, 格…]…]
#[no_mangle]
pub extern "C" fn dsp_fold_paths(room: i32) -> *const f64 {
    with(|x| {
        x.router.straighten();
        let n = x.router.area();
        if room >= 0 && n <= x.buf.len() * 8 {
            x.router.leave_room(room as usize, bytes(&x.buf, n));
        }
        x.routed([]);
        put_paths(x, |_, _| true)
    })
}

/// 最多几条通道
const SLOTS: usize = 256;
/// 走线的大数组、进出的数组超过这么多字节，叠完就还：大图约每格 1～2 KB，留着这个线程下次搜索就不够 128 MB 了
const KEEP: usize = 32 << 20;
/// 换一次叠带（开始、叠完各叫一次）：记着的全清掉。ew0、ew1、gap 是 gamedata.js 的 FACE_EW、SORTER_FACE_GAP
#[no_mangle]
pub extern "C" fn dsp_fold_reset(ew0: f64, ew1: f64, gap: f64) {
    with(|x| {
        x.put_back();
        x.seats.reset([ew0, ew1], gap);
        x.channels.clear();
        x.router.trim(KEEP);
        if (x.buf.capacity() + x.out.capacity()) * 8 > KEEP {
            (x.buf, x.out) = Default::default();
        }
    })
}

/// 加一种槽的排法：[离工厂中心几列…, 槽口的位置…]，先试的在前，各 n 个。返回编号加 1，0 是数不对
#[no_mangle]
pub extern "C" fn dsp_fold_way(n: usize) -> u32 {
    with(|x| {
        let mut r = Reader(&x.buf);
        let (Some(k), Some(off)) = (r.take(n), r.take(n)) else {
            return 0;
        };
        x.seats.way(k, off).map_or(0, |i| i as u32 + 1)
    })
}

/// 第 slot 个位子换成这条通道：[下面那行往上占几格, 上面那行往下占几格, 段 (a, b, dir, 原来第几行)…, 分拣器 (第几段, 接在工厂上侧, 往带上放, cx, col, 哪种槽)…,
/// 一段上一样的几根 (第几段, 接在工厂上侧, 边, 原来几格, 最长几格, 几根)…]。1 成了，0 数不对
#[no_mangle]
pub extern "C" fn dsp_fold_channel(slot: usize, segs: usize, sorters: usize, kinds: usize) -> u32 {
    with(|x| read_channel(x, slot, [segs, sorters, kinds]).is_some() as u32)
}
fn read_channel(x: &mut Fold, slot: usize, [segs, sorters, kinds]: [usize; 3]) -> Option<()> {
    let mut r = Reader(&x.buf);
    let edge = r.take(2)?;
    let g: Vec<Seg> = r.rows::<4>(segs)?.iter().map(|&[a, b, dir, row]| Seg { a, b, dir, row }).collect();
    let t: Vec<Sorter> = r.rows::<6>(sorters)?.iter().map(|&[s, top, out, cx, col, way]| Sorter { seg: s as usize, top: top != 0.0, out: out != 0.0, cx, col, way: way as usize }).collect();
    let k: Vec<Kind> = r.rows::<6>(kinds)?.iter().map(|&[s, top, edge, length, most, n]| Kind { seg: s as usize, top: top != 0.0, edge, length, most, n }).collect();
    let ok = slot < SLOTS && t.iter().all(|t| t.seg < segs && t.way < x.seats.ways()) && k.iter().all(|k| k.seg < segs);
    let ch = ok.then(|| Channel::new(g, t, k, edge[0], edge[1]))?;
    if x.channels.len() <= slot {
        x.channels.resize_with(slot + 1, Channel::default);
    }
    x.channels[slot] = ch;
    Some(())
}

/// 第 slot 条通道上面那行工厂（dsp_fold_slide 用）：[最左, 最右, 左边最多到哪, 右边最多到哪, 只能整行挪, 每台的中心…, 每根分拣器是第几台的（不是这行的 -1）…,
/// 不许靠近站的 (跟着第几台, 在站右边几格, 至少离几格)…]。1 成了，0 数不对
#[no_mangle]
pub extern "C" fn dsp_fold_row(slot: usize, machines: usize, sorters: usize, near: usize) -> u32 {
    with(|x| read_row(x, slot, [machines, sorters, near]).unwrap_or(false) as u32)
}
fn read_row(x: &mut Fold, slot: usize, [machines, sorters, near]: [usize; 3]) -> Option<bool> {
    let mut r = Reader(&x.buf);
    let &[left, right, min, max, rigid] = r.take(5)? else {
        return None;
    };
    let row = Row {
        left, right, min, max,
        rigid: rigid != 0.0,
        cx: r.take(machines)?.to_vec(),
        mine: r.take(sorters)?.iter().map(|&m| m as i32 as u32).collect(),
        near: r.rows::<3>(near)?.iter().map(|&[i, a, d]| (i as u32, a, d)).collect(),
    };
    Some(x.channels.get_mut(slot)?.set_row(row))
}

/// 排一条通道要的：松紧、到什么时候停、要几种、占着的地方
struct Order {
    how: How,
    clock: Clock,
    want: Want,
    blocks: Vec<Block>,
}
/// 第 slot 条通道，和进来的数 [隔几格, 加长几格, 不够快的也加长, 到什么时候停, 最多几种, 试几种, 要不要原来那种, n 块占着的 (x0, x1, y0, y1)…]；没有这条、这么大的做不了是 None
fn channel<'a>(buf: &[f64], channels: &'a mut [Channel], slot: usize, h: usize, n: usize) -> Option<(Order, &'a mut Channel)> {
    let mut r = Reader(buf);
    let &[gap, longer, slow, due, most, tries, as_is] = r.take(7)? else {
        return None;
    };
    let blocks = r.rows::<4>(n)?.iter().map(|&[x0, x1, y0, y1]| Block { x0, x1, y0, y1 }).collect();
    let ch = channels.get_mut(slot)?;
    let order = Order {
        how: How { gap, longer, slow: slow != 0.0 },
        clock: Clock { due, now: host::perf_ms },
        want: Want { most: most as usize, tries: tries as usize, as_is: as_is != 0.0 },
        blocks,
    };
    fits(ch, h).then_some((order, ch))
}

/// 第 slot 条通道排成 h 行，便宜的在前；进来的见 channel。
/// 返回 [落列试了几步, 几种, 每种 [价, 每段 (行, 层)…, 每段 (最左, 最右)…, 每根分拣器的列…]…]，0 是数不对、这边做不了
#[no_mangle]
pub extern "C" fn dsp_fold_plans(slot: usize, h: usize, blocks: usize) -> *const f64 {
    with(|x| {
        let Some((o, ch)) = channel(&x.buf, &mut x.channels, slot, h, blocks) else {
            return std::ptr::null();
        };
        x.seats.seats = 0.0;
        let plans = x.seats.plans(ch, h, &o.blocks, o.how, o.want, o.clock);
        x.out.clear();
        x.out.extend([x.seats.seats, plans.len() as f64]);
        for Plan { cost, at, ext, cols } in &plans {
            x.out.push(*cost);
            x.out.extend(at.iter().chain(ext).flat_map(|&(a, b)| [a, b]));
            x.out.extend(cols);
        }
        x.out.as_ptr()
    })
}

/// 第 slot 条通道排成 h 行，挪上面那行。返回 [落列试了几步, 挪到过右边不让再挪的没有, 成没成, 每台往右几格…]
#[no_mangle]
pub extern "C" fn dsp_fold_slide(slot: usize, h: usize, blocks: usize) -> *const f64 {
    with(|x| {
        let Some((o, ch)) = channel(&x.buf, &mut x.channels, slot, h, blocks) else {
            return std::ptr::null();
        };
        x.seats.seats = 0.0;
        let Slid { by, cut } = x.seats.slide(ch, h, &o.blocks, o.how, o.clock);
        x.out.clear();
        x.out.extend([x.seats.seats, cut as u32 as f64, by.is_some() as u32 as f64]);
        x.out.extend(by.into_iter().flatten());
        x.out.as_ptr()
    })
}

impl Fold {
    /// 做完的（没做完不做了的）整件事扔掉，大数组拿回来
    fn put_back(&mut self) {
        if let Some(t) = self.task.take() {
            (self.router, self.seats) = (t.kit.router, t.kit.seats);
        }
    }
    /// 交回走线的账和 more
    fn routed(&mut self, more: impl IntoIterator<Item = f64>) -> *const f64 {
        self.out.clear();
        self.out.extend([self.router.finds as f64, self.router.pops as f64]);
        self.out.extend(more);
        self.out.as_ptr()
    }
}
