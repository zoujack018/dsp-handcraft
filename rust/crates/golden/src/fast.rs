//! 搜索里用的字典：和标准库、indexmap 的一样，只把散列从 SipHash 换成快的。SipHash 防的是别人故意造撞在一起的键，
//! 这里的键都是块号、组号、格子这些自己生成的，用不着。IndexMap 按插入的先后遍历，和散列无关，所以结果一字不变；
//! HashMap、HashSet 的遍历先后本来就不定，用的地方都不靠它。
use std::hash::{BuildHasherDefault, Hasher};

pub type Build = BuildHasherDefault<FastHasher>;
pub type IndexMap<K, V> = indexmap::IndexMap<K, V, Build>;
pub type HashMap<K, V> = std::collections::HashMap<K, V, Build>;
pub type HashSet<T> = std::collections::HashSet<T, Build>;

/// 一次吃 8 字节，乘一个大奇数；收尾把高位搅下来（散列表用最低几位挑格、最高 7 位先比，都要匀）
#[derive(Default, Clone, Copy)]
pub struct FastHasher(u64);

const K: u64 = 0xf135_7aea_2e62_a9c5;

impl FastHasher {
    #[inline]
    fn add(&mut self, x: u64) {
        self.0 = (self.0.rotate_left(23) ^ x).wrapping_mul(K);
    }
}

/// 1~7 个字节拼成一个数（低位在前，缺的补 0）：头尾各读一截、中间重叠着并起来。
/// 块号、组号几乎都走这里，照长度现抄的话每次要调一回 memcpy
#[inline]
fn tail(r: &[u8]) -> u64 {
    let n = r.len();
    if n >= 4 {
        let word = |at: usize| u32::from_le_bytes([r[at], r[at + 1], r[at + 2], r[at + 3]]) as u64;
        word(0) | word(n - 4) << (8 * (n - 4))
    } else {
        let byte = |at: usize| (r[at] as u64) << (8 * at);
        byte(0) | byte(n / 2) | byte(n - 1)
    }
}

impl Hasher for FastHasher {
    #[inline]
    fn finish(&self) -> u64 {
        let h = self.0 ^ (self.0 >> 32);
        let h = h.wrapping_mul(K);
        h ^ (h >> 29)
    }
    #[inline]
    fn write(&mut self, b: &[u8]) {
        let mut c = b.chunks_exact(8);
        for x in &mut c {
            self.add(u64::from_le_bytes(x.try_into().expect("8 字节")));
        }
        let r = c.remainder();
        if !r.is_empty() {
            // 尾巴带上长度：补的 0 和真的 0 分得开
            self.add(tail(r) ^ ((r.len() as u64) << 56));
        }
    }
    #[inline]
    fn write_u8(&mut self, x: u8) {
        self.add(x as u64);
    }
    #[inline]
    fn write_u16(&mut self, x: u16) {
        self.add(x as u64);
    }
    #[inline]
    fn write_u32(&mut self, x: u32) {
        self.add(x as u64);
    }
    #[inline]
    fn write_u64(&mut self, x: u64) {
        self.add(x);
    }
    #[inline]
    fn write_usize(&mut self, x: usize) {
        self.add(x as u64);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::hash::Hash;

    fn h<T: Hash + ?Sized>(x: &T) -> u64 {
        let mut s = FastHasher::default();
        x.hash(&mut s);
        s.finish()
    }

    /// 块号、格子这些实际的键：4096 格里（最低 12 位）最挤的一格、最高 7 位最挤的一格都不离谱
    #[test]
    fn spreads_real_keys() {
        let mut all: Vec<(&str, Vec<u64>)> = Vec::new();
        all.push((
            "块号",
            (0..64)
                .flat_map(|g| (0..64).map(move |w| h(&format!("g{g}~w{w}"))))
                .collect(),
        ));
        all.push(("格子", (0..4096i64).map(|x| h(&x)).collect()));
        all.push(("大步的格子", (0..4096i64).map(|x| h(&(x << 20))).collect()));
        all.push((
            "字节串",
            (0..4096u16)
                .map(|x| h(&[x, 7, x >> 3, 0][..].to_vec()))
                .collect(),
        ));
        for (name, hs) in all {
            let mut low = vec![0; 4096];
            let mut top = vec![0; 128];
            for x in &hs {
                low[(x & 4095) as usize] += 1;
                top[(x >> 57) as usize] += 1;
            }
            let (l, t) = (low.iter().max().unwrap(), top.iter().max().unwrap());
            assert!(
                *l <= 10,
                "{name}：最低 12 位最挤的一格有 {l} 个（平均 1 个）"
            );
            assert!(
                *t <= 70,
                "{name}：最高 7 位最挤的一格有 {t} 个（平均 32 个）"
            );
        }
    }

    #[test]
    fn tail_reads_every_byte() {
        let b = [0x81u8, 2, 0x93, 4, 0xa5, 6, 0xb7];
        for n in 1..=7 {
            let mut t = [0u8; 8];
            t[..n].copy_from_slice(&b[..n]);
            assert_eq!(tail(&b[..n]), u64::from_le_bytes(t), "{n} 个字节");
        }
    }

    #[test]
    fn tail_length_matters() {
        assert_ne!(h("g1"), h("g1\0"));
        assert_ne!(h(&b"abc"[..]), h(&b"abc\0"[..]));
    }
}
