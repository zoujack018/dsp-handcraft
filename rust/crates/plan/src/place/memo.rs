//! 认排法用的键：place.js 的 stateMemo（同一轮退火评估过的排法）和 exactKey 认排法的那两处（canonOf、initWork 的 unique）
use model::golden::fast::HashMap;
use std::rc::Rc;

use model::SearchState;

/// stateMemo 记的一条：route() 问过的代价下限（按先后），算完时的代价（被拒的没有）
#[derive(Clone, Debug, Default)]
pub struct MemoEntry {
    pub floors: Vec<f64>,
    pub cost: Option<f64>,
    /// 记下时那张带块号的键：测试数命中里有几次换了块号
    #[cfg(test)]
    pub named: Option<Rc<[u16]>>,
}

/// 0..65535 的整数（−0 也算 0）：JS 的 `(v & 0xffff) === v`
pub(crate) fn small(v: f64) -> bool {
    (0.0..=65535.0).contains(&v) && v.fract() == 0.0
}

/// stateMemo(limit)：同一轮退火里评估过的排法 → 记下的下限和代价。键和 sameState 一样严（块、空列连键的先后），
/// 块 ID、组 ID 按第一次出现编成从 1 起的小整数，连同各段的个数和数值逐个编成一个 16 位的码（都要是 0..65535 的整数，否则不记）。
/// 表满 limit 个就整张挪去旧表、开新表，最多记 2 × limit 个；旧表里查到的挪回新表（照 JS 的 Map 一样会触发换表）。
/// 查、存用哪把键由调用方定：带块号的（[`StateMemo::key`]，同 JS）或者不带的（[`StateMemo::shape`]，换了块号也查得到）
pub struct StateMemo {
    limit: usize,
    ids: HashMap<String, u32>,
    buf: Vec<u16>,
    now: HashMap<Rc<[u16]>, Rc<MemoEntry>>,
    old: HashMap<Rc<[u16]>, Rc<MemoEntry>>,
}

impl StateMemo {
    pub fn new(limit: usize) -> Self {
        StateMemo {
            limit,
            ids: HashMap::default(),
            buf: Vec::new(),
            now: HashMap::default(),
            old: HashMap::default(),
        }
    }

    fn id(&mut self, s: &str) -> u16 {
        if let Some(&v) = self.ids.get(s) {
            return v as u16; // String.fromCharCode 取低 16 位；超过 0xffff 个时 key 最后返回 None
        }
        let v = self.ids.len() as u32 + 1;
        self.ids.insert(s.to_string(), v);
        v as u16
    }

    pub fn set(&mut self, k: Rc<[u16]>, e: Rc<MemoEntry>) {
        self.now.insert(k, e);
        if self.now.len() >= self.limit {
            self.old = std::mem::take(&mut self.now);
        }
    }

    pub fn get(&mut self, k: &Rc<[u16]>) -> Option<Rc<MemoEntry>> {
        if let Some(e) = self.now.get(k) {
            return Some(e.clone());
        }
        let e = self.old.get(k)?.clone();
        self.set(k.clone(), e.clone());
        Some(e)
    }

    /// 排法的键；有别的值（不是 0..65535 的整数、blocks 是 null）时 None，不记
    pub fn key(&mut self, x: &SearchState) -> Option<Rc<[u16]>> {
        self.pack(x, Self::encode)
    }

    /// 不带块号的键：每行依次写各块的组、台数、空列，再写辅路。route() 只看这些（块号只拿来认是不是同一块、写进结果的字），
    /// 所以两张的这把键一样，route() 问的下限和代价就一样；布局里的块号不一样，不能拿来当同一张用
    pub fn shape(&mut self, x: &SearchState) -> Option<Rc<[u16]>> {
        self.pack(x, Self::encode_shape)
    }

    fn pack(
        &mut self,
        x: &SearchState,
        encode: impl FnOnce(
            &mut Self,
            &SearchState,
            &model::Dict<model::Block>,
            &[f64],
            &mut Vec<u16>,
        ) -> Option<()>,
    ) -> Option<Rc<[u16]>> {
        let blocks = x.blocks.as_ref()?;
        let streets = x.streets();
        if !small(x.rows.len() as f64) || !small(streets.len() as f64) {
            return None;
        }
        let mut buf = std::mem::take(&mut self.buf);
        buf.clear();
        let out = encode(self, x, blocks, streets, &mut buf);
        let key = out.map(|()| buf.as_slice().into());
        self.buf = buf;
        if self.ids.len() > 0xffff {
            return None;
        }
        key
    }

    fn encode(
        &mut self,
        x: &SearchState,
        blocks: &model::Dict<model::Block>,
        streets: &[f64],
        buf: &mut Vec<u16>,
    ) -> Option<()> {
        buf.push(x.rows.len() as u16);
        for row in &x.rows {
            if !small(row.len() as f64) {
                return None;
            }
            buf.push(row.len() as u16);
            for bid in row {
                let v = self.id(bid);
                buf.push(v);
            }
        }
        // 空列、块按对象里的先后逐个编，个数先占一格、编完再填
        let at = buf.len();
        let mut n = 0usize;
        buf.push(0);
        for (bid, &v) in x.pads.iter() {
            if !small(v) {
                return None;
            }
            let id = self.id(bid);
            buf.push(id);
            buf.push(v as u16);
            n += 1;
        }
        if !small(n as f64) {
            return None;
        }
        buf[at] = n as u16;
        let at = buf.len();
        n = 0;
        buf.push(0);
        for (bid, b) in blocks.iter() {
            if !small(b.n) {
                return None;
            }
            let id = self.id(bid);
            let gid = self.id(&b.gid);
            buf.push(id);
            buf.push(gid);
            buf.push(b.n as u16);
            n += 1;
        }
        if !small(n as f64) {
            return None;
        }
        buf[at] = n as u16;
        buf.push(streets.len() as u16);
        for &v in streets {
            if !small(v) {
                return None;
            }
            buf.push(v as u16);
        }
        Some(())
    }

    fn encode_shape(
        &mut self,
        x: &SearchState,
        blocks: &model::Dict<model::Block>,
        streets: &[f64],
        buf: &mut Vec<u16>,
    ) -> Option<()> {
        buf.push(x.rows.len() as u16);
        for row in &x.rows {
            if !small(row.len() as f64) {
                return None;
            }
            buf.push(row.len() as u16);
            for bid in row {
                let b = blocks.get(bid)?;
                let pad = x.pads.get(bid).copied().unwrap_or(0.0);
                if !small(b.n) || !small(pad) {
                    return None;
                }
                buf.extend([self.id(&b.gid), b.n as u16, pad as u16]);
            }
        }
        for &v in streets {
            if !small(v) {
                return None;
            }
            buf.push(v as u16);
        }
        Some(())
    }
}

/// exactKey([rows, blocks, pads, streets || []]) 的等价物：两个排法的这个键一样 ⇔ JS 的 exactKey 一样
/// （行、块、空列连键的先后，数按位比、-0 和 0 不一样、NaN 都一样）。只用来比相等（canonOf、initWork 的 unique）
pub fn exact_state_key(st: &SearchState) -> Vec<u8> {
    let mut k = Vec::with_capacity(256);
    let num = |k: &mut Vec<u8>, v: f64| {
        let bits = if v.is_nan() {
            f64::NAN.to_bits()
        } else {
            v.to_bits()
        };
        k.extend_from_slice(&bits.to_le_bytes());
    };
    let text = |k: &mut Vec<u8>, s: &str| {
        k.extend_from_slice(&(s.len() as u32).to_le_bytes());
        k.extend_from_slice(s.as_bytes());
    };
    k.extend_from_slice(&(st.rows.len() as u32).to_le_bytes());
    for r in &st.rows {
        k.extend_from_slice(&(r.len() as u32).to_le_bytes());
        for b in r {
            text(&mut k, b);
        }
    }
    match &st.blocks {
        None => k.push(0),
        Some(blocks) => {
            k.push(1);
            k.extend_from_slice(&(blocks.len() as u32).to_le_bytes());
            for (bid, b) in blocks.iter() {
                text(&mut k, bid);
                text(&mut k, &b.gid);
                num(&mut k, b.n);
            }
        }
    }
    k.extend_from_slice(&(st.pads.len() as u32).to_le_bytes());
    for (bid, &v) in st.pads.iter() {
        text(&mut k, bid);
        num(&mut k, v);
    }
    let streets = st.streets();
    k.extend_from_slice(&(streets.len() as u32).to_le_bytes());
    for &v in streets {
        num(&mut k, v);
    }
    k
}

/// canonOf：单子里每个初始解和前面哪个一模一样（exactKey），canon[i] 是头一个一样的下标（自己是头一个时等于 i）
pub fn canon_of(states: &[SearchState]) -> Vec<u32> {
    let mut first: HashMap<Vec<u8>, u32> = HashMap::default();
    states
        .iter()
        .enumerate()
        .map(|(i, st)| *first.entry(exact_state_key(st)).or_insert(i as u32))
        .collect()
}
