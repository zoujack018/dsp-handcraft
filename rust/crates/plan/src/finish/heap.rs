//! 寻路用的二叉堆：按 f 小的先出，平手时的先后同 JS 那几份手写的堆（reroute.js、stations.js）——平手的先后决定挑哪条等价的路。

pub struct Heap<T>(Vec<(f64, T)>);

impl<T> Default for Heap<T> {
    fn default() -> Self {
        Heap(Vec::new())
    }
}

impl<T: Copy> Heap<T> {
    pub fn clear(&mut self) {
        self.0.clear();
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
    /// 堆顶的 f
    #[inline]
    pub fn top(&self) -> Option<f64> {
        self.0.first().map(|t| t.0)
    }
    #[inline]
    pub fn push(&mut self, f: f64, v: T) {
        let h = &mut self.0;
        let mut i = h.len();
        h.push((f, v));
        while i > 0 {
            let p = (i - 1) >> 1;
            if h[p].0 <= f {
                break;
            }
            h[i] = h[p];
            i = p;
        }
        h[i] = (f, v);
    }
    #[inline]
    pub fn pop(&mut self) -> Option<(f64, T)> {
        let h = &mut self.0;
        let last = h.pop()?;
        if h.is_empty() {
            return Some(last);
        }
        let top = h[0];
        let m = h.len();
        // 先一路把小的那个孩子提上来，到底了再把 last 往上找位置：last 多半就该待在底下，少比一半。
        // 落到的位置和从上往下找的一样（这一路上的 f 从小到大，都是停在头一个不小于它的上面）
        let mut i = 0;
        let mut c = 2;
        while c < m {
            c -= (h[c].0 >= h[c - 1].0) as usize;
            h[i] = h[c];
            i = c;
            c = 2 * i + 2;
        }
        if c == m {
            h[i] = h[c - 1];
            i = c - 1;
        }
        while i > 0 {
            let p = (i - 1) >> 1;
            if h[p].0 < last.0 {
                break;
            }
            h[i] = h[p];
            i = p;
        }
        h[i] = last;
        Some(top)
    }
}
