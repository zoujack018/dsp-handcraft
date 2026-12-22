//! 线性内存的分配器：TLSF（两级分段的空闲表；分配、释放都是常数步，相邻的空块随时合并），照 Matthew Conte 的 tlsf.c 写。
//!
//! 为什么不用 std 自带的（dlmalloc）：它每要一块新地就 memory.grow；V8 里一个线程只要 grow 过一次（内存换了新的 ArrayBuffer、
//! 旧的 detach），这个线程里所有类型数组以后都慢 3~30%（项目里量过），帮手线程里 JS 的后处理正用着类型数组。
//! 所以这里一开始就把整块初始内存（`--initial-memory`，见 build.rs）当成一个池交给分配器，用完了才 grow（记次数，stats 里的 grows）。
//!
//! 块的样子（地址都是 8 的倍数；wasm32 上 usize 是 4 字节，也照样占 8 字节一格，f64 才对得齐）：
//! ```text
//!   B - 8 : 前一块的地址（只在前一块空着时有效，占的是前一块数据区的最后一格）
//!   B     : 数据区大小 | 本块空着（1）| 前一块空着（2）
//!   B + 8 : 数据区（交给调用方的指针）；空着时头两格是空闲表的后一块、前一块
//!   下一块 = B + 8 + 大小
//! ```
//! 数据区至少 24 字节（空着时要放两个链表指针，最后一格还要给下一块记前一块的地址）。每个池最后放一个大小为 0 的哨兵块（一直算占着），
//! 合并到它就停。对齐超过 8 的（很少）多要一截再把前面那段切下来还回去（同 tlsf_memalign）。
use core::ptr;

/// 一格（头、对齐的单位）
const W: usize = 8;
const ALIGN_LOG2: u32 = 3;
/// 第二级每段分几份（2^5 = 32）
const SL_LOG2: u32 = 5;
const SL_COUNT: usize = 1 << SL_LOG2;
/// 小于 SMALL（256 字节）的都在第一级的第 0 段，每 8 字节一份
const FL_SHIFT: u32 = SL_LOG2 + ALIGN_LOG2;
const SMALL: usize = 1 << FL_SHIFT;
/// 最大的块小于 2^32（wasm32 的整个地址空间）
const FL_MAX: u32 = 32;
const FL_COUNT: usize = (FL_MAX - FL_SHIFT + 1) as usize;
/// 每块的开销：大小那一格
const HEADER: usize = W;
/// 数据区最小：两个链表指针 + 下一块的「前一块地址」
const MIN_PAYLOAD: usize = 3 * W;
/// 最小的块（切出来的零头、对齐时前面切下来的那段至少这么大）
const MIN_BLOCK: usize = HEADER + MIN_PAYLOAD;
const FREE: usize = 1;
const PREV_FREE: usize = 2;
const FLAGS: usize = FREE | PREV_FREE;

#[inline(always)]
unsafe fn rd(a: usize) -> usize {
    ptr::read(a as *const usize)
}
#[inline(always)]
unsafe fn wr(a: usize, v: usize) {
    ptr::write(a as *mut usize, v)
}
/// 最高的 1 在第几位（x > 0）
#[inline(always)]
fn fls(x: usize) -> u32 {
    usize::BITS - 1 - x.leading_zeros()
}
#[inline(always)]
fn align_up(x: usize, a: usize) -> usize {
    (x + a - 1) & !(a - 1)
}

/// 要 size 字节时块的数据区多大：8 的倍数，至少 MIN_PAYLOAD；大得离谱的返回 None
#[inline(always)]
fn adjust(size: usize) -> Option<usize> {
    let s = size.checked_add(W - 1)? & !(W - 1);
    let s = s.max(MIN_PAYLOAD);
    (fls(s) < FL_MAX).then_some(s)
}

/// 要一块 size 字节（对齐 align）时，新加的池至少多大才一定找得到：找块时大小先进到下一份的开头（多出不到 size / 32），
/// 再加对齐、几个块头和池尾的哨兵
pub fn pool_for(size: usize, align: usize) -> usize {
    size.saturating_add(size >> 4)
        .saturating_add(align)
        .saturating_add(4 * MIN_BLOCK)
}

/// 大小 → 第几段第几份（放进空闲表用）
#[inline(always)]
fn mapping(size: usize) -> (usize, usize) {
    if size < SMALL {
        (0, size / (SMALL / SL_COUNT))
    } else {
        let f = fls(size);
        let sl = (size >> (f - SL_LOG2)) ^ SL_COUNT;
        ((f - (FL_SHIFT - 1)) as usize, sl)
    }
}

/// 找块用：先把大小进到下一份的开头，那一份里的任何块都装得下（所以一块空地要比要的大出 1/32 左右才找得到它，见 [`pool_for`]）
#[inline(always)]
fn mapping_search(size: usize) -> Option<(usize, usize)> {
    let size = if size >= SMALL {
        size.checked_add((1usize << (fls(size) - SL_LOG2)) - 1)?
    } else {
        size
    };
    if fls(size) >= FL_MAX {
        return None;
    }
    Some(mapping(size))
}

// ---------- 块 ----------

#[inline(always)]
unsafe fn size_of(b: usize) -> usize {
    rd(b) & !FLAGS
}
#[inline(always)]
unsafe fn set_size(b: usize, s: usize) {
    wr(b, s | (rd(b) & FLAGS));
}
#[inline(always)]
unsafe fn is_free(b: usize) -> bool {
    rd(b) & FREE != 0
}
#[inline(always)]
unsafe fn is_prev_free(b: usize) -> bool {
    rd(b) & PREV_FREE != 0
}
#[inline(always)]
unsafe fn set_flag(b: usize, f: usize, on: bool) {
    let v = rd(b);
    wr(b, if on { v | f } else { v & !f });
}
#[inline(always)]
fn payload(b: usize) -> usize {
    b + HEADER
}
#[inline(always)]
fn from_payload(p: usize) -> usize {
    p - HEADER
}
#[inline(always)]
unsafe fn next_of(b: usize) -> usize {
    payload(b) + size_of(b)
}
#[inline(always)]
unsafe fn prev_of(b: usize) -> usize {
    rd(b - W)
}
/// 下一块记下「前一块是 b」，返回下一块
#[inline(always)]
unsafe fn link_next(b: usize) -> usize {
    let n = next_of(b);
    wr(n - W, b);
    n
}
#[inline(always)]
unsafe fn mark_free(b: usize) {
    let n = link_next(b);
    set_flag(n, PREV_FREE, true);
    set_flag(b, FREE, true);
}
#[inline(always)]
unsafe fn mark_used(b: usize) {
    let n = next_of(b);
    set_flag(n, PREV_FREE, false);
    set_flag(b, FREE, false);
}
#[inline(always)]
unsafe fn can_split(b: usize, size: usize) -> bool {
    size_of(b) >= size + MIN_BLOCK
}
/// 把 b 切成数据区 size 的一块和后面剩下的一块（标成空着），返回剩下那块
#[inline(always)]
unsafe fn split(b: usize, size: usize) -> usize {
    let rest = payload(b) + size;
    let rest_size = size_of(b) - (size + HEADER);
    wr(rest, rest_size); // 旗子先清掉，下面 mark_free 再设
    set_size(b, size);
    mark_free(rest);
    rest
}
/// 后一块 b 并进前一块 prev，返回 prev
#[inline(always)]
unsafe fn absorb(prev: usize, b: usize) -> usize {
    set_size(prev, size_of(prev) + size_of(b) + HEADER);
    link_next(prev);
    prev
}

/// 分配器的账（stats 报给 JS）
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct HeapStats {
    /// 第一个池从哪开始（wasm 里是 __heap_base）
    pub base: usize,
    /// 池加起来多少字节
    pub pool_bytes: usize,
    /// 现在占着多少（块的数据区 + 头）
    pub in_use: usize,
    /// 占着最多的时候
    pub peak: usize,
    /// 用到过的最高地址（离 base 多远）：初始内存至少要 base + 这么多才不用 grow
    pub high_water: usize,
    /// 用完了 grow 了几次（应该一直是 0）
    pub grows: u32,
    /// 现在占着几块
    pub blocks: usize,
    /// 要过的最大的一块（数据区）
    pub max_block: usize,
}

/// 一个 TLSF 堆（可以有几个池）。不是线程安全的：wasm32 只有一个线程，本机的测试各用各的
pub struct Heap {
    fl_bitmap: u32,
    sl_bitmap: [u32; FL_COUNT],
    heads: [[usize; SL_COUNT]; FL_COUNT],
    pub stats: HeapStats,
}

impl Default for Heap {
    fn default() -> Self {
        Self::new()
    }
}

impl Heap {
    pub const fn new() -> Self {
        Heap {
            fl_bitmap: 0,
            sl_bitmap: [0; FL_COUNT],
            heads: [[0; SL_COUNT]; FL_COUNT],
            stats: HeapStats {
                base: 0,
                pool_bytes: 0,
                in_use: 0,
                peak: 0,
                high_water: 0,
                grows: 0,
                blocks: 0,
                max_block: 0,
            },
        }
    }

    /// 把 [start, end) 交给分配器。太小（放不下一块加哨兵）时不要。
    ///
    /// # Safety
    /// 这段内存归分配器独占、可读写，和已有的池不重叠
    pub unsafe fn add_pool(&mut self, start: usize, end: usize) -> bool {
        let b = align_up(start, W);
        if end < b || end - b < HEADER + MIN_PAYLOAD + HEADER {
            return false;
        }
        let size = (end - b - 2 * HEADER) & !(W - 1);
        if fls(size) >= FL_MAX {
            return false;
        }
        if self.stats.pool_bytes == 0 {
            self.stats.base = b;
        }
        self.stats.pool_bytes += end - start;
        wr(b, size); // 前一块「占着」（池的开头前面没有块）
        let sentinel = payload(b) + size;
        wr(sentinel, 0); // 哨兵：大小 0、占着
        mark_free(b);
        self.insert(b);
        true
    }

    #[inline(always)]
    unsafe fn insert(&mut self, b: usize) {
        let (fl, sl) = mapping(size_of(b));
        let head = self.heads[fl][sl];
        wr(payload(b), head); // 后一块
        wr(payload(b) + W, 0); // 前一块
        if head != 0 {
            wr(payload(head) + W, b);
        }
        self.heads[fl][sl] = b;
        self.fl_bitmap |= 1 << fl;
        self.sl_bitmap[fl] |= 1 << sl;
    }

    #[inline(always)]
    unsafe fn remove(&mut self, b: usize) {
        let (fl, sl) = mapping(size_of(b));
        let next = rd(payload(b));
        let prev = rd(payload(b) + W);
        if next != 0 {
            wr(payload(next) + W, prev);
        }
        if prev != 0 {
            wr(payload(prev), next);
        } else {
            self.heads[fl][sl] = next;
            if next == 0 {
                self.sl_bitmap[fl] &= !(1 << sl);
                if self.sl_bitmap[fl] == 0 {
                    self.fl_bitmap &= !(1 << fl);
                }
            }
        }
    }

    /// 找一块数据区至少 size 的空块，从空闲表里拿出来
    #[inline(always)]
    unsafe fn locate(&mut self, size: usize) -> Option<usize> {
        let (fl, sl) = mapping_search(size)?;
        let mut fl = fl;
        if fl >= FL_COUNT {
            return None;
        }
        let mut sl_map = self.sl_bitmap[fl] & (!0u32 << sl);
        if sl_map == 0 {
            let fl_map = self.fl_bitmap & (!0u32 << (fl + 1));
            if fl_map == 0 {
                return None;
            }
            fl = fl_map.trailing_zeros() as usize;
            sl_map = self.sl_bitmap[fl];
        }
        let sl = sl_map.trailing_zeros() as usize;
        let b = self.heads[fl][sl];
        debug_assert!(b != 0 && size_of(b) >= size);
        self.remove(b);
        Some(b)
    }

    /// 空块 b 切成 size（剩下的还回去），标成占着，记账，返回数据区
    #[inline(always)]
    unsafe fn prepare_used(&mut self, b: usize, size: usize) -> *mut u8 {
        if can_split(b, size) {
            let rest = split(b, size);
            link_next(b);
            set_flag(rest, PREV_FREE, true);
            self.insert(rest);
        }
        mark_used(b);
        self.account_alloc(b);
        payload(b) as *mut u8
    }

    #[inline(always)]
    unsafe fn account_alloc(&mut self, b: usize) {
        let s = &mut self.stats;
        s.in_use += size_of(b) + HEADER;
        s.blocks += 1;
        if size_of(b) > s.max_block {
            s.max_block = size_of(b);
        }
        if s.in_use > s.peak {
            s.peak = s.in_use;
        }
        let top = next_of(b) + HEADER - s.base;
        if top > s.high_water {
            s.high_water = top;
        }
    }

    /// 分配 size 字节、按 align 对齐；没地方了返回空指针（调用方可以 add_pool 再来）
    ///
    /// # Safety
    /// 只能用在加过池的堆上；align 是 2 的幂
    pub unsafe fn alloc(&mut self, size: usize, align: usize) -> *mut u8 {
        let Some(adj) = adjust(size) else {
            return ptr::null_mut();
        };
        if align <= W {
            return match self.locate(adj) {
                Some(b) => self.prepare_used(b, adj),
                None => ptr::null_mut(),
            };
        }
        // 对齐超过 8：多要 align + MIN_BLOCK，找到对齐的地址，前面那段切下来还回去（同 tlsf_memalign）
        let Some(with_gap) = adj
            .checked_add(align + MIN_BLOCK)
            .and_then(|s| adjust(align_up(s, W)))
        else {
            return ptr::null_mut();
        };
        let Some(mut b) = self.locate(with_gap) else {
            return ptr::null_mut();
        };
        let p = payload(b);
        let mut aligned = align_up(p, align);
        let mut gap = aligned - p;
        if gap != 0 && gap < MIN_BLOCK {
            aligned = align_up(aligned + (MIN_BLOCK - gap).max(align), align);
            gap = aligned - p;
        }
        if gap != 0 {
            // 前面切下来的一块数据区 gap - HEADER（≥ MIN_PAYLOAD），后面那块的数据区正好从 aligned 开始
            debug_assert!(can_split(b, gap - HEADER));
            let rest = split(b, gap - HEADER);
            set_flag(rest, PREV_FREE, true);
            link_next(b);
            self.insert(b);
            b = rest;
        }
        debug_assert_eq!(payload(b), aligned);
        self.prepare_used(b, adj)
    }

    /// 释放
    ///
    /// # Safety
    /// p 是这个堆 alloc / realloc 交出去、还没释放的
    pub unsafe fn free(&mut self, p: *mut u8) {
        if p.is_null() {
            return;
        }
        let mut b = from_payload(p as usize);
        debug_assert!(!is_free(b), "重复释放");
        self.stats.in_use -= size_of(b) + HEADER;
        self.stats.blocks -= 1;
        mark_free(b);
        if is_prev_free(b) {
            let prev = prev_of(b);
            self.remove(prev);
            b = absorb(prev, b);
        }
        let n = next_of(b);
        if is_free(n) {
            self.remove(n);
            b = absorb(b, n);
        }
        self.insert(b);
    }

    /// 改大小：能原地就原地（缩小切掉尾巴，放大并进后面的空块），不行再搬
    ///
    /// # Safety
    /// p 是这个堆交出去的，old 是它当时要的大小，align 是当时的对齐
    pub unsafe fn realloc(&mut self, p: *mut u8, old: usize, align: usize, new: usize) -> *mut u8 {
        let Some(adj) = adjust(new) else {
            return ptr::null_mut();
        };
        let b = from_payload(p as usize);
        let cur = size_of(b);
        let n = next_of(b);
        let fits_in_place = adj <= cur || (is_free(n) && adj <= cur + size_of(n) + HEADER);
        if align > W || !fits_in_place {
            let q = self.alloc(new, align);
            if !q.is_null() {
                ptr::copy_nonoverlapping(p, q, old.min(new));
                self.free(p);
            }
            return q;
        }
        self.stats.in_use -= cur + HEADER;
        self.stats.blocks -= 1;
        if adj > cur {
            self.remove(n);
            absorb(b, n);
            mark_used(b);
        }
        // 尾巴切下来还回去（和后面的空块合并）
        if can_split(b, adj) {
            let mut rest = split(b, adj);
            set_flag(rest, PREV_FREE, false);
            let n2 = next_of(rest);
            if is_free(n2) {
                self.remove(n2);
                rest = absorb(rest, n2);
            }
            self.insert(rest);
        }
        self.account_alloc(b);
        p
    }

    /// 逐块走一遍查账（测试用）：块首尾相接、旗子对、没有相邻的两个空块、空闲表里正好是全部空块。返回 (占着几块, 空着几块)
    ///
    /// # Safety
    /// pools 是加过的每个池的 [start, end)
    pub unsafe fn check(&self, pools: &[(usize, usize)]) -> Result<(usize, usize), String> {
        let mut used = 0;
        let mut free = 0;
        let mut free_bytes_listed = 0usize;
        for &(start, end) in pools {
            let mut b = align_up(start, W);
            let mut prev_free = false;
            let mut prev = 0usize;
            loop {
                if b + HEADER > end {
                    return Err(format!("块 {b:#x} 出了池"));
                }
                let s = size_of(b);
                if is_prev_free(b) != prev_free {
                    return Err(format!("块 {b:#x} 的「前一块空着」不对"));
                }
                if prev_free && prev_of(b) != prev {
                    return Err(format!("块 {b:#x} 记的前一块不对"));
                }
                if s == 0 {
                    if is_free(b) {
                        return Err("哨兵标成了空着".into());
                    }
                    break;
                }
                if s < MIN_PAYLOAD || !s.is_multiple_of(W) {
                    return Err(format!("块 {b:#x} 大小 {s} 不对"));
                }
                if is_free(b) {
                    if prev_free {
                        return Err(format!("块 {b:#x} 和前一块都空着、没合并"));
                    }
                    free += 1;
                    free_bytes_listed += s;
                } else {
                    used += 1;
                }
                prev_free = is_free(b);
                prev = b;
                b = next_of(b);
            }
        }
        // 空闲表
        let mut listed = 0;
        let mut listed_bytes = 0usize;
        for fl in 0..FL_COUNT {
            for sl in 0..SL_COUNT {
                let mut b = self.heads[fl][sl];
                let has = self.sl_bitmap[fl] & (1 << sl) != 0;
                if has != (b != 0) {
                    return Err(format!("第 {fl} 段第 {sl} 份的位图不对"));
                }
                let mut back = 0usize;
                while b != 0 {
                    if !is_free(b) {
                        return Err(format!("空闲表里的块 {b:#x} 是占着的"));
                    }
                    if mapping(size_of(b)) != (fl, sl) {
                        return Err(format!("块 {b:#x} 放错了份"));
                    }
                    if rd(payload(b) + W) != back {
                        return Err(format!("块 {b:#x} 的前一个指针不对"));
                    }
                    listed += 1;
                    listed_bytes += size_of(b);
                    back = b;
                    b = rd(payload(b));
                }
            }
            if (self.fl_bitmap & (1 << fl) != 0) != (self.sl_bitmap[fl] != 0) {
                return Err(format!("第 {fl} 段的位图不对"));
            }
        }
        if listed != free || listed_bytes != free_bytes_listed {
            return Err(format!("空闲表里 {listed} 块，走一遍是 {free} 块"));
        }
        if used != self.stats.blocks {
            return Err(format!(
                "账上 {} 块占着，走一遍是 {used} 块",
                self.stats.blocks
            ));
        }
        Ok((used, free))
    }
}

/// 小块（数据区不超过这么多字节）走 [`Binned`] 的空闲链
const BIN_MAX: usize = 1024;

/// TLSF 前面的一层：小块按大小一格一条空闲链，释放时挂回同格、下次同样大小的直接取下来，不进 TLSF 合并、切分。
/// 搜索每一步都要、都放一大批同样大小的小块，绝大多数在这里就拿到了。链里的块在 TLSF 看来还占着（stats 的 in_use 算它们）；
/// 池不够时先 [`Binned::flush`] 全还回去合并，再考虑加池
pub struct Binned {
    pub heap: Heap,
    /// 数据区 k × 8 字节的那格：链头（数据区地址，0 是空的），后一块的地址写在数据区第一格
    bins: [usize; BIN_MAX / W + 1],
}

impl Default for Binned {
    fn default() -> Self {
        Self::new()
    }
}

impl Binned {
    pub const fn new() -> Self {
        Binned {
            heap: Heap::new(),
            bins: [0; BIN_MAX / W + 1],
        }
    }

    /// 这样大小、对齐的块归哪一格；太大、对齐超过 8 的不归（直接走 TLSF）
    #[inline(always)]
    fn bin_of(size: usize, align: usize) -> Option<usize> {
        if size > BIN_MAX || align > W {
            return None;
        }
        Some(align_up(size, W).max(MIN_PAYLOAD) / W)
    }

    /// # Safety
    /// 同 [`Heap::alloc`]
    #[inline]
    pub unsafe fn alloc(&mut self, size: usize, align: usize) -> *mut u8 {
        if let Some(k) = Self::bin_of(size, align) {
            let p = self.bins[k];
            if p != 0 {
                self.bins[k] = rd(p);
                return p as *mut u8;
            }
        }
        self.heap.alloc(size, align)
    }

    /// # Safety
    /// p 是这里交出去、还没释放的，size、align 是它现在的大小和对齐（最后一次 alloc / realloc 要的）
    #[inline]
    pub unsafe fn free(&mut self, p: *mut u8, size: usize, align: usize) {
        match Self::bin_of(size, align) {
            Some(k) if !p.is_null() => {
                wr(p as usize, self.bins[k]);
                self.bins[k] = p as usize;
            }
            _ => self.heap.free(p),
        }
    }

    /// 小块放大：同格的不动，不同格的换一块；别的（缩小、本来就大的）交给 TLSF 原地改
    ///
    /// # Safety
    /// 同 [`Heap::realloc`]
    pub unsafe fn realloc(&mut self, p: *mut u8, old: usize, align: usize, new: usize) -> *mut u8 {
        if new > old {
            if let Some(k) = Self::bin_of(old, align) {
                if Self::bin_of(new, align) == Some(k) {
                    return p;
                }
                let q = self.alloc(new, align);
                if !q.is_null() {
                    ptr::copy_nonoverlapping(p, q, old);
                    self.free(p, old, align);
                }
                return q;
            }
        }
        self.heap.realloc(p, old, align, new)
    }

    /// 链里的全还给 TLSF（合并成大块）；一块都没有时返回 false
    ///
    /// # Safety
    /// 同 [`Heap::free`]
    pub unsafe fn flush(&mut self) -> bool {
        let mut any = false;
        for k in 0..self.bins.len() {
            let mut p = core::mem::take(&mut self.bins[k]);
            while p != 0 {
                let next = rd(p);
                self.heap.free(p as *mut u8);
                p = next;
                any = true;
            }
        }
        any
    }
}

/// wasm 里的全局分配器：第一次分配时把 [__heap_base, 初始内存的末尾) 当成一个池；用完了 grow（至少 16 MB）再加一个池
#[cfg(target_arch = "wasm32")]
mod global {
    use super::Binned;
    use core::alloc::{GlobalAlloc, Layout};
    use core::cell::UnsafeCell;

    extern "C" {
        /// wasm-ld 给的：静态数据和栈之后，堆从这里开始
        static __heap_base: u8;
    }

    const PAGE: usize = 65536;
    /// 不够时一次至少 grow 这么多页（16 MB）
    const GROW_MIN_PAGES: usize = 256;

    pub struct Global(UnsafeCell<(bool, Binned)>);
    // wasm32-unknown-unknown 只有一个线程
    unsafe impl Sync for Global {}

    #[global_allocator]
    pub static ALLOC: Global = Global(UnsafeCell::new((false, Binned::new())));

    impl Global {
        #[allow(clippy::mut_from_ref)]
        unsafe fn heap(&self) -> &mut Binned {
            let st = &mut *self.0.get();
            if !st.0 {
                st.0 = true;
                let base = core::ptr::addr_of!(__heap_base) as usize;
                let end = core::arch::wasm32::memory_size(0) * PAGE;
                st.1.heap.add_pool(base, end);
            }
            &mut st.1
        }
        /// 不够了：先把小块的空闲链还回去，还不够再 grow；拿到了返回指针
        #[cold]
        unsafe fn make_room(&self, size: usize, align: usize) -> *mut u8 {
            if self.heap().flush() {
                let p = self.heap().alloc(size, align);
                if !p.is_null() {
                    return p;
                }
            }
            if !self.grow(size, align) {
                return core::ptr::null_mut();
            }
            self.heap().alloc(size, align)
        }
        /// grow 一块（够这次要的，至少 GROW_MIN_PAGES 页）加成新池
        unsafe fn grow(&self, size: usize, align: usize) -> bool {
            let pages = super::pool_for(size, align)
                .div_ceil(PAGE)
                .max(GROW_MIN_PAGES);
            let old = core::arch::wasm32::memory_grow(0, pages);
            if old == usize::MAX {
                return false;
            }
            let h = &mut self.heap().heap;
            h.stats.grows += 1;
            h.add_pool(old * PAGE, (old + pages) * PAGE)
        }
        /// 分配器的账
        pub fn stats(&self) -> super::HeapStats {
            unsafe { self.heap().heap.stats }
        }
    }

    unsafe impl GlobalAlloc for Global {
        unsafe fn alloc(&self, l: Layout) -> *mut u8 {
            let p = self.heap().alloc(l.size(), l.align());
            if !p.is_null() {
                return p;
            }
            self.make_room(l.size(), l.align())
        }
        unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
            self.heap().free(p, l.size(), l.align())
        }
        unsafe fn realloc(&self, p: *mut u8, l: Layout, new: usize) -> *mut u8 {
            let q = self.heap().realloc(p, l.size(), l.align(), new);
            if !q.is_null() {
                return q;
            }
            let q = self.make_room(new, l.align());
            if !q.is_null() {
                core::ptr::copy_nonoverlapping(p, q, l.size().min(new));
                self.heap().free(p, l.size(), l.align());
            }
            q
        }
    }
}

/// 全局分配器的账（本机上没有，给 0）
pub fn global_stats() -> HeapStats {
    #[cfg(target_arch = "wasm32")]
    {
        global::ALLOC.stats()
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        HeapStats::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 一段 8 字节对齐的内存当池
    struct Arena {
        buf: Vec<u64>,
    }
    impl Arena {
        fn new(bytes: usize) -> Self {
            Arena {
                buf: vec![0; bytes / 8],
            }
        }
        fn range(&mut self) -> (usize, usize) {
            let s = self.buf.as_mut_ptr() as usize;
            (s, s + self.buf.len() * 8)
        }
    }

    /// 简单的随机数（xorshift），测试可复现
    struct Rng(u64);
    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }
        fn below(&mut self, n: u64) -> u64 {
            self.next() % n
        }
    }

    #[test]
    fn mapping_is_monotone_and_search_rounds_up() {
        let mut last = (0, 0);
        for s in (MIN_PAYLOAD..1 << 20).step_by(8) {
            let m = mapping(s);
            assert!(m >= last, "{s}");
            last = m;
            // 找块用的那一份里最小的块也装得下 s
            let (fl, sl) = mapping_search(s).expect("不太大");
            let lo = if fl == 0 {
                sl * (SMALL / SL_COUNT)
            } else {
                let f = fl as u32 + FL_SHIFT - 1;
                (1usize << f) + (sl << (f - SL_LOG2))
            };
            assert!(lo >= s, "大小 {s}：第 {fl} 段第 {sl} 份从 {lo} 起");
            assert_eq!(mapping(lo), (fl, sl));
        }
    }

    #[test]
    fn random_ops_keep_heap_consistent() {
        let mut arena = Arena::new(4 << 20);
        let (s, e) = arena.range();
        let mut h = Heap::new();
        unsafe {
            assert!(h.add_pool(s, e));
            h.check(&[(s, e)]).unwrap();
        }
        let mut rng = Rng(0x9e37_79b9_7f4a_7c15);
        // (指针, 要的大小, 对齐, 填的字节)
        let mut live: Vec<(usize, usize, usize, u8)> = Vec::new();
        let fill = |p: usize, n: usize, v: u8| unsafe { ptr::write_bytes(p as *mut u8, v, n) };
        let verify = |p: usize, n: usize, v: u8| unsafe {
            for i in 0..n {
                assert_eq!(*((p + i) as *const u8), v, "块 {p:#x} 的第 {i} 字节被改了");
            }
        };
        for step in 0..60_000u32 {
            let r = rng.below(100);
            if r < 45 || live.is_empty() {
                let size = match rng.below(10) {
                    0..=5 => rng.below(64) as usize + 1,
                    6..=8 => rng.below(4096) as usize + 1,
                    _ => rng.below(200_000) as usize + 1,
                };
                let align = [1, 8, 8, 8, 16, 64, 4096][rng.below(7) as usize];
                let p = unsafe { h.alloc(size, align) } as usize;
                if p == 0 {
                    continue; // 满了
                }
                assert_eq!(p % align, 0, "对齐");
                let v = (step % 251) as u8;
                fill(p, size, v);
                live.push((p, size, align, v));
            } else if r < 80 {
                let k = rng.below(live.len() as u64) as usize;
                let (p, n, _, v) = live.swap_remove(k);
                verify(p, n, v);
                unsafe { h.free(p as *mut u8) };
            } else {
                let k = rng.below(live.len() as u64) as usize;
                let (p, n, a, v) = live[k];
                let new = match rng.below(3) {
                    0 => (n / 2).max(1),
                    1 => n + rng.below(64) as usize,
                    _ => n * 2 + 1,
                };
                let q = unsafe { h.realloc(p as *mut u8, n, a, new) } as usize;
                if q == 0 {
                    continue; // 满了，原来那块还在
                }
                assert_eq!(q % a, 0, "realloc 后的对齐");
                verify(q, n.min(new), v);
                fill(q, new, v);
                live[k] = (q, new, a, v);
            }
            if step % 997 == 0 {
                unsafe { h.check(&[(s, e)]) }.unwrap_or_else(|m| panic!("第 {step} 步：{m}"));
            }
        }
        // 不重叠
        let mut spans: Vec<(usize, usize)> = live.iter().map(|&(p, n, _, _)| (p, p + n)).collect();
        spans.sort();
        for w in spans.windows(2) {
            assert!(w[0].1 <= w[1].0, "两块重叠：{:?}", w);
        }
        for (p, n, _, v) in live.drain(..) {
            verify(p, n, v);
            unsafe { h.free(p as *mut u8) };
        }
        // 全还回去以后只剩一整块空的
        let (used, free) = unsafe { h.check(&[(s, e)]) }.unwrap();
        assert_eq!((used, free), (0, 1));
        assert_eq!(h.stats.in_use, 0);
        assert!(h.stats.peak > 0 && h.stats.high_water >= h.stats.peak / 2);
    }

    #[test]
    fn bins_reuse_and_never_overlap() {
        let mut arena = Arena::new(4 << 20);
        let (s, e) = arena.range();
        let mut h = Binned::new();
        unsafe { assert!(h.heap.add_pool(s, e)) };
        let mut rng = Rng(0x2545_f491_4f6c_dd1d);
        // (指针, 大小, 对齐, 填的字节)
        let mut live: Vec<(usize, usize, usize, u8)> = Vec::new();
        let fill = |p: usize, n: usize, v: u8| unsafe { ptr::write_bytes(p as *mut u8, v, n) };
        let verify = |p: usize, n: usize, v: u8| unsafe {
            for i in 0..n {
                assert_eq!(*((p + i) as *const u8), v, "块 {p:#x} 的第 {i} 字节被改了");
            }
        };
        let size_of = |rng: &mut Rng| match rng.below(10) {
            0..=6 => rng.below(120) as usize + 1,
            7..=8 => rng.below(2 * BIN_MAX as u64) as usize + 1,
            _ => rng.below(60_000) as usize + 1,
        };
        for step in 0..80_000u32 {
            let v = (step % 251) as u8;
            let r = rng.below(100);
            if r < 48 || live.is_empty() {
                let (n, a) = (size_of(&mut rng), [1, 4, 8, 8, 64][rng.below(5) as usize]);
                let mut p = unsafe { h.alloc(n, a) } as usize;
                if p == 0 {
                    unsafe { h.flush() };
                    p = unsafe { h.alloc(n, a) } as usize;
                    if p == 0 {
                        continue;
                    }
                }
                assert_eq!(p % a, 0, "对齐");
                fill(p, n, v);
                live.push((p, n, a, v));
            } else if r < 85 {
                let k = rng.below(live.len() as u64) as usize;
                let (p, n, a, v) = live.swap_remove(k);
                verify(p, n, v);
                unsafe { h.free(p as *mut u8, n, a) };
            } else {
                let k = rng.below(live.len() as u64) as usize;
                let (p, n, a, old) = live[k];
                let new = if rng.below(3) == 0 {
                    (n / 2).max(1)
                } else {
                    n + size_of(&mut rng)
                };
                let q = unsafe { h.realloc(p as *mut u8, n, a, new) } as usize;
                if q == 0 {
                    continue; // 满了，原来那块还在
                }
                assert_eq!(q % a, 0, "realloc 后的对齐");
                verify(q, n.min(new), old);
                fill(q, new, v);
                live[k] = (q, new, a, v);
            }
            if step % 1499 == 0 {
                unsafe { h.heap.check(&[(s, e)]) }.unwrap_or_else(|m| panic!("第 {step} 步：{m}"));
            }
        }
        // 放回去的同样大小马上用得上
        let p = unsafe { h.alloc(40, 8) };
        unsafe { h.free(p, 40, 8) };
        assert_eq!(unsafe { h.alloc(33, 8) }, p, "同一格的取回刚放的那块");
        unsafe { h.free(p, 33, 8) };
        for (p, n, a, v) in live.drain(..) {
            verify(p, n, v);
            unsafe { h.free(p as *mut u8, n, a) };
        }
        assert!(unsafe { h.flush() });
        assert!(!unsafe { h.flush() }, "还过一遍就空了");
        assert_eq!(
            unsafe { h.heap.check(&[(s, e)]) }.unwrap(),
            (0, 1),
            "全还回去只剩一整块"
        );
        assert_eq!(h.heap.stats.in_use, 0);
    }

    #[test]
    fn a_pool_of_pool_for_size_always_fits() {
        // 新池正好 pool_for(size) 大时，要 size 一定找得到（大小进位到下一份不至于跳过这一池）
        let mut rng = Rng(12345);
        for _ in 0..300 {
            let size = match rng.below(3) {
                0 => rng.below(300) as usize + 1,
                1 => rng.below(70_000) as usize + 1,
                _ => rng.below(3_000_000) as usize + 1,
            };
            let align = [8, 16, 64][rng.below(3) as usize];
            let mut a = Arena::new(align_up(pool_for(size, align), 8));
            let (s, e) = a.range();
            let mut h = Heap::new();
            unsafe {
                assert!(h.add_pool(s, e));
                let p = h.alloc(size, align);
                assert!(
                    !p.is_null(),
                    "大小 {size} 对齐 {align}：池 {} 字节找不到",
                    e - s
                );
                assert_eq!(p as usize % align, 0);
                h.free(p);
            }
        }
    }

    #[test]
    fn two_pools_and_exhaustion() {
        let mut a = Arena::new(64 << 10);
        let mut b = Arena::new(64 << 10);
        let (s1, e1) = a.range();
        let (s2, e2) = b.range();
        let mut h = Heap::new();
        unsafe {
            assert!(h.add_pool(s1, e1));
            let mut got = Vec::new();
            loop {
                let p = h.alloc(1000, 8);
                if p.is_null() {
                    break;
                }
                got.push(p);
            }
            assert!(got.len() >= 60, "64 KB 里放得下六十几块 1000 字节的");
            assert!(h.alloc(100_000, 8).is_null());
            assert!(h.add_pool(s2, e2));
            let p = h.alloc(30_000, 8);
            assert!(!p.is_null() && (p as usize) >= s2 && (p as usize) < e2);
            h.check(&[(s1, e1), (s2, e2)]).unwrap();
            for q in got {
                h.free(q);
            }
            h.free(p);
            assert_eq!(h.check(&[(s1, e1), (s2, e2)]).unwrap(), (0, 2));
        }
    }
}
