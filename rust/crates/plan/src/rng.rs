//! 可复现的伪随机数（src/plan/place.js 开头的 mulberry、rng，mulberry32）。退火每一步抽几次随机数跟分支和数据有关，
//! 要一次不差地跟着 JS 走（docs/rust-port.md「要照抄 JS 的地方」第 1 条）。对 JS 的测试在 tests/rng.rs。
//! JS 的 `>>> 0`、`Math.imul`、`^`、`|` 都是 32 位整数运算，这里用 u32 的回绕运算，逐位一样。

/// mulberry(a)：mulberry32 的一步打乱，返回 [0, 1)。a 已经加过这一步的增量（JS 的 `(a + 0x6d2b79f5) >>> 0`）
#[inline]
fn mulberry(a: u32) -> f64 {
    let mut t = a;
    t = (t ^ (t >> 15)).wrapping_mul(t | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    (t ^ (t >> 14)) as f64 / 4294967296.0
}

/// rng(seed)：可复现的伪随机数。`next()` 是 JS 的 `rand()`（往前走一步），`peek()` 是 `rand.peek()`（看下一个数，不往前走）。
/// 不派生 Copy：随手一拷就成了两条各走各的随机数，和 JS 对不上
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rng {
    a: u32,
}

impl Rng {
    /// rng(seed)：种子照 JS 的 `seed >>> 0`（ToUint32：小数向 0 截断、负数和大数对 2³² 取模，NaN、±∞ 是 0）
    pub fn new(seed: f64) -> Self {
        Rng {
            a: jsmath::to_uint32(seed),
        }
    }

    /// rand()：往前走一步，返回 [0, 1)
    #[allow(clippy::should_implement_trait)] // 照 JS 叫 next（rand()）；不是迭代器，永远有下一个数
    #[inline]
    pub fn next(&mut self) -> f64 {
        self.a = self.a.wrapping_add(0x6d2b79f5);
        mulberry(self.a)
    }

    /// rand.peek()：下一次 `next()` 会返回的数，不往前走（place.js 的 rejectFloor 偷看它）
    #[inline]
    pub fn peek(&self) -> f64 {
        mulberry(self.a.wrapping_add(0x6d2b79f5))
    }
}
