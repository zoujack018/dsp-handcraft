//! 数转字符串用的小型大整数：无符号，小端 u32 一段，末尾没有为 0 的段。
//! 只有转字符串要的几样：乘小数、乘 10^k、加、左右移、除以小数。

#[derive(Clone, Debug)]
pub(crate) struct Big {
    d: Vec<u32>,
}

impl Big {
    pub fn from_u64(v: u64) -> Big {
        let mut b = Big {
            d: vec![v as u32, (v >> 32) as u32],
        };
        b.trim();
        b
    }

    fn trim(&mut self) {
        while self.d.last() == Some(&0) {
            self.d.pop();
        }
    }

    pub fn is_zero(&self) -> bool {
        self.d.is_empty()
    }

    /// 乘一个 u32
    pub fn mul_small(&mut self, m: u32) {
        let mut carry = 0u64;
        for x in self.d.iter_mut() {
            let t = *x as u64 * m as u64 + carry;
            *x = t as u32;
            carry = t >> 32;
        }
        if carry != 0 {
            self.d.push(carry as u32);
        }
        self.trim();
    }

    /// 乘 10^k
    pub fn mul_pow10(&mut self, mut k: u32) {
        while k >= 9 {
            self.mul_small(1_000_000_000);
            k -= 9;
        }
        if k > 0 {
            self.mul_small(10u32.pow(k));
        }
    }

    /// 乘一个 u64，得新数
    pub fn mul_u64(&self, m: u64) -> Big {
        let mut a = self.clone();
        a.mul_small(m as u32);
        let hi = (m >> 32) as u32;
        if hi != 0 {
            let mut b = self.clone();
            b.mul_small(hi);
            b.shl(32);
            a.add(&b);
        }
        a
    }

    /// 加
    pub fn add(&mut self, o: &Big) {
        if self.d.len() < o.d.len() {
            self.d.resize(o.d.len(), 0);
        }
        let mut carry = 0u64;
        for (i, x) in self.d.iter_mut().enumerate() {
            let t = *x as u64 + o.d.get(i).copied().unwrap_or(0) as u64 + carry;
            *x = t as u32;
            carry = t >> 32;
        }
        if carry != 0 {
            self.d.push(carry as u32);
        }
    }

    /// 左移
    pub fn shl(&mut self, bits: u32) {
        if self.is_zero() {
            return;
        }
        let r = bits % 32;
        if r != 0 {
            let mut carry = 0u32;
            for x in self.d.iter_mut() {
                let v = *x;
                *x = (v << r) | carry;
                carry = v >> (32 - r);
            }
            if carry != 0 {
                self.d.push(carry);
            }
        }
        let limbs = (bits / 32) as usize;
        if limbs > 0 {
            self.d.splice(0..0, std::iter::repeat_n(0, limbs));
        }
    }

    /// 右移（向下取整），返回移掉的位里有没有 1
    pub fn shr_sticky(&mut self, bits: u32) -> bool {
        let limbs = (bits / 32) as usize;
        if limbs >= self.d.len() {
            let sticky = !self.is_zero();
            self.d.clear();
            return sticky;
        }
        let mut sticky = self.d[..limbs].iter().any(|&v| v != 0);
        self.d.drain(..limbs);
        let r = bits % 32;
        if r != 0 {
            sticky |= self.d[0] & ((1u32 << r) - 1) != 0;
            let n = self.d.len();
            for i in 0..n {
                let up = if i + 1 < n {
                    self.d[i + 1] << (32 - r)
                } else {
                    0
                };
                self.d[i] = (self.d[i] >> r) | up;
            }
        }
        self.trim();
        sticky
    }

    /// 除以 m（向下取整），返回余数
    pub fn div_small(&mut self, m: u32) -> u32 {
        let mut rem = 0u64;
        for x in self.d.iter_mut().rev() {
            let cur = (rem << 32) | *x as u64;
            *x = (cur / m as u64) as u32;
            rem = cur % m as u64;
        }
        self.trim();
        rem as u32
    }

    /// 除以 10^k（向下取整），返回余数是不是非 0
    pub fn div_pow10_sticky(&mut self, mut k: u32) -> bool {
        let mut sticky = false;
        while k >= 9 {
            sticky |= self.div_small(1_000_000_000) != 0;
            k -= 9;
        }
        if k > 0 {
            sticky |= self.div_small(10u32.pow(k)) != 0;
        }
        sticky
    }

    /// 转成 u128（调用的地方保证放得下）
    pub fn to_u128(&self) -> u128 {
        assert!(self.d.len() <= 4, "Big::to_u128 放不下");
        self.d
            .iter()
            .rev()
            .fold(0u128, |acc, &x| (acc << 32) | x as u128)
    }

    /// 十进制数字串（0 是 "0"）
    pub fn to_decimal(&self) -> String {
        let mut t = self.clone();
        let mut chunks = Vec::new(); // 每段 9 位，低段在前
        while !t.is_zero() {
            chunks.push(t.div_small(1_000_000_000));
        }
        let Some(top) = chunks.pop() else {
            return "0".to_string();
        };
        let mut s = top.to_string();
        for c in chunks.iter().rev() {
            s.push_str(&format!("{c:09}"));
        }
        s
    }
}
